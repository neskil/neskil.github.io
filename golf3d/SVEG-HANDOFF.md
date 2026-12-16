# Handoff: Sveg putting, terrain and bunkers (2026-12-15)

Branch `claude/sveg-cup-green` (worktree `.claude/worktrees/sveg-cup-green`)
is **not merged to master and not live**. Delete this file once it ships.

## What the owner reported

1. "you still can't sink a putt, it just goes straight thru". A screenshot
   on Sveg 2 showed the ball resting inside the drawn cup and not holed.
2. Terrain where "you can see the polygons quite clear".
3. "The elevated green has disappeared … super flat", seen on Sveg 2.
4. "The bunker needs some depth as well. They are a bit too flat."

## What was found

- **The putting fix was never pushed.** `a288ebb3` (v1.409.2, "catch
  rolling putts": a rolling ball crossing the lip enters free fall even when
  the real-course cup is shallower than `C.DROP`) and the commits after it,
  up to v1.410.3, were on the local `master` of the owner's PC
  (`C:\Users\msed\neskil.github.io`, 9 commits ahead of origin), while other
  sessions pushed v1.411–1.412 to origin. On origin/master
  (v1.412.0) a headless sweep holes **no** putt on any Sveg green; with the
  fix, a centred putt drops even when it would have finished about 10 m
  past. That capture is generous; tune it only if the owner asks.
- **The green has not changed.** Physics heights at every Sveg green are
  identical from the laser rebuild (`72402467`) to today (Sveg 2's green
  is about 0.7 m above a 22 m ring round it), and turntable renders of
  live, local master and this branch all show the raised dome.
  Surfaces near the cup are flat on purpose (`keep` with CUP_FLAT). The
  likely cause is the close, steep real-course putting camera hiding the
  relief. Not resolved: ask the owner for a screenshot from further back.
- **The polygons.** The laser grid is 0.5 u (2.75 m) and in-play ground
  tiles are meshed at `res 1.0`. Each 12×10 tile computed its own vertex
  normals, so creases and tile seams showed in the lighting.

## What this branch does

1. Merges local master into origin/master (`64b123a3`, v1.412.1). The
   render.js conflict combines live's `batchLong` with the local
   `R.estateEdges`.
2. `render.js` `fieldNormals`: on real estates, the ground tiles and laser
   fairway discs are lit by the height field's own slope (central difference,
   one grid sample either side), not by mesh faces. The ball's surface is
   unchanged.
3. `render.js` `cutUnder`: a rough triangle whose corners lie in different
   fairway discs is kept only if its middle and edge midpoints are not all
   covered. Keeping every such triangle (from `a288ebb3`) drew a dark
   rectangle through the fairway short of the Sveg 5 green.
4. `courses.js` `sinkLaserSand`: each traced Sveg bunker gets a shared
   hollow (a `trough` along the oval's long axis, radius 1.3× the short
   axis, depth `SAND_SINK = 0.11` u, about 0.6 m). It goes into the ground,
   and `seatLaserTurf` passes it to the fairway discs and the sand, so the
   rim stays continuous. `green-check.mjs sveg` still passes every rule.
   Tyresö bunkers are not sunk yet.

## Still to do before shipping

- `node tools/run-tests.mjs golf3d` was started and had not finished.
  Then run the full checks from the root CLAUDE.md (`run-tests`,
  `check-site`, `check-merges`).
- Bump the version (`node tools/bump-version.mjs golf3d`), merge into
  master with `tools/merge-master.mjs`, and push. Then sort out the
  owner's local master, which still has the 9 unpushed commits. They are
  contained in this branch, so a fast-forward to the new origin/master
  is safe.
- Look again at Sveg 2 and 5 bunkers in play (the `approach` view):
  `node golf3d/tools/turntable.mjs sveg --hole 5 --tile 640 --views 'approach&near=10' --weather clear`.
- Optional: lower the in-play ground `res` from 1.0 toward the grid's
  0.5 if facets still show. That costs about 4× ground and shell triangles,
  so measure on a phone first.
