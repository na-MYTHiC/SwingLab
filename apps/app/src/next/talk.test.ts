import { describe, expect, it } from 'vitest';
import { challengeFor, ingest, type Club, type Finding } from '@swinglab/core';
import { problems } from '../coach.js';
import { buildBag, newestFirst, progress, read } from '../data.js';
import { SAMPLE_SESSIONS } from '../sample.js';
import { answer, bestShot, opening, understand } from './talk.js';
import { story } from './Shots.js';

const sessions = newestFirst(SAMPLE_SESSIONS.map((s) => ({ session: ingest(s, { handedness: 'right' }).session! }))).map((x) => x.session);
const reads = sessions.map((s) => read(s, sessions));
const found = problems(reads);
const bag = buildBag(sessions);
const focus = found[0]!.finding;
const test_ = challengeFor(focus, found[0]!.read.report.profiles);
const d = {
  sessions, latest: reads[0]!, bag, course: bag, problems: found, focus, progress: progress(sessions), gear: null, last: null,
  about: (f: Finding) => found.find((p) => p.finding === f) ?? null,
  readOf: (id: string) => reads.find((r) => r.session.id === id) ?? null, test: test_ && { ...test_, today: 5 },
};
const clubs = bag.clubs.map((c) => c.club);

describe('what people type', () => {
  const bagged: Club[] = ['Dr', '5h', '4i', '7i', 'PW', 'SW'];
  it.each([
    ['Why does my wedge go left?', 'why:PW'], ['tell me about my 7 iron', 'club:7i'], ['seven iron strike', 'face:7i'],
    ['am I getting better with driver', 'log:Dr'], ['am I improving?', 'better'], ['which club from 150', 'caddie:150'],
    ['what do I hit from 9999', 'unknown'], ['how far do I hit everything', 'distances'], ['what should I work on', 'work'],
    ['how close am I to tour', 'tour'], ['sand wedge', 'club:SW'], ['5 hybrid', 'club:5h'], ['copy it for my coach', 'copy'],
    ['my shanks', 'bad'], ['best shot', 'best'], ['pizza', 'unknown'],
  ])('%s', (text, id) => expect(understand(text, bagged)).toBe(id));
});

it('answers every question, and every follow-up, without a hole in a sentence', () => {
  const seen = new Set<string>();
  const queue = [...opening(d).next.map((n) => n.id), 'off', 'caddie', 'gear', 'copy', 'unknown', ...clubs.flatMap((c) => [`club:${c}`, `why:${c}`, `face:${c}`, `works:${c}`, `log:${c}`])];
  expect(opening(d).say.join(' ')).not.toMatch(/NaN|undefined|null|Infinity/);
  while (queue.length) {
    const id = queue.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const a = answer(id, d);
    expect(a.say.length, id).toBeGreaterThan(0);
    expect(a.say.join(' '), id).not.toMatch(/NaN|undefined|null|Infinity/);
    queue.push(...a.next.map((n) => n.id));
  }
});

it('picks a good shot as the best, and says which way a shot bent', () => {
  const b = bestShot(reads[0]!.session.shots)!;
  expect(b.flags).toEqual([]);
  const base = { ...b, impactOffset: 0, carry: 150, launchDirection: 0 };
  expect(story({ ...base, side: -12, faceToPath: -4 })).toContain('curved left because the face was closed');
  expect(story({ ...base, side: -12, faceToPath: 4 })).toMatch(/curved left\./);
  expect(story({ ...base, side: 0, faceToPath: -4 })).toContain('flew straight. Finished on the line at 150');
});

it('says so when a club or its strike was never recorded', () => {
  const blind = { ...d, bag: { ...bag, clubs: bag.clubs.map((c) => ({ ...c, profile: { ...c.profile, impactOffset: { ...c.profile.impactOffset, median: NaN, mad: NaN } } })) } };
  expect(answer(`face:${clubs[0]}`, blind).say.join(' ')).toContain('did not record where');
  expect(answer('off', { ...d, bag: { ...bag, clubs: [] } }).say.join(' ')).toContain('no shots with that club');
});
