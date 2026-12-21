/* The camera director: one camera move per shot, planned whole.

   The owner, 2026-12-21: "I want to have smooth camera and for the camera
   director to predict the golf path so it can have as smooth movement as
   possible. I tried to implement 'max angular motion' but that was too much
   and didn't do what I wanted."

   Every camera before this one was made of parts: a chase, a hand-back, a
   turn to the cup, and a cap on the turn's speed over the top. Each reacted
   to the one before, so the eye left the tee in a jerk, the turn to the
   next shot only began once the ball was down, and the cap then held the
   view behind the seat it was after — the ball was off the side of a phone
   for three seconds after an overshoot (README → "The camera director").

   At the strike the game already knows the whole path (game.js → pathOf),
   where the ball stops, and so the next address too. This file turns that
   into the whole move, from the address the shot was hit from to the address
   of the next one, before the first frame of it is drawn:

   1. Say where the camera would like to be at every moment, roughly: behind
      the ball while it flies, turning and closing in on the next address
      from the landing on (`wish`).
   2. Smooth the lot forwards and backwards in time (`smooth`): the curve
      that stays near the wish with the least jerk (the third difference),
      held to a standstill at both ends. Knowing the future is what lets it
      have no lag: it starts a turn before the turn is needed.
   3. Project the ball, and where it would leave the frame, pull the look
      towards it and smooth again.

   The camera is not smoothed as a point in space but as the things a person
   sees: what it looks at (x, y, z), the heading, the tilt, and the distance
   (as a logarithm, so closing from 40 m to 5 m is even). So the turn itself
   is smooth, whatever the eye has to do for it.

   No three.js and no DOM: tests.html plans real shots with it. Times in
   CONFIG.LONG_CAM.DIRECTOR are seconds as watched; the track is sampled in
   the ball's own time, `rate` of it to a watched second. */
(function (G3) {
    'use strict';

    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
    function wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
    // 0 to 1 with no speed and no acceleration at either end.
    function quintic(u) { u = clamp(u, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); }

    /* The least-jerk curve near `y`: minimises w·(x−y)² + lam·(Δ³x)², with
       the first and last three samples pinned so it starts and stops at
       rest. A banded Cholesky, three off the diagonal: linear in samples. */
    function smooth(y, w, lam) {
        var n = y.length, a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), d = new Float64Array(n);
        var x = new Float64Array(n), i, k, D = [-1, 3, -3, 1], PIN = 1e4 * (1 + lam);
        for (i = 0; i < n; i++) {
            var wi = i < 3 || i >= n - 3 ? PIN : w[i];
            a[i] = wi; x[i] = wi * y[i];
        }
        for (k = 0; k + 3 < n; k++) {
            for (i = 0; i < 4; i++) {
                a[k + i] += lam * D[i] * D[i];
                if (i < 3) b[k + i] += lam * D[i] * D[i + 1];
                if (i < 2) c[k + i] += lam * D[i] * D[i + 2];
                if (i < 1) d[k + i] += lam * D[i] * D[i + 3];
            }
        }
        // L·Lᵀ in place: a is the diagonal, b, c, d the three under it.
        for (i = 0; i < n; i++) {
            var s = a[i];
            if (i > 0) s -= b[i - 1] * b[i - 1];
            if (i > 1) s -= c[i - 2] * c[i - 2];
            if (i > 2) s -= d[i - 3] * d[i - 3];
            a[i] = s = Math.sqrt(Math.max(s, 1e-12));
            var t = b[i];
            if (i > 0) t -= c[i - 1] * b[i - 1];
            if (i > 1) t -= d[i - 2] * c[i - 2];
            b[i] = t / s;
            t = c[i];
            if (i > 0) t -= d[i - 1] * b[i - 1];
            c[i] = t / s;
            d[i] = d[i] / s;
        }
        for (i = 0; i < n; i++) {
            if (i > 0) x[i] -= b[i - 1] * x[i - 1];
            if (i > 1) x[i] -= c[i - 2] * x[i - 2];
            if (i > 2) x[i] -= d[i - 3] * x[i - 3];
            x[i] /= a[i];
        }
        for (i = n - 1; i >= 0; i--) {
            if (i + 1 < n) x[i] -= b[i] * x[i + 1];
            if (i + 2 < n) x[i] -= c[i] * x[i + 2];
            if (i + 3 < n) x[i] -= d[i] * x[i + 3];
            x[i] /= a[i];
        }
        return x;
    }

    // An eye and what it looks at, as the numbers that are smoothed.
    function pose(ex, ey, ez, lx, ly, lz) {
        var dx = lx - ex, dy = ly - ey, dz = lz - ez, h = Math.sqrt(dx * dx + dz * dz), r = Math.sqrt(h * h + dy * dy) || 1e-3;
        return { x: lx, y: ly, z: lz, yaw: Math.atan2(dx, dz), tilt: Math.atan2(dy, Math.max(1e-6, h)), far: Math.log(r) };
    }

    var KEYS = ['x', 'y', 'z', 'yaw', 'tilt', 'far', 'fov'];

    /* Plan the move.
       q.path   { dt, x, y, z, n, land } from the strike to rest
       q.end    'rest', or how else it finished: 'sunk', 'splash', 'out'
       q.from   the camera as it stands: { ex, ey, ez, lx, ly, lz }
       q.to     the next address, the same six, or null when there is none
       q.cup    { x, z }
       q.near   0 flies after the ball, 1 stands still and watches (a chip)
       q.putt   a putt: the ball is walked behind, on the line it was hit
       q.wide   how far back a flight is watched from, or 0 for close behind
       q.rate   the ball's seconds to a watched one
       q.fov, q.aspect   the lens, degrees up and down
       q.ground function (x, z): the ground's height there, or null
       q.clear  how near the ground the eye may go */
    function plan(q) {
        var K = G3.CONFIG.LONG_CAM.DIRECTOR, p = q.path, dt = p.dt, rate = q.rate || 1, ws = dt / rate;
        var r = p.n - 1, land = Math.min(p.land, r), i, k, j;
        if (r < 2) return null;
        var P0 = { x: p.x[0], y: p.y[0], z: p.z[0] }, A = pose(q.from.ex, q.from.ey, q.from.ez, q.from.lx, q.from.ly, q.from.lz);
        function at(j) { return j < 0 ? 0 : j > r ? r : j; }

        /* Where the second half starts: the landing; for a shot along the
           ground or a chip, not before the ball is as near the cup as it is
           going to get, or the view would turn off the hole as it goes in. */
        var from2 = land;
        if ((q.putt || q.near > 0.5) && q.cup) {
            var best = Infinity, bi = r;
            for (i = q.putt ? 0 : land; i <= r; i++) {
                var cd = Math.hypot(p.x[i] - q.cup.x, p.z[i] - q.cup.z);
                if (cd < best) { best = cd; bi = i; }
            }
            // …and a beat to see it go by.
            from2 = Math.min(r, bi + Math.round(K.PASS / ws));
        }

        // The heading down the path: the chord round each moment, so a bend is turned into early and gently.
        var ca = Math.round(K.CHORD / ws), reach = Math.hypot(p.x[land] - P0.x, p.z[land] - P0.z);
        var line = reach > 0.05 ? Math.atan2(p.x[land] - P0.x, p.z[land] - P0.z) : A.yaw;
        line = A.yaw + wrap(line - A.yaw);
        var yaw = new Float64Array(r + 1), was = line;
        for (i = 0; i <= r; i++) {
            var i0 = at(Math.min(i, land) - ca), i1 = at(Math.min(i + ca, Math.max(land, 1)));
            var cx = p.x[i1] - p.x[i0], cz = p.z[i1] - p.z[i0];
            if (cx * cx + cz * cz > 0.01) was += wrap(Math.atan2(cx, cz) - was);
            yaw[i] = was - line;
        }
        /* A curve that carries the view away from where it has to go next is
           turned with only half as far: what is turned out has to come back. */
        var bend = K.BEND;
        if (q.to && yaw[land] * wrap(Math.atan2(q.to.lx - q.to.ex, q.to.lz - q.to.ez) - line - yaw[land]) < 0) bend *= 0.5;
        for (i = 0; i <= r; i++) yaw[i] = line + yaw[i] * bend;

        var B = q.to && pose(q.to.ex, q.to.ey, q.to.ez, q.to.lx, q.to.ly, q.to.lz);
        if (B) {
            // The short way round, from the heading it will have at the landing.
            var y0 = q.putt || q.near > 0.5 ? A.yaw : yaw[Math.min(from2, land)];
            B.yaw = y0 + wrap(B.yaw - y0);
        }
        /* How long the second half takes: by how far it has to turn (the
           square root, so a half turn is not a wait), and by how far it has
           to come in. It ends no sooner than SETTLE after the ball does. */
        var turn = B ? Math.abs(B.yaw - (q.putt || q.near > 0.5 ? A.yaw : yaw[Math.min(from2, land)])) : 0;
        var T = q.putt ? K.PUTT_TURN : K.TURN;
        var need = T[0] + (T[1] - T[0]) * Math.sqrt(turn / Math.PI);
        if (!q.putt) need = Math.max(need, K.WALK * (1 - 0.4 * (q.near || 0)));
        var rest = r + Math.round(K.SETTLE / ws), end = B ? Math.max(rest, from2 + Math.round(need / ws)) : r + 3;
        var N = end + 1;

        /* The wish. */
        var W = {}, w = {};
        KEYS.forEach(function (key) { W[key] = new Float64Array(N); w[key] = new Float64Array(N); });
        var ox = A.x - P0.x, oy = A.y - P0.y, oz = A.z - P0.z, D0 = Math.exp(A.far);
        var lead = Math.round(K.LEAD / ws), near = q.near || 0, sp = 0;
        for (i = 0; i < N; i++) {
            var b = at(i), a = at(i + lead), t = i * ws;
            var u = B ? quintic((i - from2) / Math.max(1, end - from2)) : 0;
            // Flying after it.
            var give = q.putt ? 1 : 1 - quintic(t / K.LOOK);
            var lx = p.x[a] + ox * give, ly = p.y[a] + oy * give, lz = p.z[a] + oz * give;
            var air = clamp(i / Math.max(1, land), 0, 1), v = 0;
            if (b > 0) { j = at(b - 1); v = Math.hypot(p.x[b] - p.x[j], p.z[b] - p.z[j]) / ws; }
            sp += (v - sp) * 0.1;
            var ya = q.putt ? A.yaw : yaw[b];
            var ti = q.putt ? A.tilt : -(K.TILT[0] + (K.TILT[1] - K.TILT[0]) * air * air);
            var fa = q.putt ? Math.log(D0 + K.PUTT_BACK * sp) : Math.log(q.wide ? Math.max(D0, q.wide) : D0 + K.BACK * sp);
            if (near > 0) {
                /* Standing still: the eye stays where it is, and the look
                   goes part of the way with the ball and part to the cup. */
                var g = 1 - quintic(t / 0.55), sx = p.x[b], sy = P0.y + (p.y[b] - P0.y) * 0.5, sz = p.z[b];
                if (q.cup) {
                    var cu = K.CUP;
                    sx += (q.cup.x - sx) * cu; sz += (q.cup.z - sz) * cu;
                }
                sx += (A.x - sx) * g; sy += (A.y - sy) * g; sz += (A.z - sz) * g;
                var S = pose(q.from.ex, q.from.ey, q.from.ez, sx, sy, sz);
                lx += (S.x - lx) * near; ly += (S.y - ly) * near; lz += (S.z - lz) * near;
                ya += (A.yaw + wrap(S.yaw - A.yaw) - ya) * near;
                ti += (S.tilt - ti) * near; fa += (S.far - fa) * near;
            }
            if (B) {
                // On to the next address: its look rides with the ball until the ball is there.
                var ex = p.x[b] + B.x - p.x[r], ey = p.y[b] + B.y - p.y[r], ez = p.z[b] + B.z - p.z[r];
                lx += (ex - lx) * u; ly += (ey - ly) * u; lz += (ez - lz) * u;
                ya += (B.yaw - ya) * u; ti += (B.tilt - ti) * u; fa += (B.far - fa) * u;
            }
            W.x[i] = lx; W.y[i] = ly; W.z[i] = lz; W.yaw[i] = ya; W.tilt[i] = ti; W.far[i] = fa;
            W.fov[i] = q.putt || near >= 1 ? 0 : (1 - near) * (K.WIDE * quintic(air / 0.35) * (1 - quintic((air - 0.35) / 0.65)));
            for (k = 0; k < KEYS.length; k++) w[KEYS[k]][i] = 1;
        }
        // It starts where the camera stands and ends on the address, at rest at both.
        for (i = 0; i < 3; i++) {
            W.x[i] = A.x; W.y[i] = A.y; W.z[i] = A.z; W.yaw[i] = A.yaw; W.tilt[i] = A.tilt; W.far[i] = A.far; W.fov[i] = 0;
            if (B) { j = N - 1 - i; W.x[j] = B.x; W.y[j] = B.y; W.z[j] = B.z; W.yaw[j] = B.yaw; W.tilt[j] = B.tilt; W.far[j] = B.far; W.fov[j] = 0; }
        }
        // A smoothing time as the weight that has it: less jerk by the sixth power.
        function lam(sec) { return Math.pow(Math.max(0.02, sec * K.CALM) / ws, 6); }
        var MOVE = lam(q.putt ? K.PUTT_MOVE : K.MOVE), VIEW = lam(K.VIEW), S2 = {};
        function solve() {
            KEYS.forEach(function (key) {
                S2[key] = smooth(W[key], w[key], key === 'x' || key === 'y' || key === 'z' ? MOVE : VIEW);
            });
        }
        solve();

        /* Keep the ball in the picture: where it would be past FRAME of the
           way to an edge, the look (and the eye with it) is pulled over to
           where it would not be, and the lot smoothed again. The pull is
           spread over the moments round it by the smoothing itself. */
        var tv = Math.tan((q.fov || 45) * Math.PI / 360), th = tv * (q.aspect || 1), pass, off = 0;
        for (pass = 0; pass < K.PASSES; pass++) {
            off = 0;
            for (i = 3; i < N - 3; i++) {
                b = at(i);
                var c = Math.cos(S2.tilt[i]), fx = Math.sin(S2.yaw[i]) * c, fy = Math.sin(S2.tilt[i]), fz = Math.cos(S2.yaw[i]) * c;
                var R = Math.exp(S2.far[i]), rx = p.x[b] - S2.x[i] + fx * R, ry = p.y[b] - S2.y[i] + fy * R, rz = p.z[b] - S2.z[i] + fz * R;
                // Right (seen from the eye) and up.
                var hx = -Math.cos(S2.yaw[i]), hz = Math.sin(S2.yaw[i]);
                var ux = -Math.sin(S2.yaw[i]) * fy, uy = c, uz = -Math.cos(S2.yaw[i]) * fy;
                var deep = Math.max(R * 0.3, rx * fx + ry * fy + rz * fz), side = rx * hx + rz * hz, up = rx * ux + ry * uy + rz * uz;
                var ms = side - clamp(side, -K.FRAME * th * deep, K.FRAME * th * deep);
                var mu = up - clamp(up, -K.FRAME * tv * deep, K.FRAME * tv * deep);
                if (!ms && !mu) continue;
                off++;
                W.x[i] = S2.x[i] + (hx * ms + ux * mu) * 1.3; W.y[i] = S2.y[i] + uy * mu * 1.3; W.z[i] = S2.z[i] + (hz * ms + uz * mu) * 1.3;
                w.x[i] = w.y[i] = w.z[i] = Math.min(400, w.x[i] * 3);
            }
            if (!off) break;
            ['x', 'y', 'z'].forEach(function (key) { S2[key] = smooth(W[key], w[key], MOVE); });
        }

        /* Over the ground: how far under the clearance the eye would be at
           each moment, widened and smoothed into one gentle rise. */
        var lift = new Float64Array(N), any = false;
        if (q.ground) {
            var h2 = Math.max(2, Math.round(K.RISE / ws)), room = function (e) {
                var g0 = e && q.ground(e.ex, e.ez);
                return e && g0 !== null && g0 !== undefined ? Math.min(q.clear, e.ey - g0) : q.clear;
            }, c0 = room(q.from), c1 = room(q.to);
            for (i = 3; i < N - 3; i++) {
                c = Math.cos(S2.tilt[i]) * Math.exp(S2.far[i]);
                var gy = q.ground(S2.x[i] - Math.sin(S2.yaw[i]) * c, S2.z[i] - Math.cos(S2.yaw[i]) * c);
                if (gy === null || gy === undefined) continue;
                // An address may stand nearer the ground than a flight may: from its room to the flight's and back.
                var clr = Math.min(c0 + (q.clear - c0) * quintic(i / h2), c1 + (q.clear - c1) * quintic((N - 1 - i) / h2));
                var low = gy + clr - (S2.y[i] - Math.sin(S2.tilt[i]) * Math.exp(S2.far[i]));
                if (low > 0) { lift[i] = low; any = true; }
            }
            if (any) {
                lift = envelope(lift, h2);
                // The two addresses are the seat's own and clear already.
                for (i = 0; i < N; i++) lift[i] *= quintic(Math.min(i, N - 1 - i) / h2);
            }
        }
        S2.lift = lift;
        return { S: S2, n: N, dt: dt, rate: rate, rest: r, land: land, ball: { x: p.x[r], y: p.y[r], z: p.z[r] },
            to: B, yawEnd: B ? B.yaw : null, end: q.end, off: off, watched: (N - 1) * ws };
    }

    // Never under `v`, and smooth: the greatest within h each way, then two means as wide.
    function envelope(v, h) {
        var n = v.length, a = new Float64Array(n), out, i, j, pass;
        for (i = 0; i < n; i++) if (v[i] > 0) for (j = Math.max(0, i - h); j <= Math.min(n - 1, i + h); j++) if (v[i] > a[j]) a[j] = v[i];
        var g = Math.max(1, h >> 1);
        for (pass = 0; pass < 2; pass++) {
            out = new Float64Array(n);
            var sum = new Float64Array(n + 1);
            for (i = 0; i < n; i++) sum[i + 1] = sum[i] + a[i];
            for (i = 0; i < n; i++) {
                // Even both ways, so the ends keep their value: nothing at the address.
                j = Math.min(g, i, n - 1 - i);
                out[i] = (sum[i + j + 1] - sum[i - j]) / (2 * j + 1);
            }
            a = out;
        }
        return a;
    }

    // The planned numbers at `t` seconds of the ball's time, on a curve through the samples.
    function read(S, n, f) {
        var i = Math.floor(f), u = f - i;
        if (i >= n - 1) return S[n - 1];
        if (i < 0) return S[0];
        var b = S[i], c = S[i + 1], a = i > 0 ? S[i - 1] : b, d = i + 2 < n ? S[i + 2] : c;
        return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
    }

    /* The camera at `t`, into `out`: the eye, the look, the heading and the
       lens. `fix` is what the live game differs from the plan by at rest
       (a new address), taken up over the rest of the move. */
    function sample(tr, t, out, fix) {
        var S = tr.S, n = tr.n, f = t / tr.dt, k = 0;
        var x = read(S.x, n, f), y = read(S.y, n, f), z = read(S.z, n, f);
        var yaw = read(S.yaw, n, f), tilt = read(S.tilt, n, f), far = read(S.far, n, f);
        if (fix) {
            k = quintic((f - fix.at) / Math.max(1, n - 1 - fix.at));
            x += fix.x * k; y += fix.y * k; z += fix.z * k; yaw += fix.yaw * k; tilt += fix.tilt * k; far += fix.far * k;
        }
        var d = Math.exp(far), h = Math.cos(tilt) * d;
        out.lx = x; out.ly = y; out.lz = z;
        out.ex = x - Math.sin(yaw) * h; out.ey = y - Math.sin(tilt) * d + read(S.lift, n, f); out.ez = z - Math.cos(yaw) * h;
        out.yaw = yaw; out.fov = read(S.fov, n, f); out.done = f >= n - 1;
        return out;
    }

    G3.director = { plan: plan, sample: sample, pose: pose, smooth: smooth, wrap: wrap };
})(window.G3);
