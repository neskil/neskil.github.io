/* The windmill at Lyngvik (courses.js → gristmill): a whitewashed mill on a
   stone foot, a boat of a cap on it and four sails that turn in front. Two
   meshes, coloured by the vertex: the mill, and the sails on their hub
   (R.movers, by the angle physics.airSail reads). */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R;

    function hash(a, b) { var n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); }

    function heap() {
        var pos = [], col = [];
        return {
            tri: function (a, b, c, k, rough) {
                var s = 1 - (rough || 0) * hash(a[0] * 3.1 + a[1] * 7.7 + b[2], b[1] * 5.3 + c[0] + a[2] * 2.9);
                pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
                for (var i = 0; i < 3; i++) col.push(k[0] * s, k[1] * s, k[2] * s);
            },
            quad: function (a, b, c, d, k, rough) {
                var s = 1 - (rough || 0) * hash(a[0] * 3.1 + a[1] * 7.7 + c[2], c[1] * 5.3 + c[0] + a[2] * 2.9);
                k = [k[0] * s, k[1] * s, k[2] * s];
                this.tri(a, b, c, k); this.tri(a, c, d, k);
            },
            // A box by its middle and half sizes, turned `r` about z and then moved.
            box: function (x, y, z, hx, hy, hz, k, r, rough) {
                var c = Math.cos(r || 0), s = Math.sin(r || 0), v = [], i, me = this;
                for (i = 0; i < 8; i++) {
                    var u = x + (i & 1 ? hx : -hx), w = y + (i & 2 ? hy : -hy);
                    v.push([u * c - w * s, u * s + w * c, z + (i & 4 ? hz : -hz)]);
                }
                [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]].forEach(function (f) {
                    me.quad(v[f[0]], v[f[1]], v[f[2]], v[f[3]], k, rough);
                });
            },
            mesh: function () {
                var g = new THREE.BufferGeometry();
                g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
                g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
                g.computeVertexNormals();
                var m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
                m.castShadow = m.receiveShadow = true;
                return m;
            }
        };
    }
    function rgb(hex) { var c = new THREE.Color(hex); return [c.r, c.g, c.b]; }

    DW.addGristmill = function (group, M) {
        var H = heap(), white = rgb(0xf1ece0), stone = rgb(0x8d8a84), tar = rgb(0x4a3a33), wood = rgb(0x6b4a34),
            glass = rgb(0x27323a), trim = rgb(0x9c3b2e), N = 8, i, k, q;
        function ring(r, y, n) {
            var out = [];
            for (var j = 0; j < (n || N); j++) { var a = (j + 0.5) / (n || N) * Math.PI * 2; out.push([M.x + Math.sin(a) * r, M.y + y, M.z - Math.cos(a) * r]); }
            return out;
        }
        function band(a, b, col, rough) { for (var j = 0; j < a.length; j++) { var e = (j + 1) % a.length; H.quad(a[j], b[j], b[e], a[e], col, rough); } }
        // The foot: courses of field stone, each a little in from the last.
        for (i = 0; i < 6; i++) band(ring(M.r + 0.1 - i * 0.02, -0.8 + i * 0.36, 24), ring(M.r + 0.09 - i * 0.02, -0.8 + (i + 1) * 0.36, 24), stone, 0.42);
        // The stage round it, with its rail.
        var s0 = 1.36, wide = M.r + 0.34;
        band(ring(wide, s0, 16), ring(wide, s0 + 0.12, 16), wood, 0.2);
        band(ring(wide, s0 + 0.12, 16), ring(0.5, s0 + 0.12, 16), wood, 0.3);
        band(ring(wide, s0, 16), ring(0.5, s0, 16), tar);
        band(ring(wide - 0.03, s0 + 0.52, 16), ring(wide - 0.03, s0 + 0.58, 16), white);
        ring(wide - 0.03, 0, 16).forEach(function (p) { H.box(p[0], M.y + s0 + 0.34, p[2], 0.03, 0.24, 0.03, white); });
        // The body, boarded: each board stands out over the one under it.
        var top = M.hub + 0.35, rows = 17;
        function girth(y) { var f = (y - s0) / (top - s0); return M.r - 0.12 - (M.r - 1.17) * f + 0.12 * (1 - f) * (1 - f); }
        for (i = 0; i < rows; i++) {
            var ya = s0 + 0.1 + (top - s0 - 0.1) * i / rows, yb = s0 + 0.1 + (top - s0 - 0.1) * (i + 1) / rows;
            band(ring(girth(ya) + 0.045, ya), ring(girth(yb), yb), white, 0.09);
            band(ring(girth(yb) + 0.045, yb), ring(girth(yb), yb), tar);
        }
        // Door and windows, on the side the tee sees and on the back.
        [-1, 1].forEach(function (f) {
            function pane(y, hw, hh, col, frame) {
                var z = M.z + f * (girth(y) * Math.cos(Math.PI / 8) + 0.06);
                H.box(M.x, M.y + y, z, hw + 0.07, hh + 0.07, 0.03, frame);
                H.box(M.x, M.y + y, z + f * 0.03, hw, hh, 0.02, col);
                if (col === glass) { H.box(M.x, M.y + y, z + f * 0.05, 0.02, hh, 0.015, frame); H.box(M.x, M.y + y, z + f * 0.05, hw, 0.02, 0.015, frame); }
            }
            pane(s0 + 0.62, 0.27, 0.46, trim, white);
            pane(s0 + 1.95, 0.19, 0.25, glass, trim);
            pane(s0 + 3.0, 0.16, 0.2, glass, trim);
            H.box(M.x, M.y + 0.45, M.z + f * (M.r + 0.07), 0.38, 0.62, 0.05, tar);
        });
        // The cap: an upturned boat along the wind shaft, tarred, its ends boarded red.
        var cy = M.y + top, prev = null, CL = 1.62, secs = 9;
        for (i = 0; i <= secs; i++) {
            var u = i / secs * 2 - 1, w = 1.3 * (1 - 0.32 * u * u), h = 1.25 * (1 - 0.22 * u * u), arc = [];
            for (k = 0; k <= 10; k++) {
                q = k / 10 * Math.PI;
                arc.push([M.x - Math.cos(q) * w * (1 - 0.18 * Math.sin(q) * Math.sin(q)), cy - 0.06 + Math.pow(Math.sin(q), 0.8) * h, M.z + u * CL]);
            }
            if (prev) for (k = 0; k < 10; k++) H.quad(prev[k], arc[k], arc[k + 1], prev[k + 1], tar, 0.28);
            if (i === 0 || i === secs) for (k = 0; k < 10; k++) H.tri([M.x, cy - 0.06, M.z + u * CL], arc[k], arc[k + 1], trim, 0.08);
            if (prev) H.quad(prev[0], prev[10], arc[10], arc[0], wood);
            prev = arc;
        }
        // The tail pole down to the stage, that turns the cap to the wind.
        [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(function (d) {
            var px = d[0] * 0.07, pz = d[1] * 0.07, qx = d[1] * 0.07, qz = d[0] * 0.07, foot = M.y + s0 + 0.12, z0 = M.z + CL - 0.1, z1 = M.z + wide - 0.12;
            H.quad([M.x + px - qx, cy, z0 + pz - qz], [M.x + px + qx, cy, z0 + pz + qz], [M.x + px + qx, foot, z1 + pz + qz], [M.x + px - qx, foot, z1 + pz - qz], white);
        });
        H.box(M.x, M.y + M.hub, (M.z + M.disc) / 2 - 0.3, 0.13, 0.13, (M.z - M.disc) / 2 - 0.3, wood);
        group.add(H.mesh());

        // The sails, about their hub: a stock, laths across it, hems and the cloth behind.
        var S = heap(), L = M.sails.len, W = M.sails.width / 2, cloth = rgb(0xf3ead6);
        for (k = 0; k < 4; k++) {
            var r = k * Math.PI / 2, a0 = 0.2 * L, mid = -(L + a0) / 2, half = (L - a0) / 2;
            S.box(0, -L / 2, -0.09, 0.075, L / 2, 0.06, trim, r);
            S.box(-W + 0.03, mid, -0.03, 0.03, half, 0.03, wood, r);
            S.box(W - 0.03, mid, -0.03, 0.03, half, 0.03, wood, r);
            for (i = 0; i <= 9; i++) S.box(0, -a0 - (L - a0) * i / 9, -0.03, W, 0.025, 0.025, wood, r);
            // The cloth bellies between the hems, and is reefed short of the tip on the leading side.
            var c = Math.cos(r), s = Math.sin(r);
            var at = function (x, y, z) { return [x * c - y * s, x * s + y * c, z]; };
            for (i = 0; i < 9; i++) for (q = 0; q < 4; q++) {
                if (q === 0 && i > 5) continue;
                var x0 = -W + 2 * W * q / 4, x1 = x0 + W / 2, y0 = -a0 - (L - a0) * i / 9, y1 = -a0 - (L - a0) * (i + 1) / 9;
                var z0 = 0.02 + 0.07 * Math.sin(q / 4 * Math.PI), z1 = 0.02 + 0.07 * Math.sin((q + 1) / 4 * Math.PI);
                S.quad(at(x0, y0, z0), at(x1, y0, z1), at(x1, y1, z1), at(x0, y1, z0), cloth, 0.06);
            }
        }
        S.box(0, 0, -0.08, 0.26, 0.26, 0.2, tar);
        S.box(0, 0, -0.3, 0.13, 0.13, 0.06, trim);
        var rotor = S.mesh();
        rotor.position.set(M.x, M.y + M.hub, M.disc);
        group.add(rotor);
        R.movers.push({ rotor: rotor, wall: { sails: M.sails } });
    };
}());
