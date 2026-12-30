/* The standing stones on The Whins (courses.js → henge): weathered slabs, some
   carrying a lintel, with spirals cut in them that glow while the rift between
   them is open (render-machines.js draws the rift itself). The stones are one
   mesh, the carvings another, and a shaft of light stands on the rift. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R;

    function hash(a, b) { var n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); }
    function noise(x, y) {
        var i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
        f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
        return (hash(i, j) * (1 - f) + hash(i + 1, j) * f) * (1 - g) + (hash(i, j + 1) * (1 - f) + hash(i + 1, j + 1) * f) * g;
    }
    function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
    function rgb(h) { var c = DW.lin(h); return [c.r, c.g, c.b]; }

    // Speckled granite with weather streaks down it and a few cracks.
    function granite() {
        var N = 256, c = document.createElement('canvas'), x = (c.width = c.height = N, c.getContext('2d')), im = x.createImageData(N, N), i, j, k, v;
        function wrap(u, w, fu, fw) {
            var a = u * fu, b = w * fw;
            return (noise(a, b) * (1 - u) + noise(a - fu, b) * u) * (1 - w) + (noise(a, b - fw) * (1 - u) + noise(a - fu, b - fw) * u) * w;
        }
        for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
            var u = i / N, w = j / N, r = Math.abs(wrap(u, w, 5, 4) * 2 - 1), q = Math.abs(wrap(w, u, 7, 6) * 2 - 1);
            v = 0.74 + 0.4 * (wrap(u, w, 9, 3) - 0.5) + 0.34 * (wrap(u, w, 40, 34) - 0.5) + 0.2 * (hash(i, j) - 0.5);
            if (r < 0.035) v -= 0.34 * (1 - r / 0.035);
            if (q < 0.025) v -= 0.22 * (1 - q / 0.025);
            v = Math.max(0.15, Math.min(1, v)) * 255; k = (j * N + i) * 4;
            im.data[k] = v; im.data[k + 1] = v * 0.985; im.data[k + 2] = v * 0.95; im.data[k + 3] = 255;
        }
        x.putImageData(im, 0, 0);
        var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
        return t;
    }
    // Three spirals that run into each other, over a row of rings: white on clear.
    function carving() {
        var c = document.createElement('canvas'), x = (c.width = 128, c.height = 256, c.getContext('2d')), k, i;
        x.strokeStyle = '#fff'; x.lineCap = 'round';
        function draw(w, al) {
            x.lineWidth = w; x.globalAlpha = al;
            [[64, 52, 0], [36, 100, 2.1], [92, 100, 4.2]].forEach(function (q) {
                x.beginPath();
                for (i = 0; i <= 90; i++) { var a = q[2] + i / 90 * 15.5, r = 2 + 24 * i / 90; x[i ? 'lineTo' : 'moveTo'](q[0] + Math.cos(a) * r, q[1] + Math.sin(a) * r); }
                x.stroke();
            });
            for (k = 0; k < 3; k++) { x.beginPath(); x.arc(64, 156 + k * 32, 9, 0, 6.3); x.stroke(); }
        }
        draw(9, 0.16); draw(5, 0.3); draw(2.2, 1);
        return new THREE.CanvasTexture(c);
    }

    function Heap() { this.p = []; this.c = []; this.i = []; this.t = []; }
    Heap.prototype.geometry = function () {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        if (this.c.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
        g.setIndex(this.i); g.computeVertexNormals();
        return g;
    };
    /* One slab: rings of points up its length, a rounded box in section. `lie`
       turns the length along the ground for a lintel. */
    function slab(H, o, seed, col, lie) {
        var N = lie ? 14 : 18, M = 28, base = H.p.length / 3, c = Math.cos(o.yaw), s = Math.sin(o.yaw), i, j;
        var lean = lie ? 0 : (hash(seed, 7) - 0.5) * 0.12, slope = lie ? 0 : (hash(seed, 8) - 0.5) * 0.4;
        for (i = 0; i <= N; i++) for (j = 0; j <= M; j++) {
            var u = i / N, a = j / M * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), cl = j === M ? 0 : j;
            var e = 0.42, px = Math.pow(Math.abs(ca), e) * (ca < 0 ? -1 : 1), pz = Math.pow(Math.abs(sa), e) * (sa < 0 ? -1 : 1);
            var end = lie ? Math.min(1, Math.min(u, 1 - u) * 9 + 0.72) : u > 0.9 ? 1 - Math.pow((u - 0.9) / 0.1, 2) * 0.42 : 1;
            var cap = (i === N || (lie && i === 0)) ? 0 : 1;
            var bump = 0.2 * (noise(u * o.len * 1.1 + seed * 9, cl * 0.45 + seed) - 0.5) + 0.09 * (noise(u * o.len * 4 + seed, cl * 1.3) - 0.5);
            var tap = lie ? 1 : 1.1 - 0.22 * u - 0.1 * hash(seed, 3) * u;
            var X = px * (o.w / 2 * tap * end + bump) * cap, Z = pz * (o.d / 2 * tap * end + bump * 0.8) * cap;
            var Y = u * o.len + (lie ? 0 : slope * px * o.w * 0.5 * Math.max(0, u - 0.6) * 2.5 + lean * 0);
            var x, y, z;
            if (lie) { x = Y - o.len / 2; y = o.y + o.w / 2 + Z * o.w / o.d; z = X * o.d / o.w; }
            else { x = X + lean * Y; y = o.y - 0.5 + Y; z = Z; }
            H.p.push(o.x + c * x + s * z, y, o.z - s * x + c * z);
            var up = lie ? Math.max(0, pz) : Math.max(0, u * 1.7 - 1), wet = lie ? 0 : Math.max(0, 1 - u * 5);
            var L = noise(cl * 0.7 + seed * 5, u * 7), k = mix(col.dark, col.stone, 0.35 + 0.65 * noise(u * 5 + seed, cl * 0.5));
            k = mix(k, L > 0.62 ? col.lichen : col.gold, Math.max(0, Math.min(0.85, (L > 0.62 ? L - 0.62 : 0.3 - L) * 4)));
            k = mix(k, col.moss, Math.min(0.8, wet + 0.5 * up * noise(cl, u * 9 + seed)));
            H.c.push(k[0], k[1], k[2]);
            H.t.push(j / M * 2 + seed * 0.37, u * o.len * 0.5 + seed * 0.21);
        }
        for (i = 0; i < N; i++) for (j = 0; j < M; j++) {
            var q = base + i * (M + 1) + j;
            if (lie) H.i.push(q, q + 1, q + M + 1, q + 1, q + M + 2, q + M + 1);
            else H.i.push(q, q + M + 1, q + 1, q + 1, q + M + 1, q + M + 2);
        }
    }

    DW.graniteMap = granite;
    DW.addHenge = function (group, q) {
        var col = { stone: rgb(0xc9c6ba), dark: rgb(0x8d8b84), lichen: rgb(0xe4e3c6), gold: rgb(0xc9a75a), moss: rgb(0x6d8a45) };
        var H = new Heap(), G = new Heap();
        q.stones.forEach(function (S, i) {
            var c = Math.cos(S.a), s = Math.sin(S.a);
            slab(H, { x: S.x, y: S.y, z: S.z, yaw: S.a, w: S.w, d: S.d, len: S.h + 0.5 }, i + q.x, col);
            // Cut into both faces, so the ring shows them to the tee as well as to the rift.
            [-1, 1].forEach(function (f) {
                var o = G.p.length / 3, w = Math.min(S.w * 0.36, S.h * 0.125), y0 = S.y + S.h * 0.3, h = w * 4, z = f * (S.d / 2 + 0.07);
                [[-w, 0], [w, 0], [w, h], [-w, h]].forEach(function (v, k) {
                    G.p.push(S.x + c * v[0] + s * z, y0 + v[1], S.z - s * v[0] + c * z);
                    G.t.push(k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0);
                });
                G.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
            });
        });
        q.tops.forEach(function (T, i) { slab(H, { x: T.x, y: T.y, z: T.z, yaw: T.yaw, w: T.h, d: T.d, len: T.L }, 40 + i, col, true); });
        var stone = new THREE.Mesh(H.geometry(), new THREE.MeshLambertMaterial({ map: granite(), vertexColors: true, side: THREE.DoubleSide }));
        stone.castShadow = stone.receiveShadow = true;
        group.add(stone);
        var glow = new THREE.MeshBasicMaterial({ map: carving(), color: 0xb78bff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
        var cut = new THREE.Mesh(G.geometry(), glow);
        cut.raycast = function () {};
        group.add(cut);
        var H2 = R.henge || (R.henge = { glow: [], shaft: null, at: null });
        H2.glow.push(glow);
        if (!q.r) return;
        // The light standing on the rift, thinning as it goes up.
        var shaft = new THREE.Mesh(new THREE.CylinderGeometry(q.r * 1.5, q.r * 0.8, 9, 28, 1, true), new THREE.ShaderMaterial({
            uniforms: { t: { value: 0 }, k: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
            vertexShader: 'varying vec2 u; varying float e; void main(){ u = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); e = abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }',
            fragmentShader: 'uniform float t, k; varying vec2 u; varying float e; void main(){ float s = 0.6 + 0.4 * sin(u.x * 37.7 + sin(u.y * 9.0 - t * 1.7) * 1.4); float a = pow(1.0 - u.y, 1.8) * e * e * s * (0.55 + 0.45 * sin(u.y * 22.0 - t * 4.0)); gl_FragColor = vec4(vec3(0.5, 0.26, 1.0) * a * 0.75 * k, 1.0); }'
        }));
        shaft.position.set(q.x, q.y + 4.5, q.z);
        shaft.raycast = function () {};
        shaft.userData.moves = true;
        group.add(shaft);
        H2.shaft = shaft.material.uniforms;
    };
    DW.stepHenge = function (world) {
        var q = R.henge, t = world.time, busy = world.warping ? 1 : 0, k = 0.62 + 0.2 * Math.sin(t * 1.6) + 0.7 * busy;
        q.glow.forEach(function (m) { m.color.setRGB(0.72 * k, 0.5 * k, 1.05 * k); });
        if (q.shaft) { q.shaft.t.value = t; q.shaft.k.value = 1 + 1.4 * busy; }
    };
})();
