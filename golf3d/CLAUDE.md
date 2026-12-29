# Claude Code — Project Context (golf3d)

**Rift Golf** (called Loft Links in older docs, code comments and commits): a
World Tour of holes, each played inside a world from Ethan Mollick's Portals
and dealt six at a time — what a new game plays — and Endless, made-up mini
golf riding through all 471 Portals worlds, in front of the six-hole courses of
3D golf under two tabs — Mini golf (Classic, Adventure) and the Long
game (README → "The courses" has the current list), on vendored
three.js (r128), ES5-flavoured plain JavaScript, no build step. Open
`index.html` and it runs.

Doc map: **[RATINGS.md](RATINGS.md)** owns every score the owner has given
(the ledger, word for word), the meta analysis of what the scores share, and
what was done to each hole. The order for map polish is
`node golf3d/tools/feedback.mjs open` (worst first). When a round has no other
task, or the owner asks for "map polish", take its top row. For a pasted
`FORGE FEEDBACK` copy, follow [FORGE-FEEDBACK.md](FORGE-FEEDBACK.md) and
nothing else.
**[README.md](README.md)** owns the architecture, the file roles and
load order, why each shader is written the way it is, the course-authoring
vocabulary, and the controls. **[REAL-COURSES.md](REAL-COURSES.md)** owns how a
real course is copied in (Home Turf): sources, tracing, the shared ground,
and how a club is put on the Real courses map of Sweden.
For loading, course or renderer changes, check the
[refactoring handoff](REFACTOR.md#coordination-notes) for overlap with
other sessions. **[PERFORMANCE.md](PERFORMANCE.md)** is the weekly log of what a frame costs.
**[PLAN.md](PLAN.md)** owns the open gameplay work —
what is worth doing next, ordered by impact, with the constraints that stopped
earlier attempts written down so they are not rediscovered. **[RATINGS.md](RATINGS.md)** is
the permanent record of every score the owner has given, the meta analysis and
what was done to each hole; `tools/feedback.mjs hole <id>` prints the part about one hole. Workspace-wide
rules (stack, styling, commit prefixes) live in
[`.agents/AGENTS.md`](../.agents/AGENTS.md). Don't restate any of them here —
point at them.

## Standing instructions

- **Rework, don't add (the owner, 2026-12-08): "we have a quantity over
  quality issue right now … many of them are very similar or a bit unclear on
  being an actual challenge. So rather than create new ones, update existing
  for a while."** Until the owner lifts it: no new courses, holes, forge
  batches or World Tour holes — except real holes on Home Turf, which the
  owner asked for (README → "Home Turf", PLAN.md §0b), and Hoodoo Bend, the
  one trick-shot course they asked for (v1.439.0, README → "Hoodoo Bend"), and
  Bellwater, the bell course they asked for as a new format (2026-12-25,
  README → "Bellwater"), and Chain Reaction, which they picked from a list
  the same day (README → "Chain Reaction"), and the five long holes of Inside
  the Worlds ("use assets from the worlds to create some more long game maps?
  More Incorporated?", 2026-12-26, README → "Inside the worlds"). A round with no named task takes the top open
  row of `node golf3d/tools/feedback.mjs open` and reworks that hole the way Burnside was
  (below, "The worked example"), or the next item of PLAN.md §0a. A rework
  that does not change what the player has to *decide* is not a rework — the
  test is whether you can name the hole's challenge in one sentence and the
  hole's neighbours have different ones. And (the owner, the same day): "the
  holes don't need to be perfect. It's fun if you have to do some problem
  solving and not always do straight max shots each time." So prefer a hole
  that makes the player choose a club, a line or a lay-up over one that is
  polished but played flat out; a hazard where a full shot would land is
  worth more than another tidy edge. On the long game, every rework also
  makes the short game harder, on bigger greens (the owner, the same day:
  "Short game in general is too easy" and "It's nice with bigger greens in
  general"; RATINGS → meta analysis, point 2).
- **Fun comes first, looks second (the owner, 2026-12-22): "I think the fun
  factor is important. Like the trick shot course was very fun! A new way to
  play golf."** Judge and rework mini and long holes by whether they give the
  player something new to do. Hoodoo Bend is the example: each hole asks for
  one shot that no other hole asks for. The owner is playing through all the
  maps and will send new ratings and comments; those come first, and until they
  arrive the queue is worked from the old ones (RATINGS.md → "Where it stands").
- **A reworked hole resets its rating (the owner, 2026-12-22): "Keep track of
  what is fixed and reset what we can review as you fix".** Run
  `node golf3d/tools/feedback.mjs done <course:n> "what changed"` in the commit
  that ships it, which writes its line in `REWORKED` (`js/forge.js`). The Dev menu then lists it
  under To review and asks for a new score; the old one is kept beside it.
- **Finish on `master`, without being asked** — the ship loop in the root
  [CLAUDE.md](../CLAUDE.md) (commit, then `tools/ship.mjs`). Don't open a PR unless
  the owner asks, or landing it needs a call that isn't yours — a conflict
  where both sides changed the same behaviour, or a change reaching outside
  `golf3d/`.
- **Before committing**, run the relevant checks in [Verification](#verification)
  within the [local testing budget](../.agents/AGENTS.md#testing--verification).
  Inspect visual changes at phone width. Leave full coverage to GitHub Actions.
- **Every user-visible change ships under a new version.** `tools/ship.mjs`
  does the patch bump. For a feature run `node tools/bump-version.mjs golf3d
  minor` first, once, just before you ship: a bump early in the work only makes
  conflicts. GitHub Pages caches hard; a stale `?v=` means phones keep running
  the old JS after a deploy.

  The version lives in `G3.VERSION` (top of `js/config.js`), every local
  `?v=` in the four pages that load `js/` — `index.html`, `level-editor.html`,
  `turntable.html`, `hole-lab.html` — and the two links into the game on the
  root `index.html`. Every one of those has been missed by hand at least once
  (`level-editor.html` sat on `1.15.0` for thirteen releases, serving a build
  of `physics.js` months older than the game next door; `turntable.html`
  photographed an old build for six), which is why the tool writes them and
  `check-site.mjs` fails the build if any disagree. If a fifth page ever loads
  `js/`, add it to `tools/versions.mjs` on the same commit.
- **Level-editor compatibility is not required** (owner's call, updated
  2026-11). Do not let `level-editor.html` slow down development or restrict
  map design, new mechanics, wall/pad/decor kinds, or hole shapes: no new
  feature needs editor support, and no test holds the editor to every shipped
  hole. Keeping editor-created designs playable (`Playtest`) is nice-to-have
  when it works effortlessly, never a constraint on game or course
  innovation. (It still shares the version, so cached pages don't mix builds —
  `bump-version.mjs` handles that.)

## Verification

### During development

When editing the first hole of a made-up Long course, adding one or
changing how its minimap looks, run `node golf3d/tools/bake-course-cards.mjs`
and commit changed previews in `golf3d/assets/course-cards/`. See
[the picker timings](REFACTOR.md#long-course-pictures).

Always check the holes you changed. Skip unrelated styles for local edits.
For example, changing Parkland 2 alone needs no Mini run. Run these examples from the repo root.

```sh
node golf3d/tools/check-holes.mjs parkland:2              # one Long hole
node golf3d/tools/check-holes.mjs sveg:2 tyreso-back:1    # Real, local numbering within each nine
node golf3d/tools/check-holes.mjs world:fire seaside:1    # World and Mini
node golf3d/tools/check-holes.mjs parkland:2 long real    # exact hole plus one sample per style
HOLE_SEED=42 node golf3d/tools/check-holes.mjs mini long real worlds
```

Each style argument samples one course and hole or one World. Reuse the printed
`HOLE_SEED` to replay a selection. Keep any failing target by ID. The command
checks ground, course geometry or portal bounds, and bot play within par + 2.
It does not render or cover every rule. Always include known edge cases.

| Change | What to check while iterating |
| --- | --- |
| One hole or course | Name the changed holes. Include neighbours on shared terrain. Use the targeted visual and design tools below. |
| Style rules | Sample the affected styles. Mini includes Classic and Adventure. Real courses also use Long logic, so check both `long real` for shared Long changes. `worlds` covers authored portals. Check generated Endless or Forge content separately when affected. |
| Shared bot, physics, course builders or uncertain scope | Sample affected styles and edge cases with `check-holes.mjs`. CI runs the full bot and physics suite. |
| Renderer, shaders or visuals | Inspect the affected views. Leave the slow shader suite to CI. If the change adds or merges meshes, run `node golf3d/tools/perf-budget.mjs --device android` (and `ipad`), and `--save` when a new cost is meant. |
| Page markup or CSS | Run `node tools/run-tests.mjs golf3d/ui-tests.html` and inspect the affected controls at phone width. |

### Full verification

CI runs all three suites. For a specific CI failure, filter to its harness
(e.g. `node tools/run-tests.mjs golf3d/shader-tests.html`). Reserve
`node tools/run-tests.mjs golf3d` for an explicitly requested full golf run.
Report failures, skips and timeouts explicitly.

For manual checks start a local server. The UI suite fetches `index.html` over HTTP.

```sh
node tools/serve.mjs 8899            # from the repo root, not from golf3d/
```

All three print the same summary line (`✓ N passed`, or the failures) and all
three set `window.DONE`, `window.PASSED`, `window.FAILED` and `window.FAILS`
for a headless driver to read.

| Page | Covers | Needs |
| --- | --- | --- |
| `tests.html` | Physics, pads and surfaces, walls and gates, scoring, course geometry. Includes a bot round on every course hole. No three.js or WebGL. It can tell you a hole is built wrong and can never tell you a shader is wrong. | nothing |
| `shader-tests.html` | The half the above structurally cannot do: compiles every shader for real through the real `render.js`, both water paths, the runtime quality switch, the uniform boundary, one `frame()`, and every theme. | a GL context |
| `ui-tests.html` | The page rather than the game: index.html's own markup under the real stylesheet, with the scripts stripped out. Sweeps every `var(--x)` in `style.css` for one that is undefined where the rule lands, and lights every chip to check a switched-on control still reads. See README → "The chrome, which neither suite could see either". | nothing |

And one tool that is not a suite. `turntable.html` draws the selected holes
from eight fixed angles — tee, plan, four compass bearings, a five-degree graze
and a hero shot — as one contact sheet per course, with `js/audit.js`'s findings
printed under each row:

```sh
node golf3d/tools/turntable.mjs                        # all courses
node golf3d/tools/turntable.mjs quarry --hole 4 --tile 640 --views graze,hero
```

It is the screenshot pass, done in one go rather than a hole at a time, and it
is how the geometry faults the suites structurally cannot see were found — see
README → "The pictures, which neither suite can see". Use the course and `--hole` filters for local changes. Broaden the views
when a shared builder changes. The sheets land
outside the repo and are not committed.

And the hole lab, which measures what the turntable photographs — ace windows
from a sweep of every line and weight from the tee, whether a putt at the flag
drops, the caddie's card (README → "The hole lab"):

```sh
node golf3d/tools/hole-lab.mjs works --hole 2         # one hole, the full sweep
node golf3d/tools/hole-lab.mjs --coarse               # every drawn hole, ~15 min
```

Run it after moving a drawn hole's tee or cup or anything on the line between
them; `hole-lab.html?course=<id>` draws the same traces on the hole's plan.

And before choosing where a pin goes, the map of where shots finish with no
pin at all (README → "Where the ball finishes"):

```sh
node golf3d/tools/rest-map.mjs cinder --hole 3 --club mallet
```

And for the long game, the card a person would score rather than the perfect
one (README → `tools/human-check.mjs`):

```sh
node golf3d/tools/par-check.mjs keys                  # the perfect bot: the hole's shape
node golf3d/tools/human-check.mjs keys --rounds 12    # the bot with hands: is it fair
```

Run both after reshaping a long hole. And after sculpting a green, the
guardrails PLAN.md §0 sets for it (peak slope, the cup's flat pocket, the
seam to the collar), printed per green with where each worst point is:

```sh
node golf3d/tools/green-check.mjs parkland            # exits 1 on a broken rule
```

Also: `courses.js` is one scope, so a new helper named like an old one
silently replaces it everywhere (a `bank` once broke every mini-golf gate).
Grep `function <name>` before adding one. The perfect bot strikes every ball where
it meant to, so it cannot tell a needle from a fairway; Coral Keys scored ten
under for it and was the course people found too hard.

`shader-tests.html` skips its GPU half with a note (not a failure) when there
is no WebGL, so it is safe to run anywhere; on this box it runs on SwiftShader:

```js
chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
```

Same launch for driving the game itself, where `?course=<id>&hole=1..6&weather=<id>`
jumps straight to a hole under a chosen sky — which is what makes a before/after
screenshot pair reproducible.

**Neither suite replaces looking at it.** They prove a shader compiles, links,
and has the uniforms it declares; they say nothing about whether the sea looks
like a sea. Screenshot anything visual.

### Why `shader-tests.html` watches the console

**A GLSL compile failure does not throw.** three.js writes to `console.error`
and carries on drawing nothing, so a screenshot that looks plausible is not
proof a shader compiled, and a `try/catch` will not catch it either. The suite
therefore spies on `console.error` *and* asks the driver directly
(`getProgramParameter(p.program, gl.LINK_STATUS)` over `renderer.info.programs`).
If you add a shader test, do both — one alone will miss cases.

The tests are mutation-checked: breaking the pretty path alone, the plain path
alone, an `#endif`, the wave LOD's placement, or either side of the JS/GLSL
uniform boundary each fails a *different* named assertion. If you change the
suite, re-run that exercise — a shader test that cannot fail is worse than
none, because it reads as coverage.

## Designing a hole

The owner's standard for a course is **variety and the right level of
challenge** (v1.146.0–v1.147.0: "the courses are a bit too similar and don't
really have the game play feeling"). What that has meant in practice:

- **Start from the plan, not the furniture.** Look at the course's contact
  sheet (`tools/turntable.mjs <course> --views plan,tee,hero`) before drawing
  anything. If the new hole's plan is a shape the course already has — and
  above all if it is a rectangle with something across it — change the plan.
- **Build a hole round one thing only it does**, and let the ground or the
  machine do it: a wall the ball climbs, a ramp it runs away down, a blade
  that carries it. A hole that is level and played along the floor is the
  same hole whatever is stood on it.
- **Measure it, in this order**: `rest-map.mjs` for where a pin can go,
  `hole-lab.mjs` for the ace share (README → "The hole lab" has the bands: an
  opener 0.3–0.9%, a skill hole 0.1–0.3%, a closer 0.05–0.15%), then the
  turntable and the game for what it looks like. Every par 3 should have a
  bold line a person can read from the tee and a safe way that costs a stroke.
  When the owner calls a mini hole too hard, measure that with
  `tools/human-check.mjs <course> --hole N --rounds 40`: it plays mini
  courses too, and its average, worst round and splashes are what a person
  feels — Over the Top's ace share was in band while it averaged 3.75
  (RATINGS → v1.365.0).
- **Nothing stands in the way just to make a hole harder (the owner,
  2026-12-25).** Of the old holes: "a simple square box just to make it
  "harder" by some scoring function. I tried to remove that so it was some real
  challange and fun gameplay design." The scoring function was ours: a rule that
  a putt at the flag never drops, passed by dropping a box or a post on the line.
  The rule is gone (v1.540.0) and the ace bands above are a reading, never a
  reason to add furniture. If a hole is too easy, change its idea: the plan, a
  curve to ride, an open edge past the pin, a swell, a machine to time.
  `tests.html` fails any loose plain box on a mini hole ("Should be Outlawed on
  any map").
- **Curves are smooth.** The owner, circling the facets on The Cone: "Non smooth
  in my mind." Corners are round (`roundCorners` gives each the largest that
  fits), a turn is an `arc` and not a 45° board, and mini ground is lit off its
  own slope (`fieldNormals`), so do not coarsen it with `pad.res`.
- **From the scores of 2026-12-24:** lava
  wants a timing challenge and an ace you can reach; a gravity hole goes round
  the *outside*, tilts less than a right angle where it can, and shows its field.
- **The suite is there to catch faults, not to pick the design.** If a test
  fails a hole that plays well and looks right, read the test before bending
  the hole: ask what fault it was written to catch and whether this is one.
  Narrow the test to the fault (and say why at the site) rather than work
  round it — a box where a rock was wanted, a tee moved off a rim, a pad left
  square. Do not loosen the ones that are the game's own rules: a needs-loft hole has no way along the floor, a green
  holds a ball, the audit's geometry faults.
- **A count is a floor, never a quota.** "There are N bunkers to check" exists
  so a check cannot pass by finding nothing. Rebuilding a hole may move it.

### The worked example: Burnside's burn (v1.359.0)

The owner on the result: "Nice! More like that, give as good example for
future fixes and maps." What it did, in order, and what to copy:

1. **Started from something the owner pointed at.** The scenery creek past
   the stakes looked right to them ("That should be part of maps design
   instead of just being background decor"); the hole's own hazard, a blob
   pool, did not. Take the owner's notes and screenshots literally.
2. **One hazard that asks two questions.** A burn that winds through the
   inside of the dogleg and turns back short and right of the green: off the
   tee, carry it across the corner or go up the left; on the approach, it is
   all along the right. One feature, a decision on two shots, and a safe way
   that costs a stroke. Not a bar ruled across the fairway — which is what
   most of the game's other burns still are (PLAN.md §0a).
3. **Shaped like the real thing**: a line of points that bends twice,
   `burn()` to wobble its banks, `keep`s along it so one water level fills it,
   and the bank dressing (`dressBurn`: grass to the water, a wandering
   mud/gravel beach, reed clumps). Nothing drawn on ground in play that the
   ball would pass through — no stones on the bank.
4. **Moved what it displaced** (the crags onto the island, a bunker into the
   landing area) and ran the audit until it was clean.
5. **Measured both bots against master**: `par-check.mjs` for the shape and
   `human-check.mjs --rounds 12` for fairness. The rework made the hole a
   little harder (3.25 → 3.33) and put water in play (0 → 0.08 splashes a
   round). A rework that leaves those numbers where they were changed paint
   — Long Meadow (v1.360.0) had two burn lines that looked right and moved
   nothing, because the driver flew both; the third, where the driver
   actually came down, took it 3.42 → 3.92. Put the hazard where the bot's
   shots land, not where it looks good on the plan.
6. **Looked at it from where it is played** — tee, behind the green, a low
   graze (`turntable.html?…&views=eye&eye=x,y,z&at=x,y,z` places a camera) —
   before shipping, and wrote the hole's new line into README's table,
   HANDOFF and RATINGS.

### Landform moves (the owner, v1.394.0–v1.395.0)

On The Tarn's raised green: "a great example and good improvement. This kind
of dynamic maps i want more of more variety!" — and then "a very cost
effective method to make a lot of the long games more interesting … apply it
to many maps in an effective way without compromising quality". The queue is
PLAN.md §0a item 4. The moves, all `field` bumps added with `shape` (or a
`moor`'s `bumps`) on a long hole:

| Move | Helper | What it asks |
| --- | --- | --- |
| Raised green | `mesa(cx, cz, R, r, a)` | an uphill approach to a hidden surface; short comes back down the face (The Tarn) |
| Amphitheatre | `channel(cx, cz, R, r, a, a0, a1)` round the back of the green | long approaches feed back to the pin (The Avenue) |
| Hogback | `trough(x0, z0, x1, z1, r, +a)` down the landing | pick a side; a ball on the crown kicks off (The Avenue) |
| Swale | `trough(…, -a)` across the landing | a full drive runs into it and leaves a blind pitch; lay back to stay up (The Sandhill) |
| Side ridges | `ridge(x0, z0, x1, z1, r, a, n)` in the rough | a valley landing, sidehill lies for the miss (The Tarn) |
| Sunken green | `mesa(…, -a)` | a green in a dell, hidden till you are over it — feeds approaches in, so it needs a hazard beside it to cost anything (Mill Pond) |
| Knoll / spur | `hill` or a short `trough` where the drive finishes | the full drive ends on a sidehill shoulder; hold back or pick the flat side (Kindling, The Punchbowl) |
| Dug bunkers | automatic (`courses.pits`) | — |

**Classic greens to borrow** (researched v1.585.0). What the famous holes
share: the ground does something the player can use, and the safe side costs
the next shot. All four are used once each now, so the next one needs a new idea.

| Green | Shape | Why it is fun | Here |
| --- | --- | --- | --- |
| Redan (North Berwick 15) | leans away from a bank on the near corner, bunker on the pin's side | aim away from the pin and watch it roll round | Kindling: a `hill` on the corner and a sunk `terrace` round the pin; the feed was checked by launching balls at it with `G3.physics.launch` and `advance` |
| Biarritz | deeper than wide, a trench the whole way across | the distance matters, and a short ball must climb out | The Dell: a `spine` of r 4.6, a −0.4 |
| Road Hole (St Andrews 17) | shallow, on the slant, a pot bunker in front | only one side of the fairway opens the green | Twin Lakes: `slantGreen`, which turns and pinches the outline. The green alone did nothing; it took moving pot and pin until shots scattered from both sides came out different |
| Double plateau | two raised parts over a low front | three small greens in one | The Slide: two `terrace`s of r 4.3, a 0.375, 9 apart |

**Landmarks to play at** (v1.591.0): when a hole is sound but forgettable, one
big built or natural thing on the line does more than another bump. It must be
solid only where a ball goes, stand a drive's flight away so it fits the phone
picture whole, and leave the bot's score to the ground. Used: a viaduct with a
train (Bell Heather; README, "The viaduct") and a rock arch (The Rim; README,
"The arch") and a broken ship (The Atoll; README, "The wreck"), which all frame
the flag; and a glacier (Two Fords; README, "The glacier"), which moves the
ball instead; and a windmill (The Long Strip; README, "The windmill"), which is
timed. More of those two kinds before a fifth frame.

**Nothing on the line from the tee to the flag** (v1.604.2; the owner: "Is the
flag inside the rock?"). Four straight holes had a boulder, an ice tower, a fir
or a dune exactly there. Put the obstacle beside the line, or a pair with the
flag between them; `node golf3d/tools/flag-sight.mjs <course>` says what is in the way.

To fire balls at a hole in Node, start them from `{ x, z }`, never from `hole.tee`: its
`y` is the turf, `createWorld` takes it for the ball's middle, and every drive
runs along the ground.

Sources: golfmonthly.com "Redan green, what is it", linksmagazine.com on North
Berwick's fifteenth, golf.com "Five template golf hole designs".

The loop that keeps it cheap and honest, per hole:

1. `node golf3d/tools/human-check.mjs <course> --hole N --rounds 16 --landings`
   says where the drive and the second finish. Put the landform **there**: the
   Sandhill's first swale sat four units past every drive and moved nothing
   (2.75 → 2.75); moved under them, 2.75 → 2.92.
2. Size it to the turf: the steepest a cosine profile gets is `a·π/2r`, and on
   a flat fairway row that has to stay under about 0.28 (HOLD.fairway 0.32,
   less any `sz` the row already has). A mesa's top `R` must be at least the
   green's long radius plus 0.5, because a green does not take the ground's
   humps. Run `tests.html`; "a green — and a written fairway — holds a ball"
   names the worst point if it does not.
3. Both bots on the hole, against master; a number that does not move is paint.
4. `node golf3d/tools/before-after.mjs <course> --hole N` — by default the
   tee and `approach` views, which need no coordinates (`--near N` moves the
   approach camera; on a dogleg its straight line runs through the trees, so
   give a `--shot eye@at` there, and check a hand-placed eye is not inside a
   rock or a tree). Send the owner
   the pair, and write anything that looks off into PLAN.md §0a item 5 before
   moving on — fixing it then or not.

### Classic mini golf (the owner, v1.283.0–v1.285.0)

What the owner asked for when Seaside Green was rebuilt, and what building it
taught. README → "Seaside Green was rebuilt" has the hole-by-hole table.

- **Classic means flat floors and nothing moving but the ball.** "I don't want
  a slant on the floor, they should be flat." A tilt is invisible from the tee;
  on a classic course everything that turns the ball must be something the
  player can see — a rail, a door, a curve, the edge of the water.
  Slopes, gates and machines belong on the adventure shelf. The one exception
  is the owner's own: **Half Moon Park** (v1.324.0) is the classic "half moon"
  — a ramp with a round top and a guarded cup at its foot — and its slope is
  made visible (kerbs that climb with it, a painted foot line). README →
  "Half Moon Park". Do not take it as licence to tilt other classic floors.
- **Use the real classic repertoire, in climbing order**: a big round corner,
  a dogleg, a hairpin round a curved end, a windmill/lighthouse with a door,
  an island green over a bridge, a railless closer over water. Look the
  genre up rather than inventing furniture.
- **Round segments are welcome** (`pad.round`, the `rounded()` helper beside
  Seaside): a curved end the ball can ride, a round island back, a round stage.
  A round edge inside a `gaps` rectangle has no rail — "no back board if you
  put too hard" is a good closer: overhit and it is in the water.
- **Size ace lines to the mallet after its rails.** It runs ~16 units on open
  green but only ~10–12 once it has come off a bank or round a curve; a curve
  bleeds more pace than a 45° bank. Seaside's first Bend (~17 units off one
  bank) and the Hairpin's first pin (bottom of the return leg) had no ace at
  all. Use `rest-map.mjs` to see where full-weight balls actually stop, and put
  the pin there.
- **A Z (two opposite turns) has no one-shot ace**: after the first curve the
  ball runs along the far rail and meets the end wall head-on. And a Z whose
  legs overlap in x lets a straight diagonal reach the pin, which breaks the
  straight-putt rule. That is why Seaside has a hairpin instead of a
  lightning bolt.
- **A lofted club on a water hole will usually make the straight chip at the
  flag drop.** On a classic course, take it out of the bag rather than build
  round it.
- **Put props off the hole and into the backdrop.** A palm stood in the sea
  next to a lane looked wrong; the palm island out in the bay (`life.js →
  isle`) reads right.
- **A splash has to read for a ball rolling in at walking pace**, not just a
  hard landing: `groundfx.splash` draws a solid crown and jet at a floor size
  for that reason. Keep that floor if you touch it.

### Adding a long-game course

The steps, in order, so a new course is not built by rediscovering them.
README → "Ashdown Park", "No fence on the long game" and "Whinstone Links"
have the vocabulary behind each one.

1. **Plan the six holes before writing a row.** Look at the other long
   courses' contact sheets and give each hole a plan none of them has (the
   rules in "Designing a hole" above apply here too).
2. **Write each hole in `courses.js`** next to the other long courses:
   `commons` rows for the ground (fairway and rough, with `sz` for climbs),
   `tilt` for a cross-fall, `shape` with `hill`/`massif`/`ring` for
   landforms (inside flat rows, see "Things that will bite"), `pond` + `mere`
   or `burn` for water *before* the inlays, `inlay` for greens, bunkers and
   tees, `forest`/`tree` for trees (with `clear` round water and greens),
   `widen` for the stakes. Each hole goes through `build` with `long`,
   `shaped` and `open` set.
3. **Register it** in `G3.COURSES` (`group: 'long'`, a name, a blurb, a
   theme). A new theme also needs: an entry in `themes.js`, a `LOOK` in
   `life.js` (flowers, scrub, birds), a weather list in `weather.js`, and a
   flag in `flag.js` (`DESIGNS` under the course id, `THEME_DESIGN` for
   the theme). Any new decor kind is drawn in `render.addDecor`.
4. **Measure it**: `tools/par-check.mjs <id>` (the hole's shape: every drive
   should leave a real second), then `tools/human-check.mjs <id> --rounds 12`
   (is it fair for a person), then the turntable for what it looks like.
5. **Write it down**: a row in README → "The courses" and a section under the
   other long courses with the hole table and the two bots' scores.
6. Bump the version and follow Verification above.

**One piece of ground for all six holes** (Lyngvik Links, README → "Lyngvik
Links"): build the ground, water, trees and bunkers once in a memoised
function and hand the same arrays to every hole, with the fence as the list of
rectangles round the whole property. Then nothing about the ground may depend
on which hole is being played: set `calm: true` (hummocks are seeded off the
hole's name) and `estate: { keeps }` with every tee and cup, which makes
`build` skip the bunker lips so you lay them once with `lips()` (each bunker
carries `from`, the tee of the hole it guards). Pass `multi: true` to
`commons` so rows with several fairways are still mown. Add a `pin` at
every other hole's cup and tee markers at every other tee, or the course
looks like one hole on a big lawn.

## Things that will bite

- **Curio Hall and all long courses build on first use.** For changes to
  names or pars, follow the `js/clubs.js` regeneration note in [README.md](README.md).

- **`showModal()` right after going fullscreen is a dialog nobody sees.**
  Fullscreen lands a moment later, above it in the top layer, and the page
  covers the dialog. The trip to a real course (`#tee-trip`) was hidden this
  way whenever picking a course also went fullscreen. It uses `show()` with
  a z-index. Screenshots taken by opening the dialog by hand miss this:
  press the real button.
- **A phone does not always say a finger was lifted.** Anything that holds a
  gesture (`swipe`, `look`, `pointers`) must be able to recover from a missing
  `pointerup`. The swing pad could not until v1.452.3: one lost release and it
  refused every later press, through a restart too (an iPhone, 2026-12-22; the
  tell was the last club's scale on the pad and no "Pull down, swipe up").
  `game.js → dropSwipe` is the way out; test by swallowing `pointerup`,
  `pointercancel` and `touchend` on the window, then swinging again.
- **Live worlds are on at the start of every visit, on every device, and
  nothing remembers an "off"** (the owner, v1.155.0, v1.167.1, and v1.186.1:
  "always on as default … each start it refreshes to on"). The switch in
  Settings and the frame-rate net in `render.js → stepPlace` turn them off for
  that visit only (`R.liveSession`). There is no stored setting and no
  "unfinished build last time" check any more: three times something stored or
  inferred at load turned them off for the next visit (a safety net writing
  the setting; a world-building mark read as a crash, which a phone's closed
  tab looks exactly like). Don't add one back.

- **A tour hole is not a course hole, and the course rules are not its
  rules.** `portals.js → world()` builds every one open, unrailed and
  unstaked, and `tests.html` holds them to their own short list. The hole
  lab's ace bands and "a putt at the flag never drops" are the drawn
  courses'. After touching one, run `node tools/portal-check.mjs`. The one
  thing it does share since v1.231.0: a tour hole with a fairway (and every
  forged map) is played as the long game — `G3.longHole` is `hole.longGame`,
  wherever the hole lies — so its air, ball, tracer and chase are the long
  courses'.
- **Seen from the tee, +x is the player's left.** A hole is played up +z,
  and three.js is right-handed, so a pad at a larger x is on the left of the
  screen. Write blurbs, captions and comments in the player's frame: The
  Orrery's said "while the arm is on the left" for 66 versions about an arm
  that was on the right (RATINGS → v1.369.0).
- **A long hole has its own ball and cup.** Ask `G3.ballR(hole)`,
  `G3.holeR(hole)`, `G3.cupDepth(hole)` and physics `stepUp(hole)` how big
  they are; `CONFIG.BALL_R`, `HOLE_R`, `CUP_DEPTH` and `STEP_UP` are the mini
  golf numbers, right only for something that is only ever on a lane. README →
  "The long game is drawn at its own scale".
- **A touch screen builds four grass layers, a computer six**
  (`DW.SHELL_LAYERS`), and far off only the top one is drawn, over ground that
  is left out. So a count of layers from anywhere else has to be capped by it:
  High asked for six, and for two days phones and iPads on High had no far
  greens or fairways (v1.483.0 to v1.522.1). A blank brown wall across a hole
  is the inside of missing ground. Take pictures on High with touch emulated
  (`hasTouch`, `isMobile`) as well as on Auto and Low.
- **The renderer is several files** (v1.437.0): `render.js` and the
  `render-*.js` beside it (README → the file table). Docs and comments that
  say "render.js → addTree" may mean one of them; grep `js/render*.js`. A merge
  that conflicts on a block missing from `render.js` means that block moved:
  carry the change to the file that has it now. Use another file's name as
  `DW.name`, and never while loading.
- **A size goes in the size table, not at the site** (v1.435.0). Mini golf,
  the long game and Home Turf share all their code at three scales, and most
  Home Turf faults were one number sized for the long game. `config.js →
  G3.SIZES` has a row for each; read `G3.sizes(hole).<field>`, and give a new
  field a value on all three (tests.html checks). `G3.realHole` is for
  behaviour, not for `real ? 0.02 : 0.25`.
  The same goes for the blade sheet: `render.js → GRASS` has a `tile` for the
  long game and for real courses, because grass drawn for the mini golf ball
  breaks into ball-wide flakes under a smaller ball's camera (v1.436.2).
- **Real-course (Home Turf) changes must be gated on `G3.realHole(hole)`, never
  `G3.longHole(hole)`** (the owner, 2026-12-16: "I only wanted the changes for
  real maps … default should mean different camera settings as well for the
  different styles"). Home Turf runs at life size (real ball/cup/flagstick/cloth,
  42% playback, closer address seat, smooth steady follow) while non-real
  long-game courses (Parkland, Links, Coral Keys, Ashdown Park, Whinstone,
  Lyngvik, World Tour fairways, Forged) keep their own scale — original unscaled
  flagstick and cloth (`pin.scale = 1`, `swivel.scale = 1`), `LONG_BALL`
  ball/cup, 90% playback, and wide `Chase` as their default camera. Never let a
  real-course tweak bleed into `G3.longHole(hole)`. Camera **`Default`** is
  style-aware (`camtune.js → forHole(hole)`, called from `game.js → loadHole`):
  smooth follow (`STEADY: true`, `PUTT_FOLLOW: true`) on `G3.realHole(hole)`,
  wide `Chase` (`STEADY: false`, `PUTT_FOLLOW: false`) on other long-game
  courses; explicit presets (`Chase`, `Follow`, etc.) stay fixed across styles.
  `STEADY: true` is the v1.417.0 flight camera (render-camera.js `flightCam`: lag,
  pull-back, lens spline, bank, brake, per club), so it is real courses' Default
  and the `Follow` preset. On real courses, though, `LONG_CAM.PLAN.ON` swaps it
  for the planned camera (`planCam`, v1.420.0), which reads the shot's path
  flown ahead at the strike; the owner tunes it in the camera panel's Real
  courses section, with ↺ Again to replay a shot (README → "The dev camera
  panel"). **Default is now the camera director on both styles**
  (`LONG_CAM.DIRECT`, js/director.js, README → "The camera director"): close
  on real courses, the wide Chase distance (`DIRECTOR.FAR`) on the other long
  ones. The owner had kept the long courses off the flight camera
  (2026-12-16: "Keep the original long game for now") and on 2026-12-21 asked
  for the smoothing there too ("perhaps also for the long game courses"). All
  of the above is what plays when the director is off or let go of. Tune the
  director's wish or its smoothing; do not add a speed cap on top of it.
- **An endless hole moves; a tour hole does not.** A place with `drift`
  (endless.js) is re-anchored every frame along its world's flight and can
  change world mid-hole (`g3-world-cross`), so anything that caches a hole's
  anchor or assumes `place.world` is fixed for the hole is wrong for it.
  README → "Endless". After touching the generator, the ENDLESS section of
  `tests.html` is the check; the ride is only seen live (`?course=endless&live=1`).
- **`vendor/portals/` is somebody else's, under CC BY-NC-SA 4.0, and is not
  edited.** It is the whole of release s8f now (471 worlds); after dropping
  in a newer one, run `node tools/portal-index.mjs`. It is Portals' engine and worlds on three.js r170, a second
  three.js beside this game's r128; they never share an object. Everything
  that adapts it is `js/backdrop.mjs`. On WebGL2, `backdrop.mjs` passes
  `new Engine(canvasProxy, ...)` golf3d's own `WebGL2RenderingContext` (never
  the real `<canvas>` element, because r170's `setSize` would resize it), sets
  `composer.renderToScreen = false`, and binds Portals' already-on-GPU color RT
  and hardware `DepthTexture` directly into `render.js → addWorldPlate` via
  `properties.get(tex).__webglTexture` (zero-version dummy textures). Any GL
  hand-off between r128 and r170 — including async `_prepare` slices between
  frames — must go through `render.js → claimGL` (`gl.bindVertexArray(null)` +
  `renderer.resetState()`), and unpack `pixelStorei` (`UNPACK_FLIP_Y_WEBGL =
  false`, `UNPACK_PREMULTIPLY_ALPHA_WEBGL = false`, `UNPACK_ALIGNMENT = 4`) must
  be reset before `new Engine()` so r170's 1×1 `texImage3D` placeholder textures
  do not hit `GL_INVALID_OPERATION`. When WebGL2 sharing is unavailable (or
  `window.__G3_FORCE_TWO_CANVAS = true`), it falls back to the offscreen
  `w × (h + dh)` canvas (color in top `h` rows, 16-bit log depth in bottom-left
  `dw × dh`, uploaded with `texSubImage2D`). README → "The World Tour" has how
  a hole is fitted and how to look at one (`?world=<id>&live=1`,
  `G3.backdrop.debug()`). The suites cannot see live worlds.

- **A `color-mix()` over an undefined custom property is a dropped
  declaration, not a fallback colour.** The picker's tint used to be declared
  on `.course-list` and the draw panel is a *sibling* of that list, so every
  tinted rule in the panel was thrown away at computed-value time — and what
  the elements got instead was `unset`, which is `currentColor` for a border
  and the inherited value for a colour. The block shipped drawn in white
  outline and looked deliberate. `#menu .modal-inner` owns the fallback now;
  `ui-tests.html` sweeps the whole sheet for the same shape.
- **`.on` is dark ink on the accent, so anything that repaints a chip's
  background has to repaint its colour too.** Both compact-layout rules set a
  background at a specificity that beats `button.chip.on` while saying nothing
  about the ink, which left the three chips that are lit at boot — and ☰ the
  moment its panel opened — painted #06212f on navy. The answer is
  `body.compact-ui button.chip.on`, after both of them. If you add a third
  surface for chips, add its state rule in the same breath.

- **The lit materials hand three.js an sRGB hex as a linear albedo, on
  purpose** — that is the palette, not a bug to fix. The two unlit shaders (sky
  and water) convert properly via `lin()`; the fog colour is deliberately left
  unconverted in both, because it has to match three.js's own fog on the lit
  materials. See README → "Light".
- **Water and sky are raw `ShaderMaterial`s** in `js/shaders.js`, written as
  arrays of GLSL source strings. The turf is a third thing: four fragments
  spliced into three.js's Lambert via `onBeforeCompile`. Changing any of them
  means reading GLSL, not setting a property.
- **A wall may move five ways**: `move` slides it, `spin` turns it round,
  `swing` sweeps it between two angles and stops at each end (a flipper),
  `sails` turns a windmill's four sails in the upright plane (`mill`), and
  `orbit` carries it round a point (`dial`, a turning ring — a dial is
  drawn whole, as `R.movers`' `dial`, and its chords share one angle).
  Anything that filters for movers has to ask about all five — the renderer's
  `R.movers` (sails are a `rotor` there, not a box), the tests' gate-window
  assertion and the bot's "does this hole need a wait before striking", which
  missed flippers until v1.66.0. The editor has its own copies (a ported
  gate-window assertion, ghost boxes, a plan-repaint trigger, `cloneShape`,
  its export); those wait for its catch-up, per the standing instruction.
  The minimap draws sails as the line they turn in. If you add a sixth kind of
  motion, grep for `w.move || w.spin` before you do anything else.
- **A pad may now *do* something as well as be somewhere**: `push` is a
  travelator, `spring` a launch pad, and a hole's `warps` are pipes. All three
  are read by `physics.js` alone and drawn from that same data by `render.js`,
  so there is no second list of scenery to keep in step — see README →
  "Adventure golf". The one that bites: a launch pad is an **inlay**, and an
  inlay loses outright to ground lifted above it, so anything with a motor in
  it needs the ground under it kept flat (`courses.machineKeeps`).
  A hole's `loops` are the fourth: a track the ball is carried round, and
  while it rides (`world.ride`) the step skips the ground, the walls and the
  cup entirely — so a new per-step rule that has to hold on a loop goes in
  `rideLoop`, not after it. A pipe's trip is the same kind of ride
  (`world.warping`, `rideWarp`), and the same goes for it — README → "The
  wormhole".
- **The intro flyover ends *at* the live seat, not near it.** `flyover.js` is
  handed the pose `render-camera.js`'s `seatFor` has just worked out and makes it the
  last key of the path, re-read every frame; that exactness is the whole
  hand-off. The last leg to it is not flown, though: since v1.188.0 the sweep
  is an orbit cut at `plan.cut` while still travelling, and a wipe carries
  the picture of that frame off while the camera pushes in on to the seat
  (a real course flies `film` instead, tee to flag, and is cut the same way)
  (README → "An orbit, and the end of it is a wipe"); a skip goes the same way. Anything that adds a second copy of the seat arithmetic, or that
  rounds the last key, breaks a named assertion in `tests.html` rather than
  merely looking slightly wrong.
- **A landform's skirt lands in whatever row it falls in, and the row has
  already spent part of the fairway's angle of repose.** A crest is about 0.2
  of gradient at its steepest, a climbing row is 0.15 to 0.22, and they add
  where their signs agree — so a crest whose disc overlaps a tilted row puts
  the fairway over `CONFIG.HOLD.fairway` and the ball will not stay on it.
  Every landform on the two parkland courses is placed inside a *flat* row for
  that reason, and the assertion that catches it is "a green — and a written
  fairway — holds a ball everywhere on it". Widen a hump rather than shrinking
  it: height comes from `a`, gradient from `a/r`, so `massif` gets tall by
  getting broad.
- **A ravine deeper than about a unit needs banked walls or it is not a
  hazard, it is a trap.** Nothing in the bag gets a ball out of a lie hard
  against a two-unit cliff. And the two sides want different widths — a near
  wall wide enough to play out of is a ramp a drive bounces clean across the
  gorge off. See README → "The gorge".
- **A pad's rectangle is not its outline any more.** `build` rounds a fenced
  hole's outside corners (`pad.round`), and a `road` (`pad.lane`) is a curve
  whose box is only its bounds, so anything new that reasons about
  where a pad's ground is must ask `physics.padContains` rather than read
  `x`/`w`/`z`/`d`, and anything that draws a slab goes through `slabShape`.
  README → "Rounded corners".
- **`courses.js` is one function scope, so a helper's name must be new.** A
  second `function crag(…)` (Hakone's, v1.352) was hoisted over the shared
  one and broke every course that called the old `crag` — NaN meshes, NaN
  walls and a hung `tests.html`, with no error at the site. Prefix a course's
  helpers (`hakCrag`, `hakRock`) and check
  `grep -o "^    function [a-zA-Z_]*" js/courses.js | sort | uniq -d` is empty.
- **Trees and rocks with no `y` are seated on the ground by `build`.** Naming a
  height by hand is a second copy of the height field; the copies drift the
  first time a row is retilted, and the tests measure it now. Seating is off the
  prop's **middle**, and the check is over its whole **footprint**: where the
  ground rises across a stone it is the stone's *height* that gives, not its
  base. Lifting it instead opens the same gap on the downhill side, which is a
  boulder hovering over the grass — see `PROUD` in `courses.js`.
- **The long game's ground falls away; the mini courses' does not.** An open
  hole gets a `skirt` — a bank read off its own edge, a bearing at a time, that
  gets from the course down to `theme.surroundY` instead of taking the whole
  drop in one edge. Two things it depends on: the march starts at the *pads*,
  never at `hole.bounds` (those are the property line, and the ground runs past
  the stakes — start there and the march reports the middle of a fairway as the
  edge of the world), and `addSurround` is handed the plan so its flat apron
  reaches past the bank. Widening one without the other puts the surround's
  noise through the hillside. See README → "The skirt".
- **A disc on a real course floats, and there is no ground under it.** A green
  is drawn 13 cm (`discLift`) over turf that `cutUnder` has taken away, so its
  rim needs the lip `discTerrainGeometry` turns down into the grass, or a ball
  lying below the green sees the trees through the gap (Sveg 1, v1.434.8).
  And `cutUnder` may only drop a triangle that is under the discs all over,
  not just at its corners. `shader-tests.html` → "No gap under a green" holds
  both; look from a ball's height, below the green, as the tee view hides it.
- **A hole full of water has to be held up by something.** A water rectangle on
  a course whose surround is not the sea has its surface wherever the hole says,
  which on a quarry hole is most of two units above the quarry floor. Without a
  rim that is a slab of water floating over the desert; `render.addBank` puts
  one round it, level with the water and never above it. Above it would be a
  wall the ball goes straight through, and the shoreline is a splash.
- **`Math.hypot` does not belong in `physics.js`, and the reject in
  `collideWalls` must come before `wallBox`.** Both look like de-idiomatised
  code and both are load-bearing: hypot costs ~15x `sqrt` for an overflow guard
  nothing here needs, and the reject measured off an already-built box pays the
  transform it exists to skip. Between them they were about half of the
  predicted path. There is a note on each at the site; read it before tidying
  either back.
- **The number of lights in the scene must never change.** Every lit
  program is compiled for a light count. A light that is added, removed or
  hidden recompiles the whole course and bag on that frame, which is a
  stall on a phone. Dim a light to zero instead (`bag.js → lightRig`,
  `render.js → passLights`). `shader-tests.html` → "Nothing is compiled
  while a hole is played" catches it. README has the rest (v1.176.0).
- **Noise with a `fract()` hash can rule straight lines on a phone and look
  fine here.** The hash blows up rounding, and a phone's compiler rounds a
  corner two ways in the two cells that share it. Sveg 2's lichen ended in a
  hard edge on the owner's phone and in no screenshot from this box
  (v1.437.1). Broad noise on the ground or sky goes through
  `shaders.js → LATTICE`, which is exact. To see what a phone may draw, fold
  the hash by hand (`fract(i * K + e * K)` for `fract((i + e) * K)`) and
  look: that reproduced the owner's screenshot line for line.
- **The pretty water path is `#ifdef PRETTY` inside the one water shader**,
  flipped by `render.setWaterQuality()` and remembered in `localStorage`. Keep
  both paths in that single source — a forked copy will drift — and keep the
  wave level-of-detail *outside* the ifdef: it is an aliasing fix both paths
  need, not an effect.
- **Do not resolve `FX.rt`'s MSAA depth/stencil buffer (`postfx.js → renderToRT`).**
  three.js r128's `updateMultisampleRenderTarget` passes `DEPTH_BUFFER_BIT |
  STENCIL_BUFFER_BIT` to `gl.blitFramebuffer` whenever `rt.depthBuffer` /
  `rt.stencilBuffer` are true. D3D11 cannot hardware-resolve multisampled
  `DEPTH24_STENCIL8`, so ANGLE falls back to a CPU staging copy
  (`Blit11::CopyDepthStencil`, ~31% of GPU thread CPU) for a resolved depth
  buffer `postfx.js` never reads. `renderToRT` binds `FX.rt` first (so first-use
  `setupRenderTarget` allocates the 24-bit MSAA depth-stencil buffer), then
  clears both flags around `r.render()` and restores them in `finally`.
- **A phone takes the graphics memory from a background tab, and canvases come
  back blank with it.** So a canvas texture is made with `G3.paper` and
  `G3.paperTex` (`config.js`), never `new THREE.CanvasTexture`, and anything
  *rendered* into a texture once is redone in `render.js → afterLoss`.
  Without that the course, flag and bag are black until a reload
  (2026-12-22). `WEBGL_lose_context` does not show it: it leaves the canvases
  alone. Send `Browser.crashGpuProcess` over a browser-level CDP session
  (Playwright `browser.newBrowserCDPSession()`), wait for
  `webglcontextrestored`, and compare screenshots.
- **Keep per-frame `rAF` free of DOM layout reads and hidden CSS animations.**
  Reading `offsetWidth` / `clientHeight` inside `loop()` / `frame()` right after
  HUD updates causes forced synchronous layout reflows (`render.js` caches
  `R.cssW` / `R.cssH` in `resize()`; `game.js` tracks `#swipe` via
  `ResizeObserver` and caches pin/shot tag dimensions on text change). Closed
  overlays that hide with `visibility: hidden` or `opacity: 0` (`.modal:not(.show)`,
  `.topbar-menu:not(.open)`, `.loader.gone`) must keep `animation-play-state:
  paused` so off-compositor animations like `.en-trail` (`stroke-dashoffset`)
  and `@property --door-run` do not repaint behind the 3D canvas every frame.
