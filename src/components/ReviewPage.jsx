import { useMemo, useState } from 'react';
import { Button, EmptyState, PageShell, SwitchField, Tabs, TextAreaField, TextField, Type } from './ui.jsx';
import ByteBudgetInspector from './ByteBudgetInspector.jsx';
import ExportTraceInspector from './ExportTraceInspector.jsx';
import { analyzeTweakPackage } from '../utils/tweakPackage.js';
import { formatLuaForPreview } from '../utils/luaPrettyPrint.js';
import { buildCompatibilityPreflight } from '../utils/compatibilityPreflight.js';
import { validateCompiledLobbyModules } from '../utils/compilerValidation.js';
import {
  GENERATED_SLOT_TARGET_BYTES,
  LOBBY_SLOT_LIMIT_CHARACTERS,
} from '../utils/byteBudget.js';
import {
  applyLobbySlotNameOverrides,
  buildShiftedLaneOverrides,
  getValidSlotNamesForKind,
} from '../utils/lobbyModules.js';
import '../styles/features/review-export.css';
import {
  EXPORT_OPTIMIZATION_PROFILES,
  getExportOptimizationProfile,
} from '../config/exportOptimizationProfiles.js';

const LEGACY_TABS = [
  { id: 'tweakdefs_lua', label: 'Definitions Lua' },
  { id: 'tweakunits_lua', label: 'Units Lua' },
  { id: 'tweakdefs_b64', label: 'Definitions Base64' },
  { id: 'tweakunits_b64', label: 'Units Base64' },
];

function formatPatchValue(value) {
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string' && value.length > 36) return `${value.slice(0, 33)}…`;
  return String(value);
}

function normalizeIssueSeverity(level) {
  if (level === 'blocker' || level === 'error') return 'blocker';
  if (level === 'warning' || level === 'review') return 'warning';
  if (level === 'pass') return 'pass';
  return 'info';
}

function canonicalIssueKey(item) {
  const text = `${item.title || ''} ${item.detail || ''}`.toLowerCase();
  const unitKey = String(item.unitId || '').toLowerCase()
    || String(item.title || '').toLowerCase()
      .replace(/\s+(has no normal production path|builder assignments|is not assigned).*$/, '')
      .replace(/^[^a-z0-9]+/, '')
      .trim();
  if (/no normal production path|not assigned to a builder|builder assignments/.test(text)) {
    return `missing-producer::${unitKey}`;
  }
  return `${item.severity}::${String(item.title || '').toLowerCase().trim()}::${unitKey}`;
}

export default function ReviewPage({
  modifiedUnitIds, tweaks, clones, buildMenuSteps, disabledUnitIds, validationIssues,
  gadgetContractResults,
  projectChangeCount, unitNames, projectName, projectAuthor, projectDesc,
  setProjectName, setProjectAuthor, setProjectDesc,
  includeTweaks, includeClones, includeRosters, includeHeader,
  exportOptimizationProfile = 'balanced',
  setIncludeTweaks, setIncludeClones, setIncludeRosters, setIncludeHeader, setExportOptimizationProfile,
  activeOutputTab, setActiveOutputTab, activeCompiledOutput, activeCompiledOutputFallback,
  tweakDefsB64, tweakUnitsB64,
  totalBytesUsed, lobbyByteLimit,
  compiledLobbyModules, lobbyCommands,
  tweakModules = [], lobbySetup = null, supportingWeaponDefs = [], weaponLibrary = [], knownUnitIds = [],
  integrityReport, onRepairIntegrity,
  onBack, onExport, onOpenSummary, onEditUnit, onOpenTweakLab, onOpenBuildMenus, onOpenWeaponLab, onToast,
}) {
  const [activeView, setActiveView] = useState('output');
  const [railMode, setRailMode] = useState('slots');
  const [selectedSlotField, setSelectedSlotField] = useState('');
  const [slotPreviewMode, setSlotPreviewMode] = useState('lua');
  const [issueFilter, setIssueFilter] = useState('all');
  const [showPassedChecks, setShowPassedChecks] = useState(false);
  const [slotNameOverrides, setSlotNameOverrides] = useState({});
  const [slotTitleOverrides, setSlotTitleOverrides] = useState({});

  const lobbySlots = useMemo(() => compiledLobbyModules?.slots || [], [compiledLobbyModules]);
  const unitsMax = compiledLobbyModules?.units?.maximum || 30;
  const defsMax = compiledLobbyModules?.defs?.maximum || 30;
  const totalMaxSlots = unitsMax + defsMax;
  const validUnitsSlotNames = useMemo(() => getValidSlotNamesForKind('units', unitsMax), [unitsMax]);
  const validDefsSlotNames = useMemo(() => getValidSlotNamesForKind('defs', defsMax), [defsMax]);
  const resolvedSlotsState = useMemo(
    () => applyLobbySlotNameOverrides(lobbySlots, slotNameOverrides, {
      titleOverrides: slotTitleOverrides,
      base64Padding: compiledLobbyModules?.base64Padding ?? false,
    }),
    [compiledLobbyModules?.base64Padding, lobbySlots, slotNameOverrides, slotTitleOverrides],
  );
  const resolvedLobbySlots = resolvedSlotsState.slots;
  const activeOptimizationProfile = getExportOptimizationProfile(exportOptimizationProfile);
  const legacyDefsWithinLimit = !tweakDefsB64 || tweakDefsB64.length <= LOBBY_SLOT_LIMIT_CHARACTERS;
  const legacyUnitsWithinLimit = !tweakUnitsB64 || tweakUnitsB64.length <= LOBBY_SLOT_LIMIT_CHARACTERS;
  const selectedLobbySlot = resolvedLobbySlots.find(slot => slot.fieldName === selectedSlotField) || resolvedLobbySlots[0] || null;
  const formattedSlotLua = useMemo(
    () => (selectedLobbySlot ? formatLuaForPreview(selectedLobbySlot.effectiveLua) : ''),
    [selectedLobbySlot],
  );
  const selectedSlotOutput = selectedLobbySlot
    ? slotPreviewMode === 'command'
      ? selectedLobbySlot.effectiveCommand
      : slotPreviewMode === 'base64'
        ? selectedLobbySlot.effectiveEncoded
        : formattedSlotLua
    : '';

  const updateSlotName = (originalFieldName, value) => {
    setSlotNameOverrides(current => {
      const next = { ...current };
      if (value === originalFieldName) delete next[originalFieldName];
      else next[originalFieldName] = value;
      return next;
    });
  };
  const updateSlotTitle = (originalFieldName, defaultTitle, value) => {
    setSlotTitleOverrides(current => {
      const next = { ...current };
      if (value.trim() === defaultTitle) delete next[originalFieldName];
      else next[originalFieldName] = value;
      return next;
    });
  };
  const shiftLaneSlots = (kind, startIndex) => {
    setSlotNameOverrides(current => buildShiftedLaneOverrides(lobbySlots, kind, startIndex, current));
  };
  const resetSlotNames = () => {
    setSlotNameOverrides({});
    setSlotTitleOverrides({});
  };

  const packageAnalysis = useMemo(
    () => analyzeTweakPackage(tweakModules, { knownUnitIds }),
    [knownUnitIds, tweakModules],
  );
  const compilerValidation = useMemo(
    () => validateCompiledLobbyModules(compiledLobbyModules),
    [compiledLobbyModules],
  );
  const compatibilityReport = useMemo(() => buildCompatibilityPreflight({
    validationIssues,
    compiledModules: compiledLobbyModules,
    compilerValidation,
    tweakModules,
    packageAnalysis,
    lobbySetup,
    supportingWeaponDefs,
    tweaks,
    clones,
    weaponLibrary,
    knownUnitIds,
    gadgetContractResults,
  }), [clones, compiledLobbyModules, compilerValidation, gadgetContractResults, knownUnitIds, lobbySetup, packageAnalysis, supportingWeaponDefs, tweakModules, tweaks, validationIssues, weaponLibrary]);

  // Single deduplicated issue feed across Integrity Doctor, Preflight, and Validation Center.
  const unifiedIssues = useMemo(() => {
    const map = new Map();
    const register = entry => {
      const key = canonicalIssueKey(entry);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, entry);
        return;
      }
      const existingRank = existing.severity === 'blocker' ? 3 : existing.severity === 'warning' ? 2 : 1;
      const nextRank = entry.severity === 'blocker' ? 3 : entry.severity === 'warning' ? 2 : 1;
      if (nextRank > existingRank || (!existing.action && entry.action) || (!existing.repair && entry.repair)) {
        map.set(key, {
          ...existing,
          ...entry,
          sources: [...new Set([...existing.sources, ...entry.sources])],
        });
      } else {
        existing.sources = [...new Set([...existing.sources, ...entry.sources])];
      }
    };

    (integrityReport?.findings || []).forEach(finding => {
      register({
        id: finding.id,
        severity: normalizeIssueSeverity(finding.severity),
        title: finding.title,
        detail: finding.detail,
        unitId: finding.action?.unitId || null,
        action: finding.action || null,
        repair: finding.repair || null,
        sources: ['Integrity'],
      });
    });

    (validationIssues || []).forEach((issue, index) => {
      register({
        id: `validation-${issue.unitId || 'global'}-${index}`,
        severity: normalizeIssueSeverity(issue.level),
        title: `${unitNames[issue.unitId] || issue.unitId || 'Project'} · ${issue.field || issue.category || 'Validation'}`,
        detail: issue.message,
        unitId: issue.unitId || null,
        action: issue.unitId ? { type: 'unit', unitId: issue.unitId, label: 'Open unit' } : null,
        repair: null,
        sources: ['Validation'],
      });
    });

    (compatibilityReport?.items || []).forEach(item => {
      register({
        id: item.id,
        severity: normalizeIssueSeverity(item.level),
        title: item.title,
        detail: item.detail,
        unitId: item.action?.unitId || null,
        action: item.action || null,
        repair: null,
        sources: ['Preflight'],
      });
    });

    const rank = { blocker: 0, warning: 1, info: 2, pass: 3 };
    return [...map.values()].sort((a, b) => rank[a.severity] - rank[b.severity] || a.title.localeCompare(b.title));
  }, [compatibilityReport, integrityReport, unitNames, validationIssues]);

  const issueCounts = useMemo(() => unifiedIssues.reduce((acc, item) => {
    acc[item.severity] = (acc[item.severity] || 0) + 1;
    return acc;
  }, { blocker: 0, warning: 0, info: 0, pass: 0 }), [unifiedIssues]);

  const actionableIssueCount = issueCounts.blocker + issueCounts.warning;
  const visibleIssues = unifiedIssues.filter(item => {
    if (item.severity === 'pass') return showPassedChecks && issueFilter === 'all';
    if (issueFilter === 'all') return true;
    return item.severity === issueFilter;
  });

  const sortedPatchedUnits = useMemo(() => (
    [...modifiedUnitIds]
      .sort((a, b) => a.localeCompare(b))
      .map(id => {
        const patchEntries = Object.entries(tweaks[id] || {})
          .filter(([, val]) => val !== undefined && val !== null)
          .sort(([left], [right]) => left.localeCompare(right));
        return { id, name: unitNames[id] || id, entries: patchEntries };
      })
  ), [modifiedUnitIds, tweaks, unitNames]);

  const copyOutput = async () => {
    try {
      await navigator.clipboard.writeText(activeCompiledOutput || activeCompiledOutputFallback);
      onToast('Compiled output copied');
    } catch {
      onToast('Could not copy output. Select the text and copy it manually.');
    }
  };
  const copyLobbyValue = async (label, value) => {
    if (!value || !compatibilityReport.canCopyLobbyCommands) return;
    try {
      await navigator.clipboard.writeText(value);
      onToast(`${label} copied`);
    } catch {
      onToast(`Could not copy ${label}.`);
    }
  };
  const effectiveLobbyCommands = (!lobbyCommands || compiledLobbyModules?.overflow || resolvedSlotsState.hasErrors)
    ? ''
    : resolvedSlotsState.commands;
  const canCopyAll = Boolean(
    effectiveLobbyCommands
    && compatibilityReport.canCopyLobbyCommands
    && !resolvedSlotsState.hasErrors,
  );
  const copyAllLobbyCommands = async () => {
    if (!canCopyAll) return;
    try {
      await navigator.clipboard.writeText(effectiveLobbyCommands);
      onToast('All BAR lobby commands copied');
    } catch {
      onToast('Could not copy lobby commands. Copy each slot separately.');
    }
  };
  const handleIssueAction = action => {
    if (!action) return;
    if (action.type === 'unit' && action.unitId) onEditUnit?.(action.unitId);
    if (action.type === 'tweak-lab') onOpenTweakLab?.();
    if (action.type === 'build-menu') onOpenBuildMenus?.(action.builderId);
    if (action.type === 'weapon-lab') onOpenWeaponLab?.(action.blueprintId);
    if (action.type === 'review-settings') setActiveView('settings');
  };

  const viewTabs = [
    { id: 'output', label: 'Output', count: lobbySlots.length },
    { id: 'issues', label: 'Issues', count: actionableIssueCount },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <PageShell
      className="review-workspace"
      label="Review and export"
      eyebrow="Export"
      title="Review & Export"
      description={`${projectName || 'Untitled BAR project'} · ${projectChangeCount} changes · ${totalBytesUsed.toLocaleString()} chars`}
      capabilityId="workspace.review"
      metrics={[
        { label: 'Slots', value: `${lobbySlots.length}/${totalMaxSlots}` },
        { label: 'Issues', value: actionableIssueCount },
      ]}
      actions={(
        <>
          <Button onClick={onBack}>Back</Button>
          <Button onClick={onExport}>Download JSON</Button>
          <Button
            variant="primary"
            onClick={copyAllLobbyCommands}
            disabled={!canCopyAll}
          >
            Copy all !bset commands
          </Button>
        </>
      )}
      bodyClassName="review-workspace__body"
      scrollMode="contained"
    >
      <div className="review-shell">
        <div className="review-tab-bar">
          <Tabs
            label="Review and export sections"
            items={viewTabs}
            value={activeView}
            onChange={setActiveView}
          />
          <div className="review-tab-bar__meta">
            <span className="review-tab-bar__counts">
              {modifiedUnitIds.length} units · {clones.length} clones · {buildMenuSteps.length} rosters{disabledUnitIds.length ? ` · ${disabledUnitIds.length} disabled` : ''}
            </span>
            <span className={`review-status ${compatibilityReport.status === 'blocked' ? 'error' : compatibilityReport.status === 'review' ? 'warning' : 'ready'}`}>
              {compatibilityReport.status === 'blocked' ? 'Blocked' : compatibilityReport.status === 'review' ? 'Review' : 'Clear'}
            </span>
            <button type="button" className="text-button" onClick={() => onOpenSummary('tweaks')}>
              Full summary
            </button>
          </div>
        </div>

        {compiledLobbyModules?.overflow && (
          <div className="lobby-slot-overflow" role="alert">
            <strong>Package exceeds BAR lobby limits.</strong>
            <span>
              {compiledLobbyModules.defs.sizeOverflow || compiledLobbyModules.units.sizeOverflow
                ? `A field exceeds ${LOBBY_SLOT_LIMIT_CHARACTERS.toLocaleString()} chars.`
                : 'Too many fields in one lane.'}{' '}
              Disable an imported module or reduce a generated section.
            </span>
          </div>
        )}

        {activeView === 'output' && (
          <section className="review-output-stage" aria-label="Generated output">
            <aside className="review-output-rail">
              <div className="lobby-slot-capacity" aria-label="Lobby slot usage">
                {[
                  { id: 'units', label: 'Units', data: compiledLobbyModules?.units, max: unitsMax },
                  { id: 'defs', label: 'Definitions', data: compiledLobbyModules?.defs, max: defsMax },
                ].map(group => (
                  <div
                    key={group.id}
                    className={group.data?.overflow ? 'is-overflow' : ''}
                    style={{ '--slot-capacity': `${Math.min(100, ((group.data?.required || 0) / (group.data?.maximum || group.max)) * 100)}%` }}
                  >
                    <span>{group.label}</span>
                    <strong>{group.data?.required || 0} / {group.data?.maximum || group.max}</strong>
                    <i aria-hidden="true"><b /></i>
                  </div>
                ))}
              </div>

              <div className="review-rail-switch" role="tablist" aria-label="Browse output">
                <button
                  type="button"
                  role="tab"
                  aria-selected={railMode === 'slots'}
                  className={railMode === 'slots' ? 'is-active' : ''}
                  onClick={() => setRailMode('slots')}
                >
                  Slots ({lobbySlots.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={railMode === 'patches'}
                  className={railMode === 'patches' ? 'is-active' : ''}
                  onClick={() => setRailMode('patches')}
                >
                  Patches ({sortedPatchedUnits.length})
                </button>
              </div>

              <div className="review-rail-scroll">
                {railMode === 'slots' ? (
                  <nav className="lobby-slot-index" aria-label="Generated lobby slots">
                    <datalist id="lobby-slot-options-units">
                      {validUnitsSlotNames.map(name => <option key={name} value={name} />)}
                    </datalist>
                    <datalist id="lobby-slot-options-defs">
                      {validDefsSlotNames.map(name => <option key={name} value={name} />)}
                    </datalist>
                    {resolvedSlotsState.hasErrors && (
                      <div className="lobby-slot-name-error" role="alert">
                        {resolvedSlotsState.errors.join(' · ')}
                      </div>
                    )}
                    {['units', 'defs'].map(kind => {
                      const laneSlots = resolvedLobbySlots.filter(slot => slot.kind === kind);
                      const firstMatch = laneSlots[0]?.effectiveFieldName?.match(/^tweak(?:units|defs)(\d*)$/);
                      const startValue = firstMatch ? (firstMatch[1] || '0') : '0';
                      const laneHasOverrides = laneSlots.some(slot => slot.isRenamed || slot.isTitleRenamed);
                      return (
                        <div className="lobby-slot-index__group" key={kind}>
                          <div className="lobby-slot-index__head">
                            <span>{kind === 'units' ? 'Units · Load 1st' : 'Definitions · Load 2nd'}</span>
                            {laneSlots.length > 0 && (
                              <div className="lobby-slot-shift">
                                <label>
                                  Start #
                                  <input
                                    type="number"
                                    min={0}
                                    max={29}
                                    value={startValue}
                                    aria-label={`Starting slot number for ${kind}`}
                                    onChange={event => shiftLaneSlots(kind, event.target.value)}
                                  />
                                </label>
                                {laneHasOverrides && (
                                  <button type="button" className="text-button" onClick={resetSlotNames}>
                                    Reset
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                          {laneSlots.map(slot => {
                            const usagePct = Math.min(100, Math.round((slot.effectiveEncodedBytes / LOBBY_SLOT_LIMIT_CHARACTERS) * 100));
                            const isSelected = selectedLobbySlot?.fieldName === slot.fieldName;
                            const isConflict = slot.invalid || slot.duplicate || slot.sizeOverflow;
                            return (
                              <div
                                key={slot.fieldName}
                                className={`lobby-slot-row${isSelected ? ' is-active' : ''}${slot.isRenamed || slot.isTitleRenamed ? ' is-renamed' : ''}${isConflict ? ' is-conflict' : ''} is-${slot.effectiveCompatibility}`}
                              >
                                <div
                                  className={`lobby-slot-row__select${isSelected ? ' is-active' : ''}`}
                                  onClick={() => setSelectedSlotField(slot.fieldName)}
                                >
                                  <span className="lobby-slot-row__top">
                                    <input
                                      type="text"
                                      className="lobby-slot-row__name-input"
                                      list={`lobby-slot-options-${slot.kind}`}
                                      value={slotNameOverrides[slot.fieldName] ?? slot.fieldName}
                                      aria-label={`Slot name for ${slot.fieldName}`}
                                      title={slot.error || (slot.isRenamed ? `Default: ${slot.fieldName}` : slot.fieldName)}
                                      onFocus={() => setSelectedSlotField(slot.fieldName)}
                                      onClick={event => event.stopPropagation()}
                                      onChange={event => updateSlotName(slot.fieldName, event.target.value)}
                                    />
                                    <small>{slot.effectiveEncodedBytes.toLocaleString()} B</small>
                                  </span>
                                  <span className="lobby-slot-row__title">
                                    <span aria-hidden="true">--</span>
                                    <input
                                      type="text"
                                      className="lobby-slot-row__title-input"
                                      value={slotTitleOverrides[slot.fieldName] ?? slot.defaultTitle}
                                      placeholder={slot.label || 'In-game title…'}
                                      aria-label={`In-game title for ${slot.fieldName}`}
                                      onFocus={() => setSelectedSlotField(slot.fieldName)}
                                      onClick={event => event.stopPropagation()}
                                      onChange={event => updateSlotTitle(slot.fieldName, slot.defaultTitle, event.target.value)}
                                    />
                                  </span>
                                  <span className="lobby-slot-row__meter" aria-hidden="true">
                                    <i style={{ width: `${usagePct}%` }} />
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  className="lobby-slot-row__copy"
                                  aria-label={`Copy !bset for ${slot.effectiveFieldName}`}
                                  title={`Copy !bset (${usagePct}% of limit)`}
                                  disabled={!compatibilityReport.canCopyLobbyCommands || isConflict}
                                  onClick={() => copyLobbyValue(slot.effectiveFieldName, slot.effectiveCommand)}
                                >
                                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" width="13" height="13" aria-hidden="true">
                                    <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
                                    <path d="M10.5 5.5V4a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5" />
                                  </svg>
                                </button>
                              </div>
                            );
                          })}
                          {laneSlots.length === 0 && <em>Empty</em>}
                        </div>
                      );
                    })}
                  </nav>
                ) : (
                  <div className="review-patch-tree__list">
                    {sortedPatchedUnits.length === 0 ? (
                      <em className="review-patch-tree__empty">No unit overrides</em>
                    ) : sortedPatchedUnits.map(unit => (
                      <details key={unit.id} className="review-patch-node">
                        <summary>
                          <span className="review-patch-node__name" title={unit.name}>{unit.name}</span>
                          <code>{unit.entries.length}</code>
                        </summary>
                        <div className="review-patch-node__body">
                          {unit.entries.slice(0, 12).map(([key, val]) => {
                            const formattedValue = formatPatchValue(val);
                            return (
                              <div key={key} className="review-patch-kv">
                                <span title={key}>{key}</span>
                                <code title={formattedValue}>{formattedValue}</code>
                              </div>
                            );
                          })}
                          {unit.entries.length > 12 && (
                            <small className="review-patch-more">+{unit.entries.length - 12} more</small>
                          )}
                          <button type="button" className="text-button" onClick={() => onEditUnit?.(unit.id)}>Edit unit</button>
                        </div>
                      </details>
                    ))}
                  </div>
                )}
              </div>
            </aside>

            <div className="lobby-slot-viewer review-code-stage" aria-live="polite">
              {selectedLobbySlot ? (
                <>
                  <div className="lobby-slot-viewer__header">
                    <div>
                      <span>{selectedLobbySlot.source === 'imported' ? 'Imported' : 'Generated'} · {selectedLobbySlot.kind === 'units' ? 'Load 1st' : 'Load 2nd'}</span>
                      <div className="lobby-slot-viewer__name-row">
                        <input
                          type="text"
                          className="lobby-slot-viewer__name-input"
                          list={`lobby-slot-options-${selectedLobbySlot.kind}`}
                          value={slotNameOverrides[selectedLobbySlot.fieldName] ?? selectedLobbySlot.fieldName}
                          aria-label="Edit selected slot name"
                          onChange={event => updateSlotName(selectedLobbySlot.fieldName, event.target.value)}
                        />
                        {selectedLobbySlot.isRenamed && (
                          <>
                            <small className="lobby-slot-viewer__hint">(default: {selectedLobbySlot.fieldName})</small>
                            <button type="button" className="text-button" onClick={() => updateSlotName(selectedLobbySlot.fieldName, selectedLobbySlot.fieldName)}>
                              Reset
                            </button>
                          </>
                        )}
                      </div>
                      <div className="lobby-slot-viewer__title-row">
                        <span aria-hidden="true">--</span>
                        <input
                          type="text"
                          className="lobby-slot-viewer__title-input"
                          value={slotTitleOverrides[selectedLobbySlot.fieldName] ?? selectedLobbySlot.defaultTitle}
                          placeholder={selectedLobbySlot.label || 'In-game -- title…'}
                          aria-label="Edit selected slot in-game title"
                          onChange={event => updateSlotTitle(selectedLobbySlot.fieldName, selectedLobbySlot.defaultTitle, event.target.value)}
                        />
                        {selectedLobbySlot.isTitleRenamed && (
                          <button type="button" className="text-button" onClick={() => updateSlotTitle(selectedLobbySlot.fieldName, selectedLobbySlot.defaultTitle, selectedLobbySlot.defaultTitle)}>
                            Reset title
                          </button>
                        )}
                      </div>
                      {selectedLobbySlot.error ? (
                        <p className="lobby-slot-viewer__hint is-error">{selectedLobbySlot.error}</p>
                      ) : selectedLobbySlot.nonStandard ? (
                        <p className="lobby-slot-viewer__hint">Custom name — standard BAR fields are tweak{selectedLobbySlot.kind} / tweak{selectedLobbySlot.kind}1–29.</p>
                      ) : (
                        <p>{selectedLobbySlot.label}</p>
                      )}
                    </div>
                    <span className={`slot-compatibility is-${selectedLobbySlot.effectiveCompatibility}`}>
                      {selectedLobbySlot.effectiveCompatibility === 'blocked'
                        ? 'Over limit'
                        : selectedLobbySlot.effectiveCompatibility === 'near-limit'
                          ? 'Near limit'
                          : 'OK'}
                    </span>
                  </div>
                  <div className="lobby-slot-viewer__toolbar">
                    <div role="group" aria-label="Slot preview format">
                      {[
                        ['lua', 'Lua'],
                        ['command', '!bset'],
                        ['base64', 'Base64'],
                      ].map(([id, label]) => (
                        <button
                          type="button"
                          key={id}
                          className={slotPreviewMode === id ? 'is-active' : ''}
                          aria-pressed={slotPreviewMode === id}
                          onClick={() => setSlotPreviewMode(id)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <Button
                      size="sm"
                      onClick={() => copyLobbyValue(
                        selectedLobbySlot.effectiveFieldName,
                        slotPreviewMode === 'lua' ? formattedSlotLua : slotPreviewMode === 'base64' ? selectedLobbySlot.effectiveEncoded : selectedLobbySlot.effectiveCommand,
                      )}
                      disabled={slotPreviewMode !== 'lua' && (!compatibilityReport.canCopyLobbyCommands || selectedLobbySlot.invalid || selectedLobbySlot.duplicate || selectedLobbySlot.sizeOverflow)}
                    >
                      Copy {slotPreviewMode === 'lua' ? 'Lua' : slotPreviewMode === 'base64' ? 'Base64' : '!bset'}
                    </Button>
                  </div>
                  <pre className={`lobby-slot-code review-code-stage__pre${slotPreviewMode === 'lua' ? '' : ' is-encoded'}`}>{selectedSlotOutput}</pre>
                </>
              ) : (
                <EmptyState
                  compact
                  title="No output yet"
                  description="Edit a unit, add a clone, or enable a module to emit BAR lobby fields."
                />
              )}
            </div>
          </section>
        )}

        {activeView === 'issues' && (
          <section className="review-issues-stage" aria-label="Deduplicated issues">
            <div className="review-issues-toolbar">
              <div className="review-issues-filters" role="group" aria-label="Filter issues by severity">
                {[
                  ['all', `All (${actionableIssueCount + issueCounts.info})`],
                  ['blocker', `Blockers (${issueCounts.blocker})`],
                  ['warning', `Warnings (${issueCounts.warning})`],
                  ['info', `Advisories (${issueCounts.info})`],
                ].map(([id, label]) => (
                  <button
                    type="button"
                    key={id}
                    className={issueFilter === id ? 'is-active' : ''}
                    aria-pressed={issueFilter === id}
                    onClick={() => setIssueFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="review-issues-actions">
                <label className="review-passed-toggle">
                  <input
                    type="checkbox"
                    checked={showPassedChecks}
                    onChange={event => setShowPassedChecks(event.target.checked)}
                  />
                  <span>Show passed ({issueCounts.pass})</span>
                </label>
                {integrityReport?.repairableCount > 0 && (
                  <Button size="sm" onClick={onRepairIntegrity}>
                    Fix {integrityReport.repairableCount} safe
                  </Button>
                )}
              </div>
            </div>

            <div className="review-issues-scroll">
              {visibleIssues.length === 0 ? (
                <EmptyState
                  compact
                  title={actionableIssueCount === 0 ? 'No issues detected' : 'No matching items'}
                  description={actionableIssueCount === 0 ? 'Toggle "Show passed" to inspect verified checks.' : 'Switch filter to view other findings.'}
                />
              ) : (
                <div className="review-issue-list">
                  {visibleIssues.map(item => (
                    <article key={item.id} className={`review-issue-row is-${item.severity}`}>
                      <span className={`review-issue-dot is-${item.severity}`} aria-hidden="true" />
                      <div className="review-issue-copy">
                        <div className="review-issue-head">
                          <strong>{item.title}</strong>
                          <small>{item.sources.join(' · ')}</small>
                        </div>
                        <p>{item.detail}</p>
                      </div>
                      {item.action && (
                        <Button size="sm" onClick={() => handleIssueAction(item.action)}>
                          {item.action.label || 'Open'}
                        </Button>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {activeView === 'settings' && (
          <section className="review-settings-stage" aria-label="Export settings">
            <div className="review-settings-grid">
              <div className="review-settings-card">
                <Type as="h3" variant="subsection-title">Project identity</Type>
                <div className="export-metadata-grid">
                  <TextField label="Mod name" value={projectName} onChange={event => setProjectName(event.target.value)} />
                  <TextField label="Author" value={projectAuthor} onChange={event => setProjectAuthor(event.target.value)} />
                  <TextAreaField className="full" label="Description" value={projectDesc} onChange={event => setProjectDesc(event.target.value)} />
                </div>
              </div>

              <div className="review-settings-card">
                <Type as="h3" variant="subsection-title">Export contents</Type>
                <div className="export-console-flags">
                  <SwitchField label="Parameter tweaks" checked={includeTweaks} onChange={event => setIncludeTweaks(event.target.checked)} />
                  <SwitchField label="Custom units" checked={includeClones} onChange={event => setIncludeClones(event.target.checked)} />
                  <SwitchField label="Build menus" checked={includeRosters} onChange={event => setIncludeRosters(event.target.checked)} />
                  <SwitchField label="Header comments" checked={includeHeader} onChange={event => setIncludeHeader(event.target.checked)} />
                </div>
              </div>
            </div>

            <section className="review-settings-card export-delivery-optimizations" aria-labelledby="delivery-optimization-title">
              <header>
                <Type as="h4" variant="subsection-title" id="delivery-optimization-title">Export optimization profile</Type>
                <span>Target {GENERATED_SLOT_TARGET_BYTES.toLocaleString()} / {LOBBY_SLOT_LIMIT_CHARACTERS.toLocaleString()} B</span>
              </header>
              <div className="export-profile-options" role="radiogroup" aria-label="Export optimization profile">
                {EXPORT_OPTIMIZATION_PROFILES.map(profile => {
                  const selected = profile.id === activeOptimizationProfile.id;
                  return (
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`export-profile-option${selected ? ' is-selected' : ''}`}
                      key={profile.id}
                      onClick={() => setExportOptimizationProfile?.(profile.id)}
                    >
                      <span>
                        <strong>{profile.label}</strong>
                        {profile.id === 'balanced' && <em>Default</em>}
                      </span>
                      <small>{profile.useCase}</small>
                    </button>
                  );
                })}
              </div>
              <div className="export-profile-summary" aria-live="polite">
                <div>
                  <strong>{activeOptimizationProfile.label}</strong>
                  <p>{activeOptimizationProfile.benefit}</p>
                </div>
                <dl>
                  <div><dt>Generated compaction</dt><dd>{activeOptimizationProfile.policy.compactGenerated ? 'Guarded' : 'Off'}</dd></div>
                  <div><dt>Safe deduplication</dt><dd>{activeOptimizationProfile.policy.deduplicate ? 'On' : 'Off'}</dd></div>
                  <div><dt>Tooltip languages</dt><dd>{activeOptimizationProfile.policy.exportEnglishOnly ? 'English only' : 'Complete'}</dd></div>
                </dl>
              </div>
            </section>

            <div className="review-settings-drawers">
              <ByteBudgetInspector compiledModules={compiledLobbyModules} />
              <ExportTraceInspector compiledModules={compiledLobbyModules} />

              <details className="legacy-compiler-panel">
                <summary>
                  <span><strong>Legacy combined compiler</strong><small>Single combined output</small></span>
                  <em>{lobbyByteLimit.toLocaleString()} chars max</em>
                </summary>
                <div className="legacy-compiler-panel__body">
                  {(!legacyDefsWithinLimit || !legacyUnitsWithinLimit) && (
                    <div className="lobby-slot-overflow" role="alert">
                      <strong>Combined payload exceeds lobby limit.</strong>
                      <span>Use the numbered slots in Output.</span>
                    </div>
                  )}
                  <Tabs className="export-output-tabs" size="sm" label="Legacy generated output format" items={LEGACY_TABS} value={activeOutputTab} onChange={setActiveOutputTab} />
                  <pre className="export-code-preview">{activeCompiledOutput || activeCompiledOutputFallback}</pre>
                  <div className="legacy-lobby-quick-actions" aria-label="Legacy combined payloads">
                    <Button size="sm" onClick={() => copyLobbyValue('Tweak Defs', tweakDefsB64)} disabled={!tweakDefsB64 || !legacyDefsWithinLimit || !compatibilityReport.canCopyLobbyCommands}>Copy Defs Base64</Button>
                    <Button size="sm" onClick={() => copyLobbyValue('Tweak Units', tweakUnitsB64)} disabled={!tweakUnitsB64 || !legacyUnitsWithinLimit || !compatibilityReport.canCopyLobbyCommands}>Copy Units Base64</Button>
                    <Button size="sm" onClick={copyOutput} disabled={!compatibilityReport.canCopyLobbyCommands}>Copy current output</Button>
                  </div>
                </div>
              </details>
            </div>
          </section>
        )}
      </div>
    </PageShell>
  );
}
