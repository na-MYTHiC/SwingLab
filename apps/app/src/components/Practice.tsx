import { useEffect, useMemo, useRef, useState } from 'react';
import type { PracticeDuration, PracticeSession, Prescription } from '@swinglab/core';
import { blockTitle, headlineFor, capital, plain } from '../golf.js';
import { runKey } from '../data.js';
import {
  activeRun, back, elapsed, endRun, formatClock, fresh, loadRun, next, pause, pickUp, resume, saveRun,
  startRun, toggle, totalSpent,
  type RunState,
} from '../runState.js';
import { minutes, plural } from '../format.js';
import { useNav } from '../nav.js';
import { useStore } from '../store.js';
import { stamp } from '../game.js';

/** The length last looked at, so Start and the runner agree on one plan. */
const LENGTH = 'swinglab.length';
const savedLength = (): PracticeDuration => {
  try { return localStorage.getItem(LENGTH) === '120' ? 120 : 60; } catch { return 60; }
};
let length: PracticeDuration = savedLength();

/** The block the hour is for: neither the warm-up nor the recorded set. */
const isFocus = (b: Prescription) => !['rx-warmup', 'rx-shot-analysis', 'rx-transfer'].includes(b.id);

export function PlanPage() {
  const { plan, focus, commit, latest } = useStore();
  const { open } = useNav();
  const [duration, setDuration] = useState<PracticeDuration>(length);
  const practice = useMemo(() => plan(duration), [plan, duration]);
  if (!practice || !latest) return null;

  const choose = (d: PracticeDuration) => {
    length = d;
    setDuration(d);
    try { localStorage.setItem(LENGTH, String(d)); } catch { /* asks again next time */ }
  };
  const key = runKey(latest.session.id, duration, focus);
  const under = activeRun();
  const start = () => {
    // The next session is judged on what was started, not on what was looked at.
    commit(duration);
    startRun({ key, practice, topic: focus ? headlineFor(focus, null).topic : 'a measured set' });
    open({ name: 'run', resume: false });
  };
  let at = 0;

  return (
    <div className="pad narrow">
      <div className="stack">
        {focus ? (
          <div className="seg" role="group" aria-label="How long is your bay booked for?">
            {([60, 120] as const).map((d) => (
              <button key={d} type="button" aria-pressed={d === duration} onClick={() => choose(d)}>
                {d === 60 ? '1 hour' : '2 hours'}
              </button>
            ))}
          </div>
        ) : <p>About {minutes(practice.totalMinutes)}, to give the next session something to compare with.</p>}
        {under && <p>You are part way through {under.topic}.</p>}
        {under && (
          <button type="button" className="button main" onClick={() => open({ name: 'run', resume: true })}>
            Carry on where you left off
          </button>
        )}
        <button type="button" className={under ? 'button' : 'button main'} onClick={start}>
          {under ? 'Start this one instead' : 'Start'}
        </button>
      </div>
      <ol className="timeline section">
        {practice.blocks.map((b) => {
          const start = at;
          at += b.minutes;
          return (
            <li key={b.id}>
              <span className="at">{Math.floor(start / 60)}:{String(start % 60).padStart(2, '0')}</span>
              <div>
                <h2>{blockTitle(b)}</h2>
                <p className="muted">{minutes(b.minutes)} in {b.mode.name}</p>
                <details>
                  <summary>What to do</summary>
                  <BlockDetail block={b} />
                  {isFocus(b) && <div style={{ marginTop: 14 }}><TestCard /></div>}
                </details>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function BlockDetail({ block }: { block: Prescription }) {
  return (
    <div className="prose">
      <ol className="steps">{block.setup.map((s) => <li key={s}>{plain(s)}</li>)}</ol>
      <Goal block={block} />
      <Drills block={block} />
    </div>
  );
}

/** What counts as done, and where you were when the plan was made. */
function Goal({ block }: { block: Prescription }) {
  if (block.targets.length === 0) return <p><strong>Aim for:</strong> {plain(block.success)}</p>;
  return (
    <div>
      <p><strong>Your next session will check:</strong></p>
      <ul className="rows">
        {[...new Map(block.targets.map((t) => [t.id, t])).values()].map((t) => (
          <li key={t.id} style={{ padding: '10px 0' }}>
            {plain(t.label)}
            {t.baseline !== null && <span className="muted">. You are at {t.baseline}{t.unit} now.</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Ten balls and a score, which is what turns an hour into something to beat. */
export function TestCard({ enter = false }: { enter?: boolean }) {
  const { test, career, record } = useStore();
  const [score, setScore] = useState<number | null>(null);
  if (!test) return null;
  const best = career.tests.get(test.id);
  return (
    <div className="test">
      <h3>{test.name}</h3>
      <p><strong>Counts:</strong> {test.counts}.</p>
      <p>{test.rule}</p>
      <p className="muted">
        {test.today !== null ? `Your last session would have scored ${test.today}.` : ''}
        {best !== undefined ? ` Your best is ${best}.` : ''}
      </p>
      {enter && (
        <>
          <p id="how-many"><strong>{score === null ? 'How many counted?' : best !== undefined && score > best ? 'New best.' : 'Saved.'}</strong></p>
          <div className="tens" role="group" aria-labelledby="how-many">
            {Array.from({ length: 11 }, (_, n) => (
              <button
                key={n} type="button" aria-pressed={score === n}
                onClick={() => { if (score === n) return; setScore(n); record({ kind: 'test', at: stamp(), id: test.id, name: test.name, score: n }); }}
              >
                {n}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Drills({ block }: { block: Prescription }) {
  return (
    <>
      {block.drills.map((d) => (
        <div key={d.id} className="prose">
          <h3>{d.name}</h3>
          <p>{plain(d.how)}</p>
          <p><strong>Build it:</strong> {plain(d.build)}</p>
          <p><strong>Then mix it up:</strong> {plain(d.transfer)}</p>
          <p className="muted">{plain(d.why)}</p>
          {d.feelsWorse && <p className="caution">This usually looks worse while you do it. That is the drill working.</p>}
        </div>
      ))}
    </>
  );
}

/** The plan is read once, so nothing on this page can shift mid-practice. */
export function RunPage() {
  const { home } = useNav();
  const [run] = useState(activeRun);
  if (!run) {
    return (
      <div className="runner"><div className="pad runner-main">
        <h1>That practice has finished.</h1>
        <button type="button" className="button main" onClick={() => home('today')}>Back to Today</button>
      </div></div>
    );
  }
  return <Runner practice={run.practice} topic={run.topic} planKey={run.key} onExit={() => home('today')} />;
}

/**
 * The bay screen: one block, a clock you can read from the mat, one big button.
 *
 * Time comes from timestamps (see runState), so a locked phone, a reload or a
 * visit to another app costs nothing. The screen is held awake while it runs.
 */
function Runner({ practice, planKey, topic, onExit }: {
  practice: PracticeSession; planKey: string; topic: string; onExit: () => void;
}) {
  const { close } = useNav();
  const { record } = useStore();
  const [state, setState] = useState<RunState>(() => pickUp(loadRun(planKey) ?? fresh(planKey, Date.now()), Date.now()));
  const [now, setNow] = useState(() => Date.now());
  const buzzed = useRef<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const ended = useRef(false);

  const current = useRef(state);
  current.current = state;
  useEffect(() => { if (!ended.current) saveRun(state); }, [state]);
  // Leaving stops the clock. Locking the phone or reloading does not come
  // through here, so those still count.
  useEffect(() => () => {
    if (!ended.current && !current.current.done) saveRun(pause(current.current, Date.now()));
  }, []);

  const running = state.since !== null && !state.done;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (!running || !('wakeLock' in navigator)) return;
    let live = true;
    let lock: WakeLockSentinel | null = null;
    const hold = async () => {
      try {
        const got = await navigator.wakeLock.request('screen');
        if (live) lock = got; else void got.release();
      } catch { /* refused or unsupported; the clock still works */ }
    };
    void hold();
    const onVisible = () => { if (document.visibilityState === 'visible') void hold(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => {});
    };
  }, [running]);

  const blocks = practice.blocks;
  const block = blocks[Math.min(state.block, blocks.length - 1)];
  const allotted = (block?.minutes ?? 0) * 60_000;
  const spent = elapsed(state, now);
  const left = allotted - spent;
  const over = left < 0;

  useEffect(() => {
    if (over && running && buzzed.current !== state.block) {
      buzzed.current = state.block;
      try { navigator.vibrate?.(250); } catch { /* no motor */ }
    }
  }, [over, running, state.block]);

  const act = (f: (s: RunState, t: number) => RunState) => {
    const t = Date.now();
    setNow(t);
    setState((s) => f(s, t));
  };
  const move = (f: (s: RunState, t: number) => RunState) => {
    act(f);
    heading.current?.closest('.overlay')?.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  };
  // Done appears where Finish was; a second tap must not skip the page.
  const doneAt = useRef(0);
  const finish = () => {
    if (Date.now() - doneAt.current < 800) return;
    ended.current = true;
    if (totalSpent(current.current) >= 10 * 60_000) record({ kind: 'practice', at: stamp(), topic });
    endRun();
    onExit();
  };

  if (state.done || !block) {
    return (
      <div className="runner">
        <div className="pad runner-main">
          <h1 tabIndex={-1} ref={heading}>Practice done.</h1>
          <p>
            {totalSpent(state) >= 60_000 ? `You spent ${minutes(Math.round(totalSpent(state) / 60_000))} on ${topic}. ` : ''}
            To see whether it worked, export it: in TrackMan, open Table View, then File Options, then TrackMan CSV.
            Add the file here and Today will show which targets you hit.
          </p>
          <ul className="rows">
            {blocks.map((b, i) => ((state.spent[i] ?? 0) >= 60_000 ? (
              <li key={b.id} className="row">
                <span className="grow title">{blockTitle(b)}</span>
                <span>{minutes(Math.round(state.spent[i]! / 60_000))}</span>
              </li>
            ) : null))}
          </ul>
        </div>
        <div className="runner-nav pad"><span /><button type="button" className="button main" onClick={finish}>Done</button></div>
      </div>
    );
  }

  const ticked = state.ticked[state.block] ?? [];
  const last = state.block + 1 === blocks.length;
  // The step you are on is sized for the mat; the others wait their turn.
  const now_ = block.setup.findIndex((_, i) => !ticked.includes(i));
  return (
    <div className="runner">
      <div className="overlay-top">
        <button type="button" className="button" onClick={close}>Leave</button>
        <p className="muted" style={{ flex: 1, textAlign: 'center' }}>{state.block + 1} of {blocks.length}</p>
        <button type="button" className="button" onClick={() => act(running ? pause : resume)}>{running ? 'Pause' : 'Resume'}</button>
      </div>
      <div className="runner-clock">
        <div className="fill" style={{ width: `${allotted ? Math.min(100, (spent / allotted) * 100) : 0}%` }} aria-hidden="true" />
        <div className="pad">
          <span className={over ? 'runner-time over' : 'runner-time'} role="timer" aria-live="off">
            {over ? '+' : ''}{formatClock(left)}
          </span>
          <span>{running ? (over ? 'over' : `of ${block.minutes} min`) : 'paused'}</span>
        </div>
      </div>
      <div className="pad runner-main">
        <div>
          <h1 tabIndex={-1} ref={heading}>{blockTitle(block)}</h1>
          <p className="muted">In TrackMan: {block.mode.name}</p>
        </div>
        <div>
          {block.setup.map((step, i) => (
            <label key={step} className={i === now_ ? 'check now' : 'check'}>
              <input type="checkbox" checked={ticked.includes(i)} onChange={() => setState((s) => toggle(s, i))} />
              <span>{plain(step)}</span>
            </label>
          ))}
        </div>
        {isFocus(block) ? null : <Goal block={block} />}
        {block.drills.length > 0 && (
          <details>
            <summary>{block.drills.length === 1 ? `Drill: ${block.drills[0]!.name}` : `${capital(plural(block.drills.length, 'drill'))} for this`}</summary>
            <Drills block={block} />
          </details>
        )}
        {isFocus(block) && <TestCard enter />}
      </div>
      <div className="runner-nav pad">
        <button type="button" className="button" disabled={state.block === 0} onClick={() => move(back)}>Back</button>
        <button type="button" className="button main" onClick={() => { if (last) doneAt.current = Date.now(); move((s, t) => next(s, t, blocks.length)); }}>
          {last ? 'Finish' : 'Next'}
        </button>
      </div>
    </div>
  );
}
