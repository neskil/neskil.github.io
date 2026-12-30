/* The Dala horse on Neighbours (courses.js → LYNG.dala, `hole.dala`,
   physics.rideDala): the red wooden horse of Dalarna, big enough to ride. It
   is carved the way the small ones are, out of one flat board with the edges
   rounded, and painted on its flat sides; its legs stay stiff, so it gallops
   like a toy, rocking. It stands broadside to the tee and goes home by itself. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics, F = P.DALA;
    var RED = '#c8301c', X0 = -2.6, Y0 = -0.1, SPAN = 5.4;      // the painted square, in the horse's own units

    function shape(parts) {
        var s = new THREE.Shape(), i;
        s.moveTo(parts[0][0], parts[0][1]);
        for (i = 1; i < parts.length; i++) s.quadraticCurveTo(parts[i][0], parts[i][1], parts[i][2], parts[i][3]);
        return s;
    }
    function board(parts, deep, bevel) {
        var g = new THREE.ExtrudeGeometry(shape(parts), { depth: deep, curveSegments: 8, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4 });
        g.translate(0, 0, -deep / 2);
        var p = g.attributes.position, u = g.attributes.uv, i;
        for (i = 0; i < p.count; i++) u.setXY(i, (p.getX(i) - X0) / SPAN, (p.getY(i) - Y0) / SPAN);
        return g;
    }
    // The paint, both sides alike: saddle, harness and mane in kurbits strokes.
    function paint() {
        var c = document.createElement('canvas'), n = 1024, x = (c.width = c.height = n, c.getContext('2d')), i, k = n / SPAN;
        function X(v) { return (v - X0) * k; }
        function Y(v) { return n - (v - Y0) * k; }
        // A brush stroke: fat in the middle of its curve, pointed at the ends.
        function leaf(ax, ay, bx, by, cx, cy, w, hex) {
            x.fillStyle = hex; x.beginPath(); x.moveTo(X(ax), Y(ay));
            x.quadraticCurveTo(X(bx) - w * k * 0.5, Y(by) - w * k * 0.5, X(cx), Y(cy));
            x.quadraticCurveTo(X(bx) + w * k * 0.5, Y(by) + w * k * 0.5, X(ax), Y(ay)); x.fill();
        }
        function line(pts, w, hex) { x.strokeStyle = hex; x.lineWidth = w * k; x.lineCap = x.lineJoin = 'round'; x.beginPath(); pts.forEach(function (p, j) { x[j ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1])); }); x.stroke(); }
        function dot(px, py, r, hex) { x.fillStyle = hex; x.beginPath(); x.arc(X(px), Y(py), r * k, 0, 7); x.fill(); }
        function flower(px, py, r) {
            for (var j = 0; j < 8; j++) { var a = j * Math.PI / 4; dot(px + Math.cos(a) * r * 0.62, py + Math.sin(a) * r * 0.62, r * 0.36, j % 2 ? '#ffffff' : '#ffd23e'); }
            dot(px, py, r * 0.42, '#1f56a8'); dot(px, py, r * 0.18, '#ffffff');
        }
        x.fillStyle = RED; x.fillRect(0, 0, n, n);
        for (i = 0; i < 90; i++) { x.strokeStyle = 'rgba(' + (i % 2 ? '90,10,5' : '255,120,80') + ',0.07)'; x.lineWidth = 2 + i % 4; x.beginPath(); x.moveTo(0, i * 11.7); x.bezierCurveTo(n * 0.3, i * 11.7 + 14, n * 0.7, i * 11.7 - 14, n, i * 11.7 + 5); x.stroke(); }
        // The saddle.
        x.fillStyle = '#1f56a8'; x.beginPath(); x.moveTo(X(-1.15), Y(3.4)); x.lineTo(X(0.4), Y(3.4)); x.quadraticCurveTo(X(0.45), Y(1.75), X(-0.35), Y(1.7)); x.quadraticCurveTo(X(-1.2), Y(1.75), X(-1.15), Y(3.4)); x.fill();
        x.strokeStyle = '#ffd23e'; x.lineWidth = 0.09 * k; x.stroke();
        flower(-0.37, 2.32, 0.36);
        for (i = 0; i < 7; i++) dot(-1.0 + i * 0.21, 2.78 - 0.02 * Math.abs(i - 3), 0.045, '#ffffff');
        [-1, 1].forEach(function (s) { leaf(-0.37 + s * 0.12, 1.98, -0.37 + s * 0.42, 2.0, -0.37 + s * 0.5, 2.5, 0.14, '#6cc04a'); });
        // The harness round the chest and the rump.
        line([[0.4, 2.35], [1.0, 2.2], [1.8, 2.25]], 0.1, '#ffffff'); line([[0.4, 2.2], [1.0, 2.04], [1.8, 2.08]], 0.05, '#6cc04a');
        line([[-1.15, 2.4], [-1.7, 2.32], [-2.4, 2.45]], 0.1, '#ffffff'); line([[-1.15, 2.25], [-1.7, 2.17], [-2.4, 2.3]], 0.05, '#6cc04a');
        for (i = 0; i < 4; i++) { leaf(0.62 + i * 0.3, 2.1, 0.55 + i * 0.3, 1.8, 0.72 + i * 0.3, 1.6, 0.13, i % 2 ? '#ffd23e' : '#ffffff'); leaf(-1.35 - i * 0.24, 2.2, -1.42 - i * 0.24, 1.9, -1.26 - i * 0.24, 1.7, 0.12, i % 2 ? '#ffffff' : '#ffd23e'); }
        // The mane down the neck, the bridle and the eye.
        for (i = 0; i < 8; i++) { var t = i / 7, mx = 0.18 + 0.95 * t, my = 3.12 + 1.35 * t; leaf(mx, my, mx + 0.42, my - 0.02, mx + 0.5, my - 0.5, 0.17, ['#ffffff', '#ffd23e', '#6cc04a'][i % 3]); }
        line([[2.02, 4.15], [1.86, 3.3]], 0.09, '#ffd23e'); line([[1.92, 3.62], [1.3, 3.72], [1.2, 4.4]], 0.07, '#1f56a8');
        dot(1.72, 4.02, 0.13, '#ffffff'); dot(1.74, 4.02, 0.075, '#171412');
        // Hooves.
        x.fillStyle = '#26211d'; x.fillRect(0, Y(0.2), n, n);
        x.fillStyle = '#ffffff'; x.fillRect(0, Y(0.29), n, 0.06 * k);
        t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
        return t;
    }

    DW.addDala = function (group, hole) {
        var o = { q: hole.dala, hole: hole, t: -1, back: 0 }, m = new THREE.MeshPhongMaterial({ map: paint(), shininess: 70, specular: 0x4a4a4a }), g, i;
        var all = new THREE.Group(), body = o.body = new THREE.Group(); body.rotation.order = 'YZX';
        g = board([[-1.75, 1.35], [-2.35, 1.5, -2.2, 2.2], [-2.2, 3.0, -1.5, 2.86], [-0.7, 2.62, -0.1, 2.72], [0.5, 2.9, 0.75, 3.7], [0.85, 4.3, 1.22, 4.42],
            [1.26, 4.75, 1.38, 4.8], [1.5, 4.62, 1.52, 4.4], [2.0, 4.2, 2.42, 3.62], [2.5, 3.25, 2.2, 3.2], [1.85, 3.22, 1.66, 3.3], [1.5, 2.9, 1.66, 2.3], [1.75, 1.5, 1.45, 1.35], [0.2, 1.62, -1.75, 1.35]], 1.0, 0.17);
        body.add(new THREE.Mesh(g, m));
        o.legs = [];
        for (i = 0; i < 4; i++) {
            var hx = i < 2 ? 1.05 : -1.5, leg = new THREE.Group();
            g = board([[hx - 0.42, 1.7], [hx - 0.36, 0.8, hx - 0.3, 0.09], [hx, 0.07, hx + 0.3, 0.09], [hx + 0.38, 0.8, hx + 0.46, 1.7], [hx, 1.95, hx - 0.42, 1.7]], 0.28, 0.09);
            g.translate(-hx, -1.6, 0);
            leg.position.set(hx, 1.6, i % 2 ? 0.4 : -0.4); leg.add(new THREE.Mesh(g, m)); body.add(leg); o.legs.push(leg);
        }
        all.add(body);
        all.traverse(function (k) { k.userData.moves = true; if (k.isMesh) { k.castShadow = true; k.receiveShadow = true; k.frustumCulled = false; } });
        group.add(all);
        R.dala = o;
        DW.stepDala({ aboard: null });
    };

    DW.stepDala = function (world) {
        var o = R.dala, q = o.q, w = world.aboard, now = performance.now() / 1000, dt = Math.min(0.1, now - (o.now || now)), L = P.ryuTrack(q), s, t, p, rear, run, k, a;
        o.now = now;
        if (w) { o.t = w.t; o.back = 0; }
        else if (o.t > 0) {
            if (!o.back && o.t < q.T) o.t = -1;             // a new ball: at its place again
            else { o.back += dt; if (o.back > 3.5 + (L.length - (L.drop - L.rest)) / 6) o.t = -1; }
        }
        t = o.t; s = t > 0 ? P.dalaRun(q, t) : L.rest;
        if (t > 0 && o.back > 3.5) s = L.drop + (o.back - 3.5) * 6;
        p = P.dalaAt(o.hole, s); rear = t > 0 ? P.dalaRear(q, t) * Math.max(0, 1 - o.back / 0.5) : 0;
        run = p[6];
        k = (s - L.rest) / F.stride * Math.PI * 2; a = p[5];
        // It pitches about its hind feet when it rears, else about its middle.
        var pitch = 0.17 * run * Math.sin(k + 0.6) + Math.atan(a) * (p[7] > 0.15 ? 0.8 : 0.5) + rear, fx = Math.cos(pitch), fy = Math.sin(pitch), h = -1.5 * Math.min(1, rear * 3);
        o.body.position.set(p[0] + p[3] * (h - h * fx), p[1] - h * fy, p[2] + p[4] * (h - h * fx));
        o.body.rotation.set(0, -Math.atan2(p[4], p[3]), pitch);
        o.legs.forEach(function (l, i) {
            var fore = i < 2, air = Math.min(1, p[7] / 1.2), swing = run * 0.5 * Math.sin(k + (fore ? 0 : 2.4) + (i % 2) * 0.45);
            l.rotation.z = swing * (1 - air) + air * (fore ? 0.75 : -0.7) + rear * (fore ? 0.7 : -1);
        });
    };
})();
