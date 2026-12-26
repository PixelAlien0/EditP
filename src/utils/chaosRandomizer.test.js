import { describe, expect, it } from 'vitest';
import { lua, lauxlib, lualib, to_luastring } from 'fengari';
import {
  buildChaosTweakModule,
  buildChaosTweakModules,
  CHAOS_COLOR_PALETTES,
  CHAOS_MODULE_ID,
  CHAOS_SPAWN_MODULE_ID,
  computeChaosMutations,
  createDefaultChaosConfig,
  generateChaosLuaModule,
  generateRandomCustomUnits,
} from './chaosRandomizer.js';
import { analyzeTweakPackage } from './tweakPackage.js';
import { buildCompatibilityPreflight } from './compatibilityPreflight.js';

const DEFAULTS_DB = {
  armflash: {
    health: 1000,
    metalcost: 200,
    energycost: 1600,
    buildtime: 2400,
    maxvelocity: 3.6,
    turnrate: 500,
    sightdistance: 420,
    weaponSlots: [
      {
        slot: 1,
        defKey: 'emg',
        damage: 40,
        range: 200,
        reload: 0.4,
        velocity: 450,
        aoe: 16,
        impulsefactor: 0.2,
        rgbcolor: '1 1 0',
        soundstart: 'lasrfir1',
      },
    ],
  },
  corvoy: {
    health: 800,
    metalcost: 0,
    energycost: 0,
    buildtime: 0,
    maxvelocity: 0,
    turnrate: 0,
    sightdistance: 320,
    weaponSlots: [],
  },
  corgate: {
    health: 3200,
    metalcost: 3500,
    energycost: 55000,
    buildtime: 40000,
    maxvelocity: 0,
    weaponSlots: [
      {
        slot: 1,
        defKey: 'repulsor',
        isShield: true,
        damage: 0,
        range: 550,
        reload: 0,
      },
    ],
  },
  armpw: {
    health: 300,
    metalcost: 46,
    energycost: 700,
    buildtime: 1400,
    maxvelocity: 2.8,
    turnrate: 990,
    sightdistance: 400,
    weaponSlots: [
      {
        slot: 1,
        defKey: 'emg',
        damage: 14,
        range: 180,
        reload: 0.3,
        velocity: 420,
        aoe: 8,
        impulsefactor: 0.1,
      },
    ],
  },
};

function runLuaChaos(luaSource) {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  const fixture = `
    UnitDefs = {
      armflash = {
        health = 1000, metalcost = 200, energycost = 1600, buildtime = 2400,
        maxvelocity = 3.6, turnrate = 500, sightdistance = 420,
        weapondefs = {
          emg = {
            damage = { default = 40 }, range = 200, reloadtime = 0.4,
            weaponvelocity = 450, areaofeffect = 16, impulsefactor = 0.2,
            rgbcolor = "1 1 0", soundstart = "lasrfir1",
          },
        },
        weapons = { { def = "EMG" } },
      },
      corgate = {
        health = 3200, metalcost = 3500, energycost = 55000, buildtime = 40000,
        maxvelocity = 0,
        weapondefs = {
          repulsor = { shield = { power = 3250, radius = 550 }, damage = { default = 0 } },
        },
        weapons = { { def = "REPULSOR" } },
      },
      free_drone = {
        health = 50, metalcost = 0, energycost = 0, buildtime = 0,
        maxvelocity = 4.5,
        weapondefs = {
          zap = {
            damage = { default = 12 }, range = 140, reloadtime = 0.25,
            weaponvelocity = 600, areaofeffect = 10, impulsefactor = 0.1,
          },
        },
      },
    }
    ${luaSource}
  `;
  const status = lauxlib.luaL_dostring(L, to_luastring(fixture));
  if (status !== lua.LUA_OK) {
    throw new Error(`Lua error: ${lua.lua_tojsstring(L, -1)}`);
  }
  const readExpr = expr => {
    const s = lauxlib.luaL_dostring(L, to_luastring(`return ${expr}`));
    if (s !== lua.LUA_OK) throw new Error(`Lua read error: ${lua.lua_tojsstring(L, -1)}`);
    if (lua.lua_isnumber(L, -1)) {
      const v = lua.lua_tonumber(L, -1);
      lua.lua_pop(L, 1);
      return v;
    }
    const v = lua.lua_tojsstring(L, -1);
    lua.lua_pop(L, 1);
    return v;
  };
  return { readExpr };
}

describe('chaosRandomizer', () => {
  it('produces identical mutations for the same seed and diverges for different seeds', () => {
    const targets = [{ id: 'armflash', name: 'Stout' }, { id: 'armpw', name: 'Pawn' }];
    const configA = createDefaultChaosConfig('seed-alpha-1');
    configA.protectEdited = false;
    const configB = createDefaultChaosConfig('seed-beta-2');
    configB.protectEdited = false;

    const run1 = computeChaosMutations(targets, DEFAULTS_DB, configA);
    const run2 = computeChaosMutations(targets, DEFAULTS_DB, configA);
    const run3 = computeChaosMutations(targets, DEFAULTS_DB, configB);

    expect(run1.updates).toEqual(run2.updates);
    expect(run1.updates).not.toEqual(run3.updates);
  });

  it('emits real JS numbers, respects clamps, and skips 0-cost/static/shield fields', () => {
    const targets = [
      { id: 'armflash', name: 'Stout' },
      { id: 'corvoy', name: 'Static' },
      { id: 'corgate', name: 'Shield' },
    ];
    const config = {
      ...createDefaultChaosConfig('clamp-check'),
      intensity: 'cursed',
      protectEdited: false,
    };

    const result = computeChaosMutations(targets, DEFAULTS_DB, config, {
      rng: () => 0,
    });

    const byKey = new Map(result.updates.map(u => [`${u.unitId}.${u.key}`, u.value]));
    expect(typeof byKey.get('armflash.health')).toBe('number');
    expect(byKey.get('armflash.health')).toBeGreaterThanOrEqual(1);
    expect(byKey.get('armflash.buildtime')).toBeGreaterThanOrEqual(10);
    expect(byKey.get('armflash.weapon_slot_1_reload')).toBeGreaterThanOrEqual(0.05);
    expect(byKey.get('armflash.weapon_slot_1_range')).toBeGreaterThanOrEqual(40);
    expect(byKey.get('armflash.weapon_slot_1_velocity')).toBeGreaterThanOrEqual(60);
    expect(byKey.get('armflash.weapon_slot_1_aoe')).toBeGreaterThanOrEqual(8);
    expect(byKey.get('armflash.maxvelocity')).toBeGreaterThanOrEqual(1);

    expect(byKey.has('corvoy.metalcost')).toBe(false);
    expect(byKey.has('corvoy.energycost')).toBe(false);
    expect(byKey.has('corvoy.buildtime')).toBe(false);
    expect(byKey.has('corvoy.maxvelocity')).toBe(false);
    expect(byKey.has('corgate.weapon_slot_1_damage')).toBe(false);
  });

  it('protects already-edited units and supports current baseline stacking', () => {
    const targets = [{ id: 'armflash', name: 'Stout' }, { id: 'armpw', name: 'Pawn' }];
    const tweaks = { armflash: { health: 5000 } };

    const protectedRes = computeChaosMutations(targets, DEFAULTS_DB, {
      ...createDefaultChaosConfig('protect-test'),
      protectEdited: true,
    }, { tweaks });
    expect(protectedRes.skippedEditedCount).toBe(1);
    expect(protectedRes.updates.some(u => u.unitId === 'armflash')).toBe(false);
    expect(protectedRes.updates.some(u => u.unitId === 'armpw')).toBe(true);

    const stackedRes = computeChaosMutations([{ id: 'armflash', name: 'Stout' }], DEFAULTS_DB, {
      ...createDefaultChaosConfig('stack-test'),
      baseline: 'current',
      protectEdited: false,
      domains: { durability: true, economy: false, mobility: false, weapons: false },
    }, { tweaks, rng: () => 1 });
    expect(stackedRes.updates[0].value).toBe(Math.round(5000 * 1.35));
  });

  it('supports colorRave, soundShuffle, and autoBalanceCost', () => {
    const res = computeChaosMutations([{ id: 'armflash', name: 'Stout' }], DEFAULTS_DB, {
      ...createDefaultChaosConfig('rave-test'),
      protectEdited: false,
      autoBalanceCost: true,
      domains: {
        durability: true,
        economy: false,
        mobility: false,
        weapons: false,
        colorRave: true,
        soundShuffle: true,
      },
    }, {
      soundOptions: ['bertha1', 'lasrfir1', 'xplolrg3'],
      rng: () => 0.99,
    });

    const map = new Map(res.updates.map(u => [u.key, u.value]));
    expect(CHAOS_COLOR_PALETTES.some(p => p.primary === map.get('weapon_slot_1_rgbcolor'))).toBe(true);
    expect(['bertha1', 'lasrfir1', 'xplolrg3']).toContain(map.get('weapon_slot_1_soundstart'));
    expect(map.get('metalcost')).toBeGreaterThan(200);
  });

  it('generates valid deterministic whole-game Lua executed safely by Fengari', () => {
    const config = {
      ...createDefaultChaosConfig('scav-777'),
      intensity: 'cursed',
      autoBalanceCost: true,
      domains: {
        durability: true,
        economy: true,
        mobility: true,
        weapons: true,
        colorRave: true,
        soundShuffle: true,
        weaponSwap: true,
      },
    };
    const luaCode = generateChaosLuaModule(config, { soundOptions: ['bertha1', 'xplomed2'] });
    expect(luaCode.length).toBeLessThan(8000);

    const runA = runLuaChaos(luaCode);
    const runB = runLuaChaos(luaCode);

    expect(runA.readExpr('UnitDefs.armflash.health')).toBe(runB.readExpr('UnitDefs.armflash.health'));
    expect(runA.readExpr('UnitDefs.armflash.health')).toBeGreaterThanOrEqual(1);
    expect(runA.readExpr('UnitDefs.armflash.weapondefs.emg.reloadtime')).toBeGreaterThanOrEqual(0.05);
    expect(runA.readExpr('UnitDefs.free_drone.metalcost')).toBe(0);
    expect(runA.readExpr('UnitDefs.corgate.maxvelocity')).toBe(0);
    expect(runA.readExpr('UnitDefs.corgate.weapondefs.repulsor.shield.power')).toBe(3250);
    expect(runA.readExpr('UnitDefs.armflash.weapondefs.emg.rgbcolor')).toMatch(/^\d+\.\d+\s\d+\.\d+\s\d+\.\d+$/);

    // Verify BAR u.speed, all damage armor classes, utility unit protection, and weaponSwap exclusions
    const luaFixCheck = generateChaosLuaModule({
      ...createDefaultChaosConfig('all-fixes-check'),
      factionFilter: 'all',
      intensity: 'cursed',
      autoBalanceCost: true,
      domains: {
        durability: true,
        economy: true,
        mobility: true,
        weapons: true,
        colorRave: false,
        soundShuffle: false,
        weaponSwap: true,
      },
    });
    const L = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(L);
    const fx = `
      UnitDefs = {
        armtank = {
          health = 1000, metalcost = 200, energycost = 1500, buildtime = 3000, speed = 45,
          weapondefs = {
            flak = { damage = { default = 100, vtol = 500 }, range = 600, reloadtime = 0.5 },
          },
        },
        armsilo = {
          health = 5000, metalcost = 8000, energycost = 90000, buildtime = 100000,
          weapondefs = {
            nuke = { stockpile = true, damage = { default = 15000 }, range = 7000, reloadtime = 2 },
          },
        },
        scavbeacon_t1 = { health = 500, metalcost = 100, energycost = 100, buildtime = 100 },
        scavsafeareabeacon = { health = 1000, metalcost = 100, energycost = 100, buildtime = 100 },
        scavempspawner = { health = 1000, metalcost = 100, energycost = 100, buildtime = 100 },
        scavengerdroppod = { health = 800, metalcost = 100, energycost = 100, buildtime = 100 },
      }
      ${luaFixCheck}
    `;
    expect(lauxlib.luaL_dostring(L, to_luastring(fx))).toBe(lua.LUA_OK);
    const readNum = expr => {
      lauxlib.luaL_dostring(L, to_luastring(`return ${expr}`));
      const val = lua.lua_tonumber(L, -1);
      lua.lua_pop(L, 1);
      return val;
    };
    expect(readNum('UnitDefs.armtank.speed')).not.toBe(45);
    expect(readNum('UnitDefs.armtank.weapondefs.flak.damage.vtol')).not.toBe(500);
    expect(readNum('UnitDefs.armtank.weapondefs.flak.damage.default')).toBeLessThan(2000);
    expect(readNum('UnitDefs.scavbeacon_t1.health')).toBe(500);
    expect(readNum('UnitDefs.scavsafeareabeacon.health')).toBe(1000);
    expect(readNum('UnitDefs.scavempspawner.health')).toBe(1000);
    expect(readNum('UnitDefs.scavengerdroppod.health')).toBe(800);
    expect(readNum('UnitDefs.armsilo.weapondefs.nuke.damage.default')).toBe(15000);

    const mod = buildChaosTweakModule(config, { soundOptions: ['bertha1', 'xplomed2'] });
    expect(mod.id).toBe(CHAOS_MODULE_ID);
    expect(mod.kind).toBe('defs');
    expect(mod.stage).toBe('after-editor');
    expect(mod.enabled).toBe(true);
  });

  it('restricts both JS mutations and generated Lua loops to Scavengers when factionFilter is scav', () => {
    const scavDb = {
      ...DEFAULTS_DB,
      scav_armpw: { health: 400, metalcost: 60, energycost: 900, buildtime: 1400, maxvelocity: 3, weaponSlots: [] },
      custom_boss: { health: 9000, metalcost: 5000, energycost: 80000, buildtime: 60000, maxvelocity: 1.5, customParams: { scavcustomsquad: true }, weaponSlots: [] },
    };
    const targets = [
      { id: 'armflash', name: 'Stout' },
      { id: 'scav_armpw', name: 'Scav Pawn' },
      { id: 'custom_boss', name: 'Custom Boss' },
    ];
    const res = computeChaosMutations(targets, scavDb, {
      ...createDefaultChaosConfig('scav-only-seed'),
      factionFilter: 'scav',
      protectEdited: false,
      domains: { durability: true, economy: false, mobility: false, weapons: false },
    }, { rng: () => 1 });

    const ids = [...new Set(res.updates.map(u => u.unitId))].sort();
    expect(ids).toEqual(['custom_boss', 'scav_armpw']);

    const luaCode = generateChaosLuaModule({
      ...createDefaultChaosConfig('scav-only-lua'),
      factionFilter: 'scav',
      intensity: 'cursed',
      domains: { durability: true, economy: false, mobility: false, weapons: false },
    });
    const L = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(L);
    const run = `
      UnitDefs = {
        armflash = { health = 1000 },
        scav_armpw = { health = 400 },
        devourerapex = { health = 9000, customparams = { scavcustomsquad = true } },
      }
      ${luaCode}
    `;
    expect(lauxlib.luaL_dostring(L, to_luastring(run))).toBe(lua.LUA_OK);
    lauxlib.luaL_dostring(L, to_luastring('return UnitDefs.armflash.health'));
    expect(lua.lua_tonumber(L, -1)).toBe(1000);
    lua.lua_pop(L, 1);
    lauxlib.luaL_dostring(L, to_luastring('return UnitDefs.scav_armpw.health'));
    expect(lua.lua_tonumber(L, -1)).not.toBe(400);
    lua.lua_pop(L, 1);
    lauxlib.luaL_dostring(L, to_luastring('return UnitDefs.devourerapex.health'));
    expect(lua.lua_tonumber(L, -1)).not.toBe(9000);
  });

  it('produces zero preflight warnings or unrecognized customparams for Mutation Lab Lua modules', () => {
    const mod = buildChaosTweakModule({
      ...createDefaultChaosConfig('leg-nova-258'),
      factionFilter: 'scav',
      intensity: 'cursed',
      domains: {
        durability: true,
        economy: true,
        mobility: true,
        weapons: true,
        colorRave: true,
        soundShuffle: true,
        weaponSwap: true,
      },
    });
    const knownUnitIds = ['armflash', 'legah', 'armmh', 'legsd', 'corint', 'dice', 'scav_armpw'];
    const packageAnalysis = analyzeTweakPackage([mod], { knownUnitIds });
    expect(packageAnalysis.unknownCustomParameters).toEqual([]);

    const preflight = buildCompatibilityPreflight({
      tweakModules: [mod],
      packageAnalysis,
      knownUnitIds,
      validationIssues: [],
      compiledModules: { slots: [], units: { required: 0, maximum: 30 }, defs: { required: 1, maximum: 30 } },
    });
    expect(preflight.items.filter(item => item.level === 'blocker')).toEqual([]);
    expect(preflight.items.filter(item => item.level === 'warning')).toEqual([]);
    expect(preflight.items.filter(item => item.level === 'info' && /unrecognized custom/i.test(item.title))).toEqual([]);
    expect(preflight.status).toBe('ready');
  });

  it('spawns deterministic custom units matching project clone schema and resolves object weaponSwaps', () => {
    const units = [
      { id: 'armflash', name: 'Stout', techTier: 't1' },
      { id: 'armpw', name: 'Pawn', techTier: 't1' },
    ];
    const config = {
      ...createDefaultChaosConfig('spawn-seed-99'),
      spawnCount: 2,
      spawnTarget: 'both',
      spawnWeaponSwap: true,
      domains: {
        durability: true,
        economy: false,
        mobility: true,
        weapons: true,
        colorRave: true,
        soundShuffle: false,
        weaponSwap: false,
      },
    };
    const res1 = generateRandomCustomUnits(units, DEFAULTS_DB, config, {
      activeFactoryRosters: { armlab: ['armpw'], armvp: ['armflash'] },
    });
    const res2 = generateRandomCustomUnits(units, DEFAULTS_DB, config, {
      activeFactoryRosters: { armlab: ['armpw'], armvp: ['armflash'] },
    });

    expect(res1.clones).toHaveLength(2);
    expect(res1.clones).toEqual(res2.clones);
    const first = res1.clones[0];
    expect(first.newId).toMatch(/^chaos_/);
    expect(first.builderIds.length).toBeGreaterThan(0);
    expect(first.weaponSwaps['1']).toHaveProperty('sourceUnitId');
    expect(first.weaponSwaps['1']).toHaveProperty('sourceWeaponDefKey');
    expect(res1.tweaksByUnitId[first.newId]['customparams.scavcustomsquad']).toBe(true);

    const cloneMutation = computeChaosMutations(
      [{ id: first.newId, name: first.name, isClone: true }],
      DEFAULTS_DB,
      { ...createDefaultChaosConfig('post-spawn'), protectEdited: false },
      { clones: res1.clones, resolveCloneRootId: () => first.baseId },
    );
    expect(cloneMutation.affectedUnitCount).toBe(1);
    expect(cloneMutation.affectedFieldCount).toBeGreaterThan(0);
  });

  it('mutates and swaps all combat slots on multi-weapon donors and supports custom counts', () => {
    const multiDb = {
      ...DEFAULTS_DB,
      armbanth: {
        health: 60000,
        metalcost: 12000,
        energycost: 180000,
        buildtime: 220000,
        maxvelocity: 1.4,
        weaponSlots: [
          { slot: 1, defKey: 'armbantha_fire', damage: 500, range: 450, reload: 0.8, velocity: 600, aoe: 64 },
          { slot: 2, defKey: 'tehlazerofdewm', damage: 4500, range: 600, reload: 3.5, velocity: 1200, aoe: 16 },
        ],
      },
    };
    const res = generateRandomCustomUnits(
      [{ id: 'armbanth', name: 'Titan', techTier: 't3' }, { id: 'armflash', name: 'Stout', techTier: 't1' }],
      multiDb,
      {
        ...createDefaultChaosConfig('multi-wep-7'),
        spawnCount: 7,
        spawnMultiWeaponOnly: true,
        spawnWeaponSwap: true,
        spawnTarget: 'scav',
      },
    );
    expect(res.clones).toHaveLength(7);
    expect(new Set(res.clones.map(c => c.newId)).size).toBe(7);
    expect(res.clones.every(c => c.baseId === 'armbanth')).toBe(true);
    const sample = res.clones[0];
    expect(sample.weaponSwaps['1']).toBeDefined();
    expect(sample.weaponSwaps['2']).toBeDefined();
    expect(res.tweaksByUnitId[sample.newId].weapon_slot_1_damage).toBeGreaterThanOrEqual(1);
    expect(res.tweaksByUnitId[sample.newId].weapon_slot_2_damage).toBeGreaterThanOrEqual(1);
    expect(res.previewUnits[0].weaponCount).toBe(2);
  });

  it('combines whole-game Lua loop with random custom unit spawning cleanly in Fengari and Preflight', () => {
    const comboConfig = {
      ...createDefaultChaosConfig('combo-scav-55'),
      factionFilter: 'scav',
      intensity: 'arcade',
      luaSpawnUnits: true,
      spawnCount: 4,
      spawnTarget: 'both',
      spawnWeaponSwap: true,
      autoBalanceCost: true,
      domains: {
        durability: true,
        economy: true,
        mobility: true,
        weapons: true,
        colorRave: true,
        soundShuffle: true,
        weaponSwap: true,
      },
    };
    const mods = buildChaosTweakModules(comboConfig, { soundOptions: ['bertha1', 'xplomed2'] });
    mods.forEach(mod => {
      expect(Math.ceil(mod.rawLua.length / 3) * 4).toBeLessThan(16384);
    });
    const combinedLua = mods.map(mod => mod.rawLua).join('\n');

    const runLua = () => {
      const L = lauxlib.luaL_newstate();
      lualib.luaL_openlibs(L);
      const fixture = `
        UnitDefs = {
          armflash = { health = 1000, metalcost = 200, energycost = 1500, buildtime = 2400, speed = 80, weapons = { { def = "EMG", onlytargetcategory = "SURFACE" } }, weapondefs = { emg = { damage = { default = 40 }, range = 200, reloadtime = 0.4 } } },
          scav_armbanth = {
            health = 60000, metalcost = 12000, energycost = 180000, buildtime = 200000, speed = 35,
            weapons = {
              { def = "W1", onlytargetcategory = "SURFACE" },
              { def = "W2", onlytargetcategory = "SURFACE" },
            },
            weapondefs = {
              w1 = { damage = { default = 500 }, range = 450, reloadtime = 0.8 },
              w2 = { damage = { default = 4000 }, range = 600, reloadtime = 3.0 },
            },
          },
          scav_lab = { health = 4000, buildoptions = { "scav_armbanth" } },
        }
        UnitDefNames = {}
        ${combinedLua}
        local count = 0
        for id in pairs(UnitDefs) do if id:sub(1, 6) == "chaos_" then count = count + 1 end end
        return count, UnitDefs.armflash.health, #UnitDefs.scav_lab.buildoptions
      `;
      expect(lauxlib.luaL_dostring(L, to_luastring(fixture))).toBe(lua.LUA_OK);
      const boLen = lua.lua_tonumber(L, -1);
      const armHp = lua.lua_tonumber(L, -2);
      const spawned = lua.lua_tonumber(L, -3);
      return { spawned, armHp, boLen };
    };

    const r1 = runLua();
    const r2 = runLua();
    expect(r1).toEqual(r2);
    expect(r1.spawned).toBe(4);
    expect(r1.armHp).toBe(1000);
    // 1 scav donor (scav_armbanth) + 1 fallback donor (armflash) rotated without replacement -> 2 clones from scav_armbanth added to scav_lab
    expect(r1.boLen).toBe(3);

    const knownUnitIds = ['armflash', 'scav_armbanth', 'scav_lab', 'legah', 'armmh', 'legsd', 'corint', 'dice'];
    const analysis = analyzeTweakPackage(mods, { knownUnitIds });
    const preflight = buildCompatibilityPreflight({
      tweakModules: mods,
      packageAnalysis: analysis,
      knownUnitIds,
      validationIssues: [],
      compiledModules: { slots: [], units: { required: 0, maximum: 30 }, defs: { required: mods.length, maximum: 30 } },
    });
    expect(analysis.unknownCustomParameters).toEqual([]);
    expect(preflight.items.filter(i => i.level === 'blocker' || i.level === 'warning')).toEqual([]);
    expect(preflight.status).toBe('ready');
  });

  it('shuffles donors and archetypes without replacement and copies weapon mount target categories', () => {
    const luaCode = generateChaosLuaModule({
      ...createDefaultChaosConfig('variety-mount-seed'),
      factionFilter: 'all',
      intensity: 'balanced',
      luaSpawnUnits: true,
      spawnCount: 4,
      spawnTarget: 'scav',
      spawnWeaponSwap: true,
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
    const L = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(L);
    const fixture = `
      UnitDefs = {
        arm_aa = {
          name = "AA Bot", health = 800, metalcost = 200, energycost = 1500, buildtime = 2400, speed = 50,
          weapons = { { def = "AA_GUN", maindir = "0 0 1", onlytargetcategory = "VTOL", badtargetcategory = "SURFACE", fastautoretargeting = true } },
          weapondefs = { aa_gun = { damage = { default = 120 }, range = 600, reloadtime = 0.6 } },
        },
        cor_tank = {
          name = "Tank", health = 1200, metalcost = 300, energycost = 2000, buildtime = 3000, speed = 40,
          weapons = { { def = "CANNON", maindir = "1 0 0", onlytargetcategory = "SURFACE", badtargetcategory = "VTOL", fastautoretargeting = false } },
          weapondefs = { cannon = { damage = { default = 240 }, range = 350, reloadtime = 1.2 } },
        },
        leg_bot = {
          name = "Skirm", health = 600, metalcost = 150, energycost = 1200, buildtime = 1800, speed = 60,
          weapons = { { def = "LASER", maindir = "0 1 0", onlytargetcategory = "NOTSUB", badtargetcategory = "UNDERWATER", fastautoretargeting = true } },
          weapondefs = { laser = { damage = { default = 90 }, range = 400, reloadtime = 0.5 } },
        },
        arm_art = {
          name = "Arty", health = 500, metalcost = 250, energycost = 2200, buildtime = 3200, speed = 35,
          weapons = { { def = "SHELL", maindir = "0 0 -1", onlytargetcategory = "LAND", badtargetcategory = "AIR", fastautoretargeting = false } },
          weapondefs = { shell = { damage = { default = 300 }, range = 700, reloadtime = 2.0 } },
        },
      }
      UnitDefNames = {}
      ${luaCode}
      local hulls, archs = {}, {}
      local spawnedCount, mountCopiedOk, maindirPreservedOk = 0, true, true
      local origDir = { arm_aa = "0 0 1", cor_tank = "1 0 0", leg_bot = "0 1 0", arm_art = "0 0 -1" }
      local catByDmg = { [120] = "VTOL", [240] = "SURFACE", [90] = "NOTSUB", [300] = "LAND" }
      for id, u in pairs(UnitDefs) do
        if id:sub(1, 6) == "chaos_" then
          spawnedCount = spawnedCount + 1
          local base = id:match("^chaos_(.-)_%d+$")
          hulls[base] = true
          local arch = u.customparams.i18n_en_tooltip:match("^(%S+)")
          archs[arch] = true
          local w = u.weapons[1]
          if w.maindir ~= origDir[base] then maindirPreservedOk = false end
          local wd = u.weapondefs[w.def:lower()]
          local expectedCat = catByDmg[wd.damage.default]
          if not expectedCat then
            -- weapon damage scaled by archetype, match by range*0? Instead assert copied category came from another unit
            if w.onlytargetcategory == UnitDefs[base].weapons[1].onlytargetcategory then mountCopiedOk = false end
          elseif w.onlytargetcategory ~= expectedCat then
            mountCopiedOk = false
          end
        end
      end
      local hullN, archN = 0, 0
      for _ in pairs(hulls) do hullN = hullN + 1 end
      for _ in pairs(archs) do archN = archN + 1 end
      return spawnedCount, hullN, archN, mountCopiedOk and 1 or 0, maindirPreservedOk and 1 or 0
    `;
    expect(lauxlib.luaL_dostring(L, to_luastring(fixture))).toBe(lua.LUA_OK);
    const maindirOk = lua.lua_tonumber(L, -1);
    const mountOk = lua.lua_tonumber(L, -2);
    const archN = lua.lua_tonumber(L, -3);
    const hullN = lua.lua_tonumber(L, -4);
    const spawnedCount = lua.lua_tonumber(L, -5);
    expect(spawnedCount).toBe(4);
    expect(hullN).toBe(4);
    expect(archN).toBe(4);
    expect(mountOk).toBe(1);
    expect(maindirOk).toBe(1);
  });

  it('falls back to regular combat hulls in Scavengers Lua mode when native scav pool is smaller than spawnCount', () => {
    const scavComboConfig = {
      ...createDefaultChaosConfig('scav-fallback-42'),
      factionFilter: 'scav',
      intensity: 'balanced',
      luaSpawnUnits: true,
      spawnCount: 4,
      spawnTarget: 'scav',
      spawnWeaponSwap: true,
      domains: {
        durability: true,
        economy: false,
        mobility: false,
        weapons: true,
        colorRave: false,
        soundShuffle: false,
        weaponSwap: false,
      },
    };
    const luaCode = generateChaosLuaModule(scavComboConfig);
    expect(Math.ceil(luaCode.length / 3) * 4).toBeLessThan(16384);

    const L = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(L);
    const fixture = `
      UnitDefs = {
        scavwraith = {
          name = "Scav Wraith", health = 900, metalcost = 250, energycost = 2000, buildtime = 2500, speed = 45,
          weapons = { { def = "SGUN", onlytargetcategory = "SURFACE" } },
          weapondefs = { sgun = { damage = { default = 100 }, range = 300, reloadtime = 0.8 } },
        },
        armtank = {
          name = "Arm Tank", health = 1200, metalcost = 300, energycost = 2500, buildtime = 3000, speed = 40,
          weapons = { { def = "ATANK", onlytargetcategory = "LAND" } },
          weapondefs = { atank = { damage = { default = 200 }, range = 350, reloadtime = 1.0 } },
        },
        corbot = {
          name = "Cor Bot", health = 700, metalcost = 180, energycost = 1500, buildtime = 2000, speed = 55,
          weapons = { { def = "CBOT", onlytargetcategory = "SURFACE" } },
          weapondefs = { cbot = { damage = { default = 80 }, range = 280, reloadtime = 0.5 } },
        },
        legskirm = {
          name = "Leg Skirm", health = 650, metalcost = 210, energycost = 1700, buildtime = 2200, speed = 52,
          weapons = { { def = "LSKIRM", onlytargetcategory = "VTOL" } },
          weapondefs = { lskirm = { damage = { default = 110 }, range = 420, reloadtime = 0.7 } },
        },
      }
      UnitDefNames = {}
      ${luaCode}
      local hulls, squadOk, count = {}, true, 0
      for id, u in pairs(UnitDefs) do
        if id:sub(1, 6) == "chaos_" then
          count = count + 1
          local base = id:match("^chaos_(.-)_%d+$")
          hulls[base] = true
          if u.customparams.scavcustomsquad ~= true then squadOk = false end
        end
      end
      local hullN = 0
      for _ in pairs(hulls) do hullN = hullN + 1 end
      return count, hullN, squadOk and 1 or 0
    `;
    expect(lauxlib.luaL_dostring(L, to_luastring(fixture))).toBe(lua.LUA_OK);
    const squadOk = lua.lua_tonumber(L, -1);
    const hullN = lua.lua_tonumber(L, -2);
    const count = lua.lua_tonumber(L, -3);
    expect(count).toBe(4);
    expect(hullN).toBe(4);
    expect(squadOk).toBe(1);

    const mod = buildChaosTweakModule(scavComboConfig);
    const knownUnitIds = ['scavwraith', 'armtank', 'corbot', 'legskirm'];
    const analysis = analyzeTweakPackage([mod], { knownUnitIds });
    const preflight = buildCompatibilityPreflight({
      tweakModules: [mod],
      packageAnalysis: analysis,
      knownUnitIds,
      validationIssues: [],
      compiledModules: { slots: [], units: { required: 0, maximum: 30 }, defs: { required: 1, maximum: 30 } },
    });
    expect(analysis.unknownCustomParameters).toEqual([]);
    expect(preflight.items.filter(i => i.level === 'blocker' || i.level === 'warning')).toEqual([]);
    expect(preflight.status).toBe('ready');
  });

  it('excludes scavenger bosses and immobile turrets at BAR tweakdefs time and derives tier anger from metalcost', () => {
    const baseCfg = {
      ...createDefaultChaosConfig('seed-a'),
      factionFilter: 'scav',
      intensity: 'cursed',
      luaSpawnUnits: true,
      spawnCount: 10,
      spawnTarget: 'scav',
      spawnWeaponSwap: true,
      autoBalanceCost: false,
      domains: {
        durability: true,
        economy: false,
        mobility: false,
        weapons: true,
        colorRave: false,
        soundShuffle: false,
        weaponSwap: false,
      },
    };
    const luaA = generateChaosLuaModule(baseCfg);
    const luaB = generateChaosLuaModule({ ...baseCfg, seed: 'seed-b' });
    expect(Math.ceil(luaA.length / 3) * 4).toBeLessThan(16384);

    const runWithLua = code => {
      const L = lauxlib.luaL_newstate();
      lualib.luaL_openlibs(L);
      const fixture = `
        UnitDefs = {
          armscavengerbossv2_veryeasy = { name = "Boss VE", health = 400000, metalcost = 50000, speed = 37.5, weapons = { { def = "BW" } }, weapondefs = { bw = { damage = { default = 5000 }, range = 900, reloadtime = 1 } } },
          armscavengerbossv2_easy = { name = "Boss E", health = 600000, metalcost = 50000, speed = 37.5, weapons = { { def = "BW" } }, weapondefs = { bw = { damage = { default = 6000 }, range = 900, reloadtime = 1 } } },
          armscavengerbossv2_normal = { name = "Boss N", health = 800000, metalcost = 50000, speed = 37.5, weapons = { { def = "BW" } }, weapondefs = { bw = { damage = { default = 7000 }, range = 900, reloadtime = 1 } } },
          armscavengerbossv2_hard = { name = "Boss H", health = 1200000, metalcost = 50000, speed = 37.5, weapons = { { def = "BW" } }, weapondefs = { bw = { damage = { default = 8000 }, range = 900, reloadtime = 1 } } },
          armscavengerbossv2_veryhard = { name = "Boss VH", health = 1600000, metalcost = 50000, speed = 37.5, weapons = { { def = "BW" } }, weapondefs = { bw = { damage = { default = 9000 }, range = 900, reloadtime = 1 } } },
          armscavengerbossv2_epic = { name = "Boss Epic", health = 2000000, metalcost = 50000, speed = 37.5, weapons = { { def = "BW" } }, weapondefs = { bw = { damage = { default = 10000 }, range = 900, reloadtime = 1 } } },
          scavengerbossv4 = { name = "Boss V4", health = 240000, metalcost = 50000, speed = 37.5, weapons = { { def = "BW" } }, weapondefs = { bw = { damage = { default = 4000 }, range = 900, reloadtime = 1 } } },
          scavengerbossv5 = { name = "Boss V5", health = 1520000, metalcost = 50000, speed = 37.5, weapons = { { def = "BW" } }, weapondefs = { bw = { damage = { default = 9000 }, range = 900, reloadtime = 1 } } },
          corscavdtf = { name = "Scav DTF", health = 1610, metalcost = 300, speed = 0, weapons = { { def = "FW" } }, weapondefs = { fw = { damage = { default = 50 }, range = 220, reloadtime = 0.2 } } },
          corscavdtl = { name = "Scav DTL", health = 1330, metalcost = 300, speed = 0, weapons = { { def = "LW" } }, weapondefs = { lw = { damage = { default = 80 }, range = 400, reloadtime = 0.5 } } },
          corscavdtm = { name = "Scav DTM", health = 1610, metalcost = 300, speed = 0, weapons = { { def = "MW" } }, weapondefs = { mw = { damage = { default = 100 }, range = 550, reloadtime = 1.0 } } },
          armpw = { name = "Pawn", health = 320, metalcost = 54, speed = 87, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 30 }, range = 180, reloadtime = 0.3 } } },
          armflash = { name = "Stout", health = 600, metalcost = 110, speed = 101, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 40 }, range = 200, reloadtime = 0.4 } } },
          corak = { name = "Grunt", health = 310, metalcost = 52, speed = 85, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 28 }, range = 190, reloadtime = 0.3 } } },
          corraid = { name = "Brute", health = 950, metalcost = 210, speed = 78, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 75 }, range = 260, reloadtime = 0.7 } } },
          legkark = { name = "Kark", health = 1100, metalcost = 310, speed = 42, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 110 }, range = 320, reloadtime = 0.9 } } },
          armbull = { name = "Bull", health = 4500, metalcost = 1000, speed = 62, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 260 }, range = 420, reloadtime = 1.3 } } },
          corpyro = { name = "Fiend", health = 1050, metalcost = 220, speed = 82, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 60 }, range = 140, reloadtime = 0.1 } } },
          legfort = { name = "Fort", health = 22000, metalcost = 5600, speed = 93, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 650 }, range = 520, reloadtime = 1.1 } } },
          armfido = { name = "Hound", health = 1250, metalcost = 300, speed = 69, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 160 }, range = 500, reloadtime = 1.5 } } },
          corgol = { name = "Tzar", health = 7500, metalcost = 1700, speed = 48, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 520 }, range = 480, reloadtime = 2.0 } } },
        }
        UnitDefNames = {}
        ${code}
        local list, bases, badCount, legfortMinAnger = {}, {}, 0, -1
        for id, u in pairs(UnitDefs) do
          if id:sub(1, 6) == "chaos_" then
            local base = id:match("^chaos_(.-)_%d+$")
            if base:find("boss") or base:find("corscavdt") or u.customparams.scavcustomsquad ~= true then badCount = badCount + 1 end
            bases[base] = true
            list[#list+1] = id .. ":" .. (u.customparams.i18n_en_humanname or u.humanname or "")
            if base == "legfort" then legfortMinAnger = u.customparams.scavsquadminanger or -1 end
          end
        end
        table.sort(list)
        local unique = 0
        for _ in pairs(bases) do unique = unique + 1 end
        return #list, unique, badCount, legfortMinAnger, table.concat(list, "|")
      `;
      expect(lauxlib.luaL_dostring(L, to_luastring(fixture))).toBe(lua.LUA_OK);
      const sig = lua.lua_tojsstring(L, -1);
      const legfortMinAnger = lua.lua_tonumber(L, -2);
      const badCount = lua.lua_tonumber(L, -3);
      const unique = lua.lua_tonumber(L, -4);
      const count = lua.lua_tonumber(L, -5);
      return { count, unique, badCount, legfortMinAnger, sig };
    };

    const resA = runWithLua(luaA);
    const resB = runWithLua(luaB);
    expect(resA.count).toBe(10);
    expect(resA.unique).toBe(10);
    expect(resA.badCount).toBe(0);
    expect(resA.legfortMinAnger).toBeGreaterThanOrEqual(55);
    expect(resA.sig).not.toBe(resB.sig);

    const mod = buildChaosTweakModule(baseCfg);
    const knownUnitIds = [
      'armscavengerbossv2_epic', 'scavengerbossv4', 'scavengerbossv5',
      'corscavdtf', 'corscavdtl', 'corscavdtm',
      'armpw', 'armflash', 'corak', 'corraid', 'legkark', 'armbull', 'corpyro', 'legfort', 'armfido', 'corgol',
    ];
    const analysis = analyzeTweakPackage([mod], { knownUnitIds });
    const preflight = buildCompatibilityPreflight({
      tweakModules: [mod],
      packageAnalysis: analysis,
      knownUnitIds,
      validationIssues: [],
      compiledModules: { slots: [], units: { required: 0, maximum: 30 }, defs: { required: 1, maximum: 30 } },
    });
    expect(analysis.unknownCustomParameters).toEqual([]);
    expect(preflight.items.filter(i => i.level === 'blocker' || i.level === 'warning')).toEqual([]);
    expect(preflight.status).toBe('ready');
  });

  it('excludes bosses and immobile turrets when generating editable Scav wave custom units', () => {
    const db = {
      armscavengerbossv2_epic: {
        health: 2000000, metalcost: 50000, energycost: 900000, buildtime: 500000, maxvelocity: 37.5,
        weaponSlots: [{ slot: 1, defKey: 'bossgun', damage: 10000, range: 900, reload: 1 }],
      },
      raptor_queen_epic: {
        health: 1800000, metalcost: 50000, energycost: 900000, buildtime: 500000, maxvelocity: 35,
        weaponSlots: [{ slot: 1, defKey: 'queengun', damage: 9000, range: 800, reload: 1 }],
      },
      corscavdtf: {
        health: 1610, metalcost: 300, energycost: 1500, buildtime: 2400, maxvelocity: 0,
        weaponSlots: [{ slot: 1, defKey: 'dtfgun', damage: 60, range: 220, reload: 0.2 }],
      },
      scav_armflash: {
        health: 600, metalcost: 110, energycost: 1000, buildtime: 1800, maxvelocity: 101,
        weaponSlots: [{ slot: 1, defKey: 'emg', damage: 40, range: 200, reload: 0.4 }],
      },
    };
    const res = generateRandomCustomUnits(
      [
        { id: 'armscavengerbossv2_epic', name: 'Boss Epic' },
        { id: 'raptor_queen_epic', name: 'Queen Epic' },
        { id: 'corscavdtf', name: 'Scav DTF' },
        { id: 'scav_armflash', name: 'Scav Stout' },
      ],
      db,
      {
        ...createDefaultChaosConfig('no-boss-spawn'),
        factionFilter: 'scav',
        spawnTarget: 'scav',
        spawnCount: 3,
      },
    );
    expect(res.clones).toHaveLength(3);
    expect(res.clones.every(c => c.baseId === 'scav_armflash')).toBe(true);
  });

  it('uses real BAR human names instead of internal unit IDs in Whole-Game Lua spawns', () => {
    const mockDb = {
      armart: {
        health: 700, metalcost: 160, energycost: 1500, buildtime: 2600, maxvelocity: 60,
        weaponSlots: [{ slot: 1, defKey: 'tawf113_weapon', damage: 180, range: 710, reload: 4.3, velocity: 600, onlytargetcategory: 'SURFACE' }],
      },
      armflash: {
        health: 600, metalcost: 110, energycost: 1000, buildtime: 1800, maxvelocity: 101,
        weaponSlots: [{ slot: 1, defKey: 'emg', damage: 40, range: 200, reload: 0.4, velocity: 500, onlytargetcategory: 'SURFACE' }],
      },
    };
    const mockUnits = [
      { id: 'armart', name: 'Shellshocker' },
      { id: 'armflash', name: 'Stout' },
    ];
    const cfg = {
      ...createDefaultChaosConfig('names-check-1'),
      factionFilter: 'all',
      luaSpawnUnits: true,
      spawnCount: 2,
      spawnTarget: 'scav',
      spawnDomain: 'ground',
      domains: { durability: true, economy: false, mobility: false, weapons: true, colorRave: false, soundShuffle: false, weaponSwap: false },
    };
    const luaCode = generateChaosLuaModule(cfg, { allUnitsList: mockUnits, defaultsDb: mockDb });
    const L = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(L);
    const fixture = `
      UnitDefs = {
        armart = { name = "armart", health = 700, metalcost = 160, energycost = 1500, buildtime = 2600, speed = 60, weapons = { { def = "TAWF113_WEAPON", onlytargetcategory = "SURFACE" } }, weapondefs = { tawf113_weapon = { damage = { default = 180 }, range = 710, reloadtime = 4.3, weaponvelocity = 600 } } },
        armflash = { name = "armflash", health = 600, metalcost = 110, energycost = 1000, buildtime = 1800, speed = 101, weapons = { { def = "EMG", onlytargetcategory = "SURFACE" } }, weapondefs = { emg = { damage = { default = 40 }, range = 200, reloadtime = 0.4, weaponvelocity = 500 } } },
      }
      UnitDefNames = {}
      ${luaCode}
      local hasShell, hasBadId, overwroteName = false, false, false
      for id, u in pairs(UnitDefs) do
        if id:sub(1, 6) == "chaos_" then
          local hn = tostring(u.customparams.i18n_en_humanname or "")
          if hn:find("Shellshocker") then hasShell = true end
          if hn:lower():find("armart") or hn:lower():find("armflash") then hasBadId = true end
          if tostring(u.name or ""):find(" ") then overwroteName = true end
        end
      end
      return hasShell and 1 or 0, hasBadId and 1 or 0, overwroteName and 1 or 0
    `;
    expect(lauxlib.luaL_dostring(L, to_luastring(fixture))).toBe(lua.LUA_OK);
    expect(lua.lua_tonumber(L, -3)).toBe(1);
    expect(lua.lua_tonumber(L, -2)).toBe(0);
    expect(lua.lua_tonumber(L, -1)).toBe(0);
  });

  it('dynamically separates Ground, Air, and Sea domains so ships never strand on ground', () => {
    const autoCfg = {
      ...createDefaultChaosConfig('domain-mix-7'),
      factionFilter: 'all',
      luaSpawnUnits: true,
      spawnCount: 6,
      spawnTarget: 'scav',
      spawnDomain: 'auto',
      domains: { durability: true, economy: false, mobility: false, weapons: true, colorRave: false, soundShuffle: false, weaponSwap: false },
    };
    const seaCfg = { ...autoCfg, spawnCount: 2, spawnTarget: 'factory', spawnDomain: 'sea' };
    const mkFixture = code => `
      UnitDefs = {
        armart = { name = "Shellshocker", health = 700, metalcost = 160, speed = 60, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 180 }, range = 700, reloadtime = 4, weaponvelocity = 600 } } },
        armflash = { name = "Stout", health = 600, metalcost = 110, speed = 101, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 40 }, range = 200, reloadtime = 0.4, weaponvelocity = 500 } } },
        corraid = { name = "Brute", health = 950, metalcost = 210, speed = 78, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 75 }, range = 260, reloadtime = 0.7, weaponvelocity = 450 } } },
        armbull = { name = "Bull", health = 4500, metalcost = 1000, speed = 62, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 260 }, range = 420, reloadtime = 1.3, weaponvelocity = 500 } } },
        armbrawl = { name = "Roughneck", health = 1600, metalcost = 350, canfly = true, cruisealt = 100, speed = 140, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 110 }, range = 300, reloadtime = 0.5, weaponvelocity = 600 } } },
        corape = { name = "Wasp", health = 1800, metalcost = 400, canfly = true, cruisealt = 100, speed = 135, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 120 }, range = 320, reloadtime = 0.6, weaponvelocity = 600 } } },
        armroy = { name = "Corsair", health = 3200, metalcost = 1000, minwaterdepth = 12, speed = 65, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 235 }, range = 700, reloadtime = 1.6, weaponvelocity = 325 } } },
        armsub = { name = "Orca", health = 1400, metalcost = 650, movementclass = "UBOAT3", speed = 55, weapons = { { def = "W", onlytargetcategory = "SURFACE" } }, weapondefs = { w = { damage = { default = 200 }, range = 400, reloadtime = 2.0, weaponvelocity = 250 } } },
        armsy = { name = "Shipyard", health = 3000, buildoptions = { "armroy", "armsub" } },
      }
      UnitDefNames = {}
      ${code}
      local gN, aN, nN = 0, 0, 0
      for id in pairs(UnitDefs) do
        if id:sub(1, 6) == "chaos_" then
          local base = id:match("^chaos_(.-)_%d+$")
          if base == "armroy" or base == "armsub" then nN = nN + 1
          elseif base == "armbrawl" or base == "corape" then aN = aN + 1
          else gN = gN + 1 end
        end
      end
      return gN, aN, nN, #UnitDefs.armsy.buildoptions
    `;

    const La = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(La);
    expect(lauxlib.luaL_dostring(La, to_luastring(mkFixture(generateChaosLuaModule(autoCfg))))).toBe(lua.LUA_OK);
    expect(lua.lua_tonumber(La, -4)).toBeGreaterThanOrEqual(1);
    expect(lua.lua_tonumber(La, -3)).toBeGreaterThanOrEqual(1);
    expect(lua.lua_tonumber(La, -2)).toBe(0);

    const Ls = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(Ls);
    expect(lauxlib.luaL_dostring(Ls, to_luastring(mkFixture(generateChaosLuaModule(seaCfg))))).toBe(lua.LUA_OK);
    expect(lua.lua_tonumber(Ls, -4)).toBe(0);
    expect(lua.lua_tonumber(Ls, -3)).toBe(0);
    expect(lua.lua_tonumber(Ls, -2)).toBe(2);
    expect(lua.lua_tonumber(Ls, -1)).toBe(4);
  });

  it('guarantees spawned units have real mounted combat weapons that aim and attack', () => {
    const cfg = {
      ...createDefaultChaosConfig('weapon-safety-9'),
      factionFilter: 'all',
      luaSpawnUnits: true,
      spawnCount: 2,
      spawnTarget: 'scav',
      spawnDomain: 'ground',
      spawnWeaponSwap: true,
      domains: { durability: true, economy: false, mobility: false, weapons: true, colorRave: false, soundShuffle: false, weaponSwap: false },
    };
    const luaCode = generateChaosLuaModule(cfg);
    expect(Math.ceil(luaCode.length / 3) * 4).toBeLessThan(16384);

    const L = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(L);
    const fixture = `
      UnitDefs = {
        armthund = { name = "Thunder", health = 600, speed = 150, canfly = true, weapons = { { def = "ARMBOMB", onlytargetcategory = "NOTSUB" } }, weapondefs = { armbomb = { weapontype = "AircraftBomb", weaponvelocity = 0, damage = { default = 110 }, range = 1280, reloadtime = 6 } } },
        armfig = { name = "Freedom Fighter", health = 400, speed = 200, canfly = true, weapons = { { def = "AA_MSL", onlytargetcategory = "VTOL", badtargetcategory = "NOTAIR" } }, weapondefs = { aa_msl = { damage = { default = 120 }, range = 680, reloadtime = 0.9, weaponvelocity = 850 } } },
        armsub_dc = { name = "Sub DC", health = 1000, speed = 50, weapons = { { def = "DC_GUN", onlytargetcategory = "UNDERWATER" } }, weapondefs = { dc_gun = { damage = { default = 200 }, range = 400, reloadtime = 2, weaponvelocity = 140 } } },
        armvader = { name = "Crawler", health = 200, speed = 80, weapons = { { def = "CRAWL_DET", onlytargetcategory = "NOTSUB" } }, weapondefs = { crawl_det = { damage = { default = 1200 }, range = 1, reloadtime = 1 } } },
        nowep = { name = "Stray Def", health = 500, speed = 60, weapons = {}, weapondefs = { stray = { damage = { default = 200 }, range = 300, reloadtime = 1, weaponvelocity = 500 } } },
        armart = { name = "Shellshocker", health = 700, metalcost = 160, speed = 60, weapons = { { def = "TAWF113_WEAPON", onlytargetcategory = "SURFACE" } }, weapondefs = { tawf113_weapon = { damage = { default = 180 }, range = 710, reloadtime = 4.3, weaponvelocity = 600, energypershot = 50 } } },
        corraid = { name = "Brute", health = 950, metalcost = 210, speed = 78, weapons = { { def = "COR_LIGHTCANNON", onlytargetcategory = "SURFACE" } }, weapondefs = { cor_lightcannon = { damage = { default = 75 }, range = 260, reloadtime = 0.7, weaponvelocity = 450, energypershot = 20 } } },
      }
      UnitDefNames = {}
      ${luaCode}
      local ok, bad, count = true, 0, 0
      for id, u in pairs(UnitDefs) do
        if id:sub(1, 6) == "chaos_" then
          count = count + 1
          local base = id:match("^chaos_(.-)_%d+$")
          if base ~= "armart" and base ~= "corraid" then bad = bad + 1 end
          if u.canattack ~= true then ok = false end
          local w = u.weapons[1]
          local wd = u.weapondefs[w.def:lower()]
          if wd.turret ~= true or wd.energypershot ~= nil then ok = false end
          if w.onlytargetcategory ~= "SURFACE" or w.badtargetcategory == "NOTAIR" then ok = false end
        end
      end
      return count, bad, ok and 1 or 0
    `;
    expect(lauxlib.luaL_dostring(L, to_luastring(fixture))).toBe(lua.LUA_OK);
    expect(lua.lua_tonumber(L, -3)).toBe(2);
    expect(lua.lua_tonumber(L, -2)).toBe(0);
    expect(lua.lua_tonumber(L, -1)).toBe(1);

    const mod = buildChaosTweakModule(cfg);
    const knownUnitIds = ['armart', 'corraid', 'armthund', 'armfig', 'armvader', 'nowep'];
    const analysis = analyzeTweakPackage([mod], { knownUnitIds });
    const preflight = buildCompatibilityPreflight({
      tweakModules: [mod],
      packageAnalysis: analysis,
      knownUnitIds,
      validationIssues: [],
      compiledModules: { slots: [], units: { required: 0, maximum: 30 }, defs: { required: 1, maximum: 30 } },
    });
    expect(analysis.unknownCustomParameters).toEqual([]);
    expect(preflight.items.filter(i => i.level === 'blocker' || i.level === 'warning')).toEqual([]);
    expect(preflight.status).toBe('ready');
  });

  it('gives every spawned unit a distinct shuffled weapon even when custom scav units exist, and promotes real names', () => {
    const mockDb = {
      armart: { health: 700, metalcost: 160, maxvelocity: 60, weaponSlots: [{ slot: 1, defKey: 'w_art', damage: 180, range: 700, reload: 4, velocity: 600, onlytargetcategory: 'SURFACE' }] },
      armflash: { health: 600, metalcost: 110, maxvelocity: 100, weaponSlots: [{ slot: 1, defKey: 'w_emg', damage: 40, range: 200, reload: 0.4, velocity: 500, onlytargetcategory: 'SURFACE' }] },
      corraid: { health: 950, metalcost: 210, maxvelocity: 78, weaponSlots: [{ slot: 1, defKey: 'w_raid', damage: 75, range: 260, reload: 0.7, velocity: 450, onlytargetcategory: 'SURFACE' }] },
      armbull: { health: 4500, metalcost: 1000, maxvelocity: 62, weaponSlots: [{ slot: 1, defKey: 'w_bull', damage: 260, range: 420, reload: 1.3, velocity: 500, onlytargetcategory: 'SURFACE' }] },
      legkark: { health: 1100, metalcost: 310, maxvelocity: 42, weaponSlots: [{ slot: 1, defKey: 'w_kark', damage: 110, range: 320, reload: 0.9, velocity: 480, onlytargetcategory: 'SURFACE' }] },
      corpyro: { health: 1050, metalcost: 220, maxvelocity: 82, weaponSlots: [{ slot: 1, defKey: 'w_pyro', damage: 60, range: 140, reload: 0.2, velocity: 400, onlytargetcategory: 'SURFACE' }] },
      corgol: { health: 7500, metalcost: 1700, maxvelocity: 48, weaponSlots: [{ slot: 1, defKey: 'w_gol', damage: 520, range: 480, reload: 2.0, velocity: 500, onlytargetcategory: 'SURFACE' }] },
    };
    const mockUnits = [
      { id: 'armart', name: 'Shellshocker' },
      { id: 'armflash', name: 'Stout' },
      { id: 'corraid', name: 'Brute' },
      { id: 'armbull', name: 'Bull' },
      { id: 'legkark', name: 'Kark' },
      { id: 'corpyro', name: 'Fiend' },
      { id: 'corgol', name: 'Tzar' },
    ];
    const cfg = {
      ...createDefaultChaosConfig('distinct-weps-scav'),
      factionFilter: 'scav',
      intensity: 'cursed',
      luaSpawnUnits: true,
      spawnCount: 6,
      spawnTarget: 'scav',
      spawnDomain: 'auto',
      spawnWeaponSwap: true,
      domains: {
        durability: true, economy: true, mobility: true, weapons: true,
        colorRave: true, soundShuffle: true, weaponSwap: true,
      },
    };
    const mods = buildChaosTweakModules(cfg, { allUnitsList: mockUnits, defaultsDb: mockDb });
    mods.forEach(mod => {
      expect(Math.ceil(mod.rawLua.length / 3) * 4).toBeLessThan(16384);
    });
    const luaCode = mods.map(mod => mod.rawLua).join('\n');

    const L = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(L);
    const fixture = `
      UnitDefs = {
        mycustom1 = {
          name = "mycustom1", health = 5000, metalcost = 1000, speed = 50,
          customparams = { scavcustomsquad = true },
          weapons = { { def = "G1", onlytargetcategory = "SURFACE" }, { def = "G2", onlytargetcategory = "SURFACE" }, { def = "G3", onlytargetcategory = "SURFACE" } },
          weapondefs = {
            g1 = { name = "g1", damage = { default = 100 }, range = 400, reloadtime = 1, weaponvelocity = 500 },
            g2 = { name = "g2", damage = { default = 200 }, range = 500, reloadtime = 1, weaponvelocity = 500 },
            g3 = { name = "g3", damage = { default = 300 }, range = 600, reloadtime = 1, weaponvelocity = 500 },
          },
        },
        corscavdtf = { name = "corscavdtf", health = 1610, speed = 0, weapons = { { def = "FW" } }, weapondefs = { fw = { name = "fw", damage = { default = 50 }, range = 220, reloadtime = 0.2, weaponvelocity = 400 } } },
        corscavdtl = { name = "corscavdtl", health = 1330, speed = 0, weapons = { { def = "LW" } }, weapondefs = { lw = { name = "lw", damage = { default = 80 }, range = 400, reloadtime = 0.5, weaponvelocity = 400 } } },
        corscavdtm = { name = "corscavdtm", health = 1610, speed = 0, weapons = { { def = "MW" } }, weapondefs = { mw = { name = "mw", damage = { default = 100 }, range = 550, reloadtime = 1.0, weaponvelocity = 400 } } },
        raptor_land_1 = { name = "raptor_land_1", health = 900, speed = 60, weapons = { { def = "RW", onlytargetcategory = "SURFACE" } }, weapondefs = { rw = { name = "rw", damage = { default = 90 }, range = 300, reloadtime = 0.5, weaponvelocity = 400 } } },
        armcomlvl5 = { name = "armcomlvl5", health = 5000, speed = 40, weapons = { { def = "CW", onlytargetcategory = "SURFACE" } }, weapondefs = { cw = { name = "cw", damage = { default = 150 }, range = 300, reloadtime = 0.8, weaponvelocity = 400 } } },
        armdecom = { name = "armdecom", health = 3000, speed = 40, weapons = { { def = "DW", onlytargetcategory = "SURFACE" } }, weapondefs = { dw = { name = "dw", damage = { default = 120 }, range = 300, reloadtime = 0.8, weaponvelocity = 400 } } },
        armart = { name = "armart", health = 700, metalcost = 160, speed = 60, weapons = { { def = "W_ART", onlytargetcategory = "SURFACE" } }, weapondefs = { w_art = { name = "w_art", damage = { default = 180 }, range = 700, reloadtime = 4, weaponvelocity = 600 } } },
        armflash = { name = "armflash", health = 600, metalcost = 110, speed = 100, weapons = { { def = "W_EMG", onlytargetcategory = "SURFACE" } }, weapondefs = { w_emg = { name = "w_emg", damage = { default = 40 }, range = 200, reloadtime = 0.4, weaponvelocity = 500 } } },
        corraid = { name = "corraid", health = 950, metalcost = 210, speed = 78, weapons = { { def = "W_RAID", onlytargetcategory = "SURFACE" } }, weapondefs = { w_raid = { name = "w_raid", damage = { default = 75 }, range = 260, reloadtime = 0.7, weaponvelocity = 450 } } },
        armbull = { name = "armbull", health = 4500, metalcost = 1000, speed = 62, weapons = { { def = "W_BULL", onlytargetcategory = "SURFACE" } }, weapondefs = { w_bull = { name = "w_bull", damage = { default = 260 }, range = 420, reloadtime = 1.3, weaponvelocity = 500 } } },
        legkark = { name = "legkark", health = 1100, metalcost = 310, speed = 42, weapons = { { def = "W_KARK", onlytargetcategory = "SURFACE" } }, weapondefs = { w_kark = { name = "w_kark", damage = { default = 110 }, range = 320, reloadtime = 0.9, weaponvelocity = 480 } } },
        corpyro = { name = "corpyro", health = 1050, metalcost = 220, speed = 82, weapons = { { def = "W_PYRO", onlytargetcategory = "SURFACE" } }, weapondefs = { w_pyro = { name = "w_pyro", damage = { default = 60 }, range = 140, reloadtime = 0.2, weaponvelocity = 400 } } },
        corgol = { name = "corgol", health = 7500, metalcost = 1700, speed = 48, weapons = { { def = "W_GOL", onlytargetcategory = "SURFACE" } }, weapondefs = { w_gol = { name = "w_gol", damage = { default = 520 }, range = 480, reloadtime = 2.0, weaponvelocity = 500 } } },
      }
      UnitDefNames = {}
      ${luaCode}
      local wepSeen, totalW, dupW, badDonor, namedOk, count = {}, 0, 0, 0, 0, 0
      local realNames = { Shellshocker=true, Stout=true, Brute=true, Bull=true, Kark=true, Fiend=true, Tzar=true }
      for id, u in pairs(UnitDefs) do
        if id:sub(1, 6) == "chaos_" then
          count = count + 1
          local base = id:match("^chaos_(.-)_%d+$")
          if base:find("raptor") or base:find("comlvl") or base:find("decom") then badDonor = badDonor + 1 end
          local hn = tostring(u.customparams.i18n_en_humanname or "")
          for rn in pairs(realNames) do if hn:find(rn) then namedOk = namedOk + 1 break end end
          for _, wd in pairs(u.weapondefs) do
            totalW = totalW + 1
            if wepSeen[wd.name] then dupW = dupW + 1 else wepSeen[wd.name] = true end
          end
        end
      end
      return count, badDonor, totalW, dupW, namedOk
    `;
    expect(lauxlib.luaL_dostring(L, to_luastring(fixture))).toBe(lua.LUA_OK);
    expect(lua.lua_tonumber(L, -5)).toBe(6);
    expect(lua.lua_tonumber(L, -4)).toBe(0);
    expect(lua.lua_tonumber(L, -3)).toBe(6);
    expect(lua.lua_tonumber(L, -2)).toBe(0);
    expect(lua.lua_tonumber(L, -1)).toBe(6);
  });

  it('enforces ballistic velocity, missile flighttime, burst/beam reload floors, sight sync, and skips fake helper weapons', () => {
    const db = {
      armcan: {
        health: 900, metalcost: 200, energycost: 1500, buildtime: 2400, maxvelocity: 50, sightdistance: 250,
        weaponSlots: [
          { slot: 1, defKey: 'bigcannon', damage: 200, range: 600, reload: 0.2, velocity: 120, mygravity: 0.2, gravityaffected: true },
          { slot: 2, defKey: 'aimhull', damage: 50, range: 300, reload: 1 },
        ],
      },
      armmsl: {
        health: 700, metalcost: 180, energycost: 1400, buildtime: 2200, maxvelocity: 60, sightdistance: 300,
        weaponSlots: [
          { slot: 1, defKey: 'rocket', damage: 120, range: 700, reload: 0.1, velocity: 200, flighttime: 1.0, burst: 4, burstrate: 0.2 },
          { slot: 2, defKey: 'legphsound', damage: 30, range: 200, reload: 1 },
        ],
      },
      armbeam: {
        health: 800, metalcost: 220, energycost: 1800, buildtime: 2500, maxvelocity: 55, sightdistance: 400,
        weaponSlots: [
          { slot: 1, defKey: 'beamgun', damage: 150, range: 500, reload: 0.2, velocity: 900, beamtime: 0.8 },
        ],
      },
    };
    const jsRes = computeChaosMutations(
      [{ id: 'armcan', name: 'Can' }, { id: 'armmsl', name: 'Msl' }, { id: 'armbeam', name: 'Beam' }],
      db,
      {
        ...createDefaultChaosConfig('physics-js'),
        intensity: 'balanced',
        protectEdited: false,
        domains: { durability: false, economy: false, mobility: false, weapons: true, wildFirepower: false, shields: false, buildEco: false },
      },
      { rng: () => 1 },
    );
    const map = new Map(jsRes.updates.map(u => [`${u.unitId}.${u.key}`, u.value]));
    const canRange = map.get('armcan.weapon_slot_1_range');
    const minCanVel = Math.ceil(Math.sqrt(canRange * 0.2 * 900 * 1.15));
    expect(map.get('armcan.weapon_slot_1_velocity')).toBeGreaterThanOrEqual(minCanVel);
    expect(map.get('armcan.sightdistance')).toBeGreaterThanOrEqual(Math.round(canRange * 0.9));
    expect(map.has('armcan.weapon_slot_2_damage')).toBe(false);
    expect(map.has('armmsl.weapon_slot_2_damage')).toBe(false);
    const mslRange = map.get('armmsl.weapon_slot_1_range');
    const mslVel = map.get('armmsl.weapon_slot_1_velocity');
    expect(map.get('armmsl.weapon_slot_1_flighttime')).toBeGreaterThanOrEqual(Math.round(((mslRange / mslVel) * 1.35) * 10) / 10);
    expect(map.get('armmsl.weapon_slot_1_reload')).toBeGreaterThanOrEqual(0.7);
    expect(map.get('armbeam.weapon_slot_1_reload')).toBeGreaterThanOrEqual(0.85);

    const luaCode = generateChaosLuaModule({
      ...createDefaultChaosConfig('physics-lua'),
      intensity: 'balanced',
      domains: { durability: false, economy: false, mobility: false, weapons: true, wildFirepower: true, shields: false, buildEco: false, colorRave: false, soundShuffle: false, weaponSwap: false },
    });
    const L = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(L);
    const fx = `
      UnitDefs = {
        armcan = {
          health = 900, sightdistance = 250,
          weapons = { { def = "BIGCANNON" } },
          weapondefs = {
            bigcannon = { weapontype = "Cannon", mygravity = 0.2, damage = { default = 200 }, range = 800, reloadtime = 0.1, weaponvelocity = 100 },
            aimhull = { damage = { default = 50 }, range = 300, reloadtime = 1 },
          },
        },
        armmsl = {
          health = 700, sightdistance = 300,
          weapons = { { def = "ROCKET" } },
          weapondefs = {
            rocket = { damage = { default = 120 }, range = 900, reloadtime = 0.05, weaponvelocity = 200, flighttime = 0.5, burst = 4, burstrate = 0.2 },
          },
        },
      }
      ${luaCode}
      local c = UnitDefs.armcan.weapondefs.bigcannon
      local m = UnitDefs.armmsl.weapondefs.rocket
      return c.weaponvelocity, c.range, UnitDefs.armcan.sightdistance, UnitDefs.armcan.weapondefs.aimhull.damage.default, m.flighttime, m.range, m.weaponvelocity, m.burst, m.projectiles, m.reloadtime
    `;
    expect(lauxlib.luaL_dostring(L, to_luastring(fx))).toBe(lua.LUA_OK);
    const mRel = lua.lua_tonumber(L, -1);
    const mProj = lua.lua_tonumber(L, -2);
    const mBurst = lua.lua_tonumber(L, -3);
    const mVel = lua.lua_tonumber(L, -4);
    const mRange = lua.lua_tonumber(L, -5);
    const mFt = lua.lua_tonumber(L, -6);
    const fakeDmg = lua.lua_tonumber(L, -7);
    const cSight = lua.lua_tonumber(L, -8);
    const cRange = lua.lua_tonumber(L, -9);
    const cVel = lua.lua_tonumber(L, -10);
    expect(cVel).toBeGreaterThanOrEqual(Math.ceil(Math.sqrt(cRange * 0.2 * 900 * 1.15)));
    expect(cSight).toBeGreaterThanOrEqual(Math.floor(cRange * 0.9));
    expect(fakeDmg).toBe(50);
    expect(mFt).toBeGreaterThanOrEqual(Math.ceil((mRange / mVel) * 13.5) / 10);
    expect(mBurst * mProj).toBeLessThanOrEqual(24);
    expect(mRel).toBeGreaterThanOrEqual(0.05);
  });

  it('excludes commanders/transports/carriers/minelayers, respects turret toggles, and shuffles Editable Spawn weapons without replacement', () => {
    const db = {
      armcom: { health: 3000, metalcost: 2000, maxvelocity: 38, commander: true, weaponSlots: [{ slot: 1, defKey: 'comlaser', damage: 100, range: 300, reload: 0.8, velocity: 600, onlytargetcategory: 'SURFACE' }] },
      armcomnew: { health: 3000, metalcost: 2000, maxvelocity: 38, weaponSlots: [{ slot: 1, defKey: 'cnlaser', damage: 100, range: 300, reload: 0.8, velocity: 600, onlytargetcategory: 'SURFACE' }] },
      legcomt2def: { health: 5000, metalcost: 4000, maxvelocity: 35, weaponSlots: [{ slot: 1, defKey: 't2laser', damage: 200, range: 400, reload: 0.8, velocity: 600, onlytargetcategory: 'SURFACE' }] },
      armdfly: { health: 1000, metalcost: 300, maxvelocity: 180, canfly: true, cruisealt: 100, weaponSlots: [{ slot: 1, defKey: 'paralyzer', damage: 80, range: 250, reload: 1.0, velocity: 500, onlytargetcategory: 'SURFACE' }] },
      armcarry: { health: 4000, metalcost: 1500, maxvelocity: 40, weaponSlots: [{ slot: 1, defKey: 'carrygun', damage: 100, range: 350, reload: 1.0, velocity: 500, onlytargetcategory: 'SURFACE' }] },
      armmlv: { health: 250, metalcost: 80, maxvelocity: 70, weaponSlots: [{ slot: 1, defKey: 'mlvgun', damage: 50, range: 200, reload: 1.0, velocity: 500, onlytargetcategory: 'SURFACE' }] },
      armllt: { health: 600, metalcost: 90, maxvelocity: 0, weaponSlots: [{ slot: 1, defKey: 'llt_laser', damage: 90, range: 430, reload: 0.5, velocity: 900, onlytargetcategory: 'SURFACE' }] },
      armflash: { health: 600, metalcost: 110, maxvelocity: 100, weaponSlots: [{ slot: 1, defKey: 'emg_a', damage: 40, range: 200, reload: 0.4, velocity: 500, onlytargetcategory: 'SURFACE' }] },
      corraid: { health: 950, metalcost: 210, maxvelocity: 78, weaponSlots: [{ slot: 1, defKey: 'cannon_b', damage: 75, range: 260, reload: 0.7, velocity: 450, onlytargetcategory: 'SURFACE' }] },
      armbull: { health: 4500, metalcost: 1000, maxvelocity: 62, weaponSlots: [{ slot: 1, defKey: 'cannon_c', damage: 260, range: 420, reload: 1.3, velocity: 500, onlytargetcategory: 'SURFACE' }] },
    };
    const units = Object.keys(db).map(id => ({ id, name: id.toUpperCase() }));

    const noTurretWeps = generateRandomCustomUnits(units, db, {
      ...createDefaultChaosConfig('turret-off'),
      spawnTarget: 'scav',
      spawnDomain: 'ground',
      spawnCount: 3,
      spawnWeaponSwap: true,
      includeTurretWeapons: false,
      includeTurretHulls: false,
    });
    expect(noTurretWeps.clones).toHaveLength(3);
    expect(noTurretWeps.clones.every(c => ['armflash', 'corraid', 'armbull'].includes(c.baseId))).toBe(true);
    const pickedDefs = noTurretWeps.clones.map(c => c.weaponSwaps['1'].sourceWeaponDefKey);
    expect(new Set(pickedDefs).size).toBe(3);
    expect(pickedDefs).not.toContain('llt_laser');

    const withTurretHulls = generateRandomCustomUnits(units, db, {
      ...createDefaultChaosConfig('turret-on'),
      spawnTarget: 'both',
      spawnDomain: 'ground',
      spawnCount: 4,
      includeTurretWeapons: true,
      includeTurretHulls: true,
    });
    const lltClone = withTurretHulls.clones.find(c => c.baseId === 'armllt');
    expect(lltClone).toBeDefined();
    expect(withTurretHulls.tweaksByUnitId[lltClone.newId]['customparams.scavcustomsquad']).toBeUndefined();
  });

  it('randomizes wildFirepower, shields, and buildEco in both JS and Lua', () => {
    const db = {
      corgate: {
        health: 3000, metalcost: 3500, energycost: 50000, buildtime: 40000, maxvelocity: 0,
        weaponSlots: [{ slot: 1, defKey: 'repulsor', isShield: true, shieldpower: 6000, shieldradius: 550, shieldpowerregen: 130, shieldstartingpower: 2000 }],
      },
      armck: {
        health: 540, metalcost: 110, energycost: 1500, buildtime: 3400, maxvelocity: 45,
        workertime: 80, builddistance: 130, metalmake: 1.2, energymake: 7,
        weaponSlots: [],
      },
      armflash: {
        health: 600, metalcost: 110, maxvelocity: 100,
        weaponSlots: [{ slot: 1, defKey: 'emg', damage: 40, range: 200, reload: 0.4, velocity: 500, burst: 2, burstrate: 0.1, projectiles: 2, accuracy: 200, sprayangle: 300 }],
      },
    };
    const jsRes = computeChaosMutations(
      [{ id: 'corgate', name: 'Aegis' }, { id: 'armck', name: 'Con Bot' }, { id: 'armflash', name: 'Stout' }],
      db,
      {
        ...createDefaultChaosConfig('domains-js'),
        intensity: 'arcade',
        protectEdited: false,
        domains: { durability: false, economy: false, mobility: false, weapons: false, wildFirepower: true, shields: true, buildEco: true },
      },
      { rng: () => 0.99 },
    );
    const map = new Map(jsRes.updates.map(u => [`${u.unitId}.${u.key}`, u.value]));
    expect(map.get('corgate.customparams.shield_power')).toBe(map.get('corgate.weapon_slot_1_shieldpower'));
    expect(map.get('corgate.customparams.shield_radius')).toBe(map.get('corgate.weapon_slot_1_shieldradius'));
    expect(map.get('armck.workertime')).toBeGreaterThan(80);
    expect(map.get('armck.builddistance')).toBeGreaterThan(130);
    expect(map.get('armck.metalmake')).toBeGreaterThan(1.2);
    expect(map.get('armck.energymake')).toBeGreaterThan(7);
    expect(map.get('armflash.weapon_slot_1_burst') * map.get('armflash.weapon_slot_1_projectiles')).toBeLessThanOrEqual(24);

    const luaCode = generateChaosLuaModule({
      ...createDefaultChaosConfig('domains-lua'),
      intensity: 'arcade',
      domains: { durability: false, economy: false, mobility: false, weapons: false, wildFirepower: true, shields: true, buildEco: true, colorRave: false, soundShuffle: false, weaponSwap: false },
    });
    const L = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(L);
    const fx = `
      UnitDefs = {
        corgate = { health = 3000, weapondefs = { repulsor = { shield = { power = 6000, radius = 550, powerRegen = 130, startingPower = 2000 } } } },
        armck = { health = 540, workertime = 80, builddistance = 130, metalmake = 1.2, energymake = 7 },
        armflash = { health = 600, weapons = { { def = "EMG" } }, weapondefs = { emg = { damage = { default = 40 }, range = 200, reloadtime = 0.4, burst = 2, burstrate = 0.1, projectiles = 2, accuracy = 200, sprayangle = 300 } } },
      }
      ${luaCode}
      local sh = UnitDefs.corgate.weapondefs.repulsor.shield
      return sh.power, UnitDefs.corgate.customparams.shield_power, sh.radius, UnitDefs.corgate.customparams.shield_radius, UnitDefs.armck.workertime, UnitDefs.armck.builddistance, UnitDefs.armflash.weapondefs.emg.burst, UnitDefs.armflash.weapondefs.emg.projectiles
    `;
    expect(lauxlib.luaL_dostring(L, to_luastring(fx))).toBe(lua.LUA_OK);
    const proj = lua.lua_tonumber(L, -1);
    const burst = lua.lua_tonumber(L, -2);
    const bd = lua.lua_tonumber(L, -3);
    const wt = lua.lua_tonumber(L, -4);
    const cpRad = lua.lua_tonumber(L, -5);
    const shRad = lua.lua_tonumber(L, -6);
    const cpPow = lua.lua_tonumber(L, -7);
    const shPow = lua.lua_tonumber(L, -8);
    expect(shPow).toBe(cpPow);
    expect(shPow).not.toBe(6000);
    expect(shRad).toBe(cpRad);
    expect(wt).not.toBe(80);
    expect(bd).not.toBe(130);
    expect(burst * proj).toBeLessThanOrEqual(24);
  });

  it('auto-splits maxed-out combined Lua into 2 valid lobby-safe modules that pass Fengari and Preflight', () => {
    const db = {};
    const units = [];
    for (let i = 0; i < 20; i += 1) {
      const id = `armtest_${i}`;
      db[id] = {
        health: 500 + i * 100, metalcost: 100 + i * 20, maxvelocity: 60, sightdistance: 400,
        weaponSlots: [{ slot: 1, defKey: `w_${i}`, damage: 50 + i * 5, range: 300, reload: 0.8, velocity: 500, onlytargetcategory: 'SURFACE' }],
      };
      units.push({ id, name: `Test Unit ${i}` });
    }
    const maxCfg = {
      ...createDefaultChaosConfig('max-split-99'),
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
    };
    const mods = buildChaosTweakModules(maxCfg, { allUnitsList: units, defaultsDb: db });
    expect(mods).toHaveLength(2);
    expect(mods[0].id).toBe(CHAOS_MODULE_ID);
    expect(mods[1].id).toBe(CHAOS_SPAWN_MODULE_ID);
    mods.forEach(mod => {
      expect(Math.ceil(mod.rawLua.length / 3) * 4).toBeLessThan(16384);
      const L = lauxlib.luaL_newstate();
      lualib.luaL_openlibs(L);
      const fx = `
        UnitDefs = {
          armflash = { name = "armflash", health = 600, metalcost = 110, speed = 80, sightdistance = 350, weapons = { { def = "EMG", onlytargetcategory = "SURFACE" } }, weapondefs = { emg = { damage = { default = 40 }, range = 250, reloadtime = 0.4, weaponvelocity = 500 } } },
          corraid = { name = "corraid", health = 950, metalcost = 210, speed = 70, sightdistance = 350, weapons = { { def = "CAN", onlytargetcategory = "SURFACE" } }, weapondefs = { can = { damage = { default = 75 }, range = 300, reloadtime = 0.7, weaponvelocity = 450 } } },
        }
        UnitDefNames = {}
        ${mod.rawLua}
      `;
      expect(lauxlib.luaL_dostring(L, to_luastring(fx))).toBe(lua.LUA_OK);
    });

    const knownUnitIds = ['armflash', 'corraid', ...units.map(u => u.id)];
    const analysis = analyzeTweakPackage(mods, { knownUnitIds });
    const preflight = buildCompatibilityPreflight({
      tweakModules: mods,
      packageAnalysis: analysis,
      knownUnitIds,
      validationIssues: [],
      compiledModules: { slots: [], units: { required: 0, maximum: 30 }, defs: { required: 2, maximum: 30 } },
    });
    expect(analysis.unknownCustomParameters).toEqual([]);
    expect(preflight.items.filter(i => i.level === 'blocker' || i.level === 'warning')).toEqual([]);
    expect(preflight.status).toBe('ready');
  });
});
