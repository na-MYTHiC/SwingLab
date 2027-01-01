import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { buildClubProfiles, compareClubs, carryFactor, NO_CONDITIONS, type Club, type ClubProfile, type Conditions, type Shot } from '@swinglab/core';
import { AddFiles, Chevron } from '../components/bits.js';
import { Face, useWidth } from '../components/Field.js';
import { badList, clubLog, strikeCost } from '../coach.js';
import { badStrikeKinds } from '@swinglab/core';
import { groupOf } from '../data.js';
import { dayDate, num, plural, sessionKindLabel, shortDate } from '../format.js';
import { capital, clubName, plain } from '../golf.js';
import { shareCard } from '../shareCard.js';
import { useStore } from '../store.js';
import { bandsFor, good, inBand, median, METRICS, show, word, type Band, type Key, type Metric } from './numbers.js';
import { Stage, type Lane, type View } from './Stage.js';

const VIEWS: [View | 'face', string][] = [['above', 'Above'], ['behind', 'Behind'], ['side', 'Side on'], ['face', 'Strike']];

/** Every shot, from any side, one club or all of them, and what the file said about it. */
export function Shots() {
  const { sessions, readOf, course: bag, deleteSession, warnings, error } = useStore();
  const [sharing, setSharing] = useState(false);
  const [from, setFrom] = useState<string>(sessions[0]?.id ?? 'all');
  const [club, setClub] = useState<Club | null>(null);
  const [view, setView] = useState<View | 'face'>('above');
  const [id, setId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [metric, setMetric] = useState<Key | null>(null);
  const all = from === 'all';
  const one = all ? null : readOf(from) ?? null;
  // A deleted session cannot stay on the screen.
  useEffect(() => { if (!all && !sessions.some((s) => s.id === from)) setFrom(sessions[0]?.id ?? 'all'); }, [all, from, sessions]);

  const data = useMemo(() => {
    const byClub = new Map<Club, Shot[]>();
    if (all) for (const c of bag.clubs) byClub.set(c.club, c.shots);
    else for (const s of one?.session.shots ?? []) if (s.club && s.club !== 'unknown') byClub.set(s.club, [...(byClub.get(s.club) ?? []), s]);
    return [...byClub].sort(([a], [b]) => compareClubs(a, b)).map(([c, shots]) => {
      const profile = (all ? bag.clubs.find((x) => x.club === c)?.profile : one?.report.profiles.find((p) => p.club === c)) ?? buildClubProfiles(shots)[0]!;
      return { club: c, shots, profile };
    });
  }, [all, bag, one]);
  const lanes: Lane[] = useMemo(() => data.map((d) => ({ ...groupOf(d.club, d.shots, d.profile, null), tag: d.club })), [data]);
  const air = all ? bag.air : one?.report.conditions ?? NO_CONDITIONS;
  const mine = data.find((d) => d.club === club) ?? (data.length === 1 ? data[0]! : null);
  const chosen = mine?.club ?? null;
  const list = mine ? mine.shots : data.flatMap((d) => d.shots).sort((a, b) => (all ? 0 : a.sequence - b.sequence));
  const shot = list.find((s) => s.id === id) ?? null;
  const pickClub = (c: Club | null) => { setClub(c); setId(null); };
  const session = sessions.find((s) => s.id === from);
  const notes = one ? [...(warnings[from] ?? []), ...one.report.dataNotes, ...(one.report.discardedCount > 0 ? [`${plural(one.report.discardedCount, 'shot')} left out as topped or misread.`] : [])].map(plain) : [];
  const share = async () => {
    if (!one) return;
    setSharing(true);
    try { await shareCard(one.report, one.session.startedAt, one.session.shots); } finally { setSharing(false); }
  };

  return (
    <div className="view nx">
      <header className="nx-top pad">
        <button type="button" className="nx-pick" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
          <span><strong>{all ? 'All recent sessions' : dayDate(session?.startedAt ?? null)}</strong>
            <small>{plural(data.reduce((n, d) => n + d.shots.length, 0), 'shot')}, {plural(data.length, 'club')}</small></span>
          <Chevron />
        </button>
        <AddFiles className="nx-add"><span aria-hidden="true">+</span><span className="sr-only">Add a session</span></AddFiles>
      </header>
      {error && <div className="pad"><p className="note error" role="alert">{error}</p></div>}
      {choosing && (
        <ul className="nx-days pad">
          {[{ id: 'all', at: null as Date | null, n: 0 }, ...sessions.map((s) => ({ id: s.id, at: s.startedAt, n: s.shots.length }))].map((s) => (
            <li key={s.id}><button type="button" aria-pressed={from === s.id} onClick={() => { setFrom(s.id); pickClub(null); setChoosing(false); }}>
              <span>{s.id === 'all' ? 'All recent sessions' : dayDate(s.at)}</span><small>{s.id === 'all' ? 'together' : s.n}</small>
            </button></li>
          ))}
        </ul>
      )}

      <div className="nx-chips" role="group" aria-label="Club">
        {data.length > 1 && <button type="button" aria-pressed={chosen === null} onClick={() => pickClub(null)}><b>All</b><small>{data.length} clubs</small></button>}
        {data.map((d, i) => (
          <button type="button" key={d.club} aria-pressed={chosen === d.club} aria-label={`${clubName(d.club)}, ${plural(d.shots.length, 'shot')}`} onClick={() => pickClub(d.club)}>
            <b>{data.length > 1 && <i className={`sw l${i % 3}`} />}{d.club}</b><small>{Number.isFinite(d.profile.carry.median) ? `${Math.round(d.profile.carry.median)} yds` : `${d.shots.length} shots`}</small>
          </button>
        ))}
      </div>

      {view === 'face'
        ? <div className="nx-face pad">{mine
          ? (mine.shots.filter((s) => s.impactOffset !== null).length >= 3 ? <Face shots={shot && shot.impactOffset !== null ? [shot] : mine.shots} club={mine.club} /> : <p className="muted">TrackMan did not record where on the face these were hit.</p>)
          : <p className="muted">Pick a club to see where on the face you hit it.</p>}</div>
        : <Stage lanes={lanes} club={chosen} view={view} height={Math.round(Math.min(420, Math.max(300, window.innerHeight * 0.42)))} picked={shot}
            onPick={(s) => setId(s?.id ?? null)} onClub={pickClub}
            label={`${plural(list.length, 'shot')}${mine ? ` with the ${clubName(mine.club)}` : ''}, seen from ${view === 'above' ? 'above' : view === 'behind' ? 'behind the tee' : 'the side'}`} />}
      <div className="pad">
        <div className="seg nx-views" role="group" aria-label="View">
          {VIEWS.map(([v, name]) => <button type="button" key={v} aria-pressed={view === v} onClick={() => setView(v)}>{name}</button>)}
        </div>
        <Reel shots={list} picked={shot} onPick={(s) => setId(s?.id ?? null)} mixed={!mine} order={data.map((d) => d.club)} />
        {shot ? <OneShot shot={shot} usual={data.find((d) => d.club === shot.club)!.profile} air={air} onClose={() => setId(null)} />
          : mine ? <OneClub shots={mine.shots} profile={mine.profile} air={air} open={metric} setOpen={setMetric} />
            : <AllClubs data={data} onClub={pickClub} />}
        {mine && !shot && all && <Sessions club={mine.club} air={air} />}
        {!all && session && (
          <section className="nx-foot">
            <h2>About this session</h2>
            <p className="muted">{[sessionKindLabel(session.kind), one?.report.score ? `${one.report.score.total} out of 100` : ''].filter(Boolean).join(', ')}. {air.altitudeFeet !== null ? airSay(air) : ''}</p>
            {notes.length > 0 && <ul className="muted">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
            <div className="nx-two">
              <button type="button" className="button" disabled={sharing} onClick={() => void share()}>{sharing ? 'Making it' : 'Share as a picture'}</button>
              <button type="button" className="button" onClick={() => deleteSession(session.id)}>Delete session</button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

const airSay = (air: Conditions): string => {
  const more = Math.round((carryFactor(air) - 1) * 1000) / 10;
  return `TrackMan was set to ${Math.round(air.altitudeFeet ?? 0).toLocaleString('en-US')} ft${air.temperatureF === null ? '' : ` and ${Math.round(air.temperatureF)}°F`}. ${Math.abs(more) < 0.5 ? 'That barely changes your distances.' : `Carries here are about ${Math.abs(more)}% ${more > 0 ? 'longer' : 'shorter'} than at sea level.`}`;
};

/** Every shot as a bar in the order it was hit. Drag along it to play them back. */
function Reel({ shots, picked, onPick, mixed, order }: { order: Club[]; shots: Shot[]; picked: Shot | null; onPick: (s: Shot | null) => void; mixed: boolean }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const held = useRef(false);
  if (shots.length < 2) return null;
  const top = Math.max(1, ...shots.map((s) => s.carry ?? 0));
  const at = picked ? shots.indexOf(picked) : -1;
  const w = width / shots.length;
  const go = (i: number) => onPick(shots[Math.max(0, Math.min(shots.length - 1, i))]!);
  const move = (e: PointerEvent) => { const x = e.clientX - ref.current!.getBoundingClientRect().left; go(Math.floor(x / w)); };
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); go(at + (e.key === 'ArrowRight' ? 1 : -1)); }
    if (e.key === 'Escape' && picked) { e.stopPropagation(); onPick(null); }
  };
  return (
    <div className="nx-reel">
      <div className="nx-bars" ref={ref} role="slider" tabIndex={0} aria-label="Shots in the order you hit them" aria-valuemin={0} aria-valuemax={shots.length} aria-valuenow={at + 1}
        aria-valuetext={picked ? `Shot ${at + 1}, ${clubName(picked.club)}, ${Math.round(picked.carry ?? 0)} yards` : 'No shot picked'} onKeyDown={keys}
        onPointerDown={(e) => { held.current = true; e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
        onPointerMove={(e) => { if (held.current) move(e); }} onPointerUp={() => { held.current = false; }} onPointerCancel={() => { held.current = false; }}>
        {width > 0 && <svg width={width} height="58" aria-hidden="true">
          {shots.map((s, i) => {
            const h = 6 + 46 * ((s.carry ?? 0) / top);
            return <rect key={s.id} className={`${good(s) ? '' : 'bad'}${mixed ? ` l${order.indexOf(s.club) % 3}` : ''}${i === at ? ' on' : picked ? ' back' : ''}`} x={i * w + Math.min(1.500, w * 0.15)} y={56 - h} width={Math.max(1.500, w - Math.min(3, w * 0.3))} height={h} rx={Math.min(3, w / 3)} />;
          })}
        </svg>}
      </div>
      <p className="sub">{picked ? `Shot ${at + 1} of ${shots.length}` : `Drag along the bars to play each shot back.${mixed ? '' : ' Outlined bars are bad strikes.'}`}</p>
    </div>
  );
}

function OneShot({ shot, usual, air, onClose }: { shot: Shot; usual: ClubProfile; air: Conditions; onClose: () => void }) {
  const bands = useMemo(() => bandsFor(usual, air), [usual, air]);
  return (
    <section aria-label="This shot">
      <div className="nx-head"><h2>{capital(clubName(shot.club))}{good(shot) ? '' : ', bad strike'}</h2><button type="button" className="link" onClick={onClose}>Back to all</button></div>
      <p>{story(shot)}</p>
      <div className="nx-tiles">
        {METRICS.map((m) => {
          const v = shot[m.key]; const d = v === null ? NaN : v - usual[m.key].median;
          const small = Math.abs(d) < 0.5 / 10 ** m.dp;
          return (
            <div key={m.key} className={inBand(v, bands[m.key]) === false ? 'nx-tile out' : 'nx-tile'}>
              <span>{m.label}</span><b>{show(m, v)}<small>{word(m, v)}</small></b>
              <em>{!Number.isFinite(d) ? '' : small ? 'your usual' : `${Math.abs(d).toLocaleString('en-US', { maximumFractionDigits: m.dp, minimumFractionDigits: m.dp })} ${m.words ? `more ${d < 0 ? m.words[0] : m.words[1]}` : d < 0 ? 'under usual' : 'over usual'}`}</em>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** What happened, in the order it happened: strike, start, curve, finish. */
export function story(s: Shot): string {
  const out: string[] = [];
  if (s.impactOffset !== null) out.push(Math.abs(s.impactOffset) <= 8 ? 'Middle of the face.' : `${Math.round(Math.abs(s.impactOffset))} mm toward the ${s.impactOffset > 0 ? 'toe' : 'heel'}.`);
  if (s.launchDirection !== null) {
    const d = s.launchDirection;
    const bend = s.side !== null && s.carry !== null ? s.side - Math.tan((d * Math.PI) / 180) * s.carry : 0;
    const f = s.faceToPath !== null && Math.sign(s.faceToPath) === Math.sign(bend) ? s.faceToPath : null;
    const start = Math.abs(d) < 1 ? 'Started on line' : `Started ${Math.abs(d).toFixed(0)}° ${d < 0 ? 'left' : 'right'}`;
    out.push(s.side === null || s.carry === null ? `${start}.` : `${start}${Math.abs(bend) < Math.max(3, (s.carry ?? 0) * 0.03) ? ' and flew straight' : `, then curved ${bend < 0 ? 'left' : 'right'}${f !== null && Math.abs(f) >= 1 ? ` because the face was ${f < 0 ? 'closed' : 'open'} to the path` : ''}`}.`);
  }
  if (s.side !== null && s.carry !== null) out.push(`Finished ${Math.round(Math.abs(s.side)) === 0 ? 'on the line' : `${Math.round(Math.abs(s.side))} ${s.side < 0 ? 'left' : 'right'}`} at ${Math.round(s.carry)}.`);
  return out.join(' ');
}

export function OneClub({ shots, profile: p, air, open, setOpen, bare = false }: { bare?: boolean; shots: Shot[]; profile: ClubProfile; air: Conditions; open: Key | null; setOpen: (k: Key | null) => void }) {
  const bands = useMemo(() => bandsFor(p, air), [p, air]);
  const bad = shots.filter((s) => !good(s)).length; const lost = strikeCost(shots);
  const on = METRICS.find((m) => m.key === open);
  return (
    <section aria-label={`${clubName(p.club)} numbers`}>
      {!bare && <><div className="nx-head"><h2>{capital(clubName(p.club))}</h2><span className="muted">{plural(shots.length, 'shot')}</span></div>
      <p>
        {bad === 0 ? 'No bad strikes.' : `${plural(bad, 'bad strike')}: ${badList(badStrikeKinds(shots))}.`}
        {lost?.toe ? ` Toward the toe you lose ${Math.round(lost.toe.lost)} yards.` : ''}{lost?.heel ? ` Toward the heel you lose ${Math.round(lost.heel.lost)} yards.` : ''}
      </p></>}
      <p className="sub">Typical good strike. The orange numbers are outside tour quality for your speed. Tap one to see every shot.</p>
      <div className="nx-tiles">
        {METRICS.map((m) => {
          const v = p[m.key].median; const b = bands[m.key];
          return (
            <button type="button" key={m.key} aria-expanded={open === m.key} className={inBand(v, b) === false ? 'nx-tile out' : 'nx-tile'} onClick={() => setOpen(open === m.key ? null : m.key)}>
              <span>{m.label}</span><b>{show(m, v)}<small>{word(m, v)}</small></b><Slide v={v} b={b} />
            </button>
          );
        })}
      </div>
      {on && <Dots m={on} shots={shots} band={bands[on.key]} />}
    </section>
  );
}

/** You against the ideal, small enough to sit in every tile. */
function Slide({ v, b }: { v: number; b: Band | undefined }) {
  if (!b || !Number.isFinite(v)) return <i className="nx-slide none" />;
  const hi = b.open ? Math.max(v, b.lo) + Math.abs(b.lo) * 0.06 : b.hi;
  const mid = (b.lo + hi) / 2; const room = Math.max((hi - b.lo) * 0.95, Math.abs(v - mid) * 1.15) || 1;
  const x = (n: number) => Math.max(3, Math.min(97, 50 + ((n - mid) / room) * 50));
  return <i className="nx-slide" aria-hidden="true"><i style={{ left: `${x(b.lo)}%`, right: `${100 - x(hi)}%` }} /><b style={{ left: `${x(v)}%` }} /></i>;
}

/** One number, shot after shot, with the ideal shaded behind it. */
export function Dots({ m, shots, band }: { m: Metric; shots: Shot[]; band: Band | undefined }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const list = shots.filter((s) => s[m.key] !== null && !s.flags.includes('implausible'));
  const fine = list.filter(good).map((s) => s[m.key]!);
  if (fine.length < 2) return <p className="muted" style={{ marginTop: 12 }}>There are not enough shots with this number.</p>;
  const mid = median(fine);
  const [lo, hi] = [Math.min(...fine, band ? Math.max(band.lo, mid - (Math.max(...fine) - Math.min(...fine)) * 2) : Infinity), Math.max(...fine, band && !band.open ? Math.min(band.hi, Math.max(...fine) + (Math.max(...fine) - Math.min(...fine))) : -Infinity)];
  const pad = (hi - lo) * 0.12 || 1; const H = 170;
  const y = (v: number) => 10 + (H - 20) * (1 - (Math.max(lo - pad, Math.min(hi + pad, v)) - lo + pad) / (hi - lo + 2 * pad));
  const x = (i: number) => 12 + (i / Math.max(1, list.length - 1)) * (width - 70);
  const inside = band ? fine.filter((v) => v >= band.lo && v <= band.hi).length : 0;
  return (
    <div className="panel nx-dots">
      <h3>{m.label}, shot by shot</h3>
      <p className="sub">{m.what}{band ? ` ${inside} of ${fine.length} good strikes were in the shaded range.` : ''}</p>
      <div ref={ref}>
        {width > 0 && <svg width={width} height={H} role="img" aria-label={`${m.label} for ${plural(list.length, 'shot')}, middle ${show(m, mid)}`}>
          {band && <rect className="zone" x="0" width={width - 50} y={band.open ? 0 : y(band.hi)} height={Math.max(2, y(band.lo) - (band.open ? 0 : y(band.hi)))} />}
          <path className="s-line" d={`M0 ${y(mid)}H${width - 50}`} />
          <text className="yard" x={width - 4} y={y(mid) + 5} textAnchor="end">{show(m, mid)}</text>
          {list.map((s, i) => <circle key={s.id} className={good(s) ? 'd-good' : 'd-bad'} cx={x(i)} cy={y(s[m.key]!)} r="4.500" />)}
        </svg>}
      </div>
    </div>
  );
}

/** The import at a glance: what each club did, side by side. */
export function AllClubs({ data, onClub, bare = false }: { bare?: boolean; data: { club: Club; shots: Shot[]; profile: ClubProfile }[]; onClub: (c: Club) => void }) {
  const reach = Math.max(10, ...data.map((d) => Math.abs(d.profile.side.median || 0) + (d.profile.side.mad || 0) * 1.3));
  const x = (v: number) => 50 + (Math.max(-reach, Math.min(reach, v)) / reach) * 48;
  return (
    <section aria-label="Every club">
      {!bare && <div className="nx-head"><h2>Club by club</h2></div>}
      <ul className="nx-clubs">
        {data.map(({ club, shots, profile: p }) => {
          const bad = shots.filter((s) => !good(s)).length; const side = p.side.median;
          return (
            <li key={club}>
              <button type="button" onClick={() => onClub(club)}>
                <b className="nx-code">{club}</b>
                <span className="nx-carry">{Number.isFinite(p.carry.median) ? Math.round(p.carry.median) : '–'}<small> yds</small></span>
                <span className="nx-where">
                  <i className="nx-lane" aria-hidden="true">{Number.isFinite(side) && <><i style={{ left: `${x(side - p.side.mad * 1.3)}%`, right: `${100 - x(side + p.side.mad * 1.3)}%` }} /><b style={{ left: `${x(side)}%` }} /></>}</i>
                  <small>{!Number.isFinite(side) ? 'No direction' : Math.abs(Math.round(side)) < 2 ? 'On line' : `${Math.abs(Math.round(side))} ${side < 0 ? 'left' : 'right'}`}, {plural(shots.length, 'shot')}{bad ? `, ${bad} bad` : ''}</small>
                </span>
                <Chevron />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="sub">The dash is the target line. Each bar is where most of that club&rsquo;s good strikes finished.</p>
    </section>
  );
}

function Sessions({ club, air }: { club: Club; air: Conditions }) {
  const { sessions } = useStore();
  const rows = useMemo(() => clubLog(sessions, club, air), [sessions, club, air]);
  if (rows.length < 2) return null;
  return (
    <section>
      <div className="nx-head"><h2>Session by session</h2></div>
      <table className="compare">
        <thead><tr><th>Date</th><th>Speed</th><th>Smash</th><th>Carry</th><th>Bad</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td>{shortDate(r.date)}</td><td>{num(r.speed, 0)}</td><td>{num(r.smash, 2)}</td><td>{num(r.carry, 0)}</td><td>{Math.round(r.bad)}%</td></tr>)}</tbody>
      </table>
    </section>
  );
}
