import { useEffect, useState } from 'react';
import { AddFiles } from '../components/bits.js';
import { PlanPage, RunPage } from '../components/Practice.js';
import { Results } from '../components/Progress.js';
import { Settings } from '../components/Sessions.js';
import { NavProvider, Overlay, useNav, type Page, type Tab } from '../nav.js';
import { StoreProvider, useStore } from '../store.js';
import { Coach } from './Coach.js';
import { Practice } from './Practice.js';
import { Shots } from './Shots.js';
import { You } from './You.js';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'today', label: 'Coach', icon: 'M4 5h16v11H11l-5 4v-4H4zM8.500 9.500h7M8.500 12.500h4' },
  { id: 'shots', label: 'Shots', icon: 'M3 19C6 8 13 4 20 9M20 9v0M17.500 9a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0M3 19h6' },
  { id: 'practice', label: 'Practice', icon: 'M12 3a9 9 0 1 0 9 9M12 7.500a4.500 4.500 0 1 0 4.500 4.500M12 12l8-8M16.500 3.500V7.500h4' },
  { id: 'progress', label: 'Your game', icon: 'M8 4h8v5a4 4 0 0 1-8 0zM8 5.500H4.500c0 3 1.500 4.500 3.800 4.800M16 5.500h3.500c0 3-1.500 4.500-3.800 4.800M12 13v4M8 20.500h8M9.500 20.500c0-2 1-3.500 2.500-3.500s2.500 1.500 2.500 3.500' },
];

export default function App() {
  return <NavProvider><StoreProvider><Shell /></StoreProvider></NavProvider>;
}

function Shell() {
  const { tab, pages, go } = useNav();
  const { sessions, toast, say, clearError, addFiles } = useStore();
  const [dragging, setDragging] = useState(false);
  // A file can be dropped anywhere, on any screen.
  useEffect(() => {
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setDragging(true); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDragging(false); };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer) return;
      e.preventDefault(); setDragging(false);
      if (e.dataTransfer.files.length > 0) void addFiles(e.dataTransfer.files);
    };
    window.addEventListener('dragover', over); window.addEventListener('dragleave', leave); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
  }, [addFiles]);
  return (
    <div className={dragging ? 'dragging' : undefined}>
      <div {...(pages.length > 0 ? { inert: '' as unknown as boolean } : {})}>
        {sessions.length === 0 ? <Empty /> : (
          <>
            <main className="shell" id="main">
              {tab === 'shots' ? <Shots /> : tab === 'practice' ? <Practice /> : tab === 'progress' ? <You /> : <Coach />}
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
        {toast && <div className="toast"><span>{toast.text}</span><button type="button" onClick={toast.undo ?? (() => say(null))}>{toast.undo ? 'Undo' : 'Close'}</button></div>}
      </div>
    </div>
  );
}

function PageView({ page, top }: { page: Page; top: boolean }) {
  switch (page.name) {
    case 'run': return <Overlay top={top} title="Practice" full bare><RunPage /></Overlay>;
    case 'settings': return <Overlay top={top} title="Settings"><Settings /></Overlay>;
    case 'results': return <Overlay top={top} title="Session results" full bare><Results id={page.id} /></Overlay>;
    case 'plan': return <Overlay top={top} title="Your session"><PlanPage /></Overlay>;
    default: return null;
  }
}

function Empty() {
  const { loadSample, error } = useStore();
  return (
    <main className="nx empty pad">
      <h1>Ask your shots anything.</h1>
      <p>Add your TrackMan sessions. You get what costs you most, every club and every shot up close, and answers worked out from your own numbers.</p>
      {error && <p className="note error" role="alert">{error}</p>}
      <AddFiles className="button main">Add TrackMan sessions</AddFiles>
      <button type="button" className="link" onClick={loadSample}>Look around with sample sessions</button>
      <details>
        <summary>How do I export from TrackMan?</summary>
        <p>On the bay computer, open Table View, then File Options, then TrackMan CSV. Send yourself the file and add it here. You can add several at once.</p>
      </details>
      <p className="sub">Free, and your shots never leave this device.</p>
    </main>
  );
}
