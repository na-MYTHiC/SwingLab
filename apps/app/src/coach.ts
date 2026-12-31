import {
  badStrikeKinds, buildOptimals, carryFactor, clubFamily, findingKey, flightFor, tourRow,
  type BadStrike, type Club, type ClubProfile, type Conditions, type Finding, type Shot, type ShotSession,
} from '@swinglab/core';
import { causes, flagged, strikeFirst, type Bag, type Read } from './data.js';
import { capital, clubName, headlineFor } from './golf.js';
import { dayDate, num, plural } from './format.js';

/**
 * What a coach adds that one session cannot.
 *
 * A session is one afternoon. A coach remembers the last five, knows which
 * fault keeps coming back, what your swing does when it works, and how far each
 * number is from a tour player's at your speed. All of that is worked out here.
 */

const mid = (values: number[]): number => {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (v.length === 0) return NaN;
  const m = v.length >> 1;
  return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
};
const spreadOf = (values: number[]): number => {
  const m = mid(values);
  return 1.4826 * mid(values.map((x) => Math.abs(x - m)));
};
const have = (shots: Shot[], pick: (s: Shot) => number | null): number[] =>
  shots.map(pick).filter((v): v is number => v !== null && Number.isFinite(v));
const isBad = (s: Shot) => s.flags.includes('mishit') || s.flags.includes('unusable');
const isGood = (s: Shot) => s.flags.length === 0;

/* --------------------------------------------------------- what to work on */

/** How many sessions back a problem is remembered, and how fast it fades. */
export const LOOK_BACK = 5;
const FADE = 0.7;
const STALE_DAYS = 180;
/** Fewer than this with a club and the session says nothing about it. */
const ENOUGH = 8;
/** A cost worth counting as "it was there that day", in shots a round. */
const THERE = 0.15;

/**
 * Faults that are one job. A heel strike one week and a scattered one the next
 * are the same problem wearing two names, and should not read as two new ones.
 */
export function family(id: string): string {
  if (/^(strike-|low-point|high-mishit|low-smash|below-tour|iron-positive)/.test(id)) return 'strike';
  if (/^(face-|path-|dispersion|aim-)/.test(id)) return 'direction';
  if (/^(carry-|launch-|dynamic-|spin-inconsistent)/.test(id)) return 'distance';
  if (/^spin-/.test(id)) return 'spin';
  return id;
}
const FAMILY: Record<string, string> = { strike: 'Strike', direction: 'Direction', distance: 'Distance control', spin: 'Spin', 'driver-negative-aoa': 'Hitting down' };

export interface Problem {
  finding: Finding;
  /** The session its numbers come from: the newest with that club in it. */
  read: Read;
  /** Shots a round, over the recent sessions rather than the last one. */
  cost: number;
  /** How many of the recent sessions with this club had this kind of problem. */
  seen: number;
  of: number;
  /** Whether it was big enough to count in its own session. */
  now: boolean;
}

/**
 * Every problem worth working on, dearest first, judged over recent sessions.
 *
 * One session moves around too much to steer by: the same golfer led with face,
 * then strike, then face again. So the kind of problem is priced across the last
 * five sessions with that club, newest counting most, and the newest session
 * decides which version of it to work on.
 */
export function problems(reads: Read[]): Problem[] {
  const newest = reads[0];
  if (!newest) return [];
  const at = (r: Read) => r.session.startedAt?.getTime() ?? null;
  const from = at(newest);
  const recent = reads.filter((r) => {
    const t = at(r);
    return r === newest || t === null || from === null || from - t <= STALE_DAYS * 86_400_000;
  });
  const shots = (r: Read, club: Club | null) => (club === null ? ENOUGH
    : r.report.profiles.find((p) => p.club === club)?.shotCount ?? 0);
  const dearest = (r: Read, f: Finding) => Math.max(0, ...r.report.priorities
    .filter((p) => p.finding.club === f.club && family(p.finding.id) === family(f.id))
    .map((p) => p.impact.courseStrokes));

  const out: Problem[] = [];
  recent.forEach((r, i) => {
    for (const f of causes(r.report)) {
      // Each club is described by its newest session; faults of no one club by the newest of all.
      if (i > 0 && (f.club === null || shots(r, f.club) < ENOUGH
        || recent.slice(0, i).some((x) => shots(x, f.club) >= ENOUGH))) continue;
      const own = r.report.priorities.find((p) => p.finding === f)!.impact.courseStrokes;
      const past = f.club === null ? [r] : recent.filter((x) => x === r || shots(x, f.club) >= ENOUGH).slice(0, LOOK_BACK);
      let sum = 0; let weight = 0;
      past.forEach((x, k) => {
        const w = FADE ** k * Math.min(1, shots(x, f.club) / 20);
        sum += w * dearest(x, f); weight += w;
      });
      const share = own / (dearest(r, f) || 1);
      out.push({
        finding: f, read: r,
        cost: weight > 0 ? (sum / weight) * share : own,
        seen: past.filter((x) => dearest(x, f) >= THERE).length,
        of: past.length,
        now: dearest(r, f) >= THERE,
      });
    }
  });
  const by = new Map(out.map((p) => [p.finding, p]));
  // A guess from a dozen balls should not push out something sure of a similar size.
  const sure = (f: Finding) => by.get(f)!.cost * (f.confidence === 'low' ? 0.7 : 1);
  return strikeFirst(out.map((p) => p.finding).sort((a, b) => sure(b) - sure(a)), sure).map((f) => by.get(f)!);
}

/** "Strike has cost you in 4 of your last 5 sessions with this club." */
export function history(p: Problem): string {
  if (p.of < 2 || !p.finding.club || !p.now) return '';
  const what = FAMILY[family(p.finding.id)] ?? 'This';
  if (p.seen <= 1) return `${what} has not been a problem with this club until now.`;
  return p.seen === p.of
    ? `${what} has cost you in ${p.of === 2 ? 'both' : `all ${p.of}`} of your recent sessions with this club.`
    : `${what} has cost you in ${p.seen} of your last ${p.of} sessions with this club.`;
}

/* ---------------------------------------------------------- against the tour */

export interface TourLine {
  key: string; label: string; unit: string; dp: number;
  you: number;
  /** A tour-quality number at this player's own speed; null for speed itself. */
  yours: number | null;
  pga: number | null;
  /** Inside the band around `yours`. */
  there: boolean;
  /** How far outside it, in bands. */
  off: number;
}

const LINES = [
  ['clubSpeed', 'Club speed', 'mph', 0], ['ballSpeed', 'Ball speed', 'mph', 0], ['smashFactor', 'Smash', '', 2],
  ['attackAngle', 'Attack', '°', 1], ['launchAngle', 'Launch', '°', 1], ['spinRate', 'Spin', 'rpm', 0], ['carry', 'Carry', 'yds', 0],
] as const;

/** One club beside the PGA Tour average, and beside that average at this player's speed. */
export function tourLines(p: ClubProfile, air: Conditions): TourLine[] {
  const pga = tourRow(p.club, 'pga');
  const from = buildOptimals(p, null, air)?.comparisons ?? [];
  if (from.length === 0) return [];
  const out: TourLine[] = [];
  for (const [key, label, unit, dp] of LINES) {
    const you = (p[key] as { median: number }).median;
    if (!Number.isFinite(you)) continue;
    const c = from.find((x) => x.window.metric === key);
    const tour = !pga ? null : key === 'ballSpeed' ? pga.clubSpeed * pga.smashFactor
      : key === 'carry' ? pga.carry * carryFactor(air) : pga[key];
    const w = c?.window;
    // Nobody needs to be told off for striking it better or carrying it further than this.
    const top = ['ballSpeed', 'smashFactor', 'carry'].includes(key) ? Infinity : w?.max ?? 0;
    out.push({
      key, label, unit, dp, you, yours: w?.target ?? null, pga: tour,
      there: !!w && you >= w.min && you <= top,
      off: w ? Math.max(0, w.min - you, you - top) / (w.max - w.min || 1) : 0,
    });
  }
  const flight = flightFor(p.club, p.clubSpeed.median, p.loft);
  if (flight) {
    const k = carryFactor(air); const tee = p.club === 'Dr';
    const add = (key: 'apexHeight' | 'landingAngle', label: string, unit: string, yours: number, tour: number | undefined, slack: number) => {
      const you = p[key].median;
      if (!Number.isFinite(you) || p[key].n < 5) return;
      // Too high is only a fault off the tee; an approach cannot land too softly.
      const top = tee ? yours + slack : Infinity;
      out.push({
        key, label, unit, dp: 0, you, yours, pga: tour ?? null, there: you >= yours - slack && you <= top,
        off: Math.max(0, yours - slack - you, you - top) / (2 * slack),
      });
    };
    add('apexHeight', 'Height', 'ft', flight.apexHeight * k, pga ? pga.apexHeight * k : undefined, flight.apexHeight * k * 0.15);
    add('landingAngle', 'Landing', '°', flight.landingAngle, pga?.landingAngle, 6);
  }
  return out;
}

/** Steep enough to stop: TrackMan recommends more than this for every approach. */
export const STOPS = 45;
/** Whether approach shots come down steeply enough to stay on the green they land on. */
export function landing(p: ClubProfile): string {
  const a = p.landingAngle;
  if (p.club === 'Dr' || a.n < 5 || !Number.isFinite(a.median)) return '';
  const deg = Math.round(a.median);
  if (deg < STOPS && deg >= STOPS - 2) return `It comes down at ${deg}°, close to the ${STOPS}° TrackMan recommends for stopping on a green.`;
  return deg >= STOPS
    ? `It comes down at ${deg}°, steep enough to stop on a green.`
    : `It comes down at ${deg}°. TrackMan recommends ${STOPS}° or more for stopping on a green, so land this one short and let it run.`;
}

/* ------------------------------------------------- what an off-center hit costs */

export interface StrikeCost { middle: number; toe: { n: number; lost: number } | null; heel: { n: number; lost: number } | null }
/**
 * Yards this player loses toward the toe and the heel, on strikes that were
 * otherwise good. Carry is taken at one club speed, or a harder swing would hide it.
 */
export function strikeCost(shots: Shot[]): StrikeCost | null {
  const good = shots.filter((s) => isGood(s) && s.impactOffset !== null && s.carry !== null && s.targetDistance === null && (s.clubSpeed ?? 0) > 0);
  const speed = mid(good.map((s) => s.clubSpeed!));
  const at = (list: Shot[]) => list.map((s) => (s.carry! / s.clubSpeed!) * speed);
  const middle = at(good.filter((s) => Math.abs(s.impactOffset!) <= CENTRED));
  if (middle.length < 6) return null;
  const side = (list: Shot[]) => {
    const v = at(list);
    if (v.length < 6) return null;
    const lost = mid(middle) - mid(v);
    const noise = 1.25 * Math.hypot(spreadOf(v) / Math.sqrt(v.length), spreadOf(middle) / Math.sqrt(middle.length));
    return lost >= 2 && lost >= 1.64 * noise ? { n: v.length, lost } : null;
  };
  const toe = side(good.filter((s) => s.impactOffset! > CENTRED));
  const heel = side(good.filter((s) => s.impactOffset! < -CENTRED));
  return toe || heel ? { middle: middle.length, toe, heel } : null;
}
/** What the same misses cost a robot or a room full of testers. Empty where nobody has published it. */
export function strikeTests(club: Club): string {
  if (club === 'Dr') return 'In MyGolfSpy’s test of 5,700 drives, heel strikes lost 18 yards and toe strikes 5.';
  return clubFamily(club) === 'iron'
    ? 'GOLF’s robot, swinging a 6-iron at 85 mph, lost 7 yards half an inch toward the toe and 3 toward the heel.' : '';
}

/** Ball speed is club speed times smash, so counting it as well would count strike twice. */
const JUDGED = ['smashFactor', 'attackAngle', 'launchAngle', 'spinRate', 'carry'];

export interface TourStanding { there: TourLine[]; all: number; worst: TourLine | null; speed: TourLine | null }
export function standing(lines: TourLine[]): TourStanding {
  const judged = lines.filter((l) => JUDGED.includes(l.key) && l.yours !== null);
  const out = judged.filter((l) => !l.there).sort((a, b) => b.off - a.off);
  return { there: judged.filter((l) => l.there), all: judged.length, worst: out[0] ?? null, speed: lines.find((l) => l.key === 'clubSpeed') ?? null };
}

const show = (l: TourLine, v: number) =>
  `${v.toLocaleString('en-US', { minimumFractionDigits: l.dp, maximumFractionDigits: l.dp })}${l.unit === '°' ? '°' : l.unit ? ` ${l.unit}` : ''}`;
/** "Spin is 5,100 rpm, and a tour strike at your speed gives 6,900." */
export const gapSay = (l: TourLine): string =>
  `${l.label} is ${show(l, l.you)}, and tour quality at your speed is ${show(l, l.yours!)}.`;

/* ----------------------------------------------------------- when it works */

const SQUARE = 2;
const CENTRED = 8;

export interface GoodSwing {
  /** Full swings, bad strikes included, and how many had both square and centered. */
  of: number; n: number;
  /** Typical distance off line, for those and for the other good strikes. */
  offLine: number; restOffLine: number;
}
/**
 * The swing this player already has on their best balls.
 *
 * Square face and a middle strike, which are the two things that decide where a
 * ball goes. It is the most useful target there is: not a tour number but
 * something they did a dozen times last week.
 */
export function goodSwing(shots: Shot[]): GoodSwing | null {
  const real = shots.filter((s) => !s.flags.includes('implausible') && !s.flags.includes('partial')
    && (isBad(s) || (s.faceToPath !== null && s.impactOffset !== null && s.side !== null)));
  const good = real.filter((s) => !isBad(s));
  const right = good.filter((s) => Math.abs(s.faceToPath!) <= SQUARE && Math.abs(s.impactOffset!) <= CENTRED);
  const rest = good.filter((s) => !right.includes(s));
  if (real.length < 15 || right.length < 4 || rest.length < 4) return null;
  const off = (list: Shot[]) => list.reduce((a, s) => a + Math.abs(s.side!), 0) / list.length;
  return { of: real.length, n: right.length, offLine: off(right), restOffLine: off(rest) };
}

/* ------------------------------------------------------------- bad strikes */

const KIND: Record<BadStrike | 'other', string> = {
  heel: 'off the heel', toe: 'off the toe', thin: 'thin or topped', fat: 'heavy', other: 'not clear which',
};
/** "7 off the heel, 3 thin or topped": every bad strike, commonest first. */
export function badList(kinds: ReturnType<typeof badStrikeKinds>): string {
  return [...kinds].sort((a, b) => Number(a[0] === 'other') - Number(b[0] === 'other') || b[1] - a[1])
    .map(([k, n]) => `${n} ${KIND[k]}`).join(', ');
}

export interface Tiring { early: number; late: number }
/**
 * Do the bad ones come late?
 *
 * Each club's shots in a session are split at two-thirds and the parts pooled,
 * so finishing on a harder club cannot look like getting tired.
 */
export function tiring(sessions: ShotSession[]): Tiring | null {
  let a = 0; let an = 0; let b = 0; let bn = 0;
  for (const s of sessions.slice(0, LOOK_BACK)) {
    const by = new Map<string, Shot[]>();
    for (const x of flagged(s)) {
      if (x.flags.includes('implausible') || x.flags.includes('partial')) continue;
      by.set(x.club, [...(by.get(x.club) ?? []), x]);
    }
    for (const list of by.values()) {
      if (list.length < 12) continue;
      const cut = Math.round((list.length * 2) / 3);
      a += list.slice(0, cut).filter(isBad).length; an += cut;
      b += list.slice(cut).filter(isBad).length; bn += list.length - cut;
    }
  }
  if (an + bn < 45) return null;
  const early = a / an; const late = b / bn; const p = (a + b) / (an + bn);
  const noise = Math.sqrt(p * (1 - p) * (1 / an + 1 / bn));
  return late - early >= 0.08 && late - early >= 1.64 * noise ? { early, late } : null;
}

/* ------------------------------------------------------------- club to club */

export interface Split { short: Club; long: Club; shortSide: number; longSide: number }
/** Short clubs finishing one side and long ones the other: timing, not aim. */
export function splitMiss(bag: Bag): Split | null {
  const rows = bag.clubs.filter((c) => c.club !== 'Dr').flatMap((c) => {
    const v = have(c.shots.filter(isGood), (s) => s.side);
    const carry = c.profile.carry.median;
    if (v.length < 5 || !(carry > 0)) return [];
    const m = mid(v);
    const clear = Math.abs(m) >= Math.max(3, carry * 0.02) && Math.abs(m) >= (1.25 * spreadOf(v) * 2) / Math.sqrt(v.length);
    return [{ club: c.club, carry, m, clear }];
  }).sort((a, b) => a.carry - b.carry);
  const lo = rows[0]; const hi = rows[rows.length - 1];
  if (!lo || !hi || lo === hi || !lo.clear || !hi.clear || Math.sign(lo.m) === Math.sign(hi.m)) return null;
  return { short: lo.club, long: hi.club, shortSide: lo.m, longSide: hi.m };
}

/* ------------------------------------------------------------------ the log */

export interface LogRow {
  id: string; date: Date | null; shots: number;
  speed: number; smash: number; bad: number; strike: number; face: number; carry: number; side: number;
}
/** One club, session by session, oldest first: the sheet a coach would keep. */
export function clubLog(sessions: ShotSession[], club: Club, air: Conditions, limit = 8): LogRow[] {
  const rows: LogRow[] = [];
  for (const s of sessions) {
    const all = flagged({ ...s, shots: s.shots.filter((x) => x.club === club && x.targetDistance === null) })
      .filter((x) => !x.flags.includes('implausible') && !x.flags.includes('partial'));
    const good = all.filter(isGood);
    if (good.length < 5) continue;
    // Every row in the same air, or a trip to altitude reads as ten yards gained.
    const k = s.conditions?.raw && air.raw ? carryFactor(air) / carryFactor(s.conditions) : 1;
    rows.push({
      id: s.id, date: s.startedAt, shots: all.length,
      speed: mid(have(good, (x) => x.clubSpeed)), smash: mid(have(good, (x) => x.smashFactor)),
      bad: (all.filter(isBad).length / all.length) * 100,
      strike: spreadOf(have(good, (x) => x.impactOffset)), face: spreadOf(have(good, (x) => x.faceToPath)),
      carry: mid(have(good, (x) => x.carry)) * k, side: spreadOf(have(good, (x) => x.side)) * k,
    });
    if (rows.length === limit) break;
  }
  return rows.reverse();
}

/** Full, straight-line text for a coach, or for a chat with one. Nothing in it says who you are. */
export function coachText(list: Problem[], bag: Bag, sessions: ShotSession[]): string {
  const out: string[] = ['SwingLab report', `${plural(sessions.length, 'session')}, newest ${dayDate(sessions[0]?.startedAt ?? null)}. Good strikes only in every average.`, ''];
  if (list.length > 0) {
    out.push('WHAT COSTS MOST (estimated shots a round)');
    for (const p of list.slice(0, 5)) {
      out.push(`- ${p.cost.toFixed(1)}: ${headlineFor(p.finding, null).say} ${history(p)}`.trim());
    }
    out.push('');
  }
  for (const c of [...bag.clubs].sort((a, b) => b.shots.length - a.shots.length).slice(0, 14)) {
    if (c.shots.length < 5) continue;
    const p = c.profile;
    out.push(`${capital(clubName(c.club)).toUpperCase()} (${plural(c.shots.length, 'shot')})`);
    if (p.loft) out.push(`- Loft: ${p.loft}°`);
    for (const l of tourLines(p, bag.air)) {
      out.push(`- ${l.label}: ${show(l, l.you)}${l.yours === null ? '' : `, tour quality at my speed ${show(l, l.yours)}`}${l.pga === null ? '' : `, PGA ${show(l, l.pga)}`}`);
    }
    const f = (label: string, s: { median: number; mad: number }, unit: string) => {
      if (Number.isFinite(s.median)) out.push(`- ${label}: ${num(s.median, 1)}${unit}, give or take ${num(s.mad, 1)}`);
    };
    f('Path (+ in to out)', p.clubPath, '°'); f('Face to path (+ open)', p.faceToPath, '°');
    f('Strike (+ toe)', p.impactOffset, ' mm'); f('Finish (+ right)', p.side, ' yds');
    const bad = badStrikeKinds(c.shots);
    out.push(`- Bad strikes: ${Math.round(p.mishitRate * 100)}%${bad.size ? ` (${badList(bad)})` : ''}`);
    const log = clubLog(sessions, c.club, bag.air);
    if (log.length > 1) {
      out.push('- By session: date, speed, smash, bad %, strike spread mm, face spread °, carry, side spread');
      for (const r of log) {
        out.push(`  ${r.date?.toLocaleDateString('en-US') ?? 'no date'}, ${num(r.speed, 1)}, ${num(r.smash, 2)}, ${num(r.bad, 0)}, ${num(r.strike, 0)}, ${num(r.face, 1)}, ${num(r.carry, 0)}, ${num(r.side, 0)}`);
      }
    }
    out.push('');
  }
  return out.join('\n').trim();
}

/** How many good strikes would stay on an ordinary green or fairway, aimed two ways. */
export interface Holds { of: number; now: number; aimed: number; move: number; tee: boolean }
export function holds(shots: Shot[], club: Club, green: number): Holds | null {
  const good = shots.filter((s) => isGood(s) && s.side !== null && s.carry !== null && s.targetDistance === null);
  if (good.length < 10) return null;
  const tee = club === 'Dr' || clubFamily(club) === 'wood';
  const mc = mid(good.map((s) => s.carry!));
  const on = (shift: number) => good.filter((s) => {
    const x = s.side! + shift;
    return tee ? Math.abs(x) <= FAIRWAY / 2 : Math.hypot(x, s.carry! - mc) <= green;
  }).length;
  const move = -Math.round(mid(good.map((s) => s.side!)));
  return { of: good.length, now: on(0), aimed: on(move), move, tee };
}
/** A typical fairway, in yards. */
export const FAIRWAY = 32;
