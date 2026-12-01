import { describe, expect, it } from 'vitest';
import { startAngle, START_BAN } from '../src/sim/combat';

const deg = (r: number) => ((((r * 180) / Math.PI) % 360) + 360) % 360;
/** Distance in degrees from `a` to the nearest of the given axis angles. */
const off = (a: number, axes: number[]) => Math.min(...axes.map((x) => { const d = Math.abs(a - x) % 360; return Math.min(d, 360 - d); }));

describe('starting heading', () => {
  const us = Array.from({ length: 1001 }, (_, i) => Math.min(0.999999, i / 1000));
  it('melee never starts within 15° of horizontal', () => {
    for (const u of us) expect(off(deg(startAngle(false, u)), [0, 180])).toBeGreaterThanOrEqual(15 - 1e-6);
  });
  it('ranged never starts within 15° of vertical', () => {
    for (const u of us) expect(off(deg(startAngle(true, u)), [90, 270])).toBeGreaterThanOrEqual(15 - 1e-6);
  });
  it('covers every other angle', () => {
    expect(START_BAN).toBeCloseTo((15 * Math.PI) / 180);
    // Melee reaches straight up and straight down; ranged reaches straight left and right.
    const m = us.map((u) => deg(startAngle(false, u)));
    expect(Math.min(...m.map((a) => off(a, [90])))).toBeLessThan(1);
    expect(Math.min(...m.map((a) => off(a, [270])))).toBeLessThan(1);
    const r = us.map((u) => deg(startAngle(true, u)));
    expect(Math.min(...r.map((a) => off(a, [0])))).toBeLessThan(1);
    expect(Math.min(...r.map((a) => off(a, [180])))).toBeLessThan(1);
  });
});
