import type { Club } from '../schema.js';
import { SMASH_CEILING, tourRow, type TourRow, type TourSet } from './tour.js';

/**
 * Comparing an iron to the tour by its loft instead of the number on it.
 *
 * TrackMan's averages say "7-iron" and not how much loft it has. Tour players use
 * about 34 degrees; a players distance 7-iron has 30 to 32, which is most of the
 * way to their 6-iron. The stronger club comes off faster, lower and with less
 * spin however well it is struck, so judged by its number it looks like a fault.
 *
 * So the club's length keeps the number (club speed and attack angle), and what
 * loft decides (smash, launch, spin, landing angle, height and carry) is read off
 * the tour's own table at the player's loft, between the two irons either side.
 *
 * PROVENANCE. TrackMan does not publish the lofts behind its table. These are the
 * Titleist T100 of 2019 to 2023, which Mizuno's tour blades match within a degree.
 * The method was checked against a test that had nothing to do with it: Golf
 * Digest's 2026 robot, 7-irons at 82 mph on a Foresight GCQuad. Between its players
 * irons (about 33 degrees) and players distance irons (about 30.5), spin fell 722
 * rpm and ball speed rose 3.2 mph. This gives about 575 and 2.6 for the same change.
 */
export const TOUR_LOFT: Partial<Record<Club, number>> = {
  '3i': 21, '4i': 24, '5i': 27, '6i': 30, '7i': 34, '8i': 38, '9i': 42, PW: 46,
};
const IRONS = Object.keys(TOUR_LOFT) as Club[];
/** Beyond this a typed loft is a slip, or a club these tables say nothing about. */
const FURTHEST = 9;
/** Yards of carry for one mph of ball speed, down the tour's irons. */
const YARDS_PER_MPH = 1.7;

/** The two irons whose lofts sit either side, and how far between them. */
function between(loft: number, has: (c: Club) => boolean): { a: Club; b: Club; t: number } | null {
  const list = IRONS.filter(has);
  if (list.length < 2) return null;
  let i = list.findIndex((c) => TOUR_LOFT[c]! >= loft);
  // Past either end the last pair's line carries on.
  i = i < 0 ? list.length - 1 : Math.max(1, i);
  const [a, b] = [list[i - 1]!, list[i]!];
  return { a, b, t: (loft - TOUR_LOFT[a]!) / (TOUR_LOFT[b]! - TOUR_LOFT[a]!) };
}

const changes = (club: Club, loft: number | null | undefined): loft is number => {
  const usual = TOUR_LOFT[club];
  return usual !== undefined && typeof loft === 'number' && Number.isFinite(loft)
    && loft !== usual && Math.abs(loft - usual) <= FURTHEST;
};

/** A tour average for this club, as it would read with this much loft on it. */
export function tourRowAt(club: Club, set: TourSet = 'pga', loft?: number | null): TourRow | null {
  const row = tourRow(club, set);
  if (!row || !changes(club, loft)) return row;
  const at = between(loft, (c) => tourRow(c, set) !== null);
  if (!at) return row;
  const [a, b] = [tourRow(at.a, set)!, tourRow(at.b, set)!];
  const read = (key: keyof TourRow) => a[key] + (b[key] - a[key]) * at.t;
  const smashFactor = read('smashFactor');
  const slower = row.clubSpeed / read('clubSpeed');
  return {
    clubSpeed: row.clubSpeed, attackAngle: row.attackAngle, smashFactor,
    launchAngle: read('launchAngle'), spinRate: read('spinRate') * slower,
    apexHeight: read('apexHeight'), landingAngle: read('landingAngle'),
    carry: read('carry') + (row.clubSpeed - read('clubSpeed')) * smashFactor * YARDS_PER_MPH,
  };
}

/** The best smash to expect from this club; a stronger loft gives a higher one. */
export function smashCeiling(club: Club, loft?: number | null): number | undefined {
  const usual = SMASH_CEILING[club];
  if (usual === undefined || !changes(club, loft)) return usual;
  const at = between(loft, (c) => SMASH_CEILING[c] !== undefined);
  return at ? SMASH_CEILING[at.a]! + (SMASH_CEILING[at.b]! - SMASH_CEILING[at.a]!) * at.t : usual;
}

/** Degrees the face is turned left (minus) or right (plus) by a sole that sits off level. */
export const lieTurn = (loft: number, toeDown: number): number => loft * Math.sin((toeDown * Math.PI) / 180);
