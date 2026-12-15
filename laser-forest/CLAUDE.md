# Laser Forest — standing instructions

Sweden's forest laser scan (Lantmäteriet's *Laserdata Nedladdning, skog*) in
3D. Opens on a published model of Svegs GK at Byvallen; anyone with a
Geotorget system account can pick any place in Sweden on the Data panel's map
and stream that tile's point cloud. Vanilla JS, three.js r128 from
`/vendor/`, laz-perf (WebAssembly) from `/vendor/laz-perf/`, no build step.
Read `.agents/AGENTS.md` first for the workspace-wide rules.

## Shape of the thing

| File | Owns |
| --- | --- |
| `index.html` | The page: meta, HUD markup, the ordered `<script>` list, then `LaserApp.start()`. |
| `style.css` | All of the chrome, carried over from the 3D Observatory's (`viz-poc/style.css`) minus its scene switcher, plus the Data panel and its map. |
| `js/shell.js` | `LaserApp`: renderer, loop, panels (Data, Controls), control widgets, legend, readout, orbit camera (turn, zoom **and pan**), file drop. Trimmed from `viz-poc/js/app.js`. Holds `LaserApp.VERSION`. |
| `js/scene.js` | The scene: the model, the streamed scan, eye-dome lighting, strip/replay/colour modes, the Data panel's contents. |
| `js/copc.js` | COPC point-cloud reader (header, VLRs, hierarchy, chunk decode via laz-perf, file and URL sources with Range + Basic auth). DOM-free; Node can `require` it. |
| `js/laser.js` | Ground grid (pull-push fill, 16-bit packing), flight replay timing, octree load order and eviction. DOM-free. |
| `js/byvallen.js` | The nine holes (SWEREF tee/green) and the reader for `data/byvallen.bin`. DOM-free. |
| `js/places.js` | SWEREF 99 TM ⇄ WGS84, the STAC tile search, web mercator, and `TileMap` (a small OpenStreetMap slippy map for picking a point). |
| `js/laser-worker.js` | Decode worker: one LAZ block in, typed arrays out. A pool of these runs. |
| `data/byvallen.bin` | The published model. Source, licence, what was kept and how to rebuild: `data/README.md`. |
| `tests.html` | Headless suite (`node tools/run-tests.mjs laser-forest`). Waits for its async checks before writing `#summary`. |

## Data, licence, logins

- **Published:** only `data/byvallen.bin`, a processed course-area model
  (ground grid, ground laser strength, tree list; no raw points, nothing on
  buildings). CC BY 4.0: the credit (product name, ©Lantmäteriet, processed,
  licence) is in the blurb, the Data panel and `data/README.md`. Do not commit
  raw tiles or point extracts: Lantmäteriet's terms make the publisher the
  GDPR controller for personal data in them.
- **Rebuild the model:** `node tools/bake-byvallen.mjs <tile.copc.laz>`
  (default `C:/ai/Sveg/y22e014-68750_4700_25.copc.laz`, kept outside the repo).
- **Finding a tile** needs no login: `api.lantmateriet.se/stac-hojd/v1/search`
  answers any origin (CORS `*`), collection `dsm-skoglig-copc`.
- **Downloading a tile** needs a Geotorget *system account* (not the personal
  Geotorget login) with access to Laserdata Nedladdning, skog. `dl1.lantmateriet.se`
  allows this site's origin with `Authorization` and `Range`. The scene builds
  the Basic header, clears the password field at once, keeps the header in
  memory for the visit only, drops it on a 401, and sends it nowhere else.
  Never store it (no localStorage, no URL).
- **The map** loads OpenStreetMap's tiles and credits them on the map.
- `?copc=<url>` opens any CORS COPC that honours Range without a login;
  `?at=<lat>,<lon>` centres the map there and looks up its tile.

## How the scene works (and what to keep when changing it)

- **Load order is the octree's.** Nodes load parent-first inside a point budget
  (Detail: 1.5 / 4 / 9 M), most-wanted first (projected size from the camera),
  and the least-wanted leaves are evicted to make room. Pure logic in
  `laser.js`, asserted by the tests.
- **Decoding runs in a worker pool**: laz-perf manages about 1.2 M points a
  second per thread. The worker gets the page's `?v=` and passes it on to what
  it imports.
- **Height above ground is per point, in the vertex shader**, from a ground
  grid built from the class-2 points as they arrive (4 m cells, pull-push
  filled, packed 16-bit into an RGBA texture). "Strip the forest" cuts against
  it. Lantmäteriet leaves vegetation as class 1, so vegetation means class
  1, 3, 4 or 5 **and** above the ground.
- **Frames:** everything sits in a local frame (x east, y up, z south). A tile
  that covers the model's centre shares the model's frame, so the holes and
  the model line up with it; any other tile gets its own frame, and "Svegs GK"
  rebuilds the model's. The orbit target is clamped to the loaded area.
- **Everything vertical is in one group scaled by the height exaggeration.**
  Labels are not; they are placed by hand at the scaled height.
- **Points render into a target with a depth texture**; the scene's `scene` is
  a full-screen quad doing eye-dome lighting. A pixel with no depth is sky
  there, so anything drawn on top (hole labels) must write depth, and **WebGL
  skips depth writes when the depth test is off**: labels use
  `depthFunc: AlwaysDepth`, not `depthTest: false`.
- **Read depth at `highp`.** Fragment-shader samplers default to `lowp` and
  three r128 only raises `float` and `int`. Desktop GPUs ignore it, so it looks
  fine on a PC; a phone returns the depth texture at half precision and the
  eye-dome shading draws stripes across the ground (fixed in v1.0.1). Any
  shader that samples `tDepth` declares `precision highp sampler2D`.
- `gl_PointSize` is in buffer pixels; `uPx` is derived from the render
  target's height, which already includes the pixel ratio.
- The tests' mock renderer has no `setRenderTarget`; `update` checks for it.

## Versioning

`LaserApp.VERSION` in `js/shell.js`, every `?v=` in `index.html`, and the root
card's `laser-forest/index.html?v=` move together:
`node tools/bump-version.mjs laser-forest`; `node tools/check-site.mjs` holds
them in sync.

## Verifying a change

`node tools/run-tests.mjs laser-forest`. For a look: serve the repo root and
open `/laser-forest/`; to see points without a login, serve a COPC tile with
Range support and open `/laser-forest/?copc=<its url>`.
