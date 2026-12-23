import {
  barRgbToHex,
  formatVector3,
  hexToBarRgb,
  parseVector3,
} from './parameterValueHelpers.js';

export function RgbColorInput({
  value = '',
  placeholder = '0.00 0.00 0.00',
  label,
  className = 'stat-card-input',
  onChange,
}) {
  const swatchHex = barRgbToHex(value);
  return (
    <div className="param-rgb-field">
      <input
        type="color"
        className="param-rgb-swatch"
        aria-label={`${label} color swatch`}
        title={`Pick ${label} (${swatchHex})`}
        value={swatchHex}
        onChange={event => onChange(hexToBarRgb(event.target.value))}
      />
      <input
        type="text"
        className={className}
        value={value}
        placeholder={placeholder}
        aria-label={label}
        onChange={event => onChange(event.target.value)}
      />
    </div>
  );
}

const AXIS_LABELS = ['X', 'Y', 'Z'];

export function Vector3Input({
  value = '',
  placeholder = '',
  label,
  className = 'stat-card-input',
  onChange,
}) {
  const parsed = parseVector3(value);
  const fallback = parseVector3(placeholder);
  const updateAxis = (index, nextAxis) => {
    const next = [
      parsed[0] || fallback[0] || '0',
      parsed[1] || fallback[1] || '0',
      parsed[2] || fallback[2] || '0',
    ];
    next[index] = nextAxis;
    onChange(formatVector3(next));
  };
  return (
    <div className="param-vector-field" role="group" aria-label={label}>
      {AXIS_LABELS.map((axis, index) => (
        <label key={axis} className="param-vector-axis">
          <span>{axis}</span>
          <input
            type="number"
            step="any"
            className={className}
            value={parsed[index]}
            placeholder={fallback[index] || '0'}
            aria-label={`${label} ${axis}`}
            onChange={event => updateAxis(index, event.target.value)}
          />
        </label>
      ))}
    </div>
  );
}
