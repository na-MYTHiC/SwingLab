import { useMemo, useState } from 'react';
import {
  buildClubProfiles, GREEN_RADIUS_YDS, missPattern, NO_CONDITIONS, type Club, type MissPattern, type ClubProfile, type ClubYardage, type Shot,
} from '@swinglab/core';
import { groupOf } from '../data.js';
import { capital, clubFor, clubName, idealsFor, missAdvice, sideways } from '../golf.js';
import { badList, clubLog, FAIRWAY, goodSwing, holds, landing, strikeCost, strikeTests, tourLines, type LogRow } from '../coach.js';
import { dayDate, num, plural, shortDate } from '../format.js';
import { useNav } from '../nav.js';
import { useStore } from '../store.js';
import { GearPanel } from './Gear.js';
import { bent, IRONS, lieFit } from '../gear.js';
import { Bar, Gauge, Shield } from './game-bits.js';
import { Flying, longest } from './Scene.js';
import { DriverTable, TourTable, tourSay } from './Tour.js';
import { Face, Pattern, Range, plottable } from './Field.js';

const FLAG = 'swinglab.flag';

/** The bag, lying where it lands, and a flag to ask it questions with. */
export function Clubs() {
  const { course: bag, place, setPlace, zone, ranks } = useStore();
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
              {bag.clubs.some((c) => IRONS.includes(c.club)) && <GearPanel />}
              {place && (
                <>
                  <div className="seg" role="group" aria-label="Distances for">
                    <button type="button" aria-pressed={place === 'bay'} onClick={() => setPlace('bay')}>As TrackMan showed</button>
                    <button type="button" aria-pressed={place === 'sea'} onClick={() => setPlace('sea')}>At sea level</button>
                  </div>
                  <p className="sub" style={{ marginBlock: 8 }}>Your bay is set to different air than a sea-level course, so the same swing goes a different distance there.</p>
                </>
              )}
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
  const { course: bag, sessions, readOf, ranks, gear } = useStore();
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
  const air = sessionId ? readOf(sessionId)?.report.conditions ?? NO_CONDITIONS : bag.air;
  const ideals = p && p.shotCount >= 5 ? idealsFor(p, air) : [];
  const rank = sessionId === null ? ranks.get(club) : undefined;
  const tour = p && p.shotCount >= 5 ? tourLines(p, air) : [];
  // Launch, spin, smash and attack are in the tour table; this is the rest.
  const control = tour.length > 0 ? ideals.filter((i) => !tour.some((l) => l.key === i.key)) : ideals;
  const bad = control.filter((i) => i.you < i.lo || i.you > i.hi).length;
  const lie = p ? lieFit(club, shots.flatMap((s) => (s.flags.length === 0 && s.dynamicLie !== null ? [s.dynamicLie] : [])), p.carry.median, gear) : '';
  const best = goodSwing(shots);
  const hold = group.around ? null : holds(shots, club, GREEN_RADIUS_YDS);
  const lands = p ? landing(p) : '';
  const cost = strikeCost(shots);
  const log = sessionId === null ? clubLog(sessions, club, air) : [];

  return (
    <div className="split">
      <div className="side">
        {drawn.length > 0 && <Flying close height={240} target={Math.round(y?.typical ?? longest(drawn))} groups={flights} label={`${plural(drawn.length, 'shot')} in flight, seen from behind the tee`} />}
        <Pattern group={group} picked={picked} onPick={setPicked} height={380}
          zone={!hold || !p ? undefined : hold.tee ? { half: FAIRWAY / 2, carry: 0 } : { radius: GREEN_RADIUS_YDS, carry: p.carry.median }}
        />
        <div className="pad" style={{ minHeight: 84, paddingTop: 12 }} aria-live="polite">
          {shot ? (
            <p>
              <strong>{num(shot.carry ?? NaN, 0)} yards, {shot.side === null ? 'no direction' : sideways(shot.side)}.</strong>{' '}
              {shotLine(shot)}
            </p>
          ) : drawn.length > 0 && (
            <p>
              {o && !group.around ? `About 8 in 10 good strikes land in a patch ${Math.round(o.width)} yards wide and ${Math.round(o.depth)} deep. ` : ''}
              {hold && <>The shaded {hold.tee ? 'strip is an ordinary fairway' : 'circle is an ordinary green'}. </>}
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
        {(hold || lands) && (
          <section className="panel panel-gap">
            <h2>On the course</h2>
            {hold && <p style={{ marginTop: 8 }}>
              Aimed at the middle, {hold.now} of {hold.of} good strikes would {hold.tee ? 'find an ordinary fairway' : 'land on an ordinary green'}.
              {hold.aimed - hold.now >= Math.max(2, hold.of * 0.05) && Math.abs(hold.move) >= 3
                ? ` Aim ${Math.abs(hold.move)} yards ${hold.move > 0 ? 'right' : 'left'} of it and the same swings give you ${hold.aimed}.` : ''}
            </p>}
            {lands && <p style={{ marginTop: 8 }}>{lands}</p>}
          </section>
        )}
        {tour.length > 0 && (
          <section className="section">
            <h2>You against the tour</h2>
            <p style={{ marginBottom: 10 }}>{tourSay(tour)}</p>
            <div className="panel"><TourTable lines={tour} /></div>
            <p className="sub" style={{ marginTop: 10 }}>
              &ldquo;At your speed&rdquo; is tour quality for how fast you swing now{p?.loft ? ` and your ${p.loft}° of loft` : ''}{club === 'Dr' ? ', using TrackMan\u2019s driver optimizer' : ''}. PGA is TrackMan&rsquo;s tour average, 2023 season{air.raw ? ', with carry moved to the air your numbers are in' : ''}.
              {!gear && IRONS.includes(club) ? ' If your irons have strong lofts, set them under Clubs, or low spin will look like a fault.' : ''}
            </p>
          </section>
        )}
        {club === 'Dr' && p && p.ballSpeed.n >= 5 && (
          <section className="section">
            <h2>You against other golfers</h2>
            <DriverTable profile={p} />
            <p className="sub" style={{ marginTop: 10 }}>TrackMan&rsquo;s averages by handicap, in order of ball speed. It ranks your speed and strike, not your scoring.</p>
          </section>
        )}
        {best && (
          <section className="section panel">
            <h2>When you get it right</h2>
            <p style={{ marginTop: 8 }}>
              On {best.n} of {best.of} swings the face was square to the path and the ball came off the middle.
              Those finished about {plural(Math.round(best.offLine), 'yard')} off line. Your other good strikes finished about {Math.round(best.restOffLine)}.
            </p>
            {best.offLine < best.restOffLine - 1 && <p className="muted" style={{ marginTop: 8 }}>That swing is already yours. The job is to make it more often than {Math.round((best.n / best.of) * 100)}% of the time.</p>}
          </section>
        )}
        {misses && <Misses m={misses} club={club} />}
        {control.length > 0 && (
          <section className="section">
            <h2>Control</h2>
            <p className="muted">
              {bad === 0 ? 'Every number is where it should be.' : `${capital(plural(bad, 'number'))} outside the ideal, worst first.`}
            </p>
            <div className="panel" style={{ paddingBlock: 4 }}>
              {control.slice(0, 4).map((i) => <Gauge {...i} key={i.key} />)}
              {control.length > 4 && (
                <details>
                  <summary>{plural(control.length - 4, 'more number')}</summary>
                  {control.slice(4).map((i) => <Gauge {...i} key={i.key} />)}
                </details>
              )}
            </div>
          </section>
        )}
        <section className="section">
          <h2>Where you strike it</h2>
          {shots.filter((s) => s.impactOffset !== null).length >= 3
            ? (
              <>
                <Face shots={shots} club={club} />
                {cost && (
                  <p style={{ marginTop: 10 }}>
                    At the same club speed, your good strikes {[
                      cost.toe && `toward the toe carry ${plural(Math.round(cost.toe.lost), 'yard')} less`,
                      cost.heel && `toward the heel carry ${plural(Math.round(cost.heel.lost), 'yard')} less`,
                    ].filter(Boolean).join(' and those ')} than your middle ones.
                  </p>
                )}
                {strikeTests(club) && <p className="sub" style={{ marginTop: 8 }}>{strikeTests(club)}</p>}
              </>
            )
            : <p className="muted">TrackMan did not record strike location for enough of these.</p>}
        </section>
        {lie && (
          <section className="section panel">
            <h2>Does the lie fit?</h2>
            <p style={{ marginTop: 8 }}>{lie}</p>
            <p className="sub" style={{ marginTop: 8 }}>Built lie assumes a standard set, {gear ? bent(gear.upright) : ''}.</p>
          </section>
        )}
        {p && tour.length === 0 && (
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
            </dl>
          </section>
        )}
        {log.length > 1 && <Log rows={log} />}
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

/** Session by session, the sheet a coach would keep. */
function Log({ rows }: { rows: LogRow[] }) {
  const cols: [string, keyof LogRow, number][] = [
    ['Speed', 'speed', 0], ['Smash', 'smash', 2], ['Bad %', 'bad', 0], ['Strike ±', 'strike', 0], ['Face ±', 'face', 1], ['Carry', 'carry', 0], ['Side ±', 'side', 0],
  ];
  return (
    <section className="section">
      <h2>Session by session</h2>
      <div className="table-wrap panel" role="region" aria-label="Session by session" tabIndex={0}>
        <table>
          <thead><tr><th>Date</th>{cols.map(([name]) => <th key={name}>{name}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}><td>{shortDate(r.date)}</td>{cols.map(([name, key, dp]) => <td key={name}>{num(r[key] as number, dp)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sub" style={{ marginTop: 10 }}>Oldest first. &plusmn; is how much it moves from shot to shot, so lower is better: strike in mm, face to path in degrees, side in yards.</p>
    </section>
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
        {m.bad > 0 && <p style={{ marginTop: 12 }}>Bad ones: {badList(m.kinds)}.</p>}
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
