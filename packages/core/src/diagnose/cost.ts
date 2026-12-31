import type { Club } from '../schema.js';
import type { ClubProfile } from '../stats/dispersion.js';
import type { Finding } from './types.js';
import { clubFamily } from '../clubs.js';
import { driverOptimal, DRIVER_ATTACK_TARGET } from '../benchmarks/driver.js';
import { TOUR_AXIS_PCT, widthPctForHandicap } from '../benchmarks/skill.js';
import { tourRowAt } from '../benchmarks/loft.js';

/**
 * What a fault costs this player, in strokes a round.
 *
 * The ranking used to rest on a fixed table: an open face was worth 1.2 strokes
 * whether it missed by five yards or forty. Here the player's own pattern is
 * played out with and without the fault, and the difference is the cost. That
 * is what lets the app put the most damaging problem first instead of the one
 * that is damaging on average.
 *
 * Three pieces, each a simplification that should be read as a size:
 *
 *  - Strokes to finish from where an approach lands, by distance from the hole.
 *    Shape and rough level follow Broadie's published amateur averages: about
 *    1.7 from ten feet, 2.1 from thirty, a little under three once the green is
 *    missed. Greens are not all one size, so the edge is a slope from thirty feet
 *    to eighty rather than a step; that slope is what makes spread expensive.
 *  - Yards off the tee. Summaries of Broadie's work put twenty yards at 0.6 to
 *    0.75 strokes a round for ordinary players, so about 0.035 a yard.
 *  - How often each kind of club is hit in a round. A driver fault is met
 *    thirteen times; a wedge fault perhaps six.
 */

/** Full swings a round with each kind of club, for a mid-handicap player. */
const USES: Record<string, number> = { driver: 13, wood: 3, hybrid: 3, iron: 9, wedge: 6 };
const STROKES_PER_TEE_YARD = 0.035;
/** An iron that goes further leaves a shorter club for the same shot. */
const STROKES_PER_IRON_YARD = 0.02;
const MISHIT_COST = 0.75;
/** A mishit rate nobody needs to practise away. */
const NORMAL_MISHITS = 0.05;
/** Fixing a fault gets a player to a good amateur's pattern, not a tour one. */
const FIXED_AXIS = (TOUR_AXIS_PCT * widthPctForHandicap(5)) / widthPctForHandicap(-4) / 100;

const FEET = 3;
/** By here every green has been missed. */
const OFF_GREEN = 80;

/** Expected strokes to hole out from `feet` away, for an ordinary amateur. */
export function strokesFrom(feet: number): number {
  const table: [number, number][] = [
    [0, 1], [3, 1.15], [6, 1.45], [10, 1.7], [15, 1.85], [20, 1.95], [30, 2.1], [OFF_GREEN, 2.85],
  ];
  if (feet >= OFF_GREEN) return Math.min(3.6, 2.85 + (feet - OFF_GREEN) * 0.0035);
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i]!;
    const [x0, y0] = table[i - 1]!;
    if (feet <= x1) return y0 + ((y1 - y0) * (feet - x0)) / (x1 - x0);
  }
  return 2.85;
}

export interface Pattern { bias: number; long: number; side: number; depth: number }

// Nine evenly weighted slices of a normal curve: enough to integrate over.
const Z = [-1.593, -0.967, -0.589, -0.282, 0, 0.282, 0.589, 0.967, 1.593];

function approach(p: Pattern): number {
  let sum = 0;
  for (const a of Z) {
    for (const b of Z) {
      sum += strokesFrom(FEET * Math.hypot(p.bias + a * p.side, p.long + b * p.depth));
    }
  }
  return sum / (Z.length * Z.length);
}

/** A drive's sideways miss: free in the fairway, then rough, then trouble. */
function wide(yards: number): number {
  const off = Math.abs(yards);
  if (off <= 15) return 0;
  if (off <= 35) return ((off - 15) / 20) * 0.25;
  return Math.min(1.2, 0.25 + ((off - 35) / 25) * 0.75);
}
const drive = (p: Pattern): number => Z.reduce((s, a) => s + wide(p.bias + a * p.side), 0) / Z.length;

/** How much of each part of the pattern goes away when a fault does. */
interface Fix { side?: number; depth?: number; bias?: number; mishits?: number; smash?: number; yards?: number }
const FIXES: Record<string, Fix> = {
  // Width only: where the pattern sits is the aim, face and path findings' job.
  'dispersion-wide': { side: 1 },
  'aim-off': { bias: 1 },
  'carry-inconsistent': { depth: 1 },
  'high-mishit-rate': { mishits: 1 },
  'strike-scattered': { side: 0.4, depth: 0.7, mishits: 0.8, smash: 0.7 },
  'strike-toe-biased': { side: 0.3, depth: 0.4, mishits: 0.8, smash: 0.7 },
  'strike-heel-biased': { side: 0.3, depth: 0.4, mishits: 0.8, smash: 0.7 },
  'low-smash-factor': { depth: 0.2, smash: 1 },
  'below-tour-efficiency': { depth: 0.2, smash: 1 },
  'low-point-behind-ball': { depth: 0.6, mishits: 0.7, smash: 0.4 },
  'low-point-inconsistent': { depth: 0.5, mishits: 0.5, smash: 0.2 },
  'iron-positive-aoa': { depth: 0.4, mishits: 0.4, smash: 0.4 },
  'face-inconsistent': { side: 0.8 },
  // The curve itself is a bias; a bigger face-to-path also magnifies every miss.
  'face-open-to-path': { side: 0.35, bias: 0.8 },
  'face-closed-to-path': { side: 0.35, bias: 0.8 },
  'path-out-to-in': { side: 0.2, bias: 0.4 },
  'path-in-to-out': { side: 0.2, bias: 0.4 },
  'dynamic-loft-inconsistent': { depth: 0.6 },
  'launch-window-wide': { depth: 0.5 },
  'spin-inconsistent': { depth: 0.4 },
};

const finite = (v: number, or: number) => (Number.isFinite(v) ? v : or);

/**
 * How much the spread shrinks, measured from this player's shots where possible.
 *
 * The table above is what a fault does to golfers in general. When the shots show
 * how far the ball follows the strike or the face, that replaces the guess.
 */
function measured(id: string, p: ClubProfile): { side?: number | null; depth?: number | null } {
  const s = p.why?.shares;
  if (!s) return {};
  if (id === 'strike-scattered') return { side: s.strikeSide, depth: s.strikeDepth };
  if (id === 'face-inconsistent') return { side: s.faceSide };
  if (id === 'dynamic-loft-inconsistent' || id === 'launch-window-wide') return { depth: s.loftDepth };
  return {};
}

/**
 * Where the pattern would sit with the face and path matched.
 *
 * Fix the path and the ball flies where the face points; fix the face and it flies
 * where the path goes. For a slicer whose face is already square the first is
 * straight and the second is a pull, which is why the two are not worth the same.
 */
function biasAfter(id: string, p: ClubProfile): number | null {
  const left = /^path-/.test(id) ? p.faceAngle.median : /^face-(open|closed)/.test(id) ? p.clubPath.median : NaN;
  return Number.isFinite(left) ? p.carry.median * Math.tan((left * Math.PI) / 180) : null;
}

export function patternOf(p: ClubProfile): Pattern | null {
  const aimed = p.distinctTargets > 1 && p.carryError.n >= 3;
  const depth = aimed ? p.carryError.mad : p.carry.mad;
  if (!Number.isFinite(p.carry.median) || !Number.isFinite(depth)) return null;
  return {
    bias: finite(p.side.median, 0),
    side: finite(p.side.mad, 0),
    long: aimed ? finite(p.carryError.median, 0) : 0,
    depth,
  };
}

const toward = (now: number, good: number, share: number) => (now <= good ? now : now - (now - good) * share);

/**
 * What one bad strike costs. Losing a third of an iron shot loses the green and
 * most of a stroke. A drive that comes off the toe still leaves a shot, so it
 * takes twice the loss to cost the same.
 */
function mishitCost(p: ClubProfile): number {
  const whole = clubFamily(p.club) === 'driver' ? 0.6 : 0.3;
  return MISHIT_COST * Math.min(1, finite(p.mishitLoss, whole) / whole);
}

/** Yards a clean strike would add at the speed the player already has. */
function smashYards(p: ClubProfile): number {
  const best = tourRowAt(p.club, 'pga', p.loft)?.smashFactor;
  if (!best || !Number.isFinite(p.smashFactor.median) || !Number.isFinite(p.clubSpeed.median)) return 0;
  return Math.max(0, (best - 0.02 - p.smashFactor.median) * p.clubSpeed.median * 2);
}

/**
 * Strokes a round, or null when the finding is not about a pattern this can
 * play out (a gap between clubs, one weak distance); those keep a fixed size.
 */
export function strokesCost(finding: Finding, profiles: ClubProfile[]): number | null {
  if (finding.id === 'target-short-bias' || finding.id === 'target-long-bias' || finding.id === 'target-distance-spread') {
    return targetCost(finding, profiles);
  }
  const p = profiles.find((x) => x.club === finding.club);
  if (!p) return null;
  const family = clubFamily(p.club);
  const uses = USES[family];
  if (!uses) return null;
  const perYard = family === 'driver' ? STROKES_PER_TEE_YARD : STROKES_PER_IRON_YARD * (uses / 9);

  if (finding.id === 'driver-negative-aoa' || (p.club === 'Dr' && /^spin-too/.test(finding.id))) {
    return Math.max(0.1, driverYards(finding.id, p) * STROKES_PER_TEE_YARD);
  }
  const fix = FIXES[finding.id];
  const now = patternOf(p);
  if (!fix || !now) return null;

  const good = p.carry.median * FIXED_AXIS;
  const seen = measured(finding.id, p);
  const after = biasAfter(finding.id, p);
  const then: Pattern = {
    // Never worse than leaving it alone: nobody has to make the change.
    bias: after !== null && Math.abs(after) < Math.abs(now.bias) ? after : after !== null ? now.bias : now.bias * (1 - (fix.bias ?? 0)),
    long: now.long,
    side: typeof seen.side === 'number' ? now.side * (1 - seen.side) : toward(now.side, good, fix.side ?? 0),
    depth: typeof seen.depth === 'number' ? now.depth * (1 - seen.depth) : toward(now.depth, good, fix.depth ?? 0),
  };
  const play = family === 'driver' ? drive : approach;
  const spread = Math.max(0, play(now) - play(then)) * uses;
  // The fault that is plainly behind the bad ones gets credit for all of them.
  const owns = (/^low-point|^iron-pos/.test(finding.id) && (p.badKind === 'fat' || p.badKind === 'thin'))
    || finding.id === `strike-${p.badKind}-biased`;
  const mishits = Math.max(0, finite(p.mishitRate, 0) - NORMAL_MISHITS) * (owns ? 1 : fix.mishits ?? 0) * mishitCost(p) * uses;
  const yards = smashYards(p) * (fix.smash ?? 0) * perYard;
  return Math.max(0.05, spread + mishits + yards);
}

function driverYards(id: string, p: ClubProfile): number {
  const speed = p.clubSpeed.median;
  const angle = finite(p.attackAngle.median, 0);
  if (!Number.isFinite(speed)) return 5;
  if (id === 'driver-negative-aoa') {
    return driverOptimal(speed, DRIVER_ATTACK_TARGET).carry - driverOptimal(speed, angle).carry;
  }
  // Off the ideal the loss is gentle at first; about ten yards for a thousand rpm.
  return Math.min(20, Math.abs(p.spinRate.median - driverOptimal(speed, angle).spin) / 100);
}

/** Missing every target the same way is met on every approach, whatever the club. */
function targetCost(finding: Finding, profiles: ClubProfile[]): number | null {
  const aimed = profiles.filter((p) => p.carryError.n >= 4);
  if (aimed.length === 0) return null;
  let sum = 0;
  let n = 0;
  for (const p of aimed) {
    const now: Pattern = {
      bias: 0, side: finite(p.side.mad, 0), long: finite(p.carryError.median, 0), depth: finite(p.carryError.mad, 0),
    };
    const then = finding.id === 'target-distance-spread'
      ? { ...now, depth: toward(now.depth, p.carry.median * FIXED_AXIS, 1) }
      : { ...now, long: 0 };
    sum += Math.max(0, approach(now) - approach(then)) * p.carryError.n;
    n += p.carryError.n;
  }
  return Math.max(0.05, (sum / n) * (USES['iron']! + USES['wedge']!));
}

export const usesPerRound = (club: Club): number => USES[clubFamily(club)] ?? 0;
