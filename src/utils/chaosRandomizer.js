export const CHAOS_MODULE_ID = 'editp-chaos-randomizer';

export const CHAOS_VOLATILITY_PRESETS = Object.freeze({
  mild: Object.freeze({ id: 'mild', label: 'Mild', note: '±15%', range: Object.freeze([0.85, 1.15]) }),
  balanced: Object.freeze({ id: 'balanced', label: 'Balanced', note: '±35%', range: Object.freeze([0.65, 1.35]) }),
  arcade: Object.freeze({ id: 'arcade', label: 'Arcade', note: '±65%', range: Object.freeze([0.45, 1.65]) }),
  cursed: Object.freeze({ id: 'cursed', label: 'Cursed', note: '0.25–3×', range: Object.freeze([0.25, 3.0]) }),
});

export const CHAOS_COLOR_PALETTES = Object.freeze([
  Object.freeze({ name: 'Sakura Rose', primary: '0.92 0.42 0.56', secondary: '1.00 0.78 0.84' }),
  Object.freeze({ name: 'Scav Acid', primary: '0.45 0.96 0.32', secondary: '0.78 1.00 0.45' }),
  Object.freeze({ name: 'Raptor Violet', primary: '0.72 0.36 0.98', secondary: '0.90 0.68 1.00' }),
  Object.freeze({ name: 'Ice Cyan', primary: '0.22 0.86 1.00', secondary: '0.74 0.96 1.00' }),
  Object.freeze({ name: 'Solar Gold', primary: '1.00 0.76 0.16', secondary: '1.00 0.92 0.58' }),
  Object.freeze({ name: 'Crimson Flare', primary: '0.96 0.24 0.26', secondary: '1.00 0.64 0.42' }),
  Object.freeze({ name: 'Electric Lime', primary: '0.68 1.00 0.18', secondary: '0.90 1.00 0.62' }),
  Object.freeze({ name: 'Amber Nova', primary: '1.00 0.48 0.12', secondary: '1.00 0.80 0.44' }),
]);

export const CHAOS_FALLBACK_SOUNDS = Object.freeze([
  'lasrfir1',
  'xplomed2',
  'cannhvy1',
  'bertha1',
  'banthtor',
  'rockhvy2',
  'xplolrg3',
  'flakhit',
  'mlightning',
  'disigun1',
  'xplosml3',
  'krogstmp',
]);

export const CHAOS_DOMAIN_DEFINITIONS = Object.freeze([
  Object.freeze({ id: 'durability', label: 'Durability', note: 'Health (floor >= 1)' }),
  Object.freeze({ id: 'economy', label: 'Economy', note: 'Metal, energy & build time' }),
  Object.freeze({ id: 'mobility', label: 'Mobility', note: 'Speed, turn rate & sight' }),
  Object.freeze({ id: 'weapons', label: 'Weapons', note: 'Damage, range, reload, AoE' }),
  Object.freeze({ id: 'colorRave', label: 'Color Rave', note: 'Vivid beam & plasma hues' }),
  Object.freeze({ id: 'soundShuffle', label: 'Sound Shuffle', note: 'Swap fire & impact cues' }),
  Object.freeze({ id: 'weaponSwap', label: 'Weapon Swaps', note: 'Mirror Madness across roster', luaOnly: true }),
]);

export const CHAOS_DEFAULT_DOMAINS = Object.freeze({
  durability: true,
  economy: true,
  mobility: true,
  weapons: true,
  colorRave: false,
  soundShuffle: false,
  weaponSwap: false,
});

export const CHAOS_MOD_PRESETS = Object.freeze([
  Object.freeze({
    id: 'mild-shuffle',
    label: 'Mild Balance',
    note: '±15% + auto-price',
    config: Object.freeze({
      intensity: 'mild',
      protectEdited: true,
      autoBalanceCost: true,
      domains: Object.freeze({
        durability: true,
        economy: false,
        mobility: true,
        weapons: true,
        colorRave: false,
        soundShuffle: false,
        weaponSwap: false,
      }),
    }),
  }),
  Object.freeze({
    id: 'arcade-chaos',
    label: 'Arcade Chaos',
    note: '±65% + Color Rave',
    config: Object.freeze({
      intensity: 'arcade',
      protectEdited: true,
      autoBalanceCost: false,
      domains: Object.freeze({
        durability: true,
        economy: true,
        mobility: true,
        weapons: true,
        colorRave: true,
        soundShuffle: false,
        weaponSwap: false,
      }),
    }),
  }),
  Object.freeze({
    id: 'cursed-lobby',
    label: 'Cursed Lobby',
    note: '0.25–3× + All chaos',
    config: Object.freeze({
      intensity: 'cursed',
      protectEdited: true,
      autoBalanceCost: false,
      domains: Object.freeze({
        durability: true,
        economy: true,
        mobility: true,
        weapons: true,
        colorRave: true,
        soundShuffle: true,
        weaponSwap: true,
      }),
    }),
  }),
  Object.freeze({
    id: 'color-audio-rave',
    label: 'Color & Audio Rave',
    note: 'Visual & sound only',
    config: Object.freeze({
      intensity: 'balanced',
      protectEdited: true,
      autoBalanceCost: false,
      domains: Object.freeze({
        durability: false,
        economy: false,
        mobility: false,
        weapons: false,
        colorRave: true,
        soundShuffle: true,
        weaponSwap: false,
      }),
    }),
  }),
]);

const SEED_ADJECTIVES = ['scav', 'raptor', 'arm', 'cor', 'leg', 'solar', 'void', 'hyper', 'mega', 'tick'];
const SEED_NOUNS = ['titan', 'nuke', 'swarm', 'laser', 'blitz', 'chaos', 'forge', 'storm', 'nova', 'krog'];

const FIELD_LABELS = Object.freeze({
  health: 'Health',
  metalcost: 'Metal cost',
  energycost: 'Energy cost',
  buildtime: 'Build time',
  maxvelocity: 'Max speed',
  turnrate: 'Turn rate',
  sightdistance: 'Sight range',
  damage: 'Damage',
  range: 'Range',
  reload: 'Reload',
  velocity: 'Velocity',
  aoe: 'Splash AoE',
  impulsefactor: 'Impulse',
  rgbcolor: 'Color',
  rgbcolor2: 'Color 2',
  soundstart: 'Fire sound',
  soundhit: 'Impact sound',
});

export function hashSeed(seed) {
  const input = String(seed ?? 'editp-chaos').trim() || 'editp-chaos';
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash >>> 0) || 0x9e3779b9;
}

export function createSeededRng(seed) {
  let state = hashSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateRandomSeed(rng = Math.random) {
  const adj = SEED_ADJECTIVES[Math.floor(rng() * SEED_ADJECTIVES.length)] || 'chaos';
  const noun = SEED_NOUNS[Math.floor(rng() * SEED_NOUNS.length)] || 'mod';
  const num = Math.floor(100 + rng() * 900);
  return `${adj}-${noun}-${num}`;
}

export const CHAOS_FACTION_FILTERS = Object.freeze([
  Object.freeze({ id: 'all', label: 'All units' }),
  Object.freeze({ id: 'scav', label: 'Scavengers' }),
  Object.freeze({ id: 'rap', label: 'Raptors' }),
  Object.freeze({ id: 'arm', label: 'Armada' }),
  Object.freeze({ id: 'cor', label: 'Cortex' }),
  Object.freeze({ id: 'leg', label: 'Legion' }),
]);

export function matchesChaosFaction(unitId, factionFilter = 'all', { tweaks = null, defaults = null } = {}) {
  if (!factionFilter || factionFilter === 'all') return true;
  const id = String(unitId || '').toLowerCase();
  if (!id) return false;
  if (factionFilter === 'scav') {
    if (id.includes('scav')) return true;
    const tweakFlag = tweaks?.[unitId]?.['customparams.scavcustomsquad']
      ?? tweaks?.[id]?.['customparams.scavcustomsquad'];
    if (tweakFlag === true || tweakFlag === 'true' || tweakFlag === 1) return true;
    const defFlag = defaults?.customParams?.scavcustomsquad ?? defaults?.customparams?.scavcustomsquad;
    return defFlag === true || defFlag === 'true' || defFlag === 1;
  }
  if (factionFilter === 'rap') return id.includes('raptor') || id.includes('acid');
  if (id.includes('scav') || id.includes('raptor')) return false;
  return id.startsWith(factionFilter);
}

export const CHAOS_SPAWN_COUNTS = Object.freeze([1, 3, 5, 10, 20]);

export const CHAOS_SPAWN_TARGETS = Object.freeze([
  Object.freeze({ id: 'scav', label: 'Scav waves' }),
  Object.freeze({ id: 'factory', label: 'Factories' }),
  Object.freeze({ id: 'both', label: 'Both' }),
  Object.freeze({ id: 'none', label: 'Clone only' }),
]);

export const CHAOS_SPAWN_DOMAINS = Object.freeze([
  Object.freeze({ id: 'auto', label: 'Land + Air', note: 'Dynamic mix; never strands ships on ground' }),
  Object.freeze({ id: 'ground', label: 'Ground', note: 'Land, hover & amphibious hulls' }),
  Object.freeze({ id: 'air', label: 'Air', note: 'Gunships & aircraft' }),
  Object.freeze({ id: 'sea', label: 'Sea', note: 'Naval ships & subs (Shipyards / water)' }),
  Object.freeze({ id: 'all', label: 'All domains', note: 'Ground, air & sea (ships only in Shipyards)' }),
]);

export const CHAOS_UNIT_ARCHETYPES = Object.freeze([
  Object.freeze({ id: 'apex', label: 'Apex', hp: 1.6, dmg: 1.35, speed: 0.85, range: 1.05, reload: 1, aoe: 1.1, vel: 1, cost: 1.5, behavior: 'berserk', rarity: 'special' }),
  Object.freeze({ id: 'blitz', label: 'Blitz', hp: 0.75, dmg: 1.0, speed: 1.45, range: 0.95, reload: 0.8, aoe: 1, vel: 1.1, cost: 0.95, behavior: 'raider', rarity: 'basic' }),
  Object.freeze({ id: 'siege', label: 'Siege', hp: 0.95, dmg: 1.3, speed: 0.8, range: 1.55, reload: 1.25, aoe: 1.2, vel: 1.15, cost: 1.35, behavior: 'artillery', rarity: 'basic' }),
  Object.freeze({ id: 'volatile', label: 'Volatile', hp: 0.6, dmg: 1.75, speed: 1.05, range: 1, reload: 1.05, aoe: 1.35, vel: 1, cost: 1.1, behavior: 'berserk', rarity: 'special' }),
  Object.freeze({ id: 'phantom', label: 'Phantom', hp: 0.9, dmg: 1.1, speed: 1.2, range: 1.2, reload: 1, aoe: 1, vel: 1.1, cost: 1.2, behavior: 'raider', rarity: 'special', stealth: true }),
  Object.freeze({ id: 'juggernaut', label: 'Juggernaut', hp: 2.1, dmg: 1.15, speed: 0.7, range: 1, reload: 1.05, aoe: 1, vel: 1, cost: 1.7, behavior: 'berserk', rarity: 'special' }),
  Object.freeze({ id: 'swarm', label: 'Swarm', hp: 0.55, dmg: 0.75, speed: 1.15, range: 0.9, reload: 0.65, aoe: 0.9, vel: 1, cost: 0.55, behavior: 'raider', rarity: 'basic' }),
  Object.freeze({ id: 'nova', label: 'Nova', hp: 1.2, dmg: 1.25, speed: 1, range: 1.15, reload: 0.95, aoe: 1.1, vel: 1.45, cost: 1.3, behavior: 'berserk', rarity: 'special' }),
]);

export function createDefaultChaosConfig(seed = 'scav-titan-420') {
  return {
    outputMode: 'tweaks',
    scope: 'selected',
    factionFilter: 'all',
    seed,
    intensity: 'balanced',
    baseline: 'defaults',
    protectEdited: true,
    autoBalanceCost: false,
    spawnCount: 3,
    spawnTarget: 'scav',
    spawnDomain: 'auto',
    spawnWeaponSwap: true,
    spawnMultiWeaponOnly: false,
    luaSpawnUnits: false,
    domains: { ...CHAOS_DEFAULT_DOMAINS },
  };
}

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clampAndRound(value, { min = -Infinity, max = Infinity, decimals = 0 }) {
  return roundTo(Math.min(max, Math.max(min, value)), decimals);
}

function sampleRatio(rng, minRatio, maxRatio) {
  return minRatio + rng() * (maxRatio - minRatio);
}

function getVolatilityRange(intensity) {
  return CHAOS_VOLATILITY_PRESETS[intensity]?.range || CHAOS_VOLATILITY_PRESETS.balanced.range;
}

function isPositiveFinite(value) {
  if (value === undefined || value === null || value === '') return false;
  const n = Number(value);
  return Number.isFinite(n) && n > 0;
}

function isFiniteNumeric(value) {
  if (value === undefined || value === null || value === '') return false;
  return Number.isFinite(Number(value));
}

function normalizeSoundPool(soundPool) {
  const source = Array.isArray(soundPool) && soundPool.length > 0 ? soundPool : CHAOS_FALLBACK_SOUNDS;
  const cleaned = [];
  const seen = new Set();
  for (const raw of source) {
    const clean = String(raw || '').trim().replace(/\.(wav|ogg|mp3)$/i, '');
    if (!clean || !/^[a-zA-Z0-9_-]{2,40}$/.test(clean)) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(clean);
    if (cleaned.length >= 64) break;
  }
  return cleaned.length > 0 ? cleaned : [...CHAOS_FALLBACK_SOUNDS];
}

function buildCuratedSoundPool(soundOptions) {
  if (!Array.isArray(soundOptions) || soundOptions.length === 0) return [...CHAOS_FALLBACK_SOUNDS];
  const preferred = soundOptions.filter(name => (
    /(las|xplo|cann|bertha|rock|flak|light|disi|plasma|boom|gun|miss|bomb|roar|stmp|beam)/i.test(String(name))
  ));
  return normalizeSoundPool(preferred.length >= 12 ? preferred : soundOptions);
}

function findCloneRecord(clones, unitId) {
  if (!Array.isArray(clones) || !unitId) return null;
  const lower = String(unitId).toLowerCase();
  return clones.find(entry => String(entry?.newId || entry?.id || '').toLowerCase() === lower) || null;
}

function resolveEffectiveWeaponSlots(unit, baseDefaults, defaultsDb, clones) {
  const baseSlots = Array.isArray(baseDefaults?.weaponSlots) ? baseDefaults.weaponSlots : [];
  if (!unit?.isClone) return baseSlots;
  const clone = findCloneRecord(clones, unit.id);
  const rawSwaps = clone?.weaponSwaps;
  if (!rawSwaps) return baseSlots;

  const swapMap = new Map();
  if (Array.isArray(rawSwaps)) {
    rawSwaps.forEach(swap => {
      const slotNum = Number(swap?.slot);
      const sourceUnitId = swap?.sourceUnitId || swap?.sourceUnit;
      const sourceWeaponDefKey = swap?.sourceWeaponDefKey || swap?.weaponDef;
      if (Number.isFinite(slotNum) && sourceUnitId && sourceWeaponDefKey) {
        swapMap.set(slotNum, { sourceUnitId, sourceWeaponDefKey });
      }
    });
  } else if (typeof rawSwaps === 'object') {
    Object.entries(rawSwaps).forEach(([slotKey, swap]) => {
      const slotNum = Number(slotKey);
      const sourceUnitId = swap?.sourceUnitId || swap?.sourceUnit;
      const sourceWeaponDefKey = swap?.sourceWeaponDefKey || swap?.weaponDef;
      if (Number.isFinite(slotNum) && sourceUnitId && sourceWeaponDefKey) {
        swapMap.set(slotNum, { sourceUnitId, sourceWeaponDefKey });
      }
    });
  }
  if (swapMap.size === 0) return baseSlots;

  const findDonorSlot = swap => {
    const donorDefaults = defaultsDb[swap.sourceUnitId] || defaultsDb[String(swap.sourceUnitId).toLowerCase()];
    return donorDefaults?.weaponSlots?.find(
      candidate => String(candidate.defKey || candidate.def || '').toLowerCase() === String(swap.sourceWeaponDefKey).toLowerCase(),
    ) || null;
  };

  const merged = baseSlots.map(slot => {
    const swap = swapMap.get(Number(slot.slot));
    if (!swap) return slot;
    const donorSlot = findDonorSlot(swap);
    return donorSlot ? { ...donorSlot, slot: slot.slot } : slot;
  });

  swapMap.forEach((swap, slotNum) => {
    if (merged.some(slot => Number(slot.slot) === slotNum)) return;
    const donorSlot = findDonorSlot(swap);
    if (donorSlot) merged.push({ ...donorSlot, slot: slotNum });
  });

  return merged.sort((a, b) => Number(a.slot) - Number(b.slot));
}

function isUtilityMechanicUnit(unitId) {
  return /(?:beacon|spawner|droppod|lootbox|safearea|meteor|meteorite|airdrop)/i.test(String(unitId || ''));
}

function isBossUnit(unitId) {
  return /(?:boss|queen)/i.test(String(unitId || ''));
}

function isExcludedSpawnDonor(unitId, factionFilter = 'all') {
  if (isBossUnit(unitId)) return true;
  const id = String(unitId || '').toLowerCase();
  if (/(?:comlvl|decom)/.test(id)) return true;
  if (factionFilter === 'scav' && id.includes('raptor')) return true;
  return false;
}

function classifyUnitDomain(defaults) {
  if (!defaults) return 'ground';
  if (defaults.canfly || isPositiveFinite(defaults.cruisealt) || isPositiveFinite(defaults.cruisealtitude)) return 'air';
  const mc = String(defaults.movementclass || '').toUpperCase();
  if (defaults.canhover || /HOVER|AMPH|ABOT|ATANK/.test(mc)) return 'ground';
  if (isPositiveFinite(defaults.minwaterdepth) || /BOAT|SHIP/.test(mc)) return 'sea';
  return 'ground';
}

function isCombatWeaponSlot(slot) {
  if (!slot) return false;
  if (slot.isShield) return false;
  if (slot.stockpile || slot.interceptor || slot.commandfire || slot.waterweapon || slot.submissile || slot.kamikaze || slot.paralyzer || slot.camera) return false;
  if (Number(slot.coverage) > 0) return false;
  if (isPositiveFinite(slot.range) && Number(slot.range) < 90) return false;
  const wtype = String(slot.weapontype || slot.weaponType || '').toLowerCase();
  if (/aircraftbomb|torpedolauncher|starburstlauncher|dgun|shield|melee/.test(wtype)) return false;
  const defName = String(slot.defKey || slot.def || '').toLowerCase();
  if (/shield|repulsor|dummy|fake|death|selfd|explode|noweapon|bomb|torp|depth|mine|kamikaze|dgun|disintegrator|crawl|bogus|flashbang|kick/.test(defName)) return false;
  return isPositiveFinite(slot.damage);
}

function isSwappableWeaponSlot(slot) {
  if (!isCombatWeaponSlot(slot)) return false;
  const otc = String(slot.onlytargetcategory || '').toUpperCase();
  if (otc === 'VTOL' || otc.includes('NOTHOVER')) return false;
  if (otc.includes('UNDERWATER') && !otc.includes('SURFACE') && !otc.includes('NOTSUB')) return false;
  const wtype = String(slot.weapontype || slot.weaponType || '').toLowerCase();
  const vel = slot.velocity ?? slot.weaponvelocity;
  if (vel !== undefined && vel !== null && vel !== '' && Number(vel) <= 0 && !/beam|lightning/.test(wtype)) return false;
  return true;
}

function shuffleInPlace(list, rng) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function interleaveByDomain(groundList, airList, seaList, spawnDomain, spawnTarget) {
  if (spawnDomain === 'ground') return groundList.length > 0 ? groundList : airList;
  if (spawnDomain === 'air') return airList.length > 0 ? airList : groundList;
  if (spawnDomain === 'sea') return seaList.length > 0 ? seaList : groundList;
  const allowSea = spawnDomain === 'all' && spawnTarget !== 'scav';
  const g = [...groundList];
  const a = [...airList];
  const n = allowSea ? [...seaList] : [];
  const out = [];
  let gi = 0; let ai = 0; let ni = 0; let step = 0;
  while (gi < g.length || ai < a.length || ni < n.length) {
    const mod = step % 4;
    if (allowSea && mod === 3 && ni < n.length) { out.push(n[ni]); ni += 1; }
    else if (mod === 2 && ai < a.length) { out.push(a[ai]); ai += 1; }
    else if (gi < g.length) { out.push(g[gi]); gi += 1; }
    else if (ai < a.length) { out.push(a[ai]); ai += 1; }
    else if (ni < n.length) { out.push(n[ni]); ni += 1; }
    step += 1;
  }
  return out;
}

function buildLuaNameHints(allUnitsList, defaultsDb, {
  seedStr,
  factionFilter,
  spawnDomain,
  spawnTarget,
  spawnMultiWeaponOnly,
  luaSpawnCount,
  protectEdited,
  tweaks,
}) {
  if (!Array.isArray(allUnitsList) || allUnitsList.length === 0 || !defaultsDb) return { entries: [], prefIds: [] };
  const rng = createSeededRng(`${seedStr}:luanames`);
  const eligible = allUnitsList
    .filter(unit => (
      unit?.id && !unit.isClone && !isUtilityMechanicUnit(unit.id) && !isExcludedSpawnDonor(unit.id, factionFilter)
      && (!protectEdited || !hasExistingOverrides(tweaks, unit.id))
    ))
    .map(unit => {
      const defaults = defaultsDb[unit.id];
      if (!defaults || !isPositiveFinite(defaults.health)) return null;
      const domain = classifyUnitDomain(defaults);
      const slots = Array.isArray(defaults.weaponSlots) ? defaults.weaponSlots.filter(isCombatWeaponSlot) : [];
      if (slots.length === 0) return null;
      if (spawnTarget === 'scav' && domain === 'ground' && !isPositiveFinite(defaults.maxvelocity)) return null;
      return { unit, defaults, domain, cw: slots.length, isFaction: matchesChaosFaction(unit.id, factionFilter, { tweaks, defaults }) };
    })
    .filter(Boolean);

  const pickByMulti = list => {
    const multi = spawnMultiWeaponOnly ? list.filter(x => x.cw >= 2) : [];
    return multi.length > 0 ? multi : list;
  };
  const primary = pickByMulti(eligible.filter(x => x.isFaction));
  const fallback = factionFilter === 'scav' ? pickByMulti(eligible.filter(x => !x.isFaction)) : [];
  const toDomains = list => {
    const g = shuffleInPlace(list.filter(x => x.domain === 'ground'), rng);
    const a = shuffleInPlace(list.filter(x => x.domain === 'air'), rng);
    const n = shuffleInPlace(list.filter(x => x.domain === 'sea'), rng);
    return interleaveByDomain(g, a, n, spawnDomain, spawnTarget);
  };
  const seen = new Set();
  const ordered = [];
  for (const item of [...toDomains(primary), ...toDomains(fallback)]) {
    const rawId = String(item.unit.id);
    const key = factionFilter === 'scav'
      ? rawId.replace(/^scav_/i, '').replace(/_scav$/i, '').toLowerCase()
      : rawId.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    ordered.push(item);
    if (ordered.length >= Math.min(luaSpawnCount, 18)) break;
  }

  const entries = [];
  const nameKeys = new Set();
  const prefIds = [];
  ordered.forEach(({ unit }) => {
    const rawId = String(unit.id);
    const stripped = rawId.replace(/^scav_/i, '').replace(/_scav$/i, '');
    const prefId = (factionFilter === 'scav' && defaultsDb[stripped]) ? stripped : rawId;
    let nm = String(unit.name || '').trim();
    if (factionFilter === 'scav') nm = nm.replace(/^scavenger\s+/i, '').trim();
    if (!nm || nm.toLowerCase() === rawId.toLowerCase() || nm.toLowerCase() === stripped.toLowerCase()) return;
    if (!nameKeys.has(prefId)) {
      nameKeys.add(prefId);
      entries.push([prefId, nm]);
    }
    if (!prefIds.includes(prefId)) prefIds.push(prefId);
  });
  return { entries, prefIds };
}

function hasExistingOverrides(tweaks, unitId) {
  const patch = tweaks?.[unitId];
  return Boolean(patch && Object.keys(patch).length > 0);
}

function luaQuote(value) {
  return JSON.stringify(String(value ?? ''));
}

export function computeChaosMutations(targets, defaultsDb, config = {}, options = {}) {
  const {
    tweaks = {},
    clones = [],
    resolveCloneRootId = id => id,
    soundOptions = null,
    rng: injectedRng = null,
  } = options;

  const intensity = config.intensity || 'balanced';
  const factionFilter = config.factionFilter || 'all';
  const baseline = config.baseline === 'current' ? 'current' : 'defaults';
  const protectEdited = Boolean(config.protectEdited);
  const autoBalanceCost = Boolean(config.autoBalanceCost);
  const domains = { ...CHAOS_DEFAULT_DOMAINS, ...(config.domains || {}) };
  const [minRatio, maxRatio] = getVolatilityRange(intensity);
  const rng = injectedRng || createSeededRng(config.seed || 'editp-chaos');
  const soundPool = domains.soundShuffle ? buildCuratedSoundPool(soundOptions) : [];

  const updates = [];
  const previewRows = [];
  const affectedUnitIds = new Set();
  let skippedEditedCount = 0;

  const readBaseValue = (unitId, key, defaultVal) => {
    if (baseline === 'current' && tweaks[unitId]?.[key] !== undefined) {
      return tweaks[unitId][key];
    }
    return defaultVal;
  };

  const pushChange = (unit, artworkUnitId, key, fieldLabel, beforeVal, afterVal) => {
    if (beforeVal === afterVal) return;
    updates.push({ unitId: unit.id, key, value: afterVal });
    affectedUnitIds.add(unit.id);
    if (previewRows.length < 80) {
      previewRows.push({
        unitId: unit.id,
        unitName: unit.name || unit.id,
        artworkUnitId,
        key,
        fieldLabel,
        before: beforeVal === undefined || beforeVal === null || beforeVal === '' ? 'BAR' : String(beforeVal),
        after: String(afterVal),
      });
    }
  };

  const sortedTargets = [...(targets || [])].sort((a, b) => String(a.id).localeCompare(String(b.id)));

  sortedTargets.forEach(unit => {
    if (!unit?.id) return;
    if (protectEdited && hasExistingOverrides(tweaks, unit.id)) {
      skippedEditedCount += 1;
      return;
    }

    const baseId = unit.isClone ? resolveCloneRootId(unit.id) : unit.id;
    const defaults = defaultsDb?.[baseId];
    if (!defaults) return;
    if (!matchesChaosFaction(unit.id, factionFilter, { tweaks, defaults })) return;
    if (config.scope !== 'selected' && isUtilityMechanicUnit(unit.id)) return;

    const unitChanges = new Map();
    const recordUnitChange = (key, label, beforeVal, afterVal) => {
      if (beforeVal === afterVal) return;
      unitChanges.set(key, { label, beforeVal, afterVal });
    };

    let hpRatio = 1;
    let dpsRatioSum = 0;
    let dpsRatioCount = 0;

    if (domains.durability) {
      const baseHp = readBaseValue(unit.id, 'health', defaults.health);
      if (isPositiveFinite(baseHp)) {
        const nextHp = clampAndRound(Number(baseHp) * sampleRatio(rng, minRatio, maxRatio), { min: 1, decimals: 0 });
        hpRatio = nextHp / Number(baseHp);
        recordUnitChange('health', FIELD_LABELS.health, Number(baseHp), nextHp);
      }
    }

    const autoScaleActive = autoBalanceCost && (domains.durability || domains.weapons);
    if (domains.economy && !autoScaleActive) {
      const econSpecs = [
        ['metalcost', 1],
        ['energycost', 1],
        ['buildtime', 10],
      ];
      econSpecs.forEach(([key, minVal]) => {
        const baseVal = readBaseValue(unit.id, key, defaults[key]);
        if (!isPositiveFinite(baseVal)) return;
        const nextVal = clampAndRound(Number(baseVal) * sampleRatio(rng, minRatio, maxRatio), { min: minVal, decimals: 0 });
        recordUnitChange(key, FIELD_LABELS[key], Number(baseVal), nextVal);
      });
    }

    if (domains.mobility) {
      const baseSpeed = readBaseValue(unit.id, 'maxvelocity', defaults.maxvelocity);
      if (isPositiveFinite(baseSpeed)) {
        const nextSpeed = clampAndRound(Number(baseSpeed) * sampleRatio(rng, minRatio, maxRatio), { min: 1, decimals: 1 });
        recordUnitChange('maxvelocity', FIELD_LABELS.maxvelocity, Number(baseSpeed), nextSpeed);
      }
      const baseTurn = readBaseValue(unit.id, 'turnrate', defaults.turnrate);
      if (isPositiveFinite(baseTurn)) {
        const nextTurn = clampAndRound(Number(baseTurn) * sampleRatio(rng, minRatio, maxRatio), { min: 10, decimals: 0 });
        recordUnitChange('turnrate', FIELD_LABELS.turnrate, Number(baseTurn), nextTurn);
      }
      const baseSight = readBaseValue(unit.id, 'sightdistance', defaults.sightdistance);
      if (isPositiveFinite(baseSight)) {
        const nextSight = clampAndRound(Number(baseSight) * sampleRatio(rng, minRatio, maxRatio), { min: 100, decimals: 0 });
        recordUnitChange('sightdistance', FIELD_LABELS.sightdistance, Number(baseSight), nextSight);
      }
    }

    const slots = resolveEffectiveWeaponSlots(unit, defaults, defaultsDb, clones);
    const shouldInspectWeapons = domains.weapons || domains.colorRave || domains.soundShuffle;
    if (shouldInspectWeapons && slots.length > 0) {
      slots.forEach(slot => {
        if (!isCombatWeaponSlot(slot)) return;
        const prefix = `weapon_slot_${slot.slot}_`;
        const slotTag = `S${slot.slot}`;

        if (domains.weapons) {
          let dmgRatio = 1;
          let relRatio = 1;

          const baseDmg = readBaseValue(unit.id, `${prefix}damage`, slot.damage);
          if (isPositiveFinite(baseDmg)) {
            const nextDmg = clampAndRound(Number(baseDmg) * sampleRatio(rng, minRatio, maxRatio), { min: 1, decimals: 0 });
            dmgRatio = nextDmg / Number(baseDmg);
            recordUnitChange(`${prefix}damage`, `${slotTag} ${FIELD_LABELS.damage}`, Number(baseDmg), nextDmg);
          }

          const baseRange = readBaseValue(unit.id, `${prefix}range`, slot.range);
          if (isPositiveFinite(baseRange)) {
            const nextRange = clampAndRound(Number(baseRange) * sampleRatio(rng, minRatio, maxRatio), { min: 40, decimals: 0 });
            recordUnitChange(`${prefix}range`, `${slotTag} ${FIELD_LABELS.range}`, Number(baseRange), nextRange);
          }

          const baseReload = readBaseValue(unit.id, `${prefix}reload`, slot.reload);
          if (isPositiveFinite(baseReload)) {
            const nextReload = clampAndRound(Number(baseReload) * sampleRatio(rng, minRatio, maxRatio), { min: 0.05, max: 30, decimals: 2 });
            relRatio = nextReload / Number(baseReload);
            recordUnitChange(`${prefix}reload`, `${slotTag} ${FIELD_LABELS.reload}`, Number(baseReload), nextReload);
          }

          dpsRatioSum += dmgRatio / Math.max(0.1, relRatio);
          dpsRatioCount += 1;

          const baseVel = readBaseValue(unit.id, `${prefix}velocity`, slot.velocity ?? slot.weaponvelocity);
          if (isPositiveFinite(baseVel)) {
            const nextVel = clampAndRound(Number(baseVel) * sampleRatio(rng, minRatio, maxRatio), { min: 60, decimals: 0 });
            recordUnitChange(`${prefix}velocity`, `${slotTag} ${FIELD_LABELS.velocity}`, Number(baseVel), nextVel);
          }

          const baseAoe = readBaseValue(unit.id, `${prefix}aoe`, slot.aoe ?? slot.areaofeffect);
          if (isPositiveFinite(baseAoe)) {
            const nextAoe = clampAndRound(Number(baseAoe) * sampleRatio(rng, minRatio, maxRatio), { min: 8, max: 512, decimals: 0 });
            recordUnitChange(`${prefix}aoe`, `${slotTag} ${FIELD_LABELS.aoe}`, Number(baseAoe), nextAoe);
          }

          const baseImpulse = readBaseValue(unit.id, `${prefix}impulsefactor`, slot.impulsefactor);
          if (isFiniteNumeric(baseImpulse)) {
            const nextImpulse = clampAndRound(Number(baseImpulse) * sampleRatio(rng, minRatio, maxRatio), { min: 0, max: 4, decimals: 2 });
            recordUnitChange(`${prefix}impulsefactor`, `${slotTag} ${FIELD_LABELS.impulsefactor}`, Number(baseImpulse), nextImpulse);
          }
        }

        if (domains.colorRave) {
          const palette = CHAOS_COLOR_PALETTES[Math.floor(rng() * CHAOS_COLOR_PALETTES.length)];
          if (palette) {
            const beforeC1 = readBaseValue(unit.id, `${prefix}rgbcolor`, slot.rgbcolor);
            const beforeC2 = readBaseValue(unit.id, `${prefix}rgbcolor2`, slot.rgbcolor2);
            recordUnitChange(`${prefix}rgbcolor`, `${slotTag} ${FIELD_LABELS.rgbcolor}`, beforeC1, palette.primary);
            recordUnitChange(`${prefix}rgbcolor2`, `${slotTag} ${FIELD_LABELS.rgbcolor2}`, beforeC2, palette.secondary);
          }
        }

        if (domains.soundShuffle && soundPool.length > 0) {
          const startSound = soundPool[Math.floor(rng() * soundPool.length)];
          const hitSound = soundPool[Math.floor(rng() * soundPool.length)];
          const beforeStart = readBaseValue(unit.id, `${prefix}soundstart`, slot.soundstart);
          const beforeHit = readBaseValue(unit.id, `${prefix}soundhit`, slot.soundhit);
          if (startSound) recordUnitChange(`${prefix}soundstart`, `${slotTag} ${FIELD_LABELS.soundstart}`, beforeStart, startSound);
          if (hitSound) recordUnitChange(`${prefix}soundhit`, `${slotTag} ${FIELD_LABELS.soundhit}`, beforeHit, hitSound);
        }
      });
    }

    if (autoBalanceCost && (domains.durability || domains.weapons)) {
      const avgDpsRatio = dpsRatioCount > 0 ? dpsRatioSum / dpsRatioCount : 1;
      const costScale = Math.min(4, Math.max(0.25, Math.sqrt(Math.max(0.05, hpRatio * avgDpsRatio))));
      if (Math.abs(costScale - 1) >= 0.03) {
        [
          ['metalcost', 1],
          ['energycost', 1],
          ['buildtime', 10],
        ].forEach(([key, minVal]) => {
          const currentPending = unitChanges.get(key);
          const baseVal = currentPending ? currentPending.afterVal : readBaseValue(unit.id, key, defaults[key]);
          if (!isPositiveFinite(baseVal)) return;
          const originalBefore = currentPending ? currentPending.beforeVal : Number(baseVal);
          const nextVal = clampAndRound(Number(baseVal) * costScale, { min: minVal, decimals: 0 });
          recordUnitChange(key, FIELD_LABELS[key], originalBefore, nextVal);
        });
      }
    }

    unitChanges.forEach((change, key) => {
      pushChange(unit, baseId, key, change.label, change.beforeVal, change.afterVal);
    });
  });

  const estimatedLuaChars = updates.reduce((total, update) => (
    total + update.unitId.length + update.key.length + String(update.value).length + 18
  ), 0);
  const estimatedBase64Chars = Math.ceil(estimatedLuaChars / 3) * 4;
  const exceedsSingleSlot = estimatedBase64Chars > 16384;
  const warnings = [];
  if (skippedEditedCount > 0) {
    warnings.push(`Protected ${skippedEditedCount.toLocaleString()} already-edited ${skippedEditedCount === 1 ? 'unit' : 'units'}.`);
  }
  if (exceedsSingleSlot) {
    warnings.push('Estimated payload exceeds one 16,384-char lobby slot — switch to Whole-Game Lua Loop or narrow scope.');
  }
  if (domains.weaponSwap) {
    warnings.push('Weapon Swaps run in Whole-Game Lua Loop mode to keep weapon tables valid.');
  }

  return {
    updates,
    affectedUnitCount: affectedUnitIds.size,
    affectedFieldCount: updates.length,
    skippedEditedCount,
    previewRows,
    estimatedLuaChars,
    estimatedBase64Chars,
    exceedsSingleSlot,
    warnings,
  };
}

export function computeChaosPreview(targets, defaultsDb, config = {}, options = {}) {
  return computeChaosMutations(targets, defaultsDb, config, options);
}

export function generateChaosLuaModule(config = {}, options = {}) {
  const {
    tweaks = {},
    soundOptions = null,
    allUnitsList = null,
    defaultsDb = null,
  } = options;

  const seedStr = String(config.seed || 'editp-chaos').trim() || 'editp-chaos';
  const seedHash = hashSeed(seedStr);
  const factionFilter = CHAOS_FACTION_FILTERS.some(f => f.id === config.factionFilter) ? config.factionFilter : 'all';
  const intensity = CHAOS_VOLATILITY_PRESETS[config.intensity] ? config.intensity : 'balanced';
  const [minRatio, maxRatio] = getVolatilityRange(intensity);
  const domains = { ...CHAOS_DEFAULT_DOMAINS, ...(config.domains || {}) };
  const protectEdited = Boolean(config.protectEdited);
  const autoBalanceCost = Boolean(config.autoBalanceCost);

  const lines = [
    `-- EditP Chaos | ${seedStr.replace(/[\r\n]/g, ' ')} | ${factionFilter} | ${intensity}`,
    'do',
    'local function T(v) return type(v)=="table" end',
    'local function P(v) return type(v)=="number" and v>0 end',
    'local function hasS(s,p) for x in p:gmatch("[^|]+") do if s:find(x) then return true end end end',
    'local function cl(v,m,mn,mx,d) local n=v*m if mn and n<mn then n=mn end if mx and n>mx then n=mx end if d then local f=10^d return math.floor(n*f+0.5)/f end return math.floor(n+0.5) end',
    'if not T(UnitDefs) then return end',
    `local s,lo,hi=${seedHash},${minRatio},${maxRatio}`,
    'local function rnd() s=(s*1664525+1013904223)%4294967296 return s/4294967296 end',
    'local function mul(v,mn,mx,d) return P(v) and cl(v,lo+rnd()*(hi-lo),mn,mx,d) or v end',
    ...((autoBalanceCost || config.luaSpawnUnits)
      ? ['local function scC(u,c) for _,p in ipairs({{"metalcost",1},{"energycost",1},{"buildtime",10}}) do local k=p[1] if P(u[k]) then u[k]=cl(u[k],c,p[2]) end end end']
      : []),
  ];

  const protectedIds = protectEdited
    ? Object.keys(tweaks || {}).filter(id => hasExistingOverrides(tweaks, id)).sort()
    : [];
  if (protectedIds.length > 0) {
    lines.push(`local skip={${protectedIds.map(id => `[${luaQuote(id)}]=true`).join(',')}}`);
  }

  if (domains.colorRave) {
    const palLua = CHAOS_COLOR_PALETTES.map(p => `{${luaQuote(p.primary)},${luaQuote(p.secondary)}}`).join(',');
    lines.push(`local pals={${palLua}}`);
  }

  if (domains.soundShuffle) {
    const pool = buildCuratedSoundPool(soundOptions).slice(0, 24);
    lines.push(`local snds={${pool.map(luaQuote).join(',')}}`);
  }

  lines.push('local ids={} for k in pairs(UnitDefs) do if type(k)=="string" then ids[#ids+1]=k end end table.sort(ids)');

  if (factionFilter !== 'all') {
    if (factionFilter === 'scav') {
      lines.push('local function matchFaction(id,u) local il=tostring(id):lower() if il:find("scav") then return true end local cp=u.customparams return T(cp) and (cp.scavcustomsquad==true or cp.scavcustomsquad=="true" or cp.scavcustomsquad==1) end');
    } else if (factionFilter === 'rap') {
      lines.push('local function matchFaction(id) local il=tostring(id):lower() return il:find("raptor")~=nil or il:find("acid")~=nil end');
    } else {
      lines.push(`local function matchFaction(id) local il=tostring(id):lower() return not il:find("scav") and not il:find("raptor") and il:sub(1,3)==${luaQuote(factionFilter)} end`);
    }
  }

  lines.push('local function isUtility(id) return hasS(tostring(id):lower(),"beacon|spawner|droppod|lootbox|safearea|meteor|airdrop") end');

  const unitGuard = [
    protectedIds.length > 0 ? 'not skip[id]' : '',
    'T(u)',
    'not isUtility(id)',
    factionFilter !== 'all' ? 'matchFaction(id,u)' : '',
  ].filter(Boolean).join(' and ');

  lines.push(
    'local function isCombat(k,wd)',
    'if not T(wd) or wd.shield or wd.shieldpower or wd.shieldradius or wd.stockpile or wd.interceptor or wd.commandfire or wd.waterweapon or wd.submissile or wd.kamikaze or wd.paralyzer or wd.camera or P(wd.coverage) or (type(wd.range)=="number" and wd.range<90) then return false end',
    'if hasS(tostring(k):lower(),"shield|repulsor|dummy|fake|death|selfd|explode|bomb|torp|depth|mine|kamikaze|dgun|disintegrator|crawl|bogus|flashbang|kick|noweapon") or hasS(tostring(wd.weapontype or ""):lower(),"bomb|torpedo|starburst|dgun|shield|melee") then return false end',
    'return T(wd.damage) and P(wd.damage.default)',
    'end',
  );

  if (domains.weaponSwap || config.luaSpawnUnits) {
    lines.push(
      'local O,K,F="onlytargetcategory","badtargetcategory","fastautoretargeting"',
      'local function dcopy(v) if not T(v) then return v end local c={} for k,x in pairs(v) do c[dcopy(k)]=dcopy(x) end return c end',
      'local function isAir(u) return u.canfly==true or P(u.cruisealt) or P(u.cruisealtitude) end',
      'local function uwO(o) o=tostring(o or ""):upper() return o=="NOTHOVER" or (o:find("UNDERWATER") and not o:find("SURFACE") and not o:find("NOTSUB")) end',
      'local function isSwap(wk,wd,m) if not isCombat(wk,wd) then return false end local ot=tostring(m and m[O] or ""):upper() if ot=="VTOL" or uwO(ot) then return false end local wt=tostring(wd.weapontype or ""):lower() if type(wd.weaponvelocity)=="number" and wd.weaponvelocity<=0 and not wt:find("beam") and not wt:find("lightning") then return false end return true end',
      'local function mw(u,wk,fn) if not T(u.weapons) then return end local wl=wk:lower() for _,w in ipairs(u.weapons) do if T(w) and type(w.def)=="string" and w.def:lower()==wl then local r=fn(w) if r then return r end end end end',
      'local function fm(u,wk) return mw(u,wk,function(w) return {[O]=w[O],[K]=w[K],[F]=w[F]} end) end',
      'local function cm(u,wk,m) mw(u,wk,function(w) w[O]=(m and m[O]) or "SURFACE" w[K]=m and m[K] or nil if m and m[F]~=nil then w[F]=m[F] end end) end',
      'local function prepW(u,wd) if not isAir(u) then wd.turret=true end wd.commandfire=nil wd.stockpile=nil wd.waterweapon=nil wd.submissile=nil wd.energypershot=nil wd.metalpershot=nil end',
      'local function wkSort(wd) local t={} for k in pairs(wd) do t[#t+1]=k end table.sort(t) return t end',
      'local function fillP(p,u,id,sw) if T(u.weapondefs) then for _,wk in ipairs(wkSort(u.weapondefs)) do local kl=wk:lower() if not (sw and sw[kl]) then local m=fm(u,wk) if isSwap(wk,u.weapondefs[wk],m) then if sw then sw[kl]=true end p[#p+1]={id=id,wd=u.weapondefs[wk],m=m} end end end end end',
    );
  }

  if (domains.weaponSwap) {
    lines.push(
      'local function pa(p,sid) if #p<2 then return p[1] end for _=1,4 do local e=p[math.floor(rnd()*#p)+1] if e.id~=sid then return e end end for _,e in ipairs(p) do if e.id~=sid then return e end end return p[1] end',
      'local pool={}',
      `for _,id in ipairs(ids) do local u=UnitDefs[id] if ${unitGuard} then fillP(pool,u,id) end end`,
      `for _,id in ipairs(ids) do local u=UnitDefs[id] if #pool>1 and ${unitGuard} and T(u.weapondefs) then for _,wk in ipairs(wkSort(u.weapondefs)) do if isCombat(wk,u.weapondefs[wk]) then local pk=pa(pool,id) if pk then local nw=dcopy(pk.wd) prepW(u,nw) u.weapondefs[wk]=nw cm(u,wk,pk.m) end end end end end`,
    );
  }

  lines.push(`for _,id in ipairs(ids) do local u=UnitDefs[id] if ${unitGuard} then`);

  const autoScaleActiveLua = autoBalanceCost && (domains.durability || domains.weapons);
  if (autoScaleActiveLua) lines.push('local hpR,dpsSum,dpsN=1,0,0');

  if (domains.durability) {
    lines.push(`if P(u.health) then ${autoScaleActiveLua ? 'local oH=u.health ' : ''}u.health=mul(u.health,1)${autoScaleActiveLua ? ' hpR=u.health/oH' : ''} end`);
  }

  if (domains.economy && !autoScaleActiveLua) {
    lines.push('u.metalcost=mul(u.metalcost,1) u.energycost=mul(u.energycost,1) u.buildtime=mul(u.buildtime,10)');
  }

  if (domains.mobility) {
    lines.push('if P(u.speed) then u.speed=mul(u.speed,1,nil,1) elseif P(u.maxvelocity) then u.maxvelocity=mul(u.maxvelocity,1,nil,1) end u.turnrate=mul(u.turnrate,10) u.sightdistance=mul(u.sightdistance,100)');
  }

  if (domains.weapons || domains.colorRave || domains.soundShuffle) {
    lines.push(
      'if T(u.weapondefs) then',
      ...((domains.weaponSwap || config.luaSpawnUnits)
        ? ['for _,wk in ipairs(wkSort(u.weapondefs)) do']
        : ['local wkeys={} for wk in pairs(u.weapondefs) do wkeys[#wkeys+1]=wk end table.sort(wkeys) for _,wk in ipairs(wkeys) do']),
      'local wd=u.weapondefs[wk] if isCombat(wk,wd) then',
    );
    if (domains.weapons) {
      lines.push(
        `${autoScaleActiveLua ? 'local dR,rR,d=1,1,wd.damage.default ' : ''}local dr=lo+rnd()*(hi-lo)`,
        'for dk,dv in pairs(wd.damage) do if P(dv) then wd.damage[dk]=cl(dv,dr,1) end end',
        ...(autoScaleActiveLua ? ['dR=wd.damage.default/d'] : []),
        'wd.range=mul(wd.range,40)',
        `if P(wd.reloadtime) then ${autoScaleActiveLua ? 'local oR=wd.reloadtime ' : ''}wd.reloadtime=mul(wd.reloadtime,0.05,30,2)${autoScaleActiveLua ? ' rR=wd.reloadtime/oR' : ''} end`,
        'wd.weaponvelocity=mul(wd.weaponvelocity,60) wd.areaofeffect=mul(wd.areaofeffect,8,512) wd.impulsefactor=mul(wd.impulsefactor,0,4,2)',
        ...(autoScaleActiveLua ? ['dpsSum=dpsSum+(dR/math.max(0.1,rR)) dpsN=dpsN+1'] : []),
      );
    }
    if (domains.colorRave) lines.push('local p=pals[math.floor(rnd()*#pals)+1] wd.rgbcolor=p[1] wd.rgbcolor2=p[2]');
    if (domains.soundShuffle) lines.push('wd.soundstart=snds[math.floor(rnd()*#snds)+1] wd.soundhit=snds[math.floor(rnd()*#snds)+1]');
    lines.push('end end end');
  }

  if (autoBalanceCost && (domains.durability || domains.weapons)) {
    lines.push(
      'local cs=math.min(4,math.max(0.25,math.sqrt(math.max(0.05,hpR*(dpsN>0 and dpsSum/dpsN or 1)))))',
      'if math.abs(cs-1)>=0.03 then scC(u,cs) end',
    );
  }

  lines.push('end end');

  if (config.luaSpawnUnits) {
    const luaSpawnCount = Math.min(100, Math.max(1, Math.round(Number(config.spawnCount) || 3)));
    const spawnTarget = ['scav', 'factory', 'both', 'none'].includes(config.spawnTarget) ? config.spawnTarget : 'scav';
    const spawnDomain = CHAOS_SPAWN_DOMAINS.some(d => d.id === config.spawnDomain) ? config.spawnDomain : 'auto';
    const spawnWeaponSwap = config.spawnWeaponSwap !== false;
    const spawnMultiWeaponOnly = Boolean(config.spawnMultiWeaponOnly);
    const archLua = CHAOS_UNIT_ARCHETYPES.map(a => (
      `{${luaQuote(a.label)},${a.hp},${a.dmg},${a.speed},${a.range},${a.reload},${a.aoe},${a.vel},${a.cost},${luaQuote(a.behavior)},${luaQuote(a.rarity)},${a.stealth ? 'true' : 'false'}}`
    )).join(',');
    const nonFactionGuard = [
      protectedIds.length > 0 ? 'not skip[id]' : '',
      'T(u)',
      'not isUtility(id)',
    ].filter(Boolean).join(' and ');
    const minCw = spawnMultiWeaponOnly ? 2 : 1;
    const allowSeaInPool = spawnDomain === 'sea' || (spawnDomain === 'all' && spawnTarget !== 'scav');
    const nameHints = buildLuaNameHints(allUnitsList, defaultsDb, {
      seedStr,
      factionFilter,
      spawnDomain,
      spawnTarget,
      spawnMultiWeaponOnly,
      luaSpawnCount,
      protectEdited,
      tweaks,
    });
    if (nameHints.entries.length > 0) {
      const luaKey = k => (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(k) ? k : `[${luaQuote(k)}]`);
      const nmsLua = nameHints.entries.map(([k, v]) => `${luaKey(k)}=${luaQuote(v)}`).join(',');
      const prefLua = nameHints.prefIds.map(luaQuote).join(',');
      lines.push(`local nms={${nmsLua}}`, `local pref={${prefLua}}`);
    }
    const exPat = factionFilter === 'scav' ? 'boss|queen|raptor|comlvl|decom' : 'boss|queen|comlvl|decom';
    lines.push(
      'local function shuf(t) for i=#t,2,-1 do local j=math.floor(rnd()*i)+1 t[i],t[j]=t[j],t[i] end end',
      `local function isEx(id) return hasS(tostring(id):lower(),"${exPat}") end`,
      'local function isMob(u) return P(u.speed) or P(u.maxvelocity) end',
      'local function isSea(u) if isAir(u) or u.canhover==true then return false end local mc=tostring(u.movementclass or ""):upper() if hasS(mc,"HOVER|AMPH|ABOT|ATANK") then return false end return P(u.minwaterdepth) or hasS(mc,"BOAT|SHIP") end',
      'local function cntC(u)',
      'if not T(u) or not T(u.weapondefs) or not T(u.weapons) or #u.weapons==0 then return 0 end',
      'local n,seen,sea=0,{},isSea(u)',
      'for _,w in ipairs(u.weapons) do if T(w) and type(w.def)=="string" then local dl=w.def:lower()',
      'if not seen[dl] and (sea or not uwO(w.onlytargetcategory)) then',
      'local wd=u.weapondefs[dl] if not wd then for k,v in pairs(u.weapondefs) do if type(k)=="string" and k:lower()==dl then wd=v break end end end',
      'if isCombat(dl,wd) then seen[dl]=true n=n+1 end end end end return n end',
      'local function domOf(u) return isAir(u) and "a" or (isSea(u) and "n" or "g") end',
      ...(spawnDomain === 'ground'
        ? ['local function mixD(b) shuf(b.g) shuf(b.a) return #b.g>0 and b.g or b.a end']
        : spawnDomain === 'air'
          ? ['local function mixD(b) shuf(b.a) shuf(b.g) return #b.a>0 and b.a or b.g end']
          : spawnDomain === 'sea'
            ? ['local function mixD(b) shuf(b.n) shuf(b.g) return #b.n>0 and b.n or b.g end']
            : [
                'local function mixD(b)',
                'local g,a,n=b.g,b.a,b.n shuf(g) shuf(a) shuf(n)',
                'local o,gi,ai,ni,st={},1,1,1,0',
                `while gi<=#g or ai<=#a${allowSeaInPool ? ' or ni<=#n' : ''} do local m=st%4`,
                `${allowSeaInPool ? 'if m==3 and ni<=#n then o[#o+1]=n[ni] ni=ni+1 elseif ' : 'if '}m==2 and ai<=#a then o[#o+1]=a[ai] ai=ai+1 elseif gi<=#g then o[#o+1]=g[gi] gi=gi+1 elseif ai<=#a then o[#o+1]=a[ai] ai=ai+1${allowSeaInPool ? ' elseif ni<=#n then o[#o+1]=n[ni] ni=ni+1' : ''} end st=st+1 end return o end`,
              ]),
      `local arch={${archLua}} shuf(arch)`,
      'local function mkB() return {g={},a={},n={}} end',
      'local D={mkB(),mkB(),mkB(),mkB()}',
      'local function addD(u,id,cw,fb)',
      'local d=domOf(u)',
      ...(spawnTarget === 'scav' ? ['if d=="g" and not isMob(u) then return end'] : []),
      `local b=fb and 3 or 1 local l=D[b+1][d] l[#l+1]=id if cw>=${minCw} then local p=D[b][d] p[#p+1]=id end end`,
    );
    if (factionFilter === 'scav') {
      lines.push(
        `for _,id in ipairs(ids) do local u=UnitDefs[id] if ${nonFactionGuard} and not isEx(id) and P(u.health) then local cw=cntC(u) if cw>=1 then addD(u,id,cw,not matchFaction(id,u)) end end end`,
        'local sPool=mixD(D[1])',
        `if #sPool<${luaSpawnCount} then local seen={} for _,v in ipairs(sPool) do seen[v]=true end`,
        `for i=2,4 do for _,v in ipairs(mixD(D[i])) do if not seen[v] then sPool[#sPool+1]=v seen[v]=true end end end end`,
      );
    } else {
      lines.push(
        `for _,id in ipairs(ids) do local u=UnitDefs[id] if ${unitGuard} and not isEx(id) and P(u.health) then local cw=cntC(u) if cw>=1 then addD(u,id,cw,false) end end end`,
        'local sPool=mixD(D[1])',
        'if #sPool==0 then sPool=mixD(D[2]) end',
      );
    }
    if (nameHints.entries.length > 0) {
      lines.push(
        'local inS,pS,np={},{},{} for _,v in ipairs(sPool) do inS[v]=true end',
        'for _,v in ipairs(pref) do if inS[v] and not pS[v] then np[#np+1]=v pS[v]=true end end',
        'for _,v in ipairs(sPool) do if not pS[v] then np[#np+1]=v end end sPool=np',
      );
    }
    if (spawnWeaponSwap) {
      const swGuard = factionFilter === 'scav' ? nonFactionGuard : unitGuard;
      lines.push(
        `local sp,sw,wi={},{},0 for _,id in ipairs(ids) do local u=UnitDefs[id] if ${swGuard} and not isEx(id) then fillP(sp,u,id,sw) end end shuf(sp)`,
        'local function nxtW(sid) if #sp<2 then return sp[1] end for _=1,#sp do wi=(wi%#sp)+1 if sp[wi].id~=sid then return sp[wi] end end return sp[1] end',
      );
    }
    lines.push(
      `for i=1,${luaSpawnCount} do if #sPool==0 then break end`,
      'local bid=sPool[((i-1)%#sPool)+1] local st=bid:gsub("^scav_",""):gsub("_scav$","")',
      'local a=arch[((i-1)%#arch)+1] local nid="chaos_"..bid:sub(1,14).."_"..i while UnitDefs[nid] do nid=nid.."x" end',
      'local u=dcopy(UnitDefs[bid]) u.maxthisunit=nil u.canattack=true',
      'local cp=T(u.customparams) and u.customparams or {} u.customparams=cp cp.raptorbuildmeta=nil',
      'local hn=cp.i18n_en_humanname local function ok(v) return type(v)=="string" and v~="" and v:lower()~=bid:lower() and v:lower()~=st:lower() end',
      'hn=(ok(hn) and hn) or (nms and (ok(nms[bid]) and nms[bid] or ok(nms[st]) and nms[st])) or (ok(u.humanname) and u.humanname) or (ok(u.name) and u.name) or (ok(u.description) and u.description) or (st:sub(1,1):upper()..st:sub(2))',
      'local nm=a[1].." "..hn u.humanname=nm cp.i18n_en_humanname=nm cp.i18n_en_tooltip=a[1].." chaos variant of "..hn',
      `local oh=P(u.health) and u.health or 100 u.health=cl(oh,a[2]*${domains.durability ? '(lo+rnd()*(hi-lo))' : '1'},1) local hpR=u.health/oh`,
      'if P(u.speed) then u.speed=cl(u.speed,a[4],1,nil,1) elseif P(u.maxvelocity) then u.maxvelocity=cl(u.maxvelocity,a[4],1,nil,1) end',
      'if a[12] then u.stealth=true end',
      'local dSum,dN=0,0',
      'if T(u.weapondefs) then for _,wk in ipairs(wkSort(u.weapondefs)) do local wd=u.weapondefs[wk] if isCombat(wk,wd) then',
      ...(spawnWeaponSwap ? ['if #sp>1 then local pk=nxtW(bid) if pk then wd=dcopy(pk.wd) prepW(u,wd) u.weapondefs[wk]=wd cm(u,wk,pk.m) end end'] : []),
      'local dm,rm=a[3]*(lo+rnd()*(hi-lo)),a[6]*(lo+rnd()*(hi-lo))',
      'if T(wd.damage) then for dk,dv in pairs(wd.damage) do if P(dv) then wd.damage[dk]=cl(dv,dm,1) end end end',
      'for _,f in ipairs({{"range",a[5],40},{"reloadtime",rm,0.05,30,2},{"areaofeffect",a[7],8,512},{"weaponvelocity",a[8],60}}) do local k=f[1] if P(wd[k]) then wd[k]=cl(wd[k],f[2],f[3],f[4],f[5]) end end',
      ...(domains.colorRave ? ['local p=pals[math.floor(rnd()*#pals)+1] wd.rgbcolor=p[1] wd.rgbcolor2=p[2]'] : []),
      ...(domains.soundShuffle ? ['wd.soundstart=snds[math.floor(rnd()*#snds)+1] wd.soundhit=snds[math.floor(rnd()*#snds)+1]'] : []),
      'dSum=dSum+(dm/math.max(0.25,rm)) dN=dN+1 end end end',
      `scC(u,${autoBalanceCost ? 'math.min(4,math.max(0.25,math.sqrt(math.max(0.05,hpR*(dN>0 and dSum/dN or 1)))))' : 'a[9]'})`,
    );
    if (spawnTarget === 'scav' || spawnTarget === 'both') {
      lines.push(
        `if ${spawnDomain === 'sea' ? 'true' : 'not isSea(u)'} then`,
        'local mc=tonumber(u.metalcost) or 0 local tl=tonumber(cp.techlevel) or (mc>=25000 and 1 or (mc>=3000 and 2 or (mc>=450 and 3 or 4)))',
        'local tv=({{75,100,1},{55,95,3},{30,75,5},{5,45,8}})[math.min(4,math.max(1,tl<=4 and (tonumber(cp.techlevel) and 5-tl or tl) or 1))]',
        'cp.scavcustomsquad,cp.scavsquadrarity,cp.scavsquadweight,cp.scavsquadbehavior,cp.scavsquadbehaviorchance,cp.scavsquadbehaviordistance=true,a[11],100,a[10],1,1000',
        'cp.scavsquadminanger,cp.scavsquadmaxanger,cp.scavsquadunitsamount=tv[1],tv[2],tv[3] end',
      );
    }
    if (spawnTarget === 'factory' || spawnTarget === 'both') {
      lines.push('for _,fb in ipairs(ids) do local bo=UnitDefs[fb].buildoptions if T(bo) then for _,bv in ipairs(bo) do if bv==bid or bv==st then bo[#bo+1]=nid break end end end end');
    }
    lines.push('UnitDefs[nid]=u if UnitDefNames then UnitDefNames[nid]=u end end');
  }

  lines.push('end');

  return lines.map(line => line.trim()).filter(Boolean).join('\n');
}

export function buildChaosTweakModule(config = {}, options = {}) {
  const seedStr = String(config.seed || 'editp-chaos').trim() || 'editp-chaos';
  const rawLua = generateChaosLuaModule(config, options);
  return {
    id: CHAOS_MODULE_ID,
    kind: 'defs',
    label: `Chaos Randomizer (${seedStr})`,
    sourceName: 'Mutation Lab',
    originalFieldName: 'tweakdefs',
    rawLua,
    originalPayload: '',
    contentHash: hashSeed(rawLua).toString(16).padStart(8, '0'),
    enabled: true,
    converted: false,
    stage: 'after-editor',
    order: 999,
    attribution: 'Mutation Lab',
    requirements: [],
  };
}

function resolveTierNumber(unit, defaults) {
  const raw = String(unit?.techTier || defaults?.customParams?.techlevel || defaults?.customparams?.techlevel || '1').toLowerCase();
  const match = raw.match(/([1-4])/);
  return match ? Number(match[1]) : 1;
}

function resolveFactoryBuilders(baseId, activeFactoryRosters) {
  if (!activeFactoryRosters || typeof activeFactoryRosters !== 'object') return [];
  const lower = String(baseId || '').toLowerCase();
  const stripped = lower.replace(/^scav_/, '').replace(/_scav$/, '');
  const targets = stripped && stripped !== lower ? [lower, stripped] : [lower];
  const builders = new Set();
  Object.entries(activeFactoryRosters).forEach(([builderId, roster]) => {
    if (!Array.isArray(roster)) return;
    if (roster.some(id => targets.includes(String(id || '').toLowerCase()))) {
      builders.add(builderId.toLowerCase());
    }
  });
  return [...builders].sort();
}

function makeUniqueChaosId(baseId, seedHashHex, usedIds) {
  const stem = String(baseId || 'unit').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16) || 'unit';
  const tag = seedHashHex.slice(0, 3);
  let candidate = `chaos_${stem}_${tag}`.slice(0, 28);
  let counter = 2;
  while (usedIds.has(candidate)) {
    const suffix = `_${counter}`;
    candidate = `chaos_${stem.slice(0, Math.max(4, 22 - tag.length - suffix.length))}_${tag}${suffix}`;
    counter += 1;
  }
  usedIds.add(candidate);
  return candidate;
}

export function generateRandomCustomUnits(allUnitsList, defaultsDb, config = {}, options = {}) {
  const {
    existingClones = [],
    activeFactoryRosters = {},
    soundOptions = null,
    tweaks = {},
    rng: injectedRng = null,
  } = options;

  const seedStr = String(config.seed || 'editp-chaos').trim() || 'editp-chaos';
  const seedHashHex = hashSeed(seedStr).toString(16).padStart(8, '0');
  const rng = injectedRng || createSeededRng(`${seedStr}:spawn`);
  const spawnCount = Math.min(50, Math.max(1, Math.round(Number(config.spawnCount) || 3)));
  const spawnTarget = ['scav', 'factory', 'both', 'none'].includes(config.spawnTarget) ? config.spawnTarget : 'scav';
  const spawnDomain = CHAOS_SPAWN_DOMAINS.some(d => d.id === config.spawnDomain) ? config.spawnDomain : 'auto';
  const spawnWeaponSwap = config.spawnWeaponSwap !== false;
  const spawnMultiWeaponOnly = Boolean(config.spawnMultiWeaponOnly);
  const factionFilter = config.factionFilter || 'all';
  const intensity = config.intensity || 'balanced';
  const [minRatio, maxRatio] = getVolatilityRange(intensity);
  const domains = { ...CHAOS_DEFAULT_DOMAINS, ...(config.domains || {}) };
  const autoBalanceCost = Boolean(config.autoBalanceCost);
  const soundPool = domains.soundShuffle ? buildCuratedSoundPool(soundOptions) : [];

  const usedIds = new Set();
  (allUnitsList || []).forEach(unit => { if (unit?.id) usedIds.add(String(unit.id).toLowerCase()); });
  (existingClones || []).forEach(clone => { if (clone?.newId) usedIds.add(String(clone.newId).toLowerCase()); });

  const candidates = (allUnitsList || [])
    .filter(unit => unit?.id && !unit.isClone && !isUtilityMechanicUnit(unit.id) && !isExcludedSpawnDonor(unit.id, factionFilter))
    .map(unit => ({ unit, defaults: defaultsDb?.[unit.id], domain: classifyUnitDomain(defaultsDb?.[unit.id]) }))
    .filter(({ unit, defaults }) => (
      defaults
      && isPositiveFinite(defaults.health)
      && matchesChaosFaction(unit.id, factionFilter, { tweaks, defaults })
    ))
    .sort((a, b) => String(a.unit.id).localeCompare(String(b.unit.id)));

  const rawCombatCandidates = candidates.filter(({ defaults }) => (
    Array.isArray(defaults.weaponSlots) && defaults.weaponSlots.some(isCombatWeaponSlot)
  ));
  const mobileCombatCandidates = rawCombatCandidates.filter(({ defaults, domain }) => (
    domain !== 'ground' || isPositiveFinite(defaults.maxvelocity)
  ));
  const combatCandidates = (spawnTarget === 'scav' && mobileCombatCandidates.length > 0)
    ? mobileCombatCandidates
    : rawCombatCandidates;
  const multiCandidates = combatCandidates.filter(({ defaults }) => (
    defaults.weaponSlots.filter(isCombatWeaponSlot).length >= 2
  ));
  const baseDonorList = (spawnMultiWeaponOnly && multiCandidates.length > 0)
    ? multiCandidates
    : (combatCandidates.length > 0 ? combatCandidates : candidates);

  const gDonors = shuffleInPlace(baseDonorList.filter(x => x.domain === 'ground'), rng);
  const aDonors = shuffleInPlace(baseDonorList.filter(x => x.domain === 'air'), rng);
  const nDonors = shuffleInPlace(baseDonorList.filter(x => x.domain === 'sea'), rng);
  const shuffledDonors = interleaveByDomain(gDonors, aDonors, nDonors, spawnDomain, spawnTarget);

  if (shuffledDonors.length === 0) {
    return { clones: [], tweaksByUnitId: {}, previewUnits: [], estimatedBase64Chars: 0 };
  }

  const weaponPool = [];
  combatCandidates.forEach(({ unit, defaults }) => {
    defaults.weaponSlots.forEach(slot => {
      if (!isSwappableWeaponSlot(slot)) return;
      const defKey = String(slot.defKey || slot.def || '').toLowerCase();
      if (!defKey) return;
      weaponPool.push({ sourceUnitId: unit.id, sourceWeaponDefKey: defKey, slot });
    });
  });

  const clones = [];
  const tweaksByUnitId = {};
  const previewUnits = [];

  for (let i = 0; i < spawnCount; i += 1) {
    const { unit, defaults, domain } = shuffledDonors[i % shuffledDonors.length];
    const archetype = CHAOS_UNIT_ARCHETYPES[Math.floor(rng() * CHAOS_UNIT_ARCHETYPES.length)] || CHAOS_UNIT_ARCHETYPES[0];
    const newId = makeUniqueChaosId(unit.id, seedHashHex, usedIds);
    const displayName = `${archetype.label} ${unit.name || unit.id}`;
    const weaponSwaps = {};
    const sourceCombatSlots = (defaults.weaponSlots || []).filter(isCombatWeaponSlot);
    const activeSlots = [];
    const swapLabels = [];

    sourceCombatSlots.forEach(srcSlot => {
      if (spawnWeaponSwap && weaponPool.length > 1) {
        const altPool = weaponPool.filter(entry => entry.sourceUnitId !== unit.id);
        const pickPool = altPool.length > 0 ? altPool : weaponPool;
        const picked = pickPool[Math.floor(rng() * pickPool.length)];
        if (picked) {
          weaponSwaps[String(srcSlot.slot)] = {
            sourceUnitId: picked.sourceUnitId,
            sourceWeaponDefKey: picked.sourceWeaponDefKey,
          };
          activeSlots.push({ ...picked.slot, slot: srcSlot.slot });
          swapLabels.push(`${picked.sourceWeaponDefKey} (${picked.sourceUnitId})`);
          return;
        }
      }
      activeSlots.push(srcSlot);
    });
    const swapSummary = swapLabels.length > 1
      ? `${swapLabels.length} swaps: ${swapLabels.join(', ')}`
      : (swapLabels[0] || '');

    const patch = {};
    const healthBefore = Number(defaults.health);
    const hpRatio = (domains.durability ? sampleRatio(rng, minRatio, maxRatio) : 1) * archetype.hp;
    const healthAfter = clampAndRound(healthBefore * hpRatio, { min: 1, decimals: 0 });
    patch.health = healthAfter;

    if (domains.mobility && isPositiveFinite(defaults.maxvelocity)) {
      patch.maxvelocity = clampAndRound(
        Number(defaults.maxvelocity) * archetype.speed * sampleRatio(rng, minRatio, maxRatio),
        { min: 1, decimals: 1 },
      );
    }

    let dpsRatioSum = 0;
    let dpsRatioCount = 0;
    let damageAfter = null;
    activeSlots.forEach(activeSlot => {
      const slotNum = activeSlot.slot || 1;
      const prefix = `weapon_slot_${slotNum}_`;
      if (domains.weapons) {
        const dmgMult = archetype.dmg * sampleRatio(rng, minRatio, maxRatio);
        const relMult = archetype.reload * sampleRatio(rng, minRatio, maxRatio);
        if (isPositiveFinite(activeSlot.damage)) {
          const slotDmg = clampAndRound(Number(activeSlot.damage) * dmgMult, { min: 1, decimals: 0 });
          patch[`${prefix}damage`] = slotDmg;
          if (damageAfter === null) damageAfter = slotDmg;
        }
        if (isPositiveFinite(activeSlot.range)) {
          patch[`${prefix}range`] = clampAndRound(Number(activeSlot.range) * archetype.range * sampleRatio(rng, minRatio, maxRatio), { min: 40, decimals: 0 });
        }
        if (isPositiveFinite(activeSlot.reload)) {
          patch[`${prefix}reload`] = clampAndRound(Number(activeSlot.reload) * relMult, { min: 0.05, max: 30, decimals: 2 });
        }
        const vel = activeSlot.velocity ?? activeSlot.weaponvelocity;
        if (isPositiveFinite(vel)) {
          patch[`${prefix}velocity`] = clampAndRound(Number(vel) * archetype.vel * sampleRatio(rng, minRatio, maxRatio), { min: 60, decimals: 0 });
        }
        const aoe = activeSlot.aoe ?? activeSlot.areaofeffect;
        if (isPositiveFinite(aoe)) {
          patch[`${prefix}aoe`] = clampAndRound(Number(aoe) * archetype.aoe * sampleRatio(rng, minRatio, maxRatio), { min: 8, max: 512, decimals: 0 });
        }
        dpsRatioSum += dmgMult / Math.max(0.25, relMult);
        dpsRatioCount += 1;
      } else if (damageAfter === null && isPositiveFinite(activeSlot.damage)) {
        damageAfter = Number(activeSlot.damage);
      }
      if (domains.colorRave) {
        const palette = CHAOS_COLOR_PALETTES[Math.floor(rng() * CHAOS_COLOR_PALETTES.length)];
        if (palette) {
          patch[`${prefix}rgbcolor`] = palette.primary;
          patch[`${prefix}rgbcolor2`] = palette.secondary;
        }
      }
      if (domains.soundShuffle && soundPool.length > 0) {
        patch[`${prefix}soundstart`] = soundPool[Math.floor(rng() * soundPool.length)];
        patch[`${prefix}soundhit`] = soundPool[Math.floor(rng() * soundPool.length)];
      }
    });
    const dpsRatio = dpsRatioCount > 0 ? dpsRatioSum / dpsRatioCount : (archetype.dmg / Math.max(0.25, archetype.reload));

    const costScale = autoBalanceCost
      ? Math.min(4, Math.max(0.25, Math.sqrt(Math.max(0.05, (healthAfter / healthBefore) * dpsRatio))))
      : archetype.cost;
    if (isPositiveFinite(defaults.metalcost)) {
      patch.metalcost = clampAndRound(Number(defaults.metalcost) * costScale, { min: 1, decimals: 0 });
    }
    if (isPositiveFinite(defaults.energycost)) {
      patch.energycost = clampAndRound(Number(defaults.energycost) * costScale, { min: 1, decimals: 0 });
    }
    if (isPositiveFinite(defaults.buildtime)) {
      patch.buildtime = clampAndRound(Number(defaults.buildtime) * costScale, { min: 10, decimals: 0 });
    }

    if (archetype.stealth) {
      patch.stealth = true;
    }

    const tier = resolveTierNumber(unit, defaults);
    const inScavWaves = (spawnTarget === 'scav' || spawnTarget === 'both') && (domain !== 'sea' || spawnDomain === 'sea');
    const angerBands = { 1: [5, 45], 2: [30, 75], 3: [55, 95], 4: [75, 100] };
    const squadCounts = { 1: 8, 2: 5, 3: 3, 4: 1 };
    const [minAnger, maxAnger] = angerBands[tier] || angerBands[1];
    if (inScavWaves) {
      patch['customparams.scavcustomsquad'] = true;
      patch['customparams.scavsquadrarity'] = archetype.rarity || 'basic';
      patch['customparams.scavsquadminanger'] = minAnger;
      patch['customparams.scavsquadmaxanger'] = maxAnger;
      patch['customparams.scavsquadweight'] = 100;
      patch['customparams.scavsquadunitsamount'] = squadCounts[tier] || 4;
      patch['customparams.scavsquadbehavior'] = archetype.behavior || 'berserk';
      patch['customparams.scavsquadbehaviorchance'] = 1;
      patch['customparams.scavsquadbehaviordistance'] = 1000;
    }

    const builderIds = (spawnTarget === 'factory' || spawnTarget === 'both')
      ? resolveFactoryBuilders(unit.id, activeFactoryRosters)
      : [];

    const description = `${archetype.label} variant of ${unit.name || unit.id}${swapSummary ? ` · Weapon: ${swapSummary}` : ''} (Seed: ${seedStr})`;
    clones.push({
      baseId: unit.id,
      newId,
      name: displayName,
      description,
      builderIds,
      weaponSwaps,
    });
    tweaksByUnitId[newId] = patch;
    previewUnits.push({
      newId,
      baseId: unit.id,
      baseName: unit.name || unit.id,
      name: displayName,
      archetype: archetype.label,
      domain: domain === 'air' ? 'Air' : domain === 'sea' ? 'Sea' : 'Ground',
      swapSummary,
      healthBefore,
      healthAfter,
      damageAfter,
      weaponCount: activeSlots.length,
      builderCount: builderIds.length,
      inScavWaves,
      angerBand: inScavWaves ? `${minAnger}–${maxAnger}` : '',
    });
  }

  const estimatedRaw = clones.length * 140 + Object.values(tweaksByUnitId).reduce(
    (sum, p) => sum + Object.entries(p).reduce((s, [k, v]) => s + k.length + String(v).length + 6, 0),
    0,
  );
  return {
    clones,
    tweaksByUnitId,
    previewUnits,
    estimatedBase64Chars: Math.ceil(estimatedRaw / 3) * 4,
  };
}
