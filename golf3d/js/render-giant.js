/* The giant on Long Ling (courses.js → `hole.giant`, physics.rideGiant): a
   man of stacked boulders in a kilt, with a torn-up pine for a club. Legs,
   trunk, head, two arms and the club are a mesh each. One lever swings from
   between his shoulders through the ball (`lever`), the club breaks at the
   hands, and the arms are stretched from the shoulders to wherever they are. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics, G = P.GIANT;
    var S = [3.5, 6.7, 0], ARM = 3.1, CLUB = 4.05, HIP = [4.3, 4.2, 0];
    var DROP = Math.hypot(S[0], S[1] - 0.45), DX = -S[0] / DROP, DY = -(S[1] - 0.45) / DROP;

    function rnd(k) { var s = Math.sin(k * 73.3 + 9.1) * 43758.5453; return s - Math.floor(s); }
    var seed = 1, r = 0, MOSS = new THREE.Color(0x5f7434).convertSRGBToLinear();
    /* A boulder: a ball with flats knocked off it, worn round again. Moss lies
       on what faces up. */
    function stone(H, x, y, z, rx, ry, rz, moss) {
        var g = new THREE.SphereGeometry(1, 18, 13), p = g.attributes.position, v = new THREE.Vector3(), n = new THREE.Vector3(), cuts = [], i, k, d, from = H.p.length / 3;
        for (i = 0; i < 9; i++) cuts.push([new THREE.Vector3(rnd(seed++) - 0.5, rnd(seed++) - 0.5, rnd(seed++) - 0.5).normalize(), 0.74 + 0.16 * rnd(seed++)]);
        for (i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i);
            for (k = 0; k < cuts.length; k++) { d = v.dot(cuts[k][0]) - cuts[k][1]; if (d > 0) v.addScaledVector(cuts[k][0], -d * 0.86); }
            d = 1 + 0.025 * Math.sin(v.x * 9 + seed) * Math.sin(v.y * 8) * Math.sin(v.z * 10);
            p.setXYZ(i, v.x * rx * d, v.y * ry * d, v.z * rz * d);
        }
        g.computeVertexNormals();
        // The seam and the poles of the ball, sewn.
        var N = g.attributes.normal, W = 19;
        for (k = 0; k < 14; k++) { n.fromBufferAttribute(N, k * W).add(v.fromBufferAttribute(N, k * W + 18)).normalize(); N.setXYZ(k * W, n.x, n.y, n.z); N.setXYZ(k * W + 18, n.x, n.y, n.z); }
        k = 0.86 + 0.24 * rnd(seed++);
        H.add(g, new THREE.Color(0xb4aea2).multiplyScalar(k).getHex(), new THREE.Matrix4().setPosition(x, y, z), [0.55 * (rx + rz) / 1.4, 0.4 * ry]);
        for (i = from; i < H.p.length / 3; i++) {
            d = Math.max(0, Math.min(1, (H.n[i * 3 + 1] - 0.55 + 0.25 * Math.sin(H.p[i * 3] * 5 + H.p[i * 3 + 2] * 6)) * 2.6)) * (moss === undefined ? 0.8 : moss);
            H.c[i * 3] += (MOSS.r - H.c[i * 3]) * d; H.c[i * 3 + 1] += (MOSS.g - H.c[i * 3 + 1]) * d; H.c[i * 3 + 2] += (MOSS.b - H.c[i * 3 + 2]) * d;
        }
    }
    function tartan() {
        var c = document.createElement('canvas'), x = (c.width = c.height = 128, c.getContext('2d')), i;
        x.fillStyle = '#7c1f22'; x.fillRect(0, 0, 128, 128);
        [[10, 34, 'rgba(18,44,34,0.72)'], [74, 34, 'rgba(18,44,34,0.72)'], [22, 5, 'rgba(8,12,20,0.7)'], [90, 5, 'rgba(8,12,20,0.7)'], [58, 3, 'rgba(236,196,84,0.8)'], [120, 3, 'rgba(238,236,224,0.7)']].forEach(function (s) {
            x.fillStyle = s[2]; x.fillRect(s[0], 0, s[1], 128); x.fillRect(0, s[0], 128, s[1]);
        });
        x.fillStyle = 'rgba(0,0,0,0.10)'; for (i = 0; i < 128; i += 3) x.fillRect(0, i, 128, 1);
        var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
        return t;
    }
    function kilt() {
        var n = 96, g = new THREE.CylinderGeometry(1.3, 1.95, 2.15, n, 5, true), p = g.attributes.position, uv = g.attributes.uv, i, a, r, k;
        for (i = 0; i < p.count; i++) {
            a = Math.atan2(p.getZ(i), p.getX(i)); k = (1.075 - p.getY(i)) / 2.15; r = Math.hypot(p.getX(i), p.getZ(i));
            // Pleats all round but on the apron in front, and a hem that hangs unevenly.
            var pleat = Math.min(1, Math.abs(Math.abs(a) - Math.PI) * 1.4), saw = ((a / (2 * Math.PI) * 26) % 1 + 1) % 1;
            r *= 1 + 0.09 * k * pleat * (saw - 0.5);
            p.setXYZ(i, Math.cos(a) * r, p.getY(i) - 0.06 * k * Math.sin(a * 5), Math.sin(a) * r);
            uv.setXY(i, uv.getX(i) * 6, uv.getY(i) * 1.3);
        }
        g.computeVertexNormals();
        var m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tartan(), side: THREE.DoubleSide }));
        m.position.set(HIP[0], 3.35, 0); m.castShadow = m.receiveShadow = true;
        return m;
    }

    DW.addGiant = function (group, q) {
        var g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ map: DW.graniteMap(), vertexColors: true }), H = new DW.Heap(), i, a, o = {};
        seed = 1;
        g.position.set(q.x, q.y, q.z); g.rotation.y = Math.atan2(q.tx - q.x, q.tz - q.z);
        [-1, 1].forEach(function (k) {
            var z = k * G.foot;
            stone(H, 3.75, 0.3, z * 1.05, 1.05, 0.5, 0.66); stone(H, 4.25, 1.15, z, 0.62, 0.75, 0.62); stone(H, 4.2, 2.15, z * 0.95, 0.66, 0.72, 0.64);
            stone(H, 4.25, 3.1, z * 0.72, 0.6, 0.8, 0.6, 0);
        });
        g.add(H.mesh(mat), kilt());

        // The trunk, from the hips. He faces -x.
        H = new DW.Heap();
        stone(H, 0.05, 0.75, 0, 1.3, 1.0, 1.42, 0.2); stone(H, -0.35, 1.95, -0.62, 1.2, 1.15, 1.2, 0.6); stone(H, -0.35, 2.0, 0.66, 1.2, 1.1, 1.15, 0.6);
        stone(H, 0.35, 2.75, 0, 0.95, 0.8, 1.35); stone(H, -0.5, 2.85, -1.72, 0.86, 0.78, 0.8); stone(H, -0.5, 2.9, 1.72, 0.84, 0.8, 0.82);
        H.add(new THREE.TorusGeometry(1.36, 0.16, 8, 30), 0x4a3524, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.12, 0));
        H.add(new THREE.BoxGeometry(0.14, 0.5, 0.62), 0xc9a24a, new THREE.Matrix4().setPosition(-1.5, 0.12, 0));
        o.trunk = H.mesh(mat); o.trunk.position.set(HIP[0], HIP[1], HIP[2]); g.add(o.trunk);

        // The head, from the neck: brow, nose, cheeks, and a beard and a bonnet of heather.
        H = new DW.Heap();
        stone(H, 0, 0.65, 0, 0.78, 0.86, 0.74, 0.3); stone(H, -0.62, 1.0, 0, 0.32, 0.2, 0.62, 0.9); stone(H, -0.84, 0.66, 0, 0.26, 0.34, 0.17, 0);
        stone(H, -0.52, 0.5, -0.4, 0.3, 0.24, 0.25, 0); stone(H, -0.52, 0.5, 0.4, 0.3, 0.24, 0.25, 0); stone(H, 0, 0.6, -0.78, 0.2, 0.28, 0.12, 0); stone(H, 0, 0.6, 0.78, 0.2, 0.28, 0.12, 0);
        // Sockets, for the eyes to sit in.
        [-0.25, 0.25].forEach(function (z) { H.add(new THREE.SphereGeometry(0.15, 10, 8), 0x2b2824, new THREE.Matrix4().makeScale(0.7, 1, 1.15).setPosition(-0.66, 0.77, z)); });
        for (i = 0; i < 110; i++) {       // the beard in locks, then clumps of heather on top
            var up = i > 71, u = rnd(i + 500), v = rnd(i + 560), m4 = new THREE.Matrix4(), L;
            if (up) {
                a = u * 6.28; r = 0.72 * Math.sqrt(v);
                H.add(new THREE.SphereGeometry(0.16 + 0.1 * rnd(i + 70), 6, 5), [0x7b5a86, 0x8f6a94, 0x55663a, 0x6a4c78][i % 4], m4.setPosition(0.12 + Math.cos(a) * r, 1.5 - 0.42 * v, Math.sin(a) * r * 0.95));
            } else {
                a = (u - 0.5) * 2.7; r = 0.62 + 0.1 * v; L = (1.0 - 0.42 * Math.abs(a)) * (0.75 + 0.4 * v);
                H.beam([-r * Math.cos(a), 0.42 - 0.12 * v, r * Math.sin(a)], [-(r + 0.12) * Math.cos(a) - 0.05, 0.42 - L, (r * 0.78) * Math.sin(a)], 0.085, 0.02, [0x9a6a3a, 0x84582e, 0xb07a44, 0x74502c][i % 4], 6);
            }
        }
        o.head = H.mesh(mat);
        var eyes = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial({ color: 0xf0a030 })), e2 = eyes.clone();
        eyes.position.set(-0.7, 0.77, -0.25); e2.position.set(-0.7, 0.77, 0.25);
        o.head.add(eyes, e2);
        g.add(o.head);

        // An arm along +y, one unit long, and drawn out to length.
        o.arms = [-1, 1].map(function () {
            H = new DW.Heap();
            stone(H, 0, 0.28, 0, 0.52, 0.3, 0.52, 0.2); stone(H, 0, 0.66, 0, 0.44, 0.27, 0.44, 0.2); stone(H, 0, 0.98, 0, 0.42, 0.13, 0.42, 0);
            var m = H.mesh(mat); g.add(m); return m;
        });

        // The club: a pine by the thin end, its root for a head.
        H = new DW.Heap();
        H.beam([0, -0.7, 0], [0, CLUB, 0], 0.27, 0.17, 0x6e5138, 9);
        [[0.9, 0.4], [1.6, 2.2], [2.3, 4.1], [2.8, 5.4]].forEach(function (b) { H.beam([0, b[0], 0], [0.42 * Math.cos(b[1]), b[0] - 0.16, 0.42 * Math.sin(b[1])], 0.05, 0.08, 0x7d6044, 6); });
        H.add(new THREE.SphereGeometry(0.62, 12, 9), 0x5c4430, new THREE.Matrix4().makeScale(0.95, 0.72, 1.05).setPosition(0, CLUB + 0.05, 0));
        for (i = 0; i < 15; i++) {
            a = i / 15 * 6.28 + rnd(i + 30); r = 0.75 + 0.3 * rnd(i + 60);
            var yy = CLUB + 0.05 + 0.45 * (rnd(i + 90) - 0.3);
            H.beam([Math.cos(a) * 0.4, CLUB, Math.sin(a) * 0.4], [Math.cos(a) * r, yy, Math.sin(a) * r], 0.035, 0.1, 0x68503a, 5);
        }
        o.club = H.mesh(mat); g.add(o.club);
        [o.trunk, o.head, o.arms[0], o.arms[1], o.club, eyes, e2].forEach(function (m) { m.userData.moves = true; });
        g.userData.moves = true;
        group.add(g);
        o.q = q; o.yaw = g.rotation.y; o.t = 99; o.look = 0;
        R.giant = o;
        DW.stepGiant({ time: 0, ball: { x: q.x, y: q.y, z: q.z } });
    };

    // [seconds, the lever's angle, the club's on top of it]: back, a pause, through, and down again.
    var KEYS = [[0.5, -0.1, 0], [1.9, -2.15, -1.05], [G.hit - 0.62, -2.3, -1.25], [G.hit - 0.2, -1.05, -1.1], [G.hit, 0, 0], [G.hit + 0.18, 1.0, 0.35], [G.hit + 0.6, 2.35, 1.2], [G.hit + 2.4, 2.25, 1.15], [G.hit + 4.4, -0.1, 0]];
    function pose(t) {
        var i, a, b, u;
        if (t <= KEYS[0][0] || t >= KEYS[KEYS.length - 1][0]) return [KEYS[0][1], 0];
        for (i = 1; KEYS[i][0] < t; i++);
        a = KEYS[i - 1]; b = KEYS[i]; u = (t - a[0]) / (b[0] - a[0]);
        // Through the ball at full pace; eased everywhere else.
        if (i === 3) u = u * u; else if (i === 6) u = 1 - (1 - u) * (1 - u); else if (i < 3 || i > 6) u = u * u * (3 - 2 * u);
        return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
    }
    function along(a, L, from) { var c = Math.cos(a) * L; return new THREE.Vector3(from.x + DX * c, from.y + DY * c, from.z + Math.sin(a) * L); }
    var UP = new THREE.Vector3(0, 1, 0);
    function lay(m, A, B, stretch) {
        var d = B.clone().sub(A), L = d.length();
        m.position.copy(A); m.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / L)); if (stretch) m.scale.set(1, L, 1);
    }
    DW.stepGiant = function (world) {
        var o = R.giant, w = world.aboard, now = performance.now() / 1000, dt = Math.min(0.1, now - (o.now || now)), p, a, turn, c = o.q, b = world.ball || c;
        o.now = now;
        if (w) o.t = w.t; else o.t = o.t < G.hit - 0.05 ? 99 : o.t + dt;
        p = pose(o.t); a = p[0];
        var idle = o.t > 90 || o.t < 0.5, breath = Math.sin(now * 1.1);
        turn = 0.42 * Math.max(-1.6, Math.min(1.6, a));
        o.trunk.rotation.set(0, turn, 0.1 + 0.012 * breath);
        o.trunk.updateMatrix();
        var from = new THREE.Vector3(S[0], S[1] + 0.03 * breath, 0), hand = along(a, ARM, from), head = along(a + p[1], CLUB, hand);
        lay(o.club, hand, head);
        o.arms.forEach(function (m, i) { lay(m, new THREE.Vector3(-0.62, 2.75, i ? 1.62 : -1.62).applyMatrix4(o.trunk.matrix), hand.clone().add(new THREE.Vector3(0.05, 0.1, i ? 0.12 : -0.12)), true); });
        o.head.position.copy(new THREE.Vector3(-0.72, 3.35, 0).applyMatrix4(o.trunk.matrix));
        // He watches the ball, as far round as his neck goes.
        var dx = b.x - c.x, dz = b.z - c.z, s = Math.sin(o.yaw), k = Math.cos(o.yaw), lx = dx * k - dz * s - HIP[0], lz = dx * s + dz * k;
        var look = Math.max(-1.35, Math.min(1.35, Math.atan2(lz, -lx))), nod = Math.min(0.7, Math.atan2(7, Math.hypot(lx, lz)));
        o.look += (look - o.look) * Math.min(1, dt * 3.5); o.nod = (o.nod || 0) + (nod - (o.nod || 0)) * Math.min(1, dt * 3.5);
        o.head.rotation.set(0, o.look, idle || o.t < G.hit + 0.2 ? o.nod : o.nod * 0.6, 'YXZ');
    };
})();
