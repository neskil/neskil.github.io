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

- **Glass Table** (`icehouse` 5): the flattest plan left on the drawn courses
  — a level rectangle and a level table — and a straight iron at the flag
  drops (70%). It wants one thing only it does. (Sea Legs and Cold Store ace
  over 1%, but they are openers and are meant to be generous.)
- **Full Flow** (`clockwork` 5) and **Under the Boardwalk** (`tidewater` 5):
  par fours with no ace, which a par four may be. Look at them for plan, not
  for share.
- **Ducks and Drakes** (`tidewater` 6): a skip off flat stones never changes
  heading, so its ace is the straight line and a straight chip at the flag
  drops (80%). The read is the weight; a stone that turns the ball (a tilted
  rubber face) would make it the line as well.
- **Still lanes on Cinder Cone**: The Springboard, Through the Pipe, Loop the
  Loop — a lane with a machine in it, where the course has a cone to build on.

## 2. New surfaces and hazards — the owner's ask (v1.186.0)

The owner: "think of new kinds of surfaces we could add … some gravity tiles
(so you can play either on the wall or upside down on some gravity bending
maps) or some new hazards like lava or something else you can come up with."
Lava and the cooling crust shipped (v1.225.0, README → "Lava, and the crust"),
the turntable (v1.279.0), and speed tiles and rubber (v1.280.0) — README →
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
- **Magnet strip** (`pad.magnet`): a well (`hole.wells`) stretched into a line.
- **Crumbling tiles** (`pad.crumble`): the tile drops out (`pad.oob`) a second
  after the ball rolls over it; it changes the *second* shot. `replay.js` has
  to record the tile list.

### 2b. Gravity tiles: walls and ceilings, by folding the hole

The one idea here that changes what a hole can be, and the most work.

- **Physics stays flat, the picture folds.** A gravity hole is authored as a
  flat *net*: a floor strip, a wall strip next to it, a ceiling strip past
  that. `physics.js` plays it as it plays any hole. A `hole.faces` list
  (`{ rect, edge, angle }`) tells `render.js` to draw each strip folded about
  its hinge, so on screen the ball rolls up the wall and over on to the ceiling.
- **The hinge is the tile**, drawn as a band of `theme.machine` arrows bending
  round the corner: "cross the band and *down* changes".
- **The camera rolls with the face.** `updateCamera` and `seatFor` take an
  up-vector from the face the ball is on, eased over the hinge (CLAUDE.md →
  "The intro flyover ends *at* the live seat"). The aim line and the swing
  gesture must stay screen-relative, or a ceiling putt aims backwards.
- **Loft is the hard part.** First version: a folded face is a putting face,
  and a lofted ball that reaches a hinge drops as if off a cliff. Later, an
  airborne ball carried in the frame of the face it left (as `world.warping`).
- **First holes**: *Up the Wall* (a putt that runs out of floor and up a wall
  to a cup on a shelf), *The Ceiling* (the pace to carry over two hinges), a
  **Möbius lane**. An Apogee Yard 2 is where they belong.

Lava leftovers: the forge's lava lake (b2-16) marked as lava next time it is
forged, Endless's volcanic worlds, a crust that is not a rectangle.

## 3. Another biome

After the alpine one, for the long game or a mini course: black-sand volcanic
links, an autumn forest, a desert of dunes, or a course under floodlights at
night. Not asked for — wants the owner's yes.

## 4. Smaller things and loose ends

Each is concrete and was left on purpose when the work around it shipped.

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
