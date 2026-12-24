#!/usr/bin/env node
// The young trees a club has planted between its holes, off the laser. The full
// bake drops all under 4.5 m as bushes, and rows of new trees with them
// (Vårdsberg). Adds each low crown near play to raw.trees (REAL-COURSES.md →
// "The wood off play").
//
//   node golf3d/tools/bake-young.mjs <club>... [--dry]
//
// Reads the laser tiles auto-course.mjs left in the temp folder; run it after a
// full bake, and before trace-kit/kinds.py. Look at what it finds beside the
// photo first (--dry prints them): reeds and gorse are as tall.
import { createRequire } from 'node:module';
import { openSync, readSync, fstatSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
const require = createRequire(import.meta.url), HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '../..');
const Copc = require(join(ROOT, 'laser-forest/js/copc.js')), lp = await require(join(ROOT, 'vendor/laz-perf/laz-perf-node.cjs'))();
const WORK = join(tmpdir(), 'golf3d-auto'), TILE = 2500;
const LOW = 1.8, HIGH = 4.5;   // metres: a young tree's top; auto-course.mjs has the rest (MIN_TREE)
const CELL = 0.75;             // metres
const NEAR = 14;               // units from play
const MOST = 1800;             // trees to a club, as in auto-course.mjs
const args = process.argv.slice(2), dry = args.includes('--dry');

for (const id of args.filter((q) => q[0] !== '-')) {
    const file = join(HERE, '..', 'js', `club-${id}.js`), text = readFileSync(file, 'utf8');
    const at = text.indexOf('var raw = ') + 10, end = text.indexOf(';\n', at), raw = JSON.parse(text.slice(at, end)), F = raw.frame;
    const W = (raw.nx - 1) * raw.d * F.m, H = (raw.nz - 1) * raw.d * F.m, E0 = F.e - W, N0 = F.n, E1 = F.e, N1 = F.n + H;
    const nx = Math.ceil(W / CELL), nz = Math.ceil(H / CELL), n = nx * nz;
    const top = new Float32Array(n).fill(-Infinity), low = new Float32Array(n).fill(Infinity), split = new Uint16Array(n), hits = new Uint16Array(n);
    const tiles = readdirSync(WORK).map((f) => [f, f.match(/-(\d+)_(\d+)_25\.copc\.laz$/)]).filter(([, m]) => m && m[1] * 100 < N1 && m[1] * 100 + TILE > N0 && m[2] * 100 < E1 && m[2] * 100 + TILE > E0).map(([f]) => f);
    if (!tiles.length) throw new Error(`${id}: no laser tiles in ${WORK}; run auto-course.mjs ${id} first`);
    const chunks = [];
    for (const t of tiles) {
        const fd = openSync(join(WORK, t), 'r');
        const src = { size: fstatSync(fd).size, read(o, k) { const b = Buffer.alloc(k); readSync(fd, b, 0, k, o); return Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + k)); } };
        const f = await Copc.open(src);
        for (const node of f.nodes) {
            const b = node.bounds;
            if (node.pointCount <= 0 || b.max[0] < E0 || b.min[0] > E1 || b.max[1] < N0 || b.min[1] > N1) continue;
            const o = [b.min[0], b.min[1], 0], d = Copc.decodeNode(lp, f.header, new Uint8Array(await src.read(node.offset, node.byteSize)), node.pointCount, o, f.info.gpsMin);
            const ks = new Int32Array(d.count), zs = new Float32Array(d.count), ns = new Uint8Array(d.count);
            for (let i = 0; i < d.count; i++) {
                const c = d.classification[i], x = Math.floor((d.position[i * 3] + o[0] - E0) / CELL), y = Math.floor((d.position[i * 3 + 1] + o[1] - N0) / CELL);
                const k = c === 7 || c === 18 || x < 0 || y < 0 || x >= nx || y >= nz ? -1 : y * nx + x;
                ks[i] = k; zs[i] = d.position[i * 3 + 2]; ns[i] = d.returns[i] >> 4;
                if (k >= 0 && c === 2) low[k] = Math.min(low[k], zs[i]);
            }
            chunks.push([ks, zs, ns]);
        }
    }
    // The ground under a crown is that of the lowest cell within 3 m.
    const R = Math.round(3 / CELL), floor = new Float32Array(n);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        let m = Infinity;
        for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (i + a >= 0 && j + b >= 0 && i + a < nx && j + b < nz) m = Math.min(m, low[(j + b) * nx + i + a]);
        floor[j * nx + i] = low[j * nx + i] < Infinity ? low[j * nx + i] : m;
    }
    for (const [ks, zs, ns] of chunks) for (let i = 0; i < ks.length; i++) if (ks[i] >= 0 && zs[i] - floor[ks[i]] > 1) { const k = ks[i]; hits[k]++; if (ns[i] > 1) split[k]++; top[k] = Math.max(top[k], zs[i] - floor[k]); }

    const seg = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-6))); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); };
    const lines = raw.holes.flatMap((h, i) => { const p = raw.aims && raw.aims[i]; return p ? [[h.tee, p], [p, h.green]] : [[h.tee, h.green]]; });
    const clear = (x, z) => Math.min(...lines.map(([a, b]) => seg(x, z, a, b))) < NEAR &&
        !raw.fairways.some((d) => Math.hypot(d[0] - x, d[1] - z) < d[2] + 0.5) && !raw.bunkers.some((b) => Math.hypot((x - b[1]) / (b[3] + 0.6), (z - b[2]) / (b[4] + 0.6)) < 1) &&
        !raw.ponds.some((p) => p.some((l) => Math.hypot(l[0] - x, l[1] - z) < l[2] + 0.8)) && !(raw.streams || []).some((s) => s.pts.some((q, i, l) => i && seg(x, z, l[i - 1], q) < s.w / 2 + 0.3)) &&
        raw.holes.every((h) => Math.hypot((x - h.green[0]) / (h.green[2] + 2), (z - h.green[1]) / (h.green[3] + 2)) > 1 && Math.hypot(x - h.tee[0], z - h.tee[1]) > h.teeR + 1.4) &&
        !(raw.scenery && raw.scenery.houses || []).some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] / 2 + 0.8);
    const found = [];
    for (let j = 2; j < nz - 2; j++) for (let i = 2; i < nx - 2; i++) {
        const k = j * nx + i, v = top[k];
        if (!(v >= LOW && v < HIGH)) continue;
        let peak = true, h = 0, s = 0, tall = 0;
        for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const q = k + b * nx + a; if (top[q] > v || top[q] === v && q < k) peak = false; h += hits[q]; s += split[q]; if (top[q] >= 1) tall++; }
        // A crown: more than a post, and its pulses mostly go on to the ground.
        if (!peak || h < 6 || tall < 3 || s / h < 0.35) continue;
        found.push([(W - (i + 0.5) * CELL) / F.m, (j + 0.5) * CELL / F.m, v / F.m]);
    }
    found.sort((a, b) => b[2] - a[2]);
    const r2 = (v) => Math.round(v * 100) / 100, was = raw.trees.length, added = [];
    for (const [x, z, h] of found) {
        if (raw.trees.length >= MOST) break;
        if (x < 3 || z < 3 || x > W / F.m - 3 || z > H / F.m - 3 || !clear(x, z) || raw.trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < 0.6)) continue;
        const t = [r2(x), r2(z), r2(h), 2];
        raw.trees.push(t); added.push(t);
    }
    if (dry) console.log(JSON.stringify(added));
    else writeFileSync(file, text.slice(0, at) + JSON.stringify(raw) + text.slice(end));
    console.error(`${id}: ${was} trees, ${added.length} young ones more, of ${found.length} low crowns`);
}
