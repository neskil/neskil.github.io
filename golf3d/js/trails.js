/* Ball trails: what a struck ball leaves behind it — the Pro Shop's fifth
   shelf (balls.js → TRAILS), worn on `save.trail`.

   Pure, like celebrate.js: no three.js and no DOM, so tests.html can run
   every trail without a GPU. A trail is two things:

   - The lines: one to six fine strands drawn along the way the ball came
     (render.js drawTrail; the shop's game.js → drawTrailFrame). This file
     says where each runs beside the ball's path, how wide it is and what
     colour, at each age (`strand`). They are the trail (the owner,
     2026-12-26: "The trails should have some more refined and subtle. More
     like … line"), so a trail is told from its neighbours by how its line is
     drawn, not by what is thrown off it.
   - A few particles, where the trail needs them (`start`, `emit`, `step`): a
     glint, an ember, a drip. Sparse, and small beside the ball.

   Sizes and speeds are in ball radii (`u`), so a trail keeps its shape
   behind the long game's bigger ball as well as behind a putt.

   The White Line stays off the ground (the owner, v1.302.0: "don't like this
   white line on the green"). A bought trail's lines run along the ground too,
   which is most of a mini golf shot. */
window.G3 = window.G3 || {};
(function (G3) {
    'use strict';

    var MAX_PARTS = 900;

    // A stable 0..1 for a number (a sample's birth time, a particle's seed).
    function hash1(x) {
        var s = Math.sin(x * 127.1 + 311.7) * 43758.5453;
        return s - Math.floor(s);
    }

    function mix(a, b, k) { return a + (b - a) * k; }
    // A smooth 0..1 that wanders along x.
    function drift(x) {
        var i = Math.floor(x), f = x - i;
        f = f * f * (3 - 2 * f);
        return mix(hash1(i), hash1(i + 1), f);
    }

    /* The trails. `strands` lines of `life` seconds each; `occ` how solid
       they are (1 paint, less is light that lets the sky through); `ground`
       false keeps them off the ground. `line(j, f, t, w, b, o)` draws strand
       `j` at one sample: `f` runs 1 at the ball to 0 at the tail, `t` the
       clock, `w` how far along the shot it was laid (ball radii, but never
       more than PACE a second, so a pattern along it is as fine behind a
       drive as behind a putt), `b` when it was laid. It fills
         o[0..2] colour, o[3] half-width in ball radii, o[4] alpha,
         o[5] sideways and o[6] upwards off the ball's path, in ball radii,
         o[7] how tall a curtain hangs up from it (0: a line)
       At the ball (f = 1) every strand is on it, within a radius.

       `emit` are the particle sources, each spawning `rate` particles per
       ball radius travelled (or `perSec` a second) with:
         add    light or matter (`soft` a puff, otherwise a glossy drop)
         life   seconds [min, max];  size, grow: diameter in u at birth, at death
         c0, c1 colour at birth and at death
         alpha, spread (u/s, random), inherit (share of the ball's velocity),
         grav   u/s², down positive (smoke rises on a negative one), drag 1/s
         twinkle, floor (stops on the ground it was dropped on),
         scatter (u off the line at birth, at random),
         shape (SHAPES: a bubble, a pixel; matter only, else a drop),
         sway (u/s from side to side),
         cols + block (a colour at a time, a block of `block` radii each),
         grid (sits on squares this big), snapOff (gone all at once rather
         than faded), and minSec: a floor under the rate, for a slow putt */
    var PACE = 46;
    var RAIN = [[0.93, 0.27, 0.27], [0.97, 0.60, 0.20], [0.95, 0.85, 0.30], [0.35, 0.76, 0.42], [0.30, 0.52, 0.93]];
    var PAPER = [[0.96, 0.36, 0.48], [0.98, 0.80, 0.30], [0.30, 0.68, 0.92]];
    function put(o, r, g, b, w, a, side, up) {
        o[0] = r; o[1] = g; o[2] = b; o[3] = w; o[4] = a; o[5] = side || 0; o[6] = up || 0; o[7] = 0;
        return o;
    }
    var STYLES = {
        'trail-classic': {
            strands: 1, life: 0.5, occ: 0.9, ground: false,
            line: function (j, f, t, w, b, o) { return put(o, 0.96, 0.97, 0.92, 0.17 * (0.35 + 0.65 * f), 0.8 * f); },
            emit: []
        },
        'trail-stardust': {
            strands: 1, life: 0.8, occ: 0.75,
            line: function (j, f, t, w, b, o) { return put(o, 1.0, 0.80, 0.40, 0.13 * (0.4 + 0.6 * f), 0.9 * f); },
            emit: [
                { rate: 0.22, add: true, life: [0.7, 1.4], size: [0.55, 0.9], grow: 0.4,
                  c0: [1.0, 0.88, 0.55], c1: [1.0, 0.72, 0.34], alpha: 1, spread: 0.7, inherit: 0.02,
                  grav: 1.6, drag: 2.2, twinkle: true, minSec: 7, scatter: 0.3 }
            ]
        },
        // Red wool, sewn: over and under, and a stitch at a time.
        'trail-stitch': {
            strands: 1, life: 1.0, occ: 1,
            line: function (j, f, t, w, b, o) {
                var k = (w / 5) % 1, on = Math.min(1, Math.max(0, Math.min(k, 0.64 - k) * 9));
                return put(o, 0.86, 0.17, 0.20, 0.17, on * Math.min(1, f * 4), 0, 0.22 * Math.sin(k / 0.64 * Math.PI) * on * (1 - f * f));
            },
            emit: []
        },
        // One thread off the ball that loosens, curls and thins, as smoke off a stick of incense does.
        'trail-smoke': {
            strands: 2, life: 1.25, occ: 1,
            line: function (j, f, t, w, b, o) {
                var g = 1 - f, s = j ? -1 : 1, c = mix(0.52, 0.80, g);
                return put(o, c, c, c * 1.01, 0.13 + 0.62 * g * drift(w * 0.12 + j * 7), 0.62 * f * Math.min(1, 0.25 + g * 6),
                    g * 1.7 * Math.sin(w * 0.27 + t * 0.9 + j * 1.9) * s, g * (1.0 + 1.1 * Math.sin(w * 0.21 - t * 1.2 + j * 2.6)));
            },
            emit: []
        },
        // Two fine lines off the wing tips, drawing apart as they fade.
        'trail-vapour': {
            strands: 2, life: 1.15, occ: 0.95,
            line: function (j, f, t, w, b, o) {
                var g = 1 - f;
                return put(o, 0.95, 0.97, 1.0, 0.09 + 0.26 * g, 0.85 * f * f, (j ? -1 : 1) * (0.62 + 0.5 * g), 0.10 * g * Math.sin(w * 0.2 + j));
            },
            emit: []
        },
        'trail-rainbow': {
            strands: 5, life: 0.95, occ: 1,
            line: function (j, f, t, w, b, o) {
                var c = RAIN[j], x = (2 - j) * 0.235 * (0.35 + 0.65 * Math.min(1, (1 - f) * 5));
                return put(o, c[0], c[1], c[2], 0.135, 0.9 * Math.min(1, f * 1.7), x * 0.7, x * 0.7);
            },
            emit: []
        },
        'trail-bubbles': {
            strands: 1, life: 0.6, occ: 0.8,
            line: function (j, f, t, w, b, o) { return put(o, 0.72, 0.90, 1.0, 0.09, 0.7 * f, 0, 0); },
            emit: [
                { rate: 0.13, add: false, shape: 'bubble', life: [0.8, 1.7], size: [0.6, 1.35], grow: 1.15,
                  c0: [0.72, 0.95, 1.0], c1: [0.85, 0.9, 1.0], alpha: 0.95, spread: 1.4, inherit: 0.04,
                  grav: -2.0, drag: 1.8, minSec: 5, scatter: 0.3, sway: 1.1, snapOff: true }
            ]
        },
        // A string of it, sagging and beading as it stretches, and a drip now and then.
        'trail-slime': {
            strands: 1, life: 0.9, occ: 1,
            line: function (j, f, t, w, b, o) {
                var g = 1 - f, bead = drift(w * 0.42);
                return put(o, 0.36, 0.80, 0.14, (0.10 + 0.24 * bead * bead) * (0.35 + 0.65 * f), Math.min(1, f * 3), 0, -g * g * (0.8 + 1.8 * bead));
            },
            emit: [
                { rate: 0.09, add: false, life: [0.6, 1.0], size: [0.35, 0.65], grow: 0.9,
                  c0: [0.42, 0.88, 0.16], c1: [0.24, 0.62, 0.08], alpha: 1, spread: 0.6, inherit: 0.1,
                  grav: 38, drag: 0.6, floor: true, minSec: 4 }
            ]
        },
        // Three paper streamers, curling round the line and turning edge-on as they go.
        'trail-party': {
            strands: 3, life: 1.05, occ: 1,
            line: function (j, f, t, w, b, o) {
                var c = PAPER[j], g = 1 - f, a = w * 0.42 + j * 2.094, r = 0.25 + 0.75 * Math.min(1, g * 2.5), turn = Math.cos(a * 1.5 + j);
                var lit = 0.72 + 0.28 * Math.abs(turn);
                return put(o, c[0] * lit, c[1] * lit, c[2] * lit, 0.05 + 0.16 * Math.abs(turn), Math.min(1, f * 3),
                    Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8 - g * g * 1.2);
            },
            emit: []
        },
        // Ink off a loaded brush: it swells, runs thin and splits, with a red hairline beside it.
        'trail-ink': {
            strands: 3, life: 1.0, occ: 1,
            line: function (j, f, t, w, b, o) {
                var g = 1 - f, n = drift(w * 0.13), wide = 0.09 + 0.30 * n * n;
                if (j === 2) return put(o, 0.80, 0.16, 0.13, 0.045, 0.9 * Math.min(1, f * 2.2), 0.42 * Math.min(1, g * 6), 0.42 * Math.min(1, g * 6));
                var gap = wide * 0.75 * Math.max(0, 0.45 - n) * 2.2;
                return put(o, 0.07, 0.075, 0.10, wide * (gap > 0.02 ? 0.5 : 0.8) * (0.5 + 0.5 * f), 0.94 * Math.min(1, f * 2.2),
                    (j ? -1 : 1) * gap, (j ? 1 : -1) * gap);
            },
            emit: []
        },
        'trail-arcade': {
            strands: 0, life: 0.2, occ: 1,
            line: function (j, f, t, w, b, o) { return put(o, 1, 1, 1, 0.1, 0); },
            // One pixel wide, a square at a time.
            emit: [
                { rate: 2.2, add: false, shape: 'pixel', life: [0.75, 0.95], size: [0.44, 0.44], grow: 1,
                  cols: [[0.95, 0.27, 0.36], [0.98, 0.80, 0.24], [0.33, 0.85, 0.47], [0.28, 0.66, 0.96]], block: 6,
                  alpha: 1, spread: 0, inherit: 0, grav: 0, drag: 0, floor: true, minSec: 14, grid: 0.5, snapOff: true }
            ]
        },
        'trail-helix': {
            strands: 2, life: 0.95, occ: 0.85,
            line: function (j, f, t, w, b, o) {
                var a = w * 0.52 + j * Math.PI, r = 0.62 * Math.min(1, 0.4 + (1 - f) * 5), near = 0.72 + 0.28 * Math.sin(a);
                return put(o, (j ? 1.0 : 0.16) * near, (j ? 0.26 : 0.86) * near, (j ? 0.78 : 0.98) * near, 0.115, 0.95 * Math.min(1, f * 1.8),
                    Math.cos(a) * r, Math.sin(a) * r);
            },
            emit: []
        },
        // A wire drawn out of the fire: white at the ball, cooling to a red thread, then a wisp.
        'trail-fire': {
            strands: 2, life: 1.0, occ: 0.85,
            line: function (j, f, t, w, b, o) {
                var g = 1 - f;
                if (j) return put(o, 0.24, 0.21, 0.20, 0.10 + 0.4 * g, 0.5 * Math.max(0, Math.min(1, (g - 0.4) * 4)) * Math.min(1, f * 3),
                    0.4 * g * Math.sin(w * 0.13 + t), g * g * 1.6);
                var k = Math.min(1, g / 0.62), lick = 0.8 + 0.4 * hash1(Math.floor(w * 0.8) + Math.floor(t * 18));
                return put(o, mix(1.6, 0.62, k * k), k < 0.45 ? mix(1.35, 0.55, k / 0.45) : mix(0.55, 0.05, (k - 0.45) / 0.55), k < 0.45 ? mix(0.9, 0.12, k / 0.45) : mix(0.12, 0.02, (k - 0.45) / 0.55),
                    mix(0.34, 0.07, Math.sqrt(k)) * lick, 1 - Math.pow(k, 4));
            },
            emit: [
                { rate: 0.10, add: true, life: [0.5, 0.9], size: [0.22, 0.34], grow: 0.4,
                  c0: [1.0, 0.75, 0.32], c1: [1.0, 0.28, 0.05], alpha: 1, spread: 3.2, inherit: 0.1,
                  grav: -1.5, drag: 1.4, twinkle: true, minSec: 5 }
            ]
        },
        /* The northern lights: a bright hem along the way the ball came, and
           a curtain of green going to violet hanging up from it, folding. */
        'trail-aurora': {
            strands: 3, life: 1.25, occ: 0.7,
            line: function (j, f, t, w, b, o) {
                var g = 1 - f, open = Math.min(1, g * 3.2), wave = open * 0.9 * Math.sin(w * 0.10 + t * 1.5 + j * 0.8);
                if (j === 0) { put(o, 0.42, 1.0, 0.66, 0.09, 0.95 * Math.min(1, f * 1.6), wave, 0); return o; }
                var ray = 0.55 + 0.45 * drift(w * 0.55 + t * 2.2 + j * 31);
                put(o, j === 1 ? 0.22 : 0.62, j === 1 ? 0.95 : 0.34, j === 1 ? 0.58 : 0.95, 0.1, (j === 1 ? 0.8 : 0.5) * ray * open * Math.min(1, f * 1.6), wave, 0);
                o[7] = (j === 1 ? 2.3 : 3.6) * open * (0.75 + 0.25 * ray);
                return o;
            },
            emit: []
        },
        // A bolt that strikes again twenty times a second, and a fork off it.
        'trail-lightning': {
            strands: 2, life: 0.6, occ: 0.7,
            line: function (j, f, t, w, b, o) {
                var n = Math.floor(t * 20) * 3.7 + j * 17, k = Math.floor(w * 0.5), off = Math.min(1, (1 - f) * 5) * (j ? 1.5 : 0.75);
                var fl = 0.75 + 0.5 * hash1(n), fork = j ? (hash1(Math.floor(w * 0.09) + n) > 0.55 ? 0.7 : 0) : 1;
                return put(o, 0.80 * fl, 0.90 * fl, 1.25 * fl, j ? 0.05 : 0.10, fork * Math.min(1, f * 1.8),
                    (hash1(k * 7.3 + n) - 0.5) * 2 * off, (hash1(k * 3.1 + n + 5) - 0.5) * 2 * off);
            },
            emit: [
                { rate: 0.12, add: true, life: [0.15, 0.32], size: [0.24, 0.34], grow: 0.4,
                  c0: [0.85, 0.92, 1.0], c1: [0.45, 0.6, 1.0], alpha: 1, spread: 8, inherit: 0.1,
                  grav: 22, drag: 1.5, minSec: 6 }
            ]
        }
    };

    // What render.js (SPRITE_FS) and game.js → drawTrailShape draw a particle as, beyond a drop.
    var SHAPES = { bubble: 1, pixel: 3 };

    function style(id) { return STYLES[id] || STYLES['trail-classic']; }

    var _line = [0, 0, 0, 0, 0, 0, 0, 0];
    /* Strand `j` of the trail at one sample; see STYLES. The array is reused:
       copy what is kept. */
    function strand(id, j, f, t, way, born, out) {
        return style(id).line(j, f, t, way, born, out || _line);
    }
    // How much further along the pattern `d` ball radii in `dt` seconds takes it.
    function pace(d, dt) { return Math.min(d, PACE * dt); }

    function start(id) {
        return { id: id, st: style(id), parts: [], acc: [], last: null, dist: 0, rs: 12345, hold: 0 };
    }

    function rnd(fx) {
        fx.rs = (fx.rs * 16807) % 2147483647;
        return (fx.rs - 1) / 2147483646;
    }
    function range(fx, a) { return a[0] + (a[1] - a[0]) * rnd(fx); }

    // Anything cut off from the last frame (a bounce off a break, a pipe):
    // the next emit starts afresh rather than strewing a line across the gap.
    function lift(fx) { if (fx) fx.last = null; }

    function spawn(fx, e, x, y, z, vx, vy, vz, u, floor, dist) {
        if (fx.parts.length >= MAX_PARTS) return;
        var ang = rnd(fx) * Math.PI * 2, el = (rnd(fx) - 0.5) * Math.PI, sp = (e.spread || 0) * rnd(fx);
        var p = {
            x: x, y: y, z: z,
            vx: vx * (e.inherit || 0) + Math.cos(ang) * Math.cos(el) * sp * u,
            vy: vy * (e.inherit || 0) + Math.sin(el) * sp * u,
            vz: vz * (e.inherit || 0) + Math.sin(ang) * Math.cos(el) * sp * u,
            age: -(e.delay || 0), life: range(fx, e.life), u: u,
            s0: range(fx, e.size), add: !!e.add, soft: !!e.soft, kind: SHAPES[e.shape] || 0, shape: SHAPES[e.shape] || 0,
            sway: e.sway || 0, ph: e.sway ? rnd(fx) * 6.283 : 0, grid: e.grid || 0, off: !!e.snapOff,
            grav: e.grav || 0, drag: e.drag || 0, a: e.alpha === undefined ? 1 : e.alpha,
            tw: e.twinkle ? rnd(fx) * 6.283 : -1,
            floor: e.floor && floor !== null && floor !== undefined ? floor : null,
            ox: x, oy: y, oz: z, os: 0, or: 1, og: 1, ob: 1, oa: 0
        };
        p.s1 = p.s0 * (e.grow === undefined ? 1 : e.grow);
        if (e.cols) p.c0 = p.c1 = e.cols[Math.floor(dist / e.block) % e.cols.length];
        else { p.c0 = e.c0 || [1, 1, 1]; p.c1 = e.c1 || p.c0; }
        if (e.scatter) {
            var sc = e.scatter * u;
            p.x += (rnd(fx) - 0.5) * 2 * sc; p.y += (rnd(fx) - 0.5) * sc; p.z += (rnd(fx) - 0.5) * 2 * sc;
        }
        fx.parts.push(p);
    }

    /* The ball, this frame: where it is (world units), how big a ball radius
       is there (`u`), and the ground under it if it is rolling (`floor`, or
       null in the air). Particles are laid along the way it came since the
       last frame, so a drive strews them evenly rather than in clumps. */
    function emit(fx, dt, x, y, z, u, floor) {
        if (!fx) return;
        var em = fx.st.emit;
        if (!em.length || !(u > 0)) { fx.last = null; return; }
        var L = fx.last;
        fx.last = { x: x, y: y, z: z };
        if (!L || !(dt > 0)) return;
        var dx = x - L.x, dy = y - L.y, dz = z - L.z;
        var d = Math.sqrt(dx * dx + dy * dy + dz * dz) / u;
        if (d > 80) return;                     // a teleport, not a shot
        var vx = dx / dt, vy = dy / dt, vz = dz / dt;
        for (var i = 0; i < em.length; i++) {
            var e = em[i];
            fx.acc[i] = (fx.acc[i] || 0) + (e.perSec ? e.perSec * dt : Math.max(d * e.rate, (e.minSec || 0) * dt));
            var n = Math.min(40, Math.floor(fx.acc[i]));
            fx.acc[i] -= n;
            for (var k = 0; k < n; k++) {
                var f = e.perSec ? 1 : (k + rnd(fx)) / n;
                spawn(fx, e, L.x + dx * f, L.y + dy * f, L.z + dz * f, vx, vy, vz, u, floor,
                    fx.dist + d * f);
            }
        }
        fx.dist += d;
    }

    // Moves every particle on and works out what it looks like now (o*).
    function step(fx, dt) {
        if (!fx) return 0;
        var ps = fx.parts, keep = 0;
        fx.t = (fx.t || 0) + dt;
        for (var i = 0; i < ps.length; i++) {
            var p = ps[i];
            p.age += dt;
            if (p.age >= p.life) continue;
            if (p.age < 0) { p.oa = 0; ps[keep++] = p; continue; }
            var dr = Math.exp(-p.drag * dt);
            p.vx *= dr; p.vz *= dr; p.vy *= dr;
            p.vy -= p.grav * p.u * dt;
            p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
            if (p.floor !== null && p.y < p.floor) {
                // A drop that lands spreads into a splat and stays put.
                p.y = p.floor; p.vx = p.vy = p.vz = 0; p.grav = 0;
                if (!p.landed) { p.landed = true; p.s1 = p.kind ? p.s1 : Math.max(p.s1, p.s0 * 1.6); }
            }
            var k = p.age / p.life;
            var fade = Math.min(1, p.age * 12) * (k < 0.6 || p.off ? 1 : 1 - (k - 0.6) / 0.4);
            if (p.tw >= 0) fade *= 0.55 + 0.45 * Math.sin(p.age * 26 + p.tw);
            p.ox = p.x; p.oy = p.y; p.oz = p.z;
            if (p.sway) {
                var sw = Math.sin(p.age * 3.2 + p.ph) * p.sway * p.u * 0.3 * Math.min(1, p.age * 2);
                p.ox += sw; p.oz += sw * 0.6;
            }
            if (p.grid) {
                var gd = p.grid * p.u;
                p.ox = Math.round(p.ox / gd) * gd; p.oz = Math.round(p.oz / gd) * gd;
                p.oy = p.floor === null ? Math.round(p.oy / gd) * gd : p.floor + Math.max(0, Math.round((p.oy - p.floor) / gd)) * gd;
            }
            p.os = (p.s0 + (p.s1 - p.s0) * k) * p.u;
            p.or = p.c0[0] + (p.c1[0] - p.c0[0]) * k;
            p.og = p.c0[1] + (p.c1[1] - p.c0[1]) * k;
            p.ob = p.c0[2] + (p.c1[2] - p.c0[2]) * k;
            p.oa = p.a * Math.max(0, fade);
            ps[keep++] = p;
        }
        ps.length = keep;
        return keep;
    }

    /* The shop's picture of a trail (game.js → drawTrailFrame): a ball of
       radius DEMO_U chipped from the left, landing and rolling out, on a loop
       of PERIOD seconds, its lines sampled as render.js samples them. */
    var PERIOD = 3.0, FLY = 1.35, ROLL = 1.0, DEMO_U = 0.55;
    function demo(id) {
        return { id: id, t: 0, fx: start(id), hist: [], way: 0, ball: { x: -12, y: DEMO_U, z: 0 }, air: true, clock: 0, u: DEMO_U };
    }
    function demoPos(t, o) {
        if (t < FLY) {
            var s = t / FLY;
            o.x = -12 + 15 * s; o.y = DEMO_U + 34 * s * (1 - s); o.z = -2 + 2 * s; o.air = true;
        } else {
            var r = Math.min(1, (t - FLY) / ROLL), e = 1 - (1 - r) * (1 - r);
            o.x = 3 + 7 * e; o.y = DEMO_U; o.z = 0; o.air = false;
            o.moving = r < 0.97;
        }
        if (t < FLY) o.moving = true;
        return o;
    }
    function stepDemo(d, dt) {
        d.t += dt; d.clock += dt;
        if (d.t >= PERIOD) {
            d.t -= PERIOD;
            d.fx = start(d.id); d.hist = []; d.way = 0;
        }
        var b = demoPos(d.t, d.ball), h = d.hist[0];
        d.air = b.air;
        if (b.moving && (b.air || style(d.id).ground !== false)) {
            if (h) d.way += pace(Math.sqrt((b.x - h.x) * (b.x - h.x) + (b.y - h.y) * (b.y - h.y) + (b.z - h.z) * (b.z - h.z)) / DEMO_U, dt);
            d.hist.unshift({ x: b.x, y: b.y, z: b.z, t: d.clock, w: d.way });
        }
        if (d.hist.length > 90) d.hist.length = 90;
        if (b.moving) emit(d.fx, dt, b.x, b.y, b.z, DEMO_U, b.air ? null : 0);
        else lift(d.fx);
        step(d.fx, dt);
        return d;
    }
    // A still of the demo at `t` seconds in, for a card on the shelf.
    function peekDemo(id, t) {
        var d = demo(id), n = Math.round((t === undefined ? 1.05 : t) * 60);
        for (var i = 0; i < n; i++) stepDemo(d, 1 / 60);
        return d;
    }

    G3.trails = {
        ids: Object.keys(STYLES),
        style: style,
        strand: strand,
        pace: pace,
        start: start,
        emit: emit,
        lift: lift,
        step: step,
        demo: demo,
        stepDemo: stepDemo,
        peekDemo: peekDemo,
        PERIOD: PERIOD,
        MAX_PARTS: MAX_PARTS
    };
})(window.G3);
