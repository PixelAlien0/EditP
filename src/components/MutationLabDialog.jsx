import { useId, useMemo, useState } from 'react';
import {
  CHAOS_DOMAIN_DEFINITIONS,
  CHAOS_FACTION_FILTERS,
  CHAOS_MOD_PRESETS,
  CHAOS_SPAWN_COUNTS,
  CHAOS_SPAWN_DOMAINS,
  CHAOS_SPAWN_TARGETS,
  CHAOS_VOLATILITY_PRESETS,
} from '../utils/chaosRandomizer.js';
import { buildInspectorReport, formatChaosPatchNotes } from '../utils/chaosInspector.js';
import { Badge, Button, Dialog, EmptyState, IconButton, Switch, TextField } from './ui.jsx';
import '../styles/features/mutation-lab.css';

function formatDeltaBadge(deltaPct) {
  if (typeof deltaPct !== 'number' || !Number.isFinite(deltaPct) || deltaPct === 0) return null;
  return `${deltaPct > 0 ? '+' : ''}${deltaPct}%`;
}

function strongestDelta(unit) {
  const maxD = unit.maxDeltaPct;
  const minD = unit.minDeltaPct;
  if (typeof maxD !== 'number' && typeof minD !== 'number') return null;
  if (typeof maxD !== 'number') return minD;
  if (typeof minD !== 'number') return maxD;
  return Math.abs(maxD) >= Math.abs(minD) ? maxD : minD;
}

export default function MutationLabDialog({
  open = true,
  config,
  preview,
  luaPreview,
  luaSlotCount = 1,
  spawnPreview = { clones: [], previewUnits: [], estimatedBase64Chars: 0 },
  allUnitsList = [],
  defaultsDb = {},
  tweaks = {},
  activeFactoryRosters = {},
  hasActiveChaosModule = false,
  selectedUnitName = '',
  collectionUnitCount = 0,
  filteredUnitCount = 0,
  onUpdateConfig,
  onRerollSeed,
  onApply,
  onRemoveChaosModule,
  onCopySeed,
  onClose,
}) {
  const titleId = useId();
  const descriptionId = useId();
  const [luaCopied, setLuaCopied] = useState(false);
  const [notesCopied, setNotesCopied] = useState(false);
  const [luaTab, setLuaTab] = useState('changes');
  const [changeSearch, setChangeSearch] = useState('');
  const [changeFilter, setChangeFilter] = useState('all');
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [visibleLimit, setVisibleLimit] = useState(60);
  const mode = config.outputMode || 'tweaks';
  const isLuaMode = mode === 'lua-loop';
  const isSpawnMode = mode === 'spawn-units';
  const showSpawnControls = isSpawnMode || (isLuaMode && Boolean(config.luaSpawnUnits));
  const maxSpawnCount = isLuaMode ? 100 : 50;
  const enabledDomainCount = Object.entries(config.domains || {})
    .filter(([key, enabled]) => enabled && (isLuaMode || key !== 'weaponSwap'))
    .length;
  const canApply = isSpawnMode
    ? spawnPreview.previewUnits.length > 0
    : isLuaMode
      ? enabledDomainCount > 0 || Boolean(config.luaSpawnUnits)
      : enabledDomainCount > 0 && preview.affectedFieldCount > 0;
  const activeFactionLabel = CHAOS_FACTION_FILTERS.find(f => f.id === (config.factionFilter || 'all'))?.label || 'All units';
  const activeSpawnTargetLabel = CHAOS_SPAWN_TARGETS.find(t => t.id === (config.spawnTarget || 'scav'))?.label || 'Scav waves';
  const activeSpawnDomainLabel = CHAOS_SPAWN_DOMAINS.find(d => d.id === (config.spawnDomain || 'auto'))?.label || 'Land + Air';
  const showingInspector = !isLuaMode || luaTab === 'changes';

  const inspectorReport = useMemo(() => {
    if (!open || !showingInspector) {
      return { mutatedUnits: [], spawnedUnits: [], summary: { mutatedUnitCount: 0, totalFieldChanges: 0, weaponSwapCount: 0, spawnedUnitCount: 0, buffedCount: 0, nerfedCount: 0 }, isSimulated: isLuaMode };
    }
    return buildInspectorReport({
      mode,
      config,
      preview,
      spawnPreview,
      luaPreview,
      allUnitsList,
      defaultsDb,
      tweaks,
      activeFactoryRosters,
    });
  }, [activeFactoryRosters, allUnitsList, config, defaultsDb, isLuaMode, luaPreview, mode, open, preview, showingInspector, spawnPreview, tweaks]);

  const query = changeSearch.trim().toLowerCase();
  const filteredSpawned = useMemo(() => {
    if (changeFilter === 'buffs' || changeFilter === 'nerfs' || changeFilter === 'utility') return [];
    return inspectorReport.spawnedUnits.filter(u => {
      if (changeFilter === 'swaps' && !u.weapons.some(w => w.swappedFromUnit)) return false;
      if (!query) return true;
      const hay = `${u.name} ${u.newId} ${u.baseId} ${u.baseName} ${u.archetype} ${u.domain} ${u.weapons.map(w => `${w.name} ${w.swappedFromKey || ''} ${w.swappedFromUnit || ''}`).join(' ')}`.toLowerCase();
      return hay.includes(query);
    });
  }, [changeFilter, inspectorReport.spawnedUnits, query]);

  const filteredMutated = useMemo(() => {
    if (changeFilter === 'spawned') return [];
    return inspectorReport.mutatedUnits.filter(u => {
      if (changeFilter === 'swaps' && u.weaponSwaps.length === 0) return false;
      if (changeFilter === 'buffs' && !u.hasBuff) return false;
      if (changeFilter === 'nerfs' && !u.hasNerf) return false;
      if (changeFilter === 'utility' && !u.hasShieldOrEco) return false;
      if (!query) return true;
      const hay = `${u.unitName} ${u.unitId} ${u.changes.map(c => c.label).join(' ')} ${u.weaponSwaps.map(s => `${s.slotKey} ${s.toName} ${s.fromUnitName}`).join(' ')}`.toLowerCase();
      return hay.includes(query);
    });
  }, [changeFilter, inspectorReport.mutatedUnits, query]);

  const totalInspectorItems = filteredSpawned.length + filteredMutated.length;
  const shownSpawned = filteredSpawned.slice(0, visibleLimit);
  const shownMutated = filteredMutated.slice(0, Math.max(0, visibleLimit - shownSpawned.length));
  const remainingCount = Math.max(0, totalInspectorItems - (shownSpawned.length + shownMutated.length));
  const totalChangesHeaderCount = inspectorReport.summary.spawnedUnitCount + inspectorReport.summary.mutatedUnitCount;

  const hasUtilityChanges = inspectorReport.mutatedUnits.some(u => u.hasShieldOrEco);
  const hasSwaps = inspectorReport.summary.weaponSwapCount > 0;
  const filterOptions = [
    ['all', 'All'],
    ...(inspectorReport.summary.spawnedUnitCount > 0 ? [['spawned', `Spawned (${inspectorReport.summary.spawnedUnitCount})`]] : []),
    ...(hasSwaps ? [['swaps', 'Swaps']] : []),
    ...(inspectorReport.summary.mutatedUnitCount > 0 ? [['buffs', 'Buffs'], ['nerfs', 'Nerfs']] : []),
    ...(hasUtilityChanges ? [['utility', 'Shields/Eco']] : []),
  ];

  const toggleExpanded = id => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const resetInspectorPaging = nextFilter => {
    if (nextFilter !== undefined) setChangeFilter(nextFilter);
    setVisibleLimit(60);
  };

  const handleCopyLua = async () => {
    if (!luaPreview) return;
    try {
      await navigator.clipboard.writeText(luaPreview);
      setLuaCopied(true);
      window.setTimeout(() => setLuaCopied(false), 1400);
    } catch {
      setLuaCopied(false);
    }
  };

  const handleCopyNotes = async () => {
    try {
      const text = formatChaosPatchNotes(inspectorReport, config, mode);
      await navigator.clipboard.writeText(text);
      setNotesCopied(true);
      window.setTimeout(() => setNotesCopied(false), 1400);
    } catch {
      setNotesCopied(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      className="mutation-lab"
      overlayClassName="mutation-lab-overlay"
      labelledBy={titleId}
      describedBy={descriptionId}
    >
      <header className="mutation-lab__header">
        <div className="mutation-lab__title-block">
          <span className="mutation-lab__eyebrow">Seeded chaos randomizer</span>
          <h2 id={titleId}>Mutation Lab</h2>
          <p id={descriptionId}>
            Deterministic variations from a shareable seed — tweak stats, run one Lua loop, or spawn random custom units.
          </p>
        </div>
        <div className="mutation-lab__header-actions">
          <div className="mutation-lab__mode-switch" role="group" aria-label="Output mode">
            {[
              ['tweaks', 'Editable tweaks'],
              ['lua-loop', 'Whole-game Lua'],
              ['spawn-units', 'Spawn units'],
            ].map(([id, label]) => (
              <button
                type="button"
                key={id}
                className={mode === id ? 'is-active' : ''}
                aria-pressed={mode === id}
                onClick={() => {
                  onUpdateConfig({ outputMode: id });
                  resetInspectorPaging('all');
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <IconButton variant="quiet" size="sm" label="Close Mutation Lab" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <path d="m4 4 8 8M12 4l-8 8" />
            </svg>
          </IconButton>
        </div>
      </header>

      <div className="mutation-lab__presets" role="group" aria-label="Chaos presets">
        <span className="mutation-lab__label">Presets</span>
        <div className="mutation-lab__preset-list">
          {CHAOS_MOD_PRESETS.map(preset => (
            <button
              type="button"
              key={preset.id}
              className="mutation-lab__preset"
              onClick={() => onUpdateConfig({
                intensity: preset.config.intensity,
                protectEdited: preset.config.protectEdited,
                autoBalanceCost: preset.config.autoBalanceCost,
                domains: { ...preset.config.domains },
              })}
            >
              <strong>{preset.label}</strong>
              <small>{preset.note}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="mutation-lab__body">
        <div className="mutation-lab__controls">
          <div className="mutation-lab__section">
            <span className="mutation-lab__label">Shareable seed</span>
            <div className="mutation-lab__seed-row">
              <TextField
                aria-label="Chaos seed"
                value={config.seed}
                onChange={event => onUpdateConfig({ seed: event.target.value })}
                placeholder="e.g. scav-titan-420"
              />
              <Button size="sm" onClick={onRerollSeed}>Reroll</Button>
              <Button size="sm" onClick={() => onCopySeed?.(config.seed)}>Copy</Button>
            </div>
          </div>

          {isLuaMode && (
            <div className="mutation-lab__section">
              <span className="mutation-lab__label">Combined spawning</span>
              <label className="mutation-lab__toggle-row">
                <Switch
                  label="Also spawn random custom units in Lua loop"
                  checked={Boolean(config.luaSpawnUnits)}
                  onChange={event => onUpdateConfig({ luaSpawnUnits: event.target.checked })}
                />
                <span><strong>Also spawn random custom units</strong><small>Deep-clone &amp; mutate new units inside this 1-slot Lua loop</small></span>
              </label>
            </div>
          )}

          {showSpawnControls && (
            <>
              <div className="mutation-lab__section">
                <span className="mutation-lab__label">Spawn count (1–{maxSpawnCount})</span>
                <div className="mutation-lab__count-row">
                  <div className="mutation-lab__segmented mutation-lab__segmented--five" role="group" aria-label="Spawn count presets">
                    {CHAOS_SPAWN_COUNTS.map(count => (
                      <button
                        type="button"
                        key={count}
                        className={(config.spawnCount || 3) === count ? 'is-active' : ''}
                        aria-pressed={(config.spawnCount || 3) === count}
                        onClick={() => onUpdateConfig({ spawnCount: count })}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                  <TextField
                    type="number"
                    min={1}
                    max={maxSpawnCount}
                    aria-label="Custom spawn count"
                    value={config.spawnCount ?? 3}
                    onChange={event => {
                      const raw = Number(event.target.value);
                      if (Number.isFinite(raw)) {
                        onUpdateConfig({ spawnCount: Math.min(maxSpawnCount, Math.max(1, Math.round(raw))) });
                      }
                    }}
                  />
                </div>
              </div>

              <div className="mutation-lab__section">
                <span className="mutation-lab__label">Spawn placement</span>
                <div className="mutation-lab__pills" role="group" aria-label="Spawn placement">
                  {CHAOS_SPAWN_TARGETS.map(target => (
                    <button
                      type="button"
                      key={target.id}
                      className={`mutation-lab__pill${(config.spawnTarget || 'scav') === target.id ? ' is-active' : ''}`}
                      aria-pressed={(config.spawnTarget || 'scav') === target.id}
                      onClick={() => onUpdateConfig({ spawnTarget: target.id })}
                    >
                      {target.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mutation-lab__section">
                <span className="mutation-lab__label">Unit domain</span>
                <div className="mutation-lab__pills" role="group" aria-label="Unit domain">
                  {CHAOS_SPAWN_DOMAINS.map(domain => (
                    <button
                      type="button"
                      key={domain.id}
                      title={domain.note}
                      className={`mutation-lab__pill${(config.spawnDomain || 'auto') === domain.id ? ' is-active' : ''}`}
                      aria-pressed={(config.spawnDomain || 'auto') === domain.id}
                      onClick={() => onUpdateConfig({ spawnDomain: domain.id })}
                    >
                      {domain.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {mode === 'tweaks' && (
            <div className="mutation-lab__section">
              <span className="mutation-lab__label">Target scope</span>
              <div className="mutation-lab__segmented mutation-lab__segmented--three" role="group" aria-label="Target scope">
                <button
                  type="button"
                  className={config.scope === 'selected' ? 'is-active' : ''}
                  aria-pressed={config.scope === 'selected'}
                  onClick={() => onUpdateConfig({ scope: 'selected' })}
                >
                  Selected{selectedUnitName ? ` · ${selectedUnitName}` : ''}
                </button>
                <button
                  type="button"
                  className={config.scope === 'collection' ? 'is-active' : ''}
                  aria-pressed={config.scope === 'collection'}
                  onClick={() => onUpdateConfig({ scope: 'collection' })}
                >
                  Collection ({collectionUnitCount})
                </button>
                <button
                  type="button"
                  className={config.scope === 'filtered' ? 'is-active' : ''}
                  aria-pressed={config.scope === 'filtered'}
                  onClick={() => onUpdateConfig({ scope: 'filtered' })}
                >
                  Filtered ({filteredUnitCount})
                </button>
              </div>
            </div>
          )}

          <div className="mutation-lab__section">
            <span className="mutation-lab__label">{isSpawnMode ? 'Donor faction' : 'Faction filter'}</span>
            <div className="mutation-lab__pills" role="group" aria-label="Faction filter">
              {CHAOS_FACTION_FILTERS.map(faction => (
                <button
                  type="button"
                  key={faction.id}
                  className={`mutation-lab__pill${(config.factionFilter || 'all') === faction.id ? ' is-active' : ''}`}
                  aria-pressed={(config.factionFilter || 'all') === faction.id}
                  onClick={() => onUpdateConfig({ factionFilter: faction.id })}
                >
                  {faction.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mutation-lab__section">
            <span className="mutation-lab__label">Volatility</span>
            <div className="mutation-lab__volatility" role="group" aria-label="Volatility range">
              {Object.values(CHAOS_VOLATILITY_PRESETS).map(preset => (
                <button
                  type="button"
                  key={preset.id}
                  className={config.intensity === preset.id ? 'is-active' : ''}
                  aria-pressed={config.intensity === preset.id}
                  onClick={() => onUpdateConfig({ intensity: preset.id })}
                >
                  <strong>{preset.label}</strong>
                  <small>{preset.note}</small>
                </button>
              ))}
            </div>
          </div>

          <div className="mutation-lab__section">
            <span className="mutation-lab__label">Safety &amp; balance</span>
            <div className="mutation-lab__toggles">
              {showSpawnControls ? (
                <>
                  <label className="mutation-lab__toggle-row">
                    <Switch
                      label="Swap all combat weapons"
                      checked={config.spawnWeaponSwap !== false}
                      onChange={event => onUpdateConfig({ spawnWeaponSwap: event.target.checked })}
                    />
                    <span><strong>Swap all weapons</strong><small>Replace every combat slot</small></span>
                  </label>
                  <label className="mutation-lab__toggle-row">
                    <Switch
                      label="Multi-weapon donors only"
                      checked={Boolean(config.spawnMultiWeaponOnly)}
                      onChange={event => onUpdateConfig({ spawnMultiWeaponOnly: event.target.checked })}
                    />
                    <span><strong>Multi-weapon only</strong><small>Pick 2+ gun hulls first</small></span>
                  </label>
                  <label className="mutation-lab__toggle-row">
                    <Switch
                      label="Include turret weapons"
                      checked={config.includeTurretWeapons !== false}
                      onChange={event => onUpdateConfig({ includeTurretWeapons: event.target.checked })}
                    />
                    <span><strong>Include turret weapons</strong><small>Borrow guns from static defenses</small></span>
                  </label>
                  <label className={`mutation-lab__toggle-row${(config.spawnTarget || 'scav') === 'scav' ? ' is-disabled' : ''}`}>
                    <Switch
                      label="Include turret hulls"
                      checked={Boolean(config.includeTurretHulls) && (config.spawnTarget || 'scav') !== 'scav'}
                      disabled={(config.spawnTarget || 'scav') === 'scav'}
                      onChange={event => onUpdateConfig({ includeTurretHulls: event.target.checked })}
                    />
                    <span><strong>Include turret hulls</strong><small>{(config.spawnTarget || 'scav') === 'scav' ? 'Disabled for mobile Scav waves' : 'Allow static defense clones'}</small></span>
                  </label>
                </>
              ) : (
                <label className="mutation-lab__toggle-row">
                  <Switch
                    label="Protect already-edited units"
                    checked={config.protectEdited}
                    onChange={event => onUpdateConfig({ protectEdited: event.target.checked })}
                  />
                  <span><strong>Protect edited units</strong><small>Skip units you customized</small></span>
                </label>
              )}
              <label className="mutation-lab__toggle-row">
                <Switch
                  label="Auto-balance cost"
                  checked={config.autoBalanceCost}
                  onChange={event => onUpdateConfig({ autoBalanceCost: event.target.checked })}
                />
                <span><strong>Auto-balance cost</strong><small>Scale cost by HP × DPS</small></span>
              </label>
              {isLuaMode && config.luaSpawnUnits && (
                <label className="mutation-lab__toggle-row">
                  <Switch
                    label="Protect already-edited units"
                    checked={config.protectEdited}
                    onChange={event => onUpdateConfig({ protectEdited: event.target.checked })}
                  />
                  <span><strong>Protect edited units</strong><small>Skip units you customized</small></span>
                </label>
              )}
            </div>
            {mode === 'tweaks' && (
              <div className="mutation-lab__segmented" role="group" aria-label="Mutation baseline">
                <button
                  type="button"
                  className={config.baseline === 'defaults' ? 'is-active' : ''}
                  aria-pressed={config.baseline === 'defaults'}
                  onClick={() => onUpdateConfig({ baseline: 'defaults' })}
                >
                  From BAR defaults
                </button>
                <button
                  type="button"
                  className={config.baseline === 'current' ? 'is-active' : ''}
                  aria-pressed={config.baseline === 'current'}
                  onClick={() => onUpdateConfig({ baseline: 'current' })}
                >
                  Stack on tweaks
                </button>
              </div>
            )}
          </div>

          <div className="mutation-lab__section">
            <span className="mutation-lab__label">Chaos modules</span>
            <div className="mutation-lab__domains">
              {CHAOS_DOMAIN_DEFINITIONS
                .filter(domain => !(isSpawnMode && (domain.luaOnly || domain.id === 'economy' || domain.id === 'shields' || domain.id === 'buildEco')))
                .map(domain => {
                  const disabled = Boolean(domain.luaOnly && !isLuaMode);
                  const checked = Boolean(config.domains?.[domain.id]);
                  return (
                    <div
                      key={domain.id}
                      className={`mutation-lab__domain${checked && !disabled ? ' is-active' : ''}${disabled ? ' is-disabled' : ''}${domain.luaOnly ? ' is-full-span' : ''}`}
                    >
                      <Switch
                        label={`Toggle ${domain.label}`}
                        checked={checked && !disabled}
                        disabled={disabled}
                        onChange={event => onUpdateConfig({ domains: { [domain.id]: event.target.checked } })}
                      />
                      <span className="mutation-lab__domain-copy">
                        <strong>
                          {domain.label}
                          {domain.luaOnly && <Badge tone="neutral" size="sm">Lua loop</Badge>}
                        </strong>
                        <small>{domain.note}</small>
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        <aside className="mutation-lab__preview" aria-live="polite">
          {isSpawnMode ? (
            <div className="mutation-lab__metrics">
              <div><span>New units</span><strong>{spawnPreview.previewUnits.length}</strong></div>
              <div><span>Placement</span><strong>{activeSpawnTargetLabel}</strong></div>
              <div><span>Swaps</span><strong>{inspectorReport.summary.weaponSwapCount}</strong></div>
              <div><span>Est. Base64</span><strong>{spawnPreview.estimatedBase64Chars.toLocaleString()} B</strong></div>
            </div>
          ) : isLuaMode ? (
            <>
              <div className="mutation-lab__metrics">
                <div><span>Scope</span><strong>{activeFactionLabel}</strong></div>
                <div><span>{config.luaSpawnUnits ? 'New units' : 'Seed'}</span><strong title={config.seed || 'default'}>{config.luaSpawnUnits ? `+${config.spawnCount || 3}` : (config.seed || 'default')}</strong></div>
                <div><span>Lua size</span><strong>{luaPreview.length.toLocaleString()} B</strong></div>
                <div><span>Slots</span><strong>{luaSlotCount} {luaSlotCount === 1 ? 'field' : 'fields'}</strong></div>
              </div>
              {(config.factionFilter || 'all') === 'scav' && (
                <div className="mutation-lab__warnings">
                  <small>BAR generates scav_* clones after tweakdefs: Scavengers mode keeps player units vanilla and spawns custom Scav squads; choose All units to also randomize base units BAR clones into Scav waves.</small>
                </div>
              )}
              {config.luaSpawnUnits && (
                <div className="mutation-lab__lua-spawn-summary">
                  <strong>
                    Spawns {config.spawnCount || 3} unique custom {(config.spawnCount || 3) === 1 ? 'unit' : 'units'} across 8 archetypes
                  </strong>
                  <small>
                    Placement: {activeSpawnTargetLabel} · Domain: {activeSpawnDomainLabel} · Shuffled without replacement
                    {(config.factionFilter || 'all') === 'scav' ? ' · Auto-falls back to regular combat hulls if BAR Scav pool is small' : ''}
                  </small>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="mutation-lab__metrics">
                <div><span>Units</span><strong>{preview.affectedUnitCount.toLocaleString()}</strong></div>
                <div><span>Fields</span><strong>{preview.affectedFieldCount.toLocaleString()}</strong></div>
                <div className={preview.exceedsSingleSlot ? 'is-danger' : ''}>
                  <span>Est. Base64</span>
                  <strong>{preview.estimatedBase64Chars.toLocaleString()} B</strong>
                </div>
                <div><span>Protected</span><strong>{preview.skippedEditedCount.toLocaleString()}</strong></div>
              </div>
              {preview.warnings.length > 0 && (
                <div className="mutation-lab__warnings">
                  {preview.warnings.map(warning => <small key={warning}>{warning}</small>)}
                </div>
              )}
            </>
          )}

          <div className="mutation-lab__preview-bar">
            {isLuaMode ? (
              <div className="mutation-lab__segmented mutation-lab__inspector-tabs" role="group" aria-label="Lua preview view">
                <button
                  type="button"
                  className={luaTab === 'changes' ? 'is-active' : ''}
                  aria-pressed={luaTab === 'changes'}
                  onClick={() => setLuaTab('changes')}
                >
                  Changes ({totalChangesHeaderCount})
                </button>
                <button
                  type="button"
                  className={luaTab === 'code' ? 'is-active' : ''}
                  aria-pressed={luaTab === 'code'}
                  onClick={() => setLuaTab('code')}
                >
                  Lua code
                </button>
              </div>
            ) : (
              <span className="mutation-lab__label">Changes ({totalChangesHeaderCount})</span>
            )}
            <div className="mutation-lab__preview-actions">
              {isLuaMode && hasActiveChaosModule && (
                <Button size="sm" variant="secondary" onClick={onRemoveChaosModule}>
                  Remove active
                </Button>
              )}
              {isLuaMode && luaTab === 'code' ? (
                <Button size="sm" variant="secondary" onClick={handleCopyLua}>
                  {luaCopied ? 'Copied' : 'Copy Lua'}
                </Button>
              ) : (
                <Button size="sm" variant="secondary" disabled={totalChangesHeaderCount === 0} onClick={handleCopyNotes}>
                  {notesCopied ? 'Copied' : 'Copy notes'}
                </Button>
              )}
            </div>
          </div>

          {!showingInspector ? (
            <pre className="mutation-lab__code">{luaPreview}</pre>
          ) : (
            <>
              <div className="mutation-lab__inspector-bar">
                <TextField
                  aria-label="Filter changed units"
                  value={changeSearch}
                  onChange={event => {
                    setChangeSearch(event.target.value);
                    resetInspectorPaging();
                  }}
                  placeholder="Filter units, weapons…"
                />
                {filterOptions.length > 1 && (
                  <div className="mutation-lab__inspector-filters" role="group" aria-label="Filter changes">
                    {filterOptions.map(([id, label]) => (
                      <button
                        type="button"
                        key={id}
                        className={`mutation-lab__pill${changeFilter === id ? ' is-active' : ''}`}
                        aria-pressed={changeFilter === id}
                        onClick={() => resetInspectorPaging(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {isLuaMode && (
                <small className="mutation-lab__inspector-note">
                  Simulated preview · per-unit stats match BAR ~99%; shuffles match EditP&apos;s BAR catalog.
                </small>
              )}

              <div className="mutation-lab__inspector-list">
                {totalInspectorItems === 0 ? (
                  <EmptyState
                    compact
                    title="No matching changes"
                    description={enabledDomainCount === 0 && !config.luaSpawnUnits && !isSpawnMode
                      ? 'Enable at least one chaos module.'
                      : 'Adjust your search, filter, or faction scope.'}
                  />
                ) : (
                  <>
                    {shownSpawned.map(unit => {
                      const isExpanded = expandedIds.has(unit.newId);
                      const swapCount = unit.weapons.filter(w => w.swappedFromUnit).length;
                      return (
                        <article className="mutation-lab__unit-card is-spawn" key={unit.newId}>
                          <button
                            type="button"
                            className="mutation-lab__unit-toggle"
                            aria-expanded={isExpanded}
                            onClick={() => toggleExpanded(unit.newId)}
                          >
                            <span className="mutation-lab__unit-head">
                              <strong>{unit.name}</strong>
                              <small><code>{unit.newId}</code> · {unit.baseName}</small>
                            </span>
                            <span className="mutation-lab__unit-tags">
                              <Badge tone="accent" size="sm">{unit.archetype}</Badge>
                              <span className="mutation-lab__delta">{unit.domain}</span>
                              {swapCount > 0 && <span className="mutation-lab__delta is-up">{swapCount} swap{swapCount === 1 ? '' : 's'}</span>}
                              <span className="mutation-lab__caret" aria-hidden="true">{isExpanded ? '−' : '+'}</span>
                            </span>
                          </button>
                          <div className="mutation-lab__spawn-stats">
                            <span>HP {unit.healthBefore.toLocaleString()} → <b>{unit.healthAfter.toLocaleString()}</b></span>
                            {unit.speedAfter !== null && <span>SPD <b>{unit.speedAfter}</b></span>}
                            {unit.metalAfter !== null && <span>M <b>{unit.metalAfter.toLocaleString()}</b></span>}
                            {unit.inScavWaves && <span>Scav <b>{unit.angerBand}</b></span>}
                            {unit.builderIds.length > 0 && <span><b>{unit.builderIds.length}</b> {unit.builderIds.length === 1 ? 'factory' : 'factories'}</span>}
                          </div>
                          {isExpanded && (
                            <div className="mutation-lab__unit-details">
                              {unit.weapons.length === 0 ? (
                                <small className="mutation-lab__inspector-note">No mounted combat weapons recorded.</small>
                              ) : unit.weapons.map(w => (
                                <div className="mutation-lab__detail-row" key={`${unit.newId}-w-${w.slot}`}>
                                  <span>
                                    S{w.slot} <b>{w.name}</b>
                                    {w.swappedFromUnit ? ` (from ${w.swappedFromUnit})` : ''}
                                  </span>
                                  <code>
                                    {w.damageAfter !== null ? `DMG ${w.damageAfter}` : ''}
                                    {w.rangeAfter !== null ? ` · RNG ${w.rangeAfter}` : ''}
                                    {w.reloadAfter !== null ? ` · REL ${w.reloadAfter}` : ''}
                                    {(w.burst > 1 || w.projectiles > 1) ? ` · ${w.burst}×${w.projectiles}` : ''}
                                  </code>
                                </div>
                              ))}
                              <small className="mutation-lab__inspector-note">
                                Rarity: {unit.rarity} · AI: {unit.behavior}
                                {unit.builderIds.length > 0 ? ` · Builders: ${unit.builderIds.join(', ')}` : ''}
                              </small>
                            </div>
                          )}
                        </article>
                      );
                    })}

                    {shownMutated.map(unit => {
                      const isExpanded = expandedIds.has(unit.unitId);
                      const topDelta = strongestDelta(unit);
                      const topLabel = formatDeltaBadge(topDelta);
                      return (
                        <article className="mutation-lab__unit-card" key={unit.unitId}>
                          <button
                            type="button"
                            className="mutation-lab__unit-toggle"
                            aria-expanded={isExpanded}
                            onClick={() => toggleExpanded(unit.unitId)}
                          >
                            <span className="mutation-lab__unit-head">
                              <strong>{unit.unitName}</strong>
                              <small><code>{unit.unitId}</code> · {unit.changes.length} field{unit.changes.length === 1 ? '' : 's'}</small>
                            </span>
                            <span className="mutation-lab__unit-tags">
                              {unit.weaponSwaps.length > 0 && (
                                <Badge tone="accent" size="sm">{unit.weaponSwaps.length} swap{unit.weaponSwaps.length === 1 ? '' : 's'}</Badge>
                              )}
                              {topLabel && (
                                <span className={`mutation-lab__delta${topDelta > 0 ? ' is-up' : ' is-down'}`}>{topLabel}</span>
                              )}
                              <span className="mutation-lab__caret" aria-hidden="true">{isExpanded ? '−' : '+'}</span>
                            </span>
                          </button>
                          {isExpanded && (
                            <div className="mutation-lab__unit-details">
                              {unit.weaponSwaps.map(sw => (
                                <div className="mutation-lab__detail-row is-swap" key={`${unit.unitId}-sw-${sw.slotKey}`}>
                                  <span>Swap <b>{sw.slotKey}</b></span>
                                  <code>→ {sw.toName} ({sw.fromUnitName})</code>
                                </div>
                              ))}
                              {unit.changes.map(c => {
                                const badge = formatDeltaBadge(c.deltaPct);
                                return (
                                  <div className="mutation-lab__detail-row" key={`${unit.unitId}-${c.key}`}>
                                    <span>{c.label}</span>
                                    <code>
                                      {c.before} → <b>{c.after}</b>
                                      {badge && (
                                        <span className={`mutation-lab__delta${c.deltaPct > 0 ? ' is-up' : ' is-down'}`}>{badge}</span>
                                      )}
                                    </code>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </article>
                      );
                    })}

                    {remainingCount > 0 && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setVisibleLimit(current => current + 60)}
                      >
                        Show more ({remainingCount.toLocaleString()} remaining)
                      </Button>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      <footer className="mutation-lab__footer">
        <span className="mutation-lab__footer-note">
          {isSpawnMode
            ? `Creates ${spawnPreview.previewUnits.length} editable clone ${spawnPreview.previewUnits.length === 1 ? 'unit' : 'units'} · ${activeSpawnTargetLabel} (1 undo reverts).`
            : isLuaMode
              ? `Deterministic Lua 5.1 loop · ${activeFactionLabel} · runs after editor tweaks (1 undo reverts).`
              : `${preview.affectedFieldCount.toLocaleString()} edits ready across ${preview.affectedUnitCount.toLocaleString()} ${preview.affectedUnitCount === 1 ? 'unit' : 'units'} (1 undo reverts).`}
        </span>
        <div className="mutation-lab__footer-actions">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!canApply} onClick={onApply}>
            {isSpawnMode
              ? `Spawn ${spawnPreview.previewUnits.length} custom ${spawnPreview.previewUnits.length === 1 ? 'unit' : 'units'}`
              : isLuaMode
                ? (hasActiveChaosModule ? 'Update Chaos module' : 'Install Chaos module')
                : 'Apply mutations'}
          </Button>
        </div>
      </footer>
    </Dialog>
  );
}
