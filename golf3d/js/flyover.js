/* The intro flyover — the walk to the tee.

   A hole is a shape before it is a shot, and the one moment a player can be
   shown that shape is before they have played the first one. So a new hole
   opens over the green, sweeps back down the course, and arrives exactly where
   the camera was going to be standing anyway: behind the ball, looking at it.

   Backwards, and deliberately. A broadcast flyover runs tee to green because
   it can cut away at the end; this one cannot cut anywhere, so it runs green
   to tee and its last frame is the first frame of the game. Nothing hands over,
   nothing snaps — the path simply ends at the seat, with the ease taking its
   speed to nothing as it gets there.

   A real course is the exception: it is filmed forwards, tee to flag, and the
   wipe takes the picture back to the tee (`film`).

   Pure, the way physics.js and swing.js are pure: numbers in, numbers out, no
   three.js and no DOM. It reads the ground through `physics.surfaceTop` and
   nothing else, which is what lets a whole path be planned — and tested —
   with no context to draw it on.

   Two things the caller owns and this file does not: whether a flyover should
   happen at all, and what to do about being interrupted. Both are decisions
   about a player, and there is no player in here. */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;
    var P = G3.physics;

    /* ── the shape of the path ──────────────────────────────────────────── */

    /* The sweep: one slow, high orbit round the hole (the owner, v1.188.0:
       "a sweeping grandiose overview of the map and not motion sickness").

       It opens beyond the green, looking back at the cup, and swings round
       the side the course is on — ORBIT_FROM degrees off the line past the
       cup to ORBIT_TO off it behind the tee — looking at the middle of the
       hole all the way, so the whole of it stays in the picture and the
       picture turns only as fast as the camera goes round. It comes down a
       little and in a little as it goes, and ends high behind the tee,
       already facing down the hole, which is the way the seat faces.

       It never lands. The orbit takes SWEEP_SHARE of the run and the leg
       from its end down to the seat is the rest; the cut (`plan.cut`) is
       where the orbit ends, and render.js wipes from there to the seat
       (render.js → the wipe). The seat is still the last key, to the last
       decimal: the arithmetic of the hand-off, and a skip, are unchanged.
       (`keys.hold`, and why the cut comes so late in the run: `held`.) */
    function orbit(hole, ball, seat, F) {
        var cup = hole.cup;
        var dx = cup.x - ball.x, dz = cup.z - ball.z;
        var d = Math.hypot(dx, dz), ux, uz, n;
        if (d > 0.05) { ux = dx / d; uz = dz / d; } else {
            ux = seat.tx - seat.px; uz = seat.tz - seat.pz;
            n = Math.hypot(ux, uz);
            if (n < 1e-6) { ux = 0; uz = 1; } else { ux /= n; uz /= n; }
            d = 0;
        }
        var b = hole.bounds;
        var bcx = (b.minX + b.maxX) / 2, bcz = (b.minZ + b.maxZ) / 2;
        var reach = hole.estate ? d * 0.5 + 8 : Math.hypot((b.maxX - b.minX) / 2, (b.maxZ - b.minZ) / 2);
        // The middle it turns round: the shot's own middle, drawn half way
        // to the middle of the hole's ground — except on shared ground
        // (`estate`, Lyngvik), where `bounds` is the whole property and the
        // orbit should frame this hole rather than the middle of the course.
        var mx = (ball.x + cup.x) / 2, mz = (ball.z + cup.z) / 2;
        if (!hole.estate) { mx += (bcx - mx) * 0.5; mz += (bcz - mz) * 0.5; }
        var base = Math.max(ball.y, cup.y);
        var R = clamp(Math.max(reach, d * 0.5) * F.ORBIT_R + F.ORBIT_ADD, F.ORBIT_MIN, F.ORBIT_MAX);
        var H = R * F.ORBIT_H;
        // Round the side the course is on, as the bow always was.
        var px = uz, pz = -ux, side = ((bcx - mx) * px + (bcz - mz) * pz) < 0 ? -1 : 1;
        var a0 = F.ORBIT_FROM * Math.PI / 180, a1 = Math.PI - F.ORBIT_TO * Math.PI / 180;
        var keys = [], k, u, a, r, h, lx, lz, w, N = F.ORBIT_KEYS;
        // Where it is looking by the end: a third of the way down the hole.
        var ex = ball.x + ux * d * 0.35, ez = ball.z + uz * d * 0.35;
        for (k = 0; k < N; k++) {
            u = k / (N - 1);
            a = a0 + (a1 - a0) * u;
            r = R * (1 - (1 - F.ORBIT_IN) * u);
            h = H * (F.ORBIT_RISE - (F.ORBIT_RISE - F.ORBIT_FALL) * u);
            var cx = mx + r * (Math.cos(a) * ux + Math.sin(a) * side * px);
            var cz = mz + r * (Math.cos(a) * uz + Math.sin(a) * side * pz);
            // The first key looks at the cup; from there the look moves on to
            // the middle, and over the second half to a third of the way down.
            if (k === 0) { lx = cup.x; lz = cup.z; }
            else {
                w = Math.max(0, u * 2 - 1);
                w = w * w * (3 - 2 * w);
                lx = mx + (ex - mx) * w; lz = mz + (ez - mz) * w;
            }
            keys.push(key(cx, base + h, cz, lx,
                k === 0 ? cup.y + 0.4 : groundAt(hole, lx, lz, base) + 0.5, lz));
        }
        keys.push(key(seat.px, seat.py, seat.pz, seat.tx, seat.ty, seat.tz));
        keys.hold = N - 1;
        return keys;
    }

    /* The end of what is seen, and how it is timed (the owner, v1.193.0,
       of the wipe: "the effect is cool, but it starts too early … not
       smooth and deliberate").

       `keys.hold` is the last key a player sees — the end of the orbit, or
       the last key on a world's line — and the cut is there. Everything
       before it gets SWEEP_SHARE of the run's eased clock, so that with the
       run's smootherstep the cut comes about four fifths of the way through,
       when the camera has slowed to under half its top speed and is visibly
       settling: still moving when the wipe takes it, never stopped (the
       glide to a halt read as "stopping weirdly", v1.188.0), and never
       flung away at full tilt either. The keys after it — the approach and
       the seat — share the rest, and are wiped rather than flown.

       Up to the hold the keys are spaced by plain chord length, so the
       camera covers ground at one even pace under the ease: a world's line
       is picked up a point at a time and its keys are not evenly apart, and
       anything softer sped up over every long gap and
       slowed over every short one. An orbit's keys are evenly round its
       circle, so for it this is the same as even. The last key lands exactly
       on the duration, floating point or not, or the arrival is a hair short
       of the seat. */
    function held(keys, dur, F) {
        var h = keys.hold, n = keys.length - 1, w = [], total = 0, i, len;
        for (i = 0; i < h; i++) {
            len = Math.hypot(keys[i + 1].p.x - keys[i].p.x, keys[i + 1].p.y - keys[i].p.y,
                             keys[i + 1].p.z - keys[i].p.z);
            len = Math.max(len, 0.001);
            w.push(len);
            total += len;
        }
        keys[0].t = 0;
        for (i = 0; i < h; i++) keys[i + 1].t = keys[i].t + dur * F.SWEEP_SHARE * w[i] / total;
        keys[h].t = dur * F.SWEEP_SHARE;
        for (i = h + 1; i < n; i++) keys[i].t = keys[h].t + (dur - keys[h].t) * (i - h) / (n - h);
        keys[n].t = dur;
    }

    // The moment of the run whose eased clock reads `tt`: ease is monotone,
    // so halving finds it.
    function unease(tt, dur) {
        var lo = 0, hi = 1, m, i;
        for (i = 0; i < 40; i++) { m = (lo + hi) / 2; if (ease(m) * dur < tt) lo = m; else hi = m; }
        return hi * dur;
    }

    /* ── a real course is filmed ────────────────────────────────────────

       On a real course the orbit was a map: thirty units up, half the
       property in the picture and no telling which of the fairways was
       yours (the owner, 2026-12-23: "the flyover for real courses could also
       be better"). So a real hole is flown the way its club would film it
       with a drone: from low behind the tee, up over the first of the
       fairway, along the line of play — round the bend where the hole has
       one (`hole.aim`) — and down to the flag, coming a little way round the
       green as it slows. The cut is there, and the wipe brings the tee back.

       It is a list of poses a step of time apart rather than a few keys, so
       that what it has to clear can be read off the ground it really
       crosses. Two rules make it smooth and safe at once: a height is first
       widened (the highest anything near this moment asks for) and then
       averaged over no more than it was widened by, so the average can never
       come out under what was asked; and everything else is averaged over
       the same moments, so nothing turns or climbs suddenly. */
    function film(hole, ball, seat, M, calm) {
        calm = calm || 1;
        var cup = hole.cup, aim = hole.aim, pts = [ball], legs = [], L = 0, i, j, k;
        var d = Math.hypot(cup.x - ball.x, cup.z - ball.z);
        if (d < 4) return null;
        // The bend, unless it is so near either end that it is no bend.
        if (aim && Math.hypot(aim.x - ball.x, aim.z - ball.z) > d * 0.15 &&
            Math.hypot(aim.x - cup.x, aim.z - cup.z) > d * 0.15) pts.push(aim);
        pts.push(cup);
        for (i = 0; i < pts.length - 1; i++) {
            var gx = pts[i + 1].x - pts[i].x, gz = pts[i + 1].z - pts[i].z, gl = Math.hypot(gx, gz);
            legs.push({ x: pts[i].x, z: pts[i].z, ux: gx / gl, uz: gz / gl, s: L, len: gl });
            L += gl;
        }
        var round = legs.length > 1 ? Math.min(legs[0].len, legs[1].len) * M.BEND : 0;
        // The line of play `s` along, its bend rounded off; straight on past both ends.
        function line(s) {
            if (!round || Math.abs(s - legs[1].s) >= round) return corner(s);
            var x = 0, z = 0, q, c;
            for (q = -8; q <= 8; q++) { c = corner(s + q / 8 * round * (1 - Math.abs(s - legs[1].s) / round)); x += c.x; z += c.z; }
            return { x: x / 17, z: z / 17 };
        }
        function corner(s) {
            var g = legs.length > 1 && s > legs[1].s ? legs[1] : legs[0];
            return { x: g.x + g.ux * (s - g.s), z: g.z + g.uz * (s - g.s) };
        }
        var things = standing(hole, legs, M), last = legs[legs.length - 1], base = Math.max(ball.y, cup.y);
        var T = clamp(M.BASE_SECONDS + L * M.PER_UNIT, M.MIN_SECONDS, M.MAX_SECONDS) * (1 + (calm - 1) * 0.3);
        var n = Math.round(T / M.STEP), wide = Math.round(M.SMOOTH * calm / M.STEP), pad = wide * 2;
        var high = clamp(L * M.HIGH, M.HIGH_MIN, M.HIGH_MAX), stop = Math.min(M.STOP, L * 0.3);

        // How far along at each moment: away gently, even, and slow at the flag.
        var pace = [0], u;
        for (i = 1; i <= n; i++) {
            u = (i - 0.5) / n;
            pace.push(pace[i - 1] + (M.OUT + (1 - M.OUT) * smooth(u / M.AWAY)) * (M.IN + (1 - M.IN) * smooth((1 - u) / M.SLOW)));
        }
        function along(i) {
            var c = clamp(i, 0, n), s = pace[c];
            if (i < 0) s += i * pace[1];
            if (i > n) s += (i - n) * (pace[n] - pace[n - 1]);
            return -M.BACK + (L - stop + M.BACK) * s / pace[n];
        }

        // Round the green on whichever side has the lower trees.
        var side = 1, tall = [0, 0];
        for (k = 0; k < 2; k++) {
            for (j = 0; j <= 4; j++) {
                var o = M.ROUND * j / 4 * (k ? -1 : 1), e = line(L - stop - (4 - j) * 2);
                tall[k] += Math.max(0, topAt(things, e.x + last.uz * o, e.z - last.ux * o, M.WIDE, base) - base);
            }
        }
        if (tall[1] < tall[0] - 0.5) side = -1;

        var x = [], y = [], z = [], lx = [], ly = [], lz = [], N = n + 2 * pad, a, b, w, s;
        for (i = 0; i <= N; i++) {
            s = along(i - pad);
            u = clamp((i - pad) / n, 0, 1);
            a = line(s);
            w = side * M.ROUND * smooth((s - (L - stop - M.ROUND_FROM)) / M.ROUND_FROM);
            x.push(a.x + last.uz * w); z.push(a.z - last.ux * w);
            s += M.AHEAD;
            b = s < L ? line(s) : cup;
            lx.push(b.x); lz.push(b.z);
            ly.push(groundAt(hole, b.x, b.z, base) + M.LOOK_UP);
            w = M.LOW + (high - M.LOW) * smooth(u / M.CLIMB) * smooth((1 - u) / M.FALL);
            y.push(Math.max(groundAt(hole, x[i], z[i], base) + w, topAt(things, x[i], z[i], M.WIDE, -1e6) + M.OVER));
        }
        // And nothing stands between it and what it is looking at.
        for (i = 0; i <= N; i++) y[i] = Math.max(y[i], Math.min(y[i] + M.PEEK, sight(things, x[i], z[i], lx[i], ly[i], lz[i], M)));
        y = blur(widest(y, wide * 2), wide, 2);
        x = blur(x, wide, 2); z = blur(z, wide, 2);
        lx = blur(lx, wide, 2); ly = blur(ly, wide, 2); lz = blur(lz, wide, 2);

        var keys = [];
        for (i = 0; i <= n; i++) {
            j = i + pad;
            keys.push(key(x[j], y[j], z[j], lx[j], ly[j], lz[j]));
            keys[i].t = T * i / n;
        }
        // A sharp bend taken again, slower and averaged over longer.
        if (calm < 2.5 && turning(keys, M.STEP) > M.TURN) return film(hole, ball, seat, M, calm + 0.5);
        // The seat, which is wiped to. Never flown, so the time it is given
        // only has to be some.
        keys.push(key(seat.px, seat.py, seat.pz, seat.tx, seat.ty, seat.tz));
        keys[n + 1].t = T / M.SHARE;
        keys.hold = n;
        retangent(keys);
        return { keys: keys, dur: T / M.SHARE, out: pose(), line: false, film: true, cut: T };
    }

    // The fastest the picture turns between two poses, in degrees a second.
    function turning(keys, step) {
        var most = 0, was = null, i, a, k;
        for (i = 0; i < keys.length; i++) {
            k = keys[i];
            a = Math.atan2(k.l.x - k.p.x, k.l.z - k.p.z);
            if (was !== null) most = Math.max(most, Math.abs(Math.atan2(Math.sin(a - was), Math.cos(a - was))));
            was = a;
        }
        return most / step * 180 / Math.PI;
    }

    function smooth(v) { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }

    // The highest within `r` either side of each.
    function widest(v, r) {
        return v.map(function (_, i) { return Math.max.apply(null, v.slice(Math.max(0, i - r), i + r + 1)); });
    }

    // The average over `r` either side of each, `times` over; the ends run off the picture (`pad`).
    function blur(v, r, times) {
        for (; times > 0; times--) {
            v = v.map(function (_, i) {
                var sum = 0, q;
                for (q = -r; q <= r; q++) sum += v[clamp(i + q, 0, v.length - 1)];
                return sum / (2 * r + 1);
            });
        }
        return v;
    }

    // What stands along the hole, each as a middle, a reach and a top: the
    // trees, houses and pylons within a stone's throw of the line of play.
    function standing(hole, legs, F) {
        var out = [], hs = hole.scenery && hole.scenery.houses, i;
        function add(x, z, r, top, thin) {
            for (var k = 0; k < legs.length; k++) {
                var g = legs[k], on = (x - g.x) * g.ux + (z - g.z) * g.uz;
                if (on < -12 || on > g.len + 12 || Math.abs((x - g.x) * g.uz - (z - g.z) * g.ux) > 12) continue;
                out.push({ x: x, z: z, r: r, top: top, thin: thin });
                return;
            }
        }
        (hole.walls || []).forEach(function (w) {
            if (!P.isTrunk(w)) return;
            var f = P.foliage(w);
            add(w.x + w.w / 2, w.z + w.d / 2, f.radius, (w.base || 0) + f.top);
        });
        for (i = 0; hs && i < hs.length; i++) {
            add(hs[i][0], hs[i][1], Math.max(hs[i][2], hs[i][3]) / 2, groundAt(hole, hs[i][0], hs[i][1], 0) + F.HOUSE);
        }
        // A power line is kept over as well, wire and all.
        (hole.decor || []).forEach(function (q) {
            if (q.kind !== 'pylon') return;
            var to = q.to || q, n = Math.ceil(Math.hypot(to.x - q.x, to.z - q.z) / 1.5), k, u;
            var a = groundAt(hole, q.x, q.z, 0) + q.h, b = q.to ? groundAt(hole, to.x, to.z, 0) + to.h : a;
            for (k = 0; k <= n; k++) {
                u = n ? k / n : 0;
                add(q.x + (to.x - q.x) * u, q.z + (to.z - q.z) * u, 1.6, a + (b - a) * u, true);
            }
        });
        return out;
    }

    // The top of the tallest of them within `r` of a point.
    function topAt(things, x, z, r, none) {
        things.forEach(function (q) {
            if (q.top > none && Math.hypot(q.x - x, q.z - z) < r + q.r) none = q.top;
        });
        return none;
    }

    // How high an eye here has to be to see the point it looks at over what
    // stands in the first two thirds of the way there. A wire hides nothing.
    function sight(things, x, z, lx, ly, lz, F) {
        var dx = lx - x, dz = lz - z, D = Math.hypot(dx, dz), need = -Infinity;
        if (D < 1) return need;
        things.forEach(function (q) {
            var on = ((q.x - x) * dx + (q.z - z) * dz) / D;
            if (q.thin || on < 0 || on > D * 0.66 || Math.abs((q.x - x) * dz - (q.z - z) * dx) / D > q.r * 0.8 + F.SEE) return;
            need = Math.max(need, ly + (q.top - ly) * D / (D - on));
        });
        return need;
    }

    /* ── a folded hole ──────────────────────────────────────────────────

       A gravity hole (`faces`) is played on a flat net and drawn folded up
       into a room, and the orbit above is an orbit of the net: twice as long
       as the room, round a middle that is out behind it, and then bent
       through the fold itself, so the room hung half out of the picture
       (the owner, 2026-12-25, of Upside Down: "the flyover path for this map
       is a bit off"). So a folded hole is looked at where it is drawn.

       `at(x, y, z)` is the fold: a point of the net to where it is drawn, as
       [x, y, z]. `view` is the lens, as the tangents of half its angles up
       and across. All of it is worked out once, into a walk round the room:
       SPAN degrees of it, ending END off the line behind the tee, on the side
       and at the heights that see the most of the ball and the cup — which
       hang under a ceiling as often as they stand on a floor — and at every
       step as near as holds the whole of the room in the picture. */
    function room(hole, ball, at, view, M) {
        var strips = [], pts = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], i, j, k;
        (hole.pads || []).forEach(function (p) {
            var n = Math.max(1, Math.ceil(p.d / 0.4)), was = null, q, e;
            for (q = 0; q <= n; q++) {
                e = at(p.x, p.y || 0, p.z + p.d * q / n);
                pts.push(e, [p.x + p.w, e[1], e[2]]);
                if (was) strips.push([p.x, p.x + p.w, was[2], was[1], e[2], e[1]]);
                was = e;
            }
        });
        pts.forEach(function (p) { for (i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } });
        var mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
        // What there is to see, each a little way off its own face, and which way that face looks.
        var see = [[hole.cup, 0.6, M.CUP], [ball, 0.3, M.BALL]].map(function (s) {
            var a = at(s[0].x, 0, s[0].z), b = at(s[0].x, 1, s[0].z);
            var n = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            return { p: [a[0] + n[0] * s[1], a[1] + n[1] * s[1], a[2] + n[2] * s[1]], n: n, w: s[2] };
        });
        // A strip between the eye and it hides it; seen from flat along its face it is hardly seen.
        function seen(e, s) {
            var dx = e[0] - s.p[0], dy = e[1] - s.p[1], dz = e[2] - s.p[2], q, c, den, t, u, x;
            for (q = 0; q < strips.length; q++) {
                c = strips[q];
                var sz = c[4] - c[2], sy = c[5] - c[3], wz = c[2] - s.p[2], wy = c[3] - s.p[1];
                den = dz * sy - dy * sz;
                if (Math.abs(den) < 1e-9) continue;
                t = (wz * sy - wy * sz) / den;
                u = (wz * dy - wy * dz) / den;
                if (t <= 0 || t >= 1 || u < 0 || u > 1) continue;
                x = s.p[0] + dx * t;
                if (x > c[0] - 0.4 && x < c[1] + 0.4) return 0;
            }
            return 0.4 + 0.6 * smooth((dx * s.n[0] + dy * s.n[1] + dz * s.n[2]) / Math.hypot(dx, dy, dz) / 0.4);
        }
        // From `a` round and `e` up (radians; 0 is behind the tee): the eye, as near as the room fits from.
        function eye(a, e) {
            var f = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
            var r = [Math.cos(a), 0, Math.sin(a)];
            var up = [-Math.sin(a) * Math.sin(e), Math.cos(e), Math.cos(a) * Math.sin(e)], far = 0;
            pts.forEach(function (p) {
                var x = p[0] - mid[0], y = p[1] - mid[1], z = p[2] - mid[2];
                far = Math.max(far, x * f[0] + y * f[1] + z * f[2] + Math.max(
                    Math.abs(x * r[0] + z * r[2]) / (view.across * M.FILL),
                    Math.abs(x * up[0] + y * up[1] + z * up[2]) / (view.up * M.FILL_UP)));
            });
            return { d: far, p: [mid[0] + f[0] * far, mid[1] + f[1] * far, mid[2] + f[2] * far] };
        }
        var N = M.KEYS, E = Math.round((M.HIGHEST - M.LOWEST) / M.STEP) + 1, D = Math.PI / 180, best = null;
        [-1, 1].forEach(function (side) {
            M.SPANS.forEach(function (span) {
                var cost = [], from = [], a, e, q, c, v;
                for (i = 0; i < N; i++) {
                    a = side * (M.END + span * (1 - i / (N - 1))) * D;
                    cost.push([]); from.push([]);
                    for (j = 0; j < E; j++) {
                        e = M.LOWEST + j * M.STEP;
                        q = eye(a, e * D).p;
                        c = Math.pow((e - M.LIKES) / 40, 2);
                        see.forEach(function (s) { c += s.w * (1 - seen(q, s)); });
                        if (!i) { cost[0].push(c); continue; }
                        v = Infinity;
                        // A step round is a step or two up or down at the most, so it climbs gently.
                        for (k = Math.max(0, j - 2); k <= Math.min(E - 1, j + 2); k++) {
                            var w = cost[i - 1][k] + 0.02 * (k - j) * (k - j);
                            if (w < v) { v = w; from[i][j] = k; }
                        }
                        cost[i].push(v + c);
                    }
                }
                j = cost[N - 1].indexOf(Math.min.apply(null, cost[N - 1]));
                // The longer walk where it sees as much.
                c = cost[N - 1][j] / N - span * M.LONGER;
                if (best && c >= best.c - 1e-9) return;
                var up = [];
                for (i = N - 1; i >= 0; i--) { up[i] = M.LOWEST + j * M.STEP; j = from[i][j]; }
                best = { c: c, side: side, span: span, up: blur(up, 1, 2) };
            });
        });
        var walk = [];
        for (i = 0; i < N; i++) {
            k = best.side * (M.END + best.span * (1 - i / (N - 1))) * D;
            walk.push([k, best.up[i] * D, eye(k, best.up[i] * D).d]);
        }
        var far = blur(walk.map(function (w) { return w[2]; }), 1, 2);
        walk.forEach(function (w, i) { w[2] = Math.max(w[2], far[i]); });
        return { mid: mid, walk: walk, span: best.span * D, low: view.up * (view.low || 0),
                 seen: walk.map(function (w) { return see.map(function (s) { return seen(eye(w[0], w[1]).p, s) > 0; }); }) };
    }

    // The pose `u` (0…1) of the way along the walk. `low` holds the room that much of the picture higher.
    function roomAt(r, u, out) {
        var n = r.walk.length - 1, f = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), t = f - i;
        var p0 = r.walk[Math.max(0, i - 1)], p1 = r.walk[i], p2 = r.walk[i + 1], p3 = r.walk[Math.min(n, i + 2)];
        function on(k) {
            return p1[k] + 0.5 * t * (p2[k] - p0[k] + t * (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k] + t * (3 * (p1[k] - p2[k]) + p3[k] - p0[k])));
        }
        var a = on(0), e = on(1), d = on(2), drop = d * r.low;
        out.px = r.mid[0] + Math.sin(a) * Math.cos(e) * d;
        out.py = r.mid[1] + Math.sin(e) * d - drop;
        out.pz = r.mid[2] - Math.cos(a) * Math.cos(e) * d;
        out.tx = r.mid[0]; out.ty = r.mid[1] - drop; out.tz = r.mid[2];
        return out;
    }

    // The flyover of it: along the walk, and wiped to the seat.
    function roomKeys(r, seat) {
        var keys = [], n = r.walk.length, i, o = pose();
        for (i = 0; i < n; i++) {
            roomAt(r, i / (n - 1), o);
            keys.push(key(o.px, o.py, o.pz, o.tx, o.ty, o.tz));
        }
        keys.push(key(seat.px, seat.py, seat.pz, seat.tx, seat.ty, seat.tz));
        keys.hold = n - 1;
        return keys;
    }

    /* Four keys, and each is there for a different reason.

         0  the green      beyond the cup, looking back at it: the shot's
                           destination, before anything about the shot
         1  the carry      the top of the arc, over the middle of the hole,
                           looking down the ground the ball has to cross
         2  the approach   coming down, still travelling, looking at the tee
         3  the seat       exactly where the game is about to put the camera

       The middle two are bowed to one side rather than left on the tee-to-cup
       line, because a dolly straight down the axis of a hole shows you its
       length and nothing else; a hole is wide as well as long. Which side is
       not a coin toss — it is whichever one the course itself is on, so the
       sweep passes over the hole rather than out beyond its edge. */
    function keyframes(hole, ball, seat, F) {
        F = F || C.FLY;
        var cup = hole.cup;
        var dx = cup.x - ball.x, dz = cup.z - ball.z;
        var d = Math.hypot(dx, dz);
        var ux, uz, n;

        if (d > 0.05) {
            ux = dx / d; uz = dz / d;
        } else {
            /* A cup sitting on the tee has no line to fly down. Borrow the
               seat's own bearing so the sweep still has a direction, and let
               every length below fall back to its minimum. */
            ux = seat.tx - seat.px; uz = seat.tz - seat.pz;
            n = Math.hypot(ux, uz);
            if (n < 1e-6) { ux = 0; uz = 1; } else { ux /= n; uz /= n; }
            d = 0;
        }

        var apex = clamp(d * F.LIFT, F.LIFT_MIN, F.LIFT_MAX);
        var past = clamp(d * F.PAST_CUP, F.PAST_MIN, F.PAST_MAX);
        var base = Math.max(ball.y, cup.y);

        // Which side the course is on, measured off the middle of the shot.
        var px = uz, pz = -ux;                       // the line, turned 90°
        var mx = ball.x + ux * d * 0.5, mz = ball.z + uz * d * 0.5;
        var cx = (hole.bounds.minX + hole.bounds.maxX) / 2;
        var cz = (hole.bounds.minZ + hole.bounds.maxZ) / 2;
        var bow = clamp(d * F.BOW, 0, F.BOW_MAX);
        if ((cx - mx) * px + (cz - mz) * pz < 0) bow = -bow;

        function along(s) { return { x: ball.x + ux * d * s, z: ball.z + uz * d * s }; }
        function ground(x, z) { return groundAt(hole, x, z, base); }

        /* Where it stands, and what it is looking at from there. The two are a
           long way apart on purpose: a camera at the apex looking at the ground
           just in front of itself is a map with a tilt on it, and the further
           down the hole it looks the more the picture reads as flying over the
           course rather than hovering above it. So the top of the arc is two
           thirds of the way to the green and looking most of the way back to
           the tee, and by the approach it is already looking at the ball it is
           about to arrive behind — which is the same point the seat looks at,
           so the last of the pan is over before the sweep lands. */
        var k1 = along(0.70), k2 = along(0.26);
        var l1 = along(0.12), l2 = along(0);

        return [
            key(cup.x + ux * past, cup.y + apex * 0.5, cup.z + uz * past,
                cup.x, cup.y + 0.4, cup.z),
            key(k1.x + px * bow, base + apex, k1.z + pz * bow,
                l1.x, ground(l1.x, l1.z) + 1.2, l1.z),
            key(k2.x + px * bow * 0.45, base + apex * 0.55, k2.z + pz * bow * 0.45,
                l2.x, ground(l2.x, l2.z) + 1.0, l2.z),
            key(seat.px, seat.py, seat.pz, seat.tx, seat.ty, seat.tz)
        ];
    }

    function key(px, py, pz, lx, ly, lz) {
        return {
            t: 0,
            p: { x: px, y: py, z: pz }, l: { x: lx, y: ly, z: lz },
            mp: { x: 0, y: 0, z: 0 }, ml: { x: 0, y: 0, z: 0 }
        };
    }

    function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

    // The ground under a point, or the fallback where the course has run out —
    // which happens on the long game, where a hole has no fence and the flyover
    // is free to swing wide of anything anyone built.
    function groundAt(hole, x, z, fallback) {
        var s = P.surfaceTop(hole, x, z);
        return s ? s.y : fallback;
    }

    /* ── time ───────────────────────────────────────────────────────────── */

    /* How long the whole thing runs for: off the hole rather than flat, since
       a nine-metre putting lane does not need the five seconds Ashdown's par
       five earns. How that time is shared out is `held`'s. */
    function seconds(d, F) {
        F = F || C.FLY;
        return clamp(F.BASE_SECONDS + d * F.PER_UNIT, F.MIN_SECONDS, F.MAX_SECONDS);
    }

    /* ── the curve ──────────────────────────────────────────────────────── */

    /* Catmull-Rom, written out as Hermite because the keys are not evenly
       spaced in time and the uniform form assumes they are. A tangent is the
       slope through the neighbours on either side, over the time between them;
       the ends take the one-sided slope. That is what keeps the speed
       continuous across a beat instead of kinking at every key. */
    function retangent(keys) {
        var n = keys.length, i, a, b, h;
        for (i = 0; i < n; i++) {
            a = keys[i === 0 ? 0 : i - 1];
            /* The held key looks back only: the curve arrives at it the way
               the sweep was going, rather than already bending off towards a
               seat that is wiped to, not flown to (`held`). */
            b = keys[i === n - 1 || i === keys.hold ? i : i + 1];
            h = b.t - a.t;
            if (h < 1e-6) h = 1e-6;
            keys[i].mp.x = (b.p.x - a.p.x) / h;
            keys[i].mp.y = (b.p.y - a.p.y) / h;
            keys[i].mp.z = (b.p.z - a.p.z) / h;
            keys[i].ml.x = (b.l.x - a.l.x) / h;
            keys[i].ml.y = (b.l.y - a.l.y) / h;
            keys[i].ml.z = (b.l.z - a.l.z) / h;
        }
    }

    /* Slow away from the green, quick over the middle, and stopped by the time
       it reaches the seat — which is the whole hand-off: there is no velocity
       left to absorb, so the game's own camera simply carries on from here.

       Smootherstep rather than smoothstep, which costs two multiplies and buys
       the second derivative: smoothstep leaves the camera *accelerating* at
       both ends, so the sweep starts with a shove and lands with a lurch, and
       on a phone drawing 30 frames a second those two moments are the whole
       impression of it. This one leaves and arrives with no acceleration
       either, and the only price is a slightly faster middle. */
    function ease(x) { return x * x * x * (x * (x * 6 - 15) + 10); }

    /* Where the camera is and what it is looking at, `t` seconds in. Fills and
       returns the scratch it is handed — nothing here allocates, because this
       runs on every frame of the sweep.

       `seg` and `u` come back on it too: the clearance pass below needs to know
       which pair of keys a sample came from in order to lift them. */
    function sample(keys, dur, t, out, even) {
        var prog = dur > 0 ? clamp(t / dur, 0, 1) : 1;
        // A film's own steps carry its pace (`film`); everything else is eased here.
        var tt = (even ? prog : ease(prog)) * dur;
        var n = keys.length, i = 0, a, b, h, u;

        while (i < n - 2 && tt > keys[i + 1].t) i++;
        a = keys[i]; b = keys[i + 1];
        h = b.t - a.t;
        u = h > 1e-6 ? clamp((tt - a.t) / h, 0, 1) : 1;

        var uu = u * u, uuu = uu * u;
        var h00 = 2 * uuu - 3 * uu + 1;
        var h10 = uuu - 2 * uu + u;
        var h01 = -2 * uuu + 3 * uu;
        var h11 = uuu - uu;

        out.px = h00 * a.p.x + h10 * h * a.mp.x + h01 * b.p.x + h11 * h * b.mp.x;
        out.py = h00 * a.p.y + h10 * h * a.mp.y + h01 * b.p.y + h11 * h * b.mp.y;
        out.pz = h00 * a.p.z + h10 * h * a.mp.z + h01 * b.p.z + h11 * h * b.mp.z;
        out.tx = h00 * a.l.x + h10 * h * a.ml.x + h01 * b.l.x + h11 * h * b.ml.x;
        out.ty = h00 * a.l.y + h10 * h * a.ml.y + h01 * b.l.y + h11 * h * b.ml.y;
        out.tz = h00 * a.l.z + h10 * h * a.ml.z + h01 * b.l.z + h11 * h * b.ml.z;
        out.seg = i;
        out.u = u;
        out.prog = prog;
        return out;
    }

    /* ── clearing the ground ────────────────────────────────────────────── */

    /* A path drawn between four points knows nothing about the hill between
       two of them, and a camera through a hillside is the one failure of this
       whole idea that a player cannot un-see. So the curve is walked, and
       wherever it is closer to the ground than it should be, the two keys it
       is between are raised — weighted by how near each one is, which is what
       makes the lift local rather than tipping the whole sweep up.

       Raising the keys moves the curve, which is why this repeats: a lift can
       expose a second dip further along. It converges in two or three passes
       on anything in the file, and stops when a pass changes nothing.

       The requirement fades over the last of the run. The arrival is a camera
       standing on the course, a metre or two above the tee, and it is the one
       point in the path that is not allowed to move. */
    function lift(hole, keys, dur, fallbackY) {
        var F = C.FLY, last = keys.length - 1;
        var probe = pose();
        var pass, s, prog, req, g, need, a, b, moved;

        for (pass = 0; pass < F.LIFT_PASSES; pass++) {
            retangent(keys);
            moved = 0;
            for (s = 0; s <= F.LIFT_SAMPLES; s++) {
                prog = s / F.LIFT_SAMPLES;
                sample(keys, dur, prog * dur, probe);
                req = F.CLEAR * clamp((1 - probe.prog) / F.SETTLE, 0, 1);
                if (req <= 0) continue;
                g = groundAt(hole, probe.px, probe.pz, fallbackY);
                need = g + req - probe.py;
                if (need <= 0.01) continue;
                if (need > moved) moved = need;
                a = keys[probe.seg];
                b = keys[probe.seg + 1];
                if (probe.seg !== last) a.p.y += need * (1 - probe.u);
                if (probe.seg + 1 !== last) b.p.y += need * probe.u;
            }
            if (moved <= 0.01) break;
        }
        retangent(keys);
    }

    function pose() {
        return { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, seg: 0, u: 0, prog: 0 };
    }

    /* ── the module's face ──────────────────────────────────────────────── */

    /* `seat` is where the game's own camera would be standing this instant:
       {px,py,pz} for the eye and {tx,ty,tz} for what it is looking at, which is
       exactly what render.js's seat maths produces. Handing it in rather than
       working it out here is the point — this file has no opinion about which
       seat the player has chosen, and the path ends wherever that seat is. */
    function plan(hole, ball, seat, opts) {
        var d = Math.hypot(hole.cup.x - ball.x, hole.cup.z - ball.z);
        var F = knobs(opts && opts.tour);
        var keys = null, dur, line = false;
        if (G3.realHole(hole)) {
            var shot = film(hole, ball, seat, C.FLY.FILM);
            if (shot) return shot;
        }
        if (opts && opts.room) {
            keys = roomKeys(opts.room, seat);
            dur = Math.max(seconds(d, F), F.ROOM.SECONDS);
            held(keys, dur, F);
            retangent(keys);
            return { keys: keys, dur: dur, out: pose(), line: false, room: true, cut: unease(keys[keys.hold].t, dur) };
        }
        if (opts && opts.flight) {
            keys = flown(opts.flight, hole, ball, seat, F);
            dur = keys[keys.length - 1].t;
            return { keys: keys, dur: dur, out: pose(), line: 'flight', film: true, cut: keys[keys.hold].t };
        }
        if (opts && opts.line && opts.ride) {
            keys = worldRide(hole, ball, seat, opts.line, F);
            if (keys) {
                line = 'ride';
                dur = clamp(F.LINE_BASE + pathLength(keys) * F.LINE_PER_UNIT, F.LINE_MIN, F.LINE_MAX);
            }
        }
        if (!keys && opts && opts.line) {
            keys = worldLine(hole, ball, seat, opts.line, F);
            if (keys) {
                line = true;
                dur = clamp(F.LINE_BASE + pathLength(keys) * F.LINE_PER_UNIT, F.LINE_MIN, F.LINE_MAX);
            }
        }
        if (!keys) {
            keys = orbit(hole, ball, seat, F);
            dur = seconds(d, F);
        }
        held(keys, dur, F);
        lift(hole, keys, dur, Math.max(ball.y, hole.cup.y));
        return { keys: keys, dur: dur, out: pose(), line: line,
                 cut: unease(keys[keys.hold].t, dur) };
    }

    /* The tour's own numbers: FLY with FLY.TOUR laid over it. A world is the
       thing being shown off on the tour (the owner: "showcase the cool portal
       maps"), so its sweep is slower, opens further out and higher, and leans
       further off the line — more of the world in the picture for longer. */
    var tourKnobs = null;
    function knobs(tour) {
        var F = C.FLY;
        if (!tour || !F.TOUR) return F;
        if (!tourKnobs || tourKnobs.from !== F.TOUR) {
            tourKnobs = {};
            Object.keys(F).forEach(function (k) { tourKnobs[k] = F[k]; });
            Object.keys(F.TOUR).forEach(function (k) { tourKnobs[k] = F.TOUR[k]; });
            tourKnobs.from = F.TOUR;
        }
        return tourKnobs;
    }

    function pathLength(keys) {
        var i, len = 0;
        for (i = 0; i < keys.length - 1; i++) {
            len += Math.hypot(keys[i + 1].p.x - keys[i].p.x, keys[i + 1].p.y - keys[i].p.y,
                              keys[i + 1].p.z - keys[i].p.z);
        }
        return len;
    }

    /* ── the world's own line ───────────────────────────────────────────

       Every world in Portals is flown through along a line its makers drew
       (vendor/portals → makePath), kept clear of the world's things — and a
       tour hole is laid out on that line: the seat on the tee stands on it,
       and the hole runs the way it runs (backdrop.mjs → fitAt). So the line
       carries on past the green, out into the world, and that is where the
       tour's intro starts: LINE_PAST units down it beyond the cup, flown back
       along it — through the world as its makers meant it to be seen — over
       the green and down the hole, until it is LINE_STOP of the way back to
       the tee, where it leaves the line for the same approach and seat the
       ordinary sweep ends on.

       `line` is backdrop.mjs's: the line's points in golf units. It is only
       used if it actually passes over this hole — near the cup and near the
       tee, both within LINE_NEAR — which a world whose hole was placed by
       hand rather than on its line need not do; then this returns null and
       the tour gets the ordinary sweep on its own numbers.

       Every key looks at the ball, all the way in. It used to look along
       the line the way the world's own camera does and swing on to the ball
       over the last of it — and a line that bends near the hole turned the
       picture a hundred and twenty degrees one way and then back the other
       just as it reached the ball (the owner, v1.183.2: "when you get close
       to the ball still rotates a bit weird"). With the ball held in the
       frame, the world goes past behind the hole instead, and the turn left
       is only what the camera's own path round the hole makes. */
    function worldLine(hole, ball, seat, line, F) {
        var pts = line.pts, n = pts ? pts.length : 0;
        if (n < 4) return null;
        var cup = hole.cup, i;
        var dx = cup.x - ball.x, dz = cup.z - ball.z, d = Math.hypot(dx, dz);
        if (d < 4) return null;
        var ux = dx / d, uz = dz / d;
        var ic = nearest(pts, cup.x, cup.z), it = nearest(pts, ball.x, ball.z);
        if (flat(pts[ic], cup) > F.LINE_NEAR || flat(pts[it], ball) > F.LINE_NEAR || ic === it) return null;
        var step = ic > it ? 1 : -1;            // the way the line runs past the cup

        // Out along it beyond the cup, as far as LINE_PAST or the end of it.
        var j = ic, run = 0;
        while (j + step >= 0 && j + step < n && run < F.LINE_PAST) {
            run += seg(pts[j], pts[j + step]);
            j += step;
        }
        if (run < F.LINE_PAST * 0.4) return null;

        /* Back along it to the hole, a key every KEY_STEP units, as long as
           it is still LINE_STOP of the way down the hole from the tee. */
        var chosen = [j], gap = 0;
        for (i = j - step; i !== it; i -= step) {
            gap += seg(pts[i + step], pts[i]);
            if (alongOf(pts[i], ball, ux, uz) < d * F.LINE_STOP) break;
            if (gap >= F.KEY_STEP) { chosen.push(i); gap = 0; }
        }
        if (chosen.length < 2) return null;

        var keys = [], k, a;
        for (k = 0; k < chosen.length; k++) {
            a = pts[chosen[k]];
            keys.push(key(a[0], a[1], a[2], ball.x, ball.y + 0.8, ball.z));
        }

        /* The approach and the seat, exactly as the ordinary sweep has them —
           wiped to rather than flown: the cut is on the last key of the line
           (`held`). Flown, the pass over the ball turned the view round at
           up to 76°/s, which is what the cut is there to spare a player. */
        var tail = keyframes(hole, ball, seat, F);
        keys.push(tail[2], tail[3]);
        keys.hold = keys.length - 3;
        return keys;
    }

    /* ── riding in on the world's line ──────────────────────────────────

       The forge's holes (batch 7, the owner on Mended Country: "the intro
       sequence needs to be good as well, the fly over in the beginning of the
       map. Some are great and some less so. Take inspo on the path from the
       trans worlds portals thing"). Endless rides a world's own line, as
       Portals' camera does, forwards and looking the way it goes; and every
       forged hole is laid ahead of that line, its tee on it. So this rides
       in as the world's own flight would: from RIDE_BACK units back along
       the line behind the tee, forwards over the tee and on down the hole,
       for as long as the line stays within RIDE_WIDE of the hole and short
       of RIDE_STOP of the way to the cup. The look runs RIDE_LOOK units
       ahead along the line, the way the world's camera looks, and is drawn
       over to the cup as the ride goes down the hole, so the flag is in the
       picture when it is cut. Never under RIDE_UP over the hole's ground.
       Cut on its last key and wiped to the seat, as the tour's line is.
       Null when the line does not run past this tee. */
    function worldRide(hole, ball, seat, line, F) {
        var pts = line.pts, n = pts ? pts.length : 0;
        if (n < 4) return null;
        var cup = hole.cup, dx = cup.x - ball.x, dz = cup.z - ball.z, d = Math.hypot(dx, dz);
        if (d < 4) return null;
        var ux = dx / d, uz = dz / d;
        var it = nearest(pts, ball.x, ball.z);
        if (flat(pts[it], ball) > F.LINE_NEAR) return null;
        // Which way along the line is down the hole.
        var a0 = pts[Math.max(0, it - 1)], a1 = pts[Math.min(n - 1, it + 1)];
        var step = ((a1[0] - a0[0]) * ux + (a1[2] - a0[2]) * uz) >= 0 ? 1 : -1;
        // Back along it behind the tee.
        var j = it, run = 0;
        while (j - step >= 0 && j - step < n && run < F.RIDE_BACK) { run += seg(pts[j], pts[j - step]); j -= step; }
        if (run < F.RIDE_BACK * 0.4) return null;
        var base = Math.max(ball.y, cup.y);
        var chosen = [j], gap = 0, i;
        for (i = j + step; i >= 0 && i < n; i += step) {
            gap += seg(pts[i - step], pts[i]);
            var al = alongOf(pts[i], ball, ux, uz);
            if (al > d * F.RIDE_STOP) break;
            // Off the hole: the distance from the tee-to-cup line, once it is past the tee.
            if (al > 0 && Math.abs((pts[i][0] - ball.x) * uz - (pts[i][2] - ball.z) * ux) > F.RIDE_WIDE) break;
            if (gap >= F.KEY_STEP * 0.6) { chosen.push(i); gap = 0; }
        }
        if (chosen.length < 3) return null;
        var keys = [], k, p, q, w, la, lb, lx, ly, lz, ahead, m, gy;
        for (k = 0; k < chosen.length; k++) {
            p = pts[chosen[k]];
            // The look: RIDE_LOOK on along the line…
            m = chosen[k]; ahead = 0;
            while (m + step >= 0 && m + step < n && ahead < F.RIDE_LOOK) { ahead += seg(pts[m], pts[m + step]); m += step; }
            q = pts[m];
            la = { x: q[0], y: q[1] - F.RIDE_DROP, z: q[2] };
            // …drawn over to the cup down the hole.
            w = Math.max(0, Math.min(1, alongOf(p, ball, ux, uz) / Math.max(1, d * F.RIDE_STOP)));
            w = w * w * (3 - 2 * w);
            lb = { x: cup.x, y: cup.y + 0.4, z: cup.z };
            lx = la.x + (lb.x - la.x) * w; ly = la.y + (lb.y - la.y) * w; lz = la.z + (lb.z - la.z) * w;
            gy = groundAt(hole, p[0], p[2], base);
            keys.push(key(p[0], Math.max(p[1], gy + F.RIDE_UP), p[2], lx, ly, lz));
        }
        var tail = keyframes(hole, ball, seat, F);
        keys.push(tail[2], tail[3]);
        keys.hold = keys.length - 3;
        return keys;
    }

    /* ── a flight written by hand ───────────────────────────────────────

       A world whose best view is nowhere near its hole or its line: the
       World Turtle is only seen to be a turtle from hundreds of units out
       (the owner: "intro flyover could be a bit longer and from further
       distance"). `hole.flight` is a list of [seconds, eye x, y, z, look x,
       y, z] in the hole's own units, and the last of them is where it is cut
       and wiped to the seat, as a world's line is. It keeps its own time, so
       it is not eased, and nothing lifts it off the ground: write it clear.
       Only asked for while the world is up (render-camera.js). */
    function flown(list, hole, ball, seat, F) {
        var keys = list.map(function (q) {
            var k = key(q[1], q[2], q[3], q[4], q[5], q[6]);
            k.t = q[0];
            return k;
        });
        var tail = keyframes(hole, ball, seat, F);
        keys.hold = keys.length - 1;
        tail[2].t = keys[keys.hold].t + 1.2;
        tail[3].t = tail[2].t + 1.2;
        keys.push(tail[2], tail[3]);
        retangent(keys);
        return keys;
    }

    function flat(p, o) { return Math.hypot(p[0] - o.x, p[2] - o.z); }
    function seg(a, b) { return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); }
    function alongOf(p, o, ux, uz) { return (p[0] - o.x) * ux + (p[2] - o.z) * uz; }
    function nearest(pts, x, z) {
        var i, best = Infinity, bi = 0, dd;
        for (i = 0; i < pts.length; i++) {
            dd = (pts[i][0] - x) * (pts[i][0] - x) + (pts[i][2] - z) * (pts[i][2] - z);
            if (dd < best) { best = dd; bi = i; }
        }
        return bi;
    }

    /* The seat can move under a sweep that is still running — the player has
       not touched anything, but a hole may still be settling the ball onto its
       tee. So the last key is re-read every frame rather than baked at the
       start, and the arrival stays exact. */
    function retarget(p, seat) {
        var k = p.keys[p.keys.length - 1];
        k.p.x = seat.px; k.p.y = seat.py; k.p.z = seat.pz;
        k.l.x = seat.tx; k.l.y = seat.ty; k.l.z = seat.tz;
        retangent(p.keys);
        return p;
    }

    // The pose `t` seconds in, in the plan's own scratch object. Read it, do
    // not keep it: the next call overwrites it.
    function at(p, t) { return sample(p.keys, p.dur, t, p.out, p.film); }

    G3.flyover = {
        plan: plan,
        retarget: retarget,
        at: at,
        // A folded hole's walk (`room`), and a pose along it.
        room: function (hole, ball, fold, view) { return room(hole, ball, fold, view, C.FLY.ROOM); },
        roomAt: roomAt,
        // For the tests, which have a legitimate interest in the shape of the
        // path and none at all in the arithmetic that draws it.
        seconds: function (d, tour) { return seconds(d, knobs(tour)); }
    };

})(window.G3);
