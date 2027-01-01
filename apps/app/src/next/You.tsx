import { clubName, capital } from '../golf.js';
import { handicapRangeText } from '@swinglab/core';
import { GearPanel } from '../components/Gear.js';
import { Wall } from '../components/Progress.js';
import { Bar, LevelStrip, Shield } from '../components/game-bits.js';
import { useNav } from '../nav.js';
import { useStore } from '../store.js';
import { Log } from './Coach.js';
import { clubLog } from '../coach.js';
import type { Club } from '@swinglab/core';
import { useState } from 'react';

/** Where the game stands: level, a rank for every club, what has changed, and what is next to win. */
export function You() {
  const { career, ranks, bag, sessions, latest } = useStore();
  const { open } = useNav();
  const logged = bag.clubs.map((c) => ({ c: c.club, n: clubLog(sessions, c.club, bag.air).length })).filter((x) => x.n > 1).sort((a, b) => b.n - a.n).map((x) => x.c);
  const [pick, setPick] = useState<Club | null>(null);
  const club = pick && logged.includes(pick) ? pick : logged[0];
  const handicap = latest?.report.handicap;
  return (
    <div className="view nx">
      <header className="nx-top pad"><h1>Your game</h1>
        <button type="button" className="icon-button" aria-label="Settings" onClick={() => open({ name: 'settings' })}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2.200" /><circle cx="8" cy="17" r="2.200" /></svg>
        </button>
      </header>
      <div className="pad">
        <section className="panel"><LevelStrip career={career} />
          {handicap && <p className="sub" style={{ marginTop: 8 }}>Newest session: ball-striking of a {handicapRangeText(handicap.low, handicap.high)} handicap, on full swings only.</p>}
        </section>
        <section>
          <div className="nx-head"><h2>Club ranks</h2></div>
          <ul className="ranks">
            {bag.clubs.map((c) => { const r = ranks.get(c.club)!; return (
              <li key={c.club}><Shield rank={r} size={34} /><span><span className="title">{capital(clubName(c.club))}</span><span className="sub">{r.tier}. {r.why}</span>{r.next && <Bar value={r.progress} />}</span></li>
            ); })}
          </ul>
        </section>
      </div>
      {club && (
        <section>
          <div className="nx-head pad"><h2>Over time</h2></div>
          {logged.length > 1 && <div className="nx-chips" role="group" aria-label="Club">{logged.map((c) => <button type="button" key={c} aria-pressed={c === club} onClick={() => setPick(c)}><b>{c}</b></button>)}</div>}
          <Log club={club} key={club} />
        </section>
      )}
      <div className="pad">
        {career.records.length > 0 && <section><div className="nx-head"><h2>Personal bests</h2></div>
          <ul className="nx-bests">{career.records.slice(0, 6).map((r) => <li key={r.id}><b>{r.value}</b><span>{r.label}</span></li>)}</ul></section>}
        <section><div className="nx-head"><h2>Badges</h2></div><div className="panel"><Wall /></div></section>
        <section><div className="nx-head"><h2>Your clubs</h2></div><GearPanel /></section>
      </div>
    </div>
  );
}
