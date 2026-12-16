// Scratch: a 1 m ground-height and ground-intensity grid over a lat/lon box,
// from Lantmäteriet's COPC tiles (downloaded through the proxy, which adds
// the login). Writes <out>.json (frame) + <out>-h.f32 + <out>-i.f32.
// usage: node laser-grid.mjs S W N E workdir out
import { createRequire } from 'node:module';
import { existsSync, openSync, readSync, fstatSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const ROOT = '/home/user/neskil.github.io';
const Copc = require(join(ROOT, 'laser-forest/js/copc.js'));
const Laser = require(join(ROOT, 'laser-forest/js/laser.js'));
const Places = require(join(ROOT, 'laser-forest/js/places.js'));
const createLazPerf = require(join(ROOT, 'vendor/laz-perf/laz-perf-node.cjs'));

const [S, W, N, E] = process.argv.slice(2, 6).map(Number);
const WORK = process.argv[6], OUT = process.argv[7];
function download(url, path) {
    if (existsSync(path) && fstatSync(openSync(path, 'r')).size > 0) return path;
    const code = execFileSync('curl', ['-sS', '--netrc-optional', '--fail-with-body', '--max-time', '1800', '-o', path + '.part', '-w', '%{http_code}', url]).toString();
    if (code !== '200') throw new Error(url + ' HTTP ' + code);
    renameSync(path + '.part', path);
    return path;
}
const c = [[S, W], [S, E], [N, W], [N, E]].map(([la, lo]) => Places.toSweref(la, lo));
const N0 = Math.floor(Math.min(...c.map((p) => p[0]))), N1 = Math.ceil(Math.max(...c.map((p) => p[0])));
const E0 = Math.floor(Math.min(...c.map((p) => p[1]))), E1 = Math.ceil(Math.max(...c.map((p) => p[1])));
const SIZE = Math.max(N1 - N0, E1 - E0);
const index = JSON.parse(readFileSync(download('https://raw.githubusercontent.com/johanapersson/nedladdaLaserdataV2/main/docs/data/rutor.json', join(WORK, 'rutor.json')), 'utf8'));
const tiles = [];
for (let n = Math.floor(N0 / 2500) * 2500; n < N0 + SIZE; n += 2500)
    for (let e = Math.floor(E0 / 2500) * 2500; e < E0 + SIZE; e += 2500) {
        const f = (index.rutor[`${n / 100}_${e / 100}`] || [])[0];
        if (f) tiles.push({ key: `${n / 100}_${e / 100}`, scan: f.o, date: f.d, url: f.h.startsWith('http') ? f.h : 'https://dl1.lantmateriet.se/hojd/data/pointcloud/sls/' + f.h });
    }
console.log('tiles', tiles.map((t) => `${t.key} ${t.scan} ${t.date}`).join('; '));
const lp = await createLazPerf();
const g = new Laser.GroundGrid(0, 0, SIZE, 1);
const isum = new Float64Array(g.n * g.n), icnt = new Uint32Array(g.n * g.n);
const origin = [E0, N0, 0];
for (const t of tiles) {
    const path = download(t.url, join(WORK, t.url.split('/').pop()));
    const fd = openSync(path, 'r');
    const src = { size: fstatSync(fd).size, read(o, l) { const b = Buffer.alloc(l); readSync(fd, b, 0, l, o); return Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + l)); } };
    const file = await Copc.open(src);
    for (const node of file.nodes) {
        const b = node.bounds;
        if (node.pointCount <= 0 || b.max[0] < E0 || b.min[0] > E0 + SIZE || b.max[1] < N0 || b.min[1] > N0 + SIZE) continue;
        const d = Copc.decodeNode(lp, file.header, new Uint8Array(await src.read(node.offset, node.byteSize)), node.pointCount, origin, file.info.gpsMin);
        g.add(d.position, d.classification, d.count);
        for (let i = 0; i < d.count; i++) {
            if (d.classification[i] !== Laser.GROUND) continue;
            const x = Math.floor(d.position[i * 3]), y = Math.floor(d.position[i * 3 + 1]);
            if (x < 0 || y < 0 || x >= g.n || y >= g.n) continue;
            isum[y * g.n + x] += d.intensity[i]; icnt[y * g.n + x]++;
        }
    }
}
g.fill();
const h = new Float32Array(g.n * g.n), it = new Float32Array(g.n * g.n);
for (let y = 0; y < g.n; y++) for (let x = 0; x < g.n; x++) {
    h[y * g.n + x] = g.heightAt(x + 0.5, y + 0.5);
    it[y * g.n + x] = icnt[y * g.n + x] ? isum[y * g.n + x] / icnt[y * g.n + x] : NaN;
}
writeFileSync(OUT + '-h.f32', Buffer.from(h.buffer));
writeFileSync(OUT + '-i.f32', Buffer.from(it.buffer));
writeFileSync(OUT + '.json', JSON.stringify({ E0, N0, n: g.n, cell: 1, tiles }));
console.log('grid', g.n, 'E0', E0, 'N0', N0);
