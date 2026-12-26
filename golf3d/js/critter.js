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
   of numbers (REST names them all), which `pose` eases towards. They share
   the numbers and not the acts, so that each is somebody:
     the frog lives in the water hazard and is delighted when you find it,
     the hedgehog is on your side and cannot bear to look,
     the goose has seen better golf,
     the old shoe has walked every course there is and would rather dance,
     the oracle knows how this one ends, and is usually mistaken.
   Each has a turn of its own with a prop or two (`trick`, and what `splash` and
   `sand` have grown into): the frog dives and comes up with a ball on its head,
   the goose swallows one out of the bag and lays it. The props are parts of the
   same mesh on bones of no size, so they cost no draw. All of it is for show:
   nothing here can reach the ball in play, the score or the save.
   The last two are the owner's as well: "Can you have some other kind of animal
   or thing as well? Golf show? ... Something more abstract? Oracle of balls?" */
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

    // One function for them all, so that they share a program.
    function sinks(shader) {
        shader.uniforms.uFloor = this.userData.floor;
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHigh;')
            .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvHigh = transformed.y;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFloor;\nvarying float vHigh;')
            .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vHigh < uFloor) discard;');
    }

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
        var mat = new THREE.MeshStandardMaterial({
            vertexColors: true, skinning: true, roughness: 0.62, metalness: 0, fog: false
        });
        // Nothing is drawn under `floor`: what is in the pond has gone from sight.
        mat.userData.floor = { value: -9 };
        mat.onBeforeCompile = sinks;
        var m = new THREE.SkinnedMesh(g, mat);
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
        var n = side < 0 ? 'R' : side ? 'L' : 'C', white = k.bone('eye' + n, bone, x, y, z);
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
        // A second, smaller light low on the other side: with one alone it stares.
        k.add('pupil' + n, new THREE.SphereBufferGeometry(r * 1.06, 8, 2, 0, TAU, 0, 0.085).rotateX(Math.PI / 2 + 0.27).rotateY(0.25), 0xc9d2da);
        [['lid', 1], ['low', -1]].forEach(function (l) {
            k.bone(l[0] + n, 'eye' + n, 0, 0, 0);
            var g = new THREE.SphereBufferGeometry(r * 1.10, 20, 8, 0, TAU, 0, Math.PI / 2);
            if (l[1] < 0) g.rotateX(Math.PI);
            k.add(l[0] + n, g, lid);
        });
        // Shut, the third eye was a bump: a dark edge makes a lid of it.
        if (!side) k.add('lid' + n, new THREE.TorusBufferGeometry(r * 1.12, r * 0.07, 5, 18, Math.PI * 0.72).rotateZ(Math.PI * 0.14).rotateX(Math.PI / 2 - 0.85), 0x3a3550);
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

    /* ── props: each on a bone of no size until an act has a use for it ── */

    var BALL_R = 0.022;
    // A striped range ball, so that nobody takes it for the one in play.
    function golfBall(k, bone, parent, x, y, z) {
        k.bone(bone, parent, x, y, z);
        k.add(bone, ball(BALL_R, 16, 12), function (px, py) { return Math.abs(py) < 0.0050 ? 0xd8433f : 0xfbfbf6; });
    }
    // A round of water with a pale rim, 1 across the radius.
    function pool(k) {
        k.bone('pool', null, 0, 0.003, 0);
        k.add('pool', new THREE.RingBufferGeometry(0.001, 1, 30, 5).rotateX(-Math.PI / 2), function (x, y, z) {
            var r = Math.hypot(x, z);
            return r > 0.9 ? 0xd6eef2 : blend(0x2f86a8, 0x5fb6cc, r);
        });
    }
    // A stream, 1 long, hanging from its bone and wider at the foot.
    function stream(k, bone, ink) {
        k.bone(bone, null, 0, 0, 0);
        k.add(bone, new THREE.CylinderBufferGeometry(0.015, 0.026, 1, 10, 4), function (x, y, z) { return blend(ink, 0xffffff, 0.35 * (0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 3 + y * 9))); }, at(0, -0.5, 0));
    }

    /* ── the five of them ─────────────────────────────────────────────── */

    var MAKE = {
        frog: function (k) {
            var SKIN = 0x6fb53a, DARK = 0x4b8f2c, PALE = 0xe4eeb0;
            k.bone('body', null, 0, 0, 0);
            k.add('body', turned([[0, 0.008], [0.062, 0.012], [0.094, 0.045], [0.092, 0.090], [0.070, 0.135], [0.045, 0.165], [0, 0.175]]),
                function (x, y, z) { return blend(SKIN, PALE, (z - 0.030 - 0.35 * Math.abs(x)) / 0.016); }, at(0, 0, 0, 1, 1, 0.92));
            [-1, 1].forEach(function (s) {
                // A folded back leg and a long flat foot with round toes.
                k.add('body', ball(0.05), SKIN, at(s * 0.088, 0.047, -0.004, 0.72, 0.92, 1.25, 0, s * 0.35));
                k.add('body', ball(0.03), DARK, at(s * 0.108, 0.012, 0.056, 0.8, 0.36, 1.7, 0, s * 0.45));
                [-1, 0, 1].forEach(function (t) { k.add('body', ball(0.0125, 10, 8), DARK, at(s * 0.128 + t * 0.021, 0.010, 0.106 - Math.abs(t) * 0.010, 1, 0.75, 1.15)); });
                var arm = 'arm' + (s < 0 ? 'R' : 'L');
                k.bone(arm, 'body', s * 0.066, 0.118, 0.034);
                k.add(arm, tube([[0, 0, 0], [s * 0.018, -0.045, 0.026], [s * 0.004, -0.098, 0.034]], 0.0135, 8), SKIN);
                k.add(arm, ball(0.0185, 12, 9), SKIN, at(-s * 0.002, -0.002, 0, 1, 1.15, 1));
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
            // Spots, down its back and between the eyes, and a blush.
            [[0.030, 0.130, -0.052, 0.017], [-0.034, 0.112, -0.062, 0.021], [0.044, 0.085, -0.068, 0.019], [-0.012, 0.078, -0.082, 0.014], [-0.052, 0.062, -0.066, 0.013], [0.012, 0.150, -0.036, 0.011]].forEach(function (d) {
                k.add('body', ball(1, 12, 8), DARK, at(d[0], d[1], d[2], d[3], d[3], 0.007, 0.35, Math.atan2(d[0], d[2])));
            });
            [-1, 1].forEach(function (s) { k.add('head', ball(1, 12, 8), 0xe8a07e, at(s * 0.080, 0.045, 0.054, 0.013, 0.009, 0.005, 0, s * 0.9)); });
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
            // Its pond, the splash it makes, and what it finds down there.
            pool(k);
            k.bone('crown', null, 0, 0, 0);
            for (i = 0; i < 11; i++) k.add('crown', ball(i % 2 ? 0.10 : 0.075, 7, 6), i % 3 ? 0x9fd8e6 : 0xe8f7fa, at(Math.sin(i / 11 * TAU) * (i % 2 ? 1 : 0.7), i % 2 ? 0.6 : 1, Math.cos(i / 11 * TAU) * (i % 2 ? 1 : 0.7)));
            golfBall(k, 'held', 'head', 0, 0.138, -0.012);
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
                k.add('body', ball(0.024, 12, 9), PINK, at(s * 0.040, 0.012, 0.052, 1, 0.55, 1.55, 0, s * 0.25));
                var arm = 'arm' + (s < 0 ? 'R' : 'L');
                k.bone(arm, 'body', s * 0.070, 0.112, 0.040);
                k.add(arm, tube([[0, 0, 0], [s * 0.012, -0.030, 0.018], [-s * 0.006, -0.056, 0.026]], 0.0135, 8), FUR);
                k.add(arm, ball(0.0175, 10, 8), FUR, at(-s * 0.002, -0.002, 0, 1, 1.15, 1));
                k.add(arm, ball(0.0155, 10, 8), PINK, at(-s * 0.007, -0.060, 0.028));
            });
            k.bone('head', 'body', 0, 0.150, 0.010);
            k.add('head', ball(1, 26, 18), function (x, y, z) { return z > -0.01 ? FUR : SPINE; }, at(0, 0.044, 0.004, 0.082, 0.070, 0.072));
            // The snout, tipped up, with a nose on the end of it.
            k.add('head', turned([[0, 0.066], [0.014, 0.060], [0.026, 0.034], [0.040, 0.0], [0, -0.004]].reverse(), 20), 0xf6e3c6, at(0, 0.026, 0.056, 1, 1, 0.86, Math.PI / 2 - 0.12));
            k.add('head', ball(0.0165, 12, 9), NOSE, at(0, 0.036, 0.122, 1.1, 0.9, 0.85));
            spines('head', 0, 0.048, -0.004, 0.084, 0.074, 0.072, 140, 0.038, function (d) { return d.z < 0.12 + 0.30 * Math.max(0, d.y - 0.55) && d.y > -0.5; });
            [-1, 1].forEach(function (s) {
                k.add('head', ball(0.021, 12, 9), PINK, at(s * 0.074, 0.078, 0.022, 0.9, 1, 0.5, 0, s * 0.4));
                eye(k, s, 'head', s * 0.036, 0.070, 0.060, 0.034, 0.22, 0xcfa678);
                k.add('head', ball(1, 10, 8), 0xeaa58c, at(s * 0.060, 0.026, 0.050, 0.013, 0.009, 0.005, 0, s * 0.85));
            });
            // The mouth is under the snout.
            k.bone('face', 'head', 0, 0.014, 0.020);
            mouth(k, 'face', -0.012, 0.62, 0.060, 0.050, 0.062, 0x5b3a28, 0.030);
            // What a day on the course leaves in your back: a ball, and two tees.
            k.add('head', ball(0.024, 12, 9), 0xfbfbf6, at(0.050, 0.128, -0.022));
            [[-0.052, 0.118, -0.020, 0xe8432e, 0.5], [-0.026, 0.134, -0.030, 0xf2c230, 0.2]].forEach(function (t) {
                k.add('head', turned([[0, -0.026], [0.0035, -0.020], [0.0040, 0.012], [0.0105, 0.022], [0.0105, 0.026], [0, 0.0265]], 10), t[3], at(t[0], t[1], t[2], 1, 1, 1, -0.3, 0, t[4]));
            });
            // Curled up: all spines and nothing else. No size until it is.
            k.bone('curl', null, 0, 0.088, 0);
            k.add('curl', ball(0.080, 12, 9), SPINE);
            spines('curl', 0, 0, 0, 0.082, 0.082, 0.082, 135, 0.036, function () { return true; });
            golfBall(k, 'ball', null, 0, 0, 0);
            // A sandcastle: a keep, two towers and a flag.
            var SAND = 0xe3c489, DAMP = 0xc9a566;
            k.bone('castle', null, 0, 0, 0);
            k.add('castle', new THREE.CylinderBufferGeometry(0.058, 0.074, 0.014, 18), DAMP, at(0, 0.007, 0));
            k.add('castle', new THREE.CylinderBufferGeometry(0.030, 0.036, 0.066, 12), SAND, at(0, 0.046, -0.004));
            [-1, 1].forEach(function (s) {
                k.add('castle', new THREE.CylinderBufferGeometry(0.017, 0.021, 0.046, 9), SAND, at(s * 0.040, 0.034, 0.012));
                k.add('castle', new THREE.ConeBufferGeometry(0.020, 0.020, 9), DAMP, at(s * 0.040, 0.067, 0.012));
            });
            for (var m = 0; m < 6; m++) k.add('castle', new THREE.BoxBufferGeometry(0.012, 0.012, 0.008), SAND, at(Math.sin(m / 6 * TAU) * 0.025, 0.084, -0.004 + Math.cos(m / 6 * TAU) * 0.025, 1, 1, 1, 0, m / 6 * TAU));
            k.add('castle', new THREE.BoxBufferGeometry(0.016, 0.024, 0.004), 0x6b4a2a, at(0, 0.028, 0.031));
            k.add('castle', new THREE.CylinderBufferGeometry(0.0016, 0.0016, 0.060, 6), 0xf4efe2, at(0, 0.110, -0.004));
            k.add('castle', new THREE.BoxBufferGeometry(0.030, 0.018, 0.0016), 0xd8433f, at(0.016, 0.130, -0.004));
        },

        goose: function (k) {
            var BACK = 0x7a6552, BREAST = 0xd9cbb4, BLACK = 0x1b1b1f, WHITE = 0xf7f4ea, FEET = 0x33302e;
            k.bone('body', null, 0, 0, 0);
            // An egg on its side, breast up and tail down behind.
            k.add('body', ball(1, 40, 28), function (x, y, z) {
                var v = z * 0.7 - y * 0.55 - 0.9 * Math.abs(x) + 0.060;
                return z < -0.085 ? (y > 0.105 ? BLACK : WHITE) : blend(BACK, BREAST, (v - 0.022) / 0.028);
            }, at(0, 0.112, -0.012, 0.080, 0.074, 0.112, -0.30));
            k.add('body', new THREE.ConeBufferGeometry(0.036, 0.075, 12), BLACK, at(0, 0.098, -0.128, 1, 1, 0.45, -1.75));
            [-1, 1].forEach(function (s) {
                k.add('body', new THREE.CylinderBufferGeometry(0.0075, 0.0075, 0.055, 8), FEET, at(s * 0.036, 0.028, 0.004));
                k.add('body', new THREE.CylinderBufferGeometry(0.004, 0.034, 0.007, 3, 1).rotateY(Math.PI), 0x453f3b, at(s * 0.038, 0.005, 0.026, 1, 1, 1.25, 0, s * 0.2));
                [-1, 0, 1].forEach(function (n) { k.add('body', tube([[s * 0.036, 0.010, 0.002], [s * 0.040 + n * 0.014, 0.008, 0.024], [s * 0.043 + n * 0.027, 0.005, 0.047 - Math.abs(n) * 0.005]], 0.0046, 5), FEET); });
                var w = 'arm' + (s < 0 ? 'R' : 'L');
                k.bone(w, 'body', s * 0.070, 0.142, 0.020);
k.add(w, ball(1, 16, 12), BACK, at(s * 0.006, -0.024, -0.036, 0.017, 0.042, 0.066, -0.20));
                // Three rows of feathers, each with a pale edge, over long dark ones.
                k.add(w, ball(1, 12, 8), BLACK, at(s * 0.002, -0.030, -0.098, 0.009, 0.020, 0.056, -0.10));
                [[-0.014, -0.084, 0.026, 0.050], [-0.034, -0.076, 0.022, 0.048], [-0.050, -0.056, 0.017, 0.042]].forEach(function (f, n) {
                    k.add(w, ball(1, 14, 10), function (x, y, z) { return blend(n % 2 ? 0x5f4d3b : 0x6b5745, 0xc4b196, (f[1] - f[3] * 0.72 - z) / (f[3] * 0.16)); }, at(s * (0.013 - n * 0.001), f[0], f[1], 0.012, f[2], f[3], -0.12));
                });
            });
            // The neck: three joints, and a sleeve that bends over them.
            k.bone('neck0', 'body', 0, 0.150, 0.066);
            k.bone('neck1', 'neck0', 0, 0.050, 0.004);
            k.bone('neck2', 'neck1', 0, 0.050, 0);
            var N = [['neck0', 'neck1', -0.02, 0.05], ['neck1', 'neck2', 0, 0.05]];
            k.add('neck0', turned([[0, -0.030], [0.040, -0.024], [0.034, 0.0], [0.024, 0.030], [0.021, 0.050], [0, 0.056]], 18), function (x, y) { return blend(BREAST, BLACK, (y - 0.004) / 0.006); });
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
            k.add('head', ball(1, 24, 12), 0xb93240, at(0, 0.068, -0.004, 0.045, 0.021, 0.046, 0.10));
            k.add('head', ball(1, 18, 8), 0x8e2430, at(0, 0.070, 0.036, 0.034, 0.006, 0.027, 0.12));
            k.add('head', ball(0.0055, 8, 6), 0xf2d15a, at(0, 0.090, -0.005));
            // A ball in its bill, the same one on its way down, and the same one again.
            golfBall(k, 'held', 'head', 0, 0.000, 0.088);
            k.bone('gulp', 'neck1', 0, 0, 0);
            k.add('gulp', ball(0.030, 16, 12), BLACK);
            golfBall(k, 'ball', null, 0, 0, 0);
        },

        /* An old brown and white golf shoe, toe to you. The sole has come away
           at the front, and that is its mouth: the whole upper lifts about the
           heel. Its laces are its arms. */
        shoe: function (k) {
            var WHITE = 0xe9e0ca, BROWN = 0x7a4526, DARK = 0x4e2b18, RED = 0xb9404a, LACE = 0xd8433f;
            var BACK = -0.100, TOE = 0.112;
            // Half the width and the height of the shoe, along it.
            function wide(z) { var u = clamp((z - BACK) / (TOE - BACK), 0, 1); return (0.052 + 0.020 * ease((u - 0.35) / 0.4)) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 1), 4.5))); }
            function high(z) { return 0.054 + 0.082 * ease((0.034 - z) / 0.080) - 0.012 * ease((z - 0.07) / 0.05); }
            function slab(y0, y1, grow, from) {
                var s = new THREE.Shape(), i, n = 26, z;
                for (i = 0; i <= n; i++) { z = from + (TOE + grow - from) * i / n; s.lineTo(wide(z * 0.985) + grow, -z); }
                for (i = n; i >= 0; i--) { z = from + (TOE + grow - from) * i / n; s.lineTo(-wide(z * 0.985) - grow, -z); }
                return new THREE.ExtrudeBufferGeometry(s, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0);
            }
            k.bone('body', null, 0, 0, 0);
            k.add('body', slab(0.008, 0.020, 0.005, BACK), DARK);
            k.add('body', slab(0.020, 0.0225, 0.001, BACK + 0.01), 0xd98a72);
            k.add('body', new THREE.BoxBufferGeometry(0.094, 0.016, 0.060), DARK, at(0, 0.008, -0.066));
            // A tongue lying in the mouth, and the nails that used to hold it shut.
            k.add('body', ball(1, 16, 10), RED, at(0, 0.025, 0.046, 0.034, 0.008, 0.052));
            [-2, -1, 0, 1, 2].forEach(function (i) { k.add('body', new THREE.ConeBufferGeometry(0.0042, 0.013, 7), 0xd9dde2, at(i * 0.021, 0.029, 0.098 - i * i * 0.0065)); });
            [[-0.034, 0.04], [0.034, 0.04], [0, 0.075], [-0.03, -0.07], [0.03, -0.07]].forEach(function (s) { k.add('body', new THREE.CylinderBufferGeometry(0.009, 0.004, 0.010, 8), 0xaab0b8, at(s[0], 0.003, s[1])); });

            // Down its throat, for when the front lifts.
            k.add('body', new THREE.SphereBufferGeometry(1, 16, 7, 0, TAU, 0, Math.PI / 2), 0x24130b, at(0, 0.021, -0.034, 0.047, 0.052, 0.050));

            // The upper, hinged at the heel. `skin` is a point on it: `a` goes
            // over from one side to the other, 0 to 1, and `z` along.
            k.bone('head', 'body', 0, 0.022, BACK + 0.01);
            var up = at(0, -0.022, -BACK - 0.01);
            function skin(a, z, off) {
                var c = Math.cos(a * Math.PI), s = Math.sin(a * Math.PI), tight = ease((0.03 - z) / 0.08);
                var end = Math.sqrt(clamp((TOE - z) / 0.030, 0, 1) * clamp((z - BACK) / 0.012, 0, 1));
                return V(-Math.sign(c) * Math.pow(Math.abs(c), 0.62) * wide(z) * (1 - 0.30 * tight * s), 0.0225 + (off || 0) + (high(z) - 0.0225) * Math.pow(s, 0.75) * end, z);
            }
            function leather(nu, nv) {
                var g = new THREE.PlaneBufferGeometry(1, 1, nu, nv), pos = g.attributes.position;
                for (var i = 0; i < pos.count; i++) {
                    var v = 0.5 - pos.getY(i), p = skin(pos.getX(i) + 0.5, BACK + (TOE - BACK) * (0.5 - 0.5 * Math.cos(Math.PI * clamp(v, 0.002, 0.998))));
                    pos.setXYZ(i, p.x, p.y, p.z);
                }
                g.computeVertexNormals();
                return g;
            }
            // White, with a brown cap on the toe and a brown heel (`z` is from the hinge here).
            k.add('head', leather(26, 48), function (x, y, z) { return blend(WHITE, BROWN, Math.max(z - 0.150, 0.045 - z) / 0.002 + 0.5); }, up.clone());
            var inside = leather(12, 16), ix = inside.index.array, i, t;
            for (i = 0; i < ix.length; i += 3) { t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
            inside.computeVertexNormals();
            k.add('head', inside, 0x5b2a22, up.clone().multiply(at(0, 0.0004, 0, 0.97, 0.97, 0.97)));
            // The punched holes along the cap.
            for (i = 1; i < 12; i++) k.add('head', ball(0.0030, 6, 4), DARK, up.clone().multiply(new THREE.Matrix4().setPosition(skin(i / 12, 0.0655))));
            // The dark of the shoe where a foot went, its rim, and the leather tongue standing up out of it.
            var top = high(-0.06);
            k.add('head', ball(1, 22, 8), 0x24130b, up.clone().multiply(at(0, top - 0.004, -0.050, 0.034, 0.006, 0.040)));
            k.add('head', new THREE.TorusBufferGeometry(1, 0.13, 7, 30).rotateX(Math.PI / 2), BROWN, up.clone().multiply(at(0, top - 0.002, -0.050, 0.036, 0.040, 0.043)));
            k.add('head', ball(1, 18, 12), BROWN, up.clone().multiply(at(0, top + 0.022, -0.030, 0.030, 0.036, 0.007, -0.30)));
            // Laced over the front, with a bow.
            [0.018, 0.031, 0.044].forEach(function (z) {
                [-1, 1].forEach(function (s) {
                    k.add('head', tube([0.30, 0.42, 0.5, 0.58, 0.70].map(function (a, n) { var p = skin(s > 0 ? a : 1 - a, z + 0.0028 * n, 0.0022); return [p.x, p.y, p.z]; }), 0.0034, 10), LACE, up.clone());
                });
            });
            [-1, 1].forEach(function (s) {
k.add('head', tube([[0, 0.104, 0.022], [s * 0.016, 0.116, 0.024], [s * 0.034, 0.113, 0.026], [s * 0.033, 0.099, 0.029], [s * 0.015, 0.098, 0.027], [0, 0.104, 0.022]], 0.0036, 18), LACE, up.clone());
                k.add('head', tube([[0, 0.103, 0.024], [s * 0.010, 0.090, 0.032], [s * 0.019, 0.077, 0.040]], 0.0034, 8), LACE, up.clone());
                if (s > 0) k.add('head', ball(0.0072, 10, 8), LACE, up.clone().multiply(at(0, 0.104, 0.024)));
                eye(k, s, 'head', s * 0.036, 0.136, 0.100, 0.037, 0.16, BROWN);
                var arm = 'arm' + (s < 0 ? 'R' : 'L');
                k.bone(arm, 'head', s * 0.050, 0.072, 0.098);
                k.add(arm, tube([[0, 0, 0], [s * 0.022, -0.016, 0.012], [s * 0.026, -0.046, 0.016], [s * 0.018, -0.070, 0.026]], 0.0042, 14), LACE);
                k.add(arm, new THREE.CylinderBufferGeometry(0.0050, 0.0040, 0.020, 8), 0xc9a352, at(s * 0.0165, -0.079, 0.029, 1, 1, 1, -0.35));
            });
            // What comes out of it: water with a fish in it, or half a bunker.
            pool(k);
            stream(k, 'pour', 0x5fb6cc);
            stream(k, 'sift', 0xd9b877);
            k.bone('heap', null, 0, 0, 0);
            k.add('heap', turned([[1, 0], [0.62, 0.30], [0.25, 0.62], [0, 0.70]], 20), 0xe3c489);
            k.bone('fish', null, 0, 0, 0);
            k.add('fish', ball(1, 16, 12), function (x, y) { return blend(0xf08a3c, 0xffe3b8, -y / 0.008); }, at(0, 0, 0, 0.034, 0.019, 0.011));
            k.add('fish', new THREE.ConeBufferGeometry(0.018, 0.026, 8), 0xe0662a, at(-0.040, 0, 0, 1, 1, 0.3, 0, 0, -Math.PI / 2));
            k.add('fish', new THREE.ConeBufferGeometry(0.010, 0.016, 6), 0xe0662a, at(-0.002, 0.022, 0, 1, 1, 0.3));
            k.add('fish', ball(0.0075, 10, 8), 0xffffff, at(0.019, 0.005, 0.008));
            k.add('fish', ball(0.0040, 8, 6), 0x08080a, at(0.020, 0.005, 0.014));
            // And what it trod in, 1 tall.
            k.bone('gum', null, 0, 0, 0);
            k.add('gum', turned([[0, 0], [0.066, 0.0], [0.040, 0.10], [0.018, 0.35], [0.015, 0.55], [0.024, 0.85], [0.046, 1.0], [0, 1.0]], 16), 0xf08ab4);
        },

        /* A golf ball that has seen things. It hangs in the air in a turban,
           with a third eye that opens when it looks ahead, a pair of golf gloves
           that belong to nobody, and three small worlds going round it. */
        oracle: function (k) {
            var PEARL = 0xf3f1ea, DIP = 0xc9cad4, CLOTH = 0x4a2f7d, FOLD = 0x37215f, GOLD = 0xe2b545, GEM = 0x46e0c8, GLOVE = 0xfbfaf4;
            var R = 0.090, i;
            k.bone('body', null, 0, 0, 0);
            k.bone('head', 'body', 0, 0.150, 0);
            k.add('head', ball(R, 32, 24), PEARL);
            for (i = 0; i < 150; i++) {
                var y = 1 - 2 * (i + 0.5) / 150, w = Math.sqrt(1 - y * y), a = i * 2.39996, d = V(Math.cos(a) * w, y, Math.sin(a) * w);
                if (y > 0.62) continue;
                k.add('head', new THREE.CircleBufferGeometry(0.0062, 8), DIP, new THREE.Matrix4().compose(d.clone().multiplyScalar(R + 0.0004), new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), d), V(1, 1, 1)));
            }
            [-1, 1].forEach(function (s) { eye(k, s, 'head', s * 0.037, 0.008, 0.068, 0.034, 0.34, 0xb9b4cf); });
            eye(k, 0, 'head', 0, 0.054, 0.066, 0.021, 0, 0xb9b4cf);
            k.bone('face', 'head', 0, 0, 0);
            mouth(k, 'face', -0.044, 0.40, R, R, R, 0x3a3550, 0.024);
            // The turban: rolls of cloth wound round and up, a gem on the front and a plume.
            for (i = 0; i < 4; i++) {
                k.add('head', new THREE.TorusBufferGeometry(0.074 - i * 0.015, 0.0185 - i * 0.001, 10, 34).rotateX(Math.PI / 2), i % 2 ? FOLD : CLOTH,
                    at(0, 0.064 + i * 0.0165, -0.012, 1, 1, 1, -0.20 + (i % 2 ? 0.07 : -0.03), 0, i % 2 ? 0.10 : -0.10));
            }
            k.add('head', ball(0.024), CLOTH, at(0, 0.128, -0.026, 1, 0.8, 1));
            k.add('head', ball(0.0150, 16, 12), GOLD, at(0, 0.092, 0.058, 1, 1, 0.5, -0.3));
            k.add('head', new THREE.OctahedronBufferGeometry(0.0115), GEM, at(0, 0.093, 0.066, 1, 1.2, 0.6, -0.3));
            k.add('head', ball(1, 12, 10), GEM, at(0.004, 0.142, 0.026, 0.0075, 0.034, 0.004, 0.35, 0, -0.14));
            k.add('head', ball(1, 12, 10), GOLD, at(0.005, 0.146, 0.029, 0.0035, 0.024, 0.004, 0.35, 0, -0.14));
            // The gloves: a palm, four fingers, a thumb and a strap, palms down.
            [-1, 1].forEach(function (s) {
                var h = 'hand' + (s < 0 ? 'R' : 'L');
                k.bone(h, 'body', s * 0.125, 0.105, 0.060);
                k.add(h, ball(1, 16, 12), GLOVE, at(0, 0, 0, 0.022, 0.012, 0.022));
                for (var f = 0; f < 4; f++) k.add(h, tube([[(f - 1.5) * 0.0105, 0, 0.012], [(f - 1.5) * 0.0125, 0.003, 0.030], [(f - 1.5) * 0.0135, -0.004, 0.046 - Math.abs(f - 1.5) * 0.004]], 0.0056, 6), GLOVE);
                for (f = 0; f < 4; f++) k.add(h, ball(0.0056, 8, 6), GLOVE, at((f - 1.5) * 0.0135, -0.004, 0.046 - Math.abs(f - 1.5) * 0.004));
                k.add(h, tube([[-s * 0.014, 0, 0.004], [-s * 0.028, 0.001, 0.014], [-s * 0.031, -0.002, 0.026]], 0.0062, 6), GLOVE);
                k.add(h, ball(0.0062, 8, 6), GLOVE, at(-s * 0.031, -0.002, 0.026));
                k.add(h, new THREE.CylinderBufferGeometry(0.0155, 0.0175, 0.014, 14).rotateX(Math.PI / 2), CLOTH, at(0, 0, -0.022, 1, 0.75, 1));
            });
            // Three worlds, one with a ring.
            k.bone('orbit', 'body', 0, 0.150, 0);
            [[0xe8745a, 0.0100], [0x5fb0ea, 0.0125], [0xf0c65a, 0.0110]].forEach(function (o, n) {
                k.bone('world' + n, 'body', 0, 0.150, 0);       // `pose` has them going round
                k.add('world' + n, ball(o[1], 14, 10), o[0]);
                if (n === 2) k.add('world2', new THREE.TorusBufferGeometry(0.0185, 0.0021, 5, 24).rotateX(1.2), 0xf7e6b8);
            });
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
       puff, tongue, fly    the frog's own
       third    the oracle's third eye, 0 shut … 1 open
       conjure  its gloves: 0 at rest … 1 up and weaving
       go       metres to its own left
       juggle, drop   the oracle's worlds: kept in the air, or on the floor
       The props, 0 for not there, and where they are:
       held     a ball on the frog's head or in the goose's bill
       ball, bx, by, bz, bspin   one on the ground: its size, place and roll
       gulp     one on its way down the goose's neck, 0 … 1
       pool, px the pond, metres across the radius       crown   its splash, 0 … 1
       pour, sift, heap   water or sand out of the shoe, and the pile
       fish, fx, fy, fr   its size, place and roll
       gum, gumy          its width, and metres stretched
       castle   how much of the sandcastle there is, cx where      */
    var REST = { up: 0, sq: 0, lean: 0, roll: 0, turn: 0, flip: 0, nod: 0, yaw: 0, tip: 0, armL: 0, armR: 0, flap: 0, open: 0, smile: 1,
                 lid: 0.12, low: 0, mood: 0, neck: 0, reach: 0, curl: 0, spin: 0, puff: 0, tongue: 0, fly: 0, hide: 0, third: 0, conjure: 0,
                 go: 0, juggle: 0, drop: 0, held: 0, ball: 0, bx: 0, by: 0, bz: 0, bspin: 0, gulp: 0, pool: 0, px: 0, crown: 0,
                 pour: 0, sift: 0, heap: 0, fish: 0, fx: 0, fy: 0, fr: 0, gum: 0, gumy: 0, castle: 0, cx: 0 };
    var KEYS = Object.keys(REST);
    // These are where they are said to be; the rest are eased towards.
    var EXACT = { up: 1, flip: 1, spin: 1, tongue: 1, fly: 1 };
    KEYS.slice(KEYS.indexOf('go')).forEach(function (n) { EXACT[n] = 1; });
    // Kept still for somebody who asked for less movement.
    var MOVES = ['up', 'flip', 'spin', 'roll', 'flap', 'go', 'juggle', 'drop'];

    /* An act: how long it lasts, what it sounds like and when, and the pose at
       a time. `s` is which way the middle of the screen is, 1 to its left.
       `calm` is the pose for less movement, where the act itself needs the
       room. A `trick` is for the fun of it: while you wait, now and then after
       a shot that was neither here nor there, and for a third poke in a row. */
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
            // The water is where it lives, so in it goes, and it comes up with a ball. Not yours: that is a stroke.
            splash: { dur: 4.6, say: [[0.1, 'ribbit'], [0.86, 'plop'], [1.95, 'plop'], [2.4, 'ribbit'], [3.0, 'ribbit'], [3.62, 'squelch']], at: function (t, s) {
                var under = t > 0.9, out = hops(t, 3.4, 3.8, 1), bob = hold(t, 1.9, 2.2, 3.2, 3.4);
                return {
                    pool: 0.175 * hold(t, 0, 0.35, 3.7, 4.1),
                    crown: Math.max(hops(t, 0.84, 1.24, 1), 0.7 * hops(t, 1.9, 2.25, 1), 0.5 * hops(t, 3.36, 3.6, 1)),
                    up: !under ? 0.21 * ease(t / 0.55 - 0.45) - 0.55 * Math.pow(Math.max(0, t - 0.58) / 0.32, 2)
                        : -0.34 + 0.23 * span(t, 1.85, 2.05) + 0.11 * span(t, 3.35, 3.6) + 0.010 * Math.sin(t * 8) * bob + 0.07 * out,
                    flip: under ? 0 : 0.5 * span(t, 0.32, 0.78),
                    held: t > 1.7 ? 1 - span(t, 4.2, 4.5) : 0,
                    sq: 0.22 * hold(t, 0.02, 0.18, 0.22, 0.34) + 0.2 * hold(t, 3.75, 3.8, 3.84, 4.1),
                    roll: 0.10 * Math.sin(t * 5) * bob, yaw: 0.25 * s * Math.sin(t * 2.5) * bob,
                    armL: 0.9 * (1 - bob), armR: 0.9 * (1 - bob), open: 0.3 + 0.5 * Math.abs(Math.sin(t * 5)), low: 0.5 * bob, lid: 0
                };
            }, calm: function (t) {
                return { open: 0.45 + 0.4 * Math.abs(Math.sin(t * 9)), low: 0.55, lid: 0.12, sq: 0.07 * Math.sin(t * 18), armL: 0.35 + 0.35 * Math.sin(t * 9), armR: 0.35 - 0.35 * Math.sin(t * 9), roll: 0.10 * Math.sin(t * 4.5), nod: -0.25 };
            } },
            // Blows itself up like a balloon, and lets go.
            trick: { dur: 4.4, say: [[0.25, 'croak'], [0.75, 'croak'], [1.25, 'croak'], [2.55, 'pfft'], [3.35, 'squelch']], at: function (t, s) {
                var pump = (span(t, 0.25, 0.45) + span(t, 0.75, 0.95) + span(t, 1.25, 1.5)) * (1 - span(t, 2.55, 3.2));
                var fly = hold(t, 2.55, 2.7, 3.1, 3.35), w = (t - 2.55) * 9;
                return { puff: 0.3 + 0.95 * pump, up: 0.11 * hold(t, 1.4, 2.2, 3.05, 3.35) + 0.012 * Math.sin(t * 4) * hold(t, 1.6, 2.0, 2.4, 2.55) + 0.05 * fly * Math.sin(w * 1.3),
                    go: 0.12 * s * fly * Math.sin(w), roll: -1.1 * s * fly * Math.cos(w) + 0.10 * Math.sin(t * 3) * hold(t, 1.4, 2.0, 2.4, 2.55), lean: 0.5 * fly * Math.sin(w * 1.7),
                    armL: 0.75 * hold(t, 1.4, 1.8, 3.2, 3.4), armR: 0.75 * hold(t, 1.4, 1.8, 3.2, 3.4), sq: 0.36 * hold(t, 3.33, 3.38, 3.7, 4.1),
                    lid: 0.6 * hold(t, 3.4, 3.6, 3.9, 4.2), open: 0.9 * fly, nod: -0.25 * hold(t, 0.3, 1.4, 2.4, 2.6), smile: t > 3.3 ? -1 : 1 };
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
            // It helps by keeping busy: three pats and a flag, and then it was only sand.
            sand: { dur: 4.0, say: [[0.45, 'pat'], [0.85, 'pat'], [1.25, 'pat'], [1.7, 'squeak']], at: function (t, s) {
                var up = 0.35 * span(t, 0.40, 0.5) + 0.30 * span(t, 0.80, 0.9) + 0.35 * span(t, 1.2, 1.3), pat = hold(t, 0.1, 0.3, 1.3, 1.5), end = hold(t, 1.6, 1.8, 2.9, 3.2);
                return { castle: up * (1 - span(t, 3.3, 3.7)), cx: 0.185 * s, turn: 0.55 * s * pat, lean: 0.16 * pat * Math.abs(Math.sin((t - 0.05) / 0.4 * Math.PI)), nod: 0.2 * pat,
                    armL: 0.5 * pat * Math.abs(Math.sin((t - 0.05) / 0.4 * Math.PI)) + 0.9 * end, armR: 0.5 * pat * Math.abs(Math.cos((t - 0.05) / 0.4 * Math.PI)) + 0.9 * end,
                    up: 0.03 * hops(t, 1.6, 2.2, 2), open: 0.7 * end, low: 0.35 * end, lid: 0, yaw: 0.5 * s * span(t, 3.2, 3.4), smile: t > 3.4 ? -1 : 1, mood: t > 3.4 ? -1 : 0 };
            } },
            // The circus: up on a ball, and along, and back, and off.
            trick: { dur: 5.0, say: [[0.55, 'squeak'], [1.7, 'eep'], [3.35, 'eep'], [3.9, 'squeak'], [4.2, 'squeak']], at: function (t, s) {
                var R = 1.7 * BALL_R, on = hold(t, 0.85, 0.95, 3.4, 3.45), walk = 0.09 * s * Math.sin((t - 0.95) * 2.6) * on;
                var x = t < 0.6 ? 0.30 * s * (1 - span(t, 0, 0.6)) : t < 3.45 ? walk : -0.02 * s + 0.40 * s * span(t, 3.4, 4.3), w = hold(t, 0.9, 1.1, 3.2, 3.6) * (1 + 0.8 * span(t, 2.6, 3.3));
                return { ball: 1.7 * span(t, 0, 0.12) * (1 - span(t, 4.0, 4.3)), bx: x, by: R, bspin: x / R,
                    go: walk, up: 2 * R * hold(t, 0.30, 0.50, 3.42, 3.66) + 0.06 * hops(t, 0.3, 0.75, 1) + 0.05 * hops(t, 3.4, 3.7, 1), roll: 0.17 * Math.sin(t * 8.5) * w,
                    armL: (0.45 + 0.35 * Math.sin(t * 17)) * w + 0.95 * hold(t, 3.8, 3.9, 4.6, 4.9), armR: (0.45 - 0.35 * Math.sin(t * 17)) * w + 0.95 * hold(t, 3.8, 3.9, 4.6, 4.9),
                    sq: 0.25 * hold(t, 3.66, 3.7, 3.74, 3.9), open: t > 0.9 && t < 3.6 ? 0.5 : 0.8 * hold(t, 3.8, 3.9, 4.5, 4.8), mood: on ? -0.7 : 0, lid: 0, low: 0.35 * hold(t, 3.8, 3.9, 4.6, 4.9), nod: 0.15 * on };
            } },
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
            // Has a ball out of your bag, swallows it, regrets it, and lays it.
            trick: { dur: 7.0, say: [[1.2, 'grunt'], [2.25, 'gulp'], [3.75, 'grunt'], [4.35, 'pop'], [4.5, 'honk'], [5.3, 'honk'], [5.7, 'honk']], at: function (t, s) {
                var grab = hold(t, 0.1, 0.55, 0.85, 1.15), shifty = hold(t, 1.2, 1.35, 1.85, 2.0), back = hold(t, 1.95, 2.15, 2.9, 3.1);
                var ill = hold(t, 3.3, 3.6, 4.25, 4.35), proud = hold(t, 4.7, 5.1, 6.1, 6.6), off = span(t, 6.0, 6.7), x = -0.03 * s - 0.16 * s * off;
                return { yaw: -1.0 * s * grab + 0.9 * Math.sin((t - 1.2) * 9) * shifty - 0.55 * s * proud, reach: 0.75 * grab + 0.35 * proud, neck: 0.9 * back + 0.5 * shifty - 0.6 * ill,
                    held: t > 0.7 && t < 2.25 ? 1 : 0, open: 0.45 * hold(t, 0.4, 0.6, 2.0, 2.05) + 0.9 * hold(t, 2.0, 2.1, 2.25, 2.35) + 0.9 * (hold(t, 4.5, 4.55, 4.7, 4.8) + hold(t, 5.3, 5.35, 5.5, 5.6) + hold(t, 5.7, 5.75, 5.9, 6.0)),
                    nod: -0.75 * hold(t, 1.95, 2.1, 2.4, 2.7) + 0.2 * grab + 0.1 * proud, gulp: t > 2.3 && t < 3.15 ? 0.02 + 0.98 * (t - 2.3) / 0.85 : 0,
                    lid: 0.6 * shifty + 0.55 * ill + 0.3 * proud, mood: -1 * ill, low: 0.4 * ill, sq: 0.24 * ill, roll: 0.05 * Math.sin(t * 42) * ill,
                    up: 0.10 * hops(t, 4.33, 4.75, 1), go: 0.11 * s * hold(t, 4.33, 4.75, 6.2, 6.8), armL: 0.8 * hold(t, 4.3, 4.35, 4.8, 5.0), armR: 0.8 * hold(t, 4.3, 4.35, 4.8, 5.0), flap: 1.2 * hold(t, 4.3, 4.35, 4.8, 5.0),
                    ball: t > 4.35 ? 1.15 * (1 - span(t, 6.4, 6.7)) : 0, bx: x, by: 1.15 * BALL_R, bz: 0.06, bspin: x / BALL_R };
            } },
            // Something in the grass.
            idle: { dur: 3.4, at: function (t) {
                var w = hold(t, 0.2, 0.7, 2.3, 2.9);
                return { neck: -1 * w, reach: 1.0 * w, nod: (0.35 + 0.25 * Math.abs(Math.sin(t * 8))) * w, open: 0.4 * Math.max(0, Math.sin(t * 16)) * w };
            } }
        }
    };

    // Over on its side, mouth of the shoe down; `out` is how hard it is running.
    function empties(t, s) {
        var w = hold(t, 0.35, 0.85, 2.7, 3.05), slosh = hold(t, 0, 0.1, 0.3, 0.45);
        return { up: 0.225 * w + 0.05 * hops(t, 0.35, 0.85, 1) + 0.04 * hops(t, 2.7, 3.05, 1) + 0.012 * Math.abs(Math.sin(t * 13)) * w, roll: -2.05 * s * w + 0.18 * Math.sin(t * 34) * slosh + 0.06 * Math.sin(t * 26) * w,
            lid: 0.12 + 0.45 * w, low: 0.4 * w, mood: -0.6 * w, armL: 0.7 * w, armR: 0.7 * w, sq: 0.2 * hold(t, 3.03, 3.08, 3.12, 3.35), out: hold(t, 0.9, 1.1, 2.2, 2.65) };
    }
    ACTS.shoe = {
        // Heel and toe, and a turn: it was a dancing shoe once, or says so.
        joy: { dur: 2.2, say: [[0.1, 'tap'], [0.28, 'tap'], [0.46, 'tap'], [0.82, 'tap'], [1.0, 'tap'], [1.18, 'tap'], [1.54, 'tap'], [1.72, 'tap'], [1.9, 'tap']], at: function (t) {
            var b = Math.sin(t / 0.36 * Math.PI);
            return { up: 0.018 * Math.abs(b), lean: 0.24 * b, turn: 0.45 * Math.sin(t / 0.72 * Math.PI), roll: 0.07 * Math.sin(t / 0.36 * Math.PI + 1), open: 0.25 + 0.25 * Math.abs(b), low: 0.4, lid: 0, armL: 0.5 + 0.4 * b, armR: 0.5 - 0.4 * b };
        } },
        // Up, once round, down on both spikes, and a bow.
        ace: { dur: 2.8, say: [[0.1, 'tap'], [0.25, 'tap'], [1.05, 'tap'], [1.25, 'tap'], [1.4, 'tap'], [1.55, 'tap']], at: function (t) {
            return { up: 0.15 * hops(t, 0.3, 1.05, 1) + 0.03 * hops(t, 1.2, 1.6, 2), turn: 0, spin: 2 * span(t, 0.3, 1.05), sq: 0.2 * hold(t, 0.05, 0.25, 0.28, 0.4) + 0.2 * hold(t, 1.03, 1.08, 1.1, 1.25),
                lean: 0.35 * hold(t, 1.7, 1.95, 2.3, 2.6), armL: 0.95, armR: 0.95, open: 0.7 - 0.5 * span(t, 1.6, 1.8), low: 0.4 };
        } },
        // A long breath out, and everything that can hang hangs.
        bad: { dur: 2.8, say: [[0.55, 'creak']], at: function (t, s) {
            var w = hold(t, 0.1, 0.5, 2.2, 2.7);
            return { open: 0.75 * hold(t, 0.4, 0.9, 1.3, 2.0), sq: 0.12 * w - 0.10 * hold(t, 0.2, 0.45, 0.5, 0.9), lid: 0.12 + 0.42 * w, mood: -0.8 * w, roll: -0.10 * s * w, nod: 0.05 * w };
        } },
        // It has been in there itself. It empties itself out.
        splash: { dur: 4.6, say: [[0.1, 'squelch'], [0.95, 'pour'], [1.95, 'plop'], [2.4, 'squelch'], [2.8, 'squelch'], [3.2, 'squelch']], at: function (t, s) {
            var p = empties(t, s), f = t - 1.75, land = 0.22, hop = Math.max(0, f - land);
            p.pour = p.out; p.pool = 0.075 * span(t, 1.0, 2.0) * (1 - span(t, 3.9, 4.4)); p.px = 0.135 * s;
            if (f > 0) {
                p.fish = 1 - span(t, 4.1, 4.5);
                p.fx = s * (0.135 + 0.13 * clamp(hop / 2.0, 0, 1)); p.fy = f < land ? 0.17 - 0.155 * f / land : 0.015 + 0.055 * Math.abs(Math.sin(hop * 7.8)) * (1 - span(t, 3.6, 4.1));
                p.fr = 0.7 * Math.sin(hop * 15.6);
            }
            return p;
        }, calm: function (t) {
            var w = hold(t, 0.05, 0.2, 1.4, 1.8);
            return { roll: 0.24 * Math.sin(t * 30) * w, up: 0.02 * Math.abs(Math.sin(t * 15)) * w, open: 0.35 * w, lid: 0.12 + 0.6 * w, low: 0.4 * w, mood: -0.6 * w, armL: 0.5 * w, armR: 0.5 * w };
        } },
        // The same with half a bunker in it.
        sand: { dur: 4.4, say: [[0.1, 'tap'], [0.95, 'sift'], [3.1, 'tap'], [3.3, 'tap']], at: function (t, s) {
            var p = empties(t, s);
            p.sift = p.out; p.heap = span(t, 1.0, 2.5) * (1 - span(t, 3.8, 4.2)); p.px = 0.135 * s;
            return p;
        }, calm: function (t) { return { lid: 0.5, mood: -0.5, open: 0.3 * hold(t, 0.4, 0.7, 1.5, 2.0) }; } },
        // It has trodden in something.
        trick: { dur: 4.6, say: [[0.5, 'creak'], [1.35, 'creak'], [2.3, 'creak'], [3.0, 'pop'], [3.42, 'tap'], [3.75, 'tap'], [3.95, 'tap']], at: function (t) {
            var one = hold(t, 0.4, 0.85, 0.95, 1.05), two = hold(t, 1.25, 1.8, 1.95, 2.05), pull = span(t, 2.25, 2.98), on = t < 3.0, up = 0.045 * one + 0.075 * two + (on ? 0.11 * pull : 0);
            var tug = Math.max(one, two, on ? pull : 0);
            return { gum: hold(t, 0.1, 0.3, 3.05, 3.4) * (1 - 0.45 * tug), gumy: on ? up + 0.006 : 0.012, up: on ? up : 0.11 * (1 - span(t, 3.15, 3.42)) + 0.10 * hops(t, 3.0, 3.42, 1) + 0.02 * hops(t, 3.6, 4.0, 2),
                roll: 0.09 * Math.sin(t * 38) * tug, sq: -0.12 * tug + 0.22 * hold(t, 3.4, 3.45, 3.5, 3.7), lid: on ? 0.12 + 0.5 * tug : 0, low: 0.4 * tug, mood: on ? 0.8 * tug : 0,
                open: 0.25 * tug + (on ? 0 : 0.7 * hold(t, 3.0, 3.05, 3.5, 3.9)), armL: 0.9 * Math.max(tug, hold(t, 3.0, 3.05, 4.1, 4.4)), armR: 0.9 * Math.max(tug, hold(t, 3.0, 3.05, 4.1, 4.4)) };
        } },
        // Tapping its toe at you.
        meh: { dur: 1.9, say: [[0.35, 'tap'], [0.75, 'tap'], [1.15, 'tap']], at: function (t) { return { open: 0.22 * Math.max(0, Math.sin((t - 0.15) / 0.4 * TAU)) * hold(t, 0.1, 0.2, 1.3, 1.4), lid: 0.42, mood: 0.4 }; } },
        poke: { dur: 0.9, say: [[0, 'squelch']], at: function (t) { return { open: 0.9 * hold(t, 0, 0.1, 0.35, 0.7), up: 0.04 * hops(t, 0, 0.35, 1), sq: 0.12 * hold(t, 0.35, 0.4, 0.42, 0.7), lid: 0, armL: 0.7, armR: 0.7 }; } },
        // An old shoe, and it was up early.
        idle: { dur: 3.2, say: [[0.8, 'creak']], at: function (t) {
            var w = hold(t, 0.4, 1.2, 1.7, 2.3);
            return { open: 1.0 * w, lid: 0.12 + 0.8 * w, low: 0.35 * w, nod: -0.03 * w, sq: -0.06 * w, armL: 0.8 * w, armR: 0.8 * w };
        } }
    };
    ACTS.oracle = {
        // The third eye opens and it sees how this one ends (game.js → "the oracle").
        foresee: { dur: 3.0, say: [[0.1, 'vision']], at: function (t) {
            var w = hold(t, 0.1, 0.6, 2.4, 2.9);
            return { third: w, conjure: w, lid: 0.12 + 0.55 * w, low: 0.2 * w, up: 0.03 * w, tip: 0.10 * Math.sin(t * 2.6) * w, nod: -0.10 * w, open: 0.35 * w * Math.abs(Math.sin(t * 7)) };
        } },
        // It said so.
        right: { dur: 2.4, say: [[0.1, 'chime']], at: function (t) {
            var w = hold(t, 0.05, 0.35, 1.9, 2.3);
            return { conjure: 0.75 * w, third: w, lid: 0.12 + 0.33 * w, low: 0.35 * w, nod: 0.16 * Math.sin(t * 6) * w, up: 0.05 * w, open: 0 };
        } },
        // It did not say that. It is looking at something else.
        wrong: { dur: 3.2, say: [[0.25, 'fizzle'], [0.55, 'tap'], [0.95, 'tap'], [1.2, 'tap']], at: function (t, s) {
            var w = hold(t, 0.15, 0.5, 2.5, 3.0), f = t - 0.2;
            // Its worlds come down with it, and bounce.
            var d = f < 0 ? 0 : f < 0.35 ? f * f / 0.1225 : f < 0.75 ? 1 - 0.45 * Math.sin((f - 0.35) / 0.4 * Math.PI) : f < 1.0 ? 1 - 0.18 * Math.sin((f - 0.75) / 0.25 * Math.PI) : 1;
            return { up: -0.035 * w, yaw: -0.65 * s * w, smile: -1, lid: 0.12 + 0.22 * w, mood: -0.9 * w, tip: 0.12 * s * w, drop: d * (1 - span(t, 2.4, 3.0)) };
        } },
        // There are three of them and it has two hands.
        trick: { dur: 5.0, say: [[0.2, 'vision'], [1.3, 'chime'], [3.2, 'chime']], at: function (t) {
            var w = hold(t, 0.1, 0.8, 4.2, 4.8);
            return { juggle: w, yaw: 0.22 * Math.sin(t * 4) * w, nod: -0.12 * w, tip: 0.10 * Math.sin(t * 2) * w, lid: 0, third: hold(t, 1.8, 2.1, 4.0, 4.4), open: 0.3 * w, low: 0.3 * hold(t, 1.8, 2.1, 4.0, 4.4) };
        } },
        joy: { dur: 2.0, say: [[0.1, 'chime']], at: function (t) {
            return { up: 0.05 * Math.abs(Math.sin(t * 5)), conjure: 0.9, roll: 0.14 * Math.sin(t * 10), open: 0.8, low: 0.4, lid: 0, third: 0.6 };
        } },
        ace: { dur: 3.0, say: [[0.1, 'vision'], [1.2, 'chime']], at: function (t) {
            return { up: 0.12 * hold(t, 0.1, 0.8, 2.0, 2.8), spin: 3 * span(t, 0.3, 1.7), conjure: 1, third: 1, open: 0.9, low: 0.3, lid: 0 };
        } },
        // All three shut. It would rather not have seen that.
        bad: { dur: 2.6, say: [[0.2, 'fizzle']], at: function (t) {
            var w = hold(t, 0.1, 0.4, 2.0, 2.5);
            return { lid: 0.12 + 0.75 * w, yaw: 0.28 * Math.sin(t * 6) * w, smile: -1, mood: -0.6 * w, up: -0.03 * w };
        } },
        splash: { dur: 2.4, say: [[0.1, 'fizzle']], at: function (t) {
            var w = hold(t, 0.05, 0.25, 1.8, 2.3);
            return { third: w, lid: 0, open: 0.9 * w, conjure: 0.6 * w, up: 0.04 * w, mood: -1 * w };
        } },
        meh: { dur: 1.8, say: [[0.2, 'chime']], at: function (t, s) { return { tip: 0.16 * s * hold(t, 0.1, 0.4, 1.2, 1.6), lid: 0.4, conjure: 0.3 * hold(t, 0.1, 0.4, 1.2, 1.6) }; } },
        poke: { dur: 1.2, say: [[0, 'chime']], at: function (t) { return { spin: span(t, 0, 0.9), up: 0.04 * hold(t, 0, 0.2, 0.7, 1.1), third: 1, lid: 0, open: 0.6 }; } },
        // The third eye has a look about by itself.
        idle: { dur: 3.4, at: function (t) {
            var w = hold(t, 0.3, 0.8, 2.6, 3.1);
            return { lid: 0.12 + 0.8 * w, third: w, yaw: 0.25 * Math.sin(t * 2.4) * w, conjure: 0.25 * w };
        } }
    };

    /* ── one of them ───────────────────────────────────────────────────── */

    // Asked for less movement, it answers with its face and stays put.
    var STILL = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var EVERY = 11, DOZE = 50;        // seconds: a thing to do while waiting, and then a nap
    var POKED = 2.5;                  // pokes no further apart than this are in a row
    // The long ones with props. They make way when a swing goes back.
    var SHOWS = { trick: 1, splash: 1, sand: 1 };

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
        var pupils = ['R', 'L', 'C'].filter(function (n) { return k.by['pupil' + n]; }).map(function (n) { return { bone: k.by['pupil' + n], x: 0, y: -1, vx: 0, vy: 0 }; });
        var now = {}, want = {}, A = { id: kind, root: root, mesh: mesh, bones: k.by, act: null, look: null, side: 1, t: Math.random() * 9, waited: 0, tense: 0, onSay: null, still: STILL };
        KEYS.forEach(function (n) { now[n] = REST[n]; });
        var blink = 2, wasUp = 0, wasV = 0, turnOf = 0, glance = 2, gaze = 0, pokes = 0, poked = -9;

        A.play = function (name) {
            if (name === 'poke') {
                if (A.act && A.act.name === 'trick') return;      // it is busy
                pokes = A.t - poked < POKED ? pokes + 1 : 1; poked = A.t;
                if (pokes >= 3 && !A.still) { pokes = 0; name = 'trick'; }
            }
            var a = ACTS[kind][name];
            if (!a || (name === 'trick' && A.still)) return;
            A.act = { a: a, name: name, t: 0, said: 0, quit: 0 };
            A.waited = 0;
        };
        A.knows = function (name) { return !!ACTS[kind][name]; };
        A.tick = function (dt) {
            dt = clamp(dt || 0, 0, 0.1);
            A.t += dt;
            KEYS.forEach(function (n) { want[n] = REST[n]; });
            var a = A.act, n;
            if (a) {
                a.t += dt;
                var says = a.a.say || [];
                while (a.said < says.length && a.t >= says[a.said][0]) { if (A.onSay) A.onSay(says[a.said][1]); a.said++; }
                if (A.tense && SHOWS[a.name]) a.quit += dt;
                if (a.t >= a.a.dur || a.quit > 0.25) A.act = a = null;
                else {
                    var p = (A.still && a.a.calm || a.a.at)(a.t, A.side), left = 1 - a.quit / 0.25;
                    for (n in p) if (n in REST) want[n] = EXACT[n] ? REST[n] + (p[n] - REST[n]) * left : p[n];
                }
            }
            if (!a) {
                if (A.look || A.tense) A.waited = 0; else A.waited += dt;
                var nap = span(A.waited, DOZE, DOZE + 3);
                // Breathing, and looking about.
                want.sq = 0.012 * Math.sin(A.t * (nap > 0.5 ? 1.5 : 2.4)) * (1 + 1.5 * nap);
                want.tip = 0.05 * Math.sin(A.t * 0.7);
                // Its weight goes from one foot to the other, its arms with it, and
                // it has a look at something: the hole, the bag, you.
                want.roll = 0.028 * Math.sin(A.t * 0.9) * (1 - nap);
                want.armL = 0.05 + 0.05 * Math.sin(A.t * 1.3); want.armR = 0.05 + 0.05 * Math.sin(A.t * 1.3 + 1.4);
                if (kind === 'goose') want.armL = want.armR = 0;
                if ((glance -= dt) < 0) { glance = 1.6 + Math.random() * 3; gaze = Math.random() < 0.4 ? 0 : (Math.random() < 0.7 ? A.side : -A.side) * (0.2 + 0.3 * Math.random()); }
                want.yaw = gaze * (1 - nap); want.neck = 0.12 * Math.sin(A.t * 0.8);
                want.puff = kind === 'frog' ? 0.22 + 0.18 * Math.sin(A.t * 5) : 0;
                want.lid = REST.lid + 0.88 * nap;
                want.nod = 0.30 * nap;
                want.neck += -0.8 * nap;
                // A ball in the air turns all of it, not just the head.
                if (A.look) { want.yaw = 0.45 * A.look.x; want.turn = 0.22 * A.look.x; want.roll = 0; want.nod = -0.30 * A.look.y; want.lid = 0; want.neck = 0.6; }
                // A swing going back: down it goes, eyes on the ball.
                if (A.tense) { want.sq = 0.14 * A.tense; want.lid = 0; want.neck = -0.5 * A.tense; want.yaw = 0.45 * A.side; want.armL = want.armR = kind === 'goose' ? 0 : 0.4 * A.tense; want.smile = 0.4; }
                else if (!A.look && A.waited > EVERY && A.waited < DOZE && A.waited % EVERY < dt) { var w = A.waited; A.play(!A.still && turnOf++ % 2 ? 'trick' : 'idle'); A.waited = w; }
            }
            if (A.still) MOVES.forEach(function (m) { want[m] = 0; });
            // A blink, now and then, whatever else is going on.
            blink -= dt;
            if (blink < 0) blink = 1.8 + Math.random() * 3.5;
            var soft = 1 - Math.pow(3e-7, dt);
            KEYS.forEach(function (n) { now[n] = EXACT[n] ? want[n] : now[n] + (want[n] - now[n]) * soft; });
            pose(k.by, now, A.t, blink < 0.11 ? 1 : 0);
            var high = now.up + (k.by.orbit ? 0.05 : 0);
            mesh.material.userData.floor.value = k.by.crown && now.pool ? 0.001 : -9;
            shade.position.x = now.go;
            shade.material.opacity = 0.34 * (1 - clamp(high * 4, 0, 0.7)) * (k.by.crown ? 1 - clamp(now.pool * 12, 0, 1) : 1);
            shade.scale.setScalar(1 - clamp(high * 2, 0, 0.4));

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

    var _p = null, _q = null;
    // Whatever this one has in the way of props (none of it is ever quite nought: a normal matrix has to invert).
    function props(b, P, t) {
        function size(bone, x, y, z) { bone.scale.set(x || 1e-4, (y === undefined ? x : y) || 1e-4, (z === undefined ? x : z) || 1e-4); }
        if (b.held) size(b.held, P.held);
        if (b.ball) { size(b.ball, P.ball); b.ball.position.set(P.bx, P.by, P.bz); b.ball.rotation.set(0.5, 0, -P.bspin); }
        if (b.gulp) { size(b.gulp, P.gulp ? 1 : 0); b.gulp.position.y = 0.060 - 0.135 * P.gulp; }
        if (b.pool) { size(b.pool, P.pool, P.pool ? 1 : 0, P.pool); b.pool.position.x = P.px; }
        if (b.crown) size(b.crown, P.crown && 0.05 + 0.13 * P.crown, 0.15 * P.crown, P.crown && 0.05 + 0.13 * P.crown);
        if (b.castle) { size(b.castle, P.castle && 0.6 + 0.4 * P.castle, P.castle, P.castle && 0.6 + 0.4 * P.castle); b.castle.position.set(P.cx, 0, 0.02); }
        if (b.fish) {
            size(b.pour, P.pour, P.pour && 0.185); size(b.sift, P.sift, P.sift && 0.185);
            b.pour.position.set(P.px, 0.188, -0.03); b.sift.position.copy(b.pour.position);
            b.pour.rotation.y = b.sift.rotation.y = t * 9;
            b.pool.position.z = -0.03;
            size(b.heap, 0.075 * P.heap); b.heap.position.set(P.px, 0, -0.03);
            size(b.fish, 1.25 * P.fish); b.fish.position.set(P.fx, P.fy, 0.02); b.fish.rotation.z = P.fr;
            size(b.gum, P.gum, P.gum && P.gumy, P.gum);
        }
    }

    // The bones, from the numbers.
    function pose(b, P, t, blink) {
        if (!_p) { _p = V(0, 0, 0); _q = V(0, 0, 0); }
        var wide = 1 + P.sq * 0.6, tall = 1 - P.sq, away = b.curl ? 1 - span(P.curl, 0.35, 0.65) : 1;
        b.body.position.y = P.up;
        b.body.scale.set(wide * away || 1e-4, tall * away || 1e-4, wide * away || 1e-4);
        b.body.rotation.set(P.lean + P.flip * TAU, P.turn, P.roll);
        b.body.position.x = P.go;
        props(b, P, t);
        // End over end about the middle, not the feet.
        if (P.flip) { var a = P.flip * TAU, m = 0.12; b.body.position.y = P.up + m - m * Math.cos(a); b.body.position.z = -m * Math.sin(a); } else b.body.position.z = 0;
        if (b.curl) {
            var c = span(P.curl, 0.35, 0.65) || 1e-4;
            b.curl.scale.setScalar(c);
            b.curl.position.set(P.go + P.roll * 0.08, 0.088 + P.up, 0);
            b.curl.rotation.set(P.spin * TAU, 0, P.roll);
        }
        if (b.neck0) {
            // Drawn up it is a stick; let down it folds forward from the breast.
            b.neck0.rotation.set(0.30 - 0.26 * P.neck + 0.75 * P.reach, P.yaw * 0.3, P.tip * 0.5);
            b.neck1.rotation.set(-0.42 + 0.36 * P.neck + 0.30 * P.reach - 0.15 * Math.min(0, P.neck), P.yaw * 0.3, P.tip * 0.5);
            b.neck2.rotation.set(0.10 - 0.10 * P.neck - 0.75 * P.reach, P.yaw * 0.4, 0);
            b.head.rotation.set(P.nod + 0.02, 0, P.tip);
            b.jaw.rotation.x = 0.55 * P.open;
        } else if (!b.smile) {
            // The shoe: the upper lifts off its sole, and it turns all of itself.
            b.head.rotation.set(P.nod * 0.3 - 0.40 * P.open, 0, P.tip * 0.3);
            b.body.rotation.y = P.turn + P.yaw * 0.8 + P.spin * TAU;
        } else {
            b.head.rotation.set(P.nod, P.yaw, P.tip);
            b.smile.scale.setScalar(P.smile < 0 ? 1e-4 : 1);
            b.frown.scale.setScalar(P.smile < 0 ? 1 : 1e-4);
            b.gape.scale.set(P.open > 0.03 ? 0.7 + 0.3 * P.open : 1e-4, P.open > 0.03 ? P.open : 1e-4, 1);
        }
        ['L', 'R'].forEach(function (n) {
            var s = n === 'L' ? 1 : -1, r = P['arm' + n];
            if (!b['arm' + n]) { /* it has none */ }
            else if (b.neck0) b['arm' + n].rotation.set(0, s * 0.25 * r, s * (1.9 * r + 0.75 * P.flap * r * Math.sin(t * 30)));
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
        if (b.orbit) {
            // It never quite holds still, and nor does anything round it.
            var hang = 0.024 + 0.009 * Math.sin(t * 1.7), c2 = P.conjure;
            b.body.position.y += hang;
            b.head.rotation.y += P.spin * TAU;
            b.orbit.rotation.set(0.60, -t * 0.7, 0.16);
            for (var i = 0; i < 3; i++) {
                /* Round the head; or from one glove over to the other and back,
                   a third of the way apart; or on the floor and still going round. */
                var o = b['world' + i], g = i / 3 * TAU, far = 0.137 * (1 + 0.12 * c2);
                _p.set(Math.cos(g) * far, 0.012 * (i - 1), Math.sin(g) * far).applyEuler(b.orbit.rotation);
                _p.y += 0.150;
                var u = t * 1.5 + i * 2 / 3, q = u % 1, way = Math.floor(u) % 2 ? 1 : -1;
                _q.set(way * 0.118 * Math.cos(q * Math.PI), 0.125 + 0.80 * q * (1 - q), 0.125);
                _p.lerp(_q, P.juggle);
                _p.y += (0.018 - b.body.position.y - _p.y) * P.drop;
                o.position.copy(_p);
                o.rotation.set(0.3, -t * 1.6, 0);
            }
            b.lidC.rotation.set(-1.25 + 2.35 * (1 - P.third), 0, 0);
            b.lidC.scale.setScalar(1.05);           // clear of the lower one, which it shuts right over
            b.lowC.rotation.set(1.35 - 1.2 * (1 - P.third), 0, 0);
            ['L', 'R'].forEach(function (n) {
                var s = n === 'L' ? 1 : -1, w = t * 4.2 + (s > 0 ? 0 : Math.PI);
                b['hand' + n].position.set(s * (0.128 + 0.012 * Math.cos(w) * c2), 0.088 + 0.006 * Math.sin(t * 2.1 + s) + c2 * (0.075 + 0.022 * Math.sin(w)), 0.045 + 0.030 * c2);
                b['hand' + n].rotation.set(0.25 - 1.15 * c2, -s * (0.25 + 0.25 * c2), s * 0.25 * Math.sin(w) * c2);
                if (P.juggle) {
                    // Palms up under what comes down, with a toss in time.
                    b['hand' + n].position.lerp(_q.set(s * 0.118, 0.095 + 0.014 * Math.cos(t * 1.5 * TAU), 0.110), P.juggle);
                    b['hand' + n].rotation.z += s * Math.PI * P.juggle;
                }
            });
        }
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
