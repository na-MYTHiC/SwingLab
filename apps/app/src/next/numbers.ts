import type { ClubProfile, Conditions, Shot } from '@swinglab/core';
import { tourLines } from '../coach.js';
import { idealsFor } from '../golf.js';

/** The dozen numbers worth reading, out of the fifty in the file. */
export type Key = 'carry' | 'side' | 'smashFactor' | 'ballSpeed' | 'clubSpeed' | 'launchAngle' | 'spinRate' | 'apexHeight' | 'landingAngle' | 'attackAngle' | 'clubPath' | 'faceToPath';
export interface Metric { key: Key; label: string; unit: string; dp: number; words?: [string, string]; what: string }

export const METRICS: Metric[] = [
  { key: 'carry', label: 'Carry', unit: 'yds', dp: 0, what: 'How far it flew before landing.' },
  { key: 'side', label: 'Finish', unit: 'yds', dp: 0, words: ['left', 'right'], what: 'How far from the target line it came down.' },
  { key: 'smashFactor', label: 'Smash', unit: '', dp: 2, what: 'Ball speed for each mph of club speed. It is the cleanest measure of strike.' },
  { key: 'ballSpeed', label: 'Ball speed', unit: 'mph', dp: 0, what: 'The biggest part of distance.' },
  { key: 'clubSpeed', label: 'Club speed', unit: 'mph', dp: 0, what: 'How fast the head was moving. Steady matters more than fast.' },
  { key: 'launchAngle', label: 'Launch', unit: '°', dp: 1, what: 'How steeply it left the face. Loft at impact decides most of it.' },
  { key: 'spinRate', label: 'Spin', unit: 'rpm', dp: 0, what: 'Backspin. It holds the ball up and stops it on a green.' },
  { key: 'apexHeight', label: 'Height', unit: 'ft', dp: 0, what: 'The top of the flight.' },
  { key: 'landingAngle', label: 'Landing', unit: '°', dp: 0, what: 'How steeply it came down. TrackMan recommends 45° or more into a green.' },
  { key: 'attackAngle', label: 'Attack', unit: '°', dp: 1, words: ['down', 'up'], what: 'Whether the club was moving down or up at the ball.' },
  { key: 'clubPath', label: 'Path', unit: '°', dp: 1, words: ['out to in', 'in to out'], what: 'Which way the club was traveling through the ball.' },
  { key: 'faceToPath', label: 'Face to path', unit: '°', dp: 1, words: ['closed', 'open'], what: 'This is what curves the ball. Closed draws it, open fades it.' },
];

export interface Band { lo: number; hi: number; /** More is never worse, so only the bottom is a real edge. */ open?: boolean }
/** Where each number should be for this club at this speed and loft. */
export function bandsFor(p: ClubProfile, air: Conditions): Partial<Record<Key, Band>> {
  const out: Partial<Record<Key, Band>> = {};
  for (const i of idealsFor(p, air)) {
    if (i.key === 'offLine') out.side = { lo: i.lo, hi: i.hi };
    else if (METRICS.some((m) => m.key === i.key)) out[i.key as Key] = { lo: i.lo, hi: i.hi };
  }
  for (const l of tourLines(p, air)) {
    if (l.yours === null) continue;
    if (l.key === 'carry' || l.key === 'ballSpeed') out[l.key] = { lo: l.yours * 0.95, hi: Infinity, open: true };
    if (l.key === 'apexHeight') out.apexHeight = { lo: l.yours * 0.85, hi: p.club === 'Dr' ? l.yours * 1.15 : Infinity, open: p.club !== 'Dr' };
    if (l.key === 'landingAngle') out.landingAngle = { lo: Math.min(l.yours - 6, 45), hi: p.club === 'Dr' ? l.yours + 6 : Infinity, open: p.club !== 'Dr' };
  }
  if (out.smashFactor) out.smashFactor = { lo: out.smashFactor.lo, hi: Infinity, open: true };
  return out;
}

export const show = (m: Metric, v: number | null): string => {
  if (v === null || !Number.isFinite(v)) return '–';
  const n = m.words ? Math.abs(v) : v;
  return n.toLocaleString('en-US', { minimumFractionDigits: m.dp, maximumFractionDigits: m.dp });
};
export const word = (m: Metric, v: number | null): string => {
  if (v === null || !Number.isFinite(v)) return '';
  if (!m.words) return m.unit;
  const zero = Number(Math.abs(v).toFixed(m.dp)) === 0;
  return `${m.unit === '°' ? '°' : m.unit} ${zero ? 'straight' : v < 0 ? m.words[0] : m.words[1]}`.trim();
};
export const inBand = (v: number | null, b: Band | undefined): boolean | null =>
  (v === null || !Number.isFinite(v) || !b ? null : v >= b.lo && v <= b.hi);
export const good = (s: Shot) => s.flags.length === 0;
export const median = (v: (number | null)[]): number => {
  const a = v.filter((x): x is number => x !== null && Number.isFinite(x)).sort((p, q) => p - q);
  return a.length ? (a[(a.length - 1) >> 1]! + a[a.length >> 1]!) / 2 : NaN;
};
