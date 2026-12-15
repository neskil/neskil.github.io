#!/usr/bin/env node
// SWEREF 99 TM (what Lantmäteriet's Min Karta gives on a right-click) to the
// WGS 84 latitude and longitude a club's pin on the Real courses map takes
// (G3.REAL_CLUBS in js/courses.js; REAL-COURSES.md → "Putting a club on the map").
//
//   node golf3d/tools/sweref-to-wgs84.mjs <N> <E>
//   node golf3d/tools/sweref-to-wgs84.mjs 6876750 471859     # Svegs GK, tee 1
//
// The conversion is Laser Forest's (laser-forest/js/places.js → toWgs):
// Lantmäteriet's Gauss–Krüger formulas on GRS 80, checked against pyproj
// (EPSG:3006 → 4326) to well under a metre. Until v1.411.0 this tool had a
// copy of its own that used the forward series' coefficients for the way
// back, and put every pin about 60 m north.

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Places = require(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'laser-forest', 'js', 'places.js'));

const [N, E] = process.argv.slice(2).map(Number);
if (!isFinite(N) || !isFinite(E)) {
    console.error('usage: sweref-to-wgs84.mjs <N> <E>   (SWEREF 99 TM metres, northing first)');
    process.exit(2);
}
const [lat, lon] = Places.toWgs(N, E);
console.log('lat: ' + lat.toFixed(4) + ', lon: ' + lon.toFixed(4));
