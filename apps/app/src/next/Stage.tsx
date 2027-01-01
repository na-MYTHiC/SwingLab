import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { Club, Shot } from '@swinglab/core';
import { plottable, spread, useWidth, type Group } from '../components/Field.js';

/**
 * One stage, three cameras.
 *
 * Every shot is a real flight in yards: across, out and up. A camera only turns
 * those into places on the glass, so changing the view or the club is the same
 * picture moving rather than a new one appearing, and nobody loses their shot.
 */
export type View = 'above' | 'behind' | 'side';
export interface Lane extends Group { tag: string }

type Point = [number, number];
type Camera = (side: number, out: number, high: number) => Point;
const STEPS = 20;
const still = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where the ball is, `t` of the way through its flight. */
export function flightAt(s: Shot, t: number): [number, number, number] {
  const carry = s.carry!; const side = s.side!;
  const top = s.apexHeight !== null && s.apexHeight > 5 ? s.apexHeight / 3 : carry * 0.17;
  const start = s.launchDirection !== null && Math.abs(s.launchDirection) < 30
    ? Math.tan((s.launchDirection * Math.PI) / 180) * carry : side;
  const h = t < 0.6 ? 1 - ((0.6 - t) / 0.6) ** 2 : 1 - ((t - 0.6) / 0.4) ** 2;
  return [side * t + (start - side) * t * (1 - t), carry * t, top * h];
}

function box(lanes: Lane[], club: Club | null) {
  const on = lanes.filter((l) => club === null || l.club === club);
  let near = Infinity; let far = 60; let wide = 12; let top = 15;
  for (const s of on.flatMap((l) => l.shots).filter(plottable)) {
    near = Math.min(near, s.carry!); far = Math.max(far, s.carry!); wide = Math.max(wide, Math.abs(s.side!));
    top = Math.max(top, (s.apexHeight ?? s.carry! * 0.5) / 3);
  }
  for (const { outline: o } of on) if (o) {
    near = Math.min(near, o.centreCarry - o.depth / 2); far = Math.max(far, o.centreCarry + o.depth / 2);
    wide = Math.max(wide, Math.abs(o.centreSide) + o.width / 2);
  }
  return { near: Number.isFinite(near) ? near : 0, far, wide, top };
}

function camera(view: View, w: number, h: number, b: ReturnType<typeof box>, zoomed: boolean): Camera {
  if (view === 'side') {
    const s = (w - 44) / (b.far * 1.04);
    const up = Math.min(2.2 * s, (h - 92) / b.top);
    return (_, out, high) => [16 + out * s, h - 40 - high * up];
  }
  if (view === 'behind') {
    const back = b.far * 0.22; const lift = b.far * 0.15; const f = h * 1.55;
    const horizon = Math.min(h * 0.6, 34 + ((b.top - lift) * f) / (b.far * 0.6 + back));
    return (side, out, high) => { const d = Math.max(1, out + back); return [w / 2 + (side * f) / d, horizon + ((lift - high) * f) / d]; };
  }
  // From above, to scale, near enough to fill the glass with whatever is chosen.
  const from = zoomed ? Math.max(0, b.near - 8) : 0;
  const s = Math.min((h - 70) / Math.max(24, b.far - from), (w / 2 - 26) / b.wide, 8);
  const mid = zoomed ? (b.far + from) / 2 : b.far / 2;
  return (side, out) => [w / 2 + side * s, h / 2 + 4 + (mid - out) * s];
}

const line = (pts: Point[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');

/** Runs from 0 to 1 whenever `key` changes. */
function useRun(key: unknown, ms: number): number {
  const [run, setRun] = useState({ key, t: 1 });
  const now = run.key === key ? run.t : 0;
  useEffect(() => {
    if (still()) { setRun({ key, t: 1 }); return; }
    let id = 0; const from = performance.now();
    const step = (at: number) => {
      const t = Math.max(0, Math.min(1, (at - from) / ms));
      setRun({ key, t });
      if (t < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    // A hidden page gets no frames; it must not come back with half a picture.
    const late = window.setTimeout(() => setRun({ key, t: 1 }), ms + 400);
    return () => { cancelAnimationFrame(id); clearTimeout(late); };
  }, [key, ms]);
  return now;
}

export function Stage({ lanes, club, view, height, picked, onPick, onClub, label, fly = false }: {
  lanes: Lane[]; club: Club | null; view: View; height: number;
  picked: Shot | null; onPick?: (s: Shot | null) => void; onClub?: (c: Club) => void; label: string;
  /** Send the shots off one after another instead of showing them landed. */
  fly?: boolean;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const key = `${view} ${club ?? ''} ${width} ${lanes.map((l) => `${l.club}${l.shots.length}${l.shots[0]?.id}${l.shots[0]?.carry}`).join()}`;
  const next = useMemo(() => camera(view, width || 1, height, box(lanes, club), club !== null), [key, height]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = useRun(key, 520);
  const was = useRef(next); const shown = useRef(next);
  if (shown.current !== next) { was.current = shown.current; shown.current = next; }
  const e = 1 - (1 - t) ** 3;
  const at: Camera = (a, b, c) => {
    const to = next(a, b, c);
    if (e >= 1) return to;
    const from = was.current(a, b, c);
    return [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e];
  };
  const air = useRun(fly ? `fly ${club ?? ''} ${width > 0}` : '', 2400);
  const flown = useRun(picked?.id ?? '', 1300);

  const b = box(lanes, club);
  const step = b.far - (club && view === 'above' ? b.near : 0) > 90 ? 50 : 20;
  const marks: number[] = [];
  for (let y = step; y <= b.far * 1.1; y += step) marks.push(y);
  const lit = lanes.filter((l) => club === null || l.club === club);
  const dim = lanes.filter((l) => club !== null && l.club !== club);
  const path = (s: Shot, end = 1) => line(Array.from({ length: STEPS + 1 }, (_, i) => at(...flightAt(s, (i / STEPS) * end))));
  const ring = (l: Lane) => {
    const o = l.outline!;
    return `${line(Array.from({ length: 40 }, (_, i) => {
      const a = (i / 40) * 2 * Math.PI;
      return at(o.centreSide + Math.cos(a) * o.width / 2, o.centreCarry + Math.sin(a) * o.depth / 2, 0);
    }))}Z`;
  };

  const tap = (ev: PointerEvent<SVGSVGElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const [x, y] = [ev.clientX - r.left, ev.clientY - r.top];
    let best: { s: Shot; d: number } | null = null;
    for (const s of lit.flatMap((l) => l.shots).filter(plottable)) {
      const [sx, sy] = at(s.side!, s.carry!, 0);
      const d = Math.hypot(sx - x, sy - y);
      if (d < 30 && (!best || d < best.d)) best = { s, d };
    }
    onPick?.(best?.s ?? null);
  };

  // Each club's name sits beside its own pattern, pushed apart where two meet.
  const tags = lit.length > 1 || view !== 'above' ? lit.flatMap((l) => {
    const s = l.shots.filter((x) => plottable(x) && x.flags.length === 0);
    if (s.length === 0) return [];
    const mid = (v: number[]) => [...v].sort((p, q) => p - q)[v.length >> 1]!;
    const out = mid(s.map((x) => x.carry!)); const y = at(0, out, 0)[1];
    const x = view === 'side' ? at(0, out, 0)[0] : at(Math.max(...s.map((q) => q.side!)), out, 0)[0] + 30;
    return [{ l, out, x: Math.max(30, Math.min(width - 62, x)), y }];
  }).sort((p, q) => (view === 'side' ? p.x - q.x : p.y - q.y)) : [];
  const ys = spread(tags.map((g) => g.y), 25, 20, height - 20);
  const xs = spread(tags.map((g) => g.x), 47, 26, width - 30);

  return (
    <div className="stage" ref={ref} style={{ height }}>
      {width > 0 && (
        <svg viewBox={`0 0 ${width} ${height}`} height={height} role="img" aria-label={label} onPointerUp={tap}>
          {marks.map((y, n) => {
            const [a, z] = view === 'side' ? [at(0, y, 0), at(0, y, 3)] : [at(-b.wide * 3 - 60, y, 0), at(b.wide * 3 + 60, y, 0)];
            const ty = view === 'side' ? height - 14 : at(0, y, 0)[1] - 4;
            return ty > 12 && (
              <g key={y}>
                <path className="s-mark" d={line([a, z])} />
                <text className="yard" x={view === 'side' ? a[0] : width - 10} y={ty} textAnchor={view === 'side' ? 'middle' : 'end'}>{view === 'behind' && n + 1 < marks.length && at(0, y, 0)[1] - at(0, marks[n + 1]!, 0)[1] < 17 && n % 2 === marks.length % 2 ? '' : y}</text>
              </g>
            );
          })}
          <path className="s-line" d={line([at(0, 0, 0), at(0, b.far * 1.25, 0)])} />
          {dim.map((l) => <g key={l.club} className="s-dim">{l.shots.filter(plottable).map((s) => { const [x, y] = at(s.side!, s.carry!, 0); return <circle key={s.id} cx={x} cy={y} r="2.5" />; })}</g>)}
          {lit.map((l, k) => (
            <g key={l.club} className={club === null ? `s-lane l${lanes.indexOf(l) % 3}` : 's-lane on'}>
              {l.outline && view !== 'side' && <path className="s-ring" d={ring(l)} />}
              {l.shots.filter(plottable).slice(-60).map((s, i, all) => {
                const mine = fly ? Math.max(0, Math.min(1, air * 2.2 - 1.2 * ((i + k / lit.length) / all.length))) : 1;
                if (mine === 0) return null;
                const [x, y] = at(...flightAt(s, mine));
                return (
                  <g key={s.id} className={`${s.flags.length ? 's-bad' : ''}${picked ? ' back' : ''}`}>
                    {view !== 'above' && <path className="s-fly" d={path(s, mine)} />}
                    <circle cx={x} cy={y} r="4.6" />
                  </g>
                );
              })}
            </g>
          ))}
          {tags.map((g, i) => {
            const [x, y] = view === 'side' ? [xs[i]!, 22] : [g.x, ys[i]!];
            return (
              <g key={g.l.club} className={`s-tag${club === null ? ` l${lanes.indexOf(g.l) % 3}` : ' on'}`} onPointerUp={(ev) => { if (onClub) { ev.stopPropagation(); onClub(g.l.club); } }}>
                <rect x={x - 21} y={y - 12} width="42" height="23" rx="7" />
                <text x={x} y={y + 5} textAnchor="middle">{g.l.tag}</text>
              </g>
            );
          })}
          {picked && plottable(picked) && (() => {
            const [x, y] = at(...flightAt(picked, flown)); const [gx, gy] = at(picked.side! * flown, picked.carry! * flown, 0);
            return (
              <g className="s-hero">
                <path className="s-shade" d={line([at(0, 0, 0), [gx, gy]])} />
                <path className="s-trail" d={path(picked, flown)} />
                <circle cx={x} cy={y} r="7.500" />
              </g>
            );
          })()}
        </svg>
      )}
    </div>
  );
}
