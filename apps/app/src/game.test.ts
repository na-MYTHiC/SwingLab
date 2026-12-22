import { describe, expect, it } from 'vitest';
import { career, levelOf, rankClub, titleFor, weekRun, type Facts } from './game.js';

const fact = (over: Partial<Facts>): Facts => ({ id: 'a', day: '2026-06-01', shots: 40, score: 70, earned: [], hits: 0, clubs: {}, ...over });
const NOW = new Date(2026, 5, 10);

describe('points', () => {
  it('pays for a session once a day, so splitting an hour earns nothing', () => {
    const one = career([fact({})], [], NOW).xp;
    expect(career([fact({}), fact({ id: 'b' }), fact({ id: 'c' })], [], NOW).xp).toBe(one);
  });
  it('does not pay more for hitting more balls', () => {
    expect(career([fact({ shots: 300 })], [], NOW).xp).toBe(career([fact({ shots: 30 })], [], NOW).xp);
  });
  it('gives each badge once, on the day it was first earned', () => {
    const badge = [{ id: 'x', name: 'X', tier: 'gold' as const }];
    const c = career([fact({ earned: badge }), fact({ id: 'b', day: '2026-06-08', earned: badge })], [], NOW);
    expect(c.badges.get('x')).toBe('2026-06-01');
    expect(c.gains.get('b')!.badges).toEqual([]);
  });
  it('calls the first of anything a starting line and only a better one a record', () => {
    const club = (width: number) => ({ '7i': { n: 20, carry: 150, width, smash: 1.3 } });
    const c = career([
      fact({ clubs: club(40) }), fact({ id: 'b', day: '2026-06-02', clubs: club(32) }), fact({ id: 'c', day: '2026-06-03', clubs: club(38) }),
    ], [], NOW);
    expect(c.gains.get('a')!.records).toEqual([]);
    expect(c.gains.get('b')!.records.map((r) => r.label)).toEqual(['Tightest 7-iron']);
    expect(c.gains.get('c')!.records).toEqual([]);
  });
  it('pays a repeated test only for beating the last best', () => {
    const t = (score: number) => ({ kind: 'test' as const, at: '2026-06-09T10:00:00', id: 'g', name: 'G', score });
    expect(career([], [t(5)], NOW).xp).toBe(25);
    expect(career([], [t(5), t(5), t(4)], NOW).xp).toBe(25);
    expect(career([], [t(5), t(7)], NOW).xp).toBe(45);
  });
});

describe('levels', () => {
  it('always lands inside the level it names', () => {
    for (let xp = 0; xp < 20000; xp += 37) {
      const l = levelOf(xp);
      expect(l.into).toBeLessThan(l.need);
      expect(titleFor(l.level)).toBeTruthy();
    }
  });
});

describe('week run', () => {
  it('survives one week off and ends after two', () => {
    expect(weekRun(['2026-05-18', '2026-06-01', '2026-06-08'], '2026-06-10')).toEqual({ weeks: 3, best: 3, safe: true });
    expect(weekRun(['2026-05-04', '2026-06-08'], '2026-06-10').weeks).toBe(1);
    expect(weekRun(['2026-05-18'], '2026-06-10').weeks).toBe(0);
  });
  it('counts Monday to Sunday as one week', () => {
    expect(weekRun(['2026-06-08', '2026-06-14'], '2026-06-14').weeks).toBe(1);
    expect(weekRun(['2026-06-07', '2026-06-08'], '2026-06-08').weeks).toBe(2);
  });
});

describe('club rank', () => {
  it('never calls a club Tour when one shot in four is a shank, however tight the rest', () => {
    const club = (mishitRate: number) => ({ profile: {
      representativeCount: 24, mishitRate, side: { mad: 2, median: 0 }, carry: { mad: 2, median: 150 },
    } }) as unknown as Parameters<typeof rankClub>[0];
    expect(rankClub(club(0)).tier).toBe('Tour');
    expect(rankClub(club(0.27)).tier).not.toBe('Tour');
  });
});
