/* The forest floor of a real course among pine and spruce (COURSES), off the
   owner's photos of Sveg, 2026-12-23: between the trees no mower goes, and what grows is
   knee-high berry shrub in swells, heather in drifts where the sun gets in,
   grey lichen and moss on brown needles, half-sunk boulders, and a strip of
   straw where it meets the mown grass. Before this the wood stood on a lawn.

   One grid over the course says where it is and what grows (`gridOf`), and
   three things read it, so they agree at any distance:
   - the turf shader, which paints the floor all the way out (shaders.js,
     turfBiome 2);
   - the carpet: a sheet over the grass that rises with the shrubs, a cell at
     a time round the camera;
   - the sprigs standing in it, nearer still.
   It is a look and no more: the ball lies and rolls as in any rough, and the
   floor sinks out of its way (uClear), so it is always in sight. */
(function (G3) {
    'use strict';

    var DW = G3.draw, P = G3.physics;
    var R = DW.R;

    DW.syncForest = syncForest;
    DW.stepForest = stepForest;
    DW.turfUp = turfUp;
    DW.forestAt = function (x, z) { return R.forest && R.forest.grid ? at(R.forest.grid, x, z, _w)[0] : 0; };

    /* By lodProfile's tier, from the lowest: how far off the carpet and the
       sprigs are drawn. The carpet keeps its shape at every distance. */
    var LOD = [
        { floor: 15, sprigs: 0, stones: [-99, 30] },
        { floor: 25, sprigs: 7, stones: [1, 45] },
        { floor: 36, sprigs: 11, stones: [2, 60] }
    ];
    var FILM = { floor: 64, sprigs: 20, stones: [8, 1e9] };       // the flyover
    /* Whose woods have one, and its look: `heath` is Sveg's, dry pine on sand
       or rock with heather and lichen. `wood` is richer ground under spruce
       and pine, with moss for the lichen, and leaf litter and fern for the
       heather, where broadleaves stand. A course of mostly broadleaf keeps its turf. */
    var COURSES = { sveg: 'heath', loftahammar: 'heath', umea: 'wood', ada: 'wood', mariestad: 'wood', drottningholm: 'wood',
        vidbynas: 'wood', 'vidbynas-north': 'wood', tyreso: 'wood', 'tyreso-back': 'wood' };
    // What the two sheets of each average to, for the turf past the carpet.
    var LOOKS = {
        heath: { a: [0.32, 0.24, 0.22], b: [0.35, 0.36, 0.24], boulders: 0.5 },
        wood: { a: [0.33, 0.25, 0.15], b: [0.24, 0.31, 0.11], boulders: 0.62 }
    };
    var FADE = 0.68;            // it starts to go at this much of that distance
    var BLOCK = 32;                             // of boulders
    var CELL = 6, STEP = 0.25, SPRIG = 0.16;    // a cell, the carpet's mesh, between sprigs
    var KEEP = 60;              // a cell this far off is let go of
    var SLICE = 2.5;            // ms of a frame spent on ground coming near
    var GRID = 0.5, GROVE = 70; // points of the grid, about 500 m²: the least that is a wood
    var EDGE = 0.16;            // of the mask: where the carpet frays out

    function hash(x, z) { var n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return n - Math.floor(n); }
    function noise(x, z) {
        var a = Math.floor(x), b = Math.floor(z), f = x - a, h = z - b;
        f = f * f * (3 - 2 * f); h = h * h * (3 - 2 * h);
        return (hash(a, b) * (1 - f) + hash(a + 1, b) * f) * (1 - h) + (hash(a, b + 1) * (1 - f) + hash(a + 1, b + 1) * f) * h;
    }
    function ease(a, b, v) { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); }
    function rng(s) {
        return function () { s = (s + 0x6d2b79f5) >>> 0; var t = Math.imul(s ^ (s >>> 15), s | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }

    /* ── where it is ────────────────────────────────────────────────────── */

    /* Four numbers a point: how much forest floor, then berry shrub, heather
       and lichen of it (or leaf litter and moss); the rest is needles. Forest is where trees stand
       close, and stops short of everything mown, paved, wet or built. */
    function gridOf(hole, look) {
        var sc = hole.scenery, W = hole.wood ? DW.woodGrid(hole.wood) : null, wood = W && DW.woodFloor(W), x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        sc.trees.forEach(function (t) { x0 = Math.min(x0, t.x); z0 = Math.min(z0, t.z); x1 = Math.max(x1, t.x); z1 = Math.max(z1, t.z); });
        if (W) { x0 = Math.min(x0, 0); z0 = Math.min(z0, 0); x1 = Math.max(x1, W.nx * W.d); z1 = Math.max(z1, W.nz * W.d); }
        x0 = Math.floor(x0 - 4); z0 = Math.floor(z0 - 4);
        var nx = Math.ceil((x1 + 4 - x0) / GRID) + 1, nz = Math.ceil((z1 + 4 - z0) / GRID) + 1;
        var near = new Float32Array(nx * nz), leafy = new Float32Array(nx * nz), rgba = new Uint8Array(nx * nz * 4), i, j;
        function round(x, z, r, fn) {
            for (var b = Math.max(0, Math.ceil((z - r - z0) / GRID)); b < nz && z0 + b * GRID <= z + r; b++) {
                for (var a = Math.max(0, Math.ceil((x - r - x0) / GRID)); a < nx && x0 + a * GRID <= x + r; a++) {
                    var d = Math.hypot(x0 + a * GRID - x, z0 + b * GRID - z);
                    if (d < r) fn(b * nx + a, d);
                }
            }
        }
        sc.trees.forEach(function (t) {
            round(t.x + t.w / 2, t.z + t.d / 2, 3.2, function (n, d) { var k = 1 - d * d / 10.24; near[n] += k * k; if (!t.pine && !t.fir && !t.spruce) leafy[n] += k * k; });
        });
        // The wood off play, whose trees nobody can hit are not in the list (render-trees.js, innerWoods).
        // Its cells are bigger than this grid's, so it is read between them, with the corners rounded off.
        if (W) {
            var soft = DW.soften(wood, W.nx, W.nz);
            for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) {
                var wx = (x0 + i * GRID) / W.d - 0.5, wz = (z0 + j * GRID) / W.d - 0.5, wa = Math.floor(wx), wb = Math.floor(wz);
                if (wa < -1 || wb < -1 || wa >= W.nx || wb >= W.nz) continue;
                wx -= wa; wz -= wb;
                var a0 = Math.max(0, wa), a1 = Math.min(W.nx - 1, wa + 1), b0 = Math.max(0, wb) * W.nx, b1 = Math.min(W.nz - 1, wb + 1) * W.nx;
                near[j * nx + i] += 1.3 * ease(64, 191, (soft[b0 + a0] * (1 - wx) + soft[b0 + a1] * wx) * (1 - wz) + (soft[b1 + a0] * (1 - wx) + soft[b1 + a1] * wx) * wz);
            }
        }
        // Greens, tees and bunkers, with their aprons.
        hole.pads.forEach(function (p) {
            if (p.kind === 'rough' || p.fairwayPaint || !p.inlay && p.w > 12) return;
            var r = p.r || Math.max(p.w, p.d) / 2, room = p.kind === 'sand' ? 0.5 : 1.1;
            round(p.x + p.w / 2, p.z + p.d / 2, r + room + 0.8, function (n, d) { near[n] *= ease(r + room - 0.4, r + room + 0.8, d); });
        });
        (sc.houses || []).forEach(function (q) { round(q[0], q[1], q[2] * 0.6 + 1, function (n) { near[n] = 0; }); });
        var E = DW.fwyEdge.tex && DW.fwyEdge.tex.image, box = DW.fwyEdge.box;
        // The fairway's ramp and the paving, off the same sheet the turf is painted by.
        function edge(x, z, c) {
            var a = Math.floor((x - box[0]) * box[2] * E.width), b = Math.floor((z - box[1]) * box[3] * E.height);
            return a < 0 || b < 0 || a >= E.width || b >= E.height ? 0 : E.data[(b * E.width + a) * 4 + c];
        }
        /* The mean of `f` over the ground a point stands for, `r` to each side.
           The mower's cut is narrower than one step of this grid: asked at the
           point alone it was all or nothing, and the edge of every wood along
           a fairway came out as a staircase. */
        function mean(x, z, r, f) {
            var sum = 0, a, b;
            for (b = -2; b <= 2; b++) for (a = -2; a <= 2; a++) sum += f(x + a * r / 2, z + b * r / 2);
            return sum / 25;
        }
        var mask = new Float32Array(nx * nz), n, m, x, z;
        for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) {
            n = j * nx + i; x = x0 + i * GRID; z = z0 + j * GRID;
            if (near[n] < 0.3) continue;
            m = ease(0.6, 1.1, near[n] + (noise(x * 0.45, z * 0.45) - 0.5) * 0.7);
            // Closer to the cut where the wood is thick: a lane between pines has no first cut.
            var k = ease(1.1, 2.4, near[n]);
            if (E && m > 0) m *= mean(x, z, GRID * 0.8, function (a, b) { return 1 - ease(4 + k * 36, 24 + k * 76, edge(a, b, 0)); });
            mask[n] = m;
        }
        // Over a couple of steps, not one, so the line between its points curves.
        mask = DW.soften(mask, nx, nz);
        for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) {
            n = j * nx + i; x = x0 + i * GRID; z = z0 + j * GRID;
            m = Math.max(0, Math.min(1, (mask[n] - 0.2) / 0.65));
            if (m > 0 && E) m *= 1 - ease(0.02, 0.3, mean(x, z, 0.5, function (a, b) { return edge(a, b, 2) ? 1 : 0; }));
            // `waterAt` answers for the whole box round a lake: the shore is where the ground meets its level.
            var wet = m > 0 && P.waterAt(hole, x, z), dry = wet && P.surfaceTop(hole, x, z);
            if (wet) m *= dry ? ease(0.04, 0.14, dry.y - wet.y) : 0;
            if (m <= 0) continue;
            var sun = 1 - ease(1.5, 3.4, near[n]);
            var heath = ease(0.66, 0.76, noise(x * 0.16 + 40, z * 0.16 + 7) + (noise(x * 0.8, z * 0.8 + 9) - 0.5) * 0.34 + sun * 0.1 - 0.04);
            var berry = ease(0.26, 0.46, noise(x * 0.17 + 3, z * 0.17 + 21) * 0.62 + noise(x * 0.62 + 8, z * 0.62) * 0.38);
            var pale = 0.8 * ease(0.5, 0.74, noise(x * 0.42 + 60, z * 0.42 + 5) * 0.45 + noise(x * 0.95, z * 0.95 + 30) * 0.55);
            if (look === 'wood') {
                // Leaves lie where broadleaves stand, and fewer berries grow there.
                var broad = near[n] > 0 ? leafy[n] / near[n] : 0;
                heath = ease(0.52, 0.8, broad * 0.8 + (noise(x * 0.42 + 40, z * 0.42 + 7) - 0.5) * 1.1);
                pale = ease(0.36, 0.56, noise(x * 0.36 + 60, z * 0.36 + 5) * 0.6 + noise(x * 1.1, z * 1.1 + 30) * 0.4);
            }
            berry *= 1 - heath; pale *= 1 - Math.max(heath, berry * 0.85);
            rgba[n * 4] = Math.round(m * 255); rgba[n * 4 + 1] = Math.round(berry * 255);
            rgba[n * 4 + 2] = Math.round(heath * 255); rgba[n * 4 + 3] = Math.round(pale * 255);
        }
        // A handful of trees on mown ground is no forest: the mower goes round them.
        var seen = new Uint8Array(nx * nz), patch = [], step = [1, -1, nx, -nx], q;
        for (n = 0; n < nx * nz; n++) {
            if (seen[n] || rgba[n * 4] < 40) continue;
            patch.length = 0; patch.push(n); seen[n] = 1;
            for (i = 0; i < patch.length; i++) for (j = 0; j < 4; j++) {
                q = patch[i] + step[j];
                if (q >= 0 && q < nx * nz && !seen[q] && rgba[q * 4] >= 40) { seen[q] = 1; patch.push(q); }
            }
            if (patch.length < GROVE) patch.forEach(function (c) { rgba[c * 4] = 0; });
        }
        var tex = new THREE.DataTexture(rgba, nx, nz, THREE.RGBAFormat);
        tex.minFilter = tex.magFilter = THREE.LinearFilter;
        tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        return { x0: x0, z0: z0, d: GRID, nx: nx, nz: nz, v: rgba, tex: tex,
            box: [x0 - GRID / 2, z0 - GRID / 2, 1 / (nx * GRID), 1 / (nz * GRID)] };
    }
    // The grid between its points, into `o`: mask, berry, heather, lichen, 0 to 1.
    function at(g, x, z, o) {
        var u = (x - g.x0) / GRID, v = (z - g.z0) / GRID, a = Math.floor(u), b = Math.floor(v), c;
        if (a < 0 || b < 0 || a >= g.nx - 1 || b >= g.nz - 1) { o[0] = o[1] = o[2] = o[3] = 0; return o; }
        u -= a; v -= b;
        var n = (b * g.nx + a) * 4, m = n + g.nx * 4;
        for (c = 0; c < 4; c++) o[c] = ((g.v[n + c] * (1 - u) + g.v[n + 4 + c] * u) * (1 - v) + (g.v[m + c] * (1 - u) + g.v[m + 4 + c] * u) * v) / 255;
        return o;
    }
    /* How far down the lawn is at a mask of `m`, 0 to 1: the turf's own shader
       does the same (FOREST_SINK). The floor used to lie on the tips of the
       rough, 23 cm up: its edge hovered over the fairway and the golfer stood
       in it to the ankles (the owner on Sveg 3: "it floats above the real ground"). */
    function sunk(m) { var S = G3.shaders.FOREST_SINK; return ease(S.from, S.to, m); }
    var _u = [0, 0, 0, 0];
    // The tips of the grass over the ground at a point, for what is laid on them (render-roots.js).
    function turfUp(x, z, height) {
        var F = R.forest;
        // The leaves under a made-up course's trees (render-grass.js, leafBed).
        if (R.leafBed) height *= 1 - G3.shaders.BED_SINK.k * ease(G3.shaders.BED_SINK.from, G3.shaders.BED_SINK.to, R.leafBed(x, z));
        return F && F.on && F.grid ? height * (1 - G3.shaders.FOREST_SINK.k * sunk(at(F.grid, x, z, _u)[0])) : height;
    }
    // How high the shrubs stand over the grass at a point, `w` its grid.
    function rise(w, x, z) {
        var n = noise(x * 1.35 + 5, z * 1.35 + 11), big = noise(x * 0.5 + 70, z * 0.5 + 2);
        return ease(0.2, 0.7, w[0]) * (0.004 + big * 0.02 + w[1] * (0.012 + 0.05 * n) + w[2] * (0.016 + 0.04 * n));
    }

    /* ── what it is painted with ────────────────────────────────────────── */

    function tone(c, d) { return 'rgb(' + c.map(function (v) { return Math.max(0, Math.min(255, Math.round(v * d))); }).join(',') + ')'; }
    // A square sheet that repeats: `draw(put, rnd, S)`, `put` drawing over the seams.
    function carpetTex(S, base, seed, draw) {
        var cv = document.createElement('canvas'), rnd = rng(seed);
        cv.width = cv.height = S;
        var g = G3.paper(cv);
        g.lineCap = 'round';
        g.fillStyle = tone(base, 1); g.fillRect(0, 0, S, S);
        draw(g, function (r, fn) {
            var x = rnd() * S, y = rnd() * S, a, b;
            for (a = -1; a <= 1; a++) for (b = -1; b <= 1; b++) {
                var px = x + a * S, py = y + b * S;
                if (px < -r || py < -r || px > S + r || py > S + r) continue;
                g.save(); g.translate(px, py); fn(); g.restore();
            }
        }, rnd);
        var t = G3.paperTex(cv);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 4;
        return t;
    }
    function leaves(g, put, rnd, n, cols, len, dark) {
        for (var i = 0; i < n; i++) {
            var up = i / n, c = tone(cols[Math.floor(rnd() * cols.length)], dark + (1.12 - dark) * up + (rnd() - 0.5) * 0.2), a = rnd() * 6.283, l = len * (0.7 + rnd() * 0.6), w = l * (0.27 + rnd() * 0.1);
            put(l, function () {
                g.rotate(a);
                g.fillStyle = 'rgba(12,16,6,0.32)'; g.beginPath(); g.ellipse(1, 1.6, l / 2, w, 0, 0, 6.3); g.fill();
                g.fillStyle = c; g.beginPath(); g.ellipse(0, 0, l / 2, w, 0, 0, 6.3); g.fill();
            });
        }
    }
    function strokes(g, put, rnd, n, cols, len, wide) {
        for (var i = 0; i < n; i++) {
            var a = rnd() * 6.283, l = len * (0.5 + rnd()), c = tone(cols[Math.floor(rnd() * cols.length)], 0.7 + rnd() * 0.5), w = wide * (0.6 + rnd() * 0.7), k = (rnd() - 0.5) * l * 0.3;
            put(l, function () {
                g.rotate(a); g.strokeStyle = c; g.lineWidth = w;
                g.beginPath(); g.moveTo(-l / 2, 0); g.quadraticCurveTo(0, k, l / 2, 0); g.stroke();
            });
        }
    }
    function dabs(g, put, rnd, n, cols, size, alpha) {
        for (var i = 0; i < n; i++) {
            var c = tone(cols[Math.floor(rnd() * cols.length)], 0.8 + rnd() * 0.4), r = size * (0.4 + rnd()), q = 0.5 + rnd() * 0.5, a = rnd() * 3.1;
            put(r, function () { g.globalAlpha = alpha; g.rotate(a); g.fillStyle = c; g.beginPath(); g.ellipse(0, 0, r, r * q, 0, 0, 6.3); g.fill(); });
        }
    }
    var BERRY = [[88, 114, 46], [74, 102, 42], [104, 126, 54], [66, 92, 40], [116, 130, 60]];
    var _tex = {}, _needles = null, _berry = null;
    function textures(look) {
        if (_tex[look]) return _tex[look];
        var T = _tex[look] = {}, heath = look === 'heath';
        T.needles = _needles = _needles || carpetTex(512, [84, 62, 42], 5, function (g, put, rnd) {
            dabs(g, put, rnd, 90, [[62, 46, 32], [106, 80, 52], [70, 74, 36]], 34, 0.35);
            strokes(g, put, rnd, 11000, [[126, 90, 56], [92, 64, 42], [148, 112, 70], [66, 46, 32], [112, 74, 44]], 8, 0.9);
            leaves(g, put, rnd, 150, [[70, 80, 34], [104, 58, 34], [96, 84, 46]], 7, 0.6);
            strokes(g, put, rnd, 22, [[96, 82, 68], [76, 60, 46]], 46, 1.8);
            for (var i = 0; i < 30; i++) put(9, function () {       // cones
                g.fillStyle = 'rgb(48,34,24)'; g.beginPath(); g.ellipse(0, 0, 4.6, 3.4, 0.6, 0, 6.3); g.fill();
                g.fillStyle = 'rgb(116,86,58)'; g.beginPath(); g.ellipse(-0.6, -0.9, 2.6, 1.7, 0.6, 0, 6.3); g.fill();
            });
        });
        T.berry = _berry = _berry || carpetTex(1024, [30, 33, 16], 9, function (g, put, rnd) {
            /* Shoot by shoot, seen from above: small leaves in a loose round, pale
               at the tip and dark in under, with twigs and shade between one
               shoot and the next. The sheet is 2.3 m across, so a leaf of 2 cm
               is nine points: at three times that it was confetti, a leaf as
               large as the ball. */
            strokes(g, put, rnd, 2600, [[74, 58, 38], [54, 58, 28], [92, 66, 44]], 30, 1.4);
            for (var i = 0; i < 2100; i++) {
                var up = i / 2100, r = 17 + rnd() * 17, n = 9 + Math.floor(rnd() * 7), hue = BERRY[Math.floor(rnd() * BERRY.length)], lit = 0.52 + 0.58 * up + (rnd() - 0.5) * 0.22, red = rnd() < 0.02, q = [], k;
                for (k = 0; k < n; k++) q.push([rnd() * 6.283, Math.sqrt(1 - k / n) * r, 7 + rnd() * 4.5, rnd()]);
                put(r + 12, function () {
                    // The whole shoot's shade in one go, then its leaves.
                    g.fillStyle = 'rgba(14,20,7,0.2)'; g.beginPath(); g.arc(1, 2.5, r * 0.92, 0, 6.3); g.fill();
                    for (k = 0; k < n; k++) {
                        var v = q[k], c = lit * (0.68 + 0.5 * k / n + (v[3] - 0.5) * 0.24);
                        g.fillStyle = tone(red ? [126, 72, 44] : hue, c); g.beginPath();
                        g.ellipse(Math.cos(v[0]) * v[1], Math.sin(v[0]) * v[1], v[2] / 2, v[2] * 0.3, v[0] + (v[3] - 0.5) * 1.6, 0, 6.3); g.fill();
                    }
                });
            }
            dabs(g, put, rnd, 70, [[134, 34, 28]], 2.6, 1);
        });
        T.a = heath ? carpetTex(512, [36, 32, 20], 13, function (g, put, rnd) {
            strokes(g, put, rnd, 3000, [[72, 82, 42], [92, 92, 54], [70, 54, 40]], 14, 1.5);
            leaves(g, put, rnd, 9000, [[116, 62, 96], [98, 52, 84], [128, 76, 108], [66, 70, 32], [74, 58, 40], [56, 64, 28]], 6, 0.6);
        }) : carpetTex(512, [62, 44, 28], 23, function (g, put, rnd) {
            // Last year's birch and aspen leaves, with some green coming through.
            strokes(g, put, rnd, 1500, [[88, 64, 42], [60, 42, 28], [112, 86, 56]], 12, 1.1);
            leaves(g, put, rnd, 6200, [[110, 80, 48], [96, 68, 42], [122, 92, 56], [82, 58, 38], [102, 84, 56]], 8, 0.66);
            leaves(g, put, rnd, 1100, [[74, 94, 38], [86, 106, 44]], 8, 0.72);
            strokes(g, put, rnd, 14, [[96, 82, 68], [76, 60, 46]], 50, 1.8);
        });
        T.b = heath ? carpetTex(256, [66, 64, 38], 17, function (g, put, rnd) {
            dabs(g, put, rnd, 120, [[76, 90, 36], [64, 78, 30]], 16, 0.6);
            dabs(g, put, rnd, 200, [[104, 110, 82], [92, 100, 70]], 7, 0.55);
            dabs(g, put, rnd, 1900, [[132, 138, 112], [116, 122, 96], [78, 84, 52], [70, 60, 40]], 2.2, 0.8);
            strokes(g, put, rnd, 160, [[120, 86, 54]], 12, 1.1);
        }) : carpetTex(1024, [48, 64, 20], 19, function (g, put, rnd) {
            /* Feather moss in cushions, a hand across, light on top and dark
               between. The sheet is 2.6 m, so a frond of 2 cm is eight points:
               drawn at three times that they were worms round the ball. */
            for (var i = 0; i < 520; i++) {
                var r = 22 + rnd() * 52, q = 0.6 + rnd() * 0.35, a = rnd() * 3.1, c = [[78, 104, 32], [66, 92, 28], [94, 112, 42], [84, 98, 38]][i % 4], k = 0.82 + 0.34 * rnd();
                put(r + 6, function () {
                    g.rotate(a);
                    var f = g.createRadialGradient(-r * 0.15, -r * 0.2, r * 0.1, 0, 0, r);
                    f.addColorStop(0, tone(c, 1.1 * k).replace('rgb', 'rgba').replace(')', ',0.6)')); f.addColorStop(0.65, tone(c, 0.9 * k).replace('rgb', 'rgba').replace(')', ',0.5)')); f.addColorStop(1, tone(c, 0.62).replace('rgb', 'rgba').replace(')', ',0)'));
                    g.fillStyle = f; g.scale(1, q); g.beginPath(); g.arc(0, 0, r, 0, 6.3); g.fill();
                });
            }
            strokes(g, put, rnd, 20000, [[94, 124, 40], [68, 94, 28], [120, 144, 56], [38, 52, 18], [106, 114, 50]], 9, 1.4);
            strokes(g, put, rnd, 1100, [[120, 88, 56], [92, 66, 44]], 13, 1);
            leaves(g, put, rnd, 60, [[104, 72, 40], [122, 94, 52]], 13, 0.6);
        });
        // Side on, on nothing: berry shrub, heather, dry grass, a young pine.
        var cv = document.createElement('canvas'), S = 256, g = null, rnd = rng(29), i, k;
        cv.width = S * 4; cv.height = S;
        g = G3.paper(cv); g.lineCap = 'round';
        function tile(n, draw) { g.save(); g.beginPath(); g.rect(n * S + 3, 0, S - 6, S); g.clip(); g.translate(n * S + S / 2, S); draw(); g.restore(); }
        function stem(x, y, x2, y2, w, c) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, (y + y2) / 2, x2, y2); g.stroke(); }
        function leaf(x, y, l, c) { g.save(); g.translate(x, y); g.rotate(rnd() * 6.283); g.fillStyle = c; g.beginPath(); g.ellipse(0, 0, l / 2, l * 0.29, 0, 0, 6.3); g.fill(); g.restore(); }
        tile(0, function () {
            for (i = 0; i < 34; i++) {
                var x = (rnd() - 0.5) * 150, tx = x * 1.45 + (rnd() - 0.5) * 24, ty = -90 - rnd() * 140 + Math.abs(x) * 0.7, hue = BERRY[i % 5];
                stem(x * 0.7, 0, tx, ty, 2, 'rgb(74,62,34)');
                for (k = 0; k < 34; k++) { var t = 0.12 + k / 34 * 0.9; leaf(x * 0.7 + (tx - x * 0.7) * t * t + (rnd() - 0.5) * 26, ty * t + (rnd() - 0.5) * 12, 8.5 + rnd() * 4, tone(hue, 0.5 + t * 0.55 + (rnd() - 0.5) * 0.3)); }
            }
        });
        if (!heath) tile(1, function () {
            // Fern: a few arching fronds.
            for (i = 0; i < 7; i++) {
                var way = (i - 3) / 3, fx = way * 104, fy = -205 + Math.abs(way) * 95;
                stem(0, 0, fx, fy, 3, 'rgb(84,104,40)');
                for (k = 2; k < 17; k++) {
                    var f = k / 17, bx = fx * f * f, by = fy * (1 - (1 - f) * (1 - f)), len = 30 * Math.sin(f * 2.9) + 4;
                    for (var e = -1; e <= 1; e += 2) stem(bx, by, bx + e * len * 0.8, by - len * 0.25 + Math.abs(way) * 8, 5 - f * 2, tone([[86, 122, 42], [104, 138, 52], [72, 104, 36]][(i + k) % 3], 0.7 + f * 0.45));
                }
            }
        });
        else tile(1, function () {
            for (i = 0; i < 26; i++) {
                var x = (rnd() - 0.5) * 120, tx = x * 1.7 + (rnd() - 0.5) * 18, ty = -130 - rnd() * 108 + Math.abs(x) * 0.6;
                stem(x * 0.6, 0, tx, ty, 2.6, 'rgb(78,70,44)');
                for (k = 0; k < 24; k++) {
                    var t = 0.12 + k / 24 * 0.9, pink = t > 0.45 && rnd() < 0.85;
                    leaf(x * 0.6 + (tx - x * 0.6) * t * t + (rnd() - 0.5) * 9, ty * t, pink ? 9 : 8, pink ? tone([[132, 70, 112], [112, 56, 98], [146, 88, 126]][k % 3], 0.8 + rnd() * 0.35) : tone([82, 94, 46], 0.7 + rnd() * 0.5));
                }
            }
        });
        tile(2, function () {
            for (i = 0; i < 46; i++) {
                var x = (rnd() - 0.5) * 60;
                stem(x, 0, x * 2.6 + (rnd() - 0.5) * 50, -80 - rnd() * 165, 2.2 + rnd() * 1.4, tone([[186, 160, 100], [160, 134, 80], [204, 180, 124], [132, 128, 66]][i % 4], 0.8 + rnd() * 0.3));
            }
        });
        tile(3, function () {
            stem(0, 0, 3, -240, 7, 'rgb(104,78,52)');
            for (i = 0; i < 6; i++) for (var s = -1; s <= 1; s += 2) {
                var y = -40 - i * 34, l = 108 - i * 15;
                stem(0, y, s * l, y - 34, 4, 'rgb(98,80,48)');
                for (k = 0; k < 34; k++) { var q = 0.2 + rnd() * 0.85; stem(s * l * q, y - 34 * q * q, s * l * q + (rnd() - 0.5) * 30, y - 34 * q * q - 8 - rnd() * 20, 2.6, tone([[74, 104, 48], [92, 122, 58], [58, 88, 44]][k % 3], 0.8 + rnd() * 0.4)); }
            }
            for (k = 0; k < 40; k++) stem(2, -205, 2 + (rnd() - 0.5) * 44, -218 - rnd() * 34, 2.6, tone([98, 128, 62], 0.8 + rnd() * 0.4));
        });
        T.sprigs = G3.paperTex(cv);
        T.sprigs.anisotropy = 2;
        return T;
    }

    /* ── the two materials ──────────────────────────────────────────────── */

    var CLEAR = 'uniform vec2 uBand;\nuniform vec4 uClear;\nuniform vec4 turfNest;\nuniform vec4 turfSight;\n';
    // `turfNest` and `turfSight` are the grass's own (shaders.js): the ball, and the eye's line to it.
    function uniforms() { return { turfNest: R.nest, turfSight: R.sight, uBand: { value: new THREE.Vector2(1, 2) }, uClear: { value: new THREE.Vector4(1e6, 1e6, 1e6, 1e6) } }; }
    // `aFloor`: mask, berry, heather, lichen. `aRise`: how much of the height is shrub, which lies down round the ball and the golfer.
    function carpet(T) {
        /* Seen from below as well: it lies a hand over the ground, and with the eye
           under a crest the sight line goes in beneath its edge. One-sided, that
           was a dark slot with the trees behind showing through. */
        var m = new THREE.MeshLambertMaterial({ map: T.needles, vertexColors: true, side: THREE.DoubleSide }), u = m.userData.u = uniforms();
        u.uBerry = { value: T.berry }; u.uA = { value: T.a }; u.uB = { value: T.b };
        u.uRim = { value: new THREE.Color() };
        m.onBeforeCompile = function (sh) {
            Object.keys(u).forEach(function (k) { sh.uniforms[k] = u[k]; });
            sh.vertexShader = '#undef DOUBLE_SIDED\n' + sh.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec4 aFloor;\nattribute float aRise;\n' + CLEAR + 'varying vec4 vFloor;\nvarying vec4 vOff;\nvarying float vFar;\nvarying vec3 vLie;')
                .replace('#include <begin_vertex>', ['#include <begin_vertex>',
                    'vFloor = aFloor;',
                    'vOff = position.xzxz - uClear;',
                    'transformed.y -= aRise * (1.0 - smoothstep(0.16, 0.5, length(vOff.xy)) * smoothstep(0.3, 0.8, length(vOff.zw)));',
                    'vLie = transformed;'].join('\n'))
                .replace('#include <project_vertex>', '#include <project_vertex>\nvFar = smoothstep(uBand.x, uBand.y, length(mvPosition.xyz));');
            sh.fragmentShader = '#undef DOUBLE_SIDED\n' + sh.fragmentShader
                .replace('#include <common>', '#include <common>\nuniform vec3 uRim;\nuniform sampler2D uBerry;\nuniform sampler2D uA;\nuniform sampler2D uB;\nuniform vec4 turfNest;\nuniform vec4 turfSight;\nvarying vec3 vLie;\nvarying vec4 vFloor;\nvarying vec4 vOff;\nvarying float vFar;')
                .replace('#include <map_fragment>', [
                    'vec3 fNeed = texture2D(map, vUv * 1.8).rgb;',
                    'vec3 fBerry = texture2D(uBerry, vUv * 1.9).rgb;',
                    'vec3 fHeath = texture2D(uA, vUv * 2.1).rgb;',
                    'vec3 fPale = texture2D(uB, vUv * 1.7).rgb;',
                    'float nL = dot(fNeed, vec3(0.6));',
                    // Again at a third of the size: the big sheet's needles are a hand long, and at the edge each was a chip of straw.
                    'float nF = dot(texture2D(map, vUv * 3.1 + 0.37).rgb, vec3(0.6));',
                    'fNeed *= 0.45 + 0.55 * nF / 0.45;',
                    // Leaf by leaf: what stands proud in its own sheet comes first.
                    'float kB = smoothstep(0.36, 0.60, vFloor.y + dot(fBerry, vec3(0.45)) - 0.38);',
                    'float kH = smoothstep(0.36, 0.60, vFloor.z + dot(fHeath, vec3(0.30)) - 0.32);',
                    'float kP = smoothstep(0.40, 0.62, vFloor.w + dot(fPale, vec3(0.30)) - 0.40);',
                    'vec3 fCol = mix(mix(mix(fNeed, fPale, kP), fBerry, kB), fHeath, kH);',
                    // Dry unmown grass along the edge.
                    'float kS = (1.0 - smoothstep(0.30, 0.72, vFloor.x + (nF - 0.45) * 0.6)) * (0.35 + 0.65 * smoothstep(0.35, 0.7, 0.5 + 0.5 * sin(vLie.x * 1.9 + 2.0 * sin(vLie.z * 1.1)) * sin(vLie.z * 1.7 + 1.6 * sin(vLie.x * 0.9))));',
                    'fCol = mix(fCol, fNeed * vec3(1.35, 1.62, 1.25), kS * 0.85);',
                    'float fray = vFloor.x + (nF - 0.45) * 0.8 + (fBerry.g - 0.3) * 0.22;',
                    // The first of it is still green grass: pale straw to the very edge lay on the lawn in chips.
                    'fCol = mix(uRim * vec3(0.38, 0.47, 0.34) * (0.55 + 0.6 * nF / 0.45), fCol, smoothstep(0.16, 0.52, vFloor.x + (nF - 0.45) * 0.22));',
                    'float ball = length(vOff.xy);',
                    'if (fray < ' + EDGE.toFixed(2) + ' || vFar + (nL + fBerry.g - 0.75) * 0.7 * step(0.001, vFar) > 0.97 || turfSight.w <= 0.0 && ball < 0.006 + nL * 0.012 + fBerry.g * 0.036) discard;',
                    // Open along the eye's line to the ball, or the near rim of its clearing hides it.
                    'if (turfSight.w > 0.0 && turfNest.w > 0.0) {',
                    // The ball's own outline and a ragged leaf more: a band as wide as the grass's sight line left a box of bare ground round it.
                    '  float sR = turfSight.w / 3.0;',
                    '  vec3 sB = turfNest.xyz + vec3(0.0, sR, 0.0), sab = turfSight.xyz - sB, sP = vLie - sB;',
                    '  float st = dot(sP, sab) / max(dot(sab, sab), 1e-4);',
                    '  if (st > 0.0 && length(sP - sab * st) < sR * (1.0 - st) * (0.95 + nL * 0.35 + fBerry.g * 0.9)) discard;',
                    '}',
                    'diffuseColor.rgb *= fCol;'].join('\n'));
            DW.leafLight(sh);
        };
        m.customProgramCacheKey = function () { return 'forest-carpet6'; };
        return m;
    }
    // One clump: three cards crossed. `aSeat`: x, y, z, height. `aLook`: turn, tile, shade, width.
    function sprigs(T) {
        var m = new THREE.MeshLambertMaterial({ map: T.sprigs, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide }), u = m.userData.u = uniforms();
        m.onBeforeCompile = function (sh) {
            Object.keys(u).forEach(function (k) { sh.uniforms[k] = u[k]; });
            sh.vertexShader = '#undef DOUBLE_SIDED\n' + sh.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec4 aSeat;\nattribute vec4 aLook;\n' + CLEAR + 'varying float vShade;')
                .replace('#include <uv_vertex>', 'vUv = vec2((uv.x + aLook.y) * 0.25, uv.y);')
                .replace('#include <begin_vertex>', [
                    'vec4 sOff = aSeat.xzxz - uClear;',
                    'float sUp = smoothstep(0.20, 0.55, length(sOff.xy)) * smoothstep(0.16, 0.34, length(sOff.zw));',
                    // None between the eye and the ball.
                    'if (turfSight.w > 0.0 && turfNest.w > 0.0) {',
                    '  vec2 sab = turfSight.xz - turfNest.xz;',
                    '  float st = clamp(dot(aSeat.xz - turfNest.xz, sab) / max(dot(sab, sab), 1e-4), 0.0, 1.0);',
                    '  sUp *= smoothstep(0.05, 0.22, length(aSeat.xz - turfNest.xz - sab * st));',
                    '}',
                    // The small ones go first, the big ones last (`thin`).
                    'sUp *= 1.0 - smoothstep(uBand.x, uBand.y, length((viewMatrix * vec4(aSeat.xyz, 1.0)).xyz) / (0.45 + 0.55 * clamp((aLook.z - 0.82) / 0.36, 0.0, 1.0)));',
                    'float sC = cos(aLook.x), sS = sin(aLook.x);',
                    'vec3 transformed = vec3(position.x * sC + position.z * sS, 0.0, position.z * sC - position.x * sS) * aLook.w * sUp;',
                    'transformed.y = position.y * aSeat.w * sUp - 0.004;',
                    'transformed += aSeat.xyz;',
                    'vShade = aLook.z * mix(0.55, 1.12, position.y);'].join('\n'));
            sh.fragmentShader = '#undef DOUBLE_SIDED\n' + sh.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying float vShade;')
                .replace('#include <map_fragment>', ['#include <map_fragment>', 'diffuseColor.rgb *= vShade;',
                    // Small, a tile's stems run together into a solid box: a ragged mound instead.
                    'float sU = fract(vUv.x * 4.0), sTop = 0.12 + 3.2 * sU * (1.0 - sU) + 0.16 * sin(sU * 37.0 + vShade * 90.0);',
                    'diffuseColor.a *= 1.0 - smoothstep(0.012, 0.045, fwidth(vUv.y)) * smoothstep(sTop - 0.12, sTop + 0.05, vUv.y);'].join('\n'));
            DW.leafLight(sh);
        };
        m.customProgramCacheKey = function () { return 'forest-sprigs2'; };
        return m;
    }
    function clump() {
        var p = [], uv = [], n = [], idx = [], k;
        for (k = 0; k < 3; k++) {
            var a = k * 1.0472, c = Math.cos(a) / 2, s = Math.sin(a) / 2, b = k * 4;
            // Leaning out a little, so the clump is open from above.
            p.push(-c, 0, -s, c, 0, s, c - s * 0.3, 1, s + c * 0.3, -c - s * 0.3, 1, -s + c * 0.3);
            uv.push(0, 0, 1, 0, 1, 1, 0, 1);
            for (var i = 0; i < 4; i++) n.push(0, 1, 0);
            idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
        }
        return { p: new THREE.Float32BufferAttribute(p, 3), uv: new THREE.Float32BufferAttribute(uv, 2), n: new THREE.Float32BufferAttribute(n, 3), idx: idx };
    }

    /* ── a cell at a time ───────────────────────────────────────────────── */

    function carpetMesh(F, a) {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(a.p, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(a.n, 3));
        g.setAttribute('color', new THREE.BufferAttribute(a.c, 3));
        g.setAttribute('uv', new THREE.BufferAttribute(a.uv, 2));
        g.setAttribute('aFloor', new THREE.BufferAttribute(a.f, 4));
        g.setAttribute('aRise', new THREE.BufferAttribute(a.r, 1));
        g.setIndex(a.idx);
        g.computeBoundingSphere();
        return dress(new THREE.Mesh(g, F.carpet), 'forest-floor', DW.DRAW_LATE.shells - 0.2);
    }
    function sprigMesh(F, seat, look, sphere) {
        var g = new THREE.InstancedBufferGeometry(), c = F.clump;
        g.setAttribute('position', c.p); g.setAttribute('uv', c.uv); g.setAttribute('normal', c.n); g.setIndex(c.idx);
        g.setAttribute('aSeat', new THREE.InstancedBufferAttribute(new Float32Array(seat), 4));
        g.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(look), 4));
        g.instanceCount = seat.length / 4;
        g.boundingSphere = sphere;
        return dress(new THREE.Mesh(g, F.sprigs), 'forest-sprigs', DW.DRAW_LATE.shells - 0.3);
    }
    function dress(m, name, order) {
        m.name = name; m.renderOrder = order; m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.noSSAO = true;
        return m;
    }

    var _w = [0, 0, 0, 0];
    // A fairway's rim is let through: the mask has faded by it already, and cut at the mesh's points it was a saw blade.
    function grows(top) { return top && (top.pad.kind === 'rough' || top.pad.fairwayPaint); }
    /* Row by row, so a cell is no hitch (`until`, the clock's). The straw
       round a trunk (render-roots.js) lies on the carpet, so the shrubs
       stand back from it. */
    function build(F, c, hole, until) {
        var N = CELL / STEP + 1, W = c.work, i, j, k;
        if (!W) W = c.work = { row: 0, p: new Float32Array(N * N * 3), n: new Float32Array(N * N * 3), c: new Float32Array(N * N * 3), uv: new Float32Array(N * N * 2), f: new Float32Array(N * N * 4), r: new Float32Array(N * N), g: new Float32Array((N + 2) * (N + 2)), idx: [] };
        var tall = DW.grassStyle.height.rough || 0.042, S = G3.shaders.FOREST_SINK;
        // The ground itself, one point further out on every side than the mesh.
        function ground(i, j, top) { W.g[(j + 1) * (N + 2) + i + 1] = top ? top.y : NaN; }
        for (; W.row < N; W.row++) {
            if (performance.now() > until) return;
            [-1, N].forEach(function (o) {
                ground(o, W.row, P.surfaceTop(hole, c.x0 + o * STEP, c.z0 + W.row * STEP));
                if (!W.row) for (i = -1; i <= N; i++) ground(i, o, P.surfaceTop(hole, c.x0 + i * STEP, c.z0 + o * STEP));
            });
            for (i = 0; i < N; i++) {
                var n = W.row * N + i, x = c.x0 + i * STEP, z = c.z0 + W.row * STEP, top = P.surfaceTop(hole, x, z), w = at(F.grid, x, z, _w), back = 1;
                ground(i, W.row, top);
                if (!grows(top)) w[0] = 0;
                for (k = 0; k < c.trees.length; k++) back = Math.min(back, ease(0.3, 0.85, Math.hypot(c.trees[k][0] - x, c.trees[k][1] - z)));
                var h = rise(w, x, z) * back;
                // Its edge runs out in among the blades, not over them.
                var low = sunk(w[0]), up = tall * (1 - S.k * low) * (0.4 + 0.6 * low) + 0.004;
                W.p[n * 3] = x; W.p[n * 3 + 1] = (top ? top.y : -50) + up + h; W.p[n * 3 + 2] = z;
                W.r[n] = h;
                for (k = 0; k < 4; k++) W.f[n * 4 + k] = w[k];
                W.uv[n * 2] = x / 0.8; W.uv[n * 2 + 1] = z / 0.8;
                // Dark in the hollows between the shrubs, and no two swells the same green.
                var s = 0.86 + 0.24 * noise(x * 0.9 + 14, z * 0.9 + 3) + Math.min(0.2, h * 2.6) - 0.1 * w[1], warm = noise(x * 0.4 + 90, z * 0.4) - 0.5;
                W.c[n * 3] = s * (1 + warm * 0.22); W.c[n * 3 + 1] = s; W.c[n * 3 + 2] = s * (1 - warm * 0.2);
            }
        }
        /* The lawn is drawn in half-unit cells, which cut straight across the
           bottom of a ditch: up to 20 cm over the ground, and it came up through
           the floor in slabs (Loftahammar 4). So in a hollow the floor lies on
           that chord as well. */
        for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
            var at0 = (j + 1) * (N + 2) + i + 1, lift = 0;
            [1, N + 2, N + 3, N + 1].forEach(function (o) {
                var v = (W.g[at0 + o] + W.g[at0 - o]) / 2 - W.g[at0];
                if (v > lift) lift = v;
            });
            W.p[(j * N + i) * 3 + 1] += Math.min(0.05, lift) * sunk(W.f[(j * N + i) * 4]);
        }
        // Cells share their half-unit rim, including where the shrubs lie down.
        for (i = 1; i < N; i += 2) [[i, 1], [(N - 1) * N + i, 1], [i * N, N], [i * N + N - 1, N]].forEach(function (q) {
            var o = q[0], a = o - q[1], b = o + q[1];
            W.p[o * 3 + 1] = (W.p[a * 3 + 1] + W.p[b * 3 + 1]) / 2;
            W.r[o] = (W.r[a] + W.r[b]) / 2;
            for (var m = 0; m < 4; m++) W.f[o * 4 + m] = (W.f[a * 4 + m] + W.f[b * 4 + m]) / 2;
        });
        // Slopes off the mesh itself, steeper than they are so the light finds the swells.
        for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
            var q = j * N + i, l = i ? q - 1 : q, r = i < N - 1 ? q + 1 : q, d = j ? q - N : q, b = j < N - 1 ? q + N : q;
            var gx = (W.p[r * 3 + 1] - W.p[l * 3 + 1] + (W.r[r] - W.r[l]) * 1.2) / ((r - l) * STEP), gz = (W.p[b * 3 + 1] - W.p[d * 3 + 1] + (W.r[b] - W.r[d]) * 1.2) / ((b - d) / N * STEP), len = Math.hypot(gx, 1, gz);
            W.n[q * 3] = -gx / len; W.n[q * 3 + 1] = 1 / len; W.n[q * 3 + 2] = -gz / len;
        }
        carpetTriangles(W, N);
        if (W.idx.length) {
            F.group.add(c.floor = carpetMesh(F, W));
            var list = [], M = Math.round(CELL / SPRIG);
            for (j = 0; j < M; j++) for (i = 0; i < M; i++) {
                var sx = c.x0 + (i + hash(c.x0 + i, c.z0 + j * 1.7)) * SPRIG, sz = c.z0 + (j + hash(c.x0 + i * 1.3, c.z0 - j)) * SPRIG;
                at(F.grid, sx, sz, _w);
                if (_w[0] < 0.2) continue;
                var pick = hash(sx * 3.1, sz * 1.9), size = hash(sz * 2.3, sx * 5.7), t = -1, tall = 0, wide = 0;
                if (_w[2] > 0.45 && F.look === 'wood') { if (pick < 0.16) { t = 1; tall = 0.07 + size * 0.06; wide = tall * 1.7; } else if (pick > 0.9) { t = 2; tall = 0.04 + size * 0.04; wide = 0.08; } }
                else if (_w[2] > 0.45) { t = 1; tall = 0.055 + size * 0.05; wide = 0.16; }
                else if (_w[1] > 0.4) { t = 0; tall = 0.05 + size * 0.055; wide = 0.16; }
                else if (_w[0] < 0.62 ? pick < 0.42 : pick < 0.07) { t = 2; tall = 0.05 + size * 0.05; wide = 0.09; }
                if (_w[0] > 0.7 && pick > 0.9965) { t = 3; tall = 0.16 + size * 0.24; wide = tall * 0.8; }
                if (t < 0) continue;
                if (c.trees.some(function (v) { return Math.hypot(v[0] - sx, v[1] - sz) < 0.45 + size * 0.3; })) continue;
                // On the carpet where it is, between its corners.
                var u = Math.min(N - 2, Math.floor((sx - c.x0) / STEP)), v = Math.min(N - 2, Math.floor((sz - c.z0) / STEP)), o = v * N + u;
                u = (sx - c.x0) / STEP - u; v = (sz - c.z0) / STEP - v;
                var y = (W.p[o * 3 + 1] * (1 - u) + W.p[o * 3 + 4] * u) * (1 - v) + (W.p[(o + N) * 3 + 1] * (1 - u) + W.p[(o + N) * 3 + 4] * u) * v;
                list.push([size, sx, y - tall * 0.25, sz, tall, pick * 6.283, t, 0.82 + size * 0.36, wide * (0.85 + size * 0.4)]);
            }
            list.sort(function (a, b) { return b[0] - a[0]; });
            var seat = [], look = [];
            list.forEach(function (q) { seat.push(q[1], q[2], q[3], q[4]); look.push(q[5], q[6], q[7], q[8]); });
            c.sizes = list.map(function (q) { return q[0]; });
            if (seat.length) F.group.add(c.tufts = sprigMesh(F, seat, look, c.floor.geometry.boundingSphere));
        }
        c.work = null; c.done = true;
    }
    /* One mesh for the life of the cell. Switching the entire cell to a
       finer grid as the camera approached made the ground jump under the
       shrubs. Keep a midpoint only where the coarse chord misses a swell
       or cuts across the edge of the wood. Neighbours test the same chord.
       The diagonal goes from bottom left to top right, as in the old grid. */
    function carpetTriangles(W, N) {
        function bends(a, b) {
            var m = (a + b) / 2;
            return Math.abs(W.p[m * 3 + 1] - (W.p[a * 3 + 1] + W.p[b * 3 + 1]) / 2) > 0.006 ||
                Math.abs(W.f[m * 4] - (W.f[a * 4] + W.f[b * 4]) / 2) > 0.05;
        }
        function side(a, b, centre, split) {
            if (split) W.idx.push(a, (a + b) / 2, centre, (a + b) / 2, b, centre);
            else W.idx.push(a, b, centre);
        }
        for (var j = 0; j + 2 < N; j += 2) for (var i = 0; i + 2 < N; i += 2) {
            var a = j * N + i, b = a + 2 * N, c = b + 2, d = a + 2, m = a + N + 1;
            if (Math.max(W.f[a * 4], W.f[b * 4], W.f[c * 4], W.f[d * 4], W.f[m * 4]) <= 0.02) continue;
            var ab = bends(a, b), bc = bends(b, c), cd = bends(c, d), da = bends(d, a);
            if (!ab && !bc && !cd && !da && !bends(b, d)) W.idx.push(a, b, d, d, b, c);
            else {
                side(a, b, m, ab); side(b, c, m, bc);
                side(c, d, m, cd); side(d, a, m, da);
            }
        }
    }
    // How many of a cell's sprigs reach the camera from `off`: they are sorted, biggest first.
    function thin(c, off, reach) {
        var least = (off / reach - 0.45) / 0.55, a = 0, b = c.sizes.length, m;
        while (a < b) { m = (a + b) >> 1; if (c.sizes[m] > least) a = m + 1; else b = m; }
        return a;
    }
    function letGo(F, c) {
        [c.floor, c.tufts].forEach(function (m) { if (m) { F.group.remove(m); m.geometry.dispose(); } });
        c.floor = c.tufts = c.work = null; c.done = false;
    }

    /* Boulders, grey, mossy and sunk to the shoulder, by the BLOCK of ground
       they lie in: fine near the camera, coarse further off, and none where
       they would be a few pixels (`stepForest`). */
    function boulders(F, hole) {
        var blocks = {}, x, z, skin = null;
        F.blocks = [];
        if (!G3.scenery.boulders) return;
        for (z = F.grid.z0; z < F.grid.z0 + F.grid.nz * GRID; z += 3.1) for (x = F.grid.x0; x < F.grid.x0 + F.grid.nx * GRID; x += 3.1) {
            var a = hash(x * 1.7, z * 2.9), b = hash(z * 1.1, x * 4.3), bx = x + a * 2.6, bz = z + b * 2.6;
            if (noise(bx * 0.16 + 33, bz * 0.16) < LOOKS[F.look].boulders || at(F.grid, bx, bz, _w)[0] < 0.8) continue;
            for (var k = 0; k < 1 + Math.floor(b * 3.4); k++) {
                var r = (0.13 + 0.24 * a * a) * (k ? 0.45 + 0.3 * b : 1), an = k * 2.2 + a * 6, off = k ? 0.3 + b * 0.35 : 0;
                var px = bx + Math.cos(an) * off, pz = bz + Math.sin(an) * off, top = P.surfaceTop(hole, px, pz);
                if (!top || top.pad.kind !== 'rough' || F.trees.some(function (t) { return Math.hypot(t[0] - px, t[1] - pz) < r + 0.3; })) continue;
                var key = Math.floor(px / BLOCK) + ',' + Math.floor(pz / BLOCK);
                (blocks[key] = blocks[key] || []).push({ x: px, y: top.y + 0.012 + r * 0.12, z: pz, r: r, tall: 0.72, moss: b > 0.55 });
            }
        }
        Object.keys(blocks).forEach(function (key) {
            var q = key.split(',').map(Number), pair = [false, true].map(function (fine) {
                var m = G3.scenery.boulders(F.group, 'forest-boulders', blocks[key], fine);
                // One material for them all.
                if (skin) { m.material.dispose(); m.material = skin; } else skin = m.material;
                return m;
            });
            F.blocks.push({ x: (q[0] + 0.5) * BLOCK, z: (q[1] + 0.5) * BLOCK, coarse: pair[0], fine: pair[1] });
        });
    }

    function free(F) {
        F.cells.forEach(function (c) { letGo(F, c); });
        F.group.children.slice().forEach(function (m) { F.group.remove(m); m.geometry.dispose(); if (m.name === 'forest-boulders') m.material.dispose(); });
        F.grid.tex.dispose();
        F.pads = null;
    }

    /* With the hole, once its fairway's edge is known. All of a real course's
       holes share their ground, so it is worked out once a round. */
    function syncForest(theme, hole) {
        var F = R.forest, look = hole && G3.realHole(hole) && COURSES[hole.estate.course], on = !!(look && hole.scenery && hole.scenery.trees && DW.fwyEdge.tex);
        if (!on) { if (F) F.group.visible = false; if (F) F.on = false; R.forestA.value.w = 0; return; }
        if (!F) {
            F = R.forest = { group: new THREE.Group(), look: look, carpet: carpet(textures(look)), sprigs: sprigs(textures(look)), clump: clump(), cells: [], blocks: [], pads: null, reach: null };
            F.group.name = 'forest';
            R.scene.add(F.group);
        }
        F.on = true;
        if (F.look !== look) {
            var T = textures(look), u = F.carpet.userData.u;
            F.look = look;
            u.uA.value = T.a; u.uB.value = T.b;
            F.sprigs.map = T.sprigs;
        }
        var L = LOOKS[look];
        F.carpet.userData.u.uRim.value.set(theme.rough || theme.floor);
        R.forestA.value.set(L.a[0], L.a[1], L.a[2], 1);
        R.forestB.value.set(L.b[0], L.b[1], L.b[2], 0);
        if (F.pads !== hole.pads) {
            if (F.pads) free(F);
            F.pads = hole.pads;
            F.grid = gridOf(hole, look);
            F.trees = hole.scenery.trees.map(function (t) { return [t.x + t.w / 2, t.z + t.d / 2]; });
            F.cells = [];
            for (var z = F.grid.z0; z < F.grid.z0 + F.grid.nz * GRID; z += CELL) for (var x = F.grid.x0; x < F.grid.x0 + F.grid.nx * GRID; x += CELL) F.cells.push(cellOf(F, x, z));
            F.cells = F.cells.filter(Boolean);
            // One of each out of sight, so their programs are compiled with the rest.
            var one = { p: new Float32Array([0, -500, 0, 0.1, -500, 0, 0, -500, 0.1]), n: new Float32Array(9), c: new Float32Array(9), uv: new Float32Array(6), f: new Float32Array(12), r: new Float32Array(3), idx: [0, 1, 2] };
            F.group.add(carpetMesh(F, one));
            F.group.add(sprigMesh(F, [0, -500, 0, 0.1], [0, 0, 1, 0.1], new THREE.Sphere(new THREE.Vector3(0, -500, 0), 1)));
            boulders(F, hole);
        }
        R.canopyMap.value = F.grid.tex;
        R.canopyBox.value.set(F.grid.box[0], F.grid.box[1], F.grid.box[2], F.grid.box[3]);
    }
    function cellOf(F, x, z) {
        var g = F.grid, i0 = Math.round((x - g.x0) / GRID), j0 = Math.round((z - g.z0) / GRID), m = CELL / GRID, any = false;
        for (var j = j0; j <= Math.min(g.nz - 1, j0 + m) && !any; j++) for (var i = i0; i <= Math.min(g.nx - 1, i0 + m); i++) if (g.v[(j * g.nx + i) * 4] > 5) { any = true; break; }
        if (!any) return null;
        return { x0: x, z0: z, floor: null, tufts: null, work: null, done: false,
            trees: F.trees.filter(function (t) { return t[0] > x - 1 && t[0] < x + CELL + 1 && t[1] > z - 1 && t[1] < z + CELL + 1; }) };
    }

    // From the camera to the nearest side of a cell.
    function sideOf(c, cam) {
        return Math.hypot(Math.max(c.x0 - cam.x, 0, cam.x - c.x0 - CELL), Math.max(c.z0 - cam.z, 0, cam.z - c.z0 - CELL));
    }

    // Every frame, with the feet of the trees (render-figure.js).
    function stepForest(on, hole, dt, ball, man) {
        var F = R.forest;
        if (!F) return;
        F.group.visible = !!(on && F.on);
        if (!F.group.visible) return;
        var prof = DW.lodProfile(), film = !!prof.film, cut = film !== !!F.film;
        var L = film ? FILM : LOD[prof.tier], cam = R.camera.position, side = CELL * 0.71, next = null;
        // A change of tier draws in or out over a second, the flyover's at its cuts.
        var k = F.reach && !cut ? 1 - Math.exp(-3 * (dt || 0)) : 1;
        F.film = film;
        F.reach = F.reach || { floor: 0, sprigs: 0 };
        F.reach.floor += (L.floor - F.reach.floor) * k;
        F.reach.sprigs += (L.sprigs - F.reach.sprigs) * k;
        var damp = 1 - (R.weather ? R.weather.wet || 0 : 0) * 0.22;
        [[F.carpet, F.reach.floor], [F.sprigs, F.reach.sprigs]].forEach(function (q) {
            var u = q[0].userData.u;
            u.uBand.value.set(q[1] * FADE, Math.max(0.01, q[1]));
            u.uClear.value.set(ball ? ball.x : 1e6, ball ? ball.z : 1e6, man ? man.x : 1e6, man ? man.z : 1e6);
            q[0].color.setScalar(damp);
        });
        // Before it sets off, the floor it is about to see; and the tee's at the other cut.
        var near = F.reach.floor + 5 + side;
        near *= near;
        if (cut) DW.layAhead(F.cells, F.reach.floor + 5, function (c) { return Math.hypot(c.x0 + CELL / 2 - cam.x, c.z0 + CELL / 2 - cam.z) - side; },
            function (c) { return [c.x0 + CELL / 2, c.z0 + CELL / 2]; }, CELL, function (c, until) { build(F, c, hole, until); });
        var shot = !film && DW.shotForecast ? DW.shotForecast(hole) : null;
        var sReach = F.reach.floor + 5 + side, shotNext = null, shotNear = 1e9;
        F.cells.forEach(function (c) {
            var cx = c.x0 + CELL / 2, cz = c.z0 + CELL / 2;
            var dx = cx - cam.x, dz = cz - cam.z, d2 = dx * dx + dz * dz;
            if (!c.done && d2 < near && (!film || DW.inFront(cx, cz, CELL))) { near = d2; next = c; }
            var sOff = shot && DW.shotNear(shot, cx, cz, sReach + CELL) ? DW.shotPathDist(shot, cx, cz) : Infinity;
            if (shot && !c.done && sOff < sReach) {
                var score = sOff + 0.15 * Math.hypot(cx - shot.x, cz - shot.z);
                if (score < shotNear) { shotNear = score; shotNext = c; }
            }
            // The flyover comes back to the tee it left: that is kept.
            if (!film && d2 > (KEEP + side) * (KEEP + side) && (!shot || sOff > sReach + CELL) && (c.done || c.work)) letGo(F, c);
            if (c.floor) syncForestCell(F, c, cam);
        });
        if (shotNext && (!next || near > 100)) next = shotNext;
        F.blocks.forEach(function (b) {
            var off = Math.hypot(b.x - cam.x, b.z - cam.z) - BLOCK * 0.71;
            b.fine.visible = off < L.stones[0];
            b.coarse.visible = !b.fine.visible && off < L.stones[1];
        });
        if (next) {
            build(F, next, hole, performance.now() + (film ? SLICE * 2 : SLICE));
            if (next.floor) syncForestCell(F, next, cam);
        }
    }
    function syncForestCell(F, c, cam) {
        var off = c.floor.geometry.boundingSphere.center.distanceTo(cam) - c.floor.geometry.boundingSphere.radius;
        c.floor.visible = off < F.reach.floor;
        if (c.tufts) {
            var n = F.reach.sprigs > 0.5 ? thin(c, sideOf(c, cam), F.reach.sprigs) : 0;
            c.tufts.visible = n > 0;
            c.tufts.geometry.instanceCount = n;
        }
    }
})(window.G3);
