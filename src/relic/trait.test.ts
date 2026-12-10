import { describe, expect, it } from 'vitest';
import { boostsOf, TRAIT_CAP, TRAIT_GAMES, TRAIT_PCT, traitOf } from './trait';
import { moodOf } from './catalog';

const relic = (id: string, i = 0) => ({ id, type: i % 14, model: i % 8, bg: i % 20, sym: i % 24 });

describe('relic traits', () => {
  it('is fixed per relic id and spread across games', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const r = relic('r' + i, i);
      const t = traitOf(r);
      expect(traitOf(r)).toEqual(t);
      expect(TRAIT_GAMES).toContain(t.game);
      expect(t.pct).toBe(TRAIT_PCT[moodOf(r)]);
      seen.add(t.game);
    }
    expect(seen.size).toBe(TRAIT_GAMES.length);
  });

  it('caps the same game at TRAIT_CAP', () => {
    const g = traitOf(relic('a')).game;
    const same: ReturnType<typeof relic>[] = [];
    for (let i = 0; same.length < 6; i++) {
      const r = relic('x' + i, 7);
      if (traitOf(r).game === g) same.push(r);
    }
    expect(boostsOf(same)[g]).toBeLessThanOrEqual(TRAIT_CAP);
  });
});
