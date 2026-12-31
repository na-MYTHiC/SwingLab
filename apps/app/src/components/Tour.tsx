import { gapSay, standing, type TourLine } from '../coach.js';

const show = (l: TourLine, v: number | null) => (v === null ? '–'
  : v.toLocaleString('en-US', { minimumFractionDigits: l.dp, maximumFractionDigits: l.dp }));

/** You, tour quality at your speed, and the PGA Tour average, side by side. */
export function TourTable({ lines }: { lines: TourLine[] }) {
  return (
    <table className="compare">
      <thead><tr><th><span className="sr-only">Measurement</span></th><th>You</th><th>At your speed</th><th>PGA</th></tr></thead>
      <tbody>
        {lines.map((l) => (
          <tr key={l.key}>
            <td>{l.label}{l.unit && l.unit !== '°' && <small> {l.unit}</small>}</td>
            <td className={l.yours === null ? undefined : l.there ? 'hit' : 'miss'}>
              {show(l, l.you)}
              {l.yours !== null && <span className="sr-only">{l.there ? ', where it should be' : ', off'}</span>}
            </td>
            <td>{show(l, l.yours)}</td>
            <td>{show(l, l.pga)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What is already there, what is furthest off, and how much is only speed. */
export function tourSay(lines: TourLine[]): string {
  const s = standing(lines);
  if (s.all === 0) return '';
  const names = s.there.map((l) => l.label.toLowerCase());
  const list = names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const good = s.there.length === s.all ? 'On your good strikes, every number is tour quality for your speed.'
    : names.length ? `On your good strikes, already tour quality for your speed: ${list}.` : '';
  const gap = s.speed?.pga ? s.speed.pga - s.speed.you : 0;
  const speed = gap >= 2 ? ` The PGA average swings it ${Math.round(gap)} mph faster.`
    : gap <= -2 ? ` You swing it ${Math.round(-gap)} mph faster than the PGA average.` : s.speed?.pga ? ' You swing it about as fast as the PGA average.' : '';
  return `${good}${s.worst ? ` Furthest off: ${gapSay(s.worst)}` : ''}${speed}`.trim();
}
