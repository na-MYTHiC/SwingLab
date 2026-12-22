/// <reference types="vite/client" />
import { beforeEach, describe, expect, it } from 'vitest';
import { ingest, type Finding, type ShotSession } from '@swinglab/core';
import { SAMPLE_SESSIONS } from './sample.js';
import { buildBag, causes, lastTime, newestFirst, planFor, progress, read, runKey, sameShots } from './data.js';
import { buttonFor, clubFor, headlineFor, plain } from './golf.js';
import { loadAll, loadTargets, replaceTargets, restoreBackup, save, saveTargets } from './storage.js';
import { activeRun, elapsed, fresh, pickUp, startRun } from './runState.js';

const memory = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
    removeItem: (k: string) => void memory.delete(k),
  },
});
beforeEach(() => memory.clear());

const parse = (input: { name: string; text: string }): ShotSession[] => {
  const { session } = ingest(input, { handedness: 'right' });
  return session ? [session] : [];
};
const order = (s: ShotSession[]) => newestFirst(s.map((session) => ({ session }))).map((x) => x.session);
const demo = order(SAMPLE_SESSIONS.flatMap(parse));
const raw = import.meta.glob(['../../../samples/*.csv', '../../../fixtures/*.csv'], { query: '?raw', import: 'default', eager: true });
const files = Object.entries(raw).flatMap(([path, text]) => parse({ name: path.split('/').pop()!, text: text as string }));
const everything = [...demo, ...files];

describe('what to work on', () => {
  it('says something whole about every problem in every file', () => {
    let seen = 0;
    for (const s of everything) {
      const { report } = read(s, [s]);
      for (const f of causes(report)) {
        const h = headlineFor(f, report.yardageBook.clubs.find((y) => y.club === f.club) ?? null);
        expect(h.say + h.meanwhile + buttonFor(h), f.id).not.toMatch(/NaN|undefined|null|\bDr\b|\d[iw]\b/);
        expect(h.say).toMatch(/\.$/);
        seen += 1;
      }
    }
    expect(seen).toBeGreaterThan(50);
  });

  it('opens the plan with the chosen problem and ends by measuring that club', () => {
    for (const s of everything) {
      const { report } = read(s, [s]);
      for (const focus of causes(report)) {
        for (const duration of [60, 120] as const) {
          const { blocks, totalMinutes } = planFor(report, focus, duration);
          const label = `${s.sourceRef} ${focus.id} ${focus.club} ${duration}`;
          expect(blocks[0]!.id, label).toBe('rx-warmup');
          expect(blocks[1]!.addresses, label).toContain(focus.id);
          expect(blocks.at(-1)!.id, label).toBe('rx-shot-analysis');
          if (focus.club) expect(blocks.at(-1)!.club, label).toBe(focus.club);
          expect(totalMinutes, label).toBe(duration);
        }
      }
    }
  });

  it('keeps runs of different plans apart', () => {
    const [a, b] = causes(read(demo[0]!, demo).report);
    expect(runKey('s', 60, a!)).not.toBe(runKey('s', 60, b!));
  });
});

describe('the bag', () => {
  it('leaves out shots played to a set distance and says which clubs that costs', () => {
    const bag = buildBag(demo);
    expect(bag.clubs.map((c) => c.club)).toEqual(['Dr', '5i', '7i', 'PW']);
    expect(bag.partial).toEqual(expect.arrayContaining(['8i', '9i', 'GW', 'SW']));
    for (const c of bag.clubs) expect(c.shots.every((s) => s.targetDistance === null)).toBe(true);
  });

  it('does not average a club across a real change, or drop history for noise', () => {
    let seed = 11;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd());
    const day = (k: number, mean: number, sd: number, n: number): ShotSession => ({
      ...demo[0]!, id: `d${k}`, startedAt: new Date(2026, 0, 30 - k),
      shots: Array.from({ length: n }, (_, i) => ({ ...demo[0]!.shots[0]!, id: `${i}`, club: '7i' as const, targetDistance: null, carry: mean + g() * sd })),
    });
    const changed = buildBag([day(0, 155, 6, 20), day(1, 155, 6, 20), day(2, 170, 6, 20)]).clubs[0]!;
    expect(changed.shots).toHaveLength(40);
    let dropped = 0;
    for (let t = 0; t < 100; t++) {
      if (buildBag(Array.from({ length: 6 }, (_, k) => day(k, 230, 20, 8))).clubs[0]!.shots.length < 48) dropped += 1;
    }
    expect(dropped).toBeLessThan(12);
  });

  it('gives every pooled ball its own identity', () => {
    const twice = buildBag([demo[0]!, { ...demo[0]!, id: 'other', startedAt: new Date(2026, 0, 1) }]).clubs[0]!.shots;
    expect(new Set(twice.map((x) => x.id)).size).toBe(twice.length);
  });

  it('believes the newest session when a club has clearly changed', () => {
    const longer = { ...demo[0]!, id: 'new', shots: demo[0]!.shots.map((s) => (s.club === '7i' ? { ...s, carry: s.carry! + 25 } : s)) };
    const seven = buildBag([longer, ...demo.slice(1)]).clubs.find((c) => c.club === '7i')!;
    expect(seven.yardage!.typical).toBeGreaterThan(165);
  });

  it('never hands you a driver off the grass, or a club that cannot get there', () => {
    const book = buildBag(demo).clubs.flatMap((c) => (c.yardage ? [c.yardage] : []));
    for (let d = 40; d <= 300; d += 5) {
      const says = clubFor(d, book);
      expect(says).not.toMatch(/NaN|undefined/);
      if (/driver/i.test(says) && !/Out of reach/.test(says)) expect(says).toMatch(/off a tee/i);
    }
    expect(clubFor(150, book)).toMatch(/^7-iron/);
    expect(clubFor(150, [])).toBe('');
  });
});

describe('last time', () => {
  const target = (over: object) => ({
    id: 'smashFactor:7i', metric: 'smashFactor', club: '7i', comparator: 'at-least', value: 1, unit: '', baseline: 1, label: 'x', ...over,
  });
  it('counts only what this session measured, once each', () => {
    saveTargets(demo[1]!.id, [target({}), target({}), target({ id: 'smashFactor:LW', club: 'LW' }), target({ id: 'u', metric: 'unusableRate', club: null, baseline: 0 })]);
    expect(lastTime(demo[0]!, demo)!.results).toHaveLength(1);
  });
  it('looks further back when the last session set nothing measurable', () => {
    saveTargets(demo[1]!.id, [target({ id: 'smashFactor:LW', club: 'LW' })]);
    saveTargets(demo[2]!.id, [target({})]);
    expect(lastTime(demo[0]!, demo)!.since).toEqual(demo[2]!.startedAt);
  });
  it('stays quiet with nothing to compare', () => expect(lastTime(demo[0]!, demo)).toBeNull());
});

describe('progress', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd());
  const career = (spread: number[], face: number[]): ShotSession[] => spread.map((q, k) => ({
    ...demo[0]!, id: `s${k}`, startedAt: new Date(2026, 0, 1 + 7 * k),
    shots: Array.from({ length: 24 }, (_, i) => ({
      ...demo[0]!.shots[0]!, id: `${k}-${i}`, club: i % 2 ? ('7i' as const) : ('Dr' as const), flags: [], targetDistance: null,
      carry: (i % 2 ? 150 : 234) * (1 + g() * 0.05 * q), impactOffset: g() * 9 * q, faceToPath: face[k]! + g() * 2,
    })),
  }));
  const share = (want: string, spread: number[], face: number[]) => {
    let n = 0;
    for (let i = 0; i < 120; i++) if (progress(career(spread, face)).direction === want) n += 1;
    return n / 120;
  };
  it('calls a player who has not changed steady', () =>
    expect(share('holding', [1, 1, 1, 1, 1, 1], [2, 2, 2, 2, 2, 2])).toBeGreaterThan(0.75));
  it('notices real improvement and real decline', () => {
    expect(share('better', [1.25, 1.2, 1.1, 0.95, 0.85, 0.75], [5, 4.5, 4, 3, 2, 1])).toBeGreaterThan(0.95);
    expect(share('slipping', [0.75, 0.85, 0.95, 1.1, 1.2, 1.25], [1, 2, 3, 4, 4.5, 5])).toBeGreaterThan(0.9);
  });
  it('does not read noise in a short history as a change of curve', () => {
    let called = 0;
    for (let t = 0; t < 150; t++) {
      const three = [0, 1, 2].map((k) => ({
        ...demo[0]!, id: `n${k}`, startedAt: new Date(2026, 0, 1 + 7 * k),
        shots: Array.from({ length: 10 }, (_, i) => ({
          ...demo[0]!.shots[0]!, id: `${k}-${i}`, club: '7i' as const, flags: [], targetDistance: null, impactOffset: null,
          carry: 150 + g() * 7, faceToPath: 3 + g() * 3.5,
        })),
      }));
      if (['better', 'slipping', 'mixed'].includes(progress(three).direction)) called += 1;
    }
    expect(called / 150).toBeLessThan(0.15);
  });
  it('does not guess from two sessions', () => expect(progress(demo.slice(0, 2)).direction).toBe('unknown'));
});

it('recognises the same export under another name', () => {
  const copy = parse({ ...SAMPLE_SESSIONS[0]!, name: 'renamed.csv' })[0]!;
  const original = parse(SAMPLE_SESSIONS[0]!)[0]!;
  expect(copy.id).not.toBe(original.id);
  expect(sameShots(copy, original)).toBe(true);
  expect(sameShots(demo[0]!, demo[1]!)).toBe(false);
});

it('writes club codes as words', () => {
  expect(plain('Strike block with the 7i and Dr, 3 PWs')).toBe('Strike block with the 7-iron and driver, 3 pitching wedges');
});

describe('keeping what was saved', () => {
  it('opens the rest of the history when one entry is damaged', () => {
    save(demo[0]!); save(demo[1]!);
    const raw = JSON.parse(memory.get('swinglab.sessions.v1')!) as unknown[];
    memory.set('swinglab.sessions.v1', JSON.stringify([{ session: { id: 'x' } }, null, ...raw]));
    expect(loadAll()).toHaveLength(2);
    save(demo[2]!);
    expect(loadAll()).toHaveLength(3);
  });
  it('refuses damaged entries from a backup and says so', () => {
    save(demo[0]!);
    const r = restoreBackup(JSON.stringify({ app: 'swinglab', version: 1, sessions: [{ session: { id: 'x' } }], targets: {} }));
    expect(r.message).toMatch(/1 damaged/);
    expect(loadAll()).toHaveLength(1);
  });
  it('keeps a copy of a store it cannot read before anything writes over it', () => {
    memory.set('swinglab.sessions.v1', '[{"broken');
    expect(loadAll()).toEqual([]);
    expect(memory.get('swinglab.sessions.v1.unreadable')).toBe('[{"broken');
  });
  it('never makes room by deleting sessions', () => {
    save(demo[0]!); save(demo[1]!);
    const set = localStorage.setItem;
    localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
    try {
      expect(() => save(demo[2]!)).toThrow();
      replaceTargets(demo[0]!.id, [{ id: 'a' }]);
    } finally { localStorage.setItem = set; }
    expect(loadAll()).toHaveLength(2);
  });
  it('swaps targets without a moment where there are none', () => {
    saveTargets('s', [{ id: 'old' }]);
    replaceTargets('s', [{ id: 'new' }]);
    expect(loadTargets('s')).toEqual([{ id: 'new' }]);
  });
});

describe('a practice under way', () => {
  const plan = planFor(read(demo[0]!, demo).report, null, 60);
  it('can be found again whatever else changes', () => {
    startRun({ key: 'a', topic: 'driver distance', practice: plan });
    expect(activeRun()?.topic).toBe('driver distance');
  });
  it('does not count a night as practice', () => {
    const s = { ...fresh('a', 0), banked: 60_000 };
    const morning = 10 * 3_600_000;
    expect(elapsed(pickUp(s, morning), morning)).toBe(60_000);
    expect(elapsed(pickUp(s, 300_000), 300_000)).toBe(360_000);
  });
});

describe('what to work on first', () => {
  const files = import.meta.glob('../../../{samples,fixtures}/*.csv', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  it('leads with the problem that costs the most, in every sample file', () => {
    expect(Object.keys(files).length).toBeGreaterThan(5);
    for (const [name, text] of Object.entries(files)) {
      const session = ingest({ name, text }, { handedness: 'right' }).session;
      if (!session) continue;
      const { report } = read(session, [session]);
      const cost = (f: Finding) => report.priorities.find((p) => p.finding === f)!.impact.courseStrokes;
      const list = causes(report);
      if (list.length === 0) continue;
      const worst = Math.max(...list.map(cost));
      expect(cost(list[0]!), name).toBeGreaterThanOrEqual(worst * 0.6);
    }
  });
});
