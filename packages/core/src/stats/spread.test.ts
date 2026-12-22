import { describe, expect, it } from 'vitest';
import { mad, spread } from './robust.js';

/** Repeatable normal samples: mulberry32 through Box-Muller. */
function normals(seed: number): () => number {
  let a = seed;
  const u = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
}
const runs = (n: number, f: (v: number[]) => number) => {
  const next = normals(n);
  return Array.from({ length: 4000 }, () => f(Array.from({ length: n }, next)));
};
const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const noise = (v: number[]) => Math.sqrt(avg(v.map((x) => (x - avg(v)) ** 2))) / avg(v);

describe('spread', () => {
  it('is right on average at the sizes a session has', () => {
    for (const n of [6, 8, 10, 15, 30]) expect(Math.abs(avg(runs(n, spread)) - 1), `${n} shots`).toBeLessThan(0.04);
  });
  it('is steadier than the median absolute deviation at ten balls', () => {
    expect(noise(runs(10, spread))).toBeLessThan(noise(runs(10, mad)) * 0.8);
  });
  it('ignores one wild shot', () => {
    const v = [-6, -4, -3, -1, 0, 1, 2, 4, 5];
    expect(spread([...v, 70]) / spread(v)).toBeLessThan(1.15);
  });
  it('sees a two-way miss', () => {
    const v = [10, -10, 10, -10, 10, -10, 10, -10];
    expect(spread(v)).toBeGreaterThan(9);
  });
  it('scales with the data and is zero only when nothing moves', () => {
    const v = [1, 4, 6, 9, 13];
    expect(spread(v.map((x) => x * 3))).toBeCloseTo(spread(v) * 3, 9);
    expect(spread([5, 5, 5])).toBe(0);
  });
});
