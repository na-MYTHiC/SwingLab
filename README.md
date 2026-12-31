# SwingLab

An AI golf coach built around TrackMan simulator data. Import a session, get a
ranked list of what is actually wrong and a practice plan that addresses it.

Runs entirely on your own device. No account, no server, no subscription, no
API bills — see [Why it is free](#why-it-is-free).

## Status

| Piece | State |
| --- | --- |
| `packages/core` — schema, ingest, diagnosis, impact, practice | **Built and tested**, 431 tests |
| `apps/app` — React PWA (browser, mobile, installable) | **Built and live** at https://na-mythic.github.io/SwingLab/ (case-sensitive) |
| `apps/desktop` — Tauri shell + folder watcher | **Scaffolded, not compiled** — needs platform webview dev packages |

The app shows its version, commit and build date in Settings, injected at build
time rather than typed in, and the service worker is keyed to that version so a
deploy cannot leave you looking at a cached older build.

`HANDOFF.md` has the current state and what comes next.

## What it does

**Reads both TrackMan export formats.** The Table View CSV and the wider
shot-analysis ("Normalized") export, which puts units on their own row, names
carry `Carry Flat - Length`, carries several competing distance columns, and
uses twelve-hour timestamps and a `Use In Stat` flag.

**Reads every kind of TrackMan session.** Range, Target Practice, Test Center,
Combine, Performance Center, the games, course play and putting. The activity
is detected at ingest, because the same numbers mean different things in
different modes — carry spread across a Combine's ten targets is the protocol,
not a fault.

**Ranks findings by what fixing them is worth,** not by how bad the number
looks. Each finding carries an estimated cost in shots per round *and* in
points on a scored test, weighted by how fast the fix pays off. Estimates are
labelled as estimates.

**Follows the causal chain.** A wandering strike lowers smash factor, widens
carry and tilts spin axis — four findings, one fault. Root causes are credited
with what they unlock, symptoms are nested underneath them, and practice is
built from root causes only, so a session never works the same fault three
times under three names. Strike still precedes direction on the same club as a
hard constraint.

**Gives you your own optimal numbers.** Raw tour comparison is useless — an
87 mph 7-iron is not "short" against a tour player's 92, it is slower. So
targets are interpolated between the men's and women's tour averages using
your measured club speed. The two tours differ in ways no scaling law
predicts: PGA driver attack angle is -0.9° and LPGA is **+2.8°**, and the
LPGA 7-iron smash is *higher*, not lower. Slower swings should hit up more
and launch higher, and the tables say so — so the tables do the work.

**Estimates the handicap your ball-striking supports.** Built from published
dispersion benchmarks — tour holds about ±9 yards with a 7-iron, a
10-handicap ±15-20 — scaled by carry so a wedge and a driver both feed it.
Reported as a range with its limits stated: a range session cannot see the
short game, and roughly 45% of scoring happens inside 100 yards.

**Drills built on the motor-learning research, not range folklore.** Every
drill has a build phase and a variable phase, because combined blocked-then-
random practice beats either alone on retention *and* transfer. Drills that
will feel worse while you do them say so — random practice lowers performance
during acquisition and raises it on retention, and players who are not warned
conclude it is not working.

**Keeps score.** Every session gets a grade out of 100 across contact,
repeatability, delivery and dispersion, with milestones at thresholds that
mean something in golf. Nothing rewards hitting more balls or one big swing —
both are easy to farm and neither makes anybody better. Sessions export as a
summary image.

**Throws out shots there is nothing to learn from.** A topped 7-iron that goes
20 yards is not a data point about your 7-iron; its face and path describe a
collision. Those are excluded from every statistic and reported only as a
count, separately from mishits, whose frequency does matter.

**Ends every practice plan with a recorded set** you export and import back,
so the next session opens by telling you whether the work showed up.

**Tells you whether the practice worked.** Most tools measure you, some tell
you what to practise, and then the loop is left open. This compares the same
club against your previous session and reports what actually moved, in the
direction that counts for each metric.

**Fits the hour you booked.** Practice plans total exactly 60 or 120 minutes,
because bays go by the hour and a 95-minute plan is not one anyone can
reserve. Warm-up and the closing block are fixed; the working blocks scale.

**Prescribes practice in the actual modes.** Every block names the TrackMan
mode, where to find it, the setup steps, and what a good result looks like —
with target distances taken from your own carries.

---

## Getting your data out of TrackMan

This was the first question worth answering, because it determines what the
product can be. The findings, so the next person does not have to redo them:

| Path | Automatable? | Reality |
| --- | --- | --- |
| **Partner APIs** — Cloud GraphQL (`api.golf.trackman.com/graphql`), Range REST API, TM4 device WebSocket, Booking & Payments webhooks | Fully | Real and documented, but behind a commercial agreement. The Range API targets range *operators*, not simulator bays. Worth applying for; not worth depending on. |
| **TPS export** — Table View → File Options → *TrackMan CSV* / *TrackMan Stroke File* | Near-automatic | Works today, needs nobody's permission, and it is the player's own data. 40+ columns. **This is what SwingLab is built on.** |
| **TrackMan Golf app / mytrackman.com** — every sim and range shot auto-syncs, with videos and course scorecards | No | The data is all there, but TrackMan's software terms prohibit "page-scrape, robot, spider or other automatic devices" against it. Scripted login is both a terms violation and permanently fragile. |
| **Screenshots / PDF session reports** | Vision extraction | The fallback for rented bays and other people's facilities. Planned, not built. |

**The design consequence:** the desktop shell watches your TPS export folder,
so exporting once at the end of a session is the entire workflow. That is as
close to automatic as anyone can legitimately get today. If TrackMan ever
grants API access it becomes one more entry in
`packages/core/src/ingest/registry.ts`, and nothing else in the codebase
changes.

## Why it is free

Every design decision that could have introduced a cost was routed around:

- **No LLM API.** Diagnosis is a deterministic rule engine over measured
  numbers, and the drills are a curated static library. This is not a
  compromise — see [Why the maths is not done by a model](#why-the-maths-is-not-done-by-a-model).
- **No backend and no database.** Sessions live in `localStorage` on the
  device. Nothing is uploaded, so there is nothing to host.
- **No app store.** Mobile is a PWA — installable from the browser, no
  developer-program fee. The desktop shell builds and runs locally for free;
  only *distributing signed binaries* costs money, and that is optional.
- **No paid tooling.** TypeScript, Vite, React, Vitest, Tauri — all free.

The one genuine cost, if you ever want it, is App Store distribution
(Apple $99/yr, Google $25 once). Nothing in the current design requires it.

## Why the maths is not done by a model

Ball flight is physics with well-understood relationships: face-to-path
governs curvature, spin loft governs spin, low point governs strike quality.
Code applies those correctly every time. A language model asked to do the same
arithmetic is fluent and occasionally wrong — the worst possible combination
in a tool someone uses to change their swing.

So every finding in `packages/core/src/diagnose/` is produced by a rule with
explicit thresholds and stated evidence. If a narration layer is added later
(a local Ollama model, or your own free API key), it will receive findings as
input and will not be permitted to invent new ones.

The same principle drives three behaviours worth knowing about:

- **It stays quiet when the data cannot support a claim.** Fewer than seven
  shots with a club is flagged low-confidence and minor findings are hidden.
- **It does not diagnose fields the hardware never measured.** TrackMan iO
  Home reports ball data plus a few club numbers; TM4 reports everything.
  Rules skip themselves rather than inventing inputs.
- **It will not invent gaps across clubs you did not hit.** A session of
  driver, 5-iron, 7-iron and wedge does not have a "61-yard hole" in the bag —
  it has an unhit 3-wood. Only genuinely adjacent clubs produce a gapping
  finding.

## Architecture

```
ingest adapters      TrackMan CSV │ stroke file │ (screenshot) │ (partner API)
        ↓
canonical shot schema        packages/core/src/schema.ts
        ↓
outlier + robust stats       medians and a biweight spread, never plain means
        ↓
deterministic rule engine    packages/core/src/diagnose/
        ↓
findings + practice plan
        ↓
apps/app (PWA)  ·  apps/desktop (Tauri shell + folder watcher)
```

`packages/core` is pure TypeScript with no network, filesystem or platform
APIs, so the identical engine runs in the browser, in the desktop window and
in the test suite.

### Layout

```
packages/core/src/
├── schema.ts              Canonical Shot / ShotSession + units + sign conventions
├── units.ts               Unit parsing and conversion (metric exports, European decimals)
├── clubs.ts               Club label normalisation and bag ordering
├── ingest/                One adapter per launch monitor + a registry
├── stats/                 Robust summaries, mishit detection, per-club profiles
├── benchmarks/            Tour reference tables and sane windows
├── analysis/              Misses, shape, strike, progress between sessions
├── diagnose/              The rules, causes and what each fault costs
├── practice/              Drills, plans, targets and the ten-ball tests
└── scoring/               Handicap estimate and grades

apps/app/                  React PWA — drop a CSV, read the report
apps/desktop/              Tauri shell — watches the TPS export folder
fixtures/                  Sample TrackMan exports (imperial and metric)
tools/check/               Simulated golfers and browser checks
```

## Version and updates

Settings shows the version, commit and build date. They are injected by Vite from `apps/app/package.json` at build
time rather than typed into the markup, so they cannot drift from the code.

The service worker is registered with the version in its URL and keys its
cache to it, so a release changes the worker's URL, the browser installs it,
and the page reloads once the new worker takes over. Navigations are
network-first; only content-hashed assets are served cache-first. Serving the
HTML entry point from cache is exactly how a PWA pins itself to an old build,
which is the failure the version display exists to make visible.

To cut a release, bump the version in `apps/app/package.json` and push.

## Sample data

`samples/` holds generated TrackMan exports so the app can be exercised
without owning a launch monitor. Each one deliberately triggers a different
path:

| File | What it exercises |
| --- | --- |
| `1-range-slicer.csv` | Range session: open face to path, toe strike, driver hit downward |
| `2-combine.csv` | Combine: consistently short of every flag, weakest at 160 yards |
| `3-test-center-wedges.csv` | Test Center: a wedge ladder with loose distance control |
| `4-clean-session.csv` | Nothing much wrong — proves the app stays quiet instead of inventing a fault |
| `5-` to `8-trend-week*.csv` | Four weekly sessions with a real improvement, for the Trends view |

Import all four `trend-week` files to see Trends; it needs at least three
sessions with the same club before it will say anything.

Regenerate with `node tools/make-samples.mjs`. The generator is deterministic
and keeps the physics self-consistent — face to path really is face minus
path, smash really is ball speed over club speed — because a fixture with
impossible numbers in it will eventually be used to "prove" a rule works when
it does not.

## Development

```bash
pnpm install
pnpm test          # the engine and the app
pnpm typecheck
pnpm build         # core, then the web app
pnpm dev           # web app at http://localhost:5173
```

Drop `fixtures/trackman-session-imperial.csv` on the running app to see a
full report without owning a TrackMan.

## Roadmap

Ordered by value, not by ease:

1. **Longitudinal trends** — the same findings across sessions, so the app can
   say "your low point moved 2 inches back over three weeks". The single
   biggest thing the current version lacks.
2. **Screenshot ingest** — vision extraction from a photo of the TPS screen,
   for rented bays.
3. **Strokes gained for simulator rounds** — needs lie and distance per shot,
   which the shot CSV does not carry. Requires course-round parsing or a
   lightweight round-entry mode.
4. **More launch monitors** — Foresight, Uneekor, SkyTrak, Garmin. One adapter
   each, no other changes.
5. **Optional narration** — local Ollama or a user-supplied free API key,
   strictly on top of computed findings.
6. **Video** — phone capture plus on-device pose estimation, correlated
   against the numbers.

## Prior art

SimSights Golf, SHOTMETRICS AI and ShotIQ all do CSV-to-AI-analysis already,
and several vendors demoed in-simulator AI coaching at the 2026 PGA Show. The
differentiation here has to be depth on TrackMan specifically, honesty about
what the data can and cannot support, and the longitudinal coaching
relationship — not the fact that it parses a CSV.
