import { describe, expect, it } from 'vitest';
import { buildClubProfiles } from '../stats/dispersion.js';
import type { Club, Shot } from '../schema.js';
import type { Finding } from './types.js';
import { strokesCost, strokesFrom } from './cost.js';
import { prioritise } from './causes.js';

const finding = (id: string, club: Club): Finding =>
  ({ id, club, severity: 'major', confidence: 'high', title: id, detail: '', evidence: [], drills: [] });

function shots(club: Club, o: { carry: number; side?: number; depth?: number; wide?: number; speed?: number; smash?: number; aoa?: number }): Shot[] {
  return Array.from({ length: 20 }, (_, i) => {
    const a = Math.sin(i * 2.4) * 1.2;
    const b = Math.cos(i * 1.7) * 1.2;
    return {
      id: `${club}${i}`, club, flags: [], clubSpeed: o.speed ?? 85, ballSpeed: 115, smashFactor: o.smash ?? 1.33,
      carry: o.carry + a * (o.depth ?? 5), side: (o.side ?? 0) + b * (o.wide ?? 5), attackAngle: o.aoa ?? -3,
      spinRate: 6500, launchAngle: 17, launchDirection: 0, faceToPath: 0, clubPath: 0, faceAngle: 0, dynamicLoft: 25,
      spinLoft: 28, lowPointDistance: 3, impactOffset: 0, impactHeight: 0, spinAxis: 0, curve: 0, total: o.carry + 5,
      apexHeight: 80, landingAngle: 45, targetDistance: null,
    } as unknown as Shot;
  });
}

describe('what a fault costs', () => {
  it('rises with distance from the hole, and flattens once every green is missed', () => {
    const at = [3, 10, 30, 80, 150].map(strokesFrom);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const slope = (a: number, b: number) => (strokesFrom(b) - strokesFrom(a)) / (b - a);
    expect(slope(30, 80)).toBeGreaterThan(slope(80, 130));
  });


  it('grows with the size of the miss instead of charging every slice the same', () => {
    const cost = (side: number) => strokesCost(finding('face-open-to-path', 'Dr'), buildClubProfiles(shots('Dr', { carry: 230, side, wide: 14 })))!;
    expect(cost(35)).toBeGreaterThan(cost(12) * 2);
  });

  it('puts the most damaging fault first', () => {
    const profiles = buildClubProfiles([
      ...shots('Dr', { carry: 220, side: 38, wide: 18, speed: 95, smash: 1.45 }),
      ...shots('PW', { carry: 110, wide: 4, depth: 4 }),
    ]);
    const order = prioritise([finding('carry-inconsistent', 'PW'), finding('face-open-to-path', 'Dr')], profiles);
    expect(order[0]!.finding.club).toBe('Dr');
  });

  it('charges nothing much for a pattern that is already tight', () => {
    expect(strokesCost(finding('dispersion-wide', '7i'), buildClubProfiles(shots('7i', { carry: 160, wide: 4, depth: 4 })))!).toBeLessThan(0.15);
  });

  it('prices a downward driver by the carry it gives away', () => {
    const at = (aoa: number) => strokesCost(finding('driver-negative-aoa', 'Dr'), buildClubProfiles(shots('Dr', { carry: 210, speed: 95, aoa })))!;
    expect(at(-5)).toBeGreaterThan(at(-1));
    expect(at(-5)).toBeLessThan(1.5);
  });
});
