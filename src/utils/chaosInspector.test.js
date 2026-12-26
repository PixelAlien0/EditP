import { describe, expect, it } from 'vitest';
import { lua, lauxlib, lualib, to_luastring } from 'fengari';
import {
  buildChaosTweakModules,
  computeChaosMutations,
  createDefaultChaosConfig,
  generateRandomCustomUnits,
} from './chaosRandomizer.js';
import {
  buildInspectorReport,
  formatChaosPatchNotes,
  simulateChaosLuaOnUnitDefs,
} from './chaosInspector.js';

function createFixture() {
  return {
    armflash: {
      name: 'armflash',
      humanname: 'Stout',
      health: 600,
      metalcost: 110,
      energycost: 1000,
      buildtime: 1800,
      speed: 101,
      turnrate: 520,
      sightdistance: 280,
      weapons: [{ def: 'EMG', onlytargetcategory: 'SURFACE' }],
      weapondefs: {
        emg: {
          name: 'emg',
          damage: { default: 40 },
          range: 200,
          reloadtime: 0.4,
          weaponvelocity: 500,
          areaofeffect: 16,
          impulsefactor: 0.2,
          burst: 2,
          burstrate: 0.1,
          projectiles: 1,
          accuracy: 150,
          sprayangle: 200,
        },
      },
    },
    armart: {
      name: 'armart',
      humanname: 'Shellshocker',
      health: 700,
      metalcost: 160,
      energycost: 1500,
      buildtime: 2600,
      speed: 60,
      turnrate: 300,
      sightdistance: 350,
      weapons: [{ def: 'ARTGUN', onlytargetcategory: 'SURFACE' }],
      weapondefs: {
        artgun: {
          name: 'artgun',
          weapontype: 'Cannon',
          mygravity: 0.2,
          damage: { default: 180 },
          range: 710,
          reloadtime: 4.3,
          weaponvelocity: 450,
          areaofeffect: 48,
          impulsefactor: 0.5,
        },
      },
    },
    armck: {
      name: 'armck',
      humanname: 'Construction Bot',
      health: 540,
      metalcost: 110,
      energycost: 1500,
      buildtime: 3400,
      speed: 45,
      turnrate: 400,
      sightdistance: 300,
      workertime: 80,
      builddistance: 130,
      metalmake: 1.2,
      energymake: 7,
      buildoptions: ['armflash'],
    },
    armmsl: {
      name: 'armmsl',
      humanname: 'Slinger',
      health: 650,
      metalcost: 180,
      energycost: 1400,
      buildtime: 2200,
      speed: 65,
      turnrate: 420,
      sightdistance: 320,
      weapons: [{ def: 'ROCKET', onlytargetcategory: 'SURFACE' }],
      weapondefs: {
        rocket: {
          name: 'rocket',
          damage: { default: 120 },
          range: 620,
          reloadtime: 1.5,
          weaponvelocity: 260,
          flighttime: 1.2,
          areaofeffect: 32,
          burst: 3,
          burstrate: 0.2,
          projectiles: 2,
        },
      },
    },
    corgate: {
      name: 'corgate',
      humanname: 'Aegis',
      health: 3000,
      metalcost: 3500,
      energycost: 50000,
      buildtime: 40000,
      speed: 0,
      weapondefs: {
        repulsor: {
          name: 'repulsor',
          shield: { power: 6000, radius: 550, powerRegen: 130, startingPower: 2000 },
        },
      },
    },
    corraid: {
      name: 'corraid',
      humanname: 'Brute',
      health: 950,
      metalcost: 210,
      energycost: 1800,
      buildtime: 2900,
      speed: 78,
      turnrate: 460,
      sightdistance: 320,
      weapons: [{ def: 'LIGHTCANNON', onlytargetcategory: 'SURFACE' }],
      weapondefs: {
        lightcannon: {
          name: 'lightcannon',
          damage: { default: 75 },
          range: 260,
          reloadtime: 0.7,
          weaponvelocity: 450,
          areaofeffect: 24,
        },
      },
    },
    armlab: {
      name: 'armlab',
      humanname: 'Bot Lab',
      health: 2600,
      metalcost: 620,
      energycost: 1200,
      buildtime: 6500,
      buildoptions: ['armflash', 'armart', 'armmsl', 'corraid'],
    },
  };
}

function serializeLuaUnitDefs(expr) {
  return `
    local function ser(v)
      local t = type(v)
      if t == "number" then
        if v == math.floor(v) then return string.format("%.0f", v) end
        return tostring(v)
      elseif t == "string" then
        return string.format("%q", v)
      elseif t == "boolean" then
        return v and "true" or "false"
      elseif t == "table" then
        local isArr = true
        local n = 0
        for k in pairs(v) do
          n = n + 1
          if type(k) ~= "number" or k < 1 or math.floor(k) ~= k then isArr = false break end
        end
        if isArr and n == #v then
          local parts = {}
          for i = 1, #v do parts[#parts+1] = ser(v[i]) end
          return "[" .. table.concat(parts, ",") .. "]"
        else
          local keys = {}
          for k in pairs(v) do keys[#keys+1] = tostring(k) end
          table.sort(keys)
          local parts = {}
          for _, k in ipairs(keys) do parts[#parts+1] = string.format("%q", k) .. ":" .. ser(v[k]) end
          return "{" .. table.concat(parts, ",") .. "}"
        end
      end
      return "null"
    end
    return ser(${expr})
  `;
}

function runLuaAndReadUnitDefs(unitDefsObj, modules, tweaks = {}) {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  const toLua = v => {
    if (Array.isArray(v)) return `{${v.map(toLua).join(',')}}`;
    if (v && typeof v === 'object') {
      const parts = Object.entries(v).map(([k, x]) => {
        const key = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(k) ? k : `[${JSON.stringify(k)}]`;
        return `${key}=${toLua(x)}`;
      });
      return `{${parts.join(',')}}`;
    }
    if (typeof v === 'string') return JSON.stringify(v);
    if (typeof v === 'boolean' || typeof v === 'number') return String(v);
    return 'nil';
  };
  const code = `
    UnitDefs = ${toLua(unitDefsObj)}
    UnitDefNames = {}
    ${modules.map(m => m.rawLua).join('\n')}
    ${serializeLuaUnitDefs('UnitDefs')}
  `;
  const rc = lauxlib.luaL_dostring(L, to_luastring(code));
  if (rc !== lua.LUA_OK) {
    throw new Error(lua.lua_tojsstring(L, -1));
  }
  const raw = lua.lua_tojsstring(L, -1);
  // Sanity touch on tweaks param keeps signature extensible
  void tweaks;
  return JSON.parse(raw);
}

function assertUnitDefsMatch(luaDefs, jsDefs, unitId) {
  const l = luaDefs[unitId];
  const j = jsDefs[unitId];
  expect(l, `missing Lua unit ${unitId}`).toBeDefined();
  expect(j, `missing JS unit ${unitId}`).toBeDefined();

  ['health', 'metalcost', 'energycost', 'buildtime', 'speed', 'turnrate', 'sightdistance', 'workertime', 'builddistance', 'metalmake', 'energymake'].forEach(k => {
    if (j[k] !== undefined) expect(l[k], `${unitId}.${k}`).toBeCloseTo(j[k], 6);
  });

  if (j.customparams?.scavcustomsquad !== undefined) {
    expect(l.customparams?.scavcustomsquad, `${unitId}.cp.scavcustomsquad`).toBe(j.customparams.scavcustomsquad);
    expect(l.customparams?.scavsquadminanger, `${unitId}.cp.minanger`).toBe(j.customparams.scavsquadminanger);
    expect(l.customparams?.scavsquadmaxanger, `${unitId}.cp.maxanger`).toBe(j.customparams.scavsquadmaxanger);
    expect(l.customparams?.scavsquadrarity, `${unitId}.cp.rarity`).toBe(j.customparams.scavsquadrarity);
  }
  if (j.customparams?.shield_power !== undefined) {
    expect(l.customparams?.shield_power, `${unitId}.cp.shield_power`).toBe(j.customparams.shield_power);
    expect(l.customparams?.shield_radius, `${unitId}.cp.shield_radius`).toBe(j.customparams.shield_radius);
  }
  if (j.weapondefs) {
    Object.keys(j.weapondefs).forEach(wk => {
      const lw = l.weapondefs?.[wk];
      const jw = j.weapondefs[wk];
      expect(lw, `${unitId}.weapondefs.${wk}`).toBeDefined();
      if (jw.shield) {
        expect(lw.shield?.power, `${unitId}.${wk}.shield.power`).toBe(jw.shield.power);
        expect(lw.shield?.radius, `${unitId}.${wk}.shield.radius`).toBe(jw.shield.radius);
        expect(lw.shield?.powerRegen, `${unitId}.${wk}.shield.powerRegen`).toBe(jw.shield.powerRegen);
        expect(lw.shield?.startingPower, `${unitId}.${wk}.shield.startingPower`).toBe(jw.shield.startingPower);
        return;
      }
      expect(lw.name, `${unitId}.${wk}.name`).toBe(jw.name);
      expect(lw.damage?.default, `${unitId}.${wk}.damage`).toBe(jw.damage?.default);
      ['range', 'reloadtime', 'weaponvelocity', 'flighttime', 'areaofeffect', 'impulsefactor', 'burst', 'burstrate', 'projectiles', 'accuracy', 'sprayangle'].forEach(f => {
        if (jw[f] !== undefined) expect(lw[f], `${unitId}.${wk}.${f}`).toBeCloseTo(jw[f], 6);
      });
      ['rgbcolor', 'rgbcolor2', 'soundstart', 'soundhit'].forEach(f => {
        if (jw[f] !== undefined) expect(lw[f], `${unitId}.${wk}.${f}`).toBe(jw[f]);
      });
    });
  }
}

describe('chaosInspector', () => {
  it('matches actual Fengari Lua output 100% in single-slot and auto-split 2-slot modes', () => {
    const fixture = createFixture();
    const tweaks = { armck_protected: { health: 999 } };
    const soundOptions = ['bertha1', 'xplomed2', 'lasrfir1'];

    const singleConfig = {
      ...createDefaultChaosConfig('parity-single-42'),
      outputMode: 'lua-loop',
      factionFilter: 'all',
      intensity: 'arcade',
      protectEdited: true,
      autoBalanceCost: true,
      luaSpawnUnits: false,
      domains: {
        durability: true,
        economy: true,
        mobility: true,
        weapons: true,
        wildFirepower: true,
        shields: true,
        buildEco: true,
        colorRave: true,
        soundShuffle: true,
        weaponSwap: true,
      },
    };
    const singleMods = buildChaosTweakModules(singleConfig, { tweaks, soundOptions });
    const luaSingle = runLuaAndReadUnitDefs(fixture, singleMods, tweaks);
    const simSingle = simulateChaosLuaOnUnitDefs(fixture, singleConfig, { tweaks, soundOptions });
    expect(Object.keys(luaSingle).sort()).toEqual(Object.keys(simSingle.unitDefsAfter).sort());
    Object.keys(simSingle.unitDefsAfter).forEach(id => assertUnitDefsMatch(luaSingle, simSingle.unitDefsAfter, id));

    const splitConfig = {
      ...singleConfig,
      seed: 'parity-split-99',
      intensity: 'cursed',
      luaSpawnUnits: true,
      spawnCount: 4,
      spawnTarget: 'both',
      spawnDomain: 'ground',
      spawnWeaponSwap: true,
    };
    const mockUnits = Object.keys(fixture).map(id => ({ id, name: fixture[id].humanname }));
    const mockDb = {
      armflash: { health: 600, maxvelocity: 101, weaponSlots: [{ slot: 1, defKey: 'emg', damage: 40, range: 200, reload: 0.4, velocity: 500, onlytargetcategory: 'SURFACE' }] },
      armart: { health: 700, maxvelocity: 60, weaponSlots: [{ slot: 1, defKey: 'artgun', damage: 180, range: 710, reload: 4.3, velocity: 450, onlytargetcategory: 'SURFACE' }] },
      armmsl: { health: 650, maxvelocity: 65, weaponSlots: [{ slot: 1, defKey: 'rocket', damage: 120, range: 620, reload: 1.5, velocity: 260, onlytargetcategory: 'SURFACE' }] },
      corraid: { health: 950, maxvelocity: 78, weaponSlots: [{ slot: 1, defKey: 'lightcannon', damage: 75, range: 260, reload: 0.7, velocity: 450, onlytargetcategory: 'SURFACE' }] },
    };
    const splitMods = buildChaosTweakModules(splitConfig, { tweaks, soundOptions, allUnitsList: mockUnits, defaultsDb: mockDb });
    expect(splitMods).toHaveLength(2);
    const omitNameHints = !splitMods[1].rawLua.includes('local nms={');
    const luaSplit = runLuaAndReadUnitDefs(fixture, splitMods, tweaks);
    const simSplit = simulateChaosLuaOnUnitDefs(fixture, splitConfig, {
      tweaks,
      soundOptions,
      allUnitsList: mockUnits,
      defaultsDb: mockDb,
      omitNameHints,
    });
    expect(Object.keys(luaSplit).sort()).toEqual(Object.keys(simSplit.unitDefsAfter).sort());
    Object.keys(simSplit.unitDefsAfter).forEach(id => assertUnitDefsMatch(luaSplit, simSplit.unitDefsAfter, id));
    expect(simSplit.spawnedUnits).toHaveLength(4);
    expect(luaSplit.armlab.buildoptions).toEqual(simSplit.unitDefsAfter.armlab.buildoptions);
  });

  it('keeps per-unit rolled stats stable when unrelated alphabetically-earlier units are added', () => {
    const fixtureA = createFixture();
    const fixtureB = {
      aaa_extra_unit: {
        name: 'aaa_extra_unit',
        humanname: 'Extra',
        health: 500,
        metalcost: 100,
        energycost: 800,
        buildtime: 1200,
        speed: 55,
        turnrate: 300,
        sightdistance: 300,
        weapons: [{ def: 'EXGUN', onlytargetcategory: 'SURFACE' }],
        weapondefs: { exgun: { name: 'exgun', damage: { default: 50 }, range: 250, reloadtime: 0.5, weaponvelocity: 500 } },
      },
      ...createFixture(),
    };
    const cfg = {
      ...createDefaultChaosConfig('per-unit-stable-7'),
      outputMode: 'lua-loop',
      factionFilter: 'all',
      intensity: 'cursed',
      domains: {
        durability: true,
        economy: true,
        mobility: true,
        weapons: true,
        wildFirepower: true,
        shields: true,
        buildEco: true,
        colorRave: true,
        soundShuffle: true,
        weaponSwap: false,
      },
    };
    const mods = buildChaosTweakModules(cfg);
    const outA = runLuaAndReadUnitDefs(fixtureA, mods);
    const outB = runLuaAndReadUnitDefs(fixtureB, mods);

    Object.keys(fixtureA).forEach(id => {
      assertUnitDefsMatch(outA, outB, id);
    });
  });

  it('normalizes all 3 modes in buildInspectorReport and formats patch notes', () => {
    const defaultsDb = {
      armflash: {
        health: 600, metalcost: 110, energycost: 1000, buildtime: 1800, maxvelocity: 101, sightdistance: 280,
        weaponSlots: [{ slot: 1, defKey: 'emg', damage: 40, range: 200, reload: 0.4, velocity: 500, onlytargetcategory: 'SURFACE' }],
      },
      corraid: {
        health: 950, metalcost: 210, energycost: 1800, buildtime: 2900, maxvelocity: 78, sightdistance: 320,
        weaponSlots: [{ slot: 1, defKey: 'lightcannon', damage: 75, range: 260, reload: 0.7, velocity: 450, onlytargetcategory: 'SURFACE' }],
      },
    };
    const units = [
      { id: 'armflash', name: 'Stout' },
      { id: 'corraid', name: 'Brute' },
    ];
    const cfg = { ...createDefaultChaosConfig('report-seed'), intensity: 'arcade', protectEdited: false };

    const preview = computeChaosMutations(units, defaultsDb, cfg);
    const tweaksReport = buildInspectorReport({ mode: 'tweaks', config: cfg, preview });
    expect(tweaksReport.isSimulated).toBe(false);
    expect(tweaksReport.summary.mutatedUnitCount).toBe(2);
    expect(tweaksReport.summary.totalFieldChanges).toBe(preview.allChanges.length);

    const spawnPreview = generateRandomCustomUnits(units, defaultsDb, { ...cfg, spawnCount: 2, spawnTarget: 'scav', spawnWeaponSwap: true });
    const spawnReport = buildInspectorReport({ mode: 'spawn-units', config: cfg, spawnPreview });
    expect(spawnReport.summary.spawnedUnitCount).toBe(2);
    expect(spawnReport.spawnedUnits[0].weapons.length).toBeGreaterThan(0);

    const luaCfg = { ...cfg, outputMode: 'lua-loop', luaSpawnUnits: true, spawnCount: 2, spawnTarget: 'scav' };
    const luaReport = buildInspectorReport({
      mode: 'lua-loop',
      config: luaCfg,
      allUnitsList: units,
      defaultsDb,
    });
    expect(luaReport.isSimulated).toBe(true);
    expect(luaReport.summary.mutatedUnitCount).toBe(2);
    expect(luaReport.summary.spawnedUnitCount).toBe(2);

    const notes = formatChaosPatchNotes(luaReport, luaCfg, 'lua-loop');
    expect(notes).toContain('Seed: report-seed');
    expect(notes).toContain('Spawned Units:');
    expect(notes).toContain('Notable Unit Changes:');
  });
});
