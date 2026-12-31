/**
 * Golf, in words.
 *
 * Every sentence a finding can put on the first screen is written here, from
 * that finding's own measurements, so the wording can be read and tested in
 * one place. If a number is missing the engine's own title is used instead: a
 * plain sentence beats a clever one with a hole in it.
 */
import { buildOptimals, type MissPattern, type Club, type ClubProfile, type ClubYardage, type Conditions, type Finding } from '@swinglab/core';

/** `y` is the POOLED yardage entry for finding.club (the Clubs tab number), or null. */
export interface Headline { say: string; topic: string; meanwhile: string }
type Make = (f: Finding, y: ClubYardage | null) => Headline;

const WORDS: Partial<Record<Club, string>> = {
  Dr: 'driver', PW: 'pitching wedge', GW: 'gap wedge', SW: 'sand wedge', LW: 'lob wedge', Putt: 'putter',
};
export function clubName(c: Club | null): string {
  if (!c || c === 'unknown') return 'club';
  if (WORDS[c]) return WORDS[c] as string;
  const kind = c.endsWith('w') ? 'wood' : c.endsWith('h') ? 'hybrid' : 'iron';
  return `${c.slice(0, -1)}-${kind}`;
}
const ev = (f: Finding, label: string) => f.evidence.find((e) => e.label === label)?.value ?? NaN;
const ref = (f: Finding, label: string) => f.evidence.find((e) => e.label === label)?.reference ?? NaN;
const n0 = (v: number) => Math.abs(Math.round(v)).toLocaleString('en-US');
const n1 = (v: number) => String(Math.abs(Math.round(v * 10) / 10));
const way = (v: number, plus: string, minus: string, unit = '') =>
  Math.round(v) === 0 ? 'straight' : `${n0(v)}${unit} ${v > 0 ? plus : minus}`;
const yds = (v: number) => `${n0(v)} ${Math.round(Math.abs(v)) === 1 ? 'yard' : 'yards'}`;
const inches = (v: number) => `${n1(v)} ${n1(v) === '1' ? 'inch' : 'inches'}`;

const planOn = (y: ClubYardage | null) =>
  y ? `Count on ${y.plays} until it tightens. Eight in ten good strikes go past that.` : 'Plan on your normal one, not your best one.';
const aim = (y: ClubYardage | null) => (!y ? 'Keep your aim where it is for now.'
  : y.aimSide === 'straight' || Math.round(Math.abs(y.aimYards)) < 1 ? 'Aim straight. Your shots finish around the target.'
    : `Aim ${yds(y.aimYards)} ${y.aimSide} of the target until it changes.`);
const EASY = 'Hit at about 70% effort. Speed hides a poor strike.';
const NOT_HARDER = 'Do not swing harder. The missing speed is in the strike.';

const strike = (side: 'toe' | 'heel'): Make => (f) => ({
  say: `You hit your ${clubName(f.club)} ${n0(ev(f, 'Impact offset'))}\u00a0mm toward the ${side}.`,
  topic: `${clubName(f.club)} strike`, meanwhile: EASY,
});
const face = (word: 'open' | 'closed', curve: string): Make => (f, y) => ({
  say: `Your ${clubName(f.club)} face is ${n1(ev(f, 'Face to path'))}° ${word} to your swing, so the ball ${curve}.`,
  topic: `${clubName(f.club)} face`, meanwhile: aim(y),
});
const path = (dir: string): Make => (f, y) => ({
  say: `Your ${clubName(f.club)} swing travels ${n1(ev(f, 'Club path'))}° ${dir}.`,
  topic: `${clubName(f.club)} path`, meanwhile: aim(y),
});
const bias = (word: 'short of' | 'past', fix: string): Make => (f) => ({
  say: `You finish ${yds(ev(f, 'Distance bias'))} ${word} your targets.`,
  topic: 'your numbers', meanwhile: fix,
});
/** Gap findings name the shorter club only in an evidence label: "7i carry". */
function pair(f: Finding) {
  const rows = f.evidence.filter((e) => e.label.endsWith(' carry'))
    .map((e) => ({ club: e.label.slice(0, -' carry'.length) as Club, carry: e.value }));
  const long = rows.find((r) => r.club === f.club) ?? { club: f.club as Club, carry: NaN };
  const short = rows.find((r) => r.club !== f.club) ?? { club: 'unknown' as Club, carry: NaN };
  return { L: clubName(long.club), S: clubName(short.club), l: long.carry, s: short.carry };
}

export const HEADLINES: Record<string, Make> = {
  'carry-inconsistent': (f, y) => ({
    say: `Your ${clubName(f.club)} carries anywhere from ${n0(ev(f, 'Shortest'))} to ${n0(ev(f, 'Longest'))}.`,
    topic: `${clubName(f.club)} distance`, meanwhile: planOn(y),
  }),
  'dispersion-wide': (f, y) => ({
    say: `Your ${clubName(f.club)} finishes anywhere from ${way(ev(f, 'Widest left'), 'right', 'left')} to ${way(ev(f, 'Widest right'), 'right', 'left')}.`,
    topic: `${clubName(f.club)} direction`, meanwhile: aim(y),
  }),
  'aim-off': (f, y) => ({
    say: `Your ${clubName(f.club)} flies straight, but ${n0(ev(f, 'Off line'))} yards ${ev(f, 'Off line') > 0 ? 'right' : 'left'}.`,
    topic: `${clubName(f.club)} aim`, meanwhile: 'Lay a club along your toes, step behind it and see where it points.',
  }),
  'face-open-to-path': face('open', 'fades or slices'),
  'face-closed-to-path': face('closed', 'draws or hooks'),
  'path-out-to-in': path('from out to in'),
  'path-in-to-out': path('from in to out'),
  'face-inconsistent': (f, y) => ({
    say: `Your ${clubName(f.club)} face arrives anywhere from ${way(ev(f, 'Most closed'), 'open', 'closed', '°')} to ${way(ev(f, 'Most open'), 'open', 'closed', '°')}.`,
    topic: `${clubName(f.club)} start line`, meanwhile: aim(y),
  }),
  'strike-toe-biased': strike('toe'),
  'strike-heel-biased': strike('heel'),
  'strike-scattered': (f) => ({
    say: `Your ${clubName(f.club)} strike moves about ${n0(ev(f, 'Strike spread'))} mm either way across the face.`,
    topic: `${clubName(f.club)} strike`, meanwhile: EASY,
  }),
  'low-smash-factor': (f) => ({
    say: `Your ${clubName(f.club)} gets ${n0((ev(f, 'Smash factor') / ref(f, 'Smash factor')) * 100)}% of the ball speed a clean strike gives.`,
    topic: `${clubName(f.club)} strike`, meanwhile: NOT_HARDER,
  }),
  'below-tour-efficiency': (f) => ({
    say: `Struck cleanly, your ${clubName(f.club)} would carry about ${n0(ev(f, 'Carry at tour strike'))} at the speed you swing now.`,
    topic: `${clubName(f.club)} strike`, meanwhile: NOT_HARDER,
  }),
  'high-mishit-rate': (f) => ({
    say: `With your ${clubName(f.club)}, ${n0(ev(f, 'Mishits'))} of ${n0(ev(f, 'Shots'))} shots were bad strikes.`,
    topic: `${clubName(f.club)} strike`, meanwhile: EASY,
  }),
  'driver-negative-aoa': (f) => ({
    say: `You hit down on your driver by ${n1(ev(f, 'Attack angle'))}°.`,
    topic: 'driver launch', meanwhile: 'Tee it higher and play it forward, off your lead heel.',
  }),
  'iron-positive-aoa': (f) => ({
    say: `You hit up on your ${clubName(f.club)} by ${n1(ev(f, 'Attack angle'))}°.`,
    topic: `${clubName(f.club)} strike`, meanwhile: 'Play the ball one ball-width back, with your hands ahead of it.',
  }),
  'low-point-behind-ball': (f) => ({
    say: `Your ${clubName(f.club)} bottoms out ${n1(ev(f, 'Low point')) === '0' ? 'just' : `${inches(ev(f, 'Low point'))}`} before the ball.`,
    topic: `${clubName(f.club)} contact`, meanwhile: 'Hit three-quarter shots, ball first.',
  }),
  'low-point-inconsistent': (f) => ({
    say: `The bottom of your ${clubName(f.club)} swing moves about ${inches(ev(f, 'Low point spread'))} either way.`,
    topic: `${clubName(f.club)} contact`, meanwhile: 'Hit three-quarter shots, ball first.',
  }),
  'spin-too-high': (f) => ({
    say: `Your ${clubName(f.club)} spins at ${n0(ev(f, 'Spin rate'))}, about ${n0(ev(f, 'Spin rate') - ref(f, 'Spin rate'))} too much.`,
    topic: `${clubName(f.club)} spin`,
    meanwhile: f.club === 'Dr' ? 'Tee it higher and play it forward, off your lead heel.'
      : 'Try the ball half a ball back, with your hands slightly ahead.',
  }),
  'spin-too-low': (f) => ({
    say: `Your ${clubName(f.club)} spins at ${n0(ev(f, 'Spin rate'))}, about ${n0(ref(f, 'Spin rate') - ev(f, 'Spin rate'))} too little.`,
    topic: `${clubName(f.club)} spin`, meanwhile: 'Expect it to run on after it lands.',
  }),
  'dynamic-loft-inconsistent': (f, y) => ({
    say: `Your ${clubName(f.club)} arrives with anywhere from ${n0(ev(f, 'Lowest'))}° to ${n0(ev(f, 'Highest'))}° of loft.`,
    topic: `${clubName(f.club)} flight`, meanwhile: planOn(y),
  }),
  'launch-window-wide': (f, y) => ({
    say: `Your ${clubName(f.club)} takes off anywhere from ${n0(ev(f, 'Lowest'))}° to ${n0(ev(f, 'Highest'))}°.`,
    topic: `${clubName(f.club)} flight`, meanwhile: planOn(y),
  }),
  'spin-inconsistent': (f, y) => ({
    say: `Your ${clubName(f.club)} spins anywhere from ${n0(ev(f, 'Lowest'))} to ${n0(ev(f, 'Highest'))}.`,
    topic: `${clubName(f.club)} flight`, meanwhile: planOn(y),
  }),
  'gap-inverted': (f) => { const p = pair(f); return {
    say: `Your ${p.S} goes further than your ${p.L}, ${n0(p.s)} against ${n0(p.l)}.`,
    topic: 'your gaps', meanwhile: `Use the ${p.S} for both until the ${p.L} passes it.`,
  }; },
  'gap-overlap': (f) => { const p = pair(f); return {
    say: `Your ${p.L} and ${p.S} go almost the same distance, ${n0(p.l)} and ${n0(p.s)}.`,
    topic: 'your gaps', meanwhile: 'Pick one of them for that distance and stay with it.',
  }; },
  'gap-oversized': (f) => { const p = pair(f); return {
    say: `You have ${n0(ev(f, 'Gap'))} yards between your ${p.L} and your ${p.S}.`,
    topic: 'your gaps', meanwhile: `Grip down on the ${p.L} for the distances in between.`,
  }; },
  'target-short-bias': bias('short of', 'Take more club until your numbers are right.'),
  'target-long-bias': bias('past', 'Take less club until your numbers are right.'),
  'target-distance-spread': (f) => ({
    say: `Aiming at a target, you finish anywhere from ${way(ev(f, 'Worst short'), 'long', 'short')} to ${way(ev(f, 'Worst long'), 'long', 'short')}.`,
    topic: 'distance control', meanwhile: 'Full routine on every ball, and no re-hits.',
  }),
  'weak-target-distance': (f) => ({
    say: `${n0(ev(f, 'Weakest target'))} yards is your weakest distance.`,
    topic: `${n0(ev(f, 'Weakest target'))} yards`,
    meanwhile: `When you can choose, leave yourself ${n0(ev(f, 'Strongest target'))}. That is your best.`,
  }),
};

export function headlineFor(f: Finding, y: ClubYardage | null): Headline {
  const h = HEADLINES[f.id]?.(f, y);
  if (h && !/NaN|undefined|null/.test(h.say + h.meanwhile)) return h;
  return { say: `${f.title}.`, topic: f.club ? `your ${clubName(f.club)}` : 'this', meanwhile: '' };
}
export const buttonFor = (h: Headline) => `Practice ${h.topic}`;
export function clubFor(d: number, book: ClubYardage[]): string {
  const name = (c: ClubYardage) => clubName(c.club);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const off = (c: ClubYardage) => (Math.abs(d - c.typical) <= 2 ? 'right on it'
    : c.typical < d ? `${d - c.typical} short` : `${c.typical - d} long`);
  const dr = book.find((c) => c.club === 'Dr');
  const grass = book.filter((c) => c.club !== 'Dr' && c.club !== 'Putt').sort((a, b) => a.typical - b.typical);
  const lo = grass[0]; const hi = grass[grass.length - 1];
  if (!lo || !hi) {
    if (!dr) return '';
    return d > dr.typical + 10 ? `Out of reach. Your driver carries ${dr.typical}.`
      : d >= dr.typical - 20 ? `Off a tee, driver. Carries ${dr.typical}.` : `You have only hit driver, which carries ${dr.typical}.`;
  }
  if (d > hi.typical + 10) {
    const leaves = `From the grass, ${name(hi)} leaves ${d - hi.typical}.`;
    if (dr && d > dr.typical + 10) return `Out of reach. Your driver carries ${dr.typical}.`;
    if (dr && d >= dr.typical - 20) return `Off a tee, driver. Carries ${dr.typical}. ${leaves}`;
    return `Longer than your ${name(hi)}, which carries ${hi.typical} and leaves ${d - hi.typical}.`;
  }
  if (d < lo.typical - 10) return `Less than a full ${name(lo)}, which carries ${lo.typical}.`;
  const best = [...grass].sort((a, b) => Math.abs(a.typical - d) - Math.abs(b.typical - d) || b.typical - a.typical)[0]!;
  if (Math.abs(best.typical - d) > 10) {
    const s = [...grass].reverse().find((c) => c.typical < d)!; const l = grass.find((c) => c.typical > d)!;
    return `Between clubs. ${cap(name(s))} is ${off(s)}, ${name(l)} is ${off(l)}.`;
  }
  const clear = best.plays < d && best.typical <= d + 2 ? grass.find((c) => c.plays >= d) : undefined;
  // The normal carry is the middle shot, so say how short the rest can come.
  return `${cap(name(best))}. It normally carries ${best.typical}${best.typical === d ? '' : ` (${off(best)})`}, and two in ten good strikes come up short of ${best.plays}.`
    + (clear && clear.typical - d <= 20 ? ` If short is trouble, take ${name(clear)}.` : '');
}

/** The engine's prose is spelled one way and TrackMan's screens another. */
const US: Record<string, string> = {
  practise: 'practice', practised: 'practiced', practises: 'practices', practising: 'practicing',
  centre: 'center', centred: 'centered', recognise: 'recognize', recognised: 'recognized',
  randomised: 'randomized', neutralise: 'neutralize', behaviour: 'behavior', towards: 'toward',
};
const SPELLING = new RegExp(`\\b(${Object.keys(US).join('|')})\\b`, 'gi');
const match = (from: string, to: string) => (from[0] === from[0]!.toUpperCase() ? capital(to) : to);

const CODE = /\b(Dr|[1-9][0-9]?[iwh]|PW|GW|SW|LW)(s?)\b/g;
/** The engine writes club codes; people say "7-iron". */
export function plain(text: string): string {
  // The mode is shown beside the step, so the step need not repeat it.
  return capital(text.replace(/^Range[.,:] /, '')).replace(SPELLING, (w) => US[w.toLowerCase()] ? match(w, US[w.toLowerCase()]!) : w)
    .replace(/\*(\w+)\*/g, '$1')
    .replace(/before anything below counts/, 'before the next part').replace(CODE, (_, code: string, s: string) => clubName(code as Club) + s);
}
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** "6 right", "3 left", "straight": a signed sideways distance in words. */
export const sideways = (v: number): string =>
  Math.round(v) === 0 ? 'straight' : `${Math.abs(Math.round(v))} ${v > 0 ? 'right' : 'left'}`;

/** What a block is for, said the way you would say it to a friend. */
export function blockTitle(b: { id: string; title: string; club: Club | null; targetDistance: number | null }): string {
  const c = clubName(b.club);
  const kind = b.id.replace(/^rx-/, '');
  if (kind === 'warmup') return 'Warm up';
  if (kind === 'shot-analysis') return 'Hit 20 and save them';
  if (kind === 'transfer') return 'Play a few holes';
  if (kind === 'gapping') return 'Find the carry of every club';
  if (kind === 'calibration') return 'Find your real numbers';
  if (kind === 'target-spread') return 'Land it close, under a score';
  if (kind === 'driver-launch') return 'Launch the driver higher';
  if (kind === 'driver-spin') return 'Take spin off the driver';
  if (kind.startsWith('weak-distance')) return `Get better from ${b.targetDistance}`;
  const says: [string, string][] = [
    ['strike-', `Find the middle of the ${c}`], ['smash-', `Find the middle of the ${c}`],
    ['efficiency-', `Find the middle of the ${c}`], ['distance-', `Carry the ${c} the same every time`],
    ['dispersion-', `Narrow the ${c} pattern`], ['aim-', `Fix your ${c} aim`], ['aoa-', `Hit down on the ${c}`],
    ['delivery-', `Fly the ${c} the same every time`], ['spin-low-', `Put spin back on the ${c}`],
    ['spin-high-', `Take spin off the ${c}`], ['lowpoint-', `Hit ball first with the ${c}`],
    ['face-', `Start the ${c} on line`], ['f2p-', `Square the ${c} face`], ['path-', `Straighten the ${c} path`],
    ['mishit-', `Cut out the bad ${c} shots`],
  ];
  return says.find(([k]) => kind.startsWith(k))?.[1] ?? plain(b.title);
}

/** One number against its ideal, ready to draw. */
export interface Ideal { key: string; label: string; you: number; lo: number; hi: number; unit: string; dp: number; note?: string | undefined; /** Smaller is always better. */ spread?: boolean }

/** A single-figure player's spread, as a share of the carry. */
const GOOD_SPREAD = 0.05;

/**
 * Every number worth comparing for one club, worst first.
 *
 * Launch, spin, smash and attack come from TrackMan's tour averages moved to
 * this player's club speed, or its optimiser for a driver. Face and path have no
 * tour table: square is square at any speed.
 */
export function idealsFor(p: ClubProfile, conditions: Conditions): Ideal[] {
  const out: Ideal[] = [];
  const add = (i: Ideal) => { if (Number.isFinite(i.you) && Number.isFinite(i.lo) && Number.isFinite(i.hi)) out.push(i); };
  const from = buildOptimals(p, null, conditions);
  const dp: Record<string, number> = { attackAngle: 1, launchAngle: 1, spinRate: 0, smashFactor: 2 };
  const names: Record<string, string> = { attackAngle: 'Attack angle', launchAngle: 'Launch', spinRate: 'Spin', smashFactor: 'Smash factor' };
  for (const c of from?.comparisons ?? []) {
    if (!(c.window.metric in dp)) continue;
    add({ key: c.window.metric, label: names[c.window.metric]!, you: c.actual, lo: c.window.min, hi: c.window.max, unit: c.window.unit, dp: dp[c.window.metric]! });
  }
  add({ key: 'faceToPath', label: 'Face to path', you: p.faceToPath.median, lo: -2, hi: 2, unit: '°', dp: 1, note: p.faceToPath.median > 2 ? 'Open, so it fades.' : p.faceToPath.median < -2 ? 'Closed, so it draws.' : undefined });
  add({ key: 'clubPath', label: 'Club path', you: p.clubPath.median, lo: -3, hi: 3, unit: '°', dp: 1, note: p.clubPath.median < -3 ? 'From out to in.' : p.clubPath.median > 3 ? 'From in to out.' : undefined });
  if (p.distinctTargets <= 1 && Number.isFinite(p.carry.median)) {
    add({ key: 'carrySpread', label: 'Distance spread, give or take', you: p.carry.mad, lo: 0, hi: Math.max(3, p.carry.median * GOOD_SPREAD), unit: 'yds', dp: 0, spread: true });
  }
  add({ key: 'sideSpread', label: 'Side spread, give or take', you: p.side.mad, lo: 0, hi: Math.max(3, p.carry.median * GOOD_SPREAD), unit: 'yds', dp: 0, spread: true });
  const line = Math.max(4, Math.round(p.carry.median * 0.03));
  add({ key: 'offLine', label: 'Middle of your pattern', you: p.side.median, lo: -line, hi: line, unit: 'yds', dp: 0 });
  add({ key: 'impact', label: 'Strike, toe or heel', you: p.impactOffset.median, lo: -6, hi: 6, unit: 'mm', dp: 0, note: p.impactOffset.median > 6 ? 'Toward the toe.' : p.impactOffset.median < -6 ? 'Toward the heel.' : undefined });
  add({ key: 'strikeSpread', label: 'Strike spread, give or take', you: p.impactOffset.mad, lo: 0, hi: 6, unit: 'mm', dp: 0, spread: true });
  if (p.mishitCount > 0 && p.shotCount >= 10) {
    add({ key: 'badStrikes', label: 'Bad strikes', you: p.mishitRate * 100, lo: 0, hi: 10, unit: '%', dp: 0, spread: true });
  }
  const off = (i: Ideal) => Math.max(0, i.lo - i.you, i.you - i.hi) / (i.hi - i.lo || 1);
  return out.sort((a, b) => off(b) - off(a));
}

const GAUGE: [RegExp, string][] = [
  [/^aim-/, 'offLine'], [/^carry-/, 'carrySpread'], [/^high-mishit/, 'badStrikes'], [/^dispersion|^face-incons/, 'sideSpread'], [/^face-/, 'faceToPath'], [/^path-/, 'clubPath'],
  [/^strike-(toe|heel)/, 'impact'], [/^strike-scattered/, 'strikeSpread'], [/^low-smash|^below-tour|^strike-/, 'smashFactor'], [/aoa$/, 'attackAngle'],
  [/^spin/, 'spinRate'], [/^launch|^dynamic/, 'launchAngle'],
];
/** The one comparison that shows this problem best. */
export function idealFor(f: Finding, ideals: Ideal[]): Ideal | null {
  const key = GAUGE.find(([re]) => re.test(f.id))?.[1];
  return ideals.find((i) => i.key === key) ?? null;
}

/** What a club's misses have in common, and the first thing to try. */
export function missAdvice(m: MissPattern, c: Club): string[] {
  const out: string[] = [];
  const share = m.bad / m.total;
  if (m.bad >= 2 && m.badKind) {
    out.push({
      heel: 'Most bad ones come off the heel, where shanks live. Put a rolled-up sock just outside the toe of the club and miss it. If you clip it, you are reaching.',
      toe: 'Most bad ones come off the toe. Put a rolled-up sock just inside the heel of the club and miss it. If you clip it, you are pulling in.',
      thin: c === 'Dr' ? 'Most bad ones come out thin. Keep your chest down until the ball has gone.'
        : 'Most bad ones come out thin. Draw a line, play the ball on it, and brush the ground on the target side of the line.',
      fat: 'Most bad ones are heavy. Draw a line, play the ball on the target side of it, and brush the ground past the line.',
    }[m.badKind]);
  } else if (share >= 0.2) {
    out.push('Too many bad strikes to be luck. Swing at about 70% until eight in ten feel solid, then build back up.');
  }
  const more = Math.max(m.left, m.right);
  const less = Math.min(m.left, m.right);
  if (more >= 2 && more >= 2 * less) {
    const way = m.right > m.left ? 'right' : 'left';
    out.push(m.cause === 'curves' ? `Your good ones miss ${way} by curving there, so work on face to path, not aim.`
      : m.cause === 'starts' ? `Your good ones miss ${way} by starting there. Check your aim first, then where the face points.`
        : `Your good ones mostly miss ${way}.`);
  } else if (m.left >= 2 && m.right >= 2) {
    out.push('You miss both ways, so moving your aim will not help. The start line is the job.');
  }
  if (m.short !== null && m.long !== null && m.short >= 2 && m.short >= 2 * m.long) {
    out.push('Good strikes that miss long or short mostly come up short. Take one more club.');
  }
  return out;
}
