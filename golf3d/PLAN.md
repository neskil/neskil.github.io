# Loft Links — open work, in order of impact

For engineering work see the [refactoring plan and progress log](REFACTOR.md).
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

## 0a. Quality over quantity — rework the holes we have (the owner, 2026-12-08)

"I think we have a quantity over quality issue right now with current maps.
Many of them are very similar or a bit unclear on being an actual challenge.
So rather than create new ones update existing for a while now." No new holes
or courses until the owner says otherwise (CLAUDE.md → Standing
instructions). The method is CLAUDE.md → "The worked example: Burnside's
burn". The work, in this order:

1. **RATINGS.md's polish queue, top open row first** — the owner's order.
2. **The ruled burns.** A burn laid as a straight bar across the fairway is
   the same hole on every course that has one: a carry at one distance and
   nothing else to decide. Each wants a line that bends through where the
   shots come down, so it asks a question off the tee *and* on the approach,
   as Burnside's does. Still straight (v1.359.0): The Cannon, The Whins,
   Bell Heather, The Waste, Redstone, The Perch, High Pasture (two),
   Knife Edge, Kindling, The Avenue, Switchback Ridge, Zeno's Bridge (two,
   mini), and the two `h.river` holes (The Ravine, Manor Home) — check each
   one's line before assuming.
3. **Holes whose neighbours share their challenge.** Look at a course's
   contact sheet (`turntable.mjs <course> --views plan`) and name each hole's
   challenge in one sentence; two the same means one changes.

4. **The landform pass** (the owner, v1.394.0–v1.395.0: "This kind of
   dynamic maps i want more of more variety!" and "think how you can apply it
   to many maps in an effective way without compromising quality"). One
   landform per hole, from CLAUDE.md → "Landform moves", put where the bot's
   shots finish, a different move from the hole either side. Two or three
   holes a round, each shipped with a before/after pair. Done: The Tarn
   (mesa green), The Sandhill (swale), The Avenue (hogback + amphitheatre),
   The Whins (crest + tee back), Mill Pond (dell green — the card did not
   move; a sunken green feeds approaches in, so pair it with a hazard next
   time), The Slide (table green behind the pond), The Punchbowl (a spur
   off the rim), Kindling (knoll), Twin Lakes (hogback), Twin Passes (swale
   short of the green — card unchanged: its approaches are never short).
   Next, in this order (open polish-queue rows first, then the courses with
   the flattest contact sheets):

   | Hole | Note | Move to try |
   | --- | --- | --- |
   | The Ait (`whinstone:4`) | too easy, short | a two-tier green on the island (`sculptGreen` + `terrace`), the pin on the small tier |
   | Crimson Bridge (`hakone:2`) | too easy, short | already all buttes — a false front on the mesa green instead |
   | Long Ling (`dunmore:4`) | green swallowed the ball | fix the visual first; then a turtleback (`crown`) green |
   | Two Brooks (`blossom:0`) | — | a crest or a knoll where the drive finishes |
   | Caldera Crossing (`hakone:1`) | — | amphitheatre green |
   | Switchback, The Hollow (`emberwood:2,3`) | — | whatever the landings say; not a dell (Mill Pond has it) |
   | Coral Keys (`keys`, all six) | no bunkers at all | dunes and side ridges; it is the flattest long course |

5. **Seen in screenshots, to fix** (the owner, v1.395.0: "take note of
   something looks off and add that to the todo"). Write each one here the
   moment a before/after or turntable shot shows it:
   - **The Avenue**: a hard diagonal mowing edge runs across the bank to
     the left of the green — the mow line should follow the contour there.
   - **The Ait** (`whinstone:4`), from short of the green: a flat grey band
     runs dead straight across the island's front, and a faint dotted line
     hangs over the water below it (seen 2026-12-22, there before that too).
   - (Not a fault: a dry-stone wall that "sinks" behind a new bank or
     plateau is hidden by it, not buried — `life.wall` seats every stone on
     the ground. Check from behind before chasing it.)
   - **The Sandhill**: the swale's far bank catches the light as a pale
     band from the landing — darker mow on its floor would read as a dip.
     (Its first, ruled-straight version looked like a road across the
     fairway; it is diagonal since v1.396.1.)
   - **The Sandhill, from the tee**: the tee box in the foreground is a
     pale, pock-marked disc that reads as a different material from the
     turf round it.

6. **Graphics & visual polish queue (from owner's Sveg screenshots, 2026-12-15)** — ship incrementally, one or two items per commit + merge to `master`, deleting each item as it lands:
   - **Sveg 1 green at Low quality.** The widespread pale streaks in the elevated approach came from using the close-up camera's 0.012 near plane. At the game's 0.1, only scattered flecks remain by the pin, also present before the feather. Keep the normal near plane for checks from (38, −3), 4.5 units up, looking toward (45, −3). Check the base material under the green shells if the remaining flecks are distracting in play.

Ship each rework the way Burnside shipped: owner's note honoured, one
feature asking two questions, both bots measured against master, screenshots
from where it is played.

---

## 0b. Real courses — Svegs GK & Tyresö Golf (the owner, 2026-12)

The owner's own exception to 0a: real Swedish courses, approximated on their own
shared estates (`REAL-COURSES.md` has the recipe and sources). Split into two
courses in v1.402.0 (`sveg` and `tyreso`).

### Primary map & elevation source: Lantmäteriet Min Karta (no login)

Use **`https://minkarta.lantmateriet.se/`** (far better than OSM or 25 m EU-DEM
for Swedish courses):
- **Saved local reference maps for Svegs GK** (pixel-aligned full 9-hole views
  at `100 m` scale, stored outside the repo — **never commit images to the
  repo**):
  - `C:\ai\Sveg\lantmateriet_flygbild.png` — sub-meter aerial orthophoto (all 9
    fairways, greens, bunkers, cart paths, clubhouse `121`, Byvallen farms,
    power-line cut).
  - `C:\ai\Sveg\lantmateriet_terrangskuggning.png` — bare-earth **LiDAR
    hillshade** stripping away tree canopy to show every crest, pit, NW bluff,
    valley drop, plateau green pad, bunker bowl, and ridge between holes.
  - `C:\ai\Sveg\lantmateriet_karta.png` — topographic map with 5 m contours,
    forest clearings, buildings, and power lines.
- **How to use Min Karta live (for detail on either estate)**:
  - Search by place name (`Byvallen`) or **SWEREF 99 TM** (`Nord Öst`) — POI
    names return 0 hits. Sveg: `6877100 472105`; Tyresö: `6572400 684449`.
  - Toggle `Flygbild`, `Terrängskuggning`, and `Karta` in the layer switcher.
  - **Right-click** any tee, crest, fairway landing, or green to read exact
    **`SWEREF 99 TM`** (direct meters!), `WGS84`, and **`Höjd` (`m ö.h.`)**
    for accurate verticality.

For a separate research session, use the [GPT-6.2 Sol fieldwork prompt](COURSE-FIELDWORK.md).
It includes a worked second-hole survey and a text-only handoff.

### Laser rebuild (v1.407.0)

Sveg and both Tyresö nines now use processed Lantmäteriet laser terrain.
Keep horizontal survey positions fixed. The owner chose 2.5× relief at
Sveg. Its first drive finishes close to the recorded 204 m. The tree list
excludes overhead wires, and canopy density drives the forest floor.
The old hand-built Sveg map is tagged golf3d-sveg-handbuilt.

See [the bake notes](REAL-COURSES.md#byvallen-svegs-gk) for the workflow.
For a field visit, verify the fourth trap at Sveg 3, trees around 150 m
on 4, the dry crossing on 7, and the creek beside Tyresö tees 4 and 10.
Check Tyresö 9 with the owner before changing its short par-4 challenge.

### Keep adding clubs — the standing session (the owner, v1.410.0)

The owner: "this can be our perpetual session where we just keep adding
maps, we should do a plan for that as well". So real courses are added as a
steady stream, cheapest first, and improved in place later. The number on a
course says how far it has been taken (REAL-COURSES.md → "7. Quality"):
**1** automated, **2** extra passes, **3** hand-curated. A club lands at 1
straight off the pipeline and climbs one pass at a time. It never waits for
3 to be seen.

**The pipeline (quality 1)**, per club, everything from data:

The pipeline is `tools/auto-course.mjs` (REAL-COURSES.md → "8. The course
pipeline" has the how). In short:

1. **Layout from OpenStreetMap.** `api.openstreetmap.org/api/0.6/map?bbox=`
   round the club's `leisure=golf_course` way (Overpass is refused from the
   cloud sessions). Many Swedish clubs are mapped hole by hole: Båstad has
   two eighteens with every `golf=hole` line (`ref`, `par`, `handicap`), 36
   greens, 76 tees, 148 bunkers, 41 fairways and seven water hazards. Take
   holes, tees, greens, fairways, bunkers, water and woods. A club with no
   `golf=hole` lines is not a pipeline club; it waits for a hand trace.
2. **Ground from Lantmäteriet's laser scan** (Laserdata Nedladdning, skog,
   COPC, CC BY 4.0). The tile list is the public index the owner pointed
   at (`github.com/johanapersson/nedladdaLaserdataV2`, `docs/data/rutor.json`,
   2.5 km tiles named by their SW corner in 100 m units). The files are on
   `dl1.lantmateriet.se`, which needs the owner's Geotorget login: a
   network secret on the "neskil.github.io" cloud environment, or a netrc
   entry on the owner's own computer, never in the repo (REAL-COURSES.md
   §8 has both). Tiles go in the scratchpad or `/tmp`, never the repo.
   Decode with `vendor/laz-perf` as `tools/bake-byvallen.mjs` does: ground
   returns to a height grid, canopy returns to trees.
3. **Bake** one `js/club-<id>.js` with the ground in the format of
   `tyreso-ground.js` (u16 height grid, holes, fairway discs, bunkers,
   water, trees), at a coarser grid than the hand-made two so the page does
   not grow by a megabyte a club. Frame: +z north, +x west (left when
   facing +z), SWEREF 99 TM metres ÷ `CONFIG.LONG_M`.
4. **Build** through one shared estate builder in `courses.js`, modelled on
   `tyresoGround` (memoised ground, `estate.real`, pins and tee markers at
   every other hole). A club is a data file and a `G3.REAL_CLUBS` entry,
   not new code.
5. **Check**: `tests.html` (every long-game rule holds on the automated
   holes; a hole that breaks one is dropped from the course, not bent by
   hand, and the drop is listed in the club's notes),
   `par-check.mjs`, a contact sheet, then ship with `quality: 1`.

**The queue**, first in line at the top. Spread over the map on purpose, so
Sveg stops being alone in the north and the south coast gets its links.
**A batch is a mix of places** (the owner, v1.411.2: "would be good with a
mix of places"): after the club the owner names, take clubs from regions
the map does not have yet before a second one from Skåne or Halland.

**The owner's own courses come first** (v1.411.2, from their round
history, most played first): Tyresö and Sveg (done), Omberg, Åda, Sand
Valley, Vidbynäs South and Äppelgården. They know these holes, so their
notes and photos can take a club to 2 or 3 sooner. **Sand Valley (Pasłęk,
Poland)** is the one outside Sweden: Lantmäteriet's scan and the map of
Sweden stop at the border, so it needs Poland's own open laser data (GUGiK)
and somewhere on the map to stand. It is a project of its own, after the
Swedish ones.

| Club | Region | Why | OSM | Status |
| --- | --- | --- | --- | --- |
| Båstads GK (Gamla, Nya) | Skåne | Sweden's classic heathland by the Bjäre peninsula | both eighteens, hole by hole | Gamla at 2 (v1.454.2); Nya later |
| Falsterbo GK | Skåne | links on the tip of the peninsula, lighthouse and sea | 18, hole by hole, tee lengths in the names | 2 (v1.451.0) |
| Halmstad GK (Tylösand) | Halland | often ranked Sweden's best, two eighteens | both eighteens | Norra at 1 (v1.411.2); Södra later |
| Äppelgårdens GK | Skåne | pay and play on the Bjäre peninsula by Båstad, the owner's ask (v1.411.2); a former course, disc golf since 2025 | outline and 3 ponds, no holes: traced from the 2019 course guide | **2**, traced from the 2020 photo (v1.456.0, REAL-COURSES.md) |
| Sönnertorps GK (the owner wrote Sönnerstorp) | Skåne | the owner's ask, after Äppelgården. 12 holes, par 72, Tommy Nordström 2001; Karpa Gada 198, Båstad (56.4225, 12.7728) | nothing in OSM; the club's course map and scorecard from sonnertorpgolf.se | **2**, everything retraced from the 2026 photo (v1.457.0, REAL-COURSES.md). The course has a new green and a new 8th since the card: redo 3, 8 and 9 from a newer one |
| Landeryds GK (Masters, Classic, Vesterby) | Östergötland | the owner's ask (2026-12-22), Linköping | Masters and Vesterby hole by hole; Classic only its ponds, traced from the photo | **All three at 2** (REAL-COURSES.md) |
| Linköpings GK | Östergötland | the owner's ask, the other Linköping courses | hole by hole | **2** |
| Vreta Kloster GK | Östergötland | the same | holes, greens and sand, no fairways: traced | **2** |
| Vårdsbergs GK | Östergötland | the same, nine holes | hole lines split at the doglegs: joined | **2** |
| Omberg Golf Resort | Östergötland | the owner has played it (5 rounds), Ödeshög by Lake Vättern; asked for again 2026-12-22 | 23 greens, 57 tees, 30 bunkers, 9 fairways, no hole lines: traced | **2** |
| Åda Golf & Country Club | Södermanland | the owner has played it (4 rounds), Trosa | check | next batch |
| Vidbynäs GK, South course | Stockholm (Nykvarn) | the owner has played it (4 rounds) | check | next batch |
| Göteborgs GK (Hovås) | Västra Götaland | the oldest club, rock and sea | check | next batch |
| Rättviks GK | Dalarna | by Lake Siljan, between Stockholm and Sveg | check | next batch |
| Kalmar GK | Småland | the east coast, south of Stockholm | check | next batch |
| Bro Hof Slott | Stockholm | the big modern parkland, Stadium course | check | |
| Östersund-Frösö GK | Jämtland | on Frösön in Storsjön, Sveg's neighbour to the north | check | |
| Umeå GK | Västerbotten | the north coast, so the top half has more than Sveg | check | |
| Flommens GK | Skåne | links beside Falsterbo, in the same download | 18, hole by hole | |
| Ljunghusens GK | Skåne | heath links next door to Falsterbo | check (the box needs to be smaller: the API refuses over 50,000 nodes) | |
| Visby GK | Gotland | cliff-top links on the Baltic | 3 hole lines only: a hand trace, not a pipeline club | |
| Björkliden Arctic GC | Lappland | the northernmost, above the Arctic Circle | outline only, no holes: a hand trace | |

**The aerial photo pass on every real course** (the owner, 2026-12-17,
once Ortofoto Nedladdning was on their account: "use this and do a pass on
existing real courses … as next step"). REAL-COURSES.md §8 → "Reading
Lantmäteriet's aerial photo" is the recipe; Sönnertorp was the first
(v1.427.0). One club per commit and version, in this order, biggest gain
first:

| Course | Today | What the photo should settle |
| --- | --- | --- |
| Äppelgårdens GK | 2 | done: everything retraced off the 2020-06-02 flight, the last with the course in play. The road and stone walls are still missing |
| Båstad Gamla | 2 | done: lined up with the 2026-04-23 photo, tees by the card. The mill, road and stone walls are still missing |
| Falsterbo | 2 | done: lined up with the 2026-04-22 photo, all fairways traced. The lighthouse, road and reed marsh are still missing |
| Halmstad Norra | 1, OSM | the same |
| Tyresö Front and Back 9 | 2 | done: everything retraced off the 2025-05-31 flight |
| Svegs GK | 3 | a check only: it was hand-tuned with the owner |

A pass that moves nothing still says so in the club's section, with the
flight it was checked against.

**Passes after that** (each one is a commit and a version):

- *To 2:* tees and greens against the club's guide and card lengths,
  water levels and banks, bunker shapes from the aerial, tree kinds, the
  first two shots of every hole measured with both bots.
- *To 3:* hole by hole with photos and the owner's own rounds, the way
  Sveg was done.

A pass to 2 or 3 needs the club's own pages: its course guide, scorecard,
hole photos and aerials. The cloud sessions' network refuses most of
those sites, which is why the owner moved this work to a local session on
their own computer after v1.411.2. A local session reaches them, and
REAL-COURSES.md §8 says how it gets the laser login.

**Page weight.** A club's ground is fetched when it is first played or its
plan is on screen (v1.435.0), so another club costs the page a few hundred
bytes in `js/clubs.js`. Run `node golf3d/tools/club-index.mjs` after a bake.

**Per round of this session**: take the rows marked "next" and "next
batch", run the pipeline on each, ship them at 1 together, set each row to
"1" and mark the next few, keeping the mix. A club whose OSM mapping has
no hole lines drops to a hand trace and the next row moves up. When the
owner names a club, it goes to the top.

### Home Turf feedback queue (the owner, v1.418–v1.422) — open items

The owner: "Remember all my feedback." Everything they have raised about
playing the real courses and not yet fixed, newest at the bottom. Strike an
item through with the version that fixed it; don't delete it. Gate every fix
on `G3.realHole` (golf3d/CLAUDE.md → "Things that will bite").

1. ~~**Effects are not scaled for life size.**~~ — v1.423.0: groundfx and
   sandfx draw at `GROUND_FX.REAL` (0.1) about the point on a real hole, the
   tracer fades in at `TRACER.REAL_NEAR`. Still at the old scale: the
   celebration (`celebrate.js`), left at 1.5 for now.
2. **The flyover draws shadows wrong** on a real course (the intro orbit,
   flyover.js / render.js shadow camera fit).
3. **The camera that lines up over the tee shot is bad** — the address
   framing / aim-line camera on the tee (owner: "the camera to align over
   the tee shot was bad").
4. ~~**Bunkers: grass grows over them and they have no proper depth yet.**~~
   — v1.423.0: 13 of Sveg's 18 dug (was 4), no grass or ground slab drawn
   over sand, sand drawn flush (REAL-COURSES.md → "The rules that bit").
5. ~~**Sveg's tee boxes are too big and the props too small**~~ — v1.423.0:
   11 m levelled tee (was 21 m), 9 m tee inlay, markers 6 m apart, bears
   0.7 m (were 0.41), cart/washer/bin life size (the cart was 9 m tall).
   Benches and signs (`svegpost`, the shelters) not yet measured.
6. ~~**Zoom and pinch to zoom look unrealistic**~~ — v1.423.0: the zoom walks
   the seat back at an even rate, 1 m to `REAL_ZOOM_M` (30 m); it used to
   jump to 80 m back and 35 m up. The lens was never zoomed. Check with the
   owner.
7. **The flag marker should be better** (the ≈ m pin tag and the flag
   itself). v1.423.0: on a real course the tag is a rangefinder (exact metres,
   ↑/↓ to the green) with a thread down to the hole when near. Ask the owner
   whether that is what they meant, or the flag itself.
8. ~~The flag distance tag comes up too early~~ — v1.422.0 waits for the
   camera to settle on a real course (render.js `camSettled`).
9. ~~**Weird rotation near the flag**~~ — v1.423.3. On Sveg 1 a 1.9 m
   miss spun at 207°/s and a 2.7 m miss lost the ball for 3.2 s. The follow
   seat now shares the view's turn limits from rollout through aim. At the
   defaults both putts stayed in frame at 30, 60 and 120 Hz, peaking at
   40°/s. A drag takes over from the current angle. Keep checking chips
   on narrow screens where part of the flight can still leave the frame.
10. **Black screen after a while** (v1.418.4, a lob from the rough; bunker lip,
    decor and the flag still drawn). Not reproduced headlessly: no leak, no
    context loss seen. Ask whether it follows switching apps or locking.
11. **Camera (in progress, the owner tunes it)**: since the director (README →
    "The camera director") one planned move per shot, no turn cap. Ask how it
    feels on a phone. Before it: the planned flight camera
    and the camera panel's Real courses section (README → "The dev camera
    panel"). The owner's sketch (v1.422.0) is what Ride the path implements:
    behind the ball along the path, facing down it, turning into a curve
    early, lens open in flight and closing at the landing.
12. ~~**Putting feels finicky and firm hits fail to register compared with
    Long Game.**~~ v1.423.4 scales the drop over the actual 150 mm opening
    and gives the putter finer aim taps, short drags and lateral swipe error.
    The flat 5 m centre-line window grew from 23% to 47% of putter power
    (Long Game 54%). Keep the 22 m range, short rolls, hard lip-outs and
    off-line misses. Recheck at both 60 and 120 Hz when tuning the cup.
    First published with Sönnertorps GK in v1.426.1.
    The v1.424.1 merge passed 1,554 putt checks over all 111 Home Turf holes.
13. ~~**The turn back to a missed putt is far too slow**~~ — v1.426.2:
    putts turn on `LONG_CAM.FLY.PUTT_TURN_MAX/ACC` (3 rad/s, 6 rad/s² in v1.426.2, 4.5 and 10 from v1.430.8 — and
    any Home Turf shot struck within `LONG_CAM.NEAR` of the cup, a chip
    included, turns back on them; a 180° took about 1.5 s, was 5 s), long shots keep the flight's caps.
14. ~~**No green read on real greens**~~ — v1.427.0: `GREEN_READ_REAL`
    scales the arrow lattice (one per ~6 m, was ~38 m). ~~**Short shots
    stop dead**~~ — `REAL_STOP_SPEED` (0.22 m/s, was 1.3 m/s).
    ~~**The bag clips into the ground**~~ — bag.js `inFront`:
    drawn ahead of the ground since v1.434.7 (it was hidden on a flat view).
15. ~~**Aim line too wide**~~ — v1.430.2: the putt/chip preview line is
    drawn at the ball's scale (was a 16 cm band under a 4 cm ball). The
    shared particle bursts (the cup's pop spread ~12 m, the strike puff,
    hard-bounce sparks) take `GROUND_FX.REAL`.
16. ~~**Replays almost never happen on a real course**~~ — v1.430.2: a real
    course replays a birdie or better and anything holed from 8 m
    (`REPLAY.REAL.LONG_M`), with a life-size cup seat and chase
    (`REPLAY.REAL`), and an eagle or better gets the celebration.
17. ~~**Too much chrome over the course on a phone**~~ — v1.430.2: see-through
    chips, pills, figures and flag tag, a lighter bar scrim and swipe lane,
    the tag 20 px over the stick (was 8). (Hiding the Map pill was tried and
    undone in v1.430.7: the phone row is a five-column grid, and Slope
    stretched into Map's slot.)
18. ~~**Short putts use too little of the swing.**~~ v1.430.3 gives the
    Home Turf putter a fixed curve across all holes. On a level green the
    flag sits at 25%, 36% and 60% of the full backswing for 1, 2 and 5 m.
    The distance ticks include the extra drag at low speed. Tap-ins can
    roll under half a metre. Full power and the other clubs are unchanged.
    Chromium swipes on Sveg 1 dropped from 30 cm, 1 m, 2 m and 5 m.

**Next: the rest of the real-course audit (2026-12-17).** Everything near
the ball that was sized for the long game's 12× ball has to be checked at
life size, gated on `G3.realHole`. Still at the long game's scale, worst
first:

- **Slow motion and a TV close-up at the cup, live** (the owner: "If you are
  close to the hole should it switch to a bit slowed down? If you sink it a TV
  camera close up. If you miss … see how it bounces around the hole or on the
  flag"). `REPLAY.REAL`'s cup seat and `replay.rate` are the parts to reuse
  for a live putt inside a few metres that can still drop.
- **The celebration** (`celebrate.js`): fireworks four or five units high are
  25 m over a real cup, and `replayDrop` frames them at `CELE_DIST_MIN` 4
  units (22 m). Scale both for a real hole.
- **Ball trails** (trails.js, the Pro Shop's): widths and lengths in long-game
  units; a trail is wider than the ball by far.
- **The preview's reach** (`LONG_PATH.RANGE` 1 unit ≈ 5.5 m, `SECONDS`): fine
  for a chip, short for a real putt's read. Ask the owner.
- **The ball's own marks**: the wake/rolling crumbs (`WAKE_STEP` 0.25 units =
  1.4 m), divot and pitch marks if any, the hit-ground ripple.
- **The pin lead** (game.js `syncPinTag`): the tag is clamped
  under the bar when the 2.15 m stick runs off the top of a close putt view;
  anchor it to the cloth or the cup there instead.
- **The second row on a phone** is now see-through; if it still covers too
  much, fold Follow and the view pill behind one toggle (the club pill stays).

## 0. Sculpted greens — Augusta-style (the owner's ask)

The owner: *"The widen green is like cheating. I want sculpted greens. Think Augusta style! Don't just do blanket circle enlargement. I want character and uniqueness. Start with one green, a short hole where the green matters, so you create an example for future work."*

The owner, next: *"See if you can improve of the template. Think about the tour. Big and undulated greens."*

### The template (`courses.js → sculptGreen`), and all six of Ashdown Park

1. **Big.** A tour green is a target with room to miss on it: 5.8–6.6 units
   across the long axis on Ashdown (they were 3.6–5.0), with the ring of
   mounds, the trees and the bunkers moved out to make the room — never the
   green shrunk to fit them. Organic outline with `coast(inlay(…), wild, seed, bays)`.
2. **Moving everywhere, in more than one shape.** Five contour shapes, all
   ordinary bumps in physics: `knob` (round rise; a < 0 a bowl), `spine`
   (a ridge along a line; a < 0 a swale or false front), `terrace` (a
   plateau, R its top and r its flank — middle off the green, flank across
   it: a tier), `crown` (broad low knob: a turtleback) and `backstop` (an arc:
   an amphitheatre's backstop). Use at least two per green.
3. **Seamless.** `sculptGreen(ground, green, bumps)` hands the bumps to the
   green and every pad they reach (ground *and* inlays, with a 3-unit margin
   because a mown edge wanders past its row's box). Lay the green, sculpt,
   then lay the bunkers.
4. **Readable.** Slopes of a tenth are under 1% of light, so the sculpted
   greens rendered as flat tables. Greens are now lit with their relief
   tripled (`render.js → RELIEF`, `shaders.js → RELIEF_VS_BODY`) — the
   light only, never the ball. `addTerrain` keeps `castShadow` off green
   inlays (self-shadow acne) and `addGreenGrid` samples a sculpted green at
   `ds = 0.36` so the slope lines hug every break.
5. **A flat pocket for the pin.** tests.html holds every cup to ground with
   no relief for `CUP_FLAT` (1.25) round it, collar included — the renderer
   cuts the hole out of a flat patch. A plane is fine; a contour is not. So
   the pin goes on a `terrace` top (raised: a crown; sunk, a < 0: a bowl
   with a flat floor), or on plain ground every contour stands `r + 1.25`
   clear of, and at least 1.25 inside the green's edge. Which is how tour
   pins are cut anyway: in the flat pockets between the movement.
6. **A foregreen** (the owner: "fore green is a concept as well"):
   fairway-height grass in front of the green, so a running approach feeds
   on and a ball rolled back off a false front stops on short grass. Where
   the fairway already runs up under the green (Ashdown's par 4s and 5) it
   is there; a green set in rough gets one as a `commons` row whose fairway
   runs on in under the front of the green — The Dell's and the island's —
   the way Lyngvik's are written. Not as a fairway inlay: two inlays may
   not overlap (tests.html, "no two pads fight for the same ground"), and a
   foregreen has to tuck under the green's edge or it leaves a sliver of
   rough between them.
7. **Measured.** `node golf3d/tools/green-check.mjs <course> [--hole N]`
   prints peak slope (and where), cup lie, the flat-pocket rule, rise and seam (and where) for
   every green, and exits 1 on a broken rule.

| Hole | Style | Size | Peak | Rise |
| --- | --- | --- | --- | --- |
| 1 Opening Drive | two-tier shelf; pin in a sunken pocket front-right | 6.0×5.0 | 0.134 | 0.50 |
| 2 Long Meadow | central spine; pin in the right-hand hollow | 6.2×5.0 | 0.133 | 0.32 |
| 3 The Elbow | amphitheatre bank back-left; pin front-right by the bunker | 5.8×4.6 | 0.128 | 0.36 |
| 4 Over the Water | turtleback island; pin on the flat crown | 4.6 round | 0.126 | 0.31 |
| 5 The Dell | three tiers (v1.366.0): low front, middle back-left, a small top tier back-right with the pin; false front; hollow behind | 9.0×7.6 | 0.133 | 0.74 |
| 6 Homeward | twin-knob saddle on the fall to the lake, bigger (v1.371.0) | 6.6×4.8 | 0.136 | 0.79 |

The human bot (`human-check.mjs parkland --rounds 12`): 17.8 against par 23, where the flat greens scored 17.7 — the bigger targets and the harder putts come out about even.

### Architectural repertoire (mix across each 6-hole course, no repeats back-to-back)

- **Two-tier shelf** (Augusta #9 / #12): elevated back terrace + lower front shelf with a sweeping diagonal step.
- **False front** (Augusta #9 / #14): proud upper plateau with a sloping front apron that rejects short approaches.
- **Amphitheatre / gathering bowl** (Augusta #16 Redbud): curved backstop bank behind/beside the pin feeding approaches toward the cup.
- **Central spine / ridge** (Augusta #10 / #18): oblique crest splitting the green into two distinct quadrants.
- **Twin-knob saddle** (Augusta #4 / #6): opposing corner mounds with a curving saddle valley for double-breaking S-putts.
- **Bunker-swept kidney** (Augusta #13 Azalea): concave bay tucked around a greenside bunker with a high shoulder sloping toward the trouble.
- **Subtle crown / turtleback** (Augusta #11 / Pinehurst #2): refined dome shedding missed approaches toward the fringe.

### Rules & guardrails (verify on every hole)

- **Peak slope ≤ 0.14** across the entire green (well inside `CONFIG.HOLD.green = 0.22`) so every putt holds cleanly.
- **Cup lie ≤ 0.075** around `(cup.x, cup.z)` so putts near the hole break cleanly without becoming unputtable cliffs.
- **Zero seam (`worstInlay ≤ 0.002`)**: every green-sculpt bump must be shared with all overlapping host pads (`sculptGreen`), and kept clear of water boxes and standing canyon/island rims (`stands` / `oob`).
- **Room around the green**: widen surrounding mounds/trees/bunkers intentionally per hole rather than shrinking a green to fit a tight ring; measure with `green-check.mjs`, `par-check.mjs`, `human-check.mjs`, and a close-up screenshot with green slope lines on.
- **Name clash**: `courses.js` is one scope, and it already has a `tier()` (a mini-golf pad) and a `bank()` (an angled wall) — that is why the plateau is `terrace` and the arc `backstop`. A helper that shadows another breaks every hole that called the old one (NaN heights, gates that never open); grep `function <name>` before adding one.

### Rollout checklist (hand-craft course by course)

- [x] **Ashdown Park (`parkland`)** — all six (table above).
- [ ] **Whinstone Links (`whinstone`)** — H1–H6 (links-style punchbowls, ridges, crowns).
- [ ] **Dunmore Heath (`dunmore`)** — H1–H6.
- [ ] **Redstone Canyon (`redstone`)** — H1–H6 (respect standing mesa rims).
- [ ] **Coral Keys (`keys`)** — H1–H6 (respect lagoon island rims).
- [ ] **Alpenglow Pass (`alpine`)** — H1–H6 (combine cleanly with existing mountain tilts).
- [ ] **Emberwood Vale (`emberwood`)** — H1–H6.
- [ ] **Blossom Brook (`blossom`)** — H1–H6.
- [ ] **Lyngvik Links (`lyngvik`)** — H1–H6 on the shared estate (`lyngGround`).
- [ ] **Hakone Peaks (`hakone`)** — H1–H6.

---

## 1. Holes the lab still flags

What the hole lab, the rest map and the turntable still show on the drawn
courses, worst first. Measure with `rest-map.mjs`, then `hole-lab.mjs` (README →
"The hole lab" has the bands: an opener 0.3–0.9%, a skill hole 0.1–0.3%, a
closer 0.05–0.15%), then look at it. CLAUDE.md → "Designing a hole" is the
standard: change the plan, not the pin.

- (Sea Legs and Cold Store ace over 1%, but they are openers and are meant to
  be generous.)
- **Every Way Up (`orbital`, v1.340.0) — looked at.** Turntable (plan, tee,
  hero): all six holes read, 0 audit errors. In the game at phone size a
  bot's real tee shot is followed through the folds on all six holes. The
  flat white/grey/wood frames the fold camera showed (a seat half way across
  a fold, a carried seat under the floor or hugging the deck) are fixed in
  v1.341.2: the carried seat is held 0.8 s once chosen, sits at least 1.2 up,
  is refused under the floor, and the way back is a cut. Measured by reading
  the canvas every frame of a shot (no flat frames on holes 1–6, repeated);
  not seen on a real phone, and only the bot's tee shot was driven, so a
  putt from mid-hole on Over the Hump or Giant Steps is untried.
  v1.345.2: with the ball resting high on Bulkhead's wall the seat behind
  it fell off the net's box, was left unfolded and drew the deck from
  behind the wall (the owner's phone). The camera now always folds; a grid
  of resting spots up the wall was photographed before and after.

## 1b. Lyngvik Links (v1.341.0) — what is left

The shared-ground course (README → "Lyngvik Links") shipped in v1.341.0;
v1.345.1 fixed multi-rect dressing (flowers, scrub and field walls), the
hole-centred intro flyover, and active-hole shadow frustum. What is left:

- **Phone frame rate & minimap check**: live headless checks show ~1.09–1.20M
  scene triangles with six holes of ground, trees and fescue drawn at once
  (twice Ashdown 2 / Blossom 5). Play it on a phone (`?course=lyngvik&hole=N`)
  to check real-device FPS and the minimap framing.
- **It may play a little easy.** With the wrong-green fix (v1.341.1) the
  bot with hands finishes every round and averages 17.8 against par 23
  (`human-check.mjs lyngvik --rounds 12`), 5.2 under — inside the long
  courses' range but further under than Blossom Brook's 4.5. Neighbours and
  Over the Top come out a stroke under on every card. If the owner finds it
  easy, lengthen those two first.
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

## 2c. A creek in play — the owner's ask (v1.358.0, first one v1.359.0)

The owner, on a hero shot of Burnside with the scenery creek round it (v1.358
look): "This looks brilliant. That should be part of maps design instead of
just being background decor." Today the creek (`render.js → addCreek`) is
past the stakes and never simulated, while in-play water is rectangles
(`hole.water`, drawn by `addWater`) or a baked grid (`w.grid`, `wetGrid`). A
winding burn across or along a fairway wants **one piece of data** — a
polyline and a width on the hole — read by `physics.waterAt` (distance to
the line < half-width, at the line's level) and drawn by the same ribbon,
shore and reeds `addCreek` already draws, with the drop on the near bank.
Then use it where a long hole's design wants a carry or a lay-up (lesson
10's "what is the challenge?"), not as paint.

**First one shipped, v1.359.0, without new physics**: `courses.burn` already
lays a winding chain of hollows and `pond` fills it to one level, so a burn in
play only lacked the creek's dressing. It has it now (README → "A burn in play
is dressed like the creek"), and Burnside's pool is a winding burn. What is
left: other holes whose water is a plain burn (Sandhill's and Ember Hill's
channels, Alpenglow's fords, the Ravine) taking a winding line and the
dressing; and a burn that falls along its length, which one level per water
cannot do — split it into reaches, one `pond` each.

## 3. Another biome

After the alpine one, for the long game or a mini course: black-sand volcanic
links, an autumn forest, a desert of dunes, or a course under floodlights at
night. Not asked for — wants the owner's yes.

---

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
  triangles on Ashdown 2 and Blossom 5 are the heaviest (and Lyngvik Links
  reaches ~1.09–1.20M with six shared holes).

- **What the ground overlays still leave out** (v1.321.0, v1.325.0:
  `render.js → addRailShade`, `addMoverShade`, `addWear`). Still walls,
  posts, curved rails, trunks and stones are in the baked shade; gates,
  blades and flippers carry a quad of their own; the tee and cup have a
  worn patch. Left out: windmill sails and turning dials (their shade
  would turn in a plane the quad cannot), decor, and the long game. The
  rounded rail profile (`railProfile`) covers plain still rails and bends,
  mitred where two meet (`railJoins`, v1.356.1); a mover, a mirror and the
  other wall kinds are still boxes, and two rails of different heights still
  meet as overlapping ends.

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
- **Low priority: the course goes nearly black in a stale tab** (the owner,
  2026-12-22: "this can happen when you open a 'stale' browser tab"). Seen on
  Android Chrome, on the first green of a nine-hole course: the ground, flag,
  club and bag are almost black, while the green's grid, the golfer, ball,
  flagpole and UI look normal. Not reproduced, cause unknown. A guess to test
  first: the browser drops the WebGL context of a background tab, and what is
  rendered once (the environment cubemap, the bag's PMREM, shadow maps) comes
  back empty. The game's own `js/` has no `webglcontextlost` or
  `webglcontextrestored` handler. To force it, call `loseContext()` then
  `restoreContext()` on `WEBGL_lose_context` and compare a frame before and
  after. Until then, reloading the page should clear it.

---

- **`tools/merge-master.mjs` leaves conflict markers on Windows.** Twice it
  printed "No conflicts left" while `index.html`, the other three pages and
  `config.js` still held `<<<<<<<` blocks that differed only in version
  strings (probably CRLF). Have it fail loudly if any marker remains, and
  settle CRLF blocks.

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
