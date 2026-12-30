/* The wild geese on Back Down (courses.js → LYNG.goose, `hole.goose`,
   physics.rideGoose): a white goose with a boy in a red cap on its back, and
   six grey ones. All seven are the same nine parts, an instanced mesh each,
   so the flock is nine draws. Where the white one is comes from
   physics.gooseAt; the rest keep their places in a V behind it. After it has
   let go of the ball the flock flies home by itself. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics, F = P.GOOSE, M4 = THREE.Matrix4, SMALL = 0.66;
    var WHITE = 0xffffff, BILL = 0xe8842c, N = 7;

    function rnd(k) { var s = Math.sin(k * 41.3 + 7.7) * 43758.5453; return s - Math.floor(s); }
    // Rows of feathers, each with a shaded foot and a pale rim.
    function feathers() {
        var c = document.createElement('canvas'), x = (c.width = c.height = 256, c.getContext('2d')), i, k, g;
        x.fillStyle = '#efefef'; x.fillRect(0, 0, 256, 256);
        for (k = 8; k >= -1; k--) for (i = -1; i < 9; i++) {
            var X = (i + (k & 1 ? 0.5 : 0)) * 32, Y = k * 32;
            g = x.createLinearGradient(0, Y, 0, Y + 44); g.addColorStop(0, '#dadada'); g.addColorStop(0.7, '#f4f4f4'); g.addColorStop(1, '#ffffff');
            x.fillStyle = g; x.beginPath(); x.moveTo(X, Y); x.lineTo(X, Y + 26); x.quadraticCurveTo(X + 2, Y + 44, X + 16, Y + 45); x.quadraticCurveTo(X + 30, Y + 44, X + 32, Y + 26); x.lineTo(X + 32, Y); x.fill();
            x.strokeStyle = 'rgba(90,90,90,0.16)'; x.lineWidth = 1; x.stroke();
        }
        var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
        return t;
    }
    function ball(H, x, y, z, rx, ry, rz, hex, n) {
        var k = H.p.length / 3, i, d;
        H.add(new THREE.SphereGeometry(1, n || 12, Math.round((n || 12) * 0.7)), hex, new M4().makeScale(rx, ry, rz).setPosition(x, y, z), [0.02, 0.02]);
        for (i = k; i < H.p.length / 3; i++) { d = Math.hypot(H.n[i * 3], H.n[i * 3 + 1], H.n[i * 3 + 2]) || 1; H.n[i * 3] /= d; H.n[i * 3 + 1] /= d; H.n[i * 3 + 2] /= d; }
    }
    // Turned about the z axis: rows of [z, height of the middle, half width, half height].
    function hull(H, rows, hex, uv) {
        var n = 18, pos = [], tex = [], idx = [], i, k, a, r;
        for (k = 0; k < rows.length; k++) for (i = 0; i <= n; i++) {
            r = rows[k]; a = i / n * 2 * Math.PI;
            pos.push(Math.sin(a) * r[2], r[1] + Math.cos(a) * r[3], r[0]); tex.push(i / n, 1 - k / (rows.length - 1));
            if (k && i) { a = k * (n + 1) + i; idx.push(a, a - n - 1, a - 1, a - 1, a - n - 1, a - n - 2); }
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2)); g.setIndex(idx); g.computeVertexNormals();
        // The seam runs along the back: one normal on both sides of it.
        var A = g.attributes.normal; for (k = 0; k < rows.length; k++) { a = k * (n + 1); A.setXYZ(a, 0, A.getY(a), A.getZ(a)); A.setXYZ(a + n, 0, A.getY(a), A.getZ(a)); }
        H.add(g, hex, null, uv || [2, 2]);
    }
    /* A piece of the wing from span `a` to `b` (0 the shoulder, 1 the tip),
       `s` its side: a thin arched sheet, its back edge cut into feathers. */
    var SPAN = 4.3, FOLD = 0.46;
    function sheet(H, a, b, s, n, from) {
        var pos = [], uv = [], idx = [], i, k, u, lead, back, m = 6, f, c, x;
        for (i = 0; i <= n; i++) {
            u = a + (b - a) * i / n; x = (u - (from || 0)) * SPAN;
            lead = 0.62 + 0.42 * Math.sin(Math.min(1, u / 0.5) * Math.PI / 2) - 1.75 * Math.pow(Math.max(0, u - 0.42), 1.7);
            back = -1.05 - 0.25 * Math.sin(u * 5) + 1.2 * Math.pow(Math.max(0, u - 0.45), 1.6);
            f = Math.abs(Math.sin(u * Math.PI * 13)); back -= (0.1 + 0.42 * Math.max(0, u - 0.6)) * f;
            if (u > 0.985) back = lead - 0.25;
            for (k = 0; k <= m; k++) {
                c = k / m;
                pos.push(s * x, 0.2 * Math.sin(Math.PI * Math.min(1, c * 1.25)) * (1 - 0.6 * u), lead + (back - lead) * c);
                uv.push(u * 3.2, 1 - c * 1.4);
                if (i && k) { var q = i * (m + 1) + k; if (s > 0) idx.push(q, q - m - 1, q - 1, q - 1, q - m - 1, q - m - 2); else idx.push(q, q - 1, q - m - 1, q - 1, q - m - 2, q - m - 1); }
            }
        }
        var g = new THREE.BufferGeometry(), k0 = H.p.length / 3;
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
        H.add(g, WHITE);
        // Darker towards the flight feathers.
        for (i = k0; i < H.p.length / 3; i++) { k = ((i - k0) % (m + 1)) / m; u = 1 - 0.38 * Math.max(0, k - 0.35) * (0.6 + a); H.c[i * 3] *= u; H.c[i * 3 + 1] *= u; H.c[i * 3 + 2] *= u; }
    }

    DW.addGeese = function (group, q) {
        var mat = new THREE.MeshLambertMaterial({ map: feathers(), vertexColors: true, side: THREE.DoubleSide }), H, o = { q: q, parts: {}, birds: [] }, i;
        function part(name, h) {
            var m = h.mesh(mat), I = new THREE.InstancedMesh(m.geometry, mat, N), k, c = new THREE.Color();
            for (k = 0; k < N; k++) I.setColorAt(k, c.setHex(k ? 0xb3a896 : 0xffffff).convertSRGBToLinear());
            I.castShadow = I.receiveShadow = true; I.frustumCulled = false; I.raycast = function () {}; I.userData.moves = true;
            I.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            group.add(I); o.parts[name] = I;
        }
        // The body, the breast forward (+z); its middle stands 1.55 up.
        H = new DW.Heap();
        hull(H, [[1.62, 1.95, 0.02, 0.02], [1.55, 1.92, 0.3, 0.32], [1.3, 1.8, 0.56, 0.62], [0.8, 1.62, 0.8, 0.86], [0.1, 1.54, 0.9, 0.92], [-0.6, 1.56, 0.8, 0.78], [-1.2, 1.68, 0.56, 0.5], [-1.7, 1.8, 0.4, 0.24], [-2.3, 1.93, 0.52, 0.09], [-2.5, 1.96, 0.42, 0.03], [-2.52, 1.96, 0.02, 0.01]], WHITE, [5, 4]);
        part('body', H);
        H = new DW.Heap();
        [-1, 1].forEach(function (s) {
            hull(H, [[1.0, 1.75, 0.02, 0.02], [0.85, 1.75, 0.16, 0.34], [0.2, 1.75, 0.24, 0.62], [-0.7, 1.82, 0.2, 0.5], [-1.6, 1.95, 0.1, 0.22], [-2.35, 2.02, 0.02, 0.03]], WHITE, [1.5, 3]);
            for (var j = H.p.length / 3 - 19 * 6; j < H.p.length / 3; j++) H.p[j * 3] += s * (0.74 - 0.18 * Math.max(0, -H.p[j * 3 + 2] - 0.3));
        });
        part('folded', H);
        // The neck along +z from its root; the head on the end of it.
        H = new DW.Heap(); hull(H, [[-0.25, 0, 0.5, 0.52], [0.15, 0, 0.36, 0.38], [0.6, 0, 0.25, 0.26], [1.3, 0, 0.21, 0.21], [1.55, 0, 0.2, 0.2]], WHITE, [1, 1.5]);
        part('neck', H);
        H = new DW.Heap(); ball(H, 0, 0.03, 0.08, 0.27, 0.28, 0.38, WHITE, 14);
        hull(H, [[0.28, 0.02, 0.19, 0.2], [0.55, -0.03, 0.14, 0.13], [0.82, -0.07, 0.11, 0.06], [0.86, -0.07, 0.01, 0.01]], BILL, [0.02, 0.02]);
        [-1, 1].forEach(function (s) { ball(H, s * 0.235, 0.1, 0.17, 0.045, 0.055, 0.055, 0x14100c, 8); });
        part('head', H);
        H = new DW.Heap();
        [-1, 1].forEach(function (s) {
            H.beam([s * 0.34, 0.95, -0.05], [s * 0.34, 0.06, 0.05], 0.075, 0.1, BILL, 7);
            [-0.5, 0, 0.5].forEach(function (a) { H.beam([s * 0.34, 0.06, 0], [s * 0.34 + Math.sin(a) * 0.5, 0.04, 0.05 + Math.cos(a) * 0.5], 0.035, 0.06, BILL, 5); });
            H.add(new THREE.CircleGeometry(0.42, 5, Math.PI / 2 - 0.55, 1.1), BILL, new M4().makeRotationX(-Math.PI / 2).premultiply(new M4().makeScale(1, 1, -1)).setPosition(s * 0.34, 0.05, 0.04));
        });
        part('legs', H);
        [-1, 1].forEach(function (s) {
            H = new DW.Heap(); sheet(H, 0, FOLD, s, 9); part(s < 0 ? 'inR' : 'inL', H);
            H = new DW.Heap(); sheet(H, FOLD - 0.035, 1, s, 16, FOLD); part(s < 0 ? 'outR' : 'outL', H);
        });

        // The boy, astride, his hands in the feathers.
        H = new DW.Heap(); var SKIN = 0xe2a982, VEST = 0x2f5d50, SHIRT = 0xf1ead8, HIDE = 0xb98b3e, RED = 0xc3221f, HAIR = 0xe6c26a;
        ball(H, 0, 0.34, 0, 0.2, 0.32, 0.17, VEST, 12); ball(H, 0, 0.08, 0, 0.23, 0.16, 0.2, HIDE, 10);
        [-1, 1].forEach(function (s) {
            H.beam([s * 0.12, 0.08, 0.02], [s * 0.52, -0.02, 0.36], 0.11, 0.13, HIDE, 8); H.beam([s * 0.52, -0.02, 0.36], [s * 0.72, -0.42, 0.2], 0.07, 0.1, SHIRT, 8);
            ball(H, s * 0.52, -0.02, 0.36, 0.115, 0.115, 0.115, HIDE, 8); ball(H, s * 0.73, -0.47, 0.27, 0.085, 0.07, 0.16, 0x5b3a22, 8);
            H.beam([s * 0.19, 0.53, 0.02], [s * 0.3, 0.3, 0.3], 0.06, 0.08, SHIRT, 8); H.beam([s * 0.3, 0.3, 0.3], [s * 0.15, 0.2, 0.55], 0.045, 0.06, SHIRT, 8); ball(H, s * 0.15, 0.2, 0.57, 0.06, 0.06, 0.06, SKIN, 7);
            ball(H, s * 0.085, 0.84, 0.19, 0.022, 0.03, 0.02, 0x1c1512, 6);
        });
        ball(H, 0, 0.8, 0.02, 0.2, 0.22, 0.2, SKIN, 14); ball(H, 0, 0.78, 0.225, 0.035, 0.03, 0.035, 0xd9966d, 6); ball(H, 0, 0.83, -0.05, 0.215, 0.215, 0.19, HAIR, 12);
        // The cap: a long soft point that hangs back, with a tassel.
        H.add(new THREE.TorusGeometry(0.19, 0.05, 6, 16), RED, new M4().makeRotationX(Math.PI / 2 - 0.18).setPosition(0, 0.93, 0));
        H.beam([0, 0.92, 0], [0, 1.18, -0.08], 0.13, 0.2, RED, 12); H.beam([0, 1.18, -0.08], [0, 1.24, -0.32], 0.08, 0.13, RED, 10); H.beam([0, 1.24, -0.32], [0, 1.08, -0.55], 0.03, 0.08, RED, 8);
        ball(H, 0, 1.18, -0.08, 0.13, 0.13, 0.13, RED, 10); ball(H, 0, 1.24, -0.32, 0.08, 0.08, 0.08, RED, 8); ball(H, 0, 1.05, -0.58, 0.07, 0.07, 0.07, SHIRT, 8);
        o.boy = H.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })); o.boy.userData.moves = true; o.boy.matrixAutoUpdate = false; o.boy.frustumCulled = false;
        group.add(o.boy);

        var hole = R.hole || {}, at = [[0, 0], [2.9, 1.0], [-2.8, 0.4], [1.5, 3.3], [-1.9, 3.4], [3.5, -2.0], [-3.2, -2.4]];
        for (i = 0; i < N; i++) {
            var X = q.x + at[i][0], Z = q.z + at[i][1], s = hole.pads ? P.surfaceTop(hole, X, Z) : null, row = (i + 1) >> 1;
            o.birds.push({ x: X, z: Z, y: s ? s.y : q.y, yaw: i ? rnd(i) * 6.28 : 0.35, now: null, size: i ? SMALL * (0.94 + 0.12 * rnd(i + 20)) : 1, back: row * 3.3, side: (i & 1 ? 1 : -1) * row * 2.5, beat: rnd(i + 40) * 6.28, late: row * 0.17, look: 0, neck: 1.1 });
        }
        o.t = -1; o.left = 0;
        R.geese = o;
        DW.stepGeese({ time: 0, ball: { x: q.x, y: 9, z: q.z + 40 } });
    };

    var A = new M4(), B = new M4(), C = new M4(), E = new THREE.Euler(), S = new THREE.Vector3();
    function turn(a, b, k) { var d = b - a; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; return a + d * k; }
    function ease(u) { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }
    var NONE = new M4().makeScale(0, 0, 0);
    DW.stepGeese = function (world) {
        var o = R.geese, q = o.q, w = world.aboard, now = performance.now() / 1000, dt = Math.min(0.1, now - (o.now || now)), L = P.ryuTrack(q), run, b = world.ball, i, home, V = (L.drop - L.rest) / 0.9 / (q.T - F.off);
        o.now = now;
        if (w) { o.t = w.t; o.left = 0; o.held = w; } else if (o.t >= 0) { if (o.t < q.T - 0.1) o.t = -1; else { o.t = q.T; o.left += dt; } }
        run = o.t < 0 ? L.rest : o.left ? L.drop + V * o.left : P.gooseRun(q, o.t);
        home = (L.length - run) / V;           // seconds left of the way home
        if (o.left && home < -1.2) { o.t = -1; run = L.rest; }
        for (i = 0; i < N; i++) {
            var g = o.birds[i], up = 0, x = g.x, y = g.y, z = g.z, yaw = g.yaw, pitch = 0, neck = 1.12, look, p, d, u, flap = 0, bow = 0;
            if (o.t >= 0) up = o.left ? 1 - ease((1.2 - home - g.late) / 1.2 + 0.0) : ease((o.t - F.off - g.late) / (i ? 1.5 : 0.35));
            if (up > 0) {
                p = P.gooseAt(q, Math.min(run, L.length - 0.01) - g.back);
                x += (p[0] - p[4] * g.side - x) * up; z += (p[2] + p[3] * g.side - z) * up;
                y += (Math.max(p[1], q.y) - y) * up; if (i) y += 1.6 * Math.sin(Math.PI * up);
                yaw = turn(yaw, Math.atan2(p[3], p[4]), up); pitch = -Math.atan(p[5]) * 0.7 * up;
                neck = 1.12 * (1 - up);
                flap = Math.min(1, up * 4);
            }
            if (!i && o.t >= 0 && !o.left && o.t < F.off + 0.1) {
                // Over to the ball, down to it, and up again with it.
                d = Math.atan2(o.held.x - g.x, o.held.z - g.z); u = ease(o.t / (F.peck * 0.8)) * (1 - ease((o.t - F.peck) / (F.off - F.peck)));
                yaw = turn(yaw, d, u); x += (o.held.x - Math.sin(d) * 2.5 - x) * u; z += (o.held.z - Math.cos(d) * 2.5 - z) * u;
                bow = u; neck = 1.12 - 1.95 * u;
            } else if (up === 0) {
                // Grazing, a mouthful at a time, and up to look when a ball comes.
                u = Math.sin(now * 0.55 + g.beat); d = world.moving && !w;
                bow = d ? 0 : ease((u - 0.1) * 2.2); if (!i) bow *= 0.0;
                neck = 1.12 - 1.95 * bow;
                flap = d && Math.hypot(b.x - x, b.z - z) < 14 ? 0.35 : 0;
            }
            g.neck += (neck - g.neck) * Math.min(1, dt * (o.t >= 0 ? 14 : 4)); if (dt === 0) g.neck = neck;
            g.open = (g.open || 0) + ((flap > 0.5 ? 1 : 0) - (g.open || 0)) * Math.min(1, dt * 10);
            var open = g.open > 0.12, size = g.size, beat = now * (i ? 8.6 : 6.4) + g.beat, a = 0.12 + 0.62 * Math.sin(beat), a2 = -0.12 + 0.55 * Math.sin(beat - 0.85), put = o.parts, k;
            // Gliding in to land, the wings held out.
            if (o.left && home < 0.6) { a = 0.32; a2 = 0.05; }
            A.makeRotationFromEuler(E.set(pitch - 0.1 * bow, yaw, 0, 'YXZ')).scale(S.set(size, size, size)).setPosition(x, y + (open ? -0.12 * Math.sin(beat) * size : 0), z);
            put.body.setMatrixAt(i, A);
            put.folded.setMatrixAt(i, open ? NONE : A);
            if (open) C.copy(A).multiply(B.makeRotationX(1.25).setPosition(0, 1.35, -1.35)); else C.copy(A);
            put.legs.setMatrixAt(i, C);
            C.copy(A).multiply(B.makeRotationX(-g.neck).setPosition(0, 1.95, 1.2)); put.neck.setMatrixAt(i, C);
            C.multiply(B.makeRotationX(g.neck * (g.neck > 0 ? 1.0 : 0.25)).setPosition(0, 0, 1.55)); put.head.setMatrixAt(i, C);
            for (k = -1; k < 2; k += 2) {
                var inn = k < 0 ? put.inR : put.inL, out = k < 0 ? put.outR : put.outL;
                if (!open) { inn.setMatrixAt(i, NONE); out.setMatrixAt(i, NONE); continue; }
                C.copy(A).multiply(B.makeRotationZ(k * a).setPosition(k * 0.55, 2.05, 0.25)); inn.setMatrixAt(i, C);
                C.multiply(B.makeRotationZ(k * a2).setPosition(k * SPAN * FOLD, 0, 0)); out.setMatrixAt(i, C);
            }
            if (!i) { o.boy.matrix.copy(A).multiply(B.makeTranslation(0, 2.42, 0.05)); o.boy.matrixWorldNeedsUpdate = true; }
        }
        for (i in o.parts) o.parts[i].instanceMatrix.needsUpdate = true;
    };
})();
