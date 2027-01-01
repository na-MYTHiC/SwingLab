import { useMemo, useState } from 'react';
import { handicapRangeText, type Achievement } from '@swinglab/core';
import { capital, clubName, headlineFor, sideways } from '../golf.js';
import { sessionGroups, type Direction, type Movement } from '../data.js';
import { coachText, gapSay, history, splitMiss, standing, tiring, tourLines } from '../coach.js';
import { dayDate, num, plural, shortDate } from '../format.js';
import { useNav } from '../nav.js';
import { useStore } from '../store.js';
import { Verdict } from './bits.js';
import { plottable, useWidth } from './Field.js';
import { Scene, longest } from './Scene.js';
import { Bar, LevelStrip, Medal, Ring } from './game-bits.js';

const SAY: Record<Direction, string> = {
  better: 'You are getting better.', slipping: 'You have slipped a little.',
  mixed: 'Some of it is better, some is worse.', holding: 'You are holding steady.', unknown: 'Too early to say if you are improving.',
};
const WHAT: Record<string, { name: string; unit: string; dp: number }> = {
  carryConsistency: { name: 'distance spread', unit: ' yds', dp: 0 },
  strikeConsistency: { name: 'strike spread', unit: ' mm', dp: 0 },
  faceToPath: { name: 'curve', unit: '°', dp: 1 },
};

export function ProgressTab() {
  const { progress, sessions, latest, focus, career, counting, badges } = useStore();
  const { direction, movements } = progress;
  const changed = movements.filter((m) => m.moved);
  const mine = movements.find((m) => m.trend.club === focus?.club && m.trend.metric === ABOUT(focus.id))
    ?? movements.find((m) => m.trend.metric === 'carryConsistency');
  const lines = [...new Set([...changed.slice(0, 2), ...(mine ? [mine] : []), ...(changed.length ? changed : movements)])].slice(0, 3);
  // The same session the badges are judged on, so the two cannot disagree.
  const handicap = latest?.report.handicap ?? null;

  return (
    <div className="view">
      <header className="top pad"><h1>Your game</h1></header>
      <div className="pad">
        <div className="two">
          <section className="panel">
            <LevelStrip career={career} />
            <dl className="stat-row" style={{ marginTop: 14 }}>
              <div><dt>XP</dt><dd>{career.xp.toLocaleString('en-US')}</dd></div>
              <div><dt>week run</dt><dd>{career.weeks}</dd></div>
              <div><dt>badges</dt><dd>{badges.filter((b) => b.earned).length}</dd></div>
            </dl>
            <p className="sub" style={{ marginTop: 12 }}>
              {counting ? 'Still counting your older sessions.'
                : 'XP comes from session scores, badges, targets, tests and beating your bests. Hitting more balls earns nothing.'}
            </p>
          </section>
          <section className="panel panel-gap">
            <h2>{verdict(direction, changed)}</h2>
            <p style={{ marginTop: 8 }}>{explain(direction, changed, sessions.length)}</p>
            {handicap && (
              <p className="muted" style={{ marginTop: 10 }}>
                Newest session: ball-striking of a {handicapRangeText(handicap.low, handicap.high)} handicap. Full swings only, so not your short game or putting.
              </p>
            )}
          </section>
        </div>

        <ToTour />
        <CoachReport />

        <section className="section">
          <h2>Badges</h2>
          <div className="panel"><Wall /></div>
        </section>

        {career.records.length > 0 && (
          <section className="section">
            <h2>Personal bests</h2>
            <ul className="rows panel" style={{ paddingBlock: 6 }}>
              {career.records.slice(0, 8).map((r) => (
                <li key={r.id} className="row"><span className="grow title">{r.label}</span><span className="end" style={{ fontSize: 23 }}>{r.value}</span></li>
              ))}
            </ul>
          </section>
        )}

        {lines.length > 0 && (
          <section className="section">
            <h2>Over time</h2>
            <div className="panel" style={{ paddingBlock: 4 }}>{lines.map((m) => <Line key={`${m.trend.club}${m.trend.metric}`} m={m} />)}</div>
          </section>
        )}
      </div>
    </div>
  );
}

/** Every club against tour quality at this player's own speed. */
function ToTour() {
  const { course: bag } = useStore();
  const rows = bag.clubs.flatMap((c) => {
    const s = c.profile.shotCount >= 5 ? standing(tourLines(c.profile, bag.air)) : null;
    return s && s.all >= 3 ? [{ club: c.club, s, bad: c.profile.mishitRate, n: c.shots.length }] : [];
  });
  if (rows.length === 0) return null;
  return (
    <section className="section">
      <h2>How close to tour</h2>
      <p style={{ marginBottom: 10 }}>PGA Tour quality, set for the speed you swing each club now. This is your typical good strike. A club&rsquo;s rank says how often you repeat it.</p>
      <ul className="rows panel report" style={{ paddingBlock: 6 }}>
        {rows.map(({ club, s, bad, n }) => (
          <li key={club}>
            <span className="quest-top"><span className="title">{capital(clubName(club))}</span><span className="pill">{s.there.length} of {s.all}</span></span>
            <Bar value={s.there.length / s.all} />
            <span className="sub">{s.worst ? gapSay(s.worst) : 'Struck well, everything is where it should be.'}{bad >= 0.15 ? ` But ${Math.round(bad * 100)}% are bad strikes.` : ''}{n < 15 ? ' Only a few shots so far.' : ''}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What a coach would tell you after looking at all of it, and a copy to send to one. */
function CoachReport() {
  const { problems, bag, course, sessions, say } = useStore();
  const tired = useMemo(() => tiring(sessions), [sessions]);
  const split = useMemo(() => splitMiss(bag), [bag]);
  const back = problems.filter((p) => p.of >= 2 && p.seen >= 2 && p.cost >= 0.3).slice(0, 2);
  const text = () => coachText(problems, course, sessions);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      say({ text: 'Copied. Paste it to your coach.' });
    } catch {
      say({ text: 'This browser would not copy it.' });
    }
  };
  return (
    <section className="section">
      <h2>What a coach would say</h2>
      <div className="panel">
        <ul className="report">
          {back.map((p) => (
            <li key={`${p.finding.id}${p.finding.club}`} style={{ paddingTop: 0 }}>
              <span className="title">{headlineFor(p.finding, null).say}</span>
              <span className="sub">{history(p)}</span>
            </li>
          ))}
          {split && (
            <li>
              <span className="title">Your {clubName(split.short)} finishes {sideways(split.shortSide)} and your {clubName(split.long)} {sideways(split.longSide)}.</span>
              <span className="sub">
                {split.shortSide < 0
                  ? 'Opposite misses mean the face is closing early on short clubs and late on long ones. Turn your chest through the ball and let the hands follow, instead of timing it with your hands.'
                  : 'Opposite misses cannot be fixed with one aim. Set your aim club by club until they agree.'}
              </span>
            </li>
          )}
          {tired && (
            <li>
              <span className="title">Your bad strikes come late.</span>
              <span className="sub">{Math.round(tired.early * 100)}% early on with a club, {Math.round(tired.late * 100)}% by the end. Take a break or change clubs sooner. Tired swings teach the wrong thing.</span>
            </li>
          )}
          {back.length === 0 && !split && !tired && (
            <li style={{ paddingTop: 0 }}><span className="sub">{sessions.length < 2 ? 'Add a second session and this will point out what keeps coming back.' : 'Nothing keeps coming back from session to session.'}</span></li>
          )}
        </ul>
        <button type="button" className="button" style={{ width: '100%', marginTop: 8 }} onClick={() => void copy()}>Copy full report</button>
        <p className="sub" style={{ marginTop: 8 }}>Every club, the tour numbers beside yours, and each session. Paste it to a coach or an AI chat. It has no name or location in it.</p>
      </div>
    </section>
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

function explain(d: Direction, changed: Movement[], n: number): string {
  if (d === 'unknown') {
    return n < 3 ? `${capital(plural(3 - n, 'more session'))} with the same club and this can tell you.`
      : 'It needs the same club, hit freely rather than at set targets, in three sessions.';
  }
  if (d === 'holding') return 'Nothing has moved by more than your normal shot-to-shot variation.';
  const name = (m: Movement) => `${clubName(m.trend.club)} ${WHAT[m.trend.metric]!.name}`;
  const join = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x[x.length - 1]}`);
  const up = changed.filter((m) => m.moved === 'better').map(name);
  const down = changed.filter((m) => m.moved === 'worse').map(name);
  return [up.length ? `Less ${join(up)}.` : '', down.length ? `More ${join(down)}.` : '',
    'Anything else moved by no more than your normal shot-to-shot variation.'].filter(Boolean).join(' ');
}

/** Every badge, won ones first, each saying what it takes when tapped. */
export function Wall() {
  const { badges, career } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [every, setEvery] = useState(false);
  const all = [...badges];
  const won = (a: Achievement) => a.earned;
  const metal = { gold: 0, silver: 1, bronze: 2 };
  all.sort((a, b) => Number(won(b)) - Number(won(a)) || (won(a) ? metal[a.tier] - metal[b.tier] : b.progress - a.progress));
  if (all.length === 0) return <p className="muted">Hit fifteen or more shots in a session to start earning them.</p>;
  // The ones won and the three closest; two dozen empty rings are not a goal.
  const near = Math.ceil((all.filter(won).length + 3) / 3) * 3;
  const shown = all.find((a) => a.id === open);
  const when = shown ? career.badges.get(shown.id) : null;
  return (
    <>
      {shown && (
        <div className="note" style={{ margin: '0 0 18px', color: 'var(--ink)' }} aria-live="polite">
          <span className="title">{shown.name}</span>
          {shown.requirement}. {won(shown) ? `Won${when ? ` on ${shortDate(new Date(`${when}T12:00`))}` : ''}.` : `You are ${Math.min(99, Math.round(shown.progress * 100))}% of the way.`}
        </div>
      )}
      <ul className="wall">
        {(every ? all : all.slice(0, near)).map((a) => (
          <li key={a.id}>
            <button type="button" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)}>
              <Medal tier={a.tier} earned={won(a)} progress={a.progress} />
              <span className={won(a) ? undefined : 'locked-name'}>{a.name}<span className="sr-only">{won(a) ? `, ${a.tier}, won` : ', not yet won'}</span></span>
            </button>
          </li>
        ))}
      </ul>
      {all.length > near && <button type="button" className="button quiet" style={{ marginTop: 14 }} onClick={() => setEvery(!every)}>{every ? 'Show fewer' : `Show all ${all.length}`}</button>}
    </>
  );
}

export function Line({ m }: { m: Movement }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const w = WHAT[m.trend.metric]!;
  const abs = m.trend.metric === 'faceToPath';
  const pts = m.trend.points.map((p) => ({ v: abs ? Math.abs(p.value) : p.value, d: p.date }));
  const max = Math.max(...pts.map((p) => p.v)) * 1.1 || 1;
  const H = 116; const base = 88;
  const x = (i: number) => 6 + (i / Math.max(1, pts.length - 1)) * (width - 12);
  const y = (v: number) => base - (v / max) * (base - 22);
  const show = (v: number) => `${num(v, w.dp)}${w.unit}`;
  const last = pts[pts.length - 1]!;
  const lift = (v: number) => (y(v) - 12 < 14 ? y(v) + 26 : y(v) - 12);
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
          <text x={0} y={lift(pts[0]!.v)}>{show(pts[0]!.v)}</text>
          <text x={width} y={lift(last.v)} textAnchor="end">{show(last.v)}</text>
          <text x={0} y={H - 2}>{shortDate(pts[0]!.d)}</text>
          <text x={width} y={H - 2} textAnchor="end">{shortDate(last.d)}</text>
        </svg>
      )}
    </div>
  );
}

/** What a session was worth, the moment it is added. */
export function Results({ id }: { id: string }) {
  const { career, readOf, last } = useStore();
  const { close } = useNav();
  const r = readOf(id);
  const gain = career.gains.get(id);
  if (!r) return null;
  const score = r.report.score?.total ?? null;
  const hits = last?.results.filter((x) => x.met).length ?? 0;
  const groups = sessionGroups(r);
  const most = [...groups].sort((a, b) => b.shots.length - a.shots.length)[0];
  return (
    <div className="results pad">
      {r.session.shots.some(plottable) && (
        <div className="hero backdrop">
          <Scene
            height={380} target={Math.round(most?.plays ?? longest(r.session.shots))} label="This session's shots in flight, seen from behind the tee"
            groups={groups.length ? groups.map((g) => ({ shots: g.shots, hot: g === most })) : [{ shots: r.session.shots, hot: true }]}
          />
        </div>
      )}
      <div>
        <p className="muted">{dayDate(r.session.startedAt)}</p>
        <h1>{score === null ? 'Session added' : score >= 85 ? 'Outstanding session' : score >= 70 ? 'Strong session' : score >= 50 ? 'Solid work' : 'One to build on'}</h1>
      </div>
      <Ring value={(score ?? 100) / 100} size={184} width={14}>
        {score ?? r.report.shotCount}<small>{score === null ? 'shots' : 'out of 100'}</small>
      </Ring>
      {gain && gain.badges.length > 0 && (
        <ul className="won">
          {gain.badges.slice(0, 6).map((b) => <li key={b.id}><Medal tier={b.tier} earned size={64} />{b.name}</li>)}
          {gain.badges.length > 6 && <li style={{ alignContent: 'center' }}>and {gain.badges.length - 6} more</li>}
        </ul>
      )}
      <div className="panel">
        <LevelStrip career={career} />
        {gain && (
          <ul className="rows" style={{ marginTop: 6 }}>
            {gain.parts.map((p) => (
              <li key={p.label} className="row" style={{ minHeight: 44, paddingBlock: 6 }}><span className="grow">{p.label}</span><span className="pill">+{p.xp} XP</span></li>
            ))}
            {gain.records.slice(0, 3).map((x) => (
              <li key={x.id} className="row" style={{ minHeight: 44, paddingBlock: 6 }}><span className="grow">{x.label}</span><strong>{x.value}</strong></li>
            ))}
          </ul>
        )}
        {last && <p className="sub" style={{ marginTop: 8 }}>{hits} of {last.results.length} targets from last time hit.</p>}
      </div>
      <button type="button" className="button main" onClick={close}>See what to work on</button>
    </div>
  );
}
