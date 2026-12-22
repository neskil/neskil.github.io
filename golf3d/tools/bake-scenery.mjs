#!/usr/bin/env node
// What stands round a real course besides trees: paths and roads, a railway,
// the fields next door and the buildings, off OpenStreetMap, written into the
// club's own file (js/club-<id>.js → raw.scenery). js/scenery.js draws it and
// REAL-COURSES.md → "Scenery" says why each thing is drawn the way it is.
//
//   node golf3d/tools/bake-scenery.mjs landeryd landeryd-classic vesterby
//
// auto-course.mjs runs this after a bake, for a club whose recipe says
// `scenery: true`. No laser tile is needed, so it is a matter of seconds.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { CLUBS } from './auto-clubs.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const Places = createRequire(import.meta.url)(join(HERE, '..', '..', 'laser-forest', 'js', 'places.js'));
const WORK = join(tmpdir(), 'golf3d-auto', 'scenery');
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;

// Paths the photo shows and OSM has not got, in SWEREF 99 TM metres [E, N],
// read by eye off Lantmäteriet's 2025-06-22 aerial. [width m, kind, points].
const TRACED = {
    'landeryd-classic': [
        // Past the seventh's tees and down beside the sixth green.
        [2.6, 0, [[542345, 6468045], [542350, 6468049], [542357, 6468039], [542367, 6468015], [542383, 6467996], [542399, 6467977], [542407, 6467962], [542411, 6467945], [542412, 6467929]]],
        // Along the fifth's tees.
        [2.6, 1, [[542261, 6468053], [542277, 6468044], [542293, 6468021], [542306, 6467999], [542314, 6467980], [542325, 6467961], [542330, 6467935], [542338, 6467906], [542346, 6467881]]],
        // Down from the seventeenth's green, past both of its tees.
        [2.6, 0, [[541861, 6468700], [541871, 6468685], [541884, 6468669], [541898, 6468663], [541906, 6468650], [541920, 6468636], [541928, 6468636], [541948, 6468637], [541973, 6468620], [541988, 6468616]]]
    ]
};
TRACED.landeryd = TRACED['landeryd-classic'];      // the same ground, next door

// Rows of big stones, the same way: the parapets of the stone bridge at the
// seventeenth's green (Classic), which the owner's photo of the tee looks at.
const STONES = {
    'landeryd-classic': [
        [[541825, 6468718], [541830, 6468722], [541835, 6468724]],
        [[541827, 6468714], [541832, 6468718], [541843, 6468722]]
    ]
};
STONES.landeryd = STONES['landeryd-classic'];

// Off the owner's photos of 18 and the 2020-06-02 aerial, in SWEREF metres.
// `bridges`: [from, to, width]; `decks`: [E, N, width], a railed deck along the
// wall of the nearest building that faces the point; `boulders`: [E, N, radius].
const EXTRAS = {
    appelgarden: {
        bridges: [[[372112.5, 6255226], [372121.5, 6255225.5], 3]],
        decks: [[372117, 6255205, 1.7], [372128, 6255236, 1.7], [372138, 6255263, 1.7]],
        boulders: [[372119.2, 6255219.5, 1.4], [371747, 6255266, 1.6]]
    }
};
TRACED.appelgarden = [
    // Past the moat and along the cabins to the clubhouse.
    [2, 1, [[372108, 6255263], [372114, 6255249], [372120.5, 6255240], [372122.5, 6255231], [372121, 6255220], [372116.5, 6255207], [372112, 6255194], [372114, 6255185], [372124, 6255180]]],
    // From the third green to the fourth tee.
    [2, 1, [[372058, 6255279], [372059, 6255230], [372059, 6255212], [372052, 6255192], [372045, 6255170], [372038, 6255140]]]
];

const WIDTH = { tertiary: 6.5, secondary: 7, primary: 7.5, residential: 5.5, unclassified: 4.5, service: 3.6, track: 3, footway: 2.2, cycleway: 2.6, path: 1.8 };
const HARD = /^(asphalt|paved|concrete|paving_stones|sett)$/;

function osm(id, bbox) {
    mkdirSync(WORK, { recursive: true });
    const path = join(WORK, `${id}.osm`);
    if (!existsSync(path)) {
        execFileSync('curl', ['-sS', '--fail', '--max-time', '180', '-o', path, `https://api.openstreetmap.org/api/0.6/map?bbox=${bbox.join(',')}`]);
    }
    const xml = readFileSync(path, 'utf8'), nodes = new Map(), ways = [];
    for (const m of xml.matchAll(/<node id="(\d+)"[^>]*?lat="([-\d.]+)" lon="([-\d.]+)"/g)) nodes.set(m[1], [+m[2], +m[3]]);
    for (const m of xml.matchAll(/<way id="(\d+)"[^>]*>([\s\S]*?)<\/way>/g)) {
        const tags = {};
        for (const t of m[2].matchAll(/<tag k="([^"]*)" v="([^"]*)"\s*\/>/g)) tags[t[1]] = t[2];
        ways.push({ id: +m[1], tags, ll: [...m[2].matchAll(/<nd ref="(\d+)"/g)].map((r) => nodes.get(r[1])).filter(Boolean) });
    }
    return ways;
}

// The stretches of a line that lie on the ground, cut at its edge.
function clip(line, W, H) {
    const inside = (p) => p[0] >= 0 && p[0] <= W && p[1] >= 0 && p[1] <= H, out = [];
    let run = [];
    for (let i = 0; i < line.length; i++) {
        const a = line[i - 1], b = line[i];
        if (a) {
            const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
            let was = inside(a);
            for (let k = 1; k <= n; k++) {
                const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], now = inside(p);
                if (now && !was) run = [p];
                if (!now && was) { if (run.length > 1 || run.length && k > 1) { run.push([a[0] + (b[0] - a[0]) * (k - 1) / n, a[1] + (b[1] - a[1]) * (k - 1) / n]); out.push(run); } run = []; }
                was = now;
            }
        }
        if (inside(b)) run.push(b);
    }
    if (run.length > 1) out.push(run);
    return out;
}
// Whether a flat ring [x, z, …] holds a point.
function within(f, x, z) {
    let on = false;
    for (let k = 0, q = f.length - 2; k < f.length; q = k, k += 2) {
        if ((f[k + 1] > z) !== (f[q + 1] > z) && x < f[k] + (z - f[k + 1]) / (f[q + 1] - f[k + 1]) * (f[q] - f[k])) on = !on;
    }
    return on;
}
// A polygon cut to the ground (Sutherland-Hodgman).
function clipRing(ring, W, H) {
    const cut = (r, side, at, keep) => r.flatMap((p, i) => {
        const q = r[(i + 1) % r.length], a = keep(p[side]), b = keep(q[side]);
        const t = (at - p[side]) / (q[side] - p[side]);
        const x = a !== b ? [[p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]] : [];
        return (a ? [p] : []).concat(x);
    });
    let r = cut(ring, 0, 0, (v) => v >= 0);
    if (r.length) r = cut(r, 0, W, (v) => v <= W);
    if (r.length) r = cut(r, 1, 0, (v) => v >= 0);
    if (r.length) r = cut(r, 1, H, (v) => v <= H);
    return r;
}
// The smallest box round a footprint: middle, length, width, yaw.
function box(p) {
    let best = null;
    for (let i = 0; i < p.length; i++) {
        const q = p[(i + 1) % p.length], a = Math.atan2(q[0] - p[i][0], q[1] - p[i][1]), s = Math.sin(a), c = Math.cos(a);
        const u = p.map((v) => v[0] * s + v[1] * c), w = p.map((v) => v[0] * c - v[1] * s);
        const u0 = Math.min(...u), u1 = Math.max(...u), w0 = Math.min(...w), w1 = Math.max(...w), A = (u1 - u0) * (w1 - w0);
        if (best && A >= best.A) continue;
        const um = (u0 + u1) / 2, wm = (w0 + w1) / 2;
        best = { A, x: um * s + wm * c, z: um * c - wm * s, len: u1 - u0, wid: w1 - w0, yaw: a };
    }
    if (best.wid > best.len) { [best.len, best.wid] = [best.wid, best.len]; best.yaw += Math.PI / 2; }
    return best;
}

function bake(id) {
    const file = join(HERE, '..', 'js', `club-${id}.js`), text = readFileSync(file, 'utf8');
    const at = text.indexOf('var raw = ') + 10, end = text.indexOf('\n', at);
    const raw = JSON.parse(text.slice(at, end).replace(/;\s*$/, '')), F = raw.frame;
    const W = (raw.nx - 1) * raw.d, H = (raw.nz - 1) * raw.d;
    const game = (e, n) => [(F.e - e) / F.m, (n - F.n) / F.m];
    const gx = (ll) => { const [n, e] = Places.toSweref(ll[0], ll[1]); return game(e, n); };
    const paths = [], rails = [], fields = [], houses = [], crops = [], rocks = [], ways = osm(id, CLUBS[id].bbox);
    const flat = (l, r) => l.flatMap((p) => [r(p[0]), r(p[1])]);
    for (const w of ways) {
        const t = w.tags, line = w.ll.map(gx);
        if (t.tunnel) continue;
        if (t.railway === 'rail') for (const l of clip(line, W, H)) rails.push(flat(l, r2));
        else if (WIDTH[t.highway] && t.area !== 'yes') {
            const kind = HARD.test(t.surface || '') || /^(tertiary|secondary|primary|residential)$/.test(t.highway) ? 0 : 1;
            for (const l of clip(line, W, H)) paths.push([r2((+t.width || WIDTH[t.highway]) / F.m), kind, flat(l, r2)]);
        } else if (t.landuse === 'farmland') {
            const r = clipRing(line.slice(0, -1), W, H);
            if (r.length < 3) continue;
            const kind = (CLUBS[id].crops || {})[w.id];
            if (!kind) { fields.push(flat(r, r1)); continue; }
            // A field that something stands on (REAL-COURSES.md → "Farmland")
            // is out of bounds: nothing that is played may lie in it.
            const p = flat(r, r2), hit = (x, z) => within(p, x, z);
            raw.holes.forEach((h) => { if (hit(...h.tee) || hit(...h.green)) throw new Error(`field ${w.id} covers a tee or green of ${h.n}`); });
            const mown = (raw.fairways || []).filter((d) => hit(d[0], d[1])).length;
            if (mown) console.log(`  field ${w.id}: ${mown} fairway discs have their middle in it`);
            crops.push({ kind, p });
        } else if (CLUBS[id].openWest && /^(cliff|rock)$/.test(t.natural || '')) {
            // Bare rock where the land goes down to the lake.
            for (const l of clip(line, W, H)) rocks.push(flat(l, r2));
        } else if (t.building && t.building !== 'roof' && line.length > 3) {
            const b = box(line.slice(0, -1));
            if (b.x < 3 || b.x > W - 3 || b.z < 3 || b.z > H - 3 || b.len * b.wid * F.m * F.m < 12) continue;
            const home = /^(detached|terrace|semidetached_house|house|apartments|residential|garage|garages|carport)$/.test(t.building);
            // [x, z, length, width, yaw, 1 for a dwelling]
            houses.push([r2(b.x), r2(b.z), r2(b.len), r2(b.wid), r2(b.yaw), home ? 1 : 0]);
        }
    }
    for (const [w, kind, l] of TRACED[id] || []) for (const q of clip(l.map((p) => game(...p)), W, H)) paths.push([r2(w / F.m), kind, flat(q, r2)]);
    // OSM cuts a railway where a bridge starts: put it back together.
    for (let i = 0; i < rails.length; i++) for (let j = 0; j < rails.length; j++) {
        if (i === j || !rails[i] || !rails[j]) continue;
        const a = rails[i], b = rails[j], near = (x, z, u, v) => Math.hypot(x - u, z - v) < 0.1;
        const turned = b.reduce((o, v, k) => (k % 2 ? o : [v, b[k + 1], ...o]), []);
        const next = near(a[a.length - 2], a[a.length - 1], b[0], b[1]) ? b : near(a[a.length - 2], a[a.length - 1], turned[0], turned[1]) ? turned : null;
        if (next) { rails[i] = a.concat(next.slice(2)); rails.splice(j, 1); i = -1; break; }
    }
    const stones = (STONES[id] || []).flatMap((l) => clip(l.map((p) => game(...p)), W, H)).map((l) => flat(l, r2));
    raw.scenery = { paths, rails, fields, houses, stones, stoneTees: CLUBS[id].stoneTees || [] };
    const X = EXTRAS[id] || {};
    if (X.bridges) raw.scenery.bridges = X.bridges.map(([a, b, w]) => [...game(...a), ...game(...b), w / F.m].map(r2));
    if (X.decks) raw.scenery.decks = X.decks.map(([e, n, w]) => {
        const [x, z] = game(e, n), [hx, hz, L, W, yaw] = houses.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? b : a));
        // The wall's two ends, the outside on the right of the way between them.
        const k = Math.sign((x - hx) * Math.cos(yaw) - (z - hz) * Math.sin(yaw)), s = Math.sin(yaw), c = Math.cos(yaw), ox = hx + k * c * W / 2, oz = hz - k * s * W / 2;
        return [ox + k * s * L / 2, oz + k * c * L / 2, ox - k * s * L / 2, oz - k * c * L / 2, w / F.m].map(r2);
    });
    if (X.boulders) raw.scenery.boulders = X.boulders.map(([e, n, r]) => [...game(e, n), r / F.m].map(r2));
    if (crops.length) raw.scenery.crops = crops;
    if (rocks.length) raw.scenery.rocks = rocks;
    if (CLUBS[id].tileRoofs) raw.scenery.tileRoofs = true;
    // Turbines too far out for the ground (`turbines` in the recipe): [x, z, hub, rotor].
    if (CLUBS[id].turbines) raw.scenery.turbines = CLUBS[id].turbines.map(([lat, lon, hub, rotor]) => [...gx([lat, lon]).map(r2), r2(hub / F.m), r2(rotor / 2 / F.m)]);
    writeFileSync(file, text.slice(0, at) + JSON.stringify(raw) + ';' + text.slice(end));
    console.log(`${id}: ${paths.length} paths, ${rails.length} rail lines, ${fields.length} fields, ${crops.length} with a crop, ${houses.length} buildings (${(JSON.stringify(raw.scenery).length / 1024).toFixed(1)} KB)`);
}

const ids = process.argv.slice(2);
if (!ids.length || ids.some((i) => !CLUBS[i])) { console.error('usage: bake-scenery.mjs <club> …'); process.exit(2); }
ids.forEach(bake);
