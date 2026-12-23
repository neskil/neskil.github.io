# Building a golf course from a laser scan

Start with one recognisable hole and its neighbours. Keep a measured survey,
a list of visual decisions and a list of gameplay adjustments. Keep the raw
scan, EXIF, GPS tracks, private coordinates from photos, screenshots and all
source images outside the repository. Only publish permitted derived data,
original procedural scenery and notes. Record source dates and credits.
See [REAL-COURSES.md](REAL-COURSES.md) for the two Swedish estates and
[COURSE-FIELDWORK.md](COURSE-FIELDWORK.md) for a hole survey.

## 1. Establish the route

| Input | What to take from it | Cross-check |
| --- | --- | --- |
| Club scorecard and Caddee-style hole guide | Hole order, tee colour, par, dogleg, order and side of hazards, intended landing areas | Rotate to the direction of play. A diagram can widen a gap, straighten a bend or group several traps. Never fit the terrain to the drawing. |
| Orthophoto or high-resolution aerial | Tee corners, green edges, sand outlines, individual crowns, crossings and adjacent holes | Pick points in map coordinates at two zoom levels. A 20 m scale bar helps with edges, 50 m with context. Use a wider satellite view to check routing. A ten-metre pixel cannot resolve a five-metre bunker. |
| Classified laser returns and bare-earth hillshade | Ground level, bank height, hollow depth, skyline and canopy height | Inspect profiles down the route and across it. A tree top is usually offset from its trunk. |
| Public club photos and dated playing photos | Which parts of a green are visible, bare trunks, tree species, turf, tees, landmarks | Identify the camera position and direction first. Compare at least two viewpoints. A telephoto approach compresses distance. |
| Golf Pad and player observations | Actual line, lie, club and finish of a shot, recent changes | A recorded position can be several metres from a tee marker. Distinguish carry from total. |

Pick three or more well-separated fixed landmarks such as path junctions,
bridge ends and tee corners. Reserve another as a check. Compare errors in
metres. If the errors all point the same way, check the origin. If they grow
with distance, check units, rotation or screenshot perspective. If one
landmark disagrees, check the year and tee colour. Prefer the latest clear
evidence for a rebuilt tee or net. Mark guesses and keep contradictory
evidence in the local notes.

## 2. Prepare the ground

For the Swedish examples, open the local COPC LAZ tiles together in QGIS
in SWEREF 99 TM (EPSG:3006) with RH 2000 elevations. In the map viewer,
x is east and y is north. The survey JSON below uses **[north, east] in
metres**. Check the acquisition metadata for a new source and reproject as
needed. Cover the whole course plus the distant treeline. Stitch on a
common grid before extracting peaks, then check for a step at each tile seam.

Use [the Byvallen baker](../tools/bake-byvallen.mjs) as a worked decoder.
It has a fixed crop and writes the published Laser Forest model. For a new
club adapt the origin, extent, input tiles, output path and metadata in a
separate baker. Keep the private intermediate outside the tree.

1. Bin classified ground into 2 m cells, retaining coverage and mean return
   strength. Flag water separately. Exclude buildings. Inspect empty cells
   before filling from neighbours. Interpolation can bridge a ditch or
   smooth a small mound. Check ambiguous patches against a cross-section.
2. Subtract interpolated ground from vegetation heights. Inspect a 1 m
   canopy grid and remove sparse high returns along known overhead lines
   before finding local maxima. Estimate crown radius and height before
   thinning. Check a line of peaks against an aerial to distinguish a wire
   from a row of trees. Use photos to choose species and bare trunk height.
3. Compare return strengths within each flight strip. The Byvallen model
   normalises ground strength between the 2nd and 98th percentiles. A dark
   patch can be shade, a path, a ditch or sand. A bright patch can be sand
   too. Check the depression, outline, playing side and guide together.
4. Record actual metres before grading. Sample the crest and dip, both
   banks, each tee, the green centre and four edges. On a dogleg survey
   each leg separately as well as the direct chord. The straight line may
   cross woodland that no golfer plays through.

Derived Swedish scan data in this project uses Laserdata Nedladdning, skog
© Lantmäteriet ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
Keep the source, processing description and attribution with each new model.
Credit [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
when their mapping is used.

## 3. Measure a hole before building it

From the repository root, run the read-only tool on the included Sveg grid.

```sh
node golf3d/tools/survey-hole.mjs --sveg 2 --step 10
node --test golf3d/tools/survey-hole.test.mjs
```

For any new hole, save this example as a local JSON file outside the repo.
Replace the coordinates, feature names and sources. The feature list is optional.

```json
{
  "tee": [6877038, 471749],
  "green": [6877123, 471817],
  "features": [
    {"name": "red mat", "at": [6877049, 471761], "source": "2023 aerial"},
    {"name": "short trap", "at": [6877109, 471806], "source": "2023 aerial + club photo"}
  ]
}
```

```sh
node golf3d/tools/survey-hole.mjs --survey ../survey-02.json
node golf3d/tools/survey-hole.mjs --survey ../survey-02.json --model laser-forest/data/byvallen.bin --step 5 --json
```

Without a model the tool reports plan distances. With a processed
`byvallen-1` or rectangular `tyreso-1` binary it samples heights bilinearly
at cell centres, reads the containing cell's strength and water flag, and
reports a profile. Raw LAZ and image files must be processed first.
See `readGrid` for the little-endian layout. A value of 255 in the ground
strength channel means water. Missing returns may already have been filled.

For unit direction `(u, v) = (ΔN, ΔE) / distance` from tee to green,
`along = u·dN + v·dE` and `left = v·dN − u·dE`. Positive is the player's
left. The profile includes the tee and the features table includes both
endpoints. Each station looks half a step either way for crown peaks at
least 4 m tall within 30 m on either side. A null gap means an edge went
unobserved. A reported gap is peak spacing. Check branches, trunks and
the actual flight window separately. Two decimals make repeat runs easy
to compare. Accuracy depends on the source cells and picks.

**Sveg 2.** The straight chord is 108.85 m and the ground rises 2.33 m.
The club lists 115 m. Starting from the back of the platform explains most
of that difference. Those picks were 2–3 m off. Seen on the aerials and
the 1 m height model, both mats stand in line on one bank bearing 41°, 16 m
apart, with 0.25 m between them. The game follows that since 2026-12-23
(REAL-COURSES.md, Sveg). The short trap is about 91 m out, nearly on
line, with strength 0.98. The [club's approach photographs](https://www.svegsgk.se/banan/banguide/hal-2/)
and aerial settle the layout. For play it moves slightly short and left
to clear the enlarged green. The two rear traps move apart. The owner
remembered a single short net on log poles beside the yellow mat. The club's
photos and three aerials show two, on steel posts, one by each mat.

**Tyresö 18.** Use `[6572536,684624]` to `[6572546,684478]` with the
private stitched model. The two ends differ by only 0.09 m over 146.34 m.
The row of trees beside the stream and the pond around the green are stronger
visual cues than the slope. Restore thinned peaks selectively, placing
trunks on dry ground. Treat exact species and trunk positions as estimates.

## 4. Build and verify

Use one rotation and translation for the whole estate. Divide horizontal
metres by `CONFIG.LONG_M` (5.5). A 220 m line spans 40 units. Compare
the input chord of every hole with the game tee to **green centre**.
Keep the cup offset and the scorecard distance separate. Scale only ground
elevations relative to the local floor. Keep trees, poles, club powers and
distances independent of that multiplier. Grade the mown route locally
with [laser-fairway.mjs](tools/laser-fairway.mjs). Keep the rough, depressions
and bluff. Check every water surface against its bed.

Edit the baker and regenerate the game module. Inspect the reports and
review every generated diff. For an existing club use the applicable command.

```sh
node golf3d/tools/bake-sveg.mjs --report
node golf3d/tools/bake-tyreso.mjs --bin ../tyreso.bin --report   # REAL-COURSES.md → Tyresö Golf says how to make the .bin
node golf3d/tools/turntable.mjs sveg --views tee,plan,hero --tile 480 --out ../sveg-checks
node golf3d/tools/turntable.mjs sveg --hole 2 --views tee,approach --weather clear --out ../sveg-checks/detail
node golf3d/tools/green-check.mjs sveg tyreso tyreso-back
node golf3d/tools/par-check.mjs sveg tyreso tyreso-back
node golf3d/tools/human-check.mjs sveg --rounds 16 --landings
```

Use `estate.real` for the real-course equipment and `real: true` on the
catalogue entry. Compare the same weather, camera, tee, aim and bag. Test
both a good shot and a common miss. Check flag visibility, mat height,
crest sight lines, trunk clearance, runout, sand and the adjacent hole.
Inspect the fairway from the rough where mowing discs overlap. A useful
reference on Sveg 1 is the lie at `x=30.5, z=6.5`, facing the pin with
about 140 m left. Check the grass in motion too. When adjacent tiles
sample a stream or tee at different intervals, include the extra samples
on both sides of the join. Keep the rough and its grass on the same mesh
and taper the blades under the fairway.
Finish with the [repository checks](../CLAUDE.md).

## Handoff for the next survey

> Survey one hole plus both joins. Return the source dates, projection,
> tee colour, par, scorecard distance, named controls as JSON, measured
> profile, hazards in playing order, tree gaps and a short description of
> the view from tee and approach. Label each change measured, inferred or
> adjusted for play. Report unresolved conflicts and which image or site
> visit would settle them. Keep raw material local. Save comparison renders
> outside the repo. Record the branch, baseline commit, tests and remaining
> work so another session can repeat the survey.
