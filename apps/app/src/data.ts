import {
  buildClubProfiles, buildTrends, buildYardageBook, carryFactor, compareClubs, diagnoseSession,
  evaluateTargets, findingKey, markImplausible, markMishits, markUnusable, prescribePractice,
  trendableClubs, buildBaseline, NO_CONDITIONS,
  type Club, type ClubProfile, type ClubYardage, type Conditions, type Finding, type PracticeDuration,
  type PracticeSession, type PracticeTarget, type SessionReport, type Shot, type ShotSession,
  type TargetResult, type Trend,
} from '@swinglab/core';
import type { Group } from './components/Field.js';
import { loadTargets } from './storage.js';

/**
 * Everything the screens show that spans more than one engine call.
 *
 * Kept apart from React so the rules (which sessions count towards a club,
 * what makes a season "better", which problem a plan opens with) can be tested
 * without a screen.
 */

/** Newest practice first; undated sessions last, whatever order they came in. */
export function newestFirst<T extends { session: ShotSession }>(list: T[]): T[] {
  return [...list].sort((a, b) =>
    (b.session.startedAt?.getTime() ?? -Infinity) - (a.session.startedAt?.getTime() ?? -Infinity) || 0);
}

/** The engine writes flags onto the shots it is given, so it gets its own. */
export const cloneSession = (s: ShotSession): ShotSession =>
  ({ ...s, shots: s.shots.map((x) => ({ ...x, flags: [] })) });

/** Its own copies of a session's shots, each marked good or bad. */
export function flagged(s: ShotSession): Shot[] {
  const shots = cloneSession(s).shots;
  markImplausible(shots); markUnusable(shots); markMishits(shots);
  return shots;
}
const goodShots = (s: ShotSession): Shot[] => flagged(s).filter((x) => x.flags.length === 0);

export interface Read { session: ShotSession; report: SessionReport }

export function read(session: ShotSession, all: ShotSession[]): Read {
  const own = cloneSession(session);
  const baseline = buildBaseline(all, { upTo: session.startedAt });
  return { session: own, report: diagnoseSession(own, { baseline }) };
}

/* ------------------------------------------------------------------ focus */

/** A finding about a gap is only real if both clubs were hit in full. */
function falseGap(f: Finding, report: SessionReport): boolean {
  if (!f.id.startsWith('gap-')) return false;
  const partial = new Set<string>(report.yardageBook.omitted.map((o) => o.club));
  return f.evidence.some((e) => e.label.endsWith(' carry') && partial.has(e.label.slice(0, -6)));
}

/** What to work on, dearest first by strokes a round. */
export function causes(report: SessionReport): Finding[] {
  const cost = new Map(report.priorities.map((p) => [findingKey(p.finding), p.impact.courseStrokes]));
  const of = (f: Finding) => cost.get(findingKey(f)) ?? 0;
  const list = report.priorities
    .filter((p) => !falseGap(p.finding, report)
      // A slight fault does not get to stand in for an expensive one it only
      // partly explains; past twice its cost, the symptom is the job.
      && (p.explainedBy === null || of(p.finding) > 2 * (cost.get(p.explainedBy) ?? 0)))
    .map((p) => p.finding)
    .sort((a, b) => of(b) - of(a));
  return strikeFirst(list, of);
}

export function strikeFirst(list: Finding[], of: (f: Finding) => number): Finding[] {
  // Face and path measured off a wandering strike mostly describe the strike, so
  // when the two cost much the same on one club, strike goes first.
  for (let i = 1; i < list.length; i++) {
    const f = list[i]!;
    if (!STRIKE.test(f.id)) continue;
    const j = list.findIndex((o, k) => k < i && o.club === f.club && DIRECTION.test(o.id) && of(f) >= of(o) * 0.6);
    if (j >= 0) list.splice(j, 0, ...list.splice(i, 1));
  }
  return list;
}
const STRIKE = /^(strike-|low-point|high-mishit)/;
const DIRECTION = /^(face-|path-)/;

/**
 * A plan that opens with the chosen problem and ends by measuring it.
 *
 * One problem per booking. Given several, the engine shares the hour out, and an
 * hour booked for a driver problem spent twenty minutes on the 7-iron and
 * fifteen on the driver. The closing recorded set uses the same club, so the
 * next import can tell whether the hour worked.
 */
export function planFor(report: SessionReport, focus: Finding | null, duration: PracticeDuration): PracticeSession {
  const profiles = focus?.club
    ? report.profiles.map((p) => (p.club === focus.club ? { ...p, shotCount: 1e6 } : p))
    : report.profiles;
  const plan = prescribePractice(focus ? [focus] : [], profiles, {
    duration,
  });
  return plan;
}

export const runKey = (sessionId: string, duration: PracticeDuration, focus: Finding | null): string =>
  `${sessionId}:${duration}:${focus ? findingKey(focus) : 'none'}`;

/* -------------------------------------------------------------- last time */

/**
 * Did the last plan work?
 *
 * Looks back to the newest earlier session whose targets this one can actually
 * measure. A target nobody hit a ball at is not a miss, and "no duffs" is not
 * an achievement when there were none to begin with.
 */
export function lastTime(session: ShotSession, all: ShotSession[]): { since: Date | null; results: TargetResult[] } | null {
  const i = all.findIndex((s) => s.id === session.id);
  if (i < 0) return null;
  for (const earlier of all.slice(i + 1)) {
    const saved = loadTargets(earlier.id) as PracticeTarget[] | null;
    if (!saved?.length) continue;
    const seen = new Set<string>();
    const targets = saved.filter((t) => {
      if (!t?.id || seen.has(t.id) || (t.metric === 'unusableRate' && !t.baseline)) return false;
      seen.add(t.id);
      return true;
    });
    const results = evaluateTargets(targets, cloneSession(session)).filter((r) => r.met !== null);
    if (results.length > 0) return { since: earlier.startedAt, results };
  }
  return null;
}

/* -------------------------------------------------------------------- bag */

export interface BagClub {
  club: Club;
  shots: Shot[];
  profile: ClubProfile;
  yardage: ClubYardage | null;
}
export interface Bag { clubs: BagClub[]; partial: Club[]; /** The air these distances are for. */ air: Conditions }

/** What a course by the sea on a mild day does to a ball: nothing. */
export const SEA_LEVEL: Conditions = { altitudeFeet: 0, temperatureF: 70, ball: null, windNormalised: true, raw: 'sea level' };

const SESSIONS_PER_CLUB = 6;

/**
 * Newest sessions first, stopping where the club stops being the same club.
 *
 * New irons, or a real change in the swing, make old sessions a record of
 * something else, and averaging across the change gives a number true of
 * neither. The step has to be bigger than two medians could differ by chance.
 */
function sameClub(lists: Shot[][]): Shot[] {
  let kept: Shot[] = [];
  const carry = (shots: Shot[]) => {
    const v = shots.filter((s) => s.flags.length === 0).map((s) => s.carry!);
    if (v.length < 6) return null;
    const mid = middle(v);
    const spread = 1.4826 * middle(v.map((x) => Math.abs(x - mid)));
    return { mid, error: (1.25 * spread) / Math.sqrt(v.length) };
  };
  for (const older of lists) {
    const now = carry(kept);
    const then = carry(older);
    if (now && then) {
      const gap = Math.abs(now.mid - then.mid);
      if (gap >= 8 && gap >= 4 * Math.hypot(now.error, then.error)) break;
    }
    kept = [...kept, ...older];
  }
  return kept;
}

/**
 * What each club does, over recent sessions rather than one afternoon.
 *
 * Shots played to a set distance are left out: a wedge worked through 60, 70
 * and 80 yards has no "carry". Each session is put into the air of the newest
 * one, so a number here is the number the bay will show.
 */
export function buildBag(sessions: ShotSession[], to: Conditions | null = null): Bag {
  const air = (s: ShotSession | undefined) => (s?.conditions?.raw ? carryFactor(s.conditions) : null);
  const here = to ? carryFactor(to) : air(sessions[0]);
  const full = new Map<Club, Shot[][]>();
  const partial = new Set<Club>();

  for (const session of sessions) {
    const own = cloneSession(session).shots;
    // An export that does not mention the air is unknown, not sea level.
    const there = air(session);
    const k = here !== null && there !== null ? here / there : 1;
    const scale = (v: number | null) => (v === null ? null : v * k);
    const shots = own.map((s) => ({
      ...s, id: `${session.id}/${s.id}`, carry: scale(s.carry), total: scale(s.total),
      side: scale(s.side), sideTotal: scale(s.sideTotal), curve: scale(s.curve),
    }));
    markImplausible(shots); markUnusable(shots); markMishits(shots);
    const by = new Map<Club, Shot[]>();
    for (const s of shots) {
      if (!s.club || s.club === 'unknown' || s.club === 'Putt') continue;
      if (s.targetDistance !== null) { partial.add(s.club); continue; }
      if (s.carry === null) continue;
      by.set(s.club, [...(by.get(s.club) ?? []), s]);
    }
    for (const [club, list] of by) {
      const have = full.get(club) ?? [];
      if (have.length < SESSIONS_PER_CLUB) full.set(club, [...have, list]);
    }
  }

  const clubs: BagClub[] = [];
  for (const [club, lists] of full) {
    const shots = sameClub(lists);
    const profile = buildClubProfiles(shots)[0];
    if (!profile) continue;
    clubs.push({ club, shots, profile, yardage: buildYardageBook(shots).clubs[0] ?? null });
  }
  clubs.sort((a, b) => compareClubs(a.club, b.club));
  return {
    clubs, partial: [...partial].filter((c) => !full.has(c)).sort(compareClubs),
    air: to ?? sessions[0]?.conditions ?? NO_CONDITIONS,
  };
}

/* ---------------------------------------------------------------- drawing */

/** Below this the outline swings about from week to week; the dots do not. */
const OUTLINE_SHOTS = 10;

export function groupOf(club: Club, shots: Shot[], profile: ClubProfile | undefined, plays: number | null): Group {
  const d = profile?.dispersion ?? null;
  const around = !!profile && profile.distinctTargets > 1 && profile.carryError.n >= 3;
  const enough = !!profile && profile.representativeCount >= OUTLINE_SHOTS;
  return {
    club, shots, plays, around,
    outline: d && enough
      ? {
          centreSide: d.centreSide, width: d.width,
          centreCarry: around ? profile!.carryError.median : d.centreCarry,
          depth: around ? 4 * profile!.carryError.mad : d.depth,
        }
      : null,
  };
}

export function sessionGroups(r: Read): Group[] {
  const by = new Map<Club, Shot[]>();
  for (const s of r.session.shots) {
    if (!s.club || s.club === 'unknown' || s.club === 'Putt') continue;
    by.set(s.club, [...(by.get(s.club) ?? []), s]);
  }
  return [...by].sort((a, b) => compareClubs(a[0], b[0])).map(([club, shots]) => {
    const profile = r.report.profiles.find((p) => p.club === club);
    // The yardage book's figure where there is one, so a club reads the same on
    // every screen; a club hit to set distances only has a median.
    const carry = r.report.yardageBook.clubs.find((y) => y.club === club)?.typical ?? profile?.carry.median;
    return groupOf(club, shots, profile, carry !== undefined && Number.isFinite(carry) ? carry : null);
  });
}

/* --------------------------------------------------------------- progress */

export type Direction = 'better' | 'slipping' | 'mixed' | 'holding' | 'unknown';
export interface Movement { trend: Trend; from: number; to: number; moved: 'better' | 'worse' | null; /** Curves the other way now. */ flipped: boolean }
export interface Progress { direction: Direction; movements: Movement[] }

const JUDGED = ['carryConsistency', 'strikeConsistency', 'faceToPath'];

const middle = (values: number[]): number => {
  const v = [...values].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
};

/** Shot-to-shot spread of face to path within a session, good strikes only. */
function wander(sessions: ShotSession[], club: Club): number {
  const off: number[] = [];
  for (const s of sessions) {
    const v = goodShots(s).filter((x) => x.club === club && x.faceToPath !== null).map((x) => x.faceToPath!);
    if (v.length < 3) continue;
    const mid = middle(v);
    off.push(...v.map((x) => Math.abs(x - mid)));
  }
  return off.length ? 1.4826 * middle(off) : 0;
}


/**
 * One honest answer to "am I getting better?".
 *
 * Only the three things practice changes are judged: how tight the distance
 * is, how tight the strike is, and how square the face is. The first half of
 * the history is compared with the second, and a spread has to move by two and
 * a half times its own uncertainty, because over a dozen shots a spread
 * wanders by a third with no help from anybody. Simulated players who never
 * change read as "holding" 85% of the time; counting any trend the charts
 * called significant, that was 3%.
 */
export function progress(sessions: ShotSession[]): Progress {
  const free = sessions
    .map((s) => ({ ...s, shots: s.shots.filter((x) => x.targetDistance === null) }))
    .filter((s) => s.shots.length > 0);
  const movements: Movement[] = [];
  for (const club of trendableClubs(free)) {
    for (const trend of buildTrends(free, club)) {
      if (!JUDGED.includes(trend.metric)) continue;
      const half = Math.floor(trend.points.length / 2);
      if (half === 0) continue;
      const first = trend.points.slice(0, half);
      const last = trend.points.slice(-half);
      const n = (p: typeof first) => p.reduce((sum, x) => sum + x.n, 0);
      let from = middle(first.map((p) => p.value));
      let to = middle(last.map((p) => p.value));
      let moved = false;
      let flipped = false;
      if (trend.metric === 'faceToPath') {
        // A degree and a half is worth having, but over ten shots a session the
        // face wanders that far on its own.
        const spread = wander(free, club);
        const noise = 1.25 * spread * Math.hypot(1 / Math.sqrt(n(first)), 1 / Math.sqrt(n(last)));
        flipped = Math.sign(from) !== Math.sign(to) && Math.min(Math.abs(from), Math.abs(to)) >= 1.5;
        from = Math.abs(from); to = Math.abs(to);
        moved = Math.abs(to - from) >= Math.max(1.5, 2.5 * noise);
      } else {
        const noise = Math.hypot(from * Math.sqrt(1.36 / n(first)), to * Math.sqrt(1.36 / n(last)));
        moved = trend.significant && Math.abs(to - from) >= 2.5 * noise;
      }
      movements.push({ trend, from, to, moved: moved ? (to < from ? 'better' : 'worse') : null, flipped });
    }
  }
  const up = movements.some((m) => m.moved === 'better');
  const down = movements.some((m) => m.moved === 'worse');
  const direction: Direction = movements.length === 0 ? 'unknown'
    : up && down ? 'mixed' : up ? 'better' : down ? 'slipping' : 'holding';
  const size = (m: Movement) => m.trend.points.reduce((s, p) => s + p.n, 0);
  movements.sort((a, b) => Number(!!b.moved) - Number(!!a.moved) || size(b) - size(a));
  return { direction, movements };
}

/** Same shots under another file name: the export was saved or sent twice. */
export function sameShots(a: ShotSession, b: ShotSession): boolean {
  if (a.shots.length !== b.shots.length || a.shots.length < 3) return false;
  if ((a.startedAt?.getTime() ?? 0) !== (b.startedAt?.getTime() ?? 0)) return false;
  return a.shots.every((s, i) => {
    const t = b.shots[i]!;
    return s.club === t.club && s.carry === t.carry && s.side === t.side && s.ballSpeed === t.ballSpeed;
  });
}
