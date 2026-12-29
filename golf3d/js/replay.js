/* The ace replay — the tape.

   A hole in one is over in a second and a half, and the player spent all of it
   looking at the ball from behind. So every shot is recorded as it is played —
   where the ball was, how fast it was going, and what it hit, once per physics
   step — and when one of them goes in, it is played back: struck from the tee
   with the camera chasing it, then a cut to a seat beside the cup to watch it
   arrive, the last of it in slow motion.

   Played back, not re-simulated. The live roll ran on frame times nobody kept,
   and physics.advance sub-steps by speed, so the same shot run again at any
   other clock is a slightly different roll — the kind that lips out. The tape
   is the shot that went in, and the moving walls are driven off its own clock
   (`time`), so the windmill is where it was when the ball went through it.

   Pure, the way flyover.js is: numbers in, numbers out, no three.js and no
   DOM. Which seat the cup camera can actually see from is a question about the
   picture, so this offers the seats in order and render.js picks the first
   one with a clear view. */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;
    var P = G3.physics;

    // Event bits on a frame: what the step that ended there ran into.
    var BOUNCE = 1, LAND = 2, RIM = 4, SUNK = 8;
    // …and the three beats of a pipe (physics.js, "the wormhole").
    var WARP = 16, OPEN = 32, OUT = 64;

    function flat(dx, dz) { return Math.sqrt(dx * dx + dz * dz); }

    /* CONFIG.REPLAY for this hole: Home Turf's life-size numbers over the
       rest (REPLAY.REAL). Kept per table, so asking every frame is free. */
    var realTune = null;
    function tune(hole) {
        var R = C.REPLAY;
        if (!(hole && G3.realHole(hole) && R.REAL)) return R;
        if (!realTune || realTune.base !== R || realTune.real !== R.REAL) {
            var t = {}, k;
            for (k in R) t[k] = R[k];
            for (k in R.REAL) t[k] = R.REAL[k];
            realTune = { base: R, real: R.REAL, t: t };
        }
        return realTune.t;
    }

    /* Whether a holed shot is shown again. An ace everywhere; on a real
       course also a birdie or better, or a ball holed from REAL.LONG_M
       metres (`kind` is scoring.js term's). */
    function worth(tape, hole, kind) {
        if (kind === 'ace') return true;
        if (!hole || !G3.realHole(hole) || !tape || !tape.frames.length) return false;
        if (kind === 'good' || kind === 'great') return true;
        var f = tape.frames[0];
        return flat(f.x - hole.cup.x, f.z - hole.cup.z) * C.LONG_M >= tune(hole).LONG_M;
    }

    /* A new tape, at the moment of the strike: the world has just been
       launched, so the ball is still on the tee and already has its speed.
       `shot` is what the replay needs to strike it again — the line it left on
       (`yaw`), how hard (`feel`, 0..1) and what it was struck off (`kind`). */
    function begin(world, shot) {
        var b = world.ball;
        var tape = {
            hole: world.hole,
            t0: world.time,
            yaw: shot.yaw, feel: shot.feel, kind: shot.kind || null, club: shot.club || null,
            frames: [],
            sunk: false,
            full: false,
            cutT: 0
        };
        tape.frames.push(frame(0, b, 0));
        if (world.loose) tape.frames[0].loose = world.loose.map(P.looseCopy);
        return tape;
    }

    /* A frame inside a pipe also carries the ride (`wr`), because the ball's
       place there is not a thing to interpolate: from the mouth to the sky is
       one step and a straight line between them is a ball flying under the
       hole. With the ride on the tape, `sample` asks the ride where the ball
       is at any moment of it, exactly as the shot did. */
    function frame(t, b, ev, wr) {
        return { t: t, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, ev: ev,
            wr: wr ? P.cloneWarp(wr) : null };
    }

    // One of the other two balls of a multiball, as the tape keeps it.
    var PLACE = ['x', 'y', 'z', 'vx', 'vy', 'vz'];
    function twinFrame(w) {
        var b = w.ball;
        return { out: w.out || w.splash, sunk: w.sunk, ball: { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz } };
    }
    function trade(tape, n, end) {
        for (var i = end - 1; i > 0 && tape.frames[i].twins; i--) {
            var f = tape.frames[i], b = f.twins[n].ball;
            PLACE.forEach(function (k) { var t = f[k]; f[k] = b[k]; b[k] = t; });
        }
    }

    // One step of the live roll, after physics has advanced it. `ev` is the
    // events object that step filled.
    function record(tape, world, ev) {
        if (!tape || tape.full) return;
        if (tape.frames.length >= C.REPLAY.MAX_FRAMES) { tape.full = true; return; }
        var bits = 0;
        if (ev) {
            if (ev.bounce) bits |= BOUNCE;
            if (ev.land) bits |= LAND;
            if (ev.rim) bits |= RIM;
            if (ev.holed) bits |= SUNK;      // the knock on the floor of the cup; it settles after
            if (ev.warp) bits |= WARP;
            if (ev.warpOpen) bits |= OPEN;
            if (ev.warpOut) bits |= OUT;
        }
        var first = tape.frames.length;
        var now = world.time - tape.t0, path = ev && !ev.swapped && ev.path, n = path ? path.length / 4 : 0;
        if (n > 1) {
            // At the cup the step's own path goes on the tape, eight points of
            // it at most: the slow motion there would show the corners cut.
            var t0 = tape.frames[tape.frames.length - 1].t, span = (now - t0) / path[path.length - 4];
            var skip = Math.ceil(n / 8), i;
            for (i = skip - 1; i < n - 1; i += skip) {
                tape.frames.push(frame(t0 + span * path[i * 4],
                    { x: path[i * 4 + 1], y: path[i * 4 + 2], z: path[i * 4 + 3],
                      vx: world.ball.vx, vy: world.ball.vy, vz: world.ball.vz }, 0));
            }
        }
        tape.frames.push(frame(now, world.ball, bits, world.warping));
        var k;
        if (world.pinLift) {
            var prev = tape.frames[first - 1], from = prev.pinLift || 0;
            for (k = first; k < tape.frames.length; k++) {
                var f = tape.frames[k];
                f.pinLift = from + (world.pinLift - from) * (now > prev.t ? (f.t - prev.t) / (now - prev.t) : 1);
            }
        }
        if (world.hole.bricks) tape.frames[tape.frames.length - 1].down = world.hole.down || null;
        if (world.hole.striker) tape.frames[tape.frames.length - 1].litAt = world.litAt;
        if (world.hole.taps || world.hole.cannon) tape.frames[tape.frames.length - 1].flipAt = world.flipAt;
        if (world.saw) tape.frames[tape.frames.length - 1].saw = { k: world.saw.k, v: 0 };
        if (world.lean) tape.frames[tape.frames.length - 1].lean = { x: world.lean.x, z: world.lean.z };
        if (world.hole.river) tape.frames[tape.frames.length - 1].afloat = world.afloat;
        if (world.broom) tape.frames[tape.frames.length - 1].broom = { k: world.broom.k, side: world.broom.side };
        if (world.rocks) tape.frames[tape.frames.length - 1].rocks = world.rocks.slice();
        if (world.cupAt !== null) tape.frames[tape.frames.length - 1].cupAt = world.cupAt;
        if (world.loose) tape.frames[tape.frames.length - 1].loose = world.loose.map(P.looseCopy);
        if (world.twins) {
            /* The film is of one ball. When another takes its place it takes
               its past with it, back to the lamp where they were one. */
            ((ev && ev.swapped) || []).forEach(function (n) { trade(tape, n, first); });
            for (k = first; k < tape.frames.length; k++) tape.frames[k].twins = world.twins.map(twinFrame);
        }
        if (world.holed || world.sunk) tape.sunk = true;
    }

    /* Where the ball is a share `u` of the way through one step, off the path
       the step left at the cup (physics.advance → events.path: share, x, y, z
       over and over), from where it began. Null away from the cup. */
    var _along = { x: 0, y: 0, z: 0 };
    function along(from, path, u) {
        if (!path || !path.length) return null;
        var i = 0, end = path.length - 4;
        while (i < end && path[i] < u) i += 4;
        var a = i ? path[i - 4] : 0, k = Math.max(0, Math.min(1, (u - a) / (path[i] - a)));
        var x = i ? path[i - 3] : from.x, y = i ? path[i - 2] : from.y, z = i ? path[i - 1] : from.z;
        _along.x = x + (path[i + 1] - x) * k;
        _along.y = y + (path[i + 2] - y) * k;
        _along.z = z + (path[i + 3] - z) * k;
        return _along;
    }

    // Seconds of tape, strike to stop.
    function length(tape) {
        var f = tape.frames;
        return f.length ? f[f.length - 1].t : 0;
    }

    /* Whether this tape is one worth showing: it went in, on the hole asked
       about, and every step of it is on the tape. */
    function playable(tape, hole) {
        return !!(tape && tape.sunk && !tape.full && tape.hole === hole && tape.frames.length > 1);
    }

    /* When the picture cuts to the cup, in tape seconds. The first moment the
       ball comes inside the cut radius *and stays inside it* — a pipe can carry
       it past the cup and back, and a cup camera watching the ball leave is
       watching the wrong thing — and never so late that there is less than
       CUT_LEAD of the shot left to watch from there. */
    function cutTime(tape) {
        var R = tune(tape.hole), f = tape.frames, cup = tape.hole.cup;
        var tee = tape.hole.tee;
        var span = flat(cup.x - tee.x, cup.z - tee.z);
        var radius = Math.max(R.CUT_MIN, Math.min(R.CUT_MAX, span * R.CUT_SHARE));
        var at = length(tape), i;
        for (i = f.length - 1; i >= 0; i--) {
            if (flat(f[i].x - cup.x, f[i].z - cup.z) > radius) break;
            at = f[i].t;
        }
        return Math.max(0, Math.min(at, length(tape) - R.CUT_LEAD));
    }

    // Close the tape once the ball has gone in. Returns it, for chaining.
    function finish(tape) {
        if (tape) tape.cutT = cutTime(tape);
        return tape;
    }

    /* The ball `t` seconds into the tape, into `out`, which is also returned:
       {x,y,z,vx,vy,vz} linearly between the two frames either side, `time` on
       the world's own clock, and `i`, the last frame at or before `t` — the
       caller fires each frame's events once as `i` passes it. Clamped at both
       ends: before the strike the ball is on the tee, after the end it is
       wherever it stopped. */
    function sample(tape, t, out) {
        var f = tape.frames, n = f.length;
        out = out || {};
        var lo = 0, hi = n - 1, mid;
        if (t <= f[0].t) hi = 0;
        else if (t >= f[n - 1].t) lo = hi = n - 1;
        else {
            while (hi - lo > 1) {
                mid = (lo + hi) >> 1;
                if (f[mid].t <= t) lo = mid; else hi = mid;
            }
        }
        var a = f[lo], b = f[hi];
        var u = hi > lo && b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
        out.x = a.x + (b.x - a.x) * u;
        out.y = a.y + (b.y - a.y) * u;
        out.z = a.z + (b.z - a.z) * u;
        out.vx = a.vx + (b.vx - a.vx) * u;
        out.vy = a.vy + (b.vy - a.vy) * u;
        out.vz = a.vz + (b.vz - a.vz) * u;
        out.pinLift = (a.pinLift || 0) * (1 - u) + (b.pinLift || 0) * u;
        out.twins = a.twins ? a.twins.map(function (w, n) {
            var p = w.ball, q = (b.twins || a.twins)[n].ball;
            return { out: w.out, sunk: w.sunk, ball: { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u, z: p.z + (q.z - p.z) * u } };
        }) : null;
        out.saw = a.saw || null;
        out.rocks = a.rocks || null;
        out.lean = a.lean || null;
        out.litAt = a.litAt === undefined ? null : a.litAt;
        out.flipAt = a.flipAt === undefined ? null : a.flipAt;
        out.i = hi === lo ? lo : (u >= 1 ? hi : lo);
        out.down = a.down || null;
        out.cupAt = a.cupAt === undefined ? null : a.cupAt;
        out.loose = b.loose || a.loose || null;
        out.time = tape.t0 + Math.max(f[0].t, Math.min(f[n - 1].t, t));
        // In a pipe: the ride says where, on its own clock (see `frame`).
        out.warping = null;
        if (a.wr && (b.wr || hi === lo)) {
            var wr = out.ride || (out.ride = {}), k;
            for (k in a.wr) if (Object.prototype.hasOwnProperty.call(a.wr, k)) wr[k] = a.wr[k];
            wr.t = Math.min(a.wr.t + Math.max(0, t - a.t), P.warpLength() - 1e-6);
            P.warpPoint(wr, wr.t, out);
            out.warping = wr;
        }
        return out;
    }

    /* How fast the tape runs `t` seconds in: full speed until the cut, then
       easing down to SLOW over the last few units to the cup. Read off the
       ball's distance rather than the clock, so a long putt and a dropped wedge
       both slow down for the same part of the picture. */
    function rate(tape, t, ball) {
        var R = tune(tape.hole);
        if (t < tape.cutT) return 1;
        var cup = tape.hole.cup;
        var d = flat(ball.x - cup.x, ball.z - cup.z);
        var u = Math.max(0, Math.min(1, (R.SLOW_FROM - d) / (R.SLOW_FROM - R.SLOW_AT)));
        u = u * u * (3 - 2 * u);
        return 1 + (R.SLOW - 1) * u;
    }

    /* Where the cup camera may stand, best first, for a ball arriving from
       `from`. Beyond the cup and off to one side of the line in: far enough
       round that the flagstick is not between the camera and the ball, near
       enough to the line that the ball is still coming *at* the picture. Then
       wider, then square on, and the two straight ones last, because a ball
       rolling straight down the lens is a ball hidden behind the pin. Each is
       lifted clear of whatever ground is under it. */
    var ANGLES = [0.55, -0.55, 0.95, -0.95, 0.3, -0.3, 1.4, -1.4, 2.0, -2.0, 0, Math.PI];

    function seats(hole, from) {
        var R = tune(hole), cup = hole.cup;
        var dx = cup.x - from.x, dz = cup.z - from.z, d = flat(dx, dz);
        // A ball dropped straight in from above has no line in; the hole's own
        // line is the next best thing.
        if (d < 1e-3) { dx = cup.x - hole.tee.x; dz = cup.z - hole.tee.z; d = flat(dx, dz) || 1; }
        var ux = dx / d, uz = dz / d, out = [], i;
        for (i = 0; i < ANGLES.length; i++) {
            var c = Math.cos(ANGLES[i]), s = Math.sin(ANGLES[i]);
            var px = cup.x + (ux * c - uz * s) * R.SEAT_DIST;
            var pz = cup.z + (uz * c + ux * s) * R.SEAT_DIST;
            var top = P.surfaceTop(hole, px, pz);
            var ground = top ? Math.max(top.y, cup.y) : cup.y;
            out.push({ x: px, y: ground + R.SEAT_UP, z: pz });
        }
        return out;
    }

    /* Is this shot a close call at the cup, and when? Asked of the path flown
       ahead at the strike (game.js → pathOf), whose `touch` is every sample
       that knocked on the cup or the flagstick and `holed` the one that went
       in. Null for a tap-in and for a ball that is clearly missing. In the
       path's own seconds: `slow` to `end` is the part worth slowing down
       (`paceAt`), `done` when the cup has nothing more to show. */
    function closeCall(path, hole) {
        var K = C.CLOSE_UP, cup = hole && hole.cup, M = C.LONG_M, i, k;
        if (!K.ON || !cup || !path || path.n < 4) return null;
        var miss = K.MISS_M;
        if (!G3.realHole(hole)) {
            // Allow for the larger cup and ball in Worlds, keeping the same gap at the lip.
            if (!hole.place || !G3.longHole(hole) || path.end !== 'rest') return null;
            miss += (G3.holeR(hole) + G3.ballR(hole)) * M - C.REAL_M.CUP - C.REAL_M.BALL;
        }
        function off(j) { return flat(path.x[j] - cup.x, path.z[j] - cup.z) * M; }
        var touch = path.touch || [], key = -1, last, sunk = path.end === 'sunk', best = miss;
        if (off(0) < K.TAP_M || (!sunk && off(path.n - 1) > K.PAST_M)) return null;
        if (touch.length) { key = touch[0]; last = touch[touch.length - 1]; }
        else {
            for (i = 1; i < path.n; i++) {
                k = off(i);
                if (k < best && (path.y[i] - cup.y) * M < K.HIGH_M) { best = k; key = i; }
            }
            last = key;
        }
        if (sunk && key < 0) key = path.n - 1;
        if (key < 0) return null;
        if (sunk) last = path.holed >= 0 ? path.holed : path.n - 1;
        for (i = key; sunk && i > 0 && off(i - 1) < K.SLOW_M; i--);
        var dt = path.dt, slow = Math.max(0, key * dt - K.LEAD_T);
        // Even a fast pass needs the whole ramp before the closest sample.
        if (sunk) slow = Math.max(slow, i * dt);
        var done = last * dt + (sunk ? K.TAIL_T : K.MISS.HOLD_T);
        return { sunk: sunk, key: key, slow: slow, end: Math.min(done, slow + K.MOST_T), done: Math.min(done, slow + K.MOST_T * 1.5) };
    }
    // The share of the hole's pace it is shown at, `t` seconds into the shot.
    function paceAt(call, t) {
        var K = C.CLOSE_UP;
        function up(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
        var pace = call.sunk ? K.SLOW : K.MISS.PACE;
        var enter = call.sunk ? K.RAMP_T : K.MISS.IN_T, exit = call.sunk ? K.RAMP_T : K.MISS.OUT_T;
        return 1 - (1 - pace) * up((t - call.slow) / enter) * up((call.end + exit - t) / exit);
    }

    G3.replay = {
        closeCall: closeCall,
        paceAt: paceAt,
        begin: begin,
        record: record,
        finish: finish,
        playable: playable,
        length: length,
        sample: sample,
        along: along,
        rate: rate,
        seats: seats,
        cutTime: cutTime,
        tune: tune,
        worth: worth,
        BOUNCE: BOUNCE, LAND: LAND, RIM: RIM, SUNK: SUNK, WARP: WARP, OPEN: OPEN, OUT: OUT
    };

})(window.G3);
