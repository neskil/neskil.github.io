/* The caddie companion: a small animal that sits by the bag, watches every
   ball and has an opinion about it. (The owner, 2026-12-22: "Caddie companion.
   Make it expensive to buy and default is to have none. Make it have googley
   eyes also.") Not to be confused with the caddie that plays (bot.js).

   It stands beside the shut bag in the corner of the screen, on the bag's own
   layer and in its light (bag.js places it), so it is the same size on a mini
   lane, the long game and a real course. With none, which is how everybody
   starts, nothing here is built and nothing is drawn.

   One skinned, vertex-coloured mesh an animal: one draw, under 11,000 vertices
   (the owner, of the clubs: "please be efficient in the improvements of the
   looks"). A part is modelled about its own bone at rest and `pose` moves the
   bones. The white of an eye, the loose pupil and both lids are parts too: the
   lids are what a mood does to the shape of an eye.

   What it does is an `ACTS` entry: a function from its own clock to a handful
   of numbers (REST names them all), which `pose` eases towards. The three share
   the numbers and not the acts, so that each is somebody:
     the frog lives in the water hazard and is delighted when you find it,
     the hedgehog is on your side and cannot bear to look,
     the goose has seen better golf. */
(function (G3) {
    'use strict';

    var TAU = Math.PI * 2;
    function V(x, y, z) { return new THREE.Vector3(x, y, z); }
    function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
    function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
    function span(t, a, b) { return ease((t - a) / (b - a)); }
    // Up over `a`..`b`, held, and down again over `c`..`d`.
    function hold(t, a, b, c, d) { return span(t, a, b) * (1 - span(t, c, d)); }
    // One colour running into another.
    var _a = null, _b = null;
    function blend(a, b, t) {
        if (!_a) { _a = new THREE.Color(); _b = new THREE.Color(); }
        return _a.setHex(a).lerp(_b.setHex(b), clamp(t, 0, 1)).getHex();
    }
    // A hop: 0 on the ground, 1 at the top, `n` of them from `a` to `b`.
    function hops(t, a, b, n) { return t <= a || t >= b ? 0 : Math.abs(Math.sin((t - a) / (b - a) * Math.PI * n)); }

    /* ── building ──────────────────────────────────────────────────────── */

    function Kit() {
        this.bones = []; this.by = {};
        this.p = []; this.n = []; this.c = []; this.si = []; this.sw = []; this.i = [];
    }
    // A joint, at (x, y, z) from its parent's.
    Kit.prototype.bone = function (name, parent, x, y, z) {
        var b = new THREE.Bone(), up = parent ? this.by[parent] : null;
        b.position.set(x, y, z);
        b.userData = { at: this.bones.length, x: x, y: y, z: z };
        if (up) up.add(b);
        b.updateMatrixWorld(true);
        this.bones.push(b);
        this.by[name] = b;
        return b;
    };
    /* A shape in the frame of a bone. `ink` is a colour or a function of the
       point in that frame; `to` a second bone and `share(y)` how much of a
       point is that one's. */
    Kit.prototype.add = function (bone, geo, ink, m, to, share) {
        var b = this.by[bone], b2 = to ? this.by[to] : b, col = new THREE.Color();
        if (m) geo.applyMatrix4(m);
        var pos = geo.attributes.position, base = this.p.length / 3, k, v = V(0, 0, 0);
        var N = geo.attributes.normal;
        for (k = 0; k < pos.count; k++) {
            v.fromBufferAttribute(pos, k);
            col.setHex(typeof ink === 'function' ? ink(v.x, v.y, v.z) : ink).convertSRGBToLinear();
            var w = to ? clamp(share(v.x, v.y, v.z), 0, 1) : 0;
            v.applyMatrix4(b.matrixWorld);
            // The ground and the body keep the light off what faces down.
            var dim = (0.80 + 0.20 * ease((N.getY(k) + 0.9) / 1.3)) * (0.82 + 0.18 * ease(v.y / 0.10));
            this.p.push(v.x, v.y, v.z);
            this.n.push(N.getX(k), N.getY(k), N.getZ(k));
            this.c.push(col.r * dim, col.g * dim, col.b * dim);
            this.si.push(b.userData.at, b2.userData.at, 0, 0);
            this.sw.push(1 - w, w, 0, 0);
        }
        if (geo.index) for (k = 0; k < geo.index.count; k++) this.i.push(base + geo.index.getX(k));
        else for (k = 0; k < pos.count; k++) this.i.push(base + k);
        geo.dispose();
        return this;
    };
    Kit.prototype.mesh = function () {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
        g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
        g.setIndex(this.i);
        var m = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial({
            vertexColors: true, skinning: true, roughness: 0.62, metalness: 0, fog: false
        }));
        this.bones.forEach(function (b) { if (!b.parent) m.add(b); });
        m.bind(new THREE.Skeleton(this.bones));
        m.frustumCulled = false;
        return m;
    };

    function at(x, y, z, sx, sy, sz, rx, ry, rz) {
        return new THREE.Matrix4().compose(V(x, y, z),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')),
            V(sx || 1, sy || sx || 1, sz || sx || 1));
    }
    function ball(r, w, h) { return new THREE.SphereBufferGeometry(r, w || 18, h || 13); }
    // Turned from [radius, height] pairs, bottom to top, smoothed.
    function turned(pts, seg) {
        var curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return V(p[0], p[1], 0); }), false, 'centripetal');
        return new THREE.LatheBufferGeometry(curve.getPoints(pts.length * 4).map(function (p) {
            return new THREE.Vector2(Math.max(0, p.x), p.y);
        }), seg || 24);
    }
    function tube(pts, r, n) {
        return new THREE.TubeBufferGeometry(new THREE.CatmullRomCurve3(pts.map(function (p) { return V(p[0], p[1], p[2]); })), n || 12, r, 7);
    }

    /* A googly eye on `bone`, looking out along `yaw`: a flat white dome with a
       loose black pupil, an upper lid and a lower one. The dome is a ball
       squashed by a bone of its own, so that the pupil and the lids slide over
       it and never through it. */
    var FLAT = 0.62;
    function eye(k, side, bone, x, y, z, r, yaw, lid) {
        var n = side < 0 ? 'R' : 'L', white = k.bone('eye' + n, bone, x, y, z);
        white.rotation.set(0, yaw * side, 0);
        white.scale.set(1, 1, FLAT);
        white.updateMatrixWorld(true);
        k.add('eye' + n, ball(r, 22, 16), 0xffffff);
        // The dark edge a stick-on eye has.
        k.add('eye' + n, new THREE.TorusBufferGeometry(r * 0.99, r * 0.055, 6, 26), 0x3a3f38);
        k.bone('pupil' + n, 'eye' + n, 0, 0, 0);
        var cap = new THREE.SphereBufferGeometry(r * 1.035, 20, 6, 0, TAU, 0, 0.60).rotateX(Math.PI / 2);
        k.add('pupil' + n, cap, 0x08080a);
        k.add('pupil' + n, new THREE.SphereBufferGeometry(r * 1.06, 10, 3, 0, TAU, 0, 0.17).rotateX(Math.PI / 2 - 0.26).rotateY(-0.24), 0xffffff);
        [['lid', 1], ['low', -1]].forEach(function (l) {
            k.bone(l[0] + n, 'eye' + n, 0, 0, 0);
            var g = new THREE.SphereBufferGeometry(r * 1.10, 20, 8, 0, TAU, 0, Math.PI / 2);
            if (l[1] < 0) g.rotateX(Math.PI);
            k.add(l[0] + n, g, lid);
        });
    }
    /* A mouth on the front of a head that is a ball of (rx, ry, rz): a line
       that turns up or down with `smile`, and a dark opening under it. */
    function mouth(k, bone, y, wide, rx, ry, rz, ink, gape) {
        function on(a, yy, out) {
            var x = rx * Math.sin(a), q = 1 - (x * x) / (rx * rx) - (yy * yy) / (ry * ry);
            return [x, yy, rz * Math.sqrt(Math.max(0.02, q)) + out];
        }
        // Two of them, one turned up and one down, and only ever one to be seen.
        var i;
        [['smile', 1], ['frown', -0.8]].forEach(function (l) {
            var line = [];
            k.bone(l[0], bone, 0, y, 0);
            for (i = -5; i <= 5; i++) {
                var a = i / 5 * wide * (l[1] < 0 ? 0.72 : 1), p = on(a, y + 0.2 * ry * l[1] * (i * i / 25 - 0.5), 0.0010);
                line.push([p[0], p[1] - y, p[2]]);
            }
            k.add(l[0], tube(line, 0.0030, 20), ink);
        });
        k.bone('gape', bone, 0, y, 0);
        var g = new THREE.PlaneBufferGeometry(1, 1, 18, 8), pos = g.attributes.position;
        for (i = 0; i < pos.count; i++) {
            var u = pos.getX(i) * 2, v = pos.getY(i) - 0.5;
            var h = gape * Math.sqrt(Math.max(0, 1 - u * u));
            var q = on(u * wide * 0.8, y + v * h, 0.0045);
            pos.setXYZ(i, q[0], q[1] - y, q[2]);
        }
        g.computeVertexNormals();
        k.add('gape', g, function (x, yy) { return yy < -gape * 0.55 ? 0xe0606a : 0x4a1518; });
    }

    /* ── the three of them ─────────────────────────────────────────────── */

    var MAKE = {
        frog: function (k) {
            var SKIN = 0x6fb53a, DARK = 0x4b8f2c, PALE = 0xe4eeb0;
            k.bone('body', null, 0, 0, 0);
            k.add('body', turned([[0, 0.008], [0.062, 0.012], [0.094, 0.045], [0.092, 0.090], [0.070, 0.135], [0.045, 0.165], [0, 0.175]]),
                function (x, y, z) { return blend(blend(SKIN, DARK, y > 0.05 && z < 0.03 ? (Math.sin(x * 90) * Math.sin(y * 80 + 1) - 0.45) * 4 : 0), PALE, (z - 0.030 - 0.35 * Math.abs(x)) / 0.016); }, at(0, 0, 0, 1, 1, 0.92));
            [-1, 1].forEach(function (s) {
                // A folded back leg and a long flat foot with round toes.
                k.add('body', ball(0.05), SKIN, at(s * 0.088, 0.047, -0.004, 0.72, 0.92, 1.25, 0, s * 0.35));
                k.add('body', ball(0.03), DARK, at(s * 0.108, 0.012, 0.056, 0.8, 0.36, 1.7, 0, s * 0.45));
                [-1, 0, 1].forEach(function (t) { k.add('body', ball(0.0125, 10, 8), DARK, at(s * 0.128 + t * 0.021, 0.010, 0.106 - Math.abs(t) * 0.010, 1, 0.75, 1.15)); });
                var arm = 'arm' + (s < 0 ? 'R' : 'L');
                k.bone(arm, 'body', s * 0.066, 0.118, 0.034);
                k.add(arm, tube([[0, 0, 0], [s * 0.018, -0.045, 0.026], [s * 0.004, -0.098, 0.034]], 0.0135, 8), SKIN);
                [-1, 0, 1].forEach(function (t) { k.add(arm, ball(0.0105, 10, 8), DARK, at(s * 0.004 + t * 0.013, -0.103, 0.044 - Math.abs(t) * 0.005)); });
            });
            k.bone('puff', 'body', 0, 0.128, 0.042);
            k.add('puff', ball(0.045), PALE, at(0, 0, 0, 1.15, 0.72, 0.8));
            k.bone('head', 'body', 0, 0.150, 0.004);
            k.add('head', ball(1, 26, 18), function (x, y, z) { return y < -0.004 + 0.10 * Math.abs(x) && z > 0 ? PALE : SKIN; }, at(0, 0.040, 0.006, 0.104, 0.058, 0.080));
            [-1, 1].forEach(function (s) {
                k.add('head', ball(0.046), SKIN, at(s * 0.054, 0.086, 0.004, 1, 1, 0.92));
                k.add('head', ball(0.0035, 6, 5), DARK, at(s * 0.012, 0.056, 0.083));
                eye(k, s, 'head', s * 0.055, 0.094, 0.030, 0.042, 0.20, DARK);
            });
            k.bone('face', 'head', 0, 0.040, 0.006);
            mouth(k, 'face', -0.008, 1.0, 0.104, 0.058, 0.080, 0x2f5a1c, 0.040);
            // For flies. Modelled full length, and no size at all until there is one.
            k.bone('tongue', 'face', 0, -0.014, 0.070);
            k.add('tongue', new THREE.CylinderBufferGeometry(0.0065, 0.0065, 0.13, 8).rotateX(Math.PI / 2), 0xe8707c, at(0, 0, 0.065));
            k.add('tongue', ball(0.014, 10, 8), 0xe8707c, at(0, 0, 0.13));
            k.bone('fly', 'face', 0, -0.014, 0.21);
            k.add('fly', ball(0.007, 8, 6), 0x23242a);
            [-1, 1].forEach(function (s) { k.add('fly', ball(0.008, 8, 5), 0xdfe8ee, at(s * 0.008, 0.006, 0, 1, 0.25, 0.6, 0, 0, s * 0.5)); });
            // A lily pad for a hat, with the flower still on it.
            k.add('head', new THREE.CylinderBufferGeometry(0.036, 0.030, 0.006, 22, 1, false, 0.35, TAU - 0.7), 0x2f7d4a, at(0, 0.103, -0.018, 1, 1, 1, 0.12));
            for (var i = 0; i < 7; i++) k.add('head', ball(0.011, 8, 6), 0xf6a5c4, at(Math.sin(i / 7 * TAU) * 0.012, 0.117, -0.018 + Math.cos(i / 7 * TAU) * 0.012, 0.6, 1, 0.6, Math.cos(i / 7 * TAU) * 0.6, 0, -Math.sin(i / 7 * TAU) * 0.6));
            k.add('head', ball(0.007, 8, 6), 0xffd24a, at(0, 0.119, -0.018));
        },

        hedgehog: function (k) {
            var FUR = 0xe9c9a0, SPINE = 0x6d4b33, TIP = 0xf0dcb8, NOSE = 0x1d1715, PINK = 0xd99a86;
            /* Spines over a ball of (rx, ry, rz) wherever `keep` says so, on a
               spiral, each leaning back a little. */
            function spines(bone, cx, cy, cz, rx, ry, rz, n, len, keep) {
                for (var i = 0; i < n; i++) {
                    var y = 1 - 2 * (i + 0.5) / n, w = Math.sqrt(1 - y * y), a = i * 2.39996;
                    var d = V(Math.cos(a) * w, y, Math.sin(a) * w);
                    if (!keep(d)) continue;
                    var out = V(d.x / rx, d.y / ry, d.z / rz).normalize().add(V(0, 0.16, -0.34)).normalize();
                    var L = len * (0.86 + 0.28 * ((i * 7) % 5) / 4);
                    k.add(bone, new THREE.ConeBufferGeometry(0.0085, L, 5, 1, true), function (x, yy, z) { return TIP; },
                        new THREE.Matrix4().compose(V(cx + d.x * rx, cy + d.y * ry, cz + d.z * rz).addScaledVector(out, L * 0.32),
                            new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), out), V(1, 1, 1)));
                    // Dark at the root and pale at the point.
                    var c = k.c, from = c.length - 12 * 3, root = new THREE.Color(SPINE).convertSRGBToLinear();
                    for (var q = 6; q < 12; q++) { c[from + q * 3] = root.r * 0.8; c[from + q * 3 + 1] = root.g * 0.8; c[from + q * 3 + 2] = root.b * 0.8; }
                }
            }
            k.bone('body', null, 0, 0, 0);
            k.add('body', turned([[0, 0.012], [0.058, 0.014], [0.088, 0.050], [0.086, 0.095], [0.066, 0.140], [0.040, 0.165], [0, 0.172]]),
                function (x, y, z) { return blend(SPINE, 0xf6e3c6, (z - 0.006 - 0.25 * Math.abs(x)) / 0.02); }, at(0, 0, 0, 1, 1, 0.95));
            spines('body', 0, 0.086, -0.004, 0.088, 0.082, 0.082, 160, 0.036, function (d) { return d.z < 0.10 && d.y > -0.72; });
            [-1, 1].forEach(function (s) {
                k.add('body', ball(0.024), PINK, at(s * 0.040, 0.012, 0.052, 1, 0.55, 1.55, 0, s * 0.25));
                var arm = 'arm' + (s < 0 ? 'R' : 'L');
                k.bone(arm, 'body', s * 0.070, 0.112, 0.040);
                k.add(arm, tube([[0, 0, 0], [s * 0.012, -0.030, 0.018], [-s * 0.006, -0.056, 0.026]], 0.0135, 8), FUR);
                k.add(arm, ball(0.0155, 12, 9), PINK, at(-s * 0.007, -0.060, 0.028));
            });
            k.bone('head', 'body', 0, 0.150, 0.010);
            k.add('head', ball(1, 26, 18), function (x, y, z) { return z > -0.01 ? FUR : SPINE; }, at(0, 0.044, 0.004, 0.082, 0.070, 0.072));
            // The snout, tipped up, with a nose on the end of it.
            k.add('head', turned([[0, 0.066], [0.014, 0.060], [0.026, 0.034], [0.040, 0.0], [0, -0.004]].reverse(), 20), 0xf6e3c6, at(0, 0.026, 0.056, 1, 1, 0.86, Math.PI / 2 - 0.12));
            k.add('head', ball(0.0165), NOSE, at(0, 0.036, 0.122, 1.1, 0.9, 0.85));
            spines('head', 0, 0.048, -0.004, 0.084, 0.074, 0.072, 140, 0.038, function (d) { return d.z < 0.12 + 0.30 * Math.max(0, d.y - 0.55) && d.y > -0.5; });
            [-1, 1].forEach(function (s) {
                k.add('head', ball(0.021), PINK, at(s * 0.074, 0.078, 0.022, 0.9, 1, 0.5, 0, s * 0.4));
                eye(k, s, 'head', s * 0.036, 0.070, 0.060, 0.034, 0.22, 0xcfa678);
            });
            // The mouth is under the snout.
            k.bone('face', 'head', 0, 0.014, 0.020);
            mouth(k, 'face', -0.012, 0.62, 0.060, 0.050, 0.062, 0x5b3a28, 0.030);
            // What a day on the course leaves in your back: a ball, and two tees.
            k.add('head', ball(0.024, 18, 13), 0xfbfbf6, at(0.050, 0.128, -0.022));
            [[-0.052, 0.118, -0.020, 0xe8432e, 0.5], [-0.026, 0.134, -0.030, 0xf2c230, 0.2]].forEach(function (t) {
                k.add('head', turned([[0, -0.026], [0.0035, -0.020], [0.0040, 0.012], [0.0105, 0.022], [0.0105, 0.026], [0, 0.0265]], 10), t[3], at(t[0], t[1], t[2], 1, 1, 1, -0.3, 0, t[4]));
            });
            // Curled up: all spines and nothing else. No size until it is.
            k.bone('curl', null, 0, 0.088, 0);
            k.add('curl', ball(0.080), SPINE);
            spines('curl', 0, 0, 0, 0.082, 0.082, 0.082, 160, 0.036, function () { return true; });
        },

        goose: function (k) {
            var BACK = 0x7a6552, BREAST = 0xd9cbb4, BLACK = 0x1b1b1f, WHITE = 0xf7f4ea, FEET = 0x33302e;
            k.bone('body', null, 0, 0, 0);
            // An egg on its side, breast up and tail down behind.
            k.add('body', ball(1, 40, 28), function (x, y, z) {
                var v = z * 0.7 - y * 0.55 - 0.9 * Math.abs(x) + 0.060;
                return z < -0.085 ? (y > 0.105 ? BLACK : WHITE) : blend(blend(BACK, 0x5f4d3b, Math.sin(y * 210 + z * 60) * 1.4 - 0.4), BREAST, (v - 0.022) / 0.028);
            }, at(0, 0.112, -0.012, 0.080, 0.074, 0.112, -0.30));
            k.add('body', new THREE.ConeBufferGeometry(0.036, 0.075, 12), BLACK, at(0, 0.098, -0.128, 1, 1, 0.45, -1.75));
            [-1, 1].forEach(function (s) {
                k.add('body', new THREE.CylinderBufferGeometry(0.0075, 0.0075, 0.055, 8), FEET, at(s * 0.036, 0.028, 0.004));
                k.add('body', new THREE.CylinderBufferGeometry(0.004, 0.034, 0.007, 3, 1).rotateY(Math.PI), FEET, at(s * 0.038, 0.005, 0.026, 1, 1, 1.25, 0, s * 0.2));
                var w = 'arm' + (s < 0 ? 'R' : 'L');
                k.bone(w, 'body', s * 0.070, 0.142, 0.020);
                k.add(w, ball(1, 16, 12), function (x, y, z) { return z < -0.085 ? BLACK : Math.sin(z * 150 + y * 40) > 0.4 ? 0x5b4a3a : BACK; }, at(s * 0.006, -0.028, -0.050, 0.016, 0.044, 0.082, -0.20));
            });
            // The neck: three joints, and a sleeve that bends over them.
            k.bone('neck0', 'body', 0, 0.150, 0.066);
            k.bone('neck1', 'neck0', 0, 0.050, 0.004);
            k.bone('neck2', 'neck1', 0, 0.050, 0);
            var N = [['neck0', 'neck1', -0.02, 0.05], ['neck1', 'neck2', 0, 0.05]];
            k.add('neck0', turned([[0, -0.030], [0.040, -0.024], [0.034, 0.0], [0.024, 0.030], [0.021, 0.050], [0, 0.056]], 18), function (x, y) { return blend(BREAST, BLACK, (y + 0.014) / 0.012); });
            k.add('neck0', turned([[0.0235, 0.026], [0.0225, 0.034], [0.0205, 0.054], [0.019, 0.066]], 18), BLACK, null, 'neck1', function (x, y) { return ease((y - 0.026) / 0.04); });
            k.add('neck1', turned([[0.019, 0], [0.0195, 0.014], [0.019, 0.030], [0.019, 0.048], [0.021, 0.066]], 18), BLACK, null, 'neck2', function (x, y) { return ease((y - 0.026) / 0.04); });
            k.add('neck1', ball(0.0195, 14, 10), BLACK);
            k.bone('head', 'neck2', 0, 0.022, 0.004);
            k.add('head', ball(1, 36, 28), function (x, y, z) { return blend(BLACK, WHITE, Math.min((0.020 - 0.25 * Math.abs(z) - y) / 0.007, (Math.abs(x) - 0.010) / 0.007)); }, at(0, 0.012, 0.004, 0.041, 0.038, 0.045));
            // The bill: the top half is the head's and the bottom half is a jaw.
            k.add('head', turned([[0, 0.058], [0.011, 0.054], [0.015, 0.036], [0.019, 0.010], [0.021, -0.006], [0, -0.008]].reverse(), 16), 0x2a2a30, at(0, 0.006, 0.042, 1, 1, 0.55, Math.PI / 2 + 0.10));
            k.bone('jaw', 'head', 0, 0.000, 0.036);
            k.add('jaw', turned([[0, 0.054], [0.010, 0.050], [0.014, 0.034], [0.017, 0.006], [0, 0]].reverse(), 16), function (x, y) { return y > 0.0005 ? 0xd4606a : 0x232328; }, at(0, -0.002, 0.004, 1, 1, 0.30, Math.PI / 2 + 0.06));
            [-1, 1].forEach(function (s) { eye(k, s, 'head', s * 0.024, 0.036, 0.024, 0.030, 0.42, 0x3b3b42); });
            // A flat cap, because somebody has standards.
            k.add('head', ball(1, 24, 12), 0xb93240, at(0, 0.064, -0.010, 0.042, 0.015, 0.044, 0.10));
            k.add('head', ball(1, 18, 8), 0x8e2430, at(0, 0.059, 0.026, 0.030, 0.006, 0.026, 0.20));
            k.add('head', ball(0.0055, 8, 6), 0xf2d15a, at(0, 0.080, -0.010));
        }
    };

    /* ── what it can be told to do ─────────────────────────────────────── */

    /* Every number a pose has, as it is when nothing is going on:
       up       metres off the ground         sq     squash (+) or stretch (-)
       lean     forward, radians              roll   to one side
       turn     round to its own left         flip   end over end, turns
       nod, yaw, tip   the head: down, round, to one side
       armL, armR      0 hanging … 1 straight up        flap   wings beating
       hide     both paws over its eyes
       open     the mouth, 0–1                smile  1 up … -1 down
       lid      the upper lid, 0 open … 1 shut          low    the lower one
       mood     the lids' slant, 1 cross … -1 worried
       neck     1 drawn up … -1 let down      reach  the neck forward
       curl     rolled up in a ball           spin   that ball, turns
       puff, tongue, fly    the frog's own                    */
    var REST = { up: 0, sq: 0, lean: 0, roll: 0, turn: 0, flip: 0, nod: 0, yaw: 0, tip: 0, armL: 0, armR: 0, flap: 0, open: 0, smile: 1,
                 lid: 0.12, low: 0, mood: 0, neck: 0, reach: 0, curl: 0, spin: 0, puff: 0, tongue: 0, fly: 0, hide: 0 };
    var KEYS = Object.keys(REST);
    // These are where they are said to be; the rest are eased towards.
    var EXACT = { up: 1, flip: 1, spin: 1, tongue: 1, fly: 1 };

    /* An act: how long it lasts, what it sounds like and when, and the pose at
       a time. `s` is which way the middle of the screen is, 1 to its left. */
    var ACTS = {
        frog: {
            joy: { dur: 1.7, say: [[0.15, 'ribbit']], at: function (t) {
                var h = hops(t, 0.1, 1.5, 3);
                return { up: 0.075 * h, sq: 0.16 * (1 - h) - 0.12 * h, armL: 0.9, armR: 0.9, open: 0.9, low: 0.35, lid: 0, nod: -0.2 };
            } },
            ace: { dur: 2.4, say: [[0.2, 'ribbit'], [1.45, 'ribbit']], at: function (t) {
                var h = hops(t, 0.25, 1.15, 1), g = hops(t, 1.3, 2.2, 2);
                return { up: 0.17 * h + 0.06 * g, flip: -span(t, 0.30, 1.10), sq: 0.24 * hold(t, 0, 0.2, 0.22, 0.3) + 0.22 * hold(t, 1.1, 1.18, 1.2, 1.35), armL: 1, armR: 1, open: 1, low: 0.4, lid: 0 };
            } },
            // It turns round and gives you a long look.
            bad: { dur: 2.8, say: [[1.5, 'croak']], at: function (t, s) {
                var w = hold(t, 0.1, 0.5, 2.3, 2.8);
                return { lid: 0.12 + 0.44 * w, smile: -1, yaw: -0.35 * s * w, tip: 0.12 * s * w, puff: 1.2 * hold(t, 1.35, 1.6, 1.8, 2.1), sq: 0.05 * w };
            } },
            // The water is where it lives. It could not be happier for you.
            splash: { dur: 2.3, say: [[0.2, 'ribbit'], [0.75, 'ribbit'], [1.3, 'ribbit']], at: function (t) {
                return { open: 0.45 + 0.4 * Math.abs(Math.sin(t * 9)), low: 0.55, lid: 0.12, sq: 0.07 * Math.sin(t * 18), armL: 0.35 + 0.35 * Math.sin(t * 9), armR: 0.35 - 0.35 * Math.sin(t * 9), roll: 0.10 * Math.sin(t * 4.5), nod: -0.25 };
            } },
            meh: { dur: 1.5, say: [[0.5, 'croak']], at: function (t) { return { puff: 1.1 * hold(t, 0.4, 0.6, 0.8, 1.1), lid: 0.35, smile: 0.4 }; } },
            poke: { dur: 0.9, say: [[0, 'ribbit']], at: function (t) { return { up: 0.06 * hops(t, 0, 0.45, 1), sq: 0.2 * hold(t, 0.45, 0.5, 0.52, 0.8), lid: 0, open: 0.7, armL: 0.6, armR: 0.6 }; } },
            // A fly, and then no fly.
            idle: { dur: 3.6, at: function (t) {
                var zap = hold(t, 2.0, 2.06, 2.10, 2.20), gulp = hold(t, 2.3, 2.45, 2.9, 3.2);
                return { fly: t < 2.08 ? span(t, 0, 0.3) : 0, tongue: zap, open: 0.8 * hold(t, 1.9, 1.98, 2.15, 2.3), lid: gulp ? 0.75 * gulp : 0, low: 0.5 * gulp, puff: 0.9 * gulp, nod: -0.10 };
            } }
        },
        hedgehog: {
            joy: { dur: 1.7, say: [[0.1, 'squeak'], [0.7, 'squeak']], at: function (t) {
                return { armL: 0.95, armR: 0.95, up: 0.05 * hops(t, 0.1, 1.5, 4), roll: 0.13 * Math.sin(t * 14), open: 0.9, low: 0.35, lid: 0, nod: -0.2 };
            } },
            // Rolls itself up, goes round and round on the spot, and comes out of it with its arms up.
            ace: { dur: 2.6, say: [[0.1, 'squeak'], [1.55, 'squeak'], [1.9, 'squeak']], at: function (t) {
                return { curl: hold(t, 0.15, 0.3, 1.4, 1.5), spin: 3 * span(t, 0.2, 1.5), up: 0.10 * hops(t, 0.2, 1.5, 2) + 0.05 * hops(t, 1.6, 2.4, 2), armL: 1, armR: 1, open: 1, low: 0.4, lid: 0 };
            } },
            // Curled up, shaking; a look out; no; and out again.
            bad: { dur: 3.4, say: [[0.05, 'eep']], at: function (t) {
                var c = Math.max(hold(t, 0.1, 0.22, 1.25, 1.4), hold(t, 1.85, 1.95, 2.5, 2.65));
                return { curl: c, roll: 0.10 * Math.sin(t * 46) * c, mood: -1, lid: 0.25, smile: -1, sq: 0.10, armL: 0.35, armR: 0.35 };
            } },
            // Paws over its eyes.
            splash: { dur: 2.4, say: [[0.05, 'eep']], at: function (t) {
                var w = hold(t, 0.05, 0.2, 1.7, 2.1), peep = hold(t, 0.9, 1.0, 1.35, 1.5);
                return { hide: w * (1 - 0.35 * peep), lid: 1 - 0.9 * peep * w - 0.7 * (1 - w), low: 0.2 * w, mood: -1, smile: -1, nod: 0.22 * w };
            } },
            meh: { dur: 1.6, say: [[0.4, 'squeak']], at: function (t) { return { armR: 0.75 * hold(t, 0.2, 0.45, 1.1, 1.4), tip: -0.14, smile: 0.7, lid: 0.1, mood: -0.4 }; } },
            poke: { dur: 1.0, say: [[0, 'squeak']], at: function (t) { return { roll: 0.16 * Math.sin(t * 26) * (1 - t), armL: 0.5, armR: 0.5, low: 0.6, open: 0.8, up: 0.03 * hops(t, 0, 0.3, 1) }; } },
            // Something smells good over there. And over there.
            idle: { dur: 3.4, at: function (t, s) {
                return { yaw: 0.55 * s * Math.sin(t / 3.4 * TAU), nod: -0.18 + 0.05 * Math.sin(t * 24), tip: 0.06 * Math.sin(t * 24), lid: 0.35 };
            } }
        },
        goose: {
            joy: { dur: 1.8, say: [[0.2, 'honk'], [0.75, 'honk']], at: function (t) {
                return { neck: 0.9, armL: 0.75, armR: 0.75, flap: 1, open: hold(t, 0.15, 0.22, 0.4, 0.5) + hold(t, 0.7, 0.77, 0.95, 1.05), nod: -0.35, up: 0.015 * hops(t, 0.1, 1.6, 5), lid: 0 };
            } },
            // It leaves the ground.
            ace: { dur: 2.8, say: [[0.1, 'honk'], [0.6, 'honk'], [1.1, 'honk'], [1.6, 'honk']], at: function (t) {
                return { up: 0.13 * hold(t, 0.2, 0.9, 1.8, 2.5) + 0.01 * Math.sin(t * 20) * hold(t, 0.5, 0.8, 1.8, 2.2), neck: 1, armL: 0.9, armR: 0.9, flap: 1.3, open: Math.max(0, Math.sin(t * 12.5)), nod: -0.4, lean: -0.15, lid: 0 };
            } },
            // Its neck comes round until it is looking straight at you, and it shakes its head.
            bad: { dur: 3.2, say: [[2.3, 'grunt']], at: function (t, s) {
                var w = hold(t, 0.1, 0.8, 2.6, 3.1);
                return { reach: 0.85 * w, neck: -0.35 * w, yaw: 0.32 * Math.sin((t - 1.0) * 7) * hold(t, 1.0, 1.1, 2.0, 2.2), lid: 0.10 + 0.40 * w, mood: 0.9 * w, tip: 0.10 * s * w };
            } },
            splash: { dur: 2.0, say: [[0.2, 'honk'], [0.55, 'honk'], [0.9, 'honk']], at: function (t) {
                return { reach: 0.5, neck: 0.3, open: Math.max(0, Math.sin(t * 18)) * hold(t, 0.1, 0.2, 1.1, 1.2), mood: 1, lid: 0.28, armL: 0.4, armR: 0.4, flap: 0.5, nod: -0.05 };
            } },
            meh: { dur: 1.7, say: [[0.5, 'grunt']], at: function (t, s) { return { yaw: 0.75 * s * hold(t, 0.1, 0.4, 1.2, 1.6), nod: -0.22, lid: 0.5, neck: 0.4 }; } },
            poke: { dur: 1.1, say: [[0.05, 'honk']], at: function (t) { return { neck: 1, open: hold(t, 0, 0.08, 0.3, 0.45), lid: 0, armL: 0.5, armR: 0.5, flap: 0.8, mood: 0.6, up: 0.02 * hops(t, 0, 0.3, 1) }; } },
            // Something in the grass.
            idle: { dur: 3.4, at: function (t) {
                var w = hold(t, 0.2, 0.7, 2.3, 2.9);
                return { neck: -1 * w, reach: 1.0 * w, nod: (0.35 + 0.25 * Math.abs(Math.sin(t * 8))) * w, open: 0.4 * Math.max(0, Math.sin(t * 16)) * w };
            } }
        }
    };

    /* ── one of them ───────────────────────────────────────────────────── */

    // Asked for less movement, it answers with its face and stays put.
    var STILL = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var EVERY = 11, DOZE = 50;        // seconds: a thing to do while waiting, and then a nap

    function make(id) {
        var k = new Kit(), kind = MAKE[id] ? id : 'frog';
        MAKE[kind](k);
        var root = new THREE.Group(), mesh = k.mesh();
        // What it stands on: a soft dark round, since the turf behind it is miles away.
        var shade = new THREE.Mesh(new THREE.CircleBufferGeometry(0.125, 28).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0x050a04, transparent: true, opacity: 0.34, depthWrite: false, fog: false }));
        shade.position.y = 0.001;
        shade.renderOrder = -1;
        root.add(shade);
        root.add(mesh);
        var pupils = ['R', 'L'].map(function (n) { return { bone: k.by['pupil' + n], x: 0, y: -1, vx: 0, vy: 0 }; });
        var now = {}, want = {}, A = { id: kind, root: root, mesh: mesh, act: null, look: null, side: 1, t: Math.random() * 9, waited: 0, tense: 0, onSay: null, still: STILL };
        KEYS.forEach(function (n) { now[n] = REST[n]; });
        var blink = 2, wasUp = 0, wasV = 0;

        A.play = function (name) {
            var a = ACTS[kind][name];
            if (!a) return;
            A.act = { a: a, name: name, t: 0, said: 0 };
            A.waited = 0;
        };
        A.tick = function (dt) {
            dt = clamp(dt || 0, 0, 0.1);
            A.t += dt;
            KEYS.forEach(function (n) { want[n] = REST[n]; });
            var a = A.act, n;
            if (a) {
                a.t += dt;
                var says = a.a.say || [];
                while (a.said < says.length && a.t >= says[a.said][0]) { if (A.onSay) A.onSay(says[a.said][1]); a.said++; }
                if (a.t >= a.a.dur) A.act = a = null;
                else { var p = a.a.at(a.t, A.side); for (n in p) want[n] = p[n]; }
            }
            if (!a) {
                if (A.look || A.tense) A.waited = 0; else A.waited += dt;
                var nap = span(A.waited, DOZE, DOZE + 3);
                // Breathing, and looking about.
                want.sq = 0.012 * Math.sin(A.t * (nap > 0.5 ? 1.5 : 2.4)) * (1 + 1.5 * nap);
                want.tip = 0.05 * Math.sin(A.t * 0.7);
                want.puff = kind === 'frog' ? 0.22 + 0.18 * Math.sin(A.t * 5) : 0;
                want.lid = REST.lid + 0.88 * nap;
                want.nod = 0.30 * nap;
                want.neck = -0.8 * nap;
                if (A.look) { want.yaw = 0.45 * A.look.x; want.nod = -0.30 * A.look.y; want.lid = 0; want.neck = 0.6; }
                // A swing going back: down it goes, eyes on the ball.
                if (A.tense) { want.sq = 0.14 * A.tense; want.lid = 0; want.neck = -0.5 * A.tense; want.yaw = 0.45 * A.side; want.armL = want.armR = kind === 'goose' ? 0 : 0.4 * A.tense; want.smile = 0.4; }
                else if (!A.look && A.waited > EVERY && A.waited < DOZE && A.waited % EVERY < dt) { var w = A.waited; A.play('idle'); A.waited = w; }
            }
            if (A.still) { want.up = want.flip = want.spin = want.roll = want.flap = 0; }
            // A blink, now and then, whatever else is going on.
            blink -= dt;
            if (blink < 0) blink = 1.8 + Math.random() * 3.5;
            var soft = 1 - Math.pow(3e-7, dt);
            KEYS.forEach(function (n) { now[n] = EXACT[n] ? want[n] : now[n] + (want[n] - now[n]) * soft; });
            pose(k.by, now, A.t, blink < 0.11 ? 1 : 0);
            shade.material.opacity = 0.34 * (1 - clamp(now.up * 4, 0, 0.7));
            shade.scale.setScalar(1 - clamp(now.up * 2, 0, 0.4));

            // The pupils are loose: they swing, fall, and are thrown about by a hop.
            var vy = dt ? (now.up - wasUp) / dt : 0, kick = clamp((wasV - vy) * 6, -9, 9);
            wasUp = now.up; wasV = vy;
            var tx = 0, ty = -0.75;
            if (A.look) { tx = A.look.x; ty = A.look.y; }
            else if (A.tense) { tx = A.side; ty = -0.4; }
            else if (a && a.name === 'bad' && kind !== 'hedgehog') { tx = 0; ty = 0; }
            else if (now.fly) { tx = 0; ty = -0.9; }
            pupils.forEach(function (e, i) {
                e.vy += kick * (i ? 1 : 0.8); e.vx += kick * (i ? 0.3 : -0.3) - now.yaw * dt * 6;
                for (var s = Math.max(1, Math.ceil(dt / 0.02)), q = 0; q < s; q++) G3.bag.loose(e, tx, ty, dt / s);
                e.bone.rotation.set(-e.y * 0.46, e.x * 0.46, 0);
            });
        };
        A.dispose = function () { mesh.geometry.dispose(); mesh.material.dispose(); if (mesh.skeleton.dispose) mesh.skeleton.dispose(); shade.geometry.dispose(); shade.material.dispose(); };
        A.tick(0);
        return A;
    }

    // The bones, from the numbers.
    function pose(b, P, t, blink) {
        var wide = 1 + P.sq * 0.6, tall = 1 - P.sq, away = b.curl ? 1 - span(P.curl, 0.35, 0.65) : 1;
        b.body.position.y = P.up;
        b.body.scale.set(wide * away || 1e-4, tall * away || 1e-4, wide * away || 1e-4);
        b.body.rotation.set(P.lean + P.flip * TAU, P.turn, P.roll);
        // End over end about the middle, not the feet.
        if (P.flip) { var a = P.flip * TAU, m = 0.12; b.body.position.y = P.up + m - m * Math.cos(a); b.body.position.z = -m * Math.sin(a); } else b.body.position.z = 0;
        if (b.curl) {
            var c = span(P.curl, 0.35, 0.65) || 1e-4;
            b.curl.scale.setScalar(c);
            b.curl.position.set(P.roll * 0.08, 0.088 + P.up, 0);
            b.curl.rotation.set(P.spin * TAU, 0, P.roll);
        }
        if (b.neck0) {
            // Drawn up it is a stick; let down it folds forward from the breast.
            b.neck0.rotation.set(0.30 - 0.26 * P.neck + 0.75 * P.reach, P.yaw * 0.3, P.tip * 0.5);
            b.neck1.rotation.set(-0.42 + 0.36 * P.neck + 0.30 * P.reach - 0.15 * Math.min(0, P.neck), P.yaw * 0.3, P.tip * 0.5);
            b.neck2.rotation.set(0.10 - 0.10 * P.neck - 0.75 * P.reach, P.yaw * 0.4, 0);
            b.head.rotation.set(P.nod + 0.02, 0, P.tip);
            b.jaw.rotation.x = 0.55 * P.open;
        } else {
            b.head.rotation.set(P.nod, P.yaw, P.tip);
            b.smile.scale.setScalar(P.smile < 0 ? 1e-4 : 1);
            b.frown.scale.setScalar(P.smile < 0 ? 1 : 1e-4);
            b.gape.scale.set(P.open > 0.03 ? 0.7 + 0.3 * P.open : 1e-4, P.open > 0.03 ? P.open : 1e-4, 1);
        }
        ['L', 'R'].forEach(function (n) {
            var s = n === 'L' ? 1 : -1, r = P['arm' + n];
            if (b.neck0) b['arm' + n].rotation.set(0, s * 0.25 * r, s * (1.9 * r + 0.75 * P.flap * r * Math.sin(t * 30)));
            else {
                b['arm' + n].rotation.set(-2.1 * r - 2.45 * P.hide, 0, s * (0.55 * Math.sin(Math.min(1, r) * Math.PI * 0.75) - 0.40 * P.hide));
                b['arm' + n].scale.setScalar(1 + 0.55 * P.hide);
            }
            /* The lids: 0 is folded back over the top of the eye and 1 is shut.
               Slanted in for cross and out for worried. */
            var shut = Math.max(blink, P.lid);
            b['lid' + n].rotation.set(-1.25 + 2.15 * shut, 0, 0);
            b['lid' + n].rotation.order = 'ZXY';
            b['lid' + n].rotation.z = s * 0.42 * P.mood;
            b['low' + n].rotation.set(1.35 - 1.5 * Math.max(P.low, 0.4 * blink), 0, 0);
        });
        if (b.puff) {
            b.puff.scale.setScalar(0.55 + 0.75 * P.puff);
            b.tongue.scale.set(P.tongue ? 1 : 1e-4, P.tongue ? 1 : 1e-4, P.tongue || 1e-4);
            b.fly.scale.setScalar(P.fly || 1e-4);
            b.fly.position.set(0.045 * Math.sin(t * 5) * (1 - P.tongue), -0.004 + 0.025 * Math.sin(t * 7.3), 0.20);
        }
    }

    G3.critter = {
        make: make,
        KINDS: Object.keys(MAKE),
        ACTS: ACTS,
        TALL: 0.30                    // about how high they stand, metres
    };
})(window.G3);
