import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { Club, Shot } from '@swinglab/core';
import { clubName } from '../golf.js';

/**
 * The range from above, to scale.
 *
 * One number of pixels per yard, both ways. A pattern drawn wide because the
 * screen is wide would be a lie about the only thing this picture is for. The
 * mown stripes are ten yards deep, so distance is something you see on the
 * grass before you read it off the edge.
 */

export interface Group {
  club: Club;
  shots: Shot[];
  /** Where about 8 in 10 land: full width and depth in yards, and its centre. */
  outline: { centreCarry: number; centreSide: number; width: number; depth: number } | null;
  /** The number written beside the club. */
  plays: number | null;
  focus?: boolean;
  /** Played to different distances, so draw the misses around one flag. */
  around?: boolean;
}

/** How far up the picture a ball goes: its carry, or its miss. */
const up = (g: Group, s: Shot): number => (g.around ? s.carry! - s.targetDistance! : s.carry!);
const balls = (g: Group): Shot[] =>
  g.shots.filter((s) => plottable(s) && (!g.around || s.targetDistance !== null));

export const plottable = (s: Shot): boolean =>
  s.carry !== null && s.side !== null && s.carry > 0
  && !s.flags.includes('unusable') && !s.flags.includes('implausible');

const STRIPE = 10;

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

interface Frame {
  width: number; height: number; s: number; far: number; x0: number;
  minX?: number; maxX?: number;
}
const X = (f: Frame, side: number) =>
  Math.min(f.maxX ?? Infinity, Math.max(f.minX ?? -Infinity, f.x0 + side * f.s));
const Y = (f: Frame, carry: number) => (f.far - carry) * f.s;

function Turf({ f, every, around = false }: { f: Frame; every: number; around?: boolean }) {
  const near = f.far - f.height / f.s;
  const stripes: number[] = [];
  for (let y = Math.floor(near / STRIPE) * STRIPE; y < f.far; y += STRIPE) {
    if ((y / STRIPE) % 2 === 0) stripes.push(y);
  }
  const marks: number[] = [];
  for (let y = Math.ceil(near / every) * every; y < f.far; y += every) {
    const py = Y(f, y);
    if ((around ? y !== 0 : y > 0) && py > 16 && py < f.height - 8) marks.push(y);
  }
  return (
    <>
      {stripes.map((y) => (
        <rect key={y} className="stripe" x={0} width={f.width} y={Y(f, y + STRIPE)} height={STRIPE * f.s} />
      ))}
      {marks.map((y) => (
        <text key={y} className="yard" x={f.width - 10} y={Y(f, y) + 5} textAnchor="end">
          {around ? `${Math.abs(y)} ${y > 0 ? 'long' : 'short'}` : y}
        </text>
      ))}
    </>
  );
}

function Balls({ f, g, r, picked }: { f: Frame; g: Group; r: number; picked?: string | null }) {
  return (
    <g className={g.focus ? 'focus' : undefined}>
      {g.outline && (
        <ellipse
          className="outline"
          cx={X(f, g.outline.centreSide)} cy={Y(f, g.outline.centreCarry)}
          rx={(g.outline.width / 2) * f.s} ry={(g.outline.depth / 2) * f.s}
        />
      )}
      {balls(g).map((s) => (
        <circle
          key={s.id}
          className={`shot${s.flags.includes('mishit') || s.flags.includes('partial') ? ' odd' : ''}${picked === s.id ? ' picked' : ''}`}
          cx={X(f, s.side!)} cy={Y(f, up(g, s))} r={picked === s.id ? r + 3 : r}
        />
      ))}
    </g>
  );
}

/** Everything a group needs on screen, in yards. */
function bounds(groups: Group[]) {
  let near = Infinity; let far = -Infinity; let left = 0; let right = 0;
  for (const g of groups) {
    if (g.around) { near = Math.min(near, 0); far = Math.max(far, 0); }
    for (const s of balls(g)) {
      near = Math.min(near, up(g, s)); far = Math.max(far, up(g, s));
      left = Math.min(left, s.side!); right = Math.max(right, s.side!);
    }
    if (g.outline) {
      near = Math.min(near, g.outline.centreCarry - g.outline.depth / 2);
      far = Math.max(far, g.outline.centreCarry + g.outline.depth / 2);
      left = Math.min(left, g.outline.centreSide - g.outline.width / 2);
      right = Math.max(right, g.outline.centreSide + g.outline.width / 2);
    }
  }
  return { near, far, left, right };
}

/** One club, close enough to see every ball. */
export function Pattern({
  group, height = 380, picked = null, onPick,
}: {
  group: Group;
  height?: number;
  picked?: string | null;
  onPick?: (id: string | null) => void;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const b = bounds([group]);
  const count = balls(group).length;
  if (count === 0) return null;

  // Room for the yardages at the right edge and air around the pattern.
  const roomX = Math.max(120, width - 84);
  const roomY = height - 52;
  const s = Math.max(0.5, Math.min(
    9,
    roomX / Math.max(16, b.right - b.left),
    roomY / Math.max(16, b.far - b.near),
  ));
  const f: Frame = {
    width, height, s,
    far: (b.far + b.near) / 2 + height / 2 / s,
    x0: 20 + roomX / 2 - ((b.left + b.right) / 2) * s,
  };
  const every = [10, 20, 50].find((e) => e * s >= 34) ?? 50;

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    if (!onPick) return;
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left; const py = e.clientY - box.top;
    let best: { id: string; d: number } | null = null;
    for (const shot of balls(group)) {
      const d = Math.hypot(X(f, shot.side!) - px, Y(f, up(group, shot)) - py);
      if (d < 36 && (!best || d < best.d)) best = { id: shot.id, d };
    }
    onPick(best?.id ?? null);
  };

  const o = group.outline;
  return (
    <div className="field" ref={ref}>
      {width > 0 && (
        <svg
          viewBox={`0 0 ${width} ${height}`} height={height} role="img" onPointerUp={pick}
          aria-label={
            (group.around
              ? `${count} ${clubName(group.club)} shots drawn around their targets`
              : `${count} ${clubName(group.club)} shots from above, landing between ${Math.round(b.near)} and ${Math.round(b.far)} yards`)
            + (o ? `. About 8 in 10 land in an area ${Math.round(o.width)} yards wide and ${Math.round(o.depth)} deep.` : '.')
          }
        >
          <Turf f={f} every={every} around={group.around} />
          <line className="target" x1={X(f, 0)} x2={X(f, 0)} y1={0} y2={height} />
          {group.around && (
            <path className="flag" d={`M ${X(f, 0) - 1.5} ${Y(f, 0)} v -34 h 3 l 22 8 l -22 8 v 18 z`} />
          )}
          <Balls f={f} g={group} r={6} picked={picked} />
        </svg>
      )}
    </div>
  );
}

/** Push labels apart until none touch, keeping their order. */
export function spread(ys: number[], gap: number, min: number, max: number): number[] {
  const out = [...ys];
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.max(out[i]!, i === 0 ? min : out[i - 1]! + gap);
  }
  for (let i = out.length - 1; i >= 0; i--) {
    out[i] = Math.min(out[i]!, i === out.length - 1 ? max : out[i + 1]! - gap);
  }
  return out;
}

/** Every club on one range, with a flag you can put at any distance. */
export function Range({
  groups, onClub, flag, onFlag, height: want = 440,
}: {
  groups: Group[];
  onClub: (club: Club) => void;
  flag?: number;
  onFlag?: (yards: number) => void;
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const drag = useRef(false);
  // Dots only: on a full bag the outlines overlap into porridge. A club worked
  // to set distances has no one place it lands, so it stays off this picture.
  const shown = groups.filter((g) => !g.around && g.shots.some(plottable)).map((g) => ({ ...g, outline: null }));
  const LABEL = 26;
  // A full bag needs a taller field, not smaller words.
  const height = Math.max(want, shown.length * (LABEL + 6) + 60);
  const b = bounds(shown);
  // One shank must not shrink the whole field; the wildest balls sit at its edge.
  const sides = shown.flatMap((g) => balls(g).map((x) => x.side!)).sort((p, q) => p - q);
  if (sides.length >= 20) {
    b.left = Math.min(0, sides[Math.floor(sides.length * 0.04)]!);
    b.right = Math.max(0, sides[Math.ceil(sides.length * 0.96) - 1]!);
  }
  const labelW = 118;
  const near = Math.min(b.near, flag ?? b.near) - 14;
  const far = Math.max(b.far, flag ?? b.far) + 14;
  const s = Math.max(0.4, Math.min(5, height / (far - near), (width - labelW - 48) / Math.max(20, b.right - b.left)));
  const f: Frame = {
    width, height, s, minX: labelW + 6, maxX: width - 8,
    far: (far + near) / 2 + height / 2 / s,
    x0: labelW + (width - labelW - 48) / 2 - ((b.left + b.right) / 2) * s,
  };

  const sorted = [...shown].sort((a, z) => at(z) - at(a));
  const labels = spread(sorted.map((g) => Y(f, at(g))), LABEL, 20, height - 14);

  const move = (e: PointerEvent<SVGRectElement>) => {
    if (!drag.current || !onFlag) return;
    const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
    const yards = f.far - (e.clientY - box.top) / f.s;
    onFlag(yards);
  };

  return (
    <div className="field" ref={ref}>
      {width > 0 && (
        <svg viewBox={`0 0 ${width} ${height}`} height={height} role="group" aria-label="Your clubs on the range, drawn to scale">
          <Turf f={f} every={50} />
          <line className="target" x1={X(f, 0)} x2={X(f, 0)} y1={0} y2={height} />
          {[...sorted].sort((a, z) => Number(a.focus ?? 0) - Number(z.focus ?? 0)).map((g) => (
            <g key={g.club} className="club" onClick={() => onClub(g.club)}>
              <Balls f={f} g={g} r={shown.length > 7 ? 3 : 4} />
            </g>
          ))}
          {sorted.map((g, i) => {
            const y = labels[i]!;
            const true_ = Y(f, at(g));
            const moved = Math.abs(true_ - y) > 8;
            return (
              <g
                key={g.club} className="club" role="button" tabIndex={0}
                aria-label={`${clubName(g.club)}${g.plays !== null ? `, plays ${Math.round(g.plays)} yards` : ''}`}
                onClick={() => onClub(g.club)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClub(g.club); } }}
              >
                <rect x={0} y={y - LABEL / 2} width={labelW} height={LABEL} fill="transparent" />
                <text className="name" x={20} y={y + 7}>
                  {g.club}
                  {g.plays !== null && <tspan className="plays" x={62}>{Math.round(g.plays)}</tspan>}
                </text>
                {moved && (
                  <line className="leader" x1={labelW - 14} y1={y} x2={labelW + 2} y2={true_} />
                )}
              </g>
            );
          })}
          {flag !== undefined && onFlag && (
            <g aria-hidden="true">
              <line className="pin" x1={labelW} x2={width - 58} y1={Y(f, flag)} y2={Y(f, flag)} />
              <path className="flag" d={`M ${width - 58} ${Y(f, flag)} v -30 l 26 9 l -26 9 z`} />
              <rect
                className="grip" x={width - 92} y={Y(f, flag) - 34} width={92} height={56} fill="transparent"
                onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); }}
                onPointerMove={move}
                onPointerUp={() => { drag.current = false; }}
                onPointerCancel={() => { drag.current = false; }}
              />
            </g>
          )}
        </svg>
      )}
    </div>
  );
}

const at = (g: Group): number =>
  g.plays ?? g.outline?.centreCarry ?? g.shots.find(plottable)?.carry ?? 0;

/** A landing patch small enough to lead a row, the way a cover leads one. */
export function Thumb({ groups, size = 64 }: { groups: Group[]; size?: number }) {
  const b = bounds(groups);
  if (!Number.isFinite(b.near)) return <div className="thumb field" style={{ width: size, height: size }} aria-hidden="true" />;
  const s = Math.min(4, (size - 10) / Math.max(12, b.far - b.near), (size - 10) / Math.max(12, b.right - b.left));
  const f: Frame = {
    width: size, height: size, s,
    far: (b.far + b.near) / 2 + size / 2 / s,
    x0: size / 2 - ((b.left + b.right) / 2) * s,
  };
  const near = f.far - size / s;
  const step = STRIPE * s >= 5 ? STRIPE : 50;
  const stripes: number[] = [];
  for (let y = Math.floor(near / step) * step; y < f.far; y += step) if ((y / step) % 2 === 0) stripes.push(y);
  return (
    <div className="thumb field" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox={`0 0 ${size} ${size}`} height={size}>
        {stripes.map((y) => <rect key={y} className="stripe" x={0} width={size} y={Y(f, y + step)} height={step * s} />)}
        {groups.map((g) => (
          <g key={g.club} className={g.focus ? 'focus' : undefined}>
            {balls(g).map((shot) => (
              <circle key={shot.id} className="shot" style={{ strokeWidth: 0.75 }} cx={X(f, shot.side!)} cy={Y(f, up(g, shot))} r={2.4} />
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}

/** Where on the club the ball was struck, looking at the face. */
export function Face({ shots, club }: { shots: Shot[]; club: Club }) {
  const hits = shots.filter((s) => s.impactOffset !== null && Math.abs(s.impactOffset) < 60);
  if (hits.length < 3) return null;
  const wood = club === 'Dr' || club.endsWith('w');
  // Seen from in front, a right-handed club has its toe on the left.
  const outline = wood
    ? 'M14 66 C8 36 40 14 96 14 C150 14 186 34 186 60 C186 90 150 104 96 104 C46 104 20 92 14 66 Z'
    : 'M36 110 C18 104 12 40 26 22 C32 13 42 12 52 16 L146 54 C156 57 160 50 161 40 L164 4 L184 5 L183 86 C183 102 176 110 160 110 Z';
  const cy = wood ? 60 : 73;
  return (
    <figure className="face">
      <svg
        viewBox="0 0 200 116" role="img"
        aria-label={`${hits.length} strikes on the ${clubName(club)} face, average ${Math.abs(Math.round(hits.reduce((a, s) => a + s.impactOffset!, 0) / hits.length))} millimetres towards the ${hits.reduce((a, s) => a + s.impactOffset!, 0) > 0 ? 'toe' : 'heel'}`}
      >
        <path className="face-shape" d={outline} />
        {!wood && <path className="face-lines" d="M62 48h50M62 58h76M62 68h80M62 78h80M62 88h80M62 98h80" />}
        <path className="face-mid" d={`M100 ${cy - 9} v18 M91 ${cy} h18`} />
        <g className="focus">
          {hits.map((s) => (
            <circle key={s.id} className="shot" r="3.4" cx={100 - s.impactOffset! * 1.7} cy={cy - Math.max(-22, Math.min(22, s.impactHeight ?? 0)) * 1.5} />
          ))}
        </g>
      </svg>
      <figcaption><span>Toe</span><span>Heel</span></figcaption>
    </figure>
  );
}

/** The strike, small: where the balls met the face around its middle. */
export function StrikeThumb({ shots, size = 64 }: { shots: Shot[]; size?: number }) {
  const hits = shots.filter((s) => s.impactOffset !== null);
  const c = size / 2;
  const at_ = (mm: number) => Math.max(-c + 5, Math.min(c - 5, mm * 1.15));
  return (
    <div className="thumb field" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox={`0 0 ${size} ${size}`} height={size}>
        <rect className="stripe" width={size} height={size} />
        <path className="face-lines" d={[14, 23, 32, 41, 50].map((y) => `M8 ${y}h${size - 16}`).join(' ')} />
        <path className="face-mid" d={`M${c} ${c - 7}v14M${c - 7} ${c}h14`} />
        {hits.map((s) => (
          <circle key={s.id} className="shot" style={{ strokeWidth: 0.75 }} r={2.4} cx={c - at_(s.impactOffset!)} cy={c - at_(s.impactHeight ?? 0)} />
        ))}
      </svg>
    </div>
  );
}
