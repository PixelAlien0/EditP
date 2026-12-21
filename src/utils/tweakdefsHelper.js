import { serializeLuaTable } from './tweakSerializer.js';
import {
  getWeaponParameterDefinition,
  normalizeWeaponParameterValue,
} from '../config/weaponParameters.js';
import { getWeaponBlueprintDefinitionKey } from './weaponBlueprint.js';
import { resolveSupportingWeaponDefReachability } from './supportingWeaponDefReachability.js';

export const BUILDMENU_BEGIN = '-- EDITP_BUILDMENU_BEGIN';
export const BUILDMENU_END = '-- EDITP_BUILDMENU_END';
const LEGACY_BUILDMENU_BEGIN = '-- BMF_BUILDMENU_BEGIN';
const LEGACY_BUILDMENU_END = '-- BMF_BUILDMENU_END';
export const DEATH_PROFILE_BEGIN = '-- EDITP_DEATH_PROFILES_BEGIN';
export const DEATH_PROFILE_END = '-- EDITP_DEATH_PROFILES_END';
export const SUPPORTING_WEAPONDEFS_BEGIN = '-- EDITP_SUPPORTING_WEAPONDEFS_BEGIN';
export const SUPPORTING_WEAPONDEFS_END = '-- EDITP_SUPPORTING_WEAPONDEFS_END';
export const CARRIER_LINKAGE_BEGIN = '-- EDITP_CARRIER_LINKAGE_BEGIN';
export const CARRIER_LINKAGE_END = '-- EDITP_CARRIER_LINKAGE_END';
export const CLONES_BEGIN = '-- EDITP_CLONES_BEGIN';
export const CLONES_END = '-- EDITP_CLONES_END';
export const CLONE_HELPERS_END = '-- EDITP_CLONE_HELPERS_END';
export const CLONE_ENTRY_BEGIN = '-- EDITP_CLONE_ENTRY_BEGIN';
export const CLONE_ENTRY_END = '-- EDITP_CLONE_ENTRY_END';


export const UNIT_TWEAKS_BEGIN = '-- EDITP_UNIT_TWEAKS_BEGIN';
export const UNIT_TWEAKS_END = '-- EDITP_UNIT_TWEAKS_END';

function escapeLuaString(str) {
  return str.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function cleanHeaderValue(value, fallback = '') {
  const normalized = String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return normalized || fallback;
}

function compareCanonicalText(left, right) {
  const leftText = String(left ?? '');
  const rightText = String(right ?? '');
  return leftText < rightText ? -1 : leftText > rightText ? 1 : 0;
}

// Legacy inspection helper. Project weapon/unit patches are canonically emitted
// by useCompiledProjectOutputs as tweakunits and must never be added to
// Definitions Lua as well.
export function generateUnitTweaksBlockLua(tweaks = {}, options = {}) {
  if (!tweaks || typeof tweaks !== 'object') return '';
  const compact = Boolean(options?.compactLuaFormatting);

  const entries = Object.entries(tweaks)
    .filter(([unitId, unitTweaks]) => {
      return unitId && unitTweaks && typeof unitTweaks === 'object' && Object.keys(unitTweaks).length > 0;
    })
    .sort(([leftId], [rightId]) => compareCanonicalText(
      String(leftId).trim().toLowerCase(),
      String(rightId).trim().toLowerCase(),
    ));
  if (entries.length === 0) return '';

  const luaLines = [];
  entries.forEach(([unitId, unitTweaks]) => {
    const cleanUnitId = unitId.trim().toLowerCase();
    const weaponTweaksBySlot = new Map();
    const sets = [];

    Object.entries(unitTweaks)
      .sort(([leftKey], [rightKey]) => compareCanonicalText(leftKey, rightKey))
      .forEach(([key, val]) => {
        if (val === undefined || val === null) return;
        if (key.startsWith('weapon_slot_')) {
          const match = key.match(/^weapon_slot_(\d+)_(.+)$/);
          if (match) {
            const slotNum = match[1];
            const rawParam = match[2];
            let param = rawParam;
            if (rawParam === 'velocity') param = 'weaponvelocity';
            else if (rawParam === 'reload') param = 'reloadtime';
            else if (rawParam === 'aoe') param = 'areaofeffect';
            
            const valExpr = typeof val === 'boolean'
              ? (val ? 'true' : 'false')
              : (typeof val === 'number' ? val : (compact && !isNaN(val) && String(val).trim() !== '' ? val : JSON.stringify(val)));

            if (compact) {
              if (!weaponTweaksBySlot.has(slotNum)) weaponTweaksBySlot.set(slotNum, []);
              weaponTweaksBySlot.get(slotNum).push({ param, valExpr });
            } else {
              sets.push(`    if u.weapons and u.weapons[${slotNum}] and u.weapons[${slotNum}].def then
      local wKey = string.lower(u.weapons[${slotNum}].def)
      if u.weapondefs and u.weapondefs[wKey] then
        u.weapondefs[wKey].${param} = ${valExpr}
      end
    end`);
            }
          }
        }
      });

    if (compact) {
      weaponTweaksBySlot.forEach((params, slotNum) => {
        const paramAssignments = params.map(p => `        w.${p.param} = ${p.valExpr}`).join('\n');
        sets.push(`    if u.weapons and u.weapons[${slotNum}] and u.weapons[${slotNum}].def then
      local w = u.weapondefs and u.weapondefs[string.lower(u.weapons[${slotNum}].def)]
      if w then
${paramAssignments}
      end
    end`);
      });
    }

    if (sets.length > 0) {
      luaLines.push(`  local u = UnitDefs and UnitDefs[${JSON.stringify(cleanUnitId)}]
  if u then
${sets.join('\n')}
  end`);
    }
  });

  if (luaLines.length === 0) return '';

  return `${UNIT_TWEAKS_BEGIN}
do
${luaLines.join('\n')}
end
${UNIT_TWEAKS_END}`;
}

export function generateSharedTraitsBlockLua(traitGroups = [], options = {}) {
  if (!Array.isArray(traitGroups) || traitGroups.length === 0) return '';
  const compact = Boolean(options?.compactLuaFormatting);
  const calls = traitGroups
    .filter(group => Array.isArray(group?.unitIds) && group.unitIds.length > 0 && group?.patch && Object.keys(group.patch).length > 0)
    .sort((left, right) => compareCanonicalText(left.unitIds.join(' '), right.unitIds.join(' ')))
    .map(group => {
      const ids = group.unitIds.join(' ');
      const patchLua = serializeLuaTable(group.patch, { compact: true });
      return compact
        ? `editp_ap(${JSON.stringify(ids)},${patchLua})`
        : `editp_ap(${JSON.stringify(ids)}, ${patchLua})`;
    });
  if (calls.length === 0) return '';
  const helper = compact
    ? `local function editp_m(t,p)for k,v in pairs(p)do if type(v)=="table"then if type(t[k])~="table"then t[k]={}end editp_m(t[k],v)else t[k]=v end end end
local function editp_ap(i,p)for id in string.gmatch(i,"%S+")do local u=UnitDefs and UnitDefs[id]if u then editp_m(u,p)end end end`
    : `local function editp_m(t, p)
  for k, v in pairs(p) do
    if type(v) == "table" then
      if type(t[k]) ~= "table" then t[k] = {} end
      editp_m(t[k], v)
    else
      t[k] = v
    end
  end
end
local function editp_ap(ids, p)
  for id in string.gmatch(ids, "%S+") do
    local u = UnitDefs and UnitDefs[id]
    if u then editp_m(u, p) end
  end
end`;
  return `${UNIT_TWEAKS_BEGIN}\n${helper}\n${calls.join('\n')}\n${UNIT_TWEAKS_END}`;
}

export function generateDeathProfilesBlockLua(profiles = [], options = {}) {
  if (!profiles.length) return '';
  const compact = Boolean(options?.compactLuaFormatting);
  const calls = [];
  const sourceProfiles = {};
  const orderedProfiles = [...profiles].sort((left, right) => compareCanonicalText(
    String(left?.unitId || '').trim().toLowerCase(),
    String(right?.unitId || '').trim().toLowerCase(),
  ));
  for (const profile of orderedProfiles) {
    const unitId = String(profile.unitId || '').trim().toLowerCase();
    if (!unitId) continue;
    for (const kind of ['death', 'selfd']) {
      const sourceName = String(kind === 'death' ? profile.explodeAs || '' : profile.selfDestructAs || profile.explodeAs || '').trim();
      const values = profile[kind] || {};
      const patch = {};
      for (const key of ['damage', 'aoe', 'camerashake', 'impulsefactor']) {
        const value = Number(values[key]);
        if (Number.isFinite(value)) patch[key] = value;
      }
      if (!sourceName || Object.keys(patch).length === 0) continue;
      const sourceKey = sourceName.toLowerCase();
      const bundledSource = profile.sources?.[kind]?.definition;
      sourceProfiles[sourceKey] = bundledSource || {
        areaofeffect: patch.aoe ?? 0,
        camerashake: patch.camerashake ?? 0,
        impulsefactor: patch.impulsefactor ?? 0,
        damage: { default: patch.damage ?? 0 },
        customparams: { unitexplosion: 1 },
      };
      const patchLua = serializeLuaTable(patch, { compact: true });
      calls.push(
        compact
          ? `editp_death_profile(${JSON.stringify(unitId)},${JSON.stringify(kind)},editp_profiles[${JSON.stringify(sourceKey)}],${patchLua})`
          : `editp_death_profile(${JSON.stringify(unitId)}, ${JSON.stringify(kind)}, editp_profiles[${JSON.stringify(sourceKey)}], ${patchLua})`,
      );
    }
  }
  if (!calls.length) return '';
  return `${DEATH_PROFILE_BEGIN}
local editp_profiles = ${serializeLuaTable(sourceProfiles, { compact })}

local function editp_copy_table(value)
  if type(value) ~= "table" then return value end
  local copy = {}
  for key, child in pairs(value) do copy[key] = editp_copy_table(child) end
  return copy
end

local function editp_death_profile(unit_name, kind, source, patch)
  local unit = UnitDefs and UnitDefs[unit_name]
  if not unit or type(source) ~= "table" then return end
  local profile_name = "editp_" .. kind
  local profile = editp_copy_table(source)
  if patch.damage ~= nil then
    profile.damage = profile.damage or {}
    profile.damage.default = patch.damage
  end
  if patch.aoe ~= nil then profile.areaofeffect = patch.aoe end
  if patch.camerashake ~= nil then profile.camerashake = patch.camerashake end
  if patch.impulsefactor ~= nil then profile.impulsefactor = patch.impulsefactor end
  unit.weapondefs = unit.weapondefs or {}
  unit.weapondefs[profile_name] = profile
  unit[kind == "death" and "explodeas" or "selfdestructas"] = profile_name
end

${calls.join('\n')}
${DEATH_PROFILE_END}`;
}

export function generateSupportingWeaponDefsBlockLua(definitions = [], options = {}) {
  const entries = definitions
    .filter(definition => definition?.enabled !== false && definition?.ownerUnitId && definition?.key && definition?.definition)
    .map(definition => ({
      owner: String(definition.ownerUnitId).trim().toLowerCase(),
      key: String(definition.key).trim().toLowerCase(),
      mode: definition.mode === 'create-only' ? 'create-only' : 'replace',
      definition: definition.definition,
      mountedSlots: Array.isArray(definition.mountedSlots)
        ? [...new Set(definition.mountedSlots.map(Number).filter(slot => Number.isInteger(slot) && slot > 0))]
          .sort((left, right) => left - right)
        : [],
    }))
    .filter(entry => entry.owner && entry.key && entry.definition && typeof entry.definition === 'object')
    .sort((left, right) => compareCanonicalText(left.owner, right.owner) || compareCanonicalText(left.key, right.key));
  if (!entries.length) return '';
  const payload = serializeLuaTable({ entries }, { compact: Boolean(options?.compactLuaFormatting) });
  return `${SUPPORTING_WEAPONDEFS_BEGIN}
local editp_supporting_weapondefs = ${payload}

for _, entry in ipairs(editp_supporting_weapondefs.entries) do
  local unit = UnitDefs and UnitDefs[entry.owner]
  if unit then
    unit.weapondefs = unit.weapondefs or {}
    if entry.mode == "replace" or unit.weapondefs[entry.key] == nil then
      unit.weapondefs[entry.key] = table.copy(entry.definition)
    end
    if type(entry.mountedSlots) == "table" and #entry.mountedSlots > 0 then
      unit.weapons = unit.weapons or {}
      for _, slot in ipairs(entry.mountedSlots) do
        unit.weapons[slot] = unit.weapons[slot] or {}
        unit.weapons[slot].def = string.upper(entry.key)
      end
    end
  end
end
${SUPPORTING_WEAPONDEFS_END}`;
}

function normalizeBlueprintOverrideValue(parameter, value) {
  return normalizeWeaponParameterValue(parameter, value);
}

function generateNestedAssignment(target, path, value) {
  const pathParts = String(path || '').split('.').filter(Boolean);
  if (!pathParts.length) return [];
  const lines = [];
  for (let index = 0; index < pathParts.length - 1; index += 1) {
    const parent = [target, ...pathParts.slice(0, index + 1)].join('.');
    lines.push(`      ${parent} = ${parent} or {}`);
  }
  const serializedValue = typeof value === 'string'
    ? JSON.stringify(value)
    : value === true
      ? 'true'
      : value === false
        ? 'false'
        : String(value);
  lines.push(`      ${[target, ...pathParts].join('.')} = ${serializedValue}`);
  return lines;
}

export function generateWeaponBlueprintOverridesLua(blueprint, weaponDefKey, slotNum) {
  const overrides = blueprint?.overrides || {};
  const weaponLines = [];
  const mountLines = [];
  const unitMirrorLines = [];
  Object.entries(overrides)
    .map(([rawKey, value]) => [rawKey === 'cegtag' ? 'cegTag' : rawKey, value])
    .sort(([leftKey], [rightKey]) => compareCanonicalText(leftKey, rightKey))
    .forEach(([key, rawValue]) => {
      const parameter = getWeaponParameterDefinition(key);
      if (!parameter || parameter.deprecated) return;
      const value = normalizeBlueprintOverrideValue(parameter, rawValue);
      if (value === undefined) return;
      const target = parameter.compileTarget === 'mount' ? 'm' : 'w';
      const assignments = generateNestedAssignment(target, parameter.path, value);
      if (target === 'm') mountLines.push(...assignments);
      else weaponLines.push(...assignments);
      if (parameter.unitMirrorPath) {
        unitMirrorLines.push(...generateNestedAssignment('u', parameter.unitMirrorPath, value));
      }
    });

  if (weaponLines.length === 0 && mountLines.length === 0 && unitMirrorLines.length === 0) return [];
  const lines = [];
  if (weaponLines.length > 0) {
    lines.push(
      `    if u.weapondefs and u.weapondefs[${JSON.stringify(weaponDefKey)}] then`,
      `      local w = u.weapondefs[${JSON.stringify(weaponDefKey)}]`,
      ...weaponLines,
      `    end`,
    );
  }
  if (mountLines.length > 0) {
    lines.push(
      `    if u.weapons and u.weapons[${Number(slotNum)}] then`,
      `      local m = u.weapons[${Number(slotNum)}]`,
      ...mountLines,
      `    end`,
    );
  }
  lines.push(...unitMirrorLines);
  return [
    ...lines,
  ];
}

function setNestedObjectPath(target, path, value) {
  const pathParts = String(path || '').split('.').filter(Boolean);
  if (!pathParts.length) return;
  let cursor = target;
  for (let index = 0; index < pathParts.length - 1; index += 1) {
    const part = pathParts[index];
    if (!cursor[part] || typeof cursor[part] !== 'object' || Array.isArray(cursor[part])) {
      cursor[part] = {};
    }
    cursor = cursor[part];
  }
  cursor[pathParts.at(-1)] = value;
}

function buildWeaponBlueprintPatchData(blueprint, weaponDefKey, slotNum) {
  const overrides = blueprint?.overrides || {};
  const weaponPatch = {};
  const mountPatch = {};
  const unitMirrorPatch = {};
  Object.entries(overrides)
    .map(([rawKey, value]) => [rawKey === 'cegtag' ? 'cegTag' : rawKey, value])
    .sort(([leftKey], [rightKey]) => compareCanonicalText(leftKey, rightKey))
    .forEach(([key, rawValue]) => {
      const parameter = getWeaponParameterDefinition(key);
      if (!parameter || parameter.deprecated) return;
      const value = normalizeBlueprintOverrideValue(parameter, rawValue);
      if (value === undefined) return;
      if (parameter.compileTarget === 'mount') {
        setNestedObjectPath(mountPatch, parameter.path, value);
      } else {
        setNestedObjectPath(weaponPatch, parameter.path, value);
      }
      if (parameter.unitMirrorPath) {
        setNestedObjectPath(unitMirrorPatch, parameter.unitMirrorPath, value);
      }
    });
  const hasWeapon = Object.keys(weaponPatch).length > 0;
  const hasMount = Object.keys(mountPatch).length > 0;
  const hasUnit = Object.keys(unitMirrorPatch).length > 0;
  if (!hasWeapon && !hasMount && !hasUnit) return null;
  const args = [
    JSON.stringify(weaponDefKey),
    hasWeapon ? serializeLuaTable(weaponPatch, { compact: true }) : 'nil',
  ];
  if (hasMount || hasUnit) {
    args.push(hasMount ? String(Number(slotNum)) : 'nil');
    args.push(hasMount ? serializeLuaTable(mountPatch, { compact: true }) : 'nil');
  }
  if (hasUnit) {
    args.push(serializeLuaTable(unitMirrorPatch, { compact: true }));
  }
  return `{${args.join(',')}}`;
}

export function generateSingleCloneLua(clone, weaponLibrary = []) {
  const baseId = clone.baseId.trim().toLowerCase();
  const newId = clone.newId.trim().toLowerCase();
  if (!baseId || !newId) return '';

  const displayName = clone.displayName?.trim() || '';
  const rawTooltip = clone.customTooltip?.trim() || clone.description?.trim() || '';
  const customTooltip = rawTooltip && rawTooltip !== displayName ? rawTooltip : '';
  const iconType = clone.iconType || '';
  const swaps = [];
  const patches = [];

  if (clone.weaponSwaps) {
    Object.entries(clone.weaponSwaps)
      .sort(([leftSlot], [rightSlot]) => Number(leftSlot) - Number(rightSlot) || compareCanonicalText(leftSlot, rightSlot))
      .forEach(([slotNum, swap]) => {
        const srcUnit = swap.sourceUnitId.trim().toLowerCase();
        const srcWep = swap.sourceWeaponDefKey.trim().toLowerCase();
        if (!srcUnit || !srcWep) return;
        const blueprint = swap.libraryWeaponId
          ? weaponLibrary.find(item => item.id === swap.libraryWeaponId)
          : null;
        const targetWep = blueprint ? getWeaponBlueprintDefinitionKey(blueprint) : srcWep;
        swaps.push(`{${Number(slotNum)},${JSON.stringify(srcUnit)},${JSON.stringify(srcWep)},${JSON.stringify(targetWep)}}`);
        if (blueprint) {
          const patchData = buildWeaponBlueprintPatchData(blueprint, targetWep, slotNum);
          if (patchData) patches.push(patchData);
        }
      });
  }

  const args = [JSON.stringify(baseId), JSON.stringify(newId)];
  if (displayName || customTooltip || iconType || swaps.length || patches.length) {
    args.push(displayName ? JSON.stringify(displayName) : 'nil');
  }
  if (customTooltip || iconType || swaps.length || patches.length) {
    args.push(customTooltip ? JSON.stringify(customTooltip) : 'nil');
  }
  if (iconType || swaps.length || patches.length) {
    args.push(iconType ? JSON.stringify(iconType) : 'nil');
  }
  if (swaps.length || patches.length) {
    args.push(swaps.length ? `{${swaps.join(',')}}` : 'nil');
  }
  if (patches.length) {
    args.push(`{${patches.join(',')}}`);
  }
  return `clone_unit(${args.join(',')})`;
}

export function traceAncestor(unitId, clones) {
  let currentId = unitId.trim().toLowerCase();
  const visited = new Set();
  for (let i = 0; i < 16; i++) {
    if (!currentId || visited.has(currentId)) {
      return currentId.trim();
    }
    visited.add(currentId);
    const parentClone = clones.find(c => c.newId.trim().toLowerCase() === currentId);
    if (!parentClone) {
      return currentId;
    }
    currentId = parentClone.baseId.trim().toLowerCase();
  }
  return currentId;
}

export function getBuildersOfUnit(unitId, buildOptions, clones = []) {
  const ancestorId = traceAncestor(unitId, clones).toLowerCase();
  if (!ancestorId) return [];
  
  const builders = [];
  for (const [builderId, options] of Object.entries(buildOptions)) {
    if (
      Array.isArray(options) &&
      options.some(opt => typeof opt === 'string' && opt.trim().toLowerCase() === ancestorId)
    ) {
      builders.push(builderId);
    }
  }
  return builders.sort(compareCanonicalText);
}

export function getClonesOfAncestor(ancestorId, clones) {
  const targetAncestor = traceAncestor(ancestorId, clones).toLowerCase();
  if (!targetAncestor) return [];
  
  const results = [];
  const visited = new Set();
  for (const clone of clones) {
    const cloneId = clone.newId.trim();
    if (
      cloneId &&
      traceAncestor(clone.baseId, clones).toLowerCase() === targetAncestor &&
      !visited.has(cloneId.toLowerCase())
    ) {
      visited.add(cloneId.toLowerCase());
      results.push(cloneId);
    }
  }
  return results;
}

function uniqueArray(arr) {
  const set = new Set();
  const result = [];
  for (const item of arr) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (!set.has(lower)) {
      set.add(lower);
      result.push(trimmed);
    }
  }
  return result;
}

export function findStepIndex(steps, builderId) {
  const trimmed = builderId.trim();
  if (!trimmed) return -1;
  return steps.findIndex(s => s.builderId === trimmed);
}

export function updateBuildMenuSteps(steps, clones, config) {
  let result = [...steps];
  
  // 1. Add cloned units to original builders
  for (const clone of clones) {
    if (clone.addToOriginalBuilders === false) continue;
    const newId = clone.newId.trim().toLowerCase();
    if (!newId) continue;
    
    for (const builderId of clone.builderIds) {
      const trimmedBuilder = builderId.trim();
      if (!trimmedBuilder) continue;
      
      const stepIdx = findStepIndex(result, trimmedBuilder);
      const step = stepIdx !== -1 ? result[stepIdx] : null;
      const add = step ? [...step.add] : [];
      const remove = step ? [...step.remove] : [];
      
      const isRemoved = new Set(remove.map(r => r.trim().toLowerCase())).has(newId);
      const isAlreadyAdded = new Set(add.map(a => a.toLowerCase())).has(newId);
      
      if (!isRemoved && !isAlreadyAdded) {
        result = upsertStep(result, {
          builderId: trimmedBuilder,
          add: [...add, newId],
          remove
        });
      }
    }
  }
  
  // 2. Process disabled units
  const disabledUnitIds = config?.disabledUnitIds;
  const buildOptions = config?.unitBuildOptions;
  if (disabledUnitIds && disabledUnitIds.length > 0 && buildOptions) {
    result = applyDisabledUnitsToSteps(result, disabledUnitIds, buildOptions, clones);
  }
  
  return result;
}

function upsertStep(steps, newStep) {
  const idx = steps.findIndex(s => s.builderId === newStep.builderId);
  if (idx === -1) {
    return [...steps, newStep];
  }
  const next = [...steps];
  next[idx] = newStep;
  return next;
}

function applyDisabledUnitsToSteps(steps, disabledIds, buildOptions, clones) {
  let result = [...steps];
  
  for (const id of uniqueArray(disabledIds)) {
    const list = [id, ...getClonesOfAncestor(id, clones)];
    const lowerSet = new Set(list.map(x => x.trim().toLowerCase()).filter(Boolean));
    const builders = getBuildersOfUnit(id, buildOptions, clones);
    
    for (const builderId of builders) {
      const step = result.find(s => s.builderId === builderId);
      const add = step ? [...step.add] : [];
      const remove = step ? [...step.remove] : [];
      const removeSet = new Set(remove.map(r => r.trim().toLowerCase()));
      const nextRemove = [...remove];
      
      for (const item of list) {
        const itemLower = item.trim().toLowerCase();
        if (itemLower && !removeSet.has(itemLower)) {
          removeSet.add(itemLower);
          nextRemove.push(item.trim());
        }
      }
      
      const nextAdd = add.filter(a => !lowerSet.has(a.trim().toLowerCase()));
      result = upsertStep(result, {
        builderId,
        add: nextAdd,
        remove: nextRemove
      });
    }
  }
  
  return result;
}

export function sortClonesDependency(clones) {
  const items = clones
    .filter(c => c.newId.trim() && c.baseId.trim())
    .sort((left, right) => compareCanonicalText(
      left.newId.trim().toLowerCase(),
      right.newId.trim().toLowerCase(),
    ));
  const newIds = new Set(items.map(c => c.newId.trim().toLowerCase()));
  const cloneMap = new Map(items.map(c => [c.newId.trim().toLowerCase(), c]));
  const result = [];
  const visited = new Set();
  
  const visit = (c) => {
    const key = c.newId.trim().toLowerCase();
    if (visited.has(key)) return;
    
    const parentKey = c.baseId.trim().toLowerCase();
    if (newIds.has(parentKey)) {
      const parent = cloneMap.get(parentKey);
      if (parent) visit(parent);
    }
    
    visited.add(key);
    result.push(c);
  };
  
  for (const item of items) {
    visit(item);
  }
  return result;
}

export function generateClonesBlockLua(clones, weaponLibrary = [], options = {}) {
  const sorted = sortClonesDependency(clones);
  if (sorted.length === 0) return '';

  const exportEnglishOnly = Boolean(options?.exportEnglishOnly);
  const langArray = exportEnglishOnly
    ? '{"en"}'
    : '{"en","de","fr","es","it","ru","zh","cs","hr","lt"}';

  const hasWeaponSwaps = sorted.some(clone => clone.weaponSwaps && Object.values(clone.weaponSwaps).some(
    swap => swap?.sourceUnitId?.trim() && swap?.sourceWeaponDefKey?.trim(),
  ));
  const hasWeaponPatches = hasWeaponSwaps && sorted.some(clone => Object.entries(clone.weaponSwaps || {}).some(
    ([slotNum, swap]) => {
      if (!swap?.libraryWeaponId) return false;
      const blueprint = weaponLibrary.find(item => item.id === swap.libraryWeaponId);
      if (!blueprint) return false;
      const targetWep = getWeaponBlueprintDefinitionKey(blueprint);
      return Boolean(buildWeaponBlueprintPatchData(blueprint, targetWep, slotNum));
    },
  ));

  const helpers = [
    `local function clone_copy(v)`,
    `  if type(v)~="table" then return v end`,
    `  local c={}`,
    `  for k,x in pairs(v) do c[clone_copy(k)]=clone_copy(x) end`,
    `  return c`,
    `end`,
    `local function clone_set_name(u,nm,tt)`,
    `  u.customparams=u.customparams or {}`,
    `  local c=u.customparams`,
    `  for _,lg in ipairs(${langArray}) do`,
    `    c["i18n_"..lg.."_humanname"]=nm`,
    `    c["i18n_"..lg.."_tooltip"]=tt`,
    `  end`,
    `end`,
    `local function clone_clean(u)`,
    `  u.maxthisunit=nil`,
    `  if u.customparams then u.customparams.raptorbuildmeta=nil end`,
    `end`,
    `local function clone_preserve_visuals(u,s)`,
    `  for _,f in ipairs({"objectname","script","buildpic","icontype","sfxtypes","sounds","featuredefs","corpse","explodeas","selfdestructas","weapondefs","weapons"}) do`,
    `    if s[f]~=nil then u[f]=clone_copy(s[f]) end`,
    `  end`,
    `  if type(s.customparams)=="table" then`,
    `    u.customparams=type(u.customparams)=="table" and u.customparams or {}`,
    `    for _,f in ipairs({"shield_radius","shield_power","shield_color_mult","shield_emit_height","shield_emit_offset"}) do`,
    `      if s.customparams[f]~=nil then u.customparams[f]=clone_copy(s.customparams[f]) end`,
    `    end`,
    `  end`,
    `end`,
    `local function clone_sync_shield_visuals(u)`,
    `  if type(u.weapons)~="table" or type(u.weapondefs)~="table" then return end`,
    `  for _,m in ipairs(u.weapons) do`,
    `    local dn=type(m)=="table" and m.def or nil`,
    `    if type(dn)=="string" then`,
    `      local dk=dn:lower()`,
    `      local wd=u.weapondefs[dk]`,
    `      if type(wd)~="table" then`,
    `        for ck,cv in pairs(u.weapondefs) do if type(ck)=="string" and ck:lower()==dk then wd=cv break end end`,
    `      end`,
    `      if type(wd)=="table" then`,
    `        local sh=type(wd.shield)=="table" and wd.shield or nil`,
    `        local r,p=(sh and sh.radius) or wd.shieldradius,(sh and sh.power) or wd.shieldpower`,
    `        if r~=nil or p~=nil then`,
    `          u.customparams=type(u.customparams)=="table" and u.customparams or {}`,
    `          if r~=nil then u.customparams.shield_radius=r end`,
    `          if p~=nil then u.customparams.shield_power=p end`,
    `          return`,
    `        end`,
    `      end`,
    `    end`,
    `  end`,
    `end`,
  ];

  if (hasWeaponSwaps) {
    helpers.push(
      `local function clone_swap_weapon(u,sl,su,sw,dw)`,
      `  dw=dw or sw`,
      `  local sd=UnitDefs[su]`,
      `  if sd and sd.weapondefs and sd.weapondefs[sw] then`,
      `    u.weapondefs=u.weapondefs or {}`,
      `    u.weapondefs[dw]=clone_copy(sd.weapondefs[sw])`,
      `  end`,
      `  u.weapons=u.weapons or {}`,
      `  u.weapons[sl]=u.weapons[sl] or {}`,
      `  u.weapons[sl].def=dw:upper()`,
      `  if sd and sd.weapons then`,
      `    for _,w in ipairs(sd.weapons) do`,
      `      if w.def and w.def:lower()==sw then`,
      `        for k,v in pairs(w) do if k~="def" then u.weapons[sl][k]=type(v)=="table" and clone_copy(v) or v end end`,
      `        break`,
      `      end`,
      `    end`,
      `  end`,
      `end`,
    );
  }

  if (hasWeaponPatches) {
    helpers.push(
      `local function clone_merge(t,p)`,
      `  for k,v in pairs(p) do`,
      `    if type(v)=="table" then if type(t[k])~="table" then t[k]={} end clone_merge(t[k],v) else t[k]=v end`,
      `  end`,
      `end`,
      `local function clone_patch(u,wd,wp,sl,mp,up)`,
      `  if wp and u.weapondefs and type(u.weapondefs[wd])=="table" then clone_merge(u.weapondefs[wd],wp) end`,
      `  if mp and u.weapons and type(u.weapons[sl])=="table" then clone_merge(u.weapons[sl],mp) end`,
      `  if up then clone_merge(u,up) end`,
      `end`,
    );
  }

  helpers.push(
    `local function clone_unit(s,n,nm,tt,ic,sw,ov)`,
    `  local src=UnitDefs[s]`,
    `  if not src or UnitDefs[n] then return end`,
    `  local u=clone_copy(src)`,
    `  UnitDefs[n]=u`,
    `  if UnitDefNames then UnitDefNames[n]=u end`,
    `  clone_clean(u)`,
    `  clone_preserve_visuals(u,src)`,
    `  local bo={}`,
    `  if type(src.buildoptions)=="table" then for _,x in ipairs(src.buildoptions) do if type(x)=="string" then bo[#bo+1]=x end end end`,
    `  u.buildoptions=bo`,
    `  if nm then clone_set_name(u,nm,tt or nm) end`,
    `  if ic then u.icontype=ic end`,
    hasWeaponSwaps ? `  if sw then for _,w in ipairs(sw) do clone_swap_weapon(u,w[1],w[2],w[3],w[4]) end end` : null,
    hasWeaponPatches ? `  if ov then for _,p in ipairs(ov) do clone_patch(u,p[1],p[2],p[3],p[4],p[5]) end end` : null,
    `  clone_sync_shield_visuals(u)`,
    `end`,
  );

  const helperLines = helpers.filter(Boolean).join('\n');
  const cloneCodes = sorted.map(clone => {
    const code = generateSingleCloneLua(clone, weaponLibrary);
    if (!code) return '';
    const cloneId = cleanHeaderValue(clone?.newId, 'clone');
    return `${CLONE_ENTRY_BEGIN} ${cloneId}\n${code}\n${CLONE_ENTRY_END} ${cloneId}`;
  }).filter(Boolean);
  return `${helperLines}\n${CLONE_HELPERS_END}\n\n${cloneCodes.join('\n')}`;
}

function generateRemoveTableLua(removeSet) {
  if (removeSet.size === 0) return 'local remove = {}';
  const lines = ['local remove = {'];
  for (const id of [...removeSet].sort(compareCanonicalText)) {
    lines.push(`  ["${escapeLuaString(id)}"] = true,`);
  }
  lines.push('}');
  return lines.join('\n');
}

function generateAddListLua(addArr) {
  if (addArr.length === 0) return 'local addList = {}';
  const lines = ['local addList = {'];
  for (const id of addArr) {
    lines.push(`  "${escapeLuaString(id)}",`);
  }
  lines.push('}');
  return lines.join('\n');
}





export function generateSingleBuilderDeltaLua(step) {
  const builderId = step.builderId.trim();
  if (!builderId) return '';
  
  const targetStr = `UnitDefs[${JSON.stringify(builderId)}]`;

  // If a custom drag-and-drop sorted order exists
  if (step.order && step.order.length > 0) {
    const listLua = step.order.map(id => `    ${JSON.stringify(id)},`).join('\n');
    return [
      `if ${targetStr} then`,
      `  if type(${targetStr}.buildoptions) ~= "table" then ${targetStr}.buildoptions = {} end`,
      `  ${targetStr}.buildoptions = {`,
      listLua,
      `  }`,
      `end`
    ].join('\n');
  }

  const removeSet = new Set(step.remove.map(r => r.trim().toLowerCase()).filter(Boolean));
  const addArr = step.add.map(a => a.trim()).filter(Boolean);
  
  return [
    `if ${targetStr} then`,
    `  local ud = ${targetStr}`,
    `  if type(ud.buildoptions) ~= "table" then ud.buildoptions = {} end`,
    `  local bo = ud.buildoptions`,
    `  ${generateRemoveTableLua(removeSet)}`,
    `  ${generateAddListLua(addArr)}`,
    `  local seen = {}`,
    `  local newBo = {}`,
    `  for _, u in ipairs(bo) do`,
    `    if type(u) == "string" then`,
    `      local ul = string.lower(u)`,
    `      if not remove[ul] then`,
    `        table.insert(newBo, u)`,
    `        seen[ul] = true`,
    `      end`,
    `    end`,
    `  end`,
    `  for _, u in ipairs(addList) do`,
    `    if type(u) == "string" then`,
    `      local ul = string.lower(u)`,
    `      if not seen[ul] then`,
    `        table.insert(newBo, u)`,
    `        seen[ul] = true`,
    `      end`,
    `    end`,
    `  end`,
    `  ud.buildoptions = newBo`,
    `end`
  ].join('\n');
}

export function generateBuildMenuBlockLua(steps, options = {}) {
  const compact = Boolean(options?.compactLuaFormatting);
  const activeSteps = steps
    .filter(s => s.builderId.trim() && (s.add.some(x => x.trim().length > 0) || s.remove.some(x => x.trim().length > 0) || (s.order && s.order.length > 0)))
    .sort((left, right) => compareCanonicalText(
      left.builderId.trim().toLowerCase(),
      right.builderId.trim().toLowerCase(),
    ));
  if (activeSteps.length === 0) return '';

  // BAR UnitDef IDs cannot contain whitespace. Encoding lists as one compact
  // string avoids repeating Lua quotes and commas for every roster entry;
  // the helper reconstructs the exact ordered table at runtime in all profiles.
  const helperFunc = compact
    ? `local function editp_bo(i,a,r,o)
  local u=UnitDefs and UnitDefs[i]
  if not u then return end
  if type(u.buildoptions)~="table" then u.buildoptions={} end
  if o then
    local t={}
    for x in string.gmatch(o,"%S+") do t[#t+1]=x end
    u.buildoptions=t
    return
  end
  local rm={}
  if r then for x in string.gmatch(r,"%S+") do rm[x]=true end end
  local seen={}
  local out={}
  for _,x in ipairs(u.buildoptions) do
    if type(x)=="string" then
      local k=string.lower(x)
      if not rm[k] then out[#out+1]=x seen[k]=true end
    end
  end
  if a then
    for x in string.gmatch(a,"%S+") do
      local k=string.lower(x)
      if not seen[k] then out[#out+1]=x seen[k]=true end
    end
  end
  u.buildoptions=out
end`
    : `local function editp_bo(id, add, remove, order)
  local u = UnitDefs and UnitDefs[id]
  if not u then return end
  if type(u.buildoptions) ~= "table" then u.buildoptions = {} end
  if order then
    local nextBo = {}
    for item in string.gmatch(order, "%S+") do nextBo[#nextBo + 1] = item end
    u.buildoptions = nextBo
    return
  end
  local rm = {}
  if remove then for item in string.gmatch(remove, "%S+") do rm[item] = true end end
  local seen, out = {}, {}
  for _, item in ipairs(u.buildoptions) do
    if type(item) == "string" then
      local key = string.lower(item)
      if not rm[key] then out[#out + 1] = item seen[key] = true end
    end
  end
  if add then
    for item in string.gmatch(add, "%S+") do
      local key = string.lower(item)
      if not seen[key] then out[#out + 1] = item seen[key] = true end
    end
  end
  u.buildoptions = out
end`;
  const encodeIdList = ids => ids.length > 0
    ? JSON.stringify(ids.join(' '))
    : 'nil';
  const sep = compact ? ',' : ', ';
  const calls = activeSteps.map(step => {
    const builderId = step.builderId.trim().toLowerCase();
    const addList = step.add.map(a => a.trim().toLowerCase()).filter(Boolean);
    const removeList = step.remove.map(r => r.trim().toLowerCase()).filter(Boolean);
    const orderList = (step.order || []).map(id => id.trim().toLowerCase()).filter(Boolean);
    return `editp_bo(${[JSON.stringify(builderId), encodeIdList(addList), encodeIdList(removeList), encodeIdList(orderList)].join(sep)})`;
  });
  return `${helperFunc}\n${calls.join('\n')}`;
}

function removeExcludedCloneReferences(steps, clones) {
  const cloneIds = new Set(
    clones
      .map(clone => clone.newId?.trim().toLowerCase())
      .filter(Boolean)
  );
  if (cloneIds.size === 0) return steps;

  return steps
    .map(step => ({
      ...step,
      add: (step.add || []).filter(id => !cloneIds.has(id.trim().toLowerCase())),
      remove: (step.remove || []).filter(id => !cloneIds.has(id.trim().toLowerCase())),
      order: (step.order || []).filter(id => !cloneIds.has(id.trim().toLowerCase())),
    }))
    .filter(step => step.add.length > 0 || step.remove.length > 0 || step.order.length > 0);
}

export function stripBlock(luaScript, beginMarker, endMarker) {
  const trimScript = luaScript.replace(/\s+$/, '');
  const startIdx = trimScript.indexOf(beginMarker);
  const endIdx = trimScript.indexOf(endMarker);
  
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return trimScript;
  }
  
  const before = trimScript.slice(0, startIdx).replace(/\s+$/, '');
  const after = trimScript.slice(endIdx + endMarker.length).replace(/^\s*/, '');
  return [before, after].filter(s => s.length > 0).join('\n\n');
}

export function extractBlock(luaScript, beginMarker, endMarker) {
  const trimScript = luaScript.replace(/\s+$/, '');
  const startIdx = trimScript.indexOf(beginMarker);
  const endIdx = trimScript.indexOf(endMarker);
  
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return null;
  }
  return trimScript.slice(startIdx, endIdx + endMarker.length);
}

export function generateCarrierLinkagesBlockLua(tweaksOrEntries = {}) {
  let entries = [];
  if (Array.isArray(tweaksOrEntries)) {
    entries = [...tweaksOrEntries].sort((left, right) => compareCanonicalText(
      String(left?.unitId || '').trim().toLowerCase(),
      String(right?.unitId || '').trim().toLowerCase(),
    ));
  } else if (tweaksOrEntries && typeof tweaksOrEntries === 'object') {
    entries = Object.entries(tweaksOrEntries)
      .sort(([leftId], [rightId]) => compareCanonicalText(
        String(leftId).trim().toLowerCase(),
        String(rightId).trim().toLowerCase(),
      ))
      .map(([unitId, unitTweaks]) => {
        if (!unitTweaks || typeof unitTweaks !== 'object') return null;
        // Canonical carrier edits live in weapon_slot_<n>_* and are compiled
        // by tweakunits. Only recognize the explicit legacy UnitDef-level
        // workbench shape here so the same linkage is never emitted twice.
        const primaryChild = unitTweaks['customparams.carried_unit'] || '';
        if (!primaryChild) return null;

        const spawnsNameVal = unitTweaks.editp_carrier_roster
          || unitTweaks['customparams.spawns_name']
          || primaryChild;

        const allChildren = String(spawnsNameVal)
          .split(/[\s,]+/)
          .map(s => s.trim().toLowerCase())
          .filter(Boolean);
        const payloadCount = Math.max(1, allChildren.length);
        const alignNumericValues = (rawValue, fallback, minimum = 0) => {
          const parsed = String(rawValue ?? '')
            .trim()
            .split(/\s+/)
            .map(value => Number(value))
            .filter(Number.isFinite)
            .map(value => Math.max(minimum, Math.round(value)));
          return Array.from({ length: payloadCount }, (_, index) => (
            parsed[index] ?? parsed[parsed.length - 1] ?? fallback
          ));
        };

        const deathBehavior = String(unitTweaks['customparams.carrierdeaththroe'] || 'death').toLowerCase();
        const rawDroneAmmo = unitTweaks['customparams.droneammo'];
        const maxUnitsList = alignNumericValues(unitTweaks['customparams.maxunits'], 1, 1);
        const maxUnitsStr = maxUnitsList.join(' ');
        const droneAmmoStr = alignNumericValues(rawDroneAmmo, 0, 0).join(' ');

        const startingCountStr = alignNumericValues(
          unitTweaks['customparams.startingdronecount'],
          0,
          0,
        ).map((value, index) => Math.min(value, maxUnitsList[index])).join(' ');

        const manualDroneValue = unitTweaks['customparams.manualdrones'];
        const manualDrones = manualDroneValue !== undefined
          && !['false', '0', 'off', 'no'].includes(String(manualDroneValue).trim().toLowerCase());
        const requestedDroneAirTime = Number(unitTweaks['customparams.droneairtime']);
        const droneAirTime = Number.isFinite(requestedDroneAirTime) && requestedDroneAirTime > 0
          ? requestedDroneAirTime
          : (deathBehavior === 'death' ? null : 31536000);
        const spawnMetal = Number(unitTweaks['customparams.spawn_metal_cost'] || unitTweaks['customparams.metalcost'] || 100);
        const spawnEnergy = Number(unitTweaks['customparams.spawn_energy_cost'] || unitTweaks['customparams.energycost'] || 1000);
        const spawnInterval = Number(unitTweaks['customparams.spawn_interval'] || unitTweaks['customparams.spawnrate'] || 5);
        const dockToHealThreshold = Number(unitTweaks['customparams.docktohealthreshold'] ?? 30);
        const dockingValue = unitTweaks['customparams.enabledocking'];
        const dockingEnabled = dockingValue === undefined
          ? true
          : !['false', '0'].includes(String(dockingValue).toLowerCase());

        return {
          unitId,
          primaryChild,
          allChildren,
          targetWeaponDef: String(unitTweaks.editp_carrier_weapondef || '').trim().toLowerCase(),
          spawnsSurface: String(unitTweaks['customparams.spawns_surface'] || '').trim().toUpperCase(),
          deathBehavior: ['death', 'control', 'capture', 'release', 'parasite'].includes(deathBehavior)
            ? deathBehavior
            : 'death',
          dockingEnabled,
          droneAmmo: droneAmmoStr,
          droneAmmoStr,
          maxUnits: maxUnitsStr,
          maxUnitsStr,
          startingDroneCount: startingCountStr,
          startingCountStr,
          manualDrones,
          droneAirTime,
          spawnMetal: Number.isFinite(spawnMetal) ? spawnMetal : 100,
          spawnEnergy: Number.isFinite(spawnEnergy) ? spawnEnergy : 1000,
          spawnInterval: Number.isFinite(spawnInterval) ? spawnInterval : 5,
          dockToHealThreshold: Number.isFinite(dockToHealThreshold)
            ? Math.max(0, Math.min(100, dockToHealThreshold))
            : 30,
        };
      })
      .filter(Boolean);
  }

  if (entries.length === 0) return '';

  return `${CARRIER_LINKAGE_BEGIN}
local editp_carrier_linkages = ${serializeLuaTable({ entries })}

local function editp_find_carrier_weapondef(unitDef, requestedKey)
  if type(unitDef.weapondefs) ~= "table" then return nil end
  if requestedKey and requestedKey ~= "" then
    local requested = unitDef.weapondefs[string.lower(requestedKey)]
    if type(requested) == "table" then return requested end
  end
  for _, candidate in pairs(unitDef.weapondefs) do
    if type(candidate) == "table"
      and type(candidate.customparams) == "table"
      and candidate.customparams.carried_unit then
      return candidate
    end
  end
  local firstMount = type(unitDef.weapons) == "table" and unitDef.weapons[1] or nil
  local firstKey = firstMount and firstMount.def and string.lower(firstMount.def) or nil
  return firstKey and unitDef.weapondefs[firstKey] or nil
end

for _, entry in ipairs(editp_carrier_linkages.entries) do
  local u = UnitDefs and UnitDefs[entry.unitId]
  if u then
    local maxUnitsStr = tostring(entry.maxUnits)
    local startingCountStr = tostring(entry.startingDroneCount)
    local intervalStr = tostring(entry.spawnInterval)
    local metalStr = tostring(entry.spawnMetal)
    local energyStr = tostring(entry.spawnEnergy)
    local wDef = editp_find_carrier_weapondef(u, entry.targetWeaponDef)
    if wDef then
      wDef.customparams = wDef.customparams or {}
      wDef.customparams.carried_unit = table.concat(entry.allChildren, " ")
      wDef.customparams.maxunits = maxUnitsStr
      wDef.customparams.droneammo = tostring(entry.droneAmmoStr or entry.maxUnitsStr)
      wDef.customparams.startingdronecount = startingCountStr
      wDef.customparams.spawnrate = intervalStr
      wDef.customparams.metalcost = metalStr
      wDef.customparams.energycost = energyStr
      wDef.customparams.carrierdeaththroe = entry.deathBehavior
      wDef.customparams.manualdrones = entry.manualDrones and "1" or nil
      wDef.customparams.droneairtime = entry.droneAirTime and tostring(entry.droneAirTime) or nil
      wDef.customparams.enabledocking = entry.dockingEnabled and "1" or "0"
      wDef.customparams.docktohealthreshold = entry.dockToHealThreshold
      if entry.spawnsSurface and entry.spawnsSurface ~= "" then
        wDef.customparams.spawns_surface = entry.spawnsSurface
      end
    end
  end
end
${CARRIER_LINKAGE_END}`;
}

export function compileTweakDefsLua({ 
  currentTweakDefsLua, 
  customUnitClones, 
  buildMenuWizardSteps, 
  disabledUnitIds, 
  unitBuildOptions,
  projectMeta,
  compileFlags,
  weaponLibrary = [],
  deathExplosionTweaks = [],
  supportingWeaponDefs = [],
  tweaks = {},
  sharedTraitGroups = [],
}) {
  const normalizedCurrentLua = String(currentTweakDefsLua || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  // Remove both legacy and current generated headers before rebuilding them.
  const strippedText = normalizedCurrentLua
    .replace(/^--[^\n]*\n(?=-- Author:)/, '')
    .replace(/^-- Mod Name:.*[\r\n]*/gm, '')
    .replace(/^-- Author:.*[\r\n]*/gm, '')
    .replace(/^-- Description:.*[\r\n]*/gm, '')
    .replace(/^-- Generated with BAR Tweaksmith.*[\r\n]*/gm, '')
    .replace(/^-- Generated with BAR Editor.*[\r\n]*/gm, '')
    .replace(/^-- ----------------------------------------------------[\r\n]*/gm, '')
    .trim();

  const cleanBody = stripBlock(stripBlock(stripBlock(stripBlock(
    stripBlock(stripBlock(
      stripBlock(
        strippedText,
        LEGACY_BUILDMENU_BEGIN,
        LEGACY_BUILDMENU_END,
      ), BUILDMENU_BEGIN, BUILDMENU_END),
      DEATH_PROFILE_BEGIN,
      DEATH_PROFILE_END,
    ), SUPPORTING_WEAPONDEFS_BEGIN, SUPPORTING_WEAPONDEFS_END),
    CARRIER_LINKAGE_BEGIN, CARRIER_LINKAGE_END
  ), UNIT_TWEAKS_BEGIN, UNIT_TWEAKS_END), CLONES_BEGIN, CLONES_END).trim();
  
  const includeCloneDefinitions = compileFlags?.includeClones ?? true;
  const orderedClones = sortClonesDependency(customUnitClones || []);
  const clonesBlock = includeCloneDefinitions
    ? generateClonesBlockLua(orderedClones, weaponLibrary, { exportEnglishOnly: compileFlags?.exportEnglishOnly })
    : '';
  
  const menuConfig = { disabledUnitIds, unitBuildOptions };
  const safeBuildMenuSteps = includeCloneDefinitions
    ? buildMenuWizardSteps
    : removeExcludedCloneReferences(buildMenuWizardSteps, orderedClones);
  const updatedSteps = updateBuildMenuSteps(
    safeBuildMenuSteps,
    includeCloneDefinitions ? orderedClones : [],
    menuConfig
  );
  const buildMenuBlock = (compileFlags?.includeRosters ?? true)
    ? generateBuildMenuBlockLua(updatedSteps, { compactLuaFormatting: compileFlags?.compactLuaFormatting })
    : '';
  const sharedTraitsBlock = generateSharedTraitsBlockLua(sharedTraitGroups, {
    compactLuaFormatting: compileFlags?.compactLuaFormatting,
  });
  const deathProfileBlock = generateDeathProfilesBlockLua(deathExplosionTweaks, {
    compactLuaFormatting: compileFlags?.compactLuaFormatting,
  });
  const reachableSupportingWeaponDefs = resolveSupportingWeaponDefReachability({
    definitions: supportingWeaponDefs,
    tweaks,
    clones: includeCloneDefinitions ? orderedClones : [],
    weaponLibrary,
  }).included;
  const supportingWeaponDefsBlock = generateSupportingWeaponDefsBlockLua(reachableSupportingWeaponDefs, {
    compactLuaFormatting: compileFlags?.compactLuaFormatting,
  });
  const carrierLinkagesBlock = generateCarrierLinkagesBlockLua(tweaks);
  
  const parts = [];
  if (cleanBody.length > 0) parts.push(cleanBody);
  if (clonesBlock.length > 0) {
    parts.push(`${CLONES_BEGIN}\ndo\n${clonesBlock}\nend\n${CLONES_END}`);
  }
  if (sharedTraitsBlock.length > 0) parts.push(sharedTraitsBlock);
  if (carrierLinkagesBlock.length > 0) parts.push(carrierLinkagesBlock);
  if (supportingWeaponDefsBlock.length > 0) parts.push(supportingWeaponDefsBlock);
  if (buildMenuBlock.length > 0) {
    parts.push(`${BUILDMENU_BEGIN}\n${buildMenuBlock}\n${BUILDMENU_END}`);
  }
  if (deathProfileBlock.length > 0) parts.push(deathProfileBlock);
  const headerLines = [];
  if (projectMeta) {
    const projectTitle = cleanHeaderValue(projectMeta.name, 'BAR Editor Mod');
    headerLines.push(
      `--${projectTitle}`,
      `-- Author: ${cleanHeaderValue(projectMeta.author, 'BAR Editor')}`,
      `-- Description: ${cleanHeaderValue(projectMeta.desc)}`,
      `-- Generated with BAR Editor`,
      `-- ----------------------------------------------------`
    );
  }
  const headerStr = headerLines.length > 0 ? headerLines.join('\n') + '\n\n' : '';

  return (headerStr + parts.join('\n\n')).replace(/\r\n?/g, '\n').trimEnd();
}
