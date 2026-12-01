import { describe, expect, it } from 'vitest';
import { RECIPES } from '../src/data';

const paths = (id: string) => RECIPES.filter((r) => r.a === id || r.b === id).map((r) => r.result).sort();

describe('item tree (Roger, Dec 1)', () => {
  it('Warding Cloak builds Spirit Mantle and Nature\'s Bulwark; Wraith Cowl keeps its other three', () => {
    expect(RECIPES).toContainEqual({ a: 'warding_cloak', b: 'troll_hide', result: 'spirit_mantle' });
    expect(paths('warding_cloak')).toEqual(['natures_bulwark', 'spirit_mantle']);
    expect(paths('wraith_cowl')).toEqual(['echoing_lantern', 'natures_bulwark', 'wardveil_scepter']);
  });

  it('Rimeguard Buckler builds Frostcore Aegis and Frostwaltz Fan', () => {
    expect(paths('rimeguard_buckler')).toEqual(['frostcore_aegis', 'frostwaltz_fan']);
  });
});
