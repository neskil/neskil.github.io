# Handoff — the World Tour, where it stands

For whoever picks this up next. It is the state of one long piece of work —
the World Tour: golf holes played inside worlds from Ethan Mollick's Portals —
written at the point it was handed over (v1.158.0). The rules of the repo are
in [`../.agents/AGENTS.md`](../.agents/AGENTS.md) and [CLAUDE.md](CLAUDE.md);
how everything works is in [README.md](README.md) → "The World Tour". This
file is only: what the owner has asked for, what he said about each thing he
played, what is known to be unfinished, and how to look at any of it. Delete
it when its list is empty.

## What the owner wants, in his words

He plays on a phone (portrait, 60–120 fps with a live world) and sends
screenshots. His standing asks, each quoted from a message:

- "find striking places in the worlds and sculpt unique golf holes onto them",
  some long, some short; "ensure that the courses melt in with the world, and
  feel free to also edit the worlds."
- "The new maps didn't impress me in their design" → every hole needs one
  thing only it does, **and a skill ceiling**: "simple and hard to ace. No
  skill ceiling / challenge" was his verdict on a hole where every tee shot
  finished on the same spot.
- "the mini maps are easier to fit within the world as backgrounds" — a small
  placed hole standing in a world reads well; a big hole draped on terrain is
  where every bug has been.
- "too much out of bounds white markers" on the old courses; he liked a hole
  whose shape is the land's.
- "some animation would be cool if it triggered by passing some checkpoint" —
  done once (the Marble Run's dominoes); he would like more.
- The picker "from a gaming perspective": one level-select grid, new and old
  maps equally pickable, big touch targets.

## Every tour hole, and the last thing said about it

| Hole (`?world=`) | Kind | State |
| --- | --- | --- |
| ~~The Butter Knife~~ (`breakfast`) | removed | Taken out in v1.247.0 (the owner: "It's the same as the much better one which is long game type for this same world. Please remove this one."). The table's hole is The Sugar Gate. |
| Across the Shell (`turtle`) | sculpted | "a lot better geometry wise but still hard with all the hills and a bit weird geometry between the hills that you get stuck on". The line of play is groomed now (`tools/groom-ground.mjs`), the dip filled. **Not yet seen.** |
| Balloon Hop (`gasgiant`) | placed | "clipping the geometry": it sat in the cloud deck. Lifted clear (`lift`). **Not yet seen.** |
| Slack Water (`abyss`) | placed | "too easy with pitch and impossible with mallet. Needs redesign, but world background is cool." Redesigned: two currents across the line and a slack bank between; putters only. **Not yet seen.** |
| The Sugar Gate (`table`) | sculpted, `press: false` | "cool and works, but a little off with the table cloth going up on the things on the table". The cloth is no longer pressed, the green is off the teapot. **Not yet seen.** |
| The Marble Run (`attic`) | placed, has an event | Redesigned in v1.157.0 with the hatch and the dominoes. No word since. |
| Loop and Rink (`carnival`) | placed | "This kind of world was cool… worked okay at least in its placement, but still a little bugged." The river ice is flat at 0 with banks at 3 — a sculpt candidate. |
| The Iron River (`ironriver`), The Nave (`nave`) | sculpted | Not played since the merge was rebuilt (v1.157.0). The fairway paint reads as a grey road on the forge. |
| ~~The Fairy Ring~~ (`mushroom`) → **Aurora Drift** (`fjord`) | placed | Replaced in v1.264.0 (owner: "broken map, scaling and movement is not good, map design is boring"). Now in `aurora-fjord` (pinned `at` on the mirror water facing the Glacier Gate): sweeping banked blue-ice arc on the right (ace line, 0.160% skill) vs. snow stepping-stone floe on the left (wedge route). `human-check` avg 2.08, best 1. **Not yet seen.** |
| The Orrery, Three Doors Down, The Three-Body Problem, Deck to Deck, The Forge | placed | Never commented on. Each should be measured with `tools/tee-sweep.mjs` for the Marble Run's fault (every cell the same). |
| Five new worlds (below) | placed | A single pass, written and measured but **never looked at on a phone**. |
| The Rain Pond (`savanna`) | sculpted, forged | The first forge keep (batch 1, b1-03: "look 5/5 … easy, too short … have some hazard"). Finished by hand with `tools/forge-finish.mjs` (v1.214.0): cup up the slope at (−4, 15), a pond in the basin between drawn to its waterline. **Not yet seen.** |
| The Glowwood (`glowwood`) | sculpted, forged | Fifth forge keep (batch 7, b7-01, v1.342.0: `keep`, fun 3, difficulty right, look 3, no issues/note). Dogleg par 4 beside the glowing rill (141 live water cells, 121 hard trunk cells). Moved into the World Tour. |

## How a hole and its world are joined — the three attempts

1. Sheets laid over the world: hovered. 2. Half-transparent sheets ("veils"):
still hovered. 3. **v1.157.0, what is there now:** the world's ground is moved
to the hole's baked heights (`backdrop.mjs → sculpt`), instanced props are
cleared off the strips, tee and fairway are paint in the plate shader
(`render.js → addWorldPlate`, the decals), only the green is drawn. v1.158.0
made that reversible (`unsculpt`), because two holes share the breakfast
table, and added `place.press` (off for a laid table) and `place.reach` (how
far land may be moved, for a groomed hole).

What follows from 3, and is the main lever now: **the bake no longer has to
match the world, the world is made to match the bake.** So a sculpted hole can
be *designed* — groomed, levelled, a dip filled — and the picture follows.
The limits: only broad, upward-facing, non-instanced meshes are moved; a
shader-displaced surface (the turtle's sea, the gas giant's clouds) is not.

## Known faults and loose ends

- Fairway paint is a rounded rectangle per pad, six at most.
- `R.liveK` adapts by frame rate; on the owner's phone it now holds full
  resolution. If a world looks blocky again, it is that (README → "The
  world's resolution follows the frame rate").
- The live checks here ran on SwiftShader at 1–2 fps. Nothing in the suites
  sees a live world. **His phone is the only real test**; ship small and ask.
- The hole editor does not know any of this, by his decision.
- `spore-rain`, and any world whose ground is a shader: no bake.
- The carnival's river and the kelp trench both have more hole in them.

## How to look at things

```sh
python3 -m http.server 8899                      # repo root; it dies now and then, curl it first
node golf3d/tools/world-shot.mjs /tmp/s turtle '{"dist":9,"pitch":0.46}' '{"dist":40,"pitch":0.8}'
node golf3d/tools/world-shot.mjs /tmp/s attic '{"dist":12,"pitch":0.5}' play     # the world's event
node golf3d/tools/tee-sweep.mjs abyss mallet 1 9 0.5 25    # where every line and weight finishes
node golf3d/tools/shot-path.mjs attic putter 82 0.7 6      # one shot, point by point
node golf3d/tools/portal-check.mjs abyss                   # caddie's card, ace share, verdict
node golf3d/tools/world-ground.mjs table --any             # a world's ground as a height map
node golf3d/tools/bake-ground.mjs …                        # → js/tour-ground.js + the place.at
node golf3d/tools/groom-ground.mjs turtle --print          # the baked plan; --path … to groom
```

`?world=<id>&live=1` opens one hole in its world and pins the resolution.
`G3.backdrop.debug()` gives the anchor and scale; `G3.backdrop.info.sculpt`
how many vertices moved and props cleared. A tee-sweep table in which every
cell is the same number is a hole with no skill in it; a diagonal band of
small numbers with ACE inside it is one with a line to find.

To add a Portals world: copy `src/worlds/<id>.js` and `src/parts/<id>*.js`
from upstream release s8f into `vendor/portals/src/` unmodified, list it in
`vendor/portals/README.md`, add the hole, a theme and a `PLACES` entry in
`js/portals.js`, and a `SCENES` alias in `js/worlds.js` (the fallback set
piece — a test insists on one).

## From the forge's feedback (batch 1, v1.214.0)

- **Knife Edge** (`alpine:4`, "remove the out of bounds no? Polish the decor a
  bit and make the pit to the right have some water so you get back if you
  miss", `clip`): done in v1.214.0 — stakes off the lip, a lake on the valley
  floor under the west edge, two outcrops and more firs. The lake is a
  rectangle and its corners show from the hero view; a natural shore would
  need ground in the pit to carve a `mere` into. The `clip` was not found:
  the cairns are decor the ball rolls through, which may be it.
  **v1.221.2:** both done. The pit has a floor now (out of play, Redstone's
  way) with the tarn carved into it, its east side in under the cliff, so
  the shore is a shore; and each cairn has a solid stone under it (kind
  `unseen`, `courses.cairnStone`). The floor also brought back the bank the
  hole had lost in v1.214.0: the skirt is traced out from the middle of the
  property, which the wider fence had put over the pit, and a bearing with
  no ground drops the whole skirt, so the slab had stood on sheer walls.
  Human-check unchanged (2.75 on Knife Edge, 18.8 the course). **Not yet
  seen by him.**
- **Wind Draws the Namib** (b1-05): "Animation for this world is off.
  Everything is standing still and some dirt is flying." Looked at
  (v1.216.0): the world is choreographed to its flight — its source says
  "Beats (keyed to u)", and the gemsbok, the ostriches and the stroke head
  are placed by `u` — so a hole, which pins `u`, freezes them, and only what
  runs on the clock (the blown sand) moves. Not a fault here. It could be
  given life by feeding `update()` a `u` that drifts a little round the
  hole's (backdrop.mjs, where `uNow` is passed), but then the herd runs
  through the hole; a design call for the owner. Re-forged as b2-13, long,
  with two shallow ponds dug in its pan.
- **Ahead of the Fire** (b1-09): "interesting world but wrong spot?",
  `ugly`. Batch 2's b2-03 is at `u` 0.65, in the planet's night. b2-16 is the
  same world at 0.5, lit by the fire, with a lava lake down one side and a
  fire palette for when the world is off (v1.216.0).
- **Sea of Wax** (b1-02): "the ground doesn't follow the geometry".
  Measured on batch 2's b2-02 with `tools/forge-sculpt.mjs`: the world's
  ground is within 0.04 of the played ground on nine cells in ten, 0.12 at
  worst. What did not follow in batch 1 was most likely the wax's own sharp
  ridges, not ground; they are out of bounds where a ball stops now.
- **Fireworks in Wax and Ink, The Fleet Under Glass** (b1-06, b1-07): no
  long patch at batch 2's relief floor; forged with `reliefMin` 0.6 as b2-15
  and b2-14.

## From the forge's feedback (batch 2 copy, v1.219.0)

A **Copy all** with none of batch 2 played: no recipe move and no batch 3
(README → "The forge", "Batch 2's copy"). The released-hole lines:

- **The Maelstrom** (`maelstrom`, fix, fun 1, "weird physics. It got stuck in
  orbit around black whole", gave up): fixed — the swirl's push could pay for
  the friction of a ball going round at 3.5 for ever; past six seconds it now
  cannot (README → "…and nothing goes round it for ever"). Still open, both his:
  - "would be cool if the minimal moved in the world": read as the deck
    riding down the maelstrom with the world, the way Endless's holes drift
    (`place.drift`, endless.js). A tour hole is pinned to one `u` on purpose;
    a design call, and the physics would have to be held still while the
    picture moves.
  - "the scaling is wrong here when I move camera it's weird": not found
    here. From the zoomed-out seat the world's galleons sail through the deck
    and are smaller than it (scale 1.8); a re-anchor live also put the deck
    13 units lower than the boot did (`G3.backdrop.debug().anchor`: height
    18.8 against 3), so the ground search over moving water is not stable.
    Ask him which: the ships against the deck, or the world sliding as the
    camera turns. A screenshot would settle it.
    **v1.221.2:** the second is fixed — the deck is pinned to the boot's
    placing (`place.at`, README → "A placed hole whose world's ground
    moves"), and a re-anchor leaves it where it was. Every other searched
    placing was booted and re-anchored twice the same way and none moved.
    If he still finds it weird, it is the ships' scale. **Not yet seen.**
- **The Snow Globe** (`globe`, keep, `edges,bumpy,clip`, "Can't see whole for
  the flag"): the follow seat looked at the ball through the glass bank behind
  the tee; it is lifted over it now (README → "The three cameras", `sightLift`).
  `bumpy` and `clip` not looked into: the bank is a `channel`, and the firs are
  decor the ball rolls through, which is probably the clip.
  **v1.221.2:** the `clip` is fixed. A tree is solid at its trunk only, and a
  fir's lowest skirt hangs 0.4–0.7 up and two to three trunks wide, so a
  ball rolled past went in under the needles. Each fir now has an octagon
  of `unseen` wall under its skirt (`portals.js → fir`); the three make one
  clump across −20°…+20° from the tee, and the ace up the glass is as it
  was (0.46%). `bumpy` is still not looked into. **Not yet seen.**
- **The Rain Pond** (`savanna`, fix, fun 1, "To small field for play and to
  little challenge", 8 on a par 3, gave up once): re-forged long as **b2-17**,
  added to the end of batch 2 to be rated before the tour hole is replaced.
  If it is kept, it replaces `savanna`'s grid and place.
- **The Stepped Side** (`pyramid`, keep, "A little weird tl chest with
  club"): not understood. From the tee the next course of stone is a wall at
  about chest height straight ahead of the ball and club; perhaps that. Ask.
- **The Iron River** ("Good example", look 5, difficulty 4), **The Orrery**,
  **The Ait** (`whinstone:4`): keeps, nothing asked. The Iron River is the
  model he points at: a sculpted hole with a hazard all the way down it.
- **Knife Edge** (`alpine:4`): the same note as batch 1's, done in v1.214.0.

## From the forge's feedback (batch 3, v1.222.0)

Thirteen of batch 3's twenty rated (README → "The forge", "Batch 4" for the
recipe). The released-hole lines:

- **The Sugar Gate** (`table`, keep, fun 5, look 5: "One of the best
  implemented maps so far. It uses the world['s] prioriters in a great way"):
  nothing asked. With The Nave and The Iron River, the model: a hole whose
  shape is the world's own things.
- **The Nave** (`nave`, keep, fun 5, `edges`: "cool and unique, but a little
  weird clipping on the camera sometimes"): not found or fixed. The kelp
  cathedral's columns stand close round the hole, and the follow seat has no
  test against the world's own meshes (only the hole's ground, `sightLift`),
  so it can sit inside a column or a frond. The plate already drops world
  geometry nearer than `pushNear`; a seat that pulls in towards the ball when
  the world's depth at the screen's middle is nearer than the ball would be
  the fix. Ask for a screenshot of where it happens.
- **The Forge** (`forge`, keep, fun 4, difficulty 5, eight on the par three
  and a give-up: "The bounce pad is too small and hard to hit … the scale of
  the map is a bit off. [The world] should be smaller"): the pad 0.4 → 0.75
  across (the ace share 0.29% → 0.51%), the world drawn at 2.3 rather than
  1.8. "Would should be smaller" was read as *world*; if the hall now looks
  too small round the hole, it was meant the other way: put 1.8 back and
  shrink the hole instead. v1.309.0, the owner: "still scaled wrong …
  otherwise great fit. Move the placement also closer into the lava": the
  world at 3.2, and the hole turned to run up the middle of the river
  (`turn` -0.48, `dx` 7) with the melt either side. **Not yet seen.**
- **Before the Fire** (`fire`, fix, fun 1, difficulty 1, `easy,flat`: "Cool
  map but too straight and boring layout", a two on the par four): the tee
  moved to the right of the valley (7, 1), the cup to (−4, 51), and two
  basins dug and flooded — across the valley where a drive comes down, and
  short and right of the green. The bot with hands (`human-check.mjs
  world-fire`, which now takes a tour hole) averages 3.70 over twenty rounds
  with cards from 2 to 6 and 0.35 balls a round wet; the old hole was a
  straight drive and a putt. **Not yet seen.**

## From the forge's feedback (batch 4 copy, v1.226.2)

None of batch 4's twenty-one maps rated or played (README → "The forge",
"Batch 4's copy"): the batch is kept and still waiting. The released-hole
lines, six of them asking for something:

- **Dry Dock** (`drydock`, fix, fun 1, difficulty 1, eight strokes on the
  par three, `short,clip`: "Can't see [the hole] du[e] to overlapping
  texture and too easy and short"): the green's dish went 0.12 under the
  dock's stone, so the world was drawn over the cup, and the felt was the
  stone's grey. The hole stands 0.8 over the stone now (`lift`, the decks
  piers on `plinth`), the felt is green, and it is two canals: the tee box
  over the first on to a deck 8.5 long, the deck over the second to a flat
  green with the wall behind (the dish gathered a chip from the deck into
  the cup one time in two). The canals' water stops under the stone
  (theme `surroundY` −0.9; at −60 it hung down as a black wall). Bot with
  hands 3.3, cards 2 to 5; the old hole was a pitch and a chip-in, 2.75.
  **Not yet seen.**
- **The Fairy Ring** (`mushroom`, fix, fun 1, difficulty 1, `camera,clip`:
  "Make it a bit harder please and fix the weird floating thing"): no
  ground is found under it (the leaf litter is alpha-tested and instanced,
  which the search skips), so the disc hung in the air with its black edge
  showing over the leaves. It stands on a stump now (`plinth` 7, the side
  the colour of bark) down into the litter. Harder: the flag stands
  on a crown (0.3 high, 2.6 in radius) inside the ring, and the cap is smaller
  (0.95 from 1.15): the sweep's ace share 0.056% → 0.028%, the bot with
  hands 2.1 → 2.6. Two other things it could have been, not changed:
  white blobs of the world's that hang near the seat (not its raindrops,
  drips, motes or falling leaves: hiding each left them), and a leaf
  between the seat and the green's far edge. If it was either, ask for a
  screenshot. **Not yet seen.**
- **Île Flottante** (`custard`, fix, fun 1, difficulty 4, look 5,
  `clip,edges,flat`): the islands were greens laid flat into the custard,
  the same height and nearly the same colour, and the world's own meringue
  island stood up through the tee. Each island is a table now (`mesa`, 0.3
  high with a slope round it), a little bigger (2.5–2.9 across from
  2.2–2.6), the custard is tinted custard (its theme's `sand` was never
  read: render.js multiplies the sand by it now) so the white islands have
  an edge to see, and the hole is lifted 0.9 over the world's island, not
  0.35. The bot with hands makes every card a 2 now (1.7 before, with
  aces); the owner found it too hard. **Not yet seen.**
- **Loop and Rink** (`carnival`, fix, fun 2, `flat`): the loop put every
  straight ball into the cup (0.99%, a tutorial's share). The rink has a
  rise of ice on its west side (0.6), the cup is right of the loop's line
  on the rug, and the bar's hub moved with it: only the weight whose bend
  ends at the cup drops. 0.21%, a skill hole. **Not yet seen.**
- **Three Doors Down** (`stairs`, keep, fun 4, `nice-spot,clip`: "On intro
  sequence there is some clipping"): its intro flew the world's own line,
  along which the world is not cut, and the line runs behind a stone wall
  while the camera looks at the landings, so they were drawn over the wall.
  `flyLine: false` on its place gives it the ordinary orbit, which keeps the
  cut; looked at frame by frame here, clean. **Not yet seen.**
- **The Level Crossing** (`railway`, keep, fun 4, look 5, difficulty 1:
  "would be nicer if the rails were above the fairway and if the [trains]
  were tighter. It's too easy"): the lane stood over the world's track and
  hid it; the track is drawn across the lane now (`track`, render.js →
  addTrack), and each train is two coaches longer, so the lane is open about
  a third of the time for the near one and a quarter for the far one (it was
  about half and two fifths). Ace share 0.063% → 0.021%. **Not yet seen.**
- Keeps with nothing asked: Stone Bridge and Long Way Round (`redstone:2`,
  `redstone:3`), The Knuckles, Balloon Hop, Slack Water (fun 4), The
  Three-Body Problem (fun 5, look 4, holed in one).

## From the forge's feedback (batch 5 copy, v1.247.0)

Three released holes:

- **Shoot the Rapids** (`rapids`, keep, fun 4, look 4, an ace): nothing asked.
- **The Butter Knife** (`breakfast`, drop): removed (table above).
- **The Pop-Up Book** (`popup`, fix, fun 1, difficulty 1, look 1, eight
  strokes and a give-up, `bumpy, hard, clip, fell, mini, nice-spot`): a par
  three of 32 units handed the long bag, whose tee club carried off the end
  of the page and out at the patch's edge, which reads as falling through.
  Made the mini hole `mini` asked for: the mini bag, the tee past the first
  fold (21.5 units); the bot with hands 2.9. If `bumpy` comes back on the mini
  bag, the folds are the world's: smooth the grid's line of play
  (`tools/groom-ground.mjs`) rather than move the tee again.

## From the forge's feedback (batch 6 copy, v1.277.0)

None of batch 6 rated, two of its maps played (README → "The forge", "Batch
6's copy"): the batch is kept and still waiting, and the rating form is six
chips now. Four released holes:

- **Burnside** (`whinstone:3`, keep, fun 4, look 5, an eagle two: "Remove or
  lessen the out of bounds sticks please and make hole s bit longer"): one
  rectangle of boundary out of the picture instead of the L round the pool,
  and the tee and its dune twelve units back (58 → 69). The bot with hands
  2.92 → 3.25; the perfect bot 2 → 3. **Not yet seen.** v1.359.0: the
  pool is a winding burn through the corner, dressed like the scenery creek
  the owner liked round this hole (README → "A burn in play is dressed like
  the creek"); the crags moved onto the island it bends round. The bot with
  hands 3.25 → 3.33, wet about once in twelve rounds. **Not yet seen.**
- **The Carousel** (`works:2`, keep, fun 5): nothing asked.
- **The Sluice** (`icehouse:3`, keep, fun 3, four strokes: "Auto selector
  should pick putter (and show that you change it …) and the ice is perhaps
  too icey? Would be nice with some subtle animation for the glide"): the
  mini bag picks the putter or the mallet at the tee and after each stroke,
  and shows the swap (README → Icehouse Yard, "The putter or the mallet");
  The Sluice's tee hands you the putter. The ball skates on ice and throws
  ice-blue glints (README → "The glide"; too quick to catch on this box's
  SwiftShader frame rate, so **look at it on the phone**). The ice is
  unchanged: the putter halves the pace on it, and FRICTION.ice is the whole
  course's design. If "too icy" comes back with the putter in hand, that is
  the next move, and it moves all six holes. **Not yet seen.**
- **The Springboard** (`cinder:0`, fix, fun 3, a par: "Why do we even need
  both mallet and putter on most mini golf maps? Also background is a bit
  boring here and the bounce pad could be more fun. Hard to ace?"): the pad
  answers a firing (bulge, flash, a ring and sparks, the pop); embers rise
  over the whole of Cinder Cone, and the volcano has skies of its own instead
  of the seaside's rain. Its ace share is 0.64%, an opener's, so the line was
  left alone. **Not yet seen.**
- **A design question for the owner: one rolling club?** The game now hands
  you the right one of the two, so you should rarely have to choose. If both
  still feel like one club too many, the next step is a single putter whose
  reach grows with the swing (the mallet's twenty of power at the top of the
  meter, the putter's feel at the bottom). That changes every mini hole's ace
  share, which is why it was not done unasked.
- Found on the way: the Parlour's bumpers never flashed when struck.
  `R.bumped` was written on render.js's inside object and never exported, so
  game.js's call to it found nothing. It is exported now, with the pad's
  `sprung`.

## From the forge's feedback (batch 7 copy, v1.333.0)

None of batch 7 rated (README → "The forge", "Batch 7's copy"): the batch is
kept and still waiting. Nineteen released holes were rated:

- **The Tree City** (`world-treecity`, fix, "Some trees dont have
  collision", plus `dull`): every trunk cell hard now, and a missed tree by
  the first leg (README, "Batch 7's copy"). `dull` is not answered yet: the
  bot with hands still plays it in 3.75. **Not yet seen.**
- **Space Filler** (`fractal:2`, fix, "Hard with par 3", eight strokes): a
  par four, the lane 0.95 → 1.1 wide. The chip over the water still aces
  for the perfect bot (0.28%), as the birdie line. **Not yet seen.**
- **Sierpinski** (`fractal:3`, fix, difficulty 5, seven strokes, no note):
  the holes shrunk to 0.62 of their triangles (0.74), so the bridges are
  wider. **Not yet seen.**
- **Over the Water** (`parkland:3`, keep: "Remove All the benches behind the
  tee. They are distracting the view"): `courses.dress` no longer puts a
  bench behind any tee. **Not yet seen.**
- **The Waste** (`dunmore:3`, fix: "hills along the green are too
  symmetrical … the green on a hill instead with different plateaus and
  advanced geometry. And move back the trees a little"): rebuilt. The
  green is on the top tread of a three-tier knoll, right of the line and
  back (physics → `terrace`, squared a little by its p-norm), the punchbowl
  ring is gone, the two hills are no longer a pair, and the wood stands
  three units further out (`woods.back`, new). The bot with hands 2.3 on the
  par three. **Not yet seen.**
- **Switchback** (`emberwood:3`, fix: "I like the new style of tree, it looks
  much better that the blob if they are next to each other so please
  switch"): no hole mixes leaf-card and faceted trees any more (render.js →
  `treeStyle`), a little over half grow cards, and Switchback is named
  `trees: 'card'`. Superseded in v1.337.0: every tree is a leaf-card tree
  ("I think we move only to the new tree model"), `treeStyle` is gone. **Not yet seen.**
- **Kindling** (`emberwood:0`, fix: "A bit symmetrical and the trees are
  never an issue", `dull`): the hills made lopsided and two oaks put in play
  (the right fairway's landing, and the narrow way's line to the green). The
  bot with hands did not notice: 3.0 before and after, a stroke under par.
  If it comes back `dull`, the next move is the green, not more trees.
- **Blossom Brook** (Twin Lakes, keep: "The cherry blossom looks a bit weird
  and out of place … Make it full Japan theme … More hills and other Japanese
  stuff"; Two Brooks, fix, fun 1: "Dont like pink tree like i said before"):
  a Japanese garden now. The woods are pine and maple with a white cherry one
  tree in eight, no pink anywhere; steep wooded hills close round it with a
  snow-capped peak (`spring.range`); stone lanterns either side of every tee
  (six units off, out of the camera's way), a torii out past the stakes on
  each hole and a five-storey pagoda over the trees on two (render.js →
  `addGardenProp`: `torii`, `toro`, `pagoda`). The two benches by its tees
  went too. The holes' shapes are unchanged; Two Brooks (fun 1, look 1) may
  want more than paint. **Not yet seen.**
- **Ember Hill** (`emberwood:5`, fix, `dull`, no note), v1.337.0: the
  challenge is the second shot. The fairway drifts left then right, and three
  pools lie where the bot's drives and seconds come down (z 20–45); a bunker
  short left of a green moved right, a tree in the right of the lay-up and one
  behind the green, the hills lopsided, the bench gone. The bot with hands
  3.8 → 4.0 on the par five, never wet. **Not yet seen.**
- **The Ravine** (`dunmore:5`, fix, `dull`, no note), v1.337.0: off the bluff
  drives were flying the gorge by fifteen units. It now slants across where
  drives come down (z 33 left to 42 right, in rough of its own: no fairway on
  its banks), the green moved right along a fairway that bends to it, a cross
  bunker left of the approach and one tree back right. The bot with hands
  3.1 → 3.3, now and then in the gorge. Still under par for that player: if it
  comes back `dull`, a longer hole (par five over the gorge) is the next move.
  **Not yet seen.**
- **The Sandhill** (`whinstone:2`, keep: "Water looks could be improved"),
  v1.337.0: its water is the creek round the hole, and every creek now has a
  dark bed under see-through water (render.js → `addCreek`), so it reads as
  water over a streambed rather than a painted blue strip. Every creek on
  every course changes with it. **Seen**: barely different (a shade greyer),
  and the owner, on a phone shot of it, v1.357: "real life water ponds have
  some grass at the shore line … perhaps some variance … this looks
  terrible", and "why green water and the blue in the same map?". v1.358.0:
  the creek's bed is the ponds' own (sand drowned in the water's colour), so
  creek and pond are one water — over the brown mud bed the see-through creek
  had come out grey-green; the even tan mud strip is now a wash faded into
  the grass whose reach (grass to the water … a gravel beach) wanders along
  each bank; the water sheet drapes the country so it no longer drops under
  the far bank in dashes; the reeds are thin green blades in clumps, not tan
  cones in rows. **Not yet seen.**
- Keeps with no note (The Vault fun 5, The Peninsula fun 5, "More like this,
  is asymetrical and therefore fun, new challenge", The Slide, The Whins, The
  Cape, Landfall, The Atoll): nothing asked. The Peninsula's note is the
  standing direction for redesigns: asymmetry.

## From the forge's feedback (batch 7 second copy, v1.342.0)

One of batch 7 rated (`b7-01`, **Under the Fibre-Optic Willow**, `glowwood`:
`keep`, fun 3, difficulty right, look 3, no issues or note), moved into the
World Tour as **The Glowwood** (`glowwood`). The other nine maps
(`b7-02`–`b7-10`) are unplayed, so the recipe did not move and those nine stay
in batch 7 waiting. Three released holes rated, all on **Lyngvik Links**:

- **Manor Home** (`lyngvik:5`, fix, "The whole course should have the same
  weather? And there is usually viability on to the flag and the farwai upp up
  to green. Or fore green etc. Too aggressive out posts. Remove them unless
  end of map"; plus follow-up "evening light was nice on the lyngvik map"):
  - **Same weather across the course**: estate courses (`hole.estate`) now hold
    one sky and one prevailing wind direction across all six holes — for
    Lyngvik Links that is `golden` (evening light), with `W` / the sky chip
    still cycling all six Nordic skies for the whole round. **Open design
    question**: keep per-hole skies on the other 21 courses, or hold one
    weather per round across every 6-hole course too?
  - **OB stakes (`addStakes`)**: fixed a bug where touching fence rectangles
    failed `inside()` because the test point was never nudged outward, planting
    two bogus rows of white OB stakes straight down the middle of Lyngvik Links
    at `x = 44` and `x = 66` between fairways. Stakes now stand only on the
    outer property boundary ("end of map"), spaced wider (`gap = 13`) on
    estate courses.
  - **Fairways up to the green, foregreens, and flag visibility**: every par 4/5
    fairway on Lyngvik now runs continuously up to and wraps round its green as
    a foregreen, and both par 3s get a foregreen collar. Lyngvik's flag cloth
    changed from cream-white to Nordic royal blue with gold stripes so it stands
    out sharply against the white manor house behind Hole 6. **Not yet seen.**
- **Neighbours** (`lyngvik:0`, fix, `dull`, "Nice looking map, but it should
  have fore green around the green. And the Pines look great but the other tree
  looks a bit out of place"): foregreen added and fairway extended to the green
  with a gentle bend and a front-left green bunker guarding the approach.
  `nordic` is now pure Nordic pines (`conifer: 1`, Nordic pine `leaf` palette),
  and `addTree` now follows each theme's `woods.conifer` ratio instead of a
  hardcoded 50/50 split (and broadleaf crowns in `addTree` sit lower on shorter
  trunks so they no longer read as pom-poms on poles). **Not yet seen.**
- **Back Down** (`lyngvik:2`, fix, "Same feedback as other here. I like the
  patches of more roguh cut grass. Small bushes etc. That could be in more
  maps"): same Lyngvik fixes above, plus `courses.dress` now scatters
  theme-matched patches of taller rough-cut grass (`fescue` in `life.js → LOOK`,
  on rough well off fairways and greens) and richer out-of-bounds scrub across
  all non-estate long courses, and `lyngDress` adds shared juniper shrubs round
  Lyngvik's edges. **Not yet seen.**

## From the forge's feedback (batch 7 third copy, v1.356.0)

Four pastes (builds v1.347.1 and v1.347.4). Seven of batch 7 rated, plus 52
released holes. Every score and note, word for word, is in
[RATINGS.md](RATINGS.md), with the meta analysis and the **polish queue**
(released holes worst first: work from its top). What was done this round:

- **Keeps into the tour**: Wool on the Thorn (`moor`), The Bamboo Sea
  (`bamboo`, rated fix, fun 5 and look 5, but its only fault was the paint,
  which is a renderer change) and Stampede off the Cave Wall (`stampede`).
  **Not yet seen.**
- **Paint**: on every world hole only the green is painted now, and the
  ground is fairway everywhere. This includes the Tree City (the Glowwood was rebuilt in v1.351.0)
  ("the fairways dont need to be painted. Everything can be a fairway
  here"). **Not yet seen.**
- **The Marble Run** (`world-attic:0`): the dominoes go over when the ball
  lands on the tray, not at the first turn. **Not yet seen.**
- **The Bowl** (`halfmoon:2`): starts with the mallet (`teeClub`).
- **Intro ride** on forged holes starts 64 units back (was 40), for "a better
  flyover" and the turtle's "from further distance". The turtle's own intro
  is the tour's orbit and was not changed: it is in the queue.
- Waiting, in queue order: Half Moon Park and Prism Pavilion (the two
  lowest courses; Prism's "consolidate the best into an adventure golf"
  needs the owner's yes), Turnstile, The Dell, the Snow Globe, the Orrery,
  and the parallax the owner saw on Slack Water and the Maelstrom (a placed
  hole not fixed to its world as the camera moves; this is a bug to find,
  not a design question). Also the Iron River's rock by the cup (no hitbox:
  make it solid or clear it off, `place.clear`).

## The owner's ideas waiting their turn

Both done in v1.162.0 (see "After the handoff was written" below and README
→ "Down the cup" / "The wait for a world").

## What I would do next, in order

1. Send him the five fixes above and wait for the phone.
2. Sweep the six never-commented placed holes for a skill line; redesign any
   that is flat, one per merge, the way the Marble Run and Slack Water were.
   (v1.221.2, `portal-check` over the whole tour: none of the six is flat.
   Loop and Rink is the one out of its band — 0.99%, the straight mallet
   drops — and his only word on it was "a little bugged".)
3. A second world event — done in v1.203.0: Dry Dock's Moon launches when
   the ball drops (README → "A world can have an event"). More candidates on
   the world's clock: Île Flottante's cage cracking (the custard world's
   "tap", u 0.80), the library's orrery beam (`setProgress`), the rapids'
   lip. The carnival world does not read `u` at all, and the forge moves
   only its fountain with it (a surge from u 0.72).
4. Sculpt the carnival's river: ice at 0, banks at 3, and the fair along it.
5. Fairway paint from a polygon or a distance field instead of rectangles.

## Five new worlds

Chosen from Portals' 471 for being small places with one strong object in
them — the kind he said fits — and each hole is one mechanic the tour did
not have. Designs first; what was actually built is in `js/portals.js`.

| Hole (`?world=`) | Portals world | The one thing |
| --- | --- | --- |
| **Shoot the Rapids** (`rapids`) | `paper-boat-rapids` | A river that runs *with* the shot and faster than a putt: three reaches, each quicker, and the green is a still pool off the last one. Too little and the river takes you past it over the fall; the putt is aimed at the bank above the pool and the water does the rest. |
| **The Level Crossing** (`railway`) | `attic-railway` | A straight putt over two tracks with a train on each, running opposite ways at different speeds. One gap is easy to time; both in one putt is the ace. |
| **Île Flottante** (`custard`) | `islands-in-custard` | Meringue islands (fast) in custard (very slow, not out). Island to island round the long way, or straight through the custard with everything you have. |
| **The Stepped Side** (`pyramid`) | `pyramid-of-khufu` | Four courses of stone, each a ball-drop higher, with a ramp on alternate ends. Run the ramps and it is a zig-zag of three putts; pitch a course at a time; or one wedge to the cap, which is two metres square. |
| **Dry Dock** (`drydock`) | `moon-in-dry-dock` | A sixth of a g. One pitch across the dock from gantry to gantry that hangs for four seconds, to a deck with a back wall to play off. Everything goes six times as far as the hand expects. |

## After the handoff was written

- **The Orrery** (`orrery`): "borderline cruel" — three arms at three
  speeds covering the whole table, the hub on the straight line, the edge
  of the table off the world. Rebuilt in v1.160.0: one arm hinged at the
  spindle that swings over to the right and back (`A.flipper` with `hinge`),
  a rim of kerbs round the table, the flag right of the hub. Measured over
  seven moments of the swing (the scratch `moments` recipe: `G3.lab.sweep`
  with `moments: [0..6]`), aces come only while the arm is on the left.
  `portal-check` samples two moments and calls it a closer (0.06%); the
  open half of the swing is nearer 0.5%. **Not yet seen by him.**
- **v1.161.0, the measured sweep.** The Forge: nothing reached the anvil
  from the tee and it was a par four played in two putts; the belt is
  quicker and unwalled, the launch pad is small and off the middle, par 3,
  0.25%. Shoot the Rapids' flag moved to where bold putts finish (0.04%).
  Île Flottante's far island brought into a wedge's reach (0.05%). The
  Stepped Side rebuilt lower and shorter, its third course a slope up to
  the cap, because a wedge only carries nine units in the mini bag
  (0.035%); its `u` is pinned. Deck to Deck (par 5, caddie 3) and the
  holes he has not mentioned are otherwise sound by the numbers. All not
  yet seen by him.
- **The Fairy Ring** (`mushroom`): "quite broken also" — on his phone the
  flight search put the hole under a fallen leaf and inside a mushroom's
  gills. Pinned to `u: 0.9`, a clear patch by a log (scale 0.5). A world
  with no `u` is searched for a spot, and the search can land differently
  on another device; **pin `u` on every placed hole** the same way when it
  is next looked at.
- **The five new worlds** are in (`rapids`, `railway`, `custard`, `pyramid`,
  `drydock`), with the Portals files copied unmodified. Measured with the
  tools but not looked at live, and each still wants its `u` pinned after
  a look (`world-shot.mjs`, or the scratch recipe: load `?world=<id>&live=1`,
  `Object.assign(G3.render.state.place, {u: …}); G3.backdrop.reanchor()`).
  All five were loaded live once (SwiftShader) and build and look right;
  `u` is pinned on four, `pyramid` is not yet. Île Flottante became a
  chipping hole (custard is sand) because no surface is slow and still
  playable — a real `custard` surface would need a FRICTION entry and a
  texture. The rapids', custard's and pyramid's ace shares are 0: the bold
  lines are within a yard in a tee-sweep but want a pin moved to hold them.
- **v1.162.0, down the cup.** The owner's transition idea, and his
  follow-up while it was being built ("Can the flag fly off like a speedy
  rocket as well?"): on *Next hole* the flag launches on a spark trail, the
  camera arcs over the cup and falls into it, and the wipe opens out of the
  cup on the next sky. The next world is built from 1.2 s after the sink, six
  milliseconds a frame (`backdrop.prepare`), and swapped in when the next
  hole asks. Checked here on SwiftShader by posing the dive frame by frame
  and by one live run (built ahead, swapped in, opened on the new world);
  **not yet seen on his phone.** Things to ask about: whether the dive is
  the right length (`C.DIVE.DUR`, 1.15 s), whether the frame rate dips
  noticeably during the celebration or an ace replay while the next world
  builds (if it does, raise `PREPARE_AFTER` or lower the 6 ms slice in
  `backdrop.mjs → boot`), and how long the wipe now holds between worlds.
- **Three Doors Down** (`stairs`), v1.162.1: looked at live for the first
  time. The landings were a dead khaki grey from a theme written for a white
  Escher print; the world is pale rose stone under a periwinkle evening. The
  landings are now its stone a shade into shadow (the white ball still
  reads) with the pale border its own stairs have, and `u` is pinned at 0.55,
  where a stone pier stands under the tee and the upper landings sit over a
  chequered plaza; the searched spot had a ladder through the tee. Play
  unchanged (0.28%, skill). **Not yet seen by him.**
- **The Three-Body Problem** (`threebody`), v1.162.2: looked at live for the
  first time. The world is a 1970s airbrushed paperback cover in seven flat
  inks; the hole was a glowing violet synthwave slab with a violet band of
  floor grid across the horizon (the floor grid was in the course group, not
  `R.outer`, so the live world never put it away). Now the sheet is the
  cover's ink black ruled in its orange, the wells are painted in its disc's
  orange and magenta, the bloom and aberration are down, `u` is pinned at 0.2
  and the hole turned (`place.turn` -0.5) so the cover's own black hole
  stands behind the flag, and the chrome ship the world parks at its camera
  is hidden (`place.hide`, new). Play unchanged. **Not yet seen by him.**
- **Deck to Deck** (`clouds`), v1.162.3: the owner's first word on it was
  "quite nice", then: make the shapes more interesting, lose a disc, and
  give it two paths, a two-shot one narrow and hard and a three-shot one
  wider. Now one disc fewer, and two routes from the tee. The safe one goes
  round the left: a peanut deck, a long oval, then the green's deck. Each is
  a full five-iron, and each is held by about 80%, 80% and 65% of shots
  with a person's misses (`CONFIG.BOT_HANDS`). The old hole's three were
  67%, 48% and 35%. The bold one is straight down the middle: a driver on
  to a plank 4.4 wide and 22 long (about 32% hold), then a driver the
  length of the green's long deck (about 60% on the deck, 28% on the
  green). The perfect caddie holes it in two, so the albatross is there.
  The bot with misses averages 7.45 (the old hole was 7.75). From the plank
  the oval is a short bail-out. Look unchanged otherwise. **Not yet seen
  by him.**
- **Dry Dock** (`drydock`), v1.167.1: the deck half way was wood, the game's
  slick surface, and held nothing (every ball that landed on it skated off).
  The green was walled on three sides and held two thirds of tee shots, so
  the bold way was the only way and the safe one too. Now the deck is a
  long one in the green's felt, 4.5 by 9 down the line, because at a sixth
  of a g people miss by length. It holds about 85% of half pitches, and the
  chip from it holds about 88% and drops about one in ten. The green is a
  5×5 dish 0.32 deep with only the back wall: straight at the flag holds
  about 32% and drops a few in a hundred. The dish is no deeper because past
  0.35 it handed out chip-ins from the deck. Fairway turf was tried for the
  deck and rejected: one fairway pad makes `build` call the hole `longGame`,
  which multiplies every distance shown by 5.5. The sweep still calls the ace
  a fluke (0.007%): the cup is tiny next to a sixth-of-a-g pitch, and the
  window is one weight wide. The lighting is warmed for the sunny harbour
  town the world is. **Not yet seen by him.**
- **Dry Dock's launch** (`drydock`), v1.203.0: the tour's second world
  event. Hole out and the forty moorings slip, the cradle's petals lean out,
  loose planks fall and the Moon lifts twenty metres off its keel blocks and
  starts drifting down the dock; the victory lap turns to watch it from
  behind the cup. Seen here on SwiftShader at about a frame a second, so the
  ten seconds' pacing (`event.secs`) and whether the lap's framing
  (`C.LAP.LOOK_*`, and the 0.22/0.3 in `lapLook`) catches the Moon well on a
  portrait phone are **not yet seen by him**. In a one-hole round the score
  card comes up over it.
- **Three more worlds** (v1.209.0), the owner's "add some new maps based on
  some cool portal world". Each is one thing no tour hole did, measured with
  `portal-check` and `tee-sweep` and looked at live here (SwiftShader):
  **The Maelstrom** (`maelstrom`, `maelstrom-descent`): a deck over a
  whirlpool, a well with the new `swirl` and `reach`. The ace is a line just
  right of the eye over 55–100% of the mallet (0.04%); the right side, with
  the current, leaves short putts, the left side long ones.
  **The Snow Globe** (`globe`, `shaken-globe`): the glass curves up all round,
  three firs on the straight line. The ace is up the right-hand glass (0.5%).
  **The Knuckles** (`pins`, `country-of-pins`): four ridges of pins across
  the board, a level valley between each pair; the flag is in the third
  valley, from 80% of a mallet (0.29%). `u` is pinned at 0.5 on all three.
  **Not yet seen by the owner.**
- **The forge** (v1.210.0): new tour holes made by a tool from Portals
  worlds' own ground, played and rated in dev mode (☰ → Dev mode → New
  maps), with released holes rateable the same way. README → "The forge"
  has the technique, the recipe and the loop. **The owner's first batch of
  verdicts is the next input**: when the owner pastes the FORGE FEEDBACK
  text, read it against each map's `gen`, move `RECIPE` in
  `tools/forge.mjs` (or pass `--recipe`), forge `--batch 2`, and move every
  `keep` into the tour. v1.211.1, while batch 1 was being played: the forge
  turns down any line with the world's things on it (README → "Clutter";
  it would have turned down six of batch 1's ten, so read the `clip`
  verdicts against that), and from batch 2 a rating is keyed by the map's
  content, so a changed map is a new one.
