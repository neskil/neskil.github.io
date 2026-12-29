#!/usr/bin/env node
/* Lift things out of the Portals worlds, on their own, into the game's own
   renderer: node golf3d/tools/bake-remix.mjs

   A world is made to be flown past, so its ground falls apart when a hole is
   laid on it; the animals and buildings in it are modelled, and hold up close.
   This runs the worlds' own builders (vendor/portals/, not touched) in a page
   and writes each one's points, colours and faces to js/remix-data.js, which
   js/render-remix.js draws. Add a line to LIST and run it again.

   The output is made from Portals by Ethan Mollick and keeps its licence,
   CC BY-NC-SA 4.0 (vendor/portals/LICENSE). */
import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize, extname } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url)), GAME = join(HERE, '..');
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/')('playwright')); }

// name: [module, how to call it]. `legs` keeps the joints, so render-remix can make it run.
const LIST = {
    wildebeest: ['parts/mara-crossing.js', "m.beastGeometry(['#E9B45A','#C7A55E','#9A6A45','#2F2C2B','#F3EDE0','#8FB6D2','#3F6B34'], 'w', 1)", 'legs'],
    elephant: ['kit/fauna.js', 'm.quadrupedGeometry(m.HERD_PRESETS.elephant)', 'legs'],
    giraffe: ['kit/fauna.js', 'm.quadrupedGeometry(m.HERD_PRESETS.giraffe)', 'legs'],
    baobab: ['kit/flora.js', "m.baobabGeometry({ rng: core.makeRng(3), height: 16, detail: 'mid' })"],
    /* The castle, with a way in: its gate is a black board on a solid block, so
       the block is built as two piers and a lintel and the board left out. The
       plank over the moat is the hole's own, and the white panes are lit. The
       wall either side of the gate is LOW of its height: no iron gets over nine
       metres of it. */
    castle: ['parts/plain-with-two-sides.js', `(() => {
        const g = new m.Geo(), box = g.box, quad = g.quad, tri = g.tri, front = m.YARD.D / 2 + 1.34;
        const LOW = 0.3, grid = g.grid, wall = [];
        const at = (p) => !g.M && p.every((q) => Math.abs(q[2] - front) < 0.01);
        g.grid = function (nu, nv, f, o) { const q = f(0.5, 0); return !g.M && Math.abs(Math.abs(q[0]) - 10.5) < 0.1 && q[2] > 15 ? g : grid.call(g, nu, nv, f, o); };
        g.box = function (x0, y0, z0, x1, y1, z1, o) {
            if (!g.M && y1 === 2.2 && x0 < -18 && (z0 > 14 || z0 < -15) && x1 !== -17.1) wall.push(g.count);   // the two front curtains, then the back one
            if (!g.M && y0 === 9 && z0 > 14) { y0 -= 9 * (1 - LOW); y1 -= 9 * (1 - LOW); }
            if (!g.M && x0 === -2.7 && x1 === 2.7 && y1 > 11) {
                box.call(g, x0, y0, z0, -2.1, y1, z1, o); box.call(g, 2.1, y0, z0, x1, y1, z1, o);
                return box.call(g, -2.1, 6, z0, 2.1, y1, z1, { ...o, bottom: true });
            }
            return o && o.bottom && x0 === -2.5 && x1 === 2.5 ? g : box.call(g, x0, y0, z0, x1, y1, z1, o);
        };
        g.quad = (A, B, C, D, o) => (at([A, B, C, D]) && C[1] < 5 ? g : quad.call(g, A, B, C, D, o));
        g.tri = (A, B, C, o) => (at([A, B, C]) ? g : tri.call(g, A, B, C, o));
        const q = m.castleGeometry({ g }).toGeometry({ pad: 2 }), c = q.attributes.color, y = q.attributes.position;
        if (wall.length !== 2) throw new Error('the castle has other walls now');
        for (let i = wall[0]; i < wall[1]; i++) y.setY(i, y.getY(i) > 0 ? y.getY(i) * LOW : y.getY(i));
        for (let i = 0; i < c.count; i++) if (c.getX(i) > 0.99 && c.getZ(i) > 0.99) c.setXYZ(i, 1, 0.6, 0.18);
        return q;
    })()`],
    knight: ['parts/plain-with-two-sides.js', 'm.giantGeometry()'],
    mammoth: ['parts/mammoth-midnight-sun.js', "m.mammothGeometry({ coat: '#6E4A34', skirt: '#A9693C', wool: '#CDA67A' })", 'legs']
};

const TYPE = { '.js': 'text/javascript', '.html': 'text/html' };
const server = http.createServer(async (q, r) => {
    const path = normalize(decodeURIComponent(q.url.split('?')[0]));
    if (path === '/') {
        r.setHeader('content-type', 'text/html');
        return r.end('<script type="importmap">{"imports":{"three":"/vendor/portals/vendor/three/three.module.min.js","three/addons/":"/vendor/portals/vendor/three/addons/"}}</script>');
    }
    try { const b = await readFile(join(GAME, path)); r.setHeader('content-type', TYPE[extname(path)] || 'application/octet-stream'); r.end(b); }
    catch { r.statusCode = 404; r.end(); }
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('http://127.0.0.1:' + server.address().port + '/');

const out = await page.evaluate(async (LIST) => {
    const S = '/vendor/portals/src/', core = await import(S + 'kit/core.js'), res = {};
    const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
    for (const name in LIST) {
        const m = await import(S + LIST[name][0]);
        const g = await new Function('m', 'core', 'return ' + LIST[name][1])(m, core);
        const P = g.attributes.position, C = g.attributes.color, n = P.count;
        let size = 0, i;
        for (i = 0; i < n * 3; i++) size = Math.max(size, Math.abs(P.array[i]));
        const p = new Int16Array(n * 3), c = new Uint8Array(n * 3), ix = new Uint16Array(g.index ? g.index.count : n);
        for (i = 0; i < n * 3; i++) p[i] = Math.round(P.array[i] / size * 32767);
        // Square roots, so that a black coat keeps its shades in a byte.
        for (i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[i * 3 + k] = Math.round(Math.sqrt(Math.min(1, Math.max(0, C.array[i * C.itemSize + k]))) * 255);
        for (i = 0; i < ix.length; i++) ix[i] = g.index ? g.index.getX(i) : i;
        if (n > 65535) throw new Error(name + ' has too many points');
        res[name] = { s: +size.toFixed(4), p: b64(p), c: b64(c), i: b64(ix) };
        if (LIST[name][2] === 'legs') {
            // [is a leg, how far down it, the hip's height, the hip's place along the body]
            const A = g.attributes.aAnim, V = g.attributes.aPivot, l = new Int16Array(n * 4);
            for (i = 0; i < n; i++) if (Math.round(A.getZ(i)) === 1) {
                l[i * 4] = V.getX(i) > 0 ? 1 : -1; l[i * 4 + 1] = Math.round(A.getY(i) * 1000);
                l[i * 4 + 2] = Math.round(V.getY(i) * 1000); l[i * 4 + 3] = Math.round(V.getZ(i) * 1000);
            }
            res[name].l = b64(l);
        }
        res[name].tris = ix.length / 3;
    }
    return res;
}, LIST);
await browser.close(); server.close();

let js = '/* Written by tools/bake-remix.mjs; do not edit. Models taken from Portals by\n   Ethan Mollick (vendor/portals/), CC BY-NC-SA 4.0. */\nwindow.G3 = window.G3 || {};\nwindow.G3.REMIX = {\n';
js += Object.keys(out).map((k) => '    ' + k + ': ' + JSON.stringify(out[k])).join(',\n') + '\n};\n';
await writeFile(join(GAME, 'js/remix-data.js'), js);
for (const k in out) console.log(k, out[k].tris, 'triangles', Math.round(JSON.stringify(out[k]).length / 1024) + ' KB');
