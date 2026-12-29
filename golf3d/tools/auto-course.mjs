#!/usr/bin/env node
// The course pipeline: a real club, automated from open data (quality 1 —
// REAL-COURSES.md → "7. Quality" and "8. The course pipeline").
//
//   node golf3d/tools/auto-course.mjs <club> [--work DIR] [--report] [--dry]
//   node golf3d/tools/auto-course.mjs --list <west> <south> <east> <north>
//
// <club> is a recipe in tools/auto-clubs.mjs. In order:
//   1. OpenStreetMap: the bbox from api.openstreetmap.org (the hole lines,
//      greens, tees, fairways, bunkers and water the club is mapped with).
//   2. Lantmäteriet's laser scan (Laserdata Nedladdning, skog, COPC,
//      © Lantmäteriet, CC BY 4.0): the tiles from the public index
//      (github.com/johanapersson/nedladdaLaserdataV2), each file from
//      dl1.lantmateriet.se. That host needs the owner's Geotorget login,
//      which the cloud environment adds as a network secret: this tool
//      never reads, asks for or stores one. Ground returns become the
//      height grid; vegetation tops become trees.
//   3. The bake: js/club-<club>.js, which registers the club and its
//      courses (G3.addAutoClub in courses.js) with the ground in the
//      format of tyreso-ground.js.
//
// Downloads are cached in --work (default $GOLF3D_WORK or
// /tmp/golf3d-auto), never in the repository: raw tiles and point extracts
// are not to be published (laser-forest/CLAUDE.md → "Data, licence").
// --list prints the golf courses and hole lines in a bbox, to write a recipe.

import { createRequire } from 'node:module';
import { existsSync, mkdirSync, openSync, readSync, fstatSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { CLUBS } from './auto-clubs.mjs';
import { rounded, fillDiscs } from './fairway-discs.mjs';

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const Copc = require(join(ROOT, 'laser-forest/js/copc.js'));
const Laser = require(join(ROOT, 'laser-forest/js/laser.js'));
const Places = require(join(ROOT, 'laser-forest/js/places.js'));
const createLazPerf = require(join(ROOT, 'vendor/laz-perf/laz-perf-node.cjs'));

const args = process.argv.slice(2);
const flag = (n) => args.includes('--' + n);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
// The download cache: the system's temp folder, so it runs on Windows too.
const WORK = opt('work', process.env.GOLF3D_WORK || join(tmpdir(), 'golf3d-auto'));
const REPORT = flag('report'), DRY = flag('dry');

const LONG_M = 5.5;        // metres to the unit (CONFIG.LONG_M)
const CELLS = 45000;       // the height grid's budget: a unit (5.5 m) a cell, coarser on a big site
const MARGIN = 26;         // units of country round the holes
const FADE = 12;           // outermost units eased to the border's level
const GROUND_CELL = 2;     // metres, ground returns binned
const CHM_CELL = 1;        // metres, canopy height model
const MIN_TREE = 4.5;      // metres; lower is bushes
const MAX_TREES = 1800;
const TREE_THIN = 0.075;    // refined clubs: units more between trees per unit from play
const INDEX_URL = 'https://raw.githubusercontent.com/johanapersson/nedladdaLaserdataV2/main/docs/data/rutor.json';
const DL_BASE = 'https://dl1.lantmateriet.se/hojd/data/pointcloud/sls/';

mkdirSync(WORK, { recursive: true });

function download(url, path, what) {
    if (existsSync(path) && fstatSync(openSync(path, 'r')).size > 0) return path;
    console.log(`downloading ${what} …`);
    // The login for dl1.lantmateriet.se comes from outside the repo: in a
    // cloud session the proxy adds it, and on the owner's own computer curl
    // reads it from ~/.netrc (REAL-COURSES.md §8). A 401 means neither has it.
    const code = execFileSync('curl', ['-sS', '--netrc-optional', '--fail-with-body', '--max-time', '1800', '-o', path + '.part', '-w', '%{http_code}', url]).toString();
    if (code !== '200') throw new Error(`${what}: HTTP ${code}`);
    renameSync(path + '.part', path);
    return path;
}

/* ── OpenStreetMap ─────────────────────────────────────────────────── */

function readOsm(path) {
    const xml = readFileSync(path, 'utf8');
    const nodes = new Map(), ways = new Map(), rels = [], points = [];
    const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const tags = (body) => { const t = {}; for (const m of body.matchAll(/<tag k="([^"]*)" v="([^"]*)"\s*\/>/g)) t[unesc(m[1])] = unesc(m[2]); return t; };
    for (const m of xml.matchAll(/<node id="(\d+)"[^>]*?lat="([-\d.]+)" lon="([-\d.]+)"[^>]*?(\/>|>([\s\S]*?)<\/node>)/g)) {
        nodes.set(m[1], [+m[2], +m[3]]);
        if (m[5] && m[5].includes('<tag')) points.push({ id: +m[1], ll: [+m[2], +m[3]], tags: tags(m[5]) });
    }
    for (const m of xml.matchAll(/<way id="(\d+)"[^>]*>([\s\S]*?)<\/way>/g)) {
        const refs = [...m[2].matchAll(/<nd ref="(\d+)"\s*\/>/g)].map((x) => x[1]);
        ways.set(m[1], { id: +m[1], refs, ll: refs.map((r) => nodes.get(r)).filter(Boolean), tags: tags(m[2]) });
    }
    for (const m of xml.matchAll(/<relation id="(\d+)"[^>]*>([\s\S]*?)<\/relation>/g)) {
        rels.push({ id: +m[1], members: [...m[2].matchAll(/<member type="(\w+)" ref="(\d+)" role="([^"]*)"\s*\/>/g)].map((x) => ({ type: x[1], ref: x[2], role: x[3] })), tags: tags(m[2]) });
    }
    return { ways, rels, points };
}

function osmPath(id, bbox) {
    return download(`https://api.openstreetmap.org/api/0.6/map?bbox=${bbox.join(',')}`, join(WORK, `${id}.osm`), `OpenStreetMap ${bbox.join(',')}`);
}

if (flag('list')) {
    const i = args.indexOf('--list'), bbox = args.slice(i + 1, i + 5).map(Number);
    const o = readOsm(osmPath('list-' + bbox.join('_'), bbox));
    for (const w of o.ways.values()) if (w.tags.leisure === 'golf_course') console.log('course', w.id, w.tags.name || '', w.tags.description || '');
    const holes = [...o.ways.values()].filter((w) => w.tags.golf === 'hole');
    for (const h of holes) console.log('hole', h.id, 'ref', h.tags.ref || '?', 'par', h.tags.par || '?', h.tags.name || '');
    process.exit(0);
}

const clubId = args.find((a) => !a.startsWith('--') && CLUBS[a]);
if (!clubId) { console.error('usage: auto-course.mjs <club> [--work DIR] [--report] [--dry]   clubs: ' + Object.keys(CLUBS).join(', ')); process.exit(2); }
const R = CLUBS[clubId];
// A recipe with a `photo` has been laid over Lantmäteriet's aerial photo
// (REAL-COURSES.md §8 → "Lining OSM up with the photo"): `shift` moves what
// belongs to a hole, `tee` its tee, `skip` drops a way the photo has not got,
// `lane` keeps the first so many metres of a hole's line free of trees,
// `level` lays every pond full, `cutBanks` gives them a sharp edge.
// It also gets what the first clubs did without, and keep doing without so
// they still bake as they were: areas centred on their middle, the river,
// and trees chosen by how near play they stand.
const REFINED = !!R.photo, PHOTO = Object.assign({ shift: {}, tee: {}, skip: [] }, R.photo);
const shiftOf = (n) => PHOTO.shift[n] || PHOTO.shift.all;
const t0 = Date.now();
const osm = readOsm(osmPath(clubId, R.bbox));
// A club OSM has not mapped hole by hole brings a trace (tools/traces/
// <id>.json, REAL-COURSES.md §8 → "A club OSM has not mapped"): the same
// features in WGS 84, added to the download as ways with negative ids, so
// nothing below knows where a feature came from.
const traced = R.trace ? addTrace(osm, JSON.parse(readFileSync(join(HERE, 'traces', R.trace + '.json'), 'utf8'))) : [];
const holeIds = R.holes || traced;     // both: OSM's holes, with what it lacks traced
function addTrace(o, T) {
    let nid = 0, wid = 0;
    const way = (ll, tags, ring) => {
        const pts = ring ? ll.slice(0, -1) : ll;           // a ring's last point repeats its first
        const refs = pts.map(() => String(--nid));
        if (ring) refs.push(refs[0]);
        const w = { id: --wid, refs, ll: ring ? pts.concat([pts[0]]) : pts.slice(), tags };
        o.ways.set(String(w.id), w);
        return w.id;
    };
    const ids = (T.holes || []).map((h) => way(h.line, { golf: 'hole', ref: String(h.ref), par: String(h.par) }, false));
    for (const kind of ['green', 'tee', 'fairway', 'bunker', 'water_hazard']) (T[kind] || []).forEach((p) => way(p, { golf: kind }, true));
    (T.stream || []).forEach((l) => way(l, { waterway: 'stream' }, false));
    return ids;
}

/* ── The frame ─────────────────────────────────────────────────────── */

const sw = (ll) => Places.toSweref(ll[0], ll[1]);   // [N, E]
const holeWays = holeIds.map((id) => {
    const w = osm.ways.get(String(id));
    if (!w) throw new Error(`hole way ${id} is not in the OSM download`);
    return w;
});
let nMin = Infinity, nMax = -Infinity, eMin = Infinity, eMax = -Infinity;
holeWays.forEach((w) => w.ll.forEach((ll) => {
    const [n, e] = sw(ll);
    nMin = Math.min(nMin, n); nMax = Math.max(nMax, n); eMin = Math.min(eMin, e); eMax = Math.max(eMax, e);
}));
// The frame: +z north, +x west, so +x is the player's left facing +z.
const E_REF = eMax + MARGIN * LONG_M, N_REF = nMin - MARGIN * LONG_M;
const toGame = (n, e) => [(E_REF - e) / LONG_M, (n - N_REF) / LONG_M];
const fromGame = (x, z) => [N_REF + z * LONG_M, E_REF - x * LONG_M];
const gx = (ll) => { const [n, e] = sw(ll); return toGame(n, e); };
const W = (eMax - eMin) / LONG_M + 2 * MARGIN, H = (nMax - nMin) / LONG_M + 2 * MARGIN;
const STEP = Math.max(1, Math.ceil(Math.sqrt(W * H / CELLS) * 20) / 20);
const nx = Math.ceil(W / STEP) + 1, nz = Math.ceil(H / STEP) + 1;
const r2 = (v) => Math.round(v * 100) / 100;
const RAYS = 40;           // radii to a mapped outline

/* ── Geometry helpers (game units) ─────────────────────────────────── */

function area(poly) { let a = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]); return Math.abs(a / 2); }
function centroid(poly) { let x = 0, z = 0; poly.forEach((p) => { x += p[0]; z += p[1]; }); return [x / poly.length, z / poly.length]; }
// The middle of the area, not of the outline's points: a mapper puts more
// points round a bend, which pulled centroid() metres off a kidney bunker.
function middle(poly) {
    let a = 0, x = 0, z = 0;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const c = poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
        a += c; x += (poly[j][0] + poly[i][0]) * c; z += (poly[j][1] + poly[i][1]) * c;
    }
    return Math.abs(a) < 1e-9 ? centroid(poly) : [x / (3 * a), z / (3 * a)];
}
function inPoly(x, z, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, zi] = poly[i], [xj, zj] = poly[j];
        if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
}
function segDist(px, pz, a, b) {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz;
    const t = L ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / L)) : 0;
    return Math.hypot(px - a[0] - t * dx, pz - a[1] - t * dz);
}
function edgeDist(x, z, poly) { let d = Infinity; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) d = Math.min(d, segDist(x, z, poly[j], poly[i])); return d; }
function lineDist(x, z, line) { let d = Infinity; for (let i = 1; i < line.length; i++) d = Math.min(d, segDist(x, z, line[i - 1], line[i])); return d; }
// An ellipse with the polygon's area and the proportions of its box.
function ellipse(poly, lo, hi) {
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    let rx = (Math.max(...xs) - Math.min(...xs)) / 2, rz = (Math.max(...zs) - Math.min(...zs)) / 2;
    const k = Math.sqrt(area(poly) / (Math.PI * Math.max(1e-6, rx * rz)));
    rx = Math.max(lo, Math.min(hi, rx * k)); rz = Math.max(lo, Math.min(hi, rz * k));
    const c = REFINED ? middle(poly) : centroid(poly);
    return [r2(c[0]), r2(c[1]), r2(rx), r2(rz)];
}
// Discs packed into a polygon, biggest first: the fairway's paint and a
// pond's lobes. `grow` widens each past the edge it touches.
function pack(poly, opts) {
    const o = Object.assign({ cell: 0.5, min: 0.8, max: 9, grow: 0, gap: 0.75 }, opts);
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    const cand = [];
    for (let z = Math.min(...zs); z <= Math.max(...zs); z += o.cell) {
        for (let x = Math.min(...xs); x <= Math.max(...xs); x += o.cell) {
            if (!inPoly(x, z, poly)) continue;
            const d = edgeDist(x, z, poly);
            if (d >= o.min * 0.6) cand.push([x, z, d]);
        }
    }
    cand.sort((a, b) => b[2] - a[2]);
    const out = [];
    for (const c of cand) {
        const r = Math.min(o.max, c[2] + o.grow);
        if (r < o.min) break;
        if (out.some((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) < o.gap * Math.min(q[2], r))) continue;
        out.push([r2(c[0]), r2(c[1]), r2(r)]);
    }
    return out;
}
const closed = (w) => w.ll.length > 3 && w.refs[0] === w.refs[w.refs.length - 1];
const poly = (w) => w.ll.slice(0, -1).map(gx);
const inGrid = (p) => p[0] > 2 && p[0] < W - 2 && p[1] > 2 && p[1] < H - 2;

/* ── Holes, greens, tees, fairways, bunkers, water ─────────────────── */

const of = (pred) => [...osm.ways.values()].filter((w) => pred(w.tags) && closed(w) && !PHOTO.skip.includes(w.id)).map((w) => ({ w, p: poly(w) })).filter((f) => f.p.every(inGrid) || f.p.some(inGrid));
const greensOsm = of((t) => t.golf === 'green');
const teesOsm = of((t) => t.golf === 'tee');
const fairOsm = of((t) => t.golf === 'fairway');
const sandOsm = of((t) => t.golf === 'bunker');
const waterOsm = of((t) => t.golf === 'water_hazard' || t.golf === 'lateral_water_hazard' || t.natural === 'water' || t.landuse === 'reservoir' || t.landuse === 'basin');
// A stream that leaves the ground and comes back is two streams: joined up,
// the canal through Vesterby's lake cut a straight line over the course.
const runs = (l) => l.reduce((o, p) => { if (inGrid(p)) o[o.length - 1].push(p); else if (o[o.length - 1].length) o.push([]); return o; }, [[]]).filter((q) => q.length > 1);
const roofs = REFINED ? of((t) => t.building).map((f) => f.p) : [];
// `photo.water` moves the water as `shift` moves the rest; a trace is off the photo already.
const wetShift = (w, p) => PHOTO.water && w.id > 0 ? p.map((q) => [q[0] - PHOTO.water[0] / LONG_M, q[1] + PHOTO.water[1] / LONG_M]) : p;
waterOsm.forEach((f) => { f.p = wetShift(f.w, f.p); });
const streamsOsm = [...osm.ways.values()].filter((w) => /^(stream|ditch|drain|canal)$/.test(w.tags.waterway || '') && !closed(w) && !PHOTO.skip.includes(w.id) &&
    !(REFINED && w.tags.tunnel)).flatMap((w) => runs(wetShift(w, w.ll.map(gx))));

const COMPASS = ['north', 'north-west', 'west', 'south-west', 'south', 'south-east', 'east', 'north-east'];
const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const holes = holeWays.map((w, i) => {
    const line = w.ll.map(gx);
    const tee = line[0], end = line[line.length - 1];
    let metres = 0;
    for (let k = 1; k < line.length; k++) metres += Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]) * LONG_M;
    const gp = greensOsm.find((g) => inPoly(end[0], end[1], g.p)) ||
        greensOsm.map((g) => ({ g, d: Math.hypot(centroid(g.p)[0] - end[0], centroid(g.p)[1] - end[1]) })).sort((a, b) => a.d - b.d).filter((q) => q.d < 8).map((q) => q.g)[0];
    const green = gp ? ellipse(gp.p, R.greenLo || 1.7, 4.2) : [r2(end[0]), r2(end[1]), 2.3, 2.3];
    const tp = teesOsm.find((t) => inPoly(tee[0], tee[1], t.p)), first = tee.slice();
    const shape = gp ? outline(gp.p, green, 1.2, R.greenLo ? 0.8 : 0.5) : 0;
    const teeR = tp ? Math.max(0.8, Math.min(1.3, Math.sqrt(area(tp.p) / Math.PI))) : 1.1;
    const par = (R.par && R.par[i + 1]) || +w.tags.par || (metres < 230 ? 3 : metres < 440 ? 4 : 5);
    const ts = PHOTO.tee[i + 1], gs = gp && gp.w.id < 0 ? null : shiftOf(i + 1);
    if (gs) { green[0] = r2(green[0] - gs[0] / LONG_M); green[1] = r2(green[1] + gs[1] / LONG_M); }
    if (ts) {
        line[0] = [tee[0] - ts[0] / LONG_M, tee[1] + ts[1] / LONG_M];
        tee[0] = line[0][0]; tee[1] = line[0][1];
        metres = 0;
        for (let k = 1; k < line.length; k++) metres += Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]) * LONG_M;
    }
    return { n: i + 1, par, line, tee: [r2(tee[0]), r2(tee[1])], teeR: r2(teeR), green, metres: Math.round(metres), osm: w.id, matched: !!gp, shape, first };
});

// What a hole's own features move by, in units (metres east and north in the
// recipe); the hole is the one a point lies nearest.
const nudge = (x, z) => {
    let best = null, bd = Infinity;
    holes.forEach((h) => { const d = lineDist(x, z, h.line); if (d < bd) { bd = d; best = h; } });
    const s = shiftOf(best.n) || [0, 0];
    return [-s[0] / LONG_M, s[1] / LONG_M];
};
// Bunkers by the hole they are nearest.
const bunkers = [];
sandOsm.forEach((s) => {
    const e = ellipse(s.p, 0.45, 3.2);
    let best = -1, bd = Infinity;
    holes.forEach((h, i) => { const d = Math.min(lineDist(e[0], e[1], h.line), Math.hypot(e[0] - h.green[0], e[1] - h.green[1])); if (d < bd) { bd = d; best = i; } });
    if (bd >= 20) return;
    const sh = s.w.id < 0 ? null : shiftOf(best + 1);     // a trace is off the photo already
    if (sh) { e[0] = r2(e[0] - sh[0] / LONG_M); e[1] = r2(e[1] + sh[1] / LONG_M); }
    const b = [best + 1].concat(e);
    b.shape = outline(s.p, e, R.sandLo || 0.32, 0.6);
    bunkers.push(b);
});
/* The mapped outlines (v1.479.0): a green or a bunker was an oval of its
   area, and every tee a disc. Now each goes out as 40 radii in cm round its
   middle, and the club's other tees as [x, z, half width, half length,
   bearing] (courses.js → cutTo, teeCut). The oval stays: the ground is
   levelled for it, so an outline keeps within reach of it. */
function outline(p, e, lo, over) {
    const c = middle(p), k = Math.sqrt(e[2] * e[3] * Math.PI / Math.max(1e-6, area(p)));
    if (!inPoly(c[0], c[1], p)) return 0;
    const raw = Array.from({ length: RAYS }, (_, i) => {
        const a = i / RAYS * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
        let d = Infinity;
        for (let q = 0, j = p.length - 1; q < p.length; j = q++) {
            const ex = p[q][0] - p[j][0], ez = p[q][1] - p[j][1], den = dx * ez - dz * ex;
            if (Math.abs(den) < 1e-12) continue;
            const wx = p[j][0] - c[0], wz = p[j][1] - c[1], t = (wx * ez - wz * ex) / den, u = (wx * dz - wz * dx) / den;
            if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9) d = Math.min(d, t);
        }
        const oval = e[2] * e[3] / Math.hypot(e[3] * dx, e[2] * dz);
        return Math.max(lo, Math.min(oval + over, d * k));
    });
    // A mapper's corners, taken off.
    return raw.map((r, i) => Math.round((r * 2 + raw[(i + 1) % RAYS] + raw[(i + RAYS - 1) % RAYS]) * 25));
}
function box(p) {
    const c = middle(p);
    let best = null;
    for (let k = 0; k < 90; k++) {
        const a = k / 90 * Math.PI, ux = Math.cos(a), uz = Math.sin(a);
        const s = p.map((q) => (q[0] - c[0]) * ux + (q[1] - c[1]) * uz), t = p.map((q) => (q[1] - c[1]) * ux - (q[0] - c[0]) * uz);
        const l = Math.max(...s) - Math.min(...s), w = Math.max(...t) - Math.min(...t);
        if (l >= w && (!best || l * w < best.l * best.w)) best = { x: c[0], z: c[1], l, w, yaw: a };
    }
    return best;
}
const sandShape = new Map(bunkers.map((b) => [b, b.shape]));
function shapes(list) {
    const teeOf = holes.map((h) => teesOsm.find((t) => inPoly(h.first[0], h.first[1], t.p)));
    const tees = [];
    teesOsm.forEach((t) => {
        if (teeOf.includes(t)) return;
        const b = box(t.p), s = t.w.id < 0 ? [0, 0] : nudge(b.x, b.z), x = b.x + s[0], z = b.z + s[1];
        if (!holes.some((h) => lineDist(x, z, h.line) < 5 && Math.hypot(x - h.tee[0], z - h.tee[1]) < Math.max(12, h.metres / LONG_M * 0.4))) return;
        if (b.w < 0.45 || b.l > 9) return;
        tees.push([r2(x), r2(z), r2(Math.min(1.1, b.w / 2)), r2(Math.min(2.4, b.l / 2)), r2(b.yaw)]);
    });
    return {
        greens: holes.map((h) => h.shape), bunkers: list.map((b) => sandShape.get(b) || 0),
        // A square tee says nothing about which way it lies.
        teeYaw: teeOf.map((t) => { const b = t && box(t.p); return b && b.l > b.w * 1.25 ? r2(b.yaw) : null; }).map((y, i) => (PHOTO.teeYaw && PHOTO.teeYaw[i + 1]) ?? y),
        // The mown top's own half width and half length, as far as the ground is levelled for it.
        teeBox: teeOf.map((t) => { const b = t && box(t.p); return b ? [r2(Math.max(0.52, Math.min(0.72, b.w / 2))), r2(Math.max(1, Math.min(1.45, b.l / 2)))] : [0.6, 1.3]; }).map((b, i) => (PHOTO.teeBox && PHOTO.teeBox[i + 1]) ?? b), tees
    };
}
/* Where a tee shot is pointed (`hole.aim`): the game's first look was at the
   flag, which on a dogleg is over the trees or into the pond (the owner on
   Landeryd Masters 10: "initial aim might be off"). The best spot a driver
   reaches: on fairway, far along the mapped line, with no tree on the way out
   and clear of sand and water. 0: the flag, on a par three, where the flag is
   in reach, or where the two agree to 1.5 degrees. */
const DRIVE = [150, 215];     // metres from the tee, looked at for a landing
function aims(raw) {
    const discs = (list, x, z, more) => list.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] + more);
    const water = (raw.ponds || []).flat().concat((raw.streams || []).flatMap((q) => q.pts.map((p) => [p[0], p[1], q.w])));
    const sand = raw.bunkers.map((b) => [b[1], b[2], Math.max(b[3], b[4])]);
    return holes.map((h) => {
        const [tx, tz] = h.tee, to = Math.hypot(h.green[0] - tx, h.green[1] - tz), flagAt = Math.atan2(h.green[0] - tx, h.green[1] - tz);
        const blocked = (a, r) => raw.trees.filter((t) => { const u = (t[0] - tx) * Math.sin(a) + (t[1] - tz) * Math.cos(a), v = (t[0] - tx) * Math.cos(a) - (t[1] - tz) * Math.sin(a); return u > 1 && u < r - 1 && Math.abs(v) < 1.1; }).length;
        if (h.par === 3 || (to < DRIVE[1] / LONG_M && !blocked(flagAt, to))) return 0;
        const along = (x, z) => {
            let best = [Infinity, 0], s = 0;
            for (let i = 1; i < h.line.length; i++) {
                const [a, b] = [h.line[i - 1], h.line[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
                const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / L / L)), d = Math.hypot(a[0] + t * (b[0] - a[0]) - x, a[1] + t * (b[1] - a[1]) - z);
                if (d < best[0]) best = [d, s + t * L];
                s += L;
            }
            return best;
        };
        let best = null;
        for (let a = flagAt - 1; a <= flagAt + 1; a += 0.01) {
            const trees = Math.min(4, blocked(a, 30));
            for (let r = DRIVE[0] / LONG_M; r <= Math.min(DRIVE[1] / LONG_M, to - 3); r += 1) {
                const x = tx + Math.sin(a) * r, z = tz + Math.cos(a) * r, [off, s] = along(x, z);
                if (off > 7) continue;
                let mown = 0;
                for (let k = 0; k < 12; k++) for (const q of [1.2, 2.6]) if (discs(raw.fairways, x + Math.cos(k * Math.PI / 6) * q, z + Math.sin(k * Math.PI / 6) * q, 0)) mown += 1 / 24;
                const score = 3 * mown + s * 0.07 - off * 0.12 - trees * 0.6 - (discs(water, x, z, 1.5) ? 2 : 0) - (discs(sand, x, z, 1) ? 0.6 : 0);
                if (!best || score > best.score) best = { score, x, z, a, mown, trees };
            }
        }
        return best && Math.abs(best.a - flagAt) > 0.026 ? [r2(best.x), r2(best.z)] : 0;
    });
}
// --aims: only the aims, into the club's file as it stands.
// --shapes: only these, into the club's file as it stands (no laser needed).
if (flag('shapes') || flag('aims')) {
    const file = join(ROOT, 'golf3d', 'js', `club-${clubId}.js`), text = readFileSync(file, 'utf8');
    const at = text.indexOf('var raw = ') + 10, end = text.indexOf('\n', at);
    const raw = JSON.parse(text.slice(at, end).replace(/;\s*$/, ''));
    // The bake may have slid a bunker off a bank or left it out.
    const list = raw.bunkers.map((b) => bunkers.filter((q) => q[0] === b[0] && q[3] === b[3] && q[4] === b[4])
        .map((q) => [q, Math.hypot(q[1] - b[1], q[2] - b[2])]).filter((q) => q[1] < 5).sort((p, q) => p[1] - q[1]).map((q) => q[0])[0]);
    if (flag('shapes')) raw.shapes = shapes(list);
    raw.aims = aims(raw);
    const off = holes.filter((h, i) => Math.hypot(h.green[0] - raw.holes[i].green[0], h.green[1] - raw.holes[i].green[1]) > 0.05);
    if (off.length) throw new Error(`the map has moved since the bake: greens ${off.map((h) => h.n).join(', ')}`);
    if (!DRY) writeFileSync(file, text.slice(0, at) + JSON.stringify(raw) + ';' + text.slice(end));
    console.log(`${clubId} aims, degrees off the flag: ${raw.aims.map((q, i) => { const h = holes[i], f = Math.atan2(h.green[0] - h.tee[0], h.green[1] - h.tee[1]); return q ? `${h.n}:${Math.round((Math.atan2(q[0] - h.tee[0], q[1] - h.tee[1]) - f) * 57.3)}` : ''; }).filter(Boolean).join(' ')}`);
    if (flag('shapes')) console.log(`${clubId}: ${raw.shapes.greens.filter(Boolean).length} of ${holes.length} greens, ${raw.shapes.bunkers.filter(Boolean).length} of ${list.length} bunkers with their outline, ${raw.shapes.tees.length} more tees, ${raw.shapes.teeYaw.filter((v) => v !== null).length} tees with a bearing`);
    process.exit(0);
}
// Ponds as packed lobes [x, z, r]; streams as lines.
const ponds = [], lakes = [], LAKE = 1200;       // units²: past this a pond is laid as a river is
waterOsm.forEach((wt) => {
    if (REFINED && area(wt.p) > LAKE) { lakes.push(wt); return; }
    const lobes = pack(PHOTO.cutBanks ? rounded(wt.p) : wt.p, PHOTO.cutBanks ? { cell: 0.25, min: 0.4, max: 2.4, grow: 0.3, gap: 0.42 } : { min: 0.5, max: 2.4, grow: 0.3, gap: 0.6 });
    if (lobes.length) ponds.push(lobes);
});
const rivers = [], REACH = 8, RIVER_DEEP = 0.5;
// A river is a relation, and its outline runs for kilometres either way: only
// the reach inside the ground's level part is water here, in bigger lobes.
if (REFINED) osm.rels.filter((q) => q.tags.natural === 'water' && !PHOTO.skip.includes(q.id)).forEach((q) => {
    const ways = (role) => q.members.filter((m) => m.type === 'way' && m.role === role).map((m) => osm.ways.get(m.ref)).filter((w) => w && closed(w));
    ways('outer').forEach((w) => { const k = lakes.findIndex((l) => l.w === w); if (k >= 0) lakes.splice(k, 1); });
    bigWater('relation ' + q.id, ways('outer').map(poly), ways('inner').map(poly));
});
lakes.forEach((l) => bigWater('way ' + l.w.id, [l.p], []));
// How far (x, z) lies inside a river's mapped outline; negative on land.
function riverIn(q, x, z) {
    const d = Math.min(...q.rings.concat(q.isles).map((p) => edgeDist(x, z, p)));
    if (!q.rings.some((p) => inPoly(x, z, p)) || q.isles.some((p) => inPoly(x, z, p))) return -d;
    // The tiles follow the lobes, which stop at the ground's edge and where it
    // is too narrow for one. A bed that ran on would let the water out.
    return Math.min(d, 0.5 + Math.max(...q.lobes.map((l) => l[2] - Math.hypot(x - l[0], z - l[1]))));
}
function bigWater(name, rings, isles) {
    // A lake to the west (`openWest`) runs to the ground's own edge, and off it.
    // One to the south (`openSouth`, Åtvidaberg's Bysjön) runs off that edge and
    // as far as it reaches along the two beside it. Only the lake that is there.
    const south = !!R.openSouth && rings.some((p) => p.some((q) => q[1] < 0)), open = R.openWest || south;
    const far = open ? W : W - FADE - 2, lo = open ? 0 : FADE + 2, hi = R.openWest ? H : H - FADE - 2, near = south ? 0 : FADE + 2;
    const inside = (p) => p[0] > near && p[0] < far && p[1] > lo && p[1] < hi;
    const lobes = [];
    rings.forEach((p) => {
        if (!p.some(inside)) return;
        const cand = [];
        for (let z = lo; z <= hi; z += 0.8) for (let x = near; x <= far; x += 0.8) {
            if (!inPoly(x, z, p) || isles.some((k) => inPoly(x, z, k))) continue;
            const d = Math.min(edgeDist(x, z, p), ...isles.map((k) => edgeDist(x, z, k)));
            if (d > 1) cand.push([x, z, d]);
        }
        cand.sort((a, b) => b[2] - a[2]);
        for (const c of cand) {
            const r = Math.min(4.5, c[2] + 0.3);
            if (lobes.some((l) => Math.hypot(l[0] - c[0], l[1] - c[1]) < 0.85 * Math.min(l[2], r))) continue;
            lobes.push([r2(c[0]), r2(c[1]), r2(r)]);
        }
    });
    if (!lobes.length) return;
    // Drawn as level tiles side by side. The game sets a pond's water by the
    // lowest ground round its box, and one box round a river's bend takes in
    // the low country beside it: the river sank out of sight.
    const tiles = new Set();
    lobes.forEach((l) => {
        for (let a = Math.floor((l[0] - l[2] - 1.5 * STEP) / REACH); a <= Math.floor((l[0] + l[2] + 1.5 * STEP) / REACH); a++)
            for (let b = Math.floor((l[1] - l[2] - 1.5 * STEP) / REACH); b <= Math.floor((l[1] + l[2] + 1.5 * STEP) / REACH); b++) {
            if (!open || (a * REACH < W && b * REACH < H && a >= 0 && b >= 0)) tiles.add(a + ',' + b);
        }
    });
    ponds.push(lobes);
    rivers.push({ lobes, rings, isles, south, tiles: [...tiles].map((k) => k.split(',').map((v) => v * REACH)) });
    console.log(`big water: ${name}, ${lobes.length} lobes over ${tiles.size} tiles`);
}
// `ditch`: the half width of a dug ditch, for a club whose streams are only that;
// the game else draws no burn narrower than 13 m from lip to lip (Mariestad 7 and 8).
const streams = streamsOsm.map((l) => ({ w: 0.7, ...(R.ditch ? { thin: R.ditch } : {}), pts: l.filter(inGrid).map((p) => [r2(p[0]), r2(p[1])]) })).filter((s) => s.pts.length > 1);
// Fairway paint: each mapped fairway near the holes, filled with discs that
// stop short of the water. A mapped fairway runs on over the pond in it, and
// paint over the pond's bowl is a bank the ball will not sit on (Falsterbo 1
// held 367% of what fairway can).
const WET_GAP = 1.8, fairways = [];
const dryRoom = (x, z) => {
    let room = 7;
    ponds.forEach((p) => p.forEach((l) => { room = Math.min(room, Math.hypot(x - l[0], z - l[1]) - l[2] - WET_GAP); }));
    streams.forEach((st) => { room = Math.min(room, lineDist(x, z, st.pts) - 1.1 - WET_GAP); });
    return room;
};
fairOsm.forEach((f) => {
    const c = centroid(f.p);
    if (!holes.some((h) => lineDist(c[0], c[1], h.line) < 14)) return;
    const s = f.w.id < 0 ? [0, 0] : nudge(c[0], c[1]);
    fairways.push(...fillDiscs(rounded(f.p.map((p) => [p[0] + s[0], p[1] + s[1]])), { room: dryRoom, cell: 0.24 }));
});

/* ── Laser: ground and canopy ──────────────────────────────────────── */

const pad = 10 * LONG_M;
const E0 = E_REF - W * LONG_M - pad, N0 = N_REF - pad;
const SIZE = Math.max(W, H) * LONG_M + 2 * pad;
const index = JSON.parse(readFileSync(download(INDEX_URL, join(WORK, 'rutor.json'), 'the laser tile index'), 'utf8'));
const tiles = [];
for (let n = Math.floor(N0 / 2500) * 2500; n < N0 + SIZE; n += 2500) {
    for (let e = Math.floor(E0 / 2500) * 2500; e < E0 + SIZE; e += 2500) {
        const files = index.rutor[`${n / 100}_${e / 100}`];
        if (!files || !files.length) { console.warn(`no laser tile at N ${n} E ${e}`); continue; }
        const f = (R.tile && files.find((x) => x.o === R.tile)) || files[0];
        tiles.push({ key: `${n / 100}_${e / 100}`, scan: f.o, date: f.d, url: f.h.startsWith('http') ? f.h : DL_BASE + f.h });
    }
}

const lp = await createLazPerf();
const ground = new Laser.GroundGrid(0, 0, SIZE, GROUND_CELL);
const cn = Math.ceil(SIZE / CHM_CELL);
const vegTop = new Float32Array(cn * cn).fill(-Infinity);
const vegN = new Uint16Array(cn * cn);
const water = new Uint32Array(ground.n * ground.n);
const origin = [E0, N0, 0];

function fileSource(path) {
    const fd = openSync(path, 'r');
    return { size: fstatSync(fd).size, read(offset, length) { const b = Buffer.alloc(length); readSync(fd, b, 0, length, offset); return Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + length)); } };
}
const opened = [];
for (const t of tiles) {
    const path = download(t.url, join(WORK, t.url.split('/').pop()), `laser tile ${t.key} (${t.scan}, ${t.date})`);
    const src = fileSource(path), file = await Copc.open(src);
    opened.push({ t, src, file });
}
async function eachNode(fn) {
    for (const { src, file } of opened) {
        for (const node of file.nodes) {
            const b = node.bounds;
            if (node.pointCount <= 0 || b.max[0] < E0 || b.min[0] > E0 + SIZE || b.max[1] < N0 || b.min[1] > N0 + SIZE) continue;
            const chunk = new Uint8Array(await src.read(node.offset, node.byteSize));
            fn(Copc.decodeNode(lp, file.header, chunk, node.pointCount, origin, file.info.gpsMin));
        }
    }
}
let points = 0;
await eachNode((d) => {
    points += d.count;
    ground.add(d.position, d.classification, d.count);
    for (let i = 0; i < d.count; i++) {
        if (d.classification[i] !== Laser.WATER) continue;
        const x = d.position[i * 3], y = d.position[i * 3 + 1];
        if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) continue;
        water[Math.floor(y / GROUND_CELL) * ground.n + Math.floor(x / GROUND_CELL)]++;
    }
});
ground.fill();
await eachNode((d) => {
    for (let i = 0; i < d.count; i++) {
        if (!Laser.isVegetation(d.classification[i])) continue;
        const x = d.position[i * 3], y = d.position[i * 3 + 1];
        if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) continue;
        const k = Math.floor(y / CHM_CELL) * cn + Math.floor(x / CHM_CELL);
        const z = d.position[i * 3 + 2];
        if (z > vegTop[k]) vegTop[k] = z;
        if (vegN[k] < 65535) vegN[k]++;
    }
});
const groundAt = (n, e) => ground.heightAt(e - E0, n - N0);

/* ── The height grid (units) ───────────────────────────────────────── */

const EXAG = R.exag || 2;
let h = new Float32Array(nx * nz);
for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
        // A 3×3 of samples across the cell: the grid is coarser than the scan.
        let s = 0;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
            const [n, e] = fromGame(i * STEP + a * STEP / 3, j * STEP + b * STEP / 3);
            s += groundAt(n, e);
        }
        h[j * nx + i] = s / 9 * EXAG / LONG_M;
    }
}
// Level: the border's mean is zero, so the fade meets the surround halfway.
let edge = 0, ne = 0;
for (let i = 0; i < nx; i++) { edge += h[i] + h[(nz - 1) * nx + i]; ne += 2; }
for (let j = 0; j < nz; j++) { edge += h[j * nx] + h[j * nx + nx - 1]; ne += 2; }
edge /= ne;
for (let k = 0; k < h.length; k++) h[k] -= edge;

// Where play is: fairway paint, greens, tees (and their aprons).
const mask = new Uint8Array(nx * nz), pin = new Uint8Array(nx * nz);
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = i * STEP, z = j * STEP, k = j * nx + i;
    if (fairways.some((d) => Math.hypot(x - d[0], z - d[1]) < d[2] + 1)) mask[k] = 1;
    holes.forEach((hl) => {
        const g = hl.green;
        if (Math.hypot((x - g[0]) / (g[2] + 2), (z - g[1]) / (g[3] + 2)) < 1) mask[k] = 1;
        if (Math.hypot(x - hl.tee[0], z - hl.tee[1]) < hl.teeR + 1.5) mask[k] = 1;
    });
}
// A ball below CONFIG.OOB_Y (-6) has fallen off the world. A course lower
// than the country round it sinks there when the border's mean is zero:
// Äppelgården, under Hallandsåsen, had its greens at -10 and every tee shot
// was out before it moved. Such a course is lifted until its lowest mown
// ground is at FLOOR; the fade still eases the border to the surround. A
// course already above FLOOR is left where it was.
const FLOOR = -4;            // two units above OOB_Y; Båstad, the lowest of the first three, is at -3.6
let playLo = Infinity;
for (let k = 0; k < h.length; k++) if (mask[k]) playLo = Math.min(playLo, h[k]);
if (playLo < FLOOR) for (let k = 0; k < h.length; k++) h[k] += FLOOR - playLo;
const lift = Math.max(0, FLOOR - playLo), h0 = Float32Array.from(h);   // the scan before grading, for the detail grid
function smooth(pass) {
    for (let p = 0; p < pass; p++) {
        const o = new Float32Array(h);
        for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
            const k = j * nx + i;
            o[k] = (4 * h[k] + 2 * (h[k - 1] + h[k + 1] + h[k - nx] + h[k + nx]) + h[k - nx - 1] + h[k - nx + 1] + h[k + nx - 1] + h[k + nx + 1]) / 16;
        }
        h = o;
    }
}
// Grades: mown ground no steeper than the ball will sit on (HOLD.fairway
// 0.32, less room for the green's own shaping); the rough a bank at most.
function clamp(iter) {
    for (let it = 0; it < iter; it++) {
        let moved = 0;
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
            const k = j * nx + i;
            [[i + 1 < nx, k + 1], [j + 1 < nz, k + nx]].forEach(([ok, q]) => {
                if (!ok) return;
                const lim = (mask[k] || mask[q] ? 0.2 : 0.5) * STEP, d = h[q] - h[k];
                if (Math.abs(d) <= lim) return;
                const over = Math.abs(d) - lim, sgn = Math.sign(d);
                if (pin[k] && pin[q]) return;
                if (pin[k]) h[q] -= sgn * over;
                else if (pin[q]) h[k] += sgn * over;
                else { h[q] -= sgn * over / 2; h[k] += sgn * over / 2; }
                moved++;
            });
        }
        if (!moved) break;
    }
}
const sstep = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const levels = [];
function level(cx, cz, rx, rz, ring) {
    levels.push([cx, cz, rx, rz, ring]);
    let s = 0, n = 0;
    const cells = [];
    for (let j = Math.max(0, Math.floor((cz - rz - ring) / STEP)); j <= Math.min(nz - 1, Math.ceil((cz + rz + ring) / STEP)); j++) {
        for (let i = Math.max(0, Math.floor((cx - rx - ring) / STEP)); i <= Math.min(nx - 1, Math.ceil((cx + rx + ring) / STEP)); i++) {
            const x = i * STEP, z = j * STEP, q = Math.hypot((x - cx) / rx, (z - cz) / rz);
            const out = (q - 1) * Math.min(rx, rz);    // units outside the edge
            cells.push([j * nx + i, out]);
            if (out <= 0) { s += h[j * nx + i]; n++; }
        }
    }
    if (!n) return;
    const y = s / n;
    // The ring eases into what is there, and never into ground another green
    // or tee has already levelled: Båstad 10's pin rolled by 0.018 where the
    // next hole's ring ran over it.
    cells.forEach(([k, out]) => {
        if (out <= 0) { h[k] = y; pin[k] = 1; } else if (out < ring && !pin[k]) h[k] = y + (h[k] - y) * sstep(out / ring);
    });
}
smooth(1);
clamp(60);
holes.forEach((hl) => {
    // Past the cup's clearing wherever the pin is cut (courses.js →
    // autoGround offsets it up to 0.32; CUP_FLAT 1.25), by a cell and a half.
    const flat = 0.35 + 1.25 + 1.5 * STEP + 0.2;
    level(hl.green[0], hl.green[1], Math.max(flat, hl.green[2] + 0.6), Math.max(flat, hl.green[3] + 0.6), 2.5);
    level(hl.tee[0], hl.tee[1], hl.teeR + 0.6, hl.teeR + 0.6, 2);
});
clamp(80);
// A river is level. The scan has next to no ground returns on it, so its bed
// is laid under one height, the low quarter of its banks, and no bank in a
// tile of it may lie under the water that will stand there.
rivers.forEach((q) => {
    const at = (x, z) => h[Math.round(z / STEP) * nx + Math.round(x / STEP)];
    const banks = [];
    q.lobes.forEach((l) => { for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, x = l[0] + Math.cos(a) * (l[2] + 1), z = l[1] + Math.sin(a) * (l[2] + 1); if (!q.lobes.some((m) => Math.hypot(m[0] - x, m[1] - z) < m[2] + 0.5)) banks.push(at(x, z)); } });
    banks.sort((a, b) => a - b);
    const L = q.level = banks[Math.floor(banks.length / 4)];
    // By an open lake no land lies under the water, tile or no tile.
    const shoreX = Math.min(...q.tiles.map((b) => b[0])) - 2 * STEP, shoreZ = Math.max(...q.tiles.map((b) => b[1])) + REACH + 2 * STEP;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const x = i * STEP, z = j * STEP, k = j * nx + i;
        // The bank is a slope through the mapped line, not a step at the
        // nearest grid point, or the waterline comes out as stairs.
        const f = q.lobes.some((l) => Math.hypot(x - l[0], z - l[1]) < l[2] + 3 * STEP) ? riverIn(q, x, z) / (1.3 * STEP) : -1;
        if (f >= 1) h[k] = L - RIVER_DEEP;
        else if (f > -1) {
            const s = Math.max(0, -f), line = L - RIVER_DEEP * f;
            h[k] = line + (Math.max(h[k], L) - line) * s * s * (3 - 2 * s);
        } else if ((R.openWest && x > shoreX) || (q.south && z < shoreZ) || q.tiles.some((b) => x > b[0] - STEP && x < b[0] + REACH + STEP && z > b[1] - STEP && z < b[1] + REACH + STEP)) h[k] = Math.max(h[k], L);
    }
    console.log(`  river level ${r2(L)}`);
});
// `photo.level`: every pond laid full. The game draws a pond as one box of
// water, at the lowest ground round the box, so a pond on a slope sank into
// its bowl: Äppelgården's kidney was three puddles and 18's moat was dry. Here
// the pond lies at the low quarter of its banks, and ground in and round its
// box that is lower is raised to hold it, as the real one's dam does. `brim`
// says how far up its banks another club's lies (0.25, the low quarter).
const boxes = [];
if (PHOTO.level) {
    const at = (x, z) => h[Math.round(z / STEP) * nx + Math.round(x / STEP)];
    // One at the ground's edge, where all of it is eased to the border's level,
    // is left for the game to lay as before.
    const inner = (p) => p.every((l) => Math.min(l[0], l[1], W - l[0], H - l[1]) - l[2] - 0.7 > FADE), edge = [];
    ponds.filter((p) => !rivers.some((q) => q.lobes === p)).forEach((p) => {
        if (!inner(p)) { edge.push(p); return; }
        const banks = [];
        p.forEach((l) => { for (let k = 0; k < 8; k++) {
            const a = k * Math.PI / 4, x = l[0] + Math.cos(a) * (l[2] + 0.7), z = l[1] + Math.sin(a) * (l[2] + 0.7);
            if (!p.some((m) => Math.hypot(m[0] - x, m[1] - z) < m[2] + 0.4)) banks.push(at(x, z));
        } });
        banks.sort((a, b) => a - b);
        const side = (i, s) => s * Math.max(...p.map((l) => s * l[i] + l[2]));
        boxes.push({ p, y: banks[Math.floor(banks.length * (PHOTO.brim || 0.25))], x0: side(0, -1), x1: side(0, 1), z0: side(1, -1), z1: side(1, 1) });
    });
    // Two that run into each other are baked as one: the game carves them in
    // turn, and the second would take its level from the first one's bed. So
    // are two near enough for one's box of water to stand over the other
    // (Vesterby 17's lay two metres down), unless one is well above it.
    const under = (A, B) => A.p.some((l) => l[0] + l[2] + 0.4 > B.x0 && l[0] - l[2] - 0.4 < B.x1 && l[1] + l[2] + 0.4 > B.z0 && l[1] - l[2] - 0.4 < B.z1);
    for (let a = 0; a < boxes.length; a++) for (let b = boxes.length - 1; b > a; b--) {
        const A = boxes[a], B = boxes[b];
        if (!A.p.some((l) => B.p.some((m) => Math.hypot(l[0] - m[0], l[1] - m[1]) < l[2] + m[2])) &&
            !(Math.abs(A.y - B.y) < 0.4 && (under(A, B) || under(B, A)))) continue;
        boxes[a] = { p: A.p.concat(B.p), y: Math.min(A.y, B.y), x0: Math.min(A.x0, B.x0), x1: Math.max(A.x1, B.x1), z0: Math.min(A.z0, B.z0), z1: Math.max(A.z1, B.z1) };
        boxes.splice(b, 1); b = boxes.length;
    }
    ponds.splice(0, ponds.length, ...rivers.map((q) => q.lobes), ...boxes.map((b) => b.p), ...edge);
    const DAM = 0.3;            // the fall of the raised ground outside the box
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const x = i * STEP, z = j * STEP, k = j * nx + i;
        if (pin[k]) continue;
        for (const b of boxes) {
            const out = Math.hypot(Math.max(0, b.x0 - x, x - b.x1), Math.max(0, b.z0 - z, z - b.z1));
            if (b.p.some((l) => Math.hypot(x - l[0], z - l[1]) < l[2] + 0.3)) h[k] = b.y;
            else if (!boxes.some((c) => c.p.some((l) => Math.hypot(x - l[0], z - l[1]) < l[2] + 0.3))) h[k] = Math.max(h[k], b.y - Math.max(0, out - STEP) * DAM);
        }
    }
    // A burn that runs in or out stops at the dam: its bed cut through the bank
    // was a notch the pond's level sheet stood over, up to half a unit. What is
    // left between two ponds close together would lie as a puddle, so it goes.
    const DRY = 1.3, held = (x, z) => boxes.some((b) => x > b.x0 - DRY && x < b.x1 + DRY && z > b.z0 - DRY && z < b.z1 + DRY);
    streams.splice(0, streams.length, ...streams.flatMap((s) => {
        const runs = [[]];
        for (let i = 0; i + 1 < s.pts.length; i++) {
            const [a, b] = [s.pts[i], s.pts[i + 1]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25));
            for (let k = i ? 1 : 0; k <= n; k++) {
                const x = r2(a[0] + (b[0] - a[0]) * k / n), z = r2(a[1] + (b[1] - a[1]) * k / n), run = runs[runs.length - 1];
                if (held(x, z)) { if (run.length) runs.push([]); continue; }
                // Every quarter unit only where it is cut; else the line's own points.
                if (run.length > 1 && run.mid) run.pop();
                run.push([x, z]); run.mid = k < n;
            }
        }
        return runs.filter((r) => r.length > 1 && (runs.length === 1 || Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) > 6)).map((r) => ({ ...s, pts: [...r] }));
    }));
    boxes.forEach((b) => console.log(`  pond at ${r2(b.x0)}, ${r2(b.z0)} level ${r2(b.y)}`));
}
// `sea`: open water on more than one side (Falsterbo). Past the traced coasts
// the scan's flat sea becomes a bed under one level, out to the ground's edge;
// the beach is the scan's own, so where it dips under is the waterline. A great
// lake lies the same way (Mariestad, on Vänern): its trace has `lake`, rings
// that run on past the ground, in place of `coasts`, and its `level` in metres.
const sea = R.sea ? seaside() : null;
function seaside() {
    const land = JSON.parse(readFileSync(join(HERE, 'traces', `${clubId}-land.json`), 'utf8'));
    const { level = 0.15 } = land, areas = (land.lake || coasts(land.coasts)).map((p) => p.map(([e, n]) => [(E_REF - e) / LONG_M, (n - N_REF) / LONG_M]));
    function coasts([west, east]) {
        const far = 4000, a = west[0], b = west[west.length - 1], c = east[0], d = east[east.length - 1];
        return [[[a[0] + 0.7 * far, a[1] + far], ...west, [b[0], b[1] - far], [b[0] - far, b[1] - far], [a[0] - far, a[1] + far]],
            [[c[0] - 0.7 * far, c[1] - far], ...east, [d[0] + far, d[1] + 0.6 * far], [d[0] + far, c[1] - far]]];
    }
    const y = level * EXAG / LONG_M - edge + lift, tiles = [], D = 8;
    // How far out to sea a place is, less than nothing on land.
    const out = (x, z) => Math.max(...areas.map((p) => (inPoly(x, z, p) ? 1 : -1) * edgeDist(x, z, p)));
    for (let z = 0; z < H; z += D) {
        const d = Math.min(D, H - z);
        let run = null;
        for (let x = 0; x < W; x += D) {
            const w = Math.min(D, W - x), wet = [0, 0.5, 1].some((u) => [0, 0.5, 1].some((v) => out(x + u * w, z + v * d) > -1));
            if (wet && run) run[2] += w; else if (wet) tiles.push(run = [x, z, w, d]); else run = null;
        }
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const x = i * STEP, z = j * STEP, k = j * nx + i, s = out(x, z);
        if (s > 0) h[k] = Math.min(h[k], y - Math.min(0.6, 0.02 + s * 0.05));
        // No land in a tile of it may lie under the water that stands there.
        else if (s < -1.5 * STEP && tiles.some((t) => x > t[0] - STEP && x < t[0] + t[2] + STEP && z > t[1] - STEP && z < t[1] + t[3] + STEP)) h[k] = Math.max(h[k], y + 0.03);
    }
    console.log(`sea level ${r2(y)}, ${tiles.length} rows of tiles`);
    return { y, out, tiles: tiles.map((t) => t.map(r2)) };
}
// The border eased to zero over FADE units.
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    // x grows to the west: a lake there runs on to the horizon (openWest).
    const d = Math.min(i, j, R.openWest ? Infinity : nx - 1 - i, nz - 1 - j) * STEP;
    if (d >= FADE) continue;
    // …nor is it dammed where it leaves the ground north and south.
    let wet = 0;
    for (const q of rivers) if (R.openWest || q.south) for (const l of q.lobes) wet = Math.max(wet, 1 - (Math.hypot(i * STEP - l[0], j * STEP - l[1]) - l[2]) / 6);
    // The sea, and the beach beside it, run off the edge as they are.
    if (sea) wet = Math.max(wet, 1 + (sea.out(i * STEP, j * STEP) + 4) / 6);
    h[j * nx + i] *= Math.max(sstep(d / FADE), Math.min(1, wet));
}

/* A bunker on a bank its sand cannot hold slides off it. The graded ground
   is a bank wherever two levelled pads stand at different heights with too
   few cells between them, and the game adds a pin's terrace, a lip and the
   scoop on top: Äppelgården 9's greenside bunker, on the bank below its
   green, reached 0.59 against HOLD.sand 0.55. So a bunker whose ground is
   steeper than SAND_MAX anywhere under it moves to the nearest spot that is
   not (a spiral out to 4 units), clear of greens, tees and ponds; failing
   that it is left out, and the log says so. */
const gradAt = (x, z) => {
    const fx = Math.min(nx - 1.001, Math.max(0, x / STEP)), fz = Math.min(nz - 1.001, Math.max(0, z / STEP));
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * nx + i;
    const gx = ((h[k + 1] - h[k]) * (1 - tz) + (h[k + nx + 1] - h[k + nx]) * tz) / STEP;
    const gz = ((h[k + nx] - h[k]) * (1 - tx) + (h[k + nx + 1] - h[k + 1]) * tx) / STEP;
    return Math.hypot(gx, gz);
};
const bunkerGrad = (x, z, rx, rz) => {
    let g = 0;
    for (let a = -1; a <= 1.001; a += 0.125) for (let b = -1; b <= 1.001; b += 0.125) {
        if (a * a + b * b > 1) continue;
        g = Math.max(g, gradAt(x + a * rx, z + b * rz));
    }
    return g;
};
const bunkerFree = (x, z, rx, rz) =>
    holes.every((hl) => Math.hypot((x - hl.green[0]) / (hl.green[2] + rx + 0.4), (z - hl.green[1]) / (hl.green[3] + rz + 0.4)) > 1 &&
        Math.hypot(x - hl.tee[0], z - hl.tee[1]) > hl.teeR + Math.max(rx, rz) + 0.4) &&
    ponds.every((p) => p.every((l) => Math.hypot(x - l[0], z - l[1]) > l[2] + Math.max(rx, rz) + 0.3));
const SAND_MAX = R.sandMax || 0.42;
let slid = 0;
const dropped = [];
for (let n = bunkers.length - 1; n >= 0; n--) {
    const b = bunkers[n];
    if (bunkerGrad(b[1], b[2], b[3], b[4]) <= SAND_MAX) continue;
    let best = null;
    for (let r = 0.25; r <= 4 && !best; r += 0.25) {
        for (let k = 0; k < 24; k++) {
            const x = b[1] + Math.cos(k / 24 * Math.PI * 2) * r, z = b[2] + Math.sin(k / 24 * Math.PI * 2) * r;
            if (!bunkerFree(x, z, b[3], b[4])) continue;
            const g = bunkerGrad(x, z, b[3], b[4]);
            if (g <= SAND_MAX && (!best || g < best[2])) best = [x, z, g];
        }
    }
    if (best) { b[1] = r2(best[0]); b[2] = r2(best[1]); slid++; }
    else { dropped.push(b[0]); bunkers.splice(n, 1); }
}
if (slid || dropped.length) console.log(`bunkers: ${slid} slid off a bank${dropped.length ? `, ${dropped.length} left out (holes ${dropped.join(', ')})` : ''}`);

/* ── Trees from the canopy ─────────────────────────────────────────── */

const chm = new Float32Array(cn * cn);
for (let k = 0; k < cn * cn; k++) {
    if (vegTop[k] === -Infinity) continue;
    const x = (k % cn + 0.5) * CHM_CELL, y = (Math.floor(k / cn) + 0.5) * CHM_CELL;
    chm[k] = Math.max(0, vegTop[k] - ground.heightAt(x, y));
}
const tops = [];
for (let y = 2; y < cn - 2; y++) for (let x = 2; x < cn - 2; x++) {
    const k = y * cn + x, v = chm[k];
    if (v < MIN_TREE) continue;
    let peak = true, n = 0;
    for (let b = -2; b <= 2 && peak; b++) for (let a = -2; a <= 2; a++) {
        const q = k + b * cn + a;
        if (q !== k && chm[q] > v) { peak = false; break; }
        if (Math.abs(a) <= 1 && Math.abs(b) <= 1) n += vegN[q];
    }
    // A wire is a peak with next to nothing under it.
    if (peak && n >= 8) tops.push([x, y, v]);
}
tops.sort((a, b) => b[2] - a[2]);
// Refined clubs plant from play outwards. Tallest first spent the whole
// budget on the high wood in the middle of Landeryd and left its fairways
// bare. So: the nearest trees first, and thinner the deeper the wood.
const playDist = (x, z) => Math.min(...holes.map((hl) => lineDist(x, z, hl.line)));
if (REFINED) {
    tops.forEach((t) => { const [x, z] = toGame(N0 + (t[1] + 0.5) * CHM_CELL, E0 + (t[0] + 0.5) * CHM_CELL); t.push(playDist(x, z)); });
    // In bands of two units, tallest first within each.
    tops.sort((a, b) => Math.floor(a[3] / 2) - Math.floor(b[3] / 2) || b[2] - a[2]);
}
const LANE = 1.5;            // units either side of the line
const laneEnd = (hl) => {
    const [a, b] = hl.line, k = PHOTO.lane[hl.n] / LONG_M / Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
};
const clearOf = (x, z) => {
    if (fairways.some((d) => Math.hypot(x - d[0], z - d[1]) < d[2] + 0.5)) return false;
    if (bunkers.some((b) => Math.hypot((x - b[1]) / (b[3] + 0.6), (z - b[2]) / (b[4] + 0.6)) < 1)) return false;
    if (ponds.some((p) => p.some((l) => Math.hypot(x - l[0], z - l[1]) < l[2] + 0.6))) return false;
    // `photo.lane`: a tee cut into a wood. The laser sees crowns closing over
    // the cut and would plant trunks in it.
    if (holes.some((hl) => PHOTO.lane && PHOTO.lane[hl.n] && segDist(x, z, hl.tee, laneEnd(hl)) < LANE)) return false;
    return holes.every((hl) => Math.hypot((x - hl.green[0]) / (hl.green[2] + 2), (z - hl.green[1]) / (hl.green[3] + 2)) > 1 &&
        Math.hypot(x - hl.tee[0], z - hl.tee[1]) > hl.teeR + 1.4);
};
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const trees = [];
// `photo.trees`: [E, N] of a tree the photo shows and `clearOf` would drop,
// such as one on a pond's bank. As tall as the laser has it.
for (const [e, n] of PHOTO.trees || []) {
    const [x, z] = toGame(n, e);
    const near = tops.filter((t) => Math.hypot(E0 + (t[0] + 0.5) * CHM_CELL - e, N0 + (t[1] + 0.5) * CHM_CELL - n) < 5)[0];
    if (!near) console.log(`photo.trees: the laser has no tree within 5 m of ${e}, ${n}`);
    trees.push([r2(x), r2(z), r2((near ? near[2] : 7) / LONG_M), 2]);
}
for (const [cx, cy, v, far] of tops) {
    if (trees.length >= MAX_TREES) break;
    const [x, z] = toGame(N0 + (cy + 0.5) * CHM_CELL, E0 + (cx + 0.5) * CHM_CELL);
    if (x < 3 || z < 3 || x > W - 3 || z > H - 3 || !clearOf(x, z)) continue;
    if (roofs.some((p) => inPoly(x, z, p) || edgeDist(x, z, p) < 0.4)) continue;     // the laser takes a roof for a crown
    // `photo.noTree`: [E, N, metres round it] of what else it takes for one, such as a windmill.
    if ((PHOTO.noTree || []).some((q) => { const [a, b] = toGame(q[1], q[0]); return Math.hypot(a - x, b - z) < q[2] / LONG_M; })) continue;
    if (trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < (REFINED ? 0.85 + Math.max(0, far - 5) * TREE_THIN : 0.75))) continue;
    const u = rnd();
    // Species: 0 pine, 1 birch, 2 broadleaf (tyresoGround's codes).
    const sp = R.south ? (u < 0.65 ? 2 : u < 0.85 ? 0 : 1) : (u < 0.55 ? 0 : u < 0.85 ? 1 : 2);
    trees.push([r2(x), r2(z), r2(Math.min(30, v) / LONG_M), sp]);
}

/* Where the wood stands, a bit to a cell: the laser's trees are spent within
   ten units of play, and past them render-trees.js (innerWoods) grows its own
   and the turf takes a forest floor. */
const WOOD_D = 1.3, wnx = Math.floor(W / WOOD_D) + 1, wnz = Math.floor(H / WOOD_D) + 1, woodBits = new Uint8Array(Math.ceil(wnx * wnz / 8));
for (let j = 0; j < wnz; j++) for (let i = 0; i < wnx; i++) {
    const [n, e] = fromGame(i * WOOD_D, j * WOOD_D), cx = Math.round((e - E0) / CHM_CELL), cy = Math.round((n - N0) / CHM_CELL);
    let tall = 0, all = 0;
    for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) {
        const x = cx + a, y = cy + b;
        if (x < 0 || y < 0 || x >= cn || y >= cn) continue;
        all++;
        if (chm[y * cn + x] > 3) tall++;
    }
    if (tall > all * 0.42 && all) woodBits[(j * wnx + i) >> 3] |= 1 << ((j * wnx + i) & 7);
}

/* ── Write ─────────────────────────────────────────────────────────── */

const centre = (() => { const t = holes[0].tee, [n, e] = fromGame(t[0], t[1]); return Places.toWgs(n, e); })();
const hU16 = new Uint16Array(h.length);
let lo = Infinity;
for (let k = 0; k < h.length; k++) lo = Math.min(lo, h[k]);
for (let k = 0; k < h.length; k++) hU16[k] = Math.max(0, Math.min(65535, Math.round((h[k] - lo) * 100)));
const dirOf = (hl) => { const g = hl.green, t = hl.tee; const a = Math.atan2(g[0] - t[0], g[1] - t[1]); return COMPASS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]; };
function blurb(hl, i) {
    const near = bunkers.filter((b) => b[0] === i + 1);
    const byGreen = near.filter((b) => Math.hypot(b[1] - hl.green[0], b[2] - hl.green[1]) < hl.green[2] + b[3] + 4).length;
    const wet = ponds.some((p) => p.some((l) => lineDist(l[0], l[1], hl.line) < l[2] + 3));
    let s = `${hl.metres} m par ${hl.par}, ${dirOf(hl)}.`;
    if (hl.line.length > 2) {
        let turn = 0;
        for (let k = 2; k < hl.line.length; k++) {
            const a = hl.line[k - 1], b = hl.line[k - 2], c = hl.line[k];
            turn += Math.atan2((a[0] - b[0]) * (c[1] - a[1]) - (a[1] - b[1]) * (c[0] - a[0]), (a[0] - b[0]) * (c[0] - a[0]) + (a[1] - b[1]) * (c[1] - a[1]));
        }
        if (Math.abs(turn) > 0.35) s += ` A dogleg ${turn < 0 ? 'left' : 'right'}.`;
    }
    if (byGreen) s += ` ${words[Math.min(8, byGreen)][0].toUpperCase() + words[Math.min(8, byGreen)].slice(1)} ${byGreen === 1 ? 'bunker' : 'bunkers'} by the green.`;
    if (near.length > byGreen) s += ` ${near.length - byGreen === 1 ? 'A bunker' : words[Math.min(8, near.length - byGreen)][0].toUpperCase() + words[Math.min(8, near.length - byGreen)].slice(1) + ' bunkers'} along the way.`;
    if (wet) s += ' Water in play.';
    return s;
}
// Wind turbines, the landmark a course is known by from the road (the owner
// on Sönnertorp's two). OSM's `height` is to the blade tip; `height:hub` and
// `rotor:diameter` when mapped. Units, like everything else here; never
// exaggerated with the ground.
const num = (v) => { const x = parseFloat(String(v || '').replace(',', '.')); return isFinite(x) && x > 0 ? x : 0; };
const turbines = osm.points.filter((p) => p.tags['generator:source'] === 'wind' || (p.tags.power === 'generator' && p.tags['generator:method'] === 'wind_turbine'))
    .map((p) => {
        const tip = num(p.tags.height), d = num(p.tags['rotor:diameter']) || (tip ? tip * 0.65 : 40);
        const hub = num(p.tags['height:hub']) || (tip ? Math.max(d * 0.6, tip - d / 2) : d * 1.1);
        const [x, z] = gx(p.ll);
        return [r2(x), r2(z), r2(hub / LONG_M), r2(d / 2 / LONG_M), p.id];
    }).filter((t) => inGrid(t));
if (turbines.length) console.log(`  ${turbines.length} wind turbine${turbines.length > 1 ? 's' : ''}: ${turbines.map((t) => 'node ' + t[4]).join(', ')}`);
/* The detail grid (v1.430.0; the owner: "fairways, adjacent to fairway and
   greens should be high res … smoother geometry where it doesn't matter").
   Half the coarse cell, holding only what the scan has that the coarse grid
   lost: the scan sampled at the fine spacing less the coarse scan read back
   bilinearly. It is full strength within DETAIL_NEAR units of mown ground, a
   green or a tee, eased to nothing DETAIL_EASE further out, and nothing on
   or next to a levelled green or tee or in the border's fade. The game adds
   it to the coarse grid (courses.js → autoGround); it is zero almost
   everywhere else, which costs next to nothing gzipped. */
const DETAIL_NEAR = 5, DETAIL_EASE = 3, DETAIL_Q = 0.004;   // units; int8 step
const DS = STEP / 2, dnx = 2 * nx - 1, dnz = 2 * nz - 1;
const h0At = (x, z) => {
    const fx = Math.min(nx - 1.001, Math.max(0, x / STEP)), fz = Math.min(nz - 1.001, Math.max(0, z / STEP));
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * nx + i;
    return (h0[k] * (1 - tx) + h0[k + 1] * tx) * (1 - tz) + (h0[k + nx] * (1 - tx) + h0[k + nx + 1] * tx) * tz;
};
const detail = new Int8Array(dnx * dnz);
let detailCells = 0, detailRms = 0;
for (let j = 0; j < dnz; j++) for (let i = 0; i < dnx; i++) {
    const x = i * DS, z = j * DS;
    const border = Math.min(x, z, (nx - 1) * STEP - x, (nz - 1) * STEP - z);
    if (border < FADE + 1) continue;
    let near = Infinity;
    for (const d of fairways) near = Math.min(near, Math.hypot(x - d[0], z - d[1]) - d[2]);
    for (const hl of holes) {
        near = Math.min(near, Math.hypot(x - hl.green[0], z - hl.green[1]) - Math.max(hl.green[2], hl.green[3]),
            Math.hypot(x - hl.tee[0], z - hl.tee[1]) - hl.teeR);
    }
    let w = 1 - sstep((near - DETAIL_NEAR) / DETAIL_EASE);
    for (const [cx, cz, rx, rz, ring] of levels) {
        const out = (Math.hypot((x - cx) / rx, (z - cz) / rz) - 1) * Math.min(rx, rz) - ring;
        w *= sstep(out / 1.5);
    }
    if (w > 0 && rivers.some((q) => q.lobes.some((l) => Math.hypot(x - l[0], z - l[1]) < l[2] + 2))) w = 0;
    if (w > 0 && boxes.some((b) => x > b.x0 - 2 && x < b.x1 + 2 && z > b.z0 - 2 && z < b.z1 + 2)) w = 0;
    if (w <= 0) continue;
    let sc = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const [n, e] = fromGame(x + a * DS / 3, z + b * DS / 3);
        sc += groundAt(n, e);
    }
    const fine = sc / 9 * EXAG / LONG_M - edge + lift;
    const r = (fine - h0At(x, z)) * w;
    const q = Math.max(-127, Math.min(127, Math.round(r / DETAIL_Q)));
    detail[j * dnx + i] = q;
    if (q) { detailCells++; detailRms += (q * DETAIL_Q) ** 2; }
}
console.log(`  detail grid ${dnx}×${dnz} at ${DS} units: ${detailCells} cells near play, ${(Math.sqrt(detailRms / Math.max(1, detailCells)) * LONG_M / EXAG).toFixed(2)} m rms of relief the coarse grid lacked`);
const payload = {
    x0: 0, z0: 0, d: STEP, nx, nz, exag: EXAG, base: r2(lo),
    frame: { e: Math.round(E_REF), n: Math.round(N_REF), m: LONG_M },
    holes: holes.map((hl, i) => ({ n: hl.n, par: hl.par, m: hl.metres, tee: hl.tee, teeR: hl.teeR, green: hl.green, blurb: blurb(hl, i) })),
    fairways, bunkers, shapes: shapes(bunkers), ponds: ponds.filter((p) => !rivers.some((q) => q.lobes === p)), streams,
    ...(PHOTO.cutBanks ? { cutBanks: true, pondY: boxes.map((b) => r2(b.y)) } : {}),
    ...(rivers.length ? { rivers: rivers.map((q) => ({ y: r2(q.level), d: REACH, tiles: q.tiles, ...(R.openWest ? { lake: true } : q.south ? { lake: 'south' } : {}) })) } : {}),
    ...(sea ? { sea: { y: r2(sea.y), tiles: sea.tiles } } : {}),
    trees, turbines: turbines.map((t) => t.slice(0, 4)),
    wood: { d: WOOD_D, nx: wnx, nz: wnz, b64: Buffer.from(woodBits).toString('base64') },
    fence: [{ x: FADE / 2, z: FADE / 2, w: r2(W - FADE), d: r2(H - FADE) }],
    hb64: Buffer.from(hU16.buffer).toString('base64'),
    detail: { x0: 0, z0: 0, d: DS, nx: dnx, nz: dnz, exag: EXAG, q: DETAIL_Q, b64: Buffer.from(detail.buffer).toString('base64') }
};
payload.aims = aims(payload);
const meta = {
    club: { id: clubId, of: R.of, part: R.part, name: R.name, place: R.place, region: R.region, lat: +centre[0].toFixed(4), lon: +centre[1].toFixed(4) },
    short: R.short || R.name, theme: R.theme || 'nordic', quality: R.quality || 1,
    // Each course flies the club's colours with its own name (flag.js).
    courses: R.courses.map((c) => ({ id: c.id, name: c.name, blurb: c.blurb, holes: c.holes,
        flag: Object.assign({ ink: '#ffffff', accent: '#ffffff', motif: 'pennant' }, R.flag || { cloth: '#1d5a32' }, {
            lines: [[(R.short || R.name).toUpperCase(), 0.28], [c.holes[0] === 1 ? (c.holes[1] === 9 ? 'FRONT 9' : 'GOLF CLUB') : 'BACK 9', 0.16]],
            sub: 'NESKIL · ' + R.region }) }))
};
const scans = tiles.map((t) => `${t.key} (${t.scan}, ${t.date})`).join(', ');
const text = `/* ${R.name}, ${R.place}: built by the course pipeline (quality ${R.quality || 1})
   from OpenStreetMap's mapping of the club (© OpenStreetMap
   contributors, ODbL) and Lantmäteriet's laser scan (Laserdata
   Nedladdning, skog © Lantmäteriet, processed, CC BY 4.0; tile ${scans}).
   Heights ×${EXAG}, greens and tees levelled, mown ground graded, the
   border eased level. Generated by golf3d/tools/auto-course.mjs ${clubId}:
   do not edit by hand. REAL-COURSES.md → "8. The course pipeline". */
(function (G3) {
    'use strict';
    function b64Bytes(b64) {
        if (typeof atob === 'function') {
            var bin = atob(b64), m = bin.length, a = new Uint8Array(m);
            for (var j = 0; j < m; j++) a[j] = bin.charCodeAt(j);
            return a;
        }
        return new Uint8Array(Buffer.from(b64, 'base64'));
    }
    var raw = ${JSON.stringify(payload)};
    var b = b64Bytes(raw.hb64), h = new Float32Array(b.length >> 1);
    for (var i = 0; i < h.length; i++) h[i] = (b[i * 2] | (b[i * 2 + 1] << 8)) * 0.01 + raw.base;
    raw.h = h;
    delete raw.hb64;
    if (raw.detail) {
        var db = b64Bytes(raw.detail.b64), dh = new Float32Array(db.length);
        for (var k = 0; k < dh.length; k++) dh[k] = (db[k] > 127 ? db[k] - 256 : db[k]) * raw.detail.q;
        raw.detail.h = dh;
        delete raw.detail.b64;
    }
    G3.addAutoClub(${JSON.stringify(meta)}, raw);
})(window.G3);
`;
const outPath = join(ROOT, 'golf3d', 'js', `club-${clubId}.js`);
console.log(`${R.name}: ${holes.length} holes (${holes.filter((x) => x.matched).length} greens matched), ${fairways.length} fairway discs, ${bunkers.length} bunkers, ${ponds.length} ponds, ${streams.length} streams, ${trees.length} trees; grid ${nx}×${nz}; ${points.toLocaleString()} points from ${scans}; pin ${meta.club.lat}, ${meta.club.lon}; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
if (REPORT) {
    payload.holes.forEach((hl) => console.log(`  ${hl.n}. ${hl.blurb}`));
    let mn = Infinity, mx = -Infinity; for (const v of h) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
    console.log(`  relief ${r2(mn)} … ${r2(mx)} units (${r2((mx - mn) * LONG_M / EXAG)} m true)`);
}
if (!DRY) { writeFileSync(outPath, text); console.log(`wrote ${outPath} (${(text.length / 1024).toFixed(0)} KB)`); }
// Paths, railway, fields and buildings (bake-scenery.mjs), for a recipe that asks.
if (!DRY && R.scenery) execFileSync('node', [join(HERE, 'bake-scenery.mjs'), clubId], { stdio: 'inherit' });
// The real land round it, likewise (bake-horizon.py; needs rasterio, tifffile and imagecodecs).
if (!DRY && R.horizon) execFileSync('python3', [join(HERE, 'bake-horizon.py'), clubId], { stdio: 'inherit' });
// Which way each green falls (bake-falls.py; needs numpy, tifffile and imagecodecs).
if (!DRY) execFileSync('python3', [join(HERE, 'bake-falls.py'), clubId], { stdio: 'inherit' });
// The banks its tees and greens stand on, and the greens' shapes (bake-banks.py; scipy too).
if (!DRY) execFileSync('python3', [join(HERE, 'bake-banks.py'), clubId], { stdio: 'inherit' });
console.log('A full bake writes the trees anew: run trace-kit/kinds.py ' + clubId + ' again (REAL-COURSES.md, "Each tree\'s kind").');
