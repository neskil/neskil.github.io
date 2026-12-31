# Real courses — how a real hole is copied into Rift Golf

The method behind **Home Turf** (README → "Home Turf"), written down so the next
course starts from here. The owner (2026-12-11):
"Can you save the learnings how you did? I also want to expand the maps
further and might want to add Tyresö."

For a scanned estate, use [LASER-COURSES.md](LASER-COURSES.md) to
combine ground returns, aerials, photographs and hole guides. It includes
a worked survey and a read-only tool for new holes.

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
- For a shared estate, choose one frame for every hole. At Sveg,
  +x runs from tee 1 to green 1, and +z points right looking up that hole.
  For north and east offsets in metres from N 6876750, E 471859, use
  x ≈ 3 + (0.9251 N − 0.3799 E) / 5.5 and z ≈ (0.3799 N + 0.9251 E) / 5.5.
  Use the exact rotation in the baker for placement. The old hand-built
  green's 25 m offset no longer applies.
- The nine Golf Pad screens rotate separately. Use shot endpoints and
  intermediate landing marks to estimate the scale, then align each hole
  with the gaps between the trees. Check the walk to the next tee against
  photo locations. A reported shot distance can include a bend. A scorecard
  length can differ from a straight shot to an offset pin.

## 3. Build it (courses.js, `svegGround` is the template)

- **One memoised ground for the whole real course**, like Lyngvik: `calm: true`,
  `estate: { keeps, course }`, `lips()` once, each bunker's `.from`, a `pin` at
  every other cup, tee markers at every other tee. Use tiled rough and grid-backed inlays for scans.
- For a hand-built estate, use `commons` rows with `sz` for climbs. Landforms go in with `shape`:
  `ridge` (it returns an **array**, so use `[mesa(..)].concat(ridge(..))`),
  `hill` (negative `a` makes a pit), `mesa` for a raised green.
- Greens: `inlay` + `sculptGreen` + `terrace`. Put the pin on the tier by the
  bunkers, or real holes play far too easy (flat Sveg greens: 2.83 on a par 4,
  three aces in twelve on the par 3).
- Sveg's farm left of hole 1 is in the scenery, not `decor`: `land.houses` in
  tools/traces/sveg.json names a look (`svegbarn`, `svegfarm`, `svegshed`) in
  scenery-props.js, and tools/bake-sveg.mjs lays it. The barn is off the club's
  photographs of the hole and the aerial: 16 by 9 m, grey upright boards, a
  patched tin roof, and a shed open towards the course at its near end.
- Real props so far: `net` (safety net), `hedge` (bush line) and `farmhouse`
  (falu red with white corners, `variant: 1` a barn, scaled 0.38 by its helper
  so it is house-sized at 5.5 m a unit), drawn in `render.addLyngProp`. A new
  kind must be added to `VALID_DECOR` in tests.html.
- **Look from the owner's photos:** `tree(x, z, { birch: true })` is a white
  stem under a light crown. `tree(x, z, { pine: true })` (and `forest(..., { pine: true })`)
  is a tall, bare-lower-trunk Scots pine (dark lower bark, warm reddish-orange upper
  bark, high airy crown) so neighbouring fairways show through the trunks.
  A course of mostly pine and spruce gets a forest floor by its line in `COURSES`
  (`render-forest.js`; README, "A pine wood has a floor"). The `tallhed`
  dressing (`life.js`) is a low bush by each pine.
  `estate.teeBox: 4` draws Svegs GK's yellow wooden bear-silhouette tee markers
  (`teeBox: 3` is a plain yellow ball, which the pipeline's clubs have: they are built from the cards' yellow tees). The second tee has a `teemat` on a raised flat top, with two short nets protecting the neighbouring property on the left. `flag.js` `motif: 'check'` draws Sveg's
  yellow-and-black checkered pin flag.
- Farmland or a road behind: end the fence there (out of bounds), and dress it
  with a `hedge`.

## 4. The rules that bit

- Every long hole needs **≥ 2.5 of relief**, even a flat real one. Add a bank
  in the rough rather than changing the hole.
- **Inlays must lie flush.** Keep surveyed anchors fixed and fit their aprons to the space available.
- **No tree's box may overlap a green's or bunker's box.** Give each green a `keep` clear radius of about 3.6.
- Tee furniture is placed automatically next to each tee, and never on a green
  (`standOn`). On a shared estate, another hole's green can be right behind the tee.
- `green-check.mjs` checks the active green of each shared-ground hole
  against its own pin. It also checks the number of greens and cup matches.
- Leave the camera a clear strip behind each tee. Check the net, marker
  orientation, mat and any other hole's furniture from the actual tee view.
- Keep the course and hole counts and the `openHoles` floor in sync. Every course needs a flag in `flag.js`.
- `courses.js` is one scope: prefix helpers (`svegHole`, `svegGround`).
- **Everything is life size, so anything drawn for the long game is 5–10×
  too big here** (v1.423.0): the tee's cart, washer and bin
  (life.js → `LIFE_SIZE`, set nearer the tee by `near` in `courses.dress`),
  every particle (groundfx.js / sandfx.js, `GROUND_FX.REAL`), the tracer's
  near fade (`TRACER.REAL_NEAR`) and the zoom (`REAL_ZOOM_M`, 30 m back at
  most), the green read (`GREEN_READ_REAL`; since v1.437.5 dots gliding
  down a metre grid, `GREEN_DOTS`, in place of arrows that jerked) and how a rolling ball stops
  (`REAL_STOP_SPEED`: the long game's stopped a putt dead at 1.3 m/s;
  v1.427.0). The ducks, birds and butterflies (life.js → `lifeScale`) and
  the dry stone walls (`LIFE_SIZE`) were missed until v1.434.8: Tyresö 1 had
  three-metre ducks. A new prop or effect on a real hole needs the same.
- **No two surfaces at one height, under water either.** The grass layers
  used to shrink to nothing on a pond bed, so all of them shared the bed's
  height and the water flickered as the wind swayed them. `addShells` now
  drops the wet ones and keeps the root layer just clear of the bed
  (`WET_ROOT`), as the pond's dark floor.
- **Bunkers**: the stand-in hole a real course's `lips()` is called with
  carries `estate.real`, so `pits()` measures slopes against
  `CONFIG.REAL_HOLD` and may dig as shallow as `PIT.realMin` (35 cm); a traced
  fairway disc (`fairwayPaint`) takes the hollow with the ground. The grass and
  ground slabs over the sand are cut in the shader (`SAND_TEST`, the G channel
  of `syncFairwayEdge`'s texture), and the sand is drawn flush (`SAND_LIFT`).
- **Putting surfaces** use a level radius of 1.32 m (`REAL_CUP_FLAT`).
  This is smaller than one survey cell. On Sveg and Tyresö,
  `seatLaserTurf` blends the interpolated ground into the pin height on
  every overlapping surface. The slope dots and ball use the same
  gradient. Other imported clubs use this radius for the top of the
  sculpted crown. At five metres the player may need to aim uphill.
- **Tees**: a real tee is usually a raised, level bank, and a 2.75 m grid
  cannot hold one 3 m wide. Look at the 1 m height model round every tee
  before placing it. `tools/trace-kit/tee-banks.py` cuts a patch of the model
  round each into `tools/traces/sveg-tees.json`, and `bake-sveg.mjs` lays them
  over the course grid as fine grids (`fine`, with `plinths` giving each level
  top). The mown top and `svegSpan` are sized to the plinth. Tee coordinates
  in `courses.js` are typed by hand, the red deck's `red` too: copy them from
  the bake, or the deck stands beside its own bank.
  Forward tees are found from the card: go the difference in length up the
  hole from the back tee, and take the flattest tee-sized patch within five
  metres. All eight of Sveg's red tees turned up that way, level to 6 cm
  (entries with `red`: the hole). The tee's turf (`TEE_GRASS`) is one calm close cut with soft
  worn patches: the owner disliked the pale checkerboard it had before, so do
  not bring a mown pattern back to it. The bake is reproducible: run it unchanged and
  `sveg-ground.js` comes out byte for byte the same.

- **Ask how wrong the ground is, all of it, before saying the heights are
  right.** Sönnertorp's flags and fairways were within centimetres, and twice
  that was the answer to "is this green raised?". A picture of game height less
  scan for the whole course showed at once what a few measured spots missed: a
  ring 13 to 20 m from every flag up to 1.8 m out, where `auto-course.mjs`
  levels the ground round a green (`level`) and planes mown ground (`clamp`),
  and mounds up to 1.2 m high round every bunker (`lips`, which real ground no
  longer gets). `bake-banks.py` lays a layer over all of play that takes the
  levelling out again (`land`), the first and largest entry in `raw.fine` (Tyresö's too, which has no
  detail grid and is drawn finer where the layer lies), for
  66 m round play. On all twenty clubs the median error went from 4 to 15 cm to
  1 to 5, and the 90th centile to 25 or less. It keeps off water, and is gentle
  within a unit of a green: a kink of this 0.5 grid between two points of the
  green's own 0.22 patch made a collar too steep to hold a ball. The
  ground off a tee may fall at `DROP`, since a tee feels as high as the first
  few metres in front of it.
- **Tees on the pipeline's clubs**: `python3 golf3d/tools/bake-banks.py <club>`
  (or `--all`) does the same for every club in `js/club-*.js` in seconds, off
  the same 1 m model, and writes one line, `raw.fine`; `auto-course.mjs` runs
  it. Many tees stood 0.3 to 2 m too low, and 121 tops sloped by 4 cm or more
  (up to 0.9 m) where 44 do now. It leaves alone a tee within a few metres of
  a pond, river, creek or the border ("no room"), because moved ground
  beside water spills it. `autoGround` draws a bank finer only if it lifts
  something by 0.3 m: 3-4% more triangles. The most any
  tee moved is 2.7 m: Åda 9 lies at the foot of a cliff that had pulled it up,
  Vreta 5 on a knoll that had been shaved off.

## 5. Check and ship

`tests.html` (via `tools/run-tests.mjs golf3d`), `green-check.mjs sveg` / `tyreso`,
`par-check.mjs sveg`, `human-check.mjs sveg --rounds 16`, and the turntable
(`--views tee,plan,hero`). Then the ship loop in the root CLAUDE.md. Write each
hole's row in README → "Home Turf".

## 6. Putting a club on the map

Real courses are promoted on the main menu: a **Real courses** card under the
Multiverse and Endless doors opens a page with a stylized map of Sweden, one
pin per club, and the club's courses beside it (README → "The map of
Sweden"). Nothing on that page is drawn by hand. A new course appears on it
from two pieces of data in `js/courses.js`:

1. **The club**, once, in `G3.REAL_CLUBS` (beside `G3.REAL_SHELF`):

   ```js
   { id: 'tyreso', name: 'Tyresö Golf', place: 'Alec\'s Golf, Tyresö', region: 'Stockholm',
     lat: 59.2503, lon: 18.2348 }
   ```

   - `id` is short and new. `name` is the club's own name, which heads its
     card in the list. `place` is the course and town, and `region` is what a
     player calls the area. The region is the map's tag.
   - `lat`/`lon` are WGS 84 degrees for the clubhouse or tee 1, which are
     one point at this scale. Min Karta gives SWEREF 99 TM on a
     right-click; convert it with
     `node golf3d/tools/sweref-to-wgs84.mjs <N> <E>`.
2. **The course**, in `G3.COURSES` as in section 3, with `real: true`,
   `group: 'long'`, `club: '<id>'` and `quality` (section 7). Give a second course at the same
   club (a back nine, a second loop) the same `club`. It becomes another
   button on the club's card rather than a second pin.

3. **The course map** on the club's page: run
   `node golf3d/tools/bake-maps.mjs`, which draws `golf3d/maps/<id>.svg` for
   every ground whose map is missing or older than its holes, fairways, sand
   or water. `check-site` (and so `ship.mjs`) fails until you do. Heights,
   trees and scenery can change without it. A ground that is not from the
   pipeline needs its compass frame in that file's `FRAMES`.

Then run `tests.html`. In the Home Turf section, "every real club has a
name, a region and a pin inside the map of Sweden, and a course" and
"every real course names its club in G3.REAL_CLUBS" fail on a missing
field, a typo in `club`, a pin outside Sweden, or a club with no course.

**Clubs close together are expected.** A pin is only a mark on the true
spot. What the player presses is the **area's** tag (`region`), tied to each
of its pins by a line, and the area's clubs are listed under the map. So a new
club in an area that is already there adds a pin and a card, and only a new
region adds a tag. Spell `region` exactly as the other clubs there do. Tags
stand in one column, `realmap.js → spread` keeps them apart, and the panel
grows to hold them. Areas and clubs are listed north to south.

**Look at it before shipping.** Open
`index.html?demo=0&live=0&fly=0` headless (golf3d/CLAUDE.md →
"Verification"), press `#menu-real-door` and screenshot `#menu-real` at
desktop size (about 1100 × 1000) and phone size (390 × 844). Check that
no tag leaves the panel, that each line ends at its own pin, and that the
card's line names the clubs. It names up to three and then counts the rest.

**The map itself** is Natural Earth (public domain). It was baked once by
`tools/bake-sweden-map.mjs` into the `@baked` block of `js/realmap.js`:
Sweden, the neighbours as far as the panel shows them, the five big
lakes, and only Gotland and Öland as islands. It is kept coarse on purpose:
the owner asked for "a bit less detailed and stylized". Its colours are
the stylesheet's (`.rm-*` in `style.css`). Re-bake it only to change its
detail or frame. The tool's header gives the two downloads. A club
outside Sweden is a new map, not a new pin. The test keeps every pin
inside this one.

**A club with several eighteens is one card.** Each eighteen is its own recipe
and file; the first has `part: 'Masters'`, the others `of: '<first id>'` and
their own `part`. The picker then lists them all under the first (Landeryd).
Separate entries hid them: the owner opened "Landeryds GK", found only Masters
and thought the rest was missing.

**Rebaking after a merge.** Commit the merge first, then rebake in a commit of
its own. A bake inside the merge commit rewrites whole files, and
`check-merges` reads that as dropped work and turns CI red.

**The club's page.** A club on the picker needs an entry in `G3.CLUB_NOTES`
(`courses.js`): one line of facts, a few sentences in our own words, and its
website, as its front page and nothing after the `/`. `tests.html` fails
without one. Use only what a source says, copy no
text, and use no logos. Checked 2026-12-22 against the clubs' own sites
(Tyresö, Vårdsberg, Landeryd, Falsterbo, Sönnertorp, Äppelgården), Svensk Golf
2018-08-30 (Sveg), visitlinkoping.se (Vreta Kloster, Linköping),
Wikipedia (Linköping), top100golfcourses.com (Vesterby, Båstad), bastad.com
(Båstad), 1golf.eu (Loftahammar, Åtvidaberg), sustainable.golf (Omberg) and UDisc (Äppelgården's closing). Most of
these were read through search results, because the cloud network blocks the
sites. "Hosted the Nordea Masters" was struck from Landeryd: no list of the
tournament's venues has it.

**The share link.** A course at quality 2 or 3 needs its share page and
picture, or `check-site.mjs` fails. Pick a view off a contact sheet (the
address is in `tools/bake-share.mjs`), add it to `CAMERAS` there, run
`node golf3d/tools/bake-share.mjs --shoot <id>` and look at the picture.
Then run `node golf3d/tools/bake-course-cards.mjs --real` and check the
[picker crop](README.md#the-picker-everything-side-by-side) before committing both images.

## 7. Quality: how far a course has been taken

The owner (v1.410.0): "give quality numbers for the different maps, like we
spent lot of time on sveg, so it can be 1 automated, 2 extra passes, 3 hand
curated". Every real course sets `quality` beside `club`. The picker shows it
as a numbered chip, and `tests.html` fails a real course without one. The
words are `G3.REAL_QUALITY` in `courses.js`.

| Quality | Name | What earns it | Today |
| --- | --- | --- | --- |
| 1 | Raw scan | The pipeline's own output (PLAN.md §0b → "Keep adding clubs"): holes, tees, greens, bunkers and water from the club's OpenStreetMap mapping, ground from the laser scan, trees from the canopy. Untested and nothing moved by hand yet. It must still pass every long-game rule in `tests.html`. | Båstad Gamla, Falsterbo, Halmstad Norra and Äppelgården (traced, §8), each as a front and a back nine |
| 2 | Refined | Built from the laser scan, then refined against the club's guide and the aerials. Tees and greens are where the card says, water sits at the right level, bunkers have their real shapes, trees are the right kind, and every hole's first two shots have been measured with `par-check.mjs` and `human-check.mjs` (not yet playtested by the owner). | Tyresö Front 9 and Back 9, Landeryd Masters |
| 3 | Hand-tuned | Tuned hole by hole against the guide, photos from the course and the real card, with the owner's layout input and notes from playing it taken in. | Svegs GK |

**Only quality 2 and 3 are on the picker** (the owner, v1.414.2: "The auto
generated ones are too bad"), dev mode or not. A quality-1 course is played
only from the Dev menu's **Map tester** (the owner: "Only launch untested maps
from within the new map tester"; `game.js → hiddenRaw`, `drawTester`), or by
`?course=<id>`. Raising a course to 2 is what releases it — and the title screen's caddie demo skips them too (`G3.inDemo`; the owner, 2026-12-17: "remove the level 1 non finished real courses from the demo").

Raise the number only when every hole of the course meets the row. A course
at 2 that has one hole still straight off the pipeline is a 1. Say what moved
it in the commit and in the club's section below.

## 8. The course pipeline (quality 1)

`tools/auto-course.mjs` makes a whole club from open data in one run, and
`tools/auto-clubs.mjs` holds one short recipe per club. PLAN.md §0b → "Keep
adding clubs" is the queue and the reason. Run from the repository root:

```sh
node golf3d/tools/auto-course.mjs --list 12.74 56.39 12.84 56.44   # what OSM has in a box
node golf3d/tools/auto-course.mjs bastad --report                  # bake js/club-bastad.js
```

**What it reads.**

- **The layout** is the club's OpenStreetMap mapping, from
  `api.openstreetmap.org/api/0.6/map?bbox=`. Overpass is refused from the
  cloud sessions. The hole lines (`golf=hole`, with `ref` and `par`) give the
  tees, the order and the dogleg. The greens, tees, fairways, bunkers,
  water hazards, `natural=water` and `waterway` lines give the rest. A club
  that maps both of its eighteens (Båstad's Gamla and Nya) needs the recipe
  to name which hole lines are the course. `--list` prints them, and the
  club's own description often says which par is which.
- **The ground** is Lantmäteriet's laser scan, Laserdata Nedladdning, skog
  (COPC, © Lantmäteriet, CC BY 4.0). The tile list is the public index at
  `github.com/johanapersson/nedladdaLaserdataV2` (`docs/data/rutor.json`):
  2.5 km tiles named by the SW corner in 100 m units, newest scan first.
  The files are on `dl1.lantmateriet.se`, which needs the owner's Geotorget
  login, which never goes in the repo, a file in it, or the chat. In a
  **cloud session** it is a network secret on the "neskil.github.io"
  environment: the proxy adds it, and the tool never sees one. On the
  **owner's own computer** (a local session) curl reads it from the home
  folder's netrc file, `~/.netrc` on a Mac or Linux and
  `%USERPROFILE%\_netrc` on Windows, readable only by the owner
  (`chmod 600 ~/.netrc`):

  ```
  machine dl1.lantmateriet.se login <Geotorget user> password <Geotorget password>
  ```

  Without either, the tile download fails with a 401.
  Ground returns (class 2) are binned to 2 m. Vegetation tops on a 1 m
  canopy model become trees, and a top with next to nothing under it is a
  wire, not a tree.
- **Downloads** are cached in `--work` (default `golf3d-auto` in the system temp folder). Raw
  tiles and point extracts never go in the repo (laser-forest/CLAUDE.md →
  "Data, licence, logins").

**What it writes.** `js/club-<id>.js` calls `G3.addAutoClub(meta, ground)`.
`meta` is the club's pin (at tee 1), its courses (a front and a back nine
for an eighteen), the theme and `quality: 1`. `ground` is in
`tyreso-ground.js`'s format:

- a height grid of at most 45,000 cells (1 unit, 5.5 m, apart on a small
  property, wider on a big one), with the relief scaled by the recipe's
  `exag`, greens and tees levelled, and mown ground graded to at most 0.2;
- fairway discs filling the mapped fairways (`tools/fairway-discs.mjs`, which
  Tyresö's baker uses too), kept 1.8 units off the water;
- ellipses for the greens and bunkers, the same area as the mapped shapes;
- pond lobes packed into the water outlines, and stream lines;
- up to 1,800 trees;
- the fence.

**Smooth edges come with the builder** (the owner on Tyresö, v1.448.0: "can
you make that standard … so we can reuse when mass producing new maps with
laser data"). A course keeps its own theme and gets all of this for nothing:

- the fairway's outline rounded, with most of the change to rough within about
  4 m of it, for any `fairwayPaint` disc (`render-grass.js → syncFairwayEdge`,
  `FWY_CUT`). Smooth means the line, not a blur: it was a 14 m fade until
  v1.473.0 (the owner: "perhaps not all fairway and rough need to be Smooth?");
- rough that varies, lush to dry, with tussocks (`shaders.js → REAL_ROUGH`).
  Pick a theme's `rough` a duller, darker green than its `grass`, with some blue
  left in it: an olive one (`#6f8442`) came out brown in evening light;
- a mown collar round each green (`courses.js → greenCollar`). Do not bake one;
- creeks that run unbroken at a level read off the scan (`creekLobes`,
  `layLaserWater`, `levelLaserWater`, tuned in `CREEK`). Before, 60–90% of the
  mapped creeks outside Tyresö lay dry, as each piece sank to its
  neighbour's bed. A few steep or misplaced stretches still run dry.
- greens, collars and bunkers in the outline they were mapped with, and tees as
  rectangles square to the first shot, with the club's other mapped tees beside
  them (`raw.shapes`: 40 radii in cm round each centre; `courses.js → cutTo`,
  `teeFrom`, `shapedSand`). `physics.js → padRadius` reads the same table for
  play, drawing and the map. A tee with a stone wall stays round, as its wall
  is. `node golf3d/tools/auto-course.mjs <club> --shapes` writes only that part
  into the club's file, from the cached map, without the laser. The hollow in
  such a bunker follows its arms (`courses.js → packed`);
- a tee's box is its mapped width and length (`teeBox`, 6 to 8 m wide), its
  corners round (`teeCut`) and a mown apron round it (`TEE_APRON`), which fades
  into the rough. A 10 m wide one with square corners and a hard edge was
  "weird teebox?" to the owner. Clubs baked before `teeBox` keep 8 by 13 m until
  they are baked again. A tee mapped as an L needs its bearing in `photo.teeYaw`
- a first aim down the fairway (`raw.aims` → `hole.aim`; `auto-course.mjs →
  aims`, `--aims` writes only that): the spot 150–215 m out that is mown, far
  along the mapped line and not behind trees. Until then every tee pointed at
  the flag, 21° off on Landeryd Masters 10 (the owner: "initial aim might be
  off"). Tyresö's and Sveg's are set by hand in `courses.js`;
- a river whose bank slopes through its mapped line (`auto-course.mjs →
  riverIn`). Set by the nearest grid point, it came out as stairs. Its bed must
  end where its tiles do, or `audit → water-spills` fails.

Every pipeline club has been baked with `fairway-discs.mjs`. It can only fill
the outlines it is given: where OSM draws no fairway the hole plays from rough,
so trace the club's fairways off the photo (Falsterbo and Vreta Kloster were).

`courses.js → autoGround` builds it the way `tyresoGround` builds Tyresö,
with nothing club-specific, so **a new club is a recipe and a data file,
never new code**. Add the file's `<script>` after `club-bastad.js` in the
five pages that load the grounds (`tests.html`, `shader-tests.html`,
`turntable.html`, `hole-lab.html`, `level-editor.html`), raise the course and
hole counts in `tests.html`, and run `node golf3d/tools/club-index.mjs`. The
game's own page (`index.html`) carries only that tool's `js/clubs.js` and
fetches the ground when the club is opened.

**What it cannot know**, and what a pass to quality 2 fixes (section 7):

- OSM's tee is wherever the mapper started the hole line, often the back
  tee, sometimes a forward one. Båstad 2 comes out 194 m.
- Tees OSM does not draw as areas: the tee is then a rectangle of our own.
- Water levels come from the ground and not from a survey.
- Tree species are a regional guess: mostly broadleaf in Götaland, pine
  and birch further north.
- There is no clubhouse, path or bridge.

**Checking a new club**, before it ships (what v1.411.2 did):

1. `tests.html` whole. With the real clubs it takes about 15 minutes
   headless; every long-game rule holds on the automated holes.
2. The map page at a phone width (390 px) and a computer width: no tag over
   another tag or another club's pin.
3. A hole from each nine in the game, from the tee
   (`index.html?course=<id>&hole=1&weather=clear`), and the turntable's tee
   view. A big estate can look fine in the tests and render all white
   (below).

**What the first three clubs tripped on** (v1.411.2). `tests.html` caught
all but the last, and each fix is in the tool or `autoGround`, so the next
club gets it free:

- A green levelled after its neighbour eased its ring over the
  neighbour's flat ground (Båstad 10's pin rolled). `level()` now leaves
  levelled cells alone.
- A mapped fairway runs on over the pond inside it. Paint over the pond's
  bowl is a bank too steep for fairway (Falsterbo 1).
- A mapped tee can sit on a pond's bank, so the other holes' tee markers
  are only placed on dry turf.
- A big property under a theme with thin air (`air`, Nordic) put the fog's
  start past its end, and the whole hole went white (Halmstad). The
  renderer now keeps the start short of the end. Only the screenshots
  showed this one.

### The detail grid (v1.430.0)

The owner: "I want finer quality, but we can have smoother geometry where it
doesn't matter … fairways, adjacent to fairway and greens should be high
res". A club's height grid is one cell a unit (5.5 m) to keep the page
light, so `auto-course.mjs` also bakes `detail`: a grid at half the cell
holding only the scan's relief the coarse grid lost (the scan at the fine
spacing less the coarse scan read back), full within 5 units of mown
ground, a green or a tee, eased out over 3 more, and zero on levelled
greens and tees and in the border fade. int8 at 0.004 units. `autoGround`
adds it to the coarse field and draws tiles that carry any of it at its
spacing. It recovers 0.05–0.09 m rms near play on the first five clubs and
costs 16–31 KB gzipped a club (mostly zeros).

### Scenery: paths, rails, buildings, stone tees

The owner, with ten photos from Landeryd as inspiration: "the most bang for
the buck to give more life to the 3d scene", without cluttering it or killing
performance. A recipe with `scenery: true` (or `{ stoneTees: [holes] }`) gets
it, and `tools/bake-scenery.mjs <id>` writes only that part of a baked club:

```sh
node golf3d/tools/bake-scenery.mjs landeryd landeryd-classic vesterby
```

- **What is baked** is OSM's paths, roads, railway, buildings and farm fields,
  plus what the script holds itself: paths traced off the aerial (`TRACED`),
  loose stonework (`STONES`), and bridges, jetties, decks, boulders, fountains,
  stone channels and the stones along the ponds (`EXTRAS`, v1.461.0). A
  bridge with an end out in the water is a jetty. `edging` is the share of
  each pond's shore that is set with stones; 1 is a stone
  wall all the way round, 2 dark sleepers.
- **Paths and fields are paint, not meshes.** They sit in the two spare
  channels of the fairway map the turf already reads (B is where, A is
  asphalt, gravel or field), so they cost no draw call and no texture read.
  A ball on a path still plays as rough.
  Gravel is smooth noise at two sizes, the stones fading before they are finer
  than a pixel (`PATH_GLSL`, shaders.js). It was one flat grey to a 21 cm square,
  which from standing height made every path a floor of tiles.
- **A path stops at mown grass, a road the hole is played across does not.**
  `through` (`EXTRAS`) names a place on each such road off the aerial: it is
  baked as asphalt with a fourth value, 1, and only tees and bunkers stop it.
  Båstad has two, which were stubs at every fairway edge, and each was in twice,
  OSM's line as gravel under a traced one as asphalt. Don't trace a road OSM has.
- **Boards, tiles and sheet metal are drawn in the shader** (`cladding`,
  scenery.js) off the place in the world, so a building has no texture and no
  draw of its own. A face takes what `t.clad` says while it is laid (`cladOf`
  picks by colour); `hall`, `hip` and `house` set it, so a new clubhouse made of
  those has it for free. Boards are 34 cm, wider than life: at true width they
  are under a pixel from where one stands.
- **Glass is a face too** (`t.pane` in `scenery.js`, clad kind 4 with white bars,
  5 plain): sky over a dark treeline, worked out in the shader from the way it
  faces, so a window is still two triangles. Lay new windows with `t.pane`, not
  `t.quad`. Cars (`car()` in `scenery-props.js`) use it for their windows and
  come in four shapes at about 200 triangles; car parks hold dozens, so keep it
  there. The golf cart (`cartGeo` in `life.js`) is built once per colour and is
  the closest of the lot to a player; it counts in the shadow pass as well, and
  Landeryd 5 on Android is at its limit there (`perf-budget.mjs`).
- **The rest is one merged mesh per kind** (`js/scenery.js`), and nothing low
  casts a shadow. Bushes grow only at tree trunks within 17 units of the hole
  being played. On three holes it came to 6 to 9 draw calls and 1 to 3% more
  triangles, trees included.
- **A course in a town** has `town: true` beside `scenery` (Linköping). Any
  building over 250 m² that is not a dwelling is then baked as its own outline
  and floors (`raw.scenery.blocks`), not as a red barn, and car parks and
  motorways are painted as asphalt. Such a club gets no bushes: they cost
  about 8 draw calls and 60,000 triangles, all its buildings 4 to 8 calls and
  under 5,000.
- **Where a path stops at mown grass**, the texel on the mown side must carry
  the path's material too. Without it the blend between them runs through the
  value for a field, and the edge gets a yellow stain.
- **A stone tee is raised for real** (0.16 units, 0.9 m) in `courses.js`, or
  there is no wall to see: the laser levels a tee with its surroundings.
  Classic 17's is in the owner's photo. Masters 8 and 11 are picks.
- `courses.js` must not need `scenery.js`: `tests.html` does not load it.
- **Tree crowns** (`fullCrown` in a theme) reach lower, as park oaks do. Below
  about a quarter of the height the camera behind a tee sits in the leaves.
  Every club's theme needs it: without it a tall broadleaf is a tuft on a bare
  pole (all of Båstad and Äppelgården, until every hole was looked at).
- **The far side of a lake** (`addWoods`, `SHORE_FAR` in render-trees.js, and
  `sunk` in render-horizon.js): two rows of cheap trees along the wooded shore,
  and the land under the water takes the shore's colour, or its slope stands up
  behind the lake as a blue wall (Åtvidaberg 14 to 18).
- **Trees on open fields** past the property stand in groves, by the slow noise
  in `addWoods`. A small even chance per spot gives a toy tree every few degrees.
- **Heather** (`heath`, Falsterbo) grows: `longGrass` with the `HEATHER` kind
  over a mottled paint. As paint alone it was a patch of mud from the tee.
- **A town's `blocks`** are drawn as offices with bands of glass. Look at the
  aerial for any that stands by a tee: Linköping 8's was the greenkeepers' barn.
- **Long grass and bare rock** (Åda, v1.485.0): `trace-kit/land-use.py <club>`
  finds both on the aerial, writes `tools/traces/<club>-land.json`, and the bake
  takes it from there. Both are paint in the turf map (A 190 and 64); straw
  cards stand in the long grass near the hole being played. It needs the club's
  mown rough (`golf=rough`) in OSM, and a look at its `look=` picture.
  Without that mapping, `by=grain` tells long grass by its look (Landeryd):
  grainy at a third of a metre where mown grass is smooth. It keeps tees, the
  way out from them and railways clear: the first bake put knee-high straw on
  the tee of Classic 13. `meadow` in `EXTRAS` makes it green in the straw (A 201).
- **The wood off play**: `auto-course.mjs` bakes a `wood` mask off the laser and
  `render-trees.js → innerWoods` fills it with trees nobody can hit, for clubs
  with `scenery`. Away from the holes they cast no shadow, and Auto draws half,
  then a quarter of them as it steps down (`farKeep`). At Åda they came to 0.2
  to 0.35 million triangles a frame; `INNER` holds the density.
  `woods` in `EXTRAS` caps the count: Landeryd has 450, since the laser's own
  1800 stand in front, and uncapped the frame took about a tenth longer.
- **The wood is closed** (`render-trees.js → fillCanopy`): from 9 units off the
  line of play every empty cell of the mask gets a crown of 34 triangles on the
  ground, no trunk and no shadow, hidden within 8 units of the camera. Paths,
  houses and power lines stay open. Conifer or leafy goes by the bake's own trees
  nearby, or by `wood.fir` where there is one (`coniferShare`). The way to see what a wood lacks is a view from high above beside
  the aerial.
- **After a full bake run `bake-wood.mjs <club>`, then `trace-kit/kinds.py <club>`.**
  The full bake's mask asks for closed crowns, but the flights are in winter, so
  bare broadleaf woods came out as grass. The first counts the laser returns over
  3 m, and leaves out roofs: a pulse through a crown comes back several times, off
  a roof once. The second writes `wood.fir`, conifer or not per cell, off the
  April photo (Umeå and Falsterbo have none). Woods are kept clear of the line
  of play round a dogleg's corner (`aims`), not of the straight line to the green.
- **Young trees**: the full bake drops all under 4.5 m as bushes, and planted
  rows with them. `bake-young.mjs <club>` adds the low crowns near play; then run
  `kinds.py`. Vårdsberg, Omberg and Äppelgården have them. `--dry` first: at
  Falsterbo it finds parked cars, at Sönnertorp reeds and bushes in the walls, so
  they have none, and most clubs are at their 1800 trees already.
- **The forest past the course's edge** (`woodTone` in `render-horizon.js`) has to
  be as dark as the crowns inside it, or it reads as meadow from above.
- **`P.waterAt` answers for the whole box round a lake**, slopes and all. Compare
  the ground with its `y` before leaving something out (`drowned` in
  `render-trees.js`): woods and long grass were missing round every lake.
- **One building's own look**: `looks` in `EXTRAS` names a builder in
  `js/scenery-props.js` for the house at a point or in a box (`none` leaves it
  out), `props` stands single things, `crags` is granite and `oaks` picks a tree.
  `osmShift` in the recipe moves OSM onto the photo.
- **What OSM lacks** goes in `buildings` in `EXTRAS` ([E, N, length, width, way,
  look]); a prop with a fifth value is laid out over that many metres (`wall`,
  `mats`, `solar`, `court`). `piers` is loose stone in the water, `lilies` rings
  of lily pads. All of it goes into the meshes that are there already.
- **A club traced by eye** (no `golf=rough` in OSM): `land-use.py` takes the
  trace for the mown ground. In a dry summer photo the mown rough is as pale as
  hay, so its meadows are outlined by hand (`HAY`). `trace-kit/sand.py <club>`
  grows each oval in `BUNKERS` out to the real edge of the sand and prints the
  outlines; look at its `look=` sheet, and `None` keeps the oval.
- **A tree the course is known by** (the pair by the pond on Landeryd Masters
  18, which the owner missed at once): the bake drops any tree within 3 m of
  water, so name it in the recipe's `photo.trees` as [E, N], and in `oaks` with
  the width of its crown in metres. The game's pond bank is wider than the real
  one, so a trunk on it may need to move a few metres out, or it stands buried.
- The owner's photos show people. They stay out of the repo, and their GPS
  fields were blank: match a photo by its capture time and the aerial.

### Farmland, and a lake to the horizon

The owner, of Omberg's third: "you go along water to the left … on the right
there is farm land behind [the] fence. Either farmed or with some stuff they
grow", with seven photos. Omberg is the worked example; any club with
`scenery` can have it.

**Placing a field**, in order:

1. OSM usually has it: `bake-scenery.mjs` counts "fields" for the club. Draw
   the mosaic (`trace-kit/mosaic.py <club>`) with the club file's
   `raw.scenery.fields` over it and note which field lies along which hole.
   The way's id is in `<tmp>/golf3d-auto/scenery/<club>.osm`.
2. Give it a crop in the recipe: `crops: { <way id>: 'wheat' }`. There are
   `wheat`, `oats`, `beet` (low green rows), `stubble` (cut, with round
   bales) and `soil` (ploughed or newly sown), in `CROPS` in
   `js/scenery.js`. A field left out keeps the dry paint
   and stays in play. Take the crop off the photo where it shows; beside each
   other, two different ones read better than two the same.
   **No way in OSM** (all of Båstad, Sönnertorp and Äppelgården, some at
   Landeryd and Vesterby): read the corners off the mosaic with a 50 m grid
   on it into `FIELDS` in `bake-scenery.mjs`, in SWEREF metres. Leave out a
   wood that stands in the field, since nothing wild grows inside one, and
   keep a ditch's bank out of it. **One way, two crops in the photo**: a line
   across it in `SPLITS`. Draw the baked result over the photo again after.
3. `node golf3d/tools/bake-scenery.mjs <club>`. It stops if a field covers a
   tee or a green, and says if it covers fairway.
4. `check-holes.mjs` on the holes beside it: **a field with a crop is out of
   bounds** (`hole.outFields`, `physics.inField`), so a hole gets harder on
   that side. A ball lying in wheat could not be seen or played.

Every club has been held against its photo (2026-12-22). Linköping and
Falsterbo have no farmland beside them; Halmstad, hidden, was not looked at.
A June or April photo shows green grain and bare soil: grain is drawn ripe,
since the game is played in high summer, and pasture is left in play.

A crop is one sheet at the crop's own height, textured with drill rows and
tramlines, and a ragged row of stalks round its edge, which is where a sheet
would show. The wire fence and the white stakes follow the field's edge and
stop where the next thing is another field. The stalks are two one-sided faces:
a double-sided one turns its normal behind and draws black.

Standing corn (`stands` in `CROPS`: wheat, oats) has eleven rows of stalks
from the edge inwards (`STAND_ROWS`), each card of single stalks with an ear and
shade at the foot; drawn as broad pale strokes the edge was a board fence. The
rows past the third sink into the sheet from 9 units off, where each was a pale
dash on the hillside. The wind's waves (`DW.GUST`) run over it. The bare earth
under a crop is laid 0.2 inside the first row, or it shows as a white line.

Beet and stubble stand the same way, with cards of their own (`cropEdge`): rosettes
of leaves (`leafy`), and straws cut off unevenly with a dark foot (`bales`). `tall` is
how far the cards reach past the sheet. Ploughed earth (`clods`) has its furrows and
lumps in the sheet's texture and a low dark row of lumps at the edge. Keep a sheet
0.085 up on rolling ground: at 0.06 the ground showed through the beet on a ridge
at Omberg 12.

**A lake off the ground** (`openWest`, in the recipe, as the game's x grows to the
west; or `openSouth`, Åtvidaberg's Bysjön, where z starts). Without it a lake at
the ground's edge gets a grass bank between it and the land's own water, and
its tiles show as steps. North and east are not built. The bake leaves the border unfaded there
and lays the lake to the ground's edge; the game draws one sheet to the horizon
in place of the tiles, and `render-land.js` sinks the country, the bank and the
hills under it. It reflects the sky only: the baked surroundings drew one
spot's trees across kilometres of water. `turbines` in a recipe stands wind
turbines beyond the ground, and `tileRoofs` gives every house red walls and
tiles.

Measured on Omberg 3 and 14 against the build before it: fewer draw calls
(281 to 268, 180 to 169) and up to 8% more triangles.

### The view past the course

The real land round a course, out to 25 km, in place of the made-up hills.
Every real course has it but Halmstad (hidden, and left out on the owner's
word). **A new club gets it too**: it is part of adding one.

```sh
pip install rasterio numpy tifffile imagecodecs pillow
python3 golf3d/tools/bake-horizon.py <club> --look    # → raw.horizon, and a panorama in <tmp>
```

Set `horizon: true` in the club's recipe and `auto-course.mjs` runs it on
every bake; the line above does it alone, in under a minute. It needs the same
Lantmäteriet login as the laser tiles. It writes one line of its own in the
club's file, `raw.horizon = {…}`, 60 KB (15 gzipped). Sveg and Tyresö have
bakes of their own: how each lies on the map is in the script's `FRAMES`, and
the script is run by hand after a rebake. `courses.js → landOf` hands it to
the hole. Then look at the course four ways from a few units up, in clear,
golden and mist.

**One number sets the height for every course**: `LAND_HEIGHT` in
`js/render-horizon.js`, 1 being true to life, as the ground of the courses is
(`G3.reliefGrid`).

- **Sources**: heights from Lantmäteriet's Markhöjdmodell (`dtm-cog`), read as
  16–32 m overviews, so about 40 tiles take under a minute. What is wood,
  field, town or water is ESA WorldCover 2021 (CC BY 4.0, credited in the
  About panel beside Lantmäteriet).
- **The grid is polar**, 720 bearings by 32 distances. Past 1.2 km each cell
  keeps the tallest thing in it as seen from the course, or a crest falls
  between two rings and the skyline is wrong.
- **Distance is squeezed, angles are not** (`js/render-horizon.js →
  landRound`). The land lies where it really is for 50 units past the
  property; from there to 25 km is drawn within 292 units, each height scaled
  to keep its angle above the eye. The eye is the middle of the hole, so it is
  worked out per hole. Heights follow the course's own relief.
- **Its light and air use the real slope and the real distance**, not the drawn
  ones. A clear day sees 35 km, a mist under two (`sight`). The scene's fog is
  solid at 280 units, so `landFog` pushes it back, except in a mist.
- **Trees** past the property stand only where the land is wooded
  (`addWoods`); behind the first rows a wood is its own height in the mesh.
  None are planted where distance is squeezed: a full-size tree is a giant there.
- The flat floor is sunk outside the property, and there is no skirt, range or
  ridge. Measured on Äppelgården 3, four ways from the tee: the same draw calls
  give or take two, up to 9% fewer triangles, and no longer to build.
- **The strip where the course's ground ends** takes the land's own colour and
  shader (`landTone`, `stripPart`), and the land is as dark as the rough there
  (`EDGE_TONE`). Until 2026-12-29 it was a pale green ribbon with a ruled outer
  edge round every course, between one wood and the next. Ponds are closed at that
  edge: the part outside lay on the land as a blue oblong.
- **A lake that runs off the ground** (`openWest`, Omberg's Vättern) is still
  the scenery's mirror sheet, drawn in with the land (`lakeSheet`); the land's
  own water lies just under it and the far shore stands up through it. A flat
  sheet stops at the camera's far plane and leaves a strip of sky below the
  horizon.

### A club OSM has not mapped: trace it from the club's course guide

Äppelgårdens GK was the first (v1.414.0). **If Lantmäteriet has a photo of the
course in play, trace that instead**: Äppelgården was redone that way (its own
section below), as was Sönnertorp, and the guide's map had put things 3–16 m off. OSM has its
outline and three ponds but no hole lines, so the holes come from the
club's own course guide, georeferenced onto the laser scan. The kit is
`tools/trace-kit/` (Python 3 with numpy and Pillow; each script's first
lines say how to call it). Both clubs built this way have since been retraced
from the photo, so their working data is only in the history (v1.455). **The guide's pictures are the club's:
keep them in the work folder as reference, never in the repository.** Only
coordinates you read off them, and the trace made from those, are
committed.

1. **The ground grid.** `laser-grid.mjs S W N E <work> <out>` writes a 1 m
   ground-height and intensity grid (`<out>.json` holds E0, N0, n and the
   tiles; row 0 is the south edge). `hill.py` draws it as a hillshade with
   OSM on top (1 px = 1 m, north up: image y = n − (N − N0)), and
   `relief.py` as local relief: height minus a 12 m blur, red raised, blue
   sunk. **The relief view is the one to trace on.** Greens and tees are
   red pads, bunkers and ponds blue hollows, and hole 18's island green
   showed as a red disc in a blue ring. The plain hillshade hid most of it.
2. **Georeference the guide's overview map.** Pick 6+ features you can see
   on both: ponds are best, then the property's corners. List them as
   map px → laser px in `cps.json` and run `warp.py`. It fits an affine
   (laser = A·map + t), prints each point's residual, writes
   `cps-fit.json` and an overlay to check by eye. A drawn guide map is an
   illustration: Äppelgården's residuals ran 3–16 m, so the fit places a
   hole, and the laser places the green.
3. **Read every hole off the map**, tee and bends to green, in map px
   (`map-holes.json`). Then check them drawn back on the map
   (`drawholes.py holes.json map.png out.png`). Use the hole pages for which
   green is which: the side the water is on, out of bounds, "D 15 B 20"
   (green depth and breadth, metres) and the tee lengths. Two greens close
   together were told apart only that way (holes 3 and 18, 12 and 16).
   `gridcrop.py` crops any image with a labelled grid in its own pixel
   units. Read coordinates off the grid labels, not off the crop's pixels;
   mixing the two cost a pass.
4. **Snap on the laser.** Project the lines with the fit
   (`drawholes.py … cps-fit.json`) over the relief and move each green and
   tee onto the pad it is next to (`snap.json`, laser px; null keeps the
   projection). `laser-holes.json` is the result. Compare each hole's
   length with the card: within about 10% is right, and short tees moved
   back along the line.
5. **The trace**: `<club>/make-trace.py tools/traces/<club>.json` writes
   what OSM would have had, in WGS 84. It holds hole lines with ref and par,
   greens as ellipses from D and B (at least 23 m, and at least 34 m apart;
   below), fairways as 28–30 m corridors from a
   third of the way out to 22 m short of the green (an 18 m apron on a
   par 3), and greenside bunkers by hole (along, side, length, width, from
   the hole pages). It adds the fairway bunkers seen in the laser and the
   water OSM lacks: a pond polygon, the moat as a horseshoe open toward the
   tee, the burn as a stream line. Running it again from the committed
   files gives the same file byte for byte.
6. **The bake.** A recipe gets `trace: '<club>'` in place of `holes`, and
   `auto-course.mjs` adds the trace to the OSM download as ways with
   negative ids (holes with `golf=hole`, ref and par; closed polygons with
   `golf=green|tee|fairway|bunker|water_hazard`; open `waterway=stream`
   lines). Nothing after that knows where a feature came from.
7. **Look at the plan before the tests.** `node clubdump.js
   js/club-<id>.js raw.json` and `plotclub.py raw.json plan.png` draw the
   baked club from above: greens, fairway discs, bunkers, ponds, streams,
   trees and each hole's tee-to-green line. Use it to check that no line
   runs through a tree row and that water sits where the guide has it. The
   turntable's plan and hero views wash a whole estate out in haze, on
   every club, so they are no help here.

**What Äppelgården tripped on.** Every tee shot on six holes was out before
it moved. A ball below `CONFIG.OOB_Y` (−6) has fallen off the world, and
levelling on the border's mean had put the greens near −10, because the
course lies under Hallandsåsen and the ridge lifted the mean. The tool now
lifts any course whose lowest mown ground is under −4 (`FLOOR`). Båstad,
the lowest of the first three at −3.6, bakes the same as before. A club by
a ridge also takes Båstad's `exag` of 1.5, not 2.

Two more came from tracing small greens. The game's smallest green is 1.7
units (9.35 m) across its radius (unless `greenLo` says less). Its edge waves in to 0.85 of that, while
the cup is cut up to 0.32 units off centre with a flat 1.25 units round it.
On a minimum-size green that flat ring reaches the rough, and
`tests.html`'s "the ground a cup stands on is flat" fails (Äppelgården 16).
`make-trace.py` therefore made every green at least 23 m across, and pushed
the bunkers out to clear it, until v1.582.0.

**Trace greens as outlines, never as ovals.** A symmetry test over
`raw.shapes.greens` (radius i against i + 20) found 46 plain ovals at
Sönnertorp, Äppelgården, Loftahammar and Åtvidaberg. The real ones are tilted,
bean-shaped, narrower, and up to 10 m from where the oval stood. Now:
- `GREENS` in `make-trace.py` holds each ring in the trace's metres. Draw it on
  the aerial crop before believing it; a hole's line ends in its middle.
- `greenLo: 1.45` in the recipe lets a green be as narrow as 8 m each way from
  the middle. The outline is widened to that, never below 1.2 units.
  "Course data" in `tests.html` still holds for the cup.
- Bunkers are `sand.py` rings, in their real place. It handles a mosaic that
  starts elsewhere than the trace (`trace.T`). `sandMax` lets a bunker stay on
  a bank the graded ground has too steep, for `bake-banks.py` puts the real
  ground back (Äppelgården 18).
- Landeryd Classic's bunkers are clover leaves 6 to 9 m across: `sand.py
  landeryd-classic fine=1`, and `sandLo: 0.18` in the recipe so their waists
  survive. Falsterbo's and Åda's round ones are OSM's own and small: left.
- When a green moves, `--shapes` refuses: run the full bake and all that follows
  it (`bake-wood`, `bake-young` where the club has it, `kinds.py`,
  `bake-scenery`, `bake-banks.py`, `bake-maps`).

The bigger greens brought out two more faults, and their fixes hold for every
club to come:

- **Greens at least 34 m apart, centre to centre** (`GREEN_SEP` in
  `make-trace.py`). Each pin stands on a terrace whose flank reaches 4.15
  units (23 m) from the cup, and a green laid later copies the ground's
  terraces. Green 12, 22 m from green 2, sat on 2's flank and its cup's flat
  rolled by 0.05. The two are pushed apart evenly, 6 m each.
- **A bunker on a bank its sand cannot hold slides off it** (`SAND_MAX` in
  `auto-course.mjs`). Wherever two levelled pads stand at different heights
  with too few cells between them, the graded ground is a bank: green 4 and
  the tee of 5 behind it are 0.86 apart over a cell or two, and no grading
  settles that. The game then adds a pin's terrace, a lip and the scoop.
  Hole 9's greenside bunker, on the bank below its green, reached 0.59
  against `HOLD.sand` 0.55 (the test names hole 1, because every hole shares
  the estate). So a bunker whose ground is steeper than 0.42 anywhere under it
  moves to the nearest spot that isn't, within 4 units and clear of greens,
  tees and ponds. Failing that it is left out, and the bake's log says which
  hole lost it. Two of Äppelgården's moved; the first three clubs bake as
  before.

**The country's floor covered the low ground** of every automated club, and
none of the suites could see it. The Nordic theme's surround is a flat disc
at y −0.55 under the whole hole. The border is levelled to nought, and
inside it the scanned land falls lower: 30% of Båstad, 19% of Halmstad, 2%
of Falsterbo and 55% of Äppelgården lay under the floor. There it was drawn
as a pale plain over the greens and water, which is why the plan and hero
views of every estate looked washed out. `render.js → tuckSurround` now
lowers each floor vertex on a real hole under the lowest ground in the
triangles round it. `shader-tests.html` → "the floor under an estate"
checks every corner, side and middle of the floor's triangles. Tyresö and
Sveg stand clear of the floor, so they never showed it. To look for it on a
new club, render an eye view over its lowest green
(`turntable.html?…&views=eye&eye=x,y,z&at=x,y,z`).

### Reading Lantmäteriet's aerial photo

Every club in Sweden is on it, so this is the pass that takes a traced or
OSM course closer to the ground as it is (first done on Sönnertorp,
v1.427.0). Ortofoto is 0.16 m, CC BY 4.0 (EU High Value Data), flown every
few years; the owner's Geotorget account has **Ortofoto Nedladdning** since
2026-12-17, so the same login as the laser works (the cloud proxy adds it
for dl1.lantmateriet.se; locally `~/.netrc`). **It shows people, cars and
homes**: its terms are the ones for products with personal data. Keep every
PNG in scratch and commit only coordinates read off it.

1. **Find the flight**: `https://api.lantmateriet.se/stac-bild/v1/search?bbox=W,S,E,N`
   (WGS 84) lists items per 2.5 km sheet and year; take the newest
   `orto-*` flown in leaf-off spring if there is a choice (April: the hay
   rough is bleached and the mown grass stands out). Each item's `data`
   asset is a 640 MB cloud-optimised GeoTIFF.
2. **Read only the course**: `python3 -I tools/trace-kit/cogwin.py <tif url> E0 N0 E1 N1 1 out.png`
   (SWEREF 99 TM, level 1 = 0.32 m) fetches just those tiles over range
   requests and writes the origin beside it. A course spanning two sheets
   is two calls, pasted side by side. Needs `tifffile`, `imagecodecs`,
   `scipy` and `scikit-image` from PyPI.
3. **Read greens, tees and bunkers by eye**, in laser px, off gridded
   close-ups. Colour does not tell sand from April hay (both about L 160),
   so a sand detector finds rough; eyes find every trap in minutes. Write
   them into the club's `photo.json` with the photo's origin and ponds.
4. **Fairways from the mown grass**: `tools/trace-kit/photo-fairways.py`
   keeps what is greener than hay, smooth and lighter than wood
   (G−R > 11, local spread < 9, lightness < 116), drops ponds (they pass
   as fairway on colour; the laser grid had returns over them too), gives
   each pixel to the nearest hole line within 30 m, and keeps the patches
   that touch it. Re-run the club's `make-trace.py` after it. In April the
   mown band is fairway and first cut together, so the fairways come out
   generous; par 3s keep their apron (`skip=`).
5. Check it over the photo before baking, the way the trace was checked
   over the map: a hole line that misses its fairway band is a hole drawn
   wrong. Sönnertorp's routing held; only 10's tee was moved.

### Each tree's kind, off a flight before leaf-out

The laser says where a tree stands and how tall, not what it is, and a share per
club (`CLUB_TREES`) puts pines where birches grow: Vreta was 40% pine and is 12%,
Vesterby and Omberg about a tenth. In a photo from April only conifers are green.
`mosaic.py <club> --year <year>` fetches it, then
`python3 -I tools/trace-kit/kinds.py <club> look=<folder>` writes each tree's kind
and draws its verdict on the photo; `--dry` only draws. A new club needs a line of
limits in `CLUBS` there: start from a club flown the same spring and look. A bare
tree over green turf passing as a pine wants a lower "dark"; missed pines in a
bluish photo want a lower "blue". **Run it after every full bake**, which writes the
trees anew. Birch against other broadleaves is still a share.

### Bridges and public roads

OSM lacks most of the bridges a player remembers. Follow each stream near play
on the aerial (60 m tiles at 4 px/m are enough to see one, then 16 px/m to
measure it) and add it to `EXTRAS.<club>.bridges` in `bake-scenery.mjs`: from,
to, width and a look out of `DECK` in scenery.js (`wood`, `grey` weathered
planks, `dark`, asphalt `road`, stone-edged `slab`, green matting `green` and
`greenrail`). 26 went in with v1.537.0. The deck reaches on until it lies on
the bank, because the game's ditch is wider than the real one. For the eye
only: a ball goes through it.

`scenery.lanes` are the public roads from OSM within 40 units of a hole, joined
where OSM cuts them: `[width, marks, ways, speed, line]`. The tar stays paint;
the game lays white lines on it (`LANES.UP` 0.06, any lower and the ground comes
through) and sends at most four cars along at the road's own limit.

### Huts, shelters and what stands by a tee

- **OSM lacks what is smaller than a house.** Two ways to find it: roofs in the
  laser points (flat or evenly sloping, 2 to 12 m, 2 to 5 m up, no building
  there), and a 52 m tile of the aerial round every tee for what the laser
  misses. Measure on 14 px/m with ticks: the shadow tells a roof from a slab.
  Look for the duplicate first: a "new" roof may be a house whose box is off.
- `EXTRAS.<club>.buildings` takes the huts (`shed`, `hut`, `booth` white with a flat roof),
  `props` the rest: `slabbench` (Landeryd's bench and bin on concrete), `gazebo`
  and `net` with their metres, `picnic`, `notice`.
- `erratics` are boulders on mown ground and the only one of these a ball
  meets (Umeå 3): a `crag` that scenery.js draws in granite. The rest is for the eye.
- Left out on purpose: frost covers and winter mats, which are there in April only.
  Walls and doors are picks, since an aerial shows only roofs.

### Hedges and fences

- OSM has next to none. The laser does: points 0.6 to 20 m up that stand in a
  line at least 8 m long with nothing 1.5 to 3 m to either side. That gave about 90 lines on
  18 clubs, and the aerial tells which is a hedge, a wall, a fence or a roof's edge.
  A wire fence is too thin for it.
- `EXTRAS.<club>.runs`: `[kind, [[E, N], …]]` with `hedge`, `paddock`, `plank`,
  `guard` (road rail) or `wall`. For the eye only; a ball goes through.
- A field of kind `pasture` in `FIELDS` is out of bounds like a crop but stays
  grass, for a paddock with its own fence (Äppelgården 16, and its horses).

### Ditches, and long grass off the same flight

- **Give every club `ditch: 0.5`.** OSM's streams on golf courses are nearly all
  dug, two to six metres wide, and without it the game draws none under 13 m from
  lip to lip. Loftahammar has 0.6, for a bunker beside one.
- `trace-kit/april-hay.py` finds the grass left standing, which is straw in April
  while what is mown is green (Omberg), or holds rings read by eye (Linköping,
  Vårdsberg). Crop fields and first cut are straw as well: look at its picture.
- `sedge` in a `-land.json` is reeds with no paint under them; `reed` paints the
  ground, which is a lime strip along a pond.
- Bake clubs that share a laser sheet (the Landeryds and Vesterby, both Vidbynäs)
  one after the other: two downloads of the same tile break each other.

**A ditch from OSM can lie ten metres off** (Vårdsberg 4, 2026-12-26: "Greens
are heighten?"). The green had its real height; the ditch ran along the top of
its own bank, 8 m too near, and the green ended in a drop. When a green looks
raised, compare the ground 4 to 12 m out as well as the green itself.
`python3 golf3d/tools/bake-ditches.py <club>` moves each line to the lowest
ground beside it, and `bake-banks.py` goes after it. `--all --dry` lists how
far off every club's are, and `ada:1,5` moves only those lines. Check each
against the photo first, as some were traced from it. Done for Vårdsberg, Åda,
Vesterby, Vreta and both Vidbynäs; Umeå's one doubtful line by a hole (4 m) was
not clear on the photo and stays. Look at the bridges and at the water by each
green afterwards: a creek is not laid where it touches a green or a tee.

**Never let `%g` or a spreadsheet print a northing** (2026-12-26). Drottningholm's,
Knistad's and Vidbynäs North's hand-read houses, bridges, yards and crags were
saved as `6.57921e+06`: rounded to ten metres, so they stood up to five off and
nobody saw why. Look for `e+0` in `bake-scenery.mjs` after writing coordinates
from a script.

**Water on one side of a green planes only that side** (`Green.leave` in
`bake-banks.py`, 2026-12-26). A ditch 11 m off used to take the bank away all
round, and some fifty greens lay flat with the ground: Sönnertorp 6 stands a metre
and a half up on its east. Each direction has its own room now. A green the
height model has lower than the grid is lifted to the grid's level, or it ends in a
pit, but its dry sides keep their own ground: the hill behind Vidbynäs North 11
was planed off until 2026-12-26. Measured then, 336 greens are 8 cm off on average;
the worst stand in the water, where the game needs a strip of turf.

**Water in the land round a course is a sheet of its own** (`waterSheet`,
render-horizon.js, 2026-12-30). The map says what each point is, not where a shore
goes: blue painted on the points ran up every bank in peaks ("what's with the blue
here?", Sveg 1). The points are now sunk as the bank's colour, and a level sheet, a
step wider than they are, lies over them, so the ground coming up through it is the
shore. Look at Sveg 1 from (55, -2) towards (80, -30).

**A field at the property's edge goes on past it** (2026-12-28). Crops are traced
to the edge and stopped there, against bright meadow, on 13 clubs. `addLand`
(render-horizon.js) now asks on every bearing which crop stands just inside and
carries its colour out some 20 to 50 units; `farmland` leaves no verge or stalks
along that side. Trace a field right to the edge and it does the rest.

**Patches must be whole, not cut into squares** (2026-12-29). `straw.py`,
`april-hay.py` and Falsterbo's `make-land.py` cut a patch into 60 m squares, as a
ring cannot have a hole. Every outline is softened, so each cut drew a green line and
Falsterbo lay in a grid. Run `python3 -I golf3d/tools/trace-kit/untile.py <club>`
after any of them, then `bake-scenery.mjs`.

**Outlines are rounded when drawn, not in the trace** (`rounded` and `grow` in
`scenery.js`, 2026-12-26). The traces step in cells of a metre or more, and the
ground's texture was filled all or nothing by the texel, so every patch of long
grass, heather and dune grass had a saw's edge from the high camera. `grow` lays
a distance ramp instead. Two marks in the map's A channel that meet at a path
must do so where B is nought: the ramp between them passes through other
materials' marks. When a new cover is added, look at it from five units up
behind the ball, not only from the tee.

### Lining OSM up with the photo (`photo` in a recipe)

First done on Landeryd Masters, and the cheap way from 1 to 2 for any club OSM
maps hole by hole. OSM is traced off older imagery and sits a metre or two
off on one hole and six on the next, always the same way within a hole.

1. Bake at 1, then draw the club file over the photo mosaic (greens, bunkers,
   tees, discs; the frame is `E = frame.e - x*m`, `N = frame.n + z*m`).
2. Bunkers are the ruler: find each one's blob of sand in the photo and take
   the offset. The offsets on one hole agree within half a metre, and that is
   the hole's `photo.shift`. White sand can be found by brightness alone;
   ordinary sand has to be read by eye.
3. Look at every tee in a close-up. A line often starts beside the mat, not on
   it: `photo.tee`. Pick the lines whose lengths match the card's yellow tee.
4. `photo.water` moves every pond and stream, where OSM's water is off as well
   (Umeå, 3 m). `photo.skip` drops a way the photo has not got. `photo.lane: { 18: 90 }` keeps
   the first 90 m of 18's line free of trees, for a tee cut into a wood.

`trace-kit/mosaic.py <club>` fetches the photo (`--year` an older one, for a
course that has closed) and `trace-kit/photo-check.py
<club> <club> ov green tee trees sand` does steps 1 to 3: the overlays, and
the sand offset hole by hole, white sand or ordinary. A club that is off by
the same amount everywhere needs only `shift.all` (Vreta Kloster, 1.9 m). Run
`sand` again after the rebake: every hole should come out under a metre.

What OSM lacks can be traced beside its own holes: a recipe may have both
`holes` and `trace` (Vreta Kloster has no fairways in OSM). A trace read off
the photo needs no georeferencing: note the points in metres from the mosaic's
corner and let `trace-kit/photo_trace.py` turn them into WGS 84.

A recipe with a `photo` also bakes the river (an OSM water relation, laid as
level tiles, `rivers`), centres areas on their middle, and spends the tree
budget outwards from the holes instead of on the tallest wood.
`G3.reliefGrid` brings the ground down to true height, so any absolute height
in a club file has to be scaled with it: the river first came out buried.
A new club also moves two totals in `tests.html`: the course and hole counts
("Course data"), and the shop, whose prices have to stay at 60 to 80% of all the
stars (README → "The economy"). Two eighteens at once put it under.

caddee.se/klubb/<name>-golfklubb (the names are on /karta; the lengths of
every tee are in the page's `__NEXT_DATA__`) has a card and a drawing of every hole for every Swedish club, and
the cloud environment reaches it. The drawings are Caddee's: look, never copy.

**The ground model is the laser ground, already made** (checked
2026-12-17, the owner asked whether it is a better floor). Lantmäteriet's
Markhöjdmodell (`stac-hojd/v1`, collection `dtm-cog`, 1 m, one GeoTIFF per
25 km² sheet; `cogwin.py` reads it as heights to an `.npy`) against the
ground the pipeline grids from the 2025 laser points at Sönnertorp: mean
difference 0.00 m, spread 0.03 m, 98% within 0.1 m, worst 0.58 m, though
the model is dated 2020. So it is no more exact. It would save
downloading and decoding the point cloud for the ground (the laser would
still be needed for trees), and it fills under buildings and water. What
the floor in the game shows is set by the game's own grid (one height per
5.5 m), not by the source.

## Byvallen, Svegs GK

Its long grass is a `meadow` (green in the straw): all straw it lay beside hole 1
like a rug, and in the club's June pictures there is no straw on the course.

All nine share `svegGround()`. The [scorecard](README.md#home-turf-real-holes-v13990)
uses club lengths. The game uses the distance to the pin, which can differ
from the route around a dogleg. The hand-built estate is preserved at
`golf3d-sveg-handbuilt`.

**Source and scale.** Laserdata Nedladdning, skog © Lantmäteriet,
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), Byvallen,
30 July 2022. The derived model filters overhead wires, grids ground heights
and return strengths, and estimates crowns. The survey also used the club
guide, playing notes, Golf Pad, the [Byvallen boundary](https://www.openstreetmap.org/way/181275873)
and [forest edge](https://www.openstreetmap.org/way/574473136)
([© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)).
Keep all raw points, imagery, photos and building returns out of the repository.

**Frame.** Use the exact survey controls in `laser-forest/js/byvallen.js`.
Tee 1 at N 6876750, E 471859 maps to (3, 0). Its green is at (54.69, 0).
The rotation uses that pair and 5.5 m per unit for every horizontal distance.
The spline in the baker only locates the old mowing corridors and props.
Ground and trees go straight from SWEREF 99 TM into the rotated frame.
Ground heights are baked at 2.5× (played at 1×, `G3.reliefGrid`) with a grid interval of 2.75 m. Trees retain
their own vertical scale. The canopy texture drives the forest floor.

**Rebuilding.** Run `node golf3d/tools/bake-sveg.mjs --report` from the
repository root. It uses the processed `laser-forest/data/byvallen.bin`.
Only to regenerate that input, run `node tools/bake-byvallen.mjs <local-tile>`
against the original COPC file. Run the Laser Forest suite as well.
The golf bake levels tees, limits fairway grades and fades the boundary
to meet the surround. Close to the pin it fits the scan with a plane
of up to 1.6% grade before the game levels the last 1.32 m.

**Keeping the scan's shape (v1.428.0).** The owner: "I want finer quality,
but we can have smoother geometry where it doesn't matter … there is a
crease / lower ground left to the hole on map 1 … that is now mostly flat",
and "I want the geometry". Three things in the bake had planed it, all
left from when the course was played at 2.5× height:

- a full 3×3 blur over every height (now a third of it: `--smooth 0.35`);
- a slope limit on all ground of 0.5 baked, a true 0.2, which shaved every
  bank and crease steeper than that (now `--talus 1.125`, a true 0.45,
  under `REAL_HOLD.rough`), and fairways held to a true 0.096 (now
  `--mown 0.7`, a true 0.28, under `REAL_HOLD.fairway`);
- a box, x 11–30 and z 10–25, held nearly flat for three hand-drawn swale
  troughs on 7, right on the real crease beside 1. Box and troughs are gone;
  the ditch on 9 keeps its box.

Measured against the scan (local relief: height less a 22 m blur, inside
the stakes), the ground was 0.35 m rms off and is 0.14 m now; the worst
10 × 10 block went from 1.12 m to 0.58 m, and what remains is the levelled
greens and tees. The renderer draws ground within four units of a
fairway, five of a green or tee, at the grid's 0.5 (2.75 m) and the rest of
the estate at 1.0. Bot with hands, 8 rounds: 41.0 before, 40.5 after. The 155 overlapping discs trace
about 91% of the mown mask. The correction for 2 replaces four discs with
ten, giving 161 on the same ground. Green
tiers and sand sit above this paint in the surface lookup.

**Greens and sand are traced, not read off the scan** (2026-12-23). The
greens had been ovals of about 35 m where the real ones are 15–30 m, 6's
stood 12 m from its place, and some "sand" in the scan's dark spots was
shade. `tools/traces/sveg.json` holds the nine greens and 20 bunkers (2, 3, 5,
1, 1, 2, 0, 4 and 2) as rings in SWEREF 99 TM, read off the 2020 and 2023
aerials; two years side by side show what a shadow hides in one. The bake
turns them into `shapes`. A bake with `--report` prints the green and pin
numbers typed into `courses.js`. Each green gets a mown surround of two
fairway discs. A hollow under sand in mown ground is held to what fairway
holds (`sinkLaserSand`, `mownLip`).
Treat the individual tree species, props and stream edges as estimates.

**Round Sveg** (2026-12-23, off the 2023 aerial and the owner's photo from the
air): the main road, the car park with its cars, the village road, a stubble
field, the houses across the road and the clubhouse, under `land` in
`tools/traces/sveg.json`. The bake writes them as `scenery`, as another club
gets from OSM. The clubhouse (`svegclub` in `scenery-props.js`) follows the club's picture of
the ninth: two dark red storeys, tiles, a glazed veranda on posts. Roads out
there are a mesh (`roads`), not paint: the country outside the stakes is
another material and takes no paint. `blocks: []` keeps the bushes off, which
are most of what scenery costs; the lot is six draw calls.

**Tall grass** (`land.hay`; the owner: "shouldn't Sveg at least have some tall
grass in some areas?"): the pale, uncut ground on the 2023 aerial and the
owner's own photo from the air, which is the hollow between 1, 8's green and
9, a strip along the road left of 1, behind 1's green, the bank right of 2 and
the meadow past 9. The holes in the pines have none: the club's pictures show
short dry turf to the trees, and heath under them.

- The stock Bogey drive on 1 at 0.06 radians right carries about 159 m
  and finishes around 193 m on the regular ground. Compare a recorded
  finish with total distance. Keep the horizontal scale fixed.
- Hole 2's two decks stand in line on one straight raised bank, 16 m apart
  and 0.25 m different in height by the height model (the owner, 2026-12-23:
  "a bit higher and aligned on the same ridge"; it had a metre between them and
  the red one 2.5 m to the right). Two short green nets on steel posts stand
  left of it, one by each deck, in the club's photos and three aerials. The
  bears are about half a metre tall. All nine tees are banks 0.5–1.7 m high.
  Sources: Lantmäteriet's 1 m height model, its aerials from 2016, 2020 and
  2023, and the pictures in the club's banguide (looked at, never copied).
  The hand-built pairs of pines at 54 and 70 m frame 12–14 m
  openings. The baker adds estimated neighbours to the thinned scan and
  removes the false mowing on the right meadow. Keep the 41° lens.
  The property lines and distant boundary are invisible. The woods are playable. There are no rakes.
- Check the trees around 150 m on 4 in the scan before placing any by hand.
- The crossing on 7 is dry. The only water at Sveg is the short ditch on 9.

## Equipment on real courses

The clubs' lengths go by a handicap (the owner, 2026-12-23: "As you improve in
handicap, can you also improve the length of the clubs? … interpolate between
boogey and scratch"). Under Settings & help during a real hole: **Auto** (the
default) follows the golf handicap (README → "Handicap"), read as each hole
loads; **Bogey**, **Scratch** and **Tour pro** are fixed; **My own** is a
handicap on a slider. The device remembers the choice. `G3.realHcp` is the
handicap in play and `G3.realBagAt(h)` its bag (`realClubs`, courses.js).

The bogey bag stands at handicap 54, scratch at 0 and tour at +5, and a
handicap between them gets the blend. A real bogey golfer is about 20, and
until v1.500 the bag stood there and nothing grew from 54 to 20; the owner
wanted every step to count ("gradually improve from 54 to 0"). Nobody is
shorter than bogey, which would put the par fours out of a new player's
reach. The range, fictional courses and mini golf keep their own
gear, because their holes are drawn round it. The bogey and scratch driver
and three-wood totals use the men's tee shot and two-shot benchmarks from the
[USGA Handicap Manual](https://www.usga.org/etc/designs/usga/content/rule-book/handicap-manual-2016/rule-14370.html)
as design targets. A handicap alone cannot predict an individual's distances.
The tour carries, driver to PW, are TrackMan's
[PGA Tour averages](https://support.trackmangolf.com/hc/en-us/article_attachments/7349802113051).
+5 for a tour player, the tour's roll, and the other iron and wedge distances
are game choices. Putting and accuracy use the
same rules for every length.

| Full shot on level fairway, m | Driver carry | Driver total | 3W | 5i | 7i | 9i | PW | SW | LW | PT (green) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bogey | 160 | 183 | 155 | 135 | 118 | 101 | 82 | 64 | 45 | 22 |
| Handicap 27 | 183 | 206 | 178 | 153 | 134 | 111 | 93 | 73 | 51 | 22 |
| Scratch | 206 | 229 | 201 | 170 | 149 | 120 | 103 | 81 | 57 | 22 |
| Tour pro | 251 | 275 | 241 | 187 | 165 | 141 | 129 | 104 | 77 | 22 |

The flight is a real club's too (the owner, v1.419.0: "fix the ball path for
all clubs for the different ranges for realistic golf"). Each club leaves the
face at a real launch angle, not its loft, carries its own drag, and comes
down at a TrackMan-style apex and landing angle, then checks with its own
bite (`CONFIG.AIR.REAL`, `realClubs`' 4th number). Carry / apex / landing:

| Bogey | Driver | 3W | 5i | 7i | 9i | PW | SW | LW |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Launch | 12.5° | 11.5° | 13.5° | 17.5° | 22° | 26° | 30° | 33° |
| Carry, m | 160 | 140 | 125 | 110 | 94 | 78 | 61 | 43 |
| Apex, m | 22 | 20 | 21 | 21 | 21 | 19 | 15 | 11 |
| Landing | 35° | 38° | 42° | 45° | 47° | 49° | 50° | 50° |

Scratch carries 206 / 182 / 160 / 140 / 113 / 98 / 77 / 54 m, apexes of
25–30 m (lob 14 m), landing 39–54°. Its lift falls off as the swing gets
quicker (`AIR.REAL_LIFT`), so faster does not balloon. The tour bag carries
251 / 222 / 177 / 157 / 135 / 124 / 100 / 74 m, apexes of 28–39 m (lob 22 m):
a few metres over the real ones, as the launch angles are shared. To re-fit: change the
targets, refit the rows at 27 and +2.5 as well (halves of their neighbours,
there to keep a blend within a metre of its card), fit `cl`/`cd`/power and bite per club on a flat real fairway, and
the card test in tests.html checks the carries and totals still hold.

On real courses everything is life size (the owner, v1.415.0: "All life
size, ball too"): a 42.7 mm ball, the club at address, and a 2.15 m flagstick
with a 0.53 x 0.30 m cloth over the playing surface. The cup is cheated up from
108 mm to 150 mm (3.5 balls across, 4 inches deep; owner, 2026-12-16) so firm
putts drop fairly on a phone screen. The putter is calibrated for 22 m
before the extra drag on slow rolls. Shot playback runs at 42% (`CONFIG.REAL_PLAYBACK`), and slower
still for putts and shots near the green (`REAL_NEAR_PACE`).
`CONFIG.REAL_M` holds the dimensions in metres. Course distances stay in
surveyed metres. A rolling ball crossing the lip must enter free fall even when
the cup is shallower than the ordinary step-down threshold. Test a 1.5 m putt
with a 32% pull, then repeat it with 55% tempo loss. The weaker stroke should
roll short.

Measure the pull to the full-power mark. On a level Home Turf green
at a stimp of 8.5, 25% of that travel rolls about 1.5 m, 36% 2.5 m and 60%
5.5 m; a quicker or slower green moves those by a few tenths of a metre.
The same pull gives the same power at every distance. This leaves less
travel for long putts. The power readout still shows club power.
`swing.puttPower` converts the pull to power and `puttPull` places the
flag and grip. The distance table uses `long` to include drag as the ball
slows down. Read the slope separately.

For putting feel, compare each putter at the same share of its range.
Home Turf's opening is about one twelfth of Long Game's, and a full putt
travels half as far. Aim taps, the first 32 pixels of a drag and the
sideways error from a stroke therefore use one sixth of the angle. The
rest of a drag pans at normal speed. Timing still sets pace.

The ball falls into the cup at gravity's own rate (README → "The cup"). It
was 3.4 times that until v1.435, which took putts going seven metres past.
Now the middle takes a putt that would run two to three metres past, and the
edges less, as a real one does. Check firm putts at 60 Hz (play) and 120 Hz
(simulation), including a near miss on each side. Within four cup radii the
view eases to real time (`REAL_CUP_PACE`): this scale's gravity makes a drop
three times too quick to see. The flag, cup geometry and green friction stay the same; only the
speed a ball is called at rest is real-course (`REAL_STOP_SPEED`), which
adds about 0.3 m of roll-out, so the putter's power is 5.51 for 22 m.

The default follow camera sits about 3 m from the ball on an open
fairway and moves in to about 1.9 m for putts inside 2 m (`REAL_M.SEAT`,
a third of the old seat, because the ball is a third of its old size). It eases
between those distances from 12 m in. The lens stays the same and the
zoom control still reaches the wide view. Check a steep uphill tee and
a short putt with the corner bag visible when adjusting this camera.

### Green speed and fall

The owner, 2026-12-22: "putting should be a little harder and the ball should
roll a little slower. Perhaps increase stimp? Different per map, Sveg low
stimp but Åda a bit higher if the greens are flatter".

**Speed.** `CONFIG.REAL_STIMP.CLUBS` gives every club a stimp, 7.5 (Sveg) to
10.5 (Falsterbo). `physics.sitOf` turns it into the speed under which the
grass takes hold of a putt. A quicker green lets go for longer, so the same
putt starts slower, takes longer to die and turns more. `HOLD` is the same at
every stimp, so a slope that kept a ball still does. The numbers are picks: flatter
greens and bigger clubs are quicker. No club's measured speed is in there, and
the scale is softer than life (a stimpmeter's push rolls about 7 feet at 9.5).
On the green the pin tag shows the stimp where it shows the wind elsewhere.

**Fall.** A green has the shape the 1 m height model gives it, bank included
(`tools/bake-banks.py`, patches in `raw.fine`; `raw.shaped` lists the holes).
Until v1.503 the bake levelled every imported green and the game raised the
same dome on each, up to 50 cm with the pin on top. A friend of the owner's,
2026-12-23: putts "som borde gå nedför stannade och vice versa, upphöjda greener
var platta". Of the 3, 5 and 7 m putts with a real rise or fall over 6 cm, 61 to
70% went the right way; now 99 to 100% do. Things to know:

- Directions are real, steepness is not quite. The owner wanted putting "slightly
  easier again", and a true slope breaks a putt sideways where the dome never did:
  with true slopes a putt aimed straight at the pin dropped 56% of the time from
  3 m at Vreta (100% before). So a green sloping more than `MEAN` (2.4%) on the
  whole is made gentler, shape kept, and no spot is over `STEEP` (4.5% an axis).
  From 3 m a straight putt always drops again; from 6 m about 20% do at Åda and
  Mariestad (35 to 45% before). To put more height in, raise `MEAN`.
- The last 1.3 m round the pin is still level: `seatLaserTurf` gets the shaped
  holes and lays its `calm` mask on them, out to 1.1 units if the green reaches that
  far (0.75 made a 3 m putt break hard at the end). Banks stop at `HOLD`, which a ball rests on.
- The scan has the real bunkers in it. The bake fills them level with their
  lips, since the game digs its own.
- Beside water the bank starts inside the green, or the last metre is a step.
- A green the model has no heights for would keep the old dome (none does since
  v1.511: three lay across the seam of two height sheets, now read as one), with the mean fall from `tools/bake-falls.py` laid across it
  (`raw.falls`, `greenFall`).

`auto-course.mjs` runs the bake for a new club, which also needs a line in
`REAL_STIMP`. Sveg and Tyresö keep the slopes of their own bakes.

To measure a change here, play the same putts with errors in the pull and the
line, from 1.5, 3, 6 and 10 m. Short putts should drop as often as before; a putt
aimed straight at the pin should drop about half the time from 6 m on Åda, and
seldom from 10 m.

## Wind, lies and the look of a club (v1.436.2)

- **Wind moves the ball on real courses and nowhere else.** `G3.windOf(hole)`
  gives the metres a second and the bearing, from `CONFIG.REAL_WIND`: one
  prevailing wind per club, varied a little by hole number. It is the same every
  time a hole is opened, so a record is always set in the same wind. A new club
  needs a row in `REAL_WIND.CLUBS`, or it gets `OTHER`. Only the drag reads the
  wind; the lift stays with the speed over the ground, because a tailwind that
  thinned the lift made drives *shorter*. `FELT` 0.6 scales it: at 6 m/s a
  160 m drive goes 143 into it and 179 with it, 8 m sideways.
- **The winds are estimates**, set from where each club lies (Falsterbo out on
  its spit the strongest, Sveg inland the weakest), not from measurements.
- **A side slope turns the shot downhill, a facing slope lifts it**
  (`CONFIG.SLOPE_LIE`, `physics.lieTilt`), on the long game and real courses, for
  shots that fly. A wedge turns about five times as much as a driver. The lie
  chip says so before the shot ("Pulls ← 2°").
- **A traced club names its own theme** (`tools/auto-clubs.mjs` → `theme`):
  `falsterbo` links, `tylosand` pines, `skane` parkland, `bjare` open farmland.
  The tree species come from `CLUB_TREES` (courses.js), picked by position. The
  shares are a reading of how each club is described, not a survey.

## Power lines

Sveg, Tyresö, Vreta and Linköping have one each (`courses.js → powerLine`, one `[x, z, height]`
per pole). Give it the poles only: it turns each crossarm to split its bend,
and `render-props.js` runs the wires to the next pole's own ground, height and
arm. Until 2026-12-22 each wire ended at the height of the pole it *left*,
so it missed the next one by up to 7 m wherever the ground fell.

- **Read the poles off the raw laser tile, not off OSM or an aerial.** Keep the
  unclassified points (class 1) in a strip along the line and plot their
  height against the distance: the wires are thin curves that peak at every
  pole, and a tower's crossarm is a tight row of points across the line. OSM
  had missed the Tyresö tower beside Hole 1 (a 540 m span), and the traced
  Sveg poles ran up to 30 m off the real strip.
- **Run the line past the property at both ends**, or it stops at a bare pole
  in the middle of the view.
- The canopy model has a "tree" at each pole. `clearPoles` drops it.
- A span is culled as a whole (`render.js`), or its wires vanish when the pole
  they start at is behind the camera.

`shader-tests.html` → "every power line reaches the pole it runs to" holds
the joints at Sveg and Tyresö.

- **A scanned club's line is `poles` in `bake-scenery.mjs`** ([E, N, height]).
  `trace-kit/poles.mjs` prints what stands along a line in the laser tiles.
- **Look for the line in the newest aerial before drawing it.** OSM still has
  Vårdsberg's two, which neither photo shows, and Sönnertorp's is gone as well.
- Vreta's line is newer than the scan, or was cleaned out of it. Its 13 m comes from the
  length of its shadow, against that of a Linköping portal the laser measured
  in the same summer's photo.

## Sand

A theme without `sand` draws it white. Each club has its own shade
(`themes.js`, the list after `landeryd`), judged from the bunkers on both
flights with Landeryd's marble as the white. The game renders a tint paler than
it is written, so check a picture: Umeå's orange-brown sand is `#c08c68`.

## Tyresö Golf

`tyreso` and `tyreso-back` are two cards on the same `tyresoGround()`.
The current Tee 40 survey gives 32 out and 33 in. A saved round on the old
one-hole preview is kept as `tyreso-preview` so a nine-hole record can be set.
The old stars and play history stay in the save.

The two stitched tiles 65700_6825_25 and 65725_6825_25 are derived from
Laserdata Nedladdning, skog © Lantmäteriet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The survey combined Golf Pad, Caddee, and waterways and power lines from
[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

Tees, greens, mown outlines, bunkers, streams and ponds are traced in
`tools/traces/tyreso.json` off Lantmäteriet's 2025-05-31 aerial (tees 7, 11
and 13 off the 2021 and 2023 flights). Fairway 1 is off the 2019-07-20 flight:
in 2025 the club had a building site beside holes 1 and 2, and only the last
65 m of a 180 m fairway was mown. The other fairways are the same in both.
Look at an older summer flight (`mosaic.py --year`) before tracing a club that
is being rebuilt. The owner found the fairways, rough and
greens off; the older positions sat 5–20 m out and the fairways were straight
bands of one width. To change the ground, edit the trace, then run:

```sh
node tools/bake-byvallen.mjs <65700>.laz <65725>.laz --box 683550,6572000,1500 --out <private>.bin
node golf3d/tools/bake-tyreso.mjs --bin <private>.bin --report
```

**The 5th's green stands over an open ditch** (the owner, 2026-12-31: "the
green is on a height right!"). Its top was right to a hand's breadth, but the
bank towards Fnyskdiket was up to 1.6 m too high, because the ground layer
keeps clear of water and the old coarse grid was left there. A stream marked
`open` in the trace is part of the scan instead: `bake-banks.py` lays its real
banks, `creekLobes` digs its bed all the way, and nothing cuts it off beside the
green. Use it where a scan shows a ditch with clean, mown sides.

The private input remains outside this repository. The generated course
module is sufficient for play. The origin is N 6572720, E 684990, with
+x south and +z west. The horizontal scale matches Sveg, with 2× relief
and a 4.125 m grid interval. The baked grid has a level patch of radius
2.4 units around each pin. The greens' own shape and banks lie over it as
patches (`raw.fine`), off the 1 m model like the other clubs':
`python3 golf3d/tools/bake-banks.py tyreso`, after every bake and after moving
a tee or a green. Before v1.534.0 most stood lower than in reality (the owner
wanted 4's more on a hill: 5 cm over the ground 4 m out, 59 on the model, 40
now, as banks and tilt are held to what a ball can rest on). Straight putts
from 6 m drop less often for it, 24% against 59; from 3 m all still do.
A tee with its half width and half length in the trace gets its true level too.
The knoll between tee and green on 6 is one of `KNOLLS` there. From the tee an
eye at 1.7 m just grazes its top, so the green is hidden in life; the game's
camera stands higher and sees more.

The greens and bunkers have their real outlines (v1.488.0), read off the same
photo as `greenRings` and `bunkerRings` in the trace. After changing those,
`node golf3d/tools/bake-tyreso.mjs --shapes` writes only the shapes, the holes,
the water and `land`, and needs no laser. A full bake drops the `raw.horizon` line and redraws a few trees:
copy only the fields you meant to change into the file that is there. Sand is easy to pick out by colour (red above green); where a tree's
shadow lies over it, draw by hand. An outline must be seen whole from its
middle point, so a bent bunker's middle is the point inside it that sees the
most, and the horseshoe on 9 is two rings. The turf mesh is refined round
every bunker: a mesh coarser than the hollow left pale gaps along the sand.

Its fences (`tyresoFences`, props `net` with a `line`) are read off the
aerials of 2019 and 2021: a pale line is the base, and the posts' shadows give
height and spacing. The iron one left of the old first tee is 4 m of wire
netting in two runs with a gap, with a red rail fence across the path, and the
third tee has another on its left. The owner's photos (2026-12-23) settled the
look: slim grey-green posts, long stays at the ends and the bend. The first
tee's was taken down before the 2025 photo; the owner wants it kept. The tee is
the strip along it in the 2019 photo; the oval 17 m north was a putting green. The 70 kV
line's masts are steel lattice with three crossarms (`powerLine(…, 1)` →
`addLatticeMast`), seven wires each, not Sveg's wooden poles. For
more detail: YouTube Zgg4IriWOwo is drone footage of this course, and
PrhGBT6wJ3o and sIF5i2QLWto are rounds on it (look, never copy). The pond by 18 is one
L round the green, as the drone shows it: `pondLines` in the trace, its
middle line with a radius at each point, beside `roundTrees`, the six round-crowned trees by 11 and 18 (`--shapes`
writes both). 
What stands round it is `land` in the trace ([E, N], off OpenStreetMap and the
2019 and 2023 aerials) and goes out as `scenery` for `js/scenery.js`: paths,
car park, houses, cars, the pump hut and the fountain. OSM also has the flats
now being built between the path and the road; they are left out, as the owner's
photos are from before. From the owner's scores (v1.534.0): the brook along the
wood on 2 (2 m wide, off the leafless 2021 photo; `thin` in `streams`, no reeds),
the kiosk by the bridge at 7 (`hatch`: a dark roof some 5 m square with gravel in
front is all a photo shows, red boards and the hatch are a guess), a dense edge
behind 3's green (a `spruce` ring that is `among` the tall pines) and the road
south of 3 with lines and cars (`roads` with `driven`, scenery.js). The reeds are `sedge`, green cards on both banks of the
creek and a little way out in it (`reedBelts`), with no paint under them.

Kinds of trees: in the aerial of 2021-04-08 birches are bare and only conifers
green, so `trace-kit/tree-kinds.py` tells them apart (run it after a full bake).
The dense forest the owner remembers "in some areas" is two spruce plantations,
9 m tall and 2.5 m apart: `spruce` in `land`, drawn as rows of `spruce` trees
with boughs to the ground on the side play is on. Other edges stay open.

The club's own
map shows hole 1 shortened by the building work; the game keeps the full hole.

There are 23 sand inlays. Neighbouring tees and
greens are close at 7/13 and 15/16. Preserve the surveyed centres.
Fit the pads and sand around them. Keep the red domes inside each tee’s
mown radius when viewed from any hole. The stream runs in level reaches
between crossings. The narrower level apron on 5 leaves room to grade
the fairway into the creek. The bake smooths the narrow banks, then the course
builder carves channels and checks each bank against its neighbours.
Sample each pond centre against the rendered bed. Keep grass below the
water and use 16-bit or wider inlay indices when cutting the rough.
The creek is laid by the shared helpers (section 8). The brook's white water (FLOW) and wide
mud banks are drawn for a 5.5 times smaller world and turn a life-size creek
milky, so both are off or narrowed on real holes.

The theme is `tyreso`: Nordic with a cooler, darker rough and `meadow`, which
gives Sveg's patches at under half strength and no lichen. The short par 4 on 9 is reachable from the tee. The opening and closing holes
share the row of deciduous trees along Fnyskbäcken. The baker uses nearby
crown heights and offsets the trunks onto the bank.

Run the green and par tools with all three IDs, including `tyreso-back`.
Inspect tee and approach views, especially 3 and 5 at Sveg, the bridge
between Tyresö 4 and 10, and the peninsula on 18.

## Äppelgårdens GK (quality 2, traced from the photo)

Hallandsvägen 400, Båstad, east of the town toward Hemmeslöv; about
0.7 × 0.8 km (OSM way 1070276612, bbox S 56.42205 N 56.42823 W 12.91476
E 12.92792). The club's site says it is a former golf course: a disc golf
park since 2025. The game rebuilds it as it was in the 2019 course guide
(`banguide_print-maj-2019.pdf` on appelgarden.se, which the cloud
environment's network allows), on Lantmäteriet's 2025-03-22 scan (25a011,
tiles 62525_3700 and 62550_3700), where the greens, bunkers and ponds still
show. 18 holes, par 70 (35/35), architect S. Mårtensson. Yellow tees
CR 67.1 / slope 126, red 65.6 / 121.

| Hole | Par | Hcp | Yellow | Red | Green D×B | Plays |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 4 | 7 | 332 | 314 | 15×20 | north; long pond left of the approach |
| 2 | 4 | 11 | 281 | 272 | 21×17 | north |
| 3 | 5 | 5 | 437 | 412 | 19×21 | south; pond left of the green (18's moat) |
| 4 | 3 | 13 | 105 | 100 | 20×21 | south-west |
| 5 | 4 | 17 | 229 | 201 | 19×11 | east, then right (south) to the green; out of bounds beyond |
| 6 | 3 | 9 | 134 | 115 | 18×13 | north-west; out of bounds left |
| 7 | 4 | 3 | 288 | 271 | 20×14 | west along the south boundary |
| 8 | 4 | 15 | 297 | 253 | 15×14 | east |
| 9 | 4 | 1 | 342 | 327 | 26×11 | west; the kidney pond right |
| 10 | 3 | 14 | 139 | 123 | 18×14 | north; out of bounds left |
| 11 | 4 | 8 | 298 | 282 | 23×15 | east; the kidney pond right |
| 12 | 5 | 12 | 405 | 390 | 21×16 | north; a burn round the green's left and back |
| 13 | 3 | 2 | 163 | 146 | 18×17 | west-south-west; pond right |
| 14 | 4 | 4 | 328 | 298 | 13×16 | west-south-west; the hook pond off the tee |
| 15 | 3 | 6 | 157 | 126 | 20×14 | west; out of bounds beyond |
| 16 | 5 | 16 | 435 | 416 | 21×13 | east-north-east along the north boundary; big fairway bunkers |
| 17 | 3 | 18 | 105 | 105 | 20×18 | south |
| 18 | 5 | 10 | 389 | 354 | 22×25 | south-south-west to an island green in a ring moat by the clubhouse |

**All of it is read off the 2020-06-02 photo** (v1.456.0): the last flight in
Lantmäteriet's archive with the course clearly in play
(`mosaic.py appelgarden --year 2020`; 2022 and 2024 are fading).
`trace-kit/appelgarden/make-trace.py` holds the coordinates, in photo metres.
The lines come out at 328 286 441 103 224 132 292 300 346 / 120 301 406 164
332 160 442 98 388 m against the yellow tees above; 10 is the one that is short,
and its tee is on the only mat the photo shows.

- Only five rough hollows were long grass in 2020 (`HAY` in `land-use.py`).
  The newer photos are pale all over because it is no longer mown.
- The photo has a nineteenth green at (712, 180) that matches no hole in the
  guide. It is left out.
- **Ponds on a slope need `photo: { level: true }`.** The game draws a pond as
  one box of water at the lowest ground round the box, so the pond by 9 and 11
  was three puddles and 18's moat was dry. With `level`, the bake raises the low
  ground round each pond to the height of its banks, and joins ponds that touch.
  Falsterbo has it since its channels were drawn (they were half empty before).
- **Ponds with a sharp edge: `photo: { cutBanks: true }`** (v1.459.0; the
  owner: "the water … to have a bit of a sharper edge"). The bank drops steeply
  to the water (`pondDrop`, under Sönnertorp), the water is dark and solid to its line
  (`CRISP` in `WATER_FS`), the shoreline is packed finer, and the ground under
  it is drawn at 0.25 units, or the line comes out as saw teeth. Needs `level`.
  Landeryd's three have it too (v1.461.0: "similar improvements"), and since
  the real-outline pass Linköping, Vreta, Vårdsberg, Omberg and Sönnertorp.
  Falsterbo has it too, with `brim: 0.5`, because its channels stand nearly full
  and its land is flat. A cut pond's shore tiles are fine on their own: never
  add a second grid over the pond's whole box (`laserBanks`), it made Falsterbo
  2.5 times as heavy. A path that crosses
  such a pond gets a plank bridge by itself (`bake-scenery.mjs`), or it runs
  on under the solid water. What Landeryd
  taught: the game takes the level from the bake (`pondY`), because a pond cut
  next to it dragged Vesterby 17's two metres down; ponds near enough for one's
  box to reach the other are baked as one; a burn stops at the dam, or its bed
  is a notch the water stands over; and a pond in the outermost 12 units keeps
  the old way, since the ground there is eased to the border's level.
- **18 is built from the owner's photos**: the footbridge from the east, the
  boulders by it and by the pond at 9 and 11, the gravel path and the decks on
  the three cabins are `EXTRAS` and `TRACED` in `bake-scenery.mjs`. The grass
  in one of them is burnt yellow: the owner said not to copy that. The others
  look out from the first tee, over the pond from the ninth's fairway, and down
  18 to the clubhouse.
- Still missing: the stone walls, the rough patches of wild growth between the
  holes, and the wavy mowing on 18's fairway.

## Sönnertorps GK (quality 2, traced from the photo)

Karpa Gada 198, Båstad, on the Bjäre peninsula west of the town (about
56.4225, 12.7728; the hamlet of Sönnertorp at 56.4249, 12.7349 is a
different place). Twelve holes, par 72 over 18 (13–18 replay 1–5 and one
more), Tommy Nordström 2001, on old farmland cut up by stone walls. OSM has
nothing of it. The club's site (sonnertorpgolf.se, added to the cloud
environment's allowed hosts) links no course map, but its WordPress media
list (`/wp-json/wp/v2/media?per_page=100`) holds one:
`wp-content/uploads/2024/03/sonnertorp_bana_karta.jpg`, 627 × 449. The
scorecard (`Scorekort.pdf`) gives par and the 54/42 tee lengths; the local
rules give out of bounds on the left walls of 1 and 7 and the right of 11,
and a power line over 6 and 7.

| Hole | Par | 54 tee | Traced (v1.457.0) | Plays |
| --- | --- | --- | --- | --- |
| 1 | 4 | 325 | 318 | north-west from the car park, over the road, out of bounds left |
| 2 | 4 | 368 | 341 | north-north-east up the walled strips |
| 3 | 5 | 438 | 462 | south-south-west from the top corner |
| 4 | 3 | 167 | 168 | north-north-east |
| 5 | 4 | 235 | 228 | north-east |
| 6 | 4 | 281 | 282 | south-west round the inside of the arc, past the ditch |
| 7 | 4 | 334 | 324 | north then east round the outside of the arc, out of bounds left |
| 8 | 5 | 457 | 457 | south from the top corner |
| 9 | 3 | 103 | 103 | west |
| 10 | 3 | 135 | 132 | south over the pond |
| 11 | 4 | 280 | 275 | north-east past the second pond, out of bounds right |
| 12 | 4 | 287 | 283 | south, home to the clubhouse |

**All of it is read off the 2026-04-23 photo** (v1.457.0), by eye, by
`trace-kit/sonnertorp/make-trace.py`; the club's map only says which green is
which. What the photo settled, and what it did not:

- **The club has changed the course since the card.** The photo shows a new
  green in the top corner (photo 478, 150), and 8's fairway now mows on to 9's
  green. The game keeps the twelve holes of the map and card, which is what
  the lengths and pars belong to: 3 and 8 start from the lawn round the new
  green, where the card's lengths put their old tees, and 8 has a short apron
  of ours before its own green. Redo 3, 8 and 9 when a newer card turns up.
- The round lawn by the clubhouse (641, 665) is the putting green. 10's tee is
  the mat beside it, by the road.
- Nine of the twelve tees are on a mat the photo shows; 5, 9 and 11 are placed
  by the card's lengths.
- The stone walls are `DRYSTONE` in `bake-scenery.mjs`, read off the same photo
  with their gaps, and drawn by `drystone` in `scenery.js` as one lumpy strip
  with stones piled over it near play. They are scenery: a ball rolls through.
- The pale tall grass between the mown strips is `traces/sonnertorp-land.json`,
  from `trace-kit/straw.py` (by colour).
- The clubhouse is drawn after stills of the club's own hole films (YouTube
  TpGRv5yOQOo; 2 to 9 have one each, and they number an older layout). Those
  show a power line on wooden poles over 6; the 2026 photo has neither poles
  nor their shadows, so it is left out. The two flags' places are a pick.

What was new about it, for the next club:

- **The map's red lines are not all routes.** Each label has a pointer, and
  some pointers run along a hole and some only point. The thin brown
  centre-lines inside the fairways (visible at 4× zoom) are the routes:
  follow one through the gaps in the walls from green to green, and check
  its length against the scorecard (all twelve came within ~10%).
- **Where the laser has no return is water.** The intensity grid is NaN on
  open water, which outlined both ponds without guessing.
- **Find the pads automatically.** Local relief (height minus a 15 m blur)
  above 0.22 m, flat inside, 40–2500 m², gives the tees and the raised
  greens; plotted back on the club map through the fit, they say which
  green is which (`trace-kit/pads.py`).
- **The intensity and relief images are row-0-south.** Draw them through
  `np.flipud` (relief.py does). An unflipped render cost a pass here.
- **From the owner's photos** (28 Dec 2026, v1.575.1; never in the repo): a
  boulder with an oval green plate by every tee (`teeStones`), the stone wall
  under the sixth tee (`faces`; the bank behind it is `WALLED` in
  `bake-banks.py`), the wood by the first with old spruces along its edge and
  birch inside (`conifers`: a line, how near it a scanned tree is a spruce, and
  how close to set more), the wall across the first with its gap, the range
  shelter's pale vault. Two lattice masts behind a green are not placed: the
  photo does not say where they stand.
- **Two wind turbines stand on the south-west edge** (OSM nodes 2819396196
  and 2819397050: Vestas V39, 60 m to the hub, 39 m rotor), about 60 m
  from 1's green and by 4's tee. Since v1.425.0 the pipeline reads every
  OSM `generator:source=wind` node inside a club's ground into the club
  file (`turbines`: x, z, hub and rotor radius in units; OSM's `height` is
  to the blade tip, so the hub is that less half the rotor unless
  `height:hub` is mapped). `autoGround` makes each a `turbine` decor, clears
  the laser's "tree" at its foot, and `render.addTurbine` draws it life size
  with the rotor turning (`R.rotors`). Båstad has two in OSM, but outside
  its ground.
- `gold: true` makes a club's long grass (`hay`) waist-high wild grass gone to
  gold, all nodding one way: Sönnertorp's hills in July, off the owner's photo
  of a mown path between two walls of it.
  Its card (`goldCard`) is painted in fine stems like the other clubs' straw; any
  change to one belongs in both, or Sönnertorp is left behind as it was once.
- `wind: [x, z, radians]` lays the trees that stand open (`courses.js` →
  `bendTrees`: five or fewer within 19 m) over to its lee, stem and all, under
  a crown combed to one side (`render-trees.js` → `combed`). The west wind is a
  guess off the coast, the owner's photo shows only that they lean one way.
- `pondDrop` is how far under its bank a cut pond lies, 0.045 (25 cm) unless
  said, on every scanned club since v1.640.0: the laser has 20 to 50 cm at the
  edge of nearly every pond, and half a metre straight down was a black wall.
  Where the edge of its box has a low spot the pond lies deeper by itself, down
  to 0.09 (`layLaserWater`). Check with `G3.audit.hole` → `water-spills`.
- **Ponds whose boxes overlap come out of the bake as one, at the lowest bank of
  them all.** Falsterbo 2's lay 1.2 m down with the marsh's channels. `pondsApart`
  (courses.js) gives one that stands by itself its own level.
- Every cut pond has tussocks along its line where the bank is rough
  (`dressPonds`, render.js), but not where `edging` is over 0.6. The banks'
  heights were right all along (laser, 17 clubs: 0.2 to 0.7 m a metre out); it
  was the clean line that made a pond look like a hole punched in the lawn.

## Landeryds GK, Masters (quality 2)

Bogestad, south-east of Linköping (58.3617, 15.7101). Masters was Norra until
it was renamed; opened 1990, par 72. OSM maps a
line from each tee; the recipe takes the yellow ones. Laser 21c011
(2021-03-26), photo 2025-06-22, card and hole drawings from Caddee.

- Built against the card (yellow, metres): 303/304, 308/311, 152/152, 515/510,
  450/448, 357/360, 147/148, 278/290, 331/331, 350/354, 99/100, 475/471,
  440/427, 314/315, 141/141, 493/497, 112/118, 306/318.
- All 41 bunkers were found in the photo and sit within about half a metre of
  it. They are filled with crushed white marble, so the `landeryd` theme has
  its own `sand`. Classic's next door are ordinary sand.
- The river east of 4 and 5 is Stångån, the Kinda canal's reach.
- 18's tee stands under trees and cannot be seen in the photo; it is OSM's.
- Bot with hands, 8 rounds: 44.6 out and 45.3 in. 10 is the hard one (6.0): a
  dogleg over the pond that takes three shots at bogey length.
- The railway east of 6 and 13 has a railcar pass about every two minutes.
- Off the photo (v1.461.0, `LANDERYD` in `bake-scenery.mjs`): seven fountains,
  the stone chute and weir at 13, the jetty at 14 and three plank bridges.
  Classic shares them.
- Off photos of the club on GolfPass, Hole19 and Top 100 (v1.462.0; looked at,
  never copied, no files kept): the ponds by 1, 13 and 17 are edged in dark
  timber, not stone, and a wall of upright boards holds up the bank under 2's
  green (`edging` 2 and `boards`). One more shows a creek dammed with piled
  stones below a green with bare rock behind; which hole is not settled.
- **The club behind 18 and Classic 1** is off the photo: the round restaurant,
  the red farm under tiles, the two-storey range, the car park (`LANDERYD` in
  `bake-scenery.mjs`, drawn by `scenery-props.js`). Picks: their walls and
  windows, which no photo shows, the flags' cloth, the parasols. The hall south
  of the car park was a building site, and is left out.
- Not in: the waterfall on 7 (reviews mention it; the photo does not show it).
  Classic's holes are rough in between.
- A rebake needs `bake-horizon.py`'s Python packages; without them carry the
  `raw.horizon` line over from the old file, as the bake drops it.

## Landeryds GK, Classic (quality 2)

Next door to Masters, par 70 (Södra until renamed). OSM has its ponds and
nothing else, so `trace-kit/landeryd-classic/make-trace.py` holds all of it,
read by eye off the 2025-06-22 photo. Which green is which was settled with
the drawings on Caddee and the yellow card.

- Built against the card (metres): 421/461, 150/145, 340/336, 142/144, 331/338, 290/303, 401/412, 267/266, 148/149, 441/442, 338/347, 302/307, 146/146, 307/338, 117/120, 402/406, 130/127, 317/329.
- **1 is 40 m short of the card.** The back of its tee was a building site in
  the photo, so the hole starts from the tee that was there.
- The sand comes out within a metre of the photo on every hole. Two ponds OSM
  still has are grass now.
- 14's burn is traced; OSM has none.

## Linköpings GK (quality 2)

The old park course on the city's west edge (58.40, 15.56), par 71 now, 72 on
older cards. OSM has every hole, and its sand lies where the photo has it to
half a metre, so nothing is shifted.

- Built against the card (yellow, metres): 308/310, 353/351, 132/136, 445/446, 138/135, 463/459, 157/155, 335/325, 354/357, 480/454, 107/111, 295/296, 398/369, 518/511, 357/342, 137/135, 338/337, 384/387.
- 11's OSM line starts at the back tee in the wood; the yellow mat is 63 m on.
- A mapped "fairway" in the middle is the dry practice field, left out.
- The clubhouse, the motorway to the north and the university and offices
  round the course come from OSM (`town`, section 8, "Scenery").
- The clubhouse, range and cars are `EXTRAS.linkoping` off the 2025-06-21
  aerial. No picture of the house was found (Hole19's are other clubs), so the
  dark walls are a pick. A `looks` box of 'none' takes a town's blocks too.

## Landeryds GK, Vesterby (quality 2)

Vesterby Links by lake Stora Rängen south of the city (58.24, 15.67), par 71.
OSM sits 2 to 3 m north of the photo all over, 5 m on the fourteenth.

- Built against the card (yellow, metres): 487/487, 346/350, 328/328, 334/332, 101/104, 299/295, 258/294, 157/155, 348/348, 463/440, 146/137, 468/470, 295/297, 365/364, 161/159, 344/346, 112/110, 433/483.
- The lake is laid as level tiles (`big water`): packed like a pond it took
  700 KB. The canal's line through it left the grid and came back, and used to
  be drawn straight across the course.
- 18's tee is on the spit between the ponds, 50 m short of the card.
- 17 plays over water all the way (v1.461.0; the pond had lain in a pit). The
  marsh behind it and the pond in front are baked as one.
- The road and the village come from OSM (section 8, "Scenery"); what each house
  looks like is `EXTRAS`, mostly picks.
- **The long grass makes this course**: mown strips through open meadow.
  `land-use.py vesterby by=grain east=0 north=2.5` finds it almost exactly in
  the June photo. `TENDED` keeps it off the village's lawns. It is straw, not
  `meadow`: the pictures of the course on top100golfcourses and GolfPass are
  golden, and show the brown sand the `vesterby` theme has.
- A granite post with a navy board stands by every tee (`S.hallsten`, off a
  film's still of 15's). Which side of the tee is a pick.

## Båstads GK, Gamla banan (quality 2)

Boarp, on the ridge west of Båstad (56.428, 12.788), par 72. OSM has nearly
all of it. Laser 25a011 (2025-03-22), photo 2026-04-23.

- Built against the card (yellow, metres): 446/443, 276/277, 334/332, 118/127, 297/299, 357/358, 344/348, 357/356, 366/372, 281/281, 150/153, 492/491, 469/470, 154/159, 373/369, 342/328, 144/142, 514/518.
- Each hole has its own shift off its sand, up to 4 m; after it the sand lies
  within about a metre. Eight tees were moved onto the mat the card means:
  OSM's lines for 1, 2 and 18 started 40, 80 and 50 m too far on.
- OSM has 2's fairway as a tee. That and two bunkers are traced
  (`trace-kit/bastad`).
- OSM has no water here. The pond on 5, the one by 8's tee and the small one
  on 8 are traced too, and drawn with `cutBanks`.
- The black post mill by 1's tee is `S.mill`, its size and place off the photo
  and the rest after films shot there. The laser takes it for a tall tree:
  `photo.noTree` ([E, N, metres]) in the recipe keeps one from being planted.
- The farm round the clubhouse, the car park and the paved road through the
  course are `EXTRAS` and `TRACED` in `bake-scenery.mjs`, the walls `DRYSTONE`.
  White walls under orange tiles are a pick for all the farm.
- The tall grass is `trace-kit/straw.py bastad`. This rough is greener than
  Sönnertorp's, so the script has a rule for each club; a new club needs its
  own outline and rule. Look at its `look=` sheet.

## Falsterbo GK (quality 2)

Links on the tip of the Falsterbo peninsula (55.38, 12.82), par 71. OSM has
the holes, greens, sand and water, but fairways on fewer than half the holes.
Laser 25a001 (2025-02-16), photo 2026-04-22.

- All the fairways are traced off the photo (`trace-kit/falsterbo/make-trace.py`)
  and OSM's own are skipped. The par 3s have none but 14, which has an apron.
- OSM sits 1.1 m east and 1.3 m north of the photo everywhere; the sand now
  comes out within about a metre on every hole. 9's tee was on a mound beside it.
- The public road crosses 1, 9, 10 and 13, so their fairways break there.
- Tees against Caddee's card (its 62 tee): within 13 m, but 16 is 356/385.
  OSM's line for 12 started 60 m behind the card's longest tee, and is moved.
- The land is read off the photo by colour (`trace-kit/falsterbo/make-land.py`
  writes `traces/falsterbo-land.json`: beach sand, heather, reed, dune grass and
  the two coasts). `bake-scenery.mjs` turns it into marks in the turf map, so it
  costs no geometry but the reed cards. All of it still plays as rough. The
  photo has a cyan cast: the script's thresholds fit this photo only.
  Get it with `mosaic.py falsterbo 361150 6138900 362480 6140820`.
- The salt marsh by 4, 5, 11 and 12 is dark sedge (`reed`) with a rim of pale
  reed, which goes in `hay` with the dune grass. It was lime green all over.
- A green in April is as pale as straw, and the trace put dune grass on 12's.
  `longGrass` now keeps off anything but rough. After a new trace, look at every
  cup: `shader-tests.html` does, but only in CI.
- `sea: true` in the recipe lays the sea past both coasts as level tiles over a
  lowered bed; `render-horizon.js` (`seaSheet`) carries it on to the horizon,
  and `themes.js` has its colour (`sea`). It is not a pond: the ponds' spill
  check in `audit.js` skips it. Ground that is all sea bed is drawn coarse.
- The clubhouse (black, green roofs, white balconies), the lighthouse, the
  villas and 11's footbridge are `EXTRAS.falsterbo` in `bake-scenery.mjs` and
  shapes in `scenery-props.js`, drawn after looking at stills of the club's
  drone film (YouTube rwZPe0iotT4). Sizes are off the map, details by eye.
- Not in: the public road's traffic, the boardwalks to the beach.
- Bot with hands, 5 rounds: 12 and 13 are the hard ones, two over (measured
  with 12 at 465 m, before its tee was moved).

## Vreta Kloster GK (quality 2)

Ljungsbro, north of Linköping (58.53, 15.51), par 72, opened 1990. OSM is
1.9 m north of the photo everywhere, has no fairways (traced) and fills in the
wooded island in the eleventh's water (traced as a ring).

- Built against the card (tee 57, metres): 484/463, 295/294, 153/153, 350/354, 448/480, 372/377, 134/136, 325/331, 343/336, 336/340, 246/242, 439/432, 152/149, 351/344, 476/469, 143/144, 295/299, 330/323.
- 15 is a five on the card and a four in OSM (`par` in the recipe).
- Three of OSM's bunkers have been grassed over.
- The pay and play nine beside it is only ground and sand here.
- The long grass by the burns and in the hollows is `land-use.py vreta
  by=grain east=0`. The clubhouse is an old red grain store (`EXTRAS`).
  Umeå, Linköping, Omberg and Vårdsberg were tried the same way: there the
  script finds little but the edges of woods and roads.

## Vårdsbergs GK (quality 2)

Nine holes on the plain east of Linköping (58.41, 15.75), par 34. OSM has
everything but whole hole lines: at each dogleg it has a stub from every tee
and a shared rest, joined in `trace-kit/vardsberg/make-trace.py`. Its sand is
within a metre of the 2025-06-22 photo.

- Built against the card (tee 46, metres): 217/221, 311/333, 445/447, 140/143, 355/349, 161/156, 160/171, 435/431, 111/108.
- 7's back tee is on the road's verge, so the hole starts a few metres in.
- Two of OSM's bunkers are grass now.
- No rating was found: `handicap.js` has an estimate from the length.
- Clubhouse, yard and cars are `EXTRAS.vardsberg`: footprints and pale roofs
  off the aerial, red walls a pick (no picture of them was found; Hole19's page
  for the club shows another club's house).

## Omberg Golf Resort (quality 2)

By Vättern south of Omberg (58.257, 14.626), par 71. OSM has greens, tees and
half the sand; the routing, the third green, most fairways, the ponds and the
shore are `trace-kit/omberg/make-trace.py`, off the 2025-06-14 photo. Laser
22c009 (2022-03-13).

- Built against the card (yellow, metres): 313/321, 278/281, 370/371, 332/336, 155/156, 359/349, 327/333, 491/492, 120/121, 349/344, 159/159, 334/344, 121/121, 558/548, 140/144, 446/446, 399/406, 473/475.
- Vättern is open to the horizon on the west (`openWest`), some 15 m below
  14's green, with bare rock along OSM's cliffs. The owner's photos (August,
  2022 and 2026; people in them, so never in the repo) match 14's green, the
  red clubhouse and the turbines north of 4.
- Nine fields have crops. The one right of 3 is behind the out-of-bounds fence,
  as the owner described; which crop grows where is a pick.
- Tees cluster round the seventh green: 8, 16 and 18 start within 40 m of each
  other. The lengths settled which is which.
- The green between 6 and 8, the one by the range and the three beside the
  machine shed are practice greens, left as ground.
- No rating was found: `handicap.js` has an estimate.
- The inns, restaurant, car park and padel courts are `EXTRAS.omberg`: places
  off the aerial, looks off stills of the club's drone film (YouTube
  nkgCez_mZN4). `S.inn` has its porch on +w: turn the bearing by 180 to move it.
- From these two on the bake drops trees that stand on a roof in OSM (the
  laser takes a roof for a crown).

## Åda Golf & Country Club (quality 2)

A valley between wooded hills outside Trosa (58.931, 17.547), par 72; the owner
has played it four times. OSM has all of it, a metre or two east of the ground.
Laser 20c021 (2020-02-17), photo 2025-05-31.

- Built against the card (tee 57, metres): 324/330, 148/153, 344/343, 260/263, 342/341, 366/362, 434/433, 129/122, 486/488, 130/134, 331/334, 312/311, 323/324, 295/295, 486/486, 315/313, 167/167, 440/444.
- OSM's lines start at the 61 tee or behind it, so sixteen tees were moved to
  the 57 mat. The sand lies within about a metre of the photo after the shifts.
- 6, 9, 11, 13 and 15 have no sand to measure: their shift is read off the
  mown edge of the green.
- Theme `sormland`: Östergötland's grass, with pine and spruce on the hills.
- **Built from the owner's eight photos** ("That one we should really make
  great! Go all in!"), all in `EXTRAS.ada` in `bake-scenery.mjs`. They show:
  1 the clubhouse and lookout stairs from the range, 2 the flag row and car
  park from 18's fairway, 3 the 18th tee, 4 and 5 the path below the first tee,
  6 the first tee (oak, fountain, railed deck, dark hut), 7 the 15th tee, 8 the
  17th green under three black houses.
- Picks: where exactly the stairs stand, the cars, the oak's kind, the crops,
  and which trees fill the wood. Tee signs are the photo's, with 57 for its 61.
- The two stone trenches between 11 and 14 are `traces/ada.json`: OSM has them as
  ponds joined by streams.
- No stones on the pond edges: on these steep banks they stood out as shards,
  and the photos show grass and reed.
- Not in: the houses' gardens along 3 and 4, the wildlife fence right of 3 and
  the net of cart tracks in the wood. Long grass plays as ordinary rough.

## Umeå GK, Blå and Gul (quality 2)

Coastal forest on Lövön by Holmsund (63.716, 20.400). Three nines, two of them
in play as the eighteen each week; the game has Blå (par 35) and Gul (par 36).
Laser 26f036, photo 2024-08-27.

- Built against the card (yellow, metres), Blå: 142/142, 250/230, 310/309, 331/347, 495/490, 182/191, 455/460, 320/320, 138/140. Gul: 395/396, 329/330, 120/119, 329/344, 431/436, 122/118, 385/386, 490/483, 113/114.
- OSM has the lines without a par (the recipe's come from the card) and sits
  3 to 4 m east of the photo, water included (`photo.water`).
- The small dark spots by 4 and 5 are sand with wet black bottoms, not water.
- The white bunker left of the first green is not in OSM: `trace-kit/umea`.
- **Röd is left out**: OSM's nine lines do not match the card (a 243 m hole for
  the first's 314 m, nothing for the par 3 second). Look at the photo first.
- 2, 5 and 13 are the hard ones: narrow lanes and water (bot with hands, 5
  rounds: about two over each).
- No rating was found: `handicap.js` has an estimate.
- Clubhouse, cabins, yards and cars are `EXTRAS.umea`, off the 2024-08-27
  aerial. Red walls and orange tiles are from the club's pictures; the club
  flag's place is a pick.

## Loftahammars GK (quality 2)

Nine holes among bare rock and pine by the coast north of Västervik (57.909,
16.698), par 36. OSM has the property's outline and nothing in it, so all of it
is `trace-kit/loftahammar/make-trace.py`, off the 2025-06-03 photo. Laser 20c005
(2020-03-09).

- Built against the card (tee 58, metres): 406/420, 357/360, 291/300, 492/495, 338/345, 146/145, 317/315, 146/145, 378/380.
- The routing was settled with the drawings on Caddee. The green by the range,
  beside 9's pond, is a practice green.
- What looks like a bunker of red sand by 6's green is a muddy pond: smooth to
  the edge in the 2023 photo, and the laser has no return from it at all.
- OSM's farmland is one way over the whole valley, holes and all, so the two
  fields by 6 and 7 are in `FIELDS`. The crops are picks.
- **The surroundings** ("gotten a lot of love?", the owner) are in
  `EXTRAS.loftahammar`: the clubhouse with its veranda and red parasols (off a
  photo on GolfPass, looked at only), the range's bays and the red huts
  (loftahammarsgk.se), the greenkeepers' yard,
  village, solar park and padel court. `rock=230 least=45` for the bare rock.
- Picks: the houses' colours, and which outcrops stand up as rock (`crags`, all
  30 m or more off play).
- Not in: the church (31 m past the ground's south edge), the bog in the wood,
  the 63 tees that make the second time round a different nine.

## Åtvidabergs golfbana, Villa Baro (quality 2)

Park with big oaks round the old manor, down to Bysjön (58.195, 15.976), par 71.
OSM has the outline and the pond at 4; the rest is
`trace-kit/atvidaberg/make-trace.py`, off the 2025-07-01 photo. Laser 20c012
(2020-02-03).

- Built against the card (yellow, metres): 330/330, 444/445, 357/363, 138/143, 258/268, 315/311, 138/137, 293/293, 349/352, 297/296, 237/245, 463/457, 309/311, 288/279, 142/140, 343/338, 108/111, 454/457.
- **18's tee is on the spit in the lake**, and 15 is over the bay. Bysjön is
  open to the south (`openSouth`). OSM's outline of it is skipped for the
  traced shore: both at once lay at two levels.
- The mown lane and green between 10 and 14 belong to no hole on the card. The
  lane is drawn, the green is not. The short course by 1's green is left out.
- 15's green and the shore beside it were moved a few metres apart: the bank
  between them was steeper than the collar holds.
- The rating is Hole19's yellow (70.3 / 124); 1golf has a slope of 117.
- **The surroundings** are in `EXTRAS.atvidaberg`: the manor, the hotel wing (not
  in OSM), the yard, the long wall above 16, the hut and stone pier by 18.
  Sizes, roofs and places are the photo's; the manor's and hotel's fronts are
  off the pictures on villabaro.se (looked at only; that site is a script app,
  so its picture names are in its JS bundle). The manor's lake side is a pick
  below the first floor.
- OSM's roofs lie 4 m east of the photo's (`osmShift`).
- The bridge on 12 is an old stone arch (`bridges: [from, to, width, 'stone']`),
  off a still of YouTube uuScUZieymQ. It is a third longer than the real one:
  no creek is drawn narrower than about six metres (`creekLobes`).
- Hole19's pictures filed under this club show other courses. Do not use them.

## Mariestads GK (quality 2)

A par 73 in the woods by Vänern, from OSM, the laser scan and the aerials of
2024 and 2026. The recipe is `mariestad` in `auto-clubs.mjs`, its kit
`trace-kit/mariestad`.

- **13 plays to its new green.** OSM's hole line and fairway end at the old
  one. The 2026 photo has the new, so the hole is traced off it (444 m, card
  440). Check a mapped hole's length against the card before trusting its line.
- **A great lake** is `sea: true` with `lake` (rings) and `level` in
  `traces/<club>-land.json`, where a coast has `coasts`. `skip` the lake's own
  OSM outline, or it is laid twice. `sand` holds the bathing beaches.
- **The clubhouse** is `parkclub`, off photographs across 18's pond (looked at,
  not copied): grey boards, a white glass gable, a low white hall, three flags.
- **The long grass** is `make-hay.py`, the pale patches in the 2024 photo.
- **Each tree has its own kind** (`raw.kinds`): `trace-kit/mariestad/tree-kinds.py`
  compares the photo of 17 May with the one of 30 April, when only conifers were
  green. Kinds are 0 pine, 1 birch, 2 other broadleaf, 3 spruce. A full bake
  writes the trees anew, so run it again after `auto-course.mjs mariestad`.
  `trace-kit/kinds.py mariestad` does only the wood off play here.
- **The ditch** on 7 and 8 has `ditch: 0.5` in the recipe. Without it no stream
  is under 13 m from lip to lip, and it read as a river.
- **Round willows, water lilies, the solar park** are `oaks`, `lilies` and a prop
  in `bake-scenery.mjs`. The sand's colour is measured in the photo.
- **Forest floor** (all the pipeline's clubs) is drawn only under groves over
  600 m² (`GROVE` in `render-grass.js`): under single trees it was a brown stain.
  Courses in `COURSES` (`render-forest.js`) have the fuller one instead.
- **The share picture** is taken on the back nine, by the third item of its
  `CAMERAS` line in `bake-share.mjs`: 18 has the clubhouse and the lake.
- **No flyover** was found, and the club's own site is blocked from the cloud.
- **Picks, not measured:** stimp 9, the wind, the villas' walls, the flag.

## Kungl. Drottningholms GK (quality 2)

Par 72 on Lovön outside Stockholm (59.319, 17.861): the front nine open, the
back nine wooded. All of it is `trace-kit/drottningholm/make-trace.py`, off the
2025-05-31 photo; OSM's own greens, tees and fairways are skipped. Laser 21c031
(2021-03-23).

- Tee II of the card. Each hole is within 14 m of it (3 is the furthest off).
- **Trees** by kind from the leafless photo of 2023-05-09 (`kinds.py`). That
  flight is bluish, so its limits are wider than the other clubs'.
- **Long grass** is `land-use.py … by=grain` on 2025 plus the stands
  `april-hay.py` finds on 2023 and the first missed. `april-hay.py` alone saw a third.
- **The crown ditch** crosses 1 to 4, with seven bridges read off the 2023 photo.
- **The clubhouse** is `goldDark`: yellow with a grey roof, from a picture of 18
  across the pond on GolfPass (looked at, not copied).
- The club's own site answers with a bot check, so nothing was read there.
- **Picks, not measured:** stimp 10, the wind, the flag, the crops, the club flags' places.
- **Its ponds are brown** (`water` in themes.js), as Knistad's are: clay, on every aerial.

## Knistad Golf & Country Club (quality 2)

Par 72 round a manor outside Skövde (58.421, 13.944). OSM has the outline and
43 bunkers, so all of it is `trace-kit/knistad/make-trace.py`, off the
2024-05-17 photo, with Caddee's drawings for which hole is which. Laser 22b020
(2022-03-11).

- Tee 58 of the card. Each hole is within 12 m of it. 5's own tee is hidden
  under trees, so where it stands is a guess from the length.
- **It is 2024 here.** The 2026-04-30 photo has a large extension going up
  behind the manor. That photo is used only for the trees' kinds and the long grass.
- **The manor** is `herrgard`: yellow boards, white windows, orange tiles and a
  clock tower, off the tourist board's picture (vastsverige.com, looked at, not
  copied). That the wings are yellow too is a pick.
- The white villas between 6 and 7 are `atrium`, one low storey round a courtyard; the marquee by 18 is in both OSM and the photo.
- **The rating is an estimate** (71.6 / 133), from the white tee's 73.1 / 136.
- **Picks, not measured:** stimp 9, the wind, the flag, the crops, the red barns.

## Vidbynäs Golf, South and North (quality 2)

The golf club in Nykvarn: two eighteens, South (par 72) and North (par 70).
South is `vidbynas` and `vidbynas-back`, North `vidbynas-north` and
`vidbynas-north-back`. Up to the picks below, this is about South.

- **The holes** are traced in `trace-kit/vidbynas/make-trace.py` off the 2025
  photo, with the club's course map for which hole is which. 92 bunkers, each
  with its own outline. Lengths are within a few metres of the yellow card.
- **Before the rebuild.** South has been closed to have its greens redone. The
  photo is older than that, so this is the course as it was.
- **It went live before it was finished**, because the owner wanted a link to
  share. `CLUB_NOTES.<club>.building` is the text that says so for a club, on
  its page, both loading screens and the first tee (`game.js → realWip`).
  Delete the line when the club is done, as here.
- **The long grass** is `land-use.py vidbynas by=grain east=0 rock=0`, off the photo's
  own grain, and it makes the course: green play in pale meadow. A meadow with
  a green or a bunker inside it is one ring that goes in to the hole and out
  again (`joined`): the game fills each ring by itself, and 17's green was
  under hay the first time.
- **The buildings** are in `EXTRAS.vidbynas`: `lodge` is the clubhouse, off the
  club's flyover of 18 (white boards, dark roof, two glazed gables to the
  green); `church` is Turinge's; `estate` the manor; `row`, `cube` and `falun`
  the houses. The bbox reaches west of the course to take the manor in.
- **Picks, not measured:** stimp 10, the wind, the wall colours of the manor
  and the houses, the height of the church tower.

**North** (`trace-kit/vidbynas-north`, its own frame) is the forest course:

- 40 bunkers with their own outlines; a few are ovals, being half in shadow. An
  outline has to be seen whole from its middle (`shapes`), so a ring with an
  island in it, at 1 and 10, is two or three bunkers that meet.
- The ponds right of 6 and 7 and left of 10 are on the club's map. The photo
  shows reeds or trees there, held up by a stone wall, so the outline follows
  the wall (`edging`, share 1). 10's runs into the lake and is one pond with
  it, so it has no wall: it would go round the whole lake.
- The village left of 1 is OSM's own houses with a look each (`whiteDark`: light
  walls, dark roof). The granite is `crags` where the photo shows bare rock,
  and `land-use.py`'s rock.

### Flyover videos as a reference

Many clubs publish one short flyover per hole. They show what the photo cannot:
the height of the grass, the kind of trees, how deep a bunker is, stone edges.

- Search for the club's own channel and list its videos by hole.
- Look at the stills YouTube keeps for every video,
  `i.ytimg.com/vi/<id>/hq1.jpg` to `hq3.jpg` (a quarter, half and three
  quarters through) and `maxresdefault.jpg`. The watch pages stop answering a
  cloud session after a page or two; leave it there and use the stills.
- **Check that it is a film.** Båstad's one-per-hole "flyovers" and every
  "GSPro Course Flyover" are pictures from a golf simulator, somebody else's
  model of the course. They prove nothing about the real one.
- **Check which course the video shows** before using it. Vidbynäs has renamed
  and remixed its two courses, so an old "hole 1" is not today's hole 1. Match
  the bunkers and water to the photo first.
- Look only. No still, photo or drawing from a club goes in the repo.
