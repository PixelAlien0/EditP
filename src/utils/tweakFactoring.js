import { serializeLuaTable } from './tweakSerializer.js';

const SAFE_UNIT_ID = /^[A-Za-z0-9_]+$/;
const MIN_UNITS_FOR_SHARED_TRAIT = 3;
const MIN_NET_BYTES_SAVED = 64;
const TRAIT_HELPER_OVERHEAD_BYTES = 260;

function compareCanonicalText(left, right) {
  const leftText = String(left ?? '');
  const rightText = String(right ?? '');
  return leftText < rightText ? -1 : leftText > rightText ? 1 : 0;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cloneJsonValue(value) {
  if (Array.isArray(value)) return value.map(cloneJsonValue);
  if (isPlainObject(value)) {
    const copy = {};
    for (const key of Object.keys(value)) copy[key] = cloneJsonValue(value[key]);
    return copy;
  }
  return value;
}

function flattenLeaves(obj, prefix = [], out = []) {
  const keys = Object.keys(obj).sort(compareCanonicalText);
  for (const key of keys) {
    const value = obj[key];
    if (value === undefined) continue;
    const path = [...prefix, key];
    if (isPlainObject(value)) {
      if (Object.keys(value).length > 0) flattenLeaves(value, path, out);
      continue;
    }
    out.push({ path, value });
  }
  return out;
}

function setNestedLeaf(target, path, value) {
  let cursor = target;
  for (let index = 0; index < path.length - 1; index += 1) {
    const segment = path[index];
    if (!isPlainObject(cursor[segment])) cursor[segment] = {};
    cursor = cursor[segment];
  }
  cursor[path.at(-1)] = cloneJsonValue(value);
}

function deleteNestedLeaf(target, path) {
  if (!isPlainObject(target) || path.length === 0) return;
  const [head, ...rest] = path;
  if (!(head in target)) return;
  if (rest.length === 0) {
    delete target[head];
    return;
  }
  if (isPlainObject(target[head])) {
    deleteNestedLeaf(target[head], rest);
    if (Object.keys(target[head]).length === 0) delete target[head];
  }
}

function serializeLeafFragment(path, value) {
  const wrapper = {};
  setNestedLeaf(wrapper, path, value);
  return serializeLuaTable(wrapper, { compact: true });
}

function leafKeyText(leafKey) {
  return /^\d+$/.test(leafKey)
    ? `[${leafKey}]`
    : /^[A-Za-z_][A-Za-z0-9_]*$/.test(leafKey)
      ? leafKey
      : `[${JSON.stringify(leafKey)}]`;
}

function estimateLeafInlineCost(path, value) {
  const serializedValue = serializeLuaTable({ v: value }, { compact: true }).slice(3, -1);
  return leafKeyText(path.at(-1)).length + 1 + serializedValue.length + 1;
}

export function factorSharedUnitTraits(patches = {}, options = {}) {
  const minUnits = options.minUnits ?? MIN_UNITS_FOR_SHARED_TRAIT;
  const minNetSavings = options.minNetSavings ?? MIN_NET_BYTES_SAVED;
  const unitIds = Object.keys(patches || {})
    .filter(id => SAFE_UNIT_ID.test(id) && isPlainObject(patches[id]) && Object.keys(patches[id]).length > 0)
    .sort(compareCanonicalText);

  if (unitIds.length < minUnits) {
    return { residualPatches: patches, traitGroups: [], bytesSaved: 0 };
  }

  const leafOccurrences = new Map();
  for (const unitId of unitIds) {
    const leaves = flattenLeaves(patches[unitId]);
    for (const leaf of leaves) {
      const fragment = serializeLeafFragment(leaf.path, leaf.value);
      const signature = `${JSON.stringify(leaf.path)}\u001f${fragment}`;
      let entry = leafOccurrences.get(signature);
      if (!entry) {
        entry = {
          path: leaf.path,
          value: leaf.value,
          inlineCost: estimateLeafInlineCost(leaf.path, leaf.value),
          unitIds: [],
        };
        leafOccurrences.set(signature, entry);
      }
      entry.unitIds.push(unitId);
    }
  }

  const cohorts = new Map();
  for (const entry of leafOccurrences.values()) {
    if (entry.unitIds.length < minUnits) continue;
    const sortedUnits = [...new Set(entry.unitIds)].sort(compareCanonicalText);
    const cohortKey = sortedUnits.join(' ');
    let cohort = cohorts.get(cohortKey);
    if (!cohort) {
      cohort = { unitIds: sortedUnits, cohortKey, leaves: [], patch: {} };
      cohorts.set(cohortKey, cohort);
    }
    cohort.leaves.push(entry);
    setNestedLeaf(cohort.patch, entry.path, entry.value);
  }

  if (cohorts.size === 0) {
    return { residualPatches: patches, traitGroups: [], bytesSaved: 0 };
  }

  const accepted = [];
  for (const cohort of cohorts.values()) {
    const patchLua = serializeLuaTable(cohort.patch, { compact: true });
    const callBytes = `editp_ap("${cohort.cohortKey}",${patchLua})\n`.length;
    const inlineBytes = cohort.leaves.reduce(
      (total, leaf) => total + (leaf.inlineCost * cohort.unitIds.length),
      0,
    );
    if (inlineBytes > callBytes) {
      accepted.push({
        unitIds: cohort.unitIds,
        cohortKey: cohort.cohortKey,
        patch: cohort.patch,
        leaves: cohort.leaves,
        estimatedSavings: inlineBytes - callBytes,
      });
    }
  }

  if (accepted.length === 0) {
    return { residualPatches: patches, traitGroups: [], bytesSaved: 0 };
  }

  const residualPatches = {};
  for (const [unitId, unitPatch] of Object.entries(patches)) {
    residualPatches[unitId] = isPlainObject(unitPatch) ? cloneJsonValue(unitPatch) : unitPatch;
  }

  for (const group of accepted) {
    for (const unitId of group.unitIds) {
      if (!isPlainObject(residualPatches[unitId])) continue;
      for (const leaf of group.leaves) {
        deleteNestedLeaf(residualPatches[unitId], leaf.path);
      }
      if (Object.keys(residualPatches[unitId]).length === 0) {
        delete residualPatches[unitId];
      }
    }
  }

  const beforeBytes = serializeLuaTable(patches, { compact: true }).length;
  const afterUnitsBytes = Object.keys(residualPatches).length > 0
    ? serializeLuaTable(residualPatches, { compact: true }).length
    : 2;
  const traitGroups = accepted
    .sort((left, right) => compareCanonicalText(left.cohortKey, right.cohortKey))
    .map(({ unitIds: groupUnits, patch }) => ({ unitIds: groupUnits, patch }));
  const emittedDefsBytes = TRAIT_HELPER_OVERHEAD_BYTES + traitGroups.reduce(
    (total, group) => total + `editp_ap("${group.unitIds.join(' ')}",${serializeLuaTable(group.patch, { compact: true })})\n`.length,
    0,
  );
  const bytesSaved = beforeBytes - (afterUnitsBytes + emittedDefsBytes);

  if (bytesSaved < minNetSavings) {
    return { residualPatches: patches, traitGroups: [], bytesSaved: 0 };
  }

  return { residualPatches, traitGroups, bytesSaved };
}
