import https from 'https';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { pathToFileURL } from 'url';
import fengari from 'fengari';
import { reconcileUnitCategories } from './scripts/game-data-snapshot.mjs';
import { reconcileDynamicUnitFamilies } from './scripts/dynamic-unit-families.mjs';

const {
  lua,
  lauxlib,
  lualib,
  to_jsstring: toJsString,
  to_luastring: toLuaString,
} = fengari;

const FENGARI_INSTRUCTION_LIMIT = 500_000;
const FENGARI_MAX_DEPTH = 16;

const BAR_LUA_STUBS = `
BAR = {
  Utilities = {
    Gametype = {
      IsScavengers = function() return false end,
      IsRaptors = function() return false end,
    },
  },
}
Spring = {
  GetModOptions = function() return {} end,
  GetTeamList = function() return {} end,
  Echo = function() end,
}
VFS = {
  Include = function() return {} end,
}
io = nil
os = nil
package = nil
require = nil
dofile = nil
loadfile = nil
`;

function luaValueToPlainJs(L, index, depth, maxDepth, visited) {
  if (depth > maxDepth) return undefined;
  const valueType = lua.lua_type(L, index);
  if (valueType === lua.LUA_TNIL) return undefined;
  if (valueType === lua.LUA_TBOOLEAN) return Boolean(lua.lua_toboolean(L, index));
  if (valueType === lua.LUA_TNUMBER) return lua.lua_tonumber(L, index);
  if (valueType === lua.LUA_TSTRING) return toJsString(lua.lua_tostring(L, index));
  if (valueType !== lua.LUA_TTABLE) return undefined;

  const absoluteIndex = lua.lua_absindex(L, index);
  const pointer = lua.lua_topointer(L, absoluteIndex);
  if (visited.has(pointer)) return undefined;
  visited.add(pointer);
  const object = {};
  lua.lua_pushnil(L);
  while (lua.lua_next(L, absoluteIndex) !== 0) {
    const key = luaValueToPlainJs(L, -2, depth + 1, maxDepth, visited);
    const value = luaValueToPlainJs(L, -1, depth + 1, maxDepth, visited);
    if (key !== undefined && value !== undefined) {
      object[String(key)] = value;
    }
    lua.lua_pop(L, 1);
  }
  visited.delete(pointer);
  return object;
}

export function parseLuaWithFengari(luaStr) {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  try {
    const stubBytes = toLuaString(BAR_LUA_STUBS);
    if (lauxlib.luaL_loadbuffer(L, stubBytes, stubBytes.length, toLuaString('@stubs')) !== lua.LUA_OK) {
      throw new Error(`Failed to load BAR stubs: ${toJsString(lua.lua_tostring(L, -1))}`);
    }
    if (lua.lua_pcall(L, 0, 0, 0) !== lua.LUA_OK) {
      throw new Error(`Failed to initialize BAR stubs: ${toJsString(lua.lua_tostring(L, -1))}`);
    }

    const sourceBytes = toLuaString(luaStr);
    if (lauxlib.luaL_loadbuffer(L, sourceBytes, sourceBytes.length, toLuaString('@unitdef')) !== lua.LUA_OK) {
      throw new Error(`Lua syntax error: ${toJsString(lua.lua_tostring(L, -1))}`);
    }

    lua.lua_sethook(L, hookState => (
      lauxlib.luaL_error(hookState, toLuaString('Instruction budget exceeded while parsing UnitDef'))
    ), lua.LUA_MASKCOUNT, FENGARI_INSTRUCTION_LIMIT);

    const status = lua.lua_pcall(L, 0, 1, 0);
    lua.lua_sethook(L, null, 0, 0);
    if (status !== lua.LUA_OK) {
      throw new Error(`Lua runtime error: ${toJsString(lua.lua_tostring(L, -1))}`);
    }

    const parsed = luaValueToPlainJs(L, -1, 0, FENGARI_MAX_DEPTH, new Set());
    lua.lua_pop(L, 1);
    if (!parsed || typeof parsed !== 'object' || Object.keys(parsed).length === 0) {
      throw new Error('UnitDef Lua did not return a table');
    }
    return parsed;
  } finally {
    lua.lua_close(L);
  }
}

export function parseUnitLua(luaStr) {
  try {
    return parseLua(luaStr);
  } catch {
    return parseLuaWithFengari(luaStr);
  }
}

const SOURCE_REPOSITORY = 'beyond-all-reason/Beyond-All-Reason';
const REQUESTED_SOURCE_REF = process.env.BAR_SOURCE_COMMIT || process.env.BAR_SOURCE_REF || 'master';
const LOCAL_BAR_REPOSITORY = process.env.BAR_REPOSITORY || '';

const DATA_PATHS = Object.freeze({
  defaults: 'src/data/unit-defaults.json',
  categories: 'src/data/unit-categories.json',
  rosters: 'src/data/factory-rosters.json',
});

function readExistingJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return {};
  }
}

function mergeWeaponSlots(existingSlots, freshSlots) {
  if (!Array.isArray(freshSlots)) return existingSlots;
  if (!Array.isArray(existingSlots)) return freshSlots;
  const existingBySlot = new Map(existingSlots.map(slot => [Number(slot.slot), slot]));
  return freshSlots.map(slot => ({ ...existingBySlot.get(Number(slot.slot)), ...slot }));
}

function mergeUnitDefaults(existing, fresh) {
  const merged = { ...existing, ...fresh };
  if (fresh.weaponSlots || existing.weaponSlots) {
    merged.weaponSlots = mergeWeaponSlots(existing.weaponSlots, fresh.weaponSlots);
  }
  return merged;
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const options = {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
      }
    };
    https.get(url, options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for ${url}`));
          return;
        }
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

function fetchRawText(url) {
  return new Promise((resolve, reject) => {
    const options = {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
      }
    };
    https.get(url, options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode === 200) {
          resolve(data);
        } else {
          reject(new Error(`Status: ${res.statusCode}`));
        }
      });
    }).on('error', reject);
  });
}

function localSourcePath(...segments) {
  return path.join(LOCAL_BAR_REPOSITORY, ...segments);
}

function walkLuaFiles(directory, result = []) {
  if (!fs.existsSync(directory)) return result;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) walkLuaFiles(absolutePath, result);
    else if (entry.isFile() && entry.name.endsWith('.lua')) result.push(absolutePath);
  }
  return result;
}

function resolveLocalSourceCommit() {
  if (/^[a-f0-9]{40}$/i.test(REQUESTED_SOURCE_REF)) return REQUESTED_SOURCE_REF;
  return execFileSync('git', ['-C', LOCAL_BAR_REPOSITORY, 'rev-parse', `${REQUESTED_SOURCE_REF}^{commit}`], {
    encoding: 'utf8',
  }).trim();
}

export function parseLua(luaStr) {
  // Protect Lua long-bracket strings while comments and table keys are
  // normalized. Factory yardmaps commonly use multiline [[...]] values,
  // which are not valid JavaScript string literals.
  const longStrings = [];
  let clean = luaStr.replace(/\[(=*)\[([\s\S]*?)\]\1\]/g, (_match, _equals, value) => {
    const token = `__BAR_LONG_STRING_${longStrings.length}__`;
    longStrings.push(value);
    return token;
  });
  // Remove comments after long strings have been protected.
  clean = clean.replace(/--.*$/gm, '');
  clean = clean.trim();
  // Some BAR definitions declare descriptive scalar locals before returning
  // the UnitDef table. Preserve those values for files that reference them,
  // while leaving helper-heavy files to the existing fallback path.
  const returnMatch = clean.match(/(^|\n)\s*return\s+/m);
  if (!returnMatch) throw new Error('No top-level return table found');
  const preamble = clean.slice(0, returnMatch.index).trim();
  clean = clean.slice(returnMatch.index + returnMatch[0].length).trim();
  const localNames = [];
  const localValues = [];
  const localPattern = /(?:^|\n)\s*local\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(true|false|-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*$/gim;
  for (const match of preamble.matchAll(localPattern)) {
    const rawValue = match[2];
    let value;
    if (rawValue === 'true' || rawValue === 'false') value = rawValue === 'true';
    else if (/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(rawValue)) value = Number(rawValue);
    else value = rawValue.slice(1, -1);
    localNames.push(match[1]);
    localValues.push(value);
  }
  const quotedStrings = [];
  clean = clean.replace(/(["'])((?:\\.|(?!\1)[^\\\r\n])*)\1/g, (_match, _quote, value) => {
    const token = `__BAR_QUOTED_STRING_${quotedStrings.length}__`;
    quotedStrings.push(value.replace(/\\([\\"'])/g, '$1'));
    return `"${token}"`;
  });
  clean = clean.replace(/;\s*$/gm, ',');
  clean = clean.replace(/\bnil\b/g, 'null');
  // Lua permits array-style tables without numeric keys. BAR uses this form
  // for some factory buildoptions (notably legavp), while JavaScript object
  // literals require those values to live in an array.
  clean = clean.replace(/(\bbuildoptions\s*=\s*)\{([^{}]*)\}/g, (match, prefix, body) => {
    const hasExplicitKeys = /(?:^|,)\s*(?:\[[^\]]+\]|[A-Za-z_][A-Za-z0-9_]*)\s*=/m.test(body);
    return hasExplicitKeys ? match : `${prefix}[${body}]`;
  });
  // Convert key = value to key: value
  clean = clean.replace(/([a-zA-Z0-9_]+)\s*=\s*/g, '"$1": ');
  // Convert [key] = value to key: value
  clean = clean.replace(/\[\s*"([A-Za-z0-9_]+)"\s*\]\s*=\s*/g, '"$1": ');
  clean = clean.replace(/\[\s*([a-zA-Z0-9_'-]+)\s*\]\s*=\s*/g, '"$1": ');
  clean = clean.replace(/__BAR_LONG_STRING_(\d+)__/g, (_match, index) => JSON.stringify(longStrings[Number(index)]));
  clean = clean.replace(/"__BAR_QUOTED_STRING_(\d+)__"/g, (_match, index) => JSON.stringify(quotedStrings[Number(index)]));
  // Evaluate
  const fn = new Function(...localNames, `return ${clean}`);
  return fn(...localValues);
}

const CORE_NUMBER_ALIASES = Object.freeze({
  metalcost: ['metalcost', 'buildcostmetal'],
  energycost: ['energycost', 'buildcostenergy'],
  buildtime: ['buildtime'],
  health: ['health', 'maxdamage'],
  sightdistance: ['sightdistance'],
  radardistance: ['radardistance'],
  sonardistance: ['sonardistance'],
  workertime: ['workertime'],
  metalmake: ['metalmake'],
  extractsmetal: ['extractsmetal'],
  energymake: ['energymake'],
  metalstorage: ['metalstorage'],
  energystorage: ['energystorage'],
  cloakcost: ['cloakcost'],
  cloakcostmoving: ['cloakcostmoving'],
  builddistance: ['builddistance'],
  autoheal: ['autoheal'],
  maxslope: ['maxslope'],
  maxwaterdepth: ['maxwaterdepth'],
  minwaterdepth: ['minwaterdepth'],
  transportcapacity: ['transportcapacity'],
  footprintx: ['footprintx'],
  footprintz: ['footprintz'],
  maxthisunit: ['maxthisunit'],
  acceleration: ['acceleration', 'maxacc'],
  brakerate: ['brakerate', 'maxdec', 'brakeRate'],
  turnrate: ['turnrate', 'turnRate'],
  mass: ['mass'],
  cruisealt: ['cruisealt', 'cruisealtitude'],
  maxvelocity: ['maxvelocity', 'speed'],
});

export function extractCoreUnitDefaults(unit = {}) {
  const defaults = {};
  for (const [target, aliases] of Object.entries(CORE_NUMBER_ALIASES)) {
    const source = aliases.find(alias => unit[alias] !== undefined);
    if (!source) continue;
    const value = Number(unit[source]);
    if (Number.isFinite(value)) defaults[target] = value;
  }
  return defaults;
}

const MOUNT_ONLY_WEAPON_KEYS = new Set([
  'slot', 'defKey', 'onlytargetcategory', 'badtargetcategory', 'slaveto', 'maindir',
  'maxangledif', 'weaponaimadjustpriority', 'fastautoretargeting', 'fastquerypointupdate',
  'burstcontrolwhenoutofarc', 'accurateleading',
]);

const DAMAGE_CATEGORY_ALIASES = Object.freeze({
  commanders: 'damage_vs_commander',
  vtol: 'damage_vs_vtol',
  subs: 'damage_vs_subs',
  shields: 'damage_vs_shields',
  scavboss: 'damage_vs_scavboss',
  raptorqueen: 'damage_vs_raptorqueen',
  raptor: 'damage_vs_raptor',
  mines: 'damage_vs_mines',
});

const SHIELD_FIELD_ALIASES = Object.freeze({
  repulser: 'shieldrepulser',
  smart: 'shieldsmart',
  exterior: 'shieldexterior',
  visible: 'shieldvisible',
  maxspeed: 'shieldmaxspeed',
  force: 'shieldforce',
  radius: 'shieldradius',
  power: 'shieldpower',
  startingpower: 'shieldstartingpower',
  powerregen: 'shieldpowerregen',
  powerregenenergy: 'shieldpowerregenenergy',
  energyuse: 'shieldenergyuse',
  rechargedelay: 'shieldrechargedelay',
  intercepttype: 'shieldintercepttype',
});

const EXTRA_UNIT_FIELDS = [
  'explodeas', 'selfdestructas', 'damagemodifier', 'builddistance', 'reclaimspeed',
  'resurrectspeed', 'canreclaim', 'canresurrect', 'canassist', 'canrepair',
  'canrestore', 'canmove', 'builder', 'hidedamage', 'capturable', 'onoffable',
  'reclaimable', 'nochasecategory', 'seismicsignature', 'movementclass',
];

export function extractUnitRecord(id, unit, filePath = '', existingDefaultsEntry = {}) {
  const defaults = {};

  Object.assign(defaults, extractCoreUnitDefaults(unit));

  [
    'yardmap', 'objectname', 'script', 'buildpic', 'icontype',
    'collisionvolumetype', 'collisionvolumescales', 'collisionvolumeoffsets',
  ].forEach(key => {
    if (unit[key] !== undefined) defaults[key] = String(unit[key]).trim().replace(/\s+/g, ' ');
  });

  EXTRA_UNIT_FIELDS.forEach(field => {
    const rawKey = unit[field] !== undefined
      ? field
      : Object.keys(unit).find(k => k.toLowerCase() === field);
    if (!rawKey) return;
    const value = unit[rawKey];
    if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
      defaults[field] = value;
    }
  });

  // Customparams (techlevel, energy conv keys)
  if (unit.customparams) {
    const cp = unit.customparams;
    if (cp.techlevel !== undefined) {
      defaults['customparams.techlevel'] = parseInt(cp.techlevel, 10);
    }
    if (cp.energyconv_capacity !== undefined) {
      defaults['customparams.energyconv_capacity'] = parseFloat(cp.energyconv_capacity);
    }
    if (cp.energyconv_efficiency !== undefined) {
      defaults['customparams.energyconv_efficiency'] = parseFloat(cp.energyconv_efficiency);
    }
    [
      'armordef', 'restrictions_exclusion', 'crashable', 'fall_damage_multiplier',
      'water_fall_damage_multiplier', 'unitgroup', 'ignore_noair', 'attacksafetydistance',
      'overrange_distance', 'paralyzemultiplier', 'removestop', 'maxrange',
    ].forEach(key => {
      if (cp[key] === undefined) return;
      if (typeof cp[key] === 'number' || typeof cp[key] === 'boolean') defaults[`customparams.${key}`] = cp[key];
      else defaults[`customparams.${key}`] = String(cp[key]);
    });
  }

  // Boolean parameters
  if (unit.cantbetransported !== undefined) {
    defaults.cantbetransported = unit.cantbetransported === true || unit.cantbetransported === 'true';
  }
  if (unit.stealth !== undefined) {
    defaults.stealth = unit.stealth === true || unit.stealth === 'true';
  }
  if (unit.sonarstealth !== undefined) {
    defaults.sonarstealth = unit.sonarstealth === true || unit.sonarstealth === 'true';
  } else if (unit.sonarStealth !== undefined) {
    defaults.sonarstealth = unit.sonarStealth === true || unit.sonarStealth === 'true';
  }

  // Weapon defaults
  if (unit.weapons) {
    const slots = [];
    Object.entries(unit.weapons).forEach(([slotStr, w]) => {
      const slotNum = parseInt(slotStr, 10);
      if (isNaN(slotNum) || !w || typeof w !== 'object') return;
      const defName = w.def;
      if (defName && unit.weapondefs) {
        const defKey = Object.keys(unit.weapondefs).find(k => k.toLowerCase() === defName.toLowerCase());
        if (defKey && unit.weapondefs[defKey]) {
          const wDef = unit.weapondefs[defKey];
          const wSlot = {
            slot: slotNum,
            defKey: defKey.toLowerCase(),
            range: wDef.range !== undefined ? parseFloat(wDef.range) : 0,
            reload: wDef.reloadtime !== undefined ? parseFloat(wDef.reloadtime) : 0,
            velocity: wDef.weaponvelocity !== undefined ? parseFloat(wDef.weaponvelocity) : (wDef.velocity !== undefined ? parseFloat(wDef.velocity) : 0),
            flighttime: wDef.flighttime !== undefined ? parseFloat(wDef.flighttime) : 0,
            aoe: wDef.areaofeffect !== undefined ? parseFloat(wDef.areaofeffect) : (wDef.areaOfEffect !== undefined ? parseFloat(wDef.areaOfEffect) : 0),
            accuracy: wDef.accuracy !== undefined ? parseFloat(wDef.accuracy) : 0,
            sprayangle: wDef.sprayangle !== undefined ? parseFloat(wDef.sprayangle) : (wDef.sprayAngle !== undefined ? parseFloat(wDef.sprayAngle) : 0),
            projectiles: wDef.projectiles !== undefined ? parseInt(wDef.projectiles, 10) : 1,
            burst: wDef.burst !== undefined ? parseInt(wDef.burst, 10) : 1,
            burstrate: wDef.burstrate !== undefined ? parseFloat(wDef.burstrate) : (wDef.burstRate !== undefined ? parseFloat(wDef.burstRate) : 0),
          };

          const numberFields = [
            'edgeeffectiveness', 'impulsefactor', 'impulseboost', 'energypershot', 'metalpershot',
            'paralyzetime', 'mygravity', 'heightboostfactor', 'startvelocity', 'weaponacceleration',
            'turnrate', 'trajectoryheight', 'wobble', 'dance', 'movingaccuracy', 'targetmoveerror',
            'predictboost', 'leadlimit', 'leadbonus', 'targetborder', 'cylindertargeting', 'tolerance',
            'firetolerance', 'proximitypriority', 'collisionsize', 'numbounce', 'bounceslip',
            'bouncerebound', 'beamtime', 'minintensity', 'duration', 'falloffrate', 'thickness',
            'corethickness', 'laserflaresize', 'intensity', 'interceptedbyshieldtype',
          ];
          numberFields.forEach(field => {
            if (wDef[field] !== undefined && Number.isFinite(Number(wDef[field]))) {
              wSlot[field === 'collisionsize' ? 'collisionSize' : field] = Number(wDef[field]);
            }
          });

          const booleanFields = [
            'impactonly', 'noexplode', 'burnblow', 'noselfdamage', 'paralyzer', 'waterweapon',
            'firesubmersed', 'collidefeature', 'collideneutral', 'collideground', 'tracks',
            'fixedlauncher', 'smoketrail', 'groundbounce', 'waterbounce', 'beamburst', 'sweepfire',
            'hardstop', 'explosionscar', 'alwaysvisible', 'toairweapon',
          ];
          booleanFields.forEach(field => {
            if (wDef[field] !== undefined) {
              wSlot[field] = wDef[field] === true || wDef[field] === 'true' || wDef[field] === 1;
            }
          });

          ['rgbcolor', 'rgbcolor2', 'cegtag', 'model', 'explosiongenerator', 'soundstart', 'soundhit', 'soundhitwet', 'soundhitdry', 'texture1', 'texture2', 'texture3', 'colormap'].forEach(field => {
            if (wDef[field] !== undefined) wSlot[field] = String(wDef[field]);
          });
          if (wSlot.cegtag !== undefined) {
            wSlot.cegTag = wSlot.cegtag;
            delete wSlot.cegtag;
          }

          if (wDef.shield && typeof wDef.shield === 'object') {
            Object.entries(SHIELD_FIELD_ALIASES).forEach(([srcKey, dstKey]) => {
              const value = wDef.shield[srcKey];
              if (value !== undefined) wSlot[dstKey] = value;
            });
          }

          const weaponCustomParams = wDef.customparams || {};
          const customParamFields = {
            spawns_name: 'spawns_name', spawns_surface: 'spawns_surface', spawns_mode: 'spawns_mode',
            spawns_expire: 'spawns_expire', spawns_ceg: 'spawns_ceg', spawns_stun: 'spawns_stun',
            spawn_blocked_by_shield: 'spawn_blocked_by_shield', carried_unit: 'carried_unit',
            dronetype: 'dronetype', spawnrate: 'spawnrate', maxunits: 'maxunits',
            startingdronecount: 'startingdronecount', controlradius: 'controlradius',
            engagementrange: 'engagementrange', enabledocking: 'enabledocking',
            dockingpieces: 'dockingpieces', dockingradius: 'dockingradius',
            dockinghelperspeed: 'dockinghelperspeed', dockingarmor: 'dockingarmor',
            dockinghealrate: 'dockinghealrate', docktohealthreshold: 'docktohealthreshold',
            attackformationspread: 'attackformationspread', attackformationoffset: 'attackformationoffset',
            decayrate: 'decayrate', deathdecayrate: 'deathdecayrate',
            carrierdeaththroe: 'carrierdeaththroe', holdfireradius: 'holdfireradius',
            droneminimumidleradius: 'droneminimumidleradius', droneairtime: 'droneairtime',
            dronedocktime: 'dronedocktime', droneammo: 'droneammo',
            metalcost: 'spawn_metal_cost', buildcostmetal: 'spawn_metal_cost',
            energycost: 'spawn_energy_cost', buildcostenergy: 'spawn_energy_cost',
            cluster_def: 'cluster_def', cluster_number: 'cluster_number',
            speceffect: 'speceffect', spread_angle: 'spread_angle',
            max_range_reduction: 'max_range_reduction',
            cruise_min_height: 'cruise_min_height', cruise_max_height: 'cruise_max_height',
            lockon_dist: 'lockon_dist', guidance_lost_radius: 'guidance_lost_radius',
            speceffect_def: 'speceffect_def', number: 'speceffect_number',
            splitexplosionceg: 'splitexplosionceg', waterpenceg: 'waterpenceg',
            cegtag: 'speceffect_cegtag', model: 'speceffect_model',
            tracking_turn_radius: 'tracking_turn_radius',
          };
          Object.entries(customParamFields).forEach(([sourceKey, editorKey]) => {
            const value = weaponCustomParams[sourceKey];
            if (value === undefined) return;
            if (typeof value === 'number' || typeof value === 'boolean') wSlot[editorKey] = value;
            else if (typeof value === 'string' && /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) {
              wSlot[editorKey] = Number(value);
            } else wSlot[editorKey] = String(value);
          });

          if (w.onlytargetcategory !== undefined) wSlot.onlytargetcategory = String(w.onlytargetcategory);
          if (w.badtargetcategory !== undefined) wSlot.badtargetcategory = String(w.badtargetcategory);
          if (wDef.damage) {
            wSlot.damage = parseFloat(wDef.damage.default || 0);
            Object.entries(DAMAGE_CATEGORY_ALIASES).forEach(([srcKey, dstKey]) => {
              const rawDmg = wDef.damage[srcKey];
              if (rawDmg !== undefined && Number.isFinite(Number(rawDmg))) {
                wSlot[dstKey] = Number(rawDmg);
              }
            });
          } else {
            wSlot.damage = 0;
          }
          slots.push(wSlot);
        }
      }
    });
    if (slots.length > 0) {
      slots.sort((a, b) => a.slot - b.slot);
      defaults.weaponSlots = slots;

      const firstSlot = slots[0];
      defaults.weapon1def = firstSlot.defKey;
      defaults.weapon1Damage = firstSlot.damage;
      defaults.weapon1Reload = firstSlot.reload;
      defaults.weapon1Range = firstSlot.range;
      defaults.weapon1Velocity = firstSlot.velocity;
      defaults.weapon1Flighttime = firstSlot.flighttime;
      defaults.weapon1Aoe = firstSlot.aoe;
      defaults.weapon1Accuracy = firstSlot.accuracy;
      defaults.weapon1Sprayangle = firstSlot.sprayangle;
      defaults.weapon1Projectiles = firstSlot.projectiles;
      defaults.weapon1Burst = firstSlot.burst;
      defaults.weapon1Burstrate = firstSlot.burstrate;
    }
  }

  const mergedDefaults = mergeUnitDefaults(existingDefaultsEntry || {}, defaults);
  if (Array.isArray(mergedDefaults.weaponSlots) && mergedDefaults.weaponSlots.length > 0) {
    const weaponDefs = { ...(mergedDefaults.weaponDefs || {}) };
    mergedDefaults.weaponSlots.forEach(slot => {
      const defKey = String(slot.defKey || '').trim().toLowerCase();
      if (!defKey || weaponDefs[defKey]) return;
      weaponDefs[defKey] = Object.fromEntries(
        Object.entries(slot).filter(([key]) => !MOUNT_ONLY_WEAPON_KEYS.has(key)),
      );
    });
    if (Object.keys(weaponDefs).length > 0) {
      mergedDefaults.weaponDefs = weaponDefs;
    }
  }

  const tags = [];
  const pathLower = String(filePath || '').toLowerCase();
  const isBoss = pathLower.includes('boss');
  const isAircraft = unit.canfly === true
    || Number(unit.cruisealt ?? unit.cruisealtitude) > 0;
  if (isBoss) {
    tags.push('bots', 'scavenger');
  } else if (isAircraft || pathLower.includes('aircraft') || pathLower.includes('seaplane')) {
    tags.push('aircraft');
  } else if (pathLower.includes('bot') || pathLower.includes('raptor')) {
    tags.push('bots');
  } else if (pathLower.includes('vehicle')) {
    tags.push('vehicles');
  } else if (pathLower.includes('hover')) {
    tags.push('hovercraft');
  } else if (pathLower.includes('ship') || pathLower.includes('sub')) {
    tags.push('ships');
  }

  if (unit.buildoptions && Object.keys(unit.buildoptions).length > 0) {
    tags.push('factories');
  } else if (!isBoss && (unit.speed === 0 || !unit.speed)) {
    if (unit.weapons && Object.keys(unit.weapons).length > 0) {
      tags.push('defenses');
    } else {
      tags.push('buildings');
    }
  }

  const tech = unit.customparams?.techlevel ?? (isBoss ? 4 : 1);
  tags.push(`t${tech}`);

  let roster = null;
  if (unit.buildoptions) {
    const list = [];
    Object.values(unit.buildoptions).forEach(bo => {
      if (typeof bo === 'string') {
        list.push(bo.toLowerCase());
      }
    });
    if (list.length > 0) {
      roster = list;
    }
  }

  return {
    defaults: mergedDefaults,
    categories: [...new Set(tags)],
    roster,
  };
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function run() {
  try {
    const hasLocalSource = Boolean(LOCAL_BAR_REPOSITORY)
      && fs.existsSync(path.join(LOCAL_BAR_REPOSITORY, '.git'));
    const commit = hasLocalSource
      ? null
      : await fetchJson(`https://api.github.com/repos/${SOURCE_REPOSITORY}/commits/${REQUESTED_SOURCE_REF}`);
    const sourceCommit = hasLocalSource ? resolveLocalSourceCommit() : commit.sha;
    if (!/^[a-f0-9]{40}$/i.test(sourceCommit || '')) {
      throw new Error(`Unable to resolve BAR source ref ${REQUESTED_SOURCE_REF}.`);
    }
    console.log(`Pinned BAR source: ${sourceCommit}`);

    const existingDefaults = readExistingJson(DATA_PATHS.defaults);
    const existingCategories = readExistingJson(DATA_PATHS.categories);
    const existingRosters = readExistingJson(DATA_PATHS.rosters);
    let unwrappedUnits;
    try {
      console.log(`1. Loading language/en/units.json from ${hasLocalSource ? 'the local BAR checkout' : 'GitHub'}...`);
      const langUnits = hasLocalSource
        ? JSON.parse(fs.readFileSync(localSourcePath('language', 'en', 'units.json'), 'utf8'))
        : await fetchJson(`https://cdn.jsdelivr.net/gh/${SOURCE_REPOSITORY}@${sourceCommit}/language/en/units.json`);
      unwrappedUnits = langUnits.units || langUnits;
      console.log(`Downloaded name/desc database. Names keys: ${Object.keys(unwrappedUnits.names || {}).length}`);
      
      // Save to units.json
      fs.writeFileSync('src/data/units.json', JSON.stringify(unwrappedUnits, null, 2), 'utf8');
      console.log('Saved src/data/units.json');
    } catch (e) {
      console.warn('Failed to download language/en/units.json, falling back to local src/data/units.json:', e.message);
      unwrappedUnits = JSON.parse(fs.readFileSync('src/data/units.json', 'utf8'));
    }

    console.log(`2. ${hasLocalSource ? 'Reading' : 'Fetching'} repository unit definitions...`);
    const unitFiles = hasLocalSource
      ? walkLuaFiles(localSourcePath('units')).map(absolutePath => ({
        path: path.relative(LOCAL_BAR_REPOSITORY, absolutePath).replace(/\\/g, '/'),
        absolutePath,
      }))
      : (await fetchJson(`https://api.github.com/repos/${SOURCE_REPOSITORY}/git/trees/${sourceCommit}?recursive=1`)).tree
        ?.filter(file => file.path.startsWith('units/') && file.path.endsWith('.lua'));
    if (!unitFiles) {
      console.error('Failed to locate unit definitions.');
      return;
    }
    console.log(`Found ${unitFiles.length} unit definition paths in repository.`);

    const defaultsDb = {};
    const categoriesDb = {};
    const rostersDb = {};

    const batchSize = 35;
    console.log(`3. Downloading and parsing unit files in batches of ${batchSize}...`);

    for (let i = 0; i < unitFiles.length; i += batchSize) {
      const batch = unitFiles.slice(i, i + batchSize);
      console.log(`Processing batch ${Math.floor(i/batchSize) + 1}/${Math.ceil(unitFiles.length/batchSize)}...`);
      
      const promises = batch.map(file => {
        const source = hasLocalSource
          ? Promise.resolve(fs.readFileSync(file.absolutePath, 'utf8'))
          : fetchRawText(`https://cdn.jsdelivr.net/gh/${SOURCE_REPOSITORY}@${sourceCommit}/${file.path}`);
        return source.then(text => {
          try {
            const parsedObj = parseUnitLua(text);
            const unitKey = Object.keys(parsedObj)[0];
            const unit = parsedObj[unitKey];
            return { id: unitKey.toLowerCase(), unit, path: file.path };
          } catch (e) {
            console.warn(`Parse failed for ${file.path}: ${e.message}`);
            return null;
          }
        }).catch((err) => {
          console.error(`Fetch failed for ${file.path}: ${err.message}`);
          return null;
        });
      });

      const results = await Promise.all(promises);

      results.forEach(res => {
        if (!res || !res.unit) return;
        const { id, unit, path: filePath } = res;
        const record = extractUnitRecord(id, unit, filePath, existingDefaults[id] || {});
        defaultsDb[id] = record.defaults;
        categoriesDb[id] = record.categories;
        if (record.roster) rostersDb[id] = record.roster;
      });

      // Small throttling delay to avoid connection resets
      await delay(100);
    }

    // --- D. Programmatically generate scavenger variants for all normal units ---
    console.log('3.5. Generating scavenger variants for all normal units...');
    let generatedScavsCount = 0;
    Object.keys(defaultsDb).forEach(baseId => {
      if (baseId.startsWith('scav_') || baseId.includes('scav') || baseId.includes('raptor') || baseId.includes('acid')) {
        return;
      }
      
      const scavId = `scav_${baseId}`;
      if (!defaultsDb[scavId]) {
        defaultsDb[scavId] = JSON.parse(JSON.stringify(defaultsDb[baseId]));
        unwrappedUnits.names[scavId] = `Scavenger ${unwrappedUnits.names[baseId] || baseId}`;
        unwrappedUnits.descriptions[scavId] = unwrappedUnits.descriptions[baseId] || '';
        
        if (categoriesDb[baseId]) {
          categoriesDb[scavId] = [...categoriesDb[baseId], 'scavenger'];
        } else {
          categoriesDb[scavId] = ['scavenger'];
        }
        generatedScavsCount++;
      }
    });
    console.log(`Generated ${generatedScavsCount} scavenger unit variants!`);

    // Files that use runtime Lua helpers cannot be parsed by this synchronizer.
    // Retain their last known editor data instead of silently dropping them.
    Object.entries(existingDefaults).forEach(([id, defaults]) => {
      if (!defaultsDb[id]) defaultsDb[id] = defaults;
    });
    Object.entries(existingCategories).forEach(([id, categories]) => {
      if (!categoriesDb[id]) categoriesDb[id] = categories;
    });
    Object.entries(existingRosters).forEach(([id, roster]) => {
      if (!rostersDb[id]) rostersDb[id] = roster;
    });

    const dynamicFamilyResult = reconcileDynamicUnitFamilies({
      defaults: defaultsDb,
      categories: categoriesDb,
      names: unwrappedUnits.names,
      descriptions: unwrappedUnits.descriptions,
    });
    if (dynamicFamilyResult.warning) {
      console.warn(`Dynamic UnitDef reconciliation: ${dynamicFamilyResult.warning}`);
    } else {
      console.log(`Reconciled ${dynamicFamilyResult.repaired} generated UnitDefs.`);
    }

    console.log('4. Writing databases...');
    fs.writeFileSync('src/data/units.json', JSON.stringify(unwrappedUnits, null, 2), 'utf8');
    fs.writeFileSync(DATA_PATHS.defaults, JSON.stringify(defaultsDb, null, 2), 'utf8');
    const reconciledCategories = reconcileUnitCategories({
      categories: categoriesDb,
      defaults: defaultsDb,
      rosters: rostersDb,
      names: unwrappedUnits.names || {},
    });

    fs.writeFileSync(DATA_PATHS.categories, JSON.stringify(reconciledCategories, null, 2), 'utf8');
    fs.writeFileSync(DATA_PATHS.rosters, JSON.stringify(rostersDb, null, 2), 'utf8');

    console.log('Synchronization complete!');
    console.log(`  Units in Defaults: ${Object.keys(defaultsDb).length}`);
    console.log(`  Units Categorized: ${Object.keys(categoriesDb).length}`);
    console.log(`  Factory Rosters Mapped: ${Object.keys(rostersDb).length}`);
    return {
      sourceCommit,
      sourceDate: commit?.commit?.committer?.date || null,
    };
  } catch (err) {
    console.error('Fatal Error during synchronization:', err);
    throw err;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
}
