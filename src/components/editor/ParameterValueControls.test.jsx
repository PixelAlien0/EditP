import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  barRgbToHex,
  formatVector3,
  hexToBarRgb,
  parseVector3,
} from './parameterValueHelpers.js';
import {
  RgbColorInput,
  Vector3Input,
} from './ParameterValueControls.jsx';
import { ParameterMatrix } from './ParameterCanvas.jsx';

describe('ParameterValueControls', () => {
  it('converts between BAR normalized RGB strings and hex colors', () => {
    expect(barRgbToHex('1 0 0.5')).toBe('#ff0080');
    expect(hexToBarRgb('#bf40ff')).toBe('0.75 0.25 1.00');
    expect(barRgbToHex('invalid')).toBe('#ffffff');
  });

  it('parses and formats 3-axis vectors cleanly', () => {
    expect(parseVector3('10 20 30')).toEqual(['10', '20', '30']);
    expect(formatVector3(['10', '', '30'])).toBe('10 0 30');
  });

  it('updates BAR RGB string from color swatch and axis values from Vector3 inputs', () => {
    const onRgbChange = vi.fn();
    render(<RgbColorInput label="Primary RGB" value="1 0 0" onChange={onRgbChange} />);
    fireEvent.change(screen.getByLabelText('Primary RGB color swatch'), { target: { value: '#00ff00' } });
    expect(onRgbChange).toHaveBeenCalledWith('0.00 1.00 0.00');

    const onVecChange = vi.fn();
    render(<Vector3Input label="Flanking Dir" value="0 0 1" onChange={onVecChange} />);
    fireEvent.change(screen.getByLabelText('Flanking Dir Y'), { target: { value: '2' } });
    expect(onVecChange).toHaveBeenCalledWith('0 2 1');
  });
});

describe('ParameterMatrix filtering', () => {
  const sampleParams = [
    { key: 'health', label: 'Health', group: 'Durability' },
    { key: 'mass', label: 'Mass', group: 'Durability' },
    { key: 'autoheal', label: 'Auto Heal', group: 'Durability' },
    { key: 'spark_range', label: 'Spark Jump Range', group: 'Lightning' },
    { key: 'flankingbonusmax', label: 'Flanking Max', group: 'Flanking' },
    { key: 'shieldalpha', label: 'Shield Alpha', group: 'Shield' },
    { key: 'trackwidth', label: 'Track Width', group: 'Tracks' },
  ];

  it('filters by keyword and modified-only state', () => {
    const edited = new Set(['shieldalpha']);
    render(
      <ParameterMatrix
        sectionId="test"
        parameters={sampleParams}
        collapsedGroups={{ 'test:Shield': true }}
        onToggleGroup={vi.fn()}
        isParameterModified={param => edited.has(param.key)}
        renderParameter={param => <div key={param.key}>{param.label}</div>}
      />,
    );

    fireEvent.change(screen.getByLabelText('Filter parameters'), { target: { value: 'spark' } });
    expect(screen.getByText('Spark Jump Range')).toBeInTheDocument();
    expect(screen.queryByText('Track Width')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Clear parameter filter'));
    fireEvent.click(screen.getByRole('button', { name: /Modified only/i }));
    expect(screen.getByText('Shield Alpha')).toBeInTheDocument();
    expect(screen.queryByText('Health')).not.toBeInTheDocument();
  });

  it('default-collapses secondary groups unless modified or explicitly opened', () => {
    const onToggle = vi.fn();
    render(
      <ParameterMatrix
        sectionId="structure"
        parameters={[
          { key: 'trackwidth', label: 'Track Width', group: 'Tracks & decals' },
          { key: 'sounds.select', label: 'Select Sound', group: 'Unit audio' },
        ]}
        collapsedGroups={{}}
        onToggleGroup={onToggle}
        isParameterModified={param => param.key === 'sounds.select'}
        renderParameter={param => <div key={param.key}>{param.label}</div>}
      />,
    );

    expect(screen.queryByText('Track Width')).not.toBeInTheDocument();
    expect(screen.getByText('Select Sound')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Tracks & decals/i }));
    expect(onToggle).toHaveBeenCalledWith('structure:Tracks & decals', true);
  });
});
