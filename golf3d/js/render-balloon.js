/* The hot-air balloon on Long Meadow (courses.js → `hole.balloon`, the flight
   is physics.rideBalloon) and the others that hang in the sky over the park.
   The envelope is one turned surface with its pattern painted on a canvas, the
   far ones the same surface instanced. Where it is comes from
   physics.balloonAt, the sum the ball is flown by. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics;

    var GORES = 20, LOW = 2.5, TRAY = 0.66;
    function rnd(k) { var s = Math.sin(k * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); }

    /* Round above, drawn in to the mouth below: `y` over the middle of the
       ball that physics has for it, in radii. */
    function envelope(q, seg, rows, car) {
        var pos = [], uv = [], idx = [], i, k, a, u, y, r, o, mouth = (LOW - q.up) / q.R;
        for (k = 0; k <= rows; k++) {
            u = k / rows;
            a = u * 2.62;
            y = Math.cos(a); r = Math.sin(a);
            // Below the shoulder a cone runs on to the mouth.
            if (a > 2.05) { o = (a - 2.05) / 0.57; y = Math.cos(2.05) + (mouth - Math.cos(2.05)) * o; r = Math.sin(2.05) + (0.2 - Math.sin(2.05)) * (o * 0.86 + 0.14 * o * o); }
            for (i = 0; i <= seg; i++) {
                a = i / seg * Math.PI * 2;
                // Each gore bellies out between its tapes.
                o = r * q.R * (1 + 0.028 * Math.abs(Math.sin(a * GORES / 2)) - 0.014);
                pos.push(Math.cos(a) * o, q.up + y * q.R, Math.sin(a) * o);
                uv.push(i / seg, 1 - u);
                if (i && k) { o = k * (seg + 1) + i; idx.push(o, o - 1, o - seg - 2, o, o - seg - 2, o - seg - 1); }
            }
        }
        // Far off the basket is a box in the colour of the scoop, hung on nothing.
        if (car) {
            var b = new THREE.BoxGeometry(1.3, 0.8, 1.3), n = pos.length / 3;
            for (i = 0; i < b.attributes.position.count; i++) { pos.push(b.attributes.position.getX(i), b.attributes.position.getY(i) + 0.4, b.attributes.position.getZ(i)); uv.push(0.5, 0.02); }
            for (i = 0; i < b.index.count; i++) idx.push(b.index.getX(i) + n);
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        return g;
    }
    /* The cloth: bands that go up and down from gore to gore, a seam at every
       tape and a stitched line across every panel. */
    function cloth(bands) {
        var W = 1024, H = 512, c = document.createElement('canvas'), x = c.getContext('2d'), i, k, y, d = W / GORES, h = H / bands.length;
        c.width = W; c.height = H;
        for (i = 0; i < GORES; i++) {
            for (k = -2; k < bands.length + 2; k++) {
                x.fillStyle = bands[(k + bands.length * 2) % bands.length];
                y = k * h;
                x.beginPath();
                x.moveTo(i * d, y + (i % 2 ? h * 0.9 : 0)); x.lineTo((i + 1) * d + 1, y + (i % 2 ? 0 : h * 0.9));
                x.lineTo((i + 1) * d + 1, y + (i % 2 ? 0 : h * 0.9) + h + 1); x.lineTo(i * d, y + (i % 2 ? h * 0.9 : 0) + h + 1);
                x.fill();
            }
            var gr = x.createLinearGradient(i * d, 0, (i + 1) * d, 0);
            gr.addColorStop(0, 'rgba(20,10,20,0.34)'); gr.addColorStop(0.16, 'rgba(20,10,20,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.1)');
            gr.addColorStop(0.84, 'rgba(20,10,20,0)'); gr.addColorStop(1, 'rgba(20,10,20,0.34)');
            x.fillStyle = gr; x.fillRect(i * d, 0, d, H);
        }
        x.fillStyle = 'rgba(30,18,24,0.16)';
        for (k = 1; k < 22; k++) x.fillRect(0, k * H / 22, W, 1.5);
        x.fillStyle = '#7d2530'; x.fillRect(0, 0, W, 14);            // the crown
        x.fillStyle = '#2b2a30'; x.fillRect(0, H - 26, W, 26);       // the scoop round the mouth, against the heat
        var t = new THREE.CanvasTexture(c);
        t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; t.wrapS = THREE.RepeatWrapping;
        return t;
    }
    function wicker() {
        var c = document.createElement('canvas'), x = c.getContext('2d'), i, k;
        c.width = c.height = 128;
        x.fillStyle = '#80582e'; x.fillRect(0, 0, 128, 128);
        for (k = 0; k < 16; k++) for (i = 0; i < 9; i++) {
            var v = rnd(k * 9 + i), X = i * 16 - (k % 2) * 8;
            x.fillStyle = 'rgb(' + (176 + 44 * v | 0) + ',' + (124 + 36 * v | 0) + ',' + (66 + 24 * v | 0) + ')';
            x.fillRect(X, k * 8 + 1, 14, 6);
            x.fillStyle = 'rgba(255,236,190,0.28)'; x.fillRect(X + 2, k * 8 + 2, 10, 1.5);
        }
        var t = new THREE.CanvasTexture(c);
        t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping;
        return t;
    }
    function box(list, x, y, z, w, h, d) {
        var g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, i;
        g.translate(x, y, z);
        for (i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(w, d) * 2.2, uv.getY(i) * Math.max(h, 0.12) * 3.4);
        list.push(g);
    }
    /* One mesh of them. A `plain` one is a flat colour: it reads one straw of
       the wicker's picture and is tinted from there. */
    function plain(g, color) { g.userData.plain = new THREE.Color(color); return g; }
    function merged(list) {
        var pos = [], nor = [], uv = [], idx = [], col = [], n = 0;
        list.forEach(function (g) {
            var i, p = g.attributes, c = g.userData.plain;
            for (i = 0; i < p.position.count; i++) {
                pos.push(p.position.getX(i), p.position.getY(i), p.position.getZ(i));
                nor.push(p.normal.getX(i), p.normal.getY(i), p.normal.getZ(i));
                if (c) { uv.push(23 / 128, 1 - 4 / 128); col.push(c.r, c.g, c.b); } else { uv.push(p.uv.getX(i), p.uv.getY(i)); col.push(1, 1, 1); }
            }
            for (i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + n);
            n += p.position.count;
        });
        var o = new THREE.BufferGeometry();
        o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        o.setIndex(idx);
        return o;
    }

    // Where the others hang: from the tee, so that none is in front of the flag. [x, y, z, size, colour]
    var FAR = [[34, 25, 96, 1.0, 0xd8483c], [-26, 31, 128, 1.1, 0x3f7fc4], [58, 40, 170, 1.2, 0xf0b63a], [-58, 22, 96, 0.9, 0x5aa65a], [4, 54, 210, 1.2, 0xb05aa8], [84, 26, 120, 1.0, 0xe8803a]];

    DW.addBalloon = function (group, q) {
        var g = new THREE.Group(), m, list = [], h = P.BALLOON.half, i, a, k, n;
        var skin = new THREE.MeshLambertMaterial({ map: cloth(['#c8342e', '#f3e6c8', '#23407c', '#f0b43a', '#f3e6c8']), side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.2 });
        skin.emissiveMap = skin.map;
        m = new THREE.Mesh(envelope(q, 60, 22), skin);
        m.castShadow = true; m.userData.moves = true;
        g.add(m);
        // A wide low basket: the ball lies on a cushion level with the rim, where it is seen.
        box(list, 0, 0.05, 0, h * 2, 0.1, h * 2);
        [-1, 1].forEach(function (s) {
            box(list, s * h, TRAY / 2, 0, 0.12, TRAY, h * 2 + 0.12);
            box(list, 0, TRAY / 2, s * h, h * 2, TRAY, 0.12);
        });
        k = list.length;
        box(list, 0, TRAY - 0.1, 0, h * 2 - 0.12, 0.14, h * 2 - 0.12);      // the cushion
        [-1, 1].forEach(function (s) {
            box(list, s * h, TRAY + 0.03, 0, 0.17, 0.09, h * 2 + 0.17);    // …and the padded rim
            box(list, 0, TRAY + 0.03, s * h, h * 2, 0.09, 0.17);
        });
        for (; k < list.length; k++) plain(list[k], 0xa03a48);
        n = list.length;
        // The lines, basket to mouth, and the burner's frame.
        for (i = 0; i < 8; i++) {
            a = (i + 0.5) / 8 * Math.PI * 2;
            var c = Math.cos(a), s = Math.sin(a);
            k = 1 / Math.max(Math.abs(c), Math.abs(s));
            var A = new THREE.Vector3(c * k * h, TRAY, s * k * h), B = new THREE.Vector3(c * 0.68, LOW + 0.05, s * 0.68), L = A.distanceTo(B);
            var rod = new THREE.CylinderGeometry(0.014, 0.014, L, 4);
            rod.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())));
            rod.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
            list.push(rod);
        }
        box(list, 0, 1.72, 0, 0.3, 0.16, 0.3); box(list, 0, 1.68, 0, 1.4, 0.04, 0.05); box(list, 0, 1.68, 0, 0.05, 0.04, 1.4);
        for (k = n; k < list.length; k++) plain(list[k], 0x4c5870);
        m = new THREE.Mesh(merged(list), new THREE.MeshLambertMaterial({ map: wicker(), vertexColors: true }));
        m.castShadow = true; m.userData.moves = true;
        g.add(m);
        var fire = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.5, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc46a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
        fire.position.y = 2.5; fire.userData.moves = true; fire.raycast = function () {};
        g.add(fire);
        g.userData.moves = true;
        group.add(g);

        var far = new THREE.InstancedMesh(envelope(q, 20, 10, true), new THREE.MeshLambertMaterial({ map: cloth(['#ffffff', '#ffffff', '#6a6a72']) }), FAR.length), col = new THREE.Color();
        FAR.forEach(function (f, j) { far.setColorAt(j, col.set(f[4])); });
        far.frustumCulled = false; far.userData.moves = true; far.raycast = function () {};
        group.add(far);
        R.balloon = { q: q, g: g, skin: skin, fire: fire, far: far, off: 0, end: null };
        DW.stepBalloon({ time: 0 });
    };
    var _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
    DW.stepBalloon = function (world) {
        var S = R.balloon, q = S.q, w = world.aboard, now = performance.now() / 1000, p, u, k = 0, t = world.time;
        if (w) { p = P.balloonAt(q, w.t); S.end = p; S.off = now; S.t = w.t; }
        // The ball is out: it goes up and away, and there is another one in the hollow by the next time anybody looks.
        else if (S.end && (u = now - S.off) < 9) { p = [S.end[0] + 0.35 * u * u, S.end[1] + 0.55 * u * u, S.end[2] + 0.22 * u * u]; k = u < 3 ? 1 : 0; }
        else { S.end = null; p = [q.x, q.y, q.z]; }
        if (w) k = w.t < q.T * 0.45 ? 1 : 0;
        else if (!S.end) k = (t % 6) < 0.9 ? 0.8 : 0;                   // now and then, to keep it standing
        u = S.glow = (S.glow || 0) + (k - (S.glow || 0)) * 0.14;
        S.g.position.set(p[0], p[1] + 0.02, p[2]);
        S.g.rotation.set(0.025 * Math.sin(t * 0.9), 0.12 * Math.sin(t * 0.23), 0.025 * Math.sin(t * 0.7 + 1));
        S.skin.emissiveIntensity = 0.2 + 0.34 * u * (0.9 + 0.1 * Math.sin(now * 31));
        S.fire.visible = u > 0.05;
        S.fire.scale.set(1, u * (0.85 + 0.15 * Math.sin(now * 43)), 1);
        S.fire.position.y = 1.8 + 0.75 * S.fire.scale.y;
        FAR.forEach(function (f, j) {
            _p.set(f[0] + 2.2 * Math.sin(t * 0.03 + j), f[1] + 0.8 * Math.sin(t * 0.11 + j * 2), f[2]);
            _s.setScalar(f[3]);
            _m.compose(_p, _q, _s); S.far.setMatrixAt(j, _m);
        });
        S.far.instanceMatrix.needsUpdate = true;
    };
})();
