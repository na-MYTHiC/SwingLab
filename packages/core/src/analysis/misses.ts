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

export type BadStrike = 'heel' | 'toe' | 'thin' | 'fat';
export type Cause = 'curves' | 'starts';

export interface MissPattern {
  /** Full swings the monitor could read. */
  total: number;
  bad: number;
  /** The commonest kind of bad strike, when half or more are alike and there is evidence for it. */
  badKind: BadStrike | null;
  kinds: Map<BadStrike | 'other', number>;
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

const isBad = (s: Shot) => s.flags.includes('mishit') || s.flags.includes('unusable');

/**
 * What a club's bad strikes have in common.
 *
 * Measured face contact settles it. Without it only a low launch is distinctive;
 * a ball that comes up short off a normal launch could be fat or off the toe, so
 * it is called fat only when contact is known to have been central.
 */
export function badKindOf(shots: Shot[]): BadStrike | null {
  const kinds = badStrikeKinds(shots);
  const bad = [...kinds.values()].reduce((a, n) => a + n, 0);
  const top = [...kinds].filter(([k]) => k !== 'other').sort((a, b) => b[1] - a[1])[0];
  return top && top[1] >= 2 && top[1] * 2 >= bad ? top[0] as BadStrike : null;
}

/** Every bad strike sorted by what went wrong; `other` when the file cannot say. */
export function badStrikeKinds(shots: Shot[]): Map<BadStrike | 'other', number> {
  const real = shots.filter((s) => !s.flags.includes('implausible') && !s.flags.includes('partial'));
  const bad = real.filter(isBad);
  const kinds = new Map<BadStrike | 'other', number>();
  if (!real[0]) return kinds;
  const grass = !['driver', 'putter'].includes(clubFamily(real[0].club));
  const launch = median(pluck(real.filter((s) => !isBad(s)), (s) => s.launchAngle));
  for (const s of bad) {
    const x = s.impactOffset;
    const k: BadStrike | null = x !== null && x <= -12 ? 'heel' : x !== null && x >= 12 ? 'toe'
      : s.launchAngle !== null && s.launchAngle < launch * 0.7 ? 'thin'
        : grass && ((x !== null && Math.abs(x) <= 8) || (s.lowPointDistance !== null && s.lowPointDistance < 0)) ? 'fat' : null;
    kinds.set(k ?? 'other', (kinds.get(k ?? 'other') ?? 0) + 1);
  }
  return kinds;
}

export function missPattern(shots: Shot[]): MissPattern | null {
  const real = shots.filter((s) => !s.flags.includes('implausible') && !s.flags.includes('partial'));
  if (real.length < MIN_TOTAL || !real[0]) return null;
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

  const side = left.length > right.length ? left : right;
  const curved = side.filter((s) => s.curve !== null
    && Math.sign(s.curve) === Math.sign(s.side as number)
    && Math.abs(s.curve) > Math.abs(s.side as number) / 2).length;
  const known = side.filter((s) => s.curve !== null).length;

  return {
    total: real.length, bad: bad.length,
    badKind: badKindOf(shots),
    kinds: badStrikeKinds(shots),
    good: good.length, left: left.length, right: right.length,
    short: byLength ? good.filter(isShort).length : null,
    long: byLength ? good.filter(isLong).length : null,
    on: good.filter((s) => Math.abs(s.side as number) <= window && !isShort(s) && !isLong(s)).length,
    window,
    cause: known < 2 ? null : curved * 2 >= known ? 'curves' : 'starts',
  };
}
