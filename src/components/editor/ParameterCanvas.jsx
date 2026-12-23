import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CapabilityLabels } from '../ui.jsx';

const PARAMETER_GROUP_GAP = 12;

const DEFAULT_COLLAPSED_GROUP_IDS = new Set([
  'Tracks & decals',
  'Unit audio',
  'Flanking & armor',
  'Chain lightning & smart aim',
]);

function MeasuredParameterGroup({ className, children }) {
  const groupRef = useRef(null);

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return undefined;

    const updateSpan = () => {
      const height = Math.ceil(group.getBoundingClientRect().height);
      group.style.setProperty('--parameter-group-span', String(Math.max(1, height + PARAMETER_GROUP_GAP)));
    };

    updateSpan();
    const observer = new ResizeObserver(updateSpan);
    observer.observe(group);
    return () => observer.disconnect();
  }, []);

  return <section ref={groupRef} className={className}>{children}</section>;
}

function makeGroupPanelId(sectionId, groupId) {
  return `parameter-group-${sectionId}-${groupId}`
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function ParameterMatrix({
  sectionId,
  parameters,
  collapsedGroups,
  onToggleGroup,
  renderParameter,
  isParameterModified = () => false,
  showFilterBar = true,
}) {
  const [query, setQuery] = useState('');
  const [modifiedOnly, setModifiedOnly] = useState(false);

  const normalizedQuery = query.trim().toLowerCase();
  const isFiltering = Boolean(normalizedQuery) || modifiedOnly;

  const totalModified = useMemo(
    () => parameters.filter(isParameterModified).length,
    [parameters, isParameterModified],
  );

  const filteredParameters = useMemo(() => {
    if (!isFiltering) return parameters;
    return parameters.filter(parameter => {
      if (modifiedOnly && !isParameterModified(parameter)) return false;
      if (!normalizedQuery) return true;
      const haystack = `${parameter.key || ''} ${parameter.label || ''} ${parameter.group || ''} ${parameter.description || ''} ${parameter.sub || ''}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [parameters, isFiltering, modifiedOnly, normalizedQuery, isParameterModified]);

  const featured = filteredParameters.filter(parameter => parameter.featured);
  const groups = filteredParameters.filter(parameter => !parameter.featured).reduce((result, parameter) => {
    const id = parameter.group || 'Additional';
    const existing = result.find(group => group.id === id);
    if (existing) {
      existing.parameters.push(parameter);
      existing.capabilities = [...new Set([...existing.capabilities, ...(parameter.capabilities || [])])];
    } else {
      result.push({
        id,
        description: parameter.groupDescription || '',
        parameters: [parameter],
        capabilities: [...(parameter.capabilities || [])],
      });
    }
    return result;
  }, []);

  return (
    <div className="parameter-matrix">
      {showFilterBar && parameters.length > 6 && (
        <div className="parameter-matrix-toolbar" role="search" aria-label={`Filter ${sectionId} parameters`}>
          <div className="parameter-matrix-search">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="7" cy="7" r="4.25" />
              <path d="m10.25 10.25 3 3" />
            </svg>
            <input
              type="search"
              data-param-search="true"
              value={query}
              placeholder="Filter parameters (e.g. flanking, spark, shield, sound)…"
              aria-label="Filter parameters"
              onChange={event => setQuery(event.target.value)}
            />
            {query && (
              <button
                type="button"
                className="parameter-matrix-clear"
                aria-label="Clear parameter filter"
                onClick={() => setQuery('')}
              >
                ×
              </button>
            )}
          </div>
          <button
            type="button"
            className={`parameter-matrix-filter-toggle ${modifiedOnly ? 'is-active' : ''}`}
            aria-pressed={modifiedOnly}
            onClick={() => setModifiedOnly(current => !current)}
          >
            Modified only
            <span>{totalModified}</span>
          </button>
          {isFiltering && (
            <span className="parameter-matrix-match-count" aria-live="polite">
              {filteredParameters.length} / {parameters.length}
            </span>
          )}
        </div>
      )}
      {isFiltering && filteredParameters.length === 0 ? (
        <div className="parameter-matrix-empty">
          <strong>No matching parameters</strong>
          <span>
            {modifiedOnly && !normalizedQuery
              ? 'No overrides yet in this tab.'
              : 'Try a different keyword or clear the filter.'}
          </span>
        </div>
      ) : (
        <>
          {featured.length > 0 && (
            <section className="parameter-featured-group" aria-label="Featured parameters">
              <div className="parameter-featured-grid">{featured.map(renderParameter)}</div>
            </section>
          )}
          <div className="parameter-compact-groups">
            {groups.map((group, groupIndex) => {
              const storageId = `${sectionId}:${group.id}`;
              const modifiedCount = group.parameters.filter(isParameterModified).length;
              const defaultCollapsed = DEFAULT_COLLAPSED_GROUP_IDS.has(group.id) && modifiedCount === 0;
              const isExplicit = Object.prototype.hasOwnProperty.call(collapsedGroups, storageId);
              const collapsed = !isFiltering && (isExplicit ? Boolean(collapsedGroups[storageId]) : defaultCollapsed);
              const panelId = makeGroupPanelId(sectionId, group.id);
              return (
                <MeasuredParameterGroup
                  className={`parameter-compact-group ${collapsed ? 'is-collapsed' : ''} ${modifiedCount > 0 ? 'has-edits' : ''}`}
                  key={group.id}
                >
                  <button
                    type="button"
                    className="parameter-group-heading"
                    onClick={() => (defaultCollapsed ? onToggleGroup(storageId, true) : onToggleGroup(storageId))}
                    aria-expanded={!collapsed}
                    aria-controls={panelId}
                  >
                    <span className="parameter-group-heading__index" aria-hidden="true">
                      {String(groupIndex + 1).padStart(2, '0')}
                    </span>
                    <span className="parameter-group-heading__copy">
                      <span className="parameter-group-heading__title">
                        <strong>{group.id}</strong>
                        <CapabilityLabels capabilityIds={group.capabilities} compact />
                      </span>
                      {group.description && <small>{group.description}</small>}
                    </span>
                    <span className="parameter-group-heading__meta">
                      <span><strong>{group.parameters.length}</strong> {group.parameters.length === 1 ? 'field' : 'fields'}</span>
                      {modifiedCount > 0 && <span className="is-edited"><strong>{modifiedCount}</strong> edited</span>}
                    </span>
                    <span className="parameter-group-heading__chevron" aria-hidden="true">
                      <svg viewBox="0 0 16 16"><path d="m4 6 4 4 4-4" /></svg>
                    </span>
                  </button>
                  {!collapsed && (
                    <div id={panelId} className="parameter-compact-grid" role="region" aria-label={`${group.id} parameters`}>
                      {group.parameters.map(renderParameter)}
                    </div>
                  )}
                </MeasuredParameterGroup>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

export default function ParameterCanvas({ comparisonMode, children }) {
  return <div className={`editor-scroll-area parameter-canvas ${comparisonMode ? 'comparison-mode' : ''}`}>{children}</div>;
}
