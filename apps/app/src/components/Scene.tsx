import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import type { Shot } from '@swinglab/core';
import { useNav } from '../nav.js';
import { plottable, useWidth } from './Field.js';

/**
 * The range as you remember it: from behind the ball, with the flights drawn in.
 *
 * Every arc is a real shot. It leaves on the measured start line, reaches the
 * measured height and comes down where the ball came down; only the curve
 * between is filled in. Distances along the ground are in true perspective.
 */

export interface Flights { shots: Shot[]; hot: boolean; label?: string; carry?: number }

const STEPS = 22;

export function Scene({ groups, height, target, still = false, close = false, label }: {
  groups: Flights[];
  height: number;
  /** Where the green stands, in yards. */
  target: number;
  still?: boolean;
  /** Nothing sits over the sky, so stand nearer and use the whole picture. */
  close?: boolean;
  label: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const view = useMemo(() => {
    // The camera sits higher and further back for longer clubs, so a wedge and a
    // driver both land in the same part of the picture.
    const far = Math.max(60, target);
    const back = far * 0.22;
    const up = far * 0.15;
    const f = height * (close ? 2 : 1.42);
    // Drop the horizon for high flights, or a wedge leaves through the roof.
    const peaks = groups.flatMap((g) => g.shots.filter(plottable).map((s) => {
      const high = s.apexHeight !== null && s.apexHeight > 5 ? s.apexHeight / 3 : s.carry! * 0.17;
      return ((high - up) * f) / (s.carry! * 0.6 + back);
    }));
    const horizon = Math.min(height * 0.52, Math.max(height * (close ? 0.2 : 0.36), (close ? 22 : 86) + Math.max(0, ...peaks)));
    const at = (side: number, out: number, high = 0): [number, number] => {
      const d = Math.max(1, out + back);
      return [width / 2 + (side * f) / d, horizon + ((up - high) * f) / d];
    };
    return { far, horizon, f, back, at };
  }, [width, height, target, groups, close]);

  const { at, far, horizon } = view;
  const p = (v: [number, number]) => `${v[0].toFixed(1)} ${v[1].toFixed(1)}`;

  const path = (s: Shot): string => {
    const carry = s.carry!;
    const side = s.side!;
    const top = s.apexHeight !== null && s.apexHeight > 5 ? s.apexHeight / 3 : carry * 0.17;
    const start = s.launchDirection !== null && Math.abs(s.launchDirection) < 30
      ? Math.tan((s.launchDirection * Math.PI) / 180) * carry : side;
    const bend = start - side;
    let d = '';
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      // Highest about six tenths of the way out, as real flights are.
      const h = t < 0.6 ? 1 - ((0.6 - t) / 0.6) ** 2 : 1 - ((t - 0.6) / 0.4) ** 2;
      d += `${i ? 'L' : 'M'}${p(at(side * t + bend * t * (1 - t), carry * t, top * h))}`;
    }
    return d;
  };

  // Mown bands, ten yards at a time, closing up towards the horizon.
  const bands: string[] = [];
  const end = far * 1.9;
  for (let y = -Math.floor(view.back * 0.6 / 10) * 10; y < end; y += 20) {
    const near = at(0, y)[1];
    const next = at(0, y + 10)[1];
    bands.push(`M0 ${near.toFixed(1)}H${width}V${next.toFixed(1)}H0Z`);
  }
  const lane = 17;
  const fairway = `M${p(at(-lane, -view.back * 0.7))}L${p(at(-lane, end))}L${p(at(lane, end))}L${p(at(lane, -view.back * 0.7))}Z`;
  const step = far > 170 ? 50 : 25;
  const signs: number[] = [];
  let lastY = Infinity;
  for (let y = Math.ceil((far * 0.45) / step) * step; y <= far * 1.4; y += step) {
    const sy = at(0, y)[1];
    if (lastY - sy < 24) continue;
    signs.push(y);
    lastY = sy;
  }

  const [gx, gy] = at(0, target);
  const rx = at(14, target)[0] - gx;
  const ry = Math.max(3, (at(0, target - 13)[1] - at(0, target + 13)[1]) / 2);

  return (
    <div className="scene" ref={ref} style={{ height }}>
      {width > 0 && (
        <svg viewBox={`0 0 ${width} ${height}`} height={height} role="img" aria-label={label}>
          <defs>
            <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="sky-top" /><stop offset="1" className="sky-low" />
            </linearGradient>
            <linearGradient id="turf" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="turf-far" /><stop offset="1" className="turf-near" />
            </linearGradient>
          </defs>
          <rect width={width} height={horizon + 1} fill="url(#sky)" />
          <path className="hills" d={hills(width, horizon, 26, 3)} />
          <path className="trees" d={hills(width, horizon, 13, 11)} />
          <rect y={horizon} width={width} height={height - horizon} fill="url(#turf)" />
          <path className="band" d={bands.join('')} />
          <path className="fairway" d={fairway} />
          {signs.map((y) => {
            const [sx, sy] = at(-lane - far * 0.17, y);
            const size = Math.max(15, Math.min(20, (view.f / (y + view.back)) * 6.5));
            return sx > 14 && (
              <g key={y} className="sign">
                <rect x={sx - size * 1.05} y={sy - size * 1.7} width={size * 2.1} height={size * 1.25} rx="2.5" />
                <text x={sx} y={sy - size * 0.76} fontSize={size} textAnchor="middle">{y}</text>
              </g>
            );
          })}
          <ellipse className="green" cx={gx} cy={gy} rx={rx} ry={ry} />
          <path className="pole" d={`M${gx} ${gy}v${-Math.max(26, height * 0.09)}`} />
          <path className="pennant" d={`M${gx} ${gy - Math.max(26, height * 0.09)}l15 5-15 6z`} />
          {[...groups].sort((a, b) => Number(a.hot) - Number(b.hot)).map((g, k) => (
            <g key={k} className={g.hot ? 'flights hot' : 'flights'}>
              {g.shots.filter(plottable).slice(-40).map((s, i) => (
                <path
                  key={s.id} d={path(s)} pathLength={1}
                  className={`flight${s.flags.includes('mishit') || s.flags.includes('partial') ? ' poor' : ''}${still ? '' : ' fly'}`}
                  style={still ? undefined : { animationDelay: `${Math.min(1300, i * 65)}ms` }}
                />
              ))}
              {g.shots.filter(plottable).slice(-40).map((s, i) => {
                const [x, y] = at(s.side!, s.carry!);
                return <circle key={s.id} className={still ? 'spot' : 'spot land'} cx={x} cy={y} r={g.hot ? 3.4 : 2.4} style={still ? undefined : { animationDelay: `${900 + Math.min(1300, i * 65)}ms` }} />;
              })}
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

/**
 * The scene, played every time it comes into view, with a button to play it again.
 *
 * Pages open on top of one another, and one underneath stays mounted. Playing on
 * arrival alone meant Today's shots flew behind the results page and were down
 * before it closed.
 */
export function Flying({ level, ...scene }: ComponentProps<typeof Scene> & {
  /** How many pages are open when this one is on top. Leave out inside a page. */
  level?: number;
}) {
  const { pages } = useNav();
  const [mine] = useState(level ?? pages.length);
  const covered = pages.length > mine;
  const [play, setPlay] = useState(0);
  const again = () => setPlay((n) => n + 1);
  const was = useRef(covered);
  useEffect(() => {
    if (was.current && !covered) again();
    was.current = covered;
  }, [covered]);
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') again(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  return (
    <div className="flying">
      <Scene key={play} {...scene} />
      <button type="button" className="replay" onClick={again} aria-label="Play the shots again">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.600-5.900M4 4v4.500h4.500" /></svg>
      </button>
    </div>
  );
}

/** Where to stand the green when no club's distance is known. */
export const longest = (shots: { carry: number | null }[]) => Math.max(60, ...shots.map((s) => s.carry ?? 0)) * 0.9;

/** A tree line that is the same every time, whatever the width. */
function hills(width: number, base: number, tall: number, rough: number): string {
  let d = `M0 ${base + 1}`;
  for (let x = 0; x <= width + 8; x += 8) {
    const h = tall * (0.5 + 0.28 * Math.sin(x * 0.013 + tall) + 0.22 * Math.sin(x * 0.041 + rough)) + rough * 0.35 * Math.abs(Math.sin(x * 0.37 * rough));
    d += `L${x} ${(base - h).toFixed(1)}`;
  }
  return `${d}L${width + 8} ${base + 1}Z`;
}
