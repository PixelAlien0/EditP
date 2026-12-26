import { useCallback, useMemo, useState } from 'react';
import {
  buildChaosTweakModules,
  CHAOS_MODULE_ID,
  CHAOS_SPAWN_MODULE_ID,
  computeChaosMutations,
  computeChaosPreview,
  createDefaultChaosConfig,
  generateRandomCustomUnits,
  generateRandomSeed,
} from '../utils/chaosRandomizer.js';
import { applyCloneBuilderAssignments } from './useCloneController.js';

export const BULK_PARAMETER_GROUPS = Object.freeze([
  {
    label: 'Structure and cost',
    options: [
      { value: 'health', label: 'Health', unit: 'HP', minimum: 1, decimals: 2, description: 'Maximum durability. Units without a numeric BAR value are skipped.' },
      { value: 'metalcost', label: 'Metal cost', unit: 'metal', minimum: 0, decimals: 2, description: 'Metal required to construct each eligible unit.' },
      { value: 'energycost', label: 'Energy cost', unit: 'energy', minimum: 0, decimals: 2, description: 'Energy required to construct each eligible unit.' },
      { value: 'buildtime', label: 'Build time', unit: 'work', minimum: 1, decimals: 2, description: 'Build work required to complete each eligible unit.' },
      { value: 'mass', label: 'Mass', unit: 'mass', minimum: 1, decimals: 2, description: 'Collision and impulse mass for units that define it.' },
    ],
  },
  {
    label: 'Movement and sensors',
    options: [
      { value: 'maxvelocity', label: 'Maximum speed', unit: 'elmos/s', minimum: 0, decimals: 4, description: 'Top movement speed for units that define locomotion.' },
      { value: 'acceleration', label: 'Acceleration', unit: 'elmos/s²', minimum: 0, decimals: 5, description: 'Rate at which eligible units gain movement speed.' },
      { value: 'brakerate', label: 'Brake rate', unit: 'elmos/s²', minimum: 0, decimals: 5, description: 'Rate at which eligible units lose movement speed.' },
      { value: 'turnrate', label: 'Turn rate', unit: 'turn/s', minimum: 0, decimals: 3, description: 'Ground or chassis turning speed where BAR defines it.' },
      { value: 'sightdistance', label: 'Sight range', unit: 'elmos', minimum: 0, decimals: 2, description: 'Ordinary visual detection range.' },
      { value: 'radardistance', label: 'Radar range', unit: 'elmos', minimum: 0, decimals: 2, description: 'Radar detection range for units that carry radar.' },
      { value: 'sonardistance', label: 'Sonar range', unit: 'elmos', minimum: 0, decimals: 2, description: 'Underwater detection range for units that carry sonar.' },
    ],
  },
  {
    label: 'Production and storage',
    options: [
      { value: 'workertime', label: 'Worker power', unit: 'work/s', minimum: 0, decimals: 3, description: 'Build, repair, reclaim, and terraform power.' },
      { value: 'metalmake', label: 'Metal production', unit: 'metal/s', minimum: 0, decimals: 4, description: 'Passive metal production where BAR defines it.' },
      { value: 'energymake', label: 'Energy production', unit: 'energy/s', minimum: 0, decimals: 4, description: 'Passive energy production where BAR defines it.' },
      { value: 'metalstorage', label: 'Metal storage', unit: 'metal', minimum: 0, decimals: 2, description: 'Additional team metal storage.' },
      { value: 'energystorage', label: 'Energy storage', unit: 'energy', minimum: 0, decimals: 2, description: 'Additional team energy storage.' },
      { value: 'builddistance', label: 'Build range', unit: 'elmos', minimum: 0, decimals: 2, description: 'Builder interaction range for units that define it.' },
    ],
  },
  {
    label: 'Existing weapon slots',
    options: [
      { value: 'all_weapons_damage', label: 'All weapon damage', unit: 'damage', minimum: 0, decimals: 3, weaponField: 'damage', description: 'Adjust base damage on every existing mounted weapon slot.' },
      { value: 'all_weapons_range', label: 'All weapon range', unit: 'elmos', minimum: 0, decimals: 2, weaponField: 'range', description: 'Adjust range on every existing mounted weapon slot.' },
      { value: 'all_weapons_reload', label: 'All weapon reload', unit: 'seconds', minimum: 0.01, decimals: 4, weaponField: 'reload', description: 'Adjust reload time on every existing mounted weapon slot.' },
    ],
  },
]);

const BULK_PARAMETERS = new Map(
  BULK_PARAMETER_GROUPS.flatMap(group => group.options).map(option => [option.value, option]),
);

const BULK_CONFIRMATION_UNIT_THRESHOLD = 100;
const BULK_CONFIRMATION_BASE64_THRESHOLD = 12000;

function formatBulkNumber(value, decimals = 4) {
  const rounded = Number(Number(value).toFixed(decimals));
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function applyBulkOperation(currentValue, changeValue, mode) {
  if (mode === 'percent') return currentValue * (1 + changeValue / 100);
  if (mode === 'set') return changeValue;
  return currentValue + changeValue;
}

export const RANDOM_INTENSITY_RANGES = {
  cautious: [0.90, 1.10],
  balanced: [0.75, 1.25],
  chaos: [0.50, 1.50],
};

// Backwards-compatible wrapper around chaosRandomizer emitting typed, clamped numbers.
export function buildRandomMutations(targets, defaultsDb, {
  intensity,
  domains,
  resolveCloneRootId,
  tweaks = {},
  clones = [],
  seed = 'editp-chaos',
  protectEdited = false,
  baseline = 'defaults',
  autoBalanceCost = false,
  soundOptions = null,
}, rng = null) {
  const mappedIntensity = intensity === 'cautious'
    ? 'mild'
    : intensity === 'chaos'
      ? 'arcade'
      : intensity || 'balanced';
  return computeChaosMutations(targets, defaultsDb, {
    intensity: mappedIntensity,
    domains,
    seed,
    protectEdited,
    baseline,
    autoBalanceCost,
  }, {
    tweaks,
    clones,
    resolveCloneRootId,
    soundOptions,
    rng,
  }).updates;
}

// Deterministic core of the bulk adjustment handler. Computes the tweak
// updates that would be applied for the given units without touching state.
export function computeBulkUpdates(units, defaultsDb, tweaks, {
  statKey,
  changeValue,
  mode,
  resolveCloneRootId,
}) {
  const parameter = BULK_PARAMETERS.get(statKey);
  const updates = [];
  const previewRows = [];
  const affectedUnitIds = new Set();
  let skippedFieldCount = 0;
  let unchangedFieldCount = 0;
  const numericChange = Number(changeValue);

  if (units.length === 0) {
    return {
      updates,
      count: 0,
      affectedUnitCount: 0,
      affectedFieldCount: 0,
      skippedUnitCount: 0,
      skippedFieldCount: 0,
      unchangedFieldCount: 0,
      estimatedLuaChars: 0,
      estimatedBase64Chars: 0,
      requiresLargeScopeConfirmation: false,
      previewRows,
      blocked: true,
      error: 'Select at least one unit before configuring the batch.',
      warnings: [],
    };
  }

  if (!parameter || !Number.isFinite(numericChange)) {
    return {
      updates,
      count: 0,
      affectedUnitCount: 0,
      affectedFieldCount: 0,
      skippedUnitCount: units.length,
      skippedFieldCount: 0,
      unchangedFieldCount: 0,
      estimatedLuaChars: 0,
      estimatedBase64Chars: 0,
      requiresLargeScopeConfirmation: false,
      previewRows,
      blocked: true,
      error: !parameter ? 'Choose a supported parameter.' : 'Enter a valid numeric adjustment.',
      warnings: [],
    };
  }

  const pushUpdate = (unit, key, rawValue, sourceValue) => {
    const baseValue = Number(rawValue);
    if (!Number.isFinite(baseValue)) {
      skippedFieldCount += 1;
      return;
    }

    let nextValue = applyBulkOperation(baseValue, numericChange, mode === 'fixed' ? 'add' : mode);
    if (!Number.isFinite(nextValue)) {
      skippedFieldCount += 1;
      return;
    }
    if (parameter.minimum !== undefined) nextValue = Math.max(parameter.minimum, nextValue);
    if (parameter.maximum !== undefined) nextValue = Math.min(parameter.maximum, nextValue);

    const before = formatBulkNumber(baseValue, parameter.decimals);
    const after = formatBulkNumber(nextValue, parameter.decimals);
    if (Number(before) === Number(after)) {
      unchangedFieldCount += 1;
      return;
    }

    updates.push({ unitId: unit.id, key, value: after });
    affectedUnitIds.add(unit.id);
    previewRows.push({
      unitId: unit.id,
      unitName: unit.name || unit.id,
      artworkUnitId: unit.isClone ? (unit.baseId || resolveCloneRootId(unit.id)) : unit.id,
      key,
      fieldLabel: parameter.weaponField
        ? `${parameter.label} · slot ${key.match(/weapon_slot_(\d+)_/)?.[1] || '?'}`
        : parameter.label,
      before,
      after,
      source: sourceValue === undefined ? 'BAR' : 'Edited',
    });
  };

  units.forEach(unit => {
    const baseId = unit.isClone ? resolveCloneRootId(unit.id) : unit.id;
    const defaults = defaultsDb[baseId];
    if (!defaults) {
      skippedFieldCount += 1;
      return;
    }

    if (parameter.weaponField) {
      const slots = Array.isArray(defaults.weaponSlots) ? defaults.weaponSlots : [];
      slots.forEach(slot => {
        const subKey = parameter.weaponField;
        const tweakKey = `weapon_slot_${slot.slot}_${subKey}`;
        const currentTweak = tweaks[unit.id]?.[tweakKey];
        const baseValue = currentTweak !== undefined ? currentTweak : slot[subKey];
        if (baseValue === undefined || baseValue === null || baseValue === '') {
          skippedFieldCount += 1;
          return;
        }
        pushUpdate(unit, tweakKey, baseValue, currentTweak);
      });
    } else {
      const currentTweak = tweaks[unit.id]?.[statKey];
      const baseValue = currentTweak !== undefined ? currentTweak : defaults[statKey];
      if (baseValue === undefined || baseValue === null || baseValue === '') {
        skippedFieldCount += 1;
        return;
      }
      pushUpdate(unit, statKey, baseValue, currentTweak);
    }
  });

  const warnings = [];
  const estimatedLuaChars = updates.reduce((total, update) => (
    total + update.unitId.length + update.key.length + String(update.value).length + 28
  ), 0);
  const estimatedBase64Chars = Math.ceil(estimatedLuaChars / 3) * 4;
  const requiresLargeScopeConfirmation = affectedUnitIds.size > BULK_CONFIRMATION_UNIT_THRESHOLD
    || estimatedBase64Chars > BULK_CONFIRMATION_BASE64_THRESHOLD;
  if (skippedFieldCount > 0) warnings.push(`${skippedFieldCount.toLocaleString()} missing or non-numeric fields will be skipped.`);
  if (unchangedFieldCount > 0) warnings.push(`${unchangedFieldCount.toLocaleString()} fields already resolve to the previewed value.`);
  if (requiresLargeScopeConfirmation) warnings.push('Large batch: review the selected units and projected payload before confirming this operation.');

  return {
    updates,
    count: affectedUnitIds.size,
    affectedUnitCount: affectedUnitIds.size,
    affectedFieldCount: updates.length,
    skippedUnitCount: Math.max(0, units.length - affectedUnitIds.size),
    skippedFieldCount,
    unchangedFieldCount,
    estimatedLuaChars,
    estimatedBase64Chars,
    requiresLargeScopeConfirmation,
    previewRows,
    blocked: updates.length === 0,
    error: updates.length === 0 ? 'This adjustment would not change any eligible fields.' : '',
    warnings,
  };
}

// Legacy function block removed — buildRandomMutations now delegates to chaosRandomizer.

export function useMutatorToolsController({
  defaultsDb,
  tweaks,
  clones = [],
  tweakModules = [],
  allUnitsList = [],
  activeFactoryRosters = {},
  activeCollectionUnits = [],
  soundOptions = null,
  bulkTargetUnits,
  filteredUnits,
  selectedUnit,
  resolveCloneRootId,
  transactProject,
  setTweaks,
  setSelectedUnitId = null,
  showToast,
}) {
  // Bulk Edit states
  const [showBulkPanel, setShowBulkPanel] = useState(false);
  const [showFormulaMutator, setShowFormulaMutator] = useState(false);
  const [showRandomPanel, setShowRandomPanel] = useState(false);
  const [chaosConfig, setChaosConfig] = useState(() => createDefaultChaosConfig());
  const [bulkStatKey, setBulkStatKey] = useState('health');
  const [bulkPercent, setBulkPercent] = useState('10');
  const [bulkMode, setBulkMode] = useState('percent');
  const [bulkSelectedUnitIds, setBulkSelectedUnitIds] = useState([]);

  const hasActiveChaosModule = useMemo(
    () => (tweakModules || []).some(mod => mod?.id === CHAOS_MODULE_ID || mod?.id === CHAOS_SPAWN_MODULE_ID),
    [tweakModules],
  );

  const chaosTargets = useMemo(() => {
    if (chaosConfig.scope === 'selected') return selectedUnit ? [selectedUnit] : [];
    if (chaosConfig.scope === 'collection') return activeCollectionUnits || [];
    return filteredUnits || [];
  }, [activeCollectionUnits, chaosConfig.scope, filteredUnits, selectedUnit]);

  const chaosPreview = useMemo(() => computeChaosPreview(chaosTargets, defaultsDb, chaosConfig, {
    tweaks,
    clones,
    resolveCloneRootId,
    soundOptions,
  }), [chaosConfig, chaosTargets, clones, defaultsDb, resolveCloneRootId, soundOptions, tweaks]);

  const chaosLuaModules = useMemo(() => (
    chaosConfig.outputMode === 'lua-loop'
      ? buildChaosTweakModules(chaosConfig, { tweaks, soundOptions, allUnitsList, defaultsDb })
      : []
  ), [allUnitsList, chaosConfig, defaultsDb, soundOptions, tweaks]);

  const chaosLuaSlotCount = chaosLuaModules.length || 1;
  const chaosLuaPreview = useMemo(() => (
    chaosLuaModules.length <= 1
      ? (chaosLuaModules[0]?.rawLua || '')
      : `${chaosLuaModules[0].rawLua}\n\n-- === Slot 2: Custom Unit Spawner ===\n${chaosLuaModules[1].rawLua}`
  ), [chaosLuaModules]);

  const chaosSpawnPreview = useMemo(() => (
    chaosConfig.outputMode === 'spawn-units'
      ? generateRandomCustomUnits(allUnitsList, defaultsDb, chaosConfig, {
          existingClones: clones,
          activeFactoryRosters,
          soundOptions,
          tweaks,
        })
      : { clones: [], tweaksByUnitId: {}, previewUnits: [], estimatedBase64Chars: 0 }
  ), [activeFactoryRosters, allUnitsList, chaosConfig, clones, defaultsDb, soundOptions, tweaks]);

  const updateChaosConfig = useCallback(patch => {
    setChaosConfig(current => ({
      ...current,
      ...patch,
      domains: patch.domains ? { ...current.domains, ...patch.domains } : current.domains,
    }));
  }, []);

  const rerollChaosSeed = useCallback(() => {
    setChaosConfig(current => ({ ...current, seed: generateRandomSeed() }));
  }, []);

  const bulkCandidateUnitIds = useMemo(
    () => new Set(bulkTargetUnits.map(unit => unit.id)),
    [bulkTargetUnits],
  );
  const bulkSelectedUnits = useMemo(() => {
    const selectedIds = new Set(bulkSelectedUnitIds);
    return bulkTargetUnits.filter(unit => selectedIds.has(unit.id));
  }, [bulkSelectedUnitIds, bulkTargetUnits]);
  const activeBulkSelectedUnitIds = useMemo(
    () => bulkSelectedUnits.map(unit => unit.id),
    [bulkSelectedUnits],
  );

  const openBulkPanel = useCallback(() => {
    setBulkSelectedUnitIds([]);
    setShowBulkPanel(true);
  }, []);

  const closeBulkPanel = useCallback(() => {
    setShowBulkPanel(false);
    setBulkSelectedUnitIds([]);
  }, []);

  const toggleBulkUnit = useCallback(unitId => {
    if (!bulkCandidateUnitIds.has(unitId)) return;
    setBulkSelectedUnitIds(current => (
      current.includes(unitId)
        ? current.filter(id => id !== unitId)
        : [...current, unitId]
    ));
  }, [bulkCandidateUnitIds]);

  const selectBulkUnits = useCallback(unitIds => {
    setBulkSelectedUnitIds(current => {
      const next = new Set(current);
      unitIds.forEach(unitId => {
        if (bulkCandidateUnitIds.has(unitId)) next.add(unitId);
      });
      return [...next];
    });
  }, [bulkCandidateUnitIds]);

  const deselectBulkUnits = useCallback(unitIds => {
    const removedIds = new Set(unitIds);
    setBulkSelectedUnitIds(current => current.filter(unitId => !removedIds.has(unitId)));
  }, []);

  const clearBulkSelection = useCallback(() => setBulkSelectedUnitIds([]), []);

  const bulkPreview = useMemo(() => computeBulkUpdates(bulkSelectedUnits, defaultsDb, tweaks, {
    statKey: bulkStatKey,
    changeValue: String(bulkPercent).trim() === '' ? Number.NaN : Number(bulkPercent),
    mode: bulkMode,
    resolveCloneRootId,
  }), [bulkMode, bulkPercent, bulkSelectedUnits, bulkStatKey, defaultsDb, resolveCloneRootId, tweaks]);

  // Apply Bulk edit
  const handleApplyBulk = useCallback(({ allowLargeScope = false } = {}) => {
    const changeVal = parseFloat(bulkPercent);
    if (Number.isNaN(changeVal)) {
      showToast('Error: Invalid bulk adjustment value');
      return;
    }

    const { updates, count, affectedFieldCount, blocked, error } = bulkPreview;
    if (blocked) {
      showToast(error || 'No eligible fields would change.');
      return;
    }
    if (bulkPreview.requiresLargeScopeConfirmation && !allowLargeScope) {
      showToast('Confirm the large export impact before applying this batch.');
      return;
    }

    transactProject(current => {
      const nextTweaks = { ...current.tweaks };
      updates.forEach(({ unitId, key, value }) => {
        nextTweaks[unitId] = {
          ...(nextTweaks[unitId] || {}),
          [key]: value,
        };
      });
      const touchesClone = bulkSelectedUnits.some(unit => unit.isClone);
      return {
        tweaks: nextTweaks,
        includeClones: touchesClone ? true : current.includeClones,
        includeTweaks: touchesClone ? true : current.includeTweaks,
      };
    });
    closeBulkPanel();
    showToast(`Applied ${affectedFieldCount.toLocaleString()} field edits across ${count.toLocaleString()} ${count === 1 ? 'unit' : 'units'}.`);
  }, [
    bulkPercent,
    bulkSelectedUnits,
    bulkPreview,
    closeBulkPanel,
    showToast,
    transactProject,
  ]);

  // Mutation Lab v2 — Seeded Chaos Randomizer (Editable Tweaks, Whole-Game Lua Loop, or Spawn Custom Units).
  const handleApplyChaos = useCallback(() => {
    if (chaosConfig.outputMode === 'spawn-units') {
      if (chaosSpawnPreview.clones.length === 0) {
        showToast('No eligible donor units match the current faction filter.');
        return;
      }
      transactProject(current => {
        const existingIds = new Set((current.clones || []).map(c => String(c.newId || '').toLowerCase()));
        const freshClones = chaosSpawnPreview.clones.filter(c => !existingIds.has(c.newId.toLowerCase()));
        const nextTweaks = { ...current.tweaks };
        let nextSteps = current.buildMenuSteps || [];
        let assignedBuilders = false;

        freshClones.forEach(clone => {
          if (chaosSpawnPreview.tweaksByUnitId[clone.newId]) {
            nextTweaks[clone.newId] = { ...chaosSpawnPreview.tweaksByUnitId[clone.newId] };
          }
          if (clone.builderIds.length > 0) {
            nextSteps = applyCloneBuilderAssignments(nextSteps, clone.newId, clone.builderIds);
            assignedBuilders = true;
          }
        });

        return {
          clones: [...(current.clones || []), ...freshClones],
          tweaks: nextTweaks,
          buildMenuSteps: nextSteps,
          includeClones: true,
          includeTweaks: true,
          includeRosters: assignedBuilders ? true : current.includeRosters,
        };
      });
      const firstId = chaosSpawnPreview.clones[0]?.newId;
      if (firstId && setSelectedUnitId) setSelectedUnitId(firstId);
      setShowRandomPanel(false);
      showToast(`Spawned ${chaosSpawnPreview.clones.length} custom ${chaosSpawnPreview.clones.length === 1 ? 'unit' : 'units'} (seed: ${chaosConfig.seed}).`);
      return;
    }

    const enabledDomains = Object.entries(chaosConfig.domains || {}).filter(([, enabled]) => enabled);
    if (chaosConfig.outputMode === 'lua-loop') {
      if (enabledDomains.length === 0 && !chaosConfig.luaSpawnUnits) {
        showToast('Choose at least one chaos module or enable custom unit spawning.');
        return;
      }
      const modules = chaosLuaModules.length > 0
        ? chaosLuaModules
        : buildChaosTweakModules(chaosConfig, { tweaks, soundOptions, allUnitsList, defaultsDb });
      transactProject(current => {
        const existing = (current.tweakModules || []).filter(item => item?.id !== CHAOS_MODULE_ID && item?.id !== CHAOS_SPAWN_MODULE_ID);
        return {
          tweakModules: [...existing, ...modules],
          includeTweaks: true,
        };
      });
      setShowRandomPanel(false);
      showToast(`Installed Chaos Lua module${modules.length > 1 ? ` (${modules.length} slots)` : ''} (seed: ${chaosConfig.seed}).`);
      return;
    }

    if (enabledDomains.length === 0) {
      showToast('Choose at least one chaos module.');
      return;
    }

    if (chaosTargets.length === 0) {
      showToast(chaosConfig.scope === 'selected' ? 'Select a unit first.' : 'No units match the selected scope.');
      return;
    }
    if (chaosPreview.updates.length === 0) {
      showToast('No eligible fields would change with these settings.');
      return;
    }

    const touchesClone = chaosTargets.some(unit => unit.isClone && chaosPreview.updates.some(u => u.unitId === unit.id));
    transactProject(current => {
      const nextTweaks = { ...current.tweaks };
      chaosPreview.updates.forEach(({ unitId, key, value }) => {
        nextTweaks[unitId] = {
          ...(nextTweaks[unitId] || {}),
          [key]: value,
        };
      });
      return {
        tweaks: nextTweaks,
        includeTweaks: true,
        includeClones: touchesClone ? true : current.includeClones,
      };
    });

    setShowRandomPanel(false);
    showToast(`Applied ${chaosPreview.affectedFieldCount.toLocaleString()} chaos mutations across ${chaosPreview.affectedUnitCount.toLocaleString()} ${chaosPreview.affectedUnitCount === 1 ? 'unit' : 'units'} (seed: ${chaosConfig.seed}).`);
  }, [
    allUnitsList,
    chaosConfig,
    chaosLuaModules,
    chaosPreview,
    chaosSpawnPreview,
    chaosTargets,
    defaultsDb,
    setSelectedUnitId,
    soundOptions,
    showToast,
    transactProject,
    tweaks,
  ]);

  const handleRemoveChaosModule = useCallback(() => {
    transactProject(current => ({
      tweakModules: (current.tweakModules || []).filter(item => item?.id !== CHAOS_MODULE_ID && item?.id !== CHAOS_SPAWN_MODULE_ID),
    }));
    showToast('Removed Chaos Randomizer Lua module.');
  }, [showToast, transactProject]);

  const handleApplyFormula = useCallback((updates) => {
    if (!updates || updates.length === 0) return;
    setTweaks(prevTweaks => {
      const next = { ...prevTweaks };
      updates.forEach(({ unitId, property, value }) => {
        const existing = { ...(next[unitId] || {}) };
        existing[property] = value;
        next[unitId] = existing;
      });
      return next;
    });
    showToast(`Applied formula override to ${updates.length.toLocaleString()} ${updates.length === 1 ? 'unit' : 'units'}.`);
  }, [setTweaks, showToast]);

  return {
    showBulkPanel,
    openBulkPanel,
    closeBulkPanel,
    showFormulaMutator,
    setShowFormulaMutator,
    showRandomPanel,
    setShowRandomPanel,
    chaosConfig,
    updateChaosConfig,
    rerollChaosSeed,
    chaosPreview,
    chaosLuaPreview,
    chaosLuaSlotCount,
    chaosSpawnPreview,
    hasActiveChaosModule,
    handleApplyChaos,
    handleRemoveChaosModule,
    bulkStatKey,
    setBulkStatKey,
    bulkPercent,
    setBulkPercent,
    bulkMode,
    setBulkMode,
    bulkSelectedUnitIds: activeBulkSelectedUnitIds,
    toggleBulkUnit,
    selectBulkUnits,
    deselectBulkUnits,
    clearBulkSelection,
    bulkPreview,
    handleApplyBulk,
    handleApplyFormula,
  };
}
