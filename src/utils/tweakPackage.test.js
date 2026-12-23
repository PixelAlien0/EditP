import { describe, expect, it } from 'vitest';
import { encodeLobbyBase64 } from './tweakSerializer.js';
import { analyzeTweakModule, analyzeTweakPackage, parseTweakPackageInput } from './tweakPackage.js';

describe('tweak package import', () => {
  it('imports numbered URL-safe lobby commands without enabling them', () => {
    const lua = 'UnitDefs["editp_test"] = table.copy(UnitDefs["armflea"], true)\ntable.insert(UnitDefs["armlab"].buildoptions, "editp_test")';
    const payload = encodeLobbyBase64(lua, { padding: false });
    const result = parseTweakPackageInput(`!bset tweakdefs9 ${payload}`);
    expect(result.errors).toEqual([]);
    expect(result.modules).toHaveLength(1);
    expect(result.modules[0]).toMatchObject({ kind: 'defs', originalFieldName: 'tweakdefs9', enabled: false });
    expect(result.modules[0].rawLua).toBe(lua);
  });

  it('requires an explicit kind for naked raw Lua', () => {
    const result = parseTweakPackageInput('return { armflea = { health = 1 } }');
    expect(result.modules).toEqual([]);
    expect(result.errors[0]).toContain('Choose whether');
  });

  it('reports safe literal conversions and dangerous global operations', () => {
    const module = parseTweakPackageInput(`
      UnitDefs["editp_test"] = table.copy(UnitDefs["armflea"], true)
      table.insert(UnitDefs["armlab"].buildoptions, "editp_test")
      UnitDefs["editp_test"].customparams.spawnrate = 8
      for name, unit in pairs(UnitDefs) do if name == "bad" then UnitDefs[name] = nil end end
    `, { kind: 'defs' }).modules[0];
    const analysis = analyzeTweakModule(module);
    expect(analysis.createdUnits).toEqual(['editp_test']);
    expect(analysis.buildMenuOperations).toBe(1);
    expect(analysis.conversions).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'clone', baseId: 'armflea', newId: 'editp_test' }),
      expect.objectContaining({ type: 'build-add', builderId: 'armlab', unitId: 'editp_test' }),
    ]));
    expect(analysis.conversions).not.toContainEqual(expect.objectContaining({
      type: 'unit-parameter', key: 'customparams.spawnrate',
    }));
    expect(analysis.warnings.map(item => item.code)).toContain('global-loop');
    expect(analysis.warnings.map(item => item.code)).toContain('dynamic-id');
  });

  it('deduplicates modules with identical decoded Lua', () => {
    const payload = encodeLobbyBase64('return {}', { padding: false });
    const result = parseTweakPackageInput(`!bset tweakdefs1 ${payload}\n!bset tweakdefs2 ${payload}`);
    expect(result.modules).toHaveLength(1);
    expect(result.errors[0]).toContain('duplicate');
  });

  it('uses the final assignment for repeated legacy fields', () => {
    const first = encodeLobbyBase64('-- First module\nlocal a = true', { padding: false });
    const second = encodeLobbyBase64('-- Second module\nlocal b = true', { padding: false });
    const units = encodeLobbyBase64('{ armflea = { health = 100 } }', { padding: false });
    const result = parseTweakPackageInput(`
      ALL TWEAKS
      !bset forceallunits 1
      !bset tweakdefs ${first}
      SCAVENGERS
      !bset tweakdefs ${second}
      !bset tweakunits1 ${units}
    `);
    expect(result.errors).toEqual([]);
    expect(result.modules).toHaveLength(2);
    expect(result.modules.map(module => module.label)).toEqual(['Second module', 'tweakunits1']);
    expect(result.modules.every(module => module.requirements.includes('forceallunits'))).toBe(true);
    expect(result.notices.join(' ')).toContain('last-command-wins');
    expect(result.notices.join(' ')).toContain('Force-load all units');
    expect(result.notices.join(' ')).toContain('unnumbered legacy');
  });

  it('treats zero payloads as explicit slot clears instead of Base64', () => {
    const payload = encodeLobbyBase64('-- Effective module\nlocal enabled = true', { padding: false });
    const result = parseTweakPackageInput(`
      !bset tweakdefs1 0
      !bset tweakdefs1 ${payload}
      !bset tweakunits2 0
    `);
    expect(result.errors).toEqual([]);
    expect(result.modules).toHaveLength(1);
    expect(result.modules[0].originalFieldName).toBe('tweakdefs1');
    expect(result.notices.join(' ')).toContain('explicitly cleared');
  });

  it('converts literal tweakunits tables into unit and weapon edits', () => {
    const module = parseTweakPackageInput(`{
      editp_ship = {
        health = 900,
        speed = 2.5,
        buildoptions = { 'editp_drone', 'armflea' },
        customparams = { carried_unit = 'editp_drone', spawnrate = 5 },
        weapondefs = {
          laser = {
            range = 600,
            reloadtime = 0.7,
            damage = { default = 42 },
            customparams = {
              cluster_def = 'laser_sub',
              cluster_number = 4,
              carried_unit = 'editp_drone',
              startingdronecount = 2,
              docktohealthreshold = 65,
              enabledocking = true,
            },
          },
          laser_sub = {
            range = 280,
            damage = { default = 12 },
            areaofeffect = 18,
          },
        },
        weapons = { [1] = { def = 'LASER', onlytargetcategory = 'SURFACE' } },
      },
    }`, { kind: 'units' }).modules[0];
    const analysis = analyzeTweakModule(module);
    expect(analysis.literalUnitTables).toBe(1);
    expect(analysis.literalWeaponDefinitions).toBe(2);
    expect(analysis.conversions).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'unit-parameter', unitId: 'editp_ship', key: 'health', value: 900 }),
      expect.objectContaining({ type: 'unit-parameter', unitId: 'editp_ship', key: 'maxvelocity', value: 2.5 }),
      expect.objectContaining({ type: 'build-roster', builderId: 'editp_ship', unitIds: ['editp_drone', 'armflea'] }),
      expect.objectContaining({ type: 'weapon-parameter', unitId: 'editp_ship', slot: 1, key: 'damage', value: 42 }),
      expect.objectContaining({ type: 'weapon-parameter', unitId: 'editp_ship', slot: 1, key: 'reload', value: 0.7 }),
      expect.objectContaining({ type: 'weapon-parameter', unitId: 'editp_ship', slot: 1, key: 'cluster_number', value: 4 }),
      expect.objectContaining({ type: 'weapon-parameter', unitId: 'editp_ship', slot: 1, key: 'carried_unit', value: 'editp_drone' }),
      expect.objectContaining({ type: 'weapon-parameter', unitId: 'editp_ship', slot: 1, key: 'startingdronecount', value: 2 }),
      expect.objectContaining({ type: 'weapon-parameter', unitId: 'editp_ship', slot: 1, key: 'docktohealthreshold', value: 65 }),
      expect.objectContaining({ type: 'weapon-parameter', unitId: 'editp_ship', slot: 1, key: 'enabledocking', value: true }),
      expect.objectContaining({ type: 'weapon-parameter', unitId: 'editp_ship', slot: 1, key: 'onlytargetcategory', value: 'SURFACE' }),
      expect.objectContaining({ type: 'supporting-weapondef', weaponDef: expect.objectContaining({
        ownerUnitId: 'editp_ship', key: 'laser_sub', role: 'dependency', referencedBy: ['laser'],
      }) }),
    ]));
    expect(analysis.supportingWeaponDefs).toContainEqual(expect.objectContaining({
      ownerUnitId: 'editp_ship', key: 'laser_sub', dependencies: [], referencedBy: ['laser'],
    }));
    expect(analysis.buildMenuOperations).toBe(1);
  });

  it('Analyzer V2 resolves comment-prefixed compact Units tables', () => {
    const module = parseTweakPackageInput(`-- MAIN_UNITS
      -- generated package
      {
        editp_compact = {
          health = 750,
          buildoptions = { 'armflea', 'armfav' },
          customparams = { experimental_behavior = 'enabled' },
          weapondefs = { pulse = { range = 420, damage = { default = 55 } } },
          weapons = { [1] = { def = 'PULSE' } },
        },
      }
    `, { kind: 'units' }).modules[0];
    const analysis = analyzeTweakModule(module);
    expect(analysis).toMatchObject({
      analyzerVersion: 2,
      parseError: null,
      literalUnitTables: 1,
      literalWeaponDefinitions: 1,
    });
    expect(analysis.conversions).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'unit-parameter', unitId: 'editp_compact', key: 'health', value: 750 }),
      expect.objectContaining({ type: 'build-roster', builderId: 'editp_compact', unitIds: ['armflea', 'armfav'] }),
    ]));
    expect(analysis.unknownCustomParameters).toContain('experimental_behavior');
    expect(analysis.findings).toContainEqual(expect.objectContaining({
      kind: 'literal-unit-table', confidence: 'exact', convertible: true,
    }));
  });

  it('Analyzer V2 resolves local payloads merged into a UnitDefs registry alias', () => {
    const module = parseTweakPackageInput(`
      local defs = UnitDefs or {}
      local merge = table.mergeInPlace or table.merge
      local payload = {
        editp_registry_unit = {
          health = 1800,
          customparams = { new_runtime_flag = true },
          weapondefs = { beam = { range = 610, damage = { default = 90 } } },
          weapons = { [1] = { def = 'BEAM' } },
        },
      }
      merge(defs, payload)
    `, { kind: 'defs' }).modules[0];
    const analysis = analyzeTweakModule(module);
    expect(analysis.createdUnits).toContain('editp_registry_unit');
    expect(analysis.literalWeaponDefinitions).toBe(1);
    expect(analysis.conversions).toContainEqual(expect.objectContaining({
      type: 'unit-parameter', unitId: 'editp_registry_unit', key: 'health', value: 1800,
    }));
    expect(analysis.findings).toContainEqual(expect.objectContaining({
      kind: 'registry-merge', confidence: 'exact', unitIds: ['editp_registry_unit'],
    }));
    expect(analysis.unknownCustomParameters).toContain('new_runtime_flag');
    const packageAnalysis = analyzeTweakPackage([module]);
    expect(packageAnalysis.confidenceCounts.exact).toBeGreaterThan(0);
    expect(packageAnalysis.unknownCustomParameters).toContain('new_runtime_flag');
  });

  it('Analyzer V2 recognizes clone-and-merge definitions with nested weapons', () => {
    const module = parseTweakPackageInput(`
      local defs = UnitDefs or {}
      local merge = table.merge
      local function deepCopy(value) return table.copy(value, true) end
      defs.editp_epic = merge(deepCopy(defs.armflea), {
        health = 9200,
        weapondefs = {
          epic_beam = { range = 900, reloadtime = 1.5, damage = { default = 440 } },
        },
        weapons = { [1] = { def = 'EPIC_BEAM' } },
      })
    `, { kind: 'defs' }).modules[0];
    const analysis = analyzeTweakModule(module);
    expect(analysis.createdUnits).toContain('editp_epic');
    expect(analysis.referencedUnits).toContain('armflea');
    expect(analysis.conversions).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'clone', baseId: 'armflea', newId: 'editp_epic', origin: 'merge-clone' }),
      expect.objectContaining({ type: 'weapon-parameter', unitId: 'editp_epic', key: 'range', value: 900 }),
    ]));
    expect(analysis.findings).toContainEqual(expect.objectContaining({
      kind: 'merge-clone', confidence: 'exact', convertible: true,
    }));
  });

  it('Analyzer V2 labels computed helper factories and pattern selectors as non-exact', () => {
    const module = parseTweakPackageInput(`
      local defs = UnitDefs or {}
      local merge = table.merge
      local function cloneIfMissing(baseName, newName, overrides)
        if defs[baseName] and not defs[newName] then
          defs[newName] = merge(defs[baseName], overrides)
        end
      end
      for name, unitDef in pairs(UnitDefs) do
        if name:match('^raptor_queen_.*') then unitDef.health = unitDef.health * 1.3 end
      end
      for _, faction in ipairs({ 'arm', 'cor', 'leg' }) do
        cloneIfMissing(faction .. 'base', faction .. 'legendary', { health = 5000 })
      end
    `, { kind: 'defs' }).modules[0];
    const analysis = analyzeTweakModule(module);
    expect(analysis.findings).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'helper-factory', confidence: 'dynamic' }),
      expect.objectContaining({ kind: 'pattern-selector', confidence: 'probable', pattern: '^raptor_queen_.*' }),
    ]));
    expect(analysis.confidenceCounts.dynamic).toBeGreaterThan(0);
    expect(analysis.confidenceCounts.probable).toBeGreaterThan(0);
  });

  it('recognizes the compact SET and ADD clone pattern without executing it', () => {
    const module = parseTweakPackageInput(`
      local a = {}
      function SET(id) a = table.copy(UnitDefs[id]) end
      function ADD(id) UnitDefs[id] = a end
      SET('armflea') NAME('Imported Scout') DESC('Community tweak fixture') ADD('editp_imported_scout')
    `, { kind: 'defs' }).modules[0];
    const analysis = analyzeTweakModule(module);
    expect(analysis.conversions).toContainEqual(expect.objectContaining({
      type: 'clone', baseId: 'armflea', newId: 'editp_imported_scout',
      displayName: 'Imported Scout', description: 'Community tweak fixture',
    }));
  });

  it('extracts direct literal auxiliary WeaponDef assignments', () => {
    const module = parseTweakPackageInput(`
      UnitDefs["armflea"].weapondefs["helper_blast"] = {
        range = 240,
        damage = { default = 33 },
        customparams = { cluster_def = "helper_fragment" },
      }
    `, { kind: 'defs' }).modules[0];
    const analysis = analyzeTweakModule(module);
    expect(analysis.supportingWeaponDefs).toContainEqual(expect.objectContaining({
      ownerUnitId: 'armflea', key: 'helper_blast', origin: 'literal-assignment',
      dependencies: ['helper_fragment'],
    }));
  });

  it('describes generic community helper recipes without executing their functions', () => {
    const module = parseTweakPackageInput(`
      local copy = table.copy
      local function makeUnit(donorName, newName, humanName, tooltip)
        local unit = copy(UnitDefs[donorName])
        unit.health = math.floor(unit.health * 1.5)
        setName(unit, humanName, tooltip)
        UnitDefs[newName] = unit
      end
      makeUnit('armflea', 'editp_reference_scout', 'Reference Scout', 'A generic fixture')
    `, { kind: 'defs' }).modules[0];
    const analysis = analyzeTweakModule(module);
    expect(analysis.helpers).toContainEqual(expect.objectContaining({
      name: 'makeUnit', mode: 'clone-factory', donorParameter: 'donorName', outputParameter: 'newName', callCount: 1,
    }));
    expect(analysis.recipes).toContainEqual(expect.objectContaining({
      helperName: 'makeUnit', sourceId: 'armflea', newId: 'editp_reference_scout',
      displayName: 'Reference Scout', description: 'A generic fixture',
    }));
    expect(analysis.createdUnits).toContain('editp_reference_scout');
    expect(analysis.referencedUnits).toContain('armflea');
  });

  it('builds cross-module dependency, conflict, and load-order diagnostics', () => {
    const makeModule = (id, rawLua, order) => ({ id, kind: 'defs', rawLua, order, stage: 'before-editor' });
    const modules = [
      makeModule('consumer', `table.insert(UnitDefs["armlab"].buildoptions, "editp_child")\nUnitDefs["unknown_external"].health = 5`, 0),
      makeModule('provider-a', 'UnitDefs["editp_child"] = table.copy(UnitDefs["armflea"], true)', 1),
      makeModule('provider-b', 'UnitDefs["editp_child"] = table.copy(UnitDefs["corak"], true)', 2),
    ];
    const packageAnalysis = analyzeTweakPackage(modules, { knownUnitIds: ['armlab', 'armflea', 'corak'] });
    expect(packageAnalysis.edges).toEqual(expect.arrayContaining([
      expect.objectContaining({ from: 'consumer', to: 'provider-a', unitIds: ['editp_child'] }),
      expect.objectContaining({ from: 'consumer', to: 'provider-b', unitIds: ['editp_child'] }),
    ]));
    expect(packageAnalysis.collisions).toContainEqual({ unitId: 'editp_child', moduleIds: ['provider-a', 'provider-b'] });
    expect(packageAnalysis.orderingIssues).toHaveLength(2);
    expect(packageAnalysis.unresolved).toContainEqual(expect.objectContaining({
      moduleId: 'consumer', unitId: 'unknown_external', certainty: 'high', blocking: false,
    }));
  });

  it('recommends a stable provider-first order without crossing compiler lanes', () => {
    const modules = [
      { id: 'consumer', label: 'Consumer', kind: 'defs', stage: 'before-editor', order: 0, rawLua: 'UnitDefs["editp_child"].health = 5' },
      { id: 'provider', label: 'Provider', kind: 'defs', stage: 'before-editor', order: 1, rawLua: 'UnitDefs["editp_child"] = table.copy(UnitDefs["armflea"])' },
      { id: 'unrelated', label: 'Unrelated', kind: 'defs', stage: 'before-editor', order: 2, rawLua: 'UnitDefs["armrock"].health = 10' },
    ];
    const analysis = analyzeTweakPackage(modules, { knownUnitIds: ['armflea', 'armrock'] });
    expect(analysis.orderingIssues).toHaveLength(1);
    expect(analysis.canAutoOrder).toBe(true);
    expect(analysis.recommendedOrderIds.indexOf('provider')).toBeLessThan(analysis.recommendedOrderIds.indexOf('consumer'));

    const lockedProvider = modules.map(module => module.id === 'provider'
      ? { ...module, kind: 'units' }
      : module);
    const lockedAnalysis = analyzeTweakPackage(lockedProvider, { knownUnitIds: ['armflea', 'armrock'] });
    expect(lockedAnalysis.boundaryIssues).toHaveLength(1);
    expect(lockedAnalysis.canAutoOrder).toBe(false);
  });

  it('reports literal type mismatches, nested table risks, and unverified asset references', () => {
    const module = parseTweakPackageInput(`
      UnitDefs["editp_test"] = table.copy(UnitDefs["armflea"])
      UnitDefs["editp_test"].health = "900"
      UnitDefs["editp_test"].canattack = "true"
      UnitDefs["editp_test"].customparams.enabledocking = 1
      UnitDefs["editp_test"].weapondefs.laser.paralyzer = "false"
      UnitDefs["editp_test"].objectname = "Units/example.s3o"
      table.insert(UnitDefs["armlab"].buildoptions, "editp_test")
    `, { kind: 'defs' }).modules[0];
    const analysis = analyzeTweakModule(module);

    expect(analysis.typeIssues).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: 'health', expectedType: 'number', actualType: 'string', suggestion: '900' }),
      expect.objectContaining({ field: 'canattack', expectedType: 'boolean', actualType: 'string', suggestion: 'true' }),
      expect.objectContaining({ field: 'paralyzer', expectedType: 'boolean', actualType: 'string', suggestion: 'false' }),
    ]));
    expect(analysis.runtimeRisks).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'nested-customparams', count: 1 }),
      expect.objectContaining({ code: 'nested-weapondefs', count: 1 }),
      expect.objectContaining({ code: 'buildoptions-table', count: 1 }),
    ]));
    expect(analysis.assetReferences).toContainEqual(expect.objectContaining({
      field: 'objectname', kind: 'model', value: 'Units/example.s3o', status: 'unverified',
    }));
  });

  it('uses the canonical weapon catalog for direct WeaponDef value types', () => {
    const module = parseTweakPackageInput(`
      UnitDefs["editp_test"].weapondefs.laser.weapontype = "BeamLaser"
      UnitDefs["editp_test"].weapondefs.laser.soundstart = "lasrfir1"
      UnitDefs["editp_test"].weapondefs.laser.range = "900"
    `, { kind: 'defs' }).modules[0];
    const analysis = analyzeTweakModule(module);

    expect(analysis.typeIssues).not.toContainEqual(expect.objectContaining({ field: 'weapontype' }));
    expect(analysis.typeIssues).not.toContainEqual(expect.objectContaining({ field: 'soundstart' }));
    expect(analysis.typeIssues).toContainEqual(expect.objectContaining({
      field: 'range', expectedType: 'number', actualType: 'string', suggestion: '900',
    }));
  });

  it('marks active duplicate destination IDs as blocking preflight issues', () => {
    const modules = [
      { id: 'first', kind: 'defs', stage: 'before-editor', order: 0, enabled: true, rawLua: 'UnitDefs["editp_same"] = table.copy(UnitDefs["armflea"])' },
      { id: 'second', kind: 'defs', stage: 'before-editor', order: 1, enabled: true, rawLua: 'UnitDefs["editp_same"] = table.copy(UnitDefs["corak"])' },
    ];
    const analysis = analyzeTweakPackage(modules, { knownUnitIds: ['armflea', 'corak'] });
    expect(analysis.blockingIssues).toContainEqual(expect.objectContaining({ code: 'duplicate-unit-id', unitId: 'editp_same' }));
  });

  it('parses EditP compact helper output without spurious dynamic-id warnings', () => {
    const compactLua = `
local function clone_unit(s,n,nm,tt,ic,sw,ov)
  local src=UnitDefs[s]
  if not src or UnitDefs[n] then return end
end
clone_unit("armflash","armflash_v2","Flash V2","Fast clone","armflash",{{1,"corak","gator_laser","gator_laser"}})
local function editp_ap(i,p)
  for id in string.gmatch(i,"%S+") do local u=UnitDefs and UnitDefs[id] end
end
editp_ap("armflash corak",{stealth=true,customparams={techlevel=3}})
local function editp_bo(i,a,r,o)
  local u=UnitDefs and UnitDefs[i]
end
editp_bo("armlab","armflash_v2","armpw",nil)
editp_bo("corlab",nil,nil,"corak corstorm")
do
  local editp_patches = {armcom={health=4500}}
  local function editp_merge(t,p) end
  for name, patch in pairs(editp_patches) do
    if UnitDefs[name] then editp_merge(UnitDefs[name], patch) end
  end
end
`;
    const module = parseTweakPackageInput(compactLua, { kind: 'defs' }).modules[0];
    const analysis = analyzeTweakModule(module);

    expect(analysis.parseError).toBeNull();
    expect(analysis.warnings.some(w => w.code === 'dynamic-id')).toBe(false);
    expect(analysis.createdUnits).toContain('armflash_v2');
    expect(analysis.conversions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'clone',
        baseId: 'armflash',
        newId: 'armflash_v2',
        displayName: 'Flash V2',
        iconType: 'armflash',
        weaponSwaps: { 1: { sourceUnitId: 'corak', sourceWeaponDefKey: 'gator_laser' } },
      }),
      expect.objectContaining({ type: 'unit-parameter', unitId: 'armflash', key: 'stealth', value: true }),
      expect.objectContaining({ type: 'unit-parameter', unitId: 'corak', key: 'customparams.techlevel', value: 3 }),
      expect.objectContaining({ type: 'build-add', builderId: 'armlab', unitId: 'armflash_v2' }),
      expect.objectContaining({ type: 'build-remove', builderId: 'armlab', unitId: 'armpw' }),
      expect.objectContaining({ type: 'build-roster', builderId: 'corlab', unitIds: ['corak', 'corstorm'] }),
      expect.objectContaining({ type: 'unit-parameter', unitId: 'armcom', key: 'health', value: 4500 }),
    ]));
  });
});
