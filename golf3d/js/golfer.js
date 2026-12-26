/* The golfer: the person holding the club at the ball, on Home Turf only
   (`G3.realHole`; the owner: "only enable the human for real golf course
   type").

   A real body with a goofy head. The owner, 2026-12-22, on a grey faceted
   figure: "Abstract i like more, but a bit too much. Would like more like a
   Mii. Some color. Googley eyes."; and on the Mii that made: "something in
   between? Real life body Dimensions but s bit goof head?" So: a grown man's
   joints under simple smooth shapes, no fingers, bright clothes, and a head a
   size too big with the eyes the bag has (bag.js → "the googly eyes"), loose
   pupils and all.

   **They are life size.** The first golfer was cut to fit a phone at the
   address seat, under half of a person beside a flagstick that is life size,
   and "the scale is so weird when you zoom" was the answer. Everything here is
   in metres; bag.js draws a metre as the course does (`LONG_M`), and gives
   them clubs of real length. If they do not fit the picture, move the camera.

   One mesh, one material, one draw: every part is a turned or a blown shape in
   vertex colours, skinned to the bones `pose` sets. A bone here is just a
   matrix: where that part is now, times the inverse of where it was modelled.
   The pupils are bones too.

   The frame is bag.js's address frame: x at the target, y up, the ball at the
   origin and the golfer on the +z side of it facing -z. As modelled that is a
   left-hander; a righty is the mirror, and the scale of the root does that.
   `lead` is the side nearer the target (+x), `trail` the other. */
(function (G3) {
    'use strict';

    var INK = {
        skin: 0xf2bb90, shirt: 0xe8432e, trim: 0xffffff, trousers: 0x3c4c72,
        shoe: 0xf6f6f2, sole: 0xe8432e, lace: 0xb9bcc4, cap: 0xf4f2ec, brim: 0xe8432e, hair: 0x4b2a18,
        auburn: 0x8a4a24,
        glove: 0xfdfdfd, white: 0xfefefe, black: 0x08080a, mouth: 0x5a2420, throat: 0x3a0f10,
        smoke: 0xf1efe9, soot: 0xa9a49b, earth: 0x6b4a2b, turf: 0x4c7a2a, fire: 0xff9a1f, spark: 0xffe27a,
        button: 0xffffff, strap: 0xe8432e, sock: 0xffffff, extra: 0xffffff, jewel: 0xe8432e, cape: 0xe8432e, belt: 0x5b3d25,
        glass: 0x1d4a2b, foil: 0xe0b23c, label: 0xf3ead2, cork: 0xc79a64, foam: 0xfff6dc
    };

    /* What each colour is made of: [gloss, skin, cloth]. Gloss is how sharp and
       bright the sun is in it, skin lets a little light through at the edge of
       the shade, cloth is woven and has a nap that catches light where it
       turns away. "It's a bit too glossy?", and then "the glossiness can be
       selective. Like the eyes for example. But not the fabric or skin": so
       whatever is any part skin or cloth has none at all (`sheen`), whatever
       an outfit in balls.js says of it, and what is hard keeps its own: eyes,
       steel, gold, polished shoes. `white` and `black` are the eyes'. */
    var STUFF = { skin: [0, 1, 0], auburn: [0, 0, 0.6], mouth: [0.15, 0, 0], hair: [0, 0, 0.6],
        shoe: [0.28, 0, 0], sole: [0.10, 0, 0], white: [1.15, 0, 0], black: [1.15, 0, 0], glove: [0, 0, 0.7],
        glass: [0.95, 0, 0], foil: [0.7, 0, 0], label: [0.2, 0, 0] };
    var CLOTH = [0, 0, 1];
    function sheen(of) { return of[1] > 0 || of[2] > 0 ? 0 : of[0]; }
    var MADE = {};
    Object.keys(INK).forEach(function (n) { MADE[INK[n]] = MADE[INK[n]] || STUFF[n] || CLOTH; });

    /* The body, in metres: a grown man's, joint for joint, so that a club of
       real length is held the way one is, with the arms hanging. Only the head
       is too big, by half ("head can be a bit bigger for the avatar"). Joints first; the shapes are built
       round them. */
    var H = 1.86;
    var HIP_Y = 0.90, HIP_X = 0.088, KNEE_Y = 0.485, ANKLE_Y = 0.08, ANKLE_X = 0.10,
        BELLY_Y = 1.03, CHEST_Y = 1.17, SHOULDER_Y = 1.42, SHOULDER_X = 0.182, NECK_Y = 1.475,
        HEAD_Y = 1.682, HEAD_R = 0.166,
        UPPER = 0.295, FORE = 0.262, HAND = 0.049, PALM = 0.045;
    var SPINE = SHOULDER_Y - HIP_Y;
    var UPHILL = 0.42;                // how far above the ball the feet can stand, in metres

    /* How they stand and how far each part goes, radians for a whole turn. */
    var STANCE = 0.235, STANCE_PUTT = 0.16;
    var ARM_BACK = 2.3, ARM_ON = 2.4, WRIST_BACK = 1.95, WRIST_ON = 2.1,
        TURN_BACK = 1.5, TURN_ON = 1.7, HIPS_BACK = 0.75, HIPS_ON = 1.4;

    var PLANE = { RISE: 0.20, ROUND: 0.12, TILT: 0.50 };     // what a whole step flat or steep does: metres, metres, radians
    var PUFF_Y = -3;             // where the smoke is modelled, clear of everybody
    var BONES = ['pelvis', 'belly', 'chest', 'head', 'browL', 'browR'];
    ['lead', 'trail'].forEach(function (n) {
        ['Upper', 'Fore', 'Hand', 'Thigh', 'Shin', 'Foot'].forEach(function (p) { BONES.push(n + p); });
    });
    BONES.push('hem');           // the bottom of the shirt: with the hips, and drawn in to them when they lie down (`K.tuck`)
    BONES.push('smoke', 'fire', 'ring', 'mound', 'bottle', 'cork');     // nothing, until something goes bang or somebody arrives (`effects`)
    var B = {};
    BONES.forEach(function (n, i) { B[n] = i; });
    var SIDE = { lead: 1, trail: -1 };

    function V(x, y, z) { return new THREE.Vector3(x, y, z); }
    function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
    function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
    function mix(a, b, t) { return a + (b - a) * t; }

    /* ── building ──────────────────────────────────────────────────────── */

    // Shapes into one geometry. `skin(x, y, z)` answers [bone, bone, share of
    // the second], or a bone's index for a part that does not bend.
    /* Which cloth a point is of, 0..4, and how loose it hangs there: a shirt
       and a sleeve from nothing at the chest and the shoulder to all of it at
       the hem, a trouser leg from the knee to the shoe (`drape`). A sock is 5 or
       6 and the seat of the trousers 7: they only need to know their print. */
    var TAIL = 8;                // a ponytail, which hangs on the sixth of the weights (HANG)
    var SLACK = [
        function (y) { return ease((1.18 - y) / (1.18 - HIP_Y)); },
        function (y) { return ease((SHOULDER_Y - y) / 0.17); }, null,
        function (y) { return ease((KNEE_Y + 0.08 - y) / 0.40); }, null
    ];
    SLACK[2] = SLACK[1]; SLACK[4] = SLACK[3];
    SLACK[TAIL] = function (y) { return Math.pow(clamp((HEAD_Y - 0.03 - y) / 0.28, 0, 1), 1.1); };
    /* `look` is the outfit (balls.js → OUTFITS): a colour given as a name
       ('shirt', 'trousers') is that outfit's, and only what is of the named
       cloth takes its print (`PRINTS`). `loose` is how much of a cloth's
       slack this one has. */
    var PRINTED = { shirt: 1, trousers: 1, sock: 1 };
    function Kit(look, body) { this.body = BODIES[body] || BODIES.m; this.look = look || {}; this.loose = 1; this.zone = -1; this.strand = 0; this.p = []; this.n = []; this.c = []; this.m = []; this.l = []; this.si = []; this.sw = []; this.i = []; }
    // `stuff` is what it is made of, when its colour does not say (STUFF).
    Kit.prototype.hex = function (ink) {
        if (typeof ink !== 'string') return ink;
        var own = this.look.ink && this.look.ink[ink];
        return own === undefined ? INK[ink] : own;
    };
    Kit.prototype.of = function (ink) {
        if (typeof ink !== 'string') return MADE[ink] || CLOTH;
        return (this.look.stuff && this.look.stuff[ink]) || STUFF[ink] || CLOTH;
    };
    Kit.prototype.add = function (geo, hex, skin, m, stuff) {
        if (m) geo.applyMatrix4(m);
        var ink = typeof hex === 'function' ? hex : null, col = new THREE.Color(ink ? 0 : this.hex(hex)).convertSRGBToLinear();
        var base = this.p.length / 3, pos = geo.attributes.position, nor = geo.attributes.normal, k;
        for (k = 0; k < pos.count; k++) {
            var x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k), w = typeof skin === 'function' ? skin(x, y, z) : [skin, 0, 0];
            var name = ink ? ink(x, y, z) : hex;
            if (ink) col.setHex(this.hex(name)).convertSRGBToLinear();
            this.p.push(x, y, z);
            this.n.push(nor.getX(k), nor.getY(k), nor.getZ(k));
            this.c.push(col.r, col.g, col.b);
            var of = stuff || this.of(name);
            this.m.push(sheen(of), of[1], of[2], 1);
            this.l.push(this.zone, SLACK[this.zone] ? SLACK[this.zone](y) * this.loose : 0, this.strand || (PRINTED[name] ? 1 : 0));
            // …or as many as four bones and their shares, as two lists.
            if (w.bones) { this.si.push(w.bones[0], w.bones[1], w.bones[2], 0); this.sw.push(w.by[0], w.by[1], w.by[2], 0); continue; }
            this.si.push(w[0], w[1], 0, 0);
            this.sw.push(1 - w[2], w[2], 0, 0);
        }
        if (geo.index) for (k = 0; k < geo.index.count; k++) this.i.push(base + geo.index.getX(k));
        else for (k = 0; k < pos.count; k++) this.i.push(base + k);
        geo.dispose();
        return this;
    };
    Kit.prototype.geometry = function () {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.setAttribute('stuff', new THREE.Float32BufferAttribute(shaded(this.p, this.n, this.m), 4));
        g.setAttribute('slack', new THREE.Float32BufferAttribute(this.l, 3));
        g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
        g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
        g.setIndex(this.i);
        return g;
    };
    function at(x, y, z, sx, sy, sz, rx, ry, rz) {
        return new THREE.Matrix4().compose(V(x, y, z),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')),
            V(sx || 1, sy || sx || 1, sz || sx || 1));
    }
    function ball(r, w, h) { return new THREE.SphereBufferGeometry(r, w || 24, h || 18); }
    // The half of a ball that faces +z.
    function dome(r, w, h) { return new THREE.SphereBufferGeometry(r, w, h, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2); }
    // A turned shape from [radius, height] pairs, bottom to top, smoothed.
    function turned(pts, seg, fine) {
        var curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return V(p[0], p[1], 0); }), false, 'centripetal');
        return new THREE.LatheBufferGeometry(curve.getPoints(pts.length * (fine || 4)).map(function (p) {
            return new THREE.Vector2(Math.max(0, p.x), p.y);
        }), seg || 20);
    }
    /* Folds: a turned shape pushed in and out along its own radius by
       `f(angle, y)`, metres, and lit as it then is. At each height in `cuts`
       the rows either side are brought together, so a colour can change there
       in a line and not a smear. */
    function folded(geo, f, cuts) {
        var p = geo.attributes.position, n = p.count, segs = geo.parameters.segments, rows = n / (segs + 1), i, j;
        (cuts || []).forEach(function (y) {
            for (j = 0; j < rows - 1 && p.getY(j + 1) <= y; j++);
            for (i = 0; i <= segs; i++) { p.setY(i * rows + j, y - 0.0006); p.setY(i * rows + j + 1, y + 0.0006); }
        });
        for (i = 0; i < n; i++) {
            var x = p.getX(i), z = p.getZ(i), r = Math.sqrt(x * x + z * z);
            if (r < 0.02) continue;
            var k = 1 + f(Math.atan2(x, -z), p.getY(i)) / r;
            p.setX(i, x * k); p.setZ(i, z * k);
        }
        geo.computeVertexNormals();
        // The first column and the last are the same place, so the same light.
        var N = geo.attributes.normal;
        for (j = 0; j < rows; j++) {
            var a = j, b = segs * rows + j, v = V(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
            N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z);
        }
        return geo;
    }
    function hump(y, at, wide) { var d = (y - at) / wide; return Math.exp(-d * d); }
    // A bend: all of one bone above `y + soft`, all of the next below `y - soft`.
    function bend(upper, lower, y, soft) {
        return function (px, py) { return [upper, lower, ease((y + soft - py) / (2 * soft))]; };
    }

    /* The shade parts throw on each other, worked out once as they are
       modelled: how much of the sky each point has a ball of the body in front
       of. It is what sets a chin on a neck and an arm off a side. */
    function shaded(p, n, m) {
        var by = [[0, HEAD_Y, 0, HEAD_R], [0, HEAD_Y + 0.10, -HEAD_R * 1.05, 0.07], [0, 1.30, 0, 0.13], [0, 1.12, 0, 0.12], [0, HIP_Y, 0, 0.12]];
        SIDEs(function (nm, s) {
            var X = s * SHOULDER_X, i;
            for (i = 0; i < 5; i++) by.push([X, SHOULDER_Y - 0.04 - i * 0.11, 0, 0.045]);
            for (i = 0; i < 6; i++) by.push([s * mix(HIP_X, ANKLE_X, i / 5), HIP_Y - 0.10 - i * 0.13, 0, 0.066 - i * 0.004]);
            by.push([s * ANKLE_X, 0.04, -0.05, 0.05]);
        });
        for (var i = 0, v = 0; i < p.length; i += 3, v += 4) {
            var open = 1;
            for (var b = 0; b < by.length; b++) {
                var dx = by[b][0] - p[i], dy = by[b][1] - p[i + 1], dz = by[b][2] - p[i + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz), r = by[b][3];
                // Less and less by a ball this point is nearly the skin of itself.
                if (d < r * 1.2 || d > r * 6) continue;
                var up = (dx * n[i] + dy * n[i + 1] + dz * n[i + 2]) / d;
                if (up > 0) open *= 1 - Math.min(0.85, up * r * r / (d * d) * 1.5 * ease((d / r - 1.2) / 0.9));
            }
            // The ground is a floor under all of it.
            open *= 1 - 0.30 * Math.max(0, -n[i + 1]) - 0.12 * hump(p[i + 1], 0, 0.25);
            m[v + 3] = open;
        }
        return m;
    }

    /* Two people, on the same joints: everything they do, and every outfit, is
       the one thing for both. (The owner: "Also need a female golfer.") `m` is
       the one there was. A body is the widths the clothes are cut to: the
       [radius, height] of the shirt and the seat, how much finer the arms,
       neck and legs are, and the hair. */
    var BODIES = {
        m: { deep: 0.74, arm: 1, sleeve: 1, neck: 1, leg: function () { return 1; }, belt: 1,
            seat: [[0, HIP_Y - 0.100], [0.048, HIP_Y - 0.093], [0.096, HIP_Y - 0.050], [0.128, HIP_Y + 0.00], [0.130, HIP_Y + 0.05], [0.126, HIP_Y + 0.10], [0, HIP_Y + 0.125]],
            shirt: [[0.172, HIP_Y + 0.043], [0.174, HIP_Y + 0.045], [0.170, HIP_Y + 0.07], [0.158, HIP_Y + 0.13], [0.149, 1.08], [0.158, 1.20], [0.172, 1.30],
                [0.176, 1.37], [0.156, 1.42], [0.100, 1.460], [0.056, 1.486], [0, 1.49]],
            bust: function () { return 0; }, hair: shortHair, brow: 'hair' },
        f: { deep: 0.74, arm: 0.87, sleeve: 0.92, neck: 0.86, belt: 0.90, hair: longHair, brow: 'auburn',
            leg: function (y) { return mix(0.90, 1.03, ease((y - 0.40) / 0.35)); },
            seat: [[0, HIP_Y - 0.100], [0.050, HIP_Y - 0.093], [0.100, HIP_Y - 0.050], [0.134, HIP_Y + 0.00], [0.134, HIP_Y + 0.05], [0.120, HIP_Y + 0.10], [0, HIP_Y + 0.125]],
            shirt: [[0.177, HIP_Y + 0.038], [0.179, HIP_Y + 0.040], [0.172, HIP_Y + 0.07], [0.150, HIP_Y + 0.13], [0.134, 1.095], [0.144, 1.19], [0.157, 1.28],
                [0.163, 1.36], [0.146, 1.418], [0.092, 1.460], [0.050, 1.486], [0, 1.49]],
            bust: function (a, y) { return 0.030 * hump(y, y > 1.275 ? 1.275 : 1.268, y > 1.275 ? 0.075 : 0.048) * (hump(a, 0.44, 0.40) + hump(a, -0.44, 0.40)); } }
    };
    function thinner(pts, by) { return pts.map(function (p) { return [p[0] * (typeof by === 'function' ? by(p[1]) : by), p[1]]; }); }

    /* As it is modelled: standing straight, arms hanging, facing -z. */
    function shapes(look, body) {
        var k = new Kit(look, body), O = k.body, L = k.look, legs = L.legs || 'long', long = L.sleeve === 'long';

        // The trousers' seat, and the shirt hanging out over it.
        var hips = hipped(O, thinner(LEG[legs] || LEG.long, O.leg)), seat = turned(O.seat, 24, 4);
        seat.applyMatrix4(at(0, 0, SEAT_Z, 1, 1, SEAT_DEEP));
        k.zone = 7;
        k.add(hips.smooth(seat), 'trousers', function (x, y) { return hips.skin(x, y, x < 0 ? -1 : 1); });
        k.zone = 0;
        k.add(folded(turned(O.shirt, 36, 5), function (a, y) {
            // Hanging in soft pleats at the hem, and pulling from the arms.
            // Out to the shoulders at the sides, for the sleeves to run on from.
            return O.bust(a, y) + 0.030 * O.sleeve * Math.pow(Math.abs(Math.sin(a)), 4) * hump(y, 1.402, 0.055) + 0.0055 * Math.sin(a * 7 + 1.2 * Math.sin(a * 2) + y * 6) * hump(y, HIP_Y, 0.14) +
                0.0025 * Math.sin(y * 46 + 2.2 * Math.cos(a * 2)) * hump(y, 1.13, 0.09) +
                0.0030 * Math.sin(a * 4 + y * 24) * hump(y, 1.30, 0.08);
        }, [1.245, 1.300]),
            function (x, y) { return !L.plain && y > 1.245 && y < 1.300 ? 'trim' : 'shirt'; }, function (x, y) {
                return y < BELLY_Y + 0.04 ? [B.hem, B.belly, ease((y - HIP_Y - 0.03) / (BELLY_Y + 0.01 - HIP_Y))] :
                    [B.belly, B.chest, ease((y - BELLY_Y - 0.04) / (CHEST_Y + 0.05 - BELLY_Y - 0.04))];
            }, at(0, 0, 0, 1, 1, O.deep));
        k.zone = -1;
        // The collar, and the shirt front with its two buttons.
        k.add(new THREE.TorusBufferGeometry(0.060 * O.neck, 0.015, 8, 24), 'trim', B.chest, at(0, 1.474, -0.004, 1, 0.92, 1, Math.PI / 2 + 0.14));
        (L.buttons || [1.40, 1.35]).forEach(function (y) { k.add(ball(0.008, 10, 8), 'button', B.chest, at(0, y, front(O, y), 1, 1, 0.5)); });

        SIDEs(function (n, s) {
            // Arms straight down from the shoulder; a sleeve over the top of each.
            var X = s * SHOULDER_X, el = SHOULDER_Y - UPPER, up = B[n + 'Upper'], fo = B[n + 'Fore'];
            // …and nothing under a long one.
            if (!long) k.add(turned(thinner([[0, el - FORE - 0.02], [0.025, el - FORE - 0.010], [0.028, el - FORE + 0.03], [0.038, el - 0.075], [0.037, el], [0.043, el + 0.10], [0.045, SHOULDER_Y - 0.10], [0.030, SHOULDER_Y - 0.075], [0, SHOULDER_Y - 0.07]], O.arm), 18),
                INK.skin, bend(up, fo, el, 0.045), at(X, 0, 0));
            k.zone = s > 0 ? 1 : 2;
            if (long) longSleeve(k, X, el, up, fo, s);
            else k.add(folded(turned(thinner([[0.050, SHOULDER_Y - 0.170], [0.059, SHOULDER_Y - 0.172], [0.061, SHOULDER_Y - 0.14], [0.063, SHOULDER_Y - 0.07], [0.059, SHOULDER_Y - 0.022], [0.043, SHOULDER_Y + 0.010], [0.020, SHOULDER_Y + 0.024], [0, SHOULDER_Y + 0.027]], O.sleeve), 26), function (a, y) {
                return 0.0030 * Math.sin(a * 5 + y * 40) * hump(y, SHOULDER_Y - 0.10, 0.06);
            }, [SHOULDER_Y - 0.150]),
                function (x, y) { return y < SHOULDER_Y - 0.150 ? 'trim' : 'shirt'; }, yoke(up), at(X, 0, 0));
            k.zone = -1;
            fist(k, B[n + 'Hand'], n === 'lead' ? 'glove' : INK.skin, X, el - FORE - PALM, s);
            if (n === 'lead' && !long) k.add(new THREE.TorusBufferGeometry(0.036, 0.0085, 8, 20), 'strap', fo, at(X, el - FORE + 0.004, 0, 1, 1, 1, Math.PI / 2));

            // Legs, a little wider at the cuff than the shin inside it.
            var hx = s * HIP_X, ax = s * ANKLE_X, th = B[n + 'Thigh'], sh = B[n + 'Shin'];
            if (legs === 'shorts' || legs === 'plus') bareLeg(k, legs, s, hx, ax, th, sh);
            var leg = folded(turned(thinner(LEG[legs] || LEG.long, O.leg), 22, 5), function (a, y) {
                // Behind the knee, stacked on the shoe, drawn from the crotch, and a pressed crease.
                return 0.0042 * Math.sin((y - KNEE_Y) * 120 + 2.2 * Math.cos(a)) * hump(y, KNEE_Y, 0.075) +
                    0.0050 * Math.sin(y * 150 + 2.4 * Math.cos(a + s)) * hump(y, 0.135, 0.045) +
                    0.0040 * Math.sin(a * 5 + s + y * 34) * hump(y, 0.77, 0.075) +
                    0.0030 * Math.sin(a * 3 + y * 11 + s) * hump(y, 0.32, 0.16) +
                    0.0034 * (hump(a, 0, 0.10) + hump(Math.abs(a), Math.PI, 0.10)) * hump(y, 0.40, 0.30);
            });
            k.zone = s > 0 ? 3 : 4;
            // Nothing blows about that is short, gathered at the knee or tucked in a boot.
            k.loose = legs === 'long' ? 1 : 0;
            var knee = bend(th, sh, KNEE_Y, 0.06);
            k.add(hips.smooth(along(leg, ax, hx)), 'trousers', function (x, y, z) { return y > 0.66 ? hips.skin(x, y, s) : knee(x, y, z); });
            k.zone = -1; k.loose = 1;
            if (legs === 'boots') k.add(along(turned(thinner([[0.050, 0.055], [0.062, 0.06], [0.065, 0.14], [0.067, 0.25], [0.071, 0.325], [0.074, 0.333], [0.071, 0.341], [0.058, 0.338]], O.leg), 18, 3), ax, hx), 'shoe', sh);
            // Shoes: a round toe on a bright sole, turned out a little.
            var ft = B[n + 'Foot'], out = -s * 0.22;
            k.add(ball(0.054, 22, 14), 'shoe', ft, at(ax + s * 0.012, 0.050, -0.058, 0.92, 0.76, 2.25, 0, out));
            k.add(ball(0.046, 18, 12), 'shoe', ft, at(ax, 0.060, 0.020, 1, 0.95, 1.1));
            [0, 1, 2].forEach(function (i) {
                k.add(new THREE.BoxBufferGeometry(0.044 - i * 0.003, 0.006, 0.009), 'lace', ft, at(ax + s * (0.004 + i * 0.005), 0.089 - i * 0.0065, -0.052 - i * 0.024, 1, 1, 1, 0.30, out));
            });
            k.add(new THREE.CylinderBufferGeometry(0.054, 0.054, 0.022, 28), 'sole', ft, at(ax + s * 0.011, 0.012, -0.054, 0.98, 1, 2.30, 0, out));
        });

        (L.extras || []).forEach(function (n) { EXTRAS[n](k); });
        head(k);
        return k.geometry();
    }
    /* What is only there for a moment: the smoke and the flash of a bang, and
       everything an arrival brings (ACTS, `warp`). A second mesh on the same
       bones and in the same material, so no program and no light is ever
       added, hidden the rest of the time. Most of it is moved by the shader:
       `slack` is [which it is, a number of its own, 0], and what it is
       doing is in `gWarp`. */
    var MOTE = 9, SPARK = 10, CLOD = 12, PUFF = 13, FOAM = 14, MOTES = 560, SPARKS = 150, CLODS = 54, DROPS = 420, AIRBORNE = 0.87;
    function effects(body) {
        var k = new Kit({}, 'm'), i, a, u, w;
        k.zone = PUFF;
        // A bang, modelled well out of the way: a flash with points, in a ball of smoke.
        for (i = 0; i < 8; i++) {
            u = i / 7 * 2 - 1; w = Math.sqrt(1 - u * u * 0.8); a = i * 2.4;
            var r = 0.30 + 0.09 * Math.sin(i * 5.1);
            k.add(ball(r, 10, 8), i % 3 ? INK.smoke : INK.soot, B.smoke, at(Math.cos(a) * w * 0.40, PUFF_Y + u * 0.44, Math.sin(a) * w * 0.40));
        }
        for (i = 0; i < 12; i++) {
            u = 1 - (i + 0.5) / 6; w = Math.sqrt(1 - u * u); a = i * 2.4;
            var d = V(Math.cos(a) * w, u, Math.sin(a) * w);
            k.add(new THREE.ConeBufferGeometry(0.17, 0.62, 6), i % 2 ? INK.fire : INK.spark, B.fire,
                new THREE.Matrix4().compose(d.clone().multiplyScalar(0.62).add(V(0, PUFF_Y, 0)), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d), V(1, 1, 1)));
        }
        k.add(ball(0.42, 12, 9), INK.spark, B.fire, at(0, PUFF_Y, 0));
        // The heap of earth something has come up through.
        for (i = 0; i < 13; i++) {
            a = i * 2.4; w = 0.31 * Math.sqrt(i / 13);
            k.add(ball(1, 8, 6), i % 4 === 1 ? INK.turf : i % 2 ? INK.earth : 0x553a21, B.mound,
                at(Math.cos(a) * w, PUFF_Y, Math.sin(a) * w, 0.10 + 0.03 * (i % 3), 0.115 - 0.17 * w, 0.10 + 0.02 * (i % 4), 0, a));
        }
        // A bottle, held where its neck begins, and its cork.
        k.add(turned([[0, -0.215], [0.036, -0.215], [0.043, -0.20], [0.043, -0.06], [0.034, -0.01], [0.018, 0.035], [0.015, 0.05]], 18, 3), 'glass', B.bottle, at(0, PUFF_Y, 0));
        k.add(turned([[0.0445, -0.165], [0.0452, -0.155], [0.0452, -0.085], [0.0445, -0.075]], 18, 2), 'label', B.bottle, at(0, PUFF_Y, 0));
        k.add(turned([[0.027, 0.012], [0.0205, 0.035], [0.0175, 0.055], [0.0175, 0.095], [0.020, 0.10], [0.020, 0.11], [0.012, 0.112]], 14, 2), 'foil', B.bottle, at(0, PUFF_Y, 0));
        k.add(turned([[0, -0.022], [0.012, -0.022], [0.012, 0.004], [0.018, 0.010], [0.018, 0.020], [0, 0.030]], 12, 2), 'cork', B.cork, at(0, PUFF_Y, 0));
        // Four corners of nothing much, for the shader to blow up and put somewhere.
        var CORNER = [[0, 1, 0], [0.94, -0.33, 0], [-0.47, -0.33, 0.82], [-0.47, -0.33, -0.82]], FACE = [0, 1, 2, 0, 2, 3, 0, 3, 1, 1, 3, 2];
        function speck(kind, seed, c, p, nor, si, sw) {
            var base = k.p.length / 3;
            for (var v = 0; v < 4; v++) {
                var q = p(v), m = nor(v);
                k.p.push(q[0], q[1], q[2]); k.n.push(m[0], m[1], m[2]); k.c.push(c[0], c[1], c[2]);
                k.m.push(0.03, 0, 1, 1); k.l.push(kind, seed, 0);
                k.si.push(si[0], si[1], 0, 0); k.sw.push(sw[0], sw[1], 0, 0);
            }
            FACE.forEach(function (f) { k.i.push(base + f); });
        }
        function seed(n) { var x = Math.sin(n * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); }
        var QUAD = [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]];
        // Motes: one for a point of the body here and there, of its colour, going where it goes.
        var g = body.attributes, n = g.position.count;
        for (i = 0; i < MOTES; i++) (function (v) {
            speck(MOTE, seed(i), [g.color.getX(v), g.color.getY(v), g.color.getZ(v)],
                function () { return [g.position.getX(v), g.position.getY(v), g.position.getZ(v)]; }, function (c) { return QUAD[c]; },
                [g.skinIndex.getX(v), g.skinIndex.getY(v)], [g.skinWeight.getX(v), g.skinWeight.getY(v)]);
        }(Math.floor((i * 0.7548 % 1) * n)));
        // Sparks run round a ring, some of them (z) thrown off it. In `position`: how far along, how far out.
        var LONG = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
        for (i = 0; i < SPARKS; i++) (function (s, fly) {
            speck(SPARK, s, fly ? [1.1, 0.62, 0.26] : [1.25, 0.86, 0.50],
                function (c) { return [LONG[c][0] * (fly ? 0.022 : 0.11), LONG[c][1] * (fly ? 0.004 : 0.0055), 0]; },
                function () { return [Math.cos(i * 2.4), Math.sin(i * 2.4), fly]; }, [B.ring, 0], [1, 0]);
        }(seed(i), i % 6 < 1 ? 1 : 0));
        // Clods of turf, each with the speed it goes up at for a normal.
        for (i = 0; i < CLODS; i++) (function (s) {
            var t = i * 2.4, r = 0.5 + 1.5 * s, v = [Math.cos(t) * r, 1.3 + 2.2 * seed(i + 70), Math.sin(t) * r], turf = i % 3 === 0;
            var c = new THREE.Color(turf ? INK.turf : INK.earth).convertSRGBToLinear();
            speck(CLOD, s, [c.r, c.g, c.b], function (e) { return CORNER[e]; }, function () { return v; }, [B.mound, 0], [1, 0]);
        }(seed(i)));
        // Foam: which way each drop leaves the bottle, for a normal.
        var froth = new THREE.Color(INK.foam).convertSRGBToLinear();
        for (i = 0; i < DROPS; i++) (function (s) {
            var t = i * 2.4, r = Math.sqrt(seed(i + 300)), v = [Math.cos(t) * r, seed(i + 600) * 2 - 1, Math.sin(t) * r];
            speck(FOAM, s, [froth.r, froth.g, froth.b], function (e) { return QUAD[e]; }, function () { return v; }, [B.bottle, 0], [1, 0]);
        }(seed(i + 900)));
        return k.geometry();
    }
    /* The mouth is a loop of lip and what is inside it, both laid on the face
       by the shader (`gLips`) from four numbers, `gMouth`: shut it is the
       smile it was born with. Each point says how far along it is (-1 to 1)
       and whether it is the top (1) or the bottom (-1) of it. */
    var LIP = 15, GUM = 16, EYES = 17;
    function mouth(k) {
        var N = 40, M = 6, base, i, j, u, v;
        function put(kind, u, v, q, n, ink) {
            var c = new THREE.Color(INK[ink]).convertSRGBToLinear();
            k.p.push(q.x, q.y, q.z); k.n.push(n.x, n.y, n.z); k.c.push(c.r, c.g, c.b);
            k.m.push(STUFF.mouth[0], 0, 0, 1); k.l.push(kind, u, v); k.si.push(B.head, 0, 0, 0); k.sw.push(1, 0, 0, 0);
        }
        function born(u) { return onHead(u * 0.30, -0.52 + 0.12 * u * u, hr(0.005)); }
        base = k.p.length / 3;
        for (i = 0; i <= N; i++) for (j = 0; j < M; j++) {
            var a = i / N * Math.PI * 2, t = j / M * Math.PI * 2, q = born(Math.cos(a)), o = q.clone().sub(V(0, HEAD_Y, 0)).normalize(), r = V(0, 1, 0).cross(o).normalize().negate(), up = r.clone().cross(o).normalize();
            if (up.y < 0) up.negate();
            // Out from the middle of the mouth, which is sideways only at the very ends of it.
            var end = Math.pow(Math.cos(a), 5);
            put(LIP, Math.cos(a), Math.sin(a) >= 0 ? 1 : -1, q, o.multiplyScalar(Math.cos(t)).addScaledVector(r.multiplyScalar(end).addScaledVector(up, (Math.sin(a) >= 0 ? 1 : -1) * Math.sqrt(1 - end * end)), Math.sin(t)).normalize(), 'mouth');
        }
        for (i = 0; i < N; i++) for (j = 0; j < M; j++) { v = base + i * M + j; u = base + i * M + (j + 1) % M; k.i.push(v, v + M, u, u, v + M, u + M); }
        base = k.p.length / 3;
        for (j = 0; j <= 5; j++) for (i = 0; i <= 12; i++) { u = i / 6 - 1; q = born(u); put(GUM, u, 1 - j / 2.5, q, q.clone().sub(V(0, HEAD_Y, 0)).normalize(), 'throat'); }
        for (j = 0; j < 5; j++) for (i = 0; i < 12; i++) { v = base + j * 13 + i; k.i.push(v, v + 1, v + 13, v + 1, v + 14, v + 13); }
    }
    // Two bars over the eyes, there only when there is something to say with them (`feel`).
    function brows(k) {
        [-1, 1].forEach(function (s) {
            var g = new THREE.SphereBufferGeometry(1, 14, 8), p = g.attributes.position, L = EYE.r * 0.88;
            for (var i = 0; i < p.count; i++) {
                var x = p.getX(i), end = Math.sqrt(1 - 0.55 * x * x);
                p.setXYZ(i, x * L, (p.getY(i) * 0.215 / Math.max(0.35, end) * (1 - 0.35 * x * x) - 0.13 * x * x) * EYE.r, p.getZ(i) * EYE.r * 0.14 - x * x * L * L / (2 * HEAD_R));
            }
            g.computeVertexNormals();
            k.add(g, k.body.brow, s > 0 ? B.browR : B.browL, stuck(s * EYE.yaw, EYE.up, 0), STUFF.hair);
        });
    }

    // The front of the shirt at a height, down the middle, where the buttons are.
    function front(O, y) {
        if (O === BODIES.m) return -0.1235 - (1.40 - y) * 0.12;
        for (var i = 1; i < O.shirt.length - 1 && O.shirt[i][1] < y; i++);
        var a = O.shirt[i - 1], b = O.shirt[i];
        return -(mix(a[0], b[0], clamp((y - a[1]) / (b[1] - a[1]), 0, 1)) + O.bust(0, y)) * O.deep - 0.002;
    }
    /* A fist: four fingers rolled round the grip, which runs along y through
       it, one below the other and the little one smallest, a thumb laid down
       the grip across them, and the heel of the hand running up to the wrist. */
    function fist(k, bone, ink, X, hy, s) {
        k.add(ball(0.037, 14, 10), ink, bone, at(X, hy + 0.012, 0.010, 1.02, 1.12, 0.92));
        for (var i = 0; i < 4; i++) {
            var y = hy + 0.029 - i * 0.0195, r = [0.0118, 0.0125, 0.0122, 0.0108][i];
            // Half a ring each, open at the palm.
            k.add(new THREE.TorusBufferGeometry(0.0285 - Math.abs(i - 1.2) * 0.0014, r, 6, 10, Math.PI * 1.35), ink, bone,
                at(X, y, -0.006, 1, 1, 1, Math.PI / 2).multiply(new THREE.Matrix4().makeRotationZ(-Math.PI * (s > 0 ? 1.05 : 1.30))));
        }
        k.add(ball(0.0145, 10, 8), ink, bone, at(X - s * 0.020, hy - 0.022, -0.030, 0.95, 2.0, 0.95, 0.30, 0, s * 0.35));
    }
    /* The seat and the tops of both legs as one skin. They are three turned
       shapes, and lying down with a leg out to the side (ACTS.read) they looked
       it: a ball on a pipe. So near the hips every point of each is moved on to
       the one smooth surface round all three (`smooth`), and what a point goes
       with is by where it is and not by whose it is (`skin`), so that where
       they overlap they stay together however the legs go. */
    var SEAT_Z = 0.012, SEAT_DEEP = 0.70, MELT = 0.075;
    function hipped(O, leg) {
        // How far outside a turned shape: across, and past its ends.
        function outside(pts, across, y) {
            var n = pts.length - 1, i = 0;
            if (y <= pts[0][1]) return Math.max(across - pts[0][0], 0) + pts[0][1] - y;
            if (y >= pts[n][1]) return across + y - pts[n][1];
            while (y > pts[i + 1][1]) i++;
            return across - mix(pts[i][0], pts[i + 1][0], (y - pts[i][1]) / (pts[i + 1][1] - pts[i][1]));
        }
        function both(a, b) { var h = Math.max(0, MELT - Math.abs(a - b)) / MELT; return Math.min(a, b) - h * h * MELT / 4; }
        function far(x, y, z) {
            var c = mix(ANKLE_X, HIP_X, (y - ANKLE_Y) / (HIP_Y - ANKLE_Y));
            var one = Math.abs(x), z2 = (z - SEAT_Z) / SEAT_DEEP;
            // The legs do not melt into each other below the seat.
            return both(outside(O.seat, Math.sqrt(x * x + z2 * z2), y), outside(leg, Math.sqrt((one - c) * (one - c) + z * z), y));
        }
        function slope(p) {
            var e = 0.002;
            return V(far(p.x + e, p.y, p.z) - far(p.x - e, p.y, p.z), far(p.x, p.y + e, p.z) - far(p.x, p.y - e, p.z), far(p.x, p.y, p.z + e) - far(p.x, p.y, p.z - e)).multiplyScalar(0.5 / e);
        }
        return {
            smooth: function (geo) {
                var P = geo.attributes.position, N = geo.attributes.normal, p = V(0, 0, 0);
                for (var i = 0; i < P.count; i++) {
                    p.fromBufferAttribute(P, i);
                    var k = ease((p.y - 0.68) / 0.09), d = far(p.x, p.y, p.z);
                    // What is well inside is never seen, and has no one way out.
                    if (!k || d < -MELT * 0.28) continue;
                    var q = p.clone();
                    for (var j = 0; j < 5; j++) { var g = slope(q); q.addScaledVector(g, -far(q.x, q.y, q.z) / Math.max(0.2, g.lengthSq())); }
                    p.lerp(q, k);
                    P.setXYZ(i, p.x, p.y, p.z);
                    var n = V(N.getX(i), N.getY(i), N.getZ(i)).normalize().lerp(slope(q).normalize(), k).normalize();
                    N.setXYZ(i, n.x, n.y, n.z);
                }
                return geo;
            },
            // `s` is whose leg it is, below the seat where there are two.
            skin: function (x, y, s) {
                var up = ease((y - 0.74) / (HIP_Y + 0.05 - 0.74)), lead = mix(s > 0 ? 1 : 0, ease((x + 0.035) / 0.07), ease((y - 0.77) / 0.05));
                return { bones: [B.pelvis, B.leadThigh, B.trailThigh], by: [up, (1 - up) * lead, (1 - up) * (1 - lead)] };
            }
        };
    }
    // A leg turned about its own middle, moved out to where the leg is.
    function along(geo, ax, hx) {
        var p = geo.attributes.position;
        for (var j = 0; j < p.count; j++) p.setX(j, p.getX(j) + mix(ax, hx, clamp((p.getY(j) - ANKLE_Y) / (HIP_Y - ANKLE_Y), 0, 1)));
        return geo;
    }

    /* ── the wardrobe ──────────────────────────────────────────────────────

       The Pro Shop's outfits (balls.js → OUTFITS; the owner: "We should have
       differen outfits for him in the pro shop!"). An outfit's `look` is
       colours by name (`ink`, over INK), what they are made of (`stuff`), a
       `print` on the shirt, trousers or socks, a cut of `legs` and `sleeve`,
       a `hat` and any `extras`. Only the clothes: the body, the face and
       everything they do are the same person's in all of them. */

    // Trouser cuts, [radius, height].
    var LEG = {
        long: [[0, ANKLE_Y - 0.01], [0.051, ANKLE_Y - 0.008], [0.057, ANKLE_Y + 0.012], [0.056, 0.22], [0.060, 0.36], [0.060, KNEE_Y], [0.073, 0.65], [0.085, 0.79], [0.086, 0.87], [0.074, HIP_Y + 0.025], [0, HIP_Y + 0.05]],
        shorts: [[0.066, 0.553], [0.084, 0.548], [0.089, 0.556], [0.088, 0.65], [0.088, 0.79], [0.087, 0.87], [0.074, HIP_Y + 0.025], [0, HIP_Y + 0.05]],
        // Plus fours: gathered under the knee and hanging over the band.
        plus: [[0.056, 0.392], [0.062, 0.394], [0.064, 0.412], [0.082, 0.432], [0.093, 0.480], [0.092, 0.560], [0.089, 0.680], [0.087, 0.790], [0.086, 0.87], [0.074, HIP_Y + 0.025], [0, HIP_Y + 0.05]]
    };
    // What shows below them: a shin and a knee, and a sock some way up it.
    function bareLeg(k, legs, s, hx, ax, th, sh) {
        var top = legs === 'plus' ? 0.43 : 0.235;
        if (legs === 'shorts') k.add(along(turned(thinner([[0, 0.07], [0.036, 0.075], [0.037, 0.13], [0.051, 0.32], [0.045, 0.43], [0.050, KNEE_Y], [0.056, 0.56], [0.070, 0.70], [0, 0.72]], k.body.leg), 14, 2), ax, hx), INK.skin, bend(th, sh, KNEE_Y, 0.06));
        k.zone = s > 0 ? 5 : 6;
        k.add(along(turned(thinner(legs === 'plus' ? [[0, 0.06], [0.040, 0.065], [0.041, 0.13], [0.055, 0.32], [0.052, top], [0, top + 0.005]]
            : [[0, 0.06], [0.040, 0.065], [0.041, 0.13], [0.048, top - 0.02], [0.051, top], [0.042, top + 0.004]], k.body.leg), 16, 3), ax, hx), 'sock', sh);
        k.zone = -1;
    }
    function longSleeve(k, X, el, up, fo, s) {
        var w = el - FORE;
        k.loose = 0.35;
        k.add(folded(turned(thinner([[0.028, w + 0.004], [0.039, w + 0.003], [0.041, w + 0.02], [0.046, w + 0.07], [0.051, el - 0.06], [0.051, el], [0.056, el + 0.10], [0.061, SHOULDER_Y - 0.07],
            [0.059, SHOULDER_Y - 0.022], [0.043, SHOULDER_Y + 0.010], [0.020, SHOULDER_Y + 0.024], [0, SHOULDER_Y + 0.027]], k.body.sleeve), 24, 3), function (a, y) {
            return 0.0035 * Math.sin((y - el) * 130 + 2.0 * Math.cos(a)) * hump(y, el, 0.06) + 0.0030 * Math.sin(a * 5 + y * 40 + s) * hump(y, SHOULDER_Y - 0.10, 0.06) +
                0.0030 * Math.sin(y * 170 + Math.cos(a)) * hump(y, w + 0.07, 0.035);
        }, [w + 0.032]), function (x, y) { return y < w + 0.032 ? 'trim' : 'shirt'; }, function (x, y, z) { return y > el + 0.1 ? yoke(up)(x, y) : bend(up, fo, el, 0.045)(x, y, z); }, at(X, 0, 0));
        k.loose = 1;
    }
    var EXTRAS = {
        bow: function (k) {
            [-1, 1].forEach(function (s) { k.add(new THREE.ConeBufferGeometry(0.026, 0.056, 14), 'extra', B.chest, at(s * 0.027, 1.446, -0.098, 1, 1, 0.5, 0, 0, s * Math.PI / 2)); });
            k.add(ball(0.012, 12, 8), 'extra', B.chest, at(0, 1.446, -0.102));
        },
        belt: function (k) {
            var w = k.body.belt;
            k.add(new THREE.TorusBufferGeometry(0.162 * w, 0.017, 6, 28), 'belt', B.belly, at(0, 1.045, 0, 1, 0.77, 1.5, Math.PI / 2));
            k.add(new THREE.BoxBufferGeometry(0.056, 0.050, 0.014), 'jewel', B.belly, at(0, 1.045, -0.139 * w));
        },
        // Something thick round the shoulders.
        fur: function (k) {
            for (var i = 0; i < 18; i++) {
                var a = i / 18 * Math.PI * 2, r = 1 + 0.14 * Math.sin(i * 2.4);
                k.add(ball(0.040, 7, 5), 'extra', B.chest, at(Math.sin(a) * 0.118, 1.442 + 0.007 * Math.sin(i * 1.7), Math.cos(a) * 0.082, r, 0.80, r, 0, i));
            }
        },
        // Hung from the shoulders, down the back and no further than the hips.
        cape: function (k) {
            var pts = [[0.100, 1.465], [0.150, 1.425], [0.192, 1.34], [0.200, 1.20], [0.206, 1.05], [0.222, HIP_Y], [0.236, 0.80]].map(function (p) { return V(p[0], p[1], 0); });
            var g = new THREE.LatheBufferGeometry(new THREE.CatmullRomCurve3(pts).getPoints(16).map(function (p) { return new THREE.Vector2(p.x, p.y); }), 24, -1.45, 2.9);
            var p = g.attributes.position;
            for (var i = 0; i < p.count; i++) {
                var x = p.getX(i), z = p.getZ(i), f = 1 + 0.05 * Math.sin(Math.atan2(x, z) * 9) * ease((1.35 - p.getY(i)) / 0.4);
                p.setX(i, x * f); p.setZ(i, z * f * 0.80);
            }
            g.computeVertexNormals();
            k.zone = 0;
            k.add(g, 'cape', function (x, y) {
                return y < BELLY_Y + 0.04 ? [B.pelvis, B.belly, ease((y - HIP_Y) / (BELLY_Y + 0.04 - HIP_Y))] : [B.belly, B.chest, ease((y - BELLY_Y - 0.04) / 0.14)];
            });
            k.zone = -1;
        }
    };
    // The top of a sleeve is sewn to the shirt, and goes some of the way with it.
    function yoke(up) { return function (x, y) { return [up, B.chest, 0.45 * ease((y - SHOULDER_Y + 0.05) / 0.06)]; }; }
    function SIDEs(f) { f('lead', 1); f('trail', -1); }

    /* The head: an egg, and everything that is stuck on it found by where its
       surface is. Every size on it is in head radii (`hr`), so the head is one
       number, HEAD_R. */
    var HX = 0.94, HYS = 1.08, HZ = 0.98;
    function hr(x) { return x * HEAD_R; }
    // A point of the skull `yaw` round from the nose and `up` from its middle.
    function onHead(yaw, up, out) {
        var c = Math.cos(up), r = HEAD_R + (out || 0);
        return V(Math.sin(yaw) * c * r * HX, HEAD_Y + Math.sin(up) * r * HYS, -Math.cos(yaw) * c * r * HZ);
    }
    // …and a frame there: z out of the face, y up it.
    function stuck(yaw, up, out, sx, sy, sz) {
        var p = onHead(yaw, up, out), z = p.clone().sub(V(0, HEAD_Y, 0)).normalize();
        var x = V(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x);
        return new THREE.Matrix4().makeBasis(x, y, z).scale(V(sx || 1, sy || sx || 1, sz || 1)).setPosition(p);
    }
    /* The eyes are the bag's: a white back with a black rim and a loose black
       pupil. They bulge, and face well apart, so that one of them is always
       seen from behind the ball, where the camera stands. */
    var EYE = { yaw: 0.52, up: 0.0, r: hr(0.34), pupil: 0.54, travel: 0.40, bulge: 0.30, tall: 1.08 };
    /* Each is put where it is and cut to its mood by the shader (`gEyed`,
       numbers from `feel`): the white and its rim are pressed into what the
       brow above and the cheek below leave of a circle, and the pupil is laid
       over that. `part` is which: white, rim, pupil or the light in it. */
    function eye(k, s, part, g, ink, m) {
        var from = k.l.length;
        k.add(g, ink, B.head, stuck(s * EYE.yaw, EYE.up, hr(0.01)).multiply(m));
        for (var i = from; i < k.l.length; i += 3) { k.l[i] = EYES; k.l[i + 1] = s; k.l[i + 2] = part; }
    }
    /* No nose, no brows, no cheeks: the owner, of a face with all three, "the
       face is too detailed. Don't like the nose". Two eyes and a smile. */
    function head(k) {
        k.add(ball(HEAD_R, 32, 22), INK.skin, B.head, at(0, HEAD_Y, 0, HX, HYS, HZ));
        k.add(turned(thinner([[0.052, NECK_Y - 0.03], [0.049, NECK_Y + 0.02], [0.052, NECK_Y + 0.09]], k.body.neck), 18, 3), INK.skin, B.head);
        k.body.hair(k);
        [-1, 1].forEach(function (s) {
            k.add(ball(hr(0.23), 16, 12), INK.skin, B.head, at(s * hr(1.05) * HX, HEAD_Y - hr(0.12), hr(0.06), 0.55, 1.1, 0.85));
            eye(k, s, 0, dome(EYE.r, 28, 8), INK.white, at(0, 0, 0, 1, EYE.tall, EYE.bulge));
            eye(k, s, 1, new THREE.TorusBufferGeometry(EYE.r, hr(0.03), 6, 36), INK.black, at(0, 0, 0, 1, EYE.tall, 1));
            eye(k, s, 2, dome(EYE.r * EYE.pupil, 20, 5), INK.black, at(0, 0, 0, 1, 1, 0.12));
            eye(k, s, 3, ball(EYE.r * 0.15, 8, 6), INK.white, at(-EYE.r * 0.18, EYE.r * 0.20, EYE.r * EYE.pupil * 0.10 - hr(0.02), 1, 1, 1));
        });
        mouth(k);
        brows(k);
        (HATS[k.look.hat] || cap)(k);
    }
    // A length of hair along `pts`: `from` of the way into its swell where it starts, and away to a point.
    function lock(pts, n, seg, r0, from, strands) {
        var c = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeBufferGeometry(c, n, 1, seg), p = g.attributes.position;
        for (var i = 0; i <= n; i++) {
            var u = i / n, m = c.getPointAt(u), r = r0 * Math.pow(Math.sin(Math.PI * clamp(from + (1 - from) * u, 0, 1)), 0.62) + 0.0008;
            for (var j = 0; j <= seg; j++) {
                var q = i * (seg + 1) + j, k = r * (1 + (strands || 0) * Math.cos(j / seg * Math.PI * 8));
                p.setXYZ(q, m.x + (p.getX(q) - m.x) * k * 1.10, m.y + (p.getY(q) - m.y) * k, m.z + (p.getZ(q) - m.z) * k);
            }
        }
        g.computeVertexNormals();
        return g;
    }
    /* Hair. The owner: "Perhaps improve the hair a bit?" of a smooth cap of it
       with a straight edge. It is a sheet from the crown down to a hairline
       that is somewhere else at every point round the head (`line`, degrees
       round from the face and degrees up), thickest under the hat's edge and
       running into the skin where it stops, with locks laid over it. The
       strands themselves are drawn (`gHair`): `k.strand` says which way they run. */
    var STRAND = { SHORT: 2, LONG: 3, LOCK: 4 };
    function degrees(x) { return x * Math.PI / 180; }
    // From a table of [x, y]: smooth between, level beyond.
    function along2(tab, x) {
        for (var i = 1; i < tab.length - 1 && tab[i][0] < x; i++);
        return mix(tab[i - 1][1], tab[i][1], ease((x - tab[i - 1][0]) / (tab[i][0] - tab[i - 1][0])));
    }
    function scalp(k, colour, line, jag, strand, deep) {
        var nu = 60, nv = 12, row = nu + 1, p = [], ix = [], i, j;
        for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) {
            var a = (i / nu * 2 - 1) * Math.PI, b = Math.abs(a) * 180 / Math.PI, v = j / nv, tip = Math.abs(((i / 5 + 0.5) % 1) * 2 - 1);
            var up = mix(Math.PI / 2, degrees(along2(line, b) - jag * tip * (b > 60 && b < 96 ? 0.3 : 1)), Math.pow(v, 0.85));
            // Flat under a hat, full below it, and in under the skin at the end.
            var full = mix(deep, 0.030, ease((up - 0.30) / 0.30)) + 0.012 * Math.cos(a * 11) * v;
            var r = HEAD_R * (1 + full * (1 - 1.4 * ease((v - 0.80) / 0.20)));
            p.push(Math.sin(a) * Math.cos(up) * r * HX, HEAD_Y + Math.sin(up) * r * HYS, -Math.cos(a) * Math.cos(up) * r * HZ);
            if (i < nu && j < nv) { var q = j * row + i; ix.push(q, q + 1, q + row, q + 1, q + row + 1, q + row); }
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        g.setIndex(ix);
        g.computeVertexNormals();
        var N = g.attributes.normal;
        for (i = 0; i <= nu; i++) N.setXYZ(i, 0, 1, 0);
        for (j = 1; j <= nv; j++) {
            var c = j * row, d = c + nu, n = V(N.getX(c) + N.getX(d), N.getY(c) + N.getY(d), N.getZ(c) + N.getZ(d)).normalize();
            N.setXYZ(c, n.x, n.y, n.z); N.setXYZ(d, n.x, n.y, n.z);
        }
        k.strand = strand;
        k.add(g, colour, B.head, null, STUFF.hair);
        k.strand = 0;
    }
    // Locks lying on the head, each a list of [degrees round, degrees up].
    function locks(k, colour, all, out) {
        k.strand = STRAND.LOCK;
        all.forEach(function (l) {
            var g = lock(l.slice(1).map(function (p) { return onHead(degrees(p[0]), degrees(p[1]), hr(out)); }), 9, 6, hr(l[0]), 0.22, 0.06), p = g.attributes.position;
            for (var i = 0; i < p.count; i++) {
                // Pressed flat where a hat sits on it, and never far off the head.
                var x = p.getX(i) / HX, y = (p.getY(i) - HEAD_Y) / HYS, z = p.getZ(i) / HZ, r = Math.sqrt(x * x + y * y + z * z);
                var most = HEAD_R * mix(1.13, 1.02, ease((y / HEAD_R - 0.42) / 0.12)), by = Math.min(1, most / r);
                p.setXYZ(i, x * by * HX, HEAD_Y + y * by * HYS, z * by * HZ);
            }
            g.computeVertexNormals();
            k.add(g, colour, B.head, null, STUFF.hair);
        });
        k.strand = 0;
    }
    // Short: combed forward off the crown, a forelock out from under the cap, sideburns, and cut to the nape.
    function shortHair(k) {
        scalp(k, INK.hair, [[0, 35], [34, 36], [57, 32], [65, 12], [71, -7], [81, -9], [87, 10], [100, 16], [112, 0], [132, -24], [180, -33]], 5, STRAND.SHORT, 0.078);
        locks(k, INK.hair, [
            [0.13, [-46, 40], [-30, 36], [-14, 30], [1, 19]], [0.13, [-24, 42], [-10, 37], [4, 31], [15, 25]], [0.11, [2, 42], [14, 38], [26, 33], [36, 30]],
            [0.10, [-62, 40], [-52, 35], [-42, 31], [-33, 29]]], 0.035);
    }
    /* Long: drawn back over the ears to where it is tied, with the parting left
       loose down either side of the face; and tied at the back, under whatever
       hat there is, and hanging. That is one more of the things that sway
       (`drape`), and it is the longest. */
    function longHair(k) {
        var ink = INK.auburn;
        scalp(k, ink, [[0, 37], [30, 36], [54, 28], [70, 12], [84, 5], [98, 3], [112, -14], [140, -31], [180, -36]], 0, STRAND.LONG, 0.090);
        [-1, 1].forEach(function (s) {
            // Not the same both sides: it is parted a little off the middle.
            var o = s > 0 ? 0 : 8;
            locks(k, ink, [[0.15, [s * (2 + o), 42], [s * (26 + o * 0.6), 35], [s * (52 + o * 0.3), 21], [s * 66, 0], [s * 67, -22], [s * 60, -38]],
                [0.12, [s * (18 + o), 42], [s * (42 + o * 0.5), 32], [s * 66, 14], [s * 77, -8], [s * 76, -30]]], 0.03);
        });
        function hung(pts) { return pts.map(function (p) { return V(hr(p[0]), HEAD_Y + hr(p[1]), hr(p[2])); }); }
        k.zone = TAIL; k.strand = STRAND.LONG;
        // The body of it, and two locks that end where they like.
        k.add(lock(hung([[0, -0.06, 0.96], [0, -0.04, 1.12], [0, -0.16, 1.33], [0, -0.50, 1.44], [0, -0.92, 1.38], [0, -1.34, 1.27], [0, -1.72, 1.24], [0, -1.94, 1.32]]), 15, 12, hr(0.36), 0.15, 0.06), ink, B.head, null, STUFF.hair);
        k.add(lock(hung([[0.06, -0.10, 1.12], [0.25, -0.40, 1.36], [0.31, -0.92, 1.34], [0.25, -1.36, 1.28], [0.34, -1.64, 1.38]]), 9, 7, hr(0.17), 0.2, 0.08), ink, B.head, null, STUFF.hair);
        k.add(lock(hung([[-0.06, -0.10, 1.14], [-0.23, -0.40, 1.50], [-0.28, -0.88, 1.50], [-0.20, -1.24, 1.40], [-0.29, -1.50, 1.50]]), 9, 7, hr(0.17), 0.2, 0.08), ink, B.head, null, STUFF.hair);
        k.zone = -1; k.strand = 0;
        k.add(new THREE.TorusBufferGeometry(hr(0.19), hr(0.065), 6, 14), 'strap', B.head, at(0, HEAD_Y - hr(0.05), hr(1.11), 1, 1, 1.5, 0.15));
    }
    /* The cap ("the standard cap could be improved as well"): six panels
       sewn together (the seams are the shader's, `gSewn`), standing up at
       the front and coming down lower at the back, a rolled edge, a button,
       a badge with a flag on it, and a peak bent over the brow. */
    var HAT_R = HEAD_R * 1.075, HAT_LINE = HEAD_Y + hr(0.556) * HYS;
    var PANEL = 5, PEAK = 6;
    function capLine(a) { return degrees(mix(31.5, 12, ease((Math.abs(a) - 0.95) / 1.7))); }
    // A point of it `a` round from the front, `up` from the middle of the head.
    function onCap(a, up, out) {
        var front = Math.pow(Math.max(0, Math.cos(a)), 1.4), high = Math.sin(clamp((up - 0.55) / (Math.PI / 2 - 0.55), 0, 1) * Math.PI);
        // Each panel is a little pillow, pulled in at its seams.
        var seam = Math.abs(((a / (Math.PI / 3)) % 1 + 1.5) % 1 - 0.5) * 2, flat = Math.cos(up);
        var r = hr(1.075 + 0.075 * front * high + 0.042 * ease((0.55 - up) / 0.35) + 0.022 * flat * (Math.sqrt(1 - Math.pow(1 - seam, 4)) - 1)) + (out || 0), c = Math.cos(up);
        return V(Math.sin(a) * c * r * HX, HEAD_Y + Math.sin(up) * r * HYS * 1.02, -Math.cos(a) * c * r * HZ);
    }
    function grid(k, nu, nv, f, ink, close) {
        var p = [], ix = [], i, j, q, row = nu + 1;
        for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) { q = f(i / nu, j / nv); p.push(q.x, q.y, q.z); }
        for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) { q = j * row + i; ix.push(q, q + 1, q + row, q + 1, q + row + 1, q + row); }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        g.setIndex(ix);
        g.computeVertexNormals();
        if (close) {
            // Smooth over where it meets itself.
            var n = g.attributes.normal, v = V(0, 0, 0);
            for (j = 0; j <= nv; j++) {
                var a = j * row, b = a + nu;
                v.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
                n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z);
            }
        }
        k.add(g, ink, B.head);
    }
    function cap(k) {
        var TAU = Math.PI * 2;
        k.strand = PANEL;
        grid(k, 48, 11, function (u, v) { var a = u * TAU - Math.PI; return onCap(a, mix(Math.PI / 2 - 0.02, capLine(a), v)); }, 'cap', true);
        k.strand = 0;
        // The rolled edge.
        grid(k, 48, 5, function (u, v) {
            var a = u * TAU - Math.PI, t = v * TAU, up = capLine(a), c = onCap(a, up), o = c.clone().sub(V(0, HEAD_Y, 0)).normalize();
            return c.addScaledVector(o, hr(0.022) * Math.cos(t) - hr(0.008)).add(V(0, hr(0.030) * Math.sin(t), 0));
        }, 'cap', true);
        k.add(ball(hr(0.075), 12, 8), 'brim', B.head, at(0, HEAD_Y + hr(1.075) * 1.02 * HYS, 0, 1, 0.55, 1));
        // The badge: a patch, and a flag on its stick.
        var AT = 0.84;
        function patch(x, y, out) { return onCap(x / Math.cos(AT), AT + y, hr(out)); }
        grid(k, 22, 2, function (u, v) { return patch(Math.sin(u * TAU) * 0.185 * v, Math.cos(u * TAU) * 0.170 * v, 0.030 - 0.022 * v * v); }, 'brim', true);
        grid(k, 1, 4, function (u, v) { return patch(-0.050 + 0.020 * u, 0.115 - 0.225 * v, 0.040); }, 'cap');
        grid(k, 3, 2, function (u, v) { return patch(-0.040 + 0.135 * u, 0.115 - 0.055 * u - 0.110 * v * (1 - u), 0.042); }, 'cap');
        peak(k);
    }
    // The dome of a hat, from `from` of the way down it to where a hat ends.
    function crown(k, from) {
        k.add(new THREE.SphereBufferGeometry(HAT_R, 36, 14, 0, Math.PI * 2, Math.PI * from, Math.PI * (0.325 - from)), 'cap', B.head, at(0, HEAD_Y, 0, HX, HYS * 1.02, HZ));
    }
    function peak(k) {
        var line = HAT_LINE, i, j;
        var r = HAT_R * Math.sin(Math.PI * 0.325), p = [], ix = [], nu = 24, nv = 6;
        for (var side = 0; side < 2; side++) for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) {
            // All of it runs into the cap at either end: how far out it is, how bent and how thick.
            var u = i / nu * 2 - 1, v = j / nv, a = u * 1.14, full = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.4)), 0.60), out = full * v;
            var x = Math.sin(a) * r * HX * (1 + 0.05 * out);
            p.push(x, line + hr(0.012 + 0.030 * Math.sin(v * Math.PI * 0.8) - 0.38 * Math.pow(x / hr(1), 2) * out - 0.03 * v * v - side * 0.050 * full * (1 - 0.35 * v)), -Math.cos(a) * r * HZ - hr(0.60) * out);
        }
        var row = nu + 1, half = row * (nv + 1);
        for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) {
            var q = j * row + i;
            ix.push(q, q + 1, q + row, q + 1, q + row + 1, q + row);
            q += half;
            ix.push(q, q + row, q + 1, q + 1, q + row, q + row + 1);
        }
        for (i = 0; i < nu; i++) { q = nv * row + i; ix.push(q, q + 1, q + half, q + 1, q + half + 1, q + half); }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        g.setIndex(ix);
        g.computeVertexNormals();
        k.strand = PEAK;
        k.add(g, 'brim', B.head);
        k.strand = 0;
    }

    // A brim all the way round: [radius, height] in head radii from the hat's line.
    function brim(k, pts, ink) {
        k.add(turned(pts.map(function (p) { return [hr(p[0]), hr(p[1])]; }), 32, 2), ink, B.head, at(0, HAT_LINE, 0, HX, 1, HZ * 1.03));
    }
    function band(k, ink, low, high, out) {
        k.add(new THREE.CylinderBufferGeometry(hr(out), hr(out), hr(high - low), 40, 1, true), ink, B.head, at(0, HAT_LINE + hr((low + high) / 2), 0, HX, 1, HZ));
    }
    /* Every hat sits on the cap's own line, clear of the brows, and is turned
       on the head bone alone. */
    var HATS = {
        cap: cap,
        visor: function (k) { crown(k, 0.255); peak(k); },
        // The flat cap: a pancake pulled forward over a stub of a peak.
        flat: function (k) {
            k.add(ball(HAT_R, 28, 14), 'cap', B.head, at(0, HAT_LINE + hr(0.16), hr(-0.10), 1.06, 0.40, 1.20, 0.16));
            k.add(ball(hr(0.07), 12, 8), 'cap', B.head, at(0, HAT_LINE + hr(0.60), hr(-0.06), 1, 0.6, 1));
            k.add(ball(hr(0.80), 24, 10), 'brim', B.head, at(0, HAT_LINE - hr(0.05), hr(-0.72), 0.95, 0.07, 0.78, 0.16));
        },
        // The sou'wester: short in front, long down the neck.
        rain: function (k) {
            crown(k, 0);
            var g = turned([[0.86, 0.05], [1.02, -0.03], [1.30, -0.16], [1.36, -0.21], [1.28, -0.21], [0.90, -0.06]].map(function (p) { return [hr(p[0]), hr(p[1])]; }), 32, 2), p = g.attributes.position;
            for (var i = 0; i < p.count; i++) {
                var x = p.getX(i), z = p.getZ(i), r = Math.sqrt(x * x + z * z), out = clamp((r / hr(1) - 0.9) / 0.45, 0, 1), rear = ease(z / r * 0.5 + 0.5);
                p.setZ(i, z + hr(0.42) * out * rear); p.setY(i, p.getY(i) + hr(mix(0.07, -0.42, rear)) * out);
            }
            g.computeVertexNormals();
            k.add(g, 'brim', B.head, at(0, HAT_LINE, 0, HX, 1, HZ));
        },
        straw: function (k) {
            k.add(turned([[0.93, -0.04], [0.91, 0.20], [0.85, 0.48], [0.74, 0.60], [0.40, 0.62], [0, 0.57]].map(function (p) { return [hr(p[0]), hr(p[1])]; }), 32, 2), 'cap', B.head, at(0, HAT_LINE, 0, HX, 1, HZ * 1.03));
            brim(k, [[0.88, 0.02], [1.20, -0.01], [1.62, 0.05], [1.68, 0.03], [1.62, -0.01], [1.20, -0.06], [0.88, -0.04]], 'cap');
            k.add(turned([[0.945, 0.01], [0.955, 0.04], [0.925, 0.22], [0.89, 0.24]].map(function (p) { return [hr(p[0]), hr(p[1])]; }), 32, 2), 'brim', B.head, at(0, HAT_LINE, 0, HX, 1, HZ * 1.03));
        },
        // The tomte's: a cone with a mind of its own, a fur band and a bobble.
        tomte: function (k) {
            var pts = [[0.95, 0], [0.94, 0.15], [0.80, 0.52], [0.58, 0.95], [0.36, 1.35], [0.17, 1.68], [0, 1.80]];
            var g = turned(pts.map(function (p) { return [hr(p[0]), hr(p[1])]; }), 28, 4), p = g.attributes.position, i;
            function flop(y) { var v = Math.max(0, y / hr(1.8) - 0.25); return v * v; }
            for (i = 0; i < p.count; i++) { var y = p.getY(i), f = flop(y); p.setX(i, p.getX(i) + hr(0.85) * f); p.setZ(i, p.getZ(i) + hr(0.95) * f); p.setY(i, y - hr(0.75) * f); }
            g.computeVertexNormals();
            k.add(g, 'cap', B.head, at(0, HAT_LINE, 0, HX, 1, HZ));
            k.add(new THREE.TorusBufferGeometry(hr(0.94), hr(0.13), 12, 40), 'brim', B.head, at(0, HAT_LINE + hr(0.03), 0, HX, HZ, 1.1, Math.PI / 2));
            var e = flop(hr(1.8));
            k.add(ball(hr(0.17), 16, 12), 'brim', B.head, at(hr(0.85) * e * HX, HAT_LINE + hr(1.8 - 0.75 * e), hr(0.95) * e));
        },
        // The helmet no viking ever wore.
        horns: function (k) {
            crown(k, 0);
            band(k, 'brim', -0.06, 0.12, 0.97);
            k.add(new THREE.TorusBufferGeometry(HAT_R * 1.01, hr(0.055), 8, 24, Math.PI * 0.62), 'brim', B.head, at(0, HEAD_Y, 0, HZ, HYS * 1.02, HX, 0, Math.PI / 2, 0).multiply(new THREE.Matrix4().makeRotationZ(Math.PI * 0.19)));
            [-1, 1].forEach(function (s) {
                var c = new THREE.CatmullRomCurve3([V(s * hr(0.80), hr(0.22), 0), V(s * hr(1.25), hr(0.32), 0), V(s * hr(1.56), hr(0.68), hr(-0.04)), V(s * hr(1.50), hr(1.22), hr(-0.12))]);
                var n = 14, seg = 10, g = new THREE.TubeBufferGeometry(c, n, 1, seg), p = g.attributes.position;
                for (var i = 0; i <= n; i++) {
                    var m = c.getPointAt(i / n), r = hr(0.21) * Math.pow(1 - i / n, 0.7) + 0.0008;
                    for (var j = 0; j <= seg; j++) { var q = i * (seg + 1) + j; p.setXYZ(q, m.x + (p.getX(q) - m.x) * r, m.y + (p.getY(q) - m.y) * r, m.z + (p.getZ(q) - m.z) * r); }
                }
                g.computeVertexNormals();
                k.add(g, 'extra', B.head, at(0, HAT_LINE, 0));
                k.add(new THREE.TorusBufferGeometry(hr(0.215), hr(0.045), 8, 20), 'brim', B.head, at(s * hr(0.90), HAT_LINE + hr(0.235), 0, 1, 1, 1, 0, Math.PI / 2));
            });
        },
        top: function (k) {
            k.add(turned([[0.90, -0.02], [0.875, 0.30], [0.86, 0.80], [0.92, 1.30], [0.915, 1.335], [0.86, 1.34], [0, 1.34]].map(function (p) { return [hr(p[0]), hr(p[1])]; }), 32, 2), 'cap', B.head, at(0, HAT_LINE, 0, HX, 1, HZ * 1.03));
            brim(k, [[0.88, 0.03], [1.15, 0.00], [1.36, 0.09], [1.39, 0.07], [1.34, 0.02], [1.15, -0.05], [0.88, -0.03]], 'cap');
            k.add(turned([[0.905, 0.02], [0.915, 0.05], [0.895, 0.30], [0.87, 0.32]].map(function (p) { return [hr(p[0]), hr(p[1])]; }), 32, 2), 'brim', B.head, at(0, HAT_LINE, 0, HX, 1, HZ * 1.03));
        },
        // Eight points, a ball on each, and stones round the band.
        crown: function (k) {
            var n = 64, g = new THREE.CylinderBufferGeometry(hr(1.08), hr(0.96), hr(1), n, 4, true), p = g.attributes.position, i;
            function tooth(a) { return 0.36 + 0.34 * Math.abs(((a / (Math.PI * 2) * 8) % 1) * 2 - 1); }
            for (i = 0; i < p.count; i++) { var a = (i % (n + 1)) / n * Math.PI * 2, v = p.getY(i) / hr(1) + 0.5; p.setY(i, hr(v * tooth(a))); }
            g.computeVertexNormals();
            k.add(g, 'cap', B.head, at(0, HAT_LINE - hr(0.04), 0, HX, 1, HZ));
            k.add(new THREE.TorusBufferGeometry(hr(0.975), hr(0.05), 8, 40), 'cap', B.head, at(0, HAT_LINE, 0, HX, HZ, 1, Math.PI / 2));
            for (i = 0; i < 8; i++) {
                var b = i / 8 * Math.PI * 2, r = hr(1.08), c = b + Math.PI / 8;
                k.add(ball(hr(0.075), 8, 6), 'cap', B.head, at(Math.sin(b) * r * HX, HAT_LINE + hr(0.70), Math.cos(b) * r * HZ));
                k.add(ball(hr(0.075), 8, 6), 'jewel', B.head, at(Math.sin(c) * hr(1.0) * HX, HAT_LINE + hr(0.14), Math.cos(c) * hr(1.0) * HZ), STUFF.black);
            }
        }
    };

    /* What is printed or knitted on a cloth, a point at a time so that an edge
       is an edge from as near as anyone gets. Round the body, an arm or a leg
       is a whole number of repeats, so nothing shows a seam. Each is fine
       enough to blur to its own middle before it can shimmer (`gE`).
       PRINTS is the order of the branches; from 'jacket' on they are the
       chest's alone, and the sleeves stay plain. */
    var PRINTS = ['stripe', 'argyle', 'tartan', 'flower', 'mail', 'tweed', 'nordic', 'jacket'];
    var PRINT_FS = [
        'varying vec4 vWear;',
        'varying float vPrinted;',
        'uniform vec3 gPrint;',
        'uniform vec3 gInkA[3];',
        'uniform vec3 gInkB[3];',
        // 1 inside `w` of nought, 0 outside, soft over a pixel `e`.
        'float gIn(float d, float w, float e) { return 1.0 - smoothstep(w - e, w + e, abs(d)); }',
        'float gSaw(float x) { return abs(fract(x) - 0.5); }',
        'vec3 gPrinted(vec3 c) {',
        '  float z = floor(vWear.w + 0.5), m = z < 2.5 ? gPrint.x : z < 4.5 || z > 6.5 ? gPrint.y : gPrint.z;',
        '  if (m < 0.5) return c;',
        '  vec3 A = z < 2.5 ? gInkA[0] : z < 4.5 || z > 6.5 ? gInkA[1] : gInkA[2], B = z < 2.5 ? gInkB[0] : z < 4.5 || z > 6.5 ? gInkB[1] : gInkB[2];',
        '  vec3 p = vWear.xyz;',
        '  float n = 10.0;',
        '  if (z > 0.5 && z < 6.5) {',
        '    float s = mod(z, 2.0) > 0.5 ? 1.0 : -1.0;',
        '    p.x -= s * (z < 2.5 ? ' + SHOULDER_X.toFixed(3) + ' : mix(' + ANKLE_X.toFixed(3) + ', ' + HIP_X.toFixed(3) + ', clamp((p.y - 0.08) / 0.82, 0.0, 1.0)));',
        '    n = z < 4.5 && z > 2.5 ? 6.0 : 4.0;',
        '  }',
        // Repeats round, and up: a cell is about as wide as it is high.
        '  float t = atan(p.x, -p.z) / 6.2831853;',
        '  vec2 q = vec2(t * n, vWear.y / 0.092);',
        '  float gE = length(fwidth(vWear.xyz)) / 0.092;',
        '  if (m < 1.5) return mix(c, A, gIn(gSaw(q.y * 2.0), 0.22, gE * 2.0));',
        '  if (m < 2.5) {',
        '    float d = gSaw(q.x) + gSaw(q.y);',
        '    float odd = mod(floor(q.x) + 100.0, 2.0);',
        '    c = mix(c, odd > 0.5 ? A : mix(c, A, 0.45), smoothstep(0.5 - gE, 0.5 + gE, d));',
        '    float l = min(gSaw(q.x + q.y + 0.5), gSaw(q.x - q.y + 0.5));',
        '    return mix(c, B, gIn(l, 0.035, gE) * 0.9);',
        '  }',
        '  if (m < 3.5) {',
        '    float a = gIn(gSaw(q.x), 0.20, gE), b = gIn(gSaw(q.y), 0.20, gE);',
        '    c = mix(c, A, 0.5 * a + 0.5 * b);',
        '    return mix(c, B, 0.8 * max(gIn(gSaw(q.x + 0.5), 0.035, gE), gIn(gSaw(q.y + 0.5), 0.035, gE)));',
        '  }',
        '  if (m < 4.5) {',
        // Big five-petalled flowers, every other row half a step along.
        '    float row = floor(q.y), h = fract(sin(row * 12.99) * 43.7);',
        '    vec2 f = vec2(fract(q.x + 0.5 * mod(row, 2.0)) - 0.5, fract(q.y) - 0.5);',
        '    float r = length(f), a = atan(f.y, f.x) + h * 6.28;',
        '    float petal = 0.27 + 0.13 * cos(a * 5.0);',
        '    c = mix(c, A, 1.0 - smoothstep(petal - gE, petal + gE, r));',
        '    c = mix(c, B, 1.0 - smoothstep(0.09 - gE, 0.09 + gE, r));',
        '    vec2 g = vec2(fract(q.x + 0.5 * mod(row, 2.0) + 0.5) - 0.5, f.y);',
        '    return mix(c, B, 0.55 * (1.0 - smoothstep(-gE, gE, length(g * vec2(1.0, 0.45)) - 0.10)));',
        '  }',
        '  if (m < 5.5) {',
        // Rings of mail, row over row.
        '    vec2 r = q * vec2(4.0, 5.0);',
        '    r.x += 0.5 * mod(floor(r.y), 2.0);',
        '    float e = gE * 5.0, d = length(fract(r) - vec2(0.5, 0.35));',
        '    return mix(mix(c, A, 0.45), mix(A, mix(c, B, 0.5), gIn(d - 0.40, 0.13, e)), 1.0 - smoothstep(0.25, 0.7, e));',
        '  }',
        '  if (m < 6.5) {',
        // Herringbone, with a windowpane over it.
        '    float e = gE * 6.0, zig = gSaw(q.x * 3.0) * 2.0;',
        '    c = mix(mix(c, A, 0.5), mix(c, A, gIn(gSaw(q.y * 6.0 + zig), 0.25, e)), 1.0 - smoothstep(0.2, 0.6, e));',
        '    return mix(c, B, 0.6 * max(gIn(gSaw(q.x), 0.03, gE), gIn(gSaw(q.y), 0.03, gE)));',
        '  }',
        '  if (m < 7.5) {',
        // A knitted yoke on the body, and the flecks that knitters call lice.
        '    float up = (vWear.y - 1.285) / 0.10, yoke = z < 0.5 ? gIn(up, 0.62, gE) : 0.0;',
        '    vec2 l = vec2(q.x * 2.0 + 0.5 * mod(floor(q.y * 2.0), 2.0), q.y * 2.0);',
        '    float fleck = gIn(max(gSaw(l.x + 0.5), gSaw(l.y + 0.5)), 0.10, gE * 2.0);',
        '    vec3 k = mix(c, A, fleck);',
        '    float zig = gSaw(q.x * 2.0) * 0.5;',
        '    vec3 y = mix(A, B, gIn(up + 0.125 - zig, 0.11, gE));',
        '    y = mix(y, c, gIn(abs(up) - 0.50, 0.045, gE));',
        '    y = mix(y, c, gIn(length(vec2(gSaw(q.x * 2.0 + 0.5) * 0.5, up - 0.26)), 0.075, gE));',
        '    return mix(k, y, yoke);',
        '  }',
        // A jacket open on a shirt front (A), with its lapels (B).
        '  if (z > 0.5 || vWear.z > 0.0) return c;',
        '  float v = (vWear.y - 1.10) * 0.27, x = abs(vWear.x), e = length(fwidth(vWear.xyz));',
        '  float lap = v + 0.030 * smoothstep(1.10, 1.30, vWear.y) - 0.020 * step(1.352, vWear.y);',
        '  c = mix(c, B, 1.0 - smoothstep(lap - e, lap + e, x));',
        '  return mix(c, A, 1.0 - smoothstep(v - e, v + e, x));',
        '}',
        /* Strands of hair, dark and light (x), and where the light rings it (y).
           A strand runs away from one point of the head: the crown when it is
           short, and to the tie when it is tied; a tail's run down it, and a
           loose lock's along it. Gone before they are finer than a pixel. */
        'vec2 gHair() {',
        '  vec3 p = (vWear.xyz - vec3(0.0, ' + HEAD_Y.toFixed(3) + ', 0.0)) / ' + HEAD_R.toFixed(3) + ';',
        '  vec2 o; float ring = p.y - 0.10;',
        '  if (vWear.w > 7.5) { o = vec2(p.x, p.z - 1.34); ring = p.y + 0.62; }',
        '  else if (vPrinted > 3.5) { o = vec2(0.5 + p.y * 0.12, p.z * 0.9 + p.x * sign(p.x) * 0.5); }',
        '  else if (vPrinted > 2.5) o = vec2(p.x, p.y * 0.995 + p.z * 0.10);',
        '  else o = vec2(p.x, p.y * 0.36 - p.z * 0.93);',
        '  float a = atan(o.x, o.y), e = length(fwidth(p)) / max(length(o), 0.12);',
        '  float w = sin(a * 9.0 + 2.0 * p.y);',
        '  float s = 0.40 * w + 0.40 * sin(a * 31.0 + 1.6 * w) * (1.0 - smoothstep(0.03, 0.10, e)) + 0.35 * sin(a * 83.0 + 2.6 * w) * (1.0 - smoothstep(0.012, 0.04, e));',
        '  float r = (ring + 0.05 * s) / 0.17;',
        '  return vec2(s, exp(-r * r) * (0.75 + 0.5 * s));',
        '}'
    ].join('\n');

    /* The light on them. Lambert's was one brightness a corner, the same for a
       shirt, a cheek and an eye; this is a point at a time, and asks what the
       point is made of (STUFF) and how much sky it sees (`shaded`). It makes
       no light of its own: every term is the course's sun or sky. */
    function painted(opt, cloth) {
        opt.specular = 0xffffff;
        var mat = new THREE.MeshPhongMaterial(opt);
        mat.extensions = { derivatives: true };
        mat.onBeforeCompile = function (sh) {
            sh.uniforms.gSway = cloth.sway;
            sh.uniforms.gTime = cloth.time;
            sh.uniforms.gPrint = cloth.print;
            sh.uniforms.gWarp = cloth.warp;
            sh.uniforms.gHub = cloth.hub;
            sh.uniforms.gMouth = cloth.mouth;
            sh.uniforms.gLids = cloth.lids;
            sh.uniforms.gLook = cloth.look;
            sh.uniforms.gIris = cloth.iris;
            sh.uniforms.gDrift = cloth.drift;
            sh.uniforms.gLag = cloth.lag;
            sh.uniforms.gJet = cloth.jet;
            sh.uniforms.gInkA = cloth.inkA;
            sh.uniforms.gInkB = cloth.inkB;
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec4 stuff;\nattribute vec3 slack;\nvarying vec4 vStuff;\nvarying vec4 vWear;\nvarying float vPrinted;\n' +
                    'varying float vPast;\nuniform vec4 gSway[6];\n' + WARP_VS)
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStuff = stuff;\nvWear = vec4(position, slack.x);\nvPrinted = slack.z;\nif (slack.x > 9.5 && slack.x < 10.5) transformed = gSpark(position, normal, slack.y);\nif (slack.x > 16.5) transformed = gEyed(position, slack);\nelse if (slack.x > 14.5) transformed = gLips(normal, slack);')
                /* The faked cloth (`drape`): it lies on the body where it is
                   blown against it and stands off it on the other side, with
                   a ripple running down it that the light follows. */
                .replace('#include <skinning_vertex>', [
                    '#include <skinning_vertex>',
                    'if (slack.y > 0.0 && slack.x < 8.5) {',
                    '  bool gTail = slack.x > 7.5;',
                    '  vec4 gS = gTail ? gSway[5] : gSway[int(slack.x + 0.5)];',
                    '  float gL = length(gS.xyz) + 1e-5;',
                    '  float gLee = smoothstep(-0.25, 0.9, dot(objectNormal, gS.xyz) / gL);',
                    // Hair is not lying on anything: all of it goes.
                    '  if (gTail) gLee = 1.0;',
                    '  float gRun = position.y * 34.0 + position.x * 19.0 + position.z * 13.0 + gTime * 11.0;',
                    '  float gAmp = gS.w * slack.y * (0.35 + 0.65 * gLee);',
                    '  transformed += gS.xyz * slack.y * gLee + objectNormal * gAmp * (0.5 + 0.5 * sin(gRun));',
                    '  vNormal = normalize(vNormal - normalMatrix * vec3(9.0, 17.0, 6.0) * gAmp * cos(gRun));',
                    '}',
                    'vPast = 1.0;',
                    'if (gWarp.y > 0.5 || (slack.x > 8.5 && slack.x < 14.5)) {',
                    '  vec3 gN = objectNormal;',
                    '  gWarped(transformed, gN, position, normal, slack);',
                    '  vNormal = normalize(normalMatrix * gN + vec3(0.0, 1e-5, 0.0));',
                    '}'
                ].join('\n'));
            sh.fragmentShader = sh.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying vec4 vStuff;\n' + PRINT_FS + '\n' + WARP_FS)
                .replace('#include <color_fragment>', '#include <color_fragment>\nvec4 gLit = gArriving(diffuseColor.rgb);\n// Knocked out of the ground it is dust, not smoke.\nif (vWear.w > 12.5 && vWear.w < 13.5 && gWarp.z >= 0.0 && diffuseColor.r > 0.3) diffuseColor.rgb *= vec3(0.55, 0.42, 0.24);\nvec2 gLock = vec2(0.0);\nif (vWear.w > 14.5) diffuseColor.rgb = gMouthful(diffuseColor.rgb);\nelse if (vPrinted > 4.5) diffuseColor.rgb *= gSewn();\nelse if (vPrinted > 1.5) { gLock = gHair(); diffuseColor.rgb *= 1.0 + 0.30 * gLock.x; }\nelse if (vPrinted < 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.09, 0.05), gWarp.w * vStuff.y * smoothstep(1.49, 1.60, vWear.y));\nelse diffuseColor.rgb = gPrinted(diffuseColor.rgb);\nif (vStuff.z > 0.0 && vWear.w < 8.5 && vPrinted < 1.5) diffuseColor.rgb = gWoven(diffuseColor.rgb);')
                .replace('#include <specularmap_fragment>', 'float specularStrength = vStuff.x * vStuff.x * vStuff.w;')
                .replace('#include <lights_phong_fragment>', '#include <lights_phong_fragment>\n' +
                    'material.specularShininess = mix(10.0, 240.0, vStuff.x * vStuff.x);')
                .replace('#include <lights_fragment_end>', [
                    '#include <lights_fragment_end>',
                    'float gEdge = 1.0 - clamp(dot(geometry.viewDir, geometry.normal), 0.0, 1.0);',
                    '#if NUM_DIR_LIGHTS > 0',
                    '  float gSun = dot(geometry.normal, directionalLights[0].direction);',
                    // Blood in the skin, just the dark side of where the sun stops.
                    '  float gBand = smoothstep(-0.45, 0.05, gSun) * (1.0 - smoothstep(0.05, 0.55, gSun));',
                    // How much of the sun gets to them past the trees: three.js has it already, but keeps it to itself.
                    '  float gSunned = 1.0;',
                    '  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0',
                    '    if (receiveShadow) gSunned = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);',
                    '  #endif',
                    '  reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * vec3(0.30, 0.10, 0.05) * gBand * vStuff.y * gSunned;',
                    // The ring of light round a head of hair, broken up by the strands.
                    '  reflectedLight.directDiffuse += directionalLights[0].color * (diffuseColor.rgb * 0.38 + 0.008) * gLock.y * smoothstep(-0.2, 0.7, gSun) * gSunned;',
                    // Rough things are flatter in the sun than Lambert has them: no hot spot in the middle of a shirt.
                    '  reflectedLight.directDiffuse *= 1.0 - 0.22 * smoothstep(0.15, 1.0, gSun) * (1.0 - min(1.0, vStuff.x * 1.5));',
                    '#endif',
                    // The nap of cloth, against the sky.
                    'reflectedLight.indirectDiffuse *= 1.0 + vStuff.z * 0.35 * gEdge * gEdge * gEdge;',
                    'reflectedLight.indirectDiffuse *= vStuff.w;',
                    'reflectedLight.directDiffuse *= mix(1.0, vStuff.w, 0.45);',
                    // What shines by itself, and only that where it is all there is.
                    'if (gLit.a > 0.0) { reflectedLight.directDiffuse *= 1.0 - gLit.a; reflectedLight.indirectDiffuse *= 1.0 - gLit.a; reflectedLight.directSpecular *= 1.0 - gLit.a; }',
                    'totalEmissiveRadiance += gLit.rgb;'
                ].join('\n'));
        };
        mat.customProgramCacheKey = function () { return 'golfer'; };
        return mat;
    }

    /* Arriving (ACTS, `warp`). gWarp is [how far they have got, 0 to 1; how:
       1 dust, 2 light, 3 a twist, 4 through a gate; seconds since the turf
       flew, or less than nothing; how red in the face they are]. gHub is the ground they stand
       on, or for a gate a point of it, and gDrift the way in from downwind, or
       the way a gate faces. `gField` is when each bit of them comes. */
    function glsl(v) { return 'vec3(' + [v.x, v.y, v.z].map(function (n) { return n.toFixed(6); }).join(', ') + ')'; }
    // Where the right eye is and which way it faces; the left is that mirrored.
    var EYE_AT = (function () {
        var m = stuck(EYE.yaw, EYE.up, hr(0.01)), v = [0, 1, 2, 3].map(function (i) { return V(0, 0, 0).setFromMatrixColumn(m, i); });
        return { x: v[0], y: v[1], z: v[2], at: v[3] };
    }());
    var WARP_VS = [
        'uniform vec4 gWarp;', 'uniform vec3 gHub;', 'uniform vec3 gDrift;', 'uniform vec3 gLag;', 'uniform vec3 gJet;', 'uniform float gTime;', 'uniform vec4 gMouth;', 'uniform vec4 gLids[2];', 'uniform vec2 gLook[2];', 'uniform float gIris;',
        /* The mouth: [how much it smiles, how wide, how far open, how it
           wavers], on the front of the head. */
        /* What is left of an eye across from its middle, in its own radii: from
           (x) to (y), under a straight brow and over a round cheek. `lidded`
           (below) is the same sum. */
        'vec2 gLeft(float u, vec4 lid) {',
        '  float c = sqrt(max(0.0, 1.0 - u * u)), lo = max(-c, lid.z - 0.45 * u * u);',
        '  return vec2(lo, max(lo, min(c, lid.x + lid.y * u)));',
        '}',
        'vec3 gEyed(vec3 p, vec3 slack) {',
        '  float s = slack.y, part = slack.z; int i = s > 0.0 ? 1 : 0;',
        '  vec3 at = vec3(s, 1.0, 1.0) * ' + glsl(EYE_AT.at) + ', X = vec3(1.0, s, s) * ' + glsl(EYE_AT.x) + ', Y = vec3(s, 1.0, 1.0) * ' + glsl(EYE_AT.y) + ', Z = vec3(s, 1.0, 1.0) * ' + glsl(EYE_AT.z) + ';',
        '  vec4 lid = gLids[i]; p -= at;',
        '  float z = dot(p, Z), t = part > 1.5 ? 1.0 : ' + EYE.tall.toFixed(3) + ';',
        '  vec2 e = vec2(dot(p, X), dot(p, Y) / t) / ' + EYE.r.toFixed(5) + ';',
        '  if (part < 1.5) {',
        // Every column of it squeezed into what is left there, and the rim laid along the edge.
        '    float far = length(e); vec2 on = part > 0.5 ? e / far : e;',
        '    float c = sqrt(max(1e-5, 1.0 - on.x * on.x)); vec2 v = gLeft(on.x, lid);',
        '    vec2 q = vec2(on.x, mix(v.x, v.y, clamp(0.5 + 0.5 * on.y / c, 0.0, 1.0)));',
        '    if (part > 0.5) {',
        '      vec2 cut = on.y > 0.0 ? normalize(vec2(-lid.y, 1.0)) : normalize(vec2(-0.9 * on.x, -1.0));',
        '      q += (far - 1.0) * normalize(mix(on, cut, smoothstep(0.0, 0.08, abs(q.y - on.y))));',
        '    }',
        '    e = q;',
        '  } else {',
        // A pupil goes under the brow, and lies on the white.
        '    e = gLook[i] + e * gIris;',
        '    float r = length(e); if (r > 0.96) e *= 0.96 / r;',
        '    vec2 v = gLeft(e.x, lid); float m = 0.5 * (v.x + v.y);',
        '    e.y = clamp(e.y, min(m, v.x + 0.05), max(m, v.y - 0.05));',
        '    float c = sqrt(max(1e-5, 1.0 - e.x * e.x)), w = (2.0 * (e.y - v.x) / max(1e-3, v.y - v.x) - 1.0) * c;',
        '    z += ' + (EYE.r * EYE.bulge).toFixed(5) + ' * sqrt(max(0.0, 1.0 - e.x * e.x - w * w)) + ' + hr(0.012).toFixed(5) + ';',
        '  }',
        '  return at + ' + EYE.r.toFixed(5) + ' * lid.w * (X * e.x + Y * e.y * ' + EYE.tall.toFixed(3) + ') + Z * z;',
        '}',
        'vec3 gLips(vec3 n, vec3 slack) {',
        '  float u = slack.y, v = slack.z, arch = sqrt(max(0.0, 1.0 - u * u)), yaw = u * gMouth.y;',
        '  float up = -0.52 + 0.12 * gMouth.x * u * u + gMouth.w * 0.035 * sin(u * 6.5 + gTime * 5.0) + gMouth.z * arch * (v > 0.0 ? 0.35 * v : 0.65 * v);',
        '  bool lip = slack.x < 15.5; float c = cos(up), r = ' + (HEAD_R + hr(0.004)).toFixed(5) + ';',
        '  vec3 p = vec3(sin(yaw) * c * r * ' + HX.toFixed(3) + ', ' + HEAD_Y.toFixed(4) + ' + sin(up) * r * ' + HYS.toFixed(3) + ', -cos(yaw) * c * r * ' + HZ.toFixed(3) + ');',
        '  return p + n * (lip ? ' + hr(0.045).toFixed(5) + ' : ' + hr(0.004).toFixed(5) + ');',
        '}',
        'float gField(vec3 p) { return gWarp.y > 1.5 ? 0.30 + 0.35 * fract(p.y * 7.3 + p.x * 3.1) : clamp(p.y / 1.95, 0.0, 1.0) * 0.72 + 0.14; }',
        // Round the ring, the thrown ones off along it, falling as they go out.
        'vec3 gSpark(vec3 p, vec3 n, float seed) {',
        '  float life = n.z > 0.5 ? fract(gTime * (1.1 + seed) + seed * 17.0) : 0.0, a = gTime * (4.0 + 4.5 * seed);',
        '  vec2 o = mat2(cos(a), sin(a), -sin(a), cos(a)) * n.xy, t = vec2(-o.y, o.x);',
        '  float r = 1.0 + 0.012 * sin(seed * 51.0 + gTime * 7.0);',
        '  vec2 c = o * r + (t * 0.30 + o * 0.10) * life;',
        '  p *= n.z > 0.5 ? 1.0 - life : 0.6 + 0.6 * fract(seed * 9.0 + gTime * 5.0);',
        '  c += t * p.x + o * p.y;',
        '  return vec3(c.x, c.y - 0.35 * life * life + (' + PUFF_Y.toFixed(1) + '), 0.01);',
        '}',
        'void gWarped(inout vec3 t, inout vec3 n, vec3 p, vec3 raw, vec3 slack) {',
        '  bool body = slack.x < 8.5 || slack.x > 14.5;',
        /* Foam out of a bottle at gHub, which points along gDrift and, when
           the oldest drop left it, along gLag, so a swung bottle draws a
           curve. gJet: seconds since it started, seconds since it stopped,
           how hard. A drop is a disc facing the camera, drawn out along the
           way it is going. */
        '  if (!body && slack.x > 13.5) {',
        '    float seed = slack.y, life = fract(seed * 7.3 + gTime / ' + AIRBORNE + '), s = life * ' + AIRBORNE + ';',
        '    if (s > gJet.x || s < gJet.y || fract(seed * 31.7) > gJet.z) { t = gHub; return; }',
        '    vec3 v = mix(gDrift, gLag, life) * (4.3 + 1.7 * raw.y) * (0.55 + 0.45 * gJet.z) + vec3(raw.x, 0.5 * raw.y, raw.z) * 0.62;',
        '    t = gHub + v * s - vec3(0.0, 4.9 * s * s, 0.0);',
        '    mat3 m = mat3(modelViewMatrix); vec3 going = m * (v - vec3(0.0, 9.8 * s, 0.0));',
        '    vec2 a = going.xy / max(1e-4, length(going.xy));',
        '    vec3 along = normalize(vec3(a, 0.0) * m), over = normalize(vec3(-a.y, a.x, 0.0) * m);',
        '    float size = (0.006 + 0.009 * sqrt(life)) * (0.5 + fract(seed * 11.0)) * smoothstep(0.0, 0.04, life) * (1.0 - smoothstep(0.8, 1.0, life));',
        '    t += size * (over * p.x + along * p.y * (1.0 + 0.45 * length(going.xy) / length(m[0])));',
        '    n = normalize(vec3(0.0, 0.0, 1.0) * m) + 0.8 * (over * p.x + along * p.y);',
        '    return;',
        '  }',
        '  if (!body && slack.x > 12.5) return;',
        '  float far = 1.0 - gWarp.x;',
        '  if (!body && slack.x > 11.5) {',
        '    float s = gWarp.z;',
        '    if (s < 0.0 || s > 0.95) { t = gHub; return; }',
        '    t = gHub + raw * s + vec3(raw.x, 0.0, raw.z) * 0.10 - vec3(0.0, 4.9 * s * s, 0.0);',
        '    float g = s * 9.0 + slack.y * 6.0;',
        '    vec3 c = vec3(p.x * cos(g) - p.y * sin(g), p.x * sin(g) + p.y * cos(g), p.z);',
        '    c.yz = mat2(cos(g * 0.7), sin(g * 0.7), -sin(g * 0.7), cos(g * 0.7)) * c.yz;',
        '    t += c * (0.014 + 0.026 * fract(slack.y * 7.0)) * (1.0 - smoothstep(0.7, 0.95, s));',
        '    n = c;',
        '    return;',
        '  }',
        '  if (!body && slack.x > 9.5) return;',
        '  if (!body) {',
        '    float seed = slack.y, size = 0.0;',
        '    vec3 to = t;',
        '    if (gWarp.y > 0.5 && gWarp.y < 1.5) {',
        '      float u = clamp((gWarp.x * 1.15 - gField(p) + 0.34) / 0.34, 0.0, 1.0), off = 1.0 - u;',
        '      t += gDrift * off * off * (0.5 + 1.1 * seed) + off * vec3(0.12 * sin(seed * 40.0 + gTime * 4.0), 0.10 * sin(seed * 91.0) + 0.30 * off * seed, 0.12 * cos(seed * 63.0 + gTime * 3.5));',
        '      size = (0.005 + 0.010 * seed) * smoothstep(0.0, 0.25, u) * (1.0 - smoothstep(0.88, 1.0, u));',
        '    } else if (gWarp.y > 1.5 && gWarp.y < 2.5) {',
        '      float s = fract(seed * 13.0 + gTime * (0.8 + seed));',
        '      t.xz = gHub.xz + (t.xz - gHub.xz) * 1.25; t.y += (s - 0.5) * 0.5;',
        '      size = 0.009 * sin(s * 3.14159) * smoothstep(0.0, 0.12, gWarp.x) * smoothstep(0.0, 0.25, far);',
        // Wound in round the thread, dark, and gone where it opens.
        '    } else if (gWarp.y > 2.5 && gWarp.y < 3.5) {',
        '      float s = clamp(gWarp.x * 1.7 - 0.7 * fract(seed * 5.0), 0.0, 1.0), a = seed * 44.0 + s * 7.0, r = (1.0 - s) * (0.30 + 0.75 * fract(seed * 11.0));',
        '      t = gHub + vec3(cos(a) * r, 1.05 + (p.y - 1.05) * (0.35 + 0.75 * s) + 0.12 * sin(a * 0.5), sin(a) * r);',
        '      size = (0.004 + 0.008 * fract(seed * 23.0)) * sin(s * 3.14159);',
        '    }',
        // A round one, facing the camera.
        '    mat3 m = mat3(modelViewMatrix); vWear.xy = raw.xy;',
        '    t = size > 0.0 ? t + (normalize(vec3(1.0, 0.0, 0.0) * m) * raw.x + normalize(vec3(0.0, 1.0, 0.0) * m) * raw.y) * size : to;',
        '    n = normalize(vec3(0.0, 0.0, 1.0) * m);',
        '    return;',
        '  }',
        '  if (gWarp.y > 3.5) { vPast = dot(t - gHub, gDrift); return; }',
        // Wrung out of a point: up first as a thread, then out to their own width, unwinding.
        '  if (gWarp.y > 2.5) {',
        '    vec3 q = t - gHub;',
        '    float a = far * far * (5.5 + 2.5 * q.y), up = smoothstep(0.0, 0.42, gWarp.x), wide = 0.03 + 0.97 * smoothstep(0.22, 1.0, gWarp.x);',
        '    wide += 0.10 * sin(gWarp.x * 3.14159) * sin(q.y * 9.0 - gTime * 16.0) * far;',
        '    mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a));',
        '    q.xz = m * q.xz * wide; n.xz = m * n.xz;',
        '    q.y = 1.05 + (q.y - 1.05) * up * (1.0 + 0.35 * far);',
        '    t = gHub + q;',
        '  }',
        '}'
    ].join('\n');
    var WARP_FS = [
        'uniform vec4 gWarp;', 'uniform float gTime;', 'varying float vPast;',
        'float gHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
        'float gNoise(vec3 x) {',
        '  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(mix(gHash(i), gHash(i + vec3(1,0,0)), f.x), mix(gHash(i + vec3(0,1,0)), gHash(i + vec3(1,1,0)), f.x), f.y),',
        '    mix(mix(gHash(i + vec3(0,0,1)), gHash(i + vec3(1,0,1)), f.x), mix(gHash(i + vec3(0,1,1)), gHash(i + vec3(1,1,1)), f.x), f.y), f.z);',
        '}',
        // Teeth, tongue, and the dark between them.
        'vec3 gMouthful(vec3 c) {',
        '  if (vWear.w < 15.5 || vWear.w > 16.5) return c;',
        '  float e = fwidth(vPrinted) + 1e-4;',
        '  c = mix(c, vec3(0.72, 0.10, 0.09), 1.0 - smoothstep(-0.42 - e, -0.42 + e, vPrinted));',
        '  return mix(c, vec3(0.92, 0.90, 0.84), smoothstep(0.46 - e, 0.46 + e, vPrinted));',
        '}',
        // Where a cap is sewn: down between its panels, and in rows along its peak.
        'float gSewn() {',
        '  vec3 p = (vWear.xyz - vec3(0.0, ' + HEAD_Y.toFixed(3) + ', 0.0)) / vec3(' + hr(HX).toFixed(4) + ', ' + hr(HYS).toFixed(4) + ', ' + hr(HZ).toFixed(4) + ');',
        '  float e = length(fwidth(p)), r = length(p.xz);',
        '  if (vPrinted > 5.5) return 1.0 - 0.20 * gIn(gSaw(r / 0.105), 0.07, e / 0.105) * (1.0 - smoothstep(0.03, 0.09, e));',
        '  float d = (0.5 - abs(gSaw(atan(p.x, -p.z) / 1.0471976))) * 1.0471976 * r;',
        '  float row = gIn(abs(d) - 0.045, 0.007, e) * step(0.35, fract(p.y * 16.0));',
        '  return 1.0 - 0.36 * gIn(d, 0.011, e) * (1.0 - smoothstep(0.03, 0.12, e)) - 0.16 * row * (1.0 - smoothstep(0.012, 0.04, e));',
        '}',
        /* Cloth: a weave close to, a little uneven dye from further off, and
           not quite so loud a colour as the same paint on something smooth. */
        'vec3 gWoven(vec3 c) {',
        '  float e = length(fwidth(vWear.xyz)), k = vStuff.z;',
        '  float n = 0.10 * (gNoise(vWear.xyz * 34.0) - 0.5) + 0.22 * (gNoise(vWear.xyz * 210.0) - 0.5) * (1.0 - smoothstep(0.0015, 0.0055, e));',
        '  return mix(vec3(dot(c, vec3(0.30, 0.59, 0.11))), c, 1.0 - 0.14 * k) * (1.0 + n * k);',
        '}',
        // The light a point gives off itself, and how much of any other light that leaves.
        'vec4 gArriving(vec3 c) {',
        '  if (vWear.w > 8.5 && vWear.w < 9.5 && dot(vWear.xy, vWear.xy) > 1.0) discard;',
        '  if (vWear.w > 9.5 && vWear.w < 10.5) return vec4(c, 1.0);',
        '  if (vWear.w > 8.5 && vWear.w < 9.5 && gWarp.y > 1.5) return gWarp.y > 2.5 ? vec4(0.0) : vec4(0.30, 0.55, 0.75, 1.0);',
        '  if (vWear.w > 13.5 && vWear.w < 14.5) { if (dot(vWear.xy, vWear.xy) > 1.0) discard; return vec4(c * 0.35, 0.0); }',
        '  if (gWarp.y < 0.5 || (vWear.w > 8.5 && vWear.w < 14.5)) return vec4(0.0);',
        '  if (gWarp.y > 3.5) {',
        '    if (vPast < 0.0) discard;',
        '    return vec4(vec3(1.0, 0.80, 0.52) * 0.55 * (1.0 - smoothstep(0.0, 0.035, vPast)), 0.0);',
        '  }',
        '  if (gWarp.y > 2.5) return vec4(0.0, 0.0, 0.0, 0.45 * (1.0 - gWarp.x) * (1.0 - gWarp.x));',
        '  float d;',
        '  if (gWarp.y < 1.5) {',
        '    d = gWarp.x * 1.15 - (clamp(vWear.y / 1.95, 0.0, 1.0) * 0.72 + 0.28 * (0.6 * gNoise(vWear.xyz * 26.0) + 0.4 * gNoise(vWear.xyz * 61.0)));',
        '    if (d < 0.0) discard;',
        '    float e = 1.0 - smoothstep(0.0, 0.075, d);',
        '    return vec4(vec3(1.0, 0.62, 0.34) * 0.45 * e * e, 0.45 * e);',
        '  }',
        '  d = gWarp.x * 1.3 - (0.30 + 0.35 * gNoise(vWear.xyz * vec3(34.0, 9.0, 34.0)) + 0.35 * gNoise(vec3(vWear.xz * 70.0, vWear.y * 40.0 - gTime * 9.0)));',
        '  if (d < 0.0) discard;',
        '  float s = (1.0 - smoothstep(0.55, 1.0, gWarp.x));',
        '  return vec4(vec3(0.50, 0.74, 0.92) * 0.6 * s * (0.55 + 0.9 * gNoise(vec3(vWear.xz * 60.0, vWear.y * 30.0 - gTime * 14.0))), 0.85 * s);',
        '}'
    ].join('\n');

    function build(fit, body) {
        // Each cloth's lean off the body and how much it ripples; and the ripple's clock.
        var cloth = { sway: { value: HANG.map(function () { return new THREE.Vector4(); }) }, time: { value: 0 },
            print: { value: V(0, 0, 0) }, warp: { value: new THREE.Vector4(1, 0, -1, 0) }, mouth: { value: new THREE.Vector4(1, 0.30, 0, 0) },
            lids: { value: [new THREE.Vector4(2, 0, -2, 1), new THREE.Vector4(2, 0, -2, 1)] }, look: { value: [new THREE.Vector2(), new THREE.Vector2()] }, iris: { value: 1 }, hub: { value: V(0, 0, 0) }, drift: { value: V(0, 0, 0) }, lag: { value: V(0, 0, 0) }, jet: { value: V(0, 0, 0) }, inkA: { value: [0, 0, 0].map(function () { return new THREE.Color(); }) }, inkB: { value: [0, 0, 0].map(function () { return new THREE.Color(); }) } };
        var mat = painted({ vertexColors: true, skinning: true, side: THREE.DoubleSide }, cloth);
        var root = new THREE.Group();
        var bones = BONES.map(function () { var b = new THREE.Bone(); b.matrixAutoUpdate = false; root.add(b); return b; });
        var mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), mat);
        mesh.bind(new THREE.Skeleton(bones, bones.map(function () { return new THREE.Matrix4(); })), new THREE.Matrix4());
        // Shaded by the trees like the grass they stand on. What they cast is render-figure.js's.
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;      // its box is the pose it was modelled in
        root.add(mesh);
        /* Something to stand on where the hole has no ground beside the ball. */
        var board = new THREE.Mesh(new THREE.BoxBufferGeometry(0.95, 0.04, 0.5), new THREE.MeshLambertMaterial({ color: new THREE.Color(0x8a6238).convertSRGBToLinear() }));
        board.castShadow = true; board.visible = false;
        root.add(board);
        return dress({
            root: root, mesh: mesh, bones: bones, board: board, mat: mat, t: 0, posed: 0, turn: 0, rate: 0, held: 0, tread: null, stretch: 1, cloth: cloth, fx: null, wield: 1, face: null,
            hung: HANG.map(function () { return { p: V(0, 0, 0), v: V(0, 0, 0), on: false }; }), hungAt: 0,
            eyes: [-1, 1].map(function (s) { return { s: s, x: 0, y: -1, vx: 0, vy: 0, was: null, vel: V(0, 0, 0) }; }), seen: 0
        }, fit, body);
    }

    /* Into an outfit (balls.js → OUTFITS; none is the red shirt they came in).
       The clothes are cut again and the prints are numbers, so it is the same
       mesh, bones and program whatever is worn, and nothing compiles. */
    function dress(P, fit, body) {
        body = BODIES[body] ? body : 'm';
        var look = (fit && fit.look) || {}, id = ((fit && fit.id) || 'fit-club') + ':' + body;
        if (P.wearing === id) return P;
        P.wearing = id;
        P.mesh.geometry.dispose();
        P.mesh.geometry = shapes(look, body);
        var modes = [0, 0, 0];
        ['shirt', 'trousers', 'sock'].forEach(function (n, i) {
            var p = look.print && look.print[n];
            if (!p) return;
            modes[i] = PRINTS.indexOf(p[0]) + 1;
            P.cloth.inkA.value[i].setHex(p[1]).convertSRGBToLinear();
            P.cloth.inkB.value[i].setHex(p[2]).convertSRGBToLinear();
        });
        P.cloth.print.value.set(modes[0], modes[1], modes[2]);
        return P;
    }

    /* ── posing ────────────────────────────────────────────────────────── */

    var X = null, Y = null, Z = null;
    function Q(axis, a) { return new THREE.Quaternion().setFromAxisAngle(axis, a); }
    function setBone(P, name, pos, quat, rest, restQuat, stretch, size) {
        var g = size === undefined ? 1 : Math.max(size, 0.001), m = P.bones[B[name]].matrix.compose(pos, quat, V(g, g * (stretch || 1), g));
        var r = new THREE.Matrix4().compose(rest, restQuat || new THREE.Quaternion(), V(1, 1, 1));
        m.multiply(r.invert());
        P.bones[B[name]].matrixWorldNeedsUpdate = true;
    }
    // A limb's own frame: y back up it, z away from the way it bends.
    function limb(dir, pole) {
        var y = dir.clone().normalize().negate(), z = pole.clone().addScaledVector(y, -pole.dot(y)).normalize().negate();
        return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
    }
    /* Two bones from one point to another, bending toward `pole`. A reach
       longer than the pair stretches them, never lets go. */
    function reachTo(from, to, l1, l2, pole) {
        var d = to.clone().sub(from), L = Math.max(1e-4, d.length());
        d.multiplyScalar(1 / L);
        var k = Math.max(1, L / ((l1 + l2) * 0.999)), a = l1 * k, b = l2 * k;
        var x = clamp((a * a + L * L - b * b) / (2 * L), -a, a), y = Math.sqrt(Math.max(0, a * a - x * x));
        var side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
        return { mid: from.clone().addScaledVector(d, x).addScaledVector(side, y), k: k, side: side };
    }

    // Each fist on the grip, and the wrist behind it, toward its own shoulder.
    var FIST = 0.046;                       // each hand's middle from the hold point
    /* Arms at address hang from the shoulders, all but straight: "you dont have
       crooked arms right while you take stance" (the owner). This is how much
       of an arm's length is used. */
    var STRAIGHT = 0.996;

    /* The stance for one club: how far over the back is, how far the shoulders
       tip (the trail hand is the lower on the grip, so its shoulder drops until
       that arm is as straight as the other), and how far behind the hands the
       hips are. `C0` is the middle of the shoulders from the hips. */
    function stand(o, hipY) {
        var putt = !!o.putt, grip = o.grip, arms = (UPPER + FORE) * STRAIGHT + PALM;
        // Over from the hips until the arms hang down to the club, as far as a back goes.
        var lean = Math.acos(clamp((grip.y + arms * 0.86 - hipY) / SPINE, 0.72, 0.86));
        var qa = Q(X, -lean), qh = Q(X, -lean * 0.55), up = V(0, SHOULDER_Y - CHEST_Y, 0);
        var low = V(0, BELLY_Y - HIP_Y, 0).applyQuaternion(qh).add(V(0, CHEST_Y - BELLY_Y, 0).applyQuaternion(qh.clone().slerp(qa, 0.5)));
        // They tip square to the arms, so all of a tip is reach.
        var out = Math.acos(clamp((hipY + up.clone().applyQuaternion(qa).add(low).y - grip.y) / arms, 0.5, 1));
        var S = { lean: lean, tip: 0, over: V(0, -Math.sin(out), Math.cos(out)), C0: null, back: 0 }, a = 0, b = 0.5;
        for (var i = 0; i < 9; i++) {
            S.tip = (a + b) / 2;
            var q = Q(S.over, S.tip).multiply(qa), far = [];
            S.C0 = up.clone().applyQuaternion(q).add(low);
            SIDEs(function (n, s) {
                // This fist to its own shoulder: how far back an arm's length puts the hips.
                var sh = V(s * SHOULDER_X, 0, 0).applyQuaternion(q).add(S.C0);
                var x = sh.x - s * FIST * o.shaft.x - (putt ? 0 : 0.02), y = hipY + sh.y - grip.y - s * FIST * o.shaft.y;
                far.push(s * FIST * o.shaft.z - sh.z + Math.sqrt(Math.max(0.0025, arms * arms - y * y - x * x)));
            });
            S.back = Math.min(far[0], far[1]);
            if (far[0] > far[1]) a = S.tip; else b = S.tip;
        }
        return S;
    }

    /* The whole person, for one moment of the swing.

       `o` is { turn: -1 the top … 0 address … +1 the finish (swing.js),
       putt, grip: where the hands hold the club at address, shaft: the unit
       vector up the shaft at address, axis: what the club turns about,
       eye: what to look at once the ball has gone, gone: 0..1 how far the
       ball has, glance: a point to look over at, at rest (the camera),
       glanced: how far they have, peeked: how far
       they have looked down the line, lead / trail: how far the ground under each
       foot is above the ball's, cup: where the hole is (ACTS.read) or null,
       act: { name, t, w } something they are doing
       instead (ACTS) or null, level(x, z): the ground anywhere, air: the
       wind { x, z } in metres a second, board }, all in metres. The club's hold point and turn come back in `out`
       ({ pos, quat }), so the club is where the hands are rather than the
       other way about. At no turn both are the club at address, exactly.

       `swing` answers with a figure: where the hips, chest, fists, feet and
       club are and where the head looks. An act answers with another, `mixed`
       goes between the two, and `rig` puts the bones there. */
    function pose(P, o, out) {
        if (!X) { X = V(1, 0, 0); Y = V(0, 1, 0); Z = V(0, 0, 1); }
        // How fast the club is going round, and how long it has been still at the end.
        var dt = clamp(P.t - P.posed, 0, 0.1);
        if (dt > 0) {
            P.rate += (clamp((o.turn - P.turn) / dt, -12, 12) - P.rate) * (1 - Math.exp(-dt * 25));
            P.held = o.turn > 0.35 && Math.abs(P.rate) < 0.8 ? P.held + dt : 0;
        }
        P.posed = P.t; P.turn = o.turn;
        var K = swing(P, o), a = o.act;
        if (a && a.w > 0 && ACTS[a.name]) K = fitted(tread(P, mixed(K, ACTS[a.name].run(a.t, new Actor(K, o)), ease(a.w)), dt, a.w));
        else P.tread = null;
        rig(P, K);
        var busy = bang(P, K, o);
        feel(P, a && a.w > 0.3 && ACTS[a.name] ? faceAt(ACTS[a.name].faces || [[0, 'calm']], a.t) :
            o.gone > 0.25 ? 'ooh' : !o.putt && o.turn < -0.30 ? 'effort' : o.glanced > 0.5 ? 'grin' : 'calm', dt);
        arrive(P, K, o, busy);
        drape(P, o.air);
        out.pos.copy(K.hold); out.quat.copy(K.club);
        P.board.visible = !!o.board;
        if (o.board) P.board.position.set(K.at.x, K.at.y - 0.02, K.at.z);
    }

    /* Feet that step. An act says where its feet should be, and one that turns
       would have them slide round on the grass like a figure on a cake; so a
       foot stays where it was put down until that is too far off, then picks
       itself up and goes there, one at a time. In the air, on their back or
       spinning (`glide`) they are wherever the act has them. */
    var STEP = { FAR: 0.10, TURN: 0.45, TIME: 0.21, UP: 0.075 };
    function tread(P, K, dt, w) {
        var T = P.tread, loose = K.glide || (K.up && K.up.y < 0.97);
        if (!T) {
            T = P.tread = {};
            SIDEs(function (n) { T[n] = { p: K.foot[n].clone(), q: K.sole[n].clone(), t: 1, from: V(0, 0, 0), was: new THREE.Quaternion(), last: K.foot[n].clone(), rest: 0 }; });
        }
        SIDEs(function (n) {
            var f = T[n], other = T[n === 'lead' ? 'trail' : 'lead'], to = K.foot[n], q = K.sole[n], ground = K.at.y + ANKLE_Y;
            var off = Math.sqrt(Math.pow(to.x - f.p.x, 2) + Math.pow(to.z - f.p.z, 2)), turned = 2 * Math.acos(Math.min(1, Math.abs(q.dot(f.q))));
            f.rest = f.last.distanceToSquared(to) < 1e-5 ? f.rest + dt : 0;
            f.last.copy(to);
            if (loose || off > 0.42 || (to.y > ground + 0.035 && to.y > f.p.y - 0.01)) { f.p.copy(to); f.q.copy(q); f.t = 1; return; }
            if (f.t >= 1 && other.t >= 0.75 && (off > STEP.FAR || turned > STEP.TURN || (f.rest > 0.12 && (off > 0.02 || turned > 0.10)))) {
                f.t = 0; f.from.copy(f.p); f.was.copy(f.q);
            }
            if (f.t < 1) {
                f.t = Math.min(1, f.t + dt / STEP.TIME);
                var k = ease(f.t);
                f.p.copy(f.from).lerp(to, k); f.p.y += STEP.UP * Math.sin(Math.PI * f.t) * Math.min(1, 0.4 + f.from.distanceTo(to) * 4);
                f.q.copy(f.was).slerp(q, k);
            } else f.p.y = to.y;
            // Whatever is left of it goes as the act does.
            var hold = ease(w * 2.5);
            to.lerp(f.p, hold); q.slerp(f.q, hold);
        });
        return K;
    }

    // The back, up from the hips: where the belly and the chest are.
    function torso(K) {
        K.belly = K.hips.clone().slerp(K.chest, 0.5);
        K.pBelly = V(0, BELLY_Y - HIP_Y, 0).applyQuaternion(K.hips).add(K.hip);
        K.pChest = V(0, CHEST_Y - BELLY_Y, 0).applyQuaternion(K.belly).add(K.pBelly);
        if (K.sway) K.pBelly.addScaledVector(K.sway, 0.5);
    }
    function onChest(K, x, y, z) { return V(x, y - CHEST_Y, z).applyQuaternion(K.chest).add(K.pChest); }

    function swing(P, o) {
        var t = o.turn, u = Math.abs(t), back = t < 0, on = back ? 0 : u, putt = !!o.putt, grip = o.grip;
        var arm, wrist = 0, turn, hips, lean, rad = 1;
        /* Ground above the ball lifts the feet to it. The hips go up with them
           a hand's breadth, as far as the arms still reach the club, and from
           there on it is the knees that bend. */
        var ground = clamp((o.lead + o.trail) / 2, -0.2, UPHILL), hipY = HIP_Y - 0.035 + Math.min(0.2, ground) + 0.25 * Math.max(0, ground - 0.2);
        var S = stand(o, hipY), lean0 = S.lean, C0 = S.C0;
        var hipZ = grip.z + S.back, footX = grip.x - (putt ? 0 : 0.02), footZ = hipZ - 0.06;
        if (putt) {
            // A stroke: the shoulders rock and the wrists do nothing.
            arm = t * 0.62; turn = -t * 0.32; hips = -t * 0.04; lean = lean0;
        } else {
            arm = t * (back ? ARM_BACK : ARM_ON);
            // The wrists set late going back and let go late coming through.
            wrist = u * ease(u * 1.35) * (back ? -WRIST_BACK : WRIST_ON);
            // The shoulders lead, so that the arms stay in front of the chest.
            turn = Math.pow(Math.sin(u * Math.PI / 2), back ? 1 : 0.75) * (back ? TURN_BACK : -TURN_ON);
            hips = back ? u * HIPS_BACK : -u * HIPS_ON;
            lean = back ? lean0 : mix(lean0, 0.06, ease(u * u));
            // Long arms through the ball, folded over the shoulder at the end.
            rad = back ? 1 - 0.10 * ease(u) : 1 - 0.42 * ease((u - 0.35) / 0.65);
        }
        /* What is not the same going down as it was going back. The hips go
           first and the hands wait, wrists still cocked, till they are by the
           belt: none of it at the ball, where the club is the club at address,
           and none of it in a slow hand. And a finish is held, not frozen: it
           gives a little, and rocks on the front foot. */
        var drive = back && !putt ? clamp(P.rate / 5, 0, 1) * ease(u * 2.5) : 0, held = back || putt ? 0 : P.held, gives = 1 - Math.exp(-2.4 * held);
        if (!putt) {
            if (back) wrist = -WRIST_BACK * u * ease(u * 1.35 + 0.40 * drive);
            hips -= 0.60 * drive;
            arm -= (0.20 * gives - 0.10 * Math.sin(held * 7) * Math.exp(-3 * held)) * on;
        }
        var still = 1 - ease(u * 6), breath = Math.sin(P.t * 1.9) * 0.004 * still;
        // Weight from one foot to the other while they wait, under shoulders that stay where they are.
        var fidget = V(0.016 * Math.sin(P.t * 0.83) + 0.006 * Math.sin(P.t * 2.1), -0.007 * hump((P.t % 5.3) - 2.6, 0, 0.22) - 0.007 * hump((P.t % 5.3) - 3.2, 0, 0.22), 0).multiplyScalar(still);

        var K = {
            at: V(footX, ground, footZ), hipY: hipY,
            sway: fidget,
            hip: V(footX + (putt ? 0 : back ? -0.050 * ease(u) + 0.085 * drive : 0.14 * ease(on) + 0.010 * Math.sin(held * 2.3) * gives), hipY + (putt ? 0 : 0.018 * ease(on) - 0.012 * u), hipZ - (putt ? 0 : 0.07 * ease(on))),
            hips: Q(X, -lean * 0.55).multiply(Q(Y, hips)),
            chest: Q(S.over, S.tip * (putt ? 1 : 1 - ease(u * 1.2))).multiply(Q(X, -lean + breath)).multiply(Q(Y, turn)),
            hold: null, club: null, look: null, fist: {}, along: {}, elbow: {}, foot: {}, sole: {}, knee: {}
        };
        torso(K);

        /* The arms swing about the middle of the shoulders, in the plane they
           hang in, and the club goes with them and the wrists. */
        C0.add(V(footX, hipY, hipZ));
        var hang0 = grip.clone().sub(C0), plane = V(0, hang0.z, -hang0.y).normalize();
        var hold = hang0.clone().applyQuaternion(Q(plane, arm)).multiplyScalar(rad);
        hold.add(u ? onChest(K, 0, SHOULDER_Y, 0).lerp(C0, 1 - ease(u * 5)) : C0);
        // Round the head at either end, rather than through it.
        if (!putt) hold.add(V(back ? -0.05 * ease(u) : 0.10 * ease(on), 0, back ? 0 : -0.03 * ease(on)));
        K.club = Q(o.axis.clone().lerp(plane, putt ? 0 : ease(u * 2) * 0.85).normalize(), arm + wrist);
        /* A flatter or a steeper swing (o.plane, -1 … +1). Flat, the hands
           work low and round behind them and the club lies down across the
           shoulders; steep, the hands go high and the club stands up. It
           comes in as the club leaves the ball and is nothing at address, so
           the head still meets the ball. */
        if (o.plane && !putt) {
            var way = o.plane * ease(u * 1.6);
            hold.y += PLANE.RISE * way;
            hold.z -= PLANE.ROUND * way;
            K.club.premultiply(Q(X, -PLANE.TILT * way));
        }
        var shaft = o.shaft.clone().applyQuaternion(K.club);
        // Too far for an arm: the hands come in, and the club with them.
        if (u) for (var it = 0; it < 5; it++) SIDEs(function (n, s) {
            var d = wristOf(K, n, hold.clone().addScaledVector(shaft, s * FIST)), over = d.length() - (UPPER + FORE) * 0.99;
            if (over > 0) hold.addScaledVector(d.normalize(), over);
        });
        K.hold = hold;

        SIDEs(function (n, s) {
            K.fist[n] = hold.clone().addScaledVector(shaft, s * FIST);
            K.along[n] = shaft.clone();
            // Elbows down and a little out; folded under the club at either end.
            K.elbow[n] = V(s * 0.45, -0.8, 0.45);
            if (!putt && (back ? n === 'trail' : n === 'lead')) K.elbow[n].lerp(V(0, -1, back ? 0.1 : -0.1), u);
            // The trailing heel comes up as the weight goes across.
            var lift = !back && !putt && s < 0 ? ease(u) : 0, peel = back && !putt && s > 0 ? ease((u - 0.55) / 0.45) * (1 - drive) : 0;
            K.foot[n] = V(footX + s * (putt ? STANCE_PUTT : STANCE) + lift * 0.09, ANKLE_Y + (o[n] || 0) + lift * 0.11 + peel * 0.040, footZ - lift * 0.05);
            K.sole[n] = Q(Y, -lift * 1.0).multiply(Q(X, -lift * 0.95 - peel * 0.36));
            K.knee[n] = V(s * 0.22, 0, -1).applyQuaternion(Q(Y, hips * 0.5)).lerp(V(0.9, 0, -0.6), lift * 0.7);
            // The front knee goes in behind the ball at the top.
            if (back && !putt && s > 0) K.knee[n].lerp(V(-0.75, 0, -1), 0.75 * ease(u) * (1 - 0.7 * drive));
        });

        /* The head stays on the ball until it has gone, then follows it, and
           looks over at the camera now and then while it waits. */
        var eyes = onChest(K, 0, NECK_Y, 0).add(V(0, HEAD_Y - NECK_Y, 0));
        K.look = toward(eyes, V(0, 0, 0), -0.74, 0);
        var far = toward(eyes, o.eye, -0.2, 0.35);
        far.z = Math.min(far.z, -0.12);                                  // never round the back
        K.look.lerp(far, ease(o.gone || 0));
        // Down the line to the flag, or over at whoever is playing them.
        if (o.peeked) K.look.lerp(toward(eyes, V(30, eyes.y - 1, -13), -0.2, 0.2), o.peeked);
        if (o.glance) {
            var g = toward(eyes, o.glance, -0.25, 0.3);
            g.z = Math.min(g.z, -0.35);
            K.look.lerp(g.normalize(), o.glanced || 0);
        }
        return K;
    }
    function toward(eyes, p, low, high) {
        var d = p.clone().sub(eyes).normalize();
        d.y = clamp(d.y, low, high);
        return d.normalize();
    }
    // From the wrist behind this fist to its own shoulder.
    function wristOf(K, n, fist) {
        var d = onChest(K, SIDE[n] * SHOULDER_X, SHOULDER_Y, 0).sub(fist);
        return d.multiplyScalar(1 - PALM / Math.max(PALM, d.length()));
    }

    // From one figure to another, `k` of the way.
    function mixed(a, b, k) {
        ['at', 'hip', 'hold', 'look'].forEach(function (f) { a[f].lerp(b[f], k); });
        ['hips', 'chest', 'club'].forEach(function (f) { a[f].slerp(b[f], k); });
        SIDEs(function (n) {
            ['fist', 'along', 'elbow', 'foot', 'knee'].forEach(function (f) { a[f][n].lerp(b[f][n], k); });
            a.sole[n].slerp(b.sole[n], k);
        });
        if (a.sway) a.sway.multiplyScalar(1 - k);
        a.tuck = (b.tuck || 0) * k;
        if (k > 0.5) { a.up = b.up; a.bang = b.bang; a.glide = b.glide; a.bottle = b.bottle; }
        torso(a);
        return a;
    }

    /* An act's figure, brought within its own arms and legs: the hips come down
       to feet too far off, and hands to shoulders, with the club if they have it. */
    function fitted(K) {
        var leg = (HIP_Y - ANKLE_Y) * 0.998, arm = (UPPER + FORE) * 0.998;
        SIDEs(function (n, s) {
            var d = K.foot[n].clone().sub(V(s * HIP_X, 0, 0).applyQuaternion(K.hips).add(K.hip)), over = d.length() - leg;
            if (over > 0) K.hip.addScaledVector(d.normalize(), over);
        });
        torso(K);
        for (var i = 0; i < 4; i++) SIDEs(function (n) {
            var d = wristOf(K, n, K.fist[n]), over = d.length() - arm;
            if (over <= 0) return;
            d.normalize().multiplyScalar(over);
            var both = K.fist.lead.distanceTo(K.fist.trail) < FIST * 2.2, has = K.fist[n].distanceTo(K.hold) < FIST * 1.2;
            if (has) K.hold.add(d);
            if (both) { K.fist.lead.add(d); K.fist.trail.add(d); } else K.fist[n].add(d);
        });
        return K;
    }

    var TUCK = 0.21;             // how much narrower a tucked shirt's hem is
    // The bones where a figure says.
    /* ACTS.boom taken to pieces, after the pose has put the bones where they
       belong: what goes where from the middle of each (metres a second and
       turns), landing on its own thickness, lying about until BACK and then
       the way it came. The smoke is one of the `effects`, on a bone that is
       no size at all the rest of the time. */
    var BANG = { AT: 1.0, BACK: 1.75, HOME: 2.2 };
    var BITS = null;
    function bits() {
        if (BITS) return BITS;
        var all = BITS = [{ of: ['head'], at: V(0, HEAD_Y, 0), v: [0.25, 5.4, -0.5], turn: [1, 0.2, 0.1], by: 1, r: HEAD_R },
            { of: ['pelvis', 'hem', 'belly', 'chest'], at: V(0, 1.18, 0), v: [0, 1.6, 0.5], turn: [1, 0, 0.2], by: 0.25, r: 0.13 }];
        SIDEs(function (n, s) {
            all.push({ of: [n + 'Upper', n + 'Fore', n + 'Hand'], at: V(s * SHOULDER_X, 1.14, 0), v: [s * 1.5, 3.7 - s * 0.4, -0.5], turn: [0.3, 0, s], by: 1.25, r: 0.06 });
            all.push({ of: [n + 'Thigh', n + 'Shin', n + 'Foot'], at: V(s * 0.09, 0.45, 0), v: [s * 1.1, 2.5 + s * 0.4, s * 0.6], turn: [1, 0, s * 0.4], by: 0.75, r: 0.08 });
        });
        return all;
    }
    function bang(P, K, o) {
        var b = K.bang, t = b ? b.t : -1, puff = 0, fire = 0, at = K.hip.clone();
        if (b && b.swell) {
            // The head goes up like a balloon.
            var neck = onChest(K, 0, NECK_Y, 0), g = 1 + 0.38 * b.swell;
            moved(P, bits()[0].of, about(neck, V(0, 0, 0), new THREE.Quaternion(), g));
        }
        if (b && b.wrong) moved(P, bits()[0].of, about(onChest(K, 0, NECK_Y, 0), V(0, 0, 0), Q(Y, Math.PI * b.wrong), 1));
        if (t >= 0 && t < BANG.HOME) {
            var home = 1 - ease((t - BANG.BACK) / (BANG.HOME - BANG.BACK));
            bits().forEach(function (p) {
                var c = p.at.clone().applyMatrix4(P.bones[B[p.of[0]]].matrix), f = flown(c, b.R(p.v[0], p.v[1], p.v[2]), t, p.r, K, o);
                moved(P, p.of, about(c, f.by.multiplyScalar(home), Q(b.R(p.turn[0], p.turn[1], p.turn[2]).normalize(), Math.PI * 2 * p.by * f.k * home), 1));
            });
            // The club goes highest, end over end, and lies down flat.
            var fly = flown(K.hold, b.R(0.5, 4.9, -0.4), t, 0.05, K, o), a = Math.PI * (0.25 + 2.25 * fly.k), dir = b.R(Math.sin(a), Math.cos(a), 0);
            fly.by.y += Math.max(0, dir.y) * fly.k * o.grip.length();
            K.hold.addScaledVector(fly.by, home);
            K.club.slerp(new THREE.Quaternion().setFromUnitVectors(o.shaft, dir), Math.min(1, t / 0.12) * home);
            fire = t < 0.22 ? Math.sin(Math.PI * Math.min(1, (t + 0.04) / 0.26)) * 1.05 : 0;
            puff = 0.95 * ease((t + 0.03) / 0.16) * (1 - ease((t - 0.30) / 0.55));
            at.y += 0.15 + 0.55 * t;
        } else if (b && b.cough > 0.02) {
            puff = 0.13 * Math.min(1, b.cough); at = b.puff || onChest(K, 0, NECK_Y, 0).add(V(0, 0.10, 0)).add(b.R(0, 0, -0.27 - 0.05 * b.cough));
        }
        setBone(P, 'smoke', at, Q(Y, 2.2 * Math.max(0, t)), V(0, PUFF_Y, 0), null, null, puff);
        setBone(P, 'fire', at, Q(Y, 5 * Math.max(0, t)), V(0, PUFF_Y, 0), null, null, fire);
        return puff > 0 || fire > 0;
    }

    /* How an arrival looks at this point of it (ACTS, `warp`), as far as `w`:
       cut short by a swing, they are simply there. */
    function arrive(P, K, o, busy) {
        var a = o.act, how = a && a.w > 0 && ACTS[a.name] && ACTS[a.name].warp, c = P.cloth, w = how ? ease(a.w) : 0;
        var W = { p: 1, kind: 0, burst: -1, ring: 0, mound: 0, wield: 1, puff: 0 };
        if (how) how(a.t, W, new Actor(K, o));
        var p = mix(1, W.p, w), at = K.at;
        c.warp.value.set(p, p < 1 || W.kind === 4 ? W.kind : 0, W.burst < 1 ? W.burst : -1, P.face ? P.face.red : 0);
        c.hub.value.copy(W.gate || at);
        if (W.drift) c.drift.value.copy(W.drift);
        // A bottle in the hand (`F.bottle`), what comes out of it, and the cork.
        var b = a && a.w > 0.5 && K.bottle, held = b ? Math.max(0.001, b.size) : 0;
        setBone(P, 'bottle', b ? b.at : at, b ? new THREE.Quaternion().setFromUnitVectors(Y, b.up) : Q(Y, 0), V(0, PUFF_Y, 0), null, null, held);
        setBone(P, 'cork', b ? b.cork : at, b ? Q(X, b.spin) : Q(Y, 0), V(0, PUFF_Y, 0), null, null, held);
        c.jet.value.set(0, 0, 0);
        if (b && b.jet) { c.jet.value.copy(b.jet); c.hub.value.copy(b.neck); c.drift.value.copy(b.way); c.lag.value.copy(b.was); }
        P.wield = mix(1, W.wield, w);
        setBone(P, 'ring', W.gate ? W.gate : at, Q(Y, 0), V(0, PUFF_Y, 0), null, null, W.ring * w);
        setBone(P, 'mound', at, Q(Y, 0), V(0, PUFF_Y, 0), null, W.mound * w > 0.01 ? 1 : 0.01, W.mound * w > 0.01 ? 0.6 + 0.4 * W.mound * w : 0);
        if (W.mound * w > 0.01) P.bones[B.mound].matrix.premultiply(new THREE.Matrix4().makeTranslation(0, (W.mound * w - 1) * 0.14, 0));
        // Dust knocked up round the feet.
        if (W.puff * w > 0.01) {
            var flat = W.flat || 1;
            setBone(P, 'smoke', at.clone().add(V(0, W.puffY || 0, 0)), Q(Y, a.t * 2), V(0, PUFF_Y, 0), null, flat, W.puff * w);
        }
        // On a real course the shade is drawn by render-figure.js, which reads this.
        P.mesh.castShadow = P.mesh.userData.shade = p > 0.6;
        busy = busy || b || p < 1 || W.ring * w > 0.01 || W.mound * w > 0.01 || c.warp.value.z >= 0 || W.puff * w > 0.01;
        if (busy && !P.fx) {
            P.fx = new THREE.SkinnedMesh(effects(P.mesh.geometry), P.mat);
            P.fx.bind(P.mesh.skeleton, new THREE.Matrix4());
            P.fx.frustumCulled = false;
            P.root.add(P.fx);
        }
        if (P.fx) P.fx.visible = !!busy;
    }
    // Thrown from `c` at `v`: how far it has got (`by`), and how much of the way (`k`).
    function flown(c, v, t, r, K, o) {
        var floor = (o.level ? o.level(c.x + v.x * 0.7, c.z + v.z * 0.7) : K.at.y) + r, hop = 0.26;
        var land = (v.y + Math.sqrt(v.y * v.y + 19.6 * Math.max(0, c.y - floor))) / 9.8, f = Math.min(t, land + hop);
        var y = t < land ? c.y + v.y * t - 4.9 * t * t : floor + Math.max(0, 4.9 * (t - land) * (land + hop - t));
        return { by: V(v.x * f, y - c.y, v.z * f), k: f / (land + hop) };
    }
    // Turned by `q` and grown by `g` about the point `c`, and moved by `by`.
    function about(c, by, q, g) {
        return new THREE.Matrix4().compose(c.clone().add(by), q, V(g, g, g)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    }
    function moved(P, names, m) { names.forEach(function (n) { P.bones[B[n]].matrix.premultiply(m); }); }

    function rig(P, K) {
        if (K.sway) K.hip.add(K.sway);
        setBone(P, 'pelvis', K.hip, K.hips, V(0, HIP_Y, 0));
        // On all fours a shirt hangs off the hips like a bell, and the camera
        // is behind it: it is drawn in to them, and does not swing.
        P.tuck = K.tuck || 0;
        P.bones[B.hem].matrix.copy(P.bones[B.pelvis].matrix);
        if (P.tuck) P.bones[B.hem].matrix.multiply(new THREE.Matrix4().makeTranslation(0, 0, SEAT_Z * P.tuck)).multiply(new THREE.Matrix4().makeScale(1 - TUCK * P.tuck, 1, 1 - (TUCK + 0.04) * P.tuck));
        P.bones[B.hem].matrixWorldNeedsUpdate = true;
        setBone(P, 'belly', K.pBelly, K.belly, V(0, BELLY_Y, 0));
        setBone(P, 'chest', K.pChest, K.chest, V(0, CHEST_Y, 0));
        P.stretch = 0; P.straight = 1;
        var down = V(0, -1, 0), hang = limb(down, V(0, 0, 1)), stood = limb(down, V(0, 0, -1));
        SIDEs(function (n, s) {
            var fist = K.fist[n], along = K.along[n].normalize(), sh = onChest(K, s * SHOULDER_X, SHOULDER_Y, 0), X0 = s * SHOULDER_X;
            var wr = wristOf(K, n, fist).negate().add(sh);
            var r = reachTo(sh, wr, UPPER, FORE, K.elbow[n]);
            P.stretch = Math.max(P.stretch, r.k);
            P.straight = Math.min(P.straight, sh.distanceTo(wr) / (UPPER + FORE));
            setBone(P, n + 'Upper', sh, limb(r.mid.clone().sub(sh), r.side), V(X0, SHOULDER_Y, 0), hang, r.k);
            setBone(P, n + 'Fore', r.mid, limb(wr.clone().sub(r.mid), r.side), V(X0, SHOULDER_Y - UPPER, 0), hang, r.k);
            // Knuckles away from the body, the grip through the fist.
            var fz = fist.clone().sub(sh); fz.addScaledVector(along, -fz.dot(along)).normalize().negate();
            var qf = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along.clone().cross(fz), along, fz));
            setBone(P, n + 'Hand', fist, qf, V(X0, SHOULDER_Y - UPPER - FORE - PALM, 0));

            var hj = V(s * HIP_X, 0, 0).applyQuaternion(K.hips).add(K.hip), foot = K.foot[n];
            var g = reachTo(hj, foot, HIP_Y - KNEE_Y, KNEE_Y - ANKLE_Y, K.knee[n]);
            P.stretch = Math.max(P.stretch, g.k);
            var kx = s * mix(ANKLE_X, HIP_X, (KNEE_Y - ANKLE_Y) / (HIP_Y - ANKLE_Y));
            setBone(P, n + 'Thigh', hj, limb(g.mid.clone().sub(hj), g.side), V(s * HIP_X, HIP_Y, 0), stood, g.k);
            setBone(P, n + 'Shin', g.mid, limb(foot.clone().sub(g.mid), g.side), V(kx, KNEE_Y, 0), stood, g.k);
            setBone(P, n + 'Foot', foot, K.sole[n], V(s * ANKLE_X, ANKLE_Y, 0));
        });

        var neck = onChest(K, 0, NECK_Y, 0), look = K.look.clone().normalize().negate(), up = K.up || Y;
        var hx = up.clone().cross(look).normalize(), hy = look.clone().cross(hx);
        var qHead = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(hx, hy, look));
        setBone(P, 'head', neck, qHead, V(0, NECK_Y, 0));
        pupils(P, neck, qHead);
    }

    /* The clothes. The owner: "Cloth physics?", then "You can fake it. Make it
       efficient." So nothing is simulated but five weights on springs, one to
       a cloth, each hung at that cloth's hem: what the weight lags by is how
       far the cloth leans off the body, and the vertex shader does the rest
       (`painted`). The weights feel the wind, the swing, and which way is down
       when their wearer is not the right way up. */
    var HANG = [
        { bone: 'pelvis', at: [0, HIP_Y, -0.12], most: 0.085 },
        { bone: 'leadUpper', at: [SHOULDER_X, SHOULDER_Y - 0.17, 0], most: 0.035 },
        { bone: 'trailUpper', at: [-SHOULDER_X, SHOULDER_Y - 0.17, 0], most: 0.035 },
        { bone: 'leadShin', at: [ANKLE_X, ANKLE_Y, 0], most: 0.045 },
        { bone: 'trailShin', at: [-ANKLE_X, ANKLE_Y, 0], most: 0.045 },
        // The ponytail: slower, freer, and heavy enough to hang down whichever way the head is.
        { bone: 'head', at: [0, HEAD_Y - 0.25, 0.20], most: 0.26, spring: 95, drag: 5, blow: 1.1, fall: 20, lie: 0.12 }
    ];
    var SPRING = 240, DRAG = 13, BLOW = 1.5, FALL = 5.5;
    var _hp = null, _hd = null, _hf = null;
    function drape(P, air) {
        if (!_hp) { _hp = V(0, 0, 0); _hd = V(0, 0, 0); _hf = V(0, 0, 0); }
        var dt = clamp(P.t - P.hungAt, 0, 0.05), n = Math.ceil(dt / 0.0085), h = n ? dt / n : 0;
        P.hungAt = P.t;
        P.cloth.time.value = P.t % 628;
        var ax = air ? air.x : 0, az = air ? air.z : 0, gust = 0.75 + 0.35 * Math.sin(P.t * 1.7) + 0.25 * Math.sin(P.t * 4.3 + 1);
        for (var i = 0; i < HANG.length; i++) {
            var H = HANG[i], w = P.hung[i], m = P.bones[B[H.bone]].matrix;
            var spring = H.spring || SPRING, drag = H.drag || DRAG, blow = H.blow || BLOW, fall = H.fall || FALL;
            _hp.set(H.at[0], H.at[1], H.at[2]).applyMatrix4(m);
            _hd.setFromMatrixColumn(m, 1).normalize();                      // up the limb
            // Somewhere else altogether is a new ball, not a gust.
            if (!w.on || w.p.distanceToSquared(_hp) > 0.25) { w.p.copy(_hp); w.v.set(0, 0, 0); w.on = true; }
            for (var j = 0; j < n; j++) {
                _hf.copy(_hp).sub(w.p).multiplyScalar(spring).addScaledVector(w.v, -drag);
                _hf.x += ax * blow * gust + _hd.x * fall;
                _hf.y += (_hd.y - 1) * fall;
                _hf.z += az * blow * gust + _hd.z * fall;
                w.v.addScaledVector(_hf, h);
                w.p.addScaledVector(w.v, h);
            }
            _hf.copy(w.p).sub(_hp);
            var off = _hf.length();
            if (off > H.most) {
                _hf.multiplyScalar(H.most / off);
                w.p.copy(_hp).add(_hf);
            }
            if (H.lie) {
                // The head and the neck are in the way of it: past `lie` of that way it goes no further, nor any shorter.
                _hp.setFromMatrixColumn(m, 2).normalize();
                var into = -_hf.dot(_hp);
                if (into > H.lie) {
                    _hf.addScaledVector(_hp, into - H.lie);
                    _hf.addScaledVector(_hd, _hf.dot(_hd) * (H.lie / into - 1));
                }
            }
            if (!i && P.tuck) _hf.multiplyScalar(1 - 0.9 * P.tuck);
            P.cloth.sway.value[i].set(_hf.x, _hf.y, _hf.z, Math.min(0.010, 0.0012 + 0.10 * Math.min(off, H.most)));
        }
    }

    /* The pupils: a weight on a loose spring in the plane of each eye, dragged
       about by the head and falling to whatever is down for it. */
    /* What is on their mind ("can we sometimes animate the mouth and do some
       eye brows", "part of the current ones, when duffing make him angry").
       `brow` is whether there are any: a face at rest is two eyes and a smile
       and nothing else, and they come out from under the hat for a mood.
       `lift` is how high they are, `tilt` up (1) or down (-1) at the nose,
       `odd` one of them higher. "The eyebrows should refine the googly eyes'
       shape as well": an eye ends where its brow does, at its slant, so there
       is nothing to set for that. `cheek` is how far a smile pushes the bottom
       of it up, `big` is wide-eyed and `iris` the pupil in it. The rest is the
       mouth (`gLips`). */
    var FACES = {
        calm:   { brow: 0, lift: 0.8, tilt: 0, odd: 0, smile: 1, wide: 0.30, open: 0, wave: 0, red: 0, cheek: 0, big: 1, iris: 1 },
        grin:   { brow: 0, lift: 0.8, tilt: 0, odd: 0, smile: 1.3, wide: 0.34, open: 0.18, wave: 0, red: 0, cheek: 0.60, big: 1, iris: 1 },
        happy:  { brow: 1, lift: 0.75, tilt: 0.15, odd: 0, smile: 1.35, wide: 0.36, open: 0.38, wave: 0, red: 0, cheek: 0.75, big: 1, iris: 1 },
        smug:   { brow: 1, lift: -0.30, tilt: -0.10, odd: 0.90, smile: 1.4, wide: 0.29, open: 0, wave: 0, red: 0, cheek: 0, big: 1, iris: 0.95 },
        wow:    { brow: 1, lift: 1.25, tilt: 0.25, odd: 0, smile: 0, wide: 0.13, open: 0.30, wave: 0, red: 0, cheek: 0, big: 1.14, iris: 0.72 },
        ooh:    { brow: 0, lift: 0.8, tilt: 0, odd: 0, smile: 0, wide: 0.11, open: 0.17, wave: 0, red: 0, cheek: 0, big: 1.05, iris: 0.92 },
        effort: { brow: 1, lift: -0.80, tilt: -0.55, odd: 0, smile: -0.4, wide: 0.22, open: 0.10, wave: 0, red: 0.10, cheek: 0, big: 1, iris: 0.9 },
        angry:  { brow: 1, lift: -0.75, tilt: -1, odd: 0, smile: -1.7, wide: 0.27, open: 0, wave: 0, red: 0.45, cheek: 0, big: 1, iris: 0.85 },
        shout:  { brow: 1, lift: -0.70, tilt: -1.15, odd: 0, smile: -1.0, wide: 0.27, open: 0.42, wave: 0, red: 0.60, cheek: 0, big: 1.06, iris: 0.68 },
        sad:    { brow: 1, lift: -0.15, tilt: 1.05, odd: 0, smile: -1.4, wide: 0.22, open: 0, wave: 0, red: 0, cheek: 0, big: 1, iris: 1.05 },
        sleepy: { brow: 1, lift: -1.15, tilt: 0.25, odd: 0, smile: 0.2, wide: 0.13, open: 0.12, wave: 0, red: 0, cheek: 0.55, big: 1, iris: 1 },
        dizzy:  { brow: 1, lift: 0.0, tilt: 0.5, odd: 0.80, smile: 0, wide: 0.28, open: 0, wave: 1, red: 0, cheek: 0, big: 1, iris: 0.75 }
    };
    // `list` is [when, which] in order: the last of them that has come.
    function faceAt(list, t) { for (var i = list.length - 1; i > 0 && t < list[i][0]; i--); return list[i][1]; }
    function feel(P, name, dt) {
        var F = P.face, to = FACES[name], k = 1 - Math.exp(-dt * 13), f;
        if (!F) { F = P.face = {}; k = 1; for (f in to) F[f] = to[f]; }
        // A brow comes out where it is wanted, and does not travel there.
        if (F.brow < 0.05) { F.lift = to.lift; F.tilt = to.tilt; F.odd = to.odd; }
        for (f in to) F[f] += (to[f] - F[f]) * k;
        P.cloth.mouth.value.set(F.smile, F.wide, F.open, F.wave);
        P.cloth.warp.value.w = F.red;
        var r = EYE.r, head = P.bones[B.head].matrix;
        P.cloth.iris.value = F.iris;
        [-1, 1].forEach(function (s) {
            var y = 0.98 + 0.42 * (F.lift + (s > 0 ? F.odd : -0.4 * F.odd)), m = stuck(s * EYE.yaw, EYE.up, 0);
            // As much of the eye as is under it, for as long as it is there.
            P.cloth.lids.value[s > 0 ? 1 : 0].set(mix(1.3, (y - 0.17) / EYE.tall / F.big, F.brow), Math.tan(s * F.tilt * 0.42) / EYE.tall * F.brow, mix(-1.1, -0.15, F.cheek), F.big);
            var z = 0.30 * Math.sqrt(Math.max(0, 1 - y * y)) + 0.14 - 0.20 * ease((y - 0.85) / 0.45), g = Math.max(0.001, F.brow);
            P.bones[s > 0 ? B.browR : B.browL].matrix.copy(head).multiply(m)
                .multiply(new THREE.Matrix4().compose(V(0, y * r, z * r), Q(Z, s * F.tilt * 0.42), V(g, g, g)))
                .multiply(m.clone().invert());
            P.bones[s > 0 ? B.browR : B.browL].matrixWorldNeedsUpdate = true;
        });
    }
    // What is left of an eye `u` across from its middle: the shader's `gLeft`.
    function lidded(u, lid) {
        var c = Math.sqrt(Math.max(0, 1 - u * u)), lo = Math.max(-c, lid.z - 0.45 * u * u);
        return [lo, Math.max(lo, Math.min(c, lid.x + lid.y * u))];
    }
    function pupils(P, neck, qHead) {
        var dt = clamp(P.t - P.seen, 0, 0.1);
        P.seen = P.t;
        P.eyes.forEach(function (e) {
            var m = stuck(e.s * EYE.yaw, EYE.up, 0), c = V(0, 0, 0).setFromMatrixPosition(m);
            var ax = V(0, 0, 0).setFromMatrixColumn(m, 0).applyQuaternion(qHead), ay = V(0, 0, 0).setFromMatrixColumn(m, 1).applyQuaternion(qHead);
            var now = c.clone().sub(V(0, NECK_Y, 0)).applyQuaternion(qHead).add(neck);
            var pull = V(0, -1, 0);
            if (e.was && dt > 0) {
                var vel = now.clone().sub(e.was).multiplyScalar(1 / dt);
                pull.addScaledVector(vel.clone().sub(e.vel).multiplyScalar(1 / dt).clampLength(0, 60), -1 / 9.8);
                e.vel.copy(vel);
            }
            e.was = now;
            var fx = pull.dot(ax) * 130, fy = pull.dot(ay) * 130, n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
            for (var i = 0; i < n; i++) {
                e.vx += (fx - e.vx * 5) * h; e.vy += (fy - e.vy * 5) * h;
                e.x += e.vx * h; e.y += e.vy * h;
                // A loose pupil bounces off the rim rather than leaving the eye.
                var d = Math.sqrt(e.x * e.x + e.y * e.y);
                if (d > 1) {
                    var nx = e.x / d, ny = e.y / d, vn = e.vx * nx + e.vy * ny;
                    e.x = nx; e.y = ny;
                    if (vn > 0) { e.vx -= 1.55 * vn * nx; e.vy -= 1.55 * vn * ny; }
                }
            }
            // Kept in what the brow leaves of the eye, or a frown would hide it.
            var n1 = e.s > 0 ? 1 : 0, x = e.x * EYE.travel, v = lidded(x, P.cloth.lids.value[n1]), half = EYE.pupil * P.cloth.iris.value * 0.62, mid = (v[0] + v[1]) / 2;
            P.cloth.look.value[n1].set(x, clamp(e.y * EYE.travel, Math.min(mid, v[0] + half), Math.max(mid, v[1] - half)));
        });
    }

    /* ── acts ──────────────────────────────────────────────────────────────

       What the golfer does besides playing golf. The owner, 2026-12-22: "Would
       be fun if he also shows more perosnaly. Does something funny sometimes.
       Throws the club when you duff or do a bad swing or something", and "He
       can celebrate of he does a good shot as well. Like a long putt or birde
       or better". bag.js decides which one and when (`react`, `party`).

       An act answers with a whole figure for its own second `t`. `dur` is how
       long it runs, and one with `loop` goes on until it is told to stop. The
       Actor below is where they stand, and a figure standing easy to start
       from. In a body's own frame -z is ahead, y up, +x the lead side. */
    function Actor(K, o) {
        this.K = K; this.o = o;
        this.at = K.at; this.hipY = K.hipY + 0.02;
        this.shaft = o.shaft; this.long = o.grip.length();
        this.v = (o.act && o.act.v) || 0;         // one number for each time it is done, 0 to 1
    }
    // The way from the feet to the camera, as a turn of the body.
    Actor.prototype.camera = function () {
        var g = this.o.glance;
        return g ? Math.atan2(-(g.x - this.at.x), -(g.z - this.at.z)) : Math.PI / 2;
    };
    // A direction as the figure facing the camera has it.
    Actor.prototype.way = function (d) { return d.applyQuaternion(Q(Y, this.camera())).normalize(); };
    // A club with its shaft along `d` (up it, from head to grip).
    Actor.prototype.club = function (d) { return new THREE.Quaternion().setFromUnitVectors(this.shaft, d.clone().normalize()); };
    /* Standing easy, turned `yaw` from facing the ball: hands down, the club
       hanging from the lead one. `c` is { crouch, jump, lean, sway, twist }. */
    Actor.prototype.stood = function (yaw, c) {
        c = c || {};
        var qy = Q(Y, yaw), at = this.at, self = this, jump = c.jump || 0;
        function R(x, y, z) { return V(x, y, z).applyQuaternion(qy); }
        function W(x, y, z) { return R(x, y, z).add(at); }
        var h = this.hipY - at.y - (c.crouch || 0) + jump, F = {
            R: R, W: W, at: at.clone(), hip: W(c.sway || 0, h, 0.03 + (c.crouch || 0) * 0.35),
            hips: Q(Y, yaw).multiply(Q(X, -(c.lean || 0) * 0.5)), chest: Q(Y, yaw + (c.twist || 0)).multiply(Q(X, -(c.lean || 0))),
            hold: null, club: null, look: R(0, -0.08, -1), fist: {}, along: {}, elbow: {}, foot: {}, sole: {}, knee: {}
        };
        SIDEs(function (n, s) {
            F.fist[n] = W(s * 0.27, h - 0.06, -0.05);
            F.along[n] = R(0, 0.35, -1);
            F.elbow[n] = R(s * 0.5, -0.4, 0.8);
            F.foot[n] = W(s * 0.15, ANKLE_Y + jump, -0.01);
            F.sole[n] = Q(Y, yaw).multiply(Q(X, -Math.min(0.7, jump * 3)));
            F.knee[n] = R(s * 0.35, 0, -1);
        });
        torso(F);
        self.carry(F, 'lead', R(-0.62, 0.72, 0.30));
        return F;
    };
    // The club in one hand, its shaft along `d`.
    Actor.prototype.carry = function (F, n, d) {
        F.along[n] = d.clone().normalize();
        F.hold = F.fist[n].clone();
        F.club = this.club(d);
    };
    // …or in both.
    Actor.prototype.both = function (F, hold, d) {
        d = d.clone().normalize();
        F.hold = hold; F.club = this.club(d);
        SIDEs(function (n, s) { F.fist[n] = hold.clone().addScaledVector(d, s * FIST); F.along[n] = d.clone(); });
    };
    // The club stood in the turf by itself, `x` to one side and `z` behind.
    Actor.prototype.plant = function (F, x, z) {
        var p = F.W(x, 0, z), y = this.o.level ? clamp(this.o.level(p.x, p.z) - this.at.y, -0.4, 0.4) : 0;
        F.hold = V(p.x, this.at.y + y + this.long * 0.93, p.z);
        F.club = this.club(F.R(0.06, 1, 0.04));
    };
    // All of it moved by `v`, but for the club if that is standing somewhere.
    Actor.prototype.shifted = function (F, v, all) {
        F.hip.add(v);
        if (all) F.hold.add(v);
        SIDEs(function (n) { F.fist[n].add(v); F.foot[n].add(v); });
        torso(F);
        return F;
    };
    // The whole figure turned by `q` about the point `c`, stiff as a board, and up by `lift`.
    Actor.prototype.spun = function (F, c, q, lift) {
        function turned(v) { v.sub(c).applyQuaternion(q).add(c); v.y += lift || 0; }
        [F.hip, F.hold].forEach(turned);
        [F.hips, F.chest, F.club].forEach(function (g) { g.premultiply(q); });
        F.look.applyQuaternion(q);
        F.up = V(0, 1, 0).applyQuaternion(q);
        SIDEs(function (n) {
            turned(F.fist[n]); turned(F.foot[n]); F.sole[n].premultiply(q);
            [F.along[n], F.elbow[n], F.knee[n]].forEach(function (v) { v.applyQuaternion(q); });
        });
        torso(F);
        return F;
    };
    // Looking at the camera from this figure's own head.
    Actor.prototype.stare = function (F, k, shake) {
        var g = this.o.glance;
        if (!g) return;
        F.look.normalize().lerp(toward(onChest(F, 0, HEAD_Y, 0), g, -0.4, 0.4), k);
        if (shake) F.look.applyAxisAngle(Y, shake);
    };
    // How far through [a, b] the clock is, eased.
    function span(t, a, b) { return ease((t - a) / (b - a)); }
    function wave(t, hz) { return Math.sin(t * hz * Math.PI * 2); }

    /* Where they get down to read a putt, metres from the ball: Z beside the
       line, and along it far enough from the camera (ROOM) to be all in the
       picture, but no further back than BACK nor on than ON. */
    var READ = { Z: 0.46, ROOM: 4.6, BACK: -1.25, ON: 0.35 };
    var FLING = 0.62, LANDS = 1.75;           // the club leaves the hands, and comes down
    var ACTS = {
        /* The club goes down the fairway, end over end. Then the look at
           whoever was swinging it, and a shrug. */
        fling: { dur: 3.7, faces: [[0, 'effort'], [0.40, 'shout'], [1.05, 'angry']], run: function (t, A) {
            var up = span(t, 0.08, 0.42), go = span(t, 0.46, 0.68), shrug = span(t, 1.75, 2.05) * (1 - span(t, 3.2, 3.6));
            var yaw = mix(-1.25, A.camera(), span(t, 1.3, 1.75));
            var F = A.stood(yaw, { lean: mix(mix(0.1, -0.22, up), 0.42, go) * (1 - span(t, 0.9, 1.3)), crouch: (0.06 * up + 0.05 * go) * (1 - span(t, 0.9, 1.3)) });
            // Over the head and through.
            var a = mix(mix(0.6, 2.75, up), 0.95, go), dir = F.R(0, -Math.cos(a), -Math.sin(a));
            var far = 0.53 - 0.08 * up * (1 - go), hold = onChest(F, 0, SHOULDER_Y, 0).addScaledVector(dir, far);
            var wag = mix(mix(0.2, 1.25, up), -0.1, go), shaft = dir.clone().negate().applyAxisAngle(F.R(1, 0, 0), wag);
            var hands = 1 - span(t, FLING + 0.05, FLING + 0.4);
            if (hands > 0) {
                var G = { fist: {}, along: {} };
                A.both(G, hold, shaft);
                SIDEs(function (n) { F.fist[n].lerp(G.fist[n], hands); F.along[n].lerp(G.along[n], hands); });
            }
            F.hold = hold; F.club = A.club(shaft);
            if (t > FLING) {
                // Out of the hands: a throw, seven metres of it, then dead on the grass.
                var T = LANDS - FLING, f = Math.min(t - FLING, T), k = f / T, from = V(0, 1.62, -0.48).applyAxisAngle(Y, -1.25).add(A.at);
                var end = V(7, 0, 0.7).add(A.at);
                end.y = (A.o.level ? A.o.level(end.x, end.z) : A.at.y) + 0.05;
                F.hold = from.lerp(end, k); F.hold.y += 4.9 * f * (T - f);
                var lie = Math.PI * (1 + 3.5 * k);
                F.club = A.club(V(Math.sin(lie), Math.cos(lie), 0.25 * k));
            }
            // Palms up.
            SIDEs(function (n, s) {
                F.fist[n].lerp(F.W(s * 0.42, 1.12 + 0.05 * shrug, -0.24), shrug);
                F.along[n].lerp(F.R(s, 0.1, -0.2), shrug);
                F.elbow[n].lerp(F.R(s * 0.4, -1, 0.3), shrug);
            });
            if (t < 1.3) F.look = F.hold.clone().sub(onChest(F, 0, HEAD_Y, 0)).normalize().lerp(F.R(0, -0.1, -1), 0.4);
            A.stare(F, span(t, 1.35, 1.8), 0.16 * wave(t, 1.3) * shrug);
            return F;
        } },
        /* The turf gets it, three times. */
        slam: { dur: 2.9, faces: [[0, 'angry'], [0.18, 'shout'], [1.45, 'angry']], run: function (t, A) {
            var n = Math.min(3, t / 0.52), beat = n >= 3 ? 0 : Math.pow(Math.sin((n % 1) * Math.PI), 0.7), huff = span(t, 1.65, 2.0);
            var yaw = mix(0.35, A.camera() * 0.8, huff);
            var F = A.stood(yaw, { crouch: 0.10 * (1 - beat) * (1 - huff), lean: mix(mix(0.5, 0.12, beat), 0.06, huff), jump: 0.05 * beat * (1 - huff) });
            if (huff < 1) {
                var a = mix(0.62, 2.5, beat), d = F.R(0, -Math.cos(a), -Math.sin(a)), G = { fist: {}, along: {} };
                var hold = onChest(F, 0, SHOULDER_Y, 0).addScaledVector(d, 0.53);
                // The head just reaches the ground at the bottom of each one.
                var drop = clamp((hold.y - A.at.y - 0.02) / A.long, -0.98, 0.98), flat = Math.sqrt(1 - drop * drop);
                var low = F.R(0, drop, flat), high = F.R(0, -0.2, -1), shaft = low.lerp(high, beat).normalize();
                A.both(G, hold, shaft);
                SIDEs(function (m) { F.fist[m].lerp(G.fist[m], 1 - huff); F.along[m].lerp(G.along[m], 1 - huff); });
                F.hold.lerp(G.hold, 1 - huff); F.club.slerp(G.club, 1 - huff);
                F.look = F.R(0, mix(-0.75, -0.2, beat), -1);
            }
            // Out of breath, and sorry about it.
            F.fist.trail.lerp(F.W(-0.21, 0.98, 0.0), huff); F.elbow.trail.lerp(F.R(-1, 0, 0.35), huff);
            A.stare(F, huff);
            return F;
        } },
        // A hand over the eyes, and a slow shake of the head.
        facepalm: { dur: 3.0, faces: [[0, 'sad']], run: function (t, A) {
            var k = span(t, 0.15, 0.55) * (1 - span(t, 2.3, 2.7)), F = A.stood(A.camera() * 0.75, { lean: 0.26 * k });
            var shake = 0.24 * wave(t, 0.9) * k;
            F.look = F.R(0, -0.62 * k - 0.05, -1).applyAxisAngle(Y, shake);
            var face = onChest(F, 0, NECK_Y, 0).add(V(0, HEAD_Y - NECK_Y + 0.02, 0)).addScaledVector(F.look.clone().normalize(), HEAD_R + 0.035);
            F.fist.trail.lerp(face, k);
            F.along.trail.lerp(F.R(1, 0.2, 0), k); F.elbow.trail.lerp(F.R(-0.6, -1, -0.3), k);
            A.stare(F, span(t, 2.3, 2.6));
            return F;
        } },
        // Up and down on the spot with both fists, and then nothing to see here.
        tantrum: { dur: 3.0, faces: [[0, 'shout'], [1.35, 'angry']], run: function (t, A) {
            var on = span(t, 0.05, 0.25) * (1 - span(t, 1.95, 2.25)), n = t * 3.4, hop = Math.abs(Math.sin(n * Math.PI)) * on, s = (Math.floor(n) % 2 ? 1 : -1);
            var F = A.stood(A.camera() * 0.8 + 0.12 * wave(t, 1.7) * on, { jump: 0.13 * hop, crouch: 0.10 * (on - hop), lean: 0.16 * on, twist: 0.15 * s * hop });
            SIDEs(function (m, sd) {
                var up = 0.5 + 0.5 * Math.cos(n * Math.PI * 2 + (sd > 0 ? 0 : Math.PI));
                F.fist[m].lerp(F.W(sd * 0.30, mix(1.02, 1.62, up), -0.30), on);
                F.elbow[m].lerp(F.R(sd, -0.5, 0.3), on);
                // Knees up, one and then the other.
                F.foot[m].y += 0.16 * hop * (sd === s ? 1 : 0);
            });
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30));
            A.stare(F, 1, 0.20 * wave(t, 3.4) * on);
            return F;
        } },
        // Round and round with the club out, and then the world goes on turning.
        dizzy: { dur: 4.2, faces: [[0, 'wow'], [0.5, 'dizzy']], run: function (t, A) {
            var k = span(t, 0.05, 0.4), go = clamp((t - 0.2) / 1.75, 0, 1), sick = span(t, 1.8, 2.1) * (1 - span(t, 3.6, 4.0)), fade = Math.exp(-Math.max(0, t - 2.1) * 0.8);
            var out = k * (1 - span(t, 1.85, 2.4)), roll = wave(t, 0.75) * sick * fade, pitch = Math.cos(t * 0.75 * Math.PI * 2) * sick * fade;
            var F = A.stood(A.camera() + Math.PI * 6 * go * go * (3 - 2 * go), { sway: 0.13 * roll, lean: 0.10 * sick + 0.16 * pitch, twist: 0.2 * roll, crouch: 0.05 * sick });
            SIDEs(function (n, s) {
                F.fist[n].lerp(F.W(s * 0.66, 1.34, -0.08), out);
                F.fist[n].lerp(F.W(s * 0.48, 1.06 + 0.14 * s * roll, -0.12), sick * 0.9);
                F.elbow[n].lerp(F.R(s * 0.4, -1, 0.2), Math.max(out, sick));
            });
            F.glide = go > 0 && go < 1;
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30).lerp(F.R(-1, 0.08, 0), out));
            F.look = F.R(0.35 * roll, -0.08 + 0.2 * pitch, -1);
            A.stare(F, span(t, 3.4, 3.8));
            return F;
        } },
        /* The rare ones. "He can also do werid stuff if you duff ... like
           falling over. Or exploding etc." Over backwards like a plank, a
           moment to think about it, and up again the same way. */
        topple: { dur: 4.3, faces: [[0, 'wow'], [1.42, 'dizzy'], [3.2, 'sad']], run: function (t, A) {
            var DOWN = 1.42, UP = 2.75, wob = span(t, 0.1, 0.5) * (1 - span(t, 0.8, 1.05)), s = wave(t, 1.5), yaw = mix(A.camera() * 0.7, 2.35, span(t, 0, 0.4));
            yaw = mix(yaw, A.camera(), span(t, 3.25, 3.7));
            var F = A.stood(yaw, { lean: 0.10 * s * wob, sway: 0.04 * wave(t, 1.1) * wob }), end = span(t, 3.3, 3.7);
            SIDEs(function (n, sd) {
                // Windmills, then flat out to the sides, then a shrug.
                var a = t * 13 * sd + (sd > 0 ? 0 : 2), out = span(t, 0.95, 1.3) * (1 - end), sh = onChest(F, sd * SHOULDER_X, SHOULDER_Y, 0);
                F.fist[n].lerp(sh.clone().add(F.R(sd * 0.36, 0.34 * Math.sin(a), 0.34 * Math.cos(a))), wob);
                F.fist[n].lerp(sh.clone().add(F.R(sd * 0.46, 0.10, 0.02)), out);
                F.fist[n].lerp(F.W(sd * 0.42, 1.14, -0.24), end * (1 - span(t, 3.95, 4.25)));
                F.elbow[n].lerp(F.R(sd * 0.3, -1, 0.2), Math.max(wob, end));
            });
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30));
            A.stare(F, Math.max(wob * 0.6, end), 0.12 * wave(t, 1.3) * end);
            // How far over: down on the ground there, with a bounce, and up past straight.
            var back = F.W(0, 0, 1.6), dy = A.o.level ? clamp(A.o.level(back.x, back.z) - A.at.y, -0.5, 0.7) : 0;
            var flat = Math.PI / 2 - Math.atan2(dy, 1.6), fall = clamp((t - 0.9) / (DOWN - 0.9), 0, 1), lie = t - DOWN, up = t - UP, a;
            if (lie < 0) a = flat * Math.pow(fall, 2.3);
            else if (up < 0) a = flat - 0.13 * Math.abs(Math.sin(lie * 9)) * Math.exp(-lie * 5);
            else a = up < 0.42 ? flat * (1 - ease(up / 0.42)) - 0.16 * ease((up - 0.2) / 0.22) : -0.16 * Math.cos((up - 0.42) * 11) * Math.exp(-(up - 0.42) * 4);
            return A.spun(F, F.W(0, 0, mix(0, 0.13, clamp(a / flat, 0, 1))), Q(F.R(1, 0, 0), a), 0);
        } },
        /* Swelling, and shaking, and then all over the place. They come back
           together by themselves (`bang`), with the head on back to front,
           cough, and put it right. */
        boom: { dur: 4.7, faces: [[0, 'angry'], [0.45, 'shout'], [2.2, 'dizzy'], [3.75, 'sad']], run: function (t, A) {
            var hot = clamp((t - 0.15) / (BANG.AT - 0.15), 0, 1), off = t - BANG.AT, on = off < 0 ? hot : 0, buzz = on * on * 0.016;
            var cough = off > 2.3 ? hump(off, 3.05, 0.09) + hump(off, 3.33, 0.08) : 0;
            var F = A.stood(A.camera() * 0.9, { crouch: 0.05 * on + 0.04 * cough, lean: 0.05 * on + 0.30 * cough });
            F.hip.x += buzz * Math.sin(t * 83); F.hip.z += buzz * Math.sin(t * 71);
            torso(F);
            SIDEs(function (n, s) {
                F.fist[n].lerp(F.W(s * 0.36, 1.02 + buzz * Math.sin(t * 77 + s), -0.12), on);
                F.elbow[n].lerp(F.R(s, 0, 0.2), on);
            });
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30));
            A.stare(F, 1);
            F.bang = { t: off, swell: on * on, cough: cough, wrong: span(off, BANG.BACK, BANG.HOME - 0.1) * (1 - span(off, 2.62, 2.82)), R: F.R };
            return F;
        } },
        // Yes. Twice.
        pump: { dur: 2.4, faces: [[0, 'effort'], [0.25, 'happy']], run: function (t, A) {
            var n = t < 0.25 ? 0 : (t - 0.25) / 0.62, b = n >= 2 ? 0 : Math.pow(Math.sin((n % 1) * Math.PI), 2), on = span(t, 0, 0.25) * (1 - span(t, 1.7, 2.1));
            var F = A.stood(A.camera() * 0.85, { crouch: 0.13 * b, lean: 0.20 * b, twist: 0.25 * b });
            F.fist.trail.lerp(F.W(-0.30, mix(1.72, 1.10, b), mix(-0.30, -0.24, b)), on);
            F.along.trail.lerp(F.R(1, 0, 0), on); F.elbow.trail.lerp(F.R(-0.5, -1, 0.5), on);
            A.stare(F, 0.9);
            return F;
        } },
        // Both arms up and off the ground, for as long as anyone is watching.
        dance: { loop: true, faces: [[0, 'happy']], run: function (t, A) {
            var beat = Math.abs(wave(t, 0.95)), side = wave(t, 0.95), F = A.stood(A.camera() + 0.35 * wave(t, 0.475), {
                jump: 0.26 * beat, crouch: 0.10 * (1 - beat), sway: 0.05 * side, twist: 0.18 * side });
            SIDEs(function (n, s) {
                var up = 0.5 + 0.5 * s * side;
                F.fist[n] = F.W(s * (0.34 + 0.06 * up), F.hip.y - F.at.y + mix(0.72, 1.02, up), -0.10);
                F.elbow[n] = F.R(s, -0.3, 0.1);
                F.along[n] = F.R(s * 0.3, 0, -1);
            });
            // The club over the head like a trophy.
            A.carry(F, 'lead', F.R(1, -0.35 + 0.3 * side, 0.1));
            A.stare(F, 1);
            return F;
        } },
        // An eagle is worth a backflip. Then the dance.
        flip: { loop: true, faces: [[0, 'effort'], [1.2, 'happy']], run: function (t, A) {
            if (t > 1.5) return mixed(A.stood(A.camera(), {}), ACTS.dance.run(t - 1.5, A), span(t, 1.5, 1.8));
            var air = clamp((t - 0.45) / 0.75, 0, 1), dip = span(t, 0, 0.35) * (1 - span(t, 0.4, 0.5)) + 0.8 * span(t, 1.15, 1.22) * (1 - span(t, 1.25, 1.5));
            var tuck = Math.sin(air * Math.PI), F = A.stood(A.camera(), { crouch: 0.20 * dip, lean: 0.35 * dip });
            SIDEs(function (n, s) {
                F.fist[n].lerp(F.W(s * 0.30, 1.95, -0.12), Math.max(tuck, 1 - Math.abs(air - 0.02) * 9));
                F.foot[n].lerp(F.W(s * 0.12, 0.42, -0.34), tuck);
            });
            A.carry(F, 'lead', F.R(0.9, 0.35, 0.2));
            // Head over heels about the hips.
            return A.spun(F, F.hip.clone(), Q(F.R(1, 0, 0), Math.PI * 2 * ease(air)), 0.85 * 4 * air * (1 - air));
        } },
        /* The rest of what they do when a ball drops, by what it did for the
           score (the owner: "have some more celebration animations. Make them
           dependent on the score on the hole"; bag.js `ACT.CHEER`). */

        // A birdie. The club is the guitar.
        guitar: { loop: true, faces: [[0, 'effort'], [0.35, 'happy'], [1.6, 'shout'], [2.3, 'happy']], run: function (t, A) {
            var on = span(t, 0.05, 0.35), beat = wave(t, 1.05), hop = Math.abs(beat), kick = hump((t % 3.8) - 1.9, 0, 0.17), strum = wave(t, 3.15);
            var F = A.stood(A.camera() + 0.22 * wave(t, 0.52), { crouch: (0.11 + 0.05 * hop) * on, lean: (-0.20 + 0.10 * beat) * on, sway: 0.05 * wave(t, 0.52), twist: -0.12 * on });
            SIDEs(function (n, s) { F.foot[n].lerp(F.W(s * 0.25, ANKLE_Y, s * -0.06), on); });
            F.foot.lead.lerp(F.W(0.24, 0.52, -0.62), kick); F.sole.lead.multiply(Q(X, 0.9 * kick));
            var neck = F.R(0.80, 0.42, -0.04).normalize(), body = onChest(F, -0.10, 1.06, -0.20);
            F.fist.lead.lerp(body.clone().addScaledVector(neck, 0.60 + 0.03 * wave(t, 1.6)), on);
            F.elbow.lead.lerp(F.R(0.6, -1, 0.1), on);
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30).normalize().lerp(neck, on));
            F.fist.trail.lerp(body.clone().add(F.R(0.02, 0.06 + 0.10 * strum, -0.06)), on);
            F.elbow.trail.lerp(F.R(-1, 0.1, 0.3), on);
            F.look = F.R(0.10 * wave(t, 0.52), -0.12 - 0.42 * Math.max(0, beat) * on, -1);
            A.stare(F, 0.55 - 0.45 * Math.max(0, beat) * on);
            return F;
        } },
        // Another: one finger at the sky, then across, and the hips the other way.
        disco: { loop: true, faces: [[0, 'smug'], [1.2, 'happy']], run: function (t, A) {
            var on = span(t, 0, 0.35), k = 0.5 + 0.5 * clamp(1.7 * wave(t, 0.92), -1, 1), hop = Math.abs(wave(t, 1.84));
            var F = A.stood(A.camera() + 0.12, { crouch: 0.05 * hop + 0.02, sway: mix(-0.075, 0.075, k) * on, twist: mix(0.22, -0.22, k) * on, lean: 0.10 * (1 - k) * on });
            F.fist.trail.lerp(F.W(mix(0.20, -0.44, k), mix(0.84, 1.90, k), mix(-0.34, -0.16, k)), on);
            F.along.trail.lerp(F.R(mix(0.5, -0.4, k), mix(-0.7, 1, k), -0.2), on); F.elbow.trail.lerp(F.R(-1, 0.1, -0.2), on);
            F.fist.lead.lerp(F.W(0.215, 0.985, -0.02), on); F.elbow.lead.lerp(F.R(1, 0, 0.3), on); F.along.lead.lerp(F.R(-0.3, 0.2, -1), on);
            SIDEs(function (n, s) { F.foot[n].lerp(F.W(s * 0.19, ANKLE_Y + 0.05 * hop * (s > 0 ? k : 1 - k), 0), on); });
            A.plant(F, 0.52, 0.10);
            F.look = F.R(mix(0.25, -0.3, k), mix(-0.25, 0.25, k), -1);
            A.stare(F, 0.55);
            return F;
        } },
        // An eagle: over sideways, and back the other way, and there you are.
        wheel: { loop: true, faces: [[0, 'effort'], [0.35, 'wow'], [1.15, 'happy'], [1.65, 'wow'], [2.35, 'happy']], run: function (t, A) {
            if (t > 3.6) return mixed(A.stood(A.camera(), {}), ACTS.dance.run(t - 3.6, A), span(t, 3.6, 3.9));
            var WAY = 1.02, a = clamp((t - 0.35) / 0.80, 0, 1), b = clamp((t - 1.55) / 0.80, 0, 1), u = b > 0 ? b : a, air = Math.sin(u * Math.PI);
            var up = span(t, 0.05, 0.32), dip = hump(t, 0.24, 0.10) + hump(t, 1.24, 0.09) + 0.8 * hump(t, 2.44, 0.10);
            var F = A.stood(A.camera(), { crouch: 0.10 * dip * (1 - Math.min(1, air * 4)) });
            SIDEs(function (n, s) {
                F.fist[n].lerp(F.W(s * mix(0.42, 0.22, Math.min(1, air * 3)), mix(1.78, 1.98, Math.min(1, air * 3)) - 0.10 * dip, -0.06), up);
                F.elbow[n].lerp(F.R(s, -0.1, 0.1), up); F.along[n].lerp(F.R(s, 0, -0.3), up);
                F.foot[n].lerp(F.W(s * 0.46, 0.20, 0), Math.min(1, air * 1.5));
            });
            A.stare(F, 1 - Math.min(1, air * 3));
            A.plant(F, -0.62, 0.22);
            var club = F.hold.clone(), turn = F.club.clone();
            if (u > 0 && u < 1) A.spun(F, F.W(0, 1.02, 0), Q(F.R(0, 0, 1), (b > 0 ? 1 : -1) * Math.PI * 2 * (u + 0.04 * Math.sin(u * Math.PI * 2))), 0.02 * air);
            A.shifted(F, F.R(WAY * (b > 0 ? 1 - b : a), 0, 0));
            F.hold = club; F.club = turn;
            F.glide = t < 2.4;
            return F;
        } },
        // Another: a run at it, and in on the knees.
        slide: { loop: true, faces: [[0, 'effort'], [0.5, 'shout'], [1.3, 'happy']], run: function (t, A) {
            if (t > 2.9) return mixed(A.stood(A.camera(), {}), ACTS.dance.run(t - 2.9, A), span(t, 2.9, 3.2));
            var DOWN = 0.62, go = clamp((t - 0.12) / (DOWN - 0.12), 0, 1), s1 = clamp((t - DOWN) / 0.75, 0, 1), k = span(t, 0.46, 0.64) * (1 - span(t, 2.45, 2.8));
            var off = t < DOWN ? mix(-1.9, -1.15, go * go) : -1.15 * Math.pow(1 - s1, 2.2), run = Math.sin(go * Math.PI * 3) * (1 - k) * (t < DOWN ? 1 : 0), pump = Math.max(0, wave(t - DOWN, 1.5)) * k;
            var F = A.stood(A.camera(), { lean: mix(0.22 * go * (t < DOWN ? 1 : 0), -0.42 + 0.20 * pump, k), jump: 0.10 * hump(t, 0.50, 0.08) });
            var h = F.hip.y - F.at.y;
            F.hip.lerp(F.W(0, 0.47, 0.12), k);
            SIDEs(function (n, s) {
                F.foot[n].lerp(F.W(s * 0.13, ANKLE_Y + 0.10 * Math.max(0, s * run), -0.34 * s * run), 1 - k);
                F.foot[n].lerp(F.W(s * 0.14, 0.085, 0.50), k);
                F.sole[n].slerp(Q(Y, A.camera()).multiply(Q(X, -2.3)), k);
                F.knee[n].lerp(F.R(s * 0.30, -1, -0.8), k);
                F.fist[n].lerp(F.W(s * 0.27, 1.12 - 0.05 * s * run, -0.22 + 0.22 * s * run), (1 - k) * (t < DOWN ? 1 : 0));
                F.fist[n].lerp(F.W(s * mix(0.40, 0.30, pump), mix(1.52, 1.18, pump), -0.12), k);
                F.elbow[n].lerp(F.R(s, -0.7, 0.2), k); F.along[n].lerp(F.R(s, 0.1, 0), k);
            });
            F.look = F.R(0, 0.22, -1); A.stare(F, 0.5);
            A.plant(F, 0.60, 0.15);
            F.glide = t < 2.8;
            return A.shifted(F, F.R(0, 0, -off));
        }, warp: function (t, W) { W.burst = t - 0.62; } },
        /* An ace, some of the time: a bottle from nowhere, a good shake, and
           over everything, then what is left of it ("one champagne spray that
           has a chance of playing if you get an ace"). */
        champagne: { loop: true, faces: [[0, 'smug'], [0.35, 'effort'], [1.05, 'happy'], [2.2, 'shout'], [2.7, 'happy'], [4.0, 'ooh'], [5.0, 'grin'], [5.4, 'happy']], run: function (t, A) {
            var POP = 1.05, late = t > 5.2 ? (t - 5.2) % 4 : -1;
            function pour(u) {       // which way the bottle is pointing: from side to side, and up
                var w = Math.sin((u - POP) * 3.4);
                return A.way(V(0.62 * w, 1, -0.50 + 0.22 * Math.cos((u - POP) * 2.1)));
            }
            var STOP = 3.75, here = span(t, 0.10, 0.30), shake = span(t, 0.28, 0.40) * (1 - span(t, 0.92, POP)), spray = span(t, POP - 0.03, POP + 0.05) * (1 - span(t, STOP - 0.1, STOP + 0.1)), drink = span(t, 3.85, 4.15) * (1 - span(t, 4.95, 5.25)), high = span(t, 5.2, 5.5);
            if (late >= 0) spray = Math.max(spray, 0.55 * span(late, 0.8, 0.9) * (1 - span(late, 2.4, 2.9)));
            var beat = Math.abs(wave(t, 1.1)), F = A.stood(A.camera(), {
                crouch: 0.05 * beat * (1 - drink) + 0.05 * shake, lean: 0.10 * shake - 0.16 * drink - 0.10 * spray * (1 - high), sway: 0.05 * Math.sin((t - POP) * 3.4) * spray,
                jump: 0.16 * high * Math.max(0, wave(t, 1.1)) });
            var up = F.R(0, 1, 0.05).lerp(pour(t), Math.max(spray, high)).normalize(), fist = F.W(-0.04, 1.14 + 0.13 * wave(t, 5.2) * shake, -0.36);
            fist.lerp(F.W(0.02, 1.32, -0.34), spray * (1 - high));
            fist.lerp(onChest(F, -0.30, 1.80, -0.12), high);
            // Bottoms up: the neck of it at the mouth.
            var lips = onChest(F, 0, HEAD_Y - 0.075, -0.20), down = F.R(-0.25, -0.62, 0.74).normalize();
            up.lerp(down, drink).normalize();
            fist.lerp(lips.clone().addScaledVector(down, -0.12), drink);
            F.fist.trail.lerp(fist, here); F.along.trail.lerp(up, here); F.elbow.trail.lerp(F.R(-1, -0.6, 0.2), here);
            var base = F.fist.trail.clone().addScaledVector(up, -0.17), two = here * (1 - high) * (1 - drink);
            F.fist.lead.lerp(base.add(F.R(0.03, 0, 0)), two); F.along.lead.lerp(up, two); F.elbow.lead.lerp(F.R(1, -0.6, 0.2), two);
            F.fist.lead.lerp(F.W(0.36, F.hip.y - F.at.y + 0.95, -0.10), high); F.along.lead.lerp(F.R(1, 0, 0), high);
            F.fist.lead.lerp(F.W(0.215, 0.985, -0.02), drink); F.elbow.lead.lerp(F.R(1, 0, 0.3), Math.max(drink, high));
            A.plant(F, 0.60, 0.16);
            F.look = F.R(0, 0.14, -1); A.stare(F, 0.75);
            F.look.lerp(F.R(0, 0.50, -1), drink);
            // The cork, off out of the picture.
            var gone = t - POP, way = pour(POP), cork = F.fist.trail.clone().addScaledVector(up, 0.112);
            if (gone > 0) cork = F.W(0.02, 1.42, -0.36).addScaledVector(way, 9 * gone).add(V(0, -4.9 * gone * gone, 0));
            if (cork.y < A.at.y - 3) cork.y = A.at.y - 3;
            F.bottle = { at: F.fist.trail.clone(), up: up, size: 1.25 * here, cork: cork, spin: 18 * Math.max(0, gone), jet: null };
            // What is coming out: once at length, and then a little now and again.
            var from = t - POP, since = t - STOP, first = since < AIRBORNE, aim = first ? pour(t) : up;
            if (!first) { from = late - 0.8; since = late - 2.4; }
            if (from > 0 && since < AIRBORNE && (first || late >= 0)) {
                F.bottle.jet = V(from, Math.max(0, since), first ? 1 : 0.55);
                F.bottle.way = aim.clone(); F.bottle.was = pour(t - AIRBORNE);
                F.bottle.neck = (first && since > 0 ? F.W(0.02, 1.32, -0.34) : F.fist.trail).clone().addScaledVector(aim, 0.14);
            }
            return F;
        } },
        // Par. A touch of the cap.
        salute: { loop: true, faces: [[0, 'smug'], [1.5, 'grin'], [2.6, 'calm']], run: function (t, A) {
            var k = span(t, 0.12, 0.40) * (1 - span(t, 1.15, 1.5)), nod = hump(t, 0.72, 0.16), F = A.stood(A.camera(), { lean: 0.10 * nod, sway: 0.015 * wave(t, 0.25), twist: -0.10 * k });
            F.fist.trail.lerp(onChest(F, -0.135, HEAD_Y + 0.085 - 0.02 * nod, -0.185), k); F.along.trail.lerp(F.R(1, 0.35, -0.3), k); F.elbow.trail.lerp(F.R(-1, -0.2, -0.1), k);
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30));
            A.stare(F, 1); F.look.y -= 0.30 * nod;
            return F;
        } },
        // One over. Well.
        shrug: { loop: true, faces: [[0, 'sad'], [3.0, 'smug']], run: function (t, A) {
            var k = span(t, 0.10, 0.42) * (1 - span(t, 1.35, 1.75)), after = span(t, 1.6, 2.0), sigh = hump(t, 1.62, 0.22);
            var F = A.stood(A.camera(), { lean: 0.09 * sigh, crouch: 0.02 * sigh, sway: 0.02 * wave(t, 0.22) });
            SIDEs(function (n, s) {
                F.fist[n].lerp(F.W(s * 0.43, 1.15 + 0.03 * wave(t, 1.2), -0.24), k); F.along[n].lerp(F.R(s, 0.1, -0.2), k); F.elbow[n].lerp(F.R(s * 0.4, -1, 0.3), k);
            });
            F.fist.trail.lerp(F.W(-0.215, 0.985, -0.02), after); F.elbow.trail.lerp(F.R(-1, 0, 0.3), after); F.along.trail.lerp(F.R(0.3, 0.2, -1), after);
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30).lerp(F.R(-0.95, 0.34, 0.05), k));
            A.stare(F, 1, 0.22 * wave(t, 1.25) * k); F.look.y -= 0.25 * sigh;
            return F;
        } },
        // Two over, and more. It was the ground's fault.
        slump: { loop: true, faces: [[0, 'sad'], [1.25, 'angry'], [1.55, 'shout'], [2.1, 'angry']], run: function (t, A) {
            var low = span(t, 0.05, 0.55) * (1 - span(t, 1.10, 1.35)), back = hump(t, 1.42, 0.13), kick = span(t, 1.46, 1.60) * (1 - span(t, 1.68, 2.0)), after = span(t, 2.0, 2.35);
            var F = A.stood(A.camera() + 0.35 * (span(t, 1.05, 1.35) - after), { lean: 0.62 * low - 0.12 * kick, crouch: 0.05 * low, twist: 0.25 * kick });
            SIDEs(function (n, s) { F.fist[n].lerp(F.W(s * 0.17, 0.62 + 0.02 * wave(t, 0.8), -0.40), low); F.elbow[n].lerp(F.R(s, 0.2, 0.3), low); });
            F.foot.trail.lerp(F.W(-0.15, 0.22, 0.34), back); F.foot.trail.lerp(F.W(-0.10, 0.30, -0.52), kick); F.sole.trail.multiply(Q(X, 0.5 * kick - 0.7 * back));
            F.fist.trail.lerp(F.W(-0.215, 0.985, -0.02), after); F.elbow.trail.lerp(F.R(-1, 0, 0.3), after); F.along.trail.lerp(F.R(0.3, 0.2, -1), after);
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30).lerp(F.R(0.1, 0.95, 0.1), low));
            F.look = F.R(0, -0.95 * low - 0.45 * kick - 0.02, -1); A.stare(F, 1 - Math.max(low, kick));
            if (after > 0.9) F.look.applyAxisAngle(Y, 0.14 * wave(t, 0.7));
            return F;
        }, warp: function (t, W) { W.burst = t - 1.55; } },
        // Oh, hello.
        hello: { dur: 2.6, faces: [[0, 'grin'], [0.45, 'happy'], [0.85, 'grin'], [1.15, 'happy'], [1.7, 'grin']], run: function (t, A) {
            var F = A.stood(A.camera() * 0.55, {}), k = span(t, 0.1, 0.4) * (1 - span(t, 2.1, 2.5));
            F.fist.trail.lerp(F.W(-0.45 + 0.09 * wave(t, 1.8), 1.84, -0.20), k);
            F.along.trail.lerp(F.R(0.2 * wave(t, 1.8), 1, 0), k); F.elbow.trail.lerp(F.R(-1, -0.8, 0.1), k);
            A.stare(F, 1);
            return F;
        } },
        // The club round once like a baton, and a look to see who saw.
        twirl: { dur: 2.7, faces: [[0, 'ooh'], [1.55, 'smug']], run: function (t, A) {
            var F = A.stood(A.camera() * 0.5, {}), k = span(t, 0, 0.35), sp = span(t, 0.35, 1.55), a = sp * Math.PI * 4;
            F.fist.lead.lerp(F.W(0.26, 1.22, -0.42), k);
            F.elbow.lead.lerp(F.R(0.5, -1, 0.2), k);
            var d = F.R(-0.55, 0.75, 0.30).lerp(F.R(Math.sin(a), Math.cos(a), 0.12), k);
            A.carry(F, 'lead', d);
            F.look = F.fist.lead.clone().sub(onChest(F, 0, HEAD_Y, 0)).normalize();
            A.stare(F, span(t, 1.5, 1.85));
            return F;
        } },
        // Settling in over the ball, rather too much.
        wiggle: { dur: 2.2, faces: [[0, 'smug']], run: function (t, A) {
            var K = A.K, k = span(t, 0.1, 0.4) * (1 - span(t, 1.7, 2.1)), w = wave(t, 1.7) * k, F = {};
            ['at', 'hip', 'hold', 'look', 'hips', 'chest', 'club'].forEach(function (f) { F[f] = K[f].clone(); });
            ['fist', 'along', 'elbow', 'foot', 'sole', 'knee'].forEach(function (f) { F[f] = { lead: K[f].lead.clone(), trail: K[f].trail.clone() }; });
            F.hip.add(V(0.03 * w, -0.02 * k, 0.03 * k + 0.06 * w));
            F.hips.premultiply(Q(Y, 0.45 * w)).multiply(Q(Z, 0.16 * w));
            torso(F);
            return F;
        } },
        /* "Do more fun animations" (the owner, 2026-12-25): fifteen more, for the
           wait, a bad one, a good one and a ball holed. */

        /* Leaning on the club as if there were nothing to it, one foot over
           the other. The club has other ideas. */
        lean: { dur: 4.7, faces: [[0, 'smug'], [2.12, 'wow'], [3.05, 'ooh'], [3.6, 'grin']], run: function (t, A) {
            var on = span(t, 0.1, 0.6) * (1 - span(t, 4.1, 4.6)), slip = span(t, 2.10, 2.34) * (1 - span(t, 2.70, 3.15)), cool = on * (1 - span(t, 2.05, 2.2)), after = span(t, 3.2, 3.5) * on;
            var F = A.stood(A.camera() * 0.9, { crouch: 0.10 * slip, twist: 0.10 * cool }), l = A.long;
            // Over towards the club, a little, and then all at once.
            A.spun(F, F.W(0.12, 0, 0), Q(F.R(0, 0, 1), -0.11 * cool - 0.50 * slip), 0);
            F.foot.lead.lerp(F.W(0.17, ANKLE_Y, -0.02), on);
            F.foot.trail.lerp(F.W(0.32, ANKLE_Y + 0.03, -0.13), cool); F.sole.trail.multiply(Q(X, -0.7 * cool));
            F.foot.trail.lerp(F.W(-0.34, 0.42, 0.10), slip);
            var head = F.W(mix(0.66, 1.42, slip), 0.03, -0.10), up = F.R(-0.20, 1, 0.02).lerp(F.R(-0.86, 0.50, 0.02), slip).normalize();
            var d = F.R(-0.62, 0.72, 0.30).normalize().lerp(up, on).normalize(), grip = F.fist.lead.clone().lerp(head.addScaledVector(up, l * 0.98), on);
            F.fist.lead.copy(grip); F.elbow.lead.lerp(F.R(0.8, -0.6, 0.3), on);
            A.carry(F, 'lead', d);
            // The other hand on the hip, then after anything there is to hold on to.
            F.fist.trail.lerp(F.W(-0.215, 0.985, -0.02), Math.max(cool, after)); F.elbow.trail.lerp(F.R(-1, 0, 0.3), Math.max(cool, after));
            F.fist.trail.lerp(onChest(F, -0.52, SHOULDER_Y + 0.12 + 0.16 * wave(t, 3.2), -0.10 + 0.16 * Math.cos(t * 20)), slip);
            A.stare(F, 1 - slip);
            return F;
        } },
        // The club stood on its end on one fist, for as long as that lasts.
        balance: { dur: 4.9, faces: [[0, 'ooh'], [2.5, 'wow'], [3.6, 'happy'], [4.3, 'grin']], run: function (t, A) {
            var on = span(t, 0.1, 0.7), over = span(t, 3.05, 3.50), hold = on * (1 - over), g = 0.35 + span(t, 1.2, 3.0);
            var wx = (0.09 * wave(t, 0.62) + 0.04 * wave(t, 1.37)) * g * hold, wz = 0.07 * Math.sin(t * 5.1 + 1) * g * hold;
            // They go after it, a step this way and a step that.
            var F = A.stood(A.camera() * 0.8, { sway: 1.3 * wx, crouch: 0.07 * hold + 0.05 * g * hold * Math.abs(wave(t, 0.62)), lean: -0.10 * hold });
            SIDEs(function (n, s) { F.foot[n].add(F.R(0.9 * wx + s * 0.05 * hold, 0, 0.6 * wz)); });
            F.fist.lead.lerp(F.W(0.14 + 1.5 * wx, 1.16, -0.40 + wz), hold); F.elbow.lead.lerp(F.R(0.7, -1, 0.2), hold);
            F.fist.trail.lerp(F.W(-0.50, 1.22 - 1.5 * wx, -0.14), hold); F.elbow.trail.lerp(F.R(-0.6, -1, 0.2), hold); F.along.trail.lerp(F.R(-1, 0.1, 0), hold);
            var up = F.R(-3.0 * wx, -1, -2.2 * wz).normalize(), rest = F.R(-0.62, 0.72, 0.30).normalize();
            // End over end on its way up, and on its way down.
            function flip(k) { return rest.clone().applyAxisAngle(F.R(0, 0, 1), k * 2.45).lerp(up, ease(k * 3 - 2)).normalize(); }
            A.carry(F, 'lead', flip(over > 0 ? 1 - over : on));
            F.hold.y += 0.12 * hold;
            F.look = onChest(F, 0.10, HEAD_Y, -0.30).add(V(0, 0.42, 0)).sub(onChest(F, 0, HEAD_Y, 0)).normalize().lerp(F.R(0, -0.08, -1), 1 - hold);
            A.stare(F, span(t, 3.5, 3.9));
            return F;
        } },
        // Both hands on the end of the club and the chin on them, and off they go.
        nap: { dur: 6.6, faces: [[0, 'calm'], [0.9, 'sleepy'], [4.55, 'wow'], [5.5, 'ooh'], [6.0, 'grin']], run: function (t, A) {
            var on = span(t, 0.1, 0.7) * (1 - span(t, 5.7, 6.3)), deep = clamp((t - 0.9) / 3.5, 0, 1) * (t < 4.5 ? 1 : 0), jolt = hump(t, 4.62, 0.12), awake = span(t, 4.5, 4.62), snore = wave(t, 0.42);
            var tip = 0.34 * deep * deep * deep * (1 - span(t, 4.38, 4.5)), F = A.stood(A.camera() * 0.8, { lean: (0.20 + 0.10 * deep + 0.03 * snore * deep) * on * (1 - 0.9 * awake), crouch: (0.06 + 0.07 * deep) * on * (1 - awake), jump: 0.13 * jolt });
            A.spun(F, F.W(0, 0, 0), Q(F.R(0, 0, 1), tip), 0);
            var up = F.R(-0.02 - 0.9 * tip, 1, 0.10).normalize(), foot = F.W(0.02, 0.03, -0.50), G = { fist: {}, along: {} };
            A.both(G, foot.addScaledVector(up, A.long * 0.96), up);
            SIDEs(function (n, s) {
                F.fist[n].lerp(G.fist[n], on); F.along[n].lerp(G.along[n], on); F.elbow[n].lerp(F.R(s, -0.5, 0.2), on);
            });
            F.hold.lerp(G.hold, on); F.club.slerp(G.club, on);
            F.look = F.R(0.35 * tip, -0.12 - (0.44 + 0.07 * snore) * on * ease((t - 0.7) / 0.8) * (1 - awake), -1);
            // Who? What? Oh.
            F.look.applyAxisAngle(Y, 0.75 * (hump(t, 4.95, 0.16) - hump(t, 5.35, 0.16)));
            A.stare(F, span(t, 5.5, 5.8));
            return F;
        } },
        // Loosening up, to one side and the other, and one stretch too many.
        limber: { dur: 5.9, faces: [[0, 'calm'], [0.4, 'effort'], [3.55, 'wow'], [3.95, 'sad'], [5.2, 'grin']], run: function (t, A) {
            var on = span(t, 0.1, 0.5) * (1 - span(t, 3.75, 4.1)), side = 0.42 * Math.sin((clamp(t, 0.5, 2.6) - 0.5) / 2.1 * Math.PI * 2) * on;
            var down = span(t, 2.75, 3.3) * (1 - 0.55 * span(t, 3.95, 4.45) - 0.45 * span(t, 4.6, 5.1)), ow = span(t, 3.75, 4.1) * (1 - span(t, 5.0, 5.4)), crick = hump(t, 3.62, 0.06);
            var F = A.stood(A.camera() * 0.85, { lean: 1.25 * down - 0.08 * crick, crouch: 0.10 * down, sway: -0.16 * side, twist: 0.12 * side });
            F.chest.premultiply(Q(F.R(0, 0, 1), side)); F.hips.premultiply(Q(F.R(0, 0, 1), side * 0.25));
            torso(F);
            SIDEs(function (n, s) {
                F.foot[n].lerp(F.W(s * 0.21, ANKLE_Y, -0.01), Math.max(on, ow));
                F.fist[n].lerp(onChest(F, s * 0.30, SHOULDER_Y + 0.44, -0.08).lerp(F.W(s * 0.24, 0.40 + 0.05 * hump(t, 3.45, 0.08), -0.50), down), on);
                F.along[n].lerp(F.R(1, 0, 0), on); F.elbow[n].lerp(F.R(s, 0, 0.2), on);
            });
            // The club across, from hand to hand.
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30).normalize().lerp(F.fist.trail.clone().sub(F.fist.lead).normalize(), on));
            F.hold.lerp(F.fist.trail, on);
            F.fist.trail.lerp(onChest(F, -0.07, 1.06, 0.20), ow); F.elbow.trail.lerp(F.R(-1, 0.1, 0.3), ow); F.along.trail.lerp(F.R(1, 0, 0), ow);
            F.look.copy(F.R(0.6 * side, -0.05 - 0.7 * down * (1 - ow), -1));
            A.stare(F, Math.max(ow, span(t, 4.9, 5.2)), 0.10 * wave(t, 1.6) * ow);
            return F;
        } },
        // Two fists for a pair of field glasses: the flag, and then you.
        scout: { dur: 4.4, faces: [[0, 'calm'], [0.4, 'ooh'], [2.55, 'wow'], [3.6, 'grin']], run: function (t, A) {
            var on = span(t, 0.15, 0.5) * (1 - span(t, 3.5, 3.85)), yaw = mix(-Math.PI / 2 * span(t, 0, 0.4), A.camera(), span(t, 2.15, 2.6)), peer = hump(t, 1.5, 0.45);
            var F = A.stood(yaw, { lean: 0.10 * on + 0.22 * peer + 0.14 * hump(t, 3.0, 0.25), jump: 0 });
            F.look = F.R(0.28 * wave(t, 0.55) * (1 - span(t, 1.9, 2.1)), -0.04, -1);
            A.stare(F, span(t, 2.3, 2.6));
            var face = onChest(F, 0, NECK_Y, 0).add(V(0, HEAD_Y - NECK_Y + 0.005, 0)), to = F.look.clone().normalize(), across = to.clone().cross(Y).normalize();
            SIDEs(function (n, s) {
                F.fist[n].lerp(face.clone().addScaledVector(to, HEAD_R + 0.055).addScaledVector(across, s * 0.072), on);
                F.along[n].lerp(to.clone(), on); F.elbow[n].lerp(F.R(s, -0.75, -0.2), on);
            });
            A.plant(F, 0.55, 0.12);
            var in1 = 1 - span(t, 0, 0.25) * (1 - span(t, 4.0, 4.3)), G = { fist: { lead: F.fist.lead }, along: {} };
            if (in1 > 0) { A.carry(G, 'lead', F.R(-0.62, 0.72, 0.30)); F.hold.lerp(G.hold, in1); F.club.slerp(G.club, in1); }
            return F;
        } },
        // Over the knee with it. It does not break, and the knee remembers.
        knee: { dur: 4.4, faces: [[0, 'angry'], [0.35, 'effort'], [0.98, 'wow'], [1.35, 'shout'], [3.3, 'sad']], run: function (t, A) {
            var HIT = 0.98, grab = span(t, 0.05, 0.35), high = span(t, 0.30, 0.70) * (1 - span(t, 0.84, HIT)), up = span(t, 0.70, HIT) * (1 - span(t, 3.15, 3.5)), ow = span(t, HIT + 0.10, HIT + 0.40) * (1 - span(t, 3.1, 3.4));
            var both = grab * (1 - span(t, HIT + 0.06, HIT + 0.3)), hop = ow * Math.abs(wave(t - HIT - 0.4, 1.35)), ring = Math.exp(-Math.max(0, t - HIT) * 9) * (t > HIT ? 1 : 0);
            var F = A.stood(A.camera() * 0.8 + 0.55 * wave(t - HIT, 0.36) * ow, { lean: 0.12 * up + 0.24 * ow - 0.10 * high, jump: 0.12 * hop, crouch: 0.05 * ow * (1 - hop), sway: -0.06 * up });
            var h = F.hip.y - F.at.y, knee = F.W(0.10, h - 0.02 + 0.05 * ow, -0.40);
            F.foot.lead.lerp(F.W(0.10, h - 0.42, mix(-0.32, -0.20, ow)), up); F.knee.lead.lerp(F.R(0.15, 0.6, -1), up);
            F.foot.trail.lerp(F.W(-0.07, F.foot.trail.y - F.at.y, 0), up);
            var bar = onChest(F, 0.05, 1.12, -0.36).lerp(F.W(0.05, 1.78, -0.28), high).lerp(knee.clone().add(V(0, 0.11 + 0.10 * ring * Math.abs(Math.sin((t - HIT) * 30)), 0)), up * (1 - high));
            SIDEs(function (n, s) {
                F.fist[n].lerp(bar.clone().add(F.R(s * 0.27, 0, 0)), both); F.along[n].lerp(F.R(1, 0, 0), both); F.elbow[n].lerp(F.R(s, -0.1, 0.4), both);
            });
            // One hand for the knee, and the club still whole in the other.
            F.fist.lead.lerp(knee.clone().add(F.R(0.03, 0.02, -0.08)), ow); F.along.lead.lerp(F.R(1, 0, 0), ow); F.elbow.lead.lerp(F.R(1, -0.3, 0.2), ow);
            F.fist.trail.lerp(F.W(-0.50, 1.22 + 0.10 * hop, -0.10), ow); F.elbow.trail.lerp(F.R(-0.6, -1, 0.2), ow);
            var k = Math.max(both, ow), d = F.R(-1, 0.03, 0).lerp(F.R(0.25, 0.95, 0.1), ow).normalize();
            A.carry(F, 'trail', d);
            var idle = { fist: { lead: F.fist.lead }, along: {} };
            if (k < 1) { A.carry(idle, 'lead', F.R(-0.62, 0.72, 0.30)); F.hold.lerp(idle.hold, 1 - k); F.club.slerp(idle.club, 1 - k); }
            F.look = knee.clone().sub(onChest(F, 0, HEAD_Y, 0)).normalize().lerp(F.R(0, 0.25, -1), Math.max(ow * 0.8, 1 - up)).normalize();
            A.stare(F, span(t, 3.2, 3.5));
            F.glide = ow > 0.05;
            return F;
        } },
        // Down on the knees with both arms to the sky. Why?
        why: { dur: 4.4, faces: [[0, 'sad'], [0.55, 'shout'], [2.45, 'sad']], run: function (t, A) {
            var k = span(t, 0.12, 0.55) * (1 - span(t, 3.55, 4.05)), up = span(t, 0.50, 0.85) * (1 - span(t, 2.25, 2.65)), low = span(t, 2.35, 2.8) * (1 - span(t, 3.4, 3.8)), shake = wave(t, 3.1) * up;
            var F = A.stood(A.camera() * 0.75, { lean: -0.36 * up + 0.42 * low, twist: 0.05 * shake }), h;
            F.hip.lerp(F.W(0, 0.47 - 0.10 * low, 0.12 + 0.10 * low), k);
            torso(F);
            h = F.hip.y - F.at.y;
            SIDEs(function (n, s) {
                F.foot[n].lerp(F.W(s * 0.14, 0.085, 0.50), k); F.sole[n].slerp(Q(Y, A.camera() * 0.75).multiply(Q(X, -2.3)), k); F.knee[n].lerp(F.R(s * 0.30, -1, -0.8), k);
                F.fist[n].lerp(F.W(s * 0.24, h - 0.02, -0.26), k);
                F.fist[n].lerp(onChest(F, s * 0.36, SHOULDER_Y + 0.40 + 0.03 * shake, -0.14), up);
                F.elbow[n].lerp(F.R(s, -0.6, 0.3), Math.max(up, k)); F.along[n].lerp(F.R(s, 0.2, 0), up);
            });
            A.plant(F, 0.58, 0.12);
            var G = { fist: { lead: F.fist.lead }, along: {} }, ends = 1 - span(t, 0, 0.3) * (1 - span(t, 3.95, 4.3));
            if (ends > 0) { A.carry(G, 'lead', F.R(-0.62, 0.72, 0.30)); F.hold.lerp(G.hold, ends); F.club.slerp(G.club, ends); }
            F.look = F.R(0, 0.75 * up - 0.75 * low - 0.05, -1);
            A.stare(F, (1 - up) * (1 - low));
            F.glide = k > 0.05;
            return F;
        } },
        // Thank you, thank you. One arm across, the club out wide.
        bow: { dur: 3.3, faces: [[0, 'smug'], [1.9, 'happy']], run: function (t, A) {
            var on = span(t, 0.1, 0.5) * (1 - span(t, 2.5, 3.0)), dip = span(t, 0.55, 1.05) * (1 - span(t, 1.55, 2.0));
            var F = A.stood(A.camera(), { lean: 0.95 * dip, crouch: 0.07 * dip });
            F.foot.trail.lerp(F.W(-0.13, ANKLE_Y, 0.24), on);
            F.fist.trail.lerp(onChest(F, 0.05, 1.10, -0.21), on); F.along.trail.lerp(F.R(0, 1, 0), on); F.elbow.trail.lerp(F.R(-1, -0.2, 0.1), on);
            F.fist.lead.lerp(onChest(F, 0.62, 1.38, 0.10), on); F.elbow.lead.lerp(F.R(0.4, -1, 0.3), on);
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30).normalize().lerp(F.R(-0.86, -0.10 - 0.3 * dip, 0.1), on));
            F.look = F.R(0, -0.85 * dip - 0.05, -1);
            A.stare(F, 1 - dip);
            return F;
        } },
        // The club to the shoulder, one shot at the flag, and the smoke blown off the end.
        gunslinger: { dur: 4.2, faces: [[0, 'smug'], [0.88, 'effort'], [1.1, 'smug'], [2.0, 'ooh'], [2.9, 'smug']], run: function (t, A) {
            var SHOT = 0.88, aim = span(t, 0.15, 0.55) * (1 - span(t, 1.30, 1.75)), kick = t > SHOT ? Math.exp(-(t - SHOT) * 7) * Math.min(1, (t - SHOT) * 30) : 0, blow = span(t, 1.45, 1.85) * (1 - span(t, 3.1, 3.6));
            var F = A.stood(mix(-Math.PI / 2 * span(t, 0, 0.4), A.camera() * 0.85, span(t, 1.30, 1.75)), { lean: 0.10 * aim - 0.30 * kick, twist: -0.35 * aim, crouch: 0.04 * aim });
            // Along the shaft at it: the grip at the shoulder, the head of the club out in front.
            var out = F.R(0, 0.02 + 0.55 * kick, -1).normalize(), butt = onChest(F, -0.10, SHOULDER_Y + 0.02, -0.14);
            F.fist.trail.lerp(butt.clone().addScaledVector(out, 0.10), aim); F.elbow.trail.lerp(F.R(-1, 0, 0.3), aim); F.along.trail.lerp(out, aim);
            F.fist.lead.lerp(butt.clone().addScaledVector(out, 0.42), aim); F.elbow.lead.lerp(F.R(0.4, -1, 0), aim); F.along.lead.lerp(out, aim);
            // Then on end in one hand, the head of it by the mouth.
            var tip = onChest(F, 0.02, HEAD_Y - 0.19, -0.34), up = F.R(0.05, 1, 0.02).normalize(), mid = tip.clone().addScaledVector(up, -0.50);
            F.fist.trail.lerp(mid, blow); F.elbow.trail.lerp(F.R(-1, -0.6, 0.1), blow); F.along.trail.lerp(up, blow);
            F.fist.lead.lerp(F.W(0.215, 0.985, -0.02), blow); F.elbow.lead.lerp(F.R(1, 0, 0.3), blow);
            var G = { fist: { lead: F.fist.lead }, along: {} };
            A.carry(G, 'lead', F.R(-0.62, 0.72, 0.30));
            F.hold = G.hold; F.club = G.club;
            F.hold.lerp(butt, aim); F.club.slerp(A.club(out.clone().negate()), aim);
            F.hold.lerp(tip.clone().addScaledVector(up, -A.long), blow); F.club.slerp(A.club(up.clone().negate()), blow);
            F.look = F.R(0, 0, -1).lerp(F.R(0.02, -0.18, -1), blow);
            A.stare(F, Math.max(span(t, 2.75, 3.0), 1 - span(t, 0, 0.3)));
            F.bang = { t: -1, swell: 0, cough: 0.75 * span(t, 2.0, 2.15) * (1 - span(t, 2.55, 2.85)), wrong: 0, R: F.R, puff: tip.clone().add(V(0, 0.09 + 0.10 * span(t, 2.0, 2.9), 0)) };
            return F;
        } },
        // Par, and it might not have been. Phew.
        phew: { loop: true, faces: [[0, 'sad'], [0.95, 'ooh'], [1.7, 'grin'], [3.2, 'calm']], run: function (t, A) {
            var up = span(t, 0.10, 0.42) * (1 - span(t, 1.02, 1.45)), wipe = span(t, 0.45, 0.95), flick = hump(t, 1.12, 0.12), sigh = hump(t, 1.55, 0.28), after = span(t, 1.7, 2.1);
            var F = A.stood(A.camera(), { lean: -0.08 * up + 0.14 * sigh, crouch: 0.05 * sigh, sway: 0.02 * wave(t, 0.24) });
            // Across the brow from one side to the other, and off the fingers.
            F.fist.trail.lerp(onChest(F, mix(0.11, -0.15, wipe), HEAD_Y + 0.075, -0.205 + 0.05 * Math.abs(mix(1, -1, wipe))), up);
            F.fist.trail.lerp(F.W(-0.56, 1.30, -0.24), flick); F.along.trail.lerp(F.R(1, 0.1, 0), up); F.elbow.trail.lerp(F.R(-1, -0.1, -0.2), Math.max(up, flick));
            F.fist.trail.lerp(F.W(-0.215, 0.985, -0.02), after); F.elbow.trail.lerp(F.R(-1, 0, 0.3), after); F.along.trail.lerp(F.R(0.3, 0.2, -1), after);
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30));
            A.stare(F, 1); F.look.y -= 0.22 * sigh;
            return F;
        } },
        // One over, and it cannot have been them: along the shaft with one eye, and there, bent.
        inspect: { loop: true, faces: [[0, 'smug'], [1.45, 'wow'], [1.95, 'angry'], [3.9, 'smug']], run: function (t, A) {
            var on = span(t, 0.10, 0.55) * (1 - span(t, 3.4, 3.9)), show = span(t, 1.40, 1.75) * on, after = span(t, 3.6, 4.0), roll = 0.5 * wave(t, 0.9) * (1 - show);
            var F = A.stood(A.camera() - 0.55 * on * (1 - show), { lean: 0.05 * on, sway: 0.02 * wave(t, 0.24) });
            var eye = onChest(F, -0.055, HEAD_Y - 0.03, -0.27), out = F.R(0.10 * roll, -0.10, -1).lerp(F.R(0.62, 0.62, -0.30), show).normalize();
            var butt = eye.lerp(F.W(0.02, 1.16, -0.32), show), G = { fist: { lead: F.fist.lead }, along: {} };
            A.carry(G, 'lead', F.R(-0.62, 0.72, 0.30));
            F.hold = G.hold.lerp(butt, on); F.club = G.club.slerp(A.club(out.clone().negate()), on);
            F.fist.lead.lerp(butt.clone().addScaledVector(out, 0.34 * (1 - show)), on); F.along.lead.lerp(out, on); F.elbow.lead.lerp(F.R(0.7, -1, 0), on);
            F.fist.trail.lerp(butt.clone().addScaledVector(out, 0.06), on * (1 - show)); F.elbow.trail.lerp(F.R(-1, -0.6, 0.1), on);
            // That one. That is who.
            F.fist.trail.lerp(F.W(-0.06, 1.42 + 0.03 * wave(t, 3) * show, -0.34), show); F.along.trail.lerp(F.R(1, 0.3, 0), on);
            F.fist.trail.lerp(F.W(-0.215, 0.985, -0.02), after); F.elbow.trail.lerp(F.R(-1, 0, 0.3), after); F.along.trail.lerp(F.R(0.3, 0.2, -1), after);
            F.look = F.R(0, -0.10, -1); A.stare(F, 1 - on * (1 - show), 0.16 * wave(t, 1.6) * show);
            return F;
        } },
        // A birdie. The club is a horse, and it goes round and round.
        horse: { loop: true, faces: [[0, 'smug'], [0.55, 'shout'], [1.5, 'happy'], [3.6, 'shout'], [4.4, 'happy']], run: function (t, A) {
            var on = span(t, 0.10, 0.50), go = Math.max(0, t - 0.5), a = 1.9 * (go - 0.4 * (1 - Math.exp(-go / 0.4))), r = 0.42, ph = go * 1.9, hop = Math.abs(Math.sin(ph * Math.PI)) * Math.min(1, go * 3), rear = hump(t, 0.72, 0.20);
            var base = A.camera(), F = A.stood(base + a, { jump: 0.13 * hop + 0.05 * rear, crouch: 0.09 * (1 - hop) * on, lean: (0.10 + 0.12 * Math.cos(ph * Math.PI * 2)) * on - 0.30 * rear }), run = Math.sin(ph * Math.PI) * Math.min(1, go * 3);
            SIDEs(function (n, s) {
                F.foot[n].add(F.R(s * 0.03, 0.10 * Math.max(0, s * run) + 0.12 * rear * (s > 0 ? 1 : 0), -0.24 * s * run));
                F.knee[n].lerp(F.R(s * 0.6, 0, -1), on);
            });
            var rein = F.W(0, F.hip.y - F.at.y + 0.10 + 0.10 * rear, -0.36);
            F.fist.lead.lerp(rein, on); F.elbow.lead.lerp(F.R(0.8, -0.8, 0.2), on);
            // The other arm for the hat they are not waving.
            var w = t * 9;
            F.fist.trail.lerp(onChest(F, -0.30 + 0.09 * Math.cos(w), SHOULDER_Y + 0.42, -0.02 + 0.09 * Math.sin(w)), on); F.elbow.trail.lerp(F.R(-1, -0.2, 0.2), on); F.along.trail.lerp(F.R(1, 0, 0), on);
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30).normalize().lerp(F.R(0, 0.42, -1).normalize(), on));
            F.look = F.R(0, 0.05, -1);
            A.stare(F, 0.35 + 0.35 * Math.max(0, Math.cos(a)));
            F.glide = true;
            // Round where they stood, after the first few strides.
            return A.shifted(F, V(r * (Math.cos(a) - 1 + span(go, 0, 1.4)), 0, -r * Math.sin(a)).applyQuaternion(Q(Y, base)), true);
        } },
        // Another: right down on the haunches with the arms folded, and the heels out in turn.
        kicks: { loop: true, faces: [[0, 'effort'], [0.6, 'happy'], [3.0, 'shout'], [3.8, 'happy']], run: function (t, A) {
            var on = span(t, 0.05, 0.45), n = Math.max(0, t - 0.4) * 2.1, u = n % 1, s0 = Math.floor(n) % 2 ? 1 : -1, out = t > 0.4 ? ease(u * 3.4) * (1 - ease((u - 0.62) / 0.38)) : 0, hop = Math.sin(Math.PI * u) * on;
            var F = A.stood(A.camera() + 0.14 * wave(t, 0.26), { crouch: 0.37 * on, jump: 0.07 * hop, lean: -0.05 * on, sway: -0.03 * s0 * out });
            SIDEs(function (m, s) {
                var k = s === s0 ? out : 0;
                F.foot[m].lerp(F.W(s * mix(0.13, 0.17, k), mix(ANKLE_Y + 0.07 * hop, 0.24, k), mix(0.02, -0.58, k)), on);
                F.sole[m].multiply(Q(X, 0.55 * k - 0.35 * on * (1 - k))); F.knee[m].lerp(F.R(s * 0.75, 0.1, -1), on);
                // One forearm on top of the other.
                F.fist[m].lerp(onChest(F, -s * 0.13, 1.30 + s * 0.035, -0.30), on); F.elbow[m].lerp(F.R(s, 0.05, -0.35), on); F.along[m].lerp(F.R(0.1, 1, 0), on);
            });
            A.plant(F, 0.62, 0.14);
            A.stare(F, 0.85);
            F.look.y += 0.10 * out;
            F.glide = true;
            return F;
        } },
        // Another: straight arms one way and the hips the other.
        floss: { loop: true, faces: [[0, 'smug'], [1.6, 'happy'], [3.6, 'smug']], run: function (t, A) {
            var on = span(t, 0.05, 0.40), w = t * Math.PI * 2 * 1.15, k = Math.sin(w), c = Math.cos(w);
            var F = A.stood(A.camera(), { sway: -0.085 * k * on, twist: 0.10 * c * on, crouch: (0.03 + 0.04 * Math.abs(c)) * on });
            F.hips.premultiply(Q(F.R(0, 0, 1), 0.13 * k * on)); torso(F);
            SIDEs(function (n, s) {
                F.foot[n].lerp(F.W(s * 0.20, ANKLE_Y, 0), on);
                // One goes by in front and the other behind, and next time the other way about.
                F.fist[n].lerp(F.W(0.41 * k + s * 0.055, 0.90, (s * c > 0 ? 0.30 : 0.27) * -s * c), on);
                F.elbow[n].lerp(F.R(s * 0.5, -0.2, 0.8), on); F.along[n].lerp(F.R(0, 0.2, -1), on);
            });
            A.plant(F, 0.66, 0.16);
            A.stare(F, 1);
            return F;
        } },
        // An eagle: the club round over the head until it lifts them off the grass.
        chopper: { loop: true, faces: [[0, 'smug'], [0.6, 'effort'], [1.10, 'wow'], [1.75, 'happy'], [3.30, 'wow'], [3.75, 'happy']], run: function (t, A) {
            var OFF = 0.95, DOWN = 3.55;
            if (t > 4.0) return mixed(A.stood(A.camera(), {}), ACTS.dance.run(t - 4.0, A), span(t, 4.0, 4.3));
            var up = span(t, 0.10, 0.45) * (1 - span(t, DOWN + 0.05, DOWN + 0.4)), fly = clamp((t - OFF) / 0.70, 0, 1) - clamp((t - 2.85) / (DOWN - 2.85), 0, 1), high = 0.62 * ease(fly), air = Math.min(1, high * 6);
            var spin = Math.max(0, t - 0.30), a = 24 * (spin < 0.8 ? spin * spin / 1.6 : spin - 0.40), dip = hump(t, OFF - 0.12, 0.13) + hump(t, DOWN + 0.10, 0.10);
            var bob = 0.03 * wave(t, 0.8) * air, F = A.stood(A.camera() + 0.22 * wave(t, 0.4) * air, { jump: high + bob, crouch: 0.13 * dip, sway: 0.05 * wave(t, 0.55) * air });
            SIDEs(function (n, s) {
                // Running, and nothing to run on.
                var leg = t * 9 + (s > 0 ? 0 : Math.PI);
                F.foot[n].add(F.R(0, (0.12 + 0.10 * Math.sin(leg)) * air, (0.05 + 0.20 * Math.cos(leg)) * air));
            });
            F.fist.lead.lerp(onChest(F, 0.10, SHOULDER_Y + 0.50, -0.06), up); F.elbow.lead.lerp(F.R(1, 0, 0.1), up); F.along.lead.lerp(F.R(0, 1, 0), up);
            F.fist.trail.lerp(F.W(-0.50, F.hip.y - F.at.y + 0.30 + 0.05 * wave(t, 2.2), -0.10), up); F.elbow.trail.lerp(F.R(-0.5, -1, 0.2), up);
            var d = F.R(-0.62, 0.72, 0.30).normalize().lerp(V(-Math.cos(a), -0.06, -Math.sin(a)), up).normalize(), fist = F.along.lead.clone();
            A.carry(F, 'lead', d);
            if (up > 0.5) F.along.lead = fist;
            F.look = F.R(0, mix(0.35, -0.45, air), -1);
            A.stare(F, 0.35 + 0.5 * air * (1 - hump(t, 1.30, 0.22)));
            F.glide = air > 0;
            return F;
        }, warp: function (t, W) { W.burst = t - (t < 3 ? 1.00 : 3.55); } },
        /* Down behind the ball to read the green (the owner: "a friend who lies
           down to watch the incline of the green like a push up stance"). Back a
           couple of steps with an eye on the hole, hands to the turf, feet out
           behind, and flat on the hands and one toe with the other leg out to
           the side. They lie beside the line and not on it, so that the ball,
           the line and the cup stay in sight from behind them whatever the
           camera's height (`READ`, from the ball). */
        read: { dur: 8.9, faces: [[0, 'calm'], [1.45, 'effort'], [3.0, 'calm'], [4.1, 'ooh'], [5.3, 'smug'], [6.25, 'effort'], [7.4, 'smug']], run: function (t, A) {
            // Settled as they set off, or a camera that moved would slide them.
            var act = A.o.act || {};
            if (act.spot === undefined) act.spot = A.o.glance ? clamp(A.o.glance.x + READ.ROOM, READ.BACK, READ.ON) : READ.BACK;
            var off = V(act.spot, 0, READ.Z - A.at.z), at = A.at, yaw = -Math.PI / 2 * span(t, 0, 0.45) * (1 - span(t, 8.45, 8.9));
            function lev(x, z) { return A.o.level ? clamp(A.o.level(x, z) - at.y, -0.4, 0.4) : 0; }
            // Two steps back, and two up to the ball again.
            var there = span(t, 0.15, 1.40) * (1 - span(t, 7.65, 8.75)), walks = 4 * there * (1 - there), ph = 2 * there;
            // Hands down, feet back, and the chest down between the hands; and all of it the other way.
            var down = span(t, 1.35, 1.95) * (1 - span(t, 7.10, 7.70)), hands = span(t, 1.45, 1.90) * (1 - span(t, 7.10, 7.45));
            var out = span(t, 2.00, 2.60) * (1 - span(t, 6.55, 7.10)), low = span(t, 2.55, 3.05) * (1 - span(t, 6.25, 6.65));
            // One slow press while they are there, to see it from a little higher.
            low *= 1 - 0.55 * hump(t, 4.75, 0.32);
            var F = A.stood(yaw, { lean: 1.25 * down, crouch: 0.50 * down });
            F.hip.lerp(F.W(0, mix(0.50, 0.27, low), 0.10), out);
            F.hips.slerp(Q(Y, yaw).multiply(Q(X, -mix(1.25, 1.56, low))), out);
            F.chest.slerp(Q(Y, yaw).multiply(Q(X, -mix(1.15, 1.64, low))), out);
            torso(F);
            var leg = span(t, 3.10, 3.60) * (1 - span(t, 6.05, 6.40)), home = off.clone().multiplyScalar(there), rise = lev(at.x + home.x, at.z + home.z);
            function turf(p) { return lev(p.x + home.x, p.z + home.z) - rise; }
            SIDEs(function (n, s) {
                var h = F.W(s * 0.25, 0.045, -0.42), toe = F.W(s * 0.11, 0.155, 0.92), u = ph / 2 + (s > 0 ? 0 : 0.5), step = Math.sin(Math.PI * 2 * u);
                h.y += turf(h); toe.y += turf(toe);
                F.fist[n].lerp(h, hands); F.elbow[n].lerp(F.R(s, 0.25, 0.75), hands);
                F.along[n].lerp(F.R(s * 0.15, 0.06, -1), hands);
                // On foot, one and then the other.
                F.foot[n].addScaledVector(F.R(0, 0, 1), -0.16 * s * Math.sin(Math.PI * ph) * (1 - down));
                F.foot[n].y += 0.07 * Math.max(0, step) * Math.min(1, walks * 2);
                // The near one goes back first.
                var k = clamp(out * 1.7 - (s > 0 ? 0 : 0.7), 0, 1);
                F.foot[n].lerp(toe, k); F.foot[n].y += 0.07 * Math.sin(Math.PI * k);
                F.sole[n].slerp(Q(Y, yaw).multiply(Q(X, -1.15)), k);
                F.sole[n].multiply(Q(X, -0.35 * down * (1 - k)));
                F.knee[n].lerp(F.R(s * 0.25, -1, -0.15), k);
            });
            // The outside leg, out to the side and clear of the grass.
            var side = F.W(0.52, 0.27, 0.72);
            side.y += turf(side);
            F.foot.lead.lerp(side, leg); F.knee.lead.lerp(F.R(0.9, 0.35, -0.5), leg);
            F.sole.lead.slerp(Q(Y, yaw - 0.9).multiply(Q(X, -1.0)), leg);
            // The putter stays in the outside hand and lies down beside them.
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30).lerp(F.R(-0.10, 0.03, -1), Math.max(hands, down)));
            // Along the line to the cup, with the head on one side and then the other.
            var cup = A.o.cup || V(30, 0, 0), eyes = onChest(F, 0, NECK_Y, 0).add(home), at0 = toward(eyes, cup, -0.35, 0.05);
            if (at0.x < 0.5) at0.set(1, -0.1, 0);
            F.look.lerp(at0, span(t, 0.1, 0.5) * (1 - span(t, 8.3, 8.8)));
            F.look.y -= 0.7 * hump(t, 1.75, 0.25) + 0.6 * hump(t, 7.25, 0.25);
            var tip = low * (0.30 * hump(t, 3.75, 0.45) - 0.34 * hump(t, 5.6, 0.45));
            home.y = rise;
            A.shifted(F, home, true);
            F.up = V(0, 1, 0).applyAxisAngle(F.look.clone().normalize(), tip);
            F.glide = true; F.tuck = down;
            return F;
        } },

        /* ── arrivals ── the owner: "some cool subtle warp mechanics for the
           dude instead of him just popping up? Quick animation with some
           variance". One is drawn each time they come to a new ball (bag.js
           `ACT.HERE`), and a swing cuts it short like any other act. `warp`
           says what the shader and the effects are doing at `t`. */

        // Up out of the ground like a cork, club first, going round.
        rise: { dur: 0.95, faces: [[0, 'effort'], [0.3, 'wow'], [0.75, 'grin']], run: function (t, A) {
            var UP = 0.42, DOWN = 0.60, go = clamp(t / UP, 0, 1), off = clamp((t - UP) / (DOWN - UP), 0, 1);
            var lift = t < UP ? mix(-3.0, 0.24, 1 - Math.pow(1 - go, 2.2)) : 0.24 * (1 - off * off);
            var dip = t > DOWN ? hump(t, DOWN + 0.09, 0.09) : 0, over = 1 - span(t, 0.40, 0.74);
            var F = A.stood(A.camera() + (A.v < 0.5 ? -1 : 1) * (4.2 + 2 * A.v) * (1 - ease(t / 0.58)), { crouch: 0.17 * dip, lean: 0.20 * dip });
            SIDEs(function (n, s) {
                F.fist[n].lerp(F.W(s * 0.10, 1.98, -0.08), over); F.elbow[n].lerp(F.R(s, 0, 0.3), over);
                F.sole[n].multiply(Q(X, -0.7 * over * (t < DOWN ? 1 : 0)));
            });
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30).lerp(F.R(0.10, -1, 0), over));
            A.stare(F, span(t, 0.5, 0.75));
            F.glide = t < DOWN;
            return t < DOWN ? A.spun(F, F.at.clone(), new THREE.Quaternion(), lift) : F;
        }, warp: function (t, W) {
            W.burst = t - 0.05; W.mound = span(t, 0, 0.10) * (1 - span(t, 0.62, 0.92));
        } },
        /* Out of the sky. Half of them land on one fist, the way it is done;
           the rest just about stay up. */
        drop: { dur: 1.25, faces: [[0, 'wow'], [0.5, 'effort'], [0.85, 'smug']], run: function (t, A) {
            var DOWN = 0.50, air = clamp(t / DOWN, 0, 1), hero = A.v < 0.5, hit = t - DOWN, F;
            var low = hit < 0 ? 0 : span(hit, 0, 0.05) * (1 - span(hit, hero ? 0.28 : 0.10, hero ? 0.58 : 0.40)), up = 1 - span(hit, -0.10, 0.02);
            F = A.stood(A.camera(), { crouch: (hero ? 0.44 : 0.30) * low, lean: (hero ? 0.62 : 0.42) * low });
            SIDEs(function (n, s) {
                var wild = hero ? 0 : wave(t + (s > 0 ? 0 : 0.11), 4.3) * 0.16;
                F.fist[n].lerp(F.W(s * (0.34 + 0.1 * A.v), 1.74 + wild, -0.06 + wild), up);
                F.elbow[n].lerp(F.R(s, -0.6, 0.1), Math.max(up, low));
                F.foot[n].lerp(F.W(s * (hero ? 0.10 : 0.17), 0.24 + (s > 0 ? 0.10 : 0), hero ? 0.02 : 0.10 * s), up);
                if (hero) F.foot[n].lerp(F.W(s * 0.24, ANKLE_Y, s > 0 ? -0.26 : 0.26), low * (1 - up));
                else F.fist[n].lerp(F.W(s * 0.52, 1.02 + 0.10 * wave(hit, 3), -0.10), low);
            });
            if (hero) {
                F.fist.trail.lerp(F.W(-0.10, 0.07, -0.44), low); F.along.trail.lerp(F.R(1, 0, 0), low);
                F.fist.lead.lerp(F.W(0.56, 0.98, 0.34), low);
            }
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30).lerp(F.R(-0.75, -0.55, -0.30), Math.max(up, hero ? low : 0)));
            A.stare(F, hit < 0 ? 0 : 1 - low * 0.75);
            F.glide = t < DOWN + 0.05;
            return t < DOWN ? A.spun(F, F.at.clone(), new THREE.Quaternion(), 13 * (1 - Math.pow(air, 1.25))) : F;
        }, warp: function (t, W) {
            var s = t - 0.50;
            W.burst = s;
            W.puff = s > 0 ? 0.46 * ease(s / 0.10) * (1 - ease((s - 0.08) / 0.42)) : 0; W.flat = 0.5; W.puffY = 0.05;
        } },
        /* No need for any of that when the ball has only gone a step or two
           ("don't need to teleport on green if you just do a small put. Then
           you can moonwalk or just walk normally"): from where they stood. */
        walk: { dur: 2, takes: function (far) { return 0.45 + far / 1.7; }, faces: [[0, 'calm']], run: function (t, A) { return strolled(t, A, false); } },
        moonwalk: { dur: 2.5, takes: function (far) { return 0.65 + far / 1.25; }, faces: [[0, 'smug']], run: function (t, A) { return strolled(t, A, true); } },
        /* A thin ring of light, side on to whoever is watching, and out of it
           they step ("something a bit more subtle", of a wide one that burned
           and had a sunset in it). */
        portal: { dur: 1.35, faces: [[0, 'smug']], run: function (t, A) {
            var WAY = 0.74, GO = 0.20, END = 0.98, ph = clamp((t - GO) / (END - GO), 0, 1) * 2, yaw = 0, there = A.at;
            var fwd = V(0, 0, -1), off = WAY * (1 - ph / 2);
            function floor(d) { var x = there.x - fwd.x * d, z = there.z - fwd.z * d; return A.o.level ? there.y + clamp(A.o.level(x, z) - there.y, -0.2, 0.2) : there.y; }
            var F = A.stood(yaw, { crouch: 0.02 * Math.abs(Math.sin(ph * Math.PI)), lean: 0.06 * (ph > 0 && ph < 2 ? 1 : 0) });
            var by = fwd.clone().multiplyScalar(-off); by.y = floor(off) - there.y;
            F.hip.add(by); torso(F);
            // Two and a half steps: where each foot was put down, and the one it is on its way to.
            var steps = { trail: [[0, 0.75, WAY, WAY * 0.42], [1.35, 2, WAY * 0.42, 0]], lead: [[0.68, 1.42, WAY, 0]] };
            SIDEs(function (n, s) {
                F.fist[n].add(by).add(F.R(0, 0, 0.16 * Math.sin(ph * Math.PI) * s * (n === 'lead' ? 0.4 : 1)));
                var d = WAY, up = 0;
                steps[n].forEach(function (q) { if (ph >= q[0]) { var u = clamp((ph - q[0]) / (q[1] - q[0]), 0, 1); d = mix(q[2], q[3], ease(u)); up = 0.09 * Math.sin(Math.PI * u); } });
                F.foot[n].addScaledVector(fwd, -d); F.foot[n].y += floor(d) - there.y + up;
                F.sole[n].multiply(Q(X, -up * 4));
            });
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30));
            A.stare(F, 1);
            F.glide = ph < 2;
            return F;
        }, warp: function (t, W, A) {
            W.kind = 4; W.p = 0;
            W.ring = 0.98 * span(t, 0, 0.26) * (1 - span(t, 0.84, 1.10));
            W.drift = V(0, 0, -1);
            W.gate = A.at.clone().addScaledVector(W.drift, -0.27); W.gate.y += 1.02;
            if (t > 1.12) W.kind = 0;
            W.wield = span(t, 0.52, 0.72);
        } },
        // Wrung out of thin air.
        twist: { dur: 0.95, faces: [[0, 'dizzy'], [0.75, 'calm']], run: function (t, A) {
            var sway = Math.exp(-Math.max(0, t - 0.5) * 6) * wave(t - 0.5, 2.2), k = 1 - span(t, 0.5, 0.8);
            var F = A.stood(A.camera(), { lean: 0.10 * sway, sway: 0.03 * sway, crouch: 0.05 * k });
            SIDEs(function (n, s) { F.fist[n].lerp(F.W(s * 0.20, 0.90, -0.02), k); });
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30));
            A.stare(F, span(t, 0.45, 0.7));
            return F;
        }, warp: function (t, W) {
            W.kind = 3; W.p = clamp(t / 0.60, 0, 1); W.wield = span(t, 0.50, 0.68);
        } },
        // Blown together out of dust, feet first, and a look to see it is all there.
        dust: { dur: 1.30, faces: [[0, 'wow'], [0.95, 'grin']], run: function (t, A) {
            var F = A.stood(A.camera(), {}), k = 1 - span(t, 1.02, 1.30), turn = 0.5 * wave(t, 0.9);
            SIDEs(function (n, s) {
                F.fist[n].lerp(F.W(s * 0.20, 1.12, -0.36), k); F.elbow[n].lerp(F.R(s * 0.6, -1, 0.3), k);
                F.along[n].lerp(F.R(s * 0.4, turn, -1), n === 'lead' ? 0 : k);
            });
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30).lerp(F.R(-0.20, 0.90, 0.10), k));
            F.look = F.R(0, -0.62, -1).normalize();
            A.stare(F, span(t, 0.90, 1.10));
            return F;
        }, warp: function (t, W, A) {
            var a = A.camera() + (A.v < 0.5 ? 1.2 : -1.2);
            W.kind = 1; W.p = clamp((t - 0.02) / 0.92, 0, 1); W.wield = span(t, 0.62, 0.90);
            W.drift = V(-Math.sin(a) * 1.5, 0.45, -Math.cos(a) * 1.5);
        } },
        // Down a beam of light, standing to attention.
        beam: { dur: 1.15, faces: [[0, 'calm']], run: function (t, A) {
            var F = A.stood(A.camera(), {}), k = 1 - span(t, 0.88, 1.10);
            SIDEs(function (n, s) { F.fist[n].lerp(F.W(s * 0.235, 0.80, 0.01), k); F.foot[n].lerp(F.W(s * 0.09, ANKLE_Y, 0), k); });
            A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30).lerp(F.R(-0.10, 0.98, 0.25), k));
            A.stare(F, 1);
            return F;
        }, warp: function (t, W) {
            W.kind = 2; W.p = clamp(t / 0.95, 0, 1); W.wield = span(t, 0.60, 0.86);
        } }
    };

    // From one heading to another by the shorter way round.
    function turnTo(a, b, k) { return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k; }
    /* On foot from where they stood for the last shot (`act.from`, that place
       as it is from this one), or backwards, in the way of a dance everybody
       has tried on a kitchen floor. The foot that bears is the one that stays
       where it is; on the way back it is up on its toe, and the flat one slides. */
    function strolled(t, A, moon) {
        var from = A.o.act && A.o.act.from, by = from ? A.at.clone().applyMatrix4(from).sub(A.at) : V(1.2, 0, 1.3), was = from ? V(0, 0, -1).transformDirection(from) : V(0, 0, -1);
        by.y = 0;
        var far = Math.max(0.01, by.length()), way = by.clone().multiplyScalar(-1 / far), T = ACTS[moon ? 'moonwalk' : 'walk'].takes(far), GO = 0.14;
        var go = clamp((t - GO) / (T - GO - 0.12), 0, 1), gone = far * mix(go, ease(go), 0.6), n = Math.max(1, Math.round(far / 0.60)), L = far / n, ph = gone / L;
        // A step or less is taken as they stand; for more they turn and face it.
        var start = Math.atan2(-was.x, -was.z), ahead = turnTo(turnTo(start, 0, 0.5), Math.atan2(-way.x, -way.z) + (moon ? Math.PI : 0), clamp((far - 0.45) / 0.6, 0, 1));
        var yaw = turnTo(turnTo(start, ahead, span(t, 0, 0.32)), 0, span(t, T - 0.36, T)), env = span(go, 0, 0.12) * (1 - span(go, 0.86, 1)), beat = Math.sin(Math.PI * ph);
        var F = A.stood(yaw, { crouch: 0.012 + 0.022 * Math.abs(beat) * env, lean: 0.40 * (1 - span(t, 0, 0.26)) + (moon ? 0.10 : 0.04) * env, twist: (moon ? 0.05 : 0.11) * Math.cos(Math.PI * ph) * env });
        SIDEs(function (m, s) {
            var u = (ph / 2 + (s > 0 ? 0 : 0.5)) % 1, bears = u < 0.5, v = bears ? u * 2 : u * 2 - 1, arc = Math.sin(Math.PI * v), up = bears ? 0 : 0.085 * arc, tip = up * 4;
            if (moon) { up = bears ? 0.060 * Math.min(1, arc * 2) : 0; tip = up * 9; }
            F.foot[m].lerp(F.W(s * 0.105, ANKLE_Y, 0), env).addScaledVector(way, L * (bears ? 0.5 - v : ease(v) - 0.5) * env);
            F.foot[m].y += up * env; F.sole[m].multiply(Q(X, -tip * env));
            F.fist[m].add(F.R(0, 0, (moon ? 0.05 : 0.16) * s * Math.cos(Math.PI * ph) * (s > 0 ? 0.45 : 1) * env));
        });
        if (moon) {
            // A hand to the peak of the cap, of course.
            var k = span(t, 0.20, 0.50) * (1 - span(t, T - 0.50, T - 0.15));
            F.fist.trail.lerp(onChest(F, -0.135, HEAD_Y + 0.085, -0.185), k); F.along.trail.lerp(F.R(1, 0.35, -0.3), k); F.elbow.trail.lerp(F.R(-1, -0.2, -0.1), k);
        }
        A.carry(F, 'lead', F.R(-0.62, 0.72, 0.30));
        if (moon) A.stare(F, 0.8 * span(t, 0.2, 0.5) * (1 - span(t, T - 0.4, T)));
        else F.look = F.R(0, -0.10 - 0.25 * span(t, T - 0.6, T), -1);
        var off = by.multiplyScalar(1 - gone / far), y = A.at.y;
        if (A.o.level) off.y = clamp(A.o.level(A.at.x + off.x, A.at.z + off.z) - y, -0.4, 0.4);
        F.glide = t < T;
        return A.shifted(F, off, true);
    }

    /* Standing about in the shop with a hand on a hip (render.js →
       createBallPreview), looking ahead, `dt` further on. */
    function idle(P, dt) {
        if (!X) { X = V(1, 0, 0); Y = V(0, 1, 0); Z = V(0, 0, 1); }
        P.t += dt;
        var A = new Actor({ at: V(0, 0, 0), hipY: HIP_Y - 0.035 }, { shaft: V(0, 1, 0), grip: V(0, 0.9, 0) });
        var w = Math.sin(P.t * 1.1), F = A.stood(0, { sway: 0.012 * w, twist: 0.05 * w });
        F.fist.trail.copy(F.W(-0.205, 0.985, -0.02)); F.elbow.trail.copy(F.R(-1, 0, 0.30)); F.along.trail.copy(F.R(0.3, 0.2, -1));
        F.fist.lead.y += 0.006 * w;
        F.look = F.R(0.10 * Math.sin(P.t * 0.6), -0.03, -1);
        rig(P, fitted(F));
        bang(P, F, {});
        feel(P, P.t % 6 > 4.4 ? 'grin' : 'calm', dt);
        drape(P, { x: 0.7, z: 0.5 });
    }

    G3.golfer = {
        build: build, pose: pose, dress: dress, BODIES: Object.keys(BODIES), idle: idle, PRINTS: PRINTS, INKS: Object.keys(INK), HATS: Object.keys(HATS), EXTRAS: Object.keys(EXTRAS), ACTS: ACTS, FACES: FACES, HEIGHT: H, STANCE: STANCE, UPHILL: UPHILL,
        /* Where a joint is now, from where it was modelled and its own bone:
           'Hand' the middle of the fist, 'Wrist' the forearm's end, 'Foot' the ankle. */
        joint: function (P, side, name, out) {
            if (name === 'Foot') return (out || V(0, 0, 0)).set(SIDE[side] * ANKLE_X, ANKLE_Y, 0).applyMatrix4(P.bones[B[side + 'Foot']].matrix);
            var hand = name === 'Hand', y = SHOULDER_Y - UPPER - FORE - (hand ? PALM : 0);
            return (out || V(0, 0, 0)).set(SIDE[side] * SHOULDER_X, y, 0).applyMatrix4(P.bones[B[side + (hand ? 'Hand' : 'Fore')]].matrix);
        },
        // How far behind the hands the feet are, near enough to find the ground.
        FEET: 0.22
    };
})(window.G3);
