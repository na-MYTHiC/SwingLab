import type { Club, Shot } from '../schema.js';
import { compareClubs } from '../clubs.js';
import { percentile, pluck, summarise, type Summary } from './robust.js';
import { badKindOf, type BadStrike } from '../analysis/misses.js';
import { representative, usable } from './outliers.js';

/**
 * Per-club aggregates — the input to every diagnosis rule and every chart.
 *
 * Computed once per session (or per rolling window) so that rules do not each
 * re-derive the same medians from raw shots.
 */
export interface ClubProfile {
  club: Club;
  /** The player's own loft for it, when they have said. */
  loft?: number | null;
  /** Shots after implausible rows are dropped, mishits included. */
  shotCount: number;
  /** Shots the medians below are computed from. */
  representativeCount: number;
  mishitCount: number;
  mishitRate: number;
  /**
   * How many distinct target distances this club was hit to.
   *
   * In a Combine or a Test Center ladder the same wedge is played to 60, 70,
   * 80 and 90 yards on purpose. Its carry *should* vary, and any rule that
   * reads raw carry spread as inconsistency will report a fault where the
   * player was doing exactly what the mode asked. Rules check this before
   * judging distance control.
   */
  distinctTargets: number;

  clubSpeed: Summary;
  attackAngle: Summary;
  clubPath: Summary;
  faceAngle: Summary;
  faceToPath: Summary;
  dynamicLoft: Summary;
  spinLoft: Summary;
  lowPointDistance: Summary;
  impactOffset: Summary;
  impactHeight: Summary;

  ballSpeed: Summary;
  smashFactor: Summary;
  launchAngle: Summary;
  launchDirection: Summary;
  spinRate: Summary;
  spinAxis: Summary;

  carry: Summary;
  /**
   * Signed carry error against the shot's own target, in yards.
   *
   * The meaningful distance number whenever a club was played to more than
   * one target. Raw carry spread across a Combine's 60- and 70-yard targets
   * describes the protocol; the error against each target describes the
   * player.
   */
  carryError: Summary;
  total: Summary;
  side: Summary;
  curve: Summary;
  apexHeight: Summary;
  landingAngle: Summary;

  /** Two-sigma dispersion ellipse in yards, from carry and side. */
  dispersion: DispersionEllipse | null;
  /** Where the shots actually fell, without assuming a bell curve. */
  containment: Containment | null;
  /**
   * Share of shots whose spin the launch monitor actually measured, rather
   * than modelled from the rest of the flight.
   *
   * Null when the export does not say. The real test file reads 0.04 — two
   * measured shots out of forty-five — which means every spin finding in that
   * session rests on a model, and the app said so in a footnote while
   * weighting it exactly as heavily as a measured one.
   */
  spinMeasuredShare: number | null;
  /** Average share of a normal carry that a bad strike loses, 0 to 1. */
  mishitLoss: number;
  /** What the bad strikes have in common. */
  badKind: BadStrike | null;
  /** What moves the numbers that vary, so practice goes to the cause. */
  why: Why;
}

export interface Why {
  /** What the long and short ones follow: contact, effort, or loft. */
  distance: 'strike' | 'speed' | 'loft' | null;
  /** Whether the width comes from where shots start or how they curve. */
  side: 'start' | 'curve' | null;
  /**
   * How much of the spread would go if one thing stopped varying, 0 to 1,
   * from how closely the two move together in these shots. Null when unmeasured.
   */
  shares: { strikeSide: number | null; strikeDepth: number | null; faceSide: number | null; loftDepth: number | null };
}

/** Spread left when a share of the variance goes, less what so few shots would show by luck. */
const goes = (x: { r2: number } | null, n: number): number | null =>
  (x === null ? null : 1 - Math.sqrt(1 - Math.max(0, Math.min(0.99, 1 - ((1 - x.r2) * (n - 1)) / (n - 2)))));

const WHY_MIN = 10;

/** Share of one number's variation that another accounts for. */
function shared(shots: Shot[], a: (s: Shot) => number | null, b: (s: Shot) => number | null): { r2: number; slope: number } | null {
  const both = shots.map((s) => [a(s), b(s)]).filter((x): x is [number, number] => x[0] !== null && x[1] !== null);
  if (both.length < WHY_MIN) return null;
  const mean = (i: 0 | 1) => both.reduce((sum, x) => sum + x[i], 0) / both.length;
  const [ma, mb] = [mean(0), mean(1)];
  let ab = 0; let aa = 0; let bb = 0;
  for (const [x, y] of both) { ab += (x - ma) * (y - mb); aa += (x - ma) ** 2; bb += (y - mb) ** 2; }
  return aa > 0 && bb > 0 ? { r2: (ab * ab) / (aa * bb), slope: ab / bb } : null;
}

function whyOf(shots: Shot[]): Why {
  const free = shots.filter((s) => (s.targetDistance ?? null) === null);
  const by = ([
    ['strike', shared(free, (s) => s.carry, (s) => s.smashFactor)],
    ['speed', shared(free, (s) => s.carry, (s) => s.clubSpeed)],
    ['loft', shared(free, (s) => s.carry, (s) => s.launchAngle)],
  ] as const)
    // Faster or better struck has to mean further, or it is not the reason.
    .filter(([k, x]) => x !== null && x.r2 >= 0.3 && (k === 'loft' || x.slope > 0))
    .sort((a, b) => b[1]!.r2 - a[1]!.r2)[0];
  // side = start + curve, so the curve's share is its covariance with the total.
  const curve = shared(shots, (s) => s.curve, (s) => s.side);
  const n = shots.length;
  const smash = shared(free, (s) => s.carry, (s) => s.smashFactor);
  return {
    distance: by?.[0] ?? null,
    side: curve === null ? null : curve.slope >= 0.5 ? 'curve' : 'start',
    shares: {
      strikeSide: goes(shared(shots, (s) => s.side, (s) => s.impactOffset), n),
      strikeDepth: goes(smash && smash.slope > 0 ? smash : null, free.length),
      faceSide: goes(shared(shots, (s) => s.side, (s) => s.faceAngle), n),
      loftDepth: goes(shared(free, (s) => s.carry, (s) => s.launchAngle), free.length),
    },
  };
}

/**
 * Containment radii, measured rather than modelled.
 *
 * The ellipse assumes the pattern is normal in both axes. Real ones often are
 * not: a player can be tight for forty shots and have three that went
 * somewhere else entirely, and a standard deviation quietly averages that into
 * "moderately wide" when the truth is "tight, with three disasters". Sorting
 * the actual distances from the centre and reading off the 50th, 75th and 90th
 * shows the shape of the tail instead of hiding it.
 *
 * These are also the right unit for a practice target. "Get 75% of them inside
 * 11 yards" is something a player can count on the screen in front of them;
 * "reduce your standard deviation" is not.
 */
export interface Containment {
  /** Radius from the pattern centre holding this share of shots, in yards. */
  p50: number;
  p75: number;
  p90: number;
  /** Half-width sideways at 75%, ignoring distance error. */
  side75: number;
  /** Half-depth for distance at 75%, ignoring direction. */
  depth75: number;
  /** How many shots the radii were measured from. */
  n: number;
}

export interface DispersionEllipse {
  /** Median carry, yards. */
  centreCarry: number;
  /** Median side offset, yards; + is right. */
  centreSide: number;
  /** Depth of the pattern (long/short), yards, ~95% of shots. */
  depth: number;
  /** Width of the pattern (left/right), yards, ~95% of shots. */
  width: number;
}

export function buildClubProfile(club: Club, shots: Shot[]): ClubProfile {
  // Every attempt at a full shot, tops and shanks included: leaving the worst
  // ones out of the rate hid them from the one number they belong in.
  const all = shots.filter((x) => !x.flags.includes('implausible') && !x.flags.includes('partial'));
  const rep = representative(shots);
  const mishits = all.length - rep.length;

  const s = (get: (shot: Shot) => number | null) => summarise(pluck(rep, get));

  const met = usable(shots);
  const struck = (get: (shot: Shot) => number | null) => summarise(pluck(met, get));

  const targets = new Set(
    all
      .map((shot) => shot.targetDistance)
      .filter((t): t is number => t !== null)
      .map((t) => Math.round(t / 5) * 5),
  );

  const carry = s((x) => x.carry);
  const side = s((x) => x.side);
  const carryError = summarise(
    rep
      .filter((shot) => shot.carry !== null && shot.targetDistance !== null)
      .map((shot) => (shot.carry as number) - (shot.targetDistance as number)),
  );

  return {
    club,
    loft: shots[0]?.loft ?? null,
    shotCount: all.length,
    representativeCount: rep.length,
    mishitCount: mishits,
    mishitRate: all.length === 0 ? 0 : mishits / all.length,
    distinctTargets: targets.size,

    clubSpeed: s((x) => x.clubSpeed),
    attackAngle: s((x) => x.attackAngle),
    clubPath: s((x) => x.clubPath),
    faceAngle: s((x) => x.faceAngle),
    faceToPath: s((x) => x.faceToPath),
    dynamicLoft: s((x) => x.dynamicLoft),
    spinLoft: s((x) => x.spinLoft),
    lowPointDistance: s((x) => x.lowPointDistance),
    // Where the ball met the face is the miss itself. Leaving the poor strikes out
    // of it would hide the very scatter being looked for.
    impactOffset: struck((x) => x.impactOffset),
    impactHeight: struck((x) => x.impactHeight),

    ballSpeed: s((x) => x.ballSpeed),
    smashFactor: s((x) => x.smashFactor),
    launchAngle: s((x) => x.launchAngle),
    launchDirection: s((x) => x.launchDirection),
    spinRate: s((x) => x.spinRate),
    spinAxis: s((x) => x.spinAxis),

    carry,
    carryError,
    total: s((x) => x.total),
    side,
    curve: s((x) => x.curve),
    apexHeight: s((x) => x.apexHeight),
    landingAngle: s((x) => x.landingAngle),

    dispersion: buildEllipse(carry, side),
    containment: buildContainment(rep, carry, side),
    spinMeasuredShare: measuredShare(rep),
    mishitLoss: lossOf(all.filter((x) => !rep.includes(x)), carry.median),
    badKind: badKindOf(shots),
    why: whyOf(rep),
  };
}

function lossOf(bad: Shot[], normal: number): number {
  if (bad.length === 0 || !(normal > 0)) return 0;
  // A top the radar gave up on went nowhere.
  const each = bad.map((s) => Math.max(0, Math.min(1, 1 - (s.carry ?? 0) / (s.targetDistance ?? normal))));
  // A shank keeps some distance and is still a lost shot.
  return bad.reduce((sum, s, i) => sum + (s.flags.includes('unusable') ? 1 : each[i]!), 0) / bad.length;
}

function measuredShare(shots: Shot[]): number | null {
  const known = shots.filter((s) => s.spinMeasured !== null);
  if (known.length === 0) return null;
  return known.filter((s) => s.spinMeasured === true).length / known.length;
}

function buildContainment(shots: Shot[], carry: Summary, side: Summary): Containment | null {
  if (!Number.isFinite(carry.median) || !Number.isFinite(side.median)) return null;

  const points = shots
    .filter((s) => s.carry !== null && s.side !== null)
    .map((s) => ({
      dx: (s.side as number) - side.median,
      dy: (s.carry as number) - carry.median,
    }));
  if (points.length < 6) return null;

  const radii = points.map((p) => Math.hypot(p.dx, p.dy)).sort((a, b) => a - b);
  const sides = points.map((p) => Math.abs(p.dx)).sort((a, b) => a - b);
  const depths = points.map((p) => Math.abs(p.dy)).sort((a, b) => a - b);

  return {
    p50: percentile(radii, 0.5),
    p75: percentile(radii, 0.75),
    p90: percentile(radii, 0.9),
    side75: percentile(sides, 0.75),
    depth75: percentile(depths, 0.75),
    n: points.length,
  };
}

function buildEllipse(carry: Summary, side: Summary): DispersionEllipse | null {
  if (carry.n < 3 || side.n < 3) return null;
  if (!Number.isFinite(carry.median) || !Number.isFinite(side.median)) return null;
  return {
    centreCarry: carry.median,
    centreSide: side.median,
    depth: 4 * carry.mad,
    width: 4 * side.mad,
  };
}

/** Build one profile per club present, in long-to-short order. */
export function buildClubProfiles(shots: Shot[]): ClubProfile[] {
  const byClub = new Map<Club, Shot[]>();
  for (const shot of shots) {
    const list = byClub.get(shot.club) ?? [];
    list.push(shot);
    byClub.set(shot.club, list);
  }
  return [...byClub.entries()]
    .map(([club, group]) => buildClubProfile(club, group))
    .sort((a, b) => compareClubs(a.club, b.club));
}
