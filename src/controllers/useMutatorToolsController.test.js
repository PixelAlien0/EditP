import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  buildRandomMutations,
  computeBulkUpdates,
  useMutatorToolsController,
} from './useMutatorToolsController.js';
import { CHAOS_MODULE_ID, CHAOS_SPAWN_MODULE_ID } from '../utils/chaosRandomizer.js';

const identityResolve = unitId => unitId;

const DEFAULTS_DB = {
  armflash: {
    health: 1000,
    metalcost: 200,
    energycost: 1600,
    buildtime: 2500,
    maxvelocity: 2.5,
    weaponSlots: [
      { slot: 1, damage: 220, range: 330, reload: 2.5 },
    ],
  },
  corvoy: {
    health: 800,
    metalcost: 150,
    energycost: 900,
    buildtime: 1800,
    maxvelocity: 0,
    weaponSlots: [],
  },
};

describe('computeBulkUpdates', () => {
  const units = [{ id: 'armflash' }, { id: 'corvoy' }];

  it('requires an explicit unit selection', () => {
    const preview = computeBulkUpdates([], DEFAULTS_DB, {}, {
      statKey: 'health',
      changeValue: 10,
      mode: 'percent',
      resolveCloneRootId: identityResolve,
    });

    expect(preview.blocked).toBe(true);
    expect(preview.error).toContain('Select at least one unit');
    expect(preview.estimatedBase64Chars).toBe(0);
  });

  it('applies percent mode against defaults when no tweaks exist', () => {
    const { updates, count } = computeBulkUpdates(units, DEFAULTS_DB, {}, {
      statKey: 'health',
      changeValue: 10,
      mode: 'percent',
      resolveCloneRootId: identityResolve,
    });

    expect(count).toBe(2);
    expect(updates).toEqual([
      { unitId: 'armflash', key: 'health', value: '1100' },
      { unitId: 'corvoy', key: 'health', value: '880' },
    ]);
  });

  it('prefers existing tweaks over defaults as the adjustment base', () => {
    const tweaks = { armflash: { health: '500' } };
    const { updates } = computeBulkUpdates(units, DEFAULTS_DB, tweaks, {
      statKey: 'health',
      changeValue: 20,
      mode: 'percent',
      resolveCloneRootId: identityResolve,
    });

    expect(updates[0]).toEqual({ unitId: 'armflash', key: 'health', value: '600' });
    expect(updates[1]).toEqual({ unitId: 'corvoy', key: 'health', value: '960' });
  });

  it('applies fixed mode additively', () => {
    const { updates } = computeBulkUpdates(units, DEFAULTS_DB, {}, {
      statKey: 'metalcost',
      changeValue: -50,
      mode: 'fixed',
      resolveCloneRootId: identityResolve,
    });

    expect(updates).toEqual([
      { unitId: 'armflash', key: 'metalcost', value: '150' },
      { unitId: 'corvoy', key: 'metalcost', value: '100' },
    ]);
  });

  it('clamps health and build time to engine-safe minimums', () => {
    const clamped = computeBulkUpdates([{ id: 'corvoy' }], DEFAULTS_DB, {}, {
      statKey: 'health',
      changeValue: -100,
      mode: 'percent',
      resolveCloneRootId: identityResolve,
    });
    expect(clamped.updates[0].value).toBe('1');

    const unclamped = computeBulkUpdates([{ id: 'corvoy' }], DEFAULTS_DB, {}, {
      statKey: 'buildtime',
      changeValue: -9999,
      mode: 'fixed',
      resolveCloneRootId: identityResolve,
    });
    expect(unclamped.updates[0].value).toBe('1');
  });

  it('adjusts every weapon slot for the all-weapons stat keys', () => {
    const { updates, count } = computeBulkUpdates([{ id: 'armflash' }], DEFAULTS_DB, {}, {
      statKey: 'all_weapons_damage',
      changeValue: 50,
      mode: 'percent',
      resolveCloneRootId: identityResolve,
    });

    expect(count).toBe(1);
    expect(updates).toEqual([
      { unitId: 'armflash', key: 'weapon_slot_1_damage', value: '330' },
    ]);

    const rangeUpdates = computeBulkUpdates([{ id: 'armflash' }], DEFAULTS_DB, {}, {
      statKey: 'all_weapons_range',
      changeValue: -30,
      mode: 'fixed',
      resolveCloneRootId: identityResolve,
    });
    expect(rangeUpdates.updates).toEqual([
      { unitId: 'armflash', key: 'weapon_slot_1_range', value: '300' },
    ]);
  });

  it('clamps weapon slot values at zero and honors existing weapon tweaks', () => {
    const tweaks = { armflash: { weapon_slot_1_damage: '100' } };
    const { updates } = computeBulkUpdates([{ id: 'armflash' }], DEFAULTS_DB, tweaks, {
      statKey: 'all_weapons_damage',
      changeValue: -500,
      mode: 'fixed',
      resolveCloneRootId: identityResolve,
    });

    expect(updates).toEqual([
      { unitId: 'armflash', key: 'weapon_slot_1_damage', value: '0' },
    ]);
  });

  it('resolves clone units against their root defaults', () => {
    const { updates } = computeBulkUpdates([{ id: 'armflash_mk2', isClone: true }], DEFAULTS_DB, {}, {
      statKey: 'health',
      changeValue: 10,
      mode: 'percent',
      resolveCloneRootId: () => 'armflash',
    });

    expect(updates).toEqual([
      { unitId: 'armflash_mk2', key: 'health', value: '1100' },
    ]);
  });

  it('skips fields that do not exist instead of inventing zero-valued edits', () => {
    const preview = computeBulkUpdates(units, DEFAULTS_DB, {}, {
      statKey: 'mass',
      changeValue: 10,
      mode: 'percent',
      resolveCloneRootId: identityResolve,
    });

    expect(preview.updates).toEqual([]);
    expect(preview.blocked).toBe(true);
    expect(preview.skippedFieldCount).toBe(2);
    expect(preview.warnings[0]).toContain('2 missing or non-numeric fields');
  });

  it('blocks no-op writes and reports unchanged fields', () => {
    const preview = computeBulkUpdates(units, DEFAULTS_DB, {}, {
      statKey: 'health',
      changeValue: 0,
      mode: 'percent',
      resolveCloneRootId: identityResolve,
    });

    expect(preview.updates).toEqual([]);
    expect(preview.blocked).toBe(true);
    expect(preview.unchangedFieldCount).toBe(2);
  });

  it('returns a reviewable before and after ledger', () => {
    const preview = computeBulkUpdates([{ id: 'armflash', name: 'Flash' }], DEFAULTS_DB, {}, {
      statKey: 'all_weapons_reload',
      changeValue: -20,
      mode: 'percent',
      resolveCloneRootId: identityResolve,
    });

    expect(preview.previewRows).toEqual([expect.objectContaining({
      unitName: 'Flash',
      fieldLabel: 'All weapon reload · slot 1',
      before: '2.5',
      after: '2',
      source: 'BAR',
    })]);
    expect(preview.affectedFieldCount).toBe(1);
    expect(preview.estimatedLuaChars).toBeGreaterThan(0);
    expect(preview.estimatedBase64Chars).toBeGreaterThan(preview.estimatedLuaChars);
  });

  it('flags large explicit selections for a second confirmation', () => {
    const largeUnits = Array.from({ length: 101 }, (_, index) => ({ id: `unit_${index}` }));
    const largeDefaults = Object.fromEntries(largeUnits.map(unit => [unit.id, { health: 100 }]));
    const preview = computeBulkUpdates(largeUnits, largeDefaults, {}, {
      statKey: 'health',
      changeValue: 10,
      mode: 'percent',
      resolveCloneRootId: identityResolve,
    });

    expect(preview.affectedUnitCount).toBe(101);
    expect(preview.requiresLargeScopeConfirmation).toBe(true);
    expect(preview.warnings).toEqual(expect.arrayContaining([expect.stringContaining('Large batch')]));
  });
});

describe('buildRandomMutations', () => {
  const ALL_DOMAINS = { economy: true, durability: true, mobility: true, weapons: true };

  const buildRng = values => {
    let index = 0;
    return () => values[index++ % values.length];
  };

  it('emits typed clamped numbers using the minimum ratio when RNG returns zero', () => {
    const mutations = buildRandomMutations([{ id: 'armflash' }], DEFAULTS_DB, {
      intensity: 'balanced',
      domains: ALL_DOMAINS,
      resolveCloneRootId: identityResolve,
    }, buildRng([0]));

    expect(mutations).toEqual([
      { unitId: 'armflash', key: 'health', value: 650 },
      { unitId: 'armflash', key: 'metalcost', value: 130 },
      { unitId: 'armflash', key: 'energycost', value: 1040 },
      { unitId: 'armflash', key: 'buildtime', value: 1625 },
      { unitId: 'armflash', key: 'maxvelocity', value: 1.6 },
      { unitId: 'armflash', key: 'weapon_slot_1_damage', value: 143 },
      { unitId: 'armflash', key: 'weapon_slot_1_range', value: 215 },
      { unitId: 'armflash', key: 'weapon_slot_1_reload', value: 1.63 },
    ]);
  });

  it('uses the maximum ratio when the RNG returns one', () => {
    const mutations = buildRandomMutations([{ id: 'armflash' }], DEFAULTS_DB, {
      intensity: 'cautious',
      domains: { economy: false, durability: true, mobility: false, weapons: false },
      resolveCloneRootId: identityResolve,
    }, buildRng([1]));

    expect(mutations).toEqual([
      { unitId: 'armflash', key: 'health', value: 1150 },
    ]);
  });

  it('skips zero-velocity and weaponless units and returns typed numbers for arcade mode', () => {
    const mutations = buildRandomMutations([{ id: 'corvoy' }], DEFAULTS_DB, {
      intensity: 'chaos',
      domains: { economy: false, durability: true, mobility: true, weapons: true },
      resolveCloneRootId: identityResolve,
    }, buildRng([0.5]));

    expect(mutations).toEqual([
      { unitId: 'corvoy', key: 'health', value: 840 },
    ]);
  });

  it('only emits mutations for enabled domains', () => {
    const mutations = buildRandomMutations([{ id: 'armflash' }], DEFAULTS_DB, {
      intensity: 'balanced',
      domains: { economy: true, durability: false, mobility: false, weapons: false },
      resolveCloneRootId: identityResolve,
    }, buildRng([0]));

    expect(mutations.map(mutation => mutation.key)).toEqual([
      'metalcost', 'energycost', 'buildtime',
    ]);
  });

  it('skips units without defaults and resolves clones to their root', () => {
    const mutations = buildRandomMutations([
      { id: 'unknown_unit' },
      { id: 'armflash_mk2', isClone: true },
    ], DEFAULTS_DB, {
      intensity: 'balanced',
      domains: { economy: false, durability: true, mobility: false, weapons: false },
      resolveCloneRootId: () => 'armflash',
    }, buildRng([0]));

    expect(mutations).toEqual([
      { unitId: 'armflash_mk2', key: 'health', value: 650 },
    ]);
  });

  it('is deterministic by seed when no RNG is injected', () => {
    const run1 = buildRandomMutations([{ id: 'armflash' }], DEFAULTS_DB, {
      intensity: 'balanced',
      seed: 'deterministic-seed-42',
      domains: { economy: false, durability: true, mobility: false, weapons: false },
      resolveCloneRootId: identityResolve,
    });
    const run2 = buildRandomMutations([{ id: 'armflash' }], DEFAULTS_DB, {
      intensity: 'balanced',
      seed: 'deterministic-seed-42',
      domains: { economy: false, durability: true, mobility: false, weapons: false },
      resolveCloneRootId: identityResolve,
    });

    expect(run1).toHaveLength(1);
    expect(run1).toEqual(run2);
    expect(typeof run1[0].value).toBe('number');
    expect(run1[0].value).toBeGreaterThanOrEqual(650);
    expect(run1[0].value).toBeLessThanOrEqual(1350);
  });

  it('installs the Chaos Lua module in lua-loop mode when all stat domains are off but luaSpawnUnits is enabled', () => {
    const transactProject = vi.fn();
    const showToast = vi.fn();
    const { result } = renderHook(() => useMutatorToolsController({
      allUnitsList: [{ id: 'armflash', name: 'Stout' }],
      defaultsDb: DEFAULTS_DB,
      tweaks: {},
      clones: [],
      tweakModules: [],
      activeFactoryRosters: {},
      activeCollectionUnits: [],
      bulkTargetUnits: [],
      filteredUnits: [],
      selectedUnit: null,
      resolveCloneRootId: identityResolve,
      transactProject,
      setTweaks: vi.fn(),
      showToast,
    }));

    act(() => {
      result.current.updateChaosConfig({
        outputMode: 'lua-loop',
        luaSpawnUnits: true,
        spawnCount: 3,
        domains: {
          durability: false,
          economy: false,
          mobility: false,
          weapons: false,
          colorRave: false,
          soundShuffle: false,
          weaponSwap: false,
        },
      });
    });

    act(() => {
      result.current.handleApplyChaos();
    });

    expect(transactProject).toHaveBeenCalledTimes(1);
    const updater = transactProject.mock.calls[0][0];
    const nextState = updater({ tweakModules: [], includeTweaks: false });
    expect(nextState.includeTweaks).toBe(true);
    expect(nextState.tweakModules).toHaveLength(1);
    expect(nextState.tweakModules[0].id).toBe(CHAOS_MODULE_ID);
    expect(nextState.tweakModules[0].rawLua).toContain('for i=1,3 do');
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Installed Chaos Lua module'));
  });

  it('installs split 2-slot Chaos modules when maxed out and removes both on handleRemoveChaosModule', () => {
    const db = {};
    const units = [];
    for (let i = 0; i < 20; i += 1) {
      const id = `armtest_${i}`;
      db[id] = {
        health: 500 + i * 100, metalcost: 100 + i * 20, maxvelocity: 60, sightdistance: 400,
        weaponSlots: [{ slot: 1, defKey: `w_${i}`, damage: 50, range: 300, reload: 0.8, velocity: 500, onlytargetcategory: 'SURFACE' }],
      };
      units.push({ id, name: `Test Unit ${i}` });
    }
    const transactProject = vi.fn();
    const showToast = vi.fn();
    const { result } = renderHook(() => useMutatorToolsController({
      allUnitsList: units,
      defaultsDb: db,
      tweaks: {},
      clones: [],
      tweakModules: [],
      activeFactoryRosters: {},
      activeCollectionUnits: [],
      bulkTargetUnits: [],
      filteredUnits: [],
      selectedUnit: null,
      resolveCloneRootId: identityResolve,
      transactProject,
      setTweaks: vi.fn(),
      showToast,
    }));

    act(() => {
      result.current.updateChaosConfig({
        outputMode: 'lua-loop',
        factionFilter: 'scav',
        intensity: 'cursed',
        luaSpawnUnits: true,
        spawnCount: 20,
        spawnTarget: 'both',
        spawnDomain: 'all',
        spawnWeaponSwap: true,
        includeTurretWeapons: true,
        includeTurretHulls: true,
        autoBalanceCost: true,
        domains: {
          durability: true, economy: true, mobility: true, weapons: true,
          wildFirepower: true, shields: true, buildEco: true,
          colorRave: true, soundShuffle: true, weaponSwap: true,
        },
      });
    });

    expect(result.current.chaosLuaSlotCount).toBe(2);

    act(() => {
      result.current.handleApplyChaos();
    });
    const installUpdater = transactProject.mock.calls[0][0];
    const installed = installUpdater({ tweakModules: [{ id: 'other-mod', rawLua: '' }], includeTweaks: false });
    expect(installed.tweakModules.map(m => m.id)).toEqual(['other-mod', CHAOS_MODULE_ID, CHAOS_SPAWN_MODULE_ID]);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('(2 slots)'));

    act(() => {
      result.current.handleRemoveChaosModule();
    });
    const removeUpdater = transactProject.mock.calls[1][0];
    const afterRemove = removeUpdater(installed);
    expect(afterRemove.tweakModules.map(m => m.id)).toEqual(['other-mod']);
  });
});
