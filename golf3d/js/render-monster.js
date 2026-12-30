/* The monster in the loch (courses.js → `hole.monster`, physics.rideMonster):
   three humps that rise and sink on the hole's clock, a neck with a head that
   watches the ball, and the tip of a tail. The humps are where the physics has
   them; the rest is only for looking at. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics;

    function hash(a, b) { var n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); }
    function noise(x, y) {
        var i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
        f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
        return (hash(i, j) * (1 - f) + hash(i + 1, j) * f) * (1 - g) + (hash(i, j + 1) * (1 - f) + hash(i + 1, j + 1) * f) * g;
    }
    function mix(a, b, t) { t = Math.max(0, Math.min(1, t)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
    function rgb(h) { var c = DW.lin(h); return [c.r, c.g, c.b]; }

    /* Skin over a line of points: `line(u)` gives [x, y, z], `fat(u)` how thick
       it is there. The back is dark and blotched, the belly pale. */
    function limb(line, fat, n, m, seed, belly) {
        var pos = [], col = [], idx = [], i, j, BACK = rgb(0x507c60), DARK = rgb(0x2d4d3e), PALE = rgb(0xb3b98a);
        for (i = 0; i <= n; i++) {
            var u = i / n, p = line(u), a = line(Math.max(0, u - 0.01)), b = line(Math.min(1, u + 0.01)), r = fat(u);
            var t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
            // Side is level; up is whatever is left, turned to the back of the bend.
            var side = belly ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1), up = new THREE.Vector3().crossVectors(side, t).normalize();
            if (!belly && up.y < 0) up.negate();
            for (j = 0; j <= m; j++) {
                var w = (j % m) / m * 2 * Math.PI, cu = Math.cos(w), su = Math.sin(w), blot = noise(u * 9 + seed * 7, (cu + 1) * 2.2 + su), rr = r * (1 + 0.07 * (noise(u * 22 + seed, w * 3) - 0.5));
                // A low ridge of knobs down the middle of the back.
                rr += cu > 0.94 ? r * 0.13 * Math.max(0, Math.sin(u * n * 0.9)) : 0;
                pos.push(p[0] + up.x * cu * rr + side.x * su * rr, p[1] + up.y * cu * rr + side.y * su * rr, p[2] + up.z * cu * rr + side.z * su * rr);
                var c = mix(BACK, DARK, (blot - 0.42) * 3.2); c = mix(c, PALE, (-cu - 0.2) * 1.5);
                col.push(c[0], c[1], c[2]);
            }
        }
        for (i = 0; i < n; i++) for (j = 0; j < m; j++) { var k = i * (m + 1) + j; idx.push(k, k + 1, k + m + 1, k + 1, k + m + 2, k + m + 1); }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx); g.computeVertexNormals();
        return g;
    }
    // 0 to 1 the way a ball closes, for the end of a limb.
    function dome(v) { v = 1 - Math.min(1, v); return Math.sqrt(1 - v * v); }
    function ringMap() {
        var c = document.createElement('canvas'), x = (c.width = c.height = 128, c.getContext('2d')), i;
        for (i = 0; i < 150; i++) {
            var a = hash(i, 1) * 6.283, r = 36 + 22 * hash(i, 2) * hash(i, 5);
            x.strokeStyle = 'rgba(255,255,255,' + (0.1 + 0.4 * hash(i, 3)) + ')'; x.lineWidth = 1 + 2 * hash(i, 4);
            x.beginPath(); x.arc(64, 64, r, a, a + 0.2 + 0.6 * hash(i, 6)); x.stroke();
        }
        return new THREE.CanvasTexture(c);
    }

    DW.addMonster = function (group, q) {
        var skin = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x39423f, shininess: 28, side: THREE.DoubleSide }), H = P.HUMP;
        var foamMap = ringMap(), M = { q: q, humps: [], foam: [], hit: [], vy: 0, yaw: 0, pitch: 0, start: 0 };
        function put(g, x, y, z) {
            var m = new THREE.Mesh(g, skin);
            m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; m.userData.moves = true;
            group.add(m);
            return m;
        }
        function foam(x, z, w, d) {
            var m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: foamMap, transparent: true, depthWrite: false, opacity: 0.6 }));
            m.rotation.x = -Math.PI / 2; m.position.set(x, q.y + 0.04, z); m.scale.set(w, d, 1);
            m.raycast = function () {}; m.userData.moves = true; m.renderOrder = 3;
            group.add(m); M.foam.push(m);
            return m;
        }
        q.at.forEach(function (x, i) {
            // The top of the middle of it is at the mesh's own height, as humpTop has it.
            var fat = 0.86 - 0.07 * i;
            M.humps.push(put(limb(function (u) { var d = (u - 0.5) * 5.6; return [d, -fat - H.drop * d * d / (H.half * H.half), 0.12 * Math.sin(d + i)]; },
                function (u) { return fat * (1 - 0.35 * Math.pow(Math.abs(u - 0.5) * 2, 2)); }, 30, 18, i + 1), x, q.y, q.z));
            M.hit.push(9);
            foam(x, q.z, 2.6, 1.7);
        });
        // The neck: up out of the water in a swan's bend, the head over towards the tee.
        var neck = new THREE.Group();
        neck.position.set(q.neck, q.y, q.z);
        var bend = new THREE.CatmullRomCurve3([[1.5, -2.2, 0], [0.75, -0.5, 0.15], [-0.2, 1.1, 0.35], [-0.42, 2.6, 0.35], [-0.12, 4.0, 0], [0, 4.92, -0.7]].map(function (v) { return new THREE.Vector3(v[0], v[1], v[2]); }));
        var nm = new THREE.Mesh(limb(function (u) { var v = bend.getPoint(u); return [v.x, v.y, v.z]; }, function (u) { return 0.8 - 0.52 * Math.pow(u, 0.62) + 0.05 * u; }, 34, 18, 9, true), skin);
        nm.castShadow = nm.receiveShadow = true; neck.add(nm);
        var head = new THREE.Group(); head.position.set(0, 4.98, -0.8); neck.add(head);
        // The head looks along -z: a long soft muzzle, a brow over each eye, two small horns.
        var skull = new THREE.Mesh(limb(function (u) { return [0, 0.1 + 0.1 * Math.sin(u * 3) - 0.16 * u, 0.45 - 1.75 * u]; },
            function (u) { return 0.01 + 0.47 * Math.pow(Math.sin(Math.PI * (u * 0.62 + 0.2)), 0.8) * (1 - 0.25 * u) * dome(u / 0.22) * dome((1 - u) / 0.2); }, 26, 18, 12, true), skin);
        skull.castShadow = true; head.add(skull);
        function ball(r, color, x, y, z, sx, sy, sz, shine) {
            var m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), new THREE.MeshPhongMaterial({ color: DW.lin(color), specular: shine ? 0xaaaaaa : 0x222222, shininess: shine ? 90 : 20 }));
            m.position.set(x, y, z); m.scale.set(sx || 1, sy || 1, sz || 1); head.add(m); return m;
        }
        [-1, 1].forEach(function (s) {
            ball(0.13, 0xe8d58a, s * 0.3, 0.3, -0.3, 1, 1, 1, true);
            ball(0.075, 0x101410, s * 0.352, 0.315, -0.375, 1, 1.25, 1, true);
            ball(0.155, 0x35584a, s * 0.29, 0.375, -0.25, 1.05, 0.6, 1.1);
            ball(0.045, 0x14201a, s * 0.12, 0.17, -1.17);
            ball(0.07, 0xb3b98a, s * 0.17, 0.62, 0.12, 0.8, 2.4, 0.8);
        });
        var smile = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.018, 6, 26, Math.PI), new THREE.MeshBasicMaterial({ color: DW.lin(0x16241d) }));
        smile.position.set(0, -0.04, -0.86); smile.rotation.set(Math.PI / 2, 0, Math.PI, 'XYZ'); smile.scale.set(0.9, 1.3, 1); head.add(smile);
        neck.userData.moves = true;
        group.add(neck);
        foam(q.neck + 0.2, q.z, 1.6, 1.5);
        var tail = put(limb(function (u) { return [0.9 * u * u - 0.2, -1.6 + 3.3 * u, 0.25 * Math.sin(u * 4)]; }, function (u) { return 0.44 * (1 - u) + 0.03; }, 18, 12, 21), q.tail, q.y, q.z);
        foam(q.tail, q.z, 0.8, 0.8);
        M.neck = neck; M.head = head; M.tail = tail;
        R.monster = M;
    };

    DW.stepMonster = function (world, dt) {
        var M = R.monster, q = M.q, t = world.time, b = world.ball, i, top, near = -1;
        // It was hit if the ball turned round in the air over one of them.
        if (M.vy < -0.5 && b.vy > 3 && Math.abs(b.z - q.z) < 2.5) q.at.forEach(function (x, k) { if (Math.abs(b.x - x) < 2.4) near = k; });
        M.vy = b.vy;
        if (near >= 0) { M.hit[near] = 0; M.start = 1; }
        for (i = 0; i < q.at.length; i++) {
            M.hit[i] += dt;
            top = P.humpTop(q, i, t);
            M.humps[i].position.y = q.y + top - 0.45 * Math.exp(-M.hit[i] * 2.2) * Math.cos(M.hit[i] * 9);
            M.humps[i].rotation.z = 0.05 * Math.cos(2 * Math.PI * t / q.every - i * P.HUMP.lag);
            var up = Math.max(0, Math.min(1, (top + 0.35) / 0.6)), wide = 1.1 + 1.6 * Math.sqrt(Math.max(0, top + 0.1));
            M.foam[i].material.opacity = 0.62 * up;
            M.foam[i].scale.set(wide * (1.25 + 0.05 * Math.sin(t * 3 + i)), 1.55 + 0.06 * Math.sin(t * 2.6 + i), 1);
            M.foam[i].rotation.z = 0.15 * Math.sin(t * 0.7 + i);
        }
        M.start *= Math.exp(-dt * 1.1);
        var k = 1 - Math.exp(-dt * 3.2), hx = q.neck, hy = q.y + 5, hz = q.z - 0.8, dx = b.x - hx, dz = b.z - hz, d = Math.hypot(dx, dz) || 1;
        // The head turns after the ball, as far as a neck lets it.
        var yaw = Math.max(-2.3, Math.min(2.3, Math.atan2(-dx, -dz))), pitch = Math.max(-0.5, Math.min(0.6, Math.atan2(b.y - hy, d)));
        M.yaw += (yaw - M.yaw) * k; M.pitch += (pitch - M.pitch) * k;
        M.neck.position.y = q.y + 0.22 * Math.sin(t * 0.9) - 0.1 + 0.5 * M.start;
        M.neck.rotation.set(0.03 * Math.sin(t * 0.7) + 0.16 * M.start, M.yaw * 0.35, 0.045 * Math.sin(t * 0.55));
        M.head.rotation.set(M.pitch, M.yaw * 0.65, 0.06 * Math.sin(t * 0.8), 'YXZ');
        M.tail.rotation.z = 0.25 * Math.sin(t * 1.3); M.tail.rotation.y = 0.4 * Math.sin(t * 0.8);
    };
})();
