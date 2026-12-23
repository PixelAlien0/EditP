import { describe, expect, it } from 'vitest';
import {
  compileTweakDefsLua,
  generateDeathProfilesBlockLua,
  generateSupportingWeaponDefsBlockLua,
  generateCarrierLinkagesBlockLua,
  generateBuildMenuBlockLua,
  generateClonesBlockLua,
  generateSharedTraitsBlockLua,
  sortClonesDependency,
  traceAncestor,
  updateBuildMenuSteps,
  UNIT_TWEAKS_BEGIN,
} from './tweakdefsHelper.js';

const nestedClones = [
  { baseId: 'armflash_clone', newId: 'armflash_clone_2', displayName: 'Child', builderIds: [] },
  { baseId: 'armflash', newId: 'armflash_clone', displayName: 'Parent', builderIds: [] }
];

describe('nested clone generation', () => {
  it('resolves ancestors case-insensitively', () => {
    expect(traceAncestor('ARMFLASH_CLONE_2', nestedClones)).toBe('armflash');
  });

  it('emits parents before dependent children', () => {
    expect(sortClonesDependency(nestedClones).map(clone => clone.newId)).toEqual([
      'armflash_clone',
      'armflash_clone_2'
    ]);
    const lua = generateClonesBlockLua(nestedClones);
    expect(lua.indexOf('clone_unit("armflash","armflash_clone","Parent")'))
      .toBeLessThan(lua.indexOf('clone_unit("armflash_clone","armflash_clone_2","Child")'));
    expect(lua).toContain('local u=clone_copy(src)');
    expect(lua).not.toContain('table.copy(UnitDefs[s])');
  });

  it('supports exportEnglishOnly mode in clone definitions', () => {
    const defaultLua = generateClonesBlockLua(nestedClones);
    expect(defaultLua).toContain('ipairs({"en","de","fr","es","it","ru","zh","cs","hr","lt"})');

    const compactLua = generateClonesBlockLua(nestedClones, [], { exportEnglishOnly: true });
    expect(compactLua).toContain('ipairs({"en"})');
    expect(compactLua).not.toContain('"de"');
  });

  it('emits shared trait helpers deterministically in verbose and compact modes', () => {
    const traitGroups = [
      { unitIds: ['armflash', 'corak', 'leglob'], patch: { stealth: true, customparams: { scavcustomsquad: true } } },
    ];
    const verboseLua = generateSharedTraitsBlockLua(traitGroups);
    expect(verboseLua).toContain('local function editp_ap(ids, p)');
    expect(verboseLua).toContain('editp_ap("armflash corak leglob", {customparams={scavcustomsquad=true},stealth=true})');

    const compactLua = generateSharedTraitsBlockLua(traitGroups, { compactLuaFormatting: true });
    expect(compactLua).toContain('local function editp_ap(i,p)');
    expect(compactLua).toContain('editp_ap("armflash corak leglob",{customparams={scavcustomsquad=true},stealth=true})');

    const rosterLua = generateBuildMenuBlockLua(
      [{ builderId: 'armlab', add: ['armflash_clone'], remove: ['armflash'] }],
      { compactLuaFormatting: true }
    );
    expect(rosterLua).toContain('local function editp_bo');
    expect(rosterLua).toContain('editp_bo("armlab","armflash_clone","armflash",nil)');
  });

  it('preserves custom build menu order case-insensitively when adding clones or disabling units', () => {
    const steps = [{
      builderId: 'ArmLab',
      add: ['armrock'],
      remove: [],
      order: ['armck', 'armpw', 'armrock'],
    }];
    const clones = [{
      baseId: 'armflash',
      newId: 'armflash_v2',
      displayName: 'Flash V2',
      builderIds: ['armlab'],
      addToOriginalBuilders: true,
    }];
    const updated = updateBuildMenuSteps(steps, clones, {
      disabledUnitIds: ['armpw'],
      unitBuildOptions: { ArmLab: ['armck', 'armpw'] },
    });
    expect(updated).toHaveLength(1);
    expect(updated[0].builderId).toBe('ArmLab');
    expect(updated[0].order).toEqual(['armck', 'armrock', 'armflash_v2']);
    expect(updated[0].add).toEqual(['armrock', 'armflash_v2']);
    expect(updated[0].remove).toEqual(['armpw']);
  });

  it('uses a self-contained copy helper in supporting weapondefs instead of table.copy', () => {
    const lua = generateSupportingWeaponDefsBlockLua([{
      ownerUnitId: 'armflash',
      key: 'aux_beam',
      mode: 'replace',
      definition: { damage: { default: 100 } },
    }]);
    expect(lua).toContain('local function editp_copy_wd(v)');
    expect(lua).toContain('editp_copy_wd(entry.definition)');
    expect(lua).not.toContain('table.copy(');
  });

  it('preserves exact Scavenger visual sources and clone visual dependencies', () => {
    const lua = generateClonesBlockLua([{
      baseId: 'SCAV_ARMAFUST3',
      newId: 'scav_epic_fusion_clone',
      displayName: 'Scavenger Epic Fusion Clone',
      builderIds: [],
      weaponSwaps: {
        1: {
          sourceUnitId: 'SCAV_LEGGATET3',
          sourceWeaponDefKey: 'repulsor',
        },
      },
    }]);

    expect(lua).toContain('clone_unit("scav_armafust3","scav_epic_fusion_clone","Scavenger Epic Fusion Clone",nil,nil,{{1,"scav_leggatet3","repulsor","repulsor"}})');
    expect(lua).toContain('clone_preserve_visuals(u,src)');
    expect(lua).toContain('clone_sync_shield_visuals(u)');
    expect(lua).toContain('"objectname","script","buildpic","icontype"');
    expect(lua).toContain('"sfxtypes","sounds","featuredefs","corpse"');
    expect(lua).toContain('"shield_radius","shield_power","shield_color_mult"');
    expect(lua).toContain('clone_swap_weapon(u,w[1],w[2],w[3],w[4])');
    expect(lua).not.toContain('"armafust3","scav_epic_fusion_clone"');
  });

  it('preserves exact roster ordering in compact output', () => {
    const rosterLua = generateBuildMenuBlockLua(
      [{ builderId: 'armlab', add: ['armrock'], remove: ['armflash'], order: ['armck', 'armrock'] }],
      { compactLuaFormatting: true },
    );

    expect(rosterLua).toContain('editp_bo("armlab","armrock","armflash","armck armrock")');
    expect(rosterLua).toContain('u.buildoptions=t');
  });

  it('never duplicates canonical Units weapon patches into Definitions Lua', () => {
    const lua = compileTweakDefsLua({
      currentTweakDefsLua: '',
      customUnitClones: [],
      buildMenuWizardSteps: [],
      disabledUnitIds: [],
      unitBuildOptions: {},
      compileFlags: { includeClones: true, includeRosters: true, compactLuaFormatting: true },
      tweaks: { armflash: { weapon_slot_1_damage: '70' } },
    });

    expect(lua).not.toContain(UNIT_TWEAKS_BEGIN);
    expect(lua).not.toContain('weapon_slot_1_damage');
  });

  it('emits the project name as BARs first title comment without stacking generated headers', () => {
    const input = {
      customUnitClones: [],
      buildMenuWizardSteps: [],
      disabledUnitIds: [],
      unitBuildOptions: {},
      projectMeta: {
        name: 'MOTHER  ARQUENESS',
        author: '[Grump]SunlessK',
        desc: 'Defense project',
      },
      compileFlags: { includeClones: true, includeRosters: true },
    };
    const first = compileTweakDefsLua({ ...input, currentTweakDefsLua: 'local retained = true' });
    const recompiled = compileTweakDefsLua({ ...input, currentTweakDefsLua: first });

    expect(first).toMatch(/^--MOTHER ARQUENESS\n-- Author: \[Grump\]SunlessK/);
    expect(first).not.toContain('-- Mod Name:');
    expect(recompiled.match(/^--MOTHER ARQUENESS$/gm)).toHaveLength(1);
    expect(recompiled.match(/^-- Author:/gm)).toHaveLength(1);
    expect(recompiled).toContain('local retained = true');
  });

  it('compiles clone and build-menu blocks into generated Lua', () => {
    const lua = compileTweakDefsLua({
      currentTweakDefsLua: 'return {}',
      customUnitClones: nestedClones,
      buildMenuWizardSteps: [{ builderId: 'armlab', add: ['armflash_clone_2'], remove: [] }],
      disabledUnitIds: [],
      unitBuildOptions: {},
      compileFlags: { includeClones: true, includeRosters: true },
    });
    expect(lua).toContain('armflash_clone_2');
    expect(lua).toContain('armlab');
    expect(lua).not.toContain('BMF');
    expect(lua).not.toContain('CLONE_UNITS_BEGIN');
    expect(generateBuildMenuBlockLua([{ builderId: 'armlab', add: ['armflash'], remove: [] }]))
      .toContain('armflash');
  });

  it('does not emit orphaned build-menu references when clone definitions are excluded', () => {
    const lua = compileTweakDefsLua({
      currentTweakDefsLua: '',
      customUnitClones: [{ baseId: 'armfig', newId: 'ggggg', displayName: 'Test clone', builderIds: ['armap'] }],
      buildMenuWizardSteps: [{ builderId: 'armap', add: ['ggggg'], remove: [] }],
      disabledUnitIds: [],
      unitBuildOptions: {},
      compileFlags: { includeClones: false, includeRosters: true },
    });

    expect(lua).not.toContain('local n = "ggggg"');
    expect(lua).not.toContain('"ggggg"');
  });

  it('creates isolated death explosion profiles without mutating the shared BAR definition', () => {
    const profile = generateDeathProfilesBlockLua([{
      unitId: 'armfus',
      explodeAs: 'fusionExplosion',
      selfDestructAs: 'fusionExplosionSelfd',
      sources: {
        death: {
          definition: {
            areaofeffect: 480,
            camerashake: 480,
            impulsefactor: 0.123,
            explosiongenerator: 'custom:fusexpl',
            damage: { commanders: 1560, default: 2650 },
          },
        },
        selfd: {
          definition: {
            areaofeffect: 768,
            camerashake: 768,
            impulsefactor: 0.123,
            explosiongenerator: 'custom:fusexpl',
            damage: { commanders: 2450, default: 8300 },
          },
        },
      },
      death: { damage: 4000, aoe: 600 },
      selfd: { damage: 9000, camerashake: 900 },
    }]);
    expect(profile).toContain('unit.weapondefs[profile_name] = profile');
    expect(profile).not.toContain('WeaponDefs');
    expect(profile).toContain('explosiongenerator = "custom:fusexpl"');
    expect(profile).toContain('profile_name = "editp_" .. kind');
    expect(profile).toContain('editp_death_profile("armfus", "death", editp_profiles["fusionexplosion"]');
    expect(profile).toContain('{aoe=600,damage=4000}');
    expect(profile).toContain('fusionexplosionselfd');
  });

  it('keeps stored custom weapons out of output until a clone equips one', () => {
    const library = [{
      id: 'weapon_rose',
      name: 'Rose Cannon',
      sourceUnitId: 'armflash',
      sourceWeaponDefKey: 'plasma',
      overrides: {
        damage: 240,
        reload: 2,
        shieldradius: 900,
        shieldpower: 8000,
        tracks: true,
        turnrate: 42000,
        soundstart: 'custom_fire',
        cluster_number: 6,
        onlytargetcategory: 'SURFACE',
        maxangledif: 35,
      },
    }];
    const unequipped = generateClonesBlockLua([
      { baseId: 'armflash', newId: 'plain_clone', displayName: 'Plain', builderIds: [] },
    ], library);
    expect(unequipped).not.toContain('editp_weapon_rose');

    const equipped = generateClonesBlockLua([{
      baseId: 'armflash',
      newId: 'armed_clone',
      displayName: 'Armed',
      builderIds: [],
      weaponSwaps: {
        1: {
          sourceUnitId: 'armflash',
          sourceWeaponDefKey: 'plasma',
          libraryWeaponId: 'weapon_rose',
        },
      },
    }], library);
    expect(equipped).toContain('editp_weapon_rose');
    expect(equipped).toContain('damage={default=240}');
    expect(equipped).toContain('tracks=true');
    expect(equipped).toContain('turnrate=42000');
    expect(equipped).toContain('soundstart="custom_fire"');
    expect(equipped).toContain('shield={power=8000,radius=900}');
    expect(equipped).toContain('customparams={shield_power=8000,shield_radius=900}');
    expect(equipped).toContain('customparams={cluster_number=6}');
    expect(equipped).toContain('onlytargetcategory="SURFACE"');
    expect(equipped).toContain('maxangledif=35');
  });

  it('compiles supporting WeaponDefs into their owner after clone creation', () => {
    const supportingWeaponDefs = [{
      id: 'support_cluster', ownerUnitId: 'armflash_clone', key: 'cluster_child', enabled: true,
      mode: 'replace', definition: { range: 360, damage: { default: 44 }, customparams: { cluster_number: 3 } },
    }];
    const block = generateSupportingWeaponDefsBlockLua(supportingWeaponDefs);
    expect(block).toContain('owner = "armflash_clone"');
    expect(block).toContain('key = "cluster_child"');
    expect(block).toContain('damage = {');
    expect(block).toContain('unit.weapondefs[entry.key] = editp_copy_wd(entry.definition)');

    const lua = compileTweakDefsLua({
      currentTweakDefsLua: '',
      customUnitClones: [{ baseId: 'armflash', newId: 'armflash_clone', displayName: 'Parent', builderIds: [] }],
      buildMenuWizardSteps: [], disabledUnitIds: [], unitBuildOptions: {},
      compileFlags: { includeClones: true, includeRosters: true }, supportingWeaponDefs,
      tweaks: { armflash_clone: { weapon_slot_1_cluster_def: 'cluster_child' } },
    });
    expect(lua.indexOf('clone_unit("armflash","armflash_clone"')).toBeGreaterThan(-1);
    expect(lua.indexOf('clone_unit("armflash","armflash_clone"')).toBeLessThan(lua.indexOf('editp_supporting_weapondefs'));
  });

  it('omits unused Supporting WeaponDefs without deleting them from project storage', () => {
    const supportingWeaponDefs = [{
      id: 'support_unused', ownerUnitId: 'armflash', key: 'unused_child', enabled: true,
      definition: { range: 360, damage: { default: 44 } },
    }];
    const localOnlyLua = compileTweakDefsLua({
      currentTweakDefsLua: '', customUnitClones: [], buildMenuWizardSteps: [],
      disabledUnitIds: [], unitBuildOptions: {}, supportingWeaponDefs, tweaks: {},
    });
    const pinnedLua = compileTweakDefsLua({
      currentTweakDefsLua: '', customUnitClones: [], buildMenuWizardSteps: [],
      disabledUnitIds: [], unitBuildOptions: {},
      supportingWeaponDefs: [{ ...supportingWeaponDefs[0], alwaysExport: true }], tweaks: {},
    });

    expect(localOnlyLua).not.toContain('editp_supporting_weapondefs');
    expect(pinnedLua).toContain('unused_child');
  });

  it('targets one carrier controller WeaponDef without rewriting every weapon or child UnitDef', () => {
    const lua = generateCarrierLinkagesBlockLua({
      armdronecarry: {
        editp_carrier_weapondef: 'plasma',
        'customparams.carried_unit': 'armdrone',
        'customparams.spawns_name': 'armdrone corvamp',
        'customparams.maxunits': '8',
        'customparams.startingdronecount': '2',
        'customparams.droneammo': '6',
        'customparams.spawnrate': '4',
        'customparams.metalcost': '25',
        'customparams.energycost': '600',
        'customparams.enabledocking': true,
        'customparams.manualdrones': true,
        'customparams.docktohealthreshold': 65,
        'customparams.carrierdeaththroe': 'release',
        'customparams.spawns_surface': 'SEA',
      },
    });

    expect(lua).toContain('editp_find_carrier_weapondef(u, entry.targetWeaponDef)');
    expect(lua).toContain('wDef.customparams.carried_unit = table.concat(entry.allChildren, " ")');
    expect(lua).toContain('wDef.customparams.docktohealthreshold = entry.dockToHealThreshold');
    expect(lua).toContain('wDef.customparams.manualdrones = entry.manualDrones and "1" or nil');
    expect(lua).toContain('wDef.customparams.enabledocking = entry.dockingEnabled and "1" or "0"');
    expect(lua).not.toContain('wDef.customparams.stockpilelimit');
    expect(lua).toContain('wDef.customparams.droneairtime = entry.droneAirTime and tostring(entry.droneAirTime) or nil');
    expect(lua).not.toContain('wDef.stockpile = true');
    expect(lua).not.toContain('for _, wDef in pairs(u.weapondefs)');
    expect(lua).not.toContain('wDef.coverage');
    expect(lua).not.toContain('childDef.canselect');
    expect(lua).not.toContain('customparams.is_controllable');
    expect(lua).not.toContain('customparams.spawns_name =');
  });

  it('does not duplicate canonical weapon-slot carrier edits in Definitions Lua', () => {
    const lua = generateCarrierLinkagesBlockLua({
      armdronecarry: {
        editp_carrier_slot: '1',
        editp_carrier_weapondef: 'plasma',
        weapon_slot_1_carried_unit: 'armdrone',
        weapon_slot_1_maxunits: '12',
        weapon_slot_1_spawnrate: '3',
      },
    });

    expect(lua).toBe('');
  });

  it('compiles equivalent project state to byte-identical Definitions Lua', () => {
    const cloneA = {
      baseId: 'armflash',
      newId: 'zeta_clone',
      displayName: 'Zeta',
      builderIds: ['armlab'],
      weaponSwaps: {
        2: { sourceUnitId: 'corak', sourceWeaponDefKey: 'laser' },
        1: { sourceUnitId: 'armflash', sourceWeaponDefKey: 'laser' },
      },
    };
    const cloneB = {
      baseId: 'corak',
      newId: 'alpha_clone',
      displayName: 'Alpha',
      builderIds: ['corlab'],
    };
    const deathA = {
      unitId: 'zeta_clone',
      explodeAs: 'mediumexplosiongeneric',
      death: { damage: 300, aoe: 120 },
    };
    const deathB = {
      unitId: 'alpha_clone',
      explodeAs: 'smallexplosiongeneric',
      death: { damage: 100, aoe: 48 },
    };
    const supportA = {
      ownerUnitId: 'zeta_clone',
      key: 'child_weapon',
      definition: { range: 300 },
      mountedSlots: [2, 1],
    };
    const supportB = {
      ownerUnitId: 'alpha_clone',
      key: 'child_weapon',
      definition: { range: 200 },
      mountedSlots: [1],
    };
    const shared = {
      disabledUnitIds: [],
      unitBuildOptions: {},
      projectMeta: { name: 'Stable Project', author: 'Tester', desc: 'Repeatable output' },
      compileFlags: { includeClones: true, includeRosters: true },
      weaponLibrary: [],
    };
    const first = compileTweakDefsLua({
      ...shared,
      currentTweakDefsLua: '\uFEFFlocal retained = true\r\n',
      customUnitClones: [cloneA, cloneB],
      buildMenuWizardSteps: [
        { builderId: 'corlab', add: ['alpha_clone'], remove: [] },
        { builderId: 'armlab', add: ['zeta_clone'], remove: [] },
      ],
      deathExplosionTweaks: [deathA, deathB],
      supportingWeaponDefs: [supportA, supportB],
      tweaks: {
        zeta_clone: { weapon_slot_2_range: 500, weapon_slot_1_damage: 70 },
        alpha_clone: { weapon_slot_1_range: 250 },
      },
    });
    const second = compileTweakDefsLua({
      ...shared,
      currentTweakDefsLua: 'local retained = true\n',
      customUnitClones: [cloneB, cloneA],
      buildMenuWizardSteps: [
        { builderId: 'armlab', add: ['zeta_clone'], remove: [] },
        { builderId: 'corlab', add: ['alpha_clone'], remove: [] },
      ],
      deathExplosionTweaks: [deathB, deathA],
      supportingWeaponDefs: [supportB, supportA],
      tweaks: {
        alpha_clone: { weapon_slot_1_range: 250 },
        zeta_clone: { weapon_slot_1_damage: 70, weapon_slot_2_range: 500 },
      },
    });

    expect(first).toBe(second);
    expect(first).toMatch(/^--Stable Project\n-- Author: Tester\n-- Description: Repeatable output/);
    expect(first).not.toContain('-- Mod Name:');
    expect(first).toContain('-- Generated with BAR Editor');
    expect(first).not.toMatch(/Generated with BAR Editor on \d{4}-\d{2}-\d{2}/);
  });
});
