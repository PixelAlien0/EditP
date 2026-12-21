import { describe, expect, it } from 'vitest';
import { factorSharedUnitTraits } from './tweakFactoring.js';

describe('shared-trait factoring', () => {
  it('factors identical scavsquad and stealth leaves into compact cohorts', () => {
    const patches = Object.fromEntries(Array.from({ length: 24 }, (_, idx) => [
      `unit_${idx}`,
      {
        health: 1000 + idx * 100,
        stealth: true,
        customparams: {
          scavcustomsquad: true,
          scavsquadbehavior: idx < 18 ? 'berserk' : 'raider',
          scavsquadbehaviorchance: 1,
          scavsquadbehaviordistance: idx < 12 ? 1000 : 2000,
          scavsquadrarity: 'basic',
          scavsquadweight: 100,
          scavsquadunitsamount: 10 + idx,
        },
      },
    ]));

    const result = factorSharedUnitTraits(patches);
    expect(result.bytesSaved).toBeGreaterThan(1500);
    expect(result.traitGroups.length).toBeGreaterThanOrEqual(3);
    expect(result.residualPatches.unit_0.health).toBe(1000);
    expect(result.residualPatches.unit_0.stealth).toBeUndefined();
    expect(result.residualPatches.unit_0.customparams.scavcustomsquad).toBeUndefined();
    expect(result.residualPatches.unit_0.customparams.scavsquadunitsamount).toBe(10);
  });

  it('leaves projects with fewer than three units untouched', () => {
    const patches = {
      armflash: { stealth: true, customparams: { scavcustomsquad: true } },
      corak: { stealth: true, customparams: { scavcustomsquad: true } },
    };
    const result = factorSharedUnitTraits(patches);
    expect(result.traitGroups).toEqual([]);
    expect(result.bytesSaved).toBe(0);
    expect(result.residualPatches).toBe(patches);
  });

  it('skips factoring when overhead exceeds savings and leaves arrays atomic', () => {
    const small = Object.fromEntries(['u1', 'u2', 'u3'].map(id => [id, { a: 1 }]));
    expect(factorSharedUnitTraits(small).traitGroups).toEqual([]);

    const arrays = Object.fromEntries(Array.from({ length: 8 }, (_, idx) => [
      `unit_${idx}`,
      {
        customparams: {
          shared_tag_value: 'alpha_beta_gamma_delta',
          shared_extra_flag: true,
          shared_numeric_cap: 99999,
        },
        buildoptions: ['a', 'b', `c_${idx}`],
      },
    ]));
    const factored = factorSharedUnitTraits(arrays);
    expect(factored.traitGroups.length).toBeGreaterThan(0);
    expect(factored.residualPatches.unit_0.buildoptions).toEqual(['a', 'b', 'c_0']);
  });
});
