/* The buildings and things of one particular club, drawn off photographs of
   the place: what `looks` and `props` in tools/bake-scenery.mjs name. They go
   into the one merged mesh of scenery.js, so a clubhouse with its terrace,
   eight houses and thirty cars are still one draw call. Åda is the first with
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
    function hall(t, at, L, W, foot, top, rise, over, wall, roof, u0) {
        var i, o = over, u = u0 || 0, a = u - L / 2, b = u + L / 2, r = rise * M, low = top - o * r / (W / 2);
        for (i = -1; i <= 1; i += 2) {
            t.quad(at(a, i * W / 2, foot), at(b, i * W / 2, foot), at(b, i * W / 2, top), at(a, i * W / 2, top), wall);
            var e = i < 0 ? a : b;
            t.quad(at(e, -W / 2, foot), at(e, W / 2, foot), at(e, W / 2, top), at(e, -W / 2, top), wall);
            t.tri(at(e, -W / 2, top), at(e, W / 2, top), at(e, 0, top + r), wall);
            t.quad(at(a - o, i * (W / 2 + o), low), at(b + o, i * (W / 2 + o), low), at(b + o, 0, top + r + 0.012), at(a - o, 0, top + r + 0.012), roof);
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
    // A dark hut with a low roof.
    S.shed = function (t, q, y) {
        var L = q[2] / M, W = q[3] / M, at = frame(q[0], q[1], q[4]), g = under(y, at, L, W);
        if (g) hall(t, at, L, W, g.lo - 0.05, g.hi + 2.1 * M, 1.3, 0.35, 0x2c2a27, 0x232527);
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
    S.bench = function (t, x, z, yaw, y) {
        var at = frame(x, z, yaw), g = y(x, z), i;
        if (g === null) return;
        for (i = -1; i <= 1; i += 2) box(t, at, yaw, 0, i * 0.7, g, 0.06, 0.45, 0.5, 0x25262a);
        box(t, at, yaw, 0.05, 0, g + 0.44 * M, 1.6, 0.05, 0.45, 0x5b4a36);
        box(t, at, yaw, -0.22, 0, g + 0.55 * M, 1.6, 0.38, 0.05, 0x5b4a36);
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
    function car(t, p, g, yaw, pick) {
        var at = frame(p[0], p[2], yaw), hex = PAINT[Math.floor(pick * PAINT.length)], i, k, roof = 1.42;
        box(t, at, yaw, 0, 0, g + 0.2 * M, 1.78, 0.62, 4.4, hex);
        // The cabin: glass that leans in, and the roof on it.
        var lo = g + 0.82 * M, hi = g + roof * M, F = [[-1.75, 0.84], [1.05, 0.84], [0.35, 0.68], [-1.35, 0.68]];
        for (i = -1; i <= 1; i += 2) t.quad(at(F[0][0], i * F[0][1], lo), at(F[1][0], i * F[1][1], lo), at(F[2][0], i * F[2][1], hi), at(F[3][0], i * F[3][1], hi), 0x1d252b);
        t.quad(at(1.05, -0.84, lo), at(1.05, 0.84, lo), at(0.35, 0.68, hi), at(0.35, -0.68, hi), 0x2b3840);
        t.quad(at(-1.75, 0.84, lo), at(-1.75, -0.84, lo), at(-1.35, -0.68, hi), at(-1.35, 0.68, hi), 0x2b3840);
        t.quad(at(-1.35, -0.68, hi), at(-1.35, 0.68, hi), at(0.35, 0.68, hi), at(0.35, -0.68, hi), hex);
        for (i = -1; i <= 1; i += 2) for (k = -1; k <= 1; k += 2) box(t, at, yaw, k * 1.35, i * 0.8, g, 0.24, 0.62, 0.62, 0x17181a);
    }
    S.car = function (t, x, z, yaw, y) { var g = y(x, z); if (g !== null) car(t, [x, 0, z], g + 0.01, yaw, hash(x, z)); };
})(window.G3);
