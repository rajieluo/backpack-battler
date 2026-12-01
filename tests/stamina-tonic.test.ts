import { describe, expect, it } from 'vitest';
import { ITEMS } from '../src/data';

describe('Stamina Tonic', () => {
  const tonic = ITEMS.find((i) => i.id === 'stamina_tonic')!;
  it('attack speed boost lasts 10s (about half a ~20s fight)', () => {
    expect(tonic.haste).toEqual({ as: 1, duration: 10 });
    expect(tonic.desc).toContain('for 10s');
  });
});
