# Ratings — every score the owner has given, and what they add up to

The owner rates holes on their phone (☰ → Dev menu → Copy new) and pastes the
copy into a Claude session. FORGE-FEEDBACK.md says how to act on one copy, and
`tools/feedback.mjs` files it here and lists what is open: for a hole or the
list, run it rather than reading this file.
This file is the **permanent record across copies**. The game keeps ratings
only in the phone's `localStorage`, and the paste only in a chat, so a rating
that is not written here is lost. It has three parts:

1. **The ledger**: every rated hole, newest copy first, the owner's words
   copied exactly.
2. **The meta analysis**: what the scores have in common, batch by batch and
   course by course, so later rounds can see whether things are getting
   better.
3. **The polish queue**: what was done to each hole up to v1.548. History now:
   what is open is `node golf3d/tools/feedback.mjs open`.

**Keeping it up:** `feedback.mjs add` writes the ledger and `feedback.mjs done`
marks a rework (`REWORKED`, `js/forge.js`). Nothing here is re-ranked or
counted by hand. Add to the meta analysis when a copy shows a new pattern.

Scores: a released hole gets one score out of 10. A forge map gets fun /5,
look /5 and difficulty (1 too easy, 3 right, 5 too hard), plus a verdict.

---

## Progress

### The forge, batch by batch

| Batch | Rated / made | Keep | Fix | Drop | Avg fun | Avg look | Difficulty "right" | Recipe move that followed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 10 / 10 | 1 | 6 | 3 | — | — | 0 | long game, longer, a hazard |
| 2 | 5 / 17 | 1 | 2 | 2 | — | — | 0 | longer, clutter rules |
| 3 | 13 / 20 | 0 | 7 | 6 | — | — | 0 | rough, ponds, trunks |
| 4 | 9 / 21 | 1 | 7 | 1 | — | — | 0 | the bot with hands picks cups (lesson 1) |
| 5 | 12 / 14 | 0 | — | — | — | — | — | doglegs (lesson 10) |
| 6 | 14 / 14 | 1 | 9 | 4 | — | — | 2 | world's water, corridor, wider patch |
| 7 | 7 / 10 | 3 | 4 | 0 | 2.9 | 4.4 | 2 of 7 | no fairway paint, all fairway, longer (batch 8) |
| 8 | 4 / 4 | 2 | 0 | 2 | 2.75 | 2.25 | 3 of 4 | no mini lean; no batch 9 forged (rework, don't add) |

Batches 1–6 are filled in from README → "The forge". The averages were not
kept before batch 7, so read them from here on. **Batch 7 is the best so
far**: 3 keeps out of 7 rated where every earlier batch had at most one, no
drops, and the looks average 4.4/5. What has not moved in seven batches is
**difficulty**: 5 of 7 maps were still "too easy". Look ≥ 4 has come with fun
≥ 4 only when the hole bends through a busy, open place (the moor, the
Bamboo Sea, the cave wall). **Batch 8** (four maps, all played): the two
keeps were the two carried from batch 7 (both iced worlds, difficulty
right); the new recipe's one map and the mini hole were drops with look 1.
Three of four were "right" for difficulty, the first batch where most were.

### Released holes, by course (scores /10, from the v1.347 copies)

| Course | Holes rated | Average | Low | High |
| --- | --- | --- | --- | --- |
| World Tour | 19 | 5.8 | 2 (Snow Globe, Orrery) | 10 (Three-Body Problem) |
| Ashdown Park | 6 | 5.8 | 2 (The Dell) | 9 (Over the Water) |
| Seaside Green | 6 | 5.7 | 3 (The Lighthouse) | 8 (Sea Legs) |
| Windmill Works | 6 | 4.5 | 1 (Turnstile) | 9 (The Carousel) |
| Prism Pavilion | 6 | 2.8 | 1 (Periscope, Kaleidoscope) | 7 (Prism) |
| Half Moon Park | 6 | 2.5 | 1 (The Bay, Two Moons) | 5 (The Bowl) |
| Hakone Peaks | 1 | 3 | | |
| Dunmore Heath | 1 | 4 | | |
| **All 52** | 52 | **4.9** | | |

Spread: 1 ×5, 2 ×6, 3 ×9, 4 ×6, 5 ×5, 6 ×3, 7 ×7, 8 ×7, 9 ×3, 10 ×1.

## Meta analysis (as of the v1.347 copies)

What the 52 released scores and 7 forge ratings have in common, roughly in
order of how often each comes up. Each one says what it means for the next
piece of work.

0. **Fun first: a new way to play golf** (the owner, 2026-12-22, outside a
   copy): "I think the fun factor is important. Like the trick shot course was
   very fun! A new way to play golf." Hoodoo Bend has no scores yet, but it is
   the course the owner has praised most plainly for how it plays. **Next:**
   the owner is playing through every map and will paste new ratings and
   comments. Those come first. Until they arrive the queue is worked from the
   old ones, worst first (the owner, the same day: "Keep track of what
   is fixed and reset what we can review as you fix as well"), each hole with one new thing to do.
   Read the comment on what made a hole fun or dull before its score.
1. **Too easy is the most common note.** It is said outright on 11 holes
   (Two Valleys, The Knuckles, Three Doors Down, The Dish, The Line, The
   Level Crossing, Three-Body, Maelstrom, Glowwood, Long Meadow, the lob on
   the Pyramid), and the forge's difficulty has come back 1 on almost every
   map for seven batches. The owner scored par or better on 41 of the 52.
   Even the 8–10 holes carry "a bit easy". **Next:** a hole needs a way to
   fail that a good shot avoids (water past the green, a ledge, a gate). A
   wide target is not enough. Measure with the bot with hands, not the
   perfect bot (FORGE-BATCHES.md, lesson 1).
2. **Make it longer.** Homeward, The Dell ("so you have to use iron 5 or 7"),
   Balloon Hop and Across the Shell. Length is the cheapest difficulty the
   owner has asked for by name. The forge's `L` goes up in batch 8 for this
   reason.
   **The short game is too easy, and greens can be bigger** (the owner,
   2026-12-08, after The Dell's rework: "It's nice with bigger greens in
   general." and "Short game in general is too easy. So please fix that when
   you take on long game map"). **Next:** every long-game rework also makes
   the shots round the green harder — tiers and false fronts that send a
   short ball back off, run-offs and hollows past the green, bunkers where a
   pitch comes down, a pin on a small top tier — on a bigger green rather
   than a smaller one. The bot with hands two-putts nearly anything (its
   putting error is small), so read the green's shape in the game and the
   bot's card for the approach, not for the putting.
   Said again, game-wide, on 2026-12-09 (v1.392.5): "I feel the greens are
   too bouncy and that the chipping is too easy to get straight. Greens are
   too small. Ball is too big and the scale is a bit off. Putting Is Soo easy
   for long game." Answered with game-wide numbers rather than per hole
   (README → "The long game is drawn at its own scale", "v1.392.5"); a hole
   rework still owes its own short-game shape.
3. **The intent has to be readable from the tee.** "What is the intent for
   the user to complete the hole? It just looks random" (The Bay), "I don't
   get this design at all" (Two Moons), "weird design" (Turnstile), "a
   clearer target and design on the map to simplify and show the intent"
   (Shoot the Rapids), "no challenge in how hard you go" (Grand Finale).
   **Next:** build each hole around one readable idea: a bold line and a safe
   way that costs a stroke (CLAUDE.md → "Designing a hole").
4. **Holes on one course that look alike score low.** "The total course has
   too many similar styled holes" (Half Moon), "too similar to first hole"
   (The Gateway), and Prism Pavilion, where only one hole of six was fun:
   "Perhaps we don't need a full course. But we consolidate the best into an
   adventure golf instead". The two lowest courses are the two most uniform
   ones. **Next:** a course is six different ideas, or fewer holes.
5. **The hole must belong to its world.** Slack Water and The Maelstrom move
   with the camera, like parallax, instead of staying fixed in the world. The
   Snow Globe clips through the world's animations. The Orrery "should fit
   better in the library world. Some books as obstacles". The Hill of Round
   Doors was "at the outskirts". "Everything can be a fairway here" (Tree
   City, Glowwood). **Next:** obstacles should be the world's own things;
   anchor placed holes to the world; paint nothing on the world that it does
   not have (lessons 3 and 15, and since v1.356.0 the fairway paint too).
6. **Painted fairways on worlds came back wrong every time** (5 notes in one
   copy). From v1.356.0 only the green is painted.
7. **Hitboxes have to match what is drawn.** The Iron River's rock by the
   cup, The Sugar Gate, the Carousel's edges and the Tree City's trees.
   **Next:** what can be seen is either hard or removed (lesson 17).
8. **Classic means flat.** "Why is there an incline?" (First Gear), "Remove
   the incline" (The Mill). This repeats the rule in CLAUDE.md → "Classic
   mini golf".
9. **The owner likes:** good looks above all (all 8–10 scores are on
   good-looking holes: Ashdown, the Sugar Gate, Three-Body); one unique
   mechanic (the Carousel, Prism, the ramp in Grand Finale, the railless top
   of Over the Top); asymmetry (The Peninsula); an event in the world (the
   dominoes, which should fall "when you land on the green"); a finish with
   some drama ("some effect when ball is swallowed by hole", Three-Body).

## Where it stands (2026-12-25, v1.547.0)

**Ready to review**: every hole in `REWORKED` (`js/forge.js`). That table is
the one list: the game shows it as ☰ → Dev menu → To review, sets the old
score aside (kept beside the new one) and asks again when the hole is played.
A hole drops off it on the phone when it is scored. Never repeat the list here.

**Left to do**: run `node golf3d/tools/feedback.mjs open`. How the earlier rounds
went, and long holes worth a rework that were never scored:

- 2026-12-26, the owner: "Gogo more fixes and improvements". No new scores.
  The two plainest mini holes left became the first with loose balls on them
  (v1.556.0): The Terrace is The Bowling Green, Rollover Lane is Eight Ball.
  Then the next three plainest (v1.558.0): First Gear is Knock It Through
  (brick walls), The Weir is Round the Clock (a cup that moves), Cold Store is
  The Bob Run. Plainest after those: The Gateway.
- The copy of 2026-12-25 (24 new scores, ledger below). First batch done in
  v1.546.0: all of Every Way Up, Liftoff, Apogee, The Level Crossing, and a
  longer putter on mini golf (`CONFIG.MINI_PUTTER`). The rest in v1.547.0:
  Drop Targets, Magna Save, Rollover Lane, Xylophone, Möbius, the Curio Hall
  rooms, Hang Time's stones, Aurora Drift. Nothing in it is open.
- The copy of 2026-12-24 (36 new scores). First batch done in v1.535.0:
  Cooling Lake, Tabletop, Up the Wall, Little Planet (was The Tube), the white
  blocks. Open rows in the queue below come next, mini golf before the long
  holes. Tyresö's rows are not in the queue: its notes went with the real
  courses' work.
- **Long holes never scored, by the same lessons** (bigger and livelier greens,
  hazards where shots stop, trees, no flat mesa tops, a flag you can see):
  eight reworked in v1.542.0, picked by the bot with hands and by what the
  hole lacked. The next group averaged at least 0.75 under par. The Terraces
  changed in v1.545.0, Lyngvik and Caldera Crossing in v1.554.0 and The Tarn
  in v1.570.0.
  2026-12-26, thirteen more looked at: Ember Hill and High Pasture were the
  plainest and are done in v1.559.0. Long Meadow (6) is done in v1.571.0; The Dell is done in v1.585.0.
- From test play instead (the owner, 2026-12-24: "Nice nice. More!" and "Do you
  think gameplay for the minigolf ones!"): the bot with hands, 20 rounds a
  hole, picks out the dull ones by how often it aces them. The commonest fault
  was a 45° bank round a corner, on six holes. Done in v1.531.0: The Bend,
  Rollover Lane, Under the Boardwalk, Bulkhead, Overhang. Done in v1.532.0
  (bot before and after): Hang Time 1.70 → 1.88, Slipway 1.50 → 1.88, Loop the
  Loop 1.50 → 2.30, and Ducks and Drakes, which was too hard, 4.20 → 2.27. Done
  in v1.533.0: Inside Out 1.50 → 2.03, The Springboard 1.60 → 3.0. Done
  in v1.537.1, round bells: Turnstile, Change Ringing, Bumper City (README →
  "Bells on mini golf"). Done in v1.540.0, on the owner's
  word that boxes stood on the old holes "just to make it "harder" by some
  scoring function": every loose box and post on the mini holes, the 45° boards
  that could be curves, and the faceted slopes (bot before and after: Sea Legs
  1.21 → 1.57, Island Green 1.21 → 2.21, Pendulum 1.57 → 1.93, Under the
  Boardwalk 2.07 → 1.79, Up the Wall 2.79 → 1.58, Giant Steps 1.57 → 1.88).
  The Slingshots and Jackpot were redrawn in v1.541.0 (four
  slingshots in a chain; a snail-shell orbit). Pendulum was left: it is built to
  the owner's own note and has not been scored since. The test-play list is
  empty; next work waits for scores. In v1.543.0 every mini hole was played
  through at phone size for what the *player* sees (README → "Seeing the ball on
  mini golf"): no layout changed. The Multiverse's 17 mini holes had
  the same pass in v1.544.0.

## The polish queue (history, up to v1.548)

Not kept up any more: `node golf3d/tools/feedback.mjs open` is the live list.
**Keep** = what the owner's note says works and must stay.
Status is *open* until a hole is reworked. A reworked hole is re-rated in a
later copy, and its new score moves it in the queue.

| # | Hole (`course:n`) | Score | Note, in short | Keep | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | The Bay (`halfmoon:1`) | 1 | design unclear, looks random | the look | **reworked v1.362.1**: the bay split by a brick divider into a way in (the lower channel, open to the tee) and a way out (the upper, under the top rail) with the cup at its mouth; the pond past the cup takes the ball that comes round too fast and the shot pulled up the left. Hole lab 0.80%, one diagonal at half to a full swing; starts on the mallet. Not yet re-rated |
| 2 | Two Moons (`halfmoon:4`) | 1 | "do something else" | — | **replaced v1.363.0** by The Terrace: the cup on a raised terrace, two ways up round a flowerbed — a steep flight that rolls a short ball back to the lawn (the bold way, every ace) and a long ramp that holds a straight ball where it stops (the safe way, a stroke more). Hole lab 0.24%. Not yet rated |
| 3 | Turnstile (`works:4`) | 1 | weird design, redo | — | **reworked v1.364.0**: a round brick yard with the cup inside and the lawn leaning east; a bar turning in the front gate (time it, off the west rail or straight, and the lean takes it to the cup), or the path round to the side gate that faces it (two putts, nothing to beat). Hole lab 0.14%, bot 2. Not yet re-rated **Then** **replaced v1.537.1** by The Dry Dock: a green in a ring of water, and a bell that lets the water out. Bot with hands 1.50 → 2.25. Not yet re-rated |
| 4 | Periscope (`prism:2`) | 1 | hard and too tight | — | **replaced v1.354.0**: Prism Pavilion retired into Curio Hall; not kept |
| 5 | Kaleidoscope (`prism:3`) | 1 | "this whole course is bad" | — | **replaced v1.354.0**: Prism Pavilion retired into Curio Hall; not kept |
| 6 | The Weir (`clockwork:3`) | 1 | no fun | — | **reworked v1.540.0**: the post in front of the pin is gone. The weight decides it. |
| 7 | Cooling Lake (`cinder:4`) | 1 | bad looking lava, uninspiring, cannot ace it | — | **reworked v1.535.0**: four slabs of basalt rise one after another out of the lava, straight at the flag; time it and it is an ace. Not yet re-rated |
| 8 | Long Way Round (`redstone:3`) | 1 | no green to be seen; mesa tops all flat (scored before v1.509.0) | — | **v1.537.0**: ridges and knobs on the two mesa tops; the green shows since v1.509.0. Bot with hands 3.6 before. Not yet re-rated |
| 9 | Tabletop (`tidewater:3`) | 1 | broken and too hard | — | **reworked v1.535.0**: a round table with a dip round the pin, lawn all round it, a ramp up. Bot with hands ~1.7. Not yet re-rated |
| 10 | Over the Top (`halfmoon:5`) | 2 | way too hard (8 strokes); water needs a reason, e.g. a park | no guardrail at the top of the ramp | **eased v1.365.0**: still no kerb round the top, the moon taller (0.9 → 1.3) and longer so a full mallet no longer clears it on its own, the horseshoe's mouth a touch wider, and the pond a boating lake the length of the park — rowing boats, a landing stage, benches facing it — that reads from the tee. Hole lab 0.09% → 0.26%; the bot with hands 3.75 → 2.67, worst round 6, a splash every six rounds. Not yet re-rated |
| 11 | The Dell (`parkland:4`) | 2 | evenly spaced bumps are dull; a huge green with plateaus, longer (iron 5–7) | the looks | **reworked v1.366.0**: the ring of even mounds gone; a huge green (9×7.6, was 6.6×5.6) in three tiers — the pin on a small top tier back right past a new bunker, a broad middle tier back left to bail out to, the false front, and a hollow behind for the long one — and the hole thirty units instead of nineteen, so the tee shot is a full 7 iron or a soft 5 (it was a 9 iron). The woods, crags and the two hills kept. Bot with hands 1.88 → 2.08. Not re-rated, and still the easiest long hole by the bot, so **v1.585.0** keeps the size and the plateaus and cuts a Biarritz trench between them (2.06 → 2.25) |
| 12 | The Snow Globe (`world-globe:0`) | 2 | clips the world's animations; wants ice and more complexity | — | **reworked v1.368.0**: the clipping was the world's skaters circling the pond the globe stands on, now hidden for this hole (`hide: ['@aOrb']`); a frozen pond between the firs and the flag; and the rim gone from the lower right of the glass, because a full-power ride up it hit the rim and dropped on to the cup every time (the bot with hands aced 23 rounds in 30). Now the ride is a weight shot and too firm is out: 0.18% of the sweep, the bot with hands 1.23 → 1.98. Not yet re-rated |
| 13 | The Orrery (`world-orrery:0`) | 2 | doesn't fit the library; books as obstacles | the arm | **reworked v1.369.0**: a reading table like the library's own (square, a walnut lip, the rug of the aisle under it) with the orrery's brass sun on it, the arm swinging round the sun as before, and a row of books across the table with one taken out on the line to the flag; two stacks in the corners. Through the gap while the arm is over on the right (one book wide), or round the left end of the row for a sure two. The bot with hands 1.50 → 2.00: aces a round in five, threes a round in five. Not yet re-rated |
| 14 | Whispering Gallery (`prism:0`) | 2 | boring | — | **replaced v1.354.0**: not kept in Curio Hall |
| 15 | The Dish (`prism:1`) | 2 | too easy | — | **replaced v1.354.0**: not kept in Curio Hall |
| 16 | Change Ringing (`clockwork:2`) | 2 | weird, no clear goal | — | **reworked v1.392.4**: the pin was hidden behind the wall and the ace was a bounce off a machine at the right moment. Now the pin is in sight over the wall at the bottom of a gentle dip, and each door has its clock just behind it (a quick bat on the right, a slow bell on the left): through either on its beat and the dip gathers you to the pin; mistimed, the machine sends you off. Hole lab 0.33% → 0.06% (a closer's share); the bot with hands 2.0 → 2.2. Not yet re-rated **Then** **reworked v1.537.1**: a double gate with a bell for each half. Bot with hands 2.19 → 2.88. Not yet re-rated |
| 17 | The Nave (`world-nave:0`) | 2 | camera is broken | — | **camera fixed v1.473.0**: the seat behind the tee stood in the head wall and was lifted until it looked straight down. It comes in towards the ball instead (`worldSeat`), and the kelp in the playing corridor is taken out (`place.open`). Not yet re-rated |
| 18 | The Rain Pond (`world-savanna:0`) | 2 | longer; water looks off, natural look not an overlay | — | **reworked v1.474.0**: a long par three down the length of the pond, on the savanna's own ground sampled wider; the water is mud-brown, its edge wet earth draped on the ground (`mud`, render.js → addWetEdge). The bot with hands 2.58. Not yet re-rated |
| 19 | Up the Wall (`icehouse:4`) | 2 | blind shot; another incline than 90°; show the gravity field | — | **reworked v1.540.0**: the two racks on the ice are gone. The pin is at the back of the shelf, with no rail behind it. |
| 20 | Half Moon (`halfmoon:0`) | 3 | course too uniform; cup should be on the incline | — | **reworked v1.370.0**: the cup up on the moon — a short flight, a level landing with the cup on it (half a unit right of the middle, in a horseshoe open up the hill) and the moon climbing on to its round top — so the ball goes up past the cup and is fed back down into it. No longer the same plan as The Gateway. Hole lab 0.75% → 0.65%; the bot with hands 2.02 → 1.88. Not yet re-rated |
| 21 | The Gateway (`halfmoon:3`) | 3 | too like hole 1 | the wooded pass-through | **reworked v1.472.0**: there and back — the cup beside the tee behind a wall, up the left side, round the moon and home through the gate, a pond past the cup. About 0.20% aces; bot with hands 2.67 → 2.29. Not yet re-rated |
| 22 | Homeward (`parkland:5`) | 3 | make it longer | looks, water round the home | **reworked v1.371.0**: sixteen units longer (56 → 73: the tee back along a wooded shelf at the tee box's height), so the drive finishes beside the third pool and the second is a 5 iron or a 3 wood along the water instead of a wedge (the perfect bot DR PW → DR 5i PT). The short game harder on a bigger green (5.8×4.4 → 6.6×4.8, rise across it 0.67 → 0.79 at the same peak slope) and a pot bunker short-right between it and the water. Pools, tilt and peninsula kept. The bot with hands 3.35 → 3.47, a splash every fourteen rounds. **v1.578.0**: one lake with an island of fairway in it instead of the pools beside a straight lane, the tee raised so the island shows (3.38 → 3.83). Not yet re-rated |
| 23 | The Lighthouse (`seaside:3`) | 3 | looks off; right idea, weak execution | the concept | **reworked v1.540.0**: a round corner behind the lighthouse instead of an angled board, and a slightly wider door. |
| 24 | First Gear (`works:0`) | 3 | why an incline? the moving thing should be better-looking decor | — | **reworked v1.540.0**: a big round corner instead of an angled board, and the post is gone. |
| 25 | The Mill (`works:1`) | 3 | too much fog; proper boundary; ace if you go straight and miss the sails; no incline | the concept | **reworked v1.374.0**: flat, and the pin straight through the door — time the sails and putt at the flag, and it drops. The brick across the whole lane is a house as wide as the sails' sweep, in a waist of the lane with rails either side: a narrow tee box below it, a round green behind. Door 1.3 → 1.0, sails 0.5 → 0.7 wide, so the moment matters. No mist on the course and the fog further out. Hole lab 0.12% → 0.19%; the bot with hands 7.53 (one round in six never holed) → 1.83, aces a round in three. Not yet re-rated |
| 26 | Two Valleys (`hakone:4`) | 3 | too easy | — | **reworked v1.375.0**: a brook across the far valley exactly where the drive used to run out on open fairway (diagonal: the further left, the further you can go before it), then up between the valleys as before — so the drive is a choice of how much to bite off or a 3 wood laid up, and the second a 3 wood rather than a 9 iron. The tee eight units back on its bluff (58 → 70). The short game harder on a bigger green (9.0 × 7.8 → 12.4 × 10): a top tier with the pin, a false front, a hollow and a pot behind, bunkers short left and right. It is a dogleg *left* (the docs said right). The bot with hands 2.90 → 3.33 (birdies nineteen rounds in twenty → seventeen in twenty-four), a drive in the brook one round in twenty-five. **v1.515.0**: The same green with gentler slopes, so a putt from above holds. Bot with hands 3.25 → 3.25. Not yet re-rated |
| 27 | Slack Water (`world-abyss:0`) | 3 | moves with the camera, not fixed in the world | the design | **fixed v1.473.0**: the world and the hole share one camera to the decimal; what slid was a slab nothing touched, because the plate pushed all ground under the hole behind it. Ground well under the hole keeps its depth now (`placeLowY`), and the slabs are deep enough to stand in it (`plinth`). The layout unchanged. Not yet re-rated |
| 28 | Three Doors Down (`world-stairs:0`) | 3 | a lottery, too easy; alternative routes | — | **reworked v1.375.0**: two routes that are two different holes. The left door is the sure way (through a second door to the landing by the flag, then a putt); the right door is smaller and comes out at the top of the stair aimed down it — just enough weight to tip over the top is the ace, more is off the open far side for a stroke and distance. No door is aimed at the cup's middle any more (a 0.4 cup takes a ball rolled over its middle at any pace, which is what made it a lottery). The bot with hands 1.10 → 2.00, the sure way every time. The blurb had left and right swapped. Not yet re-rated |
| 29 | Pendulum (`clockwork:0`) | 3 | white transparent ring round the hole is back; a real clock pendulum; a jump so you time it twice | — | **reworked v1.540.0**: round corners instead of angled boards. |
| 30 | Three Against Two (`clockwork:1`) | 3 | weird, no clear goal or path | — | **reworked v1.472.0**: two turntables turning opposite ways (three turns to two) with water both sides, in plain sight of the pin; each line has its own weight. The first version allowed a 78% mallet aimed at the pin. **Fixed v1.472.5** by offsetting the first face and speeding up both. Coarse sweep 0.15% aces. Not yet re-rated |
| 31 | The Avenue (`emberwood:1`) | 3 | feels played many times before | the looks | **reworked v1.395.0**: a hogback down the landing (the drive goes down one side; bot drives finish x 5–14 down the left) and an amphitheatre bank round the back of the green. Bot with hands 4.25 → 4.17 — the line changed, the score did not. **v1.512.0**: The burn winds across on the slant instead of straight, and the green has a hump in front of the pin. Bot with hands 4.25 → 4.67. Not yet re-rated |
| 32 | Crimson Bridge (`hakone:2`) | 3 | too easy and short; visual bugs | potential | **reworked v1.472.0**: ten units longer, a bigger mesa, a false front, the pin on a back shelf, a bunker. Bot with hands 2.17 → 2.46. **Fixed v1.472.5** an overlap between the new bunker and the green. The original visual report remains open until a note says where. **v1.515.0**: The pin is on a shelf on the right now, over the bunker, and the green is smoother. Bot with hands 2.50 → 2.58. **v1.623.0**: a par 4, 510 m, from the edge of the crag; a dragon in a pool in the gorge flies the ball to the front of the green; the bridge is a red one with rails; the short waterfall that hung off the crag, and may have been one of the bugs, is gone. Bot with hands 3.50. Not yet re-rated |
| 33 | The Backboard (`quarry:0`) | 3 | start with mallet | "great" | **fixed v1.392.0**: starts with the mallet (`teeClub`) |
| 34 | The Ait (`whinstone:4`) | 3 | too easy and short | — | **reworked v1.472.0**: two islands, the pin on the little one, the tee on a dune nine units further back; carry it all or pitch across the neck. Bot with hands 1.88 → 2.38. **v1.507.0**: Two knobs on the island green, with the pin in the gap between them. Bot with hands 2.42 → 2.67. **v1.523.0**: the islands' bare sides are grass banks down to the water; the score is the same (2.55 → 2.50). Not yet re-rated |
| 35 | The Springboard (`cinder:0`) | 3 | uninspiring; where is the lava or a timing challenge | — | reworked v1.533.0, after the score. Not yet re-rated |
| 36 | Little Planet, was The Tube (`cinder:2`) | 3 | go round the outside, "Like Mario Galaxy"; fix the camera | — | **replaced v1.535.0**: round the outside of a rock over the volcano, flag over the horizon from the tee. Not yet re-rated |
| 37 | Loop the Loop (`cinder:3`) | 3 | white ring; the camera lingers on the loop and misses the ball; no challenge | — | reworked v1.532.0, after the score. **Camera v1.535.0**: holds 0.3 s, was 0.9, and looks at the ball once it is off the track. Not yet re-rated |
| 38 | Cold Store (`icehouse:0`) | 3 | white ring round the hole | the design | **reworked v1.540.0**: the white wall down the middle is gone. The two lanes just stand apart. |
| 39 | The Sluice (`icehouse:3`) | 3 | the white block | "Otherwise great" | **block gone v1.535.0**: a mound of snow. Not yet re-rated |
| 40 | Stepping Stones (`tidewater:0`) | 3 | a bit too hard | — | **eased v1.536.0**: stones a fifth and a third bigger, the green a unit deeper (`STONES`). Not yet re-rated |
| 41 | Short Side (`tidewater:1`) | 3 | unclear guidance | — | **v1.536.0**: arrow lamps from the landing spot round to the pin, and the front kerb gone so they show from the tee. Not yet re-rated |
| 42 | Under the Boardwalk (`tidewater:4`) | 3 | unclear | — | **reworked v1.540.0**: three slanting waves, and the pin is on the flat behind them. The two posts are gone. Too hard is in the sea. |
| 43 | Ducks and Drakes (`tidewater:5`) | 3 | the bounce is too low | — | reworked v1.532.0, after the score. Not yet re-rated |
| 44 | Before the Fire (`world-fire:0`) | 3 | unclear placement; water looks out of place | — | **rebuilt v1.537.0** (`ISLE`): four grass islands standing in the world's dark river, which is the hazard; the two blue pools are gone. Bot with hands 3.9. Not yet re-rated |
| 45 | Grand Finale (`works:5`) | 4 | target dull; no power challenge: one path, trouble if long or short | the ramp | **reworked v1.376.1**: one path (the boardwalk and footbridge gone; the owner, this round: "don't need the side safety ramp. Just the jump"). Short is the race, long is sand round the back and left of the green, and a 45° bank on the green turns a ball of the right weight in to the cup. The chute is a railless plank (banks off its rails holed out at any weight) and the tee lower (2 → 1.2) so the strike counts for more than the drop. Hole lab 0.21% → 0.12% (a closer); the bot with hands 2.03 → 2.75, wet 0.13 a round. Not yet re-rated |
| 46 | The Waste (`dunmore:3`) | 4 | smoother hill to the green | the terraced green (v1.333.0) | **reworked v1.377.1**: the knoll is two broad treads instead of three narrow ones, its risers spread over three quarters of each tread instead of half, so it reads as a soft hill with a shelf in it. The terraced idea kept: short is still a tier down, long off the back. The short game harder on a bigger green (radius 3.0 → 3.6) with a low knob behind it on the right and the pin forward left, so a putt from the back breaks (peak slope 0.11, cup flat). The bot with hands 2.00 → 2.13 (three-putts or a missed green a round in eight). **v1.614.0**: renamed The Loch; the knoll is eighteen units further off over water with a monster in it. Not yet re-rated |
| 47 | The Forge (`world-forge:0`) | 4 | jump pad too small and odd | the looks | **reworked v1.378.0**: the pad is a kicker ramp the width of the lane. The belt evened every putt to its own pace, so a launch pad (which keeps the pace it is given) was a lottery decided by the hammer — 36 aces in 40 for the bot with hands once the pad was made big — and a ball that crept over it hopped about and stopped behind it, against the end wall, with no shot back (9 rounds in 40 never finished). Now two questions: time the hammer and the belt sets you down on a green deck short of the ramp; then the jump with the mallet, where the weight is the whole of it (soft drops in the iron, firm flies the anvil, a ball that cannot clear the lip rolls back to the deck). No end wall, so nothing stops behind the jump. The bot with hands 3.90 (9 unfinished) → 2.60, no aces from the tee, a birdie when the jump drops. Not yet re-rated |
| 48 | Balloon Hop (`world-gasgiant:0`) | 4 | jump mats odd; longer | — | **reworked v1.379.0**: longer — the first gap 5.6 → 9.6, the last balloon seven units further on — so each hop is a weight (a mat throws the ball as far as it was hit): soft falls into the nothing, firm off the second balloon goes over the rail. Bigger mats (0.9/1.1 → 1.3/1.4), the second in line with the third balloon so the hop can be found from anywhere on the second. The short game harder: the last balloon was a bowl that funnelled every landing to the cup; now the cup is on a little plateau off the middle. The bot with hands 2.10 → 3.20 (both hops off the tee two rounds in three; a missed hop is out and played again). Not yet re-rated |
| 49 | The Knuckles (`world-pins:0`) | 4 | too easy | — | **reworked v1.380.0**: a cup takes a ball rolled over its middle at almost any pace, so the straight putt at a flag in a valley dropped from four fifths of a mallet to full (22 aces in 40 for the bot with hands). Now four pins stand up across the first valley, so the way is a bank off either side rail; the board is shorter and the ridges closer so the bank is a firm mallet, not a full one; and the flag is up the face of the last knuckle rather than on a valley floor (which ran every banked ball along it and into the cup). Short settles below the flag, firm goes over the top and off the end. The bot with hands 1.40 → 3.10, aces 22 → 6 in 40. Not yet re-rated |
| 50 | Lighthouse (`prism:5`) | 4 | can be tighter | — | **reworked v1.354.0** as `curio:3`: room 6.5 → 3.8, cup behind a narrow neck, beam every 12 s (0.10% aces); not yet re-rated |
| 51 | The Tarn (`alpine:3`) | 4 | too easy, straight, short; visual bugs | — | **reworked v1.394.0**: the green up on a table of ground a unit and a quarter over the landing (a false face that sends a short iron back down), ridges either side of the landing, the pool moved to the plateau's west foot. Bot with hands 3.04 → 3.21 (24 rounds). Length unchanged; visual bugs not reproduced. **v1.511.0**: A bigger green with a hump in the middle and the pin behind it, and the tee is further back. Bot with hands 3.33 → 3.33. **v1.570.0** moved the pin back another 40 m and brought the lake into the landing area. The perfect bot went from 2 to 3. Not yet re-rated |
| 52 | Upside Down (`clockwork:4`) | 4 | fun if the camera is fixed | the hole | **camera fixed v1.472.0**: the cup shows from the tee, and the seat stays by the ball on the wall and the ceiling. The hole itself unchanged. Not yet re-rated |
| 53 | Long Ling (`dunmore:4`) | 4 | the green swallowed the ball (only half visible) | otherwise fine | **fixed v1.472.0**: the green's grass stood a third of the way up the ball on every long green; it is cut under half as high. **v1.508.0**: The burn slants across where a big second shot comes down, so you lay up or go for it. The green is a turtle shell. Bot with hands 4.08 → 4.58, one splash in four rounds. **v1.629.0**: a raised tee that shows the hole, thirty units longer, and a stone giant who plays your drive on over the burn; bot 5.0 → 4.1. Not yet re-rated |
| 54 | The Whins (`whinstone:0`) | 4 | too short | — | **reworked v1.397.0**: the tee seven units back (drives now finish among the pots, z 40–44, not at the shelf's foot) and a leaning crest across the landing. Bot with hands 2.88 → 3.1. **v1.507.0**: A false front on a bigger green: short of the plateau runs back down. Bot with hands 3.17 → 3.42. **v1.557.0**: gorse in play on both sides and up the bank, the tee raised. Bot with hands 3.63 → 3.38. Not yet re-rated |
| 55 | Loop and Rink (`world-carnival:0`) | 4 | doesn't make sense | — | **reworked v1.474.0**: boards funnel to the loop, an angled board turns the ball to a flag on a round mound; the hidden rise in the ice is gone. The bot with hands 1.38. Not yet re-rated |
| 56 | Wool on the Thorn (`world-moor:0`) | 4 | invisible hill outlines on the fairways | — | **fixed v1.474.0**: they were the world's own soft halo shells round its cushions (`cushion-halo`), seen through the plate; hidden by name (`place.hide`, a leading `*` takes every object of that name). Not yet re-rated |
| 57 | The Cone (`cinder:1`) | 4 | remove the stone; more fun ground than a simple hill; larger | — | **reworked v1.540.0**: the volcano is smooth now, without the flat facets. |
| 58 | The Draught (`icehouse:2`) | 4 | the white block in the path "Should be Outlawed on any map" | the design | **block gone v1.535.0**, here and on Liftoff and Giant Steps; `tests.html` forbids them. Not yet re-rated |
| 59 | The Bowl (`halfmoon:2`) | 5 | start with the mallet; higher incline | otherwise OK | **reworked v1.381.0**: the mallet off the tee was done in v1.356.0; now the bank climbs 1.5 to the kerb instead of 0.8, over the same run, so it stands up round the far half like the side of a bowl. Hole lab 0.48% → 0.37%; the bot with hands 1.65 → 1.80. Not yet re-rated |
| 60 | The Bend (`seaside:1`) | 5 | (no note) | — | **reworked v1.531.0** (now **The Whale**): a whale comes up across the corner of the harbour and goes down again; over her back in time, or round the quay. Bot with hands 1.45 → 2.13. Not yet re-rated |
| 61 | The Jetty (`seaside:5`) | 5 | a clean hit off the middle of the 45° should clear easily; an off-centre one should go in the water | the design | **reworked v1.382.0**: a rail keeps 62% of the pace square to it, so a bollard at exactly 45° turned the ball 13° short of square — the line along the pier climbed off it, missed the second bollard and went in at every weight (the hole lab found no ace). Each bollard turned 0.12 rad so a ball through its middle leaves square along the next plank; the pier, last plank and stage two units nearer so the line is a firm mallet. Through the middle (±1°) holes, ±2° stops by the flag, ±3° is in the sea. Hole lab 0 → 0.11% (a closer); the bot with hands 2.77 → 1.57 (its aim is tighter than a thumb). Not yet re-rated |
| 62 | The Stepped Side (`world-pyramid:0`) | 5 | nothing special; the lob cheats it; are worlds running fast? | — | **reworked v1.383.0**: the slope up to the cap was a governor — any pitch reached the top at a crawl and stopped by the flag at its front edge. The flag is at the back of the cap now with no kerb behind it, so the pitch-and-run is a weight: soft stops short, firm is off the back of the pyramid. Putter and mallet alone were tried and the ramps do not carry a rolled ball round the zig-zag (even the perfect bot gave up), so the wedge stays. The bot with hands 1.80 → 2.30, the lab's ace share 0.03%. The physics speed question not looked at. Not yet re-rated |
| 63 | The Tree City (`world-treecity:0`) | 5 | a little boring; no fairway paint, all fairway | — | **paint reworked v1.356.0** (all fairway, no band paint) |
| 64 | Midnight (`clockwork:5`) | 5 | fun; visuals could be better | the hole | **reworked v1.540.0**: the post by the pin is gone, and the angled board is a round corner. |
| 65 | Rollover Lane (`parlour:0`) | 5 | ok | — | **reworked v1.531.0**: two ramps with a lamp before each, one stroke a lamp or both on one slant. Bot with hands 1.10 → 1.95. Not yet re-rated |
| 66 | Bumper City (`parlour:2`) | 5 | easy and ok | — | **reworked v1.475.0**: a turning ring with two doors (`dial`) stands round the pin instead of the block of bumpers. The drains were never cut in the picture (terrain cells wider than the drain); they are now, and no rain indoors. The bot with hands 1.57, aces 0.39% → 0.10%. Not yet re-rated **Then** **replaced v1.537.1** by Drop Targets: three targets across the pin that go down when hit. Bot with hands 1.56 → 2.63. Not yet re-rated |
| 67 | The Sandhill (`whinstone:2`) | 5 | driver is easy, just straight | — | **reworked v1.395.0**: a swale a unit deep across the hole where the drives finish; a full drive runs into it and leaves a blind pitch, a 3 wood stays up. Bot with hands 2.75 → 2.92. **v1.507.0**: A bigger long green with a dip across its waist and the pin on the far half. Bot with hands 2.92 → 3.08. **v1.557.0**: a sandhill with a sand face on the line, a lane either side, the tee five units back. Bot with hands 3.06 → 3.13. Not yet re-rated |
| 68 | Île Flottante (`world-custard:0`) | 5 | a bit hard, bad start; a chip is more fun; a miss goes down in the sand | — | **eased v1.475.0**: starts with the chipper (`teeClub`), islands dished to hold a chip, a bigger one round the flag. The bot with hands 2.10 → 1.77. Not yet re-rated |
| 69 | Bell Heather (`dunmore:0`) | 5 | a more varied green, trees (scored before v1.508.0) | — | **v1.537.0**: seven more trees; the green has been two tiers since v1.508.0. Not yet re-rated |
| 70 | The Ravine (`dunmore:5`) | 5 | a more undulating green, more obstacles (scored before v1.517.0) | — | **v1.537.0**: a third bunker and four trees; the green was shaped in v1.508.0. Bot with hands 3.58. **v1.625.0**: laid out again, 490 m, with a castle ruin and a trebuchet that throws the drive over the gorge; new green of two shelves. Not yet re-rated |
| 71 | The Cold Room (`icehouse:5`) | 5 | a graphical glitch | the design | **fixed v1.535.0**: the kerbs that came up through the ramp and hung off the floor under the face; the same on Tabletop. Not yet re-rated |
| 72 | Long Meadow (`parkland:1`) | 6 | a little boring / easy | the looks | **reworked v1.360.0**: a burn just past the sand belt where the driver used to land, so the drive is a real lay-up-or-carry (bot with hands 3.42 → 3.92, wet 0.17 a round). **v1.571.0**: fourteen units longer and a brook up the middle between two fairways (3.75 → 4.17). **v1.622.0**: a hot-air balloon that flies the ball up the meadow, 29 units longer; not yet re-rated |
| 73 | Island Green (`seaside:4`) | 6 | hard to get the angle off the 45° bump | the looks | **reworked v1.540.0**: the angled board is a smooth curve now. |
| 74 | The Pop-Up Book (`world-popup:0`) | 6 | dull placement | — | **reworked v1.384.0**: it ran down the plain half of the page, never among the world's things (bot with hands 2.40, never wet). Turned round: tee on the old green's flat, green in the clearing among the paper scrolls on the river's bank, reached only by the chute off the fold's crest. A full wedge over the crest and down the chute is the two; stop on top for the safe three; too firm is in the river. Bot with hands 3.10, 0.05 wet a round |
| 75 | Round the Point (`keys:5`) | 6 | (no note) | — | **v1.510.0**: Two knobs on the clifftop green with the pin between them, and a dune down the middle of the arm. Bot with hands 3.58 → 3.92. **v1.620.0**: a big surf wave in the bay carries the drive to the beach below the green; longer. Not yet re-rated |
| 76 | The Slingshots (`parlour:1`) | 6 | ok but so easy | — | **reworked v1.541.0**: a new table: four slingshots fire the ball from side to side, all the way up to the pin. Not yet re-rated |
| 77 | The Flippers (`parlour:4`) | 6 | too easy or weird | — | **reworked v1.476.0**: both bats on one beat (`BATS`), and a drain in the middle. The bot with hands 2.08 → 2.35. Not yet re-rated |
| 78 | Jackpot (`parlour:5`) | 6 | hard to ace? | — | **reworked v1.541.0**: a new table: over the lamp, right round the snail shell and in to the pin. Or through the hole in the table. Not yet re-rated |
| 79 | The Punchbowl (`whinstone:1`) | 6 | too short or driver too long | — | **reworked v1.398.0**: a spur off the bowl's front rim into the landing where the drive finishes (z 45–48), a sidehill shoulder that kicks it right; throttle it or take the right side. Bot with hands 3.19 → 3.25. **v1.507.0**: The stream now slants across the landing, short to carry on the left and long on the right, and a ridge splits the green in two. Bot with hands 3.42 → 4.33, half a splash a round. **v1.628.0**: 44 units longer, with a whirlwind over a bed of sand that throws the drive on; bot 3.97 → 3.72. Not yet re-rated |
| 80 | Gorse Corner (`dunmore:1`) | 6 | a green twice as big with water behind (scored before v1.508.0) | the looks | **v1.537.0**: green 1.9 times the area, a pond behind it. Bot with hands 3.33. Not yet re-rated |
| 81 | The Letterbox (`tidewater:2`) | 6 | make the whole circular | fun | **v1.536.0**: a round window with a brass ring (`porthole`). Not yet re-rated |
| 82 | Opening Drive (`parkland:0`) | 7 | very nice looking | everything | — |
| 83 | The Hairpin (`seaside:2`) | 7 | (no note) | — | — |
| 84 | The Line (`works:3`) | 7 | fun, a bit easy | — | **reworked v1.385.0**: the back rail 1.8 behind the pin sent every overhit ball straight back into the cup (an 18° fan of full-weight aces; the bot with hands 13 aces in 40, avg 1.70). The back is open between the round corners now: no back board, so the ace wants a judged weight (76–92%) and a blast that misses goes off the back. Bot with hands 2.20 (8 aces, 7 fours in 40) |
| 85 | The Iron River (`world-ironriver:0`) | 7 | the rock next to the cup has no hitbox | the looks | **fixed v1.385.1**: the three glass shards by the cup (the world's) are unseen walls on the green's level now. Still open: the bot with hands plays this par four in 2.2 (a drive onto the green from the bridge, then one putt), so the next pass is the long hole itself: a drive that cannot reach the green, and a green that asks something of the putt |
| 86 | The Maelstrom (`world-maelstrom:0`) | 7 | too easy; moves with the camera | — | **too easy: reworked v1.386.0**. A full-power putt aimed 4° left died in the cup (the putter's pace is a governor) and the whole far half was railed, so firm was never flung off (bot with hands 1.90). The rail is open behind the flag and the cup back and left, past the putter: a judged mallet, 0.15% of the sweep, bot with hands 2.23. **Moving with the camera: fixed v1.473.0**, with Slack Water. Not yet re-rated |
| 87 | Prism (`prism:4`) | 7 | the only fun one on its course | everything | **moved v1.354.0** to `curio:2` (Curio Hall, hall of light), unchanged |
| 88 | Magna Save (`parlour:3`) | 7 | magnetic strip should be smooth; harder start | — | **reworked v1.476.0**: one curved strip (`magnetCurve`), started off the tee; the pin beside its end. The bot with hands 1.40 → 1.57. The drain drawn round since v1.475.0. Not yet re-rated |
| 89 | The Drop (`quarry:1`) | 7 | remove the stone | the rest | **reworked v1.540.0**: the post on the heap is gone. |
| 90 | Elbow Point (`whinstone:5`) | 7 | (no note) | — | **v1.507.0**: A two-tier green: the pin is up on the far tier with the water behind. Bot with hands 3.50 → 3.67. Not yet re-rated |
| 91 | Aurora Drift (`world-fjord:0`) | 7 | a little wider and more inclined | — | **v1.476.0**: the ice road 4.0 → 4.8 wide, the bank 1.0 → 1.3 (`DRIFT`). A bank of 1.5 threw balls off (0.42 wet a round). Not yet re-rated |
| 92 | Caldera (`cinder:5`) | 7 | funnel things into the black hole | — | **v1.536.0**: the end of the rim falls into the black hole (`FUNNEL`). Bot with hands 2.13. Not yet re-rated |
| 93 | The Bamboo Sea (`world-bamboo:0`) | 7 | "Cool" | everything | — |
| 94 | The Elbow (`parkland:2`) | 8 | "Great! All around" | everything | — |
| 95 | Sea Legs (`seaside:0`) | 8 | good starter | — | **reworked v1.540.0**: a new layout: one big round corner to ride. The box in the middle is gone. |
| 96 | The Marble Run (`world-attic:0`) | 8 | dominoes should fall when you land on the green; texture flicker | the design | **dominoes: fixed again v1.386.1**. v1.356.0 moved the event's gate on to the tray, a later merge put the first turn's gate back, and tests.html holds it to the tray now. The flicker was found and fixed after v1.594 (the owner again, 2026-12-29: "some flickering in the background … place the mini map thing a bit better closer to the Domino's"): the hearth's lining lay in the same plane as the stone round it, and the rug's pattern had hard edges (README → "Flicker inside a world"). The run now stands right beside the domino row, with the row ahead of the tee and behind the flag |
| 97 | The Level Crossing (`world-railway:0`) | 8 | great but easy | — | **reworked v1.387.0**: once both gaps came round, the putt was straight up the middle between the bollards at any weight (bot with hands 20 aces in 40, avg 1.6). The bollards stand right of the flag's line now, so the ace is a half-degree sliver or a full mallet banked off a kerb between the tracks (0.21% of aim, weight and moment), and the back board is gone. Bot with hands 2.1, no aces |
| 98 | Across the Shell (`world-turtle:0`) | 8 | longer intro from further away; longer hole | — | intro longer v1.356.0 (forged/ridden holes only) |
| 99 | The Glowwood (`world-glowwood:0`) | 8 | a bit easy; fairway paint bad, all fairway | — | **rebuilt by hand v1.351.0** (another session: up the Mother-Tree's roots); green-only paint v1.356.0 |
| 100 | Shoot the Rapids (`world-rapids:0`) | 8 | clearer target / intent; edges don't blend | — | **reworked v1.389.0**: the tee is on the near bank and the putt crosses the river once to a bigger pool with an open far side (aim upstream; too firm is off the back, too soft is the shingle). The river is drawn as water now, and the eddy, the bumper and six kerbs are gone. Still easy for the bot with hands (2.1 → 2.0): its first putt stops close every time, so the difficulty is open |
| 101 | The Spoil Tip (`quarry:3`) | 8 | switch to putter on the top | "fun" | **fixed v1.392.0**: on a chip hole the game hands you the putter once a putt reaches the cup from where the ball lies (game.js → `nextClub`) |
| 102 | The Ledge (`quarry:4`) | 8 | fun! | everything | — |
| 103 | Burnside (`whinstone:3`) | 8 | interesting one | everything | — (the v1.359.0 rework, re-rated 8) **v1.507.0**: A bigger green shaped like a turtle shell: a miss runs off it, towards the stream too. Bot with hands 3.50 → 3.75. Not yet re-rated |
| 104 | The Beacon (`dunmore:2`) | 8 | a green twice as big (scored before v1.517.0) | the design | **v1.537.0**: green 1.9 times the area. Bot with hands 2.92. Not yet re-rated |
| 105 | The Turntable (`icehouse:1`) | 8 | "Cool!" | everything | — |
| 106 | First Cut (`redstone:0`) | 8 | "Cool design" | everything | — |
| 107 | Redstone (`redstone:5`) | 8 | "Cool!" | everything | — |
| 108 | Over the Water (`parkland:3`) | 9 | some bushes could be better | everything | — |
| 109 | The Carousel (`works:2`) | 9 | polish edges; clock theme would be cool | the mechanic | **reworked v1.540.0**: the two stubs by the door are gone, so the way into the clock is open. |
| 110 | The Sugar Gate (`world-table:0`) | 9 | "one of the best"; hitboxes | everything | **fixed v1.387.1**: the breakfast things were only the baked ground, so a ball met a cube as a one-cell ramp and climbed over it. Every cell standing 0.3 over the cloth is a post as well now, so the things turn the ball as drawn. Bot with hands 3.1 → 3.5 (chips that landed on a thing used to stay there) |
| 111 | The Cannon (`quarry:5`) | 9 | fun; ace strategy unclear | the hole | **v1.476.0**: arrows on the tee and the green along the ace line, and the words say it. Plays the same. Not yet re-rated |
| 112 | The Three-Body Problem (`world-threebody:0`) | 10 | a bit easy; an effect when the ball is swallowed | everything | **effect v1.388.0**: the well that takes the ball flares and its lens swells while the ball spirals down into the core (it used to freeze on the rim). Difficulty left as it is: the bot with hands averages 2.9 with the odd disaster, and the owner gave up one of their two plays |

**The three old Freeform courses, as a whole** (the owner in chat, 2026-12-07,
no scores): "I don't think any of the map except the 'record player' was a fun
or good map. Xylophone could have been? but otherwise no", and on Prism
Pavilion: "consolidate the best into a adventure golf". So the only holes
worth keeping across Fractal Gardens, Encore Hall and Prism Pavilion are
**Record Player** (`encore:2`), **Prism** (`prism:4`, 7/10) and maybe
**Xylophone** (`encore:1`). The plan the owner asked for is to merge them
into **one adventure course with themed sections** and retire the rest of
the three courses. **Done on `master` in v1.354.0: Curio Hall** (`curio`), six
holes in three halls, the theme changing hall by hall: the music room (Record
Player `curio:0`, unchanged; Xylophone `curio:1`, now a par three with a gap by
the mallet's head as the bold line), the hall of light (Prism `curio:2`,
unchanged; Lighthouse `curio:3`, tighter), and the water garden (Möbius
`curio:4` and Zeno's Bridge `curio:5`, new). Fractal Gardens, Prism Pavilion
and Encore Hall are gone from `G3.COURSES`. README → "Curio Hall". Not yet
rated.

*A second take, **Cabinet of Wonders** (`wonders`: Xylophone, Record Player,
Prism, The Vault, Lighthouse, Space Filler), was built at the same time on
`claude/loft-links-batch-7-2wvn4k`. **Not shipped — the owner, 2026-12-07:
"Keep Curio hall."** If that branch's other work is ever merged, leave
`wonders` out of it.*

**Prism Pavilion, as a whole.** Done: replaced by Curio Hall (above), with
Prism kept on the adventure shelf.

## The ledger

### Copy of 2026-12-26 (build v1.561.3), 18 released holes

- `tidewater:5` Ducks and Drakes · 2 · 5 (3) · "The wedge can you over shoot it. You should have putter only with s ramp. Or mallet." · cards x,5 · gave up 1 · on v1.561.3
- `challenge-475285862:5` Caldera · 3 · 1 (3) · "Too easy" · played 1 · on v1.561.3
- `challenge-942366941:3` Slingshot · 3 · 2 (3) · "All these kind of challange maps. They don't need to be strict math functions. I just want that style of interesting geometric forms" · played 1 · on v1.561.3
- `cinder:2` Little Planet · 3 · 3 (3) · "Weird rain and placement of bumpers. But good concept. Perhaps one could do it without the gravity so you have to hit the hole otherwise it will always fall off" · cards 5,3 · on v1.561.3
- `seaside:1` The Whale · 3 · 5 (3) · "I thought that you could roll the ball l the whale?" · cards 2,2,5 · on v1.561.3
- `tidewater:3` Tabletop · 3 · 3 (3) · "Nice but kinda easy?" · cards x,3 · gave up 1 · on v1.561.3
- `clockwork:1` The Balance Beam · 5 · 2 (3) · "Fun but too easy. Should be challange in doing just hard enough first stroke." · cards 3,2 · on v1.561.3
- `alpine:1` High Pasture · 6 · 3 (4) · "Food improvements, but the incline near the great is still unrefined and synetrical and straight lines." · cards 2,3 · on v1.561.3
- `chain:0` First Domino · 7 · 2 (2) · "Nice and fun, but impossible to ace. If you hit just hard enough you should be able to cross the bridge domino in one stroke?" · played 1 · on v1.561.3
- `chain:5` The Whole Works · 8 · 2 (3) · no note · played 1 · on v1.561.3
- `emberwood:4` Mill Pond · 8 · 3 (4) · no note · cards 3,3 · on v1.561.3
- `sonnertorp:4` Sönnertorp 5 · 8 · 5 (4) · "But I kind of remember a heightened green?" · played 1 · on v1.561.3
- `works:5` Grand Finale · 8 · 3 (3) · no note · cards 2,3 · on v1.561.3
- `challenge-270681356:5` Ziggurat · 9 · 2 (3) · "Fun challange but could be smoother incline." · played 1 · on v1.561.3
- `icehouse:2` The Draught · 9 · 2 (3) · no note · cards 3,2 · on v1.561.3
- `lyngvik:5` Manor Home · 9 · 2 (4) · no note · cards 4,3,2,3,2 · on v1.561.3
- `redstone:3` Long Way Round · 9 · 2 (4) · no note · cards 2,3,2 · on v1.561.3
- `halfmoon:2` The Raft · 10 · 2 (3) · "Very innovative. More stuff lle. This to break it up. Good job." · cards 2,2 · on v1.561.3

### Copy of 2026-12-26 (build v1.558.3), 4 released holes

- `hoodoo:2` Stop Dead · 4 · 4 (4) · "What was the trick shot here?" · played 1 · on v1.558.1
- `hoodoo:1` Behind the Door · 7 · 8 (3) · no note · played 1 · gave up 1 · on v1.558.1
- `hoodoo:3` Off the Wall · 9 · 6 (3) · no note · played 1 · on v1.558.1
- `hoodoo:0` Banana · 10 · 3 (4) · "Yes!!" · played 1 · on v1.556.2

### Copy of 2026-12-26 (build v1.556.2), 16 released holes

- `quarry:1` The Drop · 4 · 5 (3) · "Mini golf still feels weak. I don't know if we need mallet and putter? Perhaps if we make the range a bit more exponential in strength? I don't know." · cards 4,2,3,1,5 · on v1.556.2
- `parlour:1` The Slingshots · 6 · 4 (3) · "I think this is worse ." · cards 2,2,4 · on v1.556.2
- `halfmoon:5` Over the Top · 7 · 3 (3) · "Should start with malelt" · cards x,4,3,3 · gave up 1 · on v1.556.2
- `parlour:0` Eight Ball · 7 · 3 (3) · no note · cards 4,3,2,4,3 · on v1.556.2
- `vardsberg:0` Vårdsberg 1 · 7 · 3 (4) · no note · played 1 · on v1.554.1
- `vardsberg:2` Vårdsberg 3 · 7 · 4 (5) · no note · played 1 · on v1.554.1
- `vardsberg:6` Vårdsberg 7 · 7 · 4 (3) · no note · played 1 · on v1.554.1
- `world-pyramid:0` The Stepped Side · 7 · 2 (3) · no note · cards 3,2 · on v1.556.0
- `quarry:0` The Backboard · 8 · 2 (3) · no note · cards 2,2,2,2 · on v1.556.2
- `vardsberg:1` Vårdsberg 2 · 8 · 3 (4) · no note · played 1 · on v1.554.1
- `vardsberg:3` Vårdsberg 4 · 8 · 2 (3) · "Greens are heighten?" · played 1 · on v1.554.1
- `vardsberg:4` Vårdsberg 5 · 8 · 4 (4) · no note · played 1 · on v1.554.1
- `vardsberg:5` Vårdsberg 6 · 8 · 4 (3) · no note · played 1 · on v1.554.1
- `vardsberg:7` Vårdsberg 8 · 8 · 4 (5) · no note · played 1 · on v1.554.1
- `vardsberg:8` Vårdsberg 9 · 8 · 3 (3) · no note · played 1 · on v1.554.1
- `halfmoon:4` The Bowling Green · 9 · 3 (3) · "Fun and innovative!" · cards 4,3 · on v1.556.2

### Copy of 2026-12-25 (build v1.548.3), 3 released holes

- `world-pins:0` The Knuckles · 1 · 8 (3) · "Broken map with boring design" · cards 1,1,4,x · gave up 1 · on v1.548.3
- `halfmoon:5` Over the Top · 5 · 3 (3) · "Make the entry to the hole a bit wider" · cards x,4,3 · gave up 1 · on v1.545.0
- `quarry:2` Switchback · 9 · 7 (3) · "Nice" · cards 1,3,7 · on v1.545.0

### Copy of 2026-12-25 (build v1.545.0), 24 released holes

Header: "new since last copy (120 sent before, not repeated)". The four forge
lines (b8-01 to b8-04) came back "(not rated)" again. Just after it the owner
wrote: "I had mini golf set top 160% so perhaps that's why it felt off", which
is the Dev menu's simulation speed (90% by default): the ball rolls as far,
in about half the time.

- `orbital:1` Over the Hump · 2 · 2 (3) · "Camera is nauseous. Have to smooth it down. And the zoom in also werid.pmeae fix. And too advanced gravity thing here" · played 1
- `orbital:2` Giant Steps · 2 · 2 (3) · "Camera Soo bad." · played 1
- `orbital:3` Blast Doors · 2 · 2 (3) · "Re think deisng. Helix perhaps?" · played 1
- `apogee:3` Liftoff · 3 · 2 (3) · "You should be able to aim directly at the hole? This map is trange to me." · cards 6,2
- `orbital:5` Overhang · 3 · 1 (3) · "Camera bad" · played 1
- `apogee:5` Apogee · 4 · 5 (3) · "Still a bit werid. Perhaps without the rail close to the black hole so and remove the jump." · played 1
- `curio:1` Xylophone · 4 · 2 (3) · "But w4id. What is the point of play here" · cards 3,2
- `curio:3` Lighthouse · 4 · 3 (3) · "Backgrounds could be imtpvenmed on these courers" · cards 2,3
- `curio:4` Möbius · 4 · 2 (3) · "Strange!" · cards 2,2
- `curio:5` Zeno's Bridge · 4 · 2 (3) · "Kinda ok.. putter too weak" · cards 2,2
- `orbital:4` Inside Out · 4 · 4 (3) · "Camera bad" · played 1
- `parlour:2` Drop Targets · 4 · 4 (3) · "Weird. No way to ace?" · cards 2,4 · on v1.539.0
- `parlour:3` Magna Save · 4 · 3 (3) · "Can you ace it?" · cards 3,3 · on v1.539.0
- `apogee:2` The Crater · 6 · 2 (3) · "Can you make the putter have some mor etange please. Feels so weak." · cards 2,2
- `orbital:0` Bulkhead · 6 · 3 (3) · "Good but a bit laggy and I think the friction is a bit too high? You'd feel like the ball could roll a bit longer. Adjust the camera and I think this might be great." · cards 2,3
- `parlour:0` Rollover Lane · 6 · 4 (3) · "A bit uninspiring" · cards 4,3,2,4 · on v1.539.0
- `apogee:4` Orbit · 7 · 2 (3) · no note · cards x,2
- `world-fjord:0` Aurora Drift · 7 · 2 (3) · "Make it smooth then it's great" · cards 4,4,2 · on v1.539.0
- `apogee:0` Hang Time · 8 · 3 (3) · "But make the stone a bit better. The small stones can orbit around the big one?" · cards 5,3
- `parlour:1` The Slingshots · 8 · 2 (3) · no note · cards 2,2 · *(old, v1.541.0)*
- `world-railway:0` The Level Crossing · 8 · 4 (3) · "Great if you remove the weird bumpers" · cards 2,2,4 · on v1.539.0
- `apogee:1` Slipway · 9 · 3 (3) · no note · cards 2,3
- `curio:0` Record Player · 9 · 7 (2) · "Super fun!" · cards 3,7
- `curio:2` Prism · 9 · 2 (3) · "Nice" · cards 2,2

### Copy of 2026-12-24 (build v1.533.1), 36 released holes

Header: "new since last copy (89 sent before, not repeated)". The four forge
lines (b8-01 to b8-04) came back "(not rated)": the same four maps were rated
in the copy below under older keys, so there is nothing new to move the
recipe by and the batch stays as it is.

A line with no build after it was scored before v1.472.0, when the copy began
to say. *(old)* = scored before that hole's rework, so it is history.

**Released** (score /10 · took (par) · note, exactly as written · play stats):

- `cinder:4` Cooling Lake · 1 · 5 (3) · "Bad looking lava. Uninspiring design. Can't ace it." · played 1
- `redstone:3` Long Way Round · 1 · 3 (4) · "This map didn't have an green... And you should have some variance. The top of the mountains ain all flat?" · cards 2,3 · *(old, v1.509.0)*
- `tidewater:3` Tabletop · 1 · 8 (3) · "Broken and too hard." · gave up 1
- `icehouse:4` Up the Wall · 2 · 2 (3) · "Fix camera you do blind shot.. perhaps don't have 90 degree but rather some other incline and show that's it's gravity field." · played 1
- `cinder:0` The Springboard · 3 · 2 (3) · "Uninspiring design for a level. Where is my lava or timing challsnge." · cards 2,2 · *(old, v1.533.0)*
- `cinder:2` The Tube · 3 · 5 (3) · "I'd you fix camera good. But rather go outside than inside something. Like Mario Galaxy" · played 1
- `cinder:3` Loop the Loop · 3 · 3 (3) · "Strange white ring that I fixed ok some other maps. The loop the loop camera lingers fo too long so you miss the ball. Then no challange map..." · played 1 · *(old, v1.532.0)*
- `icehouse:0` Cold Store · 3 · 2 (3) · "Har en wird white ring Sorunda the whole left... ok map design!" · played 1
- `icehouse:3` The Sluice · 3 · 2 (3) · "Same here don't have the white block werid stuff. Otherwise great." · played 1
- `tidewater:0` Stepping Stones · 3 · 7 (3) · "A bit too hard" · played 1
- `tidewater:1` Short Side · 3 · 2 (3) · "unclear guidance" · played 1
- `tidewater:4` Under the Boardwalk · 3 · 2 (3) · "Unclear" · cards 2,2 · *(old, v1.531.0)*
- `tidewater:5` Ducks and Drakes · 3 · 8 (3) · "Bounce is too low. Should be working better with the ace oath" · gave up 1 · *(old, v1.532.0)*
- `world-fire:0` Before the Fire · 3 · 3 (4) · "Unclear placement but ok. Water looks out of place" · cards 4,3,2
- `cinder:1` The Cone · 4 · 2 (3) · "Remove the stone in the way and have some more fun geometry that just a simple hill. Make it larger etc." · played 1
- `icehouse:2` The Draught · 4 · 3 (3) · "Cool map degin, but remove the white block in the path... Should be Outlawed on any map." · played 1
- `dunmore:0` Bell Heather · 5 · 3 (4) · "Green could be a bit more varied please. A little straight and easy . Add some trees." · cards 4,3 · *(old, v1.508.0)*
- `dunmore:5` The Ravine · 5 · 2 (4) · "Make green more undulated and some more obstacles." · cards 3,2,4,2 · *(old, v1.517.0)*
- `icehouse:5` The Cold Room · 5 · 2 (3) · "Fine, but a bit of graphical glitch." · played 1
- `tyreso:5` Tyresö 6 · 5 · 5 (3) · "I recall you not braking able to see the hole. This is a blind one. The hill is too low?" · cards 3,5 · on v1.533.1
- `dunmore:1` Gorse Corner · 6 · 3 (4) · "Make green bigger 2x and have water behind green. Otherwise great looks." · cards 3,3,2 · *(old, v1.508.0)*
- `tidewater:2` The Letterbox · 6 · 3 (3) · "Fun but make the whole circular." · played 1
- `cinder:5` Caldera · 7 · 7 (3) · "Funnel things into black hole." · played 1
- `tyreso:0` Tyresö 1 · 7 · 4 (4) · "Tee closer to the iron fence." · cards 1,2,4,5,4,4 · on v1.533.1
- `tyreso:1` Tyresö 2 · 7 · 4 (4) · "I think there was a water hazard to the left, close to the woods. S really low volume steam or sometime. (Böck its called i Swedish i believe)?" · cards 4,4,4 · on v1.533.1
- `tyreso:3` Tyresö 4 · 7 · 4 (4) · "It feels that the green is a bit mor Eon a "hill" and there is more challange in getting on top of it. Otherwise good." · cards 5,4 · on v1.533.1
- `tyreso:4` Tyresö 5 · 7 · 5 (3) · no note · cards 3,5 · on v1.533.1
- `tyreso:6` Tyresö 7 · 7 · 4 (4) · "There is a kiosk at this hole?" · cards 6,4 · on v1.533.1
- `tyreso:8` Tyresö 9 · 7 · 5 (4) · no note · played 1 · on v1.533.1
- `world-bamboo:0` The Bamboo Sea · 7 · 2 (4) · "Cool" · cards 3,4,2
- `dunmore:2` The Beacon · 8 · 4 (4) · "Make green 2x big. Good design." · cards 3,4 · *(old, v1.517.0)*
- `icehouse:1` The Turntable · 8 · 5 (3) · "Cool!" · played 1
- `redstone:0` First Cut · 8 · 3 (4) · "Cool design" · cards 2,3 · *(old, v1.517.0)*
- `redstone:5` Redstone · 8 · 6 (5) · "Cool!" · cards 6,4,10,6 · *(old, v1.509.0)*
- `tyreso-back:0` Tyresö 10 · 8 · 5 (5) · no note · played 1 · on v1.533.1
- `tyreso:2` Tyresö 3 · 8 · 4 (3) · "The forest is a lot thicker around the far side of the green. And its a "car road" to the left." · cards 3,3,4 · on v1.533.1
- `tyreso:7` Tyresö 8 · 8 · 3 (3) · no note · cards 3,3 · on v1.533.1

### Copy of 2026-12-09 (build v1.390.5), batch 8 and 34 released holes

Header: "new since last copy (51 sent before, not repeated)". Recipe as in
`forge-maps.js` batch 8.

**Forge, batch 8** (all four played):

| Map | Key | World | Par | Verdict | Fun | Diff | Look | Took | gen (short) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| b8-01 Monsoon over the Saguaros | forge:1q0vhvc | saguaro-serigraph | 4 | drop | 2 | 3 | 1 | 4 | L 95, relief 1.8, scale 0.54, u 0.65, clutter 158, hands 3, bend −9, corridor 0.54 |
| b8-02 Some Assembly Required | forge:7j7jr6 | still-on-the-sprue | 3 | drop | 2 | 1 | 1 | 3 | mini, L 26, scale 3, clutter 124, hands 2.67 |
| b8-03 The Glass Birches | forge:mqnbbe | ice-arcade | 4 | keep | 4 | 3 | 4 | 2 | L 85, relief 4.5, scale 0.8, u 0.2, clutter 50, hands 3.17, bend 8.14, corridor 1.63 |
| b8-04 Sheer Ice | forge:m4ue4k | seven-hundred-feet-of-ice | 4 | keep | 3 | 3 | 3 | 5 | L 77, relief 3, scale 3, u 0.8, clutter 206, hands 3, bend −9, corridor 1.01 |

No notes on any of the four.

**Released** (score /10 · took (par) · note, exactly as written · play stats):

- `clockwork:3` The Weir · 1 · 2 (4) · "No fun" · played 1
- `clockwork:2` Change Ringing · 2 · 2 (3) · "Werid hole with no clear goal.. tethubk" · played 1
- `world-nave:0` The Nave · 2 · 3 (4) · "Camera is broken" · played 3, cards 4,3,4
- `world-savanna:0` The Rain Pond · 2 · 8 (3) · "Longer. And water looks off. Use natural look instead of overlay" · played 2, cards 1,8
- `clockwork:0` Pendulum · 3 · 1 (3) · "The weird White transparent ring is back around the hole again and the pendulum could be a real clock pendulum instead that about simple block that you could have a jump instead so have the time it twice" · played 1
- `clockwork:1` Three Against Two · 3 · 3 (3) · "Werid map with no clear goal or path" · played 1
- `emberwood:1` The Avenue · 3 · 6 (5) · "Great looking map. But feels like i played this map many times before." · played 2, cards 6,4
- `hakone:2` Crimson Bridge · 3 · 3 (3) · "Too easy and short. Some visual bugs, but has potential." · played 1
- `quarry:0` The Backboard · 3 · gave up after 0 · "Great, but start with mallet" · played 3, cards 2,2,2
- `whinstone:4` The Ait · 3 · 1 (3) · "Too easy and short ." · played 2, cards 1,2
- `alpine:3` The Tarn · 4 · 2 (4) · "Topp easy and straight map. Too short. Has some visual bugs." · played 1
- `clockwork:4` Upside Down · 4 · 3 (3) · "Fun if you fix the camera for this hole" · played 1
- `dunmore:4` Long Ling · 4 · 3 (5) · "Green "swallowed the ball" kind of. You could only see behalf the ball. Otherwise fine map" · played 2, cards 3,4
- `whinstone:0` The Whins · 4 · 2 (4) · "Too short" · played 1
- `world-carnival:0` Loop and Rink · 4 · 2 (3) · "Doesn't make sense." · played 2, cards 2,2
- `world-moor:0` Wool on the Thorn · 4 · 3 (4) · "Still have these invisible hills outlines on the fairways" · played 2, cards 3,3
- `clockwork:5` Midnight · 5 · 3 (3) · "Run but could be improved visuals" · played 1
- `parlour:0` Rollover Lane · 5 · 2 (3) · "Ok." · played 3, cards 4,3,2
- `parlour:2` Bumper City · 5 · 2 (3) · "Easy and ok" · played 1
- `whinstone:2` The Sandhill · 5 · 2 (4) · "Driver is easy i guess just Straight" · played 2, cards 3,2
- `world-custard:0` Île Flottante · 5 · 2 (3) · "A bit too hardz and bad starting out. A chip is more fun inbeo8ve. If you miss you go down in the sand." · played 1
- `keys:5` Round the Point · 6 · 3 (4) · (no note) · played 1
- `parlour:1` The Slingshots · 6 · 2 (3) · "Ok but so easy" · played 1
- `parlour:4` The Flippers · 6 · 5 (3) · "Ok but too easy or weird." · played 1
- `parlour:5` Jackpot · 6 · 3 (3) · "Hard to ace?" · played 1
- `whinstone:1` The Punchbowl · 6 · 3 (4) · "Too short or driver is too long" · played 1
- `parlour:3` Magna Save · 7 · 3 (3) · "The magnetic strip have to be Smooth. And harder to start." · played 1
- `quarry:1` The Drop · 7 · 4 (3) · "Remove the stone" · played 3, cards 4,2,3
- `whinstone:5` Elbow Point · 7 · 7 (5) · (no note) · played 2, cards 7,3
- `world-fjord:0` Aurora Drift · 7 · 4 (3) · "S little dier and more inclined." · played 2, cards 4,4
- `quarry:3` The Spoil Tip · 8 · 2 (3) · "Switch to putter on the top" · played 1
- `quarry:4` The Ledge · 8 · 4 (3) · "Fun!" · played 1
- `whinstone:3` Burnside · 8 · 5 (4) · "Interesting one" · played 2, cards 5,4
- `quarry:5` The Cannon · 9 · 3 (3) · "Fun but not really clear on the ace strategy" · played 1

### Copy of 2026-12-07 (builds v1.347.1 and v1.347.4), four pastes

**Forge, batch 7** (recipe as in `forge-maps.js` batch 7):

| Map | Key | World | Par | Verdict | Fun | Diff | Look | Took | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| b7-02 Wool on the Thorn | forge:t2m4gr | carded-moor | 4 | keep | 4 | 1 | 4 | 2 (also a 5) | "Something strange on the fairway. Like some fuzzy shader of some transparent thing still left." |
| b7-03 The Bamboo Sea | forge:18xkyvj | bamboo-surf | 4 | fix | 5 | 3 | 5 | 5 | "Fairway and green coloring a bit off otherwise nice" |
| b7-04 Three-Tier Falls and a Rainbow | forge:1hyygaf | valley-of-falls | 4 | fix (dull) | 2 | 1 | 5 | 3 | "Fairway colors off. Otherwise cool map. Do also a better flyover." |
| b7-05 The Hill of Round Doors | forge:15ba9td | hill-of-round-doors | 4 | fix (layout) | 1 | 1 | 4 | 3 | "Could be cool but redo hole placement in the world. This was a full and at the outskirts." |
| b7-06 The Glaze Stops at the Knees | forge:1mesreo | glaze-stops-at-the-knees | 4 | fix | 1 | 1 | 5 | 3 | "This one is cool but it you should have some mini golf is a better fit" |
| b7-07 Stampede off the Cave Wall | forge:pc7q2r | running-wall | 4 | keep (dull) | 4 | 1 | 5 | 5 | "Cool." |
| b7-08 Some Assembly Required | forge:7j7jr6 | still-on-the-sprue | 3 | not rated | | | | 3 | |
| b7-09 The Glass Birches, b7-10 Sheer Ice | | | 4 | not played | | | | | |

Earlier in batch 7: b7-01 Under the Fibre-Optic Willow (glowwood), keep, fun
3, difficulty right, look 3 (v1.342.0 copy).

**Released** (score /10 · took (par) · note, exactly as written):

- `halfmoon:1` The Bay · 1 · 4 (3) · "Looks ok, but the design is so unclear. What is the intent for the user to complete the hole? It just looks random"
- `halfmoon:4` Two Moons · 1 · 4 (3) · "I don't get this design at all. Do something else."
- `works:4` Turnstile · 1 · 3 (3) · "Werid design.. redo please."
- `prism:2` Periscope · 1 · 2 (3) · "Hard and too tight map"
- `prism:3` Kaleidoscope · 1 · 3 (3) · "This hole course is bad."
- `halfmoon:5` Over the Top · 2 · 8 (3), gave up 1 · "Way too hard, but I like the twist of no guardrail for to top of the incline/ ramp. But water have to be justified more in the background so you get shy. Like a park or something."
- `parkland:4` The Dell · 2 · 2 (3) · "Great looking map, but uninspiring design for the equally spaced bumps. Instead have a huge green with different plateaus so that is the hard part. And make the distance bigger so you have to use iron 5 or 7"
- `world-globe:0` The Snow Globe · 2 · 2 (3) · "Clipping with world animations and the map is fine but not good. Should have some ice and more fun complexity"
- `world-orrery:0` The Orrery · 2 · 2 (3) · "Ok design, but should made to fit better in the library world. Some books as obstacles perhaps etc."
- `prism:0` Whispering Gallery · 2 · 2 (2) · "Boring."
- `prism:1` The Dish · 2 · 1 (3) · "Too easy"
- `halfmoon:0` Half Moon · 3 · 2 (3) · "Almost. But the total course has too many similar styled holes. And this execution is that really there. The hole should be on the incline."
- `halfmoon:3` The Gateway · 3 · 1 (3) · "Too similar to first hole, just with added guidance with the wooded pass thru."
- `parkland:5` Homeward · 3 · 2 (4) · "Great looking, and nice with the water hazard around the home. But make it longer."
- `seaside:3` The Lighthouse · 3 · 2 (3) · "Estetiscs of this one is off. But connect in right mind, but need improvements in execution."
- `works:0` First Gear · 3 · 3 (3) · "Why is there an incline? Redo and make the moving thing more interesting decor style."
- `works:1` The Mill · 3 · 3 (3) · "Too much fog. And great in concept but lacking in execution. Should have proper boundary changed. And you should ace it if you can go straight and not hit the windmill. Remove the incline as well."
- `hakone:4` Two Valleys · 3 · 2 (4) · "Too easy!"
- `world-abyss:0` Slack Water · 3 · 5 (3) · "Great map design, but its not "grounded in the world" the mini golf Geometry moves when you change the camera not attached to the world in the background"
- `world-stairs:0` Three Doors Down · 3 · 1 (3) · "Lottery too easy. should have some alternative routes etc"
- `works:5` Grand Finale · 4 · 2 (3) · "The ramp is great, but the target platform is not that inspiring. There should be a challsnge in how hard you go, and there is non right now. So keep one oath and have some obsticl if you over shoot or under shoot."
- `dunmore:3` The Waste · 4 · 4 (3) · "Can the hill for the green be smoother?"
- `world-forge:0` The Forge · 4 · 2 (3) · "The size of the jump pad is too small. And s little weird. Great looks."
- `world-gasgiant:0` Balloon Hop · 4 · 5 (3) · "Juno mats is a bit weird but ok map. Should have longer distance."
- `world-pins:0` The Knuckles · 4 · 1 (3) · "Ok, too easy."
- `prism:5` Lighthouse · 4 · 6 (3) · "Ok. Can be tigheter"
- `halfmoon:2` The Bowl · 5 · 2 (3) · "Should start with mallet. Some tweak to make the incline even higher but otherwise ok map!"
- `seaside:1` The Bend · 5 · 2 (3) · (no note)
- `seaside:5` The Jetty · 5 · 4 (4) · "Cool design but wrong in execution. If you hit the middle of the 45 degree you should clear the map by ease. But if you miss by bad swing (off center) then you should fall in water."
- `world-pyramid:0` The Stepped Side · 5 · 3 (3) · "Have the world's started going to quick? The physics speed? This one is ok. Nothing special. Easy to "cheat" with the lob."
- `world-treecity:0` The Tree City · 5 · 4 (4) · "Nice but w little boring and the fairways dont need to be painted. Everything can be a farieay here."
- `parkland:1` Long Meadow · 6 · 2 (5) · "Great looking map, but a little boring / easy."
- `seaside:4` Island Green · 6 · 2 (3) · "Great looking map, but hard to get the angle right with the 45 degree bump."
- `world-popup:0` The Pop-Up Book · 6 · 6 (3) · "Cool.but a bit dull placement"
- `parkland:0` Opening Drive · 7 · 2 (4) · "A very nice looking map."
- `seaside:2` The Hairpin · 7 · 2 (3) · (no note)
- `works:3` The Line · 7 · 1 (3) · "Kinds fun, perhaps a bit easy or straight forward. But good."
- `world-ironriver:0` The Iron River · 7 · 6 (4) · "No hitbox on the rock next to the hole. Please remove them or add the hitbox. Otherwise great looking map."
- `world-maelstrom:0` The Maelstrom · 7 · 2 (3) · "Very cool. A bit too easy perhaps. And the map is lot anchored to the world. It shifts when you move camera like parallax"
- `prism:4` Prism · 7 · 1 (3) · "That is only nap that have been fun and interesting. Perhaps we don't need a full course. But we consolidate the best into a adventure golf instead here!"
- `parkland:2` The Elbow · 8 · 2 (4) · "Great! All around"
- `seaside:0` Sea Legs · 8 · 2 (3) · "Good starter course. Not amazing."
- `world-attic:0` The Marble Run · 8 · 2 (3) · "Domino's should fall when you land on the green. Otherwise great. Some flicker from some textures in the world. But overall design is fun."
- `world-railway:0` The Level Crossing · 8 · 2 (3) · "Great but easy"
- `world-turtle:0` Across the Shell · 8 · 1 (4) · "Very cool, but intro flyover could be a bit longer and from further distance. And length of course perhaps increased?"
- `world-glowwood:0` The Glowwood · 8 · 2 (4) · "Cool map. A bit easy, and the fairway paint is bad (everything can be fairway?) so not to ruin the look of the world."
- `world-rapids:0` Shoot the Rapids · 8 · 3 (3) · "Yes, good. But could have a clearer target and design on the map to simplify and show the intent. Also edges don't blend fully."
- `parkland:3` Over the Water · 9 · 2 (3) · "Amazing. Some bushes could be improved but otherwise great."
- `works:2` The Carousel · 9 · 3 (3) · "Fun! There is some polish perhaps on how the edges and so look but cool unique design that works fairly well. Would be cool if it was clock themed."
- `world-table:0` The Sugar Gate · 9 · 2 (3) · "One of the best maps. So good looking. Hitboxes could be improved"
- `world-threebody:0` The Three-Body Problem · 10 · 3 (3), played 2, gave up 1 · "Great map, perhaps a bit easy. And should be some effect when ball is swallowed by home."

### Earlier copies

Kept in HANDOFF.md, one section per copy ("From the forge's feedback …").
Those were written before this file and hold the notes but not every score.

## What changed since the last copy

- **v1.537.0**: Long Way Round, Bell Heather, The Ravine, Gorse Corner and The Beacon. Before the Fire rebuilt as islands in its river.

- **v1.536.0**: The Cone and Caldera, The Letterbox, Short Side, Stepping Stones.

- **v1.535.0**: Cooling Lake, Tabletop, Up the Wall and The Tube (now Little
  Planet) reworked; no plain white block stands in any mini hole; Loop the
  Loop's camera lets go sooner.

- **v1.531.0**: five mini holes reworked for how they play (above), none from a
  new score. The Bend is now The Whale.

- v1.472.5 corrected the straight shot on Three Against Two and separated
  the new bunker from the green on Crimson Bridge. Both await review.

- v1.472.0: The Gateway, Three Against Two, The Ait and Crimson Bridge reworked,
  Upside Down's camera and Long Ling's grass fixed. The game keeps the review
  list itself now ("Where it stands").

- **v1.392.4**: Change Ringing reworked (polish queue, top open row).

- **v1.392.0** (the copy of 2026-12-09): batch 8's two keeps went into the
  World Tour (The Glass Birches `birches`, Sheer Ice `sheerice`); the recipe
  drops its mini lean; no batch 9 was forged (CLAUDE.md → "Rework, don't
  add"). The 34 released lines went into the queue (above): The Weir
  reworked, The Backboard starts with the mallet, The Drop's stone tried
  out and put back (the straight putt dropped without it), The Spoil Tip hands you the putter on top. The rest are open, worst first.

- **v1.354.0**: Curio Hall replaces the three Freeform courses (above). The
  polish queue's Prism Pavilion rows are marked replaced.
- **v1.356.0** (this copy): only the green is painted on world holes now, and
  the ground is all fairway. The Tree City is all fairway (the Glowwood was rebuilt by hand in v1.351.0).
  Wool on the Thorn, the Bamboo Sea and Stampede off the Cave Wall went into
  the World Tour. Forge recipe for batch 8: `rough` off, `L` 85 → 105, `par`
  up to 115 for a four, `overPar` 0.3 → 0.5. The intro ride on forged holes
  starts further back. Batch 8 forged small: Saguaro Serigraph plus three
  carried from batch 7 (README → "The forge", "Batch 7's third copy, and batch 8").
- **v1.358.0**: creeks and ponds are one water (the creek's bed was mud, and
  its see-through water came out grey-green beside a blue pond), creek shores
  fade into grass with a wandering mud/gravel beach, green reed clumps, and
  bushes (the fringe's and the scrub round the holes) in leaf cards. HANDOFF
  → The Sandhill. The owner's ask to make the creek part of the design is
  PLAN.md §2c.
- **v1.359.0**: a burn in play gets the creek's shore and reeds, and
  Burnside's pool is a winding burn through the dogleg's corner (PLAN.md §2c).
- **v1.360.0**: Long Meadow reworked the Burnside way (polish queue #32).
  Two burn lines that looked right were measured and changed nothing — both
  flown by the driver — before the one past the belt bit. The bots decide.
- **v1.362.1**: The Bay reworked (polish queue #1). Three drafts were
  measured and dropped before the one shipped: a 45° corner bank into the
  bay took half the ball's pace, so only a near-full mallet got round the
  moon; and without water past the cup, hitting harder never cost anything
  (every window ran to 100%). A moon gentler than the green's grip (0.22)
  keeps the ball instead of handing it back.
- **v1.363.0**: Two Moons replaced by The Terrace (polish queue #2), the
  owner having said "do something else". A ramp shallower than the green's
  grip (0.22) holds only a ball going straight up it; one on the slant keeps
  its sideways pace and rolls back, so the safe way is two shots. Parks can
  now ask for a flowerbed in a gap between pads (`hole.beds`, life.js).
- **v1.364.0**: Turnstile reworked (polish queue #3). A cross of four arms
  centred in a gate never lets anything through — one arm is always across
  each half — so the turnstile is one bar, open twice a turn. A gate that
  faces a strip narrower than a putt's run-up is no gate: the second gate
  faces the path.
- **v1.365.0**: Over the Top eased (polish queue #6). The ace share alone
  did not say why it was too hard: `human-check.mjs` plays mini courses too,
  and it had the hole at 3.75 for the bot with hands, the only one over par,
  with nearly three putts a round. A wider mouth alone made the bot go for
  it and splash (rounds of 12 and 13); a cup further from the moon made it
  worse (the ball comes back too fast). A taller moon is what took the
  splashes out. Parks keep their limes, lamps and benches off any pond now,
  and draw a landing stage a hole asks for (`hole.stages`, life.js).
- **v1.366.0**: The Dell reworked (polish queue #7). A full 9 iron off a
  3.2 bluff runs twenty-five units, so "longer, so you need a 5 or 7 iron"
  meant the pin going from nineteen units to thirty, not a few more. Taking
  the foregreen away to force a carry changed nothing the bot did, so it
  stayed (PLAN.md §0.6). The bot with hands still two-putts nearly any
  green — its putting errors are small — so the tiers show in its card only
  as a few more threes; read the green in the game, not in its average. A
  bigger green needs its treelines cleared off its whole bounding box,
  which is what tests.html measures a tree against.
- **v1.368.0**: The Snow Globe reworked (polish queue #8). A rim a
  full-power ball can reach makes that line a sure thing, for a person as
  much as for the bot: the meter tops out, so full power is the one weight
  nobody gets wrong. Ice laid where balls are moving fast changes nothing;
  it has to lie where they slow down. A tour hole's world can now hide a
  crowd by geometry attribute (`place.hide`, `@name`).
- **v1.369.0**: The Orrery reworked (polish queue #9). The arm was never
  the hole for the bot with hands — it waits for the window, and a person
  timing a slow arm is not much worse — so the old table played in 1.5.
  What made it a decision was a gap a person can miss: two balls wide it
  is a needle (1.5° of putting error is ±0.28 across at eleven units),
  three balls wide it is aced every other round. The row of books is walls
  drawn as books (`kind: 'books'`, `row` or `stack`), so the obstacle is
  the world's own thing, as lesson 5 asks. Seen from the tee, +x is the
  player's left: the old blurb had the arm's sides backwards.
- **v1.370.0**: Half Moon reworked (polish queue #12). A cup cut into the
  slope itself would need a level pocket and a guard that follows the
  slope; a level landing part of the way up the moon does both with the
  pieces the course already has (`stairs`, a flat pad, `moon`). With the
  cup in the middle of the landing the moon funnels everything back into
  it (1.2% of the sweep, the bot with hands 1.23); half a unit off the
  middle and a taller moon above it (1.3) brought it to an opener's 0.65%.
- **v1.371.0**: Homeward reworked (polish queue #14), the first long hole
  under the owner's two notes (bigger greens, a harder short game). Its
  green was already at the slope limit (peak 0.137 of 0.14), so a harder
  green has to be a bigger one: broader knobs give more break for the same
  peak. Growing the green deeper towards the front put its seam on the
  climbing rows (0.016); grow it across and a little back instead. The bot
  with hands still two-putts most greens, so the short game shows only as
  a few more fours and fives; read it in the game.
- **After v1.371.0** (words only): The Gateway (polish queue #13) left as it plays, its
  words corrected. The tee's left is +x, and the gate is at +x. A dogleg
  version (the green turning right past the wall, a moon climbing west,
  the cup at its foot) had no ace line in three layouts: a crescent in a
  cross-piece under four units deep shuts the way to the moon, and a ball
  through a side gate reaches a sideways moon only off two rails.
- **v1.372.0**: The Lighthouse reworked (polish queue #15). The 45° bank
  is the only corner that keeps a ball's pace for the run along the top: a
  quarter-round corner in its place gave no ace at all, and a half-round
  end is The Hairpin, the hole before it. A narrower door makes the bot
  with hands a little worse at it than a person, not better: shut it to
  0.85 and the bot putts into the rail beside the base for ever, where a
  person would back out and come at the door again.
- **v1.373.0**: First Gear reworked (polish queue #16). An invisible fall
  was doing the work of the hole: take it away and the 45° bank leaves too
  little pace for the run through the mouth to the pin (0.38% → 0.02%), so
  the pin came a unit nearer. A conveyor would have given the pace back
  visibly, but The Line is that hole already. A gear for a gate wants its
  middle near the floor (half sunk in a slot), or at a ball's height it is
  narrower than the box the ball meets.
- **v1.374.0**: The Mill reworked (polish queue #17). The owner asked for
  the putt at the flag to drop, which every other drawn hole is built
  against, so The Mill is off `tests.html`'s CLOCKED list by name. With the
  pin straight on, the challenge has to be the moment: a narrower door and
  broader sails took the bot with hands' aces from most rounds to one in
  three. The old hole's 7.5 was the bot stuck in the corners behind the
  full-width brick; a house only as wide as the sweep, with rails, has no
  corners to get stuck in.
- **v1.375.0**: Two Valleys reworked (polish queue #18), the first long
  hole since the owner asked for a harder short game. A pond's water is the
  box round its hollows, so an L-shaped burn's box takes in whatever the L
  wraps — here the green, whose false front and hollow, and the bunkers,
  went under the water. Splitting the burn in two gave the second reach a
  level read off the first one's hollow (nearly dry), and two boxes side by
  side draw a shore across the water where they meet. One burn, cut half a
  unit below its banks (`pond`'s `freeboard`), keeps everything in the box
  dry, but leaves banks too steep to mow: where the brook crosses the
  fairway the row is rough (a fairway must hold a ball). And `tests.html`'s
  seam check no longer counts a crag's cliff as a step in curved ground:
  the rough beside the green took the green's tier shapes and met the
  waterfall's rock. The bot's putting holes nearly anything inside five units, so the
  green's tiers move a person's card and not its; the approach's length
  (9 iron → 3 wood) is what moved the bot.
- **v1.375.0**: Three Doors Down reworked (polish queue #20). A pipe's
  exit fixes the line, so a door aimed at the cup is an ace for any line
  into the door; and a tour hole's 0.4 cup swallows a ball rolled over its
  middle at almost any pace, so it is an ace at most weights too. The ace
  through a door is now aimed 0.36 off the cup's middle (only a ball
  arriving slowly catches the edge: about one weight in eight that gets
  over the top of the stair).
- **v1.376.1**: Grand Finale reworked (polish queue #21). A drop before a
  jump evens out the weight (the speed it adds is the same for every
  putt), and a rail to bank off soaks up the rest: the bank lines off the
  chute's rails holed out at anything from two thirds of a mallet to full.
  Water past the green as well as short of it was too hard (the bot with
  hands 6.75: it lays up at the foot of the chute and every splash puts it
  back there); sand behind a rail is the long miss instead. And any cup a
  straight shot from the tee can reach is a straight putt at the flag, so
  the ace bends off a 45° bank *after* the jump, where the pace it keeps
  still decides it.
- **v1.377.1**: The Waste reworked (polish queue #22). A terrace field's
  `w` is how much of each tread its riser takes: at 0.5 with three treads
  the knoll read as steps, at 0.75 with two it reads as a hill. A sculpted
  knob behind a flat cup is the cheapest way to make a long-game putt a
  read: it moved the bot with hands more (2.00 → 2.13) than the green's
  extra size took off.
- **v1.378.0**: The Forge reworked (polish queue #23). A belt brings any
  ball to its own pace (the friction is part proportional to speed, so a
  push has a terminal speed), and a launch pad keeps the pace it is given:
  a belt that ends at a pad throws every ball the same distance, and a
  bigger pad only makes that a surer ace. To make weight matter after a
  belt, set the ball down first (a deck it stops on) and let the next shot
  be the player's own pace. A big trampoline is also several hops for a
  slow ball, which reads as random; a kicker ramp is monotonic.
- **v1.379.0**: Balloon Hop reworked (polish queue #24). Lengthening a hop
  hole moves the line as well as the weight: a mat throws along the
  heading the ball arrived on, so the next balloon has to sit on the line
  from where balls actually stop to the mat, or no shot reaches it (the
  first draft averaged 12.2 for the bot with hands, every round given up).
  A bowl round a cup is an ace funnel; a plateau is a putt.
- **v1.380.0**: The Knuckles reworked (polish queue #25). On a tour hole,
  where the straight-putt rule does not apply, a weight hole with a clear
  straight line is not a weight hole: the cup catches a centred ball at
  almost any pace, so the hardest hit was the surest. Block the line (here
  with pins, which belong to the world) and keep the flag off any floor a
  ball can run along — a valley floor is a gutter to the cup.
- **v1.381.0**: The Bowl's bank raised (polish queue #27), the small tweak
  the owner asked for and nothing else.
- **v1.382.0**: The Jetty reworked (polish queue #29). A bank at 45° does
  not turn a ball through a right angle: the rail keeps only RESTITUTION
  (0.62) of the pace square to it, so the ball leaves (1+e)/2 along and
  (1−e)/2 back — 13° short. A bank meant to send a ball square along a
  plank is turned 0.12 rad past 45°. The Bend was left as it was (no note).
- **v1.383.0**: The Stepped Side reworked (polish queue #30). A slope up
  to a flag is a speed governor — it hands every ball over at the same
  crawl — so a flag at the top of one is easy whatever came before it. Put
  the flag where the ball has to arrive with pace, and something behind it.
- **v1.384.0**: The Pop-Up Book reworked (polish queue #34). "Placement"
  on a tour hole means where it sits in its world (The Hill of Round Doors:
  "redo hole placement in the world"), so the hole was moved into the busy
  part of its own ground rather than given furniture: the world's scrolls
  round the green and its river behind it. Island Green (#33) was measured
  and left: see its row for why the square kicker made it a giveaway.
- **v1.385.0**: The Line reworked (polish queue #37). A back rail close
  behind a pin is a funnel: overhit balls come back down their own line
  into the cup (README → "The hole lab"). Look for it first on any hole
  whose lab window sits at full weight.
- **v1.385.1**: The Iron River's shards made hard (polish queue #38). A
  world's own thing on a sculpted hole that the ground scan cannot see
  (thin and upright, so `floorAt` looks past it) is located from two
  pictures with known camera numbers — the editor camera keeps the aim's
  yaw, not the one asked for — and given unseen walls with an absolute
  `base` at the ground's height; drawing them once (no `kind`) shows
  whether they sit on the thing.
- **v1.386.0**: The Maelstrom reworked (polish queue #39). The second
  hole this round whose ace was a pace governor (The Line's back rail, the
  putter's full pace here): find what hands every ball over at the same
  speed, and put the flag where that speed is wrong.
- **v1.386.1**: The Marble Run's dominoes fall on the tray again (polish
  queue #43). A fix that lives in one line of data (`PLACES`) can be lost
  in a merge without a test noticing: give each such fix an assertion.
- **v1.387.0**: The Level Crossing reworked (polish queue #44). On a hole
  with movers the hole lab sweeps one moment and the bot with hands waits
  for the best one, so neither says how hard it is for a person: sweep
  aim, weight and start time together (0.21% here). And a single post on
  the line is too thin to shade a cup from the tee: the cup takes ±0.4,
  so whatever stands on the line must be about a unit across.
- **v1.387.1**: The Sugar Gate's breakfast things made hard (polish queue
  #50). A hole sculpted to a world's things (`world-ground --any`) has them
  as ground only, and a thing one cell across is a ramp to a ball: give
  every cell standing clear of the cloth a `solidGrid` post too.
- **v1.388.0**: The Three-Body Problem's swallow (polish queue #51). A
  well taking the ball was a toast and a ball frozen on the rim; now
  game.js `spiralIn` winds it down into the core over the hold, and
  render.js flares that well (`gulp`, its lens swelling) for as long as it
  holds the ball, with a violet spit at the moment it is taken
  (`swallowAt`). The difficulty was left: a person does not find it easy.
- **v1.389.0**: Shoot the Rapids made readable (polish queue #47). Played
  up the river from its foot, the pool's mouth only opened on the last
  reach, so every ball reached it at the river's pace and the sweep found
  none that could reach the cup. Now a cross-river putt from the near bank
  to a pool with nothing past it, the belts tinted as water (`pad.tint`
  keeps the planks' pace), and the clutter cut. The bot with hands did not
  get worse at it (2.0): its first putt stops near the cup every time.
- **v1.392.5**: the long game's short game, game-wide (the owner's note
  under meta point 2). A long green takes a pitch (`LANDING_LONG.green`:
  bounce 0.34 → 0.12, grip 0.86 → 0.62), the ball and cup are smaller
  (`LONG_BALL` 0.45/0.6 → 0.36/0.5), chips and long putts miss more
  (`SWIPE.CHIP`, `SWIPE.LONG_PUTT`), and every long green is grown up to
  25% round its middle where its ground allows (`courses.js → growGreens`;
  half of them take the full 25%, alpine's sit on curved ground and keep
  their size). The bot with hands does not feel the swipe bands, so its
  card says only what the greens and cup did.
- **v1.393.6**: greens given back some bounce (the owner: "back a little on
  the bounce. It feels a bit too low bouncy currently now on the chipping"):
  `LANDING_LONG.green` 0.12/0.62 → 0.20/0.70, about halfway to the old
  0.34/0.86.
- **The Marble Run, moved to its dominoes** (2026-12-29). The hole's one
  event ran 15 m behind the player's left shoulder: from the tee they saw a
  fireplace. When a world has something that happens, stand the hole so the
  tee looks at it and the last putt runs towards it.
