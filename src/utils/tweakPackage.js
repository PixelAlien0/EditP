import luaparse from 'luaparse';
import { STAT_KEYS } from '../config/editorParameters.js';
import {
  WEAPON_PARAMETER_CATALOG,
  WEAPON_SLOT_BOOLEAN_PARAMS,
  WEAPON_SLOT_MOUNT_PARAMS,
  WEAPON_SLOT_STRING_PARAMS,
} from '../config/weaponParameters.js';

export const MAX_TWEAK_MODULE_BYTES = 1024 * 1024;
export const MAX_TWEAK_PACKAGE_BYTES = 5 * 1024 * 1024;

const FIELD_PATTERN = /^tweak(defs|units)([1-9]|1\d|2\d)?$/i;
// Carrier and projectile-spawner parameters belong to WeaponDef.customparams.
// UnitDef.customparams with the same names may be consumed by arbitrary mod
// code, so the analyzer reports them but never converts them into editor fields.
const SUPPORTED_UNIT_CUSTOM_PARAMS = new Set();
const weaponCustomParameters = WEAPON_PARAMETER_CATALOG.filter(parameter => (
  parameter.path.startsWith('customparams.')
));
const SUPPORTED_WEAPON_CUSTOM_PARAMS = new Set(
  weaponCustomParameters.map(parameter => parameter.path.slice('customparams.'.length)),
);
const SUPPORTED_UNIT_FIELDS = new Set([
  'metalcost', 'energycost', 'buildtime', 'health', 'maxvelocity', 'acceleration',
  'brakerate', 'turnrate', 'mass', 'sightdistance', 'radardistance', 'sonardistance',
  'workertime', 'metalmake', 'energymake', 'metalstorage', 'energystorage',
]);
const WEAPON_CUSTOM_TO_EDITOR_KEY = Object.freeze(Object.fromEntries(
  weaponCustomParameters.map(parameter => [
    parameter.path.slice('customparams.'.length),
    parameter.key,
  ]),
));
const DIRECT_WEAPON_FIELDS = new Set([
  'range', 'accuracy', 'sprayangle', 'burst', 'burstrate', 'projectiles', 'stockpile',
  'stockpiletime', 'flighttime', 'wobble', 'dance', 'tolerance', 'firetolerance',
  'edgeeffectiveness', 'impulsefactor', 'impulseboost', 'energypershot', 'metalpershot',
  'paralyzer', 'paralyzetime', 'movingaccuracy', 'predictboost', 'leadlimit', 'leadbonus',
  'heightmod', 'heightboostfactor', 'hightrajectory', 'trajectoryheight', 'tracks',
  'turnrate', 'startvelocity', 'weaponacceleration', 'weaponvelocity', 'reloadtime',
  'areaofeffect', 'weapontype', 'cegtag', 'model', 'explosiongenerator', 'rgbcolor',
  'rgbcolor2', 'soundstart', 'soundhit', 'soundhitwet', 'soundhitdry', 'texture1',
  'texture2', 'texture3', 'colormap', 'interceptedbyshieldtype', 'collisionsize',
  'numbounce', 'bounceslip', 'bouncerebound', 'beamtime', 'minintensity', 'duration',
  'falloffrate', 'thickness', 'corethickness', 'laserflaresize', 'intensity',
  'weapontimer', 'windup', 'firestarter', 'explosionspeed', 'camerashake', 'cratermult',
  'craterboost', 'craterareaofeffect', 'scarttl', 'beamttl', 'beamdecay', 'targetable',
  'interceptor', 'coverage', 'soundstartvolume', 'soundhitvolume', 'soundhitwetvolume',
  'soundhitdryvolume', 'smokecolor', 'smokeperiod', 'smokesize', 'smoketime', 'size',
  'sizedecay', 'sizegrowth', 'alphadecay', 'stages', 'tilelength', 'scrollspeed',
  'dyndamageexp', 'dyndamagemin', 'dyndamagerange',
]);
const DIRECT_WEAPON_EXPECTED_TYPES = new Map();
WEAPON_PARAMETER_CATALOG.forEach(parameter => {
  if (parameter.compileTarget !== 'weapondef' || parameter.path.includes('.')) return;
  const key = parameter.path.toLowerCase();
  const expected = parameter.acceptedTypes || [parameter.valueType];
  const current = DIRECT_WEAPON_EXPECTED_TYPES.get(key);
  if (!current) DIRECT_WEAPON_EXPECTED_TYPES.set(key, expected);
  else if (JSON.stringify(current) !== JSON.stringify(expected)) DIRECT_WEAPON_EXPECTED_TYPES.set(key, null);
});
const UNIT_FIELD_TO_EDITOR_KEY = new Map();
const UNIT_CUSTOM_TO_EDITOR_KEY = new Map();
STAT_KEYS.forEach(parameter => {
  if (parameter.output === 'tweakdefs') return;
  const sourceKey = String(parameter.patchKey || parameter.key).toLowerCase();
  if (parameter.nestedIn === 'customparams') UNIT_CUSTOM_TO_EDITOR_KEY.set(sourceKey, parameter.key);
  else {
    UNIT_FIELD_TO_EDITOR_KEY.set(String(parameter.key).toLowerCase(), parameter.key);
    UNIT_FIELD_TO_EDITOR_KEY.set(sourceKey, parameter.key);
  }
});
const WEAPON_PATH_TO_EDITOR_KEY = new Map(
  [...WEAPON_PARAMETER_CATALOG]
    .reverse()
    .map(parameter => [parameter.path.toLowerCase(), parameter.key]),
);
const UNIT_FIELD_EXPECTED_TYPES = new Map();
const UNIT_CUSTOM_EXPECTED_TYPES = new Map();
STAT_KEYS.forEach(parameter => {
  if (parameter.output === 'tweakdefs') return;
  const target = parameter.nestedIn === 'customparams' ? UNIT_CUSTOM_EXPECTED_TYPES : UNIT_FIELD_EXPECTED_TYPES;
  [parameter.key, parameter.patchKey].filter(Boolean).forEach(key => {
    const normalized = String(key).replace(/^customparams\./i, '').toLowerCase();
    target.set(normalized, parameter.type);
  });
});
const WEAPON_CUSTOM_EXPECTED_TYPES = new Map(
  weaponCustomParameters.map(parameter => [
    parameter.path.slice('customparams.'.length),
    parameter.acceptedTypes,
  ]),
);
const ASSET_FIELD_KINDS = Object.freeze({
  objectname: 'model', script: 'script', buildpic: 'artwork', model: 'projectile model',
  cegtag: 'CEG', explosiongenerator: 'CEG', soundstart: 'sound', soundhit: 'sound',
  soundhitwet: 'sound', soundhitdry: 'sound', texture1: 'texture', texture2: 'texture', texture3: 'texture',
});
const ADDITIONAL_ENGINE_BOOLEAN_FIELDS = new Set([
  'activatewhenbuilt', 'builder', 'canfly', 'canmove', 'canpatrol', 'canguard', 'canstop',
  'canrepeat', 'canrestore', 'canload', 'canunload', 'canhover', 'floater', 'reclaimable',
  'capturable', 'repairable', 'onoffable', 'levelground', 'usebuildinggrounddecal',
]);
const GENERIC_FIELD_EXPECTED_TYPES = new Map();
const addGenericExpectation = (field, type) => {
  if (!field || !type) return;
  const normalized = String(field).toLowerCase();
  const normalizedType = Array.isArray(type) && type.length === 1 ? type[0] : type;
  const current = GENERIC_FIELD_EXPECTED_TYPES.get(normalized);
  if (!current) GENERIC_FIELD_EXPECTED_TYPES.set(normalized, normalizedType);
  else if (current !== normalizedType) GENERIC_FIELD_EXPECTED_TYPES.set(normalized, null);
};
UNIT_FIELD_EXPECTED_TYPES.forEach((type, field) => addGenericExpectation(field, type));
UNIT_CUSTOM_EXPECTED_TYPES.forEach((type, field) => addGenericExpectation(field, type));
WEAPON_CUSTOM_EXPECTED_TYPES.forEach((type, field) => addGenericExpectation(field, type));
WEAPON_SLOT_BOOLEAN_PARAMS.forEach(field => addGenericExpectation(field, 'boolean'));
WEAPON_SLOT_STRING_PARAMS.forEach(field => addGenericExpectation(field, 'string'));
ADDITIONAL_ENGINE_BOOLEAN_FIELDS.forEach(field => addGenericExpectation(field, 'boolean'));
DIRECT_WEAPON_FIELDS.forEach(field => addGenericExpectation(
  field,
  DIRECT_WEAPON_EXPECTED_TYPES.get(field)
    || (ASSET_FIELD_KINDS[field] ? 'string' : 'number')
));
const UNSUPPORTED_LITERAL = Symbol('unsupported-lua-literal');

export const ANALYZER_CONFIDENCE = Object.freeze({
  EXACT: 'exact',
  PROBABLE: 'probable',
  DYNAMIC: 'dynamic',
});

function byteLength(value) {
  return new TextEncoder().encode(value).byteLength;
}

function hashText(value) {
  let left = 0x811c9dc5;
  let right = 0x9e3779b9;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    left = Math.imul(left ^ code, 0x01000193);
    right = Math.imul(right ^ code, 0x85ebca6b);
  }
  return `${(left >>> 0).toString(16).padStart(8, '0')}${(right >>> 0).toString(16).padStart(8, '0')}`;
}

function decodeBase64(payload) {
  const normalized = String(payload || '').trim().replace(/-/g, '+').replace(/_/g, '/');
  if (!normalized || /[^A-Za-z0-9+/=]/.test(normalized)) throw new Error('Payload is not valid Base64.');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function looksLikeLua(value) {
  const source = String(value || '').trim();
  return /\b(UnitDefs|WeaponDefs|return|local|function|for|if|do)\b|^(?:\s*--[^\r\n]*(?:\r?\n|$))*\s*\{/.test(source);
}

function scalarFromLua(value) {
  const source = String(value || '').trim();
  if (/^[-+]?\d+(?:\.\d+)?(?:e[-+]?\d+)?$/i.test(source)) return Number(source);
  if (source === 'true') return true;
  if (source === 'false') return false;
  const quoted = source.match(/^(?:"((?:\\.|[^"])*)"|'((?:\\.|[^'])*)')$/s);
  if (!quoted) return undefined;
  return (quoted[1] ?? quoted[2]).replace(/\\([\\"'])/g, '$1').replace(/\\n/g, '\n');
}

function labelFromLua(rawLua, fallback) {
  const comment = String(rawLua || '').match(/^\s*--\s*([^\r\n]+)/);
  return comment?.[1]?.trim().slice(0, 160) || fallback;
}

function literalFromAst(node) {
  if (!node) return UNSUPPORTED_LITERAL;
  if (node.type === 'StringLiteral') {
    if (typeof node.value === 'string') return node.value;
    const decoded = scalarFromLua(node.raw);
    return typeof decoded === 'string' ? decoded : UNSUPPORTED_LITERAL;
  }
  if (node.type === 'NumericLiteral' || node.type === 'BooleanLiteral') return node.value;
  if (node.type === 'NilLiteral') return UNSUPPORTED_LITERAL;
  if (node.type === 'UnaryExpression' && node.operator === '-') {
    const value = literalFromAst(node.argument);
    return typeof value === 'number' ? -value : UNSUPPORTED_LITERAL;
  }
  if (node.type !== 'TableConstructorExpression') return UNSUPPORTED_LITERAL;
  const result = {};
  let arrayIndex = 1;
  node.fields.forEach(field => {
    let key;
    if (field.type === 'TableKeyString') key = field.key.name;
    else if (field.type === 'TableKey') key = literalFromAst(field.key);
    else if (field.type === 'TableValue') key = arrayIndex++;
    if ((typeof key !== 'string' && typeof key !== 'number') || key === UNSUPPORTED_LITERAL) return;
    const value = literalFromAst(field.value);
    if (value !== UNSUPPORTED_LITERAL) result[String(key).toLowerCase()] = value;
  });
  return result;
}

function getLiteralPath(object, path) {
  return path.split('.').reduce((value, key) => (
    value && typeof value === 'object' ? value[key.toLowerCase()] : undefined
  ), object);
}

function isLiteralScalar(value) {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

function literalStringArray(value) {
  if (!value || typeof value !== 'object') return null;
  const entries = Object.entries(value)
    .map(([key, item]) => [Number(key), item])
    .filter(([key, item]) => Number.isInteger(key) && key > 0 && typeof item === 'string')
    .sort(([left], [right]) => left - right);
  if (!entries.length || entries.some(([key], index) => key !== index + 1)) return null;
  return entries.map(([, item]) => item.toLowerCase());
}

function weaponDefDependencies(definition) {
  const clusterDef = definition?.customparams?.cluster_def;
  return typeof clusterDef === 'string' && clusterDef.trim()
    ? [clusterDef.trim().toLowerCase()]
    : [];
}

function wrapBareTableSource(source) {
  const value = String(source || '');
  const match = value.match(/^(\s*(?:--[^\r\n]*(?:\r?\n|$)\s*)*)\{/);
  if (!match) return value;
  return `${match[1]}return ${value.slice(match[1].length)}`;
}

function parseLiteralUnitTable(source) {
  try {
    const wrapped = wrapBareTableSource(source);
    const ast = luaparse.parse(wrapped, { luaVersion: '5.1', comments: false });
    const returnStatement = ast.body.find(statement => statement.type === 'ReturnStatement');
    const root = literalFromAst(returnStatement?.arguments?.[0]);
    return root && typeof root === 'object' && root !== UNSUPPORTED_LITERAL ? root : null;
  } catch {
    return null;
  }
}

function extractUnitPatchDetails(unitId, unitPatch, origin = 'literal-table') {
  const conversions = [];
  const supportingWeaponDefs = [];
  let weaponDefCount = 0;
  if (!unitPatch || typeof unitPatch !== 'object') return { conversions, weaponDefCount, supportingWeaponDefs };
  const normalizedUnitId = String(unitId).toLowerCase();
  const buildOptions = literalStringArray(unitPatch.buildoptions);
  if (buildOptions) conversions.push({ type: 'build-roster', builderId: normalizedUnitId, unitIds: buildOptions, origin });
  Object.entries(unitPatch).forEach(([sourceKey, value]) => {
    const editorKey = UNIT_FIELD_TO_EDITOR_KEY.get(sourceKey);
    if (editorKey && isLiteralScalar(value)) conversions.push({ type: 'unit-parameter', unitId: normalizedUnitId, key: editorKey, value, origin });
  });
  const customParams = unitPatch.customparams;
  if (customParams && typeof customParams === 'object') {
    Object.entries(customParams).forEach(([sourceKey, value]) => {
      const editorKey = UNIT_CUSTOM_TO_EDITOR_KEY.get(sourceKey)
        || (SUPPORTED_UNIT_CUSTOM_PARAMS.has(sourceKey) ? `customparams.${sourceKey}` : null);
      if (editorKey && isLiteralScalar(value)) conversions.push({ type: 'unit-parameter', unitId: normalizedUnitId, key: editorKey, value, origin });
    });
  }

  const mounts = unitPatch.weapons && typeof unitPatch.weapons === 'object' ? unitPatch.weapons : {};
  const defSlots = new Map();
  Object.entries(mounts).forEach(([slotKey, mount]) => {
    if (!mount || typeof mount !== 'object') return;
    const slot = Number(slotKey);
    if (!Number.isInteger(slot) || slot < 1) return;
    const defKey = typeof mount.def === 'string' ? mount.def.toLowerCase() : '';
    if (defKey) defSlots.set(defKey, [...(defSlots.get(defKey) || []), slot]);
    ['onlytargetcategory', 'badtargetcategory', ...WEAPON_SLOT_MOUNT_PARAMS].forEach(key => {
      const value = mount[key.toLowerCase()];
      if (isLiteralScalar(value)) conversions.push({ type: 'weapon-parameter', unitId: normalizedUnitId, weaponDefKey: defKey, slot, key, value, origin });
    });
  });

  const weaponDefs = unitPatch.weapondefs && typeof unitPatch.weapondefs === 'object' ? unitPatch.weapondefs : {};
  const dependencyUsers = new Map();
  Object.entries(weaponDefs).forEach(([weaponDefKey, weaponDef]) => {
    weaponDefDependencies(weaponDef).forEach(dependency => {
      dependencyUsers.set(dependency, [...(dependencyUsers.get(dependency) || []), weaponDefKey.toLowerCase()]);
    });
  });
  Object.entries(weaponDefs).forEach(([weaponDefKey, weaponDef]) => {
    if (!weaponDef || typeof weaponDef !== 'object') return;
    weaponDefCount += 1;
    const values = new Map();
    WEAPON_PATH_TO_EDITOR_KEY.forEach((editorKey, path) => {
      const value = getLiteralPath(weaponDef, path);
      if (isLiteralScalar(value)) values.set(editorKey, value);
    });
    Object.entries(weaponDef).forEach(([sourceKey, value]) => {
      if (!isLiteralScalar(value)) return;
      const editorKey = WEAPON_PATH_TO_EDITOR_KEY.get(sourceKey)
        || (WEAPON_SLOT_BOOLEAN_PARAMS.has(sourceKey) || WEAPON_SLOT_STRING_PARAMS.has(sourceKey) || DIRECT_WEAPON_FIELDS.has(sourceKey) ? sourceKey : null);
      if (editorKey) values.set(editorKey, value);
    });
    const slots = defSlots.get(weaponDefKey.toLowerCase()) || [null];
    values.forEach((value, key) => slots.forEach(slot => conversions.push({
      type: 'weapon-parameter', unitId: normalizedUnitId, weaponDefKey: weaponDefKey.toLowerCase(),
      ...(slot ? { slot } : {}), key, value, origin,
    })));
    const normalizedKey = weaponDefKey.toLowerCase();
    const mountedSlots = defSlots.get(normalizedKey) || [];
    const referencedBy = dependencyUsers.get(normalizedKey) || [];
    supportingWeaponDefs.push({
      ownerUnitId: normalizedUnitId,
      key: normalizedKey,
      label: normalizedKey.toUpperCase(),
      definition: weaponDef,
      role: referencedBy.length ? 'dependency' : mountedSlots.length ? 'mounted' : 'auxiliary',
      mountedSlots,
      dependencies: weaponDefDependencies(weaponDef),
      referencedBy,
      mode: 'replace',
      origin,
    });
  });
  return { conversions, weaponDefCount, supportingWeaponDefs };
}

function extractUnitTableDetails(table, origin = 'literal-table') {
  if (!table || typeof table !== 'object') return { conversions: [], unitCount: 0, unitIds: [], weaponDefCount: 0, supportingWeaponDefs: [] };
  const conversions = [];
  const supportingWeaponDefs = [];
  let weaponDefCount = 0;
  Object.entries(table).forEach(([unitId, unitPatch]) => {
    const details = extractUnitPatchDetails(unitId, unitPatch, origin);
    conversions.push(...details.conversions);
    supportingWeaponDefs.push(...details.supportingWeaponDefs);
    weaponDefCount += details.weaponDefCount;
  });
  return { conversions, unitCount: Object.keys(table).length, unitIds: Object.keys(table), weaponDefCount, supportingWeaponDefs };
}

function extractLiteralUnitConversions(source) {
  const table = parseLiteralUnitTable(source);
  return extractUnitTableDetails(table, 'literal-table');
}

const EDITP_GENERATED_HELPER_NAMES = new Set([
  'clone_unit',
  'clone_swap_weapon',
  'clone_preserve_visuals',
  'clone_sync_shield_visuals',
  'clone_patch',
  'clone_merge',
  'editp_ap',
  'editp_bo',
  'editp_m',
  'editp_merge',
  'editp_death_profile',
]);

function isEditpPatchesLoop(node) {
  if (node?.type !== 'ForGenericStatement') return false;
  return (node.iterators || []).some(iter => (
    iter?.type === 'CallExpression'
    && iter.base?.type === 'Identifier'
    && iter.base.name === 'pairs'
    && iter.arguments?.length === 1
    && iter.arguments[0]?.type === 'Identifier'
    && iter.arguments[0].name === 'editp_patches'
  ));
}

function hasNonHelperDynamicUnitId(ast) {
  if (!ast) return false;
  let found = false;
  walkAst(ast, (node, ancestors) => {
    if (found) return;
    if (node.type !== 'IndexExpression') return;
    if (node.base?.type !== 'Identifier' || node.base.name !== 'UnitDefs') return;
    if (node.index?.type === 'StringLiteral') return;
    const insideEditpHelper = ancestors.some(ancestor => (
      (ancestor.type === 'FunctionDeclaration'
        && ancestor.identifier?.type === 'Identifier'
        && EDITP_GENERATED_HELPER_NAMES.has(ancestor.identifier.name))
      || isEditpPatchesLoop(ancestor)
    ));
    if (!insideEditpHelper) found = true;
  });
  return found;
}

function argString(node) {
  const value = literalFromAst(node);
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function argLiteralObject(node, literals) {
  const value = resolveLiteralNode(node, literals);
  return value && value !== UNSUPPORTED_LITERAL && typeof value === 'object' ? value : null;
}

function extractEditpCompactHelperConversions(ast) {
  const empty = {
    createdUnits: [],
    cloneConversions: [],
    buildMenuConversions: [],
    conversions: [],
    supportingWeaponDefs: [],
    referencedUnits: [],
    customParameters: [],
    literalUnitTables: 0,
    literalWeaponDefinitions: 0,
  };
  if (!ast) return empty;
  const context = createStaticContext(ast);
  const result = {
    ...empty,
    createdUnits: [],
    cloneConversions: [],
    buildMenuConversions: [],
    conversions: [],
    supportingWeaponDefs: [],
    referencedUnits: [],
    customParameters: [],
  };

  walkAst(ast.body, node => {
    if (node.type === 'LocalStatement') {
      node.variables?.forEach((variable, index) => {
        if (variable?.type !== 'Identifier' || variable.name !== 'editp_patches') return;
        const payload = argLiteralObject(node.init?.[index], context.literals);
        if (!payload || !looksLikeUnitTable(payload)) return;
        const details = extractUnitTableDetails(payload, 'editp-defs-patch');
        result.conversions.push(...details.conversions);
        result.supportingWeaponDefs.push(...details.supportingWeaponDefs);
        result.referencedUnits.push(...details.unitIds.map(id => id.toLowerCase()));
        result.customParameters.push(...customParameterKeysFromObject(payload));
        result.literalUnitTables += details.unitCount;
        result.literalWeaponDefinitions += details.weaponDefCount;
      });
      return;
    }

    if (node.type !== 'CallExpression' || node.base?.type !== 'Identifier') return;
    const fnName = node.base.name;
    const args = node.arguments || [];

    if (fnName === 'clone_unit') {
      const baseId = argString(args[0])?.toLowerCase();
      const newId = argString(args[1])?.toLowerCase();
      if (!baseId || !newId) return;
      const displayName = argString(args[2]);
      const tooltip = argString(args[3]);
      const iconType = argString(args[4]);
      const swapsObj = argLiteralObject(args[5], context.literals);
      const weaponSwaps = {};
      if (swapsObj) {
        Object.values(swapsObj).forEach(entry => {
          if (!entry || typeof entry !== 'object') return;
          const slot = Number(entry['1']);
          const sourceUnitId = typeof entry['2'] === 'string' ? entry['2'].trim().toLowerCase() : '';
          const sourceWeaponDefKey = typeof entry['3'] === 'string' ? entry['3'].trim().toLowerCase() : '';
          const targetWeaponDefKey = typeof entry['4'] === 'string' ? entry['4'].trim().toLowerCase() : '';
          if (!Number.isInteger(slot) || slot <= 0 || !sourceUnitId || !sourceWeaponDefKey) return;
          weaponSwaps[String(slot)] = {
            sourceUnitId,
            sourceWeaponDefKey,
            ...(targetWeaponDefKey && targetWeaponDefKey !== sourceWeaponDefKey
              ? { targetWeaponDefKey }
              : {}),
          };
          result.referencedUnits.push(sourceUnitId);
        });
      }
      result.createdUnits.push(newId);
      result.referencedUnits.push(baseId);
      result.cloneConversions.push({
        type: 'clone',
        baseId,
        newId,
        ...(displayName ? { displayName } : {}),
        ...(tooltip ? { description: tooltip } : {}),
        ...(iconType ? { iconType } : {}),
        ...(Object.keys(weaponSwaps).length > 0 ? { weaponSwaps } : {}),
        origin: 'editp-clone-helper',
      });

      const overridesObj = argLiteralObject(args[6], context.literals);
      if (overridesObj) {
        Object.values(overridesObj).forEach(entry => {
          if (!entry || typeof entry !== 'object') return;
          const weaponDefKey = typeof entry['1'] === 'string' ? entry['1'].trim().toLowerCase() : '';
          const weaponPatch = entry['2'] && typeof entry['2'] === 'object' ? entry['2'] : null;
          const mountSlot = Number(entry['3']);
          const mountPatch = entry['4'] && typeof entry['4'] === 'object' ? entry['4'] : null;
          const unitPatch = entry['5'] && typeof entry['5'] === 'object' ? entry['5'] : null;
          const syntheticPatch = {};
          if (weaponDefKey && weaponPatch) syntheticPatch.weapondefs = { [weaponDefKey]: weaponPatch };
          if (Number.isInteger(mountSlot) && mountSlot > 0 && mountPatch) syntheticPatch.weapons = { [mountSlot]: mountPatch };
          if (unitPatch) Object.assign(syntheticPatch, unitPatch);
          if (Object.keys(syntheticPatch).length > 0) {
            const details = extractUnitPatchDetails(newId, syntheticPatch, 'editp-clone-patch');
            result.conversions.push(...details.conversions);
            result.supportingWeaponDefs.push(...details.supportingWeaponDefs);
            result.customParameters.push(...customParameterKeysFromObject(syntheticPatch));
            result.literalWeaponDefinitions += details.weaponDefCount;
          }
        });
      }
      return;
    }

    if (fnName === 'editp_bo') {
      const builderId = argString(args[0])?.toLowerCase();
      if (!builderId) return;
      const addStr = argString(args[1]);
      const removeStr = argString(args[2]);
      const orderStr = argString(args[3]);
      if (orderStr) {
        const unitIds = orderStr.split(/\s+/).map(id => id.trim().toLowerCase()).filter(Boolean);
        if (unitIds.length > 0) {
          result.buildMenuConversions.push({
            type: 'build-roster',
            builderId,
            unitIds,
            origin: 'editp-buildmenu-helper',
          });
          result.referencedUnits.push(builderId, ...unitIds);
        }
        return;
      }
      if (addStr) {
        addStr.split(/\s+/).map(id => id.trim().toLowerCase()).filter(Boolean).forEach(unitId => {
          result.buildMenuConversions.push({ type: 'build-add', builderId, unitId, origin: 'editp-buildmenu-helper' });
        });
      }
      if (removeStr) {
        removeStr.split(/\s+/).map(id => id.trim().toLowerCase()).filter(Boolean).forEach(unitId => {
          result.buildMenuConversions.push({ type: 'build-remove', builderId, unitId, origin: 'editp-buildmenu-helper' });
        });
      }
      result.referencedUnits.push(builderId);
      return;
    }

    if (fnName === 'editp_ap') {
      const unitIdsStr = argString(args[0]);
      const patch = argLiteralObject(args[1], context.literals);
      if (!unitIdsStr || !patch) return;
      const ids = unitIdsStr.split(/\s+/).map(id => id.trim().toLowerCase()).filter(Boolean);
      const patchCustomParams = customParameterKeysFromObject(patch);
      ids.forEach(unitId => {
        const details = extractUnitPatchDetails(unitId, patch, 'editp-shared-traits');
        result.conversions.push(...details.conversions);
        result.supportingWeaponDefs.push(...details.supportingWeaponDefs);
        result.referencedUnits.push(unitId);
        result.literalWeaponDefinitions += details.weaponDefCount;
      });
      result.customParameters.push(...patchCustomParams);
      result.literalUnitTables += ids.length;
    }
  });

  return result;
}

function extractHelperCloneConversions(source) {
  const conversions = [];
  const pattern = /\bSET\s*\(\s*["']([a-z0-9_]+)["']\s*\)([\s\S]*?)\bADD\s*\(\s*["']([a-z0-9_]+)["']\s*\)/gi;
  for (const match of source.matchAll(pattern)) {
    const body = match[2];
    const name = body.match(/\bNAME\s*\(\s*["']([^"']+)["']\s*\)/i)?.[1];
    const description = body.match(/\bDESC\s*\(\s*["']([^"']+)["']\s*\)/i)?.[1];
    conversions.push({
      type: 'clone', baseId: match[1].toLowerCase(), newId: match[3].toLowerCase(),
      ...(name ? { displayName: name } : {}), ...(description ? { description } : {}), origin: 'helper-clone',
    });
  }
  return conversions;
}

function walkAst(node, visitor, ancestors = []) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach(item => walkAst(item, visitor, ancestors));
    return;
  }
  visitor(node, ancestors);
  const nextAncestors = [...ancestors, node];
  Object.entries(node).forEach(([key, value]) => {
    if (key === 'loc' || key === 'range' || key === 'raw') return;
    if (value && typeof value === 'object') walkAst(value, visitor, nextAncestors);
  });
}

function astMemberPath(node) {
  if (!node) return null;
  if (node.type === 'Identifier') return [node.name];
  if (node.type === 'MemberExpression') {
    const base = astMemberPath(node.base);
    return base && node.identifier?.name ? [...base, node.identifier.name] : null;
  }
  if (node.type === 'IndexExpression') {
    const base = astMemberPath(node.base);
    const key = literalFromAst(node.index);
    return base && (typeof key === 'string' || typeof key === 'number') ? [...base, String(key)] : null;
  }
  return null;
}

function extractDirectSupportingWeaponDefs(ast) {
  const definitions = [];
  if (!ast) return definitions;
  walkAst(ast, node => {
    if (node.type !== 'AssignmentStatement') return;
    node.variables?.forEach((variable, index) => {
      const path = astMemberPath(variable);
      if (!path || path.length !== 4 || path[0] !== 'UnitDefs' || String(path[2]).toLowerCase() !== 'weapondefs') return;
      const definition = literalFromAst(node.init?.[index]);
      if (!definition || definition === UNSUPPORTED_LITERAL || typeof definition !== 'object') return;
      const ownerUnitId = String(path[1]).trim().toLowerCase();
      const key = String(path[3]).trim().toLowerCase();
      if (!ownerUnitId || !key) return;
      definitions.push({
        ownerUnitId,
        key,
        label: key.toUpperCase(),
        definition,
        role: 'auxiliary',
        mountedSlots: [],
        dependencies: weaponDefDependencies(definition),
        referencedBy: [],
        mode: 'replace',
        origin: 'literal-assignment',
      });
    });
  });
  return definitions;
}

function unitDefsIndexParameter(node, parameterNames, registryAliases = new Set(['UnitDefs'])) {
  if (node?.type !== 'IndexExpression' || node.base?.type !== 'Identifier' || !registryAliases.has(node.base.name)) return null;
  return node.index?.type === 'Identifier' && parameterNames.has(node.index.name) ? node.index.name : null;
}

function helperCallName(node) {
  return node?.type === 'CallExpression' && node.base?.type === 'Identifier' ? node.base.name : null;
}

function analyzeHelperRecipes(ast) {
  if (!ast) return { helpers: [], recipes: [] };
  const registryAliases = createStaticContext(ast).unitRegistryAliases;
  const helperMap = new Map();
  walkAst(ast, node => {
    if (node.type !== 'FunctionDeclaration' || node.identifier?.type !== 'Identifier') return;
    const parameters = node.parameters.filter(parameter => parameter.type === 'Identifier').map(parameter => parameter.name);
    if (!parameters.length) return;
    const parameterNames = new Set(parameters);
    const unitReads = new Set();
    const copiedReads = new Set();
    const outputParameters = new Set();
    let loops = 0;
    let assignments = 0;
    let touchesWeapons = false;
    let touchesAssets = false;
    walkAst(node.body, child => {
      if (child.type === 'ForGenericStatement' || child.type === 'ForNumericStatement' || child.type === 'WhileStatement' || child.type === 'RepeatStatement') loops += 1;
      if (child.type === 'AssignmentStatement') {
        assignments += child.variables?.length || 0;
        child.variables?.forEach(variable => {
          const output = unitDefsIndexParameter(variable, parameterNames, registryAliases);
          if (output) outputParameters.add(output);
        });
      }
      const unitParameter = unitDefsIndexParameter(child, parameterNames, registryAliases);
      if (unitParameter) unitReads.add(unitParameter);
      if (child.type === 'CallExpression' && (
        child.base?.type === 'Identifier' && /^(?:copy|deepcopy)$/i.test(child.base.name)
        || child.base?.type === 'MemberExpression' && child.base.indexer === '.' && child.base.identifier?.name === 'copy'
      )) {
        child.arguments?.forEach(argument => {
            const copied = unitDefsIndexParameter(argument, parameterNames, registryAliases);
          if (copied) copiedReads.add(copied);
        });
      }
      if (child.type === 'MemberExpression') {
        const key = String(child.identifier?.name || '').toLowerCase();
        if (key === 'weapondefs' || key === 'weapons') touchesWeapons = true;
        if (['objectname', 'script', 'buildpic', 'collisionvolumescales', 'collisionvolumeoffsets', 'collisionvolumetype'].includes(key)) touchesAssets = true;
      }
    });
    const outputParameter = parameters.find(parameter => outputParameters.has(parameter)) || null;
    const donorParameter = parameters.find(parameter => copiedReads.has(parameter) && parameter !== outputParameter)
      || parameters.find(parameter => unitReads.has(parameter) && parameter !== outputParameter)
      || null;
    if (!outputParameter) return;
    helperMap.set(node.identifier.name, {
      name: node.identifier.name,
      parameters,
      donorParameter,
      outputParameter,
      mode: donorParameter ? 'clone-factory' : 'definition-factory',
      computed: loops > 0 || assignments > 3,
      loops,
      assignments,
      touchesWeapons,
      touchesAssets,
    });
  });

  const recipes = [];
  const invocationCounts = new Map();
  const visitExecutable = node => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visitExecutable);
      return;
    }
    if (node.type === 'FunctionDeclaration') return;
    const name = helperCallName(node);
    const helper = name ? helperMap.get(name) : null;
    if (helper) {
      invocationCounts.set(helper.name, (invocationCounts.get(helper.name) || 0) + 1);
      const values = helper.parameters.map((parameter, index) => {
        const value = literalFromAst(node.arguments?.[index]);
        return value === UNSUPPORTED_LITERAL ? null : value;
      });
      const argumentMap = Object.fromEntries(helper.parameters.map((parameter, index) => [parameter, values[index]]));
      const newId = argumentMap[helper.outputParameter];
      const sourceId = helper.donorParameter ? argumentMap[helper.donorParameter] : null;
      if (typeof newId === 'string') {
        const displayParameter = helper.parameters.find(parameter => /(?:human|display).*name/i.test(parameter));
        const descriptionParameter = helper.parameters.find(parameter => /tooltip|description|desc/i.test(parameter));
        recipes.push({
          helperName: helper.name,
          mode: helper.mode,
          newId: newId.toLowerCase(),
          sourceId: typeof sourceId === 'string' ? sourceId.toLowerCase() : null,
          displayName: displayParameter && typeof argumentMap[displayParameter] === 'string' ? argumentMap[displayParameter] : '',
          description: descriptionParameter && typeof argumentMap[descriptionParameter] === 'string' ? argumentMap[descriptionParameter] : '',
          arguments: argumentMap,
          computed: helper.computed,
          touchesWeapons: helper.touchesWeapons,
          touchesAssets: helper.touchesAssets,
        });
      }
    }
    Object.entries(node).forEach(([key, value]) => {
      if (key === 'loc' || key === 'range' || key === 'raw') return;
      if (value && typeof value === 'object') visitExecutable(value);
    });
  };
  visitExecutable(ast.body);
  const literalCallCounts = recipes.reduce((counts, recipe) => counts.set(recipe.helperName, (counts.get(recipe.helperName) || 0) + 1), new Map());
  return {
    helpers: [...helperMap.values()].map(helper => ({
      ...helper,
      callCount: invocationCounts.get(helper.name) || 0,
      literalCallCount: literalCallCounts.get(helper.name) || 0,
    })),
    recipes,
  };
}

function nodeContainsMergeReference(node) {
  let found = false;
  walkAst(node, child => {
    const path = astMemberPath(child);
    if (path && /^merge(?:inplace)?$/i.test(String(path.at(-1)))) found = true;
    if (child.type === 'Identifier' && /^merge(?:inplace)?$/i.test(child.name)) found = true;
  });
  return found;
}

function resolveLiteralNode(node, literals, depth = 0) {
  if (!node || depth > 8) return UNSUPPORTED_LITERAL;
  const literal = literalFromAst(node);
  if (literal !== UNSUPPORTED_LITERAL) return literal;
  if (node.type === 'Identifier' && literals.has(node.name)) return literals.get(node.name);
  if (node.type === 'LogicalExpression') {
    const left = resolveLiteralNode(node.left, literals, depth + 1);
    if (left !== UNSUPPORTED_LITERAL) return left;
    return resolveLiteralNode(node.right, literals, depth + 1);
  }
  return UNSUPPORTED_LITERAL;
}

function createStaticContext(ast) {
  const declarations = [];
  if (!ast) return { literals: new Map(), mergeAliases: new Set(), unitRegistryAliases: new Set(['UnitDefs']), unitTargetAliases: new Map() };
  walkAst(ast.body, node => {
    if (node.type !== 'LocalStatement' && node.type !== 'AssignmentStatement') return;
    const variables = node.variables || [];
    const init = node.init || [];
    variables.forEach((variable, index) => {
      if (variable?.type === 'Identifier' && init[index]) declarations.push([variable.name, init[index]]);
    });
  });
  const literals = new Map();
  const mergeAliases = new Set(['merge', 'mergeInPlace']);
  const unitRegistryAliases = new Set(['UnitDefs']);
  const isUnitRegistryExpression = node => node?.type === 'Identifier' && node.name === 'UnitDefs'
    || node?.type === 'LogicalExpression' && (isUnitRegistryExpression(node.left) || isUnitRegistryExpression(node.right));
  declarations.forEach(([name, init]) => {
    const literal = literalFromAst(init);
    if (literal !== UNSUPPORTED_LITERAL) literals.set(name, literal);
    if (nodeContainsMergeReference(init)) mergeAliases.add(name);
    if (isUnitRegistryExpression(init)) unitRegistryAliases.add(name);
  });

  const unitTargetAliases = new Map();
  const resolveTarget = node => {
    if (!node) return null;
    if (node.type === 'Identifier' && unitRegistryAliases.has(node.name)) return { scope: 'registry', alias: node.name };
    if (node.type === 'LogicalExpression') return resolveTarget(node.left) || resolveTarget(node.right);
    if (node.type === 'IndexExpression' || node.type === 'MemberExpression') {
      const base = node.base;
      if (base?.type !== 'Identifier' || !unitRegistryAliases.has(base.name)) return null;
      const key = node.type === 'MemberExpression' ? node.identifier?.name : literalFromAst(node.index);
      if (typeof key === 'string') return { scope: 'unit', unitId: key.toLowerCase(), alias: base.name };
      return { scope: 'dynamic-unit', selector: node.index?.name || 'computed ID', alias: base.name };
    }
    return null;
  };
  declarations.forEach(([name, init]) => {
    const target = resolveTarget(init);
    if (target && target.scope !== 'registry') unitTargetAliases.set(name, target);
  });
  return { literals, mergeAliases, unitRegistryAliases, unitTargetAliases, resolveTarget };
}

function customParameterKeysFromObject(value) {
  const keys = [];
  const visit = node => {
    if (!node || typeof node !== 'object') return;
    Object.entries(node).forEach(([key, item]) => {
      if (key.toLowerCase() === 'customparams' && item && typeof item === 'object') keys.push(...Object.keys(item).map(itemKey => itemKey.toLowerCase()));
      if (item && typeof item === 'object') visit(item);
    });
  };
  visit(value);
  return keys;
}

const UNIT_PATCH_MARKERS = new Set([
  'health', 'metalcost', 'energycost', 'buildtime', 'buildoptions', 'customparams',
  'weapondefs', 'weapons', 'objectname', 'script', 'buildpic', 'maxvelocity',
  'workertime', 'builder', 'canmove', 'canfly', 'explodeas', 'selfdestructas',
]);

function looksLikeUnitPatch(value) {
  return value && typeof value === 'object'
    && Object.keys(value).some(key => UNIT_PATCH_MARKERS.has(key.toLowerCase()));
}

function looksLikeUnitTable(value) {
  if (!value || typeof value !== 'object') return false;
  const entries = Object.entries(value);
  return entries.length > 0 && entries.some(([, patch]) => looksLikeUnitPatch(patch));
}

function collectAstCustomParameterKeys(ast) {
  const keys = [];
  if (!ast) return keys;
  walkAst(ast.body, node => {
    if (node.type !== 'TableKeyString' || String(node.key?.name || '').toLowerCase() !== 'customparams') return;
    if (node.value?.type !== 'TableConstructorExpression') return;
    node.value.fields.forEach(field => {
      if (field.type === 'TableKeyString' && field.key?.name) keys.push(field.key.name.toLowerCase());
      if (field.type === 'TableKey') {
        const key = literalFromAst(field.key);
        if (typeof key === 'string') keys.push(key.toLowerCase());
      }
    });
  });
  return keys;
}

function isMergeCall(node, context) {
  if (node?.type !== 'CallExpression') return false;
  if (node.base?.type === 'Identifier') return context.mergeAliases.has(node.base.name) || /^merge(?:inplace)?$/i.test(node.base.name);
  const path = astMemberPath(node.base);
  return Boolean(path && /^merge(?:inplace)?$/i.test(String(path.at(-1))));
}

function resolveUnitTarget(node, context) {
  if (!node) return null;
  if (node.type === 'Identifier') {
    if (context.unitRegistryAliases.has(node.name)) return { scope: 'registry', alias: node.name };
    return context.unitTargetAliases.get(node.name) || null;
  }
  if (node.type === 'LogicalExpression') return resolveUnitTarget(node.left, context) || resolveUnitTarget(node.right, context);
  if (node.type !== 'IndexExpression' && node.type !== 'MemberExpression') return null;
  if (node.base?.type !== 'Identifier' || !context.unitRegistryAliases.has(node.base.name)) return null;
  const key = node.type === 'MemberExpression' ? node.identifier?.name : literalFromAst(node.index);
  if (typeof key === 'string') return { scope: 'unit', unitId: key.toLowerCase(), alias: node.base.name };
  return { scope: 'dynamic-unit', selector: node.index?.name || 'computed ID', alias: node.base.name };
}

function findUnitTargetDeep(node, context) {
  let target = null;
  walkAst(node, child => {
    if (target) return;
    const candidate = resolveUnitTarget(child, context);
    if (candidate?.scope === 'unit' || candidate?.scope === 'dynamic-unit') target = candidate;
  });
  return target;
}

function findingId(kind, line, detail = '') {
  return `${kind}-${line || 0}-${hashText(detail).slice(0, 8)}`;
}

function analyzeMergeStructures(ast) {
  const empty = {
    findings: [], conversions: [], supportingWeaponDefs: [], definedUnits: [], referencedUnits: [],
    customParameters: [], literalUnitTables: 0, literalWeaponDefinitions: 0,
  };
  if (!ast) return empty;
  const context = createStaticContext(ast);
  const result = { ...empty, findings: [], conversions: [], supportingWeaponDefs: [], definedUnits: [], referencedUnits: [], customParameters: [] };
  walkAst(ast.body, node => {
    if (node.type === 'AssignmentStatement') {
      node.variables?.forEach((variable, index) => {
        const target = resolveUnitTarget(variable, context);
        if (target?.scope !== 'unit') return;
        const initializer = node.init?.[index];
        if (isMergeCall(initializer, context)) {
          const payloadNode = initializer.arguments.find(argument => resolveLiteralNode(argument, context.literals) !== UNSUPPORTED_LITERAL);
          const payload = resolveLiteralNode(payloadNode, context.literals);
          if (payload === UNSUPPORTED_LITERAL || !payload || typeof payload !== 'object') return;
          const sourceTarget = initializer.arguments.map(argument => findUnitTargetDeep(argument, context)).find(Boolean);
          const line = node.loc?.start?.line || 1;
          const details = extractUnitPatchDetails(target.unitId, payload, 'merge-clone');
          if (sourceTarget?.scope === 'unit') {
            result.conversions.push({ type: 'clone', baseId: sourceTarget.unitId, newId: target.unitId, origin: 'merge-clone' });
            result.referencedUnits.push(sourceTarget.unitId);
          }
          result.conversions.push(...details.conversions);
          result.supportingWeaponDefs.push(...details.supportingWeaponDefs);
          result.definedUnits.push(target.unitId);
          result.customParameters.push(...customParameterKeysFromObject(payload));
          result.literalUnitTables += 1;
          result.literalWeaponDefinitions += details.weaponDefCount;
          result.findings.push({
            id: findingId('merge-clone', line, `${sourceTarget?.unitId || 'computed'}:${target.unitId}`),
            kind: 'merge-clone',
            confidence: sourceTarget?.scope === 'unit' ? ANALYZER_CONFIDENCE.EXACT : ANALYZER_CONFIDENCE.PROBABLE,
            line,
            title: 'Clone with literal overrides',
            detail: `${target.unitId} merges ${Object.keys(payload).length} override field${Object.keys(payload).length === 1 ? '' : 's'}${sourceTarget?.unitId ? ` onto ${sourceTarget.unitId}` : ' onto a computed donor'}.`,
            unitIds: [sourceTarget?.unitId, target.unitId].filter(Boolean),
            convertible: sourceTarget?.scope === 'unit',
          });
          return;
        }
        const payload = resolveLiteralNode(initializer, context.literals);
        if (payload === UNSUPPORTED_LITERAL || !payload || typeof payload !== 'object') return;
        const line = node.loc?.start?.line || 1;
        const details = extractUnitPatchDetails(target.unitId, payload, 'literal-unit-assignment');
        result.conversions.push(...details.conversions);
        result.supportingWeaponDefs.push(...details.supportingWeaponDefs);
        result.definedUnits.push(target.unitId);
        result.customParameters.push(...customParameterKeysFromObject(payload));
        result.literalUnitTables += 1;
        result.literalWeaponDefinitions += details.weaponDefCount;
        result.findings.push({
          id: findingId('unit-assignment', line, target.unitId),
          kind: 'unit-assignment', confidence: ANALYZER_CONFIDENCE.EXACT, line,
          title: 'Literal UnitDef assignment',
          detail: `${target.unitId} defines ${Object.keys(payload).length} top-level field${Object.keys(payload).length === 1 ? '' : 's'} and ${details.weaponDefCount} WeaponDef${details.weaponDefCount === 1 ? '' : 's'}.`,
          unitIds: [target.unitId], convertible: details.conversions.length > 0,
        });
      });
    }
    if (!isMergeCall(node, context)) return;
    const targetIndex = node.arguments.findIndex(argument => resolveUnitTarget(argument, context));
    if (targetIndex < 0) return;
    const target = resolveUnitTarget(node.arguments[targetIndex], context);
    const payloadNode = node.arguments.find((argument, index) => index !== targetIndex && resolveLiteralNode(argument, context.literals) !== UNSUPPORTED_LITERAL);
    const payload = resolveLiteralNode(payloadNode, context.literals);
    const line = node.loc?.start?.line || 1;
    if (payload === UNSUPPORTED_LITERAL || !payload || typeof payload !== 'object') {
      result.findings.push({
        id: findingId('dynamic-merge', line, target?.selector || target?.unitId || 'registry'),
        kind: 'merge', confidence: ANALYZER_CONFIDENCE.DYNAMIC, line,
        title: 'Computed merge payload', detail: `Merge target ${target?.unitId || target?.selector || 'UnitDefs'} uses a payload that cannot be resolved statically.`,
        convertible: false,
      });
      return;
    }

    result.customParameters.push(...customParameterKeysFromObject(payload));
    if (target.scope === 'registry') {
      if (!looksLikeUnitTable(payload)) {
        result.findings.push({
          id: findingId('registry-payload', line, Object.keys(payload).join(',')),
          kind: 'registry-merge', confidence: ANALYZER_CONFIDENCE.PROBABLE, line,
          title: 'Unclassified UnitDefs registry payload',
          detail: `A literal ${Object.keys(payload).length}-field table is merged into UnitDefs, but its entries do not resemble complete unit patches.`,
          convertible: false,
        });
        return;
      }
      const details = extractUnitTableDetails(payload, 'registry-merge');
      result.conversions.push(...details.conversions);
      result.supportingWeaponDefs.push(...details.supportingWeaponDefs);
      result.definedUnits.push(...details.unitIds.map(id => id.toLowerCase()));
      result.literalUnitTables += details.unitCount;
      result.literalWeaponDefinitions += details.weaponDefCount;
      result.findings.push({
        id: findingId('registry-merge', line, details.unitIds.join(',')),
        kind: 'registry-merge', confidence: ANALYZER_CONFIDENCE.EXACT, line,
        title: 'Literal UnitDefs registry merge',
        detail: `${details.unitCount} named UnitDef${details.unitCount === 1 ? '' : 's'} and ${details.weaponDefCount} nested WeaponDef${details.weaponDefCount === 1 ? '' : 's'} resolved.`,
        unitIds: details.unitIds.map(id => id.toLowerCase()), convertible: details.conversions.length > 0,
      });
      return;
    }
    if (target.scope === 'unit') {
      const details = extractUnitPatchDetails(target.unitId, payload, 'unit-merge');
      result.conversions.push(...details.conversions);
      result.supportingWeaponDefs.push(...details.supportingWeaponDefs);
      result.referencedUnits.push(target.unitId);
      result.literalUnitTables += 1;
      result.literalWeaponDefinitions += details.weaponDefCount;
      result.findings.push({
        id: findingId('unit-merge', line, target.unitId),
        kind: 'unit-merge', confidence: ANALYZER_CONFIDENCE.EXACT, line,
        title: 'Literal UnitDef patch merge',
        detail: `${target.unitId} receives ${Object.keys(payload).length} top-level field${Object.keys(payload).length === 1 ? '' : 's'} and ${details.weaponDefCount} WeaponDef${details.weaponDefCount === 1 ? '' : 's'}.`,
        unitIds: [target.unitId], convertible: details.conversions.length > 0,
      });
      return;
    }
    result.findings.push({
      id: findingId('selector-merge', line, target.selector),
      kind: 'pattern-merge', confidence: ANALYZER_CONFIDENCE.DYNAMIC, line,
      title: 'Computed UnitDef merge',
      detail: `A literal ${Object.keys(payload).length}-field payload is merged into UnitDefs[${target.selector}]. Target IDs depend on runtime logic.`,
      customParameters: customParameterKeysFromObject(payload), convertible: false,
    });
  });
  return result;
}

function collectPatternTargetFindings(source) {
  const findings = [];
  const add = (match, kind, confidence, title, detail, pattern) => findings.push({
    id: findingId(kind, lineNumberAt(source, match.index), pattern || detail),
    kind, confidence, line: lineNumberAt(source, match.index), title, detail, pattern, convertible: false,
  });
  for (const match of source.matchAll(/string\.sub\s*\(\s*([a-z_][a-z0-9_]*)\s*,\s*1\s*,\s*\d+\s*\)\s*==\s*["']([^"']+)["']/gi)) {
    add(match, 'prefix-selector', ANALYZER_CONFIDENCE.PROBABLE, 'Unit prefix selector', `Targets UnitDef IDs beginning with “${match[2]}”.`, `${match[2]}*`);
  }
  for (const match of source.matchAll(/(?:string\.match\s*\(\s*[a-z_][a-z0-9_]*\s*,\s*["']([^"']+)["']|[a-z_][a-z0-9_]*\s*:\s*match\s*\(\s*["']([^"']+)["'])/gi)) {
    const pattern = match[1] || match[2];
    add(match, 'pattern-selector', ANALYZER_CONFIDENCE.PROBABLE, 'Unit pattern selector', `Targets UnitDef IDs matching Lua pattern “${pattern}”.`, pattern);
  }
  if (/for\s+[^\n]+\s+in\s+pairs\s*\(\s*UnitDefs\s*\)/i.test(source) && !findings.length) {
    const match = /for\s+[^\n]+\s+in\s+pairs\s*\(\s*UnitDefs\s*\)/i.exec(source);
    add(match, 'global-selector', ANALYZER_CONFIDENCE.DYNAMIC, 'Global UnitDefs traversal', 'Iterates across the complete UnitDefs registry; affected IDs depend on runtime conditions.', '*');
  }
  return [...new Map(findings.map(finding => [`${finding.kind}:${finding.pattern}:${finding.line}`, finding])).values()];
}

function buildAnalyzerFindings({ source, ast, literalTable, mergeAnalysis, helperAnalysis, cloneConversions, buildMenuConversions, customParameters }) {
  const findings = [...mergeAnalysis.findings, ...collectPatternTargetFindings(source)];
  if (literalTable.unitCount > 0) findings.push({
    id: findingId('literal-unit-table', 1, literalTable.unitIds.join(',')),
    kind: 'literal-unit-table', confidence: ANALYZER_CONFIDENCE.EXACT, line: 1,
    title: 'Literal Units table',
    detail: `${literalTable.unitCount} unit patch${literalTable.unitCount === 1 ? '' : 'es'} and ${literalTable.weaponDefCount} nested WeaponDef${literalTable.weaponDefCount === 1 ? '' : 's'} resolved.`,
    unitIds: literalTable.unitIds, convertible: literalTable.conversions.length > 0,
  });
  cloneConversions.forEach(conversion => findings.push({
    id: findingId('clone', 0, `${conversion.baseId}:${conversion.newId}`),
    kind: 'clone', confidence: ANALYZER_CONFIDENCE.EXACT, line: 0,
    title: 'Literal clone operation', detail: `${conversion.newId} clones ${conversion.baseId}.`,
    unitIds: [conversion.baseId, conversion.newId], convertible: true,
  }));
  helperAnalysis.helpers.forEach(helper => findings.push({
    id: findingId('helper-factory', 0, helper.name),
    kind: 'helper-factory',
    confidence: helper.callCount > helper.literalCallCount ? ANALYZER_CONFIDENCE.DYNAMIC : helper.computed ? ANALYZER_CONFIDENCE.PROBABLE : ANALYZER_CONFIDENCE.EXACT,
    line: 0,
    title: helper.mode === 'clone-factory' ? 'UnitDef clone factory' : 'UnitDef definition factory',
    detail: `${helper.name} is called ${helper.callCount} time${helper.callCount === 1 ? '' : 's'}; ${helper.literalCallCount} call${helper.literalCallCount === 1 ? '' : 's'} have fully literal IDs.${helper.touchesAssets ? ' Asset changes remain inspection-only.' : ''}`,
    convertible: false,
  }));
  helperAnalysis.recipes.forEach(recipe => findings.push({
    id: findingId('helper-recipe', 0, `${recipe.helperName}:${recipe.newId}`),
    kind: 'helper-recipe', confidence: recipe.computed ? ANALYZER_CONFIDENCE.PROBABLE : ANALYZER_CONFIDENCE.EXACT, line: 0,
    title: 'Helper-generated UnitDef',
    detail: `${recipe.helperName} creates ${recipe.newId}${recipe.sourceId ? ` from ${recipe.sourceId}` : ''}${recipe.computed ? ' with computed helper logic' : ''}.`,
    unitIds: [recipe.sourceId, recipe.newId].filter(Boolean), convertible: false,
  }));
  if (buildMenuConversions.length) findings.push({
    id: findingId('build-menu', 0, String(buildMenuConversions.length)),
    kind: 'build-menu', confidence: ANALYZER_CONFIDENCE.EXACT, line: 0,
    title: 'Literal build-menu operations',
    detail: `${buildMenuConversions.length} add or remove operation${buildMenuConversions.length === 1 ? '' : 's'} resolved.`,
    convertible: true,
  });
  const astCustomParameters = collectAstCustomParameterKeys(ast);
  const allCustomParameters = unique([...customParameters, ...mergeAnalysis.customParameters, ...astCustomParameters]);
  const unknownCustomParameters = allCustomParameters.filter(key => (
    !SUPPORTED_UNIT_CUSTOM_PARAMS.has(key)
    && !SUPPORTED_WEAPON_CUSTOM_PARAMS.has(key)
    && !UNIT_CUSTOM_TO_EDITOR_KEY.has(key)
  ));
  if (allCustomParameters.length) findings.push({
    id: findingId('custom-parameters', 0, allCustomParameters.join(',')),
    kind: 'custom-parameters', confidence: ANALYZER_CONFIDENCE.EXACT, line: 0,
    title: 'Custom parameter schema',
    detail: `${allCustomParameters.length} literal key${allCustomParameters.length === 1 ? '' : 's'} recognized; ${unknownCustomParameters.length} remain inspection-only.`,
    customParameters: allCustomParameters, unknownCustomParameters, convertible: false,
  });
  return {
    findings: [...new Map(findings.map(finding => [finding.id, finding])).values()],
    customParameters: allCustomParameters,
    unknownCustomParameters,
  };
}

function unique(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function lineNumberAt(source, index) {
  return source.slice(0, Math.max(0, index)).split(/\r?\n/).length;
}

function actualLiteralType(value) {
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'string') return 'string';
  return 'dynamic';
}

function canonicalValueSuggestion(value, expectedType) {
  if (expectedType === 'boolean') {
    if (value === 0 || value === '0' || String(value).toLowerCase() === 'false') return 'false';
    if (value === 1 || value === '1' || String(value).toLowerCase() === 'true') return 'true';
  }
  if (expectedType === 'number' && typeof value === 'string' && Number.isFinite(Number(value))) return String(Number(value));
  return '';
}

function collectTypeIssues(source) {
  const issues = [];
  const addIssue = (match, field, value, expectedType, scope) => {
    if (!expectedType || value === undefined) return;
    const actualType = actualLiteralType(value);
    const expectedTypes = Array.isArray(expectedType) ? expectedType : [expectedType];
    if (expectedTypes.includes(actualType)) return;
    const preferredType = expectedTypes[0];
    const expectedLabel = expectedTypes.join(' or ');
    const suggestion = canonicalValueSuggestion(value, preferredType);
    issues.push({
      code: 'literal-type',
      level: 'warning',
      line: lineNumberAt(source, match.index),
      scope,
      field: field.toLowerCase(),
      expectedType: expectedLabel,
      actualType,
      value,
      suggestion,
      message: `${scope} ${field} expects ${expectedLabel}, but this assignment uses ${actualType}.${suggestion ? ` Prefer ${suggestion}.` : ''}`,
    });
  };

  for (const match of source.matchAll(/UnitDefs\s*\[\s*["']([a-z0-9_]+)["']\s*\]\.([a-z0-9_]+)\s*=\s*([^,;\n]+)/gi)) {
    const field = match[2].toLowerCase();
    addIssue(match, field, scalarFromLua(match[3]), UNIT_FIELD_EXPECTED_TYPES.get(field), `Unit ${match[1].toLowerCase()}`);
  }
  for (const match of source.matchAll(/UnitDefs\s*\[\s*["']([a-z0-9_]+)["']\s*\]\.customparams(?:\.([a-z0-9_]+)|\s*\[\s*["']([a-z0-9_]+)["']\s*\])\s*=\s*([^,;\n]+)/gi)) {
    const field = (match[2] || match[3]).toLowerCase();
    addIssue(match, `customparams.${field}`, scalarFromLua(match[4]), UNIT_CUSTOM_EXPECTED_TYPES.get(field), `Unit ${match[1].toLowerCase()}`);
  }
  for (const match of source.matchAll(/UnitDefs\s*\[\s*["']([a-z0-9_]+)["']\s*\]\.weapondefs(?:\s*\[\s*["']([a-z0-9_]+)["']\s*\]|\.([a-z0-9_]+))\.customparams(?:\.([a-z0-9_]+)|\s*\[\s*["']([a-z0-9_]+)["']\s*\])\s*=\s*([^,;\n]+)/gi)) {
    const field = (match[4] || match[5]).toLowerCase();
    addIssue(match, `customparams.${field}`, scalarFromLua(match[6]), WEAPON_CUSTOM_EXPECTED_TYPES.get(field), `WeaponDef ${(match[2] || match[3]).toLowerCase()}`);
  }
  for (const match of source.matchAll(/\.weapondefs(?:\s*\[\s*["']([a-z0-9_]+)["']\s*\]|\.([a-z0-9_]+))\.([a-z0-9_]+)\s*=\s*([^,;\n]+)/gi)) {
    const field = match[3].toLowerCase();
    const expectedType = DIRECT_WEAPON_EXPECTED_TYPES.get(field)
      || (WEAPON_SLOT_BOOLEAN_PARAMS.has(field)
        ? 'boolean'
        : WEAPON_SLOT_STRING_PARAMS.has(field) || ASSET_FIELD_KINDS[field] ? 'string'
          : DIRECT_WEAPON_FIELDS.has(field) ? 'number' : null);
    addIssue(match, field, scalarFromLua(match[4]), expectedType, `WeaponDef ${(match[1] || match[2]).toLowerCase()}`);
  }
  for (const match of source.matchAll(/\b([a-z_][a-z0-9_]*)\s*=\s*([^,;\n}]+)/gi)) {
    const field = match[1].toLowerCase();
    const expectedType = GENERIC_FIELD_EXPECTED_TYPES.get(field);
    if (!expectedType) continue;
    const linePrefix = source.slice(source.lastIndexOf('\n', match.index) + 1, match.index);
    if (/\blocal\s*$/i.test(linePrefix)) continue;
    addIssue(match, field, scalarFromLua(match[2]), expectedType, 'Literal table field');
  }
  return [...new Map(issues.map(issue => [`${issue.line}:${issue.field}:${issue.expectedType}:${issue.actualType}`, issue])).values()];
}

function collectRuntimeRisks(source) {
  const risks = [];
  const addRisk = (code, level, message, matches) => {
    if (!matches.length) return;
    risks.push({
      code,
      level,
      count: matches.length,
      lines: unique(matches.map(match => String(lineNumberAt(source, match.index)))).map(Number),
      message,
    });
  };
  addRisk(
    'nested-customparams',
    'warning',
    'Writes into customparams directly. The target table must exist before these lines run.',
    [...source.matchAll(/UnitDefs\s*\[[^\]]+\]\.customparams(?:\.|\s*\[)/gi)]
  );
  addRisk(
    'nested-weapondefs',
    'warning',
    'Writes into a nested WeaponDef. The unit and named WeaponDef must both exist.',
    [...source.matchAll(/UnitDefs\s*\[[^\]]+\]\.weapondefs(?:\.|\s*\[)/gi)]
  );
  addRisk(
    'buildoptions-table',
    'warning',
    'Mutates buildoptions directly. The producer and its buildoptions table must exist.',
    [...source.matchAll(/(?:table\.insert\s*\(\s*)?UnitDefs\s*\[[^\]]+\]\.buildoptions/gi)]
  );
  addRisk(
    'dynamic-unit-id',
    'info',
    'Uses computed UnitDef IDs. Static dependency and collision results may be incomplete.',
    [...source.matchAll(/UnitDefs\s*\[(?!\s*["'])[^\]]+\]/gi)]
  );
  return risks;
}

function collectAssetReferences(source) {
  const references = [];
  const fields = Object.keys(ASSET_FIELD_KINDS).join('|');
  const pattern = new RegExp(`\\b(${fields})\\s*=\\s*["']([^"']+)["']`, 'gi');
  for (const match of source.matchAll(pattern)) {
    references.push({
      field: match[1].toLowerCase(),
      kind: ASSET_FIELD_KINDS[match[1].toLowerCase()],
      value: match[2],
      line: lineNumberAt(source, match.index),
      status: 'unverified',
    });
  }
  return references;
}

function createModule({ kind, rawLua, payload = '', fieldName = '', sourceName = '', order = 0, label = '', requirements = [] }) {
  const bytes = byteLength(rawLua);
  if (bytes > MAX_TWEAK_MODULE_BYTES) throw new Error('A tweak module cannot exceed 1 MB after decoding.');
  const contentHash = hashText(rawLua);
  return {
    id: `${kind}-${contentHash}`,
    kind,
    label: labelFromLua(rawLua, label || fieldName || `${kind === 'defs' ? 'Definitions' : 'Units'} module`),
    sourceName,
    originalFieldName: fieldName,
    rawLua,
    originalPayload: payload,
    contentHash,
    enabled: false,
    converted: false,
    stage: 'before-editor',
    order,
    attribution: '',
    requirements,
  };
}

export function parseTweakPackageInput(input, options = {}) {
  const source = String(input || '').trim();
  if (!source) return { modules: [], errors: [], notices: [], requirements: [] };
  if (byteLength(source) > MAX_TWEAK_PACKAGE_BYTES * 1.5) {
    return { modules: [], errors: ['The selected package is larger than the 5 MB import limit.'], notices: [], requirements: [] };
  }

  const modules = [];
  const errors = [];
  const notices = [];
  const requirements = [];
  if (/^\s*!bset\s+forceallunits\s+(?:1|true|on)\s*$/im.test(source)) requirements.push('forceallunits');
  const commandMatches = [...source.matchAll(/^\s*!bset\s+(tweak(defs|units)(\d+)?)\s+([^\s]+)\s*$/gim)];

  if (commandMatches.length) {
    const effectiveByField = new Map();
    let overwrittenCount = 0;
    commandMatches.forEach(match => {
      const fieldName = match[1].toLowerCase();
      if (effectiveByField.has(fieldName)) overwrittenCount += 1;
      effectiveByField.set(fieldName, match);
    });
    const effectiveMatches = [...effectiveByField.values()]
      .filter(match => match[4] !== '0')
      .sort((left, right) => left.index - right.index);
    const clearedCount = [...effectiveByField.values()].filter(match => match[4] === '0').length;
    effectiveMatches.forEach((match, index) => {
      const lineNumber = source.slice(0, match.index).split(/\r?\n/).length;
      try {
        const rawLua = decodeBase64(match[4]);
        modules.push(createModule({
          kind: match[2].toLowerCase(), rawLua, payload: match[4],
          fieldName: match[1].toLowerCase(), sourceName: options.sourceName || '', order: index, requirements,
        }));
      } catch (error) {
        errors.push(`Line ${lineNumber}: ${error.message}`);
      }
    });
    if (overwrittenCount) notices.push(`${overwrittenCount} earlier tweak-slot assignment${overwrittenCount === 1 ? ' was' : 's were'} replaced using last-command-wins order.`);
    if (clearedCount) notices.push(`${clearedCount} tweak slot${clearedCount === 1 ? ' was' : 's were'} explicitly cleared.`);
    const legacyFields = modules.filter(module => !/\d+$/.test(module.originalFieldName));
    if (legacyFields.length) notices.push(`${legacyFields.length} unnumbered legacy field${legacyFields.length === 1 ? '' : 's'} will be normalized to the 1–9 slot format.`);
    if (requirements.includes('forceallunits')) notices.push('This package requires Force-load all units. Enable it manually in the BAR lobby.');
  } else {
    const fieldMatch = String(options.fieldName || '').match(FIELD_PATTERN);
    const kind = fieldMatch?.[1]?.toLowerCase() || options.kind;
    if (kind !== 'defs' && kind !== 'units') {
      return { modules: [], errors: ['Choose whether this raw module belongs to Definitions or Units.'], notices, requirements };
    }
    try {
      let rawLua = source;
      let payload = '';
      if (!looksLikeLua(source)) {
        rawLua = decodeBase64(source);
        payload = source;
      }
      modules.push(createModule({
        kind, rawLua, payload, fieldName: options.fieldName || '',
        sourceName: options.sourceName || '', order: options.order || 0,
      }));
    } catch (error) {
      errors.push(error.message);
    }
  }

  const totalBytes = modules.reduce((sum, module) => sum + byteLength(module.rawLua), 0);
  if (totalBytes > MAX_TWEAK_PACKAGE_BYTES) {
    return { modules: [], errors: ['Decoded tweak modules exceed the 5 MB package limit.'], notices, requirements };
  }
  const seen = new Set();
  const deduped = modules.filter(module => {
    if (seen.has(module.contentHash)) return false;
    seen.add(module.contentHash);
    return true;
  });
  if (deduped.length !== modules.length) errors.push(`${modules.length - deduped.length} duplicate module(s) were skipped.`);
  return { modules: deduped, errors, notices, requirements };
}

export function analyzeTweakModule(module) {
  const source = String(module?.rawLua || '');
  let parseError = null;
  let ast = null;
  try {
    const parseSource = module?.kind === 'units' ? wrapBareTableSource(source) : source;
    ast = luaparse.parse(parseSource, { luaVersion: '5.1', locations: true, comments: false });
  } catch (error) {
    parseError = error.message;
  }

  const unitReferences = [...source.matchAll(/UnitDefs\s*\[\s*["']([a-z0-9_]+)["']\s*\]/gi)].map(match => match[1].toLowerCase());
  const dotReferences = [...source.matchAll(/UnitDefs\.([a-z0-9_]+)/gi)].map(match => match[1].toLowerCase());
  const unitReferenceDetails = [
    ...[...source.matchAll(/UnitDefs\s*\[\s*["']([a-z0-9_]+)["']\s*\]/gi)].map(match => ({
      unitId: match[1].toLowerCase(), line: lineNumberAt(source, match.index), notation: 'index',
    })),
    ...[...source.matchAll(/UnitDefs\.([a-z0-9_]+)/gi)].map(match => ({
      unitId: match[1].toLowerCase(), line: lineNumberAt(source, match.index), notation: 'member',
    })),
  ];
  const created = [];
  const cloneConversions = [];
  const clonePattern = /UnitDefs\s*\[\s*["']([a-z0-9_]+)["']\s*\]\s*=\s*(?:[\w.]+\s*\(\s*)?UnitDefs\s*\[\s*["']([a-z0-9_]+)["']\s*\]\s*\)?/gi;
  for (const match of source.matchAll(clonePattern)) {
    created.push(match[1].toLowerCase());
    cloneConversions.push({ type: 'clone', newId: match[1].toLowerCase(), baseId: match[2].toLowerCase() });
  }
  const helperCloneConversions = module?.kind === 'defs' ? extractHelperCloneConversions(source) : [];
  helperCloneConversions.forEach(conversion => created.push(conversion.newId));
  const editpCompactAnalysis = module?.kind === 'defs' ? extractEditpCompactHelperConversions(ast) : {
    createdUnits: [],
    cloneConversions: [],
    buildMenuConversions: [],
    conversions: [],
    supportingWeaponDefs: [],
    referencedUnits: [],
    customParameters: [],
    literalUnitTables: 0,
    literalWeaponDefinitions: 0,
  };
  editpCompactAnalysis.createdUnits.forEach(id => created.push(id));
  editpCompactAnalysis.cloneConversions.forEach(conversion => cloneConversions.push(conversion));
  const helperAnalysis = module?.kind === 'defs' ? analyzeHelperRecipes(ast) : { helpers: [], recipes: [] };
  helperAnalysis.recipes.forEach(recipe => created.push(recipe.newId));

  const buildMenuConversions = [...editpCompactAnalysis.buildMenuConversions];
  for (const match of source.matchAll(/table\.insert\s*\(\s*UnitDefs\s*\[\s*["']([a-z0-9_]+)["']\s*\]\.buildoptions\s*,\s*["']([a-z0-9_]+)["']\s*\)/gi)) {
    buildMenuConversions.push({ type: 'build-add', builderId: match[1].toLowerCase(), unitId: match[2].toLowerCase() });
  }
  for (const match of source.matchAll(/\b(addBuild|removeBuild)\s*\(\s*["']([a-z0-9_]+)["']\s*,\s*["']([a-z0-9_]+)["']\s*\)/gi)) {
    buildMenuConversions.push({ type: match[1].toLowerCase() === 'addbuild' ? 'build-add' : 'build-remove', builderId: match[2].toLowerCase(), unitId: match[3].toLowerCase() });
  }

  const customParameters = [];
  const parameterConversions = [];
  const directCustomPattern = /UnitDefs\s*\[\s*["']([a-z0-9_]+)["']\s*\]\.customparams(?:\.([a-z0-9_]+)|\s*\[\s*["']([a-z0-9_]+)["']\s*\])\s*=\s*([^,;\n]+)/gi;
  for (const match of source.matchAll(directCustomPattern)) {
    const key = (match[2] || match[3]).toLowerCase();
    customParameters.push(key);
    const value = scalarFromLua(match[4]);
    if (SUPPORTED_UNIT_CUSTOM_PARAMS.has(key) && value !== undefined) {
      parameterConversions.push({ type: 'unit-parameter', unitId: match[1].toLowerCase(), key: `customparams.${key}`, value });
    }
  }
  for (const match of source.matchAll(/customparams(?:\.([a-z0-9_]+)|\s*\[\s*["']([a-z0-9_]+)["']\s*\])\s*=(?!=)/gi)) {
    customParameters.push((match[1] || match[2]).toLowerCase());
  }
  for (const tableMatch of source.matchAll(/customparams\s*=\s*\{([\s\S]*?)\}/gi)) {
    for (const keyMatch of tableMatch[1].matchAll(/\b([a-z_][a-z0-9_]*)\s*=/gi)) {
      customParameters.push(keyMatch[1].toLowerCase());
    }
  }
  const directUnitPattern = /UnitDefs\s*\[\s*["']([a-z0-9_]+)["']\s*\]\.([a-z0-9_]+)\s*=\s*([^,;\n]+)/gi;
  for (const match of source.matchAll(directUnitPattern)) {
    const key = match[2].toLowerCase();
    const value = scalarFromLua(match[3]);
    if (SUPPORTED_UNIT_FIELDS.has(key) && value !== undefined) {
      parameterConversions.push({ type: 'unit-parameter', unitId: match[1].toLowerCase(), key, value });
    }
  }
  const directWeaponCustomPattern = /UnitDefs\s*\[\s*["']([a-z0-9_]+)["']\s*\]\.weapondefs(?:\s*\[\s*["']([a-z0-9_]+)["']\s*\]|\.([a-z0-9_]+))\.customparams(?:\.([a-z0-9_]+)|\s*\[\s*["']([a-z0-9_]+)["']\s*\])\s*=\s*([^,;\n]+)/gi;
  for (const match of source.matchAll(directWeaponCustomPattern)) {
    const customKey = (match[4] || match[5]).toLowerCase();
    const value = scalarFromLua(match[6]);
    if (SUPPORTED_WEAPON_CUSTOM_PARAMS.has(customKey) && value !== undefined) {
      parameterConversions.push({
        type: 'weapon-parameter', unitId: match[1].toLowerCase(),
        weaponDefKey: (match[2] || match[3]).toLowerCase(), key: WEAPON_CUSTOM_TO_EDITOR_KEY[customKey], value,
      });
    }
  }

  const isEditorChaosModule = module?.id === 'editp-chaos-randomizer' || module?.sourceName === 'Mutation Lab';
  const warnings = [];
  if (parseError) warnings.push({ level: 'error', code: 'syntax', message: parseError });
  if (!isEditorChaosModule && /for\s+[^\n]+\s+in\s+pairs\s*\(\s*UnitDefs\s*\)/i.test(source)) warnings.push({ level: 'warning', code: 'global-loop', message: 'Iterates over every UnitDef.' });
  if (/UnitDefs(?:\s*\[[^\]]+\]|\.[a-z0-9_]+)\s*=\s*nil/i.test(source)) warnings.push({ level: 'warning', code: 'deletion', message: 'Deletes one or more unit definitions.' });
  if (/\b(loadstring|loadfile|dofile|require)\s*\(/i.test(source)) warnings.push({ level: 'warning', code: 'runtime-code', message: 'Loads code dynamically at runtime.' });
  if (/\.(objectname|script|buildpic|collisionvolumetype|collisionvolumescales)\s*=/i.test(source)) warnings.push({ level: 'info', code: 'asset-swap', message: 'Changes model, script, artwork, or collision assets.' });
  if (!isEditorChaosModule && /UnitDefs\s*\[[^"'\]]+\]/i.test(source) && (!ast || hasNonHelperDynamicUnitId(ast))) {
    warnings.push({ level: 'info', code: 'dynamic-id', message: 'Uses computed unit IDs that cannot be converted safely.' });
  }
  const typeIssues = collectTypeIssues(source);
  const runtimeRisks = isEditorChaosModule
    ? collectRuntimeRisks(source).filter(risk => risk.code !== 'dynamic-unit-id' && risk.code !== 'buildoptions-table')
    : collectRuntimeRisks(source);
  const assetReferences = collectAssetReferences(source);

  const supportedWeaponParams = unique(customParameters.filter(key => SUPPORTED_WEAPON_CUSTOM_PARAMS.has(key)));
  const literalTable = module?.kind === 'units'
    ? extractLiteralUnitConversions(source)
    : { conversions: [], unitCount: 0, unitIds: [], weaponDefCount: 0, supportingWeaponDefs: [] };
  const mergeAnalysis = analyzeMergeStructures(ast);
  const directSupportingWeaponDefs = module?.kind === 'defs' ? extractDirectSupportingWeaponDefs(ast) : [];
  const supportingWeaponDefs = [...new Map([
    ...literalTable.supportingWeaponDefs,
    ...mergeAnalysis.supportingWeaponDefs,
    ...editpCompactAnalysis.supportingWeaponDefs,
    ...directSupportingWeaponDefs,
  ].map(definition => {
    const id = `support_${String(module?.contentHash || module?.id || 'module').replace(/[^a-z0-9_]/gi, '_').toLowerCase()}_${definition.ownerUnitId}_${definition.key}`;
    const record = {
      ...definition,
      id,
      sourceModuleId: module?.id || '',
      sourceName: module?.sourceName || module?.label || '',
      enabled: true,
    };
    return [`${record.ownerUnitId}:${record.key}`, record];
  })).values()];
  const supportingWeaponDefConversions = supportingWeaponDefs.map(weaponDef => ({ type: 'supporting-weapondef', weaponDef }));
  const conversions = [
    ...cloneConversions,
    ...helperCloneConversions,
    ...buildMenuConversions,
    ...parameterConversions,
    ...literalTable.conversions,
    ...mergeAnalysis.conversions,
    ...editpCompactAnalysis.conversions,
    ...supportingWeaponDefConversions,
  ];
  const dedupedConversions = [...new Map(conversions.map(conversion => [JSON.stringify(conversion), conversion])).values()];
  const conversionUnitReferences = dedupedConversions.flatMap(conversion => {
    if (conversion.type === 'clone') return [conversion.baseId];
    if (conversion.type === 'build-add' || conversion.type === 'build-remove') return [conversion.builderId, conversion.unitId];
    if (conversion.type === 'build-roster') return [conversion.builderId, ...(conversion.unitIds || [])];
    if (conversion.type === 'unit-parameter' || conversion.type === 'weapon-parameter') return [conversion.unitId];
    if (conversion.type === 'supporting-weapondef') return [conversion.weaponDef?.ownerUnitId];
    return [];
  });
  const v2 = buildAnalyzerFindings({
    source,
    ast,
    literalTable,
    mergeAnalysis,
    helperAnalysis,
    cloneConversions: [...cloneConversions, ...helperCloneConversions],
    buildMenuConversions,
    customParameters: [...customParameters, ...editpCompactAnalysis.customParameters],
  });
  const confidenceCounts = Object.values(ANALYZER_CONFIDENCE).reduce((counts, confidence) => ({
    ...counts,
    [confidence]: v2.findings.filter(finding => finding.confidence === confidence).length,
  }), {});
  return {
    analyzerVersion: 2,
    parseError,
    decodedBytes: byteLength(source),
    createdUnits: unique([...created, ...mergeAnalysis.definedUnits]),
    referencedUnits: unique([
      ...unitReferences, ...dotReferences, ...literalTable.unitIds,
      ...mergeAnalysis.referencedUnits,
      ...editpCompactAnalysis.referencedUnits,
      ...helperAnalysis.recipes.map(recipe => recipe.sourceId),
      ...conversionUnitReferences,
    ]).filter(unitId => ![...created, ...mergeAnalysis.definedUnits].includes(unitId)),
    unitReferenceDetails,
    customParameters: v2.customParameters,
    unknownCustomParameters: isEditorChaosModule ? [] : v2.unknownCustomParameters,
    weaponCustomParameters: supportedWeaponParams,
    weaponChanges: (source.match(/\.weapondefs|\[\s*["'][a-z0-9_]+["']\s*\]\.weapons/gi) || []).length + literalTable.weaponDefCount + mergeAnalysis.literalWeaponDefinitions + editpCompactAnalysis.literalWeaponDefinitions,
    buildMenuOperations: dedupedConversions.filter(conversion => (
      conversion.type === 'build-add' || conversion.type === 'build-remove' || conversion.type === 'build-roster'
    )).length,
    literalUnitTables: literalTable.unitCount + mergeAnalysis.literalUnitTables + editpCompactAnalysis.literalUnitTables,
    literalWeaponDefinitions: literalTable.weaponDefCount + mergeAnalysis.literalWeaponDefinitions + editpCompactAnalysis.literalWeaponDefinitions,
    supportingWeaponDefs,
    helpers: helperAnalysis.helpers,
    recipes: helperAnalysis.recipes,
    warnings,
    typeIssues,
    runtimeRisks,
    assetReferences,
    conversions: dedupedConversions,
    findings: v2.findings,
    confidenceCounts,
  };
}

function compareModuleLoadOrder(left, right) {
  const kindDifference = (left.kind === 'defs' ? 0 : 1) - (right.kind === 'defs' ? 0 : 1);
  if (kindDifference) return kindDifference;
  const stageDifference = (left.stage === 'after-editor' ? 1 : 0) - (right.stage === 'after-editor' ? 1 : 0);
  if (stageDifference) return stageDifference;
  return Number(left.order || 0) - Number(right.order || 0);
}

function moduleLane(module) {
  return `${module.kind === 'defs' ? '0' : '1'}:${module.stage === 'after-editor' ? '1' : '0'}`;
}

function compareStableModules(left, right) {
  return compareModuleLoadOrder(left, right)
    || String(left.label || left.id).localeCompare(String(right.label || right.id))
    || String(left.id).localeCompare(String(right.id));
}

function recommendModuleOrder(moduleList, edges) {
  const lanes = new Map();
  moduleList.forEach(module => {
    const lane = moduleLane(module);
    lanes.set(lane, [...(lanes.get(lane) || []), module]);
  });
  const boundaryIssues = [];
  edges.forEach(edge => {
    const consumer = moduleList.find(module => module.id === edge.from);
    const provider = moduleList.find(module => module.id === edge.to);
    if (!consumer || !provider) return;
    if (moduleLane(provider) > moduleLane(consumer)) {
      boundaryIssues.push({
        ...edge,
        providerLane: moduleLane(provider),
        consumerLane: moduleLane(consumer),
        message: `${provider.label || provider.id} is locked to a later compiler lane than ${consumer.label || consumer.id}.`,
      });
    }
  });

  let hasLaneCycle = false;
  const recommended = [...lanes.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .flatMap(([lane, laneModules]) => {
      const ids = new Set(laneModules.map(module => module.id));
      const providerToConsumers = new Map(laneModules.map(module => [module.id, []]));
      const dependencyCount = new Map(laneModules.map(module => [module.id, 0]));
      edges.forEach(edge => {
        if (!ids.has(edge.from) || !ids.has(edge.to)) return;
        providerToConsumers.get(edge.to).push(edge.from);
        dependencyCount.set(edge.from, dependencyCount.get(edge.from) + 1);
      });
      const byId = new Map(laneModules.map(module => [module.id, module]));
      const ready = laneModules.filter(module => dependencyCount.get(module.id) === 0).sort(compareStableModules);
      const ordered = [];
      while (ready.length) {
        const module = ready.shift();
        ordered.push(module);
        (providerToConsumers.get(module.id) || []).forEach(consumerId => {
          dependencyCount.set(consumerId, dependencyCount.get(consumerId) - 1);
          if (dependencyCount.get(consumerId) === 0) {
            ready.push(byId.get(consumerId));
            ready.sort(compareStableModules);
          }
        });
      }
      if (ordered.length !== laneModules.length) {
        hasLaneCycle = true;
        const orderedIds = new Set(ordered.map(module => module.id));
        ordered.push(...laneModules.filter(module => !orderedIds.has(module.id)).sort(compareStableModules));
      }
      return ordered.map((module, index) => ({ id: module.id, lane, laneOrder: index }));
    });

  return {
    recommendedOrder: recommended,
    recommendedOrderIds: recommended.map(item => item.id),
    boundaryIssues,
    canAutoOrder: !hasLaneCycle && boundaryIssues.length === 0,
  };
}

export function analyzeTweakPackage(modules, options = {}) {
  const moduleList = Array.isArray(modules) ? modules : [];
  const knownUnitIds = new Set([...(options.knownUnitIds || [])].map(unitId => String(unitId).toLowerCase()));
  const analyses = new Map(moduleList.map(module => [module.id, analyzeTweakModule(module)]));
  const creators = new Map();
  moduleList.forEach(module => {
    analyses.get(module.id).createdUnits.forEach(unitId => {
      creators.set(unitId, [...(creators.get(unitId) || []), module.id]);
    });
  });
  const collisions = [...creators.entries()]
    .filter(([, moduleIds]) => moduleIds.length > 1)
    .map(([unitId, moduleIds]) => ({ unitId, moduleIds }));
  const edgeMap = new Map();
  const unresolved = [];
  const hasDynamicDefinitionAccess = moduleList.some(module => analyses.get(module.id).warnings.some(warning => warning.code === 'dynamic-id'));
  moduleList.forEach(module => {
    const analysis = analyses.get(module.id);
    analysis.referencedUnits.forEach(unitId => {
      const providers = (creators.get(unitId) || []).filter(moduleId => moduleId !== module.id);
      if (providers.length) {
        providers.forEach(providerId => {
          const key = `${module.id}:${providerId}`;
          const edge = edgeMap.get(key) || { from: module.id, to: providerId, unitIds: [] };
          edge.unitIds.push(unitId);
          edgeMap.set(key, edge);
        });
      } else if (!knownUnitIds.has(unitId) && !analysis.createdUnits.includes(unitId)) {
        const reference = analysis.unitReferenceDetails.find(item => item.unitId === unitId);
        unresolved.push({
          moduleId: module.id,
          unitId,
          line: reference?.line || null,
          certainty: hasDynamicDefinitionAccess ? 'probable' : 'high',
          blocking: false,
        });
      }
    });
  });
  const edges = [...edgeMap.values()].map(edge => ({ ...edge, unitIds: unique(edge.unitIds) }));
  const orderedModules = [...moduleList].sort(compareModuleLoadOrder);
  const loadIndex = new Map(orderedModules.map((module, index) => [module.id, index]));
  const orderingIssues = edges.filter(edge => loadIndex.get(edge.to) > loadIndex.get(edge.from));
  const adjacency = edges.reduce((map, edge) => {
    map.set(edge.from, [...(map.get(edge.from) || []), edge.to]);
    return map;
  }, new Map());
  const cycleKeys = new Set();
  const visit = (moduleId, trail = []) => {
    const cycleStart = trail.indexOf(moduleId);
    if (cycleStart >= 0) {
      const cycle = [...trail.slice(cycleStart), moduleId];
      const normalized = [...new Set(cycle)].sort().join(':');
      cycleKeys.add(normalized);
      return;
    }
    if (trail.length >= moduleList.length) return;
    (adjacency.get(moduleId) || []).forEach(nextId => visit(nextId, [...trail, moduleId]));
  };
  moduleList.forEach(module => visit(module.id));
  const cycles = [...cycleKeys].map(key => key.split(':'));
  const orderRecommendation = recommendModuleOrder(moduleList, edges);
  const typeIssues = moduleList.flatMap(module => analyses.get(module.id).typeIssues.map(issue => ({ ...issue, moduleId: module.id })));
  const runtimeRisks = moduleList.flatMap(module => analyses.get(module.id).runtimeRisks.map(risk => ({ ...risk, moduleId: module.id })));
  const runtimeRiskCount = runtimeRisks.reduce((total, risk) => total + risk.count, 0);
  const assetReferences = moduleList.flatMap(module => analyses.get(module.id).assetReferences.map(reference => ({ ...reference, moduleId: module.id })));
  const findings = moduleList.flatMap(module => analyses.get(module.id).findings.map(finding => ({ ...finding, moduleId: module.id })));
  const confidenceCounts = Object.values(ANALYZER_CONFIDENCE).reduce((counts, confidence) => ({
    ...counts,
    [confidence]: findings.filter(finding => finding.confidence === confidence).length,
  }), {});
  const unknownCustomParameters = unique(moduleList.flatMap(module => analyses.get(module.id).unknownCustomParameters));
  const moduleReports = moduleList.map(module => ({
    moduleId: module.id,
    dependencies: edges.filter(edge => edge.from === module.id),
    dependents: edges.filter(edge => edge.to === module.id),
    unresolved: unresolved.filter(item => item.moduleId === module.id),
    collisions: collisions.filter(item => item.moduleIds.includes(module.id)),
    orderingIssues: orderingIssues.filter(edge => edge.from === module.id || edge.to === module.id),
    boundaryIssues: orderRecommendation.boundaryIssues.filter(edge => edge.from === module.id || edge.to === module.id),
    typeIssues: typeIssues.filter(issue => issue.moduleId === module.id),
    runtimeRisks: runtimeRisks.filter(risk => risk.moduleId === module.id),
    assetReferences: assetReferences.filter(reference => reference.moduleId === module.id),
    findings: findings.filter(finding => finding.moduleId === module.id),
  }));
  const blockingIssues = [
    ...moduleList.filter(module => module.enabled && analyses.get(module.id).parseError).map(module => ({ code: 'syntax', moduleIds: [module.id] })),
    ...collisions.filter(collision => collision.moduleIds.filter(moduleId => moduleList.find(module => module.id === moduleId)?.enabled).length > 1).map(collision => ({ code: 'duplicate-unit-id', moduleIds: collision.moduleIds, unitId: collision.unitId })),
    ...orderRecommendation.boundaryIssues.filter(issue => (
      moduleList.find(module => module.id === issue.from)?.enabled && moduleList.find(module => module.id === issue.to)?.enabled
    )).map(issue => ({ code: 'compiler-lane', moduleIds: [issue.from, issue.to], unitIds: issue.unitIds })),
  ];
  return {
    analyses,
    edges,
    unresolved,
    collisions,
    orderingIssues,
    cycles,
    ...orderRecommendation,
    typeIssues,
    runtimeRisks,
    runtimeRiskCount,
    assetReferences,
    findings,
    confidenceCounts,
    unknownCustomParameters,
    blockingIssues,
    moduleReports,
    recipes: moduleList.flatMap(module => analyses.get(module.id).recipes.map(recipe => ({ ...recipe, moduleId: module.id }))),
  };
}

export function repairAndSanitizeTweakPackage(sourceText) {
  if (!sourceText || typeof sourceText !== 'string') {
    return { sanitizedSource: '', issuesFixed: 0 };
  }

  // This operation is intentionally syntax-agnostic and semantics-preserving.
  // Lua comments, quoted values, sparse arrays, identifiers, and function calls
  // are user code; guessing how to "repair" them can silently change a mod.
  let issuesFixed = 0;
  let text = sourceText;

  if (text.charCodeAt(0) === 0xFEFF) {
    text = text.slice(1);
    issuesFixed += 1;
  }

  const normalizedLines = text.replace(/\r\n?/g, '\n');
  if (normalizedLines !== text) issuesFixed += 1;
  text = normalizedLines;

  const lines = text.split('\n');
  const trimmedLines = lines.map(line => line.replace(/[ \t]+$/g, ''));
  issuesFixed += trimmedLines.reduce((count, line, index) => (
    count + (line !== lines[index] ? 1 : 0)
  ), 0);
  text = trimmedLines.join('\n');

  const withoutTrailingWhitespace = text.replace(/\s+$/g, '');
  if (withoutTrailingWhitespace !== text) issuesFixed += 1;
  text = withoutTrailingWhitespace;

  return {
    sanitizedSource: text,
    issuesFixed,
  };
}
