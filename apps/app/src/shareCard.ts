import type { SessionReport, Shot } from '@swinglab/core';
import { clubName, headlineFor } from './golf.js';
import { causes, sessionGroups } from './data.js';
import { plottable, spread } from './components/Field.js';
import { dayDate, plural } from './format.js';

/**
 * A session as one picture to send to somebody.
 *
 * It is the same range the app draws, to scale, with one line under it. A
 * friend or a coach reads that in a second; the numbers behind it are a
 * conversation, not a caption.
 *
 * Colours are fixed rather than read from the page: the picture is looked at
 * in someone else's messages, not in this theme.
 */
const W = 1080;
const PAD = 64;
const FIELD = 1040;
const C = {
  page: '#121212', a: '#242424', b: '#1e1e1e', ink: '#f5f5f5', muted: '#ababab', ball: '#ff7a33', edge: '#121212',
};
const SIGN = '"Barlow Condensed", system-ui, sans-serif';

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
  }
  return line ? [...lines, line] : lines;
}

export async function renderShareCard(report: SessionReport, date: Date | null, shots: Shot[]): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  await document.fonts?.load(`700 60px ${SIGN}`).catch(() => {});

  const focus = causes(report)[0] ?? null;
  const headline = focus
    ? headlineFor(focus, report.yardageBook.clubs.find((c) => c.club === focus.club) ?? null).say
    : 'Nothing stood out as a problem.';
  ctx.font = `700 62px ${SIGN}`;
  const lines = wrap(ctx, headline, W - PAD * 2);

  const top = 176;
  const H = top + FIELD + 116 + lines.length * 74 + 110;
  canvas.width = W; canvas.height = H;
  ctx.fillStyle = C.page; ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = C.ink; ctx.font = `700 52px ${SIGN}`;
  ctx.fillText(dayDate(date), PAD, 108);
  ctx.textAlign = 'right'; ctx.font = `500 38px ${SIGN}`; ctx.fillStyle = C.muted;
  ctx.fillText(plural(report.shotCount, 'shot'), W - PAD, 108);
  ctx.textAlign = 'left';

  const groups = sessionGroups({ session: { shots } as never, report })
    .map((g) => ({ ...g, shots: g.shots.filter(plottable) })).filter((g) => g.shots.length > 0);
  const every = groups.length > 0 ? groups.flatMap((g) => g.shots) : shots.filter(plottable);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, top, W, FIELD); ctx.clip();
  ctx.fillStyle = C.b; ctx.fillRect(0, top, W, FIELD);
  if (every.length > 0) {
    const near = Math.min(...every.map((s) => s.carry!)) - 14;
    const far = Math.max(...every.map((s) => s.carry!)) + 14;
    const sides = every.map((s) => s.side!).sort((p, q) => p - q);
    const left = Math.min(0, sides[Math.floor(sides.length * 0.04)]!);
    const right = Math.max(0, sides[Math.ceil(sides.length * 0.96) - 1]!);
    const label = 300; const edge = 130;
    const s = Math.min(14, FIELD / (far - near), (W - label - edge) / Math.max(20, right - left));
    const mid = (near + far) / 2;
    const y = (v: number) => top + FIELD / 2 - (v - mid) * s;
    const x0 = label + (W - label - edge) / 2 - ((left + right) / 2) * s;
    const x = (v: number) => Math.min(W - 24, Math.max(label + 16, x0 + v * s));
    const low = mid - FIELD / 2 / s; const high = mid + FIELD / 2 / s;

    ctx.fillStyle = C.a;
    for (let d = Math.floor(low / 20) * 20; d < high; d += 20) ctx.fillRect(0, y(d + 10), W, 10 * s);
    ctx.fillStyle = C.muted; ctx.font = `600 34px ${SIGN}`; ctx.textAlign = 'right';
    const step = high - low > 90 ? 50 : 20;
    for (let d = Math.ceil(low / step) * step; d < high; d += step) if (y(d) > top + 40) ctx.fillText(String(d), W - 28, y(d) + 12);
    ctx.textAlign = 'left';
    ctx.strokeStyle = C.muted; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.setLineDash([4, 18]);
    ctx.beginPath(); ctx.moveTo(x0, top); ctx.lineTo(x0, top + FIELD); ctx.stroke(); ctx.setLineDash([]);

    const dot = (shot: Shot, hot: boolean) => {
      ctx.beginPath(); ctx.arc(x(shot.side!), y(shot.carry!), 12, 0, 7);
      ctx.fillStyle = hot ? C.ball : '#ffffff'; ctx.fill();
      ctx.strokeStyle = C.edge; ctx.lineWidth = 4; ctx.stroke();
    };
    if (groups.length === 0) every.forEach((shot) => dot(shot, true));
    for (const g of groups) g.shots.forEach((shot) => dot(shot, g.club === focus?.club));

    const named = groups.filter((g) => !g.around && g.plays !== null).sort((p, q) => q.plays! - p.plays!);
    const ys = spread(named.map((g) => y(g.plays!)), 62, top + 50, top + FIELD - 40);
    named.forEach((g, i) => {
      ctx.fillStyle = C.ink;
      ctx.font = `700 48px ${SIGN}`; ctx.fillText(g.club, PAD, ys[i]! + 16);
      ctx.font = `500 48px ${SIGN}`; ctx.fillText(String(Math.round(g.plays!)), PAD + 104, ys[i]! + 16);
    });
  }
  ctx.restore();

  ctx.fillStyle = C.ink; ctx.font = `700 62px ${SIGN}`;
  lines.forEach((l, i) => ctx.fillText(l, PAD, top + FIELD + 104 + i * 74));
  ctx.font = `500 34px ${SIGN}`; ctx.fillStyle = C.muted;
  ctx.fillText(
    focus?.club && groups.length > 1 ? `Orange is the ${clubName(focus.club)}. Drawn to scale in yards, by SwingLab.` : 'Drawn to scale in yards, by SwingLab.',
    PAD, H - 60,
  );
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

export async function shareCard(
  report: SessionReport,
  date: Date | null,
  shots: Shot[] = [],
): Promise<void> {
  const blob = await renderShareCard(report, date, shots);
  if (!blob) return;

  const name = `swinglab-${date ? date.toISOString().slice(0, 10) : 'session'}.png`;
  const file = new File([blob], name, { type: 'image/png' });

  const nav = navigator as Navigator & {
    canShare?: (data: { files: File[] }) => boolean;
    share?: (data: { files: File[]; title?: string }) => Promise<void>;
  };

  if (nav.canShare?.({ files: [file] }) && nav.share) {
    try {
      await nav.share({ files: [file], title: 'SwingLab session' });
      return;
    } catch {
      // Cancelled, or the sheet refused — fall through to a download.
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  // Revoke on the next tick so the click has taken the URL.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
