# Loft Links — open work, in order of impact

What is worth doing next and why, ordered by how much of it a player would
notice. Same job as [`car/PLAN.md`](../car/PLAN.md) does for the cost
calculator: a place for the ideas that came up while working on something else,
so they are not rediscovered from scratch every time.

The architecture, the authoring vocabulary and the verification recipes are not
here — they live in [README.md](README.md) and [CLAUDE.md](CLAUDE.md). This file
holds only what has *not* been done, plus the findings that would otherwise have
to be worked out again. **When an item ships, delete it** — the commit and the
README say what was built; a "Done" list here only buries what is still open.
(Pruned to that rule in v1.278.0: the history that used to fill this file is in
`git log` and the README's per-course sections.)

---

## 1. Holes the lab still flags

What the hole lab, the rest map and the turntable still show on the drawn
courses, worst first. Measure with `rest-map.mjs`, then `hole-lab.mjs` (README →
"The hole lab" has the bands: an opener 0.3–0.9%, a skill hole 0.1–0.3%, a
closer 0.05–0.15%), then look at it. CLAUDE.md → "Designing a hole" is the
standard: change the plan, not the pin.

- (Sea Legs and Cold Store ace over 1%, but they are openers and are meant to
  be generous.)
- **Every Way Up (`orbital`, v1.340.0) has never been looked at.** It shipped
  on green suites without one screenshot: no turntable sheet, no game pass.
  Look at all six holes (`node golf3d/tools/turntable.mjs orbital --views
  plan,tee,hero` and `?course=orbital&hole=N`): the folds, the station theme
  and props, and above all the new convex-bend camera (`render.js →
  foldCamera`/`foldBlocked`) on Over the Hump, Giant Steps, Inside Out and
  Overhang, where the ball goes round an outside edge. Up the Wall's shelf
  uses the same camera now and needs a look too. The suites were also not
  re-run after its two merges with master (version-only conflicts).

## 1b. The suites outgrew the runner's time cap

`tools/run-tests.mjs` gives a heavy suite a fixed 360 s (`timeoutMs: 360000`,
line ~95). Run alone and uncapped on the owner's desktop at v1.337.0,
`tests.html` took 249 s and `shader-tests.html` 353 s. Under any other load
(another session's run, a stray headless Chrome) both go over the cap and are
reported as "browser timed out — the suite hung", which they are not. Raise the
cap, or make it an env setting, and check how close CI runs are to it. Sessions
running suites at once on the one desktop is the usual cause, so a suite run
there should first check that no other `run-tests.mjs` is going.

## 1c. Lyngvik Links (v1.341.0) — what is left

The shared-ground course (README → "Lyngvik Links") shipped on the owner's
"merge and push either way", before every check had come back.

- **Not yet seen in the game itself**, only on turntable sheets (plan, tee,
  hero; 0 audit errors). Play it on a phone (`?course=lyngvik&hole=N`) and
  look at what the turntable cannot show: frame rate with six holes of ground,
  trees and fescue drawn at once; shadow sharpness, since `bounds` is the
  whole property (~100 × 120) rather than one hole; the intro flyover, which
  orbits the middle of the property instead of the hole; and the minimap.
- **The bot with hands cannot always finish three holes** (`human-check.mjs
  lyngvik --rounds 8`, after push): 22.8 against par 23 overall, which is
  fair, but Back Down was UNFINISHED (capped at 12) in 2 of 8 rounds with 3.5
  putts a round, The Mere once (1 splash a round, over the pond) and The Long
  Strip once. A stuck lie or a green that will not hold a putt near Back
  Down's cup (34, 22.5) is the first thing to look for; then the Mere's carry
  (23 units over the pond, perhaps too much water for a mid-iron miss). Fix,
  then re-run with `--rounds 12` until nothing is unfinished.
- **The suites were still running at push.** The branch's `tests.html` was
  green apart from the counts and kinds the course added, which are fixed.
  If a later run is red, start here.
- **No flowers, scrub or field walls on it.** `courses.dress` reads
  `h.fence` as one rectangle (`f.w * f.d`), and Lyngvik's fence is a list of
  three, so the area is NaN and those loops place nothing. Use the extent of
  `physics.fenceRects(h)` instead, and check that the shrubs and walls still
  land out of bounds round an L-shaped property.
- **Fescue is scenery only.** A stand plays as the rough under it. A deeper
  lie in fescue would be a new surface (§2 below), not a dressing change.
- **The club's shadow under a low sun** draws a long dark wedge across the
  tee on holes that play east (Lyngvik 2 and 4 show it clearly). This was
  there before Lyngvik; it is just most visible here.
- **Load cost**: building the shared ground, its lips and the fescue adds
  about 0.6 s to loading `courses.js` (`lyngGround` is memoised, so it is
  paid once, not six times). The bunker lips are most of that.

## 2. New surfaces and hazards — the owner's ask (v1.186.0)

The owner: "think of new kinds of surfaces we could add … some gravity tiles
(so you can play either on the wall or upside down on some gravity bending
maps) or some new hazards like lava or something else you can come up with."
Lava and the cooling crust shipped (v1.225.0, README → "Lava, and the crust"),
the turntable (v1.279.0), speed tiles and rubber (v1.280.0), magnet strips (v1.290.0), and gravity
tiles (v1.284.0) — README →
"Adventure golf" has all of them. Mud was dropped: sand already plugs a
landing ball and keeps 0.02 of its speed, so a bog would play as a bunker.
Every one of the rest follows the rule the machinery already keeps (README →
"Adventure golf"): **one piece of data on a pad or a hole, read by
`physics.js` alone and drawn from that same data by `render.js`**.

Constraints already in the code that shape all of them:

- **The physics is a height field.** A pad is a footprint with a height and a
  gradient (`padHeight`), and "down" is always −y. Nothing can stand on a wall
  or a ceiling in that model, so gravity tiles are done by *folding*.
- **Gravity belongs to the hole, not to a zone** (`physics.gravityOf`). A
  low-gravity tile would have to be a zone you cannot be half inside (a whole
  room, entered through a door), not a patch on the floor.
- **Anything with a motor in it wants flat ground under it**
  (`courses.machineKeeps`), and anything moving goes in a per-frame list the
  renderer steps (`R.movers`, `R.belts`) — never a light added or removed.

### 2a. One-field surfaces, cheapest first

Each is a field in the belt's mould, most of them a few lines in `substep`'s
grounded branch:

- **Slow tiles** (`pad.boost` below zero): the rollover's other half, a pad
  that takes pace off along the ball's heading. One line in the speed tile's
  branch (clamp at zero speed) and a mark that reads as a brake.
- **Crumbling tiles** (`pad.crumble`): the tile drops out (`pad.oob`) a second
  after the ball rolls over it; it changes the *second* shot. `replay.js` has
  to record the tile list.

### 2b. Gravity tiles — shipped (v1.284.0)

README → "Gravity tiles". The Tube (`cinder` 3, v1.286.0) is the loop round
and back down beside the tee. What is left: a lofted ball carried in the frame
of the face it left (today it would fly straight across a fold, so gravity
holes are putter-and-mallet holes); shadows that are folded too (today a
gravity hole casts none but the ball's); the outside of a gravity room lit
(its walls read dark from outside, the price of unfolded normals); the club at
the ball on a folded face; and hinges that are not x-parallel, which a true
Möbius strip or a corner turned sideways would need.

Lava leftovers: the forge's lava lake (b2-16) marked as lava next time it is
forged, Endless's volcanic worlds, a crust that is not a rectangle.

## 3. Another biome

After the alpine one, for the long game or a mini course: black-sand volcanic
links, an autumn forest, a desert of dunes, or a course under floodlights at
night. Not asked for — wants the owner's yes.

## 4. Smaller things and loose ends

Each is concrete and was left on purpose when the work around it shipped.

- **A third level of detail for the woods, if the leaf-card trees cost
  frames.** Since v1.337.0 every tree is leaf cards (the owner: "if it affect
  performance, perhaps we need a way to have different level of detail for
  the trees"). Today there are two cuts: full near the stakes, `lo` past 14
  units and everywhere on Low. Holes that were faceted went from 410–515k to
  490–650k scene triangles, level with the card holes, so nothing was added
  blind. If a hole stutters on the phone: an impostor (a camera-facing card
  per tree, or a few baked angles) past ~40 units, and/or move the `lo`
  threshold in with the quality tier. Measure first: renderer.info
  triangles on Ashdown 2 and Blossom 5 are the heaviest.

- **A shader-tests assertion for the warm-up's empty uniform lists.**
  v1.339.1 fixed holes drawing black from about the third hole of a course
  on desktop Chrome: `render.js → compileTogether` returned before its pass
  two when a hole needed no new program, so every material kept the empty
  uniform list pass one gave it (black ground, flat turf, leaf cards as white
  squares). Nothing in the suites caught it. The check, as run by hand in the
  browser: load three or more holes of one course in a row (`G3.game.newRound`)
  and, after each, walk `R.scene` asking `renderer.properties.get(m)` for every
  material whose `uniformsList` is shorter than the program's
  `getUniforms().seq` entries found in its `uniforms` (master before the fix:
  86 on Whinstone 3; after: 0). It only bites where
  `KHR_parallel_shader_compile` exists, which SwiftShader may not offer, so
  the test has to fake the extension or skip with a note. Then mutation-check
  it by putting the early return back. Also confirm CI went green on the
  v1.339.1 push: locally `shader-tests` and `tests.html` only timed out on a
  loaded machine.

- **Screen-space ambient occlusion as an Ultra (and maybe High) extra.**
  The corners are darkened by baked overlays (`addRailShade` and friends),
  which cost nothing a frame and are the right answer on a phone. A real
  SAO/HBAO pass would also catch what nothing bakes — under decor, inside
  a windmill's door, between props — but it needs the scene's depth as a
  *texture* (postfx's buffer has a depth renderbuffer, not a texture) and a
  half-resolution pass with a blur: two to four milliseconds on a mid
  phone. So: tier-gated, off on Low/Medium and on Auto's lower rungs (a
  `ssao` flag beside `shadow` in CONFIG.QUALITY_TIERS / QUALITY_AUTO), and
  dropped first by the governor. Soft shadows already follow the tiers
  (v1.330.0, `render.js → softShadowChunk`, `syncShadow`).
- **What the ground overlays still leave out** (v1.321.0, v1.325.0:
  `render.js → addRailShade`, `addMoverShade`, `addWear`). Still walls,
  posts, curved rails, trunks and stones are in the baked shade; gates,
  blades and flippers carry a quad of their own; the tee and cup have a
  worn patch. Left out: windmill sails and turning dials (their shade
  would turn in a plane the quad cannot), decor, and the long game. The
  rounded rail profile (`railProfile`) covers plain still rails and bends;
  a mover, a mirror and the other wall kinds are still boxes.

- **The forge cannot see under a roof** (batch 7, the House of Four Seasons:
  "a better spot to show both the snow and the non snow part"). The ground
  render keeps the nearest surface that faces up, so a gallery or a gate's
  roof is ground to it, with a cliff at each eave; every seam between the
  House's gardens is one. A second pass that drops surfaces standing well
  over the ground round them (or reads the lowest face as well as the
  highest) would let a hole cross one, and then the House can be forged
  across the court's gate (u ≈ 0.75, heading −z). README → "Batch 7".
- **The world's water when the world is off**: a forged hole's `wet` cells
  are a hazard drawn only by the world. With live worlds switched off the
  stand-in shows ground there; a per-cell water sheet would show it.

- **Pass and play** (README → "Pass and play"): names a player can type, and a
  record per player.
- **A compact club card** when the band the picker row is allowed is short:
  the name and colour chip only, the loft and power drawings appearing on the
  club under the pointer. `fitOpen` sizes the block from the card (`half`,
  `tail`), so today the card, not the club head, is what the arrangement fits
  (about 0.29 of card to 0.10 of head). `CARDS` in `bag.js` has the two
  shapes to hang a third off.
- **`tests.html` walks greens on a 0.3 grid** and misses peaks between
  samples. A finer grid, or sampling at each hump's own steepest radius.
- **The bot with hands never misses the moment** (`human-check.mjs`), so a
  timing hole reads easier to it than to a person (Midnight 1.5, Pendulum
  1.58). A timing miss in `CONFIG.BOT_HANDS` is the next step for the crazy
  courses.
- **The hole lab samples four moments**, and on a two-ended blade two of them
  are the same picture (a half turn apart). On a clocked hole, check with more
  moments before trusting "the ace needs the clock".
- **The club at the ball** (v1.148.0): on a mini hole its shaft runs out
  through the wall beside the tee, and the dev swing styles and the bot get
  the finish without a backswing.
- **The long game's edges**: the woods are not solid past the stakes, the
  in-play thickets and fringe clumps do not sway, Redstone and Coral Keys have
  no fringe, and Whinstone's slab (which has no bank) shows its edge faintly
  from above. Alpenglow: holes inside the range are no taller, and the
  turntable's compass cameras stand inside the mountains.
- **Endless worlds** (v1.181.0): the 454 worlds without a tour hole are sized
  by `autoScale` and dressed in the nearest tour world's palette
  (`STAND_IN`), never looked at world by world. Worth doing: a contact-sheet
  tool that rides each world and photographs it (as `tools/world-shot.mjs`
  does one), then hand-set `SCALE` where the lane is buried or a speck; a
  palette from the registry's `tone`; a world that fails to build noted rather
  than dealt round each time.
- **Endless holes** (v1.184.0): no loops or launch pads in the generator (both
  want a pace and a landing the bot and a railed lane do not yet guarantee);
  par is a formula checked only against the perfect bot, so a
  `human-check.mjs` pass over generated holes would set it better.
- **The planner's worst long hole** still takes a second or two to think on a
  phone with the flyover off.
- **Level-editor gaps** (optional, CLAUDE.md says never a constraint):
  slingshots, firing bats, round bumpers and posts, and the decor kinds added
  since v1.100.

---

- **Re-run the golf3d suites on a quiet machine.** v1.339.2 (the loading
  screen's 20 s failsafe, `game.js` → `hideLoader`) was pushed with
  `golf3d/tests.html` and `golf3d/shader-tests.html` timing out at 360 s while
  WoW was running (CPU about 76%); `ui-tests.html` passed. Run
  `node tools/run-tests.mjs golf3d` with nothing else open. If they still hang,
  bisect against `master` before v1.339.2. Also check whether the owner's
  stuck "Raking the bunkers" loader is gone, and whether the console shows the
  "no first frame after 20 s" warning.
- **`tools/merge-master.mjs` leaves conflict markers on Windows.** Twice it
  printed "No conflicts left" while `index.html`, the other three pages and
  `config.js` still held `<<<<<<<` blocks that differed only in version
  strings. Cause (found on the leaf-card trees merge, v1.339.0): the block
  regex at `tools/merge-master.mjs:72` matches a bare LF only, so in a CRLF
  checkout nothing matches — and it then *stages* the file, markers and all,
  so `git diff --diff-filter=U` goes quiet and a plain commit ships them.
  Match an optional CR before every LF, refuse to stage a file that still
  holds a marker line, and have `check-merges.mjs` fail on a committed one.

## Findings worth keeping

Not work — what earlier passes learned the hard way, so it is not learned
again. The how-to is in README; these are the traps.

### §0. The line the long game is held to

`tools/par-check.mjs` plays a course with the perfect bot; its card reads a
hole's *shape*, not its difficulty (`human-check.mjs` is the fair one). The
line: **the bot's tee shot on a par 4 leaves at least eight units and on a par 5
at least twenty, and never finishes on the green.** `tests.html` holds every
course in `REBUILT` to it ("the drive leaves a real second shot").

- **Grass lands soft** (`CONFIG.LANDING`). A full drive is about 31.5 on
  fairway, 24 out of rough. Put trouble where a drive *off that tee* comes
  down, and make a hazard across the line at least seven deep so the first hop
  does not clear it.
- **A bluff is worth about ten units of carry** (four units of fall turns 19
  into ~30; two units already gives ~34 off the driver, 3.2 gives ~39).
- **An uphill fairway kills the driver**: on a 0.2 climb a drive goes ~13, not
  30.
- **A pond in a dogleg's corner can only be carried from a raised tee** — the
  line crosses it at a slant. Raise a links tee with a `hill`, not a raised
  row (a row's `y` runs the full width).
- **The bot scores sand like fairway**, so a hole whose decision is a bunker is
  not measured by `par-check`; only water and a gorge shape its line.
- **A drive that only just clears a canyon lands on the far bank's upslope and
  stops dead.** Check any carved floor with the bot from its lowest point.

### Ground and water

- **A row seam through an inlay, or a tree inside one, fails the suite.** Keep
  bunkers and greens inside one flat row, treelines clear of every disc.
- **`ravine()` builds at absolute y = 0**, ignoring the row level.
- **A pond wants many small lobes**: three to six hollows of 2–4 units, or a
  `mere`. Call `pond` before the inlays. On a fall, depth is what buys water —
  the level is the lowest ground round the lobes *and* the box. One sheet of
  water cannot lie on ground that drops two units along it (a chain of pools
  instead). Keep a hollow's whole radius off fairway cells: a `mere` reaches
  about 0.87·rx + 0.72·min(rx, rz) from its middle.
- **A pond's water is its box**: a box past the edge of the ground hangs over
  the desert.
- **Water on a canyon course fills a gap lip to lip** (the audit's
  `water-over-land`). A raised row cell is a true cliff.
- **A stone seated off its middle on a 60° wall floats** (`prop-afloat`).
- **Trees cost about four meshes each**; forty a hole is about the budget, and
  a long hole draws ~150k triangles.
- **The depth buffer was 16-bit** under post-processing (fixed in
  `postfx.js`); if a far view draws something through the ground, look there
  first.

### Mini golf

- **The mallet's reach after a bank is about ten units**, and a rail keeps
  0.62 of the speed (`CONFIG.RESTITUTION`): a 45° bank leaves well under half
  the roll. That sizes an ace line round a corner — First Gear (v1.278.0)
  needed a lean of 0.035 past the gate to reach its pin at all.
- **Check that a machine is on the ace by switching it off.** The Turntable
  at ω 1.2 aced 0.26% with the deck turning and 0.20% with it stopped — the
  ace was a rail bank and the deck was scenery. At 1.7 the deck decides it.
  A wooden deck takes hold of a ball at only -ln(0.55) ≈ 0.6 a second, so a
  slow deck barely bends a ball that crosses it at pace.
- **A wall's `base` is a height, not an offset.** On a raised table it has to
  be lifted by the table's `y` or it stands buried under it (Rollover Lane's
  pins, v1.280.0, did nothing until they were). The rest map shows it: balls
  passing through where a pin should be.
- **A gutter fed by a sheet is crossed on every diagonal.** The Draught aced
  almost 1% however the pin moved, because every line off the ice crossed
  the gutter somewhere; a kerb with drains in it (v1.279.0) is what made the
  arrival point a choice.
- **A green slope over about 0.03 makes a ball creep** rather than stop. A
  pad's lean pivots on its west and south edges (`pad.y + sx·(x − pad.x)`), so
  neighbouring pads that lean together need their `y` set to meet at the seam.
- **A bunker at the foot of a face is a lie nobody can play out of**; a pool
  there costs a stroke instead.
- **A sloped chute's rails are one wall the height of its top** (`railFor` is
  a level box), so a way down goes in steps with a `gaps` strip per riser.
- **A `channel` half-ring behind a cup is a backboard** that hands the ball
  back towards the pin.
- **Launch pads leave the heading alone**, so the ace through one is the line
  from the tee; moving the pad off the line leaves the bot unable to finish.
  The answer that worked is a bank *after* the landing, or a well to bend the
  flight (Apogee, v1.146.0).
