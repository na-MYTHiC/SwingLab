import { lieTurn, type Club, type ShotSession } from '@swinglab/core';

/**
 * The irons in this player's bag.
 *
 * A TrackMan file says "7-iron" and nothing about it, and a 7-iron can be anything
 * from 27 to 35 degrees. The set is chosen once, kept on the phone, and put onto
 * the shots as they are read, so every target follows the club actually swung.
 */
export interface Gear {
  /** Name of the set, as picked from the list. */
  set: string;
  lofts: Partial<Record<Club, number>>;
  /** Degrees the lies are bent from standard, + is upright. */
  upright: number;
}

export const IRONS: Club[] = ['4i', '5i', '6i', '7i', '8i', '9i', 'PW'];

/*
 * Stock lofts, 4-iron to pitching wedge. Named sets are from the makers' published
 * figures as listed by GolfSource, LoftChart, Express Golf and Takomo; the plain
 * kinds are GolfLens's 2026 averages, rounded to half a degree.
 */
export const SETS: { kind: string; sets: Record<string, number[]> }[] = [
  { kind: 'By type', sets: {
    'Blade or tour iron': [23, 26, 29.5, 33.5, 37.5, 41.5, 45.5],
    'Players iron': [22.5, 25.5, 29, 33, 37, 41, 45.5],
    'Players distance': [20.5, 23.5, 27, 30.5, 34.5, 39, 43.5],
    'Game improvement': [19.5, 22, 25.5, 28.5, 33, 37.5, 42.5],
  } },
  { kind: 'By name', sets: {
    'Callaway Apex CB': [23, 26, 30, 34, 38, 42, 46],
    'Cobra King Tec': [21, 23, 26, 29.5, 34, 39, 44],
    'Mizuno JPX925 Forged': [21, 24, 27, 30, 34, 38, 43],
    'Mizuno Pro M-13': [22, 25, 28, 32, 36, 40, 44],
    'Mizuno Pro M-15': [20, 23, 26, 29, 33, 38, 43],
    'Mizuno Pro S-1': [24, 27, 30, 34, 38, 42, 46],
    'Ping G440': [19, 22, 25.5, 29, 33, 37, 42],
    'Ping i540': [19, 22, 25.5, 29, 33, 37, 42],
    'Takomo 101': [20.5, 23, 26, 30, 34, 39, 44],
    'Takomo 101T': [22, 25, 28, 32, 36, 41, 46],
    'Takomo 201': [22, 25, 28, 32, 36, 41, 46],
    'Takomo 201 MKII': [22, 25, 28, 31, 36, 41, 46],
    'Takomo 301': [23, 26, 30, 34, 38, 42, 47],
    'TaylorMade P770': [22, 25.5, 29, 33, 37, 41, 45],
    'TaylorMade P790 (2025)': [20, 23, 26.5, 30, 34, 39, 44],
    'Titleist 620 MB': [24, 27, 31, 35, 39, 43, 47],
    'Titleist T100 (2019 to 2023)': [24, 27, 30, 34, 38, 42, 46],
    'Titleist T100 (2025)': [23, 26, 29, 33, 37, 41, 45],
    'Titleist T150 (2025)': [22, 25, 28, 32, 36, 40, 44],
    'Titleist T250': [22, 24, 27, 30.5, 34.5, 38.5, 43],
  } },
];

export function gearFor(name: string, upright = 0): Gear | null {
  const lofts = SETS.map((k) => k.sets[name]).find(Boolean);
  return lofts ? { set: name, lofts: Object.fromEntries(IRONS.map((c, i) => [c, lofts[i]!])), upright } : null;
}

const KEY = 'swinglab.gear.v1';
export function readGear(v: unknown): Gear | null {
  const g = v as Gear | null;
  if (!g || typeof g !== 'object' || typeof g.set !== 'string' || !g.lofts || typeof g.lofts !== 'object') return null;
  const lofts = Object.fromEntries(IRONS.flatMap((c) => (Number.isFinite(g.lofts[c]) ? [[c, g.lofts[c]!]] : [])));
  return { set: g.set, lofts, upright: Number.isFinite(g.upright) ? g.upright : 0 };
}
export function loadGear(): Gear | null {
  try { return readGear(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return null; }
}
export function saveGear(g: Gear | null): void {
  try { if (g) localStorage.setItem(KEY, JSON.stringify(g)); else localStorage.removeItem(KEY); } catch { /* asks again next time */ }
}

/** The same session, with each iron carrying its real loft. The saved one is not touched. */
export function withGear(s: ShotSession, g: Gear | null): ShotSession {
  if (!g) return s;
  return { ...s, shots: s.shots.map((x) => (g.lofts[x.club] === undefined ? x : { ...x, loft: g.lofts[x.club]! })) };
}

/** Standard lie: 62.5 degrees for a 7-iron and half a degree more each club shorter. */
const lieOf = (club: Club): number | null => {
  const i = IRONS.indexOf(club);
  return i < 0 ? null : 61 + i * 0.5;
};
export const bent = (upright: number): string =>
  upright === 0 ? 'standard lie' : `${Math.abs(upright)}° ${upright > 0 ? 'upright' : 'flat'}`;

/**
 * Whether the lie these irons are bent to matches how they arrive at the ball.
 *
 * TrackMan's Dynamic Lie is the shaft's angle to the ground at impact. Lower than
 * the club is built for and the toe is in the air, which turns the face left;
 * higher and the heel is, which turns it right.
 */
export function lieFit(club: Club, dynamicLie: number[], carry: number, g: Gear | null): string {
  const standard = lieOf(club);
  const loft = g?.lofts[club];
  const v = dynamicLie.filter(Number.isFinite).sort((a, b) => a - b);
  if (!g || standard === null || loft === undefined || v.length < 8) return '';
  const now = (v[(v.length - 1) >> 1]! + v[v.length >> 1]!) / 2;
  const built = standard + g.upright;
  const turn = lieTurn(loft, now - built);
  const facts = `You bring it in at ${Math.round(now)}° and it is built for ${built}°.`;
  const yards = Math.round(Math.abs(Math.tan((turn * Math.PI) / 180) * carry));
  if (Math.abs(now - built) < 2 || yards < 3) return `${facts} That fits, so a left or right miss is not coming from the lie.`;
  return `${facts} That turns the face about ${Math.abs(turn).toFixed(1)}° ${turn > 0 ? 'right' : 'left'}, worth about ${yards} yards. A club fitter can check it in a few minutes.`;
}
