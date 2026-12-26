import { describe, expect, it } from 'vitest';
import {
  applyLobbySlotNameOverrides,
  applySlotTitleToLua,
  buildCanonicalCompilerBlocks,
  buildLobbyCommands,
  buildShiftedLaneOverrides,
  COMPILER_BLOCK_SCHEMA_VERSION,
  compileLobbyModules,
  extractSlotTitle,
  GENERATED_SLOT_TARGET,
  getValidSlotNamesForKind,
} from './lobbyModules.js';
import luaparse from 'luaparse';
import { serializeLuaTable } from './tweakSerializer.js';
import {
  CLONE_ENTRY_BEGIN,
  CLONE_ENTRY_END,
  CLONE_HELPERS_END,
  CLONES_BEGIN,
  CLONES_END,
} from './tweakdefsHelper.js';

const moduleOf = (kind, index, stage = 'before-editor') => ({
  id: `${kind}-${index}`, kind, label: `${kind} ${index}`,
  rawLua: kind === 'defs' ? `local defs_${index} = true` : `{ unit_${index} = { health = ${index} } }`,
  enabled: true, converted: false, stage, order: index,
});

describe('numbered lobby module compilation', () => {
  it('uses the base field and all 29 numbered fields per kind', () => {
    const compiled = compileLobbyModules({
      tweakModules: Array.from({ length: 30 }, (_, index) => moduleOf('defs', index)),
      generatedTweakDefsLua: '', generatedTweakUnitsLua: '', base64Options: { padding: false },
    });
    expect(compiled.defs.required).toBe(30);
    expect(compiled.defs.overflow).toBe(false);
    expect(compiled.defs.slots[0].fieldName).toBe('tweakdefs');
    expect(compiled.defs.slots.at(-1).fieldName).toBe('tweakdefs29');
  });

  it('blocks command output when a thirty-first slot is required', () => {
    const compiled = compileLobbyModules({
      tweakModules: Array.from({ length: 31 }, (_, index) => moduleOf('units', index)),
      generatedTweakDefsLua: '', generatedTweakUnitsLua: '', base64Options: { padding: true },
    });
    expect(compiled.units.required).toBe(31);
    expect(compiled.units.slots).toHaveLength(30);
    expect(compiled.overflow).toBe(true);
    expect(buildLobbyCommands(compiled)).toBe('');
  });

  it('blocks an atomic field above the 16,384-character multiplayer limit', () => {
    const compiled = compileLobbyModules({
      tweakModules: [{
        ...moduleOf('defs', 1),
        rawLua: `local payload = "${'x'.repeat(13000)}"`,
      }],
      generatedTweakDefsLua: '',
      generatedTweakUnitsLua: '',
    });

    expect(compiled.defs).toMatchObject({
      slotOverflow: false,
      sizeOverflow: true,
      overflow: true,
    });
    expect(compiled.defs.oversizedModules).toHaveLength(1);
    expect(compiled.defs.slots[0].compatibility).toBe('blocked');
    expect(buildLobbyCommands(compiled)).toBe('');
  });

  it('ignores legacy padded-export preferences and always emits unpadded slots', () => {
    const compiled = compileLobbyModules({
      tweakModules: [],
      generatedTweakDefsLua: 'local compatibility = true',
      generatedTweakUnitsLua: '',
      base64Options: { padding: true },
    });

    expect(compiled.base64Padding).toBe(false);
    expect(compiled.defs.slots[0].encoded).not.toMatch(/=$/);
  });

  it('orders imported before, generated, then imported after', () => {
    const compiled = compileLobbyModules({
      tweakModules: [moduleOf('defs', 2, 'after-editor'), moduleOf('defs', 1, 'before-editor')],
      generatedTweakDefsLua: 'local generated = true', generatedTweakUnitsLua: '', base64Options: { padding: false },
    });
    expect(compiled.defs.slots.map(slot => slot.id)).toEqual(['defs-1', 'generated-defs-1', 'defs-2']);
    const commands = buildLobbyCommands(compiled);
    expect(commands.split('\n')).toHaveLength(3);
    expect(commands).toContain('!bset tweakdefs ');
    expect(commands).toContain('!bset tweakdefs2 ');
  });

  it('splits generated unit tables only between complete unit entries', () => {
    const table = Object.fromEntries(Array.from({ length: 90 }, (_, index) => [
      `unit_${index}`, { health: index + 1, description: 'safe-boundary'.repeat(12) },
    ]));
    const compiled = compileLobbyModules({
      tweakModules: [], generatedTweakDefsLua: '', generatedTweakUnitsLua: serializeLuaTable(table),
      base64Options: { padding: false },
    });
    expect(compiled.units.required).toBeGreaterThan(1);
    compiled.units.slots.forEach(slot => expect(() => luaparse.parse(`return ${slot.lua}`)).not.toThrow());
  });

  it('splits generated clone definitions between complete clones before the multiplayer limit', () => {
    const cloneEntry = index => [
      `${CLONE_ENTRY_BEGIN} clone_${index}`,
      'do',
      `  local source = UnitDefs["source_${index}"]`,
      `  local payload = "${`${index}-`.repeat(1800)}"`,
      `  if source then UnitDefs["clone_${index}"] = clone_copy(source) end`,
      'end',
      `${CLONE_ENTRY_END} clone_${index}`,
    ].join('\n');
    const generatedTweakDefsLua = [
      CLONES_BEGIN,
      'do',
      '  local function clone_copy(value)',
      '    if type(value) ~= "table" then return value end',
      '    local copy = {}',
      '    for key, child in pairs(value) do copy[key] = clone_copy(child) end',
      '    return copy',
      '  end',
      CLONE_HELPERS_END,
      ...Array.from({ length: 8 }, (_, index) => cloneEntry(index + 1)),
      'end',
      CLONES_END,
    ].join('\n');
    const compiled = compileLobbyModules({
      tweakModules: [],
      generatedTweakDefsLua,
      generatedTweakUnitsLua: '',
      base64Options: { padding: false },
    }, { compactGenerated: false });

    expect(compiled.defs.required).toBeGreaterThan(1);
    expect(compiled.defs.required).toBeLessThanOrEqual(9);
    expect(compiled.defs.overflow).toBe(false);
    compiled.defs.slots.forEach(slot => {
      expect(slot.encodedBytes).toBeLessThanOrEqual(GENERATED_SLOT_TARGET);
      expect(slot.lua).toContain(CLONE_HELPERS_END);
      expect(() => luaparse.parse(slot.lua)).not.toThrow();
    });

    const combined = compiled.defs.slots.map(slot => slot.lua).join('\n');
    for (let index = 1; index <= 8; index += 1) {
      expect(combined.match(new RegExp(`${CLONE_ENTRY_BEGIN} clone_${index}`, 'g'))).toHaveLength(1);
    }
  });

  it('compacts and packs generated definition features below the safe target', () => {
    const cloneBlock = `do\n  local function clone_copy(value) return value end\n${'  local clone_value = true -- padding\n'.repeat(180)}  do\n    local nested = true\n  end\nend`;
    const menuBlock = `-- EDITP_BUILDMENU_BEGIN\n${'local menu_value = true -- padding\n'.repeat(180)}-- EDITP_BUILDMENU_END`;
    const compiled = compileLobbyModules({
      tweakModules: [], generatedTweakDefsLua: `${cloneBlock}\n${menuBlock}`, generatedTweakUnitsLua: '',
      base64Options: { padding: false },
    });
    expect(compiled.defs.required).toBe(1);
    expect(compiled.defs.slots[0].executionBlockCount).toBe(2);
    expect(compiled.defs.slots[0].encodedBytes).toBeLessThanOrEqual(GENERATED_SLOT_TARGET);
    compiled.defs.slots.forEach(slot => expect(() => luaparse.parse(slot.lua)).not.toThrow());
  });

  it('creates versioned canonical blocks with stable feature ownership and source metadata', () => {
    const generated = [
      '-- project preamble',
      '-- EDITP_CARRIER_LINKAGE_BEGIN',
      'local carrier_linkage = true',
      '-- EDITP_CARRIER_LINKAGE_END',
      '-- EDITP_SUPPORTING_WEAPONDEFS_BEGIN',
      'local supporting_weapon = true',
      '-- EDITP_SUPPORTING_WEAPONDEFS_END',
      '-- EDITP_BUILDMENU_BEGIN',
      'local build_menu = true',
      '-- EDITP_BUILDMENU_END',
    ].join('\n');
    const imported = {
      ...moduleOf('defs', 4),
      sourceName: 'reference.lua',
      originalFieldName: 'tweakdefs2',
      dependencies: [' unit_b ', 'unit_a', 'unit_a'],
    };
    const blocks = buildCanonicalCompilerBlocks({
      tweakModules: [imported],
      generatedTweakDefsLua: generated,
      generatedTweakUnitsLua: '{ armflash = { health = 100 }, corak = { speed = 60 } }',
    });

    expect(blocks.schemaVersion).toBe(COMPILER_BLOCK_SCHEMA_VERSION);
    expect(blocks.defs.map(block => block.sourceFeature)).toEqual([
      'tweak-package',
      'legacy-source',
      'carrier-workbench',
      'weapon-dependencies',
      'build-menus',
    ]);
    expect(blocks.defs[0]).toMatchObject({
      id: 'imported:defs:defs-4',
      kind: 'defs',
      category: 'imported-module',
      stage: 'before-editor',
      dependencies: ['unit_a', 'unit_b'],
      metadata: {
        moduleId: 'defs-4',
        sourceName: 'reference.lua',
        originalFieldName: 'tweakdefs2',
      },
    });
    expect(blocks.all.every(block => block.rawBytes > 0)).toBe(true);
    expect(new Set(blocks.all.map(block => block.id)).size).toBe(blocks.all.length);
    expect(blocks.defs.map(block => block.sequence)).toEqual([0, 1, 2, 3, 4]);
    expect(blocks.units.map(block => block.metadata.unitId)).toEqual(['armflash', 'corak']);
  });

  it('records every canonical block exactly once in its materialized lobby slots', () => {
    const compiled = compileLobbyModules({
      tweakModules: [
        moduleOf('defs', 1, 'before-editor'),
        moduleOf('defs', 2, 'after-editor'),
      ],
      generatedTweakDefsLua: [
        '-- EDITP_UNIT_TWEAKS_BEGIN',
        'local unit_patch = true',
        '-- EDITP_UNIT_TWEAKS_END',
        '-- EDITP_DEATH_PROFILES_BEGIN',
        'local death_patch = true',
        '-- EDITP_DEATH_PROFILES_END',
      ].join('\n'),
      generatedTweakUnitsLua: serializeLuaTable({
        armflash: { health: 100 },
        corak: { speed: 60 },
      }),
      base64Options: { padding: false },
    });
    const recordedIds = compiled.slots.flatMap(slot => slot.blockIds);
    const canonicalIds = compiled.canonicalBlocks.all.map(block => block.id);

    expect(recordedIds).toHaveLength(canonicalIds.length);
    expect(recordedIds).toEqual(expect.arrayContaining(canonicalIds));
    expect(new Set(recordedIds).size).toBe(recordedIds.length);
    expect(compiled.slots.every(slot => slot.blockCount === slot.blockIds.length)).toBe(true);
  });

  it('keeps generated header comments attached to an oversized first feature block', () => {
    const compiled = compileLobbyModules({
      tweakModules: [],
      generatedTweakDefsLua: [
        '--Canonical block test',
        '-- Author: BAR Editor',
        '-- Generated with BAR Editor',
        '-- EDITP_CLONES_BEGIN',
        'do',
        '  local function clone_copy(value) return value end',
        ...Array.from({ length: 500 }, () => '  local clone_value = true -- padding'),
        'end',
        '-- EDITP_CLONES_END',
      ].join('\n'),
      generatedTweakUnitsLua: '',
      base64Options: { padding: false },
    });

    expect(compiled.defs.required).toBe(1);
    expect(compiled.defs.slots[0].blockCount).toBe(2);
    expect(compiled.defs.slots[0].lua).toContain('--Canonical block test');
    expect(compiled.defs.slots[0].lua).toContain('-- EDITP_CLONES_BEGIN');
  });

  it('produces byte-identical slots and commands for equivalent input ordering', () => {
    const defsBefore = {
      ...moduleOf('defs', 1, 'before-editor'),
      rawLua: '\uFEFFlocal alpha = true\r\nlocal beta = true\r\n',
      dependencies: ['corak', 'armflash'],
    };
    const defsAfter = moduleOf('defs', 2, 'after-editor');
    const first = compileLobbyModules({
      tweakModules: [defsAfter, defsBefore],
      generatedTweakDefsLua: '-- stable generated defs\r\nlocal generated = true\r\n',
      generatedTweakUnitsLua: '{ corak = { speed = 60 }, armflash = { health = 100 } }',
      base64Options: { padding: false },
    });
    const second = compileLobbyModules({
      tweakModules: [
        { ...defsBefore, rawLua: 'local alpha = true\nlocal beta = true' },
        defsAfter,
      ],
      generatedTweakDefsLua: '-- stable generated defs\nlocal generated = true',
      generatedTweakUnitsLua: '{ armflash = { health = 100 }, corak = { speed = 60 } }',
      base64Options: { padding: false },
    });

    expect(first.slots.map(slot => slot.lua)).toEqual(second.slots.map(slot => slot.lua));
    expect(first.slots.map(slot => slot.encoded)).toEqual(second.slots.map(slot => slot.encoded));
    expect(first.canonicalBlocks).toEqual(second.canonicalBlocks);
    expect(buildLobbyCommands(first)).toBe(buildLobbyCommands(second));
  });

  it('uses deterministic tie-breakers for equally sized module diagnostics', () => {
    const first = compileLobbyModules({
      tweakModules: [moduleOf('defs', 2), moduleOf('defs', 1)],
      generatedTweakDefsLua: '',
      generatedTweakUnitsLua: '',
    });
    const second = compileLobbyModules({
      tweakModules: [moduleOf('defs', 1), moduleOf('defs', 2)],
      generatedTweakDefsLua: '',
      generatedTweakUnitsLua: '',
    });

    expect(first.defs.largestModules).toEqual(second.defs.largestModules);
    expect(first.defs.largestModules.map(module => module.id)).toEqual(['defs-1', 'defs-2']);
  });

  it('compacts only generated slots and records equivalence-guarded savings', () => {
    const importedLua = 'local imported_value = true\nlocal imported_spacing = true';
    const project = {
      tweakModules: [{
        ...moduleOf('defs', 1),
        rawLua: importedLua,
      }],
      generatedTweakDefsLua: [
        '-- EDITP_UNIT_TWEAKS_BEGIN',
        'do',
        '  local unit = UnitDefs.armflash',
        '  if unit then',
        '    unit.health = 750',
        '  end',
        'end',
        '-- EDITP_UNIT_TWEAKS_END',
      ].join('\n'),
      generatedTweakUnitsLua: '{\n  armflash = {\n    health = 750,\n  },\n}',
      base64Options: { padding: false },
    };
    const compacted = compileLobbyModules(project);
    const uncompacted = compileLobbyModules(project, { compactGenerated: false });

    expect(compacted.defs.slots[0].source).toBe('imported');
    expect(compacted.defs.slots[0].lua).toBe(importedLua);
    expect(compacted.defs.slots[0].compaction).toBeUndefined();
    expect(compacted.compaction).toMatchObject({
      enabled: true,
      equivalenceGuarded: true,
      attemptedSlotCount: 2,
      appliedSlotCount: 2,
      fallbackSlotCount: 0,
    });
    expect(compacted.compaction.encodedBytesSaved).toBeGreaterThan(0);
    expect(compacted.aggregateBytes).toBeLessThan(uncompacted.aggregateBytes);
    expect(compacted.slots.filter(slot => slot.source === 'generated').every(slot => (
      slot.compaction.applied && slot.compaction.equivalent
    ))).toBe(true);
  });

  it('safely collapses byte-identical imported modules in the same execution stage', () => {
    const duplicateLua = 'local exact_duplicate = true';
    const compiled = compileLobbyModules({
      tweakModules: [
        { ...moduleOf('defs', 1), rawLua: duplicateLua },
        { ...moduleOf('defs', 2), rawLua: duplicateLua },
      ],
      generatedTweakDefsLua: '',
      generatedTweakUnitsLua: '',
      base64Options: { padding: false },
    });

    expect(compiled.defs.required).toBe(1);
    expect(compiled.defs.slots[0].blockIds).toEqual([
      'imported:defs:defs-1',
      'imported:defs:defs-2',
    ]);
    expect(compiled.deduplication).toMatchObject({
      removedBlockCount: 1,
      slotsSaved: 1,
      before: { blockCount: 2, slotCount: 2 },
      after: { blockCount: 1, slotCount: 1 },
    });
    expect(compiled.deduplication.rawBytesSaved).toBeGreaterThan(0);
    expect(compiled.deduplication.encodedBytesSaved).toBeGreaterThan(0);
  });

  it('does not collapse identical Lua across load stages, lanes, or source ownership', () => {
    const duplicateLua = 'local exact_duplicate = true';
    const compiled = compileLobbyModules({
      tweakModules: [
        { ...moduleOf('defs', 1, 'before-editor'), rawLua: duplicateLua },
        { ...moduleOf('defs', 2, 'after-editor'), rawLua: duplicateLua },
        {
          ...moduleOf('units', 3, 'before-editor'),
          rawLua: '{ exact_duplicate = { health = 1, }, }',
        },
      ],
      generatedTweakDefsLua: duplicateLua,
      generatedTweakUnitsLua: '',
      base64Options: { padding: false },
    });

    expect(compiled.deduplication.removedBlockCount).toBe(0);
    expect(compiled.defs.required).toBe(3);
    expect(compiled.units.required).toBe(1);
  });

  it('collapses repeated generated feature blocks while retaining canonical provenance', () => {
    const feature = [
      '-- EDITP_BUILDMENU_BEGIN',
      'local exact_menu = true',
      '-- EDITP_BUILDMENU_END',
    ].join('\n');
    const compiled = compileLobbyModules({
      tweakModules: [],
      generatedTweakDefsLua: `${feature}\n\n${feature}`,
      generatedTweakUnitsLua: '',
      base64Options: { padding: false },
    });

    expect(compiled.canonicalBlocks.defs).toHaveLength(2);
    expect(compiled.effectiveBlocks.defs).toHaveLength(1);
    expect(compiled.defs.slots[0].blockIds).toEqual([
      'generated:defs:build-menu:1',
      'generated:defs:build-menu:2',
    ]);
    expect(compiled.deduplication.removedBlockCount).toBe(1);
  });

  it('recovers clone boundaries after compacted output loses its closing marker', () => {
    const clonePadding = Array.from(
      { length: 320 },
      (_, index) => `clone_padding[${index + 1}]=${index + 1}`,
    ).join(' ');
    const compactedClone = [
      '-- EDITP_CLONES_BEGIN',
      `do local function clone_copy(value)if type(value)~="table"then return value end local copy={}for key,child in pairs(value)do copy[key]=clone_copy(child)end return copy end local source=UnitDefs.armflash if source and not UnitDefs.editp_flash then UnitDefs.editp_flash=clone_copy(source)end local clone_padding={} ${clonePadding} end`,
    ].join('\n');
    const buildCalls = Array.from(
      { length: 260 },
      (_, index) => `editp_bo("armvp","editp_flash_${index + 1}")`,
    ).join(' ');
    const compactedBuildMenu = `local function editp_bo(id,unit)local u=UnitDefs[id]if u then u.buildoptions=u.buildoptions or{}u.buildoptions[#u.buildoptions+1]=unit end end ${buildCalls}`;
    const compiled = compileLobbyModules({
      tweakModules: [],
      generatedTweakDefsLua: `${compactedClone} ${compactedBuildMenu}`,
      generatedTweakUnitsLua: '',
    });

    expect(compiled.canonicalBlocks.defs.map(block => block.category)).toEqual([
      'clone-definitions',
      'custom-generated-source',
    ]);
    expect(compiled.canonicalBlocks.defs[0].lua).not.toContain('editp_bo');
    expect(compiled.canonicalBlocks.defs[1].lua).toContain('editp_bo');
    expect(compiled.defs.required).toBe(2);
    expect(compiled.defs.overflow).toBe(false);
    expect(compiled.defs.slots[0].lua).toContain('clone_copy');
    expect(compiled.defs.slots[0].lua).not.toContain('editp_bo');
    expect(compiled.defs.slots[1].lua).not.toContain('clone_copy');
    expect(compiled.defs.slots[1].lua).toContain('editp_bo');
  });

  it('deduplicates formatting-equivalent generated clone blocks', () => {
    const compacted = '-- EDITP_CLONES_BEGIN\ndo local function clone_copy(value)return value end clone_copy(true)end';
    const marked = [
      '-- EDITP_CLONES_BEGIN',
      'do',
      '  local function clone_copy(value)',
      '    return value',
      '  end',
      '  clone_copy(true)',
      'end',
      '-- EDITP_CLONES_END',
    ].join('\n');
    const compiled = compileLobbyModules({
      tweakModules: [],
      generatedTweakDefsLua: `${compacted}\n${marked}`,
      generatedTweakUnitsLua: '',
    });

    expect(compiled.canonicalBlocks.defs).toHaveLength(2);
    expect(compiled.effectiveBlocks.defs).toHaveLength(1);
    expect(compiled.deduplication.removedBlockCount).toBe(1);
  });

  it('splits oversized build-menu and supporting-weapondefs blocks cleanly in Safe mode', () => {
    const buildMenuLines = Array.from(
      { length: 400 },
      (_, index) => `editp_bo("builder_${index}", "clone_a_${index} clone_b_${index}", "removed_${index}", nil)`,
    );
    const buildMenuLua = [
      '-- EDITP_BUILDMENU_BEGIN',
      'local function editp_bo(id, add, remove, order)',
      '  local u = UnitDefs and UnitDefs[id]',
      '  if not u then return end',
      '  u.buildoptions = u.buildoptions or {}',
      'end',
      ...buildMenuLines,
      '-- EDITP_BUILDMENU_END',
    ].join('\n');

    const supportEntries = Array.from(
      { length: 24 },
      (_, index) => `{ owner = "owner_${index}", key = "wep_${index}", mode = "replace", definition = { description = "${'w'.repeat(650)}", range = ${400 + index} }, mountedSlots = {} },`,
    );
    const supportLua = [
      '-- EDITP_SUPPORTING_WEAPONDEFS_BEGIN',
      'local editp_supporting_weapondefs = { entries = {',
      ...supportEntries,
      '} }',
      'for _, entry in ipairs(editp_supporting_weapondefs.entries) do end',
      '-- EDITP_SUPPORTING_WEAPONDEFS_END',
    ].join('\n');

    const compiled = compileLobbyModules({
      tweakModules: [],
      generatedTweakDefsLua: `${buildMenuLua}\n\n${supportLua}`,
      generatedTweakUnitsLua: '',
    }, { compactGenerated: false, deduplicate: false });

    expect(compiled.overflow).toBe(false);
    expect(compiled.defs.required).toBeGreaterThanOrEqual(3);
    compiled.defs.slots.forEach(slot => {
      expect(slot.encodedBytes).toBeLessThanOrEqual(GENERATED_SLOT_TARGET);
      expect(() => luaparse.parse(slot.lua)).not.toThrow();
    });
  });

  it('spills an oversized single unit patch from tweakunits into tweakdefs safely', () => {
    const hugeWeaponDefs = Object.fromEntries(
      Array.from({ length: 18 }, (_, idx) => [
        `mega_weapon_${idx}`,
        { range: 600 + idx, description: 'payload'.repeat(160), damage: { default: 500 + idx } },
      ]),
    );
    const generatedTweakUnitsLua = serializeLuaTable({
      armboss: { health: 90000, mass: 12000, weapondefs: hugeWeaponDefs },
    });
    const compiled = compileLobbyModules({
      tweakModules: [],
      generatedTweakDefsLua: '',
      generatedTweakUnitsLua,
    }, { compactGenerated: false, deduplicate: false });

    expect(compiled.overflow).toBe(false);
    expect(compiled.units.required).toBe(1);
    expect(compiled.defs.required).toBeGreaterThanOrEqual(1);
    expect(compiled.units.slots[0].encodedBytes).toBeLessThanOrEqual(GENERATED_SLOT_TARGET);
    compiled.defs.slots.forEach(slot => {
      expect(slot.encodedBytes).toBeLessThanOrEqual(GENERATED_SLOT_TARGET);
      expect(() => luaparse.parse(slot.lua)).not.toThrow();
    });
  });

  it('packs heterogeneous unit patches with First-Fit Decreasing into deterministic sorted slots', () => {
    const units = {};
    for (let index = 0; index < 12; index += 1) {
      units[`big_${index}`] = { description: 'B'.repeat(2400) };
      units[`small_${index}`] = { description: 'S'.repeat(600) };
    }
    const compiled = compileLobbyModules({
      tweakModules: [],
      generatedTweakDefsLua: '',
      generatedTweakUnitsLua: serializeLuaTable(units),
    }, { compactGenerated: false, deduplicate: false });

    expect(compiled.overflow).toBe(false);
    compiled.units.slots.forEach(slot => {
      expect(slot.encodedBytes).toBeLessThanOrEqual(GENERATED_SLOT_TARGET);
      expect(() => luaparse.parse(`return ${slot.lua}`)).not.toThrow();
    });
    const ast = luaparse.parse(`return ${compiled.units.slots[0].lua}`, { luaVersion: '5.1' });
    const firstSlotIds = ast.body[0].arguments[0].fields.map(field => field.key.name);
    expect(firstSlotIds).toEqual([...firstSlotIds].sort());
    expect(firstSlotIds.some(id => id.startsWith('big_'))).toBe(true);
    expect(firstSlotIds.some(id => id.startsWith('small_'))).toBe(true);
  });
});

describe('lobby slot name overrides', () => {
  const sampleSlots = [
    { fieldName: 'tweakunits', kind: 'units', index: 0, encoded: 'QUJD', command: '!bset tweakunits QUJD' },
    { fieldName: 'tweakdefs', kind: 'defs', index: 0, encoded: 'REVF', command: '!bset tweakdefs REVF' },
    { fieldName: 'tweakdefs1', kind: 'defs', index: 1, encoded: 'R0hJ', command: '!bset tweakdefs1 R0hJ' },
  ];

  it('lists valid base and numbered BAR field names', () => {
    const unitNames = getValidSlotNamesForKind('units');
    const defNames = getValidSlotNamesForKind('defs');
    expect(unitNames).toHaveLength(30);
    expect(unitNames[0]).toBe('tweakunits');
    expect(unitNames[29]).toBe('tweakunits29');
    expect(defNames[0]).toBe('tweakdefs');
    expect(defNames[29]).toBe('tweakdefs29');
  });

  it('rebuilds !bset commands and validates empty, whitespace, duplicate, and custom names', () => {
    const renamed = applyLobbySlotNameOverrides(sampleSlots, {
      tweakdefs: 'tweakdefs5',
      tweakdefs1: 'custom_slot',
    });
    expect(renamed.hasErrors).toBe(false);
    expect(renamed.hasOverrides).toBe(true);
    expect(renamed.slots[1].effectiveCommand).toBe('!bset tweakdefs5 REVF');
    expect(renamed.slots[2].nonStandard).toBe(true);
    expect(renamed.commands).toBe('!bset tweakunits QUJD\n!bset tweakdefs5 REVF\n!bset custom_slot R0hJ');

    const dup = applyLobbySlotNameOverrides(sampleSlots, { tweakdefs1: 'tweakdefs' });
    expect(dup.hasErrors).toBe(true);
    expect(dup.commands).toBe('');
    expect(dup.errors[0]).toMatch(/Duplicate/);

    const bad = applyLobbySlotNameOverrides(sampleSlots, { tweakunits: '   ', tweakdefs: 'bad name' });
    expect(bad.hasErrors).toBe(true);
    expect(bad.slots[0].invalid).toBe(true);
    expect(bad.slots[1].invalid).toBe(true);
  });

  it('shifts only the targeted lane and resets overrides at start 0', () => {
    const shifted = buildShiftedLaneOverrides(sampleSlots, 'defs', 5, {});
    expect(shifted).toEqual({ tweakdefs: 'tweakdefs5', tweakdefs1: 'tweakdefs6' });
    const reset = buildShiftedLaneOverrides(sampleSlots, 'defs', 0, shifted);
    expect(reset).toEqual({});
  });

  it('extracts and updates in-game -- title comments without clobbering EDITP markers', () => {
    expect(extractSlotTitle('-- EditP Chaos | seed\ndo end')).toBe('EditP Chaos | seed');
    expect(extractSlotTitle('-- EDITP_CLONES_BEGIN\ndo end')).toBe('');
    expect(extractSlotTitle('{ armflash = { health = 500 } }')).toBe('');

    expect(applySlotTitleToLua('-- Old Title\nlocal x = 1', 'New Title\nLine2')).toBe('-- New Title Line2\nlocal x = 1');
    expect(applySlotTitleToLua('-- EDITP_CLONES_BEGIN\nlocal x = 1', 'My Clones')).toBe('-- My Clones\n-- EDITP_CLONES_BEGIN\nlocal x = 1');
    expect(applySlotTitleToLua('{ armflash = { health = 500 } }', 'My Units')).toBe('-- My Units\n{ armflash = { health = 500 } }');
    expect(applySlotTitleToLua('-- Old Title\nlocal x = 1', '')).toBe('local x = 1');

    const luaSlots = [
      { fieldName: 'tweakdefs', kind: 'defs', index: 0, lua: '-- Old\nlocal a = 1', encoded: 'b2xk', encodedBytes: 4, compatibility: 'ok' },
    ];
    const retitled = applyLobbySlotNameOverrides(luaSlots, {}, { titleOverrides: { tweakdefs: 'Custom Boss Pack' } });
    expect(retitled.hasErrors).toBe(false);
    expect(retitled.hasOverrides).toBe(true);
    expect(retitled.slots[0].effectiveLua).toBe('-- Custom Boss Pack\nlocal a = 1');
    const b64 = retitled.slots[0].effectiveEncoded.replace(/-/g, '+').replace(/_/g, '/');
    expect(Buffer.from(b64, 'base64').toString('utf8')).toBe('-- Custom Boss Pack\nlocal a = 1 ');

    const overflowed = applyLobbySlotNameOverrides(luaSlots, {}, { titleOverrides: { tweakdefs: 'X'.repeat(13000) } });
    expect(overflowed.hasErrors).toBe(true);
    expect(overflowed.slots[0].sizeOverflow).toBe(true);
    expect(overflowed.commands).toBe('');
  });
});
