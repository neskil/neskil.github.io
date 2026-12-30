/* The great drum on Two Valleys (courses.js → taiko, Hakone 5): a staved
   barrel with two rows of studs, a skin with the three commas on it, a straw
   rope with paper zigzags and a timber cradle. It is a pad the ball bounces
   off (`pad.throws`); here it is only drawn, and its skin shivers when hit. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics;

    function canvas(w, h, draw, repeat) {
        var c = document.createElement('canvas'), t;
        c.width = w; c.height = h;
        draw(c.getContext('2d'), w, h);
        t = new THREE.CanvasTexture(c);
        t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
        if (repeat) { t.wrapS = THREE.RepeatWrapping; t.repeat.set(repeat, 1); }
        return t;
    }
    function rnd(k) { var s = Math.sin(k * 91.7 + 3.1) * 43758.5453; return s - Math.floor(s); }

    // The skin: pale hide, darker where it is worn, and the mitsudomoe.
    function skin(x, N) {
        var M = N / 2, i, a, k, g = x.createRadialGradient(M, M, 0, M, M, M);
        g.addColorStop(0, '#e9d9b4'); g.addColorStop(0.7, '#f0e4c6'); g.addColorStop(0.93, '#dcc596'); g.addColorStop(1, '#a88654');
        x.fillStyle = g; x.fillRect(0, 0, N, N);
        for (i = 0; i < 90; i++) {
            x.strokeStyle = 'rgba(120,90,50,' + (0.03 + 0.05 * rnd(i)) + ')'; x.lineWidth = 1 + 3 * rnd(i + 200);
            x.beginPath(); x.arc(M + (rnd(i + 400) - 0.5) * N, M + (rnd(i + 600) - 0.5) * N, N * (0.1 + 0.5 * rnd(i + 800)), a = rnd(i + 900) * 6.28, a + 0.9); x.stroke();
        }
        x.fillStyle = '#8f1d16';
        x.beginPath(); x.arc(M, M, N * 0.33, 0, 6.2832); x.fill();
        x.fillStyle = '#f0e4c6';
        x.beginPath(); x.arc(M, M, N * 0.305, 0, 6.2832); x.fill();
        x.fillStyle = '#1b1817';
        for (i = 0; i < 3; i++) {
            x.save(); x.translate(M, M); x.rotate(i * 2.0944);
            // A comma: a round head and a tail that runs out along the ring.
            x.beginPath();
            x.arc(0, -N * 0.135, N * 0.098, 0, 6.2832); x.fill();
            x.beginPath();
            for (a = 0; a <= 1.001; a += 0.04) x.lineTo(Math.sin(a * 1.95) * N * (0.232 + 0.05 * a), -Math.cos(a * 1.95) * N * (0.232 + 0.05 * a));
            for (a = 1; a >= -0.001; a -= 0.04) { k = 0.232 + 0.05 * a - 0.105 * Math.pow(1 - a, 1.4); x.lineTo(Math.sin(a * 1.95) * N * k, -Math.cos(a * 1.95) * N * k); }
            x.fill();
            x.restore();
        }
    }
    function staves(x, w, h) {
        var i, j, n = 8, k;
        for (i = 0; i < n; i++) {
            k = 0.82 + 0.3 * rnd(i + 5);
            x.fillStyle = 'rgb(' + [118 * k, 44 * k, 24 * k].map(Math.round).join() + ')'; x.fillRect(i * w / n, 0, w / n + 1, h);
            for (j = 0; j < 26; j++) {
                x.fillStyle = 'rgba(40,10,4,' + (0.05 + 0.14 * rnd(i * 31 + j)) + ')';
                x.fillRect((i + rnd(i * 17 + j + 40)) * w / n, 0, 1 + 2 * rnd(j + 70), h);
            }
            x.fillStyle = 'rgba(20,5,2,0.6)'; x.fillRect(i * w / n - 1, 0, 2.5, h);
        }
    }
    DW.addTaiko = function (group, pad, hole) {
        var r = pad.w / 2, cx = pad.x + r, cz = pad.z + r, y = P.padHeight(pad, cx, cz);
        var ground = 0, i, a, m, g = new THREE.Group(), H = 1.75;
        hole.pads.forEach(function (p) { if (p !== pad && !p.inlay && P.padContains(p, cx, cz)) ground = Math.max(ground, P.padHeight(p, cx, cz)); });
        function add(geo, mat, X, Y, Z, to) {
            m = new THREE.Mesh(geo, mat); m.position.set(X, Y, Z); m.castShadow = m.receiveShadow = true; (to || g).add(m); return m;
        }
        g.position.set(cx, y, cz); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-(pad.sx || 0), 1, -(pad.sz || 0)).normalize());
        var wood = new THREE.MeshPhongMaterial({ map: canvas(512, 128, staves, 3), specular: 0x4a2a1c, shininess: 38 });
        var iron = new THREE.MeshPhongMaterial({ color: 0x2b2623, specular: 0x8a7a60, shininess: 60 });
        var brass = new THREE.MeshPhongMaterial({ color: 0xc79a3c, specular: 0xffe6a0, shininess: 70 });
        // The barrel, fullest at its middle.
        var prof = [];
        for (i = 0; i <= 14; i++) { a = i / 14; prof.push(new THREE.Vector2(r * (1.005 + 0.13 * Math.sin(Math.PI * a)), -H + (H - 0.02) * a)); }
        add(new THREE.LatheGeometry(prof, 72), wood, 0, 0, 0);
        // The hide comes over the rim and is nailed down in two rows.
        var hide = new THREE.MeshPhongMaterial({ color: 0xd9c08e, specular: 0x222222, shininess: 12 });
        add(new THREE.LatheGeometry([[r * 1.075, -0.34], [r * 1.05, -0.2], [r * 1.022, -0.03], [r * 1.0, 0.012], [r * 0.985, 0.014]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 72), hide, 0, 0, 0);
        var S = canvas(512, 512, skin), geo = new THREE.CircleGeometry(r * 0.99, 72);
        var head = add(geo, new THREE.MeshPhongMaterial({ map: S, specular: 0x2a2620, shininess: 18 }), 0, 0.016, 0);
        head.rotation.x = -Math.PI / 2; head.castShadow = false;
        var n = 44, studs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 10, 7), brass, n * 2), M = new THREE.Matrix4();
        for (i = 0; i < n * 2; i++) {
            a = (i % n + (i >= n ? 0.5 : 0)) / n * 6.2832; var u = i >= n ? -0.28 : -0.13, q = r * (i >= n ? 1.07 : 1.045);
            M.makeTranslation(Math.cos(a) * q, u, Math.sin(a) * q); studs.setMatrixAt(i, M);
        }
        studs.castShadow = false; g.add(studs);
        // The straw rope round its waist, and the paper zigzags hung on it.
        var pts = [], T = new THREE.CatmullRomCurve3([], true);
        for (i = 0; i < 40; i++) { a = i / 40 * 6.2832; pts.push(new THREE.Vector3(Math.cos(a) * r * 1.16, -0.92 - 0.05 * Math.sin(a * 8), Math.sin(a) * r * 1.16)); }
        T.points = pts;
        add(new THREE.TubeGeometry(T, 160, 0.105, 8, true), new THREE.MeshLambertMaterial({ map: canvas(64, 64, function (x) {
            x.fillStyle = '#d8bd7a'; x.fillRect(0, 0, 64, 64); x.strokeStyle = '#8d7038'; x.lineWidth = 9;
            for (i = -64; i < 128; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 64, 64); x.stroke(); }
        }, 40) }), 0, 0, 0);
        var zig = new THREE.Shape(), w = 0.13;
        [[0, 0], [w, 0], [w, -0.2], [w * 2, -0.2], [w * 2, -0.42], [w * 3, -0.42], [w * 3, -0.66], [w * 2, -0.66], [w, -0.44], [0, -0.22]].forEach(function (p, k) { zig[k ? 'lineTo' : 'moveTo'](p[0], p[1]); });
        var paper = new THREE.InstancedMesh(new THREE.ShapeGeometry(zig), new THREE.MeshLambertMaterial({ color: 0xfbf8ef, side: THREE.DoubleSide }), 8), o = new THREE.Object3D();
        for (i = 0; i < 8; i++) {
            a = (i + 0.5) / 8 * 6.2832; o.position.set(Math.cos(a) * r * 1.21, -0.98, Math.sin(a) * r * 1.21); o.rotation.set(0, Math.PI / 2 - a, 0); o.updateMatrix(); paper.setMatrixAt(i, o.matrix);
        }
        g.add(paper);
        group.add(g);
        // The cradle, square on the ground: two sleepers and four stout feet.
        var beam = new THREE.MeshLambertMaterial({ color: 0x4a2f20 }), base = new THREE.Group();
        base.position.set(cx, ground, cz);
        [-1, 1].forEach(function (s) {
            add(new THREE.BoxGeometry(r * 2.5, 0.3, 0.42), beam, 0, 0.13, s * r * 0.72, base);
            [-1, 1].forEach(function (e) {
                add(new THREE.BoxGeometry(0.4, 0.95, 0.4), beam, e * r * 1.12, 0.4, s * r * 0.72, base);
                add(new THREE.BoxGeometry(0.46, 0.08, 0.46), iron, e * r * 1.12, 0.9, s * r * 0.72, base);
            });
        });
        group.add(base);
        R.taiko = { head: head, at: -9 };      // at null: struck, and stepTaiko has the clock
    };
    DW.stepTaiko = function (world) {
        var T = R.taiko, u;
        if (T.at === null) T.at = world.time;
        u = world.time - T.at;
        T.head.position.y = 0.016 + (u >= 0 && u < 0.9 ? 0.07 * Math.exp(-u * 5) * Math.abs(Math.sin(u * 42)) : 0);
    };
})();
