import type { ClubProfile } from '../stats/dispersion.js';
import type { StrikeBreakdown } from '../analysis/strike.js';
import {
  handicapFromPattern, radialPercent, skillBand, SCALE_FLOOR_HANDICAP,
} from '../benchmarks/skill.js';

/**
 * An estimated handicap from ball-striking data.
 *
 * WHAT THIS IS, AND MORE IMPORTANTLY WHAT IT IS NOT. A handicap is a scoring
 * measure, and a large share of scoring happens inside 100 yards — chipping,
 * bunkers and putting, none of which a range session can see. Course
 * management, nerve and the ability to avoid one blow-up hole are invisible
 * here too.
 *
 * So this estimates *the handicap a player's ball-striking would support*,
 * assuming an ordinary short game. Someone with a sharp short game will play
 * better than this; someone who three-putts will play worse. It is reported
 * as a range rather than a number, and it says out loud what it cannot see.
 *
 * The scale itself lives in `benchmarks/skill.ts`, together with the published
 * data behind it and an honest note about where two credible datasets
 * disagree. It is deliberately shared with the Dispersion score so that the
 * two numbers on screen are two views of one measurement rather than two
 * independent guesses — an earlier version had them separate and showed
 * "Dispersion 0/100" directly above "handicap 7-12".
 *
 * BOTH AXES COUNT. Proximity is radial: a shot twenty yards short costs what a
 * shot twenty yards left costs. Judging a player on lateral spread alone
 * flatters someone who sprays it a consistent distance and punishes someone
 * whose only fault is distance control, so the estimate uses the two spreads
 * together.
 */

/**
 * "-2 to 8" reads as a typo; a plus handicap is written "+2". Say the range in the
 * form golfers use, with "to" where either end is a plus handicap.
 */
export function handicapRangeText(low: number, high: number): string {
  const fmt = (n: number) => (Math.round(n) < 0 ? `+${Math.abs(Math.round(n))}` : String(Math.round(n)));
  return Math.round(low) < 0 || Math.round(high) < 0 ? `${fmt(low)} to ${fmt(high)}` : `${fmt(low)}\u2013${fmt(high)}`;
}

export interface HandicapEstimate {
  /** Midpoint of the estimate. */
  estimate: number;
  /** Honest bounds — the model is not precise enough for a single number. */
  low: number;
  high: number;
  /** What the estimate is built from. */
  basis: {
    club: string;
    /** Mean distance from the centre of the pattern, as % of carry. */
    radialPercent: number;
    /** Lateral 95% width in yards. */
    widthYards: number;
    /** Carry spread (one sigma) in yards. */
    carrySigma: number;
    strikeQuality: number;
  };
  /** How much to trust it. */
  confidence: 'low' | 'medium' | 'high';
  headline: string;
  band: string;
  caveat: string;
}

/**
 * Across the bag, not just the most-hit club.
 *
 * Every session-level number used to come from whichever club had the most
 * shots, so a bag session was graded on its 7-iron and the driver might as
 * well not have been hit. Each club's pattern is expressed as a share of its
 * own carry, so they are directly comparable and can be averaged — weighted by
 * shots, because a club hit six times should not outvote one hit thirty.
 *
 * Falls back to the single-club behaviour when there is only one club, which
 * is the common case and gives exactly the same answer.
 */
/** Below this carry the proximity scale stops being comparable across clubs. */
const MIN_CARRY_FOR_ESTIMATE = 100;

export function estimateHandicapAcrossBag(
  profiles: ClubProfile[],
  strike: StrikeBreakdown,
  blowUpRate: number | null = null,
): HandicapEstimate | null {
  /*
   * Full-swing clubs only. The scale is anchored to tour proximity at 100-200
   * yards; as a share of distance a tour wedge from 60 yards finishes much
   * further out than a tour 7-iron does (about 9% against 6%), so a wedge
   * pattern reads many strokes worse at the same real skill.
   */
  const usable = profiles.filter(
    (p) => p.representativeCount >= 10 && p.carry.median >= MIN_CARRY_FOR_ESTIMATE,
  );
  if (usable.length === 0) return null;
  if (usable.length === 1) return estimateHandicap(usable[0] as ClubProfile, strike, blowUpRate);

  const parts = usable
    .map((p) => ({ profile: p, estimate: estimateHandicap(p, strike, blowUpRate) }))
    .filter((x): x is { profile: ClubProfile; estimate: HandicapEstimate } => x.estimate !== null);
  if (parts.length === 0) return null;

  const weight = parts.reduce((sum, x) => sum + x.profile.representativeCount, 0);
  const mean = (read: (x: (typeof parts)[number]) => number) =>
    parts.reduce((sum, x) => sum + read(x) * x.profile.representativeCount, 0) / weight;

  const estimate = mean((x) => x.estimate.estimate);
  const shots = parts.reduce((sum, x) => sum + x.profile.representativeCount, 0);
  // Wide on purpose: the two datasets behind the scale disagree by about a factor of two.
  const spreadBand = shots >= 45 ? 4 : shots >= 30 ? 5 : 6;
  const clubs = parts.map((x) => x.profile.club).join(', ');

  return {
    estimate: Math.round(estimate * 10) / 10,
    low: Math.round((estimate - spreadBand) * 10) / 10,
    high: Math.round((estimate + spreadBand) * 10) / 10,
    basis: {
      club: clubs,
      radialPercent: mean((x) => x.estimate.basis.radialPercent),
      widthYards: mean((x) => x.estimate.basis.widthYards),
      carrySigma: mean((x) => x.estimate.basis.carrySigma),
      strikeQuality: strike.qualityShare,
    },
    // More clubs is a better sample of a player than more shots with one club.
    // Never 'high': a launch monitor session cannot see the short game, and the scale is a model.
    confidence: shots >= 25 ? 'medium' : 'low',
    band: skillBand(estimate),
    headline: estimate <= 0
      ? 'Your ball-striking is at scratch level or better'
      : `Your ball-striking supports roughly a ${handicapRangeText(estimate - spreadBand, estimate + spreadBand)} handicap`,
    caveat:
      `Averaged across ${parts.length} clubs (${clubs}), weighted by how many shots you hit with ` +
      `each. Ball-striking only — a large share of scoring happens inside 100 yards and none of ` +
      `it shows up on a range. Treat the range as a rough guide, not a rating.`,
  };
}

/** Full swings in a round where a duff costs a stroke: tee shots and approaches. */
const FULL_SWINGS_PER_ROUND = 34;
/** Everybody has a few, and the scale's own players did too. */
const USUAL_BLOW_UPS = 0.03;
/** Better than any pattern worth believing; tighter than this is a small sample. */
const BEST = -6;
/** What one of them costs when it does not come off. */
const STROKES_PER_BLOW_UP = 0.75;

/**
 * Say what went into the number, in the order a player would ask.
 *
 * Built as a sentence at a time rather than one template, because the aim
 * clause only makes sense when there is an aim error worth naming and the
 * duff clause only when something was duffed.
 */
function buildCaveat(
  profile: ClubProfile,
  pct: number,
  biasSide: number,
  blowUpRate: number | null,
): string {
  const parts = [
    `Your ${profile.club} finishes an average of ${pct.toFixed(1)}% of its carry from the ` +
    `target; a tour player is nearer 5.8%.`,
  ];
  if (Math.abs(biasSide) >= 4) {
    parts.push(
      `That counts the ${Math.abs(biasSide).toFixed(0)} yards your pattern sits ` +
      `${biasSide > 0 ? 'right' : 'left'} of the line, because the tour figure counts theirs ` +
      `too. It is also the cheapest of these to fix — see the yardage book.`,
    );
  }
  if (blowUpRate !== null && blowUpRate > 0.02) {
    parts.push(
      `${(blowUpRate * 100).toFixed(1)}% of the session was lost to bad strikes, which the ` +
      `pattern cannot see and a scorecard certainly can.`,
    );
  }
  parts.push(
    'Ball-striking only — a large share of scoring happens inside 100 yards and none of it shows ' +
    'up on a range, so a sharp short game plays better than this and a shaky one plays worse.',
  );
  return parts.join(' ');
}

export function estimateHandicap(
  profile: ClubProfile | null,
  strike: StrikeBreakdown,
  blowUpRate: number | null = null,
): HandicapEstimate | null {
  if (!profile) return null;

  const carry = profile.carry.median;
  if (Number.isFinite(carry) && carry < MIN_CARRY_FOR_ESTIMATE) return null;
  const sigmaSide = profile.side.mad;
  const sigmaCarry = profile.carry.mad;
  if (!Number.isFinite(carry) || carry <= 0) return null;
  if (!Number.isFinite(sigmaSide) && !Number.isFinite(sigmaCarry)) return null;

  const shots = profile.representativeCount;
  if (shots < 10) return null;

  /*
   * The pattern as the benchmark measures it: distance from the target line,
   * bias included. `side` is signed against the target line the launch
   * monitor was set up on, so its median is the aim error directly.
   */
  const biasSide = Number.isFinite(profile.side.median) ? profile.side.median : 0;
  const spread = { sigmaSide, sigmaCarry, carry, biasSide };
  const pct = radialPercent(spread);
  if (!Number.isFinite(pct)) return null;

  // Floored before the penalties, or a very tight pattern would hide any number of tops.
  let handicap = Math.max(BEST, handicapFromPattern(spread));

  /*
   * One adjustment, and a small one. The pattern already carries almost all
   * of the signal — it is, after all, the thing that decides where the ball
   * finishes. Strike quality is added because a thin or heel-struck shot can
   * still finish near the target on a mat while costing a stroke on grass out
   * of a real lie, which is a cost the pattern cannot see.
   */
  const strikePenalty = strike.total >= 10 ? (1 - strike.qualityShare) * 5 : 0;
  handicap += strikePenalty;

  /*
   * And a charge for the shots that never came off at all.
   *
   * A topped or duffed approach is not a wide shot, it is a lost stroke, and
   * the pattern cannot see it because the pattern is built from the shots
   * that flew. From 175 yards a duff that travels 50 leaves the player 125 out
   * having spent a stroke, where the normal shot would have left a putt —
   * about three-quarters of a stroke gone, and more once the recovery is
   * counted. A round holds about thirty-four full swings, as in `diagnose/cost.ts`.
   *
   * Handicap is strokes over the rating, so strokes per round converts to
   * handicap strokes about one for one. At 8.6% of a session topped that is
   * about a stroke and a half a round.
   */
  const blowUpPenalty = blowUpRate !== null ? Math.max(0, blowUpRate - USUAL_BLOW_UPS) * FULL_SWINGS_PER_ROUND * STROKES_PER_BLOW_UP : 0;
  handicap += blowUpPenalty;
  handicap = Math.max(BEST, Math.min(SCALE_FLOOR_HANDICAP + 6, handicap));

  /*
   * The band has to be wide enough to contain the disagreement between the
   * two datasets behind the scale, not just sampling noise, which differ by
   * about a factor of two. Five strokes either side at a good sample size;
   * thinner samples widen it further.
   */
  const spreadBand = shots >= 30 ? 5 : shots >= 18 ? 6 : 7;
  const confidence = shots >= 18 ? 'medium' : 'low';

  const low = Math.round((handicap - spreadBand) * 10) / 10;
  const high = Math.round((handicap + spreadBand) * 10) / 10;
  const width = Number.isFinite(sigmaSide) ? sigmaSide * 4 : Number.NaN;

  return {
    estimate: Math.round(handicap * 10) / 10,
    low,
    high,
    basis: {
      club: profile.club,
      radialPercent: pct,
      widthYards: width,
      carrySigma: sigmaCarry,
      strikeQuality: strike.qualityShare,
    },
    confidence,
    band: skillBand(handicap),
    headline:
      handicap <= 0
        ? 'Your ball-striking is at scratch level or better'
        : `Your ball-striking supports roughly a ${handicapRangeText(low, high)} handicap`,
    caveat: buildCaveat(profile, pct, biasSide, blowUpRate),
  };
}
