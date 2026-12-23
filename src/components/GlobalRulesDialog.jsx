import { useId, useMemo } from 'react';
import '../styles/features/global-rules.css';
import {
  createGlobalRule,
  generateGlobalRulesBlockLua,
  getGlobalRuleSampleMatches,
  GLOBAL_RULE_FACTION_OPTIONS,
  GLOBAL_RULE_FILTERS,
  GLOBAL_RULE_OPERATIONS,
  GLOBAL_RULE_PRESETS,
  GLOBAL_RULE_TAG_OPTIONS,
  GLOBAL_RULE_TARGETS,
  GLOBAL_RULE_TECH_OPTIONS,
} from '../utils/globalRules.js';
import { Button, Dialog, EmptyState, IconButton, SelectField, Switch, TextField } from './ui.jsx';

function filterValueOptions(scope) {
  if (scope === 'faction') return GLOBAL_RULE_FACTION_OPTIONS;
  if (scope === 'techlevel') return GLOBAL_RULE_TECH_OPTIONS;
  if (scope === 'tag') return GLOBAL_RULE_TAG_OPTIONS;
  return null;
}

export default function GlobalRulesDialog({
  open,
  onClose,
  rules = [],
  units = [],
  onChangeRules,
}) {
  const titleId = useId();
  const descriptionId = useId();
  const luaPreview = useMemo(() => generateGlobalRulesBlockLua(rules), [rules]);

  const addRule = preset => {
    onChangeRules([...rules, createGlobalRule(preset)]);
  };

  const updateRule = (id, patch) => {
    onChangeRules(rules.map(rule => {
      if (rule.id !== id) return rule;
      const next = { ...rule, ...patch };
      if (patch.filterScope && patch.filterScope !== rule.filterScope) {
        const opts = filterValueOptions(patch.filterScope);
        next.filterValue = opts ? opts[0].value : '';
      }
      return next;
    }));
  };

  const removeRule = id => {
    onChangeRules(rules.filter(rule => rule.id !== id));
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      className="global-rules"
      overlayClassName="global-rules-overlay"
      labelledBy={titleId}
      describedBy={descriptionId}
    >
      <header className="global-rules__header">
        <div>
          <span className="global-rules__eyebrow">tweakdefs loop compiler</span>
          <h2 id={titleId}>Global Rules</h2>
          <p id={descriptionId}>
            Emit compact unitdefs_post-style loops across matching units instead of dozens of per-unit patches.
          </p>
        </div>
        <IconButton variant="quiet" size="sm" label="Close Global Rules" onClick={onClose}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" /></svg>
        </IconButton>
      </header>

      <div className="global-rules__body">
        <div className="global-rules__presets" role="group" aria-label="Starter global rules">
          {GLOBAL_RULE_PRESETS.map(preset => (
            <Button key={preset.label} variant="secondary" size="sm" onClick={() => addRule(preset)}>
              + {preset.label}
            </Button>
          ))}
        </div>

        <div className="global-rules__list">
          {rules.length === 0 ? (
            <EmptyState
              compact
              className="global-rules__empty"
              title="No global rules yet"
              description="Pick a starter preset above or add a custom rule."
              icon={<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" width="16" height="16"><path d="M2.5 4h11M2.5 8h7M2.5 12h5" /><path d="M11.5 9.5v4M9.5 11.5h4" /></svg>}
            />
          ) : rules.map(rule => {
            const valueOpts = filterValueOptions(rule.filterScope);
            const { count: matchCount, samples } = getGlobalRuleSampleMatches(rule, units, 5);
            return (
              <div key={rule.id} className={`global-rules__item ${rule.enabled ? '' : 'is-disabled'}`}>
                <div className="global-rules__row">
                  <Switch
                    label={`Enable rule ${rule.label || rule.target}`}
                    checked={rule.enabled}
                    onChange={checked => updateRule(rule.id, { enabled: checked })}
                  />
                  <SelectField
                    aria-label="Filter scope"
                    value={rule.filterScope}
                    onChange={e => updateRule(rule.id, { filterScope: e.target.value })}
                  >
                    {GLOBAL_RULE_FILTERS.map(item => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </SelectField>
                  {valueOpts ? (
                    <SelectField
                      aria-label="Filter value"
                      value={rule.filterValue}
                      onChange={e => updateRule(rule.id, { filterValue: e.target.value })}
                    >
                      {valueOpts.map(opt => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </SelectField>
                  ) : (
                    <TextField
                      aria-label="Filter value"
                      disabled={rule.filterScope === 'all'}
                      placeholder={rule.filterScope === 'all' ? 'Every unit' : 'e.g. arm_'}
                      value={rule.filterValue}
                      onChange={e => updateRule(rule.id, { filterValue: e.target.value })}
                    />
                  )}
                  <SelectField
                    aria-label="Target field"
                    value={rule.target}
                    onChange={e => updateRule(rule.id, { target: e.target.value })}
                  >
                    {GLOBAL_RULE_TARGETS.map(item => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </SelectField>
                  <SelectField
                    aria-label="Operation"
                    value={rule.operation}
                    onChange={e => updateRule(rule.id, { operation: e.target.value })}
                  >
                    {GLOBAL_RULE_OPERATIONS.map(item => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </SelectField>
                  <TextField
                    aria-label="Rule value"
                    type="number"
                    step="any"
                    value={rule.value}
                    onChange={e => updateRule(rule.id, { value: Number(e.target.value) })}
                  />
                  <span className="global-rules__count">{matchCount.toLocaleString()} units</span>
                  <IconButton variant="quiet" size="sm" label="Delete rule" onClick={() => removeRule(rule.id)}>
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M5 4.5l.5 8h5l.5-8" /></svg>
                  </IconButton>
                </div>
                <div className="global-rules__meta">
                  <TextField
                    aria-label="Rule label"
                    className="global-rules__label-input"
                    placeholder="Optional rule name…"
                    value={rule.label}
                    onChange={e => updateRule(rule.id, { label: e.target.value })}
                  />
                  <span className="global-rules__samples">
                    {matchCount === 0
                      ? 'No matching units'
                      : `Matches: ${samples.join(', ')}${matchCount > samples.length ? ` (+${(matchCount - samples.length).toLocaleString()} more)` : ''}`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="global-rules__preview">
          <span className="global-rules__preview-label">Generated Lua preview</span>
          <pre className="global-rules__code">{luaPreview || '-- Add and enable a rule to preview generated tweakdefs Lua.'}</pre>
        </div>
      </div>

      <footer className="global-rules__footer">
        <Button variant="secondary" onClick={() => addRule({})}>+ Add custom rule</Button>
        <Button variant="primary" onClick={onClose}>Done</Button>
      </footer>
    </Dialog>
  );
}
