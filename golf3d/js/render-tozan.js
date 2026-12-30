/* The mountain train on Switchback Ridge (courses.js → `hole.tozan`,
   physics.rideTozan): a red railcar and an open wagon of straw on a line with
   two switchbacks, as Hakone's own has. The line is physics.tozanPoint; the
   wagon stands `d` along a leg and the railcar in front of it, so on the
   second leg the railcar pushes. After it has tipped the ball out the train
   goes home the way it came. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics, F = P.TOZAN, M4 = THREE.Matrix4;
    var RED = 0xc8351f, CREAM = 0xf0e3c4, DARK = 0x2b2a2c, GREY = 0x9aa0a2, WOOD = 0x6e4a2c, GLASS = 0x2f4a57, STEEL = 0xa9adb0, STRAW = 0xe3bd55, SPUR = 7.4, GAUGE = 0.62;

    function rnd(k) { var s = Math.sin(k * 29.3 + 5.1) * 43758.5453; return s - Math.floor(s); }
    function gravel() {
        var c = document.createElement('canvas'), x = (c.width = c.height = 128, c.getContext('2d')), i, r, v;
        x.fillStyle = '#5c5750'; x.fillRect(0, 0, 128, 128);
        for (i = 0; i < 620; i++) { r = 1.5 + 3 * rnd(i + 40); v = 105 + Math.floor(100 * rnd(i + 900)); x.fillStyle = 'rgb(' + v + ',' + (v - 6) + ',' + (v - 14) + ')'; x.beginPath(); x.arc(rnd(i) * 128, rnd(i + 2000) * 128, r, 0, 7); x.fill(); x.fillStyle = 'rgba(20,18,16,0.25)'; x.fillRect(rnd(i + 3000) * 128, rnd(i + 4000) * 128, 2, 2); }
        var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
        return t;
    }
    function box(H, x, y, z, w, h, d, hex) { H.add(new THREE.BoxGeometry(w, h, d), hex, new M4().setPosition(x, y, z)); }
    // Wheels on axles along z; the train runs along x.
    function wheels(H, xs) {
        xs.forEach(function (x) {
            H.beam([x, 0.3, -GAUGE], [x, 0.3, GAUGE], 0.06, 0.06, DARK, 8);
            [-1, 1].forEach(function (s) { H.beam([x, 0.3, s * (GAUGE - 0.05)], [x, 0.3, s * (GAUGE + 0.07)], 0.3, 0.3, STEEL, 16); });
        });
    }

    DW.addTozan = function (group, hole) {
        var q = hole.tozan, o = { q: q, hole: hole, t: -1, at: 0 }, H = new DW.Heap(), k, d, a, b, i, s, pos = [], uv = [], idx = [];
        function floor(x, z) { var g = P.surfaceTop(hole, x, z); return g ? g.y : 0; }
        o.floor = floor;
        // The bed, the sleepers and the rails, a leg at a time; the spurs only once.
        q.legs.forEach(function (leg, n) {
            var L = P.tozanTrack(q)[n].length, from = n === 1 ? 0 : -2.2, to = n === 1 ? L : L + SPUR, was = null, base = pos.length / 3, row = 0;
            for (d = from; d <= to + 0.01; d += 0.5, row++) {
                a = P.tozanPoint(q, n, d);
                for (i = 0; i < 5; i++) {
                    s = (i - 2) * 0.62;
                    b = [a[0] - a[3] * s, a[1] + a[2] * s];
                    pos.push(b[0], floor(b[0], b[1]) + (i === 0 || i === 4 ? -0.05 : 0.1) + n * 0.004, b[1]); uv.push(i * 0.35, d * 0.55);
                    if (row && i) { s = base + row * 5 + i; idx.push(s, s - 5, s - 1, s - 1, s - 5, s - 6); }
                }
                var y = floor(a[0], a[1]) + 0.13;
                H.add(new THREE.BoxGeometry(0.2, 0.1, 2.0), WOOD, new M4().makeRotationY(-Math.atan2(a[3], a[2])).setPosition(a[0], y, a[1]));
                var now = [-1, 1].map(function (e) { return [a[0] - a[3] * e * GAUGE, y + 0.12, a[1] + a[2] * e * GAUGE]; });
                if (was) for (i = 0; i < 2; i++) H.beam(was[i], now[i], 0.09, 0.13, STEEL);
                was = now;
            }
            if (n !== 1) {      // a stop at the end of the spur
                box(H, a[0] + 0.1, y + 0.55, a[1], 0.3, 0.32, 1.9, RED); box(H, a[0] + 0.12, y + 0.55, a[1], 0.34, 0.33, 0.5, CREAM);
                [-0.6, 0.6].forEach(function (z) { H.beam([a[0] + 0.1, y + 0.6, a[1] + z], [a[0] + 0.9, y - 0.1, a[1] + z], 0.14, 0.14, WOOD); });
            }
        });
        // The signal by the platform.
        a = q.legs[0]; d = floor(a[0] - 1.2, a[1] + 2.1);
        H.beam([a[0] - 1.2, d, a[1] + 2.1], [a[0] - 1.2, d + 3.4, a[1] + 2.1], 0.08, 0.1, CREAM, 8); box(H, a[0] - 1.2, d + 3.1, a[1] + 1.98, 0.5, 1.0, 0.22, DARK);
        [[3.35, 0x7a1f16], [2.85, 0x53e07a]].forEach(function (l) { H.add(new THREE.SphereGeometry(0.15, 10, 7), l[1], new M4().setPosition(a[0] - 1.2, d + l[0], a[1] + 1.86)); });
        var solid = new THREE.MeshLambertMaterial({ vertexColors: true });
        group.add(H.mesh(solid));
        var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
        var bed = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: gravel(), side: THREE.DoubleSide })); bed.receiveShadow = true; bed.raycast = function () {}; group.add(bed);

        // The railcar, nose to +x.
        var paint = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0x3a3a3a });
        H = new DW.Heap(); wheels(H, [-1.5, -0.8, 0.8, 1.5]);
        box(H, 0, 0.55, 0, 4.4, 0.22, 1.7, DARK); box(H, 0, 1.12, 0, 4.5, 0.95, 2.0, RED); box(H, 0, 1.62, 0, 4.54, 0.12, 2.04, CREAM); box(H, 0, 1.98, 0, 4.4, 0.62, 1.92, RED);
        box(H, 0, 2.35, 0, 4.56, 0.14, 2.06, CREAM); box(H, 0, 2.47, 0, 4.3, 0.14, 1.7, GREY); box(H, -0.3, 2.62, 0, 1.5, 0.2, 0.9, GREY);
        for (i = -2; i <= 2; i++) [-1, 1].forEach(function (e) { box(H, i * 0.8, 1.98, e * 0.965, 0.62, 0.48, 0.02, GLASS); box(H, i * 0.8, 1.98, e * 0.97, 0.035, 0.48, 0.03, CREAM); });
        [-1, 1].forEach(function (e) {
            [-0.6, 0, 0.6].forEach(function (z) { box(H, e * 2.205, 1.98, z, 0.02, 0.48, 0.5, GLASS); });
            box(H, e * 2.3, 0.62, 0, 0.16, 0.2, 1.5, DARK);
            [-0.62, 0.62].forEach(function (z) { H.beam([e * 2.24, 1.2, z], [e * 2.33, 1.2, z], 0.16, 0.16, 0xfff2c4, 12); });
            H.beam([e * 0.5 + 0.7, 2.55, 0], [0.7, 3.1, 0], 0.035, 0.035, DARK, 5);
        });
        H.beam([0.7, 3.1, -0.55], [0.7, 3.1, 0.55], 0.045, 0.045, DARK, 5);
        o.car = H.mesh(paint);

        // The wagon: a frame that stays level and a tub that tips.
        H = new DW.Heap(); wheels(H, [-0.95, 0.95]); box(H, 0, 0.58, 0, 3.3, 0.2, 1.5, DARK); H.beam([1.6, 0.6, 0], [2.5, 0.6, 0], 0.07, 0.07, DARK, 6);
        o.wagon = H.mesh(solid);
        H = new DW.Heap(); box(H, 0, 0.08, 0, 3.2, 0.14, 1.9, WOOD);
        for (i = 0; i < 3; i++) { [-1, 1].forEach(function (e) { box(H, 0, 0.3 + i * 0.24, e * (0.98 + i * 0.05), 3.3 + i * 0.06, 0.21, 0.09, i % 2 ? 0x7d5533 : 0x8a6039); box(H, e * (1.62 + i * 0.03), 0.3 + i * 0.24, 0, 0.09, 0.21, 2.0 + i * 0.1, i % 2 ? 0x7d5533 : 0x8a6039); }); }
        [-1.3, 0, 1.3].forEach(function (x) { [-1, 1].forEach(function (e) { H.beam([x, 0.1, e * 1.05], [x, 0.98, e * 1.16], 0.1, 0.08, DARK); }); });
        for (i = 0; i < 150; i++) { a = (rnd(i) - 0.5) * 2.8; b = (rnd(i + 200) - 0.5) * 1.6; d = rnd(i + 400) * 6.28; s = 0.35 + 0.3 * rnd(i + 500); H.beam([a - Math.cos(d) * s, 0.52 + 0.16 * rnd(i + 600), b - Math.sin(d) * s * 0.6], [a + Math.cos(d) * s, 0.52 + 0.16 * rnd(i + 700), b + Math.sin(d) * s * 0.6], 0.035, 0.035, i % 3 ? STRAW : 0xc99a3a); }
        box(H, 0, 0.4, 0, 3.0, 0.3, 1.7, 0xc99a3a);
        o.tub = H.mesh(solid);
        [o.car, o.wagon, o.tub].forEach(function (m) { m.userData.moves = true; m.frustumCulled = false; group.add(m); });
        R.tozan = o;
        DW.stepTozan({ time: 0, ball: { x: 0, y: 0, z: 0 } });
    };

    function put(o, m, leg, d, up) {
        var q = o.q, p = P.tozanPoint(q, leg, d), a = P.tozanPoint(q, leg, d - 1.1), b = P.tozanPoint(q, leg, d + 1.1), ya = o.floor(a[0], a[1]), yb = o.floor(b[0], b[1]);
        m.position.set((a[0] + b[0]) / 2, (ya + yb) / 2 + 0.31 + up, (a[1] + b[1]) / 2);
        m.rotation.set(0, -Math.atan2(b[1] - a[1], b[0] - a[0]), Math.atan2(yb - ya, 2.2), 'YXZ');
        return p;
    }
    DW.stepTozan = function (world) {
        var o = R.tozan, q = o.q, w = world.aboard, now = performance.now() / 1000, dt = Math.min(0.1, now - (o.now || now)), end = P.tozanEnd(q), r, tip = 0;
        o.now = now;
        if (w) { o.t = w.t; o.left = 0; }
        else if (o.t > 0) {
            if (o.left === 0 && o.t < end) o.t = 0;         // a new ball: at the platform again
            else { o.left += dt; if (o.left > 2) o.t = Math.max(0, end - (o.left - 2) * 1.2); }
        }
        r = P.tozanRun(q, Math.max(0, o.t));
        if (o.t >= end) tip = o.left ? Math.max(0, 1 - o.left / 1.2) : Math.min(1, (o.t - end) / F.tip);
        var go = o.t > F.load && o.t < end ? 0.012 * Math.sin(now * 31) : 0;
        put(o, o.car, r[0], r[1] + F.car, go); put(o, o.wagon, r[0], r[1], 0); put(o, o.tub, r[0], r[1], 0.68 + go);
        // Over towards the throw, hinged low on that side.
        o.tub.rotation.x += 0.75 * tip * tip; o.tub.position.y += 0.35 * tip * tip;
    };
})();
