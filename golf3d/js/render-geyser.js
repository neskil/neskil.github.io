/* The hot geyser on the island in Hakone's lake (courses.js → Caldera
   Crossing, `hole.geyser.hot`; the throw is physics.blowBall): a spring in
   rings of colour, a boil that grows over the last `warn` seconds, and a
   column of water with steam off it. Everything is read off the world's
   clock, the one the ball is thrown by, so nothing here keeps a state. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics;

    var SPRAY = 340, BOIL = 90, STEAM = 46, WISPS = 9, G = 13, TALL = 15.5, RUN = 1.9;

    function cell(i, j) { var n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return n - Math.floor(n); }
    function noise(x, y) {
        var i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
        f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
        return (cell(i, j) * (1 - f) + cell(i + 1, j) * f) * (1 - g) + (cell(i, j + 1) * (1 - f) + cell(i + 1, j + 1) * f) * g;
    }
    function rnd(k) { var s = Math.sin(k * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); }

    /* Turquoise in the deep, then the yellow, orange and rust that grow
       where hot water cools, running out over pale crust in tongues. */
    function poolMap() {
        var N = 512, c = document.createElement('canvas'), x = c.getContext('2d'), im, i, j, k;
        c.width = c.height = N;
        im = x.createImageData(N, N);
        var stops = [[0, 10, 74, 112, 1], [0.2, 22, 128, 160, 1], [0.36, 84, 190, 188, 1], [0.44, 176, 208, 150, 1], [0.5, 226, 190, 74, 1],
            [0.6, 208, 122, 40, 1], [0.7, 150, 78, 42, 0.95], [0.82, 196, 176, 148, 0.85], [1, 190, 178, 156, 0]];
        for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
            var u = (i + 0.5) / N * 2 - 1, v = (j + 0.5) / N * 2 - 1, r = Math.sqrt(u * u + v * v), a = Math.atan2(v, u);
            // Bays in the rings, finer and finer, and thin runnels only in the crust outside them.
            var w = 0.26 * (noise(u * 2.6 + 9, v * 2.6 + 4) - 0.5) + 0.13 * (noise(u * 6 + 3, v * 6) - 0.5) + 0.07 * (noise(u * 14, v * 14 + 7) - 0.5) + 0.035 * (noise(u * 34, v * 34) - 0.5);
            w += 0.05 * (noise(Math.cos(a) * 9 + 20, Math.sin(a) * 9 + 20) - 0.5) * Math.max(0, r - 0.4) * 4;
            var q = r + w * Math.min(1, r * 2), g = 0.86 + 0.18 * noise(u * 46, v * 46) + 0.1 * noise(u * 9 + 5, v * 9);
            for (k = 1; k < stops.length - 1 && stops[k][0] < q; k++);
            var A = stops[k - 1], B = stops[k], t = Math.max(0, Math.min(1, (q - A[0]) / (B[0] - A[0]))), o = (j * N + i) * 4, m;
            for (m = 0; m < 3; m++) im.data[o + m] = (A[m + 1] + (B[m + 1] - A[m + 1]) * t) * g;
            im.data[o + 3] = 255 * (A[4] + (B[4] - A[4]) * t) * Math.max(0, Math.min(1, (1 - r) * 12));
        }
        x.putImageData(im, 0, 0);
        var tex = new THREE.CanvasTexture(c);
        tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
        return tex;
    }
    function puffMap() {
        var c = document.createElement('canvas'), x = c.getContext('2d'), i;
        c.width = c.height = 64;
        for (i = 0; i < 16; i++) {
            var a = rnd(i) * 6.28, q = rnd(i + 40) * 13, X = 32 + Math.cos(a) * q, Y = 32 + Math.sin(a) * q, r = 9 + rnd(i + 80) * 8;
            var gr = x.createRadialGradient(X, Y, 0, X, Y, r);
            gr.addColorStop(0, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
            x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
        }
        return new THREE.CanvasTexture(c);
    }
    // A disc laid on the basin, over the turf's blades.
    function laid(hole, x, z, r, lift) {
        var RINGS = 14, SEG = 56, pos = [], uv = [], idx = [], i, j, a, q, s, o;
        for (i = 0; i <= RINGS; i++) for (j = 0; j <= SEG; j++) {
            a = j / SEG * Math.PI * 2; q = r * i / RINGS;
            s = P.surfaceTop(hole, x + Math.cos(a) * q, z + Math.sin(a) * q);
            pos.push(x + Math.cos(a) * q, (s ? s.y : 0) + (DW.SHELL_HEIGHT[s && s.pad.kind] || 0) + lift, z + Math.sin(a) * q);
            uv.push(0.5 + Math.cos(a) * i / RINGS / 2, 0.5 + Math.sin(a) * i / RINGS / 2);
            if (i && j) { o = i * (SEG + 1) + j; idx.push(o, o - 1, o - SEG - 2, o, o - SEG - 2, o - SEG - 1); }
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        return g;
    }
    DW.addHotGeyser = function (group, hole) {
        var q = hole.geyser, y = P.surfaceTop(hole, q.cx, q.cz).y, m, tex = puffMap();
        m = new THREE.Mesh(laid(hole, q.cx, q.cz, 4.0, 0.01), new THREE.MeshPhongMaterial({
            map: poolMap(), transparent: true, depthWrite: false, specular: 0x9fb4bc, shininess: 70 }));
        m.renderOrder = 1; m.receiveShadow = true;
        group.add(m);
        function cloud(n, opacity, order) {
            var c = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
                map: tex, color: 0xf6f8f8, transparent: true, opacity: opacity, depthWrite: false }), n);
            c.frustumCulled = false; c.renderOrder = order; c.userData.moves = true;
            c.raycast = function () {};
            group.add(c);
            return c;
        }
        R.geyser = { hot: true, q: q, y: y, steam: cloud(STEAM + WISPS, 0.3, 3), spray: cloud(SPRAY + BOIL, 0.62, 4) };
        // Water in the sun and in its own shade, so that the column has a round.
        var i, a, k, c = new THREE.Color();
        for (i = 0; i < SPRAY + BOIL; i++) {
            a = rnd(i) * 6.283; k = i < SPRAY ? 0.72 + 0.17 * Math.cos(a - 2.4) + 0.14 * rnd(i + 2100) : 0.95;
            R.geyser.spray.setColorAt(i, c.setRGB(k * 0.93, k * 0.985, k * 1.03));
        }
        for (i = 0; i < STEAM + WISPS; i++) { k = 0.8 + 0.2 * rnd(i + 2600); R.geyser.steam.setColorAt(i, c.setRGB(k * 0.97, k, k * 1.02)); }
        DW.stepHotGeyser({ time: 0 });
    };
    var _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion();
    DW.stepHotGeyser = function (world) {
        var S = R.geyser, q = S.q, t = world.time, i, u, y, k, a, e, on;
        var in0 = t - Math.floor(t / q.every) * q.every, since = in0 - (q.every - q.blow);
        if (since < 0) since += t > q.every - q.blow ? q.every : 99;      // since the last eruption began
        var turn = R.camera ? R.camera.quaternion : _q;
        function put(mesh, i, x, y, z, w, h) {
            _p.set(x, y, z); _s.set(w, h, 1);
            _m.compose(_p, turn, _s);
            mesh.setMatrixAt(i, _m);
        }
        // The column: drops thrown one after another, each on its own arc, the later ones lower.
        for (i = 0; i < SPRAY; i++) {
            e = RUN * i / SPRAY; u = since - e; a = rnd(i) * 6.283;
            k = TALL * (1 - 0.55 * Math.pow(e / RUN, 1.6)) * (0.42 + 0.58 * Math.sqrt(rnd(i + 500)));
            y = k * u - G / 2 * u * u;
            on = u > 0 && y > -0.3 ? Math.min(1, u * 9) : 0;
            e = 0.05 + (0.15 + 0.85 * rnd(i + 900)) * 0.42 * u;
            k = on * (0.16 + 0.34 * rnd(i + 1300)) * (0.8 + 0.75 * u);
            put(S.spray, i, q.cx + Math.cos(a) * e + 0.12 * u * u, S.y + y, q.cz + Math.sin(a) * e, k, k * 2.3);
        }
        // The boil that tells of it: spurts that get higher as it nears.
        for (i = 0; i < BOIL; i++) {
            e = q.every - q.blow - q.warn * (1 - i / BOIL); u = in0 - e; a = rnd(i + 60) * 6.283;
            k = (0.9 + 3.4 * Math.pow(i / BOIL, 1.5)) * (0.6 + 0.4 * rnd(i + 200));
            y = k * u - G / 2 * u * u;
            on = u > 0 && y > -0.05 ? 1 : 0;
            e = rnd(i + 300) * 0.5 + 0.35 * u;
            k = on * (0.09 + 0.14 * rnd(i + 400));
            put(S.spray, SPRAY + i, q.cx + Math.cos(a) * e, S.y + y + 0.05, q.cz + Math.sin(a) * e, k, k * 1.8);
        }
        // Steam off the column, going away on the wind.
        for (i = 0; i < STEAM; i++) {
            e = 0.15 + 2.5 * i / STEAM; u = (since - e) / (3 + 0.9 * rnd(i + 700));
            if (u <= 0 || u >= 1) { put(S.steam, i, q.cx, S.y - 9, q.cz, 0, 0); continue; }
            y = 1 + 6.6 * rnd(i + 800) * (1 - 0.4 * e / 2.65);
            k = (1.1 + 3.2 * Math.sqrt(u)) * Math.min(1, u * 6, (1 - u) * 2.2);
            put(S.steam, i, q.cx + (rnd(i + 850) - 0.5) * 0.9 + 4.2 * u * u + 0.7 * u, S.y + y + 1.5 * u, q.cz + (rnd(i + 870) - 0.5) * 0.9 + u, k, k);
        }
        // And what always lies over the spring.
        for (i = 0; i < WISPS; i++) {
            u = t / 7 + i / WISPS; u -= Math.floor(u);
            k = (0.9 + 1.5 * u) * Math.sin(Math.PI * u);
            put(S.steam, STEAM + i, q.cx + Math.sin(i * 2.4) * 1.1 + u * 1.1, S.y + 0.35 + u * 1.7, q.cz + Math.cos(i * 1.7) * 1.1, k, k);
        }
        S.spray.instanceMatrix.needsUpdate = true;
        S.steam.instanceMatrix.needsUpdate = true;
    };
})();
