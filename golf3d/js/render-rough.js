/* What stands up out of a real course's open rough: tussocks of taller grass,
   seed heads, white clover and yarrow, buttercups, in drifts with plain rough
   between them. The turf is one even height and read as a carpet from the tee;
   real rough is lumpy, and it is the lumps that say how far off it is.

   Cards on instances, a cell at a time round the camera, as the forest floor's
   sprigs are (render-forest.js). They lean from the wind's waves (DW.GUST) and
   out of the ball's way (DW.WAKE), and none stands over the ball or between it
   and the eye. A look and no more: the ball lies and rolls as in any rough.
   With the detailed nature only (`DW.rich`). */
(function (G3) {
    'use strict';

    var DW = G3.draw, P = G3.physics;
    var R = DW.R;
    var CELL = 12, GAP = 0.17;   // a cell, and between seats
    var KEEP = 45;              // let go of this far off
    var REACH = [0, 12, 22], FILM = 26;          // by lodProfile's tier, and the flyover's

    DW.stepRough = stepRough;

    function hash(x, z) { var n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return n - Math.floor(n); }
    function noise(x, z) {
        var a = Math.floor(x), b = Math.floor(z), f = x - a, h = z - b;
        f = f * f * (3 - 2 * f); h = h * h * (3 - 2 * h);
        return (hash(a, b) * (1 - f) + hash(a + 1, b) * f) * (1 - h) + (hash(a, b + 1) * (1 - f) + hash(a + 1, b + 1) * f) * h;
    }
    function ease(a, b, v) { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); }

    /* ── the card: tussock, seed heads, white flowers, yellow flowers ───── */

    var _map = null;
    function card() {
        if (_map) return _map;
        var cv = document.createElement('canvas'), S = 256, s = 7;
        cv.width = S * 4; cv.height = S;
        var g = G3.paper(cv);
        function rnd() { s = (s * 16807) % 2147483647; return s / 2147483647; }
        function rgb(c, k) { return 'rgb(' + c.map(function (v) { return Math.min(255, Math.round(v * k)); }).join(',') + ')'; }
        // A blade: wide at the foot, bending over to a point.
        function blade(x, tx, ty, w, c) {
            var mx = x + (tx - x) * 0.3, my = ty * 0.62;
            g.fillStyle = c; g.beginPath(); g.moveTo(x - w, 0); g.quadraticCurveTo(mx - w * 0.8, my, tx, ty); g.quadraticCurveTo(mx + w * 0.8, my, x + w, 0); g.fill();
        }
        // The dark ones first, at the back; the lit ones over them.
        function tuft(n, spread, tall, w) {
            for (var i = 0; i < n; i++) {
                var k = i / n, x = (rnd() - 0.5) * spread, out = x / spread * 2;
                blade(x, x + out * 66 * rnd() + (rnd() - 0.5) * 50, -tall * (0.3 + 0.7 * rnd()) * (1 - 0.72 * Math.abs(out)), w * (0.7 + rnd() * 0.6),
                    rgb([[104, 134, 52], [84, 118, 42], [128, 148, 68], [96, 126, 58], [150, 146, 84], [112, 138, 54], [76, 112, 44]][Math.floor(rnd() * 7)], 0.36 + 0.5 * k + 0.34 * rnd()));
            }
        }
        for (var t = 0; t < 4; t++) {
            g.save(); g.beginPath(); g.rect(t * S + 3, 0, S - 6, S); g.clip(); g.translate(t * S + S / 2, S);
            var i, k, x, tx, ty;
            if (t === 0) tuft(210, 196, 250, 1.6);
            if (t === 1) {
                tuft(120, 150, 170, 2.0);
                for (i = 0; i < 17; i++) {
                    x = (rnd() - 0.5) * 80; tx = x * 2 + (rnd() - 0.5) * 30; ty = -168 - rnd() * 74;
                    blade(x, tx, ty, 2.7, rgb([132, 142, 76], 0.75 + rnd() * 0.3));   // thinner, only the heads were left at ten metres, adrift
                    // A loose head: short bristles off the top of the stem.
                    for (k = 0; k < 13; k++) {
                        var q = k / 13, hx = tx - (tx - x) * 0.16 * q, hy = ty + 46 * q, a = (k % 2 ? 1 : -1) * (0.5 + rnd() * 0.5), l = 2.5 + 5 * Math.sin(0.4 + q * 2.5);
                        g.strokeStyle = rgb([140, 134, 80], 0.72 + rnd() * 0.36); g.lineWidth = 2.2; g.lineCap = 'round';
                        g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + Math.sin(a) * l, hy - Math.cos(a) * l); g.stroke();
                    }
                }
            }
            if (t > 1) {
                tuft(90, 150, 130, 2.2);
                for (i = 0; i < 11; i++) {
                    x = (rnd() - 0.5) * 110; tx = x * 1.5 + (rnd() - 0.5) * 24; ty = -112 - rnd() * 110;
                    blade(x, tx, ty, 1.8, rgb([84, 112, 44], 0.8 + rnd() * 0.3));
                    if (t === 2) for (k = 0; k < 30; k++) {     // a flat head of many small white ones
                        var an = rnd() * 6.283, d = Math.sqrt(rnd()) * 12;
                        g.fillStyle = rgb([232, 230, 212], 0.72 + 0.3 * k / 30); g.beginPath(); g.arc(tx + Math.cos(an) * d, ty + Math.sin(an) * d * 0.42, 2.7, 0, 6.3); g.fill();
                    } else for (k = 0; k < 5; k++) {            // five petals round a deeper eye
                        g.fillStyle = rgb([236, 198, 44], 0.82 + 0.08 * (k % 3)); g.beginPath(); g.arc(tx + Math.cos(k * 1.257) * 4, ty + Math.sin(k * 1.257) * 2.8, 4.2, 0, 6.3); g.fill();
                        if (k === 4) { g.fillStyle = 'rgb(190,146,26)'; g.beginPath(); g.arc(tx, ty, 2.2, 0, 6.3); g.fill(); }
                    }
                }
            }
            g.restore();
        }
        _map = G3.paperTex(cv);
        _map.anisotropy = 2;
        return _map;
    }

    /* ── the material ───────────────────────────────────────────────────── */

    // `aSeat`: x, y, z, height. `aLook`: turn, tile, shade, width.
    function material() {
        var m = new THREE.MeshLambertMaterial({ map: card(), alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide });
        var u = m.userData.u = { turfNest: R.nest, turfSight: R.sight, uGust: DW.GUST, uWake: DW.WAKE, uTone: { value: new THREE.Color(1, 1, 1) },
            uReach: { value: 1 }, uMan: { value: new THREE.Vector2(1e6, 1e6) } };
        m.onBeforeCompile = function (sh) {
            Object.keys(u).forEach(function (k) { sh.uniforms[k] = u[k]; });
            sh.vertexShader = '#undef DOUBLE_SIDED\n' + sh.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec4 aSeat;\nattribute vec4 aLook;\nuniform vec4 turfNest, turfSight, uGust, uWake;\nuniform float uReach;\nuniform vec2 uMan;\nvarying vec2 vShade;')
                .replace('#include <uv_vertex>', 'vUv = vec2((uv.x + aLook.y) * 0.25, uv.y);')
                .replace('#include <begin_vertex>', [
                    'float sUp = smoothstep(0.10, 0.32, length(aSeat.xz - uMan));',
                    'vec2 sLean = vec2(0.0);',
                    'if (turfNest.w > 0.0) {',
                    '  vec2 sAt = aSeat.xz - turfNest.xz;',
                    '  sUp *= smoothstep(0.16, 0.50, length(sAt));',
                    '  if (turfSight.w > 0.0) {',
                    '    vec2 sab = turfSight.xz - turfNest.xz;',
                    '    float st = clamp(dot(sAt, sab) / max(dot(sab, sab), 1e-4), 0.0, 1.0);',
                    '    sUp *= smoothstep(0.08, 0.30, length(sAt - sab * st));',
                    '  }',
                    // Out of the way of the ball, and of the way it has just come.
                    '  vec2 wAb = uWake.xy - turfNest.xz;',
                    '  vec2 wOff = sAt - wAb * clamp(dot(sAt, wAb) / max(dot(wAb, wAb), 1e-4), 0.0, 1.0);',
                    '  float wD = length(wOff);',
                    '  sLean = wOff / max(wD, 0.05) * (1.0 - smoothstep(0.3, 1.0, wD)) * 0.8;',
                    '}',
                    // The small ones go first, the big ones last (`thin`).
                    'sUp *= 1.0 - smoothstep(0.62, 1.0, length((viewMatrix * vec4(aSeat.xyz, 1.0)).xyz) / uReach / (0.4 + 0.6 * clamp((aLook.z - 0.82) / 0.36, 0.0, 1.0)));',
                    // Waves come with the wind; between them each stirs by itself.
                    'float gS = dot(aSeat.xz, uGust.xy), gC = dot(aSeat.xz, vec2(-uGust.y, uGust.x));',
                    'float gW = 0.5 + 0.5 * sin(gS * 0.9 - uGust.z * 1.3 + 1.4 * sin(gC * 0.4));',
                    'sLean += uGust.xy * uGust.w * (0.10 + 0.34 * gW * gW + 0.07 * sin(uGust.z * 3.1 + aLook.x * 7.0));',
                    'float sC = cos(aLook.x), sS = sin(aLook.x), sH = position.y * aSeat.w * sUp;',
                    'vec3 transformed = vec3(position.x * sC + position.z * sS, 0.0, position.z * sC - position.x * sS) * aLook.w * sUp;',
                    'transformed.xz += sLean * sH * position.y;',
                    'transformed.y = sH * (1.0 - 0.3 * min(1.0, dot(sLean, sLean)));',
                    'transformed += aSeat.xyz;',
                    'vShade = vec2(aLook.z * mix(0.74, 1.16, smoothstep(0.05, 0.85, position.y)) + 0.12 * gW * uGust.w * position.y, step(1.5, aLook.y));'].join('\n'));
            sh.fragmentShader = '#undef DOUBLE_SIDED\n' + sh.fragmentShader
                .replace('#include <common>', '#include <common>\nuniform vec3 uTone;\nvarying vec2 vShade;')
                // The grass takes the lawn's own green; a petal keeps its colour.
                .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vShade.x * mix(uTone, vec3(1.0), vShade.y * smoothstep(0.02, 0.14, diffuseColor.r - diffuseColor.g + 0.10));');
            DW.leafLight(sh);
        };
        m.customProgramCacheKey = function () { return 'rough-tufts'; };
        return m;
    }
    // Two cards crossed.
    function shape() {
        var p = [], uv = [], n = [], idx = [];
        for (var k = 0; k < 2; k++) {
            var a = k * 1.5708, c = Math.cos(a) / 2, s = Math.sin(a) / 2, b = k * 4;
            p.push(-c, 0, -s, c, 0, s, c - s * 0.3, 1, s + c * 0.3, -c - s * 0.3, 1, -s + c * 0.3);
            uv.push(0, 0, 1, 0, 1, 1, 0, 1);
            for (var i = 0; i < 4; i++) n.push(0, 1, 0);
            idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
        }
        return { p: new THREE.Float32BufferAttribute(p, 3), uv: new THREE.Float32BufferAttribute(uv, 2), n: new THREE.Float32BufferAttribute(n, 3), idx: idx };
    }

    /* ── a cell at a time ───────────────────────────────────────────────── */

    // The fairway's ramp and the paving, off the sheet the turf is painted by.
    function mown(x, z) {
        var E = DW.fwyEdge.tex && DW.fwyEdge.tex.image, box = DW.fwyEdge.box;
        if (!E) return false;
        var a = Math.floor((x - box[0]) * box[2] * E.width), b = Math.floor((z - box[1]) * box[3] * E.height), o = (b * E.width + a) * 4;
        return a >= 0 && b >= 0 && a < E.width && b < E.height && (E.data[o] > 6 || E.data[o + 2] > 0);
    }
    // Under trees the grass is thin, and a pine wood has a floor of its own.
    function shaded(F, x, z) {
        var a = Math.floor(x / 4), b = Math.floor(z / 4), i, j, k, l;
        for (i = -1; i < 2; i++) for (j = -1; j < 2; j++) if ((l = F.trees[(a + i) + ',' + (b + j)])) for (k = 0; k < l.length; k++) if (Math.hypot(l[k][0] - x, l[k][1] - z) < 1.1) return true;
        return !!(R.forest && R.forest.on && DW.forestAt(x, z) > 0.12);
    }
    function build(F, c, hole, until) {
        var W = c.work || (c.work = { row: 0, list: [] }), N = Math.round(CELL / GAP), rough = function (x, z) { var t = P.surfaceTop(hole, x, z); return t && t.pad.kind === 'rough' ? t : null; };
        for (; W.row < N; W.row++) {
            if (performance.now() > until) return;
            for (var i = 0; i < N; i++) {
                var x = c.x + (i + hash(c.x + i, c.z + W.row * 1.7)) * GAP, z = c.z + (W.row + hash(c.x + i * 1.3, c.z - W.row)) * GAP;
                // Drifts: where it grows tall at all, and in them clumps.
                var drift = noise(x * 0.16 + 11, z * 0.16 + 5) * 0.6 + noise(x * 0.55 + 70, z * 0.55) * 0.4, pick = hash(x * 3.1, z * 1.9);
                // …of a few metres, thick and tall in the middle and low round it.
                // One size an even way apart, they were fans stuck in a lawn.
                var heart = ease(0.3, 0.66, noise(x * 1.25 + 40, z * 1.25 + 17)) * ease(0.18, 0.5, drift);
                if (pick > heart * 1.1 + 0.035) continue;
                if (mown(x, z) || mown(x + 0.5, z) || mown(x - 0.5, z) || mown(x, z + 0.5) || mown(x, z - 0.5) || shaded(F, x, z)) continue;
                var top = rough(x, z);
                if (!top) continue;
                if (!rough(x + 0.4, z) || !rough(x - 0.4, z) || !rough(x, z + 0.4) || !rough(x, z - 0.4)) continue;
                // `waterAt` answers for the whole box round a lake.
                var wet = P.waterAt(hole, x, z);
                if (wet && top.y < wet.y + 0.05) continue;
                var size = Math.min(1, (0.25 + 0.75 * Math.pow(hash(z * 2.3, x * 5.7), 1.5)) * (0.35 + 0.8 * heart)), which = hash(x * 7.7, z * 4.1), white = noise(x * 0.3 + 31, z * 0.3 + 90), gold = noise(x * 0.27 + 200, z * 0.27 + 44), seed = noise(x * 0.2 + 8, z * 0.2 + 150);
                var t = white > 0.62 && which < 0.22 ? 2 : gold > 0.64 && which < 0.22 ? 3 : seed > 0.5 && which > 0.78 ? 1 : 0;
                var tall = (t === 0 ? 0.084 : t === 1 ? 0.102 : 0.086) * (0.45 + 1.1 * size);
                // Their feet are down in the lawn's shells, which hide the lower half of them.
                W.list.push([size, x, top.y + 0.008, z, tall, which * 40, t, 0.82 + size * 0.36, (t === 0 ? 0.20 : 0.13) * (0.6 + 0.85 * size)]);
            }
        }
        W.list.sort(function (a, b) { return b[0] - a[0]; });
        c.done = true; c.work = null;
        if (!W.list.length) return;
        var seat = [], look = [], g = new THREE.InstancedBufferGeometry(), s = F.shape;
        W.list.forEach(function (q) { seat.push(q[1], q[2], q[3], q[4]); look.push(q[5], q[6], q[7], q[8]); });
        c.sizes = W.list.map(function (q) { return q[0]; });
        g.setAttribute('position', s.p); g.setAttribute('uv', s.uv); g.setAttribute('normal', s.n); g.setIndex(s.idx);
        g.setAttribute('aSeat', new THREE.InstancedBufferAttribute(new Float32Array(seat), 4));
        g.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(look), 4));
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(c.x + CELL / 2, seat[1], c.z + CELL / 2), CELL);
        c.mesh = new THREE.Mesh(g, F.mat);
        c.mesh.name = 'rough-tufts'; c.mesh.renderOrder = DW.DRAW_LATE.shells - 0.3; c.mesh.receiveShadow = true; c.mesh.matrixAutoUpdate = false; c.mesh.userData.noSSAO = true;
        F.group.add(c.mesh);
    }
    function letGo(F, key) {
        var c = F.cells[key];
        if (c.mesh) { F.group.remove(c.mesh); c.mesh.geometry.dispose(); }
        delete F.cells[key];
    }
    // How many of a cell's reach the camera from `off`: they are sorted, biggest first.
    function thin(c, off, reach) {
        var least = (off / reach - 0.4) / 0.6, a = 0, b = c.sizes.length, m;
        while (a < b) { m = (a + b) >> 1; if (c.sizes[m] > least) a = m + 1; else b = m; }
        return a;
    }

    // Every frame, after the forest's floor (render-figure.js).
    function stepRough(on, hole, theme, man) {
        var F = R.roughTufts, prof = on && DW.lodProfile(), want = prof ? (prof.film ? FILM : REACH[prof.tier]) : 0;
        if (!on || !want || !DW.rich()) { if (F) F.group.visible = false; return; }
        if (!F) {
            F = R.roughTufts = { group: new THREE.Group(), mat: material(), shape: shape(), cells: {}, pads: null, trees: {} };
            F.group.name = 'rough';
            R.scene.add(F.group);
        }
        F.group.visible = true; F.hole = hole;
        var cut = F.pads !== hole.pads || F.film !== !!prof.film;
        F.film = !!prof.film;
        if (F.pads !== hole.pads) {
            Object.keys(F.cells).forEach(function (k) { letGo(F, k); });
            F.pads = hole.pads; F.trees = {};
            ((hole.scenery && hole.scenery.trees) || []).forEach(function (t) {
                var x = t.x + t.w / 2, z = t.z + t.d / 2, k = Math.floor(x / 4) + ',' + Math.floor(z / 4);
                (F.trees[k] = F.trees[k] || []).push([x, z]);
            });
        }
        var u = F.mat.userData.u, cam = R.camera.position, next = null, near = 1e9, n = Math.ceil(want / CELL), a, b;
        var shot = !prof.film && DW.shotForecast ? DW.shotForecast(hole) : null;
        u.uReach.value = want;
        u.uMan.value.set(man ? man.x : 1e6, man ? man.z : 1e6);
        if (theme) { u.uTone.value.set(theme.rough || theme.floor); var c0 = u.uTone.value, l = c0.r * 0.3 + c0.g * 0.6 + c0.b * 0.1; c0.setRGB(0.40 + 0.20 * c0.r / l, 0.43 + 0.17 * c0.g / l, 0.37 + 0.17 * c0.b / l); }
        var ci = Math.floor(cam.x / CELL), cj = Math.floor(cam.z / CELL);
        for (a = -n; a <= n; a++) for (b = -n; b <= n; b++) {
            var x = (ci + a) * CELL, z = (cj + b) * CELL, off = away(x, z, cam), key = (ci + a) + ',' + (cj + b);
            if (off > want) continue;
            var c = F.cells[key] || (F.cells[key] = { x: x, z: z, mesh: null, sizes: null, work: null, done: false });
            if (!c.done && off < near) { near = off; next = c; }
        }
        // While a shot is in flight, pre-build rough cells along the landing-to-stop
        // corridor so they are already on the GPU when the camera arrives.
        var shotNext = null, shotNear = 1e9, pre = false;
        if (shot) {
            var sb = DW.shotBounds(shot);
            var si0 = Math.floor((sb.minX - want) / CELL), si1 = Math.floor((sb.maxX + want) / CELL);
            var sj0 = Math.floor((sb.minZ - want) / CELL), sj1 = Math.floor((sb.maxZ + want) / CELL);
            for (a = si0; a <= si1; a++) for (b = sj0; b <= sj1; b++) {
                var sx = a * CELL, sz = b * CELL, sOff = shotCellOff(shot, sx, sz);
                if (sOff > want) continue;
                var sk = a + ',' + b;
                var sc = F.cells[sk] || (F.cells[sk] = { x: sx, z: sz, mesh: null, sizes: null, work: null, done: false });
                if (!sc.done) {
                    var score = sOff + 0.15 * Math.hypot(sx + CELL * 0.5 - shot.x, sz + CELL * 0.5 - shot.z);
                    if (score < shotNear) { shotNear = score; shotNext = sc; }
                }
            }
            if (shotNext && (!next || near > 8)) { next = shotNext; pre = true; }
        }
        // A new hole, or the flyover's cut to the tee: what is seen first stands already.
        if (cut) DW.layAhead(Object.keys(F.cells).map(function (k) { return F.cells[k]; }), want, function (c) { return away(c.x, c.z, cam); },
            function (c) { return [c.x + CELL / 2, c.z + CELL / 2]; }, CELL, function (c, until) { build(F, c, hole, until); });
        // A share of the frame: 1.5 ms at sixty a second, a touch more while pre-building a shot's landing path.
        var now = performance.now(), took = Math.min(1000, now - (F.last || now));
        F.last = now;
        if (next && !next.done) build(F, next, hole, now + (pre ? 1.8 : 0.5) + took * 0.06);
        Object.keys(F.cells).forEach(function (key) {
            var c = F.cells[key], off = away(c.x, c.z, cam);
            if (off > KEEP && (!shot || shotCellOff(shot, c.x, c.z) > want + CELL)) return letGo(F, key);
            if (!c.mesh) return;
            var k = thin(c, Math.hypot(off, Math.max(0, cam.y - c.mesh.geometry.boundingSphere.center.y - 1)), want);
            c.mesh.visible = k > 0;
            c.mesh.geometry.instanceCount = k;
        });
    }
    function shotCellOff(shot, x, z) { return Math.max(0, DW.shotPathDist(shot, x + CELL * 0.5, z + CELL * 0.5) - CELL * 0.71); }
    function away(x, z, cam) { return Math.hypot(Math.max(x - cam.x, 0, cam.x - x - CELL), Math.max(z - cam.z, 0, cam.z - z - CELL)); }
})(window.G3);
