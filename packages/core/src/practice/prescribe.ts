import type { Club } from '../schema.js';
import { clubFamily } from '../clubs.js';
import type { ClubProfile } from '../stats/dispersion.js';
import type { Finding } from '../diagnose/types.js';
import { DRILLS, fitDrillList, type Drill } from '../diagnose/drills.js';
import { PRACTICE_MODES, type PracticeMode, type PracticeModeId } from './modes.js';
import { readMetric, targetFrom, type PracticeTarget, type TargetMetric } from './targets.js';
import { TOUR_AXIS_PCT } from '../benchmarks/skill.js';
import { smashCeiling } from '../benchmarks/loft.js';
import { DRIVER_ATTACK_TARGET } from '../benchmarks/driver.js';
import { personalOptimals } from '../benchmarks/personal.js';

/**
 * Turning findings into a practice session someone can actually run.
 *
 * The gap this closes: "work on your distance control" is not actionable to
 * a player standing in a bay looking at a menu. "Test Center, one target at
 * 145 yards, 10 shots with the 8-iron, count how many finish inside 20 feet"
 * is. Every prescription below names the mode, the setup, and what a good
 * result looks like, and every number in it comes from the player's own data
 * rather than a generic template.
 */

export interface Prescription {
  id: string;
  mode: PracticeMode;
  title: string;
  /** Why this, for this player, right now. */
  rationale: string;
  /** Literal steps to set it up in the bay. */
  setup: string[];
  /** What counts as a good result, so the session has a pass mark. */
  success: string;
  club: Club | null;
  /** Target carry for the mode, where the mode takes one. */
  targetDistance: number | null;
  shots: number;
  minutes: number;
  /**
   * True for blocks whose length is part of their purpose — a warm-up and a
   * round of nine do not scale. Everything else flexes to fill the slot.
   */
  fixedLength?: boolean;
  /** Finding ids this addresses. */
  addresses: string[];
  /** Supporting drills to run inside this block. */
  drills: Drill[];
  /**
   * The pass mark, made measurable. `success` is the sentence a player reads;
   * these are the same thing in a form the next session can be checked
   * against, which is what turns a plan into a loop.
   */
  targets: PracticeTarget[];
}

export interface PracticeSession {
  /** Ordered blocks: build the change, vary it, measure it, take it to a course. */
  blocks: Prescription[];
  /** Every block's pass mark, flattened — what the next session is judged on. */
  targets: PracticeTarget[];
  totalMinutes: number;
  /** The slot this plan was built to fill. */
  duration: PracticeDuration;
  /** Set when the engine had nothing specific to work on. */
  note: string | null;
}

/**
 * Simulator bays are booked by the hour, so a plan is only useful if it fits
 * a slot you can actually reserve. A 95-minute session is not a session
 * anyone can book — it is a 60-minute one you will rush or a 120-minute one
 * you will pad.
 */
export type PracticeDuration = 60 | 120;

/** Warm-up is a fixed cost, not a block that competes for time. */
const WARMUP_MINUTES = 10;

const STAGE_ORDER: Record<PracticeMode['stage'], number> = {
  build: 0,
  vary: 1,
  measure: 2,
  play: 3,
};

/**
 * Blocks run in stage order, with two pinned: the warm-up first and the
 * measured set last, whatever modes they happen to use. Recording your golf
 * before you have played the round measures the warm-up.
 */
function orderKey(block: Prescription): number {
  if (block.id === 'rx-warmup') return -1;
  if (block.id === 'rx-shot-analysis') return 99;
  return STAGE_ORDER[block.mode.stage];
}

function carryOf(profiles: ClubProfile[], club: Club | null): number | null {
  if (!club) return null;
  const p = profiles.find((x) => x.club === club);
  if (!p || !Number.isFinite(p.carry.median)) return null;
  return Math.round(p.carry.median);
}

/**
 * Candidate drills for a block. What actually survives is decided later by
 * `fitDrillList`, once the block's real length is known — a template cannot
 * know whether it will be given fifteen minutes or twenty-five.
 */
function drillsFor(ids: string[]): Drill[] {
  return ids.map((id) => DRILLS[id]).filter((d): d is Drill => d !== undefined);
}

/**
 * How tight a proximity target to set, in feet.
 *
 * Scaled to the shot: asking for 15 feet from 170 yards is a tour standard
 * and asking for 40 feet from 80 yards is no standard at all. Roughly 7% of
 * the carry distance is a demanding-but-reachable band for a competent
 * amateur, which is what makes a test worth repeating.
 */
function proximityTargetFeet(carryYards: number): number {
  return Math.max(12, Math.round((carryYards * 0.07 * 3) / 5) * 5);
}

interface Template {
  /** Finding ids this template answers. */
  matches: (findingId: string) => boolean;
  build(finding: Finding, profiles: ClubProfile[]): Prescription | null;
}

const TEMPLATES: Template[] = [
  // ------------------------------------------------------------ dispersion
  {
    /*
     * The pattern itself.
     *
     * This one was missing, which was the worst gap in the library: the app
     * would tell a player their 7-iron pattern is 57 yards wide and then hand
     * them an hour that never mentioned it. Width is also the fault that most
     * often survives tidy delivery numbers — a player can have a face and path
     * they would be pleased with and still spray it, because width comes from
     * strike location and aim as much as from the club's direction.
     */
    matches: (id) => id === 'dispersion-wide',
    build(finding, profiles) {
      const club = finding.club;
      const carry = carryOf(profiles, club);
      const width = finding.evidence.find((e) => e.label === 'Pattern width')?.value ?? null;
      const curves = profiles.find((x) => x.club === club)?.why.side === 'curve';
      const gate = carry ? Math.max(15, Math.round((carry * 0.12) / 5) * 5) : 20;
      return {
        id: `rx-dispersion-${club}`,
        mode: PRACTICE_MODES['target-practice'],
        title: `Shrink the ${club} pattern`,
        rationale:
          width !== null
            ? `Your pattern is ${width} yards wide, and a green is about thirty across — so you are relying on the good half of it to hold a target. Width is the fault that survives tidy delivery numbers, because it comes from where you strike it and where you aim as much as from where the club is going.`
            : 'Your pattern is wide enough that you are relying on the good half of it to hold a target.',
        setup: curves ? [
          'Your misses curve more than they start off line. Put Face To Path and Curve on screen.',
          'Hit five trying to bend it one way, five the other, then five as straight as you can.',
          `Then one target, and count how many finish inside a window ${gate} yards wide.`,
          'Read Face To Path after every shot, before you look at where it finished.',
        ] : [
          'Target Practice, one target, and pick a window you have to keep the ball inside.',
          `Start with a window about ${gate} yards wide — narrow enough to fail, wide enough to pass most of the time.`,
          'Re-aim from behind the ball every third shot. Aim drifts within a session and is invisible from inside the stance.',
          'Count hits and misses out loud. A width you are not counting is a width you are guessing at.',
        ],
        success: `Seven of ten inside the ${gate}-yard window, with no more than one miss on the same side twice running.`,
        club,
        targetDistance: carry,
        shots: 25,
        minutes: 20,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(curves
          ? ['exaggerate-both-ways', 'target-window', 'random-practice-block']
          : ['target-window', 'aim-reset', 'random-practice-block']),
      };
    },
  },

  // ------------------------------------------------------------------- aim
  {
    matches: (id) => id === 'aim-off',
    build(finding, profiles) {
      const club = finding.club;
      const off = finding.evidence.find((e) => e.label === 'Off line')?.value ?? 0;
      const way = off > 0 ? 'right' : 'left';
      return {
        id: `rx-aim-${club}`,
        mode: PRACTICE_MODES['target-practice'],
        title: `Point the ${club} at the target`,
        rationale: `Your ${club} finishes ${Math.abs(off)} yards ${way} without curving there, which is usually where you are standing rather than how you swing. Check that first: it is minutes of work, and a swing change made to fix an aim problem makes two problems.`,
        setup: [
          'One target. Lay a club along your toes, step behind the ball, and see where it points.',
          `Set it parallel to the target line. It will feel aimed too far ${way === 'right' ? 'left' : 'right'}. That is the change working.`,
          'Hit ten with Launch Direction and Club Path on screen. Both should move toward zero together.',
          `If your feet are square and it still starts ${way}, ask the bay to check its target line, then try a second bay before you change your swing.`,
        ],
        success: 'Seven of ten starting within 2° of the target line.',
        club,
        targetDistance: carryOf(profiles, club),
        shots: 25,
        minutes: 20,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(['aim-reset', 'target-window', 'random-practice-block']),
      };
    },
  },

  // ------------------------------------------------------------- efficiency
  {
    /*
     * Distance the player has already paid for with speed but is not
     * collecting. Deliberately not a "swing harder" block: smash is a ratio,
     * so this is entirely about where on the face the ball is meeting it and
     * what loft is being delivered when it does.
     */
    matches: (id) => id === 'below-tour-efficiency',
    build(finding, profiles) {
      const club = finding.club;
      const carry = carryOf(profiles, club);
      const gap = finding.evidence.find((e) => e.label === 'Carry available')?.value ?? null;
      return {
        id: `rx-efficiency-${club}`,
        mode: PRACTICE_MODES.range,
        title: `Collect the ${club} distance your speed already buys`,
        rationale:
          gap !== null
            ? `You are swinging fast enough for roughly ${gap} more yards than you are getting. That gap is not speed — it is where the ball is meeting the face and what loft is on it when it does, and both are trainable without swinging any harder.`
            : 'You are swinging fast enough for more carry than you are getting. That is a strike and delivery problem, not a speed one.',
        setup: [
          'Range with the club, face sprayed before every fifth shot.',
          'Hit at about 80% effort. Speed hides strike quality rather than improving it, and this block is about strike.',
          'Watch smash factor only. Ignore where the ball finishes for now.',
          'After every set of five, look at the face before you look at the screen.',
        ],
        success:
          'Smash factor up by 0.02 or better across the block, with the strike marks clustering rather than scattering.',
        club,
        targetDistance: carry,
        shots: 30,
        minutes: 20,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(
          club === 'Dr'
            ? ['driver-strike-height', 'foot-spray-strike']
            : ['foot-spray-strike', 'strike-map', 'toe-heel-gate'],
        ),
      };
    },
  },

  // --------------------------------------------------------- iron attack up
  {
    /*
     * Hitting up on an iron. A distinct fault from a wandering low point: the
     * low point can be perfectly repeatable and still be in the wrong place,
     * and the fix is positional rather than a matter of control.
     */
    matches: (id) => id === 'iron-positive-aoa',
    build(finding, profiles) {
      const club = finding.club;
      const carry = carryOf(profiles, club);
      const aoa = finding.evidence.find((e) => e.label === 'Attack angle')?.value ?? null;
      return {
        id: `rx-aoa-${club}`,
        mode: PRACTICE_MODES.range,
        title: `Hit down on the ${club}`,
        rationale:
          aoa !== null
            ? `You are delivering the ${club} at ${aoa}° — upward, when an iron off the deck wants to be coming down. Hitting up adds loft and spin at impact and costs you compression, which is why the ball flies high and lands soft without going anywhere.`
            : 'You are hitting up on an iron off the deck, which adds loft and spin at impact and costs compression.',
        setup: [
          'Range, ball on the mat rather than a tee.',
          'Move the ball one ball-width back in your stance and set your hands ahead of it.',
          'Hit punchy three-quarter shots and watch attack angle only — not the ball.',
          'Every fifth shot, go back to your normal ball position and see whether the number holds.',
        ],
        success: `Attack angle negative on eight of ten, with Low Point ahead of the ball and the first mark on the mat after it.`,
        club,
        targetDistance: carry,
        shots: 25,
        minutes: 20,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(['shaft-lean-irons', 'powder-line-low-point', 'step-change-tempo']),
      };
    },
  },

  // ------------------------------------------------------ delivery variance
  {
    /*
     * One block for three findings on purpose.
     *
     * Delivered loft, launch angle and spin are not three faults — they are
     * one fault read off three instruments. Loft at impact drives launch, and
     * launch and loft together drive spin, so a session that worked all three
     * separately would spend an hour practising the same thing and call it
     * variety. The causal engine already nests them; this makes the practice
     * plan agree with it.
     */
    matches: (id) =>
      id === 'dynamic-loft-inconsistent' || id === 'launch-window-wide' || id === 'spin-inconsistent',
    build(finding, profiles) {
      const club = finding.club;
      const carry = carryOf(profiles, club);
      return {
        id: `rx-delivery-${club}`,
        mode: PRACTICE_MODES.range,
        title: `Deliver the same ${club} every time`,
        rationale:
          'Delivered loft, launch and spin are one fault read off three instruments — loft at impact drives launch, and the two together drive spin. Working them separately spends an hour practising the same thing three times, so this block treats them as one: hold a single flight, and all three settle.',
        setup: [
          'Range. Pick a window on the screen or in the net and commit to it.',
          'Every shot goes through that window. Not near it — through it.',
          'Hold your finish until the ball lands. Steering the club at the last moment is what makes loft vary.',
          'Change nothing else. This block is about repeating one delivery, not finding a better one.',
        ],
        success:
          'Delivered loft repeating inside ±1.5° across the block, with launch following it. Spin will settle last.',
        club,
        targetDistance: carry,
        shots: 27,
        minutes: 20,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(['one-flight', 'spin-loft-control', 'spin-loft-window']),
      };
    },
  },

  // ---------------------------------------------------------------- low spin
  {
    /*
     * Low spin, which the driver-launch block does not answer. On an iron it
     * is the reason a good-looking shot runs through the back of a green, and
     * it is a different problem from too much spin: you cannot fix it by
     * striking it better, because a flush strike low on the face is exactly
     * what produces it.
     */
    matches: (id) => id === 'spin-too-low',
    build(finding, profiles) {
      const club = finding.club;
      const carry = carryOf(profiles, club);
      const spin = finding.evidence.find((e) => e.label === 'Spin rate')?.value ?? null;
      if (club === 'Dr') {
        return {
          id: 'rx-spin-low-Dr',
          mode: PRACTICE_MODES.range,
          title: 'Keep the driver in the air',
          rationale: 'With too little spin a drive falls out of the air early. That comes from striking it high on the face or arriving with too little loft, and tee height moves both.',
          setup: [
            'Driver, face sprayed, with Launch Angle and Spin Rate on screen.',
            'Tee it a little lower than normal, so the strike comes down to the middle of the face.',
            'If it launches low as well, the club has too little loft. Try it turned up a degree or two.',
            'Judge it on Carry, not Total.',
          ],
          success: 'Spin back inside your range with no loss of carry.',
          club, targetDistance: null, shots: 20, minutes: 15,
          addresses: [finding.id], targets: [],
          drills: drillsFor(['driver-strike-height', 'foot-spray-strike']),
        };
      }
      return {
        id: `rx-spin-low-${club}`,
        mode: PRACTICE_MODES.range,
        title: `Put spin back on the ${club}`,
        rationale:
          spin !== null
            ? `At ${spin} rpm the ball is coming down too shallow to stop. Spin follows spin loft — the loft you deliver minus your attack angle — so the thing to find is whether you are delivering too little loft, or hitting down too little, to put spin on it.`
            : 'Your spin is low enough that the ball is landing too shallow to stop on a green.',
        setup: [
          'Range, ball on the mat, face sprayed.',
          'Put Spin Loft, Dynamic Loft and Attack Angle on screen next to Spin Rate.',
          'Keep your hands from running too far ahead at impact — de-lofting is what is stripping the spin off it.',
          'Watch spin and landing angle together. Spin alone can mislead; the pair tells you whether it will hold.',
        ],
        success:
          'Spin up by 400 rpm or better with no loss of carry, and a landing angle steep enough to stop on a green.',
        club,
        targetDistance: carry,
        shots: 25,
        minutes: 20,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(['spin-loft-window', 'spin-loft-control', 'one-flight']),
      };
    },
  },

  // ---------------------------------------------------------------- strike
  {
    matches: (id) =>
      id === 'strike-scattered' || id === 'strike-toe-biased' || id === 'strike-heel-biased',
    build(finding, profiles) {
      const club = finding.club;
      const carry = carryOf(profiles, club);
      const biased = finding.id === 'strike-heel-biased' || finding.id === 'strike-toe-biased';
      return {
        id: `rx-strike-${club}`,
        mode: PRACTICE_MODES.range,
        title: `Strike location block with the ${club}`,
        rationale:
          'Strike has to come first. Path and face numbers measured off a scattered strike are not trustworthy, so fixing contact makes every other number in your session mean something.',
        setup: [
          'Open Range and select the club.',
          'Spray the face or apply impact tape before every fifth shot.',
          'Hit in sets of five at roughly 70% effort — speed hides strike problems rather than fixing them.',
          'Photograph the face after each set so you can see the pattern move.',
        ],
        success:
          'Four of every five strikes inside a coin-sized area near the centre, with smash factor steady to within 0.03.',
        club,
        targetDistance: carry,
        shots: 30,
        minutes: 20,
        addresses: [finding.id],
        targets: [],
        // A one-sided miss needs something to miss on that side. Hitting the heel on
        // purpose is for a strike that wanders, not one that already lives there.
        drills: drillsFor(biased ? ['toe-heel-gate', 'foot-spray-strike', 'tempo-ratio', 'random-practice-block']
          : ['foot-spray-strike', 'strike-map', 'toe-heel-gate', 'tempo-ratio']),
      };
    },
  },
  {
    matches: (id) => id === 'low-point-behind-ball' || id === 'low-point-inconsistent',
    build(finding, profiles) {
      const club = finding.club;
      return {
        id: `rx-lowpoint-${club}`,
        mode: PRACTICE_MODES.range,
        title: `Low point control with the ${club}`,
        rationale:
          'Your low point is the reason contact varies. It is also one of the fastest things in golf to change, because the feedback can be made physical.',
        setup: [
          'Range, ball on the mat rather than a tee.',
          'Lay a flat towel four to six inches behind the ball, or spray a line of powder across the mat just behind it.',
          'Hit shots at three-quarter length, ball first, without touching the towel.',
          'Watch the Low Point number rather than the ball flight — that is the number you are moving.',
        ],
        success: 'Low point 2 to 4 inches ahead of the ball on eight of ten swings.',
        club,
        targetDistance: carryOf(profiles, club),
        shots: 25,
        minutes: 15,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(['powder-line-low-point', 'towel-behind-ball', 'step-change-tempo', 'tempo-ratio']),
      };
    },
  },
  {
    matches: (id) => id === 'low-smash-factor',
    build(finding, profiles) {
      const club = finding.club;
      return {
        id: `rx-smash-${club}`,
        mode: PRACTICE_MODES.range,
        title: `Recover ball speed with the ${club}`,
        rationale:
          'This is distance available without swinging harder — smash factor is a strike and spin-loft story, not a speed one.',
        setup: [
          'Range, club selected, impact tape on the face.',
          'Hit ten shots at 80% effort and note the smash factor for each.',
          'Then ten more consciously trying to strike the centre rather than hit it far.',
          'Compare the two sets. Centre strikes at 80% usually beat toe strikes at 100%.',
        ],
        success: 'Median smash factor up by 0.03 or more against your session baseline.',
        club,
        targetDistance: carryOf(profiles, club),
        shots: 20,
        minutes: 15,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(
          club === 'Dr'
            ? ['driver-strike-height', 'foot-spray-strike']
            : ['foot-spray-strike', 'strike-map', 'toe-heel-gate'],
        ),
      };
    },
  },
  // ------------------------------------------------------------- direction
  {
    matches: (id) => id === 'face-inconsistent',
    build(finding, profiles) {
      const club = finding.club;
      const carry = carryOf(profiles, club);
      return {
        id: `rx-face-${club}`,
        mode: PRACTICE_MODES['target-practice'],
        title: `Start-line window with the ${club}`,
        rationale:
          'Start line is almost entirely face angle, and yours moves shot to shot. A target makes that visible on every swing instead of only in the averages, where open and closed misses cancel out and look like nothing.',
        setup: [
          `Target Practice with a target at ${carry ?? 150} yards.`,
          'Pick a narrow start-line window and call it out loud before each shot.',
          'Score each shot yourself: did it start inside the window, yes or no.',
          'Do not chase the finish position — only the start line counts here.',
        ],
        success: 'Seven of ten shots starting inside your window, with face angle spread under 2°.',
        club,
        targetDistance: carry,
        shots: 20,
        minutes: 15,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(['target-window', 'lead-arm-only', 'exaggerate-both-ways']),
      };
    },
  },
  {
    matches: (id) => id === 'face-open-to-path' || id === 'face-closed-to-path',
    build(finding, profiles) {
      const club = finding.club;
      const open = finding.id === 'face-open-to-path';
      return {
        id: `rx-f2p-${club}`,
        mode: PRACTICE_MODES.range,
        title: `Square the face to the path with the ${club}`,
        rationale: `Your face sits consistently ${open ? 'open' : 'closed'} to your path, which is what curves the ball. Because it is consistent, it is trainable — you are not fighting randomness, you are moving one relationship.`,
        setup: [
          'Range, club selected, Face to Path visible on screen.',
          `Hit five shots deliberately exaggerating the opposite — ${open ? 'a hard hook feel' : 'a hard cut feel'}.`,
          'Then five trying to land Face to Path between -1° and +1°.',
          'Alternate the two. Exaggeration in both directions finds the middle faster than aiming for it.',
        ],
        success: 'Median face to path inside ±1.5° over your last ten shots.',
        club,
        targetDistance: carryOf(profiles, club),
        shots: 25,
        minutes: 15,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(open
          ? ['split-hands-face', 'grip-check', 'exaggerate-both-ways']
          : ['exaggerate-both-ways', 'grip-check', 'target-window']),
      };
    },
  },
  {
    matches: (id) => id === 'path-out-to-in' || id === 'path-in-to-out',
    build(finding, profiles) {
      const club = finding.club;
      return {
        id: `rx-path-${club}`,
        mode: PRACTICE_MODES.range,
        title: `Neutralise your ${club} path`,
        rationale:
          'Path this far from neutral limits which shapes are available to you and forces the face to compensate to hit anything straight.',
        setup: [
          'Practice Range with a soft gate — a headcover or a rolled towel, never alignment sticks near the ball.',
          'Angle the gate along the path you want, not the path you have.',
          'Half swings first, full speed only once you are through it cleanly five times.',
        ],
        success: 'Median club path inside ±2° with the face still within 2° of it.',
        club,
        targetDistance: carryOf(profiles, club),
        shots: 25,
        minutes: 15,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(['gate-path', 'stance-path']),
      };
    },
  },
  // ----------------------------------------------------------------- driver
  {
    /*
     * One block, two findings, and a different first drill for each. A downward
     * strike and too much spin share a setup but not a cure: ball position and
     * tilt fix the first, tee height and where on the face you meet it fix the
     * second. Ball-back-hands-forward is the iron fix and makes a driver's
     * attack angle steeper, so it is not offered here.
     */
    matches: (id) => id === 'driver-negative-aoa' || id === 'spin-too-high',
    build(finding) {
      if (finding.club !== 'Dr') return null;
      const aoa = finding.id === 'driver-negative-aoa';
      return {
        // Separate blocks: they share a setup but not a drill family, and a merged block
        // would hand a spin finding the attack-angle drills or the reverse.
        id: aoa ? 'rx-driver-launch' : 'rx-driver-spin',
        mode: PRACTICE_MODES.range,
        title: 'Driver launch conditions',
        rationale: aoa
          ? 'You are hitting down on the driver, which adds spin and costs carry. This is mostly a setup change, and it is usually worth more carry than any speed work.'
          : 'Your driver spin is higher than it needs to be, which costs carry. It comes from attack angle and from where on the face you meet the ball, and both are mostly setup — usually worth more carry than any speed work.',
        setup: [
          'Range, driver, teed so half the ball sits above the crown.',
          'Ball forward, off the lead heel. Spine tilted slightly away from the target, head behind the ball.',
          'Watch Attack Angle and Spin together. Ignore distance for the first fifteen swings.',
          'Once attack angle is up, check that spin has come down with it and the face spray is not climbing toward the crown.',
        ],
        success: 'Attack angle at or above 0° and spin under 3,000 rpm on the majority of swings.',
        club: 'Dr',
        targetDistance: null,
        shots: 20,
        minutes: 15,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(
          aoa
            ? ['tee-height-aoa', 'driver-setup-ladder']
            : ['driver-strike-height', 'foot-spray-strike'],
        ),
      };
    },
  },
  {
    /*
     * Spin that is too high on an iron. This used to return nothing for any club
     * but the driver, so the finding appeared on Fix and then never reached the
     * plan. Spin follows spin loft, so the block is about reading delivered loft
     * and attack angle rather than about where on the face the ball is struck.
     */
    matches: (id) => id === 'spin-too-high',
    build(finding, profiles) {
      const club = finding.club;
      if (club === null || club === 'Dr') return null;
      const carry = carryOf(profiles, club);
      return {
        id: `rx-spin-high-${club}`,
        mode: PRACTICE_MODES.range,
        title: `Bring the ${club} spin down`,
        rationale:
          'Spin follows spin loft — the loft you deliver minus your attack angle. Too much spin on an iron means too much delivered loft, or a steeper downward strike than that loft needs, and both come from setup and hand position rather than from effort.',
        setup: [
          'Range, club selected, Spin Loft, Dynamic Loft and Attack Angle on screen next to Spin Rate.',
          'Hit five from your normal setup, then five with the ball half a ball back and your hands slightly ahead.',
          'Watch which of the three numbers moves spin, not the ball flight.',
          'Keep the version that lowers spin without costing carry.',
        ],
        success: 'Spin inside the window for the club on seven of ten, with carry unchanged.',
        club,
        targetDistance: carry,
        shots: 23,
        minutes: 15,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(['spin-loft-window', 'spin-loft-control']),
      };
    },
  },
  // -------------------------------------------------------- distance control
  {
    matches: (id) => id === 'carry-inconsistent',
    build(finding, profiles) {
      const club = finding.club;
      const carry = carryOf(profiles, club);
      if (carry === null) return null;
      const feet = proximityTargetFeet(carry);
      const tee = club === 'Dr' || (club !== null && clubFamily(club) === 'wood');
      const why = profiles.find((x) => x.club === club)?.why.distance ?? (tee ? 'strike' : null);
      if (why !== null) {
        const [reason, watch, success, ids] = ({
          strike: ['Your long and short ones follow how cleanly you hit them, not how hard you swing.',
            'Smash Factor', 'Smash Factor within 0.04 of your best on eight of ten.',
            club === 'Dr' ? ['driver-strike-height', 'foot-spray-strike', 'random-practice-block'] : ['foot-spray-strike', 'strike-map', 'tempo-ratio', 'random-practice-block']],
          speed: ['Your long and short ones follow how fast you swing, and that changes from ball to ball.',
            'Club Speed', 'Club Speed within 2 mph on eight of ten.',
            ['tempo-ratio', 'random-practice-block', 'pressure-nine']],
          loft: ['Your long and short ones follow how high they launch, so the loft you deliver is what changes.',
            'Launch Angle', 'Launch Angle within 2° on eight of ten.',
            ['one-flight', 'spin-loft-control', 'random-practice-block']],
        } as const)[why];
        return {
          id: `rx-distance-${club}`,
          mode: PRACTICE_MODES.range,
          title: `Carry the ${club} the same every time`,
          rationale: reason,
          setup: [
            `${reason} Put ${watch} and Carry on screen.`,
            `Hit sets of five at about 80%, trying to repeat ${watch}. Let the carry follow.`,
            'After each set, compare your shortest with your longest. The gap closing is the point.',
            'Finish at full speed, and keep the gap you had at 80%.',
          ],
          success, club, targetDistance: tee ? null : carry, shots: 25, minutes: 20,
          addresses: [finding.id], targets: [], drills: drillsFor([...ids]),
        };
      }
      return {
        id: `rx-distance-${club}`,
        mode: PRACTICE_MODES['test-center'],
        title: `Distance control test at ${carry} yards`,
        rationale:
          'Your carry with this club swings too widely to commit to a number on the course. A scored, repeatable test turns that from a feeling into a figure you can watch move.',
        setup: [
          'Test Center → build a custom test.',
          `Add a single target at ${carry} yards.`,
          `Set 10 shots with the ${club}.`,
          'Save the test so you can run the identical thing next visit.',
        ],
        success: `Six of ten finishing inside ${feet} feet, and carry spread under ±${Math.max(3, Math.round(carry * 0.035))} yards.`,
        club,
        targetDistance: carry,
        shots: 10,
        minutes: 12,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(
          club !== null && clubFamily(club) === 'wedge'
            ? ['call-the-number', 'clock-wedges', 'random-practice-block', 'pressure-nine']
            : ['call-the-number', 'random-practice-block', 'pressure-nine'],
        ),
      };
    },
  },
  {
    matches: (id) => id.startsWith('gap-'),
    build(finding, profiles) {
      const eligible = profiles
        .filter((p) => clubFamily(p.club) !== 'putter' && Number.isFinite(p.carry.median))
        .slice(0, 8);
      return {
        id: 'rx-gapping',
        mode: PRACTICE_MODES['test-center'],
        title: 'Carry ladder through the bag',
        rationale:
          'Your gapping has a problem in it, and gapping cannot be fixed from a session where each club got a handful of swings. A ladder gives every club a clean carry number to work from.',
        setup: [
          'Test Center → build a custom test.',
          'Add one target per club, at roughly the carry you expect from each.',
          'Six shots per club, working from the shortest upward.',
          'Record the median carry, not the best one — the best one is not the shot you will hit on the course.',
        ],
        success:
          'An honest carry for every club, with no two covering the same number.',
        club: null,
        targetDistance: null,
        shots: Math.max(24, eligible.length * 6),
        minutes: 25,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(['ladder-gapping', 'choke-down-fill', 'call-the-number']),
      };
    },
  },
  // ------------------------------------------------------- target work
  {
    matches: (id) => id === 'target-short-bias' || id === 'target-long-bias',
    build(finding) {
      const short = finding.id === 'target-short-bias';
      const bias = finding.evidence.find((e) => e.label === 'Distance bias')?.value ?? 0;
      return {
        id: 'rx-calibration',
        mode: PRACTICE_MODES['test-center'],
        title: 'Recalibrate your carry numbers',
        rationale: `You finish a median of ${Math.abs(Math.round(bias))} yards ${short ? 'short of' : 'past'} your targets. That is not a swing fault — the numbers you are playing to are wrong, and no amount of practice fixes a wrong number. This is the cheapest stroke saving available to you.`,
        setup: [
          'Test Center → build a custom test.',
          'Add a target at the honest carry for each of your five most-used clubs.',
          'Six shots per club, and write down the median carry rather than the best one.',
          `Update your yardages to what you actually carry${short ? ', then club up until the median lands on the flag' : ''}.`,
        ],
        success: 'Median carry within 3 yards of the target for every club in the test.',
        club: null,
        targetDistance: null,
        shots: 25,
        minutes: 20,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(['ladder-gapping', 'call-the-number']),
      };
    },
  },
  {
    matches: (id) => id === 'weak-target-distance',
    build(finding) {
      const distance = finding.evidence.find((e) => e.label === 'Weakest target')?.value ?? null;
      if (distance === null) return null;
      const feet = proximityTargetFeet(distance);
      return {
        id: `rx-weak-distance-${distance}`,
        mode: PRACTICE_MODES['test-center'],
        title: `Build a repeatable test at ${distance} yards`,
        rationale: `Of every distance you were tested at, ${distance} yards scored worst by a clear margin. An hour spent there is worth more than an hour spread evenly across distances you already handle.`,
        setup: [
          'Test Center → build a custom test.',
          `One target at ${distance} yards, 10 shots.`,
          'Save it under a name you will recognise and run the identical test every visit.',
          'Track the score, not the feeling.',
        ],
        success: `Six of ten inside ${feet} feet, and a score that climbs across visits.`,
        club: null,
        targetDistance: distance,
        shots: 10,
        minutes: 15,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(['call-the-number', 'wedge-ladder', 'pressure-nine']),
      };
    },
  },
  {
    matches: (id) => id === 'target-distance-spread',
    build(finding) {
      return {
        id: 'rx-target-spread',
        mode: PRACTICE_MODES.bullseye,
        title: 'Tighten distance control under a score',
        rationale:
          'Your carry lands in a wide band around the target. Scoring every shot is what makes that band shrink — unscored range balls let you ignore the misses, and Bullseye will not.',
        setup: [
          'TPS → Games → Bullseye.',
          'Pick a distance you face often on the course.',
          'Full pre-shot routine on every ball, and no re-hits.',
        ],
        success: 'Carry inside ±6 yards of the target on seven of ten shots.',
        club: null,
        targetDistance: null,
        shots: 20,
        minutes: 20,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor(['random-practice-block', 'pressure-nine']),
      };
    },
  },
  {
    /*
     * Contact, not nerve. This used to be a pressure game, which rehearses a
     * shank rather than fixing it. What the bad ones share picks the drill;
     * when nobody measured it, the first job is to find out.
     */
    matches: (id) => id === 'high-mishit-rate',
    build(finding, profiles) {
      const club = finding.club;
      const kind = profiles.find((x) => x.club === club)?.badKind ?? null;
      const dr = club === 'Dr';
      const MARK = 'a rolled-up sock or a headcover';
      const plan: { why: string; first: string; ids: string[] } = kind === 'heel' ? {
        why: 'Most of your bad ones come off the heel, which is where a shank lives. The club is arriving further from you than it started.',
        first: `Your bad ones come off the heel. Put ${MARK} just outside the toe of the club. Hit the ball without touching it.`,
        ids: ['toe-heel-gate', 'foot-spray-strike', 'tempo-ratio'],
      } : kind === 'toe' ? {
        why: 'Most of your bad ones come off the toe. The club is arriving closer to you than it started.',
        first: `Your bad ones come off the toe. Put ${MARK} just inside the heel of the club. Hit the ball without touching it.`,
        ids: ['toe-heel-gate', 'foot-spray-strike', 'tempo-ratio'],
      } : dr ? {
        why: kind === 'thin' ? 'Most of your bad ones come out low, off the bottom of the face.' : 'Too many drives miss the middle of the face.',
        first: 'Tee it so half the ball sits above the crown, and spray the face so you can see every strike.',
        ids: ['driver-strike-height', 'foot-spray-strike', 'tempo-ratio'],
      } : kind === 'thin' || kind === 'fat' ? {
        why: kind === 'thin' ? 'Most of your bad ones come out thin or topped. The swing is bottoming out in the wrong place, or you are lifting out of it.'
          : 'Most of your bad ones are heavy. The club reaches the ground before the ball.',
        first: `Your bad ones are ${kind === 'thin' ? 'thin or topped' : 'heavy'}. Draw a line across the mat and put the ball on the target side of it. Every mark should start past the line.`,
        ids: ['powder-line-low-point', 'step-change-tempo', 'tempo-ratio'],
      } : {
        why: 'Too many bad strikes, and this file cannot say where on the face they came from. Finding that out is the first job.',
        first: 'Spray the face and hit ten. Heel, toe, or low on the face: the marks tell you which one is yours.',
        ids: ['foot-spray-strike', 'powder-line-low-point', 'tempo-ratio'],
      };
      return {
        id: `rx-mishit-${club}`,
        mode: PRACTICE_MODES.range,
        title: `Cut out the bad ${club} shots`,
        rationale: plan.why,
        setup: [
          plan.first,
          'Start with half swings. Go longer only after five solid ones in a row, and shorter again after two bad ones.',
          'Finish at full speed, counting solid strikes. Where they go does not matter today.',
        ],
        success: 'Nine of ten solid at full speed.',
        club,
        targetDistance: carryOf(profiles, club),
        shots: 30,
        minutes: 20,
        addresses: [finding.id],
        targets: [],
        drills: drillsFor([...plan.ids, 'random-practice-block']),
      };
    },
  },
];

export function prescribePractice(
  findings: Finding[],
  profiles: ClubProfile[],
  opts: {
    duration?: PracticeDuration;
  } = {},
): PracticeSession {
  const duration: PracticeDuration = opts.duration === 120 ? 120 : 60;

  /*
   * How many working blocks fit the slot.
   *
   * An hour is one warm-up, two pieces of work and something that measures
   * whether they held. Two hours buys a third piece of work and a proper
   * round rather than a longer version of the same drill — spending 40
   * minutes on one fault produces boredom, not learning.
   */
  const workingSlots = duration === 120 ? 3 : 2;

  const candidates: Prescription[] = [];
  const seen = new Set<string>();

  for (const finding of findings) {
    if (candidates.length >= workingSlots) break;
    // The first template that matches and produces a block wins; a template may
    // decline (return null) for a club it does not cover.
    let rx: Prescription | null = null;
    for (const template of TEMPLATES) {
      if (!template.matches(finding.id)) continue;
      rx = template.build(finding, profiles);
      if (rx) break;
    }
    if (!rx) continue;

    const existing = candidates.find((b) => b.id === rx.id);
    if (existing) {
      // One block can answer several findings; say so rather than repeating it.
      for (const id of rx.addresses) {
        if (!existing.addresses.includes(id)) existing.addresses.push(id);
      }
      continue;
    }
    if (seen.has(rx.id)) continue;

    seen.add(rx.id);
    candidates.push(rx);
  }

  const hadWork = candidates.length > 0;
  const blocks = [
    warmUp(profiles),
    ...candidates,
    ...closingBlocks(duration, hadWork),
    // Always last: the recorded set that makes the next session comparable.
    shotAnalysisBlock(profiles, hadWork),
  ];
  blocks.sort((a, b) => orderKey(a) - orderKey(b));

  fitToSlot(blocks, duration);

  /*
   * Only now can drills be chosen, because only now is a block's real length
   * known. Templates offer candidates; this keeps the ones that fit and drops
   * any aimed at a different fault than the first. A fifteen-minute block
   * listing four drills is a block that gets none of them done, and two
   * unrelated changes in one block is the one case where doing more is
   * actively worse than doing less.
   */
  for (const block of blocks) {
    block.drills = fitDrillList(block.drills, block.minutes);
  }

  attachTargets(blocks, profiles);

  return {
    blocks,
    targets: blocks.flatMap((b) => b.targets),
    totalMinutes: blocks.reduce((sum, b) => sum + b.minutes, 0),
    duration,
    note:
      candidates.length === 0
        ? 'No specific fault stood out, so this plan is about measurement rather than repair.'
        : null,
  };
}

/**
 * What each fault is judged on next time.
 *
 * Keyed by the fault rather than the block, so the check is always on the number
 * that was wrong. First is the fault itself; the second is what it should buy.
 */
const CHECKS: Record<string, TargetMetric[]> = {
  'strike-toe-biased': ['strikeBias', 'badStrikes'], 'strike-heel-biased': ['strikeBias', 'badStrikes'],
  'strike-scattered': ['strikeSpread', 'badStrikes'], 'high-mishit-rate': ['badStrikes'],
  'low-smash-factor': ['smashFactor'], 'below-tour-efficiency': ['smashFactor'],
  'low-point-behind-ball': ['lowPoint', 'badStrikes'], 'low-point-inconsistent': ['lowPointSpread', 'carrySpread'],
  'iron-positive-aoa': ['hitDown', 'badStrikes'], 'driver-negative-aoa': ['hitUp'],
  'dispersion-wide': ['sideSpread'], 'aim-off': ['sideBias'], 'face-inconsistent': ['faceSpread', 'sideSpread'],
  'face-open-to-path': ['curveBias', 'sideSpread'], 'face-closed-to-path': ['curveBias', 'sideSpread'],
  'path-out-to-in': ['pathBias', 'curveBias'], 'path-in-to-out': ['pathBias', 'curveBias'],
  'carry-inconsistent': ['carrySpread', 'containment75'],
  'dynamic-loft-inconsistent': ['launchSpread', 'carrySpread'], 'launch-window-wide': ['launchSpread', 'carrySpread'],
  'spin-inconsistent': ['carrySpread'], 'spin-too-high': ['spinHigh'], 'spin-too-low': ['spinLow'],
};

/**
 * What "good" is for each measurement, in the player's own units.
 *
 * These are the benchmark the target steps *towards*, never the target itself
 * — asking somebody to reach tour standard by their next session is how a
 * plan stops being read.
 */
function benchmarkFor(metric: TargetMetric, profile: ClubProfile): number | null {
  const carry = profile.carry.median;
  const hasCarry = Number.isFinite(carry) && carry > 0;
  const spin = () => personalOptimals(profile.club, profile.clubSpeed.median, 'pga', profile.attackAngle.median, profile.loft)
    ?.windows.find((w) => w.metric === 'spinRate');
  switch (metric) {
    case 'carrySpread':
    case 'sideSpread':
      return hasCarry ? (TOUR_AXIS_PCT / 100) * carry : null;
    case 'containment75':
      // For a tour-tight pattern the 75% radius is about 1.665 sigma.
      return hasCarry ? 1.665 * (TOUR_AXIS_PCT / 100) * carry : null;
    case 'faceSpread': return 1.2;
    case 'lowPointSpread': return 1;
    // A clean strike with this club: a wedge tops out near 1.2 and a driver near 1.5.
    case 'smashFactor': { const best = smashCeiling(profile.club, profile.loft); return best ? best - 0.02 : null; }
    case 'badStrikes': return 5;
    case 'strikeBias': return 2;
    case 'strikeSpread': return 5;
    case 'lowPoint': return 3;
    case 'hitUp': return DRIVER_ATTACK_TARGET;
    case 'hitDown': return -3;
    case 'curveBias':
    case 'pathBias': return 1;
    case 'sideBias': return 2;
    case 'launchSpread': return 1.2;
    case 'spinHigh': return spin()?.max ?? null;
    case 'spinLow': return spin()?.min ?? null;
    default: return null;
  }
}

/**
 * Attach the measurable pass marks.
 *
 * A number already past its benchmark is left off: asking for four per cent more
 * of something that is not wrong sends the hour somewhere else.
 */
function attachTargets(blocks: Prescription[], profiles: ClubProfile[]): void {
  const main = [...profiles].sort((a, b) => b.shotCount - a.shotCount)[0] ?? null;

  for (const block of blocks) {
    const closing = block.id === 'rx-shot-analysis';
    const metrics: TargetMetric[] = closing ? ['containment75', 'badStrikes']
      : [...new Set(block.addresses.flatMap((id) => CHECKS[id] ?? []))];
    const profile = block.club ? profiles.find((p) => p.club === block.club) : closing ? main : null;
    if (!profile || metrics.length === 0) continue;

    for (const metric of metrics) {
      const benchmark = benchmarkFor(metric, profile);
      const current = readMetric(metric, profile);
      if (benchmark === null || current === null) continue;
      const lower = !['smashFactor', 'lowPoint', 'hitUp', 'spinLow'].includes(metric);
      if ((lower ? current <= benchmark : current >= benchmark) && metric !== 'containment75') continue;
      block.targets.push(targetFrom(metric, profile.club, current, benchmark));
    }
  }
}

/**
 * Scale the working blocks so the plan lands exactly on the hour.
 *
 * Warm-up and the closing block are fixed — they are the parts you cannot
 * shorten without losing their purpose — so the remainder is distributed
 * across the working blocks in proportion to what each asked for, then
 * rounded to five minutes because nobody practises to the minute. Any
 * rounding error lands on the largest block, where it is proportionally
 * smallest.
 */
function fitToSlot(blocks: Prescription[], duration: PracticeDuration): void {
  const fixed = blocks.filter((b) => b.fixedLength);
  const flexible = blocks.filter((b) => !b.fixedLength);
  if (flexible.length === 0) return;

  const fixedMinutes = fixed.reduce((sum, b) => sum + b.minutes, 0);
  const budget = duration - fixedMinutes;
  if (budget <= 0) return;

  const asked = flexible.reduce((sum, b) => sum + b.minutes, 0) || 1;

  let allocated = 0;
  for (const block of flexible) {
    const share = (block.minutes / asked) * budget;
    block.minutes = Math.max(10, Math.round(share / 5) * 5);
    allocated += block.minutes;
  }

  // Push the rounding drift onto the biggest block.
  const drift = budget - allocated;
  if (drift !== 0) {
    const largest = [...flexible].sort((a, b) => b.minutes - a.minutes)[0];
    if (largest) largest.minutes = Math.max(10, largest.minutes + drift);
  }
}

/**
 * The measured set that closes every session.
 *
 * Without it a session is a memory. Twenty recorded shots, exported and
 * imported back, are what let the next session open by telling the player
 * whether the hour actually moved anything — which is the feedback that makes
 * practice worth repeating, and the thing almost no launch monitor tool
 * bothers to close the loop on.
 *
 * Placed last on purpose: measuring before the work is done measures the
 * warm-up, and measuring before the round measures the range.
 */
function shotAnalysisBlock(profiles: ClubProfile[], hadWork: boolean): Prescription {
  const main = [...profiles].sort((a, b) => b.shotCount - a.shotCount)[0];
  const club = main?.club ?? '7i';
  const carry = main && Number.isFinite(main.carry.median) ? Math.round(main.carry.median) : null;

  return {
    id: 'rx-shot-analysis',
    mode: PRACTICE_MODES.range,
    title: 'Measured set — export this',
    rationale: hadWork
      ? 'The last twenty balls are the ones worth recording. Full routine on each, then export the file and import it here. That is what turns this hour into a data point rather than a memory, and the next session will open by telling you whether the work showed up.'
      : 'Finish on a recorded set so the next session has something to compare against. Without one, every visit starts from scratch.',
    setup: [
      `Practice Range with the ${club}, warm and rested — this is a measurement, not more practice.`,
      'Twenty shots, full pre-shot routine on every one. No re-hits, and do not delete the bad ones.',
      'TPS → Table View → File Options → export as TrackMan CSV.',
      'Import that file here before your next session.',
    ],
    success: carry
      ? `Twenty recorded shots. A carry spread tighter than ±${Math.max(3, Math.round(carry * 0.06))} yards means the hour worked.`
      : 'Twenty recorded shots with a full routine on each.',
    club,
    targetDistance: carry,
    shots: 20,
    minutes: 15,
    fixedLength: true,
    addresses: [],
    targets: [],
    drills: [],
  };
}

function warmUp(profiles: ClubProfile[]): Prescription {
  const mid = profiles.find((p) => p.club === '7i') ?? profiles[0];
  return {
    id: 'rx-warmup',
    mode: PRACTICE_MODES.range,
    title: 'Warm up properly',
    rationale:
      'Cold measurements are worthless, and the first ten balls of a session are not your golf. Practising on them teaches you to fix a fault you do not have once you are warm.',
    setup: [
      'Range. Start with a wedge at half speed.',
      'Work up through the bag — five shots per club, no target, no swing thoughts.',
      `Finish the warm-up on the ${mid?.club ?? '7i'} at full speed before anything below counts.`,
    ],
    success: 'Two consecutive strikes that feel normal. That is when the session starts.',
    club: mid?.club ?? null,
    targetDistance: null,
    shots: 20,
    minutes: WARMUP_MINUTES,
    fixedLength: true,
    addresses: [],
    targets: [],
    drills: [],
  };
}

/**
 * What closes the session.
 *
 * An hour ends on a scored test — enough to find out whether the work held,
 * without eating the time that produced it. Two hours ends on nine holes,
 * because a full round is the only thing that tests a change against a
 * different club and a different target on every shot, and two hours is the
 * first slot with room for it.
 */
function closingBlocks(duration: PracticeDuration, hadWork: boolean): Prescription[] {
  if (duration === 120) {
    return [
      {
        id: 'rx-transfer',
        mode: PRACTICE_MODES['virtual-golf'],
        title: 'Finish on a course',
        rationale:
          'Range numbers flatter everyone. Nine holes is the only environment that tests whether anything you just worked on survives a different club, a different target and a consequence on every shot.',
        setup: [
          'Virtual Golf → Play → nine holes.',
          'Full routine on every shot, no mulligans, play the ball where it finishes.',
          'Note which of the faults you worked on reappears under a card.',
        ],
        success:
          'The pattern you worked on shows up less than it did before. If it shows up just as much, the change has not transferred yet.',
        club: null,
        targetDistance: null,
        shots: 0,
        minutes: 35,
        fixedLength: true,
        addresses: [],
        targets: [],
        drills: [],
      },
    ];
  }

  // An hour has no room for a round, so the measured set below is what
  // closes it. Nothing else is needed here.
  return [];
}

export type { PracticeMode, PracticeModeId };
