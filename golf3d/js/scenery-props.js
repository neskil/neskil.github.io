/* The buildings and things of one particular club, drawn off photographs of
   the place: what `looks` and `props` in tools/bake-scenery.mjs name. They go
   into the one merged mesh of scenery.js, so a clubhouse with its terrace,
   eight houses and thirty cars are still one draw call. Åda was the first with
   any (REAL-COURSES.md → "Åda"); nothing here knows which club it is for.

   Sizes are in metres and M turns them into the game's units. `t` is
   scenery.js's Tris; `y(x, z)` the ground, or null past its edge. */
(function (G3) {
    'use strict';
    var S = G3.sceneryProps = {}, M = 1 / 5.5;
    function hash(x, z) { var n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return n - Math.floor(n); }

    // A frame laid on the ground: `u` runs along yaw, `w` across it, metres.
    function frame(x, z, yaw) {
        var s = Math.sin(yaw), c = Math.cos(yaw);
        return function (u, w, up) { return [x + (u * s + w * c) * M, up, z + (u * c - w * s) * M]; };
    }
    function under(y, at, L, W) {
        var lo = Infinity, hi = -Infinity;
        [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].forEach(function (e) {
            var p = at(e[0] * L / 2, e[1] * W / 2, 0), g = y(p[0], p[2]);
            if (g !== null) { lo = Math.min(lo, g); hi = Math.max(hi, g); }
        });
        return lo === Infinity ? null : { lo: lo, hi: hi };
    }
    // A box in such a frame: middle u, w, foot (game units), size in metres.
    function box(t, at, yaw, u, w, foot, wide, high, long, hex) {
        var p = at(u, w, foot);
        t.box(p[0], foot, p[2], wide * M, high * M, long * M, yaw, hex);
    }
    // Four walls, two gables and a saddle roof with its ridge along `u`.
    function hall(t, at, L, W, foot, top, rise, over, wall, roof, u0, door) {
        var i, o = over, u = u0 || 0, a = u - L / 2, b = u + L / 2, r = rise * M, low = top - o * r / (W / 2);
        for (i = -1; i <= 1; i += 2) {
            t.clad = G3.cladOf(wall);
            if (door && i < 0) {
                var w = -W / 2, l = door.left, h = door.head, d = door.right;
                t.quad(at(a, w, foot), at(l, w, foot), at(l, w, top), at(a, w, top), wall);
                t.quad(at(d, w, foot), at(b, w, foot), at(b, w, top), at(d, w, top), wall);
                t.quad(at(l, w, h), at(d, w, h), at(d, w, top), at(l, w, top), wall);
            } else {
                t.quad(at(a, i * W / 2, foot), at(b, i * W / 2, foot), at(b, i * W / 2, top), at(a, i * W / 2, top), wall);
            }
            var e = i < 0 ? a : b;
            t.quad(at(e, -W / 2, foot), at(e, W / 2, foot), at(e, W / 2, top), at(e, -W / 2, top), wall);
            t.tri(at(e, -W / 2, top), at(e, W / 2, top), at(e, 0, top + r), wall);
            t.clad = G3.cladOf(roof, true);
            t.quad(at(a - o, i * (W / 2 + o), low), at(b + o, i * (W / 2 + o), low), at(b + o, 0, top + r + 0.012), at(a - o, 0, top + r + 0.012), roof);
            t.clad = 0;
            // The boards along the verge, a shade under the roof.
            var v = i < 0 ? a - o : b + o;
            [-1, 1].forEach(function (k) {
                t.quad(at(v, k * (W / 2 + o), low - 0.035), at(v, 0, top + r - 0.023), at(v, 0, top + r + 0.012), at(v, k * (W / 2 + o), low), 0xc9c4b6);
            });
        }
    }
    // A pane in a wall: on side `i` (a long wall) or an end when `end` is set.
    function pane(t, at, end, side, half, a, b, lo, hi, hex) {
        var o = side * (half + 0.05);
        if (hex === GLASS) {
            if (end) t.pane(at(o, a, lo), at(o, b, lo), at(o, b, hi), at(o, a, hi), hex);
            else t.pane(at(a, o, lo), at(b, o, lo), at(b, o, hi), at(a, o, hi), hex);
            return;
        }
        if (end) t.quad(at(o, a, lo), at(o, b, lo), at(o, b, hi), at(o, a, hi), hex);
        else t.quad(at(a, o, lo), at(b, o, lo), at(b, o, hi), at(a, o, hi), hex);
    }
    var GLASS = 0x27333a, WHITE = 0xc9c4b6;

    /* The clubhouse: pale boarding under a big tiled roof, a cross wing, a
       roof carried out on rust-red posts, and the terrace with its tables. */
    S.club = function (t, q, y) {
        var yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, 44, 14), i, k;
        if (!g) return;
        // Which end the terrace lies at: down by the ponds, the lower one.
        var A = at(24, 0, 0), B = at(-24, 0, 0), ga = y(A[0], A[2]), gb = y(B[0], B[2]), n = q[7] || (ga !== null && gb !== null && ga > gb ? -1 : 1);
        var floor = g.lo + (g.hi - g.lo) * 0.6 + 0.05, foot = g.lo - 0.1, top = floor + 3.1 * M, ROOF = 0x7d4631, WALL = 0xcfc8b6, POST = 0x7a3526;
        hall(t, at, 42, 12.5, foot, top, 3.4, 1.5, WALL, ROOF);
        // The cross wing, its ridge a little higher.
        var s = Math.sin(yaw), c = Math.cos(yaw), cx = q[0] - n * 4 * s * M, cz = q[1] - n * 4 * c * M, wing = frame(cx, cz, yaw + Math.PI / 2);
        hall(t, wing, 24, 13, foot, top + 0.06, 4.3, 1.2, WALL, 0x74402d);
        for (i = -1; i <= 1; i += 2) {
            for (k = -4; k <= 4; k++) {
                if (Math.abs(k + n) < 2) continue;
                pane(t, at, false, i, 6.25, k * 4.4 - 0.95, k * 4.4 + 0.95, floor + 0.3 * M, floor + 2.35 * M, WHITE);
                pane(t, at, false, i, 6.29, k * 4.4 - 0.75, k * 4.4 + 0.75, floor + 0.5 * M, floor + 2.2 * M, GLASS);
            }
            pane(t, wing, true, i, 12, -4.6, 4.6, floor + 0.1 * M, floor + 2.6 * M, WHITE);
            for (k = -1; k <= 1; k++) pane(t, wing, true, i, 12.04, k * 3 - 1.35, k * 3 + 1.35, floor + 0.25 * M, floor + 2.5 * M, GLASS);
        }
        for (k = -1; k <= 1; k++) {
            pane(t, at, true, n, 21, k * 3.6 - 1.05, k * 3.6 + 1.05, floor + 0.1 * M, floor + 2.4 * M, WHITE);
            pane(t, at, true, n, 21.04, k * 3.6 - 0.85, k * 3.6 + 0.85, floor + 0.25 * M, floor + 2.25 * M, GLASS);
        }
        // The roof carried out over the terrace end, open under the gable.
        var r = 3.4 * M, E = 27.5, o = 7.75, low = top - 1.5 * r / 6.25;
        for (i = -1; i <= 1; i += 2) {
            t.quad(at(n * 20, i * o, low + 0.004), at(n * E, i * o, low + 0.004), at(n * E, 0, top + r + 0.016), at(n * 20, 0, top + r + 0.016), ROOF);
            t.quad(at(n * E, i * o, low - 0.05), at(n * E, 0, top + r - 0.034), at(n * E, 0, top + r + 0.016), at(n * E, i * o, low), WHITE);
            for (k = 0; k < 2; k++) box(t, at, yaw, n * 26.8, i * (2.3 + k * 4.2), foot, 0.22, (top - foot) / M + (k ? 0.1 : 2.2), 0.22, POST);
            // Posts along the side that looks at the course.
            for (k = 0; k < 5; k++) box(t, at, yaw, n * (4.5 + k * 4), i * 7.4, foot, 0.2, (low - foot) / M + 0.1, 0.2, POST);
        }
        // The terrace: a stone-edged floor round the end and one long side.
        terrace(t, at, yaw, y, n * 28, 0, 15, 20, floor, 9);
        terrace(t, at, yaw, y, n * 12, 10.2, 19, 7.5, floor, 5);
        terrace(t, at, yaw, y, n * 12, -10.2, 19, 7.5, floor, 5);
        // A chimney.
        box(t, at, yaw, -n * 9, 2.4, top + 0.2, 0.9, 2.6, 0.9, 0x6d3a2a);
    };
    function terrace(t, at, yaw, y, u, w, L, W, floor, tables) {
        var p = at(u, w, 0), lo = floor, i, k;
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (e) {
            var c = at(u + e[0] * L / 2, w + e[1] * W / 2, 0), g = y(c[0], c[2]);
            if (g !== null) lo = Math.min(lo, g);
        });
        t.box(p[0], lo - 0.1, p[2], W * M, floor - lo + 0.085, L * M, yaw, 0x8b867c);
        t.box(p[0], floor - 0.015, p[2], (W - 0.4) * M, 0.02, (L - 0.4) * M, yaw, 0xa89d8a);
        for (i = 0; i < tables; i++) {
            var tu = u + (hash(i * 3.1 + u, w) - 0.5) * (L - 3), tw = w + (hash(i * 5.7, u + w) - 0.5) * (W - 3), f = floor + 0.005;
            box(t, at, yaw, tu, tw, f, 0.12, 0.7, 0.12, 0x8d897f);
            box(t, at, yaw, tu, tw, f + 0.7 * M, 1, 0.06, 1, 0xd9d6cc);
            for (k = 0; k < 4; k++) chair(t, at, yaw, tu + [1, -1, 0, 0][k] * 0.95, tw + [0, 0, 1, -1][k] * 0.95, f, [1, -1, 0, 0][k], [0, 0, 1, -1][k]);
        }
    }
    function chair(t, at, yaw, u, w, f, du, dw) {
        box(t, at, yaw, u, w, f, 0.42, 0.45, 0.42, 0xcfccc2);
        box(t, at, yaw, u + du * 0.2, w + dw * 0.2, f + 0.45 * M, du ? 0.42 : 0.06, 0.45, du ? 0.06 : 0.42, 0xe0ddd4);
    }

    /* Svegs GK's, from the club's picture of the ninth: two storeys of dark red
       timber under tiles, let into the slope, and along the side that looks
       over the course a glazed veranda with a white rail, on posts. */
    S.svegclub = function (t, q, y) {
        var yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, 24, 11), i, k;
        if (!g) return;
        var WALL = 0x3d120e, ROOF = 0x642a19, foot = g.lo - 0.1, floor = Math.max(g.lo + 2.6 * M, g.hi), top = floor + 5.2 * M;
        var A = at(0, 9, 0), B = at(0, -9, 0), ga = y(A[0], A[2]), gb = y(B[0], B[2]), n = ga !== null && gb !== null && ga > gb ? -1 : 1;
        hall(t, at, 15, 9, foot, top, 2.6, 0.7, WALL, ROOF, -4);
        hall(t, at, 9, 8, foot, floor + 2.7 * M, 2.3, 0.6, WALL, ROOF, 8);
        // The porch wing towards the road.
        hall(t, frame(at(-3, -n * 6, 0)[0], at(-3, -n * 6, 0)[2], yaw + Math.PI / 2), 6, 6, foot, floor + 2.7 * M, 1.8, 0.5, WALL, ROOF);
        for (i = -1; i <= 1; i += 2) {
            for (k = 0; k < 4; k++) {
                var u = -9.8 + k * 3.8;
                pane(t, at, false, i, 4.5, u - 0.65, u + 0.65, floor + 3.3 * M, floor + 4.75 * M, WHITE);
                pane(t, at, false, i, 4.54, u - 0.5, u + 0.5, floor + 3.42 * M, floor + 4.63 * M, GLASS);
            }
            for (k = 0; k < 2; k++) {
                pane(t, at, false, i, 4, 5.6 + k * 3.6 - 0.6, 5.6 + k * 3.6 + 0.6, floor + 0.9 * M, floor + 2.2 * M, WHITE);
                pane(t, at, false, i, 4.04, 5.6 + k * 3.6 - 0.45, 5.6 + k * 3.6 + 0.45, floor + 1.02 * M, floor + 2.08 * M, GLASS);
            }
        }
        // The veranda: floor, glass, white rail, flat roof, and the posts under it.
        box(t, at, yaw, -4, n * 6, floor - 0.25 * M, 3, 0.25, 17, 0x7d7568);
        box(t, at, yaw, -4, n * 6, floor + 2.55 * M, 3.3, 0.22, 17.4, 0x2b2a29);
        pane(t, at, false, n, 7.2, -12.3, 4.3, floor + 1 * M, floor + 2.5 * M, 0x33434b);
        pane(t, at, false, n, 7.32, -12.5, 4.5, floor - 0.1 * M, floor + 1 * M, WHITE);
        for (k = 0; k <= 6; k++) {
            box(t, at, yaw, -12.4 + k * 2.8, n * 7.4, floor, 0.12, 2.55, 0.12, WHITE);
            if (k % 2 === 0) box(t, at, yaw, -12.4 + k * 2.8, n * 7.2, foot, 0.3, (floor - foot) / M, 0.3, WHITE);
        }
        box(t, at, yaw, -7, 0.4, top + 1.9 * M, 0.8, 1.5, 0.8, 0x6d3a2a);
    };

    /* The old barn left of Sveg's first hole, off the club's photographs and
       the aerial: grey boards standing upright under a low roof of tin sheet,
       and at the near end a shed that is open towards the course, on poles,
       with the machine in it. `-w` looks at the course. */
    S.svegbarn = function (t, q, y) {
        var L = 16, W = 9.4, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), i, k;
        if (!g) return;
        var foot = g.lo - 0.08, floor = g.lo + (g.hi - g.lo) * 0.5, top = floor + 3.5 * M, OLD = 0x433d35, DARK = 0x2f2923, TIN = 0x747977, POLE = 0x6b6153, STONE = 0x77756e;
        hall(t, at, 11.4, W, foot, top, 2.5, 0.45, OLD, TIN, 2.3, { left: 1, right: 4.4, head: floor + 2.9 * M });
        // Shadowed timber inside the open cart bay.
        var front = -W / 2, back = front + 3;
        t.quad(at(1, back, foot), at(4.4, back, foot), at(4.4, back, top), at(1, back, top), 0x161310);
        [1, 4.4].forEach(function (x) {
            t.quad(at(x, front, foot), at(x, back, foot), at(x, back, top), at(x, front, top), DARK);
        });
        t.quad(at(1, front, floor), at(4.4, front, floor), at(4.4, back, floor), at(1, back, floor), 0x382f25);
        // Stones under the sill, and the boards a hand longer in some places than in others.
        for (k = 0; k < 9; k++) if (k < 3 || k > 5) box(t, at, yaw, -3.1 + k * 1.36, -W / 2 - 0.02, foot, 0.5, (floor - foot) / M + 0.12 + 0.16 * hash(k, 3), 0.75 + 0.4 * hash(k, 5), STONE);
        // The doors the carts went in by: two leaves in darker boards, ledged and braced, on a rail.
        for (i = 0; i < 2; i++) {
            var a = i ? 4.4 : -0.68, b = a + 1.68, lo = floor + 0.1 * M, hi = floor + 2.9 * M;
            t.clad = 1; pane(t, at, false, -1, W / 2 + 0.03, a, b, lo, hi, i ? 0x3f372e : 0x393129); t.clad = 0;
            [0.25, 1.35, 2.5].forEach(function (h) { pane(t, at, false, -1, W / 2 + 0.07, a + 0.05, b - 0.05, lo + h * M, lo + (h + 0.16) * M, POLE); });
        }
        box(t, at, yaw, 2.7, -W / 2 - 0.1, floor + 2.95 * M, 0.1, 0.12, 7.0, DARK);
        // A small window with a pale frame, a hatch to the loft and a door in the gable.
        pane(t, at, false, -1, W / 2 + 0.03, 6.1, 7.0, floor + 1.4 * M, floor + 2.2 * M, WHITE);
        pane(t, at, false, -1, W / 2 + 0.06, 6.2, 6.9, floor + 1.5 * M, floor + 2.1 * M, GLASS);
        pane(t, at, true, 1, 8.0, -0.7, 0.7, floor + 3.2 * M, floor + 4.6 * M, DARK);
        pane(t, at, true, 1, 8.0, -1.2, 1.2, floor + 0.1 * M, floor + 2.3 * M, DARK);
        // The patches: newer boards, and rust and a paler sheet on the roof.
        t.clad = 1;
        pane(t, at, false, -1, W / 2 + 0.015, -2.7, -1.5, floor + 0.2 * M, top - 0.1 * M, 0x5c5143);
        t.clad = 0;
        var run = W / 2 + 0.45, low = top - 0.45 * 2.5 * M / (W / 2), up = top + 2.5 * M + 0.012;
        function sheet(u0, u1, k0, k1, hex) {
            t.clad = 3;
            t.quad(at(u0, -run * (1 - k0), low + (up - low) * k0 + 0.006), at(u1, -run * (1 - k0), low + (up - low) * k0 + 0.006), at(u1, -run * (1 - k1), low + (up - low) * k1 + 0.006), at(u0, -run * (1 - k1), low + (up - low) * k1 + 0.006), hex);
            t.clad = 0;
        }
        sheet(-1.6, 0.3, 0.02, 0.48, 0x73675a); sheet(4.4, 6.2, 0.5, 0.98, 0x858a88); sheet(6.4, 7.3, 0.02, 0.5, 0x6f6052);
        // The open shed: back and end in boards, a sloping sheet over it, poles in front and the dark behind them.
        var e = -8.2, m = -3.4, fr = -W / 2 + 0.3, bk = W / 2 - 1.6, hiR = floor + 3.3 * M, loR = floor + 2.35 * M;
        t.clad = 1;
        t.quad(at(e, bk, foot), at(m, bk, foot), at(m, bk, loR), at(e, bk, loR), OLD);
        t.quad(at(m, bk - 0.1, foot), at(e, bk - 0.1, foot), at(e, bk - 0.1, loR), at(m, bk - 0.1, loR), 0x2a241e);
        t.quad(at(e, fr + 2.2, foot), at(e, bk, foot), at(e, bk, loR), at(e, fr + 2.2, loR + (hiR - loR) * 0.66), OLD);
        t.quad(at(e + 0.1, bk, foot), at(e + 0.1, fr + 2.2, foot), at(e + 0.1, fr + 2.2, loR + (hiR - loR) * 0.66), at(e + 0.1, bk, loR), 0x2a241e);
        t.clad = 3;
        t.quad(at(e - 0.4, fr - 0.5, hiR + 0.03), at(m, fr - 0.5, hiR + 0.03), at(m, bk + 0.4, loR + 0.02), at(e - 0.4, bk + 0.4, loR + 0.02), TIN);
        t.quad(at(m, fr - 0.5, hiR + 0.012), at(e - 0.4, fr - 0.5, hiR + 0.012), at(e - 0.4, bk + 0.4, loR), at(m, bk + 0.4, loR), 0x3a3631);
        t.clad = 0;
        t.quad(at(e, fr, floor + 0.01), at(m, fr, floor + 0.01), at(m, bk, floor + 0.01), at(e, bk, floor + 0.01), 0x4c4234);
        box(t, at, yaw, (e + m) / 2, fr, hiR - 0.24 * M, 0.16, 0.24, m - e, POLE);
        for (k = 0; k < 3; k++) box(t, at, yaw, e + 0.1 + k * 2.3, fr, foot, 0.17, (hiR - foot) / M - 0.1, 0.17, POLE);
        // The machine: green, with a yellow deck, standing in out of the rain.
        var u = -5.9;
        box(t, at, yaw, u, -1.5, floor + 0.42 * M, 1.15, 0.7, 2.3, 0x2f5a2c);
        box(t, at, yaw, u - 0.75, -1.5, floor + 0.95 * M, 0.95, 0.5, 1.0, 0x376b33);
        box(t, at, yaw, u + 0.55, -1.5, floor + 1.1 * M, 0.55, 0.45, 0.5, 0xc7a52a);
        box(t, at, yaw, u + 0.05, -2.7, floor + 0.22 * M, 1.1, 0.3, 1.9, 0xc7a52a);
        [[-0.85, 0.75], [0.8, 0.95]].forEach(function (w) { [-0.68, 0.68].forEach(function (o) { box(t, at, yaw, u + w[0], -1.5 + o, floor, 0.24, w[1], w[1], 0x1d1c1b); }); });
        // What gathers round a barn: planks on bearers, two pallets, a drum and a pole leaning on the wall.
        for (k = 0; k < 4; k++) box(t, at, yaw, 9.9, -2.2 + (k % 2) * 0.08, floor + (0.12 + k * 0.13) * M, 1.0 - k * 0.12, 0.11, 3.4, [0x9b8a6d, 0x857660, 0x93836a, 0x7b6d59][k]);
        for (k = 0; k < 3; k++) box(t, at, yaw, -9.5, 1.4 + k * 0.06, floor + (k * 0.17 - 0.05) * M, 1.0, 0.13, 1.2, k % 2 ? 0x8d7d64 : 0x9d8c70);
        box(t, at, yaw, 8.6, 2.6, foot, 0.58, 1.0, 0.58, 0x3f5667);
        var p = at(7.2, -W / 2 - 1.1, floor), r = at(7.6, -W / 2 - 0.05, floor + 3.1 * M);
        t.quad(p, [p[0] + 0.016, p[1], p[2]], [r[0] + 0.016, r[1], r[2]], r, POLE);
        t.quad([p[0] + 0.016, p[1], p[2]], p, r, [r[0] + 0.016, r[1], r[2]], POLE);
    };
    /* The farm behind it: two storeys of red boards with white corners, barred
       windows, a chimney and a glazed porch. */
    S.svegfarm = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), i, k, f;
        if (!g) return;
        var foot = g.lo - 0.08, floor = g.hi + 0.25 * M, top = floor + 5.2 * M, RED = 0x7a2418;
        hall(t, at, L, W, foot, top, 2.6, 0.45, RED, 0x3a3c40);
        for (i = -1; i <= 1; i += 2) {
            t.quad(at(-L / 2, i * (W / 2 + 0.04), foot), at(L / 2, i * (W / 2 + 0.04), foot), at(L / 2, i * (W / 2 + 0.04), floor), at(-L / 2, i * (W / 2 + 0.04), floor), 0x85837c);
            for (f = 0; f < 2; f++) windows(t, at, i, W / 2 + 0.03, L, 3, 1.0, floor + (0.9 + f * 2.55) * M, floor + (2.2 + f * 2.55) * M);
            for (f = 0; f < 2; f++) for (k = -1; k <= 1; k += 2) {
                pane(t, at, true, i, L / 2 + 0.03, k * W * 0.24 - 0.6, k * W * 0.24 + 0.6, floor + (0.8 + f * 2.55) * M, floor + (2.3 + f * 2.55) * M, WHITE);
                pane(t, at, true, i, L / 2 + 0.06, k * W * 0.24 - 0.48, k * W * 0.24 + 0.48, floor + (0.92 + f * 2.55) * M, floor + (2.18 + f * 2.55) * M, GLASS);
            }
            for (k = -1; k <= 1; k += 2) box(t, at, yaw, i * L / 2, k * W / 2, foot, 0.2, (top - foot) / M - 0.15, 0.2, WHITE);
        }
        box(t, at, yaw, L * 0.18, 0.3, top + 1.7 * M, 0.8, 1.7, 0.8, 0x7d4433);
        hall(t, frame(at(0, -W / 2 - 1, 0)[0], at(0, -W / 2 - 1, 0)[2], yaw + Math.PI / 2), 2.2, 2.6, foot, floor + 2.3 * M, 0.9, 0.3, RED, 0x3a3c40);
        pane(t, at, false, -1, W / 2 + 2.15, -0.5, 0.5, floor, floor + 2.05 * M, WHITE);
    };
    // A small red shed with a white window beside its door.
    S.svegshed = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, at = frame(q[0], q[1], q[4]), g = under(y, at, L, W), i;
        if (!g) return;
        hall(t, at, L, W, g.lo - 0.06, g.hi + 2.3 * M, 1.1, 0.3, 0x7a2418, 0x3a3c40);
        for (i = -1; i <= 1; i += 2) {
            pane(t, at, false, i, W / 2, 0.4, 1.3, g.hi + 0.9 * M, g.hi + 1.8 * M, WHITE);
            pane(t, at, false, i, W / 2 + 0.03, 0.5, 1.2, g.hi + 1 * M, g.hi + 1.7 * M, GLASS);
            pane(t, at, false, i, W / 2, -1.2, -0.35, g.lo, g.hi + 1.95 * M, WHITE);
        }
    };

    /* A new house on the slope above a green: black boarding, the living room
       a glazed gable a storey up, with the cars and the pillars under it. */
    S.black = function (t, q, y) {
        var L = Math.max(13, Math.min(17, q[2] / M)), W = Math.max(8, Math.min(9, q[3] / M)), yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), i, k;
        if (!g) return;
        var a = at(L / 2, 0, 0), b = at(-L / 2, 0, 0), n = (y(a[0], a[2]) || 0) < (y(b[0], b[2]) || 0) ? 1 : -1;
        var low = Math.min(y(a[0], a[2]) || g.lo, y(b[0], b[2]) || g.lo), floor = Math.max(g.hi + 0.04, low + 2.7 * M), top = floor + 2.5 * M, rise = 2.9, r = rise * M;
        var WALL = 0x1e1f21, ROOF = 0x2b2d30, CONCRETE = 0xa7a39a;
        hall(t, at, L, W, floor, top, rise, 0.5, WALL, ROOF);
        // The verges are black here.
        t.quad(at(n * (L / 2 + 0.52), -W / 2 - 0.5, top - 0.13), at(n * (L / 2 + 0.52), 0, top + r - 0.03), at(n * (L / 2 + 0.52), 0, top + r + 0.014), at(n * (L / 2 + 0.52), -W / 2 - 0.5, top - 0.085), WALL);
        t.quad(at(n * (L / 2 + 0.52), W / 2 + 0.5, top - 0.13), at(n * (L / 2 + 0.52), 0, top + r - 0.03), at(n * (L / 2 + 0.52), 0, top + r + 0.014), at(n * (L / 2 + 0.52), W / 2 + 0.5, top - 0.085), WALL);
        // The glazed gable, its frames and a balcony with a glass front.
        pane(t, at, true, n, L / 2, -W / 2 + 0.7, W / 2 - 0.7, floor + 0.15 * M, floor + 2.4 * M, 0x6f8796);
        t.tri(at(n * (L / 2 + 0.05), -W / 2 + 1.6, floor + 2.55 * M), at(n * (L / 2 + 0.05), W / 2 - 1.6, floor + 2.55 * M), at(n * (L / 2 + 0.05), 0, top + r * 0.72), 0x7e96a4);
        for (k = -1; k <= 1; k++) pane(t, at, true, n, L / 2 + 0.03, k * 1.9 - 0.07, k * 1.9 + 0.07, floor + 0.15 * M, floor + 2.4 * M, 0x15171a);
        box(t, at, yaw, n * (L / 2 + 1), 0, floor - 0.04, W, 0.24, 2, 0x26282a);
        box(t, at, yaw, n * (L / 2 + 1.95), 0, floor, W, 0.95, 0.06, 0x37444c);
        // Under it: the back half on its cellar, the front on pillars.
        box(t, at, yaw, -n * L * 0.17, 0, g.lo - 0.15, W - 0.4, (floor - g.lo + 0.15) / M, L * 0.62, 0x2a2b2d);
        for (i = -1; i <= 1; i++) for (k = 0; k < 2; k++) {
            box(t, at, yaw, n * (L / 2 + 0.6 - k * 4), i * (W / 2 - 0.5), low - 0.15, 0.4, (floor - low + 0.12) / M, 0.4, CONCRETE);
        }
        car(t, at(n * (L / 2 - 2), 1.9, 0), low + 0.02, yaw, hash(q[0], q[1]));
        // The drive out in front of it, and windows down the sides.
        for (i = -1; i <= 1; i += 2) for (k = -1; k <= 1; k++) pane(t, at, false, i, W / 2, k * L * 0.28 - 0.7, k * L * 0.28 + 0.7, floor + 0.7 * M, floor + 2.1 * M, 0x4b5d68);
    };

    /* One of the red-roofed houses in the wood: plaster or red boards. */
    S.tiled = function (t, q, y, wall0, roof0) {
        var L = q[2] / M, W = Math.min(11, q[3] / M), yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), k, i;
        if (!g) return;
        var p = hash(q[0], q[1]), wall = wall0 || (p < 0.4 ? 0x7c2a1c : p < 0.75 ? 0xc9c2b0 : 0xb99b5c), floor = (g.lo + g.hi) / 2 + 0.06, top = floor + (L > 18 ? 2.7 : 3.4) * M;
        hall(t, at, L, W, g.lo - 0.08, top, Math.min(3.4, W * 0.34), 0.5, wall, roof0 || (hash(q[1], q[0]) < 0.75 ? 0x9a4f30 : 0x35373b));
        var n = Math.max(2, Math.round(L / 3.4));
        for (i = -1; i <= 1; i += 2) for (k = 0; k < n; k++) {
            var u = -L / 2 + L * (k + 0.5) / n;
            pane(t, at, false, i, W / 2, u - 0.68, u + 0.68, floor + 0.85 * M, floor + 2.3 * M, WHITE);
            pane(t, at, false, i, W / 2 + 0.03, u - 0.52, u + 0.52, floor + 1 * M, floor + 2.18 * M, GLASS);
        }
    };
    // Falu red under orange tiles, as the old farm at Landeryd is; and a long one.
    S.falun = function (t, q, y) { S.tiled(t, q, y, 0x7a2418, 0x8c4529); };
    S.barn = function (t, x, z, yaw, y) { S.tiled(t, [x, z, 40 * M, 11 * M, yaw], y, 0x7a2418, 0x6b4433); };

    /* A round restaurant: eight glazed sides under a shallow slate roof with a
       lantern on it, and tables on the terrace. */
    S.rotunda = function (t, x, z, yaw, y) {
        var at = frame(x, z, yaw), g = under(y, at, 16, 16), n = 8, i;
        if (!g) return;
        var floor = g.hi + 0.05, top = floor + 3 * M, roof = top + 2.6 * M;
        function pt(i, r, up) { var a = (i + 0.5) / n * 6.2832; return at(Math.sin(a) * r, Math.cos(a) * r, up); }
        for (i = 0; i < n; i++) {
            var j = i + 1;
            // The terrace, paved, on a low wall of its own.
            t.quad(pt(j, 13.4, g.lo - 0.2), pt(i, 13.4, g.lo - 0.2), pt(i, 13.4, floor), pt(j, 13.4, floor), 0x6f6a61);
            t.tri(pt(j, 13.4, floor), pt(i, 13.4, floor), at(0, 0, floor), 0x9a9080);
            t.quad(pt(j, 8.6, floor - 0.03), pt(i, 8.6, floor - 0.03), pt(i, 8.6, top), pt(j, 8.6, top), 0x7a2418);
            // Glass between two white rails, a post at each corner.
            t.quad(pt(j - 0.06, 8.68, floor + 0.5 * M), pt(i + 0.06, 8.68, floor + 0.5 * M), pt(i + 0.06, 8.68, top - 0.35 * M), pt(j - 0.06, 8.68, top - 0.35 * M), GLASS);
            t.quad(pt(i + 0.05, 8.72, floor), pt(i - 0.05, 8.72, floor), pt(i - 0.05, 8.72, top), pt(i + 0.05, 8.72, top), WHITE);
            t.quad(pt(j, 10, top - 0.06), pt(i, 10, top - 0.06), pt(i, 1.5, roof), pt(j, 1.5, roof), i % 2 ? 0x5d6266 : 0x54595d);
            t.quad(pt(j, 10, top - 0.1), pt(i, 10, top - 0.1), pt(i, 10, top - 0.06), pt(j, 10, top - 0.06), WHITE);
            t.quad(pt(j, 1.4, roof - 0.02), pt(i, 1.4, roof - 0.02), pt(i, 1.4, roof + 0.9 * M), pt(j, 1.4, roof + 0.9 * M), 0x8d979c);
            t.tri(pt(j, 1.8, roof + 0.9 * M), pt(i, 1.8, roof + 0.9 * M), at(0, 0, roof + 1.9 * M), 0x4b4f53);
        }
        // Tables, and a parasol over every one, round the side that looks out.
        for (i = 0; i < 9; i++) {
            var a = -1.5 + i * 0.375, u = Math.sin(a) * 11.4, w = Math.cos(a) * 11.2, f = floor, k;
            box(t, at, yaw, u, w, f, 0.9, 0.72, 0.9, 0xd9d6cc);
            box(t, at, yaw, u, w, f, 0.07, 2.4, 0.07, 0x8d897f);
            for (k = 0; k < 4; k++) {
                var e = [[-1.3, -1.3], [1.3, -1.3], [1.3, 1.3], [-1.3, 1.3]], p = e[k], q = e[(k + 1) % 4];
                t.tri(at(u + q[0], w + q[1], f + 2.2 * M), at(u + p[0], w + p[1], f + 2.2 * M), at(u, w, f + 2.8 * M), 0xded9cb);
                t.tri(at(u + p[0], w + p[1], f + 2.2 * M), at(u + q[0], w + q[1], f + 2.2 * M), at(u, w, f + 2.8 * M), 0xb8b3a6);
            }
        }
    };
    /* A driving range on two floors: bays open to the range under a green deck
       that is hit from too. Its open side is the one yaw turns `w` towards. */
    S.range = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), i, n = Math.round(L / 3.4);
        if (!g) return;
        var f = g.hi + 0.03, up = f + 3 * M;
        box(t, at, yaw, 0, 0, g.lo - 0.1, W, (f - g.lo + 0.1) / M, L, 0x8b867c);
        box(t, at, yaw, 0, 0, up, W, 0.35, L, 0x2f4a38);
        box(t, at, yaw, 0, 0, up + 0.35 * M, W - 0.4, 0.04, L - 0.4, 0x2f6b45);
        box(t, at, yaw, 0, -W / 2 + 0.15, f, 0.3, 3, L, 0x7a2418);
        for (i = 0; i <= n; i++) {
            var u = -L / 2 + 0.15 + (L - 0.3) * i / n;
            box(t, at, yaw, u, W * 0.1, f, W * 0.7, i % n ? 1.4 : 3, 0.08, 0x5b4a36);
            box(t, at, yaw, u, W / 2 - 0.2, f, 0.16, 3, 0.16, 0x3b3a38);
            box(t, at, yaw, u, -W / 2 + 0.1, up + 0.35 * M, 0.06, 1.05, 0.06, 0xc9c4b6);
        }
        box(t, at, yaw, 0, -W / 2 + 0.1, up + 1.35 * M, 0.08, 0.06, L, 0xc9c4b6);
    };
    // A row of windows on one long wall: `n` of them, `wide` metres, with white frames.
    function windows(t, at, side, half, L, n, wide, lo, hi) {
        for (var k = 0; k < n; k++) {
            var u = -L / 2 + L * (k + 0.5) / n;
            pane(t, at, false, side, half, u - wide / 2 - 0.12, u + wide / 2 + 0.12, lo - 0.12 * M, hi + 0.12 * M, WHITE);
            pane(t, at, false, side, half + 0.03, u - wide / 2, u + wide / 2, lo, hi, GLASS);
        }
    }
    function parasol(t, x, z, g, hex) {
        var n = 8, R = 1.9 * M, i;
        t.box(x, g, z, 0.012, 2.5 * M, 0.012, 0, 0x8d897f);
        for (i = 0; i < n; i++) {
            var a = i / n * 6.2832, b = (i + 1) / n * 6.2832;
            t.tri([x + Math.sin(a) * R, g + 2.1 * M, z + Math.cos(a) * R], [x + Math.sin(b) * R, g + 2.1 * M, z + Math.cos(b) * R], [x, g + 2.75 * M, z], hex);
        }
    }
    S.parasol = function (t, x, z, yaw, y) { var g = y(x, z); if (g !== null) parasol(t, x, z, g, 0xe6e3da); };

    /* Loftahammar's clubhouse: white boards under one long red tile roof, whose
       course side is carried out over a veranda, and a timber deck round it with
       red parasols. `u` runs along the ridge; the veranda is on the side of -w. */
    S.veranda = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L + 8, W + 8), i, k;
        if (!g) return;
        var floor = Math.max(g.hi, g.lo + 0.08) + 0.03, foot = g.lo - 0.1, top = floor + 2.9 * M, ROOF = 0xa8432b, WALL = 0xd9d6cc, DECK = 0xb79f78;
        // The house is the inland part of the width, the veranda the rest.
        var V = 3.4, half = W / 2, r = 3 * M, over = 0.7;
        [[-half + V, 1], [half, 1]].forEach(function (w) { t.quad(at(-L / 2, w[0], foot), at(L / 2, w[0], foot), at(L / 2, w[0], top + 0.05), at(-L / 2, w[0], top + 0.05), WALL); });
        for (i = -1; i <= 1; i += 2) {
            var e = i * L / 2, o = i * (L / 2 + over), up = top + r * V / half;
            t.quad(at(e, -half + V, foot), at(e, half, foot), at(e, half, top), at(e, -half + V, top), WALL);
            t.quad(at(e, -half + V, top), at(e, half, top), at(e, 0, top + r), at(e, -half + V, up), WALL);
            // The verge boards.
            [-1, 1].forEach(function (s) { t.quad(at(o, s * (half + over), top - over * r / half - 0.04), at(o, 0, top + r - 0.03), at(o, 0, top + r + 0.012), at(o, s * (half + over), top - over * r / half), WHITE); });
            t.quad(at(-L / 2 - over, i * (half + over), top - over * r / half), at(L / 2 + over, i * (half + over), top - over * r / half), at(L / 2 + over, 0, top + r + 0.012), at(-L / 2 - over, 0, top + r + 0.012), ROOF);
            pane(t, at, true, i, L / 2, -1.2, 1.2, floor + 0.7 * M, floor + 2.1 * M, WHITE);
            pane(t, at, true, i, L / 2 + 0.03, -1, 1, floor + 0.85 * M, floor + 1.95 * M, GLASS);
        }
        windows(t, at, 1, half, L, 6, 1.1, floor + 0.9 * M, floor + 2 * M);
        // Glass doors and red boards along the back of the veranda.
        for (k = 0; k < 7; k++) {
            var u = -L / 2 + L * (k + 0.5) / 7, wv = -half + V - 0.05;
            t.quad(at(u - 1.1, wv, floor), at(u + 1.1, wv, floor), at(u + 1.1, wv, floor + 2.2 * M), at(u - 1.1, wv, floor + 2.2 * M), k % 3 === 1 ? 0xa33a2c : GLASS);
        }
        for (k = 0; k < 6; k++) box(t, at, yaw, -L / 2 + 0.2 + k * (L - 0.4) / 5, -half - 0.1, foot, 0.18, (top - foot) / M, 0.18, 0xcdb27f);
        // The deck, down the course side and round the end the sun stands on.
        var p = at(2.4, -half - 1.3, 0);
        t.box(p[0], foot, p[2], 5.4 * M, floor - foot - 0.005, (L + 5) * M, yaw, DECK);
        p = at(L / 2 + 2.6, 1, 0);
        t.box(p[0], foot, p[2], (W - 1) * M, floor - foot - 0.008, 4.8 * M, yaw, 0xa99069);
        for (k = 0; k < 4; k++) {
            var tu = -L / 2 + 2 + k * 5.2;
            table(t, at, yaw, tu, -half - 2.1, floor);
            if (k % 2 === 0) { p = at(tu, -half - 2.1, 0); parasol(t, p[0], p[2], floor, 0xb02a20); }
        }
        for (k = 0; k < 3; k++) table(t, at, yaw, L / 2 + 2.8, -4 + k * 4.2, floor);
        box(t, at, yaw, L * 0.1, 1.4, top + r * 0.7, 0.7, 1.5, 0.7, 0x5d5a55);
    };
    function table(t, at, yaw, u, w, f) {
        box(t, at, yaw, u, w, f, 0.12, 0.7, 0.12, 0x8d897f);
        box(t, at, yaw, u, w, f + 0.7 * M, 1, 0.06, 1, 0xd9d6cc);
        for (var k = 0; k < 4; k++) chair(t, at, yaw, u + [1, -1, 0, 0][k] * 0.95, w + [0, 0, 1, -1][k] * 0.95, f, [1, -1, 0, 0][k], [0, 0, 1, -1][k]);
    }

    /* The open bays by a range: red boards, white posts and a grey roof, the high
       side to the balls (+w). */
    S.bays = function (t, q, y, wall, roof) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), k, n = Math.round(L / 3.2);
        if (!g) return;
        var foot = g.lo - 0.08, lo = g.hi + 2.2 * M, hi = g.hi + 3 * M, DARK = roof || 0x454e58, RED = wall || 0x7a2418;
        t.quad(at(-L / 2, -W / 2, foot), at(L / 2, -W / 2, foot), at(L / 2, -W / 2, lo), at(-L / 2, -W / 2, lo), RED);
        t.quad(at(-L / 2 - 0.3, -W / 2 - 0.4, lo), at(L / 2 + 0.3, -W / 2 - 0.4, lo), at(L / 2 + 0.3, W / 2 + 0.5, hi), at(-L / 2 - 0.3, W / 2 + 0.5, hi), DARK);
        t.quad(at(-L / 2 - 0.3, W / 2 + 0.5, hi - 0.05), at(L / 2 + 0.3, W / 2 + 0.5, hi - 0.05), at(L / 2 + 0.3, W / 2 + 0.5, hi), at(-L / 2 - 0.3, W / 2 + 0.5, hi), DARK);
        for (k = 0; k <= n; k++) {
            var u = -L / 2 + L * k / n;
            box(t, at, yaw, u, W / 2, foot, 0.14, (hi - foot) / M, 0.14, WHITE);
            t.quad(at(u, -W / 2, foot), at(u, W / 2 - 1.5, foot), at(u, W / 2 - 1.5, g.hi + 1.5 * M), at(u, -W / 2, g.hi + 1.5 * M), RED);
        }
    };

    /* An old post mill (Båstad): a tarred box on its trestle, turned into the
       wind (+w), four lattice sails, and a ladder with its tail pole behind. */
    S.mill = function (t, x, z, yaw, y) {
        var g = y(x, z), at = frame(x, z, yaw - Math.PI / 2), TAR = 0x231f1c, WOOD = 0x3a332c, i, k;
        if (g === null) return;
        var f = g + 1.9 * M, top = g + 8.6 * M, hub = g + 8 * M, W = 5.8, face = W / 2 + 0.9;
        function bar(a, b, wide) {      // a lath in the sails' plane, seen from both sides
            var L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = -(b[1] - a[1]) / L * wide / 2, dy = (b[0] - a[0]) / L * wide / 2;
            var q = [[a[0] - dx, a[1] - dy], [b[0] - dx, b[1] - dy], [b[0] + dx, b[1] + dy], [a[0] + dx, a[1] + dy]].map(function (p) { return at(p[0], face, hub + p[1] * M); });
            t.quad(q[0], q[1], q[2], q[3], WOOD); t.quad(q[3], q[2], q[1], q[0], WOOD);
        }
        t.box(x, g - 0.1, z, 6.4 * M, 0.1 + 0.6 * M, 6.4 * M, yaw, 0x5d5a52);
        for (i = -1; i <= 1; i += 2) for (k = -1; k <= 1; k += 2) box(t, at, yaw - Math.PI / 2, i * 2, k * 2, g, 0.5, 2, 0.5, TAR);
        box(t, at, yaw - Math.PI / 2, 0, 0, g, 1, 2, 1, TAR);
        box(t, at, yaw - Math.PI / 2, 0, 0, f - 0.02, W, 0.3, 5, TAR);
        // The roof in two pitches a side, its ridge the way the mill faces.
        var P0 = [[-2.5, f], [-2.6, top], [-1.7, top + 1.5 * M], [0, top + 2.3 * M], [1.7, top + 1.5 * M], [2.6, top], [2.5, f]];
        for (i = 0; i + 1 < P0.length; i++) {
            var a = P0[i], b = P0[i + 1];
            t.quad(at(a[0], -W / 2, a[1]), at(a[0], W / 2, a[1]), at(b[0], W / 2, b[1]), at(b[0], -W / 2, b[1]), i === 0 || i === 5 ? TAR : 0x2e2a27);
            [-1, 1].forEach(function (e) { t.tri(at(0, e * W / 2, f + 3 * M), at(a[0], e * W / 2, a[1]), at(b[0], e * W / 2, b[1]), TAR); });
        }
        [-1, 1].forEach(function (e) { t.tri(at(0, e * W / 2, f + 3 * M), at(-2.5, e * W / 2, f), at(2.5, e * W / 2, f), TAR); });
        for (i = 0; i < 4; i++) {
            var r = 0.42 + i * Math.PI / 2, c = Math.cos(r), s = Math.sin(r);
            var p = function (out, off) { return [c * out - s * off, s * out + c * off]; };
            bar(p(0, 0), p(9, 0), 0.34);
            bar(p(1.8, 0.95), p(9, 0.95), 0.12); bar(p(1.8, 1.9), p(9, 1.9), 0.14); bar(p(1.8, -0.5), p(9, -0.5), 0.12);
            for (k = 0; k <= 9; k++) bar(p(1.8 + k * 0.8, -0.5), p(1.8 + k * 0.8, 1.9), 0.13);
        }
        t.box(at(0, W / 2 + 0.45, 0)[0], hub - 0.3 * M, at(0, W / 2 + 0.45, 0)[2], 0.6 * M, 0.6 * M, 1.1 * M, yaw, WOOD);
        // The ladder up to the door.
        for (k = 0; k < 8; k++) box(t, at, yaw - Math.PI / 2, 0, -W / 2 - 3.4 + k * 0.42, g + (0.1 + k * 0.25) * M, 0.4, 0.1, 1.5, WOOD);
    };

    // A range's shelter of thin posts under a pale corrugated sheet, open to the field (+w).
    S.canopy = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), k, n = Math.round(L / 3);
        if (!g) return;
        var f = g.hi + 0.02, lo = f + 2.3 * M, hi = f + 2.9 * M;
        box(t, at, yaw, 0, 0, g.lo - 0.08, W, (f - g.lo + 0.08) / M, L, 0x7d786d);
        for (k = 0; k < n * 2; k++) {
            var a = -L / 2 + L * k / n / 2, b = a + L / n / 2, hex = k % 2 ? 0xaeb4b4 : 0x9aa1a2;
            t.quad(at(a, -W / 2 - 0.3, lo), at(b, -W / 2 - 0.3, lo), at(b, 0, hi - 0.03), at(a, 0, hi - 0.03), hex);
            t.quad(at(a, 0, hi - 0.03), at(b, 0, hi - 0.03), at(b, W / 2 + 0.4, hi), at(a, W / 2 + 0.4, hi), hex);
        }
        t.quad(at(-L / 2, -W / 2, f), at(L / 2, -W / 2, f), at(L / 2, -W / 2, f + 1.9 * M), at(-L / 2, -W / 2, f + 1.9 * M), 0x4d4a44);
        for (k = 0; k <= n; k++) {
            var u = -L / 2 + L * k / n;
            box(t, at, yaw, u, W / 2, f, 0.09, 2.85, 0.09, 0x33383a);
            box(t, at, yaw, u, -W / 2 + 0.05, f, 0.09, 2.3, 0.09, 0x33383a);
            if (k < n) box(t, at, yaw, u + L / n / 2, W * 0.18, f, 1.6, 0.05, 1.6, 0x2f5a37);
        }
    };

    /* Sönnertorp's clubhouse: a grey boarded hall under a low black saddle roof,
       its veranda a band of windows along the terrace (-w), and a lower white
       part with a plain gable at the east end; tables outside and a hedge. */
    S.gardenclub = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L + 12, W + 8), k, u;
        if (!g) return;
        var BLACK = 0x26272b, WALL = 0x7d8284, FRAME = 0xd3d2cb, HEDGE = 0x3a4d24, f = g.hi + 0.045, top = f + 2.5 * M;
        // The terrace: grey slabs out past the glass.
        box(t, at, yaw, 1.5, -W / 2 - 2.2, g.lo - 0.1, 4.6, (f - g.lo + 0.1) / M, L + 3, 0x77736a);
        box(t, at, yaw, L / 2 + 1.8, -1, g.lo - 0.1, W, (f - g.lo + 0.1) / M, 3.6, 0x77736a);
        var E = 4, H = L - E;                // the white part's share of the length, and the hall's
        hall(t, at, H, W, g.lo - 0.1, top, 1.7, 0.6, WALL, BLACK, -E / 2);
        hall(t, at, E, W - 2.4, g.lo - 0.1, top - 0.25 * M, 1.1, 0.35, 0xd8d7d0, BLACK, H / 2);
        for (k = 0; k < 8; k++) {
            u = -L / 2 + 0.4 + (H - 0.8) * k / 8;
            pane(t, at, false, -1, W / 2, u, u + (H - 0.8) / 8, f + 0.85 * M, top - 0.12 * M, FRAME);
            pane(t, at, false, -1, W / 2 + 0.03, u + 0.07, u + (H - 0.8) / 8 - 0.07, f + 0.95 * M, top - 0.22 * M, GLASS);
        }
        // A door and a window in the white wall.
        pane(t, at, false, -1, W / 2 - 1.17, L / 2 - 3.2, L / 2 - 2.2, f, f + 2.05 * M, 0x4d5254);
        pane(t, at, false, -1, W / 2 - 1.17, L / 2 - 1.6, L / 2 - 0.6, f + 1 * M, f + 2 * M, GLASS);
        for (k = 0; k < 4; k++) {
            var p = at(-L / 2 + 2 + k * 3.6, -W / 2 - 2, f);
            box(t, at, yaw, -L / 2 + 2 + k * 3.6, -W / 2 - 2, f, 0.9, 0.72, 0.9, 0xb9b6ac);
            [-1, 1].forEach(function (e) {
                box(t, at, yaw, -L / 2 + 2 + k * 3.6 + e * 0.95, -W / 2 - 2, f, 0.5, 0.45, 0.45, 0xb9b6ac);
                box(t, at, yaw, -L / 2 + 2 + k * 3.6 + e * 1.18, -W / 2 - 2, f, 0.5, 0.9, 0.06, 0xb9b6ac);
            });
            if (k % 3 === 0) parasol(t, p[0], p[2], f, 0xc9c4b6);
        }
        for (k = 0; k < 12; k++) box(t, at, yaw, -L / 2 + 0.6 + k * 1.15, -W / 2 - 5.2 + hash(k, 3) * 0.2, g.lo - 0.05, 1.2 + hash(k, 1) * 0.3, 1.25 + hash(k, 2) * 0.25, 1.25, HEDGE);
    };

    /* The manor at Villa Baro: yellow boards over a dark ground floor, a red
       tiled roof hipped at the ends, a gabled bay of three windows in the middle
       of each front, a white dormer either side of it and white chimneys. A dark
       canopy runs along the yard side (+w). */
    S.manor = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), i, k, f;
        if (!g) return;
        var foot = g.lo - 0.1, floor = g.hi + 0.1 * M, one = floor + 3 * M, top = floor + 6 * M, r = 4.2 * M, o = 0.6, hip = W * 0.3;
        var low = top - o * r / (W / 2), WALL = 0xcda256, SHADE = 0xbd954e, DARK = 0x3a3b3d, ROOF = 0x6f2d1f, B = 5.2, eave = top + 2.3 * M, gt = eave + 1.7 * M;
        for (i = -1; i <= 1; i += 2) {
            var base = i > 0 ? DARK : WALL, w = i * (W / 2 + 0.7), back = i * W * 0.06;
            t.quad(at(-L / 2, i * W / 2, foot), at(L / 2, i * W / 2, foot), at(L / 2, i * W / 2, one), at(-L / 2, i * W / 2, one), base);
            t.quad(at(-L / 2, i * W / 2, one), at(L / 2, i * W / 2, one), at(L / 2, i * W / 2, top), at(-L / 2, i * W / 2, top), WALL);
            t.quad(at(i * L / 2, -W / 2, foot), at(i * L / 2, W / 2, foot), at(i * L / 2, W / 2, one), at(i * L / 2, -W / 2, one), DARK);
            t.quad(at(i * L / 2, -W / 2, one), at(i * L / 2, W / 2, one), at(i * L / 2, W / 2, top), at(i * L / 2, -W / 2, top), SHADE);
            t.quad(at(-L / 2 - o, i * (W / 2 + o), low), at(L / 2 + o, i * (W / 2 + o), low), at(L / 2 - hip, 0, top + r), at(-L / 2 + hip, 0, top + r), ROOF);
            t.tri(at(i * (L / 2 + o), -W / 2 - o, low), at(i * (L / 2 + o), W / 2 + o, low), at(i * (L / 2 - hip), 0, top + r), 0x64281c);
            for (f = 0; f < 2; f++) {
                windows(t, at, i, W / 2, L - 1, 10, 1.1, floor + (0.9 + f * 3) * M, floor + (2.3 + f * 3) * M);
                for (k = -1; k <= 1; k++) {
                    pane(t, at, true, i, L / 2, k * 4 - 0.65, k * 4 + 0.65, floor + (0.8 + f * 3) * M, floor + (2.4 + f * 3) * M, WHITE);
                    pane(t, at, true, i, L / 2 + 0.03, k * 4 - 0.52, k * 4 + 0.52, floor + (0.9 + f * 3) * M, floor + (2.3 + f * 3) * M, GLASS);
                }
            }
            // The bay: a storey higher than the eaves, under its own gable.
            t.quad(at(-B, w, foot), at(B, w, foot), at(B, w, one), at(-B, w, one), base);
            t.quad(at(-B, w, one), at(B, w, one), at(B, w, eave), at(-B, w, eave), WALL);
            t.tri(at(-B, w, eave), at(B, w, eave), at(0, w, gt), WALL);
            for (f = 0; f < 3; f++) windows(t, at, i, W / 2 + 0.75, 9.3, 3, 1.1, floor + (0.9 + f * 2.85) * M, floor + (2.3 + f * 2.85) * M);
            for (k = -1; k <= 1; k += 2) {
                t.quad(at(k * B, i * W / 2, foot), at(k * B, w, foot), at(k * B, w, one), at(k * B, i * W / 2, one), base);
                t.quad(at(k * B, back, one), at(k * B, w, one), at(k * B, w, eave), at(k * B, back, eave), SHADE);
                t.quad(at(k * (B + 0.5), w + i * 0.4, eave - 0.16 * M), at(0, w + i * 0.4, gt + 0.015), at(0, back, gt + 0.015), at(k * (B + 0.5), back, eave - 0.16 * M), ROOF);
                // The white line of the gable, and the dormer on that side.
                t.quad(at(k * (B + 0.5), w + i * 0.42, eave - 0.45 * M), at(0, w + i * 0.42, gt - 0.28 * M), at(0, w + i * 0.42, gt + 0.02), at(k * (B + 0.5), w + i * 0.42, eave - 0.14 * M), WHITE);
                box(t, at, yaw, k * L * 0.29, i * W * 0.3, top + 0.9 * M, 2.6, 1.9, 1.9, WHITE);
                box(t, at, yaw, k * L * 0.29, i * W * 0.3, top + 2.8 * M, 3, 0.14, 2.3, DARK);
                pane(t, at, false, i, W * 0.3 + 1.33, k * L * 0.29 - 0.55, k * L * 0.29 + 0.55, top + 1.2 * M, top + 2.5 * M, GLASS);
            }
        }
        t.quad(at(-L * 0.27, W / 2 + 3.4, floor + 2.5 * M), at(L * 0.45, W / 2 + 3.4, floor + 2.5 * M), at(L * 0.45, W / 2 + 0.72, floor + 3.2 * M), at(-L * 0.27, W / 2 + 0.72, floor + 3.2 * M), 0x26282a);
        for (k = 0; k <= 6; k++) box(t, at, yaw, L * (-0.265 + 0.118 * k), W / 2 + 3.2, foot, 0.12, (floor - foot) / M + 2.5, 0.12, 0x2f3133);
        [-0.31, -0.2, 0.12, 0.28].forEach(function (u) { box(t, at, yaw, u * L, 0, top + r * 0.8, 1, 2.4, 1.2, 0xdedbd2); });
    };
    // Yellow under a slate-grey roof, and under orange tiles.
    S.goldDark = function (t, q, y) { S.tiled(t, q, y, 0xcbb06c, 0x4d5054); };
    S.goldTile = function (t, q, y) { S.tiled(t, q, y, 0xc2923e, 0xa3522f); };
    /* A Swedish country house in yellow boards: two storeys with a white frame
       round every window, orange tiles, copper dormers, brick chimneys, and a
       clock in a small copper tower on the ridge. */
    S.herrgard = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), i, k, f;
        if (!g) return;
        var foot = g.lo - 0.1, floor = g.hi + 0.3 * M, top = floor + 6.4 * M, r = 4.4, WALL = 0xc99a42, ROOF = 0xa3522f, COPPER = 0x6d8877, BRICK = 0x7d4433;
        hall(t, at, L, W, foot, top, r, 0.5, WALL, ROOF);
        for (i = -1; i <= 1; i += 2) {
            var side = W / 2 + 0.06, n = 11;
            // The white boards at the corners and under the eaves, and the grey foot.
            t.quad(at(-L / 2, i * side, foot), at(L / 2, i * side, foot), at(L / 2, i * side, floor), at(-L / 2, i * side, floor), 0x8b8a84);
            t.quad(at(-L / 2, i * side, top - 0.8 * M), at(L / 2, i * side, top - 0.8 * M), at(L / 2, i * side, top - 0.3 * M), at(-L / 2, i * side, top - 0.3 * M), WHITE);
            for (k = -1; k <= 1; k += 2) t.quad(at(k * L / 2, i * side, floor), at(k * (L / 2 - 0.45), i * side, floor), at(k * (L / 2 - 0.45), i * side, top), at(k * L / 2, i * side, top), WHITE);
            for (f = 0; f < 2; f++) for (k = 0; k < n; k++) {
                if (!f && k === 5) continue;
                var u = L * ((k + 0.5) / n - 0.5) * 0.96, lo = floor + (0.8 + f * 3) * M;
                pane(t, at, false, i, side, u - 0.78, u + 0.78, lo, lo + 1.9 * M, WHITE);
                pane(t, at, false, i, side + 0.03, u - 0.55, u + 0.55, lo + 0.2 * M, lo + 1.7 * M, GLASS);
            }
            for (f = 0; f < 2; f++) for (k = -1; k <= 1; k++) {
                pane(t, at, true, i, L / 2, k * 3.4 - 0.78, k * 3.4 + 0.78, floor + (0.8 + f * 3) * M, floor + (2.7 + f * 3) * M, WHITE);
                pane(t, at, true, i, L / 2 + 0.03, k * 3.4 - 0.55, k * 3.4 + 0.55, floor + (1 + f * 3) * M, floor + (2.5 + f * 3) * M, GLASS);
            }
            // The door in its white surround, under a small gable.
            pane(t, at, false, i, side, -1.1, 1.1, floor, floor + 2.7 * M, WHITE);
            pane(t, at, false, i, side + 0.03, -0.65, 0.65, floor, floor + 2.3 * M, 0x4a5a50);
            t.tri(at(-1.5, i * (side + 0.12), floor + 2.7 * M), at(1.5, i * (side + 0.12), floor + 2.7 * M), at(0, i * (side + 0.12), floor + 3.5 * M), WHITE);
            for (k = -1; k <= 1; k++) {
                box(t, at, yaw, k * L * 0.29, i * W * 0.31, top + 0.7 * M, 2, 1.9, 1.9, COPPER);
                pane(t, at, false, i, W * 0.31 + 1.05, k * L * 0.29 - 0.55, k * L * 0.29 + 0.55, top + 1.2 * M, top + 2.2 * M, GLASS);
            }
        }
        [-0.27, 0.27].forEach(function (u) { box(t, at, yaw, u * L, 0, top + (r - 0.6) * M, 1.1, 2, 1.7, BRICK); });
        // The tower: a white-faced clock each way, a cap and a spire.
        var tip = top + r * M;
        box(t, at, yaw, 0, 0, tip - 0.6 * M, 2.6, 2.4, 2.6, COPPER);
        for (i = -1; i <= 1; i += 2) {
            pane(t, at, false, i, 1.32, -0.62, 0.62, tip + 0.3 * M, tip + 1.54 * M, WHITE);
            pane(t, at, true, i, 1.32, -0.62, 0.62, tip + 0.3 * M, tip + 1.54 * M, WHITE);
        }
        box(t, at, yaw, 0, 0, tip + 1.8 * M, 3, 0.25, 3, WHITE);
        box(t, at, yaw, 0, 0, tip + 2.05 * M, 1.4, 1.3, 1.4, COPPER);
        box(t, at, yaw, 0, 0, tip + 3.35 * M, 0.7, 0.8, 0.7, COPPER);
        box(t, at, yaw, 0, 0, tip + 4.1 * M, 0.12, 2.6, 0.12, WHITE);
    };
    /* The hotel wing beside it: pale grey boards, two storeys over a dark ground
       floor, a low black roof, and a rail across each room's tall window. */
    S.hotel = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), i, k, f;
        if (!g) return;
        var foot = g.lo - 0.1, floor = g.hi + 0.03, one = floor + 2.8 * M, top = floor + 8.7 * M, n = 12, DARK = 0x37383a, RAIL = 0x2b2c2e;
        hall(t, at, L, W, foot, top, 2.4, 0.5, 0xb9b5a8, 0x212327);
        for (i = -1; i <= 1; i += 2) {
            pane(t, at, false, i, W / 2 + 0.02, -L / 2, L / 2, foot, one, DARK);
            pane(t, at, true, i, L / 2 + 0.02, -W / 2, W / 2, foot, one, DARK);
            for (f = 0; f < 3; f++) {
                var b = floor + f * 2.9 * M;
                for (k = 0; k < n; k++) {
                    var u = -L / 2 + L * (k + 0.5) / n;
                    pane(t, at, false, i, W / 2 + 0.05, u - 0.75, u + 0.75, b + 0.25 * M, b + 2.35 * M, GLASS);
                    if (f) pane(t, at, false, i, W / 2 + 0.2, u - 0.95, u + 0.95, b + 0.2 * M, b + 1.05 * M, RAIL);
                }
                for (k = -1; k <= 1; k += 2) pane(t, at, true, i, L / 2 + 0.05, k * 3.2 - 0.9, k * 3.2 + 0.9, b + 0.35 * M, b + 2.35 * M, GLASS);
            }
            // The deck across each end, a floor up.
            box(t, at, yaw, i * (L / 2 + 1.1), 0, one - 0.03, W * 0.8, 0.18, 2.2, DARK);
            pane(t, at, true, i, L / 2 + 2.2, -W * 0.4, W * 0.4, one, one + 1 * M, RAIL);
        }
    };
    /* Vidbynäs' clubhouse: white boards under a dark roof, with two glazed gables
       side by side towards the eighteenth green (+w) and a deck before them. */
    S.lodge = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, D = W * 0.62, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), i, k, e;
        if (!g) return;
        var foot = g.lo - 0.1, floor = g.lo + (g.hi - g.lo) * 0.6 + 0.05, top = floor + 3.2 * M, WALL = 0xd8d5cb, ROOF = 0x33363b, back = (W - D) / 2;
        var main = function (u, w, up) { return at(u, w - back, up); };
        hall(t, main, L, D, foot, top, 4, 0.8, WALL, ROOF);
        windows(t, main, -1, D / 2, L - 3, 9, 1.4, floor + 0.7 * M, floor + 2.3 * M);
        windows(t, main, 1, D / 2, L - 3, 9, 1.4, floor + 0.4 * M, floor + 2.5 * M);
        for (e = -1; e <= 1; e += 2) {
            var c = at(e * L * 0.24, back * 0.9, 0), wing = frame(c[0], c[2], yaw + Math.PI / 2), l = D + 4, w = L * 0.34;
            hall(t, wing, l, w, foot, top + 0.05, 3.7, 0.9, WALL, 0x3a3d42);
            for (i = -1; i <= 1; i += 2) {
                for (k = -2; k <= 2; k++) pane(t, wing, true, i, l / 2, k * 2.2 - 0.95, k * 2.2 + 0.95, floor + 0.15 * M, floor + 2.7 * M, GLASS);
                pane(t, wing, false, i, w / 2, l * 0.18, l * 0.44, floor + 0.15 * M, floor + 2.5 * M, GLASS);
            }
        }
        terrace(t, at, yaw, y, 0, W / 2 + 5, L * 0.86, 8, floor, 10);
        for (k = -2; k <= 2; k++) { c = at(k * L * 0.17, W / 2 + 5.5, 0); parasol(t, c[0], c[2], floor, 0xe6e3da); }
    };
    /* The church by the road at Vidbynäs: white plaster and a steep black roof,
       a tower to the west (-u) under a spire, a domed grave chapel to the east. */
    S.church = function (t, q, y) {
        var L = q[2] / M, W = Math.min(12, q[3] / M), yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), i, k;
        if (!g) return;
        var foot = g.lo - 0.1, floor = g.hi, top = floor + 7 * M, WALL = 0xd6d1c4, ROOF = 0x26282b, T = 7, x = -L / 2 + T / 2, high = floor + 16 * M, tip = floor + 29 * M;
        hall(t, at, L * 0.62, W, foot, top, 6.5, 0.4, WALL, ROOF, -L * 0.02);
        for (i = -1; i <= 1; i += 2) for (k = -2; k <= 2; k++) pane(t, at, false, i, W / 2, k * 4.2 - 0.7, k * 4.2 + 0.7, floor + 2 * M, floor + 5.4 * M, GLASS);
        box(t, at, yaw, x, 0, foot, T, (high - foot) / M, T, WALL);
        for (i = 0; i < 4; i++) {
            var a = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i], b = [[-1, -1], [1, -1], [1, 1], [-1, 1]][(i + 1) % 4], h = T / 2 + 0.3;
            t.tri(at(x + a[0] * h, a[1] * h, high), at(x + b[0] * h, b[1] * h, high), at(x, 0, tip), i % 2 ? 0x2e3134 : ROOF);
        }
        for (i = -1; i <= 1; i += 2) pane(t, function (u, w, up) { return at(u + x, w, up); }, false, i, T / 2, -0.8, 0.8, high - 3.6 * M, high - 1.2 * M, 0x2a2b2c);
        // The chapel: eight sides and a dome in three steps.
        var n = 8, cu = L / 2 - 4.5, ring = [[4.4, foot], [4.4, top - 1 * M], [4.6, top - 0.9 * M], [3.6, top + 1.7 * M], [1.6, top + 3.1 * M], [0.05, top + 3.6 * M]];
        for (k = 0; k < 5; k++) for (i = 0; i < n; i++) {
            var p = i / n * 6.2832, r = (i + 1) / n * 6.2832, lo = ring[k], up = ring[k + 1];
            t.quad(at(cu + Math.cos(p) * lo[0], Math.sin(p) * lo[0], lo[1]), at(cu + Math.cos(r) * lo[0], Math.sin(r) * lo[0], lo[1]), at(cu + Math.cos(r) * up[0], Math.sin(r) * up[0], up[1]), at(cu + Math.cos(p) * up[0], Math.sin(p) * up[0], up[1]), k ? 0x35383a : WALL);
        }
    };
    // The manor behind the car park: two pale storeys under orange tiles, dormers, a white veranda (+w).
    S.estate = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), i, k, f;
        if (!g) return;
        var foot = g.lo - 0.1, floor = g.hi + 0.05, top = floor + 6.2 * M;
        hall(t, at, L, W, foot, top, 5, 0.6, 0xd5cbb0, 0xa85a35);
        for (i = -1; i <= 1; i += 2) {
            for (f = 0; f < 2; f++) windows(t, at, i, W / 2, L - 1, 9, 1.1, floor + (0.9 + f * 3) * M, floor + (2.3 + f * 3) * M);
            for (k = -1; k <= 1; k++) box(t, at, yaw, k * L * 0.27, i * W * 0.3, top + 0.8 * M, 2.2, 1.9, 2, 0xc9c4b6);
        }
        box(t, at, yaw, 0, W / 2 + 2, foot, 4, (floor - foot) / M + 3, L * 0.8, WHITE);
        for (k = -4; k <= 4; k++) pane(t, at, false, 1, W / 2 + 3.97, k * L * 0.086 - 1, k * L * 0.086 + 1, floor + 0.5 * M, floor + 2.5 * M, GLASS);
        for (k = -1; k <= 1; k += 2) box(t, at, yaw, k * L * 0.2, 0, top + 4 * M, 1, 2.4, 1.2, 0x8c4a34);
    };
    // A terrace of houses: pale plaster, orange tiles, a grey dormer to each house.
    S.row = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], n = Math.max(2, Math.round(L / 9)), i, k, l = L / n;
        for (k = 0; k < n; k++) {
            // Each on its own floor, so that the row steps down a slope.
            var c = frame(q[0], q[1], yaw)(-L / 2 + l * (k + 0.5), 0, 0), at = frame(c[0], c[2], yaw), g = under(y, at, l, W);
            if (!g) continue;
            var floor = (g.lo + g.hi) / 2 + 0.05, top = floor + 5 * M;
            hall(t, at, l - 0.04, W, g.lo - 0.1, top, 3.2, 0.3, [0xd2c6a4, 0xcfc9bb, 0xc9b48a][k % 3], 0xb05f38);
            for (i = -1; i <= 1; i += 2) {
                windows(t, at, i, W / 2, l, 2, 1.1, floor + 0.7 * M, floor + 2.1 * M);
                windows(t, at, i, W / 2, l, 2, 1.1, floor + 3.2 * M, floor + 4.5 * M);
                box(t, at, yaw, 0, i * W * 0.27, top + 0.4 * M, 2.4, 1.8, 3, 0x53585c);
            }
        }
    };
    // A new house, a white or grey box of two storeys with a flat dark roof.
    S.cube = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), i, f;
        if (!g) return;
        var foot = g.lo - 0.1, floor = g.hi + 0.03, wall = hash(q[0], q[1]) < 0.5 ? 0xcfccc3 : 0x6f7375, l = L * 0.68, back = -L * 0.16;
        box(t, at, yaw, back, 0, foot, W, (floor - foot) / M + 5.8, l, wall);
        box(t, at, yaw, back, 0, floor + 5.8 * M, W + 0.6, 0.35, l + 0.6, 0x2c2f32);
        box(t, at, yaw, L * 0.34, 0, foot, W * 0.9, (floor - foot) / M + 2.8, L * 0.32, 0x4a4d4f);
        var up = function (u, w, h) { return at(u + back, w, h); };
        for (i = -1; i <= 1; i += 2) for (f = 0; f < 2; f++) windows(t, up, i, W / 2, l, 3, 1.7, floor + (0.6 + f * 2.8) * M, floor + (2.2 + f * 2.8) * M);
    };
    // Knistad's new villas: a long low house in white under pale sheet metal, a
    // lower wing off one end of it, and a wall that closes the courtyard.
    S.atrium = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), i;
        if (!g) return;
        var foot = g.lo - 0.1, floor = g.hi + 0.03, D = Math.min(7.4, W * 0.56), X = W - D, ROOF = 0xa9adab, WALL = 0xd2cfc5;
        var long = function (u, w, h) { return at(u, w + X / 2, h); }, c = at(L / 2 - 3, -D / 2, 0), wing = frame(c[0], c[2], yaw);
        hall(t, long, L, D, foot, floor + 2.7 * M, 1.5, 0.4, WALL, ROOF);
        for (i = -1; i <= 1; i += 2) windows(t, long, i, D / 2, L * (i < 0 ? 0.6 : 0.92), i < 0 ? 3 : 5, 1.8, floor + 0.3 * M, floor + 2.2 * M);
        box(t, wing, yaw, 0, 0, foot, X, (floor - foot) / M + 2.5, 6, WALL);
        box(t, wing, yaw, 0, 0, floor + 2.5 * M, X + 0.5, 0.2, 6.4, ROOF);
        box(t, at, yaw, -3, -W / 2 + 0.15, foot, 0.3, (floor - foot) / M + 1.6, L - 6, WALL);
        box(t, at, yaw, -L / 2 + 0.15, -D / 2, foot, X, (floor - foot) / M + 1.6, 0.3, WALL);
    };
    // White walls under orange tiles; a dark low hall; a white marquee.
    S.whiteTile = function (t, q, y) { S.tiled(t, q, y, 0xd5cfbf, 0xa85a35); };
    S.whiteDark = function (t, q, y) { S.tiled(t, q, y, 0xd8d4c8, 0x3d4045); };
    // An inn of two floors, dark red under orange tiles, its tiled porch on the +w side.
    S.inn = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, at = frame(q[0], q[1], q[4]), g = under(y, at, L, W), i, f, n = Math.round(L / 3.6);
        if (!g) return;
        var floor = g.hi + 0.04, top = floor + 5.6 * M, c = at(0, W / 2 + 1.8, 0), porch = frame(c[0], c[2], q[4] + Math.PI / 2);
        hall(t, at, L, W, g.lo - 0.1, top, W * 0.3, 0.6, 0x6a2519, 0xa8552c);
        for (i = -1; i <= 1; i += 2) for (f = 0; f < 2; f++) {
            windows(t, at, i, W / 2, L, n, 1, floor + (0.9 + f * 2.8) * M, floor + (2.2 + f * 2.8) * M);
            pane(t, at, true, i, L / 2, -0.7, 0.7, floor + (0.9 + f * 2.8) * M, floor + (2.2 + f * 2.8) * M, GLASS);
        }
        pane(t, at, false, 1, W / 2 + 0.06, -0.8, 0.8, floor, floor + 2.2 * M, 0x2b2c2e);
        [-1.9, 1.9].forEach(function (u) { box(t, at, q[4], u, W / 2 + 3.2, g.lo - 0.1, 0.2, (floor - g.lo + 0.1) / M + 2.5, 0.2, WHITE); });
        hall(t, porch, 3.6, 4.4, floor + 2.45 * M, floor + 2.55 * M, 1.1, 0.3, 0x6a2519, 0xa8552c);
    };
    // Pale rendered walls under a roof grown over with stonecrop.
    S.stoneHall = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, at = frame(q[0], q[1], q[4]), g = under(y, at, L, W), i;
        if (!g) return;
        hall(t, at, L, W, g.lo - 0.1, g.hi + 4 * M, 2.4, 0.4, 0xaaa18d, 0x4b4434);
        for (i = -1; i <= 1; i += 2) windows(t, at, i, W / 2, L, 10, 1.6, g.hi + 1 * M, g.hi + 2.8 * M);
    };
    // A big shed in pale sheet metal.
    S.paleHall = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, at = frame(q[0], q[1], q[4]), g = under(y, at, L, W), i;
        if (!g) return;
        hall(t, at, L, W, g.lo - 0.1, g.hi + 4.2 * M, 2.2, 0.4, 0x9a9f9d, 0x7d898c);
        for (i = -1; i <= 1; i += 2) windows(t, at, i, W / 2, L, 4, 2.4, g.hi + 0.3 * M, g.hi + 3 * M);
    };
    S.darkHall = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, at = frame(q[0], q[1], q[4]), g = under(y, at, L, W), i;
        if (!g) return;
        hall(t, at, L, W, g.lo - 0.1, g.hi + 3.2 * M, 2.2, 0.6, 0x4b4d4e, 0x2f3236);
        for (i = -1; i <= 1; i += 2) windows(t, at, i, W / 2, L, 6, 2.2, g.hi + 0.4 * M, g.hi + 2.5 * M);
    };
    S.marquee = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, at = frame(q[0], q[1], q[4]), g = under(y, at, L, W);
        if (g) hall(t, at, L, W, g.lo - 0.05, g.hi + 2.5 * M, 2, 0.1, 0xe4e2db, 0xe9e7e0);
    };
    // A villa by the sea: white or pale walls under orange tiles or slate.
    S.villa = function (t, q, y) {
        var p = hash(q[1] + 3, q[0]);
        S.tiled(t, q, y, p < 0.55 ? 0xcfcabc : p < 0.75 ? 0xb8ae93 : p < 0.9 ? 0x8a8c88 : 0x3a3835, hash(q[1], q[0]) < 0.45 ? 0x96502f : 0x34373b);
    };

    // A hipped roof over a box, its ridge along the longer side, with a pale board at the eaves.
    function hip(t, at, yaw, u0, u1, w0, w1, eave, rise, over, hex) {
        var a = u0 - over, b = u1 + over, c = w0 - over, d = w1 + over, L = b - a, W = d - c, in1 = Math.min(L, W) / 2, long = L >= W, top = eave + rise * M;
        var p = long ? at(a + in1, (c + d) / 2, top) : at((a + b) / 2, c + in1, top), r = long ? at(b - in1, (c + d) / 2, top) : at((a + b) / 2, d - in1, top);
        var A = at(a, c, eave), B = at(b, c, eave), C = at(b, d, eave), D = at(a, d, eave);
        t.clad = G3.cladOf(hex, true);
        if (long) { t.tri(A, D, p, hex); t.tri(B, C, r, hex); t.quad(A, B, r, p, hex); t.quad(D, C, r, p, hex); }
        else { t.tri(A, B, p, hex); t.tri(D, C, r, hex); t.quad(A, D, r, p, hex); t.quad(B, C, r, p, hex); }
        t.clad = 0;
        box(t, at, yaw, (a + b) / 2, (c + d) / 2, eave - 0.035, W, 0.2, L, WHITE);
    }
    // A white balcony rail round the outside of a floor, [u, w] by [u, w].
    function rail(t, at, yaw, pts, floor) {
        for (var i = 0; i + 1 < pts.length; i++) {
            var a = pts[i], b = pts[i + 1], along = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]), L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.round(L / 0.9)), k;
            box(t, at, yaw, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, floor + 1 * M, along ? 0.12 : L, 0.1, along ? L : 0.12, WHITE);
            box(t, at, yaw, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, floor - 0.25 * M, along ? 0.2 : L, 0.3, along ? L : 0.2, WHITE);
            for (k = 0; k <= n; k++) box(t, at, yaw, a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, floor, 0.11, 1, 0.11, WHITE);
        }
    }
    /* Falsterbo's clubhouse: near-black boards, white windows, a green hipped
       roof broken by a turret, white balconies over the terrace. `w` is out
       towards the course, `u` north. */
    S.linksclub = function (t, q, y) {
        var yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, 46, 18), k;
        if (!g) return;
        var WALL = 0x25231f, ROOF = 0x3b4a31, foot = g.lo - 0.1, floor = g.hi + 0.04, one = floor + 3.3 * M, two = one + 3 * M;
        function mass(u0, u1, w0, w1, lo, hi) { t.clad = 1; box(t, at, yaw, (u0 + u1) / 2, (w0 + w1) / 2, lo, w1 - w0, (hi - lo) / M, u1 - u0, WALL); t.clad = 0; }
        function win(end, side, half, c, wide, lo) {
            pane(t, at, end, side, half, c - wide / 2 - 0.16, c + wide / 2 + 0.16, lo + 0.7 * M, lo + 2.55 * M, WHITE);
            for (var i = 0; i < 2; i++) pane(t, at, end, side, half + 0.04, c + (i - 1) * wide / 2 + 0.06, c + i * wide / 2 - 0.06, lo + 0.86 * M, lo + 2.4 * M, GLASS);
        }
        // Ground floor: the two ends stand out, the middle steps back.
        mass(6, 24, -9, 9, foot, one); mass(-8, 6, -9, 5.5, foot, one); mass(-24, -8, -9, 9, foot, one);
        hip(t, at, yaw, 6, 24, -9, 9, one, 1.2, 0.7, ROOF);
        box(t, at, yaw, -9, -1, one, 19, 0.12, 30, 0x8d8a80);
        // Upper floor, and the roofs over it.
        mass(8, 22.5, -8, 6.5, one, two); mass(-10, 8, -8, 2.5, one, two); mass(-21.5, -9, -8, 4.5, one, two);
        hip(t, at, yaw, 8, 22.5, -8, 6.5, two, 2.6, 0.8, ROOF);
        hip(t, at, yaw, -10, 9, -8, 2.5, two, 2.4, 0.8, ROOF);
        hip(t, at, yaw, -21.5, -9, -8, 4.5, two, 2.6, 0.8, ROOF);
        hip(t, at, yaw, -7, 0, -5.5, 1.5, two + 0.7 * M, 4.6, 0.2, ROOF);
        [-9.5, 0.5].forEach(function (u) { box(t, at, yaw, u, -4.5, two + 1 * M, 1, 3.6, 1, WHITE); });
        box(t, at, yaw, -3.4, 3.2, two + 0.1, 1.5, 1.6, 1.5, WHITE);        // the clock
        for (k = 0; k < 4; k++) { win(false, 1, 9, 8.5 + k * 4.4, k === 2 ? 1 : 2, floor); win(false, 1, 9, -22 + k * 3.8, 2.4, floor); }
        for (k = 0; k < 4; k++) win(false, 1, 5.5, -6 + k * 3.4, 2.2, floor);
        for (k = 0; k < 3; k++) { win(false, 1, 6.5, 10.6 + k * 4.6, 2, one); win(false, 1, 4.5, -19.2 + k * 3.9, 2, one); }
        for (k = 0; k < 4; k++) win(false, 1, 2.5, -6.5 + k * 3.6, 2.1, one);
        for (k = -1; k <= 1; k++) { win(true, -1, 24, k * 5, 1.9, floor); win(true, -1, 21.5, k * 3.6 - 1.7, 1.9, one); win(true, 1, 24, k * 5, 1.9, floor); }
        for (k = 0; k < 9; k++) if (k !== 4) { win(false, -1, 9, -20.5 + k * 5.2, 1.8, floor); win(false, -1, 8, -19 + k * 5, 1.8, one); }
        rail(t, at, yaw, [[-24, -6], [-24, 9], [-8.4, 9], [-8.4, 5.5]], one + 0.02);
        rail(t, at, yaw, [[-6.8, 5.5], [3.4, 5.5]], one + 0.02);
        terrace(t, at, yaw, y, -8, 13, 28, 8, floor - 0.02, 9);
        for (k = -1; k <= 1; k += 2) box(t, at, yaw, -8 + k * 7, 16.8, foot, 0.7, (floor - foot) / M + 0.7, 12, 0x6d4526);
    };

    // A drum, or a cone's stump, standing up: from radius r0 at y0 to r1 at y1.
    function drum(t, x, z, r0, y0, r1, y1, n, hex) {
        for (var i = 0; i < n; i++) {
            var a = i / n * 6.2832, b = (i + 1) / n * 6.2832, r = r0 * M, s = r1 * M;
            var A = [x + Math.sin(a) * r, y0, z + Math.cos(a) * r], B = [x + Math.sin(b) * r, y0, z + Math.cos(b) * r];
            var C = [x + Math.sin(b) * s, y1, z + Math.cos(b) * s], D = [x + Math.sin(a) * s, y1, z + Math.cos(a) * s];
            if (s) t.quad(A, B, C, D, hex); else t.tri(A, B, D, hex);
        }
    }
    /* Falsterbo lighthouse (1796): a round brick tower with a black band on a
       square stone house, a gallery and a red-capped lantern. 25 metres. */
    S.fyr = function (t, q, y) {
        var yaw = q[4], x = q[0], z = q[1], at = frame(x, z, yaw), g = under(y, at, 13, 13), i, k, f = 0;
        if (!g) return;
        f = g.lo;
        function up(m) { return f + m * M; }
        var STONE = 0x85745a, BRICK = 0x94866c, RED = 0x9a2f24;
        box(t, at, yaw, 0, 0, f - 0.1, 13, 8.1, 13, STONE);
        box(t, at, yaw, 0, 0, up(7.5), 13.7, 0.35, 13.7, 0x6f6150);
        hip(t, at, yaw, -6.5, 6.5, -6.5, 6.5, up(8), 1.6, 0.4, RED);
        for (k = 0; k < 2; k++) for (i = -1; i <= 1; i += 2) {
            pane(t, at, !!k, i, 6.5, -1, 1, up(0.1), up(3.2), 0x2f5a3c);
            pane(t, at, !!k, i, 6.5, -1.2, 1.2, up(3.5), up(4.6), GLASS);
            [-4, 4].forEach(function (u) { pane(t, at, !!k, i, 6.5, u - 0.5, u + 0.5, up(4), up(5.1), GLASS); });
        }
        drum(t, x, z, 4.9, up(8.4), 4.8, up(9.6), 20, RED);
        drum(t, x, z, 4.5, up(8.6), 4.25, up(13), 20, BRICK);
        drum(t, x, z, 4.25, up(13), 4.1, up(16), 20, 0x23211f);
        drum(t, x, z, 4.1, up(16), 3.95, up(19), 20, BRICK);
        drum(t, x, z, 3.95, up(19), 4.8, up(19.6), 20, 0x8f8c84);
        drum(t, x, z, 4.8, up(19.6), 0, up(19.7), 20, 0x8f8c84);
        for (i = 0; i < 16; i++) { var a = i / 16 * 6.2832; t.box(x + Math.sin(a) * 4.7 * M, up(19.6), z + Math.cos(a) * 4.7 * M, 0.015, 1.1 * M, 0.015, a, 0x8f8c84); }
        drum(t, x, z, 4.72, up(20.6), 4.72, up(20.75), 20, 0x8f8c84);
        drum(t, x, z, 2.5, up(19.6), 2.5, up(21.2), 12, 0xaaa79c);
        drum(t, x, z, 2.3, up(21.2), 2.3, up(23.4), 12, 0x6c7f86);
        for (i = 0; i < 12; i++) { a = i / 12 * 6.2832; t.box(x + Math.sin(a) * 2.32 * M, up(21.2), z + Math.cos(a) * 2.32 * M, 0.025, 2.2 * M, 0.025, a, 0xaaa79c); }
        drum(t, x, z, 2.7, up(23.4), 1.9, up(24.4), 12, RED);
        drum(t, x, z, 1.9, up(24.4), 0.25, up(25.1), 12, RED);
        drum(t, x, z, 0.3, up(25.1), 0, up(26), 6, RED);
    };
    // Falu red boards under a dark roof, or a tiled one: a barn, a boathouse, a workshop.
    function barn(roof) {
        return function (t, q, y) {
            var L = q[2] / M, W = q[3] / M, at = frame(q[0], q[1], q[4]), g = under(y, at, L, W), i;
            if (!g) return;
            var foot = g.lo - 0.06, top = g.hi + Math.min(4.2, 1.9 + W * 0.13) * M;
            hall(t, at, L, W, foot, top, W * 0.3, 0.4, 0x7a2418, roof);
            for (i = -1; i <= 1; i += 2) {
                pane(t, at, true, i, L / 2, -W * 0.2, W * 0.2, foot, foot + Math.min(3, W * 0.36) * M, 0x4a1a12);
                if (L > 9) windows(t, at, i, W / 2, L, Math.round(L / 5), 0.9, g.hi + 1 * M, g.hi + 1.9 * M);
            }
        };
    }
    S.redDark = barn(0x2f3135);
    S.redTile = barn(0x9a4a30);
    S.redPale = barn(0x87948f);

    /* Mariestad's clubhouse, off a photograph across the pond at 18: grey boards
       under dark tiles, a white gable of glass over the terrace, a white wing
       beside it and the low white hall for the bags. +w looks at the eighteenth. */
    S.parkclub = function (t, q, y) {
        var yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, 40, 30), k;
        if (!g) return;
        var GREY = 0x565b5e, PALE = 0xd9d7cf, ROOF = 0x3a3c40, foot = g.lo - 0.1, floor = g.hi + 0.03, top = floor + 2.9 * M;
        // A wing across the ridge, from w0 to w1, with its gable at w1 (or w0).
        function wing(u, w0, w1, wide, rise, wall) {
            var c = at(u, (w0 + w1) / 2, 0), a = frame(c[0], c[2], yaw + Math.PI / 2);
            hall(t, a, w1 - w0, wide, foot, top + 0.01, rise, 0.6, wall, ROOF);
            return a;
        }
        hall(t, at, 42, 13, foot, top, 4.3, 0.7, GREY, ROOF);
        windows(t, at, -1, 6.5, 40, 9, 1.3, floor + 0.8 * M, floor + 2.2 * M);
        windows(t, at, 1, 6.5, 40, 12, 1.5, floor + 0.3 * M, floor + 2.3 * M);
        var mid = wing(3, 0, 10.5, 9, 4.1, PALE);
        var east = wing(-15, -16, 13, 9.5, 3.6, PALE), west = wing(13.5, -8, 22, 8.5, 3.4, GREY);
        wing(4, -10, 0, 9, 3.4, GREY);
        // The glass gable: three tall lights with a taller one over the door.
        [mid, east, west].forEach(function (a, i) {
            var end = [5.25, 14.5, 15][i];
            [-1, 1].forEach(function (side) {
                for (k = -1; k <= 1; k++) pane(t, a, true, side, end, k * 2.2 - 0.95, k * 2.2 + 0.95, floor + 0.1 * M, floor + (i ? 2.2 : 2.7 + (k ? 0 : 1.6)) * M, GLASS);
            });
        });
        // The low hall, its roof falling away from the wing.
        var L = 20, a = 17.8, b = 30.5, lo = floor + 2.4 * M, hi = floor + 3.5 * M;
        [[7, 27]].forEach(function (w) {
            t.quad(at(b, w[0], foot), at(b, w[1], foot), at(b, w[1], lo), at(b, w[0], lo), PALE);
            [0, 1].forEach(function (e) { t.quad(at(a, w[e], foot), at(b, w[e], foot), at(b, w[e], lo), at(a, w[e], hi), PALE); });
            t.quad(at(a, w[0], foot), at(a, w[1], foot), at(a, w[1], hi), at(a, w[0], hi), PALE);
            t.quad(at(a - 0.2, w[0] - 0.4, hi + 0.02), at(b + 0.5, w[0] - 0.4, lo + 0.01), at(b + 0.5, w[1] + 0.4, lo + 0.01), at(a - 0.2, w[1] + 0.4, hi + 0.02), 0x33363a);
            pane(t, frame(at(0, 0, 0)[0], at(0, 0, 0)[2], yaw), false, 1, w[0] + L, 22, 24.4, foot, floor + 2 * M, 0x454b50);
        });
        box(t, at, yaw, 12, 1.5, top + 0.35, 1.5, 2.6, 1.5, 0x26282a);
        terrace(t, at, yaw, y, -0.5, 14.5, 17, 11, floor, 9);
        for (k = -1; k <= 1; k++) { var c = at(k * 5 - 0.5, 14.5, 0); parasol(t, c[0], c[2], floor, 0x3a3c40); }
    };
    // A camping hut: dark boards, a felt roof.
    S.cabin = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, at = frame(q[0], q[1], q[4]), g = under(y, at, L, W);
        if (!g) return;
        hall(t, at, L, W, g.lo - 0.05, g.hi + 2.1 * M, 1, 0.4, 0x6a5b48, 0x5b5f62);
        pane(t, at, true, -1, L / 2, -0.5, 0.5, g.hi, g.hi + 1.9 * M, WHITE);
        pane(t, at, true, 1, L / 2, -0.6, 0.6, g.hi + 0.9 * M, g.hi + 1.8 * M, GLASS);
    };
    // Dark bays by a range, open to the balls (+w): Mariestad's.
    S.darkBays = function (t, q, y) { S.bays(t, q, y, 0x3a3733, 0x2f3236); };

    // A dark hut with a low roof.
    S.shed = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, at = frame(q[0], q[1], q[4]), g = under(y, at, L, W);
        if (g) hall(t, at, L, W, g.lo - 0.05, g.hi + 2.1 * M, 1.3, 0.35, 0x2c2a27, 0x232527);
    };

    // A white hut with a flat roof and a dark door.
    S.booth = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, at = frame(q[0], q[1], q[4]), g = under(y, at, L, W);
        if (!g) return;
        box(t, at, q[4], 0, 0, g.lo - 0.05, W, (g.hi - g.lo + 0.05) / M + 2.3, L, 0xe6e4da);
        box(t, at, q[4], 0, 0, g.hi + 2.3 * M, W + 0.4, 0.14, L + 0.4, 0xf0eee6);
        pane(t, at, false, 1, W / 2, -0.45, 0.45, g.hi, g.hi + 2 * M, 0x3d4a40);
    };

    /* A kiosk by a path (Tyresö 7): the red hut, and on +w its hatch propped
       open over a counter, a menu board, and a table with benches in front. */
    S.hatch = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), i, half = W / 2 + 0.02;
        if (!g) return;
        var foot = g.lo - 0.05, up = function (m) { return g.hi + m * M; };
        hall(t, at, L, W, foot, up(2.4), 1.2, 0.5, 0x7a2418, 0x2b2d30);
        for (i = -1; i <= 1; i += 2) box(t, at, yaw, i * L / 2, W / 2, foot, 0.18, (up(2.4) - foot) / M, 0.18, WHITE);
        pane(t, at, false, 1, half, -1.5, 0.9, up(0.95), up(2.05), 0x191512);
        box(t, at, yaw, -0.3, half + 0.18, up(0.9), 0.45, 0.06, 2.7, WHITE);
        // `u` and `w` of the flap's hinge and of its lifted edge.
        t.quad(at(-1.6, half + 0.04, up(2.12)), at(1, half + 0.04, up(2.12)), at(1, half + 1.05, up(2.4)), at(-1.6, half + 1.05, up(2.4)), WHITE);
        pane(t, at, false, 1, half, 1.35, 2.05, up(0.9), up(1.9), 0x20342a);
        pane(t, at, true, 1, L / 2, -0.45, 0.45, foot, up(2), WHITE);
        var n = at(-0.6, W / 2 + 3.2, 0);
        S.picnic(t, n[0], n[2], yaw, y);
    };
    // A table with a bench on either side.
    S.picnic = function (t, x, z, yaw, y) {
        var h = y(x, z), at = frame(x, z, yaw), i;
        if (h === null) return;
        box(t, at, yaw, 0, 0, h + 0.7 * M, 0.8, 0.06, 1.8, 0x7d5f3e);
        for (i = -1; i <= 1; i += 2) {
            box(t, at, yaw, 0, i * 0.75, h + 0.42 * M, 0.28, 0.05, 1.8, 0x7d5f3e);
            box(t, at, yaw, i * 0.6, 0, h, 0.08, 0.7, 0.08, 0x5b4530);
            box(t, at, yaw, i * 0.6, 0, h + 0.36 * M, 1.6, 0.06, 0.08, 0x5b4530);
        }
    };

    // A small red hut: white corners, dark roof.
    S.hut = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, at = frame(q[0], q[1], q[4]), g = under(y, at, L, W), i, k;
        if (!g) return;
        var foot = g.lo - 0.05, top = g.hi + 2.2 * M;
        hall(t, at, L, W, foot, top, 1.2, 0.35, 0x7a2418, 0x3b434c);
        for (i = -1; i <= 1; i += 2) for (k = -1; k <= 1; k += 2) box(t, at, q[4], i * L / 2, k * W / 2, foot, 0.2, (top - foot) / M, 0.2, WHITE);
        pane(t, at, false, 1, W / 2 + 0.03, -0.5, 0.5, foot, g.hi + 2 * M, WHITE);
    };

    /* Bare granite standing out of a slope: a low dome the ice left, smooth on
       top, steep on one side, dark where water runs and mossy round the foot. */
    S.rock = function (t, x, z, yaw, y, R) {
        var g = y(x, z), n = 26, m = 9, i, k, P = [], hgt = R * 0.62, from = t.p.length / 3;
        if (g === null) return;
        function pt(i, k) {
            var a = i % n / n * 6.2832, r = Math.sin(k / m * 1.5708), px, pz, gy;
            var wob = 1 + 0.16 * Math.sin(a * 2 + x) + 0.09 * Math.sin(a * 5 + z), stretch = 1 + 0.35 * Math.cos(a - yaw) * Math.cos(a - yaw);
            px = x + Math.sin(a) * r * R * wob * stretch; pz = z + Math.cos(a) * r * R * wob * stretch;
            gy = y(px, pz);
            // Steps and hollows across the whole dome, not a jitter per corner.
            var lump = k < m ? R * 0.07 * (Math.sin(px * 3.1 + pz * 1.7) + Math.sin(pz * 4.3 - px * 1.3)) * r : -0.12;
            return [px, (gy === null ? g : gy * (0.35 + 0.65 * r) + g * 0.65 * (1 - r)) + hgt * Math.pow(Math.max(0, Math.cos(k / m * 1.5708)), 0.6) + lump, pz];
        }
        for (k = 0; k <= m; k++) for (i = 0; i < n; i++) P.push(pt(i, k));
        for (k = 0; k < m; k++) for (i = 0; i < n; i++) {
            var a = P[k * n + i], b = P[k * n + (i + 1) % n], c = P[(k + 1) * n + (i + 1) % n], d = P[(k + 1) * n + i];
            var u = 0.5 + 0.25 * Math.sin(a[0] * 5.3 + a[2] * 2.1) + 0.25 * Math.sin(a[2] * 6.7 - a[0] * 3.4), damp = hash(i + z, x);
            var hex = u + k / m * 0.9 > 1.15 ? 0x3c4724 : damp < 0.16 && k > 2 ? 0x2f2f2d : u < 0.35 ? 0x3d3d3a : u < 0.7 ? 0x4e4d49 : 0x5d5b55;
            t.tri(a, d, c, hex);
            if (k) t.tri(a, c, b, hex);
        }
        t.soft.push([from, t.p.length / 3]);
    };

    /* ── single things: [kind, x, z, yaw], yaw being the way it faces ─────── */

    /* The lookout by the range: raw timber, a platform two flights up with
       slatted sides, the flights zigzagging behind each other. */
    S.stairs = function (t, x, z, yaw, y) {
        var at = frame(x, z, yaw), g = y(x, z), k, i, RAW = [0xb99f70, 0xc4ab7c, 0xae9465], H = 4.6;
        if (g === null) return;
        function post(u, w, h, thick) { box(t, at, yaw, u, w, g - 0.05, thick || 0.16, h + 0.27, thick || 0.16, RAW[1]); }
        // The platform and its rail.
        [[-1.4, -1.3], [1.4, -1.3], [1.4, 1.3], [-1.4, 1.3]].forEach(function (c) { post(c[0], c[1], H + 1.05); });
        box(t, at, yaw, 0, 0, g + H * M - 0.03, 2.8, 0.18, 3, RAW[0]);
        for (i = -1; i <= 1; i += 2) {
            box(t, at, yaw, i * 1.4, 0, g + (H + 1) * M, 2.8, 0.1, 0.12, RAW[1]);
            box(t, at, yaw, 0, i * 1.3, g + (H + 1) * M, 0.12, 0.1, 2.9, RAW[1]);
            for (k = -5; k <= 5; k++) {
                box(t, at, yaw, i * 1.4, k * 0.25, g + H * M, 0.11, 0.98, 0.03, RAW[(k + 6) % 3]);
                if (i > 0 || k > 1) box(t, at, yaw, k * 0.27, i * 1.3, g + H * M, 0.03, 0.98, 0.11, RAW[(k + 7) % 3]);
            }
            // Slats closing the lower half on two sides, and a brace.
            for (k = -5; k <= 5; k++) box(t, at, yaw, k * 0.27, i * 1.34, g, 0.03, i > 0 ? 2.4 : 4.4, 0.13, RAW[(k + 8) % 3]);
        }
        // Two flights: up along +u at the side, back over them to the top.
        flight(1.5 + 2.9, -2, 0, -1, 2.3); flight(-1.4 - 0.2, -2, 2.3, 1, 2.3);
        box(t, at, yaw, -2.2, -2, g + 2.2 * M, 1.2, 0.12, 1.4, RAW[0]);
        post(-2.8, -2.5, 3.3, 0.12); post(-2.8, -1.4, 3.3, 0.12); post(1.5, -2.5, H + 1, 0.12); post(1.5, -1.4, H + 1, 0.12);
        box(t, at, yaw, 2, -1.9, g + H * M - 0.03, 1.4, 0.16, 1.2, RAW[0]);
        function flight(u0, w, up, way, rise) {
            var n = 12, run = 0.29;
            for (var s = 0; s < n; s++) {
                var u = u0 + way * s * run, h = up + rise * (s + 1) / n;
                box(t, at, yaw, u, w, g + h * M, 1.05, 0.05, 0.3, RAW[s % 3]);
                for (var e = -1; e <= 1; e += 2) box(t, at, yaw, u, w + e * 0.52, g + (h - 0.35) * M, 0.05, 1.4, 0.09, RAW[(s + 1) % 3]);
            }
        }
    };
    /* Vesterby's hole sign: a rough slab of granite on end with a navy board on
       the face, and the hole's number in white, drawn in strokes. */
    var STROKES = [[[0, 0, 1, 0], [0, 0, 0, 2], [1, 0, 1, 2], [0, 2, 1, 2]], [[0.5, 0, 0.5, 2]], [[0, 2, 1, 2], [1, 1, 1, 2], [0, 1, 1, 1], [0, 0, 0, 1], [0, 0, 1, 0]],
        [[0, 2, 1, 2], [1, 0, 1, 2], [0, 1, 1, 1], [0, 0, 1, 0]], [[0, 1, 0, 2], [0, 1, 1, 1], [1, 0, 1, 2]], [[0, 2, 1, 2], [0, 1, 0, 2], [0, 1, 1, 1], [1, 0, 1, 1], [0, 0, 1, 0]],
        [[0, 2, 1, 2], [0, 0, 0, 2], [0, 1, 1, 1], [1, 0, 1, 1], [0, 0, 1, 0]], [[0, 2, 1, 2], [1, 0, 1, 2]], [[0, 0, 1, 0], [0, 1, 1, 1], [0, 2, 1, 2], [0, 0, 0, 2], [1, 0, 1, 2]],
        [[0, 0, 1, 0], [0, 1, 1, 1], [0, 2, 1, 2], [0, 1, 0, 2], [1, 0, 1, 2]]];
    S.hallsten = function (t, x, z, yaw, y, n) {
        var g = y(x, z), at = frame(x, z, yaw), s = String(n);
        if (g === null) return;
        box(t, at, yaw, 0, 0, g - 0.05, 0.62, 1.5 + 0.05 / M, 0.26, 0x77746c);
        box(t, at, yaw, -0.02, 0.03, g + 1.5 * M, 0.44, 0.07, 0.2, 0x817e75);
        box(t, at, yaw, 0.14, 0, g + 0.5 * M, 0.46, 0.85, 0.03, 0x1b2c4e);
        // Read from in front, where left is -w.
        for (var i = 0; i < s.length; i++) STROKES[+s[i]].forEach(function (q) {
            var w = i * 0.18 - (s.length - 1) * 0.09 - 0.055, a = w + Math.min(q[0], q[2]) * 0.11, b = w + Math.max(q[0], q[2]) * 0.11;
            var lo = 0.92 + Math.min(q[1], q[3]) * 0.13, hi = 0.92 + Math.max(q[1], q[3]) * 0.13;
            box(t, at, yaw, 0.158, (a + b) / 2, g + (lo - 0.015) * M, b - a + 0.03, hi - lo + 0.03, 0.01, WHITE);
        });
    };

    /* Sönnertorp's hole sign: a lichened boulder on end by each tee, with an oval
       green plate on the face that says the hole. `t` takes the stone's grain. */
    S.teeStone = function (t, plate, x, z, yaw, y, n) {
        var g = y(x, z), at = frame(x, z, yaw), N = 14, R = 8, rows = [], i, j, s = String(n);
        if (g === null) return;
        for (j = 0; j <= R; j++) {
            // Broad at the foot, square in the shoulder, and no two alike.
            var v = j / R, half = 0.4 * Math.pow(1 - Math.pow(v, 5), 0.5) * (1 - 0.1 * v), row = [];
            for (i = 0; i <= N; i++) {
                var a = i % N / N * 6.2832, c = Math.cos(a), e = Math.sin(a), r = 0.92 + 0.16 * hash(i % N + n * 17, j + n * 5);
                var sq = Math.pow(Math.pow(Math.abs(c), 3) + Math.pow(Math.abs(e), 3), -1 / 3);
                // The face is flat, where the plate is let in.
                row.push(at(half * 0.62 * sq * c * (c > 0.5 ? 1 : r), half * sq * e * r, g - 0.03 + v * 1.12 * M));
            }
            rows.push(row);
        }
        for (j = 0; j < R; j++) for (i = 0; i < N; i++) {
            t.quad(rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i], [0x8b8379, 0x7f786e, 0x959080, 0x868a72][Math.floor(hash(i + n, j * 3 + n) * 4)], 0.8 + 0.25 * j / R);
        }
        function oval(u, w, h, hex) {
            for (var k = 0; k < 20; k++) {
                var a = k / 20 * 6.2832, b = (k + 1) / 20 * 6.2832, mid = g + 0.56 * M;
                plate.tri(at(u, 0, mid), at(u, Math.sin(a) * w, mid + Math.cos(a) * h * M), at(u, Math.sin(b) * w, mid + Math.cos(b) * h * M), hex);
            }
        }
        oval(0.275, 0.21, 0.29, 0xc9cbb4);
        oval(0.281, 0.195, 0.275, 0x1d5b3a);
        // Read from in front, where left is -w.
        for (i = 0; i < s.length; i++) STROKES[+s[i]].forEach(function (q) {
            var w = i * 0.1 - (s.length - 1) * 0.05 - 0.03, a = w + Math.min(q[0], q[2]) * 0.06, b = w + Math.max(q[0], q[2]) * 0.06;
            var lo = 0.6 + Math.min(q[1], q[3]) * 0.065, hi = 0.6 + Math.max(q[1], q[3]) * 0.065;
            box(plate, at, yaw, 0.284, (a + b) / 2, g + (lo - 0.008) * M, b - a + 0.018, hi - lo + 0.018, 0.006, WHITE);
        });
        for (i = 0; i < 3; i++) box(plate, at, yaw, 0.284, 0, g + (0.52 - i * 0.075) * M, 0.17 - 0.03 * i, 0.025, 0.006, 0xc9cbb4);
    };

    // A transformer's kiosk: a pale box under a flat lid.
    S.substation = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, at = frame(q[0], q[1], q[4]), g = under(y, at, L, W);
        if (!g) return;
        box(t, at, q[4], 0, 0, g.lo - 0.05, W, (g.hi - g.lo + 0.05) / M + 1.9, L, 0xc2c4bc);
        box(t, at, q[4], 0, 0, g.hi + 1.9 * M, W + 0.3, 0.14, L + 0.3, 0x8d9294);
        box(t, at, q[4], 0, W / 2, g.hi, 0.05, 1.7, L * 0.5, 0x6f7a78);
    };
    /* Sönnertorp's range shelter: a pale vault of sheets on thin dark green
       steel, seven bays of it, glazed behind and open to the range. */
    S.vault = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, yaw = q[4], at = frame(q[0], q[1], yaw), g = under(y, at, L, W), n = Math.round(L / 2.2), k, i, STEEL = 0x24433a;
        if (!g) return;
        var f = g.hi + 0.015, top = f + 2.3 * M;
        box(t, at, yaw, 0, 0, g.lo - 0.08, W, (f - g.lo + 0.08) / M, L, 0x83837c);
        function arch(i, up) { var a = i / 6 * Math.PI; return [-Math.cos(a) * (W / 2 + 0.25), top + (Math.sin(a) * 0.95 + up) * M]; }
        for (k = 0; k < n; k++) {
            var a = -L / 2 + L * k / n, b = a + L / n;
            for (i = 0; i < 6; i++) {
                var p = arch(i, 0), r = arch(i + 1, 0);
                t.quad(at(a + 0.05, p[0], p[1]), at(b - 0.05, p[0], p[1]), at(b - 0.05, r[0], r[1]), at(a + 0.05, r[0], r[1]), k % 2 ? 0xd3dbdc : 0xc6d0d2);
            }
            t.pane(at(a + 0.08, -W / 2, f + 0.15 * M), at(b - 0.08, -W / 2, f + 0.15 * M), at(b - 0.08, -W / 2, top - 0.1 * M), at(a + 0.08, -W / 2, top - 0.1 * M), 0x9fb0b2, true);
            box(t, at, yaw, (a + b) / 2, W * 0.12, f, 1.6, 0.05, 1.6, 0x2f5a37);
        }
        for (k = 0; k <= n; k++) {
            var u = -L / 2 + L * k / n;
            for (i = -1; i <= 1; i += 2) box(t, at, yaw, u, i * W / 2, f, 0.09, 2.3, 0.09, STEEL);
            for (i = 0; i < 6; i++) {
                var c = arch(i, 0.03), d = arch(i + 1, 0.03);
                t.quad(at(u - 0.06, c[0], c[1]), at(u + 0.06, c[0], c[1]), at(u + 0.06, d[0], d[1]), at(u - 0.06, d[0], d[1]), STEEL);
            }
        }
        for (i = -1; i <= 1; i += 2) box(t, at, yaw, 0, i * W / 2, top - 0.12 * M, 0.08, 0.14, L, STEEL);
    };

    /* Long low things, laid along the way they face: `len` metres of them. */
    // A brick wall with a tiled top and a pier every so often.
    S.wall = function (t, x, z, yaw, y, len) {
        var at = frame(x, z, yaw), n = Math.ceil(len / 3.5), k, a, b, ga, gb, H = 1.25 * M;
        for (k = 0; k < n; k++) {
            a = at(-len / 2 + k * len / n, 0, 0); b = at(-len / 2 + (k + 1) * len / n, 0, 0); ga = y(a[0], a[2]); gb = y(b[0], b[2]);
            if (ga === null || gb === null) continue;
            var p = at(-len / 2 + (k + 0.5) * len / n, 0, 0), lo = Math.min(ga, gb), h = Math.max(ga, gb) - lo + H;
            t.box(p[0], lo - 0.05, p[2], 0.45 * M, h + 0.05, len / n * M, yaw, 0x8a5a45);
            t.box(p[0], lo + h, p[2], 0.8 * M, 0.02, len / n * M, yaw, 0x6d4433);
            if (k % 6 === 0) t.box(a[0], ga - 0.05, a[2], 0.9 * M, h + 0.13, 0.9 * M, yaw, 0x7d4f3c);
        }
    };
    // Mats side by side to hit from, with a low board between each.
    S.mats = function (t, x, z, yaw, y, len) {
        var at = frame(x, z, yaw), n = Math.round(len / 3.2), k, p, g;
        for (k = 0; k < n; k++) {
            p = at(-len / 2 + (k + 0.5) * len / n, 0, 0); g = y(p[0], p[2]);
            if (g === null) continue;
            t.box(p[0], g - 0.05, p[2], 5 * M, 0.085, (len / n - 0.1) * M, yaw, 0x2f5a37);
            p = at(-len / 2 + k * len / n, -0.6, 0);
            t.box(p[0], g, p[2], 3 * M, 0.45 * M, 0.08 * M, yaw, 0x4d463a);
        }
    };
    // Solar panels in a row, leaning back on their legs, the glass towards +w.
    S.solar = function (t, x, z, yaw, y, len) {
        var at = frame(x, z, yaw), a = at(-len / 2, 0, 0), b = at(len / 2, 0, 0), ga = y(a[0], a[2]), gb = y(b[0], b[2]), k, n = Math.round(len / 1.1);
        if (ga === null || gb === null) return;
        function pt(k, w, up) { return at(-len / 2 + k * len, w, ga + (gb - ga) * k + up * M); }
        t.quad(pt(0, 1.8, 0.7), pt(1, 1.8, 0.7), pt(1, -1.8, 2.5), pt(0, -1.8, 2.5), 0x1d2c4d);
        t.quad(pt(0, 1.8, 0.64), pt(0, -1.8, 2.44), pt(1, -1.8, 2.44), pt(1, 1.8, 0.64), 0x70747a);
        for (k = 0; k <= n; k++) t.quad(pt(k / n - 0.002, 1.8, 0.72), pt(k / n + 0.002, 1.8, 0.72), pt(k / n + 0.002, -1.8, 2.52), pt(k / n - 0.002, -1.8, 2.52), 0xa9b2bb);
        t.quad(pt(0, 0.04, 1.62), pt(1, 0.04, 1.62), pt(1, -0.04, 1.67), pt(0, -0.04, 1.67), 0xa9b2bb);
        for (k = 0; k <= 4; k++) [[1.5, 0.8], [-1.5, 2.3]].forEach(function (l) { var p = pt(k / 4, l[0], 0); t.box(p[0], p[1] - 0.05, p[2], 0.014, l[1] * M + 0.05, 0.014, yaw, 0x70747a); });
    };
    // A padel or tennis court in its cage.
    S.court = function (t, x, z, yaw, y, len) {
        var W = len / 2, at = frame(x, z, yaw), g = under(y, at, len, W), i, k;
        if (!g) return;
        var f = g.hi + 0.02, p = at(0, 0, 0), POST = 0x2c3a35;
        t.box(p[0], g.lo - 0.1, p[2], W * M, f - g.lo + 0.1, len * M, yaw, 0x2f6a4d);
        [[0, W - 0.6, 0.06], [-len * 0.35, W - 0.6, 0.06], [len * 0.35, W - 0.6, 0.06], [0, 0.06, len * 0.7]].forEach(function (l) { box(t, at, yaw, l[0], 0, f, l[1], 0.02, l[2], 0xd8d8d0); });
        box(t, at, yaw, 0, 0, f, W, 0.9, 0.04, 0x3a4244);
        for (k = 0; k <= 6; k++) for (i = -1; i <= 1; i += 2) box(t, at, yaw, -len / 2 + k * len / 6, i * W / 2, f, 0.07, 3, 0.07, POST);
        for (i = -1; i <= 1; i += 2) { [1.5, 3].forEach(function (h) { box(t, at, yaw, 0, i * W / 2, f + h * M, 0.05, 0.06, len, POST); box(t, at, yaw, i * len / 2, 0, f + h * M, W, 0.06, 0.05, POST); }); }
    };
    S.bench = function (t, x, z, yaw, y) {
        var at = frame(x, z, yaw), g = y(x, z), i;
        if (g === null) return;
        for (i = -1; i <= 1; i += 2) box(t, at, yaw, 0, i * 0.7, g, 0.06, 0.45, 0.5, 0x25262a);
        box(t, at, yaw, 0.05, 0, g + 0.44 * M, 1.6, 0.05, 0.45, 0x5b4a36);
        box(t, at, yaw, -0.22, 0, g + 0.55 * M, 1.6, 0.38, 0.05, 0x5b4a36);
    };
    // Landeryd's bench by the tee: on a slab of concrete, a bin beside it.
    S.slabbench = function (t, x, z, yaw, y) {
        var at = frame(x, z, yaw), g = under(y, at, 1.8, 4.6), f;
        if (!g) return;
        f = g.hi + 0.03;
        box(t, at, yaw, 0, 0, g.lo - 0.05, 4.6, (f - g.lo + 0.05) / M, 1.8, 0xa3a39c);
        S.bench(t, at(-0.3, 0.4, 0)[0], at(-0.3, 0.4, 0)[2], yaw, function () { return f; });
        box(t, at, yaw, -0.3, -1.6, f, 0.45, 0.85, 0.45, 0x2f3b33);
    };
    // An open summerhouse, `len` metres across: posts, a low boarded side and a pointed roof.
    S.gazebo = function (t, x, z, yaw, y, len) {
        var at = frame(x, z, yaw), R = (len || 4) / 2, g = under(y, at, R * 1.5, R * 1.5), n = 8, i;
        if (!g) return;
        var f = g.hi + 0.02, e = f + 2.2 * M;
        drum(t, x, z, R * 0.9, g.lo - 0.05, R * 0.9, f, n, 0x6b655a);
        drum(t, x, z, R * 0.9, f, 0, f, n, 0x7d7362);
        for (i = 0; i < n; i++) {
            var a = i / n * 6.2832, b = (i + 1) / n * 6.2832, r = R * 0.86 * M, d = 0.014;
            t.box(x + Math.sin(a) * r, f, z + Math.cos(a) * r, 0.1 * M, e - f, 0.1 * M, a, 0x3f3a33);
            if (!i) continue;       // the way in
            var A = [x + Math.sin(a) * r, 0, z + Math.cos(a) * r], B = [x + Math.sin(b) * r, 0, z + Math.cos(b) * r];
            t.quad([A[0], f, A[2]], [B[0], f, B[2]], [B[0], f + 0.85 * M, B[2]], [A[0], f + 0.85 * M, A[2]], 0x544c41);
        }
        for (i = 0; i < n; i++) {
            var q = i / n * 6.2832, w = (i + 1) / n * 6.2832, k = R * 1.12 * M;
            t.tri([x + Math.sin(q) * k, e, z + Math.cos(q) * k], [x + Math.sin(w) * k, e, z + Math.cos(w) * k], [x, e + R * 0.75 * M, z], i % 2 ? 0x34363a : 0x2d2f33);
        }
    };
    // A net to stop a pulled ball, `len` metres of it on posts.
    S.net = function (t, x, z, yaw, y, len) {
        var at = frame(x, z, yaw), n = Math.round(len / 4), H = 3.6 * M, i, k, D = 0.0022;
        function foot(u) { var p = at(u, 0, 0); return y(p[0], p[2]); }
        for (i = 0; i <= n; i++) { var g = foot(-len / 2 + i * len / n); if (g !== null) box(t, at, yaw, -len / 2 + i * len / n, 0, g - 0.03, 0.09, 3.7 + 0.03 / M, 0.09, 0x2f4a3a); }
        for (i = 0; i < n; i++) {
            var a = -len / 2 + i * len / n, b = a + len / n, ga = foot(a), gb = foot(b);
            if (ga === null || gb === null) continue;
            for (k = 0; k <= 12; k++) { var h = 0.02 + k / 12 * H; t.quad(at(a, 0, ga + h - D), at(b, 0, gb + h - D), at(b, 0, gb + h + D), at(a, 0, ga + h + D), 0x24352b); }
            for (k = 1; k < 13; k++) { var u = a + (b - a) * k / 13, v = ga + (gb - ga) * k / 13, d = D / M; t.quad(at(u - d, 0, v), at(u + d, 0, v), at(u + d, 0, v + H), at(u - d, 0, v + H), 0x24352b); }
        }
    };
    // A notice board under a little tiled roof.
    S.notice = function (t, x, z, yaw, y, len) {
        var at = frame(x, z, yaw), g = y(x, z), i, L = len - 1;
        if (g === null) return;
        for (i = -1; i <= 1; i++) box(t, at, yaw, i * L / 2, 0, g - 0.05, 0.14, 2.3 + 0.05 / M, 0.14, 0x5b1d14);
        box(t, at, yaw, 0, 0, g + 0.8 * M, 0.08, 1.2, L, 0xe2dfd4);
        for (i = -1; i <= 1; i += 2) t.quad(at(-len / 2, i * 0.8, g + 2.15 * M), at(len / 2, i * 0.8, g + 2.15 * M), at(len / 2, 0, g + 2.65 * M), at(-len / 2, 0, g + 2.65 * M), 0xa2512f);
    };
    // Posts every `gap` metres of a run and what hangs on them: [height, how tall, how deep, colour].
    function railed(t, x, z, yaw, y, len, gap, post, rails) {
        var at = frame(x, z, yaw), n = Math.max(1, Math.round(len / gap)), i;
        function foot(u) { var p = at(u, 0, 0); return y(p[0], p[2]); }
        for (i = 0; i <= n; i++) {
            var a = -len / 2 + i * len / n, b = a + len / n, ga = foot(a), gb = i < n ? foot(b) : null;
            if (ga === null) continue;
            if (i < n || post[3]) box(t, at, yaw, a, post[4] || 0, ga - 0.03, post[0], post[1] + 0.03 / M, post[0], post[2]);
            if (gb === null) continue;
            rails.forEach(function (r) {
                var lo = r[0] * M, hi = (r[0] + r[1]) * M, w = r[2] / 2, k;
                for (k = -1; k <= 1; k += 2) t.quad(at(a, k * w, ga + lo), at(b, k * w, gb + lo), at(b, k * w, gb + hi), at(a, k * w, ga + hi), r[3]);
                t.quad(at(a, -w, ga + hi), at(b, -w, gb + hi), at(b, w, gb + hi), at(a, w, ga + hi), r[3]);
            });
        }
    }
    // Round a horse paddock: weathered posts and three boards.
    S.paddock = function (t, x, z, yaw, y, len) {
        railed(t, x, z, yaw, y, len, 2.8, [0.13, 1.4, 0x6f6759, 1], [[0.35, 0.13, 0.04, 0x857c6b], [0.75, 0.13, 0.04, 0x8d8473], [1.15, 0.13, 0.04, 0x958c7a]]);
    };
    // A steel guard rail beside a road.
    S.guard = function (t, x, z, yaw, y, len) {
        railed(t, x, z, yaw, y, len, 4, [0.1, 0.72, 0x8b9094, 1, 0.09], [[0.42, 0.14, 0.05, 0xa7adb1], [0.56, 0.05, 0.02, 0x7d8387], [0.61, 0.14, 0.05, 0xb2b8bc]]);
    };
    // A garden's fence of upright boards.
    S.plank = function (t, x, z, yaw, y, len) {
        railed(t, x, z, yaw, y, len, 2, [0.12, 1.85, 0x54402f, 1], [[0.05, 1.7, 0.05, 0x6d523b]]);
    };
    // A horse grazing, seen from a fairway away.
    S.horse = function (t, x, z, yaw, y) {
        var g = y(x, z), at = frame(x, z, yaw), HEX = [0x3a261a, 0x1f1a17, 0x5b3520][Math.floor(hash(x, z) * 3)], i, k;
        if (g === null) return;
        function limb(p, q, a, b, hex) {        // tapering, from p to q in [u, up], a and b wide
            var P = [], Q = [], d = [q[0] - p[0], q[1] - p[1]], L = Math.hypot(d[0], d[1]), nx = -d[1] / L, ny = d[0] / L;
            for (k = 0; k < 6; k++) {
                var s = Math.sin(k / 6 * 6.2832), c = Math.cos(k / 6 * 6.2832);
                P.push(at(p[0] + nx * s * a, (p[2] || 0) + c * a * 0.8, g + (p[1] + ny * s * a) * M));
                Q.push(at(q[0] + nx * s * b, (q[2] || 0) + c * b * 0.8, g + (q[1] + ny * s * b) * M));
            }
            for (k = 0; k < 6; k++) t.quad(P[k], P[(k + 1) % 6], Q[(k + 1) % 6], Q[k], hex);
        }
        limb([-0.98, 1.2], [-0.82, 1.2], 0.12, 0.3, HEX);
        limb([-0.82, 1.2], [-0.45, 1.19], 0.3, 0.33, HEX);
        limb([-0.45, 1.19], [0.25, 1.15], 0.33, 0.31, HEX);
        limb([0.25, 1.15], [0.68, 1.2], 0.31, 0.24, HEX);
        limb([0.55, 1.3], [0.98, 0.95], 0.23, 0.15, HEX);
        limb([0.98, 0.95], [1.3, 0.5], 0.15, 0.11, HEX);
        limb([1.24, 0.56], [1.36, 0.36], 0.13, 0.12, HEX);
        limb([1.36, 0.36], [1.42, 0.04], 0.12, 0.06, HEX);
        limb([0.6, 1.5], [1.02, 1.07], 0.05, 0.06, 0x14110f);
        limb([1.02, 1.07], [1.32, 0.62], 0.06, 0.03, 0x14110f);
        limb([-0.96, 1.32], [-1.1, 0.55], 0.08, 0.05, 0x14110f);
        for (i = -1; i <= 1; i += 2) {
            limb([-0.7, 1.1, i * 0.15], [-0.84, 0.52, i * 0.16], 0.19, 0.07, HEX);
            limb([-0.84, 0.52, i * 0.16], [-0.78 + i * 0.06, 0, i * 0.16], 0.07, 0.05, HEX);
            limb([0.52, 1.05, i * 0.14], [0.52 + i * 0.07, 0.5, i * 0.15], 0.13, 0.065, HEX);
            limb([0.52 + i * 0.07, 0.5, i * 0.15], [0.5 + i * 0.13, 0, i * 0.15], 0.065, 0.05, HEX);
        }
    };
    // A mini golf course: felt lanes with a round end, in pale kerbs, side by side over `len` metres.
    S.minigolf = function (t, x, z, yaw, y, len) {
        var at = frame(x, z, yaw), n = Math.round(len / 2.4), i;
        for (i = 0; i < n; i++) {
            var u = -len / 2 + (i + 0.5) * len / n, L = 6.5 + hash(i, x) * 1.5, p = at(u, 0, 0), a = at(u, L / 2, 0), b = at(u, -L / 2, 0), c = y(p[0], p[2]), ga = y(a[0], a[2]), gb = y(b[0], b[2]);
            if (c === null || ga === null || gb === null) continue;
            var f = Math.max(c, ga, gb) + 0.02, lo = Math.min(c, ga, gb) - 0.03, e = at(u, (i % 2 ? 1 : -1) * L / 2, 0);
            box(t, at, yaw, u, 0, lo, L + 0.16, (f - lo) / M + 0.08, 1.05, 0xb9b8b0);
            box(t, at, yaw, u, 0, f, L, 0.1, 0.9, 0x3f7a5a);
            drum(t, e[0], e[2], 0.9, lo, 0.9, f + 0.08 * M, 10, 0xb9b8b0);
            drum(t, e[0], e[2], 0.8, f + 0.1 * M, 0, f + 0.1 * M, 10, 0x3f7a5a);
            if (i % 3 === 1) box(t, at, yaw, u, 0.4, f + 0.1 * M, 0.3, 0.3, 0.9, 0xa8422f);
        }
    };
    // A clipped hedge, `len` metres long: flat on top, darker towards the foot, leaf by patch of leaf.
    S.hedge = function (t, x, z, yaw, y, len) {
        var at = frame(x, z, yaw), n = Math.max(1, Math.round(len / 0.55)), i, k, P = [];
        // Across it, [w, height, share of light].
        var RING = [[-0.72, 0, 0.62], [-0.68, 0.75, 0.8], [-0.62, 1.62, 0.95], [-0.2, 1.74, 1.18], [0.3, 1.72, 1.22], [0.62, 1.6, 0.95], [0.68, 0.75, 0.8], [0.72, 0, 0.62]];
        for (i = 0; i <= n; i++) {
            var u = -len / 2 + i * len / n, c = at(u, 0, 0), g = y(c[0], c[2]);
            P.push(g === null ? null : RING.map(function (r, a) {
                var j = hash(c[0] + a * 1.7, c[2]) - 0.5, e = hash(c[2] + a, c[0]) - 0.5, inner = i && i < n ? 1 : 0;
                return at(u + (r[1] ? j * 0.3 * inner : 0), r[0] + e * 0.1, g + (r[1] ? r[1] + j * 0.1 : -0.1) * M);
            }));
        }
        for (i = 0; i < n; i++) {
            if (!P[i] || !P[i + 1]) continue;
            for (k = 0; k < 7; k++) t.quad(P[i][k], P[i + 1][k], P[i + 1][k + 1], P[i][k + 1], 0x3f5727, (RING[k][2] + RING[k + 1][2]) / 2 * (0.86 + hash(i + x, k + z) * 0.28));
        }
        [P[0], P[n]].forEach(function (e) { if (e) for (k = 0; k < 3; k++) t.quad(e[k], e[k + 1], e[6 - k], e[7 - k], 0x34491f); });
    };
    // A railed deck with a bare steel arbour on it and white bar chairs.
    S.pergola = function (t, x, z, yaw, y) {
        var at = frame(x, z, yaw), g = under(y, at, 4.6, 4.6), i, k;
        if (!g) return;
        var f = g.hi + 0.06;
        box(t, at, yaw, 0, 0, g.lo - 0.1, 4.6, (f - g.lo + 0.1) / M, 4.6, 0x5f5648);
        box(t, at, yaw, 0, 0, f, 4.7, 0.05, 4.7, 0x9a907e);
        for (i = -1; i <= 1; i += 2) for (k = -1; k <= 1; k += 2) {
            box(t, at, yaw, i * 1.7, k * 1.7, f, 0.06, 2.3, 0.06, 0x3b3a38);
            var a = at(i * 1.7, k * 1.7, f + 2.3 * M), b = at(0, 0, f + 2.9 * M), d = 0.012;
            t.quad([a[0] - d, a[1], a[2]], [a[0] + d, a[1], a[2]], [b[0] + d, b[1], b[2]], [b[0] - d, b[1], b[2]], 0x3b3a38);
        }
        for (i = -1; i <= 1; i += 2) {
            box(t, at, yaw, i * 1.7, 0, f + 2.25 * M, 3.4, 0.06, 0.06, 0x3b3a38);
            box(t, at, yaw, 0, i * 1.7, f + 2.25 * M, 0.06, 0.06, 3.4, 0x3b3a38);
        }
        for (i = -9; i <= 9; i++) { box(t, at, yaw, 2.25, i * 0.25, f, 0.09, 0.95, 0.03, 0x7d7362); box(t, at, yaw, i * 0.25, 2.25, f, 0.03, 0.95, 0.09, 0x7d7362); }
        for (i = -1; i <= 1; i += 2) for (k = -1; k <= 1; k++) {
            box(t, at, yaw, i * 0.75, k * 0.8, f, 0.42, 0.75, 0.42, 0xd9d6cc);
            box(t, at, yaw, i * 0.95, k * 0.8, f + 0.75 * M, 0.42, 0.45, 0.05, 0xe4e1d8);
        }
        box(t, at, yaw, 0, 0, f + 1 * M, 2.4, 0.06, 0.6, 0xe4e1d8);
        box(t, at, yaw, 0, 0, f, 0.1, 1, 0.5, 0xc9c6bc);
    };
    // The dark hut with a pointed roof by the water below the first tee.
    S.kiosk = function (t, x, z, yaw, y) {
        var g = y(x, z), n = 8, i;
        if (g === null) return;
        t.box(x, g - 0.15, z, 5.4 * M, 0.15 + 2.1 * M, 5.4 * M, yaw, 0x3a3733);
        for (i = 0; i < n; i++) {
            var a = i / n * 6.2832, b = (i + 1) / n * 6.2832, R = 4 * M, e = g + 2 * M;
            t.tri([x + Math.sin(a) * R, e, z + Math.cos(a) * R], [x + Math.sin(b) * R, e, z + Math.cos(b) * R], [x, e + 1.7 * M, z], i % 2 ? 0x34363a : 0x2d2f33);
        }
    };
    /* A flagpole, its cloth standing in the breeze. */
    function flag(t, x, z, y, yaw, swedish, bands) {
        var g = y(x, z), H = 9 * M, W = 2.7 * M, h = 1.7 * M, n = 8, i, k;
        if (g === null) return;
        t.box(x, g - 0.02, z, 0.022, H, 0.022, yaw, 0xe4e2da);
        var rows = swedish ? [[0, 0.4, 0x1f5c9e], [0.4, 0.6, 0xe5b92e], [0.6, 1, 0x1f5c9e]] : bands || [[0, 0.3, 0xe6e4dc], [0.3, 0.7, 0x23513d], [0.7, 1, 0xe6e4dc]];
        function pt(u, v) { var s = Math.sin(u * 6 + x) * 0.05 * u; return [x + Math.cos(0.9) * W * u + s, g + H - 0.03 - h * v - u * u * 0.05, z + Math.sin(0.9) * W * u + s]; }
        rows.forEach(function (r) {
            for (i = 0; i < n; i++) {
                k = swedish && i === 2 ? 0xe5b92e : r[2];
                t.quad(pt(i / n, r[1]), pt((i + 1) / n, r[1]), pt((i + 1) / n, r[0]), pt(i / n, r[0]), k);
            }
        });
    }
    S.flagSwe = function (t, x, z, yaw, y) { flag(t, x, z, y, yaw, true); };
    S.flagNavy = function (t, x, z, yaw, y) { flag(t, x, z, y, yaw, false, [[0, 0.82, 0x1b2c4e], [0.82, 1, 0xd9ad3c]]); };
    S.flagClub = function (t, x, z, yaw, y) { flag(t, x, z, y, yaw, false); };

    var PAINT = [0xd8d8d4, 0xd8d8d4, 0x2a2c30, 0x3a3f46, 0x7e8388, 0x9c2018, 0x27405e, 0x1e1f22];
    /* A parked car, some 200 triangles: [u, half width, how high the paint
       goes] from the tail to the nose, the sides bulging at the door, and the
       glasshouse on it. A saloon, a hatchback, an estate or something taller. */
    var HULL = [[-2.18, 0.72, 0.84], [-2.05, 0.84, 0.94], [-1.35, 0.9, 0.96], [0.75, 0.9, 0.93], [1.45, 0.88, 0.83], [2.0, 0.82, 0.72], [2.2, 0.66, 0.6]];
    var CABIN = [[-1.75, -1.0, 0.25, 1.05, 1.45], [-2.02, -1.6, 0.15, 0.95, 1.47], [-2.1, -1.85, 0.25, 1.05, 1.48], [-2.05, -1.8, 0.2, 0.95, 1.7]];
    function car(t, p, g, yaw, pick) {
        var at = frame(p[0], p[2], yaw), hex = PAINT[Math.floor(pick * PAINT.length)], i, k, n, from;
        var C = CABIN[Math.floor(pick * 97) % 4], tall = C[4] > 1.6 ? 0.12 : 0;
        function up(m) { return g + m * M; }
        function belt(h) { return h[2] + tall; }
        from = t.p.length / 3;
        for (i = -1; i <= 1; i += 2) for (k = 0; k + 1 < HULL.length; k++) {
            var a = HULL[k], b = HULL[k + 1], m = 0.56 + tall;
            t.quad(at(a[0], i * a[1] * 0.95, up(0.24)), at(b[0], i * b[1] * 0.95, up(0.24)), at(b[0], i * b[1], up(m)), at(a[0], i * a[1], up(m)), hex);
            t.quad(at(a[0], i * a[1], up(m)), at(b[0], i * b[1], up(m)), at(b[0], i * b[1] * 0.93, up(belt(b))), at(a[0], i * a[1] * 0.93, up(belt(a))), hex);
        }
        for (k = 0; k + 1 < HULL.length; k++) {
            a = HULL[k]; b = HULL[k + 1];
            t.quad(at(a[0], -a[1] * 0.93, up(belt(a))), at(a[0], a[1] * 0.93, up(belt(a))), at(b[0], b[1] * 0.93, up(belt(b))), at(b[0], -b[1] * 0.93, up(belt(b))), hex);
        }
        [HULL[0], HULL[HULL.length - 1]].forEach(function (e) {
            t.quad(at(e[0], -e[1] * 0.95, up(0.24)), at(e[0], e[1] * 0.95, up(0.24)), at(e[0], e[1] * 0.93, up(belt(e))), at(e[0], -e[1] * 0.93, up(belt(e))), hex);
        });
        t.soft.push([from, t.p.length / 3]);
        // The glasshouse, with its pillars left in the paint, and the roof.
        var lo = up(0.92 + tall), hi = up(C[4]), w0 = 0.8, w1 = 0.62, dark = 0x1a2126;
        for (i = -1; i <= 1; i += 2) {
            t.quad(at(C[0], i * w0, lo), at(C[3], i * w0, lo), at(C[2], i * w1, hi), at(C[1], i * w1, hi), hex);
            var side = function (u, f) { return at(C[0] + (C[3] - C[0]) * u + (C[1] + (C[2] - C[1]) * u - C[0] - (C[3] - C[0]) * u) * f, i * (w0 + (w1 - w0) * f + 0.012), lo + (hi - lo) * f); };
            t.pane(side(0.1, 0.06), side(0.5, 0.06), side(0.48, 0.86), side(0.12, 0.86), dark, true);
            t.pane(side(0.535, 0.06), side(0.93, 0.06), side(0.9, 0.86), side(0.52, 0.86), dark, true);
            var e = i < 0 ? [C[0], C[1]] : [C[3], C[2]];
            t.quad(at(e[0], -w0, lo), at(e[0], w0, lo), at(e[1], w1, hi), at(e[1], -w1, hi), hex);
            t.pane(at(e[0] + i * 0.02, -w0 * 0.9, lo + 0.01), at(e[0] + i * 0.02, w0 * 0.9, lo + 0.01), at(e[1] + i * 0.02, w1 * 0.9, hi - 0.012), at(e[1] + i * 0.02, -w1 * 0.9, hi - 0.012), dark, true);
        }
        t.quad(at(C[1], -w1, hi), at(C[1], w1, hi), at(C[2], w1, hi), at(C[2], -w1, hi), hex);
        for (i = -1; i <= 1; i += 2) {
            // Lamps fore and aft, wrapped round the corners, and the number plates.
            [[2.21, 0.36, 2.21, 0.68, 0.46, 0.58, 0xdfe3e2], [2.21, 0.68, 2.02, 0.845, 0.46, 0.6, 0xdfe3e2],
                [-2.19, 0.44, -2.19, 0.735, 0.6, 0.78, 0x8e1512], [-2.19, 0.735, -2.06, 0.85, 0.6, 0.78, 0x8e1512]].forEach(function (l) {
                t.quad(at(l[0], i * l[1], up(l[4] + tall)), at(l[2], i * l[3], up(l[4] + tall)), at(l[2], i * l[3], up(l[5] + tall)), at(l[0], i * l[1], up(l[5] + tall)), l[6]);
            });
            t.quad(at(i * 2.215, -0.26, up(0.38)), at(i * 2.215, 0.26, up(0.38)), at(i * 2.215, 0.26, up(0.49)), at(i * 2.215, -0.26, up(0.49)), 0xd5d5cf);
            box(t, at, yaw, 0.72, i * 0.97, up(0.92 + tall), 0.16, 0.12, 0.14, hex);
            // Wheels in dark arches: a tyre and its rim, seen from outside.
            for (k = -1; k <= 1; k += 2) for (n = 0; n < 10; n++) {
                var c0 = Math.cos(n * 0.6283), s0 = Math.sin(n * 0.6283), c1 = Math.cos((n + 1) * 0.6283), s1 = Math.sin((n + 1) * 0.6283), u = k * 1.33;
                t.tri(at(u, i * 0.892, up(0.32)), at(u + c0 * 0.33, i * 0.892, up(0.32 + s0 * 0.33)), at(u + c1 * 0.33, i * 0.892, up(0.32 + s1 * 0.33)), 0x141517);
                t.tri(at(u, i * 0.902, up(0.32)), at(u + c0 * 0.2, i * 0.902, up(0.32 + s0 * 0.2)), at(u + c1 * 0.2, i * 0.902, up(0.32 + s1 * 0.2)), n % 2 ? 0x8d9194 : 0x6b6f72);
                // The tread, where it shows under the sill.
                if (n > 4) t.quad(at(u + c0 * 0.33, i * 0.892, up(0.32 + s0 * 0.33)), at(u + c1 * 0.33, i * 0.892, up(0.32 + s1 * 0.33)), at(u + c1 * 0.33, i * 0.68, up(0.32 + s1 * 0.33)), at(u + c0 * 0.33, i * 0.68, up(0.32 + s0 * 0.33)), 0x141517);
            }
        }
    }
    S.car = function (t, x, z, yaw, y, pick) { var g = y(x, z); if (g !== null) car(t, [x, 0, z], g + 0.01, yaw, pick === undefined ? hash(x, z) : pick); };
})(window.G3);
