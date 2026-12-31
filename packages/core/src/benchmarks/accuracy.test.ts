import { describe, expect, it } from 'vitest';
import { personalOptimals } from './personal.js';
import { smashCeiling, tourRowAt } from './loft.js';
import { tourRow } from './tour.js';

/**
 * Anchored to TrackMan's published optimiser and tour tables rather than to the
 * code's own output. Each of these was a number the old model got wrong.
 */
const window = (club: Parameters<typeof personalOptimals>[0], speed: number, metric: string) =>
  personalOptimals(club, speed)!.windows.find((w) => w.metric === metric)!;

describe('driver windows', () => {
  it('reads launch and spin off the optimiser for this speed and attack angle', () => {
    const at = (speed: number, attack: number, metric: string) =>
      personalOptimals('Dr', speed, 'pga', attack)!.windows.find((w) => w.metric === metric)!.target;
    // The one point TrackMan prints from today's optimiser: 94 mph and level.
    expect(Math.abs(at(94, 0, 'spinRate') - 2772)).toBeLessThan(25);
    expect(at(94, 0, 'launchAngle')).toBeCloseTo(13.6, 1);
    // The LPGA average, which was not used to set it.
    expect(Math.abs(at(96, 2.8, 'spinRate') - 2506)).toBeLessThan(60);
    expect(Math.abs(at(120, 5, 'carry') - 310)).toBeLessThan(4);
    expect(Math.abs(at(115, -0.9, 'carry') - 282)).toBeLessThan(5);
    expect(Math.abs(at(96, 2.8, 'carry') - 223)).toBeLessThan(8);
    // Hitting down needs more spin, so the same spin can be right or wrong.
    expect(at(95, -3, 'spinRate')).toBeGreaterThan(at(95, 3, 'spinRate') + 500);
  });


  it('allows hitting up to about +5° at every speed', () => {
    // TrackMan's optimiser rewards +5° at 120 mph; the old window topped out below zero.
    for (const speed of [80, 95, 105, 115, 125]) {
      expect(window('Dr', speed, 'attackAngle').max, `${speed} mph`).toBeGreaterThanOrEqual(5);
    }
  });
});

describe('carry targets for slow swings', () => {
  it('does not scale carry in proportion to speed below the lowest anchor', () => {
    // Published figures for an 80 mph driver are 160-180 yards; proportional
    // scaling of the LPGA row gave 186.
    const carry = window('Dr', 80, 'carry').target;
    expect(carry).toBeGreaterThan(155);
    expect(carry).toBeLessThan(182);
  });

  it('still rises with speed', () => {
    expect(window('Dr', 85, 'carry').target).toBeGreaterThan(window('Dr', 80, 'carry').target);
    expect(window('7i', 70, 'carry').target).toBeGreaterThan(window('7i', 62, 'carry').target);
  });
});

describe('smash targets', () => {
  it('stays between the two published tour smash figures at every speed', () => {
    // Smash is a ratio that plateaus. 60-70 mph used to extrapolate a 7-iron to 1.40
    // by extending the line past the tours; the published figures are 1.34 (PGA) and
    // 1.36 (LPGA), so no speed should ask for more than the higher or less than the lower.
    for (const club of ['7i', '8i', 'PW', '5i'] as const) {
      const published = [tourRow(club, 'pga')?.smashFactor, tourRow(club, 'lpga')?.smashFactor]
        .filter((v): v is number => v !== undefined);
      if (published.length < 2) continue;
      for (const speed of [45, 55, 62, 70, 78, 92, 100, 115]) {
        const smash = window(club, speed, 'smashFactor').target;
        expect(smash, `${club} ${speed} mph`).toBeLessThanOrEqual(Math.max(...published) + 1e-9);
        expect(smash, `${club} ${speed} mph`).toBeGreaterThanOrEqual(Math.min(...published) - 1e-9);
      }
    }
  });
});

describe('extreme speeds', () => {
  it('keeps the driver attack target upward at every speed, agreeing with the driver rule', () => {
    // At 125 mph the old window targeted -2.9° while the rule called any negative driver attack a fault.
    for (const speed of [70, 85, 100, 115, 125, 150]) {
      expect(window('Dr', speed, 'attackAngle').target, `${speed} mph`).toBeGreaterThanOrEqual(1);
    }
  });

  it('never lets slow-speed carry collapse toward zero', () => {
    // The two-tour line reached zero near 25-30 mph; a 40 mph PW still carries 40+ yards.
    expect(window('PW', 40, 'carry').target).toBeGreaterThan(40);
    expect(window('PW', 30, 'carry').target).toBeGreaterThan(25);
    for (const speed of [30, 40, 55, 70, 90]) {
      const w = window('PW', speed, 'carry');
      expect(Number.isFinite(w.target) && w.target > 0, `${speed} mph`).toBe(true);
    }
  });
});

describe('irons judged by loft', () => {
  const seven = (loft?: number) => tourRowAt('7i', 'pga', loft)!;
  it('leaves a tour loft, a wood and a slip of the finger alone', () => {
    expect(seven()).toEqual(tourRow('7i', 'pga'));
    expect(seven(34)).toEqual(tourRow('7i', 'pga'));
    expect(seven(3)).toEqual(tourRow('7i', 'pga'));
    expect(tourRowAt('5w', 'pga', 18)).toEqual(tourRow('5w', 'pga'));
  });
  it('gives a 7-iron with a 6-iron loft the 6-iron flight at the 7-iron speed', () => {
    const six = tourRow('6i', 'pga')!;
    expect(seven(30)).toMatchObject({ clubSpeed: 92, attackAngle: -3.9, smashFactor: six.smashFactor, launchAngle: six.launchAngle });
    expect(seven(30).carry).toBeLessThan(six.carry);
    expect(seven(30).carry).toBeGreaterThan(176);
  });
  it('agrees with a robot on what 2.5 degrees does', () => {
    // Golf Digest 2026: 722 rpm and 3.2 mph between players and players distance irons.
    const [weak, strong] = [seven(33), seven(30.5)];
    expect(weak.spinRate - strong.spinRate).toBeGreaterThan(450);
    expect(weak.spinRate - strong.spinRate).toBeLessThan(800);
    expect((strong.smashFactor - weak.smashFactor) * 82).toBeGreaterThan(1.8);
    expect((strong.smashFactor - weak.smashFactor) * 82).toBeLessThan(3.6);
  });
  it('moves the ceiling and the targets with it', () => {
    expect(smashCeiling('7i', 32)!).toBeGreaterThan(smashCeiling('7i')!);
    const spin = (loft?: number) => personalOptimals('7i', 88, 'pga', undefined, loft)!.windows.find((w) => w.metric === 'spinRate')!.target;
    expect(spin(30)).toBeLessThan(spin() - 500);
  });
});
