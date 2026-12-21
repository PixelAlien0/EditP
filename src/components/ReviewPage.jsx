import { useMemo, useState } from 'react';
import { Button, EmptyState, PageShell, SwitchField, Tabs, TextAreaField, TextField, Type } from './ui.jsx';
import CompatibilityPreflight from './CompatibilityPreflight.jsx';
import ProjectIntegrityDoctor from './ProjectIntegrityDoctor.jsx';
import ByteBudgetInspector from './ByteBudgetInspector.jsx';
import ValidationCenter from './ValidationCenter.jsx';
import ExportTraceInspector from './ExportTraceInspector.jsx';
import { analyzeTweakPackage } from '../utils/tweakPackage.js';
import { buildCompatibilityPreflight } from '../utils/compatibilityPreflight.js';
import { validateCompiledLobbyModules } from '../utils/compilerValidation.js';
import {
  GENERATED_SLOT_TARGET_BYTES,
  LOBBY_SLOT_LIMIT_CHARACTERS,
} from '../utils/byteBudget.js';
import '../styles/features/review-export.css';
import {
  EXPORT_OPTIMIZATION_PROFILES,
  getExportOptimizationProfile,
} from '../config/exportOptimizationProfiles.js';

const EXPORT_TABS = [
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
  collectionScope, integrityReport, onRepairIntegrity,
  onBack, onExport, onOpenSummary, onEditUnit, onOpenTweakLab, onOpenBuildMenus, onOpenWeaponLab, onToast,
}) {
  const [selectedSlotField, setSelectedSlotField] = useState('');
  const [slotPreviewMode, setSlotPreviewMode] = useState('command');

  const lobbySlots = compiledLobbyModules?.slots || [];
  const unitsMax = compiledLobbyModules?.units?.maximum || 30;
  const defsMax = compiledLobbyModules?.defs?.maximum || 30;
  const totalMaxSlots = unitsMax + defsMax;
  const activeOptimizationProfile = getExportOptimizationProfile(exportOptimizationProfile);
  const legacyDefsWithinLimit = !tweakDefsB64 || tweakDefsB64.length <= LOBBY_SLOT_LIMIT_CHARACTERS;
  const legacyUnitsWithinLimit = !tweakUnitsB64 || tweakUnitsB64.length <= LOBBY_SLOT_LIMIT_CHARACTERS;
  const selectedLobbySlot = lobbySlots.find(slot => slot.fieldName === selectedSlotField) || lobbySlots[0] || null;
  const selectedSlotOutput = selectedLobbySlot
    ? slotPreviewMode === 'lua'
      ? selectedLobbySlot.lua
      : slotPreviewMode === 'base64'
        ? selectedLobbySlot.encoded
        : selectedLobbySlot.command
    : '';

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

  const hasDiagnosticsAlert = (
    compatibilityReport.status !== 'clear'
    || validationIssues.length > 0
    || Boolean(compiledLobbyModules?.overflow)
    || Boolean(integrityReport?.issues?.length)
  );
  const dedupSaved = compiledLobbyModules?.deduplication?.encodedBytesSaved || 0;
  const dedupRemoved = compiledLobbyModules?.deduplication?.removedBlockCount || 0;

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
      onToast(`${label} value copied`);
    } catch {
      onToast(`Could not copy ${label}. Open its Base64 tab and copy it manually.`);
    }
  };
  const copyAllLobbyCommands = async () => {
    if (!lobbyCommands || !compatibilityReport.canCopyLobbyCommands) return;
    try {
      await navigator.clipboard.writeText(lobbyCommands);
      onToast('All BAR lobby commands copied');
    } catch {
      onToast('Could not copy lobby commands. Copy each slot separately.');
    }
  };
  const handleCompatibilityAction = action => {
    if (action.type === 'unit' && action.unitId) onEditUnit?.(action.unitId);
    if (action.type === 'tweak-lab') onOpenTweakLab?.();
    if (action.type === 'build-menu') onOpenBuildMenus?.(action.builderId);
    if (action.type === 'weapon-lab') onOpenWeaponLab?.(action.blueprintId);
    if (action.type === 'review-settings') {
      const settings = document.querySelector('.export-console-config');
      if (settings instanceof HTMLDetailsElement) settings.open = true;
      settings?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <PageShell
      className="review-workspace"
      label="Review and export"
      eyebrow="Output"
      title="Review & Export"
      description={`${projectName || 'Untitled BAR project'} · ${projectChangeCount} changes · ${lobbySlots.length} / ${totalMaxSlots} slots`}
      capabilityId="workspace.review"
      metrics={[
        { label: 'Slots', value: `${lobbySlots.length}/${totalMaxSlots}` },
        { label: 'Issues', value: validationIssues.length },
      ]}
      actions={(
        <>
          <Button onClick={onBack}>Back</Button>
          <Button onClick={onExport}>Download JSON</Button>
          <Button
            variant="primary"
            onClick={copyAllLobbyCommands}
            disabled={!lobbyCommands || !compatibilityReport.canCopyLobbyCommands}
          >
            Copy all !bset commands
          </Button>
        </>
      )}
      bodyClassName="review-workspace__body"
      scrollMode="scroll"
    >
      <div className="review-tweak-first">
        <div className="review-status-bar" aria-label="Export status summary">
          <div className="review-status-bar__left">
            <span className={`review-status ${compatibilityReport.status === 'blocked' ? 'error' : compatibilityReport.status === 'review' ? 'warning' : 'ready'}`}>
              {compatibilityReport.status === 'blocked' ? 'Blocked' : compatibilityReport.status === 'review' ? 'Review' : 'Clear'}
            </span>
            <span className="review-status-bar__stat"><strong>{modifiedUnitIds.length}</strong> units</span>
            <span className="review-status-bar__stat"><strong>{clones.length}</strong> clones</span>
            <span className="review-status-bar__stat"><strong>{buildMenuSteps.length}</strong> rosters</span>
            <span className="review-status-bar__stat"><strong>{disabledUnitIds.length}</strong> disabled</span>
            <span className="review-status-bar__stat"><strong>{totalBytesUsed.toLocaleString()}</strong> chars</span>
            {dedupRemoved > 0 && (
              <span className="review-status-bar__stat">dedup -{dedupSaved.toLocaleString()} B</span>
            )}
          </div>
          <div className="review-status-bar__right">
            {collectionScope && (
              <span className="review-status-bar__scope">{collectionScope.name}: {collectionScope.modifiedCount}/{collectionScope.unitCount}</span>
            )}
            <button type="button" className="text-button" onClick={() => onOpenSummary('tweaks')}>Full summary</button>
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
            {[...(compiledLobbyModules.defs.overflow ? compiledLobbyModules.defs.largestModules : []), ...(compiledLobbyModules.units.overflow ? compiledLobbyModules.units.largestModules : [])]
              .slice(0, 3)
              .map(module => <small key={`${module.id}-${module.label}`}>{module.label} · {module.encodedBytes.toLocaleString()} B</small>)}
          </div>
        )}

        <section className="review-workbench-grid" aria-label="Tweak structure and output">
          <div className="review-structure-rail">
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

            <nav className="lobby-slot-index" aria-label="Generated lobby slots">
              {['units', 'defs'].map(kind => (
                <div className="lobby-slot-index__group" key={kind}>
                  <span>{kind === 'units' ? 'Units · Load 1st' : 'Definitions · Load 2nd'}</span>
                  {lobbySlots.filter(slot => slot.kind === kind).map(slot => (
                    <button
                      type="button"
                      key={slot.fieldName}
                      className={selectedLobbySlot?.fieldName === slot.fieldName ? 'is-active' : ''}
                      aria-pressed={selectedLobbySlot?.fieldName === slot.fieldName}
                      onClick={() => setSelectedSlotField(slot.fieldName)}
                    >
                      <strong>{slot.fieldName}</strong>
                      <small>{slot.encodedBytes.toLocaleString()} B</small>
                    </button>
                  ))}
                  {!lobbySlots.some(slot => slot.kind === kind) && <em>Empty</em>}
                </div>
              ))}
            </nav>

            <section className="review-patch-tree" aria-label="Patched unit structure">
              <div className="review-patch-tree__head">
                <span>Patches ({sortedPatchedUnits.length})</span>
              </div>
              {sortedPatchedUnits.length === 0 ? (
                <em className="review-patch-tree__empty">No unit overrides</em>
              ) : (
                <div className="review-patch-tree__list">
                  {sortedPatchedUnits.slice(0, 24).map(unit => (
                    <details key={unit.id} className="review-patch-node">
                      <summary>
                        <span className="review-patch-node__name">{unit.name}</span>
                        <code>{unit.entries.length}</code>
                      </summary>
                      <div className="review-patch-node__body">
                        {unit.entries.slice(0, 12).map(([key, val]) => (
                          <div key={key} className="review-patch-kv">
                            <span>{key}</span>
                            <code>{formatPatchValue(val)}</code>
                          </div>
                        ))}
                        {unit.entries.length > 12 && (
                          <small className="review-patch-more">+{unit.entries.length - 12} more</small>
                        )}
                        <button type="button" className="text-button" onClick={() => onEditUnit?.(unit.id)}>Edit unit</button>
                      </div>
                    </details>
                  ))}
                  {sortedPatchedUnits.length > 24 && (
                    <button type="button" className="text-button" onClick={() => onOpenSummary('tweaks')}>
                      +{sortedPatchedUnits.length - 24} more units
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>

          <section className="lobby-slot-viewer review-code-stage" aria-live="polite">
            {selectedLobbySlot ? (
              <>
                <div className="lobby-slot-viewer__header">
                  <div>
                    <span>{selectedLobbySlot.source === 'imported' ? 'Imported' : 'Generated'} · {selectedLobbySlot.kind === 'units' ? 'Load 1st' : 'Load 2nd'}</span>
                    <h5>{selectedLobbySlot.fieldName}</h5>
                    <p>{selectedLobbySlot.label}</p>
                  </div>
                  <span className={`slot-compatibility is-${selectedLobbySlot.compatibility}`}>
                    {selectedLobbySlot.compatibility === 'blocked'
                      ? 'Over limit'
                      : selectedLobbySlot.compatibility === 'near-limit'
                        ? 'Near limit'
                        : 'OK'}
                  </span>
                </div>
                <div className="lobby-slot-viewer__toolbar">
                  <div role="group" aria-label="Slot preview format">
                    {[
                      ['command', '!bset'],
                      ['lua', 'Lua'],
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
                    onClick={() => copyLobbyValue(selectedLobbySlot.fieldName, selectedLobbySlot.command)}
                    disabled={!compatibilityReport.canCopyLobbyCommands}
                  >
                    Copy {selectedLobbySlot.fieldName}
                  </Button>
                </div>
                <pre className="lobby-slot-code review-code-stage__pre">{selectedSlotOutput}</pre>
              </>
            ) : (
              <EmptyState
                compact
                title="No output yet"
                description="Edit a unit, add a clone, or enable a module to emit BAR lobby fields."
              />
            )}
          </section>
        </section>

        <div className="review-drawers">
          <details className="review-drawer" open={hasDiagnosticsAlert}>
            <summary>
              <span><strong>Diagnostics &amp; Budget</strong><small>{hasDiagnosticsAlert ? 'Action needed' : 'All checks clear'}</small></span>
              <em>{validationIssues.length} issues</em>
            </summary>
            <div className="review-drawer__body">
              <ProjectIntegrityDoctor
                report={integrityReport}
                onRepair={onRepairIntegrity}
                onAction={handleCompatibilityAction}
              />
              <CompatibilityPreflight report={compatibilityReport} onAction={handleCompatibilityAction} />
              <div className="review-detail-grid">
                <ValidationCenter issues={validationIssues} onEditUnit={onEditUnit} />
                <section className="review-card change-ledger">
                  <div className="review-card-heading">
                    <div><Type variant="eyebrow" className="workflow-eyebrow">Change ledger</Type><Type as="h3" variant="section-title">{projectChangeCount} changes</Type></div>
                    <button type="button" className="text-button" onClick={() => onOpenSummary('tweaks')}>Summary</button>
                  </div>
                  {modifiedUnitIds.length === 0 && clones.length === 0 && disabledUnitIds.length === 0 ? (
                    <EmptyState compact className="review-empty-state" title="No unit changes" description="Return to Edit Units to modify definitions." />
                  ) : (
                    <div className="change-ledger-list">
                      {modifiedUnitIds.slice(0, 8).map(id => (
                        <button type="button" key={id} onClick={() => onEditUnit(id)}>
                          <span>{unitNames[id] || id}</span>
                          <code>{Object.keys(tweaks[id] || {}).length} fields</code>
                          <strong>Edit →</strong>
                        </button>
                      ))}
                      {modifiedUnitIds.length > 8 && <div className="ledger-more">+{modifiedUnitIds.length - 8} more</div>}
                    </div>
                  )}
                </section>
              </div>
              <ByteBudgetInspector compiledModules={compiledLobbyModules} />
              <ExportTraceInspector compiledModules={compiledLobbyModules} />
            </div>
          </details>

          <details className="export-console-config review-drawer">
            <summary>
              <span><strong>Export settings</strong><small>Identity, systems, and optimization profile</small></span>
              <em>{activeOptimizationProfile.label}</em>
            </summary>
            <div className="review-drawer__body">
              <div className="export-metadata-grid">
                <TextField label="Mod name" value={projectName} onChange={event => setProjectName(event.target.value)} />
                <TextField label="Author" value={projectAuthor} onChange={event => setProjectAuthor(event.target.value)} />
                <TextAreaField className="full" label="Description" value={projectDesc} onChange={event => setProjectDesc(event.target.value)} />
              </div>
              <div className="export-console-flags">
                <SwitchField label="Parameter tweaks" checked={includeTweaks} onChange={event => setIncludeTweaks(event.target.checked)} />
                <SwitchField label="Custom units" checked={includeClones} onChange={event => setIncludeClones(event.target.checked)} />
                <SwitchField label="Build menus" checked={includeRosters} onChange={event => setIncludeRosters(event.target.checked)} />
                <SwitchField label="Header comments" checked={includeHeader} onChange={event => setIncludeHeader(event.target.checked)} />
              </div>
              <section className="export-delivery-optimizations" aria-labelledby="delivery-optimization-title">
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
            </div>
          </details>

          <details className="legacy-compiler-panel">
            <summary>
              <span><strong>Legacy combined compiler</strong><small>Single combined output</small></span>
              <em>{lobbyByteLimit.toLocaleString()} chars max</em>
            </summary>
            <div className="legacy-compiler-panel__body">
              {(!legacyDefsWithinLimit || !legacyUnitsWithinLimit) && (
                <div className="lobby-slot-overflow" role="alert">
                  <strong>Combined payload exceeds lobby limit.</strong>
                  <span>Use the numbered slots above.</span>
                </div>
              )}
              <Tabs className="export-output-tabs" size="sm" label="Legacy generated output format" items={EXPORT_TABS} value={activeOutputTab} onChange={setActiveOutputTab} />
              <pre className="export-code-preview">{activeCompiledOutput || activeCompiledOutputFallback}</pre>
              <div className="legacy-lobby-quick-actions" aria-label="Legacy combined payloads">
                <Button size="sm" onClick={() => copyLobbyValue('Tweak Defs', tweakDefsB64)} disabled={!tweakDefsB64 || !legacyDefsWithinLimit || !compatibilityReport.canCopyLobbyCommands}>Copy Defs Base64</Button>
                <Button size="sm" onClick={() => copyLobbyValue('Tweak Units', tweakUnitsB64)} disabled={!tweakUnitsB64 || !legacyUnitsWithinLimit || !compatibilityReport.canCopyLobbyCommands}>Copy Units Base64</Button>
                <Button size="sm" onClick={copyOutput} disabled={!compatibilityReport.canCopyLobbyCommands}>Copy current output</Button>
              </div>
            </div>
          </details>
        </div>
      </div>
    </PageShell>
  );
}
