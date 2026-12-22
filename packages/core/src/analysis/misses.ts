import type { Shot } from '../schema.js';
import { clubFamily } from '../clubs.js';
import { median, pluck } from '../stats/robust.js';

/**
 * How a club misses.
 *
 * Two kinds, kept apart because they are fixed differently. A bad strike is a
 * contact problem and its direction is an accident. A good strike that finishes
 * off line is a pattern, and the way it got there says what caused it.
 */

export type BadStrike = 'heel' | 'toe' | 'thin' | 'other';
export type Cause = 'curves' | 'starts';

export interface MissPattern {
  /** Full swings the monitor could read. */
  total: number;
  bad: number;
  /** The commonest kind of bad strike, when half or more are alike. */
  badKind: BadStrike | null;
  good: number;
  /** Of the good strikes: how many missed the window each way. */
  left: number;
  right: number;
  /** Null when length is not the point, as off the tee. */
  short: number | null;
  long: number | null;
  /** Good strikes that finished inside the window. */
  on: number;
  /** Half-width of the window, in yards. */
  window: number;
  /** Whether the commoner side miss starts there or curves there. */
  cause: Cause | null;
}

/** Seven per cent of the shot: a green from 150, a fairway from the tee. */
const WINDOW = 0.07;
const MIN_TOTAL = 6;

export function missPattern(shots: Shot[]): MissPattern | null {
  const real = shots.filter((s) => !s.flags.includes('implausible') && !s.flags.includes('partial'));
  if (real.length < MIN_TOTAL || !real[0]) return null;
  const isBad = (s: Shot) => s.flags.includes('mishit') || s.flags.includes('unusable');
  const bad = real.filter(isBad);
  const good = real.filter((s) => !isBad(s) && s.side !== null && s.carry !== null);
  if (good.length === 0) return null;

  const typical = median(pluck(good, (s) => s.carry));
  const window = Math.max(4, Math.round(typical * WINDOW));
  const left = good.filter((s) => (s.side as number) < -window);
  const right = good.filter((s) => (s.side as number) > window);
  const byLength = !['driver', 'wood'].includes(clubFamily(real[0].club));
  const over = (s: Shot) => (s.carry as number) - (s.targetDistance ?? typical);
  const lengthWindow = (s: Shot) => Math.max(4, (s.targetDistance ?? typical) * WINDOW);
  const isShort = (s: Shot) => byLength && over(s) < -lengthWindow(s);
  const isLong = (s: Shot) => byLength && over(s) > lengthWindow(s);

  const launch = median(pluck(good, (s) => s.launchAngle));
  const kinds = new Map<BadStrike, number>();
  for (const s of bad) {
    const k: BadStrike = s.impactOffset !== null && s.impactOffset <= -12 ? 'heel'
      : s.impactOffset !== null && s.impactOffset >= 12 ? 'toe'
        : s.launchAngle !== null && s.launchAngle < launch * 0.7 ? 'thin' : 'other';
    kinds.set(k, (kinds.get(k) ?? 0) + 1);
  }
  const top = [...kinds].sort((a, b) => b[1] - a[1])[0];

  const side = left.length > right.length ? left : right;
  const curved = side.filter((s) => s.curve !== null
    && Math.sign(s.curve) === Math.sign(s.side as number)
    && Math.abs(s.curve) > Math.abs(s.side as number) / 2).length;
  const known = side.filter((s) => s.curve !== null).length;

  return {
    total: real.length, bad: bad.length,
    badKind: top && bad.length >= 2 && top[0] !== 'other' && top[1] * 2 >= bad.length ? top[0] : null,
    good: good.length, left: left.length, right: right.length,
    short: byLength ? good.filter(isShort).length : null,
    long: byLength ? good.filter(isLong).length : null,
    on: good.filter((s) => Math.abs(s.side as number) <= window && !isShort(s) && !isLong(s)).length,
    window,
    cause: known < 2 ? null : curved * 2 >= known ? 'curves' : 'starts',
  };
}
