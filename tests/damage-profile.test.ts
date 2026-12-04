import { describe, expect, it } from 'vitest';
import { botBoard } from '../src/game/bot';
import { damageProfile, kindOf } from '../src/sim/damageProfile';

describe('opponent damage type (physical / magic icon)', () => {
  it('classifies by physical share with a mixed middle band', () => {
    expect(kindOf(0.9)).toBe('physical');
    expect(kindOf(0.65)).toBe('physical');
    expect(kindOf(0.5)).toBe('mixed');
    expect(kindOf(0.35)).toBe('magic');
    expect(kindOf(0)).toBe('magic');
  });

  it('reads Wren and Brakka as physical, Lyra as magic', () => {
    for (const round of [2, 6, 10]) {
      expect(damageProfile('wren', botBoard(round, 11, undefined, 'wren').board, round).kind).toBe('physical');
      expect(damageProfile('brakka', botBoard(round, 12, undefined, 'brakka').board, round).kind).toBe('physical');
      expect(damageProfile('lyra', botBoard(round, 13, undefined, 'lyra').board, round).kind).toBe('magic');
    }
  });

  it('is deterministic for the same board', () => {
    const { board } = botBoard(7, 99, undefined, 'pebble');
    const a = damageProfile('pebble', board, 7);
    expect(damageProfile('pebble', structuredClone(board), 7)).toEqual(a);
  });
});
