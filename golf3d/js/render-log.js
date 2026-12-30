/* The fallen giant on The Avenue (courses.js → hollowLog): a hollow trunk
   with its roots torn up round the mouth and its top rotted open, so that the
   ball is seen all the way through. One mesh of bark, wood and moss coloured
   by the vertex, and a wet run of water on its floor (physics.rideFlume). */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R;

    function hash(a, b) { var n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); }
    function noise(x, y) {
        var i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
        f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
        return (hash(i, j) * (1 - f) + hash(i + 1, j) * f) * (1 - g) + (hash(i, j + 1) * (1 - f) + hash(i + 1, j + 1) * f) * g;
    }
    function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
    function rgb(h) { var c = DW.lin ? DW.lin(h) : new THREE.Color(h); return [c.r, c.g, c.b]; }

    // A grid of points into one indexed heap; `f(i, j)` gives [x, y, z, colour].
    function Heap() { this.p = []; this.c = []; this.i = []; this.t = []; }
    // `su`, `sv`: how often the grain repeats across `j` and along `i`.
    Heap.prototype.sheet = function (n, m, f, flip, su, sv) {
        var o = this.p.length / 3, i, j, v, k;
        for (i = 0; i <= n; i++) for (j = 0; j <= m; j++) { v = f(i, j); this.p.push(v[0], v[1], v[2]); this.c.push(v[3][0], v[3][1], v[3][2]); this.t.push((v[4] === undefined ? j / m : v[4]) * (su || 1), i / n * (sv || 1)); }
        for (i = 0; i < n; i++) for (j = 0; j < m; j++) {
            k = o + i * (m + 1) + j;
            if (flip) this.i.push(k, k + 1, k + m + 1, k + 1, k + m + 2, k + m + 1);
            else this.i.push(k, k + m + 1, k + 1, k + 1, k + m + 1, k + m + 2);
        }
    };
    Heap.prototype.mesh = function (mat) {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
        g.setIndex(this.i); g.computeVertexNormals();
        var m = new THREE.Mesh(g, mat);
        m.castShadow = m.receiveShadow = true;
        return m;
    };

    // Long furrows and short cracks, in greys that the vertex colours are laid over.
    function grain() {
        var N = 256, c = document.createElement('canvas'), x = c.getContext('2d'), im = (c.width = c.height = N, x.createImageData(N, N)), i, j, k, v;
        function wrap(u, w, fu, fw) {          // noise that meets itself at the edges
            var a = u * fu, b = w * fw, s = u, t = w;
            return (noise(a, b) * (1 - s) + noise(a - fu, b) * s) * (1 - t) + (noise(a, b - fw) * (1 - s) + noise(a - fu, b - fw) * s) * t;
        }
        for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
            var u = i / N, w = j / N;
            // Streaks many times longer than they are wide, at three sizes.
            v = wrap(u, w, 14, 2); v = 0.5 * Math.abs(v * 2 - 1);
            v = 0.52 + 0.55 * v + 0.34 * (wrap(u, w, 34, 3) - 0.5) + 0.3 * (wrap(u, w, 90, 12) - 0.5) - (wrap(u, w, 14, 40) > 0.72 ? 0.12 : 0);
            v = Math.max(0.12, Math.min(1, v)) * 255; k = (j * N + i) * 4;
            im.data[k] = v; im.data[k + 1] = v * 0.98; im.data[k + 2] = v * 0.95; im.data[k + 3] = 255;
        }
        x.putImageData(im, 0, 0);
        var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
        return t;
    }

    DW.addHollowLog = function (group, L) {
        var BARK = rgb(0xa58a6c), DARK = rgb(0x5e4a39), WOOD = rgb(0xdcb07a), ROT = rgb(0xa67c50), MOSS = rgb(0x84ac45), LICHEN = rgb(0xc2ccb0), SOIL = rgb(0x8f6c4c);
        var len = L.z1 - L.z0, rin = L.half + 0.12, cy = 1.15, H = new Heap(), N = 74, M = 58;
        function floor() { return L.y - 0.02; }     // the ground under it is level, and the ball is small
        // Half the angle rotted away at the top: none at the mouth and at the far end.
        function open(s, side) {
            var u = s / len, w = Math.min(1, Math.max(0, (s - 2.2) / 1.6)) * Math.min(1, Math.max(0, (len - 1.3 - s) / 1.2));
            return Math.max(0, w * (0.98 + 0.42 * (noise(s * 0.9 + side * 40, side * 7 + 3) - 0.5) + 0.34 * (noise(s * 3.1 + side * 11, 5) - 0.5) - 0.12 * u));
        }
        function flare(s) { return 0.75 * Math.exp(-s * 1.1); }
        function outer(s, a) {
            var rib = 0.5 + 0.5 * Math.sin(a * 17 + 2.2 * noise(s * 0.35, a * 2)), r = rin + 0.62 - 0.012 * s + flare(s) * (0.7 + 0.5 * Math.sin(a * 5 + 1));
            return r + 0.13 * rib + 0.16 * (noise(s * 0.5 + 9, a * 3) - 0.5) + 0.08 * (noise(s * 2.4, a * 9) - 0.5);
        }
        function inner(s, a) { return rin + 0.1 * (noise(s * 0.8 + 30, a * 4) - 0.5) + 0.25 * flare(s); }
        // `a` runs from one torn edge at the top round under to the other.
        function at(s, a, r, ground) {
            var y = cy + Math.cos(a) * r, z = L.z0 + s;
            return [L.x + Math.sin(a) * r, ground + Math.max(-0.5, y), z];
        }
        var gy = []; for (var k = 0; k <= N; k++) gy.push(floor(L.z0 + len * k / N));
        function ang(s, j) { var a0 = open(s, 0), a1 = open(s, 1); return a0 + (2 * Math.PI - a1 - a0) * j / M; }
        H.sheet(N, M, function (i, j) {
            var s = len * i / N, a = ang(s, j), r = outer(s, a), p = at(s, a, r, gy[i]), rib = 0.5 + 0.5 * Math.sin(a * 17 + 2.2 * noise(s * 0.35, a * 2));
            var up = Math.cos(a), c = mix(DARK, BARK, 0.25 + 0.75 * rib * (0.6 + 0.5 * noise(s * 3, a * 12)));
            var m = Math.max(0, Math.min(1, (up * 0.75 + 1.1 * noise(s * 0.7 + 50, a * 3) - 0.62) * 2.4));
            c = mix(c, mix(MOSS, LICHEN, 0.25 * noise(s * 2 + 8, a * 6)), m * 0.9);
            p.push(c, a / 6.2832); return p;
        }, false, 9, 5);
        H.sheet(N, M, function (i, j) {
            var s = len * i / N, a = ang(s, j), p = at(s, a, inner(s, a), gy[i]);
            p[1] = Math.max(gy[i] + 0.03, p[1]);
            var c = mix(ROT, WOOD, noise(s * 0.6, a * 14) * 0.9);
            p.push(mix(c, DARK, 0.45 * (1 - Math.abs(Math.cos(a / 1))) * 0.3 + (s < 3 || s > len - 2 ? 0.35 : 0)), a / 6.2832); return p;
        }, true, 6, 3);
        // The torn edges, and the ends.
        [0, M].forEach(function (j) {
            H.sheet(N, 1, function (i, t) {
                var s = len * i / N, a = ang(s, j), p = at(s, a, t ? inner(s, a) : outer(s, a), gy[i]);
                p.push(mix(WOOD, ROT, 0.7 * noise(s * 5, j))); return p;
            }, j === 0);
        });
        H.sheet(M, 1, function (i, t) {
            var a = ang(len, i), p = at(len, a, t ? inner(len, a) : outer(len, a), gy[N]);
            p.push(mix(WOOD, ROT, 0.8 * noise(i * 0.9, 3))); return p;
        }, true);
        // The root plate: earth and root round the mouth, ragged at its rim.
        function rim(a) { return L.R + 0.9 + 0.55 * noise(a * 3 + 4, 1) + 0.3 * Math.sin(a * 7); }
        [0, 1].forEach(function (back) {
            H.sheet(M, 9, function (i, j) {
                var a = i / M * 2 * Math.PI, u = j / 9, r = inner(0, a) + (rim(a) - inner(0, a)) * u;
                var ca = Math.cos(a), y = Math.max(-0.4, cy + ca * r), bulge = 0.55 * Math.sin(Math.PI * Math.min(1, u * 1.1)) + 0.3 * noise(a * 6, u * 5);
                var c = mix(SOIL, DARK, 0.7 * noise(a * 8 + 2, u * 7)); if (back) c = mix(c, MOSS, 0.35);
                return [L.x + Math.sin(a) * r, gy[0] + y, L.z0 + 0.45 + (back ? 1 : -1) * (0.05 + bulge * (u < 1 ? 1 : 0)), c];
            }, !back, 1, 5);
        });
        // Roots: each runs out over the plate and then curls into the air.
        for (var q = 0; q < 26; q++) {
            (function (q) {
                var a0 = (q + 0.6 * hash(q, 1)) / 26 * 2 * Math.PI, far = rim(a0) * (0.95 + 0.42 * hash(q, 2)), w = 0.16 + 0.2 * hash(q, 3), bend = (hash(q, 4) - 0.5) * 0.9, n = 14, m = 7;
                if (Math.cos(a0) < -0.55) far *= 0.8;
                H.sheet(n, m, function (i, j) {
                    var u = i / n, a = a0 + bend * u * u + 0.08 * Math.sin(u * 9 + q), r = rin + 0.15 + (far - rin) * u, th = j / m * 2 * Math.PI, k = w * (1 - 0.86 * u) + 0.015;
                    var x = Math.sin(a) * r, y = cy + Math.cos(a) * r, z = L.z0 - 0.1 - 0.45 * Math.sin(Math.PI * Math.min(1, u * 1.2)) - (hash(q, 5) - 0.35) * 1.1 * u * u;
                    x += Math.sin(a + 1.57) * Math.cos(th) * k; y += Math.cos(a + 1.57) * Math.cos(th) * k; z += Math.sin(th) * k;
                    return [L.x + x, gy[0] + Math.max(-0.35, y), z, mix(BARK, mix(DARK, WOOD, 0.4), 0.6 * noise(u * 8, j + q))];
                }, false, 1, 1.4);
            })(q);
        }
        // Shelves of fungus on the flank that is seen from the fairway.
        for (q = 0; q < 14; q++) {
            (function (q) {
                var s = 3.5 + hash(q, 11) * (len - 6), a = (q % 3 ? -1 : 1) * (1.15 + 0.7 * hash(q, 12)), r = outer(s, a < 0 ? a + 2 * Math.PI : a) - 0.05, w = 0.2 + 0.24 * hash(q, 13), i0 = Math.round(s / len * N);
                [1, 0].forEach(function (top) {
                    H.sheet(8, 3, function (i, j) {
                        var t = (i / 8 - 0.5) * Math.PI, k = w * j / 3;
                        return [L.x + Math.sin(a) * r + (a < 0 ? -1 : 1) * Math.cos(t) * k, gy[i0] + cy + Math.cos(a) * r + (top ? 0.07 * (1 - j / 3) : 0), L.z0 + s + Math.sin(t) * k, j === 3 ? rgb(0xf0dcb4) : top ? rgb(0xc07a35) : rgb(0xe9d3a8)];
                    }, !!top);
                });
            })(q);
        }
        group.add(H.mesh(new THREE.MeshLambertMaterial({ map: grain(), vertexColors: true, side: THREE.DoubleSide })));
        // The water that runs through it.
        var W = new Heap();
        W.sheet(40, 6, function (i, j) {
            var s = 0.4 + (len - 0.5) * i / 40, x = (j / 6 - 0.5) * 1.9 * (0.8 + 0.4 * noise(s * 0.8, 9)) + 0.25 * (noise(s * 0.5, 20) - 0.5);
            return [L.x + x, floor(L.z0 + s) + 0.036, L.z0 + s, [1, 1, 1]];
        }, true);
        var c = document.createElement('canvas'), x = c.getContext('2d'), i;
        c.width = 64; c.height = 256;
        x.fillStyle = 'rgba(70,104,112,0.55)'; x.fillRect(0, 0, 64, 256);
        for (i = 0; i < 90; i++) { x.fillStyle = 'rgba(235,246,248,' + (0.12 + 0.4 * hash(i, 1)) + ')'; x.fillRect(hash(i, 2) * 64, hash(i, 3) * 256, 1 + 1.6 * hash(i, 4), 8 + 34 * hash(i, 5)); }
        var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 3); t.encoding = THREE.sRGBEncoding;
        var wm = W.mesh(new THREE.MeshPhongMaterial({ map: t, transparent: true, depthWrite: false, specular: 0x99aab0, shininess: 80, side: THREE.DoubleSide }));
        wm.castShadow = false; wm.userData.moves = true;
        group.add(wm);
        R.flume = t;
    };
    DW.stepFlume = function (world) { R.flume.offset.y = -(world.time * 0.9 % 1); };
})();
