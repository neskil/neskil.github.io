#!/usr/bin/env node
// The wood on a scanned club's land, a bit to a cell (raw.wood), read off how
// much of the laser stops above head height (REAL-COURSES.md → "The wood off
// play"). The full bake's own mask asks for closed crowns, and the flights are
// mostly in winter: a bare broadleaf wood came out as open grass.
//
//   node golf3d/tools/bake-wood.mjs <club>...
//
// Reads the laser tiles auto-course.mjs left in the temp folder. Run it after a
// full bake, then trace-kit/kinds.py, which says where the wood is conifers.
import { createRequire } from 'node:module';
import { openSync, readSync, fstatSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
const require = createRequire(import.meta.url), HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '../..');
const Copc = require(join(ROOT, 'laser-forest/js/copc.js')), lp = await require(join(ROOT, 'vendor/laz-perf/laz-perf-node.cjs'))();
const WORK = join(tmpdir(), 'golf3d-auto'), TILE = 2500;
const TALL = 3;         // metres up: over shrubs, reeds and golf carts
const SHARE = 0.09;     // of the returns in and round a cell; a bare broadleaf wood gives 0.1 to 0.5, mown ground none
const SPLIT = 0.35;     // of those tall returns from a pulse that came back more than once: 0.9 through a crown, 0.4 on through thick spruce, under 0.3 off a roof
const PLAY = 5;         // units off the line of a hole, inside which only the full bake's mask holds
const GROVE = 6;        // a new patch smaller than this many cells is a few garden trees

for (const id of process.argv.slice(2)) {
    const file = join(HERE, '..', 'js', `club-${id}.js`), text = readFileSync(file, 'utf8');
    const at = text.indexOf('var raw = ') + 10, end = text.indexOf(';\n', at), raw = JSON.parse(text.slice(at, end)), F = raw.frame, w = raw.wood;
    const n = w.nx * w.nz, all = new Uint32Array(n), tall = new Uint32Array(n), split = new Uint32Array(n), low = new Float32Array(n).fill(Infinity);
    const E1 = F.e + w.d * F.m, N0 = F.n - w.d * F.m, E0 = F.e - w.nx * w.d * F.m, N1 = F.n + w.nz * w.d * F.m;
    const tiles = readdirSync(WORK).map((f) => [f, f.match(/-(\d+)_(\d+)_25\.copc\.laz$/)]).filter(([, m]) => m && m[1] * 100 < N1 && m[1] * 100 + TILE > N0 && m[2] * 100 < E1 && m[2] * 100 + TILE > E0).map(([f]) => f);
    if (!tiles.length) throw new Error(`${id}: no laser tiles in ${WORK}; run auto-course.mjs ${id} first`);
    const cell = (x, y) => {
        const i = Math.round((F.e - x) / F.m / w.d), j = Math.round((y - F.n) / F.m / w.d);
        return i < 0 || j < 0 || i >= w.nx || j >= w.nz ? -1 : j * w.nx + i;
    };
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
                const c = d.classification[i], k = c === 7 || c === 18 ? -1 : cell(d.position[i * 3] + o[0], d.position[i * 3 + 1] + o[1]);
                ks[i] = k; zs[i] = d.position[i * 3 + 2]; ns[i] = d.returns[i] >> 4;
                if (k >= 0 && c === 2) low[k] = Math.min(low[k], zs[i]);
            }
            chunks.push([ks, zs, ns]);
        }
    }
    // A cell on a slope: its own lowest ground is a metre or two under its top, less than TALL.
    for (const [ks, zs, ns] of chunks) for (let i = 0; i < ks.length; i++) if (ks[i] >= 0) { all[ks[i]]++; if (zs[i] > low[ks[i]] + TALL) { tall[ks[i]]++; if (ns[i] > 1) split[ks[i]]++; } }

    const old = Buffer.from(w.b64, 'base64'), was = (k) => old[k >> 3] >> (k & 7) & 1, wood = new Uint8Array(n);
    const seg = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-6))); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); };
    const lines = raw.holes.flatMap((h, i) => { const p = raw.aims && raw.aims[i]; return p ? [[h.tee, p], [p, h.green]] : [[h.tee, h.green]]; });     // round a dogleg's corner
    const mown = (x, z) => lines.some(([a, b]) => seg(x, z, a, b) < PLAY) || raw.fairways.some((d) => Math.hypot(d[0] - x, d[1] - z) < d[2] + 2.2) || raw.ponds.some((p) => p.some((l) => Math.hypot(l[0] - x, l[1] - z) < l[2] + 0.3)) ||
        (raw.scenery && raw.scenery.houses || []).some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] / 2 + 1);
    for (let j = 0; j < w.nz; j++) for (let i = 0; i < w.nx; i++) {
        const k = j * w.nx + i;
        let a = 0, t = 0, s = 0;
        for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (i + u >= 0 && j + v >= 0 && i + u < w.nx && j + v < w.nz) { const q = k + v * w.nx + u, by = u || v ? 1 : 3; a += all[q] * by; t += tall[q] * by; s += split[q] * by; }
        const roof = a > 20 && t / a > SHARE && s / t < SPLIT;
        if (!roof && (was(k) || a > 20 && t / a > SHARE && !mown(i * w.d, j * w.d))) wood[k] = 1;
    }
    let added = 0, before = 0, roofs = 0;
    const seen = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
        if (was(k)) before++;
        if (!wood[k] || seen[k]) continue;
        const patch = [k]; seen[k] = 1;
        for (let q = 0; q < patch.length; q++) { const x = patch[q] % w.nx; for (const [o, ok] of [[-1, x > 0], [1, x < w.nx - 1], [-w.nx, true], [w.nx, true]]) { const c = patch[q] + o; if (ok && c >= 0 && c < n && wood[c] && !seen[c]) { seen[c] = 1; patch.push(c); } } }
        if (patch.length < GROVE) patch.forEach((c) => { if (!was(c)) wood[c] = 0; });
    }
    const bits = new Uint8Array(Math.ceil(n / 8));
    for (let k = 0; k < n; k++) if (wood[k]) { bits[k >> 3] |= 1 << (k & 7); if (!was(k)) added++; } else if (was(k)) roofs++;
    raw.wood = { d: w.d, nx: w.nx, nz: w.nz, b64: Buffer.from(bits).toString('base64') };
    writeFileSync(file, text.slice(0, at) + JSON.stringify(raw) + text.slice(end));
    console.log(`${id}: ${before} cells of wood, ${added} more, ${roofs} were roofs, of ${n}`);
}
