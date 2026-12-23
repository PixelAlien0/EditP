export const RGB_COLOR_PARAM_KEYS = new Set([
  'rgbcolor',
  'rgbcolor2',
  'shieldgoodcolor',
  'shieldbadcolor',
  'nanocolor',
]);

export const VECTOR3_PARAM_KEYS = new Set([
  'collisionvolumescales',
  'collisionvolumeoffsets',
  'selectionvolumescales',
  'selectionvolumeoffsets',
  'flankingbonusdir',
  'maindir',
]);

export function isRgbColorParam(key) {
  return RGB_COLOR_PARAM_KEYS.has(String(key || '').toLowerCase());
}

export function isVector3Param(key) {
  return VECTOR3_PARAM_KEYS.has(String(key || '').toLowerCase());
}

export function barRgbToHex(value) {
  const parts = String(value || '').trim().split(/\s+/).map(Number);
  if (parts.length < 3 || parts.slice(0, 3).some(num => !Number.isFinite(num))) {
    return '#ffffff';
  }
  const toByteHex = num => Math.max(0, Math.min(255, Math.round(num * 255)))
    .toString(16)
    .padStart(2, '0');
  return `#${toByteHex(parts[0])}${toByteHex(parts[1])}${toByteHex(parts[2])}`;
}

export function hexToBarRgb(hex) {
  const clean = String(hex || '').replace(/^#/, '');
  if (!/^[0-9a-f]{6}$/i.test(clean)) return '';
  const parse = offset => (parseInt(clean.slice(offset, offset + 2), 16) / 255).toFixed(2);
  return `${parse(0)} ${parse(2)} ${parse(4)}`;
}

export function parseVector3(value) {
  const parts = String(value || '').trim().split(/\s+/);
  return [parts[0] ?? '', parts[1] ?? '', parts[2] ?? ''];
}

export function formatVector3(axes) {
  return axes.map(axis => String(axis ?? '').trim() || '0').join(' ');
}
