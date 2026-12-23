/* The forest floor of a pine course (theme.tallhed: Sveg), off the owner's
   photos of 2026-12-23: between the trees no mower goes, and what grows is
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

    /* By lodProfile's tier, from the lowest: how far off the carpet and the
       sprigs are drawn, and from where the carpet has every other row only. */
    var LOD = [
        { floor: 15, sprigs: 0, fine: 0 },
        { floor: 25, sprigs: 7, fine: 10 },
        { floor: 36, sprigs: 11, fine: 17 }
    ];
    var FADE = 0.68;            // it starts to go at this much of that distance
    var CELL = 8, STEP = 0.25, SPRIG = 0.16;    // a cell, the carpet's mesh, between sprigs
    var KEEP = 60;              // a cell this far off is let go of
    var SLICE = 2.5;            // ms of a frame spent on ground coming near
    var GRID = 0.5;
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
       and lichen of it; the rest is needles. Forest is where trees stand
       close, and stops short of everything mown, paved, wet or built. */
    function gridOf(hole) {
        var sc = hole.scenery, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        sc.trees.forEach(function (t) { x0 = Math.min(x0, t.x); z0 = Math.min(z0, t.z); x1 = Math.max(x1, t.x); z1 = Math.max(z1, t.z); });
        x0 = Math.floor(x0 - 4); z0 = Math.floor(z0 - 4);
        var nx = Math.ceil((x1 + 4 - x0) / GRID) + 1, nz = Math.ceil((z1 + 4 - z0) / GRID) + 1;
        var near = new Float32Array(nx * nz), rgba = new Uint8Array(nx * nz * 4), i, j;
        function round(x, z, r, fn) {
            for (var b = Math.max(0, Math.ceil((z - r - z0) / GRID)); b < nz && z0 + b * GRID <= z + r; b++) {
                for (var a = Math.max(0, Math.ceil((x - r - x0) / GRID)); a < nx && x0 + a * GRID <= x + r; a++) {
                    var d = Math.hypot(x0 + a * GRID - x, z0 + b * GRID - z);
                    if (d < r) fn(b * nx + a, d);
                }
            }
        }
        sc.trees.forEach(function (t) {
            round(t.x + t.w / 2, t.z + t.d / 2, 3.2, function (n, d) { var k = 1 - d * d / 10.24; near[n] += k * k; });
        });
        // Greens, tees and bunkers, with their aprons.
        hole.pads.forEach(function (p) {
            if (p.kind === 'rough' || p.fairwayPaint || !p.inlay && p.w > 12) return;
            var r = p.r || Math.max(p.w, p.d) / 2, room = p.kind === 'sand' ? 0.5 : 1.1;
            round(p.x + p.w / 2, p.z + p.d / 2, r + room + 0.8, function (n, d) { near[n] *= ease(r + room - 0.4, r + room + 0.8, d); });
        });
        sc.houses.forEach(function (q) { round(q[0], q[1], q[2] * 0.6 + 1, function (n) { near[n] = 0; }); });
        var E = DW.fwyEdge.tex && DW.fwyEdge.tex.image, box = DW.fwyEdge.box;
        // The fairway's ramp and the paving, off the same sheet the turf is painted by.
        function edge(x, z, c) {
            var a = Math.floor((x - box[0]) * box[2] * E.width), b = Math.floor((z - box[1]) * box[3] * E.height);
            return a < 0 || b < 0 || a >= E.width || b >= E.height ? 0 : E.data[(b * E.width + a) * 4 + c];
        }
        for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) {
            var n = j * nx + i, x = x0 + i * GRID, z = z0 + j * GRID;
            if (near[n] < 0.3) continue;
            var m = ease(0.6, 1.1, near[n] + (noise(x * 0.45, z * 0.45) - 0.5) * 0.7);
            if (E) {
                // Closer to the cut where the wood is thick: a lane between pines has no first cut.
                var k = ease(1.1, 2.4, near[n]);
                m *= 1 - ease(4 + k * 36, 24 + k * 76, edge(x, z, 0));
                if (edge(x, z, 2) || edge(x - 0.35, z, 2) || edge(x + 0.35, z, 2) || edge(x, z - 0.35, 2) || edge(x, z + 0.35, 2)) m = 0;
            }
            if (m > 0 && P.waterAt(hole, x, z)) m = 0;
            if (m <= 0) continue;
            var sun = 1 - ease(1.5, 3.4, near[n]);
            var heath = ease(0.66, 0.76, noise(x * 0.16 + 40, z * 0.16 + 7) + (noise(x * 0.8, z * 0.8 + 9) - 0.5) * 0.34 + sun * 0.1 - 0.04);
            var berry = ease(0.26, 0.46, noise(x * 0.17 + 3, z * 0.17 + 21) * 0.62 + noise(x * 0.62 + 8, z * 0.62) * 0.38);
            var pale = 0.8 * ease(0.5, 0.74, noise(x * 0.42 + 60, z * 0.42 + 5) * 0.45 + noise(x * 0.95, z * 0.95 + 30) * 0.55);
            berry *= 1 - heath; pale *= 1 - Math.max(heath, berry * 0.85);
            rgba[n * 4] = Math.round(m * 255); rgba[n * 4 + 1] = Math.round(berry * 255);
            rgba[n * 4 + 2] = Math.round(heath * 255); rgba[n * 4 + 3] = Math.round(pale * 255);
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
    var BERRY = [[92, 124, 40], [76, 108, 36], [112, 140, 50], [64, 96, 34], [128, 146, 58]];
    var _tex = null;
    function textures() {
        if (_tex) return _tex;
        var T = _tex = {};
        T.needles = carpetTex(512, [84, 62, 42], 5, function (g, put, rnd) {
            dabs(g, put, rnd, 90, [[62, 46, 32], [106, 80, 52], [70, 74, 36]], 34, 0.35);
            strokes(g, put, rnd, 11000, [[126, 90, 56], [92, 64, 42], [148, 112, 70], [66, 46, 32], [112, 74, 44]], 8, 0.9);
            leaves(g, put, rnd, 150, [[70, 80, 34], [104, 58, 34], [96, 84, 46]], 7, 0.6);
            strokes(g, put, rnd, 22, [[96, 82, 68], [76, 60, 46]], 46, 1.8);
            for (var i = 0; i < 30; i++) put(9, function () {       // cones
                g.fillStyle = 'rgb(48,34,24)'; g.beginPath(); g.ellipse(0, 0, 4.6, 3.4, 0.6, 0, 6.3); g.fill();
                g.fillStyle = 'rgb(116,86,58)'; g.beginPath(); g.ellipse(-0.6, -0.9, 2.6, 1.7, 0.6, 0, 6.3); g.fill();
            });
        });
        T.berry = carpetTex(512, [34, 38, 18], 9, function (g, put, rnd) {
            strokes(g, put, rnd, 500, [[70, 52, 34], [52, 58, 26]], 20, 1.3);
            leaves(g, put, rnd, 4600, BERRY, 14, 0.5);
            leaves(g, put, rnd, 120, [[150, 70, 40], [168, 112, 52]], 12, 0.8);
            dabs(g, put, rnd, 60, [[170, 36, 30]], 2.6, 1);
        });
        T.heather = carpetTex(512, [36, 32, 20], 13, function (g, put, rnd) {
            strokes(g, put, rnd, 3000, [[72, 82, 42], [92, 92, 54], [70, 54, 40]], 14, 1.5);
            leaves(g, put, rnd, 9000, [[116, 62, 96], [98, 52, 84], [128, 76, 108], [66, 70, 32], [74, 58, 40], [56, 64, 28]], 6, 0.6);
        });
        T.pale = carpetTex(256, [66, 64, 38], 17, function (g, put, rnd) {
            dabs(g, put, rnd, 120, [[76, 90, 36], [64, 78, 30]], 16, 0.6);
            dabs(g, put, rnd, 200, [[104, 110, 82], [92, 100, 70]], 7, 0.55);
            dabs(g, put, rnd, 1900, [[132, 138, 112], [116, 122, 96], [78, 84, 52], [70, 60, 40]], 2.2, 0.8);
            strokes(g, put, rnd, 160, [[120, 86, 54]], 12, 1.1);
        });
        // Side on, on nothing: berry shrub, heather, dry grass, a young pine.
        var cv = document.createElement('canvas'), S = 256, g = null, rnd = rng(29), i, k;
        cv.width = S * 4; cv.height = S;
        g = G3.paper(cv); g.lineCap = 'round';
        function tile(n, draw) { g.save(); g.beginPath(); g.rect(n * S + 3, 0, S - 6, S); g.clip(); g.translate(n * S + S / 2, S); draw(); g.restore(); }
        function stem(x, y, x2, y2, w, c) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, (y + y2) / 2, x2, y2); g.stroke(); }
        function leaf(x, y, l, c) { g.save(); g.translate(x, y); g.rotate(rnd() * 6.283); g.fillStyle = c; g.beginPath(); g.ellipse(0, 0, l / 2, l * 0.29, 0, 0, 6.3); g.fill(); g.restore(); }
        tile(0, function () {
            for (i = 0; i < 17; i++) {
                var x = (rnd() - 0.5) * 130, tx = x * 1.55 + (rnd() - 0.5) * 20, ty = -120 - rnd() * 105 + Math.abs(x) * 0.7;
                stem(x * 0.6, 0, tx, ty, 3, 'rgb(74,62,34)');
                for (k = 0; k < 15; k++) { var t = 0.15 + k / 15 * 0.88; leaf(x * 0.6 + (tx - x * 0.6) * t * t + (rnd() - 0.5) * 34, ty * t + (rnd() - 0.5) * 14, 22 + rnd() * 9, tone(BERRY[Math.floor(rnd() * 5)], 0.62 + t * 0.5 + (rnd() - 0.5) * 0.25)); }
            }
        });
        tile(1, function () {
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

    var CLEAR = 'uniform vec2 uBand;\nuniform vec4 uClear;\n';
    function uniforms() { return { uBand: { value: new THREE.Vector2(1, 2) }, uClear: { value: new THREE.Vector4(1e6, 1e6, 1e6, 1e6) } }; }
    // `aFloor`: mask, berry, heather, lichen. `aRise`: how much of the height is shrub, which lies down round the ball and the golfer.
    function carpet() {
        var T = textures(), m = new THREE.MeshLambertMaterial({ map: T.needles, vertexColors: true }), u = m.userData.u = uniforms();
        u.uBerry = { value: T.berry }; u.uHeath = { value: T.heather }; u.uPale = { value: T.pale };
        m.onBeforeCompile = function (sh) {
            Object.keys(u).forEach(function (k) { sh.uniforms[k] = u[k]; });
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec4 aFloor;\nattribute float aRise;\n' + CLEAR + 'varying vec4 vFloor;\nvarying vec4 vOff;\nvarying float vFar;')
                .replace('#include <begin_vertex>', ['#include <begin_vertex>',
                    'vFloor = aFloor;',
                    'vOff = position.xzxz - uClear;',
                    'transformed.y -= aRise * (1.0 - smoothstep(0.16, 0.5, length(vOff.xy)) * smoothstep(0.12, 0.3, length(vOff.zw)));'].join('\n'))
                .replace('#include <project_vertex>', '#include <project_vertex>\nvFar = smoothstep(uBand.x, uBand.y, length(mvPosition.xyz));');
            sh.fragmentShader = sh.fragmentShader
                .replace('#include <common>', '#include <common>\nuniform sampler2D uBerry;\nuniform sampler2D uHeath;\nuniform sampler2D uPale;\nvarying vec4 vFloor;\nvarying vec4 vOff;\nvarying float vFar;')
                .replace('#include <map_fragment>', [
                    'vec3 fNeed = texture2D(map, vUv).rgb;',
                    'vec3 fBerry = texture2D(uBerry, vUv * 1.9).rgb;',
                    'vec3 fHeath = texture2D(uHeath, vUv * 2.1).rgb;',
                    'vec3 fPale = texture2D(uPale, vUv * 1.7).rgb;',
                    'float nL = dot(fNeed, vec3(0.6));',
                    // Leaf by leaf: what stands proud in its own sheet comes first.
                    'float kB = smoothstep(0.36, 0.60, vFloor.y + dot(fBerry, vec3(0.45)) - 0.38);',
                    'float kH = smoothstep(0.36, 0.60, vFloor.z + dot(fHeath, vec3(0.30)) - 0.32);',
                    'float kP = smoothstep(0.40, 0.62, vFloor.w + dot(fPale, vec3(0.30)) - 0.40);',
                    'vec3 fCol = mix(mix(mix(fNeed, fPale, kP), fBerry, kB), fHeath, kH);',
                    // Dry unmown grass along the edge.
                    'float kS = 1.0 - smoothstep(0.30, 0.72, vFloor.x + (nL - 0.45) * 0.5);',
                    'fCol = mix(fCol, fNeed * vec3(1.35, 1.62, 1.25), kS * 0.85);',
                    'float fray = vFloor.x + (nL - 0.45) * 0.55 + (fBerry.g - 0.3) * 0.22;',
                    'float ball = length(vOff.xy);',
                    'if (fray < ' + EDGE.toFixed(2) + ' || vFar + (nL + fBerry.g - 0.75) * 0.7 * step(0.001, vFar) > 0.97 || ball < 0.025 + nL * 0.05 + fBerry.g * 0.05) discard;',
                    'diffuseColor.rgb *= fCol;'].join('\n'));
        };
        m.customProgramCacheKey = function () { return 'forest-carpet'; };
        return m;
    }
    // One clump: three cards crossed. `aSeat`: x, y, z, height. `aLook`: turn, tile, shade, width.
    function sprigs() {
        var m = new THREE.MeshLambertMaterial({ map: textures().sprigs, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide }), u = m.userData.u = uniforms();
        m.onBeforeCompile = function (sh) {
            Object.keys(u).forEach(function (k) { sh.uniforms[k] = u[k]; });
            sh.vertexShader = '#undef DOUBLE_SIDED\n' + sh.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec4 aSeat;\nattribute vec4 aLook;\n' + CLEAR + 'varying float vShade;')
                .replace('#include <uv_vertex>', 'vUv = vec2((uv.x + aLook.y) * 0.25, uv.y);')
                .replace('#include <begin_vertex>', [
                    'vec4 sOff = aSeat.xzxz - uClear;',
                    'float sUp = smoothstep(0.20, 0.55, length(sOff.xy)) * smoothstep(0.16, 0.34, length(sOff.zw));',
                    'sUp *= 1.0 - smoothstep(uBand.x, uBand.y, length((viewMatrix * vec4(aSeat.xyz, 1.0)).xyz));',
                    'float sC = cos(aLook.x), sS = sin(aLook.x);',
                    'vec3 transformed = vec3(position.x * sC + position.z * sS, 0.0, position.z * sC - position.x * sS) * aLook.w * sUp;',
                    'transformed.y = position.y * aSeat.w * sUp - 0.004;',
                    'transformed += aSeat.xyz;',
                    'vShade = aLook.z * mix(0.55, 1.12, position.y);'].join('\n'));
            sh.fragmentShader = '#undef DOUBLE_SIDED\n' + sh.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying float vShade;')
                .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vShade;');
        };
        m.customProgramCacheKey = function () { return 'forest-sprigs'; };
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
    /* Row by row, so a cell is no hitch (`until`, the clock's). The straw
       round a trunk (render-roots.js) lies on the carpet, so the shrubs
       stand back from it. */
    function build(F, c, hole, until) {
        var N = CELL / STEP + 1, W = c.work, i, j, k;
        if (!W) W = c.work = { row: 0, p: new Float32Array(N * N * 3), n: new Float32Array(N * N * 3), c: new Float32Array(N * N * 3), uv: new Float32Array(N * N * 2), f: new Float32Array(N * N * 4), r: new Float32Array(N * N), idx: [] };
        var up = (DW.grassStyle.height.rough || 0.042) + 0.003;
        for (; W.row < N; W.row++) {
            if (performance.now() > until) return;
            for (i = 0; i < N; i++) {
                var n = W.row * N + i, x = c.x0 + i * STEP, z = c.z0 + W.row * STEP, top = P.surfaceTop(hole, x, z), w = at(F.grid, x, z, _w), back = 1;
                if (!top || top.pad.kind !== 'rough') w[0] = 0;
                for (k = 0; k < c.trees.length; k++) back = Math.min(back, ease(0.3, 0.85, Math.hypot(c.trees[k][0] - x, c.trees[k][1] - z)));
                var h = rise(w, x, z) * back, e = 0.06;
                w = at(F.grid, x, z, _w); if (!top || top.pad.kind !== 'rough') w[0] = 0;
                W.p[n * 3] = x; W.p[n * 3 + 1] = (top ? top.y : -50) + up + h; W.p[n * 3 + 2] = z;
                W.r[n] = h;
                for (k = 0; k < 4; k++) W.f[n * 4 + k] = w[k];
                W.uv[n * 2] = x / 0.8; W.uv[n * 2 + 1] = z / 0.8;
                // Dark in the hollows between the shrubs, and no two swells the same green.
                var s = 0.86 + 0.24 * noise(x * 0.9 + 14, z * 0.9 + 3) + Math.min(0.2, h * 2.6) - 0.1 * w[1], warm = noise(x * 0.4 + 90, z * 0.4) - 0.5;
                W.c[n * 3] = s * (1 + warm * 0.22); W.c[n * 3 + 1] = s; W.c[n * 3 + 2] = s * (1 - warm * 0.2);
            }
        }
        // Slopes off the mesh itself, steeper than they are so the light finds the swells.
        for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
            var q = j * N + i, l = i ? q - 1 : q, r = i < N - 1 ? q + 1 : q, d = j ? q - N : q, b = j < N - 1 ? q + N : q;
            var gx = (W.p[r * 3 + 1] - W.p[l * 3 + 1] + (W.r[r] - W.r[l]) * 1.2) / ((r - l) * STEP), gz = (W.p[b * 3 + 1] - W.p[d * 3 + 1] + (W.r[b] - W.r[d]) * 1.2) / ((b - d) / N * STEP), len = Math.hypot(gx, 1, gz);
            W.n[q * 3] = -gx / len; W.n[q * 3 + 1] = 1 / len; W.n[q * 3 + 2] = -gz / len;
        }
        // Every row first, then every other row: one drawRange or the other.
        function quads(s) {
            for (var b = 0; b + s < N; b += s) for (var a = 0; a + s < N; a += s) {
                var o = b * N + a, e = o + s, f = o + s * N, g = f + s;
                if (Math.max(W.f[o * 4], W.f[e * 4], W.f[f * 4], W.f[g * 4]) > 0.02) W.idx.push(o, f, e, e, f, g);
            }
        }
        quads(1); c.fine = W.idx.length;
        quads(2); c.coarse = W.idx.length - c.fine;
        if (c.fine) {
            F.group.add(c.floor = carpetMesh(F, W));
            var seat = [], look = [], M = Math.round(CELL / SPRIG);
            for (j = 0; j < M; j++) for (i = 0; i < M; i++) {
                var sx = c.x0 + (i + hash(c.x0 + i, c.z0 + j * 1.7)) * SPRIG, sz = c.z0 + (j + hash(c.x0 + i * 1.3, c.z0 - j)) * SPRIG;
                at(F.grid, sx, sz, _w);
                if (_w[0] < 0.2) continue;
                var pick = hash(sx * 3.1, sz * 1.9), size = hash(sz * 2.3, sx * 5.7), t = -1, tall = 0, wide = 0;
                if (_w[2] > 0.45) { t = 1; tall = 0.055 + size * 0.05; wide = 0.16; }
                else if (_w[1] > 0.4) { t = 0; tall = 0.05 + size * 0.055; wide = 0.16; }
                else if (_w[0] < 0.62 ? pick < 0.42 : pick < 0.07) { t = 2; tall = 0.05 + size * 0.05; wide = 0.09; }
                if (_w[0] > 0.7 && pick > 0.9965) { t = 3; tall = 0.16 + size * 0.24; wide = tall * 0.8; }
                if (t < 0) continue;
                if (c.trees.some(function (v) { return Math.hypot(v[0] - sx, v[1] - sz) < 0.45 + size * 0.3; })) continue;
                // On the carpet where it is, between its corners.
                var u = Math.min(N - 2, Math.floor((sx - c.x0) / STEP)), v = Math.min(N - 2, Math.floor((sz - c.z0) / STEP)), o = v * N + u;
                u = (sx - c.x0) / STEP - u; v = (sz - c.z0) / STEP - v;
                var y = (W.p[o * 3 + 1] * (1 - u) + W.p[o * 3 + 4] * u) * (1 - v) + (W.p[(o + N) * 3 + 1] * (1 - u) + W.p[(o + N) * 3 + 4] * u) * v;
                seat.push(sx, y - tall * 0.25, sz, tall); look.push(pick * 6.283, t, 0.82 + size * 0.36, wide * (0.85 + size * 0.4));
            }
            if (seat.length) F.group.add(c.tufts = sprigMesh(F, seat, look, c.floor.geometry.boundingSphere));
        }
        c.work = null; c.done = true;
    }
    function letGo(F, c) {
        [c.floor, c.tufts].forEach(function (m) { if (m) { F.group.remove(m); m.geometry.dispose(); } });
        c.floor = c.tufts = c.work = null; c.done = false;
    }

    /* Boulders for the whole course in one mesh: grey, mossy, sunk to the
       shoulder, never on the way from a tee to its green. */
    function boulders(F, hole) {
        var list = [], x, z;
        for (z = F.grid.z0; z < F.grid.z0 + F.grid.nz * GRID; z += 3.1) for (x = F.grid.x0; x < F.grid.x0 + F.grid.nx * GRID; x += 3.1) {
            var a = hash(x * 1.7, z * 2.9), b = hash(z * 1.1, x * 4.3), bx = x + a * 2.6, bz = z + b * 2.6;
            if (noise(bx * 0.16 + 33, bz * 0.16) < 0.5 || at(F.grid, bx, bz, _w)[0] < 0.8) continue;
            for (var k = 0; k < 1 + Math.floor(b * 3.4); k++) {
                var r = (0.13 + 0.24 * a * a) * (k ? 0.45 + 0.3 * b : 1), an = k * 2.2 + a * 6, off = k ? 0.3 + b * 0.35 : 0;
                var px = bx + Math.cos(an) * off, pz = bz + Math.sin(an) * off, top = P.surfaceTop(hole, px, pz);
                if (!top || top.pad.kind !== 'rough' || F.trees.some(function (t) { return Math.hypot(t[0] - px, t[1] - pz) < r + 0.3; })) continue;
                list.push({ x: px, y: top.y + 0.045 + r * 0.12, z: pz, r: r, tall: 0.72, moss: b > 0.55 });
            }
        }
        if (G3.scenery.boulders) G3.scenery.boulders(F.group, 'forest-boulders', list);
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
        var F = R.forest, on = !!(theme && theme.tallhed && hole && hole.scenery && hole.scenery.trees && DW.fwyEdge.tex);
        if (!on) { if (F) F.group.visible = false; if (F) F.on = false; return; }
        if (!F) {
            F = R.forest = { group: new THREE.Group(), carpet: carpet(), sprigs: sprigs(), clump: clump(), cells: [], pads: null, reach: null };
            F.group.name = 'forest';
            R.scene.add(F.group);
        }
        F.on = true;
        if (F.pads !== hole.pads) {
            if (F.pads) free(F);
            F.pads = hole.pads;
            F.grid = gridOf(hole);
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

    // Every frame, with the feet of the trees (render-figure.js).
    function stepForest(on, hole, dt, ball, man) {
        var F = R.forest;
        if (!F) return;
        F.group.visible = !!(on && F.on);
        if (!F.group.visible) return;
        var L = LOD[DW.lodProfile().tier], cam = R.camera.position, side = CELL * 0.71, next = null, near = 1e9;
        // A change of tier draws in or out over a second.
        var k = F.reach ? 1 - Math.exp(-3 * (dt || 0)) : 1;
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
        F.cells.forEach(function (c) {
            var d = Math.hypot(c.x0 + CELL / 2 - cam.x, c.z0 + CELL / 2 - cam.z) - side;
            if (!c.done && d < F.reach.floor + 5 && d < near) { near = d; next = c; }
            if (d > KEEP && (c.done || c.work)) letGo(F, c);
            if (c.floor) {
                var off = c.floor.geometry.boundingSphere.center.distanceTo(cam) - c.floor.geometry.boundingSphere.radius;
                c.floor.visible = off < F.reach.floor;
                if (off < L.fine) c.floor.geometry.setDrawRange(0, c.fine); else c.floor.geometry.setDrawRange(c.fine, c.coarse);
                if (c.tufts) c.tufts.visible = off < F.reach.sprigs && F.reach.sprigs > 0.5;
            }
        });
        if (next) build(F, next, hole, performance.now() + SLICE);
    }
})(window.G3);
