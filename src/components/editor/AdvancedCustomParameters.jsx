import { useMemo, useState } from 'react';
import { Button, ParameterStatus } from '../ui.jsx';
import { ParameterMatrix } from './ParameterCanvas.jsx';
import CustomParameterControl from './CustomParameterControl.jsx';
import CustomParameterContractBundles from './CustomParameterContractBundles.jsx';
import DiscoveredKeyReviewWorkbench from './DiscoveredKeyReviewWorkbench.jsx';
import {
  CUSTOM_PARAMETER_BUNDLES,
  getCustomParameterBundleState,
} from '../../config/customParameterBundles.js';
import {
  CUSTOM_PARAMETER_BY_KEY,
  CUSTOM_PARAMETER_CATALOG,
  coerceCustomParameterValue,
  isValidCustomParameterKey,
  normalizeCustomParameterKey,
} from '../../config/customParameters.js';
import { buildCustomParameterReferenceCatalogs } from '../../config/customParameterEditors.js';

const PREFIX = 'customparams.';
const CORE_CUSTOM_KEYS = new Set([
  'techlevel', 'energyconv_capacity', 'energyconv_efficiency', 'carried_unit', 'spawnrate',
  'maxunits', 'controlradius', 'enabledocking', 'decayrate', 'deathdecayrate',
  'carrierdeaththroe', 'metalcost', 'energycost', 'armordef',
  'iscommander', 'unitgroup', 'paralyzemultiplier', 'reactive_armor_health',
  'metal_extractor', 'geothermal', 'isnanoturret', 'decoyfor', 'mine',
  'evolution_target', 'evolution_timer', 'evolution_condition',
  'eaterboss', 'ownstagger', 'ispvefinalboss', 'reaimtime',
  'reactive_armor_restore', 'isdecoycommander', 'rangexpscale',
  'speedfactorinwater', 'onoffname', 'isairbase', 'islrpc',
  'minesweeper', 'energymultiplier',
]);

const DOMAIN_ORDER = [
  'Scavengers',
  'Combat & Weapons',
  'Shields',
  'Economy & Build',
  'Movement & Flight',
  'Visuals & Audio',
  'Utility & AI',
  'Raptors',
  'Engine & Misc',
];

function inferCustomParameterDomain(shortKey) {
  const key = String(shortKey || '').toLowerCase();
  if (key.startsWith('scav')) return 'Scavengers';
  if (key.startsWith('raptor')) return 'Raptors';
  if (key.includes('shield')) return 'Shields';
  if (/(normaltex|lumatex|tex|i18n_|emit|trail|fx|sound|icon|model|unitgroup|draw|color|glow)/.test(key)) {
    return 'Visuals & Audio';
  }
  if (/(energy|metal|build|eco|reclaim|work|income|storage|cost|harvest|mex)/.test(key)) {
    return 'Economy & Build';
  }
  if (/(move|fly|hover|turn|jump|water|sub|amph|speed|cruise|air|land|climb|tilt)/.test(key)) {
    return 'Movement & Flight';
  }
  if (/(weapon|damage|reload|range|fire|target|aim|paralyze|emp|nuke|stockpile|missile|laser|plasma|burst|proj|cluster|ceg|launchrail|stagger|eater)/.test(key)) {
    return 'Combat & Weapons';
  }
  if (/(ai|auto|squad|commander|cloak|radar|sonar|vision|sight|sensor|stealth|jam|transport|carry|drone|prereq|deactivate|not_counted)/.test(key)) {
    return 'Utility & AI';
  }
  return 'Engine & Misc';
}

function getValueType(value, catalogEntry) {
  if (catalogEntry?.type) return catalogEntry.type;
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  return 'string';
}

function ArmorProfileField({ defaults, tweaks, onChange }) {
  const tweakKey = `${PREFIX}armordef`;
  const modified = Object.prototype.hasOwnProperty.call(tweaks, tweakKey);
  const inherited = defaults[tweakKey];
  const value = modified ? tweaks[tweakKey] : inherited;
  return (
    <section className={`armor-profile-field ${modified ? 'is-modified' : ''}`} aria-labelledby="armor-profile-field-title">
      <div className="armor-profile-field__identity">
        <h4 id="armor-profile-field-title">Unit armor profile</h4>
        <p>Matches weapon <code>damage.&lt;profile&gt;</code> entries against this unit.</p>
      </div>
      <div className="armor-profile-field__control">
        <input
          className="ui-control"
          aria-label="Unit armor profile ID"
          value={value ?? ''}
          placeholder="e.g. armored (lowercase, _)"
          title="Lowercase letters, numbers, and underscores. Configure the same ID under a weapon's Custom armor damage section."
          onChange={event => {
            const next = event.target.value.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, '');
            onChange(tweakKey, next || undefined);
          }}
        />
        {modified && (
          <Button size="sm" variant="quiet" onClick={() => onChange(tweakKey, undefined)}>Reset</Button>
        )}
      </div>
    </section>
  );
}

export default function AdvancedCustomParameters({
  defaults = {},
  tweaks = {},
  allUnitsList = [],
  defaultsDb = {},
  inheritedFromClone = false,
  onChange,
  onApplyProfile,
}) {
  const [scope, setScope] = useState('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState({});
  const [expandedInfoKeys, setExpandedInfoKeys] = useState({});
  const [showCustomComposer, setShowCustomComposer] = useState(false);
  const [bundlesOpen, setBundlesOpen] = useState(false);
  const [customKey, setCustomKey] = useState('');
  const [draftType, setDraftType] = useState('string');
  const [draftValue, setDraftValue] = useState('');
  const [showReviewWorkbench, setShowReviewWorkbench] = useState(false);

  const referenceCatalogs = useMemo(
    () => buildCustomParameterReferenceCatalogs(allUnitsList, defaultsDb),
    [allUnitsList, defaultsDb],
  );

  const activeKeys = useMemo(() => {
    const keys = new Set();
    for (const key of [...Object.keys(defaults), ...Object.keys(tweaks)]) {
      if (key.startsWith(PREFIX)) {
        const shortKey = key.slice(PREFIX.length);
        if (!CORE_CUSTOM_KEYS.has(shortKey)) keys.add(shortKey);
      }
    }
    return keys;
  }, [defaults, tweaks]);

  const overrideCount = useMemo(
    () => Object.keys(tweaks).filter(key => key.startsWith(PREFIX) && !CORE_CUSTOM_KEYS.has(key.slice(PREFIX.length))).length,
    [tweaks],
  );

  const registeredCount = useMemo(
    () => CUSTOM_PARAMETER_CATALOG.filter(param => !CORE_CUSTOM_KEYS.has(param.key)).length,
    [],
  );

  const configuredBundlesCount = useMemo(
    () => CUSTOM_PARAMETER_BUNDLES.filter(entry => getCustomParameterBundleState(entry, defaults, tweaks).status !== 'inactive').length,
    [defaults, tweaks],
  );

  const matrixParameters = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const showAll = scope === 'all' || query.length > 0;
    const keys = new Set(activeKeys);
    if (showAll) {
      for (const definition of CUSTOM_PARAMETER_CATALOG) {
        if (!CORE_CUSTOM_KEYS.has(definition.key)) keys.add(definition.key);
      }
    }

    const items = [];
    for (const shortKey of keys) {
      const tweakKey = `${PREFIX}${shortKey}`;
      const definition = CUSTOM_PARAMETER_BY_KEY.get(shortKey);
      const label = definition?.label || shortKey;
      if (query && !shortKey.toLowerCase().includes(query) && !label.toLowerCase().includes(query)) {
        continue;
      }
      const modified = Object.prototype.hasOwnProperty.call(tweaks, tweakKey);
      const hasDefault = Object.prototype.hasOwnProperty.call(defaults, tweakKey);
      const rawValue = modified ? tweaks[tweakKey] : (hasDefault ? defaults[tweakKey] : '');
      const type = getValueType(rawValue, definition);
      items.push({
        key: tweakKey,
        shortKey,
        label,
        group: inferCustomParameterDomain(shortKey, definition),
        modified,
        hasDefault,
        value: rawValue,
        type,
        definition,
        capabilities: definition?.capabilities || [],
      });
    }

    return items.sort((left, right) => {
      const domainDiff = DOMAIN_ORDER.indexOf(left.group) - DOMAIN_ORDER.indexOf(right.group);
      if (domainDiff !== 0) return domainDiff;
      if (left.modified !== right.modified) return left.modified ? -1 : 1;
      return left.shortKey.localeCompare(right.shortKey);
    });
  }, [activeKeys, defaults, scope, searchQuery, tweaks]);

  const toggleGroup = storageId => {
    setCollapsedGroups(current => ({ ...current, [storageId]: !current[storageId] }));
  };

  const toggleInfo = tweakKey => {
    setExpandedInfoKeys(current => ({ ...current, [tweakKey]: !current[tweakKey] }));
  };

  const normalizedCustomKey = normalizeCustomParameterKey(customKey);
  const canAddCustom = isValidCustomParameterKey(normalizedCustomKey)
    && !CORE_CUSTOM_KEYS.has(normalizedCustomKey)
    && (draftType === 'boolean' || draftValue.trim() !== '')
    && (draftType !== 'number' || Number.isFinite(Number(draftValue)));

  const handleAddCustom = () => {
    if (!canAddCustom) return;
    const value = coerceCustomParameterValue(
      draftType === 'boolean' && draftValue === '' ? false : draftValue,
      draftType,
    );
    onChange(`${PREFIX}${normalizedCustomKey}`, value);
    setCustomKey('');
    setDraftType('string');
    setDraftValue('');
    setShowCustomComposer(false);
  };

  const renderCustomParameter = parameter => {
    const { tweakKey = parameter.key, shortKey, label, modified, hasDefault, value, type, definition } = parameter;
    const infoOpen = Boolean(expandedInfoKeys[tweakKey]);
    const description = definition?.description || 'Custom package key. Confirm that the loaded game code consumes it before relying on the value.';
    return (
      <article
        key={tweakKey}
        className={`custom-param-matrix-row ${modified ? 'is-modified' : ''}`}
      >
        <div className="custom-param-matrix-row__top">
          <div className="custom-param-matrix-row__label">
            <strong title={shortKey}>{label}</strong>
            <code>{shortKey}</code>
          </div>
          <div className="custom-param-matrix-row__status">
            <ParameterStatus
              modified={modified}
              source={!inheritedFromClone && hasDefault ? 'bar' : 'inherited'}
              capabilityIds={definition?.capabilities || []}
              external={!definition || definition.owner === 'Package-specific'}
            />
            <button
              type="button"
              className={`custom-param-info-btn ${infoOpen ? 'is-active' : ''}`}
              aria-label={`Toggle details for ${shortKey}`}
              aria-expanded={infoOpen}
              onClick={() => toggleInfo(tweakKey)}
            >
              ?
            </button>
          </div>
        </div>

        <div className={`custom-param-matrix-row__control${modified ? ' has-reset' : ''}`}>
          <CustomParameterControl
            definition={definition || { key: shortKey, type }}
            label={label}
            value={value}
            onChange={nextValue => onChange(tweakKey, nextValue)}
            referenceCatalogs={referenceCatalogs}
          />
          {modified && (
            <Button
              size="sm"
              variant="quiet"
              onClick={() => onChange(tweakKey, undefined)}
            >
              Reset
            </Button>
          )}
        </div>

        {infoOpen && (
          <div className="custom-param-matrix-row__detail">
            <p>{description}</p>
            {definition?.promotion && (
              <small>
                {definition.promotion.shortLabel}
                {definition.consumerCount > 0 ? ` · ${definition.consumerCount} reads (${definition.consumerEvidence[0]?.path || ''})` : ''}
              </small>
            )}
            {definition?.acceptedValues?.length > 0 && (
              <div className="custom-param-matrix-row__values">
                {definition.acceptedValues.map(item => <code key={item}>{item}</code>)}
              </div>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <section className="advanced-custom-parameters" aria-labelledby="advanced-custom-parameters-title">
      <header className="custom-params-toolbar">
        <div className="custom-params-toolbar__title">
          <h3 id="advanced-custom-parameters-title">Custom parameters</h3>
          <small>{overrideCount} edited · {activeKeys.size} active</small>
        </div>

        <div className="custom-params-toolbar__controls">
          <div className="custom-params-scope" role="group" aria-label="Custom parameter visibility">
            <button
              type="button"
              className={scope === 'active' ? 'is-active' : ''}
              aria-pressed={scope === 'active'}
              onClick={() => setScope('active')}
            >
              Active ({activeKeys.size})
            </button>
            <button
              type="button"
              className={scope === 'all' ? 'is-active' : ''}
              aria-pressed={scope === 'all'}
              onClick={() => setScope('all')}
            >
              All ({registeredCount})
            </button>
          </div>
          <input
            type="search"
            className="ui-control custom-params-search"
            aria-label="Filter custom parameters"
            placeholder="Filter keys…"
            value={searchQuery}
            onChange={event => setSearchQuery(event.target.value)}
          />
          <Button size="sm" variant="secondary" onClick={() => setShowCustomComposer(current => !current)}>
            {showCustomComposer ? 'Close' : '+ Custom key'}
          </Button>
          <Button size="sm" variant="quiet" onClick={() => setShowReviewWorkbench(true)}>
            Review keys
          </Button>
        </div>
      </header>

      {showCustomComposer && (
        <div className="custom-params-inline-add">
          <input
            className="ui-control"
            aria-label="Custom parameter key"
            value={customKey}
            placeholder="lowercase_key"
            onChange={event => setCustomKey(event.target.value)}
          />
          <select
            className="ui-control"
            aria-label="Custom parameter type"
            value={draftType}
            onChange={event => setDraftType(event.target.value)}
          >
            <option value="string">Text</option>
            <option value="number">Number</option>
            <option value="boolean">Boolean</option>
          </select>
          <CustomParameterControl
            definition={{ key: normalizedCustomKey || 'custom', type: draftType }}
            label="Initial value"
            value={draftValue}
            onChange={value => setDraftValue(typeof value === 'boolean' ? String(value) : value)}
            referenceCatalogs={referenceCatalogs}
          />
          <Button size="sm" variant="primary" disabled={!canAddCustom} onClick={handleAddCustom}>Add</Button>
          {customKey && !isValidCustomParameterKey(normalizedCustomKey) && (
            <p className="advanced-custom-parameters__error">Use lowercase letters, numbers, and underscores.</p>
          )}
        </div>
      )}

      <div className={`custom-params-bundles-drawer${bundlesOpen ? ' is-open' : ''}`}>
        <button
          type="button"
          className="custom-params-bundles-toggle"
          aria-expanded={bundlesOpen}
          onClick={() => setBundlesOpen(current => !current)}
        >
          <span className="custom-params-bundles-toggle__copy">
            <strong>Contract bundles</strong>
            <small>
              {configuredBundlesCount > 0
                ? `${configuredBundlesCount} active · ${CUSTOM_PARAMETER_BUNDLES.length} setups`
                : `${CUSTOM_PARAMETER_BUNDLES.length} starter setups`}
            </small>
          </span>
          <span className="custom-params-bundles-toggle__chevron" aria-hidden="true">
            <svg viewBox="0 0 16 16"><path d="m4 6 4 4 4-4" /></svg>
          </span>
        </button>
        {bundlesOpen && (
          <CustomParameterContractBundles
            compact
            defaults={defaults}
            tweaks={tweaks}
            onApplyPatch={onApplyProfile || (patch => Object.entries(patch).forEach(([key, value]) => onChange(key, value)))}
          />
        )}
      </div>

      <ArmorProfileField defaults={defaults} tweaks={tweaks} onChange={onChange} />

      {matrixParameters.length > 0 ? (
        <ParameterMatrix
          sectionId="customparams"
          parameters={matrixParameters}
          collapsedGroups={collapsedGroups}
          onToggleGroup={toggleGroup}
          renderParameter={renderCustomParameter}
          isParameterModified={parameter => parameter.modified}
        />
      ) : (
        <p className="custom-params-empty">
          {searchQuery
            ? 'No custom parameters match your filter.'
            : 'No custom parameters active on this unit. Switch to "All" or search to edit any registered key.'}
        </p>
      )}

      {showReviewWorkbench && <DiscoveredKeyReviewWorkbench onClose={() => setShowReviewWorkbench(false)} />}
    </section>
  );
}
