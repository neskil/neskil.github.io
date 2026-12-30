/* The houses on the made-up long courses (courses.js → manor, chalet, pagoda,
   shrine): Lyngvik's white clubhouse, Alpenglow's chalet and the temples of
   Blossom Brook and Hakone. Each is laid face by face into three meshes, plain,
   roof and glass, coloured by the vertex: walls darken at the foot and under
   the eaves, and every window has a frame, bars and a sill. Scenery, never
   solid. Fronts face +z. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw;

    var maps = {};
    function sheet(name, draw) {
        if (maps[name]) return maps[name];
        var c = document.createElement('canvas'), seed = 77;
        c.width = c.height = 128;
        draw(c.getContext('2d'), function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; });
        var t = maps[name] = new THREE.CanvasTexture(c);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 4;
        t.userData = { shared: true };
        return t;
    }
    // Roof tiles, four courses of eight, each course in the shade of the one over it.
    function tiles() {
        return sheet('tiles', function (x, rnd) {
            for (var j = 0; j < 4; j++) for (var i = 0; i < 8; i++) {
                var v = Math.round(178 + rnd() * 62), g = x.createLinearGradient(0, j * 32, 0, j * 32 + 32);
                g.addColorStop(0, 'rgb(' + [v * 0.5, v * 0.5, v * 0.52].map(Math.round) + ')');
                g.addColorStop(0.3, 'rgb(' + [v * 0.88, v * 0.88, v * 0.9].map(Math.round) + ')');
                g.addColorStop(1, 'rgb(' + [v, v, v] + ')');
                x.fillStyle = g;
                x.fillRect(i * 16, j * 32, 16, 32);
                x.fillStyle = 'rgba(0,0,0,0.34)';
                x.fillRect(i * 16, j * 32, 2, 32);
                x.fillStyle = 'rgba(255,255,255,0.16)';
                x.fillRect(i * 16 + 5, j * 32 + 8, 4, 24);
            }
        });
    }

    function hex(c) { return [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255]; }

    function Builder() {
        var parts = { plain: null, roof: null, glass: null }, k;
        for (k in parts) parts[k] = { pos: [], nor: [], col: [], uv: [] };
        var a = new THREE.Vector3(), b = new THREE.Vector3();
        var B = {
            // Four corners, anticlockwise from outside; `s` a shade for each; `uv` for the roof's tiles.
            quad: function (part, q, c, s, uv) {
                var P = parts[part];
                a.set(q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]);
                b.set(q[3][0] - q[1][0], q[3][1] - q[1][1], q[3][2] - q[1][2]);
                a.cross(b).normalize();
                [0, 1, 2, 0, 2, 3].forEach(function (i) {
                    var t = s ? s[i] : 1;
                    P.pos.push(q[i][0], q[i][1], q[i][2]);
                    P.nor.push(a.x, a.y, a.z);
                    P.col.push(c[0] * t, c[1] * t, c[2] * t);
                    P.uv.push(uv ? uv[i][0] : 0, uv ? uv[i][1] : 0);
                });
            },
            // A box by its middle in x and z and its foot. `at(p)` may turn it.
            box: function (w, h, d, c, x, y, z, at, foot, head) {
                var X = [x - w / 2, x + w / 2], Y = [y, y + h], Z = [z - d / 2, z + d / 2];
                at = at || function (p) { return p; };
                var lo = foot === undefined ? 1 : foot, hi = head === undefined ? 1 : head, s = [lo, lo, hi, hi];
                function f(q, sh) { B.quad('plain', q.map(at), c, sh); }
                f([[X[0], Y[0], Z[1]], [X[1], Y[0], Z[1]], [X[1], Y[1], Z[1]], [X[0], Y[1], Z[1]]], s);
                f([[X[1], Y[0], Z[0]], [X[0], Y[0], Z[0]], [X[0], Y[1], Z[0]], [X[1], Y[1], Z[0]]], s);
                f([[X[1], Y[0], Z[1]], [X[1], Y[0], Z[0]], [X[1], Y[1], Z[0]], [X[1], Y[1], Z[1]]], s);
                f([[X[0], Y[0], Z[0]], [X[0], Y[0], Z[1]], [X[0], Y[1], Z[1]], [X[0], Y[1], Z[0]]], s);
                f([[X[0], Y[1], Z[1]], [X[1], Y[1], Z[1]], [X[1], Y[1], Z[0]], [X[0], Y[1], Z[0]]]);
                f([[X[0], Y[0], Z[0]], [X[1], Y[0], Z[0]], [X[1], Y[0], Z[1]], [X[0], Y[0], Z[1]]], [0.6, 0.6, 0.6, 0.6]);
            },
            // The walls of a room, in three courses: damp at the foot, in the eaves' shade at the top.
            walls: function (w, h, d, c, x, y, z) {
                B.box(w, h * 0.14, d, c, x, y, z, null, 0.74, 0.95);
                B.box(w, h * 0.66, d, c, x, y + h * 0.14, z, null, 0.95, 1);
                B.box(w, h * 0.2, d, c, x, y + h * 0.8, z, null, 1, 0.74);
            },
            // A round post.
            post: function (r0, r1, h, c, x, y, z, n) {
                n = n || 10;
                for (var i = 0; i < n; i++) {
                    var p = i / n * 6.2832, q = (i + 1) / n * 6.2832;
                    B.quad('plain', [[x + Math.sin(p) * r0, y, z + Math.cos(p) * r0], [x + Math.sin(q) * r0, y, z + Math.cos(q) * r0],
                        [x + Math.sin(q) * r1, y + h, z + Math.cos(q) * r1], [x + Math.sin(p) * r1, y + h, z + Math.cos(p) * r1]], c, [0.85, 0.85, 1, 1]);
                }
            },
            /* A window in a wall: `F` is the wall's own frame (see `face`), at
               `u` along it and `y` up. Glass a shade lighter at the top, where
               it has the sky in it; by evening some of them are lit. */
            window: function (F, u, y, w, h, o) {
                o = o || {};
                var t = o.bar || 0.07, fr = o.frame || [0.97, 0.96, 0.93], lit = B.dusk && B.rnd() < 0.55;
                var g = lit ? [1, 0.74, 0.38] : [0.27, 0.32, 0.38], s = lit ? [0.8, 0.8, 1, 1] : [0.42, 0.42, 1.05, 1.05];
                function bar(ww, hh, uu, yy, out) { B.box(ww, hh, out, fr, uu, yy, out / 2, F); }
                B.quad('glass', [[u - w / 2, y, 0.015], [u + w / 2, y, 0.015], [u + w / 2, y + h, 0.015], [u - w / 2, y + h, 0.015]].map(F), g, s);
                bar(t * 1.5, h + t * 2, u - w / 2 - t * 0.5, y - t, 0.07);
                bar(t * 1.5, h + t * 2, u + w / 2 + t * 0.5, y - t, 0.07);
                bar(w, t * 1.3, u, y + h - t * 0.2, 0.07);
                bar(w + t * 5, t * 1.2, u, y - t * 1.4, 0.15);
                if (o.head) bar(w + t * 6, t * 1.6, u, y + h + t * 1.4, 0.16);
                bar(t * 0.6, h, u, y, 0.04);
                for (var i = 1; i < (o.rows || 3); i++) bar(w, t * 0.6, u, y + h * i / (o.rows || 3) - t * 0.3, 0.04);
                if (o.shutter) for (i = -1; i < 2; i += 2) {
                    B.box(w * 0.42, h + t, 0.05, o.shutter, u + i * (w * 0.74 + t), y - t / 2, 0.03, F, 0.82, 1);
                }
            },
            // The wall `off` out from the middle (cx, cz), looking along `yaw`: to (u along it, height, out of it).
            face: function (cx, cz, off, yaw) {
                var s = Math.sin(yaw), c = Math.cos(yaw);
                return function (p) { return [cx + c * p[0] + s * (off + p[2]), p[1], cz - s * p[0] + c * (off + p[2])]; };
            },
            // One plane of tiles; q[0], q[1] on the eave, q[2], q[3] at the ridge.
            slope: function (q, c, size) {
                var e = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], l = Math.hypot(e[0], e[1], e[2]) || 1, k = size || 0.75;
                var uv = q.map(function (p) {
                    var d = [p[0] - q[0][0], p[1] - q[0][1], p[2] - q[0][2]], u = (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / l;
                    return [u * k, Math.sqrt(Math.max(0, d[0] * d[0] + d[1] * d[1] + d[2] * d[2] - u * u)) * k];
                });
                B.quad('roof', q, c, null, uv);
            },
            /* A hipped roof on a ridge, over a block `w` by `d` (eaves and all),
               with a white board under its edge. */
            hip: function (w, d, h, c, x, y, z, trim) {
                var r = Math.max(0, (w - d) / 2 * 0.98), X = w / 2, Z = d / 2;
                var a1 = [x - X, y, z + Z], b1 = [x + X, y, z + Z], c1 = [x + X, y, z - Z], d1 = [x - X, y, z - Z], e = [x - r, y + h, z], f = [x + r, y + h, z];
                B.slope([a1, b1, f, e], c); B.slope([c1, d1, e, f], c);
                B.slope([b1, c1, f, f], c); B.slope([d1, a1, e, e], c);
                B.box(w, 0.16, d, trim, x, y - 0.16, z);
                if (r) B.box(r * 2 + 0.2, 0.12, 0.2, [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7], x, y + h - 0.05, z);
                [[a1, e], [b1, f], [c1, f], [d1, e]].forEach(function (q) { B.rib(q[0], q[1], 0.09, [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7]); });
            },
            // A square bar from one point to another.
            rib: function (p, q, r, c) {
                var dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1, sx = -dz / l * r, sz = dx / l * r;
                var A = [p[0] - sx, p[1] + r, p[2] - sz], C = [p[0] + sx, p[1] + r, p[2] + sz], D = [q[0] + sx, q[1] + r, q[2] + sz], E = [q[0] - sx, q[1] + r, q[2] - sz];
                function low(v) { return [v[0], v[1] - r * 2, v[2]]; }
                B.quad('plain', [A, C, D, E], c);
                B.quad('plain', [low(A), A, E, low(E)], c);
                B.quad('plain', [C, low(C), low(D), D], c);
            },
            tri: function (p, q, r, c) { B.quad('plain', [p, q, r, r], c); },
            chimney: function (w, h, c, x, y, z) {
                B.box(w, h, w, c, x, y, z, null, 0.9, 1);
                B.box(w * 1.3, 0.14, w * 1.3, [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8], x, y + h, z);
                B.post(w * 0.2, w * 0.17, 0.32, [0.62, 0.36, 0.25], x, y + h + 0.14, z, 7);
            },
            into: function (g) {
                Object.keys(parts).forEach(function (k) {
                    var P = parts[k];
                    if (!P.pos.length) return;
                    var geo = new THREE.BufferGeometry();
                    geo.setAttribute('position', new THREE.Float32BufferAttribute(P.pos, 3));
                    geo.setAttribute('normal', new THREE.Float32BufferAttribute(P.nor, 3));
                    geo.setAttribute('color', new THREE.Float32BufferAttribute(P.col, 3));
                    if (k === 'roof') geo.setAttribute('uv', new THREE.Float32BufferAttribute(P.uv, 2));
                    var m = new THREE.Mesh(geo, k === 'glass' ? new THREE.MeshBasicMaterial({ vertexColors: true })
                        : new THREE.MeshLambertMaterial({ vertexColors: true, map: k === 'roof' ? tiles() : null, side: k === 'roof' ? THREE.DoubleSide : THREE.FrontSide }));
                    m.castShadow = k !== 'glass';
                    m.receiveShadow = k !== 'glass';
                    m.name = 'house';
                    g.add(m);
                });
            }
        };
        var seed = 91;
        B.rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        var R = DW.R;
        B.dusk = !!(R.weather && (R.weather.low || R.weather.sun < 0.3));
        return B;
    }

    /* Lyngvik's clubhouse: a white house of two storeys with a wing at each
       end, a colonnade and a pediment on the front, and windows on every side,
       since three of the holes only ever see the back or an end of it. */
    function manor(B) {
        var W = hex(0xf0ede4), S = hex(0xb4ae9f), T = hex(0xfbfaf5), SL = hex(0x5a626e), i, j, k, F, DOOR = hex(0x2f4a45);
        B.box(13.5, 0.75, 6.9, S, 0, -0.45, 0, null, 0.7, 1);
        B.walls(13, 4.9, 6.4, W, 0, 0.3, 0);
        B.box(13.16, 0.14, 6.56, T, 0, 2.95, 0);
        B.box(13.3, 0.2, 6.7, T, 0, 4.86, 0);
        B.hip(14.1, 7.5, 2.5, SL, 0, 5.2, 0, T);
        for (k = -1; k < 2; k += 2) {
            B.box(4.6, 0.75, 5.6, S, k * 8.6, -0.45, -0.4, null, 0.7, 1);
            B.walls(4.2, 3.5, 5.2, W, k * 8.6, 0.3, -0.4);
            B.box(4.44, 0.18, 5.44, T, k * 8.6, 3.48, -0.4);
            B.hip(5.0, 6.0, 1.7, SL, k * 8.6, 3.8, -0.4, T);
            B.chimney(0.62, 1.5, W, k * 3.6, 6.4, -0.6);
            // The end of the wing, and its front and back.
            F = B.face(k * 8.6, -0.4, 2.1, k * Math.PI / 2);
            for (i = -1; i < 2; i++) B.window(F, i * 1.55, 1.15, 0.72, 1.5, { head: true, rows: 4 });
            for (j = 0; j < 2; j++) {
                F = B.face(k * 8.6, -0.4, 2.6, j * Math.PI);
                for (i = -1; i < 2; i += 2) B.window(F, i * 0.85, 1.15, 0.72, 1.5, { head: true, rows: 4 });
            }
            // Upper windows of the main block over the wing's roof stay blind; its corners are dressed stone.
            for (j = -1; j < 2; j += 2) for (i = 0; i < 9; i++) {
                var q = i % 2 ? 0.34 : 0.5;
                B.box(q, 0.42, q, T, k * (6.56 - q / 2), 0.36 + i * 0.5, j * (3.26 - q / 2));
            }
        }
        for (j = 0; j < 2; j++) {
            F = B.face(0, 0, 3.2, j * Math.PI);
            for (k = 0; k < 2; k++) for (i = -5; i < 6; i++) {
                if (j ? i % 2 === 0 && k === 0 && i === 0 : Math.abs(i) < 1 && k === 0) continue;
                B.window(F, i * 1.1, k ? 3.3 : 0.95, 0.6, k ? 1.15 : 1.55, { head: !k, rows: k ? 3 : 4 });
            }
            // A pair of doors with glass over them, up three steps.
            B.box(1.3, 2.3, 0.1, T, 0, 0.3, 0.05, F);
            for (k = -1; k < 2; k += 2) {
                B.box(0.48, 1.7, 0.08, DOOR, k * 0.26, 0.32, 0.1, F, 0.8, 1);
                B.box(0.3, 0.6, 0.03, [DOOR[0] * 1.35, DOOR[1] * 1.35, DOOR[2] * 1.35], k * 0.26, 1.2, 0.15, F);
            }
            B.quad('glass', [[-0.5, 2.1, 0.12], [0.5, 2.1, 0.12], [0.5, 2.45, 0.12], [-0.5, 2.45, 0.12]].map(F), B.dusk ? [1, 0.74, 0.38] : [0.32, 0.4, 0.48]);
            for (i = 0; i < 3; i++) B.box(j ? 2.2 : 7.2 + i * 0.5, 0.2, 0.42, S, 0, 0.1 - i * 0.2, (j ? 0.3 : 2.1) + i * 0.36, F, 0.8, 1);
            // Dormers in the roof.
            for (i = -1; i < 2; i += 2) for (k = 0; k < 2; k++) {
                if (!j && k === 0) continue;
                var dx = i * (k ? 4.0 : 1.4), D = B.face(0, 0, 2.55, j * Math.PI);
                B.box(1.0, 1.1, 1.5, W, dx, 5.55, -0.75, D, 0.85, 1);
                B.window(D, dx, 5.72, 0.5, 0.72, { rows: 2, bar: 0.06 });
                B.slope([[dx + 0.65, 6.6, 0.18], [dx + 0.65, 6.6, -1.5], [dx, 7.05, -1.5], [dx, 7.05, 0.18]].map(D), SL);
                B.slope([[dx - 0.65, 6.6, -1.5], [dx - 0.65, 6.6, 0.18], [dx, 7.05, 0.18], [dx, 7.05, -1.5]].map(D), SL);
                B.quad('plain', [[dx - 0.5, 6.64, 0.01], [dx + 0.5, 6.64, 0.01], [dx, 6.98, 0.01], [dx, 6.98, 0.01]].map(D), W);
            }
        }
        // The colonnade: its floor, six columns on bases, the beam and the pediment.
        B.box(6.9, 0.3, 1.8, S, 0, 0, 4.05, null, 0.8, 1);
        for (i = 0; i < 6; i++) {
            var cx = -2.75 + i * 1.1;
            B.box(0.62, 0.16, 0.62, T, cx, 0.3, 4.3);
            B.post(0.23, 0.18, 4.1, T, cx, 0.46, 4.3, 12);
            B.box(0.54, 0.2, 0.54, T, cx, 4.56, 4.3);
        }
        B.box(6.5, 0.5, 1.7, T, 0, 4.76, 3.95, null, 0.86, 1);
        B.box(6.9, 0.14, 1.95, T, 0, 5.26, 3.95);
        var pz = 4.8, py = 5.4, ph = 1.45, back = 1.2;
        B.tri([-3.3, py, pz - 0.14], [3.3, py, pz - 0.14], [0, py + ph - 0.08, pz - 0.14], [W[0] * 0.92, W[1] * 0.92, W[2] * 0.92]);
        B.rib([-3.45, py, pz], [0, py + ph, pz], 0.11, T); B.rib([3.45, py, pz], [0, py + ph, pz], 0.11, T);
        B.slope([[3.5, py, pz + 0.1], [3.5, py, back], [0, py + ph + 0.1, back], [0, py + ph + 0.1, pz + 0.1]], SL);
        B.slope([[-3.5, py, back], [-3.5, py, pz + 0.1], [0, py + ph + 0.1, pz + 0.1], [0, py + ph + 0.1, back]], SL);
    }

    /* Alpenglow's chalet: whitewash on a stone foot, boards above, a broad
       low roof with its gable to the front, a balcony with red geraniums,
       green shutters, and the winter's wood against the wall. */
    function chalet(B) {
        var W = hex(0xf1ece0), S = hex(0x8d8a84), T = hex(0x7a4e2c), PALE = hex(0xb98a58), RF = hex(0x6d6259), SH = hex(0x3f6b4a), i, j, k, F;
        B.box(4.36, 0.75, 3.36, S, 0, -0.45, 0, null, 0.7, 1);
        B.walls(4.2, 1.1, 3.2, W, 0, 0.3, 0);
        // Boards, each a shade of its own and a hair out from the last.
        for (i = 0; i < 7; i++) {
            var t = 0.78 + B.rnd() * 0.34, o = i % 2 ? 0.03 : 0.07;
            B.box(4.2 + o, 0.17, 3.2 + o, [T[0] * t, T[1] * t, T[2] * t], 0, 1.4 + i * 0.17, 0, null, 0.72, 1);
        }
        for (j = 0; j < 2; j++) {
            F = B.face(0, 0, 1.6, j * Math.PI);
            for (i = 0; i < 7; i++) {
                var g = 2.1 * (1 - i / 7), g1 = 2.1 * (1 - (i + 1) / 7), y = 2.59 + i * 0.175, u = 0.78 + B.rnd() * 0.34;
                B.quad('plain', [[-g, y, 0.02], [g, y, 0.02], [g1, y + 0.175, 0.02], [-g1, y + 0.175, 0.02]].map(F), [T[0] * u, T[1] * u, T[2] * u], [0.72, 0.72, 1, 1]);
            }
            for (i = -1; i < 2; i++) {
                if (i || j) B.window(F, i * 1.35, 0.6, 0.46, 0.62, { rows: 2, bar: 0.05, shutter: SH });
                if (i || j) B.window(F, i * 1.35, 1.72, 0.44, 0.62, { rows: 2, bar: 0.05, shutter: SH, frame: PALE });
            }
            B.window(F, 0, 2.86, 0.42, 0.46, { rows: 2, bar: 0.05, frame: PALE });
        }
        F = B.face(0, 0, 1.6, 0);
        B.box(0.72, 1.06, 0.06, PALE, 0, 0.3, 0.04, F); B.box(0.56, 0.96, 0.06, SH, 0, 0.3, 0.07, F, 0.8, 1);
        B.box(0.6, 0.98, 0.05, PALE, 0, 1.52, 0.05, F); B.quad('glass', [[-0.22, 1.6, 0.09], [0.22, 1.6, 0.09], [0.22, 2.4, 0.09], [-0.22, 2.4, 0.09]].map(F), B.dusk ? [1, 0.74, 0.38] : [0.28, 0.34, 0.42], [0.5, 0.5, 1, 1]);
        for (k = -1; k < 2; k += 2) {
            F = B.face(0, 0, 2.1, k * Math.PI / 2);
            for (i = -1; i < 2; i += 2) {
                B.window(F, i * 0.8, 0.6, 0.46, 0.62, { rows: 2, bar: 0.05, shutter: SH });
                B.window(F, i * 0.8, 1.72, 0.44, 0.62, { rows: 2, bar: 0.05, shutter: SH, frame: PALE });
            }
        }
        // The balcony: its floor on brackets, turned rails, and the flowers.
        B.box(4.5, 0.09, 0.78, PALE, 0, 1.36, 2.0, null, 0.8, 1);
        for (i = -2; i <= 2; i++) B.rib([i * 1.0, 0.98, 1.62], [i * 1.0, 1.32, 2.3], 0.05, T);
        for (i = 0; i <= 26; i++) B.box(0.07, 0.42, 0.04, PALE, -2.21 + i * 0.17, 1.45, 2.36);
        B.box(4.5, 0.07, 0.09, T, 0, 1.87, 2.36);
        for (i = -1; i < 2; i++) {
            B.box(1.15, 0.13, 0.17, T, i * 1.42, 1.76, 2.48);
            for (j = 0; j < 34; j++) {
                var red = B.rnd() < 0.6, s = 0.05 + B.rnd() * 0.045;
                B.box(s, s, s, red ? hex(B.rnd() < 0.7 ? 0xd8322c : 0xe8607a) : hex(0x4b7d3a), i * 1.42 + (B.rnd() - 0.5) * 1.1, 1.87 + B.rnd() * 0.12 - (red ? 0 : 0.05), 2.5 + (B.rnd() - 0.5) * 0.16);
            }
        }
        // The roof, wide of the walls on every side.
        var rx = 2.95, rz = 2.62, ey = 2.18, ry = 3.98, RIDGE = [RF[0] * 0.7, RF[1] * 0.7, RF[2] * 0.7];
        B.slope([[rx, ey, rz], [rx, ey, -2.15], [0, ry, -2.15], [0, ry, rz]], RF, 0.6);
        B.slope([[-rx, ey, -2.15], [-rx, ey, rz], [0, ry, rz], [0, ry, -2.15]], RF, 0.6);
        [rz, -2.15].forEach(function (z) { B.rib([-rx, ey - 0.08, z], [0, ry - 0.08, z], 0.09, PALE); B.rib([rx, ey - 0.08, z], [0, ry - 0.08, z], 0.09, PALE); });
        B.box(0.16, 0.12, rz + 2.2, RIDGE, 0, ry - 0.03, 0.235);
        for (k = -1; k < 2; k += 2) for (i = -2; i <= 2; i++) B.rib([k * 2.12, 2.6, i * 0.75], [k * 2.86, ey - 0.02, i * 0.75], 0.05, T);
        B.box(0.5, 1.5, 0.5, S, 1.05, 2.9, -0.6, null, 0.8, 1);
        B.box(0.66, 0.1, 0.66, [S[0] * 0.8, S[1] * 0.8, S[2] * 0.8], 1.05, 4.4, -0.6);
        // Split logs.
        F = B.face(0, 0, 2.1, -Math.PI / 2);
        for (j = 0; j < 5; j++) for (i = 0; i < 6; i++) {
            var l = 0.8 + B.rnd() * 0.35;
            B.box(0.15, 0.12, 0.3, [0.72 * l, 0.53 * l, 0.34 * l], -0.4 + i * 0.16, 0.02 + j * 0.125, 0.18, F, 0.75, 1);
        }
    }

    /* A temple roof over a square or oblong room: four planes that sweep up to
       their corners, tiled, dark rafters under the eaves. `rx`, `rz` half its
       spread, `tx`, `tz` half its top. */
    function swept(B, y, rx, rz, tx, tz, h, lift, c, under) {
        var N = 8, M = 4, side, i, j;
        function pt(s, i0, j0, drop) {
            var u = i0 / N * 2 - 1, v = j0 / M, ends = Math.pow(Math.abs(u), 4) * v * v;
            var X = tx + (rx - tx) * v, Z = tz + (rz - tz) * v, yy = y + h * Math.pow(1 - v, 1.55) + lift * ends - (drop || 0);
            return s === 0 ? [u * X, yy, Z] : s === 1 ? [X, yy, -u * Z] : s === 2 ? [-u * X, yy, -Z] : [-X, yy, u * Z];
        }
        for (side = 0; side < 4; side++) for (i = 0; i < N; i++) {
            for (j = 0; j < M; j++) {
                var k = 0.75, wide = side % 2 ? rz : rx;
                var q = [pt(side, i, j + 1), pt(side, i + 1, j + 1), pt(side, i + 1, j), pt(side, i, j)];
                function uv(a, b) { return [(a / N) * wide * 2 * k, (1 - b / M) * Math.hypot(h, (side % 2 ? rx - tx : rz - tz)) * k]; }
                B.quad('roof', q, c, null, [uv(i, j + 1), uv(i + 1, j + 1), uv(i + 1, j), uv(i, j)]);
            }
            // The edge, and the boards under it.
            var a = pt(side, i, M), b = pt(side, i + 1, M), a2 = pt(side, i, M, 0.13), b2 = pt(side, i + 1, M, 0.13), a3 = pt(side, i, 1, h * 0.62), b3 = pt(side, i + 1, 1, h * 0.62);
            B.quad('plain', [a2, b2, b, a], [c[0] * 0.75, c[1] * 0.75, c[2] * 0.75]);
            B.quad('plain', [a3, b3, b2, a2], under, [0.5, 0.5, 0.9, 0.9]);
        }
        for (side = 0; side < 4; side++) for (j = 0; j < M; j++) B.rib(pt(side, N, j, -0.02), pt(side, N, j + 1, -0.02), 0.07, [c[0] * 0.62, c[1] * 0.62, c[2] * 0.62]);
    }
    // A vermilion rail round a floor.
    function rail(B, w, d, y, h, c) {
        for (var s = 0; s < 4; s++) {
            var F = B.face(0, 0, (s % 2 ? w : d) / 2, s * Math.PI / 2), L = s % 2 ? d : w, n = Math.max(2, Math.round(L / 0.55)), i;
            B.box(L + 0.1, 0.06, 0.06, c, 0, y + h, 0, F); B.box(L, 0.04, 0.04, c, 0, y + h * 0.5, 0, F);
            for (i = 0; i <= n; i++) B.box(0.055, h, 0.055, c, -L / 2 + i * L / n, y, 0, F);
        }
    }

    function pagoda(B) {
        var RED = hex(0xc8402a), PL = hex(0xece4d4), S = hex(0x9a968c), RF = hex(0x59616a), TB = hex(0x6a3b28), GOLD = hex(0xd9a840), DARK = hex(0x2a2624), i, s, k;
        B.box(4.6, 0.55, 4.6, S, 0, -0.25, 0, null, 0.7, 1); B.box(4.1, 0.32, 4.1, S, 0, 0.3, 0, null, 0.85, 1);
        for (i = 0; i < 3; i++) B.box(1.3, 0.2, 0.3, S, 0, 0.4 - i * 0.2, 2.15 + i * 0.28);
        var y = 0.6, w = 2.7, h = 1.35;
        for (i = 0; i < 5; i++) {
            B.walls(w, h, w, PL, 0, y, 0);
            for (s = 0; s < 4; s++) {
                var F = B.face(0, 0, w / 2, s * Math.PI / 2);
                for (k = 0; k < 4; k++) B.box(0.13, h, 0.12, RED, (k / 3 - 0.5) * w, y, 0.03, F, 0.85, 0.8);
                B.box(w + 0.1, 0.13, 0.12, RED, 0, y + h * 0.8, 0.04, F); B.box(w + 0.1, 0.1, 0.12, RED, 0, y + h * 0.16, 0.04, F);
                // Doors in the middle, green slatted windows either side.
                B.box(w * 0.26, h * 0.62, 0.05, TB, 0, y + h * 0.18, 0.03, F, 0.8, 1); B.box(0.03, h * 0.62, 0.07, DARK, 0, y + h * 0.18, 0.03, F);
                for (k = -1; k < 2; k += 2) {
                    B.box(w * 0.2, h * 0.36, 0.03, DARK, k * w / 3, y + h * 0.36, 0.02, F);
                    for (var b = -2; b < 3; b++) B.box(0.03, h * 0.36, 0.03, hex(0x4d7a5a), k * w / 3 + b * w * 0.045, y + h * 0.36, 0.05, F);
                }
                // The brackets the eaves sit on.
                for (k = 0; k < 4; k++) B.rib(F([(k / 3 - 0.5) * w, y + h - 0.2, 0.05]), F([(k / 3 - 0.5) * w * 1.1, y + h - 0.04, w * 0.2]), 0.06, RED);
            }
            var r = w * 0.5 + 0.78;
            swept(B, y + h, r, r, w * 0.4, w * 0.4, 0.62, 0.3, RF, TB);
            [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (q) { B.post(0.045, 0.03, 0.12, GOLD, q[0] * r * 0.97, y + h + 0.1, q[1] * r * 0.97, 6); });
            y += h + 0.5;
            w *= 0.87; h *= 0.92;
            if (i < 4) { B.box(w + 0.5, 0.1, w + 0.5, TB, 0, y, 0); rail(B, w + 0.42, w + 0.42, y + 0.08, 0.26, RED); }
        }
        // The spire: nine rings and a flame.
        B.box(0.5, 0.25, 0.5, DARK, 0, y - 0.02, 0); B.post(0.07, 0.04, 2.7, DARK, 0, y + 0.2, 0, 7);
        for (i = 0; i < 9; i++) B.post(0.24 - i * 0.012, 0.24 - i * 0.012, 0.06, GOLD, 0, y + 0.55 + i * 0.17, 0, 10);
        B.post(0.03, 0.13, 0.18, GOLD, 0, y + 2.3, 0, 7); B.post(0.13, 0.0, 0.3, GOLD, 0, y + 2.48, 0, 7);
    }

    /* A mountain shrine: a stone foot with steps, a veranda with its rail, red
       posts, paper screens lit from inside, a swept roof with a gable on top,
       and the crossed finials and billets on the ridge. */
    function shrine(B) {
        var RED = hex(0xc8402a), PL = hex(0xece4d4), S = hex(0x9a968c), RF = hex(0x59616a), TB = hex(0x6a4530), GOLD = hex(0xd9a840), DARK = hex(0x2a2624), i, k, s, F;
        B.box(6.0, 0.85, 4.6, S, 0, -0.35, 0, null, 0.68, 1);
        for (i = 0; i < 4; i++) B.box(2.5, 0.2, 0.34, S, 0, 0.42 - i * 0.18, 2.4 + i * 0.32, null, 0.8, 1);
        B.box(5.5, 0.2, 4.1, TB, 0, 0.5, 0, null, 0.75, 1);
        B.walls(4.0, 2.2, 2.6, PL, 0, 0.7, -0.15);
        for (s = 0; s < 4; s++) {
            var L = s % 2 ? 2.6 : 4.0, n = s % 2 ? 2 : 4;
            F = B.face(0, -0.15, (s % 2 ? 4.0 : 2.6) / 2, s * Math.PI / 2);
            for (i = 0; i <= n; i++) B.box(0.14, 2.2, 0.12, RED, (i / n - 0.5) * L, 0.7, 0.03, F, 0.85, 0.85);
            B.box(L + 0.1, 0.13, 0.13, RED, 0, 2.35, 0.04, F); B.box(L + 0.1, 0.1, 0.13, RED, 0, 0.98, 0.04, F);
            // Paper screens in a lattice; two of them slid open at the front.
            for (i = 0; i < n; i++) {
                var u = ((i + 0.5) / n - 0.5) * L, pw = L / n - 0.2, lit = B.dusk ? [1, 0.82, 0.5] : [0.93, 0.86, 0.68];
                B.quad('glass', [[u - pw / 2, 1.1, 0.03], [u + pw / 2, 1.1, 0.03], [u + pw / 2, 2.32, 0.03], [u - pw / 2, 2.32, 0.03]].map(F), lit, [0.8, 0.8, 0.95, 0.95]);
                for (k = 0; k < 4; k++) B.box(0.025, 1.22, 0.02, TB, u + (k / 3 - 0.5) * pw, 1.1, 0.045, F);
                for (k = 0; k < 5; k++) B.box(pw, 0.025, 0.02, TB, u, 1.1 + k * 0.3, 0.045, F);
            }
        }
        for (i = -2; i <= 2; i++) for (k = -1; k < 2; k += 2) if (i || k < 0) {
            B.post(0.12, 0.11, 2.35, RED, i * 1.24, 0.7, k * 1.85, 9);
            B.box(0.36, 0.13, 0.36, TB, i * 1.24, 3.0, k * 1.85);
        }
        for (k = -1; k < 2; k += 2) {
            B.box(5.3, 0.2, 0.2, RED, 0, 2.85, k * 1.85); B.box(0.2, 0.2, 3.7, RED, k * 2.48, 2.85, 0);
            F = B.face(0, 0, 2.6, k * Math.PI / 2);
            B.box(3.9, 0.07, 0.07, RED, 0, 1.25, 0, F); B.box(3.9, 0.05, 0.05, RED, 0, 0.98, 0, F);
            for (i = 0; i < 8; i++) B.box(0.06, 0.55, 0.06, RED, -1.9 + i * 0.543, 0.7, 0, F);
            B.box(1.35, 0.07, 0.07, RED, k * 1.94, 1.25, 1.96); B.box(1.35, 0.05, 0.05, RED, k * 1.94, 0.98, 1.96);
            B.post(0.09, 0.09, 0.7, RED, k * 1.28, 0.7, 1.96, 8); B.post(0.1, 0.02, 0.18, GOLD, k * 1.28, 1.4, 1.96, 8);
        }
        swept(B, 3.02, 3.75, 2.85, 2.35, 0.95, 0.85, 0.36, RF, TB);
        // The gabled upper roof, sagging a little to its eave.
        for (k = -1; k < 2; k += 2) {
            var P = [[1.18, 3.72], [0.78, 3.98], [0.38, 4.38], [0, 4.85]];
            for (i = 0; i < 3; i++) {
                var a = P[i], b = P[i + 1], x0 = 2.75 * k;
                B.slope([[-x0, a[1], a[0] * k], [x0, a[1], a[0] * k], [x0, b[1], b[0] * k], [-x0, b[1], b[0] * k]], RF, 0.75);
                for (s = -1; s < 2; s += 2) B.rib([s * 2.75, a[1] - 0.07, a[0] * k], [s * 2.75, b[1] - 0.07, b[0] * k], 0.07, RED);
            }
        }
        for (s = -1; s < 2; s += 2) {
            F = B.face(0, 0, 2.45, s * Math.PI / 2);
            B.quad('plain', [[-0.85, 3.8, 0], [0.85, 3.8, 0], [0, 4.72, 0], [0, 4.72, 0]].map(F), PL, [0.75, 0.75, 0.9, 0.9]);
            B.box(0.1, 0.9, 0.05, RED, 0, 3.8, 0.02, F);
            // Chigi.
            for (k = -1; k < 2; k += 2) B.rib([s * 2.5, 4.55, k * 0.42], [s * 2.5, 5.65, -k * 0.42], 0.07, GOLD);
        }
        B.box(5.6, 0.26, 0.3, DARK, 0, 4.78, 0); B.box(5.7, 0.08, 0.36, GOLD, 0, 5.04, 0);
        for (i = -2; i <= 2; i++) B.box(0.2, 0.2, 0.95, GOLD, i * 0.95, 5.12, 0);
        // The rope over the way in, with its paper streamers.
        for (i = 0; i < 8; i++) B.rib([-1.2 + i * 0.3, 2.62 - 0.16 * Math.sin(i / 8 * Math.PI), 1.98], [-0.9 + i * 0.3, 2.62 - 0.16 * Math.sin((i + 1) / 8 * Math.PI), 1.98], 0.06, hex(0xd6c08a));
        for (i = 0; i < 4; i++) B.box(0.12, 0.34, 0.02, [0.97, 0.97, 0.95], -0.75 + i * 0.5, 2.12, 2.0);
    }

    var HOUSES = { manor: manor, chalet: chalet, pagoda: pagoda, shrine: shrine };
    DW.addBuilding = function (group, kind) {
        var B = Builder();
        HOUSES[kind](B);
        B.into(group);
    };
})();
