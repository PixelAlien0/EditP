import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  assertRuntimeCompatibility,
  evaluateRuntimeExpectations,
  executeCompiledBarModules,
} from '../../scripts/lib/bar-runtime-harness.mjs';
import { useCompiledProjectOutputs } from '../hooks/useCompiledProjectOutputs.js';
import { ADVANCED_MECHANICS_RUNTIME_FIXTURES } from './fixtures/advancedMechanicsRuntimeFixtures.js';
import { validateCompiledLobbyModules } from './compilerValidation.js';
import { compileLobbyModules } from './lobbyModules.js';
import { serializeLuaTable } from './tweakSerializer.js';
import { compileTweakDefsLua } from './tweakdefsHelper.js';

const baseArmflash = {
  name: 'Flash',
  description: 'Fast assault tank',
  health: 100,
  customparams: { unitgroup: 'weapon' },
  buildoptions: [],
  weapons: [{ def: 'LASER', onlytargetcategory: 'SURFACE' }],
  weapondefs: {
    laser: {
      range: 300,
      reloadtime: 1,
      damage: { default: 50 },
      customparams: {},
    },
  },
};

function generatedPackage({
  clones = [],
  buildMenuSteps = [],
  tweaks = {},
  supportingWeaponDefs = [],
  deathExplosionTweaks = [],
  units = {},
} = {}) {
  const generatedTweakDefsLua = compileTweakDefsLua({
    currentTweakDefsLua: '',
    customUnitClones: clones,
    buildMenuWizardSteps: buildMenuSteps,
    disabledUnitIds: [],
    unitBuildOptions: { armlab: ['armflash'] },
    projectMeta: null,
    compileFlags: { includeClones: true, includeRosters: true },
    weaponLibrary: [],
    deathExplosionTweaks,
    supportingWeaponDefs,
    tweaks,
  });
  return compileLobbyModules({
    tweakModules: [],
    generatedTweakDefsLua,
    generatedTweakUnitsLua: serializeLuaTable(units),
    base64Options: { padding: false },
  });
}

function compileAdvancedMechanicsFixture(fixture) {
  const { result } = renderHook(() => useCompiledProjectOutputs({
    tweaks: fixture.tweaks || {},
    allUnitsList: fixture.units || [],
    clones: fixture.clones || [],
    defaultsDb: fixture.defaultsDb || {},
    explosionProfiles: fixture.explosionProfiles || {},
    resolveCloneRootId: unitId => fixture.cloneRoots?.[unitId] || unitId,
    getInheritedCloneWeaponSwaps: unitId => fixture.weaponSwaps?.[unitId] || {},
    includeTweaks: true,
    includeClones: true,
    includeRosters: true,
    includeHeader: false,
    tweakDefsLua: '',
    buildMenuSteps: [],
    disabledUnitIds: [],
    activeFactoryRosters: {},
    projectName: 'Advanced mechanics runtime fixture',
    projectAuthor: '',
    projectDesc: '',
    weaponLibrary: [],
    supportingWeaponDefs: fixture.supportingWeaponDefs || [],
    tweakModules: [],
    base64Options: { padding: false },
  }));
  return result.current.compiledLobbyModules;
}

describe('BAR runtime compatibility harness', () => {
  it('preserves shield-orb and advanced/epic-fusion visual dependencies on clones', () => {
    const visualSources = {
      leggatet3: {
        objectname: 'Units/LEGGATET3.s3o',
        script: 'Units/LEGGATET3.cob',
        buildpic: 'LEGGATET3.DDS',
        corpse: 'DEAD',
        featuredefs: { dead: { object: 'Units/leggatet3_dead.s3o' } },
        weapons: [{ def: 'REPULSOR' }],
        weapondefs: { repulsor: { shield: { radius: 710, power: 49400 } } },
        customparams: {
          normaltex: 'unittextures/leg_normal.dds',
          unitgroup: 'util',
          shield_color_mult: 25,
          shield_emit_height: 4,
          shield_emit_offset: -2,
        },
      },
      armafust3: {
        objectname: 'Units/ARMAFUST3.s3o',
        script: 'Units/ARMAFUS.cob',
        buildpic: 'ARMAFUS.DDS',
        customparams: { normaltex: 'unittextures/Arm_normal.dds', unitgroup: 'energy' },
      },
      corafust3: {
        objectname: 'Units/CORAFUST3.s3o',
        script: 'Units/CORAFUS.cob',
        buildpic: 'CORAFUS.DDS',
        customparams: { normaltex: 'unittextures/cor_normal.dds', unitgroup: 'energy' },
      },
      legafust3: {
        objectname: 'Units/LEGAFUST3.s3o',
        script: 'Units/LEGAFUS.cob',
        buildpic: 'LEGAFUS.DDS',
        customparams: { normaltex: 'unittextures/leg_normal.dds', unitgroup: 'energy' },
      },
      scav_armafust3: {
        objectname: 'Units/SCAV_ARMAFUST3.s3o',
        script: 'Units/SCAV_ARMAFUS.cob',
        buildpic: 'scavengers/ARMAFUS.DDS',
        customparams: { normaltex: 'unittextures/scav_normal.dds', unitgroup: 'energy' },
      },
    };
    const clonePairs = [
      ['leggatet3', 'elysium_orb_clone'],
      ['armafust3', 'arm_epic_fusion_clone'],
      ['corafust3', 'cor_epic_fusion_clone'],
      ['legafust3', 'leg_epic_fusion_clone'],
      ['scav_armafust3', 'scav_epic_fusion_clone'],
    ];
    const compiled = generatedPackage({
      clones: clonePairs.map(([baseId, newId]) => ({ baseId, newId, displayName: newId, builderIds: [] })),
    });
    const result = executeCompiledBarModules(compiled, { unitDefs: visualSources });

    assertRuntimeCompatibility(result, {
      unitsExist: clonePairs.map(([, newId]) => newId),
      paths: [
        { path: 'elysium_orb_clone.objectname', equals: 'Units/LEGGATET3.s3o' },
        { path: 'elysium_orb_clone.script', equals: 'Units/LEGGATET3.cob' },
        { path: 'elysium_orb_clone.weapondefs.repulsor.shield.radius', equals: 710 },
        { path: 'elysium_orb_clone.customparams.shield_radius', equals: 710 },
        { path: 'elysium_orb_clone.customparams.shield_power', equals: 49400 },
        { path: 'elysium_orb_clone.customparams.shield_color_mult', equals: 25 },
        { path: 'elysium_orb_clone.customparams.shield_emit_height', equals: 4 },
        { path: 'elysium_orb_clone.customparams.shield_emit_offset', equals: -2 },
        { path: 'arm_epic_fusion_clone.objectname', equals: 'Units/ARMAFUST3.s3o' },
        { path: 'arm_epic_fusion_clone.script', equals: 'Units/ARMAFUS.cob' },
        { path: 'cor_epic_fusion_clone.objectname', equals: 'Units/CORAFUST3.s3o' },
        { path: 'leg_epic_fusion_clone.objectname', equals: 'Units/LEGAFUST3.s3o' },
        { path: 'scav_epic_fusion_clone.objectname', equals: 'Units/SCAV_ARMAFUST3.s3o' },
        { path: 'scav_epic_fusion_clone.script', equals: 'Units/SCAV_ARMAFUS.cob' },
      ],
    });
  });

  it('executes nested clones, Units patches, and build-menu placement', () => {
    const compiled = generatedPackage({
      clones: [
        {
          baseId: 'editp_parent',
          newId: 'editp_child',
          displayName: 'Runtime Child',
          builderIds: ['armlab'],
        },
        {
          baseId: 'armflash',
          newId: 'editp_parent',
          displayName: 'Runtime Parent',
          builderIds: ['armlab'],
        },
      ],
      units: {
        editp_child: {
          health: 900,
          maxvelocity: 4.25,
        },
      },
    });
    const result = executeCompiledBarModules(compiled, {
      unitDefs: {
        armflash: baseArmflash,
        armlab: { name: 'Bot Lab', buildoptions: ['armflash'] },
      },
    });

    assertRuntimeCompatibility(result, {
      unitsExist: ['editp_parent', 'editp_child'],
      paths: [
        { path: 'editp_child.health', equals: 900 },
        { path: 'editp_child.maxvelocity', equals: 4.25 },
        { path: 'editp_child.customparams.i18n_en_humanname', equals: 'Runtime Child' },
      ],
      buildMenus: {
        armlab: {
          includes: ['armflash', 'editp_parent', 'editp_child'],
        },
      },
    });
    expect(result.execution.map(item => item.kind)).toEqual(['defs']);
  });

  it('edits the inherited build menu of a cloned factory producer', () => {
    const compiled = generatedPackage({
      clones: [{
        baseId: 'armavp',
        newId: 'tactical_assault_facility',
        displayName: 'Tactical Assault Facility',
        builderIds: [],
      }],
      buildMenuSteps: [{
        builderId: 'tactical_assault_facility',
        add: ['armflash'],
        remove: ['armmart'],
      }],
    });
    const result = executeCompiledBarModules(compiled, {
      unitDefs: {
        armavp: {
          name: 'Advanced Vehicle Plant',
          buildoptions: ['armbull', 'armmart'],
        },
        armbull: { name: 'Bull' },
        armmart: { name: 'Martyr' },
        armflash: baseArmflash,
      },
    });

    assertRuntimeCompatibility(result, {
      unitsExist: ['tactical_assault_facility'],
      buildMenus: {
        tactical_assault_facility: {
          includes: ['armbull', 'armflash'],
          excludes: ['armmart'],
        },
      },
    });
  });

  it('reconstructs compact string-encoded build menus in exact order', () => {
    const generatedTweakDefsLua = compileTweakDefsLua({
      currentTweakDefsLua: '',
      customUnitClones: [],
      buildMenuWizardSteps: [{
        builderId: 'armlab',
        add: ['armrock'],
        remove: ['armflash'],
        order: ['armck', 'armrock', 'armham'],
      }],
      disabledUnitIds: [],
      unitBuildOptions: {},
      projectMeta: null,
      compileFlags: {
        includeClones: true,
        includeRosters: true,
        compactLuaFormatting: true,
      },
      weaponLibrary: [],
      deathExplosionTweaks: [],
      supportingWeaponDefs: [],
      tweaks: {},
    });
    const compiled = compileLobbyModules({
      tweakModules: [],
      generatedTweakDefsLua,
      generatedTweakUnitsLua: '{}',
    });
    const result = executeCompiledBarModules(compiled, {
      unitDefs: {
        armlab: { buildoptions: ['armflash', 'armham'] },
        armck: {}, armrock: {}, armham: {},
      },
    });

    expect(result.unitDefs.armlab.buildoptions).toEqual(['armck', 'armrock', 'armham']);
  });

  it('applies weapon edits, supporting definitions, and isolated death profiles', () => {
    const compiled = generatedPackage({
      clones: [{
        baseId: 'armflash',
        newId: 'editp_weapons',
        displayName: 'Runtime Weapons',
        builderIds: [],
        weaponSwaps: {
          1: { sourceUnitId: 'armflash', sourceWeaponDefKey: 'laser' },
        },
      }],
      tweaks: {
        editp_weapons: {
          weapon_slot_1_range: 525,
        },
      },
      units: {
        editp_weapons: {
          weapondefs: { laser: { range: 525 } },
        },
      },
      supportingWeaponDefs: [{
        id: 'runtime-cluster',
        ownerUnitId: 'editp_weapons',
        key: 'cluster_child',
        enabled: true,
        mode: 'replace',
        definition: {
          range: 180,
          damage: { default: 24 },
          customparams: { cluster_number: 3 },
        },
        mountedSlots: [2],
      }],
      deathExplosionTweaks: [{
        unitId: 'editp_weapons',
        explodeAs: 'runtimeExplosion',
        sources: {
          death: {
            definition: {
              areaofeffect: 96,
              damage: { default: 200 },
              customparams: { unitexplosion: 1 },
            },
          },
        },
        death: { damage: 4000, aoe: 360 },
      }],
    });
    const result = executeCompiledBarModules(compiled, {
      unitDefs: { armflash: baseArmflash },
    });

    assertRuntimeCompatibility(result, {
      unitsExist: ['editp_weapons'],
      paths: [
        { path: 'editp_weapons.weapondefs.laser.range', equals: 525 },
        { path: 'editp_weapons.weapondefs.cluster_child.damage.default', equals: 24 },
        { path: 'editp_weapons.weapondefs.editp_death.damage.default', equals: 4000 },
        { path: 'editp_weapons.weapondefs.editp_death.areaofeffect', equals: 360 },
        { path: 'editp_weapons.weapons.1.def', equals: 'CLUSTER_CHILD' },
        { path: 'editp_weapons.explodeas', equals: 'editp_death' },
      ],
    });
  });

  it('keeps Weapon Lab clones mounted and targets their generated WeaponDef with later edits', () => {
    const blueprint = {
      id: 'weapon_madsam_copy',
      name: 'MADSAM copy',
      sourceUnitId: 'cormadsam',
      sourceWeaponDefKey: 'madsam_missile',
      sourceValues: {},
      overrides: {},
    };
    const weaponSwap = {
      sourceUnitId: 'cormadsam',
      sourceWeaponDefKey: 'madsam_missile',
      libraryWeaponId: blueprint.id,
    };
    const { result: compiledOutput } = renderHook(() => useCompiledProjectOutputs({
      tweaks: {
        allmdt2: {
          weapon_slot_1_interceptor: 2,
          weapon_slot_1_targetable: 0,
          weapon_slot_1_coverage: 500,
          weapon_slot_1_range: 500,
        },
      },
      allUnitsList: [
        { id: 'allmdt2', name: 'Missile Defense', isClone: true },
        { id: 'cormadsam', name: 'MADSAM', isClone: false },
      ],
      clones: [{
        baseId: 'legapopupdef',
        newId: 'allmdt2',
        displayName: 'Missile Defense',
        builderIds: [],
        weaponSwaps: { 1: weaponSwap },
      }],
      defaultsDb: {
        legapopupdef: { weaponSlots: [{ slot: 1, defKey: 'advanced_riot_cannon' }] },
        cormadsam: { weaponSlots: [{ slot: 1, defKey: 'madsam_missile', range: 840 }] },
      },
      explosionProfiles: {},
      resolveCloneRootId: unitId => unitId === 'allmdt2' ? 'legapopupdef' : unitId,
      getInheritedCloneWeaponSwaps: unitId => unitId === 'allmdt2' ? { 1: weaponSwap } : {},
      includeTweaks: true,
      includeClones: true,
      includeRosters: true,
      includeHeader: false,
      tweakDefsLua: '',
      buildMenuSteps: [],
      disabledUnitIds: [],
      activeFactoryRosters: {},
      projectName: 'MADSAM runtime regression',
      projectAuthor: '',
      projectDesc: '',
      unitDescriptions: {},
      weaponLibrary: [blueprint],
      supportingWeaponDefs: [],
      tweakModules: [],
      base64Options: { padding: false },
    }));

    const runtime = executeCompiledBarModules(compiledOutput.current.compiledLobbyModules, {
      unitDefs: {
        legapopupdef: {
          weapons: [{ def: 'ADVANCED_RIOT_CANNON' }],
          weapondefs: { advanced_riot_cannon: { range: 600, damage: { default: 120 } } },
        },
        cormadsam: {
          weapons: [{ def: 'MADSAM_MISSILE', onlytargetcategory: 'VTOL' }],
          weapondefs: {
            madsam_missile: {
              range: 840,
              weaponvelocity: 1250,
              tracks: true,
              damage: { default: 0, vtol: 76 },
            },
          },
        },
      },
    });

    assertRuntimeCompatibility(runtime, {
      unitsExist: ['allmdt2'],
      paths: [
        { path: 'allmdt2.weapons.0.def', equals: 'EDITP_WEAPON_MADSAM_COPY' },
        { path: 'allmdt2.weapons.0.onlytargetcategory', equals: 'VTOL' },
        { path: 'allmdt2.weapondefs.editp_weapon_madsam_copy.interceptor', equals: 2 },
        { path: 'allmdt2.weapondefs.editp_weapon_madsam_copy.targetable', equals: 0 },
        { path: 'allmdt2.weapondefs.editp_weapon_madsam_copy.coverage', equals: 500 },
        { path: 'allmdt2.weapondefs.editp_weapon_madsam_copy.range', equals: 500 },
        { path: 'allmdt2.weapondefs.editp_weapon_madsam_copy.tracks', equals: true },
      ],
    });
    expect(runtime.unitDefs.allmdt2.weapondefs.madsam_missile).toBeUndefined();
  });

  it('materializes multi-drone carrier metadata on the selected WeaponDef', () => {
    const compiled = generatedPackage({
      tweaks: {
        editp_carrier: {
          editp_carrier_weapondef: 'dronegun',
          editp_carrier_roster: 'armdrone corvamp armflea',
          'customparams.carried_unit': 'armdrone',
          'customparams.maxunits': 8,
          'customparams.startingdronecount': 3,
          'customparams.droneammo': 6,
          'customparams.spawnrate': 4,
          'customparams.metalcost': 25,
          'customparams.energycost': 600,
          'customparams.enabledocking': false,
          'customparams.manualdrones': true,
          'customparams.carrierdeaththroe': 'release',
          'customparams.spawns_surface': 'LAND',
        },
      },
    });
    const result = executeCompiledBarModules(compiled, {
      unitDefs: {
        editp_carrier: {
          weapons: [{ def: 'DRONEGUN' }],
          weapondefs: {
            dronegun: {
              range: 500,
              customparams: { carried_unit: 'armdrone' },
            },
          },
        },
        armdrone: { health: 100 },
        corvamp: { health: 200 },
        armflea: { health: 50 },
      },
    });

    assertRuntimeCompatibility(result, {
      paths: [
        { path: 'editp_carrier.weapondefs.dronegun.customparams.carried_unit', equals: 'armdrone corvamp armflea' },
        { path: 'editp_carrier.weapondefs.dronegun.customparams.maxunits', equals: '8 8 8' },
        { path: 'editp_carrier.weapondefs.dronegun.customparams.startingdronecount', equals: '3 3 3' },
        { path: 'editp_carrier.weapondefs.dronegun.customparams.droneammo', equals: '6 6 6' },
        { path: 'editp_carrier.weapondefs.dronegun.customparams.spawnrate', equals: '4' },
        { path: 'editp_carrier.weapondefs.dronegun.customparams.enabledocking', equals: '0' },
        { path: 'editp_carrier.weapondefs.dronegun.customparams.manualdrones', equals: '1' },
        { path: 'editp_carrier.weapondefs.dronegun.customparams.carrierdeaththroe', equals: 'release' },
        { path: 'editp_carrier.weapondefs.dronegun.customparams.spawns_surface', equals: 'LAND' },
      ],
    });
  });

  it('reports expectation failures without mutating the runtime snapshot', () => {
    const result = {
      unitDefs: { armlab: { buildoptions: ['armflash'] } },
      weaponDefs: {},
    };
    const issues = evaluateRuntimeExpectations(result, {
      unitsExist: ['missing_clone'],
      buildMenus: { armlab: { includes: ['missing_clone'] } },
    });

    expect(issues.map(issue => issue.code)).toEqual([
      'UnitDefs-missing',
      'build-menu-unit-missing',
    ]);
    expect(result.unitDefs.armlab.buildoptions).toEqual(['armflash']);
  });

  it('rejects imported Lua unless execution is explicitly opted in', () => {
    const compiled = compileLobbyModules({
      tweakModules: [{
        id: 'imported-runtime',
        kind: 'defs',
        label: 'Imported runtime fixture',
        rawLua: 'UnitDefs.armflash.health = 999',
        enabled: true,
        converted: false,
        stage: 'before-editor',
        order: 0,
      }],
      generatedTweakDefsLua: '',
      generatedTweakUnitsLua: '',
      base64Options: { padding: false },
    });

    expect(() => executeCompiledBarModules(compiled, {
      unitDefs: { armflash: baseArmflash },
    })).toThrow(/Imported Lua is disabled/);
    const optedIn = executeCompiledBarModules(compiled, {
      unitDefs: { armflash: baseArmflash },
      allowImportedModules: true,
    });
    expect(optedIn.unitDefs.armflash.health).toBe(999);
  });

  it('names the failing lobby field and stops runaway generated Lua', () => {
    const runtimeFailure = compileLobbyModules({
      tweakModules: [],
      generatedTweakDefsLua: 'error("runtime fixture failure")',
      generatedTweakUnitsLua: '',
      base64Options: { padding: false },
    });
    expect(() => executeCompiledBarModules(runtimeFailure, {
      unitDefs: { armflash: baseArmflash },
    })).toThrow(/tweakdefs failed at runtime.*runtime fixture failure/);

    const runaway = compileLobbyModules({
      tweakModules: [],
      generatedTweakDefsLua: 'while true do end',
      generatedTweakUnitsLua: '',
      base64Options: { padding: false },
    });
    expect(() => executeCompiledBarModules(runaway, {
      unitDefs: {},
      instructionLimit: 1000,
    })).toThrow(/Instruction budget exceeded in tweakdefs/);
  });
});

describe('backend compiler overhaul runtime verification', () => {
  it('applies clone_unit and clone_patch blueprint overrides accurately in Fengari', () => {
    const blueprint = {
      id: 'weapon_rose',
      name: 'Rose Cannon',
      sourceUnitId: 'armflash',
      sourceWeaponDefKey: 'laser',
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
    };
    const generatedTweakDefsLua = compileTweakDefsLua({
      currentTweakDefsLua: '',
      customUnitClones: [{
        baseId: 'armflash',
        newId: 'rose_clone',
        displayName: 'Rose Clone',
        builderIds: [],
        weaponSwaps: {
          1: {
            sourceUnitId: 'armflash',
            sourceWeaponDefKey: 'laser',
            libraryWeaponId: blueprint.id,
          },
        },
      }],
      buildMenuWizardSteps: [],
      disabledUnitIds: [],
      unitBuildOptions: {},
      compileFlags: { includeClones: true, includeRosters: true },
      weaponLibrary: [blueprint],
    });
    const compiled = compileLobbyModules({
      tweakModules: [],
      generatedTweakDefsLua,
      generatedTweakUnitsLua: '{\n}',
    });
    const result = executeCompiledBarModules(compiled, {
      unitDefs: { armflash: baseArmflash },
    });

    assertRuntimeCompatibility(result, {
      unitsExist: ['rose_clone'],
      paths: [
        { path: 'rose_clone.weapondefs.editp_weapon_rose.damage.default', equals: 240 },
        { path: 'rose_clone.weapondefs.editp_weapon_rose.reloadtime', equals: 2 },
        { path: 'rose_clone.weapondefs.editp_weapon_rose.shield.radius', equals: 900 },
        { path: 'rose_clone.weapondefs.editp_weapon_rose.shield.power', equals: 8000 },
        { path: 'rose_clone.weapondefs.editp_weapon_rose.tracks', equals: true },
        { path: 'rose_clone.weapondefs.editp_weapon_rose.turnrate', equals: 42000 },
        { path: 'rose_clone.weapondefs.editp_weapon_rose.soundstart', equals: 'custom_fire' },
        { path: 'rose_clone.weapondefs.editp_weapon_rose.customparams.cluster_number', equals: 6 },
        { path: 'rose_clone.customparams.shield_radius', equals: 900 },
        { path: 'rose_clone.customparams.shield_power', equals: 8000 },
        { path: 'rose_clone.weapons.0.onlytargetcategory', equals: 'SURFACE' },
        { path: 'rose_clone.weapons.0.maxangledif', equals: 35 },
      ],
    });
  });

  it('merges oversized spilled unit patches across tweakunits and tweakdefs without loss', () => {
    const hugeWeaponDefs = Object.fromEntries(
      Array.from({ length: 18 }, (_, idx) => [
        `mega_weapon_${idx}`,
        { range: 600 + idx, description: 'payload'.repeat(160), damage: { default: 500 + idx } },
      ]),
    );
    const compiled = compileLobbyModules({
      tweakModules: [],
      generatedTweakDefsLua: '',
      generatedTweakUnitsLua: serializeLuaTable({
        armflash: { health: 90000, weapondefs: hugeWeaponDefs },
      }),
    }, { compactGenerated: false, deduplicate: false });

    expect(compiled.overflow).toBe(false);
    expect(validateCompiledLobbyModules(compiled).canExport).toBe(true);
    const result = executeCompiledBarModules(compiled, {
      unitDefs: { armflash: baseArmflash },
    });
    assertRuntimeCompatibility(result, {
      paths: [
        { path: 'armflash.health', equals: 90000 },
        ...Array.from({ length: 18 }, (_, idx) => ([
          { path: `armflash.weapondefs.mega_weapon_${idx}.range`, equals: 600 + idx },
          { path: `armflash.weapondefs.mega_weapon_${idx}.damage.default`, equals: 500 + idx },
        ])).flat(),
      ],
    });
  });

  it('compiles and executes a ScavengerBuff-scale 60-unit / 31-clone / 38-roster project in Safe, Balanced, and Maximum', () => {
    const baseUnits = {};
    const defaultsDb = {};
    const allUnitsList = [];
    const tweaks = {};
    const clones = [];
    const buildMenuSteps = [];
    const activeFactoryRosters = {};

    for (let i = 0; i < 60; i += 1) {
      const id = `unit_${i}`;
      baseUnits[id] = {
        ...structuredClone(baseArmflash),
        name: `Unit ${i}`,
        buildoptions: [],
      };
      defaultsDb[id] = {
        health: 500,
        weaponSlots: [{ slot: 1, defKey: 'laser', range: 300 }],
      };
      allUnitsList.push({ id, name: `Unit ${i}`, isClone: false });
      tweaks[id] = {
        health: String(1000 + i * 250),
        mass: String(500 + i * 10),
        stealth: 'true',
        'customparams.scavcustomsquad': 'true',
        'customparams.scavsquadbehavior': i < 40 ? 'berserk' : 'raider',
        'customparams.scavsquadbehaviorchance': '1',
        'customparams.scavsquadbehaviordistance': i < 30 ? '1000' : '2000',
        'customparams.scavsquadrarity': 'basic',
        'customparams.scavsquadunitsamount': String(10 + (i % 7) * 5),
        'customparams.scavsquadweight': '100',
        weapon_slot_1_range: String(400 + i * 5),
      };
    }

    for (let i = 0; i < 31; i += 1) {
      const newId = `scav_clone_${i}`;
      const baseId = i >= 26 ? `scav_clone_${i - 26}` : `unit_${i}`;
      clones.push({
        baseId,
        newId,
        displayName: `Scavenger Clone ${i}`,
        builderIds: [`unit_${i % 38}`],
        weaponSwaps: i % 3 === 0 ? {
          1: { sourceUnitId: `unit_${(i + 1) % 60}`, sourceWeaponDefKey: 'laser' },
        } : undefined,
      });
      allUnitsList.push({ id: newId, name: `Scavenger Clone ${i}`, isClone: true });
    }

    for (let i = 0; i < 38; i += 1) {
      const builderId = `unit_${i}`;
      activeFactoryRosters[builderId] = ['unit_0', 'unit_1'];
      buildMenuSteps.push({
        builderId,
        add: [`scav_clone_${i % 31}`, `unit_${(i + 2) % 60}`],
        remove: ['unit_1'],
      });
    }

    const resolveCloneRootId = unitId => {
      let current = unitId;
      for (let step = 0; step < 8; step += 1) {
        const clone = clones.find(item => item.newId === current);
        if (!clone) return current;
        current = clone.baseId;
      }
      return current;
    };

    const getInheritedCloneWeaponSwaps = unitId => {
      const clone = clones.find(item => item.newId === unitId);
      return clone?.weaponSwaps || {};
    };

    for (const profile of ['safe', 'balanced', 'maximum']) {
      const { result: out } = renderHook(() => useCompiledProjectOutputs({
        tweaks,
        allUnitsList,
        clones,
        defaultsDb,
        explosionProfiles: {},
        resolveCloneRootId,
        getInheritedCloneWeaponSwaps,
        includeTweaks: true,
        includeClones: true,
        includeRosters: true,
        includeHeader: true,
        tweakDefsLua: '',
        buildMenuSteps,
        disabledUnitIds: [],
        activeFactoryRosters,
        projectName: 'ScavengerBuff(SunlessK)',
        projectAuthor: 'StressFixture',
        projectDesc: '60 units / 31 clones / 38 rosters',
        unitDescriptions: {},
        weaponLibrary: [],
        supportingWeaponDefs: [],
        tweakModules: [],
        exportOptimizationProfile: profile,
      }));

      const compiled = out.current.compiledLobbyModules;
      expect(compiled.overflow).toBe(false);
      expect(validateCompiledLobbyModules(compiled).canExport).toBe(true);

      const runtime = executeCompiledBarModules(compiled, { unitDefs: baseUnits });
      assertRuntimeCompatibility(runtime, {
        unitsExist: ['scav_clone_0', 'scav_clone_30'],
        paths: [
          { path: 'unit_0.health', equals: 1000 },
          { path: 'unit_0.stealth', equals: true },
          { path: 'unit_0.customparams.scavcustomsquad', equals: true },
          { path: 'unit_0.customparams.scavsquadbehavior', equals: 'berserk' },
          { path: 'unit_45.customparams.scavsquadbehavior', equals: 'raider' },
          { path: 'unit_45.customparams.scavsquadbehaviordistance', equals: 2000 },
          { path: 'unit_0.weapondefs.laser.range', equals: 400 },
        ],
        buildMenus: {
          unit_0: { includes: ['scav_clone_0', 'unit_2'], excludes: ['unit_1'] },
        },
      });
    }
  });
});

describe('advanced mechanics BAR runtime fixtures', () => {
  it.each(ADVANCED_MECHANICS_RUNTIME_FIXTURES)(
    '$id — $description',
    fixture => {
      const compiled = compileAdvancedMechanicsFixture(fixture);
      const result = executeCompiledBarModules(compiled, {
        unitDefs: fixture.runtimeUnitDefs,
        weaponDefs: fixture.runtimeWeaponDefs || {},
      });

      assertRuntimeCompatibility(result, fixture.expectations);
      expect(result.status).toBe('passed');
      expect(result.execution.length).toBeGreaterThan(0);
    },
  );
});
