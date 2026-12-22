import { useEffect, useMemo, useRef, useState } from 'react';
import { clubName, capital, headlineFor } from './golf.js';
import { NavProvider, Overlay, useNav, type Page, type Tab } from './nav.js';
import { StoreProvider, useStore } from './store.js';
import { dayDate } from './format.js';
import { newestFirst, read, sessionGroups } from './data.js';
import { SAMPLE_SESSIONS } from './sample.js';
import { ingest } from '@swinglab/core';
import { AddFiles } from './components/bits.js';
import { LastTime, Today } from './components/Today.js';
import { PlanPage, RunPage } from './components/Practice.js';
import { ClubPage, Clubs } from './components/Clubs.js';
import { SessionPage, Sessions, Settings } from './components/Sessions.js';
import { Milestones, ProgressTab } from './components/Progress.js';
import { Range } from './components/Field.js';

const TABS: { id: Tab; label: string; icon: string }[] = [
  // A flag, a club, a stack of cards, a rising line.
  { id: 'today', label: 'Today', icon: 'M7 21V4l11 4-11 4M4 21h9' },
  { id: 'clubs', label: 'Clubs', icon: 'M17 3L9.5 16.5M9.5 16.5c-2.8-.9-5.2.2-5.5 2.4-.1 1.1.7 2.1 2 2.1h3.6c1.6 0 2.4-1.7 1.7-3z' },
  { id: 'sessions', label: 'Sessions', icon: 'M5 9h14v11H5zM7 5.5h10M9 2.5h6' },
  { id: 'progress', label: 'Progress', icon: 'M4 18l5.5-6 4 3.5L20 7M15 7h5v5' },
];

export default function App() {
  return <NavProvider><StoreProvider><Shell /></StoreProvider></NavProvider>;
}

function Shell() {
  const { tab, pages, go } = useNav();
  const { sessions, toast, say, addFiles, error, clearError } = useStore();
  const [dragging, setDragging] = useState(false);

  // A file can be dropped anywhere, on any screen.
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      setDragging(true);
    };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDragging(false); };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer) return;
      e.preventDefault();
      setDragging(false);
      if (e.dataTransfer.files.length > 0) void addFiles(e.dataTransfer.files);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [addFiles]);

  // "Added 46 shots" is news on Today and clutter on the page after it.
  const depth = useRef(0);
  useEffect(() => {
    if (pages.length > depth.current) say(null);
    depth.current = pages.length;
  }, [pages.length, say]);

  const empty = sessions.length === 0;
  return (
    <div className={dragging ? 'dragging' : undefined}>
      <div {...(pages.length > 0 ? { inert: '' as unknown as boolean } : {})}>
        {empty ? <Welcome /> : (
          <>
            <main className="shell" id="main">
              {error && tab !== 'sessions' && <div className="pad view" style={{ paddingBottom: 0 }}><p className="note error" role="alert">{error}</p></div>}
              {tab === 'today' && <Today />}
              {tab === 'clubs' && <Clubs />}
              {tab === 'sessions' && <Sessions />}
              {tab === 'progress' && <ProgressTab />}
            </main>
            <nav className="tabs" aria-label="Main">
              {TABS.map((t) => (
                <button key={t.id} type="button" aria-current={tab === t.id ? 'page' : undefined} onClick={() => { clearError(); go(t.id); }}>
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={t.icon} /></svg>
                  {t.label}
                </button>
              ))}
            </nav>
          </>
        )}
      </div>
      {pages.map((p, i) => <PageView key={i} page={p} top={i === pages.length - 1} />)}
      <div role="status" aria-live="polite">
        {toast && (
          <div className="toast">
            <span>{toast.text}</span>
            {toast.undo ? <button type="button" onClick={toast.undo}>Undo</button>
              : <button type="button" onClick={() => say(null)}>Close</button>}
          </div>
        )}
      </div>
    </div>
  );
}

function PageView({ page, top }: { page: Page; top: boolean }) {
  const { focus, readOf } = useStore();
  switch (page.name) {
    case 'plan':
      return <Overlay top={top} title={focus ? capital(headlineFor(focus, null).topic) : 'A measured set'}><PlanPage /></Overlay>;
    case 'run':
      return <Overlay top={top} title="Practice" full bare><RunPage /></Overlay>;
    case 'last-time':
      return <Overlay top={top} title="Last time's targets"><LastTime /></Overlay>;
    case 'club':
      return <Overlay top={top} title={capital(clubName(page.club))}><ClubPage club={page.club} sessionId={page.sessionId} /></Overlay>;
    case 'session':
      return <Overlay top={top} title={dayDate(readOf(page.id)?.session.startedAt ?? null)}><SessionPage id={page.id} /></Overlay>;
    case 'settings':
      return <Overlay top={top} title="Settings"><Settings /></Overlay>;
    case 'milestones':
      return <Overlay top={top} title="Milestones"><Milestones /></Overlay>;
  }
}

/** Shows what you get before asking for anything: a real range, drawn from the sample. */
function Welcome() {
  const { loadSample, error } = useStore();
  const groups = useMemo(() => {
    const all = SAMPLE_SESSIONS.flatMap((s) => {
      const { session } = ingest(s, { handedness: 'right' });
      return session ? [{ session }] : [];
    });
    const first = newestFirst(all)[0];
    if (!first) return [];
    return sessionGroups(read(first.session, [first.session])).map((g) => ({ ...g, focus: g.club === 'Dr' }));
  }, []);
  return (
    <main className="welcome">
      <div className="split view" style={{ paddingBottom: 0, width: '100%' }}>
        <div className="side"><Range groups={groups} height={Math.min(420, window.innerHeight * 0.46)} onClub={() => {}} /></div>
        <div className="pad">
          <section className="lead">
            <h1>See where your clubs really land, and what to work on next.</h1>
            <p>Add a session you exported from TrackMan. It is free, and your shots never leave this device.</p>
            {error && <p className="note error" role="alert">{error}</p>}
            <AddFiles className="button main">Add a TrackMan session</AddFiles>
            <button type="button" className="link" onClick={loadSample}>Look around with sample sessions</button>
            <details>
              <summary>How do I export from TrackMan?</summary>
              <p>On the bay computer, open Table View, then File Options, then TrackMan CSV. Send yourself the file and add it here.</p>
            </details>
          </section>
        </div>
      </div>
    </main>
  );
}
