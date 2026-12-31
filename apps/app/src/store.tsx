import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import {
  challengeFor, findingKey, ingest, scoreChallenge, type Achievement, type Challenge, isSignificant, scoringZone, type Finding, type IngestWarning, type PracticeDuration,
  type ScoringZone, type ShotSession,
} from '@swinglab/core';
import {
  buildBackup, forgetTargets, loadAll, loadTargets, remove, replaceTargets, restoreBackup, save, saveTargets,
  type StoredSession,
} from './storage.js';
import { watchExportFolder } from './desktop.js';
import { applyTheme, loadTheme, type Theme } from './theme.js';
import {
  career, careerBadges, factsOf, loadLogs, quests, rankClub, savedFacts, saveFacts, saveLogs, stamp,
  type Career, type ClubRank, type Facts, type Log, type Quest,
} from './game.js';
import { VERSION } from './version.js';
import { loadGear, saveGear, withGear, type Gear } from './gear.js';
import { SAMPLE_SESSIONS, isSampleSession } from './sample.js';
import {
  buildBag, lastTime, SEA_LEVEL, newestFirst, planFor, progress, read, sameShots,
  type Bag, type Progress, type Read,
} from './data.js';
import { LOOK_BACK, problems, type Problem } from './coach.js';
import { plural } from './format.js';
import { useNav } from './nav.js';

/** What the player chose to work on, per session. */
const FOCUS = 'swinglab.focus';

/** Whose air the Clubs tab is in: the bay's, as TrackMan showed it, or a sea-level course's. */
const PLACE = 'swinglab.place';
export type Place = 'bay' | 'sea';

export interface Toast { text: string; undo?: () => void }

interface Store {
  sessions: ShotSession[];
  latest: Read | null;
  /** Any session, read by the engine; remembered while the history is unchanged. */
  readOf: (id: string) => Read | null;
  bag: Bag;
  /** The same clubs in the air the player chose; null place when it makes no difference. */
  course: Bag;
  place: Place | null;
  setPlace: (p: Place) => void;
  /** The player's own irons; null until they say. */
  gear: Gear | null;
  setGear: (g: Gear | null) => void;
  zone: ScoringZone;
  progress: Progress;
  last: ReturnType<typeof lastTime>;
  /** Problems worth working on, biggest first, and the one chosen. */
  options: Finding[];
  /** Where each came from, what it costs over recent sessions, and how often it has been there. */
  problems: Problem[];
  about: (f: Finding) => Problem | null;
  focus: Finding | null;
  setFocus: (f: Finding) => void;
  plan: (duration: PracticeDuration) => ReturnType<typeof planFor> | null;
  /** Remember this plan's pass marks so the next import can check them. */
  commit: (duration: PracticeDuration) => void;
  warnings: Record<string, string[]>;
  error: string | null;
  clearError: () => void;
  addFiles: (files: FileList | File[]) => Promise<void>;
  loadSample: () => void;
  clearSample: () => void;
  hasSample: boolean;
  /** Sessions the player hit themselves. */
  hasOwn: boolean;
  deleteSession: (id: string) => void;
  backup: () => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  career: Career;
  facts: Record<string, Facts>;
  /** Still reading older sessions for the first time. */
  counting: boolean;
  ranks: Map<string, ClubRank>;
  quests: Quest[];
  /** Every badge there is, session and career, with what is won and what is close. */
  badges: Achievement[];
  /** The ten-ball test for what is being worked on, and what today's shots would have scored. */
  test: (Challenge & { today: number | null }) | null;
  record: (log: Log) => void;
  watching: boolean;
  watch: () => void;
  toast: Toast | null;
  say: (t: Toast | null) => void;
}

const Context = createContext<Store | null>(null);
export function useStore(): Store {
  const s = useContext(Context);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}

const factsKey = (g: Gear | null) => (g ? `${VERSION} ${JSON.stringify(g.lofts)}` : VERSION);

function savedFocus(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(FOCUS) ?? '{}') as Record<string, string>; } catch { return {}; }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const nav = useNav();
  const [stored, setStored] = useState<StoredSession[]>(() => newestFirst(loadAll()));
  const [warnings, setWarnings] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [theme, setTheme] = useState<Theme>(loadTheme);
  const [facts, setFacts] = useState<Record<string, Facts>>(() => savedFacts(factsKey(loadGear())));
  const [gear, keepGear] = useState<Gear | null>(loadGear);
  const [logs, setLogs] = useState<Log[]>(loadLogs);
  const [chosen, setChosen] = useState(savedFocus);
  const [watching, setWatching] = useState(false);
  const stopWatch = useRef<(() => void) | null>(null);

  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => () => stopWatch.current?.(), []);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), toast.undo ? 9000 : 3000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const sessions = useMemo(() => stored.map((s) => withGear(s.session, gear)), [stored, gear]);
  // Other lofts mean other targets, so what older sessions were worth is counted again.
  const setGear = useCallback((g: Gear | null) => { saveGear(g); keepGear(g); setFacts(savedFacts(factsKey(g))); }, []);

  const readOf = useMemo(() => {
    const cache = new Map<string, Read>();
    return (id: string): Read | null => {
      const hit = cache.get(id);
      if (hit) return hit;
      const session = sessions.find((s) => s.id === id);
      if (!session) return null;
      const r = read(session, sessions);
      cache.set(id, r);
      return r;
    };
  }, [sessions]);

  const latest = sessions[0] ? readOf(sessions[0].id) : null;
  const bag = useMemo(() => buildBag(sessions), [sessions]);
  const [where, setWhere] = useState<Place>(() => {
    try { return localStorage.getItem(PLACE) === 'sea' ? 'sea' : 'bay'; } catch { return 'bay'; }
  });
  const place = isSignificant(sessions[0]?.conditions) ? where : null;
  const course = useMemo(() => (place === 'sea' ? buildBag(sessions, SEA_LEVEL) : bag), [place, sessions, bag]);
  const setPlace = useCallback((p: Place) => {
    setWhere(p);
    try { localStorage.setItem(PLACE, p); } catch { /* asks again next time */ }
  }, []);
  const zone = useMemo(() => scoringZone(sessions), [sessions]);
  const direction = useMemo(() => progress(sessions), [sessions]);
  const last = useMemo(() => (sessions[0] ? lastTime(sessions[0], sessions) : null), [sessions]);

  // A few more than are looked back over, so a club left at home once is still in it.
  const found = useMemo(
    () => problems(sessions.slice(0, LOOK_BACK + 3).flatMap((s) => readOf(s.id) ?? [])),
    [sessions, readOf],
  );
  const options = useMemo(() => found.map((p) => p.finding), [found]);
  const about = useCallback((f: Finding) => found.find((p) => p.finding === f) ?? null, [found]);
  const focus = useMemo(() => {
    const key = latest ? chosen[latest.session.id] : undefined;
    return options.find((f) => findingKey(f) === key) ?? options[0] ?? null;
  }, [options, chosen, latest]);

  const setFocus = useCallback((f: Finding) => {
    if (!latest) return;
    setChosen((c) => {
      const next = { ...c, [latest.session.id]: findingKey(f) };
      try { localStorage.setItem(FOCUS, JSON.stringify(next)); } catch { /* it lasts until a reload */ }
      return next;
    });
    window.scrollTo({ top: 0 });
  }, [latest]);

  /*
   * The career needs one look at every session. That is a few milliseconds each,
   * which over a year of practice is a frozen screen, so the newest is read now
   * and the rest a couple at a time in between everything else.
   */
  const missing = useMemo(() => sessions.filter((s) => !facts[s.id]), [sessions, facts]);
  useEffect(() => {
    if (missing.length === 0) return;
    const id = window.setTimeout(() => {
      const more: Record<string, Facts> = {};
      const until = performance.now() + 24;
      for (const s of missing) {
        const r = readOf(s.id);
        if (r) more[s.id] = factsOf(r.session, r.report, lastTime(s, sessions)?.results.filter((x) => x.met).length ?? 0);
        if (performance.now() > until) break;
      }
      setFacts((f) => {
        const next = { ...f, ...more };
        saveFacts(factsKey(gear), next);
        return next;
      });
    }, 0);
    return () => window.clearTimeout(id);
  }, [missing, readOf, sessions, gear]);

  const life = useMemo(
    () => career([...sessions].reverse().flatMap((s) => (facts[s.id] ? [facts[s.id]!] : [])), logs),
    [sessions, facts, logs],
  );
  const ranks = useMemo(() => new Map(bag.clubs.map((c) => [c.club as string, rankClub(c)])), [bag]);
  const test = useMemo(() => {
    if (!latest || !focus) return null;
    const { report, session } = about(focus)?.read ?? latest;
    const c = challengeFor(focus, report.profiles);
    return c && { ...c, today: scoreChallenge(focus, report.profiles, session.shots) };
  }, [latest, focus, about]);
  const badges = useMemo(() => {
    const won = (a: Achievement) => ({ ...a, earned: a.earned || life.badges.has(a.id) });
    return [
      ...(latest?.report.achievements ?? []).map(won),
      ...careerBadges(life, [...ranks.values()], sessions.flatMap((s) => (facts[s.id] ? [facts[s.id]!] : []))),
    ];
  }, [latest, life, ranks, sessions, facts]);
  const todo = useMemo(() => quests({
    test, logs, since: latest?.session.startedAt ? stamp(latest.session.startedAt).slice(0, 10) : null,
    clubs: bag.clubs.map((c) => ({ club: c.club, rank: ranks.get(c.club)! })),
    badges: badges.filter((b) => !b.earned), career: life,
  }), [test, logs, latest, bag, ranks, life, badges]);
  const record = useCallback((log: Log) => {
    setLogs((l) => { const next = [...l, log]; saveLogs(next); return next; });
  }, []);

  const plan = useCallback(
    (duration: PracticeDuration) => (latest ? planFor(((focus && about(focus)?.read) ?? latest).report, focus, duration) : null),
    [latest, focus, about],
  );
  const commit = useCallback((duration: PracticeDuration) => {
    const p = plan(duration);
    if (!latest || !p || p.targets.length === 0) return;
    replaceTargets(latest.session.id, p.targets);
  }, [latest, plan]);

  /** The one way in: picker, drop, sample and watched folder all come here. */
  const take = useCallback((inputs: { name: string; text: string }[]) => {
    setError(null);
    const notes: Record<string, string[]> = {};
    const before = loadAll();
    const added: ShotSession[] = [];
    let copies = 0;
    let failure: string | null = null;
    let next = before;

    for (const input of inputs) {
      let result: { session: ShotSession | null; warnings: IngestWarning[] };
      try {
        result = ingest(input, { handedness: 'right' });
      } catch {
        failure = `${input.name} could not be read.`;
        continue;
      }
      let session = result.session;
      if (!session) continue;
      const mine = session;
      if (next.some((s) => sameShots(s.session, mine))) { copies += 1; continue; }
      if (!session.startedAt && next.some((s) => s.session.id === mine.id)) {
        // The id is made from the file name, the shot count and the time. With no
        // time, two different days saved as "TrackMan.csv" would share one.
        const total = Math.round(session.shots.reduce((n, x) => n + (x.carry ?? 0), 0) * 10);
        session = { ...session, id: `${session.id}-${total.toString(36)}` };
      }
      try {
        next = save(session);
      } catch {
        failure = 'This browser is out of space, so that was not saved. Nothing was removed. Save a backup, then delete some sessions and add it again.';
        break;
      }
      const counts = new Map<string, number>();
      // TrackMan writes dates the American way, so in America that is not a question worth asking.
      const usual = /-US$/i.test(navigator.language);
      for (const w of result.warnings.filter((x) => !(usual && x.code === 'ambiguous-date'))) counts.set(w.message, (counts.get(w.message) ?? 0) + 1);
      notes[session.id] = [...counts].map(([m, n]) => (n > 1 ? `${m} (${n} times)` : m));
      added.push(session);
    }

    // Made-up golf must not be averaged into real golf.
    let tidied = false;
    if (added.some((s) => !isSampleSession(s.sourceRef))) {
      for (const s of next.filter((x) => isSampleSession(x.session.sourceRef))) {
        forgetTargets(s.session.id);
        next = remove(s.session.id);
        tidied = true;
      }
    }
    setStored(newestFirst(next));
    setWarnings((w) => ({ ...w, ...notes }));
    if (failure) setError(failure);
    if (added.length === 0) {
      if (copies > 0) setToast({ text: 'You already have that session.' });
      else if (!failure) setError('No shots in that file. Export it from TrackMan as a CSV and try again.');
      return;
    }
    const shots = added.reduce((n, s) => n + s.shots.length, 0);
    setToast({
      text: (added.length === 1 ? `Added ${plural(shots, 'shot')}.` : `Added ${plural(added.length, 'session')}.`)
        + (tidied ? ' The samples are gone.' : ''),
    });
    // Straight to what it earned, if this is the newest practice rather than a
    // file from the archive.
    const top = newestFirst(next)[0]?.session.id;
    nav.home('today');
    if (added.some((s) => s.id === top)) window.setTimeout(() => nav.open({ name: 'results', id: top! }), 60);
  }, [nav]);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const all = Array.from(files);
    const json = all.filter((f) => /\.json$/i.test(f.name));
    const exports_ = all.filter((f) => /\.(csv|tsv|txt)$/i.test(f.name));
    for (const file of json) {
      const result = restoreBackup(await file.text());
      if (result.ok) { setStored(newestFirst(loadAll())); setGear(loadGear()); setToast({ text: result.message }); setError(null); }
      else { setError(result.message); break; }
    }
    if (exports_.length > 0) {
      take(await Promise.all(exports_.map(async (f) => ({ name: f.name, text: await f.text() }))));
    } else if (!json[0]) {
      setError('No TrackMan exports there. They end in .csv.');
    }
  }, [take, setGear]);

  const loadSample = useCallback(() => take(SAMPLE_SESSIONS), [take]);
  const clearSample = useCallback(() => {
    for (const s of loadAll()) {
      if (!isSampleSession(s.session.sourceRef)) continue;
      forgetTargets(s.session.id);
      remove(s.session.id);
    }
    setStored(newestFirst(loadAll()));
    setWarnings({});
    setToast({ text: 'Sample sessions removed.' });
    if (loadAll().length === 0) nav.home('today');
  }, [nav]);

  const deleteSession = useCallback((id: string) => {
    const gone = loadAll().find((s) => s.session.id === id);
    if (!gone) return;
    const targets = loadTargets(id);
    try {
      remove(id);
    } catch {
      setError('That session could not be deleted.');
      return;
    }
    forgetTargets(id);
    setStored(newestFirst(loadAll()));
    setToast({
      text: 'Session deleted.',
      undo: () => {
        try {
          save(gone.session);
          if (targets) saveTargets(id, targets);
        } catch {
          setError('There was no room to put that session back. Add its file again.');
        }
        setStored(newestFirst(loadAll()));
        setToast(null);
      },
    });
  }, []);

  const backup = useCallback(() => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(buildBackup(), null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `swinglab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, []);

  const watch = useCallback(() => {
    void watchExportFolder((files) => take(files))
      .then((stop) => { if (stop) { stopWatch.current = stop; setWatching(true); } })
      .catch(() => setError('That folder could not be watched.'));
  }, [take]);

  const value: Store = {
    sessions, latest, readOf, bag, zone, progress: direction, last, options, problems: found, about, course, place, setPlace, gear, setGear, focus, setFocus, plan, commit,
    warnings, error, addFiles, loadSample, clearSample,
    clearError: () => setError(null),
    hasSample: stored.some((s) => isSampleSession(s.session.sourceRef)),
    hasOwn: stored.some((s) => !isSampleSession(s.session.sourceRef)),
    deleteSession, backup, theme, setTheme, 
    career: life, facts, counting: missing.length > 0, ranks, quests: todo, badges, test, record, watching, watch, toast, say: setToast,
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
