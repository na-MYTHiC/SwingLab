import { useMemo } from 'react';
import { type Achievement } from '@swinglab/core';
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
  faceToPath: { name: 'face to path', unit: '°', dp: 1 },
};

export function ProgressTab() {
  const { progress, sessions, latest, readOf, last } = useStore();
  const { open } = useNav();
  const { direction, movements } = progress;
  const changed = movements.filter((m) => m.moved);
  const lines = (changed.length > 0 ? changed : movements).slice(0, 3);

  // One session's estimate swings by several strokes; the middle of three does not.
  const handicap = useMemo(() => {
    const got = sessions.slice(0, 6).flatMap((s) => {
      const h = readOf(s.id)?.report.handicap;
      return h && Number.isFinite(h.estimate) ? [h] : [];
    }).slice(0, 3).sort((a, b) => a.estimate - b.estimate);
    return got[got.length >> 1] ?? null;
  }, [sessions, readOf]);

  const badges = latest?.report.achievements ?? [];
  const next = nearest(badges);
  const hits = last?.results.filter((r) => r.met).length ?? 0;

  return (
    <div className="view narrow">
      <header className="top pad"><p>Across {plural(sessions.length, 'session')}</p></header>
      <div className="pad">
        <h1>{SAY[direction]}</h1>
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
                  <span className="title">{Math.round(handicap.estimate) <= 0 ? 'Ball-striking of a scratch player' : `Ball-striking of about a ${Math.round(handicap.estimate)} handicap`}</span>
                  <span className="sub">Give or take {Math.round((handicap.high - handicap.low) / 2)}. Full swings only, so not your short game or putting.</span>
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
    up.length ? `Your ${join(up)} improved.` : '',
    down.length ? `Your ${join(down)} got worse.` : '',
  ].filter(Boolean).join(' ');
}

function Line({ m }: { m: Movement }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const w = WHAT[m.trend.metric]!;
  const abs = m.trend.metric === 'faceToPath';
  const pts = m.trend.points.map((p) => ({ v: abs ? Math.abs(p.value) : p.value, d: p.date }));
  const max = Math.max(...pts.map((p) => p.v)) * 1.1 || 1;
  const H = 92; const base = 66;
  const x = (i: number) => 6 + (i / Math.max(1, pts.length - 1)) * (width - 12);
  const y = (v: number) => base - (v / max) * (base - 8);
  const show = (v: number) => `${num(v, w.dp)}${w.unit}`;
  return (
    <div className="trend" ref={ref}>
      <div className="trend-head">
        <h2>{capital(clubName(m.trend.club))} {w.name}</h2>
        <Verdict kind={m.moved === 'better' ? 'good' : m.moved === 'worse' ? 'bad' : 'plain'}>
          {m.moved === 'better' ? 'Better' : m.moved === 'worse' ? 'Worse' : 'Steady'}
        </Verdict>
      </div>
      <p className="muted">From about {show(m.from)} to {show(m.to)}. Lower is better.</p>
      {width > 0 && (
        <svg viewBox={`0 0 ${width} ${H}`} aria-hidden="true">
          <path d={pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.v)}`).join(' ')} />
          {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.v)} r={i === pts.length - 1 ? 6 : 3.5} />)}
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
