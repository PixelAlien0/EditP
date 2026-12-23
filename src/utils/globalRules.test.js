import { describe, expect, it } from 'vitest';
import { lua, lauxlib, lualib, to_luastring } from 'fengari';
import {
  createGlobalRule,
  evaluateGlobalRuleMatches,
  generateGlobalRulesBlockLua,
  GLOBAL_RULES_BEGIN,
  GLOBAL_RULES_END,
  normalizeGlobalRules,
} from './globalRules.js';
import { compileTweakDefsLua } from './tweakdefsHelper.js';

function runLuaWithUnitDefs(source, unitDefs) {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  const setup = `
    UnitDefs = ${unitDefs}
    ${source}
    return UnitDefs
  `;
  const status = lauxlib.luaL_dostring(L, to_luastring(setup));
  if (status !== lua.LUA_OK) {
    throw new Error(`Lua error: ${lua.lua_tojsstring(L, -1)}`);
  }
  const readNumber = (unitId, field) => {
    const code = `return UnitDefs["${unitId}"].${field}`;
    if (lauxlib.luaL_dostring(L, to_luastring(code)) !== lua.LUA_OK) {
      throw new Error(`Lua read error: ${lua.lua_tojsstring(L, -1)}`);
    }
    const val = lua.lua_tonumber(L, -1);
    lua.lua_pop(L, 1);
    return val;
  };
  return { readNumber };
}

describe('globalRules compiler', () => {
  const sampleUnits = [
    { id: 'armpw', tags: ['bots', 't1'], weaponCount: 1 },
    { id: 'armmav', tags: ['bots', 't2'], weaponCount: 1 },
    { id: 'scav_armpw', tags: ['bots', 'scavenger', 't1'], weaponCount: 1 },
    { id: 'raptor_land_swarmer', tags: ['raptor', 't1'], weaponCount: 1 },
  ];

  it('normalizes rules and counts matching units accurately', () => {
    const rules = normalizeGlobalRules([
      { id: 'r1', filterScope: 'techlevel', filterValue: '2', target: 'health', operation: 'multiply', value: 1.5 },
      { id: 'r1', filterScope: 'all', target: 'health', operation: 'multiply', value: 2 },
      { id: 'r2', filterScope: 'faction', filterValue: 'scav', target: 'speed', operation: 'multiply', value: 1.25 },
      { id: 'bad', filterScope: 'invalid', target: 'health', operation: 'multiply', value: 2 },
    ]);
    expect(rules).toHaveLength(3);
    expect(evaluateGlobalRuleMatches(rules[0], sampleUnits)).toBe(1);
    expect(evaluateGlobalRuleMatches(rules[1], sampleUnits)).toBe(1);
    expect(evaluateGlobalRuleMatches(createGlobalRule({ filterScope: 'faction', filterValue: 'arm' }), sampleUnits)).toBe(2);
  });

  it('executes generated Lua loops cleanly in Fengari and mutates UnitDefs accurately', () => {
    const rules = [
      { id: 't2_hp', enabled: true, filterScope: 'techlevel', filterValue: '2', target: 'health', operation: 'multiply', value: 1.5 },
      { id: 'scav_spd', enabled: true, filterScope: 'faction', filterValue: 'scav', target: 'speed', operation: 'multiply', value: 1.2 },
      { id: 'arm_rng', enabled: true, filterScope: 'faction', filterValue: 'arm', target: 'weapon_range', operation: 'add', value: 100 },
      { id: 'all_dmg', enabled: true, filterScope: 'all', filterValue: '', target: 'weapon_damage', operation: 'multiply', value: 2 },
      { id: 'all_rld', enabled: true, filterScope: 'all', filterValue: '', target: 'weapon_reload', operation: 'set', value: 0.01 },
      { id: 'off', enabled: false, filterScope: 'all', filterValue: '', target: 'health', operation: 'set', value: 99999 },
    ];
    const luaCode = generateGlobalRulesBlockLua(rules, { compactLuaFormatting: true });
    expect(luaCode).toContain(GLOBAL_RULES_BEGIN);
    expect(luaCode).toContain(GLOBAL_RULES_END);

    const compiled = compileTweakDefsLua({
      currentTweakDefsLua: '',
      customUnitClones: [],
      buildMenuWizardSteps: [],
      disabledUnitIds: [],
      unitBuildOptions: {},
      compileFlags: { compactLuaFormatting: true },
      globalRules: rules,
    });
    expect(compiled).toContain(GLOBAL_RULES_BEGIN);

    const runtime = runLuaWithUnitDefs(luaCode, `{
      armpw = { health = 300, speed = 75, weapondefs = { gun = { range = 200, reloadtime = 1.0, damage = { default = 10 } } } },
      armmav = { health = 1000, speed = 50, customparams = { techlevel = 2 }, weapondefs = { gun = { range = 300, reloadtime = 0.8, damage = { default = 50 } } } },
      scav_armpw = { health = 300, speed = 100, weapondefs = { gun = { range = 200, reloadtime = 1.0, damage = { default = 10 } } } },
    }`);

    expect(runtime.readNumber('armpw', 'health')).toBe(300);
    expect(runtime.readNumber('armmav', 'health')).toBe(1500);
    expect(runtime.readNumber('scav_armpw', 'speed')).toBeCloseTo(120);
    expect(runtime.readNumber('armpw', 'weapondefs.gun.range')).toBe(300);
    expect(runtime.readNumber('scav_armpw', 'weapondefs.gun.range')).toBe(200);
    expect(runtime.readNumber('armpw', 'weapondefs.gun.damage.default')).toBe(20);
    expect(runtime.readNumber('armpw', 'weapondefs.gun.reloadtime')).toBeCloseTo(0.05);
  });
});
