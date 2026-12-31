import { describe, expect, it } from 'vitest';
import { ingest, NO_CONDITIONS, type Shot, type ShotSession } from '@swinglab/core';
import { SAMPLE_SESSIONS } from './sample.js';
import { buildBag, causes, flagged, read, SEA_LEVEL } from './data.js';
import {
  badList, clubLog, coachText, family, goodSwing, history, holds, problems, splitMiss, standing, tiring, tourLines,
} from './coach.js';
import { landing, strikeCost } from './coach.js';
import { gearFor, lieFit, readGear, SETS, withGear } from './gear.js';
import { badStrikeKinds } from '@swinglab/core';

let seed = 5;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd());
const blank = ingest(SAMPLE_SESSIONS[0]!, { handedness: 'right' }).session!;

interface Want { club?: Shot['club']; n?: number; face?: number; strike?: number; aim?: number; carry?: number; bad?: (i: number) => 'shank' | 'top' | null }
const balls = ({ club = '7i', n = 30, face = 1.2, strike = 4, aim = 0, carry = 160, bad = () => null }: Want): Shot[] =>
  Array.from({ length: n }, (_, i) => {
    const f = g() * face; const off = g() * strike; const kind = bad(i);
    const smash = kind === 'shank' ? 0.85 : kind === 'top' ? 0.7 : 1.34 - 0.0003 * off * off;
    return {
      ...blank.shots[0]!, id: `${club}${i}`, club, sequence: i, flags: [], targetDistance: null,
      clubSpeed: 86 + g(), smashFactor: smash, ballSpeed: 86 * smash,
      attackAngle: -3.5 + g() * 0.6, clubPath: g(), faceAngle: f, faceToPath: f, dynamicLoft: 25 + g() * 0.8, spinLoft: 28,
      lowPointDistance: 3, impactOffset: kind === 'shank' ? -38 : kind === 'top' ? 0 : off, impactHeight: 0,
      launchAngle: kind === 'top' ? 2 : 17 + g() * 0.6, launchDirection: f * 0.8, spinRate: 6900 + g() * 200, spinAxis: f * 2,
      carry: kind ? 40 : carry + g() * 4, total: carry + 6, side: kind ? 30 : aim + f * 5 + g() * 2, sideTotal: 0, curve: f * 3,
    };
  });
const day = (k: number, ...wants: Want[]): ShotSession => ({
  ...blank, id: `d${k}`, conditions: NO_CONDITIONS, startedAt: new Date(2026, 5, 30 - 7 * k), shots: wants.flatMap(balls),
});
const look = (all: ShotSession[]) => problems(all.map((s) => read(s, all)));

describe('what to work on, over several sessions', () => {
  it('keeps to the problem that is always there when one odd day says otherwise', () => {
    const tops = (every: number) => (i: number) => (i % every === 0 ? 'top' as const : null);
    const odd = [day(0, { face: 3.4, bad: tops(6) }), ...[1, 2, 3].map((k) => day(k, { bad: tops(4) }))];
    // On its own the newest session points at direction.
    expect(family(causes(read(odd[0]!, odd).report)[0]!.id)).toBe('direction');
    expect(family(look(odd)[0]!.finding.id)).toBe('strike');
    expect(history(look(odd)[0]!)).toMatch(/in all 4 of your recent sessions/);
  });
  it('remembers a club left at home last time, with its own numbers', () => {
    const list = look([day(0, { club: 'PW', carry: 125, strike: 3 }), day(1, { strike: 12 }), day(2, { strike: 12 })]);
    const seven = list.find((p) => p.finding.club === '7i')!;
    expect(seven.read.session.id).toBe('d1');
    expect(seven.of).toBe(2);
  });
  it('drops a problem that has gone', () => {
    const list = look([day(0, { strike: 3 }), day(1, { strike: 12 }), day(2, { strike: 12 })]);
    expect(list.some((p) => p.finding.id === 'strike-scattered')).toBe(false);
  });
  it('says nothing about history from one session', () => {
    for (const p of look([day(0, { strike: 12 })])) expect(history(p)).toBe('');
  });
});

describe('shanks and tops', () => {
  const clean = day(0, { n: 30 });
  const some = { ...clean, shots: [...clean.shots, ...balls({ n: 8, bad: (i) => (i % 2 ? 'top' : 'shank') }).map((s, i) => ({ ...s, id: `bad${i}` }))] };
  it('count in the bad-strike share and its spots, and move no other number', () => {
    const a = buildBag([clean]).clubs[0]!.profile; const b = buildBag([some]).clubs[0]!.profile;
    expect(b.mishitRate).toBeCloseTo(8 / 38, 5);
    for (const k of ['clubSpeed', 'carry', 'side', 'spinRate', 'faceToPath', 'smashFactor', 'impactOffset'] as const) {
      expect(b[k].median, k).toBe(a[k].median);
      expect(b[k].mad, k).toBe(a[k].mad);
    }
    expect(badList(badStrikeKinds(flagged(some)))).toBe('4 off the heel, 4 thin or topped');
  });
  it('do not touch the baseline the targets come from', () => {
    expect(read(some, [some, some]).report.optimals?.clubSpeed).toBe(read(clean, [clean, clean]).report.optimals?.clubSpeed);
  });
});

describe('against the tour', () => {
  it('measures a slower swing by its own speed, with the tour average beside it', () => {
    const p = buildBag([day(0, { carry: 163 })]).clubs[0]!.profile;
    const lines = tourLines(p, NO_CONDITIONS);
    const carry = lines.find((l) => l.key === 'carry')!;
    expect(carry.pga).toBe(176);
    expect(carry.yours!).toBeLessThan(168);
    expect(carry.there).toBe(true);
    expect(standing(lines).all).toBe(5);
  });
  it('puts altitude carries back at sea level', () => {
    const high = { ...day(0, {}), conditions: { ...NO_CONDITIONS, altitudeFeet: 5000, temperatureF: 70, raw: 'x' } };
    const bay = buildBag([high]).clubs[0]!.profile.carry.median;
    expect(buildBag([high], SEA_LEVEL).clubs[0]!.profile.carry.median).toBeCloseTo(bay / 1.058, 1);
    expect(clubLog([high], '7i', SEA_LEVEL)[0]!.carry).toBeCloseTo(bay / 1.058, 1);
  });
});

describe('patterns a coach would point out', () => {
  it('shows what a square, centered strike already does', () => {
    const swing = goodSwing(flagged(day(0, { n: 60, face: 3, strike: 7 })))!;
    expect(swing.offLine).toBeLessThan(swing.restOffLine);
  });
  it('finds the aim that keeps more balls on the green', () => {
    const h = holds(flagged(day(0, { n: 40, aim: 14 })), '7i', 13.9)!;
    expect(h.move).toBeLessThan(-9);
    expect(h.aimed).toBeGreaterThan(h.now);
  });
  it('spots short clubs left and long clubs right, and only then', () => {
    const bag = (a: number, b: number) => buildBag([day(0, { club: 'PW', aim: a, carry: 125 }, { club: '5i', aim: b, carry: 185 })]);
    expect(splitMiss(bag(-12, 16))).toMatchObject({ short: 'PW', long: '5i' });
    expect(splitMiss(bag(12, 16))).toBeNull();
    expect(splitMiss(bag(0, 0))).toBeNull();
  });
  it('notices bad strikes piling up late, and rarely when they do not', () => {
    const late = [0, 1, 2].map((k) => day(k, { n: 30, bad: (i) => (i > 20 && i % 3 === 0 ? 'top' : null) }));
    expect(tiring(late)).not.toBeNull();
    let wrong = 0;
    for (let t = 0; t < 60; t++) if (tiring([0, 1, 2].map((k) => day(k, { n: 30, bad: () => (rnd() < 0.15 ? 'top' : null) })))) wrong += 1;
    expect(wrong).toBeLessThan(9);
  });
  it('writes a report with every hole filled', () => {
    const all = [day(0, { strike: 11 }, { club: 'SW', n: 12, carry: 85 }), day(1, { strike: 11 })];
    const text = coachText(look(all), buildBag(all), all);
    expect(text).toMatch(/7-IRON/);
    expect(text).not.toMatch(/NaN|undefined|null|Infinity|—/);
  });
});

describe('the player\u2019s own irons', () => {
  const gear = gearFor('Takomo 101T', 4)!;
  it('move the targets without touching the saved session', () => {
    const s = day(0, {}); const own = withGear(s, gear);
    expect(s.shots[0]!.loft).toBeUndefined();
    const spin = (x: ShotSession) => tourLines(buildBag([x]).clubs[0]!.profile, NO_CONDITIONS).find((l) => l.key === 'spinRate')!;
    expect(spin(own).yours!).toBeLessThan(spin(s).yours! - 200);
    expect(spin(own).pga).toBe(spin(s).pga);
  });
  it('have seven falling lofts in every set', () => {
    for (const { sets } of SETS) for (const [name, l] of Object.entries(sets)) {
      expect(l.length, name).toBe(7);
      for (let i = 1; i < 7; i++) expect(l[i]!, name).toBeGreaterThan(l[i - 1]!);
    }
  });
  it('say when the lie fits and which way it turns the face when it does not', () => {
    const at = (v: number) => lieFit('7i', Array(9).fill(v), 175, gear);
    expect(at(66)).toMatch(/That fits/);
    expect(at(62)).toMatch(/left/);
    expect(at(71)).toMatch(/right/);
  });
  it('survive a damaged save', () => {
    expect(readGear('x')).toBeNull();
    expect(readGear({ set: 'a', lofts: { '7i': 'no', PW: 44 } })).toEqual({ set: 'a', lofts: { PW: 44 }, upright: 0 });
  });
});

describe('landing and strike', () => {
  it('says whether it stops on a green', () => {
    const at = (landingAngle: number) => landing(buildBag([{ ...day(0, {}), shots: balls({}).map((s) => ({ ...s, landingAngle })) }]).clubs[0]!.profile);
    expect(at(48)).toMatch(/steep enough/);
    expect(at(39)).toMatch(/45° or more/);
  });
  it('prices the toe at one club speed, and only when it is clear', () => {
    const list = Array.from({ length: 24 }, (_, i): Shot => ({ ...balls({ n: 1 })[0]!, id: `s${i}`, flags: [], impactOffset: i % 2 ? 14 : 0, clubSpeed: i % 2 ? 90 : 85, carry: i % 2 ? 164 : 165 }));
    expect(strikeCost(list)!.toe!.lost).toBeGreaterThan(8);
    expect(strikeCost(list)!.heel).toBeNull();
    expect(strikeCost(balls({ strike: 3 }))).toBeNull();
  });
});
