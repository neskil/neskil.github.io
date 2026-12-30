/* The frog on Twin Lakes (courses.js → `hole.frog`, physics.rideFrog): a
   giant bullfrog on a lily pad. The body, the top of the head (which opens),
   the legs folded and the legs stretched are a mesh each in one wet skin; the
   tongue is a rod drawn out to the ball. Where it is comes from
   physics.frogAt; after the spit it goes home by itself. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics, F = P.FROG, SIZE = 1.7;

    function rnd(k) { var s = Math.sin(k * 57.7 + 4.3) * 43758.5453; return s - Math.floor(s); }
    function skin() {
        var c = document.createElement('canvas'), x = (c.width = c.height = 256, c.getContext('2d')), i, k, r, X, Y;
        x.fillStyle = '#d8d8d8'; x.fillRect(0, 0, 256, 256);
        for (i = 0; i < 700; i++) { x.fillStyle = rnd(i) < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.10)'; x.beginPath(); x.arc(rnd(i + 900) * 256, rnd(i + 1800) * 256, 1 + 3 * rnd(i + 2700), 0, 7); x.fill(); }
        for (i = 0; i < 17; i++) {
            X = rnd(i + 11) * 256; Y = rnd(i + 31) * 256; r = 7 + 14 * rnd(i + 51);
            for (k = 0; k < 9; k++) { x.fillStyle = k < 1 ? 'rgba(255,255,255,0.5)' : 'rgba(40,60,30,0.62)'; x.beginPath(); x.ellipse((X + (k % 3 - 1) * 256 + 256) % 768 - 256, Y + (Math.floor(k / 3) - 1) * 256, r + (k < 1 ? 3 : 0), r * 0.8, rnd(i), 0, 7); x.fill(); }
        }
        var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
        return t;
    }
    var GREEN = 0x5fa52c, DEEP = 0x3f7f22, PALE = 0xe9e2a6, M4 = THREE.Matrix4;
    var pale = new THREE.Color(PALE).convertSRGBToLinear();
    // An ellipsoid; `belly` pales what faces down.
    function blob(H, x, y, z, rx, ry, rz, hex, tilt, belly, uv, part) {
        var g = part ? new THREE.SphereGeometry(1, 26, 10, 0, 2 * Math.PI, part[0], part[1]) : new THREE.SphereGeometry(1, Math.max(rx, rz) > 1 ? 22 : rx > 0.3 ? 14 : 8, Math.max(rx, rz) > 1 ? 14 : rx > 0.3 ? 10 : 5), k = H.p.length / 3, i, d;
        H.add(g, hex, new M4().makeRotationX(tilt || 0).multiply(new M4().makeScale(rx, ry, rz)).setPosition(x, y, z), uv || [2, 1]);
        // `add` scales normals with the points: square them up for the squash.
        for (i = k; i < H.p.length / 3; i++) {
            d = Math.hypot(H.n[i * 3], H.n[i * 3 + 1], H.n[i * 3 + 2]) || 1;
            H.n[i * 3] /= d; H.n[i * 3 + 1] /= d; H.n[i * 3 + 2] /= d;
            if (belly) { d = Math.max(0, Math.min(1, (belly - H.n[i * 3 + 1]) * 2.2)); H.c[i * 3] += (pale.r - H.c[i * 3]) * d; H.c[i * 3 + 1] += (pale.g - H.c[i * 3 + 1]) * d; H.c[i * 3 + 2] += (pale.b - H.c[i * 3 + 2]) * d; }
        }
    }
    function limb(H, A, B, a, b, hex) { H.beam(A, B, b, a, hex, 12); blob(H, B[0], B[1], B[2], b, b, b, hex); }
    // Toes fanned about `dir`, a round pad on the end of each.
    function foot(H, x, y, z, dir, L, hex) {
        for (var i = -1.5; i <= 1.5; i++) {
            var a = dir + i * 0.42, X = x + Math.sin(a) * L, Z = z + Math.cos(a) * L;
            H.beam([x, y, z], [X, y - 0.02, Z], 0.05, 0.09, hex, 7); blob(H, X, y, Z, 0.12, 0.06, 0.12, hex);
        }
    }
    function padMap() {
        var c = document.createElement('canvas'), x = (c.width = c.height = 256, c.getContext('2d')), i, a;
        x.fillStyle = '#4c8a35'; x.fillRect(0, 0, 256, 256);
        var g = x.createRadialGradient(128, 128, 10, 128, 128, 128); g.addColorStop(0, 'rgba(180,214,110,0.75)'); g.addColorStop(0.5, 'rgba(90,150,60,0.2)'); g.addColorStop(1, 'rgba(22,62,26,0.6)');
        x.fillStyle = g; x.fillRect(0, 0, 256, 256); x.strokeStyle = 'rgba(196,222,130,0.55)';
        for (i = 0; i < 18; i++) { a = i / 18 * 6.283; x.lineWidth = 2.4; x.beginPath(); x.moveTo(128, 128); x.quadraticCurveTo(128 + 70 * Math.cos(a + 0.08), 128 + 70 * Math.sin(a + 0.08), 128 + 126 * Math.cos(a), 128 + 126 * Math.sin(a)); x.stroke(); }
        var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
        return t;
    }
    // A leaf with a notch in it and its rim turned up.
    function leaf(r, notch) {
        var n = 44, pos = [0, 0, 0], uv = [0.5, 0.5], idx = [], i, k, a, q, ring = [[0.55, 0.0], [0.93, 0.01], [1, 0.09]];
        for (k = 0; k < 3; k++) for (i = 0; i <= n; i++) {
            a = notch + 0.16 + (2 * Math.PI - 0.32) * i / n; q = r * ring[k][0] * (1 + 0.025 * Math.sin(a * 7));
            pos.push(Math.cos(a) * q, ring[k][1] * r * 0.8, Math.sin(a) * q); uv.push(0.5 + Math.cos(a) * ring[k][0] * 0.49, 0.5 + Math.sin(a) * ring[k][0] * 0.49);
            if (i) { q = 1 + k * (n + 1) + i; if (!k) idx.push(0, q, q - 1); else idx.push(q, q - 1, q - n - 2, q, q - n - 2, q - n - 1); }
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
        return g;
    }
    function lotus(H, x, z, s) {
        for (var k = 0; k < 3; k++) for (var i = 0; i < 8; i++) {
            var a = (i + k * 0.5) / 8 * 6.283, t = 1.15 - k * 0.42;
            H.add(new THREE.SphereGeometry(1, 5, 4), k > 1 ? 0xfbe3ec : 0xf0a3c0, new M4().makeRotationY(-a).multiply(new M4().makeRotationZ(-t)).premultiply(new M4().setPosition(x, 0.12, z)).multiply(new M4().makeTranslation(0, 0.42 * s, 0)).multiply(new M4().makeScale(0.05 * s, 0.42 * s, 0.17 * s)));
        }
        H.add(new THREE.SphereGeometry(0.13 * s, 8, 6), 0xf2c94a, new M4().setPosition(x, 0.24 * s, z));
    }

    DW.addFrog = function (group, q) {
        var mat = new THREE.MeshPhongMaterial({ map: skin(), vertexColors: true, shininess: 26, specular: 0x20261a }), H, o = { q: q }, g = new THREE.Group(), i;
        g.scale.setScalar(SIZE);

        H = new DW.Heap();
        blob(H, 0, 1.12, -0.62, 1.28, 1.0, 1.62, GREEN, -0.42, 0.05);
        blob(H, 0, 1.72, 0.55, 1.22, 0.62, 1.22, GREEN, 0, 0.35, 0, [Math.PI / 2, Math.PI / 2]);     // the lower jaw
        H.add(new THREE.CircleGeometry(1, 26), 0xb23a4c, new M4().makeRotationX(-Math.PI / 2).premultiply(new M4().makeScale(1.17, 1, 1.17)).setPosition(0, 1.71, 0.55));
        [-1, 1].forEach(function (k) {
            limb(H, [k * 0.8, 1.2, 0.35], [k * 1.32, 0.72, 0.75], 0.36, 0.26, GREEN); limb(H, [k * 1.32, 0.72, 0.75], [k * 1.06, 0.12, 1.25], 0.26, 0.17, GREEN);
            foot(H, k * 1.06, 0.07, 1.25, k * 0.25, 0.55, DEEP);
        });
        g.add(o.body = H.mesh(mat));

        // The top of the head, hinged at the back of the jaw.
        H = new DW.Heap();
        blob(H, 0, 0, 1.0, 1.25, 0.72, 1.25, GREEN, 0, 0, 0, [0, Math.PI / 2]);
        H.add(new THREE.CircleGeometry(1, 26), 0x8f2b3c, new M4().makeRotationX(Math.PI / 2).premultiply(new M4().makeScale(1.18, 1, 1.18)).setPosition(0, 0.01, 1.0));
        [-1, 1].forEach(function (k) {
            blob(H, k * 0.68, 0.66, 0.84, 0.44, 0.44, 0.42, DEEP);
            blob(H, k * 0.74, 0.62, 0.95, 0.35, 0.33, 0.35, 0xf4c531, 0, 0, [0.01, 0.01]);
            blob(H, k * 0.81, 0.63, 1.21, 0.2, 0.1, 0.12, 0x11130c, 0, 0, [0.01, 0.01]);
            blob(H, k * 0.76, 0.73, 1.25, 0.045, 0.045, 0.045, 0xffffff, 0, 0, [0.01, 0.01]);
            blob(H, k * 0.2, 0.4, 2.02, 0.05, 0.035, 0.04, 0x26401a, 0, 0, [0.01, 0.01]);
        });
        g.add(o.head = H.mesh(mat)); o.head.position.set(0, 1.73, -0.45);

        H = new DW.Heap(); blob(H, 0, 0, 0, 0.8, 0.55, 0.7, PALE, 0, 0, [0.01, 0.01]);
        g.add(o.throat = H.mesh(mat)); o.throat.position.set(0, 1.35, 0.85);

        o.folded = new DW.Heap(); o.long = new DW.Heap();
        [-1, 1].forEach(function (k) {
            blob(o.folded, k * 1.3, 0.72, -0.85, 0.46, 0.6, 1.08, GREEN, 0.42);
            limb(o.folded, [k * 1.5, 1.0, 0.0], [k * 1.72, 0.2, -1.25], 0.3, 0.2, DEEP); limb(o.folded, [k * 1.72, 0.2, -1.25], [k * 1.85, 0.1, -0.3], 0.2, 0.14, DEEP);
            foot(o.folded, k * 1.85, 0.07, -0.3, k * 0.3, 0.8, DEEP);
            limb(o.long, [k * 0.7, 0.7, -1.4], [k * 1.15, 0.45, -2.75], 0.48, 0.3, GREEN); limb(o.long, [k * 1.15, 0.45, -2.75], [k * 0.8, 0.05, -4.1], 0.3, 0.16, DEEP);
            limb(o.long, [k * 0.8, 0.05, -4.1], [k * 0.95, -0.35, -4.9], 0.16, 0.1, DEEP); foot(o.long, k * 0.95, -0.35, -4.9, Math.PI + k * 0.2, 0.85, DEEP);
        });
        o.folded = o.folded.mesh(mat); o.long = o.long.mesh(mat); g.add(o.folded, o.long);

        // The tongue, one long along +y, in the hole's own space.
        H = new DW.Heap(); H.beam([0, 0, 0], [0, 1, 0], 0.24, 0.17, 0xe0607c, 10);
        o.tongue = H.mesh(new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 80, specular: 0x886068 }));
        H = new DW.Heap(); H.add(new THREE.SphereGeometry(0.36, 12, 9), 0xe0607c); o.tip = H.mesh(o.tongue.material);

        // Its two pads, some small ones about them, and lotus on the water.
        var leafMat = new THREE.MeshLambertMaterial({ map: padMap(), side: THREE.DoubleSide });
        o.pads = [[q.x, q.y, q.z, 0.6], [q.x1, q.y1, q.z1, 3.4]].map(function (p) { var m = new THREE.Mesh(leaf(3.7, p[3]), leafMat); m.position.set(p[0], p[1] + 0.06, p[2]); m.receiveShadow = true; m.userData.moves = true; group.add(m); return m; });
        var small = new THREE.InstancedMesh(leaf(1, 0), leafMat, 14), m4 = new M4(), n = 0, fl = new DW.Heap();
        for (i = 0; i < 60 && n < 14; i++) {
            var e = n % 2, a = rnd(i + 200) * 6.283, d = 4.4 + 2.2 * rnd(i + 260), X = (e ? q.x1 : q.x) + Math.cos(a) * d, Z = (e ? q.z1 : q.z) + Math.sin(a) * d * 0.72, s = 0.45 + 0.5 * rnd(i + 320), y = e ? q.y1 : q.y;
            if (o.wet && !o.wet(X, Z)) continue;
            var bed = P.surfaceTop(R.hole || G3.game && G3.game.state && G3.game.state.hole || { pads: [] }, X, Z);
            if (bed && bed.y > y - 0.25) continue;
            small.setMatrixAt(n++, m4.makeRotationY(a * 3).scale(new THREE.Vector3(s, s, s)).setPosition(X, y + 0.05, Z));
            if (n % 3 === 0) { var h0 = fl.p.length; lotus(fl, X + s * 0.6, Z, 1.5); for (var j = h0 + 1; j < fl.p.length; j += 3) fl.p[j] += y; }
        }
        small.count = n; small.receiveShadow = true; small.raycast = function () {};
        group.add(small);
        if (fl.p.length) group.add(fl.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
        [o.body, o.head, o.throat, o.folded, o.long, o.tongue, o.tip, g].forEach(function (m) { m.userData.moves = true; });
        group.add(g, o.tongue, o.tip);
        o.g = g; o.t = -1; o.left = 0; o.yaw = Math.PI; o.dip = [0, 0];
        R.frog = o;
        DW.stepFrog({ time: 0, ball: { x: q.x, y: 9, z: -9 } });
    };

    var UP = new THREE.Vector3(0, 1, 0), END = F.off + F.leap + F.sit;
    function turn(a, b, k) { var d = b - a; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; return a + d * k; }
    DW.stepFrog = function (world) {
        var o = R.frog, q = o.q, w = world.aboard, now = performance.now() / 1000, dt = Math.min(0.1, now - (o.now || now)), p, u, open = 0, want, squat = 0, tongue = 0, g = o.g, b = world.ball;
        o.now = now;
        if (w) { o.t = w.t; o.left = 0; o.held = [w.x, w.y, w.z]; } else if (o.t >= 0) { if (o.t < END - 0.1) o.t = -1; else { o.t = END; o.left += dt; } }
        var there = Math.atan2(q.x1 - q.x, q.z1 - q.z), on = Math.atan2(q.tx - q.x1, q.tz - q.z1);
        if (o.t < 0) { p = [q.x, q.y, q.z, 0]; want = Math.PI + Math.max(-0.7, Math.min(0.7, Math.atan2(q.x - b.x, q.z - b.z))) * (b.z < q.z - 2 ? 1 : 0); }
        else if (o.left > 5) {           // home again, backwards along the same leap
            u = Math.min(1, (o.left - 5) / 1.5); p = P.frogAt(q, F.off + F.leap * (1 - u)); p[3] = u; want = there + Math.PI;
            if (u >= 1) { o.t = -1; o.dip[0] = 1; }
        } else { p = P.frogAt(q, o.t); want = o.t < F.gulp ? Math.atan2(o.held[0] - q.x, o.held[2] - q.z) : o.t < F.off + F.leap ? there : on; if (o.left > 3.5) want = there + Math.PI; }
        o.yaw = turn(o.yaw, want, Math.min(1, dt * (o.t >= 0 && o.t < F.gulp ? 22 : 7)));
        var air = p[3] > 0 && p[3] < 1;
        if (o.t >= 0) {
            if (o.t < F.gulp) { tongue = o.t < F.snap ? o.t / F.snap : 1 - (o.t - F.snap) / (F.gulp - F.snap); open = Math.min(1, o.t / 0.06); }
            else if (o.t < F.off) squat = Math.sin(Math.PI * Math.min(1, (o.t - F.gulp) / (F.off - F.gulp)));
            else if (o.t > F.off + F.leap + F.sit - 0.12 && o.left < 0.5) open = 1 - o.left / 0.5;
            else if (!air && o.t < END) squat = Math.max(0, 1 - (o.t - F.off - F.leap) * 3.5) + Math.max(0, (o.t - END + 0.4) / 0.4);
        }
        if (o.was && !air && o.left < 1 && o.t > 0) o.dip[1] = 1;
        o.was = air;
        // Up at the front as it goes, down at the front as it comes.
        g.position.set(p[0], p[1] + 0.12, p[2]);
        g.rotation.set(air ? -0.75 * (1 - 2 * p[3]) : 0, o.yaw, 0, 'YXZ');
        g.scale.set(SIZE * (1 + 0.07 * squat), SIZE * (1 - 0.17 * squat), SIZE * (1 + 0.05 * squat));
        o.folded.visible = !air || p[3] > 0.9; o.long.visible = !o.folded.visible;
        o.head.rotation.x = -0.75 * open;
        // Breathing, and with the ball in it a good deal rounder.
        u = o.t > F.gulp && o.left === 0 ? 1.5 : 1 + 0.12 * Math.sin(now * 2.6);
        o.throat.scale.setScalar(o.puff = (o.puff || 1) + (u - (o.puff || 1)) * Math.min(1, dt * 9));
        o.pads.forEach(function (m, i) { o.dip[i] *= Math.exp(-dt * 1.6); m.position.y = (i ? q.y1 : q.y) + 0.06 - 0.35 * o.dip[i] * Math.abs(Math.cos((now) * 5)); m.rotation.z = 0.015 * Math.sin(now * 0.8 + i); });
        o.tongue.visible = o.tip.visible = tongue > 0.02;
        if (tongue > 0.02) {
            var A = new THREE.Vector3(p[0] + Math.sin(o.yaw) * 1.5 * SIZE, p[1] + 1.8 * SIZE, p[2] + Math.cos(o.yaw) * 1.5 * SIZE), B = new THREE.Vector3(o.held[0], o.held[1] + 0.1, o.held[2]).lerp(A, 1 - tongue), d = B.clone().sub(A), L = Math.max(0.01, d.length());
            o.tongue.position.copy(A); o.tongue.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / L)); o.tongue.scale.set(1, L, 1); o.tip.position.copy(B);
        }
    };
})();
