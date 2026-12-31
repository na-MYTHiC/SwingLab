import type { Finding, TargetResult } from '@swinglab/core';
import { buttonFor, capital, headlineFor, idealFor, idealsFor, plain } from '../golf.js';
import { groupOf, sessionGroups } from '../data.js';
import { history } from '../coach.js';
import { dayDate, plural } from '../format.js';
import { useNav } from '../nav.js';
import { activeRun } from '../runState.js';
import { useStore } from '../store.js';
import { AddFiles, Chevron, Verdict } from './bits.js';
import { Face, Pattern } from './Field.js';
import { Bar, Gauge, LevelStrip, QuestList } from './game-bits.js';
import { Flying, longest } from './Scene.js';

const ABOUT_STRIKE = /^strike-/;

/** Strokes in words that do not pretend to more than they know. */
export const costs = (strokes: number): string =>
  (strokes < 0.15 ? 'Costs you very little' : strokes < 0.75 ? 'Costs about half a shot a round'
    : strokes < 1.25 ? 'Costs about a shot a round' : `Costs about ${Math.round(strokes * 2) / 2} shots a round`);

export function Today() {
  const { latest, focus, options, about, setFocus, bag, last, career, quests, test, error } = useStore();
  const { open, go } = useNav();
  if (!latest) return null;
  const problem = focus ? about(focus) : null;
  // A club last hit two sessions ago is drawn from that session, not from today's.
  const from = problem?.read ?? latest;
  const { session, report } = from;
  const groups = sessionGroups(from);
  const yardage = (f: Finding) => bag.clubs.find((c) => c.club === f.club)?.yardage ?? null;
  const strokes = (f: Finding) => about(f)?.cost ?? 0;
  const headline = focus ? headlineFor(focus, yardage(focus)) : null;
  const profile = report.profiles.find((p) => p.club === focus?.club);
  const ideal = focus && profile ? idealFor(focus, idealsFor(profile, report.conditions)) : null;

  // Everything else, dearest first, and never the same job under another name.
  const topics = new Set(headline ? [headline.topic] : []);
  const others: { f: Finding; topic: string; say: string; cost: number }[] = [];
  for (const f of options) {
    if (f === focus || others.length === 4) continue;
    const h = headlineFor(f, yardage(f));
    if (topics.has(h.topic)) continue;
    topics.add(h.topic);
    others.push({ f, topic: h.topic, say: h.say, cost: strokes(f) });
  }
  others.sort((a, b) => b.cost - a.cost);
  const top = Math.max(0.01, focus ? strokes(focus) : 0, ...others.map((o) => o.cost));
  const biggest = !!focus && options.every((f) => strokes(f) <= strokes(focus));

  const mine = groups.find((g) => g.club === focus?.club);
  const height = Math.round(Math.min(430, Math.max(300, window.innerHeight * 0.5)));
  const under = activeRun();
  const hits = last?.results.filter((r) => r.met).length ?? 0;
  const face = focus && mine && ABOUT_STRIKE.test(focus.id) && mine.shots.filter((s) => s.impactOffset !== null).length >= 3;
  const main = mine ?? [...groups].sort((a, b) => b.shots.length - a.shots.length)[0];

  return (
    <div className="view">
      <div className="hero">
        <div className="hero-top pad"><LevelStrip career={career} onClick={() => go('progress')} /></div>
        <Flying
          level={0} height={height} target={Math.round(main?.plays ?? longest(session.shots))}
          groups={groups.length ? groups.map((g) => ({ shots: g.shots, hot: g === main })) : [{ shots: session.shots, hot: true }]}
          label={mine ? `Your ${plural(mine.shots.length, 'shot')} in flight, seen from behind the tee` : 'Your shots in flight, seen from behind the tee'}
        />
      </div>

      <div className="pad hero-words lead">
        <div>
          {focus && <span className="cost">{biggest ? 'Biggest leak. ' : ''}{costs(strokes(focus))}</span>}
          <h1 className={headline && headline.say.length > 60 ? 'long' : undefined}>
            {headline?.say ?? (report.profiles.length === 0 ? 'No clubs could be read from this session.' : 'Nothing stands out as a problem.')}
          </h1>
        </div>
        {problem && history(problem) && (
          <p className="muted">{history(problem)}{from !== latest ? ` You last hit it on ${dayDate(session.startedAt)}.` : ''}</p>
        )}
        {focus?.confidence === 'low' && <p className="muted">An early sign. More shots would settle it.</p>}
        <p>
          {headline ? headline.meanwhile
            : report.profiles.length === 0
              ? 'TrackMan did not record which club you were hitting. Pick the club on the bay screen next time.'
              : 'Either it went well or there were too few shots with one club to tell. Hit ten or more with each club next time.'}
        </p>
        <button type="button" className="button main" onClick={() => open({ name: 'plan' })}>
          {headline ? (under?.topic === headline.topic ? `Carry on with ${under.topic}` : buttonFor(headline)) : 'Record a set to compare'}
        </button>
        {under && under.topic !== headline?.topic && (
          <button type="button" className="button" onClick={() => open({ name: 'run', resume: true })}>Carry on with {under.topic}</button>
        )}
        {error && <p className="note error" role="alert">{error}</p>}
      </div>

      <div className="pad">
        <div className="two section">
          {(ideal || test || face) && (
            <section className="panel">
              <h2>What good looks like</h2>
              {face && <div style={{ marginTop: 12 }}><Face shots={mine!.shots} club={mine!.club} /></div>}
              {ideal && <Gauge {...ideal} />}
              {test && test.today !== null && (
                <p style={{ marginTop: 6 }}>
                  In the {test.name}, your last session with it scores <strong>{test.today} out of 10</strong>. {test.counts}.
                </p>
              )}
            </section>
          )}
          <section className="panel panel-gap">
            <h2 style={{ marginBottom: 14 }}>Goals</h2>
            <QuestList quests={quests} />
          </section>
        </div>

        {others.length > 0 && (
          <section className="section">
            <h2>What else is costing you</h2>
            <ul className="rows panel" style={{ paddingBlock: 6 }}>
              {others.map(({ f, topic, say, cost }) => (
                <li key={`${f.id}${f.club}`}>
                  <button type="button" className="leak" onClick={() => setFocus(f)}>
                    <span className="title">{capital(topic)}</span>
                    <span className="amount">{cost < 0.1 ? 'under 0.1' : cost.toFixed(1)}<span className="sr-only"> shots a round</span></span>
                    <Bar value={cost / top} />
                    <span className="sub">{say}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="sub" style={{ marginTop: 10 }}>Shots a round, estimated from your own pattern over your recent sessions. Tap one to work on it instead.</p>
          </section>
        )}

        {last && (
          <section className="section panel" style={{ paddingBlock: 6 }}>
            <button type="button" className="row" onClick={() => open({ name: 'last-time' })}>
              <span className="grow">
                <span className="title">{hits === last.results.length ? 'You hit every target from last time' : `You hit ${hits} of ${last.results.length} targets from last time`}</span>
                <span className="sub">Set on {dayDate(last.since)}</span>
              </span>
              <Chevron />
            </button>
          </section>
        )}
        <section className="section" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <p className="muted">{dayDate(latest.session.startedAt)}, {plural(latest.report.shotCount, 'shot')}</p>
          <AddFiles className="button">Add session</AddFiles>
        </section>
      </div>
    </div>
  );
}


/** Shots at set distances, drawn around one flag. */
export function AroundTargets() {
  const { latest } = useStore();
  const shots = latest?.session.shots.filter((s) => s.targetDistance !== null) ?? [];
  if (shots.length === 0) return null;
  return <div className="round"><Pattern height={320} group={{ ...groupOf(shots[0]!.club, shots, undefined, null), around: true, focus: true }} /></div>;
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
