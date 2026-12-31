/* What a real course has round it besides trees and turf (REAL-COURSES.md →
   "Scenery"): a railway with a railcar now and then, the buildings, tees held
   up by a wall of fieldstone, reeds and lily pads at the ponds, and bushes and
   boulders under the trees. The paths, roads and fields are paint
   (paint() below → render-grass.js, syncFairwayEdge; shaders.js, PATH_GLSL).

   Where the first three stand comes from the club's file (raw.scenery,
   tools/bake-scenery.mjs); the rest is grown here off the ground. None of it
   is solid, and only what is near the hole being played is built.

   Real courses are held back by the pixels they fill, not by triangles, so
   everything here is opaque and merged: a draw call or two for each kind. The
   bushes are the one thing in leaf cards, and they are few, near and cast no
   shade. */
(function (G3) {
    'use strict';
    var S = G3.scenery = {}, P = G3.physics;
    var NEAR = { rail: 110, house: 95, tee: 40, pond: 55, bush: 17, crop: 75, fence: 60, shore: 80 };
    var MAX_BUSHES = 110;
    var train = null, fountains = [];

    function seeded(seed) {
        var s = (seed >>> 0) || 1;
        return function () {
            s = (s + 0x6d2b79f5) >>> 0;
            var t = Math.imul(s ^ (s >>> 15), s | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function hash(x, z) { var n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return n - Math.floor(n); }

    /* ── paint: what syncFairwayEdge writes in the B and A channels ─────── */

    var EDGE = 0.3, FIELD = 0.3, ROCK = 0.95, MARGIN = 0.42;      // half the width of the bare rock along a cliff
    function smooth(x, z) {
        var i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
        u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        var a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
        return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }
    /* A traced outline with its corners rounded. The traces step in cells of a
       metre or five, and a patch of long grass drawn on them as they are had
       the edge of a saw from the air. A long side keeps its line: no corner
       is cut deeper than CUT. */
    var CUT = 1.1;
    function rounded(f) {
        var out, k;
        for (var pass = 0; pass < 2; pass++) {
            out = [];
            var n = f.length / 2, most = pass ? CUT / 3 : CUT;
            for (k = 0; k < n; k++) {
                var q = (k + 1) % n, ax = f[k * 2], az = f[k * 2 + 1], dx = f[q * 2] - ax, dz = f[q * 2 + 1] - az, t = Math.min(0.25, most / (Math.hypot(dx, dz) || 1));
                out.push(ax + dx * t, az + dz * t, ax + dx * (1 - t), az + dz * (1 - t));
            }
            f = out;
        }
        // Points closer than a texel or two draw nothing more, and each is paid for.
        out = f.slice(0, 2);
        for (k = 2; k < f.length; k += 2) {
            if (Math.abs(f[k] - out[out.length - 2]) + Math.abs(f[k + 1] - out[out.length - 1]) > 0.45) out.push(f[k], f[k + 1]);
        }
        return out.length > 6 ? out : f;
    }
    // Rounded once a course: the paint and the plants that stand on it share the line.
    function patches(sc, name) {
        var all = sc.patches || (sc.patches = {});
        return all[name] || (all[name] = (sc[name] || []).map(rounded));
    }
    // What the ground is by the sea (Falsterbo), and its mark in the map's A (shaders.js, PATH_GLSL).
    var COVER = [['reed', 230], ['heath', 207], ['sand', 180]], COVERED = { 230: 1, 207: 1, 180: 1 };
    var GROWN = { 230: 1, 207: 1, 190: 1, 201: 1, 182: 1 }, VERGED = EDGE + 0.6;     // how far from a path a patch is itself again
    /* `at(i, j)` is a texel's place; `keepOff(n)` says the texel is mown and
       stays so: a path OSM draws over a fairway or a tee stops at its edge.
       `through` (a path's fourth) is a real road the holes are played across,
       and stops only at what `keepOff(n, true)` holds: a tee or a bunker. */
    S.paint = function (sc, rgba, nx, nz, x0, z0, cx, cz, keepOff) {
        var i, j, n, k;
        function fill(f, b, a) {
            var m = f.length / 2, lo = Infinity, hi = -Infinity;
            for (k = 0; k < m; k++) { lo = Math.min(lo, f[k * 2 + 1]); hi = Math.max(hi, f[k * 2 + 1]); }
            for (j = Math.max(0, Math.ceil((lo - z0) / cz)); j < nz && z0 + j * cz <= hi; j++) {
                var z = z0 + j * cz, xs = [];
                for (k = 0; k < m; k++) {
                    var q = (k + 1) % m, az = f[k * 2 + 1], bz = f[q * 2 + 1];
                    if ((az > z) !== (bz > z)) xs.push(f[k * 2] + (z - az) / (bz - az) * (f[q * 2] - f[k * 2]));
                }
                xs.sort(function (a, b) { return a - b; });
                for (k = 0; k + 1 < xs.length; k += 2) {
                    for (i = Math.max(0, Math.ceil((xs[k] - x0) / cx)); i < nx && x0 + i * cx <= xs[k + 1]; i++) {
                        n = j * nx + i;
                        if (keepOff(n)) continue;
                        rgba[n * 4 + 2] = b;
                        rgba[n * 4 + 3] = a;
                    }
                }
            }
        }
        (sc.fields || []).forEach(function (f) { fill(f, Math.round(FIELD * 255), 255); });
        /* What grows in patches: `full` inside and `line` on the outline, the
           shader's threshold, so the texture's own filter draws a line that
           curves. All or nothing by the texel, it was a staircase. The mark
           `a` goes on wider than the colour, or the edge blends through the
           dry field's yellow. `free`: only where nothing else is laid yet. */
        var SOFT = 0.42, WIDE = SOFT + 0.4;
        function grow(rings, full, line, a, free) {
            if (!rings.length) return;
            // `fround`: read back out of the array it must equal itself, or every texel counts as rim.
            var i, j, k, n, FAR = Math.fround(WIDE * WIDE), dist = new Float32Array(nx * nz), inside = new Uint8Array(nx * nz);
            dist.fill(FAR);           // squared
            // What is inside first: a line with the patch on both sides of it is
            // the way in to a hole, or where two pieces meet, and no edge.
            rings.forEach(function (f) {
                var m = f.length / 2, lo = Infinity, hi = -Infinity;
                for (k = 0; k < m; k++) { lo = Math.min(lo, f[k * 2 + 1]); hi = Math.max(hi, f[k * 2 + 1]); }
                for (j = Math.max(0, Math.ceil((lo - z0) / cz)); j < nz && z0 + j * cz <= hi; j++) {
                    var z = z0 + j * cz, xs = [];
                    for (k = 0; k < m; k++) {
                        var o = (k + 1) % m, za = f[k * 2 + 1], zb = f[o * 2 + 1];
                        if ((za > z) !== (zb > z)) xs.push(f[k * 2] + (z - za) / (zb - za) * (f[o * 2] - f[k * 2]));
                    }
                    xs.sort(function (u, v) { return u - v; });
                    for (k = 0; k + 1 < xs.length; k += 2) {
                        for (i = Math.max(0, Math.ceil((xs[k] - x0) / cx)); i < nx && x0 + i * cx <= xs[k + 1]; i++) inside[j * nx + i] = 1;
                    }
                }
            });
            function within(x, z) {
                var i = Math.round((x - x0) / cx), j = Math.round((z - z0) / cz);
                return i >= 0 && j >= 0 && i < nx && j < nz && inside[j * nx + i];
            }
            rings.forEach(function (f) {
                var m = f.length / 2;
                for (k = 0; k < m; k++) {
                    var q = (k + 1) % m, ax = f[k * 2], az = f[k * 2 + 1], dx = f[q * 2] - ax, dz = f[q * 2 + 1] - az, L2 = dx * dx + dz * dz || 1e-6;
                    var w = 0.4 / Math.sqrt(L2), inner = 0;
                    for (i = 1; i < 6; i += 2) if (within(ax + dx * i / 6 - dz * w, az + dz * i / 6 + dx * w) && within(ax + dx * i / 6 + dz * w, az + dz * i / 6 - dx * w)) inner++;
                    if (inner === 3) continue;
                    var i0 = Math.max(0, Math.ceil((Math.min(ax, ax + dx) - WIDE - x0) / cx)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, ax + dx) + WIDE - x0) / cx));
                    var j0 = Math.max(0, Math.ceil((Math.min(az, az + dz) - WIDE - z0) / cz)), j1 = Math.min(nz - 1, Math.floor((Math.max(az, az + dz) + WIDE - z0) / cz));
                    for (j = j0; j <= j1; j++) for (i = i0; i <= i1; i++) {
                        var px = x0 + i * cx - ax, pz = z0 + j * cz - az, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / L2));
                        px -= dx * t; pz -= dz * t;
                        var e = px * px + pz * pz;
                        if (e < dist[j * nx + i]) dist[j * nx + i] = e;
                    }
                }
            });
            for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) {
                n = j * nx + i;
                var rim = dist[n] < FAR;
                if (!rim && !inside[n] || keepOff(n)) continue;
                // It wanders a little: nothing that seeds itself keeps a line.
                var d = rim ? Math.sqrt(dist[n]) : WIDE;
                if (inside[n]) d = -d;
                if (rim) d += 0.36 * (smooth((x0 + i * cx) * 1.3, (z0 + j * cz) * 1.3) - 0.5);
                var b = Math.round(Math.max(0, Math.min(full, d < 0 ? line - (full - line) * d / SOFT : line * (1 - d / SOFT))));
                if (free && d > 0 && rgba[n * 4 + 2]) continue;
                rgba[n * 4 + 2] = b;
                rgba[n * 4 + 3] = a;
            }
        }
        // Long grass is 190; 201 is a meadow in June, green in the straw (`meadow`).
        // …and 182 is one gone to gold in July, on ground nobody feeds (`gold`).
        grow(patches(sc, 'hay'), 105, 66, sc.meadow ? 201 : sc.gold ? 182 : 190);
        // Beach, heather and reed marsh.
        COVER.forEach(function (c) { grow(patches(sc, c[0]), 255, 128, c[1], true); });
        (sc.yards || []).forEach(function (f) { fill(f, 255, 128); });
        // Bare rock by the same hand: filled by the texel, its mark ran out through
        // gravel's at the edge, and every outcrop was a puddle with a sandy rim.
        grow(sc.rock || [], 255, 128, 64, true);
        // Under a crop the ground is bare earth, with no turf on it.
        (sc.crops || []).forEach(function (c) { if (c.kind !== 'pasture') fill(inset(c.p, VERGE + 0.2), 255, 128); });
        (sc.paths || []).concat((sc.rocks || []).map(function (l) { return [ROCK * 2, 2, l]; })).forEach(function (p) {
            var rock = p[1] === 2, hw = p[0] / 2, a = rock ? 64 : p[1] ? 128 : 0, l = p[2], m = hw + VERGED + (rock ? 1.6 : 0);
            for (k = 0; k + 3 < l.length; k += 2) {
                var ax = l[k], az = l[k + 1], dx = l[k + 2] - ax, dz = l[k + 3] - az, L2 = dx * dx + dz * dz || 1e-6;
                var i0 = Math.max(0, Math.floor((Math.min(ax, ax + dx) - m - x0) / cx)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, ax + dx) + m - x0) / cx));
                var j0 = Math.max(0, Math.floor((Math.min(az, az + dz) - m - z0) / cz)), j1 = Math.min(nz - 1, Math.ceil((Math.max(az, az + dz) + m - z0) / cz));
                for (j = j0; j <= j1; j++) for (i = i0; i <= i1; i++) {
                    var px = x0 + i * cx - ax, pz = z0 + j * cz - az, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / L2));
                    var d = Math.hypot(px - dx * t, pz - dz * t) - hw;
                    // Rock shows through in tongues, not as a strip.
                    if (rock) d -= 3 * smooth((x0 + i * cx) * 0.7, (z0 + j * cz) * 0.7) + smooth((x0 + i * cx) * 2.3, (z0 + j * cz) * 2.3) - 1.9;
                    n = j * nx + i;
                    /* What grows in patches stands back from it, and is down to
                       nothing where the one mark turns into the other: the
                       ramp between them passes through the wet bank's (140),
                       and drew a dark saw's edge along every path. */
                    var grown = GROWN[rgba[n * 4 + 3]];
                    if (d > EDGE + (grown ? 0.08 : 0.3)) {
                        if (grown && d < VERGED) rgba[n * 4 + 2] = Math.min(rgba[n * 4 + 2], Math.round(255 * Math.max(0, d - EDGE - 0.26) / (VERGED - EDGE - 0.26)));
                        continue;
                    }
                    // The mown side has the material too, or the ramp down to it passes through a field's and stains the edge yellow.
                    if (keepOff(n, p[3])) { if (!rgba[n * 4 + 2]) rgba[n * 4 + 3] = a; continue; }
                    var b = Math.round(255 * Math.max(0, Math.min(1, 0.5 - d / (2 * EDGE))));
                    if (b >= rgba[n * 4 + 2] || grown || rgba[n * 4 + 3] === 255) rgba[n * 4 + 3] = a;
                    if (b > rgba[n * 4 + 2] || grown) rgba[n * 4 + 2] = b;
                }
            }
        });
        (sc.ponds || []).forEach(function (q, at) { if (!((sc.edging || [])[at] >= 1)) margin(q); });
        // The bank round a pond is wet and trodden: dark at the line, gone in
        // two metres. Not where stones or sleepers hold it (`edging`). Its own
        // mark (140) goes on wider than the colour, as the long grass's does.
        function margin(lobes) {
            var X = Infinity, Z = Infinity, X1 = -Infinity, Z1 = -Infinity, m = MARGIN + 0.5;
            lobes.forEach(function (l) { X = Math.min(X, l[0] - l[2]); Z = Math.min(Z, l[1] - l[2]); X1 = Math.max(X1, l[0] + l[2]); Z1 = Math.max(Z1, l[1] + l[2]); });
            var i0 = Math.max(0, Math.floor((X - m - x0) / cx)), i1 = Math.min(nx - 1, Math.ceil((X1 + m - x0) / cx));
            var j0 = Math.max(0, Math.floor((Z - m - z0) / cz)), j1 = Math.min(nz - 1, Math.ceil((Z1 + m - z0) / cz));
            var W = i1 - i0 + 1, H = j1 - j0 + 1;
            if (W < 1 || H < 1) return;
            var d = new Float32Array(W * H).fill(9);
            lobes.forEach(function (l) {
                var r = l[2] + m;
                for (j = Math.max(j0, Math.ceil((l[1] - r - z0) / cz)); j <= j1 && z0 + j * cz <= l[1] + r; j++) {
                    for (i = Math.max(i0, Math.ceil((l[0] - r - x0) / cx)); i <= i1 && x0 + i * cx <= l[0] + r; i++) {
                        var e = Math.hypot(x0 + i * cx - l[0], z0 + j * cz - l[1]) - l[2];
                        n = (j - j0) * W + i - i0;
                        if (e < d[n]) d[n] = e;
                    }
                }
            });
            for (j = j0; j <= j1; j++) for (i = i0; i <= i1; i++) {
                var e = d[(j - j0) * W + i - i0];
                n = (j * nx + i) * 4;
                if (e > m || rgba[n + 2] || rgba[n + 3] !== 255) continue;
                // Beside a reed bed the mark alone: the colour's ramp into it would pass through straw.
                if ([4, -4, 4 * nx, -4 * nx].some(function (o) { return COVERED[rgba[n + o + 3]]; })) { rgba[n + 3] = 140; continue; }
                var wide = MARGIN * (0.5 + smooth((x0 + i * cx) * 1.1, (z0 + j * cz) * 1.1));
                rgba[n + 3] = 140;
                rgba[n + 2] = Math.round(90 * Math.max(0, Math.min(1, 1 - e / wide)));
            }
        }
    };

    /* ── farmland ───────────────────────────────────────────────────────

       A field next to the course with something standing on it (`crops` in the
       recipe). The crop is one opaque sheet laid over the ground at its own
       height, with the drill rows and the tractor's tramlines in its texture,
       and a ragged row of stalks round the edge, which is where a sheet would
       give itself away. All of a course's fields are two or three draw calls,
       whatever stands on them. The ball never lies in one: it is out of
       bounds (physics.js, inField), behind a wire fence and white stakes. */
    var VERGE = 0.5;        // from the fence to the first row
    var CROPS = {
        wheat: { h: 0.155, stands: true, stalk: ['#cfa858', '#b1883e', '#dfc078'], gap: '#7d5f2c', wheel: '#75582c' },
        oats: { h: 0.165, stands: true, stalk: ['#a3a457', '#86903f', '#bdb673'], gap: '#56642e', wheel: '#565428' },
        beet: { h: 0.085, cell: 1.3, tall: 1.45, stands: true, stalk: ['#3a6127', '#2c4d1d', '#4a7433'], gap: '#2c2f1a', wheel: '#4a3b27', rows: 10, leafy: true },
        stubble: { h: 0.048, cell: 1.1, tall: 1.12, stands: true, still: true, stalk: ['#bfa164', '#a38549', '#d3b97e'], gap: '#6d5735', wheel: '#8a7046', rows: 26, bales: true },
        // Ploughed, or sown and not up yet. A sheet this low wants the finer
        // `cell`: at 2.6 the ground came up through it on a slope.
        soil: { h: 0.055, cell: 1.3, still: true, stalk: ['#6a5238', '#574229', '#7d6446'], gap: '#40301f', wheel: '#3d2e1e', rows: 14, clods: true }
    };
    // Its colour from afar, for where the field goes on past the property (render-horizon.js).
    G3.cropTone = function (kind) { return CROPS[kind].stalk[0]; };
    // A ring drawn in by `m`, corner by corner.
    function inset(f, m) {
        var n = f.length / 2, area = 0, i, out = [];
        for (i = 0; i < n; i++) { var q = (i + 1) % n; area += f[i * 2] * f[q * 2 + 1] - f[q * 2] * f[i * 2 + 1]; }
        var sg = area > 0 ? 1 : -1;
        for (i = 0; i < n; i++) {
            var a = (i + n - 1) % n, b = (i + 1) % n, x = f[i * 2], z = f[i * 2 + 1];
            var ux = x - f[a * 2], uz = z - f[a * 2 + 1], vx = f[b * 2] - x, vz = f[b * 2 + 1] - z;
            var ul = Math.hypot(ux, uz) || 1, vl = Math.hypot(vx, vz) || 1;
            var nx = -uz / ul - vz / vl, nz = ux / ul + vx / vl, nl = Math.hypot(nx, nz) || 1;
            var k = m * sg / Math.max(0.5, nl / 2);
            out.push(x + nx / nl * k, z + nz / nl * k);
        }
        return out;
    }
    // A ring cut to a square cell, as a flat ring.
    function cutTo(f, x0, z0, x1, z1) {
        [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]].forEach(function (c) {
            var out = [], n = f.length / 2;
            for (var i = 0; i < n; i++) {
                var q = (i + 1) % n, a = (f[i * 2 + c[0]] - c[1]) * c[2], b = (f[q * 2 + c[0]] - c[1]) * c[2];
                if (a >= 0) out.push(f[i * 2], f[i * 2 + 1]);
                if ((a >= 0) !== (b >= 0)) {
                    var t = a / (a - b);
                    out.push(f[i * 2] + (f[q * 2] - f[i * 2]) * t, f[i * 2 + 1] + (f[q * 2 + 1] - f[i * 2 + 1]) * t);
                }
            }
            f = out;
        });
        return f;
    }
    var TRAM = 4.36, cropTex = {};      // tramlines 24 m apart
    function cropTops(kind) {
        if (cropTex[kind]) return cropTex[kind];
        var K = CROPS[kind], W = 1024, cv = document.createElement('canvas'), g, i, rnd = seeded(97), rows = K.rows ? Math.round(TRAM * K.rows / 2) : 0;
        cv.width = cv.height = W;
        g = G3.paper(cv);
        g.fillStyle = K.gap;
        g.fillRect(0, 0, W, W);
        // Ears and leaves seen from above, fine and lying every way about the
        // drill: as short upright bars a field was a brick wall close to.
        var fine = K.leafy ? 1 : 0.34;
        g.lineCap = 'round';
        for (i = 0; i < (rows ? 12000 : 15000); i++) {
            g.strokeStyle = i % 4 ? K.stalk[Math.floor(rnd() * 3)] : K.gap;
            g.globalAlpha = 0.35 + rnd() * 0.65;
            var x = rows ? (Math.floor(rnd() * rows) + 0.5 + (rnd() - 0.5) * (K.leafy ? 0.95 : 0.55)) * W / rows : rnd() * W;
            var yy = rnd() * W, ln = 4 + rnd() * 9, an = 1.57 + (rnd() - 0.5) * 1.1;
            g.lineWidth = (2.4 + rnd() * 2) * fine + 0.3;
            for (var wy = -W; wy <= W; wy += W) if (yy + wy > -12 && yy + wy < W + 12) {
                g.beginPath(); g.moveTo(x, yy + wy); g.lineTo(x + Math.cos(an) * ln, yy + wy + Math.sin(an) * ln); g.stroke();
            }
        }
        // Chaff the combine left in swaths, and earth turned over in furrows.
        if (K.bales) for (i = 0; i < 9000; i++) {
            var sw = (Math.floor(rnd() * 4) + 0.5 + (rnd() + rnd() - 1) * 0.3) * W / 4, sa = rnd() * 6.3, sy = rnd() * W;
            g.strokeStyle = i % 3 ? K.stalk[2] : K.stalk[0]; g.globalAlpha = 0.3 + rnd() * 0.4; g.lineWidth = 0.8 + rnd();
            g.beginPath(); g.moveTo(sw, sy); g.lineTo(sw + Math.cos(sa) * 8, sy + Math.sin(sa) * 8); g.stroke();
        }
        if (K.clods) {
            for (i = 0; i < rows; i++) {
                var fx = i * W / rows, fw = W / rows, fg = g.createLinearGradient(fx, 0, fx + fw, 0);
                fg.addColorStop(0, 'rgba(22,14,7,0.75)'); fg.addColorStop(0.3, 'rgba(22,14,7,0.1)');
                fg.addColorStop(0.65, 'rgba(160,130,95,0.28)'); fg.addColorStop(1, 'rgba(22,14,7,0.6)');
                g.globalAlpha = 1; g.fillStyle = fg; g.fillRect(fx, 0, fw + 1, W);
            }
            for (i = 0; i < 5200; i++) {
                var cx = rnd() * W, cy = rnd() * W, cr = 1.2 + rnd() * rnd() * 7;
                g.globalAlpha = 0.85; g.fillStyle = 'rgba(26,17,9,0.8)';
                g.beginPath(); g.ellipse(cx + cr * 0.3, cy + cr * 0.35, cr, cr * 0.8, rnd() * 3, 0, 7); g.fill();
                g.fillStyle = K.stalk[i % 3];
                g.beginPath(); g.ellipse(cx, cy, cr * 0.85, cr * 0.62, rnd() * 3, 0, 7); g.fill();
            }
        }
        g.globalAlpha = K.clods ? 0 : 0.75;
        g.fillStyle = K.wheel;
        // A pair of wheelings 1.9 m apart, 0.45 m wide.
        [-1, 1].forEach(function (s) { g.fillRect(W / 2 + s * W * 0.04 - W * 0.01, 0, W * 0.02, W); });
        var t = G3.paperTex(cv);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        t.userData = { keep: true };
        return (cropTex[kind] = t);
    }
    /* The crop from the side, a metre of it to the sheet's height: thin stalks
       each with its ear, nothing between them at the top and dark in among them
       below. As broad pale strokes down to the ground it was a board fence. */
    function cropEdge(kind) {
        var key = kind + '-edge';
        if (cropTex[key]) return cropTex[key];
        var K = CROPS[kind], W = 512, H = 128, cv = document.createElement('canvas'), g, i, rnd = seeded(53), oat = kind === 'oats';
        cv.width = W; cv.height = H;
        g = G3.paper(cv);
        g.lineCap = 'round';
        function done() {
            var t = G3.paperTex(cv);
            t.wrapS = THREE.RepeatWrapping;
            t.anisotropy = 4;
            t.userData = { keep: true };
            return (cropTex[key] = t);
        }
        // Drawn on both sides of the seam, so that the strip repeats.
        function twice(x, r, draw) { for (var w = -W; w <= W; w += W) if (x + w > -r && x + w < W + r) draw(x + w); }
        if (K.clods) {
            // Turned earth: lumps upon lumps, lit from above.
            for (i = 0; i < 700; i++) {
                var d = i / 700, r = 5 + rnd() * 11 * (1 - d * 0.4), cy = 34 + d * 84 + rnd() * 22, tl = rnd() * 3, sh2 = rnd();
                twice(rnd() * W, 30, function (x) {
                    g.fillStyle = K.gap; g.beginPath(); g.ellipse(x, cy + 2.5, r, r * 0.7, tl, 0, 7); g.fill();
                    g.fillStyle = K.stalk[i % 3]; g.globalAlpha = 0.55 + 0.45 * sh2;
                    g.beginPath(); g.ellipse(x - 1, cy - 1, r * 0.8, r * 0.45, tl, 0, 7); g.fill(); g.globalAlpha = 1;
                });
            }
            return done();
        }
        if (K.leafy) {
            // Beet: a rosette of long, wavy leaves to each plant, pale along the rib.
            g.fillStyle = K.gap; g.fillRect(0, H * 0.72, W, H);
            for (i = 0; i < 330; i++) {
                var b = i / 330, a2 = (rnd() - 0.5) * 2.3, ln2 = 62 + rnd() * 48 - Math.abs(a2) * 14, wd = 9 + rnd() * 7, c2 = b < 0.35 ? K.gap : K.stalk[i % 3];
                twice(Math.floor(rnd() * 11) * W / 11 + (rnd() - 0.5) * 16, 130, function (x) {
                    g.save(); g.translate(x, H + 4); g.rotate(a2);
                    g.fillStyle = c2; g.beginPath(); g.moveTo(0, 0);
                    g.bezierCurveTo(-3, -ln2 * 0.35, -wd * 1.25, -ln2 * 0.5, -wd * 0.8, -ln2 * 0.82);
                    g.quadraticCurveTo(-wd * 0.3, -ln2 * 1.02, 0, -ln2);
                    g.quadraticCurveTo(wd * 0.6, -ln2 * 0.96, wd * 0.8, -ln2 * 0.75);
                    g.bezierCurveTo(wd * 1.1, -ln2 * 0.5, 3, -ln2 * 0.35, 0, 0); g.fill();
                    if (b > 0.35) {
                        g.strokeStyle = '#7f9e5c'; g.globalAlpha = 0.6; g.lineWidth = 1.8;
                        g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -ln2 * 0.86); g.stroke(); g.globalAlpha = 1;
                    }
                    g.restore();
                });
            }
        } else if (K.bales) {
            // Stubble: tufts of straws cut off level, a hand apart, and loose straw among them.
            g.fillStyle = K.gap; g.fillRect(0, H * 0.7, W, H);
            for (i = 0; i < 800; i++) {
                var tx = Math.floor(rnd() * 23) * W / 23 + (rnd() + rnd() - 1) * 13, tp = 14 + rnd() * 46, le = (rnd() - 0.5) * 34;
                g.lineWidth = 1.7; g.strokeStyle = i < 400 ? K.gap : K.stalk[i % 3];
                twice(tx, 20, function (x) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + le, tp); g.stroke(); });
            }
            for (i = 0; i < 160; i++) {
                var ly = 74 + rnd() * 50, la = (rnd() - 0.5) * 1.2;
                g.lineWidth = 1.6; g.strokeStyle = K.stalk[i % 3];
                twice(rnd() * W, 40, function (x) { g.beginPath(); g.moveTo(x, ly); g.lineTo(x + Math.cos(la) * 34, ly + Math.sin(la) * 34); g.stroke(); });
            }
        }
        var own = K.leafy || K.bales, N = own ? 0 : 620;
        if (!own) { g.fillStyle = K.gap; g.fillRect(0, H * 0.52, W, H); }
        for (i = 0; i < N; i++) {
            // Back to front: the ones behind are in the others' shade.
            var near = i / N, x = rnd() * W, top = 10 + rnd() * rnd() * 46, lean = (rnd() - 0.4) * 16;
            g.globalAlpha = 1;
            for (var wx = -W; wx <= W; wx += W) {
                if (x + wx < -30 || x + wx > W + 30) continue;
                g.strokeStyle = near < 0.45 ? K.gap : K.stalk[i % 3];
                g.lineWidth = 1.5;
                g.beginPath(); g.moveTo(x + wx, H); g.quadraticCurveTo(x + wx, top + 30, x + wx + lean, top); g.stroke();
                g.fillStyle = near < 0.3 ? K.gap : K.stalk[(i + 1) % 3];
                if (oat) for (var o = 0; o < 6; o++) {       // a loose, hanging head
                    g.beginPath(); g.ellipse(x + wx + lean + (o % 2 ? 1 : -1) * (2 + o * 0.9), top + 2 + o * 3.4, 1.5, 3.1, (o % 2 ? -1 : 1) * 0.35, 0, 7); g.fill();
                } else {
                    g.beginPath(); g.ellipse(x + wx + lean * 1.15, top + 5, 2.5, 9, lean * 0.03, 0, 7); g.fill();
                }
            }
        }
        // Shade in among the stalks, over what is drawn.
        var sh = g.createLinearGradient(0, H * 0.25, 0, H);
        sh.addColorStop(0, 'rgba(30,26,10,0)'); sh.addColorStop(1, 'rgba(30,26,10,0.55)');
        g.globalCompositeOperation = 'source-atop'; g.fillStyle = sh; g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = 'source-over';
        return done();
    }
    /* Standing corn moves: the wind's waves run over it as light and dark, the
       same ones that go through the rough (DW.GUST), and the stalks bend with
       them. Broad patches besides, where it has grown thicker or been flattened. */
    function cropMat(map, cut, K) {
        var m = new THREE.MeshLambertMaterial({ map: map, vertexColors: true, alphaTest: cut, alphaToCoverage: !!cut });
        var gust = K.still ? '0.0' : K.leafy ? '0.4 * turfGust(vCropP)' : 'turfGust(vCropP)';
        m.onBeforeCompile = function (sh) {
            sh.uniforms.uGust = G3.draw.GUST;
            sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCropP;\n' + G3.shaders.GUST)
                .replace('#include <begin_vertex>', ['#include <begin_vertex>',
                    'vCropP = (modelMatrix * vec4(position, 1.0)).xz;',
                    // Rows in from the edge (`uv.x` past 500) sink into the sheet some way
                    // off, where each was a pale dash on the hillside.
                    cut ? 'if (uv.x > 500.0) transformed.y -= ' + (K.h * (K.tall || 0.9)).toFixed(4) + ' * uv.y * smoothstep(9.0, 20.0, distance(cameraPosition.xz, vCropP));\ntransformed.xz += uGust.xy * uv.y * (0.05 * ' + gust + (K.still ? '' : ' + 0.008 * sin(uGust.z * 2.3 + vCropP.x * 3.1 + vCropP.y * 2.3)') + ');' : ''].join('\n'));
            sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vCropP;\n' + G3.shaders.GUST)
                .replace('#include <color_fragment>', ['#include <color_fragment>',
                    'float cpB = sin(vCropP.x * 0.31 + 1.9 * sin(vCropP.y * 0.23)) * sin(vCropP.y * 0.37 + 1.6 * sin(vCropP.x * 0.17));',
                    'float cpS = sin(vCropP.x * 1.7 + 2.0 * sin(vCropP.y * 1.1)) * sin(vCropP.y * 2.1 + 1.7 * sin(vCropP.x * 0.9));',
                    'diffuseColor.rgb *= 0.96 + 0.09 * cpB + 0.05 * cpS + 0.34 * ' + gust + ';'].join('\n'));
        };
        m.customProgramCacheKey = function () { return 'crop' + (cut ? 1 : 0) + K.h + (K.still ? 's' : ''); };
        return m;
    }
    // Rows of standing stalks in from the edge, thinner the further in: they
    // break the sheet's top, which seen low from the hole was a tabletop.
    var EDGE_ROWS = [0, 0.09], STAND_ROWS = [0, 0.08, 0.2, 0.38, 0.62, 0.95, 1.4, 2, 2.8, 3.9, 5.3];
    var CELL = 2.6;
    function farmland(group, crops, hole, lineDist, y) {
        var kinds = {}, wood = new Tris(), bales = new Tris();
        // Where the property ends the field does not (render-horizon.js goes on with
        // it): no verge there and no stalks, or a green line lies across it.
        var Z = hole.horizon;
        function atEdge(x, z) {
            return !!Z && Math.min(x - Z.x0, Z.x0 + Z.w - x, z - Z.z0, Z.z0 + Z.d - z) < 0.12;
        }
        function toEdge(f, p) {
            if (Z) for (var i = 0; i < f.length; i++) {
                var lo = i % 2 ? Z.z0 : Z.x0, hi = lo + (i % 2 ? Z.d : Z.w);
                if (p[i] < lo + 0.3) f[i] = lo + 0.01;
                else if (p[i] > hi - 0.3) f[i] = hi - 0.01;
            }
            return f;
        }
        crops.forEach(function (c) {
            if (c.kind === 'pasture') return;       // grazed: the rough, behind a fence of its own
            var K = CROPS[c.kind], L = kinds[c.kind] || (kinds[c.kind] = { p: [], u: [], c: [], n: [], ep: [], eu: [], ec: [] });
            var f = toEdge(inset(c.p, VERGE), c.p), n = f.length / 2, best = 0, dx = 1, dz = 0, i, k;
            // Drilled along the longest side.
            for (i = 0; i < n; i++) {
                var q = (i + 1) % n, ex = f[q * 2] - f[i * 2], ez = f[q * 2 + 1] - f[i * 2 + 1], el = Math.hypot(ex, ez);
                if (el > best) { best = el; dx = ex / el; dz = ez / el; }
            }
            function tone(x, z) { return 0.82 + 0.3 * smooth(x * 0.09 + 7, z * 0.09) + 0.08 * smooth(x * 0.6, z * 0.6); }
            function vert(x, z) {
                var g = y(x, z), v = tone(x, z);
                L.p.push(x, (g === null ? 0 : g) + K.h, z);
                L.u.push((x * dz - z * dx) / TRAM, (x * dx + z * dz) / TRAM);
                L.c.push(v, v, v);
                L.n.push(0, 1, 0);
            }
            var b = c.box, cell = K.cell || CELL;
            for (var gx = b[0]; gx < b[2]; gx += cell) for (var gz = b[1]; gz < b[3]; gz += cell) {
                var r = cutTo(f, gx, gz, gx + cell, gz + cell), m = r.length / 2;
                if (m < 3) continue;
                var tris = m === 4 && Math.abs((r[4] - r[0]) * (r[5] - r[1])) > cell * cell * 0.99 ? [[0, 1, 2], [0, 2, 3]]
                    : THREE.ShapeUtils.triangulateShape(r.reduce(function (o, v, a) { if (a % 2) o.push(new THREE.Vector2(r[a - 1], v)); return o; }, []), []);
                tris.forEach(function (t) {
                    // Face up, whichever way the ring runs.
                    var up = (r[t[1] * 2] - r[t[0] * 2]) * (r[t[2] * 2 + 1] - r[t[0] * 2 + 1]) - (r[t[2] * 2] - r[t[0] * 2]) * (r[t[1] * 2 + 1] - r[t[0] * 2 + 1]);
                    (up > 0 ? [t[0], t[2], t[1]] : t).forEach(function (a) { vert(r[a * 2], r[a * 2 + 1]); });
                });
            }
            // Stalks round the edge, two deep, near the hole.
            if (K.stands || K.h > 0.05) (K.stands ? STAND_ROWS : EDGE_ROWS).forEach(function (into, row) {
                var e = row ? inset(f, into) : f, s = 0;
                for (i = 0; i < n; i++) {
                    var q = (i + 1) % n, ax = e[i * 2], az = e[i * 2 + 1], X = e[q * 2] - ax, Z = e[q * 2 + 1] - az, len = Math.hypot(X, Z), st = Math.max(1, Math.round(len / 0.9));
                    for (k = 0; k < st; k++) {
                        var x0 = ax + X * k / st, z0 = az + Z * k / st, x1 = ax + X * (k + 1) / st, z1 = az + Z * (k + 1) / st;
                        var s0 = s, s1 = s += len / st;
                        if (lineDist(x0, z0) > NEAR.crop || atEdge(x0, z0) && atEdge(x1, z1)) continue;
                        if (row > 2) {
                            // Each turned its own way, and none out over the far side of a narrow corner.
                            if (lineDist(x0, z0) > 40 || !P.inField([{ p: f, box: c.box }], (x0 + x1) / 2, (z0 + z1) / 2)) continue;
                            var tw = (hash(x0 * 3.1, z0 * 1.7) - 0.5) * 0.9, jx = (hash(z0, x0) - 0.5) * 0.5 * into, sx = x1 - x0, sz = z1 - z0;
                            x0 -= sz * jx; z0 += sx * jx; x1 = x0 + sx - sz * tw; z1 = z0 + sz + sx * tw;
                        }
                        var y0 = y(x0, z0), y1 = y(x1, z1);
                        if (y0 === null || y1 === null) continue;
                        var hh = K.h * (K.stands ? (K.tall || 1.3) + 0.22 * hash(x0, z1) : 1.1 + row * 0.1), v = tone(x0, z0) * (K.clods ? 0.55 : K.bales && row < 2 ? 0.66 : row > 2 ? 0.86 : row ? 1 : 0.92);
                        // Both ways round, as two faces: a double-sided one
                        // turns its normal over behind and goes dark.
                        var A = [x0, y0, z0, s0, 0], B = [x1, y1, z1, s1, 0], C = [x1, y1 + hh, z1, s1, 1], D = [x0, y0 + hh, z0, s0, 1];
                        [A, B, C, A, C, D, A, C, B, A, D, C].forEach(function (w) {
                            L.ep.push(w[0], w[1], w[2]);
                            L.eu.push(w[3] / 0.8 + row * 0.37 + (row > 2 ? 1000 : 0), w[4]);
                            L.ec.push(v, v, v);
                        });
                    }
                }
            });
            // Round bales left on the stubble.
            if (K.bales) for (var bx = b[0] + 5; bx < b[2]; bx += 11) for (var bz = b[1] + 5; bz < b[3]; bz += 11) {
                var px = bx + (hash(bx, bz) - 0.5) * 7, pz = bz + (hash(bz, bx) - 0.5) * 7, by = y(px, pz);
                if (by !== null && P.inField([{ p: f, box: b }], px, pz)) bale(bales, px, by, pz, hash(px, pz) * 6.283);
            }
            // The fence: wire on grey posts, and the club's white stakes. Not
            // where the next thing over is another field or the ground's edge.
            var pp = c.p, N = pp.length / 2, run = 0, stake = 1.5;
            for (i = 0; i < N; i++) {
                var j = (i + 1) % N, fx = pp[i * 2], fz = pp[i * 2 + 1], FX = pp[j * 2] - fx, FZ = pp[j * 2 + 1] - fz, FL = Math.hypot(FX, FZ);
                if (FL < 0.05) continue;
                var steps = Math.max(1, Math.round(FL / 0.75)), prev = null;
                for (k = 0; k <= steps; k++) {
                    var wx = fx + FX * k / steps, wz = fz + FZ * k / steps, ok = lineDist(wx, wz) < NEAR.fence;
                    if (ok) for (var sd = -1; sd <= 1; sd += 2) {
                        var ox = wx - FZ / FL * 0.8 * sd, oz = wz + FX / FL * 0.8 * sd;
                        if (P.inField([c], ox, oz)) continue;
                        if (P.inField(crops, ox, oz) || y(ox, oz) === null) ok = false;
                    }
                    var wy = ok ? y(wx, wz) : null;
                    if (wy === null || P.waterAt(hole, wx, wz)) { prev = null; continue; }
                    if (k) wood.box(wx, wy, wz, 0.02, 0.21, 0.02, 0, 0x8b8476);
                    if (prev) [0.1, 0.18].forEach(function (up) {
                        wood.quad([prev[0], prev[1] + up, prev[2]], [wx, wy + up, wz], [wx, wy + up + 0.006, wz], [prev[0], prev[1] + up + 0.006, prev[2]], 0x9a978f);
                    });
                    prev = [wx, wy, wz];
                    run += FL / steps;
                    if (k && run > stake) { stake = run + 4.5; wood.box(wx + 0.05, wy, wz + 0.05, 0.034, 0.27, 0.034, 0, 0xf1efe6); }
                }
            }
        });
        Object.keys(kinds).forEach(function (kind) {
            var L = kinds[kind];
            [[L.p, L.u, L.c, L.n, cropTops(kind), 0], [L.ep, L.eu, L.ec, null, cropEdge(kind), 0.4]].forEach(function (q, e) {
                if (!q[0].length) return;
                var g = new THREE.BufferGeometry();
                g.setAttribute('position', new THREE.Float32BufferAttribute(q[0], 3));
                g.setAttribute('uv', new THREE.Float32BufferAttribute(q[1], 2));
                g.setAttribute('color', new THREE.Float32BufferAttribute(q[2], 3));
                // The stalks take the light the sheet behind them takes.
                g.setAttribute('normal', new THREE.Float32BufferAttribute(q[3] || q[0].map(function (v, a) { return a % 3 === 1 ? 1 : 0; }), 3));
                g.computeBoundingSphere();
                var mesh = new THREE.Mesh(g, cropMat(q[4], q[5], CROPS[kind]));
                mesh.name = e ? 'scenery-crop-edge' : 'scenery-crop';
                mesh.receiveShadow = !e;
                mesh.renderOrder = 1.5;     // after the grass, like the ground
                group.add(mesh);
            });
        });
        wood.mesh(group, 'scenery-fence', false, true);
        bales.mesh(group, 'scenery-bales', true);
    }
    function bale(t, x, y, z, yaw) {
        var R = 0.125, L = 0.11, s = Math.sin(yaw), c = Math.cos(yaw), n = 12;
        function at(a, u) { var w = Math.cos(a) * R; return [x + u * s + w * c, y + R * 0.95 + Math.sin(a) * R, z + u * c - w * s]; }
        for (var i = 0; i < n; i++) {
            var a = i / n * 6.2832, b = (i + 1) / n * 6.2832;
            t.quad(at(a, -L), at(b, -L), at(b, L), at(a, L), i % 2 ? 0xc3a662 : 0xb89a57);
            t.tri(at(b, -L), at(a, -L), [x - L * s, y + R * 0.95, z - L * c], 0xd2b878);
            t.tri(at(a, L), at(b, L), [x + L * s, y + R * 0.95, z + L * c], 0xd2b878);
        }
    }

    /* ── long grass ─────────────────────────────────────────────────────

       What is never mown between the holes (`hay`, tools/trace-kit/land-use.py):
       pale, knee-high, with a clean edge where the mower turns. Crossed cards
       of standing stalks in one draw call, on the dry paint, which is all that
       shows far off. They part round the ball and along the eye's line to it
       as the turf does (render-grass.js, finShader), and sway with it. Looks
       only: a ball in there lies in the rough. */
    // Reeds stand twice as high, thinner, and nobody mows a lane through them.
    // Along a creek they stand in the water's edge, in beds with gaps between, and
    // the bank behind has sedge that gets lower and thinner out to the mown grass
    // (`bank`, by how far off the water is). One kind of card at one height from the
    // water to a ruled line on the lawn was a clipped hedge (the owner, Tyresö 7).
    var REEDS = { near: 30, step: 0.36, most: 2600, w: 0.56, h: 0.31, card: reedCard, wade: true, green: 0.75 };
    var SEDGE = { near: 30, step: 0.36, most: 3400, w: 0.62, h: 0.24, card: function () { return G3.shoreCard(); }, bank: true, green: 0.5 };
    // A whole bed of them, in summer: this year's green leaves among last year's straw.
    var REED_BED = { near: 30, step: 0.36, most: 6000, w: 0.5, h: 0.34, card: reedCard, mixed: 0.6 }, reedTex = null;
    var HAY = { near: 24, step: 0.27, most: 7000, w: 0.36, h: 0.125, far: '0.57, 0.505, 0.25', hem: 0.6 }, hayTex = null;
    // Wild grass in July: waist high at its best, plumes nodding all one way (Sönnertorp).
    var GOLD = { near: 26, step: 0.29, most: 7000, w: 0.64, h: 0.185, card: goldCard, one: true, far: '0.545, 0.455, 0.245', hem: 0.6 }, goldTex = null;
    // Heather is ankle to shin high, and as wide as it is close.
    var HEATHER = { near: 24, step: 0.32, most: 3500, w: 0.5, h: 0.085, off: 0.15, dark: 0.75, card: heatherCard }, heatherTex = null;
    /* Low bushes side on: dark wood at the foot, sprigs fanning up out of it,
       last year's flowers dry on some of the tips, a straw or two between. */
    function heatherCard() {
        if (heatherTex) return heatherTex;
        var W = 256, H = 128, cv = document.createElement('canvas'), g, i, rnd = seeded(307);
        var tones = ['#4a4a2c', '#57532f', '#3d3a26', '#5f4c3a', '#6a5a3c'], tips = ['#74555a', '#7a6450', '#686238'];
        cv.width = W; cv.height = H;
        g = G3.paper(cv);
        for (i = 0; i < 760; i++) {
            var x = W * (0.08 + 0.84 * rnd()), bush = 0.62 + 0.38 * Math.abs(Math.sin(x * 0.047 + 0.6)), mid = 1 - Math.pow(Math.abs(x / W - 0.5) * 2, 4);
            var top = H * (1 - (0.35 + 0.6 * rnd()) * bush * mid), lean = (rnd() - 0.5) * 40;
            g.strokeStyle = tones[Math.floor(rnd() * tones.length)];
            g.lineWidth = 1.3 + rnd() * 1.5;
            g.beginPath(); g.moveTo(x, H); g.quadraticCurveTo(x + lean * 0.2, (top + H) / 2, x + lean, top); g.stroke();
            g.fillStyle = tips[Math.floor(rnd() * tips.length)];
            if (rnd() < 0.4) { g.beginPath(); g.ellipse(x + lean, top + 4, 1.7, 5, lean * 0.014, 0, 7); g.fill(); }
        }
        g.strokeStyle = '#a8935c'; g.lineWidth = 1.3;
        for (i = 0; i < 9; i++) { var sx = W * (0.12 + 0.76 * rnd()); g.beginPath(); g.moveTo(sx, H); g.lineTo(sx + (rnd() - 0.5) * 30, H * (0.02 + 0.2 * rnd())); g.stroke(); }
        heatherTex = G3.paperTex(cv);
        heatherTex.anisotropy = 4;
        heatherTex.userData = { keep: true };
        return heatherTex;
    }
    /* Painted as hayCard is, back to front and in fine stems, but taller, in gold,
       and every plume hanging over the same way. In thick strokes at a quarter
       of the size it was a hedge of hooks near by and gravel some way off. */
    function goldCard() {
        if (goldTex) return goldTex;
        var W = 1024, H = 512, cv = document.createElement('canvas'), g, i, k, rnd = seeded(419);
        var LAYERS = [
            [300, 0.56, ['#2a2510', '#332c14', '#25260f'], 0],
            [330, 0.62, ['#57491f', '#4c4a1f', '#665526', '#42481d'], 0],
            [300, 0.86, ['#766234', '#85703c', '#686030'], 0.35],
            [330, 1.00, ['#a08650', '#b3985f', '#8c7444', '#c0a66e', '#7f7040'], 0.75]
        ];
        cv.width = W; cv.height = H;
        g = G3.paper(cv);
        g.lineCap = 'round';
        LAYERS.forEach(function (L) {
            for (i = 0; i < L[0]; i++) {
                var c = rnd(), u = (rnd() + rnd() + rnd()) / 1.5 - 1, mid = c < 0.4 ? 0.46 : c < 0.7 ? 0.23 : 0.69;
                var x = W * (mid + u * 0.21), high = L[1] * (0.34 + 0.6 * rnd()) * (c < 0.4 ? 1 : 0.86) * (1 - 0.45 * Math.abs(u)), top = H * (1 - Math.max(0.1, high));
                var lean = (46 + 90 * rnd() + u * 70) * high, plume = rnd() < L[3];
                g.strokeStyle = g.fillStyle = L[2][Math.floor(rnd() * L[2].length)];
                g.lineWidth = L[3] ? 1.4 + rnd() * 0.8 : 2.2 + rnd() * 1.8;
                g.beginPath(); g.moveTo(x, H); g.quadraticCurveTo(x + lean * 0.1, (top + H) / 2, x + lean, top); g.stroke();
                if (plume) for (k = 0; k < 13; k++) {
                    var t = k / 12, off = (k % 2 ? 1 : -1) * (0.8 + 2.4 * Math.sin(Math.PI * t));
                    g.beginPath(); g.ellipse(x + lean + 24 * t + off * 0.4, top - 5 * t + 17 * t * t + off, 4.6 - 1.4 * t, 1.35, 0.1 + 0.95 * t + (k % 2 ? 0.3 : -0.3), 0, 7); g.fill();
                }
            }
        });
        goldTex = G3.paperTex(cv);
        goldTex.anisotropy = 4;
        goldTex.userData = { keep: true };
        return goldTex;
    }
    /* One blade of grass or reed: broad below the middle, drawn out to a point
       that hangs over, its rib a shade lighter on one side. A line of one width
       with a round end is a noodle. */
    function blade(g, x, y, tx, ty, w, tone, rib, droop) {
        var mx = x + (tx - x) * 0.3, my = y + (ty - y) * 0.85 - droop;
        g.fillStyle = tone;
        g.beginPath(); g.moveTo(x - w * 0.35, y); g.quadraticCurveTo(mx - w, my, tx, ty); g.quadraticCurveTo(mx + w, my + w * 0.6, x + w * 0.35, y); g.fill();
        if (!rib) return;
        g.fillStyle = rib;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(mx + w * 0.1, my + w * 0.3, tx, ty); g.quadraticCurveTo(mx + w * 0.8, my + w * 0.55, x + w * 0.3, y); g.fill();
    }
    // The shade down among the stems, deepest at the ground or the water.
    function footShade(g, W, H, high) {
        var f = g.createLinearGradient(0, H, 0, H * (1 - high));
        f.addColorStop(0, 'rgba(18,22,10,0.86)'); f.addColorStop(0.35, 'rgba(24,30,12,0.5)'); f.addColorStop(1, 'rgba(24,30,12,0)');
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = f; g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = 'source-over';
    }
    /* Reeds side on, painted from the back forwards: dark stems inside, then
       straight stems with long leaves standing out to both sides, and a loose
       plume hanging over from the tallest. A card is under three metres wide, so
       a stem is 5 mm at two pixels. */
    function reedCard() {
        if (reedTex) return reedTex;
        var W = 1024, H = 512, cv = document.createElement('canvas'), g, i, k, rnd = seeded(523);
        var LAYERS = [
            [110, 0.74, ['#2c2f17', '#35331b', '#262b14'], ['#2e371a', '#37401d', '#2a3018']],
            [90, 0.88, ['#6d6237', '#7b6c3e', '#5f5a31'], ['#4a5a28', '#566630', '#646a36']],
            [85, 1.0, ['#a08c58', '#8c7a48', '#b09c68'], ['#68783a', '#7a8644', '#5c6e32', '#958a50']]
        ];
        cv.width = W; cv.height = H;
        g = G3.paper(cv);
        LAYERS.forEach(function (L, n) {
            for (i = 0; i < L[0]; i++) {
                var u = rnd() * 2 - 1, x = W * (0.5 + 0.38 * u), top = H * (1 - L[1] * (0.5 + 0.42 * rnd()) * (1 - 0.18 * u * u)), lean = u * 26 + (rnd() - 0.4) * 44;
                g.strokeStyle = L[2][i % 3]; g.lineWidth = 2 + rnd() * 1.2;
                // Every card is let down into the ground unevenly, or its foot is a ruled line.
                var foot = H - 26 * rnd() * rnd();
                g.beginPath(); g.moveTo(x, foot); g.quadraticCurveTo(x, (top + H) / 2, x + lean, top); g.stroke();
                for (k = 0; k < 5; k++) {
                    var t = 0.2 + 0.72 * rnd(), lx = x + lean * t * t, ly = foot + (top - foot) * t, sd = (k + i) % 2 ? -1 : 1, ln = 34 + rnd() * 62;
                    blade(g, lx, ly, lx + sd * ln, ly - ln * (0.15 + rnd() * 0.75), 3.2 + rnd() * 2.6, L[3][Math.floor(rnd() * L[3].length)], n ? 'rgba(205,205,140,0.22)' : null, ln * 0.16);
                }
                if (n && rnd() < 0.42) {
                    g.strokeStyle = rnd() < 0.5 ? '#6d5438' : '#8a7250'; g.lineWidth = 1.7;
                    for (k = 0; k < 16; k++) {
                        var py = top + k * 2.6, px = x + lean * (1 - k * 0.006), hang = 4 + k * 0.75 * rnd() + 3 * rnd();
                        g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + hang * 0.6, py - 1, px + hang + 3, py + 7 + 6 * rnd()); g.stroke();
                        if (k % 2) { g.beginPath(); g.moveTo(px, py); g.lineTo(px - hang * 0.5, py + 7); g.stroke(); }
                    }
                }
            }
        });
        footShade(g, W, H, 0.5);
        reedTex = G3.paperTex(cv);
        reedTex.anisotropy = 4;
        reedTex.userData = { keep: true };
        return reedTex;
    }
    /* What stands along a bank, a ditch or a stream: long blades out of several
       tussocks, dark at the foot, last year's straw between and a few brown
       heads above. Ragged, open at the sides, and rooted along the whole foot:
       round-footed and full to the edges, they were pompoms on a string. */
    var shoreTex = null;
    G3.shoreCard = function () {
        if (shoreTex) return shoreTex;
        var W = 1024, H = 512, cv = document.createElement('canvas'), g, i, k, rnd = seeded(877);
        // Where it grows, how wide and how tall: one big tuft, and lesser ones off its middle.
        var TUFTS = [[0.44, 0.13, 1, 0.5], [0.66, 0.09, 0.72, 0.22], [0.25, 0.08, 0.56, 0.16], [0.83, 0.06, 0.4, 0.12]];
        var LAYERS = [
            [260, 0.62, ['#1d2612', '#242e15', '#192010'], 7],
            [330, 0.84, ['#3a4a22', '#445427', '#31401d'], 5],
            [330, 0.96, ['#4f6130', '#43562a', '#5d6b38', '#6f6c3f'], 4]
        ];
        cv.width = W; cv.height = H;
        g = G3.paper(cv);
        g.lineCap = 'round';
        LAYERS.forEach(function (L) {
            for (i = 0; i < L[0]; i++) {
                var c = rnd(), q = 0, T;
                while (q < 3 && c > TUFTS[q][3]) c -= TUFTS[q++][3];
                T = TUFTS[q];
                var u = rnd() + rnd() - 1, x = W * (T[0] + T[1] * u), tall = T[2] * L[1] * (0.3 + 0.68 * rnd()), lean = (u * 210 + (rnd() - 0.5) * 190) * tall;
                blade(g, x, H - 70 * T[2] * u * u * (0.4 + rnd()), x + lean, H * (1 - tall) + Math.abs(lean) * 0.22, L[3] + rnd() * 2.5, L[2][Math.floor(rnd() * L[2].length)], null, 10 + rnd() * 34);
            }
        });
        for (i = 0; i < 9; i++) {
            var sx = W * (0.36 + 0.18 * rnd()), st = H * (0.03 + 0.2 * rnd()), sl = (rnd() - 0.5) * 120;
            g.strokeStyle = '#6b6f3a'; g.lineWidth = 2;
            g.beginPath(); g.moveTo(sx, H); g.quadraticCurveTo(sx, (st + H) / 2, sx + sl, st); g.stroke();
            g.fillStyle = i % 3 ? '#665236' : '#857450';
            for (k = 0; k < 11; k++) { g.beginPath(); g.ellipse(sx + sl * (1 - k * 0.012) + (k % 2 ? 2.2 : -2.2), st + k * 4, 1.6, 4.4, k % 2 ? -0.4 : 0.4, 0, 7); g.fill(); }
        }
        footShade(g, W, H, 0.6);
        shoreTex = G3.paperTex(cv);
        shoreTex.anisotropy = 4;
        shoreTex.userData = { keep: true };
        return shoreTex;
    };
    /* One tussock and what grows round it, painted from the back forwards and
       finer than its neighbours: a card is two metres wide, so a stem is 3 mm at
       two pixels. The foot is dark and spreads out of the middle. Painted out
       to both sides, every card met the ground in a straight line and the gaps
       between them were boxes; and all in one tone, the stems ran together
       into a pale sheet. */
    function hayCard() {
        if (hayTex) return hayTex;
        var W = 1024, H = 512, cv = document.createElement('canvas'), g, i, k, rnd = seeded(211);
        // Back to front: the shade inside, the leaves, the stems in the sun.
        var LAYERS = [
            [300, 0.62, ['#23270f', '#2c2c14', '#1e240d'], 0],
            [340, 0.66, ['#41481d', '#504e22', '#5a5528', '#3a421a'], 0],
            [300, 0.84, ['#645a2b', '#746535', '#565a27'], 0.25],
            [330, 1.00, ['#8c7440', '#a0874f', '#7a6838', '#ad9760', '#6d6632'], 0.6]
        ];
        cv.width = W; cv.height = H;
        g = G3.paper(cv);
        g.lineCap = 'round';
        LAYERS.forEach(function (L) {
            for (i = 0; i < L[0]; i++) {
                // Three tussocks to a card, the middle one the biggest.
                var c = rnd(), u = (rnd() + rnd() + rnd()) / 1.5 - 1, mid = c < 0.5 ? 0.5 : c < 0.75 ? 0.24 : 0.77, x = W * (mid + u * (c < 0.5 ? 0.18 : 0.13));
                var out = u, high = L[1] * (0.42 + 0.54 * rnd()) * (c < 0.5 ? 1 : 0.8) * (1 - 0.35 * Math.abs(out)), top = H * (1 - Math.max(0.1, high));
                var lean = out * 150 * high + (rnd() - 0.5) * 120 * high, stem = rnd() < L[3];
                g.strokeStyle = g.fillStyle = L[2][Math.floor(rnd() * L[2].length)];
                g.lineWidth = L[3] ? 1.5 + rnd() * 0.9 : 2.2 + rnd() * 2;
                g.beginPath(); g.moveTo(x, H); g.quadraticCurveTo(x + lean * 0.12, (top + H) / 2, x + lean, top + (stem ? 0 : 10 * rnd())); g.stroke();
                // A loose, narrow head, nodding the way the stem leans.
                if (stem) for (k = 0; k < 9; k++) {
                    g.beginPath(); g.ellipse(x + lean * (1 - k * 0.02) + (k % 2 ? 1.7 : -1.7) * (0.4 + k * 0.09), top + k * 4.6, 1.5, 4.4, lean * 0.006 + (k % 2 ? -0.35 : 0.35), 0, 7); g.fill();
                }
            }
        });
        hayTex = G3.paperTex(cv);
        hayTex.anisotropy = 4;
        hayTex.userData = { keep: true };
        return hayTex;
    }
    function longGrass(group, rings, hole, lineDist, y, meadow, kind, lush) {
        var K = kind || HAY, off = K.off || 0.4, spots = [], i, k;     // `off`: how far it keeps from mown ground
        rings.forEach(function (f) {
            var b = [Infinity, Infinity, -Infinity, -Infinity], q = [{ p: f, box: b }];
            f.forEach(function (v, n) { b[n % 2] = Math.min(b[n % 2], v); b[2 + n % 2] = Math.max(b[2 + n % 2], v); });
            for (var gx = Math.floor(b[0] / K.step); gx * K.step < b[2]; gx++) for (var gz = Math.floor(b[1] / K.step); gz * K.step < b[3]; gz++) {
                var x = (gx + hash(gx, gz)) * K.step, z = (gz + hash(gz, gx + 9)) * K.step, d = lineDist(x, z);
                // Thinner the further off, where the paint does the work.
                if (d > K.near || hash(gx + 5, gz * 3) < d / K.near - 0.35 || !P.inField(q, x, z)) continue;
                // A meadow grows in drifts, thick here and open there: evenly spread it was a pattern.
                var drift = meadow && !lush ? smooth(x * 0.62 + 4, z * 0.62) * 0.65 + smooth(x * 1.7, z * 1.7 + 8) * 0.35 : 1;
                if (hash(gz + 2, gx * 5) > 1.9 * drift - 0.22) continue;
                var hem = 1;
                if (K.hem && !lush) for (hem = i = 0; i < 6; i++) hem += P.inField(q, x + K.hem * Math.sin(i * 1.047), z + K.hem * Math.cos(i * 1.047)) ? 1 / 6 : 0;
                spots.push([d, x, z, hem, drift]);
            }
        });
        spots.sort(function (a, b) { return a[0] - b[0]; });
        spots = spots.slice(0, K.most);
        // Off the verge the paint leaves along a path (`grow`), or they stand on mown turf there.
        var lanes = [];
        ((hole.scenery && hole.scenery.paths) || []).forEach(function (p) {
            for (var l = p[2], at = 0; at + 3 < l.length; at += 2) lanes.push([l[at], l[at + 1], l[at + 2] - l[at], l[at + 3] - l[at + 1], p[0] / 2 + EDGE + 0.45]);
        });
        spots = spots.filter(function (s) {
            return !lanes.some(function (l) {
                var px = s[1] - l[0], pz = s[2] - l[1], t = Math.max(0, Math.min(1, (px * l[2] + pz * l[3]) / (l[2] * l[2] + l[3] * l[3] || 1e-6)));
                px -= l[2] * t; pz -= l[3] * t;
                return px * px + pz * pz < l[4] * l[4];
            });
        });
        function wetAt(x, z) { var w = P.waterAt(hole, x, z), g = w && y(x, z); return !!w && (g === null || g < w.y); }
        // How far to the water's edge, in steps: 0 in it, 3 well up on the lawn.
        function offWater(x, z) {
            if (wetAt(x, z)) return 0;
            for (var r = 1; r < 3; r++) for (var i = 0; i < 6; i++) if (wetAt(x + r * 0.32 * Math.sin(i * 1.047), z + r * 0.32 * Math.cos(i * 1.047))) return r;
            return 3;
        }
        function rough(x, z) { var t = P.surfaceTop(hole, x, z); return !t || t.pad.kind === 'rough'; }
        var pos = [], uv = [], col = [], nor = [], idx = [], n = 0;
        spots.forEach(function (s) {
            var x = s[1], z = s[2], g = y(x, z), w = P.waterAt(hole, x, z);
            if (w && g !== null && g > w.y) w = null;     // the box round a lake, not the lake
            // `lush` reeds wade: out from the bank, and thinner the deeper it is.
            if (lush && w && g !== null && w.y - g < 0.1 + 0.12 * hash(z, x + 3)) g = w.y;
            else if (w) return;
            // Never on mown ground, whatever the trace says: from the air a
            // green in April is as pale as straw (Falsterbo 12).
            if (g === null || !rough(x, z) || !rough(x + off, z + off) || !rough(x - off, z - off)) return;
            // `one`: the wind has laid it all one way, give or take.
            var a = K.one ? -1.27 + 0.9 * (hash(x, z) - 0.5) : hash(x, z) * 3.1416, big = 0.72 + 0.5 * smooth(x * 0.8, z * 0.8) + 0.25 * hash(z, x), v = 0.78 + 0.3 * smooth(x * 0.35 + 3, z * 0.35);
            if (meadow && !lush) big *= 0.45 + 1.15 * s[4];
            // The card is straw; a meadow's is turned green, unevenly.
            var gr = lush ? hash(x + 2, z) < 0.12 ? 0.85 : 1.35 : meadow ? 0.15 + 0.6 * smooth(x * 0.22 + 7, z * 0.22) + 0.2 * hash(x, z + 4) : K.mixed ? K.mixed * smooth(x * 0.3 + 7, z * 0.3) : 0;
            if (lush) {
                gr = K.green * (0.75 + 0.5 * smooth(x * 0.5 + 2, z * 0.5));
                var far = offWater(x, z), bed = smooth(x * 0.55 + 11, z * 0.55) * 0.7 + smooth(x * 1.9, z * 1.9 + 5) * 0.3;
                if (K.wade) {
                    if (far > 1 || hash(z + 3, x) > 2.6 * bed - 0.75) return;
                    big = (0.5 + 0.75 * bed) * (0.82 + 0.4 * hash(x, z + 6)) * (far ? 0.85 : 1);
                } else {
                    if (!far || hash(z + 3, x) > [0, 1, 0.75, 0.3][far] * (0.45 + bed)) return;
                    big = [0, 0.95, 0.68, 0.42][far] * (0.6 + 0.5 * bed) * (0.75 + 0.55 * hash(x, z + 6));
                }
            }
            if (K.dark) v *= K.dark;
            // Lower and thinner towards the edge (`hem`), or a field ends like a hedge.
            if (s[3] < 1) {
                if (hash(z + 1, x) > 0.45 + 0.6 * s[3]) return;
                big *= 0.5 + 0.5 * s[3];
            }
            for (k = 0; k < 2; k++, a += 1.57) {
                var dx = Math.sin(a) * K.w * big / 2, dz = Math.cos(a) * K.w * big / 2, h = K.h * big;
                pos.push(x - dx, g - 0.01, z - dz, x + dx, g - 0.01, z + dz, x + dx, g + h, z + dz, x - dx, g + h, z - dz);
                uv.push(0, 0, 1, 0, 1, 1, 0, 1);
                for (i = 0; i < 4; i++) {
                    var foot = i < 2 ? 0.62 : 1;     // shaded at the root
                    col.push(v * foot * (1 - (meadow ? 0.44 : 0.34) * gr), v * foot * (1 - 0.1 * gr), v * foot * 0.97 * (1 - (meadow ? 0.38 : 0.3) * gr));
                    nor.push(0, 1, 0);
                }
                // Both ways round: a double-sided face goes dark behind.
                idx.push(n, n + 1, n + 2, n, n + 2, n + 3, n, n + 2, n + 1, n, n + 3, n + 2);
                n += 4;
            }
        });
        if (!n) return;
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.setIndex(idx);
        geo.computeBoundingSphere();
        var m = new THREE.Mesh(geo, G3.render.standingGrass((K.card || hayCard)(), K.far));
        m.name = 'scenery-hay';
        m.receiveShadow = true;
        m.renderOrder = 1.6;        // after the turf it stands in
        group.add(m);
    }

    /* ── one mesh of flat-shaded, painted triangles ─────────────────────── */

    function Tris() { this.p = []; this.c = []; this.soft = []; this.round = []; this.s = []; this.clad = 0; this.panes = {}; }
    /* What a face is clad in (`clad` while it is laid, `aClad` in the mesh):
       boards up to 1, by how plainly they show, tiles 2, sheet metal 3, a barred
       window 4 and plain glass 5 (`pane`). Drawn
       in the shader off the place in the world, so a wall costs no texture, no
       draw and no triangle, and each fades out before it is finer than a pixel. */
    function cladOf(hex, roof) {
        var r = hex >> 16, g = hex >> 8 & 255, b = hex & 255;
        if (roof) return r > b * 1.3 ? 2 : 3;
        return r > g * 1.5 || r + g + b < 330 ? 1 : 0.4;    // red or dark: wood. Pale may be plaster.
    }
    G3.cladOf = cladOf;
    function cladding(m) {
        m.onBeforeCompile = function (sh) {
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec3 aClad;\nvarying vec3 vClad3;\n#define vClad vClad3.x\nvarying vec3 vCladP;\nvarying vec3 vCladN;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvClad3 = aClad;\n\tvCladP = (modelMatrix * vec4(position, 1.0)).xyz;\n\tvCladN = normal;');
            sh.fragmentShader = sh.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vClad3;\n#define vClad vClad3.x\nvarying vec3 vCladP;\nvarying vec3 vCladN;')
                .replace('#include <color_fragment>', ['#include <color_fragment>',
                    'vec2 cdT = normalize(vec2(vCladN.z, -vCladN.x) + 1e-5);',
                    'float cdU = dot(vCladP.xz, cdT), cdV = vCladP.y / max(0.15, sqrt(1.0 - min(0.98, vCladN.y * vCladN.y)));',
                    'float cdPu = fwidth(cdU), cdPv = fwidth(cdV);',                 // how much of each a pixel spans
                    'if (vClad > 0.1) {',
                    '  float cdK = 1.0;',
                    // Weather, in blotches of a few metres drawn out down the slope: seen
                    // from far off too, where the boards and tiles have faded to one tone.
                    '  float cdZ = 0.5 + 0.25 * (sin(cdU * 3.1 + 1.7 * sin(cdV * 1.9 + cdU)) + sin(cdU * 9.7 + 2.0 * sin(cdV * 3.3)) * (0.6 + 0.4 * sin(cdV * 5.0)));',
                    '  if (vClad < 1.5) {',
                    // Broad boards, each its own shade, with a lath and its shadow over the joint.
                    '    float cdB = cdU / 0.062, cdF = fract(cdB);',
                    '    float cdG = 0.24 * fract(sin(floor(cdB) * 12.99) * 437.58) - 0.06 - 0.5 * smoothstep(0.70, 0.76, cdF) * (1.0 - smoothstep(0.84, 0.90, cdF)) + 0.16 * smoothstep(0.88, 0.92, cdF);',
                    '    cdK += cdG * vClad * (1.0 - smoothstep(0.007, 0.024, cdPu)) - 0.26 * cdZ * vClad + 0.08;',
                    '  } else if (vClad < 2.5) {',
                    // Rows of tiles, bowed across, a shadow under each row's edge.
                    '    float cdR = cdV / 0.085, cdC = cdU / 0.06, cdS = fract(cdR);',
                    '    float cdH = fract(sin(dot(floor(vec2(cdR, cdC)), vec2(12.99, 78.23))) * 437.58);',
                    '    cdK += (0.26 * (cdH - 0.5) - 0.36 * (1.0 - smoothstep(0.08, 0.30, cdS)) + 0.08) * (1.0 - smoothstep(0.014, 0.045, cdPv));',
                    // Old clay: soot and lichen over it, and a lot less orange than new.
                    '    diffuseColor.rgb = mix(diffuseColor.rgb * 0.80, vec3(0.105, 0.075, 0.052), 0.22 + 0.42 * cdZ);',
                    '    cdK += 0.18 * cos(cdC * 6.2832) * (1.0 - smoothstep(0.012, 0.030, cdPu));',
                    '  } else if (vClad > 3.5) {',
                    /* Glass: the sky over a dark line of trees, stronger the more
                       aslant it is seen, and white bars, the cross of them where
                       `pane` put the origin of the other two. */
                    '    vec3 cdE = normalize(vCladP - cameraPosition), cdN = normalize(vCladN);',
                    '    vec3 cdO = reflect(cdE, cdN);',
                    '    float cdA = 1.0 - abs(dot(cdE, cdN)), cdY = cdO.y - 0.07 - 0.03 * sin(cdO.x * 13.0 + vCladP.y) - 0.02 * sin(cdO.z * 31.0);',
                    '    vec3 cdSky = mix(vec3(0.05, 0.075, 0.055), mix(vec3(0.60, 0.66, 0.70), vec3(0.30, 0.43, 0.58), smoothstep(0.05, 0.6, cdY)), smoothstep(0.0, 0.03, cdY));',
                    '    diffuseColor.rgb = mix(diffuseColor.rgb, cdSky, 0.22 + 0.6 * cdA * cdA);',
                    '    if (vClad < 4.5) {',
                    '      vec2 cdQ = abs(vClad3.yz);',
                    '      float cdW = max(0.0065, 0.5 * fwidth(vClad3.y));',
                    '      float cdX = max(1.0 - smoothstep(cdW, cdW * 1.6, cdQ.x), 1.0 - smoothstep(cdW, cdW * 1.6, cdQ.y));',
                    '      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.505, 0.45), cdX * min(1.0, 0.0065 / cdW));',
                    '    }',
                    '  } else {',
                    // Sheet metal, a standing seam to every half metre.
                    '    float cdM = fract(cdU / 0.11);',
                    '    cdK += (0.25 * smoothstep(0.86, 0.90, cdM) - 0.32 * smoothstep(0.70, 0.76, cdM) * (1.0 - smoothstep(0.86, 0.90, cdM))) * (1.0 - smoothstep(0.012, 0.045, cdPu));',
                    '  }',
                    '  diffuseColor.rgb *= cdK;',
                    '}'].join('\n'));
        };
        m.customProgramCacheKey = function () { return 'clad'; };
    }
    // Rounds one stretch of the mesh off: corners that meet share a normal and a colour.
    function soften(at, from, to) {
        var sum = {}, P = at.position, i, k;
        function key(i) { return Math.round(P.getX(i) * 500) + ',' + Math.round(P.getY(i) * 500) + ',' + Math.round(P.getZ(i) * 500); }
        for (i = from; i < to; i++) {
            var q = sum[k = key(i)] || (sum[k] = [0, 0, 0, 0, 0, 0, 0]);
            q[0] += at.normal.getX(i); q[1] += at.normal.getY(i); q[2] += at.normal.getZ(i);
            q[3] += at.color.getX(i); q[4] += at.color.getY(i); q[5] += at.color.getZ(i); q[6]++;
        }
        for (i = from; i < to; i++) {
            q = sum[key(i)];
            var L = Math.hypot(q[0], q[1], q[2]) || 1;
            at.normal.setXYZ(i, q[0] / L, q[1] / L, q[2] / L);
            at.color.setXYZ(i, q[3] / q[6], q[4] / q[6], q[5] / q[6]);
        }
    }
    var _c;
    Tris.prototype.tri = function (a, b, c, hex, k) {
        _c.setHex(hex).multiplyScalar(k || 1);
        this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        for (var i = 0; i < 3; i++) this.c.push(_c.r, _c.g, _c.b);
        this.s.push(this.clad);
    };
    Tris.prototype.quad = function (a, b, c, d, hex, k) { this.tri(a, b, c, hex, k); this.tri(a, c, d, hex, k); };
    // A window, a and b its foot and c and d over them: barred, or `plain`.
    Tris.prototype.pane = function (a, b, c, d, hex, plain) {
        var w = Math.hypot(b[0] - a[0], b[2] - a[2]) / 2, h = d[1] - a[1], n = this.s.length, was = this.clad;
        this.clad = plain || w > 0.16 ? 5 : 4;
        this.quad(a, b, c, d, hex);
        this.clad = was;
        this.panes[n] = [-w, -h * 0.62, w, -h * 0.62, w, h * 0.38];
        this.panes[n + 1] = [-w, -h * 0.62, w, h * 0.38, -w, h * 0.38];
    };
    // A box `l` along yaw, `w` across, standing on y; no underside.
    Tris.prototype.box = function (x, y, z, w, h, l, yaw, hex) {
        var s = Math.sin(yaw), c = Math.cos(yaw), q = [];
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (e) {
            q.push([x + e[0] * w / 2 * c + e[1] * l / 2 * s, z - e[0] * w / 2 * s + e[1] * l / 2 * c]);
        });
        for (var i = 0; i < 4; i++) {
            var a = q[i], b = q[(i + 1) % 4];
            this.quad([b[0], y, b[1]], [a[0], y, a[1]], [a[0], y + h, a[1]], [b[0], y + h, b[1]], hex);
        }
        this.quad([q[0][0], y + h, q[0][1]], [q[3][0], y + h, q[3][1]], [q[2][0], y + h, q[2][1]], [q[1][0], y + h, q[1][1]], hex);
    };
    Tris.prototype.mesh = function (group, name, cast, both, skin) {
        if (!this.p.length) return null;
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.computeVertexNormals();
        this.soft.forEach(function (r) { soften(g.attributes, r[0], r[1]); });
        // Corners that brought a normal of their own: index, x, y, z.
        for (var i = 0, r = this.round, N = g.attributes.normal; i < r.length; i += 4) N.setXYZ(r[i], r[i + 1], r[i + 2], r[i + 3]);
        if (skin) {
            // Laid on slantwise, so no side of a stone is drawn out into streaks.
            var uv = new Float32Array(this.p.length / 3 * 2);
            for (i = 0; i < uv.length / 2; i++) {
                uv[i * 2] = this.p[i * 3] * 2.2 + this.p[i * 3 + 1] * 1.3;
                uv[i * 2 + 1] = this.p[i * 3 + 2] * 2.2 + this.p[i * 3 + 1] * 1.7;
            }
            g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        }
        g.computeBoundingSphere();
        var m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, map: skin || null, side: both ? THREE.DoubleSide : THREE.FrontSide }));
        if (this.s.some(function (v) { return v > 0; })) {
            var clad = new Float32Array(this.s.length * 9);
            for (i = 0; i < this.s.length; i++) {
                for (var k = 0, q = this.panes[i]; k < 3; k++) {
                    clad[i * 9 + k * 3] = this.s[i];
                    if (q) { clad[i * 9 + k * 3 + 1] = q[k * 2]; clad[i * 9 + k * 3 + 2] = q[k * 2 + 1]; }
                }
            }
            g.setAttribute('aClad', new THREE.BufferAttribute(clad, 3));
            cladding(m.material);
        }
        m.name = name;
        m.castShadow = !!cast;
        m.receiveShadow = true;
        group.add(m);
        return m;
    };

    /* A stone: worn round with a few flat cheeks, as the ice left them, dark
       and damp at its foot, moss lying on top of some. Six shapes are worked
       out once, coarse and fine (`big`), without the underside nobody sees;
       each stone is one of them turned, stretched and shaded. */
    var STONES = 6, stoneShapes = null;
    function stoneShape(detail, seed) {
        var at = new THREE.IcosahedronGeometry(1, detail).attributes.position, rnd = seeded(seed * 97 + 13), cuts = [], pts = [], sum = {}, i, k;
        for (i = 0; i < 5; i++) {
            var a = rnd() * 6.283, up = rnd() * 0.9 - 0.1, f = Math.sqrt(1 - up * up);
            cuts.push([Math.cos(a) * f, up, Math.sin(a) * f, 0.62 + rnd() * 0.22]);
        }
        function key(q) { return q.map(function (n) { return Math.round(n * 200); }).join(); }
        for (i = 0; i < at.count; i++) {
            var q = [at.getX(i), at.getY(i), at.getZ(i)];
            // Each cheek planes off most of what stands outside it.
            cuts.forEach(function (c) {
                var over = q[0] * c[0] + q[1] * c[1] + q[2] * c[2] - c[3];
                if (over > 0) for (k = 0; k < 3; k++) q[k] -= c[k] * over * 0.85;
            });
            k = 0.94 + 0.12 * hash(Math.round(at.getX(i) * 9) + seed * 7, Math.round(at.getY(i) * 9) * 3 + Math.round(at.getZ(i) * 9));
            pts.push([q[0] * k, q[1] * k, q[2] * k]);
        }
        var tris = [];
        for (i = 0; i < pts.length; i += 3) {
            var p = [pts[i], pts[i + 1], pts[i + 2]];
            if (Math.max(p[0][1], p[1][1], p[2][1]) < -0.2) continue;
            var u = [0, 1, 2].map(function (j) { return p[1][j] - p[0][j]; }), v = [0, 1, 2].map(function (j) { return p[2][j] - p[0][j]; });
            var n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
            p.forEach(function (q) { var s = sum[key(q)] || (sum[key(q)] = [0, 0, 0]); for (k = 0; k < 3; k++) s[k] += n[k]; });
            tris.push([p, n]);
        }
        var out = [];
        tris.forEach(function (t) {
            var l = Math.hypot(t[1][0], t[1][1], t[1][2]) || 1;
            t[0].forEach(function (q) {
                // Mostly round, a little of the face left in it.
                var s = sum[key(q)], m = Math.hypot(s[0], s[1], s[2]) || 1;
                out.push([q[0], q[1], q[2], s[0] / m * 0.75 + t[1][0] / l * 0.25, s[1] / m * 0.75 + t[1][1] / l * 0.25, s[2] / m * 0.75 + t[1][2] / l * 0.25]);
            });
        });
        return out;
    }
    var ROCKS = [0x57554e, 0x4f4e4b, 0x5d574c, 0x4a4b4a], MOSS = 0x3b4a1e;
    function shapes(fine) {
        if (!stoneShapes) stoneShapes = [0, 1, 3].map(function (d) {
            var all = [];
            for (var i = 0; i < STONES; i++) all.push(stoneShape(d, i + 1));
            return all;
        });
        return stoneShapes[+fine || 0];        // 2: a boulder taller than the ball's lob
    }
    function stone(t, x, y, z, r, tall, rnd, moss, big, tint) {
        if (!stone.base) { stone.base = new THREE.Color(); stone.moss = new THREE.Color(MOSS); }
        var shape = shapes(big)[Math.floor(rnd() * STONES)], yaw = rnd() * 6.283, s = Math.sin(yaw), c = Math.cos(yaw);
        var ax = (0.85 + rnd() * 0.45) * r, az = (0.75 + rnd() * 0.4) * r, ay = tall * r, tone = 0.75 + rnd() * 0.45, B = stone.base, M = stone.moss;
        B.setHex(tint !== undefined ? tint : ROCKS[Math.floor(rnd() * ROCKS.length)]);
        for (var i = 0; i < shape.length; i++) {
            var q = shape[i], px = q[0] * ax, pz = q[2] * az, nx = q[3] / ax, ny = q[4] / ay, nz = q[5] / az, L = Math.hypot(nx, ny, nz) || 1;
            var foot = Math.max(0, Math.min(1, (q[1] + 0.15) / 0.55)), k = tone * (0.5 + 0.5 * foot);
            var m = moss ? Math.max(0, Math.min(1, (q[4] - 0.45) * 2.6 + hash(Math.round(q[0] * 8) * 7 + Math.round(q[2] * 8), Math.round(yaw * 50) + Math.round(q[1] * 8)) * 0.5 - 0.25)) : 0;
            t.p.push(x + px * c + pz * s, y + q[1] * ay, z - px * s + pz * c);
            t.c.push((B.r * (1 - m) + M.r * m) * k, (B.g * (1 - m) + M.g * m) * k, (B.b * (1 - m) + M.b * m) * k);
            t.round.push(t.p.length / 3 - 1, (nx * c + nz * s) / L, ny / L, (nz * c - nx * s) / L);
        }
    }
    // The speckle of granite, for a mesh of stones (Tris.mesh, `skin`).
    var granite = null;
    function stoneSkin() {
        if (granite) return granite;
        var N = 128, cv = document.createElement('canvas'), rnd = seeded(77);
        cv.width = cv.height = N;
        var g = G3.paper(cv), i;
        g.fillStyle = '#e2e2de';
        g.fillRect(0, 0, N, N);
        function dab(x, y, r, style) {
            g.fillStyle = style;
            for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) { g.beginPath(); g.arc(x + a * N, y + b * N, r, 0, 6.283); g.fill(); }
        }
        for (i = 0; i < 60; i++) dab(rnd() * N, rnd() * N, 5 + rnd() * 12, rnd() < 0.5 ? 'rgba(90,88,84,0.12)' : 'rgba(255,255,248,0.12)');
        for (i = 0; i < 900; i++) dab(rnd() * N, rnd() * N, 0.5 + rnd() * 0.9, rnd() < 0.55 ? 'rgba(58,56,54,0.45)' : 'rgba(255,252,244,0.5)');
        // Crusts of pale lichen.
        for (i = 0; i < 9; i++) {
            var x = rnd() * N, y = rnd() * N, r = 2 + rnd() * 4;
            for (var j = 0; j < 14; j++) dab(x + (rnd() - 0.5) * r * 2, y + (rnd() - 0.5) * r * 2, 0.8 + rnd() * r * 0.4, 'rgba(236,238,218,0.5)');
        }
        granite = G3.paperTex(cv);
        granite.wrapS = granite.wrapT = THREE.RepeatWrapping;
        granite.anisotropy = 4;
        return granite;
    }

    /* Real stone for a real course's boulders. The granite is laid on from three
       sides: by the mesh's own uv, which looks straight down, it ran in streaks
       down every steep face. Over it relief lit from above, crusts of lichen, a
       crack or two and moss that creeps down from the top, all by the place in
       the world, so no two stones are alike. `piled`: a wall's core, one strip
       of faces, which is broken into stones with dark joints between them. */
    function weather(mesh, piled) {
        if (!mesh) return mesh;
        var m = mesh.material;
        m.onBeforeCompile = function (sh) {
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vStP;\nvarying vec3 vStN;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStP = (modelMatrix * vec4(position, 1.0)).xyz;\nvStN = normal;');
            sh.fragmentShader = sh.fragmentShader
                .replace('#include <common>', ['#include <common>\nvarying vec3 vStP;\nvarying vec3 vStN;',
                    'float stH(vec3 p) { p = fract(p * vec3(0.1031, 0.1137, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z * 7.0); }',
                    'float stNo(vec3 p) {',
                    '  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
                    '  return mix(mix(mix(stH(i), stH(i + vec3(1, 0, 0)), f.x), mix(stH(i + vec3(0, 1, 0)), stH(i + vec3(1, 1, 0)), f.x), f.y),',
                    '    mix(mix(stH(i + vec3(0, 0, 1)), stH(i + vec3(1, 0, 1)), f.x), mix(stH(i + vec3(0, 1, 1)), stH(i + vec3(1, 1, 1)), f.x), f.y), f.z);',
                    '}',
                    // The nearest stone's own number, and how far off the joint is.
                    piled ? ['vec2 stCell(vec3 p) {',
                        '  vec3 b = floor(p - 0.5); float d1 = 9.0, d2 = 9.0, id = 0.0;',
                        '  for (int k = 0; k < 8; k++) {',
                        '    vec3 c = b + vec3(mod(float(k), 2.0), mod(floor(float(k) * 0.5), 2.0), floor(float(k) * 0.25));',
                        '    float h = stH(c + 5.0); vec3 o = c + 0.5 + 0.62 * (vec3(h, fract(h * 17.3), fract(h * 41.7)) - 0.5) - p;',
                        '    float d = dot(o, o);',
                        '    if (d < d1) { d2 = d1; d1 = d; id = h; } else if (d < d2) d2 = d;',
                        '  }',
                        '  return vec2(id, sqrt(d2) - sqrt(d1));',
                        '}'].join('\n') : ''].join('\n'))
                .replace('#include <map_fragment>', [
                    'vec3 stN = normalize(vStN), stW = pow(abs(stN), vec3(4.0)); stW /= stW.x + stW.y + stW.z;',
                    'vec3 stQ = vStP * 9.0;',
                    'vec3 stG = texture2D(map, stQ.zy).rgb * stW.x + texture2D(map, stQ.xz).rgb * stW.y + texture2D(map, stQ.xy).rgb * stW.z;',
                    'diffuseColor.rgb *= mix(vec3(0.80), stG, 0.55);'].join('\n'))
                .replace('#include <color_fragment>', ['#include <color_fragment>',
                    'float stPx = max(length(dFdx(vStP)), length(dFdy(vStP)));',
                    'float stFi = 1.0 - smoothstep(0.012, 0.035, stPx);',
                    'float stB = stNo(vStP * 7.0 + 3.0), stM = stNo(vStP * 23.0);',
                    'diffuseColor.rgb *= 0.84 + 0.3 * stB;',
                    piled ? ['float stJ = 1.0 - smoothstep(0.03, 0.09, stPx);',
                        'vec2 stK = stCell(vStP * vec3(8.0, 10.5, 8.0) + 0.5 * (stB - 0.5));',
                        'diffuseColor.rgb *= mix(0.72, (0.74 + 0.42 * fract(stK.x * 7.7)) * mix(0.24, 1.0, smoothstep(0.0, 0.22, stK.y + 0.10 * (stM - 0.5))), stJ);'].join('\n') : '',
                    'if (stFi > 0.01) {',
                    // Hollows and knobs: brighter where it rises to the light.
                    '  float stR = stM - stNo(vStP * 23.0 + vec3(0.2, 0.55, 0.12)) + 0.55 * (stNo(vStP * 61.0) - stNo(vStP * 61.0 + vec3(0.2, 0.55, 0.12)));',
                    '  diffuseColor.rgb *= clamp(1.0 - 0.38 * stR * stFi, 0.74, 1.25);',
                    '  float stC = abs(stNo(vStP * vec3(3.1, 4.3, 3.1) + 11.0) + 0.09 * stM - 0.545);',
                    '  diffuseColor.rgb *= 1.0 - 0.22 * stFi * smoothstep(0.35, 0.6, stM) * (1.0 - smoothstep(0.002, 0.016, stC));',
                    '}',
                    // Lichen, pale, in crusts with a ragged edge.
                    'float stL = smoothstep(0.60, 0.67, stNo(vStP * 11.0 + 31.0) + 0.22 * (stM - 0.5) + 0.05 * stN.y);',
                    'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.31, 0.25) * (0.7 + 0.5 * stM), 0.30 * stL);',
                    // Moss from the top down, where the stone stands long enough in shade.
                    'float stV = smoothstep(0.60, 0.92, 0.62 * stN.y + 0.42 * stB + 0.26 * (stM - 0.5));',
                    'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.062, 0.076, 0.026) * (0.7 + 0.6 * stM), 0.7 * stV);'
                ].join('\n'));
        };
        m.customProgramCacheKey = function () { return 'stone-real6' + (piled ? 'p' : ''); };
        return mesh;
    }

    /* An old farm wall of piled stone along [x, z, x, z, …]: one lumpy strip,
       each face a stone of its own shade, not a stone at a time (Sönnertorp
       has three kilometres of them). Close to play it is finer and has stones
       piled over it. About 1 m high and 1.7 wide, its ends falling away. */
    function drystone(t, core, l, lineDist, y) {
        var HEX = [0x5e5a52, 0x6b6861, 0x55524b, 0x74706a, 0x625a4e, 0x4e5140], SHAPE = [[-1, 0], [-0.86, 0.55], [-0.5, 1], [0.5, 1], [0.86, 0.55], [1, 0]];
        var rnd = seeded(Math.round(l[0] * 41 + l[1] * 7)), at = [], i, k, total = 0, s = 0;
        for (i = 0; i + 3 < l.length; i += 2) total += Math.hypot(l[i + 2] - l[i], l[i + 3] - l[i + 1]);
        for (i = 0; i + 3 < l.length; i += 2) {
            var dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], L = Math.hypot(dx, dz), n = Math.max(1, Math.round(L / 0.15));
            for (k = i ? 1 : 0; k <= n; k++) {
                var x = l[i] + dx * k / n, z = l[i + 1] + dz * k / n, off = lineDist(x, z), g = off < NEAR.house ? y(x, z) : null, end = Math.min(1, Math.min(s + L * k / n, total - s - L * k / n) / 0.35 + 0.35);
                if (off > 34 && k % 2 && k !== n) continue;
                if (g === null) { at.push(null); continue; }
                at.push(SHAPE.map(function (q) {
                    var w = q[0] * 0.155 * (0.8 + rnd() * 0.4), h = q[1] ? q[1] * 0.19 * end * (0.75 + rnd() * 0.5) : -0.06, a = (rnd() - 0.5) * 0.07;
                    return [x - dz / L * w + dx / L * a, g + h, z + dx / L * w + dz / L * a];
                }));
                for (var j = -1; j <= 1 && off < 22; j++) {
                    var side = j * 0.11 + (rnd() - 0.5) * 0.05, r = 0.065 + rnd() * 0.04;
                    stone(t, x - dz / L * side, g + (j ? 0.07 : 0.17) * end + rnd() * 0.03, z + dx / L * side, r, 0.8, rnd, false, off < 7);      // round where a ball may lie beside it
                }
            }
            s += L;
        }
        for (i = 0; i + 1 < at.length; i++) if (at[i] && at[i + 1]) for (k = 0; k < 5; k++) {
            core.quad(at[i][k], at[i][k + 1], at[i + 1][k + 1], at[i + 1][k], HEX[Math.floor(rnd() * HEX.length)], 0.75 + rnd() * 0.35);
        }
    }

    /* The stone walls of a rice terrace, laid over the steps of the ground
       itself (courses `brow`), so what the ball comes back off is what is
       drawn. Three courses of flat stones, each its own length and shade and
       a little proud of the dark joints behind them, and a few boulders in
       the foot. The whole step is faced: bare, its coarse grid shows. */
    var FIELD = [0xa29c8c, 0x8d897d, 0xb0a894, 0x7f7c73, 0x9c8f79, 0x868b74];
    S.terraceWalls = function (group, hole) {
        _c = _c || new THREE.Color();
        var t = new Tris(), any = false;
        hole.pads.forEach(function (pad) {
            (pad.bumps || []).forEach(function (m, n) {
                if (!m.brow) return;
                any = true;
                var w = m.brow, rnd = seeded(Math.round(w[6] * 97) + n), x1 = pad.x + pad.w, c, x;
                // A point of the face: `up` of the way from the foot to the brow, `out` proud of it.
                function at(x, up, out) {
                    var u = w[1] * x + w[2], v = w[4] * x + w[5], z = w[6] + w[0] * Math.sin(u) + w[3] * Math.sin(v);
                    var s = w[0] * w[1] * Math.cos(u) + w[3] * w[4] * Math.cos(v), l = Math.hypot(1, s), d = 0.3 - 0.12 * up + out;
                    return [x + s / l * d, P.padHeight(pad, x, z + 0.02) - m.a * (1.08 - 1.14 * up), z - d / l];
                }
                for (x = pad.x; x < x1 - 0.01; x += 0.6) {
                    var e = Math.min(x1, x + 0.6);
                    t.quad(at(x, 0, 0), at(x, 0.97, 0), at(e, 0.97, 0), at(e, 0, 0), 0x4a473e, 1);
                }
                for (c = 0; c < 3; c++) {
                    for (x = pad.x; x < x1 - 0.1;) {
                        var L = Math.min(x1 - x, 0.2 + rnd() * rnd() * 0.42), lo = c / 3 + rnd() * 0.03, hi = (c + 1) / 3 + (rnd() - 0.7) * (c === 2 ? 0.2 : 0.03), out = 0.02 + rnd() * 0.05;
                        var hex = FIELD[Math.floor(rnd() * FIELD.length)], k = 0.85 + rnd() * 0.35, g = 0.006, sl = (rnd() - 0.5) * 0.04;
                        var A = at(x + g + rnd() * 0.015, lo, out), B = at(x + g + rnd() * 0.025, hi + sl, out - 0.02), C = at(x + L - g - rnd() * 0.025, hi - sl, out - 0.02), D = at(x + L - g - rnd() * 0.015, lo, out);
                        t.quad(A, B, C, D, hex, k);
                        // The top of the top course, back into the turf.
                        if (c === 2) t.quad(B, at(x + 0.03, hi + sl, -0.2), at(x + L - 0.03, hi - sl, -0.2), C, hex, k * 0.72);
                        x += L;
                    }
                }
                for (x = pad.x + rnd() * 2; x < x1; x += 1.2 + rnd() * 2.6) {
                    var q = at(x, 0, 0.02);
                    stone(t, q[0], q[1] + 0.05, q[2], 0.1 + rnd() * 0.08, 0.8, rnd, true);
                }
            });
        });
        if (any) t.mesh(group, 'terrace-walls', false, true, stoneSkin());
    };

    /* ── what stands where ──────────────────────────────────────────────── */

    function rail(group, hole, line, lineDist, y) {
        // Stations half a unit apart, the bed's height eased along the line
        // and carried over water as a bridge.
        var st = [], i, k, s = 0;
        for (i = 0; i + 3 < line.length; i += 2) {
            var dx = line[i + 2] - line[i], dz = line[i + 3] - line[i + 1], L = Math.hypot(dx, dz), n = Math.max(1, Math.round(L / 0.9));
            for (k = i ? 1 : 0; k <= n; k++) {
                var x = line[i] + dx * k / n, z = line[i + 1] + dz * k / n;
                st.push({ x: x, z: z, y: P.waterAt(hole, x, z) ? null : y(x, z) });
            }
        }
        var last = null;
        for (i = 0; i < st.length; i++) {
            if (st[i].y === null) continue;
            if (last !== null && i - last > 1) for (k = last + 1; k < i; k++) st[k].y = st[last].y + (st[i].y - st[last].y) * (k - last) / (i - last);
            last = i;
        }
        st = st.filter(function (q) { return q.y !== null; });
        if (st.length < 4) return null;
        var h = st.map(function (q, a) {
            var sum = 0, m = 0;
            for (var b = Math.max(0, a - 4); b <= Math.min(st.length - 1, a + 4); b++) { sum += st[b].y; m++; }
            return Math.max(sum / m, q.y);
        });
        st.forEach(function (q, a) {
            var p = st[Math.max(0, a - 1)], r = st[Math.min(st.length - 1, a + 1)], l = Math.hypot(r.x - p.x, r.z - p.z) || 1;
            if (a) s += Math.hypot(q.x - p.x, q.z - p.z);
            q.s = s; q.y = h[a] + 0.075; q.nx = (r.z - p.z) / l; q.nz = -(r.x - p.x) / l;
        });
        var pos = [], uv = [], idx = [], irons = new Tris(), posts = new Tris(), HW = 0.24, near = st.map(function (q) { return lineDist(q.x, q.z) < NEAR.rail; });
        st.forEach(function (q) {
            [[-HW - 0.2, -0.32, -0.25], [-HW, 0, 0], [HW, 0, 1], [HW + 0.2, -0.32, 1.25]].forEach(function (e) {
                pos.push(q.x + q.nx * e[0], q.y + e[1], q.z + q.nz * e[0]);
                uv.push(e[2], q.s / 0.472);
            });
        });
        for (i = 0; i + 1 < st.length; i++) {
            if (!near[i]) continue;
            for (k = 0; k < 3; k++) { var o = i * 4 + k; idx.push(o, o + 4, o + 1, o + 1, o + 4, o + 5); }
            var a = st[i], b = st[i + 1];
            [-0.131, 0.131].forEach(function (g) {
                function pt(q, e, up) { return [q.x + q.nx * (g + e), q.y + up, q.z + q.nz * (g + e)]; }
                irons.quad(pt(a, -0.011, 0.026), pt(b, -0.011, 0.026), pt(b, 0.011, 0.026), pt(a, 0.011, 0.026), 0x77706a);
                irons.quad(pt(a, -0.011, 0), pt(b, -0.011, 0), pt(b, -0.011, 0.026), pt(a, -0.011, 0.026), 0x4a3a30);
                irons.quad(pt(a, 0.011, 0.026), pt(b, 0.011, 0.026), pt(b, 0.011, 0), pt(a, 0.011, 0), 0x4a3a30);
            });
            // The fence: a grey post every five metres, either side.
            if (lineDist(a.x, a.z) < 45) [-1, 1].forEach(function (sd) {
                var fx = a.x + a.nx * sd * 0.95, fz = a.z + a.nz * sd * 0.95;
                if (!P.waterAt(hole, fx, fz)) { var fy = y(fx, fz); if (fy !== null) posts.box(fx, fy, fz, 0.02, 0.19, 0.02, 0, 0x6d675c); }
            });
        }
        if (!idx.length) return null;
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        var bed = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: ballast(), side: THREE.DoubleSide }));
        bed.name = 'scenery-ballast';
        bed.receiveShadow = true;
        bed.renderOrder = 1.5;      // after the grass, like the ground
        group.add(bed);
        irons.mesh(group, 'scenery-rails', false, true);
        posts.mesh(group, 'scenery-posts');
        return st;
    }

    // Four sleepers in a bed of broken stone, tiled along the line.
    function ballast() {
        var cv = document.createElement('canvas'), W = 128, g, i, rnd = seeded(41);
        cv.width = cv.height = W;
        g = G3.paper(cv);
        g.fillStyle = '#5c5853';
        g.fillRect(0, 0, W, W);
        for (i = 0; i < 1500; i++) {
            var v = Math.round(58 + rnd() * 75);
            g.fillStyle = 'rgb(' + (v + 4) + ',' + v + ',' + (v - 5) + ')';
            g.fillRect(rnd() * W, rnd() * W, 2 + rnd() * 3, 2 + rnd() * 3);
        }
        for (i = 0; i < 4; i++) {
            g.fillStyle = i % 2 ? '#3a322b' : '#40372f';
            g.fillRect(10, i * 32 + 10, W - 20, 12);
        }
        var t = G3.paperTex(cv);
        t.wrapS = THREE.ClampToEdgeWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 4;
        return t;
    }

    /* A two-car diesel railcar, which is what runs on this line, across the
       course every couple of minutes. */
    var CAR = 3.4, GAP = 0.12, SPEED = 3.6, EVERY = 110;
    function railcar(group, st) {
        var g = new THREE.Group();
        for (var n = 0; n < 2; n++) {
            var t = new Tris(), end = n ? -1 : 1;
            t.box(0, 0.05, 0, 0.3, 0.08, CAR * 0.92, 0, 0x26282a);
            t.box(0, 0.13, 0, 0.5, 0.2, CAR, 0, 0xa8281f);
            t.box(0, 0.33, 0, 0.492, 0.16, CAR * 0.985, 0, 0x1c242b);
            t.box(0, 0.49, 0, 0.5, 0.08, CAR, 0, 0xc9c6bb);
            t.box(0, 0.57, 0, 0.36, 0.05, CAR * 0.94, 0, 0x8d8f8e);
            for (var k = -3; k <= 3; k++) t.box(0, 0.33, k * CAR / 7.4, 0.503, 0.165, 0.09, 0, 0xc9c6bb);
            t.box(0, 0.2, end * CAR / 2, 0.3, 0.035, 0.02, 0, 0xf2ecd2);
            var car = new THREE.Group();
            t.mesh(car, 'scenery-railcar');
            g.add(car);
        }
        g.visible = false;
        g.userData.moves = true;   // or render.js freezes it where it was built
        group.add(g);
        return { g: g, st: st, len: st[st.length - 1].s, t0: null };
    }
    function along(st, s) {
        var a = 0, b = st.length - 1;
        while (b - a > 1) { var m = (a + b) >> 1; if (st[m].s <= s) a = m; else b = m; }
        var k = (s - st[a].s) / Math.max(1e-6, st[b].s - st[a].s), p = st[a], q = st[b];
        return [p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k, p.z + (q.z - p.z) * k];
    }
    /* Cars on a road with lines (`roads`, driven from its first point to its
       last), one lane from the right-hand edge. Drawn only. Each keeps its own
       pace, and is gone for a while before it comes round again. */
    var TRAFFIC = { NEAR: 40, CARS: 2, SPEED: 2.6, REST: 16 }, traffic = [];
    function cars(group, q, lineDist, y, o) {
        o = o || {};
        var l = q[2], st = [], s = 0, i, k, near = false, up = o.up === undefined ? ROAD_UP : o.up, count = o.cars || TRAFFIC.CARS;
        for (i = 0; i + 3 < l.length; i += 2) {
            var dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], L = Math.hypot(dx, dz) || 1, n = Math.ceil(L / 1.4), side = q[0] * 0.23;
            for (k = i ? 1 : 0; k <= n; k++) {
                var x = l[i] + dx * k / n - dz / L * side, z = l[i + 1] + dz * k / n + dx / L * side, g = y(x, z), p = st[st.length - 1];
                if (g === null) continue;
                if (p) s += Math.hypot(x - p.x, z - p.z);
                st.push({ x: x, z: z, y: g + up + 0.01, s: s });
                near = near || lineDist(x, z) < TRAFFIC.NEAR;
            }
        }
        if (!near || s < 10 || !G3.sceneryProps) return 0;
        for (i = 0; i < count; i++) {
            var t = new Tris(), c = new THREE.Group();
            G3.sceneryProps.car(t, 0, 0, 0, function () { return 0; }, hash(l[0] + i * 7, l[1]));
            t.mesh(c, 'scenery-traffic');
            c.userData.moves = true;
            group.add(c);
            traffic.push({ g: c, st: st, len: s, speed: (o.speed || TRAFFIC.SPEED) * (0.9 + 0.2 * hash(i, l[1])), lead: s * (0.2 + 0.55 * i) });
        }
        return count;
    }
    /* The public roads past a scanned club (`lanes`: [width, marks, ways, speed,
       line]). Their tar is paint already (surface): this lays the white lines on
       it, edges only (1) or a centre line too (2), and sends the cars along. */
    var LANES = { NEAR: 45, UP: 0.06, CARS: 4 };
    function lanes(group, list, lineDist, y) {
        var t = new Tris(), left = LANES.CARS;
        list.map(function (q) {
            var d = Infinity;
            for (var i = 0; i < q[4].length; i += 2) d = Math.min(d, lineDist(q[4][i], q[4][i + 1]));
            return { q: q, d: d };
        }).sort(function (a, b) { return a.d - b.d; }).forEach(function (e) {
            var q = e.q, l = q[4], back = [], i;
            if (q[1]) lines(t, q, lineDist, y);
            for (i = l.length - 2; i >= 0; i -= 2) back.push(l[i], l[i + 1]);
            [l].concat(q[2] === 2 ? [back] : []).forEach(function (way) {
                if (left > 0) left -= cars(group, [q[0], 1, way], lineDist, y, { up: 0.03, cars: q[2] === 2 ? 1 : Math.min(2, left), speed: q[3] });
            });
        });
        t.mesh(group, 'scenery-roads', false, true);
    }
    function lines(t, q, lineDist, y) {
        var w = q[0], l = q[4], s = 0, step = 0.6, dx, dz, L, ax, az, bx, bz;
        for (var i = 0; i + 3 < l.length; i += 2) {
            dx = l[i + 2] - l[i]; dz = l[i + 3] - l[i + 1]; L = Math.hypot(dx, dz) || 1;
            var n = Math.max(1, Math.round(L / step));
            for (var k = 0; k < n; k++, s++) {
                ax = l[i] + dx * k / n; az = l[i + 1] + dz * k / n; bx = ax + dx / n; bz = az + dz / n;
                if (lineDist(ax, az) > LANES.NEAR) continue;
                // The edges of a narrow road are dashed, and it has no centre line.
                strip(-0.45, q[1] === 2 || s % 2 === 0);
                strip(0.45, q[1] === 2 || s % 2 === 0);
                strip(0, q[1] === 2 && q[2] === 2 && s % 3 === 0);
            }
        }
        function strip(side, on) {
            if (!on) return;
            var ux = -dz / L, uz = dx / L, a = side * w - 0.014, b = side * w + 0.014;
            var p = [[ax, az, a], [ax, az, b], [bx, bz, b], [bx, bz, a]].map(function (c) {
                var x = c[0] + ux * c[2], z = c[1] + uz * c[2], g = y(x, z);
                return g === null ? null : [x, g + LANES.UP, z];
            });
            if (p.indexOf(null) < 0) t.quad(p[0], p[1], p[2], p[3], 0xb4b4ae);
        }
    }
    function drive(t) {
        traffic.forEach(function (c) {
            var s = (t * c.speed + c.lead) % (c.len + TRAFFIC.REST * c.speed);
            c.g.visible = s > 0.5 && s < c.len - 0.5;
            if (!c.g.visible) return;
            var a = along(c.st, s - 0.3), b = along(c.st, s + 0.3);
            c.g.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
            c.g.rotation.set(-Math.atan2(b[1] - a[1], 0.6), Math.atan2(b[0] - a[0], b[2] - a[2]), 0, 'YXZ');
        });
    }
    S.update = function (t) {
        fountains.forEach(function (m) { m.material.uniforms.time.value = t; });
        drive(t);
        if (!train) return;
        if (train.t0 === null) train.t0 = t;
        var span = train.len + 2 * CAR + GAP, run = (t - train.t0 + EVERY - 12) % (EVERY + span / SPEED) - EVERY, turn = Math.floor((t - train.t0 + EVERY - 12) / (EVERY + span / SPEED)) % 2;
        train.g.visible = run > 0;
        if (run <= 0) return;
        for (var n = 0; n < 2; n++) {
            var mid = run * SPEED - n * (CAR + GAP) - CAR / 2, car = train.g.children[n];
            if (turn) mid = train.len - mid;
            car.visible = mid > CAR / 2 && mid < train.len - CAR / 2;
            if (!car.visible) continue;
            var a = along(train.st, mid - CAR * 0.35), b = along(train.st, mid + CAR * 0.35);
            car.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
            car.rotation.set(-Math.atan2(b[1] - a[1], CAR * 0.7), Math.atan2(b[0] - a[0], b[2] - a[2]) + (turn ? Math.PI : 0), 0, 'YXZ');
            if (turn) car.rotation.x = -car.rotation.x;
        }
    };

    function house(t, q, y, tiles) {
        var x = q[0], z = q[1], L = q[2], W = q[3], yaw = q[4], home = q[5], s = Math.sin(yaw), c = Math.cos(yaw), i, k;
        function at(u, w, up) { return [x + u * s + w * c, up, z + u * c - w * s]; }
        var lo = Infinity, hi = -Infinity;
        [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].forEach(function (e) {
            var g = y(x + e[0] * L / 2 * s + e[1] * W / 2 * c, z + e[0] * L / 2 * c - e[1] * W / 2 * s);
            if (g !== null) { lo = Math.min(lo, g); hi = Math.max(hi, g); }
        });
        if (lo === Infinity) return;
        var pick = hash(x, z), red = !home || tiles || pick < 0.35;
        var wall = red ? 0x7a2418 : pick < 0.7 ? 0xb8ad95 : 0xb9a468, roof = tiles && W > 0.8 ? 0x9c5230 : red && !home ? 0x34363a : pick < 0.6 ? 0x7b4330 : 0x3a3c40;
        var top = (lo + hi) / 2 + Math.min(1.05, 0.34 + 0.11 * W + (home ? 0.14 : 0)), rise = Math.min(1.1, W * 0.3), o = 0.07;
        // Walls, gables, roof.
        for (i = -1; i <= 1; i += 2) {
            t.clad = cladOf(wall);
            t.quad(at(-L / 2, i * W / 2, lo - 0.05), at(L / 2, i * W / 2, lo - 0.05), at(L / 2, i * W / 2, top), at(-L / 2, i * W / 2, top), wall);
            t.quad(at(i * L / 2, -W / 2, lo - 0.05), at(i * L / 2, W / 2, lo - 0.05), at(i * L / 2, W / 2, top), at(i * L / 2, -W / 2, top), wall);
            t.tri(at(i * L / 2, -W / 2, top), at(i * L / 2, W / 2, top), at(i * L / 2, 0, top + rise), wall);
            t.clad = cladOf(roof, true);
            var ey = top - o * rise / (W / 2);
            t.quad(at(-L / 2 - o, i * (W / 2 + o), ey), at(L / 2 + o, i * (W / 2 + o), ey), at(L / 2 + o, 0, top + rise + 0.01), at(-L / 2 - o, 0, top + rise + 0.01), roof);
            t.clad = 0;
            // The stone foot it stands on, showing where the ground falls away.
            t.quad(at(-L / 2, i * (W / 2 + 0.004), lo - 0.05), at(L / 2, i * (W / 2 + 0.004), lo - 0.05), at(L / 2, i * (W / 2 + 0.004), hi + 0.05), at(-L / 2, i * (W / 2 + 0.004), hi + 0.05), 0x77746c);
            t.quad(at(i * (L / 2 + 0.004), -W / 2, lo - 0.05), at(i * (L / 2 + 0.004), W / 2, lo - 0.05), at(i * (L / 2 + 0.004), W / 2, hi + 0.05), at(i * (L / 2 + 0.004), -W / 2, hi + 0.05), 0x77746c);
            // Solar panels on the big barns' sunny side.
            if (tiles && L > 4 && i > 0 && pick < 0.6) {
                var e0 = W * 0.42, e1 = W * 0.12, r0 = top + rise * (1 - e0 / (W / 2)) + 0.03, r1 = top + rise * (1 - e1 / (W / 2)) + 0.03;
                t.quad(at(-L * 0.4, e0, r0), at(L * 0.4, e0, r0), at(L * 0.4, e1, r1), at(-L * 0.4, e1, r1), 0x1b2740);
            }
            // White boards at the corners, windows down the long sides.
            for (k = -1; k <= 1; k += 2) {
                t.quad(at(k * L / 2, i * (W / 2 + 0.006), lo), at(k * (L / 2 - 0.035), i * (W / 2 + 0.006), lo), at(k * (L / 2 - 0.035), i * (W / 2 + 0.006), top), at(k * L / 2, i * (W / 2 + 0.006), top), 0xbdb9ae);
            }
            if (L < 0.9) continue;
            var n = Math.min(12, Math.max(2, Math.round(L / 0.75))), wy = (hi + top) / 2 - 0.1;
            for (k = 0; k < n; k++) {
                var u = -L / 2 + L * (k + 0.5) / n;
                // One of them is the door, on the side it faces.
                if (i === (pick < 0.5 ? 1 : -1) && k === Math.floor(n / 2)) {
                    t.quad(at(u - 0.115, i * (W / 2 + 0.008), hi + 0.04), at(u + 0.115, i * (W / 2 + 0.008), hi + 0.04), at(u + 0.115, i * (W / 2 + 0.008), hi + 0.45), at(u - 0.115, i * (W / 2 + 0.008), hi + 0.45), 0xbdb9ae);
                    t.quad(at(u - 0.085, i * (W / 2 + 0.012), hi + 0.04), at(u + 0.085, i * (W / 2 + 0.012), hi + 0.04), at(u + 0.085, i * (W / 2 + 0.012), hi + 0.42), at(u - 0.085, i * (W / 2 + 0.012), hi + 0.42), pick < 0.25 ? 0x2f4a3a : 0x4a3426);
                    continue;
                }
                t.quad(at(u - 0.115, i * (W / 2 + 0.008), wy - 0.02), at(u + 0.115, i * (W / 2 + 0.008), wy - 0.02), at(u + 0.115, i * (W / 2 + 0.008), wy + 0.25), at(u - 0.115, i * (W / 2 + 0.008), wy + 0.25), 0xbdb9ae);
                t.pane(at(u - 0.09, i * (W / 2 + 0.012), wy), at(u + 0.09, i * (W / 2 + 0.012), wy), at(u + 0.09, i * (W / 2 + 0.012), wy + 0.23), at(u - 0.09, i * (W / 2 + 0.012), wy + 0.23), 0x20282d);
            }
        }
        if (home && L > 1) {
            var ch = at(L * 0.18, 0, 0);
            t.box(ch[0], top + rise - 0.12, ch[2], 0.13, 0.3, 0.13, yaw, 0x5f3427);
        }
    }

    /* An office, a school or a plant in the town beside a course: its own
       footprint, [floors, ring], with a band of glass to a floor. */
    var FACE = [0x9b978e, 0x523a33, 0xa49d8d, 0x6d7276, 0x6f6055];
    function block(t, q, y) {
        var r = q[1], n = r.length / 2, lo = Infinity, hi = -Infinity, i, k, g, ring = [];
        for (i = 0; i < n; i++) {
            ring.push(new THREE.Vector2(r[i * 2], r[i * 2 + 1]));
            g = y(r[i * 2], r[i * 2 + 1]);
            if (g !== null) { lo = Math.min(lo, g); hi = Math.max(hi, g); }
        }
        if (lo === Infinity) return;
        var floor = 0.6, top = hi + floor * q[0] + 0.12, wall = FACE[Math.floor(hash(r[0], r[1]) * FACE.length)], cw = THREE.ShapeUtils.isClockWise(ring) ? 1 : -1;
        for (i = 0; i < n; i++) {
            var a = ring[i], b = ring[(i + 1) % n], L = a.distanceTo(b);
            if (L < 0.05) continue;
            t.quad([a.x, lo - 0.05, a.y], [b.x, lo - 0.05, b.y], [b.x, top, b.y], [a.x, top, a.y], wall);
            if (L < 0.8) continue;
            var ux = (b.x - a.x) / L, uz = (b.y - a.y) / L, ox = -uz * 0.02 * cw, oz = ux * 0.02 * cw, e = 0.2;
            for (k = 0; k < q[0]; k++) {
                g = hi + floor * k + 0.24;
                t.quad([a.x + ux * e + ox, g, a.y + uz * e + oz], [b.x - ux * e + ox, g, b.y - uz * e + oz], [b.x - ux * e + ox, g + 0.24, b.y - uz * e + oz], [a.x + ux * e + ox, g + 0.24, a.y + uz * e + oz], 0x27323a);
            }
        }
        THREE.ShapeUtils.triangulateShape(ring, []).forEach(function (f) {
            t.tri([ring[f[0]].x, top, ring[f[0]].y], [ring[f[1]].x, top, ring[f[1]].y], [ring[f[2]].x, top, ring[f[2]].y], 0x5c5e60);
        });
    }

    /* A road past the course (`roads`: [width, kind, line]), laid on the ground
       a little proud of it, because the country outside the stakes takes no
       paint. Kind 1 is a main road, with its white lines; 2 is gravel. */
    function road(t, q, y) {
        var w = q[0], kind = q[1], l = [], i, k, n, o = [];
        for (i = 0; i < q[2].length; i += 2) l.push([q[2][i], q[2][i + 1]]);
        for (k = 0; k < 2; k++) {                       // the corners cut twice: a bend
            for (n = [l[0]], i = 0; i + 1 < l.length; i++) {
                var a = l[i], b = l[i + 1];
                n.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
            }
            n.push(l[l.length - 1]);
            l = n;
        }
        for (i = 0; i + 1 < l.length; i++) {
            var d = Math.hypot(l[i + 1][0] - l[i][0], l[i + 1][1] - l[i][1]), m = Math.max(1, Math.ceil(d / 0.7));
            for (k = 0; k < m; k++) o.push([l[i][0] + (l[i + 1][0] - l[i][0]) * k / m, l[i][1] + (l[i + 1][1] - l[i][1]) * k / m]);
        }
        var across = Math.max(2, Math.ceil(w / 0.7)), rows = o.map(function (p, i) {
            var e = o[Math.min(o.length - 1, i + 1)], f = o[Math.max(0, i - 1)], L = Math.hypot(e[0] - f[0], e[1] - f[1]) || 1, row = [];
            for (var j = 0; j <= across; j++) {
                var u = (j / across - 0.5) * w, x = p[0] - (e[1] - f[1]) / L * u, z = p[1] + (e[0] - f[0]) / L * u, g = y(x, z);
                row.push(g === null ? null : [x, g + ROAD_UP, z]);
            }
            return row;
        });
        function on(row, f) {                           // a place across the road, 0 to 1
            var j = Math.min(across - 1, Math.floor(f * across)), v = f * across - j, a = row[j], b = row[j + 1];
            return [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v + 0.008, a[2] + (b[2] - a[2]) * v];
        }
        function down(p) { return [p[0], p[1] - 0.16, p[2]]; }
        for (i = 0; i + 1 < rows.length; i++) {
            var A = rows[i], B = rows[i + 1], shade = 0.94 + 0.12 * hash(Math.round(o[i][0]), Math.round(o[i][1]));
            if (A.concat(B).indexOf(null) >= 0) continue;
            for (k = 0; k < across; k++) t.quad(A[k], A[k + 1], B[k + 1], B[k], kind === 2 ? 0x6d6354 : 0x2e3033, shade);
            t.quad(A[0], B[0], down(B[0]), down(A[0]), 0x4d4a35);
            t.quad(B[across], A[across], down(A[across]), down(B[across]), 0x4d4a35);
            if (kind !== 1) continue;
            [[0.07, 0.022, 1], [0.5, 0.02, 2], [0.93, 0.022, 1]].forEach(function (c) {
                if (i % c[2] === 0) t.quad(on(A, c[0] - c[1]), on(A, c[0] + c[1]), on(B, c[0] + c[1]), on(B, c[0] - c[1]), 0xb4b4ae);
            });
        }
    }
    var ROAD_UP = 0.075;

    /* A tee held up by fieldstone (`stoneTees` in the recipe): autoGround has
       raised it, and the stones face the bank. Open in front, where the ball
       goes, and low enough behind that none stands over the turf. */
    function teeWall(t, q, y) {
        var rnd = seeded(Math.round(q.x * 97 + q.z * 13)), top = y(q.x, q.z), R0 = q.r + 0.1, k, i;
        if (top === null) return;
        for (k = 0; k < 2; k++) {
            var rr = R0 + k * 0.1, n = Math.round(6.283 * rr / 0.15);
            for (i = 0; i < n; i++) {
                var a = (i + k * 0.5 + (rnd() - 0.5) * 0.3) / n * 6.283, sx = Math.sin(a), sz = Math.cos(a);
                if (sx * q.ux + sz * q.uz > 0.86) continue;
                stone(t, q.x + sx * rr, top - 0.035 - k * 0.1, q.z + sz * rr, 0.075 + rnd() * 0.035, 0.85, rnd, rnd() < 0.3);
            }
        }
        // Two boulders it was built against, behind.
        for (k = -1; k <= 1; k += 2) {
            var bx = q.x - q.ux * (R0 + 0.1) * 0.75 + q.uz * k * (R0 + 0.1) * 0.75, bz = q.z - q.uz * (R0 + 0.1) * 0.75 - q.ux * k * (R0 + 0.1) * 0.75, g = y(bx, bz);
            if (g !== null) stone(t, bx, g, bz, 0.2 + rnd() * 0.08, 0.75, rnd, true, true);
        }
    }

    /* The wall that holds up a tee on its low side (`faces` in the recipe): the
       bank is the ground's own (bake-banks.py → WALLED), and the stones stand on
       its foot, course on course, to the turf's edge at the top. [top, x, z, …],
       the first two being a place on the tee, which lies level. */
    function stoneFace(t, l, lineDist, y) {
        var top = y(l[0], l[1]), rnd = seeded(Math.round(l[0] * 41 + l[1] * 13)), i, k, h;
        if (top === null || lineDist(l[0], l[1]) > NEAR.house) return;
        for (i = 2; i + 3 < l.length; i += 2) {
            var dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], L = Math.hypot(dx, dz), n = Math.max(1, Math.round(L / 0.075));
            for (k = 0; k < n; k++) {
                var x = l[i] + dx * k / n, z = l[i + 1] + dz * k / n, ox = x - l[0], oz = z - l[1], O = Math.hypot(ox, oz) || 1;
                var foot = y(x + ox / O * 0.12, z + oz / O * 0.12);
                if (foot === null) continue;
                // Bigger at the foot, and the courses broken.
                for (h = top - 0.03 - rnd() * 0.012; h > foot - 0.03; h -= 0.058) {
                    var low = (top - h) / 0.25, r = 0.036 + low * 0.014 + rnd() * 0.024, lean = low * 0.05 + (rnd() - 0.5) * 0.018, on = (rnd() - 0.5) * 0.05;
                    stone(t, x + ox / O * lean + dx / L * on, h - (h < top - 0.05 ? rnd() * 0.022 : 0), z + oz / O * lean + dz / L * on, r, 0.72, rnd, false, false);
                }
            }
        }
    }

    function pond(t, lobes, hole, y) {
        var rnd = seeded(Math.round(lobes[0][0] * 31 + lobes[0][1] * 7)), tries, made = 0, i, k;
        for (tries = 0; tries < 60 && made < 11; tries++) {
            var l = lobes[Math.floor(rnd() * lobes.length)], a = rnd() * 6.283, x = l[0] + Math.sin(a) * l[2] * 0.93, z = l[1] + Math.cos(a) * l[2] * 0.93;
            if (lobes.some(function (o) { return o !== l && Math.hypot(o[0] - x, o[1] - z) < o[2] * 0.97; })) continue;
            var w = P.waterAt(hole, x, z);
            if (!w) continue;
            made++;
            var n = 18 + Math.floor(rnd() * 14), wx, wz;
            for (i = 0; i < n; i++) {
                wx = x + (rnd() - 0.5) * 0.7; wz = z + (rnd() - 0.5) * 0.7;
                if (!P.waterAt(hole, wx, wz)) continue;
                var h = 0.16 + rnd() * 0.16, b = rnd() * 6.283, d = 0.019, bx = Math.sin(b) * d, bz = Math.cos(b) * d, lx = (rnd() - 0.5) * 0.09, lz = (rnd() - 0.5) * 0.09;
                t.tri([wx - bx, w.y - 0.02, wz - bz], [wx + bx, w.y - 0.02, wz + bz], [wx + lx, w.y + h, wz + lz], rnd() < 0.3 ? 0x7d7440 : 0x4a5e2c);
                if (rnd() < 0.18) t.box(wx + lx * 0.8, w.y + h * 0.76, wz + lz * 0.8, 0.012, 0.045, 0.012, b, 0x4a3020);
            }
            // Lily pads, a little further in, off every other stand.
            if (made % 2) continue;
            var px = x + (l[0] - x) * 0.5, pz = z + (l[1] - z) * 0.5;
            for (i = 0; i < 9; i++) {
                wx = px + (rnd() - 0.5) * 1.3; wz = pz + (rnd() - 0.5) * 1.3;
                w = P.waterAt(hole, wx, wz);
                if (!w) continue;
                var r = 0.035 + rnd() * 0.035, py = w.y + 0.012, turn = rnd() * 6.283;
                lilyPad(t, hole, wx, py, wz, r, turn, 0x2f4a20);
            }
        }
    }

    /* Stones along a pond's shore, in runs with bare bank between: `share` of
       the way round, or all of it as a low wall when that is 1. At 2 the edge
       is dark sleepers instead, set level along the water. */
    var SLEEPER = [0x1d1a17, 0x221f1a, 0x191714];
    /* A retaining wall of upright boards out of the water: [x, z, x, z, height]. */
    function boards(t, q, hole) {
        var dx = q[2] - q[0], dz = q[3] - q[1], L = Math.hypot(dx, dz), n = Math.ceil(L / 0.05), i, k, w = null;
        for (i = 0; i < 9 && !w; i++) w = P.waterAt(hole, (q[0] + q[2]) / 2 - dz / L * (i - 4) * 0.2, (q[1] + q[3]) / 2 + dx / L * (i - 4) * 0.2);
        if (!w) return;
        for (i = 0; i < n; i++) {
            k = (i + 0.5) / n;
            // Cut down to the bank at both ends.
            t.box(q[0] + dx * k, w.y - 0.1, q[1] + dz * k, 0.05, 0.1 + q[4] * Math.min(1, 0.4 + Math.min(k, 1 - k) * 5), L / n * 0.94, Math.atan2(dx, dz), PLANK[Math.floor(hash(q[0] + i, q[1]) * 4)]);
        }
    }
    // The points on the outside of a pond's lobes, by lobe: the same on every
    // hole of the club, and most of what the edging cost to lay again.
    var outlines = new WeakMap();
    function outline(lobes) {
        var out = outlines.get(lobes);
        if (out) return out;
        out = lobes.map(function (l) {
            var n = Math.max(6, Math.ceil(l[2] * 6.283 / 0.16)), on = [];
            for (var k = 0; k < n; k++) {
                var a = k / n * 6.283, x = l[0] + Math.sin(a) * l[2], z = l[1] + Math.cos(a) * l[2];
                if (!lobes.some(function (o) { return o !== l && Math.hypot(o[0] - x, o[1] - z) < o[2] - 0.01; })) on.push(k);
            }
            return on;
        });
        outlines.set(lobes, out);
        return out;
    }
    function edging(t, wood, lobes, share, hole, lineDist, y) {
        // None of it in reach of this hole: a quick no for most ponds.
        if (!lobes.some(function (l) { return lineDist(l[0], l[1]) <= NEAR.tee + l[2]; })) return;
        var rnd = seeded(Math.round(lobes[0][0] * 17 + lobes[0][1] * 5)), wall = share >= 1, made = 0, rim = outline(lobes);
        lobes.forEach(function (l, li) {
            var n = Math.max(6, Math.ceil(l[2] * 6.283 / 0.16));
            for (var ri = 0; ri < rim[li].length; ri++) {
                var k = rim[li][ri];
                var a = k / n * 6.283, ux = Math.sin(a), uz = Math.cos(a), x = l[0] + ux * l[2], z = l[1] + uz * l[2];
                if (made > 700 || lineDist(x, z) > NEAR.tee) continue;
                if (!wall && smooth(x * 0.45, z * 0.45) > 0.25 + share * 0.6) continue;
                var w = P.waterAt(hole, x - ux * 0.12, z - uz * 0.12);
                if (!w) continue;
                made++;
                if (share === 2) {
                    // Where the bank comes up out of the water, a little inside the line.
                    for (var d = 0; d < 0.45 && y(x - ux * d, z - uz * d) > w.y - 0.02; d += 0.05) ;
                    wood.box(x - ux * d, w.y - 0.1, z - uz * d, 0.09, 0.19, l[2] * 6.283 / n * 1.25, a + Math.PI / 2, SLEEPER[k % 3]);
                } else if (wall) {
                    stone(t, x, w.y + 0.01, z, 0.105 + rnd() * 0.02, 0.9, rnd);
                    stone(t, x + ux * 0.03, w.y + 0.11, z + uz * 0.03, 0.09 + rnd() * 0.03, 0.7, rnd, rnd() < 0.3);
                } else if (rnd() < 0.62) {
                    var r = 0.07 + rnd() * rnd() * 0.2;
                    stone(t, x + (rnd() - 0.3) * ux * 0.2, w.y + 0.02, z + (rnd() - 0.3) * uz * 0.2, r, 0.75, rnd, rnd() < 0.35, r > 0.11 && lineDist(x, z) < 22);
                }
            }
        });
    }

    /* One leaf: round, slit from the rim to the stalk, every other slice a shade
       darker for its ribs. The camera of a ball in the pond hangs a metre above
       it, so a hexagon with a slice out read as a hole in the picture (Mariestad 2). */
    var RIBS = 11, SLIT = 0.36;
    function lilyPad(t, hole, x, y, z, r, turn, hex) {
        for (var c = 0; c < 4; c++) if (!P.waterAt(hole, x + Math.sin(c * 1.571) * r * 1.8, z + Math.cos(c * 1.571) * r * 1.8)) return;      // not up on the bank
        var step = (6.283 - SLIT) / RIBS, dark = ((hex >> 16) * 0.9 << 16) | ((hex >> 8 & 255) * 0.92 << 8) | (hex & 255) * 0.9;
        function rim(k) {
            var a = turn + k * step, l = r * (k === 0 || k === RIBS ? 0.93 : 1 - 0.05 * hash(k + x, z));
            return [x + Math.sin(a) * l, y, z + Math.cos(a) * l];
        }
        for (var k = 0; k < RIBS; k++) t.tri([x, y, z], rim(k), rim(k + 1), k % 2 ? dark : hex);
    }

    // Lily pads: flat leaves lying on the water inside a ring, thinner to its edge.
    function lilies(t, f, hole, lineDist) {
        var b = [Infinity, Infinity, -Infinity, -Infinity], q, x, z, k;
        f.forEach(function (v, n) { b[n % 2] = Math.min(b[n % 2], v); b[2 + n % 2] = Math.max(b[2 + n % 2], v); });
        q = [{ p: f, box: b }];
        if (lineDist((b[0] + b[2]) / 2, (b[1] + b[3]) / 2) > NEAR.pond) return;
        for (var gx = Math.floor(b[0] / 0.18); gx * 0.18 < b[2]; gx++) for (var gz = Math.floor(b[1] / 0.18); gz * 0.18 < b[3]; gz++) {
            x = (gx + hash(gx, gz)) * 0.18; z = (gz + hash(gz, gx + 5)) * 0.18;
            if (hash(gx * 3, gz) < 0.25 + 0.4 * smooth(x * 0.7, z * 0.7) || !P.inField(q, x, z)) continue;
            var w = P.waterAt(hole, x, z);
            if (!w) continue;
            var r = 0.05 + 0.045 * hash(z, x), a = hash(x, z) * 6.28, u = w.y + 0.016 + 0.006 * hash(gz, gx), hex = [0x2c451d, 0x335022, 0x3d5a28][Math.floor(hash(gx, gz + 2) * 3)];
            lilyPad(t, hole, x, u, z, r, a, hex);
        }
    }

    /* A pond's fountain: drops thrown in arcs from the middle, each a soft
       streak along its way, with mist in the plume and foam where they land.
       The arcs are the vertex shader's, off the clock, in one draw call. */
    var DROPS = 520, JET = 0.62, FLING = 0.6;
    var SPRAY_VS = [
        'attribute vec4 drop;',      // its phase, bearing, reach and height
        'attribute vec3 corner;',    // across, along, and kind: 0 drop, 1 mist, 2 foam
        'uniform float time;',
        'varying vec3 vAt;',
        'void main(){',
        '  float k = fract(drop.x + time * 0.55);',
        '  vec2 out2 = vec2(sin(drop.y), cos(drop.y));',
        '  vec3 at = vec3(out2.x * drop.z * k, 4.0 * drop.w * k * (1.0 - k), out2.y * drop.z * k);',
        '  vec3 way = vec3(out2.x * drop.z, 4.0 * drop.w * (1.0 - 2.0 * k), out2.y * drop.z);',
        '  float a = smoothstep(0.0, 0.08, k) * (1.0 - 0.35 * k);',
        '  vec3 pos;',
        '  if (corner.z > 1.5) {',
        '    pos = vec3(out2.x * drop.z + corner.x * (0.03 + 0.05 * k), 0.012, out2.y * drop.z + corner.y * (0.03 + 0.05 * k));',
        '    a = (1.0 - k) * 0.55;',
        '    pos = (modelViewMatrix * vec4(pos, 1.0)).xyz;',
        '  } else {',
        '    vec3 c = (modelViewMatrix * vec4(at, 1.0)).xyz, v = (modelViewMatrix * vec4(way, 0.0)).xyz;',
        '    vec2 dir = normalize(v.xy + vec2(1e-4, 0.0));',
        '    float mist = step(0.5, corner.z), fine = max(0.0045 + 0.004 * k, -c.z * 0.0011);',
        '    float w = mix(fine, 0.05 + 0.09 * k, mist), l = mix(0.030 + 0.016 * length(v), 0.07 + 0.10 * k, mist);',
        '    pos = c + vec3(dir * corner.y * l + vec2(-dir.y, dir.x) * corner.x * w, 0.0);',
        '    a *= mix(0.62, 0.075, mist);',
        '  }',
        '  vAt = vec3(corner.xy, a);',
        '  gl_Position = projectionMatrix * vec4(pos, 1.0);',
        '}'
    ].join('\n');
    var SPRAY_FS = [
        'uniform vec3 tint;',
        'varying vec3 vAt;',
        'void main(){',
        '  float r = dot(vAt.xy, vAt.xy);',
        '  if (r > 1.0) discard;',
        '  gl_FragColor = vec4(tint, vAt.z * (1.0 - r));',
        '}'
    ].join('\n');
    function fountain(group, x, y, z, theme) {
        var n = DROPS * 4, pos = new Float32Array(n * 3), drop = new Float32Array(n * 4), cor = new Float32Array(n * 3), idx = [];
        for (var i = 0; i < DROPS; i++) {
            var kind = i % 13 === 0 ? 2 : i % 5 === 0 ? 1 : 0, inner = i % 3 === 0;
            var b = kind === 2 ? hash(i, 7) * 6.283 : (i % 24) / 24 * 6.283 + (hash(i, 7) - 0.5) * 0.2;
            var f = FLING * (inner ? 0.5 : 0.9 + 0.2 * hash(i, 11)), h = JET * (inner ? 1 : 0.78) * (0.92 + 0.12 * hash(i, 5));
            for (var c = 0; c < 4; c++) {
                drop.set([hash(i, 3), b, f, h], (i * 4 + c) * 4);
                cor.set([c & 1 ? 1 : -1, c & 2 ? 1 : -1, kind], (i * 4 + c) * 3);
            }
            idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('drop', new THREE.BufferAttribute(drop, 4));
        g.setAttribute('corner', new THREE.BufferAttribute(cor, 3));
        g.setIndex(idx);
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.3, 0), 1.2);
        var sky = new THREE.Color(theme && theme.sky ? theme.sky[1] : 0xdfe8ec).convertSRGBToLinear().lerp(new THREE.Color(1, 1, 1), 0.55);
        var m = new THREE.Mesh(g, new THREE.ShaderMaterial({
            uniforms: { time: { value: 0 }, tint: { value: new THREE.Vector3(sky.r, sky.g, sky.b) } },
            vertexShader: SPRAY_VS, fragmentShader: SPRAY_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide
        }));
        m.name = 'scenery-fountain';
        m.renderOrder = 3;      // over the water it falls on
        m.position.set(x, y, z);
        var top = new THREE.Group();
        top.userData.moves = true;
        top.add(m);
        group.add(top);
        fountains.push(m);
    }

    /* A plank bridge from bank to bank: [x, z, x, z, width]. The planks lie
       across it, each its own shade. For the eye alone, as a path is. An
       end that is out in the water stands over it: that is a jetty. */
    var PLANK = [0x8f8271, 0x9c8f7d, 0x857867, 0xa39785];
    function bridge(t, q, y, hole) {
        var dx = q[2] - q[0], dz = q[3] - q[1], L = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), a = end(q[0], q[1]), b = end(q[2], q[3]), n = Math.round(L / 0.055), i, k;
        function end(x, z) { var w = P.waterAt(hole, x, z); return w ? w.y + 0.1 : y(x, z); }
        if (a === null || b === null) return;
        var top = Math.max(a, b);
        // Clear of a bank that rises under it (Äppelgården 18's island).
        for (i = 0; i <= 8; i++) for (k = -0.5; k <= 0.5; k += 0.5) {
            var by = y(q[0] + dx * i / 8 + Math.cos(yaw) * k * q[4], q[1] + dz * i / 8 - Math.sin(yaw) * k * q[4]);
            if (by !== null) top = Math.max(top, by);
        }
        top += 0.03;
        for (i = 0; i < n; i++) {
            k = (i + 0.5) / n;
            t.box(q[0] + dx * k, top, q[1] + dz * k, q[4], 0.03, L / n * 0.86, yaw, PLANK[Math.floor(hash(q[0] + i, q[1]) * 4)]);
        }
        // A long one stands on posts.
        if (L > 4) for (k = 0.35; k < L; k += 0.55) for (i = -1; i <= 1; i += 2) {
            t.box(q[0] + dx * k / L + Math.cos(yaw) * i * q[4] * 0.42, top - 0.5, q[1] + dz * k / L - Math.sin(yaw) * i * q[4] * 0.42, 0.04, 0.48, 0.04, yaw, 0x3d342b);
        }
        for (i = -1; i <= 1; i += 2) {
            t.box((q[0] + q[2]) / 2 + Math.cos(yaw) * i * q[4] * 0.42, top - 0.07, (q[1] + q[3]) / 2 - Math.sin(yaw) * i * q[4] * 0.42, 0.05, 0.07, L * 0.98, yaw, 0x5a4c3d);
        }
    }

    /* The bridges read one by one off the aerials: [x, z, x, z, width, look].
       `planks` its shades or `flat` one colour, `kerb` a beam and `stones` a row
       of them along each side, `flare` how much wider its ends are, `posts` a
       handrail. The game's ditch is wider than the real one, so the deck goes
       on until it lies on the bank. */
    var DECK = {
        wood: { planks: [0x837465, 0x8e7f70, 0x77695b, 0x978979], kerb: 0x5f5145 },
        grey: { planks: [0xa09d94, 0xaba89f, 0x94918a, 0xb3b0a6] },
        dark: { flat: 0x4a4b4c, kerb: 0x8a867c },
        road: { flat: 0x3a3c40, kerb: 0xa9a698 },
        slab: { flat: 0x99958a, stones: true, flare: 0.35 },
        green: { flat: 0x4f7d55, kerb: 0x9a978c },
        greenrail: { flat: 0x4f7d55, kerb: 0x9a978c, posts: 0xd0cec4 }
    };
    function deckBridge(t, q, y, hole) {
        var look = DECK[q[5]], dx = q[2] - q[0], dz = q[3] - q[1], L = Math.hypot(dx, dz) || 1, c = dx / L, s = dz / L, W = q[4] / 2, i, e;
        function bank(x, z, k) {
            for (var r = 0; r < 1.4 && P.waterAt(hole, x, z); r += 0.1) { x += c * 0.1 * k; z += s * 0.1 * k; }
            return [x, z];
        }
        var A = bank(q[0], q[1], -1), B = bank(q[2], q[3], 1), a = y(A[0], A[1]), b = y(B[0], B[1]);
        if (a === null || b === null) return;
        L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        var n = look.planks ? Math.round(L / 0.055) : Math.max(6, Math.round(L / 0.2)), yaw = Math.atan2(c, s), rise = Math.min(0.06, L * 0.03);
        function top(k) { return a + (b - a) * k + 0.03 + rise * 4 * k * (1 - k); }
        function half(k) { return W * (1 + (look.flare || 0) * Math.pow(2 * k - 1, 2)); }
        function at(k, u, up) { return [A[0] + (B[0] - A[0]) * k - s * u, up, A[1] + (B[1] - A[1]) * k + c * u]; }
        function beam(k, v, e) {                        // follows the deck's rise
            var r = [W - 0.018, W + 0.018].map(function (u) { return [at(k, e * u, top(k)), at(v, e * u, top(v)), at(v, e * u, top(v) + 0.035), at(k, e * u, top(k) + 0.035)]; });
            r.forEach(function (q) { t.quad(q[0], q[1], q[2], q[3], look.kerb, 0.85); });
            t.quad(r[0][3], r[0][2], r[1][2], r[1][3], look.kerb);
        }
        for (i = 0; i < n; i++) {
            var k = i / n, v = (i + (look.planks ? 0.86 : 1)) / n, h = half(k), j = half(v), hex = look.planks ? look.planks[Math.floor(hash(q[0] + i, q[1]) * 4)] : look.flat;
            t.quad(at(k, -h, top(k)), at(v, -j, top(v)), at(v, j, top(v)), at(k, h, top(k)), hex, 0.95 + 0.1 * hash(i, q[1]));
            for (e = -1; e <= 1; e += 2) t.quad(at(k, e * h, top(k) - 0.09), at(v, e * j, top(v) - 0.09), at(v, e * j, top(v)), at(k, e * h, top(k)), look.stones ? 0x7d796e : 0x544a3e);
        }
        for (e = -1; e <= 1; e += 2) {
            var m = look.stones ? Math.max(3, Math.round(L / 0.13)) : 8;
            for (i = 0; i < m; i++) {
                var f = (i + 0.5) / m, o = at(f, e * half(f), top(f));
                if (look.stones) stone(t, o[0], o[1] - 0.01, o[2], 0.05 + 0.035 * hash(i, q[0] + e), 0.8, seeded(Math.round(q[0] * 91 + i * 7 + e)), false, false, 0x8d897e);
                else if (look.kerb) beam(i / m, (i + 1) / m, e);
            }
            if (look.posts) for (i = 0; i <= 4; i++) {
                var p = at(i / 4, e * W, top(i / 4));
                t.box(p[0], p[1], p[2], 0.02, 0.19, 0.02, yaw, look.posts);
                if (i === 4) continue;
                p = at((i + 0.5) / 4, e * W, top((i + 0.5) / 4));
                t.box(p[0], p[1] + 0.175, p[2], 0.02, 0.018, L / 4, yaw, look.posts);
            }
        }
    }

    /* An old bridge of cut stone, one round arch over the water and a parapet
       along each side: Åtvidaberg's twelfth, off a still of a film from there. */
    var ASHLAR = [0x77746a, 0x6b685f, 0x827e73, 0x625f57];
    function stoneBridge(t, q, y, hole) {
        var m = 1 / G3.CONFIG.LONG_M, dx = q[2] - q[0], dz = q[3] - q[1], L = Math.hypot(dx, dz), W = q[4] / 2, c = dx / L, s = dz / L;
        var a = y(q[0], q[1]), b = y(q[2], q[3]), mid = P.waterAt(hole, (q[0] + q[2]) / 2, (q[1] + q[3]) / 2);
        if (a === null || b === null) return;
        var foot = (mid ? mid.y : Math.min(a, b) - 0.7 * m) - 0.1, R = 1.15 * m, spring = mid ? mid.y : foot + 0.1, n = 36, i, e;
        function at(u, w, up) { return [q[0] + c * u - s * w, up, q[1] + s * u + c * w]; }
        function road(u) { var k = u / L; return a + (b - a) * k + 0.02 + Math.max(0, spring + R + 0.35 * m - (a + b) / 2) * 4 * k * (1 - k); }
        function under(u) { var d = Math.abs(u - L / 2); return d < R ? spring + Math.sqrt(R * R - d * d) : foot; }
        for (i = 0; i < n; i++) {
            var u = L * i / n, v = L * (i + 1) / n, hex = ASHLAR[Math.floor(hash(q[0] + i, q[1]) * 4)];
            t.quad(at(u, -W, road(u)), at(v, -W, road(v)), at(v, W, road(v)), at(u, W, road(u)), 0x857c6b);
            // The vault, seen from the water.
            if (under(u) > foot || under(v) > foot) t.quad(at(u, -W, under(u)), at(v, -W, under(v)), at(v, W, under(v)), at(u, W, under(u)), 0x37352f);
            for (e = -1; e <= 1; e += 2) {
                var out = e * (W + 0.03), inn = e * (W - 0.03), up = 0.5 * m;
                // Laid in courses, a stone two slices long and the next course half a stone on.
                for (var r = 0; r < 5; r++) {
                    var stone = ASHLAR[Math.floor(hash(q[0] + Math.floor((i + r % 2) / 2) * 1.7, q[1] + r * 2.3 + e) * 4)], lo = r / 5, hi = (r + 1) / 5;
                    var u0 = under(u), v0 = under(v), u1 = road(u) + up, v1 = road(v) + up;
                    t.quad(at(u, out, u0 + (u1 - u0) * lo), at(v, out, v0 + (v1 - v0) * lo), at(v, out, v0 + (v1 - v0) * hi), at(u, out, u0 + (u1 - u0) * hi), stone);
                }
                t.quad(at(u, inn, road(u)), at(v, inn, road(v)), at(v, inn, road(v) + up), at(u, inn, road(u) + up), hex);
                t.quad(at(u, out, road(u) + up), at(v, out, road(v) + up), at(v, inn, road(v) + up), at(u, inn, road(u) + up), 0x918d81);
            }
        }
        for (e = -1; e <= 1; e += 2) for (i = 0; i <= L; i += L) t.quad(at(i, e * (W + 0.03), foot), at(i, e * (W - 0.03), foot), at(i, e * (W - 0.03), road(i) + 0.5 * m), at(i, e * (W + 0.03), road(i) + 0.5 * m), ASHLAR[0]);
    }

    // A railed deck along a cabin's wall, on the right of [x, z] → [x, z] as seen on a map.
    function deck(t, q, y) {
        var dx = q[2] - q[0], dz = q[3] - q[1], L = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), sx = -Math.cos(yaw), sz = Math.sin(yaw), w = q[4], i, k, hi = -Infinity, lo = Infinity;
        for (k = 0; k <= 4; k++) {
            var g = y(q[0] + dx * k / 4 + sx * w / 2, q[1] + dz * k / 4 + sz * w / 2);
            if (g !== null) { hi = Math.max(hi, g); lo = Math.min(lo, g); }
        }
        if (hi === -Infinity) return;
        var top = hi + 0.05, mx = (q[0] + q[2]) / 2, mz = (q[1] + q[3]) / 2, n = Math.max(2, Math.round(L / 0.5));
        t.box(mx + sx * w / 2, lo - 0.05, mz + sz * w / 2, w, top - lo + 0.05, L, yaw, 0x4b2a20);
        t.box(mx + sx * w / 2, top, mz + sz * w / 2, w, 0.015, L, yaw, 0x6b5a49);
        t.box(mx + sx * w, top + 0.03, mz + sz * w, 0.02, 0.1, L, yaw, 0x6e2318);
        t.box(mx + sx * w, top + 0.16, mz + sz * w, 0.035, 0.025, L, yaw, 0x3a2620);
        for (i = 0; i <= n; i++) {
            k = i / n;
            t.box(q[0] + dx * k + sx * w, top, q[1] + dz * k + sz * w, 0.03, 0.17, 0.03, yaw, 0x3a2620);
        }
    }

    // Bushes and bracken at the foot of the trees along the hole, and a
    // boulder here and there; hugging the trunk, which is what stops a ball.
    var LEAF = [0x47682f, 0x55773a, 0x3c5a2b, 0x6d7d38, 0x5f6a34];
    function undergrowth(t, bushes, trees, lineDist, y) {
        var near = [];
        trees.forEach(function (w) {
            var x = w.x + w.w / 2, z = w.z + w.d / 2, h = hash(x * 1.7, z * 0.9);
            if (h > 0.42) return;
            var d = lineDist(x, z);
            if (d < NEAR.bush) near.push([d, x, z, h]);
        });
        near.sort(function (a, b) { return a[0] - b[0]; });
        near.slice(0, MAX_BUSHES).forEach(function (q) {
            var rnd = seeded(Math.round(q[1] * 101 + q[2] * 17)), a = rnd() * 6.283, r = 0.16 + rnd() * 0.12;
            var x = q[1] + Math.sin(a) * r, z = q[2] + Math.cos(a) * r, g = y(x, z);
            if (g === null) return;
            // Beside the stem, never under it: a birch grew out of a boulder.
            if (q[3] < 0.05) {
                var big = 0.08 + rnd() * 0.07, off = big * 1.15 + 0.09;
                x = q[1] + Math.sin(a) * off; z = q[2] + Math.cos(a) * off; g = y(x, z);
                if (g !== null) stone(t, x, g + 0.02, z, big, 0.75, rnd, true, true);
                return;
            }
            bushes.push({ x: x, y: g - 0.02, z: z, s: 0.17 + rnd() * 0.17, yaw: rnd() * 6.283, hex: LEAF[Math.floor(rnd() * LEAF.length)] });
        });
    }

    // A made-up course's stones are broken and weathered in the shader (render-bushes.js, cragify).
    function rough(mesh) { if (mesh) G3.draw.cragify(mesh.material); return mesh; }

    /* Stones along the ponds and burns of a made-up long hole, in the runs
       `edging` has, off the waterline render.js → shoreSheet found (`line`:
       a point, its water's level and the way to the water). They lie in the
       water's edge and never on the bank: the bank is in play, and a stone
       there would be one the ball rolls through. One mesh for the hole. */
    S.shoreStones = function (group, line, hole, theme) {
        if (!line.length) return;
        _c = _c || new THREE.Color();
        var most = G3.sizes(hole).shoreStone, t = new Tris(), rnd = seeded(line.length * 31 + 7), cells = {}, made = 0;
        var tint = new THREE.Color(theme.rock || (theme.ridge && theme.ridge.cap) || 0x8b8578)
            .lerp(new THREE.Color(0x5e5a50), 0.4).multiplyScalar(0.62).getHex();       // wet, so darker than the dry rock
        var often = Math.min(1, 1200 / line.length);       // spread over all the water, not spent on the first pond
        for (var i = 0; i < line.length && made < 260; i++) {
            var q = line[i];
            // Thick where a slow noise says so, bare bank between.
            // A paddy's edge is laid by hand, so it goes all the way round (`laid`).
            var run = smooth(q.x * 0.21 + 40, q.z * 0.21 + 40);
            if (!q.laid && (run < 0.52 || rnd() > (0.35 + (run - 0.52) * 1.6) * often)) continue;
            var r = most * (q.laid ? 0.5 + 0.3 * rnd() : 0.28 + 0.72 * rnd() * rnd()), x = q.x + q.dx * r * 0.7, z = q.z + q.dz * r * 0.7;
            var key = Math.round(x / 0.3) + ',' + Math.round(z / 0.3), w = P.waterAt(hole, x, z), g = P.surfaceTop(hole, x, z);
            // Wet under its middle, or it is on the bank round a bend.
            if (cells[key] || !w || (g && g.y > w.y)) continue;
            cells[key] = 1;
            made++;
            stone(t, x, q.y + r * 0.1, z, r, 0.62, rnd, rnd() < 0.3, r > most * 0.6, tint);
        }
        rough(t.mesh(group, 'shore-stones', true, false));
    };

    /* The rocks in play on a made-up long hole (courses.crag), given as their
       bodies (physics.wallBox): one worn stone as wide and as high as what the
       ball meets, a couple of small ones fallen at its foot, all of a hole's
       in one mesh. They were three faceted lumps each until v1.559.0, and on
       the real courses (Tyresö's knolls) until v1.636.0. */
    S.outcrops = function (group, list, theme, real) {
        _c = _c || new THREE.Color();
        var t = new Tris(), tint = new THREE.Color(theme.rock || (theme.ridge && theme.ridge.cap) || 0x8b8578)
            .lerp(new THREE.Color(0x77736a), 0.35).multiplyScalar(0.78).getHex();
        if (real) tint = undefined;      // a real course's are the granite its loose boulders are
        list.forEach(function (B) {
            var s = Math.max(B.hw, B.hd), rnd = seeded(Math.round(B.cx * 41 + B.cz * 7)), foot = B.base + 0.3, h = B.top - foot, r = s * 1.12, i, a, q;
            stone(t, B.cx, foot + h * 0.1, B.cz, r, h * 0.95 / r, rnd, rnd() < 0.5, s > 0.9 ? 2 : 1, tint);
            for (i = 0; i < 2; i++) {
                a = rnd() * 6.283;
                q = s * (0.2 + rnd() * 0.16);
                stone(t, B.cx + Math.cos(a) * s * 0.98, foot + q * 0.2, B.cz + Math.sin(a) * s * 0.98, q, 0.8, rnd, rnd() < 0.5, 0, tint);
            }
        });
        if (real) weather(t.mesh(group, 'outcrops', true, false, stoneSkin()));
        else rough(t.mesh(group, 'outcrops', true, false));
    };

    // Boulders of [{ x, y, z, r, tall, moss }] in one mesh, coarse or `fine` (render-forest.js).
    S.boulders = function (group, name, list, fine) {
        _c = _c || new THREE.Color();
        var t = new Tris(), rnd = seeded(71);
        list.forEach(function (q) { stone(t, q.x, q.y, q.z, q.r, q.tall, rnd, q.moss, fine); });
        return weather(t.mesh(group, name, true, false, stoneSkin()));
    };

    S.build = function (group, hole, theme) {
        train = null;
        fountains = [];
        traffic = [];
        var sc = hole && hole.scenery;
        if (!sc) return;
        _c = _c || new THREE.Color();
        var T = hole.tee, A = hole.aim || hole.cup, C = hole.cup;
        function seg(x, z, a, b) {
            var dx = b.x - a.x, dz = b.z - a.z, k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1e-6)));
            return Math.hypot(a.x + dx * k - x, a.z + dz * k - z);
        }
        function lineDist(x, z) { return Math.min(seg(x, z, T, A), seg(x, z, A, C)); }
        function y(x, z) { var g = P.surfaceTop(hole, x, z); return g ? g.y : null; }

        (sc.rails || []).forEach(function (l) {
            var st = rail(group, hole, l, lineDist, y);
            if (st && (!train || st[st.length - 1].s > train.len)) {
                if (train) group.remove(train.g);
                train = railcar(group, st);
            }
        });
        if (sc.roads) {
            var tar = new Tris();
            sc.roads.forEach(function (q) { road(tar, q, y); });
            tar.mesh(group, 'scenery-roads', false, true);
            // `driven`: each is one carriageway. Otherwise the main road has a car each way.
            sc.roads.forEach(function (q) {
                if (sc.driven) { cars(group, q, lineDist, y); return; }
                if (q[1] !== 1) return;
                for (var back = [], i = q[2].length - 2; i >= 0; i -= 2) back.push(q[2][i], q[2][i + 1]);
                [q[2], back].forEach(function (l) { cars(group, [q[0], 1, l], lineDist, y, { cars: 1, speed: 3.4 }); });
            });
        }
        if (sc.lanes) lanes(group, sc.lanes, lineDist, y);
        var walls = new Tris(), stones = new Tris(), wet = new Tris(), bushes = [];
        (sc.houses || []).forEach(function (q) {
            if (lineDist(q[0], q[1]) > NEAR.house || q[6] === 'none') return;
            var look = G3.sceneryProps && G3.sceneryProps[q[6]];
            if (look) look(walls, q, y); else house(walls, q, y, sc.tileRoofs);
        });
        (sc.props || []).forEach(function (q) {
            if (G3.sceneryProps && G3.sceneryProps[q[0]] && lineDist(q[1], q[2]) < NEAR.house) G3.sceneryProps[q[0]](walls, q[1], q[2], q[3], y, q[4]);
        });
        // By the 64 units, so that those behind the player are not drawn.
        var town = {};
        (sc.blocks || []).forEach(function (q) {
            if (lineDist(q[1][0], q[1][1]) > NEAR.house) return;
            var at = Math.floor(q[1][0] / 64) + ',' + Math.floor(q[1][1] / 64);
            block(town[at] || (town[at] = new Tris()), q, y);
        });
        Object.keys(town).forEach(function (at) { town[at].mesh(group, 'scenery-town', true, true); });
        (sc.decks || []).forEach(function (q) { if (lineDist(q[0], q[1]) < NEAR.house) deck(walls, q, y); });
        (sc.bridges || []).forEach(function (q) { if (lineDist(q[0], q[1]) < NEAR.house) (q[5] === 'stone' ? stoneBridge : DECK[q[5]] ? deckBridge : bridge)(walls, q, y, hole); });
        (sc.crags || []).forEach(function (q) { if (G3.sceneryProps && lineDist(q[0], q[1]) < NEAR.house) G3.sceneryProps.rock(stones, q[0], q[1], hash(q[0], q[1]) * 6.28, y, q[2]); });
        (sc.boulders || []).forEach(function (q) {
            var g = lineDist(q[0], q[1]) < NEAR.house ? y(q[0], q[1]) : null;
            if (g !== null) stone(stones, q[0], g + q[2] * 0.25, q[1], q[2], 0.8, seeded(Math.round(q[0] * 41)), false, true);
        });
        // A boulder in play: [x, z, across, height], as wide as the body the ball meets.
        (sc.erratics || []).forEach(function (q) {
            var g = lineDist(q[0], q[1]) < NEAR.house ? y(q[0], q[1]) : null;
            if (g !== null) stone(stones, q[0], g + q[3] * 0.12, q[1], q[2] * 0.52, q[3] * 0.88 / (q[2] * 0.52), seeded(Math.round(q[0] * 41)), true, true, 0x9c978c);
        });
        (sc.faces || []).forEach(function (l) { stoneFace(stones, l, lineDist, y); });
        (sc.teeStones || []).forEach(function (q) { if (G3.sceneryProps && lineDist(q[0], q[1]) < NEAR.tee) G3.sceneryProps.teeStone(stones, walls, q[0], q[1], q[2], y, q[3]); });
        (sc.tees || []).forEach(function (q) { if (q.stone && lineDist(q.x, q.z) < NEAR.tee) teeWall(stones, q, y); });
        // A channel laid with stone: [x, z, x, z, width], bigger along its sides.
        (sc.beds || []).forEach(function (q) {
            var rnd = seeded(Math.round(q[0] * 29)), dx = q[2] - q[0], dz = q[3] - q[1], L = Math.hypot(dx, dz), n = Math.ceil(L * q[4] * 80);
            for (var k = 0; k < n; k++) {
                var a = rnd(), side = (rnd() + rnd() * 0.4 - 0.7) * 1.4, rim = Math.abs(side) > 0.6, x = q[0] + dx * a - dz / L * side * q[4] / 2, z = q[1] + dz * a + dx / L * side * q[4] / 2, g = y(x, z);
                if (g !== null && lineDist(x, z) < NEAR.house) stone(stones, x, g + 0.03, z, (rim ? 0.09 : 0.05) + rnd() * 0.07, 0.6, rnd, rim && rnd() < 0.2);
            }
        });
        var core = sc.drystone && new Tris();
        (sc.drystone || []).forEach(function (l) { drystone(stones, core, l, lineDist, y); });
        if (core) weather(core.mesh(group, 'scenery-walls-dry', true, false, stoneSkin()), true);
        (sc.stones || []).forEach(function (l) {
            var rnd = seeded(Math.round(l[0] * 41));
            for (var i = 0; i + 3 < l.length; i += 2) {
                var L = Math.hypot(l[i + 2] - l[i], l[i + 3] - l[i + 1]), n = Math.ceil(L / 0.17);
                for (var k = 0; k <= n; k++) {
                    var x = l[i] + (l[i + 2] - l[i]) * k / n, z = l[i + 1] + (l[i + 3] - l[i + 1]) * k / n, g = y(x, z);
                    if (g !== null && lineDist(x, z) < NEAR.tee) { stone(stones, x, g + 0.05, z, 0.12, 0.9, rnd); stone(stones, x, g + 0.18, z, 0.1, 0.8, rnd, true); }
                }
            }
        });
        (sc.ponds || []).forEach(function (q) {
            if (q.some(function (l) { return lineDist(l[0], l[1]) < NEAR.pond; })) pond(wet, q, hole, y);
        });
        (sc.edging || []).forEach(function (share, k) { if (share && sc.ponds && sc.ponds[k]) edging(stones, walls, sc.ponds[k], share, hole, lineDist, y); });
        (sc.boards || []).forEach(function (q) { if (lineDist(q[0], q[1]) < NEAR.house) boards(walls, q, hole); });
        (sc.lilies || []).forEach(function (f) { lilies(wet, f, hole, lineDist); });
        // A pier of loose stone, out in the water: [x, z, x, z, width].
        (sc.piers || []).forEach(function (q) {
            var rnd = seeded(Math.round(q[0] * 31)), L = Math.hypot(q[2] - q[0], q[3] - q[1]), n = Math.ceil(L * 9);
            if (lineDist(q[0], q[1]) > NEAR.house) return;
            for (var k = 0; k <= n; k++) {
                var x = q[0] + (q[2] - q[0]) * k / n + (rnd() - 0.5) * q[4], z = q[1] + (q[3] - q[1]) * k / n + (rnd() - 0.5) * q[4], w = P.waterAt(hole, x, z);
                if (w) stone(stones, x, w.y + 0.01 - 0.03 * rnd(), z, 0.09 + rnd() * 0.1, 0.7, rnd, rnd() < 0.15);
            }
        });
        (sc.fountains || []).forEach(function (q) {
            var w = lineDist(q[0], q[1]) < NEAR.rail ? P.waterAt(hole, q[0], q[1]) : null;
            if (w) fountain(group, q[0], w.y, q[1], theme);
        });
        // A town goes without: the bushes are 8 calls and 60k triangles, its buildings 8 and 4k.
        if (!sc.blocks) undergrowth(stones, bushes, sc.trees || [], lineDist, y);
        // Boulders where the land breaks off to the water.
        var shore = 0;
        (sc.rocks || []).forEach(function (l) {
            var rnd = seeded(Math.round(l[0] * 53 + l[1]));
            for (var i = 0; i + 3 < l.length; i += 2) {
                var L = Math.hypot(l[i + 2] - l[i], l[i + 3] - l[i + 1]);
                for (var s = rnd() * 1.6; s < L; s += 0.7 + rnd() * 1.8) {
                    var x = l[i] + (l[i + 2] - l[i]) * s / L + (rnd() - 0.5) * 3.4, z = l[i + 1] + (l[i + 3] - l[i + 1]) * s / L + (rnd() - 0.5) * 2.4;
                    var d = lineDist(x, z), g = d < NEAR.shore && shore < 150 ? y(x, z) : null;
                    if (g === null) continue;
                    shore++;
                    stone(stones, x, g - 0.04, z, 0.18 + rnd() * rnd() * 0.75, 0.5, rnd, rnd() < 0.4, d < 30);
                }
            }
        });
        // Stones in a lake's edge, a few together and then none for a while.
        if (G3.realHole(hole) && G3.draw.lakeShore && !theme.beach) {
            var washed = 0;
            G3.draw.lakeShore(hole).forEach(function (q) {
                if (washed > 260 || hash(q.x, q.z) > 1.5 * smooth(q.x * 0.35 + 9, q.z * 0.35) - 0.7 || lineDist(q.x, q.z) > NEAR.pond) return;
                washed++;
                var rnd = seeded(Math.round(q.x * 97 + q.z * 31)), r = 0.05 + rnd() * rnd() * 0.17, out = (rnd() * 0.5 - 0.08);
                stone(stones, q.x + q.dx * out + (rnd() - 0.5) * 0.2, q.y + 0.01, q.z + q.dz * out + (rnd() - 0.5) * 0.2, r, 0.7, rnd, rnd() < 0.15, r > 0.12 && lineDist(q.x, q.z) < 22);
            });
        }
        if (sc.hay) longGrass(group, patches(sc, 'hay'), hole, lineDist, y, sc.meadow, sc.gold ? GOLD : null);
        if (sc.heath) longGrass(group, patches(sc, 'heath'), hole, lineDist, y, false, HEATHER);
        if (sc.reed) longGrass(group, patches(sc, 'reed'), hole, lineDist, y, false, REED_BED);
        // Green reeds along a creek (Tyresö): cards only, the ground under them stays grass.
        if (sc.sedge) longGrass(group, sc.sedge, hole, lineDist, y, true, REEDS, true);
        if (sc.sedge) longGrass(group, sc.sedge, hole, lineDist, y, true, SEDGE, true);
        if (sc.crops) farmland(group, sc.crops, hole, lineDist, y);
        // The lake, one level sheet out to where the air takes it.
        if (sc.lake && G3.render.waterMaterial) {
            var bent = G3.render.lakeSheet(hole, sc.lake);
            var sea = new THREE.Mesh(bent || new THREE.PlaneGeometry(460, 900), G3.render.waterMaterial(sc.lake.sea && theme.sea ? Object.assign({}, theme, { water: theme.sea }) : theme, { skyOnly: true }));
            if (!bent) {
                sea.rotation.x = -Math.PI / 2;
                sea.position.set(sc.lake.x0 + 230, sc.lake.y, sc.d / 2);
            }
            sea.name = 'scenery-lake';
            group.add(sea);
        }
        (sc.turbines || []).forEach(function (q) {
            var tg = new THREE.Group(), gy = y(q[0], q[1]);
            tg.position.set(q[0], gy !== null ? gy : G3.render.groundY ? G3.render.groundY(q[0], q[1]) : -0.6, q[1]);
            tg.rotation.y = 4.2;
            G3.render.addTurbine(tg, { x: q[0], z: q[1], h: q[2], w: q[3] });
            tg.traverse(function (m) { m.castShadow = false; });
            group.add(tg);
        });
        walls.mesh(group, 'scenery-houses', true, true);
        stones = stones.mesh(group, 'scenery-stones', true, false, stoneSkin());
        if (G3.realHole(hole)) weather(stones);
        wet.mesh(group, 'scenery-reeds', false, true);
        if (bushes.length) G3.render.leafBushes(group, bushes, { lo: true, cast: false, maxDist: 45 });
    };
})(window.G3);
