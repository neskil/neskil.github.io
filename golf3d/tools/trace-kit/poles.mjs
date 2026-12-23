// Reads a power line's poles off the raw laser tiles (REAL-COURSES.md → "Power
// lines"). The line's rough corners come from OSM or an aerial.
//
//   node golf3d/tools/trace-kit/poles.mjs <lines.json> <tile.copc.laz>...
//
// lines.json is [[[E, N], ...], ...] in SWEREF 99 TM. Prints, per line, what
// stands more than 4 m up within 7 m of it, every other metre: the top, the
// lowest of the wires, how wide the row is across the line, and the points.
import { createRequire } from 'node:module';
import { openSync, readSync, fstatSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url), ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const Copc = require(join(ROOT, 'laser-forest/js/copc.js')), lp = await require(join(ROOT, 'vendor/laz-perf/laz-perf-node.cjs'))();
const [file, ...tiles] = process.argv.slice(2), lines = JSON.parse(readFileSync(file, 'utf8'));
const REACH = 7, BIN = 2;
const segs = [];
lines.forEach((l, k) => { let s0 = 0; l.slice(1).forEach((b, i) => {
    const a = l[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    segs.push({ k, a, u, len, s0, box: [Math.min(a[0], b[0]) - REACH, Math.min(a[1], b[1]) - REACH, Math.max(a[0], b[0]) + REACH, Math.max(a[1], b[1]) + REACH] });
    s0 += len;
}); });
const hit = (s, b) => b.max[0] > s.box[0] && b.min[0] < s.box[2] && b.max[1] > s.box[1] && b.min[1] < s.box[3];
const bins = lines.map(() => new Map());
for (const t of tiles) {
    const fd = openSync(t, 'r');
    const src = { size: fstatSync(fd).size, read(o, n) { const b = Buffer.alloc(n); readSync(fd, b, 0, n, o); return Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + n)); } };
    const f = await Copc.open(src);
    for (const node of f.nodes) {
        const near = node.pointCount > 0 ? segs.filter((s) => hit(s, node.bounds)) : [];
        if (!near.length) continue;
        const o = [node.bounds.min[0], node.bounds.min[1], 0];
        const d = Copc.decodeNode(lp, f.header, new Uint8Array(await src.read(node.offset, node.byteSize)), node.pointCount, o, f.info.gpsMin);
        for (let i = 0; i < d.count; i++) for (const s of near) {
            const x = d.position[i * 3] + o[0] - s.a[0], y = d.position[i * 3 + 1] + o[1] - s.a[1], z = d.position[i * 3 + 2];
            const along = x * s.u[0] + y * s.u[1], off = x * s.u[1] - y * s.u[0];
            if (along < 0 || along > s.len || Math.abs(off) > REACH) continue;
            const key = Math.floor((s.s0 + along) / BIN), m = bins[s.k];
            if (!m.has(key)) m.set(key, { ground: Infinity, up: [] });
            const c = d.classification[i], q = m.get(key);
            if (c === 2) q.ground = Math.min(q.ground, z); else if (c === 1) q.up.push([z, off, x + s.a[0], y + s.a[1]]);
        }
    }
}
const mid = (a) => a.slice().sort((p, q) => p - q)[a.length >> 1];
bins.forEach((m, k) => {
    console.log('line', k);
    let g = 0;
    for (const key of [...m.keys()].sort((a, b) => a - b)) {
        const q = m.get(key); if (q.ground < Infinity) g = q.ground;
        const up = q.up.filter((p) => p[0] > g + 4); if (!up.length) continue;
        const z = up.map((p) => p[0] - g), off = up.map((p) => p[1]), top = Math.max(...z), arm = up.filter((p) => p[0] - g > top - 1.2);
        console.log([key * BIN, top.toFixed(1), Math.min(...z).toFixed(1), (Math.max(...off) - Math.min(...off)).toFixed(1), up.length,
            mid(off).toFixed(1), Math.round(mid(arm.map((p) => p[2])) * 10) / 10, Math.round(mid(arm.map((p) => p[3])) * 10) / 10].join('\t'));
    }
});
