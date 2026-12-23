import { describe, expect, it } from 'vitest';
import {
  BAR_ARMOR_CLASSES,
  BUILTIN_ARMOR_PROFILES,
  createArmorDamageParameter,
  getArmorDamageParameterKey,
  getArmorProfileFromDamageKey,
  normalizeArmorProfile,
} from './armorProfiles.js';
import { getWeaponParameterDefinition } from './weaponParameters.js';

describe('custom armor profiles', () => {
  it('normalizes package armor identifiers into safe Lua paths', () => {
    expect(normalizeArmorProfile(' Space-Heavy ')).toBe('space_heavy');
    expect(getArmorDamageParameterKey('Space Heavy')).toBe('damage_profile__space_heavy');
    expect(getArmorProfileFromDamageKey('damage_profile__space_heavy')).toBe('space_heavy');
  });

  it('creates a compiler definition for dynamic armor damage', () => {
    expect(createArmorDamageParameter('space')).toMatchObject({
      key: 'damage_profile__space',
      path: 'damage.space',
      compileTarget: 'weapondef',
      valueType: 'number',
    });
    expect(getWeaponParameterDefinition('damage_profile__space')).toMatchObject({ path: 'damage.space' });
  });

  it('includes all 14 pinned BAR ArmorDefs classes', () => {
    expect(BAR_ARMOR_CLASSES).toHaveLength(14);
    expect(BUILTIN_ARMOR_PROFILES).toContain('indestructable');
    expect(BUILTIN_ARMOR_PROFILES).toContain('crawlingbombs');
    expect(BUILTIN_ARMOR_PROFILES).toContain('lboats');
    expect(BUILTIN_ARMOR_PROFILES).toContain('hvyboats');
    expect(BUILTIN_ARMOR_PROFILES).toContain('nanos');
  });
});
