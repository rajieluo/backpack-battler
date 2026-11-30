import { describe, expect, it } from 'vitest';
import { CHAMPION_LIST } from '../src/data';
import { CHAMPION_ART, championSvg } from '../src/art/championArt';

describe('champion portraits', () => {
  it('every champion has a portrait', () => {
    for (const c of CHAMPION_LIST) expect(CHAMPION_ART[c.id], c.id).toBeTruthy();
  });
  it('portraits are well-formed SVG with unique ids', () => {
    for (const c of CHAMPION_LIST) {
      const svg = championSvg(c.id)!;
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).toContain(`id="bg-${c.id}"`);
      expect(svg).not.toMatch(/NaN|undefined/);
    }
    expect(championSvg('nobody')).toBeNull();
  });
});
