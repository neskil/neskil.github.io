# laser-forest/data

## byvallen.bin — the Laser forest model

Derived from **Laserdata Nedladdning, skog © Lantmäteriet**, licensed
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The data has been
processed: it is not the laser scan itself.

- **Source tile:** `y22e014-68750_4700_25.copc.laz` (SWEREF 99 TM, heights
  RH 2000), scanned 7–15 August 2022.
- **What was kept:** a 950 m square around Svegs GK at Byvallen
  (east 471 550–472 500, north 6 876 550–6 877 500): the bare-earth height on a
  2 m grid, how strongly the ground returned the laser on the same grid, water
  cells, and one record per tree found in the canopy (position, height, crown
  radius, crown strength).
- **What was left out:** every raw point, and anything on or above a building:
  no tree is placed on a building cell, and building points never reach the
  grids.
- **Rebuild:** `node tools/bake-byvallen.mjs <tile.copc.laz>` (default path
  `C:/ai/Sveg/…`). The raw tile is not in the repo and must not be: download
  it from Lantmäteriet with a Geotorget system account.

Lantmäteriet's terms for this free product also cover personal data: whoever
publishes it is responsible for it under GDPR and must keep it in the EU/EEA or
with a service covered by the EU-US Data Privacy Framework (GitHub states that
it is). That is why only the course area, in this processed form, is published.

The file layout is documented at the top of `tools/bake-byvallen.mjs` and read
by `js/byvallen.js`.
