import { describe, expect, it } from 'vitest';
import type { Shot } from '../schema.js';
import { missPattern } from '../analysis/misses.js';
import { buildClubProfile } from './dispersion.js';
import { markImplausible, markMishits, markUnusable } from './outliers.js';

const WOBBLE = [0, 1, -1, 0.5, -0.5, 1.5, -1.5, 0.8, -0.8, 0.2];
const seven = (i: number, over: Partial<Shot> = {}): Shot => {
  const w = WOBBLE[i % WOBBLE.length]!;
  return {
    id: `s${i}`, club: '7i', sequence: i, flags: [], targetDistance: null,
    clubSpeed: 87 + w * 0.5, ballSpeed: 115 + w, smashFactor: 1.32 + w * 0.01, launchAngle: 18 + w * 0.5,
    carry: 160 + w * 4, side: w * 6, curve: w * 3, spinRate: 6800 + w * 200, impactOffset: null, ...over,
  } as Shot;
};
const top = { carry: 30, ballSpeed: 60, smashFactor: 0.7, launchAngle: 1, spinRate: 1200 };
const fat = { carry: 118, ballSpeed: 98, smashFactor: 1.13, launchAngle: 21 };
const thin = { carry: 122, ballSpeed: 114, smashFactor: 1.31, launchAngle: 8 };
const hook = { carry: 128, side: -38, curve: -45, launchAngle: 11 };
const shank = { carry: 62, ballSpeed: 78, smashFactor: 0.9, side: 45 };

const run = (bad: Partial<Shot>[], n = 12) => {
  const shots = Array.from({ length: n }, (_, i) => seven(i, bad[i] ?? {}));
  markImplausible(shots); markUnusable(shots); markMishits(shots);
  return { shots, p: buildClubProfile('7i', shots) };
};

describe('bad strikes', () => {
  const clean = run([]).p;

  it('never move a number, up to five in twelve', () => {
    for (const kind of [top, fat, thin, shank]) {
      for (let k = 1; k <= 5; k++) {
        const { p, shots } = run(Array(k).fill(kind));
        expect(shots.filter((s) => s.flags.length > 0)).toHaveLength(k);
        expect(Math.abs(p.carry.median - clean.carry.median)).toBeLessThan(4);
        expect(Math.abs(p.spinRate.median - clean.spinRate.median)).toBeLessThan(200);
        expect(p.carry.mad).toBeLessThan(clean.carry.mad * 1.4);
      }
    }
  });

  it('all count in the miss rate, tops and shanks included', () => {
    const { p } = run([top, shank, fat, thin]);
    expect(p.mishitCount).toBe(4);
    expect(p.mishitRate).toBeCloseTo(4 / 12);
  });

  it('are found nowhere in a clean session', () => {
    expect(run([]).shots.every((s) => s.flags.length === 0)).toBe(true);
  });
});

describe('good strikes', () => {
  it('stay in however far off line they go', () => {
    const { shots, p } = run([hook, { side: 41, curve: 30 }, { side: -36, curve: 2 }]);
    expect(shots.every((s) => s.flags.length === 0)).toBe(true);
    expect(p.mishitRate).toBe(0);
    expect(p.side.mad).toBeGreaterThan(run([]).p.side.mad);
  });

  it('leave out a deliberate half swing without calling it a miss', () => {
    const { shots, p } = run([{ clubSpeed: 60, ballSpeed: 79, carry: 100 }]);
    expect(shots[0]!.flags).toEqual(['partial']);
    expect(p.mishitRate).toBe(0);
    expect(p.representativeCount).toBe(11);
  });

  it('judge a shot at a number by its strike, not by its length', () => {
    const { shots } = run([{ targetDistance: 120, carry: 108 }, { targetDistance: 120, carry: 119 }]);
    expect(shots.every((s) => s.flags.length === 0)).toBe(true);
  });
});

describe('miss pattern', () => {
  it('keeps contact apart from direction', () => {
    const m = missPattern(run([top, fat, hook, { side: 30, curve: 25 }, { side: 28, curve: 22 }]).shots)!;
    expect(m).toMatchObject({ total: 12, bad: 2, good: 10, left: 1, right: 2, cause: 'curves' });
  });
  it('says when the miss starts off line rather than curving there', () => {
    expect(missPattern(run([{ side: 30, curve: 1 }, { side: 28, curve: -3 }]).shots)!.cause).toBe('starts');
  });
  it('names a heel strike', () => {
    expect(missPattern(run([{ ...shank, impactOffset: -25 }, { ...shank, impactOffset: -30 }]).shots)!.badKind).toBe('heel');
  });
});
