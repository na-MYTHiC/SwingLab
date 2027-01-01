import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { findingKey, type Club, type Shot } from '@swinglab/core';
import { Face } from '../components/Field.js';
import { GearPanel } from '../components/Gear.js';
import { AddFiles } from '../components/bits.js';
import { Bar, Ring } from '../components/game-bits.js';
import { clubLog, coachText, standing, tourLines } from '../coach.js';
import { plural, shortDate } from '../format.js';
import { capital, clubName, headlineFor, sideways } from '../golf.js';
import { useStore } from '../store.js';

import { AllClubs, OneClub, story } from './Shots.js';
import { Stage, type Lane, type View } from './Stage.js';
import { answer, opening, spoken, understand, why, type Answer, type Ask, type Show } from './talk.js';
import type { Key } from './numbers.js';

/** What has been asked since the app was opened, kept while you look at another tab. */
let kept: { about: string; asked: Ask[] } = { about: '', asked: [] };

/** The home page is the conversation. It opens with what matters and answers from your shots. */
export function Coach() {
  const d = useStore();
  const { latest, career, error } = d;
  const about = `${latest?.session.id}`;
  const [asked, setAsked] = useState<Ask[]>(() => (kept.about === about ? kept.asked : []));
  const [text, setText] = useState('');
  const end = useRef<HTMLLIElement>(null);
  const first = useRef(asked.length);
  useEffect(() => { kept = { about, asked }; }, [about, asked]);
  const was = useRef(about);
  useEffect(() => { if (was.current !== about) { was.current = about; setAsked([]); } }, [about]);
  // A new answer is read from its question down, so that is what comes to the top.
  useEffect(() => {
    if (asked.length <= first.current) return;
    first.current = asked.length;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    end.current?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
  }, [asked]);
  const open = useMemo(() => (latest ? opening(d) : null), [latest, d.focus, d.bag]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!latest || !open) return null;
  const ask = (a: Ask) => setAsked((l) => [...l.slice(-11), a]);
  const clubs = d.bag.clubs.map((c) => c.club);
  const done = new Set(asked.map((a) => a.id));
  const all = (asked.length ? answer(asked[asked.length - 1]!.id, d) : open).next;
  const fresh = all.filter((n) => !done.has(n.id));
  const next = (fresh.length > 1 ? fresh : [...fresh, ...open.next.filter((n) => !done.has(n.id) && !fresh.some((f) => f.id === n.id)), ...all.filter((n) => !fresh.includes(n))]).slice(0, 5);

  return (
    <div className="view nx chat">
      <header className="nx-top pad">
        <div className="nx-level"><Ring value={career.into / career.need} size={40} width={4}><b>{career.level}</b></Ring>
          <span><strong>{career.title}</strong><small>{career.weeks > 0 ? `${career.weeks}-week run` : `${career.need - career.into} XP to level ${career.level + 1}`}</small></span></div>
        <AddFiles className="nx-add wide"><span aria-hidden="true">+</span> Add session</AddFiles>
      </header>
      {error && <div className="pad"><p className="note error" role="alert">{error}</p></div>}
      <ol className="talk">
        <li><Reply a={open} ask={ask} first /></li>
        {asked.map((a, i) => (
          <li key={i} ref={i === asked.length - 1 ? end : undefined} className={i === asked.length - 1 ? 'newest' : undefined}>
            <p className="you"><span>{a.q}</span></p>
            <Reply a={answer(a.id, d)} ask={ask} />
          </li>
        ))}
      </ol>
      <div className="askbar">
        <div className="nx-next">
          {next.map((n) => (
            <button type="button" key={n.id + n.q} onClick={() => ask(n)}>{n.q}</button>
          ))}
        </div>
        <form className="pad" onSubmit={(e) => {
          e.preventDefault();
          const q = text.trim(); if (!q) return;
          ask({ q, id: understand(q, clubs) }); setText('');
          (document.activeElement as HTMLElement | null)?.blur();
        }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask about your shots" aria-label="Ask about your shots" enterKeyHint="send" maxLength={120} />
          <button type="submit" aria-label="Ask" disabled={!text.trim()}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20V5M6 11l6-6 6 6" /></svg></button>
        </form>
      </div>
    </div>
  );
}

/** `**bold**` and nothing else. */
const rich = (s: string): ReactNode[] => s.split('**').map((t, i) => (i % 2 ? <strong key={i}>{t}</strong> : t));

function Reply({ a, ask, first = false }: { a: Answer; ask: (a: Ask) => void; first?: boolean }) {
  const [lead, ...rest] = a.say;
  return (
    <div className="reply">
      {first ? (
        <>
          <p className="pad muted">{lead}</p>
          {rest[0] && <h1 className="pad">{(rest[0].split('**')[1] ?? rest[0])}</h1>}
          {rest[0]?.split('**')[2] && <p className="pad">{rest[0].split('**')[2]!.trim()}</p>}
          {a.show.map((s, i) => <Picture key={i} s={s} ask={ask} />)}
          {rest.slice(1).map((s) => <p className="pad" key={s}>{rich(s)}</p>)}
        </>
      ) : (
        <>{a.say.map((s) => <p className="pad" key={s}>{rich(s)}</p>)}{a.show.map((s, i) => <Picture key={i} s={s} ask={ask} />)}</>
      )}
    </div>
  );
}

const aboutClub = (c: Club): Ask => ({ id: `club:${c}`, q: `Tell me about my ${clubName(c)}` });

function Picture({ s, ask }: { s: Show; ask: (a: Ask) => void }) {
  const d = useStore();
  switch (s.kind) {
    case 'flight': return <Live lanes={s.lanes} start="behind" club={s.club} fly />;
    case 'above': return <Live lanes={s.lanes} start="above" club={s.club} />;
    case 'best': return <Live lanes={s.lanes} start="behind" club={s.lanes[0]?.club ?? null} shot={s.shot} />;
    case 'face': return <div className="pad nx-face"><Face shots={s.shots} club={s.club} /></div>;
    case 'tiles': return <Tiles {...s} />;
    case 'clubs': return (
      <div className="pad"><AllClubs bare onClub={(c) => ask(aboutClub(c))} data={s.read.report.profiles.map((p) => ({ club: p.club, shots: s.read.session.shots.filter((x) => x.club === p.club), profile: p }))} /></div>
    );
    case 'distances': return <Distances onClub={(c) => ask(aboutClub(c))} />;
    case 'tour': return <Tour onClub={(c) => ask(aboutClub(c))} />;
    case 'costs': return <Costs />;
    case 'caddie': return <Caddie from={s.at} />;
    case 'gear': return <div className="pad"><GearPanel /></div>;
    case 'log': return <Log club={s.club} />;
    case 'copy': return (
      <div className="pad"><button type="button" className="button main" onClick={() => {
        void navigator.clipboard.writeText(coachText(d.problems, d.course, d.sessions)).then(() => d.say({ text: 'Copied. Paste it into your chat.' }), () => d.say({ text: 'This browser would not copy it.' }));
      }}>Copy full report</button></div>
    );
  }
}

const ANGLES: [View, string][] = [['behind', 'Behind'], ['above', 'Above'], ['side', 'Side on']];
/** A stage you can turn and touch, sitting in the conversation. */
function Live({ lanes, start, club: only, shot = null, fly = false }: { lanes: Lane[]; start: View; club: Club | null; shot?: Shot | null; fly?: boolean }) {
  const [view, setView] = useState(start);
  const [club, setClub] = useState<Club | null>(only);
  const [picked, setPicked] = useState<Shot | null>(shot);
  const shown = lanes.filter((l) => club === null || l.club === club);
  const n = shown.reduce((k, l) => k + l.shots.length, 0);
  return (
    <figure className="live">
      <Stage lanes={lanes} club={club ?? (lanes.length === 1 ? lanes[0]!.club : null)} view={view} height={300} picked={picked} fly={fly && view !== 'above'}
        onPick={(s) => setPicked(s)} onClub={(c) => { setClub(only === null && club === c ? null : c); setPicked(null); }}
        label={`${plural(n, 'shot')}, seen from ${view === 'behind' ? 'behind the tee' : view === 'above' ? 'above' : 'the side'}`} />
      <div className="pad live-bar">
        <div className="seg" role="group" aria-label="View">{ANGLES.map(([v, name]) => <button type="button" key={v} aria-pressed={view === v} onClick={() => setView(v)}>{name}</button>)}</div>
      </div>
      <figcaption className="pad sub" aria-live="polite">
        {picked ? <>{capital(clubName(picked.club))}. {story(picked)}</>
          : club && only === null ? <>Only your {clubName(club)}. <button type="button" className="inline" onClick={() => setClub(null)}>Show every club</button></>
            : lanes.length > 1 && only === null ? 'Tap a club’s name to see only that club, or any ball to replay it.' : 'Tap any ball to replay it.'}
      </figcaption>
    </figure>
  );
}

function Tiles(s: Extract<Show, { kind: 'tiles' }>) {
  const [open, setOpen] = useState<Key | null>(null);
  return <div className="pad"><OneClub bare shots={s.shots} profile={s.profile} air={s.air} open={open} setOpen={setOpen} /></div>;
}

/** The bag as a ladder: every club to scale, so a gap is something you see. */
function Distances({ onClub }: { onClub: (c: Club) => void }) {
  const { course, place, setPlace } = useStore();
  const rows = course.clubs.flatMap((c) => (Number.isFinite(c.profile.carry.median) ? [{ c: c.club, typical: c.yardage?.typical ?? Math.round(c.profile.carry.median), plays: c.yardage?.plays ?? null, n: c.shots.length }] : []));
  const top = Math.max(1, ...rows.map((r) => r.typical));
  return (
    <div className="pad">
      <ul className="ladder">
        {rows.map((r) => (
          <li key={r.c}><button type="button" onClick={() => onClub(r.c)}>
            <b className="nx-code">{r.c}</b>
            <span className="rung" aria-hidden="true"><i style={{ width: `${(r.typical / top) * 100}%` }} />{r.plays !== null && <b style={{ left: `${(r.plays / top) * 100}%` }} />}</span>
            <span className="yards">{r.typical}<small>{r.plays !== null ? `8 in 10 pass ${r.plays}` : `only ${plural(r.n, 'shot')}`}</small></span>
          </button></li>
        ))}
      </ul>
      {place && <div className="seg" role="group" aria-label="Distances for"><button type="button" aria-pressed={place === 'bay'} onClick={() => setPlace('bay')}>In the bay</button><button type="button" aria-pressed={place === 'sea'} onClick={() => setPlace('sea')}>At sea level</button></div>}
    </div>
  );
}

function Tour({ onClub }: { onClub: (c: Club) => void }) {
  const { course } = useStore();
  const rows = course.clubs.flatMap((c) => { const s = standing(tourLines(c.profile, course.air)); return c.shots.length >= 5 && s.all >= 3 ? [{ c, s }] : []; });
  if (rows.length === 0) return <p className="pad muted">That needs five shots with a club.</p>;
  return (
    <ul className="pad nx-clubs">
      {rows.map(({ c, s }) => (
        <li key={c.club}><button type="button" className="tour-row" onClick={() => onClub(c.club)}>
          <b className="nx-code">{c.club}</b>
          <span className="pips" aria-hidden="true">{Array.from({ length: s.all }, (_, i) => <i key={i} className={i < s.there.length ? 'on' : ''} />)}</span>
          <span className="sub">{s.there.length} of {s.all}{s.worst ? `. Furthest off: ${s.worst.label.toLowerCase()}` : ''}{why(c.shots, c.club) ? `. Finishes ${sideways(c.profile.side.median)}` : ''}</span>
        </button></li>
      ))}
    </ul>
  );
}

function Costs() {
  const { problems, focus, setFocus, say } = useStore();
  const seen = new Set<string>();
  const rows = problems.flatMap((p) => { const h = headlineFor(p.finding, null); if (seen.has(h.topic)) return []; seen.add(h.topic); return [{ p, h }]; }).slice(0, 5);
  const top = Math.max(0.01, ...rows.map((r) => r.p.cost));
  return (
    <ul className="pad costs">
      {rows.map(({ p, h }) => {
        const on = !!focus && headlineFor(focus, null).topic === h.topic;
        return (
          <li key={findingKey(p.finding)}><button type="button" aria-pressed={on} onClick={() => { setFocus(p.finding); say({ text: `Practice is now about ${h.topic}.` }); }}>
            <span className="title">{capital(h.topic)}{on && <span className="pill hot">Working on</span>}</span>
            <strong>{p.cost < 0.1 ? 'under 0.1' : p.cost.toFixed(1)}</strong>
            <Bar value={p.cost / top} /><span className="sub">{h.say}</span>
          </button></li>
        );
      })}
      <li className="sub">Estimated shots a round, over your recent sessions.</li>
    </ul>
  );
}

function Caddie({ from }: { from: number | null }) {
  const d = useStore();
  const [at, setAt] = useState(() => { if (from) return from; try { const n = Number(localStorage.getItem('swinglab.flag')); return n >= 40 && n <= 300 ? n : 150; } catch { return 150; } });
  const set = (n: number) => { const v = Math.max(40, Math.min(300, n)); setAt(v); try { localStorage.setItem('swinglab.flag', String(v)); } catch { /* it lasts until a reload */ } };
  return (
    <div className="pad caddie">
      <output>{at}<small> yds</small></output>
      <input type="range" min="40" max="300" value={at} aria-label="Distance to the flag" onChange={(e) => set(Number(e.target.value))} />
      <p aria-live="polite">{spoken(d, at)}</p>
    </div>
  );
}

const LOGS = [['carry', 'Carry', 'yds', 0, 'Typical good strike.'], ['smash', 'Smash', '', 2, 'Ball speed for each mph of club speed. Higher is better.'], ['speed', 'Club speed', 'mph', 0, 'How fast the head was moving.'], ['bad', 'Bad strikes', '%', 0, 'Lower is better.'], ['strike', 'Strike spread', 'mm', 0, 'How far your strike moves around the face. Lower is better.'], ['side', 'Side spread', 'yds', 0, 'How far apart your shots finish. Lower is better.']] as const;
/** One number over time, and a choice of which. */
export function Log({ club }: { club: Club }) {
  const { sessions, bag } = useStore();
  const [key, setKey] = useState<(typeof LOGS)[number][0]>('strike');
  const rows = useMemo(() => clubLog(sessions, club, bag.air), [sessions, club, bag]);
  const has = LOGS.filter(([k]) => rows.filter((r) => Number.isFinite(r[k])).length > 1);
  const [k, label, unit, dp, what] = has.find(([x]) => x === key) ?? has[0] ?? LOGS[0];
  const pts = rows.filter((r) => Number.isFinite(r[k]));
  if (pts.length < 2) return <p className="pad muted">That needs two sessions with this club.</p>;
  const v = pts.map((r) => r[k]); const lo = Math.min(...v); const hi = Math.max(...v); const room = hi - lo || 1;
  const W = 350; const x = (i: number) => 26 + (i / (pts.length - 1)) * (W - 52); const y = (n: number) => 112 - ((n - lo) / room) * 72;
  return (
    <div className="pad">
      <div className="panel nx-dots">
        <h3>{capital(clubName(club))}, {label.toLowerCase()}</h3><p className="sub">{what}</p>
        <svg viewBox={`0 0 ${W} 150`} width="100%" role="img" aria-label={`${label} by session: ${pts.map((r) => `${shortDate(r.date)} ${r[k].toFixed(dp)}`).join(', ')}`}>
          <path key={k} className="log-line fly" pathLength={1} d={pts.map((r, i) => `${i ? 'L' : 'M'}${x(i)} ${y(r[k])}`).join('')} />
          {pts.map((r, i) => (
            <g key={r.id}>
              <circle className={i === pts.length - 1 ? 'd-good' : 'd-past'} cx={x(i)} cy={y(r[k])} r={i === pts.length - 1 ? 6.500 : 4.500} />
              <text className="log-v" x={x(i)} y={y(r[k]) - 13} textAnchor="middle">{r[k].toFixed(dp)}{i === pts.length - 1 && unit ? ` ${unit}` : ''}</text>
              <text className="yard" x={x(i)} y="143" textAnchor="middle">{pts.length <= 6 || i % 2 === 0 ? shortDate(r.date) : ''}</text>
            </g>
          ))}
        </svg>
        <div className="picks" role="group" aria-label="Number">{has.map(([n, name]) => <button type="button" key={n} aria-pressed={n === k} onClick={() => setKey(n)}>{name}</button>)}</div>
      </div>
    </div>
  );
}
