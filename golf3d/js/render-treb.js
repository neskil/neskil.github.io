/* The trebuchet on The Ravine (courses.js → `hole.treb`, thrown by
   physics.rideTreb) and the castle ruin round it (courses.ruin). The frame,
   the arm, the weight and the sling are a mesh each in one timber material;
   the ruin is one mesh of coursed stone, broken off along the top. Where the
   arm and the sling are comes from physics.trebAt, as the ball does. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics, T = P.TREB;

    function rnd(k) { var s = Math.sin(k * 91.7 + 3.1) * 43758.5453; return s - Math.floor(s); }

    var WOOD = null;
    // Grain along v, dark checks in it, pale: the parts are tinted by vertex.
    function wood() {
        if (WOOD) return WOOD;
        var c = document.createElement('canvas'), x = (c.width = 128, c.height = 256, c.getContext('2d')), i;
        x.fillStyle = '#cfc6b8'; x.fillRect(0, 0, 128, 256);
        for (i = 0; i < 230; i++) {
            x.fillStyle = 'rgba(' + (rnd(i) < 0.6 ? '60,40,22,' : '255,244,220,') + (0.05 + 0.13 * rnd(i + 300)) + ')';
            x.fillRect(rnd(i + 600) * 128, rnd(i + 900) * 256 - 60, 1 + 2 * rnd(i + 1200), 60 + 170 * rnd(i + 1500));
        }
        for (i = 0; i < 9; i++) { x.fillStyle = 'rgba(30,18,10,0.55)'; x.fillRect(rnd(i + 40) * 128, rnd(i + 50) * 200, 1.4, 20 + 50 * rnd(i + 60)); }
        WOOD = new THREE.CanvasTexture(c);
        WOOD.encoding = THREE.sRGBEncoding; WOOD.wrapS = WOOD.wrapT = THREE.RepeatWrapping; WOOD.anisotropy = 4;
        WOOD.userData = { shared: true };
        return WOOD;
    }
    var OAK = 0xc2a37c, DARK = 0x9c8060, IRON = 0x66645f, ROPE = 0xe6d3a4, HIDE = 0x9a7048;
    function Heap() { this.p = []; this.n = []; this.t = []; this.c = []; this.i = []; }
    Heap.prototype.add = function (g, hex, m, uv) {
        if (m) g.applyMatrix4(m);
        var a = g.attributes, k = this.p.length / 3, i, c = new THREE.Color(hex);
        c.convertSRGBToLinear();
        for (i = 0; i < a.position.count; i++) {
            this.p.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i));
            this.n.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i));
            this.t.push(a.uv.getX(i) * (uv ? uv[0] : 1), a.uv.getY(i) * (uv ? uv[1] : 1));
            this.c.push(c.r, c.g, c.b);
        }
        for (i = 0; i < g.index.count; i++) this.i.push(g.index.getX(i) + k);
    };
    // A squared timber (or a rope, or an axle) from A to B.
    Heap.prototype.beam = function (A, B, w, d, hex, round) {
        var a = new THREE.Vector3(A[0], A[1], A[2]), b = new THREE.Vector3(B[0], B[1], B[2]), L = a.distanceTo(b);
        var g = round ? new THREE.CylinderGeometry(w, d, L, round) : new THREE.BoxGeometry(w, L, d);
        var y = b.clone().sub(a).normalize(), x = Math.abs(y.x) > 0.95 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), z = x.clone().cross(y).normalize();
        x = y.clone().cross(z);
        this.add(g, hex, new THREE.Matrix4().makeBasis(x, y, z).setPosition(a.add(b).multiplyScalar(0.5)), [0.6, L / 1.6]);
    };
    Heap.prototype.mesh = function (mat) {
        var g = new THREE.BufferGeometry(), m;
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.setIndex(this.i);
        m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true;
        return m;
    };

    var HALF = 1.25, SHORT = 1.75;     // half the width of the frame, and the arm behind its axle
    DW.Heap = Heap;
    DW.addTreb = function (group, q) {
        var g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ map: wood(), vertexColors: true }), H = new Heap(), i, a, s = T.ps, y = T.py;
        g.position.set(q.x, q.y, q.z); g.rotation.y = Math.atan2(q.tx - q.x, q.tz - q.z);
        [-1, 1].forEach(function (k) {
            var x = k * HALF;
            H.beam([x, 0.18, s - 3.3], [x, 0.18, s + 3.3], 0.34, 0.36, DARK);
            H.beam([x, 0.2, s - 2.7], [x, y + 0.25, s - 0.12], 0.28, 0.32, OAK);
            H.beam([x, 0.2, s + 2.7], [x, y + 0.25, s + 0.12], 0.28, 0.32, OAK);
            H.beam([x, 0.2, s], [x, y + 0.35, s], 0.3, 0.36, OAK);
            H.beam([x, 1.9, s - 1.7], [x, 1.9, s + 1.7], 0.18, 0.22, DARK);
            H.beam([x + k * 1.15, 0.2, s], [x + k * 0.1, 2.7, s], 0.2, 0.2, DARK);
            H.beam([x - k * 0.1, 0.18, s], [x + k * 1.3, 0.18, s], 0.26, 0.26, DARK);
            H.beam([x - k * 0.05, y + 0.02, s - 0.3], [x - k * 0.05, y + 0.02, s + 0.3], 0.42, 0.5, IRON);
            // A treadwheel each side, to wind the arm down with.
            var X = x + k * 0.42, Z = s - 1.9, Y = 1.35, n = 20;
            for (i = 0; i < n; i++) {
                a = i / n * 2 * Math.PI; var b = (i + 1) / n * 2 * Math.PI, rr = 1.12;
                [-0.2, 0.2].forEach(function (e) { H.beam([X + e, Y + rr * Math.sin(a), Z + rr * Math.cos(a)], [X + e, Y + rr * Math.sin(b), Z + rr * Math.cos(b)], 0.09, 0.14, OAK); });
                H.beam([X - 0.22, Y + rr * Math.sin(a), Z + rr * Math.cos(a)], [X + 0.22, Y + rr * Math.sin(a), Z + rr * Math.cos(a)], 0.07, 0.12, DARK);
            }
            for (i = 0; i < 4; i++) { a = i / 4 * Math.PI; H.beam([X + k * 0.2, Y - 1.1 * Math.sin(a), Z - 1.1 * Math.cos(a)], [X + k * 0.2, Y + 1.1 * Math.sin(a), Z + 1.1 * Math.cos(a)], 0.07, 0.1, DARK); }
        });
        [-3.1, -1.1, 3.1].forEach(function (z) { H.beam([-HALF, 0.2, s + z], [HALF, 0.2, s + z], 0.28, 0.3, DARK); });
        H.beam([-HALF - 0.6, 1.35, s - 1.9], [HALF + 0.6, 1.35, s - 1.9], 0.14, 0.14, DARK, 10);
        H.beam([-HALF - 0.3, y, s], [HALF + 0.3, y, s], 0.13, 0.13, IRON, 12);
        g.add(H.mesh(mat));

        // The arm along +z from its axle: the long end up the throw side when it is let go.
        H = new Heap();
        H.beam([0, 0, -SHORT], [0, 0, 0.6], 0.5, 0.56, OAK);
        H.beam([0, 0, 0.4], [0, 0, T.arm], 0.3, 0.32, OAK);
        [-1.3, -0.5, 0.5, 1.3, 2.1, 2.9, 3.7, 4.5].forEach(function (z) { a = z < 0.6 ? 0.56 : 0.36; H.beam([0, 0, z], [0, 0, z + 0.14], a, a + 0.05, z < 0.6 ? IRON : ROPE); });
        H.beam([0, 0, T.arm - 0.1], [0, 0.06, T.arm + 0.28], 0.05, 0.03, IRON, 6);
        var arm = H.mesh(mat); arm.position.set(0, y, s);
        g.add(arm);

        // The weight: a crate of stone in iron straps, hung from the short end.
        H = new Heap();
        H.beam([-0.62, 0, 0], [-0.62, -1, 0], 0.1, 0.2, IRON); H.beam([0.62, 0, 0], [0.62, -1, 0], 0.1, 0.2, IRON);
        H.beam([-0.7, 0, 0], [0.7, 0, 0], 0.09, 0.09, IRON, 8);
        for (i = 0; i < 4; i++) H.beam([-0.8, -0.95 - i * 0.36, 0], [0.8, -0.95 - i * 0.36, 0], 0.34, 1.5, i % 2 ? OAK : DARK);
        [-0.62, 0.62].forEach(function (x) { H.beam([x, -0.75, -0.78], [x, -2.24, -0.78], 0.14, 0.05, IRON); H.beam([x, -0.75, 0.78], [x, -2.24, 0.78], 0.14, 0.05, IRON); });
        for (i = 0; i < 9; i++) H.add(new THREE.SphereGeometry(0.24 + 0.1 * rnd(i), 7, 5), 0x8d8a82, new THREE.Matrix4().setPosition((i % 3 - 1) * 0.45, -0.72, (Math.floor(i / 3) - 1) * 0.42));
        var load = H.mesh(mat); g.add(load);

        // The sling: two lines and a leather pouch, along +z from the tip.
        H = new Heap();
        [-1, 1].forEach(function (k) { H.beam([0, 0, 0], [k * 0.2, 0, T.rope - 0.15], 0.022, 0.022, ROPE, 5); });
        H.beam([0, -0.05, T.rope - 0.3], [0, -0.05, T.rope + 0.3], 0.46, 0.05, HIDE);
        var sling = H.mesh(mat); g.add(sling);
        [arm, load, sling].forEach(function (m) { m.userData.moves = true; });
        g.userData.moves = true;
        group.add(g);
        R.treb = { q: q, arm: arm, load: load, sling: sling, off: -99, last: 0 };
        DW.stepTreb({ time: 0 });
    };

    DW.stepTreb = function (world) {
        var S = R.treb, w = world.aboard, now = performance.now() / 1000, a, b, u, p;
        if (w) { p = P.trebAt(P.trebSwing(w.t)); a = p[0]; b = p[1]; S.off = now; S.last = P.trebSwing(w.t); }
        else if (S.last > 0.5 && (u = now - S.off) < 11) {
            // Let go: it rocks itself still, and is wound down again.
            a = T.high + 0.42 * Math.exp(-u * 0.7) * Math.sin(u * 3.4) - 0.18 * (1 - Math.exp(-u * 2));
            b = -7.854 + (T.free + 7.854) * Math.exp(-u * 1.1) * Math.cos(u * 3);
            u = Math.max(0, Math.min(1, (u - 6) / 5)); u = u * u * (3 - 2 * u);
            a += (T.low - a) * u; b += (-6.283 - b) * u;
        } else { S.last = 0; p = P.trebAt(0); a = p[0]; b = p[1]; }
        // Angles are up from straight back along the throw for the arm, up from forward for the sling.
        S.arm.rotation.x = Math.PI + a;
        var c = Math.cos(a), s = Math.sin(a);
        S.load.position.set(0, T.py - SHORT * s, T.ps + SHORT * c);
        S.load.rotation.x = S.last && !w ? 0.25 * Math.exp(-(now - S.off) * 0.7) * Math.sin((now - S.off) * 4) : 0;
        S.sling.position.set(0, T.py + T.arm * s, T.ps - T.arm * c);
        S.sling.rotation.x = -b;
    };

    /* ── the ruin ───────────────────────────────────────────────────── */
    DW.addRuin = function (group, parts) {
        var pos = [], uv = [], idx = [], S = 2.6, seed = 1;
        function quad(a, b, c, d, u0, u1) {      // a b along the foot, c over b, d over a
            var k = pos.length / 3;
            [a, b, c, d].forEach(function (p, i) { pos.push(p[0], p[1], p[2]); uv.push((i === 1 || i === 2 ? u1 : u0) / S, p[3] === undefined ? p[1] / S : p[3] / S); });
            idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
        }
        parts.forEach(function (p) {
            var i, k, n, base = p.y - 0.8;
            if (p.r) {
                /* Two skins and the broken top between them. The top steps
                   from course to course, lowest towards `gap`. */
                n = 28; var r0 = p.r, r1 = p.r - 0.5, top = [];
                for (i = 0; i < n; i++) {
                    var a = i / n * 2 * Math.PI, f = 0.5 + 0.5 * Math.cos(a - p.gap);
                    top.push(p.y + Math.round((p.h - (p.h * 0.5) * Math.pow(f, 1.6) - 0.7 * rnd(seed++)) / 0.33) * 0.33);
                }
                for (i = 0; i < n; i++) {
                    var A = i / n * 2 * Math.PI, B = (i + 1) / n * 2 * Math.PI, t = top[i], v = top[(i + 1) % n];
                    var P0 = function (r, a, y) { return [p.x + r * Math.cos(a), y, p.z + r * Math.sin(a)]; }, flare = 0.16;
                    quad(P0(r0 + flare, B, base), P0(r0 + flare, A, base), P0(r0, A, p.y + 1), P0(r0, B, p.y + 1), B * r0, A * r0);
                    quad(P0(r0, B, p.y + 1), P0(r0, A, p.y + 1), P0(r0, A, t), P0(r0, B, t), B * r0, A * r0);
                    quad(P0(r1, A, p.y), P0(r1, B, p.y), P0(r1, B, t), P0(r1, A, t), A * r0, B * r0);
                    k = pos.length / 3;
                    [P0(r1, A, t), P0(r1, B, t), P0(r0, B, t), P0(r0, A, t)].forEach(function (q, j) { pos.push(q[0], q[1], q[2]); uv.push(j % 3 ? 0.2 : 0, j > 1 ? 0.2 : 0); });
                    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
                    // The side of a step.
                    var lo = Math.min(t, v), hi = Math.max(t, v);
                    if (hi > lo) { if (t > v) quad(P0(r0, B, lo), P0(r1, B, lo), P0(r1, B, hi), P0(r0, B, hi), 0, 0.5); else quad(P0(r1, B, lo), P0(r0, B, lo), P0(r0, B, hi), P0(r1, B, hi), 0, 0.5); }
                }
                return;
            }
            n = p.tops.length; var w = p.L / n, c = Math.cos(p.yaw), s = Math.sin(p.yaw), h = p.t / 2;
            function at(u, v, y) { return [p.x + c * u + s * v, y, p.z - s * u + c * v]; }
            // Each piece in two or three uneven stones along the top.
            var cuts = [], hs = [];
            for (i = 0; i < n; i++) for (k = 0; k < 3; k++) { cuts.push(-p.L / 2 + (i + k / 3) * w); hs.push(p.y + Math.max(0.3, p.tops[i] - (k === 1 ? 0 : 0.33 * Math.floor(rnd(seed++) * 2.6)))); }
            cuts.push(p.L / 2);
            for (i = 0; i < hs.length; i++) {
                var u0 = cuts[i], u1 = cuts[i + 1], y = hs[i], z = hs[i + 1] === undefined ? base : hs[i + 1], before = i ? hs[i - 1] : base;
                quad(at(u0, h, base), at(u1, h, base), at(u1, h, y), at(u0, h, y), u0, u1);
                quad(at(u1, -h, base), at(u0, -h, base), at(u0, -h, y), at(u1, -h, y), u1, u0);
                k = pos.length / 3;
                [at(u0, h, y), at(u1, h, y), at(u1, -h, y), at(u0, -h, y)].forEach(function (q, j) { pos.push(q[0], q[1], q[2]); uv.push((j === 1 || j === 2 ? u1 : u0) / S, (j > 1 ? p.t : 0) / S); });
                idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
                if (y > z) quad(at(u1, h, z), at(u1, -h, z), at(u1, -h, y), at(u1, h, y), 0, p.t);
                if (y > before) quad(at(u0, -h, before), at(u0, h, before), at(u0, h, y), at(u0, -h, y), 0, p.t);
            }
        });
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        var m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: DW.ashlarMap(), color: 0xd2cdc4 }));
        m.castShadow = m.receiveShadow = true;
        group.add(m);
    };
})();
