import type { Club, Shot } from '../schema.js';
import type { ClubProfile } from '../stats/dispersion.js';
import type { Finding } from '../diagnose/types.js';
import { personalOptimals } from '../benchmarks/personal.js';

/**
 * Ten balls, one number, a score.
 *
 * Every practice hour ends its working block with one of these. A review of 52
 * randomised trials in golf (Barzyk and Gruber, 2024) found the methods that
 * reliably carry over are attention on an outcome rather than on the body, and
 * varied rather than repeated practice. A scored test is the plainest form of
 * the first, and changing target every ball is the second.
 *
 * The number is one TrackMan shows after each shot, so the player can score it
 * in the bay and the app can score the same thing from the export. That is
 * what makes "you would have had 4 out of 10 today" a real thing to beat.
 */
export interface Challenge {
  id: string;
  club: Club | null;
  name: string;
  /** What counts, in terms of a number on the TrackMan screen. */
  counts: string;
  /** How to hit the ten. */
  rule: string;
}

interface Test extends Challenge { hit: (s: Shot) => boolean | null }

const TEN = 10;
const within = (v: number | null, lo: number, hi: number) => (v === null ? null : v >= lo && v <= hi);

function build(finding: Finding, profile: ClubProfile | undefined): Test | null {
  const club = finding.club;
  const name = (n: string, counts: string, hit: Test['hit'], rule = 'Change target every ball. No second tries.'): Test =>
    ({ id: `${n.toLowerCase().replace(/\W+/g, '-')}:${club ?? 'bag'}`, club, name: n, counts, rule, hit });
  const carry = profile?.carry.median ?? NaN;
  const id = finding.id;

  if (/^strike-/.test(id)) {
    return name('Middle ten', 'Impact Offset between 8 toe and 8 heel, in millimeters', (s) => within(s.impactOffset, -8, 8));
  }
  if (id === 'low-smash-factor' || id === 'below-tour-efficiency') {
    const best = personalOptimals(club!, profile?.clubSpeed.median ?? NaN, 'pga', undefined, profile?.loft)?.windows.find((w) => w.metric === 'smashFactor');
    if (!best) return null;
    const floor = Math.round((best.target - 0.05) * 100) / 100;
    return name('Pure ten', `Smash Factor of ${floor.toFixed(2)} or better`, (s) => (s.smashFactor === null ? null : s.smashFactor >= floor));
  }
  const smash = profile?.smashFactor.median ?? NaN;
  if (id === 'high-mishit-rate' && Number.isFinite(smash)) {
    // Solid contact and nothing else: their own good strike, less a shade.
    const floor = Math.floor(smash * 0.95 * 100) / 100;
    return name('Solid ten', `Smash Factor of ${floor.toFixed(2)} or better, wherever it goes`,
      (s) => (s.smashFactor === null ? null : s.smashFactor >= floor));
  }
  if (id === 'carry-inconsistent' || id === 'high-mishit-rate' || /inconsistent$|window-wide$/.test(id) && !/^face/.test(id) && !/^low-point/.test(id)) {
    if (!Number.isFinite(carry)) return null;
    const mid = Math.round(carry);
    const gap = Math.max(4, Math.round(carry * 0.045));
    return name('Same number ten', `Carry between ${mid - gap} and ${mid + gap}`, (s) => within(s.carry, mid - gap, mid + gap),
      'Full routine every ball. No second tries.');
  }
  if (id === 'dispersion-wide' || id === 'aim-off') {
    if (!Number.isFinite(carry)) return null;
    const gate = Math.max(5, Math.round(carry * 0.06));
    return name('Gate ten', `Side within ${gate} yards of the line, left or right`, (s) => within(s.side, -gate, gate));
  }
  if (id === 'face-inconsistent') {
    return name('Start line ten', 'Launch Direction within 2° of the target', (s) => within(s.launchDirection, -2, 2));
  }
  if (/^face-/.test(id)) {
    return name('Square ten', 'Face To Path between -2° and 2°', (s) => within(s.faceToPath, -2, 2));
  }
  if (/^path-/.test(id)) {
    return name('Path ten', 'Club Path between -3° and 3°', (s) => within(s.clubPath, -3, 3));
  }
  if (/^low-point/.test(id)) {
    return name('Ball first ten', 'Low Point ahead of the ball', (s) => (s.lowPointDistance === null ? null : s.lowPointDistance > 0));
  }
  if (id === 'driver-negative-aoa') {
    return name('Hit up ten', 'Attack Angle above 0°', (s) => (s.attackAngle === null ? null : s.attackAngle > 0),
      'Step away and re-tee every ball.');
  }
  if (id === 'iron-positive-aoa') {
    return name('Hit down ten', 'Attack Angle below 0°', (s) => (s.attackAngle === null ? null : s.attackAngle < 0));
  }
  if (/^spin-too/.test(id)) {
    const speed = profile?.clubSpeed.median ?? NaN;
    const w = personalOptimals(club!, speed, 'pga', profile?.attackAngle.median, profile?.loft)?.windows.find((x) => x.metric === 'spinRate');
    if (!w) return null;
    const [lo, hi] = [Math.round(w.min / 100) * 100, Math.round(w.max / 100) * 100];
    return name('Spin window ten', `Spin Rate between ${lo.toLocaleString('en-US')} and ${hi.toLocaleString('en-US')}`, (s) => within(s.spinRate, lo, hi));
  }
  if (/^target-|^weak-/.test(id)) {
    return name('Target ten', 'Finishing within 5% of the distance, so 7 yards at 140', (s) =>
      (s.targetDistance === null || s.carry === null ? null : Math.abs(s.carry - s.targetDistance) <= s.targetDistance * 0.05),
    'A new distance every ball.');
  }
  return null;
}

export function challengeFor(finding: Finding, profiles: ClubProfile[]): Challenge | null {
  const t = build(finding, profiles.find((p) => p.club === finding.club));
  return t && { id: t.id, club: t.club, name: t.name, counts: t.counts, rule: t.rule };
}

/** What these shots would have scored out of ten; null with too few to say. */
export function scoreChallenge(finding: Finding, profiles: ClubProfile[], shots: Shot[]): number | null {
  const t = build(finding, profiles.find((p) => p.club === finding.club));
  if (!t) return null;
  const judged = shots
    .filter((s) => (t.club === null || s.club === t.club) && !s.flags.includes('implausible') && !s.flags.includes('partial'))
    // A top is a miss whatever the radar failed to read off it.
    .map((s) => (s.flags.includes('unusable') ? false : t.hit(s))).filter((x): x is boolean => x !== null);
  if (judged.length < 6) return null;
  return Math.round((judged.filter(Boolean).length / judged.length) * TEN);
}
