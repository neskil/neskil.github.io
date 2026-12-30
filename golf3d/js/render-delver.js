/* The mole on The Bowl (courses.js → `hole.delver`, physics.rideDelver): a
   mole five units high in a miner's helmet and spectacles, up to the waist in
   its hill. Under the ground it is a hump that ploughs along and leaves a
   ridge behind it, a strip laid over the ground once and drawn as far as it
   has got. Where it is and how far up comes from physics (`delverRun`,
   `delverUp`, `delverAt`). After the throw it waves, goes under and comes up
   at home. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics, F = P.DELVER, M4 = THREE.Matrix4, HIGH = 5.4;
    var FUR = 0x5d525c, PINK = 0xeb9c93, SOIL = 0x94704e, HAT = 0xf0b51e, TIN = 0x8d9296;

    function rnd(k) { var s = Math.sin(k * 37.1 + 2.9) * 43758.5453; return s - Math.floor(s); }
    // `lines` for fur, short strokes one way; else crumbs.
    function grain(lines) {
        var c = document.createElement('canvas'), x = (c.width = c.height = 256, c.getContext('2d')), i, X, Y, d;
        x.fillStyle = '#d4d4d4'; x.fillRect(0, 0, 256, 256);
        for (i = 0; i < (lines ? 5200 : 1500); i++) {
            X = rnd(i) * 256; Y = rnd(i + 6000) * 256; d = rnd(i + 12000);
            if (lines) { x.strokeStyle = d < 0.5 ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.15)'; x.lineWidth = 1; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + 4 * (rnd(i + 500) - 0.5), Y + 7 + 6 * d); x.stroke(); }
            else { d = 1 + 7 * d * d; x.fillStyle = 'rgba(30,18,8,0.30)'; x.beginPath(); x.arc(X + 1, Y + 1.6, d, 0, 7); x.fill(); x.fillStyle = rnd(i + 900) < 0.5 ? 'rgba(255,250,240,0.42)' : 'rgba(190,175,160,0.5)'; x.beginPath(); x.arc(X, Y, d * 0.86, 0, 7); x.fill(); }
        }
        var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
        return t;
    }
    function ball(H, x, y, z, rx, ry, rz, hex, n, tilt, uv) {
        var k = H.p.length / 3, i, d;
        H.add(new THREE.SphereGeometry(1, n || 14, Math.round((n || 14) * 0.7)), hex, new M4().makeRotationX(tilt || 0).multiply(new M4().makeScale(rx, ry, rz)).setPosition(x, y, z), uv || [0.02, 0.02]);
        for (i = k; i < H.p.length / 3; i++) { d = Math.hypot(H.n[i * 3], H.n[i * 3 + 1], H.n[i * 3 + 2]) || 1; H.n[i * 3] /= d; H.n[i * 3 + 1] /= d; H.n[i * 3 + 2] /= d; }
    }
    // A heap of dug earth with a hollow in the top.
    function heap(H, r, h, seed) {
        var n = 40, rows = [[0, 0.62], [0.3, 0.7], [0.42, 0.98], [0.52, 1], [0.66, 0.78], [0.82, 0.42], [0.94, 0.14], [1.05, -0.12]], pos = [], uv = [], idx = [], i, k, a, e;
        for (k = 0; k < rows.length; k++) for (i = 0; i <= n; i++) {
            a = (i % n) / n * 2 * Math.PI; e = 1 + 0.09 * Math.sin(a * 3 + seed) + 0.06 * Math.sin(a * 7 + seed * 2) + 0.05 * (rnd(i % n + k * 50 + seed) - 0.5) * (k > 1 ? 2 : 0);
            pos.push(Math.cos(a) * r * rows[k][0] * e, h * rows[k][1] * (k > 1 && k < 6 ? 0.9 + 0.22 * rnd(i % n + k * 71 + seed) : 1), Math.sin(a) * r * rows[k][0] * e); uv.push(i / n * 6, k * 0.45);
            if (k && i) { e = k * (n + 1) + i; idx.push(e, e - n - 1, e - 1, e - 1, e - n - 1, e - n - 2); }
        }
        var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
        H.add(g, SOIL);
    }

    DW.addDelver = function (group, hole) {
        var q = hole.delver, o = { q: q, hole: hole, t: -1, left: 0, at: -9 }, H, i, L = P.ryuTrack(q);
        var fur = new THREE.MeshLambertMaterial({ map: grain(true), vertexColors: true }), soil = new THREE.MeshLambertMaterial({ map: grain(false), vertexColors: true, side: THREE.DoubleSide });
        var plain = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 50, specular: 0x333333 });
        var earth = new THREE.Color(SOIL).convertSRGBToLinear();
        function moving(m) { m.userData.moves = true; m.frustumCulled = false; return m; }

        // Up out of the ground along +y, its face to +z.
        var g = o.g = moving(new THREE.Group());
        H = new DW.Heap();
        ball(H, 0, 1.2, 0, 1.5, 2.3, 1.35, FUR, 24, 0, [4, 3]); ball(H, 0, 3.35, 0.12, 1.12, 1.1, 1.1, FUR, 22, 0, [3, 2]);
        ball(H, 0, 3.12, 0.95, 0.62, 0.5, 0.85, FUR, 16, 0.12, [2, 1.5]);
        g.add(H.mesh(fur));
        H = new DW.Heap();
        ball(H, 0, 3.05, 1.82, 0.27, 0.23, 0.22, PINK, 12);
        [-1, 1].forEach(function (s) {
            ball(H, s * 0.1, 3.05, 2.01, 0.05, 0.06, 0.04, 0x8c4a48, 6);
            // Spectacles, and very small eyes behind them.
            H.add(new THREE.TorusGeometry(0.33, 0.045, 6, 22), TIN, new M4().makeRotationY(s * 0.32).setPosition(s * 0.45, 3.6, 1.18));
            H.add(new THREE.CircleGeometry(0.32, 20), 0xdff0f4, new M4().makeRotationY(s * 0.32).setPosition(s * 0.45, 3.6, 1.16));
            ball(H, s * 0.42, 3.58, 1.21, 0.1, 0.12, 0.05, 0x17120f, 8);
            H.beam([s * 0.74, 3.62, 1.05], [s * 1.08, 3.7, 0.2], 0.03, 0.03, TIN, 5);
            for (i = -1; i < 2; i++) H.beam([s * 0.3, 2.98 + i * 0.05, 1.55], [s * 1.05, 2.92 + i * 0.2, 1.6], 0.008, 0.014, 0xd8cfc8, 4);
        });
        H.beam([-0.13, 3.63, 1.26], [0.13, 3.63, 1.26], 0.03, 0.03, TIN, 5);
        // The helmet: a crown with a comb over it, a brim and a lamp.
        H.add(new THREE.SphereGeometry(1.02, 24, 9, 0, 2 * Math.PI, 0, Math.PI / 2), HAT, new M4().makeRotationX(-0.12).multiply(new M4().makeScale(1.02, 0.86, 1.06)).setPosition(0, 4.12, 0.02));
        H.add(new THREE.CylinderGeometry(1.32, 1.36, 0.08, 28), HAT, new M4().makeRotationX(-0.12).setPosition(0, 4.12, 0.1));
        H.beam([0, 4.98, -0.65], [0, 4.98, 0.6], 0.22, 0.12, 0xd99a12, 6);
        H.beam([0, 4.5, 0.85], [0, 4.52, 1.22], 0.32, 0.26, TIN, 14);
        g.add(H.mesh(plain));
        H = new DW.Heap(); ball(H, 0, 4.52, 1.2, 0.25, 0.25, 0.1, 0xfff3c0, 14);
        g.add(H.mesh(new THREE.MeshBasicMaterial({ vertexColors: true })));

        // The arms, hinged at the shoulder and lying along +z, with a digger's hands.
        o.arms = [-1, 1].map(function (s) {
            var a = moving(new THREE.Group()), A = new DW.Heap(), B = new DW.Heap(), k;
            A.beam([0, 0, -0.1], [0, 0, 0.95], 0.34, 0.42, FUR, 12); ball(A, 0, 0, 0, 0.46, 0.46, 0.46, FUR, 12, 0, [2, 1]);
            ball(B, 0, 0, 1.3, 0.5, 0.2, 0.52, PINK, 14);
            for (k = -2; k <= 2; k++) { B.beam([k * 0.18, 0, 1.55], [k * 0.27, 0.02, 2.05 - Math.abs(k) * 0.08], 0.09, 0.12, PINK, 7); B.beam([k * 0.27, 0.02, 2.02 - Math.abs(k) * 0.08], [k * 0.31, 0.08, 2.38 - Math.abs(k) * 0.1], 0.015, 0.075, 0xf3ead6, 6); }
            a.add(A.mesh(fur), B.mesh(plain)); a.position.set(s * 1.2, 2.2, 0.25); g.add(a);
            return a;
        });
        group.add(g);

        // Its hill, the one it throws up at the far end, and some old small ones.
        H = new DW.Heap(); heap(H, 3.0, 1.25, 1.7);
        var home = H.mesh(soil), p = P.delverAt(hole, L.rest); home.position.set(p[0], p[1], p[2]); group.add(home); o.home = p;
        H = new DW.Heap(); heap(H, 2.8, 1.2, 4.1);
        o.far = moving(H.mesh(soil)); p = o.end = P.delverAt(hole, L.drop); o.far.position.set(p[0], p[1], p[2]); group.add(o.far);
        H = new DW.Heap();
        [[2.4, 24, 0.9], [0.9, 27.5, 0.7], [3.6, 36.5, 1.0], [1.4, 34, 0.6], [2.8, 19.5, 0.65]].forEach(function (m, j) {
            var s = P.surfaceTop(hole, m[0], m[1]), k = H.p.length;
            if (!s) return;
            heap(H, m[2], m[2] * 0.5, j + 7);
            for (; k < H.p.length; k += 3) { H.p[k] += m[0]; H.p[k + 1] += s.y; H.p[k + 2] += m[1]; }
        });
        group.add(H.mesh(soil));

        // The ridge.
        var pos = [], uv = [], idx = [], N = 9, STEP = 0.3, S, e, w, x, z, a, b2, y;
        for (S = L.rest + 1.6, i = 0; S <= L.drop; S += STEP, i++) {
            a = P.delverAt(hole, S); b2 = P.delverAt(hole, S + 0.5); x = b2[0] - a[0]; z = b2[2] - a[2]; e = Math.hypot(x, z) || 1; x /= e; z /= e;
            for (var k = 0; k < N; k++) {
                w = (k / (N - 1) * 2 - 1); e = 1.15 * (1 + 0.22 * (rnd(i * 3 + (w < 0 ? 0 : 1)) - 0.5));
                y = P.surfaceTop(hole, a[0] - z * w * e, a[2] + x * w * e);
                pos.push(a[0] - z * w * e, (y ? y.y : a[1]) + (1 - w * w) * 0.62 * (0.72 + 0.5 * rnd(i * 11 + k)) - (Math.abs(w) > 0.99 ? 0.1 : 0), a[2] + x * w * e);
                uv.push(k / (N - 1) * 1.3, i * STEP * 0.45);
                if (i && k) { e = i * N + k; idx.push(e, e - N, e - 1, e - 1, e - N, e - N - 1); }
            }
        }
        var rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); rg.setIndex(idx); rg.computeVertexNormals();
        o.ridge = moving(new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ map: soil.map, color: earth, side: THREE.DoubleSide }))); o.ridge.receiveShadow = true; o.ridge.raycast = function () {};
        o.quad = (N - 1) * 6 / STEP; o.from = L.rest + 1.6; group.add(o.ridge);

        // The hump on the end of it, and what flies off it.
        H = new DW.Heap(); ball(H, 0, 0, 0, 1.35, 1.05, 1.7, SOIL, 18, 0, [5, 3]);
        for (i = 0; i < 26; i++) { a = rnd(i) * 6.28; e = rnd(i + 60) * 1.1; ball(H, Math.cos(a) * 1.25 * Math.sin(e), Math.cos(e) * 1.0, Math.sin(a) * 1.55 * Math.sin(e), 0.24 + 0.2 * rnd(i + 90), 0.2, 0.26, SOIL, 6, a, [0.7, 0.7]); }
        o.hump = moving(H.mesh(soil)); group.add(o.hump);
        o.clods = moving(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.2, 0), new THREE.MeshLambertMaterial({ color: earth }), 34)); o.clods.raycast = function () {}; group.add(o.clods);
        R.delver = o;
        DW.stepDelver({ time: 0, ball: { x: q.x, y: 9, z: q.z - 40 } });
    };

    function ease(u) { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }
    function turn(a, b, k) { var d = b - a; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; return a + d * k; }
    var m4 = new M4(), v = new THREE.Vector3(), quat = new THREE.Quaternion(), eul = new THREE.Euler();
    DW.stepDelver = function (world) {
        var o = R.delver, q = o.q, w = world.aboard, now = performance.now() / 1000, dt = Math.min(0.1, now - (o.now || now)), b = world.ball, end = q.T + F.toss, at = o.home, k = 1, yaw, i, s = 0, dig = false, burst = null, lift = [-0.55, -0.55], reach = 0, sink = 1, L = P.ryuTrack(q);
        o.now = now;
        if (w) { o.t = w.t; o.left = 0; o.held = w; } else if (o.t >= 0) { if (o.t < end - 0.1) o.t = -1; else { o.t = end; o.left += dt; } }
        if (o.left > 6.5) { o.t = -1; o.left = 0; }
        var tx = Math.atan2(q.tx - o.end[0], q.tz - o.end[2]);
        if (o.t < 0) {
            yaw = Math.atan2(b.x - q.x, b.z - q.z); if (b.z > q.z + 3 || Math.hypot(b.x - q.x, b.z - q.z) < 1) yaw = Math.PI;
            // Leaning on its hill, and beckoning now and then.
            i = now % 7; lift[1] = i < 2.4 ? 0.9 + 0.5 * Math.sin(i * 9) * Math.sin(i / 2.4 * Math.PI) : -0.25; lift[0] = -0.25;
            if (world.moving && b.z < q.z + 3) lift = [1.15, 1.15];
        } else if (o.left > 0) {
            // A wave, under, and home.
            at = o.left < 4.4 ? o.end : o.home; k = o.left < 4.4 ? 1 - ease((o.left - 2.6) / 0.8) : ease((o.left - 4.8) / 0.7);
            yaw = o.left < 4.4 ? tx : Math.PI; lift = [-0.25, o.left < 2.4 ? 1.35 + 0.35 * Math.sin(now * 9) : 0.6];
            if (o.left < 0.25) lift = [1.3, 1.3];
            sink = 1 - ease((o.left - 3.4) / 2.6); s = L.drop;
            // Not at the far end: the camera goes past close by.
            if (o.left > 4.4 && k > 0.02 && k < 0.98) burst = at;
        } else {
            k = P.delverUp(q, o.t); s = P.delverRun(q, o.t);
            if (o.t < F.off) { yaw = Math.atan2(o.held.x - q.x, o.held.z - q.z); reach = 1; lift = o.t < F.grab ? [0.1, 0.1] : [0.55, 0.55]; if (o.t > F.grab) burst = at; }
            else if (o.t < q.T) { dig = true; yaw = tx; } else { at = o.end; yaw = tx; reach = 1; lift = [0.5, 0.5]; i = (o.t - q.T - F.up) / (F.toss - F.up); if (i > 0) lift[0] = lift[1] = 0.5 - 0.7 * Math.sin(Math.PI * 0.75 * i); burst = at; }
        }
        o.yaw = o.yaw === undefined ? yaw : turn(o.yaw, yaw, Math.min(1, dt * (o.t >= 0 ? 16 : 4)));
        if (o.t >= q.T && o.at < q.T) o.yaw = yaw;
        o.at = o.t;
        o.g.visible = k > 0.01;
        o.g.position.set(at[0], at[1] - HIGH * (1 - k) + (o.t < 0 ? 0.06 * Math.sin(now * 1.7) : 0), at[2]); o.g.rotation.y = o.yaw;
        o.arms.forEach(function (a, j) {
            var side = j ? 1 : -1, y = side * (reach ? -0.42 : 0.5);
            o.lift = o.lift || [0, 0]; o.lift[j] += (lift[j] - o.lift[j]) * Math.min(1, dt * 16);
            // Out over the rim at rest, together round the ball when it has one.
            a.rotation.set(-o.lift[j], y, reach ? side * 0.9 : 0, 'YXZ');
        });
        // Earth: the heap at the far end, the ridge as far as it has got, the hump.
        i = o.t < 0 ? 0 : ease((o.t - q.T) / 0.3) * sink;
        o.far.visible = i > 0.01; o.far.scale.set(1, Math.max(0.01, i), 1);
        o.ridge.visible = o.t > F.off && sink > 0.01; o.ridge.geometry.setDrawRange(0, Math.max(0, Math.floor((s - o.from) * o.quad / 48) * 48)); o.ridge.position.y = -0.85 * (1 - sink);
        o.hump.visible = dig;
        var from = burst, wide = 2.6, tall = 3.2;
        if (dig) {
            var p = P.delverAt(o.hole, s), n = P.delverAt(o.hole, s + 0.6); from = p; wide = 1.9; tall = 1.9;
            o.hump.position.set(p[0], p[1] - 0.12 + 0.1 * Math.sin(now * 23), p[2]); o.hump.rotation.set(0.08 * Math.sin(now * 19), Math.atan2(n[0] - p[0], n[2] - p[2]), 0.1 * Math.sin(now * 15), 'YXZ');
        }
        o.clods.visible = !!from;
        if (from) {
            for (i = 0; i < 34; i++) {
                var ph = (now * (1.1 + 0.6 * rnd(i + 5)) + rnd(i)) % 1, a = rnd(i + 30) * 6.283, d = (0.35 + 0.65 * rnd(i + 70)) * wide * ph + 0.5, z = 0.4 + 1.1 * rnd(i + 110);
                m4.compose(v.set(from[0] + Math.cos(a) * d, from[1] + 0.3 + tall * (0.5 + rnd(i + 140)) * 2.4 * ph * (1 - ph) - 0.5 * ph, from[2] + Math.sin(a) * d), quat.setFromEuler(eul.set(now * 6 + i, i, 0)), new THREE.Vector3(z, z, z));
                o.clods.setMatrixAt(i, m4);
            }
            o.clods.instanceMatrix.needsUpdate = true;
        }
    };
})();
