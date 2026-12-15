#!/usr/bin/env node
// Bake the stylized map of Sweden the Real courses picker is drawn on
// (js/realmap.js, README → "Home Turf" → "The map of Sweden").
//
//   node golf3d/tools/bake-sweden-map.mjs <countries-50m.json> <ne_10m_lakes.geojson> [--dry] [--svg out.svg]
//
// Both inputs are Natural Earth, which is public domain. Fetch them outside the
// repo (neither is committed):
//
//   npm pack world-atlas@2        # countries-50m.json is in package/
//   curl -O https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_lakes.geojson
//
// What it writes is the block between the `@baked` markers in js/realmap.js:
// three SVG paths in one fixed frame — Sweden, the neighbours that fall inside
// the frame, and Sweden's big lakes — plus the frame itself (the projection's
// offset and scale), so realmap.js can put a pin on any latitude and longitude
// with the same arithmetic. The projection is a spherical transverse Mercator
// on 15°E, the central meridian of SWEREF 99 TM, which is why the country
// stands upright the way Lantmäteriet's own maps draw it.
//
// Dependency-free: the TopoJSON is decoded here rather than by topojson-client.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const target = join(here, '..', 'js', 'realmap.js');

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const files = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--svg'));
if (files.length < 2) {
    console.error('usage: bake-sweden-map.mjs <countries-50m.json> <ne_10m_lakes.geojson> [--dry] [--svg out.svg]');
    process.exit(2);
}

const SWEDEN = '752';
const LON0 = 15;            // SWEREF 99 TM's central meridian
const H = 1000;             // the frame is 1000 units tall; its width follows
const PAD = { left: 1.15, right: 1.0, top: 0.35, bottom: 0.45 };  // degrees of arc round Sweden's box
// Coarse on purpose (the owner: "it doesn't have to be that detailed map, it
// can be a bit less detailed and stylized"): a few kilometres of coast to a
// point, only the big lakes, and of the islands only Gotland and Öland.
const TOL = { land: 3.2, near: 5, lake: 2.4 };                    // Douglas–Peucker, frame units
const MIN_AREA = { land: 300, near: 800, lake: 60 };             // drop islets and ponds, frame units²
const LAKE_RANK = 5;        // Natural Earth scalerank: Vänern 1, Mälaren 2, Vättern 4, Storsjön and Hjälmaren 5
const NEAR = { x: 420, y: 60 };  // how far past the frame the neighbours are kept, frame units

const D2R = Math.PI / 180, R2D = 180 / Math.PI;

// Spherical transverse Mercator on LON0, in degrees of arc: x east, y north.
function tm(lon, lat) {
    const p = lat * D2R, l = (lon - LON0) * D2R;
    const b = Math.cos(p) * Math.sin(l);
    return [0.5 * Math.log((1 + b) / (1 - b)) * R2D, Math.atan2(Math.tan(p), Math.cos(l)) * R2D];
}

// ── TopoJSON ────────────────────────────────────────────────────────────
const topo = JSON.parse(readFileSync(files[0], 'utf8'));
const { scale, translate } = topo.transform;
const arcs = topo.arcs.map((arc) => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]) => { x += dx; y += dy; return [x * scale[0] + translate[0], y * scale[1] + translate[1]]; });
});
function ring(ids) {
    const out = [];
    ids.forEach((id) => {
        const a = id < 0 ? arcs[~id].slice().reverse() : arcs[id];
        a.forEach((pt, k) => { if (k > 0 || out.length === 0) out.push(pt); });
    });
    return out;
}
function polygons(geom) {
    if (geom.type === 'Polygon') return [geom.arcs.map(ring)];
    if (geom.type === 'MultiPolygon') return geom.arcs.map((poly) => poly.map(ring));
    return [];
}

// ── the frame: Sweden's projected box, padded ───────────────────────────
const countries = topo.objects.countries.geometries;
const sweden = countries.find((g) => String(g.id) === SWEDEN);
const swPolys = polygons(sweden);
let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
swPolys.forEach((poly) => poly[0].forEach(([lon, lat]) => {
    const [x, y] = tm(lon, lat);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
}));
const x0 = minX - PAD.left, x1 = maxX + PAD.right;
const y0 = maxY + PAD.top, y1 = minY - PAD.bottom;
const k = H / (y0 - y1);
const W = Math.round((x1 - x0) * k);
const view = ([lon, lat]) => { const [x, y] = tm(lon, lat); return [(x - x0) * k, (y0 - y) * k]; };

// ── geometry ────────────────────────────────────────────────────────────
function clip(pts, m) {
    // Sutherland–Hodgman against the frame grown by m ({ x, y }): whatever
    // lies beyond it is never seen, and a neighbour's far coast is most of
    // its points. The map is drawn with the SVG's overflow showing, centred
    // in a panel wider than the frame, so the neighbours carry on sideways
    // well past it rather than stopping at a straight edge.
    const mx = m.x, my = m.y;
    const edges = [
        (p) => p[0] >= -mx, (p) => p[0] <= W + mx, (p) => p[1] >= -my, (p) => p[1] <= H + my
    ];
    const cut = [
        (a, b) => lerpAt(a, b, 0, -mx), (a, b) => lerpAt(a, b, 0, W + mx),
        (a, b) => lerpAt(a, b, 1, -my), (a, b) => lerpAt(a, b, 1, H + my)
    ];
    let out = pts;
    for (let e = 0; e < 4 && out.length; e++) {
        const input = out; out = [];
        for (let i = 0; i < input.length; i++) {
            const cur = input[i], prev = input[(i + input.length - 1) % input.length];
            const inC = edges[e](cur), inP = edges[e](prev);
            if (inC) { if (!inP) out.push(cut[e](prev, cur)); out.push(cur); }
            else if (inP) out.push(cut[e](prev, cur));
        }
    }
    return out;
}
function lerpAt(a, b, axis, v) {
    const t = (v - a[axis]) / (b[axis] - a[axis]);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
function simplify(pts, tol) {
    if (pts.length < 4) return pts;
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
        const [a, b] = stack.pop();
        let worst = -1, at = -1;
        const [ax, ay] = pts[a], [bx, by] = pts[b];
        const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1e-9;
        for (let i = a + 1; i < b; i++) {
            const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
            if (d > worst) { worst = d; at = i; }
        }
        if (worst > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
    }
    return pts.filter((_, i) => keep[i]);
}
function closedSimplify(pts, tol) {
    // Split the ring at the point farthest from its first, so neither half is
    // a closed loop for Douglas–Peucker to collapse.
    let far = 0, best = -1;
    pts.forEach((p, i) => { const d = Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]); if (d > best) { best = d; far = i; } });
    const a = simplify(pts.slice(0, far + 1), tol), b = simplify(pts.slice(far).concat([pts[0]]), tol);
    return a.slice(0, -1).concat(b.slice(0, -1));
}
const area = (pts) => {
    let s = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; }
    return s / 2;
};
function encode(rings) {
    // Relative, whole frame units: the shortest form an SVG path takes.
    return rings.map((r) => {
        const q = r.map(([x, y]) => [Math.round(x), Math.round(y)]).filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
        let s = 'M' + q[0][0] + ' ' + q[0][1] + 'l';
        for (let i = 1; i < q.length; i++) {
            const dx = q[i][0] - q[i - 1][0], dy = q[i][1] - q[i - 1][1];
            s += (i > 1 && dx >= 0 ? ' ' : '') + dx + (dy >= 0 ? ' ' : '') + dy;
        }
        return s + 'z';
    }).join('');
}
function shape(polys, tol, minArea, margin) {
    const out = [];
    let points = 0;
    polys.forEach((poly) => poly.forEach((r) => {
        let pts = clip(r.map(view), margin);
        if (pts.length < 3) return;
        pts = closedSimplify(pts, tol);
        if (pts.length < 3 || Math.abs(area(pts)) < minArea) return;
        out.push(pts);
        points += pts.length;
    }));
    return { d: encode(out), rings: out.length, points };
}

const land = shape(swPolys, TOL.land, MIN_AREA.land, { x: 4, y: 4 });
const nearPolys = [];
countries.forEach((g) => {
    if (String(g.id) === SWEDEN) return;
    polygons(g).forEach((poly) => {
        const inside = poly[0].some((pt) => { const [x, y] = view(pt); return x > -NEAR.x && x < W + NEAR.x && y > -NEAR.y && y < H + NEAR.y; });
        if (inside) nearPolys.push(poly);
    });
});
const near = shape(nearPolys, TOL.near, MIN_AREA.near, NEAR);

// Lakes: Sweden's own (a centre inside the mainland), named or big.
const main = swPolys.map((p) => p[0].map(view)).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0];
const inside = ([x, y], poly) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
};
const lakesGeo = JSON.parse(readFileSync(files[1], 'utf8'));
const lakePolys = [];
lakesGeo.features.forEach((f) => {
    if (f.properties.scalerank > LAKE_RANK) return;
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
    polys.forEach((poly) => {
        const pts = poly[0].map(view);
        const c = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length], [0, 0]);
        if (inside(c, main)) lakePolys.push([poly[0]]);
    });
});
const lakes = shape(lakePolys, TOL.lake, MIN_AREA.lake, { x: 0, y: 0 });

const r6 = (v) => Math.round(v * 1e6) / 1e6;
const block = [
    '/* @baked-start: tools/bake-sweden-map.mjs writes this block; do not edit it by hand. */',
    '    var GEO = {',
    '        lon0: ' + LON0 + ', x0: ' + r6(x0) + ', y0: ' + r6(y0) + ', k: ' + r6(k) + ', w: ' + W + ', h: ' + H + ',',
    '        land: \'' + land.d + '\',',
    '        near: \'' + near.d + '\',',
    '        lakes: \'' + lakes.d + '\'',
    '    };',
    '    /* @baked-end */'
].join('\n');

console.log('frame ' + W + ' x ' + H + ' · land ' + land.rings + ' rings/' + land.points + ' pts · near ' +
    near.rings + '/' + near.points + ' · lakes ' + lakes.rings + '/' + lakes.points + ' · ' +
    (land.d.length + near.d.length + lakes.d.length) + ' bytes of path');

if (opt('--svg')) {
    writeFileSync(opt('--svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + (-NEAR.x) + ' 0 ' + (W + 2 * NEAR.x) + ' ' + H + '" width="' + (W + 2 * NEAR.x) + '" height="' + H + '">' +
        '<rect x="' + (-NEAR.x) + '" width="' + (W + 2 * NEAR.x) + '" height="' + H + '" fill="#0d2233"/><rect width="' + W + '" height="' + H + '" fill="none" stroke="#f00"/><path d="' + near.d + '" fill="#2a3440"/>' +
        '<path d="' + land.d + '" fill="#5d7a4a" stroke="#e8e2c8" stroke-width="1.5"/><path d="' + lakes.d + '" fill="#0d2233"/></svg>');
}
if (!flag('--dry')) {
    const src = readFileSync(target, 'utf8');
    const re = /\/\* @baked-start[\s\S]*?@baked-end \*\//;
    if (!re.test(src)) { console.error('no @baked markers in ' + target); process.exit(1); }
    writeFileSync(target, src.replace(re, block.trimStart()));
    console.log('wrote ' + target);
}
