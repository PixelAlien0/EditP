export const GLOBAL_RULES_BEGIN = '-- EDITP_GLOBAL_RULES_BEGIN';
export const GLOBAL_RULES_END = '-- EDITP_GLOBAL_RULES_END';

export const GLOBAL_RULE_FILTERS = Object.freeze([
  { id: 'all', label: 'All units' },
  { id: 'faction', label: 'Faction' },
  { id: 'techlevel', label: 'Tech tier' },
  { id: 'prefix', label: 'ID prefix' },
  { id: 'tag', label: 'Unit class' },
]);

export const GLOBAL_RULE_FACTION_OPTIONS = Object.freeze([
  { value: 'arm', label: 'Armada (arm)' },
  { value: 'cor', label: 'Cortex (cor)' },
  { value: 'leg', label: 'Legion (leg)' },
  { value: 'scav', label: 'Scavengers (scav_)' },
  { value: 'raptor', label: 'Raptors (raptor)' },
]);

export const GLOBAL_RULE_TECH_OPTIONS = Object.freeze([
  { value: '1', label: 'Tier 1' },
  { value: '2', label: 'Tier 2' },
  { value: '3', label: 'Tier 3' },
  { value: '4', label: 'Tier 4' },
]);

export const GLOBAL_RULE_TAG_OPTIONS = Object.freeze([
  { value: 'bots', label: 'Bots' },
  { value: 'vehicles', label: 'Vehicles' },
  { value: 'aircraft', label: 'Aircraft' },
  { value: 'ships', label: 'Ships & subs' },
  { value: 'hover', label: 'Hovercraft' },
  { value: 'buildings', label: 'Buildings' },
  { value: 'armed', label: 'Armed units' },
]);

export const GLOBAL_RULE_TARGETS = Object.freeze([
  { id: 'health', label: 'Health (HP)', scope: 'unit', field: 'health', min: 1 },
  { id: 'metalcost', label: 'Metal cost', scope: 'unit', field: 'metalcost', min: 1 },
  { id: 'energycost', label: 'Energy cost', scope: 'unit', field: 'energycost', min: 1 },
  { id: 'buildtime', label: 'Build time', scope: 'unit', field: 'buildtime', min: 1 },
  { id: 'speed', label: 'Max speed', scope: 'unit', field: 'speed', min: 0 },
  { id: 'sightdistance', label: 'Sight range', scope: 'unit', field: 'sightdistance', min: 0 },
  { id: 'weapon_damage', label: 'Weapon damage', scope: 'weapon', field: 'damage', min: 0 },
  { id: 'weapon_range', label: 'Weapon range', scope: 'weapon', field: 'range', min: 0 },
  { id: 'weapon_reload', label: 'Weapon reload (s)', scope: 'weapon', field: 'reloadtime', min: 0.05 },
]);

export const GLOBAL_RULE_OPERATIONS = Object.freeze([
  { id: 'multiply', label: 'Multiply (×)' },
  { id: 'add', label: 'Add (+)' },
  { id: 'set', label: 'Set (=)' },
]);

export const GLOBAL_RULE_PRESETS = Object.freeze([
  {
    label: 'All T2 units ×1.5 HP',
    filterScope: 'techlevel',
    filterValue: '2',
    target: 'health',
    operation: 'multiply',
    value: 1.5,
  },
  {
    label: 'Scavengers +25% speed',
    filterScope: 'faction',
    filterValue: 'scav',
    target: 'speed',
    operation: 'multiply',
    value: 1.25,
  },
  {
    label: 'Global weapon range ×1.2',
    filterScope: 'all',
    filterValue: '',
    target: 'weapon_range',
    operation: 'multiply',
    value: 1.2,
  },
  {
    label: 'Half build times',
    filterScope: 'all',
    filterValue: '',
    target: 'buildtime',
    operation: 'multiply',
    value: 0.5,
  },
]);

const VALID_FILTERS = new Set(GLOBAL_RULE_FILTERS.map(item => item.id));
const VALID_TARGETS = new Set(GLOBAL_RULE_TARGETS.map(item => item.id));
const VALID_OPERATIONS = new Set(GLOBAL_RULE_OPERATIONS.map(item => item.id));
const TARGET_BY_ID = new Map(GLOBAL_RULE_TARGETS.map(item => [item.id, item]));

export function createGlobalRule(overrides = {}) {
  const id = String(overrides.id || `rule_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
  const filterScope = VALID_FILTERS.has(overrides.filterScope) ? overrides.filterScope : 'all';
  const target = VALID_TARGETS.has(overrides.target) ? overrides.target : 'health';
  const operation = VALID_OPERATIONS.has(overrides.operation) ? overrides.operation : 'multiply';
  const numeric = Number(overrides.value);
  return {
    id,
    enabled: overrides.enabled !== false,
    label: String(overrides.label || '').trim().slice(0, 120),
    filterScope,
    filterValue: String(overrides.filterValue ?? (filterScope === 'faction' ? 'arm' : filterScope === 'techlevel' ? '2' : filterScope === 'tag' ? 'bots' : '')).trim().toLowerCase().slice(0, 64),
    target,
    operation,
    value: Number.isFinite(numeric) ? numeric : (operation === 'multiply' ? 1 : 0),
  };
}

export function normalizeGlobalRules(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const result = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rule = createGlobalRule(entry);
    if (!VALID_FILTERS.has(rule.filterScope) || !VALID_TARGETS.has(rule.target) || !VALID_OPERATIONS.has(rule.operation)) continue;
    if (seen.has(rule.id)) continue;
    seen.add(rule.id);
    result.push(rule);
    if (result.length >= 100) break;
  }
  return result;
}

function unitMatchesGlobalRule(rule, unit) {
  const scope = rule.filterScope;
  const raw = String(rule.filterValue || '').trim().toLowerCase();
  const id = String(unit?.id || '').toLowerCase();
  const tags = Array.isArray(unit?.tags) ? unit.tags.map(tag => String(tag).toLowerCase()) : [];
  if (scope === 'all') return true;
  if (scope === 'faction') {
    if (raw === 'scav') return id.startsWith('scav_') || id.includes('scavenger');
    if (raw === 'raptor') return id.startsWith('raptor');
    return Boolean(raw) && id.startsWith(raw) && !id.startsWith('scav_');
  }
  if (scope === 'techlevel') {
    const targetTier = Number.parseInt(raw, 10);
    const unitTierTag = tags.find(tag => /^t[1-4]$/.test(tag));
    const unitTier = unitTierTag ? Number.parseInt(unitTierTag.slice(1), 10) : 1;
    return Number.isFinite(targetTier) && unitTier === targetTier;
  }
  if (scope === 'prefix') {
    return Boolean(raw) && id.startsWith(raw);
  }
  if (scope === 'tag') {
    if (raw === 'hover') return tags.includes('hovercraft') || tags.includes('hover');
    if (raw === 'armed') return (unit?.weaponCount ?? 0) > 0 || !tags.includes('buildings');
    return tags.includes(raw);
  }
  return false;
}

export function evaluateGlobalRuleMatches(rule, units = []) {
  if (!rule || !Array.isArray(units)) return 0;
  let count = 0;
  for (const unit of units) {
    if (unitMatchesGlobalRule(rule, unit)) count += 1;
  }
  return count;
}

export function getGlobalRuleSampleMatches(rule, units = [], limit = 5) {
  if (!rule || !Array.isArray(units)) return { count: 0, samples: [] };
  let count = 0;
  const samples = [];
  for (const unit of units) {
    if (!unitMatchesGlobalRule(rule, unit)) continue;
    count += 1;
    if (samples.length < limit) {
      samples.push(unit.name || unit.id);
    }
  }
  return { count, samples };
}

function formatLuaCondition(rule) {
  const scope = rule.filterScope;
  const raw = String(rule.filterValue || '').trim().toLowerCase();
  if (scope === 'all') return 'true';
  if (scope === 'faction') {
    if (raw === 'scav') return '(id:sub(1,5)=="scav_" or id:find("scavenger",1,true)~=nil)';
    if (raw === 'raptor') return 'id:sub(1,6)=="raptor"';
    if (!raw) return 'false';
    return `(id:sub(1,${raw.length})==${JSON.stringify(raw)} and id:sub(1,5)~="scav_")`;
  }
  if (scope === 'techlevel') {
    const tier = Number.parseInt(raw, 10);
    if (!Number.isFinite(tier)) return 'false';
    return `(tonumber(u.customparams and u.customparams.techlevel) or 1)==${tier}`;
  }
  if (scope === 'prefix') {
    if (!raw) return 'false';
    return `id:sub(1,${raw.length})==${JSON.stringify(raw)}`;
  }
  if (scope === 'tag') {
    if (raw === 'bots') return '(u.movementclass and u.movementclass:find("BOT",1,true)~=nil)';
    if (raw === 'vehicles') return '(u.movementclass and u.movementclass:find("TANK",1,true)~=nil)';
    if (raw === 'aircraft') return '(u.canfly==true)';
    if (raw === 'ships') return '(u.movementclass and (u.movementclass:find("BOAT",1,true)~=nil or u.movementclass:find("UBOAT",1,true)~=nil))';
    if (raw === 'hover') return '(u.movementclass and u.movementclass:find("HOVER",1,true)~=nil)';
    if (raw === 'buildings') return '((tonumber(u.speed or u.maxvelocity) or 0)==0 and not u.canfly)';
    if (raw === 'armed') return '(type(u.weapondefs)=="table" and next(u.weapondefs)~=nil)';
  }
  return 'false';
}

function formatNumericExpr(currentExpr, operation, value, min) {
  const num = Number(value);
  const safeNum = Number.isFinite(num) ? num : (operation === 'multiply' ? 1 : 0);
  const rawExpr = operation === 'multiply'
    ? `(${currentExpr})*${safeNum}`
    : operation === 'add'
      ? `(${currentExpr})+${safeNum}`
      : `${safeNum}`;
  return `math.max(${min},${rawExpr})`;
}

export function generateGlobalRulesBlockLua(rules = [], options = {}) {
  const compact = Boolean(options?.compactLuaFormatting);
  const active = normalizeGlobalRules(rules).filter(rule => rule.enabled && Number.isFinite(Number(rule.value)));
  if (active.length === 0) return '';

  const statements = active.map(rule => {
    const target = TARGET_BY_ID.get(rule.target);
    if (!target) return '';
    const cond = formatLuaCondition(rule);
    if (cond === 'false') return '';
    const pad = compact ? '' : '    ';
    if (target.scope === 'unit') {
      const readExpr = target.field === 'speed' ? '(u.speed or u.maxvelocity)' : `u.${target.field}`;
      const expr = formatNumericExpr(readExpr, rule.operation, rule.value, target.min);
      const assign = target.field === 'speed'
        ? `if type(${readExpr})=="number" then u.speed=${expr} end`
        : `if type(${readExpr})=="number" then u.${target.field}=${expr} end`;
      return `${pad}if ${cond} then ${assign} end`;
    }
    if (target.field === 'damage') {
      const expr = formatNumericExpr('dv', rule.operation, rule.value, target.min);
      return `${pad}if ${cond} and type(u.weapondefs)=="table" then for _,wd in pairs(u.weapondefs) do if type(wd)=="table" and type(wd.damage)=="table" then for dk,dv in pairs(wd.damage) do if type(dv)=="number" then wd.damage[dk]=${expr} end end end end end`;
    }
    const expr = formatNumericExpr(`wd.${target.field}`, rule.operation, rule.value, target.min);
    return `${pad}if ${cond} and type(u.weapondefs)=="table" then for _,wd in pairs(u.weapondefs) do if type(wd)=="table" and type(wd.${target.field})=="number" then wd.${target.field}=${expr} end end end`;
  }).filter(Boolean);

  if (statements.length === 0) return '';
  if (compact) {
    return `${GLOBAL_RULES_BEGIN}\ndo if UnitDefs then for id,u in pairs(UnitDefs) do if type(u)=="table" then ${statements.join(' ')} end end end end\n${GLOBAL_RULES_END}`;
  }
  return `${GLOBAL_RULES_BEGIN}
do
  if UnitDefs then
    for id, u in pairs(UnitDefs) do
      if type(u) == "table" then
${statements.join('\n')}
      end
    end
  end
end
${GLOBAL_RULES_END}`;
}
