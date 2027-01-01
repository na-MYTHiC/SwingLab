# Handoff

Updated 1 January 2027, at version 2.6.0, with a new layout out for the owner to
try. Update or delete this file as the work moves on.

The app: **https://na-mythic.github.io/SwingLab/** (the capitals matter; an
all-lowercase address gives a 404).

## What the owner wants

An app that reads their TrackMan sessions and gets them as good as possible, as
fast as possible: the most damaging problem first, and practice that fixes the
cause of it. In their words where it helps:

- **"Fully free app. I don't want to pay for anything."** No paid service, API
  or subscription.
- **"Provide the link each time you finish so I can test along with you showing
  the version."**
- **Good strikes always count, however far offline**: "there's an actual miss
  pattern that I can fix". Tops and shanks count only as misses. They must
  never touch average distance, spin and so on.
- **The bottom bar is how you move between pages.** No buttons inside a page
  that lead to another page. The bar should feel like AniLog's: icon and label,
  color marks the active one, no pill or glowing box behind it.
- **Plain light and dark, with TrackMan orange as the only color.** Earlier
  versions had "way too many colors".
- **Keep the game side**: levels, ranks, badges, quests. They noticed when it
  went missing.
- **Keep the shots flying.** They like that animation and asked to see it more.
- **"Keep checking and verifying all of the math."** Use TrackMan's PGA and LPGA
  charts as the base, support them with trustworthy sources, and adjust to the
  golfer.
- It shouldn't look unfinished. They're happy for bugs to be found and fixed
  without being asked first, and for design calls to be made for them.

## The new layout, being tried

The owner doesn't like the current layout and opens their coaching chat instead.
A replacement is at **https://na-mythic.github.io/SwingLab/next/**. The app at the
main address must not change to it until they say so.

- Code: `apps/app/src/next/`, built by `vite.next.config.ts` into `dist/next`.
  It uses the same store, engine and saved sessions as the live app.
- It registers no service worker, because the live app's deletes every cache but
  its own. So it needs a connection.
- **Coach** (home) is a conversation. `talk.ts` turns each question into a
  calculation from the player's own shots; `understand()` matches typed
  questions. It is not a language model, and it says so when it can't match one.
- **Shots** is every import: one picture from above, behind or side on
  (`Stage.tsx`), every shot as a bar, each club's numbers against its target.
  Three shades repeat through the bag so neighboring clubs never match.
- **Practice** and **Your game** reuse the live app's plan, runner, badges and
  irons panel.
- To ship it: point `main.tsx` at `next/App`, move `next.css` over, drop the
  components it replaces, fix the checks in `tools/check`, and bump the version.

## Where things stand

| Screen | What it does |
|---|---|
| Today | The problem costing the most over recent sessions, how often it has been there, others to choose from, and one button to practice it |
| Plan and practice | A 60 or 120 minute plan, then a step-by-step runner with a timer, checks and a scored ten-ball test |
| Clubs | Every club's pattern on one field, a draggable flag for "what do I hit here?", bay or sea-level distances, and a page per club: against the PGA Tour, on a green or fairway, when it goes right, how it misses, session by session |
| Sessions | Every import, what changed since last time, share as an image, delete with Undo |
| Your game | How close each club is to tour quality, what keeps coming back, a full report to copy to a coach, level, estimated handicap, club ranks, badges, quests, records |
| Settings | Theme, backup and restore, sample data, version |

`apps/desktop`, a Tauri shell that would watch the TrackMan export folder, is
scaffolding. It has never been compiled.

### How a problem becomes practice

1. Each shot is flagged good, bad strike or unusable. Averages use good strikes
   only; how often and which way strikes go bad is kept separately.
2. Rules in `diagnose/` turn the numbers into findings. `causes.ts` puts
   symptoms under their cause.
3. `cost.ts` replays the golfer's own shots with and without the fault. The
   difference, in shots a round, sets the order.
4. `practice/prescribe.ts` picks drills by cause: heel, toe, thin and fat
   strikes each get their own, and distance spread is treated as strike, speed
   or loft, whichever is driving it.
5. `coach.ts` in the app prices each kind of problem across the last five
   sessions with that club, newest counting most. One session alone made
   the advice jump about from import to import.
6. The plan saves targets, and the next session is checked against them.

### Reasons worth keeping

- **No AI does the math.** Rules give the same answer every time, for free.
- **Compared with tour players at the golfer's own speed**, between the PGA and
  LPGA averages, not against raw tour distances.
- **Middle values and a robust spread, not plain averages**, so one odd shot
  can't move a number.
- **Files, not a login.** TrackMan has no API open to individual players, and
  its terms forbid scraping. The export file is the way in.

## What was checked, and what wasn't

- Tour club speed, spin and carry match the published 2023 tables for every
  club. LPGA smash had been a little high for irons and now matches the
  published ball speeds. Attack, launch and height could not be checked: the
  only source is a picture.
- Run on five of the owner's own exports. None of it is in the repository.
- **Not tested on a real phone.**
- The live site can't be opened from the cloud session this was written in.
  Deploys were confirmed through GitHub's own records.

`tools/check/golfers.mjs` gives simulated golfers one known fault each and asks
whether the app leads with it. Most faults are right 85 to 100% of the time.
The weak ones:

| Simulated golfer | Right |
|---|---|
| Swing speed varies, 7-iron | 33%. Usually says nothing |
| Swing speed varies, driver | 28%. Usually says the pattern is wide |
| Strike wanders, file has no impact location | 65% 7-iron, 57% driver |
| Driver with no fault | 20%. Usually says the pattern is wide |

The last one may be the simulation being too wild, not the app; nobody has
looked yet. On cost, the pricier problem ranked first in 134 of 144 pairs. The
cost of uneven speed, and of a swing path that wanders, comes out too low.

Shots a round, handicap and rank thresholds are estimates built from published
averages. The simulated golfers are also ours, so they test the logic, not
whether golf really works that way.

## What to do next

Suggested order.

1. **What they report from their phone**, before anything else.
2. **Whether the lead problem rings true** now that it is judged over several
   sessions.
3. **The weak diagnoses above**, starting with uneven swing speed and the
   clean driver.
4. **Did it work?** After a few real sessions, check that targets are reachable
   and that "what changed" says something useful.
5. **Bring the README up to date.** Its numbers and commands are current, but
   some of its description predates the 2.0 rebuild.

Later, if wanted: reading screenshots for bays that don't export, other launch
monitors, and simulator rounds.

Only one thread at a time should change `packages/core`: ranking, plans and
ranks all lean on each other.

## Which numbers, and how fresh

Checked 31 December 2026. TrackMan's newest tour averages are the 2023 season,
published May 2024, and `tour.ts` matches them in every column. The driver
targets pass through the one point TrackMan prints from its current optimizer.
Irons are judged by loft once the player picks a set under Clubs (`gear.ts`,
`benchmarks/loft.ts`). Foresight publishes no tour averages; tests done on its
monitors were used to check the loft method.

## Already considered

- **Other apps** (FlushLab, Shot Pattern, TrackMan's own, Rapsodo, Arccos),
  December 2026. Taken: tour numbers beside yours, the pattern over a green, an
  aim that holds more of them, altitude distances, a report to hand to a coach.
  Left out: satellite maps and anything needing a server, an account or typing
  during a round.
- **A TrackMan API**: only for commercial partners. See the README.
- **A night-range look with blue and orange** shipped, and was replaced because
  the colors clashed.
- **Counting every shot in the averages** was replaced in 2.2 by the rule above.
- **A fixed cost for each fault** was replaced in 2.1 by costs from the golfer's
  own shots.

## Where to look

- `apps/app/src/components/`: one file per screen. `Scene.tsx` is the flying
  shots, `Field.tsx` the club map.
- `apps/app/src/golf.ts`: the wording people read. `game.ts`: levels and ranks.
- `apps/app/src/data.ts`: joins the engine to the screens. `coach.ts`: anything
  that needs more than one session.
- `packages/core/src/`: the engine. `diagnose/`, `practice/`, `benchmarks/`.
- `tools/check/`: the checks above. Each file says how to run it.
- `README.md`: export formats, why it's free, how updates reach the phone.
