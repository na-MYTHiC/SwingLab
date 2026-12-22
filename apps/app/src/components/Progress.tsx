import { handicapRangeText, type Achievement } from '@swinglab/core';
import { capital, clubName } from '../golf.js';
import type { Direction, Movement } from '../data.js';
import { dayDate, num, plural, shortDate } from '../format.js';
import { useNav } from '../nav.js';
import { useStore } from '../store.js';
import { Chevron, Verdict } from './bits.js';
import { useWidth } from './Field.js';

const SAY: Record<Direction, string> = {
  better: 'You are getting better.',
  slipping: 'You have slipped a little.',
  mixed: 'Some of it is better, some is worse.',
  holding: 'You are holding steady.',
  unknown: 'Too early to say.',
};

const WHAT: Record<string, { name: string; unit: string; dp: number }> = {
  carryConsistency: { name: 'distance spread', unit: ' yds', dp: 0 },
  strikeConsistency: { name: 'strike spread', unit: ' mm', dp: 0 },
  faceToPath: { name: 'curve', unit: '°', dp: 1 },
};

export function ProgressTab() {
  const { progress, sessions, latest, last, focus } = useStore();
  const { open } = useNav();
  const { direction, movements } = progress;
  const changed = movements.filter((m) => m.moved);
  // Always say how the thing being worked on is going, moved or not. Hiding it
  // under good news about something else is how a verdict loses its trust.
  const mine = movements.find((m) => m.trend.club === focus?.club && m.trend.metric === ABOUT(focus.id))
    ?? movements.find((m) => m.trend.metric === 'carryConsistency');
  const lines = [...new Set([...changed.slice(0, 2), ...(mine ? [mine] : []), ...(changed.length ? changed : movements)])].slice(0, 3);

  // The same session the milestones are judged on, so the two cannot disagree.
  const handicap = latest?.report.handicap ?? null;

  const badges = latest?.report.achievements ?? [];
  const next = nearest(badges);
  const hits = last?.results.filter((r) => r.met).length ?? 0;

  return (
    <div className="view narrow">
      <header className="top pad"><p>Across {plural(sessions.length, 'session')}</p></header>
      <div className="pad">
        <h1>{verdict(direction, changed)}</h1>
        <p style={{ marginTop: 10 }}>{explain(direction, changed, sessions.length)}</p>

        {lines.length > 0 && (
          <section className="section">
            {lines.map((m) => <Line key={`${m.trend.club}${m.trend.metric}`} m={m} />)}
          </section>
        )}

        <section className="section">
          <ul className="rows">
            {last && (
              <li>
                <button type="button" className="row" onClick={() => open({ name: 'last-time' })}>
                  <span className="grow"><span className="title">Targets from last time</span><span className="sub">Set on {dayDate(last.since)}</span></span>
                  <span className="end">{hits} of {last.results.length}</span><Chevron />
                </button>
              </li>
            )}
            {handicap && (
              <li className="row">
                <span className="grow">
                  <span className="title">Newest session: ball-striking of a {handicapRangeText(handicap.low, handicap.high)} handicap</span>
                  <span className="sub">Full swings only, so not your short game or putting.</span>
                </span>
              </li>
            )}
            {badges.length > 0 && (
              <li>
                <button type="button" className="row" onClick={() => open({ name: 'milestones' })}>
                  <span className="grow">
                    <span className="title">{next ? `Next milestone: ${next.name}` : 'Every milestone earned'}</span>
                    <span className="sub">{next ? next.requirement : 'Nothing left to collect.'}</span>
                  </span>
                  <Chevron />
                </button>
              </li>
            )}
          </ul>
        </section>
      </div>
    </div>
  );
}

const ABOUT = (id: string): string =>
  /^(face-|path-)/.test(id) ? 'faceToPath' : /^(strike|low-|below|iron-)/.test(id) ? 'strikeConsistency' : 'carryConsistency';

/** Name the thing that improved when it is only one thing. */
function verdict(d: Direction, changed: Movement[]): string {
  const kinds = new Set(changed.map((m) => m.trend.metric));
  if (d === 'better' && kinds.size === 1) {
    if (kinds.has('faceToPath')) return 'You are hitting it straighter.';
    if (kinds.has('carryConsistency')) return 'Your distances are getting tighter.';
    return 'You are finding the middle more often.';
  }
  return SAY[d];
}

const nearest = (a: Achievement[]) => a.filter((x) => !x.earned).sort((x, y) => y.progress - x.progress)[0] ?? null;

function explain(d: Direction, changed: Movement[], n: number): string {
  if (d === 'unknown') {
    return n < 3
      ? `${capital(plural(3 - n, 'more session'))} with the same club and this can tell you.`
      : 'It needs the same club, hit freely rather than at set targets, in three sessions.';
  }
  if (d === 'holding') return 'Nothing has moved by more than your normal shot-to-shot variation.';
  const name = (m: Movement) => `${clubName(m.trend.club)} ${WHAT[m.trend.metric]!.name}`;
  const up = changed.filter((m) => m.moved === 'better').map(name);
  const down = changed.filter((m) => m.moved === 'worse').map(name);
  const join = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x[x.length - 1]}`);
  return [
    up.length ? `Less ${join(up)}.` : '',
    down.length ? `More ${join(down)}.` : '',
    'Anything else moved by no more than your normal shot-to-shot variation.',
  ].filter(Boolean).join(' ');
}

function Line({ m }: { m: Movement }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const w = WHAT[m.trend.metric]!;
  const abs = m.trend.metric === 'faceToPath';
  const pts = m.trend.points.map((p) => ({ v: abs ? Math.abs(p.value) : p.value, d: p.date }));
  const max = Math.max(...pts.map((p) => p.v)) * 1.1 || 1;
  const H = 116; const base = 88;
  const x = (i: number) => 6 + (i / Math.max(1, pts.length - 1)) * (width - 12);
  const y = (v: number) => base - (v / max) * (base - 22);
  const show = (v: number) => `${num(v, w.dp)}${w.unit}`;
  return (
    <div className="trend" ref={ref}>
      <div className="trend-head">
        <h2>{capital(clubName(m.trend.club))} {w.name}</h2>
        <Verdict kind={m.moved === 'better' ? 'good' : m.moved === 'worse' ? 'bad' : 'plain'}>
          {m.moved === 'better' ? 'Better' : m.moved === 'worse' ? 'Worse' : 'No clear change'}
        </Verdict>
      </div>
      <p className="muted">{abs ? 'Face to path. ' : ''}From about {show(m.from)} to {show(m.to)}{abs ? '. Zero is dead straight.' : '. Lower is better.'}{m.flipped ? ' It curves the other way now.' : ''}</p>
      {width > 0 && (
        <svg viewBox={`0 0 ${width} ${H}`} aria-hidden="true">
          <path d={pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.v)}`).join(' ')} />
          {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.v)} r={i === pts.length - 1 ? 6 : 3.5} />)}
          <text x={0} y={y(pts[0]!.v) - 12 < 12 ? y(pts[0]!.v) + 24 : y(pts[0]!.v) - 12}>{show(pts[0]!.v)}</text>
          <text x={width} y={y(pts[pts.length - 1]!.v) - 14 < 12 ? y(pts[pts.length - 1]!.v) + 26 : y(pts[pts.length - 1]!.v) - 14} textAnchor="end">{show(pts[pts.length - 1]!.v)}</text>
          <text x={0} y={H - 2}>{shortDate(pts[0]!.d)}</text>
          <text x={width} y={H - 2} textAnchor="end">{shortDate(pts[pts.length - 1]!.d)}</text>
        </svg>
      )}
    </div>
  );
}

export function Milestones() {
  const { latest } = useStore();
  const all = [...(latest?.report.achievements ?? [])].sort((a, b) => Number(a.earned) - Number(b.earned) || b.progress - a.progress);
  return (
    <div className="pad narrow">
      <p className="muted">Judged on your newest session.</p>
      <ul className="rows">
        {all.map((a) => (
          <li key={a.id} className="row">
            <span className="grow"><span className="title">{a.name}</span><span className="sub">{a.requirement}</span></span>
            {a.earned ? <Verdict kind="good">Earned</Verdict> : <span className="muted">{Math.min(99, Math.round(a.progress * 100))}%</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
