/* The adders in the rough on Tyresö 11: an Easter egg the owner asked for,
   in the strip they drew on the club's map. Nothing announces it.

   A hole with `snakes: [[x, z], ...]` has one asleep, coiled in the grass, at
   each spot. When a ball comes to rest in the rough near one, the two nearest
   come out of the grass to look at it: they rear up, flick their tongues, hiss
   once and slide off home. A strike sends them away at once. They are drawn
   and heard only: physics.js has never heard of them.

   The body is a tube laid along the trail the head has left, so a snake that
   steers its head uncoils, winds and coils again by itself. Sizes are in
   metres and divided by LONG_M, as everything on a real course is. */
window.G3 = window.G3 || {};

(function (G3) {
    'use strict';

    var P = G3.physics;
    var S = G3.snakes = {};
    var RINGS = 60, SIDES = 8, STEP = 0.02;     // STEP: metres between trail points
    var LEN = 1.3, FAT = 0.03, COIL = 0.07;    // metres: length, half width, the coil's inner radius
    var TURN = 0.074;                           // metres between one turn of the coil and the next
    var REACH = 11;                             // metres from a snake that wake it
    var WAIT = 2.2, LOOK = 9;                   // seconds: ball at rest before they come, and how long they stay
    var SEEN = 14;                              // units from the camera that one is drawn at
    // Adders: the grey ones are males, the brown ones females.
    var SKIN = [[0x6b6d62, 0x141312], [0x6e4c2e, 0x28170d], [0x74715f, 0x1b1714]];

    var list = [], hole = null, M = 1, rest = 0, seenAt = null, guests = 0;

    function groundAt(x, z) { return P.surfaceTop(hole, x, z); }
    function rough(x, z) {
        var g = groundAt(x, z);
        return !!(g && g.pad.kind === 'rough');
    }

    function push(s) {
        var g = groundAt(s.x, s.z);
        if (g) s.y = g.y;
        s.trail.unshift({ x: s.x, y: s.y, z: s.z });
        if (s.trail.length > LEN / STEP + 3) s.trail.pop();
    }
    // The head goes one STEP on. `wind` is how far it swings from side to side.
    function crawl(s, wind) {
        s.dist += STEP;
        var a = s.yaw + wind * Math.sin(s.dist * 15);
        s.x += Math.sin(a) * STEP * M;
        s.z += Math.cos(a) * STEP * M;
        push(s);
    }
    // One STEP of a coil that opens as it goes, so no turn lies on the last.
    function curl(s) {
        s.yaw += STEP / (COIL + s.turned * TURN / (Math.PI * 2));
        s.turned += STEP / (COIL + s.turned * TURN / (Math.PI * 2));
        crawl(s, 0);
    }
    function sleepAt(s, x, z) {
        s.x = x; s.z = z;
        s.trail = [];
        s.turned = 0;
        s.mode = 'sleep';
        s.rear = 0;
        s.sink = 0;
        for (var i = 0; i < LEN / STEP + 3; i++) curl(s);
        s.dirty = true;
    }

    function skin(n) {
        var c = new Float32Array((RINGS * SIDES) * 3), lo = new THREE.Color(SKIN[n % SKIN.length][0]);
        var dark = new THREE.Color(SKIN[n % SKIN.length][1]), i, k, at = 0;
        for (i = 0; i < RINGS; i++) for (k = 0; k < SIDES; k++) {
            // k = 0 is the middle of the back; the zigzag swings to either side of it.
            var side = i % 4 < 2 ? 1 : SIDES - 1, back = k === 0 || k === side;
            var q = back ? dark : lo, shade = k > 2 && k < SIDES - 2 ? 0.6 : 1;
            c[at++] = q.r * shade; c[at++] = q.g * shade; c[at++] = q.b * shade;
        }
        return c;
    }
    function make(group, n) {
        var geo = new THREE.BufferGeometry(), idx = [], i, k;
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3));
        geo.setAttribute('color', new THREE.BufferAttribute(skin(n), 3));
        for (i = 0; i < RINGS - 1; i++) for (k = 0; k < SIDES; k++) {
            var a = i * SIDES + k, b = i * SIDES + (k + 1) % SIDES;
            idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
        }
        geo.setIndex(idx);
        var g = new THREE.Group(), body = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
        g.name = 'snake';
        body.frustumCulled = false;             // its box moves with every frame
        body.castShadow = body.receiveShadow = true;
        g.add(body);

        var head = new THREE.Group(), ball = new THREE.SphereGeometry(1, 10, 8);
        var cols = SKIN[n % SKIN.length];
        function lump(hex, x, y, z, sx, sy, sz) {
            var m = new THREE.Mesh(ball, new THREE.MeshLambertMaterial({ color: hex }));
            m.position.set(x, y, z);
            m.scale.set(sx, sy, sz);
            m.castShadow = m.receiveShadow = true;
            head.add(m);
        }
        lump(cols[0], 0, 0, 0.012, 0.027, 0.018, 0.038);
        lump(cols[0], 0, -0.003, 0.038, 0.018, 0.013, 0.022);
        lump(cols[1], 0, 0.012, 0, 0.014, 0.009, 0.026);
        lump(0xc23a1c, 0.019, 0.007, 0.028, 0.006, 0.006, 0.006);
        lump(0xc23a1c, -0.019, 0.007, 0.028, 0.006, 0.006, 0.006);
        var tongue = new THREE.Group(), red = new THREE.MeshBasicMaterial({ color: 0x8e1420 });
        [[0, 0.02, 0, 0.04], [0.005, 0.048, 0.4, 0.022], [-0.005, 0.048, -0.4, 0.022]].forEach(function (q) {
            var m = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.002, q[3]), red);
            m.position.set(q[0], 0, q[1]);
            m.rotation.y = q[2];
            tongue.add(m);
        });
        tongue.position.set(0, -0.004, 0.055);
        head.add(tongue);
        head.scale.setScalar(M);
        g.add(head);
        group.add(g);
        return { g: g, body: body, head: head, tongue: tongue, ph: n * 2.3, dist: n, yaw: n * 1.9, y: 0 };
    }

    var _p = [];
    function draw(s) {
        var pos = s.body.geometry.attributes.position, nor = s.body.geometry.attributes.normal;
        var turf = G3.render.grassHeight('rough'), i, k, at = 0, last = s.trail.length - 1;
        // Asleep it lies down among the blades; awake it rides over them.
        var lie = turf * (0.35 + 0.4 * s.up) - s.sink * (turf + 0.05 * M) + FAT * M;
        for (i = 0; i < RINGS; i++) {
            var u = i / (RINGS - 1), f = Math.min(last, u * LEN / STEP + s.part), a = s.trail[Math.floor(f)], b = s.trail[Math.min(last, Math.floor(f) + 1)];
            var w = f - Math.floor(f), up = Math.max(0, 1 - u / 0.24);
            var q = _p[i] || (_p[i] = {});
            q.x = a.x + (b.x - a.x) * w;
            q.z = a.z + (b.z - a.z) * w;
            q.y = a.y + (b.y - a.y) * w + lie + s.rear * 0.2 * M * up * up * (3 - 2 * up);
            // A neck behind the head, full in the middle, a tail to a point.
            q.r = FAT * M * Math.min(1, 0.62 + u * 3) * Math.min(1, (1 - u) * 3.2 + 0.05);
        }
        for (i = 0; i < RINGS; i++) {
            var c = _p[i], n0 = _p[Math.max(0, i - 1)], n1 = _p[Math.min(RINGS - 1, i + 1)];
            var tx = n0.x - n1.x, ty = n0.y - n1.y, tz = n0.z - n1.z, tl = Math.hypot(tx, ty, tz) || 1;
            tx /= tl; ty /= tl; tz /= tl;
            var fl = Math.hypot(tx, tz) || 1, sx = tz / fl, sz = -tx / fl;
            var ux = -ty * tx / fl, uy = fl, uz = -ty * tz / fl;
            for (k = 0; k < SIDES; k++) {
                var ang = k / SIDES * Math.PI * 2, cu = Math.cos(ang), cs = Math.sin(ang);
                var nx = ux * cu + sx * cs, ny = uy * cu, nz = uz * cu + sz * cs;
                nor.array[at] = nx; nor.array[at + 1] = ny; nor.array[at + 2] = nz;
                pos.array[at++] = c.x + nx * c.r;
                pos.array[at++] = c.y + ny * c.r;
                pos.array[at++] = c.z + nz * c.r;
            }
        }
        pos.needsUpdate = nor.needsUpdate = true;
        var h = _p[0], h1 = _p[2];
        s.head.position.set(h.x, h.y, h.z);
        var yaw = Math.atan2(h.x - h1.x, h.z - h1.z);
        if (s.eye) {
            var d = Math.atan2(s.eye.x - h.x, s.eye.z - h.z) - yaw;
            yaw += Math.atan2(Math.sin(d), Math.cos(d)) * s.rear;
        }
        s.head.rotation.set(s.rear * 0.35, yaw, 0, 'YXZ');
    }

    // Two flicks and a rest, each snake in its own time.
    function flick(s, t) {
        var a = (t + s.ph) % (s.mode === 'look' ? 1.3 : 4.5);
        s.tongue.visible = a < 0.5;
        s.tongue.scale.z = Math.max(0.01, Math.abs(Math.sin(a / 0.5 * Math.PI * 2)));
        s.tongue.rotation.x = Math.sin(a * 50) * 0.3;
    }

    function steer(s, x, z, dt, rate) {
        var d = Math.atan2(x - s.x, z - s.z) - s.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        s.yaw += Math.max(-rate * dt, Math.min(rate * dt, d));
        return Math.hypot(x - s.x, z - s.z) / M;
    }
    function move(s, metres, wind) {
        s.run += metres;
        while (s.run >= STEP) { s.run -= STEP; crawl(s, wind); }
        s.part = 1 - s.run / STEP;
    }

    /* Out of the grass a little way past the ball, one on each side of the
       line the player is looking down, and never on that line. */
    function invite(ball, cam) {
        var vx = ball.x - cam.x, vz = ball.z - cam.z, vl = Math.hypot(vx, vz) || 1, n = 0;
        vx /= vl; vz /= vl;
        function by(ahead, side) { return { x: ball.x + (vx * ahead + vz * side) * M, z: ball.z + (vz * ahead - vx * side) * M }; }
        list.filter(function (s) { return s.mode === 'sleep'; }).sort(function (a, b) {
            return Math.hypot(a.home[0] - ball.x, a.home[1] - ball.z) - Math.hypot(b.home[0] - ball.x, b.home[1] - ball.z);
        }).slice(0, 2).forEach(function (s, i) {
            var side = i ? -1 : 1, from = by(1.9 + i * 0.5, side * 1.3), to = by(0.7 + i * 0.25, side * (0.3 + i * 0.1));
            if (!rough(from.x, from.z) || !rough(to.x, to.z)) return;
            s.x = from.x; s.z = from.z;
            s.yaw = Math.atan2(from.x - to.x, from.z - to.z) + Math.PI;
            s.trail = [];
            // Its tail lies out behind it, still under the grass.
            var bx = Math.sin(s.yaw) * LEN * M, bz = Math.cos(s.yaw) * LEN * M;
            s.x -= bx; s.z -= bz;
            for (var k = 0; k < LEN / STEP + 3; k++) crawl(s, 0.75);
            s.to = to; s.back = from; s.eye = { x: ball.x, z: ball.z };
            s.mode = 'come'; s.t = -i * 1.6; s.sink = 1; s.run = 0; s.hissed = false;
            n++;
        });
        return n;
    }

    function step(s, dt) {
        s.t += dt;
        if (s.t < 0) return;
        if (s.mode === 'come') {
            s.sink = Math.max(0, s.sink - dt / 0.8);
            s.up = 1;
            var left = steer(s, s.to.x, s.to.z, dt, 2.5);
            move(s, Math.min(0.55, 0.15 + left * 0.6) * dt, 0.75);
            if (left < 0.07 || s.t > 9) { s.mode = 'look'; s.t = 0; }
        } else if (s.mode === 'look') {
            s.rear = Math.min(1, s.rear + dt / 0.7);
            if (!s.hissed && s.rear > 0.6) {
                s.hissed = true;
                if (G3.audio && G3.audio.hiss) G3.audio.hiss();
            }
            if (s.t > LOOK) leave(s, 0.5);
        } else if (s.mode === 'go') {
            s.rear = Math.max(0, s.rear - dt / 0.35);
            steer(s, s.back.x, s.back.z, dt, 5);
            move(s, s.speed * dt, 0.7);
            if (s.t > 2.6 / s.speed * 0.55) s.sink += dt / 0.8;
            if (s.sink >= 1) { sleepAt(s, s.home[0], s.home[1]); s.up = 0; s.eye = null; return; }
        }
        s.dirty = true;
    }
    function leave(s, speed) {
        if (s.mode === 'go') { s.speed = Math.max(s.speed, speed); return; }
        s.mode = 'go'; s.t = 0; s.speed = speed;
    }

    S.build = function (group, h) {
        list = []; hole = null; rest = 0; seenAt = null; guests = 0;
        if (!h || !h.snakes || !h.snakes.length) return;
        hole = h;
        M = 1 / G3.CONFIG.LONG_M;
        h.snakes.forEach(function (p, n) {
            if (!rough(p[0], p[1])) return;
            var s = make(group, n);
            s.home = p; s.up = 0; s.part = 0; s.run = 0;
            sleepAt(s, p[0], p[1]);
            draw(s);
            list.push(s);
        });
    };

    S.update = function (dt, t, world, camera) {
        if (!list.length || !camera) return;
        var b = world && world.hole === hole ? world.ball : null, cam = camera.position, i, s;
        dt = Math.min(dt || 0, 0.05);
        if (b && world.moving) {
            rest = 0;
            for (i = 0; i < list.length; i++) if (list[i].mode === 'come' || list[i].mode === 'look') leave(list[i], 1.5);
        } else if (b && !(seenAt && seenAt.x === b.x && seenAt.z === b.z)) {
            // Once a lie, and only once the camera has come down to the ball.
            var near = list.some(function (q) { return Math.hypot(q.home[0] - b.x, q.home[1] - b.z) < REACH * M; });
            rest = near && Math.hypot(cam.x - b.x, cam.y - b.y, cam.z - b.z) < 2.6 && rough(b.x, b.z) ? rest + dt : 0;
            if (rest > WAIT) {
                seenAt = { x: b.x, z: b.z };
                guests += invite(b, cam);
            }
        }
        for (i = 0; i < list.length; i++) {
            s = list[i];
            if (s.mode !== 'sleep') step(s, dt);
            s.g.visible = s.sink < 1 && Math.hypot(cam.x - s.x, cam.y - s.y, cam.z - s.z) < SEEN;
            if (!s.g.visible) continue;
            if (s.dirty) { draw(s); s.dirty = false; }
            flick(s, t);
        }
    };

    // What they are doing, for the tests.
    S.census = function () {
        return { asleep: list.filter(function (s) { return s.mode === 'sleep'; }).length, all: list.length, guests: guests,
            modes: list.map(function (s) { return s.mode; }), at: list.map(function (s) { return { x: s.x, y: s.y, z: s.z }; }) };
    };
})(window.G3);
