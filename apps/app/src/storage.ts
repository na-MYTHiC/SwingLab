import { loadGear, readGear, saveGear, type Gear } from './gear.js';
import type { ShotSession } from '@swinglab/core';

/**
 * Local-only session history.
 *
 * Everything stays on the device. There is no account, no server and no
 * bill — which is a deliberate product decision, not just a cost one: a
 * player's practice data never leaves their own machine.
 *
 * localStorage is the right size for v1 (a 50-shot session is roughly 20 KB,
 * so the ~5 MB budget holds a couple of hundred sessions). Move to IndexedDB
 * when history outgrows that; `loadAll`/`save` are the only two functions
 * that would need to change.
 */

const KEY = 'swinglab.sessions.v1';

interface StoredSession {
  session: ShotSession;
  importedAt: string;
}

function reviveDates(raw: StoredSession): StoredSession {
  return {
    ...raw,
    session: {
      // Sessions imported before conditions existed have none. Backfilling an
      // empty one keeps every consumer on the same shape instead of scattering
      // null checks through the engine.
      conditions: undefined,
      ...raw.session,
      startedAt: raw.session.startedAt ? new Date(raw.session.startedAt) : null,
      shots: raw.session.shots.map((s) => ({ ...s, time: s.time ? new Date(s.time) : null })),
    },
  };
}

/** Whether an entry is a session this app can open. */
function usable(raw: unknown): raw is StoredSession {
  const session = (raw as StoredSession | null)?.session;
  if (!session || typeof session.id !== 'string' || !Array.isArray(session.shots)) return false;
  if (!session.shots.every((s) => s && typeof s === 'object')) return false;
  return !session.startedAt || !Number.isNaN(new Date(session.startedAt).getTime());
}

export function loadAll(): StoredSession[] {
  let parsed: unknown;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
    parsed = raw ? JSON.parse(raw) : [];
  } catch {
    parsed = null;
  }
  if (Array.isArray(parsed)) {
    // One damaged entry must not take the rest of the history with it.
    return parsed.filter(usable).map(reviveDates);
  }
  // Unreadable as a whole. The next save would write over it, so keep a copy.
  try { if (raw) localStorage.setItem(`${KEY}.unreadable`, raw); } catch { /* no room to keep it */ }
  return [];
}

/**
 * Save a session, replacing any earlier import of the same file.
 *
 * Throws when the browser is out of space. It used to make room by dropping
 * five sessions from the end of the list, which is import order rather than
 * date order, so it could delete the newest practice and call it the oldest.
 * Nothing here is allowed to choose what a player loses.
 */
export function save(session: ShotSession): StoredSession[] {
  const existing = loadAll().filter((s) => s.session.id !== session.id);
  const next = [{ session, importedAt: new Date().toISOString() }, ...existing];
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export function remove(sessionId: string): StoredSession[] {
  const next = loadAll().filter((s) => s.session.id !== sessionId);
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export type { StoredSession };

/**
 * The pass marks a session's plan set, kept so the next one can be judged.
 *
 * Stored beside the sessions rather than inside them: a plan is derived from a
 * session and changes when the engine changes, whereas the shots are a
 * measurement and must never be rewritten. Keyed by the id of the session the
 * plan was built *from*, which is what makes "did last time's work land?"
 * answerable without guessing which plan was in force.
 */
const TARGETS_KEY = 'swinglab.targets.v1';

type TargetStore = Record<string, { savedAt: string; targets: unknown[] }>;

function readTargets(): TargetStore {
  try {
    const raw = localStorage.getItem(TARGETS_KEY);
    return raw ? (JSON.parse(raw) as TargetStore) : {};
  } catch {
    return {};
  }
}

export function saveTargets(sessionId: string, targets: unknown[]): void {
  if (targets.length === 0) return;
  try {
    const store = readTargets();
    const existing = store[sessionId];
    // Written once. Re-deriving them on every render would quietly move the
    // goalposts to match whatever the engine says today, which is precisely
    // the thing a target exists to prevent.
    if (existing) return;
    store[sessionId] = { savedAt: new Date().toISOString(), targets };
    localStorage.setItem(TARGETS_KEY, JSON.stringify(store));
  } catch {
    // Storage full or blocked. The loop degrades to no targets, which is the
    // behaviour before they existed — not worth breaking the app over.
  }
}

/** Swap a session's pass marks in one write, so a full disk cannot lose both. */
export function replaceTargets(sessionId: string, targets: unknown[]): void {
  if (targets.length === 0) return;
  try {
    const store = readTargets();
    store[sessionId] = { savedAt: new Date().toISOString(), targets };
    localStorage.setItem(TARGETS_KEY, JSON.stringify(store));
  } catch {
    // The earlier marks stay in place.
  }
}

export function loadTargets(sessionId: string): unknown[] | null {
  const entry = readTargets()[sessionId];
  return entry ? entry.targets : null;
}

export function forgetTargets(sessionId: string): void {
  try {
    const store = readTargets();
    delete store[sessionId];
    localStorage.setItem(TARGETS_KEY, JSON.stringify(store));
  } catch {
    // Nothing stored, or storage is blocked.
  }
}

/**
 * A whole-store backup, and the way back in.
 *
 * localStorage is not durable. Clearing site data wipes it, and iOS reclaims
 * storage from installed web apps without asking — so a player who has built
 * up months of sessions, baselines and practice targets is one browser tidy-up
 * away from losing all of it. Since everything is local by design, the backup
 * has to be a file the player holds.
 *
 * Versioned from the start: a restore that silently misreads an older export
 * would be worse than one that refuses.
 */
const BACKUP_VERSION = 1;

export interface Backup {
  app: 'swinglab';
  version: number;
  exportedAt: string;
  sessions: unknown[];
  targets: unknown;
  /** Added in 2.6; older backups have none. */
  gear?: Gear | null;
}

export function buildBackup(): Backup {
  return {
    app: 'swinglab',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    sessions: (() => {
      try {
        const raw = localStorage.getItem(KEY);
        return raw ? (JSON.parse(raw) as unknown[]) : [];
      } catch {
        return [];
      }
    })(),
    targets: readTargets(),
    gear: loadGear(),
  };
}

export interface RestoreResult {
  ok: boolean;
  added: number;
  skipped: number;
  message: string;
}

/**
 * Merge a backup in rather than replacing what is there.
 *
 * Replacing would make restoring an old file destructive, and the moment
 * somebody needs a backup is the moment they can least afford a second
 * mistake. Sessions already present by id are left alone.
 */
export function restoreBackup(text: string): RestoreResult {
  let parsed: Backup;
  try {
    parsed = JSON.parse(text) as Backup;
  } catch {
    return { ok: false, added: 0, skipped: 0, message: 'That file is not readable JSON.' };
  }
  if (parsed?.app !== 'swinglab' || !Array.isArray(parsed.sessions)) {
    return { ok: false, added: 0, skipped: 0, message: 'That is not a SwingLab backup.' };
  }
  if (typeof parsed.version !== 'number' || parsed.version > BACKUP_VERSION) {
    return {
      ok: false, added: 0, skipped: 0,
      message: 'That backup came from a newer version of SwingLab than this one.',
    };
  }

  const existing = loadAll();
  const seen = new Set(existing.map((s) => s.session.id));
  let added = 0;
  let skipped = 0;
  let damaged = 0;

  const merged = [...existing];
  for (const entry of parsed.sessions as StoredSession[]) {
    if (!usable(entry)) { damaged += 1; continue; }
    const id = entry.session.id;
    if (seen.has(id)) { skipped += 1; continue; }
    merged.push(entry);
    seen.add(id);
    added += 1;
  }

  try {
    localStorage.setItem(KEY, JSON.stringify(merged));
  } catch {
    return {
      ok: false, added: 0, skipped: 0,
      message: 'Not enough room on this device to restore that backup.',
    };
  }
  try {
    if (parsed.targets && typeof parsed.targets === 'object') {
      const store = readTargets();
      // Existing targets win: they are the ones the current plan was judged
      // against, and overwriting them would move goalposts mid-loop.
      localStorage.setItem(
        TARGETS_KEY,
        JSON.stringify({ ...(parsed.targets as TargetStore), ...store }),
      );
    }
    const gear = readGear(parsed.gear);
    if (gear && !loadGear()) saveGear(gear);
  } catch {
    // The sessions are in; only the old plans' pass marks did not fit.
  }

  return {
    ok: true,
    added,
    skipped,
    message: [
      `Restored ${added} session${added === 1 ? '' : 's'}`,
      ...(skipped > 0 ? [`${skipped} already here`] : []),
      ...(damaged > 0 ? [`${damaged} damaged and left out`] : []),
    ].join(', ') + '.',
  };
}
