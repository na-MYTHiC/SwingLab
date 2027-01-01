import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import type { Club } from '@swinglab/core';

/**
 * Where you are: a tab, and whatever is open on top of it.
 *
 * Anything that covers the screen goes through browser history, because on a
 * phone the back gesture is how people close things, and an app that exits
 * instead of closing the page you just opened feels broken.
 */
export type Tab = 'today' | 'clubs' | 'sessions' | 'progress' | 'shots' | 'practice';

export type Page =
  | { name: 'plan' }
  /** `resume` carries on with whatever is under way instead of starting this plan. */
  | { name: 'run'; resume: boolean }
  | { name: 'last-time' }
  /** A club, from the pooled bag or from one session. */
  | { name: 'club'; club: Club; sessionId: string | null }
  | { name: 'session'; id: string }
  | { name: 'settings' }
  /** What a new session earned. */
  | { name: 'results'; id: string };

interface Nav {
  tab: Tab;
  pages: Page[];
  go: (tab: Tab) => void;
  open: (page: Page) => void;
  /** Swap the top page without adding a step for Back to undo. */
  replace: (page: Page) => void;
  close: () => void;
  /** Leave every page and land on a tab. */
  home: (tab: Tab) => void;
}

const Context = createContext<Nav | null>(null);

export function useNav(): Nav {
  const nav = useContext(Context);
  if (!nav) throw new Error('useNav outside NavProvider');
  return nav;
}

export function NavProvider({ children }: { children: ReactNode }) {
  const [tab, setTab] = useState<Tab>('today');
  const [pages, setPages] = useState<Page[]>([]);
  const depth = useRef(0);
  depth.current = pages.length;
  // Two quick taps on Back must not walk out of the app.
  const pending = useRef(false);

  // A reload keeps history.state but not the pages it described.
  useEffect(() => { window.history.replaceState({ depth: 0 }, ''); }, []);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      pending.current = false;
      const to = (e.state as { depth?: number } | null)?.depth ?? 0;
      // Forward, or an entry from before a reload: there is no page to show for
      // it, so record where we really are or the next Back would do nothing.
      if (to > depth.current) window.history.replaceState({ depth: depth.current }, '');
      setPages((p) => p.slice(0, to));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const go = useCallback((t: Tab) => { setTab(t); window.scrollTo({ top: 0 }); }, []);
  const open = useCallback((page: Page) => {
    window.history.pushState({ depth: depth.current + 1 }, '');
    setPages((p) => [...p, page]);
  }, []);
  const replace = useCallback((page: Page) => setPages((p) => [...p.slice(0, -1), page]), []);
  const close = useCallback(() => {
    if (pending.current || depth.current === 0) return;
    pending.current = true;
    window.setTimeout(() => { pending.current = false; }, 500);
    window.history.back();
  }, []);
  const home = useCallback((t: Tab) => {
    const n = depth.current;
    setTab(t);
    setPages([]);
    window.scrollTo({ top: 0 });
    if (n > 0) window.history.go(-n);
  }, []);

  const value = useMemo(
    () => ({ tab, pages, go, open, replace, close, home }),
    [tab, pages, go, open, replace, close, home],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** A page over the app. Holds focus while open and hands it back after. */
export function Overlay({
  title, action, full = false, bare = false, top, children,
}: {
  title: string;
  action?: ReactNode;
  /** Covers the tab rail on wide screens as well. */
  full?: boolean;
  /** No title bar: the page draws its own. */
  bare?: boolean;
  /** Only the topmost page is reachable. */
  top: boolean;
  children: ReactNode;
}) {
  const { close } = useNav();
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      // Whatever opened this may be behind another page, or gone.
      window.setTimeout(() => before?.isConnected && before.focus({ preventScroll: true }), 0);
    };
  }, []);

  useEffect(() => {
    if (!top) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [top, close]);

  return (
    <div
      ref={ref}
      className={full ? 'overlay full' : 'overlay'}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      {...(top ? {} : { inert: '' as unknown as boolean })}
    >
      {!bare && (
        <header className="overlay-top">
          <button type="button" className="icon-button" onClick={close} aria-label="Back">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <h1>{title}</h1>
          {action}
        </header>
      )}
      {bare ? children : <div className="overlay-body">{children}</div>}
    </div>
  );
}
