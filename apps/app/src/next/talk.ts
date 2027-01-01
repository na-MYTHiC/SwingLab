import { badStrikeKinds, GREEN_RADIUS_YDS, type Club, type ClubProfile, type Conditions, type Shot } from '@swinglab/core';
import { badList, clubLog, gapSay, goodSwing, history, holds, landing, splitMiss, standing, strikeCost, tiring, tourLines, type Problem } from '../coach.js';
import { groupOf, sessionGroups, type Bag, type Read } from '../data.js';
import { dayDate, plural } from '../format.js';
import { capital, clubFor, clubName, headlineFor, sideways } from '../golf.js';
import { lieFit } from '../gear.js';
import type { useStore } from '../store.js';
import type { Lane } from './Stage.js';
import { good, median } from './numbers.js';

/**
 * A conversation made only of the player's own shots.
 *
 * Nothing here is a language model and nothing leaves the phone. Each question
 * is a calculation the app already trusts, answered in sentences, with the
 * picture that proves it and the questions a golfer would ask next.
 */
export type Show =
  | { kind: 'flight'; lanes: Lane[]; club: Club | null }
  | { kind: 'above'; lanes: Lane[]; club: Club | null }
  | { kind: 'best'; lanes: Lane[]; shot: Shot }
  | { kind: 'face'; shots: Shot[]; club: Club }
  | { kind: 'clubs'; read: Read }
  | { kind: 'tiles'; shots: Shot[]; profile: ClubProfile; air: Conditions }
  | { kind: 'distances' }
  | { kind: 'tour' }
  | { kind: 'costs' }
  | { kind: 'caddie'; at: number | null }
  | { kind: 'gear' }
  | { kind: 'log'; club: Club }
  | { kind: 'copy' };
export interface Ask { q: string; id: string }
export interface Answer { say: string[]; show: Show[]; next: Ask[] }
type Data = Pick<ReturnType<typeof useStore>, 'sessions' | 'latest' | 'bag' | 'course' | 'problems' | 'focus' | 'about' | 'progress' | 'readOf' | 'test' | 'gear' | 'last'>;

export const lanesOf = (r: Read): Lane[] => sessionGroups(r).map((g) => ({ ...g, tag: g.club }));
const bagLanes = (bag: Bag): Lane[] => bag.clubs.map((c) => ({ ...groupOf(c.club, c.shots, c.profile, null), tag: c.club }));

/** Which way a club goes, and whether it starts there or bends there. */
export function why(shots: Shot[], club: Club): string | null {
  const g = shots.filter((s) => good(s) && s.side !== null && s.carry !== null && s.targetDistance === null);
  const side = median(g.map((s) => s.side));
  const carry = median(g.map((s) => s.carry));
  if (g.length < 5 || Math.abs(side) < Math.max(3, carry * 0.03)) return null;
  const s = Math.sign(side); const way = side < 0 ? 'left' : 'right';
  const start = median(g.map((x) => x.launchDirection)); const f2p = median(g.map((x) => x.faceToPath)); const path = median(g.map((x) => x.clubPath));
  const begins = Number.isFinite(start) ? Math.tan((start * Math.PI) / 180) * carry : NaN;
  const head = `Your ${clubName(club)} typically finishes ${Math.abs(Math.round(side))} yards ${way}.`;
  if (!Number.isFinite(begins)) return head;
  if (begins * s > Math.abs(side) * 0.65) {
    return `${head} It starts there: the ball leaves ${Math.abs(start).toFixed(1)}° ${way}, so the face is pointing ${way} at impact.${Number.isFinite(path) && Math.abs(path) >= 2 && Math.sign(path) === s ? ` Your swing is also traveling ${Math.abs(path).toFixed(1)}° that way.` : ''} Check your aim with a club on the ground before you change your swing.`;
  }
  if (Number.isFinite(f2p) && Math.sign(f2p) === s && Math.abs(f2p) >= 1) {
    return `${head} It bends there: the face is ${Math.abs(f2p).toFixed(1)}° ${f2p < 0 ? 'closed' : 'open'} to your path, and that is what curves it.`;
  }
  return `${head} It starts a little ${Math.sign(begins) === s ? way : side < 0 ? 'right' : 'left'} and drifts from there, so neither the start nor the curve explains it alone.`;
}

/** The best full shot in a list: near the longest, near the line. */
export function bestShot(shots: Shot[]): Shot | null {
  const g = shots.filter((s) => good(s) && s.side !== null && s.carry !== null && s.targetDistance === null);
  const by = new Map<Club, Shot[]>();
  for (const s of g) by.set(s.club, [...(by.get(s.club) ?? []), s]);
  const scored = [...by.values()].filter((l) => l.length >= 3).flatMap((l) => {
    const mid = median(l.map((s) => s.carry));
    return l.map((s) => ({ s, v: (Math.abs(s.side!) + Math.max(0, mid - s.carry!)) / mid - Math.min(0.03, Math.max(0, s.carry! - mid) / mid) }));
  });
  return scored.sort((a, b) => a.v - b.v)[0]?.s ?? null;
}

const NONE = 'There are no shots with that club yet. If TrackMan did not record the club, pick it on the bay screen next time.';
const costly = (c: number) => (c < 0.15 ? 'very little' : c < 0.75 ? 'about half a shot a round' : c < 1.25 ? 'about a shot a round' : `about ${Math.round(c * 2) / 2} shots a round`);
const clubAsk = (c: Club): Ask => ({ id: `club:${c}`, q: `Tell me about my ${clubName(c)}` });

export function opening(d: Data): Answer {
  const r = d.latest!;
  const lanes = lanesOf(r);
  const say: string[] = [];
  const clubs = lanes.map((l) => clubName(l.club));
  say.push(`${dayDate(r.session.startedAt)}: ${plural(r.report.shotCount, 'shot')}${clubs.length === 1 ? ` with your ${clubs[0]}` : clubs.length ? ` with ${plural(clubs.length, 'club')}` : ''}.`);
  const p = d.focus ? d.about(d.focus) : null;
  if (d.focus && p) {
    say.push(`**${headlineFor(d.focus, d.bag.clubs.find((c) => c.club === d.focus!.club)?.yardage ?? null).say}** That costs you ${costly(p.cost)}${p.read === r ? '' : `, going by ${dayDate(p.read.session.startedAt)}`}.`);
  } else say.push('**Nothing stands out as a problem.** Either it went well or there were too few shots with one club to tell.');
  if (d.last) say.push(`You hit ${d.last.results.filter((x) => x.met).length} of ${d.last.results.length} targets from last time.`);
  const praise = goodNews(d, r);
  if (praise) say.push(praise);
  const next: Ask[] = [];
  if (d.focus) next.push({ id: 'work', q: 'How do I fix that?' });
  if (lanes.length > 1) next.push({ id: 'clubs', q: 'How was each club?' });
  else if (lanes[0]) next.push(clubAsk(lanes[0].club));
  const off = d.bag.clubs.find((c) => why(c.shots, c.club));
  if (off) next.push({ id: `why:${off.club}`, q: `Why does my ${clubName(off.club)} go ${median(off.shots.filter(good).map((s) => s.side)) < 0 ? 'left' : 'right'}?` });
  next.push({ id: 'better', q: 'Am I getting better?' }, { id: 'best', q: 'Show me my best shot' });
  return { say, show: lanes.length ? [{ kind: 'flight', lanes, club: null }] : [], next };
}

/** One true good thing about the session, or nothing at all. */
function goodNews(d: Data, r: Read): string | null {
  for (const p of [...r.report.profiles].sort((a, b) => b.shotCount - a.shotCount)) {
    if (p.representativeCount < 8) continue;
    const there = standing(tourLines(p, r.report.conditions)).there.map((l) => l.label.toLowerCase());
    if (there.length >= 2) return `The good news: on your typical good ${clubName(p.club)}, ${there.slice(0, -1).join(', ')} and ${there[there.length - 1]} ${there.length > 1 ? 'are' : 'is'} tour quality for your speed.`;
  }
  const up = d.progress.movements.find((m) => m.moved === 'better');
  return up?.trend.club ? `The good news: your ${clubName(up.trend.club)} is steadier than it was.` : null;
}

const fixed = (p: Problem, d: Data) => headlineFor(p.finding, d.bag.clubs.find((c) => c.club === p.finding.club)?.yardage ?? null);

export function answer(id: string, d: Data): Answer {
  if (id === 'off') return answer(`why:${d.bag.clubs.find((c) => why(c.shots, c.club))?.club ?? d.bag.clubs[0]?.club}`, d);
  const [what, arg] = id.split(':') as [string, string | undefined];
  const r = d.latest!;
  const out: Answer = { say: [], show: [], next: [] };
  switch (what) {
    case 'work': {
      const p = d.focus ? d.about(d.focus) : null;
      if (!p) { out.say.push('Nothing needs fixing right now. Record a set of 20 with one club, and I can look closer.'); break; }
      const h = fixed(p, d); const club = p.finding.club;
      const shots = p.read.session.shots.filter((s) => s.club === club);
      if (history(p)) out.say.push(history(p));
      if (h.meanwhile) out.say.push(`On the course, for now: ${h.meanwhile}`);
      if (d.test) out.say.push(`**In the bay, try the ${d.test.name}.** ${d.test.rule}${d.test.today !== null ? ` Your last session would have scored ${d.test.today} out of 10.` : ''}`);
      out.say.push('The full hour is laid out under Practice.');
      if (club && /^(strike|low-smash|below|high-mishit)/.test(p.finding.id) && shots.filter((s) => s.impactOffset !== null).length >= 3) out.show.push({ kind: 'face', shots, club });
      else if (club) out.show.push({ kind: 'above', lanes: lanesOf(p.read), club });
      out.next.push({ id: 'costs', q: 'What else is costing me?' });
      if (club) out.next.push({ id: `works:${club}`, q: 'What do my good ones have in common?' }, clubAsk(club));
      break;
    }
    case 'clubs':
      out.say.push(`Here is each club from ${dayDate(r.session.startedAt)}. Tap one.`);
      out.show.push({ kind: 'clubs', read: r });
      out.next.push({ id: 'distances', q: 'How far do I hit everything?' }, { id: 'bad', q: 'What about the bad ones?' });
      break;
    case 'club': {
      const c = d.bag.clubs.find((x) => x.club === arg);
      if (!c) { out.say.push('You have not hit that club in a full session yet.'); break; }
      const p = c.profile; const s = standing(tourLines(p, d.bag.air));
      const bad = c.shots.filter((x) => !good(x)).length;
      out.say.push(`${plural(c.shots.length, 'recent shot')}. A typical good one carries **${Math.round(p.carry.median)} yards** and finishes ${Math.round(Math.abs(p.side.median)) ? `${Math.abs(Math.round(p.side.median))} yards ${p.side.median < 0 ? 'left' : 'right'}` : 'on line'}.`);
      if (s.worst) out.say.push(gapSay(s.worst));
      else if (s.all >= 3) out.say.push('On a good strike, every number is where a tour player’s would be at your speed.');
      if (bad) out.say.push(`${plural(bad, 'bad strike')}: ${badList(badStrikeKinds(c.shots))}.`);
      const hold = holds(c.shots, c.club, GREEN_RADIUS_YDS);
      if (hold) out.say.push(`Aimed at the middle, ${hold.now} of ${hold.of} good strikes would ${hold.tee ? 'find an ordinary fairway' : 'land on an ordinary green'}.${Math.abs(hold.move) >= 2 && hold.aimed > hold.now ? ` Aim ${Math.abs(hold.move)} yards ${hold.move > 0 ? 'right' : 'left'} and it is ${hold.aimed}.` : ''}`);
      if (landing(p)) out.say.push(landing(p));
      if (c.shots.length < 15) out.say.push('That is only a few shots, so treat it as a first look.');
      out.show.push({ kind: 'above', lanes: bagLanes(d.bag), club: c.club }, { kind: 'tiles', shots: c.shots, profile: p, air: d.bag.air });
      if (!d.gear && s.worst && /i$|PW/.test(c.club)) out.next.push({ id: 'gear', q: 'Could it be my clubs?' });
      if (why(c.shots, c.club)) out.next.push({ id: `why:${c.club}`, q: `Why does it go ${p.side.median < 0 ? 'left' : 'right'}?` });
      if (c.shots.filter((x) => x.impactOffset !== null).length >= 6) out.next.push({ id: `face:${c.club}`, q: 'Where on the face?' });
      if (clubLog(d.sessions, c.club, d.bag.air).length > 1) out.next.push({ id: `log:${c.club}`, q: 'How has it changed?' });
      out.next.push({ id: `works:${c.club}`, q: 'When does it work?' });
      break;
    }
    case 'why': {
      const c = d.bag.clubs.find((x) => x.club === arg);
      if (!c) { out.say.push(NONE); break; }
      const t = why(c.shots, c.club);
      out.say.push(t ?? 'That one finishes close enough to the line. There is nothing to explain.');
      if (c) out.show.push({ kind: 'above', lanes: bagLanes(d.bag), club: c.club });
      const lie = lieFit(c.club, c.shots.flatMap((s) => (good(s) && s.dynamicLie !== null ? [s.dynamicLie] : [])), c.profile.carry.median, d.gear);
      if (lie) out.say.push(lie);
      const split = splitMiss(d.bag);
      if (split) out.say.push(`Your ${clubName(split.short)} goes ${sideways(split.shortSide).replace(/\d+ /, '')} and your ${clubName(split.long)} goes ${sideways(split.longSide).replace(/\d+ /, '')}. Opposite misses are usually timing and not aim.`);
      for (const o of d.bag.clubs) if (o.club !== arg && why(o.shots, o.club) && out.next.length < 2) out.next.push({ id: `why:${o.club}`, q: `What about my ${clubName(o.club)}?` });
      if (c) out.next.push(clubAsk(c.club));
      break;
    }
    case 'face': {
      const c = d.bag.clubs.find((x) => x.club === arg); if (!c) { out.say.push(NONE); break; }
      if (!Number.isFinite(c.profile.impactOffset.median)) { out.say.push('TrackMan did not record where on the face you hit that club.'); out.next.push(clubAsk(c.club)); break; }
      const lost = strikeCost(c.shots); const mid = c.profile.impactOffset.median;
      out.say.push(`Your typical ${clubName(c.club)} strike is ${Math.abs(mid) < 2 ? 'in the middle' : `${Math.round(Math.abs(mid))} mm toward the ${mid > 0 ? 'toe' : 'heel'}`}, and it moves about ${Math.round(c.profile.impactOffset.mad)} mm either way.`);
      if (lost) out.say.push([lost.toe && `Good strikes toward the toe lose you ${Math.round(lost.toe.lost)} yards.`, lost.heel && `Good strikes toward the heel lose you ${Math.round(lost.heel.lost)} yards.`].filter(Boolean).join(' '));
      out.show.push({ kind: 'face', shots: c.shots, club: c.club });
      out.next.push({ id: 'bad', q: 'What about the bad ones?' }, clubAsk(c.club));
      break;
    }
    case 'works': {
      const c = d.bag.clubs.find((x) => x.club === arg); const g = c && goodSwing(c.shots);
      out.say.push(g
        ? `When the face is square and you catch the middle, your ${clubName(c!.club)} finishes **${Math.round(g.offLine)} yards** from the line. Your other good strikes finish ${Math.round(g.restOffLine)} away. You did that ${g.n} times in ${g.of}, so the swing is in there.`
        : 'I need more shots with that club, with the face and strike recorded, to find the pattern.');
      const b = c && bestShot(c.shots);
      if (c && b) out.show.push({ kind: 'best', lanes: bagLanes(d.bag).filter((l) => l.club === c.club), shot: b });
      out.next.push({ id: 'work', q: 'How do I do it more often?' });
      if (c) out.next.push({ id: `face:${c.club}`, q: 'Where on the face?' });
      break;
    }
    case 'best': {
      const b = bestShot(r.session.shots);
      if (!b) { out.say.push('There are not enough good strikes in that session to pick one.'); break; }
      out.say.push(`Your best ${clubName(b.club)}: **${Math.round(b.carry!)} yards, ${Math.round(b.side!) === 0 ? 'dead on line' : sideways(b.side!)}**.`);
      out.show.push({ kind: 'best', lanes: lanesOf(r).filter((l) => l.club === b.club), shot: b });
      out.next.push({ id: `works:${b.club}`, q: 'What made it good?' }, clubAsk(b.club));
      break;
    }
    case 'better': {
      const m = d.progress.movements; const moved = m.filter((x) => x.moved);
      const name: Record<string, string> = { carryConsistency: 'distance', strikeConsistency: 'strike', faceToPath: 'curve' };
      if (d.progress.direction === 'unknown') out.say.push('It is too early to say. I need the same club in three sessions, hit freely.');
      else if (moved.length === 0) out.say.push('You are holding steady. Nothing has moved by more than your normal shot-to-shot variation.');
      else {
        const list = (w: string) => moved.filter((x) => x.moved === w).map((x) => `${clubName(x.trend.club)} ${name[x.trend.metric]}`).join(', ');
        if (list('better')) out.say.push(`**Better:** ${list('better')}.`);
        if (list('worse')) out.say.push(`**Worse:** ${list('worse')}.`);
        out.say.push('Everything else is within your normal variation.');
      }
      const most = d.bag.clubs.map((c) => ({ c: c.club, n: clubLog(d.sessions, c.club, d.bag.air).length })).sort((a, b) => b.n - a.n)[0];
      if (most && most.n > 1) out.show.push({ kind: 'log', club: most.c });
      out.next.push({ id: 'tour', q: 'How close am I to tour?' }, { id: 'costs', q: 'What is costing me most?' });
      break;
    }
    case 'log':
      out.say.push(`Your ${clubName(arg as Club)}, session by session.`);
      out.show.push({ kind: 'log', club: arg as Club });
      out.next.push(clubAsk(arg as Club), { id: 'better', q: 'Am I getting better overall?' });
      break;
    case 'distances':
      out.say.push('The big number is your typical carry on a good strike. Eight in ten good strikes pass the small one.');
      out.show.push({ kind: 'distances' });
      out.next.push({ id: 'caddie', q: 'Which club should I hit?' }, { id: 'tour', q: 'How close am I to tour?' });
      break;
    case 'caddie':
      out.say.push('Slide to the distance you have left.');
      out.show.push({ kind: 'caddie', at: arg ? Number(arg) : null });
      out.next.push({ id: 'distances', q: 'How far do I hit everything?' });
      break;
    case 'tour':
      out.say.push('PGA Tour quality, moved to the speed you swing and the lofts you play. This is your typical good strike.');
      out.show.push({ kind: 'tour' });
      for (const c of [...d.bag.clubs].sort((a, b) => b.shots.length - a.shots.length).slice(0, 2)) out.next.push(clubAsk(c.club));
      break;
    case 'costs':
      out.say.push(d.problems.length ? 'What costs you shots, in the order I would fix it. Strike comes first when it is close, because it moves the other numbers. Tap one to make it what you practice.' : 'Nothing is costing you enough to measure.');
      if (d.problems.length) out.show.push({ kind: 'costs' });
      out.next.push({ id: 'work', q: 'How do I fix the first one?' }, { id: 'bad', q: 'What about the bad strikes?' });
      break;
    case 'bad': {
      const rows = d.bag.clubs.map((c) => ({ c, n: c.shots.filter((s) => s.flags.includes('mishit') || s.flags.includes('unusable')).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
      if (rows.length === 0) { out.say.push('You have had no bad strikes lately.'); break; }
      for (const { c, n } of rows.slice(0, 3)) out.say.push(`**${capital(clubName(c.club))}:** ${n} in ${c.shots.length}. ${capital(badList(badStrikeKinds(c.shots)))}.`);
      const t = tiring(d.sessions);
      if (t) out.say.push(`They come late: ${Math.round(t.early * 100)}% early on with a club and ${Math.round(t.late * 100)}% by the end. Change clubs or rest sooner.`);
      const top = rows[0]!.c;
      if (top.shots.filter((s) => s.impactOffset !== null).length >= 3) out.show.push({ kind: 'face', shots: top.shots, club: top.club });
      out.next.push({ id: 'work', q: 'How do I get rid of them?' });
      break;
    }
    case 'gear':
      out.say.push('It could. Modern irons are often several degrees stronger than a tour player’s, which lowers launch and spin. Pick yours and every target moves to match.');
      out.show.push({ kind: 'gear' });
      out.next.push({ id: 'tour', q: 'How close am I to tour now?' });
      break;
    case 'copy':
      out.say.push('This is everything I know: each club, the tour numbers beside yours, and every session. Paste it into any chat. It has no name or location in it.');
      out.show.push({ kind: 'copy' });
      break;
    default:
      out.say.push('I only know what is in your shots, so I could not match that. I can answer these.');
      out.next.push({ id: 'work', q: 'What should I work on?' }, { id: 'distances', q: 'How far do I hit everything?' }, { id: 'tour', q: 'How close am I to tour?' }, { id: 'bad', q: 'What about the bad ones?' });
  }
  if (out.next.length < 3 && what !== 'copy') out.next.push({ id: 'copy', q: 'Copy it all for my coach' });
  return out;
}

/** Turns what somebody types into one of the questions above. */
export function understand(text: string, clubs: Club[]): string {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ')} `;
  const number: Record<string, string> = { three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' };
  const said = t.replace(/\b(three|four|five|six|seven|eight|nine)\b/g, (w) => number[w]!);
  const club = clubs.find((c) => {
    if (c === 'Dr') return /\b(driver|dr)\b/.test(said);
    if (/^[PGSL]W$/.test(c)) return new RegExp(`\\b${c.toLowerCase()}\\b|\\b${{ P: 'pitching', G: 'gap', S: 'sand', L: 'lob' }[c[0] as 'P' | 'G' | 'S' | 'L']}\\b`).test(said);
    const n = c.slice(0, -1); const k = c.endsWith('i') ? '(i|iron)' : c.endsWith('w') ? '(w|wood)' : '(h|hybrid)';
    return new RegExp(`\\b${n} ?${k}s?\\b`).test(said);
  }) ?? (/\bwedges?\b/.test(said) ? clubs.find((c) => /^[PGSL]W$/.test(c)) : undefined);
  const has = (re: RegExp) => re.test(said);
  if (has(/\b(copy|export|send|share)\b/)) return 'copy';
  if (has(/\bwhich club\b|\bwhat club\b|\bfrom \d{2,3}\b|\b\d{2,3} (yards?|yds?|out)\b/)) {
    const n = Number(/\b(\d{2,3})\b/.exec(said)?.[1]);
    return n >= 40 && n <= 300 ? `caddie:${n}` : 'caddie';
  }
  if (has(/\b(better|improv\w*|progress|trend|chang\w*)\b/)) return club ? `log:${club}` : 'better';
  if (club && has(/\b(left|right|slic\w*|hook\w*|draw\w*|fad\w*|curv\w*|straight|direction|aim)\b/)) return `why:${club}`;
  if (club && has(/\b(face|strike|toe|heel|contact)\b/)) return `face:${club}`;
  if (club && has(/\b(best|works?|good)\b/)) return `works:${club}`;
  if (has(/\b(lofts?|lie|upright|shafts?|set up|my irons)\b/)) return 'gear';
  if (has(/\b(tour|pro|pros|pga|lpga|compare\w*)\b/)) return 'tour';
  if (has(/\b(bad|mishits?|shanks?|chunks?|tops?|topped|thin|fat|heavy)\b/)) return 'bad';
  if (has(/\b(work on|practice|practise|fix|drill\w*|help|first)\b/)) return 'work';
  if (has(/\b(cost\w*|losing|problems?|wrong|worst)\b/)) return 'costs';
  if (has(/\b(best)\b/)) return 'best';
  if (club) return `club:${club}`;
  if (has(/\b(far|distances?|carry|carries|yardages?|long|gaps?|gapping)\b/)) return 'distances';
  if (has(/\b(each|every|all|clubs)\b/)) return 'clubs';
  if (has(/\b(left|right|slic\w*|hook\w*|curv\w*)\b/)) return 'off';
  return 'unknown';
}
export const spoken = (d: Data, distance: number) => clubFor(distance, d.course.clubs.flatMap((c) => c.yardage ?? []));
