# laz-perf 0.0.7 (vendored)

LAZ decompression compiled to WebAssembly, from Hobu's
[laz-perf](https://github.com/hobuinc/laz-perf), Apache License 2.0
(`LICENSE` here). Used by the Laser Forest app
(`laser-forest/js/laser-worker.js`) to read COPC point clouds.

- Source: the npm package `laz-perf@0.0.7`, files `lib/worker/laz-perf.js`
  and `lib/worker/laz-perf.wasm`, unchanged. The npm integrity
  `sha512-2xRqm/f/2UqDS5qqkjOyDb6uVIjkVw6SGmQlMoTQliVWkZhPfIbUJTubUl3mTloaWqKcjlS/urmP1CYoxelsEg==`
  was checked when it was copied in.
- **This is the Web Worker build.** It defines a global `createLazPerf` when
  loaded with `importScripts`, and must be told where the `.wasm` is
  (`locateFile`), since it otherwise looks next to the worker script. The
  package's `lib/web` build is for the main thread; the `.wasm` is
  byte-identical between the two.
- The decoder runs at about 1.2 million points per second per thread
  (one embind call per point), which is why the scene decodes in a pool of
  workers rather than on the main thread.
- WebAssembly is fetched, so this needs http(s): over `file://` the laser
  scene says so and the rest of the page still works.
