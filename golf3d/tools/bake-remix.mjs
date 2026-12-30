#!/usr/bin/env node
/* Lift things out of the Portals worlds, on their own, into the game's own
   renderer: node golf3d/tools/bake-remix.mjs

   A world is made to be flown past, so its ground falls apart when a hole is
   laid on it; the animals and buildings in it are modelled, and hold up close.
   This runs the worlds' own builders (vendor/portals/, not touched) in a page
   and writes each one's points, colours and faces to js/remix/<name>.js, which
   js/render-remix.js draws. Add a line to LIST and run it again.

   The output is made from Portals by Ethan Mollick and keeps its licence,
   CC BY-NC-SA 4.0 (vendor/portals/LICENSE). */
import http from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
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
    /* A Spanish galleon: hull, deck, spars and carving (material ids in aM.x),
       without the ribs inside her, the ironwork and the stones she lies on. */
    galleon: ['parts/galleon-in-the-flowers.js', `(async () => {
        const { object } = await m.buildHero(lib.ctx(core)), mesh = (n) => object.getObjectByName(n).geometry;
        const K = m.K, tint = { [K.HULL]: [0.62, 0.36, 0.2], [K.DECK]: [0.78, 0.58, 0.36], [K.SPAR]: [0.5, 0.34, 0.22], [K.CARVE]: [1, 0.62, 0.16], [K.GLASS]: [1, 0.75, 0.3] };
        return lib.join([
            { g: mesh('galleon-timber'), cell: 1.5, tint: (i, a) => tint[Math.round(a.aM.getX(i))] },
            { g: mesh('galleon-rags'), cell: 1.5, tint: () => [0.86, 0.78, 0.62] }
        ]);
    })()`],
    // The middle of the green city: its gate, the wall either side, and the domes and towers behind.
    city: ['parts/green-gate-past-the-poppies-city.js', `(async () => {
        const root = new T.Group(), u = { value: 0 };
        await m.buildCity(lib.ctx(core), root, { brick: new T.DataTexture(new Uint8Array(4), 1, 1), shade: { tone: u, time: u, cloud: u } });
        const part = (n) => root.children.find((q) => q.name === 'gate-city-' + n).geometry, near = (i, a) => a.position.getZ(i) < 260;
        const jade = (k) => (i, a) => near(i, a) && [0.07 * k, 0.5 * k, 0.27 * k];
        return lib.join([
            { g: part('stone'), cell: 1.6, wide: 260, tint: jade(0.8) }, { g: part('copper'), cell: 1.6, wide: 260, tint: (i, a) => near(i, a) && [0.95, 0.72, 0.22] },
            { g: part('city-stone'), cell: 3.4, wide: 260, tint: jade(1.15) }, { g: part('city-copper'), cell: 3.4, wide: 260, tint: (i, a) => near(i, a) && [0.62, 0.78, 0.3] },
            { g: part('city-tile'), cell: 3.4, wide: 260, tint: (i, a) => near(i, a) && [0.2, 0.75, 0.5] },
            { g: part('gems'), cell: 0.7, wide: 260, tint: (i, a) => near(i, a) && [0.5, 1, 0.6] }
        ]);
    })()`],
    /* The Eiffel Tower, beam by beam from the world's own list of its iron: the
       finest bars left out and the middling ones thickened, for a phone. */
    tower: ['parts/iron-tower-first-night.js', `(() => {
        const pos = [], col = [], idx = [], V = (x, y, z) => new T.Vector3(x, y, z);
        const face = (q, c) => { const n = pos.length / 3; q.forEach((v) => { pos.push(v.x, v.y, v.z); col.push(...c); }); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
        const paint = (y) => m.paintAt(y).slice(0, 3).map((v, i) => v * [1.5, 1.9, 2.3][i]);
        for (const e of m.towerMembers()) {
            if (e.weight === 'fine' || /^archin.*post|crown:cross/.test(e.group)) continue;
            const a = V(e.ax, e.ay, e.az), b = V(e.bx, e.by, e.bz), d = b.clone().sub(a).normalize(), k = e.weight === 'medium' ? 1.5 : 1.25;
            const u = V(0, 1, 0).cross(d); if (u.lengthSq() < 0.01) u.set(1, 0, 0); u.normalize();
            const w = d.clone().cross(u), at = (p, i, j) => p.clone().addScaledVector(u, i * e.w * k / 2).addScaledVector(w, j * e.h * k / 2), c = paint((e.ay + e.by) / 2);
            [[1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1], [1, -1, 1, 1]].forEach(([i, j, x, y], f) => face([at(a, i, j), at(a, x, y), at(b, x, y), at(b, i, j)], c.map((v) => v * [1, 0.86, 0.8, 0.92][f])));
        }
        const box = (h, y0, y1, c, hole = 0) => {
            const s = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
            s.forEach((q, i) => { const r = s[(i + 1) % 4]; face([V(q[0] * h, y0, q[1] * h), V(q[0] * h, y1, q[1] * h), V(r[0] * h, y1, r[1] * h), V(r[0] * h, y0, r[1] * h)], c);
                if (hole) { [y0, y1].forEach((y) => face([V(q[0] * h, y, q[1] * h), V(r[0] * h, y, r[1] * h), V(r[0] * hole, y, r[1] * hole), V(q[0] * hole, y, q[1] * hole)], c.map((v) => v * 0.7))); } });
            if (!hole) [y0, y1].forEach((y) => face(s.map((q) => V(q[0] * h, y, q[1] * h)), c.map((v) => v * 0.7)));
        };
        const D = m.TOWER.decks, iron = paint(60), lit = [1, 0.66, 0.22];
        box(D[0].half, D[0].floor - 3, D[0].floor, iron, D[0].voidHalf); box(D[0].half - 2.6, D[0].floor, D[0].floor + 5, lit, D[0].voidHalf + 2); box(D[0].half, D[0].floor + 5, D[0].floor + 6.4, iron, D[0].voidHalf);
        box(D[1].half, D[1].floor - 2, D[1].floor, iron); box(D[1].half - 3, D[1].floor, D[1].floor + 4, lit); box(D[1].half - 1.5, D[1].floor + 4, D[1].floor + 5.2, iron);
        box(D[2].half, D[2].floor - 5, D[2].floor, iron); box(D[2].half - 2, D[2].floor, D[2].floor + 4, lit); box(D[2].half - 1, D[2].floor + 4, D[2].floor + 5, iron);
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx);
        return g;
    })()`],
    /* The Hill of Round Doors: three of its houses with their gardens, each under
       a grassy mound of our own (theirs was the land's), its mill, the mill's
       wheel about its own axle, and the bridge. */
    ...Object.fromEntries([['blue', 0], ['red', 2], ['violet', 3]].map(([k, i]) => ['house' + k, ['parts/hill-of-round-doors-homes.js', `(async () => {
        const P = await import('/vendor/portals/src/parts/hill-of-round-doors-plan.js'), h = P.HOMES[${i}];
        lib.homes = lib.homes || await m.buildHomes(lib.ctx(core), { THREE: T, rngFor: lib.rng, look: {} });
        const g = lib.homes.object.getObjectByName('homes-${i}').geometry.clone().translate(-h.x, -h.y, -h.z).rotateY(-Math.atan2(h.fx, h.fz));
        const p = [], c = [], ix = [], nu = 20, nv = 9, D = 11;
        for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
            const a = Math.PI * i / nu, b = Math.PI / 2 * j / nv, u = Math.cos(a), top = Math.pow(Math.sin(a), 1.4), w = Math.cos(b), n = 0.86 + 0.24 * Math.abs(Math.sin(i * 3.1 + j * 5.3));
            p.push(u * h.w * 1.03 * Math.pow(w, 0.6), top * h.h * 1.02 * Math.pow(w, 0.9) - 0.4, -0.25 - D * Math.sin(b)); c.push(0.1 * n, 0.155 * n, 0.045 * n);
            if (i && j) { const q = j * (nu + 1) + i; ix.push(q, q - 1, q - nu - 2, q, q - nu - 2, q - nu - 1); }
        }
        const hill = new T.BufferGeometry();
        hill.setAttribute('position', new T.Float32BufferAttribute(p, 3)); hill.setAttribute('color', new T.Float32BufferAttribute(c, 3)); hill.setIndex(ix); hill.computeVertexNormals();
        const kept = (i, a) => (a.position.getZ(i) > -1.4 || a.surf.getX(i) === 1) && [1, 1, 1];
        return lib.join([{ g, cell: 0.1, tint: kept }, { g: hill, cell: 0.01, tint: () => [1, 1, 1] }]);
    })()`]])),
    mill: ['parts/hill-of-round-doors-field-mill.js', `(async () => {
        const P = await import('/vendor/portals/src/parts/hill-of-round-doors-plan.js'), F = await import('/vendor/portals/src/parts/hill-of-round-doors-field-geo.js'), G = new F.Solid();
        m.dressMill(G, m.buildMill(G, (c) => F.lin(T, c), lib.rng('mill')), P.groundY);
        return F.finish(T, G).translate(40, 0, -130);
    })()`],
    millwheel: ['parts/hill-of-round-doors-field-mill.js', `(async () => {
        const F = await import('/vendor/portals/src/parts/hill-of-round-doors-field-geo.js'), G = new F.Solid();
        m.buildWheel(G, (c) => F.lin(T, c), lib.rng('wheel'));
        return F.finish(T, G);
    })()`],
    bridge: ['parts/hill-of-round-doors-field-bridge.js', `(async () => {
        const F = await import('/vendor/portals/src/parts/hill-of-round-doors-field-geo.js'), G = new F.Solid();
        m.buildBridge(G, (c) => F.lin(T, c), lib.rng('bridge'));
        return F.finish(T, G).translate(0, 0, -168);
    })()`],
    // Chessmen, in white with their gold: the hole says which side each is on.
    ...Object.fromEntries(['king', 'queen', 'bishop', 'horse', 'rook', 'pawn'].map((k) => ['chess' + k, ['parts/country-in-squares.js', `(() => {
        const g = m.pieceGeometry('${k === 'horse' ? 'knight' : k}', 1);
        return lib.join([{ g, cell: 0.12, tint: (i, a) => [[0.86, 0.86, 0.86], [1, 0.62, 0.1], [0.05, 0.05, 0.05]][Math.round(a.aMat.getX(i))] }]);
    })()`]])),
    /* The long necks of the Jurassic ford, posed here on their own: `long` stands
       with its head up, `arch` reaches out for another's, `drink` has it down at
       the water, and `diplo` walks. aRig is [part, how far along it]: 1 the neck,
       3 to 6 the legs, 7 the eyes, whose colour is a direction there. */
    ...Object.fromEntries([['longneck', 1, 0, 1], ['longarch', 1, -0.2, 1.4], ['longdrink', 1, -1.75, 1.12], ['diplo', 0, 0.05, 1, 'legs']].map(([k, who, pitch, len, legs]) => [k, ['parts/sauropod-ford.js', `(async () => {
        lib.ford = lib.ford || (await m.buildHero({ ...lib.ctx(core), rng: core.makeRng(5) }, { count: 14 })).object.children.slice(0, 2).map((q) => q.geometry);
        const g = new T.BufferGeometry(), q = lib.ford[${who}], n = q.attributes.position.count, B = ${who} ? [8.3, 4.4, 5.45, 4.15] : [4.36, 3.7, 0.89, 7.9], hips = ${who} ? [[6.05, -3.25], [6.7, 3.25]] : [[4.3, -2.5], [3.9, 2.6]];
        const P = q.attributes.position.clone(), C = q.attributes.color.clone(), R = q.attributes.aRig, A = new Float32Array(n * 3), V = new Float32Array(n * 3), W = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const part = R.getX(i), t = R.getY(i);
            const k = 1 + 0.16 * Math.sin(P.getZ(i) * 2.6 + Math.sin(P.getX(i) * 1.7 + P.getY(i)) * 1.3);   // the world lit its hide itself: brighter here, with bands
            C.setXYZ(i, C.getX(i) * 2.3 * k, C.getY(i) * 2 * k, C.getZ(i) * 1.4 * k);
            if (part === 7) C.setXYZ(i, 0.02, 0.015, 0.01);
            if (part === 1 || part === 7) {
                const u = part === 7 ? 1 : t, a = ${pitch} * core.smoothstep(0, 0.6, u), c = Math.cos(a), s = Math.sin(a);
                const y = P.getY(i) - B[0] + B[2] * (${len} - 1) * u, z = P.getZ(i) - B[1] + B[3] * (${len} - 1) * u;
                P.setXYZ(i, P.getX(i), y * c + z * s + B[0], z * c - y * s + B[1]); W[i] = u;
            } else if (part >= 3 && part <= 6) {
                const h = hips[(part - 3) % 2]; A[i * 3 + 1] = t; A[i * 3 + 2] = 1; V.set([part < 5 ? 1 : -1, h[0], h[1]], i * 3);
            }
        }
        g.setAttribute('position', P); g.setAttribute('color', C); g.setIndex(q.index);
        g.setAttribute('aAnim', new T.BufferAttribute(A, 3)); g.setAttribute('aPivot', new T.BufferAttribute(V, 3)); g.setAttribute('aNeck', new T.BufferAttribute(W, 1));
        return g;
    })()`, legs]])),
    /* The front of the temple of the four kings, cut in its own bluff: `top` and
       `bend` round the bluff off, so that it stands by itself. The world's ground
       and its wall by the river are left out. aBake is [how open, -, sand]. */
    kings: ['parts/four-stone-kings-over-the-river.js', `(async () => {
        const far = (x) => Math.max(0, Math.abs(x) - 36) / 30;
        const h = await m.buildHero(lib.ctx(core), { x0: -66, x1: 66, top: (x) => 41 - 30 * far(x) ** 1.6, bend: (x) => 22 * far(x) ** 2 });
        const g = h.object.children[0].geometry, noise = core.makeNoise(7), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
        lib.said = h.anchors.blocks.map((b) => b.map((v) => +v.toFixed(1)));
        const tint = (fine) => (i, a) => {
            const x = a.position.getX(i), y = a.position.getY(i), z = a.position.getZ(i), up = a.normal.getY(i), ax = Math.abs(x);
            if ((fine ? ax > 35 : ax < 31) ||   // (the fine and the coarse overlap, or a face between them is lost)
                 Math.abs(x) > 67 || z > 21.6 || y < -1.7 || (y < 1.5 && up > 0.7 && z > -0.7)) return false;
            const bed = core.smoothstep(-0.35, 0.35, noise.n2(x * 0.02 + 5, y * 0.55) * 0.7 + noise.n2(x * 0.05, y * 1.6 + 9) * 0.4), open = 0.3 + 0.7 * a.aBake.getX(i);
            let c = mix([0.6, 0.38, 0.2], [0.82, 0.58, 0.32], bed);
            c = mix(c, [0.46, 0.27, 0.15], 0.35 * Math.max(0, Math.min(1, a.aMark.getX(i)))); c = mix(c, [0.86, 0.64, 0.34], a.aBake.getZ(i) * 0.7);
            const deep = z < -1 && Math.abs(x) < 3.8 && y < 10.6 ? Math.max(0.3, 1 + z / 9) : 0;    // the passage, with a lamp at its end
            return deep ? mix([0.95, 0.5, 0.16], c, deep).map((v) => v * (0.16 + 0.55 * deep)) : c.map((v) => v * open);
        };
        return lib.join([{ g, cell: 0.46, tint: tint(true) }, { g, cell: 1.5, tint: tint(false) }]);
    })()`],
    // Hot-air balloons of our own, for the sky over them. They sway whole (aNeck).
    ...Object.fromEntries([['balloonred', [[0.8, 0.1, 0.06], [1, 0.82, 0.5], [0.95, 0.42, 0.06]]], ['balloonblue', [[0.05, 0.2, 0.55], [1, 0.9, 0.7], [0.9, 0.2, 0.12]]]].map(([k, C]) => [k, ['kit/core.js', `(() => {
        const C = ${JSON.stringify(C)}, pos = [], col = [], idx = [], N = 24;
        const prof = [[0.75, 2.6], [1.5, 4], [2.7, 6], [3.7, 8.2], [4, 10], [3.75, 11.7], [2.9, 13.2], [1.6, 14.1], [0, 14.4]];
        for (let i = 0; i < N; i++) for (let j = 0; j < prof.length - 1; j++) {
            const c = j < 1 || j > 6 ? C[2] : C[i % 4 < 2 ? 0 : 1], n = pos.length / 3;
            [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].forEach(([a, b]) => { const w = a / N * Math.PI * 2; pos.push(Math.cos(w) * prof[b][0], prof[b][1], Math.sin(w) * prof[b][0]); col.push(...c); });
            idx.push(n, n + 2, n + 1, n, n + 3, n + 2);
        }
        const box = (x0, y0, z0, x1, y1, z1, c) => { const g = new T.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), n = pos.length / 3; pos.push(...g.attributes.position.array); for (let i = 0; i < 24; i++) col.push(...c); idx.push(...Array.from(g.index.array, (v) => v + n)); };
        box(-0.6, 0, -0.6, 0.6, 0.9, 0.6, [0.35, 0.19, 0.08]);
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, z]) => box(x * 0.55 - 0.04, 0.9, z * 0.55 - 0.04, x * 0.55 + 0.04, 2.7, z * 0.55 + 0.04, [0.2, 0.14, 0.1]));
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx);
        g.setAttribute('aNeck', new T.BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1));
        return g;
    })()`]])),
    /* The sky whales, nose along +z. Their colour is [shade, how much belly, how
       much eye]: the world's shader mixes the skin from it, and so does this. */
    ...Object.fromEntries([['humpback', [0.075, 0.1, 0.14], [0.95, 0.93, 0.86]], ['bluewhale', [0.16, 0.27, 0.38], [0.5, 0.6, 0.66]], ['dolphin', [0.13, 0.17, 0.23], [0.85, 0.82, 0.76]]].map(([k, top, belly]) => [k, ['parts/after-rain-the-whales-animals.js', `(async () => {
        lib.pod = lib.pod || await lib.open('parts/after-rain-the-whales-animals.js', 'KINDS');
        const g = lib.pod.KINDS.${k === 'bluewhale' ? 'blue' : k}.geo(core.makeRng(3)).geo, C = g.attributes.color.clone(), P = g.attributes.position, top = ${JSON.stringify(top)}, belly = ${JSON.stringify(belly)}, skin = core.makeNoise(5);
        for (let i = 0; i < C.count; i++) {
            const shade = C.getX(i), b = Math.min(1, C.getY(i)), e = C.getZ(i), mark = 1 + 0.5 * skin.n2(P.getZ(i) * 0.9 + 7, Math.atan2(P.getX(i), P.getY(i)) * 1.9) + 0.35 * skin.n2(P.getZ(i) * 2.3, P.getY(i) * 2.6 + P.getX(i));
            C.setXYZ(i, ...[0, 1, 2].map((q) => (e > 0.95 ? 0.01 : (top[q] * mark * (1 - b) + belly[q] * b) * shade)));
        }
        const r = new T.BufferGeometry(); r.setAttribute('position', P); r.setAttribute('color', C); r.setIndex(g.index);
        return r;
    })()`]])),
    /* The finned rockets of Launch Row, and the pad with its mast that one stands
       on. The world prints them in dots, with the red on a plate of its own: here
       the red is painted on. aRig is [which, part]: 1 the ship, 0 the pad, 2 its arms. */
    ...Object.fromEntries([['rocketred', 'needle', 4, [0.86, 0.09, 0.05]], ['rocketblue', 'teardrop', 4, [0.03, 0.24, 0.62]], ['launchpad', 'needle', 4, [0.9, 0.3, 0.04]]].map(([k, fleet, fins, red]) => [k, ['parts/four-colour-launch.js', `(async () => {
        lib.row = lib.row || await lib.open('parts/four-colour-launch.js', 'addShip, addPad');
        const style = m.makeStyle(), G = m.makeGeo(), none = { add() {} }, rng = core.makeRng(9), pad = ${k === 'launchpad'}, red = ${JSON.stringify(red)};
        const V = { fleet: '${fleet}', fins: ${fins}, finPhase: Math.PI / 4, radius: ${fleet === 'needle' ? 6.2 : 7}, low: 0.6, fat: 1, noseAt: 0.82, finSpan: 11, finH: 32, belt1: 0.2, belt2: 0.6, portAt: 0.68, portR: 2.2, bandTurn: 0,
            height: 90, mastOff: 22, mastH: 78, armsAt: [0.3, 0.58, 0.84], armReach: [7.4, 7.4, 6] };
        if (pad) lib.row.addPad(G, style, 0, 0, 0, 1, V, rng); else lib.row.addShip(G, m.makeGeo(), { y: none, c: none }, style, 0, 0, 0, 1, V, rng);
        const g = G.build(), A = g.attributes, keep = [], at = new Map(), n = A.position.count, near = (i, c) => Math.abs(A.color.getX(i) - c.r) + Math.abs(A.color.getY(i) - c.g) + Math.abs(A.color.getZ(i) - c.b) < 0.02;
        const P = [], C = [], ink = style.ink;
        for (let f = 0; f < g.index.count; f += 3) {
            const v = [0, 1, 2].map((q) => g.index.getX(f + q));
            if (v.some((i) => (pad ? ![0, 2].includes(A.aRig.getY(i)) : A.aRig.getY(i) !== 1))) continue;
            v.forEach((i) => {
                if (!at.has(i)) {
                    const y = A.position.getY(i), r = Math.hypot(A.position.getX(i), A.position.getZ(i));
                    let c = near(i, ink.black) ? [0.03, 0.03, 0.035] : near(i, ink.yellow) ? red : near(i, ink.cyan) ? [0.1, 0.5, 0.7] : near(i, ink.orange) ? [0.9, 0.3, 0.05] : pad ? (y < 1 ? [0.5, 0.48, 0.45] : [0.75, 0.16, 0.07]) : [0.82, 0.83, 0.85];
                    at.set(i, P.length / 3); P.push(A.position.getX(i), y, A.position.getZ(i)); C.push(...c);
                }
                keep.push(at.get(i));
            });
        }
        const o = new T.BufferGeometry(); o.setAttribute('position', new T.Float32BufferAttribute(P, 3)); o.setAttribute('color', new T.Float32BufferAttribute(C, 3)); o.setIndex(keep);
        return o;
    })()`]])),

    /* The bakery of the muffins that look back: its tiered cake, its gingerbread
       and its dog, and sweets made here to stand with them. `lib.sugar()` is the
       world's own drawing pen, keeping only points, faces and the baked colour
       (its openness laid in, and the icing's lines all drawn). */
    ...Object.fromEntries([
        // Its cherry is set back and the rosettes left off in front, so there is room to tee off from the top.
        ['bigcake', `const at = m.frame(0, 0, 0), add = S.add;
            S.add = (V, I, C, kind, q) => {
                const mid = [0, 1, 2].map((k) => V.reduce((t, v) => t + v[k], 0) / V.length);
                if (kind === m.MAT.gloss) V = V.map((v) => [v[0], v[1], v[2] - 120]);
                else if (kind === m.MAT.icing && V.length === 54 && mid[1] > 700 && mid[2] > 60) return;
                else if (kind === m.MAT.icing && V.length === 54 && mid[1] > 700) V = V.map((v) => [v[0], v[1] - 6, v[2]]);
                add(V, I, C, kind, q);
            };
            m.cake(S, at, [0, 1], m.COL.drop);`],
        // The low cake the green lies on: 100 across the middle to its edge, 22 high. Whipped cream round the back.
        ['tart', `const T0 = m.frame(0, 0, 0), T = Math.PI * 2, dr = (a) => 7 + 5 * Math.pow(Math.abs(Math.sin(a * 13)), 0.6) + 2 * Math.sin(a * 5);
            m.lathe(S, T0, [[118, -30], [118, -4], [122, -1], [118, 2], [100, 2]], 72, m.MAT.tin, { c: m.COL.flour, insideY: -10 });
            m.lathe(S, T0, [[102, 0], [103, 6], [103, 16], [101, 21], [97, 22]], 96, m.MAT.crumb, { col: (a, k) => (k === 1 || k === 2 ? m.COL.golden : m.COL.pale), insideY: 8 });
            m.lathe(S, T0, [[104.5, 10], [105, 18], [102, 23], [94, 23.4], [92, 21]], 208, m.MAT.icing, { c: m.COL.roofPink, y: (a, k) => (k === 0 ? 6 - dr(a) : 0), insideY: 14 });
            for (let i = 0; i < 40; i++) { const a = (i + 0.5) / 40 * T; m.ball(S, T0, [105 * Math.cos(a), 3.4, 105 * Math.sin(a)], [3.6, 3.6, 3.6], 8, 5, m.MAT.glass, { c: m.COL.drop[i % 5] }); }
            for (let i = 0; i < 15; i++) { const a = (0.04 + 0.92 * i / 14) * Math.PI, x = 97 * Math.cos(a), z = 97 * Math.sin(a);
                m.lathe(S, m.frame(x, 22, z, i), [[6.6, 0], [7.4, 2], [5.6, 4.6], [5.8, 5.6], [3.4, 8], [3.2, 9], [0, 12]], 14, m.MAT.icing, { c: m.COL.icing, r: (b) => 1 + 0.1 * Math.sin(b * 5), insideY: 4 });
                if (i % 2) m.ball(S, m.frame(x, 22, z), [0, 12.6, 0], [3, 2.9, 3], 10, 7, m.MAT.gloss, { c: m.COL.cherry }); }`],
        // Three houses, their fronts to +z: about 60 wide, 80 high.
        ...[['gingerpink', 0.7, 3], ['gingerwhite', 0.5, 8], ['gingerchoc', 0.95, 12]].map(([k, roof, seed]) => [k, `const T0 = m.frame(0, 0, 0), rng = core.makeRng(${seed}), first = [0.6, ${roof}]; let n = 0;
            const W = 56, H = 44, D = 62, R = H + W * 0.55, f = D / 2 + 1, C = m.COL, white = C.icing;
            m.house(S, T0, W, H, D, [0, 1], () => (n < 2 ? first[n++] : rng()));
            const up = () => [0, 0, 1], line = (p, w) => m.pipe(S, p.map((q) => [q[0], q[1], f]), up, w || 2.6, 1.6, null, white);
            // A door with a round top, its frame piped; icing up the gable; a knob; round windows; sweets on it.
            const arch = (w, h, x, y) => { const p = [[x - w, y]]; for (let i = 0; i <= 8; i++) p.push([x - w * Math.cos(i / 8 * Math.PI), y + h + w * Math.sin(i / 8 * Math.PI)]); p.push([x + w, y]); return p; };
            m.prism(S, T0, arch(7.5, 15, 0, 0), D / 2 - 1, D / 2 + 1.8, C.roofChoc, C.gingerDark);
            line(arch(9.4, 15, 0, 0));
            for (const x of [-17, 17]) { const c = []; for (let i = 0; i <= 12; i++) c.push([x + 6.4 * Math.cos(i / 6 * Math.PI), 20 + 6.4 * Math.sin(i / 6 * Math.PI)]); m.prism(S, T0, c.slice(0, 12), D / 2 - 1, D / 2 + 1, C.glass, C.glass, m.MAT.glass); line(c); line([[x - 6, 20], [x + 6, 20]], 1.6); line([[x, 14], [x, 26]], 1.6); }
            for (const s of [-1, 1]) { const p = []; for (let i = 0; i <= 12; i++) { const t = i / 12; p.push([s * (W / 2 - 1 - t * (W / 2 - 3)), H - 2 + t * (R - H - 1) - 2.6 * Math.abs(Math.sin(t * Math.PI * 4))]); } line(p, 3.4); }
            for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.42; m.ball(S, T0, [22 * Math.sin(a), 27 + 22 * Math.cos(a) - 4, f + 1], [2.8, 2.8, 2.2], 9, 6, m.MAT.glass, { c: C.drop[i] }); }
            m.ball(S, T0, [4.6, 11, f + 2], [1.3, 1.3, 1.3], 8, 5, m.MAT.glass, { c: C.drop[1] });
            // Drops along the ridge, a chimney with cream on it, and snow of sugar at the foot.
            for (let i = 0; i < 6; i++) m.gumdrop(S, m.frame(0, R - 0.6, -D / 2 + 6 + i * 10), 3.4, 5.4, C.drop[i % 5]);
            m.slab(S, m.frame(16, H + 2, -12), 9, 26, 9, [C.ginger, C.gingerPale]);
            m.lathe(S, m.frame(16, H + 27, -12), [[7, 0], [7.6, 2], [5, 4.6], [0, 7]], 12, m.MAT.icing, { c: white, insideY: 2 });`]),
        ['gingerman', `let n = 0; m.cookieMan(S, m.frame(0, 0, 0), 1, [0, 1], () => [0.7, 0.1, 0.5, 0.9][n++ % 4], m.COL.drop);`],
        // White, so that a hole can paint each (render-remix → hue).
        ['gumdrop', `m.lathe(S, m.frame(0, 0, 0), [[0.94, 0], [1, 0.2], [0.93, 0.55], [0.72, 0.9], [0.36, 1.1], [0, 1.16]], 18, m.MAT.glass, { col: (a, k) => m.mix([0.62, 0.62, 0.62], [1, 1, 1], k / 5), insideY: 0.5 });`],
        /* A stick of 1 across: the stripe is cut in, not painted, so it stays sharp. */
        ['candycane', `const N = 24, L = 11, B = 2.1, at = (u, a) => {
                const f = Math.min(Math.PI, Math.max(0, (u - L) / B)), end = Math.max(0, u - L - Math.PI * B);
                const c = [B - B * Math.cos(f), Math.min(u, L) + B * Math.sin(f) - end, 0], o = [-Math.cos(f), Math.sin(f)];
                return [c[0] + 0.5 * Math.cos(a) * o[0], c[1] + 0.5 * Math.cos(a) * o[1], 0.5 * Math.sin(a)];
            }, all = L + Math.PI * B + 1.4, M = 44, tw = 1.25;
            for (let i = 0; i < N; i++) {
                const q = i % 8, c = q < 4 ? [0.8, 0.02, 0.04] : q === 5 ? [0.85, 0.12, 0.14] : [0.95, 0.93, 0.9], V = [], I = [];
                for (let j = 0; j <= M; j++) for (const e of [0, 1]) V.push(at(all * j / M, (i + e) / N * Math.PI * 2 + all * j / M * tw));
                for (let j = 0; j < M; j++) { const a = 2 * j; I.push(a, a + 1, a + 3, a, a + 3, a + 2); }
                S.add(V, I, V.map(() => c), 4);
                S.add([at(all, 0), at(all, Math.PI), V[2 * M], V[2 * M + 1]].map((v, k) => (k === 0 ? [2 * B, L - 1.8, 0] : v)), [0, 2, 3], [c, c, c, c], 4);
            }`],
        // A disc of 1 on a stick, its two colours wound out from the middle and cut in as well.
        ...[['lollyred', [0.85, 0.03, 0.08], [1, 0.72, 0.78]], ['lollyblue', [0.05, 0.3, 0.75], [0.98, 0.93, 0.6]], ['lollygreen', [0.12, 0.55, 0.16], [1, 0.95, 0.85]]].map(([k, a, b]) => [k, `const N = 24, K = 14, cy = 3.6, two = [${JSON.stringify(a)}, ${JSON.stringify(b)}];
            m.lathe(S, m.frame(0, 0, 0), [[0.09, 0], [0.09, 2.8]], 8, m.MAT.paper, { c: [0.92, 0.9, 0.86] });
            for (const s of [-1, 1]) for (let i = 0; i < N; i++) {
                const V = [], I = [], c = two[Math.floor(i / 4) % 2].map((x) => x * (i % 4 === 0 ? 0.82 : 1));
                for (let j = 0; j <= K; j++) for (const e of [0, 1]) { const r = j / K, t = (i + e) / N * Math.PI * 2 + s * 3.4 * r; V.push([r * Math.cos(t), cy + r * Math.sin(t), s * 0.17 * Math.sqrt(1.0001 - r ** 6)]); }
                for (let j = 0; j < K; j++) { const q = 2 * j; I.push(q, q + 1, q + 3, q, q + 3, q + 2); }
                S.add(V, I, V.map(() => c), 4, { inside: [0, cy, 0] });
            }`]),
        // One muffin of the tin is a chihuahua, looking out of its paper case.
        ['pupcake', `const T0 = m.frame(0, 0, 0), H = m.HEAD, tilt = -H.look, put = (g, f) => { const sh = lib.pen(); g(sh); sh.V.forEach((v, i) => { const p = f(v); S.V.push(p); S.C.push(sh.C[i]); }); sh.I.forEach((i) => S.I.push(i + S.V.length - sh.V.length)); };
            m.paperCase(S, T0, m.CASES[2], 1);
            put((q) => m.dogNeck(q), (v) => [v[0], v[1] + 20, v[2]]);
            const head = (v) => [v[0], v[1] + 270, v[2] + 20];
            put((q) => m.dogHead(q), head);
            for (const s of [-1, 1]) m.ball(S, T0, head([s * H.eye[0] + 8, H.eye[1] + 9, H.eye[2] + 21]), [6.5, 6.5, 4], 10, 6, m.MAT.gloss, { c: [1, 1, 1] });
            for (const s of [-1, 1]) put((q) => m.dogEar(q), (v) => { const a = s * H.tuck, x = v[0] * Math.cos(a) - v[1] * Math.sin(a), y = v[0] * Math.sin(a) + v[1] * Math.cos(a); return head([s * H.ear[0] + x, H.ear[1] + y, H.ear[2] + v[2]]); });`]
    ].map(([k, how]) => [k, ['parts/muffins-that-look-back.js', `(() => { const S = lib.pen(); ${how}; return lib.sugar(S); })()`]])),
    knight: ['parts/plain-with-two-sides.js', 'm.giantGeometry()'],
    palm: ['kit/flora.js', "m.palmGeometry({ rng: core.makeRng(3), height: 12, detail: 'mid' })"],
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
page.on('console', (q) => console.log(q.text()));
await page.goto('http://127.0.0.1:' + server.address().port + '/');

const out = await page.evaluate(async (LIST) => {
    const S = '/vendor/portals/src/', core = await import(S + 'kit/core.js'), res = {};
    const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
    const T = await import('three');
    const lib = {
        // A part with something it keeps to itself let out of it.
        async open(path, names) {
            const at = location.origin + S + path, src = (await (await fetch(at)).text()).replace(/from '(\.[^']+)'/g, (q, r) => "from '" + new URL(r, at) + "'");
            return import(URL.createObjectURL(new Blob([src + '\nexport { ' + names + ' };'], { type: 'text/javascript' })));
        },
        // A pen for the bakery (parts/muffins-that-look-back.js), and what it drew.
        pen() {
            const S = { V: [], C: [], I: [], add(V, I, C, kind, q = {}) {
                const n = S.V.length, o = q.inside;
                V.forEach((v, i) => { const c = C[i] || C[0], a = q.ao == null ? 1 : typeof q.ao === 'number' ? q.ao : q.ao[i]; S.V.push(v); S.C.push(c.map((x) => x * (0.45 + 0.55 * a))); });
                for (let t = 0; t < I.length; t += 3) {
                    let [a, b, c] = [I[t], I[t + 1], I[t + 2]];
                    const A = new T.Vector3(...V[a]), N = new T.Vector3(...V[b]).sub(A).cross(new T.Vector3(...V[c]).sub(A));
                    if (N.lengthSq() < 1e-12) continue;
                    if (o && N.dot(A.add(new T.Vector3(...V[b])).add(new T.Vector3(...V[c])).divideScalar(3).sub(new T.Vector3(...o))) < 0) [b, c] = [c, b];
                    S.I.push(n + a, n + b, n + c);
                }
            } };
            return S;
        },
        sugar(S) {
            const g = new T.BufferGeometry();
            g.setAttribute('position', new T.Float32BufferAttribute(S.V.flat(), 3)); g.setAttribute('color', new T.Float32BufferAttribute(S.C.flat(), 3)); g.setIndex(S.I);
            return g;
        },
        rng: (name) => core.makeRng(core.hashSeed('hill:' + name + ':7')),
        ctx: (core) => ({ core, seed: 7, yield: async () => {}, noise: core.makeNoise && core.makeNoise(7), quality: { detail: 1 } }),
        /* Parts made one, each lightened: points in the same `cell` become one, and faces that vanish go. A point keeps
           a copy for each way it faces, so an edge stays an edge. `wide` cuts a part off that far either side. `tint(i, attributes)` colours a point, or drops it. */
        join(parts) {
            const pos = [], col = [], idx = [];
            for (const { g, cell, tint, wide = Infinity } of parts) {
                const a = g.attributes, P0 = a.position, N = a.normal, C = a.color, at = new Map(), pt = new Map(), n = g.index ? g.index.count : P0.count;
                const P = { count: P0.count, getX: (i) => Math.max(-wide, Math.min(wide, P0.getX(i))), getY: (i) => P0.getY(i), getZ: (i) => P0.getZ(i) };
                const key = (i) => Math.round(P.getX(i) / cell) + ',' + Math.round(P.getY(i) / cell) + ',' + Math.round(P.getZ(i) / cell);
                for (let i = 0; i < P.count; i++) { const k = key(i), q = at.get(k) || [0, 0, 0, 0]; q[0] += P.getX(i); q[1] += P.getY(i); q[2] += P.getZ(i); q[3]++; at.set(k, q); }
                for (let f = 0; f < n; f += 3) {
                    const v = [0, 1, 2].map((k) => (g.index ? g.index.getX(f + k) : f + k)), t = v.map((i) => tint(i, a));
                    if (!t.every(Boolean) || v.every((i) => Math.abs(P0.getX(i)) >= wide)) continue;
                    const ks = v.map(key);
                    if (ks[0] === ks[1] || ks[1] === ks[2] || ks[0] === ks[2]) continue;
                    v.forEach((i, j) => {
                        const c = C ? [C.getX(i), C.getY(i), C.getZ(i)].map((x, e) => x * t[j][e]) : t[j];
                        const id = ks[j] + '|' + [N.getX(i), N.getY(i), N.getZ(i)].map((x) => Math.round(x * 1.4)) + '|' + c.map((x) => Math.round(x * 6));
                        if (!pt.has(id)) { const q = at.get(ks[j]); pt.set(id, pos.length / 3); pos.push(q[0] / q[3], q[1] / q[3], q[2] / q[3]); col.push(...c); }
                        idx.push(pt.get(id));
                    });
                }
            }
            const g = new T.BufferGeometry();
            g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx);
            return g;
        }
    };
    for (const name in LIST) {
        const m = await import(S + LIST[name][0]);
        const g = await new Function('m', 'core', 'lib', 'T', 'return ' + LIST[name][1])(m, core, lib, T);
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
        if (g.attributes.aNeck && !res[name].l) res[name].n = b64(Uint8Array.from(g.attributes.aNeck.array, (v) => Math.round(v * 255)));
        res[name].tris = ix.length / 3;
        if (lib.said) { console.log(name, JSON.stringify(lib.said)); lib.said = null; }
    }
    return res;
}, LIST);
await browser.close(); server.close();

const head = '/* Written by tools/bake-remix.mjs; do not edit. Models taken from Portals by\n   Ethan Mollick (vendor/portals/), CC BY-NC-SA 4.0. */\nwindow.G3 = window.G3 || {};\n';
await mkdir(join(GAME, 'js/remix'), { recursive: true });
for (const k in out) await writeFile(join(GAME, 'js/remix', k + '.js'), head + 'window.G3.REMIX.' + k + '.data = ' + JSON.stringify(out[k]) + ';\n');
// The list of them, with how far each reaches from its middle: the models themselves are fetched by the hole that wants one.
await writeFile(join(GAME, 'js/remix-data.js'), head + 'window.G3.REMIX = {\n' +
    Object.keys(out).map((k) => '    ' + k + ': ' + JSON.stringify({ s: out[k].s, tris: out[k].tris, runs: !!out[k].l })).join(',\n') + '\n};\n');
for (const k in out) console.log(k, out[k].tris, 'triangles', Math.round(JSON.stringify(out[k]).length / 1024) + ' KB');
