import { describe, expect, it } from 'vitest';
import { formatLuaForPreview } from './luaPrettyPrint.js';

describe('formatLuaForPreview', () => {
  it('formats minified single-line unit tables into indented multi-line Lua', () => {
    const minified = '{armbanth={mass=135000,stealth=true,customparams={scavsquadbehavior="raider"},},}';
    const formatted = formatLuaForPreview(minified);

    expect(formatted).toContain('{\n  armbanth = {\n    mass = 135000,');
    expect(formatted).toContain('    customparams = {\n      scavsquadbehavior = "raider"');
    expect(formatted.endsWith('}')).toBe(true);
  });

  it('preserves strings containing braces, commas, and comment markers verbatim', () => {
    const input = 'local note="{a,b,-- keep}"\nlocal empty={}';
    const formatted = formatLuaForPreview(input);

    expect(formatted).toContain('note = "{a,b,-- keep}"');
    expect(formatted).toContain('empty = {}');
  });

  it('keeps leading comment headers on their own lines', () => {
    const input = '-- EDITP_UNIT_TWEAKS_BEGIN\nlocal u=UnitDefs.armcom';
    const formatted = formatLuaForPreview(input);

    expect(formatted).toBe('-- EDITP_UNIT_TWEAKS_BEGIN\nlocal u = UnitDefs.armcom');
  });
});
