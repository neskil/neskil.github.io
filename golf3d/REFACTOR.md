# Rift Golf refactoring plan and progress

For an open-ended refactoring session, start with the first feasible open
item. For a specific assignment, keep that scope and check for overlap
below. Update the checkbox, handoff and evidence in the same commit as
each completed step. Keep completed rows for later sessions.

**Next up** — Measure how long the next tee takes to become playable on
a hardware GPU. Include the first six frames after the tee appears so a
delay moved out of the first frame is still counted. Without a phone,
isolate the remaining long frame when the picker opens. Record the first
paint separately from scrolling and compare software compositing costs
with time spent in JavaScript.

## Prompt for other sessions

```text
Please continue your current Rift Golf task. Check your working tree,
run git fetch origin master and read golf3d/REFACTOR.md before editing.
We’re reducing next-hole pauses on real courses while preserving the
look and shot physics. Shared terrain, putting grids and water can survive
a hole change. The cup, grid fade, camera and reflections still need to
follow the new hole.

If your work touches loading, courses or rendering, flag overlapping files
and explain what you’re changing and why. Preserve other sessions’ edits.
Check the affected behavior and record relevant results or remaining risks
in golf3d/REFACTOR.md with your commit. If your work is unrelated, stay on
your task. Don’t start a second copy of the refactor.
```

## Coordination notes

- **Shot-path grass pre-building & early LOD** — Touched `game.js`,
  `render-state.js`, `render.js`, `render-grass.js`, `render-rough.js`,
  `render-forest.js`, `render-roots.js`, `render-trees.js`, `render-bunkers.js`,
  and `shader-tests.html` (no changes to shared estate reuse, hole layouts,
  or shot physics). `planCamera` now passes the landing-to-stop polyline
  (`roll`, `landX`, `landZ`, `end`) via `R.restAt` on all long holes (both Home
  Turf and made-up Long courses, not just Home Turf). While a shot is in flight,
  `stepRough`, `stepForest`, and `stepRoots` pre-build cells along that corridor
  (hidden until in range and protected from `KEEP` eviction); `updateGrassBlades`
  pre-packs the 3D blade patch on made-up long holes too, starts growing earlier
  (`BLADE_SEEN` 7.2, `BLADE_NEAR` 3.0, faster ahead tracking), and no longer
  freezes when the ball stops under `highCam`; and `updateLOD`, `stepFarTurf`,
  and `packBunkers` promote grass shells, fine lawn ranges, unpacked far blocks,
  near bunkers, and the tree LOD corridor along the landing-to-stop path once
  the camera approaches within 65 units. Verified syntax on all edited scripts
  and ran a 390 px Chromium WebGL check on Sveg 1 (22 rough, 37 forest, 6 root
  cells pre-built while hidden far off; 22/22 path shells promoted, 0 far blocks
  merged; blades grew 0.07→0.98 under `highCam`) and Parkland 2 (5,441 blade
  tufts pre-packed at rest, zero errors). Full Sveg 1 warm-up screenshot timed
  out on SwiftShader; live hardware timings and full `shader-tests.html` are
  left to GitHub Actions CI.

- **Rift Golf course** — `courses.js` marks the six holes with `hole.rift`.
  `render-land.js` gives the sky dome an eclipse shader, builds the arches
  and registers the orbiting debris with the animation and scenery checks in `life.js`. The decks use
  their own palette and `life.js` skips the station props. Variable-speed sky portals preview
  at mid distance until the ball enters (`render-machines.js`).

- **Record Player LP look** — Touched `render-machines.js` only (`addRecord`,
  plus `recordLabelTexture` and `vinylMaterial`; no changes to loading,
  courses, shared terrain, or physics). Replaced the 9 sparse grey rings and
  flat pink label (which let the wood turntable pad show through) with an
  opaque jet-black vinyl disc using an anisotropic bow-tie microgroove shader
  (4 track bands, 3 smooth silent rills, mirror-smooth dead-wax with spiral
  run-out groove, outer lead-in bevel, shadow-receiving), a 512² sRGB printed
  vintage crimson-and-gold center label (`RIFT RECORDS`, `33⅓ RPM`, `SIDE A`,
  `STEREO`, tracklist, pressed stamper ring, gold spindle collar), and a
  brushed aluminum platter lip. Checked `turntable.mjs curio --hole 1` across
  `tee`, `hero`, `plan`, and `graze` views (0 geometry audit errors/warnings)
  and `check-holes.mjs curio:1` (`PASS`). Full `shader-tests.html` suite left
  to GitHub Actions CI.

- **Off the Wall slab & long-course green cutout** — `render-props.js` now
  draws `kind: 'slab'` walls (`addSlabWall`) with a flat cleaved sandstone
  striking face (procedural buff sedimentary texture + bump), a weathered
  canyon-rock back/crest (`R.surf.side`), and a rock plinth down to the canyon
  floor; `courses.js` adds a stepped rock ledge under `Off the Wall`'s safe
  bench (`hoodoo:4`). `shaders.js` moves the `turfBladeZone` shell cutout
  inside `#if defined( REAL_FLOOR ) || defined( LONG_FLOOR )` so made-up
  long-course greens (which never receive 3D blades from `bladePatch`, yet
  have `shellH = 0.01 > 0.005`) are no longer stripped of their upper grass
  shells inside the circular blade patch around the ball. No changes to
  loading, physics, or shared terrain reuse. Verified `turntable.mjs` on
  `hoodoo:4` (clean audit) and `check-holes.mjs hoodoo:4 parkland:2 sveg:1`.
- **Ghost ball shading** — `render-camera.js` shares a shaded rim between
  the hidden ball and Best Ball, with a fainter trail. No additional meshes
  or changes to loading or physics. Checked the Seaside 1 materials in a
  390 px Chromium WebGL fixture over pale and dark surfaces. Folded holes
  and moving shots on hardware remain unverified.

- **Textures, grass & wind pass** — Touched `textures.js`, `shaders.js`,
  `render-grass.js`, `render-trees.js`, `render-mist.js`, and `render.js`
  (no changes to loading, hole layout, shared terrain reuse, or physics).
  Upgraded `grassBump` to seamless wrapped directional blade strokes,
  `sandTexture`/`sandBump` to 512² with wind-drifted undulations and sharper
  rake troughs, and `woodTexture` to 256² staggered planks with a matching
  `woodBump`. Moved turf-shell wind sway from CPU chunk translation
  (`swayShells`) into `TURF_VS_BODY` as tangent-projected per-vertex
  travelling waves driven by `SWAY_U` and `DW.GUST`, fixed `DW.GUST`
  bearing alignment after `W.build` in `render.js` and `render-mist.js`,
  and wired `DW.GUST` travelling waves + 3D flutter into `BLADE_VS_NORMAL`,
  `finShader`, and tree sway (`addSway`/`addWorldSway`/`addLocalSway`), plus
  open-rough gust sheen on Home Turf and grazing-angle velvet sheen on turf
  shells. Aligned long-course fairway 3D blade normals/stripes with
  `LONG_FLOOR` so low raking sun (e.g. Whinstone Links) no longer produces
  dark sub-pixel speckles around the tee. Checked before/after stills on
  `whinstone:1`, `parkland:2`, `sveg:1`, and `seaside:1` (390 px and 540 px),
  verified 261 WebGL shader programs with zero console errors across
  High/Auto/Low with touch emulation, and checked `perf-budget.mjs --device
  android parkland:2 sveg:1` (within baseline). Not timed on a physical
  phone; full `shader-tests.html` suite left to GitHub Actions CI.

- **Rough close to the camera** — `shaders.js` keeps the tall rough fixed
  on made-up long holes. Both long styles keep the solid distant grass out of
  the blade patch. `render-grass.js` uses 12 triangles per tuft, down from 20.
  The same 3,800 tufts beside Parkland 2's fairway took 45,600 triangles
  instead of 76,000. `render-forest.js` picks its triangles once from local
  height and cover. On Sveg 1 the old grids disagreed by up to 0.06 units
  at sampled midpoints. In the High woods view 65 visible cells held 15,708
  triangles, between the old all-coarse 6,908 and all-fine 27,230. Distant
  woods can cost more. Checked 300 synthetic grids for area, winding and
  seams, plus 390 px software WebGL on Sveg 1 (Auto rough, High tee),
  with isolated turf views for Sveg 1 (High woods), Parkland 2 (Auto) and
  Hakone 6 (Low) after the full capture timed out. No device timings.
  Physics and shared ground reuse are unchanged.

- **Tabletop** — `bareInlays` cuts the grass around a turntable enclosing the cup. The deck supplies the cup opening.

- **Real course previews** — `game.js → cardPicture` lazy-loads a WebP
  from a dedicated still or the share render. Falsterbo now shows the
  clubhouse and the lighthouse. Checked both grids at 390 px and
  reproduced all 41 cards (470,000 bytes) with `--real --check`.
  At 390 px with the 3D frame paused, Everything and Long game showed
  all 41 cards. Scrolling and a forced flag fallback added no club
  requests beyond the quest's Vårdsberg preload. Selecting Tyresö Back 9
  fetched its ground. Regenerate with `bake-course-cards.mjs --real`.

- **Daylight and long-course grass (v1.587.0)** — Lights, fog, sky and grade
  now scale with `DW.sunBalance`, and three.js's shadow chunks carry the cloud
  shade (README → "A day has a bright side"). Fog colour comes from
  `DW.airTint` only. The blade patch now also stands on made-up long courses:
  about 90,000 to 110,000 more triangles in one draw there (Parkland 2: 364k to 475k),
  still under half of a real course, so the budget was saved. Real courses
  got no new geometry. Not timed on a phone or iPad.

- **The Tarn green** — `render-ground.js` now trims the ground under
  sculpted round greens with the existing bunker cut. Surveyed estates
  and shot physics are unchanged. All three spots in `shader-tests.html`
  failed before and passed after. Across 3,960 samples around the rim,
  ground intrusions fell from 71 to zero with no gaps. Checked overhead
  and putting views at 390 px, Alpine greens and the hole bot.

- **The Tarn** — Only Alpenglow Pass 4 changed in `courses.js`. It uses
  the existing multi-fairway mowing and one lake level for both landings.
  No changes to shared terrain, rendering or physics. The hole and green
  checks passed, as did the geometry audit at a 390 px tee view on Low.
  Varying the driver by ±3° and 92–108% power put 22 of 35 shots on the
  narrow strip and all 35 on the wide fairway (−8° and +20° from +z).
  The longer bot runs with simulated misses and the full contact sheet
  timed out.

- **Inside the Worlds** — Holes 7–9 use the existing long-game physics.
  Mill Meadow and Mara Crossing use baked terrain. The Mara samples the
  riverbed, so keep its water level in the bake. All three have been
  remixed since (README, "Remixed worlds").

- **World Tour** — Dry Dock has a split landing. Comet Tail replaces the
  book under a fresh scorecard. Old `popup` links resolve through `byId`.
  Keep the two wedge routes and the ice turn covered in the PORTALS tests.

- **Home Turf flagstick** — `render.js` seats the pin at the rendered cup
  floor and follows the lift from `physics.js` and `replay.js`. Keep the
  cup marker at the lip when moving the pin. No changes to terrain reuse.
  Checked pitch and ferrule contacts, tap-ins, replay, Sveg and Tyresö
  putting and a 390 px isolated cup view. Full-course capture timed out.

- **Near misses** — The director keeps the slow-motion timing separate from
  the optional cup view. See README, “The close-up at the cup”.

- **Worlds tee shots** — Default now plans the flight on long World Tour holes,
  including Inside the Worlds. See README, “The camera director”.

- **Draws and device limits, 2026-12-23** — See README, "Fewer draws, and
  each device its own limits". Draws a frame, before and after, from
  `tools/perf-budget.mjs` (main pass, without shadows): Sveg 1 364 to 232 on
  Android and 474 to 261 on iPad; Landeryd 5 349 to 267 and 577 to 481;
  Parkland 2 312 to 196 and 350 to 202. The fused clubs add about 6 MB of
  geometry on made-up courses. The sway test in `shader-tests.html` now
  counts batched crowns, which left `R.canopies`. Nothing is measured on a
  real device. Landeryd 5 on iPad and PC then went from 481 to 395 by leaving
  out buried water. What is left there is mostly turf and trees, in cells
  that are culled one by one. Then one mesh for crowns of all colours and
  larger ground cells: Landeryd Classic 1 559 to 486 on iPad, Åda 1 474 to
  437, Landeryd 5 411 to 374, with the same triangles. The tool now holds
  Auto's step and the seed, so two runs agree to 0.2%. Counts before that
  moved with how busy the machine was.

- **After v1.561.3, 2026-12-26** — Counted: the mini holes and part of the
  long ones against v1.556.2, and the new Inside the Worlds, Drottningholm and
  Knistad. The two clubs draw like the other real ones (267 to 358 on Android).
  Clouds, arcade towers, magnet strips and the hour cup's face were drawn a
  piece at a time and are fused; a magnet's arcs are drawn only while they
  crackle. Under the Leaning Stone (remixed since, v1.609.0): README, "A world can cost far more".
  The one putter's shadow is 2,000 triangles more than the old one's on every
  mini hole, which the new baseline takes in.
- **Bunkers and woods by distance, 2026-12-29** — the turf edge round the
  bunkers was 127,000 triangles on Båstad 7 (60 bunkers, most behind the
  camera), the finer crowns some 180,000 and 45,000 more in the sun's map. Now
  `packBunkers` (render-bunkers.js) packs the bunkers' index as the camera moves:
  those in view, and past 20 units every other point and no blades on the roll.
  The closed wood casts from `castWood`, fewer and larger cards. Merged still
  props have normals of a byte an axis and uvs of two. Android: Båstad 7 1,427k
  to 1,111k, shadow 542k to 462k; Landeryd 5 1,153k to 1,034k; Ashdown 2 512k to
  453k. Counts over the limit went from 52 to 26, and most of those are Cinder 4,
  which is a new hole (The Dragon) and has a new baseline. Still over: Båstad 7's
  geometry (up to 15%), and on a PC its triangles (11%) and Blossom 5's (32%).
  A buffer's usage is `THREE.DynamicDrawUsage`: `THREE.DynamicDraw` is undefined,
  the buffer is never made and the mesh silently draws nothing. Look at a bunker
  from three units off, not only from the tee.
- **Leaves on twigs, 2026-12-29** — Detailed trees and grass (README, "Leaves on
  twigs") draw 3 to 9% more triangles on the real courses, and 14% more shadow
  triangles and 9 MB more geometry on Ashdown 2, which has little to begin with.
  The baseline takes it in; the Simple setting is without it.
- **Ashdown 2 is longer, 2026-12-30** — 29 more units of hole for the balloon
  (README, "The balloon") are 45,000 triangles and some 20 draws; the balloon
  itself is 5,000 and four. The baseline for that hole takes it in.
- **Young pines are whole trees, 2026-12-29** — a pine under 1.7 units is a cone
  of boughs (`youngPine`), merged with the other crowns rather than instanced as
  a grown pine: up to 10 MB and some four draws on Sveg 1. The light conifer
  model was tried and shows a bare stem up close.
- **Fused machines and rooms, 2026-12-26** — v1.545 against v1.555.3 on
  Android settings: every mini and long hole and a sample of the real ones
  kept their mean number of draws, but Curio Hall, The Raft and Orbital 2 and
  3 had grown. `DW.fuse` and instanced marks (README, "Fewer draws…") took
  Curio 5 from 164 to 110 draws on Android and 228 to 110 on iPad, Cinder 4
  (its two loops were 148 boxes) from 293 to 126 and 309 to 142, Orbital 2
  from 197 to 123. Curio 5 and Cinder 4 are tracked now. The long holes stay
  at about 300: turf and trees in cells, as on the real courses.
- **Light shadow models, 2026-12-25** — The scenery of v1.532 to v1.541
  cost about 1% more on average over the real holes, on Android settings
  (Tyresö 3 most, 690k to 829k triangles). The heavy part was older: 720k
  triangles in the sun's map on Sveg 3 and Båstad 7, which no tracked hole
  showed. Both are tracked now. Android, sun's map: Båstad 7 722k to 481k,
  Sveg 3 721k to 560k, Landeryd 5 280k to 188k, Tyresö 2 474k to 368k, and
  its draws on Landeryd 5 79 to 44. The shadow-only meshes add up to 11 empty
  draws to the picture. Most of what is left on Sveg 3 is 1,841 pine crowns
  of 126 triangles. Nothing is measured on a real device.

- **Wide benches, 2026-12-30** — Redstone 2 drew 1,141k triangles on Android,
  far more than any other made-up long hole. A disc of ground is rings and
  sectors, and one 68 units long carried its rim's sectors in to the middle,
  five layers of turf deep. Now every second sector ends once the rest are
  within 0.45 of each other (`BENCH_CELL`, `discTerrainGeometry`): 725k, and
  49 to 32 MB. Redstone 1 and 4, Coral Keys 2 and Whinstone 5 lose 11 to 22%.
  Rough and fairway of made-up courses only; greens and real courses are as
  they were. Not timed on a phone.

- **Far turf in blocks, 2026-12-24** — All 351 real holes were counted on
  iPad settings: about 340 draws on average and some 40 holes over 450
  (rough: the last of them were counted with this change half in). Most of the heavy
  ones' draws were grass and ground cells far off. In blocks, iPad draws went
  Åda 7 631 to 516, Vidbynäs North 2 631 to 481, Umeå 6 607 to 513,
  Landeryd back 4 589 to 464, Halmstad 1 555 to 389. Android falls 8 to 24%
  on the same holes. It costs 13 to 19 MB of geometry there (6 to 8%) and up
  to 8% more triangles, because a block is culled as one. `ada:7` is now one
  of the tool's holes. Flags on neighbouring greens (about 14 draws) could
  still be instanced. Nothing is measured on a real device.

- **Pond motion, 2026-12-23** — `render.js` sets the prevailing wind on
  every hole build, including retained water. Keep the bearing fixed during
  gusts (see [water pace](README.md#the-water)). The capture schedule, target
  size and shared `waterEnvAt` are unchanged. Checked a 412 × 800 view of
  Vidbynäs South 1 with nearby terrain in Chromium/SwiftShader, with both
  water settings and no unlinked programs. Over half a second at 3.5 m/s
  the mean absolute RGB change in the water fell from 1.21 to 0.13 on a
  0–255 scale. This measures one stationary view. The single baked cube
  can still reflect different trees from the ones directly across a pond.

- **Follow-up to the six reworks** — Two failures in the v1.472.3 CI run
  are corrected in v1.472.5. See `RATINGS.md` for the review queue.
  Three Against Two keeps the 3:2 turntables, with enough margin for
  `render-grass.js → bareInlays` to show both. The straight-putt test and
  1,400 shots within 0.75° of the pin found no ace. A full-resolution sweep
  timed out. The coarse sweep found 27 aces in 18,000 shots. Crimson
  Bridge's shifted bunker passed the pad overlap, seam and height checks.
  Both passed targeted geometry and bot checks and the final tee and plan
  views had clean audits. Neither edit changes a first-hole preview.

- **Long game and Everything grids** — `js/game.js → cardPicture` loads
  [generated previews](#long-course-pictures) for made-up Long courses.
  Rerun `node golf3d/tools/bake-course-cards.mjs` after changing an opening
  hole, its theme or the map renderer. Keep live hole plans on the detail page.

- **Startup** — `index.html` keeps the optional live worlds in
  `#world-scripts`. Direct links to ordinary courses can now start without
  `G3.backdrop`. Keep `G3.loadBackdrop()` in `js/render.js → setPlace` for a
  later world and in `js/game.js → warmTour` for a later demo. The
  `g3-backdrop` event uses the current hole if the player has moved on.
  Future horizon work on real courses should account for the engine being
  absent. The real-course loading scene and its stage signals are unchanged.
- **Rendering and scenery** — In `js/render.js`, `buildHoleWater` retains
  meshes with `estateGround`. The v1.462.0 reflection point near the
  tee-to-cup line now comes from `reflectionPoint`. On a reused estate,
  `stepWaterEnv` schedules `bakeWaterEnv` one face per frame. See the
  [measurements](#staged-reflections) before changing the timing.
  Keep the per-hole refresh, mirrored ponds and Landeryd timber edges.
  The six cube faces grew from 128 to 256 pixels per side. That quadruples
  the pixel count; see [Pond reflections](#pond-reflections-v14620) for what
  that costs. The effect on a phone's first frame is still unmeasured.
- **Pond and scenery hand-off (v1.461.0 and v1.462.0)** — Every water material
  holds the one `R.waterEnvAt` vector, which `stepWaterEnv` writes in place.
  Keep that object or retained water mirrors the last
  hole's surroundings. `raw.pondY` and `raw.scenery.edging` are matched to
  `raw.ponds` by index, so that list must not be sorted or filtered.
  `scenery.build` runs per hole: it empties its fountain list, then adds the
  ones near the new hole. Anyone retaining scenery has to keep that list too.
- **Shadow map (2026-12-22)** — In `js/render.js`, `followSun` leads the ball
  towards the cup instead of along the camera, and `lights` starts the map
  further back on real courses. `inSunBox` now also tests depth, so casters
  past either end are not drawn. Sveg 1 at golden hour, seven headings:
  shadow pass 243–327 thousand triangles before, 282–299 after.
  `render-figure.js` draws the golfer's, ball's and near trees' own shade before the main
  draw. No measurable frame time on Sveg 1, Landeryd 1 or Halmstad 1
  (software WebGL). It turns the golfer's `castShadow` off there.
- **Long course looks (2026-12-22)** — `buildHole` calls `wetBanks` on the
  made-up long courses (it writes `pad.banks`), and `buildHoleWater` ends with
  one `shore-stones` mesh from `scenery.shoreStones`. Home Turf takes neither
  path, so estate reuse is untouched. Software WebGL, 390 × 702, median of ten
  frames and of three builds, master → this change: Ashdown 4 554 → 561 ms a
  frame and 119 → 136 a build, Burnside 370 → 375 and 160 → 161, Alpenglow 6
  523 → 521 and 141 → 157, Lyngvik 1 381 → 374 and 290 → 288. Scene triangles
  moved by under 1% (Redstone 2 and Hakone 3, with the longest shores, 3–4%).
  Not timed on a phone.
- **Weather on real courses (v1.473.0)** — `newRound` calls
  `weather.roll`, once a round, before `loadHole`. `pick` then returns the same
  object for every hole of it (`forReal` builds each once), which the ground
  reuse compares by identity: do not clone it per hole. Playing the same club
  again usually means a new sky and so one full build. Front to back nine keeps
  the sky. The rough shader has three more noise lookups. Software WebGL,
  390 × 700, Landeryd 1 from the rough, median of nine frames, three runs each:
  337, 298, 356 ms before and 342, 277, 363 after. Not timed on a phone.
- **Real outlines (2026-12-22)** — `physics.js → padRadius` has a third kind of
  outline, `wave.shape`: a table of radii, for real courses' greens, bunkers and
  tees. Anything that works out a disc's edge must call it, not compare with `r`
  or the oval. The pads are still discs with a box, so batching is unchanged;
  forward tees add up to 31 small pads to a club.
- **Courses and transitions** — `js/courses.js` shares pad and water arrays
  across real holes. Cloning them defeats reuse. When changing shared data,
  check Sveg and Landeryd 1 → 2 and a club switch for stale geometry.
- **Real courses picker** — Since v1.462.1 `js/game.js` → `loop` skips
  `R.frame` while the picker's page (`menuReal`) covers the world
  (`behindRealMap`). It draws again on a resize and as soon as a course is
  chosen, so `nextHole` and the score banner never meet it. Work queued
  inside `R.frame` waits while that page is open. The page no longer fetches
  or builds club grounds, so a first pick there starts with a cold ground.
  Software WebGL, 393 × 760, one run each: scrolling the page end to end
  fetched 13 club files with a worst frame of 4,294 ms before, and none
  with a worst frame of 26 ms after. The new page is also 44% shorter.
  The Long game and Everything tabs draw a real course's flag on its card
  (`flag.js` → `card`), so they fetch no grounds either. Long game tab with
  the 3D draw stubbed out: 13 files and a worst frame of 4,319 ms before,
  none and 514 ms after. The made-up long courses still built their plans
  at that point. See [the later change](#long-course-pictures).
- **Trip to a real course** — `js/game.js` → `takeCourse`, `shapeTrip` and the
  success branch of `fetchClub`, with `#tee-trip` in `index.html` and
  `style.css`. The load is now three painted steps (fetch the ground, lay out
  `course.holes`, `newRound`), which costs up to four extra animation frames
  on a first visit and two on a built course. `nextHole` and the scene build
  are untouched. If the scene build is ever split up, move `tripStep` calls
  into it so each prop lands with its own part.
- **Golfer celebrations** — `js/game.js` → `cheerFor` and the `endWait` line in
  `holeComplete` (never loading), plus `LAP.NEAR` and `HOLE_END.ACE` in
  `js/config.js`. Every hole played out on a real course now ends on the
  golfer (`lapNear`), not the lap round the cup, and an ace holds its score
  3.6 s longer, which is idle time before `nextHole`. Bottle and foam are in
  the golfer's `effects` mesh: built once, on first use, and no new program.
- **Profiling** — [`perf-profile.mjs`](tools/perf-profile.mjs) starts on
  Parkland 2 with demo and live worlds off. It calls `newRound` and a
  manual `frame` for Sveg 1 and 2. It does not exercise Landeryd or the
  score banner path. Keep those timings separate from actual play.

Keep course IDs, hole order, saved games, shot physics and visuals stable.
Keep the static site runnable without a build step. Follow
[project checks](CLAUDE.md#verification) and the [release steps](../CLAUDE.md#the-ship-loop).
Use [PLAN.md](PLAN.md) for gameplay work and [README.md](README.md) for the
current architecture.

## 1. Startup and course loading

- [x] **Dev map catalogue.** Reproduce opening Dev with only the club index
  loaded. List every hole from metadata, fetch terrain for the selected
  plan or game, and handle a failed download or a late response. Add a test
  that uses the loading order from the game. The main logic suite preloads
  the ground and misses this failure.
- [x] **Bunker generation.** Stop sampling a candidate depth once a point
  exceeds the slope limit. Compare the resulting pits, terrain and surface
  query counts on identical inputs. Check a real course as well.
- [x] **Long courses.** Extend the existing lazy course builder to the nine
  eagerly built long courses. Confirm the picker, scores and demo can count
  holes without building them. Measure initialization and first selection
  separately. Check geometry and bot play on representative holes.
- [x] **Real course transitions.** Profile successive holes at the same club.
  Reuse unchanged ground and grass while moving the cup and rebuilding
  hole-specific objects. Verify switching clubs, weather and quality, plus
  disposal of old geometry.
- [x] **Transition breakdown.** Time the green grid, life, water, scenery
  and shader warmup separately on Sveg and Landeryd. Verify switching away
  and back and disposal of the previous estate.
- [x] **Putting grid.** Retain the grid with the estate. Keep the metre
  lines through each green’s own flag, move the cup mask and reset the fade.
  Rebuild when a pin moves.
- [x] **Vegetation buffers.** Size each cell before expanding the props.
  Verify the resulting attributes against the previous renderer.
- [x] **Staged reflections.** Let a reused estate draw the tee before
  capturing its six new views. Check interrupted captures, tree visibility,
  turntable stills and retained water on Sveg and Landeryd.
- [ ] **Hardware timing.** On Sveg and Landeryd 1 → 2, measure from
  the score banner tap or automatic advance (`nextHole` in `js/game.js`)
  to the first frame accepting input. Report the intentional score hold
  separately. Split scene build, shader warmup, reflection capture and
  first draw without counting nested timers twice. Record the slowest
  frame through the end of the reflection fade. Record device, GPU,
  viewport, quality and repeated timings. Compare the same pond views
  before changing reflection quality.
- [x] **Landeryd water.** Split the water pass timing between shore geometry,
  bank dressing and material setup. Check which inputs are shared before
  retaining any more meshes. Verify water animation, quality changes and
  disposal when leaving the club.
- [x] **Optional downloads.** Measure script bytes and time to a playable
  hole on `index.html?course=seaside&hole=1` and a fresh `index.html`
  demo launch. Record the demo course and cache state. Investigate
  deferring optional code only where it helps. Keep live worlds enabled by default,
  prewarming for the Tour and the fallback for failed loads.
- [x] **Dev review list.** Reuse one ratings read per draw in the new
  To review list and its badge. Check that a new score retires an old one
  on the next draw without losing its history.
- [x] **Long course pictures.** Measure the worst scroll frame and number
  of courses built while scrolling the Long game and Everything tabs.
  Avoid building an entire course for a card. Check that the same picture
  appears and that selecting the course still builds the playable holes.
- [x] **Idle builds and input.** Keep the pointer timestamp independent
  of the real map's resize check. Hold idle course builds while browsing.
- [ ] **Picker latency.** Account for the remaining worst frame separately
  from thumbnail generation. Include first paint, font readiness, flag
  drawing, any remaining live plans, and GPU compositing.

## 2. Easier course editing

- [ ] Separate shared terrain builders from course definitions. Pilot one
  course in its own file, preserving classic script order in the game, tools,
  test pages and editor. Compare hole data and a rendered view before moving
  more courses in small groups.
- [ ] Centralize course lookup and registration. Replace the chained
  overrides of `courseById` one mode at a time. Test seeded Challenge,
  Showcase, World Tour, Forge, Endless and old save keys.

## 3. Smaller gameplay modules

- [ ] Extract one independent panel at a time from `game.js`, starting with
  the shop or Dev tools. Keep explicit open, close and cleanup functions.
  Test reopening, equipping, pointer cancellation and returning to play.
- [ ] Separate HUD updates and round transitions from input. Measure repeated
  lie queries while aiming and share results within a frame where safe.
  Check shot previews against strikes, replays and moving obstacles.
- [ ] Separate equipment definitions from bag interaction. Preserve saved
  equipment IDs and verify touch selection at phone width.

## 4. Rendering and frame time

- [ ] Record median and slow-frame times, draw calls and triangles on
  Ashdown 2, Blossom 5, a shared estate and a live world. Record device,
  quality, viewport and whether rendering uses a hardware GPU. Track memory
  across repeated hole changes.
- [x] Counts per device on nine holes: `node golf3d/tools/perf-budget.mjs`.
  Landeryd 5's shadow triangles on Android and iPhone were raised by hand to
  291k and 293k for the oaks' limbs and the moulded cart, and are back at 263k
  and 265k: the birch and pine stems in the sun's map are now three-sided
  (`render-trees.js → castStem`), 42 and 12 triangles instead of 92 and 30.
  That takes 10k off there, 16k off Mariestad 1 (which was 4k from its limit)
  and 23k off Tyresö 2. Landeryd 5 now stands at 281k of the 289k allowed.
  Since then nearly every tree and bush of a long hole casts from a light model
  (README, "Trees and bushes cast from models of their own").
  Timings on real hardware are still missing.
- [ ] Use those measurements to choose the next renderer improvement. For
  trees see [the existing detail proposal](PLAN.md#4-smaller-things-and-loose-ends).
  Compare the same camera views and timings before changing quality defaults.

## Evidence and handoff

The initial experiment on 2c6cb861 measured only evaluation of `courses.js`
in headless Chromium. Median time across three runs went from 1,878 ms to
112 ms when nine courses were deferred. Opening Ashdown then took about
543 ms. This shifts work to first use. Measure the current branch again
before drawing conclusions about launch time or phone frame rate.

### Bunker generation

Compared with 2300c5c3 in Node 24, calls to the exported `surfaceUnder`
during course initialization fell from 358,720 to 68,204 with the same
20 courses built. Building Sveg separately used 14,849 calls, down from
175,680. Hashes of serialized hole data matched for the nine long courses
and Sveg (63 holes, skipping repeated references and private cache fields).
`check-holes.mjs parkland:2 sveg:2` passed. Counts measure terrain work,
not frames per second.

### Deferred courses and Dev maps

On Node 24 the same startup probe now built 11 courses instead of 20.
Evaluating `courses.js` took 93 ms in one run, then 312 ms for the first
Ashdown selection. The 63 hole hashes still matched. Focused bot and
geometry checks passed on Ashdown 2, Blossom 5 and Tyresö 1.

Listing 402 maps (228 real holes), counting stars and pars, and drawing
a demo left all 38 deferred courses unopened. A phone-width Chromium check
aborted the Tyresö request, retried and closed the row before the response.
The closed row stayed unbuilt. Reopening drew the plan from the downloaded
ground. The logic suite now lists maps before loading real terrain, then
checks the cached entries against the playable holes.

### Real course transitions

On Sveg 1 → 2, the renderer used to rebuild 445 pads and their grass edges.
Those two steps took about 1.1 s of a 2.0 s scene build in a headless
Chromium sample at Low. The same transition reused those meshes and took
about 0.8 s in the isolated rendering harness, with the same 1,297,211
scene triangles. These are indicative CPU timings from different
harnesses, excluding shader warmup and presentation. A full-page timing
probe timed out on software WebGL.

Verified mesh identity and the new cup on Sveg 1 → 2 → 3 → 1. Checked
visible grass at the tee, cleanup on weather and course changes, and a
rendered view of Sveg 2. The shader suite now checks reuse on the turn from
Sveg 1 to 2. The old lawn is released when leaving the estate.

### Putting grid and vegetation

Sampled in headless Chromium with a 390 × 844 viewport, Low, clear weather
and SwiftShader. The harness loaded the shader test scripts, called
`buildHole(hole, course.theme, G3.weather.KINDS.clear, true)` in play
order and timed each section with `performance.now()`. Times below are
single samples in ms, before (42dbaaf5) and after. They exclude downloads,
shader warmup, drawing and UI. Timings vary with machine load.

| Transition | Scene build | Green grid | Life | Water | Scenery |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sveg 1 → 2 | 868 → 364 | 354 → <1 | 383 → 123 | 5 → 1 | 0 → 0 |
| Sveg 2 → 3 | 1,028 → 338 | 213 → <1 | 682 → 140 | 1 → 1 | 0 → 0 |
| Landeryd 1 → 2 | 852 → 674 | 314 → <1 | 51 → 23 | 180 → 214 | 9 → 11 |
| Landeryd 2 → 3 | 685 → 608 | 309 → 1 | 37 → 123 | 96 → 174 | 11 → 21 |

In a separate baseline run, awaiting `warmPrograms()` took 76 ms on
Sveg 2 and 46 ms on Landeryd 2. The first grid still costs a full build.
Each real grid vertex now carries two extra floats for the flag position.
Neighbouring greens used to shift their lines to match the active hole.
Their lines now stay fixed to their own pins.

Checked pin alignment and hidden state on Sveg 1–3, Landeryd 1–3 and back
to Sveg 1–2. Both previous grids were disposed. The slope check passed
25,312 steps. The full scene timed out during image capture after returning
to Sveg. Inspected the Sveg 2 overlay separately at 300 × 450 with no GL
errors. The shader suite now checks grid reuse and alignment on Sveg 2.

In an isolated Node 24 comparison of `G3.life.build`, hashes of geometry
attributes matched on Sveg 2 and 3, Landeryd 2 and Ashdown 2. The harness
stubbed grass height, inlay lift and the separate leaf instance renderer.
Sveg 3 alone had 1,053,450 vertices. Its forest floor now writes directly
to typed arrays, avoiding a temporary JS array per attribute and a copy.

### Landeryd water and river seams

Profiled again after 4e458e49 changed the ponds. Used the same Chromium
setup as the putting grid check. On Landeryd 1 → 2 and 2 → 3 the renderer
called `shoreSheet` 117 times per hole (137 and 113 ms). Bank dressing
took about 2 ms each, water material setup under 1 ms and batching 4–5 ms.
Now the water meshes and reed instances travel with the lawn. The same
water array, pads, walls, theme and weather are required. The new tee
still gets its own reflection. Scenery continues to own the horizon lake.

| Landeryd | Water setup before | Water setup after | Scene build before | Scene build after |
| --- | ---: | ---: | ---: | ---: |
| 1 → 2 | 148 ms | <1 ms | 771 ms | 596 ms |
| 2 → 3 | 122 ms | <1 ms | 624 ms | 467 ms |

Single CPU samples with warmup deferred. The first hole still constructs
all the water. Measure the six reflection views in `bakeWaterEnv` as part
of the first draw on hardware.

All 81,457 water surface vertices remain. Omitting unused whitewater data
and grouping by material reduced the surface meshes from 29 to 27.
Compared the old and new shaders' inputs in an isolated 320 × 470 river
view at (29.6, 216). The dark stripe at the tile join disappeared. Checked
the water clock, reflection refresh request, quality toggle, reed registration
and disposal after switching to Sveg. The harness skipped the full scene
draw and cubemap render. On Sveg, changing weather released the old ditch.
The shader suite now checks reuse and animation on Sveg 1 → 2.

### Pond reflections (v1.462.0)

**Software rendering only** (headless Chromium, SwiftShader, 390 × 700,
Landeryd 1, clear). One full capture of the six faces, ended by a pixel read,
from the same spot, two runs each:

| Face size | First run | Second run |
| --- | ---: | ---: |
| 128 | 2,602 ms (cold, discard) | 654 ms |
| 256 | 759 ms | 732 ms |

So the larger faces cost about 80 ms of some 730 here; most of the capture is
drawing the scene six times. If it has to be cheaper on a phone, draw less in
it (or fewer faces a frame) before giving up face size, which is what keeps the
trees in the water readable. A GPU may split this differently.

`scenery.build` with the edges, stones and fountains took 42–57 ms a hole on
Landeryd 1 to 3 (23,000 to 54,000 triangles, 17 to 19 meshes).

Linköping's paths, houses and offices (`town`, `scenery-town` meshes in chunks
of 64 units) add 4 to 8 draw calls and at most 5,000 triangles to a view from
the tee, shadows included: 157–393 calls and 0.5–1.7 M triangles in all
(counted in software rendering, four holes, eight directions each).

On Landeryd 1 → 2 through `buildHole` and `frame`, all three water materials
were kept, the capture ran again, and `envAt` moved from the pond by 1 to the
one by 2's green on every material. This skips the score banner, so it says
nothing about the pause a player sees.
### Staged reflections

The tee now draws with the sky reflection. Over the next six rendered
frames the game draws one 256 × 256 face at a time, culling trees and
other instances against that face. It then fades in the finished cube over
120 ms of game time. A new build discards a partial capture. Pausing the
render loop also pauses the capture. Cold builds and turntable stills keep
the immediate path. No changes to the golfer, menu, score timer or scenery.

On the same hole 2, compared the immediate path with the staged path after
switching from hole 1. These are single headless Chromium samples at Low,
clear, SwiftShader, 390 × 844 viewport. The harness timed the reflection
step with a blocking pixel read **after every face** and skipped main
draws during timing. These waits make the numbers much larger than the
single read in the v1.462.0 probe above. Compare within this table only.

| Course | Immediate capture | Staged total | Slowest staged face | Triangles across all faces |
| --- | ---: | ---: | ---: | ---: |
| Sveg | 7,927 ms | 2,712 ms | 1,140 ms | 4,986,943 → 2,249,891 |
| Landeryd | 3,771 ms | 2,326 ms | 735 ms | 4,695,764 → 2,976,695 |

Both first tee frames submitted zero cube faces. A single face can still
stall software rendering. The score banner and phone timings remain open.
Verified that a hole change after face zero restarts the capture, the new
cube stays hidden until complete and the final position matches immediate
capture. Sveg uses the same ditch on both holes. Landeryd changes ponds.
Inspected the two tees and the Landeryd 2 pond, including its timber edge,
fountain and reflections, at 300 × 450. The shader suite checks face order,
mipmap generation and the fade on Sveg 2.

The faces are now at least 50 ms apart (every third frame at 60 fps). Six in
a row was a visible stutter on the owner's iPad at the start of a hole.

`tuckSurround` keeps the last sweep of an estate's ground, and `scenery.js →
outline` the outer points of each pond, so neither is found again on the next
hole. Landeryd 4 → 5, single software samples at Low: `buildHole` 457 → 370 ms.
Stone, house and reed vertices hashed the same on Landeryd 1, 2, 5 and 7. What
is left is mostly `life.js`, the fringe and woods, bunker shade and warmup.

### Retained estate trees

`buildHoleWalls` in `js/render.js` now retains static estate walls and tree
meshes (`standing`, `pineLOD`, `birchLOD`, `canopies`, `cullChunks`, `instCull`)
with `estateGround` across holes on the same club, theme, weather and quality
(`lowQ`), and `bakeWaterEnv` also hides `R.grassBlades` and `R.greenGrid`
during reflection capture. Leaving the club, changing weather or toggling
Low ↔ Medium disposes the retained meshes cleanly with the old hole.

**Software rendering only** (headless Chromium, SwiftShader, 390 × 844, Low,
clear weather, isolated render harness):

- Verified `pineLOD` and `birchLOD` mesh identity on Sveg 1 → 2 and Landeryd
  1 → 2, disposal on Low → Medium quality switch and on Landeryd → Sveg club
  switch. The shader suite (`shader-tests.html`) now asserts pine LOD retention
  without disposal on Sveg 1 → 2 alongside the staged reflection checks.

### Optional downloads baseline before deferral

**Software rendering only** (headless Chromium, SwiftShader, 390 × 844, Low,
uncached local static server):

| Launch URL | Scripts | Script KB | Total KB | DCL | Playable (SwiftShader) | Demo course |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `index.html` (fresh demo) | 80 | 7,550 KB | 8,189 KB | 1,679 ms | 34.1 s | `seaside` (live off) |
| `index.html?course=seaside&hole=1` | 80 | 7,550 KB | 8,188 KB | 830 ms | 23.3 s | — (live off) |

The 58 classic/module tags in `index.html` total 6,316 KB raw (1,835 KB gzip),
plus 22 preloaded Portals r170 module files (~1,234 KB). Top mode-specific
candidates for the next pass: `tour-ground.js` (275 KB / 82 KB gz),
`forge-maps.js` + `forge.js` (118 KB / 37 KB gz), `endless.js` (77 KB / 23 KB gz),
`portal-worlds.js` (72 KB / 28 KB gz), `scenery.js` (48 KB / 14 KB gz),
`debug.js` (28 KB), `monitor.js` + `school.js` (29 KB), `audit.js` (20 KB),
`realmap.js` (18 KB).

### Live world downloads on demand

Measured against v1.471.2 on a local static server in headless Chromium
with SwiftShader, 390 × 700 touch viewport, default settings and a fresh
uncached context per launch. Counted unique local scripts requested by
DOMContentLoaded, excluding later prewarming. Gzip is an estimate from
compressing each file separately. Time runs from navigation until the
loader disappears with the first frame drawn and the game in `aim`.

| Launch | Scripts | Raw bytes | Gzip bytes | DOMContentLoaded | First frame |
| --- | ---: | ---: | ---: | ---: | ---: |
| Seaside 1 before | 80 | 7,738,977 | 2,233,165 | 1,704 ms | 13,016 ms |
| Seaside 1 after | 58 | 6,617,012 | 1,924,915 | 1,057 ms | 5,569 ms |
| Fresh demo after (Tidewater 6) | 80 | 7,738,977 | 2,233,165 | 1,169 ms | 13,840 ms |

The reliable saving on `?course=seaside&hole=1` is 22 files and the second
renderer at startup. One run per row cannot establish a speedup on a phone.
The earlier v1.463.3 comparison had the same request reduction but a smaller
timing difference (14.46 s to 12.15 s). The demo draws a random hole.

All five loader stages ran. Switching from Seaside to `world-table` loaded
one backdrop module and started building `breakfast-table`. With
`backdrop.mjs` blocked on a direct world link the first frame still reached
`aim` with stand-in scenery. The demo kept its early downloads. The page
tests check that the module and its full preload list stay in the template
behind the import map.

### Dev ratings after the v1.472.3 update

`js/game.js` passes one `forge.notes()` result through each `drawMaps` and
`syncForgeChip`. Keep the snapshot local to the draw. The standalone calls
in `js/forge.js` still read current ratings. The test in `tests.html` checks
an old snapshot alongside a fresh score.

At 390 × 844 in Chromium with the game loop stopped and 200 synthetic
ratings across a 402-entry catalogue, opening Dev read the ratings 468
times before and twice after (badge and list). Clicking To review again
read them 410 times before and once after. Four synchronous redraws took
36.6–44.7 ms before and 2.7–4.0 ms after. Both lists had 47 entries and
offered The Gateway next. Re-rating a stale hole removed it from a fresh
list while the earlier snapshot still showed it.

### Long course pictures

Against v1.472.3 with the review fix, Chromium at 390 × 844, fresh context
per tab, local server and external requests blocked. Stopped boot at
`warmPrograms`, hid the loader and opened the actual picker over Seaside.
Scrolled 120 CSS pixels per animation frame plus 36 settling frames.
One pass each. These timings exclude the game loop and idle preload.

| Tab | Long courses built | Slowest Long plan call | Whole pass | Worst frame |
| --- | ---: | ---: | ---: | ---: |
| Long game | 11 → 0 | 358 ms → none | 6,312 → 4,439 ms | 1,502 → 1,377 ms |
| Everything | 11 → 0 | 361 ms → none | 8,265 → 6,761 ms | 1,378 → 1,434 ms |

No preview requests before opening the picker. All 11 pictures loaded on
both tabs. The worst frame remains unexplained, and Everything still draws
other plans (Curio Hall took 153 ms). Opening Hakone built only Hakone,
showed six holes and started hole two in aim. Blocking Ashdown's image
drew the original canvas on demand. Real clubs keep their flags.

Inspected the phone grid, then increased the tee and flag markers for
the 2× images and checked all 11 at half size. The final WebPs total
130,852 bytes. `node golf3d/tools/bake-course-cards.mjs --check` reproduced
them in the same Chromium build. Changing the opening hole requires
regenerating its card. The first full build now falls on selecting that
course if it has not already been built.

### Idle builds and input

In `js/game.js`, two function-scoped declarations of `heldAt` shared one
variable. The normal frame path cleared the timestamp after a pointer
press, and the real map wrote a canvas size into it. A focused check on
the actual functions with a simulated clock reproduced a lost hold after
one frame at nine seconds. The pointer now owns `lastPointerAt` and the
map owns `heldCanvasSize`. The check passed across frames, a resize and
the four-second lost-release timeout. `startIdlePreload` also checks the
picker when the idle callback runs. A queued build stayed paused with the
picker showing and with a pointer down, then resumed on pointer cancel.
This guard covers speculative builds. Choosing a course still starts it.

### One layer on real greens and tees

- `R.surf.shells.green` and `.tee` hold a single closed layer on real courses
  (was several); fairway stripes and drifts changed in `shaders.js`
  (`REAL_FLOOR`) and in the matching near blades. Fewer transparent layers on
  every green. Frame time on a phone or an iPad is not measured.
- `tests.html` passes. The shader suite is left to CI: it is too heavy for the
  cloud session.
