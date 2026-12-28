// Bakes ../data/world.js from npm packages. A one-off, kept so the data can be
// made again; the site itself never runs it.
//
//   mkdir /tmp/bake && cd /tmp/bake && npm i world-atlas@2.0.2 topojson-client@3 \
//       topojson-simplify@3 city-timezones@1.3.4 geomagnetism@0.2.0
//   node <repo>/through-earth/tools/bake.mjs /tmp/bake/node_modules
//
// Countries: Natural Earth 1:50m by way of world-atlas (public domain).
// Cities: city-timezones (MIT). Compass declination: NOAA's World Magnetic
// Model 2025 by way of geomagnetism (Apache-2.0).
//
// The pictures in ../img are NASA's Blue Marble and Black Marble (public
// domain), taken from three-globe's example/img at 4096x2048 and re-encoded:
//   ffmpeg -i earth-blue-marble.jpg -c:v libwebp -quality 78 day.webp
//   ffmpeg -i earth-night.jpg -c:v libwebp -quality 62 night.webp
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const mods = resolve(process.argv[2]);
const req = createRequire(join(mods, 'x.js'));
const topo = req('topojson-client'), simp = req('topojson-simplify');
const geomag = req('geomagnetism');
const json = p => JSON.parse(readFileSync(join(mods, p), 'utf8'));

// ── Countries: rings of 0.05 degree steps, delta coded, longitude first ──
const Q = 20;
let t = simp.presimplify(json('world-atlas/countries-50m.json'));
t = simp.simplify(t, 0.02);
const countries = [];
let points = 0;
for (const f of topo.feature(t, t.objects.countries).features) {
    if (!f.geometry) continue;
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const rings = [];
    for (const poly of polys) for (const ring of poly) {
        const out = [];
        let px = 0, py = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        for (const [lon, lat] of ring) {
            const x = Math.round(lon * Q), y = Math.round(lat * Q);
            if (out.length && x === px && y === py) continue;
            out.push(x - px, y - py);
            px = x; py = y;
            x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
        if (out.length < 8) continue;
        // Specks add weight and nothing to see, but a country keeps its largest.
        rings.push([(x1 - x0) * (y1 - y0), out]);
    }
    rings.sort((a, b) => b[0] - a[0]);
    const keep = rings.filter((r, i) => i === 0 || r[0] >= 12).map(r => r[1]);
    if (!keep.length) continue;
    points += keep.reduce((n, r) => n + r.length / 2, 0);
    countries.push([f.properties.name, keep]);
}

// ── Cities: every large one, and the largest of anywhere empty ──
const R = Math.PI / 180;
const km = (a, b) => 6371 * Math.acos(Math.min(1, Math.sin(a.lat * R) * Math.sin(b.lat * R)
    + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.cos((a.lng - b.lng) * R)));
const all = json('city-timezones/data/cityMap.json').filter(c => c.timezone && Number.isFinite(c.lat))
    .sort((a, b) => b.pop - a.pop);
const kept = [];
for (const c of all) {
    const reach = c.pop > 1e6 ? 25 : c.pop > 3e5 ? 60 : c.pop > 5e4 ? 130 : 220;
    if (kept.every(k => Math.abs(k.lat - c.lat) > reach / 111 || km(k, c) > reach)) kept.push(c);
}
const zones = [...new Set(kept.map(c => c.timezone))].sort();
const nations = [...new Set(kept.map(c => c.country))].sort();
const cities = kept.map(c => [c.city, +c.lat.toFixed(2), +c.lng.toFixed(2),
    Math.round(c.pop / 1000), nations.indexOf(c.country), zones.indexOf(c.timezone)]);

// ── Declination in whole degrees, every 10 degrees from 90N 180W, by row ──
const model = geomag.model(new Date('2027-01-01'));
const decl = [];
for (let lat = 90; lat >= -90; lat -= 10) for (let lon = -180; lon <= 180; lon += 10) {
    decl.push(Math.round(model.point([Math.max(-89, Math.min(89, lat)), lon]).decl));
}

const out = join(dirname(fileURLToPath(import.meta.url)), '../data/world.js');
writeFileSync(out, '// Baked by ../tools/bake.mjs. Do not edit by hand.\nexport default '
    + JSON.stringify({ q: Q, countries, cities, nations, zones, decl }) + ';\n');
console.log(countries.length, 'countries', points, 'points', cities.length, 'cities', zones.length, 'zones');
