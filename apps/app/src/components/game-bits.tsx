import type { ReactNode } from 'react';
import type { Achievement } from '@swinglab/core';
import type { Career, ClubRank, Quest, Tier } from '../game.js';

/** A ring that fills. The number inside is real text, so it is read out as one. */
export function Ring({ value, size = 64, width = 7, children, tone = 'accent' }: {
  value: number; size?: number; width?: number; children?: ReactNode; tone?: string;
}) {
  const r = (size - width) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className={`ring ${tone}`} style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={width} />
        <circle
          className="ring-fill" cx={size / 2} cy={size / 2} r={r} strokeWidth={width} strokeLinecap="round"
          strokeDasharray={`${Math.max(0, Math.min(1, value)) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <span className="ring-in">{children}</span>
    </span>
  );
}

export function Bar({ value, tone = 'accent' }: { value: number; tone?: string }) {
  return <span className={`meter ${tone}`} aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} /></span>;
}

export function LevelStrip({ career, onClick }: { career: Career; onClick?: () => void }) {
  const body = (
    <>
      <Ring value={career.into / career.need} size={52} width={5}><b>{career.level}</b></Ring>
      <span className="grow">
        <span className="title">{career.title}</span>
        <span className="sub">{career.need - career.into} XP to level {career.level + 1}</span>
      </span>
      {career.weeks > 0 && (
        <span className={career.safe ? 'flame' : 'flame cold'}>
          <svg width="20" height="24" viewBox="0 0 20 24" aria-hidden="true"><path d="M10.6 1c.6 3.6-1 5.4-2.7 7.3C6 10.500 4 12.700 4 15.800 4 19.800 6.900 23 10.400 23S17 20.100 17 16.200c0-3-1.500-5.200-2.900-6.700-.2 1.700-.8 2.700-1.800 3.300C12.700 8.700 13 4 10.600 1z" /></svg>
          <b>{career.weeks}</b><span className="sr-only"> week run</span>
        </span>
      )}
    </>
  );
  return onClick
    ? <button type="button" className="level-strip" onClick={onClick}>{body}</button>
    : <div className="level-strip">{body}</div>;
}

const TIER_CLASS: Record<Tier, string> = { Unranked: 'none', Bronze: 'bronze', Silver: 'silver', Gold: 'gold', Tour: 'tour' };

const PIPS: Record<Tier, number> = { Unranked: 0, Bronze: 1, Silver: 2, Gold: 3, Tour: 3 };

/** A club's rank, as stripes: one for each step, and filled in at Tour. */
export function Shield({ rank, size = 40 }: { rank: ClubRank; size?: number }) {
  return (
    <svg className={`shield ${TIER_CLASS[rank.tier]}`} width={size} height={size * 1.14} viewBox="0 0 40 46" aria-hidden="true">
      <path className="shield-edge" d="M20 1l18 6v17c0 10.500-7.500 17.500-18 21C9.500 41.500 2 34.500 2 24V7z" />
      {[0, 1, 2].map((i) => (
        <path key={i} className={i < PIPS[rank.tier] ? 'pip on' : 'pip'} d={`M11 ${32 - i * 8}l9-5 9 5v-5l-9-5-9 5z`} />
      ))}
    </svg>
  );
}

export function Medal({ tier, earned, size = 58, progress = 0 }: { tier: Achievement['tier']; earned: boolean; size?: number; progress?: number }) {
  return (
    <span className={`medal ${earned ? tier : 'locked'}`} style={{ width: size, height: size }}>
      {earned ? (
        <svg viewBox="0 0 58 58" width={size} height={size} aria-hidden="true">
          <path className="medal-edge" d="M29 2l8 5.200 9.500.5 2.600 9.100 7 6.500-3.300 8.900 1.500 9.400-8.200 4.800-4.400 8.400-9.500-.8L29 58l-8.200-4-9.500.8-4.400-8.400-8.200-4.800 1.500-9.400L-3 23.300l7-6.500 2.600-9.100L16 7.200z" transform="translate(2.900 .6) scale(.9)" />
          <circle className="medal-face" cx="29" cy="28" r="18" />
          <path className="medal-tick" d="M21 28.500l5.500 5.500L37.500 22.500" />
        </svg>
      ) : <Ring value={progress} size={size - 6} width={5} tone="quiet"><b>{Math.min(99, Math.round(progress * 100))}</b></Ring>}
    </span>
  );
}

export function QuestList({ quests }: { quests: Quest[] }) {
  return (
    <ul className="quests">
      {quests.map((q) => (
        <li key={q.id} className={q.done ? 'done' : undefined}>
          <span className="quest-top">
            <span className="title">{q.title}</span>
            {q.done ? <span className="pill good">Done</span> : q.xp > 0 && <span className="pill">+{q.xp} XP</span>}
          </span>
          <span className="sub">{q.detail}</span>
          <Bar value={q.progress} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Where a number sits against its ideal.
 *
 * The band is the ideal for this player's own speed; the marker is them. It
 * answers "is this bad?" before anybody has read a figure.
 */
export function Gauge({ label, you, lo, hi, unit, dp, note, spread = false }: {
  label: string; you: number; lo: number; hi: number; unit: string; dp: number; note?: string | undefined; spread?: boolean;
}) {
  const room = Math.max(hi - lo, Math.abs(you - (lo + hi) / 2)) * 1.25 || 1;
  const mid = (lo + hi) / 2;
  // A spread cannot be less than nothing, so its scale starts at zero.
  const min = spread ? 0 : mid - room;
  const span = spread ? Math.max(hi, you) * 1.25 || 1 : room * 2;
  const at = (v: number) => Math.max(1.5, Math.min(98.5, ((v - min) / span) * 100));
  const inside = you >= lo && you <= hi;
  const near = !inside && Math.min(Math.abs(you - lo), Math.abs(you - hi)) <= (hi - lo) * 0.5;
  const tone = inside ? 'good' : near ? 'caution' : 'bad';
  const show = (v: number) => `${v.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
  const u = unit === '°' || unit === '%' ? unit : unit && ` ${unit}`;
  return (
    <div className={`gauge ${tone}`}>
      <div className="gauge-top">
        <span className="title">{label}</span>
        <span className="gauge-you">{show(you)}<small>{u}</small></span>
      </div>
      <div className="gauge-line" aria-hidden="true">
        <span className="gauge-ideal" style={{ left: `${at(lo)}%`, right: `${100 - at(hi)}%` }} />
        <span className="gauge-mark" style={{ left: `${at(you)}%` }} />
      </div>
      <p className="sub">
        {label === 'Middle of your pattern' && !inside ? `${show(Math.abs(you))}${u} ${you < 0 ? 'left' : 'right'}. Aim to be within ${show(hi)}${u} of the target line.` : <>{inside ? 'Ideal' : you < lo ? `${show(lo - you)}${u} under` : `${show(you - hi)}${u} over`}. {spread ? <>Aim for {show(hi)}{u} or less.</> : <>Aim for {show(lo)} to {show(hi)}{u}.</>}{note ? ` ${note}` : ''}</>}
      </p>
    </div>
  );
}
