/* The golfer: the person holding the club at the ball.

   The owner: "can you add a human so the golf club isn't that lonely", and
   then "only enable the human for real golf course type", so they are on
   Home Turf (`G3.realHole`) and nowhere else. They
   stand beside the ball with both hands on the grip of the club bag.js puts
   there (bag.js → "the club at the ball"), take it back as the thumb comes
   down, and hold their finish while the ball flies. Nothing in the
   simulation has heard of them.

   They are small on purpose. The ball is drawn several times life size, so a
   golfer to its scale would be a pair of shins going off the top of a phone;
   this one is cut to the height that fits between the ball's own ground and
   the controls (`MAN` in bag.js), and the club's shaft is cut to them.

   Everything is posed by arithmetic, one function of the swing (`pose`): the
   same turn from -1 to +1 swing.js already answers in. No animation clips,
   no skinning. Each limb is one mesh of merged, vertex-coloured shapes
   under one shared material, so the whole person is sixteen draws.

   The frame is the address frame bag.js uses, in units of the golfer's own
   height: x at the target, y up, the ball at the origin and the golfer on
   the +z side of it facing -z. As modelled that is a left-hander; a righty
   is the mirror, and the scale of the root does that. */
(function (G3) {
    'use strict';

    var INK = {
        skin: 0xe6ad86, shirt: 0xd8a23c, trim: 0xf4ecd8, trousers: 0x24344f,
        belt: 0x17191d, buckle: 0xcaa14e, shoe: 0xf2efe6, sole: 0x2a2d33,
        cap: 0xf4ecd8, brim: 0x24344f, hair: 0x4a2c1b, glove: 0xf7f7f3,
        eye: 0x1b1712, white: 0xffffff, mouth: 0x9c4f3e, board: 0x8a6238
    };

    /* The body, as shares of the golfer's height. A big head and short legs:
       at two hundred pixels tall a true eight-head figure is a stick. */
    var HIP = 0.385, HIP_W = 0.058, SPINE = 0.245, SHOULDER_W = 0.108,
        THIGH = 0.185, SHIN = 0.185, ANKLE = 0.05,
        UPPER = 0.155, FORE = 0.15,
        STANCE = 0.125, LEAN = 0.50,
        REACH = 0.215,          // hands to hips, along the ground
        HANDS_Y = 0.385;        // how high the hands are at address

    // How far each part goes for a whole turn, radians.
    var ARM_BACK = 2.05, ARM_ON = 2.25, WRIST_BACK = 1.55, WRIST_ON = 1.75,
        TURN_BACK = 1.25, TURN_ON = 1.75, UPRIGHT = 0.75;

    function V(x, y, z) { return new THREE.Vector3(x, y, z); }

    /* ── building ──────────────────────────────────────────────────────── */

    // Shapes into one geometry, each with its own colour and place.
    function Kit() { this.p = []; this.n = []; this.c = []; this.i = []; }
    Kit.prototype.add = function (geo, hex, m) {
        var g = geo.clone();
        if (m) g.applyMatrix4(m);
        var col = new THREE.Color(hex).convertSRGBToLinear();
        var base = this.p.length / 3, pos = g.attributes.position, nor = g.attributes.normal, k;
        for (k = 0; k < pos.count; k++) {
            this.p.push(pos.getX(k), pos.getY(k), pos.getZ(k));
            this.n.push(nor.getX(k), nor.getY(k), nor.getZ(k));
            this.c.push(col.r, col.g, col.b);
        }
        if (g.index) for (k = 0; k < g.index.count; k++) this.i.push(base + g.index.getX(k));
        else for (k = 0; k < pos.count; k++) this.i.push(base + k);
        g.dispose(); geo.dispose();
        return this;
    };
    Kit.prototype.mesh = function (mat) {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.setIndex(this.i);
        var m = new THREE.Mesh(g, mat);
        m.castShadow = true;
        return m;
    };
    function at(x, y, z, sx, sy, sz, rx, ry, rz) {
        return new THREE.Matrix4().compose(V(x, y, z),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)),
            V(sx || 1, sy || sx || 1, sz || sx || 1));
    }
    function ball(r, w, h) { return new THREE.SphereBufferGeometry(r, w || 16, h || 12); }
    // A turned shape from [radius, height] pairs, smoothed.
    function turned(pts, seg) {
        var curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return V(p[0], p[1], 0); }));
        return new THREE.LatheBufferGeometry(curve.getPoints(pts.length * 4).map(function (p) {
            return new THREE.Vector2(Math.max(0, p.x), p.y);
        }), seg || 20);
    }
    // A limb: from the origin down -y, round at both ends.
    function limb(r0, r1, len) {
        return turned([[0, r0 * 0.98], [r0 * 0.72, r0 * 0.7], [r0, 0], [(r0 + r1) / 2 * 1.02, -len / 2],
            [r1, -len], [r1 * 0.72, -len - r1 * 0.7], [0, -len - r1 * 0.98]], 14);
    }

    function build() {
        var mat = new THREE.MeshLambertMaterial({ vertexColors: true });
        var root = new THREE.Group(), J = { root: root };
        function part(name, kit) { J[name] = kit.mesh(mat); root.add(J[name]); }

        // Origin at the middle of the hips; the shirt runs up from the belt.
        part('hips', new Kit()
            .add(turned([[0, -0.072], [0.05, -0.066], [0.083, -0.03], [0.086, 0.01], [0.078, 0.045], [0, 0.047]]), INK.trousers, at(0, 0, 0, 1.12, 1, 0.92)));
        // Origin at the belt, spine up +y, facing -z.
        part('torso', new Kit()
            .add(turned([[0.0785, -0.012], [0.0815, 0.004], [0.079, 0.018]]), INK.belt, at(0, 0, 0, 1.13, 1, 0.94))
            .add(new THREE.BoxBufferGeometry(0.03, 0.022, 0.008), INK.buckle, at(0, 0.003, -0.078))
            .add(turned([[0.076, 0.006], [0.084, 0.03], [0.086, 0.08], [0.094, 0.14], [0.091, 0.185],
                [0.066, 0.222], [0.036, 0.242], [0, 0.246]], 24), INK.shirt, at(0, 0, 0, 1.13, 1, 0.86))
            .add(new THREE.TorusBufferGeometry(0.041, 0.0105, 8, 18), INK.trim, at(0, 0.236, -0.004, 1, 1, 1, Math.PI / 2 + 0.16))
            .add(new THREE.BoxBufferGeometry(0.016, 0.062, 0.006), INK.trim, at(0, 0.196, -0.0735, 1, 1, 1, 0.42))
            .add(turned([[0.036, 0], [0.032, 0.03], [0.034, 0.07]], 14), INK.skin, at(0, 0.225, -0.002)));

        // Origin at the middle of the skull, facing -z.
        var h = new Kit()
            .add(ball(0.098, 24, 18), INK.skin, at(0, 0, 0, 0.93, 1.02, 0.98))
            .add(ball(0.062, 16, 12), INK.skin, at(0, -0.054, -0.026, 1.06, 0.8, 0.98))
            .add(ball(0.0155, 10, 8), INK.skin, at(0, -0.022, -0.101, 0.9, 1, 1.15))
            .add(ball(0.1005, 24, 14), INK.hair, at(0, -0.002, 0.012, 0.95, 0.94, 0.97))
            .add(ball(0.045, 14, 10), INK.hair, at(0, -0.055, 0.056, 1.35, 0.72, 0.7));
        [-1, 1].forEach(function (s) {
            h.add(ball(0.021, 10, 8), INK.skin, at(s * 0.095, -0.018, 0.004, 0.5, 1.1, 0.8))
                .add(ball(0.0165, 10, 8), INK.white, at(s * 0.036, 0.004, -0.0845, 1, 1.25, 0.6))
                .add(ball(0.0098, 10, 8), INK.eye, at(s * 0.035, 0.001, -0.0925, 1, 1.35, 0.55))
                .add(new THREE.BoxBufferGeometry(0.03, 0.006, 0.008), INK.hair, at(s * 0.036, 0.031, -0.089, 1, 1, 1, 0, 0, s * -0.12));
        });
        h.add(new THREE.TorusBufferGeometry(0.022, 0.0036, 6, 12, 2.0), INK.mouth, at(0, -0.038, -0.0865, 1, 0.8, 1, 0, 0, Math.PI + 0.57));
        // The cap: a dome, a band and a peak over the eyes.
        h.add(new THREE.SphereBufferGeometry(0.107, 26, 12, 0, Math.PI * 2, 0, Math.PI * 0.47), INK.cap, at(0, 0.026, 0.004, 0.97, 0.95, 1.0))
            .add(new THREE.TorusBufferGeometry(0.1045, 0.0055, 6, 26), INK.brim, at(0, 0.037, 0.004, 0.97, 1, 1, Math.PI / 2))
            .add(ball(0.010, 8, 6), INK.brim, at(0, 0.127, 0.004, 1, 0.55, 1))
            .add(new THREE.CylinderBufferGeometry(0.078, 0.083, 0.008, 22), INK.brim, at(0, 0.034, -0.093, 0.98, 1, 0.92, -0.13));
        part('head', h);

        [['lead', 1], ['trail', -1]].forEach(function (a) {
            var n = a[0];
            part(n + 'Upper', new Kit()
                .add(limb(0.031, 0.025, UPPER), INK.skin)
                .add(turned([[0, 0.046], [0.031, 0.036], [0.0455, 0], [0.042, -0.04], [0.039, -0.071], [0.028, -0.073]], 16), INK.shirt)
                .add(new THREE.TorusBufferGeometry(0.0375, 0.0034, 6, 18), INK.trim, at(0, -0.071, 0, 1, 1, 1, Math.PI / 2)));
            part(n + 'Fore', new Kit().add(limb(0.0255, 0.019, FORE), INK.skin));
            // Closed round the grip, which runs along y through the origin.
            var hue = n === 'lead' ? INK.glove : INK.skin, hand = new Kit()
                .add(ball(0.030, 14, 10), hue, at(0, 0, 0, 1, 0.92, 1.05));
            for (var f = 0; f < 4; f++) {
                hand.add(ball(0.0095, 8, 6), hue, at(0.004, 0.0185 - f * 0.0125, -0.026, 1.9, 0.75, 1));
            }
            hand.add(ball(0.0105, 8, 6), hue, at(-a[1] * 0.012, -0.022, -0.017, 0.9, 1.7, 0.9));
            part(n + 'Hand', hand);
            part(n + 'Thigh', new Kit().add(limb(0.053, 0.041, THIGH), INK.trousers));
            part(n + 'Shin', new Kit().add(limb(0.041, 0.031, SHIN - 0.01), INK.trousers)
                .add(new THREE.CylinderBufferGeometry(0.034, 0.037, 0.03, 16), INK.trousers, at(0, -SHIN + 0.005, 0)));
            // Origin at the ankle, toe toward -z, the ground ANKLE below.
            part(n + 'Foot', new Kit()
                .add(ball(0.04, 16, 10), INK.shoe, at(0, -0.017, 0, 0.92, 0.72, 0.95))
                .add(ball(0.04, 16, 10), INK.shoe, at(0, -0.026, -0.05, 0.95, 0.52, 1.25))
                .add(ball(0.026, 12, 8), INK.brim, at(0, -0.010, -0.032, 0.8, 0.5, 1.1))
                .add(new THREE.CylinderBufferGeometry(0.04, 0.04, 0.012, 18), INK.sole, at(0, -0.044, -0.036, 0.98, 1, 1.85)));
        });

        /* Something to stand on where the hole has no ground beside the ball:
           the edge of an island green, a lane over the sea. */
        part('board', new Kit()
            .add(new THREE.BoxBufferGeometry(0.42, 0.022, 0.2), INK.board, at(0, -0.011, -0.02))
            .add(new THREE.BoxBufferGeometry(0.03, 0.03, 0.18), INK.sole, at(0.15, -0.035, -0.02))
            .add(new THREE.BoxBufferGeometry(0.03, 0.03, 0.18), INK.sole, at(-0.15, -0.035, -0.02)));
        J.board.visible = false;
        return { root: root, J: J, mat: mat, yaw: 0, lookUp: 0, t: 0 };
    }

    /* ── posing ────────────────────────────────────────────────────────── */

    var DOWN = null, X = null, Y = null, _s = null;
    function scratch() {
        if (_s) return _s;
        DOWN = V(0, -1, 0); X = V(1, 0, 0); Y = V(0, 1, 0);
        _s = {
            a: V(), b: V(), c: V(), d: V(), e: V(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(),
            m: new THREE.Matrix4(), hip: V(), C0: V(), C: V(), arm: V(), armAxis: V(), clubAxis: V(), H: V(),
            shaft: V(), torso: new THREE.Quaternion(), pelvis: new THREE.Quaternion(), club: new THREE.Quaternion(),
            sh: V(), el: V(), hand: V(), pole: V(), look: V(), look2: V(), head: V()
        };
        return _s;
    }
    function ease(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
    function mix(a, b, t) { return a + (b - a) * t; }

    /* Two bones from `from` to `to`, bending toward `pole`. A reach longer
       than the pair is met by stretching them, never by letting go. */
    function bones(up, low, from, to, l1, l2, pole) {
        var s = _s, d = s.a.copy(to).sub(from), len = Math.max(1e-4, d.length());
        d.multiplyScalar(1 / len);
        var k = Math.max(1, len / ((l1 + l2) * 0.998)), a = l1 * k, b = l2 * k;
        var x = Math.max(-a, Math.min(a, (a * a + len * len - b * b) / (2 * len)));
        var y = Math.sqrt(Math.max(0, a * a - x * x));
        var side = s.b.copy(pole).addScaledVector(d, -pole.dot(d));
        if (side.lengthSq() < 1e-6) side.set(0, 0, -1).addScaledVector(d, d.z);
        side.normalize();
        s.el.copy(from).addScaledVector(d, x).addScaledVector(side, y);
        up.position.copy(from);
        up.quaternion.setFromUnitVectors(DOWN, s.c.copy(s.el).sub(from).normalize());
        up.scale.set(1, k, 1);
        low.position.copy(s.el);
        low.quaternion.setFromUnitVectors(DOWN, s.c.copy(to).sub(s.el).normalize());
        low.scale.set(1, k, 1);
    }

    /* The whole person, for one moment of the swing.

       `o` is { turn: -1 the top … 0 address … +1 the finish (swing.js),
       putt, grip: where the hands hold the club at address, shaft: the unit
       vector up the shaft at address, axis: what the club turns about,
       eye: what to look at once the ball has gone, gone: 0..1 how far the
       ball has, lead / trail: how far the ground under each foot is above
       the ball's, board }, all in golfer heights. The club's hold point and
       turn come back in `out` ({ pos, quat }), so the club is where the
       hands are rather than the other way about. At no turn both are the
       club at address, exactly. */
    function pose(P, o, out) {
        var s = scratch(), J = P.J, t = o.turn, u = Math.abs(t), back = t < 0;
        var arm, wrist, turn, lean = LEAN, on = back ? 0 : u;
        if (o.putt) {
            // A stroke: the shoulders rock and the wrists do nothing.
            arm = t * 0.95; wrist = 0; turn = -t * 0.35;
        } else {
            arm = t * (back ? ARM_BACK : ARM_ON);
            // The wrists set late going back and let go late coming through.
            var w = u * ease(u * 1.35);
            wrist = back ? -w * WRIST_BACK : w * WRIST_ON;
            turn = back ? u * TURN_BACK : -u * TURN_ON;
            lean = LEAN * (back ? 1 - 0.12 * u : 1 - 0.78 * ease(u));
        }
        var breath = Math.sin(P.t * 1.9) * 0.0022 * (1 - ease(u * 6));

        var ground = Math.max(-0.12, Math.min(0.12, (o.lead + o.trail) / 2));
        var footX = o.grip.x, footZ = o.grip.z + REACH - 0.045;
        s.hip.set(footX + (o.putt ? 0 : back ? -0.022 * u : 0.075 * ease(u)),
            HIP + ground + (o.putt ? 0 : 0.012 * ease(on)), o.grip.z + REACH - (o.putt ? 0 : 0.035 * ease(on)));

        // Leaned over from the hips, then turned about the spine.
        s.torso.setFromAxisAngle(X, -lean).multiply(s.q.setFromAxisAngle(Y, turn));
        s.pelvis.setFromAxisAngle(X, -lean * 0.35).multiply(s.q.setFromAxisAngle(Y, turn * (back ? 0.42 : 0.72)));
        J.hips.position.copy(s.hip); J.hips.quaternion.copy(s.pelvis);
        var belt = s.d.set(0, 0.038, 0).applyQuaternion(s.pelvis).add(s.hip);
        J.torso.position.copy(belt); J.torso.quaternion.copy(s.torso);
        J.torso.scale.set(1, 1 + breath, 1 + breath * 4);

        // The middle of the shoulders, now and as it was at address.
        s.C.set(0, 0.19, 0).applyQuaternion(s.torso).add(belt);
        s.C0.set(0, 0.038, 0).applyQuaternion(s.q.setFromAxisAngle(X, -LEAN * 0.35));
        s.C0.add(s.e.set(0, 0.19, 0).applyQuaternion(s.q.setFromAxisAngle(X, -LEAN)));
        s.C0.add(s.e.set(footX, HIP + ground, o.grip.z + REACH));

        // The arms swing about it; the club turns with them and the wrists.
        s.arm.copy(o.grip).sub(s.C0);
        s.armAxis.set(0, s.arm.z, -s.arm.y).normalize();     // aim × up the arms
        /* Both planes stand up as the swing goes on. A true one lays the club
           off behind the golfer, which on a phone is off the screen. */
        var up = o.putt ? 0 : UPRIGHT * ease(u * 1.5);
        s.armAxis.lerp(s.a.set(0, 0, 1), up).normalize();
        s.clubAxis.copy(o.axis).lerp(s.a, up).normalize();
        s.H.copy(s.arm).applyQuaternion(s.q.setFromAxisAngle(s.armAxis, arm)).add(s.C);
        s.club.setFromAxisAngle(s.clubAxis, arm + wrist);
        out.pos.copy(s.H); out.quat.copy(s.club);
        s.shaft.copy(o.shaft).applyQuaternion(s.club);

        [['lead', 1], ['trail', -1]].forEach(function (a) {
            var n = a[0], sg = a[1], foot = o[n] || 0;
            // Lead hand at the butt, trail hand under it.
            s.hand.copy(s.H).addScaledVector(s.shaft, sg * 0.024);
            var hd = J[n + 'Hand'];
            hd.position.copy(s.hand);
            // Knuckles away from the body, the grip through the fist.
            var fx = s.a.copy(s.hand).sub(s.C).normalize();
            fx.addScaledVector(s.shaft, -fx.dot(s.shaft)).normalize().negate();
            var rx = s.b.crossVectors(s.shaft, fx).normalize();
            hd.quaternion.setFromRotationMatrix(s.m.makeBasis(rx, s.shaft, fx));
            s.sh.set(sg * SHOULDER_W, 0.186, -0.004).applyQuaternion(s.torso).add(belt);
            // Elbows point down and a little out; the wrist stops at the fist.
            s.pole.set(sg * 0.45, -0.7, 0.55).applyQuaternion(s.torso);
            s.e.copy(s.sh).sub(s.hand).normalize().multiplyScalar(0.022).add(s.hand);
            bones(J[n + 'Upper'], J[n + 'Fore'], s.sh, s.e, UPPER, FORE, s.pole);

            // The trailing heel comes up as the weight goes across.
            var lift = !back && !o.putt && sg < 0 ? ease(u) : 0;
            var ft = J[n + 'Foot'];
            ft.position.set(footX + sg * STANCE + lift * 0.03, ANKLE + foot + lift * 0.062, footZ - lift * 0.03);
            ft.rotation.set(-lift * 0.85, -sg * 0.22 - lift * 0.75, 0, 'YXZ');
            s.sh.set(sg * HIP_W, -0.024, 0).applyQuaternion(s.pelvis).add(s.hip);
            s.pole.set(sg * 0.25 + lift * 0.9, 0, -1);
            bones(J[n + 'Thigh'], J[n + 'Shin'], s.sh, ft.position, THIGH, SHIN, s.pole);
        });

        // The head stays on the ball until it has gone, then follows it.
        s.head.set(0, 0.246 + 0.082, -0.012).applyQuaternion(
            s.q.setFromAxisAngle(X, -lean * 0.9).multiply(s.q2.setFromAxisAngle(Y, turn * 0.3))).add(belt);
        J.head.position.copy(s.head);
        s.look.set(0, 0, 0).sub(s.head).normalize();
        s.look.y = Math.max(s.look.y, -0.72);
        s.look2.copy(o.eye).sub(s.head).normalize();
        s.look2.y = Math.max(-0.35, Math.min(0.45, s.look2.y));
        s.look2.z = Math.min(s.look2.z, -0.12);              // never round the back
        s.look.lerp(s.look2, ease(o.gone)).normalize();
        var hz = s.look.negate(), hx = s.b.crossVectors(Y, hz).normalize(), hy = s.c.crossVectors(hz, hx);
        J.head.quaternion.setFromRotationMatrix(s.m.makeBasis(hx, hy, hz));

        J.board.visible = !!o.board;
        if (o.board) J.board.position.set(footX, ground, footZ);
    }

    G3.golfer = {
        build: build, pose: pose, HANDS_Y: HANDS_Y, STANCE: STANCE,
        // Where the feet are, from where the hands are.
        FEET: REACH - 0.045
    };
})(window.G3);
