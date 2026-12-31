import type { Club } from '@swinglab/core';
import { bent, gearFor, IRONS, SETS } from '../gear.js';
import { capital, clubName } from '../golf.js';
import { useStore } from '../store.js';

/** Which irons these are, so a strong 7-iron is not judged as a tour player's. */
export function GearPanel() {
  const { gear, setGear } = useStore();
  const bend = (c: Club, by: number) => gear && setGear({ ...gear, lofts: { ...gear.lofts, [c]: Math.max(15, Math.min(56, (gear.lofts[c] ?? 30) + by)) } });
  const lean = (by: number) => gear && setGear({ ...gear, upright: Math.max(-6, Math.min(6, gear.upright + by)) });
  return (
    <section className="panel gear" aria-label="Your irons">
      <details>
        <summary>
          <span className="grow">Your irons<span className="sub">{gear ? `${gear.set}, ${bent(gear.upright)}` : 'Not set. Strong lofts change your targets.'}</span></span>
        </summary>
        <label className="pick">
          <span>Set</span>
          <select value={gear?.set ?? ''} onChange={(e) => setGear(gearFor(e.target.value, gear?.upright))}>
            <option value="">Not set</option>
            {SETS.map((k) => (
              <optgroup key={k.kind} label={k.kind}>{Object.keys(k.sets).map((n) => <option key={n}>{n}</option>)}</optgroup>
            ))}
          </select>
        </label>
        {gear && (
          <>
            <div className="bend">
              <span className="grow">Lie</span>
              <button type="button" className="step" onClick={() => lean(-1)} aria-label="Lie one degree flatter">&minus;</button>
              <output aria-live="polite">{bent(gear.upright)}</output>
              <button type="button" className="step" onClick={() => lean(1)} aria-label="Lie one degree more upright">+</button>
            </div>
            <details>
              <summary>Lofts</summary>
              {IRONS.map((c) => (
                <div className="bend" key={c}>
                  <span className="grow">{capital(clubName(c))}</span>
                  <button type="button" className="step" onClick={() => bend(c, -0.5)} aria-label={`${clubName(c)} half a degree stronger`}>&minus;</button>
                  <output aria-live="polite">{gear.lofts[c]}°</output>
                  <button type="button" className="step" onClick={() => bend(c, 0.5)} aria-label={`${clubName(c)} half a degree weaker`}>+</button>
                </div>
              ))}
            </details>
          </>
        )}
        <p className="sub" style={{ marginTop: 10 }}>
          Launch, spin, smash and carry targets follow your lofts. If yours were bent, change them here. Longer or shorter shafts need no setting, because your club speed is already measured.
        </p>
      </details>
    </section>
  );
}
