import { useMemo, useState } from 'react';
import {
  compareClubs, compareSessions, describe, previousSessionFor, type Finding, type ShotSession,
} from '@swinglab/core';
import { capital, clubName, headlineFor, plain } from '../golf.js';
import { causes, lastTime, sessionGroups, type Read } from '../data.js';
import { dayDate, plural, sessionKindLabel } from '../format.js';
import { isDesktop } from '../desktop.js';
import { useNav } from '../nav.js';
import { shareCard } from '../shareCard.js';
import { useStore } from '../store.js';
import { buildStamp } from '../version.js';
import { AddFiles, Chevron, Verdict } from './bits.js';
import { Ring } from './game-bits.js';
import { Flying, longest } from './Scene.js';
import { Range, Thumb, plottable, type Group } from './Field.js';
import { TargetRows } from './Today.js';

/** Raw shots are enough for a row's picture; no need to analyse a year of them. */
function rowGroups(s: ShotSession): Group[] {
  return [{
    club: '7i', plays: null, outline: null,
    shots: s.shots.map((x) => (x.flags.length ? { ...x, flags: [] } : x)),
  }];
}

const clubsHit = (s: ShotSession): string => {
  const all = [...new Set(s.shots.map((x) => x.club))].filter((c) => c && c !== 'unknown').sort(compareClubs);
  return all.length === 0 ? 'No club recorded' : all.length > 5 ? `${all.slice(0, 4).join(', ')} and ${all.length - 4} more` : all.join(', ');
};

export function Sessions() {
  const { sessions, error, career, facts } = useStore();
  const { open } = useNav();
  return (
    <div className="view narrow">
      <header className="top pad">
        <h1 style={{ flex: 1 }}>Sessions</h1>
        <AddFiles className="link">Add session</AddFiles>
        <button type="button" className="icon-button" aria-label="Settings" onClick={() => open({ name: 'settings' })}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.6" /><circle cx="8" cy="17" r="2.6" /></svg>
        </button>
      </header>
      <div className="pad">
        {error && <p className="note error" role="alert">{error}</p>}
        <ul className="rows panel" style={{ paddingBlock: 4 }}>
          {sessions.map((s) => (
            <li key={s.id}>
              <button type="button" className="row" onClick={() => open({ name: 'session', id: s.id })}>
                <Thumb groups={rowGroups(s)} size={76} />
                <span className="grow">
                  <span className="title">{dayDate(s.startedAt)}</span>
                  <span className="sub">{sessionKindLabel(s.kind)}, {plural(s.shots.length, 'shot')}</span>
                  <span className="sub">{clubsHit(s)}{career.gains.get(s.id)?.badges.length ? `. ${plural(career.gains.get(s.id)!.badges.length, 'new badge')}` : ''}</span>
                </span>
                {facts[s.id]?.score != null
                  ? <Ring value={facts[s.id]!.score! / 100} size={48} width={5}><span style={{ fontSize: 20 }}>{facts[s.id]!.score}</span></Ring>
                  : <Chevron />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function SessionPage({ id }: { id: string }) {
  const { readOf, sessions, warnings, deleteSession, bag } = useStore();
  const { open, close } = useNav();
  const [sharing, setSharing] = useState(false);
  const r = readOf(id);
  const past = useMemo(() => (r ? lastTime(sessions.find((s) => s.id === id)!, sessions) : null), [r, sessions, id]);
  const against = useMemo(() => {
    const club = r && [...r.report.profiles].sort((a, b) => b.shotCount - a.shotCount)[0]?.club;
    // Balls hit to set distances spread out on purpose. Compared with a free
    // session they look like a collapse, and the next free one like a cure.
    const free = (s: ShotSession) => ({ ...s, shots: s.shots.filter((x) => x.targetDistance === null) });
    const now = r ? free(r.session) : null;
    const before = now && club ? previousSessionFor(sessions.map(free), now, club) : null;
    const c = before && now && club ? compareSessions(before, now, club) : null;
    return c && c.meaningful.some((d) => d.improved !== null) ? c : null;
  }, [r, sessions]);
  if (!r) return null;
  const { report, session } = r;
  const groups = sessionGroups(r);
  const most = [...groups].sort((a, b) => b.shots.length - a.shots.length)[0];
  const found = causes(report);
  const air = report.conditions.raw ? describe(report.conditions) : null;
  const notes = [
    ...(warnings[id] ?? []),
    ...report.dataNotes,
    ...(report.discardedCount > 0 ? [`${plural(report.discardedCount, 'shot')} left out as topped or misread.`] : []),
  ].map(plain);

  const share = async () => {
    setSharing(true);
    try { await shareCard(report, session.startedAt, session.shots); } finally { setSharing(false); }
  };

  return (
    <div className="split">
      <div className="side">
        {session.shots.some(plottable) && (
          <Flying
            close height={240} target={Math.round(most?.plays ?? longest(session.shots))} label="This session's shots in flight, seen from behind the tee"
            groups={groups.length ? groups.map((g) => ({ shots: g.shots, hot: g === most })) : [{ shots: session.shots, hot: true }]}
          />
        )}
        {groups.length > 0 && <Range groups={groups} onClub={(club) => open({ name: 'club', club, sessionId: id })} />}
      </div>
      <div className="pad">
        <p style={{ marginTop: 14 }} className="muted">{sessionKindLabel(session.kind)}, {plural(report.shotCount, 'shot')}</p>
        {report.score && <Score report={r} />}

        {past && (
          <section className="section">
            <h2>Targets from {dayDate(past.since)}</h2>
            <TargetRows results={past.results} />
          </section>
        )}

        {against && (
          <section className="section">
            <h2>Your {clubName(against.club)} against {dayDate(against.previousDate)}</h2>
            <ul className="rows">
              {against.meaningful.filter((d) => d.improved !== null).slice(0, 4).map((d) => {
                const dp = d.unit === '' ? 2 : d.unit === 'yds' || d.unit === 'rpm' ? 0 : 1;
                return (
                  <li key={d.metric} className="row">
                    <span className="grow">
                      <span className="title">{d.label}</span>
                      <span className="sub">{d.previous.toFixed(dp)} to {d.current.toFixed(dp)}{d.unit === '°' ? '°' : d.unit && ` ${d.unit}`}</span>
                    </span>
                    <Verdict kind={d.improved ? 'good' : 'bad'}>{d.improved ? 'Better' : 'Worse'}</Verdict>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {found.length > 0 && (
          <section className="section">
            <h2>What stood out</h2>
            <Findings list={found.slice(0, 4)} bag={bag} />
            {found.length > 4 && (
              <details>
                <summary>{plural(found.length - 4, 'smaller thing')}</summary>
                <Findings list={found.slice(4)} bag={bag} />
              </details>
            )}
          </section>
        )}

        <section className="section">
          <h2>Clubs you hit</h2>
          <ul className="rows">
            {groups.map((g) => (
              <li key={g.club}>
                <button type="button" className="row" onClick={() => open({ name: 'club', club: g.club, sessionId: id })}>
                  <Thumb groups={[g]} />
                  <span className="grow">
                    <span className="title">{capital(clubName(g.club))}</span>
                    <span className="sub">{plural(g.shots.length, 'shot')}</span>
                  </span>
                  {g.plays !== null && !g.around && <span className="end">{Math.round(g.plays)}</span>}
                  <Chevron />
                </button>
              </li>
            ))}
          </ul>
        </section>

        {(report.progression.verdict === 'faded' || report.progression.verdict === 'warmed-up') && (
          <section className="section prose">
            <h2>{report.progression.headline}</h2>
            <p>{plain(report.progression.detail)}</p>
          </section>
        )}
        {(air || notes.length > 0) && (
          <section className="section">
            <details>
              <summary>Notes on this data</summary>
              <ul className="prose">
                {air && <li>{air}</li>}
                {notes.map((n) => <li key={n}>{n}</li>)}
              </ul>
            </details>
          </section>
        )}
        <section className="section stack">
          <button type="button" className="button" disabled={sharing} onClick={() => void share()}>{sharing ? 'Making the picture' : 'Share as a picture'}</button>
          <button type="button" className="button bad" onClick={() => { close(); deleteSession(id); }}>Delete session</button>
        </section>
      </div>
    </div>
  );
}

function Score({ report: { report } }: { report: Read }) {
  const score = report.score!;
  return (
    <section className="section" style={{ marginTop: 10 }}>
      <details>
        <summary><span><span style={{ font: '700 38px/1 var(--sign)' }}>{score.total}</span> out of 100 for this session</span></summary>
        <ul className="stack">
          {score.components.map((c) => (
            <li key={c.id}>
              <p style={{ display: 'flex', justifyContent: 'space-between' }}><strong>{c.label}</strong><span>{c.score}</span></p>
              <div className="bar" aria-hidden="true"><i style={{ width: `${c.score}%` }} /></div>
              <p className="muted" style={{ marginTop: 6 }}>{plain(c.detail)}</p>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function Findings({ list, bag }: { list: Finding[]; bag: ReturnType<typeof useStore>['bag'] }) {
  return (
    <ul className="rows">
      {list.map((f) => {
        const h = headlineFor(f, bag.clubs.find((c) => c.club === f.club)?.yardage ?? null);
        return (
          <li key={`${f.id}${f.club}`}>
            <details>
              <summary style={{ paddingBlock: 12 }}>{h.say}</summary>
              <p className="muted" style={{ paddingBottom: 16 }}>
                {f.confidence === 'low' ? 'An early sign from few shots. ' : ''}{plain(f.detail)}
              </p>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

/** Both layouts share this page, so it offers whichever one you are not in. */
const OLD = /\/classic\/(index\.html)?$/.test(window.location.pathname);

export function Settings() {
  const { theme, setTheme, backup, sessions, hasSample, hasOwn, loadSample, clearSample, watching, watch, error } = useStore();
  return (
    <div className="pad narrow">
      {error && <p className="note error" role="alert">{error}</p>}
      <section className="stack">
        <h2>Colors</h2>
        <div className="seg" role="group" aria-label="Colors">
          <button type="button" aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>Light</button>
          <button type="button" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>Dark</button>
        </div>
      </section>
      <section className="section stack">
        <h2>Your sessions</h2>
        <p>
          They are stored in this browser and nowhere else, so clearing its data erases them. Save a backup now and
          then. To restore one, add it like a session.
        </p>
        <button type="button" className="button" onClick={backup} disabled={sessions.length === 0}>Save a backup</button>
        <AddFiles className="button" folder>Add a whole folder</AddFiles>
        {isDesktop() && (
          <button type="button" className="button" onClick={watch} disabled={watching}>
            {watching ? 'Watching your export folder' : 'Watch my export folder'}
          </button>
        )}
      </section>
      {(hasSample || !hasOwn) && <section className="section stack">
        <h2>Sample sessions</h2>
        <p>Six made-up sessions, for looking around. They go away when you add your own.</p>
        {hasSample
          ? <button type="button" className="button" onClick={clearSample}>Remove the samples</button>
          : <button type="button" className="button" onClick={loadSample}>Load the samples</button>}
      </section>}
      <section className="section stack">
        <h2>Layout</h2>
        <p>{OLD ? 'This is the old layout. Your sessions are the same in both.' : 'The layout from before version 3 is still here, with the same sessions.'}</p>
        <a className="button" href={OLD ? '../' : './classic/'}>{OLD ? 'Use the new layout' : 'Use the old layout'}</a>
      </section>
      <p className="muted section">{buildStamp()}</p>
    </div>
  );
}
