import discovery from '../data/custom-parameter-discovery.json' with { type: 'json' };
import { WEAPON_PARAMETER_CATALOG } from './weaponParameters.js';
import { GADGET_CONTRACT_REGISTRY } from './gadgetContracts.js';
import {
  buildCustomParameterPromotion,
  CUSTOM_PARAMETER_RUNTIME_EVIDENCE,
} from './customParameterPromotion.js';
import { normalizeCustomParameterKey } from './customParameterKey.js';

export { CUSTOM_PARAMETER_KEY_PATTERN, isValidCustomParameterKey, normalizeCustomParameterKey } from './customParameterKey.js';

export const CUSTOM_PARAMETER_REGISTRY_VERSION = 2;

const curatedUnitParameters = [
  {
    key: 'armordef', label: 'Armor Profile', type: 'string', owner: 'Tweak-defined armor contract', maturity: 'stable',
    description: 'Assigns this unit to a tweak-defined armor profile. Weapons can then provide a matching damage.<profile> value.',
    inputHint: 'Use a lowercase identifier such as space, orbital, or superheavy. Pair it with Damage vs Profile on at least one weapon.'
  },
  {
    key: 'restrictions_exclusion', label: 'Restriction Exclusion', type: 'string', owner: 'BAR gadget', maturity: 'stable',
    description: 'Exempts this unit from a named BAR unit-restriction group, for example _noantinuke_.'
  },
  {
    key: 'crashable', label: 'Crashable', type: 'boolean', owner: 'BAR gadget', maturity: 'stable',
    description: 'Controls whether BAR aircraft-crash handling may turn the unit into a crashing wreck.'
  },
  {
    key: 'fall_damage_multiplier', label: 'Fall Damage Multiplier', type: 'number', owner: 'BAR gadget', maturity: 'stable', min: 0,
    description: 'Multiplies damage applied by BAR fall-impact handling. Zero disables that additional damage.'
  },
  {
    key: 'water_fall_damage_multiplier', label: 'Water Fall Damage Multiplier', type: 'number', owner: 'BAR gadget', maturity: 'stable', min: 0,
    description: 'Multiplies BAR fall-impact damage when the landing occurs in water.'
  },
  {
    key: 'unitgroup', label: 'Unit Group', type: 'string', owner: 'BAR convention', maturity: 'stable',
    description: 'BAR role classification used by UI, targeting, restrictions, and supporting gadgets.'
  },
  {
    key: 'energyconv_capacity', label: 'Energy Conversion Capacity', type: 'number', owner: 'BAR gadget', maturity: 'stable', min: 0,
    description: 'Maximum energy throughput offered to BAR\'s energy-conversion gadget during each conversion interval.'
  },
  {
    key: 'energyconv_efficiency', label: 'Energy Conversion Efficiency', type: 'number', owner: 'BAR gadget', maturity: 'stable', min: 0,
    description: 'Metal returned per unit of energy consumed by BAR\'s energy-conversion gadget.'
  },
  {
    key: 'editp_prerequisite_units', label: 'Required Unit Types', type: 'string', owner: 'BAR EditP runtime gadget', maturity: 'experimental', capabilities: ['external-package', 'editor-generated', 'experimental'],
    description: 'UnitDef IDs that the builder team must own as finished units before this unit may be constructed. The BAR EditP prerequisite gadget must be installed in the loaded game or mod package.',
    inputHint: 'Select one or more UnitDefs. All are required by default; use Prerequisite Mode to allow any one of them.',
    editor: { kind: 'reference-list', referenceType: 'unit' }
  },
  {
    key: 'editp_prerequisite_mode', label: 'Prerequisite Mode', type: 'string', owner: 'BAR EditP runtime gadget', maturity: 'experimental', capabilities: ['external-package', 'editor-generated', 'experimental'],
    description: 'Controls whether construction requires every listed UnitDef or any one listed UnitDef.',
    inputHint: 'All requires every listed type. Any unlocks after at least one listed type is finished.',
    acceptedValues: ['all', 'any']
  },
  {
    key: 'editp_prerequisite_persistent', label: 'Keep Prerequisite Unlocked', type: 'boolean', owner: 'BAR EditP runtime gadget', maturity: 'experimental', capabilities: ['external-package', 'editor-generated', 'experimental'],
    description: 'Keeps the unit unlocked for a team after its prerequisite was satisfied once. When disabled, losing the prerequisite units locks construction again.',
    inputHint: 'Disabled is the strict live-ownership rule. Enabled turns the prerequisite into a permanent team unlock.'
  },
  {
    key: 'ignore_noair', label: 'Ignore No-Air Restriction', type: 'boolean', owner: 'Package-specific', maturity: 'external',
    description: 'Package convention for bypassing a no-air restriction. It requires code that explicitly reads the key.'
  },
  {
    key: 'attacksafetydistance', label: 'Attack Safety Distance', type: 'number', owner: 'BAR gadget', maturity: 'stable', min: 0, unit: 'elmos',
    description: 'Minimum safety distance used by BAR attack behavior for units whose own attack may be dangerous.'
  },
  {
    key: 'overrange_distance', label: 'Overrange Distance', type: 'number', owner: 'BAR gadget', maturity: 'stable', min: 0, unit: 'elmos',
    description: 'Extra distance consumed by BAR overrange projectile behavior. This does not replace the WeaponDef range.'
  },
  {
    key: 'paralyzemultiplier', label: 'Paralyze Multiplier', type: 'number', owner: 'BAR gadget', maturity: 'stable', min: 0,
    description: 'BAR-specific multiplier for paralysis received or applied by supporting EMP logic.'
  },
  {
    key: 'removestop', label: 'Remove Stop Command', type: 'boolean', owner: 'BAR UI convention', maturity: 'stable',
    description: 'Asks BAR command UI logic to hide the Stop command for this unit.'
  },
  {
    key: 'maxrange', label: 'Reported Maximum Range', type: 'number', owner: 'BAR UI convention', maturity: 'stable', min: 0, unit: 'elmos',
    description: 'Range hint used by BAR presentation and supporting logic. It does not change a WeaponDef range by itself.'
  },
  {
    key: 'scavcustomsquad', label: 'Scavenger Squad Candidate', type: 'boolean', owner: 'BAR Scavenger system', maturity: 'stable',
    description: 'Registers this UnitDef with BAR\'s custom Scavenger squad loader. Leave it enabled for the remaining profile fields to be read.',
    inputHint: 'Enabled includes the unit in Scavenger squad generation; Disabled ignores this profile.'
  },
  {
    key: 'scavsquadunitsamount', label: 'Scavenger Squad Amount', type: 'number', owner: 'BAR Scavenger system', maturity: 'stable', min: 1, step: 1,
    description: 'Maximum number of copies of this UnitDef placed in the squad when this entry is selected.',
    inputHint: 'Enter a whole number of 1 or more. Example: 6 creates a six-unit squad. BAR defaults to 1 when omitted.'
  },
  {
    key: 'scavsquadminanger', label: 'Scavenger Minimum Anger', type: 'number', owner: 'BAR Scavenger system', maturity: 'stable', min: 0, step: 1,
    description: 'Minimum Scavenger tech/anger percentage required before this squad may enter the spawn pool.',
    inputHint: 'Enter a whole percentage such as 15, 30, or 55. Lower values allow the unit to appear earlier. BAR defaults to 0.'
  },
  {
    key: 'scavsquadmaxanger', label: 'Scavenger Maximum Anger', type: 'number', owner: 'BAR Scavenger system', maturity: 'stable', min: 0, step: 1,
    description: 'Maximum Scavenger tech/anger percentage at which this squad remains eligible for selection.',
    inputHint: 'Enter a whole percentage greater than or equal to Minimum Anger. Values above 100 can keep it available into scaled or endless progression. BAR defaults to 999.'
  },
  {
    key: 'scavsquadweight', label: 'Scavenger Selection Weight', type: 'number', owner: 'BAR Scavenger system', maturity: 'stable', min: 1, step: 1,
    description: 'Relative selection weight compared with other eligible squads in the same pool; it is not a direct percentage chance.',
    inputHint: 'Enter a whole number of 1 or more. A weight of 200 is picked roughly twice as often as a comparable weight of 100. BAR defaults to 1.'
  },
  {
    key: 'scavsquadrarity', label: 'Scavenger Rarity', type: 'string', owner: 'BAR Scavenger system', maturity: 'stable',
    description: 'Chooses which Scavenger spawn pool receives this squad. Basic squads are repeatable cannon fodder; special squads are more specialized encounters.',
    inputHint: 'Enter exactly basic or special. BAR treats a missing or unrecognized value as special.',
    acceptedValues: ['basic', 'special']
  },
  {
    key: 'scavsquadbehavior', label: 'Scavenger Squad Behavior', type: 'string', owner: 'BAR Scavenger system', maturity: 'stable',
    description: 'Assigns BAR\'s optional behavior package to the spawned squad. Raider is the neutral/default role and adds no extra behavior.',
    inputHint: 'Enter exactly raider, berserk, skirmisher, healer, artillery, or kamikaze. Invalid text adds no recognized behavior.',
    acceptedValues: ['raider', 'berserk', 'skirmisher', 'healer', 'artillery', 'kamikaze']
  },
  {
    key: 'scavsquadbehaviordistance', label: 'Scavenger Behavior Distance', type: 'number', owner: 'BAR Scavenger system', maturity: 'stable', min: 0, unit: 'elmos',
    description: 'Range at which the selected behavior reacts. It is generally a retreat or spacing distance; for berserk and kamikaze it acts as an engagement range.',
    inputHint: 'Enter a map distance such as 500, 1000, or 2000. BAR defaults to 2000 for berserk and commonly 500 for the other active behaviors.'
  },
  {
    key: 'scavsquadbehaviorchance', label: 'Scavenger Behavior Chance', type: 'number', owner: 'BAR Scavenger system', maturity: 'stable', min: 0, max: 1,
    description: 'Controls how readily the behavior reacts when its trigger conditions are met.',
    inputHint: 'Enter a decimal from 0 to 1: 0 never reacts, 0.5 reacts at half sensitivity, and 1 always reacts. BAR behavior-specific defaults range from 0.1 to 1.'
  },
  {
    key: 'deactivate_time', label: 'Jammer Deactivate Time', type: 'number', owner: 'BAR gadget', maturity: 'stable', min: 0, unit: 's',
    description: 'Seconds a radar jammer remains tracked while deactivating in BAR\'s unit_jammed_fix gadget. Defaults to 8 seconds when omitted.'
  },
  {
    key: 'eaterboss', label: 'Devouring Boss', type: 'boolean', owner: 'BAR PvE gadget', maturity: 'stable',
    description: 'Marks a PvE boss UnitDef as eligible for the pve_boss_devour gadget.'
  },
  {
    key: 'istorpedobomber', label: 'Torpedo Bomber Behavior', type: 'boolean', owner: 'BAR gadget', maturity: 'stable',
    description: 'Marks an aircraft as a torpedo bomber for BAR\'s cmd_bomber_attack_building_ground command handling.'
  },
  {
    key: 'not_counted', label: 'Excluded from Game-End Count', type: 'boolean', owner: 'BAR gadget', maturity: 'stable',
    description: 'Excludes hidden or helper units (such as vision_grant) from victory/defeat unit counts in game_end.lua.'
  },
  {
    key: 'not_drawn', label: 'Excluded from GL4 Unit Tracker', type: 'boolean', owner: 'BAR UI convention', maturity: 'stable',
    description: 'Skips rendering hidden or helper units (such as vision_grant) in api_unit_tracker_gl4.lua.'
  },
  {
    key: 'ownstagger', label: 'Owns Boss Stagger State', type: 'boolean', owner: 'BAR Scavenger system', maturity: 'stable',
    description: 'Signals that a Scavenger boss manages its own stagger cycle rather than using scav_spawner_defense defaults.'
  },
  {
    key: 'shield_emit_height', label: 'Shield Emit Height', type: 'number', owner: 'BAR gadget', maturity: 'stable', unit: 'elmos',
    description: 'Vertical Y offset applied to the rendered shield center in gfx_unit_shield_effects.lua.'
  }
];

function titleFromKey(key) {
  return String(key || '')
    .split('_')
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function inferredType(observation) {
  const discoveredType = observation?.valueDiscovery?.inferredType;
  if (['boolean', 'number', 'string'].includes(discoveredType)) return discoveredType;
  const types = new Set(observation?.valueTypes || []);
  if (types.size === 1 && types.has('boolean')) return 'boolean';
  if (types.size === 1 && types.has('number')) return 'number';
  return 'string';
}

function freezeValueDiscovery(valueDiscovery) {
  if (!valueDiscovery) return null;
  return Object.freeze({
    ...valueDiscovery,
    enumCandidates: Object.freeze([...(valueDiscovery.enumCandidates || [])]),
    comparisonValues: Object.freeze([...(valueDiscovery.comparisonValues || [])]),
    defaultCandidates: Object.freeze([...(valueDiscovery.defaultCandidates || [])]),
    numericRange: valueDiscovery.numericRange
      ? Object.freeze({ ...valueDiscovery.numericRange })
      : null,
  });
}

function observationMap(scope) {
  return new Map((discovery.parameters?.[scope] || []).map(parameter => [parameter.key, parameter]));
}

function consumerOnlyMap(scope) {
  return new Map((discovery.consumerOnly || [])
    .filter(parameter => parameter.scope === scope)
    .map(parameter => [parameter.key, parameter]));
}

const unitObservations = observationMap('unit');
const weaponObservations = observationMap('weapon');
const unitConsumerOnly = consumerOnlyMap('unit');
const weaponConsumerOnly = consumerOnlyMap('weapon');

const contractByParameter = new Map();
for (const contract of GADGET_CONTRACT_REGISTRY) {
  for (const contractKey of contract.triggerKeys || []) {
    const key = String(contractKey).replace(/^customparams\./, '').toLowerCase();
    const id = `${contract.scope}:${key}`;
    if (!contractByParameter.has(id)) contractByParameter.set(id, []);
    contractByParameter.get(id).push(contract);
  }
}

function enrichDefinition(definition, scope, observation) {
  const observed = Boolean(observation && observation.declared !== false);
  const contracts = contractByParameter.get(`${scope}:${definition.key}`) || [];
  const valueDiscovery = freezeValueDiscovery(observation?.valueDiscovery);
  const consumerEvidence = Object.freeze((observation?.consumerEvidence || []).map(item => Object.freeze({
    ...item,
  })));
  const consumerValueEvidence = Object.freeze((observation?.consumerValueEvidence || []).map(item => Object.freeze({
    ...item,
  })));
  const suggestedValues = definition.acceptedValues?.length
    ? []
    : (valueDiscovery?.enumCandidates || []).filter(value => String(value).trim()).slice(0, 24);
  const reviewed = Boolean(definition.reviewed || definition.curated || definition.editorSupported || contracts.length);
  const documented = Boolean(definition.documented || definition.curated || definition.editorSupported);
  const editorSupported = Boolean(definition.editorSupported);
  const runtimeFixtureIds = CUSTOM_PARAMETER_RUNTIME_EVIDENCE[definition.key] || [];
  const promotion = buildCustomParameterPromotion({
    observed,
    reviewed,
    documented,
    editorSupported,
    runtimeFixtureIds,
    evidence: contracts.map(contract => ({
      kind: 'consumer',
      label: contract.label,
      contractId: contract.id,
      sourcePath: contract.source.path,
    })).concat(consumerEvidence.map(item => ({
      kind: 'consumer-discovery',
      label: `${item.layer}: ${item.path}`,
      sourcePath: item.path,
      confidence: item.confidence,
    }))),
  });
  return Object.freeze({
    ...definition,
    id: `${scope}:${definition.key}`,
    scope,
    path: `customparams.${definition.key}`,
    status: promotion.id,
    promotion,
    contractIds: Object.freeze(contracts.map(contract => contract.id)),
    capabilities: Object.freeze([...new Set([
      ...(definition.capabilities || [
        definition.owner === 'Package-specific' ? 'external-package' : 'bar-data',
      ]),
      ...(consumerEvidence.length > 0 ? ['bar-consumer-discovered'] : []),
    ])]),
    sourceCommit: discovery.sourceCommit,
    observed,
    occurrences: observation?.occurrences || 0,
    observedTypes: Object.freeze(observation?.valueTypes || []),
    sampleValues: Object.freeze(observation?.sampleValues || []),
    sampleUnitIds: Object.freeze(observation?.sampleUnitIds || []),
    sampleWeaponDefs: Object.freeze(observation?.sampleWeaponDefs || []),
    sourcePaths: Object.freeze(observation?.sourcePaths || []),
    valueDiscovery,
    suggestedValues: Object.freeze(suggestedValues),
    consumerCount: observation?.consumerCount || 0,
    writerCount: observation?.writerCount || 0,
    consumerLayers: Object.freeze(observation?.consumerLayers || []),
    consumerEvidence,
    consumerValueEvidence,
  });
}

function consumerOnlyDefinition(consumer, scope) {
  return enrichDefinition({
    key: consumer.key,
    label: titleFromKey(consumer.key),
    type: 'string',
    owner: 'Detected BAR consumer',
    maturity: 'observed',
    capabilities: ['bar-consumer-discovered'],
    description: `Read by ${consumer.consumerCount} statically detected BAR source ${consumer.consumerCount === 1 ? 'access' : 'accesses'}, but not declared by a UnitDef in the pinned snapshot. Confirm its expected value type and activation conditions before editing it.`,
  }, scope, {
    ...consumer,
    occurrences: 0,
    valueTypes: [],
    sampleValues: [],
    sampleUnitIds: [],
    sampleWeaponDefs: [],
    sourcePaths: [],
  });
}

function discoveredDefinition(observation, scope) {
  const hasConsumer = (observation.consumerCount || 0) > 0;
  return enrichDefinition({
    key: observation.key,
    label: titleFromKey(observation.key),
    type: inferredType(observation),
    owner: 'Observed BAR definition',
    maturity: 'observed',
    status: 'discovered',
    capabilities: hasConsumer
      ? ['bar-data', 'bar-consumer-discovered']
      : ['bar-data', 'unverified-contract'],
    description: hasConsumer
      ? `Observed in ${observation.occurrences} BAR definition${observation.occurrences === 1 ? '' : 's'} and read by ${observation.consumerCount} statically detected BAR source ${observation.consumerCount === 1 ? 'access' : 'accesses'}. Its value semantics still require maintainer review.`
      : `Observed in ${observation.occurrences} BAR definition${observation.occurrences === 1 ? '' : 's'}. The editor preserves this key, but its runtime consumer has not been registered yet.`,
  }, scope, observation);
}

const curatedUnitByKey = new Map(curatedUnitParameters.map(parameter => [parameter.key, parameter]));
const unitRegistry = [
  ...curatedUnitParameters.map(parameter => enrichDefinition({
    ...parameter, curated: true, editorSupported: true,
  }, 'unit', unitObservations.get(parameter.key) || unitConsumerOnly.get(parameter.key))),
  ...[...unitObservations.values()]
    .filter(observation => !curatedUnitByKey.has(observation.key))
    .map(observation => discoveredDefinition(observation, 'unit')),
  ...[...unitConsumerOnly.values()]
    .filter(consumer => !curatedUnitByKey.has(consumer.key) && !unitObservations.has(consumer.key))
    .map(consumer => consumerOnlyDefinition(consumer, 'unit')),
].sort((left, right) => left.label.localeCompare(right.label, 'en'));

const weaponDefinitions = new Map();
for (const parameter of WEAPON_PARAMETER_CATALOG) {
  if (!String(parameter.path || '').startsWith('customparams.')) continue;
  const rawKey = parameter.path.slice('customparams.'.length).toLowerCase();
  if (weaponDefinitions.has(rawKey)) continue;
  weaponDefinitions.set(rawKey, {
    key: rawKey,
    editorKey: parameter.key,
    label: parameter.label,
    type: parameter.valueType === 'boolean' ? 'boolean' : parameter.valueType === 'number' ? 'number' : 'string',
    valueEncoding: parameter.valueEncoding,
    acceptedTypes: parameter.acceptedTypes,
    owner: parameter.owner || 'BAR gadget',
    maturity: parameter.capabilities?.includes('experimental') ? 'experimental' : 'supported',
    reviewed: true,
    documented: true,
    editorSupported: true,
    capabilities: parameter.capabilities || ['bar-gadget'],
    acceptedValues: parameter.options || parameter.acceptedValues,
    min: parameter.min,
    max: parameter.max,
    step: parameter.step,
    unit: parameter.unit,
    description: parameter.description || `${parameter.label} is compiled into the WeaponDef custom-parameter table.`,
  });
}

const weaponRegistry = [
  ...[...weaponDefinitions.values()].map(parameter => enrichDefinition(
    parameter,
    'weapon',
    weaponObservations.get(parameter.key) || weaponConsumerOnly.get(parameter.key),
  )),
  ...[...weaponObservations.values()]
    .filter(observation => !weaponDefinitions.has(observation.key))
    .map(observation => discoveredDefinition(observation, 'weapon')),
  ...[...weaponConsumerOnly.values()]
    .filter(consumer => !weaponDefinitions.has(consumer.key) && !weaponObservations.has(consumer.key))
    .map(consumer => consumerOnlyDefinition(consumer, 'weapon')),
].sort((left, right) => left.label.localeCompare(right.label, 'en'));

export const CUSTOM_PARAMETER_DISCOVERY = Object.freeze({
  version: discovery.version,
  sourceRepository: discovery.sourceRepository,
  sourceCommit: discovery.sourceCommit,
  counts: Object.freeze({ ...discovery.counts }),
  consumerOnly: Object.freeze((discovery.consumerOnly || []).map(entry => Object.freeze({
    ...entry,
    consumerLayers: Object.freeze([...(entry.consumerLayers || [])]),
    consumerEvidence: Object.freeze((entry.consumerEvidence || []).map(evidence => Object.freeze({ ...evidence }))),
    consumerValueEvidence: Object.freeze((entry.consumerValueEvidence || []).map(evidence => Object.freeze({ ...evidence }))),
    valueDiscovery: freezeValueDiscovery(entry.valueDiscovery),
  }))),
  unresolvedConsumers: Object.freeze((discovery.unresolvedConsumers || []).map(entry => Object.freeze({
    ...entry,
    sourcePaths: Object.freeze([...(entry.sourcePaths || [])]),
  }))),
});

export const CUSTOM_PARAMETER_REGISTRY = Object.freeze([...unitRegistry, ...weaponRegistry]);
export const CUSTOM_PARAMETER_REGISTRY_BY_ID = new Map(
  CUSTOM_PARAMETER_REGISTRY.map(parameter => [parameter.id, parameter]),
);

// Compatibility surface for the existing UnitDef custom-parameter editor.
export const CUSTOM_PARAMETER_CATALOG = Object.freeze(unitRegistry);
export const CUSTOM_PARAMETER_BY_KEY = new Map(CUSTOM_PARAMETER_CATALOG.map(parameter => [parameter.key, parameter]));

export function getCustomParameterDefinition(key, scope = 'unit') {
  return CUSTOM_PARAMETER_REGISTRY_BY_ID.get(`${scope}:${normalizeCustomParameterKey(key)}`) || null;
}

export function getCustomParameterObservation(key, scope = 'unit') {
  const definition = getCustomParameterDefinition(key, scope);
  if (!definition?.observed) return null;
  return {
    occurrences: definition.occurrences,
    observedTypes: definition.observedTypes,
    sampleValues: definition.sampleValues,
    sampleUnitIds: definition.sampleUnitIds,
    sampleWeaponDefs: definition.sampleWeaponDefs,
    sourcePaths: definition.sourcePaths,
  };
}

export function getCustomParameterPromotion(key, scope = 'unit') {
  return getCustomParameterDefinition(key, scope)?.promotion || null;
}

export function getCustomParameterConsumers(key, scope = 'unit') {
  return getCustomParameterDefinition(key, scope)?.consumerEvidence || [];
}


export function coerceCustomParameterValue(value, type) {
  if (type === 'boolean') {
    if (value === true || value === 1 || value === '1' || String(value).toLowerCase() === 'true') return true;
    if (value === false || value === 0 || value === '0' || String(value).toLowerCase() === 'false') return false;
    return undefined;
  }
  if (type === 'number') {
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
  }
  return String(value ?? '').trim();
}
