import { encodeLobbyBase64 } from './tweakSerializer.js';
import luaparse from 'luaparse';
import {
  GENERATED_SLOT_TARGET_BYTES,
  LOBBY_SLOT_LIMIT_CHARACTERS,
} from './byteBudget.js';
import { compactLuaIfEquivalent } from './luaCompaction.js';
import {
  BUILDMENU_BEGIN,
  BUILDMENU_END,
  CARRIER_LINKAGE_BEGIN,
  CARRIER_LINKAGE_END,
  CLONE_ENTRY_BEGIN,
  CLONE_ENTRY_END,
  CLONE_HELPERS_END,
  CLONES_BEGIN,
  CLONES_END,
  DEATH_PROFILE_BEGIN,
  DEATH_PROFILE_END,
  GLOBAL_RULES_BEGIN,
  GLOBAL_RULES_END,
  SUPPORTING_WEAPONDEFS_BEGIN,
  SUPPORTING_WEAPONDEFS_END,
  UNIT_TWEAKS_BEGIN,
  UNIT_TWEAKS_END,
} from './tweakdefsHelper.js';

// Current BAR exposes the base field plus numbered fields 1..29 for each lane.
// Keep these as counts (30), not the highest suffix (29).
export const MAX_DEFS_SLOTS = 30;
export const MAX_UNITS_SLOTS = 30;
export const LEGACY_MAX_DEFS_SLOTS = 10;
export const LEGACY_MAX_UNITS_SLOTS = 10;
export const GENERATED_SLOT_TARGET = GENERATED_SLOT_TARGET_BYTES;
export const COMPILER_BLOCK_SCHEMA_VERSION = 1;

const FEATURE_MARKERS = [
  { begin: CLONES_BEGIN, end: CLONES_END, category: 'clone-definitions', feature: 'cloned-units' },
  { begin: UNIT_TWEAKS_BEGIN, end: UNIT_TWEAKS_END, category: 'unit-def-patches', feature: 'unit-parameters' },
  { begin: GLOBAL_RULES_BEGIN, end: GLOBAL_RULES_END, category: 'global-rules', feature: 'global-rules' },
  { begin: CARRIER_LINKAGE_BEGIN, end: CARRIER_LINKAGE_END, category: 'carrier-linkages', feature: 'carrier-workbench' },
  { begin: SUPPORTING_WEAPONDEFS_BEGIN, end: SUPPORTING_WEAPONDEFS_END, category: 'supporting-weapondefs', feature: 'weapon-dependencies' },
  { begin: BUILDMENU_BEGIN, end: BUILDMENU_END, category: 'build-menu', feature: 'build-menus' },
  { begin: DEATH_PROFILE_BEGIN, end: DEATH_PROFILE_END, category: 'death-profiles', feature: 'explosion-profiles' },
];

const textEncoder = new TextEncoder();

function compareCanonicalText(left, right) {
  const leftText = String(left ?? '');
  const rightText = String(right ?? '');
  return leftText < rightText ? -1 : leftText > rightText ? 1 : 0;
}

function normalizeCompilerLua(lua) {
  return String(lua || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim();
}

function normalizedDependencies(dependencies) {
  return [...new Set((dependencies || [])
    .map(value => String(value || '').trim())
    .filter(Boolean))]
    .sort(compareCanonicalText);
}

function canonicalExecutionKey(block) {
  const executionLua = block.source === 'generated'
    ? compactLuaIfEquivalent(block.lua, {
      kind: block.kind,
      enabled: true,
      padding: false,
    }).lua.replace(/^(?:\s*--[^\n]*(?:\n|$))+/, '').trim()
    : block.lua;
  return [
    block.kind,
    block.stage,
    block.source,
    block.category,
    block.sourceFeature,
    block.atomic ? 'atomic' : 'composable',
    executionLua,
  ].join('\u001f');
}

function blockProvenance(block) {
  return {
    id: block.id,
    label: block.label,
    source: block.source,
    moduleId: block.metadata?.moduleId || '',
    sourceName: block.metadata?.sourceName || '',
    originalFieldName: block.metadata?.originalFieldName || '',
  };
}

function deduplicateCanonicalLane(blocks, kind) {
  const retained = [];
  const byExecution = new Map();
  const groupsByRetainedId = new Map();

  blocks.forEach(block => {
    const key = canonicalExecutionKey(block);
    const retainedIndex = byExecution.get(key);
    if (retainedIndex === undefined) {
      byExecution.set(key, retained.length);
      retained.push({
        ...block,
        deduplicatedBlockIds: [],
        provenance: [blockProvenance(block)],
      });
      return;
    }

    const original = retained[retainedIndex];
    const next = {
      ...original,
      dependencies: normalizedDependencies([...original.dependencies, ...block.dependencies]),
      deduplicatedBlockIds: [...original.deduplicatedBlockIds, block.id],
      provenance: [...original.provenance, blockProvenance(block)],
    };
    retained[retainedIndex] = next;
    const group = groupsByRetainedId.get(original.id) || {
      kind,
      stage: original.stage,
      source: original.source,
      category: original.category,
      retainedBlockId: original.id,
      retainedLabel: original.label,
      removedBlockIds: [],
      removedLabels: [],
      rawBytesSaved: 0,
    };
    group.removedBlockIds.push(block.id);
    group.removedLabels.push(block.label);
    group.rawBytesSaved += block.rawBytes;
    groupsByRetainedId.set(original.id, group);
  });

  return {
    blocks: retained,
    groups: [...groupsByRetainedId.values()],
  };
}

export function deduplicateCanonicalBlocks(canonicalBlocks) {
  const defs = deduplicateCanonicalLane(canonicalBlocks?.defs || [], 'defs');
  const units = deduplicateCanonicalLane(canonicalBlocks?.units || [], 'units');
  return {
    blocks: {
      schemaVersion: canonicalBlocks?.schemaVersion ?? COMPILER_BLOCK_SCHEMA_VERSION,
      defs: defs.blocks,
      units: units.blocks,
      all: [...defs.blocks, ...units.blocks],
    },
    groups: [...defs.groups, ...units.groups],
  };
}

function canonicalBlock({
  id,
  label,
  kind,
  category,
  source,
  stage,
  order,
  sourceFeature,
  lua,
  atomic = true,
  dependencies = [],
  metadata = {},
}) {
  const normalizedLua = normalizeCompilerLua(lua);
  if (!normalizedLua) return null;
  return {
    schemaVersion: COMPILER_BLOCK_SCHEMA_VERSION,
    id,
    label,
    kind,
    category,
    source,
    stage,
    order,
    sourceFeature,
    lua: normalizedLua,
    atomic,
    dependencies: normalizedDependencies(dependencies),
    rawBytes: textEncoder.encode(normalizedLua).byteLength,
    metadata,
  };
}

function normalizeImported(modules, kind, stage) {
  return (modules || [])
    .filter(module => module.enabled && !module.converted && module.kind === kind && module.stage === stage)
    .sort((left, right) => (Number(left.order) || 0) - (Number(right.order) || 0)
      || compareCanonicalText(left.label, right.label)
      || compareCanonicalText(left.id, right.id)
      || compareCanonicalText(normalizeCompilerLua(left.rawLua), normalizeCompilerLua(right.rawLua)))
    .map((module, index) => canonicalBlock({
      id: `imported:${kind}:${module.id}`,
      label: module.label || module.id || `Imported ${kind} module ${index + 1}`,
      kind,
      category: 'imported-module',
      source: 'imported',
      stage,
      order: Number.isFinite(Number(module.order)) ? Number(module.order) : index,
      sourceFeature: 'tweak-package',
      lua: module.rawLua,
      atomic: true,
      dependencies: module.dependencies,
      metadata: {
        moduleId: module.id,
        label: module.label,
        sourceName: module.sourceName || '',
        originalFieldName: module.originalFieldName || '',
      },
    }))
    .filter(Boolean);
}

function splitTopLevelTableEntries(source) {
  const trimmed = normalizeCompilerLua(source);
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return [];
  const entries = [];
  let depth = 0;
  let quote = null;
  let escaped = false;
  let entryStart = 1;
  for (let index = 0; index < trimmed.length - 1; index += 1) {
    const character = trimmed[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") { quote = character; continue; }
    if (character === '{') depth += 1;
    else if (character === '}') depth -= 1;
    else if (character === ',' && depth === 1) {
      const entry = trimmed.slice(entryStart, index).trim();
      if (entry) entries.push(entry);
      entryStart = index + 1;
    }
  }
  const tail = trimmed.slice(entryStart, -1).trim();
  if (tail) entries.push(tail);
  return entries;
}

function splitSerializedUnitTable(lua) {
  const source = normalizeCompilerLua(lua);
  const entries = splitTopLevelTableEntries(source);
  return entries.length
    ? entries
      .map((entry, index) => ({
        lua: `{\n  ${entry.replace(/^\s*/, '').replace(/,\s*$/, '')},\n}`,
        index,
      }))
      .sort((left, right) => (
        compareCanonicalText(extractUnitId(left.lua, left.index + 1), extractUnitId(right.lua, right.index + 1))
        || left.index - right.index
      ))
      .map(entry => entry.lua)
    : [source];
}

function parseSingleEntryKeyValue(entry) {
  const match = String(entry || '').match(/^\s*(?:([A-Za-z_][A-Za-z0-9_]*)|\[("(?:\\.|[^"])*"|'(?:\\.|[^'])*'|\d+)\])\s*=\s*([\s\S]+)$/);
  if (!match) return null;
  return {
    keyExpr: match[1] ? match[1] : `[${match[2]}]`,
    valueLua: match[3].trim().replace(/,\s*$/, ''),
  };
}

function mergeTableEntryStrings(entries) {
  const ordered = [];
  const byKey = new Map();
  for (const rawEntry of entries) {
    const parsed = parseSingleEntryKeyValue(rawEntry);
    if (!parsed) {
      ordered.push({ raw: rawEntry.replace(/,\s*$/, '') });
      continue;
    }
    const existing = byKey.get(parsed.keyExpr);
    if (
      existing
      && existing.valueLua.startsWith('{') && existing.valueLua.endsWith('}')
      && parsed.valueLua.startsWith('{') && parsed.valueLua.endsWith('}')
    ) {
      const mergedSub = mergeTableEntryStrings([
        ...splitTopLevelTableEntries(existing.valueLua),
        ...splitTopLevelTableEntries(parsed.valueLua),
      ]);
      existing.valueLua = `{\n      ${mergedSub.join(',\n      ')},\n    }`;
      continue;
    }
    if (existing) {
      existing.valueLua = parsed.valueLua;
      continue;
    }
    const record = { keyExpr: parsed.keyExpr, valueLua: parsed.valueLua };
    byKey.set(parsed.keyExpr, record);
    ordered.push(record);
  }
  return ordered.map(item => (item.raw ? item.raw : `${item.keyExpr} = ${item.valueLua}`));
}

function wrapUnitEntryTable(unitKeyExpr, innerEntries) {
  const merged = mergeTableEntryStrings(innerEntries);
  return `{\n  ${unitKeyExpr} = {\n${merged.map(item => `    ${item.replace(/,\s*$/, '')},`).join('\n')}\n  },\n}`;
}

function splitOversizedUnitFieldEntry(unitKeyExpr, fieldEntry, options, depth = 0) {
  const candidateLua = wrapUnitEntryTable(unitKeyExpr, [fieldEntry]);
  if (generatedEncodedBytes(candidateLua, 'units', options) <= GENERATED_SLOT_TARGET || depth >= 3) {
    return [fieldEntry];
  }
  const parsed = parseSingleEntryKeyValue(fieldEntry);
  if (!parsed || !parsed.valueLua.startsWith('{') || !parsed.valueLua.endsWith('}')) {
    return [fieldEntry];
  }
  const subEntries = splitTopLevelTableEntries(parsed.valueLua);
  if (subEntries.length < 2) return [fieldEntry];
  const expanded = subEntries.flatMap(subEntry => (
    splitOversizedUnitFieldEntry(unitKeyExpr, `${parsed.keyExpr} = {\n      ${subEntry.replace(/,\s*$/, '')},\n    }`, options, depth + 1)
  ));
  return expanded;
}

function splitUnitBlockIntoSafeChunks(blockLua, options, { allInDefs = false } = {}) {
  const normalized = normalizeCompilerLua(blockLua);
  const measure = (lua, asDefs) => generatedEncodedBytes(
    asDefs ? wrapDefsUnitPatchBlock(lua) : lua,
    asDefs ? 'defs' : 'units',
    options,
  );
  if (measure(normalized, allInDefs) <= GENERATED_SLOT_TARGET) {
    return [normalized];
  }
  const outerEntries = splitTopLevelTableEntries(normalized);
  if (outerEntries.length !== 1) return [normalized];
  const outer = parseSingleEntryKeyValue(outerEntries[0]);
  if (!outer || !outer.valueLua.startsWith('{') || !outer.valueLua.endsWith('}')) {
    return [normalized];
  }
  const rawFields = splitTopLevelTableEntries(outer.valueLua);
  if (rawFields.length < 2) return [normalized];
  const atomicFields = rawFields.flatMap(field => (
    splitOversizedUnitFieldEntry(outer.keyExpr, field, options)
  ));
  const chunks = [];
  let current = [];
  for (const field of atomicFields) {
    const candidate = [...current, field];
    const asDefs = allInDefs || chunks.length > 0;
    if (current.length && measure(wrapUnitEntryTable(outer.keyExpr, candidate), asDefs) > GENERATED_SLOT_TARGET) {
      chunks.push(wrapUnitEntryTable(outer.keyExpr, current));
      current = [field];
    } else {
      current = candidate;
    }
  }
  if (current.length) chunks.push(wrapUnitEntryTable(outer.keyExpr, current));
  return chunks.length ? chunks : [normalized];
}

function recoverCompactedCloneEnd(source, markerStart) {
  try {
    const syntaxTree = luaparse.parse(source, {
      luaVersion: '5.1',
      comments: false,
      ranges: true,
    });
    const codeStart = markerStart + CLONES_BEGIN.length;
    const cloneScope = syntaxTree.body.find(statement => (
      statement.type === 'DoStatement'
      && statement.range?.[0] >= codeStart
    ));
    return cloneScope?.range?.[1] ?? -1;
  } catch {
    return -1;
  }
}

function findMarkedSpans(source) {
  const spans = [];
  FEATURE_MARKERS.forEach(marker => {
    let searchFrom = 0;
    let occurrence = 0;
    while (searchFrom < source.length) {
      const start = source.indexOf(marker.begin, searchFrom);
      if (start < 0) break;
      const endStart = source.indexOf(marker.end, start + marker.begin.length);
      const nextStart = source.indexOf(marker.begin, start + marker.begin.length);
      const orphaned = endStart < 0 || (nextStart >= 0 && nextStart < endStart);
      if (orphaned) {
        const recoveredEnd = marker.category === 'clone-definitions'
          ? recoverCompactedCloneEnd(source, start)
          : -1;
        if (recoveredEnd > start) {
          occurrence += 1;
          spans.push({
            ...marker,
            occurrence,
            start,
            end: recoveredEnd,
            recoveredBoundary: true,
          });
        }
        searchFrom = nextStart >= 0 ? nextStart : start + marker.begin.length;
        continue;
      }
      occurrence += 1;
      spans.push({
        ...marker,
        occurrence,
        start,
        end: endStart + marker.end.length,
      });
      searchFrom = endStart + marker.end.length;
    }
  });
  return spans.sort((left, right) => left.start - right.start);
}

function addLegacyCloneSpan(source, spans) {
  if (spans.some(span => span.category === 'clone-definitions')) return spans;
  const cloneBlock = source.match(/^do\r?\n(?=[\s\S]*?local function clone_copy\b)[\s\S]*?^end\r?\n^end(?=\r?\n\r?\n|$)/m);
  if (!cloneBlock) return spans;
  return [...spans, {
    category: 'clone-definitions',
    feature: 'cloned-units',
    occurrence: 1,
    start: cloneBlock.index,
    end: cloneBlock.index + cloneBlock[0].length,
  }].sort((left, right) => left.start - right.start);
}

function splitGeneratedDefinitions(lua, options = { compactGenerated: true, padding: false }) {
  const source = normalizeCompilerLua(lua);
  const blocks = [];
  const spans = addLegacyCloneSpan(source, findMarkedSpans(source));
  let cursor = 0;
  let customIndex = 0;
  spans.forEach(span => {
    if (span.start < cursor) return;
    const prefix = source.slice(cursor, span.start).trim();
    if (prefix) {
      customIndex += 1;
      blocks.push({
        category: 'custom-generated-source',
        feature: 'legacy-source',
        occurrence: customIndex,
        lua: prefix,
      });
    }
    const spanLua = source.slice(span.start, span.end).trim();
    let spanChunks = [spanLua];
    if (span.category === 'clone-definitions') {
      spanChunks = splitGeneratedCloneDefinitions(spanLua, options);
    } else if (span.category === 'build-menu') {
      spanChunks = splitGeneratedBuildMenuDefinitions(spanLua, options);
    } else if (span.category === 'unit-def-patches') {
      spanChunks = splitGeneratedUnitTweaksDefinitions(spanLua, options);
    } else if (span.category === 'carrier-linkages') {
      spanChunks = splitGeneratedTableEntriesBlock(spanLua, {
        beginMarker: CARRIER_LINKAGE_BEGIN,
        endMarker: CARRIER_LINKAGE_END,
        tableVar: 'editp_carrier_linkages',
        options,
      });
    } else if (span.category === 'supporting-weapondefs') {
      spanChunks = splitGeneratedTableEntriesBlock(spanLua, {
        beginMarker: SUPPORTING_WEAPONDEFS_BEGIN,
        endMarker: SUPPORTING_WEAPONDEFS_END,
        tableVar: 'editp_supporting_weapondefs',
        options,
      });
    } else if (span.category === 'death-profiles') {
      spanChunks = splitGeneratedDeathProfilesDefinitions(spanLua, options);
    }
    spanChunks.forEach((chunk, chunkIndex) => blocks.push({
      category: span.category,
      feature: span.feature,
      occurrence: spanChunks.length === 1 ? span.occurrence : (span.occurrence * 1000) + chunkIndex,
      lua: chunk,
    }));
    cursor = span.end;
  });
  const suffix = source.slice(cursor).trim();
  if (suffix) {
    customIndex += 1;
    blocks.push({
      category: 'custom-generated-source',
      feature: 'legacy-source',
      occurrence: customIndex,
      lua: suffix,
    });
  }
  return blocks.length ? blocks : [{
    category: 'generated-definitions',
    feature: 'editor-definitions',
    occurrence: 1,
    lua: source,
  }];
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function generatedEncodedBytes(lua, kindOrOptions = 'defs', maybeOptions = {}) {
  const kind = typeof kindOrOptions === 'string' ? kindOrOptions : 'defs';
  const options = typeof kindOrOptions === 'string' ? maybeOptions : (kindOrOptions || {});
  return compactLuaIfEquivalent(lua, {
    kind,
    enabled: Boolean(options?.compactGenerated),
    padding: Boolean(options?.padding),
  }).encodedBytesAfter;
}

function packLinesWithPreamble(preamble, lines, beginMarker, endMarker, options) {
  const assemble = selected => [beginMarker, preamble, selected.join('\n'), endMarker].filter(Boolean).join('\n');
  const chunks = [];
  let current = [];
  for (const line of lines) {
    const candidate = [...current, line];
    if (current.length && generatedEncodedBytes(assemble(candidate), 'defs', options) > GENERATED_SLOT_TARGET) {
      chunks.push(assemble(current));
      current = [line];
    } else {
      current = candidate;
    }
  }
  if (current.length) chunks.push(assemble(current));
  return chunks;
}

function splitGeneratedBuildMenuDefinitions(lua, options) {
  const source = normalizeCompilerLua(lua);
  if (generatedEncodedBytes(source, 'defs', options) <= GENERATED_SLOT_TARGET) return [source];
  const inner = source
    .replace(new RegExp(`^${escapeRegExp(BUILDMENU_BEGIN)}\\s*`), '')
    .replace(new RegExp(`\\s*${escapeRegExp(BUILDMENU_END)}$`), '')
    .trim();
  const lines = inner.split('\n');
  const firstCallIdx = lines.findIndex(line => line.trim().startsWith('editp_bo('));
  if (firstCallIdx >= 0) {
    const preamble = lines.slice(0, firstCallIdx).join('\n').trim();
    const calls = lines.slice(firstCallIdx).map(line => line.trim()).filter(Boolean);
    if (calls.length >= 2 && calls.every(line => line.startsWith('editp_bo('))) {
      return packLinesWithPreamble(preamble, calls, BUILDMENU_BEGIN, BUILDMENU_END, options);
    }
  }
  try {
    const ast = luaparse.parse(inner, { luaVersion: '5.1', comments: false, ranges: true });
    if (ast.body.length >= 2) {
      const statements = ast.body.map(node => inner.slice(node.range[0], node.range[1]).trim()).filter(Boolean);
      return packLinesWithPreamble('', statements, BUILDMENU_BEGIN, BUILDMENU_END, options);
    }
  } catch {
    return [source];
  }
  return [source];
}

function splitGeneratedUnitTweaksDefinitions(lua, options) {
  const source = normalizeCompilerLua(lua);
  if (generatedEncodedBytes(source, 'defs', options) <= GENERATED_SLOT_TARGET) return [source];
  const inner = source
    .replace(new RegExp(`^${escapeRegExp(UNIT_TWEAKS_BEGIN)}\\s*`), '')
    .replace(new RegExp(`\\s*${escapeRegExp(UNIT_TWEAKS_END)}$`), '')
    .trim();
  const lines = inner.split('\n');
  const firstCallIdx = lines.findIndex(line => line.trim().startsWith('editp_ap('));
  if (firstCallIdx < 0) return [source];
  const preamble = lines.slice(0, firstCallIdx).join('\n').trim();
  const calls = lines.slice(firstCallIdx).map(line => line.trim()).filter(Boolean);
  if (calls.length < 2 || !calls.every(line => line.startsWith('editp_ap('))) return [source];
  return packLinesWithPreamble(preamble, calls, UNIT_TWEAKS_BEGIN, UNIT_TWEAKS_END, options);
}

function splitGeneratedTableEntriesBlock(lua, { beginMarker, endMarker, tableVar, options }) {
  const source = normalizeCompilerLua(lua);
  if (generatedEncodedBytes(source, 'defs', options) <= GENERATED_SLOT_TARGET) return [source];
  const inner = source
    .replace(new RegExp(`^${escapeRegExp(beginMarker)}\\s*`), '')
    .replace(new RegExp(`\\s*${escapeRegExp(endMarker)}$`), '')
    .trim();
  const declPrefix = `local ${tableVar} = `;
  const declIdx = inner.indexOf(declPrefix);
  if (declIdx !== 0) return [source];
  const entriesMarker = inner.indexOf('entries =');
  const entriesCompactMarker = inner.indexOf('entries=');
  const keyIdx = entriesMarker >= 0 ? entriesMarker : entriesCompactMarker;
  if (keyIdx < 0) return [source];
  const arrayStart = inner.indexOf('{', keyIdx);
  if (arrayStart < 0) return [source];
  let depth = 0;
  let quote = null;
  let escaped = false;
  let arrayEnd = -1;
  let outerEnd = -1;
  for (let index = arrayStart; index < inner.length; index += 1) {
    const ch = inner[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) { arrayEnd = index; break; }
    }
  }
  if (arrayEnd < 0) return [source];
  outerEnd = inner.indexOf('}', arrayEnd + 1);
  if (outerEnd < 0) return [source];
  const entries = splitTopLevelTableEntries(inner.slice(arrayStart, arrayEnd + 1));
  if (entries.length < 2) return [source];
  const bodyAfter = inner.slice(outerEnd + 1).trim();
  const assemble = selected => [
    beginMarker,
    `local ${tableVar} = { entries = {`,
    ...selected.map(item => `  ${item.replace(/,\s*$/, '')},`),
    `} }`,
    bodyAfter,
    endMarker,
  ].join('\n');
  const chunks = [];
  let current = [];
  for (const entry of entries) {
    const candidate = [...current, entry];
    if (current.length && generatedEncodedBytes(assemble(candidate), 'defs', options) > GENERATED_SLOT_TARGET) {
      chunks.push(assemble(current));
      current = [entry];
    } else {
      current = candidate;
    }
  }
  if (current.length) chunks.push(assemble(current));
  return chunks.length ? chunks : [source];
}

function splitGeneratedDeathProfilesDefinitions(lua, options) {
  const source = normalizeCompilerLua(lua);
  if (generatedEncodedBytes(source, 'defs', options) <= GENERATED_SLOT_TARGET) return [source];
  const inner = source
    .replace(new RegExp(`^${escapeRegExp(DEATH_PROFILE_BEGIN)}\\s*`), '')
    .replace(new RegExp(`\\s*${escapeRegExp(DEATH_PROFILE_END)}$`), '')
    .trim();
  const helperIdx = inner.indexOf('local function editp_copy_table');
  const firstCallIdx = inner.indexOf('editp_death_profile(');
  if (helperIdx < 0 || firstCallIdx < 0) return [source];
  const profilesSection = inner.slice(0, helperIdx).replace(/^local editp_profiles\s*=\s*/, '').trim();
  const helperSection = inner.slice(helperIdx, firstCallIdx).trim();
  const calls = inner.slice(firstCallIdx).split('\n').map(line => line.trim()).filter(line => line.startsWith('editp_death_profile('));
  if (calls.length < 2) return [source];
  const profileEntries = splitTopLevelTableEntries(profilesSection);
  const profileByKey = new Map();
  profileEntries.forEach(entry => {
    const parsed = parseSingleEntryKeyValue(entry);
    if (!parsed) return;
    const rawKey = parsed.keyExpr.startsWith('[')
      ? parsed.keyExpr.slice(2, -2)
      : parsed.keyExpr;
    profileByKey.set(rawKey.toLowerCase(), entry.replace(/,\s*$/, ''));
  });
  const assemble = selectedCalls => {
    const usedKeys = new Set();
    selectedCalls.forEach(call => {
      const match = call.match(/editp_profiles\["([^"]+)"\]/);
      if (match) usedKeys.add(match[1].toLowerCase());
    });
    const selectedProfiles = [...usedKeys]
      .sort(compareCanonicalText)
      .map(key => profileByKey.get(key))
      .filter(Boolean);
    return [
      DEATH_PROFILE_BEGIN,
      `local editp_profiles = {${selectedProfiles.join(',')}}`,
      helperSection,
      ...selectedCalls,
      DEATH_PROFILE_END,
    ].join('\n');
  };
  const chunks = [];
  let current = [];
  for (const call of calls) {
    const candidate = [...current, call];
    if (current.length && generatedEncodedBytes(assemble(candidate), 'defs', options) > GENERATED_SLOT_TARGET) {
      chunks.push(assemble(current));
      current = [call];
    } else {
      current = candidate;
    }
  }
  if (current.length) chunks.push(assemble(current));
  return chunks.length ? chunks : [source];
}

// Clone generation shares helper functions across every clone. Keep those
// helpers with each lobby field, but split only between complete clone bodies.
// This makes every tweakdefsN independently executable without cutting raw Lua.
function splitGeneratedCloneDefinitions(lua, options = { compactGenerated: false, padding: false }) {
  const source = normalizeCompilerLua(lua);
  const helperMarkerIndex = source.indexOf(CLONE_HELPERS_END);
  if (helperMarkerIndex < 0) return [source];

  const helperLineEnd = source.indexOf('\n', helperMarkerIndex);
  if (helperLineEnd < 0) return [source];

  const suffixPattern = new RegExp(`\\nend\\s*\\n${escapeRegExp(CLONES_END)}\\s*$`);
  const suffixMatch = suffixPattern.exec(source);
  if (!suffixMatch) return [source];

  const preamble = source.slice(0, helperLineEnd).trim();
  const entriesSource = source.slice(helperLineEnd, suffixMatch.index).trim();
  const entryPattern = new RegExp(
    `${escapeRegExp(CLONE_ENTRY_BEGIN)}[^\\n]*\\n[\\s\\S]*?\\n${escapeRegExp(CLONE_ENTRY_END)}[^\\n]*(?=\\n|$)`,
    'g',
  );
  const matches = [...entriesSource.matchAll(entryPattern)];
  if (matches.length < 2) return [source];

  const unmatched = entriesSource.replace(entryPattern, '').trim();
  if (unmatched) return [source];

  const entries = matches.map(match => match[0].trim());
  const assemble = selected => `${preamble}\n\n${selected.join('\n')}\nend\n${CLONES_END}`;
  const chunks = [];
  let current = [];
  entries.forEach(entry => {
    const candidate = [...current, entry];
    if (current.length && generatedEncodedBytes(assemble(candidate), 'defs', options) > GENERATED_SLOT_TARGET) {
      chunks.push(assemble(current));
      current = [entry];
    } else {
      current = candidate;
    }
  });
  if (current.length) chunks.push(assemble(current));
  return chunks;
}

function extractUnitId(lua, fallbackIndex) {
  const match = String(lua || '').match(/^\{\s*(?:([A-Za-z_][A-Za-z0-9_]*)|\["((?:\\.|[^"])*)"\])\s*=/);
  return match?.[1] || match?.[2] || `entry-${fallbackIndex}`;
}

function generatedCanonicalBlocks(kind, lua, options = { compactGenerated: true, padding: false }) {
  const normalizedLua = normalizeCompilerLua(lua);
  // The generated Units serializer formats an empty table as `{\n}`. Treat
  // every whitespace-only table as empty so it cannot become a fabricated
  // `entry-1` canonical block and falsely block lobby export.
  if (!normalizedLua || (kind === 'units' && /^\{\s*\}$/.test(normalizedLua))) return [];
  if (kind === 'units') {
    return splitSerializedUnitTable(normalizedLua).map((blockLua, index) => {
      const unitId = extractUnitId(blockLua, index + 1);
      return canonicalBlock({
        id: `generated:units:unit-patch:${unitId}`,
        label: `Unit patch · ${unitId}`,
        kind,
        category: 'unit-patch',
        source: 'generated',
        stage: 'editor',
        order: index,
        sourceFeature: 'unit-parameters',
        lua: blockLua,
        metadata: { unitId },
      });
    }).filter(Boolean);
  }
  return splitGeneratedDefinitions(normalizedLua, options).map((descriptor, index) => canonicalBlock({
    id: `generated:defs:${descriptor.category}:${descriptor.occurrence}`,
    label: descriptor.category
      .split('-')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' '),
    kind,
    category: descriptor.category,
    source: 'generated',
    stage: 'editor',
    order: index,
    sourceFeature: descriptor.feature,
    lua: descriptor.lua,
  })).filter(Boolean);
}

function generatedDefinitionUnitIds(lua) {
  const ids = new Set();
  const source = String(lua || '');
  for (const pattern of [
    /-- EDITP_CLONE_ENTRY_BEGIN\s+([A-Za-z_][A-Za-z0-9_]*)/g,
    /UnitDefs\.([A-Za-z_][A-Za-z0-9_]*)\s*=/g,
    /UnitDefs\[\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*\]\s*=/g,
  ]) {
    for (const match of source.matchAll(pattern)) ids.add(match[1].toLowerCase());
  }
  return ids;
}

function wrapDefsUnitPatchBlock(blockLua) {
  return [
    'do',
    `  local editp_patches = ${blockLua}`,
    '  local function editp_merge(target, patch)',
    '    for key, value in pairs(patch) do',
    '      if type(value) == "table" and type(target[key]) == "table" then',
    '        editp_merge(target[key], value)',
    '      else',
    '        target[key] = value',
    '      end',
    '    end',
    '  end',
    '  for name, patch in pairs(editp_patches) do',
    '    if UnitDefs[name] then editp_merge(UnitDefs[name], patch) end',
    '  end',
    'end',
  ].join('\n');
}

function generatedUnitPatchDefinitionBlocks(lua, migratedUnitIds, options = { compactGenerated: true, padding: false }) {
  const normalizedLua = normalizeCompilerLua(lua);
  if (!normalizedLua || /^\{\s*\}$/.test(normalizedLua)) return [];
  const blocks = [];
  splitSerializedUnitTable(normalizedLua).forEach((blockLua, index) => {
    const unitId = extractUnitId(blockLua, index + 1);
    if (!migratedUnitIds.has(unitId.toLowerCase())) return;
    const chunks = splitUnitBlockIntoSafeChunks(blockLua, options, { allInDefs: true });
    chunks.forEach((chunkLua, partIndex) => {
      const isPrimary = partIndex === 0;
      blocks.push(canonicalBlock({
        id: isPrimary
          ? `generated:defs:unit-patch:${unitId}`
          : `generated:defs:unit-patch-spill:${unitId}:${partIndex}`,
        label: isPrimary
          ? `Post-definition unit patch - ${unitId}`
          : `Post-definition unit patch - ${unitId} (part ${partIndex + 1})`,
        kind: 'defs',
        category: 'unit-patch',
        source: 'generated',
        stage: 'editor',
        order: (index * 100) + partIndex,
        sourceFeature: 'unit-parameters',
        lua: wrapDefsUnitPatchBlock(chunkLua),
        metadata: isPrimary
          ? { unitId, migratedFromLane: 'units' }
          : { unitId, spilledFromLane: 'units', part: partIndex },
      }));
    });
  });
  return blocks.filter(Boolean);
}

function partitionUnitBlocksWithSpill(unitBlocks, options) {
  const units = [];
  const spilledDefs = [];
  unitBlocks.forEach((block, index) => {
    const unitId = String(block.metadata?.unitId || extractUnitId(block.lua, index + 1));
    const chunks = splitUnitBlockIntoSafeChunks(block.lua, options);
    if (chunks.length === 1) {
      units.push(block);
      return;
    }
    units.push(canonicalBlock({
      ...block,
      lua: chunks[0],
      metadata: { ...block.metadata, unitId },
    }));
    chunks.slice(1).forEach((chunkLua, offset) => {
      const partIndex = offset + 1;
      spilledDefs.push(canonicalBlock({
        id: `generated:defs:unit-patch-spill:${unitId}:${partIndex}`,
        label: `Overflow unit patch - ${unitId} (part ${partIndex + 1})`,
        kind: 'defs',
        category: 'unit-patch',
        source: 'generated',
        stage: 'editor',
        order: (index * 100) + partIndex,
        sourceFeature: 'unit-parameters',
        lua: wrapDefsUnitPatchBlock(chunkLua),
        metadata: { unitId, spilledFromLane: 'units', part: partIndex },
      }));
    });
  });
  return {
    units: units.filter(Boolean),
    spilledDefs: spilledDefs.filter(Boolean),
  };
}

function combineUnitTables(left, right) {
  return `{\n${left.trim().slice(1, -1).trim()}\n${right.trim().slice(1, -1).trim()}\n}`;
}

function packedGeneratedBlock(kind, blocks, lua, compaction, index) {
  const blockIds = blocks.flatMap(block => [block.id, ...(block.deduplicatedBlockIds || [])]);
  const features = [...new Set(blocks.map(block => block.sourceFeature))];
  const dependencies = normalizedDependencies(blocks.flatMap(block => block.dependencies));
  return {
    schemaVersion: COMPILER_BLOCK_SCHEMA_VERSION,
    id: `generated-${kind}-${index + 1}`,
    kind,
    category: 'generated-slot',
    source: 'generated',
    stage: 'editor',
    order: index,
    sourceFeature: features.length === 1 ? features[0] : 'editor-generated',
    label: `Editor ${kind === 'defs' ? 'definitions' : 'unit patches'} ${index + 1}`,
    lua,
    atomic: true,
    dependencies,
    rawBytes: textEncoder.encode(lua).byteLength,
    compaction,
    blockIds,
    blockCount: blockIds.length,
    executionBlockCount: blocks.length,
    deduplicatedBlockCount: blockIds.length - blocks.length,
    features,
  };
}

function isCommentOnlyLua(lua) {
  return String(lua || '').split(/\r?\n/).every(line => {
    const trimmed = line.trim();
    return !trimmed || trimmed.startsWith('--');
  });
}

function packUnitBlocksFirstFit(blocks, options) {
  const validBlocks = blocks.filter(Boolean);
  if (validBlocks.length <= 1) {
    return validBlocks.map((block, index) => {
      const compaction = compactLuaIfEquivalent(block.lua, {
        kind: 'units',
        enabled: options.compactGenerated,
        padding: options.padding,
      });
      return packedGeneratedBlock('units', [block], compaction.lua, compaction, index);
    });
  }
  const sized = validBlocks
    .map(block => ({
      block,
      size: generatedEncodedBytes(block.lua, 'units', options),
      unitId: String(block.metadata?.unitId || extractUnitId(block.lua, 0)),
    }))
    .sort((left, right) => right.size - left.size || compareCanonicalText(left.unitId, right.unitId));

  const bins = [];
  for (const item of sized) {
    let placed = false;
    for (const bin of bins) {
      const combinedSource = combineUnitTables(bin.sourceLua, item.block.lua);
      const compaction = compactLuaIfEquivalent(combinedSource, {
        kind: 'units',
        enabled: options.compactGenerated,
        padding: options.padding,
      });
      if (compaction.encodedBytesAfter <= GENERATED_SLOT_TARGET) {
        bin.sourceLua = combinedSource;
        bin.items.push(item);
        placed = true;
        break;
      }
    }
    if (!placed) {
      bins.push({
        sourceLua: item.block.lua,
        items: [item],
      });
    }
  }

  return bins.map((bin, index) => {
    const orderedItems = [...bin.items].sort((left, right) => (
      compareCanonicalText(left.unitId, right.unitId)
      || compareCanonicalText(left.block.id, right.block.id)
    ));
    const canonicalSource = orderedItems.reduce(
      (acc, item) => (acc ? combineUnitTables(acc, item.block.lua) : item.block.lua),
      '',
    );
    const compaction = compactLuaIfEquivalent(canonicalSource, {
      kind: 'units',
      enabled: options.compactGenerated,
      padding: options.padding,
    });
    return packedGeneratedBlock(
      'units',
      orderedItems.map(item => item.block),
      compaction.lua,
      compaction,
      index,
    );
  });
}

function packGeneratedBlocks(blocks, kind, options) {
  if (kind === 'units') {
    return packUnitBlocksFirstFit(blocks, options);
  }
  const packed = [];
  const validBlocks = blocks.filter(Boolean);
  let cursor = 0;
  while (cursor < validBlocks.length) {
    const block = validBlocks[cursor];
    if (block.category === 'unit-patch') {
      const run = [];
      while (cursor < validBlocks.length && validBlocks[cursor].category === 'unit-patch') {
        run.push(validBlocks[cursor]);
        cursor += 1;
      }
      const sizedRun = run
        .map((item, idx) => ({
          block: item,
          idx,
          size: generatedEncodedBytes(item.lua, 'defs', options),
        }))
        .sort((left, right) => right.size - left.size || compareCanonicalText(left.block.id, right.block.id));
      const lastCloneSlotIndex = packed.reduce(
        (last, slot, idx) => (slot.blocks.some(item => item.category === 'clone-definitions') ? idx : last),
        -1,
      );
      for (const entry of sizedRun) {
        let placed = false;
        const startSlotIndex = Math.max(0, lastCloneSlotIndex);
        for (let slotIndex = startSlotIndex; slotIndex < packed.length; slotIndex += 1) {
          const slot = packed[slotIndex];
          const isHeaderOnly = slot.blocks.every(item => isCommentOnlyLua(item.lua));
          if (isHeaderOnly) continue;
          const combinedSource = `${slot.sourceLua}\n\n${entry.block.lua}`;
          const compaction = compactLuaIfEquivalent(combinedSource, {
            kind: 'defs',
            enabled: options.compactGenerated,
            padding: options.padding,
          });
          if (compaction.encodedBytesAfter <= GENERATED_SLOT_TARGET) {
            slot.sourceLua = combinedSource;
            slot.lua = compaction.lua;
            slot.compaction = compaction;
            slot.blocks.push(entry.block);
            placed = true;
            break;
          }
        }
        if (!placed) {
          const isolatedCompaction = compactLuaIfEquivalent(entry.block.lua, {
            kind: 'defs',
            enabled: options.compactGenerated,
            padding: options.padding,
          });
          packed.push({
            sourceLua: entry.block.lua,
            lua: isolatedCompaction.lua,
            compaction: isolatedCompaction,
            blocks: [entry.block],
          });
        }
      }
      continue;
    }

    cursor += 1;
    const current = packed.at(-1);
    const combinedSource = current
      ? `${current.sourceLua}\n\n${block.lua}`
      : block.lua;
    const compaction = compactLuaIfEquivalent(combinedSource, {
      kind,
      enabled: options.compactGenerated,
      padding: options.padding,
    });
    const encodedLength = compaction.encodedBytesAfter;
    const currentIsHeader = current
      && current.blocks.every(item => isCommentOnlyLua(item.lua));
    if (current && (encodedLength <= GENERATED_SLOT_TARGET || currentIsHeader)) {
      current.sourceLua = combinedSource;
      current.lua = compaction.lua;
      current.compaction = compaction;
      current.blocks.push(block);
    } else {
      const isolatedCompaction = current
        ? compactLuaIfEquivalent(block.lua, {
          kind,
          enabled: options.compactGenerated,
          padding: options.padding,
        })
        : compaction;
      packed.push({
        sourceLua: block.lua,
        lua: isolatedCompaction.lua,
        compaction: isolatedCompaction,
        blocks: [block],
      });
    }
  }
  return packed.map((entry, index) => packedGeneratedBlock(
    kind,
    entry.blocks,
    entry.lua,
    entry.compaction,
    index,
  ));
}

function materializeLane(blocks, kind, options) {
  const output = [];
  let pendingGenerated = [];
  const flushGenerated = () => {
    if (!pendingGenerated.length) return;
    output.push(...packGeneratedBlocks(pendingGenerated, kind, options));
    pendingGenerated = [];
  };
  blocks.forEach(block => {
    if (block.source === 'generated') {
      pendingGenerated.push(block);
      return;
    }
    flushGenerated();
    output.push({
      ...block,
      id: block.metadata.moduleId,
      blockIds: [block.id, ...(block.deduplicatedBlockIds || [])],
      blockCount: 1 + (block.deduplicatedBlockIds?.length || 0),
      executionBlockCount: 1,
      deduplicatedBlockCount: block.deduplicatedBlockIds?.length || 0,
      features: [block.sourceFeature],
    });
  });
  flushGenerated();
  return output;
}

export function buildCanonicalCompilerBlocks(projectState = {}, options = { compactGenerated: true, padding: false }) {
  const imported = projectState.tweakModules || [];
  const migratedUnitIds = generatedDefinitionUnitIds(projectState.generatedTweakDefsLua);
  const rawGeneratedUnitBlocks = generatedCanonicalBlocks('units', projectState.generatedTweakUnitsLua, options);
  const nonMigratedUnits = rawGeneratedUnitBlocks.filter(
    block => !migratedUnitIds.has(String(block.metadata?.unitId || '').toLowerCase()),
  );
  const { units: laneUnitBlocks, spilledDefs } = partitionUnitBlocksWithSpill(nonMigratedUnits, options);
  const defs = [
    ...normalizeImported(imported, 'defs', 'before-editor'),
    ...generatedCanonicalBlocks('defs', projectState.generatedTweakDefsLua, options),
    ...generatedUnitPatchDefinitionBlocks(projectState.generatedTweakUnitsLua, migratedUnitIds, options),
    ...spilledDefs,
    ...normalizeImported(imported, 'defs', 'after-editor'),
  ].map((block, sequence) => ({ ...block, sequence }));
  const units = [
    ...normalizeImported(imported, 'units', 'before-editor'),
    ...laneUnitBlocks,
    ...normalizeImported(imported, 'units', 'after-editor'),
  ].map((block, sequence) => ({ ...block, sequence }));
  return {
    schemaVersion: COMPILER_BLOCK_SCHEMA_VERSION,
    defs,
    units,
    all: [...defs, ...units],
  };
}

function finalizeSlots(blocks, kind, maximum, padding, firstIndex = 0) {
  const required = blocks.length;
  const slotOverflow = required > maximum;
  const prepared = blocks.map(block => {
    const encoded = encodeLobbyBase64(`${block.lua} `, { padding });
    return { ...block, encoded, encodedBytes: encoded.length };
  });
  const oversizedModules = prepared.filter(block => (
    block.encodedBytes > LOBBY_SLOT_LIMIT_CHARACTERS
  ));
  const sizeOverflow = oversizedModules.length > 0;
  const overflow = slotOverflow || sizeOverflow;
  const slots = prepared.slice(0, maximum).map((block, offset) => {
    const index = firstIndex + offset;
    const encoded = block.encoded;
    const fieldName = `tweak${kind}${index || ''}`;
    return {
      ...block,
      index,
      fieldName,
      encoded,
      compatibility: encoded.length > LOBBY_SLOT_LIMIT_CHARACTERS
        ? 'blocked'
        : encoded.length >= GENERATED_SLOT_TARGET_BYTES
          ? 'near-limit'
          : 'ok',
      command: `!bset ${fieldName} ${encoded}`,
    };
  });
  const largestModules = [...prepared]
    .sort((left, right) => (
      right.encodedBytes - left.encodedBytes
      || compareCanonicalText(left.kind, right.kind)
      || compareCanonicalText(left.id, right.id)
    ))
    .slice(0, 3)
    .map(({ id, label, encodedBytes, source }) => ({ id, label, encodedBytes, source }));
  const compacted = prepared.filter(block => block.compaction?.applied);
  return {
    kind,
    slots,
    required,
    maximum,
    overflow,
    slotOverflow,
    sizeOverflow,
    oversizedModules: oversizedModules.map(({ id, label, encodedBytes, source }) => ({
      id, label, encodedBytes, source,
    })),
    largestModules,
    totalEncodedBytes: prepared.reduce((total, block) => total + block.encodedBytes, 0),
    compaction: {
      attemptedSlotCount: prepared.filter(block => block.compaction?.attempted).length,
      appliedSlotCount: compacted.length,
      rawBytesSaved: compacted.reduce((total, block) => total + block.compaction.rawBytesSaved, 0),
      encodedBytesSaved: compacted.reduce((total, block) => total + block.compaction.encodedBytesSaved, 0),
      fallbackSlotCount: prepared.filter(block => (
        block.source === 'generated'
        && block.compaction?.attempted
        && !block.compaction?.applied
        && !['not-smaller', 'empty-source'].includes(block.compaction.reason)
      )).length,
    },
  };
}

export function compileLobbyModules(projectState, options = {}) {
  const maxDefsSlots = options.maxDefsSlots ?? MAX_DEFS_SLOTS;
  const maxUnitsSlots = options.maxUnitsSlots ?? MAX_UNITS_SLOTS;
  const firstSlotIndex = options.firstSlotIndex ?? 0;
  const executionOrder = options.executionOrder || ['units', 'defs'];
  // BAR lobby fields use one canonical encoding. Padding is intentionally
  // disabled even when an older project document contains base64Options.
  const base64Padding = false;
  const compactionOptions = {
    compactGenerated: options.compactGenerated !== false,
    padding: base64Padding,
  };
  const canonicalBlocks = buildCanonicalCompilerBlocks(projectState, compactionOptions);
  const deduplicated = options.deduplicate === false
    ? { blocks: canonicalBlocks, groups: [] }
    : deduplicateCanonicalBlocks(canonicalBlocks);
  const defsBlocks = materializeLane(deduplicated.blocks.defs, 'defs', compactionOptions);
  const unitsBlocks = materializeLane(deduplicated.blocks.units, 'units', compactionOptions);
  const defs = finalizeSlots(defsBlocks, 'defs', maxDefsSlots, base64Padding, firstSlotIndex);
  const units = finalizeSlots(unitsBlocks, 'units', maxUnitsSlots, base64Padding, firstSlotIndex);
  const hasDuplicates = deduplicated.groups.length > 0;
  const baselineDefs = hasDuplicates
    ? finalizeSlots(materializeLane(canonicalBlocks.defs, 'defs', compactionOptions), 'defs', maxDefsSlots, base64Padding, firstSlotIndex)
    : defs;
  const baselineUnits = hasDuplicates
    ? finalizeSlots(materializeLane(canonicalBlocks.units, 'units', compactionOptions), 'units', maxUnitsSlots, base64Padding, firstSlotIndex)
    : units;
  const overflow = defs.overflow || units.overflow;
  const lanes = { defs, units };
  const allSlots = executionOrder.flatMap(kind => lanes[kind]?.slots || []);
  const removedBlockCount = deduplicated.groups.reduce(
    (total, group) => total + group.removedBlockIds.length,
    0,
  );
  const rawBytesSaved = deduplicated.groups.reduce((total, group) => total + group.rawBytesSaved, 0);
  const baselineEncodedBytes = baselineDefs.totalEncodedBytes + baselineUnits.totalEncodedBytes;
  const effectiveEncodedBytes = defs.totalEncodedBytes + units.totalEncodedBytes;
  return {
    defs,
    units,
    overflow,
    slots: allSlots,
    aggregateBytes: allSlots.reduce((total, slot) => total + slot.encodedBytes, 0),
    canonicalBlocks,
    effectiveBlocks: deduplicated.blocks,
    base64Padding,
    executionOrder,
    contract: {
      id: firstSlotIndex === 0 && maxDefsSlots === 30 && maxUnitsSlots === 30 ? 'bar-30' : 'custom',
      firstSlotIndex,
      defsSlots: maxDefsSlots,
      unitsSlots: maxUnitsSlots,
    },
    optimizationProfile: options.optimizationProfile || 'balanced',
    compaction: {
      enabled: options.compactGenerated !== false,
      equivalenceGuarded: true,
      attemptedSlotCount: defs.compaction.attemptedSlotCount + units.compaction.attemptedSlotCount,
      appliedSlotCount: defs.compaction.appliedSlotCount + units.compaction.appliedSlotCount,
      rawBytesSaved: defs.compaction.rawBytesSaved + units.compaction.rawBytesSaved,
      encodedBytesSaved: defs.compaction.encodedBytesSaved + units.compaction.encodedBytesSaved,
      fallbackSlotCount: defs.compaction.fallbackSlotCount + units.compaction.fallbackSlotCount,
    },
    deduplication: {
      enabled: options.deduplicate !== false,
      groups: deduplicated.groups,
      removedBlockCount,
      rawBytesSaved,
      encodedBytesSaved: Math.max(0, baselineEncodedBytes - effectiveEncodedBytes),
      slotsSaved: Math.max(0, baselineDefs.required + baselineUnits.required - defs.required - units.required),
      before: {
        blockCount: canonicalBlocks.all.length,
        slotCount: baselineDefs.required + baselineUnits.required,
        encodedBytes: baselineEncodedBytes,
      },
      after: {
        blockCount: deduplicated.blocks.all.length,
        slotCount: defs.required + units.required,
        encodedBytes: effectiveEncodedBytes,
      },
    },
  };
}

export function buildLobbyCommands(compiledModules) {
  if (!compiledModules || compiledModules.overflow) return '';
  return compiledModules.slots.map(slot => slot.command).join('\n');
}

const VALID_SLOT_NAME_PATTERN = /^tweak(?:units|defs)(?:[1-9]|[12]\d)?$/;
const HUMAN_TITLE_COMMENT_RE = /^--(?![ \t]*(?:EDITP_|BMF_))(?!\[=*\[)([^\r\n]*)/;

export function extractSlotTitle(lua) {
  const match = String(lua || '').match(HUMAN_TITLE_COMMENT_RE);
  return match ? match[1].trim() : '';
}

export function applySlotTitleToLua(lua, title) {
  const source = String(lua || '');
  const clean = String(title ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (clean) {
    if (HUMAN_TITLE_COMMENT_RE.test(source)) {
      return source.replace(HUMAN_TITLE_COMMENT_RE, `-- ${clean}`);
    }
    return `-- ${clean}\n${source}`;
  }
  if (HUMAN_TITLE_COMMENT_RE.test(source)) {
    return source.replace(/^--(?![ \t]*(?:EDITP_|BMF_))(?!\[=*\[)[^\r\n]*\r?\n?/, '');
  }
  return source;
}

export function getValidSlotNamesForKind(kind, maxSlots = 30) {
  const safeKind = kind === 'defs' ? 'defs' : 'units';
  const count = Math.max(1, Math.min(30, Math.floor(Number(maxSlots) || 30)));
  return Array.from({ length: count }, (_, i) => `tweak${safeKind}${i || ''}`);
}

export function applyLobbySlotNameOverrides(slots = [], overrides = {}, options = {}) {
  const safeSlots = Array.isArray(slots) ? slots : [];
  const titleOverrides = options?.titleOverrides || {};
  const base64Padding = Boolean(options?.base64Padding);
  const counts = new Map();
  let hasOverrides = false;

  const preliminary = safeSlots.map(slot => {
    const raw = overrides?.[slot.fieldName];
    const effectiveFieldName = raw !== undefined ? String(raw).trim() : slot.fieldName;
    const isRenamed = raw !== undefined && effectiveFieldName !== slot.fieldName;
    const defaultTitle = extractSlotTitle(slot.lua);
    const hasTitleOverride = titleOverrides[slot.fieldName] !== undefined;
    const effectiveTitle = hasTitleOverride
      ? String(titleOverrides[slot.fieldName] ?? '').replace(/[\r\n]+/g, ' ').trim()
      : defaultTitle;
    const isTitleRenamed = hasTitleOverride && effectiveTitle !== defaultTitle;
    if (isRenamed || isTitleRenamed) hasOverrides = true;

    const effectiveLua = isTitleRenamed ? applySlotTitleToLua(slot.lua, effectiveTitle) : slot.lua;
    const effectiveEncoded = isTitleRenamed
      ? encodeLobbyBase64(`${effectiveLua} `, { padding: base64Padding })
      : slot.encoded;
    const effectiveEncodedBytes = effectiveEncoded ? effectiveEncoded.length : (Number(slot.encodedBytes) || 0);
    const effectiveCompatibility = isTitleRenamed
      ? (effectiveEncodedBytes > LOBBY_SLOT_LIMIT_CHARACTERS
          ? 'blocked'
          : effectiveEncodedBytes >= GENERATED_SLOT_TARGET
            ? 'near-limit'
            : 'ok')
      : slot.compatibility;
    const sizeOverflow = isTitleRenamed && effectiveEncodedBytes > LOBBY_SLOT_LIMIT_CHARACTERS;

    const invalid = !effectiveFieldName || /\s/.test(effectiveFieldName);
    if (!invalid) {
      const key = effectiveFieldName.toLowerCase();
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return {
      slot,
      effectiveFieldName,
      isRenamed,
      invalid,
      defaultTitle,
      effectiveTitle,
      isTitleRenamed,
      effectiveLua,
      effectiveEncoded,
      effectiveEncodedBytes,
      effectiveCompatibility,
      sizeOverflow,
    };
  });

  const errorSet = new Set();
  const resolved = preliminary.map(item => {
    const {
      slot,
      effectiveFieldName,
      isRenamed,
      invalid,
      defaultTitle,
      effectiveTitle,
      isTitleRenamed,
      effectiveLua,
      effectiveEncoded,
      effectiveEncodedBytes,
      effectiveCompatibility,
      sizeOverflow,
    } = item;
    const duplicate = !invalid && (counts.get(effectiveFieldName.toLowerCase()) || 0) > 1;
    const nonStandard = !invalid && !VALID_SLOT_NAME_PATTERN.test(effectiveFieldName);
    let error = '';
    if (!effectiveFieldName) {
      error = `${slot.fieldName}: slot name cannot be empty`;
    } else if (/\s/.test(effectiveFieldName)) {
      error = `${slot.fieldName}: slot name cannot contain spaces`;
    } else if (duplicate) {
      error = `Duplicate slot name "${effectiveFieldName}"`;
    } else if (sizeOverflow) {
      error = `${effectiveFieldName}: title pushes slot over ${LOBBY_SLOT_LIMIT_CHARACTERS.toLocaleString()} chars`;
    }
    if (error) errorSet.add(error);
    return {
      ...slot,
      effectiveFieldName,
      effectiveCommand: invalid || sizeOverflow ? '' : `!bset ${effectiveFieldName} ${effectiveEncoded}`,
      isRenamed,
      invalid,
      duplicate,
      nonStandard,
      error,
      defaultTitle,
      effectiveTitle,
      isTitleRenamed,
      effectiveLua,
      effectiveEncoded,
      effectiveEncodedBytes,
      effectiveCompatibility,
      sizeOverflow,
    };
  });

  const errors = [...errorSet];
  const hasErrors = errors.length > 0;
  return {
    slots: resolved,
    errors,
    hasErrors,
    hasOverrides,
    commands: hasErrors ? '' : resolved.map(slot => slot.effectiveCommand).join('\n'),
  };
}

export function buildShiftedLaneOverrides(slots = [], kind, startIndex, currentOverrides = {}) {
  const start = Math.max(0, Math.min(29, Math.floor(Number(startIndex) || 0)));
  const next = { ...(currentOverrides || {}) };
  (slots || []).filter(slot => slot.kind === kind).forEach((slot, offset) => {
    const num = start + offset;
    const nextName = `tweak${kind}${num || ''}`;
    if (nextName === slot.fieldName) delete next[slot.fieldName];
    else next[slot.fieldName] = nextName;
  });
  return next;
}
