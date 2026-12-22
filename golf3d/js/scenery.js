/* What a real course has round it besides trees and turf (REAL-COURSES.md →
   "Scenery"): a railway with a railcar now and then, the buildings, tees held
   up by a wall of fieldstone, reeds and lily pads at the ponds, and bushes and
   boulders under the trees. The paths, roads and fields are paint
   (paint() below → render-grass.js, syncFairwayEdge; shaders.js, PATH_GLSL).

   Where the first three stand comes from the club's file (raw.scenery,
   tools/bake-scenery.mjs); the rest is grown here off the ground. None of it
   is solid, and only what is near the hole being played is built.

   Real courses are held back by the pixels they fill, not by triangles, so
   everything here is opaque and merged: a draw call or two for each kind. The
   bushes are the one thing in leaf cards, and they are few, near and cast no
   shade. */
(function (G3) {
    'use strict';
    var S = G3.scenery = {}, P = G3.physics;
    var NEAR = { rail: 110, house: 95, tee: 40, pond: 55, bush: 17 };
    var MAX_BUSHES = 110;
    var train = null;

    function seeded(seed) {
        var s = (seed >>> 0) || 1;
        return function () {
            s = (s + 0x6d2b79f5) >>> 0;
            var t = Math.imul(s ^ (s >>> 15), s | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function hash(x, z) { var n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return n - Math.floor(n); }

    /* ── paint: what syncFairwayEdge writes in the B and A channels ─────── */

    var EDGE = 0.3, FIELD = 0.3;
    /* `at(i, j)` is a texel's place; `keepOff(n)` says the texel is mown and
       stays so: a path OSM draws over a fairway or a tee stops at its edge. */
    S.paint = function (sc, rgba, nx, nz, x0, z0, cx, cz, keepOff) {
        var i, j, n, k;
        (sc.fields || []).forEach(function (f) {
            var m = f.length / 2, lo = Infinity, hi = -Infinity;
            for (k = 0; k < m; k++) { lo = Math.min(lo, f[k * 2 + 1]); hi = Math.max(hi, f[k * 2 + 1]); }
            for (j = Math.max(0, Math.ceil((lo - z0) / cz)); j < nz && z0 + j * cz <= hi; j++) {
                var z = z0 + j * cz, xs = [];
                for (k = 0; k < m; k++) {
                    var q = (k + 1) % m, az = f[k * 2 + 1], bz = f[q * 2 + 1];
                    if ((az > z) !== (bz > z)) xs.push(f[k * 2] + (z - az) / (bz - az) * (f[q * 2] - f[k * 2]));
                }
                xs.sort(function (a, b) { return a - b; });
                for (k = 0; k + 1 < xs.length; k += 2) {
                    for (i = Math.max(0, Math.ceil((xs[k] - x0) / cx)); i < nx && x0 + i * cx <= xs[k + 1]; i++) {
                        n = j * nx + i;
                        if (!keepOff(n)) rgba[n * 4 + 2] = Math.round(FIELD * 255);
                    }
                }
            }
        });
        (sc.paths || []).forEach(function (p) {
            var hw = p[0] / 2, a = p[1] ? 128 : 0, l = p[2], m = hw + EDGE + 0.3;
            for (k = 0; k + 3 < l.length; k += 2) {
                var ax = l[k], az = l[k + 1], dx = l[k + 2] - ax, dz = l[k + 3] - az, L2 = dx * dx + dz * dz || 1e-6;
                var i0 = Math.max(0, Math.floor((Math.min(ax, ax + dx) - m - x0) / cx)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, ax + dx) + m - x0) / cx));
                var j0 = Math.max(0, Math.floor((Math.min(az, az + dz) - m - z0) / cz)), j1 = Math.min(nz - 1, Math.ceil((Math.max(az, az + dz) + m - z0) / cz));
                for (j = j0; j <= j1; j++) for (i = i0; i <= i1; i++) {
                    var px = x0 + i * cx - ax, pz = z0 + j * cz - az, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / L2));
                    var d = Math.hypot(px - dx * t, pz - dz * t) - hw;
                    if (d > EDGE + 0.3) continue;
                    n = j * nx + i;
                    if (keepOff(n)) continue;
                    var b = Math.round(255 * Math.max(0, Math.min(1, 0.5 - d / (2 * EDGE))));
                    if (b >= rgba[n * 4 + 2] || rgba[n * 4 + 3] === 255) rgba[n * 4 + 3] = a;
                    if (b > rgba[n * 4 + 2]) rgba[n * 4 + 2] = b;
                }
            }
        });
    };

    /* ── one mesh of flat-shaded, painted triangles ─────────────────────── */

    function Tris() { this.p = []; this.c = []; }
    var _c;
    Tris.prototype.tri = function (a, b, c, hex, k) {
        _c.setHex(hex).multiplyScalar(k || 1);
        this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        for (var i = 0; i < 3; i++) this.c.push(_c.r, _c.g, _c.b);
    };
    Tris.prototype.quad = function (a, b, c, d, hex, k) { this.tri(a, b, c, hex, k); this.tri(a, c, d, hex, k); };
    // A box `l` along yaw, `w` across, standing on y; no underside.
    Tris.prototype.box = function (x, y, z, w, h, l, yaw, hex) {
        var s = Math.sin(yaw), c = Math.cos(yaw), q = [];
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (e) {
            q.push([x + e[0] * w / 2 * c + e[1] * l / 2 * s, z - e[0] * w / 2 * s + e[1] * l / 2 * c]);
        });
        for (var i = 0; i < 4; i++) {
            var a = q[i], b = q[(i + 1) % 4];
            this.quad([b[0], y, b[1]], [a[0], y, a[1]], [a[0], y + h, a[1]], [b[0], y + h, b[1]], hex);
        }
        this.quad([q[0][0], y + h, q[0][1]], [q[3][0], y + h, q[3][1]], [q[2][0], y + h, q[2][1]], [q[1][0], y + h, q[1][1]], hex);
    };
    Tris.prototype.mesh = function (group, name, cast, both) {
        if (!this.p.length) return null;
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.computeVertexNormals();
        g.computeBoundingSphere();
        var m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: both ? THREE.DoubleSide : THREE.FrontSide }));
        m.name = name;
        m.castShadow = !!cast;
        m.receiveShadow = true;
        group.add(m);
        return m;
    };

    // A stone: an icosahedron pushed about and flattened underneath.
    var stoneGeos = null;
    function stone(t, x, y, z, r, tall, rnd, moss, big) {
        if (!stoneGeos) stoneGeos = [0, 1].map(function (d) { return new THREE.IcosahedronGeometry(1, d).attributes.position; });
        var stoneGeo = stoneGeos[big ? 1 : 0];
        var yaw = rnd() * 6.283, s = Math.sin(yaw), c = Math.cos(yaw), ax = 0.8 + rnd() * 0.45, az = 0.75 + rnd() * 0.4, k = rnd() * 50, v = [];
        var tone = 0.75 + rnd() * 0.4, hex = rnd() < 0.3 ? 0x5e5a50 : 0x6a6963;
        for (var i = 0; i < stoneGeo.count; i++) {
            var px = stoneGeo.getX(i), py = stoneGeo.getY(i), pz = stoneGeo.getZ(i), n = 0.84 + 0.32 * hash(Math.round(px * 9) + k, Math.round(py * 9) * 3 + Math.round(pz * 9));
            px *= n * ax * r; pz *= n * az * r;
            v.push([x + px * c + pz * s, y + py * n * tall * r, z - px * s + pz * c]);
            if (i % 3 === 2) {
                var up = (v[0][1] + v[1][1] + v[2][1]) / 3 - y;
                t.tri(v[0], v[1], v[2], moss && up > 0.42 * tall * r ? 0x4c5a2c : hex, tone);
                v = [];
            }
        }
    }

    /* ── what stands where ──────────────────────────────────────────────── */

    function rail(group, hole, line, lineDist, y) {
        // Stations half a unit apart, the bed's height eased along the line
        // and carried over water as a bridge.
        var st = [], i, k, s = 0;
        for (i = 0; i + 3 < line.length; i += 2) {
            var dx = line[i + 2] - line[i], dz = line[i + 3] - line[i + 1], L = Math.hypot(dx, dz), n = Math.max(1, Math.round(L / 0.9));
            for (k = i ? 1 : 0; k <= n; k++) {
                var x = line[i] + dx * k / n, z = line[i + 1] + dz * k / n;
                st.push({ x: x, z: z, y: P.waterAt(hole, x, z) ? null : y(x, z) });
            }
        }
        var last = null;
        for (i = 0; i < st.length; i++) {
            if (st[i].y === null) continue;
            if (last !== null && i - last > 1) for (k = last + 1; k < i; k++) st[k].y = st[last].y + (st[i].y - st[last].y) * (k - last) / (i - last);
            last = i;
        }
        st = st.filter(function (q) { return q.y !== null; });
        if (st.length < 4) return null;
        var h = st.map(function (q, a) {
            var sum = 0, m = 0;
            for (var b = Math.max(0, a - 4); b <= Math.min(st.length - 1, a + 4); b++) { sum += st[b].y; m++; }
            return Math.max(sum / m, q.y);
        });
        st.forEach(function (q, a) {
            var p = st[Math.max(0, a - 1)], r = st[Math.min(st.length - 1, a + 1)], l = Math.hypot(r.x - p.x, r.z - p.z) || 1;
            if (a) s += Math.hypot(q.x - p.x, q.z - p.z);
            q.s = s; q.y = h[a] + 0.075; q.nx = (r.z - p.z) / l; q.nz = -(r.x - p.x) / l;
        });
        var pos = [], uv = [], idx = [], irons = new Tris(), posts = new Tris(), HW = 0.24, near = st.map(function (q) { return lineDist(q.x, q.z) < NEAR.rail; });
        st.forEach(function (q) {
            [[-HW - 0.2, -0.32, -0.25], [-HW, 0, 0], [HW, 0, 1], [HW + 0.2, -0.32, 1.25]].forEach(function (e) {
                pos.push(q.x + q.nx * e[0], q.y + e[1], q.z + q.nz * e[0]);
                uv.push(e[2], q.s / 0.472);
            });
        });
        for (i = 0; i + 1 < st.length; i++) {
            if (!near[i]) continue;
            for (k = 0; k < 3; k++) { var o = i * 4 + k; idx.push(o, o + 4, o + 1, o + 1, o + 4, o + 5); }
            var a = st[i], b = st[i + 1];
            [-0.131, 0.131].forEach(function (g) {
                function pt(q, e, up) { return [q.x + q.nx * (g + e), q.y + up, q.z + q.nz * (g + e)]; }
                irons.quad(pt(a, -0.011, 0.026), pt(b, -0.011, 0.026), pt(b, 0.011, 0.026), pt(a, 0.011, 0.026), 0x77706a);
                irons.quad(pt(a, -0.011, 0), pt(b, -0.011, 0), pt(b, -0.011, 0.026), pt(a, -0.011, 0.026), 0x4a3a30);
                irons.quad(pt(a, 0.011, 0.026), pt(b, 0.011, 0.026), pt(b, 0.011, 0), pt(a, 0.011, 0), 0x4a3a30);
            });
            // The fence: a grey post every five metres, either side.
            if (lineDist(a.x, a.z) < 45) [-1, 1].forEach(function (sd) {
                var fx = a.x + a.nx * sd * 0.95, fz = a.z + a.nz * sd * 0.95;
                if (!P.waterAt(hole, fx, fz)) { var fy = y(fx, fz); if (fy !== null) posts.box(fx, fy, fz, 0.02, 0.19, 0.02, 0, 0x6d675c); }
            });
        }
        if (!idx.length) return null;
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        var bed = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: ballast(), side: THREE.DoubleSide }));
        bed.name = 'scenery-ballast';
        bed.receiveShadow = true;
        bed.renderOrder = 1.5;      // after the grass, like the ground
        group.add(bed);
        irons.mesh(group, 'scenery-rails', false, true);
        posts.mesh(group, 'scenery-posts');
        return st;
    }

    // Four sleepers in a bed of broken stone, tiled along the line.
    function ballast() {
        var cv = document.createElement('canvas'), W = 128, g, i, rnd = seeded(41);
        cv.width = cv.height = W;
        g = cv.getContext('2d');
        g.fillStyle = '#5c5853';
        g.fillRect(0, 0, W, W);
        for (i = 0; i < 1500; i++) {
            var v = Math.round(58 + rnd() * 75);
            g.fillStyle = 'rgb(' + (v + 4) + ',' + v + ',' + (v - 5) + ')';
            g.fillRect(rnd() * W, rnd() * W, 2 + rnd() * 3, 2 + rnd() * 3);
        }
        for (i = 0; i < 4; i++) {
            g.fillStyle = i % 2 ? '#3a322b' : '#40372f';
            g.fillRect(10, i * 32 + 10, W - 20, 12);
        }
        var t = new THREE.CanvasTexture(cv);
        t.wrapS = THREE.ClampToEdgeWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 4;
        return t;
    }

    /* A two-car diesel railcar, which is what runs on this line, across the
       course every couple of minutes. */
    var CAR = 3.4, GAP = 0.12, SPEED = 3.6, EVERY = 110;
    function railcar(group, st) {
        var g = new THREE.Group();
        for (var n = 0; n < 2; n++) {
            var t = new Tris(), end = n ? -1 : 1;
            t.box(0, 0.05, 0, 0.3, 0.08, CAR * 0.92, 0, 0x26282a);
            t.box(0, 0.13, 0, 0.5, 0.2, CAR, 0, 0xa8281f);
            t.box(0, 0.33, 0, 0.492, 0.16, CAR * 0.985, 0, 0x1c242b);
            t.box(0, 0.49, 0, 0.5, 0.08, CAR, 0, 0xc9c6bb);
            t.box(0, 0.57, 0, 0.36, 0.05, CAR * 0.94, 0, 0x8d8f8e);
            for (var k = -3; k <= 3; k++) t.box(0, 0.33, k * CAR / 7.4, 0.503, 0.165, 0.09, 0, 0xc9c6bb);
            t.box(0, 0.2, end * CAR / 2, 0.3, 0.035, 0.02, 0, 0xf2ecd2);
            var car = new THREE.Group();
            t.mesh(car, 'scenery-railcar');
            g.add(car);
        }
        g.visible = false;
        g.userData.moves = true;   // or render.js freezes it where it was built
        group.add(g);
        return { g: g, st: st, len: st[st.length - 1].s, t0: null };
    }
    function along(st, s) {
        var a = 0, b = st.length - 1;
        while (b - a > 1) { var m = (a + b) >> 1; if (st[m].s <= s) a = m; else b = m; }
        var k = (s - st[a].s) / Math.max(1e-6, st[b].s - st[a].s), p = st[a], q = st[b];
        return [p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k, p.z + (q.z - p.z) * k];
    }
    S.update = function (t) {
        if (!train) return;
        if (train.t0 === null) train.t0 = t;
        var span = train.len + 2 * CAR + GAP, run = (t - train.t0 + EVERY - 12) % (EVERY + span / SPEED) - EVERY, turn = Math.floor((t - train.t0 + EVERY - 12) / (EVERY + span / SPEED)) % 2;
        train.g.visible = run > 0;
        if (run <= 0) return;
        for (var n = 0; n < 2; n++) {
            var mid = run * SPEED - n * (CAR + GAP) - CAR / 2, car = train.g.children[n];
            if (turn) mid = train.len - mid;
            car.visible = mid > CAR / 2 && mid < train.len - CAR / 2;
            if (!car.visible) continue;
            var a = along(train.st, mid - CAR * 0.35), b = along(train.st, mid + CAR * 0.35);
            car.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
            car.rotation.set(-Math.atan2(b[1] - a[1], CAR * 0.7), Math.atan2(b[0] - a[0], b[2] - a[2]) + (turn ? Math.PI : 0), 0, 'YXZ');
            if (turn) car.rotation.x = -car.rotation.x;
        }
    };

    function house(t, q, y) {
        var x = q[0], z = q[1], L = q[2], W = q[3], yaw = q[4], home = q[5], s = Math.sin(yaw), c = Math.cos(yaw), i, k;
        function at(u, w, up) { return [x + u * s + w * c, up, z + u * c - w * s]; }
        var lo = Infinity, hi = -Infinity;
        [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].forEach(function (e) {
            var g = y(x + e[0] * L / 2 * s + e[1] * W / 2 * c, z + e[0] * L / 2 * c - e[1] * W / 2 * s);
            if (g !== null) { lo = Math.min(lo, g); hi = Math.max(hi, g); }
        });
        if (lo === Infinity) return;
        var pick = hash(x, z), red = !home || pick < 0.35;
        var wall = red ? 0x7a2418 : pick < 0.7 ? 0xb8ad95 : 0xb9a468, roof = red && !home ? 0x34363a : pick < 0.6 ? 0x7b4330 : 0x3a3c40;
        var top = (lo + hi) / 2 + Math.min(1.05, 0.34 + 0.11 * W + (home ? 0.14 : 0)), rise = Math.min(1.1, W * 0.3), o = 0.07;
        // Walls, gables, roof.
        for (i = -1; i <= 1; i += 2) {
            t.quad(at(-L / 2, i * W / 2, lo - 0.05), at(L / 2, i * W / 2, lo - 0.05), at(L / 2, i * W / 2, top), at(-L / 2, i * W / 2, top), wall);
            t.quad(at(i * L / 2, -W / 2, lo - 0.05), at(i * L / 2, W / 2, lo - 0.05), at(i * L / 2, W / 2, top), at(i * L / 2, -W / 2, top), wall);
            t.tri(at(i * L / 2, -W / 2, top), at(i * L / 2, W / 2, top), at(i * L / 2, 0, top + rise), wall);
            var ey = top - o * rise / (W / 2);
            t.quad(at(-L / 2 - o, i * (W / 2 + o), ey), at(L / 2 + o, i * (W / 2 + o), ey), at(L / 2 + o, 0, top + rise + 0.01), at(-L / 2 - o, 0, top + rise + 0.01), roof);
            // White boards at the corners, windows down the long sides.
            for (k = -1; k <= 1; k += 2) {
                t.quad(at(k * L / 2, i * (W / 2 + 0.006), lo), at(k * (L / 2 - 0.035), i * (W / 2 + 0.006), lo), at(k * (L / 2 - 0.035), i * (W / 2 + 0.006), top), at(k * L / 2, i * (W / 2 + 0.006), top), 0xbdb9ae);
            }
            if (L < 0.9) continue;
            var n = Math.min(12, Math.max(2, Math.round(L / 0.75))), wy = (hi + top) / 2 - 0.1;
            for (k = 0; k < n; k++) {
                var u = -L / 2 + L * (k + 0.5) / n;
                t.quad(at(u - 0.115, i * (W / 2 + 0.008), wy - 0.02), at(u + 0.115, i * (W / 2 + 0.008), wy - 0.02), at(u + 0.115, i * (W / 2 + 0.008), wy + 0.25), at(u - 0.115, i * (W / 2 + 0.008), wy + 0.25), 0xbdb9ae);
                t.quad(at(u - 0.09, i * (W / 2 + 0.012), wy), at(u + 0.09, i * (W / 2 + 0.012), wy), at(u + 0.09, i * (W / 2 + 0.012), wy + 0.23), at(u - 0.09, i * (W / 2 + 0.012), wy + 0.23), 0x20282d);
            }
        }
    }

    /* A tee held up by fieldstone (`stoneTees` in the recipe): autoGround has
       raised it, and the stones face the bank. Open in front, where the ball
       goes, and low enough behind that none stands over the turf. */
    function teeWall(t, q, y) {
        var rnd = seeded(Math.round(q.x * 97 + q.z * 13)), top = y(q.x, q.z), R0 = q.r + 0.1, k, i;
        if (top === null) return;
        for (k = 0; k < 2; k++) {
            var rr = R0 + k * 0.1, n = Math.round(6.283 * rr / 0.15);
            for (i = 0; i < n; i++) {
                var a = (i + k * 0.5 + (rnd() - 0.5) * 0.3) / n * 6.283, sx = Math.sin(a), sz = Math.cos(a);
                if (sx * q.ux + sz * q.uz > 0.86) continue;
                stone(t, q.x + sx * rr, top - 0.035 - k * 0.1, q.z + sz * rr, 0.075 + rnd() * 0.035, 0.85, rnd, rnd() < 0.3);
            }
        }
        // Two boulders it was built against, behind.
        for (k = -1; k <= 1; k += 2) {
            var bx = q.x - q.ux * (R0 + 0.1) * 0.75 + q.uz * k * (R0 + 0.1) * 0.75, bz = q.z - q.uz * (R0 + 0.1) * 0.75 - q.ux * k * (R0 + 0.1) * 0.75, g = y(bx, bz);
            if (g !== null) stone(t, bx, g, bz, 0.2 + rnd() * 0.08, 0.75, rnd, true, true);
        }
    }

    function pond(t, lobes, hole, y) {
        var rnd = seeded(Math.round(lobes[0][0] * 31 + lobes[0][1] * 7)), tries, made = 0, i, k;
        for (tries = 0; tries < 60 && made < 11; tries++) {
            var l = lobes[Math.floor(rnd() * lobes.length)], a = rnd() * 6.283, x = l[0] + Math.sin(a) * l[2] * 0.93, z = l[1] + Math.cos(a) * l[2] * 0.93;
            if (lobes.some(function (o) { return o !== l && Math.hypot(o[0] - x, o[1] - z) < o[2] * 0.97; })) continue;
            var w = P.waterAt(hole, x, z);
            if (!w) continue;
            made++;
            var n = 18 + Math.floor(rnd() * 14), wx, wz;
            for (i = 0; i < n; i++) {
                wx = x + (rnd() - 0.5) * 0.7; wz = z + (rnd() - 0.5) * 0.7;
                if (!P.waterAt(hole, wx, wz)) continue;
                var h = 0.16 + rnd() * 0.16, b = rnd() * 6.283, d = 0.019, bx = Math.sin(b) * d, bz = Math.cos(b) * d, lx = (rnd() - 0.5) * 0.09, lz = (rnd() - 0.5) * 0.09;
                t.tri([wx - bx, w.y - 0.02, wz - bz], [wx + bx, w.y - 0.02, wz + bz], [wx + lx, w.y + h, wz + lz], rnd() < 0.3 ? 0x7d7440 : 0x4a5e2c);
                if (rnd() < 0.18) t.box(wx + lx * 0.8, w.y + h * 0.76, wz + lz * 0.8, 0.012, 0.045, 0.012, b, 0x4a3020);
            }
            // Lily pads, a little further in, off every other stand.
            if (made % 2) continue;
            var px = x + (l[0] - x) * 0.5, pz = z + (l[1] - z) * 0.5;
            for (i = 0; i < 9; i++) {
                wx = px + (rnd() - 0.5) * 1.3; wz = pz + (rnd() - 0.5) * 1.3;
                w = P.waterAt(hole, wx, wz);
                if (!w) continue;
                var r = 0.035 + rnd() * 0.035, py = w.y + 0.012, turn = rnd() * 6.283;
                for (k = 0; k < 5; k++) {      // five of six slices: the notch
                    t.tri([wx, py, wz], [wx + Math.sin(turn + k * 1.047) * r, py, wz + Math.cos(turn + k * 1.047) * r],
                        [wx + Math.sin(turn + k * 1.047 + 1.047) * r, py, wz + Math.cos(turn + k * 1.047 + 1.047) * r], 0x47652f);
                }
            }
        }
    }

    // Bushes and bracken at the foot of the trees along the hole, and a
    // boulder here and there; hugging the trunk, which is what stops a ball.
    var LEAF = [0x47682f, 0x55773a, 0x3c5a2b, 0x6d7d38, 0x8a7434];
    function undergrowth(t, bushes, trees, lineDist, y) {
        var near = [];
        trees.forEach(function (w) {
            var x = w.x + w.w / 2, z = w.z + w.d / 2, h = hash(x * 1.7, z * 0.9);
            if (h > 0.42) return;
            var d = lineDist(x, z);
            if (d < NEAR.bush) near.push([d, x, z, h]);
        });
        near.sort(function (a, b) { return a[0] - b[0]; });
        near.slice(0, MAX_BUSHES).forEach(function (q) {
            var rnd = seeded(Math.round(q[1] * 101 + q[2] * 17)), a = rnd() * 6.283, r = 0.16 + rnd() * 0.12;
            var x = q[1] + Math.sin(a) * r, z = q[2] + Math.cos(a) * r, g = y(x, z);
            if (g === null) return;
            if (q[3] < 0.05) { stone(t, x, g + 0.02, z, 0.12 + rnd() * 0.1, 0.75, rnd, true, true); return; }
            bushes.push({ x: x, y: g - 0.02, z: z, s: 0.17 + rnd() * 0.17, yaw: rnd() * 6.283, hex: LEAF[Math.floor(rnd() * LEAF.length)] });
        });
    }

    S.build = function (group, hole) {
        train = null;
        var sc = hole && hole.scenery;
        if (!sc) return;
        _c = _c || new THREE.Color();
        var T = hole.tee, A = hole.aim || hole.cup, C = hole.cup;
        function seg(x, z, a, b) {
            var dx = b.x - a.x, dz = b.z - a.z, k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1e-6)));
            return Math.hypot(a.x + dx * k - x, a.z + dz * k - z);
        }
        function lineDist(x, z) { return Math.min(seg(x, z, T, A), seg(x, z, A, C)); }
        function y(x, z) { var g = P.surfaceTop(hole, x, z); return g ? g.y : null; }

        (sc.rails || []).forEach(function (l) {
            var st = rail(group, hole, l, lineDist, y);
            if (st && (!train || st[st.length - 1].s > train.len)) {
                if (train) group.remove(train.g);
                train = railcar(group, st);
            }
        });
        var walls = new Tris(), stones = new Tris(), wet = new Tris(), bushes = [];
        (sc.houses || []).forEach(function (q) { if (lineDist(q[0], q[1]) < NEAR.house) house(walls, q, y); });
        (sc.tees || []).forEach(function (q) { if (q.stone && lineDist(q.x, q.z) < NEAR.tee) teeWall(stones, q, y); });
        (sc.stones || []).forEach(function (l) {
            var rnd = seeded(Math.round(l[0] * 41));
            for (var i = 0; i + 3 < l.length; i += 2) {
                var L = Math.hypot(l[i + 2] - l[i], l[i + 3] - l[i + 1]), n = Math.ceil(L / 0.17);
                for (var k = 0; k <= n; k++) {
                    var x = l[i] + (l[i + 2] - l[i]) * k / n, z = l[i + 1] + (l[i + 3] - l[i + 1]) * k / n, g = y(x, z);
                    if (g !== null && lineDist(x, z) < NEAR.tee) { stone(stones, x, g + 0.05, z, 0.12, 0.9, rnd); stone(stones, x, g + 0.18, z, 0.1, 0.8, rnd, true); }
                }
            }
        });
        (sc.ponds || []).forEach(function (q) {
            if (q.some(function (l) { return lineDist(l[0], l[1]) < NEAR.pond; })) pond(wet, q, hole, y);
        });
        undergrowth(stones, bushes, sc.trees || [], lineDist, y);
        walls.mesh(group, 'scenery-houses', true, true);
        stones.mesh(group, 'scenery-stones', true);
        wet.mesh(group, 'scenery-reeds', false, true);
        if (bushes.length) G3.render.leafBushes(group, bushes, { lo: true, cast: false, maxDist: 45 });
    };
})(window.G3);
