/* The water wheel on Two Brooks (courses.js → `hole.mill`, physics.rideMill):
   a wheel of old cedar on the world's clock, so that a bucket is under the ball
   when the ball gets there, and the chute it tips into. Two meshes of timber,
   one that turns and one that does not, and one of water. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics;

    function hash(a, b) { var n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); }
    function Timber() { this.p = []; this.n = []; this.c = []; this.t = []; this.i = []; this.k = 0; }
    var FACES = [[0, 1, 2], [1, 0, 2], [2, 0, 1]];
    /* A beam: middle, half sizes along its own axes, turned by the matrix.
       The grain runs along its longest side. */
    Timber.prototype.beam = function (x, y, z, hx, hy, hz, m, color) {
        var h = [hx, hy, hz], c = DW.lin(color), v = new THREE.Vector3(), self = this, tone = 0.72 + 0.5 * hash(this.k++, 3), off = hash(this.k, 7);
        FACES.forEach(function (F) {
            [-1, 1].forEach(function (s) {
                var o = self.p.length / 3, A = F[1], B = F[2], long = h[A] > h[B];
                [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) {
                    var a = [0, 0, 0]; a[F[0]] = s * h[F[0]]; a[A] = q[0] * h[A]; a[B] = q[1] * h[B];
                    v.set(a[0], a[1], a[2]); if (m) v.applyMatrix4(m);
                    self.p.push(v.x + x, v.y + y, v.z + z);
                    a = [0, 0, 0]; a[F[0]] = s; v.set(a[0], a[1], a[2]); if (m) v.applyMatrix4(m);
                    self.n.push(v.x, v.y, v.z);
                    self.c.push(c.r * tone, c.g * tone, c.b * tone);
                    self.t.push(off + (long ? q[1] * h[B] : q[0] * h[A]) * 0.6, off + (long ? q[0] * h[A] : q[1] * h[B]) * 0.16);
                });
                // The pair of axes is left-handed for the middle face.
                if ((s > 0) === (F[0] !== 1)) self.i.push(o, o + 1, o + 2, o, o + 2, o + 3); else self.i.push(o, o + 2, o + 1, o, o + 3, o + 2);
            });
        });
    };
    // A beam from a to b, `w` and `d` half thick.
    Timber.prototype.strut = function (a, b, w, d, color) {
        var f = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = f.length();
        f.divideScalar(L);
        var s = Math.abs(f.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), u = new THREE.Vector3().crossVectors(f, s).normalize();
        s.crossVectors(f, u);
        this.beam((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, d, L / 2, new THREE.Matrix4().makeBasis(u, s, f), color);
    };
    Timber.prototype.mesh = function (mat) {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
        g.setIndex(this.i);
        var m = new THREE.Mesh(g, mat);
        m.castShadow = m.receiveShadow = true;
        return m;
    };
    function canvas(w, h, draw) {
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        draw(c.getContext('2d'));
        var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
        return t;
    }
    function grain() {
        return canvas(128, 256, function (x) {
            x.fillStyle = '#f0ebe2'; x.fillRect(0, 0, 128, 256);
            for (var i = 0; i < 420; i++) {
                var v = 110 + 130 * hash(i, 1);
                x.fillStyle = 'rgba(' + v + ',' + v * 0.97 + ',' + v * 0.9 + ',' + (0.12 + 0.3 * hash(i, 2)) + ')';
                x.fillRect(128 * hash(i, 3), 256 * hash(i, 4) - 40, 0.6 + 2.4 * hash(i, 5), 30 + 150 * hash(i, 6));
            }
        });
    }
    function stream() {
        return canvas(64, 128, function (x) {
            x.fillStyle = 'rgba(120,170,190,0.62)'; x.fillRect(0, 0, 64, 128);
            for (var i = 0; i < 90; i++) {
                x.fillStyle = 'rgba(' + (hash(i, 9) > 0.35 ? '235,246,250' : '50,96,112') + ',' + (0.15 + 0.5 * hash(i, 1)) + ')';
                x.fillRect(64 * hash(i, 2), 128 * hash(i, 3), 0.8 + 2 * hash(i, 4), 8 + 34 * hash(i, 5));
            }
        });
    }

    DW.addMill = function (group, q) {
        var OLD = 0xb39a7c, DARK = 0x857059, RED = 0xd2563c, T = new Timber(), S = new Timber(), i, s, a, b, n = 24;
        function at(r, w, z) { return [-r * Math.sin(w), -r * Math.cos(w), z]; }
        [-1, 1].forEach(function (side) {
            var z = side * 0.52;
            for (i = 0; i < n; i++) {
                a = i / n * 2 * Math.PI; b = (i + 1.04) / n * 2 * Math.PI;
                T.strut(at(q.R - 0.12, a, z), at(q.R - 0.12, b, z), 0.05, 0.2, OLD);
                if (i % 2 === 0) T.strut(at(q.R * 0.56, a, z), at(q.R * 0.56, a + 4.1 * Math.PI / n, z), 0.05, 0.1, OLD);
            }
            for (i = 0; i < q.n; i++) { a = i / q.n * 2 * Math.PI; T.strut(at(0.25, a, z), at(q.R - 0.2, a, z), 0.045, 0.085, DARK); }
        });
        for (i = 0; i < q.n; i++) {
            // A bucket: a floor along the rim and a wall behind, leaning into the turn.
            a = i / q.n * 2 * Math.PI;
            var c = at(q.R - 0.12, a, 0), m = new THREE.Matrix4().makeRotationZ(-a), m2 = new THREE.Matrix4().makeRotationZ(-a + 0.55), back = at(q.R - 0.42, a - 0.13, 0);
            T.beam(c[0], c[1], 0, 0.56, 0.05, 0.5, m, OLD);
            T.beam(back[0], back[1], 0, 0.05, 0.36, 0.5, m2, OLD);
        }
        var mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: grain() }), wheel = T.mesh(mat);
        wheel.position.set(q.x, q.hub, q.z); wheel.userData.moves = true;
        group.add(wheel);

        // What stands still: the axle on two trestles, the chute on its legs.
        S.strut([q.x, q.hub, q.z - 1.35], [q.x, q.hub, q.z + 1.35], 0.17, 0.17, DARK);
        [-1, 1].forEach(function (side) {
            var z = q.z + side * 1.05;
            S.strut([q.x - 2.7, q.y - 0.9, z], [q.x + 0.12, q.hub + 0.35, z], 0.13, 0.13, OLD);
            S.strut([q.x + 2.7, q.y - 0.9, z], [q.x - 0.12, q.hub + 0.35, z], 0.13, 0.13, OLD);
            S.strut([q.x - 1.55, q.y + 1.25, z], [q.x + 1.55, q.y + 1.25, z], 0.08, 0.12, DARK);
            S.beam(q.x, q.hub + 0.45, z, 0.32, 0.1, 0.2, null, RED);
        });
        function chute(z, dx, dy) { var p = P.millChute(q, z); return [p[0] + dx, p[1] + dy, z]; }
        var pos = [], uv = [], idx = [], N = 9, z0, z1;
        for (i = 0; i < N; i++) {
            z0 = q.c0[2] + (q.c1[2] - q.c0[2]) * i / N; z1 = q.c0[2] + (q.c1[2] - q.c0[2]) * (i + 1.02) / N;
            S.strut(chute(z0, 0, -0.1), chute(z1, 0, -0.1), 0.52, 0.05, OLD);
            [-1, 1].forEach(function (e) { S.strut(chute(z0, e * 0.55, 0.02), chute(z1, e * 0.55, 0.02), 0.05, 0.15, OLD); });
            S.strut(chute(z0, -0.72, -0.2), chute(z0, 0.72, -0.2), 0.09, 0.07, DARK);
        }
        q.legs.forEach(function (z, k) {
            var c = P.millChute(q, z), y = q.feet[k];
            [-1, 1].forEach(function (e) {
                S.strut([c[0] + e * 0.63, y - 0.6, z], [c[0] + e * 0.63, c[1] + 0.75, z], 0.12, 0.12, OLD);
                S.beam(c[0] + e * 0.63, c[1] + 0.82, z, 0.17, 0.07, 0.17, null, RED);
            });
            for (var h = y + 1.4; h < c[1] - 0.8; h += 2) S.strut([c[0] - 0.63, h - 0.6, z], [c[0] + 0.63, h + 0.6, z], 0.05, 0.08, DARK);
            S.strut([c[0] - 0.9, c[1] - 0.3, z], [c[0] + 0.9, c[1] - 0.3, z], 0.1, 0.1, DARK);
        });
        group.add(S.mesh(mat));

        // The water in the chute, and what falls off the end of it.
        for (i = 0; i <= N + 5; i++) {
            var f = Math.max(0, i - N) / 5, p = i <= N ? chute(q.c0[2] + (q.c1[2] - q.c0[2]) * i / N, 0, 0.03) : [q.c1[0], q.c1[1] + 0.03 - 3.6 * f * f, q.c1[2] + 1.5 * f];
            pos.push(p[0] - 0.5 + 0.12 * f, p[1], p[2], p[0] + 0.5 - 0.12 * f, p[1], p[2]);
            uv.push(0, i * 0.55, 1, i * 0.55);
            if (i < N + 5) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
        }
        var g = new THREE.BufferGeometry(), map = stream();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        var w = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: map, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
        w.raycast = function () {}; w.userData.moves = true;
        group.add(w);
        R.mill = { q: q, wheel: wheel, map: map };
    };

    DW.stepMill = function (world) {
        var M = R.mill;
        M.wheel.rotation.z = -2 * Math.PI * (world.time / M.q.every % 1);
        M.map.offset.y = -(world.time * 1.6 % 1);
    };
})();
