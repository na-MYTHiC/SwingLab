import { useMemo, useState } from 'react';
import {
  buildClubProfiles, missPattern, NO_CONDITIONS, tourRow, trackManIndices, type Club, type MissPattern, type ClubProfile, type ClubYardage, type Shot,
} from '@swinglab/core';
import { groupOf } from '../data.js';
import { capital, clubFor, clubName, idealsFor, missAdvice, sideways } from '../golf.js';
import { dayDate, num, plural } from '../format.js';
import { useNav } from '../nav.js';
import { useStore } from '../store.js';
import { Bar, Gauge, Shield } from './game-bits.js';
import { Flying, longest } from './Scene.js';
import { Face, Pattern, Range, plottable } from './Field.js';

const FLAG = 'swinglab.flag';

/** The bag, lying where it lands, and a flag to ask it questions with. */
export function Clubs() {
  const { bag, zone, ranks } = useStore();
  const { open } = useNav();
  const book = useMemo(() => bag.clubs.flatMap((c) => (c.yardage ? [c.yardage] : [])), [bag]);
  const groups = useMemo(
    () => bag.clubs.map((c) => groupOf(c.club, c.shots, c.profile, c.yardage?.typical ?? null)),
    [bag],
  );
  const [flag, setFlag] = useState(() => {
    try { return Number(localStorage.getItem(FLAG)) || 150; } catch { return 150; }
  });
  const put = (yards: number) => {
    const v = Math.min(300, Math.max(40, Math.round(yards)));
    setFlag(v);
    try { localStorage.setItem(FLAG, String(v)); } catch { /* back to 150 next time */ }
  };
  const answer = clubFor(flag, book);

  return (
    <div className="view">
      <header className="top pad"><h1>Clubs</h1></header>
      <div className="split">
        <div className="side">
          {groups.length > 0 && (
            <Range
              groups={groups} height={Math.round(Math.min(400, window.innerHeight * 0.46))}
              onClub={(club) => open({ name: 'club', club, sessionId: null })}
              {...(answer ? { flag, onFlag: put } : {})}
            />
          )}
          {answer && (
            <section aria-label="Which club?" className="pad" style={{ paddingTop: 14 }}>
              <div className="panel">
                <div className="ask">
                  <button type="button" className="step" onClick={() => put(flag - 5)} aria-label="5 yards shorter">&minus;</button>
                  <output aria-live="polite">{flag} <small>yards</small></output>
                  <button type="button" className="step" onClick={() => put(flag + 5)} aria-label="5 yards longer">+</button>
                </div>
                <p className="answer" aria-live="polite">{answer}</p>
              </div>
            </section>
          )}
        </div>
        <div className="pad">
          {bag.clubs.length > 0 && (
            <section className="section">
              <h2>Your bag</h2>
              <ul className="cards">
                {bag.clubs.map((c) => {
                  const rank = ranks.get(c.club)!;
                  return (
                    <li key={c.club}>
                      <button type="button" className="club-card" onClick={() => open({ name: 'club', club: c.club, sessionId: null })}>
                        <span className="club-card-top">
                          <span className="title">{capital(clubName(c.club))}</span>
                          <Shield rank={rank} />
                        </span>
                        <span className="big">{c.yardage ? c.yardage.typical : '–'}<small> yds</small></span>
                        <Bar value={rank.progress} />
                        <span className="sub">{rank.tier === 'Unranked' ? rank.why : rank.next ? `${rank.tier}, ${Math.round(rank.progress * 100)}% to ${rank.next}` : 'Tour standard'}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="sub" style={{ marginTop: 10 }}>Rank is how tight and how straight, for that distance.</p>
            </section>
          )}
          {bag.clubs.length === 0 && bag.partial.length === 0 && (
            <section className="lead">
              <h1>No clubs yet.</h1>
              <p>TrackMan did not record which club you were hitting. Pick the club on the bay screen and it will show up here.</p>
            </section>
          )}
          {bag.partial.length > 0 && (
            <p className="note">
              {capital(list(bag.partial.map(clubName)))} {bag.partial.length === 1 ? 'has' : 'have'} only been hit to set
              distances, so there is no full number yet.
            </p>
          )}
          {zone.cells.length > 0 && (
            <section className="section panel">
              <h2>When you aim at a distance</h2>
              <p style={{ marginBlock: 8 }}>
                {Math.abs(Math.round(zone.overallBias)) < 2 ? 'You are on the number' : `You usually finish ${plural(Math.abs(Math.round(zone.overallBias)), 'yard')} ${zone.overallBias < 0 ? 'short' : 'long'}`}, over {plural(zone.shots, 'shot')} at set targets.
                {zone.overallBias <= -4 ? ' Take more club than you think.' : ''}
              </p>
              <details>
                <summary>Each distance</summary>
                <ul className="rows">
                  {zone.cells.map((c) => (
                    <li key={`${c.club}${c.target}`} className="row">
                      <span className="grow"><span className="title">{c.target} yards</span><span className="sub">{capital(clubName(c.club))}, {plural(c.shots, 'shot')}</span></span>
                      <span>{Math.round(c.bias) === 0 ? 'on it' : `${Math.abs(Math.round(c.bias))} ${c.bias < 0 ? 'short' : 'long'}`}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

const list = (names: string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** One club: its pattern, any shot in it, and what the numbers were. */
export function ClubPage({ club, sessionId }: { club: Club; sessionId: string | null }) {
  const { bag, readOf, latest, ranks } = useStore();
  const [picked, setPicked] = useState<string | null>(null);

  const source = useMemo((): { shots: Shot[]; profile: ClubProfile | undefined; yardage: ClubYardage | null; note: string } | null => {
    if (sessionId === null) {
      const c = bag.clubs.find((x) => x.club === club);
      return c ? { ...c, note: `${plural(c.shots.length, 'shot')} from your recent sessions` } : null;
    }
    const r = readOf(sessionId);
    if (!r) return null;
    const shots = r.session.shots.filter((s) => s.club === club);
    return {
      shots, profile: r.report.profiles.find((p) => p.club === club) ?? buildClubProfiles(shots)[0],
      yardage: r.report.yardageBook.clubs.find((y) => y.club === club) ?? null,
      note: `${plural(shots.length, 'shot')} on ${dayDate(r.session.startedAt)}`,
    };
  }, [bag, readOf, club, sessionId]);
  if (!source) return null;

  const { shots, profile: p, yardage: y } = source;
  const drawn = shots.filter(plottable);
  const flights = [{ shots: drawn, hot: true }];
  const shot = shots.find((s) => s.id === picked) ?? null;
  const group = { ...groupOf(club, shots, p, null), focus: false };
  const o = group.outline;
  const misses = missPattern(shots);
  const tm = trackManIndices(shots.filter((s) => s.flags.length === 0));
  const air = (sessionId ? readOf(sessionId) : latest)?.report.conditions ?? NO_CONDITIONS;
  const ideals = p && p.shotCount >= 5 ? idealsFor(p, air) : [];
  const bad = ideals.filter((i) => i.you < i.lo || i.you > i.hi).length;
  const rank = sessionId === null ? ranks.get(club) : undefined;
  const pga = tourRow(club, 'pga');
  const lpga = tourRow(club, 'lpga');

  return (
    <div className="split">
      <div className="side">
        {drawn.length > 0 && <Flying close height={240} target={Math.round(y?.typical ?? longest(drawn))} groups={flights} label={`${plural(drawn.length, 'shot')} in flight, seen from behind the tee`} />}
        <Pattern group={group} picked={picked} onPick={setPicked} height={380} />
        <div className="pad" style={{ minHeight: 84, paddingTop: 12 }} aria-live="polite">
          {shot ? (
            <p>
              <strong>{num(shot.carry ?? NaN, 0)} yards, {shot.side === null ? 'no direction' : sideways(shot.side)}.</strong>{' '}
              {shotLine(shot)}
            </p>
          ) : drawn.length > 0 && (
            <p>
              {o && !group.around ? `About 8 in 10 good strikes land in a patch ${Math.round(o.width)} yards wide and ${Math.round(o.depth)} deep. ` : ''}
              <span className="muted">Tap a ball to see that shot.</span>
            </p>
          )}
        </div>
      </div>
      <div className="pad">
        <div className="row" style={{ paddingTop: 4 }}>
          {rank && <Shield rank={rank} size={46} />}
          <span className="grow">
            {rank && <span className="title">{rank.tier}{rank.next && rank.tier !== 'Unranked' ? `, ${Math.round(rank.progress * 100)}% to ${rank.next}` : ''}</span>}
            <span className="sub">{source.note}</span>
          </span>
        </div>
        {y && (
          <section className="panel" style={{ marginTop: 6 }}>
            <dl className="facts">
              <Fact label="Normally" value={y.typical} unit="yds" />
              <Fact label="8 in 10 good ones beat" value={y.plays} unit="yds" />
              <Fact label="At its best" value={y.flushed} unit="yds" />
            </dl>
            <p style={{ marginTop: 14 }}>
              {y.aimSide === 'straight' || Math.round(Math.abs(y.aimYards)) < 1
                ? 'Most finish around the line, so aim straight.'
                : `Most finish ${Math.round(Math.abs(y.aimYards))} ${y.aimSide === 'left' ? 'right' : 'left'}, so aim ${Math.round(Math.abs(y.aimYards))} ${y.aimSide}.`}
              {y.missSide !== 'straight' && y.missYards >= 4 ? ` Watch for the odd one ${y.missYards} ${y.missSide} of that.` : ''}
            </p>
          </section>
        )}
        {misses && <Misses m={misses} club={club} />}
        {ideals.length > 0 && (
          <section className="section">
            <h2>You against the ideal</h2>
            <p className="muted">
              {bad === 0 ? 'Every number is where it should be.' : `${capital(plural(bad, 'number'))} outside the ideal, worst first.`}
              {Number.isFinite(p!.clubSpeed.median) && (pga || lpga) ? ` Set for your ${Math.round(p!.clubSpeed.median)} mph swing.` : ''}
            </p>
            <div className="panel" style={{ paddingBlock: 4 }}>
              {ideals.slice(0, 4).map((i) => <Gauge {...i} key={i.key} />)}
              {ideals.length > 4 && (
                <details>
                  <summary>{plural(ideals.length - 4, 'more number')}</summary>
                  {ideals.slice(4).map((i) => <Gauge {...i} key={i.key} />)}
                </details>
              )}
            </div>
          </section>
        )}
        {(pga || lpga) && p && (
          <section className="section">
            <details>
              <summary>You next to the tours</summary>
              <div className="table-wrap" role="region" aria-label="You next to the tours" tabIndex={0}>
                <table>
                  <thead><tr><th>Average</th><th>You</th><th>PGA</th><th>LPGA</th></tr></thead>
                  <tbody>
                    {([
                      ['Club speed', p.clubSpeed.median, 'clubSpeed', 0], ['Smash', p.smashFactor.median, 'smashFactor', 2],
                      ['Attack', p.attackAngle.median, 'attackAngle', 1], ['Launch', p.launchAngle.median, 'launchAngle', 1],
                      ['Spin', p.spinRate.median, 'spinRate', 0], ['Carry', p.carry.median, 'carry', 0],
                    ] as const).map(([name, you, key, dp]) => (
                      <tr key={key}><td>{name}</td><td>{num(you, dp)}</td><td>{pga ? num(pga[key], dp) : '–'}</td><td>{lpga ? num(lpga[key], dp) : '–'}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="sub" style={{ marginTop: 10 }}>TrackMan tour averages, 2023 season, released May 2024. Your ideals above are these moved to your swing speed{club === 'Dr' ? ', except launch and spin, which come from its driver optimizer' : ''}.</p>
            </details>
          </section>
        )}
        <section className="section">
          <h2>Where you strike it</h2>
          {shots.filter((s) => s.impactOffset !== null).length >= 3
            ? <Face shots={shots} club={club} />
            : <p className="muted">TrackMan did not record strike location for enough of these.</p>}
        </section>
        {p && (
          <section className="section">
            <h2>Typical numbers</h2>
            <dl className="facts panel">
              <Fact label="Club speed" value={p.clubSpeed.median} dp={1} unit="mph" />
              <Fact label="Ball speed" value={p.ballSpeed.median} dp={1} unit="mph" />
              <Fact label="Smash" value={p.smashFactor.median} dp={2} />
              <Fact label="Launch" value={p.launchAngle.median} dp={1} unit="°" />
              <Fact label="Spin" value={p.spinRate.median} unit="rpm" />
              <Fact label="Attack" value={p.attackAngle.median} dp={1} unit="°" sign />
              <Fact label="Path" value={p.clubPath.median} dp={1} unit="°" sign />
              <Fact label="Face to path" value={p.faceToPath.median} dp={1} unit="°" sign />
              <Fact label="TrackMan smash" value={tm.smashIndex ?? NaN} unit="%" />
            </dl>
          </section>
        )}
        <section className="section">
          <details>
            <summary>Every shot</summary>
            <div className="table-wrap" role="region" aria-label="Every shot" tabIndex={0}>
              <table>
                <thead><tr><th>Carry</th><th>Side</th><th>Ball</th><th>Spin</th><th>Smash</th></tr></thead>
                <tbody>
                  {shots.map((s) => (
                    <tr key={s.id} aria-selected={s.id === picked}>
                      <td>
                        {num(s.carry ?? NaN, 0)}
                        {(s.flags.includes('mishit') || s.flags.includes('unusable')) && <span className="muted"> bad strike</span>}
                        {s.flags.includes('partial') && <span className="muted"> soft swing</span>}
                        {s.flags.includes('implausible') && <span className="muted"> misread</span>}
                      </td>
                      <td>{s.side === null ? '–' : sideways(s.side)}</td>
                      <td>{num(s.ballSpeed ?? NaN, 0)}</td>
                      <td>{num(s.spinRate ?? NaN, 0)}</td>
                      <td>{num(s.smashFactor ?? NaN, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
      </div>
    </div>
  );
}

/** Bad strikes and off-line good ones, side by side but never added together. */
function Misses({ m, club }: { m: MissPattern; club: Club }) {
  const rows: [string, number, number][] = [
    ['Bad strikes', m.bad, m.total],
    ['Good ones that missed right', m.right, m.good],
    ['Good ones that missed left', m.left, m.good],
    ...(m.short !== null && m.long !== null
      ? [['Good ones that came up short', m.short, m.good], ['Good ones that went long', m.long, m.good]] as [string, number, number][] : []),
  ];
  const advice = missAdvice(m, club);
  return (
    <section className="section">
      <h2>How you miss</h2>
      <div className="panel">
        <p>{m.on} of {m.good} good strikes finished on target, inside {m.window} yards either way.</p>
        <ul className="misses">
          {rows.filter(([, n], i) => i === 0 || n > 0).map(([label, n, of]) => (
            <li key={label}>
              <span>{label}</span><strong>{Math.round((n / of) * 100)}%<span className="sub">{n} of {of}</span></strong>
              <Bar value={n / of} tone={n === 0 ? 'quiet' : 'accent'} />
            </li>
          ))}
        </ul>
        {advice.map((a) => <p key={a} style={{ marginTop: 12 }}>{a}</p>)}
        <p className="sub" style={{ marginTop: 12 }}>Bad strikes count here and nowhere else. Your distances, spin and the rest use good strikes only, wherever they finish.</p>
      </div>
    </section>
  );
}

function shotLine(s: Shot): string {
  const bits: string[] = [];
  if (s.ballSpeed !== null) bits.push(`Ball ${num(s.ballSpeed, 0)} mph`);
  if (s.launchAngle !== null) bits.push(`launch ${num(s.launchAngle, 0)}°`);
  if (s.spinRate !== null) bits.push(`spin ${num(s.spinRate, 0)}`);
  if (s.faceToPath !== null) {
    const v = Math.round(s.faceToPath * 10) / 10;
    bits.push(v === 0 ? 'face square to path' : `face ${Math.abs(v)}° ${v > 0 ? 'open' : 'closed'} to path`);
  }
  return bits.length > 0 ? `${capital(bits.join(', '))}.` : '';
}

function Fact({ label, value, unit = '', dp = 0, sign = false }: { label: string; value: number; unit?: string; dp?: number; sign?: boolean }) {
  if (!Number.isFinite(value)) return null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>{sign && value > 0 ? '+' : ''}{num(value, dp)}{unit === '°' ? '°' : unit && <small> {unit}</small>}</dd>
    </div>
  );
}
