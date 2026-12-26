import {
  buildCuratedSoundPool,
  buildLuaNameHints,
  CHAOS_COLOR_PALETTES,
  CHAOS_DEFAULT_DOMAINS,
  CHAOS_FACTION_FILTERS,
  CHAOS_FIELD_LABELS,
  CHAOS_SPAWN_DOMAINS,
  CHAOS_UNIT_ARCHETYPES,
  CHAOS_VOLATILITY_PRESETS,
  hashSeed,
} from './chaosRandomizer.js';

const asciiSort = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isPos = v => typeof v === 'number' && Number.isFinite(v) && v > 0;
const hasSub = (s, pat) => pat.split('|').some(tok => s.includes(tok));

function deepClone(v) {
  if (Array.isArray(v)) return v.map(deepClone);
  if (!isObj(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) out[k] = deepClone(x);
  return out;
}

function cl(v, m, mn, mx, d) {
  let n = v * m;
  if (mn !== undefined && mn !== null && n < mn) n = mn;
  if (mx !== undefined && mx !== null && n > mx) n = mx;
  if (d !== undefined && d !== null) {
    const f = 10 ** d;
    return Math.floor(n * f + 0.5) / f;
  }
  return Math.floor(n + 0.5);
}

function calcDeltaPct(before, after) {
  const b = Number(before);
  const a = Number(after);
  if (!Number.isFinite(b) || !Number.isFinite(a) || b <= 0 || b === a) return null;
  return Math.round(((a - b) / b) * 100);
}

function hasExistingOverrides(tweaks, unitId) {
  const patch = tweaks?.[unitId];
  return Boolean(patch && Object.keys(patch).length > 0);
}

function fieldCategory(key) {
  const k = String(key || '').toLowerCase();
  if (k.includes('shield') || k.includes('workertime') || k.includes('builddistance') || k.includes('metalmake') || k.includes('energymake')) {
    return 'utility';
  }
  return 'stat';
}

function displayFieldLabel(key, fallback) {
  if (fallback) return fallback;
  const m = String(key || '').match(/^weapon_slot_(\d+)_(.+)$/);
  if (m) return `S${m[1]} ${CHAOS_FIELD_LABELS[m[2]] || m[2]}`;
  if (key === 'customparams.shield_power') return 'Shield power';
  if (key === 'customparams.shield_radius') return 'Shield radius';
  return CHAOS_FIELD_LABELS[key] || key;
}

function formatNum(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return String(v ?? '—');
  return Number.isInteger(v) ? v.toLocaleString() : String(Math.round(v * 100) / 100);
}

function unitDisplayName(unitDefs, id) {
  const u = unitDefs?.[id];
  if (!u) return id;
  return u.customparams?.i18n_en_humanname || u.humanname || u.name || id;
}

export function buildUnitDefsFromCatalog(allUnitsList, defaultsDb, {
  tweaks = {},
  activeFactoryRosters = {},
} = {}) {
  const unitDefs = {};
  (allUnitsList || []).forEach(unit => {
    if (!unit?.id || unit.isClone) return;
    const def = defaultsDb?.[unit.id];
    if (!def) return;
    const u = {
      name: unit.id,
      humanname: unit.name || unit.id,
    };
    const numKeys = [
      'health', 'metalcost', 'energycost', 'buildtime',
      'turnrate', 'sightdistance', 'workertime', 'builddistance',
      'metalmake', 'energymake', 'cruisealt', 'cruisealtitude', 'minwaterdepth',
    ];
    numKeys.forEach(k => {
      if (typeof def[k] === 'number' && Number.isFinite(def[k])) u[k] = def[k];
    });
    if (typeof def.maxvelocity === 'number' && Number.isFinite(def.maxvelocity)) u.speed = def.maxvelocity;
    if (def.canfly) u.canfly = true;
    if (def.canhover) u.canhover = true;
    if (def.commander) u.commander = true;
    if (def.movementclass) u.movementclass = def.movementclass;
    const srcCp = def.customParams || def.customparams;
    const cp = isObj(srcCp) ? deepClone(srcCp) : {};
    const tweakScav = tweaks?.[unit.id]?.['customparams.scavcustomsquad'];
    if (tweakScav !== undefined) cp.scavcustomsquad = tweakScav;
    if (unit.name && unit.name !== unit.id) cp.i18n_en_humanname = unit.name;
    if (Object.keys(cp).length > 0) u.customparams = cp;

    const slots = Array.isArray(def.weaponSlots) ? def.weaponSlots : [];
    if (slots.length > 0) {
      u.weapons = [];
      u.weapondefs = {};
      slots.forEach(slot => {
        const defKey = String(slot.defKey || slot.def || '').toLowerCase();
        if (!defKey) return;
        const mount = { def: defKey.toUpperCase() };
        if (slot.onlytargetcategory) mount.onlytargetcategory = slot.onlytargetcategory;
        if (slot.badtargetcategory) mount.badtargetcategory = slot.badtargetcategory;
        if (slot.fastautoretargeting !== undefined) mount.fastautoretargeting = slot.fastautoretargeting;
        u.weapons.push(mount);

        const wd = { name: slot.name || defKey };
        if (slot.isShield || isPos(slot.shieldpower) || isPos(slot.shieldradius)) {
          wd.shield = {
            ...(isPos(slot.shieldpower) ? { power: slot.shieldpower } : {}),
            ...(isPos(slot.shieldradius) ? { radius: slot.shieldradius } : {}),
            ...(isPos(slot.shieldpowerregen) ? { powerregen: slot.shieldpowerregen } : {}),
            ...(isPos(slot.shieldstartingpower) ? { startingpower: slot.shieldstartingpower } : {}),
          };
        }
        if (isPos(slot.damage)) wd.damage = { default: slot.damage };
        if (isPos(slot.range)) wd.range = slot.range;
        if (isPos(slot.reload)) wd.reloadtime = slot.reload;
        const vel = slot.velocity ?? slot.weaponvelocity;
        if (vel !== undefined && vel !== null && vel !== '' && Number.isFinite(Number(vel))) {
          wd.weaponvelocity = Number(vel);
        }
        const aoe = slot.aoe ?? slot.areaofeffect;
        if (isPos(aoe)) wd.areaofeffect = aoe;
        if (typeof slot.impulsefactor === 'number' && Number.isFinite(slot.impulsefactor)) wd.impulsefactor = slot.impulsefactor;
        if (isPos(slot.mygravity)) wd.mygravity = slot.mygravity;
        if (slot.gravityaffected) wd.gravityaffected = true;
        if (isPos(slot.flighttime)) wd.flighttime = slot.flighttime;
        if (isPos(slot.burst)) wd.burst = slot.burst;
        if (isPos(slot.burstrate)) wd.burstrate = slot.burstrate;
        if (isPos(slot.beamtime)) wd.beamtime = slot.beamtime;
        if (isPos(slot.projectiles)) wd.projectiles = slot.projectiles;
        if (isPos(slot.accuracy)) wd.accuracy = slot.accuracy;
        if (isPos(slot.sprayangle)) wd.sprayangle = slot.sprayangle;
        const wt = slot.weapontype || slot.weaponType;
        if (wt) wd.weapontype = wt;
        ['stockpile', 'interceptor', 'commandfire', 'waterweapon', 'submissile', 'kamikaze', 'paralyzer', 'camera'].forEach(flag => {
          if (slot[flag]) wd[flag] = true;
        });
        if (isPos(slot.coverage)) wd.coverage = slot.coverage;
        if (slot.rgbcolor) wd.rgbcolor = slot.rgbcolor;
        if (slot.rgbcolor2) wd.rgbcolor2 = slot.rgbcolor2;
        if (slot.soundstart) wd.soundstart = slot.soundstart;
        if (slot.soundhit) wd.soundhit = slot.soundhit;
        u.weapondefs[defKey] = wd;
      });
    }

    const roster = activeFactoryRosters?.[unit.id];
    if (Array.isArray(roster) && roster.length > 0) {
      u.buildoptions = roster.slice();
    }
    unitDefs[unit.id] = u;
  });
  return unitDefs;
}

export function simulateChaosLuaOnUnitDefs(unitDefsInput, config = {}, options = {}) {
  const {
    tweaks = {},
    soundOptions = null,
    allUnitsList = null,
    defaultsDb = null,
    omitNameHints = false,
  } = options;

  const beforeDefs = deepClone(unitDefsInput || {});
  const unitDefs = deepClone(unitDefsInput || {});

  const seedStr = String(config.seed || 'editp-chaos').trim() || 'editp-chaos';
  const bs = hashSeed(seedStr);
  let s = bs;
  const rs = k => {
    let h = bs;
    const str = String(k);
    for (let i = 0; i < str.length; i += 1) {
      h = (h * 33 + str.charCodeAt(i)) % 4294967296;
    }
    s = h;
  };
  const rnd = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };

  const factionFilter = CHAOS_FACTION_FILTERS.some(f => f.id === config.factionFilter) ? config.factionFilter : 'all';
  const intensity = CHAOS_VOLATILITY_PRESETS[config.intensity] ? config.intensity : 'balanced';
  const [lo, hi] = CHAOS_VOLATILITY_PRESETS[intensity].range;
  const domains = { ...CHAOS_DEFAULT_DOMAINS, ...(config.domains || {}) };
  const protectEdited = Boolean(config.protectEdited);
  const autoBalanceCost = Boolean(config.autoBalanceCost);
  const emitSpawn = Boolean(config.luaSpawnUnits);
  const runSwap = Boolean(domains.weaponSwap);

  const mul = (v, mn, mx, d) => (isPos(v) ? cl(v, lo + rnd() * (hi - lo), mn, mx, d) : v);
  const scC = (u, c) => {
    [['metalcost', 1], ['energycost', 1], ['buildtime', 10]].forEach(([k, mn]) => {
      if (isPos(u[k])) u[k] = cl(u[k], c, mn);
    });
  };
  const fixP = w => {
    const r = w.range;
    let v = w.weaponvelocity;
    const t = String(w.weapontype || '').toLowerCase();
    if (isPos(r) && isPos(v) && (isPos(w.mygravity) || w.gravityaffected || t.includes('cannon'))) {
      const m = Math.ceil(Math.sqrt(r * (isPos(w.mygravity) ? w.mygravity : 0.133) * 1035));
      if (v < m) {
        w.weaponvelocity = m;
        v = m;
      }
    }
    if (isPos(w.flighttime) && isPos(r) && isPos(v)) {
      const f = Math.ceil((r / v) * 13.5) / 10;
      if (w.flighttime < f) w.flighttime = f;
    }
    const b = isPos(w.burst) ? w.burst : 1;
    const br = isPos(w.burstrate) ? w.burstrate : 0.08;
    if (b > 1 && !isPos(w.burstrate)) w.burstrate = br;
    const rf = Math.max(0.05, b > 1 ? (b - 1) * br + 0.1 : 0, isPos(w.beamtime) ? w.beamtime + 0.05 : 0);
    if (isPos(w.reloadtime) && w.reloadtime < rf) w.reloadtime = Math.ceil(rf * 100) / 100;
  };
  const rollWF = w => {
    const b = cl(isPos(w.burst) ? w.burst : 1, lo + rnd() * (hi - lo), 1, 12);
    w.burst = b;
    w.projectiles = cl(isPos(w.projectiles) ? w.projectiles : 1, lo + rnd() * (hi - lo), 1, Math.max(1, Math.min(8, Math.floor(24 / b))));
    if (isPos(w.accuracy)) w.accuracy = cl(w.accuracy, lo + rnd() * (hi - lo), 0, 3000);
    if (isPos(w.sprayangle)) w.sprayangle = cl(w.sprayangle, lo + rnd() * (hi - lo), 0, 3000);
  };

  const skip = new Set(
    protectEdited
      ? Object.keys(tweaks || {}).filter(id => hasExistingOverrides(tweaks, id))
      : [],
  );
  const pals = domains.colorRave ? CHAOS_COLOR_PALETTES.map(p => [p.primary, p.secondary]) : [];
  const snds = domains.soundShuffle ? buildCuratedSoundPool(soundOptions).slice(0, 24) : [];

  const ids = Object.keys(unitDefs).sort(asciiSort);

  const matchFaction = (id, u) => {
    if (factionFilter === 'all') return true;
    const il = String(id).toLowerCase();
    if (factionFilter === 'scav') {
      if (il.includes('scav')) return true;
      const cp = u.customparams;
      return isObj(cp) && (cp.scavcustomsquad === true || cp.scavcustomsquad === 'true' || cp.scavcustomsquad === 1);
    }
    if (factionFilter === 'rap') return il.includes('raptor') || il.includes('acid');
    return !il.includes('scav') && !il.includes('raptor') && il.startsWith(factionFilter);
  };

  const isUtility = id => hasSub(String(id).toLowerCase(), 'beacon|spawner|droppod|lootbox|safearea|meteor|airdrop');
  const unitGuard = (id, u) => !skip.has(id) && isObj(u) && !isUtility(id) && matchFaction(id, u);
  const nonFactionGuard = (id, u) => !skip.has(id) && isObj(u) && !isUtility(id);

  const isCombat = (k, wd) => {
    if (
      !isObj(wd) || wd.shield || wd.shieldpower || wd.shieldradius || wd.stockpile
      || wd.interceptor || wd.commandfire || wd.waterweapon || wd.submissile
      || wd.kamikaze || wd.paralyzer || wd.camera || isPos(wd.coverage)
      || (typeof wd.range === 'number' && wd.range < 90)
    ) return false;
    if (hasSub(String(k).toLowerCase(), 'shield|repulsor|dummy|fake|death|selfd|explode|bomb|torp|depth|mine|kamikaze|dgun|disintegrator|crawl|bogus|flashbang|kick|noweapon|aimhull|phsound|phtarg|targeting')) {
      return false;
    }
    if (hasSub(String(wd.weapontype || '').toLowerCase(), 'bomb|torpedo|starburst|dgun|shield|melee')) {
      return false;
    }
    return isObj(wd.damage) && isPos(wd.damage.default);
  };

  const shuf = t => {
    for (let i = t.length; i >= 2; i -= 1) {
      const j = Math.floor(rnd() * i);
      const tmp = t[i - 1];
      t[i - 1] = t[j];
      t[j] = tmp;
    }
  };
  const isAir = u => u.canfly === true || isPos(u.cruisealt) || isPos(u.cruisealtitude);
  const uwO = o => {
    const up = String(o || '').toUpperCase();
    return up === 'NOTHOVER' || (up.includes('UNDERWATER') && !up.includes('SURFACE') && !up.includes('NOTSUB'));
  };
  const isSwap = (wk, wd, m) => {
    if (!isCombat(wk, wd)) return false;
    const ot = String((m && m.onlytargetcategory) || '').toUpperCase();
    if (ot === 'VTOL' || uwO(ot)) return false;
    const wt = String(wd.weapontype || '').toLowerCase();
    if (typeof wd.weaponvelocity === 'number' && wd.weaponvelocity <= 0 && !wt.includes('beam') && !wt.includes('lightning')) {
      return false;
    }
    return true;
  };
  const mw = (u, wk, fn) => {
    if (!Array.isArray(u.weapons)) return undefined;
    const wl = wk.toLowerCase();
    for (const w of u.weapons) {
      if (isObj(w) && typeof w.def === 'string' && w.def.toLowerCase() === wl) {
        const r = fn(w);
        if (r !== undefined) return r;
      }
    }
    return undefined;
  };
  const fm = (u, wk) => mw(u, wk, w => ({
    onlytargetcategory: w.onlytargetcategory,
    badtargetcategory: w.badtargetcategory,
    fastautoretargeting: w.fastautoretargeting,
  }));
  const cm = (u, wk, m) => mw(u, wk, w => {
    w.onlytargetcategory = (m && m.onlytargetcategory) || 'SURFACE';
    w.badtargetcategory = m && m.badtargetcategory ? m.badtargetcategory : undefined;
    if (m && m.fastautoretargeting !== undefined) w.fastautoretargeting = m.fastautoretargeting;
    return undefined;
  });
  const prepW = (u, wd) => {
    if (!isAir(u)) wd.turret = true;
    delete wd.commandfire;
    delete wd.stockpile;
    delete wd.waterweapon;
    delete wd.submissile;
    delete wd.energypershot;
    delete wd.metalpershot;
  };
  const wkSort = wd => Object.keys(wd).sort(asciiSort);
  const fillP = (p, u, id, sw) => {
    if (!isObj(u.weapondefs)) return;
    for (const wk of wkSort(u.weapondefs)) {
      const wd = u.weapondefs[wk];
      const kl = (isObj(wd) && typeof wd.name === 'string' && wd.name !== '' ? wd.name : wk).toLowerCase();
      if (!(sw && sw.has(kl))) {
        const m = fm(u, wk);
        if ((!Array.isArray(u.weapons) || m) && isSwap(wk, wd, m)) {
          if (sw) sw.add(kl);
          p.push({ id, wk, wd, m });
        }
      }
    }
  };

  const weaponSwapsByUnit = new Map();
  const recordSwap = (unitId, slotKey, fromUnitId, toName) => {
    if (!weaponSwapsByUnit.has(unitId)) weaponSwapsByUnit.set(unitId, []);
    weaponSwapsByUnit.get(unitId).push({
      slotKey,
      toName,
      fromUnitId,
      fromUnitName: unitDisplayName(beforeDefs, fromUnitId),
    });
  };

  if (runSwap) {
    const pool = [];
    const psw = new Set();
    let pwi = 0;
    for (const id of ids) {
      const u = unitDefs[id];
      if (unitGuard(id, u)) fillP(pool, u, id, psw);
    }
    shuf(pool);
    const nxP = sid => {
      if (pool.length < 2) return null;
      for (let i = 0; i < pool.length; i += 1) {
        pwi = (pwi % pool.length) + 1;
        const cand = pool[pwi - 1];
        if (cand.id !== sid) return cand;
      }
      return null;
    };
    for (const id of ids) {
      const u = unitDefs[id];
      if (pool.length > 1 && unitGuard(id, u) && isObj(u.weapondefs)) {
        for (const wk of wkSort(u.weapondefs)) {
          if ((!Array.isArray(u.weapons) || fm(u, wk)) && isCombat(wk, u.weapondefs[wk])) {
            const pk = nxP(id);
            if (pk) {
              const nw = deepClone(pk.wd);
              prepW(u, nw);
              u.weapondefs[wk] = nw;
              cm(u, wk, pk.m);
              recordSwap(id, wk, pk.id, nw.name || pk.wk);
            }
          }
        }
      }
    }
  }

  const autoScaleActiveLua = autoBalanceCost && (domains.durability || domains.weapons);
  for (const id of ids) {
    const u = unitDefs[id];
    if (!unitGuard(id, u)) continue;
    rs(id);
    let hpR = 1;
    let dpsSum = 0;
    let dpsN = 0;

    if (domains.durability && isPos(u.health)) {
      const oH = u.health;
      u.health = mul(u.health, 1);
      if (autoScaleActiveLua) hpR = u.health / oH;
    }
    if (domains.economy && !autoScaleActiveLua) {
      u.metalcost = mul(u.metalcost, 1);
      u.energycost = mul(u.energycost, 1);
      u.buildtime = mul(u.buildtime, 10);
    }
    if (domains.mobility) {
      if (isPos(u.speed)) u.speed = mul(u.speed, 1, null, 1);
      else if (isPos(u.maxvelocity)) u.maxvelocity = mul(u.maxvelocity, 1, null, 1);
      u.turnrate = mul(u.turnrate, 10);
      u.sightdistance = mul(u.sightdistance, 100);
    }
    if (domains.buildEco) {
      if (isPos(u.workertime)) u.workertime = mul(u.workertime, 10);
      if (isPos(u.builddistance)) u.builddistance = mul(u.builddistance, 60);
      if (isPos(u.metalmake)) u.metalmake = mul(u.metalmake, 0.1, null, 2);
      if (isPos(u.energymake)) u.energymake = mul(u.energymake, 1);
    }

    const inspectDefs = domains.weapons || domains.wildFirepower || domains.shields || domains.colorRave || domains.soundShuffle;
    if (inspectDefs && isObj(u.weapondefs)) {
      let mR = 0;
      for (const wk of wkSort(u.weapondefs)) {
        const wd = u.weapondefs[wk];
        if (domains.shields && isObj(wd) && (isObj(wd.shield) || isPos(wd.shieldpower) || isPos(wd.shieldradius))) {
          const sh = isObj(wd.shield) ? wd.shield : wd;
          const cp = isObj(u.customparams) ? u.customparams : {};
          u.customparams = cp;
          const pk = isObj(wd.shield) ? 'power' : 'shieldpower';
          const rk = isObj(wd.shield) ? 'radius' : 'shieldradius';
          const gk = isObj(wd.shield) ? (sh.powerregen ? 'powerregen' : 'powerRegen') : 'shieldpowerregen';
          const sk = isObj(wd.shield) ? (sh.startingpower ? 'startingpower' : 'startingPower') : 'shieldstartingpower';
          if (isPos(sh[pk])) { sh[pk] = mul(sh[pk], 50); cp.shield_power = sh[pk]; }
          if (isPos(sh[rk])) { sh[rk] = mul(sh[rk], 60, 1500); cp.shield_radius = sh[rk]; }
          if (isPos(sh[gk])) sh[gk] = mul(sh[gk], 1);
          if (isPos(sh[sk])) {
            const cap = sh[pk] !== undefined && sh[pk] !== null && sh[pk] !== false ? sh[pk] : 1e9;
            sh[sk] = Math.min(cap, mul(sh[sk], 0));
          }
        }
        if (isCombat(wk, wd)) {
          if (domains.weapons) {
            const d = wd.damage.default;
            const dr = lo + rnd() * (hi - lo);
            for (const [dk, dv] of Object.entries(wd.damage)) {
              if (isPos(dv)) wd.damage[dk] = cl(dv, dr, 1);
            }
            const dR = autoScaleActiveLua ? wd.damage.default / d : 1;
            wd.range = mul(wd.range, 40);
            let rR = 1;
            if (isPos(wd.reloadtime)) {
              const oR = wd.reloadtime;
              wd.reloadtime = mul(wd.reloadtime, 0.05, 30, 2);
              if (autoScaleActiveLua) rR = wd.reloadtime / oR;
            }
            wd.weaponvelocity = mul(wd.weaponvelocity, 60);
            wd.areaofeffect = mul(wd.areaofeffect, 8, 512);
            wd.impulsefactor = mul(wd.impulsefactor, 0, 4, 2);
            if (autoScaleActiveLua) {
              dpsSum += dR / Math.max(0.1, rR);
              dpsN += 1;
            }
          }
          if (domains.wildFirepower) rollWF(wd);
          if (domains.weapons || domains.wildFirepower) {
            fixP(wd);
            if (isPos(wd.range) && wd.range > mR) mR = wd.range;
          }
          if (domains.colorRave && pals.length > 0) {
            const p = pals[Math.floor(rnd() * pals.length)];
            wd.rgbcolor = p[0];
            wd.rgbcolor2 = p[1];
          }
          if (domains.soundShuffle && snds.length > 0) {
            wd.soundstart = snds[Math.floor(rnd() * snds.length)];
            wd.soundhit = snds[Math.floor(rnd() * snds.length)];
          }
        }
      }
      if ((domains.weapons || domains.wildFirepower) && mR > 0 && isPos(u.sightdistance) && u.sightdistance < mR * 0.9) {
        u.sightdistance = Math.floor(mR * 0.9 + 0.5);
      }
    }

    if (autoScaleActiveLua) {
      const cs = Math.min(4, Math.max(0.25, Math.sqrt(Math.max(0.05, hpR * (dpsN > 0 ? dpsSum / dpsN : 1)))));
      if (Math.abs(cs - 1) >= 0.03) scC(u, cs);
    }
  }

  const spawnedUnits = [];
  if (emitSpawn) {
    const luaSpawnCount = Math.min(100, Math.max(1, Math.round(Number(config.spawnCount) || 3)));
    const spawnTarget = ['scav', 'factory', 'both', 'none'].includes(config.spawnTarget) ? config.spawnTarget : 'scav';
    const spawnDomain = CHAOS_SPAWN_DOMAINS.some(d => d.id === config.spawnDomain) ? config.spawnDomain : 'auto';
    const spawnWeaponSwap = config.spawnWeaponSwap !== false;
    const spawnMultiWeaponOnly = Boolean(config.spawnMultiWeaponOnly);
    const includeTurretWeapons = config.includeTurretWeapons !== false;
    const includeTurretHulls = Boolean(config.includeTurretHulls) && spawnTarget !== 'scav';
    const minCw = spawnMultiWeaponOnly ? 2 : 1;
    const allowSeaInPool = spawnDomain === 'sea' || (spawnDomain === 'all' && spawnTarget !== 'scav');
    const nameHints = omitNameHints
      ? { entries: [], prefIds: [] }
      : buildLuaNameHints(allUnitsList, defaultsDb, {
          seedStr,
          factionFilter,
          spawnDomain,
          spawnTarget,
          spawnMultiWeaponOnly,
          includeTurretHulls,
          luaSpawnCount,
          protectEdited,
          tweaks,
        });
    const nms = Object.fromEntries(nameHints.entries);
    const pref = nameHints.prefIds;
    const exPat = factionFilter === 'scav'
      ? 'boss|queen|raptor|comlvl|decom|comnew|comcon|comt2|trans|atlas|dfly|valk|tship|carry|mlv'
      : 'boss|queen|comlvl|decom|comnew|comcon|comt2|trans|atlas|dfly|valk|tship|carry|mlv';
    const isEx = (id, u) => {
      const l = String(id).toLowerCase();
      return (isObj(u) && u.commander === true) || /^[acl][roe][mg]com$/.test(l) || hasSub(l, exPat);
    };
    const isMob = u => isPos(u.speed) || isPos(u.maxvelocity);
    const isSea = u => {
      if (isAir(u) || u.canhover === true) return false;
      const mc = String(u.movementclass || '').toUpperCase();
      if (hasSub(mc, 'HOVER|AMPH|ABOT|ATANK')) return false;
      return isPos(u.minwaterdepth) || hasSub(mc, 'BOAT|SHIP');
    };
    const cntC = u => {
      if (!isObj(u) || !isObj(u.weapondefs) || !Array.isArray(u.weapons) || u.weapons.length === 0) return 0;
      let n = 0;
      const seen = new Set();
      const sea = isSea(u);
      for (const w of u.weapons) {
        if (isObj(w) && typeof w.def === 'string') {
          const dl = w.def.toLowerCase();
          if (!seen.has(dl) && (sea || !uwO(w.onlytargetcategory))) {
            let wd = u.weapondefs[dl];
            if (!wd) {
              for (const [k, v] of Object.entries(u.weapondefs)) {
                if (k.toLowerCase() === dl) { wd = v; break; }
              }
            }
            if (isCombat(dl, wd)) { seen.add(dl); n += 1; }
          }
        }
      }
      return n;
    };
    const domOf = u => (isAir(u) ? 'a' : (isSea(u) ? 'n' : 'g'));
    const mixD = b => {
      if (spawnDomain === 'ground') { shuf(b.g); shuf(b.a); return b.g.length > 0 ? b.g : b.a; }
      if (spawnDomain === 'air') { shuf(b.a); shuf(b.g); return b.a.length > 0 ? b.a : b.g; }
      if (spawnDomain === 'sea') { shuf(b.n); shuf(b.g); return b.n.length > 0 ? b.n : b.g; }
      const { g, a, n } = b;
      shuf(g); shuf(a); shuf(n);
      const o = [];
      let gi = 0; let ai = 0; let ni = 0; let st = 0;
      while (gi < g.length || ai < a.length || (allowSeaInPool && ni < n.length)) {
        const m = st % 4;
        if (allowSeaInPool && m === 3 && ni < n.length) { o.push(n[ni]); ni += 1; }
        else if (m === 2 && ai < a.length) { o.push(a[ai]); ai += 1; }
        else if (gi < g.length) { o.push(g[gi]); gi += 1; }
        else if (ai < a.length) { o.push(a[ai]); ai += 1; }
        else if (allowSeaInPool && ni < n.length) { o.push(n[ni]); ni += 1; }
        st += 1;
      }
      return o;
    };

    rs('_sp');
    const arch = CHAOS_UNIT_ARCHETYPES.map(a => [
      a.label, a.hp, a.dmg, a.speed, a.range, a.reload, a.aoe, a.vel, a.cost, a.behavior, a.rarity, Boolean(a.stealth),
    ]);
    shuf(arch);
    const mkB = () => ({ g: [], a: [], n: [] });
    const D = [mkB(), mkB(), mkB(), mkB()];
    const addD = (u, id, cw, fb) => {
      const d = domOf(u);
      if (!includeTurretHulls && d === 'g' && !isMob(u)) return;
      const b = fb ? 2 : 0;
      D[b + 1][d].push(id);
      if (cw >= minCw) D[b][d].push(id);
    };

    let sPool = [];
    if (factionFilter === 'scav') {
      for (const id of ids) {
        const u = unitDefs[id];
        if (nonFactionGuard(id, u) && !isEx(id, u) && isPos(u.health)) {
          const cw = cntC(u);
          if (cw >= 1) addD(u, id, cw, !matchFaction(id, u));
        }
      }
      sPool = mixD(D[0]);
      if (sPool.length < luaSpawnCount) {
        const seen = new Set(sPool);
        for (let i = 1; i < 4; i += 1) {
          for (const v of mixD(D[i])) {
            if (!seen.has(v)) { sPool.push(v); seen.add(v); }
          }
        }
      }
    } else {
      for (const id of ids) {
        const u = unitDefs[id];
        if (unitGuard(id, u) && !isEx(id, u) && isPos(u.health)) {
          const cw = cntC(u);
          if (cw >= 1) addD(u, id, cw, false);
        }
      }
      sPool = mixD(D[0]);
      if (sPool.length === 0) sPool = mixD(D[1]);
    }

    if (nameHints.entries.length > 0) {
      const inS = new Set(sPool);
      const pS = new Set();
      const np = [];
      for (const v of pref) {
        if (inS.has(v) && !pS.has(v)) { np.push(v); pS.add(v); }
      }
      for (const v of sPool) {
        if (!pS.has(v)) np.push(v);
      }
      sPool = np;
    }

    const sp = [];
    let wi = 0;
    if (spawnWeaponSwap) {
      const sw = new Set();
      for (const id of ids) {
        const u = unitDefs[id];
        const passGuard = factionFilter === 'scav' ? nonFactionGuard(id, u) : unitGuard(id, u);
        const passTurret = includeTurretWeapons || isAir(u) || isSea(u) || isMob(u);
        if (passGuard && !isEx(id, u) && passTurret) fillP(sp, u, id, sw);
      }
      shuf(sp);
    }
    const nxtW = sid => {
      if (sp.length < 2) return sp[0];
      for (let i = 0; i < sp.length; i += 1) {
        wi = (wi % sp.length) + 1;
        const cand = sp[wi - 1];
        if (cand.id !== sid) return cand;
      }
      return sp[0];
    };

    for (let i = 1; i <= luaSpawnCount; i += 1) {
      if (sPool.length === 0) break;
      const bid = sPool[(i - 1) % sPool.length];
      const st = bid.replace(/^scav_/, '').replace(/_scav$/, '');
      const a = arch[(i - 1) % arch.length];
      let nid = `chaos_${bid.slice(0, 14)}_${i}`;
      while (unitDefs[nid]) nid += 'x';
      rs(nid);

      const u = deepClone(unitDefs[bid]);
      delete u.maxthisunit;
      u.canattack = true;
      const cp = isObj(u.customparams) ? u.customparams : {};
      u.customparams = cp;
      delete cp.raptorbuildmeta;
      const ok = v => typeof v === 'string' && v !== '' && v.toLowerCase() !== bid.toLowerCase() && v.toLowerCase() !== st.toLowerCase();
      const hn = (ok(cp.i18n_en_humanname) && cp.i18n_en_humanname)
        || (ok(nms[bid]) && nms[bid])
        || (ok(nms[st]) && nms[st])
        || (ok(u.humanname) && u.humanname)
        || (ok(u.name) && u.name)
        || (ok(u.description) && u.description)
        || (st.slice(0, 1).toUpperCase() + st.slice(1));
      const nm = `${a[0]} ${hn}`;
      u.humanname = nm;
      cp.i18n_en_humanname = nm;
      cp.i18n_en_tooltip = `${a[0]} chaos variant of ${hn}`;

      const oh = isPos(u.health) ? u.health : 100;
      u.health = cl(oh, a[1] * (domains.durability ? (lo + rnd() * (hi - lo)) : 1), 1);
      const hpR = u.health / oh;
      const speedBefore = isPos(u.speed) ? u.speed : (isPos(u.maxvelocity) ? u.maxvelocity : null);
      if (isPos(u.speed)) u.speed = cl(u.speed, a[3], 1, null, 1);
      else if (isPos(u.maxvelocity)) u.maxvelocity = cl(u.maxvelocity, a[3], 1, null, 1);
      const speedAfter = isPos(u.speed) ? u.speed : (isPos(u.maxvelocity) ? u.maxvelocity : speedBefore);
      if (a[11]) u.stealth = true;

      let dSum = 0;
      let dN = 0;
      let mR = 0;
      const weapons = [];
      let slotIdx = 0;
      if (isObj(u.weapondefs)) {
        for (const wk of wkSort(u.weapondefs)) {
          let wd = u.weapondefs[wk];
          if ((!Array.isArray(u.weapons) || fm(u, wk)) && isCombat(wk, wd)) {
            slotIdx += 1;
            const origDmg = isObj(wd.damage) && isPos(wd.damage.default) ? wd.damage.default : null;
            let swappedFromUnit = null;
            let swappedFromKey = null;
            if (spawnWeaponSwap && sp.length > 1) {
              const pk = nxtW(bid);
              if (pk) {
                wd = deepClone(pk.wd);
                prepW(u, wd);
                u.weapondefs[wk] = wd;
                cm(u, wk, pk.m);
                swappedFromUnit = pk.id;
                swappedFromKey = wd.name || pk.wk;
              }
            }
            const dm = a[2] * (lo + rnd() * (hi - lo));
            const rm = a[5] * (lo + rnd() * (hi - lo));
            if (isObj(wd.damage)) {
              for (const [dk, dv] of Object.entries(wd.damage)) {
                if (isPos(dv)) wd.damage[dk] = cl(dv, dm, 1);
              }
            }
            [['range', a[4], 40], ['reloadtime', rm, 0.05, 30, 2], ['areaofeffect', a[6], 8, 512], ['weaponvelocity', a[7], 60]].forEach(([k, m, mn, mx, dec]) => {
              if (isPos(wd[k])) wd[k] = cl(wd[k], m, mn, mx, dec);
            });
            if (domains.wildFirepower) rollWF(wd);
            fixP(wd);
            if (isPos(wd.range) && wd.range > mR) mR = wd.range;
            if (domains.colorRave && pals.length > 0) {
              const p = pals[Math.floor(rnd() * pals.length)];
              wd.rgbcolor = p[0];
              wd.rgbcolor2 = p[1];
            }
            if (domains.soundShuffle && snds.length > 0) {
              wd.soundstart = snds[Math.floor(rnd() * snds.length)];
              wd.soundhit = snds[Math.floor(rnd() * snds.length)];
            }
            dSum += dm / Math.max(0.25, rm);
            dN += 1;
            weapons.push({
              slot: slotIdx,
              defKey: wk,
              name: wd.name || wk,
              swappedFromUnit,
              swappedFromKey,
              damageBefore: origDmg,
              damageAfter: isObj(wd.damage) && isPos(wd.damage.default) ? wd.damage.default : null,
              rangeAfter: isPos(wd.range) ? wd.range : null,
              reloadAfter: isPos(wd.reloadtime) ? wd.reloadtime : null,
              burst: isPos(wd.burst) ? wd.burst : 1,
              projectiles: isPos(wd.projectiles) ? wd.projectiles : 1,
            });
          }
        }
      }
      if (mR > 0 && isPos(u.sightdistance) && u.sightdistance < mR * 0.9) {
        u.sightdistance = Math.floor(mR * 0.9 + 0.5);
      }
      const metalBefore = isPos(u.metalcost) ? u.metalcost : null;
      scC(u, autoBalanceCost ? Math.min(4, Math.max(0.25, Math.sqrt(Math.max(0.05, hpR * (dN > 0 ? dSum / dN : 1))))) : a[8]);
      const metalAfter = isPos(u.metalcost) ? u.metalcost : metalBefore;

      let inScavWaves = false;
      let angerBand = '';
      if ((spawnTarget === 'scav' || spawnTarget === 'both') && (spawnDomain === 'sea' || (!isSea(u) && (domOf(u) !== 'g' || isMob(u))))) {
        const mc = Number(u.metalcost) || 0;
        const cpTl = Number(cp.techlevel);
        const tl = Number.isFinite(cpTl) && cpTl > 0 ? cpTl : (mc >= 25000 ? 1 : (mc >= 3000 ? 2 : (mc >= 450 ? 3 : 4)));
        const tierIdx = Math.min(4, Math.max(1, tl <= 4 ? (Number.isFinite(cpTl) && cpTl > 0 ? 5 - tl : tl) : 1));
        const tv = [[75, 100, 1], [55, 95, 3], [30, 75, 5], [5, 45, 8]][tierIdx - 1];
        cp.scavcustomsquad = true;
        cp.scavsquadrarity = a[10];
        cp.scavsquadweight = 100;
        cp.scavsquadbehavior = a[9];
        cp.scavsquadbehaviorchance = 1;
        cp.scavsquadbehaviordistance = 1000;
        cp.scavsquadminanger = tv[0];
        cp.scavsquadmaxanger = tv[1];
        cp.scavsquadunitsamount = tv[2];
        inScavWaves = true;
        angerBand = `${tv[0]}–${tv[1]}`;
      }

      const builderIds = [];
      if (spawnTarget === 'factory' || spawnTarget === 'both') {
        for (const fb of ids) {
          const bo = unitDefs[fb]?.buildoptions;
          if (Array.isArray(bo) && bo.some(bv => bv === bid || bv === st)) {
            bo.push(nid);
            builderIds.push(fb);
          }
        }
      }

      unitDefs[nid] = u;
      spawnedUnits.push({
        newId: nid,
        baseId: bid,
        baseName: hn,
        name: nm,
        archetype: a[0],
        domain: domOf(u) === 'a' ? 'Air' : domOf(u) === 'n' ? 'Sea' : 'Ground',
        healthBefore: oh,
        healthAfter: u.health,
        speedBefore,
        speedAfter,
        metalBefore,
        metalAfter,
        weapons,
        inScavWaves,
        angerBand,
        rarity: a[10],
        behavior: a[9],
        builderIds,
      });
    }
  }

  const mutatedUnits = [];
  let totalFieldChanges = 0;
  let weaponSwapCount = 0;
  let buffedCount = 0;
  let nerfedCount = 0;

  const pushDiff = (changes, key, label, beforeVal, afterVal) => {
    if (beforeVal === afterVal || afterVal === undefined) return;
    if (typeof beforeVal === 'number' && typeof afterVal === 'number' && Math.abs(beforeVal - afterVal) < 1e-9) return;
    changes.push({
      key,
      label,
      category: fieldCategory(key),
      before: formatNum(beforeVal),
      after: formatNum(afterVal),
      deltaPct: calcDeltaPct(beforeVal, afterVal),
    });
  };

  for (const id of ids) {
    const b = beforeDefs[id];
    const a = unitDefs[id];
    if (!b || !a) continue;
    const changes = [];
    const swaps = weaponSwapsByUnit.get(id) || [];
    const swappedKeys = new Set(swaps.map(sw => sw.slotKey));

    [
      ['health', 'Health'],
      ['metalcost', 'Metal cost'],
      ['energycost', 'Energy cost'],
      ['buildtime', 'Build time'],
      ['speed', 'Max speed'],
      ['maxvelocity', 'Max speed'],
      ['turnrate', 'Turn rate'],
      ['sightdistance', 'Sight range'],
      ['workertime', 'Buildpower'],
      ['builddistance', 'Build range'],
      ['metalmake', 'Metal make'],
      ['energymake', 'Energy make'],
    ].forEach(([k, label]) => {
      if (b[k] !== undefined || a[k] !== undefined) pushDiff(changes, k, label, b[k], a[k]);
    });

    if (isObj(b.weapondefs) && isObj(a.weapondefs)) {
      let slotN = 0;
      for (const wk of wkSort(b.weapondefs)) {
        const bw = b.weapondefs[wk];
        const aw = a.weapondefs[wk];
        if (!isObj(bw) || !isObj(aw)) continue;
        slotN += 1;
        const tag = `S${slotN}`;
        const bSh = isObj(bw.shield) ? bw.shield : bw;
        const aSh = isObj(aw.shield) ? aw.shield : aw;
        if (isObj(bw.shield) || isPos(bw.shieldpower) || isPos(bw.shieldradius)) {
          const pk = isObj(bw.shield) ? 'power' : 'shieldpower';
          const rk = isObj(bw.shield) ? 'radius' : 'shieldradius';
          const gk = isObj(bw.shield) ? (bSh.powerregen ? 'powerregen' : 'powerRegen') : 'shieldpowerregen';
          const sk = isObj(bw.shield) ? (bSh.startingpower ? 'startingpower' : 'startingPower') : 'shieldstartingpower';
          pushDiff(changes, `${wk}.shieldpower`, `${tag} Shield power`, bSh[pk], aSh[pk]);
          pushDiff(changes, `${wk}.shieldradius`, `${tag} Shield radius`, bSh[rk], aSh[rk]);
          pushDiff(changes, `${wk}.shieldregen`, `${tag} Shield regen`, bSh[gk], aSh[gk]);
          pushDiff(changes, `${wk}.shieldstart`, `${tag} Shield start`, bSh[sk], aSh[sk]);
          continue;
        }
        if (swappedKeys.has(wk)) continue;
        pushDiff(changes, `${wk}.damage`, `${tag} Damage`, bw.damage?.default, aw.damage?.default);
        pushDiff(changes, `${wk}.range`, `${tag} Range`, bw.range, aw.range);
        pushDiff(changes, `${wk}.reload`, `${tag} Reload`, bw.reloadtime, aw.reloadtime);
        pushDiff(changes, `${wk}.velocity`, `${tag} Velocity`, bw.weaponvelocity, aw.weaponvelocity);
        pushDiff(changes, `${wk}.flighttime`, `${tag} Flight time`, bw.flighttime, aw.flighttime);
        pushDiff(changes, `${wk}.aoe`, `${tag} Splash AoE`, bw.areaofeffect, aw.areaofeffect);
        pushDiff(changes, `${wk}.impulse`, `${tag} Impulse`, bw.impulsefactor, aw.impulsefactor);
        pushDiff(changes, `${wk}.burst`, `${tag} Burst`, bw.burst, aw.burst);
        pushDiff(changes, `${wk}.projectiles`, `${tag} Projectiles`, bw.projectiles, aw.projectiles);
        pushDiff(changes, `${wk}.accuracy`, `${tag} Accuracy`, bw.accuracy, aw.accuracy);
        pushDiff(changes, `${wk}.sprayangle`, `${tag} Spray angle`, bw.sprayangle, aw.sprayangle);
        pushDiff(changes, `${wk}.rgbcolor`, `${tag} Color`, bw.rgbcolor, aw.rgbcolor);
        pushDiff(changes, `${wk}.soundstart`, `${tag} Fire sound`, bw.soundstart, aw.soundstart);
      }
    }

    if (changes.length === 0 && swaps.length === 0) continue;
    const deltas = changes.map(c => c.deltaPct).filter(d => typeof d === 'number');
    const maxDeltaPct = deltas.length > 0 ? Math.max(...deltas) : null;
    const minDeltaPct = deltas.length > 0 ? Math.min(...deltas) : null;
    const hasBuff = deltas.some(d => d > 0);
    const hasNerf = deltas.some(d => d < 0);
    const hasShieldOrEco = changes.some(c => c.category === 'utility');
    totalFieldChanges += changes.length;
    weaponSwapCount += swaps.length;
    if (hasBuff) buffedCount += 1;
    if (hasNerf) nerfedCount += 1;
    mutatedUnits.push({
      unitId: id,
      unitName: unitDisplayName(beforeDefs, id),
      changes,
      weaponSwaps: swaps,
      maxDeltaPct,
      minDeltaPct,
      hasBuff,
      hasNerf,
      hasShieldOrEco,
    });
  }

  return {
    unitDefsAfter: unitDefs,
    mutatedUnits,
    spawnedUnits,
    summary: {
      mutatedUnitCount: mutatedUnits.length,
      totalFieldChanges,
      weaponSwapCount,
      spawnedUnitCount: spawnedUnits.length,
      buffedCount,
      nerfedCount,
    },
  };
}

export function simulateChaosLuaFromCatalog(allUnitsList, defaultsDb, config = {}, options = {}) {
  const {
    tweaks = {},
    activeFactoryRosters = {},
    soundOptions = null,
    luaPreview = '',
    omitNameHints,
  } = options;
  const unitDefs = buildUnitDefsFromCatalog(allUnitsList, defaultsDb, { tweaks, activeFactoryRosters });
  const inferredOmit = omitNameHints !== undefined
    ? Boolean(omitNameHints)
    : Boolean(config.luaSpawnUnits && typeof luaPreview === 'string' && luaPreview.length > 0 && !luaPreview.includes('local nms={'));
  return simulateChaosLuaOnUnitDefs(unitDefs, config, {
    tweaks,
    soundOptions,
    allUnitsList,
    defaultsDb,
    omitNameHints: inferredOmit,
  });
}

export function buildInspectorReport({
  mode,
  config,
  preview,
  spawnPreview,
  luaPreview,
  allUnitsList = [],
  defaultsDb = {},
  tweaks = {},
  activeFactoryRosters = {},
  soundOptions = null,
}) {
  if (mode === 'lua-loop') {
    const sim = simulateChaosLuaFromCatalog(allUnitsList, defaultsDb, config, {
      tweaks,
      activeFactoryRosters,
      soundOptions,
      luaPreview,
    });
    return {
      mutatedUnits: sim.mutatedUnits,
      spawnedUnits: sim.spawnedUnits,
      summary: sim.summary,
      isSimulated: true,
    };
  }

  if (mode === 'spawn-units') {
    const spawnedUnits = (spawnPreview?.previewUnits || []).map(unit => ({
      newId: unit.newId,
      baseId: unit.baseId,
      baseName: unit.baseName,
      name: unit.name,
      archetype: unit.archetype,
      domain: unit.domain || 'Ground',
      healthBefore: unit.healthBefore,
      healthAfter: unit.healthAfter,
      speedBefore: unit.speedBefore ?? null,
      speedAfter: unit.speedAfter ?? null,
      metalBefore: unit.metalBefore ?? null,
      metalAfter: unit.metalAfter ?? null,
      weapons: Array.isArray(unit.weapons) ? unit.weapons : [],
      inScavWaves: Boolean(unit.inScavWaves),
      angerBand: unit.angerBand || '',
      rarity: unit.rarity || 'basic',
      behavior: unit.behavior || 'berserk',
      builderIds: Array.isArray(unit.builderIds) ? unit.builderIds : [],
    }));
    const swapCount = spawnedUnits.reduce(
      (sum, u) => sum + u.weapons.filter(w => w.swappedFromUnit).length,
      0,
    );
    return {
      mutatedUnits: [],
      spawnedUnits,
      summary: {
        mutatedUnitCount: 0,
        totalFieldChanges: 0,
        weaponSwapCount: swapCount,
        spawnedUnitCount: spawnedUnits.length,
        buffedCount: 0,
        nerfedCount: 0,
      },
      isSimulated: false,
    };
  }

  const rows = preview?.allChanges || preview?.previewRows || [];
  const byUnit = new Map();
  rows.forEach(row => {
    if (!byUnit.has(row.unitId)) {
      byUnit.set(row.unitId, {
        unitId: row.unitId,
        unitName: row.unitName || row.unitId,
        changes: [],
        weaponSwaps: [],
      });
    }
    const entry = byUnit.get(row.unitId);
    entry.changes.push({
      key: row.key,
      label: displayFieldLabel(row.key, row.fieldLabel),
      category: fieldCategory(row.key),
      before: String(row.before),
      after: String(row.after),
      deltaPct: calcDeltaPct(row.before, row.after),
    });
  });

  const mutatedUnits = [];
  let buffedCount = 0;
  let nerfedCount = 0;
  byUnit.forEach(entry => {
    const deltas = entry.changes.map(c => c.deltaPct).filter(d => typeof d === 'number');
    const maxDeltaPct = deltas.length > 0 ? Math.max(...deltas) : null;
    const minDeltaPct = deltas.length > 0 ? Math.min(...deltas) : null;
    const hasBuff = deltas.some(d => d > 0);
    const hasNerf = deltas.some(d => d < 0);
    const hasShieldOrEco = entry.changes.some(c => c.category === 'utility');
    if (hasBuff) buffedCount += 1;
    if (hasNerf) nerfedCount += 1;
    mutatedUnits.push({
      ...entry,
      maxDeltaPct,
      minDeltaPct,
      hasBuff,
      hasNerf,
      hasShieldOrEco,
    });
  });

  return {
    mutatedUnits,
    spawnedUnits: [],
    summary: {
      mutatedUnitCount: mutatedUnits.length,
      totalFieldChanges: rows.length,
      weaponSwapCount: 0,
      spawnedUnitCount: 0,
      buffedCount,
      nerfedCount,
    },
    isSimulated: false,
  };
}

export function formatChaosPatchNotes(report, config = {}, mode = 'tweaks') {
  const seed = String(config.seed || 'editp-chaos').trim() || 'editp-chaos';
  const factionLabel = CHAOS_FACTION_FILTERS.find(f => f.id === (config.factionFilter || 'all'))?.label || 'All units';
  const modeLabel = mode === 'lua-loop' ? 'Whole-game Lua' : mode === 'spawn-units' ? 'Spawn units' : 'Editable tweaks';
  const intensity = CHAOS_VOLATILITY_PRESETS[config.intensity]?.label || 'Balanced';
  const activeDomains = Object.entries({ ...CHAOS_DEFAULT_DOMAINS, ...(config.domains || {}) })
    .filter(([, on]) => on)
    .map(([k]) => k);

  const lines = [
    `BAR Mutation Lab Patch Notes — Seed: ${seed}`,
    `Mode: ${modeLabel} | Faction: ${factionLabel} | Volatility: ${intensity}`,
    `Modules: ${activeDomains.length > 0 ? activeDomains.join(', ') : 'none'}`,
  ];

  const { summary, spawnedUnits = [], mutatedUnits = [] } = report || {};
  if (summary) {
    lines.push(
      `Totals: ${summary.mutatedUnitCount} mutated (${summary.totalFieldChanges} fields), ${summary.weaponSwapCount} weapon swaps, ${summary.spawnedUnitCount} spawned`,
    );
  }

  if (spawnedUnits.length > 0) {
    lines.push('', 'Spawned Units:');
    spawnedUnits.slice(0, 20).forEach(u => {
      const swapTxt = u.weapons
        .filter(w => w.swappedFromUnit)
        .map(w => `S${w.slot}:${w.swappedFromKey || w.defKey}`)
        .join(', ');
      const tags = [u.domain, `HP ${formatNum(u.healthBefore)}->${formatNum(u.healthAfter)}`];
      if (u.inScavWaves && u.angerBand) tags.push(`Scav ${u.angerBand}`);
      if (swapTxt) tags.push(`Swaps ${swapTxt}`);
      lines.push(`- ${u.name} (${u.archetype}) — ${tags.join(' · ')}`);
    });
    if (spawnedUnits.length > 20) lines.push(`- ...and ${spawnedUnits.length - 20} more spawned units`);
  }

  if (mutatedUnits.length > 0) {
    lines.push('', 'Notable Unit Changes:');
    const sorted = [...mutatedUnits].sort((a, b) => (
      Math.max(Math.abs(b.maxDeltaPct || 0), Math.abs(b.minDeltaPct || 0))
      - Math.max(Math.abs(a.maxDeltaPct || 0), Math.abs(a.minDeltaPct || 0))
    ));
    sorted.slice(0, 15).forEach(u => {
      const parts = u.changes.slice(0, 3).map(c => {
        const d = typeof c.deltaPct === 'number' ? ` (${c.deltaPct > 0 ? '+' : ''}${c.deltaPct}%)` : '';
        return `${c.label} ${c.before}->${c.after}${d}`;
      });
      if (u.weaponSwaps.length > 0) {
        parts.push(`Swapped ${u.weaponSwaps.map(s => `${s.slotKey}->${s.toName}`).join(', ')}`);
      }
      lines.push(`- ${u.unitName}: ${parts.join(' | ')}`);
    });
    if (mutatedUnits.length > 15) lines.push(`- ...and ${mutatedUnits.length - 15} more mutated units`);
  }

  return lines.join('\n');
}
