/* The snowfield above Knife Edge and the avalanche a ball sets off in it
   (courses.js → `hole.avalanche`, physics.rideSnow). The field is one mesh
   laid over the slope; the slide is a drift of blocks and a cloud of powder
   that go down with the ball and lie at the bottom for a while after it. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics;
    var BLOCKS = 260, PUFFS = 64;

    function hash(a, b) { var n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); }
    function noise(x, y) {
        var i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
        f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
        return (hash(i, j) * (1 - f) + hash(i + 1, j) * f) * (1 - g) + (hash(i, j + 1) * (1 - f) + hash(i + 1, j + 1) * f) * g;
    }
    function puff() {
        var c = document.createElement('canvas'), x = (c.width = c.height = 64, c.getContext('2d')), i, g;
        for (i = 0; i < 16; i++) {
            var a = i * 2.4, r = 13 * Math.sqrt(hash(i, 1)), s = 10 + 9 * hash(i, 2), px = 32 + Math.cos(a) * r, py = 32 + Math.sin(a) * r;
            g = x.createRadialGradient(px, py, 0, px, py, s);
            g.addColorStop(0, 'rgba(255,255,255,0.3)'); g.addColorStop(1, 'rgba(255,255,255,0)');
            x.fillStyle = g; x.fillRect(0, 0, 64, 64);
        }
        return new THREE.CanvasTexture(c);
    }

    // Wind-packed snow: long soft ridges, a finer ripple over them, and sparkle.
    function packed() {
        var N = 256, c = document.createElement('canvas'), x = (c.width = c.height = N, c.getContext('2d')), im = x.createImageData(N, N), i, j, k, v;
        function wrap(u, w, fu, fw) {
            var a = u * fu, b = w * fw;
            return (noise(a, b) * (1 - u) + noise(a - fu, b) * u) * (1 - w) + (noise(a, b - fw) * (1 - u) + noise(a - fu, b - fw) * u) * w;
        }
        for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
            var u = i / N, w = j / N;
            v = 0.8 + 0.34 * (wrap(u, w, 3, 9) - 0.5) + 0.26 * (wrap(u, w, 7, 26) - 0.5) + 0.07 * (hash(i, j) - 0.5);
            k = (j * N + i) * 4; v = Math.max(0.4, Math.min(1, v));
            im.data[k] = 255 * (v - 0.07 * (1 - v)); im.data[k + 1] = 255 * v; im.data[k + 2] = 255 * Math.min(1, v + 0.3 * (1 - v)); im.data[k + 3] = 255;
        }
        x.putImageData(im, 0, 0);
        var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
        return t;
    }

    DW.addAvalanche = function (group, hole, q) {
        function ground(x, z) { var s = P.surfaceTop(hole, x, z); return s ? s.y : null; }
        // The field: rings out from the middle, ragged at the rim, with wind ridges across the fall.
        var N = 26, M = 110, pos = [], col = [], tuv = [], idx = [], i, j, k;
        for (i = 0; i <= N; i++) for (j = 0; j <= M; j++) {
            var a = (j % M) / M * 2 * Math.PI, u = i / N, ca = Math.cos(a), sa = Math.sin(a);
            var rag = P.snowRim(a) + 0.06 * (noise(ca * 7 + 20, sa * 7 + 20) - 0.5) + 0.025 * (noise(ca * 22 + 60, sa * 22 + 30) - 0.5);
            var x = q.x + ca * q.rx * u * rag, z = q.z + sa * q.rz * u * rag, y = ground(x, z);
            var wave = noise(x * 0.35 + z * 0.12, z * 1.1), thick = u > 0.999 ? -0.12 : 0.07 + 0.22 * Math.min(1, (1 - u) * 6) * (0.4 + wave);
            pos.push(x, (y === null ? 0 : y) + thick, z);
            var s = 0.66 + 0.14 * wave, b = 0.1 * (1 - wave);
            tuv.push(x * 0.14 + z * 0.05, z * 0.14);
            col.push(s - b * 0.8, s - b * 0.25, Math.min(1, s + 0.06));
        }
        for (i = 0; i < N; i++) for (j = 0; j < M; j++) { k = i * (M + 1) + j; idx.push(k, k + 1, k + M + 1, k + 1, k + M + 2, k + M + 1); }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        var field = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: packed(), vertexColors: true, emissive: 0x070b10, side: THREE.DoubleSide }));
        field.receiveShadow = true;
        group.add(field);

        // The height of the ground under the whole slide, once.
        var X0 = Math.min(q.tx, q.x - q.rx) - 8, Z0 = q.z - q.rz - 4, W = q.x + q.rx + 4 - X0, D = Math.max(q.tz, q.z + q.rz) + 8 - Z0, G = 44, hs = [];
        for (i = 0; i <= G; i++) for (j = 0; j <= G; j++) { k = ground(X0 + W * i / G, Z0 + D * j / G); hs.push(k === null ? -9 : k); }
        function high(x, z) {
            var a = Math.max(0, Math.min(G - 0.001, (x - X0) / W * G)), b = Math.max(0, Math.min(G - 0.001, (z - Z0) / D * G)), m = Math.floor(a), n = Math.floor(b);
            a -= m; b -= n;
            return (hs[m * (G + 1) + n] * (1 - a) + hs[(m + 1) * (G + 1) + n] * a) * (1 - b) + (hs[m * (G + 1) + n + 1] * (1 - a) + hs[(m + 1) * (G + 1) + n + 1] * a) * b;
        }
        // A clod of snow: lumpy, not cut.
        var rock = new THREE.SphereGeometry(1, 10, 8), rp = rock.attributes.position;
        for (i = 0; i < rp.count; i++) {
            var rx = rp.getX(i), ry = rp.getY(i), rz = rp.getZ(i), f = 0.62 + 0.4 * noise(rx * 1.6 + 5, ry * 1.6 + rz * 1.1 + 9) + 0.22 * noise(rx * 3.7 + rz * 2.9 + 20, ry * 3.9 + 30);
            rp.setXYZ(i, rx * f, ry * f * 0.8, rz * f);
        }
        rock.computeVertexNormals();
        var blocks = new THREE.InstancedMesh(rock, new THREE.MeshLambertMaterial({ color: 0xe4ebf4, emissive: 0x1c2634 }), BLOCKS);
        blocks.castShadow = blocks.receiveShadow = true; blocks.frustumCulled = false; blocks.visible = false; blocks.raycast = function () {};
        blocks.userData.moves = true;
        group.add(blocks);
        var tex = puff(), puffs = [];
        for (i = 0; i < PUFFS; i++) {
            var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, depthWrite: false, opacity: 0, rotation: hash(i, 9) * 6.3 }));
            sp.visible = false; sp.raycast = function () {}; sp.userData.moves = true;
            puffs.push(sp); group.add(sp);
        }
        R.avalanche = { q: q, high: high, blocks: blocks, puffs: puffs, run: null, clock: 0 };
    };

    var _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
    DW.stepAvalanche = function (world) {
        var A = R.avalanche, on = world.aboard, run = A.run, i, now = R.clock, dt = Math.max(0, Math.min(0.1, now - A.clock));
        A.clock = now;
        if (on && (!run || run.x !== on.x0 || run.z !== on.z0 || on.t < run.t)) run = A.run = { x: on.x0, z: on.z0, tx: on.tx, tz: on.tz, t: 0, after: 0, u: 0, at: null };
        if (!run) return;
        if (!run.at) {
            // Each block has a lane beside the ball's line and a place ahead of it or behind, and breaks out of the snow, not the grass.
            var ex = run.tx - run.x, ez = run.tz - run.z, E = Math.hypot(ex, ez) || 1; ex /= E; ez /= E;
            run.at = [];
            for (i = 0; i < BLOCKS; i++) {
                var sd = (i & 1 ? 1 : -1) * (0.5 + 5.2 * Math.pow(hash(i, 1), 1.2)), lg = -8 + 11 * hash(i, 2), n;
                for (n = 0; n < 14 && !P.onSnow(A.q, run.x + ex * lg - ez * sd, run.z + ez * lg + ex * sd); n++) { sd = -sd; if (n & 1) { sd *= 0.86; lg = lg * 0.72 - 0.5; } }
                // Clear of the ball, which has to be seen, and where no snow is there is no block.
                run.at.push([sd, lg, n === 14 || Math.abs(sd) < 0.8 ? 0 : 1]);
            }
        }
        if (on) { run.t = on.t; run.u = P.snowRun(A.q, on); } else run.after += dt;
        var gone = run.after > 7;
        A.blocks.visible = !gone;
        var dx = run.tx - run.x, dz = run.tz - run.z, L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
        var melt = 1 - Math.max(0, Math.min(1, (run.after - 4.5) / 2.5)), wake = Math.min(1, run.t / 0.5), cam = R.camera.position;
        for (i = 0; i < BLOCKS; i++) {
            var side = run.at[i][0], lag = run.at[i][1], size = (0.07 + 0.3 * Math.pow(hash(i, 3), 2.6)) * run.at[i][2] * Math.min(1, 0.35 + 0.3 * Math.abs(run.at[i][0]));
            var s = run.u * L + lag + Math.min(3, run.after * 5) * (0.3 + hash(i, 4)) * Math.exp(-run.after * 0.2);
            s = Math.min(s, L + 1.8 - 5 * hash(i, 5));
            side *= 1 + 0.35 * run.u;
            var x = run.x + dx * s - dz * side, z = run.z + dz * s + dx * side, roll = s * 0.32 / (size + 0.02), hop = run.after ? 0 : Math.abs(Math.sin(s * 1.7 + i)) * 0.5 * Math.min(1, run.u * 5) * hash(i, 6);
            _e.set(roll * dz + i, i * 1.7, -roll * dx); _q.setFromEuler(_e);
            _p.set(x, A.high(x, z) + size * 0.45 + hop, z);
            _s.setScalar(size * wake * melt + 1e-4);
            A.blocks.setMatrixAt(i, _m.compose(_p, _q, _s));
        }
        A.blocks.instanceMatrix.needsUpdate = true;
        for (i = 0; i < PUFFS; i++) {
            var sp = A.puffs[i], w = (i & 1 ? 1 : -1) * (1.7 + 4.4 * hash(i, 11)), back = -1.5 + 9 * hash(i, 12);
            // Powder hangs where it was thrown up: each puff lives a second and a half and starts again beside the ball.
            var life = 1.5, ph = (run.t + run.after) / life + hash(i, 13), age = ph % 1, born = run.t + run.after - age * life;
            var bu = P.snowRunAt(A.q, L, Math.max(0, Math.min(run.t, born))), d = bu * L - back * 0.5, size2 = 1.1 + 4.2 * Math.sqrt(age) * (0.6 + 0.6 * hash(i, 14));
            var px = run.x + dx * d - dz * w, pz = run.z + dz * d + dx * w, py = A.high(px, pz) + size2 * 0.28 + 1.1 * age;
            var near = Math.hypot(px - cam.x, py - cam.y, pz - cam.z);
            var op = born < 0.4 || born > run.t + 0.2 ? 0 : 0.8 * Math.min(1, age * 7) * (1 - age) * Math.max(0, Math.min(1, (near - 3) / 4));
            sp.visible = op > 0.01;
            sp.position.set(px, py, pz); sp.scale.set(size2, size2 * 0.85, 1); sp.material.opacity = op;
        }
        if (gone) A.run = null;
    };
})();
