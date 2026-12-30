/* Crimson Bridge (hakone 3): the dragon of the gorge (`hole.ryu`, physics.js
   → ryuTrack) and the red bridge (`hole.redBridge`). The dragon is one line:
   its body lies along the track behind its head wherever the head has got to,
   so coiled in the pool and flying round the crag are the same skin. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics;
    var LONG = 17.5, N = 84, M = 12, GAP = LONG / N;

    function hash(a, b) { var n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); }
    // Parts in one mesh, each in a colour of its own.
    function Bag() {
        var pos = [], nor = [], col = [], idx = [], v = new THREE.Vector3(), nm = new THREE.Matrix3();
        return {
            add: function (g, color, m) {
                var i, n = pos.length / 3, p = g.attributes, c = DW.lin(color);
                if (m) nm.getNormalMatrix(m);
                for (i = 0; i < p.position.count; i++) {
                    v.fromBufferAttribute(p.position, i); if (m) v.applyMatrix4(m); pos.push(v.x, v.y, v.z);
                    v.fromBufferAttribute(p.normal, i); if (m) v.applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z);
                    col.push(c.r, c.g, c.b);
                }
                if (g.index) for (i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + n); else for (i = 0; i < p.position.count; i++) idx.push(n + i);
            },
            geometry: function () {
                var g = new THREE.BufferGeometry();
                g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
                g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
                g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
                g.setIndex(idx);
                return g;
            }
        };
    }
    function at(x, y, z, rx, ry, rz, sx, sy, sz) {
        return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)),
            new THREE.Vector3(sx || 1, sy === undefined ? sx || 1 : sy, sz === undefined ? sx || 1 : sz));
    }
    // A tapering limb through points.
    function limb(bag, pts, r0, r1, color, n, m) {
        var c = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
        n = n || 10; m = m || 7;
        var g = new THREE.TubeGeometry(c, n, 1, m, false), p = g.attributes.position, i, j, k, o = new THREE.Vector3(), v = new THREE.Vector3();
        for (i = 0; i <= n; i++) {
            c.getPointAt(i / n, o);
            for (j = 0; j <= m; j++) { k = i * (m + 1) + j; v.fromBufferAttribute(p, k).sub(o).multiplyScalar(r0 + (r1 - r0) * i / n).add(o); p.setXYZ(k, v.x, v.y, v.z); }
        }
        bag.add(g, color);
    }

    /* ── the dragon ─────────────────────────────────────────────────────── */
    // How thick it is, `u` from the head to the tip of the tail.
    function girth(u) { return 0.36 + 0.24 * Math.sin(Math.PI * Math.min(1, u * 1.6 + 0.08)) - 0.3 * Math.max(0, u - 0.45) / 0.55 * 1.05; }
    /* The hide: scales with a pale edge on the back, plates along the belly
       (the middle of the picture), and the mane's red to gold at the end. */
    function hide() {
        var c = document.createElement('canvas'), x, i, j, k;
        c.width = 256; c.height = 64; x = c.getContext('2d');
        x.fillStyle = '#0f5f4c'; x.fillRect(0, 0, 232, 64);
        for (j = -1; j < 5; j++) for (i = -1; i < 17; i++) {
            var cx = i * 14.5 + (j & 1 ? 7.25 : 0), cy = j * 16, h = hash(i + 3, (j + 4) % 4);
            var g = x.createRadialGradient(cx, cy, 1, cx, cy + 2, 13);
            g.addColorStop(0, h > 0.8 ? '#1f8a6b' : '#17745b'); g.addColorStop(0.72, '#0e5443'); g.addColorStop(0.84, '#c9b25c'); g.addColorStop(1, '#0a3d33');
            x.fillStyle = g; x.beginPath(); x.arc(cx, cy, 10.5, 0, Math.PI * 2); x.fill();
        }
        for (k = 0; k < 4; k++) {
            var b = x.createLinearGradient(0, k * 16, 0, k * 16 + 16);
            b.addColorStop(0, '#f0dc9a'); b.addColorStop(0.75, '#d9b45e'); b.addColorStop(1, '#8a6428');
            x.fillStyle = b; x.fillRect(84, k * 16, 64, 16);
        }
        b = x.createLinearGradient(234, 0, 256, 0);
        b.addColorStop(0, '#8f1f16'); b.addColorStop(0.5, '#d8452a'); b.addColorStop(1, '#ffcf5a');
        x.fillStyle = b; x.fillRect(232, 0, 24, 64);
        var t = new THREE.CanvasTexture(c);
        t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
        if (R.renderer && R.renderer.outputEncoding !== undefined) t.encoding = THREE.sRGBEncoding;
        return t;
    }
    function skin() {
        var g = new THREE.BufferGeometry(), i, j, k, uv = [], idx = [], rows = (N + 1) * (M + 1);
        for (i = 0; i <= N; i++) for (j = 0; j <= M; j++) uv.push(j / M * 0.9, i * 0.25);
        for (i = 0; i < N; i++) for (j = 0; j < M; j++) { k = i * (M + 1) + j; idx.push(k, k + M + 1, k + 1, k + 1, k + M + 1, k + M + 2); }
        // The mane down the back: a flame to each second ring.
        for (i = 0; i < N; i += 2) { k = rows + i / 2 * 3; uv.push(0.925, 0.1, 0.925, 0.4, 0.99, 0.25); idx.push(k, k + 1, k + 2); }
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(uv.length / 2 * 3), 3));
        g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(uv.length / 2 * 3), 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.attributes.position.usage = g.attributes.normal.usage = THREE.DynamicDrawUsage;
        return g;
    }
    // The head looks along +z with its throat at the origin.
    function head() {
        var b = new Bag(), S = new THREE.SphereGeometry(1, 12, 9), O = new THREE.SphereGeometry(1, 8, 6), C = new THREE.ConeGeometry(1, 1, 7), i, a;
        var JADE = 0x1b7a60, DARK = 0x0f5241, GOLD = 0xe0b855, RED = 0xd8452a, CREAM = 0xf2e6c0;
        b.add(S, JADE, at(0, 0.1, 0.12, 0, 0, 0, 0.44, 0.4, 0.56));
        b.add(S, JADE, at(0, 0.09, 0.72, 0.1, 0, 0, 0.31, 0.2, 0.52));           // muzzle
        b.add(S, JADE, at(0, 0.17, 1.12, 0, 0, 0, 0.25, 0.17, 0.18));            // nose
        b.add(S, GOLD, at(0, -0.17, 0.5, 0.34, 0, 0, 0.27, 0.09, 0.56));         // lower jaw, open
        b.add(S, 0x7a1a18, at(0, -0.06, 0.56, 0.2, 0, 0, 0.23, 0.08, 0.46));     // the mouth
        [-1, 1].forEach(function (s) {
            b.add(O, DARK, at(s * 0.13, 0.28, 1.17, 0, 0, 0, 0.075, 0.06, 0.09));
            b.add(O, 0xffe27a, at(s * 0.3, 0.3, 0.42, 0, 0, 0, 0.115));
            b.add(O, 0x14100a, at(s * 0.345, 0.315, 0.485, 0, 0, 0, 0.05, 0.08, 0.05));
            b.add(O, GOLD, at(s * 0.29, 0.42, 0.4, 0.25, 0, -s * 0.35, 0.17, 0.06, 0.24));    // brow
            for (i = 0; i < 4; i++) b.add(C, CREAM, at(s * (0.2 - i * 0.012), -0.05, 0.62 + i * 0.14, Math.PI, 0, 0, 0.032, i === 3 ? 0.24 : 0.13, 0.032));
            // Antlers, whiskers, ears.
            limb(b, [[s * 0.17, 0.42, 0.12], [s * 0.3, 0.85, -0.25], [s * 0.36, 1.12, -0.8], [s * 0.5, 1.42, -1.1]], 0.075, 0.018, CREAM, 10, 6);
            limb(b, [[s * 0.31, 0.92, -0.35], [s * 0.5, 1.12, -0.35], [s * 0.6, 1.36, -0.45]], 0.045, 0.014, CREAM, 5, 5);
            limb(b, [[s * 0.2, 0.2, 1.14], [s * 0.62, 0.28, 1.3], [s * 0.95, 0.02, 0.8], [s * 1.25, 0.1, 0.05], [s * 1.2, 0.3, -0.7]], 0.036, 0.008, GOLD, 14, 5);
            b.add(C, JADE, at(s * 0.5, 0.22, -0.12, -0.9, 0, -s * 0.9, 0.1, 0.42, 0.05));
            for (i = 0; i < 5; i++) { a = -0.5 + i * 0.42; b.add(C, i & 1 ? RED : 0xf0a03a, at(s * Math.cos(a) * 0.44, 0.08 + Math.sin(a) * 0.42, -0.42, -1.75 + 0.25 * Math.sin(a), s * 0.35 * Math.cos(a), 0, 0.1, 0.85 + 0.2 * hash(i, s + 2), 0.07)); }
        });
        for (i = 0; i < 3; i++) b.add(C, i === 1 ? RED : 0xf0a03a, at((i - 1) * 0.1, -0.38, 0.72 - Math.abs(i - 1) * 0.1, Math.PI - 0.5, 0, (i - 1) * 0.2, 0.05, 0.5, 0.05));
        return b.geometry();
    }
    function leg() {
        var b = new Bag(), i;
        limb(b, [[0.1, 0.05, 0], [0.55, -0.12, -0.12], [0.62, -0.5, 0.05]], 0.2, 0.11, 0x1b7a60, 7, 7);
        limb(b, [[0.62, -0.46, 0.03], [0.6, -0.78, 0.25], [0.55, -0.92, 0.45]], 0.12, 0.075, 0xe0b855, 6, 6);
        for (i = -1; i < 2; i++) limb(b, [[0.55, -0.9, 0.42], [0.55 + i * 0.16, -0.94, 0.66], [0.55 + i * 0.2, -1.12, 0.74]], 0.05, 0.008, 0xf2e6c0, 5, 5);
        limb(b, [[0.6, -0.5, -0.02], [0.72, -0.5, -0.4], [0.8, -0.3, -0.75]], 0.09, 0.005, 0xd8452a, 4, 5);
        return b.geometry();
    }
    var LEGS = [[2.3, 1], [2.3, -1], [8.4, 1], [8.4, -1]];

    DW.addRyu = function (group, q) {
        var L = P.ryuTrack(q);
        var body = new THREE.Mesh(skin(), new THREE.MeshPhongMaterial({ map: hide(), specular: 0x3a4a3c, shininess: 34, side: THREE.DoubleSide }));
        var skull = new THREE.Mesh(head(), new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x3a4a3c, shininess: 40 }));
        var legs = new THREE.InstancedMesh(leg(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 4);
        // Drops thrown up when it leaves the water.
        var drops = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.09, 0), new THREE.MeshLambertMaterial({ color: 0xdff2f2, transparent: true, opacity: 0.8 }), 70);
        [body, skull, legs, drops].forEach(function (m) { m.frustumCulled = false; m.userData.moves = true; m.castShadow = m !== drops; m.raycast = function () {}; group.add(m); });
        drops.visible = false;
        R.ryu = { q: q, L: L, body: body, skull: skull, legs: legs, drops: drops, s: L.rest, go: 0, off: -9, look: 0, pr: [], up: [], tn: [] };
        for (var i = 0; i <= N; i++) { R.ryu.pr.push(new THREE.Vector3()); R.ryu.up.push(new THREE.Vector3()); R.ryu.tn.push(new THREE.Vector3()); }
        DW.stepRyu({ time: 0, ball: { x: q.x, y: 0, z: 0 } }, 0);
    };
    var _o = [0, 0, 0], _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
    DW.stepRyu = function (world, dt) {
        var S = R.ryu, q = S.q, L = S.L, w = world.aboard, t = world.time, b = world.ball, i, j, k, a, c, s, fly, left;
        dt = Math.min(0.05, dt || 0);
        if (w) {
            if (S.go !== 1) { S.go = 1; S.off = t; }
            S.s = P.ryuHead(q, w.t); S.v = 9;
        } else if (S.go) {
            // The ball is down: on round, and home to the pool.
            left = L.length + L.rest - S.s;
            S.v = Math.min(19, S.v + 9 * dt, 1.2 + Math.sqrt(9 * Math.max(0, left)));
            S.s += S.v * dt;
            if (S.s >= L.length + L.rest) { S.s = L.rest; S.go = 0; }
        }
        fly = Math.max(0, Math.min(1, Math.min(S.s - L.rest, L.length + L.rest - S.s) / 9));
        // The line of the back, ring by ring from the head, wriggling as it goes.
        for (i = 0; i <= N; i++) {
            s = i * GAP;
            P.ryuAt(L, S.s - s, _o);
            S.pr[i].set(_o[0], _o[1], _o[2]);
        }
        for (i = 0; i <= N; i++) {
            c = S.tn[i]; c.copy(S.pr[Math.max(0, i - 1)]).sub(S.pr[Math.min(N, i + 1)]).normalize();
            if (i) _y.copy(S.up[i - 1]); else _y.copy(UP);
            _y.addScaledVector(UP, 0.22); _y.addScaledVector(c, -_y.dot(c)).normalize();
            S.up[i].copy(_y);
        }
        for (i = 0; i <= N; i++) {
            s = i * GAP; a = Math.min(1, s / 4);
            _x.crossVectors(S.up[i], S.tn[i]);
            S.pr[i].addScaledVector(_x, a * (0.05 + 0.55 * fly) * Math.sin(s * 0.85 - t * (1.1 + 3.4 * fly)));
            S.pr[i].y += a * 0.3 * fly * Math.sin(s * 0.6 - t * 3) + (1 - fly) * 0.06 * Math.sin(t * 1.3 - s * 0.4);
        }
        var pos = S.body.geometry.attributes.position, nor = S.body.geometry.attributes.normal, at0 = (N + 1) * (M + 1);
        for (i = 0; i <= N; i++) {
            c = S.pr[i]; _y.copy(S.up[i]); _x.crossVectors(_y, S.tn[i]);
            var r = girth(i / N);
            for (j = 0; j <= M; j++) {
                // From the back round by the belly, which is the middle of the hide.
                a = j / M * Math.PI * 2; var cu = Math.cos(a), su = Math.sin(a), nx = _y.x * cu + _x.x * su, ny = _y.y * cu + _x.y * su, nz = _y.z * cu + _x.z * su;
                k = i * (M + 1) + j;
                pos.setXYZ(k, c.x + nx * r, c.y + ny * r, c.z + nz * r); nor.setXYZ(k, nx, ny, nz);
            }
            if (i % 2 === 0 && i < N) {
                k = at0 + i / 2 * 3; var tall = r * 0.95 + 0.14, back = S.tn[i], e = S.pr[i + 1];
                pos.setXYZ(k, c.x + _y.x * r * 0.9, c.y + _y.y * r * 0.9, c.z + _y.z * r * 0.9);
                pos.setXYZ(k + 1, e.x - back.x * 0.12 + _y.x * r * 0.9, e.y - back.y * 0.12 + _y.y * r * 0.9, e.z - back.z * 0.12 + _y.z * r * 0.9);
                a = 0.12 * Math.sin(t * 5 - i * 0.5);
                pos.setXYZ(k + 2, c.x - back.x * 0.42 + _y.x * (r + tall) + _x.x * a, c.y - back.y * 0.42 + _y.y * (r + tall) + _x.y * a, c.z - back.z * 0.42 + _y.z * (r + tall) + _x.z * a);
                for (j = 0; j < 3; j++) nor.setXYZ(k + j, _y.x, _y.y, _y.z);
            }
        }
        pos.needsUpdate = nor.needsUpdate = true;
        // The head: along the line in flight, after the ball while it rests.
        _z.copy(S.tn[0]); _y.copy(S.up[0]);
        a = Math.atan2(b.x - S.pr[0].x, -(b.z - S.pr[0].z)); a = Math.max(-0.8, Math.min(0.8, a));
        S.look += (a * (1 - fly) - S.look) * (1 - Math.exp(-dt * 2.5));
        _z.x += S.look * (1 - fly); _z.y += (-0.12 + 0.05 * Math.sin(t * 0.8)) * (1 - fly); _z.normalize();
        _y.addScaledVector(_z, -_y.dot(_z)).normalize(); _x.crossVectors(_y, _z);
        S.skull.matrixAutoUpdate = false;
        S.skull.matrix.makeBasis(_x, _y, _z).setPosition(S.pr[0].x, S.pr[0].y, S.pr[0].z);
        S.skull.matrixWorldNeedsUpdate = true;
        LEGS.forEach(function (g, n) {
            i = Math.round(g[0] / GAP);
            _y.copy(S.up[i]); _z.copy(S.tn[i]); _x.crossVectors(_y, _z).multiplyScalar(g[1]);
            _m.makeBasis(_x, _y, _z).setPosition(S.pr[i].x, S.pr[i].y, S.pr[i].z);
            _r.makeRotationX(0.45 * Math.sin(t * 3.1 + n * 1.7) - 0.2); _m.multiply(_r);
            a = 0.001 + 1.05 * fly; _r.makeScale(a, a, a); _m.multiply(_r);
            S.legs.setMatrixAt(n, _m);
        });
        S.legs.instanceMatrix.needsUpdate = true;
        // Water off it.
        a = t - S.off; S.drops.visible = a > 0 && a < 2.2;
        if (S.drops.visible) {
            for (i = 0; i < 70; i++) {
                k = hash(i, 1) * 6.283; s = 0.35 + 0.65 * hash(i, 4); j = a - 0.5 * hash(i, 3); r = 1 + 2.2 * hash(i, 2);
                c = q.y + (j > 0 ? (5 + 5 * hash(i, 5)) * j - 7 * j * j : -2);
                _m.makeScale(s, s * 1.6, s).setPosition(q.x + Math.cos(k) * r * (0.7 + j), c, q.z + Math.sin(k) * r * (0.7 + j));
                S.drops.setMatrixAt(i, _m);
            }
            S.drops.instanceMatrix.needsUpdate = true;
        }
    };

    /* ── the bridge ─────────────────────────────────────────────────────── */
    DW.addRedBridge = function (group, p) {
        var L = p.lane, b = new Bag(), n = 40, A = [0, 0, 0, 0], RED = 0x9c2c1e, DEEP = 0x611a15, i;
        function spot(s, off) { P.lanePoint(L, s, A); var x = A[0] + A[2] * off, z = A[1] + A[3] * off; return [x, P.padHeight(p, x, z), z]; }
        // A square timber along the road, `off` from its middle, from y0 to y1 over the deck.
        function timber(off, y0, y1, w, color) {
            var pos = [], idx = [], j, k, q, g = new THREE.BufferGeometry(), C = [[-1, 0], [1, 0], [1, 1], [-1, 1]];
            for (i = 0; i <= n; i++) for (j = 0; j < 4; j++) for (k = 0; k < 2; k++) {
                // Two of each corner, so its edges are edges.
                q = C[(j + k) % 4]; var v = spot(L.length * i / n, off + q[0] * w / 2);
                pos.push(v[0], v[1] + (q[1] ? y1 : y0), v[2]);
            }
            for (i = 0; i < n; i++) for (j = 0; j < 4; j++) { k = i * 8 + j * 2; idx.push(k, k + 8, k + 1, k + 1, k + 8, k + 9); }
            g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
            b.add(g, color);
        }
        var o = L.hw - 0.1, box = new THREE.BoxGeometry(1, 1, 1), cap = new THREE.SphereGeometry(1, 10, 8), m = 13;
        [1, -1].forEach(function (s) {
            timber(s * (L.hw + 0.02), -0.95, 0.07, 0.16, RED);
            timber(s * o, 0.52, 0.62, 0.15, RED); timber(s * o, 0.27, 0.33, 0.08, RED);
            for (var k = 0; k <= m; k++) {
                var v = spot(L.length * k / m, s * o), yaw = Math.atan2(A[3], A[2]), end = k === 0 || k === m, h = end ? 0.95 : 0.7;
                b.add(box, end ? DEEP : RED, at(v[0], v[1] + h / 2 - 0.05, v[2], 0, -yaw, 0, 0.17, h, 0.17));
                if (end || k % 4 === 0) b.add(cap, 0xd9a93c, at(v[0], v[1] + h + 0.02, v[2], 0, 0, 0, 0.12, 0.15, 0.12));
            }
            [0.27, 0.73].forEach(function (f) {
                var v = spot(L.length * f, s * (L.hw - 0.25));
                b.add(new THREE.CylinderGeometry(0.17, 0.21, 1, 9), RED, at(v[0], (v[1] - 0.6 - 4.6) / 2, v[2], 0, 0, 0, 1, v[1] - 0.6 + 4.6, 1));
            });
        });
        [0.27, 0.73].forEach(function (f) {
            var v = spot(L.length * f, 0), yaw = Math.atan2(A[3], A[2]);
            [-0.95, -2.7].forEach(function (y) { b.add(box, DEEP, at(v[0], v[1] + y - 0.15, v[2], 0, -yaw, 0, L.hw * 2 + 0.4, 0.24, 0.24)); });
        });
        timber(0, -1.0, -0.9, L.hw * 2, DEEP);
        var mesh = new THREE.Mesh(b.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
        mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'red-bridge';
        group.add(mesh);
    };
})();
