import { describe, expect, it } from 'vitest';
import { diagnoseShots } from '../diagnose/index.js';
import { DRILLS } from '../diagnose/drills.js';
import type { Club, Shot } from '../schema.js';
import { prescribePractice } from './prescribe.js';

/** Golfers whose fault is known, so the practice they are sent to can be checked. */
const W = [0, 0.8, -0.9, 0.4, -0.5, 1.4, -1.3, 0.7, -0.7, 0.2, 1, -1.1];
const w = (i: number, k: number) => W[(i * k) % W.length]!;
const golfer = (club: Club, over: (i: number) => Partial<Shot>, n = 24): Shot[] => Array.from({ length: n }, (_, i) => {
  const dr = club === 'Dr';
  return {
    id: `${club}${i}`, source: 'trackman-csv', time: null, sequence: i, club, rawClub: club, flags: [],
    clubSpeed: (dr ? 96 : 84) + w(i, 1), ballSpeed: dr ? 140 : 112, smashFactor: (dr ? 1.46 : 1.33) + w(i, 5) * 0.008,
    attackAngle: dr ? 2 : -3.5, clubPath: w(i, 7), faceAngle: w(i, 11), faceToPath: w(i, 11) - w(i, 7),
    dynamicLoft: dr ? 14 : 26, spinLoft: 28, lowPointDistance: dr ? null : 3, impactOffset: w(i, 5) * 4, impactHeight: null,
    launchAngle: (dr ? 12.5 : 18) + w(i, 7) * 0.4, launchDirection: w(i, 11), spinRate: dr ? 2600 : 6800, spinAxis: 0,
    carry: (dr ? 230 : 155) + w(i, 5) * 3, total: 160, side: w(i, 11) * 4, curve: w(i, 7) * 2,
    apexHeight: 80, landingAngle: 46, targetDistance: null, proximity: null, shotScore: null, spinMeasured: true,
    ...over(i),
  } as Shot;
});
const work = (shots: Shot[]) => {
  const r = diagnoseShots(shots);
  const top = r.priorities[0]!.finding;
  const block = prescribePractice([top], r.profiles).blocks.find((b) => b.addresses.includes(top.id))!;
  return { id: top.id, drills: block.drills.map((d) => d.id), checks: block.targets.map((t) => t.metric), block, r };
};
const some = (i: number, bad: Partial<Shot>) => (i % 4 === 0 ? bad : {});
const shank = { smashFactor: 0.88, ballSpeed: 74, carry: 60, side: 44, impactOffset: -30, launchAngle: 11 };
const top = { smashFactor: 0.72, ballSpeed: 60, carry: 30, impactOffset: null, launchAngle: 2 };

describe('practice follows the cause', () => {
  it('sends a shanker to the heel gate, never to hit the heel on purpose', () => {
    const x = work(golfer('7i', (i) => some(i, shank)));
    expect(x.id).toBe('high-mishit-rate');
    expect(x.drills[0]).toBe('toe-heel-gate');
    expect(x.drills).not.toContain('strike-map');
    expect(x.block.setup.join(' ')).toMatch(/outside the toe/);
    expect(x.checks).toEqual(['badStrikes']);
  });
  it('sends a topper to low point work', () => {
    expect(work(golfer('7i', (i) => some(i, top))).drills[0]).toBe('powder-line-low-point');
  });
  it('finds a player who is simply aimed left, and checks aim before swing', () => {
    const x = work(golfer('7i', (i) => ({ side: -11 + w(i, 11) * 4, faceAngle: -3.8 + w(i, 11), clubPath: -3.8 + w(i, 7) })));
    expect(x.id).toBe('aim-off');
    expect(x.drills[0]).toBe('aim-reset');
    expect(x.r.findings.some((f) => f.id.startsWith('path-'))).toBe(false);
  });
  it('sends uneven speed to tempo, and never calls numbers with a driver', () => {
    const x = work(golfer('Dr', (i) => ({ clubSpeed: 96 + w(i, 5) * 5, carry: 230 + w(i, 5) * 22, smashFactor: 1.46 + w(i, 7) * 0.008 })));
    expect(x.id).toBe('carry-inconsistent');
    expect(x.drills[0]).toBe('tempo-ratio');
    expect(x.drills).not.toContain('call-the-number');
  });
  it('knows a path fix from a face fix', () => {
    // Face square, path left: straightening the path sends it straight.
    const byPath = diagnoseShots(golfer('7i', (i) => ({ clubPath: -5 + w(i, 7), faceToPath: 5, side: 14 + w(i, 11) * 4, curve: 14 })));
    expect(byPath.priorities[0]!.finding.id).toBe('path-out-to-in');
    // Path square, face open: only the face does.
    const byFace = diagnoseShots(golfer('7i', (i) => ({ faceAngle: 4, faceToPath: 4 - w(i, 7), side: 18 + w(i, 11) * 4, curve: 9 })));
    expect(byFace.priorities[0]!.finding.id).toBe('face-open-to-path');
  });
  it('never asks a club for more ball speed than it can give', () => {
    for (const club of ['Dr', '7i', 'SW'] as Club[]) {
      const targets = work(golfer(club, (i) => ({ smashFactor: (club === 'Dr' ? 1.38 : club === 'SW' ? 1.02 : 1.22) + w(i, 5) * 0.005 })));
      for (const t of targets.block.targets.filter((x) => x.metric === 'smashFactor')) {
        expect(t.value).toBeLessThan({ Dr: 1.5, '7i': 1.36, SW: 1.18 }[club as 'Dr']!);
      }
    }
  });
  it('does not call a player who tops one in four a scratch golfer', () => {
    const clean = diagnoseShots(golfer('7i', () => ({}))).handicap!;
    expect(diagnoseShots(golfer('7i', (i) => some(i, top))).handicap!.estimate).toBeGreaterThan(clean.estimate + 4);
  });
  it('charges a top more than a drive that merely lost a little', () => {
    const cost = (bad: Partial<Shot>) => diagnoseShots(golfer('Dr', (i) => some(i, bad))).priorities.find((p) => p.finding.id === 'high-mishit-rate')!.impact.courseStrokes;
    expect(cost(top)).toBeGreaterThan(2 * cost({ smashFactor: 1.33, carry: 208 }));
  });
  it('only names drills that exist', () => {
    for (const x of diagnoseShots(golfer('7i', (i) => some(i, shank))).findings) for (const d of x.drills) expect(DRILLS[d], d).toBeDefined();
  });
});
