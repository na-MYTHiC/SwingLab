# SwingLab

A free golf practice app: import a TrackMan CSV, see what costs the most shots,
get a practice plan for it. A React PWA (`apps/app`) on a pure TypeScript engine
(`packages/core`), served by GitHub Pages. No server; sessions stay in the
browser.

Read `HANDOFF.md` for where the work stands, what the owner wants and what to do
next. Check a claim in it or in `README.md` against the code before relying on
it.

- Delegate every repo search and test run to the Haiku 5.5 subagents in `.claude/agents` to keep the main context small: `search` to find where things live, `grep` to find call sites before changing anything, and `audit` for every typecheck, test run and diff check. `audit` works in an isolated worktree branched from your HEAD, so commit first or pass the diff in the prompt — it cannot see uncommitted edits.

## Rules that are easy to break

- **Pushing to `main` puts it live** within minutes. For any change to the app,
  bump `version` in `apps/app/package.json`: the offline cache and saved
  results are keyed to it, so phones can keep old ones without it.
- **When you finish, give the owner the link and the version:**
  https://na-mythic.github.io/SwingLab/. The path is case-sensitive.
- **The repository is public.** No real session files, emails, tokens or
  personal details. `samples/` and `fixtures/` are made up; keep it that way.
- **Nothing that costs money**, and nothing uploaded from the app. Don't scrape
  TrackMan.
- **Good strikes count however far offline. Bad strikes count only as misses**,
  never in an average. `representative()` is good strikes only; `usable()`
  includes the bad ones.
- **The app uses the built engine.** Run `pnpm --filter @swinglab/core build`
  after editing `packages/core`, or the app won't see the change.
- **Saved data must keep loading.** `swinglab.sessions.v1` and
  `swinglab.targets.v1` are on the owner's phone. Don't rename keys, or metric
  names inside targets, without still reading the old ones.
- **Signs:** impact offset + is toe, side + is right, path + is in-to-out, face
  to path + is open.
- **A new finding needs** a cost in `cost.ts`, a place in `causes.ts`, a
  practice block and its `CHECKS` entry in `prescribe.ts`, and words in
  `apps/app/src/golf.ts`.
- **A block's `rationale` isn't shown anywhere.** Put what the golfer needs to
  know in its `setup` steps.
- **Look:** greys plus one orange, set at the top of `styles.css`. No links
  between pages except the bottom bar and the layout switch in Settings.

## Checking a change

```
pnpm install
pnpm typecheck && pnpm test        # what GitHub runs, plus pnpm build
node tools/check/golfers.mjs 0/4   # right problem first? also 1/4, 2/4, 3/4
node tools/check/cost.mjs          # is the costliest problem ranked first?
node tools/check/plans.mjs         # any nonsense in a plan?
```

The last three need the engine built. For anything visible, build, serve it, run
the browser check, and look at screenshots:

```
pnpm build
cd apps/app && node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4300 &
node tools/check/layout.mjs        # the live layout
node tools/check/browser.mjs 0/2   # the old one at /classic/; and 1/2, side by side
O=/tmp/shots node tools/check/screens.mjs   # the old one
```

In Claude's cloud sessions Playwright is already installed; never run
`playwright install`. The offline check can fail when the machine is busy: run
`layout.mjs` again alone before treating it as a bug.
