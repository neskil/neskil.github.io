/* Bellwater's furniture (courses.js, physics.js → "bells"): the bronze bells
   and the plate, the abbey's stone, the gates, and the lake that goes down.
   Which bells have rung is read off the hole in the world (`hole.rung`), so
   what is drawn here follows the physics and never leads it: a gate that is
   sinking is already open, and takes GATE_T to be out of sight. */
(function (G3) {
    'use strict';

    var P = G3.physics;
    var DW = G3.draw;
    var R = DW.R;

    DW.addBell = addBell;
    DW.addGong = addGong;
    DW.addAshlar = addAshlar;
    DW.ashlarMap = ashlarMap;
    DW.puffMap = puffMap;
    DW.addViaduct = addViaduct;
    DW.addArch = addArch;
    DW.stepSteam = stepSteam;
    DW.addGates = addGates;
    DW.stepBells = stepBells;
    DW.bellSeat = bellSeat;

    var GATE_T = 0.35, LAKE_T = 1.8, SWING_T = 3.2;

    function mats() {
        var s = R.surf;
        if (s.bellMats) return s.bellMats;
        return (s.bellMats = {
            // Matt, like everything here: bronze that has stood out in the rain.
            bronze: new THREE.MeshPhongMaterial({ map: bronzeMap(false), color: 0x9c948a, specular: 0x3a3020, shininess: 22 }),
            sheet: new THREE.MeshPhongMaterial({ map: bronzeMap(true), color: 0x9c948a, specular: 0x3a3020, shininess: 22 }),
            worn: new THREE.MeshLambertMaterial({ map: ashlarMap(), vertexColors: true }),
            dark: new THREE.MeshPhongMaterial({ color: 0x3a3524, specular: 0x241d12, shininess: 12 }),
            timber: new THREE.MeshLambertMaterial({ color: 0x4e3a28 }),
            iron: new THREE.MeshLambertMaterial({ color: 0x35322f }),
            niche: new THREE.MeshLambertMaterial({ color: 0x3d3c3a }),
            stone: new THREE.MeshLambertMaterial({ map: ashlarMap(), color: 0xffffff })
        });
    }

    /* Bronze that has stood out for some centuries, drawn once: brown where it
       is touched, green where the rain sits, streaked down from the shoulder.
       Round a bell (u the way round, v the height) it is cast with a frieze
       and a line of letters; a `flat` sheet has the weather only. */
    var bronzes = {};
    function bronzeMap(flat) {
        if (bronzes[flat]) return bronzes[flat];
        var W = 1024, H = 512, c = document.createElement('canvas'), x = c.getContext('2d'), seed = 23, i;
        function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
        function Y(v) { return (1 - v) * H; }
        c.width = W; c.height = H;
        x.fillStyle = '#80552e';
        x.fillRect(0, 0, W, H);
        for (i = 0; i < 420; i++) {
            var px = rnd() * W, py = rnd() * H, pr = 14 + rnd() * 60, g = x.createRadialGradient(px, py, 0, px, py, pr), t = rnd();
            var ink = t < 0.4 ? '58,36,18,' : t < 0.72 ? '176,122,62,' : '84,124,96,';
            g.addColorStop(0, 'rgba(' + ink + '0.22)'); g.addColorStop(1, 'rgba(' + ink + '0)');
            x.fillStyle = g;
            [0, W, -W].forEach(function (w) { x.setTransform(1, 0, 0, 1, w, 0); x.fillRect(px - pr, py - pr, pr * 2, pr * 2); });
            x.setTransform(1, 0, 0, 1, 0, 0);
        }
        // What the rain has drawn.
        for (i = 0; i < 260; i++) {
            var sx = rnd() * W, sy = flat ? rnd() * H * 0.5 : Y(0.97) + rnd() * H * 0.35, sl = 40 + rnd() * 240, sg = x.createLinearGradient(0, sy, 0, sy + sl);
            var green = rnd() < 0.62;
            sg.addColorStop(0, green ? 'rgba(104,156,126,0.34)' : 'rgba(44,28,14,0.30)'); sg.addColorStop(1, 'rgba(60,60,40,0)');
            x.fillStyle = sg;
            x.fillRect(sx, sy, 1.5 + rnd() * 7, sl);
        }
        if (!flat) {
            var cap = x.createLinearGradient(0, 0, 0, Y(0.76));
            cap.addColorStop(0, 'rgba(98,150,122,0.62)'); cap.addColorStop(1, 'rgba(98,150,122,0)');
            x.fillStyle = cap; x.fillRect(0, 0, W, Y(0.76));
            // Green in the lee of each moulding.
            [0.17, 0.3, 0.7].forEach(function (v) {
                var l = x.createLinearGradient(0, Y(v) - 4, 0, Y(v) + 26);
                l.addColorStop(0, 'rgba(38,30,18,0.7)'); l.addColorStop(0.35, 'rgba(92,142,114,0.5)'); l.addColorStop(1, 'rgba(92,142,114,0)');
                x.fillStyle = l; x.fillRect(0, Y(v) - 4, W, 30);
            });
            // Raised work: dark below and right, light above and left, then its own face.
            var raise = function (draw) {
                [[2.5, 2.5, 'rgba(34,20,8,0.85)'], [-1.5, -1.5, 'rgba(232,186,116,0.8)'], [0, 0, '#9a6b3a']].forEach(function (q) {
                    x.save(); x.translate(q[0], q[1]); x.fillStyle = x.strokeStyle = q[2]; draw(); x.restore();
                });
            };
            raise(function () {
                x.font = '700 38px Georgia, "Times New Roman", serif';
                x.textAlign = 'center'; x.textBaseline = 'middle';
                // The words twice round, or half the players see its back.
                [0, 1].forEach(function (k) {
                    var words = 'PLEASE RING  \u2726  BELLWATER  \u2726', q = W / 2 / words.length;
                    for (var n = 0; n < words.length; n++) x.fillText(words[n], (n + 0.5) * q + k * W / 2, Y(0.775));
                });
            });
            raise(function () {
                x.lineWidth = 3;
                for (var n = 0; n < 32; n++) {
                    // An arcade of pointed arches, a leaf hanging in each.
                    var u = n * 32, y0 = Y(0.615);
                    x.beginPath(); x.moveTo(u, y0); x.quadraticCurveTo(u + 3, y0 + 26, u + 16, y0 + 38); x.quadraticCurveTo(u + 29, y0 + 26, u + 32, y0); x.stroke();
                    x.beginPath(); x.ellipse(u + 16, y0 + 12, 4, 10, 0, 0, 7); x.fill();
                }
                x.fillRect(0, Y(0.62) - 3, W, 4);
            });
        }
        for (i = 0; i < 2600; i++) {
            x.fillStyle = rnd() < 0.5 ? 'rgba(30,18,8,0.12)' : 'rgba(236,196,130,0.10)';
            x.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1 + rnd() * 3);
        }
        var t2 = bronzes[flat] = new THREE.CanvasTexture(c);
        t2.wrapS = THREE.RepeatWrapping;
        t2.anisotropy = 8;
        t2.userData = { shared: true };
        return t2;
    }

    // Coursed blocks, drawn once: warm grey stone, each block its own tone.
    var ashlar = null;
    function ashlarMap() {
        if (ashlar) return ashlar;
        var S = 512, c = document.createElement('canvas'), x = c.getContext('2d'), seed = 7, row, col, i;
        function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
        c.width = c.height = S;
        x.fillStyle = '#6b6860';
        x.fillRect(0, 0, S, S);
        var rows = 8, h = S / rows;
        for (row = 0; row < rows; row++) {
            var n = row % 2 ? 4 : 5, w = S / n, off = row % 2 ? w * 0.5 : w * 0.2;
            for (col = -1; col < n; col++) {
                var tone = 0.84 + rnd() * 0.22, warm = rnd() * 10;
                x.fillStyle = 'rgb(' + Math.round((170 + warm) * tone) + ',' + Math.round(166 * tone) + ',' + Math.round((156 - warm) * tone) + ')';
                [0, S].forEach(function (wrap) {
                    var bx = col * w + off + 2 + wrap, by = row * h + 2, k, e;
                    x.fillRect(bx, by, w - 4, h - 4);
                    // Light along the top edge, shade along the foot, and the corners knocked off.
                    x.fillStyle = 'rgba(255,248,228,0.22)'; x.fillRect(bx, by, w - 4, 3); x.fillRect(bx, by, 2, h - 4);
                    x.fillStyle = 'rgba(34,30,24,0.26)'; x.fillRect(bx, by + h - 9, w - 4, 5); x.fillRect(bx + w - 7, by, 3, h - 4);
                    x.fillStyle = '#6b6860';
                    for (k = 0; k < 7; k++) {
                        e = (row * 31 + col * 17 + k * 47 + 500) % 97 / 97;
                        x.beginPath(); x.arc(bx + e * (w - 4), by + (k % 2 ? 0 : h - 4), 1.5 + (k * 5 + row) % 4, 0, 7); x.fill();
                    }
                    x.fillStyle = 'rgb(' + Math.round((170 + warm) * tone) + ',' + Math.round(166 * tone) + ',' + Math.round((156 - warm) * tone) + ')';
                });
            }
        }
        for (i = 0; i < 5200; i++) {
            x.fillStyle = rnd() < 0.5 ? 'rgba(40,34,26,0.07)' : 'rgba(255,246,224,0.07)';
            x.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 5, 1 + rnd() * 3);
        }
        // Moss in the joints and lichen on the faces.
        for (i = 0; i < 60; i++) {
            x.fillStyle = rnd() < 0.6 ? 'rgba(92,110,58,0.13)' : 'rgba(206,196,150,0.12)';
            x.beginPath();
            x.arc(rnd() * S, rnd() * S, 6 + rnd() * 26, 0, 7);
            x.fill();
        }
        ashlar = new THREE.CanvasTexture(c);
        ashlar.wrapS = ashlar.wrapT = THREE.RepeatWrapping;
        ashlar.anisotropy = 4;
        ashlar.userData = { shared: true };
        return ashlar;
    }

    // A box with the stone laid on it by its place in the world, 4 units to the tile.
    function block(group, x0, y0, z0, w, h, d, mat) {
        var geo = new THREE.BoxGeometry(w, h, d), p = geo.attributes.position, nm = geo.attributes.normal, uv = geo.attributes.uv, i, T = 4;
        var cx = x0 + w / 2, cy = y0 + h / 2, cz = z0 + d / 2;
        for (i = 0; i < p.count; i++) {
            var X = p.getX(i) + cx, Y = p.getY(i) + cy, Z = p.getZ(i) + cz;
            if (Math.abs(nm.getY(i)) > 0.5) uv.setXY(i, X / T, Z / T);
            else if (Math.abs(nm.getX(i)) > 0.5) uv.setXY(i, Z / T, Y / T);
            else uv.setXY(i, X / T, Y / T);
        }
        DW.stand(group, geo, mat || mats().stone, cx, cy, cz);
    }

    // Value noise, 0 to 1, for shaping rock.
    function lump3(x, y, z) {
        function h(a, b, c) { var n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return n - Math.floor(n); }
        var i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = x - i, g = y - j, e = z - k;
        f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); e = e * e * (3 - 2 * e);
        function row(b, c) { return h(i, b, c) + (h(i + 1, b, c) - h(i, b, c)) * f; }
        var lo = row(j, k) + (row(j + 1, k) - row(j, k)) * g, hi = row(j, k + 1) + (row(j + 1, k + 1) - row(j, k + 1)) * g;
        return lo + (hi - lo) * e;
    }

    // One red sandstone from the plateau up; the canyon's own pale top bed made
    // the arch read as bleached wood. Below that, the walls' beds (themes.js).
    var RED = [[-99, '#4b3b37'], [-3.3, '#7a5337'], [-2.3, '#86795b'], [-1.1, '#927461'], [-0.2, '#a9553a'], [1.6, '#b3603e'],
        [2.6, '#a24d33'], [4.0, '#bd6a42'], [5.2, '#aa5637'], [6.6, '#c4754a'], [7.6, '#b05c3b'], [8.6, '#c97f54']];

    /* The natural arch (courses.js → arch): a ring of rock swept along the
       curve the ball is stopped by, so the inside of the opening is where it
       looks. Beds of different hardness go round it level, the soft ones
       standing back, and the outside is lumpy where slabs have come away. */
    function addArch(group, A) {
        var path = [], i, k, N = 150, M = 36, r = A.span / 2, H = A.leg / 2;
        for (i = 0; i < 14; i++) path.push([-r, A.foot + (A.y - A.foot) * i / 14]);
        for (i = 0; i <= 400; i++) {
            // Even steps of angle, so the steep ends get as many as the crown.
            var u = -Math.cos(Math.PI * i / 400);
            path.push([r * u, A.y + A.rise * A.curve(u)]);
        }
        for (i = 13; i >= 0; i--) path.push([r, A.foot + (A.y - A.foot) * i / 14]);
        var len = [0];
        for (i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
        var total = len[len.length - 1], at = 0;
        function on(s) {
            s = Math.max(0, Math.min(total, s));
            for (at = 0; at < len.length - 2 && len[at + 1] < s; at++);
            var f = (s - len[at]) / Math.max(1e-6, len[at + 1] - len[at]);
            return [path[at][0] + (path[at + 1][0] - path[at][0]) * f, path[at][1] + (path[at + 1][1] - path[at][1]) * f];
        }
        var pos = [], uv = [], idx = [];
        for (i = 0; i <= N; i++) {
            var s = total * i / N, p = on(s), a = on(s - 0.9), b = on(s + 0.9);
            var tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty), nx = -ty / tl, ny = tx / tl;
            // Thick legs that spread at the foot, a crown worn thin off the middle.
            var low = Math.max(0, 1 - (p[1] - A.foot) / (A.y - A.foot + 3)), mid = Math.max(0, ny);
            var h = H + (A.crown / 2 - H) * mid + 0.7 * low * low + 0.5 * (lump3(s * 0.3, 1, 2) - 0.4), dz = A.d / 2 * (1 - 0.16 * mid) + 0.6 * low * low;
            for (k = 0; k <= M; k++) {
                var q = k / M * Math.PI * 2, c = Math.cos(q), e = Math.sin(q);
                // Squarer than a tube.
                var sq = 1 / Math.pow(Math.pow(Math.abs(c), 3.2) + Math.pow(Math.abs(e), 3.2), 1 / 3.2);
                var X = p[0] + nx * h * (1 + c * sq), Y = p[1] + ny * h * (1 + c * sq), Z = dz * e * sq;
                // Soft beds eaten back to a ledge, slabs gone off the outside.
                var wy = Y + 0.7 * lump3(X * 0.25, 3, Z * 0.25), bv = wy * 0.62 - Math.floor(wy * 0.62);
                var bed = Math.min(1, Math.max(0, (bv - 0.7) * 14)) * Math.min(1, (1 - bv) * 14);
                var slab = lump3(X * 0.42 + 9, Y * 0.3, Z * 0.5), grain = lump3(X * 1.6, Y * 2.6, Z * 1.6 + 5);
                var out = 0.5 + 0.5 * c, cut = 0.13 * bed + 0.2 * grain + (0.1 + 0.75 * out) * Math.min(1, Math.max(0, (slab - 0.35) * 3.2));
                X -= nx * c * sq * cut; Y -= ny * c * sq * cut; Z -= e * sq * cut * 0.8;
                pos.push(X + A.cx, Y, Z + A.z);
                uv.push(s / 4, k / M * 3);
                if (i < N && k < M) { var v = i * (M + 1) + k; idx.push(v, v + 1, v + M + 1, v + 1, v + M + 2, v + M + 1); }
            }
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        // The seam is one line of rock: give both its edges the same light.
        var nm = geo.attributes.normal;
        for (i = 0; i <= N; i++) {
            var v0 = i * (M + 1), v1 = v0 + M, sx = nm.getX(v0) + nm.getX(v1), sy = nm.getY(v0) + nm.getY(v1), sz = nm.getZ(v0) + nm.getZ(v1), sl = Math.hypot(sx, sy, sz) || 1;
            nm.setXYZ(v0, sx / sl, sy / sl, sz / sl); nm.setXYZ(v1, sx / sl, sy / sl, sz / sl);
        }
        var mesh = new THREE.Mesh(geo, R.surf.archMat || (R.surf.archMat = DW.strataOn(new THREE.MeshLambertMaterial(), RED, 1, true)));
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
    }

    /* A length of ruined wall. The ball meets the whole box; what has fallen
       off it is only off the top, above any shot that reaches it. */
    function addAshlar(group, wall) {
        var x = wall.w >= wall.d, L = x ? wall.w : wall.d, base = wall.base || 0, at = 0, k = 0;
        var seed = Math.abs(Math.round(wall.x * 31 + wall.z * 17)) + 3;
        function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
        if (wall.kind === 'archway') { block(group, wall.x, base, wall.z, wall.w, wall.h, wall.d); return; }
        // The break wanders along the top a stone at a time; the ends and what is over a doorway stand full height.
        var full = wall.h, down = 0, cx = wall.x + wall.w / 2, cz = wall.z + wall.d / 2;
        while (at < L - 1e-6) {
            var w = Math.min(L - at, 0.62 + rnd() * 0.5);
            if (L - at - w < 0.4) w = L - at;
            var end = Math.min(at, L - at - w) < 0.1 && L > 5;
            down = Math.max(0, Math.min(1.25, down + (Math.floor(rnd() * 5) - 1.9) * 0.25));
            var fall = k++ === 0 || end ? 0 : Math.round(down * 4) / 4 * Math.min(1, wall.h / 5), top = full - fall;
            if (x) worn(group, wall.x + at, base, wall.z, w, top, wall.d);
            else worn(group, wall.x, base, wall.z + at, wall.w, top, w);
            // A loose stone or two on the break, under the height the ball meets.
            if (fall > 0.3 && rnd() < 0.75) {
                var q = 0.24 + rnd() * 0.2, u = at + w * (0.25 + rnd() * 0.5) - L / 2, v = (rnd() - 0.5) * 0.4;
                var geo0 = new THREE.BoxGeometry(q * 1.5, q, q * 1.2);
                tint(geo0, function () { return [0.92, 0.92, 0.86]; });
                DW.stand(group, geo0, mats().worn, cx + (x ? u : v), base + top + q * 0.42, cz + (x ? v : u), 0, rnd() * 3, 0);
            }
            at += w;
        }
        if (R.ruins && L > 2.5 && wall.h + base > 3) R.ruins.push({ x: cx, z: cz, L: L, T: x ? wall.d : wall.w, along: x, top: wall.h + base, seed: seed });
        // Blind lancets down both faces of a long one, a course of stone round each.
        var n = L > 5 && wall.h + base > 4.5 ? Math.floor((L - 1.4) / 2.6) : 0, i, f;
        for (i = 0; i < n; i++) for (f = -1; f <= 1; f += 2) {
            var a = -L / 2 + L * (i + 0.5) / n, off = f * ((x ? wall.d : wall.w) / 2 + 0.03);
            [[0.62, mats().stone, 0], [0.44, mats().niche, 0.03]].forEach(function (q) {
                var geo = lancet(q[0], 2.5 + (q[0] - 0.44));
                DW.stand(group, geo, q[1], wall.x + wall.w / 2 + (x ? a : off + f * q[2]), 1.5 - (q[0] - 0.44),
                    wall.z + wall.d / 2 + (x ? off + f * q[2] : a), 0, x ? (f < 0 ? Math.PI : 0) : f * Math.PI / 2, 0);
            });
        }
    }

    /* ── the viaduct ────────────────────────────────────────────────────
       Bell Heather's (courses.viaduct): the piers and the arches in one
       length of coursed stone, a ring of dressed stone round each arch, and
       bands where the arches spring, under the parapet and at the foot. It
       runs on past the stakes until the fells take it. */
    function addViaduct(group, V) {
        var step = V.span + V.pier, r = V.span / 2, FOOT = -7, zc = V.z + V.d / 2;
        var k0 = Math.ceil((V.x0 - V.at) / step), k1 = Math.floor((V.x1 - V.at) / step), k, c;
        var X0 = V.at + k0 * step - r - V.pier, X1 = V.at + k1 * step + r + V.pier;
        var S = mats(), sh = new THREE.Shape();
        var ring = S.ring || (S.ring = new THREE.MeshLambertMaterial({ map: ashlarMap(), color: 0xe2dcd2 }));
        sh.moveTo(X0, FOOT);
        for (k = k0; k <= k1; k++) {
            c = V.at + k * step;
            sh.lineTo(c - r, FOOT); sh.lineTo(c - r, V.spring);
            for (var a = 1; a <= 14; a++) sh.lineTo(c - r * Math.cos(Math.PI * a / 14), V.spring + r * Math.sin(Math.PI * a / 14));
            sh.lineTo(c + r, FOOT);
        }
        sh.lineTo(X1, FOOT); sh.lineTo(X1, V.deck); sh.lineTo(X0, V.deck); sh.lineTo(X0, FOOT);
        function lay(shape, d, mat) {
            var geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 14 });
            var p = geo.attributes.position, nm = geo.attributes.normal, uv = geo.attributes.uv, i;
            for (i = 0; i < p.count; i++) {
                var side = Math.abs(nm.getZ(i)) < 0.5;
                uv.setXY(i, (side ? p.getZ(i) + 0.7 : p.getX(i)) / 2.4, (side && Math.abs(nm.getY(i)) > 0.7 ? p.getX(i) : p.getY(i)) / 2.4);
            }
            DW.stand(group, geo, mat, 0, 0, zc - d / 2);
        }
        lay(sh, V.d, S.grit || (S.grit = new THREE.MeshLambertMaterial({ map: ashlarMap(), color: 0xcdc8c2 })));
        for (k = k0; k <= k1; k++) {
            c = V.at + k * step;
            var rg = new THREE.Shape();
            rg.absarc(c, V.spring, r + 0.42, 0, Math.PI, false);
            rg.absarc(c, V.spring, r - 0.02, Math.PI, 0, true);
            lay(rg, V.d + 0.14, ring);
        }
        for (k = k0; k <= k1 + 1; k++) {
            c = V.at + k * step - r - V.pier;
            band(c - 0.1, V.spring - 0.24, V.pier + 0.2, 0.24, V.d + 0.24);
            band(c - 0.16, FOOT, V.pier + 0.32, -FOOT + 0.55, V.d + 0.36);
        }
        function band(x, y, w, h, d) { block(group, x, y, zc - d / 2, w, h, d, ring); }
        band(X0, V.deck - 0.32, X1 - X0, 0.2, V.d + 0.3);
        band(X0, V.deck, X1 - X0, 0.34, 0.16, 0);
        addSteam(group, V, X0, X1);
    }

    /* The train: an engine and tender in black and green, five coaches in
       maroon with their lamps lit, all one mesh with its colours in the
       vertices (and the windows another), so it is two draws. Its smoke is
       one instanced puff, turned to the eye. */
    function addSteam(group, V, X0, X1) {
        var parts = [], lit = [], at = 0, i, k;
        function add(list, geo, hex, x, y, z, rz, rx) {
            if (rz) geo.rotateZ(rz);
            if (rx) geo.rotateX(rx);
            geo.translate(x, y, z);
            list.push({ geo: geo.index ? geo.toNonIndexed() : geo, c: new THREE.Color(hex) });
        }
        function box(l, h, d, hex, x, y, z, list) { add(list || parts, new THREE.BoxGeometry(l, h, d), hex, x, y, z); }
        function tube(r0, r1, l, hex, x, y, z, rz, rx) { add(parts, new THREE.CylinderGeometry(r0, r1, l, 14), hex, x, y, z, rz, rx); }
        function wheels(xs, r) { xs.forEach(function (x) { [-1, 1].forEach(function (s) { tube(r, r, 0.06, 0x17171a, x, r, s * 0.3, 0, Math.PI / 2); }); }); }
        var GREEN = 0x23472f, BLACK = 0x1b1b1e, BRASS = 0xc09a4a, MAROON = 0x7a2230, CREAM = 0xd9c9a0, ROOF = 0x4a4744;
        // The engine's nose is at x = 0 and the rest runs back from it.
        wheels([-0.95, -1.4, -1.85], 0.27); wheels([-0.3, -0.55], 0.14);
        box(2.7, 0.1, 0.6, BLACK, -1.35, 0.32, 0);
        box(0.06, 0.16, 0.66, 0xa8231f, -0.02, 0.33, 0);
        tube(0.27, 0.27, 1.75, GREEN, -1.05, 0.68, 0, Math.PI / 2);
        tube(0.285, 0.285, 0.36, BLACK, -0.32, 0.68, 0, Math.PI / 2);
        [-0.75, -1.2, -1.65].forEach(function (x) { tube(0.28, 0.28, 0.04, BRASS, x, 0.68, 0, Math.PI / 2); });
        tube(0.1, 0.08, 0.32, BLACK, -0.32, 1.06, 0);
        tube(0.1, 0.13, 0.18, BRASS, -1.0, 1.0, 0);
        box(0.62, 0.78, 0.64, GREEN, -2.2, 0.76, 0); box(0.76, 0.06, 0.72, BLACK, -2.18, 1.18, 0);
        box(1.3, 0.55, 0.62, GREEN, -3.45, 0.62, 0); box(1.1, 0.12, 0.5, 0x0e0e10, -3.45, 0.93, 0); wheels([-3.0, -3.45, -3.9], 0.17);
        at = -4.25;
        for (i = 0; i < 5; i++) {
            var L = 3.3, m = at - L / 2;
            box(L, 0.36, 0.66, MAROON, m, 0.46, 0); box(L, 0.34, 0.65, CREAM, m, 0.8, 0);
            box(L + 0.02, 0.08, 0.7, ROOF, m, 1.0, 0); box(L - 0.1, 0.07, 0.5, ROOF, m, 1.07, 0);
            wheels([m - 1.25, m - 0.9, m + 0.9, m + 1.25], 0.13);
            for (k = 0; k < 7; k++) box(0.3, 0.2, 0.67, 0xffd58a, m - 1.38 + k * 0.46, 0.8, 0, lit);
            at -= L + 0.14;
        }
        var g = new THREE.Group();
        g.add(weld(parts, new THREE.MeshLambertMaterial({ vertexColors: true })));
        g.add(weld(lit, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffb850, emissiveIntensity: 0.55 })));
        g.children[0].castShadow = true;
        g.position.set(X0, V.deck + 0.02, V.z + V.d / 2);
        group.add(g);
        var smoke = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
            map: puffMap(), color: 0xf1ece6, transparent: true, opacity: 0.5, depthWrite: false }), PUFFS);
        smoke.frustumCulled = false; smoke.renderOrder = 3;
        group.add(smoke);
        R.steam = { g: g, smoke: smoke, x0: X0, x1: X1, len: -at, y: V.deck, z: V.z + V.d / 2, x: V.at - 13, puffs: [], due: 0 };
        for (i = 0; i < 60; i++) stepSteam(1 / 20);
    }
    var PUFFS = 64, PACE = 5.5, GAP = 70;      // units a second, and how far round out of sight it goes
    function weld(list, mat) {
        var n = 0, P3, N3, C3, at = 0, geo = new THREE.BufferGeometry();
        list.forEach(function (q) { n += q.geo.attributes.position.count; });
        P3 = new Float32Array(n * 3); N3 = new Float32Array(n * 3); C3 = new Float32Array(n * 3);
        list.forEach(function (q) {
            var m = q.geo.attributes.position.count, i;
            P3.set(q.geo.attributes.position.array, at * 3); N3.set(q.geo.attributes.normal.array, at * 3);
            for (i = 0; i < m; i++) { C3[(at + i) * 3] = q.c.r; C3[(at + i) * 3 + 1] = q.c.g; C3[(at + i) * 3 + 2] = q.c.b; }
            at += m; q.geo.dispose();
        });
        geo.setAttribute('position', new THREE.BufferAttribute(P3, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(N3, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(C3, 3));
        return new THREE.Mesh(geo, mat);
    }
    var puff = null;
    function puffMap() {
        if (puff) return puff;
        var c = document.createElement('canvas'), x = c.getContext('2d'), i, seed = 5;
        function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
        c.width = c.height = 64;
        for (i = 0; i < 16; i++) {
            var a = rnd() * 6.28, q = rnd() * 13, X = 32 + Math.cos(a) * q, Y = 32 + Math.sin(a) * q, r = 9 + rnd() * 8;
            var gr = x.createRadialGradient(X, Y, 0, X, Y, r);
            gr.addColorStop(0, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
            x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
        }
        puff = new THREE.CanvasTexture(c);
        puff.userData = { shared: true };
        return puff;
    }
    var _sm = new THREE.Matrix4(), _sp = new THREE.Vector3(), _ss = new THREE.Vector3();
    function stepSteam(dt) {
        var S = R.steam, i, p, u;
        S.x += PACE * dt;
        if (S.x > S.x1 + S.len + GAP) S.x = S.x0;
        var on = S.x <= S.x1 + S.len;
        S.g.visible = on;
        S.g.position.x = S.x;
        S.due -= dt;
        if (S.due <= 0 && S.x < S.x1) {
            S.due = 0.09;
            S.puffs.push({ x: S.x - 0.32, y: S.y + 1.3, z: S.z, t: 0, s: 0.75 + 0.6 * Math.random(), j: 2 * Math.random() - 1 });
            if (S.puffs.length > PUFFS) S.puffs.shift();
        }
        for (i = 0; i < PUFFS; i++) {
            p = S.puffs[i];
            u = p ? (p.t += dt) / 6 : 1;
            if (u >= 1) _ss.set(0, 0, 0);
            else {
                // Up fast and then along with the wind, thinning as it spreads.
                _ss.setScalar(p.s * (0.5 + 2.1 * Math.sqrt(u)) * Math.min(1, (1 - u) * 2.2));
                _sp.set(p.x + 1.1 * p.t * u, p.y + (2.2 + 0.35 * p.j) * (1 - Math.exp(-p.t * 0.7)), p.z + (0.5 + 0.08 * p.j) * p.t);
            }
            _sm.compose(_sp, R.camera ? R.camera.quaternion : S.g.quaternion, _ss);
            S.smoke.setMatrixAt(i, _sm);
        }
        S.smoke.instanceMatrix.needsUpdate = true;
    }

    function tint(geo, f) {
        var p = geo.attributes.position, c = new Float32Array(p.count * 3);
        for (var i = 0; i < p.count; i++) c.set(f(p.getX(i), p.getY(i), p.getZ(i)), i * 3);
        geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    // A block of old wall: damp and green for the first metre, pale in the middle, dark where the rain runs off the top.
    function worn(group, x0, y0, z0, w, h, d) {
        var geo = new THREE.BoxGeometry(w, h, d, 1, 6, 1), p = geo.attributes.position, nm = geo.attributes.normal, uv = geo.attributes.uv, i, T = 4;
        var cx = x0 + w / 2, cy = y0 + h / 2, cz = z0 + d / 2, HI = [0, 2.6, 3.4, 4.4, 0, 0, 0];
        HI[4] = Math.max(4.6, h - 1.3); HI[5] = Math.max(4.8, h - 0.5); HI[6] = h;
        for (i = 0; i < p.count; i++) {
            // Its rows stand where the weather changes, not evenly.
            if (h > 5.4) p.setY(i, HI[Math.round((p.getY(i) + h / 2) / h * 6)] - h / 2);
            var X = p.getX(i) + cx, Y = p.getY(i) + cy, Z = p.getZ(i) + cz;
            if (Math.abs(nm.getY(i)) > 0.5) uv.setXY(i, X / T, Z / T);
            else if (Math.abs(nm.getX(i)) > 0.5) uv.setXY(i, Z / T, Y / T);
            else uv.setXY(i, X / T, Y / T);
        }
        tint(geo, function (X, Y, Z) {
            var up = Y + cy, wet = Math.max(0, 1 - Math.max(0, up) / 1.4), rain = Math.max(0, 1 - (h + y0 - up) / 1.2);
            var n = 0.9 + 0.1 * lump3((X + cx) * 0.7, up * 0.5, (Z + cz) * 0.7), k = n * (1 - 0.40 * wet - 0.30 * rain);
            return [k * (1 - 0.10 * wet), k, k * (1 - 0.16 * wet - 0.06 * rain)];
        });
        DW.stand(group, geo, mats().worn, cx, cy, cz);
    }

    /* What has grown on the abbey since: ivy up the walls out of the turf, some
       hanging off the top, bushes at their feet, and heather round the rims of
       the islands. Leaf cards with nothing solid in them, so none stands near
       the tee, the cup or a bell. */
    var IVY = [0x3f6b34, 0x365f33, 0x4c7a3a, 0x55803c], SCRUB = [0x4a7038, 0x5d7f3e, 0x7a5a78, 0x8a6684];
    function overgrow(group, hole) {
        var ruins = R.ruins || [], list = [], seed = 5150, i;
        R.ruins = null;
        function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
        function pick(a) { return a[Math.floor(rnd() * a.length)]; }
        function clear(x, z, m) {
            if (Math.hypot(x - hole.tee.x, z - hole.tee.z) < 3.4 || Math.hypot(x - hole.cup.x, z - hole.cup.z) < 3.6) return false;
            return !(hole.allWalls || hole.walls).some(function (w) {
                return (w.kind === 'bell' || w.kind === 'gong' || w.gate) && x > w.x - m && x < w.x + w.w + m && z > w.z - m && z < w.z + w.d + m;
            });
        }
        function ground(x, z) { var s = P.surfaceTop(hole, x, z); return s ? s.y : null; }
        ruins.forEach(function (q) {
            for (var f = -1; f <= 1; f += 2) {
                var plants = Math.max(1, Math.round(q.L / 5.5));
                for (var p = 0; p < plants; p++) {
                    var u0 = (rnd() - 0.5) * (q.L - 1), reach = 1.8 + rnd() * 3.2, n = Math.round(reach * 20), out = f * (q.T / 2 + 0.02);
                    for (i = 0; i < n; i++) {
                        // It spreads as it climbs, and thins.
                        var v = Math.pow(rnd(), 1.35) * reach, u = u0 + Math.sin(v * 1.3 + u0) * 0.35 + (rnd() - 0.5) * (1.5 - v * 0.2), s = (0.34 - 0.04 * v) * (0.75 + rnd() * 0.5);
                        if (Math.abs(u) > q.L / 2 - 0.1) continue;
                        var x = q.x + (q.along ? u : out), z = q.z + (q.along ? out : u), g = ground(q.x + (q.along ? u0 : out * 1.5), q.z + (q.along ? out * 1.5 : u0));
                        if (g === null || g + v > q.top - 0.7 || !clear(x, z, 0.4)) continue;
                        list.push({ x: x, y: g + v - 0.12, z: z, s: s, yaw: rnd() * 6.28, hex: pick(IVY) });
                    }
                }
                for (i = 0; i < q.L * 0.9; i++) {
                    var fu = (rnd() - 0.5) * q.L, fo = f * (q.T / 2 + 0.1 + rnd() * 0.3), fx = q.x + (q.along ? fu : fo), fz = q.z + (q.along ? fo : fu), fg = ground(fx, fz);
                    if (fg !== null && fg > -0.2 && clear(fx, fz, 0.5)) list.push({ x: fx, y: fg - 0.05, z: fz, s: 0.16 + rnd() * 0.22, yaw: rnd() * 6.28, hex: pick(rnd() < 0.7 ? IVY : SCRUB) });
                }
            }
            for (i = 0; i < q.L * 1.5; i++) {
                // In a few heaps along the top, not all along it.
                var tu = (Math.floor(rnd() * 3) - 1 + (rnd() - 0.5) * 0.4) * (q.L - 1) * 0.36, ts = 0.2 + rnd() * 0.22;
                list.push({ x: q.x + (q.along ? tu : 0), y: q.top - 0.65 - rnd() * 0.5, z: q.z + (q.along ? 0 : tu), s: ts + q.T * 0.42, yaw: rnd() * 6.28, hex: pick(IVY) });
            }
        });
        hole.pads.forEach(function (p) {
            if (!p.stands || !p.r) return;
            var cx = p.x + p.w / 2, cz = p.z + p.d / 2, n = Math.round((p.rx + p.rz) * 1.7), a0 = rnd() * 6.28;
            for (i = 0; i < n; i++) {
                if (rnd() < 0.35) { a0 += 0.5; continue; }
                var a = a0 + i / n * 6.2832 + rnd() * 0.25, k = P.padRadius(p, a) / p.r * (0.95 - rnd() * 0.05), x = cx + Math.cos(a) * p.rx * k, z = cz + Math.sin(a) * p.rz * k, g = ground(x, z);
                if (g !== null && Math.abs(g - p.y) < 0.4 && clear(x, z, 1.2)) list.push({ x: x, y: g - 0.05, z: z, s: 0.18 + rnd() * 0.26, yaw: rnd() * 6.28, hex: pick(SCRUB) });
            }
        });
        if (list.length) R.leafBushes(group, list, { lo: true, cast: false, made: true });
    }

    // A pointed window, `r` half its width, standing on its sill.
    function lancet(r, h) {
        var s = new THREE.Shape(), foot = h - r * 1.7;
        s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, foot);
        s.quadraticCurveTo(r, foot + r * 1.1, 0, h);
        s.quadraticCurveTo(-r, foot + r * 1.1, -r, foot);
        return new THREE.ShapeGeometry(s, 8);
    }

    function part(g, geo, mat, x, y, z) {
        var m = new THREE.Mesh(geo, mat);
        m.position.set(x || 0, y || 0, z || 0);
        m.castShadow = m.receiveShadow = true;
        g.add(m);
        return m;
    }

    /* A bell on its plinth, as wide all the way up as the ball finds it (the
       waist is drawn in by a tenth and no more). */
    function addBell(group, wall) {
        var M = mats(), r = wall.w / 2, base = wall.base || 0, h = wall.h, u = Math.min(1, r / 1.2), foot = 0.55 * u;
        var g = new THREE.Group(), body = new THREE.Group(), own = M.bronze.clone();
        g.position.set(wall.x + r, base, wall.z + r);
        block(group, wall.x + r * 0.12, base - 0.3, wall.z + r * 0.12, r * 1.76, 0.3 + foot - 0.12 * u, r * 1.76);
        part(g, new THREE.CylinderGeometry(r * 0.98, r, 0.14 * u, 40), M.dark, 0, foot - 0.07 * u, 0);
        body.position.y = foot;
        var H = h - foot - 0.22 * u, pts = [[0.99, 0], [1, 0.05], [0.985, 0.1], [0.93, 0.2], [0.9, 0.36], [0.885, 0.55], [0.86, 0.72], [0.8, 0.86], [0.64, 0.96], [0.36, 1], [0, 1.01]]
            .map(function (q) { return new THREE.Vector2(q[0] * r, q[1] * H); });
        var skin = new THREE.LatheGeometry(pts, 48), sp = skin.attributes.position, su = skin.attributes.uv;
        for (var vi = 0; vi < sp.count; vi++) su.setY(vi, sp.getY(vi) / (1.01 * H));
        part(body, skin, own);
        [[0.955, 0.17], [0.92, 0.3], [0.885, 0.7]].forEach(function (q) {
            var t = part(body, new THREE.TorusGeometry(q[0] * r, 0.035 * u, 8, 48), M.dark, 0, q[1] * H, 0);
            t.rotation.x = Math.PI / 2;
        });
        // The crown it was hung by: two loops crossed.
        for (var lk = 0; lk < 2; lk++) part(body, new THREE.TorusGeometry(0.2 * u, 0.065 * u, 8, 20), M.dark, 0, H + 0.12 * u, 0).rotation.y = 0.6 + lk * Math.PI / 2;
        g.add(body);
        group.add(g);
        R.bells.list.push({ wall: wall, g: g, body: body, mat: own, t: SWING_T, ax: 1, az: 0 });
    }

    // The plate: bronze in a timber frame, hung square to the box it is played off.
    function addGong(group, wall) {
        var M = mats(), B = P.wallBox(wall, 0), g = new THREE.Group(), body = new THREE.Group(), own = M.sheet.clone(), k, t;
        g.position.set(B.cx, B.base, B.cz);
        g.rotation.y = B.yaw;
        part(body, new THREE.BoxGeometry(wall.w - 0.5, wall.h - 0.5, wall.d * 0.86), own, 0, wall.h / 2, 0);
        for (k = -1; k <= 1; k += 2) {
            for (t = 0; t < 3; t++) part(body, new THREE.TorusGeometry(0.55 + t * 0.55, 0.05, 8, 48), M.dark, 0, wall.h / 2, k * wall.d * 0.43);
            part(g, new THREE.BoxGeometry(0.34, wall.h + 0.3, wall.d), M.timber, k * (wall.w / 2 - 0.17), wall.h / 2 + 0.15, 0);
        }
        part(g, new THREE.BoxGeometry(wall.w, 0.34, wall.d), M.timber, 0, wall.h - 0.17, 0);
        part(g, new THREE.BoxGeometry(wall.w, 0.5, wall.d), M.timber, 0, 0.35, 0);
        g.add(body);
        group.add(g);
        R.bells.list.push({ wall: wall, g: g, body: body, mat: own, t: SWING_T, ax: 0, az: 0, flat: true });
    }

    // Every gate on the hole, open or shut: base.walls leaves the open ones out.
    function addGates(group, hole) {
        if (hole.after) DW.addChain(group, hole);
        if (hole.long && R.ruins) overgrow(group, hole);
        (hole.allWalls || []).forEach(function (w) {
            if (!w.gate || w.kind === 'domino' || w.kind === 'book') return;     // render-chain.js
            if (w.kind === 'target') { addTarget(group, w); return; }
            var M = mats(), low = w.h < 2, bar = low ? 0.09 : 0.17, gapY = low ? 0.32 : 0.8, y1 = low ? 0.3 : 0.5, x = w.w >= w.d, L = x ? w.w : w.d, D = x ? w.d : w.w, n = Math.max(3, Math.round(L / (low ? 0.24 : 0.42))), i, geos = [];
            var g = new THREE.Group(), inner = new THREE.Group(), y;
            g.position.set(w.x + w.w / 2, w.base || 0, w.z + w.d / 2);
            if (!x) inner.rotation.y = Math.PI / 2;
            function bars(list, mat) {
                var m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, list.length), o = new THREE.Object3D();
                list.forEach(function (b, k) {
                    o.position.set(b[0], b[1], b[2]); o.scale.set(b[3], b[4], b[5]); o.updateMatrix(); m.setMatrixAt(k, o.matrix);
                });
                m.castShadow = m.receiveShadow = true;
                m.frustumCulled = false;
                inner.add(m);
            }
            for (i = 0; i <= n; i++) geos.push([-L / 2 + 0.09 + (L - 0.18) * i / n, w.h / 2, 0, bar, w.h, D * 0.55]);
            for (y = y1; y < w.h; y += gapY) geos.push([0, y, 0, L, bar, D * 0.8]);
            bars(geos, M.timber);
            geos = [];
            for (y = y1; y < w.h; y += gapY) for (i = 0; i <= n; i++) geos.push([-L / 2 + 0.09 + (L - 0.18) * i / n, y, 0, bar * 0.6, bar * 0.6, D * 0.92]);
            bars(geos, M.iron);
            g.add(inner);
            group.add(g);
            R.bells.gates.push({ wall: w, g: g, y0: w.base || 0, at: -1 });
        });
    }

    // A drop target: a rubber-backed plate with a lit face, in the Parlour's colours.
    var TARGET_HUES = [0x7cc850, 0xf0b440, 0x46b8c8];
    function addTarget(group, w) {
        var g = new THREE.Group(), base = w.base || 0, hue = TARGET_HUES[w.bell % 3], k;
        var face = new THREE.MeshPhongMaterial({ color: hue, emissive: hue, emissiveIntensity: 0.35, specular: 0x222222, shininess: 10 });
        var pale = new THREE.MeshLambertMaterial({ color: 0xf4ecd8, emissive: 0x3a362c });
        g.position.set(w.x + w.w / 2, base, w.z + w.d / 2);
        part(g, new THREE.BoxGeometry(w.w, w.h, w.d), face, 0, w.h / 2, 0);
        for (k = -1; k <= 1; k += 2) {
            var ring = part(g, new THREE.RingGeometry(0.11, 0.17, 28), pale, 0, w.h / 2 + 0.05, k * (w.d / 2 + 0.004));
            var dot = part(g, new THREE.CircleGeometry(0.055, 20), pale, 0, w.h / 2 + 0.05, k * (w.d / 2 + 0.004));
            if (k < 0) ring.rotation.y = dot.rotation.y = Math.PI;
        }
        group.add(g);
        R.bells.gates.push({ wall: w, g: g, y0: base, at: -1 });
    }

    var _slide = {};
    function stepBells(dt, world) {
        var S = R.bells, hole = world && world.hole, i, b, q, k;
        if (!S || !S.on || !hole) return;
        var rung = R.rungNow = hole.rung || 0, busy = false;
        for (i = 0; i < S.gates.length; i++) {
            q = S.gates[i];
            var want = P.gateOpen(q.wall, rung) ? 1 : 0;
            if (q.at < 0) q.at = want;
            else if (q.at !== want) {
                q.at = want > q.at ? Math.min(want, q.at + dt / GATE_T) : Math.max(want, q.at - dt / GATE_T);
                busy = true;
            }
            k = q.at * q.at * (3 - 2 * q.at);
            q.g.position.y = q.y0 - k * (q.wall.h + 0.4);
            q.g.visible = q.at < 1;
            // A target that slides (Drop Targets) stands where the ball would meet it.
            if (q.wall.move) q.g.position.x = P.wallBox(q.wall, world.time, _slide).cx;
        }
        var lake = hole.water && hole.water[0];
        if (lake && lake.levels) {
            if (S.lake === null) S.lake = lake.y;
            if (Math.abs(S.lake - lake.y) > 1e-4) {
                var gap = lake.y - S.lake, step = Math.max(0.15, Math.abs(gap) * 1.6) * dt * 1.8 / LAKE_T;
                S.lake += Math.abs(gap) <= step ? gap : (gap > 0 ? step : -step);
                busy = true;
            }
            for (i = 0; i < S.wet.length; i++) S.wet[i].m.position.y = S.wet[i].y + S.lake - S.built;
        }
        for (i = 0; i < S.list.length; i++) {
            b = S.list[i];
            if (b.t < SWING_T) {
                b.t = Math.min(SWING_T, b.t + dt);
                var a = Math.pow(1 - b.t / SWING_T, 2) * 0.09 * Math.sin(b.t * 13);
                if (b.flat) b.body.position.z = a * 0.8;
                else b.body.rotation.set(a * b.az, 0, -a * b.ax);
                busy = true;
            }
            // A bell that has rung keeps a little of the light on it.
            var lit = (rung >> b.wall.bell) & 1 ? 0.3 : 0, flash = Math.max(0, 1 - b.t / 0.7) * 0.5;
            b.mat.emissive.setHex(0xd88a2a).multiplyScalar(lit * 0.7 + flash);
        }
        if (S.chain && DW.stepChain(world, rung)) busy = true;
        S.busy = busy;
    }

    /* A shot at a bell is watched from above and behind (`hole.watch`: the
       seat, and the point it looks towards), with the bell and what it moves
       in one picture. The chase would ride the ball into the wall and miss
       the gate going down behind it. Laid over whatever the camera is doing
       and let go once the ball is down and the lake has settled. */
    var WATCH_IN = 0.7, WATCH_OUT = 0.9, WATCH_HOLD = 1.1;
    var _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _eye = new THREE.Vector3(), _at = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
    function bellSeat(dt, world) {
        var S = R.bells, W = world.hole.watch, b = world.ball;
        if (!W || R.replay || R.lap || R.dive || R.fly || R.cam.mode !== 'follow') { S.w = 0; S.watch = false; S.was = false; return; }
        if (world.moving && !S.was) {
            S.watch = world.hole.needs ? !!P.bellDue(world.hole) : !world.hole.rung;
            S.hold = WATCH_HOLD;
            S.bx = b.x; S.by = b.y; S.bz = b.z;
        }
        S.was = !!world.moving;
        if (S.watch && !world.moving && (S.hold -= dt) <= 0) S.watch = false;
        S.w = Math.max(0, Math.min(1, (S.w || 0) + (S.watch ? dt / WATCH_IN : -dt / WATCH_OUT)));
        if (S.w <= 0) return;
        // It leans towards the ball, a third of the way and late.
        var e = 1 - Math.pow(0.05, dt), k = S.w * S.w * (3 - 2 * S.w);
        S.bx += (b.x - S.bx) * e; S.by += (b.y - S.by) * e; S.bz += (b.z - S.bz) * e;
        _eye.set(W.eye[0], W.eye[1], W.eye[2]);
        _at.set(W.at[0] + (S.bx - W.at[0]) * 0.3, W.at[1] + (S.by - W.at[1]) * 0.3, W.at[2] + (S.bz - W.at[2]) * 0.3);
        _q.setFromRotationMatrix(_m.lookAt(_eye, _at, _up));
        R.camera.position.lerp(_eye, k);
        R.camera.quaternion.slerp(_q, k);
        R.camera.updateMatrixWorld();
    }

    R.rang = function (wall, vx, vz) {
        ((R.bells && R.bells.list) || []).forEach(function (b) {
            if (b.wall !== wall) return;
            var s = Math.hypot(vx, vz) || 1;
            b.t = 0; b.ax = vx / s || 1; b.az = vz / s;
        });
    };
})(window.G3 = window.G3 || {});
