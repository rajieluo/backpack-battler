import { describe, expect, it } from 'vitest';
import { DMG_COLOR, damageKind } from '../src/ui/damageColors';

describe('damage number colors', () => {
  it('separates autos, physical skills and magic skills', () => {
    expect(damageKind({ magic: false })).toBe('auto');
    expect(damageKind({ magic: true })).toBe('auto'); // magic autos (Pebble boulders) are still autos
    expect(damageKind({ magic: false, skill: 'Split Shot' })).toBe('auto');
    expect(damageKind({ magic: false, skill: 'Recall Slash' })).toBe('physSkill');
    expect(damageKind({ magic: true, skill: 'Burn' })).toBe('magicSkill');
    expect(new Set(Object.values(DMG_COLOR)).size).toBe(3);
  });
});
