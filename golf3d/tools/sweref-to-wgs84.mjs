#!/usr/bin/env node
// SWEREF 99 TM (what Lantmäteriet's Min Karta gives on a right-click) to the
// WGS 84 latitude and longitude a club's pin on the Real courses map takes
// (G3.REAL_CLUBS in js/courses.js; REAL-COURSES.md → "Putting a club on the map").
//
//   node golf3d/tools/sweref-to-wgs84.mjs <N> <E>
//   node golf3d/tools/sweref-to-wgs84.mjs 6876750 471859     # Svegs GK, tee 1
//
// Lantmäteriet's own Gauss–Krüger formulas on GRS 80, accurate to well under a
// metre — far finer than the map needs, but there is no reason to be rough.

const [N, E] = process.argv.slice(2).map(Number);
if (!isFinite(N) || !isFinite(E)) {
    console.error('usage: sweref-to-wgs84.mjs <N> <E>   (SWEREF 99 TM metres, northing first)');
    process.exit(2);
}

const a = 6378137, f = 1 / 298.257222101, lon0 = 15, k0 = 0.9996, FE = 500000;
const e2 = f * (2 - f), n = f / (2 - f);
const ah = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64);
const d1 = n / 2 - 2 * n * n / 3 + 37 * n ** 3 / 96 - n ** 4 / 360;
const d2 = n * n / 48 + n ** 3 / 15 - 437 * n ** 4 / 1440;
const d3 = 17 * n ** 3 / 480 - 37 * n ** 4 / 840;
const d4 = 4397 * n ** 4 / 161280;
const xi = N / (k0 * ah), eta = (E - FE) / (k0 * ah);
const xp = xi - d1 * Math.sin(2 * xi) * Math.cosh(2 * eta) - d2 * Math.sin(4 * xi) * Math.cosh(4 * eta) -
    d3 * Math.sin(6 * xi) * Math.cosh(6 * eta) - d4 * Math.sin(8 * xi) * Math.cosh(8 * eta);
const ep = eta - d1 * Math.cos(2 * xi) * Math.sinh(2 * eta) - d2 * Math.cos(4 * xi) * Math.sinh(4 * eta) -
    d3 * Math.cos(6 * xi) * Math.sinh(6 * eta) - d4 * Math.cos(8 * xi) * Math.sinh(8 * eta);
const phis = Math.asin(Math.sin(xp) / Math.cosh(ep));
const dl = Math.atan(Math.sinh(ep) / Math.cos(xp));
const A = e2, B = (5 * e2 * e2 - e2 ** 3) / 6, C = (104 * e2 ** 3 - 45 * e2 ** 4) / 120, D = 1237 * e2 ** 4 / 1260;
const s = Math.sin(phis), c = Math.cos(phis);
const lat = (phis + s * c * (A + B * s * s + C * s ** 4 + D * s ** 6)) * 180 / Math.PI;
const lon = lon0 + dl * 180 / Math.PI;

console.log('lat: ' + lat.toFixed(4) + ', lon: ' + lon.toFixed(4));
