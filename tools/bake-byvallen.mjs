#!/usr/bin/env node
// Bake the published Byvallen model (the Laser Forest app) from a laser tile.
//
//   node tools/bake-byvallen.mjs [path/to/y22e014-68750_4700_25.copc.laz]
//
// The tile is Lantmäteriet's "Laserdata Nedladdning, skog" (COPC, CC BY 4.0,
// needs a Geotorget system account to download; keep it outside the repo,
// e.g. C:\ai\Sveg\). This reads every point inside the course square and
// writes laser-forest/data/byvallen.bin: a 2 m bare-earth height grid, the mean
// laser strength of the ground in each cell (mown grass, rough and sand read
// differently), a water mask, and a list of trees found as local maxima of the
// canopy height. No points are published and buildings are left out: the
// ground under them is filled from around them and no tree is placed on one.
//
// File layout (little-endian): uint32 JSON length, the JSON (see `meta`
// below), zero padding to a multiple of 4, then
//   uint16[n*n] ground height, 0..65535 over [zBase, zBase + zRange], rows
//               south to north, columns west to east
//   uint8[n*n]  ground laser strength, 0..254 (2nd..98th percentile);
//               255 marks open water
//   trees × 8 bytes: uint16 x (dm east of the square's west edge),
//               uint16 y (dm north of its south edge), uint16 height (cm),
//               uint8 crown radius (dm), uint8 laser strength of the crown
//               (0..255; leafy birches return more than pine needles)
//
// The same model of another place, from one or more tiles (Tyresö's, which
// golf3d/tools/bake-tyreso.mjs reads and which stays out of the repo):
//
//   node tools/bake-byvallen.mjs a.copc.laz b.copc.laz --box E0,N0,metres --out ../tyreso.bin
//
// Decoding uses vendor/laz-perf's Node build; about 25 s for the whole tile.
import { createRequire } from 'node:module';
import { openSync, readSync, fstatSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const Copc = require(join(ROOT, 'laser-forest/js/copc.js'));
const Laser = require(join(ROOT, 'laser-forest/js/laser.js'));
const createLazPerf = require(join(ROOT, 'vendor/laz-perf/laz-perf-node.cjs'));

const argv = process.argv.slice(2), opts = {};
for (const k of ['box', 'out']) {
    const i = argv.indexOf('--' + k);
    if (i >= 0) opts[k] = argv.splice(i, 2)[1];
}
const TILES = argv.length ? argv : ['C:/ai/Sveg/y22e014-68750_4700_25.copc.laz'];
const OUT = opts.out || join(ROOT, 'laser-forest/data/byvallen.bin');
if (!!opts.box !== !!opts.out) throw new Error('--box and --out go together: only Byvallen has a default');

// The course and its woods: every surveyed tee and green (laser-forest/js/
// byvallen.js) with 200 m or more to spare, clipped to the tile's NE corner.
const [E0, N0, SIZE] = opts.box ? opts.box.split(',').map(Number) : [471550, 6876550, 950];
const GROUND_CELL = 2, CHM_CELL = 1;
const MIN_TREE = 2.5;   // metres; lower is bushes and slash

function source(path) {
    const fd = openSync(path, 'r');
    return {
        size: fstatSync(fd).size,
        read(offset, length) {
            const b = Buffer.alloc(length);
            readSync(fd, b, 0, length, offset);
            return Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + length));
        }
    };
}

function percentile(values, p) {
    const s = Float32Array.from(values).sort();
    return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
}

const t0 = Date.now();
const lp = await createLazPerf();
const opened = [];
for (const path of TILES) {
    const src = source(path), file = await Copc.open(src);
    opened.push({ src, file });
    console.log(`tile ${path}: ${file.header.pointCount.toLocaleString()} points, ${file.nodes.length} nodes`);
}
const info = {
    gpsMin: Math.min(...opened.map(o => o.file.info.gpsMin)),
    gpsMax: Math.max(...opened.map(o => o.file.info.gpsMax))
};

const zBase = Math.floor(Math.min(...opened.map(o => o.file.header.min[2])));
const origin = [E0, N0, 0];

const ground = new Laser.GroundGrid(0, 0, SIZE, GROUND_CELL);
const gn = ground.n;
const gInt = new Float64Array(gn * gn);
const water = new Uint32Array(gn * gn);
const building = new Uint32Array(gn * gn);
const cn = Math.ceil(SIZE / CHM_CELL);

async function eachNode(fn) {
    for (const { src, file } of opened) for (const node of file.nodes) {
        const b = node.bounds;
        if (node.pointCount <= 0 || b.max[0] < E0 || b.min[0] > E0 + SIZE || b.max[1] < N0 || b.min[1] > N0 + SIZE) continue;
        const chunk = new Uint8Array(await src.read(node.offset, node.byteSize));
        fn(Copc.decodeNode(lp, file.header, chunk, node.pointCount, origin, file.info.gpsMin));
    }
}

// Pass A: bare ground, ground laser strength, water and buildings, then fill.
let read = 0, kept = 0;
await eachNode(d => {
    read += d.count;
    ground.add(d.position, d.classification, d.count);
    for (let i = 0; i < d.count; i++) {
        const x = d.position[i * 3], y = d.position[i * 3 + 1];
        if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) continue;
        kept++;
        const c = d.classification[i];
        const gk = Math.floor(y / GROUND_CELL) * gn + Math.floor(x / GROUND_CELL);
        if (c === Laser.GROUND) gInt[gk] += d.intensity[i];
        else if (c === Laser.WATER) water[gk]++;
        else if (c === Laser.BUILDING) building[gk]++;
    }
});
ground.fill();
console.log(`read ${read.toLocaleString()} points, ${kept.toLocaleString()} in the square; ground cells with points ${(ground.known / (gn * gn) * 100).toFixed(1)}%`);

// Pass B: per 1 m cell vegetation height statistics (2–6 m and > 6 m with
// min/max) so power-line wires can be separated from trees before building
// the canopy height model. Also record the canopy top for all points and for
// points ≤ 6 m, which is equivalent to a Pass C that skips wire returns (> 6 m)
// in wire cells.
const vegTop = new Float32Array(cn * cn).fill(-Infinity);
const vegInt = new Float32Array(cn * cn);
const vegLowTop = new Float32Array(cn * cn).fill(-Infinity);
const vegLowInt = new Float32Array(cn * cn);
const mid = new Uint32Array(cn * cn);
const high = new Uint32Array(cn * cn);
const hiMin = new Float32Array(cn * cn).fill(Infinity);
const hiMax = new Float32Array(cn * cn).fill(-Infinity);

await eachNode(d => {
    for (let i = 0; i < d.count; i++) {
        const x = d.position[i * 3], y = d.position[i * 3 + 1], z = d.position[i * 3 + 2];
        if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) continue;
        if (!Laser.isVegetation(d.classification[i])) continue;
        const ck = Math.floor(y / CHM_CELL) * cn + Math.floor(x / CHM_CELL);
        const h = z - ground.heightAt(x, y);
        if (h > 2 && h <= 6) mid[ck]++;
        else if (h > 6) {
            high[ck]++;
            if (h < hiMin[ck]) hiMin[ck] = h;
            if (h > hiMax[ck]) hiMax[ck] = h;
        }
        if (z > vegTop[ck]) { vegTop[ck] = z; vegInt[ck] = d.intensity[i]; }
        if (h <= 6 && z > vegLowTop[ck]) { vegLowTop[ck] = z; vegLowInt[ck] = d.intensity[i]; }
    }
});

// Wire rule (per 1 m cell): returns > 6 m above ground, at most 4 of them,
// vertical spread < 1.2 m, no returns at 2–6 m in the cell or its 3×3
// neighbourhood (so single crown-top cells in the forest are kept).
let wireCells = 0;
for (let y = 0; y < cn; y++) {
    for (let x = 0; x < cn; x++) {
        const k = y * cn + x;
        if (!(high[k] > 0 && high[k] <= 4 && (hiMax[k] - hiMin[k]) < 1.2 && mid[k] === 0)) continue;
        let nearMid = false;
        for (let dy = -1; dy <= 1 && !nearMid; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= cn) continue;
            for (let dx = -1; dx <= 1; dx++) {
                const xx = x + dx;
                if (xx < 0 || xx >= cn) continue;
                if (mid[yy * cn + xx] > 0) { nearMid = true; break; }
            }
        }
        if (nearMid) continue;
        wireCells++;
        vegTop[k] = vegLowTop[k];
        vegInt[k] = vegLowInt[k];
    }
}
console.log(`wire filter cleared ${wireCells.toLocaleString()} canopy cells`);

// Heights.
let zMax = -Infinity, zMin = Infinity;
for (let k = 0; k < gn * gn; k++) { zMax = Math.max(zMax, ground.height[k]); zMin = Math.min(zMin, ground.height[k]); }
const zRange = Math.ceil(zMax - zBase + 1);
const heights = new Uint16Array(gn * gn);
for (let k = 0; k < gn * gn; k++) heights[k] = Math.max(0, Math.min(65535, Math.round((ground.height[k] - zBase) / zRange * 65535)));

// Ground laser strength, normalised, filled from neighbours where a cell had none.
const gMean = new Float32Array(gn * gn);
const known = [];
for (let k = 0; k < gn * gn; k++) if (ground.count[k]) { gMean[k] = gInt[k] / ground.count[k]; known.push(gMean[k]); }
const iLo = percentile(known, 0.02), iHi = percentile(known, 0.98);
const strength = new Uint8Array(gn * gn);
const intGrid = new Laser.GroundGrid(0, 0, SIZE, GROUND_CELL);
for (let k = 0; k < gn * gn; k++) if (ground.count[k]) { intGrid.sum[k] = gMean[k]; intGrid.count[k] = 1; }
intGrid.fill();
for (let k = 0; k < gn * gn; k++) strength[k] = Math.max(0, Math.min(254, Math.round((intGrid.height[k] - iLo) / (iHi - iLo) * 254)));

const surface = new Uint8Array(gn * gn);
let wet = 0;
for (let k = 0; k < gn * gn; k++) if (water[k] > ground.count[k]) { surface[k] = 1; strength[k] = 255; wet++; }

// Canopy height model, lightly smoothed for finding crowns.
const chm = new Float32Array(cn * cn);
for (let y = 0; y < cn; y++) {
    for (let x = 0; x < cn; x++) {
        const k = y * cn + x;
        if (vegTop[k] === -Infinity) continue;
        chm[k] = Math.max(0, vegTop[k] - ground.heightAt((x + 0.5) * CHM_CELL, (y + 0.5) * CHM_CELL));
    }
}
const smooth = new Float32Array(cn * cn);
const W = [1, 2, 1, 2, 4, 2, 1, 2, 1];
for (let y = 1; y < cn - 1; y++) {
    for (let x = 1; x < cn - 1; x++) {
        let s = 0, w = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
            const v = chm[(y + j) * cn + x + i], ww = W[(j + 1) * 3 + i + 1];
            s += v * ww; w += ww;
        }
        smooth[y * cn + x] = s / w;
    }
}
const vegIntVals = [];
for (let k = 0; k < cn * cn; k++) if (vegTop[k] !== -Infinity) vegIntVals.push(vegInt[k]);
const vLo = percentile(vegIntVals, 0.02), vHi = percentile(vegIntVals, 0.98);

// Tree tops: a cell higher than everything within a window that grows with
// the tree (a tall pine's crown is wider than a young birch's).
const trees = [];
for (let y = 2; y < cn - 2; y++) {
    for (let x = 2; x < cn - 2; x++) {
        const h = smooth[y * cn + x];
        if (h < MIN_TREE) continue;
        const r = Math.max(1.5, Math.min(4, 1 + 0.09 * h)) / CHM_CELL;
        const ri = Math.ceil(r);
        let top = true;
        for (let j = -ri; j <= ri && top; j++) {
            for (let i = -ri; i <= ri; i++) {
                if ((i === 0 && j === 0) || i * i + j * j > r * r) continue;
                const yy = y + j, xx = x + i;
                if (yy < 0 || xx < 0 || yy >= cn || xx >= cn) continue;
                const v = smooth[yy * cn + xx];
                // Ties go to the earlier cell, so a flat top makes one tree.
                if (v > h || (v === h && (j < 0 || (j === 0 && i < 0)))) { top = false; break; }
            }
        }
        if (!top) continue;
        const gx = Math.floor(x * CHM_CELL / GROUND_CELL), gy = Math.floor(y * CHM_CELL / GROUND_CELL);
        if (building[gy * gn + gx] || surface[gy * gn + gx]) continue;
        // Crown: walk out eight ways until the canopy drops below half height.
        let reach = 0;
        for (let a = 0; a < 8; a++) {
            const dx = Math.cos(a * Math.PI / 4), dy = Math.sin(a * Math.PI / 4);
            let s = 1;
            for (; s < 8; s++) {
                const xx = Math.round(x + dx * s), yy = Math.round(y + dy * s);
                if (xx < 0 || yy < 0 || xx >= cn || yy >= cn || chm[yy * cn + xx] < h * 0.5) break;
            }
            reach += s - 0.5;
        }
        const crown = Math.max(0.6, Math.min(6, reach / 8 * CHM_CELL));
        // Laser strength of the crown's top: mean over the cells within half the crown.
        let si = 0, sn = 0;
        const cr = Math.max(1, Math.round(crown / 2 / CHM_CELL));
        for (let j = -cr; j <= cr; j++) for (let i = -cr; i <= cr; i++) {
            const yy = y + j, xx = x + i;
            if (yy < 0 || xx < 0 || yy >= cn || xx >= cn || vegTop[yy * cn + xx] === -Infinity) continue;
            si += vegInt[yy * cn + xx]; sn++;
        }
        const inten = sn ? Math.max(0, Math.min(255, Math.round((si / sn - vLo) / (vHi - vLo) * 255))) : 128;
        trees.push([(x + 0.5) * CHM_CELL, (y + 0.5) * CHM_CELL, chm[y * cn + x] || h, crown, inten]);
    }
}

const meta = {
    format: 'byvallen-1',
    source: 'Laserdata Nedladdning, skog',
    attribution: '© Lantmäteriet',
    license: 'CC BY 4.0',
    processed: 'Ground grid, ground laser strength, water mask and tree tops derived from the laser points; buildings and power-line wires removed.',
    tile: TILES.map(t => t.split(/[\\/]/).pop()).join(' + '),
    scanned: [Copc.gpsToDate(info.gpsMin).toISOString().slice(0, 10), Copc.gpsToDate(info.gpsMax).toISOString().slice(0, 10)],
    crs: 'EPSG:3006 (SWEREF 99 TM) + RH 2000 heights',
    east: E0, north: N0, size: SIZE,
    cell: GROUND_CELL, n: gn,
    zBase, zRange,
    trees: trees.length
};
const json = Buffer.from(JSON.stringify(meta), 'utf8');
const pad = (4 - ((4 + json.length) % 4)) % 4;
const treeBytes = Buffer.alloc(trees.length * 8);
trees.forEach((t, i) => {
    treeBytes.writeUInt16LE(Math.round(t[0] * 10), i * 8);
    treeBytes.writeUInt16LE(Math.round(t[1] * 10), i * 8 + 2);
    treeBytes.writeUInt16LE(Math.min(65535, Math.round(t[2] * 100)), i * 8 + 4);
    treeBytes.writeUInt8(Math.min(255, Math.round(t[3] * 10)), i * 8 + 6);
    treeBytes.writeUInt8(t[4], i * 8 + 7);
});
const len = Buffer.alloc(4);
len.writeUInt32LE(json.length, 0);
const out = Buffer.concat([
    len, json, Buffer.alloc(pad),
    Buffer.from(heights.buffer), Buffer.from(strength.buffer),
    treeBytes
]);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, out);
const tall = trees.reduce((m, t) => Math.max(m, t[2]), 0);
console.log(`ground ${gn}x${gn} @ ${GROUND_CELL} m, z ${zMin.toFixed(1)}..${zMax.toFixed(1)} m; water cells ${wet}; trees ${trees.length} (tallest ${tall.toFixed(1)} m)`);
console.log(`wrote ${OUT} (${(out.length / 1024).toFixed(0)} KB) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
