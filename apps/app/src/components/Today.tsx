import type { Finding } from '@swinglab/core';
import { buttonFor, capital, headlineFor } from '../golf.js';
import { groupOf, sessionGroups } from '../data.js';
import { dayDate, plural } from '../format.js';
import { useNav } from '../nav.js';
import { activeRun } from '../runState.js';
import { useStore } from '../store.js';
import { AddFiles, Chevron } from './bits.js';
import { Face, Pattern, Range, StrikeThumb, Thumb, type Group } from './Field.js';

const ABOUT_STRIKE = /^(strike-|low-smash|below-tour)/;
/** Problems you can see in where the ball lands. */
const ABOUT_LANDING = /^(carry-|dispersion|high-mishit|target-|weak-)/;

/**
 * One problem, one picture of it, one thing to press.
 *
 * Three tabs used to share this job and each opened with a different "first".
 */
export function Today() {
  const { latest, focus, options, setFocus, bag, last } = useStore();
  const { open } = useNav();
  if (!latest) return null;
  const { session, report } = latest;
  const groups = sessionGroups(latest);
  const yardage = (f: Finding) => bag.clubs.find((c) => c.club === f.club)?.yardage ?? null;
  const headline = focus ? headlineFor(focus, yardage(focus)) : null;

  // Two others at most, and never the same job under another name.
  const topics = new Set(headline ? [headline.topic] : []);
  const others: { f: Finding; topic: string; say: string }[] = [];
  for (const f of options) {
    if (f === focus || others.length === 2) continue;
    const h = headlineFor(f, yardage(f));
    if (topics.has(h.topic)) continue;
    topics.add(h.topic);
    others.push({ f, topic: h.topic, say: h.say });
  }

  const mine = groups.find((g) => g.club === focus?.club);
  const height = Math.round(Math.min(380, Math.max(190, window.innerHeight * (window.innerHeight < 720 ? 0.32 : 0.42))));
  const under = activeRun();
  const hits = last?.results.filter((r) => r.met).length ?? 0;

  return (
    <div className="view">
      <header className="top pad">
        <p>{dayDate(session.startedAt)}, {plural(report.shotCount, 'shot')}</p>
        <AddFiles className="link">Add session</AddFiles>
      </header>
      <div className="split">
        <div className="side">
          <Picture focus={focus} mine={mine} groups={groups} height={height} />
        </div>
        <div className="pad">
          {headline ? (
            <section className="lead">
              <h1 className={headline.say.length > 60 ? 'long' : undefined}>{headline.say}</h1>
              {focus?.confidence === 'low' && <p className="muted">An early sign. More shots would settle it.</p>}
              {headline.meanwhile && <p>{headline.meanwhile}</p>}
              <button type="button" className="button main" onClick={() => open({ name: 'plan' })}>
                {under?.topic === headline.topic ? `Carry on with ${under.topic}` : buttonFor(headline)}
              </button>
              {under && under.topic !== headline.topic && (
                <button type="button" className="button" style={{ marginTop: 0 }} onClick={() => open({ name: 'run', resume: true })}>
                  Carry on with {under.topic}
                </button>
              )}
            </section>
          ) : (
            <section className="lead">
              <h1>{report.profiles.length === 0 ? 'No clubs could be read from this session.' : 'Nothing stands out as a problem.'}</h1>
              <p>
                {report.profiles.length === 0
                  ? 'TrackMan did not record which club you were hitting. Pick the club on the bay screen next time.'
                  : 'Either it went well or there were too few shots with one club to tell. Hit ten or more with each club next time.'}
              </p>
              <button type="button" className="button main" onClick={() => open({ name: 'plan' })}>Record a set to compare</button>
            </section>
          )}

          {last && (
            <section className="section">
              <button type="button" className="row" onClick={() => open({ name: 'last-time' })}>
                <span className="grow">
                  <span className="title">
                    {hits === last.results.length ? 'You hit every target from last time' : `You hit ${hits} of ${last.results.length} targets from last time`}
                  </span>
                  <span className="sub">Set on {dayDate(last.since)}</span>
                </span>
                <Chevron />
              </button>
            </section>
          )}

          {others.length > 0 && (
            <section className="section">
              <h2>Or work on something else</h2>
              <ul className="rows">
                {others.map(({ f, topic, say }) => {
                  const g = groups.find((x) => x.club === f.club);
                  return (
                    <li key={`${f.id}${f.club}`}>
                      <button type="button" className="row" onClick={() => setFocus(f)}>
                        {g && ABOUT_STRIKE.test(f.id) ? <StrikeThumb shots={g.shots} /> : <Thumb groups={g ? [g] : groups} />}
                        <span className="grow">
                          <span className="title">{capital(topic)}</span>
                          <span className="sub">{say}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Picture({ focus, mine, groups, height }: { focus: Finding | null; mine: Group | undefined; groups: Group[]; height: number }) {
  const { open } = useNav();
  const { latest } = useStore();
  if (focus?.club && mine && ABOUT_STRIKE.test(focus.id)) {
    const seen = mine.shots.filter((s) => s.impactOffset !== null).length;
    if (seen >= 3) return <Face shots={mine.shots} club={mine.club} />;
  }
  if (focus && !focus.club && !focus.id.startsWith('gap-')) {
    // About targets rather than a club: every target shot, around one flag.
    const shots = latest!.session.shots.filter((s) => s.targetDistance !== null);
    if (shots.length > 0) {
      return <Pattern height={height} group={{ ...groupOf(shots[0]!.club, shots, undefined, null), around: true, focus: true }} />;
    }
  }
  if (mine) {
    const landing = !!focus && ABOUT_LANDING.test(focus.id);
    return <Pattern height={height} group={{ ...mine, focus: true, outline: landing ? mine.outline : null }} />;
  }
  if (groups.length === 0) {
    // No club recorded. The shots still landed somewhere.
    return <Pattern height={height} group={{ club: 'unknown', shots: latest!.session.shots, outline: null, plays: null }} />;
  }
  return (
    <Range
      groups={groups} height={height}
      onClub={(club) => open({ name: 'club', club, sessionId: latest!.session.id })}
    />
  );
}

export function LastTime() {
  const { last } = useStore();
  if (!last) return null;
  return (
    <div className="pad narrow">
      <p className="muted">Set on {dayDate(last.since)}, checked against your newest session.</p>
      <TargetRows results={last.results} />
    </div>
  );
}

import type { TargetResult } from '@swinglab/core';
import { plain } from '../golf.js';
import { Verdict } from './bits.js';

export function TargetRows({ results }: { results: TargetResult[] }) {
  return (
    <ul className="rows">
      {results.map((r) => (
        <li key={r.target.id} className="row">
          <span className="grow">
            <span className="title">{plain(r.target.label)}</span>
            <span className="sub">{plain(r.verdict)}</span>
          </span>
          <Verdict kind={r.met ? 'good' : r.improved ? 'caution' : 'bad'}>{r.met ? 'Hit' : r.improved ? 'Closer' : 'Missed'}</Verdict>
        </li>
      ))}
    </ul>
  );
}
