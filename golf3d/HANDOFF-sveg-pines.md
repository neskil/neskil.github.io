# Handoff: Scots pine model from the Sveg photos (WIP, not on master)

Branch `claude/sveg-pine-model`, cut from origin/master f8ec5623 (v1.412.0).
Not version-bumped, not merged, not yet looked at in a render. Delete this
file when the work ships.

## The ask

The owner sent a phone screenshot of the Sveg forest. The pines in it read as
stacks of flat, pixelated fern fronds, with the trunk visible right through
the crown. They asked for a better tree model, based on their reference
photos in `C:\ai\Sveg\` (kept out of the repo; never commit or upload them).

## What the photos show (2021–2025, Byvallen)

- **Scots pine** (most of the course): tall straight stem, bare for the lower
  50–60%, grey-brown fissured at the foot and orange higher up. The crown is
  narrow, about 0.3× the tree's height, with a rounded top. It is built from
  separate rounded clumps of needles at the branch ends. Branches stand out
  nearly level and turn up at the tips. The clumps are lit on top and dark
  beneath, with sky between them. Mid-dark green with a slight blue cast.
  Good shots: 20220726_122545, 20230724_121643, 20220727_150007,
  20220727_120538.
- **Silver birch**: white stems, airy light-green crowns, often in groups
  (20220726_130946, 20230722_150106).
- **Norway spruce**: the odd dense, dark cone down to the ground
  (20230720_144107).
- Under the trees: heather, lichen and blueberry ground (20230724_121643,
  20220727_145423).

To view the photos cheaply, make contact sheets with PowerShell's
System.Drawing. There is no PIL, ImageMagick or ffmpeg on this PC.

## Code path

Sveg trees come from the laser tree list (`courses.js` around line 11320:
`{ pine: true, still: true }` / `{ birch: true, still: true }`).
`render.js addTree` sends them to `R.pinePool` → `buildPineLOD`, which makes
instanced LOD 0 and LOD 1 with a GPU cross-fade. That uses
`treeShape('scots', v, 0|1, true)` (crown only) plus `scotsTrunkShape`. The
crown is placed at `crownY` and scaled `pineW × pineH × pineW`. pineW is
about 1.3× pineH, which the new code's `AY` undoes. The woods use
`treeShape('scots', sv, 1)` as a whole tree at uniform scale (`RX`).

## Done on this branch

1. `leafAtlas()`: two new cells in the atlas's empty bottom row:
   `ATLAS_CELL.pad` (a needle clump from the side, 256×128) and `rosette`
   (the clump from above, 128×128). Both are drawn by `brush()`.
2. `scotsPineTree` rewritten: whorls of three branches, each with a clump
   at the tip, and a second clump on the long lower ones at LOD 0. It adds
   dark inner clumps and a rounded dome of clumps on top, plus bark limbs at
   LOD 0. A clump is 3 quads at LOD 0 and 2 at LOD 1, about 300 and 80
   triangles per tree.
3. Removed `buildScotsTrunk`'s four upper limbs, because the crown now has
   its own branches. The lower deadwood stubs stay.

`node --check` passes. The audit is clean.

## First render (hole 2 tee and hero): NOT good enough yet

- **Tee view**: the crowns now read as thin, flat horizontal tiers, like
  pagoda layers or flat plates. They are not rounded puffs. Clumps are too
  flat: the pad cards are only half as tall as they are wide, and the
  rosette sits level on top. Next, make the clumps taller and rounder
  (aspect nearer 1:1, or use more cards). Add more clumps per crown. Draw
  the texture's tufts fuller so each one reads as a ball.
- **Hero view**: the far trees (LOD 1) are sparse, dark speckles. The whole
  forest looks thinned out and nearly black. Give LOD 1 more and bigger
  clumps, or keep a filled core, and brighten it. The old model's far view
  was denser and greener: compare it with the same command on origin/master.

## Next steps

1. Render before and after:
   `node golf3d/tools/turntable.mjs sveg --hole 2 --tile 900 --views tee,hero --weather clear --out <scratch>`.
   Also try an eye-level view (`&views=eye&eye=x,y,z&at=x,y,z`) close to a
   stand. Compare against the photos above, then tune:
   - crown width (`env`, 0.27)
   - clump size (`0.035 + 0.27*e`)
   - how lit the cards are (`shadeAt`), and the `pineLeaves` colours in
     `R.surf` around line 2667
   - whether LOD 1 matches LOD 0 in the cross-fade band
2. Check far LOD and the hero view for sparkle and holes. Check that
   triangle counts and frame time hold up with the full Sveg tree count.
3. Possible follow-ups: birch crowns from the same photos, and a spruce
   variant.
4. Ship as CLAUDE.md says: `node tools/bump-version.mjs golf3d minor`
   (gives 1.413.0, which the code comments already name), run all three
   checks, merge to master and push.

Local `master` at `C:\Users\msed\neskil.github.io` has diverged from
origin (9 local commits vs 13 on origin, from another session). Work from
origin/master or this branch, not from local master.
