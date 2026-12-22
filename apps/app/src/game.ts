import {
  handicapFromPattern, type Achievement, type Club, type SessionReport, type ShotSession,
} from '@swinglab/core';
import type { BagClub } from './data.js';
import { clubName } from './golf.js';

/**
 * The game.
 *
 * Points come from playing better, not from hitting more: a session is worth
 * its score, once a day, and everything on top is for something that changed (a
 * badge, a record, a target hit, a test beaten). Nothing pays for volume or for
 * one big swing, because both can be farmed and neither makes anybody better.
 *
 * All of it is worked out from the sessions themselves, so deleting one takes
 * its points with it and restoring a backup brings the whole career back.
 */

/** The few things the game needs from a session, kept so history is read once. */
export interface Facts {
  id: string;
  day: string | null;
  shots: number;
  score: number | null;
  earned: { id: string; name: string; tier: Achievement['tier'] }[];
  hits: number;
  clubs: Partial<Record<Club, { n: number; carry: number; width: number; smash: number }>>;
}

const dayOf = (d: Date | null) =>
  (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : null);

export function factsOf(session: ShotSession, report: SessionReport, hits: number): Facts {
  const clubs: Facts['clubs'] = {};
  for (const p of report.profiles) {
    // Wide enough for eight shots in ten, as everywhere else in the app.
    const width = p.side.mad * 2.56;
    if (p.representativeCount < 10 || p.distinctTargets > 1 || !width || !Number.isFinite(p.carry.median)) continue;
    clubs[p.club] = { n: p.representativeCount, carry: p.carry.median, width, smash: p.smashFactor.median };
  }
  return {
    id: session.id, day: dayOf(session.startedAt), shots: report.shotCount,
    score: report.score?.total ?? null,
    earned: report.achievements.filter((a) => a.earned).map(({ id, name, tier }) => ({ id, name, tier })),
    hits, clubs,
  };
}

/** A test scored in the bay, or an hour finished. */
export type Log =
  | { kind: 'test'; at: string; id: string; name: string; score: number }
  | { kind: 'practice'; at: string; topic: string };

const BADGE_XP = { bronze: 25, silver: 50, gold: 100 } as const;
const RECORD_XP = 40;
const TARGET_XP = 25;
const PRACTICE_XP = 40;

export interface Record_ { id: string; label: string; value: string; session: string }
export interface Gain { xp: number; parts: { label: string; xp: number }[]; badges: Facts['earned']; records: Record_[] }

export interface Career {
  xp: number;
  level: number;
  title: string;
  /** Points into this level, and what the level takes. */
  into: number;
  need: number;
  /** Weeks in a row with practice in them. */
  weeks: number;
  bestWeeks: number;
  /** This week already counts. */
  safe: boolean;
  badges: Map<string, string | null>;
  records: Record_[];
  gains: Map<string, Gain>;
  tests: Map<string, number>;
}

const TITLES: [number, string][] = [
  [1, 'Rookie'], [3, 'Regular'], [5, 'Grinder'], [8, 'Shotmaker'], [12, 'Flusher'], [16, 'Stick'], [20, 'Tour ready'],
];
export const titleFor = (level: number) => [...TITLES].reverse().find(([l]) => level >= l)![1];
const needFor = (level: number) => 150 + 50 * (level - 1);

export function levelOf(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let into = Math.max(0, Math.round(xp));
  while (into >= needFor(level)) { into -= needFor(level); level += 1; }
  return { level, into, need: needFor(level) };
}

/** Monday of the week, as a day number, so weeks can be counted. */
function weekOf(day: string): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const n = Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
  return Math.floor((n + 3) / 7);
}

/** A run of weeks survives one week off; people have lives and rain. */
export function weekRun(days: string[], today: string): { weeks: number; best: number; safe: boolean } {
  const weeks = [...new Set(days.map(weekOf))].sort((a, b) => a - b);
  const now = weekOf(today);
  let best = 0;
  let run = 0;
  let last = -Infinity;
  for (const w of weeks) {
    run = w - last <= 2 ? run + 1 : 1;
    best = Math.max(best, run);
    last = w;
  }
  return { weeks: now - last <= 2 ? run : 0, best, safe: last === now };
}

/** `facts` oldest first. */
export function career(facts: Facts[], logs: Log[], now = new Date()): Career {
  const badges = new Map<string, string | null>();
  const gains = new Map<string, Gain>();
  const best = new Map<string, { value: number; record: Record_ }>();
  const paid = new Set<string>();
  let xp = 0;

  for (const f of facts) {
    const gain: Gain = { xp: 0, parts: [], badges: [], records: [] };
    const pay = (label: string, amount: number) => { gain.parts.push({ label, xp: amount }); gain.xp += amount; };

    // One session a day pays in full, so splitting an hour into three files does not.
    if (f.day === null || !paid.has(f.day)) {
      pay(f.score === null ? 'Session' : `Session score ${f.score}`, Math.round((f.score ?? 40) * (f.shots >= 15 ? 1 : 0.5)));
      if (f.day) paid.add(f.day);
    }
    if (f.hits > 0) pay(f.hits === 1 ? '1 target hit' : `${f.hits} targets hit`, f.hits * TARGET_XP);

    for (const b of f.earned) {
      if (badges.has(b.id)) continue;
      badges.set(b.id, f.day);
      gain.badges.push(b);
    }
    if (gain.badges.length > 0) {
      pay(gain.badges.length === 1 ? 'New badge' : `${gain.badges.length} new badges`, gain.badges.reduce((n, b) => n + BADGE_XP[b.tier], 0));
    }

    const beat = (id: string, label: string, value: number, text: string, higher: boolean) => {
      const old = best.get(id);
      if (old && (higher ? value <= old.value : value >= old.value)) return;
      const record: Record_ = { id, label, value: text, session: f.id };
      best.set(id, { value, record });
      // The first of anything is a starting line, not a record.
      if (old) gain.records.push(record);
    };
    if (f.score !== null) beat('score', 'Best session', f.score, String(f.score), true);
    for (const [club, c] of Object.entries(f.clubs) as [Club, NonNullable<Facts['clubs'][Club]>][]) {
      beat(`width:${club}`, `Tightest ${clubName(club)}`, Math.round(c.width), `${Math.round(c.width)} yds wide`, false);
      if (Number.isFinite(c.smash)) {
        beat(`smash:${club}`, `Purest ${clubName(club)}`, Math.round(c.smash * 100), `${c.smash.toFixed(2)} smash`, true);
      }
    }
    if (gain.records.length > 0) {
      pay(gain.records.length === 1 ? 'Personal best' : `${gain.records.length} personal bests`, Math.min(3, gain.records.length) * RECORD_XP);
    }
    gains.set(f.id, gain);
    xp += gain.xp;
  }

  const tests = new Map<string, number>();
  const practised = new Set<string>();
  for (const log of logs) {
    if (log.kind === 'test') {
      const old = tests.get(log.id);
      // Points for beating yourself, so ten easy tests are worth one.
      if (old === undefined) xp += log.score * 5;
      else if (log.score > old) xp += (log.score - old) * 10;
      tests.set(log.id, Math.max(old ?? 0, log.score));
    } else {
      const day = log.at.slice(0, 10);
      if (!practised.has(day)) xp += PRACTICE_XP;
      practised.add(day);
    }
  }

  const days = [...facts.flatMap((f) => (f.day ? [f.day] : [])), ...practised];
  const run = weekRun(days, dayOf(now)!);
  const { level, into, need } = levelOf(xp);
  const order = (r: Record_) => (r.id === 'score' ? 0 : r.id.startsWith('width') ? 1 : 2);
  return {
    xp, level, title: titleFor(level), into, need,
    weeks: run.weeks, bestWeeks: run.best, safe: run.safe,
    badges, gains, tests,
    records: [...best.values()].map((b) => b.record).sort((a, b) => order(a) - order(b)),
  };
}

/* ------------------------------------------------------------ club ranks */

export type Tier = 'Unranked' | 'Bronze' | 'Silver' | 'Gold' | 'Tour';
export interface ClubRank { tier: Tier; next: Tier | null; progress: number; why: string }

const TOUR = -2;
const STEPS: { tier: Tier; at: number }[] = [
  { tier: 'Bronze', at: 22 }, { tier: 'Silver', at: 13 }, { tier: 'Gold', at: 5 }, { tier: 'Tour', at: TOUR },
];

/**
 * A club's rank is how close it finishes to the target for its distance, on the
 * same scale as the handicap estimate. Short shots get an allowance: even tour
 * players finish further away, as a share of the distance, from sixty yards.
 */
export function rankClub(c: BagClub): ClubRank {
  const p = c.profile;
  if (p.representativeCount < 10) {
    return { tier: 'Unranked', next: 'Bronze', progress: p.representativeCount / 10, why: `Hit ${10 - p.representativeCount} more to rank it` };
  }
  // The pattern is good strikes only, so the bad ones are charged here: about
  // three quarters of a stroke each, over the thirty-odd full swings in a round.
  const wasted = Math.max(0, p.mishitRate - 0.05) * 25;
  // No better than Tour before that, or a tight enough pattern would hide any number of them.
  const level = Math.max(TOUR, handicapFromPattern({
    sigmaSide: p.side.mad, sigmaCarry: p.carry.mad, carry: p.carry.median, biasSide: p.side.median,
  }) - Math.max(0, 100 - p.carry.median) * 0.25) + wasted;
  if (!Number.isFinite(level)) return { tier: 'Unranked', next: 'Bronze', progress: 0, why: 'Not enough direction data' };
  const reached = STEPS.filter((s) => level <= s.at);
  const at = reached[reached.length - 1];
  const next = STEPS[reached.length] ?? null;
  const from = at ? at.at : 40;
  return {
    tier: at?.tier ?? 'Unranked', next: next?.tier ?? null,
    progress: next ? Math.max(0.03, Math.min(0.99, (from - level) / (from - next.at))) : 1,
    why: next ? `${wasted >= 3 ? 'Cut out the bad strikes' : 'Tighten it'} to reach ${next.tier}` : 'As tight as the tours',
  };
}

/* ---------------------------------------------------------------- quests */

export interface Quest { id: string; title: string; detail: string; progress: number; done: boolean; xp: number }

export function quests(args: {
  test: { id: string; name: string; today: number | null } | null;
  since: string | null;
  logs: Log[];
  clubs: { club: Club; rank: ClubRank }[];
  badges: Achievement[];
  career: Pick<Career, 'weeks' | 'safe'>;
}): Quest[] {
  const out: Quest[] = [];
  if (args.test) {
    const { test } = args;
    const goal = Math.min(10, Math.max(3, (test.today ?? 3) + 2));
    const best = Math.max(0, ...args.logs.flatMap((l) =>
      (l.kind === 'test' && l.id === test.id && (!args.since || l.at.slice(0, 10) >= args.since) ? [l.score] : [])));
    out.push({
      id: 'test', title: `Score ${goal} in the ${test.name}`,
      detail: best > 0 ? `Best so far ${best}` : test.today === null ? 'Part of your next practice' : `You would have scored ${test.today} last session`,
      progress: Math.min(1, best / goal), done: best >= goal, xp: goal * 5,
    });
  }
  const club = args.clubs.filter((c) => c.rank.next).sort((a, b) => b.rank.progress - a.rank.progress)[0];
  if (club) {
    out.push({
      id: 'club', title: club.rank.tier === 'Unranked' ? `Rank your ${clubName(club.club)}` : `Take your ${clubName(club.club)} to ${club.rank.next}`,
      detail: club.rank.why, progress: club.rank.progress, done: false, xp: 0,
    });
  }
  const badge = [...args.badges].sort((a, b) => b.progress - a.progress)[0];
  if (badge) {
    out.push({ id: 'badge', title: badge.name, detail: badge.requirement, progress: Math.min(0.99, badge.progress), done: false, xp: BADGE_XP[badge.tier] });
  }
  if (!args.career.safe) {
    out.unshift({
      id: 'week', title: args.career.weeks > 0 ? `Keep your ${args.career.weeks} week run going` : 'Practice this week',
      detail: 'Add a session or finish a practice', progress: 0, done: false, xp: PRACTICE_XP,
    });
  }
  return out.slice(0, 3);
}

/* --------------------------------------------------------------- storage */

const FACTS = 'swinglab.facts.v1';
const LOG = 'swinglab.log.v1';

function get<T>(key: string, or: T): T {
  try { return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? or; } catch { return or; }
}
function put(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* worked out again next time */ }
}

/** Facts depend on the engine that read the session, so they carry its version. */
export function savedFacts(version: string): Record<string, Facts> {
  const saved = get<{ version: string; facts: Record<string, Facts> } | null>(FACTS, null);
  return saved?.version === version && saved.facts ? saved.facts : {};
}
export const saveFacts = (version: string, facts: Record<string, Facts>) => put(FACTS, { version, facts });

export const loadLogs = (): Log[] => {
  const logs = get<Log[]>(LOG, []);
  return Array.isArray(logs) ? logs.filter((l) => l && typeof l.at === 'string' && (l.kind === 'practice' || Number.isFinite(l.score))) : [];
};
export const saveLogs = (logs: Log[]) => put(LOG, logs);
export const stamp = (now = new Date()) => `${dayOf(now)}T${now.toTimeString().slice(0, 8)}`;

/* --------------------------------------------------------- career badges */

/**
 * The long game. Session badges can be won in one good hour; these take a
 * season, and none of them can be bought with a bucket of balls.
 */
export function careerBadges(c: Career, ranks: ClubRank[], facts: Facts[]): Achievement[] {
  const tests = [...c.tests.values()];
  const best = Math.max(0, ...tests);
  const ranked = (tier: Tier) => ranks.filter((r) => STEPS.findIndex((s) => s.tier === r.tier) >= STEPS.findIndex((s) => s.tier === tier)).length;
  const records = [...c.gains.values()].reduce((n, g) => n + g.records.length, 0);
  const hits = facts.reduce((n, f) => n + f.hits, 0);
  const strong = facts.filter((f) => (f.score ?? 0) >= 80).length;
  const make = (id: string, name: string, tier: Achievement['tier'], requirement: string, have: number, need: number): Achievement =>
    ({ id, name, tier, requirement, meaning: '', earned: have >= need, progress: Math.min(1, have / need) });
  return [
    make('run-3', 'Three Weeks', 'bronze', 'Practice three weeks running, with one week off allowed', c.bestWeeks, 3),
    make('run-8', 'Two Months', 'silver', 'Practice eight weeks running, with one week off allowed', c.bestWeeks, 8),
    make('run-20', 'All Season', 'gold', 'Practice twenty weeks running, with one week off allowed', c.bestWeeks, 20),
    make('test-7', 'Seven Up', 'silver', 'Score 7 or more in any ten-ball test', best, 7),
    make('test-10', 'Perfect Ten', 'gold', 'Score 10 in any ten-ball test', best, 10),
    make('tests-5', 'All Rounder', 'silver', 'Take five different ten-ball tests', tests.length, 5),
    make('hits-10', 'On Target', 'silver', 'Hit ten practice targets', hits, 10),
    make('records-10', 'Record Breaker', 'silver', 'Set ten personal bests', records, 10),
    make('strong-5', 'No Fluke', 'silver', 'Five sessions scoring 80 or better', strong, 5),
    make('silver-bag', 'Silver Bag', 'silver', 'Six clubs ranked Silver or better', ranked('Silver'), 6),
    make('gold-bag', 'Gold Bag', 'gold', 'Eight clubs ranked Gold or better', ranked('Gold'), 8),
    make('tour-club', 'Tour Issue', 'gold', 'Take one club to Tour', ranked('Tour'), 1),
  ];
}
