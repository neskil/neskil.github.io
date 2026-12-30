/* The whirlwind on The Punchbowl (courses.js → `hole.whirl`; where it is and
   how wide comes from physics.whirlAt and whirlWide, the sum the ball goes
   round by). Two skins of blown sand that turn at different speeds and lean
   after their foot, a skirt of dust, and bits of the links going round. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics;
    var ROWS = 18, SEG = 22, HIGH = 14.5, BITS = 46, DUST = 22;

    function rnd(k) { var s = Math.sin(k * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); }
    // Streaks that climb as they go round, thin at the top and thick at the foot. The way round repeats.
    function streaks(seed) {
        var c = document.createElement('canvas'), x = (c.width = 256, c.height = 256, c.getContext('2d')), i, k, t;
        for (i = 0; i < 150; i++) {
            var y = 256 * rnd(i + seed), X = 256 * rnd(i + seed + 200), L = 50 + 150 * rnd(i + seed + 400), w = 1.5 + 9 * Math.pow(rnd(i + seed + 600), 2), v = 150 + 90 * rnd(i + seed + 800);
            x.strokeStyle = 'rgba(' + [v + 14, v, v - 26].map(Math.round).join() + ',' + (0.1 + 0.3 * rnd(i + seed + 900)) + ')'; x.lineWidth = w; x.lineCap = 'round';
            for (k = -1; k < 2; k++) for (t = -1; t < 2; t++) { x.beginPath(); x.moveTo(X + k * 256, y + t * 256); x.quadraticCurveTo(X + k * 256 + L / 2, y + t * 256 - 10, X + k * 256 + L, y + t * 256 - 26); x.stroke(); }
        }
        t = new THREE.CanvasTexture(c);
        t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping;
        return t;
    }
    function skin(map, tint, opacity) {
        var g = new THREE.BufferGeometry(), n = (ROWS + 1) * (SEG + 1), uv = [], col = [], idx = [], i, k, u, o;
        for (k = 0; k <= ROWS; k++) for (i = 0; i <= SEG; i++) {
            u = k / ROWS;
            uv.push(i / SEG * 2, u * 2.2);
            // Fades in from the ground and away into the air.
            o = Math.min(1, u * 9) * (1 - Math.pow(u, 2.2));
            col.push(1, 1, 1, o);
            if (i && k) { o = k * (SEG + 1) + i; idx.push(o, o - 1, o - SEG - 2, o, o - SEG - 2, o - SEG - 1); }
        }
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
        g.setIndex(idx);
        var m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: map, color: tint, transparent: true, opacity: opacity, vertexColors: true, fog: false, depthWrite: false, side: THREE.DoubleSide }));
        m.frustumCulled = false; m.renderOrder = 4; m.userData.moves = true; m.raycast = function () {};
        return m;
    }
    DW.addWhirl = function (group, q) {
        var S = { q: q }, i, c = new THREE.Color();
        S.inner = skin(streaks(1), 0xc9b88f, 1); S.outer = skin(streaks(77), 0xe6dcc0, 0.85);
        S.bits = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.075), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), BITS);
        for (i = 0; i < BITS; i++) S.bits.setColorAt(i, c.set([0x5d7a34, 0xe0b52a, 0x8a6c3c, 0x6f8c40, 0xcdb27a][i % 5]));
        S.dust = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: DW.puffMap(), color: 0xdcd3bd, transparent: true, opacity: 0.42, depthWrite: false }), DUST);
        [S.bits, S.dust].forEach(function (m) { m.frustumCulled = false; m.userData.moves = true; m.raycast = function () {}; });
        S.dust.renderOrder = 4;
        group.add(S.inner, S.outer, S.bits, S.dust);
        R.whirl = S;
        DW.stepWhirl({ time: 0 });
    };
    var _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();
    DW.stepWhirl = function (world) {
        var S = R.whirl, q = S.q, t = world.time, now = performance.now() / 1000, k, i, a, h, r, at = [];
        // The top trails where the foot was, and snakes.
        for (k = 0; k <= ROWS; k++) {
            h = k / ROWS * HIGH; a = P.whirlAt(q, t - 0.07 * h);
            at.push([a[0] + 0.05 * h * Math.sin(now * 1.3 + h * 0.5), a[1] + 0.05 * h * Math.cos(now * 1.1 + h * 0.45)]);
        }
        function line(h) { var u = Math.max(0, Math.min(ROWS - 0.001, h / HIGH * ROWS)), f = Math.floor(u); u -= f; return [at[f][0] + (at[f + 1][0] - at[f][0]) * u, at[f][1] + (at[f + 1][1] - at[f][1]) * u]; }
        [[S.inner, 0.72, 2.3], [S.outer, 1.08, 1.5]].forEach(function (L) {
            var p = L[0].geometry.attributes.position, n = 0;
            for (k = 0; k <= ROWS; k++) {
                h = k / ROWS * HIGH;
                for (i = 0; i <= SEG; i++) {
                    a = i / SEG * 2 * Math.PI;
                    r = P.whirlWide(h) * L[1] * (1 + 0.09 * Math.sin(a * 3 + h * 1.4 - now * 6) + 0.06 * Math.sin(a * 2 - h * 2.1 + now * 4));
                    p.setXYZ(n++, at[k][0] + Math.cos(a) * r, q.y + h, at[k][1] + Math.sin(a) * r);
                }
            }
            p.needsUpdate = true;
            L[0].material.map.offset.set(-(now * L[2] * 0.6) % 1, -(now * 0.35) % 1);
        });
        for (i = 0; i < BITS; i++) {
            h = ((rnd(i) + now * (0.09 + 0.07 * rnd(i + 90))) % 1); a = rnd(i + 30) * 6.28 + now * (7 - 3.5 * h); 
            k = line(h * HIGH * 0.9); r = P.whirlWide(h * HIGH * 0.9) * (1.05 + 0.5 * rnd(i + 60));
            _p.set(k[0] + Math.cos(a) * r, q.y + 0.2 + h * HIGH * 0.9, k[1] + Math.sin(a) * r);
            _q.setFromEuler(_e.set(now * 5 + i, now * 3 + i * 2, 0)); _s.set(1, 0.5, 1.6).multiplyScalar(0.6 + rnd(i + 120));
            _m.compose(_p, _q, _s); S.bits.setMatrixAt(i, _m);
        }
        S.bits.instanceMatrix.needsUpdate = true;
        _q.copy(R.camera ? R.camera.quaternion : _q.identity());
        for (i = 0; i < DUST; i++) {
            h = (rnd(i + 7) + now * 0.5) % 1; a = rnd(i + 17) * 6.28 + now * 3.2; k = at[0]; r = 0.5 + 1.9 * h;
            _p.set(k[0] + Math.cos(a) * r, q.y + 0.25 + 0.75 * h, k[1] + Math.sin(a) * r);
            _m.compose(_p, _q, _s.setScalar((0.7 + 1.5 * h) * Math.min(1, (1 - h) * 4) + 0.001)); S.dust.setMatrixAt(i, _m);
        }
        S.dust.instanceMatrix.needsUpdate = true;
    };
})();
