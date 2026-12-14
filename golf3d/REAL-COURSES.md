# Real courses — how a real hole is copied into Rift Golf

The method behind **Home Turf** (README → "Home Turf"), written down so the next
course (Tyresö, for example) starts from here. The owner (2026-12-11):
"Can you save the learnings how you did? I also want to expand the maps
further and might want to add Tyresö."

## 1. What to collect, best first

| Source | Gives | Notes |
| --- | --- | --- |
| **The owner's memory of playing it** | Crests, hollows, what is behind a green | Check current details against playing notes. At Sveg the property net is beside the second tee. The first green has a hollow and a hedge. |
| **Golf-app screenshot with the GPS line** | Scale and positions | Metres printed on the line ÷ its length in pixels = metres per pixel. Every bunker, tree line and track can then be measured. |
| **Owner-drawn arrows on Google Maps** | How holes join | Trust the arrow over a rotated screenshot: hole 2's direction was 18° from screenshots and 57° from the owner's arrow, and the arrow was right. |
| **The club's banguide** (`svegsgk.se/banan/banguide/hal-N/`) | Hand-drawn plan, tee/150 m/green photos, one line of text | Hole 1's page is `hal-1-2/`. Image file names are irregular; scrape the `<img>` tags. |
| **Scorecard** (GolfPass, Caddee, 1Golf) | Par, length, index | Listings disagree; prefer the club's own. |
| **Lantmäteriet Min Karta** (`minkarta.lantmateriet.se`) | Sub-meter aerial (`Flygbild`), **LiDAR bare-earth hillshade (`Terrängskuggning`)**, 5 m contours (`Karta`), plus exact **right-click `SWEREF 99 TM` (meters) & `Höjd` (`m ö.h.`)** | Free, no login, works for both Sveg (`6877100 472105`) and Tyresö (`6572400 684449`). Search by place name or SWEREF 99 TM (not POI names). Pixel-aligned Sveg layers are saved locally in `C:\ai\Sveg\lantmateriet_{karta,flygbild,terrangskuggning}.png` (never commit images to the repo). Beats 25 m EU-DEM and OSM for crests, pits, plateau greens, and bunkers. |
| **Sentinel-2 satellite** (`sentinel-cogs.s3.us-west-2.amazonaws.com`, public, reachable from the cloud box) | Routing check: fairway corridors, irrigated greens and the clubhouse, at 10 m | The one aerial source a cloud session can fetch for itself. Use it when Min Karta is out of reach. List scenes with `?list-type=2&prefix=sentinel-s2-l2a-cogs/<zone>/<band>/<square>/<yyyy>/<m>/` (Sveg is `33/V/VJ`). Pick a summer scene with low `eo:cloud_cover` in its JSON. Read a window of `TCI.tif` or `B08.tif` with `pip install rasterio`, `CURL_CA_BUNDLE=/root/.ccr/ca-bundle.crt` and `/vsicurl/`. A median of four scenes removes noise. In near-infrared (`B08`) the mown corridors are bright against pine. Irrigated greens show as bright green in the true-colour `TCI`. Too coarse for bunkers, crests or exact green outlines. Traced from it on 2026-12-14, Sveg's nine came within about 40 m of the Min Karta build, except the 7th green. Keep the imagery out of the repo. |
| **OpenStreetMap** | Hole lines, greens, bunkers, water — where mapped | `https://api.openstreetmap.org/api/0.6/map?bbox=W,S,E,N` (≤ 0.25 deg²). The Overpass mirror resets connections from the cloud box. Byvallen has a course outline and detailed forest edges. Credit "© OpenStreetMap contributors" if used. |
| **Lantmäteriet Markhöjdmodell** (1 m bare-earth grid, the data behind `Terrängskuggning`) | Real heights for every knoll, kettle and bank | CC BY 4.0, free, but the download needs a login. The STAC catalogue `api.lantmateriet.se/stac-hojd/v1` (collection `dtm-cog`) can be searched anonymously. The data assets on `dl1.lantmateriet.se` return 401 until "Markhöjdmodell Nedladdning" is ordered on Geotorget and access is granted. Then a private user signs in with the Geotorget username and password (Lantmäteriet's own download guide). Byvallen is all in tile `m687_47.tif` (`…/hojd/data/grid/mhm/68_4/`), a 10 × 10 km float32 COG in SWEREF 99 TM + RH 2000. The owner downloads it, and it is kept outside the repo. |
| **Elevation** (`api.opentopodata.org/v1/eudem25m?locations=lat,lon|…`) | Which way the property falls | ≤ 100 points per request, 25 m cells: too coarse for a crest on a hole. |
| **Owner's photos** | Look: tree kinds, mounds, buildings | Many of the Sveg originals have GPS. Read EXIF in place and keep all photos and screenshots outside the repository. |

The cloud environment "neskil.github.io" allows the hosts above
(overpass-api.de, api.opentopodata.org, api.openstreetmap.org, svegsgk.se,
caddee.se). A new club's site needs adding there (`update_environment`), and
the owner approves it.

Use the [fieldwork prompt and measured example](COURSE-FIELDWORK.md) to
hand off one survey at a time. Compare the 50 m aerial and bare-earth
views at the same zoom. Record heights separately from plan distances.

## 2. Trace to coordinates

- Long-game scale: `LONG_M = 5.5` m per unit. A hole plays up +z, and **+x is the player's left**.
- Measure each feature off the picture as (u, v) metres: u along tee→flag, v to the right.
- Then `z = tee.z + u / 5.5` and `x = line − v / 5.5`.
- For a shared estate, choose axes along the main fairways. At Sveg,
  +z points ENE and +x points NNW, up the first meadow. Use the first
  tee at (3, 0) as the local origin. For east and north displacements in
  metres from there, x ≈ 3 + (0.94 N − 0.342 E) / 5.5 and
  z ≈ (0.94 E + 0.342 N) / 5.5. Hole 2 turns about 60° right.
  Fitted to the surveyed second tee and green (COURSE-FIELDWORK.md), the
  first tee is about N 6876740, E 471867. On that frame the second hole's
  mats, net and green fit, but the built first green sits about 25 m east
  of the one on the Terrängskuggning. Check anything placed beside that
  green against both.
- The nine Golf Pad screens rotate separately. Use shot endpoints and
  intermediate landing marks to estimate the scale, then align each hole
  with the gaps between the trees. Check the walk to the next tee against
  photo locations. A reported shot distance can include a bend. A scorecard
  length can differ from a straight shot to an offset pin.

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
  (`teeBox: 3` is a plain yellow ball). The second tee has a `teemat` on a raised flat top, with a short net protecting the neighbouring property on the left. `flag.js` `motif: 'check'` draws Sveg's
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
- `green-check.mjs` checks the active green of each shared-ground hole
  against its own pin. It also checks the number of greens and cup matches.
- Leave the camera a clear strip behind each tee. Check the net, marker
  orientation, mat and any other hole's furniture from the actual tee view.
- Keep the course and hole counts and the `openHoles` floor in sync. Every course needs a flag in `flag.js`.
- `courses.js` is one scope: prefix helpers (`svegHole`, `svegGround`).

## 5. Check and ship

`tests.html` (via `tools/run-tests.mjs golf3d`), `green-check.mjs sveg` / `tyreso`,
`par-check.mjs sveg`, `human-check.mjs sveg --rounds 16`, and the turntable
(`--views tee,plan,hero`). Then the ship loop in the root CLAUDE.md. Write each
hole's row in README → "Home Turf".

## Byvallen, Svegs GK

All nine share `svegGround()`. See [the hole table](README.md#home-turf-real-holes-v13990).
The routing uses the [Byvallen boundary](https://www.openstreetmap.org/way/181275873)
and [forest edge](https://www.openstreetmap.org/way/574473136)
([© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)),
the club banguide, the owner's nine Golf Pad screens, geotagged views and
playing notes. The cut widths, slopes, extended greens and bunker rims
are approximations. No imagery is distributed.

Earlier [Min Karta](https://minkarta.lantmateriet.se/) spot checks put
the first tee near 368 m above sea level, the dip at 366 and the crest
at 370. The second tee read about 367, its green 370 and the third tee
369. The third dropped to 353 and returned to 357. The fourth green
read 358, the fifth 364 and the remaining greens about 358–359. A metre
of variation is common between picks on a tee bank or a sloping green.

The survey measured the distance along the line from the yellow tee to
the green centre. Offsets are positive on the player's left. Compare the
centre of each sand inlay with its own hole's line (`sand.from` identifies
the tee). A bunker on the left edge of a curving fairway can still be
right of the straight line, as on 9. The elevations below are relative
to each tee. These are hand-shaped contours, pending a bare-earth model.

- **1** drops 3 m in the swale at 85–105 m, climbs to +1 m at 143 m
  and returns to −3 m at the green surround. The pin sits on a raised
  tier. The birches and red farms line the left. Keep the owner's marked
  hollow inside the bush line beyond the bunkers. The surveyed lateral
  offset of 24 m would put the hollow in the enlarged bunker complex.
  There is no net here.
- **2** has the estate's only net, a 7.5 m run on two timber posts about
  10 m high. Both mats sit on a bank roughly 29 m long. The red mat
  16 m forward is scenery. The green centre is 109 m away, the pin about
  115 m and 3 m uphill. The birch on the right knoll marks the shoulder
  beyond the 13 m pine gap. The rear traps sit further back to clear the
  enlarged green.
- **3** drops about 11 m in the first 70 m and 15 m by the outer bend.
  Keep both pairs of sand traps, including the small back-left oval in
  the 2023 aerial. Its present-day condition is uncertain.
- **4** keeps the solitary pine at 150 m. After the dip at 240–268 m
  the plateau falls about 2.5 m from left to right. The gentler slope
  keeps the green playable and the cup flat.
- **5** climbs in stages after a shallow dip, reaching +8 m at the pin.
- **6** drops about 10–11 m onto a fairway that bows 40 m left. The
  diagonal traps are at 399 m and 432 m. Keep the centre open at 100 m
  until the two lone pines on 4 and 6 can be checked in person.
- **7** bends about 57 m right of the chord before turning left through
  a 20 m opening by the cabin. The ditch is dry. Keep the plank crossing
  in its existing position until its side can be confirmed. The tee and
  enlarged green are about 11 and 16 m from the traced positions.
- **8** opens through a narrow 60 m chute onto level ground. Follow the
  left bow to three traps at 250, 261 and 279 m and one back right at 292 m.
- **9** passes two left-side traps at 183 and 200 m. The estate's only
  water, birches and plank crossing sit on the right about 46 m short
  of the green. Look straight beyond the flag for the red clubhouse
  about 8 m up the bank.

Keep `LONG_M` unchanged. Sveg uses driver power 22.3 and
`estate.overdrawGain` retains a fifth of the extra power past full on
lofted clubs. At 7.5° right the first-hole replay in `tests.html` lands
about 5 m short of the crest at 90%. A full drive carries about 168 m
and finishes near the recorded 204 m. Putts and other courses retain
their usual power. `estate.noRakes` suppresses rakes throughout Sveg.

## Open

- **Tyresö Golf (`tyreso`, separate 6-hole course)**: confirmed as **Tyresö Golf** (Alec's Golf AB, Bäverbäcksvägen 14 — 18-hole par-64 parkland/woodland course along Fnyskbäcken; Tyresö GK plays the same course). The whole `1275 m × 409 m` (`76 × 236` units, `+z` = West, `+x` = South) estate (`tyresoGround`) is built on its own course from OpenStreetMap (`way 308114817` property outline, `Fnyskbäcken` stream & ditches), EU-DEM 25 m valley rim elevations, and Caddee (`caddee.se/klubb/tyreso-golf`, which hosts all 18 individual hole maps + yellow Tee-40 lengths). Hole 1 is detailed; add holes 2–6 one at a time onto `TYRESO` (and refine with owner screenshots/memory as needed). Note: keep `commons` z-cuts ~20–24 units apart on a long estate and split diagonal `burn()` reaches cleanly so `pond()` rims do not overlap (`water-spills`).
