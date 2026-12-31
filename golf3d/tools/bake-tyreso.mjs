#!/usr/bin/env node
// Bake Alec's Golf / Tyresö Golf (all 18 holes: Front 9 + Back 9) from
// Lantmäteriet's stitched 2-tile laser scan (65700_6825_25 + 65725_6825_25,
// Laserdata Nedladdning, skog © Lantmäteriet, processed, CC BY 4.0) directly
// into the game's true surveyed frame — zero warp, zero stretching.
//
//   node golf3d/tools/bake-tyreso.mjs [--bin path] [--exag 2] [--step 0.75]
//                                     [--talus 0.48] [--report] [--dry]
//                                     [--viz path.png]
//
// Writes golf3d/js/tyreso-ground.js with G3.TYRESO_GROUND:
//   - 0.75-unit bare-earth height grid (base64 Uint16 -> Float32Array at load),
//     all 18 greens & tees levelled, valley waterways seated cleanly, slopes
//     eased, outer 20 units faded smoothly to 0 to meet the surround.
//   - canopy:   2-unit canopy-cover grid (base64 Uint8) for woodland ground tint.
//   - fairways: smooth overlapping discs [[cx, cz, r], ...] filling the 18
//               fairway outlines of traces/tyreso.json.
//   - bunkers:  [[holeIdx, cx, cz, rx, rz], ...] the traced bunkers.
//   - shapes:   { greens, bunkers }, their outlines as radii in cm (--shapes).
//   - trees:    packed [x, z, h, species(0=pine,1=birch,2=spruce)] from the
//               real 2-tile scan, true height (no EXAG), clear of pads/lanes.
//   - holes:    all 18 surveyed holes in game coordinates.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { rounded, fillDiscs } from './fairway-discs.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');

const args = process.argv.slice(2);
function opt(name, def) { const i = args.indexOf('--' + name); return i < 0 ? def : Number(args[i + 1]); }
function strOpt(name, def = null) { const i = args.indexOf('--' + name); return i < 0 ? def : args[i + 1]; }
const BIN_PATH = strOpt('bin', 'C:/ai/course-notes/tyreso_lidar/tyreso_stitched.bin');
const EXAG = opt('exag', 2);
const STEP = opt('step', 0.75);
const TALUS = opt('talus', 0.48);
const LONG_M = 5.5;
const REPORT = args.includes('--report');
const DRY = args.includes('--dry');
const VIZ = strOpt('viz');

// ---- True surveyed right-handed frame (zero warp) ---------------------------
// +z = West (Hole 1 plays straight up +z along south bank of Fnyskbäcken)
// +x = South (when facing +z West, +x is player's left: clubhouse/highway)
// -x = North (Fnyskbäcken & northern rocky ridge on player's right)
const N_ORIGIN = 6572720;
const E_ORIGIN = 684990;

export function toGame(N, E) {
    return [(N_ORIGIN - N) / LONG_M, (E_ORIGIN - E) / LONG_M];
}
export function toReal(x, z) {
    return [N_ORIGIN - x * LONG_M, E_ORIGIN - z * LONG_M];
}
function r2(v) { return Math.round(v * 100) / 100; }

// ---- The card: par and what each hole asks (Front 9 par 32, Back 9 par 33) --
const HOLES = [
    { n: 1, par: 4,
        blurb: '283 m par 4 west from the clubhouse pond along Fnyskbäcken: pass beneath the 70 kV lines and a footbridge on the right to a green guarded by a front-right bunker.' },
    { n: 2, par: 4,
        blurb: '320 m par 4 heading west-southwest with the southern woods and the brook along them on the left: right-side fairway bunkers narrow the landing zone before a green guarded front-left and short-right.' },
    { n: 3, par: 3,
        blurb: '140 m par 3 over the Fnyskbäcken footbridge into the southwest woods, with a front-right bunker guarding the tucked green.' },
    { n: 4, par: 4,
        blurb: '254 m par 4 turning north along the western forest edge past Hole 9\'s horseshoe bunker, threading left and right fairway bunkers to a raised northwest green.' },
    { n: 5, par: 3,
        blurb: '156 m par 3 east-southeast over the Fnyskdiket ditch and wooden footbridge, framed by granite boulders on the left, a front-left bunker, and the 70 kV pylon beyond.' },
    { n: 6, par: 3,
        blurb: '107 m par 3 east-southeast over a rocky knoll that hides the green from the tee, with pines close on the right. The green beyond is open, unbunkered and beside the central crossroads.' },
    { n: 7, par: 4,
        blurb: '275 m par 4 hugging the north bank of Fnyskbäcken all the way down the left to an unbunkered green tucked beside the creek.' },
    { n: 8, par: 3,
        blurb: '95 m par 3 threading north-northeast through parkland trees to a circular green with two bunkers in front and two more down its right side.' },
    { n: 9, par: 4,
        blurb: '210 m par 4 heading south back toward Fnyskbäcken, finishing at the signature green behind a horseshoe of three bunkers across the front.' },
    { n: 10, par: 5,
        blurb: '414 m par 5 stretching east-northeast along the full south bank of Fnyskbäcken, with the stream down the left and a run of three bunkers round the right of the green.' },
    { n: 11, par: 4,
        blurb: '361 m par 4 sweeping east-northeast past a bunker on the right of the fairway and curving left around the dark C-shaped pond to a green perched beyond the water.' },
    { n: 12, par: 4,
        blurb: '301 m par 4 returning west-southwest through a narrow tree-lined central alley between Holes 11 and 14 to a round green above the crossroads.' },
    { n: 13, par: 3,
        blurb: '144 m par 3 climbing straight north toward the rocky pine ridge to an elevated, unbunkered green tucked against the woods.' },
    { n: 14, par: 4,
        blurb: '334 m par 4 running east along the northern woodland wall — forest all down the left — to a green protected by a front-right bunker.' },
    { n: 15, par: 3,
        blurb: '118 m par 3 dropping east-southeast below Skogsvägen to a green framed diagonally by a front-left and back-right bunker.' },
    { n: 16, par: 4,
        blurb: '292 m par 4 heading east into the far wing along Fnyskbäcken: steer right of the left fairway bunker before attacking a green flanked by twin bunkers.' },
    { n: 17, par: 3,
        blurb: '178 m par 3 playing west along the driving range: Fnyskbäcken slants across in front of the tee and then borders the right, six evenly spaced parkland trees line the left, and a bunker guards front-left.' },
    { n: 18, par: 3,
        blurb: '146 m signature finishing par 3 along the north bank of Fnyskbäcken onto a peninsula green wrapped on the right and back by the dark C-shaped pond.' }
];

// Where everything lies was read off Lantmäteriet's aerial of 2025-05-31
// (v1.444.0): tees, green ovals [N, E, rN, rE], mown outlines, bunker ovals,
// water and footbridges. Before that it was guessed from phone maps, up to
// 20 m out, with every fairway a straight band of one width.
const TRACE = JSON.parse(readFileSync(join(here, 'traces', 'tyreso.json'), 'utf8'));
const SURVEY_HOLES = HOLES.map(h => ({ ...h, tee: TRACE.tees[h.n],
    green: TRACE.greens[h.n].slice(0, 2), gr: TRACE.greens[h.n].slice(2).map(r => r2(r / LONG_M)) }));
const WATER_STREAMS = TRACE.streams;
const WATER_PONDS = TRACE.ponds, FOOTBRIDGES = TRACE.bridges;

// 70 kV ÄL82 S2 towers [N, E, arm height in m], read off the laser scan: the
// middle of each crossarm. OSM has the line but misses the tower east of Hole 1.
const PYLONS = [
    [6572822, 683902, 30],
    [6572675, 684034, 30.2],
    [6572544, 684155, 29.4],
    [6572485, 684437, 31],
    [6572436, 684675, 28.6],
    [6572301, 684835, 26],
    [6572214, 684934, 25]
];

/* The real outlines, traced off the same aerial: each goes out as radii in cm
   evenly round its middle (courses.js → cutTo). A ring has to be seen whole
   from its middle, so a bent bunker's is the point inside it that sees the
   most, and the ninth's horseshoe is two rings. */
function radii(ring, c, n) {
    const p = ring.map(q => toGame(q[0], q[1]));
    return Array.from({ length: n }, (_, i) => {
        const a = i / n * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
        let d = Infinity;
        for (let q = 0, j = p.length - 1; q < p.length; j = q++) {
            const ex = p[q][0] - p[j][0], ez = p[q][1] - p[j][1], den = dx * ez - dz * ex;
            if (Math.abs(den) < 1e-12) continue;
            const wx = p[j][0] - c[0], wz = p[j][1] - c[1];
            const t = (wx * ez - wz * ex) / den, u = (wx * dz - wz * dx) / den;
            if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9) d = Math.min(d, t);
        }
        return Math.round(d * 100);
    });
}
const SHAPES = {
    greens: HOLES.map(h => radii(TRACE.greenRings[h.n], toGame(...TRACE.greens[h.n]).map(r2), 48)),
    bunkers: TRACE.bunkerRings.map(b => radii(b[2], toGame(...b[1]).map(r2), 72))
};
// [hole, x, z, half x, half z], the box round the outline.
const GAME_BUNKERS = TRACE.bunkerRings.map((b, i) => {
    const reach = f => r2(Math.max(...SHAPES.bunkers[i].map((r, k) => Math.abs(f(k / 72 * Math.PI * 2)) * r / 100)));
    return [b[0], ...toGame(...b[1]).map(r2), reach(Math.cos), reach(Math.sin)];
});
const GAME_PONDS = WATER_PONDS.map(([N, E, rN, rE]) => {
    const [x, z] = toGame(N, E);
    return [r2(x), r2(z), r2(rN / LONG_M), r2(rE / LONG_M)];
});
// A pond that bends (the L round 18's green): a middle line of [N, E, radius
// in metres], laid with a disc every 2 m. Beside it the round-crowned trees
// that stand by themselves.
const POND_LOBES = TRACE.pondLines.map(line => line.slice(1).flatMap((b, i) => {
    const a = line[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
    return Array.from({ length: n + (i === line.length - 2 ? 1 : 0) }, (_, k) => {
        const [N, E, r] = a.map((v, c) => v + (b[c] - v) * k / n);
        return [...toGame(N, E), r / LONG_M].map(r2);
    });
}));
const ROUND_TREES = TRACE.roundTrees.map(([N, E]) => toGame(N, E).map(r2));
/* What stands round the course (js/scenery.js): paths, car park, houses, cars
   off OpenStreetMap and the 2019 and 2023 aerials, [E, N] in `land`; and the
   reeds, a belt on both banks of the creek, some 4 m wide in the 2019 photo. */
const flat2 = ps => ps.flatMap(([E, N]) => toGame(N, E).map(r2));
const yawOf = bearing => r2(Math.atan2(-Math.cos(bearing * Math.PI / 180), -Math.sin(bearing * Math.PI / 180)));
const LAND = TRACE.land, SCENERY = {
    paths: LAND.paths.map(([w, kind, ps]) => [r2(w / LONG_M), kind, flat2(ps)]),
    houses: LAND.houses.map(([E, N, l, w, b, home, look]) => [...toGame(N, E).map(r2), r2(l / LONG_M), r2(w / LONG_M), yawOf(b), home].concat(look || [])),
    props: LAND.cars.map(([E, N, b]) => ['car', ...toGame(N, E).map(r2), yawOf(b)])
        .concat(LAND.props.map(([k, E, N, b, len]) => [k, ...toGame(N, E).map(r2), yawOf(b)].concat(len || []))),
    roads: LAND.roads.map(([w, kind, ps]) => [r2(w / LONG_M), kind, flat2(ps)]),
    driven: true,       // cars on them, the way each runs
    sedge: LAND.reed.map(flat2),       // round the first tee's pond; the creek's is laid along it (courses.js)
    fountains: LAND.fountains.map(([E, N]) => toGame(N, E).map(r2))
};
/* The two spruce plantations by the holes, about 9 m tall and 2.5 m apart in
   the 2021 and 2025 aerials: `ring`, and the sides of it (`face`) play is on.
   Three rows deep they stand as close as the real ones, a wall with boughs to
   the ground; behind that a few, for the view from above. [x, z, height].
   One that is `among` others is undergrowth in a wood of tall trees, which stay. */
const SPRUCES = LAND.spruce.flatMap(({ ring, face, tall: [low, more] = [8, 2.6] }) => {
    const p = ring.map(([E, N]) => [E, N]), out = [], step = 3;
    const inside = (e, n) => p.reduce((on, a, i) => {
        const b = p[(i + 1) % p.length];
        return (a[1] > n) !== (b[1] > n) && e < a[0] + (n - a[1]) / (b[1] - a[1]) * (b[0] - a[0]) ? !on : on;
    }, false);
    const toFace = (e, n) => Math.min(...face.map(i => {
        const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dy = b[1] - a[1];
        const k = Math.max(0, Math.min(1, ((e - a[0]) * dx + (n - a[1]) * dy) / (dx * dx + dy * dy)));
        return Math.hypot(a[0] + dx * k - e, a[1] + dy * k - n);
    }));
    const noise = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
    const e1 = Math.max(...p.map(q => q[0])), n1 = Math.max(...p.map(q => q[1])), e0 = Math.min(...p.map(q => q[0])), n0 = Math.min(...p.map(q => q[1]));
    for (let i = 0; e1 - i * step > e0; i++) for (let j = 0; n1 - j * step > n0; j++) {
        const h = noise(i, j), e = e1 - (i + 0.35 + 0.3 * h) * step, n = n1 - (j + (i % 2) / 2 + 0.3 * noise(j, i)) * step;
        if (!inside(e, n)) continue;
        const d = toFace(e, n);
        if (d > 6.5 && h > (d < 30 ? 0.2 : 0.07)) continue;
        out.push([...toGame(n, e).map(r2), r2((low + more * noise(i * 3, j)) / LONG_M)]);
    }
    return out;
});
const SPRUCE_RINGS = LAND.spruce.filter(s => !s.among).map(s => flat2(s.ring));
// Convert holes, bunkers, water, bridges, pylons into game coordinates
const GAME_HOLES = SURVEY_HOLES.map(h => {
    const t = toGame(h.tee[0], h.tee[1]);
    const g = toGame(h.green[0], h.green[1]);
    return {
        n: h.n, par: h.par,
        tee: [r2(t[0]), r2(t[1])],
        green: [r2(g[0]), r2(g[1]), h.gr[0], h.gr[1]],
        // Half across and half along: courses.js cuts one of its own for a tee without.
        ...(h.tee.length > 2 ? { teeBox: h.tee.slice(2).map(m => r2(m / LONG_M)) } : {}),
        blurb: h.blurb
    };
});

const GAME_STREAMS = WATER_STREAMS.map(s => ({
    w: r2(s.w / LONG_M), ...(s.thin ? { thin: s.thin } : {}), ...(s.open ? { open: true } : {}),
    pts: s.pts.map(([N, E]) => toGame(N, E).map(r2))
}));
// Tall pines the laser bake thinned out: [x, z, height, 0].
const PINES = TRACE.pines.map(([N, E, h]) => [...toGame(N, E), h / LONG_M, 0].map(r2));
// --shapes: only these, the water and the holes, into the ground file as it stands (no
// laser needed). After moving a tee or a green: python3 golf3d/tools/bake-banks.py tyreso.
if (args.includes('--shapes')) {
    const file = join(root, 'golf3d', 'js', 'tyreso-ground.js');
    const text = readFileSync(file, 'utf8');
    writeFileSync(file, text.replace(/var raw = (.*);\n/, (_, json) =>
        `var raw = ${JSON.stringify({ ...JSON.parse(json), holes: GAME_HOLES, streams: GAME_STREAMS, pines: PINES, bunkers: GAME_BUNKERS, shapes: SHAPES,
            ponds: GAME_PONDS, pondLobes: POND_LOBES, rounds: ROUND_TREES, scenery: SCENERY, spruces: SPRUCES, spruceRings: SPRUCE_RINGS })};\n`));
    console.log(`${SHAPES.greens.length} greens and ${SHAPES.bunkers.length} bunkers with their outline`);
    process.exit(0);
}

// ---- Load stitched binary model ---------------------------------------------
const bin = readFileSync(BIN_PATH);
const jlen = bin.readUInt32LE(0);
const meta = JSON.parse(bin.subarray(4, 4 + jlen).toString('utf8'));
const pad = (4 - ((4 + jlen) % 4)) % 4;
const offH = 4 + jlen + pad;
const nw = meta.nw || meta.n, nh = meta.nh || meta.n, cell = meta.cell;
const hU16 = new Uint16Array(bin.buffer, bin.byteOffset + offH, nw * nh);
const strU8 = new Uint8Array(bin.buffer, bin.byteOffset + offH + nw * nh * 2, nw * nh);
const offT = offH + nw * nh * 3;
const scanZ = new Float32Array(nw * nh);
for (let i = 0; i < nw * nh; i++) scanZ[i] = meta.zBase + hU16[i] / 65535 * meta.zRange;

function realHeightAt(N, E) {
    const u = Math.max(0, Math.min(nw - 1, (E - meta.east) / cell - 0.5));
    const v = Math.max(0, Math.min(nh - 1, (N - meta.north) / cell - 0.5));
    const x0 = Math.floor(u), y0 = Math.floor(v);
    const x1 = Math.min(nw - 1, x0 + 1), y1 = Math.min(nh - 1, y0 + 1);
    const fx = u - x0, fy = v - y0;
    return (scanZ[y0 * nw + x0] * (1 - fx) + scanZ[y0 * nw + x1] * fx) * (1 - fy) +
           (scanZ[y1 * nw + x0] * (1 - fx) + scanZ[y1 * nw + x1] * fx) * fy;
}
function realWaterAt(N, E) {
    const ix = Math.max(0, Math.min(nw - 1, Math.floor((E - meta.east) / cell)));
    const iy = Math.max(0, Math.min(nh - 1, Math.floor((N - meta.north) / cell)));
    return strU8[iy * nw + ix] === 255;
}

const rawTrees = [];
for (let i = 0; i < meta.trees; i++) {
    const o = offT + i * 8;
    const E = meta.east + bin.readUInt16LE(o) / 10;
    const N = meta.north + bin.readUInt16LE(o + 2) / 10;
    const hm = bin.readUInt16LE(o + 4) / 100;
    const cm = bin.readUInt8(o + 6) / 10;
    const str = bin.readUInt8(o + 7) / 255;
    const [x, z] = toGame(N, E);
    rawTrees.push({ x, z, N, E, h: hm / LONG_M, crown: cm / LONG_M, hm, str });
}

const FAIRWAY_DISCS = Object.values(TRACE.fairways)
    .flatMap(line => fillDiscs(rounded(line.map(([N, E]) => toGame(N, E)))));
const GAME_BRIDGES = FOOTBRIDGES.map(([N, E, yaw]) => {
    const [x, z] = toGame(N, E);
    return [r2(x), r2(z), yaw];
});
const GAME_PYLONS = PYLONS.map(([N, E, h]) => [...toGame(N, E), h / LONG_M].map(r2));

function distToSeg(px, pz, x1, z1, x2, z2) {
    const dx = x2 - x1, dz = z2 - z1, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / l2));
    return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
}
function nearWater(x, z, padU = 0) {
    for (const p of GAME_PONDS) {
        if (((x - p[0]) / (p[2] + padU)) ** 2 + ((z - p[1]) / (p[3] + padU)) ** 2 <= 1) return true;
    }
    for (const l of POND_LOBES) if (l.some(d => Math.hypot(x - d[0], z - d[1]) <= d[2] + padU)) return true;
    for (const s of GAME_STREAMS) {
        const halfW = s.w * 0.5 + padU;
        for (let i = 1; i < s.pts.length; i++) {
            if (distToSeg(x, z, s.pts[i - 1][0], s.pts[i - 1][1], s.pts[i][0], s.pts[i][1]) <= halfW) return true;
        }
    }
    return false;
}

// ---- Grid domain & outer fade ----------------------------------------------
// Estate sits inside x [4..86], z [2..236]. Extend by 22u for clean surround fade.
const BOX = { x0: -20, z0: -20, x1: 108, z1: 258 };
const INNER = { x0: 0, z0: 0, x1: 88, z1: 238 };
const FADE = 20;

// Valley floor base height inside playable estate (using 2nd percentile so ditch bottom = ~0.3u)
const floorSamples = [];
for (let z = 6; z <= 232; z += 2) for (let x = 8; x <= 82; x += 2) {
    const [N, E] = toReal(x, z);
    floorSamples.push(realHeightAt(N, E));
}
floorSamples.sort((a, b) => a - b);
const floor = floorSamples[Math.floor(floorSamples.length * 0.01)]; // ~25.5 m
const toGameY = m => Math.max(0, (m - floor) / LONG_M * EXAG);

const nx = Math.round((BOX.x1 - BOX.x0) / STEP) + 1;
const nz = Math.round((BOX.z1 - BOX.z0) / STEP) + 1;
let h = new Float64Array(nx * nz);
for (let k = 0; k < nz; k++) {
    const z = BOX.z0 + k * STEP;
    for (let i = 0; i < nx; i++) {
        const x = BOX.x0 + i * STEP;
        const [N, E] = toReal(x, z);
        h[k * nx + i] = toGameY(realHeightAt(N, E));
    }
}

function smooth3x3(a, w, hh) {
    const o = new Float64Array(a.length);
    for (let k = 0; k < hh; k++) for (let i = 0; i < w; i++) {
        let s = 0, wt = 0;
        for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) {
            const kk = k + dk, ii = i + di;
            if (kk < 0 || ii < 0 || kk >= hh || ii >= w) continue;
            const f = (2 - Math.abs(di)) * (2 - Math.abs(dk));
            s += f * a[kk * w + ii]; wt += f;
        }
        o[k * w + i] = s / wt;
    }
    return o;
}
function smoothstep(t) { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }

h = smooth3x3(h, nx, nz);

// Fade outer 20u smoothly to 0
for (let k = 0; k < nz; k++) {
    const z = BOX.z0 + k * STEP;
    for (let i = 0; i < nx; i++) {
        const x = BOX.x0 + i * STEP;
        const dx = Math.max(INNER.x0 - x, 0, x - INNER.x1);
        const dz = Math.max(INNER.z0 - z, 0, z - INNER.z1);
        const dist = Math.hypot(dx, dz);
        if (dist > 0) h[k * nx + i] *= (1 - smoothstep(dist / FADE));
    }
}

function steepest(a) {
    let m = 0;
    for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) {
        const gx = (a[k * nx + i + 1] - a[k * nx + i - 1]) / (2 * STEP);
        const gz = (a[(k + 1) * nx + i] - a[(k - 1) * nx + i]) / (2 * STEP);
        m = Math.max(m, Math.hypot(gx, gz));
    }
    return m;
}
const steepest0 = steepest(h);

import { fairwayLimits } from './laser-fairway.mjs';
const lim = TALUS * STEP * 0.7;
let limits;
function ease(a, pinned) {
    let n = 0;
    for (; n < 6000; n++) {
        let moved = 0;
        for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
            const o = k * nx + i;
            const nb = [i > 0 ? o - 1 : -1, i < nx - 1 ? o + 1 : -1, k > 0 ? o - nx : -1, k < nz - 1 ? o + nx : -1];
            for (const j of nb) {
                if (j < 0) continue;
                const d = a[o] - a[j] - (limits ? Math.min(limits[o], limits[j]) : lim);
                if (d <= 1e-4) continue;
                const po = pinned && pinned[o], pj = pinned && pinned[j];
                if (po && pj) continue;
                const mv = d * 0.25;
                if (po) { a[j] += 2 * mv; moved += mv; }
                else if (pj) { a[o] -= 2 * mv; moved += mv; }
                else { a[o] -= mv; a[j] += mv; moved += mv; }
            }
        }
        if (moved < 1e-3) break;
    }
    return n;
}
let passes = ease(h, null);
const raw = h.slice();

function atGrid(arr, x, z) {
    const fx = Math.min(nx - 1, Math.max(0, (x - BOX.x0) / STEP));
    const fz = Math.min(nz - 1, Math.max(0, (z - BOX.z0) / STEP));
    const i = Math.min(nx - 2, Math.floor(fx)), k = Math.min(nz - 2, Math.floor(fz));
    const u = fx - i, v = fz - k;
    return (arr[k * nx + i] * (1 - u) + arr[k * nx + i + 1] * u) * (1 - v) +
           (arr[(k + 1) * nx + i] * (1 - u) + arr[(k + 1) * nx + i + 1] * u) * v;
}

// Level the cup clearings first in priority. The terraces add break outside them.
function plane(cx, cz, r, cap) {
    let n = 0, sxx = 0, szz = 0, sxz = 0, sh = 0, sxh = 0, szh = 0;
    for (let dz = -r; dz <= r; dz += STEP / 2) for (let dx = -r; dx <= r; dx += STEP / 2) {
        if (dx * dx + dz * dz > r * r) continue;
        const v = atGrid(raw, cx + dx, cz + dz);
        n++; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; sh += v; sxh += dx * v; szh += dz * v;
    }
    const c = sh / n, det = sxx * szz - sxz * sxz;
    let gx = (sxh * szz - szh * sxz) / det, gz = (szh * sxx - sxh * sxz) / det;
    const g = Math.hypot(gx, gz);
    if (g > cap) { gx *= cap / g; gz *= cap / g; }
    return { c, gx, gz };
}

// Greens follow the scan (owner, 2026-12-16), as bake-sveg.mjs does: a pocket
// POCKET units round each pin is levelled, flat past CUP_FLAT, and eased back
// over POCKET_EASE; the rest of the putting surface keeps its fall, held to
// GREEN_GRADE, and mown ground to MOWN_GRADE, under CONFIG.REAL_HOLD. The pin
// sits off the green's centre as courses.js tyresoGround puts it.
const POCKET = 2.4, POCKET_EASE = 1.2, GREEN_GRADE = 0.18, MOWN_GRADE = 0.24;
const pinOf = (g, i) => [g.green[0] + (i % 3 === 0 ? 0.25 : i % 3 === 1 ? -0.25 : 0.1), g.green[1] + (i % 2 === 0 ? -0.2 : 0.2)];
const flats = [];
GAME_HOLES.forEach((g, i) => {
    const [cx, cz] = pinOf(g, i);
    const pocket = plane(cx, cz, POCKET, 0);
    pocket.c = Math.round(pocket.c * 100) / 100; // a whole Uint16 step: no jitter in the flat
    flats.push({ cx, cz, rx: POCKET, rz: POCKET, ease: POCKET_EASE, p: pocket, pocket: true });
    const [tx, tz] = g.tee;
    flats.unshift({ cx: tx, cz: tz, rx: 1.7, rz: 1.7, ease: 2.4, p: plane(tx, tz, 1.7, 0.01) });
});

const pin = new Uint8Array(nx * nz);
for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const x = BOX.x0 + i * STEP, z = BOX.z0 + k * STEP;
    let v = h[k * nx + i];
    for (const f of flats) {
        const dx = x - f.cx, dz = z - f.cz;
        const e = Math.hypot(dx / f.rx, dz / f.rz);
        const d = (e - 1) * Math.min(f.rx, f.rz);
        if (d > f.ease) continue;
        const w = 1 - smoothstep(d / f.ease);
        const target = f.p.c + f.p.gx * dx + f.p.gz * dz;
        v = v * (1 - w) + target * w;
        if (d <= (f.pocket ? 0 : 0.35)) pin[k * nx + i] = 1;
    }
    h[k * nx + i] = v;
}
limits = fairwayLimits(FAIRWAY_DISCS, BOX, nx, nz, STEP, lim);
for (let i = 0; i < limits.length; i++) if (limits[i] < lim) limits[i] = Math.min(lim, STEP * MOWN_GRADE);
GAME_HOLES.forEach(g => {
    const [cx, cz, rx, rz] = g.green, R = Math.max(rx, rz) + 0.3;
    for (let i = 0; i < limits.length; i++) {
        const x = BOX.x0 + (i % nx) * STEP, z = BOX.z0 + Math.floor(i / nx) * STEP;
        if (Math.hypot(x - cx, z - cz) <= R) limits[i] = Math.min(limits[i], STEP * GREEN_GRADE);
    }
});
passes += ease(h, pin);

// A level of water needs level banks. The grid sample spacing is close to
// the width of the stream: single returns from reeds can hide whole reaches.
// Take the median bed elevation between crossings, blending into the scanned
// valley and retaining every levelled tee and green.
function channel(points, radius, distance) {
    const levels = points.map(([x, z]) => atGrid(h, x, z)).sort((a, b) => a - b);
    const level = Math.max(0.08, levels[Math.floor(levels.length / 2)]);
    const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
    const x0 = Math.min(...xs) - radius - 3, x1 = Math.max(...xs) + radius + 3;
    const z0 = Math.min(...zs) - radius - 3, z1 = Math.max(...zs) + radius + 3;
    for (let k = 0; k < nz; k++) {
        const z = BOX.z0 + k * STEP;
        if (z < z0 || z > z1) continue;
        for (let i = 0; i < nx; i++) {
            const x = BOX.x0 + i * STEP, o = k * nx + i;
            if (x < x0 || x > x1 || pin[o]) continue;
            const d = distance(x, z);
            if (d < radius + 2) h[o] += (level - h[o]) * (1 - smoothstep((d - radius) / 2));
        }
    }
}
for (const s of GAME_STREAMS) {
    const pts = s.pts;
    channel(pts, 1.85, (x, z) => {
        let d = Infinity;
        for (let i = 1; i < pts.length; i++) d = Math.min(d, distToSeg(x, z, ...pts[i - 1], ...pts[i]));
        return d;
    });
}
// A pond is an oval: levelling a circle round a long one planed the green beside it.
for (const p of GAME_PONDS) {
    const reach = Math.max(p[2], p[3]) + 1, short = Math.min(p[2], p[3]) + 1;
    channel([p], reach, (x, z) => reach + (Math.hypot((x - p[0]) / (p[2] + 1), (z - p[1]) / (p[3] + 1)) - 1) * short);
}
passes += ease(h, pin);

// Clamp outer rim strictly to 0
for (let k = 0; k < nz; k++) { h[k * nx] = 0; h[k * nx + nx - 1] = 0; }
for (let i = 0; i < nx; i++) { h[i] = 0; h[(nz - 1) * nx + i] = 0; }

// ---- Canopy-cover grid (2u step) -------------------------------------------
const CSTEP = 2;
const cnx = Math.round((BOX.x1 - BOX.x0) / CSTEP) + 1;
const cnz = Math.round((BOX.z1 - BOX.z0) / CSTEP) + 1;
let canopyF = new Float64Array(cnx * cnz);
for (const t of rawTrees) {
    if (t.x < BOX.x0 || t.x > BOX.x1 || t.z < BOX.z0 || t.z > BOX.z1) continue;
    const r = 3.5;
    const ix0 = Math.max(0, Math.floor((t.x - r - BOX.x0) / CSTEP));
    const ix1 = Math.min(cnx - 1, Math.ceil((t.x + r - BOX.x0) / CSTEP));
    const iz0 = Math.max(0, Math.floor((t.z - r - BOX.z0) / CSTEP));
    const iz1 = Math.min(cnz - 1, Math.ceil((t.z + r - BOX.z0) / CSTEP));
    for (let k = iz0; k <= iz1; k++) {
        const z = BOX.z0 + k * CSTEP;
        for (let i = ix0; i <= ix1; i++) {
            const x = BOX.x0 + i * CSTEP;
            const d = Math.hypot(x - t.x, z - t.z);
            if (d < r) canopyF[k * cnx + i] += 0.45 * (1 - d / r);
        }
    }
}
canopyF = smooth3x3(canopyF, cnx, cnz);
const canopyU8 = new Uint8Array(cnx * cnz);
for (let i = 0; i < cnx * cnz; i++) canopyU8[i] = Math.max(0, Math.min(255, Math.round(Math.min(1, canopyF[i]) * 255)));

// ---- Property OB fence (keeps full 18-hole estate playable, highway/houses OB)
const FENCE = [
    { x: 11, z: 2,   w: 44, d: 62 },   // East wing (Holes 16, 17, 18)
    { x: 4,  z: 64,  w: 48, d: 78 },   // Center north + clubhouse corridor (Holes 1, 11-15)
    { x: 5,  z: 142, w: 77, d: 92 },   // West wing (Holes 2-10)
    { x: 64, z: 214, w: 20, d: 24 }    // Far SW pocket (Hole 3 green)
];
function insideFence(x, z, margin = 0) {
    return FENCE.some(r => x >= r.x - margin && x <= r.x + r.w + margin && z >= r.z - margin && z <= r.z + r.d + margin);
}

// ---- Filter real-scan trees for golf3d (parkland + forest rim, 60fps budget)
// Exclude highway/industrial/houses far south (x > 66 for z < 140) and allotment gardens (x > 46, z < 28)
function inTreeZone(x, z) {
    if (!insideFence(x, z, 11)) return false;
    if (z < 138 && x > 56) return false; // clubhouse parking / Bäverbäcksvägen / industrial south
    if (z < 30 && x > 44) return false;  // allotment gardens SE
    return true;
}

const sortedTrees = rawTrees.slice().sort((a, b) => b.h - a.h);
const bakedTrees = [];
const gridHash = new Map();
function hKey(ix, iz) { return ix + ',' + iz; }

for (const t of sortedTrees) {
    if (t.hm < 3.4) continue;
    if (!inTreeZone(t.x, t.z)) continue;
    // Clear of greens (+1.4u), tees (+2.1u), fairway disc cores, bunkers (+0.85u), water (+0.65u), bridges (+1.6u)
    let blocked = false;
    for (const hh of GAME_HOLES) {
        const [gx, gz, rx, rz] = hh.green;
        if (((t.x - gx) / (rx + 1.4)) ** 2 + ((t.z - gz) / (rz + 1.4)) ** 2 <= 1) { blocked = true; break; }
        if (Math.hypot(t.x - hh.tee[0], t.z - hh.tee[1]) < 2.2) { blocked = true; break; }
    }
    if (blocked) continue;
    for (const d of FAIRWAY_DISCS) {
        if ((t.x - d[0]) ** 2 + (t.z - d[1]) ** 2 < (Math.min(d[2], d[3] || d[2]) * 0.8) ** 2) { blocked = true; break; }
    }
    if (blocked) continue;
    if (GAME_BUNKERS.some(b => ((t.x - b[1]) / (b[3] + 0.85)) ** 2 + ((t.z - b[2]) / (b[4] + 0.85)) ** 2 <= 1)) continue;
    if (nearWater(t.x, t.z, 0.55) || realWaterAt(t.N, t.E)) continue;
    if (GAME_BRIDGES.some(br => Math.hypot(t.x - br[0], t.z - br[1]) < 1.6)) continue;

    // Keep tee-shot & camera lanes clear on all 18 holes
    let inLane = false;
    for (const hh of GAME_HOLES) {
        const dx = hh.green[0] - hh.tee[0], dz = hh.green[1] - hh.tee[1], len = Math.hypot(dx, dz) || 1;
        const rx = t.x - hh.tee[0], rz = t.z - hh.tee[1];
        const along = (rx * dx + rz * dz) / len, side = (rx * dz - rz * dx) / len;
        if (along > -8.5 && along < 5.5 && Math.abs(side) < 2.7) { inLane = true; break; }
        if (along >= 5.5 && along < Math.min(20, len - 3) && Math.abs(side) < 1.5) { inLane = true; break; }
    }
    if (inLane) continue;

    // Tighter spacing inside parkland corridors (1.35u ~7.4m), wider in deep outer forest (2.25u ~12m) for mobile 60fps
    const inCore = insideFence(t.x, t.z, 1.5);
    const minSep = inCore ? 1.35 : 2.25;
    const cx = Math.floor(t.x / 2.5), cz = Math.floor(t.z / 2.5);
    let tooClose = false;
    for (let dz = -1; dz <= 1 && !tooClose; dz++) for (let dx = -1; dx <= 1; dx++) {
        const cellList = gridHash.get(hKey(cx + dx, cz + dz));
        if (!cellList) continue;
        for (const o of cellList) {
            if ((o.x - t.x) ** 2 + (o.z - t.z) ** 2 < minSep * minSep) { tooClose = true; break; }
        }
    }
    if (tooClose) continue;

    // Parkland species mix: birches in interior parkland (~62%), Scots pines & spruces on rocky ridges & woods (~70%)
    const hash = Math.abs(Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % 1;
    let species = 0; // 0 = pine, 1 = birch, 2 = spruce
    if (inCore) {
        species = (hash < 0.62) ? 1 : (hash < 0.88 ? 0 : 2);
    } else {
        species = (hash < 0.28) ? 1 : (hash < 0.76 ? 0 : 2);
    }

    // The isolated crown to the right of the finishing shot and the
    // stream row read as deciduous in the summer aerial and course guide.
    if (t.z > 72 && t.z < 101 && t.x > 30 && t.x < 38.5) species = 1;
    const entry = { x: r2(t.x), z: r2(t.z), h: r2(Math.max(1.3, Math.min(4.6, t.h))), s: species };
    bakedTrees.push(entry);
    const k = hKey(cx, cz);
    if (!gridHash.has(k)) gridHash.set(k, []);
    gridHash.get(k).push(entry);
}

// The first and last holes share a row of broadleaf trees beside
// Fnyskbäcken. A crown over water can still belong to a dry bank.
// Use nearby scan peaks for the station and height. Seat each trunk
// on the landward side of the channel and avoid existing trunks.
for (const [bankX, station] of [
    [35.02, 74.6], [35.25, 77.4], [35.30, 80.6], [35.38, 82.3],
    [38.42, 84.3], [35.46, 87.2], [35.57, 89.5], [35.63, 95.2]
]) {
    const peak = sortedTrees.find(t => Math.abs(t.x - bankX) < 1.8 && Math.abs(t.z - station) < 0.35);
    if (!peak || nearWater(bankX, station, 0.32)) continue;
    if (bakedTrees.some(t => Math.hypot(t.x - bankX, t.z - station) < 1.35)) continue;
    bakedTrees.push({ x: bankX, z: station, h: r2(peak.h), s: 1 });
}

if (REPORT) {
    let lo = Infinity, hi = -Infinity;
    for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    console.log(`grid ${nx}x${nz} at ${STEP}u (${(STEP * LONG_M).toFixed(2)}m), exag ${EXAG}`);
    console.log(`steepest before ${(steepest0 * 100).toFixed(0)}%, after ${(steepest(h) * 100).toFixed(0)}% (${passes} passes)`);
    console.log(`heights ${lo.toFixed(2)}..${hi.toFixed(2)}u (y=0 -> ${floor.toFixed(1)}m a.s.l.)`);
    console.log(`fairway discs: ${FAIRWAY_DISCS.length}, bunkers: ${GAME_BUNKERS.length}`);
    const c0 = bakedTrees.filter(t => t.s === 0).length;
    const c1 = bakedTrees.filter(t => t.s === 1).length;
    const c2 = bakedTrees.filter(t => t.s === 2).length;
    console.log(`trees: ${bakedTrees.length} (pine ${c0}, birch ${c1}, spruce ${c2})`);
    GAME_HOLES.forEach(g => {
        const [tx, tz] = g.tee, [gx, gz] = g.green;
        const lenM = Math.hypot(gx - tx, gz - tz) * LONG_M;
        console.log(`H${String(g.n).padStart(2)} P${g.par}: tee (${tx.toFixed(1)},${tz.toFixed(1)}) y=${atGrid(h, tx, tz).toFixed(2)} -> green (${gx.toFixed(1)},${gz.toFixed(1)}) y=${atGrid(h, gx, gz).toFixed(2)} | ${lenM.toFixed(0)}m`);
    });
}

if (VIZ) {
    // North-up visualization (E left-to-right = z right-to-left, N bottom-to-top = x bottom-to-top)
    const W = 1280, H = 640;
    const rgb = Buffer.alloc(W * H * 3);
    const toPx = (x, z) => [
        Math.round((BOX.z1 - z) / (BOX.z1 - BOX.z0) * (W - 1)),
        Math.round((x - BOX.x0) / (BOX.x1 - BOX.x0) * (H - 1))
    ];
    function put(px, py, c) {
        if (px < 0 || py < 0 || px >= W || py >= H) return;
        const o = (py * W + px) * 3;
        rgb[o] = c[0]; rgb[o + 1] = c[1]; rgb[o + 2] = c[2];
    }
    for (let py = 0; py < H; py++) {
        const x = BOX.x0 + py / (H - 1) * (BOX.x1 - BOX.x0);
        for (let px = 0; px < W; px++) {
            const z = BOX.z1 - px / (W - 1) * (BOX.z1 - BOX.z0);
            const yv = atGrid(h, x, z);
            const t = Math.min(1, yv / 4.5);
            put(px, py, [Math.round(35 + t * 90), Math.round(62 + t * 80), Math.round(38 + t * 50)]);
        }
    }
    function disc(x, z, rx, rz, col) {
        const [cx, cy] = toPx(x, z);
        const prx = Math.max(1, Math.round(rz / (BOX.z1 - BOX.z0) * W));
        const pry = Math.max(1, Math.round(rx / (BOX.x1 - BOX.x0) * H));
        for (let dy = -pry; dy <= pry; dy++) for (let dx = -prx; dx <= prx; dx++) {
            if ((dx / prx) ** 2 + (dy / pry) ** 2 <= 1) put(cx + dx, cy + dy, col);
        }
    }
    for (const d of FAIRWAY_DISCS) disc(d[0], d[1], d[2], d[2], [115, 195, 95]);
    // Water streams & ponds
    for (const s of GAME_STREAMS) {
        for (let i = 1; i < s.pts.length; i++) {
            const [x1, y1] = toPx(s.pts[i - 1][0], s.pts[i - 1][1]);
            const [x2, y2] = toPx(s.pts[i][0], s.pts[i][1]);
            const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1)));
            for (let k = 0; k <= steps; k++) {
                const px = Math.round(x1 + (x2 - x1) * k / steps), py = Math.round(y1 + (y2 - y1) * k / steps);
                for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) put(px + dx, py + dy, [35, 130, 235]);
            }
        }
    }
    for (const p of GAME_PONDS) disc(p[0], p[1], p[2], p[3], [30, 120, 230]);
    for (const b of GAME_BUNKERS) disc(b[1], b[2], b[3], b[4], [245, 220, 145]);
    for (const t of bakedTrees) {
        const [px, py] = toPx(t.x, t.z);
        const col = t.s === 1 ? [205, 245, 130] : (t.s === 2 ? [15, 70, 28] : [25, 115, 42]);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) put(px + dx, py + dy, col);
    }
    for (const hh of GAME_HOLES) {
        const isBack = hh.n >= 10;
        // Tee-to-green line
        const [tx, ty] = toPx(hh.tee[0], hh.tee[1]);
        const [gx, gy] = toPx(hh.green[0], hh.green[1]);
        const steps = Math.max(1, Math.ceil(Math.hypot(gx - tx, gy - ty)));
        const lcol = isBack ? [255, 140, 60] : [90, 220, 255];
        for (let k = 0; k <= steps; k += 2) put(Math.round(tx + (gx - tx) * k / steps), Math.round(ty + (gy - ty) * k / steps), lcol);
        disc(hh.green[0], hh.green[1], hh.green[2], hh.green[3], isBack ? [255, 95, 75] : [80, 255, 120]);
        disc(hh.tee[0], hh.tee[1], 1.3, 1.3, isBack ? [255, 185, 40] : [50, 165, 255]);
    }
    function crc32(bb) { let c, r = ~0; for (let i = 0; i < bb.length; i++) { c = (r ^ bb[i]) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; r = (r >>> 8) ^ c; } return ~r >>> 0; }
    function chnk(t, d) { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); }
    const rawPng = Buffer.alloc((W * 3 + 1) * H);
    for (let y = 0; y < H; y++) { rawPng[y * (W * 3 + 1)] = 0; rgb.copy(rawPng, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3); }
    const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
    mkdirSync(dirname(VIZ), { recursive: true });
    writeFileSync(VIZ, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chnk('IHDR', ih), chnk('IDAT', deflateSync(rawPng)), chnk('IEND', Buffer.alloc(0))]));
    console.log(`wrote viz ${VIZ} (${W}x${H})`);
}

if (!DRY) {
    const hU16Out = new Uint16Array(nx * nz);
    for (let i = 0; i < nx * nz; i++) hU16Out[i] = Math.max(0, Math.min(65535, Math.round(h[i] * 100)));
    const payload = {
        x0: BOX.x0, z0: BOX.z0, d: STEP, nx, nz, exag: EXAG,
        hb64: Buffer.from(hU16Out.buffer).toString('base64'),
        canopy: { x0: BOX.x0, z0: BOX.z0, d: CSTEP, nx: cnx, nz: cnz, b64: Buffer.from(canopyU8.buffer).toString('base64') },
        holes: GAME_HOLES,
        fairways: FAIRWAY_DISCS,
        bunkers: GAME_BUNKERS,
        shapes: SHAPES,
        streams: GAME_STREAMS,
        ponds: GAME_PONDS,
        pondLobes: POND_LOBES,
        rounds: ROUND_TREES,
        scenery: SCENERY,
        spruces: SPRUCES,
        spruceRings: SPRUCE_RINGS,
        bridges: GAME_BRIDGES,
        pylons: GAME_PYLONS,
        fence: FENCE,
        pines: PINES,
        trees: bakedTrees.map(t => [t.x, t.z, t.h, t.s])
    };
    const text = `/* Alec's Golf / Tyresö Golf (18 holes: Front 9 + Back 9) baked from
   Lantmäteriet's 2-tile laser scan (Laserdata Nedladdning, skog © Lantmäteriet,
   processed, CC BY 4.0; tiles 65700_6825_25 + 65725_6825_25) in the course's
   true surveyed frame (no warp), heights ×${EXAG} true proportion, all 18 greens
   and tees levelled, outer 20 units faded to 0.
   Generated by golf3d/tools/bake-tyreso.mjs: do not edit by hand. */
(function (G3) {
    'use strict';
    function b64Bytes(b64) {
        if (typeof atob === 'function') {
            var bin = atob(b64), m = bin.length, a = new Uint8Array(m);
            for (var j = 0; j < m; j++) a[j] = bin.charCodeAt(j);
            return a;
        }
        var T = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
        var len = b64.length, pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
        var out = new Uint8Array((len * 3 >> 2) - pad), p = 0;
        for (var i = 0; i < len; i += 4) {
            var c0 = T.indexOf(b64[i]), c1 = T.indexOf(b64[i + 1]);
            var c2 = T.indexOf(b64[i + 2]), c3 = T.indexOf(b64[i + 3]);
            out[p++] = (c0 << 2) | (c1 >> 4);
            if (p < out.length) out[p++] = ((c1 & 15) << 4) | (c2 >> 2);
            if (p < out.length) out[p++] = ((c2 & 3) << 6) | c3;
        }
        return out;
    }
    function decodeU16(b64, scale) {
        var b = b64Bytes(b64), n = b.length >> 1, out = new Float32Array(n);
        for (var i = 0; i < n; i++) out[i] = (b[i * 2] | (b[i * 2 + 1] << 8)) * scale;
        return out;
    }
    function decodeU8(b64) { return b64Bytes(b64); }
    var raw = ${JSON.stringify(payload)};
    raw.h = decodeU16(raw.hb64, 0.01);
    delete raw.hb64;
    raw.canopy.v = decodeU8(raw.canopy.b64);
    delete raw.canopy.b64;
    if (raw.fine) raw.fine.forEach(function (g) {
        g.h = Array.from(b64Bytes(g.b64), function (v) { return (v > 127 ? v - 256 : v) * g.q; });
        delete g.b64;
    });
    G3.TYRESO_GROUND = raw;
})(window.G3);
`;
    const outPath = join(root, 'golf3d', 'js', 'tyreso-ground.js');
    writeFileSync(outPath, text);
    console.log(`wrote ${outPath} (${(text.length / 1024).toFixed(0)} KB)`);
}
