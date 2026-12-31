/**
 * What a driver should launch and spin at, for a given swing.
 *
 * Launch and spin have no single ideal. They depend on how fast the club is
 * moving AND on whether it is rising or falling when it meets the ball: hitting
 * down puts more spin on however good the strike is. A 90 mph swing that is
 * level at impact is at its best near 14.2 degrees and 2,780 rpm; the same swing
 * hitting up five degrees wants 17.2 and 2,370. Judging both against one number,
 * as this app did, tells most amateurs their good drives spin too much.
 *
 * PROVENANCE. TrackMan driver optimiser output (carry-optimised) as tabulated by
 * D'Lance Golf and True Fit Clubs, "Four Keys for Optimizing Driver Distance".
 * That table is years old. TrackMan's current pages (launch angle and spin rate,
 * September 2024) print one point from today's optimiser: 94 mph and level wants
 * 13.6 degrees and 2,772 rpm, where the old table says 12.8 and 3,077. Only that
 * one point is public, so the table keeps its shape and is moved to pass through
 * it. The tours agree with the move: the LPGA average, 96 mph and 2.8 up, spins
 * 2,506, where the old table wanted about 2,790 and this one wants about 2,510.
 *
 * Carry is left as it was. At the PGA Tour's 115 mph and -0.9 degrees it gives 280
 * yards against their measured 282.
 */
const LAUNCH_SINCE = 0.8;
const SPIN_SINCE = 0.9;
interface Cell { launch: number; spin: number; carry: number }

const SPEEDS = [75, 90, 105] as const;
const ANGLES = [-5, 0, 5] as const;
const GRID: Record<number, Cell[]> = {
  75: [{ launch: 14.6, spin: 3720, carry: 143 }, { launch: 16.3, spin: 3120, carry: 154 }, { launch: 19.2, spin: 2720, carry: 164 }],
  90: [{ launch: 11.1, spin: 3690, carry: 191 }, { launch: 13.4, spin: 3090, carry: 203 }, { launch: 16.4, spin: 2630, carry: 214 }],
  105: [{ launch: 8.7, spin: 3680, carry: 237 }, { launch: 11.2, spin: 3040, carry: 251 }, { launch: 14.5, spin: 2560, carry: 263 }],
};

const mix = (a: Cell, b: Cell, t: number): Cell => ({
  launch: a.launch + (b.launch - a.launch) * t,
  spin: a.spin + (b.spin - a.spin) * t,
  carry: a.carry + (b.carry - a.carry) * t,
});

/** Attack angle is held to the table's range; speed runs on past it in a line. */
export function driverOptimal(clubSpeed: number, attackAngle: number): Cell {
  const speed = Math.max(55, Math.min(130, clubSpeed));
  const angle = Math.max(-5, Math.min(5, attackAngle));
  const j = angle < 0 ? 0 : 1;
  const u = (angle - ANGLES[j]!) / 5;
  const at = (s: number) => mix(GRID[s]![j]!, GRID[s]![j + 1]!, u);
  const i = speed < 90 ? 0 : 1;
  const [lo, hi] = [SPEEDS[i]!, SPEEDS[i + 1]!];
  const old = mix(at(lo), at(hi), (speed - lo) / (hi - lo));
  return { launch: old.launch + LAUNCH_SINCE, spin: old.spin * SPIN_SINCE, carry: old.carry };
}

/** Where hitting up stops being free: enough to gain the carry, short of a lunge. */
export const DRIVER_ATTACK_TARGET = 2.5;
