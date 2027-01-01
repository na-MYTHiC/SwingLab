import { useState } from 'react';
import { findingKey } from '@swinglab/core';
import { PlanPage, TestCard } from '../components/Practice.js';
import { TargetRows } from '../components/Today.js';
import { QuestList } from '../components/game-bits.js';
import { history } from '../coach.js';
import { capital, headlineFor } from '../golf.js';
import { useStore } from '../store.js';

/** One job, the test for it, and the hour that gets you there. */
export function Practice() {
  const { focus, about, problems, setFocus, test, quests, last } = useStore();
  const [other, setOther] = useState(false);
  const p = focus ? about(focus) : null;
  const topic = focus ? headlineFor(focus, null).topic : null;
  const seen = new Set(topic ? [topic] : []);
  const rest = problems.flatMap((x) => { const h = headlineFor(x.finding, null); if (seen.has(h.topic)) return []; seen.add(h.topic); return [{ x, h }]; }).slice(0, 5);
  return (
    <div className="view nx">
      <header className="nx-top pad"><h1>{topic ? capital(topic) : 'A measured set'}</h1></header>
      <div className="pad">
        <p>{focus ? headlineFor(focus, null).say : 'Nothing stands out, so record a set to compare the next one with.'} {p ? history(p) : ''}</p>
        {rest.length > 0 && <button type="button" className="link" aria-expanded={other} onClick={() => setOther(!other)}>{other ? 'Keep this one' : 'Work on something else'}</button>}
        {other && (
          <ul className="nx-days" style={{ padding: 0 }}>
            {rest.map(({ x, h }) => <li key={findingKey(x.finding)}><button type="button" onClick={() => { setFocus(x.finding); setOther(false); }}><span>{capital(h.topic)}</span><small>{x.cost < 0.1 ? 'under 0.1' : x.cost.toFixed(1)} a round</small></button></li>)}
          </ul>
        )}
        {test && <div className="section" style={{ marginTop: 14 }}><TestCard enter key={`${test.id}${topic}`} /></div>}
        <h2 className="nx-head" style={{ marginBottom: 12 }}>Your session</h2>
      </div>
      <PlanPage />
      <div className="pad">
        {last && <section><div className="nx-head"><h2>Last time&rsquo;s targets</h2><span className="muted">{last.results.filter((r) => r.met).length} of {last.results.length}</span></div><TargetRows results={last.results} /></section>}
        <h2 className="nx-head" style={{ marginBottom: 12 }}>Goals</h2>
        <div className="panel"><QuestList quests={quests} /></div>
      </div>
    </div>
  );
}
