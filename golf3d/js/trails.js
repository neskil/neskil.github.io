/* Ball trails: what a struck ball leaves behind it — the Pro Shop's fifth
   shelf (balls.js → TRAILS), worn on `save.trail` (v1.329.0, the owner:
   "add new category, ball trail? Could be fire, smoke, etc. … Standard is
   the white line").

   Pure, like celebrate.js: no three.js and no DOM, so tests.html can run
   every trail without a GPU. A trail is two things:

   - The ribbon: the streak render.js has drawn behind a flying ball since
     v1.218.0 (buildTrail). This file only says how wide it is, how long it
     lasts and what colour it is at each age (`ribbon`), and how far a sample
     jumps off its line (lightning's zigzag).
   - The particles: what pours off the ball (`start`, `emit`, `step`) —
     smoke, embers, drips, glitter. render.js draws them in the course as two
     point clouds built with the hole (additive light, and "matter" in normal
     blend), and the shop draws the same particles flat (game.js →
     drawTrailFrame, over `demo`).

   Sizes and speeds are in ball radii (`u`), so a trail keeps its shape
   behind the long game's bigger ball as well as behind a putt.

   The ribbon stays air-only for every trail (the owner, v1.302.0: "don't
   like this white line on the green"). A bought trail's particles still
   pour off a ball rolling along the ground, which is most of a mini golf
   shot, and the White Line has none. */
window.G3 = window.G3 || {};
(function (G3) {
    'use strict';

    var MAX_PARTS = 900;

    function hsv(h, s, v, o) {
        h = ((h % 1) + 1) % 1;
        var i = Math.floor(h * 6), f = h * 6 - i;
        var p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
        var r = [v, q, p, p, t, v][i % 6], g = [t, v, v, q, p, p][i % 6], b = [p, p, t, v, v, q][i % 6];
        o[0] = r; o[1] = g; o[2] = b;
        return o;
    }
    function set3(o, r, g, b) { o[0] = r; o[1] = g; o[2] = b; return o; }
    // A stable 0..1 for a number (a sample's birth time, a particle's seed).
    function hash1(x) {
        var s = Math.sin(x * 127.1 + 311.7) * 43758.5453;
        return s - Math.floor(s);
    }

    /* The trails. `width` is the ribbon's half-width at the head and `life`
       how long a sample of it lasts, in ball radii and seconds; `tint(f, t,
       seed, out)` its colour where `f` runs 1 at the head to 0 at the tail
       (render.js still darkens it by f² and by the ball's speed), and may set
       out[3] (a width factor) and out[4] (a sideways jump, in ball radii).
       `emit` are the particle sources, each spawning `rate` particles per
       ball radius travelled (or `perSec` a second) with:
         add    light (additive) or matter (normal blend; `soft` a puff,
                otherwise a glossy drop)
         life   seconds [min, max];  size, grow: diameter in u at birth, at death
         c0, c1 colour at birth and at death (or `hue` for a random one,
                `hueAlong` for one that walks the spectrum along the way)
         alpha, spread (u/s, random), inherit (share of the ball's velocity),
         grav   u/s², down positive (smoke rises on a negative one), drag 1/s
         bright (a hued one keeps its colour), blink (a slow twinkle),
         twinkle, floor (stops on the ground it was dropped on), helix,
         scatter (u off the line at birth, at random),
         shape (SHAPES: a bubble, a ghost, a pixel, a slip of paper; matter
                only, else a drop), sway (u/s from side to side),
         lanes (stripes side by side), cols + block (a colour at a time, a
                block of `block` radii each), grid (sits on squares this big),
         snapOff (gone all at once rather than faded), and
         minSec: a floor under the rate, so a slow putt still smokes */
    var STYLES = {
        'trail-classic': {
            width: 0.7, life: 0.4,
            tint: function (f, t, s, o) { return set3(o, 0.9, 0.95, 0.85); },
            emit: []
        },
        'trail-stardust': {
            width: 0.6, life: 0.45,
            tint: function (f, t, s, o) { return set3(o, 1.0, 0.82 + 0.1 * f, 0.42 + 0.3 * f); },
            emit: [
                { rate: 1.5, add: true, life: [0.7, 1.3], size: [0.9, 1.4], grow: 0.25,
                  c0: [1.0, 0.9, 0.55], c1: [1.0, 0.7, 0.3], alpha: 1, spread: 1.6, inherit: 0.05,
                  grav: 5, drag: 2.2, twinkle: true, white: 0.35, minSec: 12, scatter: 0.5 },
                // A golden haze along the way, so a putt leaves a streak of it.
                { rate: 1.6, add: true, life: [0.25, 0.35], size: [1.4, 1.7], grow: 0.4,
                  c0: [1.0, 0.8, 0.4], c1: [0.8, 0.5, 0.2], alpha: 0.5, spread: 0, inherit: 0,
                  grav: 0, drag: 0, minSec: 18 }
            ]
        },
        'trail-smoke': {
            width: 0.85, life: 0.3,
            tint: function (f, t, s, o) { return set3(o, 0.32, 0.32, 0.31); },
            emit: [
                { rate: 0.7, add: false, soft: true, life: [0.9, 1.5], size: [1.8, 2.4], grow: 4.2,
                  c0: [0.6, 0.6, 0.58], c1: [0.78, 0.78, 0.76], alpha: 0.6, spread: 2.0, inherit: 0.08,
                  grav: -3.5, drag: 1.6, minSec: 8 }
            ]
        },
        'trail-rainbow': {
            width: 0.35, life: 0.25,
            tint: function (f, t, s, o) { return set3(o, 0.5, 0.5, 0.5); },
            // Five stripes side by side, each its own colour: a rainbow, not a streak that changes.
            emit: [
                { rate: 11, add: true, life: [0.75, 0.9], size: [0.8, 0.8], grow: 0.75,
                  alpha: 1, spread: 0, inherit: 0, grav: 0, drag: 0, minSec: 60,
                  lanes: { gap: 0.52, cols: [[1.0, 0.16, 0.2], [1.0, 0.55, 0.08], [0.95, 0.9, 0.15], [0.15, 0.85, 0.3], [0.2, 0.45, 1.0]] } }
            ]
        },
        'trail-bubbles': {
            width: 0.4, life: 0.25,
            tint: function (f, t, s, o) { return set3(o, 0.45, 0.6, 0.7); },
            emit: [
                { rate: 0.55, add: false, shape: 'bubble', life: [0.9, 2.0], size: [0.9, 2.6], grow: 1.15,
                  c0: [0.72, 0.95, 1.0], c1: [0.85, 0.9, 1.0], alpha: 0.95, spread: 4.5, inherit: 0.12,
                  grav: -2.6, drag: 1.5, minSec: 7, scatter: 0.7, sway: 1.6, snapOff: true }
            ]
        },
        'trail-party': {
            width: 0.5, life: 0.25,
            tint: function (f, t, s, o) { return hsv(Math.floor(s * 14) * 0.19, 0.75, 1.0, o); },
            emit: [
                { rate: 1.9, add: false, shape: 'paper', life: [1.1, 1.9], size: [0.75, 1.15], grow: 1,
                  hue: true, bright: true, alpha: 1, spread: 9, inherit: 0.16, grav: 13, drag: 2.0, floor: true, minSec: 14 }
            ]
        },
        'trail-arcade': {
            width: 0.3, life: 0.2,
            tint: function (f, t, s, o) { return set3(o, 0.4, 0.5, 0.4); },
            // Everything sits on a grid of its own and moves a square at a time.
            emit: [
                { rate: 1.5, add: false, shape: 'pixel', life: [0.6, 1.3], size: [0.78, 0.78], grow: 1,
                  cols: [[1.0, 0.25, 0.35], [1.0, 0.82, 0.2], [0.3, 0.95, 0.45], [0.25, 0.7, 1.0], [0.8, 0.4, 1.0]], block: 3.2,
                  alpha: 1, spread: 1.6, inherit: 0, grav: 7, drag: 0.6, floor: true, minSec: 14, scatter: 0.9, grid: 0.8, snapOff: true }
            ]
        },
        'trail-haunted': {
            width: 0.7, life: 0.5,
            tint: function (f, t, s, o) { return set3(o, 0.42 + 0.1 * f, 0.3 + 0.2 * f, 0.75); },
            emit: [
                { rate: 0.2, add: false, shape: 'ghost', life: [1.3, 2.3], size: [2.4, 3.3], grow: 1.25,
                  c0: [0.96, 0.97, 1.0], c1: [0.8, 0.84, 1.0], alpha: 0.88, spread: 2.2, inherit: 0.1,
                  grav: -3.4, drag: 1.5, minSec: 2.2, scatter: 0.4, sway: 3.2 },
                { rate: 0.5, add: false, soft: true, life: [0.6, 1.0], size: [1.4, 1.9], grow: 2.6,
                  c0: [0.42, 0.34, 0.62], c1: [0.3, 0.26, 0.45], alpha: 0.4, spread: 1.2, inherit: 0.06,
                  grav: -1.5, drag: 1.8, minSec: 5 }
            ]
        },
        'trail-slime': {
            width: 0.8, life: 0.45,
            tint: function (f, t, s, o) { return set3(o, 0.32, 1.0, 0.22); },
            emit: [
                { rate: 0.45, add: false, life: [0.7, 1.1], size: [0.9, 1.5], grow: 0.9,
                  c0: [0.42, 0.95, 0.16], c1: [0.2, 0.6, 0.08], alpha: 1, spread: 1.2, inherit: 0.18,
                  grav: 42, drag: 0.6, floor: true, minSec: 5 },
                { rate: 0.8, add: true, life: [0.25, 0.45], size: [1.2, 1.6], grow: 0.3,
                  c0: [0.35, 1.0, 0.2], c1: [0.1, 0.5, 0.05], alpha: 0.7, spread: 0.8, inherit: 0.1,
                  grav: 0, drag: 2 }
            ]
        },
        'trail-helix': {
            width: 0.4, life: 0.35,
            tint: function (f, t, s, o) { return set3(o, 0.55, 0.45, 0.85); },
            emit: [
                { rate: 2.8, add: true, life: [0.55, 0.65], size: [1.25, 1.25], grow: 0.25,
                  alpha: 1, spread: 0, inherit: 0, grav: 0, drag: 0,
                  helix: { r: 1.3, turn: 0.55, cols: [[0.2, 0.9, 1.0], [1.0, 0.25, 0.85]] } }
            ]
        },
        'trail-fire': {
            width: 1.1, life: 0.35,
            tint: function (f, t, s, o) {
                // White-hot at the head, orange through the body, red at the tail.
                if (f > 0.7) set3(o, 1.0, 0.9 + 0.1 * (f - 0.7) / 0.3, 0.55 + 0.35 * (f - 0.7) / 0.3);
                else if (f > 0.35) set3(o, 1.0, 0.45 + 0.45 * (f - 0.35) / 0.35, 0.1 + 0.45 * (f - 0.35) / 0.35);
                else set3(o, 0.75 + 0.25 * f / 0.35, 0.12 + 0.33 * f / 0.35, 0.04 + 0.06 * f / 0.35);
                o[3] = 0.85 + 0.3 * hash1(s * 3.1 + Math.floor(t * 24));
                return o;
            },
            emit: [
                { rate: 0.45, add: false, soft: true, life: [0.7, 1.1], size: [1.4, 1.8], grow: 3.6,
                  c0: [0.16, 0.12, 0.1], c1: [0.3, 0.28, 0.27], alpha: 0.5, spread: 1.6, inherit: 0.06,
                  grav: -5, drag: 1.6, delay: 0.12 },
                { rate: 2.2, add: true, life: [0.28, 0.48], size: [2.0, 2.6], grow: 0.35,
                  c0: [1.0, 0.82, 0.38], c1: [0.9, 0.18, 0.04], alpha: 1, spread: 1.8, inherit: 0.2,
                  grav: -12, drag: 2, minSec: 50 },
                // The ball itself alight: a glow that rides with it.
                { perSec: 24, add: true, life: [0.08, 0.12], size: [3.0, 3.6], grow: 1.2,
                  c0: [1.0, 0.62, 0.18], c1: [0.9, 0.3, 0.05], alpha: 0.45, spread: 0, inherit: 0.9,
                  grav: 0, drag: 0 },
                { rate: 0.2, add: true, life: [0.6, 1.0], size: [0.35, 0.5], grow: 0.4,
                  c0: [1.0, 0.75, 0.3], c1: [1.0, 0.3, 0.05], alpha: 1, spread: 6, inherit: 0.15,
                  grav: 4, drag: 1.2, twinkle: true }
            ]
        },
        'trail-lightning': {
            width: 0.55, life: 0.35,
            tint: function (f, t, s, o) {
                var fl = 0.7 + 0.6 * hash1(Math.floor(t * 30) * 1.7);
                set3(o, (0.6 + 0.4 * f) * fl, (0.78 + 0.22 * f) * fl, fl);
                o[3] = 1;
                // The bolt re-forks twenty times a second; the head stays on the ball.
                o[4] = (hash1(s * 7.3 + Math.floor(t * 20) * 3.7) - 0.5) * 2.6 * Math.min(1, (1 - f) * 6);
                return o;
            },
            emit: [
                // The crackle: a scatter of hot points jumping about the line, gone at once.
                { rate: 4.0, add: true, life: [0.16, 0.3], size: [0.9, 1.3], grow: 0.5,
                  c0: [0.8, 0.9, 1.0], c1: [0.35, 0.5, 1.0], alpha: 1, spread: 0, inherit: 0,
                  grav: 0, drag: 0, minSec: 50, scatter: 0.9, twinkle: true },
                { rate: 0.8, add: true, life: [0.18, 0.38], size: [0.45, 0.6], grow: 0.3,
                  c0: [0.85, 0.92, 1.0], c1: [0.4, 0.55, 1.0], alpha: 1, spread: 9, inherit: 0.1,
                  grav: 26, drag: 1.5 },
                { perSec: 16, add: true, life: [0.08, 0.14], size: [3.4, 4.4], grow: 1.2,
                  c0: [0.55, 0.7, 1.0], c1: [0.3, 0.4, 1.0], alpha: 0.6, spread: 0, inherit: 0.6,
                  grav: 0, drag: 0 }
            ]
        }
    };

    // What TRAIL_FS_MATTER (render.js) and game.js → drawTrailFrame draw a particle as. 5 and 6 are paper, turned.
    var SHAPES = { bubble: 1, ghost: 2, pixel: 3, paper: 4 };

    function style(id) { return STYLES[id] || STYLES['trail-classic']; }

    var _rib = [0, 0, 0, 1, 0];
    /* The ribbon at one sample: [r, g, b, width factor, sideways jump in u].
       The array is reused; copy what is kept. */
    function ribbon(id, f, t, seed, out) {
        var o = out || _rib;
        o[3] = 1; o[4] = 0;
        style(id).tint(f, t, seed || 0, o);
        return o;
    }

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
            sway: e.sway || 0, ph: e.sway || e.shape === 'paper' ? rnd(fx) * 6.283 : 0, grid: e.grid || 0, off: !!e.snapOff,
            grav: e.grav || 0, drag: e.drag || 0, a: e.alpha === undefined ? 1 : e.alpha,
            tw: e.twinkle || e.blink ? rnd(fx) * 6.283 : -1, slow: !!e.blink,
            floor: e.floor && floor !== null && floor !== undefined ? floor : null,
            ox: x, oy: y, oz: z, os: 0, or: 1, og: 1, ob: 1, oa: 0
        };
        p.s1 = p.s0 * (e.grow === undefined ? 1 : e.grow);
        if (e.hue || e.hueAlong) {
            var h = hsv(e.hueAlong ? dist * e.hueAlong : rnd(fx), 0.8, 1, [0, 0, 0]);
            p.c0 = h; p.c1 = e.bright ? h : [h[0] * 0.6, h[1] * 0.6, h[2] * 0.6];
        } else if (e.cols) {
            p.c0 = p.c1 = e.cols[Math.floor(dist / e.block) % e.cols.length];
        } else {
            p.c0 = e.c0 || [1, 1, 1]; p.c1 = e.c1 || p.c0;
            if (e.white && rnd(fx) < e.white) { p.c0 = [1, 1, 1]; p.c1 = [0.85, 0.9, 1]; }
        }
        if (e.scatter) {
            var sc = e.scatter * u;
            p.x += (rnd(fx) - 0.5) * 2 * sc; p.y += (rnd(fx) - 0.5) * sc; p.z += (rnd(fx) - 0.5) * 2 * sc;
        }
        if (e.helix || e.lanes) {
            var sl = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
            var dx = vx / sl, dy = vy / sl, dz = vz / sl;
            // n1 = d × up (or × x when flying straight up), n2 = n1 × d
            var n1x = -dz, n1y = 0, n1z = dx, nl = Math.sqrt(n1x * n1x + n1z * n1z);
            if (nl < 1e-3) { n1x = 0; n1y = dz; n1z = -dy; nl = Math.sqrt(n1y * n1y + n1z * n1z) || 1; }
            n1x /= nl; n1y /= nl; n1z /= nl;
            var n2x = n1y * dz - n1z * dy, n2y = n1z * dx - n1x * dz, n2z = n1x * dy - n1y * dx;
            if (e.lanes) {
                // Side by side, tipped half over: it reads from behind the ball and from the side.
                var lane = fx.lane = ((fx.lane || 0) + 1) % e.lanes.cols.length;
                var w = ((e.lanes.cols.length - 1) / 2 - lane) * e.lanes.gap * u * 0.7071;
                p.x += (n1x + n2x) * w; p.y += (n1y + n2y) * w; p.z += (n1z + n2z) * w;
                p.c0 = p.c1 = e.lanes.cols[lane];
                fx.parts.push(p);
                return;
            }
            // Two strands round the line of flight, a half turn apart.
            var strand = fx.strand = (fx.strand || 0) ^ 1;
            var ph = dist * e.helix.turn + strand * Math.PI;
            var r = e.helix.r * u, c = Math.cos(ph) * r, s = Math.sin(ph) * r;
            p.x += n1x * c + n2x * s; p.y += n1y * c + n2y * s; p.z += n1z * c + n2z * s;
            p.c0 = e.helix.cols[strand]; p.c1 = p.c0;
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
            if (p.tw >= 0) fade *= p.slow ? 0.5 + 0.5 * Math.sin(p.age * 5 + p.tw) : 0.55 + 0.45 * Math.sin(p.age * 26 + p.tw);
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
            if (p.kind === 4) p.shape = 4 + (p.landed ? Math.floor(p.ph) % 3 : Math.floor(p.age * 9 + p.ph) % 3);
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
       of PERIOD seconds. The ribbon is sampled only while it is in the air,
       as on the course. */
    var PERIOD = 3.0, FLY = 1.35, ROLL = 1.0, DEMO_U = 0.55;
    function demo(id) {
        return { id: id, t: 0, fx: start(id), hist: [], ball: { x: -12, y: DEMO_U, z: 0 }, air: true, clock: 0, u: DEMO_U };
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
            d.fx = start(d.id); d.hist = [];
        }
        var b = demoPos(d.t, d.ball);
        d.air = b.air;
        if (b.air) d.hist.unshift({ x: b.x, y: b.y, z: b.z, t: d.clock });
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
        ribbon: ribbon,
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
