/* The wreck (courses.js → wreck): an old three-master broken in two on a reef.
   Built strake by strake round the same deck and beam lines the ball is stopped
   by, with planks gone near the break so the ribs show, and all of it in one
   mesh: one material, coloured by the vertex. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw;

    var grain = null;
    function grainMap() {
        if (grain) return grain;
        var S = 256, c = document.createElement('canvas'), x = c.getContext('2d'), i, seed = 11;
        function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
        c.width = c.height = S;
        x.fillStyle = '#dcdcdc';
        x.fillRect(0, 0, S, S);
        for (i = 0; i < 900; i++) {
            x.fillStyle = rnd() < 0.6 ? 'rgba(40,34,28,' + (0.05 + rnd() * 0.16) + ')' : 'rgba(255,255,255,0.16)';
            x.fillRect(rnd() * S - 30, rnd() * S, 30 + rnd() * 150, 1 + rnd() * 2);
        }
        grain = new THREE.CanvasTexture(c);
        grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
        grain.anisotropy = 4;
        grain.userData = { shared: true };
        return grain;
    }

    DW.addWreck = function (group, W) {
        var pos = [], uv = [], col = [], seed = 4242;
        function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

        W.halves.forEach(function (H) {
            var S = H.shape, L = S.L, stern = H.kind === 'stern', ca = Math.cos(H.a), sa = Math.sin(H.a);
            var ch = Math.cos(S.heel), sh = Math.sin(S.heel), pitch = stern ? 0.02 : 0.05, KEEL = -1.3;

            // Half's own (u along, y over the sea, v across) to the world: heeled, down by the break, turned.
            function at(p) {
                var y = p[1] * ch + p[2] * sh, v = p[2] * ch - p[1] * sh, u = p[0];
                y += (u - L * 0.5) * pitch;
                return [H.x + ca * u - sa * v, W.sea + y, H.z + sa * u + ca * v];
            }
            function tri(a, b, c, ta, tb, tc, k) {
                [[a, ta], [b, tb], [c, tc]].forEach(function (q) {
                    var w = at(q[0]);
                    pos.push(w[0], w[1], w[2]);
                    uv.push(q[1][0], q[1][1]);
                    // Weed and wet up to the tide line, sun-bleached at the top.
                    var y = w[1] - W.sea, wet = Math.max(0, Math.min(1, 1 - (y - 0.15) / 0.7)), dry = Math.max(0, Math.min(1, (y - 1.5) / 5));
                    col.push(k[0] * (1 - 0.5 * wet) * (1 + 0.15 * dry), k[1] * (1 - 0.32 * wet) * (1 + 0.15 * dry), k[2] * (1 - 0.5 * wet) * (1 + 0.17 * dry));
                });
            }
            function quad(a, b, c, d, k, wide, long) {
                var o = rnd() * 7, l = long || 1, w = wide || 0.12;
                tri(a, b, c, [o, o], [o + l, o], [o + l, o + w], k);
                tri(a, c, d, [o, o], [o + l, o + w], [o, o + w], k);
            }
            function rod(p, q, r0, r1, n, k) {
                var d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(d[0], d[1], d[2]) || 1, i;
                d = d.map(function (e) { return e / l; });
                var s = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
                var e1 = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]], m = Math.hypot(e1[0], e1[1], e1[2]);
                e1 = e1.map(function (e) { return e / m; });
                var e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
                function on(c, r, i) {
                    var t = i / n * Math.PI * 2, x = Math.cos(t) * r, y = Math.sin(t) * r;
                    return [c[0] + e1[0] * x + e2[0] * y, c[1] + e1[1] * x + e2[1] * y, c[2] + e1[2] * x + e2[2] * y];
                }
                for (i = 0; i < n; i++) quad(on(p, r0, i), on(q, r1, i), on(q, r1, i + 1), on(p, r0, i + 1), k, 0.1, l * 0.3);
            }
            function tone(r, g, b, s) { var f = 1 - s / 2 + rnd() * s; return [r * f, g * f, b * f]; }

            // A point on the skin: t 0 at the keel, 1 at the rail.
            function skin(u, t, side, k) {
                var uu = Math.max(0, Math.min(L, u)), top = S.deck(uu) + 0.42;
                var b = S.beam(uu) * (Math.pow(Math.sin(Math.min(1, t * 1.35) * Math.PI / 2), 0.62) - 0.12 * t * t);
                var rake = stern ? 0.55 * Math.max(0, t - 0.35) : 0.95 * t * t;
                return [u + rake * Math.pow(uu / L, 5), KEEL + t * (top - KEEL), side * (b * (k || 1) + 0.02)];
            }

            var NJ = 13, side, i, j, u, t;
            for (side = -1; side <= 1; side += 2) for (j = 0; j < NJ; j++) {
                // Each strake broken off somewhere else, the middle ones furthest back.
                u = (0.1 + 1.5 * rnd()) * (0.55 + 0.6 * Math.sin(j / NJ * Math.PI));
                var t0 = j / NJ, t1 = (j + 1.06) / NJ, port = j === NJ - 4;
                var shade = port ? tone(0.62, 0.55, 0.4, 0.12) : j === NJ - 1 ? tone(0.2, 0.17, 0.15, 0.2) : tone(0.36, 0.29, 0.23, 0.34);
                while (u < L - 0.01) {
                    var len = Math.min(L - u, 0.5 + rnd() * 0.5), out = 1 + 0.012 * rnd();
                    if (rnd() > 0.3 * Math.max(0, 1 - u / 3.5) + 0.03) {
                        quad(skin(u, t0, side, out), skin(u + len, t0, side, out), skin(u + len, t1, side, out + 0.012), skin(u, t1, side, out + 0.012), shade, 0.14, len * 0.6);
                    }
                    u += len;
                }
            }
            // Gun ports along the pale strake.
            for (side = -1; side <= 1; side += 2) for (u = 2.3; u < L - 1.2; u += 0.95) {
                var pa = (NJ - 3.8) / NJ, pb = (NJ - 3.15) / NJ;
                quad(skin(u, pa, side, 1.03), skin(u + 0.3, pa, side, 1.03), skin(u + 0.3, pb, side, 1.04), skin(u, pb, side, 1.04), [0.05, 0.045, 0.04]);
            }
            // Ribs, standing bare past the break.
            for (u = -0.85; u < 3.4; u += 0.38) for (side = -1; side <= 1; side += 2) {
                var top = u < 0 ? 0.5 + 0.42 * rnd() : 0.97, last = skin(u, 0, side, 0.95);
                last[2] = 0;
                for (i = 1; i <= 9; i++) {
                    var p = skin(u, top * i / 9, side, 0.95);
                    rod(last, p, 0.075, 0.07, 4, tone(0.27, 0.215, 0.17, 0.15));
                    last = p;
                }
            }
            rod([-1.4, KEEL + 0.1, 0], [L * 0.9, KEEL + 0.1, 0], 0.14, 0.14, 4, [0.24, 0.19, 0.15]);
            // Decks, in planks that stop short of the break by different lengths.
            for (i = 0; i < 9; i++) {
                var v0 = -1 + i * 2 / 9, v1 = v0 + 2 / 9 - 0.01, from = 0.2 + rnd() * 1.5, k = tone(0.5, 0.44, 0.36, 0.2);
                for (u = from; u < L - 0.05; u += 0.4) {
                    var e = Math.min(L, u + 0.4), y0 = S.deck(u), y1 = S.deck(e);
                    if (y1 - y0 > 0.4) y1 = y0;
                    quad([u, y0, v0 * S.beam(u) * 0.9], [e, y1, v0 * S.beam(e) * 0.9], [e, y1, v1 * S.beam(e) * 0.9], [u, y0, v1 * S.beam(u) * 0.9], k, 0.12, 0.3);
                }
            }
            // The bulkhead under the raised deck, with its door.
            var step = stern ? 4.6 : 5, w = S.beam(step) * 0.9, lo = S.deck(step - 0.01), hi = S.deck(step + 0.01) + 0.08;
            quad([step, lo, -w], [step, lo, w], [step, hi, w], [step, hi, -w], tone(0.34, 0.27, 0.21, 0.1), 0.5, 1);
            quad([step - 0.02, lo, -0.2], [step - 0.02, lo, 0.2], [step - 0.02, lo + 0.62, 0.2], [step - 0.02, lo + 0.62, -0.2], [0.06, 0.05, 0.045]);
            // Rails.
            for (side = -1; side <= 1; side += 2) for (u = 1.1; u < L - 0.02; u += 0.4) {
                var r0 = skin(u, 1.02, side), r1 = skin(Math.min(L, u + 0.4), 1.02, side);
                if (Math.abs(r1[1] - r0[1]) < 0.4) rod(r0, r1, 0.05, 0.05, 4, [0.3, 0.24, 0.19]);
            }
            if (stern) {
                // The transom: closed across, two rows of windows in a pale frame.
                for (j = 0; j < 8; j++) quad(skin(L, j / 8, -1), skin(L, j / 8, 1), skin(L, (j + 1) / 8, 1), skin(L, (j + 1) / 8, -1), tone(0.36, 0.28, 0.2, 0.2), 0.3, 1);
                for (j = 0; j < 2; j++) for (i = -2; i <= 2; i++) {
                    var c0 = skin(L, 0.66 + j * 0.16, 1), c1 = skin(L, 0.76 + j * 0.16, 1), z = i * 0.34;
                    quad([c0[0] + 0.03, c0[1], z - 0.12], [c0[0] + 0.03, c0[1], z + 0.12], [c1[0] + 0.03, c1[1], z + 0.12], [c1[0] + 0.03, c1[1], z - 0.12], [0.07, 0.08, 0.09]);
                }
                rod([L + 0.1, -1, 0], [L + 0.25, 1.9, 0], 0.13, 0.1, 4, [0.26, 0.2, 0.16]);
            } else {
                var stem = skin(L, 1, 1);
                rod([L - 1.2, S.deck(L) + 0.1, 0], [stem[0] + 2.3, stem[1] + 1.1, 0], 0.12, 0.06, 7, [0.4, 0.32, 0.25]);
                for (i = 0; i < 8; i++) rod(skin(L, i / 8, 1), skin(L, (i + 1) / 8, 1), 0.1, 0.1, 5, [0.26, 0.2, 0.16]);
            }

            S.masts.forEach(function (m) {
                function up(y, dz) { return [m[0] + m[2] * y, y, dz || 0]; }
                var broke = m[1] < 6, foot = S.deck(m[0]) - 0.8, wood = [0.42, 0.35, 0.28];
                rod(up(foot), up(m[1]), 0.17, broke ? 0.13 : 0.07, 8, wood);
                if (broke) {
                    // Snapped: splinters, and the rest of it lying over the side.
                    for (i = 0; i < 5; i++) rod(up(m[1] - 0.05), [m[0] + (rnd() - 0.5) * 0.35, m[1] + 0.25 + rnd() * 0.5, (rnd() - 0.5) * 0.3], 0.06, 0.005, 3, [0.62, 0.52, 0.4]);
                    rod([m[0] + 0.3, S.deck(1) + 0.55, 1.2], [m[0] + 2.6, -0.8, 3.6], 0.12, 0.08, 7, wood);
                    return;
                }
                // The top, and shrouds down to both rails.
                var ty = m[1] * 0.66;
                rod(up(ty), up(ty + 0.12), 0.42, 0.48, 9, [0.3, 0.24, 0.19]);
                for (side = -1; side <= 1; side += 2) for (i = -1; i <= 1; i++) {
                    var r = skin(m[0] + 0.25 + i * 0.4, 1, side);
                    if (rnd() > 0.15) rod(r, up(ty), 0.022, 0.022, 3, [0.13, 0.115, 0.1]);
                }
                if (!stern) rod(up(m[1] * 0.96), [L + 2.6, S.deck(L) + 1.35, 0], 0.02, 0.02, 3, [0.13, 0.115, 0.1]);
                // Yards braced round, each hung with what is left of a sail.
                [[0.5, 2.0, 0.1], [0.76, 1.55, -0.13], [0.95, 1.0, 0.07]].forEach(function (Y, q) {
                    var y = m[1] * Y[0], br = stern ? 0.62 : -0.5, c = up(y), dx = Math.sin(br + q * 0.12), dz = Math.cos(br + q * 0.12);
                    function on(f, drop, belly) { return [c[0] + 0.12 + dx * f * Y[1] + belly * dz, y + Y[2] * f - drop, dz * f * Y[1] - belly * dx]; }
                    rod(on(-1, 0, 0), on(1, 0, 0), 0.05, 0.05, 6, wood);
                    var full = q === 0 ? 1.7 : q === 1 ? 1.8 : 1.3, n = 14, drops = [];
                    for (i = 0; i <= n; i++) drops.push(full * Math.max(0.25, Math.min(1, 0.62 + 0.55 * Math.sin(i * 0.8 + q * 2.1 + (stern ? 0 : 1.7)) + 0.35 * (rnd() - 0.5))));
                    for (i = 0; i < n; i++) {
                        if (rnd() < 0.1) continue;
                        var f0 = -0.94 + i * 1.88 / n, f1 = f0 + 1.88 / n, cloth = tone(0.74, 0.7, 0.6, 0.1);
                        for (j = 0; j < 3; j++) {
                            var a0 = drops[i] * j / 3, a1 = drops[i] * (j + 1) / 3, b0 = drops[i + 1] * j / 3, b1 = drops[i + 1] * (j + 1) / 3;
                            quad(on(f0, a0, 0.28 * Math.sin(a0 * 1.3)), on(f1, b0, 0.28 * Math.sin(b0 * 1.3)), on(f1, b1, 0.28 * Math.sin(b1 * 1.3)), on(f0, a1, 0.28 * Math.sin(a1 * 1.3)), cloth, 0.3, 0.2);
                        }
                    }
                });
            });
        });

        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.computeVertexNormals();
        var mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: grainMap(), vertexColors: true, side: THREE.DoubleSide }));
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
    };
}());
