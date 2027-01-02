# Loft Links

A **World Tour** of twenty holes, each played inside a world borrowed from
Ethan Mollick's Portals ([The World Tour](#the-world-tour-every-hole-in-a-world))
— and beside it in the same picker, the game this started as:

Twenty-two six-hole courses of 3D golf under two tabs, **Mini golf** and **the
long game**, and four kinds (since v1.236.0, when crazy golf was folded into
adventure — the owner: "world, mini golf, long game", mini golf in two; and
from v1.319.0 to v1.353 mini golf in three, with **Freeform**: holes drawn as
pictures — folded back into Adventure as [Curio Hall](#curio-hall-three-halls-v13540)
in v1.354.0).
**Classic** mini golf: four courses of lanes, rails, ledges, banks,
carries and half moons. **Adventure**: six where the course plays back. Three of
blades, gates, bumpers, angled banks and pendulums, where the shot is a matter
of timing rather than of aim — and on Clockwork Court of bells geared to each
other and a mill race under the machinery, where a mistimed shot is a stroke.
And three where the floor itself is the obstacle — ice that
will not let the ball stop, belts that carry it off, launch pads that throw it
in the air and pipes that put it somewhere else entirely, all on the side of a
volcano, and Apogee Yard, where the floor is ordinary and the *ball* is not: six holes at six gravities, from three tenths of a g to two and
two fifths. **The long game**: six full-size courses with no fence on any of
them — four built out of the shape of their own ground, and one with almost no
ground at all — Ashdown
Park, a parkland falling three units off a bluff and climbing back to a shelf,
with a blind green in a dell between two hills and a lake the whole hole tilts
into; Whinstone Links, open rolling country with a whinstone sandhill the size
of a hill down the right of one of them; Dunmore Heath, where the interest
is the moor itself — crests, hollows, a punchbowl, a spiral, a burn round a
dogleg, a tarn on top of four units of hillside and a gorge two units deep
across the last of it; and
Redstone Canyon, which is the only one made of ground that is *missing*;
Coral Keys, six holes round the coasts of big islands in a lagoon, where every
hole has a line across the water that saves a shot and a way round on dry
land that does not; and Alpenglow Pass, a mountainside of granite crags, a
glacier tarn and stream, fir woods and snow-capped peaks. three.js (vendored, r128), plain ES5-flavoured JavaScript, no
build step and no other dependencies — same as everything else here, open
`index.html` and it runs.

Two rules run through the whole card. **A course gets harder as you play it** —
hole one introduces something, the middle develops it and the sixth asks for all
of it at once — and the same climb runs across each group, so the four mini
courses are in the order of how much they ask for and so are the crazy, the
adventure and the long ones. **A hole is not the hole beside it**: ninety holes
on one list is ninety chances to write the same corridor again, and
the way out is the *plan* rather than the furniture. See
[The order the holes are in](#the-order-the-holes-are-in).

It is a deliberate sibling of [Pocket Links](../golf/README.md) next door: same
module split, same scoring vocabulary, same rule that the physics is pure and
lives in exactly one file. The difference is a third axis, and everything that
falls out of it — height, ledges, carries, and a bag of clubs to deal with
them.

## Files

| Path | What it is |
| --- | --- |
| `PLAN.md` | The open work, ordered by impact, and the constraints that stopped earlier attempts at it. |
| `index.html` | Page shell: scoreboard, canvas, power/loft controls, banner, course picker, scorecard. |
| `style.css` | Page chrome. The course itself is all WebGL. |
| `js/config.js` | Every tuning constant. Nothing else holds a magic number. |
| `js/courses.js` | The ninety holes, as data, plus the rail generator, the band layout the long-game courses are written in — rows that tilt and carry their level into the next one, and a cross-fall that puts a whole hole on the side of a hill — the dune fields the links is made of, the landforms the two parkland courses are shaped by, the bag each hole is played out of, and the [draw](#the-draw) behind the picker's die. |
| `js/physics.js` | The simulation. No three.js, no DOM, pure. |
| `js/forge.js`, `js/forge-maps.js` | [The forge](#the-forge-new-tour-holes-made-by-a-tool-and-rated-in-dev-mode): new tour holes made by `tools/forge.mjs` from Portals worlds' own ground (`forge-maps.js`, generated), built and kept here with the owner's verdicts on them (localStorage, dev mode). Loaded after `endless.js`. |
| `js/quest.js` | The main quest: every course the picker shows, a leg of worlds and a Challenge in turn (classic, real course, adventure, long game, another real course, worlds, challenge, and round again: `LAP`) as one road: two mixes, the picked courses (`MAIN`), the rest as extras, then Mastery (fewest stars first). Progress in `CONFIG.QUEST_KEY`. Loaded after `forge.js`, by `index.html` and `tests.html` only; `game.js → drawQuestMain` draws the road. Released holes rated in dev mode take a 1–10 score and a comment (`forge.js`), copied out lowest first. |
| `js/portals.js` | [The World Tour](#the-world-tour-every-hole-in-a-world): the twenty-six holes — hole, palette, shelf, caption and the Portals world each is played in — the tour's deal, and `courseById` taught to answer `portals`, `portal-library` and `world-<id>`. Written with `G3.authoring`; loaded straight after `courses.js` on every page that loads that. |
| `js/worlds.js` | The tour holes' stand-in set pieces, for when the live world is not drawn. three.js primitives only. Loaded before `render.js`. |
| `js/backdrop.mjs`, `vendor/portals/` | The live worlds: Portals' own engine, kit, twelve worlds and three.js r170 (vendored unmodified, CC BY-NC-SA 4.0), and the module that builds one behind a hole and fits the hole into it. |
| `js/tour-ground.js`, `tools/world-ground.mjs`, `tools/bake-ground.mjs` | Ground baked from a Portals world for a hole sculpted to it (generated), the tool that reads a world's terrain, and the one that bakes a piece of it. |
| `tools/world-plan.mjs`, `tools/world-hole.mjs`, `tools/world-holes.json` | [Inside the worlds](#inside-the-worlds): a world photographed from above, and a long hole laid in it with the world's own things solid. |
| `tools/portal-check.mjs`, `tools/portal-shot.mjs` | Every world played by the caddie with its ace share and widest windows; and one shot on one world, traced. Plain Node. |
| `js/audit.js` | The [geometry audit](#the-pictures-which-neither-suite-can-see): the faults that are invisible to the ball and obvious in a screenshot. Pure — read by `tests.html`, by the inspector and by the turntable. |
| `js/handicap.js` | The two handicaps: the World Handicap System's arithmetic and the clubs' ratings (README → "Handicap"). |
| `js/scoring.js` | Scorecard arithmetic and the save file. |
| `js/swing.js` | The swing gate (what a shot past a full swing costs), shot shapes, the arithmetic of the four swing styles and the strike grade. No DOM, no three.js. |
| `js/school.js` | The range's swing school: the lessons, what passes one, and what to say while the marker moves. No DOM, no three.js. |
| `js/monitor.js` | The launch monitor (the range, and ball stats on every long hole) and the range's coach: the numbers off one flight (ball speed, launch, spin, spin axis, height, hang time, land angle, carry, total, curve, side), the coach's lines about why it flew like that, the shots to practise with the drag that plays each, and the bag card. No DOM, no three.js. |
| `js/audio.js` | Synthesised sound effects, the weather's sound bed, the mute and the tab-out — no audio files to ship. |
| `js/music.js` | The house band: a smooth jazz quartet, synthesised a bar at a time. |
| `js/themes.js` | What each course looks like: a palette per theme, and nothing else. |
| `js/textures.js` | Every texture, drawn into a canvas at load, and the rule that keeps them shared. |
| `js/shaders.js` | The shaders written by hand rather than by three.js: the sky, the water, the hills on the horizon, and the two splices into three.js's own — the turf and the ground beyond the course. |
| `js/weather.js` | The sky each hole gets, the wind everything answers to, and the rain, mist and motes. |
| `js/postfx.js` | What happens to the picture after the course is drawn: bloom, light shafts, tone mapping, grade. |
| `js/flyover.js` | The intro sweep's path: four keys (or, on the tour, the world's own flight line in front of them), a curve through them, and the rule that keeps it out of the hillside. Pure — no three.js, no DOM. |
| `js/replay.js` | The ace replay's tape: every shot recorded a physics step at a time, read back for a hole in one with the cut to the cup and the slow motion timed off it. Pure — `render.js` places the camera, `game.js` plays the tape. |
| `js/bot.js` | The greedy player: fan out candidate shots, keep the one that finishes nearest the cup, refine twice. And the caddie's [plan](#the-plan-v11280) over it: a graph of where shots come to rest, searched for a route to the cup. Pure — no three.js, no DOM. What proves every hole is solvable in `tests.html`, and what plays for you in [autoplay](#the-caddie-autoplay). |
| `js/life.js` | What is on a hole that is not the hole: the long game's [dressing](#the-life-on-the-long-game) and its flock, ducks and butterflies, and the [world round each drawn hole](#the-worlds-round-the-drawn-holes) — a recipe per theme. Static props are built as one mesh per hole; what moves is stepped every frame. Loaded before `render.js` on every page that loads it. |
| `js/snakes.js` | The Easter egg on Tyresö 11: adders asleep in the rough left of the fairway (`hole.snakes`), two of which come to look at a ball that stops near them. Drawn and heard only, never physics. The game does not announce it. |
| `js/scenery.js` | What stands around a real course beyond its holes: paths and fields painted into the turf map, the railway and its railcar, buildings, stone-walled tees, pond reeds, bushes. Baked by `tools/bake-scenery.mjs`; see REAL-COURSES.md → "Scenery". |
| `js/scenery-props.js` | Single buildings and things with a look of their own, for `scenery.js`: Åda's clubhouse, black houses, lookout stairs, deck, flags, cars and granite. Positions come from the bake. |
| `js/sandfx.js` | What a bunker does back: grains ploughed up off both shoulders of a rolling ball at a rate and height set by its speed, a furrow pressed in behind it, and a landing's crown, dust and crater shaped by how fast and how flat the ball came down and how long it had been in the air. Multiply-blended marks that stay for the hole. Nothing in the simulation. Loaded before `render.js`, which runs without it. |
| `js/groundfx.js` | What the rest of the ground does back. Grass: clippings in the course's own turf colour (most off the rough, a few off a green), a pale shiver running out through the grass, soil and dust off a hard landing, a faint dent where a ball comes down firmly on grass (a soft landing leaves nothing), a faint track pressed through the turf behind a rolling ball that stands back up within about twenty seconds, blades flicked off a ball running through the rough and a fine spray off wet grass. Marks on grass are laid up among the blades (`render.grassLift`), not on the ground, which the shells hide. Water: a crown of drops leant along the line of entry, a column after a hard one, mist, foam and ripple rings (big drops falling back ring the surface too). Lava: cooling embers, gobs, smoke and orange rings. Splinters off wood, frost and a glitter trail off ice, embers off a crust, the strike's clippings and clod, and off a fairway struck with real power (over 85%) a small divot scar with the brown earth in it — nowhere else (the owner: "only if you hit fairway with power"), a knock of dust off a rail, and the brass ring where a drop would go while the penalty card is up, with a bead at each stop on the line back it can be slid along. One point cloud, a ring pool and a mark pool, all built at `init` and kept in the scene hidden so nothing compiles mid-hole; the marks share `sandfx`'s mark program. Nothing in the simulation. Loaded after `sandfx.js`, before `render.js`, which falls back to its old bursts without it. |
| `js/clubs.js` + `tools/club-index.mjs` | Generated club pins, file names and scorecards for deferred courses. Run `node golf3d/tools/club-index.mjs` from the root after changing a deferred hole's name or par. `G3.courseCard` supplies names and pars to the picker and Dev catalogue without building terrain. `G3.loadClub` fetches a real club's ground for a plan or a round. Check `G3.clubReady` before reading its `holes`. |
| `js/flag.js` | The flag on the pin: a printed design per course (and for the World Tour, Endless, forged maps, the range and Challenge mode), painted front and back on one canvas, and the cloth — a Verlet particle sheet stepped in the pin's frame under the weather's wind, less the pin's own movement, with the hoist nailed to the pole. Pure arrays, no three.js, so `tests.html` → FLAG steps it for real. `render.js` draws it on the coarse sheet, or through a Catmull-Rom sheet three times finer once the flag stands over ~70 px tall on screen, and keeps its old drawn ripple on Low and Auto's last rung (`cloth: false` in `CONFIG.QUALITY_TIERS` / `QUALITY_AUTO`). Loaded before `render.js`, which flies a plain red flag without it. |
| `js/render.js` | The course, in three.js: building a hole, lights, water and the frame. Consecutive real holes with the same ground, walls, theme and weather keep the batched terrain and grass, with the cup moved by shader uniform. Leaving the estate disposes that group. |
| `js/render-camera.js` | Where the eye is: the seats, the chase and the director's moves, the flyover, lap, dive and replay cameras, and the lens. |
| `js/render-state.js` | What the drawing files share: the module state `R`, and `G3.draw`, the table they call each other through. Loads first of them; `render.js` last. |
| `js/render-grass.js`, `render-ground.js` | The materials, turf and blades; and the pads and terrain they lie on. |
| `js/render-trees.js`, `render-props.js`, `render-land.js` | Everything that grows; what stands about; and the country beyond the hole. |
| `js/render-sky.js` | When the clouds are drawn, a strip at a time, and how the wind moves them ("The sky"). |
| `js/render-horizon.js` | The real land round a real course that has it, in place of the made-up country (REAL-COURSES.md → "The view past the course"). |
| `js/render-roots.js` | The foot of near trees on a real course: flared roots, bare soil or straw, twigs and nettles. |
| `js/render-figure.js` | The shade of the golfer, the ball and the feet of near trees and bushes on a real course. |
| `js/render-bells.js` | [Bellwater](#bellwater): the bells, the bronze plate, the stone walls, the gates and the lake going down, and the seat a bell shot is watched from. |
| `js/render-wreck.js` | The broken ship on Coral Keys 3 (Layout, "The wreck"). |
| `js/render-houses.js` | Lyngvik's clubhouse, Alpenglow's chalet, the pagodas and shrines. Each is three meshes (plain, tiles, glass), coloured by the vertex; some windows are lit at dusk. |
| `js/render-glacier.js` | The glacier on Alpenglow 3 (Layout, "The glacier"). |
| `js/render-mist.js` | The mist lying on the ground of the made-up long courses, the gusts over their grass and the ball's wake (Layout, "Ground mist"). |
| `js/render-bushes.js` | The bushes of the made-up courses, their blossom, and the stones by their streams ("Bushes"). |
| `js/render-remix.js`, `js/remix-data.js`, `js/remix/` | Animals and trees lifted out of the Portals worlds, standing or running on a hole of the game's own ("Inside the worlds", "Remixed worlds"). The data is written by `tools/bake-remix.mjs`. |
| `js/render-gristmill.js` | The windmill on Lyngvik 5 (Layout, "The windmill"). |
| `js/render-chain.js` | [Chain Reaction](#chain-reaction): the dominoes, the books that fall as bridges and doors, the seesaws, the cannon and the music box's key. |
| `js/render-machines.js`, `render-bunkers.js` | What moves or glows; and the baked shade of bunkers, rails and buildings. |
| `js/minimap.js` | The hole from above, drawn per pixel out of `physics.surfaceUnder` — the course picker's plans, and the one on the hole card. The map you play on is not this: it is the hole itself from above ("The three cameras" → Map). |
| `js/bag.js` | The club picker: a modelled bag that rides in front of the camera, holding whichever clubs this hole hands out. |
| `js/golfer.js` | The golfer holding the club at the ball on the real courses: the model and its one pose function. Loaded before `bag.js`, which places it. |
| `js/flag-art.js` | The pictures on the Pro Shop's flags, by item id. Loaded after `flag.js`, which paints them. |
| `js/critter.js` | The caddie companions: three animals, an old shoe and an oracle, all with googly eyes; how each is built and what it does about a shot. Loaded before `bag.js`, which places the one that is hired ("The Pro Shop", Caddies). |
| `js/debug.js` | The course inspector — `?debug=1`, or <kbd>G</kbd>. The tool for building a hole. |
| `js/game.js` | Loop, input, and what a shot means. |
| `js/custom.js` | The hole the editor is playtesting, read out of `localStorage` and filed as a one-hole course. Does nothing unless the URL asks for `?course=custom`. |
| `level-editor.html` + `editor/` | The [hole editor](#the-hole-editor): a plan you draw on and the game's own renderer showing what you drew. |
| `../vendor/three.min.js` | three.js r128, vendored once at the repo root and shared with the other 3D pages. |
| `tests.html` | Headless test harness — pure logic, no WebGL. Open it; green is green. |
| `shader-tests.html` | The other half: compiles every shader for real against a live context. Green is green there too. |
| `ui-tests.html` | Headless CSS/UI test harness: checks custom property definitions and active control states. |
| `turntable.html` + `tools/turntable.mjs` | [The turntable](#the-pictures-which-neither-suite-can-see): every hole drawn from eight fixed angles, as one contact sheet per course, with the audit's findings printed under each row. |
| `js/lab.js`, `hole-lab.html` + `tools/hole-lab.mjs` | [The hole lab](#the-hole-lab): every line and weight from the tee out of every club in the bag — how many are aces and how wide their windows are, whether a shot aimed straight at the flag drops, and the caddie's card. The page draws the traces on the hole's plan; the tool prints the numbers. Pure, no install. |
| `tools/par-check.mjs` | The bot plays a course and prints its card against par — a reading of each hole's shape (a par 4 it drives in one has no second shot). Plain Node, no install. PLAN.md §0 sets the line it is measured against. |
| `tools/human-check.mjs` | The same bot with a person's hands (`CONFIG.BOT_HANDS`: every stroke off line and off weight by a normal draw, and the shot chosen knowing it), playing a course many rounds and printing the average, the spread and the balls in the water per hole. The reading of whether a hole is *fair*, which the perfect bot cannot give: it threads any gap because in its world nothing lands either side of the line. Seeded; `--rounds`, `--hole`, `--seed`. |
| `tools/perf-budget.mjs` + `tools/perf-baseline.json` | What a frame costs on a phone, an iPhone, an iPad and a PC: draws, triangles, memory, pixels and programs on six holes, against the saved numbers. Fails when a count is a tenth over. `--device`, `--rows`, `--save`. Counts are exact and repeatable; the milliseconds are this machine's and are never judged. |
| [PERFORMANCE.md](PERFORMANCE.md) | The weekly log of those counts. |
| `tools/perf-profile.mjs` | Performance profiler covering cold script evaluation, lazy course materialization, aim preview & shot flight stress, minimap rasterization, caddie search, and headless Chrome boot, hole/theme/estate transitions, gameplay frame stress, and course picker UI (`--cpu-only`, `--json <file>`). |

The three files above `weather.js` in that list are three of the four different
jobs the renderer used to do in one file. Picking colours, drawing a texture,
writing GLSL and placing a mesh are not the same activity, and none of them
should require scrolling through the other three: `themes.js` is where a course's
palette lives, `textures.js` owns every canvas the game draws into *and* the
rule that keeps one grass serving a whole course, and `shaders.js` holds the
places where the answer is GLSL rather than a property. What is left in
`render.js` is the part that actually builds a hole.

That part had itself reached 20,900 lines by v1.436.0, and was cut by subject
into the `render-*.js` files. A name one of them defines and another needs goes
on `G3.draw` in the file that owns it and is read as `DW.name`; every page that
loads `render.js` loads them all, `render-state.js` first and `render.js` last.

## The bag

Seven clubs by default, in `config.js`, and two more a hole may ask for — and
**mini golf has a bag of its own**: every hole on a mini, crazy or adventure
course is played with one putter (`CONFIG.MINI_BAG`, "One putter" below), a hole
marked `needsLoft` adds the pitch and the wedge, and a hole may still name its
own `bag`. With the long game's bag the bot's first club on two dozen mini
lanes was the driver, and the wedges flew over the baffles, beaches and water
the holes were built round. The flag lives on the hole (`hole.mini`) rather
than the course, because the showcase deals holes into a round of its own. A club
was a loft and a ceiling on power and nothing else for a long time — the
simulation never hears the word "club", it is handed a launch angle and a
speed — and it is now a loft, a ceiling and one number about what happens
*after* the ball lands. See [Backspin](#backspin).

| Club | Key | Loft | Full swing | Carry | Apex | Total on fairway | What it is for |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Putter | 1 | 0° | 10.5 | — | — | 5.5 (8.0 on green) | Rolls flat and true. Full power is still a tap, which is what makes it the club you can aim. On a long-game green it is the only club (see [Putting](#putting)). |
| Driver | 2 | 12° | 24 | 31.4 | 3.47 | 41.4 | The reach club. Comes off low, climbs, and still runs when it lands. Not playable from sand. |
| 5 Iron | 3 | 17° | 17.9 | 20.7 | 3.39 | 27.0 | The long iron: the second shot on a par 5, and the long par 3. |
| 7 Iron | 4 | 22° | 14.4 | 13.9 | 3.21 | 17.9 | The long approach. Carries what the driver runs into. |
| 9 Iron | 5 | 32° | 13.3 | 11.0 | 3.21 | 14.1 | The short iron: high at the flag, and it still releases a little. |
| Pitch | 6 | 45° | 12.3 | 8.1 | 3.10 | 10.5 | Up steep and down steeper; stops near where it lands. The long game's wedge. |
| Wedge | 7 | 52° | 13.3 | 8.8 | 3.79 | 11.2 | The lob: straight up, over anything, and it does not run when it lands. |
| Mallet | 8 | 0° | 20 | — | — | 12.1 (15.8 on green) | Not in the default bag. A putter with a hammer behind it, handed out on holes that are played along the floor. |
| Gap Wedge | 6 | 44° | 13.4 | 10.2 | 3.43 | 13.2 | Not in the default bag: mini golf's lofted club (`MINI_LOFT_BAG`, id `chipper`). The strong wedge — carries the trouble and still checks up. It replaced the Pitch in both games at v1.240.0, when the owner found the Pitch weak in mini golf; that was meant for mini golf only, so since v1.251.0 the long game has its Pitch back and the Gap Wedge sits a degree under it (44°, `AIR_LIFT` 1.0) so each keeps its own flight. |
| Checker | 9 | 38° | 13.1 | 10.0 | 3.32 | 10.4 | Not in the default bag. An iron's carry with almost none of the run: `bite: 0.78`. |

Every full swing tops out between three and three and a half metres, the way a
real bag does — a tour 7 iron peaks as high as a drive — and each club down
the bag lands steeper than the one before it, 27° for the driver to 61° for
the wedge. That is the lift (`CONFIG.AIR_LIFT`, by loft), solved per club
together with its power so that every club still runs to where it did; see
[The flight](#the-flight). Carry and total are the picker's card, and
`tests.html` measures both off a flat fairway ("what the card says"), because
for a long while the pitch's and the wedge's said 14.6 and 13.0 after the turf
had made them 10.5 and 9.6. The wedge was 58° and 12.7 until v1.124.0, and it
was the weakest full swing in the bag; more pace at 58° sent it up past every
other club's apex before it bought much distance, so it is 52° now.

**Out of a bunker** the bag changes (`game.syncLie`, the same place that hands
you the putter on a green). The driver is not in it: its `sand` is 0, and the
club in hand drops to the 5 iron. The irons stay, but each is capped at a
fraction of its own ceiling (`club.sand`, `physics.fromLie`): 0.90 for the 5
iron, 0.92 for the 7, 0.95 for the 9 — never under 90% (the owner, v1.335.0);
what the sand mostly takes is backspin, to 30% (`LIE_SPIN`). **The rough** cuts
a little: every lofted club keeps 95% of its swing and 60% of its backspin
(`LIE_POWER`, `LIE_SPIN`), so finding the fairway pays (v1.335.0). An island's
beach (Coral Keys) is sand underfoot but not a bunker: it plays as rough
(`physics.lieOf`). The lie chip over the controls says all three — Bunker,
Rough, Beach — with the power and spin left. It is a cap, not a scale: a half swing from sand is the
half swing it is from the fairway. The putter and both wedges have no `sand`
and lose nothing. The shot, the aim preview, the "full ≈" readout (which reads
"sand: max ≈" there) and the bot all go through the same function. So do the
bag's cards (v1.125.0): in a bunker each capped iron's card shows its carry,
total and power at the sand ceiling with SAND in its band, and the picker's
reach line says "from sand" — measured the way the club's own card is, a full
swing on a flat fairway (`game.lieCards`, handed to `bag.setLie`).

### The flight

A struck ball is lifted square to its path by an amount that depends on its
loft, and the lift wears off as it flies (`physics.carryFlight`,
`CONFIG.AIR_LIFT`, `AIR_DECAY`). There is no drag: lift does no work, so the
ball lands as fast as it left and the turf's run is the run it was tuned for.
The shape is a struck ball's rather than a thrown one's — low off the face,
the top past halfway, down steeper than it went up.

The first lift was one figure that stopped at 32°, so only the driver and the
7 iron had it, and the pitch and wedge flew the plain arc. Measured against a
real bag that was backwards: the 7 iron topped out at two metres and the pitch
under that, against the driver's three and a half. The table is solved, not
drawn — it rises to the 7 iron and falls again, because a 45° face already
launches the ball at the sky and needs less help getting there. It applies
everywhere, mini golf's chips included; full swings on a green finish within
half a metre of where they did. A topped shot gets none of it here, and in the
long game's air `SHAPE.TOPPED_LIFT` of its lift.

### Backspin

`bite` is the fraction of the ball's ground speed that its **first** landing
takes away, spent once and gone. It is the third number a shot has ever
carried, and it exists because a bag of loft and power has no way at all to
write two clubs that differ in what happens after the ball comes down. Every
club in the file until now said how far and how high; none of them could say
whether the thing stops.

The numbers in the table above are what that buys. The Checker and the 9 Iron
carry within a unit of each other — 10.0 against 11.0 — and the iron runs on
another three, where the Checker's landing leaves it under half a unit.

It is not in the default bag, and the reason is the same one that keeps the
mallet out of it: a club that lands and stops would be the answer to half the
older courses, most of which are built on the assumption that arriving and
staying are two separate problems. It was written for Icehouse Yard's Glass
Table, an iced green half a unit up (replaced by Up the Wall in v1.284.0, itself gone in v1.574.0), and
it is in the bag on **The Cold Room**, whose green stands on a dais.

The simulation still does not hear the word "club": `launch()` takes an angle,
a speed and a number for what the first bounce costs, and `config.js` decides
which club supplies which.

### What is in the bag today

A hole may name its own bag — `bag: ['putter', 'checker']` — out of
`CONFIG.ALL_CLUBS`, and `G3.bagFor(hole)` is the one place that resolves it.
Everything downstream reads that rather than `CONFIG.CLUBS`: the number keys,
the cycle, the modelled bag in the corner (`bag.setBag`), the green lock, and
the bot in `tests.html`, which plays every hole out of the bag the hole hands
out. So "solvable" now means solvable with the clubs you are actually given.

Taking the loft away is the cheapest obstacle in the game — no geometry, no
moving part, nothing to collide with — and it is the only one that changes what
the *player* has to do rather than what the ball has to get past. It is what
The Mill, Bumper City and The Gearbox needed: each was a fine timing hole
with a wedge in the bag that could be chipped straight over the thing it was
about. The Backboard loses the lob for the same reason and keeps the driver,
because that is a hole about a line rather than about pace.

**One putter** (v1.560.0). Mini golf had two flat clubs, a putter for the short
ones and a mallet (power 20) for the length of a lane, and the owner asked what
the second was for on The Springboard, The Crater and The Drop: "I don't know if
we need mallet and putter? Perhaps if we make the range a bit more exponential in
strength?" So there is one, `CONFIG.MINI_PUTTER`, with the mallet's reach, and its
pull is the curve the real greens' putter has (`swing.puttPower`,
`game.curvedPull`): a quarter of a pull is 3.4 units a second, a half 5.8, three
quarters 10.2 and a full one 20. Where a note below or in `courses.js` says "the
mallet at 84%", read the putter at 84% of its power; a soft putt is now a small
share of the same club. The mallet is still in `EXTRA_CLUBS` for the range and
the editor.

The club in hand on a mini tee is the putter, except on a hole flagged
`needsLoft`, which starts with the Gap Wedge (or, where the hole's own bag has
none, the club in it that flies the shortest: the Checker on The Cold Room;
`loftClub` in `game.js`), and on one that names its own `teeClub`.

The bag is modelled once, for every club the game knows about, and `setBag`
decides which of them are in the mouth of it, in the open row and pickable —
rebuilding a putter's geometry on the tee of the fourth hole is not something
to do a hole at a time. A restricted bag is also the first thing to know about
a hole and the one thing its plan cannot show, so the hole card names the
clubs whenever there are not five of them.

The iron is the newest and the odd one out, because it is the only club picked
for its **carry** rather than its length. Everything else in the bag either
runs (the driver is eight units of flight and twenty of roll) or stops (the
wedge goes up rather than out); nothing could fly more than about seven and a
half units of water, which put a hard ceiling on what a hazard could be. The
iron flies nine and a half and still runs when it lands, and an island green
became possible the day it was added. Out of rough it goes *further* than the
driver, for the same reason — it spends the distance in the air, where the long
grass cannot reach it.

Carry and total are measured on flat grass at a full swing, in world units.
They are the numbers the courses are built against, and the last column is why
the bag has four entries and not one: each club is longest at exactly one job.

The driver takes the lion's share of every power increase, deliberately: the
lofted clubs are what fly over the *design* of a hole, so their carries are held
down while the driver's reach goes up. On the first three courses that made the
bridges and the ramps into choices rather than requirements — at seven and a
half units of carry a pitch flies most of the water at Seaside's old Low Tide.
(Seaside itself now hands out a putter and a mallet and nothing that flies —
see [The courses](#the-courses).) Tidewater Reach
and Highland Steps (now half of Quarry Ridge) were built the other way round, from the carries outward:
they take the ground away and let the numbers in this table decide what is
reachable, which is why so many of their holes have no route along the floor at
all.

Either way the carry figures are a design constraint rather than a curiosity:
**a hole asking for more air than the bag has is not a hard hole, it is a
broken one**, and the only way in the game to tell those apart is to play it.
So `tests.html` measures the carry rather than trusting this table, and the bot
plays every hole out of this bag rather than with any loft the physics would
accept — "the courses are solvable" means solvable with the clubs a player
actually has. The two numbers to turn if any of it ever goes too far are the
wedge's carry and its apex, not the driver's.

Picking a club keeps the power already loaded, as a fraction of the
swing. Swapping mid-aim is meant to be a comparison, not a reset.

### The overdraw

The meter does not stop at a full swing. The last `OVERDRAW` of it — 30%, so
the track runs to 130% of whatever club is in hand — is real extra power, and
the only way to get more out of a club than it has. A driver wound to the end
of the track leaves at 36.4 rather than 28.

What it costs is the promise. The trade is deliberately lopsided in both
directions:

| | inside a full swing | past one |
| --- | --- | --- |
| base power | the meter, exactly | the meter, exactly — it keeps counting |
| bonus power | none | up to `OVER_GAIN` more, for striking it well |
| spray | **none at all** | up to ±7° of line and ±16% of weight |
| who decides it | — | you do, at [the swing gate](#the-swing-gate) |
| how it grows | — | exponentially, not with the meter |

The first half is what makes the second half interesting. **Nothing at or under
100% sprays by anything**, so a full swing is a shot you can aim at a gap and
land in it, every time, and the cone drawn in front of the ball is the whole
truth. Past 100% the two spray figures climb on `(e^kt - 1) / (e^k - 1)` with
`k = SPRAY_CURVE`: half the overdraw buys about a sixth of the trouble, and the
last quarter of it buys more than the first three put together. So a sliver past
a full swing is close to free, 115% is a shot with a bit of a wobble in it, and
130% is a thrash nobody can aim — which is exactly the shape a decision should
have. There is no cliff to memorise, only a curve to feel.

Three details worth keeping:

- **The line and the weight are two draws.** `sprayShot` calls its random source
  twice, so a bad one can be pulled *and* caught thin — one mistake, not the
  same mistake twice.
- **It is measured per club, not in raw power.** `overdraw(power, ceiling)` is 0
  at the club's ceiling and 1 at the end of its overdraw, so thrashing a putter
  and thrashing a driver are the same mistake told in the same numbers.
- **The dice are not rolled at all any more.** `sprayShot` is still there and
  still tested — it is the model of how wild a thrash *can* be — but a shot past
  a full swing now goes through the swing gate below, and the gate spends
  exactly that envelope on your timing instead of on a random source. The cone
  in front of the ball is still drawn from `spray()`, so the picture and the
  punishment are still the same number.
- **The prize is at the top, where the risk is.** `deliver(power, ceiling)` adds
  `OVER_GAIN` on top of the meter's own reading, squared in the overdraw — so
  half way up is worth a quarter of the bonus and the very top is worth all of
  it. Without that, the last third of the bar was all cost: you took the whole
  of the spray for a tenth more reach. Both the shot and the preview go through
  `deliver`, or the cone would be drawing a shorter ball than the one played.

### The swing gate

Past a full swing, **Swing no longer plays the shot — it starts one.** A marker
runs along the meter you just loaded and a second press is where the club meets
the ball. That press is where the dice used to be.

The old overdraw was honest about the trade and right about its shape, and the
player still had no part in it: you wound it up, you pressed, and the game
decided. A shot you cannot influence is not a risk you took, it is weather.

Three things hold the design together, and all three are about reusing what was
already on the screen:

- **The target is the full-swing mark.** The white line at 100% was already
  painted on the bar and already meant "a full swing", so the rule needs no
  explaining: wind past it for the distance, but strike it *at* a full swing to
  keep the line.
- **The envelope is the old one.** A total miss costs exactly `spray(over)` —
  the same ±7° and ±16% the dice could already hand you — so nothing about how
  wild a thrash can get has changed, only who decides it. The tuning stays in
  CONFIG, in one place, where it was.
- **A miss bends as well as pushes.** Early pulls and draws, late pushes and
  fades (`world.spin`, integrated only while the ball is airborne, and mostly
  gone at the first bounce). A mishit that keeps curving is one you can read
  from the tee, and it is the difference between "the game moved my ball" and
  "I came over the top of it".

The difficulty is two numbers, a zone that narrows and a marker that speeds up,
but **the number to tune against is neither of them**: it is the time the marker
spends inside the zone, `2·win / speed`, because that is the one the player
experiences. The gate originally ran both on `SPRAY_CURVE`, the same exponential
as the spray, which is tidy — the gate tightens exactly where the shot gets
wild — and was wrong in one specific way. The spray is allowed to be nothing for
most of the meter and everything at the end, because nobody is being asked to
*do* anything about it. The gate is. On that curve the demand fell off a cliff
in the last quarter of the wind-up and bottomed out at **60 ms**, which is not a
hard shot: it is shorter than the time it takes to see the marker arrive and
move a thumb, so a full thrash was a coin toss with extra steps.

So the gate keeps the ramp and takes the cliff out. It has its own `SWING.CURVE`
(1.8 against the spray's 3.2), and the ends are set so the tightest demand on
the bar is still reactable:

| overdraw | zone | marker | window | run-up |
| --- | --- | --- | --- | --- |
| a sliver | 0.30 bar | 0.60 bar/s | ~500 ms | ~1280 ms |
| half | 0.26 bar | 0.72 bar/s | ~365 ms | ~1075 ms |
| all of it | 0.16 bar | 1.00 bar/s | ~160 ms | ~770 ms |

The run-up column is the other half of "reactable" and the half that is easy to
forget: a marker you can only see for a moment before it arrives cannot be
anticipated however wide the zone is. `tests.html` asserts a floor under both,
and that pair of assertions exists because the 60 ms version shipped.

**One gate, and it is the same on every hole.** There used to be four —
*tempo*, a *return* that only counted coming back down, a *double* with a press
at the top, and a *fade* where the marker went dark — rotating hole by hole so a
round met all of them. Each was fair on its own; together they were the same
button doing a different thing on every hole with nothing on screen to say
which, and the verdict from playing it was "random, hard and not fun". A timing
test is only fair when you know what is being tested, so the rotation went
(v1.103.0) and *tempo* is the gate: one pass up the bar, strike in the green.

The first `SWING.ARM` of overdraw does not arm the gate at all: a hoop to jump
through over a shot that can barely go wrong is a hoop for its own sake.

`js/swing.js` knows nothing about the DOM or three.js: it is arithmetic over a
plain object, which is what lets `tests.html` cover the gate, every swing style,
both edges of every miss and the bound on the envelope without a browser.

### Inspecting a club

The owner asked for a weapon-inspect show like the ones in Battlefield and
Call of Duty (v1.376.0), then for "different animations for different clubs,
and more slow close ups … not only spin and flips" (v1.391.0). With the bag
open, **Inspect** beside the club's name (or the **I** key) shows the club in
hand, always. A phone has no pointer to move off a club, so a hover left over
from an earlier touch used to pick a stale one, and opening the bag now forgets
the last hover. **Holding a finger on any club** in the row (450 ms) shows that
club instead. The others sink out of the way, a name card slides in at the top
left, and a tap, Esc or Enter cuts to the way back.

Each kind of club has its own routine of eight or nine seconds (`bag.js` →
`ROUTINES`, picked by `FAMILY`, or by loft for a club the table doesn't name).
Each is mostly slow close-ups, the head brought up to the lens and turned
under the light, with one flourish of its own:

| Routine | Clubs | What it does |
| --- | --- | --- |
| woods | driver, 3 wood | the face square on, the crown from above, the sole, one whip on the shaft, a hero pose |
| irons | irons, checker | sighted down its length like a barrel, the grooves raked by a rocking light, the loft in profile, one end-over-end toss, the back of the blade |
| wedges | pitch, gap, sand, lob | the face laid open a little at a time until the bounce shows, one baton turn, a slow ride up the shaft to the head |
| putters | putter, mallet | hung head down from the grip as a plumb bob and swung like a stroke (with ticks), the top line from above, a slow turntable |

A routine is a set of keyed tracks in the club rig's own frame (`spin` on the
shaft, `flip`, `tilt`, `yaw`, `pivot`, `x`, `y`, `z`, `scale`) and a list of
beats (a glint, sparks, a jolt, a sound). The tracks turn the club about a point
that slides along the shaft (`pivot`, a share of the length from the top of the
head), so a close-up turns the head in place and a toss turns it about its
middle. Positions are in frame half-heights (`B.insH`, set in `place`) and
nearness is a share of the way to the lens, so the show is the same size on a
phone and a laptop, with two clubs in the bag or nine. A routine is blended in
from the club's row pose and back out to it, so it can start and end anywhere,
and a skip never jumps. A wrapped grid cuts shafts to stubs, so the club being
shown is given its whole shaft back. The show adds no light, only more strength
on the spot (the light count must never change). The sparks and the glint are
sprites made with the row, so nothing is compiled the first time. game.js plays
`audio.inspect(beat)` on each beat. To photograph any moment, a headless driver
sets `G3.bag.inspectState.t`.

**The Pro Shop plays the same routines** (the owner: "would be nice to have
inspect option here where we can run the fun inspect animation as well (where
you can spin it around etc)"). **Inspect** on the shop's picture gives it the
whole panel (`game.js → openShopInspect`). A club opens with its routine in the
finish on show (`bag.js → showClub().startShow`; `showPose` is the pose both
stages share). A drag takes hold of it: it turns any way, keeps a flick's spin,
and zooms on a pinch or a wheel (`render.js → createBallPreview`, `inspect`,
`play`, `turn`, `zoom`). Balls, bags and outfits have the same without a
routine. A club turned by hand is cropped to its head and a little shaft, since
a whole shaft tipped at the lens hides the rest.

### The club at the ball

The club in hand stands behind the ball while a shot is aimed: soled, face
square to the aim, shaft leaning off at its own lie. It is the bag's own model
(`bag.js` `buildClub`, a second copy built the first time a club is taken) at
the *ball's* scale, in the course's scene and light rather than on the bag's
layer, and the simulation has never heard of it.

The touch swing swings it. `game.js` hands every sample of the gesture to
`G3.bag.address.swing(load, up)`; `swing.js` `clubPose` turns that into a turn
from 0 (address) to -1 (the top), and the club is back at 0 as the thumb
crosses the line it started on, which is the instant `strike` plays the shot.
After it `clubThrough` carries the club to a finish and it is put away until
the next shot is aimed. Any other way of striking — the dev styles, the bot —
gets the finish alone.

It is not a golfer's swing and cannot be: the camera stands about where the
player's shins are, so a real backswing is out of frame a tenth of the way back
and through the lens after that. The club turns about a point half way up its
own shaft instead (`HANDS`), which lifts the head as it goes back, and how far
a whole turn goes is read off the camera each frame (`backMax`) so the head
never comes more than 0.3 of the way to it.

The models are a left-hander's from behind the ball (hosel toward +z), so the
rig is mirrored in z: the shaft leans left, toward the bag, and clear of the
club chip.

### The golfer on the real courses

On Home Turf somebody holds the club (`js/golfer.js`; the owner: "can you add a
human so the golf club isn't that lonely", then "only enable the human for real
golf course type"). `bag.js` asks `hasGolfer(hole)` (`AD.manned`, switch
`CONFIG.GOLFER`); every other course keeps the club alone and the swing above.
The player has the same switch, **Golfer** in ☰ → Settings & help (`toggleGolfer`,
game.js, kept as `GOLFER_KEY`): off, a real course is the club alone too, with
the old starting zoom, the wide victory lap and no moods.

**Who they are.** The first one (v1.435.3) was a small cartoon and went: "Dont
like the player. Either you do abstract or realistic." Of two mock-ups, a real
person and a grey faceted figure: "Abstract i like more, but a bit too much.
Would like more like a Mii. Some color. Googley eyes." Of the Mii (v1.438.0):
"something in between? Real life body Dimensions but s bit goof head?" So: a
grown man's proportions, joint for joint, under simple smooth shapes; bright
clothes; and a head half as big again as a real one ("can be a bit bigger"), with the bag's own googly eyes and
loose pupils that fall, swing and rattle (`pupils`). **Two eyes and a smile is
the whole face** at rest: "the face is too detailed. Don't like the nose" (it had
one, and brows and cheeks). For a mood there are brows again and the mouth moves
("can we sometimes animate the mouth and do some eye brows", "when duffing make
him angry with the eyebrow"): `FACES` (golfer.js) is twelve of them, an act
names its own with the time each comes (`faces`), and `feel` blends to it. The
brows are two bars on bones of no size at rest; the mouth is one loop of lip
that the vertex shader bends (`gLips`, four numbers). **The eyes are cut to the
brows** ("the eyebrows should refine the googly eyes' shape as well"): white,
rim and pupil are pressed into what the brow leaves of the circle, at its slant
(`gEyed`), so a frown is a frown from across the green, and a brow moved in
`FACES` takes its eye with it. A smile pushes the bottom up (`cheek`), and a
fright makes the eye bigger and its pupil small (`big`, `iris`). Waiting, they look over at
the camera every few seconds (`GLANCE`, bag.js).

- **There are two of them** (`BODIES`, golfer.js). "Also need a female golfer.
  You should pick that once in the beginning", "you can always change the model in
  the menu", then "you don't have to name the different types actually. Just a
  picker". Same joints, same height, so every swing, mood and outfit is the
  one thing for both; a body is only the widths the clothes are cut to, and the
  second has long hair, tied back into a ponytail on a spring of its own. **A new
  shape in golfer.js has to fit both** (`k.body`). `askGolfer` (game.js) asks on
  the first real hole, before the flyover, and never under `?fly=`; after that
  it is **Pick golfer** beside the Golfer switch. Which is on the left is dealt
  once a device and kept with the answer (`GOLFER_TYPE_KEY`), and **nothing names
  them**: two pictures, no labels.
- **Straight arms at address.** "you dont have crooked arms right while you take
  stance." `stand` leans the back until the arms hang down to the grip, sets the
  hips an arm's length behind it, and tips the shoulders until the trail arm,
  which holds the club lower, is as straight as the lead one. **This needs the
  real proportions**: the Mii's short body could not hang its arms to a club of
  real length and had to bend them, so do not shorten one without the other.
- **Life size, and so are their clubs.** The first was cut to fit a phone,
  under half of a person beside a life-size flagstick: "the scale is so weird
  when you zoom. And the golf club is now scaled super weird?" `golfer.js` is in
  metres, and `LIFE` (bag.js) is a course metre in the address frame, which is
  scaled to the ball as it is drawn. **If they do not fit the picture, move the
  camera, not their size**: a Home Turf hole starts at `ZOOM_START_GOLFER`
  (game.js), because from the old 9 they are off the side of an upright phone.
- **The pull sets the plane** (the owner: "modify the avatar to do a lower or
  higher swing as well"). A pull slanted in towards the golfer is a flat
  swing, hands low and round behind them; slanted away is a steep one, hands
  high and the club upright (`swing.js` `swipePlane`, `SWIPE.PLANE`;
  golfer.js `PLANE`, in `swing`). A lefty's is the mirror. It is the picture
  only: the ball never hears of it, and a putt has no plane.
- **One function poses the lot** (`pose`), from the same turn of -1 to +1
  swing.js answers in. The arms swing about the shoulders, the wrists hinge
  late, the limbs are two-bone reaches, and the *club goes where the hands
  are*. At a turn of nought it is the club at address exactly. The chest turns
  ahead of the arms (`turn`), which is what keeps both long through the ball.
- **Down is not up played backwards** ("can we refine the animations
  further"). `pose` reads how fast the turn is going (`P.rate`): on the way
  down the hips go first and the wrists stay cocked (`drive`), and a held
  finish gives a little and rocks on the front foot (`P.held`). Back, the
  weight goes over and the front knee and heel follow. All of it is nothing at
  the ball. Waiting, they shift their weight, and between two looks at you they
  look up the line (`GLANCE.PEEK`).
- **Feet step** (`tread`). An act says where the feet belong; a foot stays where
  it was put down until that is 10 cm off, then picks itself up and goes there,
  one at a time. An act that leaves the ground is let be, and one that is meant
  to spin says so (`glide`).
- **The feet find the ground** (`footing`), measured from the ground under the
  ball because a range mat lifts the picture of it. Where there is none they
  stand on a board. On a bank above the ball the knees bend (`UPHILL`), and past
  that the whole figure is lifted, or they stood in the hill to the waist.
- **They have moods** (`ACTS`, golfer.js; `react`, `cheer`, bag.js). The owner:
  "Does something funny sometimes. Throws the club when you duff or do a bad
  swing", and "celebrate if he does a good shot as well. Like a long putt or
  birde or better". `golferFeels` (game.js) judges a shot that stayed out: a
  duff, a shank, a strike graded bad or a ball lost gets one of nine answers,
  and an approach from over 60 m left inside 4 m gets a fist pump, a bow or the
  club fired at the flag like a rifle. **They answer
  at the next ball, not the old one**, which the camera leaves inside a second.
  Left waiting 13 seconds they find something to do (ten of them: "do more
  fun animations", 2026-12-25, brought fifteen new acts in all).
- **They lie down to read a putt** (`ACTS.read`, golfer.js; `ACT.READ`, bag.js).
  The owner: "a friend who lies down to watch the incline of the green like a
  push up stance ... perhaps idle animation?" After 5 s with no press on a putt
  from 2 to 25 m: a step or two, hands to the turf, feet out behind, flat on
  the hands and one toe with the other leg out to the side, the head on one side
  and then the other, and up again. Once a putt at most and not every putt:
  `readChance` goes by the length and the fall of the green. They lie **beside**
  the line (`READ`), so the ball, the line and the cup are clear at any camera
  height, and as far along it as the camera is close: behind the ball from the
  long seats, level with it from the near ones (`READ.ROOM`), or a phone shows
  only a shoulder. A press or key ends it in a fifth of a second (`address.still`, from
  `hintPoke`), a swing sooner. The flag help waits until they are up, and they
  wait for the tutorial and the flag help (`AD.may`).
- **The seat and the legs are one skin** (`hipped`, golfer.js). They are three
  turned shapes, and lying down with a leg out, seen from close behind, they
  looked it ("avatar ass is kinds broken here"). Near the hips every point is
  moved on to one smooth surface round all three, and its bones go by where it
  is, not whose it is, so overlapping parts stay together. A new trouser cut
  gets this from its `LEG` profile. Flat on the ground the shirt's hem is drawn
  in to the hips (`tuck`, the `hem` bone) and does not swing: it is an open
  bell, and from behind you saw up it. Any act that shows them from behind and
  below should set `F.tuck`.
- **They come to the ball** (`arriving`, bag.js; `ACT.HERE`): "some
  cool subtle warp mechanics for the dude instead of him just popping up? Quick
  animation with some variance". Up out of the turf club first, out of the sky,
  sideways through a thin ring of light, wrung out of thin air, blown together out of dust or
  down a beam of light: one of the six at each place the ball comes to lie, never
  the same twice running, never for a look at the map and back, and never for a
  player whose machine asks for reduced motion. A swing cuts one short like any
  other act. What an arrival looks like is its `warp`: a few numbers for the
  golfer's own shader (`WARP_VS`, `WARP_FS`), which leaves out what has not come
  yet, and for `effects`, a second mesh on the same bones and in the same
  material, hidden the rest of the time. **So one more needs no new program, no
  texture and no light**, and `shader-tests.html` counts the programs. **Keep
  them quiet**: the ring was wide, burned and had a sunset in it, and was "a bit
  weird ... something a bit more subtle". Small round motes in the golfer's own
  colours, pale light, and nothing that flares.
- **A short putt is walked after** (`ACTS.walk`, `moonwalk`, `ACT.WALK`): "don't
  need to teleport on green if you just do a small put. Then you can moonwalk or
  just walk normally". Up to 4 m they set off from where they stood for the last
  shot (`AD.stood`); further than that is behind the camera, and they arrive like
  anywhere else. Up to 3 m it is backwards three times in ten.
- **Which one is drawn at random** (`ACT` in bag.js, a weight for each, never
  the same twice running). "He can also do weird stuff ... like falling over. Or
  exploding", then "just do random stuff, have 5 or more animations", the rarest
  with a lower chance. Throwing the club is the commonest; going off with a bang
  the rarest, about one in twenty. That one is `bang` (golfer.js): the bones are
  thrown about in groups after the pose is made, and the smoke and the flash are
  shapes in `effects`, on two bones of no size the rest of the time.
- **They celebrate where they stand**, the owner's words for it, which is where
  the shot was played from and not beside the cup. The camera sees the ball
  drop, cuts to them from behind the ball with the flag beyond (`lapNear`,
  `LAP.NEAR`), and the score goes under their feet (`.banner.cheer`). "Make him
  smaller" there is that camera further off, never a smaller golfer.
- **What they do goes by the score** ("make them dependent on the score on the
  hole"). `cheerFor` (game.js) says what kind of hole it was and `ACT.CHEER`
  (bag.js) what may be drawn for it: a dance, air guitar on the club or disco for
  a birdie, or a gallop on the club, squat kicks or the floss; a backflip,
  cartwheels, a slide on the knees or the club for a helicopter for an eagle; a
  pump, a bow or the rifle for a long putt; a touch of the cap or a wiped brow
  for par; a shrug or a bent club for one over; and after
  that the ground gets the blame. A ball picked up gets nothing. An ace is
  champagne six times in ten, and holds the score up longer (`HOLE_END.ACE`).
- **The champagne** is a bottle and a cork on two bones in `effects`, and 420
  drops that are the shader's: each is thrown from where the bottle's neck was
  pointing when it left (`F.bottle.jet`), falls, and is a disc drawn out along
  the way it is going. Nothing is stepped or uploaded per drop.
- **An act never costs a swing.** The moment the thumb pulls, it is over in a
  tenth of a second and the club is in their hands, wherever it was thrown. An
  act is a function from its own clock to a whole figure, blended with the
  swing's (`mixed`) and brought within their own arms and legs (`fitted`), so a
  new one is an entry in `ACTS` and a name in a list in bag.js. Two traps: a
  cheer is on screen for about 2.7 s (3.7 after an eagle), so its joke has to
  land by then; and a club turned by `lerp` to nearly the opposite way goes
  through the legs, so end it with the head on the lead side, where it hangs.
- After the strike they hold the finish and watch the ball until the camera
  reaches them, then are away until the next shot is aimed.

- **Lit by the hole and nothing else** ("what's up with the spot light on the
  guy? No natural lighting?"). The bag has four lamps, and on a real course,
  where it is a fifth of the size and that much nearer the lens, they used to
  carry past it to the golfer and a pool of grass round the ball. Their reach
  now goes by the bag's size (`reaching`, bag.js). The shade of trees and houses
  falls on the golfer and the club (`receiveShadow`), and what the two of them
  cast is render-figure.js's.
- **Shaded without a texture or a light of its own** (`painted`). Every vertex
  carries its colour and what it is made of (`STUFF`: gloss, skin, cloth, and
  how much of the sky the body hides from it, worked out once by `shaded`), and
  one Phong shader reads them. The folds are in the shape itself (`folded`).
  **It shines only where it is hard** ("it's a bit too glossy?", then "the
  glossiness can be selective. Like the eyes for example. But not the fabric or
  skin"): `sheen` gives anything that is any part skin or cloth no gloss at all,
  whatever `STUFF` or an outfit says, and cloth has a weave instead (`gWoven`).
  Eyes, steel, gold and polished shoes keep theirs.
- **The hair is one shell and a few locks** (`scalp`, `locks`; "perhaps improve
  the hair a bit"). The shell runs from the crown to a hairline with a ragged
  edge, thin wherever a hat goes, since **a hat is on a head with hair**: a lock
  that stands off the skull above the brow comes through all ten of them. The
  strands and the ring of light on it are the shader's (`gHair`), not shapes.
  A body brings its own (`BODIES.*.hair`).
- **The cap is six panels, sewn** (`onCap`; "the standard cap could be improved
  as well"). The shape is one function of the way round and the way up; the
  seams and the rows of stitching on the peak are the shader's (`gSewn`). An
  outfit with no hat of its own wears it in its own colours.
- **The cloth is faked.** "Cloth physics?", then "You can fake it. Make it
  efficient." Five weights on springs, one each for the shirt, the sleeves and
  the trouser legs, are pulled about by the swing, gravity and the wind
  (`drape`), and the vertex shader leans the loose part of each garment
  (`SLACK`) after its own. No cloth is solved and nothing is uploaded but five
  vectors. `HANG.most` is as far as one goes before the body would show
  through, so a looser shirt has to be cut wider first.
  The shirt's hem ends above the thighs on purpose: any lower and a bent knee
  brings them through the front of it, which looks like a leotard.

The whole person is one skinned, vertex-coloured mesh: one draw, and a second
for as long as an arrival, a bang or a bottle lasts.
`shader-tests.html` holds them to life size, both hands on the grip, straight
arms at address with every club, limbs that never stretch, clothes that stay
put, feet that step and do not slide, and a thrown club back in hand when a
swing starts.

### Swing styles (the touch swing, and three in dev mode)

**The touch swing is the game's swing** (the owner's call). The other three
are kept, behind dev mode: `?dev=1` turns it on and `?dev=0` off, and the
choice is remembered (`DEV_KEY`). Outside dev mode 🏌 Swing in ☰ opens the
touch swing's settings and nothing else, and the swing school on the range
(which teaches the meter) stays down. **A round struck with any other style
is not recorded** (`state.devSwing`, `finishRound`) — a record is a claim
about the swing everyone plays — and the card says so.

In dev mode the four are picked from the same panel (`STYLE_KEY`), on every
course or on the long game and the range only — the panel's **Courses**
setting, which is for every style. Each style's arithmetic is in
`swing.js` and each ends as a gate-shaped object handed to `strike`, so the
push, the pull, the bend and the [shapes](#shot-shaping) are the same whichever
way the ball was hit. game.js "swing styles" is the thumb and the pictures.

| style | power | accuracy | `swing.js` | tuning |
| --- | --- | --- | --- | --- |
| **Meter** | drag the bar | past the white line, [the gate](#the-swing-gate) | `start`/`tick`/`press` | `SWING` |
| **Touch swing** | pull down from the ball | how straight the swipe up is | `swipe…` | `SWIPE` |
| **Arcade** | stop a needle climbing round a dial | stop it again as it comes home | `arc…` | `ARC` |
| **Needle** | pull down, as the touch swing | tap while a sweeping needle is central | `needle…` | `NEEDLE` |

- **Touch swing.** A light grey lane up the middle of the stage, from about
  where the ball sits down to the controls — narrower and a little shorter on
  a phone (`laneSmall`, v1.180.0; widened again to 60% / 300px in v1.208.0,
  when the owner found it too small to hit; 56% / 280px and the full height since v1.361.2, a longer pull to keep straight; 44% / 360px on a tablet, `laneBig`), so more of the course is left for aiming;
  a mouse drag is the same gesture, so it plays on a desktop too. Press and pull straight down — the meter fills
  with the pull (`swipeLoad`), the full swing ticked at the same white line —
  then swipe up through the line at the top; crossing that line is the strike,
  and letting go before it is no shot. Three things are read off the
  gesture's samples (`swipeRead`, coalesced pointer events, timestamped), each
  with a setting in the panel (`TUNE_KEY`; defaults `SWIPE.DEFAULT`):
  - **Line** (`feel`: easy / normal / hard): the *angle* of the through-swing
    from the bottom of the pull to the crossing (`swipeAngle`), so neither the
    phone's size nor the pull's length changes it. Inside the feel's `TOL` it
    is clean, past it the −1..1 over its `SPAN` (`swipeOff`), and a miss is
    costed at no less than its `FLOOR` of overdraw. Easy forgives 10°, normal 6°
    (3½° until v1.204.0, when the owner found it too hard, then 5° until
    v1.208.0), hard under 2°.

    The angle alone let a loop through: pull down one side, come up the
    other, and the two ends of the swipe up still line up. So the line is
    also charged for the **width** of the whole gesture (`swipeWide`,
    `SWIPE.WIDE`): how far the pull and the swipe up spread across the line,
    as a share of its length. A thumb's own arc, retraced, is about 0.17 and
    `FREE` lets 0.28 go; past it up to `MAX` (half a full miss, kept mild on
    the owner's word) over `SPAN`, the way the last quarter of the swipe up
    was heading — a thumb finishing across the line to the left pulls it
    left. A shape drawn on purpose has its own bow taken off the width
    first, so a draw is not charged twice. The card says "Too wide a loop".

    Neither sees a loop or a kink drawn *on the way*: the line reads two
    points and the width one number, so a swipe that looped, doubled back and
    came up straight was a green line, 99% and "Fade" (the owner: "How is that
    not a bad shot?"). `swipeKink` (`SWIPE.KINK`) takes the thumb's shake out
    of the path and adds up what turning is left past a swing's one turn. An
    oval, a bow and a gentle S stay inside `FREE`. Past it the shot loses
    distance, any miss grows, and at the top of the scale it is a duff or a
    shank like any scribble, which is also what sets off the golfer's bad-shot
    reaction. The card opens with a *Swing* row saying so.
  - **Timing** (off / tempo / even / snap, `swipeTimes`, `swipeTempoFlight`,
    `swipeTempo`). **Tempo is the default** (v1.333.0, reworked v1.336.0 on
    the owner's word: "speed should not affect right and left … it's a
    multiplier … too slow you lose a bit of distance … too high speed and you
    amplify slice/draw … you need a bit quicker up swing for 100% power … it's
    a span"). The swipe up should be quicker than the pull down by a ratio that
    climbs with the shot (`tempoIdeal`: 1.3× for a chip, 2.2× at a full swing,
    2.8× at the end of the overdraw), and there is a span round it that is
    simply fine. A pull is timed at no more than `BACK_MAX`
    (0.55 s, v1.393.5): a slow takeaway is fine, so it never turns a normal
    swipe up into "over 5× quicker" — a full swing's swipe up is clean at
    about 0.18–0.37 s however slowly you pulled. The Tempo row prints both
    times ("Down 0.62 s, up 0.21 s"). **Speed never moves the ball sideways by itself**
    (`TIMING.LINE` is 0, under every timing). Slower than the span loses up to
    `SLOW_LOSS` of the distance; quicker multiplies whatever the swipe's shape
    already did by up to 1 + `AMP` — a lean pushes further, a loop curves
    harder, and a dead straight swipe stays dead straight. Past a full swing
    the span also pays: up to `GAIN` more distance at its quick edge, for a
    clean line, and a dead straight line moves that edge out (`STRAIGHT`).
    **Left and right are the swipe's shape**: its angle sets where the ball
    starts (`line`), and the path up against the path down curves it
    (`swipeWide` `side`, `wideCurve`) — up the right of where you pulled down
    curves it left, up the left curves it right, the same way a bow draws or
    fades it, so the two never argue. On a putt, which cannot curve, the loop
    still costs the line (`wideOff`). The curve is `curveSpin`, built like a
    shape's so a full slice turns the ball `SWIPE.CURVE.TURN` (22°) across any
    flight: about eight units right on a forty-unit drive. The card has a
    *Path* row for the curve, the tempo's ratio against the span ("Aim
    1.3–3.3×", and "any miss ×1.6" when too quick), a *Flight* row naming the
    result ("Pull slice: started left, curved right."), and the big word is
    the flight's own — or "Short" when a slow swing's lost distance is the
    bigger fault. A putt stays on *even*. A stored `rhythm` (the old default,
    saved with every other row) is moved to tempo once (`tempoSeen`).
    *Even* (`rhythm`)
    wants the swipe up at the pace of the pull down; *snap* wants it to take
    about `TIMING.snap.TARGET` (0.22 s) however far you pulled, so length and
    speed together make the shot. Read in doublings, and pauses (holding at
    the bottom) are not counted. Rushed amplifies the swipe's own miss, as
    tempo's does; lazy gives away up to `TIMING.POWER_LOSS` of distance.
  - **Swipe shapes** (off / curve to bend, `swipeBow`, `swipeShape`): bow the
    swipe out to the right and back and the ball does the same — starts right,
    draws back; bow left for a fade. Under `BOW.MIN` of the swipe's length is a
    straight swing, about `BOW.IDEAL` is clean, and more over-cooks it into a
    hook or slice. A shape picked on the ball wins over a drawn one, and a club
    that cannot bend does not.

  **The scale stands still** (v1.204.0, game.js `swipeBase`). The meter is
  measured from the top of the lane, not from where the thumb went in, so
  the ticks and the flag do not move with the press: press anywhere, pull
  down to the flag. A press half way down used to put the full swing below
  the lane. Since v1.208.0 it stands still sideways too: the guide, ticks and
  flag run down the middle of the lane, not the column the thumb went in on.
  The strike line (and the band across it) stayed where the thumb went in
  until v1.375.1, so a press low in the lane struck off a short flick back up
  to the press — a full shot from a twitch, the owner: "doesn't this become
  weird if you start all the way back here?". Now it is the top of the scale
  too (`onSwipeDown`): a low press loads the meter where it lands, and the
  swing still goes all the way up through the top. `swipeTimes` times the
  shortened pull as if it had come from the top (`press`).
  **Where the swing starts is where the club meets the ball** (the owner: "If
  you start your swing line 25% below the target start area, then you would
  topp your ball and do a lower arch … If you start at 50% you'd miss the ball
  completely. And if you start the swing 25% [above] you duff and throw mud in
  the air"). `swipeContact` reads the press against the strike line as a share
  of a full swing's pull (`SWIPE.CONTACT`): within `CLEAN` it is an ordinary
  strike, out to `MISS` a topped shot (below) or a duff (above, `groundfx.mud`),
  and past that a miss, which costs the stroke and leaves the ball
  (game.js `whiff`). It is meant to be hard to do by accident: the pad marks
  the clean patch and "low shot" while it waits, says what a press will do
  before anything is pulled (`drawContact`), and a thumb lifted without a pull
  is no shot. None of it applies to a putt, to the first tutorial, or to a
  press made while the stroke card covers the scale; Easy strike keeps the
  topped shot and drops the other two. **A press over the pad may be an aim**
  ("be a bit smart if you start above, and see if you want to move the aim left
  and right"): it is the canvas's until it has travelled `TELL` px, and only a
  drag clearly down turns into a swing (`overPad`, `onMove`).
  A topped shot (`SHAPE.TOPPED_*`) is a low arc that runs: a pitch goes
  further than a straight one, a long club less far. On a real course the
  launch comes off a table, so it is the club's own launch brought down
  (`TOPPED_REAL`, physics.js `launch`).
  **The target stands still too.** The band across the strike line used to
  follow the bottom of the pull, so a pull taken back at a slant dragged it
  along ("don't know if I want the target to move when you do this?"). Now it
  is drawn on the guide and the *swipe* is moved to it: the trail starts on
  the guide wherever the thumb went in. `swipeAim` reads where the swipe up
  meets the strike line against the line the pull started down, over the
  pull's depth: for a pull straight down that is the old angle exactly, and a
  slanted pull brought back up the same way is straight.

  **The lane's scale** (v1.190.0, game.js `drawScale`; the owner, after
  playing another finger-golf game: "the slight colours for the swing meter
  is a good idea, and it's better at displaying distance for the long game").
  Down the pull, a line at round distances (`scaleLines`: 10, 25, 50 m on
  a pitch, with one too near the full swing left out; 5, 10, 20, 30, 40 on a lob wedge) and one at the full swing, on
  flat ground in still air, capped by the lie; a dot rather than a number
  inside NEAR, except on a real course; then the overdraw in rust to its end.
  The pin is **the whole stretch between the two lines it falls between** (the
  owner, 2026-12-26: "if the scale is 25 50 75 100 and range to flag is 82 then
  mark between 75-100"), with a pole from line to line and no depth marked
  inside it: the player reads the tag's distance against the lines. It was a
  soft patch round the true depth, moved off it by up to a tenth of the pull
  at random, which on a putt or a chip was long as often as short.
  **The scale is read at the pin** (`pinTable`): a lofted shot that comes down
  on the green is measured on green, with the check its lie leaves it. On
  fairway, as the club's card is, every pitch and chip pulled to the mark
  finished 3 to 5 m past ("you often overshoots your short game"); now the
  median is within a metre from 40 m in, 2 m at 60 and up to 4 short at 80. So the full-swing
  line of a wedge reads a metre or three over its card there. (A chip beside the thumb used to say what was loaded; the owner
  had it taken out in v1.375.1: "don't show the distance during the
  pullback".) Across the start, the line's
  band: moss for the clean lean, brass out to half the feel's SPAN, rust to a
  full miss — the angles the strike reads (`laneTol` = `swipeTol` with the
  feel, the putt and the deck), drawn at the pull's depth, so it widens as the thumb goes down and tightens past a full
  swing as the strike does. The swipe up is drawn in the colour of the band
  it is heading for. All of it is faint until the lane is held, like the
  lane. The scale ignores wind and slope, as the readout does; the shot
  preview on the course is still the truth.

  **Golfer and Swing pad** (v1.191.0, two rows in the Swing panel, kept in
  `TUNE_KEY` with the rest). *Lefty* is the right-hander's game in a
  mirror, held at two edges and nowhere else: `swipeStrike` mirrors the
  swipe about where the thumb went in before `swipeRead` sees it, and
  `strike` mirrors the shot about the aim (`g.lefty`: the yaw's offset and
  the spin change sign) before launch. So swing.js has never heard of it,
  the ball still goes the way the thumb went, and for a lefty that drift
  left is a push, the bow left that starts it left and brings it back is a
  draw, and a shank goes left. Every on-screen word that names a side goes
  out through `sides`, which swaps left and right for a lefty; push, pull,
  draw, fade, hook and slice are already the golfer's and are left alone.
  Every club drawn is the head as modelled (a left-hander's) rather than its
  mirror (`bag.js setHand`, `handed`): at the ball, in the bag, in the open row
  and its inspect show, and in the Pro Shop. Until v1.489 only the one at the
  ball was, and a friend of the owner's noticed the righty's bag was "lefty".
  **A mirrored head writes its lettering backwards**, so the canvas is lettered
  for the hand (`drvSoleArt`); do the same with any new words on a club. Only the touch swing is mirrored; the dev
  styles stay right-handed. *Swing pad* puts the lane at its natural width
  against the right edge (the default since v1.215.0), in the middle over the
  ball, or against the left edge, no further than `reach` from the middle on a
  wide screen. With the pad on the left the bag goes to the right-hand
  corner, mirrored (`bag.setSide`, `body.bag-right` for the controls' gap),
  so the two never share a corner; wherever they still meet, the lane is
  shortened to stop above the bag rather than narrowed round it. The ☰ menu's Swing pad tile cycles the three (`movePad`); the lane itself carries no button since v1.269.0.
  Only a pad somebody picked is kept over a change of default (`padPicked`):
  the panel saves every row at once, so a stored `pad` was mostly the old
  default riding along with some other change.
  *Club side* (v1.192.0) picks which way the club at the ball leans on its
  own — Auto (the default: left for a righty; right for a lefty and whenever
  the swing pad is on the left, the owner, 2026-12-23), Left or
  Right — because the owner read the righty's club as the wrong way round.
  It only turns the model (`clubRight` → `setHand`); the shot is the
  Golfer's.

  **The tutorial** (v1.192.0, reworked v1.271.0; game.js "the tutorial",
  `TUTOR_KEY`). A first game is met by a coach — a matte plate with a brass
  edge, stood over the swing pad (or over the bag for the bag) — in five
  steps of one short line each (the owner, 2026-12-22: "must be more concise
  and fewer words and bigger font and clearer buttons"; the why, the look and
  the zoom are in How to play, so do not grow them back), each moving on when
  the player does the thing: aim (the line turns), swing (a strike;
  while the thumb is pulled back it says to swipe up through the band), a
  good swing (straight, even, through — moves on at a strike graded Good or
  better), the bag (a club changed while that step is up — not the game's own
  swap after a drive), and where the settings are. "Got it" moves on, "Skip" in
  the corner ends it, and "Show the tutorial again" in the Swing panel starts
  it over on the next shot (and turns swing tips back on). The two swing steps
  carry **Show me**, which plays the *ghost swing* (`playSwingDemo`): a
  chalk thumb-print walked down and back up the pad by the Web Animations API
  at an even tempo, twice, with a caption for each part; the swing step plays
  it by itself the first time. It takes no presses and a real press puts it
  away. It shows only while the lane does, so not over the flyover, the wipe,
  the picker or the demo, and it stands under the stroke card rather than on
  it. A device with a saved round counts as somebody who has played and is
  not shown it unasked.

  **An ignored bubble goes away** (v1.439.0, the owner: "if you don't click
  the tutorial remove it for a while and try again for next round or if the
  player is idle for a while"). Unanswered, it is put away after 8 s plus
  60 ms a letter on screen (`tutorReadMs`: about 10 s), or at once when a shot is played past the aim, bag or settings step.
  The step is kept. It returns at the next `newRound`, or after 20 s without a
  press or a key on an open shot, at most twice a round. Idle is `hints.quiet`,
  the idle hints' clock, and the bubble never returns over the help finding
  the flag (`finding`). Doing a step while it is away still moves it on. A
  swing tip nobody answers closes the same way and keeps its six swings' quiet.

  **Swing tips** (v1.271.0, `noteSwing`, `TIPS_KEY`). After the tutorial,
  three swings in a row graded Off or worse bring the coach back as a "Swing
  tip": one line on the fault the run shared (not a swing, a loop, rushed,
  lazy, or leaning one way — `tipFor`) and Show me. It replaces the stroke
  card while it is up, then keeps quiet for six swings; "No more tips" stops
  them for good. How to play's "Show me a good swing" closes the page and
  plays the ghost swing as soon as the pad is up.

  **On a tablet on its side** (`laneSide`) the coach and the stroke card both
  stand on the edge across from the pad (the owner, 2026-12-22, a photo of an
  iPad with the bubble over the lie, the pad and the card: "the shot info should
  be on top left here"). The bubble says every line over the bag; the card goes
  under Stats, or in its place where the screen is too short for both; and they
  take turns, the card waiting for the bubble. The pad keeps its scale, and a
  press on the card only puts it away. Upright, and on a phone, both stay with
  the pad.

  **The bag does the talking** (v1.392.3, game.js `bagSpeaks`, bag.js "the
  googly eyes"). The coach and the swing tips are the bag speaking: the plate
  is a speech bubble ("1 of 5", "Tip") with a tail
  leaning at the bag in the corner, and the lines are in its voice. Only while
  it has something to say, the bag rises out of the corner, wiggles as it
  starts a line, and wears a face: two googly eyes on the cuff whose loose
  pupils rattle and look up at the bubble, and a mouth on the band that flaps
  while it talks and rests as a smile. The name on the band steps aside for the
  mouth; when the bubble goes, the face comes off and it sinks back. The lens's
  colour split and bloom leave the bag's box alone (postfx.js `keepSharp`).

  **Idle hints** (v1.273.0, game.js "idle hints"). Early in a visit, somebody
  who sits on a shot for six seconds without a press or a key (a mouse
  drifting over the page does not count) gets soft chalk hints for whatever
  they have not done yet this visit: "Swipe to aim" between two drifting
  chevrons over the course, with "Pinch to zoom" under it until they have
  zoomed (Drag / Scroll on a mouse), and an arrow that runs down the swing
  pad's guide and back up while its cue brightens. Only for the first two
  strokes of the visit and at most three times; any press puts them away.
  They stand aside for the coach, except on its aim step, which they point
  at. Nothing is stored — a new visit starts the count again.

  **Reset aim** (game.js "reset aim"). The game aims each shot: at the flag,
  or down a dogleg's tee (`hole.aim`). Once the player's aim is a quarter of a
  degree off that, a pill beside the club (under the row on a phone) turns it
  back exactly, on the map too. It is kept off the swing pad on purpose.

  **The tag on a short putt** (game.js `syncPinTag`, `pinTag.near`). A real
  flagstick runs up behind the controls from about 12 m in, and the distance
  tag used to stop under them, across the pole. Within `TAG_NEAR` metres it
  stands beside the hole instead, on the side the golfer is not on, and above
  the swing pad when the hole is down among its marks. `R.pinFoot` is the hole
  as drawn: the mown grass stands about 8 cm over physics's `cup.y`, which is
  25 px on a two-metre putt.

  **The tag and the shot card** (game.js `offCard`). With the flag behind the
  player the tag waits near the foot of the screen, which is where the shot
  card stands. While the card is up the tag moves over it, or beside it on a
  phone on its side.

  **Finding the flag** (game.js "finding the flag", render.js `findFlag`).
  Ten seconds of quiet over the ball, on any hole and any stroke, and the flag
  makes itself plain: the cloth grows to about 26 px tall on the screen (six
  times its size at most) and the pole rocks, and the pin tag turns brass, on
  mini golf too. With the flag off the screen the tag waits at the side that
  is the shorter turn. If the player has moved the aim, **Reset aim** lights
  up. Otherwise, off the screen or more than 8° off the aim, there is a
  **Turn to flag** button as well, which stops 2.5–5° short of the flag so the
  player still aims (the owner: "within 5% of the angle so you still have to
  aim"), and the help stays until a press; a flag already in front of the
  player is only shaken for four seconds. On a real course the hole in the
  picture counts as well as the top of the stick, which a short putt loses
  off the top of the screen. A dogleg's tee, aimed down the
  fairway on purpose, gets no button while its flag is in the picture. The
  coach comes first: nothing shows while its bubble is up, and the coach
  asks `finding()` before it comes back.

  After the shot a card under the topbar and the View row (`showSwingCard`,
  `placeSwingCard`) draws the swipe small against a straight line and the lean
  that was forgiven, gives the grade, and says one line per thing read —
  "13° right — pushed right", "snatched — 70 ms, too quick", "draw — just the
  right bend", "71% of a full swing, 30% lost quitting on it" — each with a
  bar for how clean that part was (`swipeReport`'s `score`, 1 down to 0, off
  the same −1…+1 the strike used) coloured by how it went. It has no plate:
  it is drawn straight on the scene with a hard drop shadow, on the owner's
  word that the dark slab did not fit — the swipe drawing in a dark casing
  of its own, with a dot where the thumb struck, because that line is the
  *why* and it went faint the moment the plate came off — and it moved up from over the
  controls, where it covered the bag.
- **Arcade.** The three-press swing every arcade golf game has had: a half-dial
  over the ball, Swing (or a tap on the dial, or space) to start the needle
  climbing, again to set the power, and the third press as it swings back to
  the start is the strike. The dial is the meter bent round — the same white
  line, the same hatched overdraw — and the zone at its start narrows past a
  full swing (`arcWin`). Above the start is early (pull), past it into the
  short tail (`ARC.TAIL`) is late (push); left alone the needle goes all the
  way round, which is the most power there is and a whiff.
- **Needle.** Pull down to load, let go, and a needle sweeps a fan over the
  ball; a tap anywhere on the stage strikes. The miss is a *place*: left of
  the middle pulls the ball left, right pushes it right. The sweep is a
  triangle wave, not a pendulum — a pendulum races through the middle, which
  is exactly where you want to tap — and it quickens with the overdraw.
- **A miss always costs something.** Inside a full swing the spray is nothing,
  so the three new styles cost a miss at no less than their `FLOOR` of the
  overdraw — otherwise their accuracy would be decoration. A clean strike is
  untouched, exactly as the meter's.
- **Past 100%, and on the green, a touch miss costs more** (`swipeMult`):
  every consequence — push, pull, bend, the weight a lazy swing loses — is
  multiplied by `1 + SWIPE.OVER_MULT ×` the meter's own overdraw (×1.8 at
  the top — it was ×2.5, which the owner found a lot, then ×1.6 until v1.361.2), and the line's and tempo's clean bands narrow there by `SWIPE.TIGHTEN`
  (to 35% of a full swing's at 130% since v1.366.1, the owner: "the target
  should be smaller at that speed" — a perfect strike still flies straight and
  earns all of `OVER_GAIN`; a near miss draws or fades, by skill, not dice).
  Inside that band a lean still counts a little (`SWIPE.LEAN`, v1.366.3):
  past `DEAD` of the band the ball starts a touch that way (`START`, a small
  push or pull; until the owner asked "shouldn't this shot be a bit pushed?" it
  started dead straight) and draws or fades, up to a gentle `CURVE`, and is not Perfect — only a near-dead-straight swipe
  is. A putt (a
  club under 9° of loft) has a tighter line (`SWIPE.PUTT.TOL`), costs
  `PUTT.MULT` more, and is the one stroke where a snatch runs *long*
  (`PUTT.JAB`). The card names the multiple when it bit.
- **Backspin by touch** (`swipeSpin`, game.js `onSwipeUp`): on the touch
  swing backspin is not picked on the ball, it is swung — swipe up and let go
  *before* the start line. Where you let go, as a share of the way back up,
  is the spin: all of it at about three quarters (`SWIPE.SPIN_AT`, a dashed
  gold "spin" tick in the lane, over the bottom of the pull rather than the
  start, because the swipe up is read from there and a thumb drifts), less
  either side, and under `MIN` no shot.
  A swipe through the start is the plain strike it always was. A club with no
  loft has no spin, so a putt let go early is still no shot. The swipe up is
  timed as if it had gone the whole way, or every spin shot would read as
  rushed. How much spin a strike *can* make, whichever way it was asked for
  (the release or the backspin shape), is the club's loft times the meter's
  fraction (`spinCap`, `CONFIG.SPIN`): a wedge at 130% checks back, over a
  bite of 1, and a 7 iron at half a swing barely bites. (It replaced a snap
  back down after the strike, which the owner found convoluted.)
- **The club is picked again after every shot** on a long hole (game.js
  `nextClub`, `cueSwap`): the club whose run best fits what is left
  (`teeClub` measured from the ball). No toast — the club pill rings in the
  new club's colour and the name rolls in. **The driver is the tee club**
  (`offDeck`, `CONFIG.DECK`): off the tee it is left out of that choice —
  unless the ball is back on the tee after a penalty. Picked back up, it swings, but off the
  deck the touch swing reads it as `DECK.OVER` into the overdraw: line and
  tempo bands about a fifth narrower, the miss not multiplied. The card says
  so on a "Lie" line.
- **Rhythm also wants a sensible pace** (`TIMING.rhythm.PACE*`): an even swing
  that is far too quick or far too slow used to read as clean. Now the swipe
  up is also held to about a quarter of a second, a doubling either side
  free, and the miss weighed at `PACE_W` — a little, not a lot. Rhythm is the
  default timing now.
- **A flushed full swing** (`CONFIG.FLUSH`, game.js `flushOf`): a lofted club
  struck Perfect in any judged style, from 85% of a full swing up, leaves with
  up to 4½% more pace. The cone does not preview it and the cards do not
  count it — the courses are tuned on the clean ceiling, and a global boost
  measured at +17% on a drive's total and broke fifteen long holes — so it is
  only ever the prize for the strike.
- **Easy strike** (the Swing panel's first row, `swing.js setAssist`,
  `CONFIG.ASSIST`): every style forgiving at once — wider clean zones for the
  gate, the arc and the needle, a slower marker, twice the swipe's lean and a
  wider tempo band, half of every miss's cost, and none of the overdraw or
  putting multiples. Off by default.

Every strike, in any style, pops one word over the stage (`grade`: Perfect,
Great, Good, then a few words for each kind of miss — Pulled, Drifted right,
Fore left!, Banana ball, Chunked, Shanked, Air shot — that always say which
side it went; the lists are `swing.js` `WORDS`) and buzzes a phone that can
(`navigator.vibrate`). The meter itself got the same attention: a glint runs
along the fill, the bar's rim and the white line light up when it is loaded to
exactly a full swing, the gate's marker trails a tail you can read its speed
from, and the zone breathes while there is a strike to be had.

### Shot shaping

The gate is what a swing does to the ball by accident; shaping is what you ask
it to do. Each club lists the shapes it can play (`shapes` in the bag). There
is no picker for them: the ball-with-a-dot button above the meter, the bigger
ball it opened ("Where do you hit it?") and the <kbd>Z</kbd> <kbd>X</kbd>
<kbd>Q</kbd> <kbd>E</kbd> keys came out in v1.137.0 on the owner's request. On
the touch swing a draw or a fade is the bow of the swipe and backspin is
letting go at three quarters, so the shapes below are still played — swung,
not picked. Topped is a swing
started low on the pad ("Where the swing starts", above).

| shape | what it does | clubs |
| --- | --- | --- |
| draw | starts right of the aim, curves back left onto it, runs on | driver, the irons |
| fade | the mirror, and lands with extra backspin (`SHAPE.FADE_BITE`) | driver, the irons |
| backspin | the same flight, stops where it lands (`SHAPE.BACKSPIN`) | the irons, pitch, wedge |
| topped | low (`SHAPE.TOPPED_LOFT` of the loft), under the branches, runs | driver, the irons, pitch |

All of it is `swing.js` `shape`, and none of it is new to the simulation: the
bends are the sidespin a mishit already got (`world.spin`), the stop is the
backspin a club already carried (`bite`), and topped is a lower loft.

- **A shape has to be struck.** Picking one arms the [gate](#the-swing-gate)
  even inside a full swing, at a
  difficulty of its own (`SHAPE.GATE`, on the overdraw's 0..1 scale) or the
  overdraw's if that is harder. A clean strike plays exactly what the preview
  drew. A miss costs the push or pull any miss does, and it goes wrong *as that
  shape*: early is left, so it over-turns a draw into a hook and stops a fade
  turning; late is right, so the draw hangs out and the fade slices. A miss
  catches backspin thin and the spin is gone, and it digs a topped shot in
  lower still (early) or gets under it so it climbs (late). That is what makes
  it a shot rather than a menu: the preview shows what you asked for, the
  timing decides whether you get it, and the toast says which way it went.
- **The bends land on your line.** The ball starts half the turn to one side
  of the aim and curves back across it, so the arrow still points at the target
  and the shape is the way the ball gets there — round the tree, not past the
  flag. The turn over the whole flight is fixed (`SHAPE.TURN`, 20°) and the spin
  is worked out from the flight time — 2·v·sin(loft)/g on flat ground — so a
  draw is the same picture at half a swing and at a full one, capped
  (`SHAPE.SPIN_MAX`) for the short flights that would want a corkscrew.
- **`hole.curl` turns it further.** A 20° turn moves a drive about a unit and
  a half sideways, less than a thumb's own spread. On [Hoodoo Bend](#hoodoo-bend)
  it is multiplied by 2.5 (a bulge of nearly four units), and the miss is
  divided by the same, so a badly struck bend is no worse than elsewhere.
- **The preview draws it.** `previewPath` takes the spin, and the renderer
  starts the cone on the shaped start line (`intent.bend`) at the shaped loft
  and bite, so the dots are the clean strike.
- **One shot at a time.** The shape goes back to straight after every stroke
  and on every new hole; kept, it would curve the approach after a drawn drive.
- **Not the range's lessons.** A shape's strike does not count towards the
  swing school, which grades the overdraw's gate.

Building this is what showed the gate's misses ran the wrong way: the toasts
and the school had always said early pulls left and draws, and the ball went
right and faded, because +yaw (and +spin) is *left* on screen. `apply` has the
sign the words always had now, and `tests.html` pins it.

### The range and its swing school

The overdraw is the one mechanic the screen cannot explain by itself, so the
driving range teaches it. `js/school.js` holds two lessons — **the white line**
(land two balls on a target green without going past it), then **tempo**
(three clean strikes) — and the panel in the range's top-left corner (game.js →
`drawSchool`) shows the one in hand, a line of why at the top, and a step under
it while the marker moves (`stepFor`). There were five while four gates rotated
by hole; their lessons went with them, and a saved count for a retired lesson
is dropped by `normalise`. "Load it for me" puts the meter where the lesson
needs it, which for the gate is far enough past the line to arm it —
`tests.html` checks every preset does. Progress is one key
(`SCHOOL_KEY`), a count per lesson; it is folded on a phone.

The range itself names its targets: `hole.targets` (courses.js) is the one
list the greens, the distance boards (render.js → `addBoards`, alternating
sides so they do not queue behind each other) and the readout after every
ball ("7 Iron · 15.5 m (carry 6.5) — past the 10 m board") are all made from.

### Indoors: the simulator bay and its launch monitor

The owner asked for "a TrackMan simulator in the game, only on the range, that
gives you tips — a coach that shows spin and how to drag for different
shots", and then for it to be indoors. So the range is a simulator bay now:

- **The room** (render.js → `addBay`): carpet, dark acoustic walls, a
  ceiling of light panels, a projector, a launch-monitor unit on the floor
  beside the mat, and in front of the mat the impact screen — the range
  itself, seen through a black bezel with a green glow round the picture.
  It is decoration only (physics never hears of it), it adds no lights (the
  panels are unlit materials), and it is drawn only while the camera is
  inside it (`R.bay.visible`, in `frame`): the chase leaving after a drive,
  or the flyover, would otherwise show a box on a lawn. `BAY.BACK` is deep
  because the seat sits further back on a tall screen (an iPad's is two
  units behind the tee). The screen's header is low enough to be in a
  portrait phone's picture, and still above the line of sight to every
  club's apex. The range's sky is always clear (weather.js `pick`; W still
  changes it) and the wind reads "indoors".
- **The seat stays at the tee, and two balls** (render.js → `stepBayBall`,
  `bayLook`; the owner: "the camera should stop at tee and the screen should
  continue but the ball drop to the ground"). On Follow the range never
  chases: the eye is held where it stood at the strike (`R.bayHold`, anchored
  on the ball at address, `R.bayAnchor`) and only the look lifts from the mat
  to the middle of the screen. The physics ball is the one in the picture —
  it flies out through the screen and down the range. A second, plain white
  ball (`userData.drop`) stops on the screen where the flight crossed it and
  drops to the carpet, bounces and rolls; it stays there until the next
  strike. Once the flight is through the screen the ball's skin is the
  room ball's (`R.bayFly`) and the picture's ball is plain white; the
  streak, a bought trail's particles and the tracer are never drawn in the
  room and start on the picture's flight where it went through the screen
  (the owner: "no trail for in room, only when it hit the screen").
- **The readout on the screen** (`stepReadout`): CARRY and TOTAL in a
  see-through strip at the foot of the picture (the top is under the view
  controls and the launch monitor on a phone), carry once the flight comes
  down and total once it stops, left up until the next strike. A canvas
  texture redrawn only when its words change.
- **No parallax** (`bayEye`): in the bay the eye is one fixed point behind
  the mat, and aiming, looking up or down, the backswing and a zoom only
  turn the view about it, so the screen and the room never slide across
  each other. The look turns `BAY_EYE.TURN` of the aim, or the ball leaves
  a portrait phone's picture at thirteen degrees. And no flyover on the
  range (game.js `maybeFly`). The bay is frozen dressing (matrixAutoUpdate off), so that ball's
  matrices are kept by hand — set only its position and it stays at the
  origin, unseen.
- **The monitor** (`js/monitor.js`, game.js → "the launch monitor"): every
  ball is measured — `lmLaunch` at the strike, `lmTrack` each frame until it
  lands, `lmFinish` when it stops (or is holed) — and the panel in the
  range's top-left corner shows it as a simulator does: twelve tiles, a
  verdict, and up to three coach lines. Carry, total, side, curve, height
  and the angles are the simulation's own; ball speed and spin are dressed
  (monitor.js says how), so they move the right way and by the right
  relative amounts. The coach reads the swipe (`read.angle`, `read.curve`,
  `read.tempo`) so it can talk about the drag, not just the ball.
- **Practise**: seven shots — stock, draw, fade, spinner, high & soft, low
  shot, max drive — each with what it is, how to drag it (with a drawing of
  the drag), how to play it on the dev meter, what the monitor should show,
  and a `check` that marks every ball against it. The drawing is animated: a
  thumb plays the pull, a beat, and the quicker swipe (game.js `dragPic`).
  On the touch swing every one of them is swung: Low shot starts the swipe a
  quarter of a pull under the line, and says what starting lower still (a
  miss) or above it (a duff) does. On the dev meter the shot being practised
  sets the shape for you (`drillShape`).
- **My bag**: average carry and total per club over full, straight, unshaped
  shots (`MONITOR_KEY`), so the course's club choice has numbers behind it.
- It is folded to a one-line strip on a phone; tap for the rest. While it is
  open the stroke card stands down (`.stage.lm-open`): it sat on the panel. With the
  swing school up as well (the dev meter) it moves to the right-hand side.

### Ball stats, out on the course

The owner (2026-12-22), of the carry-and-total tag that rode on the ball: "a
bit weird as it [twitches] as the ball is rolling". So the tag is gone, and
the launch monitor's twelve numbers are on every long hole instead (game.js →
"ball stats", numbers from monitor.js):

- **The plate** (`#shot-stats`), at the left edge under the bars, never moves
  with the ball. It is the button, with the pinned figures under it: a column,
  so it grows down the empty side and leaves the flag clear. They come up at
  the first touchdown and stay until the next strike. Total and side
  (`AT_REST`) are a dash until the ball stops and are written once. Nothing on
  the course may count along with a rolling ball.
- **The panel** (`#stats-pad`), from the plate or ☰ → Settings & help: every
  number, the flight from the side (height drawn twice over), and a tick on
  each number that pins it. Carry and total by default, at most
  `PIN_MAX`: three on a phone, six from 700 by 560 px up, where the plate and
  the panel are bigger too. A list pinned on a bigger screen is cut, not lost,
  on a small one until it is changed there.
- **To add a number**, add it to `monitor.js → tiles()`. The panel, the pins
  and the range all read that list.
- Not for a putt, the caddie or the demo. On the range the monitor's own panel
  stands in for the plate. Ball speed and spin are dressed, as on the range.

### The picker

The bag sits low in the corner with half of it below the bottom of the screen —
enough to say "your clubs are here" and small enough to ignore. Click it and the
*clubs* come out: they travel to the middle of the view, line up with their
heads at eye level and their shafts running out of frame, and stand three
quarters of the way round so the face of each one is looking at you. The course
dims behind them, the club under the pointer stands up out of the row and turns
slowly on its own axis, the club in hand wears a halo of its own colour and
says so on its card, and clicking one takes it and drops them back in the bag.

Four of those are recent and each replaced something that did not work:

- **The row is turned.** A head is modelled with its face looking down its own
  `+X` and the rig squares itself up to the camera as it opens, so at a yaw of
  nothing you were looking at the *back* of every club in the bag: five grey
  lumps distinguished by their captions. `OPEN_YAW` is three quarters of a
  right angle rather than a whole one, because a face seen flat is a disc and
  says nothing about how far back it leans — and the lean is the other half of
  what a club is. Anything that has to hang *beside* a head rather than on it
  — the card, the halo — lives in a pivot that carries the negative of that
  yaw, or the cards would swing out of line with the clubs they name.
- **The course dims behind the clubs, and now it really is behind them.** What
  did the dimming was a CSS gradient over the canvas, which is the same canvas
  the clubs are drawn on: every bit of dimming it spent on the hole it spent on
  the five heads that had just been carried up to the lens to be looked at. The
  scrim is a plane in the scene now, hung a little further out than the row
  with its depth test on and its depth write off. Transparent things are drawn
  after opaque ones, so by the time it is painted every club has already
  written its own depth and every fragment of the scrim behind a club is thrown
  away — the course goes dark, the row does not, out of one plane and no second
  pass. The stylesheet keeps a vignette, which is all it was ever able to do
  honestly.
- **…and with the post chain it is blurred instead** (postfx.js `backdrop`).
  The owner wanted the course to stay see-through, and the spotlight's lit
  pool on the turf read as bad lighting, so the pool is gone and the scrim is
  now only the fallback for a device without the chain. Everything the bag
  draws and every light it owns is on its own camera layer (`bag.LAYER`); with
  the picker open the course is drawn alone, blurred at quarter size, laid back
  over itself darkened (render.js `BACK_DIM`) as the bag opens, and then the
  bag's layer is drawn sharp on top with the depth cleared. A light only counts
  on a layer the camera is looking at, so the row is lit by the bag's studio,
  spotlight and its own ambient (`AMB`) and nothing of the hole's weather — the
  same clubs on every course under every sky. The bag's raycaster looks at the
  same layer, or a tap would find nothing.
- **On a touch screen the text row of clubs is not drawn.** It is the
  keyboard's radiogroup and stays in the page for that and for screen readers,
  but on a phone it sat right across the heads, a second copy of the cards.
  Where it is drawn (a fine pointer), `measurePickerBand` lays the cards out
  under it rather than under the stats line. The swing card and the aim
  stand down while the picker is up too.
- **The club in hand is marked with a colour rather than a brightness.** The
  mark used to be emissive on the club's own materials, and that cannot work
  across a bag: a driver crown is nearly black on purpose, and the light needed
  to make a black crown glow is the light that floods a chrome blade white, so
  the club being marked was the one you could see least of. A halo behind the
  head — the club's own colour, the same one on its card — marks it without
  touching how it is lit.
- **The club in hand stands outside the bag.** The shut bag's whole job is to
  answer "your clubs are here" without being opened, and it was answering only
  half of it: five heads bunched in a cuff say what you *have*, and nothing on
  the canvas said which one was in your hand — that lived in a chip along the
  top of the screen and in a ferrule two millimetres tall. The chosen club
  leaves the bunch now and stands on the ground beside the bag, leaning a few
  degrees out and turned nearer face-on than anything in the mouth, so the
  answer is a silhouette rather than a shade. Two things follow from that.
  The emissive marker on a shut bag went with it — the club is already the one
  standing apart, and lighting it as well put a lamp on the one club with
  nothing behind it, which bloom then turned into a white blob. And how far out
  it stands is a fraction of the frustum rather than a distance in metres
  (`heldK`, measured in `place`), for the same reason `BAG_EDGE` is: a fifth of
  a laptop's frustum is half of a phone's held upright, and a fixed offset put
  the club neatly beside the bag on a desk and in the middle of the hole, over
  the power meter, on a phone.

The bag stays where it is while that happens, which is why there are two rigs:
one parked in the corner holding the bag, one that travels holding the clubs.

It is furniture rather than course — both rigs ride at fixed offsets in *camera*
space, so nothing here ever occludes the hole, has to be played around, or
pretends to be something the ball could hit. That is why it lives in `bag.js`
and not in `render.js`: one file draws the world the simulation knows about, the
other draws a thing the simulation has never heard of.

It is built from `CONFIG.CLUBS`, so a fifth club would appear in the bag, in
the fan, with a label, pickable, with no markup and no CSS. Each head is turned
by that club's own loft, which means the difference between the driver and the
wedge is not a caption — it is the angle of the face you are looking at.

The row that comes out is **measured, not tuned**. One row of four at a fixed
size fits a laptop and runs off both edges of a phone held upright, because the
frustum is half as wide as it is tall there and the row was a constant. So
`fitOpen` divides instead: the frustum's two half-extents at the depth the clubs
come to, against the block's own two half-extents from the layout, scaled to
whichever binds. What is left of the screen after the panel naming the club has
taken its share is measured in the DOM and handed over (`setBand`), because how
tall a paragraph is at a given font on a given phone is not something the
renderer could work out — and the shot controls stand down entirely while the
picker is up, since a club you are still choosing is not one you can swing.
That strip is most of the bottom third of a phone held sideways, and it is the
screen the row had least of.

Which arrangement it gets is then an auction rather than a rule: every shape
the bag could be laid out in — one row, two, three — is measured, and the one
that draws the clubs biggest wins, with the single row holding the tie because
a row is what the clubs are *for*. Wrapping wins when a row has run out of
width, and cannot win when it is the bands above and below that are pinching,
because a taller block scores worse in the same band and simply loses. The
older rule halved the columns until the row was either usable or unhalvable
and got a phone wrong in both directions at once: held upright it kept a
five-club row that fitted only because the cards were allowed to overlap and
stagger to two heights, and on its side it dropped to a row too small to read
and then declined to try anything else.

**The card is the target, not the head.** It is the biggest, squarest thing on
the screen with a club's name written across it, so it is what a finger goes
for; for a long time the only thing that answered a press was the head above
it, which on a phone is a chrome lump the width of a thumbnail. `pick` measures
the card's own rectangle — a sprite's size in the frame is its world size over
the frustum's at the depth it stands, which is `fitOpen`'s arithmetic run
backwards — and the head, by nearest screen distance, is the fallback.

Cards hang from the **shaft**, at the same height on every club, and they come
in two shapes. The first is what makes a row a row: hung off the heads instead,
as they were, five differently-shaped heads put five cards at five heights and
five offsets, which reads as five things dropped rather than as a row — and
once the cards were big enough to read on a phone, they overlapped wherever the
heads happened to lean. The second is the viewport's business. Side by side in
a row there is width going spare and height there is not, so the loft and the
power stand in two columns; wrapped into a grid on a phone it is the other way
round, and two columns on a card a third of a screen wide is two columns of
nothing — the figures were coming out nine pixels tall. Stacked, the same card
spends its width on the figures instead and they land at twice the size, on the
screen that could least afford the small ones. `relayoutOpen` picks the shape and both
faces of every card are redrawn, which happens when a window is resized, a
phone is turned over, or a hole hands out a bag of a different size.

The first version was drawn from memory and came out looking like a bin, so the
second is built to the real thing's numbers: a cart bag is about **35 inches
tall with a 9–10.5 inch cuff** and fourteen full-length dividers — nearly four
times as tall as it is wide, where mine had been under two — and it holds a
**45 inch driver, 35.5 inch wedges and a 34 inch putter**. Those lengths are
why the driver towers over the other heads and the putter barely clears the
cuff.

References: [golf bag sizes](https://golfersauthority.com/how-tall-is-a-golf-bag/)
and [cuff and divider counts](https://www.moresports.com/blogs/the-extra-mile/what-size-golf-bag-do-i-need)
for the bag; [standard club lengths](https://www.hirekogolf.com/hireko-standard-length-golf-club-chart)
for the clubs.

### Why it still looked like a bin

The numbers above are right and the model was still wrong, for three reasons
that had nothing to do with proportion. All three are worth writing down
because each one looks like a taste problem and is in fact a bug.

**The colours were being brightened twice.** three.js at r128 hands a material
colour straight to the shader and then encodes the finished frame to sRGB on
the way out, so a colour *written* dark is *lit* as though it were much lighter
and then leaves lighter still. Black leather at `#2a3138` came off the screen
as a mid grey; four heads in three different greys all arrived the same shade
of white, and the whole bag read as a beige bucket lit by a studio flash. Every
colour in `bag.js` now goes through `ink()` — `convertSRGBToLinear` — at the
point it is written, and the canvas textures declare `sRGBEncoding` so they are
decoded the same way. What is written is now what shows. (The metals' own
highlights come from the room they reflect rather than from a picked specular
colour — see "Modelling the heads".)

**The mouth was a lid.** A `CylinderGeometry` is capped at both ends by default,
and the bag's body and its cuff were two solid discs lying across the opening.
The clubs came *through* that lid rather than standing in the bag, which is
most of what made it read as sticks in a bin. Both are open-ended now, and what
the mouth shows is a lining — painted rather than lit, bright at the rim and
dark at the bottom of the well, because nothing in the scene lights the inside
of a bag and a flat tone reads as a hole cut in it rather than as a depth.

**Everything that said "golf bag" was below the cut.** The bag stands mostly off
the bottom of the screen on purpose, and the pocket, the strap, the foot ring
and the accent band were all down in the part nobody sees: what showed was a
dark cylinder. The band, the panel, a maker's patch and a carry handle now live
in the hand's width above the cuff that is actually on screen, and the patch is
turned to face the camera rather than centred on the bag's nominal front —
the rig is deliberately twisted off-axis, so a patch centred on local `+z`
spends half of itself round the side.

**And then it was still a stack of grey tubes.** Body, panel, band and cuff
were each their own cylinder in a slightly different mid grey, so nothing
separated from anything; the seam rings were a fixed radius on a tapering body
and hung a centimetre clear of it; and the pockets were boxes standing off the
curve on their corners. Lambert lit it from the course's lamps alone, so it was
a different bag on every hole. Since v1.86.0 it is one lathed outline
(`BODY_LINE`) that everything else is fitted to through `radiusAt` — the band,
the piping and the padded pockets (`puff`) all sit on the taper rather than
near it — with a moulded top rolled over at the lip, and a tour bag's palette:
navy body, a white band carrying the name printed straight onto it, the page's
sky-blue for piping, near-black for the parts that take wear. The nylon is a
non-metal standard material lit by the same studio room the heads reflect, so
it reads round, and the same, on every course and under every sky.

**And the mouth was still a lid.** The owner, 2026-12-23: "can the top of the
bag be improved as well too look a bit better?" The lining was one grey for as
far down as the camera sees, and the clubs came up in front of a low cross, so
they stood *on* something. `buildMouth` draws a padded collar in the trim's
colour and two walls each way with soft tops, and all of the lining's fall-off
is in the top hand's width. The walls (`DIV`) make nine holes, and each club
stands in one of its own, long clubs at the back (`SLOTS`, `closedSpot`; the
owner, the same day: "Spread the clubs out as well in the different holes").
Move the walls and the slots have to follow. The dark parts are one mesh and the padding another, so it costs one draw call
less than the lid did.

Two smaller things came out of the same pass. The clubs lean less (and have
stood one to a hole since v1.496), because the old spread put the outer two grips within a centimetre of the
wall and the lean then carried their shafts out across the bag's own silhouette
— two clubs in a bag and two propped against it. And each club wears its own
colour as a **ring on its ferrule**, the joint between shaft and hosel: it is
the one part of a club that is allowed to be any colour at all, it sits above
the cuff on a shut bag, and it means five clubs bunched in the mouth are five
colours rather than four silhouettes. The same colours name the club on its
card. (It used to be the whole ferrule, a 30mm bead fatter than the hosel above
it with a gap of bare shaft between them — which made every club look like a
shaft with a head stuck on. The ferrule is black now and tapers from the
shaft's width to the hosel's, as a real one does; see "Modelling the heads".)

### What a club's card says

Each club carries its own card the whole time the row is open, so the clubs are
compared at a glance rather than one at a time. Two versions of that card are
worth contrasting.

The first gave each club a **typeface** of its own — the driver in a heavy sans,
the wedge in an italic serif, the pitch in a monospace — on the theory that a
face apiece would read as a personality apiece. A face apiece on cards standing
side by side read as that many different games. A club is already told apart by its
colour and by the shape of the head above the card; the type's only job is to be
read at a glance from across a phone, and the face that does that best is the one
the rest of the page is set in. So it is one typeface in two weights now —
Outfit for words, JetBrains Mono for figures — and the colour carries the
personality on its own.

The second problem was the two figures. `pwr 18 · loft 16°` is the data with the
meaning left off: 18 is in units nobody outside `physics.js` has ever seen, and a
number of degrees is only a picture if you already have the picture. Both are
drawn now as well as written:

- **Loft** is the face itself, set at the club's real angle, with the line the
  ball leaves on coming off it. A wedge's card shows a face lying right back and
  a line going up; a putter's shows a face standing straight and a line along the
  ground. A face and a launch line are one rotation seen twice, which is the
  point of drawing both.
- **Power** is a bar filled against the biggest club in the bag, so "the driver
  is the reach club" is a length rather than a claim — the driver's bar is full
  and everything else is measured off it.

The figures stay underneath for anyone who wants them, and the same two, written
out rather than abbreviated, are in the DOM panel above the row where a screen
reader can reach them.

There is a third thing on the card now, in a band across the top of it, and it
is two facts rather than one: **which number key takes this club**, on every
card, and **IN HAND** on the one you are holding. The first is there because a
picker that has to be clicked is slower than the keyboard it is hiding, and the
place somebody looking at the clubs will actually read the shortcut is on the
club. The second is there because "which one am I holding" is the single fact
the row exists to change, and until the card said it the only answer on the
canvas was a slightly brighter lump of chrome. Each club therefore has two
cards, drawn once at load and swapped by pointer — the held one takes the
club's own colour for its border and its band. Swapping a texture is cheaper
than tinting a sprite and legible in a way a tint is not.

The other cards stand back rather than staying level with it: a card at three
quarters brightness is still readable and is plainly not the one being talked
about, where five cards at full weight are five things asking to be read at
once.

One last detail, and it is the reason the type never looked like the page's even
before any of the above: a canvas draws with whatever font the browser has *at
the moment `fillText` runs*, and the web font arrives a heartbeat after the first
frame. Every card was being baked in the fallback face and kept it for the rest
of the round. `document.fonts.ready` now redraws the four cards and the bag's
patch once, which costs five canvases, once.

### Modelling the heads

The heads went through five versions, and the first four failed for reasons
that look like opinions and are not.

**Stacked boxes** read as four grey blocks. **Extruded outlines with bevelled
edges** gave them silhouettes but a club head is a curved volume, and the best
an extrusion can do is a rounded brick. **A warped sphere and a pair of
extrusions per iron** got the volumes right but stopped there: the driver was an
egg with a disc stuck on the front, the 7 iron and the pitch were the same
blade, the putter was a slab, and the mallet — which had no branch of its own —
was handed an iron's head. The fourth was drawn from photographs of specific,
recognisable clubs, and got the details right on shapes that were still wrong:
every head stood square on the end of its shaft like a T, every hosel was
turned with its head by the club's loft (so the wedge sat on a shaft bent
through 58 degrees), and the driver was a box — square shoulders, a flat
letterbox face, coarse "wicker" carbon and a white frame thicker than the face.
The fifth keeps the photographs and fixes the geometry under them:

- **Driver** — after the TaylorMade SIM2 Max. One smooth shell (see below): a
  broad pear from above, a crown that domes up from a tall face and falls away
  to a short skirt at the tail, and a face curved by bulge and roll. Glossy
  carbon under a clear coat (`MeshPhysicalMaterial`), a white frame along the
  top of the face that widens round the heel and runs back along it, a ring of
  the club's colour for a skirt with a hairline of it on the crown, a charcoal
  face with the Twist Face scorelines, and a black adjustable sleeve with a white
  index band. The sole — the side facing the sky in the bag — has a titanium
  plate with the speed pocket across it, a keel running back to a chrome weight,
  stripes of the club's colour along the keel with yellow-green ticks, and the
  game's name. The driver's colour is that blue: on a SIM2 the blue *is* the
  club, and the ferrule ring, card and chip follow the head.
- **Irons and wedges are one skin** (`ironShell`), swept as rings of 22 points
  from the top of the hosel, round the heel and along the blade to the toe.
  They were a plate, a rim, a sole bar and a hosel pushed into each other, and
  the bar stood out in front of the face as a shelf (the owner: "the lower part
  is a bit bad"). The owner also asked for care ("way to many polygons causing
  performance issues … please be efficient"): an iron went from 7,200
  triangles to 1,600 and all twelve clubs from 73,000 to 35,000
  (`IRON_COARSE`). Only the shop's close-up uses `IRON_FINE`. Do not raise the
  coarse one: the two cannot be told apart from where a club is seen in play.
- **7 iron and pitch** — perimeter-weighted cavity backs after PXG: a thick
  topline and a heavy toe round a cavity, a wide sole bar, and a two-tone
  medallion in the cavity, dark with the club's colour standing on it. One
  builder with a row of numbers per club (`IRONS`), so the pitch is a shorter,
  taller head with a wider sole rather than the same blade.
- **Wedge and checker** — muscle-back teardrops: a topline that climbs to a high,
  round toe, a smooth muscle with a stripe of the club's colour, and a wide
  flanged sole whose leading edge stands off the ground by the club's bounce.
  The checker's face is milled in a fine check.
- **Putter** — an Anser: a face block, a low flange, a weight standing at heel
  and toe, a sight line, and a plumber's neck (down, across, down).
- **Mallet** — a two-ball: a half-moon with two white discs on its back lined up
  behind the ball, the club's colour along the top of the face, a dark insert.

Outlines are written as corners and radii (`roundPoly`) rather than hand-placed
curves, so a sharp leading edge, a round toe and a heel that blends into the
neck are each one number. Two helpers place them: `backward` extrudes an
outline drawn *on the face* back into the head, `upward` stands an outline
drawn *from above* up off the sole. r128's `ExtrudeGeometry` computes its
normals per face, which made every bevel a row of flat strips, so both run the
result through `creased` — smooth across a curve, sharp across an edge, which is
what a modelling package calls auto-smooth.

The driver is the one head an extrusion cannot do, because an extruded cap is a
single flat fan with nothing inside it to dome. It is one closed surface swept
round its plan a bearing at a time (`driverShell`): the plan is a closed curve
through a dozen points, and each bearing is a profile from the middle of the
sole out to the skirt and back in over the crown, each half a superellipse — flat
sole with a rounded edge, standing skirt, and a crown that domes into a height
read off `drvCrown`. Everything in front of the face surface is then pushed back
onto it, so the face's outline is whatever the head's front makes of it.
The last version was a sphere squashed toward a box and sliced flat, and its
square shoulders and letterbox face were both choices of exponent.

Its colours are painted **in its shader** (`driverSkin`), never chosen a
triangle at a time — that came out as a saw blade on every boundary. The
artwork is drawn flat, a pixel at a time where a shape is a distance from the
head's real outline, and laid on from straight above (the crown) and straight
below (the sole); the ring and the hairline are bands of the profile (`sk`, -1
mid-sole to +1 mid-crown), which keeps the ring one width round a skirt 20mm
tall at the toe and 10 at the tail; the white frame along the top line and the
face itself are worked out from the face surface per pixel. The artwork goes
through `sRGBToLinear` by hand, because three.js only decodes the texture slots
it knows about.

**Every head is built soled, then hung.** A builder draws its head in the
*address* frame — on the ground, the way it sits behind a ball — and returns
where its hosel ends and at what lie; `mount` turns that into the bag's frame.
That is what puts the two angles in that make a club look like a club: the
**lie** (58° for the driver, 62.5–64° for the irons, 70° for the putters), so a
club held upright hangs its head off to one side; and **loft as the face leaning
back from the hosel** — the irons' blades are lofted about the leading edge,
and the sole is drawn on the ground under them (`ironRing`): a bar on a 7 iron,
a wedge shape on a 58° one. At the heel the rings fan round a line in the crook
between hosel and topline, melting from the blade's section into the hosel's
circle. Between hosel and
shaft is a black **ferrule** that tapers from the shaft's width to each hosel's
own, with the club's colour as a ring at its foot.

**The heads are metal, not grey paint.** Every metal is a `MeshStandardMaterial`
— metalness and roughness — with the finish in `CLUB_LOOK` (chrome, brushed,
satin, PVD) choosing the two numbers and each club's `shine` nudging its
roughness. At `metalness: 1` there is no painted colour left: the colour tints
the reflection, which is what makes a metal dark where the room is dark rather
than grey where it is not shiny. So `studioEnv()` draws a room for it to
reflect — a lit cyclorama, a pale floor, overhead lamps for the highlight that
sweeps across a crown as it turns, and softboxes standing across the horizon
for the long stripe down a shaft or along a topline — and `studioRadiance()`
runs it through a `PMREMGenerator`, which is what gives `roughness` something
to blur: a mirror reads the sharp level and a satin head a smeared one, of the
same room. Handed the raw strip instead, r128's physical shader has no mip chain
to walk and the reflection drops out — a black club. The room used to be drawn
dark, when it was blended *over* a Phong colour the scene's lamps were already
lighting; under a standard material it is the only light a metal has, so a dark
room was a row of silhouettes. It is not the course's own sky, on purpose: a
reflection has to read at four millimetres tall, and a night hole's sky is
black. The brushed finishes get a grain (`brushTexture`) as a **roughness** map,
so the streaks comb the reflection itself; it is sown from a counter rather than
`Math.random`, so a before-and-after screenshot pair differs only for the
reason under test.

`CLUB_LOOK` also carries the two clubs that arrive a hole at a time: `look()`
falls back to the pitch's green, so the mallet and the checker used to arrive
wearing another club's colour on exactly the hole where they are the only
unfamiliar thing in the bag.

Sizes are the real ones. The USGA caps a driver head at **127mm heel to toe and
71mm tall**; a 7 iron is **76–80mm of blade** with a 6–8mm topline, a 17–24mm
sole and a toe no taller than about 0.62 of its length; a wedge is a taller
teardrop; an Anser is about **100mm of face**. Shafts are real lengths too, and
the mallet is now a putter's length rather than the default it fell through to.

The bag's frame is **the club as it stands in a bag** — grip down in the well,
head up where it can be seen and clicked. The origin is where the shaft ends,
`+Y` runs on past it toward the head, `+X` is the way the face looks, and the
toe is out toward `+Z`. Heads are drawn in the address frame instead (`y` up off
the ground, face `+x`, toe `-z`) and `mount` turns them into this one. A real
head hangs off its heel, and the hosel is the thing that says so; an iron's
hosel also stands a few millimetres ahead of the leading edge (offset), and the
driver's face stands 17mm ahead of its shaft line (face progression).

The clubs are also **splayed** in the closed bag — each turned a little on its
own axis — for the same reason. Heads that hang to one side of their shafts
hide behind each other if five of them stand dead straight in a bunch.

References: [USGA head-size limits](https://www.usga.org/equipment-standards/equipment-rules-2019/equipment-rules/equipment-rules.html);
spec sheets for blade length, topline and sole width; and product photographs of
the TaylorMade SIM2 Max (crown, face, heel and sole), a PXG iron set, a
cavity-back iron, an Anser putter and a two-ball mallet.

*Not* a downloaded model, and that was a decision rather than an oversight: it
would need a loader (`GLTFLoader` is not vendored, and vendoring one for four
club heads is a lot of kilobytes), a licence that can be verified and carried in
the repo, and a binary asset in a project whose rule everywhere else is that
textures and geometry are generated at load. CC0 model kits exist and would
work; the trade is a build-time dependency and an asset directory against about
two hundred lines of maths, and at this size the maths wins.

Three details worth keeping.

Clubs are picked by **which head is nearest the click on screen**, not by a ray
through their hit boxes: the row is seen at an angle while it is moving, so the
shafts overlap in depth and a ray aimed squarely at one head can pass through
its neighbour's box on the way.

The open row is aligned on the **heads**, not the grips — `-len` puts every head
at the same height — because a club is 45 inches of shaft and four of head, and
the head is the entire thing being chosen between. The different lengths still
show where they belong, which is standing in the bag.

And nothing in that row may be **scaled**. Marking the club in hand with a 1.08
size bump lifted its head four times further than the lift meant to: scaling a
club scales its length, and the row is aligned on the far end of it. It is
marked with a glow and a word in the panel instead.

The names live in the DOM, above the clubs, rather than on sprites in the scene.
Text belongs in text: it stays crisp, it can be read by a screen reader, and it
was the part that looked cheap when it floated over the course.

## The model, in one paragraph

A hole is a set of **pads** — axis-aligned patches of ground, flat or tilted.
While the ball is grounded it lives exactly on the pad under it and only x/z are
integrated: the height comes from the pad and the pad's gradient supplies the
acceleration, which is why a breaking green and a ramp are the same piece of
code. When the ground falls away — a ledge, the lip of a ramp, a lofted shot —
the ball goes **airborne**, gravity takes over, and it lands on whatever pad it
meets. **Walls** are boxes with a base and a top, so a ball above a rail flies
over it and one under a raised beam rolls beneath. The **cup** is a genuine hole
cut through the pad, with an edge to catch and a shaft to fall down. That is the
whole model, and it is small on purpose: circle-vs-box in the xz plane is the
one collision test cheap enough to run at 32 substeps and simple enough to be
obviously correct.

**Picking up.** A shot that comes to rest at five over par without the ball in
the cup ends the hole (`CONFIG.PICKUP`): it scores par + 5 whatever the
penalties made of the count, the banner says *Picked up*, and the round moves
on. A hole that cannot be finished has stopped being a game, and the card should
say what it cost rather than how long it went on.

## The courses

Twenty-eight courses and 177 holes, including three real nines, filed under three kinds (`course.group`:
`mini` — shown as Classic — `adventure` and `long`) and shown
under two tabs (`G3.COURSE_TABS`): Mini golf, which draws its two kinds as
two shelves under a heading each, and Long game (see [The picker](#the-picker)).
A classic hole is one swing and a putt; an adventure hole is a mechanism you
have to time or a floor that does something to the ball; a long-game hole is
a drive and an approach. (Freeform, holes drawn as pictures, was a fourth kind
from v1.319.0 until its three courses became Curio Hall in v1.354.0.) Until v1.236.0 there were four kinds and four tabs, crazy golf
being the three machine courses now first on the adventure shelf.

| Course | Group | Theme | What it is about |
| --- | --- | --- | --- |
| Seaside Green | mini | `seaside` | The opener, played with a putter and a mallet, every floor flat. Classic seaside putting in order of difficulty: a block on the line, a dogleg, a hairpin round a curved end, a lighthouse with a door, an island green over a footbridge, and a railless jetty to a round stage with no backboard. |
| Half Moon Park | mini | `park` | One classic hole six ways, on the owner's word (v1.324.0): a half moon of felt rising at the top of the lane and a cup at its foot behind a crescent of brick, so the putt at the flag never drops and the shot is the weight — up beside the brick, round the curve, and let it fall back down. A plain lane with the cup on a landing up the moon, a bay with a way in and a way out and the pond past the cup, a bowl round the cup, a garden wall with one gate, a bowling green with somebody's bowls round the pin, and one with no kerb round its top and the park's boating lake behind it. [Half Moon Park](#half-moon-park-the-half-moon-v13240). |
| Quarry Ridge | mini | `quarry` | Height, both ways: ground that is missing and ground that is in the way. A curved backboard behind a bricked-up door, a drop off a pillar with a stair down its side, a quarter-pipe that turns what climbs it, a slanted wall only the chipper goes over, a road banked round a bend over the pool, and a cannon with a plank beside it. The best six of the old Quarry Ridge and Highland Steps (v1.122.0). |
| Tidewater Reach | mini | `lagoon` | The loft course. Almost nothing here can be reached along the floor, and every carry has a safe target and a short one. |
| Windmill Works | adventure | `works` | Gates, blades and a windmill, after dark. Timing — and a slower way round on the holes that would otherwise be one shot: the first is Knock It Through (v1.558.0, First Gear before it): two brick walls that a hard ball goes through and a soft one does not ("Bricks" in the mechanics table); The Dry Dock's green in a ring of water that a bell lets out ([Bells on mini golf](#bells-on-mini-golf)). The third is The Carousel: four blades in a round room that carry a ball round and set it down by the pin. The fourth is The Line, a belt across the way that is crossed like a river, and the last is a chute, a lip and a carry over the mill race (v1.149.0) — one path since v1.376.1: short is the race, long is sand round the back, and a 45° bank on the green turns the right weight in to the cup; the chute is a railless plank. |
| Pinball Parlour | adventure | `arcade` | A table, not a course, and a room round every table. Round pop bumpers that fire and rubber posts that do not, a plunger chute, slingshots that kick, ramps, flippers that fire and a hole in the table — one more piece on each hole than the last. The last, Multiball, makes three balls of one. |
| Clockwork Court | adventure | `clockwork` | The moment. One bar over a plank, two counter-rotating turntables, a double gate with a bell for each half, a clock face whose cup moves on with every tick (Round the Clock, v1.558.0, The Weir before it), and a clock lane with two weights to finish. The best six of the old Clockwork Court, The Belfry and The Millrace (v1.122.0). |
| Icehouse Yard | adventure | `icehouse` | Nothing stops. A putter runs eight and a half units on grass and thirty-two on ice. |
| Cinder Cone | adventure | `volcano` | Machinery on a mountainside: a vent that throws the ball over a lava lake, a belt running back at you, a pipe under the lake, a loop-the-loop, a vent in the floor of a hollow, and Caldera, which asks for all of it. The best six of the old Helter Skelter and Cinder Cone (v1.122.0). |
| Apogee Yard | adventure | `lunar` | The floor sits still and the ball does not: six holes at six gravities. Light takes distance away as a defence; heavy takes the air. |
| Every Way Up | adventure | `station` | Six holes on a space station: up walls, over a hump, up a helix, through the fans, and with a flying saucer. |
| Curio Hall | adventure | `stage` · `prism` · `dream` | The three Freeform courses folded into one (v1.354.0), and the one course whose scenery changes as you play: the music room (a record turning on its deck, a xylophone with the mallet across it), the hall of light (a prism that disperses the ball, a lighthouse beam in a mirrored room) and the water garden (a pipe beside an open edge, a bridge that halves its width twice). A bold line and a safe one on every hole. [Curio Hall](#curio-hall-three-halls-v13540). |
| Ashdown Park | long | `parkland` | The long game, on a hillside: bluffs, a crest, a cross-fall into a lake, and two round greens. No fence — the park carries on past the stakes. |
| Whinstone Links | long | `links` | No flat lies and no straight edges. The ground is the hazard, and on one hole it is a sandhill. |
| Dunmore Heath | long | `heath` | The long game again, shaped rather than furnished: crests, hollows, a punchbowl, a whorl, one dry ravine and a hillside you climb — and moorland water, a burn, a tarn and a pond. |
| Redstone Canyon | long | `canyon` | Ground that is missing, six ways, and since v1.130.0 really missing: every piece of the course stands on its own banded walls out of a canyon floor that is out of play. A wall across the drive, a ledge along the rim, a rim seven up over a mesa, a pinnacle tee, benches to climb, and a temple to go round. |
| Hoodoo Bend | long | `hoodoo` | [Trick shots](#hoodoo-bend). Six holes among rock spires nothing flies, each built round one shot that is not a straight one: a fade, a draw, backspin, a bank off a slab, one bend each way, and a drive round either side of a tower. |
| Bellwater | long | `mere` | [Bells](#bellwater). Six short holes round a ruined abbey in a lake. The ball rings a bronze bell and the hole changes: a gate drops, the lake drains, or a way in shuts. |
| Chain Reaction | mini | `playroom` | [Machines](#chain-reaction). Six holes of giant toys on a playroom floor. The ball knocks over a domino and the row sets off a bridge, a door, a seesaw, a music box or a cannon. |
| Coral Keys | long | `lagoon` | One big island a hole (two on the par five), with the sea let into it as a cove, a bay or the lagoon inside a crescent, and every hole a choice between the carry and the way round: a tee on a rock in the sea and the mouth of a cove to the flag (v1.581.0), a shelf of turf above the beach, a key in the crook of a crescent, a lagoon between two islands, a Cape-style slanting shore, and a clifftop green round a point, where since v1.620.0 a surf wave in the bay carries the drive. Tees stand on headlands 2.6 up. `island`, `cliff` (with `sheer` for a sea cliff, render.addPad) and `lay` in courses.js; bays are dips in the disc's outline (`wave.bays`, physics.padRadius); the shallows are `render.addShelf`. Built to `tools/human-check.mjs` rather than to the perfect bot, which had scored the first version (a string of small keys) ten under while people found it too hard. **Sculpted greens (v1.510.0):** Landfall is a turtleback, The Shelf has a swale across the middle, The Atoll a hump with the pin in front of it (a par 3 since v1.594.0), Two Ways Home an amphitheatre bank, The Cape a false front and Round the Point a saddle. The greens are a third to a half bigger, and four landings have a dune where the drive finishes. The human bot went from 20.1 to 21.2 against par 24. |
| Alpenglow Pass | long | `alpine` | A mountainside: off granite crags, up a pasture to a shelf under a snow-capped cliff band, down a valley over the glacier stream twice, across a tarn under a waterfall, along a ridge with the drop down one side, and down to the chalet. Firs, a chairlift, cairns, and peaks round every hole. |
| Emberwood Vale | long | `autumn` | The park in October and the longest course: three par fives. Two fairways round a spinney, a hundred-unit avenue with a burn where two good shots finish, a dell with a brook in it, a switchback round two woods, a mill pond to bite off, and a drive over a lake from the top of the hill. |
| Lyngvik Links | long | `nordic` | Six holes on **one** piece of Scandinavian links, side by side up and down four strips: you see the other holes, their flags and the white clubhouse from every tee, and a wild drive finishes on a neighbouring fairway rather than out of bounds. Golden fescue on the mounds between the holes. |
| Blossom Brook | long | `spring` | The park in April under cherry blossom: two brooks to stop short of and carry, a par five up four terraces, a green on a peninsula, a long downhill slide into a pond, a par five zigzagging between two lakes, and a green in a bowl of mounds. |
| Hakone Peaks | long | `hakone` | Six oversized, non-straight Japanese volcanic highland holes across dark basalt cliffs, deep caldera lakes, cedar and crimson-maple forests, waterfalls and mountain shrines — every hole with multiple routes: twin passes round a central peak, a caldera crescent vs volcanic island, a canyon carry vs a curved bridge, a climbing switchback with a west ridge trail, an L-shaped dogleg over a basalt spur, and a three-way amphitheatre climbing to a sacred summit bowl. |
| Real courses | long | `sveg` and `nordic` | [Svegs GK and Tyresö Golf](#home-turf-real-holes-v13990) follow the Driving Range. Tyresö has a front nine and a back nine. |

### Fourteen courses, from eighteen (v1.122.0)

There were eighteen until v1.122.0, and three sets of them were teaching the
same lesson. Quarry Ridge and Highland Steps were both height — ground missing
and ground in the way. Clockwork Court, The Belfry and The Millrace were all
timing, and fourteen of their eighteen holes were a straight lane with one
machine across it that the hole lab found no ace on, or only a fluke. Helter
Skelter and Cinder Cone were built from the same four machines. Each set is one
course now, made of its best six holes, judged by the rules in [`golf/README.md`
→ "Designing a hole"](../golf/README.md#designing-a-hole) and measured with the
hole lab: a hole stayed if it had a shape as well as an idea — a corner, a
choice of doors, two roads — and went if it was a lane with an X in the middle,
or a hole whose ace was the putt at the flag. The long game was left at five.

| Course now | Kept | Gone |
| --- | --- | --- |
| Quarry Ridge | The Backboard, The Drop, Switchback, The Spoil Tip, The Ledge, The Cannon | Step Up, Halfpipe, Stairway, The Gorge, Two Roads, Crown |
| Clockwork Court | Pendulum, The Balance Beam, The Great Wheel, Round the Clock, Upside Down, Midnight | The Weir, Escapement, The Gearbox, The Cogs, Ratchet, Headrace, Two Planks, The Undershot, The Tailrace, Half Time, Rounds, The Tenor, Full Circle |
| Cinder Cone | Eruption (v1.590.0, where The Springboard stood), The Cone (v1.150.0, where The Ash Slide stood), Little Planet (v1.535.0, where The Tube stood), The Dragon (v1.592.0, where Loop the Loop stood), Cooling Lake, Caldera | Crosstown, Bounce Alley, The Gravitron, Fumarole, Lava Tube, The Scree |

The merged courses keep the ids `quarry`, `clockwork` and `cinder`, so a
record set there before is a record for a different six holes, the same as
after any rebuild. `highland`, `millrace`, `belfry` and `skelter` are gone from
the picker; their themes stay in `themes.js`, because the hole editor offers
every theme to a hole of your own. The write-ups of the holes that went are
left below where they explain something still in the code — The Belfry's
Rounds is why the shutters' spacing rule exists — and are marked as gone.

**Seaside Green was rebuilt in v1.284.0** on the owner's word: "classic mini
golf design with increasing difficulty", and "I don't want a slant on the
floor, they should be flat". Every floor on it is level, so everything that
turns a ball is something the player can see from the tee — a rail, an angle,
a door, a curve, the edge of the sea. The holes are the ones seaside putting
courses have had for a century (and the standardised competition lanes still
are), in the order a person meets them. Nothing on the course moves but the
ball, which is what the classic shelf promises.

| Hole | What to read | The safe way | The ace (hole lab, coarse) |
| --- | --- | --- | --- |
| Sea Legs | a deck that turns left round one big round corner (rebuilt v1.540.0: it was a straight lane with a plain block on the line) | up into the corner, then across | up the lane, riding the round rail to the pin (0.35%; the bot with hands 1.57, was 1.21) |
| The Whale | an L of quay round a corner of the harbour, and a whale asleep across it, on the line to the pin: her back is a hump with a shallow groove along it (`WHALE`, rebuilt v1.563.0; she was flat and dived) | round the two legs | up over her back, straight, at the weight that stops in the hollow round the pin (13 of 104 round that line) |
| The Hairpin | a divider up the middle and a semicircular end: one curved rail | up, round with a putt short of the curve, then down | the mallet up the left rail, riding the whole curve and back down to the pin (0.26%) |
| The Lighthouse | a high striker in a lighthouse (`LAMP`, `hole.striker`, v1.600.0; it was a door through the foot of the tower): the harder the ball goes in at the door the higher it climbs, and the gold band is the weight that wins | round the tower on the right, then back across; or a soft one that falls out of the window on to the green | in at the door at about 0.68 of a swing (0.65 to 0.72): the lamp comes on and the slide takes it to the cup. Harder is out through the roof |
| The Quay Lift | the tee up on the quay, the pin down on the pontoon, and a deck on cables between them that goes down with the ball and leans it off (v1.565.0, in place of Island Green) | on to the deck, then a putt from where it let you off | off the yellow bar and back, so the ball lies at the back of the deck and runs all the way to the flag |
| The Jetty | a drawbridge going up and down on its own clock, a near stage, a plank and a round stage with no backboard (`JT`, `pad.leaf`, v1.600.0; it was three planks and two bollards) | over the bridge while it lies flat, along the plank, par four | off the leaf on its way up, or down, at about 0.8 of a swing: over the near stage and down by the pin. There is about a second in every five for it |

**The lighthouse** is the seaside course's windmill: `courses.lighthouse` is an
`aperture` of white stone (kind `lighthouse`), and the striped tower is
scenery the renderer stands on it over the door (`render.addTower`, off
`tower` on the first wall). **Round segments** are `pad.round` written by the
hole (`rounded()` beside the course): the hairpin's end, the island's back, the
jetty's stage. A stage whose round edge sits in a `gaps` rectangle has no rail
on it at all, which is how the jetty's has no backboard.

The holes that went: a bounce hole with a baffle (the old Sea Legs), a slipway
round a corner (The Bend), Harbour Gate's slow gate, Low Tide's inlet, the
Horseshoe that leaned at the sea wall, and a jetty whose far green leaned to
the pin. Three of the six had a tilted floor, which a player cannot read from
the tee.

Seaside and Quarry are where the plan does the work rather than the furniture.
**The Jetty** was railless planks over the shallows with turns in them (a
drawbridge since v1.600.0), and **The Ledge** was the same idea in a quarry — two metres of road with two
right angles in it, every edge a brink but the outside of the first corner —
and the hole lab found no ace on it at all. Since v1.126.0 it is a `road`: a
straight up the hole and a quarter-turn round to the left with no corner
anywhere along it, the turn banked on the outside like a velodrome with a bare
lip over the quarry pool, a kerb along the whole inside, and the green on a
pillar of its own hanging off the end of the bend, a brink all round. The
weight is the shot, and the three weights do three things: soft (anything the
putter has) climbs the bank, comes back down into the gutter and leaves a putt;
the mallet at about three fifths rides the bank round and is turned on to the
pin; too firm is quicker than the bank can turn and goes straight on over the
lip. The putt at the flag is across the crook of the bend, over the pool.

The rest of Quarry was three straight lanes with one thing in the middle, and
v1.82.0 gave each a second way. (Step Up and Halfpipe went in v1.122.0, when
Quarry and Highland became one course.) **Step Up** has two ramps to one shelf — a long
gentle one on the left, a short steep one on the right that only a firm hit
gets over — and a pool between them at the foot of the face, which is where
the line at the flag goes. **The Drop** keeps the drop off the front of the
pillar over the pool and a stair of planks down its east side, and since
v1.281.0 the ground below does the rest: the green's far west corner is banked
like a quarter of a velodrome and carries a drop sent up the west side round
on to the pin along the back, a grassed spoil heap in the middle stands on the
line at the flag, and the stair's landing has a curved stone board that turns
a ball coming down the steps up the green. The stair is a stair rather
than a sloped chute for a reason worth knowing: a rail is a level box as tall
as the highest ground it guards, so the sides of a chute falling two units are
one blank wall the height of the pillar. **The Cannon**'s green runs off to the
right with the pin round under a curved rail at its far end — a unit past
where the ramp fired straight at the flag dropped — so the ramp only gets you
over and the rail brings you in, and a putter-wide plank across the gap is the
other way. Since v1.282.0 a tower crane stands over the gap with a block of
stone on its hook, run back and forth along the jib on a sine: it hangs at the
height a cannon shot crosses the gap, so the ramp is a matter of timing as well
as pace, and a putt along the plank goes under it (`load`, drawn by
`render.addLoad`).

Tidewater and Highland are why the bag has more than two clubs. Every hole on
Tidewater is built round the one thing a chip can do that a putt cannot —
leave the ground — and each asks for it differently, with a safe target and a
short one: **The Lazy River**
(v1.576.0, in place of Stepping Stones; the numbers are `LAZY`) carries a putt round two
bends and past an island to the green, on whichever side of the stream it went in, and
the pin is by the left bank;
**Catch the Wave** (v1.561.0, in place of Short Side) is a beach that no putt
gets up and a wave every four seconds that takes the ball to the top: stop it
in line with the flag, which is across the beach from the jetty, and wait; **The Letterbox** puts the
pin indoors, in a boathouse across the bay with two ways in — post it through
the round window in the front (`porthole`, v1.536.0; a slot before) from the tee, where a miss is in the water, or land on the
jetty and putt in by the front door, which costs a stroke; **Tabletop** is a
round table whose middle turns with the pin at its axle, lawn all round it and a ramp up the
front (`TABLE`; it had a dip round the pin until v1.563.0); **Ducks and Drakes** is
skipping a stone, with the ball as the stone: a putt down a slipway comes on to
the bay low and fast and skips over it to a beach and the green (`DUCK`,
"Skimming" in the mechanics table, v1.563.0). It was a wedge over two rubber
stones before (2/10). And then
**Fire!**: a putt up the dock rolls into a ship's cannon, which swings from side
to side until the player taps the screen, and the ball flies on to the deck of a
pirate ship (`GUN`, "Cannon" in the mechanics table, v1.599.0). It was **Under
the Boardwalk** before, three waves of ground across a lane (3/10, "Unclear").

Highland turned the same screw with ground instead of water; The Backboard
and Over the Top (The Spoil Tip since v1.283.0) are on Quarry Ridge now, and the other four went in v1.122.0.
**Stairway** is
four flights with no ramp that climb round a pool — east, north, west — with
the pin on the top landing right over the tee: a chip per riser, a corner cut,
or one lob up two steps at once. **Over the Top** was a wall nothing goes round
and one club goes over, straight, then slanted, then curved; in v1.283.0 it was
rebuilt from the ground up as **The Spoil Tip**, a heap of spoil cut into three
terraces on stone risers no putt climbs, with the pin on the top one — chip
straight onto the top, or climb it a step at a time. **Crown** runs a
ramp up to a shoulder that stops short of the summit, and the last step up is
yours to fly. The other three keep a flat answer on purpose, because a course
where every shot is the same shot is not varied, it is uniform: **The
Backboard** bricks up the front door and puts a curved bank round the back of
the cup that hands a ball sent past the end of the wall back to the pin (rebuilt
in v1.127.0, below); **Two Roads** is a long low road up the west under a beam
or a high shelf up the east you chip onto, with a burn between them; and **The
Gorge** is narrow on the left and wide on the right, under the pin, so you can
carry the narrow side and putt across or fly the whole width at the flag.

**The Backboard** (Quarry Ridge's first hole) was rebuilt in v1.127.0 on the
owner's "a good concept that is lacking in execution", and with nothing square
left in it. It is one rounded table rather than a tee box butted into a green,
so there is no join to have a corner in: the near corners are rounded and the
far end is a half circle. The door is a crescent of brick round the front of
the cup, finished round at both ends, which closes every putt at the flag. The
backboard is the half circle: the green rises from a unit and a half out from
the cup to six tenths at the edge on a ring centred on the cup, so whatever
slows to a stop on it rolls back down at the pin, and a stone board stands
round its far side. From the north-east round to the east there is no board and
down the whole east side no rail — the quarry edge. So the near end of the door
is the bold way, up the edge side and firm enough to climb the bank, and too
firm goes over the lip for a stroke; the far end is the safe way, round the
walled side and soft, where the bank stops short and leaves a putt back round
the door. The bank used to run the whole half circle, and the far end was a
free ace off the west rail. Full sweep: 0.075% in three thin windows before,
0.350% (tutorial) after, the widest window one weight for every line from
straight up the table at 88% of the mallet to twenty-six degrees out at half.

Until v1.82.0 fourteen of those eighteen holes were a lane pointed straight at
the flag with one thing across it, three of Tidewater's were seven units long
and a single pitch, and the bot aced Under the Boardwalk, a par 4, off the tee
— which is what [The order the holes are in](#the-order-the-holes-are-in) means
by a lane with an X in the middle.

Which holes are which is not a matter of taste in the tests: the ones that must
be flown carry `needsLoft: true` and are replayed by the bot with the lofted
clubs taken away (see [Tests](#tests)).

The crazy courses each own one mechanism and the difference between them
is what the mechanism is *for*. (There were five until v1.122.0. The Millrace
and The Belfry below are holes on Clockwork Court now — Three Against Two
and Change Ringing, both gone since — and the rest of their holes, The Weir, Full Flow, Two
Planks, The Undershot and Rounds among them, are gone.) Windmill Works asks you to find the gap;
Clockwork Court asks you to find the moment. Pinball Parlour asks for neither —
the obstacles there are not between you and the cup, they *are* the route, which
is why it is the one course built out of things that give the ball pace rather
than only taking it away. **The Slingshots** is the clearest case since v1.134.0:
the pin is beside the tee behind a wall up the middle of the table, and the way
to it is away from it — a firm putt up into a slingshot at the far end, which
fires it back round the end of the wall and down to the pin. (v1.541.0 had four
of them in a chain up the table; the owner: "I think this is worse", so the old
table came back in v1.560.0.) **The Flippers**
is real pinball since v1.562.0: the putt is the plunger, up the lane and round
the top, the table runs down towards you (`pad.tilt`, a pull on a pad that is
drawn flat), and the bats fire when the player taps ("Tap to flip" in the
mechanics table). The pin stands in a dish inside a rubber horseshoe that opens
towards the bats. A ball that gets past them rolls back to the plunger, so a
miss costs a stroke and nothing more.

**Slingshots and firing bats** (v1.134.0) are the two pieces that made those
holes. `slingshot(a, b, c)` is a triangle of rubber, `a`–`b` the face with a
kicker behind it: met at more than `CONFIG.SLING.trip` it fires the ball back
off its face at `kick` or `give` of what it brought, whichever is more
(physics.collideWalls) — the pop bumper's rule along a line — and rolled along,
it is a rail. Its other two sides are plain rubber so nothing gets in behind the
face, and the renderer and minimap draw the three as one piece off the face's
`tri`. A flipper with `snap` (physics.snapAt) moves the way a real one does: at
rest most of its beat, up through its arc in a tenth of it at a constant rate,
held, and eased back down. Off a sine a bat pushed a ball at whatever pace it
happened to be turning at, which was never much; off a snap, the tip on the way
up is moving faster than a full putt, and the ball leaves with that. A ball that
stops anywhere a firing bat sweeps is not at rest (`physics.inSweep`): it waits
to be flipped, rather than lying in the bat's path to be swept through.

**The posts went round in v1.126.0**, and three of every four started firing.
`bumper` is a pop bumper now (`physics.popBumper`): a circle rather than a box,
that hands the ball back at `CONFIG.BUMPER.give` of the speed it arrived with or
at `kick`, whichever is more — so a ball that reaches one at all leaves it at a
pace of its own, and it lights and rings as it does (`render.bumped`,
`audio.pop`). `post` is the same circle with no coil, a rubber ring that gives
back a rail's share, and it is what stands in front of the bumpers: a kick on
the line from the tee made every glancing putt an ace at any weight. The course
runs in order of what it adds — Eight Ball (a pool table, v1.556.0: a rack on the line to the pin, which stands in a corner pocket behind the eight; the ace goes off the side rail past the rack and pots both. The bot with hands 1.86. Rollover Lane before it), The Slingshots
(kickers), Skee-Ball (v1.586.0: up a hump, through the air and on to a board with a raised ring
round the cup; Drop Targets before it), Magna Save (a magnet strip round a drain, v1.294.0, replacing Two Ramps),
The Flippers (bats that fire) and Multiball (a lamp that makes three balls of one) — and every table stands in a room of its own: cabinets, claw machines,
jukeboxes, fruit machines, a skyline behind Drop Targets (until v1.586.0), and the hole's name in
neon over the far end (`courses.arcadeRoom`).

The Millrace asks a fourth question, and it is not about the machine at all —
it is about the price of getting it wrong. Every obstacle on the other three
courses stands on a floor, so a mistimed shot is a bounce: you lose position and
walk after the ball. Here the river runs through every hole, under the crossing
or along the lane or round the outside of the bend, and a mistimed shot is a
stroke and the same shot again. That one change is what makes laying up a real
option on a timing course for the first time. **Two Planks** is the clearest
statement of it: two crossings and one gate for both of them, covering the west
one at one end of its travel and the east one at the other. A sine dwells at the
ends and crosses the middle at speed, so the gate rests on one plank, hurries
over the water, and rests on the other — the hole can never be shut, and the
moment when both crossings are open is a moment rather than a state. **The Undershot** is the opposite — one plank, one wheel longer than
the plank is wide, and no dry way round it at all; it shuts the crossing for
only about a second and a half of each seven-second turn, and the wheel sweeps a
ball off the plank as readily as it stops one — and **Upside Down** (v1.284.0,
replacing Full Flow's plank and bank) turns the case over: up the back wall and
out along the ceiling to a pin hanging from it ([Gravity tiles](#gravity-tiles)).

The Belfry asks the fifth question, and it is the only one that cannot be
answered by looking at one machine: **every hole on it has two of them, geared
to each other.** Two gates where the far one runs at half the rate of the near
one; two bells at three against two, with a corner between them to fix how long
the ball takes to get from one to the other; a small bell at four to one in
front of the slowest blade in the file; a door on each side of a wall with a
different clock behind each. Every individual obstacle there is an easy one —
none of them can shut a hole and most leave more than a metre — and the
difficulty is entirely in arriving at the second one having set off at the right
moment for the first.

**Rounds** is the hole that idea was worth building for. Four shutters across a
boarded floor, each a quarter of a cycle behind the one before it, so the open
side travels away from the tee at a fixed rate — and they are *not* evenly
spaced, because a ball is not a metronome. It is slowing down the whole way, so
the wave can only be ridden if the gaps shrink to match: a ball's speed decays
by `e^(-k·d)` over a distance `d`, so each gap is `e^(-kT)` of the one before it
for a quarter-cycle `T`, which here is 0.70 — four units, then 2.8, then 1.94.
The floor is planks for the same reason. On grass `k` is 1.2 per unit and the
gaps would more than halve each time; on boards it is 0.6 and the spacing comes
out at something you can see from the tee and read as a wave. About two fifths
of every cycle is a departure that rides it clean to the cup; the rest is a
bounce off the first shutter and no other punishment at all.

### Half Moon Park: the half moon (v1.324.0)

The owner: "There is a classic mini golf design where you have a half circle
in the top at an incline so you have to gauge the power of your stroke so that
the ball falls off the half circle to fall down in a hole. And the hole is
protected so you can't go straight. Do a classic mini golf course in this
style." So every hole on Half Moon Park is that hole: a **half moon** — a
ramp of felt rising away from the cup, its far end a semicircle with a kerb
round it — and the cup at its foot (or, on the first hole since v1.370.0, on
a landing part of the way up it) behind a **crescent** of brick that closes
every line from the tee. A ball sent up beside the brick climbs, meets the
curve, rides round it, and when it has lost its pace falls off and rolls back
down. Too soft comes straight back down the side it went up; right drops off
the top of the curve on to the cup; too firm rides all the way round and down
the far side.

It is the one classic course with a slope on its floor, which the classic rule
("I don't want a slant on the floor") would otherwise forbid. It is allowed
here because the slope is the owner's design and because it is *visible*,
which is what the rule was about: the kerbs climb with the ramp, the slab's
concrete face grows under it, and a white line is painted across its foot.

| Hole | What to read | The safe way | The ace (hole lab, full sweep) |
| --- | --- | --- | --- |
| The Half-Pipe | a skatepark half-pipe of planks between two grass platforms (`HALF`, dressed by `hole.skate`, `render-machines.addSkate`; v1.599.0, in place of Half Moon): dropped in off one, up the other side, and the pin is on the platform there. The sides bend every line across them, so the putt is not at the flag, and a soft one swings back and weaves down the pipe. The trough is `trough` with `a` below zero, run on past both ends so it is the same all the way | a soft one to the floor of the pipe, then a putt straight up at the flag | off the tee at about two thirds of a swing, aimed at the flag's foot (about 1.7 in 100) |
| The Ferry | a boat on the lake that lies two seconds at the quay, crosses and comes back (v1.552.0, in place of The Bay): its deck falls to a rail along the left, which stops where the green begins, so a ball aboard gets off there | anywhere on the deck and a putt from the far side of the green | just aboard, on the white line, while the boat lies at the quay |
| The Raft | the cup on a round raft afloat on the lake, inside a float in red and white with a gap at the far side (v1.552.0, in place of The Bowl); it dips where the ball comes on and rocks | on to the raft, wait for it to lie still, a putt | softly on by the plank and the rocking rolls it across the cup, or hard past the float's end off the ring |
| The Mole Hole | two lawns with a pond between and no bridge, and four molehills that are one burrow (`hole.mole`; v1.561.0, in place of The Gateway, a wall and a gate): a ball that goes down any hill comes up at the one the mole is looking out of | down the hill in front of the tee at any time but when he is back at it, then a putt, or down another | down it so that he is at the far hill beside the flag when the ball comes up, at half to three quarters of a putt; it comes out at the pace it went in. The bot with hands 1.71 |
| The Bowling Green | no moon (v1.556.0; The Terrace before it, a steep way and a long way round a flowerbed): a green with a round end, and five heavy bowls (`hole.loose`) lying round the front of the pin closer together than a ball is wide | knock the head about, then putt through what it opened | the white bowl in the middle is the light one: struck full at four fifths of the mallet or more it runs on past the cup and the ball follows it in. The bot with hands 1.71 |
| Over the Top | a tee box, a wide green and a tall moon — with no kerb round its top and the park's boating lake behind it, rowing boats out on it and two at a landing stage; the horseshoe open only up the slope (eased v1.365.0, the owner: "way too hard … water have to be justified more in the background … like a park") | soft up one side, back down to the brick, a putt | up beside the brick at most of a swing, firm enough to ride the curve and drop back through the mouth, not so firm it goes over the top into the lake (0.26%; the bot with hands 2.7, a splash every six rounds — it was 3.8) |

**How it is built.** `moon(x, z, w, d, rise, dir)` beside the course is a pad
tilted `rise` over its depth, climbing `dir` ('n', 's', 'e' or 'w'), with
`pad.round` on both far corners at half its width — so the curve is the
rounded-corner kerb every fenced hole already has, and nothing new in the
physics. `guard(cx, cz, open, gap, r)` is an `arc` of brick drawn whole
(`drawn: 'mill'`), open `gap` radians towards `open`. Two fields on the pad
are only for the eye:

- **`kerbs`** — a tilted pad's rails are level boxes as tall as the
  highest ground they guard (`railFor`), which up the side of a ramp is a
  wall a unit high at the foot with a step where it meets the flat lane. So
  (on every plain tilted pad since v1.543.0; `kerbs: 'level'` keeps the box)
  `courses.kerbTop` hands the rail (and the curve, through
  `cornerRails`) the pad's plane as `slope`, and `render.addWall`/`addBend`
  lay the top of the kerb along it (`slopeTop`). The physics boxes are not
  touched.
- **`moon`** — the way it climbs, which `render.addMoonLine` reads to paint
  the line across its foot.

The theme is `park`: a lawn floor, white kerbs, the concrete face the slab is
cast in, and a live world (`life.js → park`) of limes, a bandstand ahead of
the tee, flower beds, benches, lamps, a hedge or two, and a pale half moon in
the afternoon sky.

Measuring it: the hole lab's share is the **mallet's** (README → "The hole
lab"), which is about twice a share taken over the whole bag, and the first
draft of the opener read 1.7% — a giveaway — with the cup 1.3 short of the
moon and a 0.9 rise. Narrowing the crescent did nothing to that (the aces
come down from straight up the slope, not past the brick's ends); moving the
cup to 1.7 short and the rise to 0.8 took it to 0.75%. The card was then put in
the order the lab measured, which is not the order it was drawn in.

### Walls you go through, and bats that stop

Every wall in this file was solid from its base to its top for a long time, and
every obstacle was therefore something to go *round*, over, or under
(`beam`). An **aperture** is the fourth thing: a wall you go **through**, at a
place somebody chose. It is four walls and no new physics — jambs either side
of the opening, a sill under it, a lintel over it — with each piece left out
when it would have no size, so one function writes all of these:

| | `sill` | `head` | What it plays like |
| --- | --- | --- | --- |
| a doorway | 0 | below `h` | A putt through it and nothing else. A line, and no help with the weight. |
| a letterbox | above the ball | `h` | Nothing on the ground gets through; the club is chosen by how high the slot is. |
| a window | above the ball | below `h` | A hoop you shoot through by any other name. Too low hits the sill, too high hits the lintel: a weight rather than a line. |
| a portcullis | — | — | `gap: 0`, and it is a wall again. |

The window is the only obstacle in the game a rolling ball cannot pass and a
lofted one can — the exact inverse of `beam`, which is the only one the other
way round. **Jackpot** put a doorway and a window in the same wall until
v1.126.0, when it became a curved vault round the pin, open at the back, with a
pipe mouth low on the left that came out over the pin from the top of the dome
(a snail shell since v1.541.0, and the pipe is still there) — a hole in the table, which is the most pinball thing there is.

A doorway always gets a lintel, and that is not decoration. Without one it is
two blocks with a gap between them — which is what the older holes wrote by
hand — and from the tee that reads as a hole in the fence rather than as a way
through.

A **flipper** is a bat that sweeps between two angles and *stops at each of
them*, which is the whole of what separates it from a blade. A spinner is
always coming round again, so the shot at one is a gap in a cycle and the skill
is counting. A bat rests, sweeps and rests, so the shot is a moment and the
skill is seeing it coming. The two feel nothing alike to play even though they
are the same rotated box, and `wallBox` gains four lines for it: the yaw runs on
a cosine between the ends, and `spin` is set to the *rate* of that rather than
to zero, so the ball gets the same shove off a moving bat that it gets off a
blade. A bat that swept through a ball without hitting it would look exactly
like this and play like a wall.

Both are authored the way everything else in `courses.js` is —
`aperture(x, z, w, d, { gap, at, sill, head })`, `flipper(cx, cz, len, { rest,
arc, speed, hinge, snap })` — and the one number to watch is `gap` against the jambs, since
a wall may not be thinner than 0.24 anywhere.

`flipper()` is a nicer way to say it, not the only way: `wall()` takes `swing`
as an option beside `move` and `spin`, because all three are things the solver
reads off a wall and a hole written longhand — by the editor's export, say —
has to be able to say any of them. It could say two, which is how a flipper
survived being loaded into the editor and came back a plank.

**Sails** are the fourth (v1.93.0), and the first motion in the upright plane:
`mill(x, z, w, { gap, speed })` writes a windmill — brick wings across the
lane with a door between them, and four sails turning in front of the door on
a hub high enough that a sail pointing straight down clears the floor and not
the ball. Only that sail can reach the ground, so the box the ball meets
(`physics.millSail`) is the foot of whichever sail is nearest straight down: a
sail's width across, centred on its tip, starting at the tip. A sail down
shuts the door; a quarter turn later there is daylight under two of them. The
wall itself is the whole disc the sails turn in, which is what every reject
and overlap test sees, and `collideWalls` reads the sail's height off the box
rather than off the wall. The renderer turns its sails by the same angle off
straight down (`addSails`), so the tip the eye follows is the tip the ball
meets, and it stands a tarred tower over the doorway with the hub on it. The
Mill on Windmill Works is the one — for eighty releases the course named
after windmills had a blade on a stick and a model windmill beside the lane.
Since v1.374.0 (the owner: "you should ace it if you can go straight and not
hit the windmill. Remove the incline as well") the lawn is flat and the pin
straight through the door, so a putt at the flag timed between two sails
drops — the one drawn hole that keeps that by design, and off `tests.html`'s
CLOCKED list. The house is as wide as the sails' sweep (4.4), standing in a
waist of the lane with rails either side; the door narrower (1.0) and the
sails broader (0.7), so it is the moment that matters: 0.19% of the sweep,
the bot with hands 1.83 (it was 7.5, one round in six never holed).

### The order the holes are in

Two rules, and both are about the list rather than about any hole on it.

**A course gets harder as you play it.** Hole one introduces something, the
middle of the card develops it and the sixth asks for all of it at once, so a
course is a climb rather than six variations on a theme. Seaside Green is the
plainest statement of it: a lane with a rail across the far corner of it, then a
corner with a slipway beyond it, then a bar of beach and a slow gate, then
water, then a horseshoe you play round rather than at, and finally a plank over
the sea with a bend in the middle of it. Each of those is a different *kind* of
trouble as well as more of it: an angle that does the turning for you, ground
that does it, a thing that moves, a hazard that costs you a stroke, a hole that
is not aimed at the flag, and a hole with nothing to bounce off at all.

The same climb runs across a group. The three mini courses are in order of how
much they ask for and so are the crazy, the adventure and the long ones, which
is what `G3.COURSES` is ordered by and what `nextCourseId` hands you at the end
of a round.

Because the order carries meaning, moving a hole is a change to the course and
not a tidy-up. Nothing else depends on it — a hole's ground is seeded from its
own *name* (`nameSeed`), so reordering a card cannot reshape a single hump.

**A hole is not the hole beside it.** Ninety holes on one list is
ninety chances to write the same corridor again, and the escape is the plan
rather than the furniture. Before the pass that broke this up, forty-eight of
the sixty holes then on the card were a rectangle running north with the tee at
one end and the cup at the other, and the only thing that made one different
from the next was what sat in the middle of it. A hole that
turns, a hole played round a block of ground that is not there, a road with a
corner in it, a hole with two ways to the green and a reason to pick one — those
read as different courses from the tee in a way that a second windmill never
will. If a new hole's plan can be described as "a lane with an X in the middle",
it needs a different X *and* a different lane.

### The hole lab

Pocket Links measured its cards first ([`golf/README.md` → "Designing a
hole"](../golf/README.md#designing-a-hole)), and the measure came across whole.
`hole-lab.html?course=<id>` and `tools/hole-lab.mjs` sweep every line and every
weight from the tee — every half degree and every fiftieth of a full swing, out
of every club the hole hands out, at four moments of the slowest beat on a hole
that moves — and report three things: how much of the sweep is an ace and in
how many windows, whether a putt struck straight at the flag drops, and the
caddie's card. The page draws the hole's own plan (`minimap.render`) with the
aces traced over it in green and the shots at the flag in red, amber for a
lofted club, faint where the ball is in the air; it sweeps at 1° and 25 weights
on the machine's cores (`&fine=1` for the full one, `&quick=1` for the plan and
the shots at the flag alone). The tool deals the full sweep across the cores
and prints it. Both run `js/lab.js`, which is pure, and both step the roll a
60 Hz frame at a time — the roll a player gets — rather than at `SIM_DT`.

The numbers mean what Pocket Links found them to mean, and `lab.verdict` holds
the bands: an ace over 1% of the sweep is the hole giving it away, under 0.03%
is a fluke and the hole is played in stages whether it means to be or not, and
between them a tutorial hole runs 0.3–0.9%, a skill hole 0.1–0.3% and a closer
0.05–0.15%. The share is the best club's, because a player picks one.

**A putt struck straight at the flag may drop.** Until v1.540.0 `tests.html`
held the still holes to "it never does", and holes passed it with a box or a post
on the line. The owner wanted those gone, so the lab reports the straight putt
and nothing requires it to miss (CLAUDE.md → "Designing a hole"). What the suite
holds instead is that no mini hole has a plain box standing loose in it.

What the first sweep found (v1.105.0), over the seventy-eight drawn holes:

- **Twenty-two were aced by a putt at the flag**, seventeen of them with no
  timing in it at all. Twelve were rebuilt to the rule, each swept again so the
  bold line is still there: The Draught and The Sluice; The Ash
  Slide and Caldera; The Springboard; The Jetty; The Drop and The Cannon; The
  Mill; Plunger Lane; Pendulum. The rest were rebuilt or retired since (First Gear the
  last, v1.278.0).
- **The Sluice gave two shots in a hundred away.** Its belt is a governor —
  whatever pace a ball brings, it leaves at the belt's — and the grass at the
  end took that pace off at one spot, which was where the pin was. 0.32% now.
- **A back rail close behind a pin is a funnel** (The Line, v1.385.0). A
  firm ball that runs past meets the rail and comes straight back down its
  own line into the cup, so a whole fan of overhit lines is an ace and the
  lab's window sits at full weight. Open the back (`gaps`) or move the pin
  well off it; then the ace wants a judged weight.
- **Caldera's only ace was the shot the hole says not to play**, the vent flown
  straight across the crater. It had none after this, and in v1.126.0 the
  block came out again, the pin moved out of reach of the vent and the tube
  became the ace (0.208%, skill; see [Cinder Cone](#cinder-cone)).
- **Three fixes did all twelve.** A block on the line, where a wall gives the
  bold line its bank (the ice store, the ash, the crater). A lean, with the pin
  moved off the line, where the obstacle is a door or a plank the bold line has
  to go *through* — The Mill, The Jetty: the line is the one it always was, and
  the ground does the turning. And a bank to turn it (The Springboard, The
  Drop, Pendulum).
- **A lean across a seam is a lip.** Two pads meet without a step only where a
  fall runs across the seam between them, so a green that leans sideways past a
  plank or a door trips the ball where they meet — the audit's `bare-step`,
  which the first Mill had. The Mill's whole lawn leaned after this, both
  halves together (flat again since v1.374.0, with the pin straight through
  the door by the owner's word); The Jetty's far green turns about the middle of the last plank and
  leans only a fiftieth, which keeps the lip under the audit's two hundredths;
  Pendulum's plank is too narrow for either and has a bank at its end instead.
- **A launch pad leaves the ball's heading alone.** It throws the ball up and
  hands it back travelling as it was, so with the tee, the pad and the pin in a
  row every ace through the pad is a straight line from the tee. And the bot in
  `tests.html` only solves a pad hole when the line from the tee to the cup
  goes through the pad, because that is where its fan of shots starts — move
  the pad off the line and the suite's proof breaks before the straight putt
  does. The Springboard got round it with a wider lane and the kicker; Bounce
  Alley, The Gravitron, Fumarole and Apogee did not, and they were the open half
  of the list (the first three went with their courses in v1.122.0; Apogee was
  rebuilt in v1.146.0 with the pad off the line and a gravity well to bend the
  flight, and the bot finds it). Blowhole was rebuilt round a hollow instead (see
  [Cinder Cone](#cinder-cone)): the sides of the hollow bend the line on the
  way to the vent, so the putt at the flag lands wide and the ace is aimed off
  it.
- **A rock may not stand on a green** was the suite's rule then, and every
  drawn hole is green, so the blocks on the line were boxes. Since v1.147.0 the
  rule is the long game's only (a tree from a `treeline` on a green somebody
  else inlaid is a mistake; a stone put on a drawn hole's line is furniture),
  so a new block can be a `crag`, a `tree` or a `meteor`.

The twelve, before and after, from the coarse sweep (`--coarse`, 1° and 25
weights) so both columns are the same measure:

| Hole | Ace before | Putt at the flag | Ace after | Putt at the flag | Caddie |
| --- | --- | --- | --- | --- | --- |
| The Draught | 0.678% tutorial | drops | 0.522% tutorial | never | 1 → 1 |
| The Sluice | 1.978% giveaway | drops | 0.356% tutorial | never | 1 → 1 |
| The Ash Slide | 0.522% tutorial | drops | 0.289% skill | never | 1 → 1 |
| Caldera | 0.022% fluke | drops | none | never | 1 → 2 |
| The Springboard | 0.100% skill | drops | 0.344% tutorial | never | 1 → 1 |
| The Jetty | 0.056% closer | drops | 0.044% closer | never | 2 → 2 |
| The Drop | 0.567% tutorial | drops | 0.289% skill | never | 1 → 1 |
| The Cannon | 0.189% skill | drops | 0.067% closer | never | 1 → 1 |
| The Mill | 0.072% closer | drops | 0.119% skill | never | 1 → 2 |
| Plunger Lane | 0.267% skill | drops | 0.111% skill | never | 1 → 2 |
| Pendulum | 0.144% skill | drops | 0.225% skill | never | 1 → 1 |

### Where the ball finishes

The lab measures a hole with its pin in. `tools/rest-map.mjs` is the question
before that one — the same sweep with the cup parked on the tee, printed as a
grid of where every shot came to rest:

```sh
node golf3d/tools/rest-map.mjs cinder --hole 3 --club mallet
```

A pin goes where two or three shots in a thousand finish, off the line from
the tee. Thirty is a giveaway and none is a hole with no ace however it is
dressed. It is how Apogee Yard was rebuilt (v1.146.0) and how three more holes
got an ace by moving a pin or leaning a green (v1.147.0), and what it showed
most often is one thing:

**A machine that sets the ball's pace, or its place, makes the ace all or
nothing.** A belt, a ramp at two g, a pipe and a carousel all hand the ball
back at their own pace whatever it arrived with; a bowl brings everything to
its middle. Every shot that reaches one finishes on the same cell, so a pin
on that cell is holed by all of them and a pin a ball's width off it by none
— The Carousel's pin is holed by 0.31% of the sweep where it is, by 1% a
third of a unit nearer and by nothing a third further. Three answers, each
used once:

- **Make getting on the hard part.** The machine is the reward; the shot is
  the door in front of it (The Carousel, Dead Weight's plank).
- **Move the pin off the focus**, so only the shots that arrive unusually
  reach it (The Crater: nine tenths from the middle of the bowl).
- **Lean the ground past it.** On a fall the pace a ball has left is how far
  across it curls, which turns a governor's fixed line back into a weight
  (Through the Pipe's far green, Deadlift's top step).

| Hole | Before | After | What changed |
| --- | --- | --- | --- |
| The Carousel (`works` 3, was Through the Wall) | none | 0.31% tutorial | rebuilt: four blades in a round-backed room carry the ball round and let it go by the pin |
| Three Against Two (was `clockwork` 2 until v1.561.0) | 0.006% fluke, the putt at the flag | 0.33% tutorial, never | the pin from the far end of the arm to just round the corner. **Replaced v1.472.0** by two turntables turning opposite ways, three turns to two, open to water at the sides and far end: the first carries the ball right, the second back left, a slow ball further than a quick one, so each line has its own weight. In v1.472.5 the first disc moved off centre and both sped up to close a straight ace (0.15% aces in a coarse sweep) |
| Through the Pipe (`cinder` 3) | none | 0.66% tutorial | the far green leans east and the pin is across the fall |

### Adventure golf

The fourth kind, and the thing it has that the other three do not is a floor
with an opinion. Mini golf hands you a lane and a rail; crazy golf a machine to
time; the long game country to read. All three are played on ground that sits
still and waits. Here the ground *is* the obstacle.

Four mechanics, and the whole of what makes them a different proposition to
play against is that none of them is a wall. A rail is something you can aim
at — hit it at the right angle and it gives you back a shot you chose. You
cannot bank off a belt or put spin on a pipe. The only decision any of these
offers is whether to be on it, and after that they are simply what happens
next.

| | What it is | Where it lives | The number that matters |
| --- | --- | --- | --- |
| **Ice** | A surface, like sand or wood: `kind: 'ice'` | `CONFIG.FRICTION` / `CONFIG.HOLD` | Keeps 72% of its speed per second where a green keeps 30% — a full putter runs 32 units instead of 9. Holds a stopped ball on a gradient of two thirds of a degree, so any fall at all is a one-way street. |
| **Travelator** | An acceleration on a pad: `pad.push = { x, z }` | `physics.substep`, grounded branch | Drag balances it at `|push| / -ln(friction)`, so a belt has a *speed* rather than a shove, and a ball put down against the run of it is turned round instead of stopped. |
| **Turntable** | A timber deck set into the floor, turning: `pad.turn = { cx, cz, w }`, `turntable()` in courses.js | `physics.substep`, grounded branch; `render.addTurntable` | The push is the drag the deck's own speed would cost, `-ln(friction)·(ω × r)`, so the deck's speed is the ball's terminal one — a belt bent into a circle. Nothing pulls inward, so a carried ball drifts out and is let off the rim; never a lie that holds, like a belt. ω counts as three.js's `rotation.y` does, and the marks turn by ω·t. First on The Turntable (`icehouse` 2, v1.279.0). |
| **Raft** | A round deck afloat: `pad.raft`, `raft()` in courses.js, with `raftRim()` for the float round it | `physics.poseRafts`, `boardRaft`; `render-machines.addRaft`, `stepRafts` | Level until a ball boards it, then the pad's own `sx`/`sz` swing about its middle, along the line from where the ball came on, and die away in `last` seconds; nothing rests on it before that. It starts from level, so there is never a step at the edge. The tilt is worked out from `world.rocks` and `world.time`, and **every world sets the shared pads before it reads them** (each substep, `createWorld`, and the frame). A cup on it rides along (`hole.cup.y`). Everything on it is drawn in a group sheared by the same two numbers. First on The Raft (`halfmoon` 3, v1.552.0). |
| **Lift** | A deck that goes down with the ball on it: `hoist()` in courses.js, a raft with `sink: { by, time, wait, lean }` | `physics.poseRafts` (`raft.dy`); `render-machines.addHoist`, `poseHoist` | Hangs level until a ball boards, waits, goes down, and leans over its far edge, so a ball always runs off it: the further back it lies, the further it runs. The bar across the front is a wall at the upper level (`base`), so the ball goes out under it once the deck is down. First on The Quay Lift (`seaside` 5, v1.565.0). The replay carries `world.rocks`, or a raft lay still in it. |
| **Tilting board** | A labyrinth's board the player leans while the ball rolls: `labyrinth()` and `mazeWalls()` in courses.js, a raft with `tilt: { amp, path }`, listed as `hole.board` | `physics.leanBoard`, `steerBoard`; `game.leanPress`, `leanKey`; `render-machines.addMaze` | A thumb that comes down anywhere on the course is a stick: `world.want` is how far it has slid (64 px is all the way), and `world.lean` follows it. Level whenever the ball is not aboard. The bot, the lab and the demo have no thumb, so `world.autoLean` steers along `tilt.path`; `game.strike` turns it off for a player's stroke. A ball left alone aboard for two seconds is at rest. The replay keeps `lean` per frame, and the eye stands at `hole.stand`. First on The Labyrinth (`curio` 6, v1.572.0). |
| **Ferry** | A deck that carries the ball up the hole and back: `pad.ferry`, `ferry()` and `ferryBow()` in courses.js | `physics.ferryAt`, `substep`, `wallBox` (`move.dwell`); `render-machines.addFerry` | The turntable's push (the drag the deck's speed would cost) and the deck's own acceleration, so a ball lies on it as it lay on the quay. The bow is a wall of kind `bow`, met at the speed of the one *relative to* the other. Keep the ball in with a fixed rail down the low side, open where it should get off. Never a lie that holds. First on The Ferry (`halfmoon` 2, v1.552.0). |
| **Speed tile** | A rollover in the floor: `pad.boost`, `rollover()` in courses.js | `physics.substep`, grounded branch; `render.addRollover` | Adds `boost` to the ball's speed along its own heading, once per crossing (`world.boostOn`): the direction is the player's, only the pace is the tile's. A ball rolling back over one is kicked back. First on Rollover Lane (`parlour` 1, v1.280.0 to v1.555), now on Jackpot. |
| **Loose balls** | Balls that are not the player's: `hole.loose`, `bowl()` and `poolBall()` in courses.js | `physics.stepLoose`, `strikeLoose`, `layLoose`; `render-machines.addLoose`, `stepLoose`; `audio.clack` | Discs on flat ground that the ball knocks, that knock each other and come off the rails; a small one falls into a pocket, a big one rolls off the cup rather than cover it. `m` is the weight in player's balls: under about 0.8 the ball follows it, over that it is sent back. The stroke is not over until they lie still, and then `world.hole` becomes a hole with them where they lie (`looseState`, the way a bell changes the hole), so a hole's own `loose` is never moved. Flat ground only. First on The Bowling Green (`halfmoon` 5) and Eight Ball (`parlour` 1), v1.556.0. |
| **The hour cup** | A cup that moves round a clock face: `hole.hours: { at, every, x, z }` | `physics.poseCup`, `onHour`; `render-machines.addHours`, `stepHours` | The cup is at one of `at`, and every `every` seconds of the world's clock at the next. A ball that has started to drop keeps its cup (`world.cupAt`); one that stops on an hour is not at rest, and falls in when the cup comes round. `hole.cup` is shared, so each world sets it before reading it, as the rafts do. Round the Clock (`clockwork` 4), v1.558.0. |
| **Bricks** | A wall that a ball can go through: `brickwork()`, and `bricks: true` on the hole | `physics.smash`; `render-machines.addBricks`, `stepBricks`; `audio.smash` | Each brick takes `toll` off the square of the ball's speed; a ball without that much comes back as off a rail. Yellow ones cost little, red ones a lot. A brick that is down stays down for the hole: `world.hole` becomes one without it, and `hole.down` lists them. Knock It Through (`works` 1), v1.558.0. |
| **Surf** | A beach that waves run up: `pad.surf`, `beach()` in courses.js | `physics.crestAt`, `ridden`; `render-machines.addSurf`, `stepSurf` | Sand (which stops any putt) with a crest going up it at `v`, a new one every `every` seconds, all off `world.time`. A ball from just ahead of the crest to a little behind it is brought up to `v` and set down past the top of the pad, so the wave is the weight and the player has the line. Nothing rests on it. Catch the Wave (`tidewater` 2), v1.561.0. |
| **Molehills** | A burrow with many ends: `burrow()` for each in `hole.warps`, and `hole.mole = { every }` | `physics.moleAt`, `takeWarp`; `render-machines.addBurrow`, `stepMole` | A pipe whose way out is wherever the mole is when the ball gets there, one hill after another in the list's order. The ball hops out along that hill's yaw at the pace it went in. The camera glides (no pipe seat). The Mole Hole (`halfmoon` 4), v1.561.0. |
| **The great wheel** | A Ferris wheel that lifts the ball: `hole.wheel` | `physics.boardWheel`, `rideWheel`, `wheelCar`; `render-machines.addWheel`, `stepWheel` | A ball at the end of the dock no faster than `most` waits for the next car, all off `world.time`. Car 0 is gold and lets it off at the top; the others at `off` of a turn. It comes out on the line it went in on, at `keep` of its pace, lifted over the deck's rail. While `world.aboard` is set the wheel is the whole of the step, as a loop or a pipe is. The Great Wheel (`clockwork` 3), v1.582.0. |
| **The roller coaster** | A track the ball rides on its own pace: `coaster(nodes, o)` in courses.js, listed as `hole.coaster` | `physics.boardTrack`, `rideTrack`, `trackAt`; `render-machines.addCoaster` | Climbs cost pace and drops give it back. Before `crest` a ball too quick for the bend of the hill (more than `hold` weights) leaves the track and is an ordinary ball in the air; after it the rails hold it, and `chain` is the least it goes at, so nothing sticks. `world.aboard` again. The Roller Coaster (`apogee` 3), v1.584.0. |
| **Rings** | A raised ring of ground that keeps a ball in: a `channel` bump with a positive height, and `hole.hoops` for the painted band on top | the ground itself; `render-machines.addHoops` | Smooth, so a ball with pace rolls over it and a slow one stays in. Skee-Ball (`parlour` 3), v1.586.0. |
| **Multiball** | A speed tile that makes three balls of one: `split` (radians to either side) on a `rollover` (Multiball, `parlour` 6) | `physics` → "multiball" (`world.twins`, `swapTwin`); `render-machines.addTwins`, `stepTwins`; `replay` → `trade` | Each of the other two is a world of its own on the same hole. One dropped changes places with the player's and is holed; otherwise the nearest is played on. The replay takes the winner's past with it, so the film has no jump. v1.594.0. |
| **High striker** | A shaft the ball climbs by its own pace: `hole.striker` (The Lighthouse, `seaside` 4) | `physics` → "a high striker" (`meetStriker`, `rideStriker`; the slide is a `coaster` path); `render-machines.addStriker`, `stepStriker` | The height is `high` times the square of its pace over `pace`. `lo` to `hi` lights the lamp (`world.litAt`) and is let go down the slide; over is out of the roof, thrown `over` to the side; from `mid` it falls out of the back window; under that it comes out at the door again. v1.600.0. |
| **Drawbridge** | A pad that leans on the clock: `drawbridge(x, z, w, d, y, { amp, every, down })` (The Jetty, `seaside` 6) | `physics` → "a drawbridge" (`leafLean`, set in `poseRafts`); `render-machines.addDrawbridge`, `stepDrawbridge` | It is one of `hole.rafts`, hinged at its near edge. Nothing comes to rest on it. The lamps are green while it is flat. v1.600.0. |
| **Cannon** | A swinging gun the player fires with a tap: `hole.cannon = { x, y, z, r, len, up, v, arc, rate, bite, ship }` (Fire!, `tidewater` 5) | `physics` → "a ship's cannon" (`cannonYaw`, `cannonShot`, `loadCannon`, `rideCannon`; the tap is `flip`, as for the flippers); `render-machines.addCannon`, `stepCannon` | A ball within `r` of the breech is loaded whatever its pace, and always flies the same distance, so the only question is when. The ring on the deck is where a ball fired now comes down. Nobody tapping, the fuse fires it after `CANNON.fuse` seconds, or `quick` for the bot and the demo. v1.599.0. |
| **Flying saucer** | A circle that is a map of the green: `hole.saucer = { x, y, z, r, mark, scale, gx, gz }` (Beam Me Up, `orbital` 5) | `physics` → "a flying saucer" (`saucerMark`, `boardSaucer`, `rideSaucer`, `saucerAt`); `render-machines.addSaucer`, `stepSaucer` | Only a ball come to rest is taken. It is set down `scale` times as far from the green's middle as it lay from the circle's, and within `mark` of the pin's own place it is let go over the cup. v1.593.0. |
| **The horde** | Bricks that march: `invaders(H)` in `extra`, with `bricks: true, horde: true` (Invaders, `orbital` 6) | `physics` → "bricks" (a brick may have a `move`); `render-machines.addHorde`, `stepHorde` | Each costs `toll` in speed squared. Three breeds, two steps each, drawn in blocks that fly when one is hit. v1.593.0. |
| **Dragon** | Jaws on a beat, and a ride through the body: `hole.dragon` with a `coaster` path (The Dragon, `cinder` 4) | `physics` → "a dragon" (`dragonJaw`, `meetDragon`, `rideDragon`); `render-machines.addDragon`, `stepDragon` | Shut jaws knock the ball back. Swallowed, it is carried at `gulp` and leaves the tail with `keep` of its pace, turned by `lean` for every unit it was off the middle of the mouth. v1.592.0. |
| **Geyser** | A vent that blows on a beat: `hole.geyser` (Eruption, `cinder` 1; `hot`, a water one, on Caldera Crossing, `hakone` 2) | `physics` → "the geyser" (`geyserBlows`, `geyserHeat`); `render-machines.addGeyser`, `stepGeyser` | A ball on the vent never rests; when it blows it is thrown `up`, `x`, `z` on top of `keep` of its own pace, so from rest it always comes down in one place and still rolling it goes further. The plug is the lava shader with its seams opened by the heat. The volcano behind the whole course is `life.volcanoCone`. v1.590.0. |
| **Fans** | A strip of floor with air across it: `breeze(x, z, w, d, way, a, v)`, which sets `pad.wind` | `physics` → "a fan"; `render-machines.addFan`, `stepFans`, `addHatches` | Pushes at `a`, less as the ball nears the air's own speed `v`, and always a little up the hole, so nothing hangs against a kerb. No ball rests in it. `addHatches` gives a hole's `voids` a striped collar and a dark shaft. Wind Tunnel (`orbital` 3), v1.587.0. |
| **River** | Water that carries the ball: `river({ x, z, w, v }, pieces)`, a `road` with a kerb on both sides, listed as `hole.river`; `isle()` and `duck()` for what is in it | `physics.flowAt`; `render.addRiver`, `stepRiver`, `addDuck` | The ball is brought to the current's speed (`RIVER.grip`), and the current runs along the road and round each island as water goes round a post, so a ball keeps its place across the stream: the line into it is the line out of it. Round a bend the current presses inwards by as much as the ball would run wide. Nothing settles in it. The replay keeps `afloat` per frame, for the rubber ring. |
| **Sweeping** | Ice the player sweeps while the ball rolls: `sheet(x, z, w, d)`, listed as `hole.sheet`; `stone()` for the loose curling stones | `physics.brush`, `swept`; `game.sweepRub`; `render.addHouse`, `stepBroom` | Rubbing the course fills `world.broom` (k, side), which dies away by itself. The ice's friction goes from the power `SWEEP.drag` unswept to `SWEEP.ease` swept, and `side` turns the ball. The bot, the lab and the demo do not rub: `world.autoSweep` sweeps a ball that would stop short of the cup. The replay keeps `broom` per frame. |
| **Tap to flip** | Bats the player fires while the ball rolls: `flipper(…, { tap: {} })`, listed in `hole.taps` | `physics.flip`, `tapAt`, `poseBats`; `game.tapFlip`; `render.addFlipper` | Any press on the course, or space, stores `world.flipAt`, and the bats' angle is a function of the time since: up, held, back down. The bot, the lab and the demo do not tap, so there `world.autoFlip` fires them as the ball lies that far out along a bat; `game.js` sets it to 0 for a player's stroke. The replay keeps `flipAt` per frame. While the ball rolls the eye stands at `hole.stand`, so the bats are in the picture |
| **See-saw** | A plank the ball tips: `pad.saw`, `seesaw()` in courses.js | `physics.tipSaw`, `poseRafts`; `render-machines.addSeesaw` | Its lean is `world.saw` (k from -1, the tee's end down, to 1), pushed by the ball's distance out along the arm against a small counterweight. A shared pad set by each world, as the rafts are, and on the replay's tape. Built level, leaned by `stepRafts`. Not the domino course's `throwers` see-saw, which throws. The Balance Beam (`clockwork` 2), v1.561.0. |
| **Rubber** | A surface: `kind: 'rubber'` | `CONFIG.LANDING.rubber` | Rolls like a green; a landing keeps 0.78 of its fall and 0.95 of its run, so a pitch bounces two or three times and skips on, and off a leaning face it is thrown the way the face leans (v1.288.0). The opposite of sand. First on Ducks and Drakes (`tidewater` 6, v1.280.0). |
| **Magnet strip** | A hole's `magnets: [{ x0, z0, x1, z1, pull, reach }]` | `physics.magnetPull`, `magnetise` | A steel strip along a segment. A rolling ball within `reach` (0.7) is pulled to its line at pull·sin(π·s/reach) and the speed across it is damped, so nothing a putter strikes square gets over it and a firm mallet does; a ball caught on the slant runs along it and off the end. Ground only. Drawn as a red-and-silver bar on a steel plate with red and blue poles and a glowing core, in a wash as wide as its reach that fades out from the strip; blue-white arcs crackle along it now and then, and quicken and jump to the ball while it is in the wash (v1.322.0). Along a curve: `magnetCurve(pts, pull)`, short segments drawn as one bent plate (v1.476.0). On Magna Save (`parlour` 4), v1.290.0 — [Magnet strips](#magnet-strips). |
| **Launch pad** | An upward speed given to anything that touches it: `pad.spring` | landing and rolling, both | `sqrt(2·GRAVITY·h)` reaches height h — 8.5 clears two units, 10.4 clears three. |
| **Pipe** | A mouth and where it puts you: `hole.warps = [{ x, z, r, tx, tz, yaw }]` | `physics.takeWarp` / `rideWarp` | One way. A two-way pipe is two of them; `pipes()` returns the pair. The trip takes `warpLength()`, about 1.2 s, and changes nothing else — see [The wormhole](#the-wormhole). |
| **Loop** | A track the ball rides round the inside of: `hole.loops = [{ x, z, yaw, R, shift }]`, `loop()` in courses.js | `physics.takeLoop` / `rideLoop` | About √(5gR) at the foot to make the top, and the boards take more — a 1.1 loop wants about 14, a firm mallet. Under that it comes off the top or rolls back out. See [The loop](#the-loop). |
| **Gravity** | One number on the hole: `hole.gravity` | `physics.gravityOf` | Carry goes as 1/g and so does apex, so two fifths of a g is two and a half times both. The gradient a surface holds a ball on does not move at all. |
| **Lava** | A water rectangle drawn hot: `lava: true` (`lavaRect()` in courses.js) | `physics.drown`, `render.addLava`, `SH.LAVA_FS` | Plays exactly as a pond does — a stroke and the shot again — so the bot, the drop and the hole lab need nothing new. See [Lava, and the crust](#lava-and-the-crust). |
| **Skimming** | Water a ball skips off: `skim: { v, keep, up }` on a water rectangle | `physics.skims` | A ball that meets it falling, flatter than about 35° and faster than `v`, goes up again at `up` of its run and keeps `keep` of it, so the hops shorten; slower, it is a pond. The slipway and the open green behind are Ducks and Drakes' (`tidewater` 6, v1.563.0) |
| **Crust** | A rectangle of a lava pool that sets on a cycle: `hole.crusts = [{ x, z, w, d, period, open, phase }]`, `crust()` | `physics.crustSet` / `crustPhase` | Solid for `open` seconds of every `period` off the world's own clock; the seams glow for `CONFIG.CRUST_WARN` (1.1 s) before it melts. A ball that stops on it is not at rest until the melt. With a `pad` of its own (`crusts[i].pad`) it is that pad's shape, and in a `tide` rectangle (sea drawn at `low`, played as flush with the quay) it is The Whale's back (`seaside` 2, `DW.addWhale`), which never melts (`open` = `period`), so she is plain ground. |

Three details in those are load-bearing.

**A belt is never a lie that holds.** Drag is proportional to speed and
therefore says nothing at all about a stopped ball, so without an explicit
clause in the rest check a ball that arrived on a travelator slowly enough
would be declared at rest on a moving floor and sit there — which is both wrong
and exactly the bug a player would report as "the belt is broken". The `STUCK`
backstop still catches a ball a belt is holding against a wall, because that
one really has stopped.

**A launch pad loses height every time it fires**, by `SPRING_DECAY`, and once
the kick would be under `LAND_REST` the pad is just a pad. That is not realism,
it is termination: a pad returning a fixed launch speed is a pad a ball can
bounce on for ever, and the shot that finds it is a wedge dropped dead on the
middle of one with no run left to carry it off. Four bounces takes a spring to
a seventh of its rating, the ball settles, and the shot clock is never the
thing that ends it.

**Gravity belongs to the hole, not to a zone.** It is the cheapest
hole-shaped idea in the file — nothing about the course changes and everything
about playing it does. At two fifths of a g every club in the bag is a
different club and not one of their numbers moved: a launch pad throws the ball
three and a half units up instead of one and a half, a moat seven units across
stops being a carry and becomes a flight. Gravity you can be *half inside*
would be gravity nobody can aim in, and the first thing a player does with a
shot they cannot predict is stop trying — so **The Gravitron** changes it for
the whole hole and hands you a bag with no loft in it, because in two fifths of
a g a wedge carries twenty units and every hazard on the hole is decoration.
The only thing that puts the ball in the air is the floor.

**A pipe swallows a ball on the floor and nothing else.** `WARP_MOUTH` is how
far above the ground the mouth still reaches: a putt goes down it and a lofted
shot sails over the top, which is what lets a hole ask you to keep it down
without a single wall. The exit direction belongs to the pipe rather than to
the ball, because a pipe has a mouth and coming out of one pointing wherever
you happened to enter would make the far end unaimable — which is the one thing
the far end has to be.

#### Lava, and the crust

Asked for in v1.186.0 ("new hazards like lava or something else you can come
up with") and first used on Cinder Cone in v1.225.0, which had been a volcano
with ponds on it. Caldera's ring and Through the Pipe's field are lava now.

**Lava is water with another skin.** A `hole.water` rectangle with `lava:
true`, drowned by the same `physics.drown`, which marks the world `burnt` and
the events `lava` so the game can say "Lava — one stroke penalty", spit embers
(`render.emberAt`) and hiss (`audio.sizzle`) instead of splashing. Drawn by
`render.addLava`: the pond's box and kerb, cooled rock for the sides, and
`SH.LAVA_FS` on top — unlit like the sea, two layers of world-space noise
crawling down `flow` (folded fbm from deep red to yellow-white for the melt,
Voronoi plates of black crust over it with the seams left molten; `set` is how
much of it is crust). A pool's `spill` sides pour into a lower pool beside it:
that face is drawn in lava and gets no kerb, which is a lavafall for free.

**A crust is a gate in time on the floor** — every timing hole before it was a
wall. `hole.crusts` lists rectangles of a lava pool that set for `open`
seconds of every `period` (`phase` shifts the cycle). Under each the hole has a
pad of `kind: 'crust'` at the crust's own level (glassy: `FRICTION.crust` 0.6,
so a mallet crosses eight units of it and hands its pace to the green
beyond), and the lava's surface stands a hair (0.005) over that pad. So while
it is set, `drown` lets the ball through and it is ground like any other;
while it is molten, a ball on it is under the lava. Three things hold it
together:

- **One clock.** The cycle runs off `world.time`, which game.js keeps running
  while the player aims (the same clock gates and blades use) and
  `render.stepLava` reads every frame, so the crust drawn is the crust the
  ball meets. A replay sets `world.time` too.
- **The picture leads the melt.** For the last `CRUST_WARN` seconds of each
  set the plates go red and the seams widen (`warn` in the shader); molten,
  the sheet is not drawn at all.
- **A ball that stops on a crust is not at rest**, it is waiting for the
  melt: the at-rest test refuses it, as it refuses a ball in a firing bat's
  path, so the shot runs on until `drown` takes it. That is what makes the
  bot and the hole lab see a soft one as the splash it is, rather than a
  rest the player then watches sink.

The bot treats a crust hole as a timing hole (`bot.moving`), with its waits
spread over the shortest crust's whole period; the hole lab's moments span
it (`lab.beat`). `render.addPad` draws nothing for a crust pad — the lava
draws it. The audit's "water stands above the ground" is why a crust's pool
is flush with the lawn and why Through the Pipe's green is split: its east
two thirds lean, and the lava beside a lean that falls below the crust's level
has to be a second, lower pool.

**Through the Pipe** (`cinder` 3, until v1.286.0) was the first crust hole: the pipe or the
crust, aim or timing. The field went from eleven deep to eight so a mallet
gets across; the crust sets four seconds in seven. The pipe is the ace (0.82%
in the hole lab, "tutorial"); the crust is the walk across that leaves a
putt, with a rare ace off its east edge for the full mallet struck as it
sets. The putt at the flag runs off the crust into the lava.

**Cooling Lake** (`cinder` 5, rebuilt v1.535.0) is the crust as a *wave*: four
slabs (`lakeSlabs`, `LAKE`), each a crust whose `phase` is a step behind the
last, so the way over the lava comes up running away from the tee. A crust with
`slab: true` and a `pad` of its own is drawn as a slab of basalt that rises and
sinks (`addSlab`) instead of a sheet on the pool, and the lava lies 0.16 under
it: level with it, the slabs could not be seen. The pin is straight behind the
slabs, in a dip that slows the ball, so the timed straight putt is the ace
(0.106%); the boardwalk round the side is the safe way. The first version had
flat tiles and the pin off to one side; the owner gave it 1.

**The Cone** (`cinder` 2, rebuilt v1.536.0, `VENT`) is a volcano 15 units across
behind a moat of lava: a `mesa` for the cone and a `channel` with a gap in it
for the crater's rim. The bridge stands ahead of the tee and the flag to the
right of it, so the putt at the flag drowns. A moat needs its lava close under
the bridge (0.06): half a unit down, a full mallet flew over it.

**Caldera** (`cinder` 6): the floor falls into the black hole since v1.536.0
(`FUNNEL`, a `mesa` with a negative height under the warp), and `addMouth` lays
its light over the dish. A funnel evens the pace of every ball that reaches it,
so where the pipe throws it decides the hole: straight at the pin aced 1%.

Lava elsewhere: **The Iron River**'s canyon (World Tour) is lava now — with
the live world on it is the world's own and the sheet is hidden as before;
with it off it is drawn. A pond laid on a world's ground (`w.grid`, the
forge's) draws as lava when it has `lava` set, so a forged map can say so;
the forge's lava lake (b2-16) does not yet, because its water is in the
generated maps and changing them changes the map's rating key.

Not done: a crust that is not a rectangle, its own warning length per crust
(CRUST_WARN is global, so a crust that holds under a second and a half glows
for most of its life), and lava in Endless's volcanic worlds.

#### The wormhole

For a hundred releases a pipe was a teleport, and it looked like one: a ball
blinking out of the mouth and rolling out of the far end on the same step. The
owner asked for a black hole that swallows it and another that opens in the sky
and lets it out (v1.129.0), and that is now what it is — without moving a
single number any hole was built on.

**The trip is a ride, the way a loop is** (`world.warping`, physics.js "the
wormhole"). While it is set the step is the ride and nothing else — no ground,
no walls, no cup — and the ball is carried along a path that is a pure function
of the time since it went in (`warpPoint`): a spiral into the middle of the
mouth, sinking (`WARP_SWALLOW`); nowhere, while a portal opens `WARP_UP` above
the exit and back along its heading (`WARP_DARK`); then a fall out of it that
leaves the portal still and reaches the ground at the pace the ball will roll
on with (`WARP_DROP`). **And it ends exactly where the teleport did**: on the
ground at `(tx, tz)`, at the speed it went in, along the pipe's `yaw`, with no
vertical speed, then `WARP_LOCK`. `tests.html` holds all five to the bit, with a
wall standing across the drop that nothing is allowed to touch.

So the one thing a pipe now costs is about 1.2 seconds of the clock, and the
one place that could matter is a hole with something moving past the exit — the
ball arrives into a later phase of it. None of the three pipe holes has one. The
roll after the exit is sliced into steps differently from before (the step that
lands it is not the step the teleport used), which is the frame-rate wobble any
roll has. On the hole lab it moves a shot or two at the edge of a window and
nothing else — the same windows, the same widest, the same card:

| Hole | Ace share before | After | Caddie |
| --- | --- | --- | --- |
| Through the Pipe | 0.000% | 0.000% | 2 → 2 |
| Caldera | 0.208% skill, 5 windows | 0.206% skill, 5 windows | 1 → 1 |
| Jackpot | 0.433% tutorial, 13 windows | 0.436% tutorial, 13 windows | 1 → 1 |

**The black holes are one shader** (shaders.js `BLACKHOLE_*`), ported from the
one the owner liked in Cargo Lander: an event horizon that is properly black
with a photon ring round it, an accretion disc of noise sampled round a circle
(so it has no seam) in a frame that turns faster towards the middle and is
wound by the log of the radius (so the streaks are spiral arms), and rings
feeding in — Cargo Lander's "shrinking circles". It lies flat in the floor for a
mouth, its bright band on the mouth's own rim and its disc darkening the ground
three quarters of a radius past it, and it flares while it eats; it faces the
camera for the portal, which grows from a point through the dark and closes
after the landing. The bending of what is *behind* a black hole is not in the
shader, because a shader cannot see behind itself: postfx.js's composite does
it (`lens`, fed by render.js `lensList`), round the portal and a well's core —
not round a mouth, where a round lens over a disc seen at a slant looked like a
fault.

The renderer draws the ball where the ride says, shrinking into the mouth and
growing out of the portal (`warpScale`); the trail stops at the mouth and starts
again at the portal rather than drawing a line across the hole; the map hides
the ball while it is nowhere; and the camera cuts, in the dark, to a seat that
holds the portal and the landing both (`watchWarp`), the side it was already on
first and the first with a clear line to both. The replay carries the ride on
its tape and asks it where the ball is, so an ace through a pipe replays
through the portal too.

**A gravity well is the same black hole** (`addWells`): the disc on the ground
reaching out to where the pull falls to a tenth of the hole's gravity
(`wellReach`) so it says how far the bend goes — its feeding rings hold their
light out to that edge and a faint violet line is drawn on it (`rim`), because
from the tee the outer half of a plain disc was too faint to read — a horizon the size of the core
that eats the ball, a black sphere standing in it that the near half of the disc
passes in front of, and the glow and the lens round that. It replaced a black
ball and two flat rings (the owner on Orbit: "very ugly").

**A whirlpool is a well with two more fields** (v1.209.0, The Maelstrom).
`swirl` carries the ball round as well as in, at swirl·r/(r² + core²),
anticlockwise from +x to +z when positive. `reach` is where the water goes
slack: pull and swirl both fade to nothing there (`(1 − r²/reach²)²`), so a
ball can come to rest on the deck outside it, which it never could round a
swirl that reached everywhere. Every ball would go round until friction
drained it and then be drawn down. `wellReach` draws the disc out to
`reach` when a well has one, and the theme paints it foam and deep water
(`wellHot`, `wellCool`).

**…and nothing goes round it for ever** (v1.219.0). A push that pushed
whatever the ball was doing could hold one going round at the radius where the
pull is just what a circle needs, the push paying for the friction: the owner's
ball "got stuck in orbit round the black hole", and a sweep of 11,160 shots
over the deck found one in twelve still going round at 3.5 after a minute (no
shot in the game is timed out). So once a shot is `C.SWIRL_WAIT` (6 s) old,
the push fades out as the ball's speed round the eye comes up to `SWIRL_CAP`
(0.4) of the speed that circle needs: a ball going round is too slow to stay up
and the water takes it down. Every shot in that sweep is over by 6.8 s now;
the ace share and window (`portal-check`: 0.042%, mallet 4–8° at 55–100%) are
unchanged, because every shot that is played is over before the wait. Capping
the push from the strike was tried first and closed the ace line (the ace putt
is a quick one going with the current); tilting the current inward only made
the orbit smaller and quicker.

And one that is about drawing rather than physics: **the ground under
machinery is kept flat**, the same way it is under the tee and the cup
(`courses.machineKeeps`). A launch pad is an inlay, an inlay wins a *tie* in
`surfaceUnder` and loses outright to ground lifted above it, so a single hump
of `contour` under a trampoline does not make a lumpy trampoline — it makes one
the ball rolls straight over without ever touching.

#### The loop

The one piece of track in the game the ball rides on the *inside* of — and the
ground here is a height field, a single y for every (x, z), which cannot have a
ceiling. So a loop is not ground. It is a track the ball is carried along, the
way a pipe is a mouth and an exit: `world.ride` holds the ball's angle round
the loop (0 at the foot, π at the top) and its speed along the track, and while
it is set the step is the loop and nothing else — no ground, no walls, no cup.

What keeps that from being a teleport is that the speed is honest. It obeys
what a rolling ball obeys anywhere: gravity along the slope of the track, and
the boards' drag and rolling resistance (`wood`). So what reaches the top is
what the foot paid for, v² − 4gR less the friction. And the track only holds a
ball that is pressing on it: when v²/R + g·cos θ goes negative it would have to
pull, it cannot, and the ball comes off (`events.loopFell`). It then falls
*inside* the loop and is caught by the track the moment its middle is a radius
from the loop's (`catchOnLoop`), keeping the part of its velocity that runs
along the boards. That is where a failed loop really goes, and before it the
ball fell straight through the rails. Three outcomes from one number:

| Pace at the foot (R 1.1) | What happens |
| --- | --- |
| under about 8 | runs up and back down, out of the mouth it went in by |
| about 8 to 13 | comes off near the top, lands back on the track — the near side rolls it back to you, the far side dribbles it out |
| about 13 and up | over the top and out of the far end (`events.loopRound`) |

Every loop is a corkscrew by `shift`, as every real one is: the way out runs
beside the way in instead of through it. The mouth takes a ball that is on the
floor, inside the lane (`LOOP_LANE`), within `LOOP_MOUTH` past the foot and
heading up the lane within 45° — a ball crossing the foot is walking under the
loop, not into it. The aim line stops at the mouth, as it does at a pipe,
because a line drawn round the loop would answer the one question the loop is
asking.

It is drawn as open track — two running rails, a guard either side and a tie
across the back every fifteen degrees, on two posts and an axle (`addLoop`).
A solid deck was tried first, and a loop seen from the tee is seen edge-on, so
a solid one is a wall the ball disappears into. Nothing the ball rides is
collided with, so `tests.html` holds every wall on a hole clear of every point
of its loops, and the floor level and flat at both feet. **Loop the Loop**, on
Helter Skelter, is the hole: a deck, a wooden drop to the foot for the pace, a
housing so the mouth is the only road north, and the belt lane up the side for
anyone who would rather not. Since v1.532.0 it is two loops in a row (`RIDE`),
and a loop locks only itself behind a ball that has just left it
(`world.loopLast`): with one lock for all of them, a ball at full pace rolled
under the second. That hole was replaced by The Dragon in v1.592.0; loops live on in Endless and the editor.

**The camera goes round to watch** (v1.99.0). From the seat behind the ball a
loop is a hoop seen edge-on, and the ride — the best thing on the course — was a
ball going up and coming down a line. So while the ball is on the track, riding
it or falling off it, and for most of a second after it comes out, the camera
stands off to the side and looks at the loop's face (`render.watchLoop`,
`loopSeat`), on whichever side it already was so it never swings through the
track. The ordinary easing carries it over and back. The seat itself is
untouched — the intro's hand-off is measured against it — and the map and the
editor keep their own cameras.

#### Drawing something that is not there

A belt, a launch pad and a pipe mouth are all the same problem: the ground does
something, and ground looks like ground. There is nothing for the ball to hit,
so there is no wall to see, and a player who cannot tell a travelator from a
plank until the ball is on it is being asked to learn the hole by losing a
stroke on it.

So each gets one mark, drawn from the same data the physics reads —
`pad.push`, `pad.spring`, `hole.warps` — rather than from a second list of
scenery. That is not tidiness: the first version had the belt's arrows
authored separately and the very first hole written with one had them
backwards. `theme.machine` is what they are painted, because the marks have to
be the first thing read from the tee and what colour does that depends on what
the ground is: cold cyan on the ice, hot pink at the fair.

A belt's mark runs (v1.186.0, `render.js → addBelt`, stepped by `stepBelts`):
dark seams across it and the chevrons along it slide the way it pushes and
wrap round at the far end, so it reads as a conveyor before a ball touches it.
The pace on screen is `beltPace`, not the ball's — a belt's real speed is up
to thirty units a second and would strobe — and each piece shrinks to nothing
over the last stretch of the run rather than popping in, which also keeps it
off a rounded corner.

Three things about them were each wrong once and are worth writing down:

- **A decal has to clear the grass.** A green wears a stack of shells a little
  over a tenth of a unit tall, so a ring painted five centimetres up is a ring
  inside a lawn — the near rim shows and the far rim is behind the blades. A
  pipe mouth came out as a black hole with a pink smile under it. A launch pad
  had the same fault one level down for most of its life: the pad is a wooden
  inlay with no grass of its own, but the green it is laid into grew a flat
  sheet of blades straight over it, so on every hole with one the face was
  buried and only the torus rim showed — a thin ring on the grass ("the
  bouncing pads are not showing", on Deadlift). A flat pad's mat is now
  punched round any bare inlay in it (`render.bareInlays`), as a landform's
  always was.
- **And it has to clear `INLAY_LIFT`, not equal it.** A launch pad is an inlay
  and an inlay is already lifted by that much; a ring at the same height as the
  disc it sits on comes out as a band of speckle.
- **A flat ring is only visible from one side of itself.** Even clear of
  both, a decal round a dark hole reads from the near edge and vanishes at the
  far one. The rim on the launch pad is real geometry — a torus standing a
  third of `STEP_UP` proud, which is well inside a kerb the ball would climb
  anyway, and not solid: nothing on the course is a wall unless it is in
  `walls`. The pipe mouth had one too until it became a black hole (see [The
  wormhole](#the-wormhole)): a disc that is lit, and lifted clear of the shells,
  has no far side to lose.

#### Icehouse Yard

The first of the three, and one idea for six holes: **nothing stops.** Every hole is about weight and none
of them is about reach, which turns the interesting question into *where do I
want the ball to run out of speed* — and the only honest answers are grass,
sand, or somewhere it never arrives.

| # | Hole | Par | What it asks |
| --- | --- | --- | --- |
| 1 | The Bob Run | 3 | (v1.558.0; Cold Store before it, two aisles of ice and a banked end.) A gutter of ice winds down from a start tower, the outside of each bend a wall of ice (`road`, `bank`) with no rail on top and the inside a kerb. The harder the push, the higher the ball rides, and the more it has left for the pin; past about four fifths of the putter it goes over the top of a bend. The numbers are `BOB`. The bot with hands 1.4. |
| 2 | The Turntable | 3 | Up the ice lane into a turning timber deck set in a square of floor; the pin is on a siding off its west side, and the deck bends every line the way it turns (v1.279.0, replacing The Salt Line's bar of grit). |
| 3 | The Draught | 3 | The sheet falls east and ice holds nothing, so the gutter of ordinary grass at the bottom of it is the hole, behind a kerb with two drains in it. The pillar on the sheet went in v1.535.0; the pin moved so the putt at the flag still misses. |
| 4 | The Sluice | 3 | A belt across the corner and grit on the far side of it. The belt is a governor: whatever pace a ball brings, it leaves at the belt's, and the pin is past the spot where that pace dies. A mound of snow stands on the straight line, where a white block stood until v1.535.0. |
| 5 | The Bonspiel | 3 | (v1.574.0; Up the Wall before it, a gravity hole.) A curling sheet. The ice slows the ball early, and the player rubs the screen to sweep it on, at one side to turn it round the four loose stones (Sweeping, in the machines table). No rail behind the house. The numbers are `HOUSE` and `SWEEP`. |
| 6 | The Cold Room | 3 | The finale, and both questions at once. The green is a dais across the room with a sheer face to the tee and one way up it on the ground, an ice ramp on the left: a putt up it has one place to stop, the top, and short comes back to your feet while long goes over the back into the grit. The bold line is the mallet in off the left wall and up the ramp at an angle; the Checker flies the face and sits down, which is the safe two. |

**When the chipper goes away** (`game.js → rollClub`, v1.277.0). On a hole that
starts with a loft the game hands over the putter as soon as three quarters of
its stroke brings the ball within a unit and a half of the cup on one of
thirteen lines within 75° of it, simulated, so ice, slopes and belts count. The
swap is shown the way the long game's is (`cueSwap`). It used to pick between
the putter and the mallet too, until mini golf had one putter.

**The glide** (render.js → `rollBall`, `onIce`). On ice the drawn ball's spin
eases to about a third of a roll — it skates rather than rolls — and it
flicks up a sparse spray of ice-blue glints as it slides, more the quicker it
goes. Drawn only; the physics is the physics.

#### Helter Skelter

Gone since v1.122.0: The Springboard, Through the Pipe and Loop the Loop are on
Cinder Cone now, and Crosstown, Bounce Alley and The Gravitron went with the
course. What it was, for the record — the other half of the idea: the floor is as grippy as a green has always been
and has machinery in it instead. **The Springboard** is the introduction and it
is deliberately blunt — a wall too tall to fly, and a bag with nothing in it
that flies. The pad is over on the west side and the pin on the east, with a
kicker across the far west corner: a pad throws a ball up and leaves its
heading alone, so tee, pad and pin in a row made the putt at the flag the ace. **Crosstown** is the one that could not have been built before:
three belts running east, west and east, so a ball putted straight at the flag
arrives a long way east of it and *how far* east depends on how hard it was
hit, because a slow ball spends longer on each belt. Aim and weight stop being
two decisions and become one, which nothing else in this file has managed.

**The Gravitron** closes the course on two fifths of a g: two launch pads, two
moats a putt could never carry, and a doorway on the middle island so that
landing there is only half the problem. **Bounce Alley** is two moats with a
launch pad on each island and no bridge —
and it is deliberately *not* flagged `needsLoft`, which looks like an oversight
and is not. The flag means "there is no route along the floor", and a launch
pad is a route along the floor. The bot proved it: handed a bag with no loft in
it at all, it holed the thing in one.

#### Cinder Cone

The third, and the one where all of that machinery is pointed the same way.
Icehouse Yard takes the friction away and changes nothing else; Helter Skelter
bolts machines to an ordinary floor; this one puts both on the side of a live
mountain and lets the hill decide which direction everything runs in. **Every
belt on the course runs back down the fall rather than across it**, every vent
throws the ball up a step it could not have climbed, and the two tubes are the
only things on the course that move a ball sideways at all.

| # | Hole | Par | What it asks |
| --- | --- | --- | --- |
| 1 | The Ash Slide | 3 | Two and a half units of ash running back down at four. A full putter just gets over; four fifths of one is handed back to your feet, and a full driver crosses, hits the far rail and comes all the way home. A block of tuff stands on the line past the ash, so the ace is off a side wall, across the ash at an angle. |
| 2 | Fumarole | 3 | The vent is the lift, and the shelf it throws you on to is open at both ends. Short and long cost the same thing: the lawn runs on underneath, so a miss is played again from the grass. |
| 3 | Lava Tube | 3 | Eleven units of crater lake — more than anything in the bag carries — and two mouths in the ash in front of it. Both cross: the narrow one comes out at the pin, the wide one in the far corner with a putt to play. |
| 4 | The Scree | 4 | A shelf with the drop down one side of it and two bands of scree that push south *and* east at once. On Crosstown a belt across the hole costs you the line; here it costs you the ball. |
| 5 | Blowhole | 3 | A hollow in the lawn with the vent at the bottom and the green on a shelf above it. Everything rolled in is gathered on to the vent and thrown up, and the pace you came in with is how far up the shelf it lands — off the back if you came in hot. The sides bend the line, so the ace is a firm mallet in down the right of the hollow, with nothing beside the pin or behind it; a gentle putt down the middle is the safe two. |
| 6 | Caldera | 4 | The whole course in one hole: the vent to get up, the belt along the rim to be carried along, and the tube to get in. The crater has no way into it along the ground. The lawn ends in a half circle round the vent, and the pin is in the far half of a wide crater floor, out of reach of any line through the vent, so the flight from the lawn leaves a putt across. The ace is the tube: land at the start of the belt, ride all of it, and the tube puts you in. |

**Caldera is the hole the belt's own physics wrote.** A travelator has a speed
of its own that a ball approaches from either side, so it does not matter how
hard the shot on to the rim is hit: everything arrives at the mouth at about the
same pace and comes out of the far end at that pace, which is a putt's worth
across the crater floor. The machine spends the shot for you and the only thing
you own is getting on to it — and, nearly, where: twelve units of belt is not
quite enough to reach the belt's own pace, so a ball that lands at the start of
it and rides all of it comes out of the tube a little quicker, and the tube
points at the pin from just far enough that only those reach it. That is the
ace, about 0.2% of the sweep, all of it through the tube.

It was rebuilt in v1.126.0, when the owner found the caddie stuck on it and the
block in front of the pin "a stupid box". The vent was the cause of both. It
stood on the line from the tee to the pin, so the putt at the flag went through
it and flew the crater at the pin, and the block was there to stop that until
the stronger mallet flew the block. And the lawn ran on past the vent to an open
shore, so a ball that came off the vent soft stopped on a strip with the lake in
front and the vent behind. Getting out of there takes two shots, back and then
over the vent again, and a one-shot search shuffled along the lip until it ran
out of strokes. Now the lawn ends in a half circle round the vent, railed all
the way, so there is no grass past it. The block is gone, and the pin has moved
to the far half of a wider crater floor, out of reach of any line through the
vent: the flight from the lawn comes down in the near half and leaves a putt.

**The Springboard, v1.277.0** (the owner: "the bounce pad could be more fun",
"background is a bit boring here", "Hard to ace?"). A launch pad answers now:
physics reports a firing (`events.sprung`), and the pad bulges up and wobbles
back, its face flashes white and its rim glows, a ring of its colour runs out
over the grass and a fistful of sparks goes up, with the bumpers' pop
(render.js → `R.sprung`, `stepSprings`). The kick is the same kick, so the
hole measures as it did: 0.64% aces in the hole lab, an opener's share. The
mountain's air glows: the volcano theme has embers going up under any sky
(`theme.motes: 'embers'`, weather.js `MOTES`), and its own list of skies — it
had none, and was dealt the seaside's, rain and sea mist on a volcano.

**The Springboard, v1.533.0**: two bounces. Behind the wall is a lake of lava with
a second pad on a stone in it (`HOPS`), and a ball that comes down on the stone
is thrown again, up on to the table with the pin. A pad leaves pace alone, so
the putt's weight is the length of the flight: short is the shelf behind the
wall and the ramp, long is the lava. A second pad needs a bigger `v` than the
first, because `SPRING_DECAY` takes a third of it (17 there against 10.2). The
bot with hands 1.60 → 3.0, which is par.

**The Springboard and Loop the Loop, v1.287.0** — the two holes PLAN still
called lanes. The Springboard is a J now: a narrow lane up to the wall, and the
green behind it off to the east with a quarter-round back corner that turns a
ball coming down off the pad along to the pin (0.32%, an opener). Loop the
Loop's green ends in a half round with the pin at the back, where a ball out of
the loop at pace comes to rest; the sand across the back is gone (0.29%, every
ace through the loop). Since v1.532.0 there are two loops, and one firm stroke is
no longer enough: the bot with hands went from acing half its rounds to 2.3 strokes.

#### Apogee Yard

The fourth, and the only adventure course that leaves the floor alone. Ice,
belts, pads and pipes are all the ground doing something; this one changes what
the *ball* weighs and leaves the ground exactly as it is.

`hole.gravity` is a multiplier on `CONFIG.GRAVITY` and the cheapest hole-shaped
idea in the file — the whole of the physics is one line in `gravityOf`. What it
buys is a bag of five clubs that are five different clubs on every hole,
because carry goes as 1/g and so does apex, and a course whose furniture never
changes at all. Two facts do the design work:

- **Light gravity takes distance away as a defence.** At half a g the driver
  carries twenty-three units instead of twelve, so a moat that is a real carry
  at home is a formality — and the holes that are light are therefore defended
  by what you have to *stop* on, with a long way down behind it.
- **(Gone in v1.207.0.) Heavy gravity gave distance back and took the air.** At two g the longest
  flight in the bag is under six units and a wedge at full power rises about as
  high as the rail beside it, so a gap in the floor is a wall and the only road
  is the floor itself.

The angle of repose does not move at all: `HOLD` is a gradient, a ratio of two
forces that both scale with g, and that is what keeps a low-gravity hole
playable rather than a skating rink. `tests.html` asserts both halves — the
carry ratio and the fact the slope does not budge.

| # | Hole | g | Par | What it asks |
| --- | --- | --- | --- | --- |
| 1 | Hang Time | 0.7 | 3 | Three round stones in the dust: the tee, a big one half left, and the green, further than anything carries at home. An asteroid (a `meteor` with a `move`, `ROID`) drifts across the straight line at the height the ball flies, so the carry is timed; the step across goes round it (v1.532.0). |
| 2 | Slipway | 0.7 | 3 | A slide that snakes down to the green (`SLIDE`), with a rail on the outside of each bend only: rolled in gently it is handed from rail to rail, hit hard it comes off the first over the open side (v1.532.0; it was a straight plank with a 45° kicker at the foot). |
| 3 | The Roller Coaster | 0.7 | 3 | A track off the tee: over a hill, round a loop that faces the tee and up on to the green. Under 57% of the putter it rolls back, about 60 to 65% rides it into the cup, up to 73% it leaves the hill and drops into space, and over that it clears the gap to the green. (The Crater to v1.583.) |
| 4 | Liftoff | 0.7 | 3 | Straight at the flag. Two steps of one point two and no ramps, putter and mallet only: the first pad is rated at 10.8, so two thirds of the mallet clears both steps in one leap and stops by the pin; less goes a step at a time, more goes over the open back (v1.546.0; the top green leaned round a glass column). |
| 5 | Orbit | 0.7 | 3 | A round table, a gravity well in the middle (`wells`) and the cup straight behind it. Ten degrees wide, either side, and the pull bends it round the back on to the pin. |
| 6 | Apogee | 0.7 | 3 | A lane on to a crescent round a black hole, no rail on its side (`APO`). The crescent leans out a little, so a soft putt waits on it instead of being drawn in; the pace that reaches the pin is three quarters of the mallet (v1.546.0; a pad used to throw the ball over a gap). |

**One weight since v1.207.0.** The owner asked for no heavy holes and a gentler low gravity, the same everywhere: every gravity hole in the game — the yard's six and the tour's Balloon Hop, Slack Water and Deck to Deck — is 0.7 g, and `tests.html` holds them to it. Liftoff's pads (10.8, 8.1) and post (2.0 high), The Crater's wall (profile 3.7 from 4.6) and Balloon Hop's pads (10.7) were retuned with the hole lab; the numbers below are the v1.146.0 measurements at the old weights.

**Rebuilt in v1.146.0.** The six were slabs with a gap between them: the hole
lab found no ace on five and the putt at the flag dropping on the sixth, and
every plan was a rectangle, a void and a rectangle. Three things measured on
the way are worth keeping:

- **The roll does not change with the weight.** A putter runs eight units on a
  level green at every gravity on the card. What changes is the air (carry and
  apex go as 1/g) and what a *slope* is worth against that roll — so a light
  hole is flight, a wall you can climb or a well, and a heavy one is a ramp or
  a pad. A hole that is level and played along the floor is the same hole at
  any gravity.
- **A bowl is all or nothing.** Everything a bowl catches finishes at its
  middle, so a pin there is holed by every firm shot or by none (6.7% against
  0.02% for two tenths of a unit of depth). The Crater's pin is nine tenths off
  the middle and the share is a skill shot's.
- **A ramp at two g is a governor**, as a belt is: whatever pace goes on at the
  top, the same comes off at the bottom. Dead Weight's ace is 74–100% of the
  mallet wide for that reason and two degrees across.

| Hole | Ace before | After | Caddie |
| --- | --- | --- | --- |
| Hang Time | none | 0.39% tutorial (wedge) | 2 → 1 |
| Dead Weight | none | 0.34% tutorial | 2 → 2 |
| The Crater (gone since v1.584.0) | none | 0.10% skill | 3 → 2 |
| Deadlift | none | 0.11% skill | 3 → 1 |
| Orbit | none | 0.26% skill | 2 → 2 |
| Apogee | 0.01% fluke, the putt at the flag | 0.04% closer, never | 1 → 2 |

`stage` (a pad rounded all the way to a disc) and `meteor` (a block on a green
drawn as a stone — a `crag` may not stand on one) are the two helpers it added
to courses.js. A well with no ground under it is drawn at the yard's level, and
it pulls on a ball in the air as on the ground, which is all Apogee needed.

There is no water anywhere on the yard, and that is the honest choice rather
than a saving: a ball that leaves the ground falls past `OOB_Y` and comes back
as a stroke, which is the same price a splash costs on a course that has a sea
to lose it in.

#### Every Way Up

The owner: "build some cool maps!" (v1.337.0). Six holes on a space station
(`station` theme: black sky, stars, the Earth ahead), every one a gravity hole
(`faces`): physics plays the flat net and `render.js` folds it, so the ball
rolls up walls, across ceilings and round the outside of blocks. The other
gravity holes only ever turned up and over; these are the folds nobody had
built: a pin on a wall and a hump that leans both ways. The other four have
no folds any more: fans, a helix, a flying saucer and a horde.

| # | Hole | Profile | Ace (coarse lab) | What it does |
| --- | --- | --- | --- | --- |
| 1 | Bulkhead | +90 | 0.31% opener | The pin is on the wall, a round plate with no rail along its top: too firm goes over into space. Two beacons before the flag (v1.531.0; it was an L with a 45° bank). |
| 2 | Over the Hump | +35 −35 −35 +35 | 5 in 14 | Over a hump whose faces lean at 35° (`HUMP`), the pin behind it and off to one side; the top has open sides. To v1.545.0 a block with sheer sides. |
| 3 | Wind Tunnel | none | 4 in 100 | Two fans (`breeze`) steer the ball round an open hatch and back to the pin (`WIND`, v1.587.0). A firmer putt is moved less, so each weight has its own line. To v1.586 it was Giant Steps, up two risers. |
| 4 | The Helix | none | 3 in 14 | A ramp winds up round a mast to a pin on top (`HELIX`, the ground field `helix`), a door sliding across it halfway. Deck plate, so the climb is one stroke. To v1.545.0 it was Blast Doors, up the wall and across the ceiling. |
| 5 | Beam Me Up | none | 1.2 in 100 | A flying saucer's beam (`ABDUCT`, `hole.saucer`). A ball that stops in the circle is lifted across to a green out in space, and where it lay in the circle is where it lands by the pin; on the little flag it drops in (v1.593.0). To v1.592 it was Inside Out, over a ceiling and on to the roof. |
| 6 | Invaders | none | 3 in 100 | Three rows of creatures march across the way (`HORDE`); each one hit costs pace and is gone for the hole, and past the pin the floor ends (v1.593.0). To v1.592 it was Overhang, up a leaning wall. |

The ace column of holes 2 and 4 is the bot with hands. `FOLD_MAX` is 20
segments, so a hole may have up to nine hinges.

**The steady camera** (`faces.view`, or `hole.view` on a hole with no folds;
`render.js` → `viewCamera`, v1.546.0). The carried seat went round every bend
with the ball, and the owner: "Camera is nauseous. Have to smooth it down. And
the zoom in also werid". A view is a crane shot instead: a list of seats along
the net, `{ z, el, az, d, up, mid }` (elevation, side, distance, how far up to
look, how much to lean the look to the hole's middle), blended by where the
ball is. World up is always up, the eye and the look are critically damped
springs, and nothing cuts or closes in. Two rules for the hole under it: no
face the ball plays on may point away from the one side the camera can sit on
(that is why the block and the underside went), and the whole of it should
fit in a phone's width. Folded holes without a `view` (Little
Planet, Upside Down) keep the carried seat.

Putter and mallet only, as on every gravity hole.

### Curio Hall: three halls (v1.354.0)

The owner, on the three Freeform courses (2026-12-07): "I don't think any of
the map except the 'record player' was a fun or good map. Xylophone could have
been?" — and on Prism Pavilion, "That is only map that have been fun and
interesting … consolidate the best into a adventure golf instead". The other
Prism holes scored 1–4 (Periscope "hard and too tight", Kaleidoscope "this
whole course is bad", Whispering Gallery "boring", The Dish "too easy",
Lighthouse "can be tighter"); on Fractal Gardens, Space Filler was "hard with
par 3" and Sierpinski too hard. So Fractal Gardens, Prism Pavilion and Encore
Hall are gone from `G3.COURSES`, and what was worth keeping is one adventure
course of six in three halls.

**A room a hall.** `life.js` builds each hall a set piece across the far end
and a floor of its own (`concertHall`, `glassHall`, `waterGarden`, v1.547.0; the
owner: "Backgrounds could be imtpvenmed on these courers"). `hallOf` gives a set
its own frame, square to the line from the tee to the cup, clear of the hole's
box; its materials ignore the fog, which is what kept the halls black.

**A theme a hole.** A course may carry `themes`, one theme name a hole, beside
its `theme` (the first hall, what the picker card is drawn in). `game.js →
themeAt` already read it for Portals deals; the hole is built, the weather
picked and the portal opened in that hole's theme. `G3.themeOf(course, i)` is
the one way to ask, and the showcase deal and `turntable.html` use it, so a
Curio hole dealt into a mix is drawn in its own hall. The flag follows the
theme (`flag.js → THEME_DESIGN`), so each hall has its own.

| # | Hole | Hall | Par | Aces | Bold line / safe way |
| --- | --- | --- | --- | --- | --- |
| 1 | Record Player | music room (`stage`) | 2 | 0.85% (opener) | Kept as it was: aim wide and let the record turn you in past the tone arm. |
| 2 | Xylophone | music room | 3 | 6 in 14 | The instrument laid on the floor. Every bar is sprung (`spring`, `note`, `key`), so the ball hops bar to bar and plays the scale to a round plate with the pin; the bars get shorter and have nothing at their ends (v1.547.0; a frame of ringing walls round a mallet before). |
| 3 | Prism | hall of light (`prism`) | 3 | 0.37% | Kept as it was (the owner's 7/10): the glass is a belt, and a soft putt bends further than a firm one. |
| 4 | Lighthouse | hall of light | 3 | 0.10% | Tighter, as asked: the room 3.8 across (was 6.5), the lamp on the line, the beam round once every twelve seconds, and the cup in an alcove behind a 1.9 neck. Bold: one bank off the mirror wall, timed past the beam. Safe: creep round the wall under the beam. The neck is what stopped a putt that stalled short of the lamp being swept round the mirror by the beam and into the old wide-mouthed alcove — the lab's "straight putt drops", 66% on the old room. |
| 5 | Möbius | water garden (`dream`) | 3 | 9 in 14 | Two lily pads (turntables on rubber) turning against each other: the first swings the ball wide, the second swings it back to the pin, off to one side (v1.547.0; a hairpin with a pipe in it before). |
| 6 | The Labyrinth | water garden | 3 | the whole maze in one go | A wooden labyrinth board (v1.572.0, in place of Zeno’s Bridge): the putt gets the ball on to it, and from there the player leans the board with a thumb, round two strips and past six holes to the cup, all in the one stroke. The bot works it along the painted line and mostly gets round, so its average says nothing about how hard it is. |

Shares are `tools/hole-lab.mjs curio` (0.5° × 50 weights). The numbers each
hole was tuned to are the `XYLO`, `LIGHT`, `MOBIUS` and `MAZE` rows above
`curio` in courses.js. The sections below are the vocabulary the halls are
still written in (`form`/`SD`, `note`, `mirror`); the courses they describe
are retired.

### Freeform golf: holes drawn as pictures

*Retired into [Curio Hall](#curio-hall-three-halls-v13540) (v1.354.0); the
vocabulary below is still what its holes are drawn in.*

The owner (v1.319.0): "reinvent the way we do mini golf maps … more cool and
out there maps". Every other hole is written as ground — so many boxes, discs
and roads. A freeform hole is written as a **picture**: one signed distance
function (negative inside, positive outside), and the floor, its outline and
every rail on it fall out of that.

- **`SD`** (courses.js, "drawn shapes") is the vocabulary: `disc`, `ring`,
  `box`, `stroke` (a line through points, grown to a width), `poly`, and
  `union`, `cut`, `inter`, `grow`. A spiral is a disc with a stroke cut out,
  a fractal is a triangle with triangles cut out again and again.
- **`form(f, opts)`** samples it once on a grid (`res`, 0.1 by default, over
  `box`) and makes a pad with `mask` and `rings`. The author's function is
  never called again. `physics.maskHas` reads the grid back bilinearly;
  the grid's marching squares (`marchRings`) are the outline `render.maskShape`
  extrudes and the line `maskRails` lays rails along, so the edge the ball
  rolls off is the edge drawn. Specks under four cells across are wiped from
  the grid. One shape is one piece of ground (with any number of holes in it);
  its level and tilt are a pad's `y`, `sx`, `sz` — flat or planar only, since
  a field on a shape would need a terrain path nobody has written. `open`
  leaves it unrailed; `openHoles` leaves its holes unrailed, so they are drops.
- **Rails** follow the edge walk's rule: a neighbour within 0.3 or above is
  ground that carries on, anything lower is railed, a `gaps` rectangle opens
  it. A rail runs a half-thickness past an outside corner and not past an
  inside one, and is never shorter than its own thickness.
- **Voronoi cells** (`form` with `cell: { seeds, i }`): three cells meet at
  a point no grid interpolates, so a cell's grid is drawn a cell wide and
  `physics.cellHas` (nearest seed, lower index on a tie) has the last word —
  a tiling with no pinholes and no overlaps. The cell function is the squared
  distance difference, linear across each edge, so neighbours' rings agree.
- **Turning rings** (`dial`, `wall.orbit = { x, z, w, r, phase, ring }`): the
  fifth way a wall moves. Every chord of a ring orbits the middle at ω, and
  the renderer draws the ring as one curved mesh (`render.addDial`). A ball
  stopped in a ring's track is not at rest (`physics.inOrbit`); the bot's
  waits on a ring hole span the slowest ring's turn.
- `audit.js` leaves shapes to `tests.html`, as it does roads and discs: its
  seam and crack rules walk a pad's box, and a shape's box is not its outline.

| # | Hole | What it is |
| --- | --- | --- |
| 1 | Crazy Paving | Twenty Voronoi cells at their own levels, steps of 0.2 (one-way drops); two steps or more is railed, so the cracks make the rails. A bank off either side round the central plinth is the ace. |
| 2 | Nautilus | A logarithmic-spiral shell growing threefold a turn, four septa with doors at the outer wall; a full mallet that rides the shell through two doors finishes at the pin. |
| 3 | Space Filler | The order-2 Hilbert curve as a floating lane, 45 units along it and 9 across: the strong wedge is in the bag for the carry, and a straight chip at the flag can drop (the bold line, so allowed). |
| 4 | Sierpinski | Three levels of holes to the water, a round tee and a round green on two corners. Played in two. |
| 5 | The Vault | Rings at 16, 12 and 8 s a turn, the middle one reversed; every 48 s (first at 4 s) all three doors face the tee and a firm straight putt drops — the combination is the ace, so this clocked hole is not on the suite's straight-putt list. |
| 6 | Mandelbrot | The set as a railless island, tilted to fall right, two bays bitten out to pinch the neck to a door's width. Played in two. |

Hole lab (coarse, v1.319.0): aces 0.078%, 0.044%, 0.267% (wedge), none, 0.086% (at the alignment), none; the bot holes every one in one to three.

### Encore Hall: instruments

*Retired (v1.354.0): Record Player and Xylophone live on in
[Curio Hall](#curio-hall-three-halls-v13540).*

The owner, after Prism Pavilion (v1.326.0): "what would be a fun map!" The
third freeform course is six instruments on a concert stage, each drawn as
itself and each one **played by the ball**. That is the new piece, and it is
general:

- **A pad with a `note`** sounds once as the ball rolls on to it
  (physics `events.keyed`, off `world.keyPad`): a key, a fret, a valve.
- **A wall with a `note`** sounds when it is struck rather than leant on
  (`events.chimed`, at more than 0.3 into it): a bar, a drum, a cymbal. A
  pop bumper with a note plays it instead of the coil's pop.
- `audio.note(n, speed)` voices a note — `{ f, voice }`, the voice one of
  piano, bar, pluck, brass, drum, snare, cymbal — louder the faster the ball.

And four smaller pieces:

- **Inlays in a drawn shape.** The keys and the frets were first drawn as
  pads side by side, and every seam where three met grew a stub of rail.
  Now the instrument is one railed shape and the pieces are `inlay` +
  `open` pads laid into it, which take the tie (`physics.surfaceUnder`).
  The audit's `sliver-pad` lets a drawn inlay be narrower than the ball:
  the ground under it holds the ball by itself.
- **`wall.tint`**: a wall in a lacquer of its own colour (`render.wallMat`)
  — the xylophone's rainbow, the piano's fallboard.
- **A drum** (`wall.drum`) is a pop bumper drawn as a shell, hoops and a
  head that is its lamp; **a cymbal** (`wall.cymbal`, the disc's radius) is
  a post on a stand under a brass disc.
- **A record** (`pad.record`) is a turntable drawn as vinyl: grooves, a
  label with a stripe so the turning reads, a hole left for the cup at the
  spindle (`render.addRecord`).

| # | Hole | What it is |
| --- | --- | --- |
| 1 | Grand Piano | The tee at the bass end of the keys, the fallboard behind them: along an octave of C major (the sharps at the back), round the treble corner, and up the bentside, which bends the ball in and lets it go at the tail. |
| 2 | Xylophone | A trapezoid whose rails are fourteen bars in a rainbow and a pentatonic scale; a mallet lies down the middle with its head on the line. Bank it, and hear the bank. Par 2. |
| 3 | Record Player | The cup at the spindle of a record turning at 0.8 rad/s, the tone arm across the line from the tee. Aim wide and let the record turn you in. Par 2. |
| 4 | French Horn | A lead pipe with three valves, round the tuning slide's bend and back into the bell. A valve is a speed tile in its casing — a note and a push — and the bend wants the pace. |
| 5 | Guitar | Down the neck over ten frets (a slide up from the open E), wide of the sound hole — a pipe back to the headstock — to a cup in front of the bridge. |
| 6 | Drum Kit | The cup is the throne; a kick drum, two toms, a snare and a floor tom round it are pop bumpers that play, and three cymbals crash. |

The horn's valves blocked the pipe in the first two drafts — pistons
sliding across it, then blades turning in the casings — and three of
anything across a pipe that narrow shut it: the bot could not get past the
first in ten, and a piston closing on a rail squeezed the ball out through
it. As speed tiles they are the way round instead of the thing in it.

Hole lab (coarse, v1.326.0): aces 0.42%, 0.44%, 0.67% (a putter can, off
the record), 0.19%, 0.05%, 0.03%; the bot holes five in one and the guitar
in two, and no putt at the flag drops.

The same release looked at Prism Pavilion close up and fixed what that
showed: its floor was meant to be near black and came out royal blue (the
lit materials take a hex as a linear albedo, so `#08071a` was not dark),
its mirror rails could not be told from its plain ones (they glow cyan now),
and its glass belt's chevrons were cyan on white ice (`pad.mark` paints them
violet, and a drawn belt's chevrons are smaller and closer).

### Prism Pavilion: optics

*Retired (v1.354.0): Prism and a tighter Lighthouse live on in
[Curio Hall](#curio-hall-three-halls-v13540).*

The owner, after Fractal Gardens (v1.323.0): "More cool maps!" The second
freeform course draws its holes from optics, and that needed one new
material: **the mirror**. A wall of kind `mirror` gives back
`CONFIG.MIRROR` (0.9) of the speed into it where a rail gives 0.62, so the
angle out is nearly the angle in, and geometry that focuses light focuses a
golf ball. `form`'s `mirror` silvers a shape's rails — `true`, `'outer'`, or
a function of a rail's middle for part of an outline — and its `tol` keeps a
curve's facets short enough to aim off (a mirror is only as true as its
chords). A curved mirror is drawn a ball's radius outside its curve
(`SD.grow(…, BALL_R)`), so it is the ball's middle that meets the true curve.

Mirror rooms are billiard tables, and at 1.0 the first draft gave the game
away: an overhit ball pinballed round until it found the cup. At 0.9 an overhit
still comes round, but not for ever.

Three more pieces came with it, all general:

- **`pillar`** (courses.js): a round column of tinted glass, round to the
  ball as a post is (`physics.isPost`) with a rail's give.
- **`pad.tint`**: a pad drawn in one colour of felt, its kind's own top
  without the grass map or the blades (`render.addPad`). The prism's spectrum.
- **A drawn belt**: a `form` pad with a `push` gets rows of chevrons across
  its box, each shown only where all of it is on the shape (`render.onMask`).

And a fix to the edge walk round a drawn shape: `maskRails` now asks about a
side a unit at a time (`SIDE`), since one side can be half against a
neighbour and half over nothing.

| # | Hole | What it is |
| --- | --- | --- |
| 1 | Whispering Gallery | An ellipse, tee and cup on its two foci, a column between. The far cap is silvered: any line off it comes back through the cup, and every such line is the same length. Par 2. |
| 2 | The Dish | A parabolic end wall with its focus on the cup and a screen in front of it. Straight up the lane, parallel to the axis, and the dish sends it back over the screen. |
| 3 | Periscope | A Z of lane turned by two mirrors at 45°, a column on the middle line; the sides are mirrors too, so bank it. |
| 4 | Kaleidoscope | Three mirrors at 60° and seven glass beads in the toy's own symmetry. |
| 5 | Prism | A glass triangle that is a belt pushing across the line, so a slow ball bends further than a quick one, into a fan of seven coloured bands; the cup is in the green. |
| 6 | Lighthouse | A round mirrored room and a mirror bar turning through its middle every twelve seconds, stopping short of the wall, so a ball can creep round the rim under it. Clocked. |

Hole lab (coarse, v1.323.0): aces 1.23% (the trick hole; the dish's and
the gallery's focus are generous by nature), 0.79%, 0.21%, 0.26%, 0.19%,
0.03% (at four moments); the bot holes each in one or two.

### Ashdown Park

The first of the three long-game courses, and it is the same game — same
solver, same pads, same walls, same bag. What changes is that a hole is now longer than one
swing, so where the ball *stops* starts to matter as much as where it is going.

The numbers it is built against, measured off a flat lie at full power:

| | Putter | Driver | 5 Iron | 7 Iron | 9 Iron | Pitch | Wedge |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Green | 8.0 | 52.6 | 34.6 | 23.2 | 18.4 | 14.0 | 14.8 |
| Fairway | 5.5 | 41.4 | 27.0 | 17.9 | 14.1 | 10.5 | 11.2 |
| Rough | 3.4 | 36.1 | 23.6 | 15.8 | 12.4 | 9.2 | 9.9 |
| Sand | 2.6 | 34.9 | 23.0 | 15.5 | 12.2 | 9.1 | 9.7 |

The sand row was the wrong way round until v1.240.0: sand landed on the
felt's bounce, so a drive into a bunker hopped out of it and finished past
the same drive on the fairway (43.8). It plugs now (`LANDING.sand`: next to
no bounce) and lets a rolling ball go a little further than it did
(`FRICTION.sand` 0.004 to 0.02).

(Measured at the current release. The course was first built when the driver was
a 10° club carrying 19.4, so the figures quoted in the rest of this section are
that bag's.)

Carry is the same everywhere — 31.4 for the driver, 20.7 and 13.9 and 11.0 for
the irons, 8.1 and 7.5 for the two wedges — and what the surface decides is what
happens after it.
Fairway and rough have landings of their own (`CONFIG.LANDING`): turf takes far
more off a first bounce than a felt green does, so a drive on to grass hops once,
runs, and stops, where with one figure for every surface a drive off a bluff
carried thirty units and then hopped another twelve over whatever lay where it
came down. With that, no hazard at the end of a drive could ever be in play.

Off a bluff all of it goes further, and the course is built on bluffs: four
units of fall turns a driver's 19 units of carry into about 30. So a par 3 here
is about twenty units and one full club, a par 4 is fifty to sixty — a drive and
an approach — and the par 5 is seventy-five, which is three shots for anybody
and a lay-up for everybody. Missing the fairway does not lose the ball. It loses
the club you wanted to hit next, which is a better punishment because you have
to keep playing with it.

The hazards are where the shots come down rather than where a 6° skim used to
stop, which is the whole of the 2026 rebuild (PLAN.md §0) and the reason the bot
no longer drives any green on the course: `tools/par-check.mjs` measures it.

| # | Hole | Par | What it asks | Borrowed from |
| --- | --- | --- | --- | --- |
| 1 | Opening Drive | 4 | Four units down off a bluff and over a crest, with a seven-unit burn lying across the hole exactly where a full drive comes down. Throttle the drive to stop short of it, then carry the water to a green two units up on a shelf. | |
| 2 | Long Meadow | 5 | A belt of sand twelve units deep where the drive lands, and since v1.571.0 a brook that comes in behind it and winds up the middle of the meadow between two fairways: the left one is the straight line and crosses the water again at its end, the right one is the long way and stays dry. Fourteen units longer, so two drivers no longer reach the green. Bot with hands 3.75 → 4.17. Since v1.622.0 a hot-air balloon stands past the sand, right of the line, and flies the ball that finds it up the meadow, and the hole is 29 units longer. | Hell's Half Acre, Pine Valley 7 |
| 3 | The Elbow | 4 | A real dogleg: north off the east bluff, then hard left along the top to a green on a shelf. The inside of the corner is a thick wood on a knoll and a hollow (v1.232.0) — go round, or carry the whole of it; a ball that comes down short is among a hundred trunks. | Heathland pine courses |
| 4 | Over the Water | 3 | An island green (v1.232.0): off the bluff, over a lake that fills the floor of the park, to a round green with water all round it and a walkway out at the back. The dry way is the drop zone on the east shore (left from the tee) and a pitch over the channel. | TPC Sawgrass 17 |
| 5 | The Dell | 3 | Off a bluff to a Biarritz green (v1.585.0): two plateaus with a trench the whole way across between them, a long bunker down either side and the pin on the far half. Short is a putt down and up again (bot with hands 2.06 → 2.25). | The name, from Lahinch 5; the green, from Biarritz 3 |
| 6 | Homeward | 4 | From a tee up on its shelf, down on to one lake with an island of fairway in the middle of it (v1.578.0; it was a straight lane beside five pools). A full drive on to the island leaves a middle iron; the dry strip down the right stops at an arm of the lake and leaves a wood over it. The green stands on a peninsula, with the lake round its side and its back, a knob either side of the saddle pin and a pot bunker each side of its front. Bot with hands 3.38 → 3.83, a splash every five rounds. | Cape, TPC Sawgrass 18 |

The card climbs (see [The order the holes are in](#the-order-the-holes-are-in)):
an opener whose only carry is the second shot, then a par 5 that is a grind
rather than a terror, then the dogleg, and only then the two short holes that
will actually take a ball off you — the pond, and the one you cannot see the
bottom of the flag on. Homeward is last because it is the only hole here where
both full shots are over water.

### No fence on the long game

Ashdown Park and Dunmore Heath were fenced for two versions, and it was never a
decision: `bands` writes a property, `enclose` fences a property, and nobody had
asked whether a full-size hole wanted one. It does not. A rail down both sides
of a parkland hole is a bathtub with trees painted on it. It stops the ball
where a real course would let it run, it reads as a kerb from the tee, and six
holes on a hillside come out looking like six lanes of mini golf drawn wide.

Whinstone had been playing the other way since it was built, and the reason it
could is nothing to do with being a links: its ground simply runs a dozen units
past its boundary in every direction, so there is somewhere for a ball that
crosses the line to *be*. `commons` gives a hole written in rows the same thing
without rewriting the hole:

```js
var park = commons(0, [
    [5,  [4, rgh], [9, fwy], [7, rgh]],
    [13, [4, rgh], [9, fwy], [7, rgh]],
    [9,  [5, rgh], [11, grn], [4, rgh]]
]);                                   // → { pads, fence }
```

Every row grows a margin of rough on both ends, a flat apron goes in before the
first row and after the last, and the x origin moves out to `-m` so every
coordinate the hole was already written in is exactly where it was. What comes
back is the ground *and* the property line the rows describe, which the hole
hands straight to `fence`.

The margins belonging to the **rows** is the whole trick. A strip of country
leaves the property at exactly the height and the tilt of the row it continues,
so there is no step anywhere down either side of the hole — and therefore
nothing for `enclose` to build a rail on even if it were asked. The head apron
stands at the level the first row starts from and the tail apron carries on at
the level the last one ended, so the two ends are seamless as well. Terraces,
climbs and cross-falls all survive it: the hillside on **The Beacon** simply
runs off across the country now, because the rows that climb are the rows that
were widened.

One hole in twelve wants less country on one side, which is why the four margins
are settable separately: ground that falls across the hole to a lake would go
on falling past it, and a full apron there would finish under the water.

What this changed about playing them is not subtle, and it was free: a ball that
used to bounce off a rail and stay on the hole now runs on into country, and out
of bounds is a line you may cross and are only punished for stopping beyond. The
tests grew a matching assertion — an open hole must have ground outside its own
boundary on every side, because a fence with a cliff behind it is just a rail
that costs a stroke.

**The park is on a hill.** The first pass at this course was flat, and flat is
what a floor plan gets you: six corridors of mown grass with a bunker where the
interest was supposed to be. Whinstone Links, two courses later, is the argument
against it — a hole whose ground is doing something is a hole you have to read
before you can play it. So the height comes from three places that stack rather
than compete:

- **`bands` rows tilt**, and carry their level into the next row. Write the
  rises and the terraces follow, so a hole falls off a bluff or climbs to a
  shelf and the change of level is real ground rather than a step with a fence
  on it. The tilt belongs to the *row* rather than to the cell for the one
  reason that could go wrong with it: every cell in a row shares a z-range, so a
  row-wide tilt leaves every west–east seam exactly where it was and `enclose`
  still finds no rail between a fairway and its rough.
- **`shape` lays one landform field across every pad**, exactly as it does on
  Dunmore, so a crest or a gathering hollow runs clean from the rough to the
  fairway and back.
- **`tilt` puts a whole hole on the side of a hill** — the one piece of golf
  ground `bands` could never write, because a slope *across* the hole is a slope
  within every row and a cell that tilted west to east would end at a different
  height from the cell beside it. Lifting every pad by the plane's own height at
  its corner is what fixes that: the surfaces still meet where they used to, and
  a hole on it drains to one side, with a sidehill lie for every approach.
  (**Homeward** had it until v1.578.0; its lake is one level sheet now.)

Two of the greens are round — discs laid into the ground the way the links
greens are — and the reason is not decoration. A rectangle has a near edge and a
far edge and the same answer from every angle; a circle in a ring of trouble has
a side you should be on, and finding it is the shot. The rule that comes with
one is absolute and the tests enforce it: **nothing in the field may roll under
an inlay.** An inlay wins a *tie* in `surfaceUnder` and loses outright to ground
that has been lifted above it, so a hump reaching under a green would turn the
middle of that green into fairway.

Trees are real: the trunk is a wall the ball bounces off, and the canopy over
it is drawn by `render.js` from a hash of where the tree stands, so a treeline
is a treeline rather than a row of identical bollards, and it is the same one
every time the hole is loaded. The canopy is not solid, because nothing in the
bag can reach it — a solid one would only mean the ball stopping in mid-air.

### Whinstone Links

The course that stopped being a floor plan, and the one the other two long
courses learned from. Every mini and crazy hole is rectangles of ground with
fences round them; this is a single piece of rolling country running past the
fog in every direction, and what keeps you on the hole is a line of white
stakes. Ashdown and Dunmore borrow the boundary through `commons` (see
[No fence on the long game](#no-fence-on-the-long-game)); what they cannot
borrow is the ground, and out here the ground is the whole course.

Three things had to exist for it, and each of them is small:

**Ground that curves.** A pad may carry a list of humps — `{ cx, cz, r, a }`,
a rise of `a` fading to nothing at radius `r` — and its height is the plane
plus all of them. The profile is a raised cosine, `a·(cos πt + 1)/2`, chosen
because it is flat at the top *and* flat where it meets the ground: a crease at
the summit would be a ridge the ball feels and nobody drew, and a crease at the
foot would be a step at the bottom of every hill on the course. Negative `a` is
a hollow, and overlapping humps simply add, which is how a dune field is
written.

Nothing else in the solver changed, because the solver only ever asked the
ground two questions — how high is it here, and which way does it fall — and
the second one now comes from `padGrad` instead of from a pad's own tilt. A
ramp, a breaking green and a sandhill are still one code path. `tests.html`
checks the gradient against a finite difference of the height at four hundred
points across two overlapping humps, which is the one thing that could silently
be wrong: get it backwards and the ball rolls uphill on a picture of a slope.

**Friction that holds.** Until this course the only friction in the game was
drag — proportional to speed, and therefore *zero* at zero speed, which says
nothing whatever about a ball that has stopped. A ball could never rest on a
slope, because gravity always wins against nothing, and the game papered over
it with a timer that froze anything slow for long enough. That is why a ball
used to sit halfway up a ramp looking like a bug: it was one.

`CONFIG.HOLD` is the second number — the steepest gradient each surface will
hold a stopped ball on, which is the tangent of an angle of repose. A slow ball
is at rest when its lie is inside that and otherwise keeps creeping downhill
until it finds somewhere that is. This is what makes a hump a hazard rather
than decoration, and it is the difference between terrain you look at and
terrain you play.

The green's figure is 0.22, which is steep for a green and is not a free
choice: the cup on Tidewater's old **Short Side** sat on a lie of 0.16, and a
green that will not hold a ball beside its own hole is a green nobody can putt
on. It was 0.18 — with the fairway at 0.26 and the rough at 0.40 — until a slow
ball on a bank kept creeping off it once too often. There is an assertion to that effect over every cup in the game. Two older
holes were quietly fixed by the change — **Step Up**'s blurb has always
promised that half measures roll back to you, and until now they stopped on the
ramp instead.

**A boundary that is a rule.** With no fence and no cliff, nothing physical
stops the ball, so out of bounds is `hole.fence`: a rectangle, checked once,
when the ball comes to rest. Cross the line and come back and you are fine,
which is what a white stake means. The stakes themselves are scenery and the
ball goes straight through them, because a stake that bounced it back would be
a wall telling a lie about the rule it is there to mark.

The greens are discs — `circle()` — laid *into* the ground rather than cut out
of it, which needed the one genuine exception to "pads must not overlap": a pad
marked `inlay` wins a height tie in `surfaceUnder`. It is a safe exception
because an inlay only ever changes what the ground is *made of* underfoot,
never where it is, and the tests walk every overlap to insist on exactly that.
The alternative was cutting a circular hole in a rectangle, and there is no
rectangle that does that.

**A disc is not quite a circle.** Every one of them carries three low harmonics
on its rim — two, three and five lobes, phased off its own position so a hole
looks the same on every load and no two discs come out as the same shape turned
round — and `physics.padRadius` is the single function that says where that rim
is. The renderer builds its outline from it, the ball rolls off it, the minimap
samples it, and the inspector draws it, so there is no second opinion about
where a green stops.

The wave only ever bites **inwards**: the radius runs from `r` down to
`r(1 - 2·WAVE)` and never out past `r`. That bound is what makes the shape free.
Every clearance on a hole is measured against the disc's own `r` — the dune
field is told to keep away from a green by radius, a cup is asserted to have
room inside one, the tests walk a green's rim looking for the boundary — and a
shape that stays inside that circle cannot invalidate any of them.

**Rebuilt for the bag in 2026** (PLAN.md §0), on the same recipe as Ashdown
Park and the same distances (see its table). Most of Whinstone is played off
flat tees, so a full drive is the fairway's 31.5 with the dunes adding or taking
a few, and the par 4s are 52 to 59 units — a drive and an approach — with the
par 5 85 round its corner. The one tee up in the dunes is Burnside's, three
units on a hump, which puts about six units on a full drive and is the reason its
pool can be taken on at all. Water went from one hole to four, and no two
greens are the same shape of problem: a shelf, a bowl, a long thin strip, a
green behind a pool, an island and a point between sand and water.

| # | Hole | Par | What it asks |
| --- | --- | --- | --- |
| 1 | The Whins | 4 | A ring of standing stones in the left of the landing, open towards the tee, with a rift in its floor: a drive that comes down inside falls out of the sky at a pair of stones a mid iron short of the green. Miss by a yard and the stones knock it away. The wide way is past it on the right, beside two pots, with a long second. The green is on a shelf a unit up, and short runs back down the bank. | The owner found it too short. Since v1.397.0 the tee is seven units further back, and since v1.609.0 the green is thirteen further on.
| 2 | The Punchbowl | 4 | Off a dune, over a burn that slants up through the landing, into a bed of bare sand where a whirlwind goes to and fro: it picks a drive up and throws it on over the dunes. Then a long second to a green in a ring of humps, split by a ridge. | v1.628.0, 44 units longer (the owner: "too short or driver is too long"). |
| 3 | The Sandhill | 4 | One great sandhill on the line, its face to the tee blown out to sand (v1.557.0). The fairway parts round it, narrow on the right and wider on the left, a pot at the end of each; the tee stands on a dune so the flag shows over it. Then the longest, thinnest green on the course between two bunkers. |
| 4 | Burnside | 4 | Off a tee up in the dunes and hard right round a winding burn (a pool until v1.359.0). Go up the left and round, or carry the burn across the corner and land on the island of rough it bends round; it waits again short and right of the green. Sixty-nine units since v1.277.0, and the stakes stand back out of the picture. |
| 5 | The Ait | 3 | Two islands in one burn, the pin on the little one, off a dune thirty-four units back (v1.472.0): fly it all the way, or land on the big one and pitch across the neck. Bot with hands 1.88 → 2.38. Since v1.523.0 each island is a `mound`: its rim is drawn down under the ground by a `channel` with a negative height, so grass runs to the water where there was a bare step. |
| 6 | Elbow Point | 5 | Two pots in the landing ground and the stakes close on the right, then hard left round a pool lying in country that is not the golf course. The second is the wager: round the corner, or across the end of the pool. The green is out on the point, a long bunker across its front and water close behind. |

**Banks, not ramps (v1.564.0).** A row with `sz` of 0.2 or more was drawn as it
is written: a plane the width of the hole with a ruled line along its foot and
its brow (the owner on High Pasture: "still unrefined and symmetrical and
straight lines"). `naturalBanks` in `courses.js` lays a `bank` bump over each
(`physics.bankAt`): both lines weave, the ground eases over them, the levels
either side stay as the rows say. 22 long holes have one; the bot's scores did
not move. A fairway may not be steeper than it holds a ball, so next to one the
line hardly moves: put a rough row two or three deep between them and say
`reach: [before, after]`. A fairway on the ramp itself, or `ruled: true`, keeps
the plane; so do the holes scored 7 or more. For rock behind a green use
`peak`, not `granite`, and keep it inside the property's ground (12 past the
last row), or the country climbs up through its back.

**Gorse in play (v1.557.0).** Shrubs are scenery and stand out of bounds, because
a ball rolls through them. The Whins' gorse is in play, so `whin(pads, lobes,
seed)` gives every bush an `unseen` wall for the hole's `extra`, and `dressWhin`
adds the bushes once it is built. A dogleg whose flag is behind a rock or a pool
sets `aim: { x, z }`, the point the tee looks at (Two Valleys, Elbow Point).

**The standing stones (v1.609.0, `henge()` in courses.js).** The Whins has the game's own name on it: a rift. It is a `pipe` in `hole.warps` with three things a mini hole's has not. `pace`: every ball leaves alike, or a drive that goes in fast would run on to the green. `sky`: it lets go from five units up, and the far rift is never shut, so the tee shows where the ring leads. `size`: how big that one is drawn. A hole whose warp has a `sky` keeps the bot's long-game filter and the director's camera; only a shot that goes down the rift is watched from the pipe's own seat (render-camera.js, `watchWarp`). The floor is a dish a unit deep: with 0.8 a ball could lie inside the ring and never go down. The tall stones and lintels stand at the back, because a driver comes down so flat that a gate in front of the rift stopped every straight one. The picture is `js/render-henge.js`. Bot with hands 3.38 → 3.77.

**Sculpted greens (v1.507.0, PLAN.md §0).** The Whins has a false front under a plateau, The Punchbowl two hollows with a slanted ridge between them, The Sandhill a swale across its waist, Burnside a turtleback, The Ait a saddle between two knobs, and Elbow Point two tiers with the pin on the far one. The human bot went from 18.9 to 20.9 against par 23.

The punchbowl comes second because it is the one hole out here that *helps* —
the banks feed a poor shot back to the pin — and the island comes fifth because
it is the only one that will not take a lay-up for an answer.

**The hole that used to be third was called Stake and Ditch, and it was a
corridor.** One strip of fairway, a green at the end of it, a bunker either
side and a boundary drawn tight down the right — and the boundary was the whole
hole, which is to say the whole hole was a rule rather than a piece of ground.
Measured against its neighbours it was also the flattest thing on the property
by a factor of three: a unit and a quarter of relief where the rest of the
course has three and a half, on a course whose entire argument is that the
ground is the hazard.

So the stakes stayed and the ground arrived. `massif` puts a dune the size of a
hill down the right of **The Sandhill** — whinstone is the rock the course is
named for, which is why there are outcrops on the crest of it — and the
boundary runs along its foot, so the two halves of the hole are one question
instead of two. A dune this size cannot be flown and is not meant to be:
nothing in the bag gets above about three units, so four and a half of sandhill
is a thing you go round. What it does instead is throw anything that lands on
its flank straight back down — into the fairway if you were lucky and over the
line if you were not.

**What bends a links dogleg.** There are no trees on a links, so the two
doglegs are bent by water and by the boundary together: a pool in the inside
of the corner, and stakes round the back of it. `fence` may be a *list* of
rectangles, in-bounds is inside any of them, and two overlapping rectangles make
an L whose inside corner is simply not the golf course. The stakes know it — a
stake is skipped where its edge falls inside another rectangle, because the line
through the middle of an elbow is not a boundary and a row of posts across it
would be describing a wall that is not there. You may still fly the corner, and
the pool is what decides how much of it: carry falls off with the square of the
speed, so the further across the water a line goes, the less of a margin it
has. Burnside's pool is in reach only because its tee is up in the dunes.

**A burn in play is dressed like the creek past the stakes** (v1.359.0, the
owner on the scenery creek round Burnside: "That should be part of maps
design instead of just being background decor"). `courses.burn` hands its
lobes the line it was laid along, `pond` passes it on as the water's `line`
and `lineR`, and `render.js → dressBurn` walks out from that line on both
sides to where the ground climbs out of the water and lays the creek's shore
wash and reed clumps there — no stones, which would stand on ground in play
and let the ball through. Burnside's pool became the first: a burn in from the
east stakes, across the inside of the dogleg, north up the right of the
fairway and back east short and right of the green (`BURNSIDE_BURN`, the
ground flattened along it with `keep`s so one level fills the whole of it).
The bot with hands 3.25 → 3.33, now wet about once in twelve rounds.

Burnside is no longer one of the two (v1.277.0, the owner: "Remove or lessen
the out of bounds sticks please and make hole a bit longer", after an eagle
two on the par four). Its L put a row of stakes round the back of the pool,
right where the eye goes from the tee, and the pool was doing the work
already. Its boundary is one rectangle now, out past the crags on the right
and behind the green, so the corner is water and rough and the long way round
on the right is open, if slow. And it is twelve units longer from the tee end,
the way `moor`'s `z0` was written for: the tee and its dune went back to
(13, −8) and a row of rough was added in front, so every other coordinate,
the dune field included, stays where it was. 58 → 69 units; the bot with
hands 2.92 → 3.25 a round (sixteen rounds).

**A tee up in the dunes is a hump, not a row.** A `bands` row runs the width of
the property, so a tee lifted on one is a tabletop across the whole hole with a
bank down three sides of it. Burnside's tee stands on an authored `hill` under
it instead, which `moor` passes through like any other landform, and the
fairway runs down its face. Greens and bunkers on this course are written as
`[cx, cz, r, kind, rz]` and laid with `inlay`, which reads their level off the
ground — The Whins' green is on a row that has climbed a unit, and a disc told
its height by hand would be a second copy of the height field.

**An island needed a club.** Until the 7 iron nothing in the bag carried more
than about seven and a half units, which put a ceiling on every water hazard in
the game — all of them are short ones. The Ait's burn was seven units of carry
from the tee with no lay-up (until v1.472.0, when it got its second island), because
the ground beyond it was the island and there was nothing else to aim at. A full pitch, a full wedge and most of
an iron all get there; take much off any of them and carry falls away with the
*square* of the speed while roll only falls away with the speed, so a shot that
is a club short is not a bit short, it is wet.

The dune fields are generated rather than placed, from a seed per hole, so a
hole is different from its neighbours and identical on every load — nothing in
`courses.js` may ever call `Math.random`, because a course that reshuffles
itself is a course the tests cannot make any statement about. `dunes()` is
asked for a *gradient* rather than a height, since gradient is the number
`HOLD` is compared against and therefore the number that decides how the ground
plays; the amplitude follows from the radius. It also takes a list of circles to
keep out of, because a green wants flat ground and so does a tee.

What that ends up worth, measured: the same driver from nine spots across a
fairway runs anywhere from 12 to 26 units where flat ground gives 21, and
finishes up to twelve units off the line it was aimed down.

### Hoodoo Bend

The owner (v1.439.0): "would be cool if we could create a map that requires
trick shots. Like good fades and stuff." An exception, at the owner's asking,
to "rework, don't add". It is Redstone's kit (`redrock`, `butte`, `lay`) in
paler rock, and each hole has one shot that is not a straight one, plus a
straight way that costs about a stroke.

| # | Hole | Par | The shot | Straight | Shaped |
| --- | --- | --- | --- | --- | --- |
| 1 | Banana | 4 | A driver faded round a fin | 0% | 72% |
| 2 | Behind the Door | 3 | A 5 iron drawn on to a green behind the rock | 0% | 92% |
| 3 | Stop Dead | 3 | A 9 iron with backspin, down on to a thin shelf tipping away | 40%, only soft; 0% at a full swing | 100% |
| 4 | Off the Wall | 3 | A 7 iron off a slab at 45°, round a corner | 35% without the slab | 93% |
| 5 | Slalom | 5 | A driver drawn, then a 3 wood topped under an arch | 0%, 0% | 70%, 72% |
| 6 | Corkscrew | 4 | A driver bent round either side of one tower | 5% | 85% fade, 77% draw |

The last two columns are how often the best line of its kind finishes on the
landing, struck with a hand's scatter (a throwaway script; the scatter is an
estimate). `tests.html` → "Trick shots" holds the clean versions. Three rules
came out of building it:

- **A tree never made anybody bend a ball**: it is solid only in its trunk. The
  blockers are `spire`s, ground nine to twelve units high and out of play.
- **The landing is narrower than the rock's shadow.** A straight ball that slips
  past the edge of a fin is twice as far off the line where it comes down, and
  must find only the drop. The safe island has to be somewhere else.
- **The reason for the trick is in view from the tee.** Banana scored 10: its
  rock stands on the first shot's line. Stop Dead scored 4 (v1.558.3, "What was
  the trick shot here?"): its spin came on the second shot, on to a green whose
  tilt could not be seen, with a step behind that caught every miss. Now the
  spin is the tee shot, and the shelf, its drop and the river behind it are all
  in the first view. The tilt is -0.12: at -0.16 a strike with three quarters of
  the spin starts to slide off, and at -0.09 a plain iron holds.
- **Teach the swipe, not the shot.** `hole.trick` lists the shot: where from,
  shape, clubs, aim and landing. game.js puts the club in hand and no more. It
  first shipped with the clean flight drawn as a trail of beads and the answer
  in a toast; the owner (v1.451.0) wanted "some kind of tutorial as well how to
  shape the shot (without over explaining and showing the exact draw trace
  before)". So the bag gives a lesson (game.js "the shaping lesson"): two
  bubbles the first time a hole wants a bend, one the first time it wants
  backspin and one the first time it has to stay low, with "Show me" playing a bowed, an early-released or a low-started swing in the
  pad. Doing it, or "Got it", ends a lesson for good (`SHAPING_KEY`); ignored,
  it is back on the next hole. "Show the tutorial again" brings them back.

It stands beside the driving range as its advanced play, the same owner's
words: a tile next to the Simulator, and the card after the range's on
Everything.

**The arch** (Slalom, v1.455.0). The owner: "add a shaped shott that requires a
topped low arch to clear". It took the place of a second fin that asked for
hole 1's fade again. The lintel is a wall with its `base` a unit and a bit over
the ball (kind `lintel`, render-props `addLintel`), standing over a drop: a
full topped 3 wood peaks at 1.0 and a 5 iron at 0.7, while a straight ball that
carries the drop is over 1.2 there, and one that rolls goes over the edge. Only
from the very front of the shelf does a soft straight wood sneak under (about 30 of
840 tried). Change `SHAPE.TOPPED_*` and this hole has to be measured again.

`human-check` and the caddie play straight shots only, so their cards are the
safe way round, not the trick.

### Bellwater

The owner (2026-12-25): "Innovate also on the mini golf format or have a short
long game trick new course". Read as one course that is a new way to play, so
it is an exception to "rework, don't add". The bells, the name, the look and
the numbers are picks, not the owner's.

A crazy golf machine you set off yourself, on the long game: hit the bell and
the hole changes.

| # | Hole | Par | The bell |
| --- | --- | --- | --- |
| 1 | Knock First | 3 | Opens the gate in the wall. |
| 2 | Low Tide | 3 | The flag stands in the lake. The bell lowers it, and the green comes up. |
| 3 | Let It Sleep | 3 | The gate is open and the bell shuts it. Fly over the bell and under the arch, or bend it round. |
| 4 | Two Birds | 3 | A bronze plate at 45°. One shot rings it and banks through the gate it opens. |
| 5 | While It Hums | 4 | The gate is open for 25 seconds. |
| 6 | Full Peal | 5 | Three bells. Each lowers the lake a step, and the last opens the gate. |

- **A rung bell swaps the hole.** `P.bellState(hole, rung)` gives the hole with
  those bells rung, with its own `walls` and `water`, and `world.hole` becomes
  that. Water, drops, the preview and the caddie need to know nothing about
  bells. Compare holes by `bellBase`, never by identity, where a bell may ring
  in between.
- **The caddie aims at the next bell.** `P.bellGoal(hole)` is the hole with the
  due bell as its cup (`needs` lists them in order).
- **Mode:** `once` stays rung, `swap` toggles, `timed` runs out after `secs`,
  in game seconds (the long game plays at 0.9, so 22.5 is 25 on the clock). It
  runs while the player aims.
- **A bell is never on the line of the next shot**, and it gives very little
  (`BELL_GIVE`), so the ball drops beside it.
- **A bell shot has its own seat** (`hole.watch`, render-bells `bellSeat`). The
  chase camera rode the ball into the wall and missed the gate and the lake.
- **The ground is flat on purpose**, unlike the rest of the long game (about one
  unit of relief, where the others have 2.5 or more, so that check in
  `tests.html` skips holes with bells). The height is the stone and the lake.
- **Stone goes down to -3** in the water, or it floats when the lake drops.
- **The look** (the owner, 2026-12-30: "Nice more more!"): a clear mountain morning
  with pine forest to a treeline (`range.jungle` with a `treeline`; Coral Keys'
  is 9, none). The bells wear `bronzeMap`, wrapped by height, with a frieze and
  letters. The curtain walls are `worn` blocks, damp at the foot, and the break
  wanders a stone at a time, never over the box the ball meets. `overgrow` adds
  ivy, bushes and heather: nothing solid, and none near a tee, cup, bell or gate.

With `BOT_HANDS` over 8 rounds: 3.6, 3.8, 3.3, 2.5, 5.1 and 6.3, 24.6 against
par 21. `tests.html` → "Bells" checks that each bell can be reached and changes
its hole.

#### Bells on mini golf

The owner, the same day: "More! Improvement". Three mini holes reworked round a
bell (two are left). Two of them the bot with hands was acing every other round or more.

| Hole | Was | The bell | Bot with hands |
| --- | --- | --- | --- |
| Change Ringing (`clockwork:2`, gone since v1.582.0) | two doors, a clock behind each | One bell for each leaf of a double gate. Squeeze through half, or ring both. | 2.19 → 2.88 |
| The Dry Dock (`works:4`) | Turnstile | Lets the water out of the ring round the green, and the ring is then a ditch to putt through. | 1.50 → 2.25 |
| Drop Targets (`parlour:2`, gone since v1.586.0) | Bumper City | Three targets slide across the pin with a gap between each pair (`TARGETS`, a `target` with a `move`). Each is a bell and its own gate: hit, it goes down for good. | 1.56 → 2.50 |

Aces are 0.12 to 0.18% of a sweep, off a bell or a bumper. `courses.ringUp`
hangs the bells on any built hole. `handbell`, `leaf` and `target` are the mini
pieces, and they are lively (`give` 0.75) where Bellwater's bells are dead.
`any` is for a hole where one ring is enough: the caddie then goes for the cup.

### Chain Reaction

The owner picked it off a list of ideas (2026-12-25, "3 and 5"): "a new kind of
golf", a course "where the ball sets off dominoes, seesaws and cannons". So it
is the third exception to "rework, don't add". The six holes, the name, the
playroom and the numbers are picks, not the owner's.

Every hole makes the same promise: a first putt that is right sets off the
whole machine and goes in by itself. What is right differs.

| # | Hole | Par | The machine | The right putt |
| --- | --- | --- | --- | --- |
| 1 | First Domino | 2 | The row knocks a book over, and the book is the bridge. | Slow enough to find it down |
| 2 | Beat the Row | 2 | The last book falls across the door. | Firm enough to be through |
| 3 | Heads Up | 2 | A weight drops on a seesaw. | Stops at the right place on the plank |
| 4 | Music Box | 2 | The row winds up a disc. | Stops where the disc lets it out |
| 5 | Short Fuse | 3 | A swinging cannon fires when the row is down. | Struck at the right moment |
| 6 | The Whole Works | 3 | Row, seesaw, row, bridge. | One putt, seven seconds |

- **A row is one bell with a rope.** `courses.row(pts, n)` lays `domino` walls
  along a line; the first one `rings` and the rest share its bell. `knock` is
  the share of its speed a ball keeps going through one. The row falls at
  `P.LINK` seconds a domino from the one that was struck.
- **What a row sets off is a bell too**, `mode: 'after'`: it rings `secs` after
  bell `of`. Ground that arrives with it is a pad in `later` with a `gate`
  (`bellState` gives the hole its pads as well as its walls); `turn.after` is a
  turntable that waits for it; `throwers` are the seesaw and the cannon.
- **A seesaw's plank is a lever.** `v` and `up` are for a ball in the middle. One
  nearer the hinge goes less far. The first version pulled the ball to the
  middle and threw it the same every time, so any putt was an ace.
- **A shot is not over while a row is falling** or a ball waits to be thrown
  (`chainBusy`).
- **The drawing reads the hole, not the shot.** render-chain keeps time by
  `world.time` from when the bell is seen rung, so a second putt finds the row
  down and the bridge in place.
- **The playroom's toys are banked** (life.js → `bank`): built as plain-coloured
  meshes, then painted into the world's one batch. As loose meshes they were a
  couple of hundred draws, and the "THE WORLD IS ALIVE" check counted none of them.
- **Let machines into wood.** The grass blades come up through anything laid
  flat on a green, so the plank and the cannon stand on `wood` pads.

Straight putts that go in, of 160 powers from 4 to 20: 11, 0 (it wants a hair
of aim, 0.04), 18, 4, 74 and 10. Short Fuse is about the moment, not the
power. With `BOT_HANDS` over 14 rounds: 1.2, 1.6, 1.8, 1.4, 1.1 and 1.7. The bot
knows the clock, a player has to read it. `tests.html` → "Chain reactions" plays
each hole's one good putt.

### Redstone Canyon

The fourth long course, and the one made of ground that is **missing**. Ashdown
is a park, Whinstone is a dune field and Dunmore is a moor; all three are built
out of ground that rises. This one is built out of a canyon.

It was a plain with gorges carved into it until the owner sent it back — "for
the Grand Canyon inspired ones I'd like some really high cliffs as part of the
design" — and a carved gorge cannot have them. Its walls are ground, ground
that steep is a cosine with a grassy lip, and past a unit or so deep it is a
trap besides (see [The gorge](#the-gorge)). So since v1.130.0 the course is
built **the other way up**:

- **The floor is the bottom of the world.** `CANYON_FLOOR`, four units down,
  runs eighteen units past the stakes, is drawn as the surround's own bare
  rock, and is out of play wherever it is (`pad.oob`, which
  `physics.markOutOfBounds` reads as well as the stakes). The river is a
  `burn` laid into it as a pond. A ball that goes over an edge falls the height
  of the wall, lands where you can see it, and costs a stroke and the shot
  again.
- **Everything that is played stands on its own walls out of it.** A `butte`
  is Coral Keys' `cliff` without the beach: a disc with `coast`'s seeded edge
  and bays, marked `stands` (its face is solid — `surfaceUnder` treats a
  standing pad above the ceiling as rock) and `sheer` (its face goes all the
  way down). Fairways, greens and bunkers are laid into the tops with `lay`.
- **Out of play is bare rock.** `rock()` marks a piece `oob` and the renderer
  draws its top in the surround's material with no grass: the bench a rim
  stands on (`ledge`), the band of rock behind a green, and the `temple`s —
  stepped buttes of three tiers, each standing inside the one below, up to
  fourteen units off the floor.
- **The walls are banded by height.** `theme.strata` lists the canyon's beds
  bottom up — schist at the river, Tapeats and the grey-green shale, the
  Redwall to the plateaus, red Supai and Hermit beds up the rims, the pale
  Coconino, the buff Kaibab cap — and `render.strataOn` colours the cut-earth
  material by *world* height, so one bed runs level across every face on the
  hole. Finer bedding inside each bed, stains down the face and cracks keep it
  from reading as stripes. They are noise since v1.529.0: two sines crossed
  into a plaid on a face as big as Alpenglow 2's cliff.
- **The walls are weathered** (v1.133.0). An extruded disc is a drum, and a
  butte drawn as one read as a stack of tins whatever its beds were. A `butte`
  is marked `weathered`, and `render.weatherWall` draws its wall in rings and
  pulls each ring *in* from the outline — buttresses, and deep gullies where
  two waves agree — never past it (that outline is the face the ball plays
  off) and never at the rim, so the cap still meets the wall. A temple is a
  tall base and one offset summit rather than three even tiers, every wall
  that comes down on the floor stands in a fan of scree, and the floor's own
  edge is let down to the country (`CANYON_COUNTRY`) so its rectangle does not
  show; the surround stays flat out past it.
- **A cliff with a sculpted top has a wall of its own** (v1.524.0). Contours
  on a disc send its side to `render.skirtGeometry`, one quad a chord, so the
  sculpted greens had quietly turned the buttes under them, and every raised
  green on Coral Keys, back into drums. `weatheredSkirt` draws those in rows
  under `weatherWall`'s rules (only inwards, never at the rim), with the waves
  running along the outline, since The Shelf is four times as long as it is
  wide. Coral Keys' `cliff` is weathered now too, in the lagoon theme's own
  reef `strata`, and a pad with a sea `shelf` gets a notch eaten into its foot.
  A `beach` runs on down under the water (`addBeachFoot`, v1.529.0), drawn over
  the slab's side, which alone made each island a coin stood in the lagoon.

What decides how high anything can be is the bag. **No club lifts a ball more
than about three and a half units off flat ground**, so a piece of ground two
units over the shot is a full club's climb, three is out of reach, and
everything taller is gone round or played *down* from. The tall walls on this
course are the ones you play down off or past; the ones you play up are a unit
and a half to two.

| # | Hole | Par | What it asks |
| --- | --- | --- | --- |
| 1 | First Cut | 4 | A gorge nine units across where the drive comes down, its far side a unit and a half over the tee — so the first thing on the hole is six units of red wall square across the line, with the river at its foot. Only a struck driver is still high enough to land on top. Lay up and climb it with the second. |
| 2 | The Rim | 4 | A ledge: the drop and the river down one side, a band of rock three units high down the other, sand where the drive comes down. The green is out on a point below the rim with the void on three sides of it. Since v1.542.0 the mesa top rolls and the point and its green are bigger; since v1.592.0 the drive goes under a natural arch. |
| 3 | Stone Bridge | 3 | Off a rim seven units up, down on to a mesa five below across the river — a full iron's carry with the fall adding a quarter. Or out to a bench a short iron away and across the arch of rock to the green, two small steps down. |
| 4 | Long Way Round | 4 | Off a pinnacle eight units up, with the hole laid out below: carry the side canyon at the flag (a struck drive from up here goes forty), or go round by the west lane, a bench the fairway steps down on to and off again. |
| 5 | Switchback | 5 | Up four benches of a cliff band, east, west and east again, each a unit and four tenths over the last and a slot clear of it. Every shot is a full one; a ball that comes back off a face goes down the slot. |
| 6 | Redstone | 5 | Up the east of a temple fourteen units high, round its north shoulder, then over the canyon to a green on a mesa two units over the shelf you play from and seven over the floor. |

**Long Way Round's tops roll (v1.537.0).** `shape([butte(…)], …)` puts ridges
and knobs on a mesa before `lay` copies its ground to the fairway; each has to
die out inside the rim, which stays level.

**The arch** (The Rim, v1.592.0). `courses.arch` stands a natural arch twenty-nine
units off the tee, one leg on the fairway's edge and the other down on the canyon
floor. The ball meets two legs and strips cut to `archCurve`;
`render-bells.addArch` sweeps the rock along the same curve, so the inside of
the opening is where it looks. It wears its own red beds (`RED`): the canyon's
pale band by height made it read as bleached wood. Opening 9.4 wide and 6.3 high:
at 8.6 high the top was cut off in the phone's tee view. The bot goes from 3.38
to 3.83, part of it the tee standing 4.5 units further back.

**Sculpted greens (v1.509.0, PLAN.md §0).** First Cut has a dry wash across it, The Rim a turtleback out on the point, Stone Bridge a saddle, Long Way Round a sunken pocket at the front, Switchback a ridge up the middle and Redstone a small top tier. Every contour dies out inside the mesa's rim (`tourGreen`'s `host`). The human bot went from 22.2 to 23.1 against par 25.

Three rules came out of building it:

- **No tall wall stands on ground a ball can lie on.** The foot of every face
  over a unit and a half is the floor, a slot down to it, or a ledge of bare
  rock — all out. The short faces that do stand on playable ground (the band
  behind a green, the rim beside a fairway) always have the target on the
  other side of the ball from them.
- **Nothing standing overlaps anything at its own height.** Two slabs with
  their tops at one level flicker against each other, and `tests.html` fails
  two non-inlay pads that share ground within 0.35 of each other (their order
  in the array would decide the lie). So where two pieces of ground join it
  is a real step — four tenths, *down* the line of play, so a ball rolls on
  across it — and the stone bridge stands four tenths under the bench and four
  over the mesa.
- **A standing slab goes down to what it stands on**, which is why every piece
  is `sheer`: a bench that overhangs a lower one and stops at its top leaves
  daylight under the part that hangs over the floor.

The rough is scrub and the furniture is stone: `crags` and nothing else, kept
well in from the edges, because a stone half over the drop stands in mid-air
and the audit catches it as `prop-afloat`.

### Alpenglow Pass

The sixth long course (v1.135.0), on a new biome: high country, and the first
long course where the height goes *up* from the hole as well as down from it.
The owner asked for "perhaps new biome for long game maps", and for
verticality — "really high cliffs" — on the long game generally, and a
mountainside is the one place both are the same request.

It is built out of the two vocabularies the long game already had. The
meadows are `commons` rows, climbing and falling (`sz`), leaning (`tilt`) and
shaped by hill fields that stay in the rough, so every fairway is inside what
it holds a ball on and none is flat. The rock is Redstone's `butte` in granite —
standing, sheer, weathered — for a crag a tee is perched on, a cliff band
behind a green, a crest along a ridge — the ones nobody plays crowned with a
faceted top (`granite`, render.addCrown) so they read as outcrops rather than
drums. The mountains are not buttes at all: `theme.range` (render.addRange) is
a ring of scenery terrain from past the skirt out a hundred and ten units and
up to forty high, ridged noise for sharp crests and gullies, lit smooth with
carved gullies in the shader, and
coloured a triangle at a time — snow above a ragged snowline where the ground
is gentle enough to hold it, rock on the steep faces, forest on the low
slopes — so the horizon behind every hole is a range rather than a few
columns by the stakes. Never solid. The ground falls away round the
edge of every hole as the skirt does on the other long courses, a long way,
because the valley floor (`surroundY`) is five units down.

Since v1.234.0 the hole is *in* the range rather than on a plain with one
round it. The foot of the range follows the hole's own outline — the
ground's edge on each bearing from the skirt's march, past the bank,
smoothed over seven bearings (`footAt`) — instead of a circle round the
middle, which on a long thin hole stood seventy units off its side; it rises
within `range.rise` (sixteen) to a peak of fifty-two; the valley floor and
bank are alpine meadow (`surround: 'floor'`), where the granite surround had
drawn everything past the rough as grey rock; and the fir woods
(`theme.woods`) climb its lower slopes to the treeline, seated through
`R.rangeAt`, the same function the range's rings are sampled from. The
stakes stand `ALP_ROAM` (seven) past the property on both sides, so a slice
is in the firs rather than out — except on Knife Edge (`tight`), whose drop
is the hole.

The `alpine` theme is clear high air: a deep blue sky, a pale-blue horizon,
a high white sun, and `air: 2`, which pushes the whole fog fade back (short
of the surround's rim) so the ranges stand sharp rather than paling into
haze; its weather list has no grey day in it for the same reason. Meadow turf a shade yellower than a lowland's; granite banded by
`strata` the way the canyon is, grey beds and then **snow from ten units up**,
so every cliff and peak tall enough is capped without anything being painted
on; a horizon range peaking at eighteen with snow on its tops; glacier water,
milky turquoise; and its own weather list (`weather.js`), clear and fair most
of the round with a golden hour and one grey day, and no mist or dust.

What is new to draw:

- **Firs** (`tree(…, { fir: true })`, `forest(…, { fir: true })`): a leaf-card
  conifer in dark needles, drawn narrow in the envelope the old four-skirt spire
  had, so `portals.js → fir`'s octagon under it is still the skirt drawn.
- **The range** (`theme.range`) and **crowned crags** (`granite`), above.
- **A chalet, a cairn, a chairlift and a waterfall** (`chalet`, `cairn`,
  `lift`, `waterfall` in courses.js, `render.addAlpineProp`). Decor, so never
  solid. The lift runs `w` along `yaw` and every tower finds the ground under
  it; a waterfall falls from the height it is placed at to whatever water or
  ground is at its foot.

| # | Hole | Par | What it asks |
| --- | --- | --- | --- |
| 1 | The Perch | 3 | Off a granite crag seven and a half units up, down on to a meadow green twenty-eight away, with the glacier stream across its front and sand behind it. The fall adds a third to every club; short is wet. |
| 2 | High Pasture | 4 | Up a rolling meadow with three glacier boulders where the drive stops (v1.559.0), the biggest over two units high: pick a side, or stop short and fly them. Then over the brook and up a bank to a shelf under a snow-capped cliff band. Bot with hands 3.38 → 3.56. |
| 3 | Two Fords | 5 | Down a valley beside a glacier: a full drive comes down on the sheet of ice at its foot and slides on between the towers; the strip of fairway on the right holds, further back. The stream crosses short of the ice and beyond it, then two bunkers before the green. |
| 4 | The Tarn | 4 | The waterfall feeds a long inlet between two fairways. Carry the lake to the narrow strip on the right for a 5-iron up the bank, or take the wide left side and fly the bunker with a 3-wood. A diagonal ridge divides the raised green, with the pin tucked behind it. |
| 5 | Knife Edge | 4 | Since v1.610.0 a snowfield on the mountain east of the landing: a drive on to it sets off an avalanche that takes the ball down to z 54, and the green is eighteen units further on. Down the crest of a spur seven and a half up, leaning at a drop that is the whole west side of the hole, a granite crest on the east; the green is out on the edge, so the short way in is along the drop. Since v1.542.0 a green 1.8 times the area, sand on the bail-out side and firs up the right. |
| 6 | Alpenglow | 4 | Off a crag, round a knoll of firs, over the stream to a green below the chalet, with the chairlift running up the mountain beside it. |

**The water wheel (v1.615.0, `hole.mill`, Two Brooks, Blossom Brook 1).** The one place where the water is what you aim at. A ball that would drown in the first brook between the wheel and `up` is put aboard instead (`physics.drown` → `boardMill`), floats down the middle of the brook (`race`), waits for a bucket, goes round half a turn and down the chute (`rideMill`). The wheel turns on `world.time` and `every / n` is a bucket, so there is always one under the ball. What lands in the chute or on top of the wheel goes along. Below the wheel the brook is a hazard as before. The director's own view is a few units behind the ball and was in among the spokes, so `millView` (render-camera.js) lays a seat of its own over it, as `closeUp` does. Picture: `js/render-mill.js`, three meshes. Bot with hands 4.17 → 3.92 on a longer hole.

**The Dala horse (v1.637.0, Neighbours, `hole.dala`).** The hole runs beside
the third, so the ride goes through it: a red wooden horse five metres to the
saddle stands broadside a full drive out, a little left of the flag. What comes
down within `DALA.reach` hops up, and it gallops along `LYNG.dala.pts` (the
dragon's kind of line, heights over the ground) across the third, over the pond
in one leap, and rears by its own fairway so the ball goes off its back.
`physics.dalaAt(hole, s)` gives the hooves, the hop of the stride and the leap
in one, so ball, model and test agree. `render-dala.js` cuts it from one board
with rounded edges and paints it by a canvas laid flat on its side, as the real
ones are made; its legs stay stiff. Lyngvik's ground now runs on south of the
old first tee (`s: 46`, and a fence rectangle of its own): all six holes draw
the same ground, so measure all six after touching it. That strip is kept
level southwards: on the course's own tilt its far corner sank under the
country's floor, which only `shader-tests.html?part=3/8` sees. A model with moving
*groups* needs `userData.moves` on the groups too, not only on the meshes, or it
stands still while the ball rides off.

**The mole (v1.634.0, `hole.delver`, The Bowl, Blossom Brook 6).** Not the mole of the mini golf burrow (`hole.mole`, warps); this one carries the ball. It stands five units high out of its hill where a full drive comes down, right of the line to the flag. What comes within `DELVER.reach` it takes in its paws and goes under with (`physics.meetDelver`, `rideDelver`), along `pts` (a closed line, the dragon's `ryuTrack`) under the waste of sand, comes up at `drop` and throws the ball on. `delverRun` and `delverUp` say how far along and how far out of the ground it is, for the ball, the camera (`delverView`) and the picture. In `js/render-delver.js` the ridge it ploughs up is a strip laid over the ground once and drawn as far as it has got (`setDrawRange`), with a hump on the end and 34 instanced clods. After the throw it waves, goes under and comes up at home while the ridge sinks. The hole is 28 units longer and the tee on a bank: from the old one nothing showed but lawn. Bot with hands 3.58 → 3.5.

**The wild geese (v1.633.0, `hole.goose`, Back Down, Lyngvik 3).** A flock on the fairway a full drive out, left of the line to the flag so the flag stays in view: a white goose with a boy in a red cap on its back (Selma Lagerlöf's, 1906) and six grey ones. What comes down within `GOOSE.reach` of the white one it picks up (`physics.meetGoose`), carries round the windmill and lets go of past the burn, flying the way the hole goes (`rideGoose`). Its line is a closed one in `LYNG.goose.pts`, run by the dragon's `ryuTrack`, so after the drop the flock flies on home along the rest of it. Drawn in `js/render-geese.js`: seven geese of nine parts, an instanced mesh each, so nine draws for the flock and one for the boy; each wing is two sheets, the outer a beat behind the inner. `gooseView` keeps at least eighteen units off, because the chord across a bend is short and the camera flew into the wings. A line that turns one way all round reads far better from behind than one that doubles back. The hole's tee moved back to z 104 and the property's fence with it, between the second green's dune and the wood. Bot with hands 3.4 → 3.3 on a hole 100 m longer.

**The frog (v1.630.0, `hole.frog`, Twin Lakes, Blossom Brook 5).** A bullfrog five units high on a lily pad in the first lake. What comes down within `FROG.reach` of it is taken on the tongue (`physics.meetFrog`), swallowed, carried over to the pad in the second lake and spat on up the fairway (`rideFrog`); a ball on its way up is let past. `frogAt(q, t)` says where it is through the leap, for the ball, the camera and the picture. The picture (`js/render-frog.js`) is one skin over a few meshes: the body with the lower jaw, the top of the head on a hinge, the throat, and the hind legs twice, folded and stretched, one of them shown at a time. After the spit it goes home by itself, backwards along the same leap. The pads and lotus stand only where the bed is well under the water. Small parts are built with few faces, because the hole is the heaviest on the course. The hole is 25 units longer and the tee on a bank. Bot with hands 4.17 → 3.98.

**The giant (v1.629.0, `hole.giant`, Long Ling, Dunmore Heath 5).** A man of stacked boulders in a kilt, nine units high, with a torn-up pine for a club. What rolls into the dish at his feet runs to the middle of it, what flies into him drops down in front of him, and `GIANT.hit` seconds later he plays it over the burn (`physics.meetGiant`, `rideGiant`). The picture (`js/render-giant.js`) swings by the same clock: one lever from between his shoulders through the ball (`pose`, keyed in seconds), the club breaking at the hands, and each arm one mesh drawn out from the shoulder to wherever the hands are, so there is no elbow to solve. His head follows the ball. The boulders are balls with flats knocked off them and worn round (`stone`), moss on what faces up. A ball taken out of the air still carries the backspin of the shot in `world.air`, and thrown on with it went straight up: a ride that throws has to zero it, not only `lift`. The tee is up on a bank, because from the old one nothing showed but the shoulder in front of it. The hole is thirty units longer. Bot with hands 5.0 → 4.1: he saves most of a shot.

**The whirlwind (v1.628.0, `hole.whirl`, The Punchbowl, Whinstone 2).** Its foot goes to and fro along a blowout, a bed of bare sand where a full drive comes down. `physics.whirlAt(q, t)` says where the foot is and `whirlWide(h)` how far out its wall stands at a height; the ball, the camera and the picture all read those two. A ball in the sand waits for it (`inWhirlsWay` keeps the shot from settling, and draws the ball in to the line so it cannot be passed by), goes round and up for `WHIRL.T` seconds, and is thrown at (`tx`, `tz`), more to the side it left from by `lean`, so it does not always end in one spot. The turns are counted back from the throw, so that it leaves going the way it is thrown. `whirlView` stands still behind it, because a planned view goes round with the ball. The picture (`js/render-whirl.js`) is two skins of blown streaks and two instanced meshes, four draws. The hump in front of the bowl is left out, so the flag shows. The hole is 44 units longer. Bot with hands 3.97 → 3.72, with no more balls in the burn.

**The trebuchet (v1.625.0, `hole.treb`, The Ravine, Dunmore Heath 6).** From the tee nobody saw the ravine: it was rock on the near lip, which faces away. `gully` run the other way (its line written from high x to low) puts the sheer side across, and the tee stands five units up. The yard round the pouch gathers what gets to it (`physics.meetTreb`), `trebAt(u)` says where the arm, the sling and the pouch are through the swing, for the ball and the picture both, and the throw is aimed past its mark, because the air takes about ten units off it. `trebView` (render-camera.js) takes over as soon as the ball is in the yard: the planned view followed it in between the timbers. The ruin is `courses.ruin`, runs of wall and towers whose boxes are what the ball meets; both are drawn in `js/render-treb.js`. The rock of a carved gorge is cut along the line where the smooth slope passes `ROCK_NY` (`splitSteep`), not triangle by triangle, which was a saw's edge, and has the bedded stone of `strataOn`. Bot with hands 3.37 → about 3.5.

**The dragon (v1.623.0, `hole.ryu`, Crimson Bridge, Hakone 3).** Not The Dragon on Cinder Cone (`hole.dragon`), which is a tube to roll through. `ryu.pts` is one closed line, the coil in the pool first, then the neck, the flight, and home again; `physics.ryuTrack` makes a curve of it and `ryuHead` says how far along it the head is. The skin (`js/render-ryu.js`) is laid along that line behind the head, so asleep, taking off and flying are the same sum and nothing has to be blended. The ball hangs `RYU.claw` under the head from `rest` to `drop`; the renderer flies it on home by itself afterwards. The camera (`ryuView`) goes along the same line nine units back, wide of it in the open and close in where it is low, or the bridge fills the frame. A mesh with `matrixAutoUpdate` off needs `matrixWorldNeedsUpdate` each time its matrix is set. The bridge is `hole.redBridge`, drawn whole; its rails are unseen short chords (`handrails`), since `kerb`'s are one level box to a bend and this one arches. The tee stands 1.1 units from the edge: any further back and the crag hides the whole gorge, which is how the old hole hid its own idea. Take the picture from the tee first on a hole that looks down.

**The balloon (v1.622.0, `hole.balloon`, Long Meadow, Ashdown Park 2).** A hot-air balloon stands in a hollow where a drive to the right of the flag comes down. `physics.meetBalloon`: a ball that hits the envelope loses nearly all its pace and drops down the side of it, one on the ground within `BALLOON.wide` runs to the basket (friction alone stopped it on the slope), and one at the basket is aboard. `rideBalloon` flies it to `to` in `T` seconds along `balloonAt`, the sum the picture uses too. Nothing can rest on top of the envelope: it is pushed off. Its own seat for the camera is `balloonView`, twenty-odd units back, since nearer the envelope fills the frame. Picture: `js/render-balloon.js`; the far balloons are the same surface instanced. A group that moves needs `userData.moves` itself, not only its meshes, or `freezeStaticHole` leaves it on the ground. The hole is 29 units longer, because the flight saves a shot. Bot with hands 4.10 → 4.35.

**The big wave (v1.620.0, `hole.breaker`, Round the Point, Coral Keys 6).** A crest across the bay comes in along +z every 6.8 seconds (`physics.rollAt`, `rollTall`, `rollBend`, on `world.time`). A ball that would drown in the bay floats instead (`drown` → `boardWave`), the next wave picks it up, it rides on the hollow face (`rideBreaker`) and is thrown out where the wave breaks, on the beach a pitch and a half short of the green. A ball that flies into the wave is on it at once (`meetWave`). Outside `x0`…`x1` the sea is a hazard as before. The wave comes from behind the ball, which is where the director sits, so `surfView` (render-camera.js) goes round to the open side and looks along it. Picture: `js/render-breaker.js`, one sheet bent every frame between two sections, `SWELL` and `CURL`, and one cloud of puffs. The lip needs streaks and grain in its foam: plain white read as plaster. The island is `headland`, a shore drawn by hand, because a bay cut into a disc is a wedge. The wait and the ride make a shot longer than the bot's 12 seconds, so it gets 18 here and on Two Brooks (`bot.js`, `secondsOf`); at 12 its shots were cut off in the air. Short approaches used to lie against the bare foot of the green's cliff, where the bot took twelve strokes; a bank of sand there gets them up. Bot with hands 3.57 → 3.65 on a longer hole.

**The monster (v1.614.0, `hole.monster`, The Loch, Dunmore Heath 4).** Three humps lie across the loch on the line to the flag and rise and sink one after the other, seven seconds round (`physics.humpTop`, on `world.time`, so the bot and the replay see the same ones). A ball that comes down on one that is up is thrown to the right half of the green (`rideMonster`), one that comes down where it is under is in the water. It is thrown beside the pin on purpose: aimed at the pin it was an ace machine. No `firstLand` on a hump, or the director closes in and flies through its head. The picture is `js/render-monster.js`: `limb` puts a skin over a line of points, and the head turns after the ball. In `limb`, `belly` is for anything that runs up or towards the tee; without it the skin of a head folds flat. Bot with hands 2.27 → 2.47.

**The avalanche (v1.610.0, `hole.avalanche`).** From the tee Knife Edge was a lawn in front of the mountains. A hill of 10.5 on a radius of 21 now stands east of the landing with an oval of snow on its flank. A ball that touches the snow stops, the slab breaks, and after half a second it goes down with it (`physics.meetSnow`, `rideSnow`; the ride is `world.aboard`, so nothing else acts on the ball). The course is a function of where it was touched, so the bot and the replay see the same ride. `firstLand` is only set at the end of it: the director brings the camera down close to a ball that has landed, and close up there was no avalanche to see. The picture is `js/render-avalanche.js`: blocks break out only where there is snow and none within 0.8 of the ball, and powder fades near the camera. Bot with hands 3.37 → 3.63.

**Sculpted greens (v1.511.0, PLAN.md §0).** The Perch is a small plateau shedding to the water, High Pasture a false front over its bank, Two Fords a ridge up the middle, The Tarn a central hump (replaced by the diagonal ridge in v1.570.0), Knife Edge a shoulder falling to a pin on the drop's side and Alpenglow a kidney round its bunker. The green rows lie flatter (0.02 a unit, not 0.05 to 0.07) to leave slope for the contours. All five streams bend now, each a different way. The human bot went from 19.8 to 21.5 against par 24.

**A snowfield was considered and left out.** On this bag a snow surface would
play exactly as sand does — it holds what lands on it and takes distance off
the next shot — so it would be a colour rather than a decision, and a new
surface costs a friction, a landing, a hold, a sound, a texture and a place in
every table that lists them. The snow is on the rock, where it belongs.

How it measures (12 rounds with `BOT_HANDS`): 18.8 against par 24, every hole
between two thirds of a stroke and a stroke and a quarter under par — about
where Coral Keys sits (the course rebuilt to that tool), and a stroke or two
closer to par than Ashdown and Dunmore. The perfect bot plays it in 11. It is
in `tests.html`'s `REBUILT` list, so every drive on it leaves a real second.

### Emberwood Vale

The seventh long course (v1.311.0), because the owner asked for "more fun
long game maps — those are the most fun". The brief it was built to: longer
holes, more of them three-shotters, and every hole a decision made from the
tee rather than a hazard to survive. It is Ashdown's vocabulary (`commons`,
`shape`, `scoop`, `pond`, `mere`, `burn`, woods at the edge of play), so
nothing on it is new to the physics; what is new is the `autumn` theme — a
low gold sun, a warm haze, tired yellow-green grass and woods in copper,
scarlet and gold with a few pines left green — and `theme.leaf`, which turns
the trees *in play* as well (render.js `R.surf.leaf`/`leafWarm`); every other
theme keeps the summer greens.

| # | Hole | Par | What it asks |
| --- | --- | --- | --- |
| 1 | Kindling | 4 | The fairway splits round a spinney of oaks: the narrow left one by the pond is the straight line to a green set left, the wide right one leaves a carry over sand. | Since v1.398.0 a knoll stands in the joined fairway where the drive finishes, so a full one ends on its shoulder (bot with hands 2.94 → 3.06). Since v1.542.0 the pond reaches the narrow fairway and there is sand under the knoll (3.19 → 3.25). Since v1.585.0 the green is a Redan: a bank on its near corner rolls an approach from the narrow side round behind the bunker to two units from the pin, and the flag shows from the tee (3.19 → 3.15, so it is a new shot and not a harder hole).
| 2 | The Avenue | 5 | A hundred units down a corridor of beeches, drifting left and back. A burn winds across on the slant between the drive and the second: how much of it you carry depends on the side you play to. A bunker short right of the green. | The green sits in an amphitheatre bank round its back (v1.395.0). Since v1.608.0 a hollow tree lies on the landing (below). |
| 3 | The Hollow | 3 | Tee and green on either side of a dell with a brook in the bottom; short rolls back down the bank into the water. |
| 4 | Switchback | 5 | A double dogleg — up the east, across, up the west, back across — with a thick wood in each corner and a pond in the second. Either corner can be cut over the trees. |
| 5 | Mill Pond | 4 | A pond across the whole left of the hole from the tee: bite off as much as you dare, or go round by the dry rough on the right. A windmill on the far shore. | Since v1.397.0 the green lies in a dell, a flat floor most of a unit down with banks round it (the bot's card did not move: the banks feed approaches in — a look and a feel, not a difficulty). Since v1.542.0 three staggered bunkers cross the landing (3.06 → 3.38).
| 6 | Ember Hill | 5 | Off the top of the course five units up, over a lake in the valley, then a climb with church pews up its middle (v1.559.0, after Oakmont's): six strips of sand with rough banks between, a narrow lane on the left, a wider one on the right past a great oak, or carry the lot. The green is on the hilltop. Bot with hands 4.31 → 4.38. |

**The hollow tree (v1.608.0, `hollowLog()` in courses.js).** The Avenue was a lawn between two rows of trees, and the owner had it at 3: "feels like i played this map many times before". A fallen giant now lies on the left half of the landing as the map sees it, right of the flag from the tee, so the flag stays in view. `hole.flume` (`physics.rideFlume`) carries a ball that rolls in along the trunk and shoots it out over the burn; the mouth is 3.2 wide where the fairway is 10, and round it the root plate sends a ball back. Every ball rides through, whatever its pace, so the green had to go eleven units further away: with the first mouth, 4 wide, and the old green the bot took 3.75. The picture is `js/render-log.js`, one mesh rotted open along the top so that the ball shows all the way. A `wood` inlay lies under it, or turf grows through its floor.

**Sculpted greens (v1.512.0, PLAN.md §0).** Kindling had a swale on the slant (a Redan since v1.585.0), The Avenue a hump in front of the pin, The Hollow a plateau at the left end, Switchback a ridge with the pin behind the sand, Mill Pond a dome in the bottom of its dell and Ember Hill a false front under a back shelf. The burn on The Avenue winds and the brook on The Hollow bends in under the pin; Switchback's pond is bigger and a knoll stands at each of its crossings. The human bot went from 21.3 to 22.0 against par 26.

How it measures: the perfect bot plays it in 14 against par 26 (its usual
shape — it holes approaches), and every drive leaves a real second, so it is
in `tests.html`'s `REBUILT` list. With `BOT_HANDS` over 12 rounds it scores 20.3, 5.8 under par 26: every hole between three quarters of a stroke and a stroke and a fifth under par, a little nearer par than Alpenglow (5.2 under on 24) once its extra par five is counted.

### Blossom Brook

The eighth long course, the day after Emberwood ("nice, can you do more
maps"). The same park vocabulary again, in spring: the `spring` theme is a
clean blue sky, new grass and woods of cherry blossom, pink and white with
fresh green among them, and `theme.leaf` puts blossom on the trees in play.
Each hole is a shape no other long course had:

| # | Hole | Par | What it asks |
| --- | --- | --- | --- |
| 1 | Two Brooks | 4 | Since v1.615.0 a water wheel stands in the first brook, right of the line. A drive into the mill pond above it floats to the wheel, goes up over it and down a chute, and is left with a long iron. Short of the pond is safe and far; sand waits past it. The second brook bends round the front of the green, twenty-three units further on than it was. |
| 2 | The Terraces | 5 | Off a bluff and up four shelves a unit and a half apart, each bank between them four narrow treads behind stone walls (v1.553.0). Since v1.545.0 the top three each hold a flooded rice paddy, from the right, the left and the left: past the first on the left, past the second on the right, and the pin is open from there; or fly them. The bluff is there so all three show from the tee. Bot with hands 4.08 → 4.71, a splash every three or four rounds (none before). |
| 3 | The Peninsula | 3 | A green in a lake that wraps three sides of it (the island ring with a gap on the west), joined to the shore by a neck with a pot bunker in it. Carry it at an angle, or walk round and pitch. |
| 4 | The Slide | 4 | Six units of fall over forty from the tee — a drive keeps running — and a pond the width of the hole where a full one runs out. | Since v1.397.0 the green stands on a table behind the pond, its face running down to the water (bot with hands 2.94 → 3.13). Since v1.542.0 the pond is close enough to catch a full drive (3.06 → 3.25). Since v1.588.0 the green on the table is a double plateau (3.37 → 3.54).
| 5 | Twin Lakes | 5 | Off a bank, zigzagging between a lake in from the left where the drive lands and one from the right where the second does. A giant frog sits in the first: a drive within its reach it carries to the second and spits on. | Since v1.588.0 the green is the Road Hole's: on the slant, wrapped round a pot, with the pin behind the sand from the easy side of three maples. v1.630.0: the frog, 25 units longer. |
| 6 | The Bowl | 4 | Off a bank, down a long meadow with three big pits of sand across it, to a wide green in the lap of a sweep of banks. A giant mole takes a drive along under the sand (v1.634.0) |

**Sculpted greens (v1.513.0, PLAN.md §0).** Two Brooks has two knobs with the pin in the saddle, The Terraces a fifth terrace of its own, The Peninsula a ridge on the neck's side, The Slide a trough across the back (a double plateau since v1.588.0), Twin Lakes a kidney round a front bunker (the Road Hole's green since v1.588.0) and The Bowl a ridge through a wider bowl. The Terraces had a knoll where the drive finishes until its paddies came. The human bot went from 20.2 to 21.3 against par 25.

**Paddies and azaleas (v1.545.0).** A water made by `pond` with `paddy` set to
the line it was laid along (and `line` cleared, so it does not run) is a rice
paddy: still, silver-olive water, rice in rows along the terrace
(render.js → `plantPaddies`, one instanced draw a hole, only where there is
water) and fieldstones all the way round (`laid`, scenery.js → `shoreStones`).
`azalea` is a bank of clipped azaleas, out past the stakes and behind the tee
because the ball passes through it. Its leaves are the made-up courses' bush
leaves (`DW.sprigMat`), laid up the round like shingles so it still reads as cut;
as smooth balls with white dots they looked like plastic. White flowers, not pink:
the owner does not like the pink. The shapes were made from written descriptions of Japanese rice
terraces and clipped azalea gardens; this box could not open the photographs.

**Stone-walled terraces (v1.553.0).** The Terraces' banks are stepped like
Maruyama Senmaida in Mie, looked at in photographs. A step is a bump of its own
kind, `brow` in courses.js: past a line that weaves on two waves the ground is
`a` higher for the rest of the pad, and short of it falls away over `r`
(`physics.spine`). So the wall is the ground, and a ball along the floor comes
back off it. scenery.js → `terraceWalls` faces every brow with field stone from
the same numbers, one mesh a hole, and `plantPaddies` sows short rice on the
treads, which plays as the rough it stands in. Give the pad `resZ: 0.2` or the
steps are drawn as slopes, and write its `y` a hair off the shelf before it, or
`merge` glues the margins together and the wall ends in a bare cliff.

The perfect bot plays it in 13 against par 25 and every drive leaves a real
second (`REBUILT`). With `BOT_HANDS` over 12 rounds it scored 20.5, 4.5 under par 25 — the nearest to par of the long courses — with The Peninsula over par (a splash a round in two); widening the neck to the green took that hole to 2.33, two thirds under, like the course's other short hole.

### Lyngvik Links

The ninth long course (v1.341.0), from the owner looking at aerial photos of
Danish and Swedish links: "perhaps a course that actually have other holes? so
you see the next one … if you miss fairway you might end up on the other one".
Every other course is six holes each alone in its own country. This one is
one property with all six laid out on it (`courses.js → LYNG`, `lyngGround`):
four strips of fairway side by side, the holes running up and back, the two
short holes crossing at the ends.

- **The ground is built once and shared.** Every hole gets the same pads,
  water, trees and bunkers, so nothing about the ground may depend on which
  hole is played: `calm` (no name-seeded hummocks), `estate.keeps` (bunker
  lips laid once, each facing the tee of the hole it guards, `b.from`).
- **Out of bounds is the property's edge only** — the fence is three
  rectangles round the whole course, so a slice off one tee has a lie on the
  next fairway. `addStakes` nudges each edge outward before checking neighbouring
  rectangles so shared interior edges never get white stakes (v1.342.0).
- **The rest of the course is visible**: a `pin` at every other cup, tee
  markers at every other tee (dressing items carrying `at`), and the
  clubhouse (`manor`) out of bounds behind the last green. Every fairway runs
  all the way up to and wraps round its green as a foregreen, and the two par
  threes have foregreen collars too; the flag is Nordic royal blue and gold so
  it reads clearly against the white manor house (v1.342.0).
- **Another hole's green plays as fairway** (`physics.lieOf(pad, hole)`,
  v1.341.1): you get the whole bag on it, not the putter, and the bot no
  longer counts it as "a putt or two to go". Before that the bot aimed Back
  Down's drive at the second green and putted there until it hit the cap.
- **One sky across the whole estate** (v1.342.0): every hole on an `estate`
  course holds the same sky and prevailing wind (`golden`, evening light, on
  Lyngvik; `W` / the sky chip still cycles all six Nordic skies for the round).
- **Rows with several fairways are mown** (`commons(…, { multi: true })` →
  `mowAll`), opt-in so no older hole's edges moved.
- **The `nordic` theme**: a pale northern sky, pure Nordic pines (`conifer: 1`,
  `addTree` reading `theme.woods.conifer`), golden tussocks on the fringe,
  juniper scrub round the edge, and `fescue` stands (life.js) on the rough
  between the holes — blades only; a golden base under them was tried and read
  as sand bunkers. In v1.342.0 theme-matched `fescue` rough-cut grass patches
  were added to `courses.dress` for all long courses too.

| # | Hole | Par | Length |
| --- | --- | --- | --- |
| 1 | Neighbours | 4 | 87 — up the first strip, or on the Dala horse through the third and over the pond |
| 2 | Over the Top | 3 | 28 — up on to the biggest dune, a bunker at the foot of each side (v1.581.0) |
| 3 | Back Down | 4 | 85 — down the second strip towards the clubhouse, over the burn, or by wild goose (v1.633.0) |
| 4 | The Mere | 3 | 25 — all over the pond, which goes on round the front and left of the green (v1.581.0); OB lawn past it |
| 5 | The Long Strip | 5 | 84 — up the third strip, between the windmill's turning sails or round them, over the burn, then round one huge bunker |
| 6 | Manor Home | 4 | 64 — home down the last strip to the white house |

**Sculpted greens (v1.514.0, PLAN.md §0).** Each hole in `LYNG` carries its own `bumps` (and `bays`), laid once on the shared ground: Neighbours a false front, Over the Top a ridge with the pin over it, Back Down a hump, The Mere a plateau, The Long Strip two knobs behind a front bunker, Manor Home a kidney. A low knoll or hogback lies where each long drive finishes. The human bot went from 17.7 to 18.6 against par 23; Back Down is the one that did not get harder.

**The burn and the dunes (v1.554.0).** The three long holes looked and played
alike, so each strip got a thing of its own: pot bunkers mid-fairway on
Neighbours (its tee moved back to z -1.5), one burn (`LYNG.burn`) winding from
the first pond across Back Down and The Long Strip to the last pond, a huge
bunker on The Long Strip, two staggered on Manor Home. Dunes stand between the
strips with gaps to see through, and the four long tees are on dunes, because
from the ground neither the burn nor the sand could be seen. The burn and both
ponds are **one** water at one level: levels of their own spill where they
meet. Its box therefore covers dry ground, so ask whether the ground is under
the water, not only `waterAt`. A row less than about four units deep must not
cross the burn (it is meshed too coarsely). Human bot, 24 rounds: Neighbours
3.13 to 3.29, Back Down 2.88 to 3.08, The Long Strip 4.00 to 4.29.

The perfect bot plays it in 11 against par 23 (Blossom Brook: 13 against 25).
CLAUDE.md → "Adding a long-game course" has the recipe for another one.

### Hakone Peaks

The tenth long course (v1.342.0), built to break out of straight single-corridor
layouts and bring bigger, bolder 3D mountain geometry with multiple strategic
routes on every hole. Set in Japanese volcanic highlands (`hakone` theme: crisp
morning indigo-to-mist sky, low warm raking sun, dark layered basalt `strata`,
tall snow-capped volcanic `range` peaks, sugi cedar and crimson Japanese maple
woods, deep jade caldera lakes, waterfalls, vermilion torii gates, stone
lanterns, pagodas and a new mountain Shinto `shrine` pavilion). Shaped
multi-rectangle fences (`fenceBox` in `courses.js`) wrap the woods tightly
around diamond passes, crescents, switchbacks, L-doglegs and amphitheatres.

| # | Hole | Par | What it asks |
| --- | --- | --- | --- |
| 1 | Twin Passes | 4 | Off a volcanic bluff into a valley split clean in two by a two-tiered basalt peak: thread the tighter west pass, or swing wide down the east meadow past the waterfall cove. | Since v1.398.0 a swale lies across the front of the green, a valley of sin for the approach a club short (the bot's card did not move: its approaches are never short).
| 2 | Caldera Crossing | 5 | A huge volcanic caldera lake fills the middle of the valley: follow the sweeping west-and-north crescent shore in three, or leap onto the volcanic island in the lake to cut across the water. Three hot springs (`water.hot`: turquoise, steam, no ducks) lie where that second lands. Since v1.605.0 a geyser blows on the island (below). |
| 3 | Crimson Bridge | 4 | Off the lip of a high basalt crag into a river gorge (a par 4 since v1.623.0; it was a par 3 forty units long). A dragon lies in a pool below to the right, short of a full drive: a ball in the pool is flown round the crag, under the bridge and up to the fairway in front of the green. Left is a plateau, and the red drum bridge from there to the green's mesa. The green has a false front, the pin on a shelf at the right, a bunker beside it and one short. Bot with hands 3.50. |
| 4 | Switchback Ridge | 5 | A climb in terraces from a high tee, about 560 m: the wide east switchback round the high tarn, or the narrow west ridge to the summit. Bot with hands 4.63. v1.636.0 gave it a mountain train that carried the ball; it came out in v1.642.0. The owner: "Don't like the train on this map. It doesn't fit." So a ride has to belong to its place: not a machine in the shrine hills. |
| 5 | Two Valleys | 4 | A dogleg left round a wooded basalt spur, off a bluff. Since v1.375.0 a brook comes in off the east woods and runs diagonally across the far valley exactly where a full drive runs out, then up between the two valleys: bite off as much of the diagonal as you dare, lay up short with a 3 wood, or go up the right-hand valley and cross the brook on the approach. Then a big green (12.4 × 10) with the pin on a top tier back left, a false front, a hollow and a pot behind, and bunkers short left and right. Eight units longer (70). Bot with hands 2.90 → 3.33. Since v1.607.0 a great drum in the near valley (below). |
| 6 | The Summit Shrine | 5 | Grand closer through a crimson torii gate into a three-way volcanic amphitheatre climbing to a sacred bowl green: the tighter west crag trail, the wide east terrace, or the bold island leap through the heart of the gorge. |

**The geyser (v1.605.0, `hole.geyser.hot`).** Caldera Crossing's island has a basin with a hot spring in it that blows every seven seconds (`CALDERA` in courses.js). The throw is Eruption's (`physics.blowBall`): a ball in the basin waits for the next one and is thrown over the lake to the far shore, about 40 units from the pin. Aimed at it, a drive a little under full goes in; a short one is wet, an all-out one runs past and usually stays on the island. The picture is `js/render-geyser.js`: the spring's rings laid on the basin, a boil that grows over the last 2.4 seconds, and two instanced meshes of puffs for water and steam, all read off the world's clock. The throw made the hole half a stroke too easy (4.31 → 3.80), so the island is smaller, a bunker stands on the new line in and the green is eleven units further away: 4.2 to 4.3 over 40 rounds, as before. The tee moved right so that the club does not hide the geyser. The bot waits on three beats for it, not twelve: a long hole's basin holds the ball anyway. It costs about 5% more triangles.

**The great drum (v1.607.0, `taiko()` in courses.js).** Two Valleys' flag is behind the spur, so the tee had nothing to play at. Now a drum five units across stands through the torii where the drive lands. It is a pad with a `spring` and a `throws` (`physics.throwOff`): a ball that touches the skin leaves one way, left over the brook to the east valley, about 12 units from the pin. A straight full drive hits it, a short one bounces back off its side, and there is a bunker on each side of it. The drive over the spur is still there. Its picture is `js/render-taiko.js` and the pad itself is not drawn. The skin leans back so that it shows from the tee. Bot with hands 3.25 → 3.6; about 5% more triangles.

**Sculpted greens (v1.515.0, PLAN.md §0).** Twin Passes is split by a ridge, Caldera Crossing has a small crater with the pin beyond it and a bank round its back right, Crimson Bridge its shelf on the bunker side, Switchback Ridge a last step up, Two Valleys its tiers at a gentler slope and The Summit Shrine a dome in a wider ring. Crimson Bridge and Two Valleys had broken the 0.14 slope rule. The human bot stayed at 22.8 against par 26: only Twin Passes got clearly harder, and Switchback Ridge, the hardest hole, a little easier.

The perfect bot plays it in 14 against par 26 (every par 4 and par 5 drive
leaves a real second shot, so it is in `tests.html`'s `REBUILT` list). With
`BOT_HANDS` over 6 rounds per hole it averages 21.5 against par 26 (−4.5, zero
unfinished rounds; Crimson Bridge averages 3.00 with 0.17 splashes/round and
Switchback Ridge 4.33 with 0.17 splashes/round).

**The crags (v1.352).** Each basalt crag is `hakCrag`: a low plinth (`wall`,
the sheer face a rolling ball comes back off), a broad jagged shoulder crown
to about three fifths of the summit, and three leaning pinnacles out of it.
The owner's complaint was that the old two-tier drums "don't look that great,
and you can pass thru them": the cone on top was scenery only. Since v1.352 a
`pad.crown` is ground — `physics.crownTris` is the one copy of its triangles,
and `render.addCrown` builds its mesh from those same triangles — so a ball
that flies into a peak meets the rock that is drawn (Alpine's granite
outcrops got the same fix). Keep a crown's rings nested under any jitter
(the comment over `HAK_SHOULDER`) or it stops being a height field. A crag in
the Crimson Bridge gorge passes the floor as `ground`, or its plinth is six
units of bare drum.

### Home Turf: real holes (v1.399.0)

The owner (2026-12): "Could you figure out a way we could try to replicate
some real golf courses? Or an approximate of them" — then "Start with Sveg
hole 1 and 2", and "They can be on a course I will add more onto in the
future". Each real course now has its own ground and scorecard. A
`real: true` course can hold one to eighteen holes. See
[REAL-COURSES.md](REAL-COURSES.md) for tracing, elevation and scale.
For a new club, start with the [laser and photo survey](LASER-COURSES.md)
and its command-line tool.

The clubs grow as the golf handicap falls. During a real hole, **Settings &
help** can fix them at **Bogey**, **Scratch**, **Tour pro** or a handicap of
your own instead. The [club distances](REAL-COURSES.md#equipment-on-real-courses)
are measured on level ground.

**Svegs GK** is a par-36 nine at Byvallen, Härjedalen. The yellow
tee distances below are from the club guide. The game measures directly to
the pin. Larger greens and small terraces give the approach room to land.
The first tee and the ninth green share the meadow by the red clubhouse.
The ground and trees use processed Laserdata Nedladdning, skog © Lantmäteriet ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). The surveys also used [Min Karta](https://minkarta.lantmateriet.se/) aerial and hillshade surveys and [OpenStreetMap](https://www.openstreetmap.org/way/574473136)
([© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)).

| # | Hole | Real | What it asks |
| --- | --- | --- | --- |
| 1 | Sveg 1 | 290 m par 4, index 17 | Drive right of the birches over the meadow crest. Two traps and a deep hollow guard the left of the green. |
| 2 | Sveg 2 | 115 m par 3, index 15 | From the raised bank beside the two nets, thread the gap in the pines. Carry the ridge and short bunker to the uphill green, with two traps behind. |
| 3 | Sveg 3 | 530 m par 5, index 3 | Drop into the first bend of the S, then turn back left through the woods. Five bunkers ring the far green. |
| 4 | Sveg 4 | 315 m par 4, index 9 | Pick a side of the pines near 150 m. Carry the dip to a plateau that slopes down to the right. |
| 5 | Sveg 5 | 155 m par 3, index 13 | Allow for the climb back toward the meadow. Sand guards the front right. |
| 6 | Sveg 6 | 425 m par 5, index 11 | Drive downhill along the left curve. The approach runs between a short right bunker and a long left one. |
| 7 | Sveg 7 | 350 m par 4, index 1 | Stay right at the bend, then turn left through the gap by the cabin. A timber crossing spans the dry ditch behind the green. |
| 8 | Sveg 8 | 290 m par 4, index 7 | Follow the narrow opening left onto a flat fairway. Three traps guard the front left and one sits back right. |
| 9 | Sveg 9 | 345 m par 4, index 5 | Pass the two left fairway traps. Aim for the red clubhouse on the hill to avoid the birches and water short right. |

**Tyresö Golf** shares one scanned valley across two nine-hole cards.
The distances below follow the Tee 40 survey. See [REAL-COURSES.md](REAL-COURSES.md)
for how the stream, terraces and sand were fitted to the scan.

| Front nine · par 32 | m | Par | Back nine · par 33 | m | Par |
| --- | ---: | ---: | --- | ---: | ---: |
| 1 · Clubhouse pond and creek on the right | 293 | 4 | 10 · Along the south bank | 414 | 5 |
| 2 · Woods left and sand right | 320 | 4 | 11 · Left bend past the pond | 361 | 4 |
| 3 · Over the footbridge | 140 | 3 | 12 · Return through the trees | 301 | 4 |
| 4 · North along the forest edge | 254 | 4 | 13 · Uphill to the wooded ridge | 144 | 3 |
| 5 · Across Fnyskdiket | 156 | 3 | 14 · Northern woodland | 334 | 4 |
| 6 · Open green by the crossroads | 104 | 3 | 15 · Diagonal sand | 118 | 3 |
| 7 · Creek on the left | 275 | 4 | 16 · East along Fnyskbäcken | 292 | 4 |
| 8 · Four traps, two in front | 95 | 3 | 17 · West past the range | 178 | 3 |
| 9 · Short par 4 to the horseshoe | 210 | 4 | 18 · Peninsula green | 146 | 3 |

### The map of Sweden (v1.409.0)

The owner: "promote the new real life golf courses on the main screen with
a special picker (with a stylized map of sweden) I will add more in the
future". Then: "a line and a pin on the actual location so you can spread
out the clickable area while still being true on the location". And last:
"close to rest of UI feel … a bit less detailed and stylized".

- **The card**: `.real-cell` sits straight under the main quest, above
  Multiverse and Endless (the owner, 2026-12-22: "promote the real courses to
  be the main game mode directly under the main quest"). It is one plate with
  two presses. The button at its foot, `#menu-quest-real`, plays the next real
  course without a finished round ("The main quest", below). The rest of it is
  the door to the map, `#menu-real-door`, in the real courses' tint. Its eye is the
  map in a disc with a light on each club. Its lines come from
  `G3.REAL_CLUBS`: the clubs' names, then a count of clubs, courses, holes
  and stars (`game.js → drawRealDoor`).
- **The page**: `#menu-real` takes over the dialog the way a course's page
  does (`menuReal`; `game.js → drawRealMap`). It has a head, the map, and
  the clubs under their areas. Each club has one button per course, which
  tees off at once. Pressing an area on the map narrows the list to it and,
  on a phone, scrolls down to it. The search box matches club, place, area
  and course names, with or without å, ä and ö.
- **A club's page** (`drawRealClub`): its name in the list opens it. It has
  the real place in a few lines and a link to the club's website
  (`G3.CLUB_NOTES`), and each course to play from the first tee or from any
  hole, on the course's own page. That the game is not affiliated with the
  clubs is said once, in About, with the data credits (the owner: "You don't
  need to repeat the disclaimer").
- **The course from above** (`game.js → courseMap`, `maps/<ground>.svg`), one
  map per eighteen, above the nines played on it. The owner, 2026-12-23, on
  the map drawn for Mariestad: "I really likes this viz", and "fine if it only
  shows if you expand the selector". So the files are ready-made by
  `tools/bake-maps.mjs`, 15 to 40 KB each, and are fetched when a club's page
  opens, never for the list. A tap picks the nearest number and offers to
  start there. North is up, or left on a course much wider than it is tall.
- **Areas, not clubs, on the map** (the owner, 2026-12-22, on eleven club tags
  on a phone: "This is a mess and laggy selector"). The tags ran off the
  plate, their lines crossed the country, and every club was listed again
  underneath. An area is a club's `region`.
- **No hole plans on it, and the world holds still behind it**. A plan needs
  the club's ground, so scrolling the list fetched 13 club files and built
  each one. `game.js → behindRealMap` keeps the last picture of the world
  while the page is up.
- **The map** (`js/realmap.js`): a flat SVG in the clubhouse's matte
  colours, from a Natural Earth outline baked by
  `tools/bake-sweden-map.mjs`. It uses a transverse Mercator on 15°E,
  SWEREF 99 TM's own meridian. Each club is a pin on its true spot. Each
  area is a tag in a column east of the pins, north to south. Its line runs
  due east from its pins before it slants to the tag, so lines never cross, and the panel grows if the column needs more height than the map.
- **Quality** (v1.410.0, updated to icon chips): every real course carries `quality`, 1
  Raw scan (amber warning triangle), 2 Refined (lime diamond) or 3 Hand-tuned
  (gold star) (`G3.REAL_QUALITY`). It is an icon chip on the course's card and its
  club's heading, and a line on its page, with a legend under the map's
  head. The map has no words on it any more; the owner struck the country, sea
  and Arctic Circle names off it.

- **The trip to the tee** (`#tee-trip`): a small patch of course that is
  furnished as the real one loads. The owner, 2026-12-22, on the neon black
  hole it replaced: "a bit too cool … actually shows some props as they loaded
  in? Like a flag, stone, tree etc." Turf, water and sand come while the
  ground is fetched, stones while the holes are laid out, trees and the flag
  while the scene is built (`game.js → takeCourse`, `shapeTrip`). Within a
  step the props are timed, not measured: the scene build is one long block,
  so they are layers the compositor can move without the main thread.

How a club gets on it, and how the tags behave when many clubs sit close
together, is [REAL-COURSES.md](REAL-COURSES.md) → "6. Putting a club on the
map".

### Share links

The owner, 2026-12-23: "Can the direct links to the golf courses also have
better preview when you paste them in" Messenger. A chat app reads the preview
out of the page's tags without running a script, and GitHub Pages serves the
same `index.html` whatever the query string says, so `?course=ada` can only
show the game's own card. Each released real course (quality 2 and up) has a
small page instead, `golf3d/<course id>/`, with its own title, words and
1200x630 picture. It sends a person straight on to `?course=<id>` and keeps
the rest of the link (`&hole=3`). A club's first course carries the club's
name and all its holes. The others carry their own.

- `tools/bake-share.mjs` writes the pages from the course data and, with
  `--shoot <id>`, takes the picture from the spot in its `CAMERAS` table.
  `check-site.mjs` fails when a released real course has no page or picture,
  or when a name or par has changed since the page was written.
- **Share this course** on the club's page sends that link, and `syncCanonical`
  points the page's canonical at it while a real course is played, for a
  phone browser that shares the canonical address.
- The pages are neither in the sitemap nor `noindex`: a `noindex` page needs a
  `robots.txt` rule here, and that would shut the chat apps out too.

### Magnet strips

v1.290.0, from PLAN's list of one-field surfaces ("a well stretched into a
line"). A hole's `magnets` are segments; `physics.magnetPull` is the pull on a
point, read in the grounded branch of the step (`magnetise`) and in the rest
check, where a magnet counts as slope as a well does, so a ball is never left
sitting in its pull off the line. Two things decide how it plays, and both are
on purpose:

- **The pull is nothing on the line and nothing at the edge of the reach**
  (a half sine across it), so a caught ball settles on the line rather than
  being thrown back and forth across it — and the damping of the speed
  *across* the strip, never along it, is what makes it catch at all. Measured
  on a lane: square across it, a ball struck at 9 (most of a full putt) is
  held on the line and one at 17 crosses.
- **Nothing beyond the ends.** A ball carried along the strip leaves its end
  on the strip's own line, so the end is aimed like a rail.

**Magna Save** (`parlour` 4, v1.294.0, replacing Two Ramps) is the hole built
round it: a drain cut in the middle of the table on the line to the pin, and a
strip in three legs round its west side, the last aimed at the pin. Struck
soft along it, a ball is carried round both corners and let go on the last
leg's line; firm, it flies off a corner. 0.21%, and 0.06% with the magnet
switched off (a bank off the east rail, which a bumper now stands across).
**Jackpot** (until v1.593) had a short strip in front of the pipe's mouth until v1.541.0; it was
only there to make the ace rarer, and went with the old table. A curve that
leaves a rail has to start half its thickness outside the edge, as the shell's
last turn does, or its end stands out of the rail and stops the ball.

A pad's holes (`pad.voids`) were only ever cut by the terrain path, which a
pad took only if it had bumps in it, so Bumper City's two drains had never been
drawn; any pad with holes takes that path now (v1.294.0), and the grass shells
there are no longer lifted twice (`addShells`, a `shape` is already lifted).
The cut follows the grid, so the grid has to be finer than the hole: cells are a
fifth of the drain's radius, and the lines a cup's square would drop are kept
(`tileAxes`, v1.475.0). Until then Magna Save's was a ragged gap.

### Gravity tiles

The owner's ask (v1.186.0): "some gravity tiles (so you can play either on the
wall or upside down on some gravity bending maps)". Built in v1.284.0, on Up
the Wall (`icehouse` 5) and Upside Down (`clockwork` 5).

**The physics stays flat; the picture folds.** The physics is a height field —
"down" is always −y, and nothing can stand on a wall — so a gravity hole is
authored as a flat net, like a box unfolded on the table, and played by
`physics.js` exactly as any other hole is. The bot, the hole lab, the rest map
and every assertion in `tests.html` see an ordinary hole. What is new is one
field on the hole:

```js
faces: { x0: -1, x1: 8, hinges: [{ z: 7, angle: Math.PI / 2 }, { z: 13, angle: Math.PI / 2 }] }
```

Each hinge is a line across the net at `z`; everything beyond it is folded up
by `angle` (π/2 a wall, π/2 again a ceiling, −π/2 back down to a shelf). Only
x-parallel hinges exist, so the fold is a profile in the (z, y) plane with x
unchanged — a net may still jog sideways between hinges. Pads are split at the
hinges; a pad across one would be drawn bent at its vertices.

**The bends are curves** (v1.316.0, the owner: "can the walls be a bit more
smooth and curved?"). A hinge is drawn as an arc of the net centred on its z,
`r` round — the hinge's own `r`, else `faces.r`, else 1.2 — so the floor runs
up into the wall like the inside of a pipe. The net is unchanged (an arc is as
long as the strip it is drawn from), so the physics still plays it flat. A
mesh bends only where it has vertices, so `sliceForFold` cuts every mesh of the
hole across each arc into strips a tenth of a unit deep when the hole is built,
at the same world-z cuts for every mesh so shared edges open no cracks. Keep
the tee and the cup (its whole radius) off the arcs — a cup in a bend is drawn
curved. Inside a bend a point higher over the net than the
radius would be drawn past the centre, backwards, so the camera's height is
capped under the radius near an arc (`foldCamCap`).

**The fold is in the vertex stage** (`render.js` → "gravity tiles"). Two of
three.js's own chunks — `project_vertex` and `worldpos_vertex` — carry it
behind `G3_FOLD` (normals are left unfolded on purpose: each face has its own
"down" and takes the sun as the floor does, where folded normals left the
ceiling dark), so a hole without faces compiles
the programs it always did. On a gravity hole every course material gets the
define and two shared uniforms (`patchFold`, with a cache key of its own), so
the pads, the rails, the grass, the ball, the aim line and the trail all land on
the folded faces with no code of their own. Anything below `FOLD_FLOOR` is left
alone, which keeps the country round the hole flat — and is why a gravity
hole's slabs are thin decks rather than plinths down to the surround. A
fragment that reads world position (the cup's cut, the turf's patches) sees the
net, which is the same net the physics sees, so it stays right.

**The camera turns with the face the ball is on.** Every camera mode works in
the net, as on any hole; for the draw only (`foldCamera`, undone by
`unfoldCamera` after it) the camera and its target are each folded where they
are — continuous across every hinge — and its up turns to the ball's face,
eased over 0.9 s as the ball crosses a band. Carrying the whole view through
the ball's face instead put a camera behind a ball on the wall under the floor.
The bands themselves are chevrons across each hinge (`addHinges`), drawn on the
net and folded with it, so they bend round the corner they mark.

**Little Planet** (`cinder` 3) is not a gravity hole any more. Since v1.563.0 it
is a round lawn on a ball of rock, level only at the pole, with ordinary
gravity (`ROCK`; the owner: "Perhaps one could do it without the gravity so you
have to hit the hole otherwise it will always fall off"). From v1.535.0 it was
one lawn bent over two long arcs (a hinge's own `r`: 7, then 4) with a flat
face between them for the pin. Three flags on `faces` came with that, and are
still there for a hole that wants them:

- `rock: true` fills the net's outline with broken rock (`addPlanet`).
- `over: 15` drops the country that far for this hole, so the planet hangs.
- `field: true` shows the field: motes that fall
  straight on to each face past the first band, with a ring where they land.

Over a convex bend the pin goes below the horizon, so the first bend is wide
and shallow (0.55 rad at 7): that is what keeps the flag standing up over it
from the tee. A sharper one hid it.

A hinge need not be a right angle. Up the Wall's (icehouse 5 until v1.574.0) was 0.87, and at
that slope the shelf and its flag are in view from the tee.

In a room three units high the camera's height
over a folded face is capped (`faces.camY`, 2.2 by default; `faces.side` keeps the seat that near the net's middle once the ball is off the floor, and `faces.look` lifts what the tee looks at, both for Upside Down, v1.472.0); uncapped, a seat
four units up was folded through the far wall and out under the floor. And a
deck's underside on a gravity hole is the side material (`punchedSlab` splits
ExtrudeGeometry's lid group, bottom first), so a ceiling seen from outside is
rock or timber, not a lawn with a cup in it. Seen from outside, a gravity
room's walls used to read near-black: its outward faces point down in the net,
and with the normals unfolded they faced the ground. Since v1.316.0 a face
pointing down the net past the first bend has its normal turned up
(`defaultnormal_vertex`), so the outside takes the sun as the floor does.

Nor is anything folded beyond the net's own ends (`g3Box`, from the pads plus
a unit). The scenery's posts stand up through `FOLD_FLOOR`, and before the box
a post well past the ceiling had its top folded back over the hole — a yellow
line drawn across the sky from the post to the room, on Upside Down.

What it does not do yet: nothing on a gravity hole casts a shadow but the ball
(the sun's shadow pass draws the net unfolded, and its flat shadow lay on the
ground under the box); the club at the ball is hidden on
a gravity hole; and a lofted ball would fly straight across a fold, which is
why both holes are putter-and-mallet holes. `shader-tests.html` → "GRAVITY
TILES" checks the chunks, that every gravity hole compiles folded programs,
that the fold is continuous at every hinge on the surface, and one known point.

## The plans

The course picker used to be a list of names, and with ten courses that are
no longer all the same kind of golf, a name stopped being enough. "Quarry Ridge
— ramps, ledges and a long way down" tells you almost nothing next to a picture
of Halfpipe, and nothing at all about the difference between a six-unit mini
golf lane and forty units of open links. So every hole is drawn: six plans
under each course, and one on the card that introduces the hole you are about
to play. Clicking a plan starts the round on that hole, which is what you want
when you have come back for the one that beat you.

**Every pixel is a question put to the simulation.** `minimap.js` samples
`physics.surfaceUnder` — the same function that decides what the ball is
rolling on — rather than reading the pad list and filling rectangles. That is
slower, and on a links hole with sixty humps under the point it is a great deal
slower. It buys two things. The rolling ground draws itself, because the
shading is a Lambert term over the *real* gradient at that pixel (`padGrad`),
so a dune reads as a dune rather than as a flat green rectangle. And there is
nothing to keep in step: the disc greens, the inlaid bunkers and the dune
fields all turned up in the plans the day they turned up in the game, without a
line written here, and none of them can turn up here *wrong*.

Three things are not sampled. Walls are drawn on top afterwards, because a rail
0.3 units thick would come out as a dotted line at thumbnail scale — and a tree
is drawn as its canopy rather than its trunk, since the trunk is what the ball
hits and the canopy is what you are looking down at. The tee and the cup are
drawn at a size you can see rather than at a size that is true: a 0.4-unit cup
on a hole eighty units long is a third of a pixel.

The palette is flat and daylit rather than the theme's, because a plan is a
diagram before it is a picture — Windmill Works is played after dark and its
plans would otherwise be six black squares. Ground beyond the boundary keeps
its shading and loses its colour, which is the honest way to draw somewhere
your ball can go and you would rather it did not.

**The yardage book (v1.276.0).** On top of the shading the plan carries the
mowing — broad bands down the fairway along the tee-to-cup line, about eight
metres wide on a long hole, finer ones across the green, a grain to the rough —
and a last pass (`inkEdges`) that inks every edge between surfaces: a dark lip
on sand, a collar on the green, a pale shoreline on water. Trees throw a
shadow south-east; the pin is a stick and a red pennant sized to the plan. The live map
that could be opened over the course was this plan too, until the map became the
hole itself from above ("The three cameras" → Map).

**And the picker is now three pickers.** At seven courses the list with
headings in it was already long; at ten it stopped being a picker, because
nobody arrives wanting to browse all three kinds of golf. So the headings
became tabs — one group on screen at a time, its own colour running through
every card and plan frame under it, and the plans for the other two never
drawn, which is also why it opens faster than it did with seven courses on it.
The one thing a filtered list can hide from you is the course it is offering
next, so when that course is behind another tab, that tab gets a dot.

Frames are shaped per course, from the average of its holes: a mini golf lane
is two and a half times as deep as it is wide and a links hole is nearly
square, and one aspect ratio for both letterboxes whichever it was not chosen
for. Plans are drawn once and cached by course, hole and size, so the picker
costs about a fifth of a second the first time it opens and nothing after that.
`tests.html` draws all sixty and checks that each fills its frame and that
both ends of the hole are inside it.

### The draw

Twenty-one courses is more than a list is good for, and the order they are in is
the order they were *built* in — Seaside Green first because it was the first
one that existed. So the picker has a second way out of it, and it is the fifth
tab on the row: a die, four chips saying how it should be thrown, and a switch
that turns the throw into the mode.

**It is a tab because it is a way of getting a course**, which is what the row
above it is a row of. It spent its first year as a block pinned to the bottom
of the list, which put it under whichever kind happened to be open and made the
draw read as an appendix to mini golf; and being sticky cost it an opaque
backing, a z-index and a blur, all so the cards could pass underneath. As a tab
it trades places with the list — exactly one of the two is on screen — and
carries its own colour out of `G3.SHUFFLE_GROUP` the way each kind carries
its own. The count on it is what the current mode could hand you *right now*,
not a shelf of courses filed under it: nothing is filed under it, and
`coursesInGroup('shuffle')` is empty on purpose.

The draw holds **every world as well as every course** (v1.257.0, the owner:
"its missing the worlds here"): each of the World Tour's holes is in it as
itself, a one-hole `world-<id>` the way its own card plays it, and the worlds
are a fourth kind in the row of ticks (`G3.WORLDS_KIND`, `G3.drawPool()`,
`G3.drawKindList()`). A world counts as played, starred and recorded off its
one hole; a course off its finished rounds and every hole's stars.

The six presets ("How it picks") exist because "random" on its own answers the
wrong question after the first few rounds:

| Preset | Draws from | When it runs out |
| --- | --- | --- |
| **Smart shuffle** (id `any`, the default) | everything, kind first, leaning towards what you have played least | — |
| **Pure luck** (`luck`) | everything, kind first, nothing weighed by the save | — |
| **New to you** | what you have never played | what you have played *least* |
| **Stars to win** | what does not hold three stars on every hole | widens to anything |
| **Beat a best** | what already has a record on it | widens to anything |
| **Same kind** | the last *kind* tab you looked at (a world means the worlds) | widens to anything |

Smart shuffle keeps the old "Anything"'s id because it is the same draw, so a
save that chose that keeps it. Every preset but Pure luck leans
(`mode.lean`, read by `randomCourseId`). The count on each is split into
worlds and courses, which are different sizes of thing. The front page's
Surprise me tile says which preset (and which kinds, if narrowed) it will use.

**Each of them says all of that on itself**, in a sentence under its own
name, with the number of courses it would actually hand you on the same line.
They used to be four chips carrying a name and a bare figure, with the meaning
in a `title` — which is a tooltip, which a phone does not have, which made the
four of them unlabelled on the device most rounds are played on. "Same kind"
is the one whose meaning moves with where you are standing, so its line names
the kind rather than pointing at it: *right now that is mini golf*.

Two rules hold across all four. **Never the course you are already on** — a
surprise that hands you back the hole you are looking at is the one result
nobody wants — and **a mode never comes back empty**. "New to you" stops
meaning anything the moment you have played all fifteen and "beat a best"
means nothing before the first round is finished; a button that does nothing on
press is worse than one that widens its net, so each mode has a written-down
fallback, `shuffleDraw` reports whether it took it, and the option says so out
loud in place of its own description: *you have finished a round on all of them
— this draws from the ones you have played least*. It **replaces** the
description rather than joining it, because "only courses you have never
finished" is no longer true of what the button would draw, and printing it
beside a count of fifteen is a flat contradiction. The count is always what
the draw would really offer, widened net included, so the figure and the
sentence beside it can never disagree.

The line under the button is not a fifth description. It says the one thing
about pressing it a player cannot see coming: *loads a course straight away —
no list, no second tap*.

### …and which kinds it may reach for

Under the modes is a row of ticks, one per kind of golf, and it answers a
different question from the mode above it. **A mode narrows by history** —
where you have been, what you hold a record on — and its answer moves as you
play. **The ticks narrow by what the courses are**, and that answer does not
move: somebody who bounces off crazy golf does not want it drawn on *any*
mode, and should be able to say so once rather than re-reading the reveal
every time it comes up. So `kinds` is filtered before the mode rather than
being a fifth mode — which is also the only shape under which "same kind" and
"only these kinds" can both be true at once.

Ticks rather than another radiogroup, because they are not one of a set: any
two of them, or three, is a sensible answer. Each chip carries the same mark,
name and count the tabs at the top of the dialog carry, and keeps its own
group's tint, so a lit chip and the tab it corresponds to read as the same
shelf. A kind that is out is struck through on its name and *not* faded as
well — four things already separate the two states, and an `opacity` on top of
them is the one that takes an unticked chip under `ui-tests.html`'s own 3:1
floor. The chip nobody can read is the chip nobody presses to put a kind back.

Same bargain as the modes: **untick everything and the draw does not die.**
`shuffleDraw` reports `widened`, uses every kind, and the line under the row
says so — *nothing is ticked, so the draw is back to every kind*. That is why
the row does not have to refuse the last press; a tick you cannot untick is
worse than one that tells you what it did. `widened` is deliberately not
`eased`: the two say the net was widened for different reasons, and the picker
prints them in different places.

Every count in the panel is made out of the same draw the button will make,
the ticks included — the four mode counts, the figure on the draw's own tab,
and the sentence under the chips. That is one call per row into `shuffleDraw`
with the *whole* of `shuffleOpts()` and a single field replaced; the afternoon
these were built out of a hand-listed subset of the options instead, the mode
rows said fourteen while the tab beside them said six.

The ticks are stored as the kinds left **out** (`loftLinks.shuffleSkip`), so an
empty value is "all of them" — which is both the default and what every save
file written before the setting existed says. Stored the other way round, as
the kinds to include, a fifth group of courses would arrive already unticked
for every existing player, because their save file would be a list that had
never heard of it.

The demo does not read them, and does not read the mode either. Both are what
somebody wants dealt to *them*; the attract loop is showing the game to a room
it is talking to, and it draws from all fifteen — see `demoRound`.

**The draw itself is pure.** `G3.shuffleDraw` and `G3.randomCourseId` in
`courses.js` take the mode, where you are standing, which tab is open, which
kinds are ticked and the save file, and the random source is handed *in* — so
`tests.html` holds the dice and every assertion about the draw is exact rather
than statistical.
`game.js` owns the two things that cannot be: the DOM and the three keys under
[Saving](#saving).

The switch is what makes it a mode rather than a button. With it on, the end of
a round stops offering the next course down the list and offers a throw
instead — and **stops naming it**, because a card that says where you are going
has given away the whole of the draw before the press. Pressing it does not
open the picker either: a surprise you have to approve in a list is not a
surprise, so the course loads and a toast is the reveal.

"Same kind" is the one thing a tab of its own could have broken, because the
draw's tab is not a kind. It reads `menuKind` — the last kind tab that *was*
open — which is what "the tab you are looking at" always meant in practice, and
which falls back to the kind of the course you are standing on outside the
picker and on the first opening. `closeMenu` clears it: a tab you were looking
at five rounds ago is not where you are standing.

The tint is the part that bit. Every declaration in this panel is a
`color-mix()` over the open tab's colour, and the colour used to be declared on
`.course-list` — which the panel is a *sibling* of, not a child. An undefined
custom property inside a `color-mix()` is not a colour that falls back; the
whole declaration is dropped at computed-value time, so the button lost its fill
and took a `currentColor` border, the marks and counts lost theirs to
inheritance, and the block shipped drawn in white outline. It is declared on the
dialog now, and `ui-tests.html` sweeps the stylesheet for the same shape of
fault everywhere else.

## How a hole is built

```js
{
    name: 'The Cannon', blurb: '…', par: 3,
    tee: { x: 3, z: 1.5 },              // y is filled in from the pad below
    cup: { x: 3.5, z: 12.6 },
    pads: [ pad(x, z, w, d, y, kind, sx, sz) ],   // the cup is cut into one of these
    water: [ rect(x, z, w, d, y) ],
    gaps:  [ rect(…) ],                 // where *not* to build a rail
    extra: [ wall(…), slider(…), spinner(…) ],
    round: 1.1                          // outside corners' radius; 0 keeps them square
}
```

- **pad** — `kind` picks the friction *and* the angle of repose: `green` (the
  quickest, and the least willing to hold a ball on a slope), `fairway` (mown
  longer, so a driver runs about a fifth less), `wood` (bridges and ramps:
  slick, you carry your speed, and a ball left on one goes back down it),
  `sand` (a bunker eats a shot and holds whatever lands in it, and caps the
  long clubs played out of it — see [the bag](#the-bag)), `rough`.
  `sx`/`sz` tilt it, `bumps` curve it, `r` makes it a disc. Pads must not
  overlap unless one is clearly a bridge above another or one is an `inlay`;
  anything else fighting for the same point would make the surface lookup
  depend on array order, and `tests.html` asserts it never does.
- **water** — a rectangle with a surface height. There is no pad above it, so
  the ball falls in: splash, one stroke, replay the shot from where it was
  played.
- **pond / burn / mere** — water in a hollow rather than in a box, which is
  how the long game stopped having rectangles of blue in it. `pond(ground,
  lobes)` lays the lobes (`[x, z, r, depth]`) into the ground as hollows and
  hands back the water, its level set under the lowest point of the ground
  round both the lobes and the box it is drawn as — so on a fall the water
  stops at the downhill rim instead of being laid over the grass beyond it.
  Call it before the inlays, and keep a hollow's whole radius off fairway and
  green: a fairway has to hold a ball everywhere. `burn(points, r, depth, seed)`
  strings lobes along a line for a burn; `mere(cx, cz, rx, rz, depth, seed)`
  packs a lake's worth inside a wobbling outline. A handful of big lobes always
  comes out as a handful of circles, and many small overlapping ones is what
  comes out as one shoreline. **Anything inside a pond's box and below its
  surface is wet**, island included: water all the way round something (The
  Ait's ring, a `burn` along a closed loop) needs that something standing
  above the surface by more than a cup's depth, or a holed putt is a splash.
- **wall** — a box. `yaw` turns it, `move` slides it on a sine, `spin` rotates
  it. A `spinner` is a blade authored the way you think about it (middle,
  length, thickness); a `slider` is a gate.
- **beam** — a bar on two posts, and the one obstacle in the game that punishes
  loft instead of rewarding it: the underside clears a resting ball's crown and
  the first hop after a chip, so a putt goes under; the top is out of reach of
  the highest club in the bag, so nothing flies it. Put one in front of a green
  and the wedge becomes the wrong answer. The posts are real walls, not
  scenery — partly for the rule that the ball must hit what you can see, and
  partly because they do the explaining: a bar hanging in mid-air reads as a
  wall from the tee however carefully it is lit, and a bar on two legs reads as
  a doorway, which is the one thing the player has to understand before taking
  the shot.
- **pen** — four walls round a rectangle: no door, so the only way in is over
  the top and down.
- **bowl** — a funnel green in nine pads: a flat floor, four ramps up to a rim,
  and four corners that are *the two ramps beside them added together*. That
  last part is the whole trick — a corner built as the sum of its neighbours
  meets both of them exactly, so the nine tile without a single step for the
  ball to stub its toe on. The cup goes in the flat floor, because the mouth has
  to sit a clear radius inside one pad and a cup on a seam would not.

- **bands** — how Ashdown Park is written, because a full-size hole is not a
  lane but a stack of strips. A row is a depth followed by cells laid west to
  east: `[width, kind]`, or `[width, kind, y]` for a bunker sunk below the
  grass, or `[width, null]` for a hole in the ground where a lake goes.

  ```js
  pads: bands(0, [
      [5,  [4, rgh], [9, fwy], [7, rgh]],                    // the tee
      [13, [4, rgh], [9, fwy], [7, rgh]],
      [4,  [4, rgh], [6, fwy], [3, snd, DIP], [7, rgh]],     // and a bunker
      [9,  [5, rgh], [11, grn], [4, rgh]]                    // the green
  ])
  ```

  Rows are how a hole is *written*, not how it is drawn: identical cells in
  consecutive rows are glued back into one pad afterwards, which takes Long
  Meadow from twenty-nine slabs to nineteen and removes a seam neither the
  physics nor the eye could find. Cells of different kinds at the same height
  are neighbours, so no rail is built between a fairway and its rough — the
  only rails a parkland hole gets are the boundary fence round the outside,
  which is what a real course has too.
- **crag / crags** — rock, and the reason two of the three long courses no
  longer look empty: a heath and a links have no trees on them and do have
  stone. Unlike a canopy a boulder is solid all the way up — that is the
  ordinary case, and a canopy is the exception only because nothing in the bag
  can fly over one — so what the renderer draws is what the ball hits. `crags`
  scatters a group of them from a seed. Authored by its middle, like a tree.
- **tree** — a trunk that is a real wall, authored by its middle, with a canopy
  the renderer puts on top. Only the trunk is solid: no club in the bag lifts a
  ball much above 1.6 units, so a tree is a thing you go round, and a solid
  canopy would only mean the ball stopping in mid-air. `treeline()` puts a
  stand of them along a line. **Leave `y` out and `build` seats it on the
  ground**: the height a tree stands at is a second copy of the height field,
  and on a course that climbs four units the copy goes stale — trunks were
  standing a clear two units in the air on holes whose rows had been retilted.
  Name a `y` only where a tree is meant to stand somewhere other than on the
  ground under its own middle.
- **bumps** — humps on a pad, so the ground curves. `hill()` is one,
  `ring()` a circle of them (a punchbowl, or a dell), `dunes()` a seeded field.
  See [Whinstone Links](#whinstone-links).
- **trough / channel** — curved ground for the drawn holes: the same raised
  cosine a hump is, measured from a *spine* rather than a point
  (`physics.padHeight`). `trough(x0, z0, x1, z1, r, a)` lays it along a segment
  — with `a` below zero on a pad lifted by `-a` it is a half-pipe, a floor that
  curves up into both walls (**Halfpipe** on Quarry Ridge); `channel(cx, cz, R,
  r, a, a0, a1)` lays it round a circle or an arc, a banked turn or a curved
  gutter. A pad whose only bumps have a spine is *shaped* ground, like a ramp,
  and is exempt from the suite's "holds a ball everywhere" rule; relief is not.
- **arc** — a curved rail: `arc(cx, cz, R, a0, a1)` is chords of `bank`, one per
  ten degrees, each a rail's thickness longer than its chord so neighbours
  overlap. Angles are `atan2(z, x)`; a chord's yaw is −θ − π/2.
- **road** — ground that bends, and the first pad in the game whose rectangle
  is not its shape at all (v1.126.0). Every other pad is a box with something
  done to it — a corner rounded, a side mown, a disc inscribed in it — and every
  one of them still has four sides running along x and z, which is why every
  bend on a drawn hole was a right angle: two rectangles meeting at a corner,
  with the outside of the corner rounded off at best. A road is laid along a
  centreline instead, and written the way it would be driven:

  ```js
  road({ x: 2.5, z: 0.2, dir: 0, w: 2.4, y: 1, caps: 'start' }, [
      ['line', 4, { kerb: 'in' }],                       // straight on
      ['arc', 3.2, Math.PI / 2, { kerb: 'in', bank: { a: 0.9, lip: 0.5, r: 2.6, span: [0, 0.7] } }],
      ['line', 0.7, { kerb: 'in' }]                      // round a radius, then on
  ])
  ```

  `dir` and each turn are yaws, the sense a shot's aim is measured in — 0 is up
  the hole, and a positive turn swings the road towards +x. Each piece leaves in
  the direction the last arrived in, so however it is written the road has no
  kink anywhere along it; that is the whole reason it is a drive and not a list
  of points. `caps` rounds an end (`true` for both, or `'start'` or `'end'`); an
  end that runs on under a green stays square and stops short of the cup. A
  road gets no rail of its own — on a ledge both sides are a brink unless
  somebody says otherwise — and a piece's `kerb` (`'in'`, `'out'` or `'both'`,
  on a straight the sides of the nearest turn) asks `enclose` for one, laid off
  the ground as `railFor` lays any rail; a kerb round a turn is chords with one
  `bend`, drawn as a single smooth kerb exactly as a rounded corner's is.

  A road is a pad, so its height is not its business: its level is `y`, and a
  `bank` on a turn is a `channel` laid along the outer edge with its profile
  reaching the inner one — a flat gutter inside, a lip outside — which
  `padHeight` and `padGrad` already know. The channel's rounded end is the ease
  in and out, about `r` long, so a turn that has to be level where it finishes
  stops its spine short with `span`. The pad's `x/z/w/d` are its bounds and
  nothing more. What reads the shape is the same short list as for a rounded
  corner: `physics.padContains` (`laneHas` — per piece, a band of radius or a
  span along it and then a cross product, no `atan2`, because this is asked of
  every pad on every substep), `physics.laneOutline` for anything that walks
  the edge — the slab's extruded outline (`render.slabShape`) and its grass,
  the skirt, the inspector, the editor's plan — and `render`'s ribbon of rows
  square across the road for a banked one, whose cup would need a square patch
  a ribbon has not got: a cup goes on a level road or on a green laid over the
  end of one. The minimap and hole-lab.html sample `padContains` a pixel at a
  time and draw the curve for nothing. The editor carries a road whole, draws
  its outline and exports it as data; it has no handles for a centreline, so a
  road is not something to drag there. **The Ledge** on Quarry Ridge is the
  first one.
- **contour / scoop** — the same humps, applied to a *drawn* hole, off a seed
  made from the hole's own name so a hole's ground is the same on every load.
  Every bunker on a drawn hole gets `scoop`'s dish automatically in `build()`;
  only a hole that says `rolling: true` gets `contour`'s humps on its grass.
  See [Relief on a drawn hole](#relief-on-a-drawn-hole).
- **circle** — a disc pad, and an inlay: laid into whatever it is standing on
  rather than cut out of it. Round greens and round bunkers; give it an `rz`
  and it is an oval, which is what most bunkers want.
- **inlay** — the same disc, laid into ground that already exists instead of at
  a height written by hand. It reads the pad under its middle and takes that
  pad's cross-fall and level, so a disc on a tilted row is flush with the row;
  a bunker takes the ground's humps as well and lies on the hillside it was cut
  into. A green does not — a disc with humps is drawn as terrain, which cannot
  punch a cup — so a green goes where the field is flat. Every long-game green
  and bunker is written this way now; see
  [Round greens and oval bunkers](#round-greens-and-oval-bunkers).
- **form / SD / dial** — a hole drawn as a picture rather than built of
  boxes, and a ring that turns. See
  [Freeform golf](#freeform-golf-holes-drawn-as-pictures).
- **note / inlay / drum** — a pad or a wall that plays when the ball rolls on
  to it or strikes it, a drawn piece laid into a railed shape, a pop bumper
  drawn as a drum. See [Encore Hall](#encore-hall-instruments) and [Curio Hall](#curio-hall-three-halls-v13540).
- **mirror / pillar / tint** — a rail that gives the bounce back, a glass
  column, a pad in one colour. See [Prism Pavilion](#prism-pavilion-optics).
- **sprung / belt / pipe** — the ground doing something rather than sitting
  still: a launch pad laid into the floor as a disc, a pad with an acceleration
  on it, and a mouth with somewhere it puts you. See
  [Adventure golf](#adventure-golf).
- **aperture** — a wall you go *through*: jambs, a sill and a lintel round an
  opening somebody placed. A doorway, a letterbox, a hoop or a portcullis
  depending on where the opening starts and stops. See
  [Walls you go through](#walls-you-go-through-and-bats-that-stop).
- **flipper** — a bat that sweeps between two angles and stops at each end. A
  blade is a cycle; this is a moment.
- **bank** — a wall standing at an angle, authored by its middle, its length
  and how far round it is turned. The solver has understood a rotated box since
  the first blade, and until Pinball Parlour needed a slingshot nothing standing
  *still* had ever used it. A rail square across a lane sends the ball back the
  way it came; one turned thirty-five degrees sends it somewhere neither of you
  chose. Forty-five is the one angle that does neither — it turns a ball through
  a right angle, which is a line anybody can read, and that is what the first
  hole on the card is built round.
- **open / fence** — an open hole gets no generated rails at all, and a `fence`
  rectangle instead: the ball is out of bounds if it comes to *rest* outside
  it. Marked on the ground with white stakes, which are scenery. On a
  parkland the stakes stand back from the line of play (`widen(fence, w, e)`)
  and a `forest` fills the room between: a seeded wood, trunks kept out of
  `keep` clearings (`clearOf(lobes)` for a pond), so a sliced drive finishes
  among trees rather than out of bounds.
- **commons** — `bands` with the country round it, and how the two parkland
  courses stopped being bathtubs. It grows every row by a margin of rough on
  both ends and puts a flat apron before the first row and after the last, then
  hands back the ground *and* the property line to use as the `fence`. The
  margins belong to the rows, which is the whole trick: a strip of country
  leaves the property at exactly the height and tilt of the row it continues, so
  there is no step down either side of the hole and nothing for `enclose` to
  build a rail on even if it were asked. See
  [No fence on the long game](#no-fence-on-the-long-game).
- **mow** — what `commons` and `moor` do to a hole's fairway after laying its
  rows, and what stops it being a stack of rectangles. Every run of rows with
  one fairway in each becomes a *ribbon*: the rows' own centre and width, eased
  across each seam so a fairway that jogs between rows bends instead of
  stepping; a few long sines on each side so the two edges wander
  independently, never by more than a third of the rough beside them or an
  eighth of the fairway; and a quarter-ellipse at each end where there is rough
  beyond it, so a fairway finishes in a curve. A side next to a lake or a
  canyon keeps its straight edge — that edge is the hazard's, not the mower's.
  The fairway and the rough beside it each hold the *same* edge object
  (`pad.west` / `pad.east`), which `physics.mowEdge` evaluates and
  `physics.padContains` and the renderer's terrain both ask, so where the ball
  plays fairway and where the grass is drawn as fairway is one answer. A pad's
  own `x` and `w` stay the cell it was written as, which is why the editor, the
  audit and the minimap's framing never noticed. `tests.html` holds it to
  covering exactly the ground the straight rows covered, point for point. Pass
  `mow: false` to `commons` for a hole that wants its ruled edges back.

### Rounded corners

**A fenced hole's outside corners are rounded** (v1.92.0), and nobody writes
which ones. Every drawn hole used to be ruled with a set square — a lane a
rectangle, a dogleg two of them — and from above every mini course read as a
diagram of itself. Real crazy golf is built of kerb that bends, and the
outside corner of a lane is where it bends first.

`build` decides it from the ground (`courses.roundCorners`): a corner is
rounded when both edges meeting there are rails with nothing beyond them. It
keeps its square when anything about it is load-bearing — a neighbouring pad
or a gap along either edge or across the diagonal (a floor that carries on, a
shoreline left open, a brink you are meant to fall off), anything in `extra`
whose footprint or sweep reaches the corner (Sea Legs turns the ball off a
rail laid across one), the tee's or the cup's flat within reach, or a pad that
is not a plain slab (a disc, contoured ground, a mown fairway, a belt, a
launch pad, a hovering tee). The radius is `ROUND` (1.1), or a quarter of the
pad's narrow side if that is less, so a plank keeps a plank's corner. A hole
may name its own with `round: 0.6`, or `round: 0` to keep every corner square.

One field, `pad.round` (a radius for any of `sw`, `se`, `nw`, `ne`; s and w
are the low z and the low x), and four readers:

- **physics** — `padContains` cuts the corner square outside the
  quarter-circle, so the minimap, which samples the physics a pixel at a time,
  draws the curve for nothing;
- **the rails** — `edgeRails` stops each straight rail exactly where the curve
  starts and `cornerRails` stands an arc of chords on it, on the same line and
  to the same height rule. Each chord carries a `bend`, the curve it belongs
  to;
- **the renderer** — the slab and its grass are extruded from `slabShape`, and
  each `bend` is drawn once as one smooth kerb (`addBend`) instead of as its
  chords, which side-on read as a fan of flat boards;
- **the editor** — it never imports a chord as an authored wall (a chord is a
  turned rail, which is otherwise how the editor spots one); `build` lays them
  again off the ground.

`tests.html` fires a ball at every bearing from the middle of a test lane and
from beside each corner, and counts any that leave the hole and would not have
left the same lane with square corners; with `cornerRails` taken out it
counts fifty. It also holds every real hole to a rail per rounded corner and
no curve within reach of a tee or a cup.

**Inside corners meet clean** (v1.127.0). `railFor` runs each straight rail a
thickness past both ends of its run, which is how an *outside* corner seals: the
two rails' ends fill the square between them. At an *inside* corner — a
five-wide tee box into an eight-wide green, a dogleg's elbow — the rail across
the corner already fills that square, so the overrun was a 0.3 stub of rail
standing on the next pad's floor, and the two stubs crossed in an X: the
owner's "X style corners sticking out", fifty-three stubs on thirteen fenced
holes. A run now overruns an end only where the floor does not carry on past it
(`floorPast`), so a collinear join and an outside corner overlap as before and
an inside corner is a plain L. One hole leaned on a stub without meaning to:
Two Ramps had two narrowing each ramp's mouth, and with them gone the putt at
the flag went up the steep ramp and dropped, so its pin is three tenths east
(0.122% of the coarse sweep is still an ace, off the mallet).

Two more things a curve can do, both for a hole that writes its own
`pad.round` (`roundCorners` never rounds near a gap): **a `gaps` rectangle
opens a curve** the way it opens a straight edge, leaving the kerb in pieces
with their open ends drawn round (`cap0`/`cap1` on the bend) — The Backboard's
lip; and **`arc(…, { drawn: kind })`** carries a bend of its own, so a curved
wall standing anywhere is drawn as the one smooth piece `addBend` draws a kerb
as, in that wall kind's material and finished round at both ends — its brick
door and stone board. The editor drops a drawn arc on import, as it drops
every chord; it is the price of curves the editor cannot draw. A contoured pad
may also name its terrain grid (`pad.res`) when the rule off its smallest hump
would draw a broad curve in facets.

### Relief on a drawn hole

**A drawn hole is flat unless it says `rolling: true`.** Every mini, crazy and
adventure lane used to get this pass, and what it bought was light and shade
across the grass at the price of a putt that wandered for no reason the hole
could give: a mini golf lane is a carpet, and the obstacles are the point. So
it is opt-in now, with the reason written beside the flag. No shipped hole
asks any more (Quarry Ridge's *The Drop* did until v1.281.0, when its green
was shaped by hand instead), and `tests.html` holds it both ways round: *a
drawn hole rolls only when it says rolling: true*, and *a hole that does say
it gets them* — asked of a hole the suite builds for the purpose. The long game is untouched by any of this; its country
comes from `shape`, `moor` and the hummocks. Everything below is how the pass
behaves on a hole that asks for it.

`dunes` shapes open country, where nothing has an edge that matters: the ground
runs to the fog in every direction and a hump may land wherever it likes. A
drawn hole is the opposite. Every edge on one *means* something — a rail is
generated from where the ground stops, a step is the difference between two
pads, a shoreline is a pad edge beside a water rectangle, a ramp meets the flat
at a seam the ball rolls over. Move any of those by a centimetre and the hole
stops being the hole that was tested.

So relief here obeys one rule that `dunes` does not need:

**A hump lives entirely inside one pad.**

The raised cosine is exactly zero at its own radius, so a hump whose disc fits
inside a pad's footprint cannot change the height of that pad's edge by
anything at all. Every rail, every step, every shoreline, every ramp junction
and every bridge comes out exactly as authored, and only the middle of the
ground rolls. That is what made it safe to switch on across thirty-six holes
that were drawn flat (it has since been switched back off on all but the ones
that ask — see above), and `tests.html` walks the boundary of every contoured
pad to prove it: *no contour reaches the edge of its own pad*, to within a
float.

Three more rules come from the tests rather than the geometry.

- **Nothing rolls under the tee or the cup.** A lie has to be readable from
  where you are standing, and a cup has to sit on ground that will hold a ball
  beside it. `CUP_FLAT` is also a promise to the renderer — see below.
- **The gradient stays inside the surface's own angle of repose.** 0.075 is a
  little over four degrees against `CONFIG.HOLD.green` of 0.22, so the steepest
  ground a putt ever crosses is comfortably inside what a green will hold a
  stopped ball on. What it changes is less where the ball ends up than how the
  hole *reads*: light and shade across a surface that used to be one flat tone.
- **Ground you have to land on stays flat.** A pad under `MIN_ROLL_AREA` or
  narrower than `MIN_ROLL_SIDE` keeps the shape it was drawn with. Tidewater's
  middle stepping stone is 3.4 units across, and a hollow spanning most of one
  is not undulation — it is a funnel pointing at the water. The bot stopped
  being able to finish that hole the moment it got one, which is exactly the
  job the bot is there to do.

Ramps, banks and inlays are skipped outright: those are shapes somebody drew on
purpose, and this is for the ground that was left flat.

The spot is picked first and the size second, and that is the whole reason it
fills a mini golf lane at all. Drawing a radius and then hunting for somewhere
to put it throws away nineteen spots in twenty on ground six units wide with a
tee at one end — and it throws away the *interesting* ones, the corners and the
edges, because those are exactly where a large hump does not fit. Asking a spot
how much room it has and sizing the hump to the answer keeps them, and the
humps shrink towards the edges of a pad on their own, which is what ground does.

### Landforms

Relief is undulation: humps small enough to live inside one pad, gentle enough
that what they change is how the ground *reads*. That is right for a mini golf
lane and much too polite for a full-size hole, where the shape of the country
is supposed to be the hole. Dunmore Heath is built the other way round, out of
landforms bigger than any one pad — and that is exactly the problem `contour`
was written to dodge. A hump crossing from the fairway to the rough leaves the
two at different heights along their shared edge, and `enclose` reads that as a
place where the ground stops: a fence, down the middle of a hole nobody fenced.

`shape` is the way out, and it is the trick `moor` already plays on the links.
Give **every pad on the hole the same field** and the height of the ground
becomes a function of where you are standing rather than of which strip you
happen to be standing on. The seams stop existing — for the solver, for
`enclose` and for the eye — and a crest can run clean across a hole. A hole
that has been given a field says `shaped: true`, which keeps it out of the
`contour` pass even if it also said `rolling`; two authors shaping the same
ground is the one thing that would undo all of this.

| Helper | What it makes |
| --- | --- |
| `hill(cx, cz, r, a)` | One raised cosine. Negative `a` is a hollow, and hollows do most of the work. |
| `ridge(x0, z0, x1, z1, r, a, n)` | Overlapping humps along a line: one long crest with a flat top, rather than a row of molehills. |
| `ring(cx, cz, radius, r, a, n)` | A rim standing round a point — a punchbowl, or with `a` negative a dell. |
| `whorl(cx, cz, r0, r1, r, a, n, turns)` | Humps and hollows walked out along a spiral, alternating sign. From the tee it reads as one slope and is four; a putt across it breaks twice in opposite directions. Alternating the sign is also what keeps it playable, since neighbours cancel across their skirts rather than adding. |
| `massif(cx, cz, r, a, n)` | A mountain: a broad base carrying the height, with a ring of shoulders at a little under half its radius to give it a skyline. One raised cosine cannot be both — its steepest flank is `a·π/2r`, so a peak tall enough to read is a cone nothing stays on and one wide enough to be safe is a pudding. `a` is what the *base* is worth; the summit comes out higher and the gradient is the sum, both measured by `tests.html` rather than trusted from the call. |
| `ravine(x, z, w, d, depth, opts)` | A strip of ground far below what is either side of it, with both long seams left bare so it plays as a drop and not as a walled trench. `opts.along` turns it a quarter turn, so the same helper writes a carry across the hole or a gulley down the side of one. `opts.bank` is the width its walls take out of `d` — a number, or `[near, far]`, and past about a unit of depth it is not optional. See [The gorge](#the-gorge). |

And two that are not fields at all — they change where the ground *is* rather
than adding humps to it, and they are what gave both parkland courses their
height:

| Helper | What it makes |
| --- | --- |
| `[{ d, y, sz }, …cells]` | A `bands` row written as an options object instead of a bare depth. `sz` tilts the row along the line of play and the level carries over into the next row on its own; `y` sets it outright. A cell's third number stays what it always was — an offset from whatever the row is standing at — so `DIP` is still `DIP` on a fairway a metre above the tee. |
| `tilt(pads, sx, sz, ox, oz)` | A cross-fall laid over a whole hole at once: every pad lifted by the plane's own height at its corner, so the surfaces meet exactly where they used to and the hole is now on the side of a hill. Bunkers are dished before it runs (`scoop` skips a pad that is already tilted) and landforms are added after, so the gradient the tests measure is the sum — a cross-fall spends part of the surface's angle of repose and the field lives inside the rest. Which is exactly the trade a sidehill lie is. |

Dunmore was rebuilt to the same line as Ashdown (PLAN.md §0, held by
`tests.html`'s `REBUILT` list): par 4s of fifty to fifty-seven units, a par 5 of
eighty-seven, and the trouble where a drive off that tee comes down. Its card
climbs like every other one here:

| # | Hole | Par | What it asks |
| --- | --- | --- | --- |
| 1 | Bell Heather | 4 | Over a crest to the bells — two pot bunkers seven deep where a full drive runs out, with a neck of fairway under two units wide between them. Thread it, go round, or stop short; then a climb to a green on a shelf with a hollow off its right. Since v1.591.0 the drive goes under a railway viaduct. |
| 2 | Gorse Corner | 4 | A real dogleg right off a knoll. Round the corner (three quarters of a drive — a full one runs into the bunker at the top) and an approach down the length of a wide, shallow green; or a full drive over the burn and the gorse on to the strip of fairway inside the corner, which only a full one carries, and an approach across the green's shallow side. The hillside falls away to the left. |
| 3 | The Beacon | 4 | Four units of climb, a pot bunker on the face of it where the drive stops, and over the top a green on the summit, banked towards the tarn beside it. A three-shotter for anybody: a driver off a slope of a fifth barely leaves the ground. |
| 4 | The Loch | 3 | Until v1.614.0 it was The Waste, a nine iron on to a mound. Now a wood over a loch to the same soft two-tier knoll (radius 3.6 green, a low knob behind and one short of the pin), a bunker in front on each side. A monster lies across the water; the dry way is the fairway on the left. |
| 5 | Long Ling | 5 | Down off a bank into a valley with a stone giant in it. Roll the drive to his feet on the right and he hits it on over the burn; past him, lay up short of the burn or carry it yourself. Then a long way to a turtleback green over a swale, with a pond beside it. |
| 6 | The Ravine | 4 | Off a bluff five units up, down on a gorge with a sheer far side and a burn in it. Since v1.625.0 a castle ruin stands on both sides of it, and a drive into the yard on the right is hurled over by its trebuchet, on to the fairway a pitch from the pin. Down the left stays on the near side and leaves a full second over the gorge. |

**The windmill** (The Long Strip, Lyngvik 5, v1.601.0). `courses.gristmill` stands a
whitewashed mill twenty-six units off the tee, where a full drive passes at the
height of the hub, its sails turning over the line to the flag. The sails are
solid in the air (`physics.airSail`, any of the four along its length; `millSail`
is the mini golf mill, where only the foot of one is): a ball that hits one loses
most of its pace and is carried a little the way the sail goes. Over a turn of
the sails, a dead straight full drive at the flag is stopped about one time in
three. One aimed four to six units left of it clears the sails and finishes in the
burn, and pines between the fifth and sixth narrow the way round beyond
that. Every hole on the property draws the mill, but only the fifth has the
sails in its physics (`turning`), so the others are not holes of moving parts.
The bot: 4.47, 4.20 before; no ball of 8,400 stops on it.

**The glacier** (Two Fords, Alpenglow 3, v1.598.0). `courses.glacier` stands a
glacier's snout on the left of the second leg, its face turned to the tee, with
three towers of ice in play. The landmark that changes the shot: the inlay of `ice`
at its foot lies where a full drive comes down, and on a slope of 0.065 a ball on
it slides on. The ice must start past z 37, where the slope does (it floats
half a unit off the ground before that), and has to be under x 12 at z 41 or a dead straight
drive stops short of it. The ball meets twenty boxes stepped up the icefall
(kind `serac`) and one a tower; `render-glacier.js` draws the fall, its sides
and face in one mesh, and the towers in a second, one-sided, so a camera close
behind a ball at a tower's foot sees through it. `DW.onGlacier` keeps the woods
off it. The ice itself is painted in the fragment (`iceAt`, v1.615.0): the rock
picture breaks the big planes, clear blue shows in the splits, bands lie across
and snow on what faces up, and the corners' normals are part rounded (`soften`).
The theme's `ice` tints the sheet, which gets snow drifts and cracks with it. The slide made the hole half a stroke
easier, so the green went twenty-two units on: 4.47 by the bot, 4.54 before.

**The wreck** (The Atoll, Coral Keys 3, v1.594.0). `courses.wreck` puts an old
sailing ship aground twenty-seven units off the tee, broken in two, the flag
framed in the break. Both halves come off the lines in `WRECK` (deck and beam along
the half): the ball meets five boxes a hull and three a mast,
and `render-wreck.js` lays strakes, ribs, decks, rigging and torn sails round the
same lines in one mesh. 6,800 balls fired at it: none stops on it. The key went six
units further out, so the hole is a par 3 of a full drive (a par 4 whose drive
reached the pin before); the pin is in front of the hump, well short of where a dead straight
full one runs to, since the first two placings were holed by it.

**The viaduct** (Bell Heather, v1.591.0; the owner: "Shoot for for sky!").
`courses.viaduct` stands thirty units off the tee, its arches 5.2 wide on the
line to the flag, and runs out of the property into the fells both ways; a
steam train crosses it about once a minute. To the ball it is piers and strips cut to
the arch (kind `viaduct`), only as far as a ball can go; the first of them
carries the whole length for `render-bells.addViaduct`. The train is two draws
and its smoke one (`R.steam`, stepped with the chairlift). `addWoods` plants
nothing under it. The crown is set by the camera, not the ball: the follow
camera came through at 4.4 to 6.6 up, so an arch lower than about 6.8 puts the
eye in the stone. Three to five per cent more draws, and the bridge alone
left the bot's score where it was (3.27 → 3.23). The tee went eleven units back
with it, so the whole bridge is in the picture before the swing; that made it
3.63. A landmark needs about three times its own height in front of it on a
phone, or the tee view cuts its top off.

**After the owner's scores (v1.537.0).** Gorse Corner's and The Beacon's greens
are about twice the area, with a pond along the back of the first; Bell Heather
and The Ravine have more trees near the green, and The Ravine a third bunker.

**Sculpted greens (v1.508.0, PLAN.md §0).** Bell Heather is two tiers on the slant, Gorse Corner a kidney round a pot bunker, The Beacon an amphitheatre bank shedding to the tarn, The Waste (now The Loch) the knoll it had since v1.377.1, Long Ling a turtleback and The Ravine a ridge up the middle. The human bot went from 18.7 to 20.0 against par 24.

Bell Heather's crest and every bunker and green on the course sit inside one
flat row, so a landform's skirt is not spending a gradient the fairway has
already spent and no inlay crosses a seam. The Ravine is last because it is the
only one where laying up is a whole stroke and taking it on is a whole hole.

### The gorge

The Ravine was a ditch a unit deep and is now a gorge over two, and the
difference is not the number — it is that past about a unit, a ravine with
vertical sides stops being a hazard and becomes a hole in the rules.

The bot is what proved it, and it is the clearest thing the simulator has ever
said. Handed a two-unit trench with cliffs either side, it drove into the
bottom of it, rolled to the far wall, came to rest hard against it, and then
played eight strokes from the same square foot of gravel. Nothing in the bag
gets out of that lie: a wedge leaves the ground at fifty-eight degrees and
needs a unit and a half of run before it is two units up, and there is nothing
in front of the ball but wall. A shallower ditch hides this completely, because
a wedge clears half a unit from a standing start.

So `ravine` grew walls, and they are not the same wall on both sides:

- **The far side is a bank** — a strip of ground tilted at `depth/bank`, which
  the ball rolls down and can be pitched, or driven, back up. Nothing holds a
  stopped ball on a slope that steep, so what a gorge costs is still the whole
  hole; what it no longer costs is the round.
- **The near side is a lip.** The first version banked both sides equally and
  the hazard quietly stopped being one: a drive pitching on to a fifty-degree
  ramp reflects forward and up, sails the whole gorge and lands beside the
  flag, and the bot holed the par four in two. A near wall wide enough to play
  out of is also wide enough to bounce a drive clean across. Which is the way
  round a real barranca is cut anyway, since the near side is the one the water
  was undercutting.

One thing in the renderer had to change with it, and it is the first time the
camera has ever gone *below* the lip of anything. A pad's skirt — the wall of
cut earth under it — is wound so its outside faces out, which is the only side
there was ever anything to see from: every pad on the first eleven courses
stands above the surround, so you are always outside the wall looking in. From
inside a gorge you are looking at the country's own skirts from behind, and a
single-sided wall seen from behind is not a wall, it is a hole with the
surround showing through it. Two units of ravine came out as a mauve gash
round the rim. `R.surf.side` is double-sided now, which costs nothing anywhere
else: the back of a skirt is only ever visible from inside a hole in the world.

**A canyon that bends** (`gully`, v1.83.0) cannot be built this way, because a
sheer wall is the straight edge of a pad. So it is carved into the ground
instead: four chains of hollows down a bent line, each further across, wider
and shallower than the last — the first is the near wall (a gradient of about
2.2) and the rest ramp the floor up into the bank (never steeper than 0.85
over forty seeds; the cut gorge's was 0.73). Two chains were tried first and
left a V in the bottom, because a narrow hollow is as steep on its far side as
its near one: on Long Way Round the climb out was 1.4 and the bot rolled back
into it off every club, eight strokes running. The asymmetry survives — the
bot plays every carved hole off the tee exactly as it did the cut version,
and from the floor it gets out and is a shot or two down — and `carve(…, { rock: true })` has the renderer draw any face
steeper than about 44° as bare rock in the skirt colour, with no grass on it,
which is what makes a dip in the scrub read as a canyon. A carved canyon runs
off both edges of the ground, so unlike a cut one it has no way round it and
the stakes can stand back. Dunmore's The Ravine went the same way (v1.91.0),
which leaves `ravine` with no hole using it; it stays in the vocabulary for a
gorge that wants a dead straight wall. Its floor is about 2.8 down at the
deepest, inside Dunmore's `surroundY` of −3.2 — carve deeper there and the
surround is drawn across the bottom of it.

Redstone's mesa went the same way: a bands cell lifted MESA up is a box, so
it is an oval disc of scrub now, marked `stands` — ground of its own with
walls rather than a disc laid into something. That flag matters twice:
render.js draws an ordinary disc three tenths thick (it is a green, flush
with what it is laid into), which made the mesa a plate floating three units
over the fairway, and `hummocks` would otherwise roll its top, which sends a
disc down the terrain path — drawn for ground you look *across*, so from
above the top was simply missing. The Ait's island stands the same way.
And then the whole of Redstone went that way (v1.130.0): none of its canyons
is carved any more, every piece of it is a standing disc over an
out-of-play floor — see [Redstone Canyon](#redstone-canyon).

**What the suite grew when the ground did.** Four assertions arrived with the
height, and three of the four caught something the same afternoon they were
written — which is the only reason to trust the fourth.

- **A green holds a ball everywhere on it, and so does a written fairway.**
  The contour-steepness walk skips `open` holes outright, with a comment saying
  Whinstone's ground is its own thing. That was true when Whinstone was the
  only open hole on the card; it is now eighteen of them, and "the long game is
  exempt" had quietly become "the courses with the most terrain on them are the
  ones nothing measures". The replacement is narrower and says what it means: a
  links fairway is a scattered dune field and is *supposed* to be wild, but no
  green anywhere may shed a ball, and a hole written in rows has no excuse for a
  fairway you cannot stop on. Every one of the twelve parkland and heath holes
  was over that line at some point while the climbs were being written, because
  a row's tilt and the landform on top of it add and the sum is nobody's number
  until it is measured.
- **Every long-game hole has real height in it.** The one statement about these
  courses that nothing else makes, and the one that would go quietly if a hole
  were flattened to fix something else. Two and a half units inside the
  boundary is not a demanding line — it is where relief stops being visible
  from the tee — and the whole of Ashdown Park sat under it before the climbs
  were written.
- **Every tree and rock stands on the ground under it.** A trunk is placed off
  its own base rather than off the ground, so the height in the hole and the
  height in the field are two copies of one fact; the copies had drifted, and
  trunks were standing two units in the air. `build` seats them off the field
  now, and this is what says so.
- **A bunker's sink is measured at its rim, not against sea level.** It used to
  be read straight off the pad's own `y`, which on a flat hole is the same
  number and on a fairway falling a metre and a half into a hollow is not: a
  bunker lying `DIP` below the grass beside it read as sunk a third of a unit
  and failed an assertion about a hole built exactly right.

And one thing in the camera. The seat behind the ball looks a little over it,
which is right on flat ground and wrong on a hole climbing four units in
twenty-six: from the tee of The Beacon the hillside filled the frame, and the
player was aiming at a wall of grass. The target now lifts by however much the
ground has risen `CONFIG.AIM_LOOK` down the aim — measured, so it is free on
every flat hole in the file — and ground that *falls* away is left alone,
because an aim looking into a valley is the shot.

Two rules survive from `relief`, and `tests.html` enforces both rather than
trusting anyone to remember them. A landform's disc has to lie wholly inside
the property — now a good deal larger than the property line, since `commons`
put a dozen units of country round it — so the outer edge of the ground comes
out exactly as drawn; on a shaped hole the per-pad version of that check
is relaxed to the outer edge only, because crossing a seam is the whole point.
And no ground may be steeper than the surface it is cut into will hold a ball
on, which is what decides the shape of the punchbowl: a rim steep enough to
feed a ball back to the pin is far steeper than a green holds, so the rim
stands out in the heather and the green is the small flat disc in the middle
that every hump stops short of. Which is what a punchbowl is.

The last thing a landform course needs is not geometry at all. Dunmore's sun is
low, for the same reason Whinstone's is: a sun overhead lights a crest and a
lawn exactly alike, and under a raking light a hump has a lit side and a shaded
one and can be read from the tee.

### Bunkers

`scoop` is the same machinery with a depth instead of a gradient. A bunker used
to be a beige rectangle a hand's breadth below the grass, which is a step you
can see and a shape you cannot: from the tee it read as a patch of the wrong
colour rather than as a hole in the ground.

Every bunker now gets one hollow at its own middle, at full depth and as wide as
the sand is — not scattered, because a bunker whose floor came out of a dice
roll is sometimes a saucer and sometimes nothing at all. The first pass shipped
one at seven centimetres and it read as flat from four metres away. The scatter
is what happens *around* it: a couple more hollows and the low shoulders
between them, kept out of the middle so they break up the rim rather than
deepening the bowl.

Depth is bounded and `tests.html` measures it on the finished height field
rather than trusting the number that was asked for — the floor may fall away
smoothly, but never further than `SCOOP` below its own rim and never at a
gradient sand would not hold a ball on. The **step** at the edge is checked
separately and still against `STEP_UP`, because that is what a ball actually
has to climb to leave. A dish is not a step and is not climbed in one go.

**An inlaid bunker keeps its flat floor**, and it is the one place in
`courses.js` where the renderer gets a vote. A bunker cut out of `bands` is a
real gap in the ground: the fairway beside it stops at its edge and there is
nothing under the sand to see. An inlay is not — it is laid into a pad that
carries straight on underneath it, and that pad is drawn as well. Sink the sand
and what appears in the hollow is the grass that was always there, so a dished
inlay comes out as a ring of sand round a disc of fairway. `render.cutUnder`
takes the *ground* away under an inlay a triangle at a time and only where one
lies wholly inside — it must not leave a gap — so a grid cell of fairway
survives right round the rim, which is where a dish is shallowest and would
show it. The grass over it is conformed to the outline and has no such rim, but
the ground under the sand still does: until the terrain mesh itself can be
punched to the curve, an inlay is flush or it is wrong. Whinstone's bunkers
get the rest of the pass instead — the raked sheet and the height field under
it — which is most of what was missing from them anyway.

#### Round greens and oval bunkers

The long game used to cut its greens and bunkers out of `bands` rows, which
made every one of them a rectangle: a beige slab with four right-angled
corners pasted on a hillside, and a green that was a mown square. From the tee
they were the first thing the eye found, and they were the reason the long
courses read as tiled rather than grown.

They are all inlays now — `inlay(pads, cx, cz, r, kind, rz)` — and the row cell
they used to occupy is fairway or rough. Three things make that work:

- **An oval is a disc with two radii.** `physics.padRadius` is still the one
  function that answers where a round pad's edge is; it now answers for an
  ellipse with the wave on top. `pad.r` is the longer semi-axis and `rIn` the
  shorter one shrunk by the wave, so every fast path that bounds a disc from
  outside or inside keeps working unchanged. Hell's Half Acre on Long Meadow is
  one oval eighteen units across, deliberately wider than the fairway: an
  ellipse gives back its ends, and a belt that only just spanned the mown grass
  would leave a way round it at each edge.
- **An inlay reads the ground rather than being told a height.** A level disc
  on a row that falls at a fifth is a table with daylight under one edge. So
  `inlay` takes the cross-fall of the pad under its middle and sets its own
  level from it, and a bunker takes the ground's humps too. Whinstone's moor
  bunkers follow the same rule.
- **`tests.html` measures it.** *Every inlay lies flush with the ground it is
  laid into* walks the inside of every inlay on every hole against the highest
  ground under it, to two millimetres. Standing proud is a lip and a gap under
  the rim; sitting low is worse, because an inlay only wins a *tie* in
  `surfaceUnder` — the ball would be on fairway in the middle of a bunker.

What this cost was the long game's bunker *dish*: an inlay is never scooped,
for the reason in the paragraph above. **Since v1.394.0 they are dug instead**
(`courses.pits`, the owner: "Could be cool if bunkers were deep as well not
only a texture on the ground"): the same hollow goes into every ground pad
*and* the bunker, so the fairway under the sand sinks with it and the inlay
stays flush to the float. The hollow sits towards the back, away from the tee
it is played from — a shallow run in, the floor, a short steep face at the
back, which is the face you see from the fairway — up to `PIT.depth` (about
four metres on the biggest), and is made shallower until the turf round it
holds a ball and the sand face is no steeper than `PIT.face` (steeper than
sand holds, on purpose: a ball on the face runs down to the floor). Its disc
keeps off greens, tees, cups and water; a bunker squeezed too tight stays
flush. The lips are laid after, on the pit's rim. `tests.html` holds the
count, that every floor is sand that holds, and that every pit is dug.

**Rails are generated, not authored.** `enclose()` walks the boundary of the pad
union and puts a rail on every edge that has no neighbouring pad at roughly the
same height, so a hole is drawn by listing its floor and the fences follow.
Where a hole wants an open edge — a shoreline, a ledge, a drop — it lists a
`gaps` rectangle and no rail is built inside it. `shore()` grows a water
rectangle into one of those; `brink()` does the same for a step you are meant to
be able to fall off, which is the difference between "land it on the table" and
"bounce it off the kerb and hope". Getting this wrong is the most
likely way to break a new hole, which is why the tests check that the tee and
the cup are clear of walls and that the bot can still finish.

**Three rules a new hole has to respect**, all asserted in `tests.html` rather
than left to memory:

- **Something has to be on the line between the tee and the cup.** A wall, a
  hazard, a change of surface, a slope, a step, or ground narrow enough that
  missing costs you the ball. A hole you can finish by aiming at the flag and
  letting go is a corridor, not a hole. The test walks that line and says which
  of those it found, so a failure names the dud.

- **No wall thinner than 0.24 units.** Substepping caps ball travel at half a
  radius (0.08) per step, which is what stops the ball tunnelling through a
  wall. A thinner wall is outside that guarantee.
- **A moving gate or blade must let the ball past.** Not at every phase — a
  sweeper's whole job is to block the line and then move off it — but the tests
  walk the line each obstacle sits on at 24 phases of its cycle and require the
  way through to be open for at least a third of them, with a window wide
  enough to aim at.

One more, learned the hard way: an uphill ramp costs far more speed than it
looks. Rolling drag takes `-ln(k)` off the ball's speed per unit travelled
(about 1.2/unit on grass) and the climb takes `√(2gh)` on top, so a ramp at the
far end of a long run-up can be unreachable at full power. Put ramps near the
tee, or expect the hole to take two shots.

### The inspector

`?debug=1`, or <kbd>G</kbd> at any time. This is the tool for doing the above.

For a long while building a hole meant writing coordinates, loading the page
and squinting at a green field. There was no way to tell a pad's edge from a
rail's, no way to see which rails `enclose()` had decided to build for you, and
no way at all to answer the question you actually have while authoring, which
is *what are the coordinates of that corner*. `tests.html` can say a hole is
broken. It cannot say where anything is.

So `debug.js` draws the hole out of the same data the solver reads:

- **pads**, washed in alternating colours and outlined on their own surface,
  tilt and all. The wash alternates **by index rather than by kind**, which
  looks like the wrong choice and is not: what a pad is made of is already on
  the screen — grass is green, sand is sand — and what is not on the screen is
  where one pad ends and the next begins. Two greens meeting are invisible
  until they are tinted differently, and that seam is the thing worth looking
  at, because it is where a hole either tiles cleanly or trips the ball.
- **walls**, as the boxes the solver collides with, placed from
  `physics.wallBox()` at the current clock — so a gate's outline slides with
  the gate and a blade's turns with the blade. A mesh that had drifted from its
  box would show up here as two rectangles instead of one.
- **generated rails in blue and authored `extra` walls in pink**, which is the
  quickest way to see that `enclose()` has fenced off an edge you meant to
  leave open, or left one open you meant to fence.
- **water, gaps, the tee, and the cup with the clearance the tests want round
  it**, plus a **metre grid through the origin**, because every number in
  `courses.js` is a measurement from there.

And then the part that does the real work: **the pointer reads out where it is
on the course**, against the pads themselves rather than a flat plane, so the
number is right on a ramp too. Point at a corner and you have the `x` and `z`
to type. That is the whole authoring loop — look at the hole, point at where
the thing should go, read the numbers, write them down — and it is the
difference between building a hole and guessing at one.

`G3.debug.dump()` prints the current hole back out in the form `courses.js`
writes one in — the pads, the water, the gaps, the `extra` walls, the tee and
the cup, and not the rails, since those are generated and printing them would
turn a hole that follows its own floor into a hole with forty boxes nailed to
it. It prints primitives rather than sugar: a `beam()` comes back out as the
three walls it is.

The panel also **lints the hole** against the rules above that can be checked
without playing it: a wall thinner than 0.24, a cup too close to its pad edge,
a tee or a cup buried in a wall, and two pads fighting for the same ground. Those same rules are asserted
in `tests.html` and **`tests.html` is still the authority** — it also *plays*
the hole, which is the only check that really matters and the only one that
cannot be done in a panel. What is here is the subset that can answer back in
the same second you make the mistake.

None of it costs a normal frame anything: the overlay does not exist until the
inspector is switched on.

## The physics, and the things worth protecting

`advance(world, dt)` is the only integrator. The game loop calls it once per
frame with a real frame time; the tests call it at a fixed 1/120. It subdivides
whatever `dt` it is handed into steps small enough that the ball cannot cross a
wall between samples.

Nothing else may integrate. If the render layer or the game loop grew its own
copy, a dropped frame could change a score.

Details that are easy to get wrong and are pinned by tests:

- **Rolling costs `-ln(k)` of speed per unit travelled** — about 1.2/unit on
  grass. That is the number behind every distance in this game: a full driver
  at 17 runs out after some fourteen units, and a ramp at the far end of a long
  run-up may be unclimbable however hard you hit it.
- **Rolling uses the closed form of exponential drag**, not "decay the velocity,
  then move at the new velocity". The shortcut carries an O(dt) bias which the
  substep cap hides at speed and stops hiding below walking pace. With the
  integral, the same shot lands within 0.02 units at 30Hz or 120Hz.
- **A pad is a surface, not a solid — except from the side.** The ground is a
  set of quads with nothing underneath them, which is exactly what makes
  bridges work and exactly what lets a ball fly *into* the side of a step and
  sail on through the hillside, out of the world beneath it. So the airborne
  step has one extra test: if there is nothing to stand on at the ball's own
  height and yet there is ground at the point, the ball's centre is inside
  something, and the height it started the step at says which way it got in. A
  centre that was above that ground came down onto the top of it and lands; a
  centre that was below it flew into the face, and bounces off one axis at a
  time like the kerb backstop on the ground. That same condition tells a cliff
  from a bridge — under a bridge there is a pad *below* the ball, and it never
  fires. Without it a terrace swallows balls and a raised green can be holed
  from underneath.

  **A pad that `stands` is not a bridge** (v1.126.0). Redstone's mesa, The
  Ait's island and every Coral Keys cliff are laid *over* ground that runs on
  beneath them, and to the rule above that is a deck with a pad under it: a
  putt at the face of The Shelf rolled a unit into the rock and stopped there,
  on beach nobody could see. So `surfaceUnder` hands back nothing at all where
  a standing pad is over the ceiling — inside the rock, not under a deck — and
  the backstop and the face test treat it as they treat a cliff over nothing.
  Both also take the **corner** now: across a curved face a step can be in the
  rock when neither of its halves is, and then both axes bounce. Let through,
  the ball fell inside the cliff and the last-resort shove put it out through
  the side of the cliff's bounding box, which on a headland is the sea.

  **The centre, not the crown.** Reading "inside a face" off the top of the
  ball leaves a radius-deep band around every riser in which the centre is
  already under the surface and nothing has fired — so a shot that grazes the
  lip of a step slips in through the last few centimetres, and from in there
  undoing the step is no help, because the step before was inside too. It sinks
  until it is out of the world. A ball that is inside a face and cannot be
  backed out of it is therefore shoved through the nearest edge of the pad it
  is under, which is the one thing that guarantees the hillside always has an
  outside.
- **A ball at rest on a slope is not at rest** — but a ball that has been slow
  for a while on one has found something to lean on, and is allowed to stop.
  Without the first half the ball hangs on a hillside; without the second, a
  shot on a tilted green never ends.
- **A moving wall's mesh comes from `physics.wallBox()`**, the same function the
  collision solver calls. The blade you see and the blade you hit cannot drift
  apart, however the movement is later retuned.
- **The clock runs while you aim.** Gates slide and blades turn whether or not
  the ball is moving, so the predicted path is drawn from the clock the shot
  will actually be played on.
- **The wall loop rejects before it transforms, and does its own arithmetic to
  do it.** Every wall on the hole is asked about on every substep, so the order
  of the two tests in `collideWalls` is the difference between a preview path
  that costs a frame on a phone and one that costs half of it. The reject used
  to be measured off the box `wallBox` had already built, which meant paying
  the whole transform to be told the ball was nowhere near; it now comes off
  the wall's own numbers, as the half-perimeter (never smaller than the
  half-diagonal, and no square root) plus a slider's whole travel.
- **`Math.hypot` is not in here, on purpose.** It rescales its arguments so
  that a vector which would square to infinity still comes back right, and it
  costs some fifteen times the plain `sqrt` for the guard. Nothing the solver
  holds is near those magnitudes — a ball's speed is single digits, a hole is
  under a hundred units across — so the guard buys accuracy that is already
  there. Together with the reject above, this took the predicted path on the
  heaviest hole from 1.6ms to 0.9ms, and a played shot from 7.0ms to 4.9ms.

## The cup

The cup is a hole, not a rule. There is no capture test, no radius that counts
as holed and no pull toward the middle. Within reach of it the ball is a rigid
sphere with a spin of its own (`world.whirl`), and `physics.js → cupContact`
and `pinContact` let four solid things touch it, all through one sum (`touch`:
bounce along the normal, friction across it, which trades pace for spin):

- **The ground is missing.** `surfaceUnder()` hands back the floor of the cup
  for any point inside the rim, so a ball whose centre crosses it runs out of
  support and falls, at gravity's own rate on every kind of course.
- **The rim is an edge**, and it leans with the green (`lipY`). A level rim on
  a slope stood proud of the grass on the low side, and a ball stubbed on it.
- **The liner is a cylinder**, open from above and nowhere else: only a ball
  that has been over it with its centre at or above the rim is let in
  (`overCup`). Without that, a ball flying *under* a raised green is holed
  from below. The permission clears once the ball is out of reach, so a
  lip-out cannot bank it.
- **The floor** gives a little back (`CUP_FLOOR`) and drags (`CUP_DRAG`).
- **The flagstick** is solid on a long hole from the floor of the cup to its
  top. On Home Turf a putt slides it up over the last 2.4 m, or less on
  a tap-in. The highest lift holds through a lip-out, and replay follows
  the recorded lift. A chip or pitch can still strike the half-inch shaft
  or glance off the wider ferrule seated on the cup floor. For the slim
  profile at turf level see this [course photo](https://github.com/Tony8egan/RulesOfGolf/blob/master/images/Flag.jpg).
  On a mini hole the pin is
  solid only below the rim: those holes are built on a full putt at the flag
  crossing the cup, and a pole in the way would stop it dead.

So a slow ball tips over the edge, falls against the far wall, rattles and
lies still. One that catches the side is carried round the rim, and drops or is
let go on a new line. A fast one has hardly fallen by the far edge, and hops it.
The ball is `holed` when it knocks on the floor and cannot climb out (the
sound and the celebration go off there) and `sunk` when it has come to rest.
Before v1.435 it was frozen on the floor the moment it was under the rim.

The one softened number is `LIP_GIVE`: a rigid edge throws a ball hit through
the hole a unit and a half into the air, so a *hard* knock on the lip keeps
0.3 of its upward kick. A gentle one keeps all of it, or a ball riding round
the rim would be robbed of the pace that carries it.

The pace the hole accepts is a *measurement*, not a setting. In units of
√(g·cup radius), which makes it one number at every size, a real cup takes about
2.2 over the middle (1.6 m/s); ours take 2.4 to 2.6, on slightly wide cups, and
less toward the edge. Do not speed up the fall to make putting easier: Home Turf
had that (`REAL_PUTT.DROP`), and it swallowed putts going seven metres past.
Widen the cup instead.

A tick is a long time at a cup, so `advance` cuts it by the time the ball takes
to fall its own radius, and leaves the way it went in `events.path` for the
picture (`replay.along`) and the replay tape.

Worth knowing:

- **The cup must sit clear of the edge of its pad** — the rim is a full circle
  in the physics and a hole punched out of one slab in the renderer, and a cup
  overhanging the edge of its pad would be neither. Asserted per hole.
- **The pin stands upright in the middle of the cup**, and rattles when the
  ball drops or strikes it.
- **On a tilted green the liner is sunk vertically** and drawn with a level
  top, while the physics' lip follows the grass.

**The picture keeps the hole open, whatever the geometry did.** Most pads have
the cup cut into them, but not every way a cup is laid: a cup in a dish whose
level part is narrower than the patch (`addTerrain` drops the patch), a cup on
a disc of ground with humps in it (`discTerrainGeometry` has no cut), a cup on a
tour island cut deeper than the deck is thick, over its world's plain or sea.
Each drew unbroken turf where the hole should be (v1.271.1). So one uniform,
`R.cupHole` (set by `openCup` in `buildHole`), is read by the turf shells, every
top, the cut earth, the country and the water, and each throws away whatever
lands in the shaft: inside the radius (a hair wider for the grass, as
`shellShape` cuts it), from the floor of the cup to a little over the tallest
grass. A new ground material has to read it too. `shader-tests.html` → "THE
CUP SHOWS" looks straight down every drawn hole's and tour hole's cup with the
liner and floor painted magenta, and fails on the hole whose cup is covered.

## The strike

Three separate things, in the order you do them: **aim, load, swing.**

**Dragging the course only moves the view.** Sideways turns the aim, and the
camera with it; up and down tilts the camera between looking along the shot and
looking down onto it. No gesture out on the glass can cost a stroke, which is
what lets you drag as much as you like while you read the hole — and it is the
answer to the camera angle you could not change before.

**Power is loaded on the meter**, which is a real slider: press anywhere along
it, drag to trim, tab to it and use the arrows, `Home` and `End`. It is exact,
repeatable, and independent of the aim, so correcting one never disturbs the
other. It also runs **past** a full swing — see [the overdraw](#the-overdraw).

**Swing plays the shot**, and nothing else does — the button, or `space`. Past
a full swing it opens [the swing gate](#the-swing-gate) instead, and the second
press is the one that plays it. It is
disabled while there is nothing loaded and while the ball is still rolling, so
it says what the game will accept rather than swallowing the press. The `‹` and
`›` buttons beside it nudge the aim by a hair, which is the part a drag is too
coarse for on a short putt. Under the touch swing — which is to say, in the game
as it ships — the meter, its distance line and both nudges are hidden (v1.180.0):
the lane is the meter, and ← → still nudge from a keyboard.

This replaced a slingshot — press, pull away, let go. It read well with a mouse,
but it fused aim and power into one throw you could not correct: every
adjustment to one was an adjustment to both, and a finger leaving the glass a
pixel early was a played stroke. Two fingers still mean pinch-to-zoom, and a
pinch now interrupts a look drag rather than throwing away a loaded shot; the
pinch holds the input until every finger is off the glass, so a leftover thumb
cannot start turning the camera on its own.

**The aim line rides through one wall.** `previewPath` normally stops where the
shot stops being a shot — a landing, the water, the cup — because drawing the
whole roll would turn the game into a calculator. A rail is the exception: if
you are lined up against one then the rail *is* the shot, so the path carries on
through the first ricochet, the window opens 60% further to give the way out
room to be read, and the point where it turns is tagged. The renderer draws that
tag as a fat dot in the power colour and dims everything after it, so a bank
shot reads as two legs rather than one odd curve. A second wall inside the same
window is where honest prediction ends, and that is where it stops.

**And it is a cone, not a line.** What is drawn in front of the ball is one
simulated flight with a cone opened around it, and the width of that cone is
exactly how little the game is promising: `physics.spray()` says how far off
line and off weight this particular swing can come out, the renderer opens the
cone by that much, and inside a full swing — where the spray is nil — it is a
narrow wedge that means *exactly here*. Past a full swing it flares, and the
mouth of it is the miss you are risking.

It also **stops**. The path is walked in ground distance rather than in
simulation time, cut at `CONE_RANGE` units in front of the ball, and faded out
over the last stretch of whatever it drew, so it ends by going quiet rather than
by being chopped off. A driver's roll is longer than that cutoff on purpose: a
preview that ran the length of the hole was a promise about where the ball would
stop, and it was never able to keep one. The arrowhead — the landing, or the
first rail — is drawn **only when it falls inside the cone**, so its absence is
the game saying it does not know.

This replaced a plane: two power-perturbed arcs, a bit light and a bit heavy,
with a quad strip between them. That said something true about how coarse a
thumb on a meter is and nothing at all about the shot being played, and it cost
three runs of the simulation to say it. The cone costs one.

Everything else is feedback, and all of it is scaled by the same fraction of the
swing:

- a **band** stretching back behind the ball, the part of a catapult you can see
  straining;
- a **ring** round the ball that fills as the power winds on, green through
  amber to red;
- a **ratchet** — one tick per tenth — so a long pull *sounds* like a long pull;
- the **overswing mark** at 85%, past which the meter turns and pulses, and the
  **full-swing line** at 100%, past which it is hatched red;
- on release, a **divot** of whatever the ball was sitting on, a **camera
  flinch**, and a strike with a low thump under it that only shows up on a big
  one;
- while the ball is quick, the camera **drifts back** and the lens opens a few
  degrees, and the ball drags a **tail** behind it;
- on a big strike the seat **lets go** (v1.185.0, `CONFIG.LAUNCH_CAM`,
  `render.js → launchLag`): the eye stays nearly where it was and turns to
  watch the ball leave, then runs after it and catches up over a second and a
  half. A camera glued to the ball cannot say how fast it went — the ball stays
  the same size in the middle of the frame — and the ball shrinking away from
  you is the speed. It scales with the launch speed, so a driver gets all of it
  and a putt next to none, and only from Follow and Side on;
- and while that chase is on, **motion blur** (`CONFIG.MOTION_BLUR`,
  `render.js → motionBlur`, the composite in `postfx.js`). The scene buffer is
  multisampled and its depth cannot be read back, so each pixel is assumed to
  be on the level ground under the ball — or far off, above the horizon — and
  run back through last frame's view-projection: the grass by the lens
  streaks, the horizon barely moves. The ball and the club bag are kept sharp,
  nothing blurs across a cut, and a phone the frame-rate tiers have put on the
  lowest rung does not pay for it;
- and when it drops, the **pin rattles** — nothing stopped the ball on the way
  past it, so the least the pin can do is admit it happened.

None of that is in `physics.js`. The simulation is handed a yaw, a speed and a
loft exactly as it was before.

## Putting

On the long game, a ball at rest on a green is played with the putter and
nothing else (`game.syncLie`).

Nobody walks up to a ball twelve feet from the pin holding a driver, and for a
long time the game made you remember not to: the club stayed in your hand from
the tee all the way to the hole, so the commonest thing that happened on Ashdown
Park's greens was a full swing nobody meant to play. Then arriving on a green
handed you the putter but let you put it back, so a chip off the putting
surface was still one key away. Now the bag *is* the putter while the ball is
on the green: `game.bag()` answers with it alone, and the picker, the number
keys, the cycle and the autoplay caddie all ask there. Once a putt runs off the
green the whole bag comes back. Off the green the putter stays in the bag,
because putting from the fringe is a real shot.

It applies to the **long game only**, and that restriction is what makes it safe.
Seven of the ten courses are mini or crazy golf, where the floor is green from the tee
mat to the cup and choosing loft over the thing in the way is the entire game —
switching to a putter every time the ball stopped would be fighting the player
on every stroke of Tidewater and Highland. `hole.longGame` is read off the
ground rather than off the course id: a hole with fairway or rough on it is the
long game, a hole made entirely of green is a lane. That comes out as Ashdown
Park and Whinstone Links, which is exactly the two courses it should be.

## The chrome

Everything the player can reach lives in `index.html` and is wired in
`game.js`; there is no framework and no state library, because there are about
a dozen pieces of state and they all fit in one object.

The rule the chrome is built to: **a thing that only needs saying once should
only be said once**, and everything else should be one press away rather than
permanently on screen. A phone is 400 points wide and the course is the point.

- **One overlay family, sized by how often a hand goes to it.** Everything that
  floats over the course used to be three separate looks within a thumb's width
  of each other: square chips in the bar, a rounded slab of figures under them,
  and uppercase letter-spaced pills beside that — three type scales, two radii,
  two casings. They are one pill now, off one set of `--ov-*` tokens, and the
  only thing that varies is size, which *is* the ranking. `.pill-lg` is the
  club, pressed on nearly every shot. `.pill-sm` is the camera — the seat and
  the view dial's handle — pressed a few times a hole. The bar's chips are the
  tier under both, and everything rarer than that has no size at all until ☰ is
  opened.
- **The topbar** is one row and never more than one: back, the hole's figures,
  fullscreen, ☰. Courses, restart, the card, the rules, sound, the music, the
  frame rate and the water fold behind the menu — a real one, which shuts on a
  press outside it, on `Escape`, and on picking anything out of it. Open, it is
  the top of the page: the bar lifts over the stroke card and the HUD, and a
  scrim dims the course and is the other way to shut it, taking the press so
  it does not also swing. Its tiles are icon over word in one golf line set
  (the `<svg>` sprite at the top of `index.html`, drawn in brass by `.ico`).
  Since v1.198.0 the desktop bar is the same: title, ⛶ and ☰, one row, so the
  canvas's height (`calc(100dvh - 196px)`) keeps the whole game in the window.
- **The wordmark is not in the bar while you play.** On a phone the top-left was
  a line of branding over a line of figures — two rows of chrome saying one
  useful thing between them — so the figures took the bar and the name went. It
  says the same six letters on every hole of every round; the back arrow already
  says where you are and the tab still says what this is, and the clubhouse
  layout below the fold keeps the whole of it. What that bought is width: the
  four figures now fit on one line down to a 320-point screen without clipping.
- **The camera controls are together**, in the pill row under the bar rather
  than split between the bar and the stage. The seat chip and the view dial's
  handle answer the same question — where am I standing — and they used to be
  forty points and two visual languages apart. The seat chip names the seat the
  camera is in rather than the one the press would take you to, and carries a
  `min-width` so the row does not shuffle sideways when the name changes length.
  It is also the *only* thing that names it: no toast repeats it.
- **Camera | Map is one switch** (`.view-seg`; the owner, 2026-12-22: "make the
  map button more clear (switch between a real camera view and a map please
  would be cool)"). Both words are always on screen and the lit half is where
  you are. It replaced a Map pill that opened a plan and a seat pill that
  cycled Follow, Side on, Overview. Side on is left on mini golf only, where
  the camera half pressed again goes to it and says so.
- **The row is ordered by rising frequency, left to right** (the owner,
  2026-12-22: "What do you use most? Should be on right"): the camera
  controls, the club, and Camera | Map hard against the right-hand edge,
  the easiest thing on the row to hit with a thumb. The club held that end until
  the map could be aimed on. The switch is now the pill a shot asks for, while
  the club is picked for you and the bag in the corner opens the picker as well.
- **Compact chrome** is on wherever the immersive layout is — a narrow window, a
  touch screen, or fullscreen on anything — and `game.js` decides it in one
  place (`syncCompact`) so the bar's two modes cannot disagree with the
  stylesheet's. In it the topbar stops standing above the canvas and starts
  floating over it on a scrim, which is worth 50 to 90 points of course; the
  scrim itself takes no presses, so a drag that starts on it still turns the
  camera. Toggling it resizes the renderer, because the canvas has just been
  handed the height the bar was standing in.
- **The hole card** says what a hole is — name, blurb, par, distance, sky — when
  the hole loads, and then leaves: three and a half seconds, or the moment you
  touch the course, whichever comes first. It used to be a line of text pinned
  under the hole's name for the whole round, and after that a panel a third of
  the way down the middle of the course in title-card type — an introduction
  standing on the hole it was introducing, which on a phone is the hole. Now it
  is a note in the corner: tucked under the overlay it belongs to, the same
  width, at caption size, with the course-and-hole line dropped because both the
  overlay and the scoreboard already carry it. Held sideways, where there is no
  room for a third line, the sentence about the hole goes too and the name and
  the numbers stay. Nothing is lost by shrinking it — the name in the scoreboard
  and the overlay's drawer both ask for all of it back.

  **On the compact layout it no longer comes up by itself at all.** There the
  stage is the whole viewport, and a card that is the width of a phone with a
  plan under the blurb is a third of that screen — held over the course for the
  three and a half seconds that are also the intro flyover, which is to say
  over the one shot of the hole the flyover exists to give you. Shrinking it
  further would only make an unreadable card out of a blocking one, so what
  gives is the showing: the drawer carries the name, the blurb and the figures,
  the map button draws the same plan live, and a tap on the hole's name in the
  scoreboard still calls the card itself back on any screen. `showHoleCard`
  takes an `asked` flag for exactly that one distinction — a card the hole put
  up, and a card you asked for — and `syncCompact` drops one that is already up
  when the layout flips under it.
- **The overlay** carries the four figures that move during a shot — hole, par,
  strokes, distance — on one line, and the three that merely describe the hole
  behind a caret: name, blurb, and the sky, which is also the button that
  changes it. It is a row *of the topbar*, not a thing floating under it, so the
  drawer hangs off it as a dropdown rather than growing the bar and pushing the
  course down. Opening it dims the pill row: reading what a hole is and walking
  round it are two different moments, and the drawer opens straight over the
  pills that do the second one. That leaves nothing on the stage as a sibling of
  the overlay, so what it dims is told from `<body>` — `hud-open` and
  `picker-open` — rather than from `.stage`.
- **How to play** never opens by itself: it lives behind the `?` button, `H`,
  the link under the course and "see how to play" at the top of the picker.
  It is written for the touch swing, the one every player has: three moves
  as small animated pictures, a "A good swing" box with Show me, two folds the
  owner asked for (each shot as the swipe that makes it, `#howto-shots`, and how
  a shot is graded, `#howto-grade`: change them when `SWIPE`'s bands change), the
  touch controls, then folds (`details.ht-more`) for clubs, reading the hole,
  settings and — off phones — keyboard and mouse (v1.271.0). Start goes straight to the course picker,
  which eases in rather than cutting in (`.arriving` in `style.css`) and takes
  no presses until it has landed.
- **On a desktop the round starts fullscreen.** A page cannot go fullscreen
  by itself, only off a press — so the presses that start a round (Start on
  the demo, a pick in the course list, the range, Keep playing) take it
  fullscreen on the way. The **Play fullscreen** switch at the top of the
  picker is where that is said and turned off (`FS_AUTO_KEY`); while it is on
  and the page is still windowed its corner icon breathes outward. Turning it
  on is itself a press, so it goes fullscreen there and then. Phones
  (`pointer: coarse`) never see it and are never taken fullscreen unasked.
- **Fullscreen** (`F`, or the ⛶ button) goes fullscreen on the *viewport*, not
  the document, so the canvas and every overlay inside it come along and the
  page chrome does not. The scoreboard above the canvas is gone in that mode,
  and the compact overlay takes over. It is the one offer kept out in the bar
  rather than behind the fold, and it **wears a ring until it has been taken**:
  in a browser tab this game is playing in about two thirds of a phone and
  nothing on the course says so, and the one-off banner is gone within nine
  seconds of a first visit. The ring is what is left pointing at the control
  afterwards — it stops for good on the first fullscreen round (`FS_SEEN_KEY`),
  not on dismissing the banner, because waving away a sentence is not the same
  as knowing where the button is. Only one of the two speaks at a time: while
  the banner is up, `body.fs-offering` stills the ring.
- **To cup** in the scoreboard counts down live while the ball rolls. It is the
  number the club choice is actually about.
- The **club picker** is the modelled bag described above. What is left in the
  DOM is the panel above the row, which names whatever is under the pointer;
  opening it hides everything else floating over the course, because four
  turning clubs are hard enough to read without an overlay on top of them.
- **The reminders below the fold** — the controls and what the course is made
  of — are `<details>` panels. They are worth having and not worth a screenful.

### A newer version

A tab left open plays the build it was opened with. `update.js` reads the head
of the live `config.js` when the page is come back to and every 15 minutes
while it is looked at; a higher `G3.VERSION` there is offered as a small
**New version: update** plate on the course (12 seconds a hole, never while a
ball rolls or a swing is in hand) and a row in the menu that stays. It never
reloads by itself. Updating keeps the card: `game.js` `roundToKeep` puts the
scores, the hole and the quest in sessionStorage, and the boot deals the round
again from that hole's tee. A Multiverse tour is kept by the worlds it was dealt.
The other dealt rounds (showcase, challenge) cannot be kept, so there
the plate waits for the menu.

### Going on with a closed round

A phone closes a page without warning, so the same record is also written to
`loftLinks.round.v1` after every hole (`holdRound`, from `holeComplete`), already
pointing at what comes next (`G3.update.onward`). The menu then has a
**Continue** row under its title (`drawHeld`), for 30 days. One round is held;
another takes its place once a hole of it is scored. The card of a finished
round drops it, and the caddie's rounds never write one. A half-played hole
starts again from its tee: the machines and the ball are not saved. What cannot
be kept over an update cannot be held either. The row must never read `holes`
of a course whose ground is not fetched. That goes for a real course and for
Surf to Space and Turtleback Trials, which have a real hole in them: doing so threw and
left the whole menu empty (fixed after v1.612.0, held by `tools/smoke.mjs`).

### The best ball

`js/pacer.js` keeps the shots of your best round on each hole (fewest strokes,
from the replay's tapes, thinned to a few dozen points a shot) in
`loftLinks.pace.v1`, for the last 150 holes it was set on. `game.js` `stepPacer` plays
its n-th stroke on the clock of your n-th, and `render-camera.js` draws it: a
faint brass ball with a short tail, faded out where it would lie on your own.
It is there wherever a hole earns stars. Each round is kept with a print of the
hole, so a rebuilt hole starts afresh. Not in pass and play, Endless, the range
or under the caddie, whose rounds are not kept either. Options → **Best ball**
turns it off.

### Round of the Day

`js/daily.js`: six holes by date, the same on every phone, with no server. The
holes of the main quest's made-up courses and worlds lie in a fixed scrambled
order and a day takes the next ones, so nothing repeats inside a week. The date
is the player's own. `?course=daily` opens it, and **Share** beside the round sends that link without a score.

One card a day, in `loftLinks.daily.v1`: written after each hole, resumed at the
first empty one, final when full. Restart is off, a second go is practice, and
the caddie's or a dev swing's holes never count. A hole left half-played starts
again from its tee, so the one try is a gentleman's agreement. The finished card
is drawn on a canvas (`drawDailyPic`) and goes to the phone's share sheet with a
line of text; where pictures or sharing are refused, the line is copied.

### The view dial

The camera used to have exactly one place to be: behind the ball, on the aim
line, because that is what makes *drag left, aim left* true from any angle. It
still does that — but it meant the only way to look at a hole from the side was
to point the shot at the side, and put it back afterwards from memory.

So the two are separate numbers now. `cam.yaw` is the aim, set from
`state.aim.yaw` every frame the way it always was. `cam.view` is how far round
the ball the player has walked from there, and `updateCamera` subtracts one
from the other — subtracts, because `view` is measured the way a player walks
and yaw the way the world turns underneath them. Zero is straight behind the
ball; half a turn either way stands in front of it looking back down the shot.
Nothing else in the game reads it: the physics, the preview cone and the aim
wedge all still hang off `aim.yaw` alone, so a side-on view cannot change where
a ball goes.

The control for it is a dial along the **top** of the stage — the same shape as
the power meter, because it is the same kind of thing: press anywhere to stand
there, drag to walk round, and the knob is *where you are*, so sliding it right
stands you to the right of the line and the shot lies away to the left of the
screen. The ⌖ in the middle of the track walks it straight back and levels the
pitch with it; the zoom is left alone, being its own control. It lights up
whenever there is anything to undo.

The row **folds**. What the dial is set to is worth a glance on every hole and
worth changing on very few, so a button above it, **Adjust view**, is the
handle. It used to carry the reading (`View Straight`) and the owner asked what
"straight" meant (2026-12-22), so it now says what it opens and keeps its words;
the icon turns brass when the view is off the line and to a padlock when it is
locked. Turn, Zoom and Lock share one plate (`#view-panel`) with an X in its top right
corner, because the owner could not see how to close it again, and whatever hangs
under the row (Reset aim, the lie, Stats, the hole card) hangs under the plate
while it is open. The flag's tag measures those plates (`barsFoot`) and keeps
below them. The slope lines are a set-once switch and live in ☰ → Settings
(<kbd>G</kbd>). Every icon here is drawn (`#i-…` in the sprite), never an emoji:
the owner dislikes them and each phone draws them its own way.

Every pill up here is cut from **one grid** (`--tb-*` in `style.css`, "the pills
over the course"): one gutter, gap, height and text size, shared by the bar and
the row though they sit in different elements. The owner, 2026-12-22: "They
don't align. They don't use the space the most efficient way." Upright, the
Map half is as wide as the two buttons over it, so the figures end where Camera
does, and Stats, Reset aim and the lie each hang in a column of their own. From
1160 px, and on a phone on its side, it is all one row. An iPad gets 54 px pills
and 19 px words. Change a size in the variables, never on one pill.
The hole's figures are four cells that share the spare room evenly, each reading
centred in its own, with the arrow tight against the distance; the club's head
fills its pill's height (the owner, 2026-12-23: "use of space and
padding/margin"). Check a change with "Sand Wedge", 18/18, 12 strokes and two
players, from 320 px up.

The sprite was gone through at 17 px on 2026-12-22 (the owner: "some are bad").
The rules it is drawn to: a 24 grid, one 1.8 stroke, solid dots no smaller than
r 1.2, no dashes, one idea per icon, and about 2.5 units between strokes, since
anything closer fills in on a phone. `w-…` are the skies, by weather id; `c-…`
the club heads on the club pill; `k-…` the kinds of course (`kindIcon` in
`game.js` maps ids to them, and falls back to the glyph in the data).

The **club pill** stands first in the row, left of the camera controls, and shows the head in hand in the club's colour, the name in plain
ink, and how far a full swing goes from this lie. The loft shows only
off the compact layout. Two lines, so "Sand Wedge" fits the narrowest phone. Folded it is one
pill in the corner; open it is the row it always was, a size down from what it
used to be, because nothing on it is reached mid-shot and so none of it needs a
thumb's worth of target the way the meter does. A phone starts folded and
anything wider starts open, and one press either way is remembered
(`VIEWCTL_KEY`) and then holds on every screen. The class goes on `.stage` as
well as on the row: the two things that move out of the row's way — the hole's
figures and the hole card — sit *above* it in the DOM, where a sibling selector
cannot reach them.

It used to sit on its own line above the power meter, and the two of them plus
the Swing row made three tiers of small controls stacked into the bottom corner
of a phone. That is three chances to press the wrong one, and the meter — the
one control a round touches on every single shot — was the tier that could
least afford to be thin. Nothing on the view dial is wanted with a shot half
loaded, so it costs nothing at the top and gives the meter back the height.
Where it stands is a breakpoint: top right on anything wide enough, and the
full width under the topbar on a phone, where the hole card and the fullscreen
offer stack below it. The hole's figures no longer share that line — they are up
in the bar — which is what gave the pill row the width to hold three pills on a
320-point screen.

#### The lock

The dial answers *how far round the ball am I standing*. The padlock at the
left of the row answers **round from what** — and that is the last piece of the same problem.

Unlocked, the reference is the aim, so turning the shot turns the camera with
it. That is the game's own habit and the right one while you are playing a
shot: left is always left. It is the wrong one the moment you stop playing and
start reading. (The map needs no lock: it never turns with the aim.) Locked, the
reference is `cam.bearing`, a fixed direction in the world, and the shot turns
under a camera that stays put.

It is one expression in `updateCamera`:

```js
var yaw = (c.lock ? c.bearing : c.yaw) - c.view;
```

Two things are worth keeping if this is ever rebuilt:

- **Neither locking nor unlocking may move the picture.** Locking is easy: the
  bearing it freezes at is the one it is already looking along. Unlocking is
  the interesting half, because the aim has been turning the whole time the
  lock was on, and handing the camera back to it would snap the view round by
  however far the shot has travelled. So that drift is folded into the dial
  instead — which is exactly what the dial means, *how far off the aim line you
  are now standing* — wrapped to half a turn either way first, because the
  dial's two ends are the same place and a raw difference of four radians would
  clamp rather than wrap. `render.setLock` returns the offset to adopt and
  `game.setView` does the clamping, so there is one place that decides what the
  dial may hold.
- **The lock changes what the dial is measured from, not what it means.** The
  button's tooltip says `45° right, locked` rather than a different number,
  because the number is still the dial's own — 45° round from the reference — and only the
  reference has changed. The knob dims while locked, since it is no longer
  showing something the player is holding.

The seat still does its job either way: follow still follows the ball down the
course, it simply stops swinging round with the aim. Straightening (`0`) takes
the lock off with it — straight means straight behind the ball, and a locked
camera is standing wherever the shot has since turned away from — and so does a
new hole, along with the pitch and the seat.

Two details are worth keeping if this is ever rebuilt:

- **The press is taken on the dial, not the track.** The ⌖ covers the middle of
  the track, which is exactly where the knob rests when the view is straight —
  and a control you cannot start dragging from its resting position is no
  control at all. So a press that lands on the ⌖ is a reset until it has
  travelled six pixels, and a drag from there on; the button's click is
  swallowed once that happens.
- **A new hole straightens it**, along with the pitch, the seat and the lock. An
  angle is a thing you chose for the hole in front of you, and the next hole is
  not that hole.

The dial is an offset on the *seat*, not a replacement for it: `V` picks which
of [three cameras](#the-three-cameras) you are sitting in and this walks you
round from wherever that puts you. Straight is behind the ball in follow and
square across the shot side on, and the dial turns either of them — and the
map with them, so a hole looked at from one end stays looked at from that
end.

### The frame-rate readout

One number at the right-hand end of the shot bar, on by default and
deliberately quiet (`FPS_KEY` stores only a player who has turned it off,
<kbd>P</kbd> or the ☰ menu turns it over). It rides *inside* `.controls`
rather than in a corner of its own, which is the whole of its layout: that bar
is already the one strip of the stage nothing else is allowed into, so the
readout can never land on top of anything at any width.

Two things about the measurement are deliberate. It averages over half a
second, because an instantaneous `1/dt` on a phone flickers through a
fifteen-frame range and reads as noise — a number you cannot hold still is a
number you cannot compare against the last time you looked. And it is taken
from the **raw** frame delta, not the one the loop clamps to 0.05: that clamp
is the physics' business, it is what stops a dropped second from teleporting
the ball through a wall, and measuring through it would put a floor of 20
under the readout — blind at exactly the frame rate worth reading. A long
frame is data and is counted as one; only `visibilitychange` throws the
half-measured window away, because a backgrounded tab is not a slow frame, it
is no frame at all.

## The caddie: autoplay

🤖 **Autoplay**, in the ☰ menu with the other things you do to a round. Press
it and `js/bot.js`, the same player that proves in `tests.html` that all
ninety holes are solvable — with [a plan](#the-plan-v11280) on top of it —
takes the club and plays — from wherever your ball
is standing, and then **on**: the next hole when this one is holed, and the
next course when the sixth one is. Press it again, or <kbd>Esc</kbd>, to take
the club back.

**Which course is next is not a new decision.** It is the one the scorecard
already offers: with [shuffle](#the-draw) on, a draw under your own mode and
the kinds you have left in it; with shuffle off, the next course down the list.
Autoplay is the game choosing for you, and it chooses the way the game already
offers to. The card never opens on the way past — `finishRound` is a modal, and
a modal stalls the caddie mid-think — so the last hole of a course hands
straight on to the first of the next.

**It costs you the session's records.** Not the round's: the session's. Once
the caddie has had the club, `finishRound` stops writing to the save file
entirely — no best, no round count, no aces — and the card says so in place of
"a new personal best". The reason it is the whole sitting rather than the round
is that by the time a card is being written the game has no way to tell whose
four of six holes those were: Autoplay can be switched off halfway down a
course. Erring the other way would mean a record set by the bot, which is the
one thing a record must never be. Reloading the page is a new sitting. Watching
[the demo](#demo-mode-the-game-playing-itself) is not the same thing and costs
you nothing — it never touches the flag, because its rounds were never yours to
begin with.

Walking a course is `tickWalk`, and it is **shared with the demo** rather than
copied: both start the bot on a hole and watch for it to stop, both then hold
`DEMO_HOLD` and move along, and only "along" differs. The subtle half is the
stopping test — `playing && !sim`, which catches holed out, out of strokes, no
shot it can see and a lie it refused without ever asking which — and a second
copy of that is a second copy to get wrong. The other shared piece is in
`loadHole`: a new hole clears the walker's `playing`, because a walker that
arrives at a hole still believing the last one is in progress reads "the bot
was started and `sim` is gone" as "this hole is finished" and walks straight
past it.

It was hidden behind a word you had to know to type, and then behind that word
or nine holed-out holes. Both are gone. A control nobody can find is a control
nobody has, and what this one does — show the shot a player who could read the
hole would play out of your lie — is the most useful answer in the game to the
question a stuck player is actually asking.

It is the only way to *see* the thing the suite has only ever counted. The bot
reads the hole (a few hundred whole shots simulated on the first stroke of a
hole, fewer on the rest, which is the pause you are watching), picks a club, aims, loads the meter and swings — through the
same four things a player touches, so what you are watching is a shot the game
played rather than a line drawn on top of one. Then it rests a beat, looks at
where the ball actually finished, and does it again. Each shot says which club,
how much of it, how many candidates it tried and how long that took.

Four details make it watchable and honest:

- **It winds up.** It used to point the camera at its answer and strike on the
  same frame: the view snapped round, the meter went from nothing to full
  between two frames, and the ball left — which reads as a glitch rather than a
  swing, and read as one badly in the demo, where there is nothing else on
  screen to look at. Now the club is taken, the aim turns (`BOT_TURN`, at
  `BOT_TURN_RATE` — a two-degree correction takes almost none of it and the
  leftover is spent standing over the ball), the meter winds up (`BOT_WIND`),
  and only then does it swing. Both stages drive the same two numbers a thumb
  drives, so the cone on the ground opens out of the ball exactly as it does
  under your own hand. And the plan is made for the world as it will be
  `BOT_TURN + BOT_WIND` from now rather than as it is: every blade and gate on
  the hole turns during a wind-up, and a shot chosen for the wrong moment is a
  shot chosen against a different hole.
- **It thinks ahead, and a slice of a frame at a time.** The plan for the
  tee shot is made during the hole's flyover, and the plan for every shot
  after it while the last one is still rolling, from where the plan said it
  would stop (game.js → `aheadFly`, `aheadRoll`); the roll is stepped at the
  plan's own 1/60, so it stops there, and the think picks the plan up if it
  did. All of it, choosing the shot included, is `BOT_SLICE` milliseconds of
  each frame; only on a hole with a clock is the choosing done in one go, at
  the moment it is for. The plan is a fixed count of simulated shots, so
  slicing it changes when it is ready and never what it says.
- **The roll is stepped at a fixed 1/60 while it plays.** `physics.advance`
  sub-steps by speed rather than to a fixed clock, so a frame of any other
  length is a slightly different roll — and the plan was made at 1/60. Left-over
  frame time is carried, so the ball still runs at real speed on a 144 Hz
  screen. Without this, a putt the bot holed in simulation lips out on yours.
- **It re-plans every stroke.** Nothing is scripted, so it recovers from a shot
  that did not go where it thought — including one that finds the water.

The bot played here has a narrower fan than the one the suite runs (`BOT_FAN`
against the suite's 16), because there a shot costs whatever it costs and here a
player is holding still while it thinks. `BOT_PAUSE` is the beat between shots
and `BOT_MAX_STROKES` is where it gives up and hands the club back.

### The plan (v1.128.0)

The owner's note was "bot gets stuck on Dead Weight", and then "perhaps the bot
needs some pathfinding algos as well to make a plan?" — after "bot gets stuck
on Caldera" a round earlier. Both stalls were the same thing. A greedy search
plays the shot that finishes nearest the cup, and that is the one shot that
never works where the road goes away from the flag first:

- **Dead Weight.** Two g, a gap nothing flies, the plank off to the east. At the
  game's fan of 12 the tee shot stopped on the brink at (2.26, 7.85), straight
  at the cup, and the next eleven were a putter at 1.93 east to (3.12, 7.99)
  and back west to (1.99, 7.99): every forward shot falls off, the plank's foot
  is a unit and a half east and *further* from the cup, and a sideways putt
  moves 1.1 units, so it passes the rule that a shot has to go somewhere.
- **Caldera, as it was.** The lawn ran half a unit past the vent with no rail.
  A soft ball stopped on that lip with the lake in front and the vent behind,
  the way out was two shots long (back, then over the vent), and the caddie
  putted along the lip, 3.67 to 4.80 and back, until it ran out. The hole is
  rebuilt (Cinder Cone), and the lip lives on as a synthetic hole in
  `tests.html`.

So the caddie plans now (`bot.js` → "the plan", `G3.bot.Planner`). Where shots
come to rest are the nodes of a graph and shots are its edges; rests within half
a unit on the same level are one node. A* over it from the ball, steered by a
rough strokes-to-go read off the distance and the lie, until a route to the cup
is found that nothing open could beat or the budget is spent (1,800 simulated
shots on a hole's first stroke, 700 on each after it, with the graph kept for
the hole). The values are backed up from the cup, and the shot is the greedy
search run once more with those values in place of the distance, so it still
refines and still holes out, but towards the first shot of the best route. The
ball's own lie gets a fan of 72 lines shared between the clubs, which is what
finds Bumper City's ace, a three-degree window off a rail. With hands it is
something else (below). Nothing in it is random but the hands' own draw, and
the answer does not depend on how the thinking is sliced — `tests.html` holds
both.

It is the autoplay caddie and the demo that plan; `play(…, { plan: true })` is
the same thing headless. `tests.html`'s every-hole sweep, the hole lab and
`par-check.mjs`/`human-check.mjs` still run the greedy search, so their numbers
did not move.

Every drawn and long hole, at the game's settings (`BOT_FAN`,
`BOT_MAX_STROKES`), once with a perfect strike and four seeded rounds with
`BOT_HANDS`. A stall is a hole where two or more shots end within half a unit of
a lie already played from (a splash back to the tee counts):

| | Not holed | Stalls | Against par, per hole |
| --- | --- | --- | --- |
| Greedy, perfect strike | 1 of 84 (Dead Weight) | 2 | −1.45 |
| Planned, perfect strike | 0 of 84 | 0 | −1.74 |
| Greedy, hands | 4 of 336 (Dead Weight ×3, The Cannon) | 14 | −0.56 |
| Planned, hands | 0 of 336 | 8 | −0.90 |

The first stroke of a hole costs a little more than twice what the greedy one
did — 846 ms of thinking on average in Node against 419 ms, most of it spread
over frames, and the longest the long game's (2.6 s at most, on Elbow Point;
Redstone's Switchback is 2.3). The moment that stops the world is about what it
was on a hole with a clock and shorter on every hole without one, because there
the fan the plan already played is handed back rather than played again.

#### Hands, and the wait

Two things were left open, and both are in `bot.js` → `pick` and `begin`.

**With hands, the caddie is the greedy player told where the traps are.** The
first plan played a person's misses as if its perfect-strike route were theirs,
and on Coral Keys, where every good line has the sea either side, it was a third
of a stroke a hole worse than the greedy player. Pricing each shot on the route
by striking it six more times through `mishit` did not help (six draws is noise,
and the caddie spent strokes moving the ball to wherever the noise had been
kind), and nor did scoring the misses by the plan's values: what differed was
which shots were tried, and the plan's wider pool hands `steady` more lines that
are perfect when perfect and nothing like it when missed. So with hands the
choosing is the greedy search's own — its fan, its scoring, `steady` on `toGo`
— with a stroke added for a trap (a lie the plan expanded and found no shot from
that finishes nearer the cup, the brink's own shape) and for a lie already
played from; the greedy search's own landing is always expanded so a trap cannot
hide there. The plan's own choice, its misses drawn from a seed of its own, is
played instead only when the plan rates the greedy shot's intended finish half a
stroke worse, floored at the eye's estimate so a perfect strike's shortcut is no
reason. Where the plan has nothing to say it is the greedy player shot for shot
(`tests.html` holds it on Sea Legs).

**The wait is spent where nobody is waiting.** A long bag's budget shrinks with
the bag (two sevenths of a mini hole's), a long bag's inner nodes get a coarser
fan, a perfectly struck shot into the cup ends its node's expansion, the
choosing remembers the root's own refinements rather than playing them twice,
and the choosing is sliced like the rest. And the plan is made ahead: the tee
shot's during the flyover, every later one's while the last ball is still
rolling (README → "It thinks ahead" above).

**And the hands miss the moment.** `BOT_HANDS.time` is how far either side of
the beat a person strikes (0.08 s), drawn only where a wall moves, so the long
game and every still hole play exactly the rounds they did. `human-check.mjs`
on Clockwork went from 10.8 a round to 11.8 (par 20); the long courses are
unchanged by construction.

At the game's settings over the ninety holes (v1.135.0's set, Alpenglow Pass
included), four seeded rounds with hands; and Coral Keys and Whinstone with
human-check's own seeds, twelve rounds:

| | Not holed | Stalls | Against par | Coral Keys, hands | Whinstone, hands |
| --- | --- | --- | --- | --- | --- |
| Greedy, perfect strike | 1 of 90 | 2 | −1.52 | | |
| First plan, perfect strike | 0 of 90 | 0 | −1.77 | | |
| This plan, perfect strike | 0 of 90 | 0 | −1.74 | | |
| Greedy, hands | 4 of 360 | 15 | −0.56 | −0.63 | −1.03 |
| First plan, hands | 0 of 360 | 10 | −0.84 | −0.43 | −0.89 |
| This plan, hands | 0 of 360 | 11 | −0.71 | −0.54 | −1.06 |

Coral Keys is level with the greedy player within the noise of twelve rounds
(four rounds on other seeds put it a tenth ahead), and the holes the plan was
for keep most of what it won: Apogee Yard with hands is +1.50 a hole against
the greedy player's +2.29. The first stroke of a long hole thinks for 0.78 s on
average in Node, against 1.45 s for the first plan and 0.71 s for the greedy
search alone, and 1.9 s at the worst (Redstone's Switchback, where the greedy
search alone is 1.7 s) against 5.1 s.

## Pass and play

Two to four people sharing one device (v1.101.0), the way a mini golf course is
actually played: the 👥 chip in the menu goes 1, 2, 3, 4 and round, and is
remembered (`PLAYERS_KEY`). Each player takes the hole in turn with a ball of
their own — white, coral, sky blue, gold (`CONFIG.PLAYERS`) — and the next hole
starts once everybody has holed out or picked up, with player one teeing off
first. The banner says who is up next ("Player 2 to play →"), the HUD wears a
dot the colour of the ball that is up and the strokes figure is labelled with
their name, and the card has a column each, headed by the ball, with the winner
— or the leader, mid-round — in its subtitle, compared on the holes everybody
has played.

Only one ball is ever on the course, so nothing in the physics, the renderer or
the bot knows there is more than one player: the round keeps a card per player
and hands `state.scores` to whoever is up (`game.js → setTurn`). Anything that
asks "has this round been played?" has to ask about *every* card, not the one
in hand (`anyPlayed`) — with player two on the first tee the card in their hand
is empty and the round is not, and the demo's idle check read it as an empty
room. A change of count mid-round deals a fresh card from the hole you are on.
A shared round is nobody's personal best, so it is not recorded, the same rule
as a round the caddie has had the club in; the range and the demo are always
one player.

## The World Tour: every hole in a world

What a new game plays, and the front of the picker (v1.151.0). Fourteen holes now,
each played **inside a world from Ethan Mollick's
[Portals](https://github.com/emollick/ai-portals)** — the owner asked for its
worlds to be borrowed, for courses pushed further than the fifteen had gone,
and for a way into a round that did not have to be figured out. It is golf
all the way through: a tee, a flag, a card, the next hole. What is borrowed
is the place.

| Hole | Played in | What it is |
| --- | --- | --- |
| The Butter Knife | Breakfast Kingdom | Up a ramp and over a gap to the placemat, or walk the teaspoon, a ball wide. |
| Up the Shell | The World Turtle | 0.8 g. Along the neck and up a table mountain. No rail anywhere. |
| The Marble Run | Marble Run, Falling Dominoes | Three chutes and a tray at the bottom the long way round, or out through the hatch at the first turn and down by the flag. Coming round that turn sets the world's dominoes going. |
| Balloon Hop | Living Balloons over a Gas Giant | Light gravity. Three balloons spread far apart; each mat throws the ball as far as it was hit, and the cup is on a little plateau on the last (v1.379.0). |
| Slack Water | Kelp Cathedral | Two currents across the line, one each way, and a bank of still water between. A current carries a ball sideways for as long as it is in it: stop on the slack, or go through both in one putt round the weed. |
| Loop and Rink | Carnival on the Frozen River | Two boards funnel the lane to a loop-the-loop; an angled board on the ice turns what comes out of it left, to a flag on a low round mound. A slow bar hung off the line crosses it for part of each turn: firm, straight, and at the right moment (v1.474.0). |
| Aurora Drift | Aurora Fjord | Three snow floes on the mirror fjord: a banked blue-ice arc round the right for the ace, or a wedge across the stepping floe on the left. |
| The Orrery | Library with a Brass Orrery | A reading table under the long library's vault, the orrery's sun on it and one brass arm swinging round the sun from the right over to the left and back. Past it a row of books across the table with one taken out on the line to the flag: through the gap while the arm is over on the right, or round the left end of the row and back for a sure two (v1.369.0; the books are walls drawn as books, `kind: 'books'`, render.js → addBooks). |
| The Cloud Ladder | The Cloud Armada | Four landings at four heights, 0.7 g, nothing rolls between them. |
| Three Doors Down | Stairway Everywhere | Four landings and three doors in the floor. The left door is the sure way (through a second door to the landing by the flag, and a putt); the right one is smaller and comes out at the top of the stair, aimed down it: just enough weight to tip over the top is the ace, more is off the open far side (v1.375.0; it was a two-door ace at most weights). |
| The Three-Body Problem | Airbrushed Black Hole | Three black holes and the cup where they cancel. |
| The Forge | Black Glass and Lava | A belt through a hammer sets the ball down on a deck; then a jump off a kicker ramp the width of the lane, over a river of iron into the dish of an anvil — soft is the iron, firm flies it (v1.378.0). |
| The Iron River | Black Glass and Lava | Sculpted. A par four off the bridge over the lava canyon to a green far below on the east bank. |
| The Nave | Kelp Cathedral | Sculpted. A par four down the trench, a half-pipe, to a shelf levelled into one bank. |
| Storm the Castle | Not Giants but Windmills | [Inside the worlds](#inside-the-worlds), remixed. A par four past a four-armed giant and an army of mammoths to a flag in the castle yard. |
| Under the Long Necks | The Long Necks' Ford | Inside the worlds, remixed (it was Under the Leaning Stone). A par four over a ford and under a dinosaur. |
| The Whale Road | After Rain, the Whales | Inside the worlds, remixed (it was Zip It). A par five over three islands, with whales swimming round the last. |
| Off the Cake | Which One Is the Dog | Inside the worlds, remixed. A par four from the top of a giant cake, down past a gingerbread village to a green on a smaller cake in a lake of chocolate. |
| Follow the Yellow Road | The Road Through the Poppies | Inside the worlds. A par five over a wood and a field of poppies to a city gate. |
| Mill Meadow | The Hill of Round Doors | Remixed: drive between the water mill and the stone bridge, then climb to the village. |
| The Stone Kings | Four Stone Kings | Inside the worlds, remixed (it was Flamingo Point). A par four over the Nile to a flag in a temple door. |
| Mara Crossing | Crossing the Mara | A par four over the Mara where the wildebeest cross it. |
| Round the Galleon | The Galleon Among the Flowers | Inside the worlds. A par five round a ship aground in the jungle. |
| The Countdown | Launch Row | Inside the worlds, remixed (it was The Shadow Stair). A par three from a high cliff down to a flag between rockets that lift off. |
| Queen's Gambit | A Great Huge Game of Chess | Inside the worlds, remixed. A par four on a chessboard lawn, with a rook that slides across the line. |
| Under the Iron Tower | The Eiffel Tower by Gaslight | Inside the worlds, remixed. A par five in under the tower's arches at sunset, to a flag beyond a pool. |
| The Sugar Gate | Breakfast Kingdom | Sculpted. A par three the length of the breakfast table, played off the cloth itself between what is laid on it. The things are hard where they are drawn: `hole.things`, slices traced off the world's own meshes at the height of a ball (physics.js `collideThings`; v1.573.0). The tee's seat stands back (`hole.back`) so the way round is in the picture. |
| The Maelstrom | Down the Maelstrom | A deck over the eye of a whirlpool (a well with `swirl` and `reach`). The straight putt goes down the eye; the mallet sent left of the flag at a judged weight is bent round to it, and the rail is open behind the flag, so firm goes off (v1.386.0). |
| The Snow Globe | The Shaken Globe | The floor curves up into the glass all round (a `channel` on a disc), three firs shut the straight line, and a frozen pond lies between them and the flag (v1.368.0). Round them on the floor — the ice keeps every bit of pace it is given — or up the right-hand glass and down by the flag; the rim is gone from the lower right, so too firm there is over the top and out. |
| The Handprint | The Country of Pins | A hand pressed up through a pin art board (`HAND`): three fingers (`trough`s) with a groove on either side of the middle one, a palm (`mesa` below ground, level where the cup is), a thumb and the heel (`channel`) behind. The near groove at the right weight goes in; a firm ball round the other side rides the heel back; too firm goes off the end (v1.550.0; it was The Knuckles, four ridges and a row of posts, with the cup cut in a slope too steep for one). |

**The hole** is `portals.js → WORLDS`: `{ id, title, world, kind, caption,
theme, tier, hole, place }`, written with `G3.authoring`. `world()` makes each
`open`, `calm`, `bare` and unstaked — no rail unless something stands there
(`kerb`), and off the edge is out (`OOB_Y`). A **tour** is six of them
(`portals.deal`): picked by the showcase's weights (never played is four times
as likely as once), never the same shelf twice running, in order of `tier`.
`courseById('portals')` is the tour in play, `portal-library` all of them,
`world-<id>` one by itself — also the key its stars are kept under. Records
are against par. Between two holes the stage closes on the next world's sky
and opens on its tee (`game.js → throughPortal`, `.portal-wipe`).

**The world is the real one.** `vendor/portals/` is Portals' engine, kit,
twelve worlds and three.js r170, unmodified (its README has the licence:
CC BY-NC-SA 4.0, credited in the picker). `js/backdrop.mjs` — an ES module,
loaded last under an import map, and nothing waits for it — builds the world a
hole names with that engine and draws it into a canvas of its own;
`render.js → stepPlace` makes that canvas the scene's background, puts the
hole's own sky and country away (`R.outer`) and pushes the fog out. Two
renderers and two three.js versions, one picture.

**And the hole is fitted into it** (`backdrop.mjs → fitAt`). The seat behind
the ball on the tee is put on the world's own flight path, looking the way
the flight looks, so the view from the tee is one its makers composed. A ray
cast straight down through the world's geometry says how high the flight is
over the ground there, and *that height sets the scale*: forty metres up
makes the hole a course laid across the country below; skimming a table top
makes it a toy on the tablecloth. A second ray under the middle of the hole
is the ground the hole stands on. Only broad, upward-facing, uninstanced
meshes count as ground — a lantern under the flight is not somewhere to lay a
hole. With no `place.u` the flight is searched for where it passes lowest
over level ground (`bestU`); `PLACES` in portals.js overrides `u`, `scale`,
`lift`, `turn`, `dx`/`dz`, or says `ground: false` for a world with nothing
under it.

**The two pictures share depth** (v1.153.0; shared WebGL2 context in v1.347.4).
Originally drawn by two separate WebGL contexts (with `backdrop.mjs → drawDepth`
packing 16-bit log distance into the bottom of a `w × (h + dh)` offscreen canvas
uploaded via `texSubImage2D`, still kept as the non-WebGL2 fallback), on WebGL2
both renderers (r128 and Portals r170) now share one `WebGL2RenderingContext`
via a lightweight canvas proxy and `render.js → claimGL` state hand-off. Portals
renders into its composer's offscreen RT (`renderToScreen = false`) with a
hardware `DepthTexture`, and `render.js → addWorldPlate` binds both GPU textures
directly without cross-context readback or `texImage2D` copies, drawing one
sheet across the view before anything else that paints the world and writes its
depth into golf3d's depth buffer (converted to golf3d's units and projection).
Everything the game draws after that is depth-tested against the world like any
other geometry. Three things to know:

- **Only what is solid is in the depth pass.** Sprites, particles, glows,
  sky domes and anything cut out by an alpha map are skipped (`solid()`):
  a plain material would draw each as the whole sheet it is cut from. A
  world's shader-displaced surface is drawn where its undisplaced geometry
  is.
- **The hole's own plan is never covered.** Whatever of the world stands
  inside a pad's box and a margin (`R.placeKeep`; the whole bounding box for a sculpted hole) is painted but pushed
  to the far plane, so a fold of terrain cannot cut the playing surface or
  swallow a ball. That is also what lets a sculpted hole show the world's
  ground as its own.
- **The world's colours come through as its makers graded them.** The sheet
  puts the picture through postfx.js's grade backwards (tone curve, tint,
  saturation, contrast), so the grade laid over the whole frame returns it
  to what it was. Before, a world was graded twice and came out garish.

**A placed hole has to touch its world** (v1.473.0). The world's ground
inside a hole's plan is pushed behind it, so terrain never cuts a green. It
used to be all of it, and then nothing ever covered the foot of a slab: Slack
Water and The Maelstrom looked as if they slid over their worlds. Ground lower
than the lowest pad by more than a cup (`render.js → placeLowY`) keeps its true
depth. So a hole that should stand on something needs a `plinth` deep enough to
reach it, and a `lift` that leaves the ground below that line.

**The Nave is the third** (v1.155.0): a par four down the Kelp Cathedral's
trench, which is a level floor between two banks — a half-pipe — to a green
that is a shelf levelled into one bank (`bake-ground --flat`).

**How a sculpted hole and its world are one thing** (v1.157.0, the third
go at it). The first two laid the hole's tee, fairway and green over the
world's ground as sheets, solid and then half through, and on a phone they
hovered: the baked ground is a smoothed copy sampled at a unit, the world's
is a mesh with facets, and wherever the two disagreed by a hand a sheet
stood off the land or sank into it (the owner, with three screenshots of
Across the Shell: "quite broken… rethink that from the start"). So nothing
is laid on anything now:

- **The world's ground is pressed to the hole's** (`backdrop.mjs →
  sculpt`, once per world and placing). Every upward-facing vertex of the
  world's broad ground meshes inside the hole's grid is moved to the baked
  height there — the height the ball is rolled on — with a three-unit
  feather at the edge and a limit on how far a vertex may be moved, so a
  cliff stays a cliff. A levelled tee is level in the world's own picture.
  The world's instanced trees and stones standing on a tee, fairway or
  green are taken out (`place.clear`). Nothing in `vendor/portals/` is
  edited: this is done to the built world in memory.
- **A fairway is paint** (`render.js → addWorldPlate`, the decals). The
  plate already knows where each pixel of the world is in the hole's
  coordinates; a pixel on the hole's ground and inside a tee or fairway
  takes the turf's colour, keeping the world's light and shade, with a
  mower's stripe and a soft edge that wanders. It follows every fold
  because it is the land. The grid goes to the shader as a float texture.
- **Only the green is still drawn by the game**, on ground that now matches
  it, with a collar of the same paint. The strips the game would have
  drawn (`R.veils`) are put away with the ghosts while the world is on
  screen, and are the fallback without it.
- **The world is always built at `medium`**, whatever the device: a hole is
  baked from that level's ground, and a different level is different
  geometry.
- **The cup is cut into a depth-only disc** (v1.184.3, `addCup` →
  `R.cupMask`). Since v1.183.0 no green is drawn either, and the world's
  ground inside the plan is pushed to the far plane, so nothing hid the
  shaft: the cup stood on the fairway as a black tube with its floor
  showing. A disc six units round the lip, laid on the hole's own ground a
  hair under it and writing depth only, does what the green's slab did. It
  is wide because from a low seat the floor shows several units short of
  the lip, and it is shown only while the world is live on a sculpted hole.
- **A sculpted hole is cut short, as a riding one is** (v1.184.3). The
  world used to be cut half the way to the ball (the Orrery's card
  catalogue), and on the turtle that sliced the fairway in front of the
  ball into a flat edge with the sea and the waterfalls under it (the
  owner: "clipping issues"). It is cut a fifth of the way now, and the rest
  is the plate's `pushNear`, the same as Endless (see "The ride").

**What a hole does to a world is undone for the next hole** (v1.158.0,
`unsculpt`). Two holes share the breakfast table and a world is kept between
them, so the first version left the cloth pressed to the last hole's shape.
Two switches on a placing came with it: `press: false` clears the strips but
moves no ground (a laid table: pressing the cloth to a bake that includes the
teapot drew it up over the teapot), and `reach` is how far, in the hole's
units, land may be moved (1.6 unless said). `reach` is what lets a hole be
*groomed*: `tools/groom-ground.mjs <id> --path "x,z x,z …" --width w` blurs
the baked grid along the line of play and leaves the country either side, and
because the world is pressed to the grid the picture is groomed with it.
Across the Shell's dip, which every ball finished in, was filled that way.

**A world can have an event the golf sets going** (v1.157.0).
`place.event = { from, to, secs, gate | at, say }` moves the world's own
clock (`u`, round the hole's anchor) from `from` to `to` over `secs` the
first time the ball passes through `gate` (`[x, z, r]` on the hole) — or
is `at` of the way from tee to flag — or drops. `render.js → stepPlace`
watches the ball, `G3.backdrop.play()` runs it, a new hole rewinds it, and
`say` is toasted. The Marble Run's is the dominoes beside it going over in
a wave as the ball comes round the first turn; the owner asked for it.

Two more fields (v1.203.0): `sink: true` sets it going on the drop alone, and
`look: [x, y, z]`, a point in the world's own coordinates
(`G3.backdrop.toHole` brings it on to the hole), turns the victory lap to it
while the event plays — it stands low behind the cup with the cup at the foot
of the picture (`render.js → lapLook`, `C.LAP.LOOK_*`), then eases back on to
its circle. Dry Dock's is the second event: hole out and the moorings slip,
the cradle opens and the Moon lifts off its blocks and starts down the dock.
Its `from` puts the world's clock at 0.60 while the hole is played, just short
of the first rope (0.62), so the launch starts the moment the ball drops; ten
seconds for 0.22 of the flight is close to the world's own pace (43 s a
flight), so the ropes whip and the planks fall as Portals timed them.

**Flicker inside a world.** To tell the causes apart, hold the world still
(`G3.backdrop.frame` with `dt` 0) and draw the same view twice: with the near
plane moved a few percent, only surfaces lying in one plane change; with the
camera turned a hair, hard-edged patterns sparkle too. `vendor/portals/` is
not edited, so the cures are applied to the built world in `backdrop.mjs`
before its shaders are compiled: `hearth` brings the lining of the kit's
fireplace in by a hair (its floor and sides lay exactly in the stone's
faces), and `calmRug` takes four samples a pixel of The Toppling's rugs.

**A world's own vehicle can be put away** (v1.162.2). Some worlds fly a ship
or ride a boat with their camera, and from the tee it is a hull across the
bottom of the picture: `place.hide` names the world's objects to hide
(`['ship']` for the Airbrushed Abyss), and `backdrop.mjs` hides them each
frame after the world has posed them. A name starting with `@` is a geometry
attribute instead, for a crowd with no name moved in its own vertex shader:
`['@aOrb']` puts away the Shaken Globe's skaters, who circle the pond the Snow
Globe stands on and skated straight through it (v1.368.0). `place.turn` (radians) turns the hole
on its anchor, which is how The Three-Body Problem puts the cover's black
hole behind its flag. A grid theme can set its glass's own colours
(`glass: { color, emissive, specular }`) and a hole's wells can be painted in
a world's inks (`wellHot`, `wellCool`); the floor grid off the course is
scenery now (`R.outer`), so a live world puts it away.

**The world's resolution follows the frame rate, and not for the first six
seconds** (`stepPlace`). It starts at 0.7 of the stage on a phone and 0.8
elsewhere, drops a quarter per poor two-second window to a third, and
comes back a step after three good ones. Nothing is measured while a world
is still compiling its shaders: judged on those seconds, every world was
taken to a third and left there. `?live=1` pins it.

**The Iron River is the second sculpted hole** (v1.154.0), and the thirteenth
of the tour: a par four in the Obsidian Forge, off the one bridge over its
canyon of lava, forty metres up, to a green far below on the east bank. The
canyon, the bridge and the ridge the ball runs down are that world's own,
sampled at 2.5 units and baked at one. Over a sculpted hole the world's depth
is set back half a unit instead of to the far plane (`R.placeSoft`), so the
world's trees and rocks stand in front of the ball while a wrinkle of its
turf, which the smoother baked copy does not have, cannot bury it.

**A hole can be sculpted to its spot, and Across the Shell is** (v1.152.0).
Its ground is not drawn by anybody: it is a headland on the south coast of
the country on the turtle's back, read off that world's own geometry and
baked into the hole. Two tools do it. `tools/world-ground.mjs <hole>` loads
the world through the game and prints a height map of it (or writes a fine
grid with `--box … --step … --json`): that is how a spot is found — the
turtle's land turned out to be twenty-metre plateaus with cliffs to a sea at
150. `tools/bake-ground.mjs` then takes a placing (`--pin` a golf point to a
world point, `--yaw`, `--scale`, `--y0` for the height that is golf's zero),
resamples the grid into golf units, smooths the mesh's facets out, levels a
tee and a green (`--flat`), writes `js/tour-ground.js` and prints the
`place.at` for portals.js — an exact placing, which `backdrop.anchorFor`
uses as given instead of searching.

#### Inside the worlds

The owner, 2026-12-26: "Can you use assets from the worlds to create some more
long game maps? More Incorporated?" Five long holes laid by hand round one big
thing in a world. With Across the Shell and three river and lake holes,
and four more laid 2026-12-28 ("More cool world maps also"),
they form a thirteen-hole course, `inside` (portals.js → `INSIDE`, the menu
tile **Inside the Worlds**): a set course that is a tour in everything but the
deal (`course.set`). Each is in the tour's deal as well.

| Hole | The thing | The question |
| --- | --- | --- |
| Storm the Castle, par 4 | a castle with its gate open (remixed, below) | The flag is in the yard behind the low wall: pitch over it between the towers, or run one over the drawbridge and in at the gate, 2.4 wide. |
| Under the Long Necks, par 4 | a dinosaur across the line, 18 units tall (remixed, below) | The gap between its legs is 6 units wide and 6.7 high: a full driver goes under the belly, a leg stops it. |
| The Whale Road, par 5 | three humpbacks 10 units long, on a ring of 14 round the flag (remixed, below) | They swim at the height an iron flies (3.8 to 6.3 up) and one is in the way about a third of the time. |
| Off the Cake, par 4 | a cake 25 units high, a gingerbread village, a second cake (remixed, below) | The tee is on the top storey, 22 up. A drive falls 60 units into a street nine wide; then 25 over chocolate to a green 1.4 up, open in front, whipped cream behind. |
| Follow the Yellow Road, par 5 | a yellow brick road, poppies and the green city (remixed, below) | The mown grass follows the road's bends; cutting a corner is rough and poppies. A brook in front of the gate for the third. |
| Mill Meadow, par 4 | a water mill, a stone bridge, eight round-doored houses | Remixed (v1.608.0), 83 units: carry the mill stream with the drive, then a long one up a rough bank to a shelf green at the garden gates. |
| The Stone Kings, par 4 | a temple front 37 units wide with four seated kings (remixed, below) | The way between the middle kings is 6 units wide, the door 4.5 wide and 6.3 high. The stone is a backstop. |
| Mara Crossing, par 4 | a red cliff over the river the herd crosses (remixed, below) | A full driver clears the cliff and is on in one. A five iron to the rock in the river, and a pitch up, is the safe way. |
| Round the Galleon, par 5 | a ship 25 units long, right across the line (remixed, below) | Wide on the right, a lane past the bow on the left, or a full wood over her waist between the masts: a unit off and she stops it. |
| The Countdown, par 3 | six finned rockets 12 units tall, on their pads (remixed, below) | The tee is 15 units up. A full drive a little left of the flag meets the blue rocket for two thirds of its round, and nothing after the lift-off. |
| Queen's Gambit, par 4 | a rook seven units high that slides along its rank (remixed, below) | At rest on the line it stops even a full driver. Wait seven seconds, or play to the open side. |
| Under the Iron Tower, par 5 | the tower across the line, 53 units high (remixed, below) | The arch is 12 units wide and 6.7 high: a full wood goes under, a high one meets the iron. |

**How one is made.** `tools/world-plan.mjs <out> <world>` photographs a world
from above with its coordinates. The hole goes into `tools/world-holes.json`:
`tee` and `cup` in world units, `scale` (world units to one of golf's), `W`
the width sampled. `tools/world-hole.mjs <id>` samples the ground, bakes it to
`js/tour-ground.js` and draws the plan (`--map`); samples are cached, so only
the first bake is slow. Then `add({ … inside(id, …) })` in portals.js.

- `things`: what stands, as ground at the height it stands, so a ball lands on
  a wall or bounces off it. `open` finds them by an opening that wide in cells,
  `floor` by a level floor, `over` is how high counts. `overhead` leaves out
  what is only above you (the leaning stone), which a ray from the sky takes
  for ground. In the entry they are `things`; `backdrop.mjs → sculpt` leaves
  the world's own edges alone there.
- `trunks`: posts and trees, `low`, `stood` or `none`. `solidColour` finds
  things by colour where rays miss them (the zip's teeth).
- `wetWorld` and `wetColour`: water, drawn as a line or ring, or by colour,
  because most worlds paint theirs. For a transparent sheet like the Mara,
  `waterLevel` sets the surface in world coordinates. Submerged samples
  count as wet at that height.
- `smooth`, `flat`, `level`: the ground between.
- `bare`: the height of ground the rays miss (a plane drawn by a shader).
- In portals.js, `out` marks boxes out of bounds: a place a ball can reach and
  no club gets away from (beside the castle, under walls eleven high).
- In portals.js, `clear` takes the undergrowth out of a strip, drawn and
  hard, where a big fern would stand in the camera. `teePitch` (radians,
  0.46 is usual) looks flatter from the tee, so a tall thing is in the frame.
- The camera does not take a baked thing for a hill to look up at
  (render-camera.js → `bakedThing`), and on a long hole it never looks up
  higher than its own eye. Check the view from the landing spot with a real
  drive all the same: at the foot of Mara's far bank it was all sky.
- Beside a baked thing the follow seat comes in closer, to 0.6 of its distance,
  and rises `THING_LIFT` of it at most (render-camera.js, v1.586.0). It used to
  climb over the whole cake, and looked straight down with no flag. Put the
  ball where the test golfer's shots stop and look for the flag in the frame
  (`G3.render.pinScreen()`), on every hole, once the camera has settled.
- People and other small things can be baked as a ridge a unit high that
  nobody sees, but which pulls the ball: the promenade under the tower. Make
  it floor with `level`.
- **Stand on it, or look up at it.** A tee may be on top of a baked thing: three
  units from the edge, so the seat sees over it, and between what decorates the
  rim. On a stair, play straight down it, or its side wall hides the flag. Elsewhere a `teePitch` of 0.08 to 0.2 puts all of a tower in a phone's
  frame, where 0.3 cut it off at the first floor (v1.590.0).
- From the tee, the big thing has to be in the frame of a phone, 390 wide:
  Storm the Castle was played from a tee that showed no castle.
- In portals.js, `fair` is a fairway through rough and `deep` rough on a
  fairway; use them only where the world shows the difference. They are lies,
  not clearings (`pad.grown`): what grows there stays.
- `hole.turf` paints the green as real turf, at a lightness it keeps in a
  shadow. The forge's paint leans on the world's own colour, and in a castle's
  shade, on a tablecloth or on yellow grass that green could not be found.

**Finding the weak ones.** `tools/human-check.mjs world-<id> --rounds 6` on all
thirteen says more than looking (v1.582.0). An UNFINISHED round is a trap: half
of them at the castle ended beside a wall. More than a stroke over par is often
a blind approach, not a hard one: the galleon's flag stood behind the ship from
the safe side. Then ask three things of the course, after MacKenzie's
principles: is the approach seen, is there a second way round for a weaker
player, and is each hole unlike its neighbours? (There was one par three.)

**Remixed worlds** (v1.602.0). The owner on Mara Crossing, its cliff, bank and
green ringed in red: "This looks bad", and then "Perhaps we remix them instead
of reusing? They must have some cool assets". A world is made to be flown past:
up close its ground is a blur, and `sculpt` tears a cliff (it moves the top and
leaves the face). Its *models* hold up. So the country is the game's own
(Mara: `courses.redrock`, exported on `G3.authoring`), with no `PLACES` entry,
and the things are lifted out one at a time: a line in `LIST` in
`tools/bake-remix.mjs` runs the world's own builder and writes points and colours
to `js/remix/`; `hole.remix` stands them on the hole or runs them along
a path (`js/render-remix.js`, one draw an entry, and no second engine). Builders
that take their colour from a shader (zebra, the whales, the blue horse) come out
blank. Good and unused: the ship of `across-the-sea-of-ice`.

Storm the Castle is the second (v1.603.0), and mixes two worlds: the castle and
the four-armed giant of `plain-with-two-sides`, and mammoths from
`mammoth-midnight-sun` marching on it, on parkland. A builder can be changed on
the way out by handing it a drawing pen of your own (`castle` in `LIST`): the
gate is opened and the front wall lowered there. A building is solid through
`unseen` boxes written in its own metres (portals.js → `castleWalls`); mammoths
are not solid, so they are kept off the line of play. **Check the wall against
the clubs**: a full iron climbs 4 to 5 units, so nothing gets over a wall of 5.7.
`hole.seatRoom` is a box the camera stays in while the ball is in it
(render-camera.js → seatFor), or from the yard it looked at the outside of the
wall. A ball in front of a big thing sees less of it than you think: the towers
only showed from the tee once the castle was scaled to 0.58 and `pitch` was 0.08.
On a phone the tee must be low and within two units of its edge, or the bank
hides what is below it. The baked models keep Portals' licence (CC BY-NC-SA).

Follow the Yellow Road and Round the Galleon followed (v1.604.0). A whole
`build…` that wants a running world gets `lib.ctx(core)`, and `lib.join` takes
its meshes, tints them (many are pale because a shader colours them) and
*lightens* them: points in one `cell` become one, each way it faces kept, which
took the galleon from 41,000 faces to 12,000 and the city from 73,000 to 13,000
with nothing to see. Models are a file each (`js/remix/<name>.js`), fetched when
a hole first asks; `js/remix-data.js` is only the list. `hole.remix` also takes
`strew` (flowers in ovals, on rough only) and `road` (brick along a line, over a
fairway laid to follow it; no grass blades come up through it). The galleon is
sunk to y −2.1 because at −0.65 no club cleared her waist.

Queen's Gambit is the fifth (v1.605.0). The chessmen are baked white, and `hue`
gives each its side: it colours what is pale in a model and leaves gold and
black (so one draw a kind, both armies). `slide` hangs a model on a wall with a
`move` (`wall.of` names it), placed by the same `syncMovers` as every machine.
`board` lays dark squares over rough and fairway; a sheet over mown ground
needs a lift of 0.07 and a big polygon offset, or it breaks into scraps far off.
A pure red shows postfx's film grain as speckles, because its green and blue
are near nothing; the red side is a brick red (0xc4443a). A tee that looks *down* on a pattern must be high (5 units)
and a stride from a steep edge, or the lip hides it.

Under the Iron Tower is the sixth (v1.606.0). Its world keeps the tower as a list
of 4,931 beams (`towerMembers`): the finest are left out and the middling ones
thickened by half, or a phone shows a shimmer (20,000 faces). A leg is four boxes
stacked inwards, and the iron over an arch is boxes that follow its curve
(`towerWalls`). `jets` are fountains and `lamps` gas lamps, one draw or two each
for all of them. Orange against a deep blue sky goes violet between the two: keep
the zenith pale at sunset.

Mill Meadow is the seventh (v1.608.0): a village of eight round-doored houses
from three bakes, each under a grass mound of our own (`tools/bake-remix.mjs`;
keep its green dull, or it glows against the turf), and the mill, whose wheel has
`turn` (radians a second about its own axle). Two things cost time. An `inlay`
laid across the foot or brow of a sloping row takes one row's plane, so it tears
from the ground along a jagged strip of sand colour: end the fairway short of the
slope and start another past it. And the eye at the tee is only 0.45 above the
ground and 4 behind the ball, so a raised tee hides what lies below it (water 30
out from a tee 4.6 up was gone): to show a stream, keep the tee low (0.7) and the
water wide and near, 10 to 20 out.

Under the Long Necks is the eighth (v1.609.0), and the first to change its world:
Under the Leaning Stone lay on the one that was slowest to draw. The four poses
of the dinosaurs are made in `bake-remix.mjs` from the ford's own rig (`aRig`),
and `n` in the data is how far along the neck a point is, which `swaying` in
`render-remix.js` moves. Their hide was lit by its own shader there, so it came
out near black here and is baked twice as bright. `longWalls` builds the solid
part from the same pose. A ball beside a leg had the camera inside it:
`clearOfThings` (`render-camera.js`) brings the seat in, on every remixed hole,
until nothing tall with a `wall.of` stands between it and the ball.

The Stone Kings is the ninth (v1.610.0) and took over Flamingo Point. The whole
front is one bake of 35,000 faces: its kings at half a metre a cell, the bluff
round them at a metre and a half, and the two overlap, because a face across the
seam belongs to neither and left a slit of sky. The world's cliff runs on for
ever; `top` and `bend` round it off into a hill that stands by itself. `templeWalls`
is in the front's own metres, so a change of size is one number. The door is
open, the cup is inside it, and the end wall sends a hard shot back out.

The Whale Road is the tenth (v1.611.0) and took over Zip It. Its islands are Coral
Keys' own kind (`A.isles`), and `pod` (`render-remix.js`) swims a `ring` of
animals round a point: the body is bent to the circle in the shader and a wave
runs down it. The turn is `physics.wallBox`'s `orbit`, and `podWalls` puts four
boxes along each whale on that same turn, so a whale is solid where it is drawn.
`orbit.air` says the ring passes overhead: without it a ball lying under the
ring never counts as at rest. The dolphins off the tee are `bob`, and not solid. The
builders are the world's own secret, so the bake opens them (`lib.open`).

The Countdown is the eleventh (v1.613.0) and took over The Shadow Stair: its high
tee stays, on a cliff. `physics.launchAt` is the whole of a rocket's round (it
stands, lifts off, is gone, and comes up out of the pad), and both the walls
(`wall.launch`) and `launch` in `render-remix.js` read it, fire and smoke too.
The smoke shrinks to nothing round the eye, or a lift-off beside the ball is a
white picture. That is measured in view space: three gives a Lambert material no
`cameraPosition`, and it reads as nought without a word. **A bunker on a butte**
goes in the rough, not in the fairway: laid in both, the turf of one of them
grows through the sand. So does one laid with `inlay`: both are discs a hair over the
ground, and the fairway is drawn over the sand (the owner on Round the Galleon,
v1.634.1: "Broken bunker"). Six had it; tests.html asks every one now.

Off the Cake is the twelfth (v1.616.0) and the last hole that lay on a world's
own ground: only Across the Shell does now, so nothing calls `inside()` and
`tools/world-holes.json` is empty. The cake, the gingerbread and the chihuahua
are the bakery's, drawn with a pen of ours (`lib.pen`, `lib.sugar`); the canes,
lollipops and gumdrops are made in the bake, their stripes cut into the mesh so
they stay sharp. Each storey of the cake is a `butte` a hair under the icing,
and the turf on top a disc a hair over it. The lake is chocolate by
`water.syrup` (the SYRUP branch of `WATER_FS`): opaque, slow folds, a third of
the mirror. Brown `theme.water` alone came out grey, because pond water is
mostly sky.

**What to look out for.** The tee needs nine clear units behind it, or the
camera tips over and looks at its feet (`fitPitch`): the cake's first two tees
stood among the houses. **Play the default drive**, ten times and a few degrees
either side: the first yellow road started in its avenue of trees and a full
drive at the flag came back to the tee, which the bot, who finds the gap, never
said. Aim the tee shot past the thing, not at it, but keep
it in the picture. A world whose ground is moved in a shader (Heavy Things on
a Sheet) cannot be sampled this way.

**A thing that moves is sampled where it is at u 0.5** (`forge-sample.mjs`), so
its `PLACES` entry must say `u: 0.5` too. Zip It said 0.3: the slider was drawn
26 units nearer the tee than the solid one, and a ball could lie inside it, all
black (fixed in v1.605.1).

A placed hole whose world's ground moves is given an `at` too, with no
baked ground: The Maelstrom (v1.221.2). The search casts a ray down at the
moment it runs, and over the whirlpool the boot found the sea three units
under the flight while every re-anchor after it found the funnel nineteen
under, so the deck sank thirteen units into the black the first time the
view was rebuilt (the owner: "when I move camera it's weird"). Its `at` is
the boot's own placing, read off `G3.backdrop.debug().anchor` — which
gives `turn`, `sx` and `sz` for this since then: golf's origin is the
anchor less the seat (`sx`, `sz`, times `scale`) turned by `turn`.

In the hole that ground is one `rough` pad carrying a `grid` field term
(`physics.fieldAt`: bilinear, the cell's own slope, the edge carried on
level), with the fairway and green as square inlays carrying the *same*
term, so every strip lies on the hills exactly. The pad and the sea under it
are marked `ghost`: with the live world on screen they are put away
(`render.js`, `R.ghosts`) and the ball rolls on what looks like — and
measures as — the world's own country, with only a tee, mown strips and a
green laid over it. Without the world the same pad is drawn, so the fallback
has the same hills. `place.u` on such a hole is only the world's clock: the
turtle's sun sets as its flight goes on, and 0.12 is daylight.

**A hole can have its own flight written out** (`hole.flight`, v1.551.0,
flyover.js → `flown`): a list of `[seconds, eye x, y, z, look x, y, z]` in the
hole's units, cut and wiped to the seat on the last. Across the Shell's starts
four hundred units out, because the turtle is only seen to be one from there,
and comes in over the sea to the flag and back down the hole. It is only flown
while the live world is up; without it the hole gets the tour's sweep.
**A world's river is a hazard** where the ground's `wet` cells say so
(`marks`). The turtle's rivers are paint in the seams of its shell, read from
the green of its ground's map, so the cells came from that map; and the one
river the groomed fairway fills is painted out of it (`hole.dry`,
backdrop.mjs → `dryOut`), so whatever looks like water is water.

**Without it the hole is still a hole.** Until the world has built — a second
or two — and for good on a phone, with "Live worlds: off" in the picker
(`render.setLive`, remembered; `&live=0|1` for a session) or where a second
WebGL context cannot be had, the hole stands under its own theme's sky
(`portals.js → THEMES`) with a simple stand-in set piece in this game's own
three.js (`worlds.js → SCENES`).

**A world can cost far more than its neighbours**, in pixels and not in
draws: Three Shadows Each took almost four times as long a frame as the others
in software. `backdrop.mjs → QUICKER` rewrites such a shader's text before it is
compiled, only to skip work that shows nowhere, since the vendored files are
not edited. SwiftShader runs a discarded pixel to its end, so a skip does not
show in a headless timing: count the pixels skipped instead (58% of that
world's shadow strips, which cover the screen about ten times over).

**Measuring one**: `node tools/portal-check.mjs` plays every hole with the
caddie and sweeps the tee for aces; `tools/portal-shot.mjs` traces one shot.
`tests.html` holds each to a tee and a cup on level ground, a world of its
own, a bot that holes out within two of par, and the deal to its shape;
`shader-tests.html` builds every stand-in. The live worlds are another
renderer and are looked at, not asserted: `?world=<id>&live=1`, and
`G3.backdrop.debug()` in the console says where the hole landed.

### Live worlds are on at the start of every visit

They were a desktop's default only, and the owner's phone — which runs the
game at sixty frames — showed the stand-in scenery (v1.155.0). Since v1.186.1
every page load starts with them on, whatever the device and whatever was
chosen last time: `render.js → liveWanted` is yes unless the switch in
Settings or the frame-rate net has said no *this visit*. What protects a weak
machine is measured: `stepPlace` steps the world's resolution down while the
frame rate is poor, and switches live worlds off for the visit (with a toast,
`g3-live-off`) if that is not enough. Nothing is kept in localStorage for it;
the old `golf3d.live` and `golf3d.worldBuilding` keys are cleared at load.
`?live=0|1` overrides all of it.

### The wait for a world

A world takes a moment to build. The hole used to come up at once on its
stand-in scenery and the world popped in behind it mid-intro (the owner:
"the loading is a bit off"). Now the screen that closes between two worlds
stays closed until the world is being drawn, with a plate that says where
you are going, and opens on the finished picture (`game.js → holdForWorld`);
the intro flyover waits behind it. It opens at once for a world already
built or with live worlds off, and after twenty seconds or a failed build it
opens on the stand-in and says so. While a hole is played the next world's
files are fetched (`backdrop.fetch`), so the next wait is the build alone.

**And the build starts at the sink** (v1.162.0). A moment after the ball
drops (`DIVE.PREPARE_AFTER`) the next world is built behind the celebration
(`game.js → prepareNext`, `backdrop.prepare`): kept aside, never drawn, and
swapped in at once when the next hole asks for it (`want` → `takeSpare`);
anything else asked for throws it away. The engine is made `hold`, which
lets a build hold the page as long as it likes; that is right behind a
closed portal and wrong with a hole on screen, so `backdrop.mjs` replaces
the engine's `_budget` on its instance: six milliseconds a frame while a
world is built ahead (`early`), unlimited again the moment anything is
`want`ed. Peak memory is unchanged — a world was always built while the last
still stood — it is only held longer. A world swapped in like that is built
but not drawn, so the portal still waits for its first frames, without the
plate (`curtain.built`, `.portal-wipe.quiet`). Before v1.162.0 the plate
never showed between two holes at all: the wipe kept its `closing` class
while it held, and only `holding` shows the plate.

**Earlier still, and with a bar that fills** (v1.163.0; the owner: "show
progress… it's also very slow"). Three moves:

- *During the demo.* `startDemo` deals the next tour ahead (`warmTour`,
  `nextJourney`) and builds its first world aside in slices; Start
  (`leaveDemo` → `newJourney`) takes that deal, so the first hole opens on a
  world already built or part way there. Leaving the demo any other way drops
  the deal and the world (`backdrop.drop`). A hole with no world no longer
  throws a spare away (`want(null)`), nor turns its slices off.
- *During a hole.* `prepareAhead` builds the next world once the hole has
  been open `DIVE.PREPARE_AHEAD` seconds, at a quiet moment (aiming, no
  flyover, the current world drawn). `prepareNext` at the sink is the
  fallback; the files are fetched 1.5 s in rather than 4.
- *The bar.* The engine names each step of a build (`perf.setPhase`:
  fetch, leaf, build, compile, warm) but not how far through it is, so
  `backdrop.progress(id)` estimates: each step is given what it took on this
  device last time (that world's own record, else the device's running
  average, in `localStorage` `golf3d.worldTimes`), and a step still running
  creeps towards its end without passing it. `curtainBar` shows it with the
  step's name and a percentage, never moving backwards, filled by `scaleX`
  so the compositor can draw it while the build holds the page's thread.

**And out of the way of a stroke** (v1.168.4; the owner: "freezes after a
couple of portal levels… it came back after perhaps 10 s"). Two faults, and
one throttle:

- *A restart un-sliced the build.* `want` turned the slices off for any
  world asked for, and a hole restarted (or the live switch flicked) asks
  again for the world it already has — so a next world half built aside
  finished at full speed, holding the page for seconds mid-hole. `want` now
  leaves the slices alone when the world asked for is the current one.
- *A place held a dead world.* `place.hide`'s list of objects was cached on
  the place, which outlives its world, so the thrown-away world's whole scene
  stayed in memory until that place came round again. It is kept on the
  world now (`W.hid`).
- *Held while the player is busy.* game.js calls `backdrop.hold()` every
  frame: true while a finger is on the glass (a stroke, the view, the swing
  card — a lost release counts for 4 s at most), a swing gate is running, or
  the ball is moving. A held build gets no frames at all: backdrop wraps the
  engine's `_tick` so its waiters are not released, and the build stands
  mid-step until the next free frame. Only a build aside is held, never one
  somebody waits for behind the portal. A slice is 4 ms on a touch screen
  rather than 6. `backdrop.stats()` reports the world renderer's geometries,
  textures and programs, for a driver watching memory across a tour.

### The paper card

A finished hole and a finished round are written on a club's scorecard: paper,
printer's ink, and the scores pencilled in (`.paper` in style.css). The owner
picked it from three mock-ups (2026-12-22) and drew its limits: "Not everything
need to be in that style 100%", the top row stays see-through "so you can see
the beautiful landscape", and "the scorecard it self was great all in". So:

- **All in**: the hole's card (`#hole-score` in the banner, `drawHoleScore`) and
  the round's (`#scorecard`). A score is ringed under par and boxed over it,
  twice for two or more (`scoreMark`). The hole's card shows the nine it is in.
  The round's card fits one phone screen without scrolling, down to 360 by 640
  (the owner, 2026-12-30: "Make this fit on mobile?"): nine holes or more get
  `.nine` and tighter rows. Eighteen scrolls.
- **A light touch**: the stroke card has the paper and one pencilled word, the
  grade. Its bars are solid, thick, framed at full length and start in one
  column, because the mock-up's pencil strokes were "a bit hard to read". Its stock
  is 74% solid so the course shows through (the owner, 2026-12-23), and its
  ink is darker to make up for it.
- **Not at all**: anything over the course while you aim, and the main menu, the
  Pro Shop and Settings. The owner saw the menu in three degrees of paper and
  chose to leave it as it is (2026-12-22).

`cardKind` puts the kind of game on the card as `data-card`, and each prints its
own: green ink for real clubs, blue for the long game, a yellow ticket for mini
golf, chalk on a night card for the Multiverse. A new colour goes in those four
blocks of variables, never at the site it is used. The two faces (Covered By
Your Grace, Oleo Script) load with the others; the pencil has no å, ä or ö, so
course names are always in the printed one.

### The victory lap

Once a ball drops the seat behind it has nothing left to show, so the camera
lets go of it and goes round the cup while the score is up (the owner,
v1.170.0: "a bit slower and a bigger arc, showing a bit more of the
surrounding views, like a victory lap"). Every hole on every course, not just
the tour; not a ball picked up, and not the demo, which has its own orbit
(`game.js → holeComplete` → `render.js → startLap`, `lapCamera`, `C.LAP`). It
backs out and up to a circle sized off the hole's length and turns round the
flag, easing towards its pose rather than writing it, so it starts from
wherever the camera was — the seat, or the ace replay's cup camera — with no
hand-off to write. Two things keep it out of the scenery: the ground under it
(`physics.surfaceTop`, as everywhere), and a ray from over the cup out to
where it wants to be, a few times a second, that draws it in in front of a
windmill, a castle or a cliff and lets it back out slowly once past — solid
meshes only (`solid`): a raycaster gives `Points` a unit of thickness, and a
world's bubbles under a hidden parent held the first version a yard off the
cup. `C.HOLE_END.SHOW` was lengthened to give it time. It keeps turning until
`buildHole` clears `R.lap`, or the dive takes over.

### Down the cup

Between two worlds the cup is the portal (the owner's idea, v1.162.0). Once a
hole is holed the score is shown for `C.HOLE_END.SHOW` and the game goes on by
itself — there is no Next button since v1.166.0, and a tap on the score or
Enter skips the wait (`game.js → tickHoleEnd`). Then the flag goes off like a rocket on a trail
of sparks, and the camera carries on out of the victory lap: round the cup at
the lap's own pace and `SWEEP` further, up over it by `RISE` and spiralling
down into it (`render.js → startDive`, `diveCamera`, `C.DIVE`), each part eased
so it leaves at the speed the lap was going and is falling fastest as it goes
in. It looks just past the cup's axis on the far side, so the last look is
never exactly straight down and the picture turns with the spiral instead of
flicking round. The plunge reaches the rim (`RIM_AT`, `RIM_Y` over it) with the
cup's black hole filling the picture, and only then does the wipe on to the
next sky start closing (`PORTAL_AT`, `throughPortal`'s `dive`): the camera
goes on `INTO` the hole at the speed it arrived with, easing to rest, with the
black-hole disc kept just below it so the view is never the underside of the
green, and the next sky opens out of that dark (v1.176.1 — before, the wipe
began while the camera was still metres up, and the owner wanted it "further
down into the hole before the transition starts"). The pose holds until the
next hole is built (`buildHole` clears `R.dive`). It runs whenever the hole
is over (`phase === 'holed'`, a picked-up ball included — then with no lap
to carry on from, so it starts from standing); reduced motion gets neither
the dive nor the wipe.

Since v1.261.0 the full-screen transition in `postfx.js` (`portalStyle`) varies
between holes via a non-repeating shuffled deck (`game.js → nextPortalStyle`),
with matching audio cues (`audio.js → warpIn`/`warpOpen`): **Black Hole
Vortex**, **Hyperspace** (cobalt cloud tunnel and white-cyan starlight streaks),
**Warp Speed** (dark starfield, prismatic cyan/gold/violet streaks and a
horizontal anamorphic flash), and **Wormhole Slipstream** (swaying 3D ringed
tunnel). All four run off a portal-local clock (`portalTime`, reset per jump)
with constant angular rates and pure analytic harmonic clouds / integer-sector
polar streaks — replacing the old Cartesian lattice noise (`pp * 3.2`) and
radius-dependent `time * f(pr)` winding that turned into sharp square grid
blocks on mobile GPUs and concentric Moiré rings on long sessions.

### The picker: everything side by side

One page (v1.153.0). On top, three ways to be dealt a round: **Play the
World Tour** across the width, **Showcase** and **Challenge** side by side
under it (since v1.189.0 the showcase is three buttons in a row — every kind,
mini golf, the long game — and Challenge and Surprise me share the row under). Then one row of tabs that files everything there is: **Worlds**
first — every tour hole as a small sky over its own ground, playable by
itself, with its stars or the word *new* — then the four kinds of drawn
course and the draw (`game.js → drawMenu`, `drawHome`, `WORLDS_GROUP`). It
opens on Worlds unless a drawn course is in play or on offer. For two
versions the tour was a front page and the courses a second page behind a
door; the owner wanted "the new and old style maps next to each other".

**In groups** (v1.271.0, on feedback that the page needed "structure and
grouping to be clear what the different options mean"): a line under the
title points a first-timer at the Multiverse and How to play; then *Start
playing* (the two doors and, straight after Endless, the three showcases),
*Something different* (Challenge, Surprise me), *Choose a course or hole* (the
tabs), and last *Stars and rewards* — the Pro Shop and Achievements as two
small quiet plates side by side, moved down from the top on the owner's ask
to make them less prominent. Each group is a brass caps heading
(`.menu-sec`) with one plain line under it. On a phone the tiles stay compact
(the owner liked it compact): three, then two, each with a few words
(`.sh-short`) in place of its full line (`.sh-sub`, desktop only). The six
tiles of *Something different* are flatter still there: the icon on the left
and 46 px tall, on the owner's ask.

It opens on **Everything** (v1.154.0): one grid in which a tour hole and a
six-hole course are the same card — a sky over its ground, a tag in its
kind's colour, a name, its stars — dealt alternately and each played with one
press (`game.js → drawGrid`, `ALL_GROUP`). The owner wanted the two "both
equally pickable"; a tab apiece still made one of them the default and the
other a detour. The kind tabs remain for the hole-by-hole view of a course.

**And it is a level select** (v1.155.0). Every tab is the same grid of the
same card — a first-hole plan or a view of the real club, a tag, the name,
three pips for its stars — and pressing a card opens that card's page
(`drawDetail`): what it is, holes/par/best/stars, one large **Play**, and
every hole as a plan to start on. Two presses for anything, worlds and
courses alike; the detailed list the kind tabs used to show is gone, and so
is the fifth way of doing things it was. **Surprise me** is the third
featured button beside Showcase and Challenge, and what it draws from is
behind the ⚙ in the corner of its own tile, not a tab or a link on the start page. The tabs are one row of named chips
that scrolls sideways on a phone. A bar under the title is every star there
is; *Keep playing* is pinned to the bottom.

**Long course previews.** The Long game and Everything grids lazy-load
352 × 220 WebPs so scrolling needs no club terrain. The course page always
uses live plans. If an image fails, a real course falls back to its flag
and a made-up course draws its plan when it comes into view.

Run `node golf3d/tools/bake-course-cards.mjs` after editing a made-up
course's first hole or the map renderer. Use `--real` after updating the
[share pictures](#share-links). This crops each club or back nine's render
to leave out the title plate. Check the framing in the grid and adjust
`crops` in the tool for views that need a different focal point.

For a different camera altogether, save a 16:10 still from `turntable.html`
as `tools/course-views/<course-id>.jpg` without a title. The same `--real`
command uses the whole still for that card and leaves the share picture alone.
Add `--check` to compare bytes without writing. Use the same browser build for
that check because canvas rendering and WebP encoding can vary.

Falsterbo's two stills use `turntable.html?tile=560&ratio=0.625&views=eye&ground=1`
with these camera settings (holes counted within the nine).

| Course | Hole | Weather | Eye | At |
| --- | --- | --- | --- | --- |
| `falsterbo` | 7 | clear | 110,3,109 | 103,0.6,106 |
| `falsterbo-back` | 5 | golden | 142,4.5,148 | 147,1.2,139 |

## The forge: new tour holes made by a tool, and rated in dev mode

The owner's ask (v1.210.0): a technique for making holes from Portals
worlds in bulk, a dev mode where the unapproved ones live, played through
in order with a quick form after each, and the answers saved in the browser
and exported, so the technique can be adjusted from them batch by batch.
GitHub Pages is static, so nothing is sent anywhere: the verdicts stay in
`localStorage` until **Copy feedback** puts them on the clipboard to paste
into a Claude chat.

**The technique: fit the world's shape** (the owner's choice over placing a mini
hole in each world). `tools/forge.mjs`:

1. **Sample** (`tools/forge-sample.mjs`). Each world is loaded through the
   game in headless Chromium, by borrowing the `carnival` tour hole's page
   and swapping its world with a request intercept, so nothing on disk
   changes. The world's scale comes from `backdrop.mjs → autoScale`'s rule
   (how fast and how high its flight goes). Then the ground is read over a
   rectangle of the hole's own units ahead of the flight: five points along
   it and three headings at each (straight on, and half a radian either
   side), from one render of the patch (see **Speed** below; it keeps the
   rules of `G3.backdrop.groundAt`, which used to be called per cell). Each patch is also drawn
   from straight above, orthographic, and its depth read back: `stood` is
   the height of whatever stands on each cell (see **Clutter** below).
2. **Choose.** Each patch is baked into golf units (`recipe.smooth` passes
   of a 3×3 blur). It is turned down if it has holes in the ground, relief
   outside `reliefMin`–`reliefMax`, any cell steeper than `maxSlope`, or a
   flight less than two units over the tee. Of the rest, the patch with
   relief nearest `recipe.relief` wins.
3. **Pin.** The tee is levelled at the near end. Every cup site in the far
   part of the patch is levelled into a green, built with
   `G3.forge.holeOf` (the same code the game builds it with) and played: the
   bot must hole out in three. A narrowed `G3.lab.sweep` gives the ace
   share, and the site nearest `recipe.ace` wins, with a straight drop
   counting against it. A site whose line from the tee has clutter on it is
   never tried. Between equal sites the one nearer the middle wins: batch 1
   had no tie-break, so wherever no site could be aced the first one tried
   won, which was the far left edge, on six maps of ten.
4. **Vet.** Tee shots over every line, weight and club, then a try at
   playing out of every spot a ball came to rest. A map where a ball never
   stops, or with a spot no shot leaves, is thrown out and the next patch
   tried. That check was added after batch 1's first steep map
   (comet-over-the-lake-town) had balls balanced on the patch's edge;
   it was dropped, and cloudburst-local was dropped after a look (its ground was a train's
   roof), so batch 1 shipped as ten maps from 48 worlds tried.
5. The batch's maps lean off the recipe on purpose: four lengths × three
   reliefs (`LEAN`). Each map records the settings it was made with (`gen`)
   and its numbers (`metrics`), so a verdict can be read against a setting.
   Since batch 2 that includes `gen.clutter`, the count of cells with
   something on them off the line.

**Clutter** (added while batch 1 was being played). The ball hits nothing of
a world's; whatever stands on the hole is drawn there and rolled through.
Batch 1 showed both ways a forged hole gets that wrong, and the ground probe
could see neither:

- **b1-10's rods** are small separate meshes, and `groundAt` skips anything
  small or instanced, deliberately, so that a lantern is not taken for
  ground. `forge-sample.mjs` now draws the world from straight above over
  each patch (an orthographic camera `CEIL` = 5 units over its highest
  ground, so a canopy higher than that hides nothing) and reads the depth
  back. It needs the world's scene and renderer, which `backdrop.mjs` keeps
  to itself, so the sampler's page is served a copy of `backdrop.mjs` that
  hands them over (a request intercept again; nothing on disk changes).
  A cell counts if something stands `recipe.stand` (0.15) over the ground.
- **b1-07's "planks"** are the fishing beach's log rollers, laid down the
  launch lane in the same mesh as the sand (`glass-painted-fleet.js`, "log
  rollers down the launch lanes"). They are not raycast misses: they are
  part of a mesh big enough to be ground, so the probe read them as ground,
  the bake blurred them away and the sculpt pressed only their tops. They
  come out of the raw sample as bumps far sharper than land: a cell counts
  if its raw height stands `recipe.bump` (0.1) off its own two-pass
  smoothing. Natural ground keeps within a few hundredths (the 95th
  percentile is 0.002 to 0.04 over four batch-1 patches); the rollers
  stand 0.1 to 0.34 off it.

A patch more than half covered is under a ceiling, not cluttered. b1-06
is played under the water of Fireworks Under the Wash, whose surface stood
over 471 of its 476 cells. Such a patch is marked `gen.covered` and judged
on its bumps alone: whatever stands under a ceiling cannot be seen from
above.

`pin` then turns down any cup whose line from the tee has a counted cell
within `recipe.lane` (1.5) of it, or within the tee's pad or the green.
Run over batch 1's own patches and lines, the rule would have turned down
six of ten: b1-10 (26 cells of rods on the line), b1-07 (12 of rollers,
9 of other things standing), b1-01 (34 of trees), b1-02 (56), b1-08 (2)
and b1-05 (one bump). b1-03, b1-04 and b1-09 were clear, and b1-06 is
covered. That is stricter than the owner's
play may bear out: where a turned-down map is rated well with no `clip`,
loosen `stand`, `lane` or `bump` rather than keep the rule.

**Speed.** A world used to take four minutes, nearly all of it the ground:
`groundAt` once per cell, a raycast against meshes with no spatial index, for
fifteen patches of 1,100 to 3,000 cells (storm-savanna at batch 1's recipe:
234 s of ground, 8 s of `stood`, 6 s to load). What changed, in the order it
paid:

- **The ground is one render per patch** (`forge-sample.mjs → rendered`):
  the world drawn from straight above, orthographic, each fragment writing
  its world height to a float target, the depth test keeping the nearest.
  `groundUnder`'s rules are kept by what is drawn and what is discarded:
  only meshes that are not skinned, instanced, hidden, `BackSide`,
  depth-less transparent or under 30 in bounding radius; faces as the ray
  finds them (front only, or both for `DoubleSide`), a back face or one whose
  normal points less than 0.3 up discarded, so what is under it shows, as the
  ray `continue`s; the camera at the flight's height, where the ray starts.
  It is drawn nine pixels a cell and the cell read off the middle one: at
  one pixel a cell the rasteriser's snapping of vertices to its sub-pixel
  grid tilted a slope's heights by about 2% of a cell against the ray's, and
  put a box's rim on the wrong side of a cell, which was enough to move a cup
  between two near-equal sites. Under a second a world instead of minutes.
  `--ground both` checks it cell by cell against the raycast: at nine pixels
  all but one or two cells a patch agree within 0.002 golf units, the worst
  0.006. `--ground ray` is the old way.
- **The samples are kept on disk** (`~/.cache/loft-links-forge`, outside the
  repo; `--cache <dir>`, `--no-cache`). Only `W`, `L`, `back`, `d`, `ahead`
  and `scaleK` change what is sampled, so each world is sampled once at the
  longest `L` any lean asks for and cropped to each lean's, under a key of
  those numbers and the source of `backdrop.mjs` and `forge-sample.mjs`. A
  second batch, or a recipe move, starts no browser for a world seen before.
  The ground crops cleanly; `stood` does not, since its camera sits `CEIL`
  over the highest ground of the patch it is shown, and Flinching Forest's
  patch at 70 reaches a rise 21 units over its patch at 42: the canopy
  counted, the patch read as covered and its 268 out-of-bounds trees went.
  So `stood` is drawn once for each length a lean can ask for (`crops`),
  each as it would be on its own, and a shorter one whose highest and lowest
  ground are a longer one's is cut from that.
- **The pinning and vetting run on worker threads** (`forge.mjs` run as a
  worker loads the game's modules itself), one per core less one
  (`--threads`). Those simulated shots are most of a world's time now.
- **A batch comes out the same however fast its worlds go.** Three worlds
  are worked at once but committed in the pool's order, and a map's lean is
  the next one the batch needs when its world's turn comes, as if they were
  done one at a time. A world started early takes the lean it would get if
  every world still in hand before it failed, which most do; when one makes a
  map instead, it is done again on the right lean. Until this, the lean was
  taken when a world *started*, so it depended on which world finished first:
  a cached run made a different batch from the same samples, and the leans
  were not covered (batch 2 on disk has lean 0 twice, b2-01 and b2-02).

**Same maps.** Nine of batch 2's worlds, each forged alone by the new code on
its map's own lean (`--recipe` scaling `L` and `relief` so that lean 0 is
it), came back with the same patch, anchor, tee, cup, par, metrics and
water as `js/forge-maps.js`, the grids within 0.003; two had one
out-of-bounds cell more or fewer, a cell at the `stand` line, since `stood`
is measured off the ground's height. At batch 1's recipe, before the change
to nine pixels, fourteen worlds forged by old and new code made the same
maps.

**The time now.** Batch 2's own command (`--first` its six, `--skip` its
three) made twelve maps from 56 worlds in 15¾ minutes from nothing, where
batch 2 took about two hours, and in 2¾ minutes again from the cache; the
two runs made the same twelve. Against `js/forge-maps.js`, the worlds that
came on the same lean made the same maps; the others were dealt other leans
(the old order was a race), and one world passed over there,
wind-draws-the-namib, made a map on the lean it gets now. At batch 1's
recipe a dry batch of twelve went from about two hours (estimated, 85 worlds
at four minutes, three at a time) to 18–19½ minutes, and four from the
cache. Of what is left, about two thirds of the browser's time is each
world's own build and a fifth `stood`; the shots are most of a cached run.
Loading less was measured and did not pay: blocking fonts, analytics
and every other host, the lowest quality tier and `G3.backdrop.hurry()` each
moved a world's load (4 to 10 s alone, about 20 with three pages on four
cores) by less than the noise between runs.

```sh
python3 -m http.server 8899                                # repo root
node golf3d/tools/forge.mjs --batch 2                      # 12 maps → js/forge-maps.js
node golf3d/tools/forge.mjs --batch 2 --recipe '{"relief":1.2,"smooth":3}'
node golf3d/tools/forge.mjs --batch 2 --keep b2-01,b2-04   # keep these, forge the rest
node golf3d/tools/forge.mjs --batch 3 --first a,b --skip c,d   # these worlds first; never those
node golf3d/tools/forge.mjs --batch 4 --with /tmp/fix.js:b3-02 --keep b3-09,b3-10 --count 14   # a fix first, two carried over last
node golf3d/tools/forge.mjs --batch 2 --count 2 --out /tmp/try.js   # a dry run
node golf3d/tools/forge-sample.mjs hill-of-round-doors     # one world's patches
node golf3d/tools/forge-sample.mjs still-on-the-sprue --u 0.35 --turn -0.5 --d 0.5 --map   # what stands on one
node golf3d/tools/forge-sample.mjs storm-savanna --d 0.5 --ground both    # the render against the raycast
```

**Batch 2: the recipe after batch 1's verdicts** (v1.214.0). Batch 1 came
back one keep, six "keep if fixed" and three drops, and every one of the ten
was rated difficulty 1. Nine said `short`, eight `flat`, and the notes said the
same thing five times over: "great potential for long game", "have some
hazard so it's some kind of challenge / strategy", "the sprites of the sides
could be out of bounds". The keep (b1-03, Storm over the Savanna) had the
most relief of the batch (2.36) and the drops were the flattest (b1-04
0.07 slope, b1-08). So:

- **Long-game holes.** `long: true`: the full bag, par by length (`parFor`:
  under 28 units a three, under 60 a four), a six-unit green. `L` 24 → 56 and
  `W` 16 → 24, sampled a unit apart instead of half (so a patch costs what it
  did). `relief` 1.6 → 3, `reliefMin` 0.5 → 1.2, `reliefMax` 4.5 → 8. A long
  cup is chosen for the perfect bot one under par and for `risk`, not for
  an ace share.
- **Hazards.** `pond` (0.08): the lowest part of the patch, off the tee and
  the green, is flooded at one level (`ponds()`), and only when there is a
  hollow lower than the tee to flood. `outs`: whatever of the world's stands
  on the hole is out of bounds where a ball *stops* (`hole.outGrid`,
  `physics.outCell`): it may be flown or rolled across, as a white stake
  may, but a ball resting in a trunk is played again. `risk` (0.25): the
  share of tee shots fanned ±30° round the line that should end wet or out.
  On a long hole the line itself may cross the world's things (it is flown
  over them); the tee and the green must be clear.
- **The tee moves.** It was always at the patch's origin, the point ahead of
  the flight; Sea of Wax had a hull standing there on every patch. Now it is
  the first clear spot across the near end.
- **`turnCost`** (0.6 a radian): both batch-1 `camera` complaints were on
  turned patches, so a patch off the flight's heading pays for it.
- **`smoothHard`** (8): a world whose every patch is too steep at two passes
  is baked once more at eight before it is passed over (Sea of Wax, rated
  "bumpy … great potential").
- `bump` 0.1 → 0.4 because it is in raw units and scales with `d`².

The six "keep if fixed" worlds were forged first (`--first`) and the three
drops never again (`--skip`): flinching-forest, sea-sets-in-shade and
the-fire-comes-round came back as long holes; wind-draws-the-namib,
fireworks-under-the-wash and glass-painted-fleet found no patch steep enough
and smooth enough at that length. A pond is drawn to its waterline on the
grid, not as the box a drawn hole's water is (`render.js → addPondOnGrid`).

Batch 2 took 62 worlds for 12 maps (about two hours on this box, most of it
the browser): the long patch is much pickier than the short one, nearly
every world turned down for slope or for too little relief. Four of twelve
came back with a pond and ten with the world's things out; the share of tee
shots in trouble ran from 3% (Ahead of the Fire, Red Sails) to 42% (the
forest). Red Sails at Sunrise is played on the world's own sea surface,
which the owner should rule on.

The `b1-03` lines below were run while batch 1 was `js/forge-maps.js`; to
run them now, `--from` that file out of git (`git show d4fd537:golf3d/js/forge-maps.js`).

**Finishing by hand** (`tools/forge-finish.mjs`, the owner: "there is going
to have to be some manual work and looping based on my feedback, but the
more tools you build to make that loop efficient is good"). The forge gets a
hole most of the way; what a verdict asks for after that is nearly always a
move of the tee, the cup or the water. This does those moves on a forged
map's own grid, levels the new green into it, floods the hollows to a
level, measures the result as the forge does (the bot five times, the ace
share from the tee, the share of tee shots wet or out, the vet), prints a
plan of it, and with `--tour <id>` writes the grid into `tour-ground.js` and
prints the `PLACES` entry and the pads for `portals.js`. No browser: a few
seconds a try, so a cup can be walked round a slope until the numbers are
right. The Rain Pond was made with it:

```sh
node golf3d/tools/forge-finish.mjs b1-03 --map                       # as forged: bot 1, the cup on the basin floor
node golf3d/tools/forge-finish.mjs b1-03 --cup -4,15 --pond 0.5 --green 1.5   # 31% of tee shots wet
node golf3d/tools/forge-finish.mjs b1-03 --cup -4,15 --pond 0.5 --green 1.5 --tour savanna
node golf3d/tools/forge-finish.mjs b2-04 --from js/forge-maps.js --pond auto
```

**Round two of finishing** (v1.216.0, while the owner rated batch 2). The
three batch-1 worlds batch 2 could not forge, and b1-09's "wrong spot?",
were done by hand and added to the end of the batch (b2-13 to b2-16), so
nothing already rated moved. What it took, now in the tools:

- **`us` in the recipe** (`--recipe '{"us":[0.5]}'`): only those points along
  the flight. Ahead of the Fire was forged at 0.65, in the planet's night;
  at 0.5 the fire lights it (b2-16).
- **`--dig x,z,r,depth[;…]`**: a cosine basin pressed into flat ground and
  flooded, for a world with no hollow (the Namib's pan, b2-13). Keep it
  shallow: the world is pressed to the grid only at its mesh's vertices, and
  a coarse floor has few inside a basin, so a deep dig is a bowl the ball
  rolls into on sand that looks flat. Half a unit is about the most that
  reads; `forge-sculpt.mjs` says how far it parted.
- **`--box x0,z0,x1,z1`**: flood only inside it, so a pond is kept off a
  hollow by the tee; a box edge across low ground draws as a ruled shore,
  so put the edges where the ground rises.
- **`--out-box …`**: cells out of bounds by hand, for something the forge
  read as ground and the sculpt could not press (b2-07's quay).
- **`--palette '{…}'`**: colours over the forge's stand-in (`m.palette`,
  forge.js → `themeFor`), seen whenever the world is off. b2-16's is the
  fire's: night sky, peat-dark ground, water turned to lava.
- **A finished map's key** (forge.js → `keyFor`) also hashes its water, outs
  and green, since a pond added by hand changes nothing the key looked at
  before; maps without `finished` keep their keys.

**Does the world follow the grid?** (`tools/forge-sculpt.mjs`, for `clip`
and b1-02's "the ground doesn't follow the geometry"). It loads each map
live and reads the world's drawn ground back at every cell of the grid the
ball rolls on. Batch 2 runs a median of about 0.01 golf units and a 90th
percentile of 0.04; Sea of Wax is 0.008 / 0.043 / 0.12 at worst, so on its
batch-2 grid what is seen is what is played. Two faults it found: b2-07 had
a quay standing 4.5 units over the played ground down one side, with the
green against it (made out of bounds, the cup moved); and a 1.2-unit dig
on b2-13 did not show in the world at all (dug again at 0.45). The ray
starts three units over the hole's top, because from higher it meets a
canopy (b2-12's bamboo read 11 units off).

```sh
node golf3d/tools/forge-sculpt.mjs all                 # the batch: median / 90% / worst
node golf3d/tools/forge-sculpt.mjs b2-07 --map         # . close, o within 0.2, + world above, - below
node golf3d/tools/forge-finish.mjs b2-13 --dig "2,15,6.5,0.45;-4.5,26,4,0.45" --write
```

**Where the flag is.** Nothing is painted on a sculpted hole with its world
on screen (since batch 4 the forge's maps are, `paint`: see below), and a flagstick forty units off in a busy world is a hair (batch
1: `edges` twice, and "show where the flag is by some means"). On those holes
a brass tag stands over the flag with the distance on it, and waits at the
screen's edge pointing when the flag is out of view (`game.js →
syncPinTag`, `render.pinScreen`). Close to the flag, with it in view, the
tag goes. A long-game hole (`G3.longHole`) has it too, since v1.223.0.

**The holes** are data in `js/forge-maps.js` (generated: the grid, the
`place.at` anchor, tee, cup, par, `gen`, `metrics`), built by `js/forge.js`
the way the hand-made sculpted holes are: one `ghost` fairway pad carrying
the grid, inlays for tee, strips and green, and the backdrop sculpts the
world to the grid. Palettes are Endless's stand-in for the world, with grass
turned to the world's own hue. `courseById('forge')` is the batch in order,
and `forge-<id>` is one map. Forge rounds write no records.

**Batch 2's copy** (v1.219.0) came back with none of batch 2 rated or
played: all sixteen `(not rated)`, no play stats. Its notes were on released
holes (eight lines, one of them Knife Edge's batch-1 note again, since the copy
was **Copy all**). So the recipe did not move, there being nothing to read a
setting against, and no batch 3 was forged: forging replaces
`js/forge-maps.js`, and a batch nobody has played would have gone with it.
The one forge-shaped note, The Rain Pond's "too small field for play and too
little challenge" (8 on a par 3, and one give-up), was done the way batch 1's
last fixes were, as a map added to the end of batch 2 so nothing in it moved:
**b2-17**, storm-savanna forged long (`--first storm-savanna --count 1
--recipe '{"L":75,"relief":4}'`, a par 4 of 49 units the bot holes in two)
with its cup moved by hand against the pond's shore (`--cup 1,46.5`).
`forge-sculpt` reads it at a median of 0.007, the worst cell 0.21.

**Batch 3: the recipe after batch 2's verdicts** (v1.221.0). Five of
seventeen came back rated, b2-01 to b2-05, in order; twelve were not played.
One keep (b2-03, Ahead of the Fire), two fixes (b2-02 Sea of Wax, "nice map,
could be good if longer", fun 4 and look 4; b2-04 Redwood Dawn, "move hole
better place"), two drops rated 1/1/1 (b2-01 the forest, b2-05 the erg).
Four of five said `short` — on maps 42 and 56 long, never on the 70 —
every one was difficulty 1 or 2, and three said `camera`. What the keeps and
drops share: the keep had relief 1.55, a steepest cell of 0.19 and nothing of
the world's on it; the drops were the flattest patch of the batch (the
forest: steepest cell 0.05, 268 cells of trees out, eight strokes and a
give-up on a par four) and the steepest (the erg: relief 7.47, slope 0.53).
So:

- **`camera` was a bug, not a recipe number.** v1.219.0's lift over a bank
  behind the ball (`render.js → sightLift`, for the Snow Globe) asked the
  sight line for 1.1 units of clearance all the way to the ball, which it
  ends a third of a unit over: the sample next to the ball was always short,
  its shortfall was divided by a ninth, and every follow seat on every hole
  went up 1.7 units — the long game's, closer in, about five (Coral Keys'
  first tee looked sixty degrees down). Only ground standing above the ball
  counts now; the Snow Globe's seat is the same to the centimetre. And on a
  long hole the follow seat looks `LONG_SEAT.LEAD` units down the line from a
  pitch lowered by `DROP`, eased in by the ball's distance from the cup
  (none inside `NEAR`, so a putt is unchanged): from the tee a fifty-unit
  hole shows the flag and the world, not the turf at the ball's feet.
- **`L` 56 → 70** (the leans are 52, 70 and 88; past 60 units is a par 5),
  **`risk` 0.25 → 0.35**, **`reliefMax` 8 → 6**, **`maxSlope` 0.55 → 0.5**.
- **`minSlope` 0.12**: a patch whose steepest cell is flatter than that is
  turned down (batch 1's drops were its flattest too).
- **`clutterCost` 2**: a patch pays twice the share of its cells with the
  world's things on them when patches are ranked (the keep had none).
- **`longClear` 0.45**: both `clip` maps had the world's things on the line
  where a ball comes down and runs. A long hole's line may still be flown
  over the world's things for its first 45%; past that its lane must be
  clear, as a short hole's is.

(**Before the Fire is not on its baked ground any more.** That ground is the
world's dark river, so the hole read as lying on water; since v1.537.0 it is
four islands standing in it, `portals.js` → `ISLE`, with the river as a
`ghost` water the world draws. A forged patch that looks wet from the tee wants
the same.)

The keep went into the tour as **Before the Fire** (`fire`) with its cup
moved back for `short` (`forge-finish b2-03 --cup -3,50 --tour fire`: 38 →
50 units, on the foot of the left bank). The fixes come back in batch 3 to
be rated again: Redwood Dawn's cup moved by hand behind its band of trunks
to a par four of forty (`--cup 2,40 --par 4`; `forge-finish` now says when a
moved cup has the world's things on its green), and Sea of Wax forged again
at seventy on the same spot (`--worlds sea-sets-in-shade --recipe
'{"us":[0.8],"L":93}'`, lean 0 being three quarters of `L`). The twelve
unplayed maps of batch 2 are carried over as they were (`--keep`, the same
maps under the same keys), after the new ones, so what is played first is
what the new recipe made.

The batch: `--batch 3 --with <batch 2 file>:b2-04,<sea file>:b3-01 --keep
b2-06,…,b2-17 --count 20 --skip flinching-forest,singing-erg,sea-sets-in-shade,redwood-dawn,the-fire-comes-round`.
Six new maps from 58 worlds sampled (sixteen minutes from nothing; four
from the cache): b3-03 to b3-08, three par fours on the 52 and 88 leans, a
par five of 61 units (glowwood), two with a pond. The new recipe is much
pickier — of the worlds turned down, nearly all were cliffs (a steepest cell
of 1.5 to 50) or dead flat (0.00) — and `risk` came out at 4 to 29% against
the 35% asked: on a long patch the hazards are where the world put them. All
eight new or fixed maps were loaded live: `forge-sculpt` reads them at a
median of 0.003 to 0.022, one cell of glowwood 3.5 off by the tee and away
from the line, and every tee opens on the flag. b3-03, The Turning Night, is
played through a field of wheat that stands under `stand`, so it may come
back `clip`; if it does, `stand` comes down.

Adding a hole to the tour moves the shuffled pool (`tourWorlds` is taken out
before the shuffle), so a re-run after one deals other worlds: the first run
of this batch made three-avenues-under-the-floor and towers-over-the-old-city
where the second made the-turning-night and house-of-four-seasons. The file
is the second run, which is what the repository reproduces now.

**Batch 4: the recipe after batch 3's verdicts** (v1.222.0). Thirteen of
twenty came back rated, b3-01 to b3-13: no keeps, seven fixes, six drops,
and seven not played (b3-14 to b3-20, carried over again). Ten of the
thirteen said `flat`, every one was difficulty 1 or 2, and the notes said
what flat meant: "Need some obstacle or Hazard" (glowwood, fun 4), "Cool.
But easy. The tree should have collision and sometimes perhaps paint [the]
green" (the Tree City, fun 4), "These realistic maps must have some fairway
and green to become good" (the moor), "Cool worlds but no challenge, just two
strokes and nothing" (the House of Four Seasons, look 5). It was not height:
the three maps with the most relief (4.7 to 5.5) were drops, two of them
`flat` as well. The likes were the worlds (look 4 or 5 on six maps); what
failed was that nothing on the hole asked anything. So, more hazard than
height:

- **Trunks** (`solid`, `forge.mjs → solidOf`, `physics.collideSolid`). What
  stands on the hole was out of bounds where a ball stopped and was rolled
  through; now the middle of each thing is hard. `stood` is the world seen
  from above, so a tree is the round shadow of its crown, and struck there
  the ball would bounce off air: only the cells within a cell of each
  thing's deepest are made hard (its chessboard distance in from the nearest
  clear cell; a thing two cells deep keeps only its middle), which is a trunk
  under a crown, the spine of a wall, the whole of a rod. Each is a round
  post half a cell across, as tall as the thing stands there, so a ball flown
  over it goes on; nothing on the tee, the green or the strips is hard,
  because the world clears its things off the strips and a trunk that is not
  drawn must not be hit. The physics looks at the nine cells round the ball,
  so four hundred trunks cost what four do.
- **Paint** (`paint`, `render.js → placeDecals`). The tee, the strips and
  the green are painted on the world's own picture again, the green a
  lighter disc, the fairway mown: v1.183.0 took the paint off with the green
  mesh, after a sheet "came and went" on a phone, but what came and went was
  the veil meshes, rebuilt under a live world and not put away, and they are
  put away every frame now. Only the forge's maps ask for it; the tour's
  sculpted holes are as they were. A decal's corner is its fourth number
  now, so the green is round. Two things the first look at it changed: the
  colours are turf's own (`#4c8f3a`, the green `#6fbd4c`), not the stand-in
  theme's grass, which is turned to the world's hue (purple in the Tree City,
  slate by the ford), and they are mixed in after the plate undoes the
  game's grade, which had washed them to grey; and only a pixel within 0.3
  of the grid is painted, not 1.3, which painted a sauropod's legs and the
  foot of every trunk (the world is pressed to the grid to a few hundredths).
- **A dug pond** (`dig` 0.45, `digR` 4.5, `digPond`). Where the patch has no
  hollow to flood, a basin is pressed in short of the green, or failing that
  where a drive comes down, on the side the ground already falls to, and
  flooded. The basin's floor is level now (`basin`, and `forge-finish --dig`
  the same): pressed relative to the ground, as batch 3's digs were, a basin
  on a slope was a tilted dish holding a puddle at its low edge — nine cells
  on Before the Fire's valley, where the level floor holds seventy.
- **Par is stricter** (`par`: a four from 34 units, a five from 72, where it
  was 28 and 60). Batch 3's par fours were played in three and its par five
  (glowwood, 61 units) in three, a drive and a drive: a forged hole is open
  land twenty-four units wide with no rough.
- **`reliefMin` 1.2 → 1.8, `minSlope` 0.12 → 0.2** (the flattest maps went:
  0.67 to 1.32 of relief, a steepest cell of 0.14 to 0.16), **`risk` 0.35 →
  0.45**.
- `noEagle` was tried — no cup the perfect bot holes in two under par — and
  turned down every cup of every world tried: the perfect bot chips in from
  wherever its drive stops. It is in the recipe, off.

The seven fixes were each forged again alone on the very patch they were
rated on (`turns` in the recipe beside `us`, and `--lean n` for the length
they had), so the trunks, the paint, a dug pond and the new par come to the
place the owner liked: `--worlds <w> --count 1 --lean <n> --recipe
'{"us":[u],"turns":[t],"reliefMin":0.5,"minSlope":0}'`. The Pop-Up Book
(batch 2's, made before `longClear`) found no clear lane at that, and was
forged with `"longClear":1`. They head the batch in the order the owner
liked them best: glowwood, the Tree City, the House of Four Seasons, Sea of
Wax, Red Sails, the moor, the Pop-Up Book.

The batch: `--batch 4 --with <the seven fix files>:b4-01 --keep
b3-14,…,b3-20 --count 21 --skip redwood-dawn,the-turning-night,sixty-fountains,monarch-sanctuary,harbour-of-one-lamp,whiplash-wind,flinching-forest,singing-erg,the-fire-comes-round`.
Seven new maps from 76 worlds tried (seven minutes; 32 sampled, 57 from the
cache), b4-08 to b4-14: four par fours and three par threes, every one with
water — five of them dug — and trunks on all but one (8 to 174 cells).
`risk` still comes out under what is asked,
3 to 37% against 45%: it counts tee shots, and a pond dug short of the
green is in play for the second. b4-14, A Great Huge Game of Chess, is a par
three of 32 units the perfect bot aces; it has 37% of its tee shots in
trouble. Batch 3's seven unplayed maps are carried over as they were,
b4-15 to b4-21, with no trunks and no paint (their keys stay theirs).
All fourteen new or fixed maps were loaded live and looked at from the tee
(the paint is on every one). Sea of Wax's tee still stands among the wax's
own shapes, which cut through the club in the tee view: if it comes back
`clip` again, it is that world's ground, and it is time to drop it.

**Released holes in this copy** (HANDOFF.md has the detail): The Forge's
launch pad 0.4 → 0.75 and its world drawn smaller (scale 1.8 → 2.3); Before
the Fire re-laid with the tee across the valley and two dug pools
(`forge-finish b2-03 --from <batch 2 file> --tee 7,1 --cup -4,51 --dig
"2,32,7,0.45;3,45,3.5,0.45" --tour fire`); The Nave's camera clipping noted,
not fixed.

**Batch 4's copy** (v1.226.2) came back with none of batch 4 rated or
played: all twenty-one `(not rated)`, no play stats, as batch 2's first copy
did. So the recipe did not move, no batch 5 was forged (it would have
replaced `js/forge-maps.js` and the unplayed batch with it), and nothing went
into the tour. Batch 4 is still the batch, waiting. The copy's notes were on
released holes, twelve lines: six keeps with nothing asked, and six asking
for something, all done by hand (HANDOFF.md → "batch 4 copy"): Dry Dock's
cup under the dock's stone and a second canal, the Fairy Ring on a stump and
harder, Île Flottante's islands raised, a rise on Loop and Rink's ice, Three
Doors Down's intro off the world's line (`place.flyLine: false`), and the
Level Crossing's track drawn and its trains longer.

**Batch 5: the recipe after batch 4's verdicts, and what five batches
taught** (v1.229.0). Nine of twenty-one came back rated, b4-01 to b4-09:
one keep (b4-07, the Pop-Up Book, an ace), seven fixes and one drop (Sea of
Wax, 1/2/1, as batch 4 said it would be if it came back again). The owner's
words: "Lots of recurring issues, take some general learnings please", and
"if you need better feedback you can change the form", and "some of the new
maps can be mini golf style for the worlds as well". The lessons are
[FORGE-BATCHES.md → "What the batches taught"](FORGE-BATCHES.md#what-the-batches-taught),
since that file is what every copy starts from; this is what was done.

- **What the copy said.** `ugly` on six of nine, and the two notes on it
  were the paint: "Fairways color is way off and inorganic" (glowwood, fun
  4), "Fairway color is off" (the House of Four Seasons, look 5). `flat` on
  four, every one difficulty 1–3, on maps with 1.9 to 3.1 of relief. One
  `clip` that was a fall: "Ball fell thru world" (the moor). The fun ones
  were the good-looking ones: fun 4 came with look 4–5 three times of three.
- **The bot with hands.** `tools/human-check.mjs`'s player, run on the nine:
  3.1 to 3.3 on every par four but one (the House, 4.5 with a 14 in it), 2.4
  and 2.6 on the par threes, where the perfect bot the forge chose by had
  played every one in two. The owner's own cards ran about one and a half
  over that and they still rated them difficulty 1–2: "easy" is a hole that
  asks nothing more than a score. `pin` now plays the best `handsTop` (4)
  cups `hands` (6) rounds each with `CONFIG.BOT_HANDS` and takes the one
  nearest par + `overPar` (0.3) with `wet` (0.4) balls a round in trouble;
  the perfect bot's birdie no longer ranks the cups first (it ranked the easy
  ones first). Each map carries `gen.hands` and `gen.wet` so the owner's next
  cards calibrate it. Relabelling par to what the bot scores (`honest`) was
  tried and is off: it made glowwood's sixty units a 330-metre par three.
- **Longer, because a driver carries forty.** Re-forged on their own
  patches, the fixes played a 47-unit par four in 2.3 and sixty units in 3.0
  for the bot with hands, rough or no rough. `L` 70 → 85 (leans 64, 85, 106)
  and `par` [34, 72] → [45, 95].
- **Rough off a fairway band** (`rough`, `fairwayW` 7; forge.js → holeOf).
  A forged hole was fairway from edge to edge, open land with nothing to
  miss. Now the ground is rough and the fairway is one band from the tee to
  the green, laid as a road (`A.road`), so where it is painted and where it
  rolls fast are the one shape; the two boxes of `strips` painted a
  staircase.
- **The paint is the world's** (render.js → the plate). Batch 4 laid turf's
  own green over every world at nine tenths: lime on a violet night, green on
  snow. Now the world's own picture there is softened over a few texels and
  parted from what grows round it — lighter on dark ground, darker on
  anything brighter, a green more than a fairway — in perceptual lightness,
  a little richer and leaning only a fifth of the way to turf, striped, with
  a wandering edge. It was looked at on three worlds that each broke a first
  try: lifting alone could not be seen on snow (done after the grade was
  undone, snow is past white) or on the Tree City's leaves (a lighten/darken
  crossover sat right on their lightness).
- **Off the patch is out** (`hole.edge`, physics; portals.js → world). The
  grid is all the ground a sculpted hole has; the world drawn round it runs
  on. On the moor a third of tee shots over every line and club left the
  patch and fell six units through the picture before `OOB_Y` ended them.
  Now a ball is out as soon as it drops below the ground at the nearest
  edge, which is what a person sees: it went off the hole. The tour's
  sculpted holes (The Nave, The Sugar Gate, the Rain Pond, Before the Fire,
  the Pop-Up Book) have it too.
- **The form** (`G3.forge.ISSUES`). `flat` had been ticked for "nothing to
  do", so that is `dull` now, and `flat` means the ground; `ugly` had been
  ticked for the paint, so that is `paint`, and `ugly` means the spot. New:
  `layout` (tee or cup in the wrong place), `fell` (through the ground) and
  `mini`.
- **Water is not ground** (`forge-sample.mjs → wetOf`, `forge.mjs →
  clutter`, `wetMax`). The first run of this batch laid three of its five new
  maps on a world's water — the Tower to Burn on its sea, the Mountain's tee
  on the bed of a tarn drawn see-through over it, the Chinar Terraces in a
  pool among fountains — as Red Sails had been on its sea since batch 2. The
  ground render now writes a second channel for water: a mesh, or a group it
  is in, named for water (the kit's `kit-ocean`, `kit-lake`, `kit-river`, …;
  most worlds' own names), or a flat see-through shader sheet; named water
  drawn without depth is read too, at its surface, rather than skipped to the
  bed. Wet cells are the world's things to the forge (out where a ball stops,
  kept off the tee, the green and the landing, never a trunk), a patch more
  than 30% wet is turned down, and `gen.water` says how wet the chosen one
  was. Run again on those worlds: the Tower's patches read 64–74% water, the
  tide's dead flat (its sea), and none of the four made a map. The batch was
  forged again with it.
- **Mini golf** (`mini`). Two of every five leans from the top, a quarter in
  all: a short hole out of the mini bag on gentle ground (`RECIPE.mini`:
  26 units, relief 1.2), a painted lane 3.5 wide, all fairway, a small dug
  pond, the cup chosen by ace share and then by the bot with hands.
- **Keeps and drops.** The Pop-Up Book went into the tour as it was played
  (`forge-finish b4-07 --tour popup`), the first keep with the world's
  things hard and out: `forge-finish --tour` now writes `outs` and `solid`
  with the ground and portals.js → `marks` builds them, and it keeps its
  paint. In v1.384.0 the hole turned around to play down the chute
  between the scrolls. Comet Tail has since replaced it on the tour.
  Dropped for good (`--skip`): Sea of Wax (dropped), Red Sails (fixed
  three times, fun 1), the moor (fixed three times, look 1), the Temple of
  Artemis (1/1/1). Re-forged on the very patch they were rated on, with the
  new recipe, on the longest lean their ground allowed (the House and the
  Tree City at 106, the Wood at 85, glowwood at 70: longer, each ran into
  ground too steep to hold a ball): the House of Four Seasons, glowwood,
  the Wood Behind the Coats, the Tree City (look 5, 4, 5, 4, in the order
  they were liked). For the bot with hands they play 3.0, 3.0, 2.8 and 3.7
  — still short of par on three, which is as long as those patches go. Batch 3's seven
  maps carried over twice unplayed (b4-15 to b4-21) are dropped; batch 4's
  five unplayed new ones (b4-10 to b4-14) are carried, last.

The batch: `--batch 5 --with <the four fix files>:b5-01 --keep
b4-10,…,b4-14 --count 14 --skip <batch 4's list>,sea-sets-in-shade,red-sails-dawn,moor-under-the-fog-bank,temple-of-artemis`.
Five new maps from 129 worlds sampled (46 minutes, nearly all from nothing:
the sample's key moved with the water channel and the 106-unit lean), b5-05
to b5-09: the Fields of Gazing Grain (a par three of 43 down a fenced lane),
Wool on the Thorn (a par four of 57 over a carded moor, a pond in play), Raku
Aspens and Still Waving (the two mini holes, 21 and 23 units, on crackle-glaze
ground and down a village road), and the Bamboo Sea (a par four of 65 among
the canes, nearly six units of relief, a pond). The longer recipe is pickier
again: of the worlds turned down, nearly all had no patch with relief and
slope in range at the new lengths. For the bot with hands the new long holes
play 2.3 to 3.2 — still under par, which is what the next copy's cards are to
calibrate — and none of them has a ball a round in trouble yet (`gen.wet` 0):
the `wet` target is not being met, which says the hazards are where the
world put them, and not yet where a person aims. All five were loaded live
and looked at from the tee: the paint reads on each in the world's own
colours, and none is on water. b5-01 to b5-04 are the fixes, b5-10 to b5-14
batch 4's carried maps (keys unchanged).

**Batch 6: a hole with a shape, and no water over the world's things**
(v1.247.0). Batch 5's copy rated twelve of fourteen, and kept none. The
notes: "too straight" (the Tree City, fun 1), "great paint, more like that,
but too straight. What is the challenge?" (glowwood, look 5), "if longer
then ok" (the Fields of Gazing Grain), "water occlusion issue with the
placed water obstacle" (the House of Four Seasons), and the owner's
picture of A Great Huge Game of Chess with its pond lying across the
knight's pedestal: "this I don't like". The lessons are FORGE-BATCHES.md's
10 and 11.

- **`bend`** (forge.mjs → `elbowsFor`, forge.js → holeOf, game.js → the
  aim). A long hole's fairway turns at an elbow `bend` (9) off the straight
  line from the tee to the cup, `bendAt` (0.55) of the way up, on the side
  away from the cup: `fairway` is `[x0, z0, ex, ez, w, x1, z1]`, two roads
  with round ends that meet in one curve. The tee faces the elbow
  (`hole.aim`). The pond is dug inside the corner first, on the straight
  line where a drive across the corner comes down; where the world's trees
  already stand there, they are the hazard. Only the fairway's second leg
  and the elbow have to be clear of the world's things; the straight line
  across the corner is the gamble. The tie-break that pulled every cup to
  the middle of the patch is off for a dogleg. Par is measured round the
  elbow.
- **No water over the world's things** (`digPond`, `ponds`). A basin
  presses the world's ground and never what stands on it, so the forge had
  dug ponds round the House's snowmen and the chess knight. It digs and
  floods only where nothing of the world's stands now; `forge-finish --dig`
  warns when a basin lands on something, and `--fill x,z,r` relaxes a dug
  basin back to the ground round it.
- **The band is cleared along its shape** (render.js → the clearing,
  backdrop.mjs → sculpt). The world took its trees out of each fairway pad's
  bounding box, so a slanted leg cleared a box twice its width while the hole
  still had those trees hard or out. A straight road is cleared as a capsule
  now, and `outsOf` leaves the band itself in play.
- **Lengths.** The shortest lean is 0.9 of `L` (was 0.75), so no long hole
  is under about 77 units.
- **The form**: `straight` and `water` chips, for the two notes that came
  with no chip.
- **The maps.** Finished by hand (`forge-finish`, lesson 5, all third or
  fourth fixes): glowwood (cup to the left, the band round an elbow on the
  right, the willows inside the corner, its old pond filled: 3.1 for the bot
  with hands), the House (snowmen's pond filled, a dogleg of 86 round the
  hill and the trees at the corner: 3.6), Chess (the pond round the knight
  filled, the tee off the low corner: 2.7), the Field in Thick Paint ("remove
  the waters": filled, 2.2). Re-forged on their own patches with the bend:
  the Tree City (3.3), Wool on the Thorn (3.2), and the Fields of Gazing
  Grain on the longest lean, a par four of 91 that needs two drives (3.3).
  New: Mended Country, The City That Left, Every Wingbeat Stays (its basin
  had fallen on the band and was taken out), Mara Crossing (mini). Canyon of
  Three Airs was forged and left out: its fairway ran through a lake.
  Carried, unplayed: Raku Aspens, the Bamboo Sea (its pond had 75 cells of
  bamboo standing in it and was taken out), Still Waving. Dropped: the Wood
  Behind the Coats (fourth fix, `fell`, river clipping), the Standing Wave
  and the Long Necks' Ford (drops), Four Stone Kings (laid on the world's
  river, which its sample did not name).

The batch: `forge.mjs --batch 6 --count 5 --skip <batch 5's skips, every
batch 5 world and batch 5's passed-over list>`, the three re-forges each
with `--worlds <id> --count 1 --lean <n>` (`--recipe '{"us":[u],"turns":[t]}'`
for their own patch), then `--with` all fourteen into the batch.
20 worlds sampled from nothing in about eight minutes.

**Batch 6's copy** (v1.277.0) came back with none of batch 6 rated and two of
its fourteen maps played: glowwood in three on its par four, Raku Aspens in
seven on its par three. That is what batch 2's and batch 4's first copies
did, so the recipe did not move, no batch 7 was forged (it would have
replaced `js/forge-maps.js`, and the unplayed batch with it) and nothing went
into the tour. Batch 6 is still the batch, waiting. Two copies in three have
now come back unplayed, while the released holes the owner was playing
anyway came back rated, so the form went from nineteen chips to six and
difficulty to three words (FORGE-BATCHES.md has the mapping). The
released-hole notes are HANDOFF.md's "batch 6 copy": Burnside longer and
without the stakes round its pool, the mini bag picking the putter or the
mallet for you, the glide on ice, and The Springboard's pad and embers.

**Batch 7: the world's water, the world's corridor, a wider patch, and a
keep** (v1.295.0). Batch 6's second copy (from build v1.286.0) was the first
copy played whole: fourteen of fourteen rated, on the six-chip form. One keep
(the Tree City), nine fixes, four drops. What was liked were the four
best-looking worlds, every one a long dogleg in a busy place: glowwood (fun 4,
look 5, difficulty right, "otherwise great map"), the House of Four Seasons
(fun 4, look 5), the Tree City (look 4, kept) and Wool on the Thorn (fun 3,
look 4, difficulty right). What failed: all four mini holes (fun 1, or
dropped: "bad placement", "can't see flag", "grass shader is off"), all three
maps played under a ceiling (`covered`: fun 1, look 1), and placement, "bad
place in world" on five maps. The lessons are FORGE-BATCHES.md's 12 to 16.
The notes, and what each moved:

- **"The tee should not be in water. It should be an actual water hazard
  instead"** (glowwood) and **"water is not actual hazard"** (Chess). The
  world's own water was one of the world's things to the forge: out where a
  ball stopped, rolled straight across. Now it is water (`wetHazard`,
  forge.mjs → `wetOf`; `m.wet`, forge.js → wetGrid; physics → `wetCell`):
  each wet cell is water a hair over the surface the sampler read there, a
  ball that comes down in it drowns with the usual drop, and one flown over
  goes on. The world draws it; nothing is added to the picture. Tour keeps
  carry it too (`tour-ground.js → wet`, portals.js → marks).
- **"There is one tree that is hollow from the tee"** (glowwood). The game
  clears only *instanced* things off a fairway band (backdrop.mjs → sculpt),
  but the forge left everything on the band soft, so a tree that is its own
  mesh stood on the fairway, drawn, and passed through. The sampler now draws
  each patch from above a second time with every instanced mesh hidden
  (forge-sample.mjs → `fixed`): what stands in that picture is drawn whatever
  the hole does. A band is not laid over more than `bandFixed` (5%) of it,
  and what is there is hard (`solidOf`, `outsOf`). Glowwood's and the Bamboo
  Sea's trees are all their own meshes; the Tree City's too.
- **"Naive placement of fairway. It should follow the wood corridor"** (the
  Bamboo Sea). The sampler cannot see thin bamboo under a canopy higher than
  `CEIL`, but Portals' makers keep their camera's line clear of the world's
  things, and every forged tee is on it: the line is the corridor. Each
  patch now carries the flight's line in its own golf units
  (forge-sample.mjs → `line`), and each cup is tried with eighteen elbows —
  `bends` 9, 5.5 and 13 off the straight line either side, at `bendAts`
  0.45, 0.55 and 0.65 of the way — scored by the share of the band the
  world's things would have to be cleared from (`bandOf`, at most
  `bandMax`), the `fixed` share, and how far the band strays from the line
  (`corridorOf`, `lineCost`). The best two are played, and their score ranks
  the cup. Re-forged on its own patch, the Bamboo Sea's band now bends left
  where the line does, its cup thirteen units over (it was dead straight up
  the patch, the cup eleven units off the line).
- **"You should extend the playable area. The ball fall thru solid ground if
  you miss"** (Wool on the Thorn), **"the playable area is too short"** (the
  Fields). `W` 24 → 36. And a ball rolling off the patch (`hole.edge`) is
  stopped on the edge and called out at once (physics: `world.ranOff`)
  rather than dropping half its size into the world drawn there, which runs
  on past the patch, often higher than its last row.
- **"Camera drops if you zoom all the way back"** (the moor). Behind the tee
  the patch ran three units; the follow seat at the far end of the zoom stands
  thirteen back, over the world's own unsculpted heather. `back` 3 → 12, so
  every seat at the tee is over the hole's own ground, and where a seat is
  still off it, it is held over the world's ground and its line to the ball
  clear of it (render.js → `worldSight`, asking backdrop.mjs → `floorAt` one
  1.5-unit cell a frame, remembered for the hole). Seen headless at full zoom
  on the moor, the seat did not need lifting; the far seat now stands over
  sculpted ground on every new map.
- **"The brush work for fairway a bit off and non sharp"** (the Tree City)
  and **"weeds blur on the fairways? From the hills?"** (the moor). The
  paint (render.js → the plate) softened the world's picture over four taps
  three texels apart, which doubled every leaf and smeared what stood beside
  the band on to it, and faded its edge over a unit with a ripple on it. Now
  the world's picture is left sharp under the tone and stripes, and the edge
  is cut clean (a tenth of a unit), wandering gently. Looked at on the Tree
  City's leaves, the moor, the House's snow and glowwood's night.
- **"The added water hazard looks bad and clip the terrain here as on other
  maps as well"** (the Fields). `dig` 0.45 → 0 and `pond` 0.08 → 0: the forge
  adds no water. A basin is pressed into a world only at its mesh's vertices,
  so on a coarse world the drawn water and the drawn ground disagree, and it
  read as a pale blue sheet pasted on (seen on the moor and the Tree City).
  The hazards are the world's own now: its water, its trees, the rough and
  the corner.
- **"The intro sequence needs to be good as well … take inspo on the path
  from the trans worlds portals thing"** (Mended Country). Endless rides a
  world's own flight line, as Portals' camera does, forwards; and every
  forged tee is on that line. So a forged hole's intro rides in on it
  (flyover.js → `worldRide`): from `RIDE_BACK` (40) units behind the tee,
  forwards over the tee and on down the hole while the line stays within
  `RIDE_WIDE` of it and short of `RIDE_STOP` of the way, looking on along
  the line and drawn over to the cup, then cut and wiped to the seat as the
  tour's line is. The tour's holes keep their intros.
- **Placement.** `noCover`: a patch under a ceiling is turned down;
  `minBusy` (0.5%): so is one with nothing of the world's on it, nothing to
  frame the hole. One mini lean in twelve (seventh) where there were three in
  the first nine.
- **The core** (`coreW` 24, `coreBack` 3). A patch is judged for relief and
  for its steepest cell over the 24-wide middle the earlier batches were
  judged on, not over the whole of the wider, longer one: on the first run
  of this batch one map came of thirteen worlds, and of the patches with the
  relief asked for, 33 of 39 were turned down for one cell too steep, nearly
  all in the new margins (a wall, a bank). Judged on the core, five came of
  the next twenty-two. The margins are still played and vetted.

The keep went into the tour as **The Tree City** (`treecity`), finished with
`forge-finish b6-02 --resample --fill -5,46.5,5.2 --pond none --tour
treecity`: the dug pond inside its corner filled back in, and the trees on
its band (ten of them) made hard where they are drawn — "didn't test if
there was collision with the trees". `--resample` is new: it samples a map's
own patch again in a browser and works out its water, outs and trunks by
forge.mjs's rules as they stand (forge.mjs is importable now; its batch runs
only when it is the script started). The bot with hands plays the Tree City
in 3.75.

The fixes. **Glowwood**, its fifth fix, finished by hand to the note
(`forge-finish b6-01 --resample --tee 1.5,4 --bend 5,40`): the tee moved
out of the stream onto the bank, the stream a hazard down the left of the
tee shot, the tree in front of the tee hard, the band's elbow two units in to
keep the line off it — 3.9 for the bot with hands. **Wool on the Thorn**
re-forged on its own patch with the new recipe (36 wide, its water a
hazard, a dogleg left: 3.3). **The Bamboo Sea** re-forged on its own patch
along the corridor (3.2). **The House of Four Seasons** sits this batch out:
"a better spot to show both the snow and the non snow part" was looked for
along every seam of the winter court — from the summer garden at u 0.4 to
0.475 turned west, and from the autumn side through the court's gate at u
0.725 to 0.75 — and each seam is a roofed gallery or the gate's roof, which
the ground render reads as ground (slopes of 0.55 to 1.9, and a wall of the
world's things right across the band). Crossing it needs the sampler to see
under a roof; on its old spot it is the same hole again.

The batch: `forge.mjs --batch 7 --with <glowwood's finished file>:b6-01,<the
moor>:b7-01,<the Bamboo Sea>:b7-01 --count 12 --skip <every world an earlier
batch made a map of or passed over, 347 of them>`, after the three fixes were
each forged alone on their own patch (`--worlds <id> --count 1 --lean <n>
--recipe '{"us":[0.2],"turns":[t]}'`). Nine new maps from 71 worlds tried
(58 sampled from nothing, the sample's key having moved with `W`, `back`,
`fixed` and `line`; 26 minutes), and all twelve were loaded live and looked
at from the tee and from above. Two were taken out on that look, each laid on
its world's water, which neither names (lesson 8): Okavango in Flood
(delta-in-flood, the tee among lily pads on the floodwater) and The Gold-Wire
Harbour (cloisonne-typhoon, an enamel sea). That leaves ten: the three fixes,
then Three-Tier Falls and a Rainbow, The Hill of Round Doors, The Glaze Stops
at the Knees, Stampede off the Cave Wall, Some Assembly Required (the mini
hole, a par three of 20), The Glass Birches (across a beaver pond's black
ice, which is ice, and plays as ground) and Sheer Ice. Every long one is a par
four of 47 to 86 units round an elbow; for the bot with hands they play 3.0
to 3.5, and The Glaze Stops at the Knees 4.8 (86 units, half a ball a round in
trouble). The bands on the patches laid along the flight keep within one or
two units of its line (`gen.corridor` 0.97 to 1.8); on those turned half a
radian off it the line soon leaves the patch (10 to 17), and the band follows
the gaps between the world's things instead (`gen.band` under 5%). The
Falls have the most of their world's own water as a hazard (341 cells, a
river down the right).

Dropped: the Fields of Gazing Grain (a second fix at fun 2, look 2), A Great
Huge Game of Chess (third fix, "bad spot in world"), the Field in Thick
Paint, Mara Crossing and Raku Aspens (fun 1, look 1), and the four drops
(Mended Country, The City That Left, Every Wingbeat Stays, Still Waving).

**Batch 7's third copy, and batch 8** (v1.356.0). Seven of batch 7 rated
(with b7-01 in the second copy): three keeps (b7-01 the Glowwood, b7-02 Wool
on the Thorn, b7-07 Stampede off the Cave Wall), four fixes, no drops. Fun
averaged 2.9 and looks 4.4, the best batch so far, but five of seven were
"too easy". Every score is in [RATINGS.md](RATINGS.md), and the lessons are
FORGE-BATCHES.md's 18 and 19. What moved:

- **Into the tour**: Wool on the Thorn (`moor`), the Bamboo Sea (`bamboo`:
  rated fix, but fun 5, look 5, difficulty right, and its one fault was the
  paint, which is a renderer change) and Stampede off the Cave Wall
  (`stampede`), built by portals.js → `forgedKeep`.
- **Only the green is painted** (render.js → the plate), and a forged map is
  fairway everywhere (`rough` off). The fairway band is still laid, so the
  world's things are cleared off the line, but it is not drawn.
- **Recipe**: `L` 85 → 105, `par` [45, 115], `overPar` 0.3 → 0.5.
  `RIDE_BACK` 40 → 64 (the intro ride starts further back).
- **The fixes found no new spot.** The Glaze on a mini lean: no patch gentle
  enough. The Hill of Round Doors away from its old u: none in relief. The
  Falls along the line: its world hung while loading. All three were dropped
  (fun 1–2).

The batch: `forge.mjs --batch 8 --count 12 --keep b7-08,b7-09,b7-10 --skip
<every world an earlier batch made a map of, and the three above>`. The run
was cut short twice, once by the local server's time limit and once on
purpose. **Sampling now takes 7–10 minutes a world** on this box (`stood`
about 400 s, most of it the low rays of v1.333.0), against about 25 seconds in
batch 7's run, and about one world in eight gives a map. So batch 8 is
small: **Saguaro Serigraph** (b8-01, a par four of 95 units) and the three
carried over from batch 7 unplayed (Some Assembly Required, The Glass
Birches, Sheer Ice; carried once, lesson 4). A crash marks every world it had
not reached as `passed`. Strip those from `passed` (the ones logged `error:`)
before the next `--keep`. **Before batch 9, make the sampler faster** (the
low rays over fewer cells, or only on the band). Otherwise a full batch takes
an afternoon.

**Batch 8's copy** (from build v1.390.5, shipped as v1.392.0). All four
played: two keeps, two drops, no notes. The keeps were the two carried from
batch 7 — **The Glass Birches** (b8-03, fun 4, look 4, difficulty right, an
eagle) and **Sheer Ice** (b8-04, fun 3, look 3, right, a five) — both iced
worlds, both forged on batch 7's recipe (`L` 85 and 77, rough on). They went
into the World Tour as `birches` and `sheerice` (`forge-finish b8-0N --tour
<id>`, portals.js → `forgedKeep`, all fairway; the bot with hands 3.75 and
3.00). The drops: the new recipe's one map, **Monsoon over the Saguaros**
(b8-01, fun 2, look 1 — a print-flat world at scale 0.54), and the forged
mini hole (b8-02, fun 2, look 1), the sixth in a row rated 1–2 or dropped.
So batch 8 says nothing yet about `L` 105; it does say a mini lean is not
worth a slot. **Recipe for batch 9**: no mini lean (`LEAN`'s seventh is a
long 1.25 now). **No batch 9 was forged**: CLAUDE.md's standing instruction
of 2026-12-08 ("rather than create new ones, update existing for a while")
holds until the owner lifts it, and batch 8's maps stay in `forge-maps.js`
in the meantime. The sampler is still 7–10 minutes a world (above).

**In the game.** The last chip in ☰ is **Dev mode**, the game's existing
dev mode (it was five taps on About; it also gives the free Pro Shop
unlocks). Off, a tap turns it on; on, it reads **Dev menu** with the build
and what is waiting (`v1.213.0 · batch 1 3/10 · 2 to send`) and opens the
**Dev menu**, where everything dev lives since v1.213.0 (the owner: "shouldn't
there be a separate dev menu that it's all collected under?"): the build
number, **Play next unrated**, **Rate this hole**, the maps list below with
a **Batch** filter (the forge's maps in order), Copy, **Rate released maps
too**, the dev swing styles and where they apply (out of the Swing pad, which
is now the touch swing's for everyone), and the tools — unlock all balls,
reset the dev unlocks, **Clear ratings**, turn dev mode off. A forge
map is not left without a verdict: `nextHole` puts up the form first. The
form asks for a verdict (Keep / Keep if fixed / Drop), Fun and Looks out
of five, Difficulty in three words, any of six issue chips
(`G3.forge.ISSUES`, each grouping what it would move; there were nineteen
until v1.277.0) and a line of the owner's own. The strokes taken are filled in.

**A changed map is a new map** (the owner: "give the maps a new id when you
update them"). A verdict is stored under a key made from what the map is,
`forge:` and a hash of its world, anchor, tee, cup, par, bag, strips and
grid (`G3.forge.keyFor`), not under its batch and number. So a map fixed
by hand or re-forged starts unrated, and a batch renumbered by `--keep`
does not move a verdict onto another map. Batch 1 was already being rated
under `1:<id>` when this went in, and keeps that key.

**Released holes too** (the owner's follow-up). In dev mode, the same form rates
any World Tour or course hole, keyed by its home (`released:<course>:<n>`,
from `holeRef`). It is always reachable from "Rate … now" in the panel, and
with **Rate released maps too** switched on it is put up after every hole.
The export lists these under RELEASED MAPS.

**Played maps, stats and sent** (the owner, v1.211.0: "pick any map to
feedback … copy the feedback at any point … mark feedback as sent
(automatic when you copy it) … keep track of play stats … a very compact
list of all maps played and results"). The Dev menu's list is every map there is (`G3.forge.catalogue()`:
the batch, each tour hole, each course hole — not Endless, which is made up
as it is played), one line each: a verdict dot (ringed while not sent), name,
where, par, plays, best against par and the average. Filters: Batch, Played (most
recent first), Not sent, All. A tap opens the line: the hole's plan
(`minimap.render`), the last twelve cards, gave-ups, when it was last played,
the rating and note, **Play** (straight into that hole) and **Rate** — the
same form, for any map, played or not; it returns to the list.

Play stats are `loftLinks.playLog`, written by `game.js → logPlayHere` for
every solo hole a person finishes (not the caddie's, not pass and play), under
the same key as the notes. A released hole also folds in what the save
already knew (`save.holes` plays and best), so holes played before the log
existed still count. The export adds each map's stats to its line.

**Copy new** puts only the notes not yet sent on the clipboard and stamps
them `sent`. Since v1.549.0 it leaves out what the repo already knows: the
recipe, each map's `gen`, and maps with nothing new to say. **Copy all** repeats everything. Re-rating a note writes a fresh
one without the stamp, so it is new again. The text is shown in the panel as
well, for a phone that refuses the clipboard.

**The loop.** The owner plays, copies the feedback and pastes it to Claude.
The copied text starts by telling Claude to file it with
`tools/feedback.mjs` and follow [FORGE-FEEDBACK.md](FORGE-FEEDBACK.md), so the
paste is the whole prompt. Ratings of the forge's own maps move the recipe:
[FORGE-BATCHES.md](FORGE-BATCHES.md).

**Batch 7's copy** (from build v1.330.1) came back with none of batch 7 rated
— the third copy of five to come back unplayed while the released holes were
played and rated (nineteen of them). So, as with batch 6's first copy, the
recipe did not move, no batch 8 was forged (it would replace
`js/forge-maps.js` and the waiting batch with it) and nothing went into the
tour: batch 7 is still the batch. What the copy did move:

- **"Some trees dont have collision"** (the Tree City, released). Two faults,
  both the sampler's. Only the middle of each thing seen from above was
  made hard (`solidOf`: a thing two cells deep keeps its middle post), which
  is right for a crown a ball rolls under and wrong for a trunk: a bole three
  cells across had a unit of soft bark either side of its post. And the
  picture from above missed a tree beside the first leg outright. A third
  pass now crosses every cell with short level rays at 0.5, 1.5 and 3 units
  over its own ground (forge-sample.mjs → `low`), and a cell a ray strikes is
  a trunk: hard across all of it, and up to the crowns when the highest ray
  struck. Rays, not another picture: drawn from a camera cut a couple of
  units over the ground, the Tree City's world was full of something its
  shaders draw round any close camera, which no ray finds and the ball never
  meets. `--map` shows trunks as `T`. The Tree City resampled with it: 59 →
  78 hard cells. Every batch from now on is forged with it.
- The rest were released holes: HANDOFF.md → "batch 7 copy".

**Batch 7's second copy** (from build v1.341.0, shipped as v1.342.0) rated one
map of batch 7 — `b7-01` (**Under the Fibre-Optic Willow**, `glowwood`: `keep`,
fun 3, difficulty right, look 3, no issues or note) — and left `b7-02`–`b7-10`
unplayed. The keep moved into the World Tour as **The Glowwood** (`glowwood`,
the twenty-seventh tour hole, with its 141 cells of live glowing rill water and
121 hard trunk cells) and was removed from `forge-maps.js`; with no negative
signal to move the recipe by, `b7-02`–`b7-10` remain waiting in batch 7. The
three released-hole notes were all on **Lyngvik Links** (HANDOFF.md → "batch 7
second copy"): shared golden-hour evening light and wind across all six holes
of an estate course, `addStakes` fixed so shared edges of touching fence
rectangles never plant interior OB stakes, fairways extended up to and wrapping
round every green as foregreens, Nordic blue-and-gold flag cloth for contrast
against the white manor, pure Nordic pines (`addTree` reading `woods.conifer`
and improved broadleaf crown proportions), and theme-matched rough-cut grass
patches (`fescue`) plus richer scrub added across all long courses in
`courses.dress`.

**The Glowwood, rebuilt by hand (v1.351.0).** On the owner's phone, with
its world off, the keep was a teal tee and fairway beside a dry gully under
the mushroom wood's caps (v1.345.3 drew the rill and made the turf moss),
and the verdict was "a weird and bad map … the mushrooms look bad. Redo it
proper. Give me some verticality and challenge." It is not a forged map any
more: `portals.js → glowwood` is a par four of hand-laid decks, each stood
on its own root down to the floor (`deck`), climbing the Mother-Tree's
roots — a low tee over the rill, a first terrace for the drive whose back is
the face of the second, a ramp up its right for a low ball, a dogleg left
and up to a green 4.6 units over the tee with trunks on its right and the
drop on its left, and a knuckle hung out over the dark on the left for the
hero's drive. The rill runs along the floor under the gaps, so a ball short
of a deck splashes. `human-check.mjs world-glowwood --rounds 16`: 4.25 on the
par four (best 3, 0.19 wet a round); the perfect caddie DR 9i PW. Live it
stands in the Mother-Tree's clearing on her axis with her curtain behind the
green (PLACES: no grid, so nothing is sculpted); its stand-in set piece is
its own (`worlds.js → SCENES.glowwood`: her trunk, buttress roots and a
crown of glowing strands, a ring of fibre-optic willows, bulbs and
fireflies), no longer the mushroom wood's. Its old baked ground stays in
`tour-ground.js` (generated) and is no longer read.
## Harder flags

`js/flags.js`. A long or real course that has been finished has a second
button on its page: the same holes with every cup somewhere meaner on its
green. It is a course of its own, `hard:<id>` (`courseById`), so its best and
its best ball are its own; it counts for no handicap, quest or star total. The
spot is worked out from the green as it is (far from the old cup, near sand or
water, level enough, clear of the edge), so nothing has to be kept up when a
hole is rebuilt. On made-up courses the level top under the cup moves with it.
A green with no such spot keeps its flag (Hoodoo Bend 3). Mini golf has none:
those holes are built round their cups.

## Hidden balls

`js/finder.js`. One orange ball on each of the 25 made-up courses, listed as
hole name and place. A tap picks it up if nothing solid is in the way
(`game.js → onStrayTap`), and ten of them open the Lost and Found ball. **A hole
rebuilt under a new name loses its ball**: write a new line in `SPOTS`. Choose a
place that shows when the view is turned round the ball on the tee, and not
before; places that were only visible from free angles could not be found.

## Endless: mini golf through every world

The owner's ask (v1.181.0): the tour's worlds have a flight path, so let a
mini golf course float along it — through every world Portals has, at
random, for ever, with holes made up as they are needed. The button is
under the World Tour's door in the picker; `?course=endless&seed=<n>&from=<world id>`
is a reproducible round.

**Every world.** `vendor/portals/` is the whole of Portals' release s8f now,
all 471 worlds (its README says what is and is not copied).
`js/portal-worlds.js` is Portals' own registry as plain data
(`tools/portal-index.mjs` writes it), and `endless.js → worlds()` deals from
it: a shuffled bag, refilled when empty, so every world comes round before
any comes round twice and none twice running. A new round starts with the worlds this save
has not ridden yet (`course(seed, from, seen)`, `seen` being
`golf3d.endless.worlds`; v1.355.0, the owner: "does the endless pick worlds
you haven't seen?" — it did not, every round reshuffled all of them). The seventeen tour worlds
lend their palette, stand-in set piece, hand-set scale and `hide` list; the
rest take the tour world nearest them in kind (`STAND_IN`, by media then
shelf). `backdrop.mjs` builds each world from its registry entry, as Portals
does, so a world's `nearThrough` and media come with it.

**The holes** (`endless.js → generate`, a function of seed and hole number).
The owner's ask (v1.184.0): "more varied and quality maps". A hole is laid
on a grid of 3.4-unit cells in *pieces* — one cell of lane, or a room two
cells square — and starts from a **shape** (`SHAPES`), never the same shape
twice running (`course → add` passes the last one):

- *lane* — four to eight cells that wind: north, then a run of at most two
  east or west, then north again (two turns the same way is a hairpin, and
  par knows it);
- *plaza* — a short lane opening into a room with the cup in it and
  something about the cup (`ROOMS.plaza`: a block in front of it, a ring of
  posts with two missing, a mound, a bowl, bumpers, bunkers, a long blade);
- *room* — a room half-way, with a centrepiece to get round (`ROOMS.room`:
  a block on its corner, a pinball table with kickers, a long blade, a
  field of humps, a baffle, bunkers), left ahead, across or out of the side;
- *fork* — a room with a divider down it: the door's own channel is the
  short way with something in it (gate, blade, posts, flipper, windmill),
  the other a bank further, with a belt or a hump in it;
- *hairpin* — out, across and back, the two legs sharing one kerb;
- *cascade* — a step or ramp down into nearly every cell;
- *pipe* — two islands with a cell of air between and a pipe from the
  first to the second, which stands higher or lower;
- *jump* — the pipe's gap with a launch pad (`sprung`) instead of a pipe:
  hit it with pace and the ball flies the gap on to the far island, mostly
  lower; too soft and it drops in (v1.300.0);
- *gauntlet* — a run of five to seven cells with one turn, something in
  every cell of it;
- *marathon* — a lane, a room to get across, more lane and a plaza at the
  end: a dozen cells and more, par five or six.

The long shapes, the jump and the machines below are the owner's ask of
v1.300.0: "a bit more diverse … some harder or longer, with some obstacles,
some decor". The grid is eleven cells wide and fifteen deep for them.

Pieces are laid where the last one left off, only on free cells, never
south of the tee's row (the seat is behind it) or more than four cells
either side; a blueprint that will not fit is dealt again. Each piece is
level, a step down, or (a straight cell) a ramp. Straight cells may hold one
thing from `THINGS` — twenty-one of them, from bumpers, posts, a slalom, moguls
and a bunker to blades, gates, a funnel, slingshots, a camber, a windmill, an
unrailed plank and a flipper, and from the adventure shelf a speed strip
(`rollover`), a wall with a door in it or two (`aperture`) and a
loop-the-loop in a housing that leaves no way on but the ride (Loop the
Loop's, fitted to a cell; `tests.html` fires a sweep at it to prove it) —
dealt more often, and the harder ones only,
the harder the hole (`d`, below), and never the same one two cells
running. Every edge that neither leads on nor lies inside its own room gets a
kerb (segmented along a ramp; where two pieces at different heights sit side
by side, one kerb from the lower floor to a rail over the higher), and every
corner with nothing round it — the outside of a turn, the ends of the lane, a
room's far corners — is cut off the hole's own way (v1.187.0, the owner:
"90 or 45 or round or a mix. Variation is the key"): rounded (`pad.round`,
a drawn curve of kerb), at forty-five degrees (`pad.cham` names which of the
`pad.round` corners are a straight chord instead — `physics.cornerCut`,
`render.slabShape`/`roundedOutline`/`ontoRound` read it), left square, or
each corner its own of the three (`hole.endless.corners`). A piece whose
ground is shaped against its kerbs (a mound, a dish, a camber) has all of
its kerbs raised and sunk together by the most it rises and falls along its
edge (`pieceShape`), so a step in a rail falls at a joint between pieces.
A quarter of holes have timber kerbs. The cup cell is plain, a bowl, a mound,
guarded or between pot bunkers.

**A cup on a mound or in a dish** (`land`, v1.187.0 — the owner's screenshot:
a square of level turf standing out of the old mound with its sides showing).
The cup's flat patch is a square (`render.js → addTerrain`, `CUP_PATCH`),
and the old mound was level only for 0.75 round the cup, so the patch's
corners stood out of the slope. Now both are a filled ring (`courses.mesa`,
negative for a dish): level for `CUP_TOP` (0.85) all round the cup, then a
raised cosine down or up over as much as `CUP_RUN` (1.8) — but never as far
as the joint the ball came in by, or the carpet steps there by the mound's
height. The pad is drawn on a 0.2 grid (`pad.res`; `TERRAIN_FINE` is the
floor for a pad that asks), and the renderer shrinks the patch to whatever
of it is level (`levelSquare`), so a cup on uneven ground anywhere gets a
smaller flat square instead of a step. Par is two plus one each for length (and
another past eleven cells), four turns, two hard things, a hairpin, and a
jump or a marathon; at most six. A room may hold a turntable now as well.

**How hard a hole is** (`paceFor`, v1.355.0 — the owner: "Endless holes are
a bit too easy. Not every hole has to be ace-able … vary the length and
difficulty"). `d` climbs over the round (`0.25 + n / 9`, full by hole seven),
and each hole after the first rolls a tier on top: *easy* (a fifth: a third of
the climb, only lane, plaza, cascade or hairpin), *mid* (two fifths: most of
it, laid a little longer) or *hard* (the rest: the climb plus 0.35, laid as
if 0.8 further on, weighted hard to gauntlets, marathons, forks and rooms, and
a defended cup — a mound, posts or pot bunkers, never plain or a bowl). The
tier is `hole.endless.tier`. Measured with the bot over 84 holes: aces 33% →
24%, strokes a hole 1.96 → 2.31, hard holes aced one time in eight.

**The gardens** (`gardens`). Round every hole float two to four lawns of its
own, a step or two under the lane beside them, each with something on it:
trees, firs, palms, an outcrop, a bench, barrels and crates, a windmill —
picked by the world (firs in the snow, palms by the sea, rock in space,
clutter indoors). They are `oob` and drawn as the grass they are
(`pad.lawn`, `render.js → addTerrain`/`addPad`), kept a margin off every
kerb, away from the tee's seat and never beside an unrailed plank.
`turntable.html?course=endless&seed=<n>&n=<k>` photographs six holes of a
round from hole k. Built with `portals.world()`, so every
lane is open, unstaked and hung in the air. `tests.html → ENDLESS` plays
three dozen with the bot.

**The ride** (`backdrop.mjs → drift`). A place with `drift: true` is not
fitted once: every frame the seat behind the tee is put on the world's flight
`DRIFT.PACE` of the world's own cruise further along, the lane hanging
`DRIFT.DROP` (0.15) of a seat under the line — so the line runs about through
its kerbs, in the room Portals keeps clear (at 0.55 it rode among whatever is
under the flight: on the water, on the snow) — and the heading follows the
line a little behind so a bend swings the world round the hole. The world is
cut only a fifth of the way to the ball, not half (`render.js`, where `clear`
is worked out): a cut that moved with the ball sliced the ground under the
lane into a flat edge with nothing behind it. The rest of the half is pushed
behind the hole by the plate (`pushNear`) instead of cut away. The world's clock
is the ride's `u`, so whatever Portals animates along the flight animates.
The scale is the hand-set one for a tour world, and for the rest
`autoScale`: the room under the flight (downward soundings) and over it
(upward ones, for a ceiling), the middle of a dozen along it, or, with
nothing under it at all, how fast Portals flies it.

**Two ways into the next world**, as in Portals:

- *Too slow:* the flight ends in a portal. `game.js` puts the next hole's
  world on `place.next` and builds it aside (`prepareAhead`); once built the
  world's own portal shows it (the engine's `_renderPortal`, driven by
  `backdrop.mjs → portalFor`), and the lane rides through, ball and all.
  Everything is carried over by the engine's crossing matrix (exit → next
  entry), the old world is disposed, and the game hears `g3-world-cross`
  (`endless.crossed` deals the next hole again, elsewhere). With the next
  world not built yet the ride slows and stops short of the portal.
- *Holed:* the dive into the cup, like a tour hole, into the next hole
  in the next world.

**The run** (`endless.js → RUN, purse, pays`). A run starts with ten strokes.
Every stroke and penalty spends one, a holed ball pays the hole's par back (one
less after every six holes, never under one) and a pick-up pays nothing; out of
strokes with the ball not holed, it is over. `game.js → atStake, spentOut`. The
bar reads **Pays 3** and **7 left** in place of par and strokes, and Restart is
off. The numbers come from dealing it to made-up players, not from real ones:
five holes for a weak one, ten for one who mostly makes par, twenty for a good
one. The card's **Ride on** goes on with nothing at stake, the way Endless was
before; pass and play and the caddie's rounds are always that way. A run is held
like any other round (above) by its seed and `made`, the worlds its holes were
built for, with the strokes already spent on the hole.

`golf3d.endless` keeps the longest run (`best`), holes played and worlds seen,
which the picker's line reads. A world that fails to build is dealt round. The
intro flyover does not use the world's line for a riding hole (`line()`
returns null), since the line moves.

## The showcase: the game in eight holes

Ninety holes is a lot to walk before you know what is in them, and
the order they are written in shows you six holes of one kind of golf before it
shows you a second. The showcase is the other way in, and it is what a new game
plays: **two holes from every kind, eight in all, each out of a different
course**, mini golf first and the long game last. Every hole is drawn in its
own course's world and under its own course's sky — the parlour's neon, then
the ice house, then a heath — and a new deal comes every round.

`courses.js → dealShowcase(rng)` makes the deal and hands back an ordinary
course: an id `courseById` answers to (`'showcase'`), a list of holes, a par.
Three fields on it are what the rest of the game asks about:

- **`from`** — the home course and number of each hole. The sky
  (`weather.pick`) and the drawn plan (`minimap`, cached by course and index)
  are keyed by those, so a hole is the same hole wherever you meet it. Handing
  either the showcase's own id would have cached hole 3 of one deal as hole 3
  of the next.
- **`themes`** — the world each hole is drawn in; `game.js → themeAt` reads it
  where it used to read `course.theme`.
- **`isShowcase`** — for the scorecard (each hole's home course under its name,
  and "Deal another showcase" where a course offers the next one) and for the
  record, which is **against par** (`recordRound(…, { byPar: true })`): two
  deals add up to different pars, so the fewest strokes would only ever be a
  record of the easiest deal.

It is not in `G3.COURSES`: nothing lists it, the draw cannot hand it out and
`nextCourseId` never reaches it. It is reached by name — the button over the
picker's tabs, leaving the demo, a page opened without a course, and
`?course=showcase` (with `&hole=` as anywhere else). `courseById('showcase')`
deals the first time it is asked and then keeps that deal, so **Play again**
is the same eight holes; a fresh deal is `game.js → newShowcase`. The button
does not deal another when the round behind the list is a showcase nobody has
started — that one is the one on offer.

`tests.html` deals sixty and holds every one to the shape (two of each kind, in
order, eight different courses, each hole the hole it is at home and drawn in
its home world, never the playtest), checks that the dice change the deal and
that every course can come up, and that a showcase record goes to the round
furthest under par rather than the shortest.

**Three showcases, not one** (v1.189.0; the owner: "the long game is a bit
hidden"). `G3.SHOWCASE_KINDS` lists them and the picker has a button each:
**Showcase** (the eight above, id `'showcase'`), **Mini golf** (six holes, two
each of mini, crazy and adventure — `'showcase-mini'`) and **Long game** (six
long holes, one a course — `'showcase-long'`). Each id keeps its own best
against par; `courseById(id)` deals whichever is asked for and keeps it while
it is the one in play (`G3.SHOWCASE`), and `?course=showcase-long` works as
anywhere else. `dealShowcase(rng, save, id)` deals all three the same way —
next section.

**Shuffled, with a grid hole, and never the last deal again** (v1.291.0; the
owner: "does the showcase always start here? … it can mix, doesn't have to
start with the mini golf … the whole point is to see multiple parts of the
game"). The all-kinds showcase is now seven holes: its two of each kind plus
**one hole off a fresh Challenge deal** (filed under that deal's
`challenge-<seed>` key, which `courseById` answers with that deal without
touching the Challenge in play), and the seven are **shuffled** (`mixDeal`)
so no two of a kind sit side by side; `groups` on the deal says which kind
each hole is. The mini and long showcases keep their filed order. And a
live deal remembers what the last few dealt (`G3.showcaseRecent`,
`localStorage` key `g3-showcase-recent`, the last 21 holes): those holes
sit under every star tier in `dealHoles`. Stars alone could not move the
deal on, because autoplay and the demo earn none — so every autoplay
showcase was dealing the same unstarred holes (Seaside Green, just rebuilt,
first every time). A seeded deal (the tests') neither reads nor writes it
unless it is handed a list.

### Handicap

The owner asked for "handikap system so you can follow that over time with a
graph. Do the Swedish system", and for **two in total**: `golf` (long game,
Multiverse and real courses together) and `mini` (Classic, Adventure and
Challenge). Sweden has played the World Handicap System since 2020.
`js/handicap.js` is the arithmetic, `scoring.recordHandicap` puts a finished
round in `save.hcp[kind]`, and `game.js → drawHandicap` draws the sheet (from
the menu, or from a finished round's card).

The real rules, as written: start at 54, which is also the maximum; result =
113 / slope × (adjusted score − course rating); net double bogey a hole at
most; the best 8 of the latest 20, with the published table for fewer (nothing
until three rounds); 1 or 2 off for a result 7 or 10 better than the handicap;
the soft cap at +3 and the hard cap at +5 over the year's lowest.

Ours, because the game is not a club:

- **Six holes count**; the real minimum is nine. The holes short of 18 are
  filled with the expected score, as the 2024 rule does for nine. The R&A does
  not publish that table: `0.52 × handicap + 1.2` a nine is a fitted estimate.
- **Drawn courses have no rating**: par and slope 113 stand in.
- **Real courses use the ratings in `RATINGS`**, men's, for the tee nearest
  the game's length, read from club pages and course directories that disagree
  by a point here and there. Nines take their share of the 18. Sveg's was not
  found and is worked out from its length. A new real club needs a row there;
  `tests.html` fails without one.
- **No stroke index**: the odd strokes go to the longest pars. No playing
  conditions adjustment, since there is one player.

The golf handicap also sets how long the clubs are on the real courses
([REAL-COURSES.md](REAL-COURSES.md#equipment-on-real-courses)).

A round counts where `finishRound` would keep a record, never for Endless, a
single hole or a showcase that mixes mini golf with the long game. Rounds from
before v1.440.0 were saved without a date and are not in the graph.

### Stars, and the dice leaning towards what you have not played

Every hole gives up to **three stars**, the same as the 2D game next door:
three under par, two at par, one for holing out, none for a pick-up
(`scoring.js → stars`). They are kept per hole in the save
(`save.holes['<course>:<index>'] = { plays, best, stars }`), keyed by the
hole's **home** course — a showcase hole is filed where it lives, so its stars
are the same wherever you meet it. `game.js → noteHole` writes it as each hole
ends: the play is counted for any human round (pass and play counts a hole
once), the stars only where `finishRound` would keep a record. The demo, a
caddie session, a dealt Challenge hole and an editor playtest write nothing.
The banner shows the hole's stars, the picker shows each plan's best and each
course's total, and the showcase button the total over every course.

`plays` is what the dice read. A hole weighs `1 / (1 + plays)²` — never played
is four times as likely as once, nine times as likely as twice, and never zero
— and a course weighs its holes' average, with a save from before hole counts
falling back to its rounds. `randomCourseId` (every shuffle mode, the
end of a shuffled round, `?course=random`) picks out of the mode's draw by it.
With no save, or everything played alike, the weights are equal and the pick
is exactly the even one — `weightedIndex` gives `floor(n × length)` to the
digit, which is what the older tests holding the dice still check.

**A showcase goes by stars before plays** (v1.189.0, `courses.js →
dealHoles`). The owner's order: holes with no stars on them first (never
played, or picked up), then the one-star holes, then the two-star ones, and
only once every hole in reach has three is it the plain draw by play count.
Each pick takes the lowest star tier left; inside it, a kind with fewer holes
in the deal yet, then a course not in it yet, then `holeWeight`. So the tier
outranks the spread: with four unstarred holes on one long course, a long
showcase deals all four of them. The button's line says which it is doing
and carries the stars won over what it deals from.

## The main quest: every course of a kind, in order

(v1.292.0; the owner: "when you finish a course you should get the option to
start the next one in the line — a main quest mode where you do all the
courses in order per type".) Three tiles under the showcases, one per kind —
**Classic**, **Adventure**, **Long game** — each naming the course it plays:
the first in that kind's line (`courses.js → questLine`, the picker's order,
never the playtest) without a finished round in the save
(`questProgress`, done = `save.courses[id].rounds > 0`), with how many of the
line are done. Once all are, the tile says so and plays the line again from
the top (`game.js → drawQuest`, `takeQuest`).

A finished drawn course's card now says **Next in line: …** and a press
starts it (`G3.nextInLine`: the next course of its kind, the next kind's
first after a line's last, round to the start after the very last). It used
to open the list with the next course picked, one press short. The real
courses are a fourth line, `questLine('real')`: only those at quality 2 or
more, single-course clubs first, played from the button on the Real courses
card, and going round among themselves. They are not in the Long game's line.

**The road** (`js/quest.js`, the card at the top of the picker) deals all the
lines in turn, and since 2026-12-22 the real courses come up twice a lap (the
owner: "the real courses should be part of the main quest as well"). Before
that they were 26 long-game stages in a row at the very end, raw scans
included. Progress is kept by stage key, so a road re-dealt round a new course
keeps every finished stage, and only sends the player back for the ones not
played yet.

Since 2026-12-26 the road has two parts (the owner: "perhaps we have all the
new / less refined maps in the end of the main quests. You can have the good
real courses maps as part of the main quests though"). The **main quest** is
the list `MAIN` in `quest.js`, picked by the owner's scores; everything else
follows as the **extra stages**, dealt the same way. A new course or world
lands in the extras by itself. When a copy of scores lifts a course, move its
id into `MAIN`; the comment over it says what earns a place. It opens on two
mixes, **Surf to Space** and **Turtleback Trials** (`MIXES`), each nine of the best holes
from nine courses. The first is the tutorial, by what each hole asks rather
than by text: roll it, wait for a gap, hit it hard, ride what moves, swing over water, weigh it,
bend it, a real hole, then the showpiece. The first hole is a plain one with
its flag in sight (the owner, of The Bowling Green in that place: "The absolute
first one could be Abit simpler"). The second was The Marble Run until
v1.594.3, when the owner asked for another World Tour hole there. Keep that order of lessons when a hole in it
is swapped, and swap one that is scored down. Each hole is named beside its
number and the suite holds them to it, so a hole replaced at home has to be
chosen again; a Challenge hole is taken from `challenge-library`, because a
deal's seed gives other holes when the library grows. A stage that is done can be
played again (the owner: "I should be able to play old courses by selecting
them"): its dot turns the card's button into "Play again", and its row under
All stages is a button. Only a better round replaces what is kept. Mastery comes
after both. Shuffle,
showcases, the tour, Challenge and Endless keep their own buttons.

## Challenge mode: strange shapes in a grid world

The button under the showcase. Six holes a deal: four **forms** and two
**functions**, out of a curated library (`courses.js → CHALLENGE_LIBRARY`).

The forms (`CHALLENGE_FORMS`, v1.564.0) answer the owner on the functions:
"They don't need to be strict math functions. I just want that style of
interesting geometric forms." Each is glass built into one shape you can name
from the tee, hung over nothing, so the edge is the hazard: *Pyramid*,
*Falling Discs* (roll off one on to the next), *Gear Train* (two wheels
turning against each other), *Spinning Plate* (a raft of glass that tips, with
a hole in it), *Halo* (tee on a banked ring, pin in the middle), *Glass Arch*,
*Ribbon* (an S banked on every bend) and *Corkscrew*. A form is a `make()` that
returns what `build` takes. Glass that all floats gets no bank of land under
it (`render-land.js → skirtPlan`). Out at the same time, as dull or too easy:
*Slingshot*, *Caldera*, *Crosscurrent*, *Waffle*, *Gravity Assist*.

The functions are fourteen families: sine seas (*Sine Sea*, *Long Swell*), crossed
seas (*Egg Crate*), lattices (*Quasicrystal* — five seas at
five-fold angles, a pattern that never repeats — and *Honeycomb*, three at
sixty degrees), ripples (*Stone in a Pond*, *Bullseye*, *Two Stones*),
saddles (*The Pass*, *Shoulder*), wells (*Twin Wells*), a
hovering tee (*Hover*, *High Wire*), spirals (*Whirlpool*, *Galaxy*), roses
(*Four-Leaf*, a clover of hills round the cup with one square on the line,
and *Pinwheel*, five twisted blades whose valleys curl into the middle),
black holes (*Event Horizon*, *Binary*), holes in the floor
(*Swiss Cheese*, *Bridgework*), lemniscates (*Infinity*, tee in one loop of a
figure-eight wall and cup in the other, the wall low only where the loops
cross; *Figure Eight*, a ditch you hop or ride round), terraces (*Ziggurat*,
four squared steps with soft risers up to the cup on the roof; *Amphitheatre*, the back row
down to the stage) and a cone with the cup in the crater (*Volcano*). Every variant's numbers and cup were chosen by hand; a deal
(`dealChallenge`) picks four forms and two families, one variant of each,
so every round is different and every hole in it has been looked at.
`turntable.html?course=challenge` photographs the whole library at once.

- **The ground** is `pad.field`: closed-form terms (`wave`, `ripple`, `saddle`,
  `gauss`, `spiral`, `rose`, `lemniscate`, `terrace` — physics.js lists what
  each one is) with closed-form gradients, faded out by `pad.calm` round the cup
  and the tee so a cup is always cut into flat ground wherever it lands
  (`physics.js → fieldAt / calmAt`). A variant can narrow its calm
  (`calmR`) where the feature has to come close to the cup, and a tee already
  on level ground — a terrace's bottom tread, which sits at −a rather than at
  the field's zero — says `teeFlat` and gets no calm, which would otherwise
  lift a mound round it. Some variants also say what the run-off past the
  play area does (`edge`): rise into a lip so an overhit comes back, fall
  away so it is gone, or roll in dunes. Keep a falling edge above the neon
  theme's floor (`surroundY` −2.4), or the floor shows through it as black
  patches. Most tees sit off to one side, so the line is not the hole's
  middle. The suite checks the gradient against a
  finite difference, that a seed deals the same six twice and another seed
  does not, that a hundred and sixty deals reach every variant, that every cup in the
  library is on flat ground, and that the bot holes every variant.
- **The floor is glass** (`kind: 'glass'`): quicker than a green, holds less
  of a slope, no grass. Dark, glossy, faintly lit from inside.
- **The look is the `neon` theme**: a violet-to-magenta sky, a black floor
  ruled in cyan out to the fog, pink lines drawn over every pad following its
  height (`render.addGrid` — the lines bending over a wave are how you read
  it), glowing rails, and a grade of its own over the weather's, because a
  clear sky's bloom spread the lines across the whole floor as a violet wash.
  **Its weather** (v1.98.0) is what survived being tried under every kind
  there is: clear, fair, a golden hour that turns the sky the peach of a
  vaporwave sunset, and rain and drizzle drawn in the theme's own cyan
  (`theme.rain`) — white streaks over the grid read as a fault in the picture,
  neon ones under the bloom as the city in every film it quotes. Rain may only
  move this sky a fifth of the way to its grey (`theme.tintScale`, per weather,
  read by `render.tintScale`), or the dark behind the glow went lavender and
  the lines stopped glowing. Overcast, mist and dust are out for the same
  reason.
- **The effects** (`render.hitAt`, `stepWake`): a rolling ball leaves a
  boat's wake — a V opening at the Kelvin angle off the trail behind it,
  feathered into little crests, with faint transverse ripples inside — and a
  firm landing or rail hit sends one ring out through the floor (a pinch of
  cyan sparks only when it is hard). Both are drawn by the glass shader itself
  (`gridGlass`), off the same world position as the grid: the wake reads the
  ball's last few units of trail as breadcrumbs and finds the nearest stretch,
  so it pushes the lines aside exactly on the surface at any curvature. Until
  v1.74.0 these were flat rings laid over the floor with the depth test off —
  on a wave, a flat disc hanging over the hills that ignored the grid — plus a
  fistful of sparks on every bounce.
- Played out of the lofted mini bag. Records are kept against par, like the
  showcase's. "New ground, new cups" deals again; Play again replays the deal.
  Each deal's plans and skies are keyed `challenge-<seed>`, because hole 3 of
  this deal is not hole 3 of the last.

## Demo mode: the game playing itself

Open the page without naming a course and nobody is dropped into the course
list any more. The caddie is already playing — a course drawn at random, a hole
out of the middle of it, the flyover, then shot after shot — under a title and
a **Start game** button. Press anything at all and the demo stands down: a
fresh [showcase](#the-showcase-the-game-in-eight-holes) is dealt, and then the
rules if you have never read them, the course list if you have — with the
showcase at the top of it and loaded behind it. It is an arcade cabinet's attract
mode, and the shape is borrowed wholesale, down to going back to it when the
room empties: leave the course list alone for `DEMO_IDLE` seconds and the demo
comes back.

What is playing is `js/bot.js` — the same greedy player as
[Autoplay](#the-caddie-autoplay), walking a course through the same `tickWalk`,
driving the same club, aim, meter and strike a thumb does. Nothing is scripted
and nothing is a recording; the sixth stroke of a demo hole is chosen from
where the fifth actually finished. What differs from Autoplay is only whose
round it is and where the walk goes next: Autoplay plays the round you are in
and hands on down the list, and this owns its rounds outright, deals itself
another at random, and throws every score away.

Three rules hold it in place, and all three are about not being in the way.

- **It never interrupts a game.** The only screen it may take back is one with
  no stroke on it — a course list nobody has picked from, or a tee somebody
  walked away from before playing. Play one shot and the idle clock stops
  existing for the rest of that round; the rules and the scorecard are out of
  bounds for it too, because those are things somebody is reading. That test is
  `idleReady`, and it reads the round rather than the clock.
- **Anything leaves it, and leaves it only.** A key, a press, a wheel, the
  button. The press that ends the demo is spent ending it — the listeners sit
  in the capture phase and stop the event there, so the first thing you touch
  starts a game rather than also swinging the camera or muting the sound on the
  way past. A mouse merely crossing the window resets the idle clock without
  starting anything, which is what makes a wait as long as 45 seconds mean
  something: a reader with a hand on the mouse is not an empty room.
- **A machine that asked for less motion does not get a demo it never asked
  for.** It reads `flyWanted()`, so `prefers-reduced-motion` skips it exactly
  as it skips the flyover — and, just as importantly, a player who has pressed
  the ✈ chip to ask for the sweep *back* gets this back with it. That second
  half is the newer one and it closes a real hole: `reducedMotion()` is a
  machine's default rather than anybody's decision, and until the demo read the
  same three-state answer the flyover has, a player on a reduce-motion machine
  had no way to turn the demo on at all — no chip, nothing but `?demo=1` typed
  into the address bar. `?demo=0` and `?demo=1` still outrank both, and so does
  any `?course=` link, because that is somebody who has already chosen.

Nothing it does reaches the card. `finishRound` is never what ends a demo
course — `demoNext` is, and it deals another — so no round is recorded and no
personal best moves. Nor does watching it cost you one later: the flag that
stops Autoplay's rounds being recorded is set by the press on the chip, and
the demo never presses it. The
scoreboard above the course still reads live, which is the one thing a cabinet
does show you: strokes going up on a hole you are not playing.

The chrome fades for the length of it, the same way and for the same reason it
fades under the [flyover](#the-fourth-camera-which-is-not-a-seat) — a meter,
a dial and a club are answers to questions about a shot of yours, and on this
screen there is no shot of yours. The banner goes with them: the caddie holing
out is not your birdie, and a card announcing one would be a lie. The title
card itself sits low on the stage and small, for the same reason: the hole, the
ball and the line of the shot are in the middle of the frame, and a card
centred on them covers the only thing worth watching.

### Seeing the ball on mini golf

Every mini hole was played through at phone size with the eye's line to the
ball measured each frame (v1.543.0); on a third of them something stood in the
way. Four things keep the ball in sight now, all in `render-camera.js`:

- **`wallLift`** — every still wall, and any ledge within a stride and a half of
  the ball, lifts the seat until the line clears it, but never to a view steeper
  than `WALL_STEEP`. It goes through `easedLift` with `sightLift`'s own.
- **`stepScreens`** — a tower the ball goes under (the mill and its sails, the
  lighthouse, the round window's board) is drawn see-through while it hides the
  ball. The builder calls `DW.addScreen(group, from, box)` for the meshes it has
  just added; they must not be batched (`R.standing = null` while they are made).
- **`stepGhost`** — where neither helps, the ball's shape is drawn through what
  hides it, in the course's machine colour. Always on while the ball rolls on a
  folded hole.
- **`foldCamera`** (`render.js`) — a carried seat that is blocked at its whole
  length comes in on the ball (`FOLD_NEAR`), and cuts there: every seat between
  is inside the slab. The closer it comes the more it looks at the ball itself,
  not ahead of it. (Every Way Up has the steady camera instead.) `faces.deck` keeps the seat over the deck under the ball and
  lets a close seat stand further out (`FOLD_OUT`): for holes round the outside
  of something, not for rooms. Last, a rolling ball is held inside `FOLD_FRAME`
  of the picture: the look turns only as far towards it as that takes.

The mini worlds had the same pass in v1.544.0. `boards: true` on a hole makes
its side boards of `TALL_BOARD` and up screens as well (The Marble Run); out of
a portal the held seat turns with the ball (`watchWarp`); and the ball's shape
shows through moving things too (The Level Crossing's trains). The shape is made
with the hole (`makeGhost`), so that `warmPrograms` compiles it: made when first
wanted it was a stall in the middle of a putt, which `shader-tests.html` caught.

A shallow corner in a chain of rails is lit as a curve (`railJoins`,
`SMOOTH_TURN`), which is what a traced outline's kerb (Curio Hall) needs.

### The camera nobody is sitting in

The seat behind the ball is the one seat a demo does not need. Nobody is
aiming, and what a demo is *for* is the hole — which is a shape, best read from
off to one side and moving. So `R.cam.mode` goes to `demo` for the length of
it, and `seatFor` gains a fourth answer: stand back far enough to hold the
whole hole with air around it, tilt down about forty degrees so it still reads
as three dimensions rather than as a plan, and turn slowly round it —
`DEMO_CAM.SPIN`, a full revolution in about eighty seconds, on its own clock
rather than the world's, because the world stops for a moment every time the
bot thinks and a camera that stopped with it would say so.

The long game is the case that shapes the rest of it. A par five does not fit
in one frame at any distance worth looking at, so past `DEMO_CAM.HOLD` the look
point walks from the middle of the hole towards the ball, and the camera comes
*in* as it does — standing back far enough to hold a hole while looking at a
ball halfway down it frames a field of grass with a speck in the middle. None
of that walk is smoothed here: `updateCamera`'s own lerp is what smooths every
seat in the game, and this is a seat like the others.

Two things ride along with it. The air is lifted most of the way to the
overview's (`DEMO_CAM.LIFT`), because a camera thirty units back is looking
through fog chosen for one standing on the green — but only most of the way, so
a hole in the rain still looks like a hole in the rain. And the modelled bag is
put away, for the same reason the flyover puts it away: a bag of clubs pinned
to the corner of a shot from forty units up is the one thing in the picture
that says the camera is not really up there, and there is nobody here to pick a
club out of it anyway.

## Weather

Every hole has a sky of its own, and it is the same sky every time you come
back to it. Eight kinds — clear, fair, overcast, drizzle, rain, mist, golden
hour and a dust haze — each of which is a cloud cover, a fog distance, two
light intensities, a colour to pull the sky and the horizon towards, and a
colour grade. Courses draw from their own list: a quarry does not get sea mist
and the works, which is already after dark, does not get a golden hour.

**None of it touches the simulation.** Wind does not push the ball, rain does
not slow it, and a hole in the mist plays exactly as it does in the sun. That
is the point: the weather changes what a hole *feels* like without changing
what it *costs*, so a personal best still means the same thing whatever the sky
was doing. `physics.js` has never heard of `weather.js` and `tests.html` does
not load it.

**It is dealt, not rolled.** The kinds are shuffled once per course off a seed
made from the course id, and the holes are dealt off the top of that deck — so
a six-hole round sees six different skies, in an order that is the same one
every time. The first version hashed the hole number and took it modulo the
list, which is the obvious thing and was wrong: six samples of a six-way choice
repeat about as often as they do not, and a course whose first two holes are
both *Clear* reads as a course with no weather in it at all. One rule sits on
top of the deal — **hole one always gets a sky you can see it in**, because it
is what is behind the course picker on a first visit and opening a round in the
rain is a poor advertisement.

**The real courses roll theirs** (v1.473.0). Each round on one gets one sky for
all its holes (`weather.js → roll`, odds in `REAL_ODDS`), never the one just
played. The back nine after the front, or a restart before a hole is done, keeps
it, and the built ground with it. They also wear a calmer grade (`REAL_LOOK`):
the ordinary contrast and saturation crush the blue out of real grass, which
turned it acid at noon and brown in the golden hour. Look at a real course under
`golden` as well as `clear` before calling its colours done. Wind and play are
the same under every sky (`G3.windOf`).

`?weather=rain` fixes it for a whole round, and `W` cycles through what the
current course can plausibly do. Changing it rebuilds the hole rather than
tweening, because half of the weather is uniforms and would tween beautifully
and the other half is baked into materials and would not.

### The wind

One vector — a bearing that wanders and a speed that gusts, three sines with
periods that do not divide into each other — and everything answers to it:

- **the flag**, which is the only instrument on the course telling you what the
  air is doing. It streams downwind, ripples faster and deeper in a gust, and
  on a still day the whole sheet sags towards the ground. The readout under the
  hole name is the same number the cloth is answering to.
- **the rain**, which slants with it, and the volcano's sparks. (Pollen and
  grit drifted over the bright courses until v1.595.0; the owner did not love
  "the floating white dots".)
- **the sea**, which gets choppier as it gets up, and the **clouds**, which
  ride it a good deal faster because they are a long way off the ground.
- **the sound bed**: one looping second of brown noise through two filters, a
  narrow lowpass for the air and a bandpass up in the sibilance for the rain,
  with the wind's cutoff and gain on slow LFOs so it breathes instead of
  sitting there. It never restarts — changing the weather ramps the gains and
  leaves the loop running, which is why a squall can arrive without a click.
  It also runs at about a third of the level it used to; see below.

### What each kind is made of

- **Rain** is a shader. Each drop is a two-vertex segment and the vertex shader
  falls it, wraps it in a box that follows the camera, slants it into the wind
  and stretches the tail along the direction it is going. The buffer is written
  once and never touched again; the only thing crossing the bus per frame is
  the clock. It also lands on the water — see below — and wets the ground,
  which is one number handed to every pad material: darker, and shinier.
- **Mist** is four buckled sheets at ankle, knee and waist height turning
  against each other. Flat ones were the first attempt and a dead-flat sheet
  crossing a raised green cuts it in a dead-straight line; a couple of sines
  through the vertices make that intersection a wandering edge, which is what
  fog against an object actually looks like.
- **Birds** are two triangles apiece, hinged down the middle and flapped by
  moving four vertices. A flock costs less than one of the rails and it is what
  stops a clear sky reading as a painted ceiling.

## Rendering

`render.js` is the only file that draws the course. (It is not the only one
that knows three.js exists — `bag.js`, `weather.js` and `postfx.js` do too, and
that is the point of them being separate files: one draws the world the
simulation knows about, and the others draw furniture, air and the picture
afterwards.) Everything it draws comes from the same data the simulation
reads: pads are boxes sheared by the
pad's own gradient (a shear keeps the vertical edges vertical, so a tilted pad
still meets its neighbours), and a pad's underside reaches the surrounding
ground so a raised green reads as a plateau rather than a slab in mid-air.
Boards are the exception and stay thin — a jetty should look like a plank, not
a causeway.

A pad standing on *another pad* is the second exception, and it had to be
found the hard way. courses.js says what a pad is and never what is underneath
it, so the underside reached the surrounding ground whatever was in between —
which on Tabletop, whose green is a metre up on an apron that runs beneath it,
meant a metre and a half of side wall driven straight down through the apron:
two surfaces crossing inside each other, and a seam flickering along the
intersection wherever the depth buffer could not choose between them. From the
overview, the one view that puts a raised green against the ground beside it in
every frame, that seam was the first thing the eye found. So the slab stops at
the first surface below it instead — the highest pad whose footprint this one
overlaps, measured across the overlap rather than at a centre that may not be
inside it, so a ramp underneath is read where it actually passes, and a pad
with a cup in it is never cut shorter than the cup is deep. A pad over water,
or over nothing, finds no support and reaches the surround exactly as before.
Of the eighty-six pads on the five courses exactly one is affected, which is
the point: this is a fix for a case the data allows and the author used once.

Textures are drawn into canvases at load: grass, sand, planks and rock. No
image files to ship and no requests to fail.

**A surface texture is shared, and the tiling lives in the geometry** — and it
is anchored to the world, not to the pad. It used
to be the other way round, and that is worth writing down because it looked
right. Each pad cloned its own copy of the grass with `repeat` set to that
pad's size — which is one GPU texture per pad, so The Reach, at eleven pads,
uploaded twenty-three 512² canvases and threw all of them away on the next
hole. But the tiling is a property of the *pad*, not of the texture, so it now
lives where the pad does: the UVs are scaled when the geometry is built, and
one texture serves every pad of a kind at every size. `textures.SCALE` is the
one number the two halves have to agree on, which is why it sits in
`textures.js` next to the textures rather than in `render.js` next to the
geometry. The same argument applies to the materials, so there is now one per
surface kind and one per coat of paint, rather than one per pad and one per
rail. On The Reach that is 23 textures and 59 materials down to 3 and 20, and
a hole that builds in a third of the time. The grass is redrawn when the
*theme* changes rather than when the hole does, which is most of that: it is a
512² canvas with five thousand blade strokes in it, and six holes of a course
were each paying for their own copy of the same one.

Anchoring those UVs to the world rather than to the pad came later and is the
subject of [the mower](#the-mower) below: a pad-anchored tiling restarts its
pattern at every seam, which on a fairway means the mow bands stop and start
again at each join.

The exception that proves the rule is the green's bump map, which tiles finer
than its colour map. That is a *ratio* rather than a pad size — a constant —
so it is the one texture that still carries a `repeat`.

The green is the one surface the camera is always looking at, so it gets the
most attention — broad mottling so the tiling does not show as a grid, a mat of
blade strokes, and a bump map of the same blades so the light rakes across it.
The fairway is the same sheet redrawn with the mower's bands on it, soft-seamed,
at the width its own tiling wants ([the mower](#the-mower)). It is also the only surface on Phong rather than
Lambert; a little sheen is the difference between mown grass and green paint.

### The grass stands up

All of that is a picture painted flat, and a painted picture of grass stops
convincing anybody the moment the camera drops to ball height: the green has no
silhouette, and its edge against a rail is a razor line. So the greens are
**shell textured** — the oldest trick for drawing fur in real time, and the one
technique in here that is not a texture.

The pad's own outline is drawn again six times at rising heights, all six
within twelve centimetres of the surface, each wearing the same blade sheet.

**Where a green or a bunker is laid into that ground, the mat is cut to the
outline rather than to the grid.** The blades are a sixth of a unit tall and an
inlay sits twelve millimetres above the ground, so one surviving triangle is a
tuft standing in the sand: the grass may not keep anything inside the rim. It
used to lose every triangle with so much as a corner under one, which left a
grid cell of bare ground all the way round every disc on the links — a pale,
stair-stepped ring cut to the terrain mesh instead of to the thing it was meant
to collar, and it read as a mistake because it was one. Now a triangle wholly
inside goes as before, and one that straddles the rim keeps its place with each
corner that fell inside pulled radially out onto the outline and back down onto
the height field at its new spot. The mesh is indexed, so a corner moved for one
triangle moves for all of them and the mat cannot tear; what comes out is grass
that stops exactly where the green starts, on the same curve the disc is drawn
from.
What makes it work is one channel: **the sheet's alpha is a height field**, and
layer *n* of *N* keeps a texel only where alpha ≥ n/N. Every shell up the stack
keeps fewer blades than the one below, the tips are the last thing left, and
what the camera looks through is a field of blades with air between them.

**A blade is a smear, not a stroke.** The first version drew each blade as a
line of constant alpha, and that is exactly why it read as speckle: a stroke
with one alpha value is either wholly in a layer or wholly out of it, so every
shell was the same mat with fewer dots in it and nothing ever tapered. What a
blade actually occupies is a smear — at height *y* it stands at its root plus
its lean times *y*, narrowing as it goes — so the texel at the root end belongs
to the bottom of the blade and the texel at the far end to its tip. Which means
**alpha has to climb along the blade**, from nothing at the root to the blade's
full height at the tip, while the blade narrows. Do that and a low shell keeps
the whole smear, a high one keeps only the tip, and the mat tapers and leans at
the same time, for free.

That is one tapered triangle under a gradient per blade, ten thousand of them,
and ten thousand `createLinearGradient` calls is a quarter of a second. So the
blade is drawn *once* into a small sprite and stamped — rotated, scaled, and
with `globalAlpha` set to its height, which scales the whole ramp and so sets
the blade's height in one number. Under the blades is the **thatch**: strands
two texels wide and four tall written straight into an `ImageData`, dense
enough to hide the ground and low enough in the height field that only the
bottom shell keeps any of it. A million texels through `putImageData` is forty
milliseconds; forty thousand more little fills is not.

**None of it depends on the theme.** The blades are a pale neutral green and
the course's own colour arrives as the material's, so the sheets are built once
at start-up (about a tenth of a second) and never rebuilt — where the first
version redrew them on every change of course.

#### Where the blades give up

A cut-out has a distance past which it is a lie, and the stack used to keep
telling it. Once one pixel covers more ground than one blade, the mip the sheet
is sampled from has already averaged the air into the blades; the test then
keeps whichever texels happen to land above it and throws away the rest, so a
mat of grass comes apart into a stipple — one that crawls as the camera turns,
and that combs into hard sawtooth wedges on ground falling away from the eye,
where a pixel covers metres of it. On a parkland hole seen from the demo's seat
it made a hillside look shredded, and it made two neighbouring pads of the same
grass read as two different surfaces, because the dissolve is not the same on
any two of them.

So the splice measures it. `fwidth` of the world position is exactly how much
ground a pixel covers, and past `TURF_LOD.near` the shell stops cutting out and
starts closing up: at `far`, four times further on, its alpha is 1 everywhere
and the layer is the solid mat it was standing in for. The tips close first,
because the top shells are the ones testing hardest — a distant lie flattens
rather than thinning, which is what grass does to the eye anyway.

Both numbers are **resolutions, not distances**, which is the point of writing
it this way: the same hole keeps its blades further down the fairway on a screen
with the pixels to draw them, and gives them up sooner on a phone, and neither
has to be told which it is.

The colour needs a second half, though. What covers the ground once the gaps
have closed is the *top* shell, and the top shell is the lit tip of a stand of
grass rather than the whole of one — converge on its own colour and a frame
comes out a sixth brighter than it should be. So each material carries
`shellFar`, what that layer has to be multiplied by to arrive at the stack's
far colour, and the shader lerps to it on the same curve. The far colour is the
one number in here that was **measured rather than chosen**: it is the shade at
which a collapsed frame matches a supersampled render of the same frame, which
is what the aliased one had been failing to be all along.

`fwidth` is a derivative — core in WebGL 2, an extension in WebGL 1 — so the
shell materials declare `extensions.derivatives`. A shader that uses it without
declaring it does not compile on a WebGL 1 context, and a GLSL compile failure
here is silent (see "Why `shader-tests.html` watches the console"). The suite
is worth running with `--disable-webgl2` after anything that touches this.

#### Home Turf's 3D blades

(Since v1.587.0 the made-up long courses have them too, scaled by `bladeScale`.)

On Home Turf (`G3.realHole`), the address camera sits centimetres behind a
life-size ball and clubhead where horizontal shell slices read as flat flecks
and cut sideways across the club crown. Within a moving patch around the ball
(`R.bladeZone`, roughly ten metres out on High), `render-grass.js → addGrassBlades`
replaces the upper rough and fairway shells with a single opaque
`THREE.InstancedBufferGeometry` draw call of curved grass tufts
(4 splayed blades with one bend apiece, 12 triangles per tuft, zero `alphaTest`, zero `discard`, `noSSAO: true`
for full hardware Early-Z on mobile and desktop). The lowest shell (`shellF == 0`)
closes into a shaded root floor under the blades, while upper shells fade back
in across the outer rim. At shallow angles a pixel can span enough ground
to close even the nearest grass layers. Keep the same fade on the solid
coverage so those layers cannot cover the individual blades again.

The patch must not be seen as a patch, and three things made it one (the owner,
v1.450.0: "like a ring around the ball that updates"). Keep all three when the
grass changes:

- **Same brightness inside and out.** Fairway shells close up came out up to 40 %
  darker than the patch, and darkest just short of the LOD, a dark band round
  the player. On Home Turf (`REAL_FLOOR`) the shells take most of `shellFar`'s
  tone at every distance (`TURF_LOD.toneMin`) and the lowest one is always a
  closed floor. Compare a frame with the blades hidden and `R.bladeZone.w` 0
  against the shipped one: the mean by distance from the ball should agree
  within a few per cent, on fairway and rough both.
- **No blade contrast under a pixel.** From a standing eye a blade is thinner
  than a pixel and its light and shade is only speckle (`bSoft`, `shaders.js`).
- **It never moves while it stands.** `updateGrassBlades` sinks it when the ball
  leaves (`R.bladeShow`), lays it again once the ball rests, and grows it there.
- **It is laid where the ball will stop, before it stops** (the owner,
  2026-12-25: "The more refined grass should come earlier"). `planCamera`
  (game.js) knows the shot's end at the strike and gives it to `R.restAt`; the
  patch is laid there as soon as the old one has sunk, and grows with the
  camera's approach (`BLADE_SEEN` to `BLADE_NEAR`). Do not stand it up sooner:
  from further off it was a speckled disc that gave away where the ball would
  stop. A ball that ends in water, out of bounds or in the cup gets its patch
  the old way, once it lies still.

Four overlapping world-snapped concentric rings use deterministic stochastic
radial feathering so blade density tapers smoothly from hero density around
the ball out to the distant shell stack with no circular ring boundary and zero
CPU work while aiming or rotating the camera (repacking only once the ball
rests, with the patch sunk out of sight). Splicing into
`MeshLambertMaterial` (`shaders.js → BLADE_VS_*`, `BLADE_FS_*`) gives real-time
shadows, wind ripples phase-locked to `R.swayPhase`, ball/club parting,
rolled-track compression, and backlit tips without adding lights or shader
variants; camera position is recovered from `viewMatrix` because three.js r128
does not upload `cameraPosition` for plain Lambert materials. Greens, bunkers
(`fwyMap.g < 0.518`), water, tee mats, cross-cut natural tees (`pad.teeGrass`),
and non-real courses stay untouched. Tuft budgets scale automatically with
`QUALITY_TIERS` / `QUALITY_AUTO` (and coarse touch screens) with zero shader
recompiles.

#### The mower

A golf fairway is striped, and the stripes are not paint: a mower goes up one
pass and back down the next, and the blades lie the way they were last driven
over. Shell texturing can say that directly, so the sheet's top half is combed
one way and its bottom half the other, and a tile is exactly two passes of the
mower across.

**The greens are not striped**, and that is a deliberate difference rather than
an omission. A green is cut every morning in one direction by a walking mower
and reads as a single tone; the two-tone banding everybody recognises is a gang
mower's fairway cut. Both used to come off one canvas tiled at two sizes, which
gave every green a fairway's coat — and the wider the tiling, the more it looked
like one. So the banding is drawn into a fairway map of its own at `MOW_WIDE`,
the green's map is the same sheet without it, and the shader's stripe is turned
off on the green's shells by handing them a `mowK` of zero. What is left on a
green is the comb in the blades, which is a little life in the nap and not a
band.

For that to mean anything the sheet has to know where it is, so **the pad UVs
are anchored to the world rather than to the pad** — the world x and z divided
by the tile size, written from the vertex positions rather than scaled from
whatever UVs the geometry arrived with. Every seam disappears: the bands run
unbroken across a hole instead of restarting at each pad edge, two pads of the
same size stop being copies of each other, and a box, an extruded slab and a
plane all come out agreeing with each other, which they did not before. The
fairway's colour map got the same treatment and the same band width, so the
stripes survive into the distance after the shells have mipped away.
`textures.MOW` and `MOW_WIDE` are the numbers the three of them have to agree
on.

**Real courses cut it closer (`CLOSE_CUT`, `REAL_FLOOR`).** A real green or tee
is one closed layer of fine nap (`textures.cutSheet`), not a stack of blades.
At life size the blade sheet drew 7 cm leaves, and their loose pale tips made a
rough rim that stood the green up like a slab (the owner, 2026-12-23: "this
doesn't feel like a green?", "greens are heighten?"). That nap is finer than a
phone's pixel from a putter's height, so on its own it averages out to flat
paint (the owner, the same day: "the green has no texture now?"). The shader
lays the sheet twice more, at 1.8 and 6 times the size, with soft drifts and
half-metre mower passes. Judge it at phone size with the slope grid on: any
stronger and the grid's lines sink into it. The drifts and passes gain
strength with distance (`back`), as the grain fades. A flat green on a
screenshot whose flag has no shadow is a tab opened before v1.504.1, not this
shader: date a report by what else its picture shows. The layer lies 16 mm over
its bed, so it needs its `polygonOffset`: without it the pale bed came through
in specks from the air. Real fairway stripes are soft and low in contrast, and
the fairway takes the rough's dry and lush drifts, so it does not read as
painted from afar. The long pale grass, the rough and the sand the owner called
"nice": leave them. The fringe's straw cones are not drawn on real holes, where
they stood 2.7 m tall and read as tents.

#### The turf shader

The rest is four fragments of GLSL spliced into three.js's own Lambert with
`onBeforeCompile` (`shaders.js`, `TURF_*`), at `<alphatest_fragment>` —
the last moment before the cut-out is decided and the first at which the map
has been sampled. It buys three things a texture cannot, because all three need
to know where in the *world* a fragment is rather than where in the tile:

- **Patches.** Two octaves of value noise scale the height field, so turf grows
  thick in some places and thin in others at a scale far larger than any tile —
  which is also the thing that stops a repeating sheet reading as a repeating
  sheet.
- **The mower's light.** The comb is in the sheet, but a comb on flat planes
  changes only the silhouette, and most of what you see in a striped fairway is
  the light coming back differently off blades leaning towards you and away.
  That is a few percent of brightness alternating every `MOW_WIDE`, and it is
  worth more than the comb it is drawn on top of. A green passes `mowK` 0 and
  the term lands on its own midpoint, which is no stripe at all — one uniform,
  no branch, no second shader.
- **Colour that is not one colour**, from the same noise, quietly.

One uniform, `mowK` — π over the mower's width, or zero for the surfaces that
are not striped — because writing 3.59 in two files is how two files stop
agreeing.

#### Smooth blades, calm pale greens, edges and the ball's track (v1.272.0)

Four things the owner's phone showed, each fixed where it starts:

- **The cut-out is alpha to coverage.** Six hard alphaTests stacked made the
  turf a field of hard-edged chips that crawled as the camera moved. Every
  shell is `alphaToCoverage` now, and the splice (`TURF_A2C`) turns the blade
  height into a one-pixel ramp about the threshold, so postfx's 4× buffer
  smooths each blade's edge without blurring the blade. With no multisampling
  under it, it is the same cut at the same place. Whatever is wholly short of
  the threshold is still discarded.
- **A pale grass gets a narrower range root to tip.** `shells` shaded every
  stack from 0.40 at the roots to 1.08 at the tips. On a mid green that dark
  underneath is the mat's depth; on ice, snow or the tour's sea-glass greens it
  put the tips past white over grey roots, which reads as frost glittering.
  The range closes with the colour's luminance (at its palest, 0.70 to 0.98)
  and the warm tip tint goes.
- **An open edge wears fins** (`addFins`, `textures.finTexture`). Side-on, a
  stack of shells is a row of parallel sheets. Wherever a lawn's edge has a
  drop beyond it taller than its grass and no rail on it, a strip of blades
  seen from the side stands along it, coloured from the stack's own roots and
  tips. One mesh per kind of grass for the hole. The drop rule is what keeps
  them off seams and off a tee a few centimetres proud of its fairway (the
  first try drew a hedge there). A long course's outer edge, where the rough
  meets the bank, grows them, and reads as long grass before the woods.
- **A rolling ball leaves a track** (`trackBall`; the turf's `turfTrack`).
  The last sixteen places the ball rolled through, a ball apart, with the
  ground under each and the time. Along that line the blades are pressed to
  a third of their height and lit a shade lighter, the tail tapers, and it
  stands back up over `SH.TRACK_LIFE` seconds. A ball in the air, or carried
  a unit in a frame (a pipe), breaks the line. The turf walks the list only
  inside the line's bounding box, so the rest of the course pays one compare.

**A long hole cuts its own grass** (v1.275.1, `render.js → setGrass`). The
heights above were set against the mini golf ball; the long game's is under
half its size (`CONFIG.LONG_BALL`), so a 0.165 fairway was two of its balls
deep and hid the ball and the club head, and looked no shorter than the rough.
On a long hole the green is cut to 0.010 (0.022 until v1.472.0 hid a third of the ball: "Green swallowed the ball") and the fairway to 0.04, under the
ball, and the rough stands at 0.2, well over it (the nest keeps a ball in it in
sight). Everything that asks how tall grass is reads `SHELL_HEIGHT` after
`setGrass` has run, and life.js asks `render.grassHeight`. The fins part round
a long-game ball the way the shells do, and inside a long course they only
stand over a drop of half a unit or more: a step between rows is a bank, and a
fin along it stood in front of the ball.

`shader-tests.html` → "THE GRASS AT AN EDGE" holds the fins to where they
belong.

#### What it costs

Very little, in the two ways that matter. The shells are **opaque with a
cut-out**, not blended: `alphaTest` writes depth, so six layers sort themselves
and cost six opaque draws rather than a sorted transparent pass. And they obey
the same rule as every other surface — one material per layer per kind, shared
by every pad wearing it — so a hole with a dozen greens has six shell
materials, not seventy-two. Mipmapping gives the level of detail for free: the
alpha averages down with distance until it stops clearing the cutoff, and a
green across the course quietly goes back to being the flat texture it always
was. A coarse-pointer device gets four layers and a half-resolution sheet.

The wind moves them: each shell is offset along the wind's own bearing by the
cube of its height above the roots — the roots barely move and the tips do all
of the leaning, which is how a blade bends — and the sine that drives it
carries the pad's position *down* the wind in its phase, so a gust crosses the
hole as a wave rather than every green waving in unison. It is the same wind
vector the flag reads, and like the flag it touches nothing the ball does. A
full gale bends the mat by half its own height and no further; past that the
top of the stack visibly slides off the bottom of it, which is the one way this
technique gives itself away.

The rough is the same code with a wilder lean, twice the height and no comb —
long grass lies every way at once. The fairway sits between the two: the
green's own sheets and the green's own colour map, tiled about twice as big so
the mow bands come out wider, half again as tall, and darkened by its material.
Three grasses, one set of blades, and what tells them apart is height and
stripe width — which is what tells them apart on a real course too.

### The life on the long game

A long hole is played over a lot of ground, and for a long time all of it was
grass and the hole: correct, and as still as a photograph of a model. Three
things change that, and each is held to the same rule the rest of the game is
— nothing the ball cannot feel may stand where the ball visibly passes
through it.

**Hummocks** (`courses.hummocks`) roll the rough. Every shaped open hole gets
thirty-odd raised cosines from a seed made of its name, in the rough only:
every sample over each one's disc has to land on rough lying at under a
quarter of a gradient, clear of the fairway, the greens, the sand, the water
and the tee and cup clearings. They are gentle — a third of what rough holds a
ball on — and placed only where the ground already there leaves room for one
under `HOLD.rough`, because a hummock on the flank of a massif adds to the
massif. Trees and rocks are seated after them, so they stand on them.

**The dressing** (`courses.dress`) is the small stuff a course is full of:
markers either side of the tee in one of three colours, a ball washer and a bin
behind it, a cart parked further back, a rake on the grass by every bunker,
patches of flowers in the rough in the course's own colours (heather and gorse
on the heath, sea pinks on the links, desert flowers in the canyon), and scrub
out in the country past the stakes. It is `h.dressing` rather than `decor`,
because decor is authored and this is regenerated from the hole every build.
Where each kind may stand is the whole design: anything with height behind the
tee or out of bounds, scrub out of bounds only, flowers in the rough, markers
beside the tee and not in front of it. `life.js` builds all of it into **one
mesh per hole** with the colour carried per vertex, because a phone pays for
draw calls long before it pays for triangles.

**The life** moves: a flock circles the hole, banked into the turn and gliding
a beat every so often (gulls on the links, slower and paler); a pair of ducks
paddles a figure of eight on any pond that is not the sea, laid where there is
water all the way round it (`swim`, life.js: a pond's box is not its water, and
an island green stands in the middle of one); butterflies wander
over the flower patches; and every tree leans with the wind and rocks with the
gusts, its crown pivoting at the top of its trunk rather than wobbling about
its own middle. All of it runs off the same clock and wind as the grass and
the flag, and none of it is on a mini golf lane — a flock circling a model on
a table is a mobile.

A made-up long course's flowers are shapes that hold up beside the ball
(v1.617.0, life.js `headGeo`): white and cream palettes grow daisies, purples a
ragged head, the rest a cup, each on a leaning stalk with leaves to every second
one. A real course keeps the four-petal flower, a tenth of the size. A butterfly's
wings (`wingGeo`) lie across its line of flight.

There is a third tree, too: a round one, three soft clumps in a warmer green,
so a treeline reads as several kinds of tree rather than two shapes repeated.

`tests.html` holds the hummocks and the dressing to their rules;
`shader-tests.html` builds a pond hole and checks the flock, the ducks, the
butterflies and the swaying crowns are there and move with the clock, and that
a mini golf lane has none of them.

### Leaf-card trees, every tree (v1.315.0, v1.337.0)

The owner: "can you make them nicer? take inspo from models found in the
portal worlds?" At first one look of three per hole (cards, the faceted wood,
or both mixed), then no mixing (v1.333.0: "it looks much better than the blob
if they are next to each other"), and since v1.337.0 cards only: "I think we
move only to the new tree model, it looks so much better."

- **The model** (`render.js`, "leaf-card trees"). The Portals flora idea,
  reimplemented rather than copied: a bark skeleton (`barkTube`), a lumpy dark
  core so a crown is never see-through, and alpha-cut cards from one
  procedural atlas (`leafAtlas`: a leaf cluster, a conifer bough, a solid
  cell). Card normals point out of the crown, so it shades as one volume.
  Broadleaves are a trunk, three or four boughs and a clump on each;
  conifers are whorls of crossed, drooping bough cards over a dark spire.
  `aLeaf` lets the instance colour tint the foliage and not the bark, so a
  whole tree is one instanced draw; `leafDepth` cuts the shadow out too.
- **How fine the leaves are** is the atlas's alone and costs no triangle. A card
  is some 5 m across on a grown tree, so what is drawn at a tenth of the cell is
  a leaf half a metre long: the first atlas had ovals that size pointing out from
  the middle, and each card read as one hand-shaped leaf. Now a leaf is a
  twentieth. A conifer's boughs lie like shingles with dark needles painted
  between the twigs; with gaps there, the smooth cone inside showed. Behind the
  cut-outs is a near-clear grey: canvas is black where it is clear, and the
  mipmaps drag that into every fine edge. Its shade sets how dark a far wood is.
- **Trunks** (`stemShape`, `barkify`, render-trees.js). A trunk is as thick at
  the foot as the ball meets it (`physics.isTrunk`), which is over a metre, and
  drawn that thick all the way up it was a pillar. It draws in to two thirds
  over the root flare and forks into three limbs that end inside the crown. Where
  it forks is worked out from the crown (`fork`, `reach` in `addTree`): at one
  height for all, the limbs stood out bare under a small crown on a tall stem
  (v1.528.0, Båstad 8). A crown's core is textured with leaves too (`coreUv`): in
  one colour it showed between the cards as a smooth dark ball. The limbs are
  cut level, not square to their length: the shape is scaled some thirty times
  more in height than in width, which makes a blade of a square cut. The bark is
  worked out in the shader from the angle round the stem and the height, so it
  needs no texture or draw, and fades where a furrow is under a pixel. A cloned
  material loses it (three.js does not copy `onBeforeCompile`): wrap the clone. What lies on it is
  `BARK_SKIN`, by kind: a birch's black scars and dashes, a pine's orange
  flakes above grey plates. Colours there are linear and full sun is over 1, so
  a mark has to be near black (0.02) to read as grey-black: at 0.2 to 0.46 the
  birch was a white pole all the way down. So it was again some way off,
  where the scars faded out after a few metres: they stay until a stem is a few
  pixels wide, then run together into bands (`bkBd`). The marks are moved along
  each stem by where it stands, or a row of birches has them all at one height.
  Keep a scar wider than it is tall, scattered round the stem and brown-grey in
  it: tall, black and in one row they were windows in a white pipe (the owner:
  "the birch tree look hollow?").
  The black foot near by is render-roots.js's (`KIND.birch`).
- A birch's crown hangs (`birchCrown`, Detailed only): tassels of small cards
  from the outer half of nineteen steep limbs (`birchLimbs`, which the stem's mesh
  draws too, thin and dark), with air between and dark near the stem. Clumps on dark
  cores, as an oak has, made a clipped hedge of every birch standing alone. Keep
  the lowest limb off the ground, or the white stem is hidden.
- **Bushes** (`bushShape`) take the leaf cell and a dozen shoots standing up
  out of the dome. A far crown's tufts (`mass`), which `foliageClump` swaps in
  by itself for coarse cards, made cauliflowers of them: hand it a copy of the
  cell to keep the leaves.
  Low shoots stand round the foot, or a bush tucks in under itself and hovers.
  The sprig bushes of the made-up courses (render-bushes.js) were tried on the
  real ones with smaller leaves (v1.622): painted ferns beside trees of leaves.
- **Everywhere**: the woods, the fringe and every tree in play (`addTree`):
  conifers, broadleaves (a third in the theme's warm green, `theme.leaf[2]`,
  the colour the round trees had), Alpenglow's firs, and a thicket's `still`
  trees, whose crowns `standAll` merges with their vertex colours and `aLeaf`
  and gives a cut-out shadow. Coral Keys' palms are geometry (`palmShape`: leaflet by
  leaflet, 17 fronds), and cast from a lighter one with broad leaflets; the mini
  lagoon keeps its palm model.
  A conifer never wears a red, gold or white leaf (`turned`, v1.529.0): with
  boughs of needles it is a painted spruce. In a green wood that tree is a
  maple or a cherry instead; in Emberwood's the conifers stay green.
- **Long grass and flowers** (life.js `wispGeo`, `petalGeo`, v1.529.0) are flat
  pointed blades and four open petals. As round stems and lozenges they were
  lolly sticks and toadstools on the long courses, where a unit is 5.5 m.
- **Level of detail**: the woods past 14 units from the stakes, and every tree
  on the low quality setting, use the cheap cut (`lo`: fewer whorls, one
  clump). Moving the faceted holes to cards cost them 13–26% more scene
  triangles (Ashdown's Long Meadow 504k → 599k), which is where the card holes
  already were (Switchback 605k → 624k).
- **Tests**: shader-tests holds that every long hole's wood is cards and
  nothing faceted stands in the woods or fringe, and that on holes with a
  thicket and with firs no crown wears a plain leaf material and the batched
  crowns keep their shade and cut-out shadow.

**A card is shaded corner by corner** (2026-12-26). Each had one normal and one
tone, and on a tree of 25 m a card is ten metres wide, so crowns read as crumpled
sheets of paper. `foliageClump` now shades every corner for where it is in its
clump and in the crown, `leafify` lights the back of a card like its front (it was
a dark blade), and a near broadleaf has 1.35 times the cards, each smaller, for
3 to 5% more triangles. More cards than that bought little.

**Pines are flat pads, not balls** (2026-12-28). `pinePuff` had one tone to a card
and puffs as high as they were wide, so a pine was a stack of balls. The pads are
wider and lower now, shaded corner by corner, and their cards lie on the pad
instead of standing out from it. No triangle more. The crown is still as tall
and narrow as the owner's Sveg photos have it.

**A closed wood is painted trees, and a spruce has boughs** (2026-12-29).
`fillTree` draws a whole spruce or leafy tree on the atlas (two of each) and
stands it on three crossed cards, two pictures by turns: one picture crossed with
itself is a mirror image, and reads as a totem pole. Skirts of boughs, or
leaf cards on top, give it a body from the flyover. Near by the leafy one is three
bush clumps instead (`foliageClump`, `finer` over 2), since painted cards fold. Past `CANOPY.fade`
a tree is the same outline in a third of the triangles, since a dense course has
25 000 of them, and each tree fades from one to the other (`woodFade`). A spruce in play is the same function
with `near`: nine tiers of sagging boughs. The old crossed boughs hung like rags.

**Leaves in full sun stay green on a real course** (2026-12-30). Pale crowns
and bushes burnt out to a whitish mint, as if in frost (Knistad 7, Vårdsberg 3).
`leafify` rolls off a leaf's light above a lawn's, on real holes only
(`LEAF_U.calm`, set in `lights()`). Clamp the light at nought before dividing by
it: far leaves can come out just below, and the division then sparks white.

**Trees that glittered as the camera came in** (2026-12-30; the owner: "trees
shimmer on the approach shot. Perhaps lod stuff"). A still never shows it: take
frames a hundredth of a unit apart and difference them, where anything that
still changes is not movement. Three causes. A leaf's edge was a whole pixel on
or off; it now covers a share of the pixel's samples (`LEAF_CUT`). The leaves laid
over at a size for the distance sat at another place in the picture at each
size, so they jumped along the line where two sizes meet: two sizes, even and odd, each
change only where the other is all that shows (`lfEv`, `lfOd`; `textureGrad`
does it too, at a third more drawing time on Umeå 7). And a square of closed wood
changed model in one frame (`woodFade`). A target without samples, the pond's
cube, needs `LEAF_U.cut` at a half, or every leaf in it is fat.

**A bunker is cut into the turf** (2026-12-29). On the real courses the turf stands
`sand.roll` proud of the sand, rolls over the edge (`ROLL`, render-bunkers.js) and
shows bare soil under it. Wider or smoother than that, it read as a rubber ring;
the blade ribbons over the roll are what make it grass. Looks only: the ball meets
the same ground as before.

**The `mass` cell is tufts, not a spread of leaves** (2026-12-29). It is on every
crown of few cards: woods some way off, bushes. Evenly covered, each card was a flat
sheet and a wood looked like crumpled felt. Small domes, pale in the middle and dark
between, with bays in the outline, give a crown its depth for no triangle. Keep it
clear of the cell's edge, or cards are cut off straight. The cards also lie on the
clump's round (`stand` in `foliageClump`): sticking out of it they made jagged stars
of crowns seen from above. The leaf spray is dark at its twig and pale at its tips,
which is all that is left of it from afar.

  **A real stream has tussocks, not spikes.** `dressBurn` stands crossed cards
  (`bank-tufts`, `shoreCard` in scenery.js) along the banks of a scanned course's
  streams, in the rough only, thick where `reedy` is high. The three-sided cones
  are for the made-up courses: at life size they read as pale teeth. Where each stands and how big it is
  is `shoreTuft`'s, for the ponds too: uneven, darker than the lawn and rooted
  below it. All one size, pale and round at the foot, they were pompoms on a
  string. The made-up courses' streams have them too, in their own lawn's green (`rushTint`, render.js). Tyresö's
  creek keeps its own `sedge`.
- **A lake's shore has a strip the mower leaves**, pale and a metre or two wide,
  with stones in the water's edge (`DW.lakeShore`, `dressLake`; Åtvidaberg 15,
  off the aerial). The lawn ran straight to the line, and the lake was a sheet
  of blue paper on it. Tufts keep 0.13 back from the line: the drawn bank cuts
  corners the physics has, and on them a card hung over open water. A theme
  with `beach: true` (Falsterbo) goes without.

  **`cameraPosition` is zero in a Lambert material** (r128 uploads it only to
  Phong, Standard and shader materials). `PATH_GLSL` runs in both, so it takes
  the depth from `gl_FragCoord.w`. Before that, the stones in the gravel and
  anything else meant for close to never showed. The leaves' light through from
  behind (`lBack`, `lGlow` in `leafify`) had the same fault; light added by hand
  to `vLightFront` must be some three times what you mean, for r128 divides by pi,
  and it is shaded by the crown's own shadow, so the glow goes in `vIndirectFront`.

  **A near spruce is boughs, not its painted cards.** The cards of `fillTree` are
  128 pixels wide: close to they are smooth green paper, so on a near one they are
  narrow and dark and only the shade by the stem. A pine's pads (`drawPineCluster`)
  are some forty separate shoots, each dark at its twig, on a dark middle: thick
  pale strokes to the edge of the cell ran together into felt. Reed beds have a card of
their own (`reedCard`, Falsterbo); Tyresö's creek keeps the old one.

**A path is worn** (2026-12-29, `PATH_GLSL`). A path was one even noise with a clean
edge. The path's distance field already says how far in from the edge a place is, so
it carries the wear as well: soil along the verge, two pale wheel tracks and darker
gravel between them. Grass down the middle came out in blocks: the map's texels are
too coarse for a line that thin.
A new `hay` mark goes in `GROWN` too, or its paths get a dark saw's edge.

**Leaves on twigs, and what turf is made of** (2026-12-29). The owner, of the
pictures: "Looks better, perhaps have this as part of the graphics settings?" So
it is the **Trees & grass** row of the Graphics pad (`NATURE_KEY`): Detailed,
Simple, or Auto, which is Simple on Low and on Auto's two lightest rungs
(`pickNature`). A change of level, the player's or Auto's, waits for
the next hole, since it compiles the turf again (shader-tests holds that a level
compiles nothing); the row changes the turf at once and the crowns with the next hole. `turntable.html?nature=plain`
shows the other one.
- The leaf atlas holds lightness in red and the way each leaf faces in green and
  blue; `leafify` lights leaf by leaf. Never draw a plain grey on it.
- Detailed gives a near leafy tree or birch about three times the cards, each
  smaller, round a small dark core. Cards large on screen for their number (a
  bush, a far tree) take the `mass` cell, whose leaves are drawn smaller.
- `soilMap` is one tiling picture (blades, litter, leaf hue) laid at three sizes
  in `TURF_FS`. The define `TURF_RICH` is its strength: 1 in the rough, 0.3 on a
  tee or fairway, 0.16 on a green. At full strength a tee had blades as long as
  the rough's, which shows only from the ball: look at `views=tee` too.
- **Fallen leaves are 4 to 7 cm** (`soilMap`, `leafC` in shaders.js), each over
  its own shade. Only the finest of the three sizes draws them: the tussock's
  copy lay on top with leaves four times as long, and the drift's cut the litter
  into islands shaped like a leaf. Now a leaf decides for itself at the edge
  (`soA.g` in `fall` and `lit`), so litter thins out one leaf at a time.
- **The ground round a trunk takes its detail from `soilMap` too**
  (render-roots.js, `uFine`). Its own sheet is 512 pixels over up to 11 m, so
  anything drawn on it is 2 cm a pixel: chips came out as long as a hand and
  roots 25 cm wide. The sheet now gives only the lie of the land (tone, roots,
  the ragged edge); crumbs, needles and leaves are read in world space at the
  turf's own size, and the bark's cracks are pushed about by the same picture.
  The patch must stay solid by the stem, or the pale trunk below shows through.
- **A bough nearer than its picture was drawn for gets needles of its own**
  (`needleMap`, `lfNear` in `leafify`). A bough is metres of 256 pixels, and by
  the ball it was cut paper. A repeating tile of small twigs shades it, frays its
  edge and opens gaps, only where an atlas pixel is larger than a screen pixel.
  The turf's crossed blades were tried for it and looked like moss. The painted
  whole spruce behind the near boughs takes the same tile.
- **Reeds stand in the water, sedge on the bank** (`REEDS` and `SEDGE`, scenery.js),
  in beds with gaps, lower and thinner the further from the water. One card at one
  height out to a ruled line on the lawn was a clipped hedge (Tyresö 7).
- **A green has single blades from a tap-in's distance** (shaders.js, `CLOSE_CUT`,
  `near`), faded out by the pixel's size before they could shimmer.
- **Reeds and bank tussocks are pointed blades** (`blade`, `reedCard`,
  `shoreCard` in scenery.js). A stroke of one width with a round end is a noodle
  once the camera stands beside it. Three layers from the back forwards, the foot
  rising towards the card's sides (a flat foot cuts the water in a ruled line)
  and `footShade` over the lot. `FIN_FAR` was tried on the reed bed: it washed
  the marsh out into pale boxes.
- **A meadow grows in drifts** (`drift` in `longGrass`, `FIN_FAR` in
  `finShader`). Evenly spread cards of one green tone read from the approach as
  a printed pattern of paper fans: noise thins and shrinks them between the
  drifts, and far off a card still gets a dark root, strands and straw tips.
- **Needles on every conifer cell, near and far.** A pine's pad is seven metres
  across, so its painted shoots were metre-wide stars from inside the crown: near
  by they sink to light and shade under `needleMap`. A spruce's bough read as a
  fern from across a fairway; `lfTw` lays the same twigs over it at whatever size
  keeps one some thirty pixels long, and flattens the painted leaflets under them
  (without that the fern shows through).
- **A near spruce's tiers draw together towards the top** (`fillTree`, `near`) and
  hang steeper there: evenly spread, the top was four tufts on a bare stem, and
  boughs that lie flat are seen edge on from the fairway and vanish.
- **What these rounds cost** (v1.604.1 to v1.617.1, software renderer, view from
  behind the tee): no more triangles, frames 3 to 8% longer at Båstad 7 and 12,
  Åda 7 and Umeå 7. About half is `lfK` and `lfTw`. Skipping the empty parts of
  each card (`lfT.a`) gave nothing back. Not timed on a phone.
- **Leaves to sense at any distance** (`lfL` in `leafify`). Past some 15 m the
  atlas's leaves average to one tone and `lfB`'s hollows were round holes in
  foam. The scattered leaves of `soilMap` are laid over in the card's own
  coordinates, sized by the mip in use so that one is always some six pixels,
  two octaves fading into each other. It must push `lfB` as well as the tone, or
  the holes stay round. Moving the camera changes the picture no more than its
  added contrast does (measured at Båstad 12); it costs about 5% there.
- **The carpet opens for the ball as a cone** the size of the ball's outline
  (render-forest.js). The grass's sight line is three balls wide with a flat
  floor, and on a closed carpet that was a box of bare ground round the ball.
- Litter under trees lies on the lowest shell only (`bare`, shaders.js). Every
  shell had it at first, and the stack of copies smeared into stripes from
  standing height. The shells above drop out there but for a few tufts.

**A crown some way off is shaded by the bough, not the leaf** (`leafify`,
`lfB`). From 50 m the atlas's leaves average to one tone and a crown was carved
foam. A cheap noise in world space (two gyroids, before the wind moves the
leaf) darkens hollows between the boughs, and cuts bays of sky out where the
crown turns away (`vLfW.w`). It comes in with the atlas's mip, so near trees
keep their leaves, and it adds no triangles. Pines get half the cutting.

### The grid under the grass (v1.519.0)

Three things decide how a drawn long course's ground meets what is laid in it
(a scanned estate has rules of its own, REAL-COURSES.md).

- **The country is cut away under the course** (`render-land.js →
  cutSurround`). The flat floor lies half a unit under Whinstone and Lyngvik,
  and their dips go three and a half down, so it was drawn over the bottom of
  each as a pale, pitted sheet, and once across half a bunker. If a dip ever
  shows such a sheet again, look there and not at the turf.
  Anything that rebuilds a geometry longer has to drop its `normal` attribute
  before `computeVertexNormals`: three fills the one it finds, so until
  v1.524.1 the cut corners had none and drew as a jagged black line.
- **Fine only where it is small** (`render-ground.js → fineSpans`,
  `mownSteps`). A pad's grid steps at a third of its smallest hump. One bunker
  lip used to do that to a whole row, and every layer of grass drew it again.
  Now only the bands with small humps or bunkers in them are fine, and pads
  joined by a mown line share their steps, or slits open along the curve. On
  an iPhone's screen Lyngvik draws 16 to 19% fewer triangles, The Sandhill 19%.
- **Ground and turf are cut along the rim of what is laid in them**
  (`cutUnder` → `cutRound`, v1.525.0). A triangle across a bunker's rim spans
  its dish and stands up out of the sand. Lowering or pulling its corners only
  moved the fault: one of Lyngvik's bunkers was all but buried in grass. The
  hair of wall under a green is drawn as turf, or it is a pale line round it.
  A mesa is not lifted like an inlay (`discLift`): it lay level with its own
  bunkers.

The drifting banks of a mini golf mist are not used on a long hole: they are flat
sheets, and rolling ground cut them off in hard-edged ovals. Made-up long courses
have ground mist instead (render-mist.js), real ones the fog alone.

### More ground round the long game (v1.310.0)

The owner: "more trees please. More geometry to the maps! Deeper bunkers,
creek. Some mountains or height. More trees. Decor." Five things, each built
on machinery that was already there, and each held to the rule the rest of
this section keeps — nothing the ball cannot feel stands where it plays.

- **Mountains on every long course** (`theme.range`, `render.addRange`). The
  range was Alpenglow's alone; `rangeHeight` now makes four kinds of it:
  the ridged alp (default), `soft` round-shouldered hills (Ashdown's wooded
  downs, Dunmore's fells, the grassy hills behind Whinstone's dunes),
  `terrace` benches for Redstone's mesas (coloured by `bands`, the canyon's
  beds), and `patchy` islands for Coral Keys (`beach` puts sand at the
  waterline). Only an open hole draws one, so the mini lagoon has none.
  What lies where on them is chosen a pixel at a time (`rangeShader`,
  v1.525.0), by height, steepness and noise. A colour a triangle drew every
  snow line and beach as a row of spikes.
- **More trees.** Denser `woods` and fringe trees on the park, the heath and
  the pass, and the woods reach far enough out to climb the new hills
  (`rangeAt`). Whinstone has a thin scatter of wind-bent pine now —
  `shader-tests.html` holds it to under a third of the park's count, so a
  links stays a links.
- **A creek** (`theme.creek`, `render.addCreek`) winds round the far side of
  every park, heath, links and pass hole, a few units past the stakes: on
  each bearing from the hole's middle it marches out until the stakes are
  behind, then wanders. Muddy banks with stones and reeds; the water lies
  level across its bed. Scenery only — out of bounds the whole way — and the
  woods and fringe ask `R.creekAt` to leave its line clear.
- **Bare patches beside a real course's bunker** had two causes, and look alike.
  One is turf that does not grow: a triangle with every corner inside some cut
  (bunker, green) got no blades though its middle is open ground (`undercoat`,
  render-grass.js; Båstad 8). The other is a hole: the sand is flush and the
  ground beside it coarser, so from low in the bunker one looked in between them
  at the country. A strip of solid turf in `bunker-fringe` runs from the rim out
  under the ground (Vreta 7). Running the sand itself on instead left white chips
  in the grass. To tell which it is, hide the `surround` meshes: a hole changes.
- **Long grass is tussocks** (`hayCard`, scenery.js): three to a card, narrow
  and dark at the foot and fanning out above. Painted right out to its sides, a
  card met the ground in a straight line and the gaps between cards were boxes.
  The dark inside darkens the small copies of the picture, and a field
  of them was gravel from a tee, so a card goes over to one straw colour (`far`)
  once its stems are finer than a pixel. Towards the edge of a field they are
  lower and fewer (`hem`), or it ends like a hedge. Between them the ground takes
  the turf's own tufts over the litter (`PATH_TURF`).
- **Grass over a rise is not a stack of stripes.** Some way off the shells close
  into sheets, and against pale sand behind a crest one looked in between them
  (Vreta 9). On a real course they drop out, tips first, where the ground is
  edge on (`EDGE_ON`, shaders.js), inside 11 units only: past `solidFrom` some
  lawns are drawn without their floor, and the soil showed pale.
  The rough on made-up long courses uses the same cut. Lowering its vertices
  as the camera approached warped whole triangles. Keep the vertex treatment
  for short grass (`LONG_FLOOR` without `LONG_WOOD`). It hides white stripes
  of mist at the front of the tee on Hakone 6 without leaving a dark step.
- **The rolled edge of a real bunker** has its own grass (`DW.rimGrass`,
  render-grass.js): the ground's tufts and dry drifts, laid by the same place in
  the world, so the colour runs on across the edge. As plain fins it was a flat
  olive band with painted streaks, and the blades on the far side showed their
  unlit backs as a dark sawtooth; here every blade is lit as its upper side.
- **Deeper bunkers**, two ways. The sand is an inlay and must lie flush (see
  "Round greens and oval bunkers"), so `courses.lips` raises the *grass*:
  a ring of raised cosines just outside each long-game bunker, taller at the
  back, wholly outside every inlay, and pruned on the finished height field
  until no grass is steeper than it holds a ball on (`tests.html` checks
  both, and "a ball can climb out of every bunker" now reads a round bunker
  on its own outline rather than its bounding box). And `addBunkerShade`
  paints the hollow on the sand: shadow under the near lip, a lit far face,
  a dark crease at the rim — paint on the sand's own plane, nothing to hit.
- **Decor** (`courses.dress`, `life.js`): a timber shelter well behind the
  tee or out of bounds (the bench that stood behind every tee was taken out in
  v1.333.0: "distracting the view"), and field boundaries out past the
  stakes — post and rail round the park and the canyon, dry stone on the
  heath, the links and the pass. Benches and shelters are held to the
  "behind the tee or out of bounds" rule; a wall is out of bounds at every
  step of its length.

### The worlds round the drawn holes

A mini golf hole is a slab standing on something — the sea, a quarry floor,
an arcade carpet, the moon — and for a long time the something was all there
was. Each of the thirteen drawn themes now has a recipe in `life.js` that
builds a little world round the slab:

| Theme | What is round it |
| --- | --- |
| seaside | a lighthouse on a rock with its lamp and beam turning, rocky islets, fish leaping, gulls |
| lagoon | sand islands with palms, more fish, terns |
| quarry | rubble, cut blocks, a timber derrick swinging its load, crows |
| highland | pines and boulders, sheep wandering, a pair of eagles |
| works | a kerbed yard of setts with brick chimneys smoking, coal heaps, crates and drums, sodium lamps; behind the tee a crescent of mill town on the night shift — brick mills with lit windows, sawtooth sheds, tall chimneys, a gasholder, a water tower; ahead a dark moor running out to low hills, two tower windmills turning on it and a full moon |
| arcade | arcade carpet; neon-ringed pillars, shapes spinning in the air, giant pinballs; a ring of cabinets and pinball machines with their screens lit; the hall's walls far out, with neon tube and signs |
| clockwork | a kerbed court of setts with a bronze clock dial laid under the hole and its gilt hands sweeping round; gas lamps, gears, an orrery, a clock face telling the time; behind the tee a crescent of roofs, domes and lit clock towers; ahead green country with cypresses, one giant gear train, a hill town and dusk-violet mountains; steam, an airship |
| mill | a windmill with its sails going round, hay bales, trees |
| belfry | gravestones, dead trees, lamps, a flock of pigeons |
| icehouse | ice crystals, snowmen, snowy pines, penguins waddling |
| fairground | a Ferris wheel with its cabins hanging level, striped tents, balloons let go, lights |
| volcano | a smoking volcano with a glowing crater and embers, lava pools, obsidian |
| lunar | craters, a rocket and its flag, a ringed planet on the horizon, a satellite, shooting stars |

**The three courses that had no horizon have a place round them now**
(v1.327.0, thinned in v1.328.0). Clockwork Court, Windmill Works and Pinball
Parlour each stood on a flat floor that ran bare to the fog — a brown court
under a brown sky, a grey yard, a purple basement — and the owner asked for
better background and landscape, naming Clockwork. The first answer, a town in
a full ring round the hole, walled the view in; the owner asked for a horizon,
and then that "sometimes less is more". So the two outdoor ones are now built
in three depths, each with less in it than the one before:

- **A court**, `life.plaza`: setts laid on the ground in the surround's own
  material (`R.groundMat.paved`, so the de-tiling noise carries on across it),
  a draped disc a few units past the hole with a kerb round its edge, stones at
  half the country's tiling so a sett is not a paving slab beside a golf ball.
  Lamps, a few gears or the yard's stock stand on it, and nothing else.
- **A town behind the tee only**, `life.skyline` with `arc`: rows of buildings
  each turned to face the hole, back rows taller, pitched, domed, spired, flat
  or sawtooth roofs, chimney stacks, a grid of windows with a share lit in the
  unlit batch. The arc fades at both ends — buildings lower and further apart
  the further round they are — so the town peters out into country instead of
  stopping at a line. It goes into `w.far`, lit but casting no shadow.
- **Country and a horizon ahead**, down the line of play, which is where a
  portrait camera looks: the surround as a rolling `floor` (green fields at
  Clockwork, a dark moor at the works), a few set pieces far apart in it — a
  hill town, cypresses, one gear train; two tower windmills and the moon — and
  the theme's `ridge` on the skyline. Clockwork's range is a deep violet so it
  survives the haze of a clear dusk; the works' range needed `ridge.air` (it
  thins the baked haze in front of a range) to come out darker than the night
  sky behind it rather than paler.

Pinball Parlour stays indoors on purpose: its ring of cabinets and the hall's
walls with their neon signs are the room it is played in, and a horizon there
would be a hole in the wall. Windows are single quads and the far props are
batched, so a hole of Clockwork's world is about ten thousand triangles, a
hundred-odd meshes. The clock dial under each Clockwork hole is ground, not a
prop: it lies at the floor's own height, a slab's depth below anything the ball
rolls on, and like the court it is kept out of the batch the suite holds clear
of the hole's footprint.

Two rules decide where anything goes. **Nothing stands on the hole**: every
prop is outside the hole's bounds by a clear margin *including its own size*,
so the ball never passes through anything. **Nothing stands in the shot**:
the corridor behind the tee the camera watches from is kept empty, again
counting each prop's size. And the landmarks — the lighthouse, the Ferris
wheel, the volcano, the windmill, the planet — go *ahead*, beyond the flag and
a little to one side, because a portrait phone sees a narrow wedge of the
world and a landmark on a random bearing is a landmark behind you.

**The moon's craters are ground, not props** (v1.95.0). They were a dark disc
with a torus on it — a grey doughnut on the moon from any distance — and what
makes a crater read is light: an inner wall that faces the sun on one side and
turns from it on the other, a lit crest, and a flank that falls away into the
plain. So each is a height field (`life.crater`): a rim that wanders round the
circle and up and down it from the seed, a dished floor, a peak in the middle
of the big ones, and bright rays across the ejecta of about one in three. It is
drawn in the plain's own material, which render.js hands over (`R.groundMat`),
with the rock laid on by world position at the plain's tiling, so the flank
carries straight on into the plain with no seam; a vertex colour only darkens
the floor and lightens the crest. The plain is one mesh and cannot be dug
into from here, so the bowl is made the other way up — the rim rises out of it
and the floor, at the plain's own level, is painted dark. The Crater itself is
round now too: every corner of its pad rounded to half its width, which makes
it a circle with the rim's crest on its edge (README → "Rounded corners"; a
contoured pad's grid is bent on to the curve by `ontoRound`).

The kit is shared: static props go into one lit mesh and one unlit one (for
what glows — lava, neon, lamps), and what moves is a handful of small groups,
each one of six motions — turn, bob, smoke, rise, wander, leap. Authored decor
that floats (buoys and boats) now rides the water as well, rougher when the
wind is up. `shader-tests.html` builds every drawn theme and checks the world
is there, is not the long game's dressing, and that no vertex of any prop
stands on the hole or in the shot.

### The country beyond the hole

Everything from the edge of the course out to the fog. It was one flat
600-unit square with a 256² rock canvas repeated across it a hundred and fifty
times, and it looked like exactly that: a tiled sheet of lino with a golf hole
sitting on it. Three things were wrong with it and they needed three different
answers.

**It tiled**, and the fix is not a bigger texture — it is a second signal that
does not share the first one's period. Three octaves of world-space value
noise, at fifty metres, twelve and three, vary how bright the ground is and
drift it between a warm tint and a cool one; the texture goes on supplying the
grain and the noise supplies everything above it, so a tile edge now lands in
the middle of a patch that does not care where the tile is. It rides on the
world position rather than the UVs, so the patches stay put as the camera moves
and come out the same size on every course. The rock canvas itself was also one
scale of blob and is now three — boulders, stones, and single-texel grit — for
the same reason: one scale is a period, and a period is what the eye finds.

**It was flat**, and a course stands in country, and country rolls. The
surround rolls too, but only where rolling cannot hurt: dead flat out to the
last corner of the hole and a margin past it, then easing into full relief over
the next fifty units. That ramp is not a nicety. Pad skirts reach down to
`surroundY - 0.5` and the links courses run their rough out to meet this mesh;
ground that moved underneath either would open a gap between the hole and the
world it stands in, and that is the one seam on the course a player is close
enough to see. How far it rolls is `relief` in the theme, and a theme without
one keeps a floor that is meant to be a floor — the arcade is a basement and
the works is a shed.

**It was a square subdivided once.** Relief needs vertices, and a grid fine
enough to hold a hill at forty units would be spending the same triangles at
two hundred and eighty, where a whole hillside is four pixels of fog. So it is
rings and sectors on a radius that grows as a power of the ring index: about
three units between rings where the hills are legible, forty out at a rim
nobody can see. Twelve thousand triangles buys what a grid would have wanted
eighty thousand for. The rim is still three hundred units out, because that is
what the fog needs — past the far end of the thickest weather, so the horizon
is a fade and never an edge.

#### The skirt, and why only the long game gets one

Everything above is about the country. This is about the join, and it was the
one place the two never met.

`commons` had already solved the version of this *inside* a hole: the margins
belong to the rows, so a strip of country leaves the property at exactly the
height and tilt of the row it continues and there is no step at the stakes —
see [No fence on the long game](#no-fence-on-the-long-game). What nothing did
was get from there to `theme.surroundY`, which on the heath is three units
further down and on a hole that climbs is seven. The whole drop was taken in
one edge. Every angle except the tee showed it: a green wedge standing on a
flat plane, with the cut running the width of the picture, and the tee is the
one seat that cannot see it, which is why it survived eighteen holes and
several rewrites of everything around it.

So the ground falls away instead, and the shape of the fall is **read off the
hole rather than named**. A bearing at a time, `skirtPlan` marches in from
outside the pads until it finds ground: that is where the country ends, and how
high it is there. A hole that climbs four units has a different edge height on
every side, and a single number could not have had them all.

Four details are what make it fit rather than merely exist.

- **A hillside's length comes from its height.** Seven units of fall in seven
  units of ground is a one-in-one bank, which from the hero angle reads as the
  cliff it replaced. The run is `SKIRT_RUN` times the drop instead — the
  deepest drop on the hole, so the ring stays a ring rather than pinching in
  and out — and the flat the surround holds around the course is widened to
  match, because the noise and the bank both move the same vertices and ground
  that rolls under a hillside puts a hump through it.
- **It tucks under.** The inner ring starts `SKIRT_TUCK` *inside* the edge it
  found and disappears beneath the slab. A radial ring cannot meet a jagged
  row-end and should not try; the pads are drawn on top of it and hide the join.
- **It is a curve.** Five rings and a smoothstep, so the ground rolls over at
  the top and flattens at the bottom the way a hillside does. A straight ramp
  reads as a ramp.
- **It finishes a hair proud of the surround**, for the same reason a pond's rim
  does: two faces at exactly one height flicker against each other.

**The march does not start at `hole.bounds`.** On an open hole those are the
property line, deliberately — they are what the camera frames, and framing the
ground instead would show the player a postage stamp in the middle of a county.
The ground runs on past the stakes by every margin `commons` grew, so a march
begun at the fence begins *inside* the course: it finds ground on its first
sample and reports the middle of a fairway as the edge of the world. On The Dell
that was twenty-eight bearings out of ninety-six. The start is read off the pads,
which are the ground. It costs 3.4 ms on the worst hole in the file, once, at
build.

**A shoulder before the fall** (v1.230.0). The bank's first ring is tucked
under the slab and its second is level with the edge, `SKIRT_SHOULDER` past
it; only then does the curve start. Without it the triangle from the tuck to
the first ring of the fall was already dropping where it crossed the slab's
edge, and the slab's cut face showed above the bank as a thin brown line
round the whole hole — from every angle but the tee.

**The drawn holes do not get one, and should not.** A slab in the sea is the
house style on the mini and crazy courses and reads as a model on a table on
purpose: what is worth working on there is what stands *on* the table, not
hiding its edge. `skirtPlan` returns nothing for them, and a course whose
ground already lies near the country around it gets nothing either: the links is
half a unit above its own, and half a unit is not a hillside.

#### The fringe

What grows where a long hole ends (`render.addFringe`, `theme.fringe`).
Drawing the rough past the stakes as country left two lines: the rough's own
edge, cut by whole triangles and so a saw blade of bright grass from above,
and the slab's long straight edge. Real country has neither, because
something grows along both. The hole's rough is sampled on a jittered grid
and a spot is planted by how much it wants a plant — the rough's edge most,
a band in from the ground's edge whose distance in wanders (a band hard
against the edge draws the rectangle it is hiding), the open country thinly —
times a slow thicket noise, so a hole has a thick side and a thin one. Trees
go only in the thick of a thicket, three units or more out, so they stand in
stands rather than rows. The theme names the plants: shapes (`bush`,
`heather`, `tussock`, `rock`), colours, a `bloom` for gorse in flower, a
`trees` share and how many are conifers. One `InstancedMesh` per shape and
colour, so a hole's few hundred clumps are a handful of draw calls.

Nothing in it is solid, and nothing needs to be: a ball is out the moment it
crosses the stakes and is not simulated past them, and no clump stands within
`FRINGE_OUT` (1.3) of them. `shader-tests.html` → "The fringe" holds that, and
that every long theme with a fringe grows one and a drawn hole none.

#### The woods

The fringe dresses the edge of a hole; `theme.woods` is the forest behind it
(render.addWoods, v1.232.0). On Ashdown, Alpenglow and Dunmore a hole is a
clearing cut out of woodland: trees stand over the country past the stakes,
down the bank (`skirtAt` reads its height off the skirt's own plan) and out
across the plain to `reach`, in stands and glades by a slow noise of where
you are. Ashdown is oak, beech and pine at 0.85; Alpenglow fir at 0.7;
Dunmore clumps of Scots pine on the heather at 0.3.

Scenery only, never solid, and kept out of three places: the play side of
the rough's edge plus `WOODS_IN` (the fringe's band), a `WOODS_TEE` clearing
round the tee where the camera stands for the first shot, and the water.
`shader-tests.html` → "The woods" holds all three. Instanced with a colour
per instance, so a forest of up to `WOODS_MAX` trees is a dozen draw calls at
most (three leaf-card shapes of each kind, near and far cut) and their shadows. The side seat stands out from the hole, which on these
courses is among the trees, so the woods' material discards anything within
`WOODS_NEAR` of the eye — the shadow stays.

The trees that are *in play* are still `forest`/`tree` walls, solid in the
trunk. A wood dense enough to be the hazard (`thicket`: several overlapping
ovals, trunks no nearer than `gap`) is a hundred of them, so a tree marked
`still` has its crown batched with everything else that stands still
(render.stand) instead of swaying on a pivot of its own: a hundred crowns
would otherwise be three hundred draw calls. The Elbow's corner and Two
Fords' stand and chute are built that way.

### The sky

**The clouds have depth (v1.592.0).** They were flat noise on a sheet, and read
as smears. After "Shoot for the sky! … improve the graphics" they are a layer of
real thickness: `CLOUD_FS` (shaders.js) marches the view ray through it and,
wherever there is cloud, marches on towards the sun to see how much light gets
in. Flat bases, billowing sunlit tops, a silver edge in front of the sun, and a
rolling underside once the deck closes. Thin high cloud lies over the fine days.

- **It is drawn once, not every frame** (render-sky.js). The marching goes into
  a 4096×512 map of the upper sky in 512 strips, eight a frame under a new sky
  and one a frame after that. The dome looks the map up, which is less work than the old
  noise was. The map keeps light and not colour, so the weather still tints it.
- **It is kept** while the weather and the sun stay the same, from hole to hole.
- **Thin high cloud is combed one way**, in long fibres with a slow bend and
  patches that thin out. The noise that bends it must stay weaker than the
  patches are wide: stronger, it folded them over and the sky looked like
  marbled paper.
- **The wind slides it.** Past `SLID` the clouds would start to look stretched,
  so the next map is drawn behind, from where they have got to, and faded in.
- **The square root of the height goes up the map**, because a golfer sees the
  sky from the treeline to about fifteen degrees. Tune cloud shapes in that
  band; overhead is the overview's and the reflections'.
- **Reflections wait for it** (`stepWaterEnv`, `DW.cloudsBusy`), so ponds and
  the sea show the same clouds.
- Low quality, and a computer without a graphics chip, get a quarter of the
  map. `G3.draw.fullSky = true` before the first hole gives this box the full
  one for a picture; then wait for `cloudState.fresh` to go false.
  Do not call `stepClouds` before the game's own first frame (`R.clock` above
  0): the shader is still compiling, and those strips stay empty.
- **An evening has more than one colour** (`dusk`, `golden` only): gold along
  the horizon under the sun, rose opposite, blue kept overhead. One tint over
  all of it turned the real courses' evening sky a grey beige. A drawn course's
  is stronger and its blue starts lower (`vivid`): the lowest twenty degrees are
  all you see along a fairway. The weather is called `golden`: `&weather=evening`
  is no weather and quietly gives the hole its own.
- `noClouds` on a theme (themes.js) is for rooms and places with no air.

**How far up the horizon haze reaches is the weather's business**: a clear day
gets the last few degrees, a sea fog gets a third of the sky. Without that,
thick fog swallows the water and then stops dead at a horizon with a hard-edged
cloud deck sitting on it.

The night course gets **stars**: a hash grid on the sphere's own angles, one
cell in twenty holding one, each twinkling on a period of its own — and its
clouds are multiplied down, because a white cloud over a night sky reads as a
hole in it.

### The hills on the horizon

Most courses have ranges behind them, and they are real geometry standing on
the ground the course stands on, two hundred units out.

They were painted first, and painting is genuinely the cheaper answer: a
silhouette computed in the sky shader from the ray's own compass direction, no
vertices, no draw call, and a skyline as fine as the screen is. What it cannot
do is *be somewhere*. A painted range is fixed to the dome, so it does not
shift as you walk up the fairway, it cannot pass behind the flag or in front of
the sun, one range cannot occlude another except in the order the code happens
to draw them, and light on it is a dot product with a compass bearing rather
than with a slope. All of that is what distant scenery is made of and none of
it survives being flat.

**Two bands, as annuli.** Height is a ridged fractal noise sampled at each
vertex's own place in the world — each octave folded about its middle
(`1 - |2n-1|`), which is the whole difference between a hill and a mountain:
plain value noise gives rounded lumps with rounded troughs, and one fold turns
every trough into a crest and leaves the valleys wide. A sine across the band
brings both edges back to the ground, so a range has a front and a back rather
than an outline. The far band is lower, further out and hazier, and the two
overlap by a few units so the near one's feet are always *inside* the far one.

**They are buried, not placed.** The mesh origin is seven units below the
surround, so the taper's ends finish underground rather than hemming along a
line. That matters because the ground out there rolls by up to the theme's
`relief`: a hem laid on the nominal height would be above the ground on one
bearing and below it on the next. Sunk deeper than any relief can lift, the
join is the ground's own edge every time, and the surround's rises read as
foothills in front of the range rather than as a seam through it.

**Nothing lights them, and nothing fogs them.** At two hundred units every
vertex of every range is the same distance from the same sun, so a light would
spend a per-frame calculation arriving at what the build already knows. The
rock, the snow on the tops, the sun on the western faces and the haze eating
the feet are folded into one vertex colour when the hole is built, and a
two-line shader hands it to the frame buffer untouched. That last part is not
laziness — it is what keeps the hills the same colour as the sky they stand
against. three.js's own fog would have painted them out completely at this
distance, and its tone map and its encode would both have moved them off the
colour the raw sky shader writes, leaving a seam along the exact line the whole
feature exists to hide.

Two numbers were found by looking rather than by reasoning.

The **peaks are small** — nine to twelve units. That is arithmetic, not
modesty: at two hundred units with an eye four above the ground, twelve units
is 0.04 radians, and this camera is pitched down at a golf ball and has about
0.06 radians of sky above the horizon to give. A range built to the height a
mountain has in a photograph tops out a screen and a half above the frame, and
what you see of it is the pale bottom.

And the **aerial fade is linear off a high floor** rather than the square off
nothing that the sky's own haze uses. The physics says square: air thickens
with distance, so the foot of a far hill should be nearly the colour of the air
in front of it. It comes out as a smear, for the same reason as above — the
camera can only see the part of a range where a squared fade has already given
everything away. Off a floor of a third, every visible slice of a hill carries
some rock.

What the weather does to them is one multiplier: it collapses as the fog
thickens, and a sea fog that has swallowed the water has no business leaving a
mountain range crisply drawn above it.

### The water

A blue box with a scrolling ripple texture on it, which from a low camera read
as lino. It is now a shader, and the thing that makes it read as water is not
the waves — it is **Fresnel**: water is nearly a mirror at a grazing angle and
nearly transparent looking down, so the horizon takes the colour of the sky and
the near edge keeps the colour of the water. Everything else is secondary to
that one term.

The surface is five directional waves summed and differentiated analytically —
no normal map to tile, nothing to align to a shore, about a dozen instructions
— travelling on the wind vector, so the sea gets rougher when the flag does.
Every frequency and bearing in there is picked *not* to divide into the others:
harmonic trains on similar bearings beat into a plaid that reads as a tiled
texture the moment the camera goes overhead, which is exactly the thing this
replaced. Rain lands on it as well: a hash grid picks a drop per cell and a
ring expands out of it, tilting the normal as it goes.

#### The trains are level-of-detailed, and this is not optional

A wave whose whole wavelength fits inside the pixel it lands in is not detail,
it is noise — it crawls, it aliases, and it does not go away when you stand
still. The sea is the one surface in the game that runs to the horizon, so it
is also the only one where a pixel can span tens of metres: seen edge-on from a
low camera the top trains used to turn the middle distance into television
static. Each train is therefore weighed against the world-space width of the
pixel it is being drawn into and faded out before it reaches it. The width is
distance over the view ray's own steepness, because the stretch is what causes
the problem — looking down at water a pixel is small, looking along it a pixel
is a field.

The pleasant side effect is that the horizon comes out mirror-flat rather than
boiling. With every train faded, what is left is a plane reflecting the sky,
which is exactly what distant water looks like.

#### Two seas, one source, one define

Everything above is the plain sea, and it is what a slow machine gets. Behind
`#ifdef PRETTY` in the same string — flipped by `render.setWaterQuality`, which
sets the define and marks the materials for recompile — there is a second one
that adds the four things that cost real fill rate:

- **A reflected sky, not a colour.** The plain sea mixes towards a single flat
  blue, which is right about the average and wrong about everything else. The
  pretty one bounces the view ray off the wave it actually landed on and
  evaluates a small stand-in for the dome at it — gradient, sun, horizon haze,
  off the dome's own uniforms so the sea is under the same weather as the sky
  above it. What that buys is the sun drawing a *streak* down the water and
  breaking up on the chop, which is the most recognisable thing a sea does and
  the one thing a constant cannot fake. It is deliberately not the real sky
  shader: the clouds are the expensive half of that one, and a cloud reflected
  in chop is a grey smear.
- **Crests.** The trains now accumulate height as well as slope — one `sin`
  each, on a phase the `cos` already paid for — which buys the top of a wave:
  foam where it breaks, cut with drifting noise so it reads as patches and not
  as a contour line, and light coming *through* the wave towards a camera on
  the far side of it. That last term is the only one in the shader that gets
  stronger as the water gets rougher, which is also true of the real thing.
- **Glitter.** A fine noise *gradient* on the normal — what a specular reads is
  the tilt — so the highlight breaks into moving sparks instead of a smooth
  sheen. Faded out with the same footprint as everything else, for the same
  reason and more urgently: unresolved glitter is white noise, and a bright
  highlight is the worst place in the frame to put any.
- **A pond is a mirror** (v1.462.0; the owner: "nice if water also was more
  reflective"). A pond or a sea reflects a cubemap of the hole baked once per
  hole (`bakeWaterEnv`), over the water nearest the line of play. On long-game
  ponds the ray is followed to a ring 45 units out before the lookup
  (`envAt`), so the far bank stands upside down under itself; the waves are
  held to a fifth in light air and grow with the wind; and the mirror term is
  stronger than Fresnel's. Burns keep their own look. On a shared estate,
  `stepWaterEnv` lets the new tee draw first with sky in the water. Each
  of the next six frames draws one cube face with trees selected from
  that view. Only the finished reflection fades in. A new hole cancels any
  unfinished capture. First builds and the turntable's still frames capture
  all six faces at once.
- **An honest alpha.** A pond's surface goes opaque at a grazing angle and
  clear looking down. Fresnel already knows that ratio, so the pretty path
  spends it instead of sitting at one hardcoded 0.86, and foam — which is air —
  is opaque. A sea, already at alpha 1, is unaffected.

It is a fill-rate bill and nothing else: no geometry changes, no gameplay, so
it is a switch rather than a quality preset. <kbd>O</kbd> or the **Water** chip,
next to the sound chips because it is the same kind of decision — the thing you
turn off when the fan gets loud. Remembered *off* rather than on, so a machine
that has never been asked gets the good one.

#### The long game's water knows its shore (v1.360.0)

The owner: "see if we can improve the look of the water … for water on the
actual map as hazard — for the mini golf ones they are alright as is." So the
ponds, meres and burns of the open courses, and the scenery creek round them,
compile the same shader with two more defines, `SHORE` and `FLOW`; mini golf
water never sets either and draws exactly as before (`shader-tests.html` →
"LONG-GAME WATER" holds both halves of that).

- **The sheet is told where the bank is.** A long-game pond's top is no
  longer the box's face but a grid over its rectangle (`render.js →
  shoreSheet`). Each point asks `P.surfaceTop` how deep the water is there —
  a hollow's floor, a pad's top, or nothing, which is the open box of a dug
  pond — and a signed distance to the waterline is seeded where the depth
  crosses zero along a grid edge and swept out both ways (8-neighbour
  chamfer), so it lands on the line where the ground really cuts the water.
  The rectangle's edge counts as shore too (that is the kerb). Baked into
  `attribute vec4 shore`: distance, depth, and for a burn its distance down
  and across `w.line`; `attribute vec2 flow` is the burn's way downstream.
  Fully dry cells are left out. The creek's ribbon bakes the same two
  attributes by hand (edges are the bank, the middle a third of a unit deep).
- **Both paths:** shallows that lighten and clear towards the bank (alpha
  drops to 0.55 at the edge, so the bank shows through instead of stopping at
  a ruled line), a soft bright fringe right at the waterline, and on a burn
  two ripple trains with their crests across the channel travelling down it,
  phased on the distance *along the line* so they follow its bends. Two
  cosines, under the same wave LOD as the sea — phones get the burn running.
- **Pretty only:** the fringe broken into lace that laps in and out, a fainter
  second line further out, caustics (two ridged noises drifting against each
  other) on the shallow bed in sun, and flecks of foam carried downstream on a
  burn, long along the line and thin across it.

**Looks shared with Home Turf** (2026-12-22). The made-up long courses wear
what the owner liked on the real ones, each sized for them and all decided by
`render.js → drawnLong` (long, not Home Turf, not in a tour world):

- Ponds and burns are `CRISP`: dark, solid water to a dark line, with only
  faint foam on a burn.
- `wetBanks` gives each pad the waters it runs into, so its blades stop at the
  waterline. Without that the rough's tips came up through the solid water as
  saw teeth.
- Stones lie in the water's edge in runs (`scenery.shoreStones`, off the
  waterline `shoreSheet` finds; the biggest is `SIZES.shoreStone`). They are
  never on the bank, which is in play. One mesh a hole.
- A burn's reeds are many thin stems instead of a few tall spikes, and its
  gravel beach is about half as wide.
- The turf has less contrast between root and tip, and drifts between lush
  and straw in broad patches (`GRASS.long.patches`, a `turfBiome` under a
  half). The strength is a uniform, so there is no extra program to compile.

The trees needed nothing: both kinds of course already share the leaf cards.

**Its edge on dark water** (`CRISP`: cut ponds, rivers, the made-up long holes).
The owner first wanted it sharper, then found it "still quite too sharp". Not
blur: the last 0.26 units of the mirror give way to mud and the line wanders a
little, and on a real course the bank outside it is painted dark and wet for
about two metres (`margin` in scenery.js, mark 140 in the fairway map's A), so
it costs no draw call. Shores set with stones or sleepers keep a clean line.

**A stream in the country** (`addCreek`, `BROOK` in shaders.js) on a made-up long
course keeps to its longest level stretch (`levelRun`), because the line knew
nothing of crags and climbed them as a sheet of glass. Its sheet is wider than
its water: the shader paints the outside as wet mud and lets the line wander,
so there is no bed and no bank mesh. The surf of a burn was a white kerb on it.

**A fountain** is one mesh whose arcs the vertex shader moves: soft streaks,
mist in the plume and foam where they land. Opaque triangles read as paper.

**Its pace.** Set the water's bearing once when building the hole, including
when reusing its meshes. A passing gust changes the slope and advances
`R.waterClock` a little faster. Turning the wave pattern with every gust
rotates it about the map origin. At Vidbynäs South 1, even a small turn then
sweeps whole crests across the pond in a fraction of a second.

`SIZES.water` in config.js sets the rate for a lane (0.7), a drawn long hole
(0.4) and a real lake (0.26). Real ponds and creeks use `pond` (0.09).
Rain divides that rate back out. On `CALM` water, short ripples break up reflected trees in
patches and taper off near the bank. Leave out sea foam and backlit crests.
Keep the dark `CRISP` edge that hides overlaps between pieces of a creek.

Photo references from [Berkeley BSDS500](https://github.com/BIDS/BSDS500)
(Arbeláez, Maire, Fowlkes and Malik, 2011) show
[trees along a sheltered bank](https://github.com/BIDS/BSDS500/blob/master/BSDS500/data/images/train/140055.jpg),
[small waves against reeds](https://github.com/BIDS/BSDS500/blob/master/BSDS500/data/images/train/43083.jpg)
and [broken reflections in open water](https://github.com/BIDS/BSDS500/blob/master/BSDS500/data/images/test/78098.jpg).

**A ball going in** sends out real waves (the owner, 2026-12-23: "the ripples
could be better and be actual physics"). They tilt the surface in `WATER_FS`,
so the reflections and the sun bend with them; the flat white rings they
replaced lay on top of a mirror that never moved. No simulation and no extra
pass: deep water sorts a splash by wavelength, so the wave number at distance
`r` after time `t` is `g t² / 4r²`, and a splash costs one sine a pixel
(`groundfx.js` → "the waves"). `ripN` is 0 with nothing going on, and the loop
ends at once. Gravity is the earth's on a real course. A harder entry makes
longer, faster waves, the falling column sends a second train, and each of the
two nearest banks throws one back, as the wave of a mirrored splash behind it.
Eight at most; a drop or an echo never displaces a ball's own. Where a live
world draws its own water (`R.place`) the old rings are still used. The crown
and the jet that stand up out of it are one thin film shader (`FILM_VERT`,
`FILM_FRAG`): clear in the middle, white at the edge, lip and streaks, torn as
it falls. They were flat white and read as cut paper.

### Light

Three lights, and the weather sets all three. The sun changes most — an
overcast takes it to a fifth and hands the difference to the sky, the golden
hour drops it towards the horizon and warms it — and its shadow **softens** with
the cloud rather than merely fading, because a sharp shadow under a solid
overcast is the loudest possible way to tell a player that the sky is a
picture. The third is a fill from the opposite side, tinted the same colour as
the sky: without it the shaded face of every rail is flat ambient and the hole
reads as a diagram.

One thing worth knowing before touching any of this. **The lit materials in
this game hand three.js an sRGB hex as if it were a linear albedo**, and have
always looked the way they look because of it — that is the palette. The two
unlit shaders, the sky and the water, have no lighting to bring them back down,
so they convert their colours properly. The exception inside the exception is
the **fog colour, which is deliberately left unconverted in both**: it is the
colour the sky has to *match*, and what it is matching is three.js's own fog on
the lit materials. Convert it and the sky ends a visibly different colour from
the ground it is meeting — a seam straight across the middle of the picture.

#### A day has a bright side (v1.587.0)

The owner, after looking through three.js's showcase: "We must be able to do
much better?" The renderer was not what held the picture back. Sun and sky lit
the ground almost evenly, so nothing had a shaded side, and the pale albedos
above came out as mint. What changed, and what turns each part off:

- **`sunBalance`** (render.js) moves light from the sky to the sun by how sunny
  the weather is. It gives `day`, 0 to 1, which everything below scales with. It
  is 0 under a closed sky, after dark and indoors (`stars`, `cloudLum`), and in
  a live world, and small under a low sun, which only grazes the ground.
- **Cloud shade** (`cloudShadeChunk`) drifts over the course with the wind. It
  is spliced into three.js's own shadow lookup, so whatever takes a shadow
  takes it, with no extra light, texture or pass.
- **`curve`** in the grade (postfx.js) deepens what is under the pivot and
  leaves sunlit sand and white rails alone. Real courses get about half.
- **The air** (`airTint`, `deepSky`, `RANGE_FS_FOG`): fog nearer its picked
  colour, a deeper sky, and hills that go blue before they go pale. Anything
  that has to meet the horizon must ask `airTint`, never `skyTint(theme.fog…)`.
- **An evening sun is never under about twelve degrees** (`sunUp`). Dunmore's
  low sun was pulled down to four, which lit the trees and left the ground black.
- **Pale sand is toned down in full sun** (`buildSurfaces`), or its rake marks
  burn out to white. A theme with a `sand` of its own keeps it.
- **Shade keeps its colour** (`toe`, postfx.js). The grade's contrast ran as a
  straight line through the middle, and at 1.05 that takes 0.025 of linear
  light off everything: all a shaded spruce has. The owner marked the black
  trees on Parkland 2 and shaded ground on two other pictures as too dark. Contrast now bends
  into black, and `curve` stops deepening under 0.1. Worlds with a `contrast`
  of their own keep the straight line, for the black of their nights.
- **Shade on a real course's ground lets some sun through** (`DW.leafLight`,
  render-grass.js; turf, forest floor and shrub). `getShadowMask()` takes the
  fill lamp's light too, so rough under a wood had only the sky's and was near
  black from the ball. About a fifth comes through, greener.
- **What grows on the forest floor is broken up per pixel** (`REAL_ROUGH` in
  shaders.js, `wF`). The map's cells are metres wide, so from the approach
  needles and moss lay in flat patches with one clean edge. Keep the blend wide
  (0.12 to 0.92): a tight one made every green full strength. The carpet's rim
  tint (`uRim`) stays near the rough's own green, or a yellow strip runs along
  the wood.
- **The lowest spruce boughs level out above the turf** (`fillTree`, `tipLow`).
  Drooping into it, the ground cut them off in a straight line.
- **The forest floor is seen from below too** (`carpet`, `DoubleSide`). It lies a
  hand over the ground, and a low camera under a crest looks in beneath its
  edge: one-sided, that was a dark slot with the trees behind it (the owner at
  Tyresö 6: "some hole in the ground you can see on low camera angle"). The
  turntable does not lay the carpet: look in the game, with a low `pitch`. Its
  sprigs end in a ragged mound once small, or their mips fill to a box.
- **The forest floor opens round the ball, not above it** (`carpet`,
  render-forest.js). It lies higher than the ball, so whatever is well over the
  eye's line shows above the ball and hides nothing; cutting it all away, and the
  ball's own clearing with it, left a square slot of bare ground behind the ball.
- **Long grass takes the lawn's colour** (`buildSurfaces`) on a made-up long
  course whose theme names no `rough`: one cold green for all of them did not
  match the yellower lawns. The earth under it is darkened to the shade of the
  grass, or it shows as pale chips where the blades thin out at a pond.
- **Mountains and cliffs wear one picture of broken rock** (`cragTexture`,
  textures.js; `CRAG_GLSL`, shaders.js): blocks inside blocks, made once, laid on
  from three sides at two sizes, lit by which way each stone faces. The shape the
  ball meets is as it was. Folded noise was tried first and drew curtains, marble
  and walnut. `theme.crag` turns it on for a course's cut faces (`strataOn`):
  `'snow'` whitens only where a face is gentle (Alpenglow), `true` adds ledges bed
  by bed (Redstone, its arch, Hoodoo Bend, Hakone). Ranges have it unless `soft`,
  which keep `rgRelief`; `rgCarve` says how deep.
- **Coral Keys' islands are rainforest** (`range.jungle`, `RG_JUNGLE`): the same
  way of laying a picture on, of packed tree crowns seen from above
  (`textures.crowns`), with bare rock only where it is too steep for a tree.
  `range.clear` thins the haze on a range: at 1 the islands were mint.
- **Soft hills say what grows on them** (RANGE_FS_BODY): `crowns` draws their
  woods crown by crown (Parkland, Blossom Brook), `fields` lays crooked fields,
  hedges and copses under the open tops (Whinstone, Lyngvik), `moor` heather in
  patches with grey rock where it is steep (Dunmore). Heights are measured from
  `rgLine.y`, the treeline: `rgLine.z` is minus a million without a beach.
- **Wild rough** (`theme.wild`, made-up long courses): heather at Dunmore,
  fescue at Whinstone, in drifts through the rough in play. `wildAt`
  (render-trees.js) places the low plants and `TURF_WILD` (shaders.js) colours
  the turf under them; it is one formula written twice, so change both. Scenery
  only: the ball rolls through, none stand by the tee, and they shrink away from
  the ball and the last of the line to the eye (`partPlants`). They are painted
  cards (`wildTex`, the fringe's heather and tussocks too): spikes of geometry
  looked like crystals from a ball among them. They cast no shadow, which was
  most of what they cost.
- **Tall grass on the made-up long courses is painted tussocks** (`fescue` in
  life.js, `DW.strawStands`, `strawTex`): one instanced draw a hole, fewer
  triangles than the flat spikes it replaced. The theme's straw only leans on
  the picture's colours; tinted outright it was yellow hay. Their streams grow
  the real courses' bank tussocks, bigger (`dressBurn`, `plantBanks`).
- **Bushes** (`render-bushes.js`, every course but the real ones, which keep
  `bushShape`): a dark heart of painted leaves with sprigs standing out of it in
  tiers and two rings of them round the foot. The leaves are larger than life
  on purpose: at their true size a bush a metre high was a heap of crumbs. Lit
  from below the sun's side too (`bwGlow`), and the side the ball brushes past
  gives way (`DW.WAKE`). The foot of a bush stands under the drawn turf, so the
  lowest ring starts above its origin; started at it, the heart showed bare.
  By the streams, `fieldStone` and tufts of rush took the place of flat chips
  and stakes, and gorse has folded petals (`DW.blossoms`).
- **The meadow past the stakes** (`render-land.js`, `MEADOW`; made-up long
  courses on a `floor`, `DW.isMeadow`): the country's material takes the
  rough's own colour (`DW.roughTone`), its lush and dry and its wild patches at
  the line where the rough stops, and goes over to the country's in tongues over
  nine units, under a tile of painted grass. How far past the line a place is
  comes from a small map drawn per hole (`DW.layMeadow`). The blades round the
  ball grow out there too. It used to be one pale paint up to a clean line. The
  sines for lush, dry and wild are copies of the turf's: change both.
- **Ground mist** (`render-mist.js`, made-up long courses; the owner pointed at
  the Ocarina of Time remake's ground smoke): up to four layers of one instanced
  mesh that follows the land, thick in hollows, thin over water so a hazard still
  reads, none on a green or by the tee. How much is the sky's (`SKY`) times the
  theme's `groundMist`: Dunmore, Bellwater and Hakone have it in any weather, the
  other courses only on a misty morning, the canyons never (the owner: "Not all
  maps need the ground fog. Only select ones"). It is parted round the ball and
  along the way it has just come (`DW.WAKE`), and closes again. The layers only
  ever heave upwards: a trough lets the ground through in hard ovals, which is
  what was wrong with the flat banks. It is fill, so Auto on a touch screen draws
  two layers and Low none.
- **Mist seen flat is a veil**: the lumps were squeezed into long white streaks
  across a level fairway (Whinstone 2), so the flatter the eye meets a sheet the
  less of them is left (`flat0`, render-mist.js), only broad drifts. An even veil
  was wrong too: it greyed the grass, so it is thin, with clear places in it.
- **Long grass has no leaves in its tussocks** (`LONG_FLOOR` in `TURF_FS_BODY`):
  a tussock is noise pushed about by the blades. The leaf channel of `soilMap`
  laid at the two larger sizes was a rough of pale round scales, like lichen,
  seen from a ball in it (Hakone 1). Real courses still use it.
- **Mountains are broad hewn planes** (`RG_CRAG`, shaders.js; `textures.planes`):
  blocks taller than wide, with a few smaller ones broken out, and snow that
  stops at the edge of one. The finer picture (`textures.crag`) laid small made a
  range look like crumpled foil, and ribs of plain noise like a silk curtain.
  Alpine's near crags (`crag: 'snow'`) have broken ribs to match.
- **The canyon's far walls are bedded** (`RG_BEDS`, for a range with `bands`):
  layers of uneven depth that die out along the wall, on normals shared between
  the triangles (`vRgN`). Lit by its own triangle, each was a fold in paper.
- **A canyon's wall is worn sandstone** (`crag: true`; `strataOn`, `rkSwell`,
  render-grass.js; `roundRock`, render-ground.js): long flat swells with creases
  between them, lit by which way each leans, over the beds. Up close the crag
  picture was a stretched photo. The wall's triangles share their light where they
  meet, as each lit alone was a paper fold, and a gully's slivers a comb of
  strips. Anything that runs `computeVertexNormals` on it after (a tilted pad's
  shear) must round it again. The hewn blocks of the boulders came out as round
  spots at this size.
  Right under it, thin layers and grains of sand take over from the picture
  (`close` in `strataOn`), which was round smears there (Redstone 4). The floor
  below (`rockTexture`) has drifts with no outline and uneven pebbles: as discs
  they were flat oval spots seen from a ball on it.
  Hakone's cliffs (`crag: 'fluted'`) are rounded the same way: seen from below,
  Hakone 3's was a row of grey spikes.
- **The lagoon at Coral Keys** (`SHOAL`, shaders.js; `DW.shoalMap`,
  render-ground.js): the hole's sheet of sea reads a small map of how near a
  beach each place is, and goes from pale sand to turquoise to the deep under its
  own ripples. It was a flat turquoise band laid on top. Its reflection is
  blurred: sharp, the hills came back as dark cut-out patches.
- **Leaves and moss lie under the trees of a made-up long course** (`DW.leafBed`,
  render-grass.js; `LONG_WOOD`, shaders.js). A map over the hole says how far
  under the crowns each place is, off the trees as built; the rough paints it and
  its layers sink there (`BED_SINK`), and the blades by the ball thin out. It is
  the turf, not a sheet laid on it, so no edge stands up from a low camera. The
  colour follows the theme's first leaf: russet where that is red. A root's foot
  goes down through the grass to the slab (render-roots.js, `addFoot`), or the
  bare trunk shows below it as a second stump.
- **Steam off a hot spring** (`DW.steamVeil`, render-mist.js): one upright sheet
  facing the eye with wisps climbing it, over Hakone 2's pools and its geyser.
  Soft round sprites hung there as smudges. Thinner the nearer the eye, since a
  shot is played through it.
- **A post in the mist** (`posts`, render-mist.js): a sheet cut by a trunk or a
  stake ended in a ruled line across it. A small map of the hole gives every place
  its nearest post, and the sheet thins away over the last third of a unit of
  height above where the eye's line meets it. By distance alone nothing showed: a
  sheet is seen nearly edge on. Filled at the first frame, when the trees are up.
- **Trunks on a made-up long course**: the trees in play stand on the real
  courses' roots (`madeRoots`, render-figure.js; darker loam and a smaller patch,
  which was brick red by this green), a conifer's bare stem narrows (`STEM.post`),
  and the scenery trees, drawn whole in one leaf material, take bark on their wood
  only (`barkify(m, kind, true)`). A wood tree right by the camera goes altogether
  (`woodsMaterial` `whole`): cut by the pixel, its stem showed its hollow inside.
- **The grass answers** (`DW.WAKE`, `DW.GUST`): heather, fescue and tall grass
  lean out of the ball's way and come up again (`partPlants`), and gusts run
  down the prevailing wind across turf shells (`TURF_VS_BODY`, tangent-projected
  per-vertex waves replacing rigid chunk sliding), 3D blades, bank fins, and tree
  crowns (`DW.GUST` set once per hole after `W.build`), lighting both made-up
  and Home Turf open rough as bright crests (`turfGust`).
- **A long course's rough has a floor** (`LONG_FLOOR`): the lowest layer is
  closed and the ones above go where the ground is seen edge on, or a tee's rim
  shows them as stacked lines.
- **Evening grass is lit by the top of the sky** (`lights`), which is still blue,
  not by the orange horizon. A course with a low sun of its own gets more of it.
  By day too, by a little (Dunmore was dark green to black).
- **Turf seen along the ground** (`slant`, shaders.js). A stack of grass layers
  is flat strips from there, and tufts painted on the ground are streaks. Low
  over it the layers share one colour (made-up courses; `REAL_FLOOR` has its
  own rule) and the tufts pale. The made-up rough also stands 0.11, not 0.2:
  four layers on a phone cannot fill 0.2. `soilMap` is filtered at 8 or 16.
- **Grass blades on the made-up long courses**: the real courses' patch round
  the ball, 4.2 times the size (`BLADE_LONG`), over blade sheets with closed
  roots, which took away the pale flakes. Mini golf keeps its felt.

`three.js` itself stays at r128. Colour handling and light units changed in
later releases, so an upgrade would mean picking the whole palette again, and
none of the above needed it.

### After the course is drawn

`postfx.js` renders the scene into an offscreen buffer and turns it into the
image with one full-screen pass: bloom, shafts of light out of the sun, a
filmic shoulder so a white rail in full sun rolls off instead of clipping, the
weather's colour grade, a vignette, and a little grain to stop the sky banding.

- **The renderer's own tone mapping and output encoding are switched off** and
  this file does both at the end instead — otherwise the picture would be
  tone-mapped on the way into the buffer and graded on a value that had already
  been squashed, and the sky, a raw `ShaderMaterial` that three.js does not
  decorate with the tone-mapping chunk, would be the one thing in frame that
  had missed the treatment.
- **Edges are smoothed last** (`EDGE_FS`), on the full chain only. The scene has
  four samples a pixel, but they are averaged before the tone curve, and leaves
  and reeds are cut-outs, so both still stepped, worst on a monitor at one
  pixel to the point.
- **Bloom is two blurs.** One half-resolution pass gives a tight halo that reads
  as a mistake; a second at quarter resolution underneath gives the broad glow
  that reads as light.
- **The light shafts are free.** Marching the already-blurred bright pass
  towards the sun is the cheap version of god rays — the expensive part,
  isolating what is bright, has been paid for by the bloom. They fade out as
  the sun leaves the frame rather than switching off, and go to nothing when it
  is behind the camera, because `project()` gives a mirrored answer there and
  rays converging on a phantom is the one artefact a player would notice.
- **It measures itself.** A machine that cannot hold about 32fps with the whole
  chain loses the shafts, then the bloom, and keeps the grade — which is the
  part doing most of the work anyway. Two seconds of grace first, so a phone is
  not demoted for the frames it spends compiling shaders. Nothing to configure.
- **Multisampling moves into the buffer** on WebGL2, because rendering into one
  throws away the canvas's own — a jagged rail in exchange for a nicer sky is
  not a trade.

### The three cameras

The camera is never flown directly. It is placed off the aim line, which is
what makes "drag left, aim left" true from any of the three seats `V` walks
between — and each of them is turned, in place, by the
[view dial](#the-view-dial): `cam.mode` is which seat, `cam.view` is how far
round from it the player has walked, and `updateCamera` is where the two meet.

- **Follow**, behind the ball and down the shot. The one you play from, and the
  one a new hole always starts in. It is lifted over ground behind the ball
  (`render.js → sightLift`, v1.219.0): the line from the seat to what it looks
  at is sampled over the ground and the seat goes up until that line clears
  it by `SIGHT_CLEAR` (1.1, a rail and a little). The Snow Globe's tee is at
  the foot of the glass, and from nine units back the seat looked at the ball
  through the bank, the picture under the firs a white wall ("can't see the
  hole for the flag", `edges`). Where nothing behind the ball is higher than
  the ball, which is nearly every hole, it is zero.
- **Side on**, square across the shot and low — about fourteen degrees above
  it, and the seat where the dial starts from a quarter turn rather than none. This game has a third axis and a bag of clubs with lofts in it, and from
  behind the ball the *height* of a shot is the one thing you cannot read: a
  wedge that clears the rail and a wedge that hits it look identical until it
  lands. From over here they do not. It looks at a point down the aim line
  rather than at the ball, so the ball sits at the edge of the frame and the
  ground it has to cross fills the rest. Which side it stands on is whichever
  is further *out* of the hole — the view is across the course rather than
  through a rail — and it only swaps when the other side is clearly better,
  because a choice that tips over on a hair sends the camera sweeping through
  the ball every time the aim turns.
- **Map** (mode `over`; the owner, 2026-12-22: "not that high up on the real
  courses, just enough to see the entire hole … the map should be able to aim
  your shot the same time", then "the overview and map can be kind of the
  same"). `render-camera.js → mapSeat` stands the camera at the nearest point
  that holds the hole between the bars (`R.mapRect`, measured by `game.js →
  frameMap`), solved exactly, not searched for. What it has to hold is
  `mapPoints`: a drawn hole's bounds; on a long hole the tee, cup, aim point
  and fairway, since the bounds are the fence, and on Home Turf the fence is
  round the whole club, which is why the old overview stood so high.
  It lies tee to cup up the screen and never turns with the aim. A tap or a
  drag points the shot at that spot (`groundAt`), and that is all one finger does
  there. **Two fingers** pinch it closer and carry it about (the owner, same
  day), the ground under them staying under them: `mapMove` keeps the zoom and
  the shift as an offset from the fitted seat, held to the hole and a margin
  round it, and to 0.8–8 times the fit. The wheel zooms at the pointer, the Zoom slider does
  the same thing, and pressing Map again, or straightening the view, frames the
  whole hole again. The ink's words keep clear of each other, of the bars and of
  the flag's tag (`tag` in `drawMapInk`), and "m left" is left out when there is
  nowhere for it. A trap: `mapSeat`'s centring had a sign wrong that only
  showed when the bars at the top were much deeper than at the bottom (Landeryd
  4 on an iPad had its green under the buttons), so test with uneven bars.
  Also,
  the swing pad is gone while the map is up (the owner, 2026-12-22:
  "remove the swing touch area from the overview"), and **Back to swing**
  (`#map-done`) stands where it was. The ink (`#map-ink`,
  game.js "the map", redrawn only when something moves) draws the aim line,
  the target with its distance and lie, what is left to the pin, and the arc
  of a full swing. The target is a distance *along the aim*, so anything else
  that turns the aim takes it along.

**Side on is mini golf's only** (same day: "the side view doesn't make sense
for the real course and the long game maps"): `cycleView` skips it on a
`longHole`.

**Always smooth** (v1.353.0, the owner: "avoid some unnecessary movements as
much as possible … a smooth camera, that is always smooth"). The eye and the
look chase the seat on a critically damped spring (`render.js → seatSpring`)
rather than a lerp. A lerp moves at full speed the frame its seat moves, so
every tap of the aim, every V and the strike itself was a jolt — measured with
a fixed-step recorder on Seaside 2, 6,000 u/s² and 550°/s on Follow → Side,
325 u/s² at the strike. The spring has the lerp's lag on a steady follow
(stiffness twice the lerp's rate), starts and stops gently and never
overshoots; a seat a long way off is chased more softly (by the square root of
the distance past `SEAT_FAR`), so V turns the view in about a second instead of
whipping it. A camera with its own path (the drop, the dive, the intro, the
replay, the lap, the long game's chase) hands its speed to the spring when it
lets go. Mode switches are now 414 u/s² and 4.5 rad/s at the peak, the strike
under 10. The strike/landing flinch (`KICK`) is off for the same reason; the
long game's presets had already taken it and the speed zoom out.

**Under the sea, the camera stays under the sea.** `backdrop.mjs → ceilAt`
gives the hole height of a ceiling for a world Portals never flies out of the
water (`SURFACE`, by world: the Kelp Cathedral's, set under its kelp canopy),
and `updateCamera` eases the eye under it along the line it is looking down, so
the map comes closer rather than tipping. Above it, Slack Water's map was the
sea's surface seen from its wrong side with the hole drawn on it, and The
Nave's own tee seat stood just over the water.

**The overview lifts the weather.** It used to be worthless on half the courses
and worse than worthless on a misty one: the fog distances are the theme's,
scaled by the weather (`buildHole`), and both are chosen for a camera standing
*on* the course rather than forty units above it — so the map of a hole in mist
was a grey rectangle, seen through four sheets of ground fog and whatever rain
was falling. Rather than special-case the weather, the camera lifts it.
`R.lift` runs 0 to 1 with the view and eases over about a second, and three
things ride on it: the fog's near and far are pushed out past whatever distance
the map is standing back at (`Math.max`, so a clear day is untouched — it never
*adds* fog), the rain and the mist banks thin to a seventh of themselves
(`weather.setAtmosphere`), and the markers come up — two rings at the cup, the
outer one breathing slowly. Both are drawn with the depth test off, so a ridge
in front hides neither. There was a pulsing ring under the ball too; v1.74.0
took it out on the owner's word that the ball is plain to see without it.

The cup used to get a beacon as well: an open cylinder four metres tall
standing in the hole, unlit, drawn through everything. Straight down it was
invisible, which is the only angle it was ever designed for; from the tilt the
overview actually sits at it was a fat yellow post beside the pin — taller than
the pin, brighter than the flag, and passing through every rail between it and
the camera, because the depth test was off. The flagstick already marks the cup
and is the right height for it, so the beacon is gone and the outer ring does
its job from the ground.

None of it touches the hole. The weather is exactly what it was the moment you
drop back behind the ball, the water reads the same lifted fog as the lit
materials so the sea cannot go grey while the greens beside it stay clear, and
the simulation has never heard of any of this.

### The long game is drawn at its own scale

The long game is the mini golf physics at about a fifth of a real course's
size, read as `LONG_M` metres to the unit — and until v1.217.0 it was drawn at
mini golf sizes too: a ball nearly two metres across in the course's own
metres, a driver bigger than the cart parked behind it, and a camera standing
over the whole thing like a model on a table (the owner: "scale is a bit off…
perhaps long game and mini golf have to use different scale"). Now, on a long
hole (`G3.longHole`, a world's as well as a course's since v1.231.0), the ball
and the cup are smaller — in the physics, not just the picture.

**One size, tee to cup** (v1.250.0, the owner: "The ball should have a
persistent size in the world"). From v1.217.0 the ball was only *drawn*
smaller out on the course (`LONG_LOOK`), because the cup was the physics' cup
and could not shrink with it; so the look eased back to full size near the
green, and the ball grew nearly three times over on every approach — held
still in the air from v1.245.0, but swelling once it stopped. Now a long hole
has its own ball, cup and cup depth (`G3.ballR`, `G3.holeR`, `G3.cupDepth`,
off `CONFIG.LONG_BALL`): the ball at `BALL` (0.45) of the mini golf ball, the
cup at `CUP` (0.6) of its cup, everywhere on the hole. Everything that asks
how big the ball or the cup is asks those three, never `CONFIG.BALL_R` and
friends, unless it is only ever about a lane. The renderer draws the ball, the
club in hand (`bag.addressUpdate`'s `look`), the trail and the aim strip at
`G3.ballR(hole) / BALL_R` of the meshes' size (render.js `lookFor`, `R.look`),
cuts every green for the hole's cup (`R.cupR`, `R.cupD`, set in `buildHole`),
and seats the camera at `SEAT` (0.6) of the mini golf distance on the whole
hole (`seatLook`), so the ball keeps one share of the screen. Mini golf reads
the same numbers it always did.

The cup shrinks by less than the ball, so it is about 3.3 balls across where
the real one is 2.5. Measured on a flat long green before choosing: at
0.45/0.6 a putt at the middle drops hit as hard as it did at the full sizes
(four units past), and the width that drops at a lag's pace is 60% of the full
sizes'; 0.45/0.45 kept 42% and lipped out firm putts, 0.35/0.35 kept 31%. No
cup constant needed retuning — `LIP_GIVE`, `CUP_RESTITUTION`, the green's
friction and the putter are as they were — and the substeps (half a ball per
step) stay under the cap even for the driver. The ground is climbed from the
same height under the ball at either size (physics `stepUp`: `STEP_UP` plus
the radius the ball lost), so no long hole's terrain moved. `tests.html` →
"The long game's ball and cup".

**v1.397.0: smaller again.** The owner, beside a screenshot of another golf
game's green: "Other games scale a bit different then us on greens … Could we
reduce ball and cup size a bit?" `LONG_BALL` is 0.29/0.41 — both about a fifth
smaller, the cup still 3.5 balls across — with the seat left where it was, so
the ball takes less of the screen and the green reads bigger round it.
`turntable.html` now draws a long hole's ball at that size too (it drew the
mini golf ball before), and takes `ball=x,z` to lie it somewhere other than
the tee, for a putt's picture with `eye`/`at` behind it.

**v1.392.5: a smaller ball, a softer, bigger green.** The owner: "the greens
are too bouncy … Greens are too small. Ball is too big and the scale is a bit
off. Putting Is Soo easy for long game." So `LONG_BALL` is 0.36/0.5 (the cup
about 3.5 balls across, and a fifth narrower than it was); a long green lands
on `LANDING_LONG.green` (physics `landingOf(kind, long)`: a mini golf green
keeps its felt hop; 0.20 bounce / 0.70 grip since the owner found the first
0.12/0.62 too dead on a chip); chips and long putts have narrower clean bands and
costlier misses (`SWIPE.CHIP`, `SWIPE.LONG_PUTT`); and `courses.js →
growGreens` lays every inlaid long green up to `GREEN_GROW` (1.25) bigger
round its own middle, as far as its ground allows — clear of other inlays,
water, trees, props and the stakes by `GAP`, and flush with the ground to the
same 0.002 `tests.html` holds every inlay to. It runs before the hummocks and
the bunker lips, so both keep off the grown edge, and once per green on shared
ground (`g.grown`).

On a long hole the speed lens is off except under the driver's riding chase,
which is the one seat there that moves with the ball.

### The long game's air

Read at `LONG_M` metres to the unit, the mini golf flight (eighteen units a
second squared, no drag, a lift that does no work) was ten g: a drive went
nineteen metres up and was down in 1.5 seconds, landing at the 130 m/s it left
at — a real flight played three times over speed. Slowing the clock (v1.220.0)
was not the answer; the owner, v1.224.0: "fix the physics for the long game
… more better feel for the ball path".

So on a hole `G3.longHole` says yes to, a lofted shot flies real air
(`CONFIG.AIR`, physics.js `airStep`): the earth's gravity, drag as the square
of the speed, and backspin's lift square to the velocity, also as its square,
all at `LONG_M` metres to the unit. Each club's launch speed (`v`, per unit of
its power) and lift (`cl`) are read by loft, solved so a full swing finishes
where its card always said (driver ≈ 228 m — trimmed to ≈ 207 m in v1.361.3,
`v` 0.459 → 0.43, because a 130% thrash reached too far too easily; the card's
`carry`/`total` columns still describe mini golf) with a real ball's shape: the
drive climbs on its spin to about twenty-seven metres and comes down 38°,
far slower than it left; the irons top out at ten to fifteen metres and the
wedges at thirteen to eighteen.

**On the game's clock, not the wall's** (`AIR.PACE`, v1.226.1). At real time
the drive was up for 6.4 seconds and took eight to stop, three times as long
as the same swing on every World Tour map — the owner: "long game felt real
off compared to normal world sports maps". A flight played `PACE` times over
follows exactly the same path if gravity goes as `PACE²`, the launch as `PACE`
and the spin's wear as `PACE` (drag and lift, as the square of the speed, look
after themselves), so the air keeps the real shape and is flown about 3.2
times over: the pace at which its gravity is the ground's `GRAVITY`, so the
hops and the roll after it are on the same clock too. A drive is up for 1.9
seconds, like any other map's. The faster landing runs further, so the
clubs' `v` were re-solved at that pace for the same cards. The air lasts from the strike through every
hop until the ball rolls; the roll, slopes, and anything leaving a ledge
afterwards are the ground's physics as before. A long tour or forge hole flies
it too since v1.231.0, under its own `gravity` (`airGrav(hole)`: the Cloud
Kingdom's 0.7 is a floatier drive); a hole of green, a putt, never does.

What it moved: the cards on a long hole are measured in the air (game.js
`lieCards`, which the tee's `teeClub` reads), and so are the meter's run table
and the aim line's distance marks (`runTable`'s `air`). Sidespin up here goes
as the square of the speed too (`AIR.VREF`), so a shape turns the ball by the
ground it covers rather than the seconds, and `physics.bendTime` hands swing.js
that span — without it a draw, slowed by the drag, finished a unit past its
line. The aim cone previews 3.4 over `PACE` times the seconds (the same
ground — at the default pace about the plain flight's), and the chase below
follows it. tests.html → "The long game's air".

### The long game draws its flight

Drawn at its own scale, the long game's gravity is ten of the earth's: a full
drive went three and a half units up and came down thirty-six units away in
1.7 seconds, and was over before the eye had found it (the owner, v1.220.0:
"long game feel needs to be improved … the flight path and such"). Two
things answer it, and neither is read by the simulation. (A third, a slower
clock while the ball was up, went in with them and came out at v1.223.0: the
owner, "the fake airtime is not feeling that good on the long game map".)

- **The tracer** (`CONFIG.TRACER`, render.js `stepTracer`). The speed streak
  behind the ball is a fraction of a second long, which on a lane is the shot
  and on a long hole the last few metres of it. So a long-game shot is also
  drawn as one line behind the ball, from the strike, through every bounce, to
  where it stops. It is in the scene from the hole's build with a degenerate
  pair in it, so its program is never compiled mid-shot, and it goes at once
  if the ball is dropped somewhere else.
  **One line, never redrawn** (the owner, 2026-12-25: "One line before rest
  then a new one afterwards", then "tracking … can be improved during bounces
  etc and moving slow"). It used to stop at the first bounce, and a chip's roll
  was flattened and added when the ball stopped. Now each point goes in as the
  ball passes and stays put. `physics` keeps every touchdown with its time
  (`world.touches`): the ball is drawn up to one step behind the physics, so a
  touchdown in the last step waits a frame, and the foot of a bounce is where
  it was and not where a frame fell. On the ground the points are a hand
  apart, closer round the cup, and lie at the height the ball is drawn at
  (`rollY`); chatter under a ball's radius is left out.
  **A thread in the world** (the same day: "a bit more subtle and like an
  actual 3d line"). `drawTracer` lays it out on the screen, with soft edges,
  round corners and no two points nearer than 3 pixels, because a world-space
  ribbon pinched and twisted wherever points crowded. Its width is `WIDE` ball
  radii at each point's own distance, held between `PX_MIN` and `PX_MAX`, and
  fainter where it would be thinner still; it is lit on the side towards the
  sun. It is tested a little nearer than it is so fairway grass does not cut it.
  **Under the ball** (the owner, 2026-12-29: "it should always be drawn under
  it and from the center"). It runs through the ball's middle, comes in over
  `CLEAR` radii from it, and the shader leaves out whatever would cross the
  ball: the pull towards the eye had put the last of it on top.
  **A putt's line is only seen once the ball has stopped** (`TRACER.SHORT`):
  the owner did not like a white line running after a putt (v1.302.0). A putt
  or a shot from inside 50 m keeps its line for 7 seconds, others under one.
- **The chase** (`CONFIG.LONG_CAM`, render.js `watchChase`, v1.231.0). The
  follow seat is measured off the ball, so it went up with a drive exactly as
  far as the drive did; then (v1.220.0–v1.228.0) it was held down and given
  the launch's lag, which fell sixteen units behind a drive by the top,
  looking up at a speck, and closed on it in a rush on the way down — all of
  it emergent, a lerp chasing a seat moving at the ball's speed (the owner:
  "fix the full chase so it feels better"). The chase is a seat of its own,
  placed rather than eased: from where the camera stood at the strike it drops
  back to `DIST` behind the ball over `GROW` and rides there, turned along the
  ball's course; the eye sits `UP` over the ground under the ball (eased, so a
  raised tee or a bunker lip does not move it) plus `RISE` of the ball's
  height, and on the way down holds `DIVE` of what the ball has fallen, so the
  flight ends looking down on the landing — on Parkland 3 a drive goes from
  −20° at the strike through level at the top to −28° at the landing, six
  units back the whole way. It is blended in over `IN` and out over `OUT`
  from the first landing on to the follow seat, and while it holds, the
  camera's own lerp is taken off it (a lerp on a seat moving at a drive's
  speed trails it by speed × the lag, a gap that shrinks as the ball slows —
  the lurch). Follow seat only; the side seat keeps the launch lag, at
  `RELEASE` times its mini golf length on a long hole.
- **No whips** (v1.235.0). The owner on the Pop-Up Book: "very jarring …
  must be more smooth. Gives you motion sickness now." Traced frame by frame
  at a fixed 60 Hz (a 5-iron from the tee), the camera had four corners in it,
  each fixed where it starts:
  - *The dip at the strike.* The seat looks over the ball by the hill in front
    of it, and that tee faces two units up the page. The chase looks at the
    ball, and took that offset away over `IN`: the view dived ten degrees in a
    tenth of a second and swung back up as the ball rose, 1.8 rad/s each way.
    Now the chase keeps the strike's offset and gives it back over `LOOK`
    (1.2 s), and blends from the seat *as it stood at the strike*, carried
    with the ball. The seat worked out afresh re-aims at the hill as the ball
    leaves it.
  - *Eye and look out of step.* While the chase is on, both ride a critically
    damped spring (`SPRING`, render.js `chaseSpring`) that is told how fast the
    seat moves, so a steady flight is followed with no lag and only the strike
    and the bounces are softened.
  - *The lift over a bank* (`CONFIG.SIGHT_EASE`, render.js `easedLift`). It is
    read off the ground at a few points, so on stepped ground it stepped:
    half a unit in a frame. It is on a spring now. The clearance under an eye
    left behind is eased up too, not set.
  - *The drop back* (render.js `dropTo`, game.js `dropBack`: out of play,
    water, stuck; and a drop taken off the penalty card, below). The seat jumps the length of the shot, and the camera eased
    after it, twenty units back up the hole in half a second at up to fifty
    units a second. Now it is the intro's cut: the frame is held and
    photographed, then a short push in on to the tee while the picture wipes
    away. A drop that leaves the seat within three units is eased as before.
  - *The hold and the penalty card* (game.js → the penalty card,
    `physics.dropSpot`). Into the water or out of play, the shot no longer
    cuts straight back: the frame stays on the ball for a couple of seconds
    while the splash plays (the ball sinks; one over the stakes coasts on, for
    the look only), any press skipping it, and then a card offers **Drop**,
    by where the ball last crossed on to playable ground, or **Re-hit** from
    where the shot was played, which it takes after five seconds. Water is a
    stroke either way. Out of play gets the hold and no card: out of bounds is
    stroke and distance and nothing else (Rule 18.2; v1.239.0 offered a drop
    at two strokes, the local rule E-5, until the owner: "read up on the
    rules, you can't drop from OOB"), so it is always the replay. A ball off
    the edge of the world (`world.fell`: below `OOB_Y`, or off a sculpted
    hole's `edge`) gets no hold either — it has stopped where it went over,
    and two seconds of that was a frozen picture (v1.246.0, the owner: "when
    falling to endless dont pause like this") — so it is the replay at once.
    `dropSpot` reads the ball's path through the shot (`state.track`, sampled
    by game.js), takes the last point over dry, staked-in, playable ground,
    and tries spots out to two club lengths round it and then back along the
    line in, nearest first, settling each on a copy of the world: the first
    that holds a ball still and dry, no nearer the hole, is the drop. None,
    and there is no card. The caddie, the demo and the range keep the old
    straight replay. `tests.html` → "The drop".

    **Where on the line** (v1.317.0, the owner: "select the line for the
    drop — drag a slider on the screen for the placement, auto select if you
    don't choose within 5 s"). The card has a Near … Back slider along the
    line from the pin through the crossing (Rule 17.1d(2), back on the line),
    the distance to the pin under it, a bead on the ground at every stop and
    the brass ring on the chosen one. `physics.dropLine` starts the line on
    `dropSpot`'s spot, and `walkLine` walks it back in hole-sized steps
    (7% of the crossing's distance to the pin, 0.8–6 units), settling each
    stop on a copy of the world, each further from the pin than the last, up
    to a club length either side when the line itself will not hold a ball;
    it is resumable, and game.js walks it 4 ms a frame from under the
    splash hold, so the card opens with the slider ready and no frame freezes
    on it (one hole needed half a second in one go). Left alone the
    card takes Re-hit after five seconds as before; touching the slider is
    choosing the drop, so the countdown starts again and takes the drop
    where the slider is. The filled button is always the one it will take.
    A line with no lie past the first (it runs on into more water — a ball
    in the sea beyond the pin) gets no slider. On the drawn holes about four
    water shots in five get one.

    **The ball on the line** (v1.320.0, the owner: "the line should be
    interactive, so you can see the ball while sliding"). When the card
    opens the ball is lifted out of the water on to the drop (`game.js →
    penBall`) and the camera goes to it as to any ball at rest
    (`render.lineCam` lets go of the shot's chase and short-game look);
    Re-hit is still what the countdown takes until something is touched.
    A drag anywhere on the course then pulls the ball back along the line,
    a stop for every 44 px down the glass and nearer going up, with the
    camera following it — down, because from behind the ball back along the
    line is towards you. It counts from the press rather than picking the
    bead under the finger: the beads move as the camera follows the ball,
    and the ones further back are behind it. The world under the card is
    thrown away either way, so the lifted ball is never played; the re-hit
    still goes from `w.origin`.

  The same shot after: the view goes from −12° to −7.6° with no reversal;
  the fastest turn in the flight is 0.36–0.57 rad/s, down from 1.84, and the
  angular acceleration peaks at 5.7 rad/s², down from 34. Before the Fire,
  which nobody had complained about, went from 1.17 to 0.66 rad/s.
- **Into place on the backswing** (`LONG_CAM.WINDUP`, render.js `setWindup`
  / `stepWindup`, v1.235.0). The owner, next: "I guess it's not only that
  map. Perhaps when you start the stroke you can start to align the camera
  with a better start position?" While the club goes back (the swipe pulled
  past `MIN_POWER`, or the needle or the arc running; game.js sets it every
  frame), the follow seat on a long hole eases on a critically damped spring
  towards where the chase would be a second in: `DIST` back on the aim line,
  `UP` over the ball, looking at the ball. On the Pop-Up Book that is from
  four units back to almost six, the look coming down off the hill on to
  the ball, done before the strike. After a 0.8 s pull the fastest turn in
  the flight is 0.50 rad/s there and 0.46 on Before the Fire (0.57 and 0.66
  without it). A pull let go of without a shot eases back.

- **Held, then followed** (v1.238.0, render.js `watchChase` / `follow`,
  `LONG_CAM.LEASH…SETTLE`). The owner: "the chase camera should be a lot
  slower. Like keep it static then follow. Especially for short game … felt
  like it's going back and forth", then "it looks quite ok for driver, but for
  any other club it's weird". Traced at a fixed 60 Hz, a pitch's camera went
  back to `DIST` at the strike and forward again to the address after it: three
  reversals along the line, sixteen units of travel for a six-unit shot. So
  only the clubs in `RIDE` (the driver) keep the riding chase above
  (`rideChase`, unchanged, and the backswing move is theirs only). Every other
  club's eye stands where it was at the strike and only the look turns, until
  the ball is `LEASH` units off; then it walks after it on a critically damped
  spring (`FOLLOW`) never faster than `MAX`, and from the landing it walks to
  the follow seat at the ball (`R.rawSeat`) and hands over inside `ARRIVE`.
  A shot from inside `NEAR` metres of the flag holds `HOLD` seconds first
  ("perhaps around 1 s then move the camera"). The same 5-iron: eye at 10
  u/s at most (17 before), no reversal; the pitch: none, nine units of travel.
  After any long shot the seat stands `ABOVE` higher and comes down over
  `ABOVE_T` once the ball is at rest (render.js `stepAbove`).
- **Closer on the green** (`CONFIG.GREEN_SEAT`, `greenZoom` in
  js/render-camera.js; the owner, 2026-12-23, over a 1.4 m putt: "while on
  green. Perhaps we zoom in a bit right?"). With the ball on a real green the
  seat is half as far back from 2 m and in (3.8 m instead of 7.6), 0.68 of it
  at 12 m and the whole of it from 25 m, and it looks a little up the line, so
  the ball sits lower and the hole stays out from under the buttons
  (`fitPitch` now also flattens a short putt's view for the hole itself). It
  goes by where the ball lies, not by the club, so the walk after a chip ends
  there in one move. A zoom the player has changed keeps part of it, down to
  none at the far end. Judge it at the zoom a real hole starts at, 16.5
  (`startZoom`), not at the dial's 9. The golfer's lie-down read needs the eye
  at least 3.5 m back on putts over 2 m.
- **Closer from the tee** (`CONFIG.START_SEAT`, `startIn` in
  js/render-camera.js; the owner, 2026-12-28: "For real golf should we start
  the camera closer?", "And long game I guess as well", and of three pictures
  "Middle is good perhaps? Lets go"). Off the green the seat is 0.75 as far
  back (7.1 m instead of 9.5 on a real tee) and lower, with the flag a little
  further down the frame. Greens, `hole.back` tees and the zoom's far end are as they
  were. Closer than this cuts the golfer off and hides a green below the tee.
  The lift for a climb is scaled too, or the ball leaves the foot of the
  frame (Alpine 2).
- **Never stuck in a tree** (`peekTrees` in js/render.js, `peek` in
  js/render-trees.js). The owner's 3 wood from the rough had the camera inside a
  crown, the ball and the golfer hidden by leaves ("Can you turn the tree see
  thru?"). On a real course the leaves, the bark and the root flare in a cone
  from the eye to the ball are drawn faintly while a shot is set up, from when
  the golfer steps up ("when you tee up for your next shot, not before"). Faint
  is one of the pixel's four samples (`alphaToCoverage`), so it needs no sorting
  and leaves do not add up; the first `PEEK.CLEAR` from the eye is left out.
  The seat does not move, so the director's plans hold, and the tree keeps its
  shade and its place in physics. A new material for trees near the ball must
  go through `DW.peek`; a pond's reflection turns the cone off.
- **A ball behind a tree is a ring** (`stepRing` in js/render-camera.js). While
  it is away the trees are solid, all but the leaves on the lens, and a white
  ring of a fixed size on the screen shows where it is through whatever hides
  it. The ring stands a little nearer the eye than the ball, or the turf the
  ball lies on would count as hiding it.
- **Never under the turf** (`nearPlane`, `turfAt` in js/render-camera.js). The
  near plane was a fixed 0.1, which is 80 cm on a real course. Zoomed in on a
  putt with the view dragged flat, the eye is 15 to 30 cm up, so the green in
  front of it was cut away and the pond and the bunkers showed underneath (the
  owner, 2026-12-23: "still able to see underneath something"). About four in
  five such views did it, on every real course. The near plane is now set each
  frame from the eye's height over the drawn ground, down to 0.006, and is 0.1
  again once the eye is up; the seat also keeps `EYE_FLOOR` over the grass.
  Over 12 units up it goes out again, to 1 at most: from the overview the
  fairway and the ground under it shared a depth and the stripes broke into
  pale specks (2026-12-29).
  Mini and long holes never get low enough to need it. Anything that moves the
  camera after `DW.nearPlane` in render.js has to call it again.
- **The camera director** (js/director.js, `LONG_CAM.DIRECT`; the Default
  camera on the real courses and the other long ones. The owner, 2026-12-21:
  "I want to have smooth camera and for the camera director to predict the
  golf path so it can have as smooth movement as possible. I tried to
  implement 'max angular motion' but that was too much"). What was wrong was
  not the cap's number. The older cameras are a chase, a hand-back and a turn
  to the cup, one after the other, each reacting to the last; the cap then
  held the *view* behind while the *eye* went on to the next seat, so after a
  9 iron over the flag on Sveg 1 the ball was off the side of a phone for
  over three seconds. Now game.js `planCamera` flies the shot ahead at the
  strike, works out the next address (`render.js → nextSeat`), and
  `director.plan` draws one move from this address to that one: a rough wish
  for every moment, then the least-jerk curve near it, solved forwards and
  backwards in time, so it starts turning before the turn is needed and has
  no lag. What is smoothed is the look point, heading, tilt and log distance,
  not the eye's position, so the turn is smooth whatever the eye does. The
  ball is projected and the look pulled over where it would leave the frame;
  a banked rise keeps the eye off the ground. There is no turn cap.
  Measured at 60 Hz, before → after: that 9 iron, turn acceleration 1345 →
  127°/s², settled 4.5 → 1.7 s after the ball; a hooked drive on Sveg 3, eye
  acceleration 584 → 26 u/s². Parkland 2's drive, 858 → 24°/s².
  Things to know: the plan is flown in `SIM_STEP` ticks because the physics'
  substeps depend on the tick, so it is the shot exactly; it is read on the
  ball's own clock (`R.cam.shotT`), which must advance by what was fed to the
  simulation, never be rebuilt from tick counts (a one-tick stall at rest was
  a visible jolt). The aim goes round with the camera (`R.trackYaw`). A drag,
  a pinch or the club going back lets go of it (`trackCamera`), and what is
  left of the turn is the older one. Chase, Follow and the other presets, the
  range, mini golf and the bot’s rounds use the older cameras. World Tour
  fairways use the real courses’ speed-dependent follow distance, including
  Inside the Worlds. Loops and warps keep their own cameras.
  **A shot from inside 50 m of the flag is watched, not followed**
  (`director.js → watch`, `DIRECTOR.WATCH`; the owner, 2026-12-22, on a lob
  from beside the green: "It goes a bit forward and then backward again and
  does a weird spin around … you can follow the path and understand if you did
  a good shot or not", and "it don't need to follow as aggressively as the real
  golf driver shots"). It had been the flight's plan bent into standing still:
  look, distance and heading were smoothed apart, so the eye they add up to
  went forward at 2 u/s, stopped, and backed off; and the walk began at the
  landing. Now the eye is planned itself: it
  goes `GO` of the way after the ball, never back, while the head turns once
  to the view with both the flag and the place the ball will stop, and up after
  the ball only as far as keeps it in; the walk round, the ball in the middle,
  is blended in as that comes to rest. **The golfer steps up a moment after the
  ball stops** (`DW.holding`), or they stood in front of it at once.
  How long it takes went back and forth the same day. First it stood still,
  held 0.6 s and walked round in up to 3.2; "could be a bit slower for shots
  and the green" made that 0.8 and 4.4 (they had meant the ball: `REAL_PLAYBACK`), and then of a 34 m lob over the flag:
  "a bit too slow. The camera is too slow to follow the ball and the turning
  rate is too slow". The waiting was the fault, so it no longer stands or
  holds. A 15 m chip "still takes too long" with the walk timed to the ball
  stopping, so it now sets off `EARLY`, before the landing, and rides along
  with the roll: there 0.3 s after a chip stops (it was 1 s), and round 1.4 s
  after a lob over the flag does (it was 5.1). **Do not make it wait again.** Then a 7 iron
  past the flag on Sveg 2: "after you miss flag. The turn around speed of the
  camera is too slow" (the owner, 2026-12-24). The next day,
  of a turn a third quicker: "still too slow when you over shoot the flag". So
  a half turn now takes 1.35 s after a full shot (`TURN`; it was 2.8), 1.3
  after a putt, 1.55 round the green, and all of them set off as the ball
  comes down or before: round 0.2 s after a 9 iron over the flag stops (it was
  1.6), 0.5 after a lob (1.3). The jolt limits in the tests went up for it,
  from 260°/s² to 360 and 650 for a lob. Not earlier for a full shot: with
  `EARLY` at 0.3 the flag was out of the picture before the ball landed by it.
  "Still think camera rotation is a bit too slow on real course when you miss
  green" (the owner, 2026-12-26): those numbers were of balls that stop at once.
  The turn was spread over all of the roll, so a miss that ran on for three
  seconds was turned after at a third of the speed. Now the turn takes its own
  time (`TURN`, 1.1 s for a half turn, 0.8 for 60 degrees) and the rest of the
  roll is ridden along with, facing the flag; a ball that lands short and runs
  past waits to be turned after until it is about to pass (`turnFrom`). The
  limits went to 480 and 720.
  `tests.html` → CAMERA DIRECTOR plans real shots and holds them to a jolt
  limit and to the ball staying in a phone's picture.
- **The close-up at the cup** (`CONFIG.CLOSE_UP`; real courses; the owner: "If
  you are close to the hole should it switch to a bit slowed down? If you sink
  it a TV camera close up. If you miss … see how it bounces around the hole or
  on the flag", then, 2026-12-23: "The close up only needed if you predict a
  close call or hole out"). The path flown ahead at the strike also notes the
  knocks on the cup and the stick (game.js `pathOf`, `touch` and `holed`), and
  `replay.closeCall` reads it: a ball that drops, touches either or passes
  within `MISS_M` is one, from any distance and with any club. A tap-in, a
  ball over the flag and one that ran on `PAST_M` are not. Everything else
  plays exactly as before.
  The view is laid over the director's move, which keeps running underneath
  (render-camera.js `closeUp`): a blend of look, turn, tilt and distance, in
  behind the ball and then beside the cup, on the side the golfer is not. It
  is a cut only from further than `CUT_M`. A first version went straight to
  the seat by the cup, and the ball left the picture for half a second.
  A hand on the camera or the next windup lets go of it, and the next stroke
  never waits for it. The slow motion is the ball's clock only
  (`R.closePace`). Near misses ease down to 32% over 0.18 simulation seconds,
  hold for 0.045 after the last contact or closest pass, then recover in 0.06.
  A black vignette follows the slowdown. Worlds fairways use the same timing
  for misses with their usual view, allowing for the larger ball and cup.
  `MOST_T` caps the wait for a ball dying on the lip.
  At this distance the ball's drawn shade has to know the green has a hole in
  it (render-figure.js `turf`): it folded down into the cup as a black wedge
  and stayed on the grass once the ball was in.
- **The dev camera panel** (js/camtune.js, ☰ → Dev → Camera tuning). Sliders
  over the knobs above, the driver's `DIST`, `LONG_BALL.SEAT`, `BALL` and
  `CUP` (the cup is cut when the next hole loads), and `CONFIG.SPEED_LENS`, written straight into `G3.CONFIG` so the next shot
  shows them; kept per browser in dev mode (`CAM_TUNE_KEY`), with Copy to send
  the values back. Index.html only: nothing else needs it.
  Since v1.420.0 (the owner: "What levers do I have? … A camera studio
  perhaps where I can tweak myself?") it opens with **Real courses**: a
  plain-words note on how the real-course camera works, then its own knobs
  (`real` rows: the planned flight camera's `LONG_CAM.PLAN`, the turn cap,
  the hand-back, the rest seat `REAL_M.SEAT`, and the old spring camera's
  driver/lob pairs). Real rows sit on top of whichever preset is on and are
  kept on their own (`out.real` in the stored camera). **↺ Again** in the
  header strikes the last shot once more from the same spot, with the same
  club, line and weight and the stroke given back (game.js `shotAgain`; the
  round is then a dev round), so a change can be watched on the same shot.
- **The planned flight camera** (real courses with the director off, `LONG_CAM.PLAN`, render.js
  `planCam`; v1.420.0, the owner: "pre calculate the path to better know how
  to move the camera"). At the strike game.js `pathOf` flies the shot to rest
  on a copy of the world, and the camera reads that path: it looks at the
  path smoothed both ways in time (no lag), a little ahead, leaning to the
  landing and tilting TILT of the ball's height; the eye holds WAIT, then
  glides GO of the way down the line on one smooth curve that ends at the
  landing. The live ball is matched to the path by nearest point, not by
  clock, so playback speed and frame rate do not matter. `PLAN.ON` 0 is the
  v1.417.0 spring camera (`flightCam`). v1.422.0 made **Ride the path**
  (`PLAN.MODE` 1, from the owner's sketch) the default: the eye sits on the
  smoothed path `LAG` seconds behind the ball, climbing `RIDE_UP` of its
  height, facing the chord to the look point ahead (so it turns into a bend
  early), with the lens `WIDE`° open early in the flight and `TIGHT`° closed
  at the landing; the glide is `MODE` 0. The smoothing window shrinks evenly
  at the ends of the path (`planMean`), or the eye jumped at the strike. The
  view's turn is capped in speed (`FLY.TURN_MAX`) and in acceleration
  (`FLY.TURN_ACC`, render.js `capTurn`), so turns ease in and out. On Home
  Turf the automatic turn back to the cup also limits how fast the camera
  moves around the ball (`cupTurnRate`). It carries its speed from rollout
  into aim. A full half-turn takes about five seconds at the defaults.
  Drag to take over at any point. Seen from
  straight behind, the tracer is end-on and hard to see; the old camera,
  looking down from above, shows it best. The panel's **Compare** replays the
  last shot once in each of the three flight cameras with its name on screen.
- **The lens, and the presets** (v1.249.0, the owner: "the feeling for the
  camera chase is still strange … is there a weird zoom effect?"). There were
  three, measured on Ashdown Park 1: a drive's speed lens went 52° → 58.5° and
  snapped back to 52° in the third of a second after the riding chase let go;
  the strike's flinch (`R.cam.kick`) lunged the seat at the ball and back on
  every stroke; and under a held chase a seven-iron shrank on the screen from
  16 px to 6 px while the camera stood still, then grew back to 14 as it
  walked up — a zoom out and in made by a fixed lens. The speed lens now goes
  by the riding chase's weight (`render.js → frame`), and three knobs went
  in: `LONG_CAM.PUNCH` (the flinch on a long hole), `LONG_CAM.FOV` (the long
  game's lens) and `LONG_CAM.TRACK`, which zooms a held chase in as the ball
  leaves so it keeps that share of its size (`trackFov`, a TV camera on a
  tripod at 1). The panel's six preset buttons — Now, Steady, Ride along,
  Tripod, Broadcast, Cinematic — are whole sets of the knobs (`PRESETS` in
  camtune.js); each one writes every knob, its own values over the shipped
  ones, so nothing is left over from the last. The shipped values are still
  Now's (Standard, since v1.252.0) until the owner picks one.
- **Chase, and the camera in the menu** (v1.252.0, the owner, sending a
  recording of another golf game: "I really like that camera … the camera
  preset should be in the normal menu as well"). That camera flies behind
  every shot from the strike, trailing under the ball and looking down the
  hole with the ball high in the picture, lets a draw be seen to draw, and
  hands back to the next address soon after the landing. Chase is the riding
  chase set that way, with one new knob, `LONG_CAM.AIM_LOW`: the look sits
  that share of the ball's height under it (render.js `rideChase` → `ch.drop`),
  so the ball rides about a quarter of the way down the screen on a drive
  where the plain riding chase keeps it in the middle. The dev panel gained
  rows for it and the riding chase's `UP`, `RISE`, `DIVE`, `TURN` and `OUT`.
  And the presets are now for everyone: **☰ → Settings & help → Camera** says
  the one on now and a press goes on to the next (each preset's `menu` is its
  short name — "Camera: Broadcast" did not fit on a phone); the choice is kept
  in this browser and put on at every visit.
- **Default keeps the starting view** (v1.413.4). On long holes the camera
  follows a full shot from the distance and pitch you chose at address.
  The eye and aim ride matching damped springs through the strike and
  landing. A ricochet turns the camera at up to 60 degrees per second.
  Default follows putts. Choose **Chase** for the wide pullback or **Classic**
  for the original lens behaviour. A saved preset keeps its name across
  updates. The dev panel exposes `LONG_CAM.STEADY` under Follow distance.
- **Default flies after the ball again** (v1.415.0, render.js `flightCam`,
  `LONG_CAM.FLY`; the owner: "the follow is too strict and we don't have that
  nice lag and smooth acceleration (and zoom out and some fov spline …) a bit
  different on driver vs. lob wedge … the tilt during the flight … slows down
  before impact"). The eye is a mass on a critically damped spring towards a
  seat behind the ball and is told only a share (`FF`) of that seat's speed:
  it starts from rest at the strike (the lag), nearly keeps up mid-flight,
  and is told less again in the last `BRAKE_T` seconds, so it brakes and the
  ball drops in ahead of it. The seat pulls back `PULL`, climbs `UP` over the
  ball (never under it) and holds `DIVE` of the fall, so the view tilts down
  on to the landing; the lens opens `FOV_UP` on the launch and closes `FOV_IN`
  past the base on the descent; the horizon banks up to `ROLL` into a
  curving or off-line ball. Every knob is a [driver, lob] pair read off the
  launch angle, and the pull, climb and lag scale with the address distance
  (real courses sit closer). Measured on Parkland 2: a drive goes 6 → 12
  units back and 50° → 57° then 48.5° at landing; a lob stays 5 → 7 back
  and ends 5.7 over the ball looking down; Sveg 1's drive 2.3 → 4.1 back.
  `G3.render.camLook` reads the live eye, lens, bank and chase for a driver.
- **How camera settings were first saved** (v1.253.0, the owner:
  "make the new chase camera you developed default. But make the camera
  settings sticky per local storage"). `CONFIG.LONG_CAM` is still the old
  camera — now the preset **Classic**, last on the chip — because every
  preset is written as changes to it. camtune.js puts `DEFAULT` on
  at load when this browser has kept nothing. What it keeps
  (`CONFIG.CAM_KEY`) is every knob that differs from CONFIG, whether a
  preset from the chip or the dev panel's sliders, and it is put back for
  everyone, not only in dev mode; Reset goes back to Default and forgets it.
  The two keys before it (the panel's and the chip's) are dropped at load
  rather than read, so a camera tried out before Chase was the default does
  not come back.
- **Chase over the ball** (v1.254.0, the owner: "Don't like that the ball is
  'above' the camera. Rather pull back and be 'above' the ball at all
  times"). Chase sat under the ball looking down the hole; it now rides
  `DIST` 14 back, climbs the whole of the ball's height (`RISE` 1) `UP` 2.5
  over it and holds `DIVE` 0.3 of the fall, looking at the ball (`AIM_LOW`
  0). Measured on Ashdown Park 1, a drive and a 7-iron: the eye is 1.9 to 4
  units over the ball the whole flight, 13.5 to 14 back, and the ball in the
  middle of the picture. The camera is kept as the preset's name while it is
  on one (`CONFIG.CAM_KEY` → `{ preset }`, or `{ knobs }` once the panel has
  made a mix), so a retuned preset reaches the browsers that picked it;
  v1.253.0's key, which kept the old Chase as its knobs, is dropped.
- **Short game next to the hole** (v1.262.0, render.js `watchShort` /
  `isShortLie`, game.js `aimTurnTiming`, the owner: "Camera movement still
  have some work to do next to the hole. It should work different for long
  game and be a bit mor smooth and not hyper focused on the ball being in the
  middle of the Screen the whole time. So if you over shoot the hole on a
  chip in you get a bit nautious"). Under Chase (`RIDE: EVERY`), a 15 m chip
  was still pulling the camera 6 units back on the backswing, flying `DIST`
  14 behind the ball with it welded to screen centre, swooping back in on
  landing, and then whipping 180° in 0.65 s (`7.5 rad/s`, `153 rad/s²`) the
  moment an overshoot stopped past the pin. On a long hole, any shot from
  inside `LONG_CAM.NEAR` (35 m) — and any putt — now skips the windup pull
  and the riding chase: the eye stays planted out to `SHORT_LEASH` (12 u, so
  only a skulled shot glides after it), while the look anchors `SHORT_CUP`
  (0.48) toward the cup with restrained vertical lift on a soft `SHORT_GAZE`
  spring (2.4) and a screen-margin guard, letting the ball arc and roll
  naturally across the frame. Once it stops, the camera holds a brief
  `SHORT_WAIT` (0.25 s) beat and orbits smoothly around the ball in
  cylindrical coordinates over `SHORT_OUT` while `turnToCup` scales a 180°
  overshoot turnaround up to `TURN_MAX` (2.0 s) — cutting overshoot peak
  angular speed from 7.6 to 2.7 rad/s and angular acceleration from 153 to
  19 rad/s² with zero chord-cutting, while drives and iron approaches keep
  Chase unchanged.

### The fourth camera, which is not a seat

A hole is a shape before it is a shot, and the one moment a player can be shown
that shape is before they have played the first one. So a new hole opens over
the green, sweeps back down the course, and arrives at the seat the game was
going to put the camera in anyway.

**Backwards, and deliberately.** A broadcast flyover runs tee to green because
it can cut away at the end. This one cannot cut anywhere — its last frame is
the first frame of the game — so it runs green to tee, and the arrival *is* the
hand-off. `flyover.js` is handed the seat `render.js` has just worked out
(`seatFor`, which is the body `updateCamera` used to be, split out precisely so
there is one copy of that arithmetic rather than two), and the last key of the
path is that seat, to the last decimal. The global ease has taken the speed to
nothing by the time it lands, so there is nothing left for the game's own camera
to absorb: it simply carries on.

The same fact is what makes it interruptible. The sweep writes `R.smooth`
directly rather than easing towards it, so cutting it short is a deletion —
`R.fly = null` — and the next frame eases from wherever the camera had got to
back to the seat, on the same lerp every other frame uses. There is no hand-off
code for the skip, because there is nothing for it to do. Anything at all cuts
it: the listeners are on the window in the capture phase, so a press on a chip,
a key, a scroll or a finger on the course all end it before they do their own
job. An intro you have to sit through is a loading screen.

**An orbit, and the end of it is a wipe, not a flight** (v1.188.0; the owner:
"a sweeping grandiose overview of the map and not motion sickness", after an
iris and a glide to a stop that read as "stopping weirdly"). Off a world's line
the sweep is one slow, high orbit round the middle of the hole
(`flyover.js → orbit`): from beyond the green, looking back at the cup, round
the side the course is on to high behind the tee, looking at the middle all the
way, so the picture only turns as fast as the camera goes round — under 50°/s,
held by `tests.html`. It is cut where the orbit ends, and the cut is a film wipe: render.js holds that frame for game.js to take a picture of
(`snapWanted` → `takeSnap`), and from the next frame the camera pushes in on to
the seat from a little back and up while the picture of the outgoing shot is
carried off the way it was moving, growing, ahead of a slanted brass edge
crossing the screen (`FLY.WIPE`, game.js → `syncWipe`). A world's line is cut on
its last key and wiped the same way; a skip wipes quicker (`WIPE.QUICK`); and the
swing lane stays away until the wipe is over (`body.wipe-up`).

When the cut comes (v1.193.0; the owner: "the effect is cool, but it starts too
early … not smooth and deliberate"). Everything up to the last key a player sees
(`keys.hold`) gets `SWEEP_SHARE` of the run's eased clock (`flyover.js → held`),
so the cut lands about four fifths of the way through, with the camera settling
at under half its top speed — not stopped, not at full tilt. That key's tangent
looks back only, so the curve arrives along the sweep instead of bending off
towards the seat. On a world's line the cut used to fire when the look first
turned faster than 30°/s — at about 65% of the run, at full speed, as the pass
over the ball began to spin the view; the approach and the seat after the line
are wiped now, never flown.

**Four keys, and each is there for a different reason.** Beyond the cup looking
back at it; the top of the arc over the middle of the hole, looking down the
ground the ball has to cross; coming down, still travelling, looking at the tee;
and the seat. The middle two are bowed off the tee-to-cup line, towards
whichever side the course's own bounds are on, because a dolly straight down the
axis of a hole shows you its length and nothing else — a hole is wide as well as
long. The curve through them is Catmull-Rom written out as Hermite, because the
keys are spaced by chord length rather than evenly and the uniform form kinks at
every beat when they are not. How long the whole thing runs is off the hole
rather than flat: a nine-metre putting lane does not need the run Ashdown's
opening drive earns.

**And it clears the ground.** A curve drawn between four points knows nothing
about the hill between two of them, and a camera through a hillside is the one
failure of the whole idea a player cannot un-see. So the path is walked, and
wherever it is nearer the ground than `CLEAR` the two keys it sits between are
raised — weighted by how near each one is, which keeps the lift local instead of
tipping the whole sweep up — and that repeats until a pass changes nothing,
because a lift can expose a second dip further along. The requirement fades over
the last of the run: the arrival is a camera standing on the course, and it is
the one point in the path that may not move. All of it is pure arithmetic over
`physics.surfaceTop`, which is why [the logic suite](#tests) can assert that
every one of the sixty holes is flown *over* rather than through.

**A gravity hole is walked round where it is drawn** (the owner, 2026-12-25, of
Upside Down: "the flyover path for this map is a bit off"). Its physics is a
flat net and its picture is folded ([Gravity tiles](#gravity-tiles)), and both
the orbit and the start screen's camera went round the *net*, twice the room's
length and centred behind it, and were then bent through the fold as the seat
is. `flyover.js → room` is handed the fold and works out a walk of up to 100°
round the drawn room, ending behind the tee: at each step as near as holds all
of it in this screen's shape, and on the side and at the heights that see the
most of the pin and the ball, so under a ceiling it goes low. The flyover takes
it once; the start screen goes to and fro along it (`foldRoom`,
render-camera.js), with the room held a little high over the title. While
either runs the camera is not folded (`onDrawn`). Numbers in `FLY.ROOM`.

**A real course is filmed instead** (the owner, 2026-12-23: "the flyover for
real courses could also be better"). There the orbit was a map: thirty units up,
half the property in the picture, and no telling which fairway was yours. A real
hole is now flown the way a club films it with a drone (`flyover.js → film`,
numbers in `FLY.FILM`): from low behind the tee, along the line of play, round
the bend where the hole has an `aim`, and down to the flag, coming a little way
round the green as it slows. It runs forwards, because the wipe is a cut that
takes it back to the tee. 6 to 10 seconds by the hole's length, a little more round a sharp bend. The path is a
pose every tenth of a second, so it reads the ground, trees, houses and power
lines it really passes. Heights are widened before they are averaged, so
the smoothing can never dip under a treetop. `tests.html` flies every real hole
for that, and for a picture that never turns faster than 35°/s.

Its shadows (`render.js → followSun`): the sun's map lies a fixed way ahead of
the camera while it films, `FILM.SPAN` either side (`filmSun`), and is moved
in one go at both ends. It used to go with the spot looked at, and to glide from
the green back to the tee while the wipe was already showing the tee.

**The flyover holds its detail** (the owner, 2026-12-24: "lod is still
visible for the fly over sequence. You should accept lower fps for flyover
compared to real game"). In play the camera walks, and things that swap by
distance swap unseen. The flyover covers the hole in seconds, and what showed
was the forest floor and the ground round the trees being laid cell by cell in
front of it, then bushes and far trees. So `lodProfile` has a `film` flag, on
until the cut, on every graphics setting but Low. While it is on, the floor,
roots, boulders, bushes and trees each reach further (`FILM` in
`render-forest.js` and `render-roots.js`), none is let go of, and what the first
picture needs is laid before it sets off (`layAhead`, at most 260 ms, behind the
fade). The normal reach is back at the cut, all at once, so the wipe already
uncovers the tee as it is played. Auto never judges the frame rate while it
runs. To measure it, render one pose with the scene as it was then and as it is
0.6 s later: on Sveg 3 the pixels that differ at the start went from 7.4% to
0.13%, and what is left is leaves and insects.

**On the tour it is slower, wider, and the world's own line.** A tour hole
is there to show its world off (the owner, v1.170.0: "showcase the cool
portal maps"), so its sweep takes `FLY.TOUR` laid over `FLY` — longer, higher,
further past the cup and further off the line (`flyover.js → knobs`). And
when the live world is up it flies the line Portals itself flies its camera
along (`vendor/portals → makePath`), which its makers keep clear of the
world's things and which the hole is laid out on — the seat on the tee
stands on it, and the hole runs the way it runs (`backdrop.mjs → fitAt`).
`backdrop.line` hands it over in golf units, through the inverse of the
anchor the world camera is carried out by; `flyover.js → worldLine` starts
`LINE_PAST` units down it beyond the cup, flies back along it a key every
`KEY_STEP` units looking at the ball, and leaves it part way down the hole
for the ordinary approach and seat. It used to look the way it went and swing
on to the ball near the end, and a line that bent near the hole turned the
picture a hundred and twenty degrees one way and back the other just as it
arrived (v1.183.2); held on the ball, the world goes past behind the hole. A line that does not pass near both the
cup and the tee (`LINE_NEAR`) is not that hole's line — a world whose hole
was placed by hand need not have one — and the tour sweep is flown instead.
While it is on the line the world is drawn with no near cut (`stepPlace`'s
`clear`, which otherwise drops everything nearer than half way to the ball),
coming back over the landing: cut there, the near half of the world the sweep
exists to show would be missing.

While it runs, everything that is an answer to a question about the shot steps
aside — the meter, the dial, the club chip, the bag in the corner, the aiming
cone, the overview's markers — because during the intro there is no shot yet.
What is left is the course, the hole card in the top left — the caption this
picture is for, on a screen with room for a caption beside the picture rather
than across it, which is why a phone does not get one — and one line saying how
to leave. It also borrows the
overview's `R.lift` in proportion to how far off the ground it is, so a sweep
over a misty hole is not a grey rectangle, and eases back down through it on the
way in rather than popping at the end.

**The one cut it has is covered.** The frame before a sweep is the tee and the
first frame of it is thirty units over the green; nothing else in the game moves
the camera that far in one frame, and a jump that size reads as a dropped frame
rather than as an edit. So `.fly-fade` is painted over the stage at full
strength the instant the sweep starts and fades off over half a second, and the
cut happens behind it. Only ever at the start: the end of a sweep is not a cut,
because the path lands on the seat the game was going to use anyway.

**And it moves less per frame than it used to.** What reads as "jumpy" on a
phone is angular speed against frame rate, not the shape of the path — which
was already a spline. Three things were changed for it, and none of them is the
curve: the run is about half a second longer, the camera stands a third further
back and opens further beyond the cup, and the global ease is smootherstep
rather than smoothstep. That last one costs two multiplies and buys the second
derivative — smoothstep leaves the camera still *accelerating* at both ends, so
the sweep starts with a shove and lands with a lurch, and on a phone drawing
thirty frames a second those two moments are the whole impression of it. The
suite's "does not kink at a key" assertion is what says the faster middle that
buys is still inside what a sweep may do.

It is on unless the machine has asked for less motion, off if the player has
said so on the 🎬 chip, and `?fly=0` or `?fly=1` overrides both for the session
— which is what keeps a screenshot of a hole reproducible. Restarting a hole
does not replay it; you have already had the look.

### What a frame does not do

The most expensive thing in a frame is not the picture, it is the **shot
preview**: a run of the simulation, up to a second, at a hundred and twenty
steps a second (three runs, until the plane became a cone). On Through the Wall with a putter in hand that is about six
milliseconds of a desktop's frame and rather more than a whole frame of a
phone's — and it was being paid on every frame the player spent looking at a
shot they had not touched.

So it is computed when the shot changes and not otherwise. What the path
depends on is small and knowable: where the ball is, where it is aimed, how
hard, at what loft, and — only on a hole with a gate or a blade on it — the
clock, because those keep moving while you stand still.

Sixteen of the sixty holes have anything moving, and all of them are
Windmill Works. On the other thirty-six that is a run of the simulation per
*aim* rather than one per frame — measured at 3 in 120 frames against 360 — so
seven of the ten courses now pay nothing at all to stand and look. On Windmill Works
the clock is compared at 24Hz instead of at the frame rate. The gate itself
still slides every frame, placed by `syncMovers` from the solver's own clock;
what refreshes at 24Hz is the translucent band of the prediction, which is the
one thing on screen already allowed to snap, since a hair's difference in
timing is what turns "through the gap" into "off the gate".

Almost nothing has to be invalidated by hand, which is the part that makes it
safe. The geometry the preview writes into is persistent, so a frame that skips
the work leaves the last answer on screen — and the last answer is still the
right one, because the inputs it was computed from are exactly what is being
compared against. The one deliberate invalidation is a new hole, where the
world the numbers described has been replaced underneath them.

Three smaller things in the same spirit. The camera lerp, the ball's spin axis
and the wind are **scratch objects** rather than fresh ones each frame. The two
readouts refreshed on the frame rather than on the shot — the distance to the
cup and the wind speed — **compare before they write**, because writing the
string that is already there is a layout the browser did not need to do. And
the bag, which is a still object once it is shut, **stops easing** until one of
the four things that can move it says otherwise.

### Fewer draws, and each device its own limits

About four fifths of a frame's JavaScript is three.js setting up one draw
after another, so on every device the **number of draws** is what the CPU pays
for. `tools/perf-budget.mjs` counts them per device and hole. These cuts took
17 to 45% off the six holes it measured then, with the same picture:

- **A still club is one draw** (`bag.js → fuseBag`, `fuseHeld`). The shut
  bag's clubs and the club at the ball are copied into one mesh, with colour
  and finish per vertex. The parts come back the moment anything on the bag
  moves. They are hidden with `layers.mask = 0`, never `visible`. Whatever
  walks the bag to measure it must skip `club-fused`: a box round every club
  takes the drags beside the bag (`onShutBag`).
- **Props that never move** are merged in cells on the estates
  (`render.js → mergeDecor`), the stakes are one instanced mesh, the birds
  three (`life.js`), and bare ground shares one material per hole.
- **Crowns are batched on made-up long holes** as on the real ones
  (`crownsTogether`), swaying in the shader.
- **Water that lies wholly under the ground is not drawn** (`render.js →
  addWater`). River tiles under their own bank were each a box of six draws
  that nobody could see: 62 on Landeryd 5. Pond beds are one draw a hole, and
  cells of props under 300 triangles go in one together (`life.js → addTo`).
- **Crowns of every colour are one mesh a stretch of wood** (`render.js →
  standAll`, `DW.crownMat`): the leaf colour is in the vertices, where the
  material's would have multiplied them. The rough's ground is batched in
  cells of 48. Its grass stays at 32: at 48 the near blades reached further,
  a tenth more triangles on Åda and Mariestad.
- **Turf far off is one mesh a block** (`render.js → farBlocks`,
  `stepFarTurf`). Past the solid mat a cell draws only its top layer, so on
  the estates those are copied into 96-unit blocks, made the first time a
  block is far enough away, one an update. A block and its cells are never
  both drawn: `userData.far` marks a cell its block stands in for, and
  `updateLOD` leaves its `layers.mask` alone. The blocks belong to the lawn,
  which outlives the hole, so they must not depend on the hole played.
- **Trees and bushes cast from models of their own** (`render-trees.js →
  castOnly`, `castBushes`, `castTrees`). On long holes the drawn ones cast
  nothing. A shadow-only mesh holds a light copy of each one standing in the
  sun's box (`render.js → castInstanced`), so nothing out of sight is drawn
  in the picture for the sake of its shade. An oak or a spruce casts from the
  near model with what its outline can spare left out (`castCrown`). **Never from the far model**:
  the oak's is a ball, which put its own stem in the shade, and the spruce's
  has gaps that let the sun through. Compare pictures of the tees on Båstad 7
  (oaks) and Åda 7 (spruces) after any change here.
- **The pieces of a rigid thing are one draw a material** (`render.js →
  DW.fuse`): a loop's ties and struts, a turntable's marks, a raft's float,
  Curio Hall's rooms, the gravity bands, a cloud, the arcade's towers, a clock's
  face. Build it piece by piece in a group
  of its own and fuse the group last; the group can still move. Nothing may
  keep hold of a piece to move or hide it later. **Things that move one by one
  but look alike** are an instanced mesh: a belt's marks (`placeBelt`), the
  falling motes of a gravity field (`stepField`).
- **Phones and tablets rest at 60** (`game.js → resting`). A 90 or 120 Hz
  screen gets every frame while a finger is down, a ball moves or the camera
  flies, and 60 a second while the player stands and looks. The cap in
  Settings comes first.
- **Auto has pixels to give up on a computer** (`config.js → desk`). A
  monitor at 100% scaling drew the same pixels on every rung, so a slow PC
  stepped down, gained nothing and went back up. A drop now goes on to the first
  rung that draws fewer pixels (`render.js → dropTo`).

### Nothing compiles mid-hole, and what stands still is drawn together (v1.176.0)

Measured on a phone-speed CPU (four times throttled), the first frame now
comes about 40% sooner and a live world shows about 3 s sooner. During a
hole, the stalls of most of a second are gone. They came from shaders
compiling on the frame something happened. Five changes:

- **The light count never changes.** A lit material's program is compiled
  for a number of lights. The bag's lamps were inside its rigs, so hiding
  the bag (flyover, victory lap, dive, replay) took them out of the scene.
  The picker's two passes each counted only their own layer's lights. Each
  of those compiled the whole course again. Now the lamps ride beside the
  rigs and go dark instead of leaving (`bag.js → lightRig`). Every light is
  on both layers, and a pass dims the other side's lights to nothing
  (`render.js → passLights`). **Don't add a light that comes and goes.**
  Turn it to zero instead.
- **A hole is compiled as it is built** (`render.js → warmPrograms`), behind
  the loading screen or the wipe. Its programs are kept between holes
  (`keepPrograms`), so the next hole reuses them. The clubs at the ball are
  modelled when the hole loads (`bag.addressWarm`), not on the first swing.
- **Fewer draw calls.** Still rails, trunks and rocks become one mesh per
  material (`stand`/`standAll`). A box pad is drawn as a cap and its sides,
  two calls instead of six (`capAndSides`). The sun's shadow map is redrawn
  every other frame while nothing in play moves (`shadowRests`). It is drawn
  every frame while a ball rolls and on holes with moving walls. On the
  Marble Run this took calls from 387 to 229 a frame.
- **Shadows do not change in the middle of a shot** (the owner, on an iPad:
  "the shadows keep popping back and forth when the camera follows the ball").
  On the estates the shadow map follows the ball by whole texels along the
  light's own axes, with faded edges (`render.js → followSun`). It used to jump
  22 units at a time. It leads the ball towards the cup, never the way the
  camera looks, so aiming does not slide the shade about (v1.472.3 did), and
  it reaches back along a low sun for the trees behind the tee (`lights`,
  `SUN_TALL`). A golfer is about eight texels tall in it and thinner than the
  bias, so golfer and ball have a shade of their own
  (`render-figure.js`): the golfer drawn alone from the sun into 256 texels and
  laid on the turf, the ball a disc. It replaces the golfer's draw in the big
  map, so a frame costs what it did. The bag has none: it hangs in front of the
  camera, and its shade would slide over the ground with every turn. Whatever is
  in the big map's box casts, however far it is from the camera or out of its
  sight (`updateInstCull`, `updateCullChunks`). Pines and birches cast from one light model of their own
  (`render-trees.js → castOnly`), so neither distance, the overview nor Auto's
  rung takes a tree's shade away. That halved the shadow pass on Sveg 1, from
  about 550,000 triangles to 300,000. **Don't let a rung change what casts or
  the map's size mid-hole.** Those wait for the next hole.
- **A near shade starts at the foot of what casts it** (the owner: "why does the
  ball cast a weird shadow?", "the trees got no shadow on sveg?"). Under a low
  sun every height is six times as long on the ground. So the golfer's and
  ball's shade is laid on the turf as drawn (`render-figure.js → turf`), which
  lies up to 0.05 over the ground the ball rolls on, never on the ground itself.
  And a pine's stem is one texel of the big map, which showed as nothing: near
  stems and bushes each lay a soft strip from the foot (`footMesh`), built a
  cell at a time and faded out by 46 units. Trees are planted up to half a unit
  deep, so a strip takes its height from the lawn and not from the tree, and it
  lies on the tips of the grass: from a tee, along the ground, blades hide what
  is under them. In a wood's shade nothing casts, so feet and trunks keep a
  short soft shade there (`close`). An evening sun over a real course stands
  about twenty degrees up (`weather.js → REAL_LOOK`): at eight, the wood behind
  a tee shaded all of it and the evening read as overcast (the owner, Mariestad 1).
  The flagstick and its cloth are drawn from the sun like the golfer (`stepPin`,
  the owner: "The flag has no shadow?"), within 48 units of the camera.
  The half-inch pole is thinner than a texel of that map, so it is drawn thicker
  for the map only; without that its shade came and went with where it stood.
  A flag lifted for a putt keeps its shade, moved out from the cup by the lift.
  The ball's has no edge at all, and a round dark right under it that stays in
  the shade (`uTouch`; the owner: "a bit more fuzzy, like the SSAO stuff").
  The patches are pulled towards the eye by many ball radii to clear the
  grass, so the depth test let the shade of the ground *behind* the ball cross
  the ball's middle (the owner, 2026-12-25). `clearOfBall` leaves out what the
  ball hides.
- **The ball lies on the turf as drawn, in the rough too** (the owner,
  2026-12-25: "why is the ball half way plugged in the ground?"). The lowest
  layer of rough is a closed floor (`REAL_FLOOR`) over half a ball's radius up,
  on a mesh whose cells cut across hollows: on Landeryd 1 and 4 the mesh stood
  up to 1.4 radii over the physics ground. `render.js → turfLift` reads that
  layer's own triangles under the ball. The roll track (groundfx.js) lies there
  as well, with the blades over it, and no longer across their tips.
- **Stones are worn round, not faceted** (the owner, of the plants and rocks
  by the trees: "They are ugly", and pictures of Mariestad's pond). Every
  stone in `scenery.js` (pond banks, boulders, drystone walls) is one of six
  shapes from `stoneShape`, with cheeks planed off, its own normals and a dark
  foot, under one granite texture. The underside is left out, which pays for
  the finer shape near play. `S.boulders` lays a
  list of them for the forest floor.
  On a real course they are weathered in the shader (`weather`, 2026-12-30):
  granite laid on from three sides, since the mesh's own uv looks straight down
  and ran in streaks on every steep face, then relief, lichen, cracks and moss.
  A drystone wall's core is its own mesh (`piled`), broken into stones with dark
  joints; before, it was smooth slabs between the round stones.
  Keep it quiet: in the first version (v1.632.1) the granite's specks were as
  big as eggs beside the ball and the joints were black lines, the same fault
  the owner named above. Judge a stone from half a unit off, not from the tee.
  The rocks *in play* there (Tyresö's knolls, `erratics`) are the same granite, one
  mesh a hole (`S.outcrops`, `real`), since v1.636.0.
- **A low broadleaf on a real course is a shrub** (`addTree` → `shrub`, `SHRUB_H`):
  what the scan found under 1.25 units is `bushShape`, about as wide as it is high.
  Drawn as a tree, only its height shrank and a bush of 2 m had a crown 6 m wide,
  flat as ivy. The ball meets what it always did (`physics.foliage`). Judge leaves at
  a phone's own pixels (a tile of 2400), not in a small tile: they turn to foil there.
- **Bare rock in the ground is painted, not modelled** (`scenery.rock`, seven
  clubs). Its material mark (64) goes on *wider* than its colour, with `grow`, as
  the paths' does. Laid with a plain `fill`, the mark blended with the turf's at
  the edge, passed through the value that means gravel, and drew a sandy rim
  round every outcrop: the rock looked like a grey puddle. The stone is the
  "Bare rock" block of `PATH_GLSL`.
- **Seed heads in the rough** (`render-rough.js`) need stems thick enough to
  survive the smaller mip levels, or only the pale heads are left, afloat.
  Since v1.559.0 the rocks in play on the made-up long holes (`crag`) are these
  too, one mesh a hole (`S.outcrops`), in the theme's own rock colour. They were
  three faceted lumps each. Same number of draws, no more triangles.
  On the made-up long holes every stone is **hewn rock** (`cragify`,
  render-bushes.js): broad planes in one calm colour, worn at their edges, laid
  on in the shader. The first version was the crags' own picture in strong light
  and dark, and the owner called it "a bit uncanny valley": what works on a
  mountain is a photograph wrapped round a lump beside the ball.
  Hakone's cones are `crag: 'fluted'` (strataOn, render-grass.js): tall ribs with
  moss where a face leans back, and broken blocks on an upright cliff, where ribs
  hung like a curtain. The canyon's level beds were bricks round a cone.
  The canyon's own beds (`crag: true`) are uneven, dip a little and die out along
  the face, since even ledges made Redstone 2's arch a brick one. The woods past
  the stakes go blue before pale and never all the way on a clear day
  (`DW.farAir`, render-trees.js); in full fog they were grey cut-outs.
  The hewn stone is on the rocks in play, the
  shore stones, the creek's stones, the cairns, the rocks past the stakes and
  the field walls (life.js, `wall`, whose stones are a batch of their own, with
  their normals eased so they are not folded paper). Real courses keep theirs.
- **The rough runs out onto the land** (v1.619.0). Where it ends past the
  stakes on a course with a real horizon, the blades get lower over the last
  `THIN_OUT` (render-grass.js) and the ground past them starts in the rough's own
  colour (`R.roughTone`), with the turf's blades on it, and turns into the
  land's over `STRIP_FADE` (render-horizon.js). At full height it was a lip a
  hand high over bare dark ground. The coarse map's water only colours the
  property's last few metres, or a dry field has a pond in it (Sveg 1).
- **The open rough is lumpy** (v1.622.0; the owner pointed at the grass of the
  Ocarina of Time remake). `render-rough.js`: tussocks, seed heads, yarrow and
  buttercups as crossed cards, in drifts (two noises) on a real course's rough,
  out to 22 units, with **Trees & grass** on Detailed. They sway with `DW.GUST`,
  lean out of `DW.WAKE`, and none stands over the ball or on the eye's line to it.
  A look only. Learned: the lawn's shells hide the lowest 4 hundredths of a unit
  of anything standing in it; tufts narrower than their spacing are dots on a
  carpet, so they are wide and thick enough to run together; one size an even
  way apart, they were fans stuck in a lawn, so each drift has a heart, thick and
  tall, with low ones round it (`heart`); `P.waterAt` answers
  for a lake's whole box, so ask for the height as well; and the fairway sheet's B
  is above zero in long grass and fields too, which have plants of their own.
- **A pine wood has a floor** (the owner, with six photos of Sveg: between the
  trees "it appears to be 'well kept grass'"). `render-forest.js`, a look only.
  `gridOf` works out one grid from the scanned trees: forest where they stand
  close, short of everything mown, paved, wet or built, and what grows there
  (berry shrub, heather, lichen, else needles; straw along the edge). The turf
  shader paints that grid all the way out, a carpet mesh rises off it round
  the camera and sprigs stand in it nearer still, each with its own reach by
  quality tier. `COURSES` says who has one and its look: `heath` (Sveg,
  Loftahammar) has heather and lichen, `wood` (Umeå, Åda, Mariestad, Tyresö,
  Vidbynäs) moss, and leaf litter with fern where broadleaves stand. A course
  of mostly broadleaf keeps its turf, and so does a grove under `GROVE`.
  It lies on the ground (since v1.619.0): it used to lie on the tips of the
  rough, 23 cm up, and hovered at its edge while the golfer stood in it to the
  ankles (the owner on Sveg 3: "it floats above the real ground"). So the
  grass's own layers sink under it (`FOREST_SINK` in shaders.js), and whatever
  is laid on the grass asks `DW.turfUp` how high that is.
  The lawn's half-unit cells cut straight across the bottom of a ditch, up to
  20 cm over the true ground, so in a hollow the floor lies on that chord too
  (Loftahammar 4 had a slab of lawn through it). Its first metre is the rough's
  green (`uRim`): pale straw to the very edge lay on the grass in chips.
  Its edge bends (the owner on Loftahammar 3: "Don't like the jagged edge"):
  a club's wood is baked in 7 m cells and the mower's cut is narrower than a
  step of the grid, so either one read point by point is a staircase. The wood
  is read between its cells (`DW.soften`), the cut as a mean over each point's
  ground, and the mask spread over two steps before anything draws it.
  The carpet is drawn before the grass and hides it, which about pays for it:
  within 5% of the triangles without it, either way. What cost most was the
  boulders: one mesh of a whole course's was 15% of the frame, so they go by
  the `BLOCK`, coarse past the nearest. Each cell now keeps one triangulation
  at every distance. `carpetTriangles` adds detail where the half-unit grid
  cuts across a swell or the edge of the wood. Neighbours share their rim so
  no crack shows the ground through the floor. It sinks and parts round the ball (`uClear`), and
  along the eye's line to it (`turfSight`, the grass's own), or the near rim of
  the clearing hides the ball: look for the ball itself in every picture.
  The clearing is a few balls wide and frays by the leaf; ten balls wide it was
  a bare disc (the owner: "What is this weird ring?"). `MeshLambertMaterial`
  gets no `cameraPosition` from three: measure from the view matrix instead.
  A leaf is 2 cm: the berry sheet is 1024 points over 2.3 m, shoot by shoot.
  At 6 cm (9 on the sprigs) it was confetti with leaves as large as the ball.
  No grass blades are laid in the wood, or a tuft of lawn shows at the ball.
  Judge a lie from the player's seat, `turntable.html?views=tee&ball=x,z`,
  which grows the blades round that ball first; `eye=` has none and the rough
  looks smeared there.
- **A near tree has a foot** (the owner, with two photos: "can we also improve
  the base of the trees a bit, but of course with some kind of LOD setting").
  Real courses only, `render-roots.js`. A trunk was a plain column set in the
  lawn. Now it flares into six roots in furrowed bark; a broadleaf and a birch
  stand in bare soil with chips, twigs and nettles, a pine on an island of
  straw and needles. All of it is off one 1024 sheet painted at boot. The
  foot reads the stem's middle and width off the tree's own model (`stemOf`),
  so a change to a trunk needs none here. The patch keeps off greens, sand,
  water and roads by shrinking, and leaves the grass round the ball and the
  golfer's shoes, which would be buried in it. **Level of detail** is `LOD` at
  the top of the file, by `lodProfile`'s tier: foot 22 / 15 / 9 units, ground
  42 / 30 / 18, no twigs or leaves on the lowest. It fades in the shader before
  a cell is left out. Cells are built nearest first in slices of 2.5 ms a
  frame; whole ones took over 50 ms in Sveg's pine wood. It lays no shade: that
  is render-figure.js's. Cost, on against off: 12 more draw calls and 4.5% more
  triangles in Sveg 4's wood on High, at most 7 and 1.7% on Landeryd 5 (High)
  and Tyresö 2 (Low); no difference in frame time that software GL can show.
- **No ground under a solid lawn** (the owner: "some shimmer bugs on overview,
  and running choppy on iPad again"). Past `solidFrom` the top layer of grass
  covers every pixel, so only the ground that grows nothing (water beds, cuts)
  is drawn there: `render.js → bareFirst` sorts it to the front of the index and
  `updateLOD` sets the draw range. On Landeryd 5 that took 17% of the triangles
  off the main view from the fairway and 31% off the map. It also ended the
  pale flakes on the map: the grass stands .008 to .04 over the ground, less than
  the depth buffer tells apart from up there. Where the map is zoomed in and the
  tips are not solid yet, the whole stack is drawn and the ground is pushed back
  (`polygonOffset`). Do not push it back where only the bare part is drawn:
  the river bed then sinks under the sheet below it and goes dark in patches.
- **Far grass is one coarse sheet in large pieces** (`render-grass.js →
  farCells`). Past `FAR_LAWN` the top layer is drawn from a second index in the
  same buffer, where every flat square of up to 8 by 8 cells is one, and squares
  of different size share their rim points so nothing gapes. Only the fifth
  layer used to come in 32 unit pieces, though a low rung draws the second or
  third all the way out, so Potato made more draw calls than Extreme; now every
  layer but the roots does. At Potato, main view: Åda 18 605 → 484 calls and
  1,326k → 1,145k triangles, Landeryd Classic 1 734 → 560 and 1,299k → 1,225k,
  the map on Landeryd 5 682 → 583 and 1,259k → 1,064k. Not measured on an iPad.
  About 290k of Landeryd's 785k rough triangles are out of reach of this, most
  likely the pads' stitched edges. A third, simpler model for trees past 125
  units was reckoned at 4% on Åda 18 and left out.
- **Nearest first** (`render.js → DRAW_LATE`, the owner: "performance on iPad
  needs to be better"). Solid things are drawn near to far: trees and golfer,
  the grass from its tips down, the ground, then the sky. It used to be close
  to the reverse, and each layer was worked out in full under the next. The
  same picture on software GL at iPad shape takes 27% less time on Sveg 1, 32%
  on Tyresö 2 and 22% on Parkland 2. A big solid piece of ground belongs at
  `DRAW_LATE.ground`. A solid material that writes no depth must not be drawn
  before the sky: the sky would cover it.
- **Grass that is a solid mat is one layer** (`render-trees.js → solidFrom`).
  Past the distance where the shader closes the blades up (`TURF_LOD`) the top
  layer hides the rest, so only it is drawn: some 70 fewer draw calls.
- **The multisampled samples are let go of** once averaged (`postfx.js →
  drop`). On a tablet that is memory traffic saved, and it does not show on
  software GL, so it is **not measured**.
- **Auto counts pixels on a touch screen** (`CONFIG.QUALITY_AUTO → mp`). The
  pixel ratio was capped at 2 with phones in mind. On an iPad that is 3.9 to
  5.7 million pixels against a phone's 1.7 at most. Phones draw as before.
  It also steps down below 53 fps there, not 44.
- **The driver head** was 38,000 triangles, as many as the rest of the bag.
  It also stood in the corner, at the ball and in the shadow map. Now those
  use a sweep a seventh as fine, and the fine one is swapped in only while
  the picker is open (`fineShells`). Its artwork is painted once and shared
  (`drvArtOnce`). `drvRadius` finds its entry by halving the list, not by
  walking it, which was 1.1 s of a 2 s desktop boot.
- **Live worlds load on demand.** In `index.html`, `G3.loadBackdrop()` inserts
  the `#world-scripts` template once. The demo and direct world links start
  the download early. Ordinary course links skip it until a live hole
  (`render.js → setPlace`) or an idle demo (`game.js → warmTour`) needs it.
  The import map precedes the loader. `ui-tests.html` checks the template's
  `modulepreload` links against the actual imports of `backdrop.mjs`.
- **Antialiasing.** On WebGL2 the postprocessing chain already draws the
  course into a multisampled buffer, so the canvas skips antialiasing.

`shader-tests.html` now runs on WebGL2, as phones do; it used to claim the
canvas for WebGL1 first. It also loads the bag. Its section "Nothing is
compiled while a hole is played" holds all of the above to numbers.

## Tests

Open `tests.html`. Over 2,460 assertions covering the surfaces, the collision
geometry, the cup, the integrator, the bag, the ground that does something, the
walls you go through, all ninety holes of course data, the scorecard and the
intro flyover's path.

The one worth knowing about is the **bot** (`js/bot.js`, and the game plays it
too — see [autoplay](#the-caddie-autoplay)): a greedy player fans
out candidate shots on every hole, keeps the one that finishes nearest the cup,
and plays all ninety. If a hole is sealed off, unreachable, or has a cup buried where
nothing can settle, the bot never holes out and the suite goes red. It is
deterministic, so a failure is reproducible rather than "sometimes red", it
plays out of the same clubs the player gets, its candidates include a wait
before striking (the timing holes are only solvable with one, and a bot that
always fires at `t=0` would report a false failure), and a chosen shot has to
actually go somewhere — without that rule the greedy
player parks in a corner where every legal shot looks worse than standing still
and plays the same nothing until it runs out of strokes.

Two sections are written the other way round from the rest: the one covering
[Adventure golf](#adventure-golf) and the one covering
[walls you go through](#walls-you-go-through-and-bats-that-stop). Ice,
travelators, launch pads, pipes, backspin, apertures, flippers and gravity are
a handful of lines each, and a change that quietly stops a belt pushing is a
change nothing else in the suite would notice — the courses built on them would
go on passing the bot, because a dead belt is simply a plank, an aperture with
its opening sealed is a wall, a flipper that does not swing is a blade at a
funny angle, and a gravity multiplier nobody reads is 1.

So every assertion in both is written to fail if the mechanic is *removed*
rather than merely to pass while it is present, usually by comparing two shots
where the pair is the assertion. Breaking the belt, the launch pad, the pipe,
the backspin, the belt's rest rule, ice's friction, ice's grip, the flipper's
swing, the aperture's sill or the per-hole gravity each fails a different named
assertion; if you change either section, re-run the exercise.

The [flyover](#the-fourth-camera-which-is-not-a-seat) is in here for the same
reason the physics is: it is pure, so a camera path — normally the one thing you
can only check by looking at it — is four points, a curve through them and a rule
about the ground, and all three can be asserted. Not whether it looks nice;
nothing here can answer that, and the screenshot pass in `CLAUDE.md` is where
that lives. What is asserted is the three things that would ruin it silently: it
arrives on the seat to the last decimal, it never kinks, and it is never inside
a hillside — that last one over all sixty holes, sampled finer than the pass
that built the path samples, so it is checking the curve rather than agreeing
with the loop. Those are mutation-checked too: uniform tangents, a missing lift
pass, an arrival a hair short of the seat, a bow to the wrong side and a missing
ease each fail a different named assertion.

Then it plays some of them again **out of half a bag.** A hole flagged
`needsLoft` exists to be flown, and a hole like that which turns out to have a
quiet route along the floor has lost its point — usually because a rail moved or
a step got shorter, and always without anyone noticing. So the same bot replays
those eight holes with only the clubs that keep the ball down, and has to *fail*
on every one. It is a stronger statement than "the wedge works here": it is
"nothing else does". Holes without the flag are free to have a flat answer, and
several deliberately do — The Backboard's bank
and Two Roads' low road are the whole point of those holes, and The Gorge will
let you lay up and blast it for the price of a stroke.

Being pure logic, `tests.html` needs no WebGL, no canvas and no AudioContext. It
loads `config.js`, `physics.js`, `courses.js`, `scoring.js`, `bot.js` and `lab.js` and
nothing else
— the weather, the renderer and the post chain are all absent from it, which is
the strongest statement available that none of them can change a score.

### The shaders, which that suite cannot see

The purity above has a price, and it is worth naming: a suite that never
compiles a shader cannot tell you one is broken. Worse, **a GLSL compile
failure does not throw** — three.js writes to `console.error` and carries on
drawing nothing — so it will not surface as an exception, and a screenshot of a
sea that still looks like a sea is not proof either, because the *other* path
is the one that broke.

`shader-tests.html` is the other half. It brings up a real context, builds real
holes through the real `render.js`, and checks:

- **both water paths**, pretty and plain, compile and link. Independently:
  breaking one leaves the other's assertions green, which is the point — nobody
  screenshots the cheap path, so nothing else would have caught it.
- **the quality switch itself**, which recompiles live materials rather than
  rebuilding the hole, and is therefore a third code path neither of the above
  covers.
- **the JS/GLSL uniform boundary, in both directions.** A uniform declared in
  the shader and missing from the material throws a `TypeError` on the first
  frame that touches it; one supplied by the material and no longer read by the
  shader is dead weight that no compile will ever complain about. The first is
  a crash a long way from the edit, the second is silent forever.
- **one `frame()`**, because the per-frame uniform writes live there and not in
  the build.
- **every theme**, since the sky and water take their colours from it and a bad
  one is a program that fails to link on exactly one course.
- **the two splices keep the chunk they replace.** `onBeforeCompile` works by
  swapping one of three.js's `#include`s for your own text, and text that
  forgets to put the include back still compiles and still draws — the turf
  loses its cut-out, the ground loses its texture and comes out a flat colour
  that reads as a lighting bug.
- **the hills' one attribute, from both ends.** They have no uniforms, so their
  JS/GLSL boundary is `tint`: baked per vertex in `render.js`, declared in the
  vertex shader. Rename either end and the ranges come out black — which is not
  a compile error, because a missing attribute reads as zero. So the suite
  checks the shader declares it *and* that every range in a built hole carries
  one per vertex and is not left black.

It skips its GPU half with a note rather than a failure where there is no
WebGL, so it stays runnable anywhere; the source-level checks run regardless.

Both suites report identically (`✓ N passed`, plus `window.DONE` / `FAILS` for
a headless driver), so whatever runs one can run the other.

### The chrome, which neither suite could see either

`tests.html` proves a hole is built right and `shader-tests.html` proves a
shader compiles. Between them they had nothing to say about the *page* — the
chips, the picker, the modals — which is where two bugs shipped that a player
meets before either suite's subject matter:

- The picker's draw panel read `var(--cg-tint)` from nearly every declaration
  in it, and the tint was scoped to `.course-list`, which the panel is a
  *sibling* of. The panel came out drawn in white outline with no fill on it.
- A lit chip is dark ink on the accent, and both rules that repaint a chip for
  the compact layout out-specify the accent while saying nothing about the ink.
  "FPS", "Flyover", "Water" and ☰ itself came out navy on navy.

Neither is a broken rule. Both are rules that *work* and land on an element the
author was not looking at — which is why **`ui-tests.html`** measures rather
than reads. It loads `index.html` with its scripts stripped out (no three.js,
no WebGL, no boot: just the real markup under the real stylesheet, in a frame
it can add a class to), then:

- **Sweeps the stylesheet.** For every declaration that reads a custom property
  with no fallback, it finds the elements the rule can land on and asks each of
  them for that property. An empty answer is the fault, and the fault is
  invisible by nature: what the element gets instead is `unset`, which is
  `currentColor` for a border and the inherited value for a colour, so it
  paints something plausible rather than nothing at all. This is what found a
  third one — `.fly-hint` had been asking for `--muted`, a variable that has
  not existed for a long time.
- **Lights every control and measures it.** `.on` is the page's one "switched
  on" class; each chip is toggled into it in the layout it is lit in, and the
  contrast between its ink and its own composited background has to clear 3:1
  in both states. Transitions are killed in the frame first — a chip measured
  mid-transition reports the colour it is *leaving*, which is the old state,
  and would have passed the very bug the file exists for.

It is mutation-checked the same way the shader suite is: scoping the tint back
to `.course-list`, deleting the lit-chip rule, restoring `--muted`, or
un-hiding the draw panel each fails a different named assertion.

### The pictures, which neither suite can see

Between them the suites can say a hole is built to the rules, that every shader
on it compiles, and that the chrome around it is readable. None can say whether
a hole *looks* built, and the faults
that live in that gap are a particular kind: they are invisible to the ball, so
no assertion about the simulation will ever find them, and they are the first
thing anybody notices in a screenshot. Two pads that miss each other by a
centimetre leave a hairline of daylight in the floor. A boulder seated off its
own middle disappears into the hump it is standing on and becomes a wall nobody
can see. A pond whose surface is a metre and a half above the quarry floor is
drawn as a slab of water floating over the desert.

Every one of those passed the whole of `tests.html`, on shipped holes.

**`turntable.html`** is the eye's half. It draws every hole in the game with the
game's own renderer from eight fixed angles and lays them out as one contact
sheet per course — ninety holes in fifteen pictures. The angles are not
decoration; each is there for something the others hide:

| View | What only it shows |
| --- | --- |
| **tee** | The shot the player is actually asked to judge — the game's own opening seat, not a camera invented for the sheet. |
| **plan** | Cracks, overlaps and slivers between pads. Anything wrong with the tiling of the floor is a line on a plan and nothing at all in perspective. |
| **N / E / S / W at 22°** | Anything that only reads wrong from one side. Half the faults on this list were invisible from three of the four. |
| **graze at 5°** | Geometry floating over the ground or sunk into it. Standing almost on the deck is what turns a two-centimetre gap under a rail into a visible strip of sky. |
| **hero at 40°** | The picture the hole would be sold with, which is a fair question to ask of it. |

```sh
node golf3d/tools/turntable.mjs                        # all fifteen, ~6 minutes
node golf3d/tools/turntable.mjs quarry --hole 4 --tile 640 --views graze,hero
```

The sheets are written outside the repo and are not committed — they are
regenerated in a couple of minutes and a picture of a hole goes stale the
moment the hole changes. `?course=`, `&hole=`, `&views=`, `&tile=` and
`&weather=` all work on the page itself, which is the way to look at one hole
while changing it.

**`js/audit.js`** is the machine's half of the same job, and the two are meant
to be read together — which is why the sheet prints the audit's findings for a
hole directly under the row of pictures of it. It holds the rules that are
*seen and measured*: a rule that cannot be seen belongs in `tests.html` with the
rest of the physics, and one that can be seen but not measured is what the
turntable is for. It reports

- **`crack`** — two pads that all but meet. The ball cannot fall through a
  four-centimetre gap, so it is not a hazard; it is a line of the surround
  showing through the floor.
- **`bare-step`** — two pads meeting at a step between 0.02 and 0.3. Under 0.02
  they are level; at 0.3 `enclose` builds a rail and it reads as the terrace it
  is. In between is a lip the ball trips over and nothing is drawn on. A
  bunker's own `DIP` is exempt, because that lip is authored.
- **`prop-sunk` / `prop-afloat` / `prop-adrift`** — scenery that is not where it
  looks like it is. A tree and a rock are solid all the way up, so one the
  ground has closed over is an obstacle the ball hits and the player cannot see.
- **`water-over-land` / `water-hidden`** — a pond drawn over the grass beside
  it, and a rectangle left under the floor that costs a shader and shows
  nothing.
- **`sliver-pad`**, **`twin-wall`**, **`stone-on-stone`** — a pad narrower than
  the ball, the same box drawn twice, and two stones of an outcrop sharing most
  of one footprint, which is one stone drawn twice with a seam flickering
  through it.

`tests.html` holds every hole on the card to **zero errors**, so a new hole
cannot quietly ship one, and prints the warning count so a jump in it is visible
on the way past. The audit is mutation-checked like the shader suite: each rule
has a probe hole built to break exactly it, because an audit that cannot fail
reads as coverage. And the [inspector](#the-inspector) runs the same file on the
hole you are drawing, so the panel, the suite and the sheet cannot disagree —
there is one copy of each rule.

**What the first pass found**, over the fourteen courses on the card at the
time:

- Thirteen ponds on five courses standing proud of the ground around them, drawn
  as blocks of water with four dark flanks. Fixed by giving a pond a rim of the
  ground it is cut into (`render.addBank`), so it reads as a hole in the same
  block of rock the greens are standing on. Its top is level with the water and
  never above it, because a rim standing proud would be a wall the ball goes
  straight through.
- Sixteen stones piled on other stones, and two swallowed by the ground under
  them. `crags` now rolls again rather than dropping a stone where one already
  is, and `build` grows a prop rather than lifting it when the ground rises
  across its own footprint — see [Landforms](#landforms).
- Nothing else. The remaining findings were all authored on purpose: a bunker's
  lip, a tabletop's kerb, and the rails `enclose` builds *inside* a riser, which
  look buried because they are — that box is the collider for the step's face.

## Saving

One key, `loftLinks.save.v1`: per-course best round, that round's card and
rounds played, plus a global round count and ace tally. Records are kept per
course because a personal best at Seaside Green says nothing about Windmill
Works, and merging them would just reward playing the easy one. The landing
page reads the same key for the card's stat chip. Mute state lives separately
under `loftLinks.muted` — and *absent* there means muted, which is how a first
visit is silent — with the band's own switch under `loftLinks.music`.
[Shuffle](#the-draw) keeps three of its own: `loftLinks.shuffle`, set only when
somebody has asked for a drawn course at the end of every round;
`loftLinks.shuffleMode`, which is remembered whether or not shuffle is on —
turning the switch off should stop the game choosing for you, not forget how
you liked it chosen; and `loftLinks.shuffleSkip`, the kinds of golf left out of
the draw, stored as the ones excluded so that an empty value is every kind and
a new group of courses arrives ticked rather than hidden. All these writes are wrapped — a browser with storage
disabled should cost you your records, not your round.

## The Pro Shop: balls, club finishes, bags, outfits, celebrations, trails, caddies, flags and what they cost

Eight shelves behind one wallet (`B`, the menu's brass plate, or the plate on a
finished round's card). `js/balls.js` is the catalog — `BALLS`,
`CLUB_FINISHES`, `BAG_SKINS`, `CELEBRATIONS`, `TRAILS`, `OUTFITS`, `CADDIES`, `FLAGS`, `TIERS` and `LOCKS` —
and `js/scoring.js` owns the rules: `availableStars` is stars earned minus
stars spent, every purchase lives in `save.balls`, and what is worn is one
slot per shelf (`save.ball`, `club`, `bag`, `cele`, `trail`, `outfit`, `caddie`, `flag`; `slotOf`).

- **One picture, one button, no scrolling** (the owner, on watching somebody
  use it: "How to buy and equip something. Too many buttons and up and down.
  Perhaps we can have only one precis of the different stuff so you swipe and
  move between options"). The shop is one screen on a phone: eight tabs, one
  large picture, a rail, the words, and one button that says what it does
  (`Buy for ★ 5`, `Use this ball`, `✓ In use`, or what is missing). A swipe on
  the picture goes to the next item (`game.js → wireShop`, `stepShop`), as do
  its arrows and the arrow keys. **The rail** (`drawShopRail`) is a tick an
  item in five groups for the tiers: moss is owned, brass can be bought now,
  the tall one is showing; a finger along it goes there. It replaced the card
  carousel, the tier plates, the ball categories and the counter, on every
  screen size. The words keep a fixed height, so the button never moves under
  the thumb. A drag spins the model only in
  [Inspect](#inspecting-a-club); a tap on
  the Clubs picture brings the next club, and on a celebration or a trail
  plays it again. Do not add a second way to buy, or a row that scrolls.
  `ui-tests.html` holds the panel to its height on a phone.

- **Outfits** (the owner: "We should have differen outfits for him in the pro
  shop!"). What the golfer on the real courses wears, on `save.outfit`;
  Clubhouse Red is free and is what they always wore. An item's `look`
  (`balls.js → OUTFITS`) is data: colours by name (`ink`), what a cloth is made
  of (`stuff`), a cut of `legs` and `sleeve`, a `hat`, `extras`, and a `print`.
  `golfer.js → shapes(look)` cuts the clothes on the same bones, and `dress`
  swaps them in. The prints (argyle, tartan, mail…) are branches of one
  fragment function, `PRINT_FS`, picked by a uniform, so changing clothes
  compiles nothing. Adding one is an entry in `OUTFITS`, with a new `HATS`,
  `EXTRAS` or `PRINTS` entry only if it needs one. Keep it under 20,000
  vertices, look at it mid-swing, and keep a hat above the brows: the eyes are
  the character.
- **Caddies** (the owner: "Caddie companion. Make it expensive to buy and
  default is to have none. Make it have googley eyes also."). An animal that
  sits beside the shut bag on every course and reacts to the shots, on
  `save.caddie`; `cad-none` is free and is what everybody starts with, and then
  nothing is built. `js/critter.js` is the five of them (in code a *critter*:
  the *caddie* in game.js and bot.js is the one that plays by itself). Each is
  one skinned mesh of one material, and what it does is an entry in `ACTS`:
  numbers for `pose` to ease towards. They share the numbers and not the
  acts, so each has a character: the frog is delighted by water, the hedgehog
  cannot bear to look, the goose is not impressed. **The mood is in the
  eyelids**, which change the shape of the eye. Two are not animals (the owner:
  "some other kind of animal or thing ... Something more abstract? Oracle of
  balls?"): Mulligan, an old golf shoe whose sole has come away for a mouth, and
  the Oracle of Balls, the dearest thing in the shop. **The Oracle foretells
  the shot** in a bubble over its turban and answers for it when the ball stops
  (`game.js → "the Oracle of Balls"`). The prophecy is drawn from a hat and looks
  at nothing, so it can never help anybody; keep it that way. It speaks off the
  tee and before half the other shots, is gone when a swing starts, and is
  silent for the coach, the range, autoplay and the demo. A new one needs a `MAKE`, all
  eight acts and a `CADDIES` entry; quality over quantity.
  **Each has a party piece** (`trick`) with props of its own: the frog blows
  itself up like a balloon and lets go, the shoe has trodden in gum, the
  hedgehog walks on a ball, the goose swallows a ball out of the bag and lays
  it, and the Oracle juggles its worlds. It comes every other time a player is
  slow, after three in ten of the shots that were neither good nor bad
  (`TRICK_ODDS`), and for three pokes in a row. In the water the frog dives in
  after the ball and the shoe pours out a fish; in a bunker (`sand`, which only
  some know) the hedgehog builds a castle and the shoe empties itself. The
  props are bones of the same mesh with no size until they are wanted, so they
  cost no draw. The long acts give way in a quarter of a second when a swing
  goes back (`SHOWS`), and less movement (`calm`) leaves them out. The balls in
  them are striped range balls, so that none is taken for the one in play:
  nothing here may touch the ball, the score or the save.
  Between acts it shifts its weight and glances about (`glance` in `tick`). An
  eye has two highlights: with one, it stares.
  `game.js → caddieFeels` and `caddieHoled` say what a shot was, `bag.js →
  placeCaddie` stands it by the bag (it is not in `screenBox`, so the swing pad
  does not move for it) and, on a phone, on top of the stroke card, which covers
  the bag just when there is something to react to (`caddieSeat`); a tap on it is a poke. Every one costs more than
  anything else in the shop (`tests.html`), all are Legend with no ladder and
  no achievement, and they are outside the 60–80% rule below: with them, all of
  it may cost up to 97% of the stars, so that nothing is ever out of reach.
- **Flags** (the owner, 2026-12-26: "think of if there is any more cosmetics you
  could add? Like a new category?"). The flag on every pin, on `save.flag`; the
  free one leaves each course its own (`flag.js → DESIGNS`). A bought one is a
  picture in `js/flag-art.js`, keyed by the item's id, on the same cloth and in
  the same texture (`flag.bought`, `render.js → setFlag`), so it costs the
  course nothing and compiles nothing. The back of a flag is its front in a
  mirror: letters go in `lines`, never in `draw`. It is seen from thirty metres
  and often against the light, so give it one strong shape and a cloth that is
  not near black. The shop's picture is `game.js → drawFlagFrame`.
- **The economy** (the owner: "reblanace the rewards points"). The old prices
  were set when the game held 456 stars; the real courses took it near 1,200,
  so everything was bought early. One band a tier now, the same on every
  shelf: Range 1–3, Clubhouse 4–6, Pro 7–9, Major 10–14, Legend 30–38. The
  first things cost one good hole. Everything but the caddies costs about 1,170 (the Legends went up by 4 when
  Vidbynäs came, by 4 more with Mariestad and by 4 again with Drottningholm and Knistad), and
  `tests.html` holds the sum between 60% and 80% of the stars there are, so
  re-price when the courses grow. **A price may go up**: `save.paid` keeps what
  each item cost its owner, `balls.js → WAS` is what things cost before that
  was kept, and `spentStars` takes the lower of that and today's price. Never
  edit a number in `WAS`.
- **Changing what a shelf stocks.** `retired: true` takes an item off the shelf
  for everybody who does not own it (`scoring.stocked`); deleting one
  takes it from its owners and gives the stars back. `extra: true` marks an item added to a shelf people are
  already climbing: it helps to open the tiers above and is never asked for,
  so nobody's open tier shuts. Retired so far, each for being plain: Crimson
  Flare, Half & Half and the Argyle bag. In came Watermelon
  (mode 31), the Dala Horse and Arcade Carpet bags, and Close Encounter. The
  Googly Eye ball went on 2026-12-26 (the owner: "the eye ball is very creepy"),
  deleted, so its stars went back.
- **Tiers** (v1.329.0, the owner: "make the later stuff not unlock until you
  unlocked the previous tier"). Every item has a `tier`, 1–5 — Range,
  Clubhouse, Pro, Major, Legend — and a tier is shut until all but
  `SHOP_TIER_SKIP` (three) of the non-secret items in the tiers below it *on
  the same shelf* are owned (`scoring.tierStatus`, `tierLadder`); `buyBall`
  refuses with reason `'tier'` before it asks about an achievement or the
  price. The skip is v1.330.0 (the owner: "There can be some leeway to the
  unlocks … so you can skip some steps. Similar to the unlocks works in
  helldiver's 2"): it was every item of the tier directly below, so one
  item a player did not want — or one behind an achievement — was a wall.
  The three are counted over every tier below, so they are spent once, not
  three a tier; on the small shelves the first tier or two are open from the
  start, and every shelf's Legend tier is shut on a fresh save. Each shelf's
  catalog runs in tier order and rising price, and the top of one tier never
  costs more than the bottom of the next (`tests.html` checks all six
  shelves). Owning an item is never undone, so a save from before the tiers
  keeps everything it bought, and dev unlocks count as owned. The shop shows
  the ladder as the five groups of its rail, says how many more open a shut
  tier, and a toast when a purchase opens one.
- **Trails** (v1.329.0, the owner: "add new category, ball trail? Could be
  fire, smoke, etc. … Standard is the white line"). The fifth shelf, worn on
  `save.trail`; the White Line is free.
  **They are lines** (the owner, 2026-12-26: "The trails should have some more
  refined and subtle. More like …" a line). They had grown into clouds of
  particles, each louder than the last. Now each is one to five fine strands
  along the way the ball came, and is told from the others by how its line is
  drawn: sewn, inked, curled, twisted, sagging, a curtain. At most a few
  particles, small beside the ball. A new trail has to pass the same test: what
  does its *line* do that no other one does?
  `js/trails.js` is how each looks, DOM-free like celebrate.js: `strand` gives a
  strand's colour, width, alpha and place beside the ball's path at each age,
  and `render.js → drawTrail` turns it to the camera, one mesh for them all. A
  pattern runs on `way`, distance with a speed limit, so a helix is as fine
  behind a drive as behind a putt. A line is never thinner than
  `TRAIL_LOOK.PX`; it goes fainter instead. The few particles are two point
  clouds (`trailLight`, `trailMatter`). All of it is built once with the
  course and always in the scene, so nothing compiles mid-hole:
  `shader-tests.html` runs every trail and counts programs and lights.
  **The White Line stays off the ground** (the owner, v1.302.0: "don't like
  this white line on the green"); a bought trail follows a rolling ball too,
  which is what makes one worth buying on a mini golf course. On a long shot
  the tracer starts where a bought trail ends (`R.trailLen`), not down the
  middle of it. The shop draws the same strands flat (`game.js →
  drawTrailFrame` over `trails.demo`: a chip, a landing and a roll-out).
  Gone, with the stars back, because an id the catalog does not know costs
  nothing and its owner wears the default: Frost, Cherry Blossom, Fireflies
  (streaks of coloured dots), the Fried Egg ball ("weird please remove"), and
  Haunted ("I don't like the haunted one").
- **Sprites are laid over the course, not added to it** (`overSky`, `SPRITE_FS`).
  Celebrations and trails used to be additive round dots, which on the game's
  pale skies all came out white ("some of the celebrations are too cheap and
  lame"). One shader now draws every particle premultiplied, in linear colour,
  by its `kind` (`SPR`): a spark is a streak as long as it flew while the
  shutter was open (`run`), and paper, coins, bubbles, smoke, cloud, glints and
  lightning have their own shapes. A new effect picks a kind; a round glowing
  dot is not one of them. `game.js → drawSpriteFlat` is the shop's version:
  change both.
- **Star Collector** (the `collector` lock): 200 stars earned. Quicksilver.
- **Hole-in celebrations** (v1.200.0, the owner: "similar to how they work for
  Rocket League"). The equipped one goes off over the cup on an ace
  (including the range) and on an eagle or better on Home Turf
  (`game.js → celebrates`). Replays also play it at the drop, including
  birdies on Home Turf. `balls.js → CELEBRATIONS` is the catalog and `save.cele`
  the slot; `js/celebrate.js` is how each one moves, a DOM-free particle
  script that both `render.js` (two point clouds, light and matter, four
  flat rings, two beams and the models in `PROPS`, all built once in `buildCelebration`)
  and the shop (`game.js → drawCeleFrame`, a flat picture of the same
  simulation: the looping preview, and the achievements' icons from a fixed
  seed at each effect's `peek`) draw from. The victory lap uses 1.5 times the
  script size. Home Turf applies the same reduction as the other ground
  effects (`GROUND_FX.REAL`) and frames the replay pullback, height and
  target using the resulting `R.cele.scale`. Nothing is made when one goes off, so no program
  compiles and no light is added mid-hole — `shader-tests.html` plays every
  one over a cup and counts both.
- **An ace's celebration goes off once, in the replay** (v1.201.0, the owner:
  "celebrations plays twice due to the replay"). When the ball that drops is
  about to be replayed (`game.js → aceReplayAhead`, holeComplete's own test
  asked at the drop), the live drop gets only a pop (`sinkAt(…, quiet)`) and
  `celeOwed` is set; the replay's drop pays it, watched by the cup camera in
  slow motion, and the replay holds past `REPLAY.HOLD` while it is still going
  off (up to `HOLD_MAX`). A replay skipped before its drop, or one that never
  starts under a modal, pays it over the real cup instead (`payCelebration`);
  a hole that goes away owes nothing.
- **The replay backs off for the celebration** (v1.206.0, the owner: "make
  the replay better show the celebration"). The cup seat is three units off
  and a unit up, built to watch a ball arrive; a burst that goes up four or
  five units went off over the top of it. At the replay's drop
  `render.replayDrop` runs the equipped celebration once off-screen
  (`reachOf`, kept per id) for how high and wide it goes and how long it
  lasts, and the camera eases out along the seat's bearing and up until that
  fits the frame on this screen's shape (`REPLAY.CELE_*`). The width counts
  for less than the height: on an upright phone the stray sparks may leave
  the sides, the top of the burst may not. A blocked bearing turns round the
  cup, then comes in; a cup boxed in on every side keeps its seat.
  `clearTo` skips particles (`Points`): the raycaster gives each point a
  unit's pick radius, so a burst in the air used to read as a wall.
- **Whole things are models** (`fx.props`, `render.js → PROPS`): Close
  Encounter's saucer, Lantern Festival's paper lanterns and Silverware's gold
  cup, instanced in the ducks' own material so they cost no program. The script
  says where, which way up and how big; the shop draws them through the same
  stage as the ducks.
- **Singularity is a real black hole** (v1.201.0): `fx.hole` is drawn with the
  game's own black-hole shader (the facing one a pipe opens in the sky, its own
  material so it outlives the hole), and the celebration hands postfx's lens
  its horizon and any ripples (`fx.lenses`, `render.celeLenses` into
  `lensList`) — Supernova and Shockwave send a ripple through space as well.
  Light spiralling in goes out at the horizon rather than piling up white on
  it. The shop cannot bend its picture, so its preview draws the hole flat.
- **The Easter egg: Rubber Duck Parade** (v1.202.0, unlocking changed in
  v1.204.0). A ninth celebration, `secret: true` and free, that sits on the
  shelf as a "???" with its `hint` and a count until the save has
  finished twenty different holes (`unlock: { key: 'holes', need: 20 }`,
  `scoring.lockProgress 'holes'`, any hole the save records). Then it turns
  up by itself (`scoring.grantSecrets`, asked by `game.js → checkSecrets` after
  every recorded hole and once at boot), given but not equipped, with a quack
  and a toast. `buyBall` refuses a secret unless handed `found`, so it can
  never be bought. Mother Duck rises out of the cup and bobs there, her
  ducklings drop into a ring round the flag and waddle round it (particle
  modes 4 and 5 in celebrate.js), then everybody jumps and pops; the squeaks
  and quacks are `fx.events` → `audio.squeak` / `quack`. The duck is drawn by
  one function, `celebrate.drawDuck`, into the game's point sprite and the
  shop's picture alike. It is left out of the Achievements list and the "to
  unlock" count on purpose.
- **Ace Hunter** (the `ace` lock) is five *different* holes aced, counted from
  each hole's best score, not five aces: one generous hole could be replayed
  for all of them. It unlocks Singularity (★8) and the Holo Prism ball.
- **Achievement locks.** A top-shelf item with `lock` also needs that
  achievement met — counted from the save alone by `scoring.lockProgress`
  (rounds, aces on five different holes, a round under par, every kind of course, eight courses, six
  World Tour holes, 200 stars, a perfect course). Every shelf's Legend tier but the caddies' has
  at least one. `buyBall` refuses with reason
  `'achievement'`. Owning an item already is never undone by a lock.
- **The Achievements screen** (the menu's 🏆 plate, or the cup in the shop's corner)
  lists the locks in `LOCK_ORDER` with their `title`, progress and every item
  that asks for each; tapping an item opens the shop on it.
- **Other Sports** (category `novelty`, ball modes 16–23 in `shaders.js →
  BALL_FS_COLOR`): tennis, beach ball, basketball, baseball, eight ball,
  football, bowling ball and disco ball — cosmetic only, smooth (no dimples),
  each with its own shine in `render.js → applyBallStyleTo`. The football is a
  real truncated icosahedron (`gbBucky`: a direction belongs to the face plane
  its ray meets first, pentagons' planes sitting slightly further out). A ball
  whose marking is not where the default thumbnail turn shows it names a
  `pose` (the eight, the finger holes).
- **Shader balls added with the tiers** (v1.329.0, modes 25–30): Volleyball,
  Cricket, Overclock (a circuit board on the cube's faces, pulses running
  its traces), Lava Lamp (metaballs measured on the plane facing the eye, like
  the plasma globe), Quicksilver (a mirror worked out in view space against
  the world's up and the sun, so it does not roll with the ball) and the
  Doomsday Moon — an original battle-station moon (the owner asked for "Death
  star"; the name and design are our own): plates cut per row of latitude, a
  trench with running lights, and a dish whose ribs charge to a point and fire
  on a seven-second cycle.
- **The achievements' thumbnails are the real ball.** `createBallPreview().snapshot`
  renders each ball once, straight on and without its coaster, on the
  preview's own WebGL context and copies it to the icon's 2D canvas, a few a
  frame (`game.js → queueShopThumb`). `drawBallSwatch`'s 2D painting is the
  placeholder until then and the fallback without WebGL. A new ball needs
  nothing extra: if it draws in the game it draws there.
- **Club finishes recolour, never rebuild.** `bag.js` keeps every material set
  `mats()` hands out and `setFinish` repaints paint, head steel, grips and
  shaft in place. The extreme finishes (`glow: 'fire' | 'ice'`) breathe an
  emissive intensity in `glowTick`; no light is added, so nothing recompiles.
- **…and each one is a shader as well** (v1.289.0, the owner: "the unlocks are
  a bit boring compared to the golf balls and bags"). A finish was four
  colours, and the driver — whose shell paints itself (`driverSkin`) — wore
  none of them. Now `clubFx` splices one pattern function (`CF_FS → cfShade`)
  into the head, crown, paint and grip materials and into the driver's shell
  (on its carbon only: the face, frame and decals stay), after the emissive,
  where it can read the normal and still hand the lights its own colour,
  roughness, metal, glow and a bump. The finish's `fx` picks the pattern by a
  uniform (`uCfMode`), so it is one program per part whatever is worn and a
  finish change is still only numbers; every set has its own uniforms
  (`M.fx`) because the shop shows the shelf while the bag wears what is
  equipped. The pattern is laid in the mesh's own centimetres (`vCfP`) so it
  sticks to the metal, fades its detail where a pixel covers more than it can
  show (`cfLod`, for the bag in the corner), and measures its bump in the same
  centimetres against the view scale (`vCfS`) so the bag's scale does not
  flatten it. `animated` (and `glow`) keep `uCfTime` running. Adding one: a
  branch in `cfShade`, a name in `CF_MODES`, and the finish's `fx`/`fxA`–`fxC`
  in `balls.js`; `shader-tests.html` wears every finish on a built bag and
  checks no program was compiled for it.
- **The dimples** (`shaders.js → GB_DIMPLE_FN`) are a frequency-7 geodesic
  grid, 492 of them, found per pixel: fold to the positive octant, pick one of
  four icosahedron faces, then the nearest of three grid corners. Every face
  must be wound the same way — the central one was once backwards, its
  barycentric sum went negative and eight faces drew smooth. Each dimple's
  radius is just under half the distance to its nearest neighbour (a table of
  eight, keyed by how far its flat grid point stood from the centre), and
  `fwidth` softens the rim and fades the relief once a pixel covers half a
  dimple, skipping the search entirely on a small ball.

## Sound

Three rules, all of them about not being the tab somebody is hunting for.

**It starts muted.** A game that begins talking to a room is a game that gets
closed, so a first visit is silent and the speaker chip is the invitation.
After that the choice is remembered whichever way it went, and unmuting is also
the gesture that finally creates the `AudioContext` — browsers will not start
one before a gesture, and a suspended one warns on every load.

**Nothing plays into a tab you are not looking at.** Everything — effects, bed
and band alike — goes through one master gain, and that is the only thing the
mute, the fade and the duck have to touch. `visibilitychange` and the window's
own focus drop it to nothing over a tenth of a second (a hard cut clicks) and
then suspend the whole context, which stops the bed's loop, the band's clock
and the audio thread with it. Alt-tabbing counts: the tab is still visible, and
it is still the same "I am not here".

**A strike sounds like its club.** `A.putt(power, club, lie)` has five voices
(woods, irons, wedges, putter, mallet), and sand and rough dull the click. The
replay tape carries the club, so an ace shown again sounds the same.

**Birds and running water.** Songbirds or gulls (`life.js` `sings`, by theme)
sing one short phrase every 7 to 18 seconds, less in drizzle and never in rain,
indoors or on bare rock. Creeks (`water.line`), rivers and waterfalls are heard
near the ball (`game.js` `syncBrook`); ponds and the sea are not. Keep both
under the strike: a bed that never stops is what the owner turned down before.

**There is a band.** `music.js` is a smooth jazz quartet with no audio files in
it: a Rhodes comping two or three chords a bar and never on the beat, an
upright walking quarter notes and approaching each new root chromatically,
brushes — a swirl on two and four, a ride in swung eighths — and a horn that is
silent most of the time, because a melody playing continuously over a game is a
melody you will mute inside a minute. The chart is sixteen hand-written bars in
F, as MIDI numbers: a voicing written out is one line to read, and a chord
engine is a file to maintain. A convolver over a second of decaying noise puts
them all in the same room, and a compressor keeps the bar where everything
lands at once from poking out of the mix.

**Timing is scheduled, never fired from a timer.** A `setInterval` looks a bar
ahead and books every note against `ctx.currentTime`; the interval only has to
be roughly punctual and Web Audio places the note exactly. It is also why a
throttled background tab cannot make it stumble — a suspended context stops its
clock, so on the way back the band drops whatever backlog accrued and comes in
on the next bar rather than playing it all at once.

<kbd>M</kbd> is sound, <kbd>J</kbd> is the band on its own. Two switches rather
than one, because "sound" and "music" being the same control is how you end up
with neither: some people want a hole with weather on it and nothing else.

## Controls

Drag back from the ball and let go; drag sideways to swing the aim, and the
camera swings with it. When a stroke comes to rest the aim (and so the camera)
turns to face the cup from wherever the ball stopped (game.js `turnToCup`),
giving way at once to a drag, a key or the caddie. Since v1.237.0 it tilts too
when the flag would be off the top of the picture from the new lie — a seat
come in close for a putt at the drive's pitch — flattening the follow seat just
far enough to bring the pin under the HUD (render.js `fitPitch`,
`CONFIG.AIM_PITCH_FIT`), never into a bank behind the ball, and going back to
the pitch you chose once the flag fits at it again. Where the camera stands *relative to* that aim is the
[view dial](#the-view-dial), not the drag. Keys: <kbd>←</kbd><kbd>→</kbd> aim,
<kbd>↑</kbd><kbd>↓</kbd> power, <kbd>shift</kbd>+<kbd>1</kbd>–<kbd>0</kbd> that
many tenths of a full swing (<kbd>Home</kbd> empty, <kbd>End</kbd> a full
swing, <kbd>shift</kbd>+<kbd>End</kbd> the overdraw — the ladder itself stops
at a full swing, because the overdraw is a thing to ask for on purpose and a
mistyped key should not be able to spray a shot), <kbd>1</kbd>–<kbd>4</kbd> club (<kbd>C</kbd>
cycles), <kbd>space</kbd> hit, <kbd>shift</kbd> for fine control, <kbd>V</kbd>
the seat — camera, map, and side on for mini golf — <kbd>,</kbd><kbd>.</kbd> walk the view
round the ball, <kbd>L</kbd> lock it where it is, <kbd>0</kbd> straighten it,
<kbd>F</kbd> fullscreen, <kbd>R</kbd> restart the hole, <kbd>W</kbd> the
weather, <kbd>H</kbd> the rules, <kbd>M</kbd> sound, <kbd>J</kbd> the music,
<kbd>O</kbd> the fancy water, <kbd>P</kbd> the frame rate, <kbd>G</kbd> the
course inspector. Scroll or pinch to zoom, or slide the zoom row under the view dial (`setZoom`; right is closer). A new hole opens with a
[flyover](#the-fourth-camera-which-is-not-a-seat) — anything at all skips it,
and the 🎬 chip turns it off for good. 🤖 **Autoplay** behind ☰ hands the round
to [the caddie](#the-caddie-autoplay) — which then plays on, hole after hole
and course after course, at the cost of the session's records — and
<kbd>Esc</kbd> takes it back. Touch nothing at all and you get
[demo mode](#demo-mode-the-game-playing-itself) instead, which any of the above
ends.

On a phone, **back** (the button or the edge swipe) shuts whatever is open —
a dialog, the ☰ panel, the club picker, the map — one layer at a time, the
same layer <kbd>Esc</kbd> would. With nothing open over a round in progress,
back opens the course list instead of leaving; back from that list — or from
the one the game opens on — leaves, as from any page just arrived on. So back
is hole → list → out, never a trap. Chrome jumps over a history entry pushed
without a press since the last back, so the entry waits for one. How it is
kept is at the site (`game.js → syncBack`).

### Under a thumb

Everything above is a mouse's account of it. A finger is a blunter instrument
and the overlay is sized for one — the rules that make the difference, in one
place, because every one of them was learned from the same complaint:

- **A tap is not a drag.** A finger never lands and lifts on the same pixel, so
  without a deadzone every tap on the course was also a small, unasked-for turn
  of the aim. `onMove` holds the look drag until the pointer has travelled
  (7px on touch, 2px on a mouse) and then *rebases the origin* to where it
  took, so taking the deadzone costs no jump.
- **The press band is bigger than the control.** The power meter takes its
  press on `.power-hit`, a transparent band a few pixels taller than the
  painted bar, and still measures the value off the bar. Without it a thumb
  landing just short fell through to the canvas behind and swung the camera —
  which is what "it didn't register" looks like from the other side.
- **Nothing on the stage waits for a double tap.** `touch-action: manipulation`
  on every button, `none` on the ones over the course; a control that pauses
  300ms to see whether a second tap is coming reads as one that ignored the
  first.
- **A control that is doing something invisible has to say so.** The camera
  lock is the case that keeps coming back as a bug report. Locked, the sideways
  half of a look drag goes into the shot and nowhere near the view — that *is*
  the lock — but on screen it is indistinguishable from a drag the game never
  received. Measured: the same drag moves the camera 3.3 world units unlocked
  and 0.4 locked, and the 0.4 is the camera easing after the ball rather than
  the drag. Up and down still tilts, so it presents as "the view is only
  sometimes responsive". A locked drag past 24px now pulses the padlock — and
  the view pill with it, since the padlock is not on screen at all when the row
  is folded — and says once per lock what it is doing instead.
- **A capture can be lost without a `pointerup`.** Every drag control listens
  for `lostpointercapture` as well as `pointercancel`, or it stays "held" and
  swallows the next press.
- **And the ledger of live fingers has to be swept from every direction.**
  This is the same fault as the one above with the worst possible blast
  radius, and it is worth spelling out because it presents as something else
  entirely. `game.js` keeps a `pointers` map of what is on the glass, and
  counts it to tell a look drag from a pinch. A phone will not always say when
  a touch ends — a release outside the canvas, a capture taken away by a
  system gesture, the fullscreen switch in the topbar, the notification shade,
  a palm. One missed release and the ghost entry is permanent: the *next*
  press counts two pointers, becomes a pinch, and from then on every drag on
  the course does nothing at all — while the meter and the dial, which own
  their own captures, carry on working perfectly. What that looks like from
  the sofa is "the middle of the screen stopped registering and the edges
  still work", which is a bug report about hit-testing for a fault that has
  nothing to do with where you pressed. So the sweep comes from four sides:
  `pointerdown` on a **primary** pointer clears the map outright (the browser
  only calls a pointer primary when nothing else is down, so the glass
  provably *was* empty), the canvas listens for `lostpointercapture`, a
  window-level `pointerup`/`pointercancel` net closes a release the canvas
  never saw — ending the drag where it was rather than reverting it, which is
  its own kind of not registering — and `visibilitychange` and `blur` clear
  everything. `forget()` also drops out of a pinch as soon as fewer than two
  fingers remain, rather than waiting for the glass to be completely clear:
  waiting was the state one missed release could get stuck in.
- **A dead button is indistinguishable from a missed press.** Swing is disabled
  only while the stroke is somebody else's — the ball rolling, the hole over.
  Standing over an empty meter it stays pressable and answers by flashing the
  meter (`.asking`) and showing the line that says what to do with it;
  `aria-disabled` carries the same fact to a screen reader without taking the
  press away.
- **A nudge that has to be repeated repeats itself.** The two aim nudges and
  the two view steps take their press on `pointerdown` and keep going while
  held (`holdToRepeat`) — a step is small on purpose, and eleven taps to walk
  round the ball is a control nobody trusts by the fourth.
- **Coarse pointers get their own sizes**, in one `@media (pointer: coarse)`
  block: a 48px meter, 44px view buttons, 54px aim nudges. The old numbers — a
  24px meter, a 26px dial — are targets a mouse hits every time.

## Query parameters

`?course=seaside|quarry|works|tidewater|highland` starts a round directly,
skipping the picker, `&hole=1..6` jumps to a hole, and
`&weather=clear|fair|overcast|drizzle|rain|mist|golden|dust` fixes the sky for
the round. Handy for screenshots and for linking someone at the hole you are
complaining about, in the weather you were complaining about it in.

`?course=random` throws the die instead, under whatever mode is remembered —
the same draw the picker's own button makes, so `&hole=` still counts from 1
into whichever course came up. It is the one value of `course=` that makes a
link *not* reproducible, which is the point of it and the reason a screenshot
should never use it.

`?world=<id>` opens one [tour hole](#the-world-tour-every-hole-in-a-world) by itself;
`?course=portals` deals a tour, `?course=portal-library` is all of them, and
`&live=0|1` switches the live world behind it off or on.

`&fly=0` and `&fly=1` force the intro
[flyover](#the-fourth-camera-which-is-not-a-seat) off or on for the session,
outranking both the chip and the machine's motion preference — without which a
screenshot of a hole is a screenshot of whatever the camera happened to be doing
at that instant. The editor's Playtest link carries `&fly=0` for the same
reason a playtest is a loop: draw, look, change, look again.

`&demo=0` and `&demo=1` force [demo mode](#demo-mode-the-game-playing-itself)
off or on for the session, the same way and for the same reason `&fly=` does:
a driver taking a picture of the game should never be handed a demo, and one
taking a picture of the demo should not have to wait 45 seconds for it. A
`?course=` link never sees it either way — naming a course is choosing one.

`&debug=1` opens the [course inspector](#the-inspector) with the hole, which is
how you would start a session spent building one. <kbd>G</kbd> does the same
thing at any point without reloading.

`?course=custom` plays the hole open in the [editor](#the-hole-editor) — the
one it wrote to `localStorage` when you pressed Playtest. It is the only course
id that is not in `courses.js`, and `js/custom.js` files it only when the URL
asks for it by name: a half-finished lane from an editor session has no
business standing in the course picker, or being offered as the next round at
the end of a real one.

## The hole editor

`level-editor.html` is the same idea as the one next door in `golf/`, with the
one difference the third dimension forces: there are two pictures of the hole
rather than one.

The left is a **plan** you draw on, because rectangles on the floor is what a
hole in this game *is* — pads, walls, water, gaps — and dragging them about in
perspective would be a worse way to say the same thing. The right is
`render.buildHole` on the result, rebuilt as you draw, because the plan cannot
tell you how a ramp reads from the tee and the renderer can. Press "Play" and
the same pane hands you the real bag and the real solver, on the hole as it
stands.

Everything in it is the game's own code. `courses.js` supplies `build` and the
authoring helpers, so the rails in the editor are the rails `enclose` will
generate; `physics.js` moves the ball; `render.js` draws it. There is no second
implementation of any of it, which is the whole point of building the editor on
the game rather than beside it.

Worth knowing before you open it:

- **The rails are not yours to move.** They are drawn greyed because
  `enclose()` produced them from the edge of your ground. Move the ground, or
  cut a `gap` — an editor that let you drag a generated rail would be an editor
  that lies about how the file works.
- **The name shapes the ground.** Relief is seeded from the hole's name
  (`nameSeed`), so renaming a hole re-rolls its humps. That is true of the file
  too; the editor just lets you watch it happen.
- **The checks are `tests.html`, ported.** Wall thickness, the cup's flat
  patch, a gate that can seal the hole shut, the greedy bot playing out of the
  real bag and the flat-bag replay for a `needsLoft` hole — the same rules, so
  a hole that passes in the editor is a hole the suite will accept. Finding out
  here is cheaper than finding out at the test run.

**A hole is more than its rectangles, and the round trip has to carry all of
it.** A wall may slide, spin *or* swing; a pad may push like a travelator or
throw like a trampoline; a hole may have pipes. The editor draws rectangles, so
for a long time it read rectangles and wrote rectangles — and ten of the sixty
shipped holes came back out of it with the machinery stripped off and a flipper
turned into a plank. All of it now survives load, preview, play and export:
the plan ghosts a flipper's sweep the way it ghosts a gate's, draws a belt's
run and a launch pad's rings on the pad's face, and draws a pipe as a ring, a
cross and the line between; the checks walk a full cycle of every mover
including the swinging ones; and the export writes `swing:`, `belt()`,
`sprung()` and `pipe()` back out.

The one it will not *invent* is the pipe, because a pipe is the only part of a
hole that is neither a rectangle nor a marker — a mouth and a destination — and
there is no drag on a plan that means it. It rides along, exactly as `open` and
`fence` do for a links hole. So do a hole's **loops** (v1.102.0): they used to be
dropped when a hole was loaded, so Loop the Loop came into the editor — and went
back out of it to a playtest or an export — with no loop. The playtest dropped
pipes, loops and decor too, on its way into the game (`custom.js`); it carries
them now.

**Share 🔗** (v1.102.0) copies a link with the whole hole in it. The editor's
document goes into the URL's fragment — JSON with every number cut to a
millimetre, as UTF-8, in URL-safe base64 behind a `v1.` (`G3.holeLink` in
`custom.js`) — so nothing is hosted and nothing is sent to the server: the
fragment never leaves the browser. Whoever opens it plays the hole as a one-hole
course called "Shared hole", under the weather it was made with, and the editor
chip there becomes ✎ *Edit it*, which opens the same hole here. A hole of a
dozen pieces is a link of two kilobytes or so. It is held to the same checks as
a playtest, because a link is a hole handed to someone else; a mangled one is
turned away rather than half-built, and `tests.html` holds the round trip — a
name in any script, the millimetres, the rejection, and a pipe that survives.

Export writes the hole as a `build({ … })` literal in the file's own
vocabulary, ready to paste into a course array in `courses.js`; the paste box
reads one back, helpers and all, by evaluating it with `G3.authoring` in scope
and stubbing `build` to hand the object straight back. Load a hole, export it,
paste it back and export again: the two are the same text, which is the whole
test that nothing fell off in between.
