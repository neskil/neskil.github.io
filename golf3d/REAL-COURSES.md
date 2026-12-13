# Real courses — how a real hole is copied into Rift Golf

The method behind **Home Turf** (README → "Home Turf"), written down so the next
course (Sveg 3–9, Tyresö, anything) starts from here. The owner (2026-12-11):
"Can you save the learnings how you did? I also want to expand the maps
further and might want to add Tyresö."

## 1. What to collect, best first

| Source | Gives | Notes |
| --- | --- | --- |
| **The owner's memory of playing it** | The ground: crests, pits, what is behind the green | Beats every data set. Sveg 1's big hill-then-drop, the pit left, the net by the green, the hedge and farmland behind all came from "I remember playing this map". Ask for it. |
| **Golf-app screenshot with the GPS line** | Scale and positions | Metres printed on the line ÷ its length in pixels = metres per pixel. Every bunker, tree line and track can then be measured. |
| **Owner-drawn arrows on Google Maps** | How holes join | Trust the arrow over a rotated screenshot: hole 2's direction was 18° from screenshots and 57° from the owner's arrow, and the arrow was right. |
| **The club's banguide** (`svegsgk.se/banan/banguide/hal-N/`) | Hand-drawn plan, tee/150 m/green photos, one line of text | Hole 1's page is `hal-1-2/`. Image file names are irregular; scrape the `<img>` tags. |
| **Scorecard** (GolfPass, Caddee, 1Golf) | Par, length, index | Listings disagree; prefer the club's own. |
| **Lantmäteriet Min Karta** (`minkarta.lantmateriet.se`) | Sub-meter aerial (`Flygbild`), **LiDAR bare-earth hillshade (`Terrängskuggning`)**, 5 m contours (`Karta`), plus exact **right-click `SWEREF 99 TM` (meters) & `Höjd` (`m ö.h.`)** | Free, no login, works for both Sveg (`6877100 472105`) and Tyresö (`6572400 684449`). Search by place name or SWEREF 99 TM (not POI names). Pixel-aligned Sveg layers are saved locally in `C:\ai\Sveg\lantmateriet_{karta,flygbild,terrangskuggning}.png` (never commit images to the repo). Beats 25 m EU-DEM and OSM for crests, pits, plateau greens, and bunkers. |
| **OpenStreetMap** | Hole lines, greens, bunkers, water — where mapped | `https://api.openstreetmap.org/api/0.6/map?bbox=W,S,E,N` (≤ 0.25 deg²). The Overpass mirror resets connections from the cloud box. Sveg (Byvallen) and Tyresö have only an outline. Credit "© OpenStreetMap contributors" if used. |
| **Elevation** (`api.opentopodata.org/v1/eudem25m?locations=lat,lon|…`) | Which way the property falls | ≤ 100 points per request, 25 m cells: too coarse for a crest on a hole. |
| **Owner's photos** | Look: tree kinds, mounds, buildings | Phone photos usually carry no GPS (of eight from Sveg only two did). Read EXIF with Python `-I` on a copy. |

The cloud environment "neskil.github.io" allows the hosts above
(overpass-api.de, api.opentopodata.org, api.openstreetmap.org, svegsgk.se,
caddee.se). A new club's site needs adding there (`update_environment`), and
the owner approves it.

## 2. Trace to coordinates

- Long-game scale: `LONG_M = 5.5` m per unit. A hole plays up +z, and **+x is the player's left**.
- Measure each feature off the picture as (u, v) metres: u along tee→flag, v to the right.
- Then `z = tee.z + u / 5.5` and `x = line − v / 5.5`.
- A second hole on the same ground keeps its own frame. Hole 2 is written in
  local coordinates, and `SVEG.at(lx, lz)` turns them into hole 1's
  frame: tee `T2`, heading `th`, with `dir = [−sin th, cos th]` and
  `right = [−cos th, −sin th]`. Only points move this way, so woods along a
  turned hole are strings of short ovals (`belt`), and the fence is stepped
  rectangles.

## 3. Build it (courses.js, `svegGround` is the template)

- **One memoised ground for the whole real course**, like Lyngvik: `calm: true`,
  `estate: { keeps, course }`, `lips()` once, each bunker's `.from`, a `pin` at
  every other cup, tee markers at every other tee, and `commons(..., { multi: true })`.
- Ground as `commons` rows with `sz` for climbs. Landforms go in with `shape`:
  `ridge` (it returns an **array**, so use `[mesa(..)].concat(ridge(..))`),
  `hill` (negative `a` makes a pit), `mesa` for a raised green.
- Greens: `inlay` + `sculptGreen` + `terrace`. Put the pin on the tier by the
  bunkers, or real holes play far too easy (flat Sveg greens: 2.83 on a par 4,
  three aces in twelve on the par 3).
- Real props so far: `net` (safety net), `hedge` (bush line) and `farmhouse`
  (falu red with white corners, `variant: 1` a barn, scaled 0.38 by its helper
  so it is house-sized at 5.5 m a unit), drawn in `render.addLyngProp`. A new
  kind must be added to `VALID_DECOR` in tests.html.
- **Look from the owner's photos:** `tree(x, z, { birch: true })` is a white
  stem under a light crown. `tree(x, z, { pine: true })` (and `forest(..., { pine: true })`)
  is a tall, bare-lower-trunk Scots pine (dark lower bark, warm reddish-orange upper
  bark, high airy crown) so neighbouring fairways show through the trunks.
  `tallhed` dressing (`life.js`) scatters bilberry scrub, pale reindeer lichen,
  purple heather, mossy granite boulders and cut stumps on the rough under pines.
  `estate.teeBox: 4` draws Svegs GK's yellow wooden bear-silhouette tee markers
  (`teeBox: 3` is a plain yellow ball). `flag.js` `motif: 'check'` draws Sveg's
  yellow-and-black checkered pin flag.
- Farmland or a road behind: end the fence there (out of bounds), and dress it
  with a `hedge`.

## 4. The rules that bit

- Every long hole needs **≥ 2.5 of relief**, even a flat real one. Add a bank
  in the rough rather than changing the hole.
- **Inlays must lie flush.** A tee on the flank of another hole's terraced green fails; move the tee a few units.
- **No tree's box may overlap a green's or bunker's box.** Give each green a `keep` clear radius of about 3.6.
- Tee furniture is placed automatically next to each tee, and never on a green
  (`standOn`). On a shared estate, another hole's green can be right behind the tee.
- `green-check.mjs` prints "cup off / flat 9.999!" for the *other* hole's green on a shared estate. That's expected; Lyngvik does it too.
- The tests hold the course count, the hole count and `openHoles` as numbers; a
  new hole bumps them. Every course needs a flag in `flag.js`.
- `courses.js` is one scope: prefix helpers (`svegHole`, `svegGround`).

## 5. Check and ship

`tests.html` (via `tools/run-tests.mjs golf3d`), `green-check.mjs sveg` / `tyreso`,
`par-check.mjs sveg`, `human-check.mjs sveg --rounds 16`, and the turntable
(`--views tee,plan,hero`). Then the ship loop in the root CLAUDE.md. Write each
hole's row in README → "Home Turf".

## Open

- **Svegs GK (`sveg`, growing to all 9 holes)**: Sveg 1–3 are built on `svegGround()`
  with the meadow-vs-pine-forest split, Falu-red clubhouse & barns, tall bare-trunk
  Scots pines over `tallhed` rough, bear tee markers and checkered flags. OSM's
  forest-clearing polygons (`Byvallen golfbana`, `62.0237° N, 14.4636° E`) show all
  9 fairway corridors cleanly:
  - **Sveg 1** (290 m, Par 4, HCP 17): Open meadow NNW over blind crest, 2 bunkers left. *(built)*
  - **Sveg 2** (115 m, Par 3, HCP 15): Mat tee, pine chute NE, OB left, 3 bunkers (1 front, 2 back), plateau green. *(built)*
  - **Sveg 3** (530 m, Par 5, HCP 3): Elevated NW bluff tee dropping over dip into S-curve double-dogleg (right then left) to far NE corner, 3 bunkers (1 left, 2 right). *(built)*
  - **Sveg 4** (315 m, Par 4, HCP 9): Straight WSW pine corridor below Hole 3, lone pine in middle of fairway at 150 m, plateau green.
  - **Sveg 5** (155 m, Par 3, HCP 13): Short ENE pine corridor below Hole 4, 1 bunker front-right.
  - **Sveg 6** (425 m, Par 5, HCP 11): Elevated W tee playing ENE between Hole 5 (left) and Hole 7 (right), 1 bunker left + 1 right.
  - **Sveg 7** (350 m, Par 4, HCP 1): Parallel to Hole 6 heading WSW, dogleg left into green with bridge + water ditch behind/left, no bunkers.
  - **Sveg 8** (290 m, Par 4, HCP 7): Narrow pine tee opening ENE, 1 prominent right bunker.
  - **Sveg 9** (345 m, Par 4, HCP 5): Finishing corridor SW back to the Falu-red clubhouse, 2 fairway bunkers left, lateral water hazard right at 100 m by birches.
  *(Local reference photos live outside the repo; never commit photos.)*
- **Tyresö Golf (`tyreso`, separate 6-hole course)**: confirmed as **Tyresö Golf** (Alec's Golf AB, Bäverbäcksvägen 14 — 18-hole par-64 parkland/woodland course along Fnyskbäcken; Tyresö GK plays the same course). The whole `1275 m × 409 m` (`76 × 236` units, `+z` = West, `+x` = South) estate (`tyresoGround`) is built on its own course from OpenStreetMap (`way 308114817` property outline, `Fnyskbäcken` stream & ditches), EU-DEM 25 m valley rim elevations, and Caddee (`caddee.se/klubb/tyreso-golf`, which hosts all 18 individual hole maps + yellow Tee-40 lengths). Hole 1 is detailed; add holes 2–6 one at a time onto `TYRESO` (and refine with owner screenshots/memory as needed). Note: keep `commons` z-cuts ~20–24 units apart on a long estate and split diagonal `burn()` reaches cleanly so `pond()` rims do not overlap (`water-spills`).
