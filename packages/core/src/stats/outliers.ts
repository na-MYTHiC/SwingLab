import type { Shot } from '../schema.js';
import { clubFamily } from '../clubs.js';
import { median, pluck } from './robust.js';

/**
 * Mishit and implausible-value detection.
 *
 * Two separate jobs, deliberately not merged:
 *
 *  - `implausible` means the number cannot be real — a 400 mph ball speed, a
 *    negative carry. Almost always a unit or parsing bug rather than a swing.
 *    These are excluded from everything.
 *
 *  - `mishit` means the swing was real but unrepresentative — the toe-hook,
 *    the chunk. These are excluded from the medians that describe "your
 *    typical delivery", but they are counted for miss-frequency, because how
 *    often you mishit is one of the most coachable numbers there is.
 */

const HARD_LIMITS: Partial<Record<keyof Shot, [number, number]>> = {
  clubSpeed: [20, 160],
  ballSpeed: [20, 240],
  smashFactor: [0.5, 1.7],
  spinRate: [0, 16000],
  launchAngle: [-20, 70],
  attackAngle: [-25, 25],
  clubPath: [-30, 30],
  faceAngle: [-40, 40],
  dynamicLoft: [-5, 80],
  carry: [0, 450],
  total: [0, 500],
  apexHeight: [0, 300],
  landingAngle: [0, 90],
  hangTime: [0, 15],

  /*
   * The directional fields, which had no limits at all.
   *
   * That was the more dangerous half of the gap: `side` feeds the dispersion
   * ellipse, and the ellipse feeds the Direction score, the green rate and the
   * handicap. One corrupt side value would have moved all four at once, and
   * because a median is robust to a *plausible* outlier but not to a value of
   * minus two billion, nothing downstream would have absorbed it.
   */
  faceToPath: [-45, 45],
  launchDirection: [-45, 45],
  spinAxis: [-90, 90],
  spinLoft: [-10, 90],
  lowPointDistance: [-24, 24],
  impactOffset: [-80, 80],
  impactHeight: [-80, 80],
  side: [-250, 250],
  curve: [-250, 250],
  swingRadius: [0, 100],
  dynamicLie: [20, 100],
};

/**
 * A number no golf measurement can ever be.
 *
 * Launch monitors write sentinel values when a sensor fails, and they arrive
 * as ordinary numbers in an ordinary column. The public 10,000-shot TrackMan
 * dataset carries a spin rate of −21,474,836,480 — a scaled 32-bit integer
 * overflow — sitting in the same column as real spin rates.
 *
 * Range checks catch it wherever a field has a range, but they cannot catch it
 * in a field whose plausible range is wide, and they would not catch a new
 * sentinel in a field added later. Nothing in golf is measured in billions, so
 * this is the backstop that does not need to know what the field means.
 */
const NON_PHYSICAL = 1e9;

export function markImplausible(shots: Shot[]): void {
  for (const shot of shots) {
    let bad = false;

    // The backstop first: any field at all, not just the ones with ranges.
    for (const value of Object.values(shot)) {
      if (typeof value === 'number' && (!Number.isFinite(value) || Math.abs(value) >= NON_PHYSICAL)) {
        bad = true;
        break;
      }
    }

    if (!bad) {
      for (const [field, range] of Object.entries(HARD_LIMITS) as [keyof Shot, [number, number]][]) {
        const v = shot[field];
        if (typeof v !== 'number') continue;
        if (v < range[0] || v > range[1]) {
          bad = true;
          break;
        }
      }
    }

    if (bad && !shot.flags.includes('implausible')) shot.flags.push('implausible');
  }
}

/*
 * What counts as a good strike.
 *
 * The question is only ever how well the ball was hit, never where it went. A
 * pured 7-iron twenty yards right is a real shot with a real pattern behind
 * it; a top that happens to finish on line is not. Filtering on "unusual for
 * this session" got both wrong: it threw out flush shots that hooked and lost
 * carry, and a rough day with enough bad ones made them the new normal.
 *
 * So each shot is held up against the player's own good strikes. Smash factor
 * says how much of the swing reached the ball. Carry catches what smash misses,
 * a thin one that comes off hot and low, but only when the launch or the smash
 * agrees and no big curve explains the lost yards. Coming up short is otherwise
 * just the player's distance control, which is exactly what is being measured.
 */

/** Below this share of a good strike, a shot was not struck well. */
const STRUCK = 0.93;
/** Wedge smash moves with loft and height on the face, so it gets more room. */
const STRUCK_WEDGE = 0.9;
const SHORT = 0.85;
/** Finishing or curving this far off line, as a share of carry, costs yards by itself. */
const OFFLINE = 0.12;
/** A swing this much slower than normal was a choice, not a mistake. */
const SOFT = 0.85;
/** Fewer than this and there is no "normal" to hold a shot up against. */
const MIN_GROUP = 4;

/**
 * The level of a player's good strikes: the middle of the tightest half.
 *
 * Good ones cluster and bad ones scatter below, so the tightest half sits on
 * the good ones until bad ones are the majority. A median starts sliding well
 * before that. Ties go to the higher half.
 */
function goodLevel(values: number[]): number {
  if (values.length < MIN_GROUP) return Number.NaN;
  const s = [...values].sort((a, b) => a - b);
  const h = (s.length >> 1) + 1;
  let from = 0;
  let best = Infinity;
  for (let i = 0; i + h <= s.length; i++) {
    const width = (s[i + h - 1] as number) - (s[i] as number);
    if (width <= best) { best = width; from = i; }
  }
  return median(s.slice(from, from + h));
}

interface Good { launch: number; smash: number; carry: number; club: number; ball: number; cut: number }

function byClub(shots: Shot[], work: (group: Shot[], good: Good) => void): void {
  const groups = new Map<string, Shot[]>();
  for (const shot of shots) {
    if (shot.flags.includes('implausible')) continue;
    const list = groups.get(shot.club) ?? [];
    list.push(shot);
    groups.set(shot.club, list);
  }
  for (const [club, group] of groups) {
    const family = clubFamily(club as Shot['club']);
    if (family === 'putter' || group.length < MIN_GROUP) continue;
    // A shot played to a number carries what it was asked to, so it says
    // nothing about how far this club goes.
    const free = group.filter((s) => (s.targetDistance ?? null) === null);
    work(group, {
      launch: goodLevel(pluck(group, (s) => s.launchAngle)),
      smash: goodLevel(pluck(group, (s) => s.smashFactor)),
      carry: goodLevel(pluck(free, (s) => s.carry)),
      club: goodLevel(pluck(free, (s) => s.clubSpeed)),
      ball: goodLevel(pluck(free, (s) => s.ballSpeed)),
      cut: family === 'wedge' ? STRUCK_WEDGE : STRUCK,
    });
  }
}

/** Under a share of a level; false when either is missing. */
const under = (v: number | null, level: number, share: number) =>
  v !== null && Number.isFinite(v) && Number.isFinite(level) && v < level * share;

/** Struck as well as this player strikes it; null when nobody measured. */
const struck = (s: Shot, good: Good): boolean | null =>
  (s.smashFactor === null || !Number.isFinite(good.smash) ? null : s.smashFactor >= good.smash * good.cut);

/** Contact that shows in the flight: well off the usual launch, or a shade off the smash. */
const mishandled = (s: Shot, good: Good): boolean => {
  const hasLaunch = s.launchAngle !== null && Number.isFinite(good.launch) && good.launch > 0;
  const hasSmash = s.smashFactor !== null && Number.isFinite(good.smash);
  if (!hasLaunch && !hasSmash) return true;
  return (hasLaunch && ((s.launchAngle as number) < good.launch * 0.72 || (s.launchAngle as number) > good.launch * 1.4))
    || (hasSmash && (s.smashFactor as number) < good.smash * 0.965);
};

const wide = (s: Shot, good: Good): boolean => {
  const carry = Math.max(s.carry ?? 0, Number.isFinite(good.carry) ? good.carry * 0.5 : 0);
  return Math.max(Math.abs(s.side ?? 0), Math.abs(s.curve ?? 0)) > carry * OFFLINE;
};

/**
 * Flag tops, shanks and chunks: shots with nothing to say about the swing.
 *
 * Their face, path and spin describe a collision, so they are kept out of every
 * average. They are still misses, and are counted as such. A deliberate soft
 * swing is marked `partial` instead: also out of the averages, but not a miss.
 */
export function markUnusable(shots: Shot[]): void {
  byClub(shots, (group, good) => {
    for (const s of group) {
      const well = struck(s, good);
      const goal = s.targetDistance ?? null;
      if (goal === null && well !== false && under(s.clubSpeed, good.club, SOFT) && (well || !under(s.carry, good.carry, 0.5))) {
        if (!s.flags.includes('partial')) s.flags.push('partial');
        continue;
      }
      // A dead ball off a full swing is a dead ball, whatever the smash column says.
      const slow = goal === null && under(s.ballSpeed, good.ball, 0.66);
      const dead = under(s.carry, goal ?? good.carry, 0.5);
      // Struck well and still half the distance is a snap hook: a real swing.
      if (slow || (dead && !(well && wide(s, good))) || under(s.smashFactor, good.smash, 0.7)) {
        if (!s.flags.includes('unusable')) s.flags.push('unusable');
      }
    }
  });
}

/** Flag ordinary mishits: thin, heavy or off the end, but still a golf shot. */
export function markMishits(shots: Shot[]): void {
  byClub(shots, (group, good) => {
    for (const s of group) {
      if (s.flags.includes('unusable') || s.flags.includes('partial') || s.flags.includes('mishit')) continue;
      const short = (s.targetDistance ?? null) === null && under(s.carry, good.carry, SHORT)
        && !wide(s, good) && mishandled(s, good);
      if (struck(s, good) === false || short) s.flags.push('mishit');
    }
  });
}

/** Shots usable for "what does this player typically do" statistics. */
export function representative(shots: Shot[]): Shot[] {
  return shots.filter(
    (s) =>
      !s.flags.includes('implausible') &&
      !s.flags.includes('unusable') &&
      !s.flags.includes('partial') &&
      !s.flags.includes('mishit'),
  );
}

/**
 * Shots usable at all — mishits retained because their frequency matters,
 * tops and shanks removed because nothing about them is informative.
 */
export function usable(shots: Shot[]): Shot[] {
  return shots.filter(
    (s) => !s.flags.includes('implausible') && !s.flags.includes('unusable') && !s.flags.includes('partial'),
  );
}

/** Shots thrown out entirely, for reporting the count honestly. */
export function discarded(shots: Shot[]): Shot[] {
  return shots.filter(
    (s) => s.flags.includes('implausible') || s.flags.includes('unusable'),
  );
}

/**
 * Shots the *player* wasted, as against shots the *radar* misread.
 *
 * These are two completely different things and lumping them together was
 * charging golfers for their launch monitor's sensor errors: a Combine with
 * six unreadable rows scored zero for reliability and was told it had topped
 * ten percent of the session. A top is a stroke; a bad radar return is not.
 */
export function badStrikes(shots: Shot[]): Shot[] {
  return shots.filter((s) => s.flags.includes('unusable'));
}

/** Rows the launch monitor reported values for that cannot be true. */
export function unreadable(shots: Shot[]): Shot[] {
  return shots.filter(
    (s) => s.flags.includes('implausible') && !s.flags.includes('unusable'),
  );
}
