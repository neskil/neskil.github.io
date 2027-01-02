/* Fifteen courses of six holes, as data.

   A hole is a set of pads (the ground), a set of walls (things that bounce),
   a set of water rectangles (things that punish), a tee and a cup. Everything
   else — where the rails go, how high the cup sits, where the camera should
   look — is derived below, because a hole that has to repeat itself is a hole
   that will one day disagree with itself.

   Three of the fifteen courses are classic mini golf, six are adventure
   golf (machines to time and floors that play back) and six are the long game — tee, fairway, rough, sand,
   trees, green — authored through `bands` and `tree` rather than a hole at a
   time; see the comment above them. They use the same pads, the same walls
   and the same solver as everything else, which is the point: a parkland hole
   is not a different game, it is the same one written wider.

   ── two rules about the order things are in ──

   **A course gets harder as you play it.** Hole one introduces something, the
   middle of the card develops it, and the sixth asks for all of it at once —
   so a course is not six variations on a theme, it is a climb. That is why the
   holes are in the order they are written in rather than the order they were
   built in, and why moving one is a change to the course rather than a tidy-up.
   The same rule runs across a group: the three classic courses are in order of
   how much they ask for, and so are the adventure and the long ones (the
   adventure shelf in two runs: the three machine courses, then the three
   floor courses).

   **A hole is not the hole beside it.** Ninety holes on one list is
   ninety chances to write the same corridor again, and the way out is the
   plan rather than the furniture: a hole that turns, a hole that goes round
   something, a hole played over a corner, a hole with two ways to the green
   and a reason to pick one. If a new hole's plan can be described as "a lane
   with an X in the middle", it needs a different X *and* a different lane.

     pad     an axis-aligned patch of ground, flat or tilted. `kind` picks the
             friction: green (quickest), fairway (mown longer, so a driver
             runs about a fifth less), wood (bridges: slick), sand (a bunker
             eats a shot), rough. Pads do not overlap unless one is a bridge
             clearly above another.
     wall    a box with a base and a height. `yaw` turns it, `move` slides it
             on a sine, `spin` rotates it. A ball higher than the top flies
             over; a ball under the base rolls beneath.
     water   a rectangle with a surface height. There is no pad above it, so
             the ball falls in and splashes: one stroke, replay the shot.

   Rails are generated, not authored. `enclose()` walks the boundary of the
   pad union and puts a rail on every edge that does not have a neighbouring
   pad at the same height — so a hole is drawn by listing its floor, and the
   fences follow. Where a hole wants an open edge (a shoreline, a ledge, a
   drop) it lists a `gaps` rectangle and no rail is built inside it.

   Three rules a new hole has to respect, all asserted in tests.html rather
   than left to memory:

   - No wall thinner than 0.24 units. Substepping caps ball travel at half a
     radius (0.08) per step, which is what stops the ball tunnelling. A
     thinner wall is outside that guarantee.
   - A moving gate or a spinning blade must always leave a gap wider than the
     ball. It is easy to write an amplitude that seals the hole shut at one
     phase of the sine and only fails for players with bad timing; the bot in
     tests.html plays every hole with random timing and will not finish one
     that can be closed.
   - A hole flagged `needsLoft` has to stay unplayable along the floor. The
     bot replays those with the lofted clubs taken out of the bag and has to
     fail; a rail that shrinks or a step that flattens would otherwise quietly
     open a ground route and nobody would notice the hole had lost its point.
     Holes without the flag are free to have a flat answer, and several
     deliberately do. */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;

    /* ── authoring helpers ──────────────────────────────────────────────── */

    // A strip of floor with a fan at one side of it: `way` 1 blows towards +x, -1 the other way,
    // and always a little up the hole, so a ball held against a kerb slides out of the air;
    // `a` is how hard and `v` how fast the air is (physics.js "a fan").
    function breeze(x, z, w, d, way, a, v) {
        var p = pad(x, z, w, d);
        p.wind = { x: way * 0.94, z: 0.34, a: a, v: v };
        return p;
    }

    function pad(x, z, w, d, y, kind, sx, sz) {
        return { x: x, z: z, w: w, d: d, y: y || 0, kind: kind || 'green', sx: sx || 0, sz: sz || 0 };
    }

    /* A wall, and the three ways it is allowed to move: `move` slides it,
       `spin` turns it round, `swing` sweeps it between two angles and rests at
       each. All three are options here because all three are things the solver
       reads off a wall — flipper() below is a nicer way to say the third, not
       the only way. It was the only way, which meant a hole editor writing a
       wall out longhand could say two of the three and quietly lose the flipper
       on the way back in. */
    function wall(x, z, w, d, h, opts) {
        var o = opts || {};
        return {
            x: x, z: z, w: w, d: d, h: h === undefined ? 0.6 : h,
            base: o.base === undefined ? -0.4 : o.base,
            yaw: o.yaw || 0,
            move: o.move || null,
            spin: o.spin || 0,
            swing: o.swing || null,
            sails: o.sails || null,
            kind: o.kind || 'rail'
        };
    }

    /* A windmill: a mill house across the lane with one door in it, and four
       sails turning in front of the door (physics.millSail for how the ball
       meets them). The house is an `aperture` of brick wings, a door's width
       apart and as deep as a tunnel, with no lintel: the tower the renderer
       stands over the doorway is the lintel, from the wings' height up to the
       cap. The sails hang on a hub just in front of it, high enough that a
       sail pointing straight down clears the floor by a hand and the ball by
       nothing. `speed` is radians a second, so a sail comes past the door
       every π/2/speed seconds; the default `phase` starts them in the X a
       windmill is drawn in, with the door open.

       The sails' wall is the whole disc they turn in, two lengths across and
       a sail's thickness deep: that is what every reject and every overlap
       test sees, and the solver narrows it to the one sail that is down. */
    function mill(x, z, w, opts) {
        var o = opts || {};
        var gap = o.gap === undefined ? 1.3 : o.gap;
        var at = o.at === undefined ? w / 2 : o.at;
        var deep = o.deep === undefined ? 1.6 : o.deep;
        var len = o.len === undefined ? 2.3 : o.len;
        var hy = len + (o.clear === undefined ? 0.15 : o.clear);
        var hx = x + at, hz = z - 0.25;
        var sail = wall(hx - len, hz - 0.15, 2 * len, 0.3, 2 * len + 0.3, {
            base: hy - len - 0.15, kind: 'sails',
            sails: { hx: hx, hy: hy, len: len, speed: o.speed || 0.8,
                     phase: o.phase === undefined ? Math.PI / 4 : o.phase, width: o.width || 0.5,
                     house: { z: z, deep: deep, top: 1.1 } }
        });
        return aperture(x, z, w, deep, { gap: gap, at: at, h: 1.1, kind: 'mill' })
            .concat([sail]);
    }

    // A blade or bat that turns about its own centre, authored the way you
    // think about it: middle, length, thickness.
    function spinner(cx, cz, len, thick, opts) {
        var o = opts || {};
        return wall(cx - len / 2, cz - thick / 2, len, thick, o.h || 0.6, {
            base: o.base === undefined ? -0.1 : o.base,
            spin: o.spin === undefined ? 1.6 : o.spin,
            yaw: o.yaw || 0,
            kind: 'blade'
        });
    }

    /* A crane's load: a block of stone hanging on a cable from a trolley
       that runs along the jib on a sine, held up off the ground by `base`
       so a putt goes under it and a ball in the air meets it. `hang` is what
       the renderer needs for the crane that holds it (render.addLoad): the
       jib's height, the ends of its run and where the mast stands. */
    function load(cx, cz, w, d, opts) {
        var o = opts || {};
        var wl = wall(cx - w / 2, cz - d / 2, w, d, o.h || 0.9, {
            base: o.base === undefined ? 0.6 : o.base,
            move: { axis: o.axis || 'x', amp: o.amp, speed: o.speed, phase: o.phase || 0 },
            kind: 'load'
        });
        wl.hang = o.hang;
        return wl;
    }

    /* A clock's pendulum: a bob that swings across the line at ball height, on
       a rod from a pivot `top` up. The solver meets the bob as a slider; the
       rod's tilt is drawn from where the bob is (render.addPendulum). `amp` is
       half the swing, `speed` radians a second, so a tick is π / speed. */
    function pendulum(cx, cz, opts) {
        var o = opts, r = o.r || 0.48;
        var wl = wall(cx - r, cz - 0.13, 2 * r, 0.26, 2 * r, {
            base: o.base === undefined ? 0.04 : o.base,
            move: { axis: 'x', amp: o.amp, speed: o.speed, phase: o.phase || 0 },
            kind: 'pendulum'
        });
        wl.pivot = { x: cx, y: o.top || 3.6, foot: o.foot === undefined ? 0 : o.foot, span: o.span || 2.2, dial: o.dial };
        return wl;
    }

    // A gate that slides back and forth on a sine.
    function slider(x, z, w, d, opts) {
        var o = opts || {};
        return wall(x, z, w, d, o.h || 0.6, {
            base: o.base === undefined ? -0.1 : o.base,
            move: { axis: o.axis || 'x', amp: o.amp, speed: o.speed, phase: o.phase || 0 },
            kind: 'gate'
        });
    }

    /* A bar held up off the ground on two posts, returned as the three walls it
       is made of. A rolling ball passes under the bar and a lofted one does
       not, which makes it the one obstacle in the game that punishes loft
       instead of rewarding it: the underside clears a resting ball's crown and
       the first hop after a chip, and the top is out of reach of the highest
       club in the bag. Put one in front of a green and the wedge becomes the
       wrong answer.

       The posts are real walls rather than scenery, for the same reason the
       blades are: a leg the ball passes through is a leg that lies about where
       the hole is. They also do the explaining. A bar hanging in mid-air reads
       as a wall from the tee however carefully it is lit — put it on two legs
       and it reads as a doorway, which is the one thing the player has to
       understand before taking the shot. Author them at the edges of the lane
       and they cost nothing to play through. */
    function beam(x, z, w, d, opts) {
        var o = opts || {};
        var base = o.base === undefined ? 0.55 : o.base;
        var h = o.h === undefined ? 1.35 : o.h;
        var t = o.post === undefined ? 0.28 : o.post;
        var flat = w >= d;                       // which way the bar runs
        function post(px, pz) {
            return wall(px, pz, flat ? t : w, flat ? d : t, base + 0.4,
                { base: -0.4, kind: 'beam' });
        }
        return [
            wall(x, z, w, d, h, { base: base, kind: 'beam' }),
            post(x, z),
            flat ? post(x + w - t, z) : post(x, z + d - t)
        ];
    }

    // Four walls round a rectangle: a pen with no door, so the only way in is
    // over the top. Authored as the outer footprint, like a wall.
    function pen(x, z, w, d, opts) {
        var o = opts || {};
        var t = o.t === undefined ? 0.30 : o.t;
        var b = { base: o.base === undefined ? -0.1 : o.base, kind: o.kind || 'rail' };
        var h = o.h === undefined ? 0.65 : o.h;
        return [
            wall(x, z, w, t, h, b),
            wall(x, z + d - t, w, t, h, b),
            wall(x, z + t, t, d - 2 * t, h, b),
            wall(x + w - t, z + t, t, d - 2 * t, h, b)
        ];
    }

    /* ── a hole in the wall ─────────────────────────────────────────────

       Every wall in this file until now was solid from its base to its top,
       and every obstacle was therefore something to go *round*, or over, or
       under (`beam`). An aperture is the fourth thing: a wall you go
       **through**, at a place somebody chose.

       It is four walls and no new physics — jambs either side of the opening,
       a sill under it and a lintel over it — and each of the four is left out
       when it would have no size, so one function writes all of these:

         a doorway     sill 0: the opening starts at the floor, and a putt
                       through it is the whole shot. Aim, and nothing else.
         a letterbox   sill above the ball: nothing on the ground gets through
                       and the club is chosen by how high the slot is.
         a window      sill above the ball *and* a lintel over it, which is a
                       hoop you shoot through by any other name: too low and
                       you hit the sill, too high and you hit the lintel, and
                       the shot is a weight rather than a line. It is the only
                       obstacle in the game a rolling ball cannot pass and a
                       lofted one can — the exact inverse of `beam`, which is
                       the only one the other way round.
         a portcullis  the whole wall, when the opening is nothing.

       The one number worth watching is `gap` against the jambs: a wall may not
       be thinner than 0.24 anywhere (the substepping guarantee), so an opening
       that leaves less than that either side is one the tests reject rather
       than one the ball tunnels through. */
    function aperture(x, z, w, d, opts) {
        var o = opts || {};
        var base = o.base === undefined ? -0.1 : o.base;
        var h = o.h === undefined ? 1.4 : o.h;
        var gap = o.gap === undefined ? 1.2 : o.gap;
        var sill = o.sill === undefined ? 0 : o.sill;
        var head = o.head === undefined ? h : o.head;
        var kind = o.kind || 'rail';
        var flat = w >= d;                       // which way the wall runs
        var span = flat ? w : d;
        /* Where the opening is, measured from the wall's own start. Centred
           unless a hole says otherwise — and holes do say otherwise, because a
           door in the middle of a lane is a door on the line you were already
           aiming down. */
        var at = o.at === undefined ? span / 2 : o.at;
        var jamb = at - gap / 2;
        var far = span - at - gap / 2;
        var out = [];

        function piece(px, pz, pw, pd, pb, ph) {
            if (ph <= 1e-6 || pw <= 1e-6 || pd <= 1e-6) return;
            out.push(wall(px, pz, pw, pd, ph, { base: pb, kind: kind }));
        }

        if (flat) {
            piece(x, z, jamb, d, base, h);
            piece(x + w - far, z, far, d, base, h);
        } else {
            piece(x, z, w, jamb, base, h);
            piece(x, z + d - far, w, far, base, h);
        }
        var ox = flat ? x + jamb : x, oz = flat ? z : z + jamb;
        var ow = flat ? gap : w, od = flat ? d : gap;
        piece(ox, oz, ow, od, base, sill);                    // under the window
        piece(ox, oz, ow, od, base + head, h - head);         // and over it
        return out;
    }

    /* A wall with a round window in it (The Letterbox): a full-width box to
       the eye (render-props.js → addPorthole, off the first piece's
       `porthole`) and, to the ball, strips cut to the circle. */
    function porthole(x, z, w, d, o) {
        var base = -0.1, n = 7, out = [], k, solid = function (px, pw, pb, ph) {
            if (pw > 1e-6 && ph > 1e-6) out.push(wall(px, z, pw, d, ph, { base: pb, kind: 'unseen' }));
        };
        solid(x, o.at - o.r, base, o.h);
        solid(x + o.at + o.r, w - o.at - o.r, base, o.h);
        for (k = 0; k < n; k++) {
            var u = -1 + (k + 0.5) * 2 / n, c = Math.sqrt(1 - u * u) * o.r;
            solid(x + o.at - o.r + k * 2 * o.r / n, 2 * o.r / n, base, o.y - c - base);
            solid(x + o.at - o.r + k * 2 * o.r / n, 2 * o.r / n, o.y + c, base + o.h - o.y - c);
        }
        out[0].porthole = { x: x, w: w, at: o.at, y: o.y, r: o.r, h: o.h, base: base };
        return out;
    }

    /* A railway viaduct across a long hole (Bell Heather), and you drive under
       it. `at` is the middle of the arch on the line, `span` an arch's width
       and `pier` a pier's; the arch springs at `spring` and is a half circle,
       and `deck` is the top. To the ball it is piers and strips cut to the
       arch, as a porthole's are, from `lo` to `hi`; the first of them carries
       the whole length, `x0` to `x1`, for the renderer (render-bells.js →
       addViaduct), which runs it on out of the property into the hills and
       puts a steam train on it. */
    function viaduct(z, d, o) {
        var step = o.span + o.pier, r = o.span / 2, out = [], k, i, n = 6, top = o.deck + 1.5;
        function solid(x, w, b) { out.push(wall(x, z, w, d, top - b, { base: b, kind: 'viaduct' })); }
        for (k = Math.ceil((o.lo - o.at) / step); o.at + k * step <= o.hi; k++) {
            var c = o.at + k * step;
            solid(c + r, o.pier, -1);
            for (i = 0; i < n; i++) {
                var u = -1 + (i + 0.5) * 2 / n;
                solid(c - r + i * o.span / n, o.span / n, o.spring + r * Math.sqrt(1 - u * u));
            }
        }
        out[0].viaduct = { x0: o.x0, x1: o.x1, z: z, d: d, at: o.at, span: o.span, pier: o.pier, spring: o.spring, deck: o.deck };
        return out;
    }

    /* A natural arch: rock left standing over the line when the rest of the
       wall wore through (The Rim). `cx` is the middle of the opening, `span`
       its width and `rise` its height above `y`, the ground it frames; `leg`
       is how thick a leg is and `d` how deep. `foot` is where the legs go
       down to, so one can stand on the canyon floor. To the ball it is two
       legs and strips cut to the curve below; the first carries the shape for
       render-bells.js → addArch, which draws the rock round the same curve. */
    function archCurve(u) { return Math.pow(1 - Math.pow(Math.abs(u), 2.3), 1 / 2.3); }
    function arch(cx, z, o) {
        var out = [], n = 10, i, r = o.span / 2, foot = o.foot === undefined ? o.y - 1 : o.foot, top = o.y + o.rise + o.crown;
        function solid(x, w, b) { out.push(wall(x, z - o.d / 2, w, o.d, top - b, { base: b, kind: 'arch' })); }
        solid(cx - r - o.leg, o.leg, foot);
        solid(cx + r, o.leg, foot);
        for (i = 0; i < n; i++) solid(cx - r + i * o.span / n, o.span / n, o.y + o.rise * archCurve(-1 + (i + 0.5) * 2 / n));
        out[0].arch = { cx: cx, z: z, span: o.span, rise: o.rise, y: o.y, leg: o.leg, d: o.d, foot: foot, crown: o.crown, curve: archCurve };
        return out;
    }

    /* A windmill as big as a hole (The Long Strip), and its sails stop a ball
       in the air. `x` is the hub, `z` the disc the sails turn in, `y` the
       ground; the mill stands behind the disc. The ball meets two boxes, one
       turned an eighth, and with `turning` the four sails (physics.airSail).
       Without, the sails are only drawn: a hole that has the mill on its
       skyline is not one of moving parts. The first box carries the shape for
       render-gristmill.js. */
    function gristmill(x, z, y, opts) {
        var o = opts || {}, hub = o.hub || 5.3, len = o.len || 4.1, r = 1.75, cz = z + 2.15, top = hub + 1.5;
        var sails = { hx: x, hy: y + hub, len: len, speed: o.speed || 0.7, phase: o.phase || 0, width: 1.2, air: true };
        var out = [0, Math.PI / 4].map(function (yaw) {
            return wall(x - r * 0.88, cz - r * 0.88, r * 1.76, r * 1.76, top + 1, { base: y - 1, kind: 'gristmill', yaw: yaw });
        });
        out[0].gristmill = { x: x, z: cz, y: y, r: r, hub: hub, disc: z, sails: sails };
        if (o.turning) out.push(wall(x - len, z - 0.12, 2 * len, 0.24, 2 * len, { base: y + hub - len, kind: 'sails', sails: sails }));
        return out;
    }

    /* A fallen giant, hollow and rotted open along its top (The Avenue). Its
       roots stand up at `z0` round the mouth and it lies along +z to `z1`.
       To the ball it is two sides and what the root plate has round the mouth;
       the floor carries it (physics.rideFlume). The first box has the shape
       for render-log.js. */
    function hollowLog(q, y) {
        var T = 0.75, h = q.half, R = 3.3, out = [];
        function solid(x, w, z, d, base, top) { out.push(wall(x, z, w, d, top - base, { base: base, kind: 'log' })); }
        [-1, 1].forEach(function (s) {
            solid(q.x + (s < 0 ? -h - T : h), T, q.z0 + 0.8, q.z1 - q.z0 - 0.8, y - 1, y + 2.7);
            solid(q.x + (s < 0 ? -R : h), R - h, q.z0, 0.8, y - 1, y + 3.6);
        });
        solid(q.x - h, 2 * h, q.z0, 0.8, y + 3.4, y + 5.0);
        out[0].log = { x: q.x, z0: q.z0, z1: q.z1, half: h, R: R, y: y };
        return out;
    }

    /* The boxes of a water wheel (`hole.mill`): a stepped disc, thin, and the
       trestles under its chute. What rests on the disc is carried off by it. */
    function millWheel(q, ground) {
        var out = [[1, 0.42], [0.72, 0.74], [0.36, 1]].map(function (s) {
            return wall(q.x - q.R * s[0], q.z - 0.55, 2 * q.R * s[0], 1.1, 2 * q.R * s[1], { base: q.hub - q.R * s[1], kind: 'mill' });
        });
        q.legs.forEach(function (z) {
            var c = G3.physics.millChute(q, z), y = ground(c[0], z);
            out.push(wall(c[0] - 0.75, z - 0.12, 0.24, 0.24, c[1] - y + 0.8, { base: y - 1, kind: 'mill' }),
                     wall(c[0] + 0.51, z - 0.12, 0.24, 0.24, c[1] - y + 0.8, { base: y - 1, kind: 'mill' }));
        });
        q.feet = q.legs.map(function (z) { var c = G3.physics.millChute(q, z); return ground(c[0], z); });
        return out;
    }

    /* A castle ruin (The Ravine): runs of wall broken down to different
       heights and what is left of round towers. `parts` are
       { x, z, yaw, L, t, tops } for a run, its middle, length and thickness and
       the height of each even piece of it from the left, and { x, z, r, h, gap }
       for a tower, broken lowest towards `gap`. The ball meets a box to a
       piece and two crossed boxes to a tower; the first carries the shape for
       render-treb.js. */
    function ruin(parts, ground) {
        var out = [];
        parts.forEach(function (p) {
            var i, n, w, u, x, z;
            p.y = Infinity;
            if (p.r) {
                for (i = 0; i < 8; i++) p.y = Math.min(p.y, ground(p.x + p.r * Math.cos(i * 0.785), p.z + p.r * Math.sin(i * 0.785)));
                for (i = 0; i < 2; i++) out.push(wall(p.x - p.r * 0.92, p.z - p.r * 0.92, p.r * 1.84, p.r * 1.84, p.h + 1, { base: p.y - 1, kind: 'ruin', yaw: i * Math.PI / 4 }));
                return;
            }
            n = p.tops.length; w = p.L / n;
            for (i = 0; i <= n; i++) { u = -p.L / 2 + i * w; p.y = Math.min(p.y, ground(p.x + Math.cos(p.yaw) * u, p.z - Math.sin(p.yaw) * u)); }
            for (i = 0; i < n; i++) {
                u = -p.L / 2 + (i + 0.5) * w; x = p.x + Math.cos(p.yaw) * u; z = p.z - Math.sin(p.yaw) * u;
                out.push(wall(x - w / 2, z - p.t / 2, w, p.t, p.tops[i] + 1, { base: p.y - 1, kind: 'ruin', yaw: p.yaw }));
            }
        });
        out[0].ruin = parts;
        return out;
    }

    /* A ring of standing stones (The Whins). `q.stones` are [turn from +z
       towards +x, height, width]; `q.gates` are pairs of neighbours that carry
       a lintel. One box to a stone and one to a lintel; the first carries the
       shape for render-henge.js. `ground` gives the height under a stone. */
    function henge(q, ground) {
        var out = [], at = [], tops = [];
        q.stones.forEach(function (S) {
            var x = q.x + Math.sin(S[0]) * q.R, z = q.z + Math.cos(S[0]) * q.R, y = ground(x, z), w = S[2], d = 0.55;
            at.push({ x: x, z: z, y: y, a: S[0], h: S[1], w: w, d: d });
            out.push(wall(x - w / 2, z - d / 2, w, d, S[1] + 1, { base: y - 1, kind: 'henge', yaw: S[0] }));
        });
        (q.gates || []).forEach(function (g) {
            var a = at[g[0]], b = at[g[1]], L = Math.hypot(a.x - b.x, a.z - b.z) + 1.1, x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
            var top = Math.max(a.y + a.h, b.y + b.h) - 0.04, yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
            tops.push({ x: x, z: z, y: top, L: L, yaw: yaw, h: 0.55, d: 0.75 });
            out.push(wall(x - L / 2, z - 0.375, L, 0.75, 0.55, { base: top, kind: 'henge', yaw: yaw }));
        });
        out[0].henge = { x: q.x, z: q.z, y: ground(q.x, q.z), R: q.R, r: q.r || 0, stones: at, tops: tops };
        return out;
    }

    /* A glacier's snout beside a long hole (Two Fords): a wall of ice across the
       bottom of an icefall. `x, z` is the middle of the face at the ground `y`,
       `half` half its width and `a` the way it comes from, off the +z axis
       towards +x. `seracs` are the towers it has dropped in play: [x, z, size,
       height, yaw, ground]. The ball meets boxes, stepped up the ice; the
       first carries the shape for render-glacier.js. */
    function glacier(x, z, y, half, a, seracs) {
        var out = [], c = Math.cos(a), s = Math.sin(a), n = 5, i, k, w = 2 * half / n, L = 15;
        for (k = 0; k < 4; k++) for (i = 0; i < n; i++) {
            var t = -half + (i + 0.5) * w, f = k * L + L / 2 + (k ? 0 : glacierFace(t) + 0.4), h = 7 + 0.17 * k * L - (i % (n - 1) ? 0 : 1.6);
            t *= 1 + 0.012 * k * L;
            var cx = x + c * t + s * f, cz = z - s * t + c * f;
            out.push(Object.assign(wall(cx - w * 0.6, cz - L / 2, w * 1.2, L, h + 4, { base: y - 4, kind: 'serac' }), { yaw: a }));
        }
        seracs.forEach(function (S) {
            out.push(Object.assign(wall(S[0] - S[2] / 2, S[1] - S[2] / 2, S[2], S[2], S[3] + 1, { base: S[5] - 1, kind: 'serac' }), { yaw: S[4] }));
        });
        out[0].glacier = { x: x, z: z, y: y, half: half, a: a, face: glacierFace, seracs: seracs };
        return out;
    }
    function glacierFace(t) { return 0.9 * Math.sin(t * 0.55 + 0.4) + 0.5 * Math.sin(t * 1.3 + 2); }

    /* A wreck: an old sailing ship aground across the line and broken in two,
       and the shot goes between the halves (The Atoll). `x, z` is the middle of
       the break and `gap` its width; each half lies from the break outwards
       along its own `turn` off the x axis. A half is measured along `u`, 0 at
       the break and `L` at its end: `deck` is the height of its deck over the
       sea, `beam` half its width. To the ball it is a row of boxes to the deck
       and three to a mast; the first carries the shape for render-wreck.js. */
    var WRECK = {
        stern: { L: 7.4, heel: -0.1, deck: function (u) { return u > 4.6 ? 3.7 : 2.0 + 0.05 * u; },
            beam: function (u) { return 1.45 - 0.45 * Math.pow(Math.max(0, u - 3) / 4.4, 2); }, masts: [[1.2, 3.7, 0.02], [3.5, 9.0, 0.06]] },
        bow: { L: 7.6, heel: 0.13, deck: function (u) { return (u > 5 ? 2.75 : 2.0) + 0.012 * u * u; },
            beam: function (u) { return 1.45 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, u - 1) / 6.7, 2.6))); }, masts: [[2.7, 9.6, -0.04]] }
    };
    function wreck(x, z, sea, o) {
        var out = [], halves = [
            { kind: 'stern', x: x + o.gap / 2, z: z, a: -o.turn[0] },
            { kind: 'bow', x: x - o.gap / 2, z: z + (o.slip || 0), a: Math.PI - o.turn[1] }
        ];
        halves.forEach(function (H) {
            var S = WRECK[H.kind], n = 5, i, c = Math.cos(H.a), s = Math.sin(H.a);
            H.shape = S;
            function solid(u, v, w, d, base, h) {
                var cx = H.x + c * u - s * v, cz = H.z + s * u + c * v;
                out.push(Object.assign(wall(cx - w / 2, cz - d / 2, w, d, h, { base: base, kind: 'wreck' }), { yaw: -H.a }));
            }
            for (i = 0; i < n; i++) {
                var u = (i + 0.5) * S.L / n;
                solid(u, 0, S.L / n, 2 * Math.max(0.3, S.beam(u)) * 0.96, sea - 1, 1 + S.deck(u) + 0.35);
            }
            S.masts.forEach(function (m) {
                var from = S.deck(m[0]), k;
                for (k = 0; k < 3; k++) {
                    var up = from + (m[1] - from) * (k + 0.5) / 3;
                    solid(m[0] + m[2] * up, -S.heel * up, 0.36, 0.36, sea + from + (m[1] - from) * k / 3, (m[1] - from) / 3);
                }
            });
        });
        out[0].wreck = { sea: sea, halves: halves };
        return out;
    }

    /* A flipper: a bat that sweeps between two angles and **stops at each of
       them**, which is the whole of what separates it from a blade. A spinner
       is always coming round again, so the shot at one is a gap in a cycle; a
       flipper rests, sweeps, and rests, so the shot at one is a moment — and
       the two feel nothing alike to play even though they are the same box
       turning.

       It turns about its own middle, the way every blade in this file does,
       because that is what the solver's rotated box actually is. A real
       flipper is hinged at one end and this is not that: what it is is a bat
       with a rest, and the rest is the part a player is timing.

       `rest` is where it sits and `arc` how far it sweeps, both in radians;
       `speed` is the rate of the sine driving it, so it is at one end of its
       travel every π/speed seconds. Authored by the middle, like `spinner`,
       because that is the point it turns about.

       Unless it says `hinge`: -1 hinges it at its west end and +1 at its
       east (as it lies at `rest`), and then it is the real thing, a bat
       turning about a pin at one end (physics.wallBox) — the Parlour's, since
       v1.126.0. Still authored by its middle at rest, so a hinged flipper and
       a centred one drawn on the same plan stand in the same place. */
    function flipper(cx, cz, len, opts) {
        var o = opts || {};
        var t = o.t === undefined ? 0.34 : o.t;
        var rest = o.rest || 0;
        var arc = o.arc === undefined ? 1.0 : o.arc;
        var w = wall(cx - len / 2, cz - t / 2, len, t, o.h === undefined ? 0.6 : o.h,
            { base: o.base === undefined ? -0.1 : o.base, kind: 'blade' });
        w.swing = {
            from: rest, to: rest + arc,
            speed: o.speed === undefined ? 2.2 : o.speed,
            phase: o.phase || 0
        };
        /* `snap` is a bat that fires (physics.snapAt): at rest most of its
           beat, up through the arc in a tenth of it, held, and back. The
           default rise is slow enough that the tip of a 2.6 bat on a beat of
           about two seconds moves a fifth of a unit a frame, which the solver
           meets without the bat passing through the ball. */
        if (o.snap) {
            var sn = o.snap === true ? {} : o.snap;
            w.swing.snap = {
                up: sn.up === undefined ? 0.1 : sn.up,
                hold: sn.hold === undefined ? 0.15 : sn.hold,
                down: sn.down === undefined ? 0.25 : sn.down
            };
        }
        // `tap` is a bat the player fires (physics.tapAt), in seconds.
        if (o.tap) w.swing.tap = { up: o.tap.up || 0.13, hold: o.tap.hold || 0.1, down: o.tap.down || 0.2, at: null };
        if (o.hinge) {
            var arm = o.hinge * (len / 2 - t / 2);
            w.swing.hinge = { x: cx + Math.cos(rest) * arm, z: cz - Math.sin(rest) * arm };
            w.swing.reach = -arm;
        }
        return w;
    }

    /* A bumper: a short square post the ball comes off at speed, and the one
       obstacle on the crazy courses that is not there to stop you. A rail
       redirects a ball along itself; a post standing in open ground sends it
       somewhere neither of you chose, and a field of them is a hole you play
       by percentage rather than by line.

       Square rather than round because the solver only knows boxes, and 0.5
       across because that is comfortably over the 0.24 the substepping
       guarantees while still being small enough that the gaps between them are
       the hole rather than the walls are. */
    function bumper(cx, cz, size, opts) {
        var o = opts || {};
        var s = size === undefined ? 0.5 : size;
        return wall(cx - s / 2, cz - s / 2, s, s, o.h === undefined ? 0.5 : o.h,
            { base: -0.1, kind: o.kind || 'bumper' });
    }

    /* A rubber post: round like a bumper and with nothing behind it, so it
       turns the ball and keeps a rail's share of its speed rather than firing
       it (physics.popBumper). The piece to stand in front of the bumpers. */
    function post(cx, cz, size) {
        return bumper(cx, cz, size === undefined ? 0.34 : size, { kind: 'post', h: 0.42 });
    }

    /* A pillar: a column of glass of radius r, round to the ball as a post
       is (physics.isPost) and giving back a rail's share. Scenery that
       plays — the thing standing between two foci, a kaleidoscope's beads.
       `tint` is the glass's colour. */
    function pillar(cx, cz, r, opts) {
        var o = opts || {};
        var w = wall(cx - r, cz - r, 2 * r, 2 * r, o.h === undefined ? 1.1 : o.h, { base: -0.1, kind: 'pillar' });
        if (o.tint !== undefined) w.tint = o.tint;
        return w;
    }

    /* A bank: a wall standing at an angle, authored by its middle, its length
       and how far round it is turned.

       The solver has understood a rotated box since the first blade — a
       spinner is one, turned a little further every frame — and until now
       nothing standing *still* had ever used it. So every fence in this file
       ran due north or due east, and the holes came out looking like the
       corridors they were drawn as.

       An angled wall is a different thing to play, not just a different thing
       to look at. A rail square across the lane sends the ball back the way it
       came, and one turned thirty degrees sends it somewhere neither of you
       chose — which is what a pinball table does to a ball, and what the face
       of a bunker does to one that finds it. Two of them facing each other
       make a throat the ball is thrown out of rather than gathered into. */
    function bank(cx, cz, len, yaw, opts) {
        var o = opts || {};
        var t = o.t === undefined ? 0.34 : o.t;
        return wall(cx - len / 2, cz - t / 2, len, t, o.h === undefined ? 0.62 : o.h,
            { base: o.base === undefined ? -0.1 : o.base, yaw: yaw, kind: o.kind || 'rail' });
    }

    /* A slingshot: the pinball piece the second Parlour table is named for.
       A triangle of rubber, `a`–`b` the face with the kicker behind it and `c`
       the corner it is braced back to; met on the face at more than a crawl it
       fires the ball back off it (physics.collideWalls, CONFIG.SLING) rather
       than handing back a rail's share, and rolled along it, it is a rail.
       The two other sides are plain rubber, there so nothing gets in behind
       the face — a lone kicking bank with a gap behind it is a trap the ball
       is fired round and round in.

       Three walls, the face first, which carries the whole triangle
       (`tri`) for the renderer and the minimap to draw as one piece; the sides
       are kind 'slingback' and are drawn by it rather than as boards. */
    function slingshot(a, b, c, opts) {
        var o = opts || {}, t = o.t === undefined ? 0.26 : o.t, h = o.h === undefined ? 0.5 : o.h;
        function side(p, q, kind) {
            var dx = q.x - p.x, dz = q.z - p.z, len = Math.sqrt(dx * dx + dz * dz);
            var w = wall((p.x + q.x) / 2 - (len + t) / 2, (p.z + q.z) / 2 - t / 2, len + t, t, h,
                { base: -0.1, yaw: Math.atan2(-dz, dx), kind: kind });
            return w;
        }
        var face = side(a, b, 'sling');
        face.kick = o.kick || true;             // or a pace of its own
        face.tri = [{ x: a.x, z: a.z }, { x: b.x, z: b.z }, { x: c.x, z: c.z }];
        return [face, side(b, c, 'slingback'), side(c, a, 'slingback')];
    }

    /* A curved rail: an arc of short banks round (cx, cz) at radius R, from
       angle a0 to a1 (radians, measured as atan2(z, x)). The solver has no
       curve in it and does not need one — a ball meeting an arc of sixteen
       chords is turned round it a chord at a time, and at five or six degrees
       a chord the turn reads as a curve to the eye and to the ball alike.
       Each bank is a rail's thickness longer than its chord so neighbours
       overlap: a gap between two would be a hole in the rail exactly where the
       ball is pressing hardest. `n` defaults to one chord per ten degrees.

       `drawn` asks the renderer to draw the arc as the one curve it is
       (render.addBend), finished round at both ends, rather than as its
       chords — which side-on read as a fan of flat boards. Its value is what
       the curve is made of, any of the renderer's wall kinds ('rock' for
       quarry stone). A curved wall standing on its own, like The
       Backboard's, wants it; a rail along an edge does not need it. */
    function arc(cx, cz, R, a0, a1, opts) {
        var o = opts || {}, out = [], i, t0, t1, tm, chord;
        var n = o.n || Math.max(3, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 18)));
        var t = o.t === undefined ? 0.34 : o.t;
        var bend = o.drawn ? {
            cx: cx, cz: cz, R: R, a0: Math.min(a0, a1), a1: Math.max(a0, a1), t: t,
            base: o.base === undefined ? -0.1 : o.base, h: o.h === undefined ? 0.62 : o.h,
            kind: o.drawn, cap0: true, cap1: true
        } : null;
        for (i = 0; i < n; i++) {
            t0 = a0 + (a1 - a0) * i / n;
            t1 = a0 + (a1 - a0) * (i + 1) / n;
            tm = (t0 + t1) / 2;
            chord = 2 * R * Math.sin(Math.abs(t1 - t0) / 2);
            // A bank's length runs along local x, and THREE's yaw turns local x
            // to (cos yaw, -sin yaw) — so the tangent at tm is yaw -tm - π/2.
            out.push(bank(cx + Math.cos(tm) * R, cz + Math.sin(tm) * R, chord + t,
                -tm - Math.PI / 2, { t: t, h: o.h, base: o.base, kind: o.kind }));
            if (bend) out[i].bend = bend;
        }
        return out;
    }

    /* Curved ground, for the drawn holes: the same raised cosine a hump is,
       laid along a spine (physics.padHeight has the rule). `trough` runs it
       along a segment — with `a` below zero on a pad lifted by -a it is a
       half-pipe, a floor that curves up into both walls — and `channel` runs
       it round a circle or an arc of one, which is a banked turn when the
       outside of the ring is the high side. Both carry a cx/cz as well — the
       middle of the segment, the centre of the ring — for anything that only
       wants to know roughly where a bump is; `r` is still the profile's
       radius, the distance from the spine at which it meets the pad. */
    function trough(x0, z0, x1, z1, r, a) {
        return { line: [x0, z0, x1, z1], r: r, a: a,
            cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
    }
    function channel(cx, cz, R, r, a, a0, a1) {
        var g = { cx: cx, cz: cz, R: R };
        if (a0 !== undefined) { g.a0 = a0; g.a1 = a1; }
        return { ring: g, r: r, a: a, cx: cx, cz: cz };
    }

    /* A table mountain: `channel` with the ring filled in, so the ground is
       level at `a` all the way across a top of radius R and falls away
       round it over `r` (physics.spine has the one line that does it). The
       top is flat to the float, which is what lets a cup stand on it; the
       flank is built ground, steep on purpose, as a channel's is. */
    function mesa(cx, cz, R, r, a) {
        var m = channel(cx, cz, R, r, a);
        m.ring.fill = true;
        return m;
    }

    /* The edge of a terrace: ground a step of `a` higher from a weaving line
       on, for the rest of its pad (physics.spine). Two waves, so no two steps
       of a hillside run alike. The step is as steep as a wall and the ball
       takes it as one; scenery.terraceWalls faces it with stone. `size` keeps
       the step itself from choosing the ground's grid: the pad says how fine. */
    function brow(cx, z, a, r, waves) {
        return { brow: [waves[0], waves[1], waves[2], waves[3], waves[4], waves[5], z], r: r, a: a, size: 3, cx: cx, cz: z };
    }

    /* A road that bends: a pad laid along a centreline instead of over a
       rectangle (physics.laneHas has the shape). It is written the way you
       would drive it — set off from (x, z) heading along `dir`, then a list
       of pieces:

         ['line', length, opts]          straight on
         ['arc', radius, turn, opts]     round a radius through `turn` radians

       `dir` and `turn` are yaws, the same sense a shot's aim is measured in:
       0 is up the hole (+z), and a positive turn swings the road towards +x.
       Each piece leaves in the direction the last one arrived in, so however
       it is written the road has no kink in it — which is the whole reason
       it is authored as a drive and not as a list of points.

       `o` is the rest of the pad: `w` its width, `y`, `kind`, and `caps`
       for round ends — true for both, or 'start' or 'end' (a road that stops
       in mid-air looks better stopping in a curve; one that runs on under a
       green wants to stop square, short of the cup). A piece's opts:

         bank   (arc) the outside of the turn raised by this much — a
                `channel` along the outer edge whose profile reaches to the
                inner one, so the inside of the turn is a flat gutter and the
                outside a lip. It eases in and out past the ends of the arc
                (the channel's rounded end), so a straight before and after a
                banked turn meets it without a step. `{ a, r, lip, span }`
                sets the profile's radius, how far outside the edge its spine
                runs, and the stretch of the turn it runs along, as fractions
                of it ([0, 1] by default) — the ease is the channel's rounded
                end, about `r` long, so a turn that has to be level where it
                finishes stops its spine short of the end by that much.
         kerb   'in', 'out' or 'both': a rail along that side, laid by
                `enclose` off the ground (laneRails) — a road gets none
                otherwise, because a road on a ledge is a brink on both sides
                unless somebody says it is not. On a straight, in and out are
                the sides of the nearest turn (the next one, else the last).

       Arcs of more than half a turn are cut in two, because that is the
       widest wedge laneHas can test without an atan2. */
    function road(o, pieces) {
        var P = G3.physics, hw = o.w / 2, x = o.x, z = o.z, yaw = o.dir || 0, s = 0;
        var ux = Math.sin(yaw), uz = Math.cos(yaw), segs = [], bumps = [];
        pieces.forEach(function (pc) {
            var opt, len, R, turn, parts, k, dt, side, cx, cz, a0, a1, g, first;
            if (pc[0] === 'line') {
                opt = pc[2] || {};
                len = pc[1];
                segs.push({ x0: x, z0: z, ux: ux, uz: uz, len: len, s0: s, kerb: opt.kerb });
                x += ux * len; z += uz * len; s += len;
                return;
            }
            R = pc[1]; turn = pc[2]; opt = pc[3] || {};
            parts = Math.max(1, Math.ceil(Math.abs(turn) / Math.PI - 1e-9));
            first = segs.length;
            for (k = 0; k < parts; k++) {
                dt = turn / parts;
                // A positive turn is clockwise in atan2's sense: its centre is
                // on the road's +x side when heading up the hole.
                side = dt > 0 ? 1 : -1;
                cx = x + side * R * uz; cz = z - side * R * ux;
                a0 = Math.atan2(z - cz, x - cx);
                a1 = a0 - dt;
                g = {
                    cx: cx, cz: cz, R: R, a0: a0, sweep: -dt, len: R * Math.abs(dt), s0: s,
                    turn: -side, kerb: opt.kerb,
                    in2: R > hw ? (R - hw) * (R - hw) : 0, out2: (R + hw) * (R + hw),
                    sx: Math.cos(a0), sz: Math.sin(a0), ex: Math.cos(a1), ez: Math.sin(a1)
                };
                segs.push(g);
                x = cx + Math.cos(a1) * R; z = cz + Math.sin(a1) * R;
                yaw += dt; ux = Math.sin(yaw); uz = Math.cos(yaw);
                s += g.len;
            }
            if (opt.bank) {
                // One channel for the whole authored turn: two meeting at a
                // cut would each round off there and add up to a hump.
                var b = typeof opt.bank === 'number' ? { a: opt.bank } : opt.bank;
                var lip = b.lip || 0, g0 = segs[first], span = b.span || [0, 1];
                var from = g0.a0 + g0.sweep * parts * span[0], to = g0.a0 + g0.sweep * parts * span[1];
                bumps.push(channel(g0.cx, g0.cz, R + hw + lip, b.r || 2 * hw + lip, b.a,
                    Math.min(from, to), Math.max(from, to)));
            }
        });
        var lane = { hw: hw, segs: segs, length: s, x0: o.x, z0: o.z, x1: x, z1: z,
                     cap0: o.caps === true || o.caps === 'start',
                     cap1: o.caps === true || o.caps === 'end' };
        // `in`/`out` on a straight borrow the sense of the nearest turn.
        segs.forEach(function (g, i) {
            if (g.R || !g.kerb || g.kerb === 'both') return;
            var j, near = null;
            for (j = i + 1; j < segs.length && !near; j++) if (segs[j].R) near = segs[j];
            for (j = i - 1; j >= 0 && !near; j--) if (segs[j].R) near = segs[j];
            g.kerbSide = near ? (g.kerb === 'in' ? -near.turn : near.turn) : 0;
        });
        var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        P.laneOutline(lane, 0.1).forEach(function (q) {
            minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]);
            minZ = Math.min(minZ, q[1]); maxZ = Math.max(maxZ, q[1]);
        });
        var p = pad(minX, minZ, maxX - minX, maxZ - minZ, o.y, o.kind);
        p.lane = lane;
        if (bumps.length) p.bumps = bumps;
        return p;
    }

    /* A gathering green in nine pads: the outer rim sits flush at the height of
       the ground it meets, four ramps slope down to a sunken flat floor, and four
       banked corner pads complete the gather without any step. A dish can be laid
       directly into a lane or fairway at height `y` (default 0) while keeping the
       center flat for the cup and the slopes within green repose limits. */
    function dish(cx, cz, outer, flat, depth, y) {
        var base = y || 0;
        var d = depth === undefined ? 0.08 : depth;
        var f = flat === undefined ? 2.6 : flat;
        var a = outer / 2, b = f / 2, run = a - b, k = d / run;
        function q(x, z, w, dpad, ypad, sx, sz) { return pad(x, z, w, dpad, ypad, 'green', sx, sz); }
        var floorY = base - d;
        return [
            q(cx - b, cz - b, f, f, floorY, 0, 0),                         // sunken flat floor
            q(cx - a, cz - b, run, f, base, -k, 0),                       // west ramp
            q(cx + b, cz - b, run, f, floorY, k, 0),                      // east ramp
            q(cx - b, cz - a, f, run, base, 0, -k),                       // south ramp
            q(cx - b, cz + b, f, run, floorY, 0, k),                      // north ramp
            q(cx - a, cz - a, run, run, base + d, -k, -k),                // SW corner
            q(cx + b, cz - a, run, run, base, k, -k),                     // SE corner
            q(cx - a, cz + b, run, run, base, -k, k),                     // NW corner
            q(cx + b, cz + b, run, run, floorY, k, k)                     // NE corner
        ];
    }

    /* ── ground that does something ─────────────────────────────────────

       Everything above is furniture: a thing standing on the floor that the
       ball hits. These three are the floor itself doing something, which is a
       different proposition to play against — you cannot bounce off a
       travelator or aim at a pipe the way you aim at a rail, you can only
       decide whether to be on it. physics.js holds the rules; this is the
       vocabulary a hole is written in.

       **`sprung`** is a launch pad: touch it, go up. It is a disc laid into
       the floor rather than a slab standing on it, so a lane can have one in
       the middle of it without being cut into three, and `build` keeps the
       ground under it flat for the reason written there. `v` is an upward
       speed and sqrt(2·GRAVITY·h) is what reaches height h — so 8.5 clears
       two units and 10.4 clears three.

       **`belt`** is a travelator: a pad with an acceleration on it. Author it
       as a strip the ball crosses (a belt running across the hole is a hazard)
       or as a lane it rides (one running down the hole is a lift). It is a
       plain pad, not an inlay, so it tiles with its neighbours like any other
       piece of ground.

       **`pipe`** is a mouth and where it puts you. One way — `pipes()` returns
       the pair when a hole wants two-way — because a chute is as useful as a
       pipe and a one-way list is the honest shape for both. The exit direction
       belongs to the pipe rather than to the ball for the reason in
       physics.js: the far end has to be aimable.

       All three carry the rule that makes them safe to scatter about a hole:
       none of them is a wall, so none of them can shut a hole, and the ball's
       route past any of them is the floor it is standing on. */

    function sprung(cx, cz, r, v, y) {
        var p = pad(cx - r, cz - r, 2 * r, 2 * r, y || 0, 'wood');
        p.r = r;
        p.rIn = r;          // a clean circle: a trampoline is not a wavy green
        p.inlay = true;
        p.spring = v === undefined ? 8.5 : v;
        return p;
    }

    /* A turntable: a timber deck of radius r set into the floor at (cx, cz),
       turning at ω (physics.substep has the rule, "a turntable"). An inlay,
       like a launch pad, so it lies in whatever floor it is set into and the
       ground round it is kept flat (machineKeeps). */
    function turntable(cx, cz, r, w) {
        var p = pad(cx - r, cz - r, 2 * r, 2 * r, 0, 'wood');
        p.r = r;
        p.rIn = r;
        p.inlay = true;
        p.turn = { cx: cx, cz: cz, w: w };
        return p;
    }

    /* A raft: a round deck afloat at (cx, cz), level until a ball rolls on
       to it, then rocking by up to `amp` (a gradient, for a ball that boards
       at the rim) to and fro every `period` seconds, for `last` of them
       (physics.js, "a raft"). Lay it over water, clear of the land but for a
       plank's end. `rim` is the float round its edge, as arcs [from, to];
       raftRim makes the wall of it, taller than it is drawn, since the deck
       under it goes up and down and the wall does not. */
    function raft(cx, cz, r, y, opts) {
        var o = opts || {}, p = pad(cx - r, cz - r, 2 * r, 2 * r, y || 0, 'wood');
        p.r = r;
        p.rIn = r;
        p.raft = { cx: cx, cz: cz, R: r, y: y || 0, amp: o.amp || 0.2, period: o.period || 2.8, last: o.last || 6, rim: o.rim || [] };
        p.hover = true;
        p.deck = 0.3;
        return p;
    }
    /* A ferry: a deck w across and d long that runs `run` up the hole from
       (x, z) and back, once every `period` seconds, lying at each end for
       `dwell` of that (physics.js, `pad.ferry`). Its floor falls towards +x
       (`fall`), so a ball aboard waits along that side: keep it in with a
       fixed rail there, open where it should get off. */
    function ferry(x, z, w, d, o) {
        var p = pad(x, z, w, d, o.y || 0, 'rubber', -o.fall, 0);
        p.tint = 0xb4553f;
        p.ferry = { axis: 'z', z: z + o.run / 2, amp: o.run / 2, speed: 2 * Math.PI / o.period, phase: o.phase || 0, dwell: o.dwell };
        p.ferry.line = o.line;                  // where to stop on it: drawn, not played
        p.hover = true;
        p.deck = 0.34;
        return p;
    }
    /* A lift: a deck w across and d long from (x, z), hung level with the
       ground at y. With a ball aboard it waits a moment, goes down `drop`,
       and leans to let the ball off over its far edge (physics.js, "a raft":
       it is one that sinks in place of rocking). */
    function hoist(x, z, w, d, y, o) {
        var p = pad(x, z, w, d, y, 'wood');
        p.raft = { cx: x + w / 2, cz: z + d / 2, R: d / 2, y: y, amp: 0, period: 1, last: o.last, rim: [],
                   sink: { by: o.drop - o.lean * d / 2, time: o.time, wait: o.wait, lean: o.lean } };
        p.hover = true;
        p.deck = 0.24;
        return p;
    }
    /* A labyrinth's board, w across and d long from (x, z): it leans up to
       `amp` about its middle the way the player's thumb is slid (physics.js,
       "a tilting board"). `holes` are the traps, [x, z] each, and `path` the
       way round them, which is drawn on the board and is what the bot
       follows. mazeWalls makes the strips that stand on it. */
    function labyrinth(x, z, w, d, y, o) {
        var p = pad(x, z, w, d, y, 'wood');
        p.raft = { cx: x + w / 2, cz: z + d / 2, R: Math.max(w, d) / 2, y: y, amp: 0, period: 1, last: 1, rim: [],
                   tilt: { amp: o.amp, path: o.path } };
        p.voids = o.holes.map(function (q) { return { x: q[0], z: q[1], r: o.r }; });
        p.hover = true;
        p.deck = 0.24;
        return p;
    }
    // Strips of wood on a labyrinth's board, [x0, z0, x1, z1] each, square to it. addMaze draws them on it.
    function mazeWalls(lines) {
        var t = 0.24;
        return lines.map(function (l) {
            return wall(Math.min(l[0], l[2]) - t / 2, Math.min(l[1], l[3]) - t / 2, Math.abs(l[2] - l[0]) + t, Math.abs(l[3] - l[1]) + t, 2.4, { base: -1.2, kind: 'maze' });
        });
    }
    // A drawbridge (physics.js, "a drawbridge"): a leaf w across and d long, hinged along its near edge.
    function drawbridge(x, z, w, d, y, o) {
        var p = pad(x, z, w, d, y, 'wood');
        p.leaf = o;
        p.hover = true;
        p.deck = 0.14;
        return p;
    }
    /* A see-saw (physics.js, "a see-saw"): a plank w across and d long from
       (x, z), its pivot under the middle, leaning by `amp` either way. Both
       ends come down to the height y, so lay the ground at each end there. */
    function seesaw(x, z, w, d, y, amp) {
        var p = pad(x, z, w, d, y + amp * d / 2, 'wood', 0, amp);
        p.saw = { cz: z + d / 2, y: y + amp * d / 2, amp: amp };
        p.hover = true;
        p.deck = 0.14;
        return p;
    }
    /* A beach that waves run up (physics.js, "a beach"): a new one every
       `every` seconds from z = `from`, out in the sea, at `v` until the top of
       the pad. The ball it is under goes with it, and leaves the sand at
       about `v`, so the wave is the weight of the shot and the line is the
       player's. */
    function beach(x, z, w, d, y, sz, o) {
        var p = pad(x, z, w, d, y, 'sand', 0, sz);
        p.surf = { v: o.v, every: o.every, from: o.from, to: z + d + 0.2, phase: o.phase || 0 };
        return p;
    }
    /* A river: a road of water (`road`, the same pieces) that carries the ball
       along at `v`. `isles` are the round islands in it, { x, z, r } each,
       which are the hole's to stand up (`isle`); the water parts round them
       (physics.js, `flowAt`). */
    function river(o, pieces) {
        var p = road({ x: o.x, z: o.z, w: o.w, dir: o.dir, y: o.y, kind: 'wood' }, pieces.map(function (q) {
            return q[0] === 'line' ? ['line', q[1], { kerb: 'both' }] : ['arc', q[1], q[2], { kerb: 'both' }];
        }));
        p.river = { v: o.v, isles: o.isles || [] };
        return p;
    }
    // …an island's bank, which render-machines (addRiver) plants, and a duck paddling across it.
    function isle(c) {
        return arc(c.x, c.z, c.r - 0.12, 0, 2 * Math.PI, { t: 0.24, h: 0.8, base: -0.3, kind: 'unseen', n: 20 });
    }
    function duck(x, z, size, o) {
        var w = slider(x - size / 2, z - size / 2, size, size, { axis: o.axis, amp: o.amp, speed: o.speed, phase: o.phase, h: size });
        w.kind = 'duck';
        return w;
    }
    // …and a ferry's bow, the wall that keeps the ball from rolling off the front.
    function ferryBow(p) {
        var f = p.ferry, w = wall(p.x, p.z + p.d - 0.24 + f.amp, p.w, 0.24, 1.0, { base: p.y - 0.6, move: f });
        w.kind = 'bow';
        return w;
    }
    function raftRim(cx, cz, r, rim) {
        return rim.reduce(function (out, a) {
            return out.concat(arc(cx, cz, r - 0.12, a[0], a[1], { t: 0.24, h: 2.4, base: -1.2, kind: 'unseen' }));
        }, []);
    }

    /* A brick wall across the hole at z, from x0 to x1, that a ball can go
       through (physics.js, "bricks"): `row` is a letter a brick, each of them
       one stack to the ground, 'r' for red and 'y' for the yellow ones that
       are only stood there. `first` numbers them, so two walls on a hole do
       not share numbers. */
    var BRICK = { r: 50, y: 14, t: 0.3, h: 0.72 };
    function brickwork(z, x0, x1, row, first) {
        var w = (x1 - x0) / row.length;
        return row.split('').map(function (c, i) {
            var b = wall(x0 + i * w, z - BRICK.t / 2, w, BRICK.t, BRICK.h, { base: 0, kind: 'brick' });
            b.toll = BRICK[c]; b.brick = (first || 0) + i; b.soft = c === 'y';
            return b;
        });
    }

    /* Rows of creatures that march and can be knocked out: bricks with a
       `move`. `breed` is which of the three drawings it is (render-machines
       "the horde"). */
    function invaders(H) {
        return H.rows.reduce(function (out, z, r) {
            for (var i = 0, w; i < H.n; i++) {
                w = wall(H.w / 2 + (i - (H.n - 1) / 2) * H.pitch - H.size / 2, z - 0.16, H.size, 0.32, 0.72,
                    { base: 0, kind: 'alien', move: { axis: 'x', amp: r % 2 ? -H.amp : H.amp, speed: H.speed, phase: 0 } });
                w.toll = H.toll; w.brick = r * H.n + i; w.breed = r % 3;
                out.push(w);
            }
            return out;
        }, []);
    }

    /* Loose balls (physics.js, "loose balls"), for a hole's `loose` list. A
       bowl is bigger than the cup, so it lies in the way and never drops in,
       and heavier than the player's ball; a pool ball is about the player's
       own size and falls into any pocket. `look` is what render-machines draws. */
    function bowl(x, z, colour, o) {
        o = o || {};
        return { x: x, z: z, y: o.y || 0, r: 0.42, m: o.m || 1.5, drag: 0.5, look: { bowl: colour, yaw: o.yaw || 0 } };
    }
    // A curling stone: granite with a coloured handle, heavy, and it slides.
    function stone(x, z, colour, yaw) {
        return { x: x, z: z, y: 0, r: 0.4, m: 2.4, drag: 0.35, look: { stone: colour, yaw: yaw || 0 } };
    }
    /* A curling sheet: pebbled ice w across and d long from (x, z), which the
       player sweeps in front of the ball (physics.js, "sweeping"). The house
       is painted round the cup (render-machines, addHouse). */
    function sheet(x, z, w, d) {
        var p = pad(x, z, w, d, 0, 'ice');
        p.sheet = true;
        return p;
    }
    function poolBall(x, z, n, y) {
        return { x: x, z: z, y: y || 0, r: 0.2, m: 0.5, drag: 0.1, look: { n: n } };
    }

    /* A speed tile: a rollover of radius r at (cx, cz) that adds `kick` to a
       rolling ball's speed along its own heading, once per crossing
       (physics.substep, "a speed tile"). An inlay, like a launch pad. */
    function rollover(cx, cz, r, kick, y) {
        var p = pad(cx - r, cz - r, 2 * r, 2 * r, y || 0, 'wood');
        p.r = r;
        p.rIn = r;
        p.inlay = true;
        p.boost = kick === undefined ? 6 : kick;
        return p;
    }

    function belt(x, z, w, d, ax, az, opts) {
        var o = opts || {};
        var p = pad(x, z, w, d, o.y || 0, o.kind || 'wood');
        p.push = { x: ax, z: az };
        return p;
    }

    function pipe(x, z, tx, tz, yaw, r) {
        return { x: x, z: z, r: r === undefined ? 0.85 : r, tx: tx, tz: tz, yaw: yaw || 0 };
    }

    /* A loop-the-loop, by its foot: the ball rolls in at (x, z) heading along
       `yaw`, goes round a circle of radius R (the path of its middle) and
       comes out `shift` to the right of where it went in, still heading along
       `yaw`. physics.js has the rule ("the loop"), and its one number to
       remember: the foot wants about √(5·g·R) of speed and the boards take
       some off, so a 1.1 loop wants about 14 — a firm mallet, never a putter. */
    function loop(x, z, yaw, R, shift) {
        return { x: x, z: z, yaw: yaw || 0, R: R === undefined ? 1.1 : R,
            shift: shift === undefined ? 1 : shift };
    }

    // Both ends of a two-way one, each pointing away from the other.
    function pipes(ax, az, bx, bz, r) {
        var yaw = Math.atan2(bx - ax, bz - az);
        return [
            pipe(ax, az, bx, bz, yaw, r),
            pipe(bx, bz, ax, az, yaw + Math.PI, r)
        ];
    }

    /* ── drawn shapes: a hole as a picture ──────────────────────────────

       Every pad above is a rectangle with something done to it, or a disc,
       or a road — ground written as so many boxes. Freeform golf is written
       the other way round: the ground is a *picture*, and the picture is a
       function. `SD` is a handful of signed distances (negative inside,
       positive outside, the distance to the edge either way) and the ways to
       put them together, and `form` turns one into a pad:

         SD.disc(cx, cz, r)            a circle
         SD.ring(cx, cz, R, t)         a band t either side of a circle
         SD.box(cx, cz, hw, hd, r)     a rectangle, its corners rounded by r
         SD.stroke(points, r)          a line through the points, r either
                                       side of it, round at the ends
         SD.poly(points)               any polygon, convex or not
         SD.union(a, b, …)             all of them
         SD.cut(a, b)                  a with b taken out of it
         SD.inter(a, b)                only where both are
         SD.grow(a, d)                 a, d bigger all round (d < 0: smaller)

       So a spiral is a disc with a stroke wound through it cut out, a
       fractal is a triangle with triangles cut out of it again and again,
       and a maze is a line drawn through a grid, grown to a lane's width.
       None of it is a box, and nothing about the hole needed to be.

       `form` samples the function once on a square grid (`res` apart, over
       `box`), and that grid is everything the game ever reads: the physics
       asks it whether a point is on the ground (physics.maskHas), and its
       marching squares are the outline the renderer extrudes and the line
       the rails stand along (`maskRails`), so the edge the ball rolls off and
       the edge drawn are one edge. The author's function is never called
       again after the hole is built. A drawn shape is one piece of ground,
       with as many holes in it as it likes; two pieces are two pads. Its
       level and tilt are a pad's (`y`, `sx`, `sz`) — the picture is only the
       outline — and `open: true` leaves every edge of it unrailed. */
    var SD = {
        disc: function (cx, cz, r) {
            return function (x, z) {
                var dx = x - cx, dz = z - cz;
                return Math.sqrt(dx * dx + dz * dz) - r;
            };
        },
        ring: function (cx, cz, R, t) {
            return function (x, z) {
                var dx = x - cx, dz = z - cz;
                return Math.abs(Math.sqrt(dx * dx + dz * dz) - R) - t;
            };
        },
        box: function (cx, cz, hw, hd, r) {
            r = r || 0;
            return function (x, z) {
                var qx = Math.abs(x - cx) - hw + r, qz = Math.abs(z - cz) - hd + r;
                var ox = Math.max(qx, 0), oz = Math.max(qz, 0);
                return Math.sqrt(ox * ox + oz * oz) + Math.min(Math.max(qx, qz), 0) - r;
            };
        },
        stroke: function (pts, r) {
            var n = pts.length - 1;
            var axA = new Float64Array(n), azA = new Float64Array(n);
            var exA = new Float64Array(n), ezA = new Float64Array(n), iqA = new Float64Array(n);
            for (var k = 0; k < n; k++) {
                var ax = pts[k][0], az = pts[k][1];
                var ex = pts[k + 1][0] - ax, ez = pts[k + 1][1] - az;
                var q = ex * ex + ez * ez;
                axA[k] = ax; azA[k] = az; exA[k] = ex; ezA[k] = ez;
                iqA[k] = q > 0 ? 1 / q : 0;
            }
            return function (x, z) {
                var best = Infinity, i, ax, az, ex, ez, t, dx, dz, q;
                for (i = 0; i < n; i++) {
                    ax = axA[i]; az = azA[i];
                    ex = exA[i]; ez = ezA[i];
                    t = ((x - ax) * ex + (z - az) * ez) * iqA[i];
                    t = t < 0 ? 0 : t > 1 ? 1 : t;
                    dx = x - ax - ex * t; dz = z - az - ez * t;
                    q = dx * dx + dz * dz;
                    if (q < best) best = q;
                }
                return Math.sqrt(best) - r;
            };
        },
        // The distance to the nearest side, and the sign from the crossings.
        poly: function (pts) {
            var n = pts.length;
            var pxA = new Float64Array(n), pzA = new Float64Array(n), jzA = new Float64Array(n);
            var exA = new Float64Array(n), ezA = new Float64Array(n), iqA = new Float64Array(n);
            for (var k = 0, jj = n - 1; k < n; jj = k, k++) {
                var ex = pts[jj][0] - pts[k][0], ez = pts[jj][1] - pts[k][1];
                pxA[k] = pts[k][0]; pzA[k] = pts[k][1]; jzA[k] = pts[jj][1];
                exA[k] = ex; ezA[k] = ez;
                iqA[k] = 1 / (ex * ex + ez * ez);
            }
            return function (x, z) {
                var d = Infinity, s = 1, i, ex, ez, wx, wz, t, bx, bz, q, c0, c1, c2;
                for (i = 0; i < n; i++) {
                    ex = exA[i]; ez = ezA[i];
                    wx = x - pxA[i]; wz = z - pzA[i];
                    t = (wx * ex + wz * ez) * iqA[i];
                    t = t < 0 ? 0 : t > 1 ? 1 : t;
                    bx = wx - ex * t; bz = wz - ez * t;
                    q = bx * bx + bz * bz;
                    if (q < d) d = q;
                    c0 = z >= pzA[i]; c1 = z < jzA[i]; c2 = ex * wz > ez * wx;
                    if ((c0 && c1 && c2) || (!c0 && !c1 && !c2)) s = -s;
                }
                return s * Math.sqrt(d);
            };
        },
        union: function () {
            var fs = Array.prototype.slice.call(arguments);
            return function (x, z) {
                var m = Infinity, i, v;
                for (i = 0; i < fs.length; i++) { v = fs[i](x, z); if (v < m) m = v; }
                return m;
            };
        },
        cut: function (a, b) {
            return function (x, z) { return Math.max(a(x, z), -b(x, z)); };
        },
        inter: function (a, b) {
            return function (x, z) { return Math.max(a(x, z), b(x, z)); };
        },
        grow: function (a, d) {
            return function (x, z) { return a(x, z) - d; };
        }
    };

    /* The outline of a sampled shape, as closed rings walked with the ground
       on their left: anticlockwise round the outside (atan2's sense, as every
       outline in the game is walked) and clockwise round each hole, so the
       sign of a ring's area says which it is. Marching squares, with each
       crossing put where the samples either side interpolate to zero — the
       same interpolation maskHas reads — and the two saddle cases settled by
       the middle of the cell. Segments are joined by the cell side they
       cross, never by comparing coordinates, so every ring closes exactly. */
    // [from side, to side] per corner case: 1 bottom-left, 2 bottom-right,
    // 4 top-right, 8 top-left inside; sides 0 bottom, 1 right, 2 top, 3 left.
    var MARCH = {
        1: [[0, 3]], 2: [[1, 0]], 3: [[1, 3]], 4: [[2, 1]], 6: [[2, 0]], 7: [[2, 3]],
        8: [[3, 2]], 9: [[0, 2]], 11: [[1, 2]], 12: [[3, 1]], 13: [[0, 1]], 14: [[3, 0]]
    };
    function marchRings(m) {
        var nx = m.nx, nz = m.nz, v = m.v, next = new Map(), i, j, c, k, s, segs;
        function side(e, ci, cj) {
            // A cell side by its lower corner: even for along x, odd for along z.
            return e === 0 ? (cj * nx + ci) * 2 : e === 1 ? (cj * nx + ci + 1) * 2 + 1
                : e === 2 ? ((cj + 1) * nx + ci) * 2 : (cj * nx + ci) * 2 + 1;
        }
        function cross(key) {
            var o = key >> 1, ci = o % nx, cj = (o - ci) / nx, up = key & 1;
            var a = v[o], b = v[up ? o + nx : o + 1], t = a / (a - b);
            return [m.x0 + (ci + (up ? 0 : t)) * m.d, m.z0 + (cj + (up ? t : 0)) * m.d];
        }
        for (j = 0; j < nz - 1; j++) {
            for (i = 0; i < nx - 1; i++) {
                k = j * nx + i;
                c = (v[k] <= 0 ? 1 : 0) | (v[k + 1] <= 0 ? 2 : 0) |
                    (v[k + nx + 1] <= 0 ? 4 : 0) | (v[k + nx] <= 0 ? 8 : 0);
                if (c === 5) {
                    segs = (v[k] + v[k + 1] + v[k + nx] + v[k + nx + 1]) <= 0 ? [[0, 1], [2, 3]] : [[0, 3], [2, 1]];
                } else if (c === 10) {
                    segs = (v[k] + v[k + 1] + v[k + nx] + v[k + nx + 1]) <= 0 ? [[3, 0], [1, 2]] : [[1, 0], [3, 2]];
                } else {
                    segs = MARCH[c];
                }
                if (!segs) continue;
                for (s = 0; s < segs.length; s++) next.set(side(segs[s][0], i, j), side(segs[s][1], i, j));
            }
        }
        var rings = [], seen = new Set(), ring, at;
        next.forEach(function (to, from) {
            if (seen.has(from)) return;
            ring = [];
            at = from;
            while (!seen.has(at)) {
                seen.add(at);
                ring.push(cross(at));
                at = next.get(at);
            }
            rings.push(ring);
        });
        return rings;
    }

    function ringArea(r) {
        var a = 0, i, p, q;
        for (i = 0; i < r.length; i++) {
            p = r[i]; q = r[(i + 1) % r.length];
            a += p[0] * q[1] - q[0] * p[1];
        }
        return a / 2;
    }

    // Douglas–Peucker on a closed ring: split at the point furthest from the
    // first, and simplify both halves to within `tol`.
    function simplifyRing(r, tol) {
        if (r.length < 8) return r;
        var far = 0, best = -1, i, dx, dz, q;
        for (i = 1; i < r.length; i++) {
            dx = r[i][0] - r[0][0]; dz = r[i][1] - r[0][1];
            q = dx * dx + dz * dz;
            if (q > best) { best = q; far = i; }
        }
        function dp(a, b, out) {
            var ax = r[a][0], az = r[a][1], ex = r[b % r.length][0] - ax, ez = r[b % r.length][1] - az;
            var L = Math.sqrt(ex * ex + ez * ez) || 1e-9, k, d, worst = -1, at = -1;
            for (k = a + 1; k < b; k++) {
                d = Math.abs((r[k][0] - ax) * ez - (r[k][1] - az) * ex) / L;
                if (d > worst) { worst = d; at = k; }
            }
            if (worst > tol) { dp(a, at, out); dp(at, b, out); } else out.push(r[a]);
        }
        var out = [];
        dp(0, far, out);
        dp(far, r.length, out);
        return out;
    }

    function inRing(r, x, z) {
        var inside = false, i, j;
        for (i = 0, j = r.length - 1; i < r.length; j = i++) {
            if ((r[i][1] > z) !== (r[j][1] > z) &&
                x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
        }
        return inside;
    }

    function form(f, o) {
        var res = o.res || 0.1, b = o.box, i, j, val, k;
        var x0 = b[0] - 2 * res, z0 = b[1] - 2 * res;
        var nx = Math.ceil((b[2] - b[0]) / res) + 5, nz = Math.ceil((b[3] - b[1]) / res) + 5;
        var v = new Float32Array(nx * nz);
        for (j = 0; j < nz; j++) {
            for (i = 0; i < nx; i++) {
                val = f(x0 + i * res, z0 + j * res);
                // The grid's own border is always outside, so every ring closes.
                if (i < 1 || j < 1 || i > nx - 2 || j > nz - 2) val = Math.max(val, res);
                // Nothing exactly on the line: a crossing on a corner is two at once.
                v[j * nx + i] = val === 0 ? 1e-7 : val;
            }
        }
        var m = { x0: x0, z0: z0, d: res, nx: nx, nz: nz, v: v };
        /* Specks are not ground. Anything under four cells across — a
           Mandelbrot's satellites, a sliver left between two cut-outs — is
           filled in (a hole) or wiped out (an island) in the grid itself, so
           the ball cannot find a crumb of floor the picture does not show. */
        var keep = [], rings = marchRings(m);
        rings.forEach(function (r) {
            var a = ringArea(r);
            if (Math.abs(a) >= 16 * res * res) { keep.push(r); return; }
            var lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
            r.forEach(function (p) {
                lo[0] = Math.min(lo[0], p[0]); lo[1] = Math.min(lo[1], p[1]);
                hi[0] = Math.max(hi[0], p[0]); hi[1] = Math.max(hi[1], p[1]);
            });
            for (j = Math.floor((lo[1] - z0) / res); j <= Math.ceil((hi[1] - z0) / res); j++) {
                for (i = Math.floor((lo[0] - x0) / res); i <= Math.ceil((hi[0] - x0) / res); i++) {
                    k = j * nx + i;
                    if (!inRing(r, x0 + i * res, z0 + j * res)) continue;
                    v[k] = a > 0 ? Math.max(v[k], res / 2) : Math.min(v[k], -res / 2);
                }
            }
        });
        if (keep.length !== rings.length) {
            keep = marchRings(m).filter(function (r) { return Math.abs(ringArea(r)) >= 16 * res * res; });
        }
        keep = keep.map(function (r) { return simplifyRing(r, o.tol || res * 0.25); });
        var outer = keep.filter(function (r) { return ringArea(r) > 0; });
        if (outer.length !== 1) {
            throw new Error('form: a drawn shape is one piece of ground, and this one is ' + outer.length);
        }
        var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        outer[0].forEach(function (p) {
            minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
            minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
        });
        var p = pad(minX, minZ, maxX - minX, maxZ - minZ, o.y, o.kind, o.sx, o.sz);
        p.mask = m;
        p.rings = outer.concat(keep.filter(function (r) { return ringArea(r) < 0; }));
        if (o.open) p.open = true;
        if (o.openHoles) p.openHoles = true;
        if (o.mirror) p.mirror = o.mirror;
        /* A Voronoi cell's grid is let out by a cell's width all round and
           physics.cellHas trims it back to exactly the seed's own ground (see
           there for why); the box grows with it. The rings stay as sampled. */
        if (o.cell) {
            p.cell = o.cell;
            for (k = 0; k < v.length; k++) v[k] -= res;
            p.x -= res; p.z -= res; p.w += 2 * res; p.d += 2 * res;
        }
        return p;
    }

    /* A turning ring with a door in it: chords of `arc` round (cx, cz) at
       radius R, every one carrying the same `orbit` (physics.wallBox), so the
       ring goes round as one thing at w radians a second — positive is
       clockwise seen from above, as a yaw is. The door is `door` units of arc
       centred on bearing `at` (atan2's, as `arc` measures) when the clock
       reads zero; the renderer draws the ring as the one curve it is. */
    function dial(cx, cz, R, w, opts) {
        var o = opts || {}, t = o.t === undefined ? 0.3 : o.t, h = o.h === undefined ? 0.55 : o.h;
        var base = o.base === undefined ? -0.1 : o.base, half = (o.door || 1.3) / R / 2;
        var at = o.at || 0, a0 = at + half, a1 = at + Math.PI * 2 - half;
        var ring = { cx: cx, cz: cz, R: R, a0: a0, a1: a1, t: t, h: h, base: base };
        return arc(cx, cz, R, a0, a1, {
            t: t, h: h, base: base, n: Math.ceil(R * (a1 - a0) / 0.42), kind: o.kind
        }).map(function (wl) {
            wl.orbit = { x: cx, z: cz, w: w, r: R, phase: o.phase || 0, ring: ring };
            return wl;
        });
    }

    /* ── the long game ──────────────────────────────────────────────────

       Everything above is mini golf: a lane, a rail, an obstacle in the middle
       of it. The parkland course at the bottom of this file is not, and it is
       authored differently, because a full-size hole is not a lane — it is a
       stack of strips running from the tee up to the green, and the interest
       is in which strip you land on.

       `bands` lays them out. A row is a depth followed by cells laid west to
       east from x = 0: [width, kind] and, for a bunker, [width, kind, dy]. A
       null kind leaves a hole in the ground, which is where a lake goes — the
       water rectangle goes under it and the shoreline into `gaps`, exactly as
       on the older holes.

       Two things fall out of this for free. Cells of different kinds at the
       same height are neighbours, so `enclose` puts no rail between a fairway
       and its rough: the only rails a parkland hole gets are the ones around
       the outside of the whole property, which is what the boundary fence of a
       real course is. And a bunker sitting a hand's breadth below the grass is
       a step the ball can roll into and — just — climb back out of, because
       DIP is inside CONFIG.STEP_UP. Any deeper and a bunker would be a well.

       ── the row that climbs ──

       A row may be written as an options object instead of a bare depth, and
       that is how a hole gets height in it:

         [{ d: 5, sz: 0.16 }, [6, rgh], [10, fwy], [3, rgh]]

       `sz` tilts the whole row along the line of play, and the level carries
       over into the next row on its own — write the rises and the terraces
       follow. `y` sets the level outright where a hole would rather say it
       than count it. A cell's third number stays what it always was, an offset
       from whatever the row is standing at, so DIP is still DIP on a fairway
       that is a metre above the tee.

       The reason the tilt belongs to the *row* rather than to the cell is the
       one thing that could go wrong with it: every cell in a row shares a
       z-range, so a row-wide tilt leaves every west–east seam at exactly the
       height it was, and `enclose` still finds no rail between a fairway and
       its rough. A cell that tilted on its own would step away from its
       neighbour and fence itself in. */
    var DIP = -0.12;

    function bands(z0, rows, x0, opts) {
        var pads = [], z = z0, y = 0, i, j, row, spec, sz, c, x, p, cells, plan = [];
        for (i = 0; i < rows.length; i++) {
            row = rows[i];
            spec = typeof row[0] === 'number' ? { d: row[0] } : row[0];
            if (spec.y !== undefined) y = spec.y;
            sz = spec.sz || 0;
            x = x0 || 0;
            cells = [];
            for (j = 1; j < row.length; j++) {
                c = row[j];
                p = c[1] ? pad(x, z, c[0], spec.d, y + (c[2] || 0), c[1], 0, sz) : null;
                if (p) pads.push(p);
                cells.push({ x0: x, x1: x + c[0], kind: c[1] || null, dy: c[2] || 0, pad: p });
                x += c[0];
            }
            plan.push({ z: z, d: spec.d, cells: cells });
            z += spec.d;
            y += sz * spec.d;
        }
        if (opts && opts.mow) mow(plan, opts.mow, opts.multi);
        return merge(pads);
    }

    /* ── the mown line ────────────────────────────────────────────────────

       A row is how a hole is written, and a fairway written in rows is a
       stack of rectangles: dead straight down both sides, stepping sideways
       wherever one row is wider than the next, and stopping in a straight
       line across the hole at either end. Nothing mown looks like that. A
       greenkeeper follows the ground and the eye, and what he leaves is a
       ribbon — swelling and narrowing, bending where the hole bends, and
       rounded off at each end.

       So once the rows are laid, every run of rows with one fairway in each is
       given one (physics.mowEdge says what one is), and the cells on either
       side of it are cut to its edges. What decides the shape:

       - **The rows still say where the fairway is.** The ribbon's centre and
         width are each row's own, held through the middle of the row and eased
         into the next across the seam, so a dogleg written as three rows each
         a unit further left comes out as one bend.
       - **The edges wander, each its own way.** Three long sines a side, nine
         to twenty-three units, at most `MOW_AMP` — and never more than a third
         of the rough beside the fairway or an eighth of the fairway itself,
         because a fairway that wanders off its own row is a different hole.
       - **The ends are round**, over `MOW_END` or less: a quarter-ellipse,
         which meets the hole square at its tip. Only where there is rough on
         both sides and rough beyond the end, though. A fairway that runs up
         to the lip of a canyon or the bank of a lake stops where it was
         written, because there the straight edge is the hazard's and not the
         mower's.
       - **Only rough gives way.** A side is curved only where every row of
         the run has rough beside the fairway at the same level. A null cell
         is a hole in the world and its edge is not the mower's to move.

       None of it changes a height. Fairway and rough in one row are the same
       plane and the same field (that is what `bands` and `shape` are for), so
       moving the line between them moves what the ground is made of and
       nowhere where it is. */
    var MOW_AMP = 0.9;
    var MOW_WAVES = [[9, 0.25], [14.5, 0.4], [23, 0.35]];  // wavelength, share of amp
    var MOW_BLEND = 2.5;    // half-length of the ease across a seam between rows
    var MOW_END = 2.5;      // how far a rounded end reaches back into the run
    var MOW_KEEP = 0.5;     // the least rough a curve may leave beside it
    var MOW_LEAST = 1;      // …and the least fairway, measured from its far edge

    function mow(plan, seed, multi) {
        var rnd = seeded(typeof seed === 'number' ? seed : 1), i = 0, j, k, run, a, b;
        if (multi) return mowAll(plan, rnd);
        function fairwayOf(row) {
            var hit = -1, q;
            for (q = 0; q < row.cells.length; q++) {
                if (row.cells[q].kind !== 'fairway') continue;
                if (hit >= 0) return -1;            // two fairways in one row: leave it
                hit = q;
            }
            return hit;
        }
        while (i < plan.length) {
            k = fairwayOf(plan[i]);
            if (k < 0) { i++; continue; }
            run = [{ row: plan[i], k: k }];
            for (j = i + 1; j < plan.length; j++) {
                k = fairwayOf(plan[j]);
                if (k < 0) break;
                a = run[run.length - 1].row.cells[run[run.length - 1].k];
                b = plan[j].cells[k];
                if (b.x1 <= a.x0 + 1 || b.x0 >= a.x1 - 1) break;   // not the same fairway
                run.push({ row: plan[j], k: k });
            }
            ribbon(run, plan[i - 1], plan[j], rnd);
            i = j;
        }
    }

    /* …and a row with more than one fairway in it, which is what a course
       laid out on one piece of ground is (Lyngvik Links: six holes side by
       side, so a row crosses two or three of them). `mow` leaves such a
       row alone, and it has to — every hole written before this one was
       mown on that rule, and changing it would move their edges. This is
       the same ribbon, opt-in (`commons(…, { multi: true })`): each
       fairway cell joins the run whose last cell sits over it in the row
       before, and a run ends when its column stops having a fairway. Two
       holes' ribbons may share the rough between them; one takes its west
       edge and the other its east. */
    function mowAll(plan, rnd) {
        var open = [], done = [], i, q, c, j, r, last, hit, next;
        for (i = 0; i < plan.length; i++) {
            next = [];
            for (q = 0; q < plan[i].cells.length; q++) {
                c = plan[i].cells[q];
                if (c.kind !== 'fairway') continue;
                hit = null;
                for (j = 0; j < open.length && !hit; j++) {
                    r = open[j];
                    last = r.run[r.run.length - 1];
                    last = last.row.cells[last.k];
                    if (!(c.x1 <= last.x0 + 1 || c.x0 >= last.x1 - 1)) hit = r;
                }
                if (hit) open.splice(open.indexOf(hit), 1);
                else hit = { start: i, run: [] };
                hit.run.push({ row: plan[i], k: q });
                hit.end = i;
                next.push(hit);
            }
            done = done.concat(open);
            open = next;
        }
        done = done.concat(open).sort(function (x, y) { return x.start - y.start; });
        done.forEach(function (r) { ribbon(r.run, plan[r.start - 1], plan[r.end + 1], rnd); });
    }

    // Rough the whole way across a cell's width, at its level: the only thing
    // a fairway may round its end off into.
    function roughAcross(row, cell) {
        if (!row) return false;
        var q, c, any = false;
        for (q = 0; q < row.cells.length; q++) {
            c = row.cells[q];
            if (c.x1 <= cell.x0 - MOW_KEEP || c.x0 >= cell.x1 + MOW_KEEP) continue;
            if (c.kind !== 'rough' || c.dy !== cell.dy) return false;
            any = true;
        }
        return any;
    }

    function ribbon(run, before, after, rnd) {
        var n = run.length, k, e, cell, west, east, W = true, E = true;
        var widest = 0, narrow = Infinity, ampW = MOW_AMP, ampE = MOW_AMP;
        for (k = 0; k < n; k++) {
            e = run[k];
            cell = e.row.cells[e.k];
            west = e.row.cells[e.k - 1];
            east = e.row.cells[e.k + 1];
            if (!west || west.kind !== 'rough' || west.dy !== cell.dy) W = false;
            else ampW = Math.min(ampW, (west.x1 - west.x0) / 3);
            if (!east || east.kind !== 'rough' || east.dy !== cell.dy) E = false;
            else ampE = Math.min(ampE, (east.x1 - east.x0) / 3);
            narrow = Math.min(narrow, cell.x1 - cell.x0);
            widest = Math.max(widest, cell.x1 - cell.x0);
        }
        if (!W && !E) return;
        ampW = Math.min(ampW, narrow / 8);
        ampE = Math.min(ampE, narrow / 8);

        var first = run[0].row.cells[run[0].k], last = run[n - 1].row.cells[run[n - 1].k];
        var r = {
            z0: run[0].row.z,
            z1: run[n - 1].row.z + run[n - 1].row.d,
            c: [], h: [], w: [], e: [],
            t0: 0, t1: 0
        };
        if (W && E && roughAcross(before, first)) {
            r.t0 = Math.min(MOW_END, (first.x1 - first.x0) * 0.4, run[0].row.d);
        }
        if (W && E && roughAcross(after, last)) {
            r.t1 = Math.min(MOW_END, (last.x1 - last.x0) * 0.4, run[n - 1].row.d);
        }
        for (k = 0; k < n; k++) {
            var row = run[k].row, c = row.cells[run[k].k];
            var lin = k ? Math.min(MOW_BLEND, row.d / 2, run[k - 1].row.d / 2) : 0;
            var lout = k < n - 1 ? Math.min(MOW_BLEND, row.d / 2, run[k + 1].row.d / 2) : 0;
            r.c.push([row.z + lin, (c.x0 + c.x1) / 2], [row.z + row.d - lout, (c.x0 + c.x1) / 2]);
            r.h.push([row.z + lin, (c.x1 - c.x0) / 2], [row.z + row.d - lout, (c.x1 - c.x0) / 2]);
        }
        for (k = 0; k < MOW_WAVES.length; k++) {
            r.w.push([Math.PI * 2 / MOW_WAVES[k][0], (W ? ampW : 0) * MOW_WAVES[k][1], rnd() * Math.PI * 2]);
            r.e.push([Math.PI * 2 / MOW_WAVES[k][0], (E ? ampE : 0) * MOW_WAVES[k][1], rnd() * Math.PI * 2]);
        }

        // One edge object per seam per row, held by the pads on both sides.
        for (k = 0; k < n; k++) {
            e = run[k];
            cell = e.row.cells[e.k];
            west = e.row.cells[e.k - 1];
            east = e.row.cells[e.k + 1];
            // A side that is not mown keeps the cell's own straight edge.
            if (W) {
                cell.pad.west = west.pad.east =
                    { r: r, s: -1, lo: west.x0 + MOW_KEEP, hi: cell.x1 - MOW_LEAST };
            }
            if (E) {
                cell.pad.east = east.pad.west =
                    { r: r, s: 1, lo: cell.x0 + MOW_LEAST, hi: east.x1 - MOW_KEEP };
            }
            /* Ground with no hump on it is drawn as a plain box, which knows
               nothing of a mown side: the pad next door stopped at the curve,
               the box at its own straight edge, and its bare wall stood in the
               gap (Hakone 5). An empty list has it drawn as ground is. */
            [W && west, cell, E && east].forEach(function (c) {
                if (c && !c.pad.bumps) c.pad.bumps = [];
            });
        }
    }

    // Two edges are the same edge if a pad on either side would be cut alike.
    function sameEdge(a, b) {
        if (!a || !b) return !a && !b;
        return a.r === b.r && a.s === b.s && a.lo === b.lo && a.hi === b.hi;
    }

    /* ── the country a hole stands in ─────────────────────────────────────

       `bands` writes a property and `enclose` fences it, and on a mini golf
       lane that fence *is* the hole — the rail is the thing you play the
       angles off. On a full-size one it is a lie. A parkland hole is not a
       bathtub with trees painted down the sides of it: the ground carries on
       past the last cut of rough into country that is nobody's fairway, and
       what stops you going there is a rule rather than a kerb.

       Whinstone already plays that way, and the only reason it could is that
       its ground runs a dozen units past its boundary in every direction.
       `commons` hands a hole written in rows the same thing without rewriting
       it: a margin of rough on both ends of every row, and a flat apron before
       the first row and after the last.

       The margins belonging to the *rows* is the whole trick. A strip of
       country leaves the property at exactly the height and the tilt of the
       row it continues, so there is no step anywhere down either side of the
       hole — and therefore nothing for a rail to be built on even if one were
       asked for. The head apron stands at the level the first row starts from
       and the tail apron carries on at the level the last one ended, so the
       two ends are seamless as well. And the x origin moves out to -m, so
       every coordinate the hole was already written in is exactly where it
       always was.

       What comes back is the ground and the boundary that goes with it: the
       property line the rows themselves describe, which is where the rail used
       to stand and is now a line of white stakes. The four margins are
       separately settable because one hole in twelve wants less of one — a
       lake at the boundary has to have a bank above its own surface, and on a
       hole that tilts, ground twelve units further down the fall is twelve
       units lower. */
    function commons(z0, rows, opts) {
        var o = opts || {}, kind = o.kind || 'rough';
        var m = o.m === undefined ? 12 : o.m;
        var w = o.w === undefined ? m : o.w;     // west, east, near, far
        var e = o.e === undefined ? m : o.e;
        var s = o.s === undefined ? m : o.s;
        var f = o.f === undefined ? m : o.f;
        var out = [], i, j, row, rw, span = 0, depth = 0, y0;

        for (i = 0; i < rows.length; i++) {
            for (j = 1, rw = 0; j < rows[i].length; j++) rw += rows[i][j][0];
            if (rw > span) span = rw;
            depth += typeof rows[i][0] === 'number' ? rows[i][0] : rows[i][0].d;
        }
        y0 = typeof rows[0][0] === 'number' ? 0 : (rows[0][0].y || 0);

        out.push([{ d: s, y: y0 }, [w + span + e, kind]]);
        for (i = 0; i < rows.length; i++) {
            row = rows[i];
            for (j = 1, rw = 0; j < row.length; j++) rw += row[j][0];
            out.push([row[0]].concat([[w, kind]], row.slice(1),
                                     [[e + span - rw, kind]]));
        }
        out.push([f, [w + span + e, kind]]);

        /* The fairway is mown rather than ruled (see `mow`), unless a hole
           says otherwise. Its wander is seeded off the rows themselves, so a
           hole is the same hole on every load and two holes written alike
           still do not share an edge. */
        var made = bands(z0 - s, out, -w,
            { mow: o.mow === false ? 0 : (o.mow || rowSeed(rows)), multi: o.multi });
        return {
            pads: o.ruled ? made : naturalBanks(made, z0 - s, out, rowSeed(rows)),
            fence: { x: 0, z: z0, w: span, d: depth }
        };
    }

    /* A row that climbs (or falls) more than BANK_SZ is written as a plane, and
       was drawn as one: a ramp the whole width of the hole with a ruled line
       along its foot and another along its top, on two dozen holes (the owner
       of High Pasture, v1.561.3: "the incline near the green is still
       unrefined and symmetrical and straight lines"). So each gets a bump
       that turns it into a bank (physics.bankAt): both lines weave, each its
       own way, and the ground eases over them. The levels either side are the
       ones the rows say. It reaches out over the rows next to it, `BANK_OUT`
       at most and never over half of one, and hardly at all on to a fairway,
       which has to hold a ball: there the line weaves back into the bank
       instead. A row says `reach: [before, after]`
       where a green, a tee or water wants it nearer, and `ruled: true` (on the
       row or the hole) keeps the plane. */
    var BANK_SZ = 0.2, BANK_OUT = 2.4;
    function naturalBanks(pads, z0, rows, seed) {
        var z = z0, x0 = Infinity, x1 = -Infinity;
        function deep(i) { var s = rows[i] && rows[i][0]; return s === undefined ? 0 : typeof s === 'number' ? s : s.d; }
        function mown(k) { return !!rows[k] && rows[k].slice(1).some(function (c) { return c[1] === fwy; }); }
        pads.forEach(function (p) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x + p.w); });
        rows.forEach(function (row, i) {
            var s = row[0], d = deep(i), at = z;
            z += d;
            if (typeof s === 'number' || s.ruled || Math.abs(s.sz || 0) < BANK_SZ) return;
            // A fairway on the ramp itself is as steep as it may be already.
            if (mown(i)) return;
            var rnd = seeded(seed + i * 131), reach = s.reach || [];
            // How far a side goes out: by the slope a fairway has left to give at the edge of its row.
            function out(k, own) {
                if (own !== undefined) return own;
                var lip = d * d / Math.abs(s.sz * d) * Math.max(0, 0.17 - Math.abs((rows[k] && rows[k][0].sz) || 0)) * 0.19;
                return Math.min(BANK_OUT, deep(k) * 0.35, mown(k) ? lip : Infinity);
            }
            var m0 = out(i - 1, reach[0]), m1 = out(i + 1, reach[1]), inner = d * 0.22 * Math.min(1, 0.35 / Math.abs(s.sz));
            function wave(len) { return Math.PI * 2 / (len * (0.8 + 0.4 * rnd())); }
            var bump = {
                bank: { x0: x0, x1: x1, z0: at, z1: at + d, h: s.sz * d, m0: m0, m1: m1,
                    n0: m0 < 1 ? inner : 0, n1: m1 < 1 ? inner : 0,
                    w: [wave(21), rnd() * 6.283, wave(9), rnd() * 6.283, wave(17), rnd() * 6.283, wave(8), rnd() * 6.283] },
                a: 0, cx: (x0 + x1) / 2, cz: at + d / 2, r: d / 2 + Math.max(m0, m1), size: 2.4
            };
            pads.forEach(function (p) {
                if (p.z < at + d + m1 && p.z + p.d > at - m0) p.bumps = (p.bumps || []).concat([bump]);
            });
        });
        return pads;
    }

    function rowSeed(rows) {
        var t = JSON.stringify(rows), h = 2166136261, i;
        for (i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
        return (h >>> 0) % 100000 + 1;
    }

    /* And the other axis, which is not a row at all: a cross-fall laid over a
       whole hole at once.

       A sidehill lie is the one piece of golf ground `bands` could never write,
       because a slope across the hole is a slope *within* every row, and a cell
       that tilted west to east would end at a different height from the cell
       beside it — a step down the length of the hole, and a rail down the
       middle of it. Tilting every pad together is what fixes that: each one is
       lifted by the plane's own height at its corner, so the surfaces still
       meet exactly where they used to and the only thing that changed is that
       the hole is now on the side of a hill.

       It composes with everything else. Bunkers are dished before this runs
       (`scoop` has no opinion about ground it has not been shown yet, and skips
       a pad that is already tilted), landforms are added after it, and the
       gradient the tests measure is the sum — so a cross-fall spends part of
       the surface's angle of repose and the field has to live inside the rest.
       Which is exactly the trade a sidehill lie is. */
    function tilt(pads, sx, sz, ox, oz) {
        var i, p;
        for (i = 0; i < pads.length; i++) {
            p = pads[i];
            p.y += (sx || 0) * (p.x - (ox || 0)) + (sz || 0) * (p.z - (oz || 0));
            p.sx = (p.sx || 0) + (sx || 0);
            p.sz = (p.sz || 0) + (sz || 0);
        }
        return pads;
    }

    /* Bands are how a hole is *written*; they are not how it should be drawn.
       Eight rows of a course that is rough down the left the whole way is
       eight identical strips of rough, and each one costs a slab, a stack of
       grass shells and a walk round its own boundary. So the rows are glued
       back together afterwards: two pads of the same kind, the same width and
       the same height, one ending where the other begins, are one pad.

       This is invisible everywhere else. The seam it removes was a seam the
       physics could not feel and the eye could not see — the surfaces tile in
       world space — and `enclose` gives exactly the same rails either way,
       because it already refused to fence an edge with a neighbour behind it. */
    function merge(pads) {
        var changed = true, i, j, a, b;
        while (changed) {
            changed = false;
            for (i = 0; i < pads.length && !changed; i++) {
                for (j = i + 1; j < pads.length && !changed; j++) {
                    a = pads[i]; b = pads[j];
                    if (a.kind !== b.kind || a.x !== b.x || a.w !== b.w || a.y !== b.y) continue;
                    if (a.sx || a.sz || b.sx || b.sz) continue;
                    if (!sameEdge(a.west, b.west) || !sameEdge(a.east, b.east)) continue;
                    if (Math.abs(a.z + a.d - b.z) > 1e-9 && Math.abs(b.z + b.d - a.z) > 1e-9) continue;
                    a.d += b.d;
                    a.z = Math.min(a.z, b.z);
                    pads.splice(j, 1);
                    changed = true;
                }
            }
        }
        return pads;
    }

    /* A tree, authored by its middle the way you would point at one.

       The solid part is the trunk and only the trunk. That is not a shortcut:
       nothing in the bag lifts a ball much above a metre and a half — the
       wedge tops out at about 1.6 — so a tree is a thing you go *round*, and
       making the canopy solid as well would only mean the ball stopping in
       mid-air. The trunk is well over the 0.24 the substepping guarantees, and
       the renderer puts the canopy on top of it.

       `y` is the ground the tree is standing on, and it matters the moment a
       hole has terraces in it: a trunk is placed off its own base rather than
       off the ground under it, so a tree on a shelf a metre up is a tree buried
       to the knee unless it is told where the shelf is.

       Leave `y` out and `build` looks the ground up instead, which is the
       answer that cannot go stale. Carrying the number by hand was fine while
       the parkland course was a table with a step in it; on ground that climbs
       four units and falls into a gorge it is a second copy of the height
       field kept in step by memory, and it was not being kept — trees stood a
       clear two units in the air on holes whose rows had been retilted, and
       nothing in the suite said so. The number is still worth having where a
       tree is meant to stand somewhere other than on the ground under its own
       middle; everywhere else, omitting it is now the better answer. */
    function tree(cx, cz, opts) {
        var o = opts || {};
        var t = o.t === undefined ? 0.62 : o.t;
        var w = wall(cx - t / 2, cz - t / 2, t, t, o.h === undefined ? 2.4 : o.h,
            { base: (o.y || 0) - 0.4, kind: 'tree' });
        if (o.y === undefined) w.seat = 0.4;      // how far its base sinks
        if (o.palm) w.palm = true;                // drawn as a palm (render.addTree)
        if (o.fir) w.fir = true;                  // …or as a mountain fir
        if (o.spruce) w.spruce = true;            // …or as a spruce, its boughs down to the grass (Tyresö)
        if (o.birch) w.birch = true;              // …or as a birch, white-stemmed (Home Turf)
        if (o.oak) w.oak = true;                  // …or as a broadleaf for certain
        if (o.crown) w.crown = o.crown;           // …its crown this many units across, read off a photo
        if (o.pine) w.pine = true;                // …or as a tall bare-trunk Scots pine (Svegs GK)
        if (o.still) w.still = true;              // a thicket's: drawn batched, no sway
        return w;
    }

    /* A stand of them along a line. A treeline is never one tree — and where
       the line runs up a slope, `y0`/`y1` walk the ground up with it. */
    /* A wood: trees scattered through an oval round (cx, cz), seeded so it is
       the same wood every load, no two trunks closer than `gap`, and none in
       a `clear` circle (keep(x, z, r): a fairway's line, a green, a tee).
       What a parkland uses at the edge of play instead of a line of stakes:
       a ball that strays into one is not out, it is among trunks, and the
       shot out is the penalty. Trunks are solid (see `tree`), canopies are
       not, and `build` seats every one on the ground. */
    function forest(cx, cz, rx, rz, n, seed, opts) {
        var o = opts || {}, rnd = seeded(seed || 1), out = [], tries = 0, a, r, x, z, i, ok;
        var gap = o.gap || 1.6, clear = o.clear || [];
        while (out.length < n && tries++ < n * 40) {
            a = rnd() * Math.PI * 2; r = Math.sqrt(rnd());
            x = cx + Math.cos(a) * rx * r; z = cz + Math.sin(a) * rz * r;
            ok = true;
            for (i = 0; i < out.length && ok; i++) {
                if (Math.hypot(out[i].x + out[i].w / 2 - x, out[i].z + out[i].d / 2 - z) < gap) ok = false;
            }
            for (i = 0; i < clear.length && ok; i++) {
                if (Math.hypot(clear[i].x - x, clear[i].z - z) < clear[i].r) ok = false;
            }
            if (ok) out.push(tree(x, z, { t: 0.42 + rnd() * 0.3, h: 2.6 + rnd() * 1.4, fir: o.fir, pine: o.pine, still: o.still }));
        }
        return out;
    }

    /* A thicket: one wood out of several overlapping ovals ([cx, cz, rx,
       rz, n] each), so its edge is ragged rather than an ellipse. Each oval
       keeps clear of the trunks the ones before it planted, so no two trunks
       anywhere in it are nearer than `gap`. */
    function thicket(lobes, seed, opts) {
        var o = opts || {}, out = [], gap = o.gap || 1.6;
        lobes.forEach(function (L, i) {
            var clear = (o.clear || []).concat(out.map(function (t) {
                return keep(t.x + t.w / 2, t.z + t.d / 2, gap);
            }));
            out = out.concat(forest(L[0], L[1], L[2], L[3], L[4], seed + i * 7,
                { gap: gap, still: o.still, fir: o.fir, pine: o.pine, clear: clear }));
        });
        return out;
    }

    function treeline(x0, z0, x1, z1, n, opts) {
        var out = [], i, f, o = opts || {}, y0 = o.y0, y1 = o.y1, c;
        for (i = 0; i < n; i++) {
            f = n === 1 ? 0.5 : i / (n - 1);
            c = o;
            if (y0 !== undefined) {
                c = { t: o.t, h: o.h, y: y0 + ((y1 === undefined ? y0 : y1) - y0) * f };
            }
            out.push(tree(x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, c));
        }
        return out;
    }

    /* A rock, and the reason it exists is that two of the three long courses
       have no trees on them and are not supposed to look empty. A heath has
       stone in it and so does a links, and a boulder is the one piece of
       scenery that belongs on ground whose whole subject is its own shape: it
       stands on the skyline of a crest and tells you there is a crest.

       Where a tree is solid only in its trunk, a rock is solid all the way up.
       That is not a special case, it is the ordinary one — a canopy is the
       exception, and it is an exception because nothing in the bag can fly
       over it, so a solid one would only ever mean the ball stopping in
       mid-air. A boulder is under a metre high and every lofted club in the
       bag clears it, so what is drawn is what the ball hits.

       Authored by its middle like a tree, and `y` is the ground it stands on
       for the same reason: a rock is placed off its own base, so one on a
       shelf a metre up is buried to the shoulder unless it is told where the
       shelf is. render.js shakes its lumps out of where it stands, so an
       outcrop is an outcrop rather than three copies of one stone. */
    function crag(cx, cz, opts) {
        var o = opts || {};
        var s = o.s === undefined ? 1.15 : o.s;
        var w = wall(cx - s / 2, cz - s / 2, s, s, o.h === undefined ? 0.85 : o.h,
            { base: (o.y || 0) - 0.3, kind: 'rock' });
        if (o.y === undefined) w.seat = 0.3;
        return w;
    }

    var CRAG_TRIES = 12;         // …rolls of the dice before a stone settles
    /* How much of the smaller of two stones the larger is allowed to cover.
       Overlapping is the whole trick — stones that merely touch read as a row
       of cobbles rather than as an outcrop — but two that share half their
       footprint are one stone drawn twice, with the seam between the two
       surfaces flickering wherever they cross and the smaller sometimes
       swallowed outright. Half is the line: below it an outcrop, above it a
       duplicate. */
    var CRAG_SHARE = 0.5;

    /* An outcrop: a scatter of them about a point, from a seed, so a hole gets
       a group of stones of different sizes rather than a row of identical
       ones. Deterministic like everything else in this file — a course that
       reshuffles itself is a course the tests cannot make a statement about. */
    function crags(cx, cz, spread, n, seed, opts) {
        var rnd = seeded(seed), out = [], i, o = opts || {}, t, x, z, s, h, k, ok;
        var j, b, bs, ox, oz;
        for (i = 0; i < n; i++) {
            /* Rejection sampling, and the loop is the point. The scatter used
               to take the first spot the dice gave it, and on a six-stone
               outcrop that meant a pair landing within a few centimetres of
               each other about once a hole — which the turntable's plan view
               shows as one lumpy stone and the audit reports as
               `stone-on-stone`. Rolling again costs nothing here (this runs
               once, at load) and it is still the same outcrop on every load,
               because the retries come out of the same seeded stream. */
            for (k = 0; k < CRAG_TRIES; k++) {
                t = rnd() * Math.PI * 2;
                x = cx + Math.cos(t) * spread * (0.3 + rnd() * 0.7);
                z = cz + Math.sin(t) * spread * (0.3 + rnd() * 0.7);
                s = (o.s === undefined ? 1.15 : o.s) * (0.6 + rnd() * 0.8);
                h = (o.h === undefined ? 0.85 : o.h) * (0.6 + rnd() * 0.7);
                ok = true;
                for (j = 0; j < out.length && ok; j++) {
                    b = out[j]; bs = Math.min(b.w, b.d);
                    ox = Math.min(x + s / 2, b.x + b.w) - Math.max(x - s / 2, b.x);
                    oz = Math.min(z + s / 2, b.z + b.d) - Math.max(z - s / 2, b.z);
                    if (ox <= 0 || oz <= 0) continue;
                    if (Math.min(ox, oz) / Math.min(s, bs) >= CRAG_SHARE) ok = false;
                }
                if (ok) break;
            }
            out.push(crag(x, z, { s: s, h: h, y: o.y }));
        }
        return out;
    }

    /* ── decor: props drawn for atmosphere, not simulated ───────────────
       Solid scenery (trees, rocks) collides with the ball and must stand
       on the ground under it. Decor props are the other kind: purely
       visual dressings drawn by render.js that the physics simulation has
       never heard of, placed off the pads (or in the water) with an explicit
       y height. */
    function decor(kind, x, z, y, opts) {
        if (typeof y === 'object' && y !== null && opts === undefined) {
            opts = y;
            y = undefined;
        }
        var hasY = y !== undefined;
        var o = opts || {};
        if (!hasY && o.y !== undefined) hasY = true;
        return {
            kind: kind,
            x: x, z: z,
            y: y !== undefined ? y : (o.y !== undefined ? o.y : 0),
            explicitY: hasY,
            yaw: o.yaw || 0,
            pitch: o.pitch || 0,
            roll: o.roll || 0,
            scale: o.scale || 1,
            variant: o.variant || 0,
            long: o.long, check: o.check, blue: o.blue,
            h: o.h, r: o.r, to: o.to, arm: o.arm, span: o.span, tiers: o.tiers,
            // The arcade's dressings carry a little more: a skyline's length
            // and a marquee's words (render.addDecor).
            w: o.w || 0, line: o.line,
            text: o.text || ''
        };
    }

    /* A power line: one pole per [x, z, h], each carrying the wires to the
       next. A pole's crossarm splits the angle of the bend it stands in, and
       the wires need the next pole's arm and height to land on it, so each
       pole is told both (render-props.js → 'pylon'). */
    function powerLine(poles, span, variant) {
        function dir(i) { return Math.atan2(poles[i + 1][0] - poles[i][0], poles[i + 1][1] - poles[i][1]); }
        var last = poles.length - 1;
        var arms = poles.map(function (p, i) {
            if (i === 0) return dir(0);
            if (i === last) return dir(last - 1);
            var a = dir(i - 1), b = dir(i);
            return Math.atan2(Math.sin(a) + Math.sin(b), Math.cos(a) + Math.cos(b));
        });
        return poles.map(function (p, i) {
            var n = poles[i + 1];
            return decor('pylon', p[0], p[1], {
                h: p[2], arm: arms[i], span: span, variant: variant,
                to: n && { x: n[0], z: n[1], h: n[2], arm: arms[i + 1] }
            });
        });
    }
    // The laser's canopy has a "tree" where a pole stands.
    function clearPoles(trees, poles) {
        return trees.filter(function (t) {
            return !poles.some(function (p) {
                return Math.hypot(t.x + t.w / 2 - p.x, t.z + t.d / 2 - p.z) < 0.9;
            });
        });
    }

    function buoy(x, z, y, opts) { return decor('buoy', x, z, y, opts); }
    function piling(x, z, y, opts) { return decor('piling', x, z, y, opts); }
    function bench(x, z, y, opts) { return decor('bench', x, z, y, opts); }
    function boat(x, z, y, opts) { return decor('boat', x, z, y, opts); }
    function sailboat(x, z, y, opts) { return decor('sailboat', x, z, y, opts); }
    function bin(x, z, y, opts) { return decor('bin', x, z, y, opts); }
    function barrel(x, z, y, opts) { return decor('barrel', x, z, y, opts); }
    function crate(x, z, y, opts) { return decor('crate', x, z, y, opts); }
    function palm(x, z, y, opts) { return decor('palm', x, z, y, opts); }
    function pine(x, z, y, opts) { return decor('pine', x, z, y, opts); }
    function sign(x, z, y, opts) { return decor('sign', x, z, y, opts); }
    function windmill(x, z, y, opts) { return decor('windmill', x, z, y, opts); }
    /* The mountain's (Alpenglow Pass, render.addAlpineProp): a chalet, a
       cairn, a chairlift running `w` along `yaw` from (x, z), and a waterfall
       `w` wide off the lip it is placed on at height `y`. */
    function chalet(x, z, y, opts) { return decor('chalet', x, z, y, opts); }
    // Lyngvik's: the white clubhouse, and the flag on a green you are not
    // playing (render.addDecor).
    function manor(x, z, y, opts) { return decor('manor', x, z, y, opts); }
    function pin(x, z, y, opts) { return decor('pin', x, z, y, opts); }
    // Home Turf's: a safety net and a bush line, `w` long (render.addLyngProp).
    function net(x, z, y, opts) { return decor('net', x, z, y, opts); }
    function hedge(x, z, y, opts) { return decor('hedge', x, z, y, opts); }
    // …and a falu-red farmhouse (variant 1: a barn), the farms behind Sveg.
    function farmhouse(x, z, opts) {
        // Drawn in metres-ish and scaled to the long game's 5.5 m a unit: a house about 13 m long.
        var o = opts || {}; o.scale = o.scale || 0.38;
        return decor('farmhouse', x, z, o);
    }
    /* The garden's (Blossom Brook, render.addGardenProp): a torii gate, a
       stone lantern and a pagoda. */
    function torii(x, z, y, opts) { return decor('torii', x, z, y, opts); }
    // …and a bank of clipped azaleas, seven cushions across.
    function azalea(x, z, y, opts) { return decor('azalea', x, z, y, opts); }
    function toro(x, z, y, opts) { return decor('toro', x, z, y, opts); }
    function pagoda(x, z, y, opts) { return decor('pagoda', x, z, y, opts); }
    function shrine(x, z, y, opts) { return decor('shrine', x, z, y, opts); }
    function cairn(x, z, y, opts) { return decor('cairn', x, z, y, opts); }
    /* …and the stone a cairn is, to the ball. Decor is scenery and the ball
       rolls through it, which on Knife Edge's lip was a ball going clean
       through a pile of rocks (the owner's `clip`). This is the box under its
       bottom stone (render.addAlpineProp: 0.84 across, four stones to about
       1.3 up), kind 'unseen' because the cairn is the picture, and seated on
       the ground the way a crag is. Put it in `extra` beside the cairn. */
    function cairnStone(x, z, scale) {
        var s = 0.66 * (scale || 1);
        var w = wall(x - s / 2, z - s / 2, s, s, 1.3 * (scale || 1) + 0.3, { base: -0.3, kind: 'unseen' });
        w.seat = 0.3;
        return w;
    }
    function lift(x, z, y, opts) { return decor('lift', x, z, y, opts); }
    function waterfall(x, z, y, opts) { return decor('waterfall', x, z, y, opts); }
    // The quarry's: cut stone stacked on a pallet, and a tipping wagon on a
    // stub of track (render.addQuarryProp).
    function blocks(x, z, y, opts) { return decor('blocks', x, z, y, opts); }
    function cart(x, z, y, opts) { return decor('cart', x, z, y, opts); }
    /* The arcade's own (Pinball Parlour): a city of lit towers standing on the
       basement floor behind a table, an upright cabinet with its screen on, a
       neon marquee with words in it, and a lamp let into the baize — a round
       insert or (variant 1) an arrow along `yaw` — which is how a pinball
       table tells you where the shot is without saying so. Lamps chase: each
       lights a beat after the one before it in the list. */
    function skyline(x, z, y, opts) { return decor('skyline', x, z, y, opts); }
    function cabinet(x, z, y, opts) { return decor('cabinet', x, z, y, opts); }
    function marquee(x, z, y, opts) { return decor('marquee', x, z, y, opts); }
    function lamp(x, z, y, opts) { return decor('lamp', x, z, y, opts); }
    // And the rest of the room: a jukebox, a claw machine, a fruit machine.
    function jukebox(x, z, y, opts) { return decor('jukebox', x, z, y, opts); }
    function claw(x, z, y, opts) { return decor('claw', x, z, y, opts); }
    function fruit(x, z, y, opts) { return decor('fruit', x, z, y, opts); }

    /* ── the open country ───────────────────────────────────────────────

       Everything above is a floor plan: rectangles of ground with fences round
       them, which is what mini golf is and what a parkland hole turned out to
       be as well. Whinstone Links is neither. It is one piece of rolling
       ground running to the horizon, and the three things it needed are all
       here.

       `hill` is a hump: a rise of `a` at (cx, cz) fading to nothing at radius
       r. Add them to a pad's `bumps` and the pad stops being flat — physics.js
       explains the profile, and the short version is that it is smooth at the
       top and smooth at the foot, so a course made of them has no creases in
       it anywhere. A negative `a` is a hollow, which is the same thing and
       does most of the work: dunes are the walls of the hollows between them.

       `dunes` scatters a field of them from a seed, so the ground is different
       on every hole and the same on every load. It takes a list of circles to
       stay out of — a green wants flat ground, and so does a tee — because a
       hump that wandered under the pin would be a hole nobody authored.

       `green` is a disc: a round green laid into the ground rather than cut
       out of it. It overlaps the terrain under it on purpose and wins, because
       `surfaceUnder` prefers an inlay at the same height (physics.js). That is
       the one thing on this course that is not just data — and it is what
       makes a round green possible at all, since the alternative is cutting a
       circular hole in a rectangle and there is no rectangle that does that. */

    function hill(cx, cz, r, a) { return { cx: cx, cz: cz, r: r, a: a }; }

    /* A ring of humps standing round a point. Overlapping, they add into one
       continuous rim rather than a circle of molehills, which is a punchbowl
       green — and with `a` negative, a dell. `radius` has to be more than `r`
       clear of anything that must stay flat, because a hump's tail reaches
       back that far. */
    function ring(cx, cz, radius, r, a, n) {
        var out = [], i, t;
        for (i = 0; i < n; i++) {
            t = i / n * Math.PI * 2;
            out.push(hill(cx + Math.cos(t) * radius, cz + Math.sin(t) * radius, r, a));
        }
        return out;
    }

    /* A mountain, rather than a hump with ambitions.

       One raised cosine is the wrong shape for a landform this size, and the
       arithmetic is what says so: its steepest flank is a*PI/2r, so four units
       of height on a radius of ten reaches a gradient of 0.63 and is a cone
       nothing stays on. Widening it until the flank is holdable fixes the
       gradient and costs the shape — a cosine broad enough to be safe is a
       pudding, and a pudding read from the tee is not a mountain.

       So a massif is a broad base with a ring of shoulders standing on it at a
       little under half its radius. The base carries the height at a gradient
       the ground can hold; the shoulders are a fifth of it apiece, they add on
       the way up the flank where the interest is, and they leave the summit
       alone — which is what gives the thing a skyline instead of a dome.

       `a` is what the *base* is worth, so the top comes out higher than the
       number asked for, and the gradient that matters is the sum. Both are
       measured on the finished height field by tests.html rather than trusted
       from here. The rule of thumb the courses are written against: a peak of
       `a` on a radius of about 2*a*PI/HOLD is one a fairway will still hold a
       stopped ball on, and anything steeper belongs in the rough — which is
       the honest reason you play round a mountain rather than over it. */
    function massif(cx, cz, r, a, n) {
        return [hill(cx, cz, r, a)].concat(
            ring(cx, cz, r * 0.42, r * 0.4, a * 0.2, n === undefined ? 5 : n));
    }

    // A small deterministic generator, so a hole's dunes are the same dunes
    // every time the page loads. Nothing here may ever call Math.random: a
    // course that reshuffles itself is a course the tests cannot make any
    // statement about.
    function seeded(seed) {
        var t = seed >>> 0;
        return function () {
            t = (t + 0x6d2b79f5) >>> 0;
            var x = Math.imul(t ^ (t >>> 15), 1 | t);
            x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
            return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
        };
    }

    /* A field of humps.

       `grad` is the steepest gradient a single hump reaches, not its height —
       which is the number that decides how the course plays, because it is
       what CONFIG.HOLD is compared against. A hump's peak gradient is
       a·π/2r, so asking for a gradient rather than a height is what stops a
       small hump from being a cone and a large one from being a lawn: they
       come out the same steepness and different sizes, which is what a dune
       field looks like. Overlapping humps add, so the ground between them
       reaches half again as steep, and that is where the interest is. */
    function dunes(area, n, seed, opts) {
        var o = opts || {};
        var rnd = seeded(seed);
        var clear = o.clear || [];
        var lo = o.r === undefined ? 5 : o.r, hi = o.rMax === undefined ? 11 : o.rMax;
        var grad = o.grad === undefined ? 0.2 : o.grad;
        var out = [], tries = 0, i;
        while (out.length < n && tries++ < n * 40) {
            var r = lo + rnd() * (hi - lo);
            var cx = area.x + rnd() * area.w;
            var cz = area.z + rnd() * area.d;
            // Fade to nothing before the edge of the ground, or the horizon
            // gets a lip on it where the terrain meets the country beyond.
            if (cx - r < area.x || cx + r > area.x + area.w) continue;
            if (cz - r < area.z || cz + r > area.z + area.d) continue;
            var ok = true;
            for (i = 0; i < clear.length; i++) {
                var c = clear[i];
                if (Math.hypot(cx - c.x, cz - c.z) < r + c.r) { ok = false; break; }
            }
            if (!ok) continue;
            // Hollows outnumber hills, because a links is a field of dips with
            // the ground between them left standing.
            var g = grad * (0.5 + rnd() * 0.5) * (rnd() < 0.58 ? -1 : 1);
            out.push(hill(cx, cz, r, g * 2 * r / Math.PI));
        }
        return out;
    }

    // A rectangle of rolling ground.
    function ground(x, z, w, d, kind, bumps) {
        var p = pad(x, z, w, d, 0, kind);
        p.bumps = bumps || [];
        return p;
    }

    /* How far off its own circle a disc is allowed to wander, as a fraction
       of its radius, and in how many lobes.

       A green is not a circle and a bunker is not a coin. Both are drawn here
       as a disc with three low harmonics laid over the rim — two, three and
       five lobes, so no two of them line up and the outline never repeats
       inside one turn — and the whole of it bites *inwards*: the radius runs
       from r down to r(1 - 2·WAVE) and never out past r. That is what keeps
       the rest of the file honest. Every clearance on a hole is measured
       against the disc's own r — the dune field is told to keep away from a
       green by radius, a cup is asserted to have room inside one, the tests
       walk a green's rim looking for the boundary — and a shape that stays
       inside that circle cannot invalidate any of them.

       The phases come off the disc's own position and size, so a hole looks
       the same every time it is built, and two greens on one course do not
       come out as the same shape turned round. */
    var WAVE = 0.075;
    var WAVE_LOBES = [2, 3, 5];
    var WAVE_SHARE = [0.5, 0.3, 0.2];

    /* Give a disc pad the edge it is going to be drawn and rolled off, from
       where it stands and how big it is. Every disc goes through here — the
       ones `circle()` builds below and the ones the hole editor draws — so a
       hole looks the same in the editor as it does in the game, and moving a
       green two units along re-cuts its edge rather than sliding a stencil. */
    function shapeDisc(p) {
        var cx = p.x + p.w / 2, cz = p.z + p.d / 2;
        /* The footprint is the shape's bounding box, so it is also where the
           semi-axes come from: equal for anything a compass drew, which is
           every disc the editor makes (it squares one up before it gets here)
           and different for an oval. `r` is the circle the shape is
           guaranteed to stay inside and `rIn` the one it is guaranteed to
           fill, and on an oval they come off different axes. */
        p.rx = p.w / 2;
        p.rz = p.d / 2;
        p.r = Math.max(p.rx, p.rz);
        var rnd = seeded(Math.round(cx * 733 + cz * 9173 + p.r * 51419));
        var terms = [], i;
        for (i = 0; i < WAVE_LOBES.length; i++) {
            terms.push([WAVE_LOBES[i], WAVE * WAVE_SHARE[i], rnd() * Math.PI * 2]);
        }
        p.wave = { bite: WAVE, terms: terms };
        p.rIn = Math.min(p.rx, p.rz) * (1 - 2 * WAVE);
        return p;
    }

    /* A round green, laid into whatever it is standing on. Round-ish: see
       WAVE above for the shape of its edge, and physics.padRadius for the one
       function that answers where that edge is.

       `rz` makes it an oval instead, which is what most bunkers want: sand is
       scraped out of a slope, so it runs along the hill rather than round it,
       and four circles in a row is a string of beads. `r` is then the
       half-width across the hole and `rz` the half-length down it. */
    function circle(cx, cz, r, kind, y, rz) {
        var b = rz || r;
        var p = pad(cx - r, cz - b, 2 * r, 2 * b, y || 0, kind || 'green');
        p.r = Math.max(r, b);
        p.inlay = true;
        return shapeDisc(p);
    }

    /* The same disc, laid into ground that is already there rather than at a
       height somebody worked out by hand.

       `circle` builds a disc that stands on its own — level, and at whatever
       `y` the call names. That is fine on a hole whose green sits on a flat
       shelf and a trap on one written in `bands`, because a row may tilt and
       the level of the fifth row is the sum of the four above it. An inlay is
       only an inlay while it is *flush*: a level disc laid on a row falling at
       a fifth is a table with daylight under one edge and its rim buried at
       the other, and a copied `y` goes stale the first time a row above it is
       retilted — the same second copy of the height field that `build` seats
       trees off the ground to avoid.

       So this reads the ground instead. The pad under the disc's middle hands
       over its cross-fall, and the disc's own level is set to what that plane
       is worth at the disc's origin, which makes `padHeight` give the two the
       same answer everywhere they overlap.

       A bunker takes the ground's humps as well, so it lies on the hillside it
       was cut into rather than across it — the field is the same function on
       both, so they agree to the float. A *green* does not, and cannot: a disc
       with humps in it is drawn as terrain, which is the one path that cannot
       punch a cup out of itself. So a green goes where the field is flat —
       which is where the tests already insist a green goes — and `tests.html`
       measures every inlay against the ground under it rather than trusting
       this note. */
    function inlay(pads, cx, cz, r, kind, rz) {
        var host = null, hy = -Infinity, i, p, h;
        for (i = 0; i < pads.length; i++) {
            p = pads[i];
            if (p.inlay || !G3.physics.padContains(p, cx, cz)) continue;
            h = G3.physics.padHeight(p, cx, cz);
            if (h > hy) { hy = h; host = p; }
        }
        var d = circle(cx, cz, r, kind, 0, rz);
        if (!host) return d;
        d.sx = host.sx || 0;
        d.sz = host.sz || 0;
        if (d.kind !== 'green' && host.bumps && host.bumps.length) {
            d.bumps = host.bumps.slice();
        }
        // A baked ground (a real course's grid, Sveg) is the ground under
        // everything laid into it, greens included.
        if (host.field && host.field.some(function (t) { return t.grid; })) d.field = host.field;
        // Level it last: whatever the plane and the humps add at the middle
        // with the disc standing at zero is exactly what it has to be lowered
        // by to meet the ground there.
        d.y = 0;
        d.y = hy - G3.physics.padHeight(d, cx, cz);
        return d;
    }

    function keep(x, z, r) { return { x: x, z: z, r: r }; }

    /* A pond that is a hollow in the ground with water in it, rather than a
       rectangle of water in a hole in the ground — which is what every pond
       in the game was, and why from above they were all boxes.

       `lobes` are hollows, [x, z, r, depth] each; overlapping two or three is
       what makes a pond a blob instead of a circle. They are laid into every
       ground pad (like `shape`), and the water's level is set just under the
       *lowest* point of their rims as the ground stood before them — so on a
       hillside the water stops where the downhill rim does rather than
       spilling out of the hollow, and the shoreline is wherever the ground
       crosses that level: curved, and different on every side. The water is
       the hollows' bounding box marked `dip`, because its bed is ground
       (physics.drown asks only "inside the box and below the surface?", and
       the audit and the renderer know a dip from a channel). Call it before
       the inlays: a green or a bunker laid afterwards takes the ground as
       the hollows left it. Returns the water, for the hole's `water`. */
    function pond(pads, lobes, opts) {
        var o = opts || {}, P = G3.physics, i, k, L, x, z, a, lo = Infinity, h;
        function ground(px, pz) {
            var best = -Infinity, j, p;
            for (j = 0; j < pads.length; j++) {
                p = pads[j];
                if (p.inlay || !P.padContains(p, px, pz)) continue;
                best = Math.max(best, P.padHeight(p, px, pz));
            }
            return best;
        }
        for (i = 0; i < lobes.length; i++) {
            L = lobes[i];
            for (k = 0; k < 32; k++) {
                a = k / 32 * Math.PI * 2;
                x = L[0] + Math.cos(a) * L[2]; z = L[1] + Math.sin(a) * L[2];
                h = ground(x, z);
                if (h > -Infinity && h < lo) lo = h;
            }
        }
        var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        var bumps = lobes.map(function (L) {
            minX = Math.min(minX, L[0] - L[2]); maxX = Math.max(maxX, L[0] + L[2]);
            minZ = Math.min(minZ, L[1] - L[2]); maxZ = Math.max(maxZ, L[1] + L[2]);
            return hill(L[0], L[1], L[2], -L[3]);
        });
        /* …and round the edge of the box, which is what is drawn. On ground
           with a fall across it the box's downhill corner stands lower than
           any point on any rim, and a level set off the rims alone is water
           laid over the grass in that corner (audit → water-spills). */
        for (k = 0; k <= 40; k++) {
            a = k / 40;
            [[minX + (maxX - minX) * a, minZ], [minX + (maxX - minX) * a, maxZ],
             [minX, minZ + (maxZ - minZ) * a], [maxX, minZ + (maxZ - minZ) * a]].forEach(function (q) {
                h = ground(q[0], q[1]);
                if (h > -Infinity && h < lo) lo = h;
            });
        }
        carve(pads, bumps, { rock: o.rock });
        var w = rect(minX, minZ, maxX - minX, maxZ - minZ, lo - (o.freeboard === undefined ? 0.08 : o.freeboard));
        w.dip = true;
        if (lobes.line) { w.line = lobes.line; w.lineR = lobes.r; }
        return w;
    }

    /* `shape`, for humps that reach only part of a hole: each ground pad is
       handed only the ones that touch it. A hump is exactly zero past its own
       radius, so the ground is the same either way; a pad merely stops
       summing forty lobes of a lake a hundred units away every time the ball
       asks it how high it is. Inlays are left alone, as `shape` leaves them
       to `inlay` — lay those afterwards.

       `opts.rock` marks every pad it touched as one whose steep ground is
       bare rock (render.js → addTerrain), which is how a carved canyon gets
       the red walls a cut one had for free from its skirts. */
    function carve(pads, bumps, opts) {
        var rock = !!(opts && opts.rock);
        pads.forEach(function (p) {
            if (p.inlay) return;
            var near = bumps.filter(function (b) {
                return b.cx + b.r > p.x && b.cx - b.r < p.x + p.w &&
                       b.cz + b.r > p.z && b.cz - b.r < p.z + p.d;
            });
            if (!near.length) return;
            shape([p], near);
            if (rock) p.rock = true;
        });
        return pads;
    }

    /* A canyon that bends, carved into the ground rather than cut out of it.

       `ravine` is a box: a floor, a bank, and a sheer near wall that is the
       edge of the row before it — which is what makes it a hazard (README →
       "The gorge") and also why every canyon on Redstone was ruled. A wall
       that curves cannot be the edge of a pad, so this one is ground: two
       chains of hollows down the same bent line. The near chain is narrow
       and deep, and its steep side is the lip; the far chain is wide and
       shallow and sits further across, and its long gentle side is the bank
       a ball is played back up. So the asymmetry survives the curve — sheer
       enough on the near side that a drive pitching there goes down rather
       than across, banked enough on the far one that a ball in the bottom is
       two shots lost and not the round.

       `pts` is the line of the near lip, [x, z] each, and the canyon opens on
       the side the line turns left towards (+z for a line running +x). The
       lobes wander a little off it from the seed. Returns the humps, for
       `carve`. The whole carve reaches about 0.6 short of the line and
       10·scale beyond it. */
    function gully(pts, seed, opts) {
        var o = opts || {}, rnd = seeded(seed || 1), out = [], i, k, a, b, len, n, f, nx, nz, w;
        var wob = o.wobble === undefined ? 0.12 : o.wobble, sc = o.scale || 1;
        /* Four chains, each further across, wider and shallower than the one
           before: the first is the near wall and the rest are the floor
           ramping up into the bank. Two were tried first — a narrow deep
           chain and a wide shallow one — and they leave a V in the bottom:
           a narrow hollow is as steep on its far side as its near, so the
           climb out of the floor was two in places and a ball rolled back
           into it off every club in the bag. These keep the climb under
           0.85 over forty seeds (the cut gorge's bank was 0.73) with the
           near wall at about 2.2, 2.9 to 3.2 units deep and ten across.
           `scale` narrows the whole section and makes it shallower by the
           same factor, which leaves every slope where it was. */
        var chains = (o.chains || [
            { r: 2.0, a: 0.9, off: 1.4 }, { r: 2.6, a: 0.7, off: 2.6 },
            { r: 3.4, a: 0.55, off: 3.9 }, { r: 4.2, a: 0.4, off: 5.2 }
        ]).map(function (c) { return { r: c.r * sc, a: c.a * sc, off: c.off * sc }; });
        chains.forEach(function (c) {
            for (i = 0; i + 1 < pts.length; i++) {
                a = pts[i]; b = pts[i + 1];
                len = Math.hypot(b[0] - a[0], b[1] - a[1]);
                n = Math.max(1, Math.ceil(len / (c.r * 0.6)));
                nx = -(b[1] - a[1]) / len; nz = (b[0] - a[0]) / len;
                for (k = i ? 1 : 0; k <= n; k++) {
                    f = k / n; w = c.off + (rnd() - 0.5) * wob * c.r;
                    out.push(hill(a[0] + (b[0] - a[0]) * f + nx * w, a[1] + (b[1] - a[1]) * f + nz * w,
                                  c.r * (0.9 + rnd() * 0.2), -c.a * (0.9 + rnd() * 0.2)));
                }
            }
        });
        return out;
    }

    /* A burn: `pond`'s lobes strung along a line, which is what PLAN.md
       always said a burn was and what every hole wrote out by hand. Each
       lobe is nudged off the line and sized from the seed, so the water
       wanders a little and its banks are never parallel — a straight burn
       of equal circles is a string of beads, and that is the box again.
       `pts` is the course of it, [x, z] each; the lobes go `r` at most
       ~0.7 of a radius apart so the water never pinches shut between two. */
    function burn(pts, r, depth, seed) {
        var rnd = seeded(seed || 1), out = [], i, k, a, b, len, n, f, nx, nz, s;
        for (i = 0; i + 1 < pts.length; i++) {
            a = pts[i]; b = pts[i + 1];
            len = Math.hypot(b[0] - a[0], b[1] - a[1]);
            n = Math.max(1, Math.ceil(len / (r * 0.7)));
            nx = -(b[1] - a[1]) / len; nz = (b[0] - a[0]) / len;
            for (k = i ? 1 : 0; k <= n; k++) {
                f = k / n; s = (rnd() - 0.5) * 0.5 * r;
                out.push([a[0] + (b[0] - a[0]) * f + nx * s, a[1] + (b[1] - a[1]) * f + nz * s,
                          r * (0.8 + rnd() * 0.35), depth * (0.85 + rnd() * 0.3)]);
            }
        }
        /* The course of it, for `pond` to hand the water: the renderer
           dresses a burn's banks along it (render.js → dressBurn), as the
           scenery creek's are (v1.359.0). */
        out.line = out.map(function (L) { return [L[0], L[1]]; });
        out.r = r;
        return out;
    }

    /* A mere: one body of water's worth of lobes, for `pond`. A handful of
       big hollows always comes out as a handful of circles — the shoreline
       of each is its own, and where two meet there is a waist — so this
       packs a lot of small ones, overlapping by most of their width, inside
       an outline that wobbles round the ellipse (rx, rz) on two seeded
       harmonics. They add, so `depth` is what the middle comes to rather
       than what one lobe is worth, and the shore is the outline give or
       take half a lobe, curved everywhere and different on every side. */
    function mere(cx, cz, rx, rz, depth, seed) {
        var rnd = seeded(seed || 1), out = [], x, z, u, v, t, edge;
        var r = Math.min(rx, rz) * 0.6, step = r * 0.75;
        var p2 = rnd() * 6.283, p3 = rnd() * 6.283, w2 = 0.12 + rnd() * 0.12, w3 = 0.06 + rnd() * 0.1;
        for (z = -rz; z <= rz + 1e-9; z += step) {
            for (x = -rx; x <= rx + 1e-9; x += step) {
                u = x + (rnd() - 0.5) * step * 0.7;
                v = z + (rnd() - 0.5) * step * 0.7;
                t = Math.atan2(v / rz, u / rx);
                edge = 1 + w2 * Math.sin(2 * t + p2) + w3 * Math.sin(3 * t + p3);
                if (Math.hypot(u / rx, v / rz) > edge - 0.3) continue;
                out.push([cx + u, cz + v, r * (0.8 + rnd() * 0.4), depth * 0.3 * (0.8 + rnd() * 0.4)]);
            }
        }
        return out;
    }

    /* Room round a pond's lobes, as `forest` clearings: a wood planted
       across a hollow puts trunks in the water. */
    function clearOf(lobes, pad) {
        return lobes.map(function (L) { return keep(L[0], L[1], L[2] + (pad || 0.8)); });
    }

    /* The stakes moved out to where the wood ends. Round two of the long game
       (PLAN.md §0): the line of play stays where it was and the boundary
       goes `w` further out on the west and `e` on the east, so what a sliced
       drive meets first is trees rather than a white post — not out, just
       among trunks, and the shot out is the penalty. */
    function widen(fence, w, e) {
        return { x: fence.x - w, z: fence.z, w: fence.w + w + e, d: fence.d };
    }

    function rect(x, z, w, d, y) { return { x: x, z: z, w: w, d: d, y: y === undefined ? -0.6 : y }; }

    /* ── relief on a drawn hole ─────────────────────────────────────────

       `dunes` above shapes open country, where nothing has an edge that
       matters: the ground runs to the fog in every direction and a hump may
       land wherever it likes. A drawn hole is the opposite. Every edge on one
       means something — a rail is generated from where the ground *stops*, a
       step is the difference between two pads, a shoreline is a pad edge
       beside a water rectangle, and a ramp meets the flat at a seam the ball
       rolls over. Move any of those by a centimetre and the hole stops being
       the hole that was tested.

       So relief here obeys one rule that `dunes` does not need: **a hump lives
       entirely inside one pad**. The raised cosine is exactly zero at its own
       radius, so a hump whose disc fits inside a pad's footprint cannot change
       the height of that pad's edge by anything at all. Every rail, every
       step, every shoreline, every ramp junction and every bridge comes out
       exactly as authored, and only the middle of the ground rolls. That is
       what makes it safe to switch on for thirty holes that were drawn flat.

       Two more rules come from the tests rather than the geometry. Nothing
       rolls under the tee or the cup — a lie has to be readable from where you
       are standing, and a cup has to sit on ground that will hold a ball
       beside it. And the gradient stays well inside the surface's own angle of
       repose (CONFIG.HOLD), because a green that sheds a ball everywhere is
       not a green, it is a roof. */

    /* How much room there is at a point before the pad runs out — the
       largest hump that can stand there without touching the edge. Zero on
       the boundary, largest in the middle, negative outside, and the same
       answer for a disc pad as for a rectangular one. */
    function roomIn(pad, cx, cz) {
        if (pad.r) {
            var dx = cx - (pad.x + pad.w / 2), dz = cz - (pad.z + pad.d / 2);
            // Off the wavy edge rather than off the circle it is cut from —
            // see WAVE above; on a plain disc the two are the same number.
            return G3.physics.padRadius(pad, Math.atan2(dz, dx)) - Math.hypot(dx, dz);
        }
        return Math.min(cx - pad.x, pad.x + pad.w - cx,
                        cz - pad.z, pad.z + pad.d - cz);
    }

    /* Scatter humps inside one pad, and only inside it.

       `grad` asks for a steepest gradient and `amp` for a height; a caller
       gives one or the other. Gradient is the right currency for grass, where
       what matters is whether the ball stays put, and height is the right one
       for a bunker floor, where what matters is how deep the thing is.

       The spot is picked first and the size second, which is the whole reason
       this fills a mini golf lane at all. Drawing a radius and then hunting
       for somewhere to put it throws away nineteen spots in twenty on ground
       six units wide with a tee at one end of it — and it throws away the
       *interesting* ones, the corners and the edges, because those are exactly
       where a large hump does not fit. Asking a spot how much room it has and
       sizing the hump to the answer keeps them, and it makes the humps shrink
       towards the edges of a pad on their own, which is what ground does.

       Peaks do not stack. A new hump keeps clear of the middle of every one
       already placed and is sized to stay clear of it, so two of them add
       across their skirts — where the interesting ground is — and never at
       their summits, where the sum would be twice what was asked for and
       nobody would notice until a green stopped holding. */
    function relief(pad, rnd, opts) {
        var lo = opts.r, hi = Math.max(opts.r, opts.rMax);
        var clear = opts.clear || [], out = [], tries = 0, i, r, cx, cz, a, room, d;
        while (out.length < opts.n && tries++ < opts.n * 120) {
            cx = pad.x + rnd() * pad.w;
            cz = pad.z + rnd() * pad.d;
            room = roomIn(pad, cx, cz);
            for (i = 0; i < clear.length && room >= lo; i++) {
                d = Math.hypot(cx - clear[i].x, cz - clear[i].z) - clear[i].r;
                if (d < room) room = d;
            }
            for (i = 0; i < out.length && room >= lo; i++) {
                d = Math.hypot(cx - out[i].cx, cz - out[i].cz);
                if (d < out[i].r * 0.7) { room = -1; break; }
                if (d / 0.7 < room) room = d / 0.7;
            }
            if (room < lo) continue;
            r = lo + rnd() * (Math.min(hi, room) - lo);
            a = opts.amp === undefined
                ? opts.grad * (0.45 + rnd() * 0.55) * 2 * r / Math.PI
                : opts.amp * (0.55 + rnd() * 0.45);
            // Hollows outnumber hills, on grass because a hollow is what the
            // eye reads as ground rather than as an obstacle, and in sand
            // because a bunker is a hole with a lip on it.
            if (rnd() < opts.hollow) a = -a; else a *= (opts.up === undefined ? 1 : opts.up);
            out.push(hill(cx, cz, r, a));
        }
        return out;
    }

    // Which surfaces roll. Sand gets `scoop` instead, boards stay boards, and
    // the cup floor is not a pad anybody authored.
    var ROLLS = { green: 1, fairway: 1, rough: 1 };
    var MIN_ROLL_AREA = 18;      // square units of pad before it is worth rolling
    var MIN_ROLL_SIDE = 3.6;     // …and how narrow it is allowed to be

    /* Gentle undulation across the grass of a drawn hole. The numbers are
       small on purpose: 0.075 of gradient is a little over four degrees, and
       CONFIG.HOLD.green is 0.22, so the steepest ground a putt ever crosses is
       still comfortably inside what a green will hold a stopped ball on. What
       it changes is not where the ball ends up so much as how the hole reads —
       light and shade across a surface that used to be one flat tone. */
    function contour(pads, spec) {
        var o = spec || {}, i, p, span, n, b;
        var rnd = seeded(o.seed || 7);
        var lo = o.r === undefined ? 1.1 : o.r;
        var hi = o.rMax === undefined ? 2.9 : o.rMax;
        for (i = 0; i < pads.length; i++) {
            p = pads[i];
            if (!ROLLS[p.kind]) continue;
            // A ramp, a bank and an inlaid green are shapes somebody drew on
            // purpose; this is for the ground that was left flat. So is a
            // travelator: a belt with a hump in it is a machine somebody has
            // dropped, and the ball would take the hump's word over the
            // motor's.
            if (p.sx || p.sz || p.r || p.inlay || p.push || p.spring) continue;
            /* Big enough for the roll to be ground rather than an ambush.
               A stepping stone is a place you have to land the ball and have
               it *stay*, and a hollow across most of one is not undulation, it
               is a funnel pointing at the water — Tidewater's middle island is
               3.4 units across and the bot stopped being able to finish the
               hole the moment it got one. Anything narrower than a mini golf
               lane keeps the shape it was drawn with. */
            span = Math.min(p.w, p.d) / 2;
            if (span < lo || p.w * p.d < MIN_ROLL_AREA || Math.min(p.w, p.d) < MIN_ROLL_SIDE) continue;
            n = Math.max(1, Math.round(p.w * p.d * (o.density === undefined ? 0.055 : o.density)));
            b = relief(p, rnd, {
                r: lo, rMax: hi, n: n, clear: o.clear,
                grad: o.grad === undefined ? 0.075 : o.grad, hollow: 0.58
            });
            // For the tests, which hold every one of these to a hole that
            // asked to roll — see `rolling` in build.
            b.forEach(function (m) { m.contour = true; });
            if (b.length) p.bumps = (p.bumps || []).concat(b);
        }
        return pads;
    }

    /* And the bunkers. A bunker used to be a beige rectangle a hand's breadth
       below the grass, which is a step you can see and a shape you cannot: from
       the tee it read as a patch of the wrong colour rather than as a hole in
       the ground. What it was missing is the thing that makes a real one
       legible at two hundred yards — a floor that dishes away from you and a
       lip standing over it, so the near edge is in light and the far wall is
       in shadow.

       Both are humps inside the sand's own footprint, which means the cut edge
       where the sand meets the grass is exactly where it was, the rails are
       exactly where they were, and nothing about the hole's plan has moved.
       Three quarters of them are hollows and the rest are the low shoulders
       between, kept to a fraction of the depth, because sand piled higher than
       that stops reading as sand.

       Depth is bounded and tests.html measures it: the floor of a bunker may
       fall away smoothly, but never further than SCOOP below its own rim, and
       never at a gradient sand would not hold a ball on. A single hollow is
       authored at rather less than SCOOP because two of them still add across
       their skirts — `relief` keeps their summits apart, not their tails — and
       the number the test enforces is the one on the finished ground rather
       than the one that was asked for. */
    var SCOOP = 0.15;
    var SCOOP_AMP = SCOOP * 0.78;

    function scoop(pads, spec) {
        var o = spec || {}, i, p, span, lo, hi, area, n, b;
        var rnd = seeded(o.seed || 11);
        var depth = o.depth === undefined ? SCOOP_AMP : o.depth;
        for (i = 0; i < pads.length; i++) {
            p = pads[i];
            if (p.kind !== 'sand' || p.sx || p.sz) continue;
            /* An inlaid bunker is never dished — it lies on whatever ground it
               was laid into (see `inlay`) and adds no hollow of its own — and
               this is the one place in the file where the renderer gets a vote.

               A bunker cut out of `bands` is a real gap in the ground: the
               fairway beside it stops at its edge and there is nothing under
               the sand to see. An inlay is not — it is laid *into* a pad that
               carries straight on underneath it, and the pad under it is drawn
               as well. render.cutUnder takes the ground away under an inlay,
               but it takes it away a *triangle* at a time and only where a
               triangle is wholly inside — so a grid cell's worth of fairway
               survives all the way round the rim, which is exactly where a
               dish is shallowest and would show it. Until the terrain mesh can
               be punched to the circle itself, an inlay is flush or it is
               wrong. What
               these bunkers get instead is the rest of the pass: the raked
               sheet and the height field under it (textures.sandTexture), which
               is most of what was missing from them anyway. */
            if (p.inlay) continue;
            // The inner radius on a disc, not the outer one: a hollow as wide
            // as the circle would reach past the wave's troughs (see WAVE).
            span = (p.r ? p.rIn || p.r : Math.min(p.w, p.d) / 2) - 0.1;
            if (span < 0.5) continue;
            /* The floor first, and it is not scattered. Every bunker gets one
               hollow at its own middle, at the full depth and as wide as the
               sand is — because a bunker whose floor came out of a dice roll
               is a bunker that is sometimes a saucer and sometimes nothing at
               all, and the first pass shipped one at seven centimetres that
               read as flat from four metres away. The scatter is what happens
               *around* it: a couple more hollows and the low shoulders between
               them, kept out of the middle so they break up the rim rather
               than deepening the bowl. */
            b = [hill(p.x + p.w / 2, p.z + p.d / 2, span, -depth)];
            lo = Math.max(0.45, span * 0.45);
            hi = span * 0.85;
            area = p.r ? Math.PI * span * span : p.w * p.d;
            n = Math.max(0, Math.round(area * 0.13) - 1);
            if (n && hi > lo) {
                b = b.concat(relief(p, rnd, {
                    r: lo, rMax: hi, n: n, amp: depth * 0.55, hollow: 0.6, up: 0.5,
                    clear: [keep(p.x + p.w / 2, p.z + p.d / 2, span * 0.5)]
                }));
            }
            p.bumps = (p.bumps || []).concat(b);
        }
        return pads;
    }

    /* ── landforms ──────────────────────────────────────────────────────

       `contour` above is undulation: humps small enough to live inside one pad
       and gentle enough that what they change is how the ground *reads* rather
       than where the ball ends up. That is the right thing for a mini golf
       lane and much too polite for a full-size hole, where the shape of the
       country is supposed to be the hole. A crest you have to carry, a hollow
       that gathers, a punchbowl, a spiral of ground that will not let you read
       the putt — those are landforms, and they are bigger than any one pad.

       Which is exactly the problem `contour` was written to dodge. A hump that
       crosses from the fairway to the rough beside it leaves the two at
       different heights along their shared edge, and `enclose` reads that
       difference as a place where the ground stops: a fence, straight down the
       middle of a hole nobody fenced.

       `shape` is the way out, and it is the trick `moor` already plays on the
       links. Give **every pad on the hole the same field**, and the height of
       the ground becomes a function of where you are standing rather than of
       which strip you happen to be standing on. The seams stop existing — for
       the solver, for `enclose` and for the eye — and a crest can run clean
       across a hole from boundary to boundary.

       Two rules survive from `relief`, and they are the ones that matter:

       - **A landform's disc lies wholly inside the property.** The raised
         cosine is exactly zero at its own radius, so a hump that fits inside
         the outer footprint cannot move the outer edge by anything at all, and
         the boundary fence comes out exactly where it was drawn.
       - **Nothing rolls under the tee or the cup.** Same reason as before, and
         now it is checked rather than remembered: tests.html walks the ground a
         patch-width out from every cup and fails a hole whose green has been
         given a slope it will not hold a ball on. */

    function shape(pads, bumps) {
        var i;
        for (i = 0; i < pads.length; i++) {
            pads[i].bumps = (pads[i].bumps || []).concat(bumps);
        }
        return pads;
    }

    /* A ridge: overlapping humps along a line, which is how you get one long
       crest rather than a row of molehills. Each contributes a fraction of the
       height and they add along the line, so `a` is what one hump is worth and
       the crest itself comes out rather more. */
    function ridge(x0, z0, x1, z1, r, a, n) {
        var out = [], i, f;
        for (i = 0; i < n; i++) {
            f = n === 1 ? 0.5 : i / (n - 1);
            out.push(hill(x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, r, a));
        }
        return out;
    }

    /* A whorl: humps and hollows walked out along a spiral, alternating sign.
       It is the one landform here with no natural analogue and it is worth
       having anyway — ground that corkscrews away from you reads as one
       readable slope from the tee and turns out to be four of them, so a putt
       across it breaks twice in opposite directions.

       Alternating the sign is what keeps it playable as well as what makes it
       turn: neighbouring humps on the spiral cancel across their skirts rather
       than adding, so the field stays inside the gradient a fairway will hold
       a ball on even where the arms of the spiral overlap. */
    function whorl(cx, cz, r0, r1, r, a, n, turns) {
        var out = [], i, f, t, rad;
        for (i = 0; i < n; i++) {
            f = n === 1 ? 0 : i / (n - 1);
            t = f * (turns === undefined ? 1.5 : turns) * Math.PI * 2;
            rad = r0 + (r1 - r0) * f;
            out.push(hill(cx + Math.cos(t) * rad, cz + Math.sin(t) * rad, r, i % 2 ? -a : a));
        }
        return out;
    }

    /* A ravine: a strip of ground lying well below what is either side of it,
       with both long seams left bare so it plays as a drop rather than as a
       walled trench. Deeper than CONFIG.STEP_UP by an order of magnitude, so a
       ball that goes in is not putted out of it — it is flown out, or it is
       played backwards, and either way it has cost you the hole. Which is what
       a barranca is for.

       It comes with its own gaps, because getting those wrong is the one way
       to build this badly: grown far enough to open both long seams and inset
       from the ends, so the boundary rail at either end of the ravine floor
       stays where it is and the hole does not quietly acquire a hole in its
       own fence.

       `along` turns it a quarter turn. A gulley *across* the hole is a carry
       and a decision taken once; one running *down* the side of it is a
       lateral hazard you are flirting with on every shot, and the only thing
       that differs between them is which pair of seams is the long one. So it
       is the same helper with the gaps put on the other two edges, rather than
       a second one that would drift.

       ── why a deep one needs banks ──

       `bank` is the width the two walls take out of `d`, and below about a
       unit of depth it is worth nothing: a ball at the foot of a low step gets
       out with a wedge and the wall may as well be vertical. Past that it is
       the difference between a hazard and a hole in the rules, and the bot is
       what proved it. A gorge two units deep with vertical sides collects a
       drive, the ball rolls to the far wall and comes to rest hard against it,
       and from there *no shot in the bag gets out*: a wedge leaves the ground
       at 58 degrees and needs a unit and a half of run before it is two units
       up, and there is nothing in front of the ball but wall. It played eight
       strokes from the same square foot of gravel.

       So the walls are ground rather than cliff: a strip either side, tilted
       at depth/bank, which the ball rolls down and can be pitched — or driven
       — back up. Nothing holds a stopped ball on a slope that steep (see
       CONFIG.HOLD), so what a deep gorge costs is still the whole hole; what
       it no longer costs is the round.

       The two sides want different answers, though, which is why `bank` may be
       a pair rather than a number. A near wall wide enough to play out of is
       also a ramp: a drive pitching on to it at fifty degrees reflects forward
       and up, sails the whole gorge and lands beside the flag, and the hazard
       has quietly stopped being one — the bot went tee to green off the first
       swing and holed out in two on a par four. So the near side is a lip,
       steep enough to throw a ball that lands on it back up rather than
       across, and the far side is the bank you get out on. Which is also the
       way round a real barranca is cut, since the near side is the one the
       water was undercutting. */
    function ravine(x, z, w, d, depth, opts) {
        var o = typeof opts === 'string' ? { kind: opts } : (opts || {});
        var m = 0.45, inset = 0.6;
        var dep = depth === undefined ? 0.95 : depth;
        var bs = o.bank || 0;
        var bn = bs.length ? bs[0] : bs, bf = bs.length ? bs[1] : bs;
        var kind = o.kind || 'rough';
        var along = !!o.along;
        var fx = x + (along ? bn : 0), fz = z + (along ? 0 : bn);
        var fw = w - (along ? bn + bf : 0), fd = d - (along ? 0 : bn + bf);
        var floor = pad(fx, fz, fw, fd, -dep, kind);
        var walls = [];
        if (along) {
            if (bn > 0) walls.push(pad(x, z, bn, d, 0, kind, -dep / bn, 0));
            if (bf > 0) walls.push(pad(x + w - bf, z, bf, d, -dep, kind, dep / bf, 0));
        } else {
            if (bn > 0) walls.push(pad(x, z, w, bn, 0, kind, 0, -dep / bn));
            if (bf > 0) walls.push(pad(x, z + d - bf, w, bf, -dep, kind, 0, dep / bf));
        }
        return {
            pad: floor,
            pads: [floor].concat(walls),
            gaps: along ? [
                { x: x - m, z: z + inset, w: 2 * m, d: d - 2 * inset },
                { x: x + w - m, z: z + inset, w: 2 * m, d: d - 2 * inset }
            ] : [
                { x: x + inset, z: z - m, w: w - 2 * inset, d: 2 * m },
                { x: x + inset, z: z + d - m, w: w - 2 * inset, d: 2 * m }
            ]
        };
    }

    /* A seed from the hole's own name, so a hole's ground is the same ground
       on every load, no two holes on a course share a shape, and renaming one
       is the only thing that reshapes it. Nothing in this file may ever call
       Math.random — a course that reshuffles itself is a course the tests
       cannot make any statement about. */
    function nameSeed(name) {
        var h = 2166136261, i;
        for (i = 0; i < name.length; i++) {
            h ^= name.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return h >>> 0;
    }

    /* ── rail generation ────────────────────────────────────────────────── */

    var RAIL_T = 0.30;          // thickness — comfortably over the tunnelling floor
    var RAIL_H = 0.45;          // …and height, about three ball radii of kerb
    var STEP = 0.25;            // boundary sampling resolution
    var PROBE = 0.12;           // how far outside the edge we look for a neighbour

    function heightAt(pads, x, z, skip) {
        var best = null, i, h;
        for (i = 0; i < pads.length; i++) {
            if (pads[i] === skip) continue;
            if (!G3.physics.padContains(pads[i], x, z)) continue;
            h = G3.physics.padHeight(pads[i], x, z);
            if (best === null || h > best) best = h;
        }
        return best;
    }

    function inAny(rects, x, z) {
        var i;
        for (i = 0; i < (rects || []).length; i++) {
            if (x >= rects[i].x && x <= rects[i].x + rects[i].w &&
                z >= rects[i].z && z <= rects[i].z + rects[i].d) return true;
        }
        return false;
    }

    /* Walk one edge of one pad, emit a rail wherever the ground simply stops.
       Contiguous samples merge into a single wall so a straight boundary is
       one box and not forty. */
    function edgeRails(pads, p, side, gaps, out) {
        var along = (side === 'n' || side === 's') ? p.w : p.d;
        var n = Math.max(1, Math.round(along / STEP));
        var step = along / n;
        var run = null, i, t0, t1, mid, px, pz, ex, ez, hHere, hOut, open;
        /* A rounded corner at either end of this edge takes its own rail
           (`cornerRails`), so the straight one stops where the curve starts:
           exactly there, not at the nearest sample, or the two would leave a
           chink between them a ball could find. */
        var rc = p.round || {};
        var rS = (side === 'e' ? rc.se : side === 'n' ? rc.nw : rc.sw) || 0;
        var rE = (side === 's' ? rc.se : side === 'w' ? rc.nw : rc.ne) || 0;

        for (i = 0; i < n; i++) {
            t0 = i * step; t1 = t0 + step; mid = (t0 + t1) / 2;
            if (mid < rS) continue;
            if (mid > along - rE) {
                if (run) { run.t1 = along - rE; out.push(railFor(p, side, run, pads)); run = null; }
                continue;
            }
            if (t0 < rS) t0 = rS;

            if (side === 's') { ex = p.x + mid; ez = p.z; px = ex; pz = p.z - PROBE; }
            else if (side === 'n') { ex = p.x + mid; ez = p.z + p.d; px = ex; pz = ez + PROBE; }
            else if (side === 'w') { ex = p.x; ez = p.z + mid; px = p.x - PROBE; pz = ez; }
            else { ex = p.x + p.w; ez = p.z + mid; px = ex + PROBE; pz = ez; }

            hHere = G3.physics.padHeight(p, ex, ez);
            hOut = heightAt(pads, px, pz, p);
            // A neighbour at roughly the same height means the ground carries
            // on and no rail belongs here. A neighbour far below is a drop the
            // hole presumably meant, so it gets a rail unless it is in a gap.
            open = hOut !== null && Math.abs(hOut - hHere) < 0.3;
            if (!open && inAny(gaps, ex, ez)) open = true;

            if (open) {
                if (run) { out.push(railFor(p, side, run, pads)); run = null; }
            } else if (run) {
                run.t1 = t1; run.hi = Math.max(run.hi, hHere); run.lo = Math.min(run.lo, hHere);
            } else {
                run = { t0: t0, t1: t1, hi: hHere, lo: hHere };
            }
        }
        if (run) out.push(railFor(p, side, run, pads));
    }

    /* The rail round a rounded corner: an arc of chords (`arc`) on the same
       line the straight rails stand on — a rail's half-thickness outside the
       edge — and built to the same height rule as `railFor`, off the ground
       at both ends of the curve and in the middle of it.

       A `gaps` rectangle opens a curve the way it opens a straight edge: a
       chord whose foot on the ground's edge is in one is left out, and each
       run of chords either side is a kerb of its own. `roundCorners` never
       rounds a corner near a gap, so only a hole that writes its own
       `pad.round` can ask for this — a curved lip with nothing on it, which
       is The Backboard's (v1.127.0). */
    function cornerRails(p, out, gaps) {
        var P = G3.physics, c = p.round, k, r, cx, cz, a0, lo, hi, j, a, y;
        var spec = [['sw', 0, 0, Math.PI], ['se', 1, 0, Math.PI * 1.5],
                    ['ne', 1, 1, 0], ['nw', 0, 1, Math.PI / 2]];
        for (k = 0; k < spec.length; k++) {
            r = c[spec[k][0]];
            if (!r) continue;
            cx = spec[k][1] ? p.x + p.w - r : p.x + r;
            cz = spec[k][2] ? p.z + p.d - r : p.z + r;
            a0 = spec[k][3];
            lo = Infinity; hi = -Infinity;
            for (j = 0; j <= 2; j++) {
                a = a0 + j * Math.PI / 4;
                y = P.padHeight(p, cx + Math.cos(a) * r * 0.98, cz + Math.sin(a) * r * 0.98);
                lo = Math.min(lo, y); hi = Math.max(hi, y);
            }
            /* The chords are what the ball meets; `bend` is what the eye
               does. The renderer draws one smooth kerb per bend instead of
               the chords, which side-on read as a fan of flat boards. */
            var n = Math.max(4, Math.ceil(r / 0.22)), da = Math.PI / 2 / n, i0 = 0, i;
            for (i = 0; i <= n; i++) {
                a = a0 + (i + 0.5) * da;
                if (i < n && !inAny(gaps, cx + Math.cos(a) * r, cz + Math.sin(a) * r)) continue;
                if (i > i0) kerb(a0 + i0 * da, a0 + i * da, i - i0,
                    i0 > 0 || past(a0, 1), i < n || past(a0 + Math.PI / 2, -1));
                i0 = i + 1;
            }
        }
        // Whether the straight edge just past one end of the curve is open.
        function past(e, s) {
            var x = cx + Math.cos(e) * r + s * Math.sin(e) * 0.15, z = cz + Math.sin(e) * r - s * Math.cos(e) * 0.15;
            return inAny(gaps, x, z);
        }
        // `cap0`/`cap1`: an end that stops at a gap rather than running on
        // into the next rail, which the renderer finishes round.
        function kerb(from, to, m, cap0, cap1) {
            var bend = { cx: cx, cz: cz, R: r + RAIL_T / 2, a0: from, a1: to,
                         t: RAIL_T, base: lo - 0.35, h: (hi - lo) + RAIL_H + 0.35,
                         cap0: cap0, cap1: cap1 };
            bend.slope = kerbTop(p, {}).slope;
            arc(cx, cz, bend.R, bend.a0, bend.a1, {
                t: RAIL_T, n: m, base: bend.base, h: bend.h, kind: 'rail'
            }).forEach(function (w) { w.bend = bend; out.push(w); });
        }
    }

    /* Whether the floor carries on just past one end of a run of rail, on the
       line the rail stands on: a pad there at this edge's height. */
    function floorPast(pads, p, side, t, dir) {
        var s = t + dir * PROBE, o = RAIL_T / 2, along = (side === 'n' || side === 's') ? p.w : p.d;
        var e = Math.max(0, Math.min(along, t)), x, z, ex, ez, h;
        if (side === 's') { x = p.x + s; z = p.z - o; ex = p.x + e; ez = p.z; }
        else if (side === 'n') { x = p.x + s; z = p.z + p.d + o; ex = p.x + e; ez = p.z + p.d; }
        else if (side === 'w') { x = p.x - o; z = p.z + s; ex = p.x; ez = p.z + e; }
        else { x = p.x + p.w + o; z = p.z + s; ex = p.x + p.w; ez = p.z + e; }
        h = heightAt(pads, x, z, p);
        return h !== null && Math.abs(h - G3.physics.padHeight(p, ex, ez)) < 0.3;
    }

    function railFor(p, side, run, pads) {
        /* Overhang the ends by a thickness so an outside corner meets and
           seals: the two rails' ends between them fill the square where the
           corner is. Walls are allowed to overlap; the solver resolves them
           one at a time.

           Not where the floor carries on past the end, though — an inside
           corner, where a five-wide tee pad meets an eight-wide green, or
           the place a neighbour opens the edge. The rail on the other side
           of that corner already fills the square, so an overhang there is
           a stub of rail standing on the next pad's floor, and the two stubs
           crossing were the X every inside corner on the mini courses wore
           (v1.127.0). */
        var a = run.t0 - (floorPast(pads, p, side, run.t0, -1) ? 0 : RAIL_T);
        var b = run.t1 + (floorPast(pads, p, side, run.t1, 1) ? 0 : RAIL_T);
        var base = run.lo - 0.35;
        var h = (run.hi - run.lo) + RAIL_H + 0.35;
        var w;
        if (side === 's') w = wall(p.x + a, p.z - RAIL_T, b - a, RAIL_T, h, { base: base });
        else if (side === 'n') w = wall(p.x + a, p.z + p.d, b - a, RAIL_T, h, { base: base });
        else if (side === 'w') w = wall(p.x - RAIL_T, p.z + a, RAIL_T, b - a, h, { base: base });
        else w = wall(p.x + p.w, p.z + a, RAIL_T, b - a, h, { base: base });
        return kerbTop(p, w);
    }

    /* A kerb that climbs with its ramp. A rail is a level box as tall as the
       highest ground it guards (above), which is right for the ball and wrong
       for the eye: up the side of a ramp
       it is a block wall at the foot and a kerb at the top. `slope` is the
       plane the pad is tilted on, and the renderer draws the rail's top a
       kerb's height above it (render.addWall, addBend) — the box the ball
       meets is the same box. Only a plain tilted pad: humps have no plane. */
    function kerbTop(p, w) {
        if (p.kerbs !== 'level' && (p.sx || p.sz) && !p.bumps) {
            w.slope = { y: p.y, x0: p.x, z0: p.z, sx: p.sx || 0, sz: p.sz || 0, h: RAIL_H, w: p.w, d: p.d };
        }
        return w;
    }

    /* The kerbs along a road (courses.road), wherever a piece asked for one
       and nowhere else — a road's box is not its outline, so the edge walk
       above has nothing to say about it. The same rail the edge walk would
       build, on the same line (a half-thickness outside the edge) and to the
       same height rule as `railFor`, off the ground along that edge. A kerb
       round a turn is `arc`'s chords with one `bend` the renderer draws as a
       single smooth kerb, exactly as a rounded corner's is; one along a
       straight is a turned rail. */
    function laneRails(p, out) {
        var P = G3.physics, L = p.lane, at = [0, 0, 0, 0];
        L.segs.forEach(function (g) {
            if (!g.kerb) return;
            var sides = g.kerb === 'both' ? [1, -1]
                : g.R ? [g.kerb === 'in' ? -g.turn : g.turn] : [g.kerbSide];
            sides.forEach(function (side) {
                if (!side) return;
                var lo = Infinity, hi = -Infinity, k, y, off = side * (L.hw - 0.02);
                for (k = 0; k <= 6; k++) {
                    P.lanePoint(L, g.s0 + g.len * k / 6, at);
                    y = P.padHeight(p, at[0] + at[2] * off, at[1] + at[3] * off);
                    lo = Math.min(lo, y); hi = Math.max(hi, y);
                }
                var base = lo - 0.35, h = (hi - lo) + RAIL_H + 0.35;
                if (!g.R) {
                    P.lanePoint(L, g.s0 + g.len / 2, at);
                    var m = side * (L.hw + RAIL_T / 2);
                    // Marked, as a bend is, so nothing mistakes it for a
                    // turned rail somebody placed (the editor's import).
                    var kb = bank(at[0] + at[2] * m, at[1] + at[3] * m, g.len + RAIL_T,
                        Math.atan2(-g.uz, g.ux), { t: RAIL_T, h: h, base: base });
                    kb.lane = true;
                    out.push(kb);
                    return;
                }
                // The + side is the inside of a turn whose sweep is negative.
                var Rk = g.R + (side === -g.turn ? -1 : 1) * (L.hw + RAIL_T / 2);
                var a0 = Math.min(g.a0, g.a0 + g.sweep), a1 = Math.max(g.a0, g.a0 + g.sweep);
                var bend = { cx: g.cx, cz: g.cz, R: Rk, a0: a0, a1: a1,
                             t: RAIL_T, base: base, h: h, lane: true };
                arc(g.cx, g.cz, Rk, a0, a1, {
                    t: RAIL_T, n: Math.max(4, Math.ceil(Rk * (a1 - a0) / 0.35)),
                    base: base, h: h, kind: 'rail'
                }).forEach(function (w) { w.bend = bend; out.push(w); });
            });
        });
    }

    /* The rails round a drawn shape (courses.form): one along every side of
       its outline — outside and round every hole in it — where the ground
       simply stops, by the edge walk's own rule. A neighbour within a step of
       this level, or above it, is ground that carries on (above, its face is
       the wall); one far below is a drop, and railed; a `gaps` rectangle opens
       it, and a shape that says `open` has no rails at all (`openHoles`:
       none round its holes, which are then drops). A rail stands a
       half-thickness outside its side, and down to the lower ground where
       there is some. Round an outside corner of the ground each rail runs on
       a half-thickness past it, so the two close the corner between them;
       round an inside one they already cross, and running on would leave the
       ends standing out into the drop. */
    var SIDE = 1;
    function maskRails(pads, p, gaps, out) {
        if (p.open) return;
        var P = G3.physics;
        p.rings.forEach(function (ring, ri) {
            if (ri && p.openHoles) return;
            /* A long side is asked about a unit at a time: one side of a
               shape can be half against a neighbour and half over nothing
               (Prism's glass, its base half on the fan and half not), and
               asked once at its middle it is railed or open all along. */
            ring = ring.reduce(function (acc, q, i) {
                var r = ring[(i + 1) % ring.length], m = Math.ceil(Math.hypot(r[0] - q[0], r[1] - q[1]) / SIDE), j;
                for (j = 0; j < m; j++) acc.push([q[0] + (r[0] - q[0]) * j / m, q[1] + (r[1] - q[1]) * j / m]);
                return acc;
            }, []);
            var n = ring.length, k, a, b, dx, dz, len, ox, oz, mx, mz, y0, y1, here, there, lo, e0, e1;
            // A left turn at a corner (the ground is on the left) is an outside one.
            function outside(i) {
                var p0 = ring[(i + n - 1) % n], p1 = ring[i], p2 = ring[(i + 1) % n];
                return (p1[0] - p0[0]) * (p2[1] - p1[1]) - (p1[1] - p0[1]) * (p2[0] - p1[0]) > 1e-9;
            }
            for (k = 0; k < n; k++) {
                a = ring[k]; b = ring[(k + 1) % n];
                dx = b[0] - a[0]; dz = b[1] - a[1];
                len = Math.sqrt(dx * dx + dz * dz);
                if (len < 1e-6) continue;
                e0 = outside(k) ? RAIL_T / 2 : 0;
                e1 = outside((k + 1) % n) ? RAIL_T / 2 : 0;
                // Outward is the right of the walk: the ground is on its left.
                ox = dz / len; oz = -dx / len;
                mx = (a[0] + b[0]) / 2; mz = (a[1] + b[1]) / 2;
                here = P.padHeight(p, mx, mz);
                there = heightAt(pads, mx + ox * PROBE, mz + oz * PROBE, p);
                if (there !== null && there > here - 0.3) continue;
                if (inAny(gaps, mx, mz)) continue;
                y0 = P.padHeight(p, a[0], a[1]); y1 = P.padHeight(p, b[0], b[1]);
                lo = Math.min(y0, y1) - 0.35;
                if (there !== null) lo = Math.min(lo, there - 0.05);
                /* Nothing shorter than a rail is thick: a sliver of outline
                   left by the simplifier is a rail's thickness long anyway,
                   which costs it nothing but overlap with its neighbours. */
                if (len + e0 + e1 < RAIL_T) { e0 += (RAIL_T - len - e0 - e1) / 2; e1 = RAIL_T - len - e0; }
                // Its middle moved along the side by half the difference of the two run-ons.
                mx += dx / len * (e1 - e0) / 2; mz += dz / len * (e1 - e0) / 2;
                var rail = bank(mx + ox * RAIL_T / 2, mz + oz * RAIL_T / 2, len + e0 + e1,
                    Math.atan2(-dz, dx), { t: RAIL_T, h: Math.max(y0, y1) + RAIL_H - lo, base: lo,
                        kind: p.mirror === true || (p.mirror === 'outer' && !ri) ||
                            (typeof p.mirror === 'function' && p.mirror(mx, mz)) ? 'mirror' : undefined });
                rail.trace = true;
                out.push(rail);
            }
        });
    }

    function enclose(pads, gaps) {
        var out = [], i;
        for (i = 0; i < pads.length; i++) {
            if (pads[i].lane) { laneRails(pads[i], out); continue; }
            if (pads[i].mask) { maskRails(pads, pads[i], gaps, out); continue; }
            edgeRails(pads, pads[i], 's', gaps, out);
            edgeRails(pads, pads[i], 'n', gaps, out);
            edgeRails(pads, pads[i], 'w', gaps, out);
            edgeRails(pads, pads[i], 'e', gaps, out);
            if (pads[i].round) cornerRails(pads[i], out, gaps);
        }
        return out;
    }

    /* ── rounded corners ──

       Every drawn hole used to be drawn with a set square: a lane is a
       rectangle, a dogleg is two of them, and from above a course read as a
       diagram of itself — the owner's word for the mini courses was "boxes".
       Real crazy golf is built of kerb that bends, and the outside corner of
       a lane is where it bends first.

       So `build` rounds the corners of a fenced hole that are *outside*
       corners: the ones where both edges meeting there are rails and the
       ground simply stops. That is decided from the ground rather than
       written on each hole, because which corners are exposed is a fact
       about the pads, and an author asked to list them would miss the ones
       a later edit exposed. A corner keeps its square when anything about
       it is load-bearing:

       - **a neighbour or a gap** along either edge near it, or across the
         diagonal — a pad that carries on, a shoreline left open, a brink you
         are meant to fall off. Rounding there would cut a notch in a floor or
         a rail into an edge that is meant to be bare;
       - **anything standing in the corner** — a rail laid across it on
         purpose (Sea Legs turns the ball off one), a gate whose sweep
         reaches it, a blade — since the curve would cut the ground out from
         under it or leave a stub of it poking out through the kerb;
       - **the tee or the cup** near it, so neither's flat ever loses ground;
       - **a pad that is not a plain slab**: a disc, contoured ground, a mown
         fairway, a belt, a launch pad, a hovering platform. Each of those
         already draws its own outline.

       The radius is ROUND, or a third of the pad's narrow side if that is
       smaller, so a two-unit plank keeps a corner a plank would have. Where
       the full curve does not fit (a cup, a gate or a neck near the corner)
       the largest that does is used, down to ROUND_MIN: until v1.540.0 it
       was all or nothing at 1.1, and a third of the corners on the mini
       courses stood square (the owner: "Smoother curves for the mini golf
       as well"). A pad with bumps is rounded too. A hole
       may set its own (`round: 0.6`) or keep every corner square
       (`round: 0`). Physics (`padContains`), the rails (`cornerRails`), the
       renderer and the minimap all read the one field, `pad.round`. */
    var ROUND = 2.2, ROUND_MIN = 0.4;

    function roundCorners(h) {
        var R = h.round === undefined ? ROUND : h.round, pads = h.pads, gaps = h.gaps || [];
        var stood = (h.extra || []).map(function (w) {
            // Everything a wall can reach, as a box: its own footprint grown
            // to the circle it turns in, and stretched by however far it slides.
            var cx = w.x + w.w / 2, cz = w.z + w.d / 2;
            var e = (w.yaw || w.spin || w.swing) ? Math.hypot(w.w, w.d) / 2 : 0;
            var ex = e || w.w / 2, ez = e || w.d / 2, amp = w.move ? Math.abs(w.move.amp || 0) : 0;
            if (w.move && w.move.axis === 'z') ez += amp; else ex += amp;
            return { x: cx - ex, z: cz - ez, w: ex * 2, d: ez * 2 };
        });
        if (!R) return;
        pads.forEach(function (p) {
            if (p.r || p.lane || p.mask || p.field || p.inlay || p.west || p.east || p.voids ||
                p.push || p.spring || p.hover || p.round) return;
            var most = Math.min(R, Math.min(p.w, p.d) / 3), out = {}, any = false;
            if (most < ROUND_MIN) return;
            [['sw', p.x, p.z, -1, -1], ['se', p.x + p.w, p.z, 1, -1],
             ['nw', p.x, p.z + p.d, -1, 1], ['ne', p.x + p.w, p.z + p.d, 1, 1]].forEach(function (c) {
                for (var r = most; r >= ROUND_MIN; r -= 0.1) {
                    if (exposed(p, c[1], c[2], c[3], c[4], r)) { out[c[0]] = r; any = true; break; }
                }
            });
            if (any) p.round = out;
        });

        function bare(x, z) {
            return heightAt(pads, x, z, null) === null && !inAny(gaps, x, z);
        }
        function exposed(p, X, Z, sx, sz, r) {
            var reach = r + 0.25, s, u, v, i;
            if (!bare(X + sx * PROBE, Z + sz * PROBE)) return false;
            for (s = 0; s <= reach; s += 0.1) {
                // Outside each edge, and on it (a gap is tested at the edge).
                if (!bare(X - sx * s, Z + sz * PROBE) || inAny(gaps, X - sx * s, Z)) return false;
                if (!bare(X + sx * PROBE, Z - sz * s) || inAny(gaps, X, Z - sz * s)) return false;
            }
            // Nothing else claims the square the curve gives up.
            for (u = 0.05; u < r; u += 0.15) {
                for (v = 0.05; v < r; v += 0.15) {
                    if (heightAt(pads, X - sx * u, Z - sz * v, p) !== null) return false;
                }
            }
            for (i = 0; i < stood.length; i++) {
                var b = stood[i], x0 = Math.min(X, X - sx * reach), z0 = Math.min(Z, Z - sz * reach);
                if (b.x < x0 + reach && b.x + b.w > x0 && b.z < z0 + reach && b.z + b.d > z0) return false;
            }
            return holds(h.tee, TEE_FLAT + 0.15) && holds(h.cup, CUP_FLAT + 0.15);
            // Whether a disc of `m` round a point keeps clear of the ground the curve gives up.
            function holds(q, m) {
                var u = (q.x - X) * sx + r, v = (q.z - Z) * sz + r;      // from the curve's centre, out to the corner
                for (var k = 0; k <= 8; k++) {
                    var uu = u + m * Math.cos(k * Math.PI / 16), vv = v + m * Math.sin(k * Math.PI / 16);
                    if (uu > 0 && vv > 0 && Math.hypot(uu, vv) > r) return false;
                }
                return true;
            }
        }
    }

    function grow(r, m) {
        return { x: r.x - m, z: r.z - m, w: r.w + 2 * m, d: r.d + 2 * m };
    }

    // Shorelines want to be open: a rail along the water's edge would turn a
    // pond into a bumper.
    function shore(r, m) { return grow(r, m === undefined ? 0.45 : m); }

    /* And so does a ledge you are meant to be able to fall off. A pad standing
       proud of its neighbour gets a rail on both sides of the step by default,
       and on a tabletop green that rail is the difference between "land it up
       there" and "bounce it off the kerb and hope". Hand the same rectangle to
       `brink` and the step is left bare. */
    function brink(r, m) { return grow(r, m === undefined ? 0.35 : m); }

    /* ── hole assembly ──────────────────────────────────────────────────── */

    /* How much flat ground the tee and the cup keep around them. The cup's is
       the larger of the two and it is not only about the lie: the renderer
       cuts the hole out of a flat patch and stitches that patch into the
       rolling ground around it (render.addTerrain), and CUP_FLAT is the
       promise that the patch it needs is genuinely flat. TEE_FLAT is smaller
       because a tee only has to be somewhere you can read the shot from. */
    var CUP_FLAT = 1.25;
    // Home Turf cuts its life-size cup through a disc in the shader. Only
    // the last 1.32 m needs to be level, well inside a laser grid cell.
    var REAL_CUP_FLAT = 0.24;
    var TEE_FLAT = 1.1;
    /* And how much of that clearing the renderer's patch actually takes: the
       half-width of the flat square it cuts the cup out of and stitches into
       the rolling ground. Comfortably inside CUP_FLAT, comfortably outside
       CONFIG.HOLE_R, and asserted to fit within every cup's own pad. */
    var CUP_PATCH = 0.8;

    /* How far a stone or a trunk has to stand above the highest ground under
       its own footprint. A ball's radius, near enough: less than that and the
       thing is a bump in the grass with a wall inside it. */
    var PROUD = 0.16;

    /* Every circle on a hole that has to stand on flat ground: the footprint
       of anything with a motor in it, plus a little for the rim. */
    function machineKeeps(h, out) {
        var i, p, r;
        for (i = 0; i < h.pads.length; i++) {
            p = h.pads[i];
            if (!p.spring && !p.push && !p.turn && !p.boost) continue;
            r = p.r ? p.r : Math.hypot(p.w, p.d) / 2;
            out.push(keep(p.x + p.w / 2, p.z + p.d / 2, r + 0.3));
        }
        for (i = 0; i < (h.warps || []).length; i++) {
            out.push(keep(h.warps[i].x, h.warps[i].z, h.warps[i].r + 0.5));
            out.push(keep(h.warps[i].tx, h.warps[i].tz, h.warps[i].r + 0.5));
        }
        // A loop stands on its foot and its far foot, and both want the
        // floor level under them or the track meets the ground at a step.
        for (i = 0; i < (h.loops || []).length; i++) {
            var lp = h.loops[i], lr = lp.R + 0.6;
            out.push(keep(lp.x, lp.z, lr));
            out.push(keep(lp.x + Math.cos(lp.yaw) * lp.shift, lp.z - Math.sin(lp.yaw) * lp.shift, lr));
        }
        return out;
    }

    /* ── hummocks ──────────────────────────────────────────────────────

       The landforms a long hole is written with are the shape of the hole —
       the crest you carry, the shelf the green sits on — and between them the
       rough was a set of tilted planes: the ground you miss the fairway on,
       and the flattest-looking part of the picture. Real rough is the bit
       nobody mows *because* it is lumpy: old spoil, rabbit scrapes, the
       country the course was cut out of.

       So every shaped open hole gets a scatter of hummocks and hollows in its
       rough, from a seed made of its name. They follow three rules, and each
       is there because breaking it would change the hole rather than dress it:

       - **Rough only, and only gentle rough.** Every sample over a hummock's
         disc, out past its rim, has to land on rough lying at no more than a
         quarter of a gradient — never on fairway, a green, sand, water or the
         bluff a tee stands on, and never off the edge of the ground. The
         fairway's ribbon is the line of play and it stays the shape it was
         written.
       - **Clear of the tee and the cup** by their own flat clearings and a
         unit more.
       - **Gentle.** `HUMMOCK.grad` is the steepest any one gets, a third of
         what rough holds a ball on, and one only goes where the ground under
         it — the row's tilt and the hole's own landforms together — leaves
         room for it below `HOLD.rough`. A ball in the rough is in a lie rather
         than rolling round the bottom of a bowl.

       They are added to the ground pads they can reach and nowhere else —
       every one of them, fairway included, so wherever two pads meet they
       agree on the height. Trees and rocks are seated afterwards, so they
       stand on the hummocks and not through them. */
    var HUMMOCK = { r: 2.4, rMax: 5.4, grad: 0.13, density: 0.014, grow: 8, clear: 0.6, tilt: 0.25 };

    function fenceBox(f) {
        if (!f || !Array.isArray(f)) return f;
        var x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, i, q;
        for (i = 0; i < f.length; i++) {
            q = f[i];
            if (q.x < x0) x0 = q.x;
            if (q.z < z0) z0 = q.z;
            if (q.x + q.w > x1) x1 = q.x + q.w;
            if (q.z + q.d > z1) z1 = q.z + q.d;
        }
        return x1 > x0 ? { x: x0, z: z0, w: x1 - x0, d: z1 - z0 } : null;
    }

    function hummocks(h) {
        var P = G3.physics, f = fenceBox(h.fence);
        if (!f) return;
        var rnd = seeded(nameSeed(h.name) ^ 0x2c1b3c6d);
        var ground = h.pads.filter(function (p) { return !p.inlay; });
        var inlays = h.pads.filter(function (p) { return p.inlay; });
        var ax = f.x - HUMMOCK.grow, az = f.z - HUMMOCK.grow;
        var aw = f.w + HUMMOCK.grow * 2, ad = f.d + HUMMOCK.grow * 2;
        var want = Math.round(aw * ad * HUMMOCK.density), tries = want * 14, made = [];
        var r, cx, cz, a, i, ok, q;

        function rough(x, z) {
            var any = false, k, p;
            for (k = 0; k < inlays.length; k++) if (P.padContains(inlays[k], x, z)) return false;
            if (P.waterAt(h, x, z)) return false;
            for (k = 0; k < ground.length; k++) {
                p = ground[k];
                if (!P.padContains(p, x, z)) continue;
                // A disc that stands (a mesa, an island) is ground of its
                // own with walls, drawn as a solid disc; humps would make it
                // terrain, and a disc of terrain is drawn for the ground
                // round it, not for a table three units up.
                // …and ground that is out wherever it is (Redstone's canyon
                // floor) is bare rock, not rough anybody plays out of. A
                // stepped bank (`brow`) has treads too narrow for one.
                if (p.kind !== 'rough' || p.stands || p.oob || p.terraced) return false;
                if (Math.abs(p.sx || 0) + Math.abs(p.sz || 0) > HUMMOCK.tilt) return false;
                // The row's tilt is not the only slope already there: a hole's
                // own landforms run through its rough, and a hummock on the
                // flank of a massif adds to the massif.
                if (P.slopeAt(p, x, z) + HUMMOCK.grad > G3.CONFIG.HOLD.rough * 0.95) return false;
                any = true;
            }
            return any;
        }
        function roughDisc(x, z, R) {
            if (!rough(x, z)) return false;
            var R2 = R * 0.55;
            for (var k = 0; k < 16; k++) {
                var c = RING16_C[k], s = RING16_S[k];
                if (!rough(x + c * R, z + s * R)) return false;
                if (!rough(x + c * R2, z + s * R2)) return false;
            }
            return true;
        }

        while (made.length < want && tries-- > 0) {
            r = HUMMOCK.r + (HUMMOCK.rMax - HUMMOCK.r) * rnd();
            cx = ax + aw * rnd();
            cz = az + ad * rnd();
            var tdx = cx - h.tee.x, tdz = cz - h.tee.z, tr = r + TEE_FLAT + 1;
            if (tdx * tdx + tdz * tdz < tr * tr) continue;
            var cdx = cx - h.cup.x, cdz = cz - h.cup.z, cr = r + CUP_FLAT + 1;
            if (cdx * cdx + cdz * cdz < cr * cr) continue;
            for (i = 0, ok = true; i < made.length; i++) {
                var mdx = cx - made[i].cx, mdz = cz - made[i].cz, mr = (r + made[i].r) * 0.7;
                if (mdx * mdx + mdz * mdz < mr * mr) { ok = false; break; }
            }
            if (!ok || !roughDisc(cx, cz, r + HUMMOCK.clear)) continue;
            a = HUMMOCK.grad * 2 * r / Math.PI * (0.55 + 0.45 * rnd());
            var m = hill(cx, cz, r, rnd() < 0.35 ? -a : a);
            m.hummock = true;           // for the tests, which measure these alone
            made.push(m);
        }

        // Onto every piece of ground a hummock can reach — and that reach
        // includes how far a mown edge can carry a pad past its own cell.
        for (q = 0; q < ground.length; q++) {
            if (ground[q].stands || ground[q].oob) continue;
            var p = ground[q], x0 = p.west ? p.west.lo : p.x, x1 = p.east ? p.east.hi : p.x + p.w;
            var mine = made.filter(function (m) {
                var dx = Math.max(x0 - m.cx, 0, m.cx - x1), dz = Math.max(p.z - m.cz, 0, m.cz - p.z - p.d);
                return dx * dx + dz * dz < m.r * m.r;
            });
            if (mine.length) p.bumps = (p.bumps || []).concat(mine);
        }
        h.hummocks = made.length;
    }

    var RING16_C = [], RING16_S = [], RING24_C = [], RING24_S = [], RING32_C = [], RING32_S = [];
    (function () {
        var k, a;
        for (k = 0; k < 16; k++) { a = k / 16 * Math.PI * 2; RING16_C.push(Math.cos(a)); RING16_S.push(Math.sin(a)); }
        for (k = 0; k < 24; k++) { a = k / 24 * Math.PI * 2; RING24_C.push(Math.cos(a)); RING24_S.push(Math.sin(a)); }
        for (k = 0; k < 32; k++) { a = k / 32 * Math.PI * 2; RING32_C.push(Math.cos(a)); RING32_S.push(Math.sin(a)); }
    })();


    /* ── a bunker's lip (v1.310.0) ───────────────────────────────────────

       The owner: "deeper bunkers". A long-game bunker is an inlay, and an
       inlay is flush with the ground it is laid into or it is wrong (see
       README → "Round greens and oval bunkers") — so the sand cannot go
       down on its own (`pits` takes it down with the ground under it). The
       ground round it can come up as well, which is how a real
       bunker reads as deep from the tee anyway: a turf lip standing round
       the sand, highest at the back where the face is, so the bunker is a
       hollow in a bank rather than a beige patch on a lawn.

       A ring of raised cosines just outside the rim, each one wholly
       outside every inlay (so the flush rule is untouched — nothing under
       the sand moves), clear of the water, the tee and the cup, on rough or
       fairway only, and never steeper with the ground already there than
       that grass holds a ball on. The back of the ring (away from the tee)
       is half as tall again as the front. Real ground: the ball rolls up
       it and back into the sand, which is what a lip is for. */
    /* The pit under a long-game bunker (v1.394.0, the owner: "Could be cool
       if bunkers were deep as well not only a texture on the ground").

       An inlay is flush or it is wrong (`scoop`), and that is still true:
       what this sinks is not the sand alone but the *ground* — the same
       hollow is added to every ground pad and to every bunker it reaches, so
       the field is one function under the sand and round it, the two agree to
       the float, and `render.cutUnder`'s ring of surviving fairway lies at the
       sand's own height. The grass falls in over the last of the pit's radius
       as a turf face and the sand carries on down to the floor.

       An oval is a chain of hollows down its long axis, scaled so the floor
       lies PIT.depth below the rim whatever the chain adds up to. Its disc
       keeps off every other inlay (a green does not take the ground's humps
       and would be left standing over a hole), the water, the tee and the
       cup, and anything but rough and fairway; and it is made shallower until
       neither the turf face nor the sand is steeper than each holds a ball
       on. A bunker squeezed so tight none of that fits stays flush. The lips
       are laid after, on the ground as the pits left it. */
    var PIT = { depth: 0.85, base: 0.2, perR: 0.45, back: 0.3, face: 0.85,
                margin: [0.6, 0.4, 0.2, 0], min: 0.12, realMin: 0.06 };

    function pits(h, ground, inlays, bunkers, flat) {
        var P = G3.physics, C = G3.CONFIG;
        /* A real course's traced fairway is a carpet of discs laid flush on
           the ground (`fairwayPaint`), and nearly every bunker touches one,
           so only four of Sveg's twenty-two were dug (the owner, v1.423.0:
           "they don't have the proper depth yet"). Those discs are paint over
           the same ground, so they take the hollow with it, as a ground pad
           does. */
        var paint = inlays.filter(function (p) { return p.fairwayPaint; });
        var others = inlays.filter(function (p) { return p.kind !== 'sand' && !p.fairwayPaint; });
        var hosts = ground.concat(bunkers, paint);
        var sandHold = PIT.face * P.holdOf('sand', h) / C.HOLD.sand;
        function clear(x, z) {
            var k, p, any = false;
            if (P.waterAt(h, x, z)) return false;
            if (h.padRows && P.holePadsAt) {
                var near = P.holePadsAt(h, x, z);
                for (k = 0; k < near.length; k++) {
                    p = near[k];
                    if (p.inlay) {
                        if (p.kind !== 'sand' && !p.fairwayPaint && P.padContains(p, x, z)) return false;
                    } else if (P.padContains(p, x, z)) {
                        if ((p.kind !== 'rough' && p.kind !== 'fairway') || p.stands || p.oob) return false;
                        any = true;
                    }
                }
                return any;
            }
            for (k = 0; k < others.length; k++) if (P.padContains(others[k], x, z)) return false;
            for (k = 0; k < ground.length; k++) {
                p = ground[k];
                if (!P.padContains(p, x, z)) continue;
                if ((p.kind !== 'rough' && p.kind !== 'fairway') || p.stands || p.oob) return false;
                any = true;
            }
            return any;
        }
        /* The hollow sits towards the back of the sand, away from the tee
           it is played from: a shallow run in at the front, the floor, and a
           short steep face at the back — the face a player looks at from the
           fairway, which is what makes a bunker read as deep from there. */
        function chain(b, m) {
            var bx = b.x + b.w / 2, bz = b.z + b.d / 2;
            if (b.wave && b.wave.shape) return packed(b, m, bx, bz);
            var from = b.from || h.tee || { x: bx, z: bz - 1 };
            var back = Math.atan2(bz - from.z, bx - from.x);
            var along = b.rz > b.rx, minor = Math.min(b.rx, b.rz), major = Math.max(b.rx, b.rz);
            var sh = minor * PIT.back, R = minor + m - sh;
            var half = major - minor, n = half > 0.05 ? Math.max(2, Math.ceil(2 * half / (R * 0.6)) + 1) : 1;
            var ox = Math.cos(back) * sh, oz = Math.sin(back) * sh;
            var out = [];
            for (var i = 0; i < n; i++) {
                var o = n === 1 ? 0 : -half + 2 * half * i / (n - 1);
                out.push(hill((along ? bx : bx + o) + ox, (along ? bz + o : bz) + oz, R, -1));
            }
            out.mid = { x: bx + ox, z: bz + oz };
            return out;
        }
        /* A bunker drawn with its mapped outline has arms and bays, and an
           oval's hollow would lie half in the turf: it is dug as up to six
           hollows, each as wide as the sand is there and as deep as it is wide. */
        function packed(b, m, bx, bz) {
            var rim = [], cand = [], out = [], k, x, z;
            for (k = 0; k < 64; k++) {
                var t = k / 64 * Math.PI * 2, rr = P.padRadius(b, t);
                rim.push(bx + Math.cos(t) * rr, bz + Math.sin(t) * rr);
            }
            for (x = b.x + 0.1; x < b.x + b.w; x += 0.12) for (z = b.z + 0.1; z < b.z + b.d; z += 0.12) {
                if (!P.padContains(b, x, z)) continue;
                var d2 = Infinity;
                for (k = 0; k < rim.length; k += 2) d2 = Math.min(d2, (x - rim[k]) * (x - rim[k]) + (z - rim[k + 1]) * (z - rim[k + 1]));
                cand.push([x, z, Math.sqrt(d2)]);
            }
            cand.sort(function (a, c) { return c[2] - a[2]; });
            for (k = 0; k < cand.length && out.length < 6; k++) {
                var c = cand[k], w = c[2] / cand[0][2];
                if (w < 0.45) break;
                if (out.some(function (o) { return Math.hypot(o.cx - c[0], o.cz - c[1]) < 0.8 * o.r; })) continue;
                var q = hill(c[0], c[1], c[2] + m * w, -w);
                q.share = w;
                out.push(q);
            }
            if (!out.length) return out;
            out.wide = cand[0][2]; out.m = m;
            out.edge = [];
            for (k = 0; k < rim.length; k += 2) [0.02, 0.15, 0.3].forEach(function (o) {
                var ex = rim[k] - bx, ez = rim[k + 1] - bz, el = Math.hypot(ex, ez) || 1;
                out.edge.push([rim[k] + ex / el * o, rim[k + 1] + ez / el * o]);
            });
            out.mid = { x: out[0].cx, z: out[0].cz };
            out.forEach(function (o) { if (sum(out, o.cx, o.cz) < sum(out, out.mid.x, out.mid.z)) out.mid = { x: o.cx, z: o.cz }; });
            return out;
        }
        function sum(hs, x, z) {
            var f = 0;
            for (var i = 0; i < hs.length; i++) {
                var dx = x - hs[i].cx, dz = z - hs[i].cz, r2 = dx * dx + dz * dz;
                if (r2 < hs[i].r * hs[i].r) f += hs[i].a * 0.5 * (1 + Math.cos(Math.PI * Math.sqrt(r2) / hs[i].r));
            }
            return f;
        }
        function fits(hs) {
            for (var qi = 0; qi < hs.length; qi++) {
                var q = hs[qi];
                for (var fi = 0; fi < flat.length; fi++) {
                    var fk = flat[fi], fdx = q.cx - fk.x, fdz = q.cz - fk.z, fr = q.r + fk.r + 0.5;
                    if (fdx * fdx + fdz * fdz < fr * fr) return false;
                }
                if (!clear(q.cx, q.cz)) return false;
                var r6 = q.r * 0.6;
                for (var k = 0; k < 24; k++) {
                    var c = RING24_C[k], s = RING24_S[k];
                    if (!clear(q.cx + c * q.r, q.cz + s * q.r)) return false;
                    if (!clear(q.cx + c * r6, q.cz + s * r6)) return false;
                }
            }
            return true;
        }
        function owners(hs) {
            var x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
            for (var i = 0; i < hs.length; i++) {
                var q = hs[i];
                if (q.cx - q.r < x0) x0 = q.cx - q.r;
                if (q.cx + q.r > x1) x1 = q.cx + q.r;
                if (q.cz - q.r < z0) z0 = q.cz - q.r;
                if (q.cz + q.r > z1) z1 = q.cz + q.r;
            }
            var out = [];
            for (var j = 0; j < hosts.length; j++) {
                var p = hosts[j];
                if (p.stands || p.oob) continue;
                var a = p.west ? p.west.lo : p.x, c = p.east ? p.east.hi : p.x + p.w;
                if (a < x1 && c > x0 && p.z < z1 && p.z + p.d > z0) out.push(p);
            }
            return out;
        }
        // A single sample over the limit rejects this depth. Keep the same
        // sample points and order for every candidate that passes.
        function holdsSlope(hs) {
            for (var i = 0; i < hs.length; i++) {
                var q = hs[i];
                for (var k = 0; k < 32; k++) {
                    var c = RING32_C[k], sn = RING32_S[k];
                    for (var ti = 1; ti <= 10; ti++) {
                        var rt = q.r * (ti * 0.1);
                        var x = q.cx + c * rt;
                        var z = q.cz + sn * rt;
                        var s = P.surfaceUnder(h, x, z, Infinity);
                        if (!s) continue;
                        // Turf a little under what it holds: a lip may yet
                        // be laid on it, and the face is sampled, not walked.
                        // A real course grips harder (CONFIG.REAL_HOLD), so its
                        // turf is measured against that: against the toy
                        // course's grip, Sveg's laser-scanned ground was
                        // already too steep to dig fourteen bunkers of
                        // eighteen into (the owner, v1.423.0: "they don't have
                        // the proper depth yet").
                        var limit = s.pad.kind === 'sand' ? sandHold : 0.88 * P.holdOf(s.pad.kind, h);
                        if (!(P.slopeAt(s.pad, x, z) / limit <= 0.9)) return false;
                    }
                }
            }
            // Turf just off a mapped outline, where the rings above are thin.
            for (var e = 0; hs.edge && e < hs.edge.length; e++) {
                var et = P.surfaceUnder(h, hs.edge[e][0], hs.edge[e][1], Infinity);
                if (et && et.pad.kind !== 'sand' && P.slopeAt(et.pad, hs.edge[e][0], hs.edge[e][1]) > 0.8 * P.holdOf(et.pad.kind, h)) return false;
            }
            return true;
        }
        var dug = 0;
        bunkers.forEach(function (b) {
            var bx = b.x + b.w / 2, bz = b.z + b.d / 2, hs = null, mi;
            for (mi = 0; mi < PIT.margin.length && !hs; mi++) {
                var c = chain(b, PIT.margin[mi]);
                if (c.length && fits(c)) hs = c;
            }
            if (!hs) return;
            var unit = -sum(hs, hs.mid.x, hs.mid.z);
            if (!(unit > 0)) return;
            var depth = Math.min(PIT.depth, PIT.base + PIT.perR * (hs.wide || Math.min(b.rx, b.rz)));
            var mine = owners(hs);
            /* Home Turf is life size, where a bunker on a hillside is a
               35 cm scoop: down to that rather than left flush, as thirteen
               of Sveg's were at the long game's 66 cm floor. */
            var least = h.estate && h.estate.real ? PIT.realMin : PIT.min;
            // Attach hs once as a fresh array so bumpGrid(p) stays valid across
            // all depth tries (only q.a changes) and restore originals on fail.
            var prevBumps = new Array(mine.length), pi, qi;
            for (pi = 0; pi < mine.length; pi++) {
                prevBumps[pi] = mine[pi].bumps;
                mine[pi].bumps = (mine[pi].bumps || []).concat(hs);
            }
            for (var tries = 0; tries < 16 && depth >= least; tries++, depth *= 0.88) {
                var amp = -depth / unit;
                for (qi = 0; qi < hs.length; qi++) { hs[qi].a = amp * (hs[qi].share || 1); hs[qi].pit = true; }
                if (holdsSlope(hs)) {
                    dug++;
                    b.pitM = hs.wide ? hs.m : Math.max(0, hs[0].r + Math.hypot(hs.mid.x - bx, hs.mid.z - bz) - Math.min(b.rx, b.rz));
                    b.pit = { x: hs.mid.x, z: hs.mid.z, depth: depth };
                    return;
                }
            }
            for (pi = 0; pi < mine.length; pi++) mine[pi].bumps = prevBumps[pi];
        });
        h.pits = dug;
    }

    var LIP = { r: 1.4, rMax: 2.4, grad: 0.26, back: 1.6, gap: 0.12, n: 9 };

    function lips(h) {
        var P = G3.physics, C = G3.CONFIG;
        var ground = h.pads.filter(function (p) { return !p.inlay; });
        var inlays = h.pads.filter(function (p) { return p.inlay; });
        var bunkers = h.pads.filter(function (p) { return p.kind === 'sand' && p.r && p.inlay; });
        /* What has to stay flat, and which way each bunker faces. On one
           hole that is its own tee and cup, and the back of every bunker is
           away from its tee. On ground six holes share (`h.estate`, Lyngvik)
           the lips are laid once for all of them, so they are the same lips
           whichever hole is being played: every tee and cup is kept, and a
           bunker faces the tee of the hole it guards (`b.from`). */
        var flat = h.estate ? h.estate.keeps : (h.tee && h.cup ? [
            keep(h.tee.x, h.tee.z, TEE_FLAT), keep(h.cup.x, h.cup.z, CUP_FLAT)] : null);
        if (!bunkers.length || !flat) return;
        pits(h, ground, inlays, bunkers, flat);
        // A real course's ground is measured, its bunkers' own banks with it:
        // the ring stood up to 1.2 m over the real turf (Sönnertorp, v1.575.1).
        if (h.estate && h.estate.real) return;
        var made = [];

        function ok(x, z, grad) {
            var k, p, any = false;
            if (P.waterAt(h, x, z)) return false;
            if (h.padRows && P.holePadsAt) {
                var near = P.holePadsAt(h, x, z);
                for (k = 0; k < near.length; k++) {
                    p = near[k];
                    if (p.inlay) {
                        if (P.padContains(p, x, z)) return false;
                    } else if (P.padContains(p, x, z)) {
                        if ((p.kind !== 'rough' && p.kind !== 'fairway') || p.stands || p.oob) return false;
                        if (P.slopeAt(p, x, z) + grad > (C.HOLD[p.kind] || C.HOLD_DEFAULT) * 0.9) return false;
                        any = true;
                    }
                }
                return any;
            }
            for (k = 0; k < inlays.length; k++) if (P.padContains(inlays[k], x, z)) return false;
            for (k = 0; k < ground.length; k++) {
                p = ground[k];
                if (!P.padContains(p, x, z)) continue;
                if ((p.kind !== 'rough' && p.kind !== 'fairway') || p.stands || p.oob) return false;
                if (P.slopeAt(p, x, z) + grad > (C.HOLD[p.kind] || C.HOLD_DEFAULT) * 0.9) return false;
                any = true;
            }
            return any;
        }
        function discOk(x, z, r, grad) {
            if (!ok(x, z, grad)) return false;
            var rh = r * 0.5;
            for (var k = 0; k < 16; k++) {
                var c = RING16_C[k], s = RING16_S[k];
                if (!ok(x + c * r, z + s * r, grad)) return false;
                if (!ok(x + c * rh, z + s * rh, grad)) return false;
            }
            return true;
        }

        var arms = inlays.filter(function (p) { return p.wave && p.wave.shape && !p.fairwayPaint; });
        function armIn(x, z, r) {
            return arms.some(function (p) {
                var px = p.x + p.w / 2, pz = p.z + p.d / 2;
                if (Math.hypot(px - x, pz - z) > p.r + r) return false;
                for (var k = 0; k < 64; k++) {
                    var t = k / 64 * Math.PI * 2, pr = P.padRadius(p, t);
                    if (Math.hypot(px + Math.cos(t) * pr - x, pz + Math.sin(t) * pr - z) < r) return true;
                }
                return false;
            });
        }
        bunkers.forEach(function (b) {
            var bx = b.x + b.w / 2, bz = b.z + b.d / 2;
            var from = b.from || h.tee;
            var back = Math.atan2(bz - from.z, bx - from.x);
            var rl = Math.max(LIP.r, Math.min(LIP.rMax, b.r * 0.6));
            var n = Math.max(LIP.n, Math.round(2 * Math.PI * (b.r + rl) / (rl * 1.1)));
            var scales = [1, 0.7, 0.5];
            for (var i = 0; i < n; i++) {
                var t = i / n * Math.PI * 2;
                var ct = Math.cos(t), st = Math.sin(t);
                var f = 0.5 + 0.5 * Math.cos(t - back), grad = LIP.grad * (1 + (LIP.back - 1) * f) / LIP.back;
                var br = P.padRadius(b, t);
                // The broadest lip that fits on this bearing, then narrower:
                // a lip squeezed between the sand and a green is still a lip.
                for (var s2 = 0; s2 < 3; s2++) {
                    var rs = rl * scales[s2];
                    if (rs < 0.6) break;
                    // The whole disc outside the sand on every bearing, an
                    // oval's waves included (discOk samples it).
                    // Round a pit, on its rim rather than down its face.
                    var rr = br + (b.pitM ? b.pitM + rs : rs) + LIP.gap;
                    var cx = bx + ct * rr, cz = bz + st * rr;
                    var hitFlat = false;
                    for (var fi = 0; fi < flat.length; fi++) {
                        var fq = flat[fi], fdx = cx - fq.x, fdz = cz - fq.z, fr = rs + fq.r + 1;
                        if (fdx * fdx + fdz * fdz < fr * fr) { hitFlat = true; break; }
                    }
                    if (hitFlat) continue;
                    // An arm of mapped sand can pass between discOk's samples.
                    if (armIn(cx, cz, rs)) continue;
                    // Two neighbours overlapping add: allow for it in the slope.
                    if (!discOk(cx, cz, rs, grad * 1.35)) continue;
                    var m = hill(cx, cz, rs, grad * 2 * rs / Math.PI);
                    m.lip = true;
                    made.push(m);
                    break;
                }
            }
        });
        if (!made.length) return;
        for (var q = 0; q < ground.length; q++) {
            var p = ground[q];
            if (p.stands || p.oob) continue;
            var x0 = p.west ? p.west.lo : p.x, x1 = p.east ? p.east.hi : p.x + p.w;
            var mine = made.filter(function (m) {
                var dx = Math.max(x0 - m.cx, 0, m.cx - x1), dz = Math.max(p.z - m.cz, 0, m.cz - p.z - p.d);
                return dx * dx + dz * dz < m.r * m.r;
            });
            if (mine.length) p.bumps = (p.bumps || []).concat(mine);
        }
        /* Neighbours add, and two bunkers' rings can meet: measure the
           finished ground and take out any lip that leaves grass steeper
           than it holds a ball on, until none does. */
        function tooSteep(m) {
            var useGrid = !!(h.padRows && P.holePadsAt);
            for (var k = 0; k < 24; k++) {
                var c = RING24_C[k], sn = RING24_S[k];
                for (var ti = 0; ti <= 4; ti++) {
                    var rt = m.r * (ti * 0.25);
                    var x = m.cx + c * rt;
                    var z = m.cz + sn * rt;
                    var list = useGrid ? P.holePadsAt(h, x, z) : ground;
                    for (var j = 0; j < list.length; j++) {
                        var g = list[j];
                        if (g.inlay || g.stands || g.oob || !P.padContains(g, x, z)) continue;
                        if (P.slopeAt(g, x, z) > (C.HOLD[g.kind] || C.HOLD_DEFAULT) * 0.96) return true;
                    }
                }
            }
            return false;
        }
        for (var pass = 0; pass < 6; pass++) {
            var bad = made.filter(tooSteep);
            if (!bad.length) break;
            made = made.filter(function (m) { return bad.indexOf(m) < 0; });
            ground.forEach(function (g) {
                if (g.bumps) g.bumps = g.bumps.filter(function (m) { return bad.indexOf(m) < 0; });
            });
        }
        h.lips = made.length;
    }

    /* ── the dressing ───────────────────────────────────────────────────

       A golf course is full of small things that are not the hole: the
       markers either side of the tee, the rake somebody left by the bunker, a
       ball washer and a bin by the tee and a cart parked behind it, flowers in
       the rough and scrub out in the country past the stakes. None of it
       matters to the ball and all of it says somebody looks after this
       place.

       Every open hole is dressed here from a seed made of its name, after it
       is built — so the tee markers stand either side of where the tee ended
       up and the flowers grow on the ground the hummocks made. It is a list of
       its own (`h.dressing`) rather than more `decor`, because decor is
       authored and this is not: the editor shows what somebody placed, and
       this is regenerated from the hole every time it is built.

       Nothing in it is solid, so nothing in it may stand where a ball is
       played *through* something you can see. Flowers stand in the rough a
       ball is already in trouble in, tee markers beside the tee rather than in
       front of it, and a rake lies on the grass outside the sand. Anything
       with real height to it stands either behind the tee — nobody plays a
       stroke backwards — or out of bounds, where the ball has already cost
       you a stroke by being there. Distance plates let into the fairway were
       tried and left out for the same reason: they lie on the line of play,
       which is exactly where the ball would roll through them. `tests.html`
       holds every item to these rules. */
    var DRESS = { flowers: 0.0045, fescue: 0.006, shrubs: 0.014 };

    function dress(h) {
        var P = G3.physics, out = [], rnd = seeded(nameSeed(h.name) ^ 0x6a09e667);
        var tee = h.tee, cup = h.cup, f = h.fence, i, k, x, z, r, ok, t;
        var dx = cup.x - tee.x, dz = cup.z - tee.z, L = Math.hypot(dx, dz) || 1;
        var ux = dx / L, uz = dz / L, px = uz, pz = -ux;

        // What the ground is made of here, or null off it or in the water.
        function kindAt(qx, qz) {
            if (P.waterAt(h, qx, qz)) return null;
            var g = P.surfaceTop(h, qx, qz);
            // Ground that is out wherever it is (Redstone's floor and its
            // bare rock) grows nothing and has nothing parked on it.
            return g ? (g.pad.oob ? 'oob' : g.pad.kind) : null;
        }
        // Not a green (another hole's, on a shared estate: Home Turf) and
        // not sand: a mapped course packs bunkers round its tees (Båstad 14).
        function standOn(qx, qz) { var k = kindAt(qx, qz); return !!k && k !== 'oob' && k !== 'green' && k !== 'sand'; }
        function nearWall(qx, qz, m) {
            var walls = P.holeWallsNear ? P.holeWallsNear(h, qx, qz, m + 1) : h.walls;
            for (var w = 0; w < walls.length; w++) {
                var wl = walls[w];
                if (qx > wl.x - m && qx < wl.x + wl.w + m && qz > wl.z - m && qz < wl.z + wl.d + m) return true;
            }
            return false;
        }
        function clearOfDecor(qx, qz, m) {
            for (var q = 0; q < h.decor.length; q++) {
                if (Math.hypot(h.decor[q].x - qx, h.decor[q].z - qz) < m) return false;
            }
            return true;
        }
        function item(kind, qx, qz, o) {
            var it = { kind: kind, x: qx, z: qz, yaw: 0, variant: 0 }, key;
            for (key in o || {}) it[key] = o[key];
            out.push(it);
            return it;
        }
        // Every sample round a disc lands on one of the kinds allowed.
        function discOf(qx, qz, rr, kinds) {
            if (kinds.indexOf(kindAt(qx, qz)) < 0) return false;
            for (var a = 0; a < 10; a++) {
                var b = a / 10 * Math.PI * 2;
                if (kinds.indexOf(kindAt(qx + Math.cos(b) * rr, qz + Math.sin(b) * rr)) < 0) return false;
            }
            return true;
        }

        /* The tee: a marker either side of it, a little forward, in one of
           the three colours a set of tees comes in. */
        var box = Math.floor(rnd() * 3);
        // A real course's own colour (Home Turf: Sveg's tees are yellow, life.js MARKER[3]).
        if (h.estate && h.estate.teeBox !== undefined) box = h.estate.teeBox;
        var teeSpan = (h.estate && h.estate.teeSpan) || 1.5;
        var teeLead = Math.min(0.35, teeSpan / 3);
        for (k = -1; k <= 1; k += 2) {
            x = tee.x + px * teeSpan * k + ux * teeLead;
            z = tee.z + pz * teeSpan * k + uz * teeLead;
            if (standOn(x, z)) item('teemarker', x, z, { variant: box });
        }
        // …and a ball washer and a bin behind it, off to one side. Home Turf
        // draws them life size (life.js → LIFE_SIZE), so it sets them that
        // much nearer the tee as well.
        var side = rnd() < 0.5 ? -1 : 1, near = h.estate && h.estate.real ? 0.35 : 1;
        x = tee.x - ux * 1.9 * near + px * 2.7 * side * near;
        z = tee.z - uz * 1.9 * near + pz * 2.7 * side * near;
        if (standOn(x, z) && clearOfDecor(x, z, 1.8 * near) && !nearWall(x, z, 0.4 * near)) {
            item('washer', x, z, { yaw: Math.atan2(ux, uz) });
            x += (px * 0.75 * side - ux * 0.3) * near;
            z += (pz * 0.75 * side - uz * 0.3) * near;
            if (standOn(x, z)) item('bin', x, z);
        }

        // …and a cart parked further back on the other side, facing up the
        // hole, wherever there is level ground and nothing growing there.
        x = tee.x - ux * 4.6 * near - px * 3.2 * side * near;
        z = tee.z - uz * 4.6 * near - pz * 3.2 * side * near;
        if (standOn(x, z) && clearOfDecor(x, z, 2.6 * near) && !nearWall(x, z, 1.4 * near)) {
            var cg = P.surfaceTop(h, x, z);
            if (cg && P.slopeAt(cg.pad, x, z) < 0.12) {
                item('cart', x, z, { yaw: Math.atan2(ux, uz) + (rnd() - 0.5) * 0.6, variant: Math.floor(rnd() * 2) });
            }
        }

        /* A rake by every bunker, on the grass beyond its rim on the far side
           from the tee, lying roughly along the edge — which is where they
           end up. */
        for (i = 0; i < h.pads.length; i++) {
            var b = h.pads[i];
            if ((h.estate && h.estate.noRakes) || b.kind !== 'sand' || !b.r) continue;
            var bx = b.x + b.w / 2, bz = b.z + b.d / 2;
            var bt = b.from || tee;
            var th = Math.atan2(bz - bt.z, bx - bt.x) + (rnd() - 0.5) * 1.6;
            var rr = P.padRadius(b, th) + 0.55;
            x = bx + Math.cos(th) * rr;
            z = bz + Math.sin(th) * rr;
            k = kindAt(x, z);
            if (k === 'rough' || k === 'fairway') {
                item('rake', x, z, { yaw: -th + (rnd() - 0.5) * 0.5, variant: rnd() < 0.5 ? 0 : 1 });
            }
        }

        /* No bench by the tee any more. v1.310.0 put one 3.1 straight behind
           every long tee; v1.331.0 moved it beside the tee, off the camera
           ("the bench is in the way for the camera"); v1.333.0 took it out
           (the owner on Over the Water, rated on the build before that move:
           "Remove All the benches behind the tee. They are distracting the
           view"). */

        var rects = P.fenceRects(h);
        if (!rects.length) return out;
        var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, area = 0;
        for (i = 0; i < rects.length; i++) {
            var fr = rects[i];
            minX = Math.min(minX, fr.x); maxX = Math.max(maxX, fr.x + fr.w);
            minZ = Math.min(minZ, fr.z); maxZ = Math.max(maxZ, fr.z + fr.d);
            area += fr.w * fr.d;
        }
        var fb = { x: minX, z: minZ, w: maxX - minX, d: maxZ - minZ };
        f = fb;
        // On shared ground (`estate`, Lyngvik), flowers, scrub and field walls
        // belong to the property rather than to one hole, so seed them off the
        // course name and keep them off every tee, green and clubhouse.
        var prnd = h.estate ? seeded(nameSeed(h.estate.course || 'estate') ^ 0x517cc1b7) : rnd;
        function clearOfManor(qx, qz, m) {
            for (var q = 0; q < h.decor.length; q++) {
                if (h.decor[q].kind === 'manor' && Math.hypot(h.decor[q].x - qx, h.decor[q].z - qz) < m) return false;
            }
            return true;
        }
        function clearOfKeeps(qx, qz) {
            if (!h.estate || !h.estate.keeps) {
                return Math.hypot(qx - tee.x, qz - tee.z) >= 3.5 && Math.hypot(qx - cup.x, qz - cup.z) >= 5;
            }
            for (var q = 0; q < h.estate.keeps.length; q++) {
                var kp = h.estate.keeps[q];
                if (Math.hypot(qx - kp.x, qz - kp.z) < 5) return false;
            }
            return true;
        }

        /* Flowers in the rough: patches, each a seeded clump, kept off the
           fairway's edge, out of the trees, and away from where you stand to
           play. */
        var want = Math.max(6, Math.min(h.estate ? 32 : 16, Math.round(area * DRESS.flowers)));
        for (t = 0, k = 0; k < want && t < want * 30; t++) {
            r = 0.7 + prnd() * 0.9;
            x = fb.x - 3 + (fb.w + 6) * prnd();
            z = fb.z - 3 + (fb.d + 6) * prnd();
            if (!clearOfKeeps(x, z) || !clearOfManor(x, z, 13)) continue;
            if (!discOf(x, z, r + 0.6, ['rough']) || nearWall(x, z, r + 0.3)) continue;
            item('flowers', x, z, { r: r, variant: Math.floor(prnd() * 3), seed: Math.floor(prnd() * 1e6) });
            k++;
        }

        /* Patches of taller rough-cut grass (fescue, sedge, meadow tufts): on
           rough only, kept well off fairways, tees and greens (the owner on
           Back Down: "I like the patches of more rough cut grass. Small bushes
           etc. That could be in more maps"). Shared ground (`estate`) lays its
           own property-wide fescue once in lyngDress. */
        if (!h.estate) {
            want = Math.max(4, Math.min(12, Math.round(area * 0.0045)));
            for (t = 0, k = 0; k < want && t < want * 30; t++) {
                r = 0.8 + rnd() * 1.0;
                x = f.x - 4 + (f.w + 8) * rnd();
                z = f.z - 4 + (f.d + 8) * rnd();
                if (Math.hypot(x - tee.x, z - tee.z) < 4.5 || Math.hypot(x - cup.x, z - cup.z) < 6) continue;
                if (!discOf(x, z, r + 1.0, ['rough']) || nearWall(x, z, r + 0.4)) continue;
                if (out.some(function (o) { return o.kind === 'fescue' && Math.hypot(o.x - x, o.z - z) < o.r + r + 0.6; })) continue;
                item('fescue', x, z, { r: r, variant: Math.floor(rnd() * 3), seed: Math.floor(rnd() * 1e6) });
                k++;
            }
        }

        // Sveg already has mapped buildings and pine scrub. Leave its open
        // fields clear of generated shrubs, boundary walls and shelters.
        if (h.estate && h.estate.course === 'sveg') return out;

        /* Scrub, out in the country past the stakes: the one thing in here
           with any height to it, so the one thing kept entirely out of
           bounds. */
        want = Math.max(10, Math.min(h.estate ? 36 : 30, Math.round(area * DRESS.shrubs)));
        for (t = 0, k = 0; k < want && t < want * 40; t++) {
            r = 0.45 + prnd() * 0.55;
            x = fb.x - 8 + (fb.w + 16) * prnd();
            z = fb.z - 8 + (fb.d + 16) * prnd();
            if (!clearOfManor(x, z, 14)) continue;
            for (i = 0, ok = true; i < 9 && ok; i++) {
                var sa = i / 8 * Math.PI * 2, sr = i ? r + 0.4 : 0;
                var sx = x + Math.cos(sa) * sr, sz = z + Math.sin(sa) * sr, sk = kindAt(sx, sz);
                if (!P.outOfBounds(h, sx, sz) || !sk || sk === 'green' || sk === 'sand') ok = false;
            }
            if (!ok || nearWall(x, z, r)) continue;
            item('shrub', x, z, { r: r, variant: Math.floor(prnd() * 3), seed: Math.floor(prnd() * 1e6) });
            k++;
        }

        /* Field boundaries out past the stakes (v1.310.0): a dry-stone wall
           or a post-and-rail fence (the renderer picks by course) running
           along the property a few units out, in a run or two that start
           and stop where the ground lets them. Out of bounds every step of
           the way, so nothing is ever played through one. */
        function runOk(cx0, cz0, dx0, dz0, len) {
            for (var q = -len / 2; q <= len / 2 + 1e-6; q += 0.8) {
                var qx = cx0 + dx0 * q, qz = cz0 + dz0 * q;
                var qk = kindAt(qx, qz);
                if (!P.outOfBounds(h, qx, qz) || !qk || qk === 'oob' || qk === 'green' || qk === 'sand' || nearWall(qx, qz, 0.6)) return false;
                if (!clearOfManor(qx, qz, 13)) return false;
                if (!P.outOfBounds(h, qx + dz0 * 0.5, qz - dx0 * 0.5) || !P.outOfBounds(h, qx - dz0 * 0.5, qz + dx0 * 0.5)) return false;
                var g = P.surfaceTop(h, qx, qz);
                if (!g || P.slopeAt(g.pad, qx, qz) > 0.3) return false;
            }
            return true;
        }
        var runs = 0, maxRuns = h.estate ? 6 : 3, maxTries = h.estate ? 120 : 40;
        for (t = 0; t < maxTries && runs < maxRuns; t++) {
            var rf = rects.length > 1 ? rects[Math.floor(prnd() * rects.length)] : rects[0];
            var sideX = prnd() < 0.5, off = 3 + prnd() * 4, len = 7 + prnd() * 9, cx1, cz1, ddx, ddz;
            if (sideX) {
                cx1 = prnd() < 0.5 ? rf.x - off : rf.x + rf.w + off;
                cz1 = rf.z + len / 2 + prnd() * Math.max(0, rf.d - len);
                ddx = 0; ddz = 1;
            } else {
                cz1 = prnd() < 0.5 ? rf.z - off : rf.z + rf.d + off;
                cx1 = rf.x + len / 2 + prnd() * Math.max(0, rf.w - len);
                ddx = 1; ddz = 0;
            }
            // A field wall is never ruled straight.
            var tw = (prnd() - 0.5) * 0.3, ct = Math.cos(tw), st = Math.sin(tw);
            var rdx = ddx * ct - ddz * st, rdz = ddx * st + ddz * ct;
            if (!runOk(cx1, cz1, rdx, rdz, len)) continue;
            if (out.some(function (o) { return o.kind === 'wall' && Math.hypot(o.x - cx1, o.z - cz1) < (o.len + len) / 2 + 2; })) continue;
            item('wall', cx1, cz1, { yaw: Math.atan2(rdx, rdz), len: len, seed: Math.floor(prnd() * 1e6) });
            runs++;
        }

        /* …and a timber shelter well behind the tee or out in the country,
           where a squall is sat out: one to a hole, where there is room.
           Not on shared ground, where behind one tee is another hole. */
        for (t = 0; t < 30 && !h.estate; t++) {
            var sa2 = Math.atan2(-uz, -ux) + (rnd() - 0.5) * 2.2, sr2 = 7 + rnd() * 6;
            x = tee.x + Math.cos(sa2) * sr2;
            z = tee.z + Math.sin(sa2) * sr2;
            var along2 = (x - tee.x) * ux + (z - tee.z) * uz;
            if (along2 > -3 && !P.outOfBounds(h, x, z)) continue;
            if (!discOf(x, z, 1.6, ['rough', 'fairway']) || nearWall(x, z, 1.8) || !clearOfDecor(x, z, 3)) continue;
            if (out.some(function (o) { return Math.hypot(o.x - x, o.z - z) < (o.kind === 'wall' ? o.len / 2 + 2 : 2.4); })) continue;
            var hg = P.surfaceTop(h, x, z);
            if (!hg || P.slopeAt(hg.pad, x, z) > 0.12) continue;
            item('shelter', x, z, { yaw: Math.atan2(cup.x - x, cup.z - z) });
            break;
        }
        return out;
    }

    /* Hand-sculpt a tour green (PLAN.md §0): big, and moving everywhere.

       The contours are bumps like any other ground's, written in the four
       shapes a green architect actually builds with — and the shapes are
       what makes one green differ from the next, so use more than one:

         knob(cx, cz, r, a)            a round rise (a < 0: a bowl, a hollow)
         spine(x0, z0, x1, z1, r, a)   a ridge along a line (a < 0: a swale)
         terrace(cx, cz, R, r, a)      a plateau of radius R standing `a` up,
                                       its flank `r` wide — put the middle off
                                       the green and the flank crossing it,
                                       and the green has a terrace and a step
         crown(cx, cz, r, a)           a broad, low knob: a turtleback
         backstop(cx, cz, R, r, a, a0, a1)  a curved bank along an arc of radius R
                                       round (cx, cz) from angle a0 to a1: the
                                       backstop of an amphitheatre

       `sculptGreen(pads, green, bumps)` hands the same bumps to the green
       *and* to every other pad they reach — ground and inlays alike, so a
       bunker beside a sculpted green moves with it — which is what keeps the
       green flush with its collar (tests.html, `worstInlay`). Lay the green,
       sculpt, and only then lay the bunkers round it, or a bunker laid
       before copies the ground's bumps without these. It also gives the
       green a finer mesh (`res`) and marks it `sculpted`, which the
       renderer lights with its relief exaggerated (render.js → RELIEF) —
       slopes of a tenth are less than one per cent of light under a high
       sun, and a green that moves and reads flat is no better than a flat
       one. The cup needs ground with no relief for CUP_FLAT round it
       (tests.html), so put the pin on a terrace top — raised, or sunk into
       a flat-floored bowl — or where every contour stands r + 1.25 clear.
       Measure every one with tools/green-check.mjs: peak slope ≤ 0.14,
       cup lie ≤ 0.075, the cup's flat pocket, seam ≤ 0.002.
       Reference holes: all six of Ashdown Park. */
    function knob(cx, cz, r, a) { return hill(cx, cz, r, a); }
    function crown(cx, cz, r, a) { return hill(cx, cz, r, a); }
    function spine(x0, z0, x1, z1, r, a) { return trough(x0, z0, x1, z1, r, a); }
    function terrace(cx, cz, R, r, a) { return mesa(cx, cz, R, r, a); }
    function backstop(cx, cz, R, r, a, a0, a1) { return channel(cx, cz, R, r, a, a0, a1); }
    // How far a bump reaches, as a box, whatever shape it is.
    function bumpBox(m) {
        if (m.line) {
            var L = m.line;
            return [Math.min(L[0], L[2]) - m.r, Math.min(L[1], L[3]) - m.r,
                    Math.max(L[0], L[2]) + m.r, Math.max(L[1], L[3]) + m.r];
        }
        if (m.brow) return [-Infinity, m.cz - Math.abs(m.brow[0]) - Math.abs(m.brow[3]) - m.r * 2, Infinity, Infinity];
        var R = (m.ring ? m.ring.R : 0) + m.r;
        return [m.cx - R, m.cz - R, m.cx + R, m.cz + R];
    }
    function sculptGreen(pads, green, bumps, host) {
        if (!green || !bumps || !bumps.length) return green;
        green.bumps = (green.bumps || []).concat(bumps);
        green.res = green.res || 0.32;
        green.sculpted = true;
        for (var i = 0; i < pads.length; i++) {
            var o = pads[i];
            // Ground on its own walls keeps its level rim, unless it is the
            // green's own `host` and every contour dies out inside it.
            if (o === green || (o.stands && o !== host) || o.oob) continue;
            for (var b = 0; b < bumps.length; b++) {
                /* With a margin: a mown edge wanders past the rectangle the
                   row was written as (`mow`), so a rough pad can own ground
                   a unit or two inside the fairway's box. */
                var bx = bumpBox(bumps[b]), M = 3;
                if (bx[2] >= o.x - M && bx[0] <= o.x + o.w + M &&
                    bx[3] >= o.z - M && bx[1] <= o.z + o.d + M) {
                    if (!o.bumps) o.bumps = [];
                    o.bumps.push(bumps[b]);
                }
            }
        }
        return green;
    }

    /* A tour green in one go: the disc, its wandering outline and its
       contours. `o` is { seed, wild, bays, bumps, host }. Lay the bunkers
       round it afterwards. */
    function tourGreen(pads, cx, cz, rx, rz, o) {
        var g = coast(inlay(pads, cx, cz, rx, grn, rz), o.wild === undefined ? 0.06 : o.wild, o.seed, o.bays);
        return sculptGreen(pads, g, o.bumps, o.host);
    }

    /* A green set on the slant and pinched at the waist, as the Road Hole's
       is at St Andrews: `ang` is the way its long axis points, `r` half its
       length and `b` how thin it is (the waist is 1 - 2b of the length).
       An oval cannot turn, but the outline's two-lobed wave can. `bays` as in
       `coast`, for the bunker the waist wraps round. */
    function slantGreen(pads, cx, cz, r, ang, b, o) {
        var g = coast(inlay(pads, cx, cz, r, grn), 0.02, o.seed, o.bays);
        g.wave.bite += b;
        g.wave.terms.push([2, b, Math.PI / 2 - 2 * ang]);
        g.rIn = Math.max(0.2, g.rIn - 2 * b * r);
        return sculptGreen(pads, g, o.bumps);
    }

    /* Bigger greens on the long game (the owner, v1.392.5: "greens are too
       small"). Every inlaid green is grown round its own middle, so the cup
       stays where the hole put it, by up to CONFIG.GREEN_GROW — but only as
       far as its ground lets it: the grown edge has to stay clear of every
       other inlay (a bunker, a tee), of water, trees and rocks, inside the
       stakes, and flush with the ground it is laid into. A green hemmed in on
       every side keeps its size; a green with room takes it. One rule rather
       than ninety hand edits, and the rows in each hole still say where the
       green is and how big it was drawn. */
    function growGreens(h) {
        var P = G3.physics, GROW = G3.CONFIG.GREEN_GROW || 1, STEP = 0.04, GAP = 0.35, FLUSH = 0.002, GRID = 0.3;
        if (GROW <= 1) return;
        var others = h.pads.filter(function (p) { return p.inlay && p.kind !== 'green' && !p.fairwayPaint; });
        var ground = h.pads.filter(function (p) { return !p.inlay; });
        var things = (h.extra || []).filter(function (w) { return w.kind === 'tree' || w.kind === 'rock'; });
        var props = (h.decor || []).filter(function (d) { return d.kind !== 'pin' && typeof d.x === 'number' && typeof d.z === 'number'; });
        var b = h.bounds, seen;
        function groundAt(x, z) {
            var best = -Infinity, j;
            for (j = 0; j < ground.length; j++) {
                if (P.padContains(ground[j], x, z)) best = Math.max(best, P.padHeight(ground[j], x, z));
            }
            return best;
        }
        function scaled(g, o, s) {
            var cx = o.x + o.w / 2, cz = o.z + o.d / 2;
            g.w = o.w * s; g.d = o.d * s; g.x = cx - g.w / 2; g.z = cz - g.d / 2;
            g.rx = o.rx * s; g.rz = o.rz * s; g.r = o.r * s; g.rIn = o.rIn * s;
        }
        function clear(g, o, s) {
            var cx = o.x + o.w / 2, cz = o.z + o.d / 2, x, z, j, t;
            // The rim first: it is where a grown green most often fails, and cheap.
            for (j = 0; j < 48; j++) {
                var ang = j / 48 * Math.PI * 2, rr = P.padRadius(g, ang);
                for (t = 0.9; t <= 1.0001; t += 0.1) {
                    x = cx + Math.cos(ang) * rr * t; z = cz + Math.sin(ang) * rr * t;
                    var u = groundAt(x, z);
                    if (u === -Infinity || Math.abs(P.padHeight(g, x, z) - u) > FLUSH) return false;
                }
            }
            /* Then the band from the drawn green out to GAP past the grown
               one: inside the drawn green the hole was already measured. */
            var room = { x: 0, z: 0, w: 0, d: 0, r: 0, rx: 0, rz: 0, rIn: 0, wave: g.wave };
            var core = { x: 0, z: 0, w: 0, d: 0, r: 0, rx: 0, rz: 0, rIn: 0, wave: g.wave };
            scaled(room, o, s + GAP / o.r);
            scaled(core, o, 0.97);
            // On a lattice fixed to the world, so each try reuses the ground it has read.
            for (x = Math.floor(room.x / GRID) * GRID; x <= room.x + room.w; x += GRID) {
                for (z = Math.floor(room.z / GRID) * GRID; z <= room.z + room.d; z += GRID) {
                    if (!P.padContains(room, x, z) || P.padContains(core, x, z)) continue;
                    for (j = 0; j < others.length; j++) if (P.padContains(others[j], x, z)) return false;
                    // A pond's box is not its water: its bed is ground, wet only under its level.
                    t = P.waterAt(h, x, z);
                    if (t && (!t.dip || typeof t.y !== 'number' || groundAt(x, z) < t.y + 0.15)) return false;
                    for (j = 0; j < things.length; j++) {
                        t = things[j];
                        if (x >= t.x - 0.3 && x <= t.x + t.w + 0.3 && z >= t.z - 0.3 && z <= t.z + t.d + 0.3) return false;
                    }
                    for (j = 0; j < props.length; j++) {
                        t = props[j];
                        if ((x - t.x) * (x - t.x) + (z - t.z) * (z - t.z) < 0.36) return false;
                    }
                    if (b && (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ)) return false;
                    if (!P.padContains(g, x, z)) continue;
                    var key = Math.round(x / GRID) + ',' + Math.round(z / GRID);
                    var under = seen[key] !== undefined ? seen[key] : (seen[key] = groundAt(x, z));
                    if (under === -Infinity || Math.abs(P.padHeight(g, x, z) - under) > FLUSH) return false;
                }
            }
            return true;
        }
        h.pads.forEach(function (g) {
            // Shared ground (`estate`) hands the same green to six holes: grow it once.
            if (g.kind !== 'green' || !g.inlay || !g.r || g.grown) return;
            g.grown = true;
            seen = {};
            var o = { x: g.x, z: g.z, w: g.w, d: g.d, r: g.r, rx: g.rx || g.w / 2, rz: g.rz || g.d / 2, rIn: g.rIn };
            /* The biggest size that fits, to a STEP: the full size first (most
               greens with room take it), then halving between what fits and
               what does not. */
            scaled(g, o, GROW);
            if (clear(g, o, GROW)) return;
            var lo = 1, hi = GROW, mid;
            while (hi - lo > STEP) {
                mid = (lo + hi) / 2;
                scaled(g, o, mid);
                if (clear(g, o, mid)) lo = mid; else hi = mid;
            }
            scaled(g, o, lo);
        });
    }

    function build(h) {
        var P = G3.physics, i;
        h.water = h.water || [];
        h.decor = (h.decor || []).slice();
        // The decks that float (raft): physics tilts them, render.js draws them tilted.
        var rafts = h.pads.filter(function (p) { return p.raft || p.ferry || p.saw || p.leaf; });
        if (rafts.length) h.rafts = rafts;
        h.river = h.pads.filter(function (p) { return p.river; })[0];
        h.sheet = h.pads.filter(function (p) { return p.sheet; })[0];
        h.board = rafts.filter(function (p) { return p.raft && p.raft.tilt; })[0];
        // …and the player stands over a labyrinth, near end first, for as long as the ball rolls.
        if (h.board && !h.stand) h.stand = { px: h.board.raft.cx, py: 14.5, pz: h.board.z - 6.5, tx: h.board.raft.cx, ty: 0, tz: h.board.raft.cz - 0.6 };
        rafts.forEach(function (p) { if (p.raft) p.raft.cup = P.padContains(p, h.cup.x, h.cup.z); });

        /* Bunkers, and — on a hole that asks for it — relief, before anything
           is derived from the ground.

           A drawn hole is laid flat. It used to be the other way round: every
           mini golf lane got `contour`'s gentle humps off a seed made from its
           name, and what that bought was light and shade across the grass at
           the price of a putt that wanders for no reason the hole can give. A
           mini golf lane is a carpet; the obstacles are the point, and a
           green that breaks is one more thing to read that nobody built. So
           undulation is something a hole says it wants, with `rolling: true`,
           and the reason is written beside the word — see the few that do.

           The long game is unaffected: every one of its holes is `open` and
           `shaped`, and gets its country from `shape`, `moor` and the
           hummocks below rather than from here. `shaped: true` on a drawn hole
           opts out for the same reason — it has a field of its own, and
           running this over the top of it would be two authors arguing about
           the same ground.

           Bunkers keep their dish whatever the hole says: `scoop` works inside
           one pad, has no opinion about the country round it, and a bunker
           without a floor reads as a patch of the wrong colour (see SCOOP). */
        if (!h.open && !h.shaped) {
            var seed = nameSeed(h.name);
            var keeps = [keep(h.tee.x, h.tee.z, TEE_FLAT), keep(h.cup.x, h.cup.z, CUP_FLAT)];
            /* And flat under the machinery, for a reason the tee and the cup
               only half share. A launch pad and a pipe mouth are laid *into*
               the floor as inlays, and an inlay wins a tie in `surfaceUnder`
               and loses outright to ground that has been lifted above it — so
               a single hump under a trampoline does not make it a lumpy
               trampoline, it makes it a trampoline the ball rolls straight
               over without ever touching. Machinery on rolling ground also
               simply looks wrong: a belt follows the floor it is bolted to and
               a hump is not a floor anybody bolts a belt to. */
            machineKeeps(h, keeps);
            scoop(h.pads, { seed: seed ^ 0x5bf03635 });
            if (h.rolling) contour(h.pads, {
                seed: seed,
                clear: keeps,
                // The long game is played over a lot more ground, so its humps
                // are longer and thinner: the same steepness spread over three
                // times the run, which is a fairway rather than a lawn.
                r: h.long ? 1.5 : 1.0,
                rMax: h.long ? 6 : 2.9,
                density: h.long ? 0.04 : 0.11,
                grad: h.long ? 0.07 : 0.075
            });
        }

        // Before the hummocks, which then keep off the grown edge.
        // Not on Home Turf: a real course is life size, its greens as surveyed.
        if (h.open && h.shaped && !h.portal && !(h.estate && h.estate.real)) growGreens(h);
        if (h.open && h.shaped && !h.calm) hummocks(h);
        // Shared ground has had its lips laid once already (`estate`).
        if (h.open && !h.portal && !h.estate && h.pads.some(function (p) { return p.kind === 'fairway'; })) lips(h);

        /* An open hole is not enclosed — that is what open means. There is no
           edge for `enclose` to find a rail for anyway: the ground runs past
           the fog in every direction, and what keeps the ball on the course is
           `fence`, a line you are only punished for stopping beyond. */
        if (!h.open) roundCorners(h);
        h.walls = (h.open ? [] : enclose(h.pads, h.gaps || [])).concat(h.extra || []);

        /* And whatever grows out of the ground is put on the ground. A tree or
           a rock authored without a `y` carries a `seat` — how far its base
           sinks below the surface it stands on — and this is the one place
           that number meets the height field. See `tree` for why it is worth
           doing here rather than in the hole: the alternative is every author
           keeping a copy of the ground in their head, and on a course with
           four units of climb on it that copy goes stale the first time a row
           is retilted. tests.html measures the result rather than trusting it. */
        for (i = 0; i < h.walls.length; i++) {
            var wl = h.walls[i];
            if (!wl.seat || wl._seatedOn === h.pads) continue;
            var seat = P.surfaceTop(h, wl.x + wl.w / 2, wl.z + wl.d / 2);
            if (!seat) continue;
            wl.base = seat.y - wl.seat;
            /* …and never so deep that the ground closes over it.

               The middle is the right place to seat a stone and the wrong
               place to *check* one. On a hump or a hillside the ground under a
               boulder's shoulders stands higher than the ground under its
               navel, and a low stone seated off its middle can end up entirely
               beneath a surface that rises across its own footprint — which is
               a solid thing the ball hits and the player cannot see, the one
               rule scenery is not allowed to break.

               So the footprint gets measured, and what gives is the stone's
               *height* rather than where it is standing. Lifting it instead
               was the first answer and it is the wrong one: clearing the
               uphill shoulder by raising the whole box opens the same gap
               again on the downhill side, which is a boulder hovering over the
               grass. Growing it keeps the base exactly where the ground put it
               and pushes the top out through the high side, which is what a
               half-buried stone on a hillside actually looks like. Flat ground
               measures the same everywhere and nothing happens at all, which
               is why the thirty-odd holes with trees on them are untouched. */
            var hi = seat.y, sx, sz, g;
            for (sx = 0; sx <= 4; sx++) {
                for (sz = 0; sz <= 4; sz++) {
                    g = P.surfaceTop(h, wl.x + wl.w * sx / 4, wl.z + wl.d * sz / 4);
                    if (g && g.y > hi) hi = g.y;
                }
            }
            if (wl.base + wl.h < hi + PROUD) wl.h = hi + PROUD - wl.base;
            wl._seatedOn = h.pads;
        }

        /* Is this the long game? A hole made of fairway and rough is one you
           walk down with a bag; a hole made entirely of green is a lane you
           putt along, whatever else is in the way. The difference matters to
           exactly one thing — whether arriving on a green should hand you the
           putter (game.syncLie) — and it is a property of the ground rather
           than of the course it happens to be filed under, so it is read off
           the pads rather than written on each hole by hand. */
        h.longGame = h.pads.some(function (p) {
            return p.kind === 'fairway' || p.kind === 'rough';
        });

        var t = P.surfaceTop(h, h.tee.x, h.tee.z);
        var c = P.surfaceTop(h, h.cup.x, h.cup.z);
        h.tee.y = t ? t.y : 0;
        h.cup.y = c ? c.y : 0;

        // The long game gets dressed once it is finished being built: what is
        // laid out depends on where the ground, the trees and the cup ended up.
        // Not on a hole that is not a place (Challenge mode's `bare`): a
        // boulder and a heron have no business in a grid world.
        if (h.open && !h.bare) h.dressing = dress(h);

        /* Bounds are what the camera frames and what the sun's shadow camera
           covers. On a fenced hole they are the ground, because the ground is
           the hole. On an open one the ground is most of a county and framing
           it would show the player a postage stamp in the middle of a field,
           so the boundary counts as the hole instead — grown by a little, so
           the stakes are inside the picture rather than on the edge of it. */
        var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, p;
        if (h.open && h.fence) {
            var rects = P.fenceRects(h), m = 3, q, f;
            for (q = 0; q < rects.length; q++) {
                f = rects[q];
                minX = Math.min(minX, f.x - m); maxX = Math.max(maxX, f.x + f.w + m);
                minZ = Math.min(minZ, f.z - m); maxZ = Math.max(maxZ, f.z + f.d + m);
            }
            h.bounds = { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ };
            return h;
        }
        for (i = 0; i < h.pads.length; i++) {
            p = h.pads[i];
            minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x + p.w);
            minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z + p.d);
        }
        h.bounds = { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ };
        return h;
    }

    /* ── mini golf, the first of four: Seaside Green ──────────────────────

       The first six holes anybody plays, rebuilt in v1.284.0 as the owner
       asked: classic mini golf, flat floors, and harder hole by hole. Every
       floor on this course is level. A tilt is a thing a player cannot see
       from the tee, and on the first course of the game the only things
       turning the ball should be things you can see: a rail, an angle, a
       door, the edge of the sea.

       It is built from the holes every seaside putting course has had since
       the 1930s, in the order a person meets them:

       1. **A straight lane with a block on the line** — the putt at the flag
          is stopped, so the first lesson is to go round something.
       2. **The dogleg** — one turn, with the corner cut off at forty-five
          degrees, so the shot is aimed at the corner rather than the flag.
       3. **The hairpin** — up one side of a divider, round a semicircular
          end and back down the other: a curved rail the ball can ride.
       4. **The lighthouse** — the windmill of a seaside course: a tower
          across the lane with one door through its foot, and a bank behind
          it that turns what comes out towards the pin.
       5. **The island green** — a railed footbridge out over the water, the
          island open on the side that faces you.
       6. **The jetty** — no rails at all: a plank out, a turn along the
          pier, a turn out again, two bollards at the corners, a round stage
          with no backboard and the sea on every side.

       **Every hole has two ways to play it**: a safe one that cannot go far
       wrong and costs a stroke, and a bold line that can drop for an ace —
       on the jetty, a par four, the bold line is a two. **The bag is the
       putter and the mallet** (CONFIG.MINI_BAG) on every hole: nothing on a
       classic seaside course is played through the air. Measured with the
       hole lab (v1.284.0, coarse): aces 1.18%, 0.67%, 0.26%, 0.14%, 0.32%
       and none, and on the island every miss is a stroke. */


    /* A lighthouse across the lane: a white stone base, `deep` through, with
       one door in it at `at` along the wall, and the striped tower standing
       on the base over the door. The base is an `aperture` like the mill's
       house; the tower is scenery the renderer stands on it (render.addTower,
       off `tower` on the first wall), well above anything the ball can reach,
       so the base is the whole of what plays. Nothing turns: this is the
       classic course's windmill, and on a classic course only the ball moves. */
    function lighthouse(x, z, w, opts) {
        var o = opts || {};
        var deep = o.deep === undefined ? 1.4 : o.deep;
        var at = o.at === undefined ? w / 2 : o.at;
        var h = o.h === undefined ? 1.1 : o.h;
        var out = aperture(x, z, w, deep, { gap: o.gap === undefined ? 1.2 : o.gap, at: at, h: h, kind: 'lighthouse' });
        out[0].tower = { x: x + at, z: z + deep / 2, top: -0.1 + h, r: Math.min(1.05, deep * 0.72) };
        return out;
    }

    // A pad with the corners it names rounded off (`pad.round`), for the
    // curved rails a classic course bends its lanes round.
    function rounded(p, round) { p.round = round; return p; }
    // …and all four of them: on a pad as wide as it is deep, a disc with a rail
    // round it; on a long one, a pill.
    function allRound(r) { return { sw: r, se: r, nw: r, ne: r }; }

    var JT = { x: 3, w: 2.2, pw: 4.6, pz: 3.8, len: 3.4, amp: 0.5, every: 5, down: 2, nw: 3.4, nd: 2.8, gap: 1.75, sw: 5.8, sd: 7, cz: 3.6, kx: 1.15, kw: 0.9, flank: 2, dish: 0.4 };
    JT.near = JT.pz + JT.len; JT.far = JT.near + JT.nd + JT.gap;     // where the near stage and the far one begin
    // Sea Legs' bend: the big round corner, and the pin round it (seaside 1).
    var LEGS = { z: 7.4, w: 4.4, r: 4.3, arm: 4.4, tx: 1.1, cx: 6.4, cz: 10.4 };
    // The Whale: where she lies, the ridge and groove of her back, the quay round her and the pin (seaside 2).
    var WHALE = { x: 3.3, z: 3.0, yaw: 0.64, len: 8.2, w: 2.5, hump: 0.75, r: 1.5, groove: 0.2, dip: 0.3, s0: 3.4, s1: 5.6, tx: 2.1, z0: 1.2, z1: 9, d: 4.4, x1: 12.8, cx: 9.7, cz: 11.6 };

    // The Lighthouse (seaside 4): the deck, the tower (middle, radius, door, lantern height), the slide round it and the pin.
    var LAMP = { w: 7.4, d: 14.6, x: 3.3, z: 6.6, r: 1.25, door: 0.5, high: 5.2, pace: 8.6, lo: 0.82, hi: 1.2, mid: 0.5, R: 1.85, turns: 1.5, drop: 1.0, cz: 12.4, foot: 10.3 };
    LAMP.slide = function () {
        var L = LAMP, out = [], n = Math.round(L.turns * 8), i, a, m;
        // Down round the tower from the back of the lantern room, the last of it straight on to the green.
        for (i = 0; i <= n; i++) {
            a = (i - n) * Math.PI / 4;
            m = -(L.high - L.drop) / (L.turns * 2 * Math.PI * L.R);
            out.push({ p: [L.x + Math.cos(a) * L.R, L.high + (L.drop - L.high) * i / n, L.z + Math.sin(a) * L.R], d: [-Math.sin(a), m, Math.cos(a)] });
        }
        out.push({ p: [L.x + L.R, 0.02, L.foot], d: [0, -0.02, 1] });
        return coaster(out, { w: 0.6 });
    };

    var seaside = function () { return [
        build({
            /* The opener: one big round corner. The deck turns left, and the
               outside of the turn is a smooth rail the ball can ride, so the
               putt is away from the flag and the curve brings it back. That
               is the course in one hole: the rail is a friend.

               The ace is the ride at the right weight. The safe two is up
               into the corner and across.

               to v1.539 it was a straight lane with a plain block on the
               line, there only so that a putt at the flag could not drop (the
               owner: "a simple square box just to make it 'harder' by some
               scoring function"). */
            name: 'Sea Legs', par: 3,
            blurb: 'The deck turns left. Putt up into the big round corner and let the rail carry the ball round to the flag.',
            pads: [
                pad(0, 0, LEGS.w, LEGS.z),
                rounded(pad(0, LEGS.z, LEGS.w, LEGS.w), { nw: LEGS.r }),
                rounded(pad(LEGS.w, LEGS.z, LEGS.arm, LEGS.w), { ne: 2, se: 2 })
            ],
            tee: { x: LEGS.tx, z: 1.4 }, cup: { x: LEGS.cx, z: LEGS.cz },
            decor: [
                sign(-0.9, 0.4, { yaw: 0.6 }),
                buoy(-3.2, 6.8),
                boat(-3.6, 2.8, { yaw: 0.8 }),
                piling(6.2, 5.6),
                boat(9.4, 3.6, { yaw: -0.4 })
            ]
        }),
        build((function () {
            /* The whale. An L of quay round a corner of the harbour, and a
               whale asleep across it. She is ground: her back climbs from the
               tail, runs level along a shallow groove and comes down to the
               nose on the far quay, on the line from the tee to the pin. So
               the putt is over the whale, straight, and at the weight that
               gets up her and still stops in the hollow round the pin. Off
               the groove it slides down her flank into the harbour. The safe
               two is the walk round.

               Until v1.563.0 she was flat, dived every few seconds and lay
               off the line (3/10: "I thought that you could roll the ball"
               over "the whale?"). In code she is still a crust with a pad of
               its own (physics, "lava, and the crust"), one that never melts.

               The Bend stood here to v1.530.2 (the owner, 5, no note): the
               same L with a 45° bank across the corner, holed 11 rounds in
               20 by the bot with hands, and the sixth bank of that kind on
               the mini courses. */
            var W = WHALE, a = W.yaw;
            var back = road({ x: W.x, z: W.z, dir: a, w: W.w, kind: 'crust' }, [['line', W.len]]);
            // Only between the quays: her ends run on under both.
            back.w += back.x - 3.8; back.x = 3.8;
            back.d = W.z1 - back.z;
            // Her back: up from the tail, along the crown, and down to the nose. The groove keeps a true putt on it.
            var sx = Math.sin(a), cz = Math.cos(a);
            var ridge = function (r, h) { return trough(W.x + sx * W.s0, W.z + cz * W.s0, W.x + sx * W.s1, W.z + cz * W.s1, r, h); };
            back.bumps = [ridge(W.r, W.hump + W.groove), ridge(0.7, -W.groove)];
            back.res = 0.2;
            var sea = rect(3.8, W.z0, W.x1 - 3.8, W.z1 - W.z0, 0.003);
            sea.tide = true;
            sea.low = -0.55;
            var up = crust(0, 0, 0, 0, 8, 8, 0);     // always up
            up.pad = back;
            up.whale = { x: W.x, z: W.z, yaw: a, w: W.w, len: W.len, pad: back };
            return {
                name: 'The Whale', par: 3,
                blurb: 'Putt up over the whale\u2019s back and down to the pin. Straight and steady, or she tips you into the harbour. Or walk round.',
                pads: [
                    rounded(pad(0, 0, 3.8, W.z1 + W.d), { nw: 2.4 }),
                    // A hollow round the pin, for the putt that comes off her nose at the right pace.
                    (function () { var q = rounded(pad(3.8, W.z1, W.x1 - 3.8, W.d), { ne: 1.4 }); q.bumps = [mesa(W.cx, W.cz, 1.26, 0.7, -W.dip)]; return q; })(),
                    back
                ],
                water: [sea],
                gaps: [rect(3.4, W.z0 + 0.2, W.x1 - 3.4, W.z1 - W.z0 + 0.3)],
                crusts: [up],
                tee: { x: W.tx, z: 1.4 }, cup: { x: W.cx, z: W.cz },
                decor: [
                    buoy(9.4, 3.2, -0.55, { variant: 1 }),
                    piling(-1.6, 4.5),
                    boat(-3.2, 2.4, { yaw: 0.6 }),
                    piling(W.x1 + 0.5, W.z1 - 0.8, -0.55),
                    sailboat(13.5, 2.0, { yaw: -1.2 })
                ]
            };
        })()),
        build({
            /* The hairpin: up one side of a long divider, round a
               semicircular end, and back down the other side to a pin
               beside the tee. The end is one curved rail, so a ball struck
               up the left side runs round it and comes back on its own —
               the round-the-bend hole every seaside course has, played flat.

               The pin is straight across the divider from the tee, so the
               putt at the flag hits the divider. The safe way is up and round
               with a putt short of the curve, and a putt down; the ace is the
               whole thing in one, a mallet up the left rail with enough on it
               to ride the curve and run back down to the pin. Too much and it
               runs past and comes back off the end rail; too little and it
               dies on the bend. */
            name: 'The Hairpin', par: 3,
            blurb: 'Up, round the curve and back down. Ride the bend for the ace.',
            pads: [rounded(pad(0, 0, 6, 8.6), { nw: 3, ne: 3, sw: 1.4, se: 1.4 })],
            extra: [wall(2.85, -0.1, 0.3, 5.5, 0.55, { base: -0.1 })],
            tee: { x: 1.4, z: 0.9 }, cup: { x: 4.5, z: 5.0 },
            decor: [
                sailboat(-3.5, 8.5, { yaw: 0.5 }),
                piling(7.6, 2.4),
                buoy(8.2, 6.4),
                boat(-3.0, 2.4, { yaw: -0.4 }),
                buoy(5.0, 11.4, { variant: 1 })
            ]
        }),
        build({
            /* A lighthouse that is a high striker, the fairground's test of
               strength (`hole.striker`, physics.js). The door is at the foot
               of it, straight ahead, and the harder the ball goes in the
               higher it climbs. Just the right weight and it gets to the
               lantern room: the lamp comes on, and the ball goes down the
               slide round the tower to the pin. Too soft and it falls back;
               too hard and it is out through the roof and in the sea. The
               gold band on the tower is the weight that wins.

               The sure way is past it on the right and back across.

               Until v1.599.0 it was a tower with a door through its foot and
               a curve behind it (the owner, 3/10: "Aesthetics of this one is
               off. But concept in right mind, but need improvements in
               execution"). */
            name: 'The Lighthouse', par: 3,
            blurb: 'Putt in at the door. The harder you hit, the higher the ball climbs. Reach the lamp and it slides down to the flag. Too hard and it is out through the roof.',
            pads: [rounded(pad(0, 0, LAMP.w, LAMP.d), { sw: 1.7, se: 1.7, ne: 2.4, nw: 2.4 })],
            extra: arc(LAMP.x, LAMP.z, LAMP.r, -Math.PI / 2 + 0.44, 1.5 * Math.PI - 0.44, { t: 0.24, h: 2, kind: 'unseen' }).concat([
                wall(LAMP.x + LAMP.r - 0.05, LAMP.z - 0.15, LAMP.w - LAMP.x - LAMP.r + 0.05, 0.3, 0.55, { base: -0.1 })
            ]),
            striker: { x: LAMP.x, z: LAMP.z - LAMP.r + 0.12, half: LAMP.door, in: 0.32, high: LAMP.high, pace: LAMP.pace, lo: LAMP.lo, hi: LAMP.hi, mid: LAMP.mid,
                deep: 2 * LAMP.r + 0.2, over: -5.5, let: 3.2, path: LAMP.slide(), tx: LAMP.x, tz: LAMP.z, r: LAMP.r },
            stand: { px: LAMP.x + 2.6, py: 6.6, pz: -7.5, tx: LAMP.x + 0.5, ty: 2.5, tz: 8 },
            tee: { x: LAMP.x, z: 1.4 }, cup: { x: LAMP.x + LAMP.R, z: LAMP.cz },
            decor: [
                piling(-1.2, 4.0),
                piling(8.6, 9.0),
                buoy(9.5, 2.6),
                buoy(-3.2, 12.0),
                boat(-4.5, 2.6, { yaw: 0.8 })
            ]
        }),
        build({
            /* Island Green was here until v1.565.0: a footbridge, and a board
               at the end of it to turn the ball to the pin (the owner, 6: "hard
               to get the angle right"). The harbour stayed. The tee is up on
               the quay now and the pin down on the pontoon, and the way down is
               the quay's own lift: a deck hung from a gantry, which goes down
               under the ball and leans it off at the bottom (`hoist`).

               Where the ball lies on the deck is how far it runs when it is
               let off, so the shot is a weight, and the line has to be the
               flag's. Off a side or over the front before the deck is down,
               and it is in the sea or on the pontoon the hard way. The owner
               on The Raft, 10: "Very innovative. More stuff like this." */
            name: 'The Quay Lift', par: 3,
            blurb: 'Stop the ball on the lift. It takes the ball down and tips it out towards the flag. The further back it lies, the further it runs.',
            pads: [
                pad(QUAY.x, 0, QUAY.w, QUAY.d, QUAY.h),
                hoist(QUAY.lx, QUAY.d, QUAY.lw, QUAY.ld, QUAY.h, { drop: QUAY.h - 0.02, time: 1.9, wait: 0.35, lean: QUAY.lean, last: 12 }),
                rounded(pad(QUAY.px, QUAY.d + QUAY.ld + 0.1, QUAY.pw, QUAY.pd), { nw: 2.2, ne: 2.2 })
            ],
            // The bar across the far edge stays up with the quay: the ball goes out under it.
            extra: [wall(QUAY.lx, QUAY.d + QUAY.ld - 0.14, QUAY.lw, 0.24, 0.5, { base: QUAY.h + 0.02, kind: 'unseen' })],
            water: [rect(-9, QUAY.d + 0.1, 26, 15, -0.7)],
            gaps: [rect(QUAY.lx, QUAY.d - 0.3, QUAY.lw, QUAY.ld + 0.9), rect(QUAY.px + 0.4, QUAY.d + QUAY.ld + QUAY.pd - 0.3, QUAY.pw - 0.8, 0.9)],
            tee: { x: QUAY.tx, z: 1.3 }, cup: { x: QUAY.cx, z: QUAY.cz },
            decor: [
                piling(QUAY.px - 0.2, 10.4, -0.55),
                piling(QUAY.px + QUAY.pw + 0.2, 12.4, -0.55),
                buoy(-3.4, 8.4, -0.55, { variant: 1 }),
                boat(-4.6, 12.0, { yaw: 0.7 }),
                sailboat(12.0, 13.0, { yaw: -0.8 })
            ]
        }),
        build({
            /* A drawbridge, and the last hole of the first course: nothing
               past the pier has a rail, and the sea is all round. The leaf
               goes up and down on its own clock (`drawbridge`). Flat, it is
               the way over to the near stage, and from there a plank leads
               on along the side to the one with the pin. On its way up it is
               a ramp, and a firm putt up the middle of it flies over the near
               stage and the water behind to land by the pin.

               So there are two holes in it: wait for the bridge, two or three
               careful putts; or choose the moment. The far stage has no
               backboard (the owner, v1.284.0: "no back board if you put too
               hard"), and off the middle of the leaf is in the water.

               Until v1.599.0 it was three planks with a bollard across each
               turn (the owner, 5/10: "Cool design but wrong in execution. If
               you hit the middle of the 45 degree you should clear the map by
               ease. But if you miss by bad swing (off center) then you should
               fall in water"). */
            name: 'The Jetty', par: 4,
            blurb: 'The drawbridge goes up and down. Roll over it while it lies flat, or hit it on the way up and fly to the flag.',
            pads: [
                rounded(pad(JT.x - JT.pw / 2, 0, JT.pw, JT.pz), { sw: 1.2, se: 1.2 }),
                drawbridge(JT.x - JT.w / 2, JT.pz, JT.w, JT.len, 0, { amp: JT.amp, every: JT.every, down: JT.down }),
                pad(JT.x - JT.nw / 2, JT.near, JT.nw, JT.nd),
                pad(JT.x + JT.kx - JT.kw / 2, JT.near + JT.nd, JT.kw, JT.gap, 0, 'wood'),
                (function () {
                    var p = rounded(pad(JT.x - JT.sw / 2, JT.far, JT.sw, JT.sd), { nw: 2.8, ne: 2.8, sw: 1.0, se: 1.0 });
                    p.bumps = [mesa(JT.x, JT.far + JT.cz, 1.3, JT.flank, -JT.dish)];
                    return p;
                })()
            ],
            water: [rect(JT.x - 7, JT.pz, 14, JT.far + JT.sd + 4 - JT.pz, -0.7)],
            gaps: [shore(rect(JT.x - 7, JT.pz, 14, JT.far + JT.sd + 4 - JT.pz), 0.6)],
            tee: { x: JT.x, z: 1.3 }, cup: { x: JT.x, z: JT.far + JT.cz },
            decor: [
                piling(0.9, 7.6, -0.7),
                piling(5.1, 7.6, -0.7),
                piling(0.9, 9.4, -0.7),
                piling(5.1, 9.4, -0.7),
                buoy(-1.6, 12.0, -0.7),
                buoy(8.4, 10.4, -0.7, { variant: 1 }),
                boat(8.6, 5.4, -0.7, { yaw: -0.6 })
            ]
        })
    ]; };

    /* ── mini golf, the second of four: Half Moon Park ────────────────────

       One classic hole, six ways (the owner, v1.324.0): "a half circle in
       the top at an incline so you have to gauge the power of your stroke so
       that the ball falls off the half circle to fall down in a hole. And the
       hole is protected so you can't go straight."

       So every hole here has a **half moon**: a ramp of felt rising away
       from the cup, its far end a semicircle with a kerb round it. The cup
       is at its foot behind a crescent of brick that closes every line from
       the tee. A ball sent up beside the brick climbs, meets the curve, rides
       round it — and when it has lost enough pace, falls off it and rolls
       back down the slope. The weight is where it falls off: too soft and it
       comes straight back down the side it went up, right and it drops off
       the top of the curve on to the cup, too firm and it rides the whole
       way round and comes down the far side (or, on the last hole, over the
       top into the pond).

       This is the one classic course with a slope on the floor, and it is
       the owner's design, not a tilt: the ramp is a thing you see from the
       tee. Its kerbs climb with it (`kerbs: 'follow'`, render.addWall), its
       concrete face grows under it, and a painted line marks where it starts
       (render.addMoonLine). Nothing on the course moves but the ball.

       The card climbs:

       1. **The Half-Pipe** — no moon at all: a skatepark's pipe with the
          pin on the platform across it (until v1.599.0 Half Moon, the shot plain).
       2. **The Bay** — the moon is a bay off the side of the lane, split
          by a divider into a way in and a way out, and the pond past the
          cup for the ball that comes round too fast.
       3. **The Bowl** — the half circle is a bowl round the cup itself, and
          the horseshoe opens only up the slope.
       4. **The Gateway** — there and back: the cup is beside the tee behind
          a wall, and the way to it is up one side, round the moon and home
          through the gate, with a pond behind the cup.
       5. **The Bowling Green** — no moon: bowls round the pin to knock away
          (until v1.556.0 The Terrace, the cup up on a terrace, and two ways
          up round a flowerbed, a steep flight that rolls a short ball all the
          way back and a long ramp that holds it where it stops.
       6. **Over the Top** — no kerb round the top of a tall moon, and
          the park's boating lake beyond it. Too firm is a stroke.

       Measured with the hole lab's full sweep while it was drawn: aces 0.65%,
       0.80%, 0.48%, about 0.2%, 0.24% and 0.26% of the mallet's lines and weights
       — an opener's share down to a skill hole's; the last was a closer's
       0.09% until it was eased (v1.365.0), and the lake behind it is what
       makes it the hardest to score on — and on every one the putt at the
       flag hits the brick. The bag is the putter and the mallet
       (CONFIG.MINI_BAG); the moons ask for the mallet at two thirds to most
       of a swing, and the putter is for what comes back. */

    /* A half moon: a pad of felt rising `rise` from its foot to its far end,
       which is a semicircle (`pad.round` on both far corners, half its width
       each). `dir` is the way it climbs: 'n' to +z, 's' to −z, 'e' to +x and
       'w' to −x. Its kerbs follow the slope and its foot is painted. */
    function moon(x, z, w, d, rise, dir) {
        var p;
        if (dir === 'n') { p = pad(x, z, w, d, 0, 'green', 0, rise / d); p.round = { nw: w / 2, ne: w / 2 }; }
        else if (dir === 's') { p = pad(x, z, w, d, rise, 'green', 0, -rise / d); p.round = { sw: w / 2, se: w / 2 }; }
        else if (dir === 'w') { p = pad(x, z, w, d, rise, 'green', -rise / w, 0); p.round = { sw: d / 2, nw: d / 2 }; }
        else { p = pad(x, z, w, d, 0, 'green', rise / w, 0); p.round = { se: d / 2, ne: d / 2 }; }
        p.kerbs = 'follow';
        p.moon = dir;
        return p;
    }

    /* The guard: an arc of brick round the cup at radius `r`, open towards
       `open` (an atan2 angle — the way the ball comes down off the moon) over
       `gap` radians, and closed everywhere else. A crescent is the back half
       and a little more (gap π − 0.3); a horseshoe wraps further. */
    function guard(cx, cz, open, gap, r) {
        return arc(cx, cz, r || 1.0, open + gap / 2, open + 2 * Math.PI - gap / 2,
            { t: 0.3, h: 0.55, drawn: 'mill' });
    }
    var CRESCENT = Math.PI - 0.3;

    // The lane the plain holes share: 5.4 across, the moon 3.6 deep rising
    // 0.8, and the cup 1.7 short of where the moon starts. (With the cup at
    // 1.3 and a rise of 0.9 the first hole gave away 1.7% of the sweep.)
    var MOON = { w: 5.4, flat: 6.4, deep: 3.6, rise: 0.8, back: 1.7 };

    /* The Half-Pipe (Half Moon Park 1), in numbers: the pipe `w` across, `d` long and `h` deep; the
       platform it is dropped into from on the right (tee), and the one across it with the pin. */
    var HALF = { w: 7.6, d: 15.5, h: 1.9, tw: 3.2, td: 4.2, tx: -1.5, tz: 2.2, gz: 6.6, gw: 4.6, gd: 6.4, cx: 9.7, cz: 10.4 };

    /* The Bay, in numbers. The lane runs north from the tee; the bay opens
       off the top of its east side, its moon climbing east, split down the
       middle by a low brick divider into a lower channel (the way in) and an
       upper one (the way out). The cup sits at the mouth of the upper channel
       under the lane's top rail, and the pond is past it on the west. */
    var FERRY = { y: 0.25, line: 3.6, w: 2.2, lane: 3.2, d: 2.4, run: 6.4, period: 9, dwell: 0.22, fall: 0.1, gz: 9.0, gw: 4.6, gd: 3.8, gy: -0.15, gs: -0.05, cx: 4.8, cz: 10.9 };
    var FERRY_BOAT = ferry(0, FERRY.lane, FERRY.w, FERRY.d, FERRY);

    /* The Bowling Green, in numbers: the green, the pin and the head round it,
       `n` bowls on a ring of radius `R`, `step` apart by angle and with the
       middle one (weight `soft`) on the line from the tee, and two strays. */
    var RINK = { w: 7, d: 16.5, tx: 3.5, cx: 3.5, cz: 11.2, R: 1.5, step: 0.62, n: 5, soft: 0.4 };
    RINK.head = function () {
        var out = [], k, a, paint = [0x7c2f2a, 0x1d1b1a, 0xe9dfc6, 0x1d1b1a, 0x7c2f2a];
        for (k = 0; k < RINK.n; k++) {
            a = Math.atan2(RINK.tx - RINK.cx, 1.0 - RINK.cz) + (k - (RINK.n - 1) / 2) * RINK.step;
            out.push(bowl(RINK.cx + Math.sin(a) * RINK.R, RINK.cz + Math.cos(a) * RINK.R, paint[k],
                { m: k === (RINK.n - 1) / 2 ? RINK.soft : 1.6, yaw: a * 2 }));
        }
        out.push(bowl(1.3, 6.6, 0x7c2f2a, { yaw: 0.4 }), bowl(5.9, 8.2, 0x1d1b1a, { yaw: 2 }));
        return out;
    };
    // The Mole Hole (Half Moon Park 4): two lawns with a pond between, and the hills.
    var MOLE = { w: 7, a: 6.4, gap: 2.6, b: 7.4, tx: 3.5, cx: 4.9, cz: 13.5, ex: 1.5, ez: 11.4, hx: 2.2, hz: 5.0, every: 1.2, r: 0.42 };
    function burrow(x, z, yaw, r) {
        return pipe(x, z, x + Math.sin(yaw) * 0.95, z + Math.cos(yaw) * 0.95, yaw, r);
    }
    function stairs(x, z, w, d, rise) {
        var p = pad(x, z, w, d, 0, 'green', 0, rise / d);
        p.kerbs = 'follow';
        p.moon = 'n';                         // the painted line across its foot
        return p;
    }

    var RAFT = { lawn: 3.4, lx: 3.9, lw: 3.8, px: 4.7, pw: 2.2, cx: 4.5, cz: 8.4, R: 3.2, tx: 5.8, ux: 4.1, uz: 8.8, in0: -0.9, in1: -1.55, out0: 1.0, out1: 1.9, amp: 0.3, period: 3.6, last: 7 };
    // The float round the raft, but for where the plank meets it and for the far side.
    var RAFT_RIM = [[RAFT.in0, RAFT.out0], [RAFT.out1, RAFT.in1 + 2 * Math.PI]];
    var halfmoon = function () { return [
        build({
            /* A half-pipe, as in a skatepark. The ball is dropped in off one
               platform, runs down into the pipe and up the other side, and
               the pin is on the platform up there. Too soft and it swings
               back down and weaves along the pipe until it lies on the floor
               of it, from where the way up is a putt of its own. The sides bend every line that
               crosses them, so the putt is not at the flag. The pipe is planks
               and the platforms are grass: quick across, and it holds up there.

               To v1.598 it was Half Moon, a cup in a brick horseshoe on a
               ramp (the owner, 3/10: "the total course has too many similar
               styled holes … The hole should be on the incline"). */
            name: 'The Half-Pipe', par: 3,
            blurb: 'Drop in, ride up the other side and roll out on to the platform with the flag. Too soft and you swing back down into the pipe.',
            pads: [
                (function () {
                    var p = pad(0, 0, HALF.w, HALF.d, HALF.h, 'wood');
                    p.bumps = [trough(HALF.w / 2, -9, HALF.w / 2, HALF.d + 9, HALF.w / 2, -HALF.h)];
                    p.kerbs = 'follow';
                    return p;
                })(),
                rounded(pad(-HALF.tw, 0, HALF.tw, HALF.td, HALF.h), { sw: 1, nw: 1 }),
                rounded(pad(HALF.w, HALF.gz, HALF.gw, HALF.gd, HALF.h), { se: 1.6, ne: 1.6 })
            ],
            skate: { w: HALF.w, d: HALF.d, y: HALF.h, lips: [[0, 0, HALF.td], [HALF.w, HALF.gz, HALF.gz + HALF.gd]], moon: { x: HALF.w / 2, z: 9.2, r: 2.5 }, board: { x: -1.7, z: 6.1, yaw: 0.5 } },
            tee: { x: HALF.tx, z: HALF.tz }, cup: { x: HALF.cx, z: HALF.cz },
            decor: [
                bench(-2.8, 9.0, { yaw: Math.PI / 2 }),
                bin(-2.6, 11.2),
                sign(11.0, 2.4, { yaw: 0.5 })
            ]
        }),
        build({
            /* The Bay was here until v1.552.0: a lane, a moon and a brick like
               most of the park. This is the course's boat trip. The boat lies
               two seconds at the quay, crosses, lies two seconds at the green
               and comes back, nine seconds in all (`ferry`). The ball rolls
               on, down to the left rail, and rides along it until the rail
               stops at the green.

               So the shot is a weight and a moment. Where the ball lies on
               the deck is where along the green it gets off, still moving
               with the boat, so the white line that wins is the one just
               aboard. Further on and it gets off past the cup, with a putt
               left; too hard and it comes back off the bow; no boat, and it
               is in the lake. The bot with hands 1.6. */
            name: 'The Ferry', par: 3,
            blurb: 'Roll on to the ferry while it lies at the quay. Stop the ball on the white line, just aboard, and the boat takes it over and lets it off at the flag.',
            pads: [
                rounded(pad(0, 0, FERRY.w, FERRY.lane, FERRY.y), { sw: 0.7, se: 0.7 }),
                FERRY_BOAT,
                pad(FERRY.w, FERRY.gz, FERRY.gw, FERRY.gd, FERRY.gy, 'green', FERRY.gs, 0)
            ],
            extra: [
                ferryBow(FERRY_BOAT),
                wall(-0.3, FERRY.lane, 0.3, FERRY.run + FERRY.d + 0.4, 1.05, { base: -0.5 }),
                wall(FERRY.w, FERRY.lane, 0.3, FERRY.gz - FERRY.lane, 1.05, { base: -0.5 }),
                wall(-0.3, FERRY.lane + FERRY.run + FERRY.d + 0.1, FERRY.w + 0.3, 0.3, 1.05, { base: -0.5 })
            ],
            water: [rect(-7, FERRY.lane + 0.4, 20, 14.5, -0.6)],
            gaps: [rect(-0.5, FERRY.lane - 0.1, FERRY.w + 1, FERRY.run + FERRY.d + 1)],
            tee: { x: FERRY.w / 2, z: 0.9 }, cup: { x: FERRY.cx, z: FERRY.cz },
            decor: [
                bench(-1.6, 1.6, { yaw: Math.PI / 2 }),
                bin(FERRY.w + 1.2, 0.6),
                sign(FERRY.w + 1.2, 2.0, { yaw: -0.6 })
            ]
        }),
        build({
            /* The Bowl was here until v1.552.0. The boating lake again, and a
               raft on it that is truly afloat (`raft`): it goes down on the
               side the ball comes on by, and rocks. The float's end stands in
               the straight putt, so there are two ways in: hard past it off
               the ring, or softly on by the plank and let the raft do it, down
               one way and back the other, across the cup. The far side has no
               float, for a ball sent at it flat out. A still raft here was a
               worse hole for the bot than a rocking one: the rocking is help
               as well as trouble. The bot with hands 1.9. */
            name: 'The Raft', par: 3,
            blurb: 'The cup is out on a raft, and it rocks when your ball rolls on. Off to one side it throws the ball about; near the middle it rolls it home.',
            pads: [
                rounded(pad(RAFT.lx, 0, RAFT.lw, RAFT.lawn), { sw: 1.3, se: 1.3, nw: 0.8, ne: 0.8 }),
                pad(RAFT.px, RAFT.lawn, RAFT.pw, RAFT.cz - RAFT.R + 0.7 - RAFT.lawn, -0.015, 'wood'),   // under the raft's edge
                raft(RAFT.cx, RAFT.cz, RAFT.R, 0, { amp: RAFT.amp, period: RAFT.period, last: RAFT.last, rim: RAFT_RIM })
            ],
            extra: raftRim(RAFT.cx, RAFT.cz, RAFT.R, RAFT_RIM),
            water: [rect(-8, RAFT.lawn + 0.6, 25, 14, -0.6)],
            gaps: [rect(-1, RAFT.lawn + 0.15, 11, 12)],
            tee: { x: RAFT.tx, z: 1.0 }, cup: { x: RAFT.ux, z: RAFT.uz },
            decor: [
                bench(-1.6, 1.4, { yaw: Math.PI / 2 }),
                bin(10.4, 0.8),
                sign(-1.0, -0.6, { yaw: 0.5 })
            ]
        }),
        build({
            /* A mole has dug up the lawn, and the holes are all one burrow: a
               ball that goes down any of them comes up at the hill the mole
               is looking out of (physics.js, "molehills"). There is a pond
               between the tee and the flag and no bridge, so that is the way
               over, and the question is when. He goes round the hills in
               turn. At the one by the flag he faces it, and the ball comes
               out at the pace it went in, so the right moment is an ace if
               the weight is right too. The other two over the water leave a
               putt, or another go down; the fourth is the hole it went down,
               and he sends it back to the tee.

               The Gateway was here until v1.561.0: a wall beside the tee, out
               and round a half moon and home through a gate (3/10, "Too
               similar to first hole"). */
            name: 'The Mole Hole', par: 3,
            blurb: 'No way over the pond but down. Your ball comes up wherever the mole is looking out, so wait until he is by the flag.',
            pads: [
                rounded(pad(0, 0, MOLE.w, MOLE.a), { sw: 1.4, se: 1.4 }),
                rounded(pad(0, MOLE.a + MOLE.gap, MOLE.w, MOLE.b), { nw: MOLE.w / 2 - 0.01, ne: MOLE.w / 2 - 0.01 })
            ],
            water: [rect(-3, MOLE.a, MOLE.w + 6, MOLE.gap, -0.6)],
            gaps: [shore(rect(0.2, MOLE.a - 0.3, MOLE.w - 0.4, 0.6), 0.4), shore(rect(0.2, MOLE.a + MOLE.gap - 0.3, MOLE.w - 0.4, 0.6), 0.4)],
            warps: [
                burrow(5.9, 10.6, -1.5, MOLE.r),
                burrow(MOLE.ex, MOLE.ez, Math.atan2(MOLE.cx - MOLE.ex, MOLE.cz - MOLE.ez), MOLE.r),
                burrow(3.6, 10.2, -0.5, MOLE.r),
                burrow(MOLE.hx, MOLE.hz, Math.atan2(MOLE.tx - MOLE.hx, 1 - MOLE.hz), MOLE.r)
            ],
            mole: { every: MOLE.every },
            tee: { x: MOLE.tx, z: 1.0 }, cup: { x: MOLE.cx, z: MOLE.cz },
            decor: [
                bench(-1.6, 3.4, { yaw: Math.PI / 2 }),
                bin(MOLE.w + 1.6, 3.0),
                sign(-1.2, 0.2, { yaw: 0.6 })
            ]
        }),
        build({
            /* A bowling green, which every park has, and the first hole with
               balls on it that are not the player's (physics.js, "loose
               balls"). The Terrace was here until v1.556.0: a flowerbed with
               a steep way and a long way round it.

               The end of somebody's game: the cup is where the jack would be,
               and their bowls lie round the front of it closer together than
               a ball is wide. So a putt at the flag has to hit them, and how
               is the hole. Hard and full scatters them and leaves the way
               open for the next one. The middle bowl is the light one, and
               knocked clean out past the cup it takes the ball in after it.
               The head is open behind, for a ball that comes back off the
               round end of the green. */
            name: 'The Bowling Green', par: 3,
            blurb: 'Somebody left their bowls round the pin. The white one is the light one: hit it hard and follow it through. Or knock the rest aside first.',
            pads: [
                rounded(pad(0, 0, RINK.w, RINK.d), { sw: 1.2, se: 1.2, nw: RINK.w / 2 - 0.01, ne: RINK.w / 2 - 0.01 })
            ],
            loose: RINK.head(),
            tee: { x: RINK.tx, z: 1.0 }, cup: { x: RINK.cx, z: RINK.cz },
            decor: [
                bench(-1.6, 3.0, { yaw: Math.PI / 2 }),
                bench(RINK.w + 1.6, 6.0, { yaw: -Math.PI / 2 }),
                bin(RINK.w + 1.4, 0.8),
                sign(-1.2, 7.4, { yaw: 1.2 })
            ]
        }),
        build({
            /* The last moon has no kerb round its top. A tee box opens on to
               a wide green and the tallest moon on the course, and past the
               top of it is the park's boating lake, rowing boats out on it
               and two more tied up at a landing stage: the ball that rides
               the curve too fast does not come round it, it goes over the lip
               and into the water, a stroke and the same shot again. The
               horseshoe is open only up the slope, so every way in is up the
               moon and back down it — off to one side, round the brick, and
               firm enough to climb most of it.

               It was too hard (the owner, 8 strokes on a par 3: the moon was
               0.9 high and over 3.8, the mouth 0.78 rad, and the bot with
               hands averaged 3.8). The moon is taller and a little longer
               now, so a full mallet no longer clears it on its own, and the
               mouth is a touch wider: 0.26% of the sweep and about 2.7 for
               the bot with hands, a splash every eight rounds. The pond grew
               into a lake the length of the park so it reads from the tee
               before the ball finds it. The mouth is 1.6 rad since
               v1.550.0 (the owner, 5/10: "Make the entry to the hole a bit
               wider"). */
            name: 'Over the Top', par: 3,
            blurb: 'No back board on this half moon, and the boating lake behind it. Firm enough to ride it, not to clear it.',
            pads: [
                rounded(pad(1.5, 0, 3.4, 3), { sw: 0.8, se: 0.8 }),
                pad(0, 3, 6.4, 3.4),
                moon(0, 6.4, 6.4, 4.0, 1.3, 'n')
            ],
            water: [rect(-8, 6.8, 22.4, 14, -0.6)],
            gaps: [rect(-1, 8.4, 8.4, 6)],
            /* The landing stage, drawn by life.js (park): planks on piles out
               from the south bank, east of the moon, where the tee sees it. */
            stages: [{ x: 9.6, z: 6.8, w: 1.1, d: 2.8 }],
            extra: guard(3.2, 5.2, Math.PI / 2, 1.6),
            tee: { x: 3.2, z: 1.0 }, cup: { x: 3.2, z: 5.2 },
            decor: [
                bench(-1.7, 2.6, { yaw: Math.PI / 2 }),
                bench(-4.6, 5.7, { yaw: 0 }),
                bench(12.6, 5.7, { yaw: 0 }),
                bin(8.0, 1.6),
                sign(8.2, 4.8, { yaw: -1.3 }),
                boat(9.0, 8.6, { yaw: 0.05 }),
                boat(11.3, 8.9, { yaw: -0.08, variant: 1 }),
                boat(-4.4, 12.6, { yaw: 0.7 }),
                boat(10.6, 15.8, { yaw: -1.2 }),
                boat(1.2, 18.4, { yaw: 2.1, variant: 1 })
            ]
        })
    ]; };

    /* ── crazy golf, the first of three: Windmill Works ──────────────── */

    /* The Dry Dock (works 5): the green's middle, the ring of water round it
       (`R` to the middle of the ditch, `r` half its width, `deep`), the bell
       and the tee. */
    // Skee-Ball (parlour 3): the lane, the hump, the gutter, the board's slope, shelf and bank, and the ring round the cup.
    var SKEE = { W: 7.4, lane: 5.2, run: 1.6, rise: 0.75, gap: 1.5, up: 1.8, y: 0.6, shelf: 4.9, cx: 1.25, cz: 2.45, R: 1.85, r: 0.6, lip: 0.22, bx: -2.1, bz: 1.7, bR: 0.95, tx: -0.5, back: 2, bank: 0.5 };
    var DOCK = { d: 14.2, x: 4, z: 9.8, R: 2.55, r: 0.95, deep: 0.42, bx: 6.2, bz: 4.4, tx: 3.2 };

    var LN = { d: 4, a: 18, gx: 3, cx: 4.5, cz: 12.5 };
    // Knock It Through (works 1): the yard, its two walls and what they are built of, the tee and the pin.
    var YARD = { w: 5.4, d: 13.8, a: 4.4, b: 7.8, A: 'yyrrrrrryy', B: 'yyrrrrrrrr', tx: 3.4, cx: 2.4, cz: 11 };
    var works = function () { return [
        build({
            /* Two brick walls across the yard and the pin behind both, with a
               ditch at the back. A brick costs the ball pace (`brickwork`,
               physics.js "bricks"), so the question is one weight: enough to
               go through two walls and little enough to stop short of the
               ditch. The yellow bricks are only stood there and cost next to
               nothing, but they are not on the line to the pin. What is
               knocked down stays down, so a first stroke that makes a hole is
               never wasted.

               First Gear was here until v1.558.0: a dogleg with a cog wheel
               sliding across the mouth of the green. */
            name: 'Knock It Through', par: 3,
            blurb: 'Smash through the brick walls. Every brick takes pace off the ball, and the yellow ones hardly any. Too hard and you are in the ditch behind the pin.',
            pads: [rounded(pad(0, 0, YARD.w, YARD.d), { sw: 1, se: 1 })],
            bricks: true,
            extra: brickwork(YARD.a, 0.2, YARD.w - 0.2, YARD.A, 0).concat(brickwork(YARD.b, 0.2, YARD.w - 0.2, YARD.B, 20)),
            water: [rect(-1.5, YARD.d, YARD.w + 3, 2.6, -0.5)],
            gaps: [rect(0.3, YARD.d - 0.4, YARD.w - 0.6, 0.8)],
            tee: { x: YARD.tx, z: 1.4 }, cup: { x: YARD.cx, z: YARD.cz },
            decor: [
                sign(YARD.w + 1, 1.2, { yaw: -0.4 }),
                crate(-1.2, 3.5, { yaw: 0.3 }),
                barrel(-1.2, 5.0),
                crate(YARD.w + 1.1, 6.0, { yaw: -0.4 }),
                barrel(YARD.w + 1.1, 8.8)
            ]
        }),
        build({
            /* The hole the course is named after, and for eighty releases it
               was a blade on a stick with a windmill stood beside the lane as
               scenery. Now it is the mill: a whitewashed house with one door
               in it, and the sails coming round in front of the door, each
               one sweeping down across it and up again (`mill`,
               physics.millSail).

               A sail straight down shuts the door; a quarter turn later there
               is daylight under two of them, and that is the shot — the oldest
               one in crazy golf. Too early and the sail coming down takes the
               ball across the front of the house; too late and the next one
               does. Through the door is a tunnel the depth of the house, and
               the pin is straight on behind it.

               Reworked v1.374.0 (the owner: "Too much fog. And great in
               concept but lacking in execution. Should have proper boundary
               changed. And you should ace it if you can go straight and not
               hit the windmill. Remove the incline as well"). The lawn fell
               to the east and the pin was over that side behind the brick,
               so the shot was the door *and* a fall allowed for on the way
               in — and the bot with hands averaged 7.5, with one round in
               six never holed. Now the lawn is flat and the pin straight
               through the door: time the sails and putt straight, and it
               drops (this is the one drawn hole where a putt at the flag
               does, by the owner's word; tests.html leaves it off CLOCKED).
               The house was a brick wall the whole width of the lane; it is
               as wide as the sails' sweep, standing in a waist of the lane
               with rails either side, a narrow tee box below and a round
               green behind. The door is narrower (1.3 → 1.0) and the sails
               broader (0.5 → 0.7), so the moment matters: 0.19% of the
               sweep, the bot with hands 1.83, aces a round in three. */
            name: 'The Mill', par: 3,
            blurb: 'The windmill: one door, four sails coming down across it, and the pin straight through. Wait for the daylight between two of them.',
            pads: [
                rounded(pad(2, 0, 3, 2.6), { sw: 0.8, se: 0.8 }),
                pad(0, 2.6, 7, 6.4),
                pad(1.3, 9, 4.4, 1.6),
                rounded(pad(0, 10.6, 7, 5.6), { nw: 3.5, ne: 3.5 })
            ],
            extra: mill(1.3, 9, 4.4, { gap: 1.0, speed: 0.9, width: 0.7 }),
            tee: { x: 3.5, z: 1.3 }, cup: { x: 3.5, z: 13.6 },
            decor: [
                crate(-2.0, 3.0),
                barrel(-2.0, 4.0),
                barrel(8.6, 12.4),
                crate(8.8, 13.6, { yaw: 0.4 })
            ]
        }),
        build({
            /* The carousel: four blades turning in a round-backed room, and
               the first machine on the course that is on your side. A ball
               that gets in at the east door is caught by the blade behind it,
               slides out to the wall, is carried round the back of the room
               and let go down the west side at the blades' own pace — and
               the pin is where that pace runs out. Whatever the ball brought
               in with it, it leaves with the carousel's (a governor, as The
               Sluice's belt is), so the shot is not a weight. It is getting
               in: a door nine tenths wide at the top of the tee's lane, off
               the line the lane points down.

               This was Through the Wall, a door and a blade in a seven-wide
               lane, and before that Double Doors — the third lane in a row
               and the third time the course asked for a line and then a
               moment. The plan is an arch now, the pin is beside the tee,
               and the moment is the machine's to keep. Miss the door and
               the ball is at the foot of the wall with a tap in to come; a
               ball left in the room is one the next blade may or may not
               have moved by the time it is played.

               0.38% of the sweep, at any moment of the turn (README → "The
               hole lab"): 1–12° with half the mallet or more, or off the
               lane's east rail. The pin a third of a unit further down the
               lane is holed by nothing, and a third nearer by one shot in a
               hundred — a governor's ace is a cliff, and it is set on the
               edge. */
            name: 'The Carousel', par: 3,
            blurb: 'The hands of a clock going round in a round room. Putt in behind one and it carries the ball round and sets it down by the pin.',
            pads: [
                pad(6, 0, 2, 5),            // the tee's lane
                /* The room: the slab is rounded under the wall, so no corners
                   of green stick out behind it (v1.476.0, the owner: "polish
                   perhaps on how the edges and so look"), and its own rail is
                   left off there (`gaps`): that one sits inside the edge,
                   where the blades' tips reach it and pinch the ball. */
                (function () { var p = pad(0, 5, 8, 8); p.round = { nw: 4, ne: 4 }; return p; })(),
                pad(0, 0, 2, 5)             // and the lane it lets you out in
            ],
            extra: [].concat(
                arc(4, 9, 4.17, 0, Math.PI, { drawn: 'rail' }),
                [
                    // Drawn as two double-ended clock hands (render-props.js → clockHand).
                    Object.assign(spinner(4, 9, 7.5, 0.36, { spin: -0.9 }), { hand: true }),
                    Object.assign(spinner(4, 9, 7.5, 0.36, { spin: -0.9, yaw: Math.PI / 2 }), { hand: true })
                ]
            ),
            gaps: [{ x: -0.7, z: 9.1, w: 9.4, d: 4.8 }],
            // The clock's face, laid in the floor of the room.
            decor: [decor('dialface', 4, 9, 0.1, { scale: 3.7, yaw: 0 })],
            tee: { x: 7, z: 1.4 }, cup: { x: 1.0, z: 3.9 }
        }),
        build({
            /* The line: a conveyor the width of the floor, running east
               across the way to the green, and the first hole on the course
               where the machine has no moment to wait for. It is always
               running. A ball crossing it is carried downstream for as long
               as it is on the belt, so the putt is a ferry's: aim upstream of
               the flag, and the slower you cross the further up you aim. A
               putt at the flag finishes east of it every time.

               Dawdle and the belt keeps you — a ball that stops on it is
               delivered to the reject bin at the east end, which is sand,
               and opens on to the green at its top. That is the safe way
               too, for anyone who would rather be carried than judge it:
               tap on, ride to the bin, splash out, putt.

               This was The Sweeper, a bar the width of a lane going up and
               down it. Nothing passed the bar, so the hole was a wait and
               then a lay-up, and from above it was the course's fourth
               rectangle with one thing across it.

               v1.385.0 (the owner: "Kinds fun, perhaps a bit easy or
               straight forward", a seven). The belt was never the reason it
               was easy: the back rail was. A full mallet aimed a little
               upstream ran past the pin, met the rail 1.8 behind it and came
               straight back down its own line into the cup, so every firm
               ball in an 18° fan was an ace (the bot with hands: thirteen in
               forty, 1.70). The back is open now between the round corners
               (`gaps`, LN.gx in from each side): no back board, so the
               blast that misses goes off the back. The ace wants a judged
               weight (76–92% of the mallet, 0.16% of the sweep) and the
               bot with hands plays it in 2.20, with a four in one round
               of six. */
            name: 'The Line', par: 3,
            blurb: 'The belt never stops, and there is no back board. Cross it like a ferry: aim upstream, further upstream the slower you go, and do not blast it.',
            pads: [
                pad(2.5, 0, 4, 4.5),
                belt(0, 4.5, 10, LN.d, LN.a, 0),
                pad(10, 4.5, 2.4, LN.d, 0, 'sand'),
                (function () {
                    var p = pad(0, 4.5 + LN.d, 12.4, 10 - LN.d);
                    p.round = { nw: 3, ne: 3 };
                    return p;
                })()
            ],
            gaps: [rect(LN.gx, 14.0, 12.4 - 2 * LN.gx, 1.5)],
            tee: { x: 4.5, z: 1.5 }, cup: { x: LN.cx, z: LN.cz },
            decor: [
                crate(-1.6, 5.2, { yaw: 0.3 }),
                crate(-1.7, 6.6, { yaw: -0.2 }),
                barrel(-1.5, 7.9),
                sign(7.6, 1.2, { yaw: -0.5 })
            ]
        }),
        (function () {
            /* The Dry Dock (it was Turnstile, a brick yard with a bar turning
               in its gate; the owner, 1/10, "Weird design.. redo please", and
               the bot with hands aced the redo three rounds in four). The
               green stands in a ring of water with no bridge. The works bell
               lets the water out, and then the ring is a ditch to putt
               through: down one side and up the other, so too soft stays in
               the bottom and too firm goes across the green and into the
               far side of it. */
            var p = pad(0, 0, 8, DOCK.d);
            p.round = { sw: 2, se: 2, nw: 2.6, ne: 2.6 };
            p.res = 0.16;               // a round ditch, not a cut gem
            p.bumps = [channel(DOCK.x, DOCK.z, DOCK.R, DOCK.r, -DOCK.deep)];
            var pool = rect(DOCK.x - DOCK.R - DOCK.r, DOCK.z - DOCK.R - DOCK.r, 2 * (DOCK.R + DOCK.r), 2 * (DOCK.R + DOCK.r), -0.1);
            pool.levels = [-0.1, -DOCK.deep - 0.3];
            var h = {
                name: 'The Dry Dock', par: 3,
                blurb: 'Water all round the green, and no bridge. The bell pulls the plug.',
                pads: [p], water: [pool],
                extra: [handbell(DOCK.bx, DOCK.bz, 1)],
                tee: { x: DOCK.tx, z: 1.4 }, cup: { x: DOCK.x, z: DOCK.z + 0.2 },
                decor: [
                    sign(-1.4, 3.0, { yaw: 0.4 }),
                    barrel(-1.6, 9.0),
                    crate(-1.7, 10.4, { yaw: 0.3 }),
                    crate(9.4, 3.4, { yaw: -0.4 }),
                    barrel(9.5, 8.0)
                ],
                needs: [0], says: [null, 'The water is running out'], look: { x: DOCK.x, z: DOCK.z },
                watch: { eye: [3.4, 6.2, -2.6], at: [4, 0, 7.6] }
            };
            return ringUp(build(h), h);
        })(),
        build((function () { var GF = { gx0: -3.0, gx1: 4.2, z0: 14.8, z1: 21.0, bx: 1.7, bz: 19.6, bl: 1.8, cx: -1.7, cz: 19.8, top: 1.2 }; return {
            /* The one hole on the course with a hill in it, and it is all
               hill: the tee is on top of the works, a plank chute runs down
               from it to a lip, and past the lip is the mill race with the
               green on the far bank. The ball leaves the lip with whatever
               the putt gave it plus what the chute did, so the weight of the
               putt is the length of the carry.

               Reworked v1.376.1 (the owner, rated 4: "The ramp is great, but
               the target platform is not that inspiring. There should be a
               challenge in how hard you go, and there is none right now. So
               keep one path and have some obstacle if you over shoot or
               under shoot", and on this round: "don't need the side safety
               ramp. Just the jump"). The boardwalk and footbridge round the
               race are gone; one path. A full mallet used to land deep and
               come back off the round wall behind the green, so every weight
               that cleared the race was the same two (the bot with hands
               2.03, never wet). Now:
                 short  the race, as before;
                 long   sand, round the back of the green and down its left
                        past the cup, behind the rail;
                 the ace  straight down the chute, on to the green, into the
                        45° bank standing on it, which turns the ball left
                        along to the cup — at three quarters of a mallet or
                        so; firmer and it runs past into the sand.
               The chute has no rails now (a board laid on the slope): a rail
               to bank off soaked up the difference between one weight and
               the next, and the bank lines off it holed out at anything from
               two thirds to full. The tee came down too (2 → 1.2), so the
               drop adds less and the strike counts for more. The safe way
               is to tap it down to the foot of the chute and jump the race
               from there. Hole lab 0.21% → 0.12% (a closer); the bot with
               hands 2.03 → 2.75, 0.13 splashes a round. */
            name: 'Grand Finale', par: 3,
            blurb: 'Down the chute, off the lip, over the mill race. Short is the race, long is the sand; the bank on the green turns the right weight in.',
            pads: [
                pad(0, 0, 3, 3.2, GF.top),
                pad(0, 3.2, 3, 6.6, GF.top, 'wood', 0, -GF.top / 6.6),
                pad(0, 9.8, 3, 1.6, 0, 'wood'),
                pad(0, 11.4, 3, 1.6, 0, 'wood', 0, 0.35),
                // The green, the sand past the cup on the left and the sand behind.
                rounded(pad(GF.gx0, GF.z0, GF.gx1 - GF.gx0, GF.z1 - GF.z0), { sw: 2.4, se: 2.4 }),
                rounded(pad(GF.gx0 - 1.6, GF.z0 + 1.8, 1.6, GF.z1 + 1.6 - GF.z0 - 1.8, 0, 'sand'), { nw: 1.6, sw: 1.6 }),
                rounded(pad(GF.gx0, GF.z1, GF.gx1 - GF.gx0, 1.6, 0, 'sand'), { ne: 1.6 })
            ],
            water: [rect(-6.5, 11.2, 16, GF.z0 - 11.2 + 0.4, -0.9)],
            gaps: [shore(rect(-6.5, 13, 16, GF.z0 - 13), 0.6), brink(rect(0, 3.2, 3, 9.8))],
            extra: arc(TURN.gfx, TURN.gfz, TURN.gfr, 0, Math.PI / 2, { t: 0.34, drawn: 'rail' }),
            tee: { x: 1.5, z: 1.4 }, cup: { x: GF.cx, z: GF.cz },
            decor: [
                windmill(-6.6, 20.6, { yaw: 0.6 }),
                crate(4.6, 1.2, { yaw: 0.3 }),
                barrel(4.8, 2.6)
            ]
        }; })())
    ]; };

    /* ── mini golf, the last of four: Tidewater Reach ─────────────────────

       The loft course. Every hole here is built round the one thing a chip can
       do that a putt cannot — leave the ground — and each asks for it in a
       different way: carry it, drop it, land it on top of something, or (once,
       on purpose) resist the urge and keep it down. Almost nothing on this
       course can be reached along the floor, so the bag stops being a choice of
       how hard and becomes a choice of how high.

       And none of it is drawn with a set square. It was, and from above it
       read as boxes floating in a lagoon (the owner: "not just rectangular
       shapes"): now the stepping stones are round, the green they lead to is
       a pill, the tees and the far corners of the islands sweep round, and the
       Boardwalk's tee end is a half-circle. Each radius is either a pad's
       half-width exactly or leaves a straight edge longer than a rail sample
       (STEP), because a sliver of straight between two curves gets no rail
       at all — a chink in the kerb. And a curve that reaches into a `gaps`
       box is opened there, so Tabletop's apron keeps a small radius on the
       corner beside the table's brink. */

    // Magna Save's drain, strip and pin (parlour 4).
    var MAGNA = { dx: 4, dz: 7, dr: 1.4, pull: 14, cx: 4.3, cz: 11.2, bx: 5.7, bz: 8.8, sx: 3.2, sz: 3.8, wx: 2, ex: 2.8, ez: 9.8 };

    /* A magnet strip bent along a curve (v1.476.0): the line through `pts`
       with every corner rounded, cut into short segments the physics takes
       one by one. The first carries the whole `path`, which is what is drawn
       (render-machines.js → addMagnets). */
    function magnetCurve(pts, pull) {
        var path = [pts[0]], i, k, n = 7;
        for (i = 1; i < pts.length - 1; i++) {
            var a = pts[i - 1], b = pts[i], c = pts[i + 1], f = i === 1 ? 0.75 : 0.45, g = i === pts.length - 2 ? 0.75 : 0.45;
            var p = [b[0] + (a[0] - b[0]) * f, b[1] + (a[1] - b[1]) * f], q = [b[0] + (c[0] - b[0]) * g, b[1] + (c[1] - b[1]) * g];
            for (k = 0; k <= n; k++) {
                var t = k / n, u = 1 - t;
                path.push([u * u * p[0] + 2 * u * t * b[0] + t * t * q[0], u * u * p[1] + 2 * u * t * b[1] + t * t * q[1]]);
            }
        }
        path.push(pts[pts.length - 1]);
        return path.slice(1).map(function (q, i) {
            var m = { x0: path[i][0], z0: path[i][1], x1: q[0], z1: q[1], pull: pull, part: true };
            if (!i) m.path = path;
            return m;
        });
    }

    // Multiball's table (parlour 6): the lamp that makes three of one, the dish, the bumpers and the drains.
    var MULTI = { W: 8, L: 14.6, tx: 4, bx: 4, bz: 4.6, r: 0.4, boost: 5, split: 0.3, flat: 1.3, flank: 1.6, dish: 0.2, cz: 10.4, px: 4, pz: 7.6, qx: 2.3, qz: 8.6, drain: 0.45 };

    // The Quay Lift's quay, deck, pontoon and pin (seaside 5), The Slingshots' kickers, drains and pin
    // (parlour 2), The Flippers' beat, drain and pin (parlour 5).
    /* The curves that stand where a loose 45° board used to (v1.540.0, the
       owner: "Smoother curves for the mini golf as well. And no weird
       obstacles"): the radius of the corner that turns the ball. */
    var TURN = { lh: 3, gap: 1.02, fg: 2.8, pen: 2.6, mid: 2.2, gfx: 0.6, gfz: 18.6, gfr: 1.5 };
    var QUAY = { x: 0, w: 6, d: 4.6, h: 1.5, lx: 1.5, lw: 3, ld: 3.4, lean: 0.25, px: 0.2, pw: 5.6, pd: 7, tx: 4, cx: 2.4, cz: 11 };
    var SLING = { cx: 6.4, cz: 5.2, dx: 6.1, dz: 3.4, dr: 0.9, ex: 4.9, ez: 8.8, er: 1.0 };
    // The Flippers (Pinball Parlour 5).
    var BATS = { W: 8, L: 13.8, lz: 2.1, le: 8.4, tilt: 3.4, lane: 1.35, hz: 3.5, hl: 2.05, hr: 7.35, len: 2.4, rest: 0.42, arc: 1.2, up: 0.16, pull: 3.5, cx: 4.7, cz: 9.2, r: 1.3, gap: 2.4, b1x: 2.7, b1z: 6.8, b2x: 6.7, b2z: 6.8 };

    // Fire! (tidewater 5): the dock and the tee, the cannon (breech, swing, charge), and the ship's deck with its pin.
    var GUN = { w: 5, d: 6.6, tx: 1.7, x: 2.5, z: 5.7, r: 0.75, len: 1.7, up: 1.05, v: 15, arc: 0.5, rate: 1, bite: 0.9,
        sx: -2.3, sz: 15.2, sw: 9.6, sd: 5.4, sy: 0.7, cx: 4.9, cz: 17.7, R: 1.3, flank: 2, dish: 0.35 };

    /* The Lazy River (tidewater 1): the water's width and pace, its bends (radius and turn), the last
       straight, the island in it, the ducks, and the pin from where the river comes out (ex, ez). */
    var LAZY = {
        w: 2.8, v: 3.4, z: 2.6, R: 2.9, t: 1.35, a: 1, b: 1.2, last: 7.5, isle: 2.2, r: 0.55, gw: 7.6, gd: 5.4, cx: 1.35, cz: 2.0, duck: 5.3,
        water: function () {
            var L = LAZY, o = { x: 0, z: L.z, w: L.w, v: L.v, y: 0 }, bend = [
                ['line', L.a], ['arc', L.R, L.t], ['line', L.b], ['arc', L.R, -2 * L.t], ['line', L.b], ['arc', L.R, L.t], ['line', L.last]
            ], p = river(o, bend);
            L.ex = p.lane.x1; L.ez = p.lane.z1;
            p.river.isles.push({ x: L.ex, z: L.ez - L.last + L.isle, r: L.r });
            return p;
        },
        pads: function () {
            var L = LAZY, p = L.water();
            return [
                rounded(pad(-1.4, 0, 2.8, L.z), { sw: 1.3, se: 1.3 }),
                p,
                rounded(pad(L.ex - L.gw / 2, L.ez, L.gw, L.gd), { nw: 2.4, ne: 2.4, sw: 1.2, se: 1.2 })
            ];
        },
        extra: function () {
            var L = LAZY, z = L.ez - L.last + L.duck;
            return isle({ x: L.ex, z: L.ez - L.last + L.isle, r: L.r }).concat([
                duck(L.ex + 0.45, z, 0.56, { axis: 'x', amp: 0.6, speed: 1.1 }),
                duck(L.ex + 0.45, z + 0.62, 0.36, { axis: 'x', amp: 0.7, speed: 1.1, phase: -0.6 })
            ]);
        }
    };
    LAZY.water();
    // The Letterbox's round window (tidewater 3).
    var PORT = { y: 1.2, r: 0.95 };
    // Tabletop's table: middle, radius, height, the dip round the pin, and its ramp (tidewater 4).
    var TABLE = { x: 4, z: 12, r: 2.6, h: 0.7, cx: 4, cz: 12, tr: 1.9, turn: 2.2, run: 3 };

    // Ducks and Drakes (tidewater 6): the slipway, how the water throws the ball back, the beach and the green.
    var DUCK = { x: 1.8, w: 2.4, h: 0.9, run: 3.4, low: -0.12, v: 3.6, keep: 0.86, up: 0.2, g0: 14, beach: 1.6, gx: -0.6, gw: 7.2, gd: 5.6, gh: 0.2, cx: 3.9, cz: 19.4 };

    // Catch the Wave (Tidewater Reach 2).
    var SURFS = { x: 0, w: 9, z: 3.4, d: 8.5, g: 5.4, tx: 6.9, cx: 2.6, cz: 3.0, lean: 0.05, v: 5.2, every: 4.2, from: -6 };
    var tidewater = function () { return [
        build({
            /* The one water on the game that is on your side. The ball rolls
               off the dock into a river, a rubber ring goes round it, and
               the river takes it: out round one bend, back round the next
               and past an island to the beach. The putt only says which side
               of the stream it goes down, and it keeps to that side all the
               way, so the line on the dock is the line at the island: left of
               it lands by the flag, right of it on the far side of the green.
               The ducks paddle across the last straight, and a ball that
               meets one is sent over to the other side.

               Stepping Stones stood here until v1.576.0: two pitches over a
               bay, and nothing on it moved (3/10, "A bit too hard"). */
            name: 'The Lazy River', par: 3,
            blurb: 'Putt into the river and let it carry your ball. Left of the island for the flag, and mind the ducks.',
            pads: LAZY.pads(),
            extra: LAZY.extra(),
            tee: { x: 0, z: 1.2 }, cup: { x: LAZY.ex + LAZY.cx, z: LAZY.ez + LAZY.cz },
            decor: [
                palm(LAZY.ex - 5.2, LAZY.ez + 2),
                palm(LAZY.ex + 5.4, LAZY.ez + 4, { yaw: 2 }),
                palm(-2.6, 5.5, { yaw: 1 }),
                palm(9.0, 9.0, { yaw: 3 })
            ]
        }),
        build({
            /* A beach, and the waves play the second half of the stroke. No
               putt rolls up it, because the sand stops the hardest one half
               way (CONFIG.FRICTION.sand); every few seconds a wave runs up
               from the sea behind the tee, takes whatever lies on the sand
               and puts it off at the top at its own pace, and that pace is
               the weight of a putt from there to the pin. So the wave has the
               weight and the player has the line: get the ball over to where
               the flag is up the beach from it, and wait. A ball still
               running when the wave takes it goes on sideways as it climbs.

               The flag is across the beach from the tee, so a putt at it
               comes up well to the side. Short Side stood here
               until v1.561.0: a pitch over a bay to a hidden pin (3/10,
               "unclear guidance"). */
            name: 'Catch the Wave', par: 3,
            blurb: 'The sand stops any putt, but the next wave carries your ball up the beach. Get it in line with the flag and wait.',
            pads: [
                pad(SURFS.tx - 1.5, 0, 3, SURFS.z, 0.3, 'wood'),
                beach(SURFS.x, SURFS.z, SURFS.w, SURFS.d, SURFS.lean * SURFS.d / 2, SURFS.lean, { v: SURFS.v, every: SURFS.every, from: SURFS.from }),
                rounded(pad(SURFS.x, SURFS.z + SURFS.d, SURFS.w, SURFS.g, SURFS.lean * SURFS.d, 'green'), { nw: 2.2, ne: 2.2 })
            ],
            water: [rect(SURFS.x - 6, -9, SURFS.w + 12, 9 + SURFS.z - 0.02, -0.05)],
            gaps: [rect(SURFS.x - 0.3, -0.5, SURFS.w + 0.6, SURFS.z + 0.8)],
            tee: { x: SURFS.tx, z: 1.1 }, cup: { x: SURFS.cx, z: SURFS.z + SURFS.d + SURFS.cz },
            decor: [
                palm(SURFS.x - 1.4, SURFS.z + SURFS.d + 1),
                palm(SURFS.x + SURFS.w + 1.3, SURFS.z + SURFS.d + 3, { yaw: 2 }),
                sailboat(SURFS.x - 4, -5, { yaw: 0.8 }),
                buoy(SURFS.x + 1, -2.4, -0.05)
            ]
        }),
        build({
            /* A boathouse across the bay with the pin indoors, and two ways in:
               the letterbox or the front door. That is the whole hole, and it
               is what you see from the tee — a timber front with a slot in it
               and the pin framed in the slot, and off to your left a jetty
               running up to a door.

               Post it, and it is the bold line. The slot is two units wide and
               a little over one high, and nothing on the ground reaches it, so
               the question is the weight rather than the line: a pitch at about
               four fifths, or a wedge a touch harder, is in the slot. Short or
               long hits the front, and the front stands in the water — a miss
               is a stroke and the same shot again. Through it, the back rail is
               a unit and a bit behind the pin, so everything that gets in on
               the line comes back off it to the cup or leaves a tap.

               Knock, and it is the safe one. The jetty is a fat target over
               half the water; from it the door is a putt, and through the door
               the pin is six units away across the room, and from all but one
               corner of the jetty there is no straight line through the door to
               it. Three, nearly always, against the two the letterbox nearly
               always gives you.

               The front is four units tall because it has to be. The pitch and
               the wedge both climb past three and a half since the flight got
               its height (v1.111.0), so anything lower is a wall you lob — from
               the front of the tee, or from the jetty over the door — and then
               the letterbox is decoration. Four is out of reach of a full swing
               from anywhere on the hole; a thrash past it sails the house.

               It used to be a pen at the end of an L-shaped lane — four rails
               round the cup, which was a chip over a kerb with nothing to read
               from the tee and nothing to decide. */
            name: 'The Letterbox', par: 3, needsLoft: true,
            blurb: 'The pin is indoors. Post it through the letterbox from the tee, or land on the jetty and knock at the door.',
            pads: [
                rounded(pad(0, 0, 5, 3.4), { sw: 1.65, se: 1.65, nw: 0.85, ne: 0.85 }),   // the tee
                rounded(pad(-1, 6.4, 10.6, 6), { nw: 1.8, ne: 1.8 }),   // the boathouse floor
                pad(6.6, 1.6, 2.4, 4.8)             // the jetty up to the front door
            ],
            water: [rect(-6, -2, 24, 8.41, -0.7)],
            gaps: [{ x: -1.2, z: 6.2, w: 11, d: 0.4 }],     // the front is the front rail
            /* One front in two apertures, because an aperture has one opening:
               the letterbox (sill and lintel — README's "window", laid long and
               low) on the tee's line, and the door (a doorway, with the lintel
               every doorway gets) at the head of the jetty. */
            extra: [].concat(
                porthole(-1, 6.4, 6.4, 0.3, { at: 3.5, y: PORT.y, r: PORT.r, h: 4.1 }),
                aperture(5.4, 6.4, 4.2, 0.3, { gap: 1.4, at: 2.4, sill: 0, head: 1.0, h: 4.1, kind: 'beam' })
            ),
            tee: { x: 2.5, z: 1.6 }, cup: { x: 2.5, z: 11.3 },
            decor: [
                buoy(5.6, 4.6, -0.7),
                piling(10.8, 3.0, -0.7),
                sailboat(13.5, 6.5, { yaw: -0.6 }),
                palm(-2.2, 13.2),
                palm(11.6, 13.4, { yaw: 2.4 })
            ]
        }),
        build({
            /* A round table whose middle turns, with the pin at the axle: a
               pitch that comes down by the pin stays, and one that lands wide
               is carried round and out (v1.563.0; a dip that gathered every
               pitch before, and the owner: "Nice but kinda easy?"). Around it
               is one big lawn, so a miss is a chip or a putt, never the
               water, and a ramp climbs to the table from the front for the
               ball that would rather roll. The owner gave the long table that
               stood here one out of ten, "Broken and too hard": its pin could
               only be reached off a backboard. */
            name: 'Tabletop', par: 3, needsLoft: true,
            blurb: 'The middle of the table turns. Drop it close to the pin, or it carries you round and out. Or land short and putt up the ramp.',
            pads: (function () {
                // Round, but for a straight edge as wide as the ramp for it to meet.
                var T = TABLE, f = T.r - 1, ramp = T.z - T.r - T.run;
                var top = rounded(pad(T.x - T.r, T.z - T.r, 2 * T.r, 2 * T.r, T.h), { nw: T.r, ne: T.r, sw: f, se: f });
                top.stands = true;      // its rim is a cliff, on purpose
                // The tray in the middle of it turns, with the pin at its axle.
                var tray = turntable(T.cx, T.cz, T.tr, T.turn);
                tray.y = T.h;
                return [
                    rounded(pad(0, 0, 6, 4.5), { sw: 2.2, se: 2.2 }),
                    // The lawn, in three round the foot of the ramp.
                    rounded(pad(-3, ramp, T.x + 2, T.run), { sw: 2.5 }),
                    rounded(pad(T.x + 1, ramp, 9 - T.x, T.run), { se: 2.5 }),
                    rounded(pad(-3, T.z - T.r, 13, 7.8), { nw: 4, ne: 4 }),
                    top, tray,
                    pad(T.x - 1, ramp, 2, T.run, 0, 'wood', 0, T.h / T.run)
                ];
            })(),
            water: [rect(-8, 4.5, 24, 1.9, -0.7)],
            gaps: [
                shore(rect(0, 4.5, 6, 0.01), 0.4),
                brink({ x: TABLE.x - TABLE.r, z: TABLE.z - TABLE.r, w: 2 * TABLE.r, d: 2 * TABLE.r }, 0.4),
                // No kerbs on the ramp: the lawn's own stood up through its boards.
                rect(TABLE.x - 1.4, TABLE.z - TABLE.r - TABLE.run + 0.6, 2.8, TABLE.run)
            ],
            tee: { x: 3, z: 2.6 }, cup: { x: TABLE.cx, z: TABLE.cz },
            decor: [
                palm(-4.2, 15.4),
                palm(11.6, 16.0, { yaw: 1.8 }),
                buoy(12.8, 5.5, -0.7),
                boat(-4.8, 5.8, -0.7, { yaw: 0.9 })
            ]
        }),
        build({
            /* A pirate ship lies off the dock, and there is a cannon to reach
               her with (`hole.cannon`, physics.js "a ship's cannon"). Any putt
               up the round end of the dock finds the breech; then the barrel
               swings from side to side and the player fires it with a tap.
               So the shot is one moment, and what is wrong with it can be seen:
               early is one side of the flag, late the other, and past the ends
               of the deck is the sea.

               To v1.598 it was Under the Boardwalk, three waves of ground
               across a lane (the owner, 3/10: "Unclear"). */
            name: 'Fire!', par: 3,
            blurb: 'Putt your ball into the cannon, then tap the screen to fire. It swings from side to side, so wait until it points at the flag on the ship.',
            pads: [rounded(pad(0, 0, GUN.w, GUN.d), { sw: 1.6, se: 1.6, nw: GUN.w / 2, ne: GUN.w / 2 }), (function () {
                var p = rounded(pad(GUN.sx, GUN.sz, GUN.sw, GUN.sd, GUN.sy), { sw: 1.8, se: 1.8, nw: 1.8, ne: 1.8 });
                p.bumps = [mesa(GUN.cx, GUN.cz, GUN.R, GUN.flank, -GUN.dish)];
                return p;
            })()],
            water: [rect(-8, GUN.d, 22, 18, -0.7)],
            cannon: { x: GUN.x, y: 0.75, z: GUN.z, r: GUN.r, len: GUN.len, up: GUN.up, v: GUN.v, arc: GUN.arc, rate: GUN.rate, bite: GUN.bite,
                ship: { x: GUN.sx, z: GUN.sz, w: GUN.sw, d: GUN.sd, y: GUN.sy } },
            stand: { px: 2.5, py: 9, pz: -8, tx: 2.5, ty: 1, tz: 11.5 },
            tee: { x: GUN.tx, z: 1.5 }, cup: { x: GUN.cx, z: GUN.cz },
            decor: [
                piling(-1.2, 5.6, -0.7),
                piling(6.2, 5.6, -0.7),
                buoy(9.6, 11.0, -0.7, { variant: 1 }),
                palm(-2.2, 2.6),
                palm(7.4, 3.4, { yaw: 1.1 })
            ]
        }),
        build({
            /* Ducks and drakes: skipping a stone across the water, and the
               ball is the stone (`water.skim`, physics.js). The putt goes
               down a slipway and comes off the end of it low and fast, skips
               over the bay in shorter and shorter hops, and runs up a beach
               on to the green. Under a firm putt it sinks on the way. Too
               hard and it is still hopping when it gets there, and goes over
               the green and into the sea behind, which has no rail.

               Two rubber stones and a boardwalk stood here, chipped over
               with a wedge, until v1.563.0 (2/10: "The wedge can you over
               shoot it. You should have putter only with s ramp"). */
            name: 'Ducks and Drakes', par: 3,
            blurb: 'Skip the ball over the water like a flat stone. Putt it down the slipway: too soft and it sinks, too hard and it hops right over the green.',
            pads: (function () {
                var D = DUCK, g = pad(D.gx, D.g0 + D.beach, D.gw, D.gd, D.gh);
                g.round = { nw: 1.6, ne: 1.6 };
                return [
                    rounded(pad(D.x - 1, 0, D.w + 2, 3, D.h), { sw: 2, se: 2 }),
                    pad(D.x, 3, D.w, D.run, D.h, 'wood', 0, -D.h / D.run),
                    pad(D.gx, D.g0, D.gw, D.beach, D.low, 'green', 0, (D.gh - D.low) / D.beach),
                    g
                ];
            })(),
            water: [{ x: -9, z: 3, w: 24, d: DUCK.g0 + DUCK.beach + DUCK.gd + 5, y: DUCK.low + 0.03, skim: { v: DUCK.v, keep: DUCK.keep, up: DUCK.up } }],
            gaps: [
                rect(DUCK.x - 0.4, 3.2, DUCK.w + 0.8, DUCK.run),
                rect(DUCK.gx - 0.4, DUCK.g0 - 0.4, DUCK.gw + 0.8, DUCK.beach + 0.8),
                rect(DUCK.gx + 0.3, DUCK.g0 + DUCK.beach + DUCK.gd - 1.6, DUCK.gw - 0.6, 2)
            ],
            tee: { x: DUCK.x + DUCK.w / 2, z: 1.6 }, cup: { x: DUCK.cx, z: DUCK.cz },
            decor: [
                buoy(-2.5, 9.5, DUCK.low),
                buoy(8.6, 13.0, DUCK.low, { variant: 1 }),
                piling(DUCK.x - 0.4, 3 + DUCK.run, DUCK.low),
                piling(DUCK.x + DUCK.w + 0.4, 3 + DUCK.run, DUCK.low),
                palm(-3.8, 21.5),
                palm(9.8, 20.0, { yaw: 1.4 })
            ]
        })
    ]; };

    /* ── mini golf, the third of four: Quarry Ridge ───────────────────────

       Height, both ways: ground that is missing and ground that is in the
       way. It was two courses — Quarry Ridge, ramps and ledges with a long way
       down, and Highland Steps, walls and banks to fly or throw the ball at —
       and they were teaching the same lesson from either side, so the best
       six of their twelve holes are one card now (v1.122.0). The six that
       went were the straight lanes the hole lab had no ace on (Step Up,
       Halfpipe, The Gorge, Two Roads, Crown) and Stairway, whose ace was a
       chip at the flag.

       The order is the climb: a bank that hands the ball back (The Backboard),
       a drop round a banked corner (The Drop), a quarter-pipe that turns
       what climbs it (Switchback), a terraced heap only the chipper climbs
       (The Spoil Tip), a road banked round a bend over the pool (The Ledge),
       and the cannon under the crane to finish. Four of the six are played
       along the floor; the two that want loft say so from the tee. Not every
       one is over water: Switchback's shelf stands over the bare quarry
       floor, and the Spoil Tip has no hazard but its own terraces.

       The course is dressed as the working pit it is: the country round it
       since v1.281.0 (life.js → quarry), and the holes' own cut stone and
       wagons since v1.282.0. */

    /* The Drop's banked corner — the green's far west corner, rounded at
       R and rising to `a` at the edge over `r` — and the spoil heap in the
       middle of the green. Angles are atan2(z, x) about the corner's
       centre. */
    var DROP = { bank: { cx: 3, cz: 11.5, R: 4, r: 2.4, a: 0.5 }, heap: { x: 5.9, z: 10.2 } };

    // The Cannon's crane: where the load hangs over the gap, and how far
    // either way of it the trolley runs.
    var CRANE = { x: 4.4, z: 6.6, amp: 3.6, cx: 9.2, cz: 12.2, rx: 7.6, rz: 12, R: 2.6 };

    /* The Spoil Tip's heap: the middle of its terraces and the height of
       each riser — over STEP_UP several times, so nothing rolls up one. A
       terrace is a pad with its corners rounded, standing on the one below
       (pads may overlap where one is clearly above the other). */
    var TIP = { cx: 5.5, cz: 9.4, rise: 0.5 };
    function tier(cx, cz, w, d, y, r) {
        var p = pad(cx - w / 2, cz - d / 2, w, d, y);
        p.round = { nw: r, ne: r, sw: r, se: r };
        return p;
    }

    var quarry = function () { return [
        build({
            /* The front door is bricked up, so the ball goes round the end of
               the wall and the curved backboard behind the pin hands it back.

               The owner's word for the last version was "a good concept that
               is lacking in execution", and it was: a five-wide tee box
               butted into an eight-wide green, a straight bar of rail across
               the front of the cup, and a half-ring of bank behind it that
               nobody could see from the tee — with the rails at the join of
               the two boxes running past each other in an X (railFor, which
               every inside corner on the mini courses wore until v1.127.0).

               So it is one table now, and no part of it is square (v1.127.0):

               - **The table** is a single slab nine across and thirteen long,
                 its near corners rounded and its far end a half circle. There
                 is no join between the tee and the green to have a corner in.
               - **The door** is a crescent of brick round the front of the
                 cup, two units out from it and finished round at both ends
                 (`arc`'s `drawn`). It closes every line from the tee at the
                 pin, so the putt at the flag dies on it.
               - **The backboard** is the half circle: from a unit and a half
                 out from the cup the green rises to six tenths at the edge,
                 on a ring centred on the cup (`channel`), so whatever climbs it comes
                 back down the slope at the pin — the bank is a central force,
                 and a ball that slows to a stop on it has nothing left to go
                 anywhere but the middle. A stone board stands round the far
                 side of it from the north round to the west.
               - **The lip** is the rest of it. From the north-east round to
                 the east there is no board, and down the whole east side
                 there is no rail (`gaps`, which `cornerRails` honours since
                 v1.127.0): the quarry edge.

               The near end of the door is the bold way: up the east side
               between the brick and the drop, firm, and the bank brings it
               back to the pin. Too firm goes over the lip and off the edge,
               which is a stroke; short of the right weight climbs a little
               way, comes back and stops a short putt from the pin. The far end is the
               safe way, the long way round on the walled side, soft: the bank
               there stops at the north, so a ball round the west end runs out
               on flat green behind the door and leaves a putt back round it.
               The bank used to run the whole half circle, and then the far
               end was a free ace off the west rail as well, with nothing to
               lose for it.

               The hole lab, full sweep: the mallet aces 0.35% of it, a
               tutorial hole's share for the course's first hole, and the
               widest window is the shot — from straight up the table at 88%
               of the mallet to twenty-six degrees out towards the edge at
               half, a weight for every line, with the lip over the top of
               each. No putt at the flag drops. It was 0.075% in three thin
               windows, the widest of them off the east rail. */
            name: 'The Backboard', par: 3,   // the owner, v1.390.5: "Great, but start with mallet"
            blurb: 'The front door is bricked up. Send it round the end of the wall and let the curved bank hand it back.',
            pads: [(function () {
                var p = pad(0, 0, 9, 13);
                p.round = { sw: 2.2, se: 2.2, nw: 4.5, ne: 4.5 };
                p.bumps = [channel(4.5, 8.5, 4.5, 3.0, 0.6, -0.2, 1.9)];
                p.res = 0.45;
                return p;
            })()],
            gaps: [
                rect(-1, 8.48, 11, 10),         // the far curve, which the board stands on instead
                rect(8.8, 2.2, 1, 6.31)         // and the quarry edge down the east side
            ],
            extra: arc(4.5, 8.5, 2.0, -2.97, -0.7, { t: 0.4, h: 0.72, drawn: 'mill' })
                .concat(arc(4.5, 8.5, 4.5 + 0.17, 70 * Math.PI / 180, Math.PI,
                    { t: 0.34, base: -0.35, h: 1.55, drawn: 'rock' })),
            tee: { x: 6.2, z: 2.2 }, cup: { x: 4.5, z: 8.5 },
            decor: [
                crate(10.6, 11.6, { yaw: 0.5 }),
                crate(11.3, 10.7, { yaw: -0.2 }),
                barrel(10.2, 12.9),
                barrel(-1.6, 3.2),
                crate(-1.9, 4.4, { yaw: 0.3 }),
                blocks(-2.0, 8.2, { yaw: Math.PI / 2, variant: 1 }),
                cart(11.4, 4.6),
                sign(8.3, -0.9, { yaw: -0.5 })
            ]
        }),
        build({
            /* Off the quarry face and down, and the ground below does the
               rest (rebuilt v1.281.0). The owner's verdict on the last one
               was the right one: a cube of stone dropped on the line to stop
               the straight shot, a loose rail stood across the green to turn
               the drop back, no finesse in either and nothing to look at —
               and a stair down the side that no reasonable player would take,
               because the ball reached the bottom heading for the east rail
               and needed two more strokes to get anywhere.

               Nothing is stood on the green to stop a shot now; the ground
               does all of it:

               - **The banked corner.** The green's far west corner is rounded
                 on a four-unit radius and rises to half a unit at the rail
                 (`channel`), the quarter of a velodrome. A drop sent up the
                 west side meets it running along the curve rather than into
                 it, so it is carried round the corner and let go along the
                 back of the green towards the pin. The weight is how far
                 round it gets: soft climbs a little way and comes back into
                 the middle, right rides round to the flag, and too much rides
                 the rim and runs on past it.
               - **The spoil heap.** A grassed-over heap in the middle of the
                 green (`mesa`) stands on the line from the
                 tee to the pin, so the drop at the flag runs up its flank and
                 is turned away — the putt at the flag never drops — and a
                 drop that lands on it rolls off it.
               - **The pool**, three units of it under the face, so the drop
                 is a carry: too gentle and you are swimming.
               - **The stair** is the safe way, and it goes somewhere now. Its
                 landing has a rounded far corner with a stone board round it,
                 tall enough that a ball coming off the last step in the air
                 cannot fly it, and the curve turns the ball north up the east
                 side of the green. It cannot find the water and it leaves a
                 putt, which is the stroke it costs; at full weight it runs
                 the length of the green to the back and can come back to the
                 pin.

               The hole lab, coarse sweep: the mallet aces 0.30%, in nine
               windows, and the widest is the bold line — up the west side at
               84–100%, round the corner. It was 0.38% in five, the widest of
               them a bank off the rail that stood across the green.

               Dressed as a working pit: a spring out of the face under the
               tee, cut stone and a wagon in the yard, crates and barrels by the foot
               of the stair. */
            name: 'The Drop', par: 3,
            blurb: 'Off the face and over the pool, then round the banked corner to the pin. Or take the stair: the curve at the bottom sends you up the green.',
            pads: [
                pad(0, 0, 5, 4, 2.4),
                pad(5, 1, 1.6, 2, 1.8, 'wood'),                   // the stair
                pad(6.6, 1, 1.6, 2, 1.2, 'wood'),
                pad(8.2, 1, 1.8, 2, 0.6, 'wood'),
                (function () {                                     // the landing, and its curve
                    var p = pad(10, 1, 3.5, 6);
                    p.round = { se: 2.4 };
                    return p;
                })(),
                (function () {                                     // the green, its corner and its heap
                    var p = pad(-1, 7, 14.5, 8.5);
                    var b = DROP.bank;
                    p.round = { nw: b.R, ne: 2.6 };
                    p.bumps = [channel(b.cx, b.cz, b.R, b.r, b.a, Math.PI / 2, Math.PI),
                        mesa(DROP.heap.x, DROP.heap.z, 1.0, 1.5, 0.8)];
                    return p;
                })()
            ],
            water: [rect(-3, 4, 13, 3, -0.9)],
            /* The pool's edge — short of the landing, whose west side keeps
               its rail so the stair cannot end in the water — and one strip
               per riser of the stair, each short of the stair's sides so its
               rails stay. */
            gaps: [
                { x: -3.6, z: 3.4, w: 13.5, d: 4.2 },
                { x: 4.6, z: 1.05, w: 0.8, d: 1.9 },
                { x: 6.2, z: 1.05, w: 0.8, d: 1.9 },
                { x: 7.8, z: 1.05, w: 0.8, d: 1.9 },
                { x: 9.6, z: 1.05, w: 0.8, d: 1.9 },
                { x: 10.05, z: 0.4, w: 4, d: 3.1 },               // the landing's curve, which the board stands on instead
                { x: 13.0, z: 3.4, w: 1, d: 3.55 }
            ],
            /* A ball comes off the last step in the air, and a rail is low
               enough to fly: the landing's curve is a stone board instead,
               tall enough to turn anything the stair can send at it. */
            extra: arc(11.1, 3.4, 2.4 + 0.17, -Math.PI / 2, 0, { t: 0.34, base: -0.35, h: 1.25, drawn: 'rock' }).concat(
                /* …and its two straight runs, drawn as the same stone: an arc
                   of a circle fifty units across is a straight board to the
                   eye and to the ball, and it is drawn by the same hand. */
                arc(10.55, 0.83 + 50, 50, -Math.PI / 2 - 0.0115, -Math.PI / 2 + 0.0115,
                    { t: 0.34, base: -0.35, h: 1.25, drawn: 'rock', n: 1 }),
                arc(13.67 - 50, 5.2, 50, -0.037, 0.037,
                    { t: 0.34, base: -0.35, h: 1.25, drawn: 'rock', n: 2 })),
            tee: { x: 2.5, z: 1.5 }, cup: { x: 7.4, z: 13.9 },
            decor: [
                waterfall(0.8, 4.0, 2.3, { w: 1.3 }),           // a spring out of the face under the tee
                crate(14.6, 1.0, { yaw: 0.3 }),
                crate(14.9, 2.1, { yaw: -0.15 }),
                crate(14.7, 1.5, 0.8, { yaw: 0.6, scale: 0.8 }),
                barrel(14.5, 3.4),
                barrel(15.1, 4.0),
                sign(10.4, -0.4, { yaw: 0.6 }),
                blocks(-2.3, 1.4, { yaw: Math.PI / 2 }),
                cart(15.4, 7.6)
            ]
        }),
        build({
            /* A quarter-pipe across the whole hole, and the shelf on top of
               it. The face is a curve rather than a ramp: flat where it
               leaves the floor and steepening all the way to the lip, so it
               reads as something you send the ball up rather than along, and
               it is wood, so a ball that does not reach the top comes back
               down it to you. It used to be a straight ramp a metre and a
               fifth tall with a banked turn at the top, and the mallet could
               not get over it, let alone round the turn to the pin.

               The flag is up on the shelf over the far right of the face, and
               the face is what decides whether you reach it. Climbing it on a
               slant takes the uphill half of the ball's pace and leaves the
               sideways half alone, so the ball comes over the lip turned
               across the face — and the less it had left, the more it turned.
               Aimed at the flag, the face swings it off the right-hand end of
               the shelf and over the edge. Aimed left of it, the weight is the
               whole shot: soft and it rolls back down the face, firm enough
               and it comes over the lip swinging right onto the pin, harder
               and it runs straight on past it and off the back. Every aim up
               the left half of the face has its own weight; none of them is
               a full whack. The safe way is square up the face at the left
               end, onto the shelf short of the pin, and a putt along it.

               The trough is the half-pipe's own profile, laid on its side:
               its spine is the foot of the face, on the pad's south edge, and
               its radius is twice the face's depth, so the pad ends halfway
               up the curve — the steep half, at the lip — and is lifted by
               twice the shelf's height to put that point level with the
               shelf. The back of the shelf and the far end of the face and
               the shelf are brinks over the quarry floor; the rail on the left
               is the only edge up there that is not a drop. */
            name: 'Switchback', par: 3,
            blurb: 'A quarter-pipe up to the shelf, and it turns whatever climbs it on a slant. Too soft rolls back down; too firm goes over the edge.',
            pads: [
                pad(0, 0, 9, 4),
                (function () {
                    var p = pad(0, 4, 9, 2.2, 1.4, 'wood');      // the face, up to 0.7
                    p.bumps = [trough(-1, 4, 10, 4, 4.4, -1.4)];
                    return p;
                })(),
                pad(0, 6.2, 9, 3.5, 0.7)                         // the shelf
            ],
            /* No pool under it (v1.283.0): not every hole on the course needs
               water, and the shelf stands over the bare quarry floor — over
               the edge is out, a stroke and the shot again, as a swim was. */
            gaps: [
                brink({ x: 0, z: 9.7, w: 9, d: 0 }, 0.4),         // off the back…
                { x: 8.6, z: 4.1, w: 0.8, d: 6 }                  // …and the far end
            ],
            tee: { x: 1.5, z: 1.2 }, cup: { x: 7.2, z: 7.7 },
            decor: [
                blocks(-1.9, 1.6, { yaw: Math.PI / 2 }),
                blocks(11.2, 7.6, { yaw: 0.1, variant: 2 }),
                cart(-1.7, 5.6),
                barrel(10.2, 0.6),
                barrel(10.8, 1.3),
                crate(10.5, 2.4, { yaw: 0.4 })
            ]
        }),
        build({
            /* The spoil tip (rebuilt from the ground up, v1.283.0). Over the
               Top was a lane with a wall across it, first straight, then
               slanted, then curved, and the owner's verdict on all three was
               the same: weird. So the wall is gone and the hole is the thing
               a quarry actually leaves lying about — a heap of spoil, cut
               into terraces like the face behind it.

               Three turf terraces stand in the middle of a round floor, each
               on a stone riser too tall for a ball to roll up, and the pin is
               on the top one. Nothing rolls up a riser, so the putters have
               no way there (`needsLoft`), and every terrace is a brink on all
               sides, so a ball that does not stop where it lands drops a step.

               - **The bold line** is a chip straight onto the top. A board
                 stands round its far side, so a chip that lands on it with
                 a little too much is held rather than thrown off the back.
               - **The safe line** is a step at a time: a soft chip on to the
                 broad first terrace, then up again, which is the stroke it
                 costs.

               It is the one hole on the card played upwards — The Drop goes
               down, Switchback and The Ledge climb along the ground, and
               this one is stacked. */
            name: 'The Spoil Tip', par: 3, needsLoft: true,
            blurb: 'A heap of quarry spoil cut into terraces, and the pin is on top. Chip straight onto the top, or climb it a step at a time.',
            pads: [
                (function () {                              // the floor round the heap
                    var p = pad(0, 0, 11, 16);
                    p.round = { nw: 4, ne: 4, sw: 2, se: 2 };
                    return p;
                })(),
                tier(TIP.cx, TIP.cz, 7.2, 6.0, TIP.rise, 1.8),
                tier(TIP.cx, TIP.cz + 0.4, 5.0, 4.0, TIP.rise * 2, 1.4),
                tier(TIP.cx, TIP.cz + 0.8, 3.0, 2.6, TIP.rise * 3, 1.0)
            ],
            /* The terraces' edges are brinks: no rails on them, a ball
               simply drops a step. */
            gaps: [{ x: TIP.cx - 4.0, z: TIP.cz - 3.4, w: 8.0, d: 7.6 }],
            extra: arc(TIP.cx, TIP.cz + 0.8, 1.6, 0.25, Math.PI - 0.25,
                { t: 0.3, h: 0.55, base: TIP.rise * 3 - 0.2, drawn: 'rock' }),
            tee: { x: 5.5, z: 1.6 }, cup: { x: TIP.cx - 0.3, z: TIP.cz + 0.6 },
            decor: [
                blocks(-1.9, 3.0, { yaw: Math.PI / 2, variant: 2 }),
                cart(12.8, 6.0),
                barrel(12.4, 1.0),
                barrel(12.9, 1.7),
                sign(12.3, 2.9, { yaw: -0.6 }),
                crate(-1.6, 11.6, { yaw: 0.3 }),
                crate(-1.9, 12.6, { yaw: -0.2 })
            ]
        }),
        build({
            /* A road round the quarry face, banked like a velodrome, and the
               green hanging off the end of the bend over the drop (v1.126.0).

               It used to be four rectangles making two metres of road with
               two right angles in it, every edge a brink except the outside
               of the first corner, which kept its wall so the corner could be
               held. The lab found no ace on it at all, and the owner's
               verdict was the fair one: where is the risk and the reward? A
               right angle with a wall on it is a bank shot or two putts, and
               neither is a decision. So the corners went, and the road is a
               `road` now — a pad laid along a curved centreline
               (physics.laneHas), a straight up the hole and a quarter-turn
               round to the left, with no corner anywhere along it.

               The turn is the hole. Its outside is raised (a `bank`, the
               channel laid along the outer edge) and is a bare lip with the
               quarry pool under it; its inside is a flat gutter with a kerb,
               and the kerb carries on down the straight. So the weight is the
               whole shot, and the three weights do three different things:

               - **soft** — anything the putter has, and the mallet's first
                 half — climbs the bank, runs out of pace and comes back down
                 it into the gutter, where the kerb holds it. Safe, and no
                 nearer than a putt: nothing that slow gets round.
               - **firm** — the mallet at about three fifths — rides the bank
                 high round the bend, and the bank turns it through the
                 quarter it needs on to the green and the pin, which is set
                 where the turned ball arrives.
               - **too firm** is quicker than the bank can turn, and goes
                 straight on over the lip: a stroke, and the shot again.

               The putt at the flag is across the crook of the bend, over the
               pool. And the green itself is a brink all round (`gaps`), so a
               firm ball that gets round and misses the cup is in the water
               behind it as well. It was a par four played in stages; it is a
               par three now, two safe putts or the mallet and nerve, which is
               the shape of every other hole on the card.

               The bank stops short of the end of the turn (`span`) so that
               its rounded end has faded to nothing before the green: the cup
               has to sit on level ground, and an inlaid green has to lie
               flush with the road it is laid over. */
            name: 'The Ledge', par: 3,
            blurb: 'A quarry road banked round the bend. Firm rides the bank to the pin; too firm goes over the lip.',
            pads: [
                road({ x: 2.5, z: 0.2, dir: 0, w: 2.4, y: 1, caps: 'start' }, [
                    ['line', 4, { kerb: 'in' }],
                    ['arc', 3.2, Math.PI / 2, {
                        kerb: 'in', bank: { a: 0.9, lip: 0.5, r: 2.6, span: [0, 0.7] }
                    }],
                    ['line', 0.7, { kerb: 'in' }]
                ]),
                // On a pillar of its own, and laid over the end of the road.
                Object.assign(circle(7.6, 7.4, 1.7, 'green', 1), { stands: true })
            ],
            water: [rect(-1.5, 1.6, 12.8, 9.4, -1.2)],
            gaps: [brink({ x: 5.9, z: 5.7, w: 3.4, d: 3.4 })],
            tee: { x: 2.5, z: 1.4 }, cup: { x: 7.6, z: 7.1 },
            decor: [
                blocks(13.1, 3.6, { yaw: Math.PI / 2 }),
                cart(-3.0, 6.4),
                barrel(12.8, 9.4),
                barrel(13.4, 10.0),
                crate(13.0, 10.9, { yaw: 0.3 }),
                // Moored in the open water off the far corner of the lake,
                // clear of the bend and the green, beside its post.
                boat(9.7, 3.0, -1.2, { yaw: 0.15 }),
                piling(10.5, 2.1, -1.2)
            ]
        }),
        build({
            /* The finisher, and it is the only hole on the course that asks
               for the shot to be *over*-hit. The ramp stands in the left of the
               tee and the green across the gap runs off to the right, with the
               pin at its far end under a curved rail, so the cannon only gets
               you over: fired straight, the last of it is a putt along the
               green. Fired across at an angle, the rail brings it round to the
               pin. And there is beach behind, so a shot that clears the water
               by four is no better than one that clears it by one.

               The other way over is the plank on the right, and since
               v1.283.0 (the owner: too hard) it is a real safe way — wider,
               with a rail down each side — and the gap it crosses is a unit
               shorter, which brings the green nearer the cannon as well.

               The pin is round under the rail, not in front of it. Where it
               was, the ramp fired straight at the flag dropped (README → "The
               hole lab"); a unit further round, the only way in is the one
               this hole was built for — across at an angle and round the
               rail.

               And since v1.282.0 a crane works over the gap: a block of cut
               stone on its hook runs back and forth along the jib, hung at
               the height a cannon shot crosses the pool, so the shot is timed
               as well as weighted — slowly, and a block's width, so it is in
               the way of the ramp a fifth of the time or so and can be
               waited out. A putt along the plank goes under it. The green's
               back is round now, and the beach with it. Hole lab: 0.050%
               (closer), the widest window across at an angle and round the
               rail, as it was. */
            name: 'The Cannon', par: 3,
            blurb: 'Follow the arrows: up the ramp at a slant, over the gap when the crane\'s load has gone by, and round the curved rail to the pin. Or walk the plank, under it.',
            pads: [
                pad(0, 0, 10, 4),
                pad(0.8, 4, 3.6, 2.5, 0, 'wood', 0, 0.45),
                pad(7.3, 4, 1.8, 4.6, 0, 'wood'),          // the plank, railed
                pad(0, 8.6, 10.5, 6.2),
                (function () {                              // the beach, round at the back
                    var p = pad(0, 14.8, 10.5, 2.4, 0, 'sand');
                    p.round = { nw: 2.3, ne: 2.3 };
                    return p;
                })()
            ],
            water: [rect(-3, 4, 16, 4.6, -0.9)],
            /* The shore either side of the plank, which keeps its rails. */
            gaps: [{ x: -3.7, z: 3.3, w: 10.95, d: 6.0 }, { x: 9.15, z: 3.3, w: 4.55, d: 6.0 }],
            extra: arc(CRANE.rx, CRANE.rz, CRANE.R, -0.15, Math.PI / 2 + 0.3, { h: 0.55 }).concat([
                load(CRANE.x, CRANE.z, 1.6, 1.0, { base: 0.65, h: 1.2, amp: CRANE.amp, speed: 0.6,
                    hang: { y: 4.4, ground: -2.4, from: [12.2, CRANE.z], to: [-2.0, CRANE.z], mast: [12.2, CRANE.z] } })
            ]),
            tee: { x: 3, z: 1.5 }, cup: { x: CRANE.cx, z: CRANE.cz },
            decor: [
                // The line of the ace, let into the tee and the green: across, and round the rail.
                lamp(3 + 0.29 * 1.1, 2.6, 0.006, { yaw: 0.28, variant: 1 }), lamp(3 + 0.29 * 1.9, 3.4, 0.006, { yaw: 0.28, variant: 1 }),
                lamp(5.6, 10.4, 0.006, { yaw: 0.28, variant: 1 }), lamp(5.9, 11.4, 0.006, { yaw: 0.28, variant: 1 }), lamp(6.2, 12.4, 0.006, { yaw: 0.28, variant: 1 }),
                barrel(-1.3, 0.6),
                barrel(-1.8, 1.3),
                crate(10.9, 0.4, { yaw: 0.3 }),
                crate(11.4, 1.3, { yaw: -0.2 }),
                sign(10.8, 2.6, { yaw: -0.8 }),
                blocks(-1.8, 2.6, { yaw: Math.PI / 2, variant: 1 }),
                cart(12.6, 12.4)
            ]
        })
    ]; };

    /* ── the long game, the first of three: Ashdown Park ──────────────────

       Not mini golf. Six holes of the long game at the same scale as the rest
       of the bag: a driver runs about thirty units off a fairway, twenty-four
       out of rough and more off every bluff, so a par 4 here is fifty to sixty
       units — a drive and an approach — and a par 5 is three shots, which is
       the only definition of par that means anything. The figures and why
       they are what they are: README → "Ashdown Park".

       The vocabulary is the whole point of the course. Fairway is quick, rough
       is not, sand is where the shot goes to die, and the trees are solid. Miss
       the short grass and you do not lose the ball — you lose the club you
       wanted to hit next.

       ── there is no fence on it ──

       The first two passes at this course were fenced, because `bands` writes
       a property and `enclose` fences a property, and nobody had asked whether
       a full-size hole wanted one. It does not. A rail down both sides of a
       parkland hole is a bathtub with trees painted on it: it stops the ball
       where a real course would let it run, it reads as a kerb from the tee,
       and it makes six holes on a hillside look like six lanes of mini golf
       drawn wide.

       So every hole here is written through `commons` now — the same rows as
       before with a dozen units of country added round the outside of them —
       and declares `open: true` with the old rail line as its `fence`. What
       used to be a wall you could play the angles off is a line of white
       stakes you may cross and are only punished for stopping beyond, which is
       both what a real boundary is and, incidentally, the thing that made
       these holes harder without a single hazard being moved.

       And the stakes are six units further out than that (`widen`), behind a
       wood on each side (`forest`): what a sliced drive meets first on a park
       is trees, and the shot out from among them is the penalty. The old
       ruler-straight treelines are ragged strips of the same trees, and every
       piece of water is a hollow with a shoreline (`burn`, `mere`) where it
       used to be a box.

       ── the park is on a hill ──

       The first pass at this course was flat, and flat is what a floor plan
       gets you: six corridors of mown grass with trees down the side and a
       bunker where the interest was supposed to be. Whinstone Links, two
       courses later, is the argument against it — a hole whose ground is
       doing something is a hole you have to read before you can play it.

       So the park has height in it now, and it comes from three places that
       stack rather than compete. `bands` rows tilt and carry their level into
       the next row, so a hole climbs to a shelf or falls off a bluff and the
       terraces come out as real ground rather than as a step with a fence on
       it. `shape` lays one landform field across every pad of a hole, so a
       crest or a gathering hollow runs clean from the rough to the fairway and
       back. And `tilt` puts a whole hole on the side of a hill, which is the
       one piece of golf ground `bands` could never write.

       Two of the holes are round: the greens on **Over the Water** and **The
       Dell** are discs laid into the ground the way the links greens are, and
       the reason is not decoration. A rectangle has a near edge and a far edge
       and the same answer from every angle; a circle in a ring of trouble has
       a side you should be on, and finding it is the shot.

       The shapes themselves are borrowed, because the good ones were settled a
       century ago and are worth stealing from: a cross bunker no drive can
       carry (Pine Valley's Hell's Half Acre), a green blind in a hollow
       between two mounds (Lahinch's Dell), and a hole bent round the edge of a
       lake where the honest question is how much of it you are prepared to
       take on (the Cape). */

    var rgh = 'rough', fwy = 'fairway', snd = 'sand', grn = 'green';

    /* The Dell, in numbers: the green's middle and radii, the dell's floor
       (the row after the bluff's drop), the cup, the bunker, and the tiers. */
    var DELL = { gz: 31, rx: 6.8, rz: 9.4, floor: 11, cx: 10.8, cz: 36.4,
        bumps: function (D) { return [
            spine(0.5, 28.5, 19.5, 30.5, 4.6, -0.4),                                // the trench
            knob(15.6, 38.6, 3.4, 0.2), knob(6.6, 34.8, 2.4, -0.12),                // the back plateau's roll
            spine(3.5, D.gz - D.rz + 0.7, 16.5, D.gz - D.rz + 0.5, 2.6, -0.2),     // false front
            knob(10, D.gz + D.rz + 3.4, 4.0, -0.5)                                  // and off the back
        ]; } };
    // Long Meadow's balloon (physics.rideBalloon): where it stands, and where it sets the ball down.
    var LM_BALLOON = { x: 5, z: 45, y: 0.05, to: [9.6, 77.5], y1: 0.6, R: 3.5, up: 7.4, high: 11.5, T: 7 };
    var parkland = function () { return [
        (function () {
            /* Downhill off a bluff, along the floor of the park, over a burn
               and back up on to a shelf the green sits on. The crest is still
               what the first shot reads off — run the ball over it and it
               gathers speed down the far side — but the burn is what the drive
               is *about*: it lies across the hole exactly where a full one off
               the bluff runs out, so the honest drive is the one throttled to
               stop short of it, and the approach is a carry over moving water
               to a green two units up. */
            var field = [].concat(
                ridge(5, 19, 14, 21, 4.5, 0.30, 4),
                massif(-6, 18, 12, 2.2, 5),
                [hill(21.5, 62, 2.2, 0.4)]
            );
            var park = commons(0, [
                [{ d: 5, y: 4.0 },      [3.5, rgh], [8, fwy], [9.5, rgh]],
                [{ d: 3, sz: -0.7 },    [21, rgh]],
                [{ d: 6, sz: -0.15 },   [3.5, rgh], [8, fwy], [9.5, rgh]],
                [13,                    [3.5, rgh], [8, fwy], [9.5, rgh]],
                [6,                     [4.5, rgh], [9, fwy], [7.5, rgh]],
                [9,                     [21, rgh]],
                [6,                     [5, rgh], [10, fwy], [6, rgh]],
                [{ d: 6, sz: 0.3 },     [6, rgh], [10, fwy], [5, rgh]],
                [12,                    [6, rgh], [10, fwy], [5, rgh]],
                [4,                     [21, rgh]]
            ], { ruled: true });   // scored 7 or more as it was
            var ground = shape(scoop(park.pads, { seed: 21 }), field);
            /* The burn runs the width of the park in a hollow of its own,
               wandering a unit either way, where it used to be a slot cut out
               of the ground with a sheet of water at the bottom of it. */
            var lobes = burn([[-8.5, 37.8], [2, 36.9], [9, 38.2], [16, 37.1], [29.5, 37.9]], 2.2, 1.1, 5101);
            var lake = pond(ground, lobes);
            var wet = clearOf(lobes);
            /* The green is a two-tier shelf (PLAN.md §0): the back half
               stands a terrace up on the left, the step running across it on
               the diagonal, and the front half gathers into a shallow dip
               round the pin, flat-floored — an opening hole's green, readable from the
               fairway, that still asks which tier you are putting on. */
            var green = coast(inlay(ground, 11, 62, 6.0, grn, 5.0), 0.08, 5131, [
                [5.6, 59.0, 0.10, 0.65]
            ]);
            sculptGreen(ground, green, [
                terrace(6.0, 68.4, 3.0, 4.8, 0.40),   // back-left upper tier
                knob(15.6, 65.6, 2.8, 0.14),          // back-right shoulder
                terrace(12.2, 59.8, 1.5, 3.4, -0.10)  // the pin's pocket: a sunken flat
            ]);
            return build({
                name: 'Opening Drive', par: 4, long: true, shaped: true, open: true,
                blurb: 'Off the bluff and over the crest — but stop it short of the burn. Then carry it up to the shelf.',
                pads: ground.concat([
                    inlay(ground, 5.2, 55.6, 1.8, snd, 1.4),
                    green
                ]),
                fence: widen(park.fence, 6, 6),
                water: [lake],
                extra: [].concat(
                    forest(1.6, 22, 0.9, 8.5, 6, 5103, { gap: 2.2 }),
                    forest(19.6, 23.5, 0.9, 7.5, 5, 5107, { gap: 2.2 }),
                    forest(-3, 38, 2.4, 25, 12, 5109, { gap: 2.4, clear: wet.concat([keep(-2, 10, 5)]) }),
                    forest(24, 40, 2.4, 25, 12, 5113, { gap: 2.4, clear: wet.concat([keep(21.5, 10, 2)]) }),
                    crags(-2, 10, 3.5, 6, 7101, { s: 1.4, h: 1.1 }),
                    [tree(1.6, 3), tree(1.4, 69.4), tree(20.4, 69.4)]
                ),
                tee: { x: 7.5, z: 2.5 }, cup: { x: 12.2, z: 59.8 },
                decor: [
                    sign(5.5, 2.5, { yaw: 0.2 }),
                    bench(5.2, 4.2, { yaw: 0.3 }),
                    bin(5.2, 5.5),
                    pine(21.5, 10.0, { yaw: 0.7 })
                ]
            });
        })(),
        (function () {
            /* Hell's Half Acre, which is Pine Valley's seventh and the best
               argument in golf against the second shot being a formality: a
               belt of sand twelve units deep lying across the fairway exactly
               where a good drive comes down. Off the bluff a full driver lands
               in it and stays, so the tee shot is a lay-up — three quarters of
               a swing, short of the near lip — and the second is the one that
               carries it. Then a long third to a green with a pond off its
               left shoulder, which is where an approach pulled away from the
               sand on the right finishes. The hollow short of the belt
               gathers the timid drive. The green stands up a bank of rough a
               unit and a half high (v1.13x.0), so the third is played up to
               it and a short one comes back down. */
            var field = [].concat(
                ridge(5, 16, 14, 16, 4.5, 0.28, 4),
                massif(28, 26, 13, 2.4, 5),
                [hill(9, 21, 2.5, -0.36), hill(21.5, 66, 3, 0.45)],
                // The hollow the balloon stands in, and the ground rolling on to the green's bank.
                [hill(LM_BALLOON.x, LM_BALLOON.z, 4.4, -0.55), hill(17.5, 84, 4.2, 0.6), hill(2.6, 92, 4, 0.55), hill(11.4, 101, 3, -0.3)]
            );
            var park = commons(0, [
                [{ d: 5, y: 3.2 },      [4, rgh], [9, fwy], [9, rgh]],
                [{ d: 4, sz: -0.65 },   [22, rgh]],
                [14,                    [4, rgh], [9, fwy], [9, rgh]],
                [4,                     [4, rgh], [10, fwy], [8, rgh]],
                [14,                    [3, rgh], [16, fwy], [3, rgh]],
                // The brook's rows, rough bank to bank, as every burn's are:
                // mown grass down a hollow's side would not hold a ball.
                [6,                     [22, rgh]],
                [11,                    [1.5, rgh], [5.5, fwy], [6.5, rgh], [6.5, fwy], [2, rgh]],
                [5,                     [1, rgh], [6, fwy], [8.5, rgh], [4.5, fwy], [2, rgh]],
                [6,                     [1, rgh], [7, fwy], [14, rgh]],
                [8,                     [1.5, rgh], [10.5, fwy], [10, rgh]],
                [29,                    [3, rgh], [14, fwy], [5, rgh]],
                [{ d: 8, sz: 0.36, reach: [0.8, 1.6] }, [22, rgh]],
                [1,                     [22, rgh]],
                [11,                    [6, rgh], [11, fwy], [5, rgh]],
                [3,                     [22, rgh]]
            ], { e: 18, multi: true });
            /* The brook (v1.571.0; the owner had the hole "a little boring /
               easy"). Off the bluff a full driver carries the belt, and a
               burn straight across behind it (v1.360.0) still left two
               drivers and a putt. So the hole is fourteen units longer, out
               of reach in two, and the brook comes in from the east over the
               landing, winds *up* the middle of the meadow and turns out east
               again: two fairways with water between them. The left one is
               the straight line to the pin and has the brook to carry again
               at its end; the right one is the long way and runs dry to the
               foot of the green's bank. */
            var LM_BURN = [[37.5, 41.4], [33, 41.8], [27, 43.4], [20, 43.6], [15, 44.8], [11.4, 47.6], [10.0, 52.5], [10.3, 58], [12, 63.2],
                [15.4, 68.2], [20, 72], [27, 73.4], [32.5, 72.8]];
            var ground = shape(scoop(park.pads, { seed: 25 }), field);
            // The pond off the green's left shoulder, reaching out into the
            // park rather than stopping at the property line in a straight edge.
            var lobes = mere(-0.6, 120.6, 4.4, 3.6, 2.0, 5215);
            var lake = pond(ground, lobes);
            var brook = burn(LM_BURN, 1.35, 0.8, 5219);
            var stream = pond(ground, brook);
            var wet = clearOf(lobes).concat(clearOf(brook, 1.2));
            /* A central spine (PLAN.md §0): one low crest running from the
               front-right of the green to the back-left splits it into two
               halves that fall away from each other, so a third that finishes
               on the wrong side of it is putting over the ridge — and the
               pin, in the right-hand hollow, is guarded by it from anything
               pulled left towards the pond. */
            var green = coast(inlay(ground, 12.5, 121, 6.2, grn, 5.0), 0.09, 5233, [
                [6.4, 120.0, 0.12, 0.60]
            ]);
            sculptGreen(ground, green, [
                spine(14.6, 115.0, 6.6, 124.2, 3.6, 0.22),  // the spine
                terrace(15.8, 123.0, 1.5, 3.2, -0.10),     // right-hand hollow, the pin's pocket
                knob(7.4, 117.6, 3.2, -0.08)               // front-left run-off
            ]);
            return build({
                name: 'Long Meadow', par: 5, long: true, shaped: true, open: true,
                blurb: 'A hot-air balloon stands past the sand. Hit it, or roll into the hollow under it, and it flies your ball up the meadow. Or pick a side of the brook and play on.',
                /* The belt is one oval twenty units wide rather than a
                   rectangle, and wider than the fairway on purpose: an ellipse
                   gives back its ends, so a belt that only just spanned the
                   mown grass would leave a way through at each edge and the
                   hole's whole argument with it. */
                pads: ground.concat([
                    coast(inlay(ground, 11, 34, 10, snd, 6), 0.05, 5237, [[5.5, 28.4, 0.10, 0.45], [15, 39.8, 0.10, 0.45]]),
                    coast(inlay(ground, 3.6, 73.5, 1.5, snd, 1.9), 0.09, 5239),
                    coast(inlay(ground, 15.4, 99.5, 2.6, snd, 1.7), 0.09, 5241),
                    green
                ]),
                fence: widen(park.fence, 6, 6),
                water: [lake, stream],
                balloon: Object.assign({}, LM_BALLOON),
                extra: [].concat(
                    forest(2, 17.5, 0.9, 8.5, 5, 5201, { gap: 2.2 }),
                    forest(20.3, 19, 0.8, 7, 4, 5203, { gap: 2.2 }),
                    forest(20.3, 47.5, 0.8, 4.5, 3, 5207, { gap: 2.2 }),
                    crags(1.5, 5, 2.4, 4, 7107, { s: 1.2, h: 0.9 }),
                    forest(0, 58, 1.2, 9, 5, 5209, { gap: 2.2, clear: wet }),
                    forest(-3, 63, 2.4, 51, 16, 5211, { gap: 2.4, clear: wet.concat([keep(1.5, 5, 4)]) }),
                    forest(25, 65, 2.4, 51, 16, 5213, { gap: 2.4, clear: wet }),
                    [tree(2.6, 129.4), tree(20.6, 129.4)]
                ),
                tee: { x: 8.5, z: 2.5 }, cup: { x: 15.8, z: 123.0 }
            });
        })(),
        (function () {
            /* A dogleg that is one, round a wood. The tee is on a bluff at
               the east end of the property, the fairway runs north and then
               turns hard left along the top of the hole to a green on a
               shelf, and the inside of the corner is forest — a hundred
               trunks on a knoll and a hollow, where there used to be a pond
               behind a line of oaks (v1.232.0). Borrowed from the heathland
               courses cut out of pine woods, where the trees are the hazard
               and the penalty is the shot out from among them.

               Three ways to play it. Round the corner: a drive to the turn,
               short of the bunker that waits for the ones that run through it,
               and a long iron across. Over the wood: a carry the whole way to
               the fairway at the turn, which only a full drive off the bluff
               makes, and leaves a pitch. Or the half-way house — how much of
               the corner you dare take on — and anything that comes down
               short of the far side is in among the trunks, chipping out
               sideways. */
            var field = [].concat(
                massif(46, 22, 13, 2.3, 5),
                massif(-11, 30, 12, 2.2, 5),
                [hill(4.5, 61.4, 2.4, 0.4)],
                // The wood's own ground: a knoll, a hollow and a rise.
                [hill(9, 15.5, 4.6, 0.55), hill(11.5, 27, 4.4, -0.42), hill(6, 33, 3.6, 0.35)]
            );
            var park = commons(-6, [
                [{ d: 6, y: 3.4 },      [20, rgh], [9, fwy], [5, rgh]],
                [5,                     [20, rgh], [9, fwy], [5, rgh]],
                [{ d: 4, sz: -0.65 },   [34, rgh]],
                [9.5,                   [19, rgh], [11, fwy], [4, rgh]],
                [14.5,                  [19, rgh], [11, fwy], [4, rgh]],
                [4,                     [19, rgh], [11, fwy], [4, rgh]],
                [7,                     [3, rgh], [27, fwy], [4, rgh]],
                [{ d: 3, sz: 0.25 },    [3, rgh], [12, fwy], [19, rgh]],
                [9,                     [2, rgh], [14, fwy], [18, rgh]],
                [4,                     [34, rgh]]
            ], { ruled: true });   // scored 7 or more as it was
            var ground = shape(scoop(park.pads, { seed: 27 }), field);
            /* An amphitheatre (PLAN.md §0): a curved bank wraps the back and
               the left of the green, so the approach played in from the
               right, along the turn, is held by it — one that flies the
               green comes back down the bank rather than off into the trees
               — and the pin sits in a flat pocket front right, a step from
               the bunker, where only a brave approach gets near it. A knob
               front-left turns the timid one away. */
            var green = coast(inlay(ground, 8.6, 52, 5.8, grn, 4.6), 0.10, 5333, [
                [14.2, 50.6, 0.12, 0.65]
            ]);
            sculptGreen(ground, green, [
                backstop(8.6, 51.4, 4.8, 4.4, 0.36, 1.2, 3.2),  // the bank: back round to the left
                knob(7.0, 46.8, 2.8, 0.10)                 // the knob front left
            ]);
            return build({
                name: 'The Elbow', par: 4, long: true, shaped: true, open: true,
                blurb: 'Off the bluff and hard left at the top. Go round the corner, or carry the wood inside it — come down short and you are among the trunks.',
                pads: ground.concat([
                    inlay(ground, 27, 40.5, 1.8, snd, 1.6),
                    green,
                    inlay(ground, 16.4, 50.4, 1.4, snd, 1.6)
                ]),
                fence: widen(park.fence, 6, 6),
                extra: [].concat(
                    /* The wood in the corner, thick enough that a ball in it
                       hits wood more often than not: trunks a unit and a half
                       apart, right up to the fairway's edge and the turn. */
                    thicket([[8.5, 15, 7.4, 6.5, 46], [12, 27.5, 6.2, 8, 44], [4.5, 30.5, 3.8, 5.2, 16],
                             [15.5, 11, 3, 3.4, 8]], 5301, { gap: 1.35, still: true,
                        clear: [keep(24.5, 22, 5.6), keep(24.5, 34, 5.6), keep(10, 38.5, 2.6)] }),
                    forest(1.5, 46, 0.9, 9.5, 5, 5303, { gap: 2.2 }),
                    forest(32.6, 27, 0.8, 16, 7, 5307, { gap: 2.2 }),
                    forest(-3, 38, 2.4, 20, 10, 5309, { gap: 2.4 }),
                    forest(37, 26, 2.4, 26, 10, 5311, { gap: 2.4, clear: [keep(30, 50, 4)] }),
                    crags(30, 50, 3, 5, 7113, { s: 1.3, h: 1.0 })
                ),
                tee: { x: 24.5, z: -3.5 }, cup: { x: 10.4, z: 50.2 }
            });
        })(),
        (function () {
            /* The island green (v1.232.0), after the seventeenth at
               Ponte Vedra that every golfer knows from television: a round
               table in a lake, water all the way round it, and nothing
               between the tee and the flag but a short iron and a held
               breath. The ground falls off the bluff to a lake that fills
               the floor of the park, and the island is the one piece of it
               left standing — a ring of hollows round a green they never
               reach under, with a walkway out to it at the back.

               The dry way is to the left from the tee: a strip of fairway on
               the east shore, the drop zone, which the iron reaches at three
               quarters, and from there a pitch over the channel. A stroke
               for anybody who does not trust the swing. */
            var field = [].concat(
                ridge(4.5, 31, 19.5, 31, 2.4, 0.4, 5),
                massif(-9, 18, 11, 2.1, 5),
                [hill(23, 9, 2.6, 0.3)]
            );
            var park = commons(0, [
                [{ d: 3.5, y: 4.2 },    [3, rgh], [9, fwy], [14, rgh]],
                [{ d: 2.5, sz: -1.1 },  [26, rgh]],
                [7.5,                   [20, rgh], [6, fwy]],
                // (A square of fairway at the front of the island showed its corners
                // until v1.595.0. The rows stay: one deep one is a coarser bank.)
                [3.1,                   [20, rgh], [6, fwy]],
                [1.4,                   [20, rgh], [6, fwy]],
                [9.5,                   [20, rgh], [6, fwy]],
                [6,                     [26, rgh]]
            ], { w: 22, ruled: true });   // scored 7 or more as it was
            var ground = shape(park.pads, field);
            var gx = 9.2, gz = 21.8, gr = 4.6;
            /* The lake: a ring of hollows standing far enough out that not
               one reaches under the green (a lobe of radius r at 7.2 out
               touches nothing nearer than 7.2 - r), with a gap at the back
               for the walkway, and a mere across the front that the ring
               runs into, so it is one sheet of water at one level. */
            var lobes = [], k, ang;
            for (k = 0; k < 26; k++) {
                ang = k / 26 * Math.PI * 2;
                if (Math.abs(Math.atan2(Math.sin(ang - 1.25), Math.cos(ang - 1.25))) < 0.2) continue;
                lobes.push([gx + Math.cos(ang) * 8.2, gz + Math.sin(ang) * 8.2, 2.3, 1.0]);
            }
            lobes = lobes.concat(mere(gx, 11.2, 7.6, 4.0, 2.6, 5413).filter(function (L) {
                return Math.hypot(L[0] - gx, L[1] - gz) - L[2] > gr + 0.5;
            }));
            var lake = pond(ground, lobes);
            /* A turtleback (PLAN.md §0): the island crowns in the middle and
               sheds to every side — towards the water, which is the point of
               it — with the pin on the flat crown itself, so a ball that
               lands short of it or past it runs on down the shoulder. */
            var green = inlay(ground, gx, gz, gr, grn);
            sculptGreen(ground, green, [
                terrace(gx + 0.6, gz + 0.6, 1.6, 4.0, 0.32)   // the crown, flat on top for the pin
            ]);
            return build({
                name: 'Over the Water', par: 3, long: true, shaped: true, open: true,
                blurb: 'An island green: off the bluff, over the lake, and nothing short of the green but water. The drop zone is on the left.',
                pads: ground.concat([
                    inlay(ground, 23, 26.6, 1.3, snd, 1.1),
                    green
                ]),
                fence: widen(park.fence, 5, 5),
                water: [lake],
                extra: [].concat(
                    forest(-3, 16, 2, 10, 7, 5403, { gap: 2.4, clear: [keep(-5, 18, 4.5)].concat(clearOf(lobes)) }),
                    forest(29.5, 15, 2, 11, 7, 5407, { gap: 2.4 }),
                    crags(-5, 18, 3.5, 5, 7119, { s: 1.4, h: 1.1 }),
                    [tree(1.2, 3)]
                ),
                tee: { x: 7.5, z: 1.75 }, cup: { x: 9.8, z: 22.4 }
            });
        })(),
        (function () {
            /* The Dell — Ashdown Park's long par 3, off a bluff, down a dell
               between two hills. The green is the third at Biarritz as it was
               copied all over America (v1.585.0): twice as deep as it is wide,
               cut in two by a trench the whole way across, with a long
               bunker down either side. The pin is on the back plateau. So the
               number to hit is a number, not a side: short of the trench is
               a putt down and up again, and the ball that lands on the front
               and runs has to have the pace to climb out.

               The owner on the first of it (rated 2: "uninspiring design for
               the equally spaced bumps … have a huge green with different
               plateaus so that is the hard part. And make the distance bigger
               so you have to use iron 5 or 7"). It had three tiers after that
               (v1.366.0), and stayed the easiest hole in the long game: the
               bot with hands was on the top one with a 5 iron and down in
               2.06. */
            var D = DELL;
            var field = [].concat(massif(-12, D.gz, 12, 2.4, 5), massif(32, D.gz, 12, 2.4, 5));
            var park = commons(0, [
                [{ d: 4, y: 3.2 },      [5, rgh], [10, fwy], [5, rgh]],
                [{ d: 3, sz: -0.88 },   [20, rgh]],
                [D.floor,               [6, rgh], [8, fwy], [6, rgh]],
                /* The foregreen: the fairway mown on up in under the front of
                   the green (PLAN.md §0.6), where the false front drops a
                   short ball. */
                [7,                     [6.5, rgh], [7, fwy], [6.5, rgh]],
                [24,                    [20, rgh]]
            ], { m: 18 });
            var ground = shape(park.pads, field);
            var green = coast(inlay(ground, 10, D.gz, D.rx, grn, D.rz), 0.05, 5519);
            sculptGreen(ground, green, D.bumps(D));
            var traps = [coast(inlay(ground, 1.5, 30.6, 1.35, snd, 5.0), 0.08, 5521),
                coast(inlay(ground, 18.7, 32.4, 1.35, snd, 4.4), 0.08, 5523)];
            return build({
                name: 'The Dell', par: 3, long: true, shaped: true, open: true,
                blurb: 'Off a bluff to a green in two halves with a deep trench between them. The pin is on the far one: come up short and you putt down into it and out again.',
                pads: ground.concat([green], traps),
                fence: widen(park.fence, 5, 5),
                extra: [].concat(
                    forest(-2.6, D.gz - 6, 2, 13, 9, 5507, { gap: 2.4, clear: [keep(-1.2, 15, 4)] }),
                    forest(22.8, D.gz - 6, 2, 13, 9, 5509, { gap: 2.4, clear: [keep(21.4, 16.5, 4)] }),
                    forest(10, D.gz + 16, 9, 1.6, 6, 5503, { gap: 2.4 }),
                    crags(-1.2, 15, 3, 5, 7127, { s: 1.3, h: 1.0 }),
                    crags(21.4, 16.5, 3, 4, 7131, { s: 1.2, h: 0.95 })
                ),
                tee: { x: 10, z: 2 }, cup: { x: D.cx, z: D.cz }
            });
        })(),
        (function () {
            /* The home hole, over a lake with an island in it. Until v1.578.0
               it was a straight lane with five pools in a row down one side,
               and a drive along the lane never met them (the owner: "Great
               looking, and nice with the water hazard around the home").
               Now the tee looks down off its shelf on to one lake, and the
               middle of the lake is fairway: a full drive that finds it
               leaves a middle iron to the green. The dry way is the strip
               along the west side, which stops at an arm of the lake; from
               there the second is a wood, over the arm, at a green with
               water round its side and its back.

               All of the valley's floor is level, because one sheet of
               water has to be. */
            var field = [].concat(
                massif(-11, 20, 11, 2.4, 5),
                [hill(16.2, 13.6, 2.8, 0.16), hill(13.6, 21.0, 2.6, 0.14), hill(31, -2, 5, 0.9)]
            );
            var park = commons(-26.5, [
                [{ d: 7.5, y: 1.9 },    [4, rgh], [9, fwy], [17, rgh]],
                [{ d: 6, sz: -0.5, reach: [0.8, 2.2] }, [30, rgh]],
                [13,                    [30, rgh]],
                [8.5,                   [0.5, rgh], [4.8, fwy], [24.7, rgh]],
                [26.5,                    [30, rgh]],
                [4,                     [30, rgh]],
                [13,                    [4.5, rgh], [12, fwy], [13.5, rgh]],
                [6,  [30, rgh]]
            ], { e: 8, w: 18, mow: 13344 });
            var ground = shape(scoop(park.pads, { seed: 29 }), field);
            var ring = [], wrap = [], k, ang;
            for (k = 0; k <= 16; k++) {
                ang = k / 16 * Math.PI * 2;
                ring.push([15 + Math.cos(ang) * (8.7 + 1.0 * Math.sin(ang * 2 + 1) + 0.6 * Math.sin(ang * 3 + 4)), 17 + Math.sin(ang) * (10.4 + 1.1 * Math.sin(ang * 3 + 0.6))]);
            }
            ring = burn(ring, 3.1, 0.6, 5611);
            delete ring.line;       // a lake, not a stream with dressed banks
            // The arm that stops the dry way.
            var lake = ring.concat(mere(3.4, 20.5, 4.6, 4.2, 1.5, 5613), mere(25.5, 11, 4.6, 7, 1.5, 5615),
                mere(22.5, 31, 4.6, 4.6, 1.5, 5619), mere(22.6, 38.5, 3.2, 5, 1.3, 5623));
            /* …and the green stands on a peninsula in it: the same water goes
               on round its side and its back. */
            for (k = 0; k <= 11; k++) {
                ang = -0.5 + k / 11 * 2.15;
                wrap.push([12.5 + Math.cos(ang) * 8.6, 48 + Math.sin(ang) * 7.2, 2.3, 1.1]);
            }
            lake = lake.concat(wrap);
            var lakes = [pond(ground, lake)];
            var isle = coast(inlay(ground, 15, 17, 4.3, fwy, 6.0), 0.06, 5617);
            /* A twin-knob saddle (PLAN.md §0), for the closer: a knob on the
               front-left and another on the back-right, and a saddle between
               them the pin sits in — so a putt from either corner breaks off
               one knob and back the other way off the fall to the water.
               Bigger since v1.371.0 (6.6 by 4.8, was 5.8 by 4.4), and the
               knobs broader and taller with it, so there is more of a putt to
               read for the same peak slope (0.136; the rise across the green
               0.67 → 0.79) — and a pot bunker short and right, between the
               green and the water, where an approach that comes up short of
               the front-right lands. */
            var green = coast(inlay(ground, 12.5, 47.6, 6.6, grn, 4.8), 0.07, 5633);
            sculptGreen(ground, green, [
                knob(6.9, 44.5, 4.25, 0.35),   // front-left knob
                knob(17.6, 51.7, 4.0, 0.35)    // back-right knob (the saddle between them is the pin's)
            ]);
            return build({
                name: 'Homeward', par: 4, long: true, shaped: true, open: true,
                blurb: 'A lake with an island of fairway in it. Drive on to the island for a short second, or stay dry down the side and be left with a long one.',
                pads: ground.concat([
                    isle,
                    green,
                    inlay(ground, 5.6, 41.4, 1.3, snd, 1.2),
                    inlay(ground, 16.8, 41.5, 1.1, snd, 0.9)
                ]),
                fence: widen(park.fence, 6, 0),
                water: lakes,
                extra: [].concat(
                    forest(-2.5, 12, 1.6, 16, 9, 5601, { gap: 2.2, clear: clearOf(lake) }),
                    forest(1.5, 40, 3, 10, 7, 5603, { gap: 2.4, clear: clearOf(lake).concat([keep(1.4, 46, 4), keep(12.5, 47.6, 9), keep(12, 38, 7)]) }),
                    forest(30.5, 24, 2.2, 22, 11, 5607, { gap: 2.4, clear: clearOf(lake) }),
                    crags(1.4, 46, 3, 5, 7137, { s: 1.3, h: 1.0 }),
                                        // the shelf the tee went back along, wooded either side
                    forest(-1.5, -15, 2.2, 9, 7, 5641, { gap: 2.4 }),
                    forest(19.5, -16, 2.2, 8, 6, 5643, { gap: 2.4 })
                ),
                // The first look is at the island, not at the flag past its side.
                aim: { x: 14.5, z: 16 },
                tee: { x: 8.5, z: -24 }, cup: { x: 12.6, z: 48.0 }
            });
        })()
    ]; };

    /* ── the long game, the second of three: Whinstone Links ──────────────

       The course that taught the other two how to be open. There are no rails
       on it anywhere, because there is nothing for a rail to be built on: the
       ground is one piece of rolling country that runs past the fog in every
       direction, and what keeps you on the hole is a line of white stakes and
       the rule that you may cross it but not stop beyond it. Ashdown and
       Dunmore borrow the second half of that through `commons`; what they
       cannot borrow is the first, and it is the whole of this course.

       Everything about it falls out of the two things the engine learned to
       do. The ground has humps in it (`dunes`), so the lie is different
       everywhere and a shot that finishes on a slope is a shot played from a
       slope. And a surface now holds a stopped ball only up to its own angle
       of repose (CONFIG.HOLD), so the humps are not decoration — land on the
       shoulder of one and the ball will not stay there. That is the course:
       aim at the flat parts.

       The greens are discs laid into the ground rather than cut out of it,
       and the dune field is told to keep away from them, so a green is a flat
       round table in rolling country — which is what a green is. The bunkers
       are the same trick with sand in them. */

    function moor(spec) {
        var flat = [keep(spec.tee.x, spec.tee.z, 4.5)].concat(spec.flat || []);
        var bumps = (spec.bumps || []).concat(dunes(spec.area, spec.n, spec.seed,
            { clear: flat, r: spec.r, rMax: spec.rMax, grad: spec.grad }));
        // The strips start at z0, or at 0 — a hole lengthened from the tee end
        // starts them further back and every other coordinate stays put.
        var pads = bands(spec.z0 || 0, spec.strips, 0, { mow: spec.seed || 1, multi: spec.multi }), i, d;
        // One field of humps, shared by every strip on the hole. The height of
        // the ground is a function of where you are and not of which strip you
        // happen to be standing on, so the seams between them are invisible to
        // the ball as well as to the eye — and the mown line can wander across
        // the contours instead of being cut to fit them.
        var T = spec.green;
        if (T) {
            // Room for a sculpted green, grown: no dune runs in under it.
            bumps = bumps.filter(function (b) {
                return (spec.bumps || []).indexOf(b) >= 0 ||
                    Math.hypot((b.cx - T.x) / (T.rx * 1.27 + b.r), (b.cz - T.z) / (T.rz * 1.27 + b.r)) > 1;
            });
        }
        for (i = 0; i < pads.length; i++) pads[i].bumps = bumps.slice();
        naturalBanks(pads, spec.z0 || 0, spec.strips, spec.seed || 1);
        /* No scoop out here: every hazard on this course is an inlay, and an
           inlay is laid into ground that is drawn underneath it (see the note
           in `scoop`). But a bunker does take the dunes, the same rule
           `inlay` keeps: sand lying on the country it was cut into, rather
           than a flat plate laid across the top of it with one edge buried
           wherever a dune's tail runs under. A green does not — it carries
           the cup, and is kept flat instead.

           An inlay is written `[cx, cz, r, kind, rz]` and laid with `inlay`,
           which reads the level off the ground under it: the course is no
           longer all at one height (two of its tees are up in the dunes and
           one green is on a shelf), and a disc told its height by hand is a
           second copy of the height field. */
        var lay = spec.inlays || [], out = [];
        // The green and its contours first, so the bunkers beside it take them.
        if (T) {
            out.push(tourGreen(pads, T.x, T.z, T.rx, T.rz, T));
            bumps = bumps.concat(T.bumps);
        }
        for (i = 0; i < lay.length; i++) {
            d = lay[i];
            if (d.length !== undefined) {
                out.push(inlay(pads, d[0], d[1], d[2], d[3], d[4]));
                continue;
            }
            if (d.kind !== 'green') d.bumps = bumps.slice();
            out.push(d);
        }
        return pads.concat(out);
    }

    /* Banks of whin (gorse): shrubs packed into ovals, [cx, cz, rx, rz, n]
       each, on the rough only. Every other shrub is scenery out of bounds;
       these stand in play, so each has a solid of its own inside it (an
       'unseen' wall) and a ball that goes in stops. Returns the walls for the
       hole's `extra` and the shrubs for `dressWhin` once it is built. */
    function whin(pads, lobes, seed) {
        var P = G3.physics, on = { pads: pads }, rnd = seeded(seed), shrubs = [];
        function rough(x, z) { var s = P.surfaceTop(on, x, z); return s && s.pad.kind === 'rough'; }
        lobes.forEach(function (L) {
            for (var t = 0, k = 0; k < L[4] && t < L[4] * 12; t++) {
                var a = rnd() * Math.PI * 2, f = Math.sqrt(rnd()), r = 0.65 + rnd() * 0.5;
                var x = L[0] + Math.cos(a) * L[2] * f, z = L[1] + Math.sin(a) * L[3] * f, q = r + 0.3;
                if (!rough(x, z) || !rough(x + q, z) || !rough(x - q, z) || !rough(x, z + q) || !rough(x, z - q)) continue;
                if (shrubs.some(function (o) { return Math.hypot(o.x - x, o.z - z) < (o.r + r) * 0.62; })) continue;
                shrubs.push({ kind: 'shrub', x: x, z: z, r: r, yaw: 0, variant: Math.floor(rnd() * 3), seed: Math.floor(rnd() * 1e6) });
                k++;
            }
        });
        return { shrubs: shrubs, walls: shrubs.map(function (o) {
            var s = o.r * 1.3, w = wall(o.x - s / 2, o.z - s / 2, s, s, o.r + 0.3, { base: -0.3, kind: 'unseen' });
            w.seat = 0.3;
            return w;
        }) };
    }
    function dressWhin(h, bank) {
        // What the hole grew there already gives way to it.
        h.dressing = (h.dressing || []).filter(function (d) {
            return !bank.shrubs.some(function (o) { return Math.hypot(o.x - d.x, o.z - d.z) < o.r + (d.r || 0.6); });
        }).concat(bank.shrubs);
        return h;
    }

    /* A row of clearings along a line, for the dune field to stay out of. A
       burn's banks have to stand above its water: a hollow running down to
       the edge of one would sit below the surface and read as a hole in the
       world, so the dunes are kept off the whole length of it. */
    function banks(x0, x1, z, r) {
        var out = [], n = Math.max(1, Math.ceil((x1 - x0) / r)), i;
        for (i = 0; i <= n; i++) out.push(keep(x0 + (x1 - x0) * i / n, z, r));
        return out;
    }

    /* Burnside's burn, shared by its ground (flattened along it) and its water. */
    var BURNSIDE_BURN = [[53.5, 18], [45, 21.5], [37, 19.5], [30.5, 23], [27.2, 30], [28.2, 37],
                         [32.5, 41.2], [40, 42.6], [47, 41], [53.5, 43.5]];

    var AITS = { x: 24, z: 34, r: 8.4, px: 33.5, pz: 46, pr: 6.4, nx: 29, nz: 40.5, bank: 4.0, shore: 0.9, slope: 2.0, hole: 3.8, g: 4.4, gz: 4.2, tee: 13, up: 2.4, cx: 34.3, cz: 47.1 };
    // The Whins' ring of stones, and the pair the rift lets go over: `out` is the way the ball leaves them.
    // The tall ones and their lintels are at the back and the side towards the tee is open, so a drive can come down inside.
    var RING = { x: 37.8, z: 43.4, R: 4.5, r: 1, tx: 36, tz: 58, out: -0.2, gates: [[0, 1], [2, 3], [8, 9]], stones: [
        [-0.3, 3.5, 1.05], [0.27, 3.4, 1.0], [0.86, 2.9, 1.0], [1.4, 2.8, 0.95], [1.95, 1.9, 1.0], [2.44, 1.2, 0.85],
        [-2.5, 1.35, 0.95], [-2.0, 2.3, 0.9], [-1.45, 2.7, 1.0], [-0.9, 2.8, 1.05]
    ] };
    var PAIR = { x: 36, z: 57, R: 2.3, stones: [[-1.5, 2.5, 0.9], [1.7, 2.1, 0.95]] };
    var whinstone = function () { return [
        (function () {
          var ground = moor({
            tee: { x: 31, z: 5 }, seed: 4101, n: 60,
            area: { x: 3, z: 3, w: 56, d: 93 },
            r: 5, rMax: 11, grad: 0.21,
            /* The ring's floor is a dish, so what lands inside it goes down
               the middle. The tee is up on a dune to see over. */
            bumps: [knob(RING.x, RING.z, 5.2, -1.05), mesa(31, 5, 2.6, 7, 1.4)],
            strips: [
                [28, [21, rgh], [20, fwy], [21, rgh]],
                [21, [16, rgh], [28, fwy], [18, rgh]],
                [13, [18, rgh], [22, fwy], [22, rgh]],
                [3, [62, rgh]],
                [{ d: 3, sz: 0.45, reach: [2.8, 1.8] }, [62, rgh]],
                [{ d: 3, sz: 0.1 }, [62, rgh]],
                [18, [21, rgh], [20, fwy], [21, rgh]],
                [10, [62, rgh]]
            ],
            flat: [keep(34, 79, 7.5), keep(RING.x, RING.z, 8), keep(RING.tx, RING.tz, 5), keep(31, 36, 5),
                   keep(25.5, 46, 3), keep(28.5, 74, 3.2)],
            /* A false front (PLAN.md §0): the back two thirds is a proud
               plateau with the pin on it, and the front third falls back
               towards the bank the ball has just climbed. A shoulder on
               the left turns a putt from that side. */
            green: { x: 34, z: 80.4, rx: 5.9, rz: 5.2, seed: 4111, bumps: [
                terrace(33.4, 82.8, 2.2, 5.2, 0.42), knob(40.6, 79.4, 3.0, 0.15)
            ] },
            inlays: [
                [24.5, 44, 1.9, snd],
                [28.5, 49, 1.6, snd],
                [28.3, 73.2, 1.9, snd, 1.2]
            ]
          });
          var bank = whin(ground, [
              // Down both sides of the landing, and up the bank either side of
              // the way in, so the approach is played through a gap in it.
              [12.5, 36, 2.6, 8, 16], [49, 38, 2.4, 9, 16],
              [21, 68, 5, 2.2, 14], [45.5, 68, 4.2, 2.2, 11],
              [19, 81, 2.2, 6, 10], [46, 83, 2.4, 6, 10], [33, 91.5, 9, 1.8, 14]
          ], 4127);
          function level(x, z) { return G3.physics.surfaceTop({ pads: ground }, x, z).y; }
          return dressWhin(build({
            /* The opener, with no water on it. A ring of standing stones is in
               the left of the landing with a rift on its floor, and what goes
               down it falls out of the sky over the two stones short of the
               green: a drive into the ring leaves a pitch where a drive past
               it leaves a long second. The stones stand close, so a ball a
               yard out is knocked anywhere. The wide side is the right, past
               two pots. The green stands on a shelf up a bank of rough, and
               anything short runs back down it. */
            name: 'The Whins', par: 4, open: true,
            blurb: 'A ring of standing stones with a rift in its floor. Drop your drive inside and it falls out of the sky by the green. Miss, and the stones have it. Or go past on the right.',
            pads: ground,
            extra: bank.walls.concat(henge(RING, level), henge(PAIR, level)),
            warps: [Object.assign(pipe(RING.x, RING.z, RING.tx, RING.tz, RING.out, 1.0), { pace: 2.6, sky: 5, size: 2.1 })],
            fence: widen({ x: 12, z: 4, w: 34, d: 89 }, 6, 6),   // wider since v1.234.0
            aim: { x: RING.x, z: RING.z },
            tee: { x: 31, z: 5 }, cup: { x: 33, z: 82 }
          }), bank);
        })(),
        (function () {
          /* v1.628.0 (the owner: "too short or driver is too long"): the
             green has gone forty-four units further off, and between it and
             the burn is a blowout, a hollow of bare sand a full drive comes
             down in, with a whirlwind that goes to and fro along it. A ball
             in the sand waits for it, goes up in it and is thrown out over
             the dunes, a pitch short of the bowl. */
          var WIND = { x0: 22.5, x1: 35.5, z: 49.4, every: 8.5, tx: 26.5, tz: 81, ty: 0.4, fly: 2.1, lean: 1 };
          /* The burn comes in from the left stakes early, slants up through
             the landing and turns away up the right, so the further right
             the drive the longer the carry. */
          var line = [[57, 23.5], [48, 25.5], [41, 30.8], [35, 35.4], [28, 37.4], [21, 37.8], [15, 40.5], [10.5, 46], [2, 50]];
          var ground = moor({
                tee: { x: 30, z: 10 }, seed: 3313, n: 84,
                area: { x: 3, z: 3, w: 54, d: 122 },
                r: 5, rMax: 10, grad: 0.20,
                strips: [
                    [24, [16, rgh], [24, fwy], [20, rgh]],
                    [36, [60, rgh]],
                    [30, [17, rgh], [19, fwy], [24, rgh]],
                    [38, [60, rgh]]
                ],
                flat: [keep(28, 106, 13), keep(22, 49.4, 5), keep(29, 49.4, 5), keep(36, 49.4, 5), keep(46.5, 45, 4), keep(33.8, 94.6, 4), keep(22.6, 92.5, 4),
                       keep(30, 20, 8), keep(29, 30, 6), keep(28, 66, 5), keep(26, 78, 5)]
                    .concat(line.map(function (q) { return keep(q[0], q[1], 5); })),
                /* The bowl is authored rather than scattered: a ring of humps
                   standing round the green, close enough to run together into
                   one rim and far enough out that none of their tails reaches
                   the green itself. The one in front is left out, for the flag to
                   show from the tee. The tee stands on a dune, so the burn and
                   the sand both show from it. */
                bumps: ring(28, 106, 12.5, 6.5, 1.3, 8).filter(function (b, i) { return i !== 6; }).concat([mesa(30, 10, 2.7, 8, 3.4), trough(16, 58, 40, 57, 4.4, 0.8), hill(13, 48, 6, 1.5), hill(45, 50, 6, 1.4)]),
                /* Two hollows with a ridge between them, on the slant: the
                   bowl feeds a ball in, but only one side has the pin. */
                green: { x: 28, z: 106, rx: 5.9, rz: 5.8, seed: 3331, wild: 0.03, bumps: [knob(32.9, 109.1, 3.8, -0.30),
                    spine(31.7, 101.3, 24.5, 110.9, 2.9, 0.24)
                ] },
                inlays: [[29, 49.4, 9.2, snd, 3.3], [33.8, 94.6, 2.2, snd, 1.5], [22.6, 92.5, 2.0, snd, 1.5]]
          });
          return build({
            name: 'The Punchbowl', par: 4, open: true,
            blurb: 'A whirlwind goes to and fro over the sand past the burn. Drive into the sand and it picks your ball up and throws it on over the dunes. The green is in a bowl, with a ridge through it.',
            pads: ground,
            water: [pond(ground, burn(line, 2.1, 1.2, 3319))],
            whirl: Object.assign({ y: G3.physics.surfaceTop({ pads: ground }, 29, 49.4).y }, WIND),
            fence: widen({ x: 12, z: 4, w: 36, d: 118 }, 6, 6),   // wider since v1.234.0
            tee: { x: 30, z: 10 }, cup: { x: 24.7, z: 103.6 }
          });
        })(),
        build({
            /* The hole that used to be here was called Stake and Ditch and it
               was a corridor: one strip of fairway, a bunker either side and
               a boundary drawn tight down the right, which made the whole hole
               a rule rather than a piece of ground. So the stakes stayed and
               the ground arrived. `massif` puts a whinstone dune the size of a
               hill down the right of it — the rock the course is named for,
               and the reason there are outcrops on the crest of it — and the
               boundary runs along the foot, which makes the two halves of the
               hole one question instead of two.

               A dune this size cannot be flown and is not meant to be: nothing
               in the bag gets above about three units, so four and a half of
               sandhill is a thing you go round. What it does instead is throw
               anything that lands on its flank straight back down — into the
               fairway if you were lucky and over the line if you were not.
               The green is the longest and thinnest on the
               course, threaded between a bunker either side: the approach
               is a question of line rather than of length. */
            name: 'The Sandhill', par: 4, open: true,
            blurb: 'One great sandhill in the middle with a face of blown sand. Go round it on either side, short of the pot bunker, or fly it. Then a long thin green between two bunkers.',
            pads: moor({
                tee: { x: 15, z: 3 }, seed: 7717, n: 46, multi: true, z0: -8,
                area: { x: 3, z: 3, w: 52, d: 78 },
                r: 5, rMax: 10, grad: 0.21,
                /* v1.557.0: the dune the hole is named for stood out of the
                   picture, and what you saw was a flat lawn. Now a second one
                   stands on the line, where the drives finish, its face to the
                   tee blown out to sand. The fairway parts round it: narrow
                   down the right, wider down the left, a pot at the end of
                   each. The tee is up on a dune, so the flag shows over it. */
                bumps: massif(41, 37, 13.5, 3.8, 6).concat([hill(15.6, 43.2, 8.6, 1.45), hill(20.8, 45.2, 5.2, 1.0), hill(11.6, 46.4, 5.2, 0.5), mesa(15, 3, 2.4, 7.6, 2.8)]),
                strips: [
                    [16, [58, rgh]],
                    [23, [7, rgh], [19, fwy], [32, rgh]],
                    [21, [2, rgh], [6, fwy], [14, rgh], [9, fwy], [27, rgh]],
                    [22, [7, rgh], [15, fwy], [36, rgh]],
                    [10, [58, rgh]]
                ],
                flat: [keep(41, 37, 14), keep(16, 43, 9), keep(5, 43, 5), keep(27, 43, 5), keep(15, 64, 8),
                       keep(20, 59, 3), keep(9.8, 63.5, 3)],
                /* Long and thin still, with a swale across the waist (the
                   Biarritz): on the wrong half, the putt goes down and up. */
                green: { x: 15, z: 64.5, rx: 3.3, rz: 6.4, seed: 7741, wild: 0.05, bumps: [
                    spine(10.6, 61.6, 19.4, 63.4, 3.4, -0.27), knob(11.4, 70.2, 3.0, 0.2)
                ] },
                inlays: [
                    [15, 3, 1.9, fwy],
                    [15.4, 38.4, 4.2, snd, 2.2],
                    [5.2, 45.6, 1.5, snd, 1.3],
                    [25.6, 41.4, 1.5, snd, 1.2],
                    [20.4, 58.6, 1.6, snd, 1.3],
                    [9.3, 63.5, 1.4, snd, 1.9]
                ]
            }),
            extra: [].concat(
                crags(41, 37, 5, 7, 7717, { s: 1.6, h: 1.2 }),
                crags(30, 22, 4, 4, 7727, { s: 1.2, h: 0.9 })
            ),
            fence: { x: -2, z: -4, w: 36, d: 84 },
            tee: { x: 15, z: 3 }, cup: { x: 15.4, z: 68.2 }
        }),
        (function () {
          var ground;
          return build({
            /* A dogleg right round the pool where the burn widens, off a tee
               on top of a dune three units high. The fairway runs north off
               the dune and turns hard right along the top to the green, and
               the inside of the corner is the pool: go up the left and round,
               or carry as much of the water as you dare and come down in the
               rough beyond it, a club nearer the flag. The stakes run round
               the back of the pool, so there is no way round it on the right —
               the corner is water or it is the long way.

               The height is a hump under the tee rather than a raised row. A
               row is the width of the property, and a links tee lifted on one
               is a tabletop across the whole hole with a bank down three sides
               of it; a dune is a dune. The fall off its face is what buys the
               carry, and the carry is what puts the pool in reach at all. */
            name: 'Burnside', par: 4, open: true,
            blurb: 'Off a tee up in the dunes and hard right round a winding burn. Go the long way round, or carry it across the corner — it is waiting again short and right of the green.',
            pads: ground = moor({
                tee: { x: 13, z: -8 }, seed: 2237, n: 50, z0: -18,
                area: { x: 3, z: -3, w: 58, d: 79 },
                r: 5, rMax: 10, grad: 0.21,
                bumps: [hill(13, -8, 9.5, 3)],
                strips: [
                    [12, [64, rgh]],
                    [12, [64, rgh]],
                    [15, [6, rgh], [14, fwy], [44, rgh]],
                    [12, [6, rgh], [14, fwy], [44, rgh]],
                    [10, [6, rgh], [14, fwy], [44, rgh]],
                    [16, [6, rgh], [44, fwy], [14, rgh]],
                    [4, [10, rgh], [30, fwy], [24, rgh]],
                    [16, [64, rgh]]
                ],
                flat: [keep(13, 4, 10), keep(41, 54, 7),
                       keep(39, 32, 3.2), keep(10, 52, 3.4), keep(34.4, 49.6, 3)].concat(
                       BURNSIDE_BURN.map(function (q) { return keep(q[0], q[1], 4.2); })),
                /* A turtleback: the flat top holds the pin and everything
                   round it sheds, towards the burn short and right too. */
                green: { x: 41, z: 54.6, rx: 5.9, rz: 5.2, seed: 2251, bumps: [
                    terrace(41.8, 55.2, 1.7, 5.0, 0.4)
                ] },
                inlays: [
                    [39, 32, 1.8, snd],
                    [10, 52, 2.0, snd],
                    [34.4, 49.6, 1.5, snd]
                ]
            }),
            /* The burn through the corner (v1.359.0; the owner on the creek
               round this hole: "That should be part of maps design instead
               of just being background decor"). It was a pool; now it is the
               burn itself, in from the east stakes, winding west across the
               inside of the dogleg, turning north up the right of the
               fairway and back east short and right of the green. Cut the
               corner and you carry it once off the tee; the approach from
               the left side of the elbow has it all along the right. */
            water: [pond(ground, burn(BURNSIDE_BURN, 1.9, 1.1, 2241))],
            extra: [].concat(
                // On the island the burn bends round, clear of its banks.
                crags(46.5, 31, 3.2, 6, 2237, { s: 1.3, h: 1.0 })
            ),
            fence: [{ x: 3, z: -15, w: 51, d: 80 }],
            tee: { x: 13, z: -8 }, cup: { x: 41.8, z: 55.2 }
          });
        })(),
        (function () {
          /* Two aits in one burn, the pin on the little one (v1.472.0; the
             owner's 3/10: "Too easy and short", when it was one round island
             and one 7 iron). From a dune thirty-four units off both show:
             fly it all the way to the little one, or land on the big one and
             pitch across the neck. The bot with hands 1.88 → 2.38.

             Each island is a disc of its own standing 0.45 above the ground
             the ring is cut into, rather than ground the ring was cut round.
             A pond is drawn and drowned as its bounding box (anything in it
             and below the surface is wet), and the box of a ring covers its
             middle: on level ground the cup's floor would be under the water
             and a holed putt a splash. Up on its own disc the whole cup is
             above the surface, and the island's bank drops straight into the
             burn, which is what the bank of an ait does.

             The ground outside the burn is kept flat: a hollow beside the
             water would sit below its surface and look like a hole in the
             world. */
          var ring = [], k, ground, A = AITS;
          /* It was a drum with a bare side until v1.523.0. Now the disc runs
             `shore` further out and its rim is drawn down a hand's breadth
             under the ground there, so the grass goes over the edge and down
             to the water. A true circle, for a rim that wandered in from that
             ring (shapeDisc) would stand clear of the ground again. `mound` is how wide that bank
             is, for tests.html: where it crosses the ground is not a step. */
          function ait(x, z, r) {
              var R = r + A.shore, d = pad(x - R, z - R, 2 * R, 2 * R, 0.45, rgh);
              return Object.assign(d, { r: R, stands: true, mound: A.slope, bumps: [channel(x, z, R, A.slope, -0.62)] });
          }
          // The burn's line: BANK out from the pair of them, seen from the neck.
          for (k = 0; k <= 22; k++) {
              var t = -k / 22 * Math.PI * 2, ux = Math.sin(t), uz = -Math.cos(t), d = 30;
              while (d > 1 && [[A.x, A.z, A.r], [A.px, A.pz, A.pr]].every(function (q) {
                  return Math.hypot(A.nx + ux * d - q[0], A.nz + uz * d - q[1]) > q[2] + A.bank;
              })) d -= 0.1;
              ring.push([A.nx + ux * d, A.nz + uz * d]);
          }
          var big = ait(A.x, A.z, A.r), small = ait(A.px, A.pz, A.pr), H = A.hole;
          var green = circle(A.px, A.pz, A.g, grn, 0.45, A.gz);
          /* A saddle: a knob front left and another back right, both dying
             out inside the island's rim. The pin is in the gap. */
          sculptGreen([small], green, [knob(A.px + 2.9, A.pz - 2.2, 2.6, 0.2), knob(A.px - 2.9, A.pz + 2.2, 2.6, 0.2),
                                      knob(A.px - 1.7, A.pz - 2.0, 2.5, 0.18)], small);
          return build({
            name: 'The Ait', par: 3, open: true,
            blurb: 'Two islands in a burn, and the pin is on the little one. Fly it all the way, or land on the big one and pitch across the neck.',
            pads: ground = moor({
                tee: { x: 26, z: A.tee }, seed: 6421, n: 26,
                area: { x: 3, z: 3, w: 46, d: 64 },
                r: 4.5, rMax: 9, grad: 0.22,
                /* The ground stops under the little ait — a square inside its
                   disc, and the green inside the square — so the green is
                   laid into the island and nothing else. */
                strips: [
                    [18, [12, rgh], [28, fwy], [12, rgh]],
                    [A.pz - H - 18, [52, rgh]],
                    [2 * H, [A.px - H, rgh], [2 * H, null], [52 - A.px - H, rgh]],
                    [70 - A.pz - H, [52, rgh]]
                ],
                bumps: [mesa(26, A.tee, 3.4, 6.5, A.up)],     // the tee's dune, so both islands show
                flat: [keep(A.nx, A.nz, 24)]
            }).concat([big, small, green]),
            water: [pond(ground.filter(function (p) { return !p.stands && !p.inlay; }),
                         burn(ring, 2.5, 1.3, 6427))],
            fence: widen({ x: 8, z: 4, w: 36, d: 60 }, 4, 4),
            tee: { x: 26, z: A.tee }, cup: { x: A.cx, z: A.cz }
          });
        })(),
        (function () {
          var ground;
          return build({
            /* A three-shotter that turns left at the point. Two pots wait in
               the landing ground with the stakes close on the right, and the
               inside of the elbow is a pool lying in country that is not the
               golf course. From the drive the second is the wager: up the
               fairway and round the corner, which leaves a long third, or
               across the end of the pool to the far fairway, which leaves a
               pitch if it gets over. The green is out on the point itself,
               with a long bunker across its front and the water close behind
               it, so the third has to be flown and stopped. */
            name: 'Elbow Point', par: 5, open: true,
            blurb: 'Hard left at the point, round a pool in the elbow. Go round, or carry the end of it with the second — then a green between the sand and the water.',
            pads: ground = moor({
                tee: { x: 60, z: 8 }, seed: 5519, n: 70,
                area: { x: 3, z: 6, w: 74, d: 85 },
                r: 5, rMax: 11, grad: 0.20,
                strips: [
                    [4, [80, rgh]],
                    [26, [50, rgh], [18, fwy], [12, rgh]],
                    [24, [52, rgh], [16, fwy], [12, rgh]],
                    [4, [50, rgh], [18, fwy], [12, rgh]],
                    [14, [22, rgh], [46, fwy], [12, rgh]],
                    [4, [30, rgh], [30, fwy], [20, rgh]],
                    [18, [80, rgh]]
                ],
                flat: [keep(42, 42, 15), keep(16, 67, 10.5), keep(27, 67, 7),
                       keep(35, 67, 5), keep(56, 38, 3.2), keep(64, 42, 3)],
                /* Two tiers across the line in: the near one is where a pitch
                   over the bunker stops, and the pin is up on the far one with
                   the water behind it. */
                green: { x: 27, z: 67.2, rx: 5.8, rz: 5.4, seed: 5531, bumps: [
                    terrace(23.2, 68.8, 2.8, 4.8, 0.38), knob(31.4, 61.8, 3.0, 0.2)
                ] },
                inlays: [
                    [35.8, 67, 1.5, snd, 4.2],
                    [56, 38, 1.8, snd],
                    [64, 42, 1.6, snd]
                ]
            }),
            // The pool in the elbow and the water behind the green, each a
            // hollow kept a unit and more off the mown line.
            water: [
                pond(ground, mere(41.5, 41.5, 5.4, 8.8, 2.4, 5523)),
                pond(ground, mere(15.2, 67, 3.1, 7.8, 2.3, 5527))
            ],
            extra: [].concat(
                crags(22, 32, 6, 7, 5519, { s: 1.5, h: 1.1 }),
                crags(28, 84, 3, 4, 5521, { s: 1.2, h: 0.9 })
            ),
            fence: [
                { x: 46, z: 2, w: 28, d: 79 },
                { x: 8, z: 54, w: 66, d: 27 }
            ],
            // Up the fairway, not across the pool at the flag.
            aim: { x: 58.5, z: 44 },
            tee: { x: 60, z: 8 }, cup: { x: 24.4, z: 68.4 }
          });
        })()
    ]; };


    /* ── crazy golf, the second of three: Pinball Parlour ─────────────────

       The first course on the list that is not trying to be a golf course at
       all. Everything else here — even Windmill Works with its blades — is
       laid out as a lane you play *down*: aim, judge the pace, allow for the
       one thing in the way. A pinball table is the opposite proposition. The
       obstacles are not between you and the cup, they *are* the route, and the
       right shot is often the one fired at a post rather than at the flag.

       That is what `bumper` is for, and it is the only new piece of vocabulary
       the course needed. Everything else is a wall, a ramp and a gate that the
       first seven courses already had — which is the point: crazy golf is not
       a different engine, it is the same one with the aiming taken away.

       Since v1.126.0 the course is played in the order of what each table
       adds, one piece at a time: the chute and three bumpers, then banks and
       rubber posts, then both round a block of bumpers you bank into, then
       height, then bats that move, and the finisher with a hole in the table
       and all the rest. */

    /* The room round a table: uprights along both sides on the basement
       floor, facing in, and a marquee over the far end with the hole's name
       on it. Every hole on the Parlour wears it, so the course is a room
       rather than six tables floating in the dark (the owner: "there is no
       fun decor or props"). `kinds` is what stands along the walls, taken in
       turn, so each room is furnished differently and six holes are six
       rooms. */
    function arcadeRoom(W, L, text, seed, kinds) {
        var out = [], k, n = Math.max(2, Math.round(L / 4.5)), v = seed || 0;
        var ks = kinds || [cabinet];
        for (k = 0; k < n; k++) {
            var z = 2.5 + k * (L - 4) / (n - 1);
            out.push(ks[k % ks.length](-1.5, z, { yaw: Math.PI / 2, scale: 1.3, variant: (v + k) % 4 }));
            out.push(ks[(k + 1) % ks.length](W + 1.5, z, { yaw: -Math.PI / 2, scale: 1.3, variant: (v + k + 2) % 4 }));
        }
        if (text) out.push(marquee(W / 2, L + 1.6, { w: 3.4, scale: 1.5, text: text }));
        return out;
    }

    /* Eight Ball (parlour 1): the table, its pockets, the rack and the eight,
       which lies `over` short of the cup on the line from the tee. */
    var POOL = {
        w: 7.4, d: 12.6, tx: 5.0, tz: 1.9, cx: 0.85, cz: 11.75, rx: 3.1, rz: 5.6, over: 0.95, r: 0.4 };
    POOL.cloth = function () {
        var p = pad(0, 0, POOL.w, POOL.d), e = 0.62, far = POOL.w - e;
        p.tint = 0x1f7a55;
        p.voids = [[e, e], [far, e], [0.42, POOL.d / 2], [POOL.w - 0.42, POOL.d / 2], [far, POOL.d - e]].map(function (v) {
            return { x: v[0], z: v[1], r: POOL.r };
        });
        return p;
    };
    POOL.rack = function () {
        var out = [], g = 0.405, n = [1, 11, 3, 6, 14, 5], row, k;
        for (row = 0; row < 3; row++) {
            for (k = 0; k <= row; k++) out.push(poolBall(POOL.rx + (k - row / 2) * g, POOL.rz + row * g * 0.87, n[out.length]));
        }
        var dx = POOL.tx - POOL.cx, dz = POOL.tz - POOL.cz, L = Math.sqrt(dx * dx + dz * dz);
        out.push(poolBall(POOL.cx + dx / L * POOL.over, POOL.cz + dz / L * POOL.over, 8));
        return out;
    };

    var parlour = function () { return [
        build({
            /* The other table in the room: pool. Six balls in a rack to break
               and an eight sitting over the pocket the pin is in, all of them
               loose (physics.js, "loose balls").

               The rack stands on the line to the pin, so a putt at the flag
               is the break: off they go, and the way is open or it is not.
               The ace is a pool shot: off the side rail past the rack, on to
               the eight, and both of them down. The other five pockets are
               holes in the table, so a ball let loose there is a stroke.

               To v1.555 this was Rollover Lane, two ramps with a lamp before
               each (the owner, 6: "A bit uninspiring"). */
            name: 'Eight Ball', par: 3,
            blurb: 'The pin is in the corner pocket, behind the rack. Break it up, or go off the side rail past it: the eight ball first, and yours after it. Stay out of the other pockets.',
            pads: [POOL.cloth()],
            loose: POOL.rack(),
            decor: arcadeRoom(POOL.w, POOL.d, 'EIGHT BALL', 0),
            tee: { x: POOL.tx, z: POOL.tz }, cup: { x: POOL.cx, z: POOL.cz }
        }),
        (function () {
            /* The table the slingshots are named for, and the first on the
               course with something on it that gives the ball pace instead
               of only taking it away.

               It was two banks set across the table as a V with a post in the
               throat (v1.70.0 to v1.132.0), and nothing on it was ever an
               ace: a bank only hands back a rail's share, so every line off
               one died short of anything. Now the two are slingshots — a
               triangle of rubber with a kicker behind the face
               (courses.slingshot, physics.collideWalls) — up at the far end in
               the corners, and the pin is back down beside the tee, behind a
               wall that runs up the middle of the table from the near rail.

               So the way to the pin is away from it. A firm putt up the left
               lane into the left slingshot's face is fired back across the
               table, round the end of the wall and down the right side; the
               kick is the pace, and how firmly it was met is how far down the
               lane it comes. The safe way is two putts round the end of the
               wall, short of the kickers — and a putt round it struck too hard
               reaches the right one, which fires it back across the top. A
               putt at the flag hits the wall.

               v1.476.0 (the owner, 6: "Ok but so easy"): two drains, one
               between the kickers for a putt round the wall that is too
               firm, one past the pin for a kick that is. That is the table he
               gave an eight. v1.541.0 put a chain of four kickers up the
               table in its place ("I think this is worse", 6), and v1.560.0
               put this one back. */
            var W = 8, L = 12, p = pad(0, 0, W, L);
            p.round = { nw: 3, ne: 3, sw: 1.8, se: 1.8 };
            p.voids = [{ x: SLING.dx, z: SLING.dz, r: SLING.dr }, { x: SLING.ex, z: SLING.ez, r: SLING.er }];
            var lamps = [], k, yaw = Math.atan2(4.3, -2.5);
            // The chase from the left kicker's face to the pin.
            for (k = 0; k < 4; k++) {
                lamps.push(lamp(1.9 + k * 0.95, 8.3 - k * 0.55, 0.006, { yaw: yaw, variant: 1 }));
            }
            return build({
                name: 'The Slingshots', par: 3,
                blurb: 'The pin is beside the tee and a wall is in the way. Putt up into the slingshot and it fires you back round the end of it, between two drains.',
                pads: [p],
                extra: [].concat(
                    [wall(3.8, 0, 0.4, 6, 0.62), post(4.0, 6.0, 0.4)],
                    slingshot({ x: 2.6, z: 9.4 }, { x: 0.25, z: 8.0 }, { x: 0.25, z: 9.4 }),
                    slingshot({ x: W - 0.25, z: 8.0 }, { x: W - 2.6, z: 9.4 }, { x: W - 0.25, z: 9.4 })
                ),
                decor: lamps.concat(arcadeRoom(W, L, 'SLINGSHOTS', 3, [claw, jukebox])),
                tee: { x: 2, z: 1.4 }, cup: { x: SLING.cx, z: SLING.cz }
            });
        })(),
        (function () {
            /* Skee-ball, the arcade's other rolling game: up the hump at the
               end of the lane and through the air on to the board. A raised
               ring stands round the cup, so a ball that comes down inside it
               stays, and one that comes down short or long has the ring to
               get over. A second, bigger ring beside it catches a ball off
               the line and leaves a putt. The bank behind sends a long one
               back, and a much too long one goes over the end of it. A ball too soft for the gap drops in the gutter, and from
               there the board is a plain putt up a slope.

               Drop Targets stood here until v1.586.0: three sliding targets
               across the pin (4/10 before that: "Weird. No way to ace?").
               Puttshack has a hole like it, a ramp into beer pong cups. */
            var S = SKEE, W = S.W, cx = W / 2, z1 = S.lane + S.run, zb = z1 + S.gap, zs = zb + S.up, zk = zs + S.shelf, y = S.y;
            var shelf = pad(0, zs, W, S.shelf, y), cz = zs + S.cz, px = cx + S.cx;
            shelf.res = 0.2;
            shelf.bumps = [channel(px, cz, S.R, S.r, S.lip), channel(cx + S.bx, zs + S.bz, S.bR, S.r, S.lip)];
            var lamps = [], k;
            for (k = 0; k < 4; k++) {
                // Along the line from the tee to the pin.
                lamps.push(lamp(cx + S.tx + (S.cx - S.tx) * (1.2 + k * 0.7) / (cz - 1.4), 2.6 + k * 0.7, 0.006, { yaw: Math.atan2(S.cx - S.tx, cz - 1.4), variant: 1 }));
            }
            var h = build({
                name: 'Skee-Ball', par: 3,
                blurb: 'Roll it up the hump and it flies on to the board. The yellow ring keeps it by the pin. Too soft lands in the gutter, and too hard goes over the end.',
                pads: [
                    pad(0, 0, W, S.lane),
                    pad(cx - 1.3, S.lane, 2.6, S.run, 0, 'green', 0, S.rise / S.run),
                    pad(0, z1, W, S.gap, -0.02),
                    pad(0, zb, W, S.up, 0, 'green', 0, y / S.up),
                    shelf,
                    pad(0, zk, W, S.back, y, 'green', 0, S.bank / S.back)
                ],
                decor: lamps.concat(arcadeRoom(W, zk + S.back, 'SKEE-BALL', 0)),
                gaps: [rect(cx - 1.3, z1 - 0.3, 2.6, 0.6), rect(0, zb - 0.3, W, 0.6), rect(0.3, zk + S.back - 0.3, W - 0.6, 0.6)],
                tee: { x: cx + S.tx, z: 1.4 }, cup: { x: px, z: cz }
            });
            h.hoops = [{ x: px, z: cz, r: S.R, color: 0xffd23c }, { x: cx + S.bx, z: zs + S.bz, r: S.bR, color: 0xe8483a }];
            return h;
        })(),
        (function () {
            /* The magnet: a strip let into the table that carries a soft ball
               round the drain in the middle of it (`magnets`, physics →
               magnet strips). The pin is straight up the table from the tee
               and the drain is between them, so a putt at the flag goes down
               it. The strip leaves the tee's foot on the slant, runs up the
               west side of the drain and turns in at the top towards the pin:
               a ball struck soft along it is taken round both corners and let
               go at the end on the strip's own line, and the weight is the
               whole question — too firm and it flies off a corner, into the
               drain or the rail; too soft and it stops on the strip short of
               the end. The safe way is round the east side of the drain, off
               the rail, in two.

               A bumper stands across the bank off the east rail, which aced
               0.18% with no magnet at all; with it, the magnet is the ace:
               0.21%, and 0.06% with the strip switched off.

               v1.476.0 (the owner, 7: "The magnetic strip have to be Smooth.
               And harder to start."): the strip is one curve (`magnetCurve`)
               and starts well off the tee, so the ball has to be rolled on
               to it. v1.547.0 (the owner, 4: "Can you ace it?"): the pin
               stands nearer the line the strip lets go on, so twice as many
               putts along it drop as did.

               Two Ramps stood here (v1.70.0–v1.293.0): a shallow ramp and a
               steep one with a sand drain between, on the course's plainest
               rectangle. */
            var W = 8, L = 14, cx = 4;
            var p = pad(0, 0, W, L);
            p.round = { nw: W / 2, ne: W / 2, sw: 2, se: 2 };
            p.voids = [{ x: MAGNA.dx, z: MAGNA.dz, r: MAGNA.dr }];
            return build({
                name: 'Magna Save', par: 3,
                blurb: 'A drain between you and the pin, and a magnet strip round it. Putt soft along the strip and it carries you round; firm and it lets go.',
                pads: [p],
                magnets: magnetCurve([[MAGNA.sx, MAGNA.sz], [MAGNA.wx, 5.6], [MAGNA.wx, 8.4], [MAGNA.ex, MAGNA.ez]], MAGNA.pull),
                extra: [bumper(MAGNA.bx, MAGNA.bz)],
                decor: arcadeRoom(W, L, 'MAGNA SAVE', 1, [jukebox, cabinet]),
                tee: { x: cx, z: 1.4 }, cup: { x: MAGNA.cx, z: MAGNA.cz }
            });
        })(),
        (function () {
            /* A pinball table, with a player on the buttons: a tap anywhere
               fires both bats (physics.tapAt; the bot's fire by themselves),
               for as long as the ball rolls. The putt is the plunger. It goes
               up the lane on the right, round the top and comes down the
               table, which runs down to the bats (`pad.tilt`), and from there
               one stroke lasts for as long as the ball is kept out of the
               drain between them. The pin is in a saucer up the middle, in a
               cup of rubber open towards the bats, and the saucer is level: a
               ball that stops in it is a putt.

               Up to v1.561 the bats fired on a clock and the ball was putted
               past them (the owner, 6: "Ok but too easy or weird"). */
            var B = BATS, W = B.W, L = B.L, p = pad(0, 0, W, L, 0, 'wood'), mid = (B.hl + B.hr) / 2;
            p.round = { nw: W / 2 - 0.01, ne: W / 2 - 0.01, sw: 0.5, se: 0.5 };
            p.tilt = { x: 0, z: -B.tilt };
            // Under the bats it runs across to the plunger instead.
            var back = pad(0, 0, W, B.lz, 0, 'wood');
            back.round = { sw: 0.5, se: 0.5 };
            back.inlay = true;
            back.tilt = { x: -B.tilt, z: -0.6 };
            var saucer = pad(B.cx - B.r, B.cz - B.r, 2 * B.r, 2 * B.r, 0, 'sand');
            saucer.r = saucer.rIn = B.r;
            saucer.inlay = true;
            saucer.tilt = { x: 0, z: 0 };
            // A magnet under it draws a slow ball in, as Magna Save's strip does.
            saucer.pull = { x: B.cx, z: B.cz, a: B.pull };
            var lamps = [], k;
            for (k = 0; k < 4; k++) lamps.push(lamp(mid, 5.0 + k * 1.0, 0.006, { yaw: 0, variant: 1 }));
            var h = build({
                name: 'The Flippers', par: 3,
                blurb: 'Pinball! Putt the ball up the lane and round the top. When it comes down, tap the screen to fire the flippers and send it up to the pin.',
                pads: [p, back, saucer],
                extra: [
                    wall(B.lane - 0.12, B.lz, 0.24, B.le - B.lz, 0.62, { base: -0.1 }),
                    flipper(B.hl + Math.cos(B.rest) * (B.len / 2 - 0.17), B.hz - Math.sin(B.rest) * (B.len / 2 - 0.17), B.len, { hinge: -1, rest: B.rest, arc: -B.arc, tap: {} }),
                    flipper(B.hr - Math.cos(B.rest) * (B.len / 2 - 0.17), B.hz - Math.sin(B.rest) * (B.len / 2 - 0.17), B.len, { hinge: 1, rest: -B.rest, arc: B.arc, tap: {} }),
                    bumper(B.b1x, B.b1z), bumper(B.b2x, B.b2z)
                ].concat(
                    // From the sides down to the bats.
                    plank(B.lane, 4.6, B.hl, B.hz + 0.1), plank(W, 4.6, B.hr, B.hz + 0.1),
                    arc(B.cx, B.cz, B.r + 0.12, -Math.PI / 2 + B.gap / 2, 1.5 * Math.PI - B.gap / 2, { t: 0.24, h: 0.55, drawn: 'rail' })),
                decor: lamps.concat(arcadeRoom(W, L, 'FLIPPERS', 2, [cabinet, claw])),
                tee: { x: 0.62, z: 1.0 }, cup: { x: B.cx, z: B.cz }
            });
            // Where the player stands at the machine: the whole table, bats nearest.
            h.stand = { px: W / 2, py: 14, pz: -7.5, tx: W / 2, ty: 0, tz: 5.6 };
            h.taps = h.walls.filter(function (w) { return w.swing && w.swing.tap; });
            return h;
            function plank(x0, z0, x1, z1) {
                return [bank((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) + 0.1, Math.atan2(z0 - z1, x1 - x0), { t: 0.24 })];
            }
        })(),
        (function () {
            /* The finisher, and what a pinball machine is really played for.
               Roll over the lamp and the ball becomes three (`split`,
               physics.js "multiball"): one straight on, one to either side
               round the rails. If any of them drops it is holed, and if none
               does the nearest one is played on. The drains along the bottom
               take the ones that come back down.

               To v1.593 it was Jackpot, an orbit round a shell (the owner,
               6/10: "Hard to ace?"). */
            var M = MULTI, W = M.W, L = M.L, D = W / 2, lamps = [], k;
            var p = pad(0, 0, W, L);
            p.round = { nw: D, ne: D, sw: 1.2, se: 1.2 };
            p.bumps = [mesa(D, M.cz, M.flat, M.flank, -M.dish)];
            p.voids = [{ x: 1.0, z: 2.2, r: M.drain }, { x: W - 1.0, z: 2.2, r: M.drain }];
            var gate = rollover(M.bx, M.bz, M.r, M.boost);
            gate.split = M.split;
            for (k = 0; k < 3; k++) lamps.push(lamp(M.tx + (M.bx - M.tx) * (k + 1) / 4.4, 1.6 + (M.bz - 1.6) * (k + 1) / 4.4, 0.006, { yaw: 0, variant: 1 }));
            var h = build({
                name: 'Multiball', par: 3,
                blurb: 'Roll over the lamp and your ball becomes three. If any of them drops you have holed it, and if none does you play the nearest one.',
                pads: [p, gate],
                extra: [bumper(M.px, M.pz), bumper(M.qx, M.qz), bumper(W - M.qx, M.qz)],
                decor: lamps.concat(arcadeRoom(W, L, 'MULTIBALL', 2, [fruit])),
                tee: { x: M.tx, z: 1.5 }, cup: { x: D, z: M.cz }
            });
            h.stand = { px: W / 2, py: 14.5, pz: -8, tx: W / 2, ty: 0, tz: 6.6 };
            return h;
        })()
    ]; };

    /* ── crazy golf, the last of three: Clockwork Court ────────────────────

       Windmill Works asks you to find the gap and Pinball Parlour makes the
       furniture the route. This one asks for the *moment*. It is three courses
       folded into one (v1.122.0): Clockwork Court's single mechanisms, The
       Belfry's pairs geared to each other and The Millrace's machines over
       water had become eighteen holes asking one question, most of them a
       straight lane with a machine across it. These are the six with a shape
       to them as well as a clock.

       - **Pendulum** — two pendulums off one clock, and a jump between them.
       - **The Balance Beam** — a see-saw the ball tips over with its own weight.
         The weight decides how far each one carries the ball.
       - **The Great Wheel** — a Ferris wheel lifts the ball; the gold car lets it
         off in front of the flag.
       - **Round the Clock** — the cup is an hour on a clock face and moves on
         at every tick, so the shot is at where it will be.
       - **Midnight** — two weights at two rates, or the long way round.

       Two rules carried over from The Belfry, and both are load-bearing:
       nothing here can shut a hole (every mechanism leaves a window in its own
       line at every phase — the tests demand it of the whole file), and the
       rates are small whole numbers a player can hear, because a pattern
       nobody can count reads as random. */

    // Both discs need 1.05 × r of clearance for render-grass.js → bareInlays.
    // The first sits off centre so an aimed putt needs a correction for drift.
    // The Balance Beam (Clockwork Court 2).
    var BEAM = { x: 2.4, w: 2.2, l: 7.6, z: 3.4, amp: 0.2, gx: 1.0, gw: 5.8, gd: 4.4, tx: 3.5, cx: 4.6, cz: 3 };
    /* A roller coaster's track (`hole.coaster`, physics.js "the roller
       coaster"). `nodes` are places the track goes through, each with the way
       it is heading there: { p: [x, y, z], d: [x, y, z] }, joined by smooth
       curves; a node with `loop: { R, dz }` goes once round a circle that
       faces the tee first and comes out `dz` further on. The points that come
       out are evenly spaced and carry the track's direction (t), the way out
       of it that the ball sits (u) and how it bends towards that (k). */
    function coaster(nodes, o) {
        var raw = [], i, j, n = 60, a, b, L, u, h, m, k, out = [], len = [0], total, s;
        function unit(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
        for (i = 0; i < nodes.length - 1; i++) {
            a = nodes[i]; b = nodes[i + 1];
            var pa = a.p.slice(), da = unit(a.d), db = unit(b.d);
            if (a.loop) {
                for (j = 0; j < 160; j++) {
                    u = j / 160; h = u * 2 * Math.PI;
                    raw.push([pa[0] + a.d[0] * a.loop.R * Math.sin(h), pa[1] + a.loop.R * (1 - Math.cos(h)), pa[2] + a.loop.dz * (u - Math.sin(h) / (2 * Math.PI)),
                        -a.d[0] * Math.sin(h), Math.cos(h), 0]);
                }
                pa[2] += a.loop.dz;
            }
            L = Math.hypot(b.p[0] - pa[0], b.p[1] - pa[1], b.p[2] - pa[2]);
            for (j = 0; j < n; j++) {
                u = j / n;
                var c0 = 2 * u * u * u - 3 * u * u + 1, c1 = u * u * u - 2 * u * u + u, c2 = 3 * u * u - 2 * u * u * u, c3 = u * u * u - u * u;
                raw.push([0, 1, 2].map(function (q) { return c0 * pa[q] + c1 * L * da[q] + c2 * b.p[q] + c3 * L * db[q]; }).concat([0, 1, 0]));
            }
        }
        raw.push(nodes[nodes.length - 1].p.concat([0, 1, 0]));
        for (i = 1; i < raw.length; i++) len.push(len[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1], raw[i][2] - raw[i - 1][2]));
        total = len[len.length - 1];
        n = Math.ceil(total / 0.08);
        for (i = 0, j = 0; i <= n; i++) {
            s = total * i / n;
            while (j < raw.length - 2 && len[j + 1] < s) j++;
            u = Math.max(0, Math.min(1, (s - len[j]) / (len[j + 1] - len[j])));
            m = raw[j].map(function (v, q) { return v + (raw[j + 1][q] - v) * u; });
            out.push({ x: m[0], y: m[1], z: m[2], ux: m[3], uy: m[4], uz: m[5] });
        }
        out.forEach(function (p, q) {
            a = out[Math.max(0, q - 1)]; b = out[Math.min(n, q + 1)];
            var t = unit([b.x - a.x, b.y - a.y, b.z - a.z]);
            k = p.ux * t[0] + p.uy * t[1] + p.uz * t[2];
            m = unit([p.ux - t[0] * k, p.uy - t[1] * k, p.uz - t[2] * k]);
            p.tx = t[0]; p.ty = t[1]; p.tz = t[2]; p.ux = m[0]; p.uy = m[1]; p.uz = m[2];
        });
        out.forEach(function (p, q) {
            a = out[Math.max(0, q - 3)]; b = out[Math.min(n, q + 3)];
            p.k = ((b.tx - a.tx) * p.ux + (b.ty - a.ty) * p.uy + (b.tz - a.tz) * p.uz) / (Math.max(1, Math.min(n, q + 3) - Math.max(0, q - 3)) * total / n);
        });
        // The crest: the highest place there is before the first drop.
        for (i = 1; i < n && out[i + 1].y >= out[i].y - 1e-9;) i++;
        return { pts: out, length: total, crest: total * i / n, w: o.w || 0.9, drag: o.drag === undefined ? 0.04 : o.drag, chain: o.chain || 1.2, hold: o.hold || 1 };
    }

    // The Roller Coaster (apogee 3): the tee's line, the hill, the green and the loop.
    var TRACK = { x: 7, h: 2.6, g: 2.25, R: 1.05, up: 0.6, cx: 5.7, hold: 1.7 };
    // The Great Wheel (clockwork 3): its middle, radius, seconds between cars, the most pace a car takes and the share it gives back.
    var WHEEL = { x: 4, z: 7.6, R: 1.7, every: 2, most: 4.9, keep: 1.42, cz: 6.4 };
    // Round the Clock's face (clockwork 4): its middle, the ring the hours stand on, and seconds to a tick.
    var FACE = { x: 5.2, z: 9.2, R: 3.3, every: 1.5 };
    var clockwork = function () { return [
        build((function () { var PEN = { x: 3, x2: 1.8, z1: 6.6, z2: 14.6, r: 0.48, amp: 1.4, amp2: 1.9, s: 1.5, ph: 0, bx: 3.3, bz: 17.6, bl: 2.4, cx: -0.1, cz: 17.7 }; return {
            /* Two clock pendulums and a jump between them (v1.474.0; the
               owner's 3/10: "the pendulum could be a real clock pendulum
               instead that about simple block that you could have a jump
               instead so have the time it twice"). One swings across the plank
               before the ramp, the other across the landing, off the same
               clock. So the shot is a moment and a weight: the moment passes
               the first, the weight sets how long the jump takes to reach the
               second. The line at the flag clips the right-hand edge of the
               plank, so the ways in are a shade left of it, or straight down
               the boards and off the bank. The safe way is to stop between
               the first pendulum and the ramp and time the second alone.
               The bot with hands 1.63, best 1. */
            name: 'Pendulum', par: 3,
            blurb: 'Two pendulums, one clock. Time the first, take the ramp over the water, and arrive between ticks of the second. Or stop short of the ramp and time them one by one.',
            pads: [
                pad(0, 0, 6, 5),
                pad(1.6, 5, 2.8, 4.2, 0, 'wood'),
                pad(1.6, 9.2, 2.8, 1.5, 0, 'wood', 0, 0.3),
                rounded(pad(-1.6, 12.6, 6.8, 7), { ne: TURN.pen, nw: 0.8 })
            ],
            water: [rect(-3, 5, 12, 7.6, -0.8)],
            gaps: [shore(rect(-3, 5, 12, 7.6), 0.7)],
            extra: [
                pendulum(PEN.x, PEN.z1, { r: PEN.r, amp: PEN.amp, speed: PEN.s, foot: -0.8, span: 2.1, dial: true }),
                pendulum(PEN.x2, PEN.z2, { r: PEN.r, amp: PEN.amp2, speed: PEN.s, phase: PEN.ph, span: 2.9 })
            ],
            tee: { x: 3, z: 1.5 }, cup: { x: PEN.cx, z: PEN.cz }
        }; })()),
        build({
            /* A clock's balance beam, laid over the water as a see-saw, and
               the ball is the weight that tips it (physics.js, "a see-saw").
               So the hole is one question of pace. Too soft and the ball
               stops short of the pivot and rolls back. Just over the pivot
               and the beam goes down with it and lets it off gently, towards
               the pin. Too hard and it is off the high end before the beam
               has moved, over the pin and into the water behind the green,
               which has no rail there. The pin is a little to the left of
               the beam, so the line crosses it on the slant and the sides
               are open.

               Three Against Two stood here until v1.561.0: two turning clock
               faces (3/10, "Werid map with no clear goal or path"). */
            name: 'The Balance Beam', par: 3,
            blurb: 'The beam tips when your ball is past the middle. Just enough and it sets you down by the pin. Too much and you fly off the end.',
            pads: [
                rounded(pad(BEAM.x - 0.9, 0, BEAM.w + 1.8, BEAM.z), { sw: 1.0, se: 1.0 }),
                seesaw(BEAM.x, BEAM.z, BEAM.w, BEAM.l, 0, BEAM.amp),
                pad(BEAM.gx, BEAM.z + BEAM.l, BEAM.gw, BEAM.gd)
            ],
            water: [rect(BEAM.gx - 3, BEAM.z, BEAM.gw + 6, BEAM.l + BEAM.gd + 4, -0.8)],
            gaps: [rect(BEAM.x - 0.4, BEAM.z - 0.3, BEAM.w + 0.8, BEAM.l + 0.6), rect(BEAM.gx + 0.2, BEAM.z + BEAM.l + BEAM.gd - 0.3, BEAM.gw - 0.4, 0.6)],
            tee: { x: BEAM.tx, z: 1.2 }, cup: { x: BEAM.cx, z: BEAM.z + BEAM.l + BEAM.cz }
        }),
        build({
            /* A Ferris wheel facing the tee (`wheel`, physics.js "the great
               wheel"), and the green is up on top of the clock house behind
               it. Every car lifts a ball that comes to the end of the dock.
               The blue ones let it off at the landing, a ramp short of the
               green. The gold one goes on to the top and lets it off on a
               lane straight at the flag, with the line and the pace it came
               in with: so the ace is the gold car, down the middle, at a
               weight that would do for the putt up there. Too hard and it is
               through under the cars and in the race.

               Change Ringing stood here until v1.582.0: two bells and a
               double gate (2/10 before that: "Werid hole with no clear
               goal"). Lifts that carry the ball come from real mini golf:
               Par-King in Illinois has a tower with a ball elevator. */
            name: 'The Great Wheel', par: 3,
            blurb: 'Roll gently to the end of the dock and a car takes your ball up. Blue lets you off at the landing. Gold goes to the top, straight at the flag.',
            pads: [
                pad(WHEEL.x - 1.5, 0, 3, WHEEL.z - 2.6),
                pad(WHEEL.x - 0.95, WHEEL.z - 2.6, 1.9, 3.05),
                pad(WHEEL.x - 0.95, WHEEL.z + 1.5, 1.9, 3.3, 2 * WHEEL.R),
                pad(WHEEL.x - 3.4, WHEEL.z + 1.5, 2.45, 1.5, 1.5 * WHEEL.R),
                pad(WHEEL.x - 3.4, WHEEL.z + 3.0, 2.45, 1.8, 1.5 * WHEEL.R, 'green', 0, 0.5 * WHEEL.R / 1.8),
                pad(WHEEL.x - 3.4, WHEEL.z + 4.8, 5.4, 4.6, 2 * WHEEL.R)
            ],
            wheel: { x: WHEEL.x, z: WHEEL.z, y: 0, R: WHEEL.R, w: 1.6, side: -1, cars: 5, every: WHEEL.every, off: 1 / 3, most: WHEEL.most, least: 1.2, keep: WHEEL.keep, reach: 1.9 },
            water: [rect(WHEEL.x - 6, WHEEL.z - 2.4, 12, 13, -0.8)],
            gaps: [rect(WHEEL.x - 0.95, WHEEL.z + 0.2, 1.9, 0.6)],
            tee: { x: WHEEL.x, z: 1.4 }, cup: { x: WHEEL.x, z: WHEEL.z + WHEEL.cz }
        }),
        build({
            /* A clock face laid flat, and the cup is an hour on it: every
               tick it is at the next, and the hand points at it (`hours`,
               physics.js "the hour cup"). A putt at the flag gets there after
               the flag has gone, so the shot is at where it will be, and how
               far ahead is how hard you hit it. Or stop on any of the six
               hours, which are the brass rings, and it comes round to you.

               This was The Weir until v1.558.0 (steps, a face with a sluice
               and a race down the side; the owner, 1/10 on the one before
               it: "No fun"). */
            name: 'Round the Clock', par: 3,
            blurb: 'The cup moves on every tick. Aim where the hand will point when your ball gets there, or stop on a brass ring and wait for it.',
            pads: [
                pad(FACE.x - 1.6, 0, 3.2, 4),
                rounded(pad(FACE.x - 5.2, 4, 10.4, 10.4), { sw: 3.4, se: 3.4, nw: 5.19, ne: 5.19 })
            ],
            hours: { at: [0, 1, 2, 3, 4, 5].map(function (k) {
                return { x: FACE.x - FACE.R * Math.sin(k * Math.PI / 3), z: FACE.z + FACE.R * Math.cos(k * Math.PI / 3), n: k * 2 || 12 };
            }), every: FACE.every, x: FACE.x, z: FACE.z },
            tee: { x: FACE.x, z: 1.4 }, cup: { x: FACE.x, z: FACE.z + FACE.R }
        }),
        build({
            /* Upside down: the course's gravity hole (README → "Gravity
               tiles"). The net is three strips folded at two bands of
               chevrons (`faces`): the floor the tee is on, the back wall of
               the clock case, and its ceiling, which runs back out over the
               floor — and the pin is on the ceiling, its flag hanging down.
               physics.js plays the net flat; render.js folds the picture,
               and the camera turns with the face the ball is on, so once the
               ball is over the second band the room is the right way up and
               the floor you teed off is the sky.

               The case is open at the front, which is where the camera
               stands. The pendulum's bob hangs from the middle of the ceiling
               on the straight line, so a putt at the flag strikes it; the
               line round it is the hole, and a ball short of the pin waits on
               the ceiling, upside down, for its next putt.

               It replaced Full Flow (a plank and a gate across a pond, or a
               long bank round it), a par four with no ace on it. */
            name: 'Upside Down', par: 3,
            blurb: 'Up the back wall and over on to the ceiling. The pin is up there, hanging.',
            pads: [
                pad(0, 0, 7, 7),
                pad(0, 7, 7, 6, 0, 'wood'),
                pad(0, 13, 7, 7)
            ],
            faces: { x0: -1, x1: 8, camY: 4.4, side: 1.6, look: 1.3, hinges: [{ z: 7, angle: Math.PI / 2 }, { z: 13, angle: Math.PI / 2 }] },
            extra: [bumper(3.5, 14.6, 0.9)],
            tee: { x: 3.5, z: 1.6 }, cup: { x: 3.5, z: 16.4 }
        }),
        build({
            /* The last hole on the course asks for the whole of it — two
               things moving at their own rates, and the moment they agree —
               and offers a way out of the question for a stroke.

               It used to be a court nine wide and twenty-four long with a
               spine down the middle and six pieces of furniture either side
               of it: a gate and a bat on one, a door, a bar to roll under and
               a bumper on the other. Neither side could be holed in one, so
               the choice between them was a choice between two ways of taking
               three, and nobody could see from the tee what any of it was for.

               Now the spine splits the court into a narrow lane and a wide
               one, and the green runs across the top of both.

                 the clock lane  two weights swinging across it, the near one
                                 at two radians a second and the far one at
                                 one and a third, so they line up out of the
                                 way only now and then — that is midnight.
                                 Straight up the middle when they do, off
                                 the bank in the corner at the top, and along
                                 to the pin: the ace, and it wants the whole
                                 mallet. Miss the first weight and it sends
                                 you back to the tee; miss the second and you
                                 are halfway up a lane with a clock still
                                 running in front of you.
                 the long way    nothing moves in it. Up the wide lane and
                                 out onto the green beside the pin, and a putt.
                                 It cannot be holed in one — the pin is round
                                 the end of the spine from it — so it is a two,
                                 every time, which is a stroke worse than the
                                 ace and a stroke better than the weight.

               The pin sits just round the end of the spine, so a putt at the
               flag runs down the lane's east side past the far weight
               (README → "The hole lab").

               The weights are clock pendulums since v1.475.0 (the owner:
               "could be improved visuals"), the same boxes on the same beat,
               and the hole is played after dark (theme `midnight`). */
            name: 'Midnight', par: 3,
            blurb: 'The clock lane: two weights at two rates, then the bank to the pin. Or the long way, and a putt.',
            pads: [rounded(pad(0, 0, 7.5, 14), { nw: TURN.mid, ne: 2.2, sw: 0.7, se: 2.2 })],
            extra: [
                // the spine, between the clock lane and the long way
                wall(2.4, 3.6, 0.4, 6.6, 0.62, { base: -0.1 }),
                // two weights at two rates
                pendulum(1.0, 5.2, { r: 0.4, amp: 0.6, speed: 2.0, top: 3.0, span: 1.2 }),
                pendulum(1.0, 8.2, { r: 0.4, amp: 0.6, speed: 1.3, top: 3.0, span: 1.2, dial: 'midnight' })
            ],
            tee: { x: 1.0, z: 1.6 }, cup: { x: 3.0, z: 12.0 }
        })
    ]; };

    /* ── adventure golf, the first of three: Icehouse Yard ────────────────

       A fourth kind of golf, and the thing it has that the other three do not
       is a floor with an opinion. Mini golf gives you a lane and a rail, crazy
       golf gives you a machine to time, the long game gives you country to
       read — and all three of them are played on ground that sits still and
       waits. Here the ground is the obstacle: a surface that will not let the
       ball stop, a belt that carries it somewhere it did not ask to go, a pad
       that throws it in the air, a pipe that puts it somewhere else entirely.

       This course is the first of those, and it is one idea all the way
       through: **nothing stops.** A putter at full power runs eight and a half
       units on a green and thirty-two on ice, so every hole here is about
       weight and none of them is about reach. What that turns into, hole by
       hole, is a course where the interesting question is always *where do I
       want the ball to stop*, and the only honest answers are grass, sand, or
       something the ball has run out of speed before reaching.

       The grip numbers are in config.js and they are the whole course: ice
       keeps 72% of its speed per second where a green keeps 30%, and holds a
       stopped ball on a gradient of about two thirds of a degree. Flat ice is
       somewhere a ball can rest. Tilted ice is a one-way street, and The
       Draught is nothing but that. */

    var ice = 'ice';

    // The Draught's and The Sluice's pins (icehouse 3, 4).
    var DRAUGHT = { cx: 9.2, cz: 15.6 };
    var SLUICE = { tx: 2.5, cx: 14.5, cz: 13.7, mx: 3.7, mz: 6.8, R: 0.3, r: 0.9, h: 0.24 };
    // The Bonspiel (icehouse 5): the sheet's width and end, the pin, and the stones left in front of it.
    var HOUSE = {
        w: 6, end: 21.6, cx: 3, cz: 18.4,
        stones: function () {
            return [stone(3, 12.6, 0xd8402f, 0.5), stone(2.1, 15.4, 0xe9b53a, 2.2), stone(4.4, 17.2, 0xd8402f, 1.1), stone(1.5, 19.6, 0xe9b53a, 2.9)];
        }
    };

    /* The Bob Run (icehouse 1): the gutter's width, its bends' radius and turn, how far it falls, how high
       the ice stands on the outside of a bend, and the finish: how long, how steep, and how far up the pin. */
    var BOB = { x: 4, w: 2.6, R: 3.2, t: 2.2, h: 1.4, bank: 1.1, r: 2.6, s: 0.15, in: 2, kerb: 'in', out: 6, up: 0.03, gap: 1.6, cx: 0.4, cz: 2.8 };
    var icehouse = function () { return [
        build((function () {
            /* A bobsleigh run: the start house up on a tower, a gutter of ice
               that winds down from it, and the finish on grass that climbs,
               which is the only thing that slows a sled. The outside of each
               bend is a wall of ice (`road`, bank), so a ball rides up it and
               comes down again into the next one, and what the push decides
               is how high. Enough and it swings all the way down to the pin;
               too much and it goes over the top of a bend.

               The course's one number is still what it teaches: ice hardly
               slows a ball at all. Cold Store was here until v1.558.0, two
               aisles of ice and a round end between them (the owner, 3/10,
               "ok map design!"). */
            var B = BOB, bank = { bank: { a: B.bank, r: B.r, span: [B.s, 1 - B.s] }, kerb: B.kerb };
            var run = road({ x: B.x, z: 3, dir: 0, w: B.w, y: B.h, kind: ice }, [
                ['line', B.in, B], ['arc', B.R, -B.t / 2, bank], ['arc', B.R, B.t, bank],
                ['arc', B.R, -B.t, bank], ['arc', B.R, B.t / 2, bank], ['line', B.in, B]
            ]);
            run.sz = -B.h / run.d;
            var z1 = 3 + run.d, x1 = run.lane.x1;
            return {
                name: 'The Bob Run', par: 3, teeClub: 'putter',
                blurb: 'Give it a push and let it run. The ice walls bring the ball round every bend and down to the pin, if you do not send it over the top of one.',
                pads: [
                    pad(B.x - B.w / 2, 0, B.w, 3, B.h),
                    run,
                    rounded(pad(x1 - 2.2, z1, 4.4, B.out, 0, 'green', 0, B.up), { nw: 2, ne: 2 })
                ],
                gaps: [rect(x1 - 3, z1 + B.out - B.gap, 6, B.gap + 1)],
                tee: { x: B.x, z: 1.2 }, cup: { x: x1 + B.cx, z: z1 + B.cz }
            };
        })()),
        build({
            /* The yard's turntable. The ice lane runs north into a square
               of floor with a timber deck set in it, turning, the way a
               railway turntable sits in its pit; the pin is out on a siding
               to the west, off the side of the deck. Nothing on the tee points
               at it — a putt at the flag is into the lane's own rail.

               The deck is the hole (`turntable`, physics.substep "a
               turntable"). A ball crossing it is dragged towards the deck's
               own speed, so its line bends the way the deck turns, and how
               far depends on how long it spends on the timber: a firm ball
               barely bends and runs into the north rail, a soft one is carried
               round and let off the rim somewhere on the floor, and one weight
               on one line comes off the deck heading down the siding. The safe
               play is to let the deck have it and putt from the floor.

               It replaced a bar of grit across the ice with a gap in it — a
               level rectangle played along the floor, and one of the two
               flattest plans left on the drawn courses (v1.278.0 → PLAN). */
            name: 'The Turntable', par: 3,
            blurb: 'Up the ice and across the turning deck. It bends every line the way it turns; find the one it sends down the siding.',
            pads: [
                pad(2, 0, 4, 2.5),
                pad(2, 2.5, 4, 6.5, 0, ice),
                pad(0, 9, 8, 8),
                turntable(4, 13, 3.4, 1.7),
                pad(-3.4, 12, 3.4, 2.4)
            ],
            tee: { x: 4, z: 1.4 }, cup: { x: -1.8, z: 13.2 }
        }),
        build({
            /* Iced ground with a fall on it, which is a different object
               altogether from iced ground that is flat. CONFIG.HOLD.ice is a
               gradient of about two thirds of a degree, so a sheet with any
               tilt at all is somewhere the ball cannot stop — it is a chute
               with no walls. The whole hole is one: a ledge to play from, a
               sheet falling away east, and a gutter of ordinary grass at the
               bottom of it with the pin in it. Land anywhere on the ice and
               the ice decides where you finish; the only choice you have is
               how far down the gutter that turns out to be.

               Nothing stands on the sheet: a white block did until v1.535.0,
               and the owner outlawed those ("Should be Outlawed on any map").
               The pin is where the putt at the flag, which the fall bends,
               does not finish; the aces are aimed well up the slope.

               And a kerb along the foot of the sheet, with two drains in it
               (v1.279.0). Without it every line that slid off the ice crossed
               the gutter on a diagonal somewhere, and any of them could cross
               the cup — almost one shot in a hundred aced, a giveaway on a
               third hole. Now the ice delivers the ball to the kerb and it
               runs along it, south or north on whatever pace it still has,
               until a drain lets it through: the near one by the ledge is the
               easy way down, and the pin is in the gutter just past the far
               one, which only a ball arriving at the right pace reaches. */
            name: 'The Draught', par: 3,
            blurb: 'The whole sheet falls east and ice holds nothing. The gutter at the bottom is the hole.',
            pads: [
                pad(0, 0, 2.4, 9, 0.72),
                pad(2.4, 0, 5.6, 18, 0.72, ice, -0.12857, 0),
                pad(8, 0, 3.2, 18)
            ],
            extra: [
                wall(7.7, 0, 0.3, 3, 0.4, { base: -0.1 }),
                wall(7.7, 4.6, 0.3, 8.4, 0.4, { base: -0.1 }),
                wall(7.7, 14.6, 0.3, 3.4, 0.4, { base: -0.1 })
            ],
            tee: { x: 1.2, z: 2 }, cup: { x: DRAUGHT.cx, z: DRAUGHT.cz }
        }),
        build({
            /* And the first travelator: a belt running across the ice at the
               turn, which is the one thing on this course that can move a ball
               that has stopped. Too slow into it and the belt is the whole of
               your second shot; too fast and it puts you in the grit on the
               far side.

               The belt is also a governor. Whatever pace a ball brings to it,
               it leaves at the belt's, and the grass at the end took that pace
               off at one spot — which is where the pin used to be, so two
               shots in every hundred from the tee were aces, a putt at the
               flag among them (README → "The hole lab"). The pin is a unit
               further on now, past where the belt's pace dies, and a mound
               of packed snow stands in the ice where the putt at the flag
               comes through (a plain white block until v1.535.0). What is
               left is the line up the west side, hit firmly
               enough to bring some pace of its own to the belt. */
            name: 'The Sluice', par: 3,
            blurb: 'A belt across the corner, and grit on the far side of it. Let it take you round.',
            pads: [
                pad(0, 0, 5, 4),
                (function () {
                    var p = pad(0, 4, 5, 8, 0, ice);
                    p.bumps = [mesa(SLUICE.mx, SLUICE.mz, SLUICE.R, SLUICE.r, SLUICE.h)];
                    return p;
                })(),
                belt(0, 12, 5, 3.4, 7.5, 0),
                pad(0, 15.4, 5, 2.6, 0, 'sand'),
                pad(5, 12, 6, 3.4, 0, ice),
                pad(11, 12, 5, 3.4)
            ],
            tee: { x: SLUICE.tx, z: 1.6 }, cup: { x: SLUICE.cx, z: SLUICE.cz }
        }),
        build({
            /* A curling sheet, and the only putt in the game that is not over
               when it is struck: the ice slows the ball sooner than ice
               should, and rubbing the screen sweeps it on (`sheet`,
               physics.js "sweeping"). Three stones lie on the straight line,
               and rubbing at one side turns the ball round them; or it
               knocks them away, for they are loose. Past the house there is
               no rail, so the bold putt that needs no sweeping goes off the
               end.

               It replaced Up the Wall, a gravity hole the owner gave 2, in
               v1.574.0. */
            name: 'The Bonspiel', par: 3,
            blurb: 'Curling. Putt it soft, then rub the screen to sweep the ice and keep the ball running. Rub on one side to turn it round the stones.',
            pads: [
                pad(0, 0, HOUSE.w, 4),
                sheet(0, 4, HOUSE.w, HOUSE.end - 4)
            ],
            gaps: [rect(-0.6, HOUSE.end - 0.5, HOUSE.w + 1.2, 1)],
            loose: HOUSE.stones(),
            tee: { x: HOUSE.w / 2, z: 1.6 }, cup: { x: HOUSE.cx, z: HOUSE.cz }
        }),
        build({
            /* The finisher, and it asks the course's two questions at once:
               where do you want the ball to run out of speed, and when do you
               reach for the Checker. It was a bobsleigh hall into a loop,
               which was Helter Skelter's ride brought indoors and asked
               neither.

               The green is a dais across the middle of the room, eight tenths
               of a unit up, with a sheer face towards the tee and one way up
               it along the ground: a ramp of ice on the left. Ice on a slope
               holds nothing (CONFIG.HOLD.ice), so a putt up the ramp has one
               place to stop and it is the top. Short of the pace and the ramp
               hands it back to your feet; over it, across the dais and down
               the ice behind to the grit at the back of the room, which is a
               lie nothing in the bag but the Checker gets out of. That is the
               bold line: the mallet in off the left wall, so it climbs the
               ramp at an angle and carries on across the dais to the pin
               with the last of its pace.

               Or don't putt. The Checker flies the face and sits down on the
               grass, and the only thing it asks is enough: short of the dais
               it hits the face and the ice brings it home, and a full one
               flies the lot into the grit. Anything from most of a swing to
               all of one lands on the dais and leaves a putt — the safe two,
               and now and then it pitches by the pin and stays.

               The pin went back a quarter of a unit in v1.126.0: with the
               stronger mallet a full putt at the flag found the left wall,
               the ramp and the pin on its own, which is the bold line played
               by accident. */
            name: 'The Cold Room', par: 3,
            bag: ['putter', 'checker'],
            blurb: 'The green is up on a dais. Putt up the ice ramp and stop it at the top, or fly the face with the Checker and let it sit.',
            pads: [
                pad(0, 0, 8, 3),                                 // the tee
                pad(0, 3, 8, 0.5, 0, ice),
                pad(0, 3.5, 3.4, 3, 0, ice, 0, 0.8 / 3),         // the ramp
                pad(3.4, 3.5, 4.6, 3, 0, ice),                   // under the face
                pad(0, 6.5, 8, 5, 0.8),                          // the dais
                pad(0, 11.5, 8, 3, 0.8, ice, 0, -0.8 / 3),       // and down the back
                pad(0, 14.5, 8, 1.5, 0, ice),
                pad(0, 16, 8, 2, 0, 'sand')                      // the grit
            ],
            /* The kerbs the outline lays along the foot of the ramp's side and
               the face came up through the ramp's ice and hung clear of the
               floor (the owner: "a bit of graphical glitch"). These two stand
               on the floor and reach as high as those did. */
            gaps: [rect(3, 4.3, 4.95, 2.55)],
            extra: [
                wall(3.4, 4.5, 0.3, 2, 1.57, { base: -0.35 }),
                wall(3.4, 6.2, 4.75, 0.3, 1.6, { base: -0.35 })
            ],
            tee: { x: 1, z: 1.5 }, cup: { x: 4.8, z: 8.85 }
        })
    ]; };

    /* ── adventure golf, the second of three: Cinder Cone ──────────────────

       Icehouse Yard takes the friction away. This one leaves the floor as
       grippy as a green and bolts machinery to it — launch pads, belts, a pipe
       and a loop — on the side of a mountain, so most of it is pointing
       downhill. It was two courses, Helter Skelter's fairground and Cinder
       Cone's volcano, built from the same four machines; the best six of their
       twelve are one card now (v1.122.0). Of the six that went, three were the
       pad holes whose ace was the putt at the flag (Bounce Alley, The
       Gravitron, Fumarole) and three were lanes with no ace at all
       (Crosstown, Lava Tube, The Scree).

       Each machine is met on its own before they are combined: a vent that
       throws the ball over the lava (Eruption), a hill with the pin on top of it (The Cone), the
       pipe and the crust (Through the Pipe), the loop (Loop the Loop), and a
       wave of crust across a lava lake (Cooling Lake, which replaced
       Blowhole's vent in a hollow in v1.226.0). Then Caldera asks for most of
       it: up the vent, along the rim on the belt — the one piece of ground on
       the mountain that is level — and in through the tube.

       None of it can be aimed off the way a rail can. You cannot bank off a
       belt or put spin on a pipe; the decision each one offers is whether to
       be on it and how fast, and after that it is simply what happens next. */

    /* Lava (physics → "lava, and the crust"). A pool is a water rectangle
       with `lava` set, its surface a hair over the ground it stands in so a
       crust's pad is under it; a crust is a rectangle of that pool that sets
       for `open` seconds in every `period`. */
    function lavaRect(x, z, w, d, y) {
        var r = rect(x, z, w, d, y === undefined ? 0.005 : y);
        r.lava = true;
        return r;
    }
    function crust(x, z, w, d, period, open, phase) {
        return { x: x, z: z, w: w, d: d, period: period, open: open, phase: phase || 0 };
    }

    // Cooling Lake's wave of crust (cinder 5).
    var LAKE = { x: 1.8, w: 2, n: 4, period: 6, open: 2.2, step: 0.36, cx: 2.8, cz: 17, R: 1.35, flank: 1.8, a: -0.22 };
    // Its slabs, end to end from the lawn to the green.
    function lakeSlabs() {
        var out = [], d = 9 / LAKE.n;
        for (var k = 0; k < LAKE.n; k++) out.push(rounded(pad(LAKE.x, 5 + k * d, LAKE.w, d, 0, 'crust'), allRound(0.5)));
        return out;
    }

    // Caldera's black hole: how wide and how deep the floor falls into it, and where it throws the ball (cinder 6).
    var FUNNEL = { hR: 0.7, hr: 0.95, hd: 0.18, ax: 10.6 };

    // The Cone: the moat, the cone's middle, top, flank and height, the crater's rim and where it has broken open, and the pin (cinder 2).
    var VENT = { tx: 2.6, bx: 1.2, bw: 2, moat: 2.6, z: 14.6, R: 3.3, r: 3.6, h: 1.2, rim: 2.8, rw: 1, rh: 0.45, a0: -0.38, a1: 4.9, cx: 0.5, cz: 14.8 };

    // Little Planet: its middle, radius and height, how it falls away from the pole, and the plank up to it (cinder 3).
    var ROCK = { x: 4, z: 11.4, R: 3.7, y: -0.1, h: 1.7, flank: 4.6, deck: 3.6, w: 1.5, tx: 0 };

    // The Dragon: where its mouth and tail are, the beat of its jaws, and the green (cinder 4).
    var DRAKE = { w: 7, d: 9, mx: 4.4, mz: 7.1, tx: 6.6, tz: 19.2, every: 3.4, open: 1.5, snap: 0.5, gulp: 7, keep: 1.1, least: 1.2, lean: 0.45,
        gx: -1.6, gz: 17, gw: 10.4, gd: 9.6, cx: 2, cz: 22.6, R: 1.3, gf: 1.6, dish: 0.16 };

    // Eruption's crater, its vent, the lake and the island (cinder 1).
    var BLAST = { w: 6, sx: 3, z0: 10.8, vx: 3, vz: 7.2, r: 1.6, flat: 0.8, flank: 3.6, deep: 0.8, every: 4.2, blow: 0.42, up: 18.5, tx: 0, tz: 4.4, keep: 0.8,
        gx: -1.5, gz: 14.8, gw: 9, gd: 14, gy: 0, cx: 3, cz: 25.4, R: 1.3, gf: 1.2, dish: 0.12 };

    var cinder = function () { return [
        build({
            /* The tee is on the rim of a crater and the green is an island
               across a lake of lava, and the way over is up: the vent in the
               crater's floor blows every BLAST.every seconds and throws the
               ball the height of a house (physics.js, "the geyser").

               The crater gathers, so any putt ends on the vent and is thrown
               on to the front of the island: that is the safe way, two more
               from there. The throw is on top of the pace the ball has, and
               the pin is further on, so the ace is a ball still rolling
               through as the vent blows. The crust on the vent cracks and
               glows for BLAST.warn seconds first, which is the beat to putt
               to.

               To v1.586 it was The Springboard: a launch pad over a wall and
               a second one in the lava (the owner, 3/10: "Uninspiring design
               for a level. Where is my lava or timing challsnge"). */
            name: 'Eruption', par: 3,
            blurb: 'Roll into the crater and wait: when it blows, it throws your ball over the lava. Still rolling when it blows, and it flies all the way to the flag.',
            pads: (function () {
                var B = BLAST;
                var a = rounded(pad(0, 0, B.w, B.z0), { sw: 1.6, se: 1.6, nw: 2.5, ne: 2.5 });
                a.res = 0.25;
                a.bumps = [mesa(B.vx, B.vz, B.flat, B.flank, -B.deep)];
                var g = rounded(pad(B.gx, B.gz, B.gw, B.gd, B.gy), { nw: 3.6, ne: 3.6, sw: 3, se: 3 });
                g.res = 0.3;
                g.bumps = [mesa(B.cx, B.cz, B.R, B.gf, -B.dish)];
                return [a, g];
            })(),
            geyser: { cx: BLAST.vx, cz: BLAST.vz, r: BLAST.r, every: BLAST.every, blow: BLAST.blow, warn: 2.2, up: BLAST.up, x: BLAST.tx, z: BLAST.tz, keep: BLAST.keep },
            water: [lavaRect(-11, BLAST.z0 - 5, 28, 24, -1.2)],
            gaps: [rect(BLAST.gx - 0.5, BLAST.gz - 0.5, BLAST.gw + 1, 4)],
            tee: { x: BLAST.sx, z: 1.5 }, cup: { x: BLAST.cx, z: BLAST.cz }
        }),
        build({
            /* The volcano the course is named for: a big cone behind a moat
               of lava, with a crater in the top of it and the pin on the
               crater's floor. The rim is a ridge a ball has to be sent over,
               except where it has broken open (`VENT.a0` to `a1`, on the
               left), and through the breach it rolls straight in. Too soft
               and the flank hands it back, over the bridge if it is lucky and
               into the lava if it is not. The bridge stands ahead of the tee
               and the flag is off to the right of it, so the straight line
               drowns: the ace hugs the bridge's right edge.

               The floor is level because a cup has to be cut out of level
               ground: a `mesa` for the cone, and a `channel` with a gap in it
               for the rim, standing on the flat of its top.

               Until v1.536.0 it was a smaller, plain hill with a lava bomb at
               its foot (the owner: "Remove the stone in the way and have some
               more fun geometry that just a simple hill. Make it larger"). */
            name: 'The Cone', par: 3,
            blurb: 'Over the bridge, up the volcano and into the crater, where the pin is. The rim has broken open on the left. Too soft and it rolls back towards the lava.',
            pads: [
                rounded(pad(-4, 0, 8, 5), { sw: 1.8, se: 1.8 }),
                pad(VENT.bx, 5, VENT.bw, VENT.moat, 0, 'wood'),
                (function () {
                    var p = pad(-8, 5 + VENT.moat, 16, 16);
                    p.round = { nw: 7.5, ne: 7.5, sw: 5, se: 5 };
                    p.res = 0.3;            // the rim is a stride wide: draw it round
                    p.bumps = [mesa(0, VENT.z, VENT.R, VENT.r, VENT.h), channel(0, VENT.z, VENT.rim, VENT.rw, VENT.rh, VENT.a0, VENT.a1)];
                    return p;
                })()
            ],
            water: [lavaRect(-9, 5, 18, VENT.moat, -0.06)],
            gaps: [shore(rect(-9, 5, 18, VENT.moat), 0.5)],
            tee: { x: VENT.tx, z: 1.6 }, cup: { x: VENT.cx, z: VENT.cz }
        }),
        build({
            /* A planet the size of a room, adrift over the lava: a round lawn
               that is level only at the pole, where the pin is, and falls
               away faster and faster to an edge with no rail. A plank leads
               up to it. So there is one place to stop: too soft and the ball
               rolls back down the plank, too hard and it goes over the pole
               and off the far side, and a crooked one leans off to the left
               or right. Ordinary gravity: until v1.563.0 the lawn was bent
               round the rock with gravity tiles, with two bumpers on it
               (3/10: "Perhaps one could do it without the gravity so you
               have to hit the hole otherwise it will always fall off"). */
            name: 'Little Planet', par: 3,
            blurb: 'A little round planet with the pin at the pole. Just enough to reach the top. Anything else rolls off into the lava.',
            pads: (function () {
                var R = ROCK, f = R.R - R.w / 2;
                // Round, but for a straight edge as wide as the plank for it to meet.
                var p = rounded(pad(R.x - R.R, R.z - R.R, 2 * R.R, 2 * R.R, R.y), { nw: R.R, ne: R.R, sw: f, se: f });
                p.hover = true;         // with nothing under it but the planet's own rock
                p.res = 0.25;
                p.bumps = [mesa(R.x, R.z, 1.26, R.flank, R.h)];
                var z0 = R.z - R.R, top = R.y + R.h * (1 + Math.cos(Math.PI * (R.z - z0 - 1.26) / R.flank)) / 2;
                return [
                    rounded(pad(R.x - 2.2, 0, 4.4, R.deck), { sw: 2, se: 2 }),
                    pad(R.x - R.w / 2, R.deck, R.w, z0 - R.deck, 0, 'wood', 0, top / (z0 - R.deck)),
                    p
                ];
            })(),
            water: [lavaRect(ROCK.x - 11, ROCK.deck, 22, 18, -3.4)],
            gaps: [rect(ROCK.x - ROCK.R - 0.6, ROCK.deck - 0.3, 2 * ROCK.R + 1.2, ROCK.z + ROCK.R - ROCK.deck + 1)],
            tee: { x: ROCK.x + ROCK.tx, z: 1.5 }, cup: { x: ROCK.x, z: ROCK.z },
            decor: [decor('planet', ROCK.x, ROCK.z, ROCK.y, { r: ROCK.R })]
        }),
        build({
            /* A sea serpent of a dragon lies across the lava with its chin on
               the tee's deck and its tail on the green, and the way over is
               through it (physics.js, "a dragon"). The jaws are open DRAKE.open
               seconds in every DRAKE.every: the putt is dead straight, so the
               first half of the shot is when, and the second is how hard,
               since the ball comes out of the tail with the pace it went in
               with and the tail points at the pin. Shut jaws knock the ball
               back up the deck, which costs a stroke and nothing worse. The
               green has no rail past the pin: too hard is in the lava.

               To v1.591 it was Loop the Loop, two loops in a row off a deck
               (the owner, 3/10: "Then no challange map..."). */
            name: 'The Dragon', par: 3,
            blurb: 'Putt into its mouth while the jaws are open. The ball comes out of the tail as fast as it went in, pointing at the flag.',
            pads: (function () {
                var D = DRAKE;
                var g = rounded(pad(D.gx, D.gz, D.gw, D.gd), { nw: 4, ne: 3, sw: 2.5, se: 2.5 });
                g.res = 0.3;
                g.bumps = [mesa(D.cx, D.cz, D.R, D.gf, -D.dish)];
                return [rounded(pad(0, 0, D.w, D.d), { sw: 1.8, se: 1.8 }), g];
            })(),
            dragon: (function () {
                var D = DRAKE, a = Math.atan2(D.cx - D.tx, D.cz - D.tz);
                return { every: D.every, open: D.open, snap: D.snap, gulp: D.gulp, keep: D.keep, least: D.least, lean: D.lean,
                    path: coaster([
                        { p: [D.mx, 0, D.mz], d: [0, 0, 1] },
                        { p: [D.mx, 0.5, D.mz + 1.4], d: [0, 0.75, 1] },
                        { p: [D.mx + 0.5, 1.5, D.mz + 3.2], d: [0.3, 0, 1] },
                        { p: [D.mx + 1.6, -2.1, D.mz + 5.4], d: [0.3, -0.35, 1] },
                        { p: [D.mx + 2.8, 1, D.mz + 7.8], d: [0.3, 0, 1] },
                        { p: [D.mx + 3.7, -1.9, D.mz + 9.6], d: [0.3, -0.1, 1] },
                        { p: [D.tx + 1.3, 0.75, D.tz - 1.2], d: [-0.2, 0.5, 1] },
                        { p: [D.tx, 0, D.tz], d: [Math.sin(a), 0, Math.cos(a)] }
                    ], { w: 1.3 }) };
            })(),
            extra: [wall(DRAKE.mx - 1.15, DRAKE.mz - 0.4, 0.5, DRAKE.d - DRAKE.mz + 0.4, 0.8, { base: -0.1, kind: 'unseen' }),
                wall(DRAKE.mx + 0.65, DRAKE.mz - 0.4, 0.5, DRAKE.d - DRAKE.mz + 0.4, 0.8, { base: -0.1, kind: 'unseen' })],
            water: [lavaRect(-10, DRAKE.d - 4, 28, 24, -1.2)],
            gaps: [rect(DRAKE.mx - 1, DRAKE.d - 0.3, 2, 0.8), rect(DRAKE.gx - 0.5, DRAKE.gz + 5, 7, 6), rect(DRAKE.tx, DRAKE.gz - 0.5, 1.8, 1)],
            tee: { x: DRAKE.mx, z: 1.6 }, cup: { x: DRAKE.cx, z: DRAKE.cz }
        }),
        build({
            /* A lake of lava with four slabs of basalt in it that come up one
               after another, running away from the tee: one every LAKE.step
               seconds, each up for LAKE.open. A ball sent out with the wave
               rides it across to the flag, which is straight behind it; too
               early and the first slab is not there yet, too late and the
               last has gone. *When* is the whole shot, and the slabs show it
               (`crusts[i].slab`, drawn by render.js → addSlab). The lava lies
               a hand below them so they stand up out of it.

               The pin is in a dip in the green that slows a ball coming off
               the slabs. The safe way is the boardwalk round the side.

               Until v1.535.0 the crust was three tiles painted on the pool and
               the pin stood off to one side of them: "Bad looking lava.
               Uninspiring design. Can't ace it." */
            name: 'Cooling Lake', par: 3,
            blurb: 'Slabs of basalt rise out of the lava one after the other, running away from you. Send the ball out with them, or take the boardwalk round.',
            pads: [
                pad(0, 0, 8, 5),                                         // the lawn
                (function () {                                           // the green
                    var p = rounded(pad(0, 14, 8, 6), { nw: 3, ne: 3 });
                    p.bumps = [mesa(LAKE.cx, LAKE.cz, LAKE.R, LAKE.flank, LAKE.a)];
                    return p;
                })(),
                pad(6.6, 5, 1.4, 9, 0, 'wood')                           // the boardwalk
            ].concat(lakeSlabs()),
            water: [lavaRect(-2, 5, 8.6, 9, -0.16)],
            crusts: lakeSlabs().map(function (p, k) {
                var c = crust(p.x, p.z, p.w, p.d, LAKE.period, LAKE.open, LAKE.period - k * LAKE.step);
                c.pad = p;
                c.slab = true;
                return c;
            }),
            gaps: [shore(rect(-2, 5, 8.6, 9), 0.5)],
            tee: { x: LAKE.x + LAKE.w / 2, z: 1.6 }, cup: { x: LAKE.cx, z: LAKE.cz }
        }),
        build({
            /* The finisher, and it is the whole course in one hole: the vent
               to get up, the scree to be carried along, the tube to get in.

               The crater floor has no way into it along the ground. The rim
               stands 2.2 above the lake that rings it and keeps its inner rail
               all the way round, so the pin is reached by riding the rim east
               until the tube swallows you — or, for anybody who would rather
               not trust the machinery, by flying the whole thing from the lawn,
               which is a shot that exists and is not a comfortable one.

               The belt is what makes the ride readable. A travelator has a
               speed of its own that a ball approaches from either side, so it
               hardly matters how hard the shot on to the rim is hit: whatever
               lands on the belt comes out of the tube at four and a bit units
               a second, which is a putt's worth of pace across the crater
               floor. The machine spends the shot for you, and the only thing
               you own is getting on to it — and, since v1.126.0, *where*.

               Rebuilt in v1.126.0 on two notes from the owner: the caddie got
               stuck here, and the block that stood in front of the pin was "a
               stupid box". Both came from where the vent was.

               The caddie first. The lawn used to run on half a unit past the
               vent to an open shore, and a ball that came off the vent too
               soft dropped on to that strip — past the machine, with the lake
               in front of it and the vent behind it. The way on from there is
               two shots, back off the lip and through the vent again, and a
               search that scores a shot by how near the pin it finishes cannot
               see two shots: it shuffled the ball a unit east and a unit west
               along the lip until it ran out of strokes. With the mallet at
               seventeen it went there off the tee every time. So the lawn ends
               at the vent now. Its far end is a half circle with the vent laid
               into the top of it, railed all the way round, and there is no
               grass past the machine for a ball to stop on; the curve hands a
               ball running up either side of the lawn on to the vent, where
               the square corners used to keep it beside it.

               Then the box. The vent stood on the line from the tee to the
               pin, and a launch pad leaves a ball's heading alone, so the putt
               at the flag went through the vent and flew the crater at the pin
               (README → "The hole lab"). The block was there to stop that, and
               the stronger mallet flew it. Now the pin is out of the vent's
               reach instead: the crater floor is wider, the cup is in its far
               half under the end of the rim, and every line through the vent
               from the tee comes down in the near half and leaves a putt
               across. The putt at the flag misses the vent altogether and
               finishes on the rail.

               And the tube is the ace now, which it never was. Twelve units of
               belt is not quite enough for a ball to reach the belt's own
               pace, so a ball that lands at the near end and rides all of it
               comes out of the tube a little quicker than one that lands half
               way along. The tube points at the pin from three and a half
               units off — the quick ones reach it and the rest stop a putt
               short. Aim a few degrees left of the middle of the vent with a
               bit over half a mallet, land at the start of the belt, and it is
               in: a skill hole's share of the sweep, all of it through the
               tube. */
            name: 'Caldera', par: 3,
            blurb: 'Up the vent, along the rim on the scree, and the floor falls away into the black hole. It drops you in the crater, by the pin.',
            pads: [
                (function () {
                    // The lawn's far end is a half circle round the vent.
                    var p = pad(0, 0, 8, 10);
                    p.round = { sw: 1.1, se: 1.1, nw: 4, ne: 4 };
                    return p;
                })(),
                /* A ball's width short of the top of the curve rather than
                   touching it: a ball against the rail there is still over
                   the vent, and the grass, which is cut round the vent as a
                   hole in its outline, cannot triangulate a hole that touches
                   the edge (it drew the lawn's corner off and grass over the
                   vent). */
                sprung(4, 8.55, 1.3, 10.4),
                pad(0, 11, 2, 3.5, 2.2, 'wood'),
                belt(2, 11, 12, 3.5, 3.5, 0, { y: 2.2, kind: 'wood' }),
                /* The end of the rim, a funnel into the black hole (the owner:
                   "Funnel things into black hole"). A dish round the pin was
                   tried with it: one shot in ninety aced. */
                (function () {
                    var p = pad(14, 11, 3.4, 3.5, 2.2, 'wood');
                    p.res = 0.3;
                    p.bumps = [mesa(15.7, 12.75, FUNNEL.hR, FUNNEL.hr, -FUNNEL.hd)];
                    return p;
                })(),
                pad(0, 15, 12, 10, 1)
            ],
            water: [lavaRect(-2, 10, 22, 5, -0.8)],
            gaps: [
                { x: -0.6, z: 10.7, w: 8.6, d: 0.6 },    // the face of the rim, where you land
                { x: -1, z: 14.7, w: 21, d: 0.9 }        // and the crater's own
            ],
            warps: [pipe(15.7, 12.75, 7.5, 17, Math.atan2(FUNNEL.ax - 7.5, 19.5 - 17), 0.95)],
            tee: { x: 4, z: 2 }, cup: { x: 10, z: 19.5 }
        })
    ]; };

    /* ── adventure golf, the last of three: Apogee Yard ────────────────────

       The other two adventure courses change the floor. Icehouse takes the
       friction out of it and Cinder Cone bolts machinery to it on a hillside —
       and both leave the ball alone. This one leaves the floor alone and
       changes what the ball *weighs*.

       `hole.gravity` was written for one hole on Helter Skelter (The
       Gravitron, gone since v1.122.0) and it is the
       cheapest hole-shaped idea in the file: nothing about the course changes
       and everything about playing it does. Carry goes as 1/g and so does
       apex, so at seven tenths of a g every club reaches about two fifths
       further and hangs as much longer. The angle of repose does not move at
       all — `HOLD` is a gradient, and a gradient does not care what the ball
       weighs — so the ground under all six holes is ordinary ground.

       Every hole on the yard is the same weight, 0.7 (the owner, v1.207.0:
       no heavy holes, and low gravity gentler and the same everywhere it
       appears — tests.html holds every hole to it). It used to walk from 0.3
       to 2.4 and alternate light and heavy; the two heavy holes are light
       now and keep their ideas by keeping the ball on the floor: Slipway's
       plank still runs a ball down to the green, and the yard's bag is
       mini golf's putter and mallet, so Liftoff's pads are still the only
       thing that throws it.

       There is no water anywhere on the yard. A ball that leaves the ground
       here falls past `OOB_Y` and comes back as a stroke, which is the same
       price a splash costs and the honest one for a course with no sea on it. */

    /* A round slab: a square pad with every corner rounded to half its width.
       The yard is built of these now — pads standing on their own in the dust
       read as landing stages, and a square one reads as a packing case. */
    function stage(cx, cz, r, y, kind) {
        var p = pad(cx - r, cz - r, 2 * r, 2 * r, y || 0, kind);
        p.round = { sw: r, se: r, nw: r, ne: r };
        return p;
    }

    /* A meteorite: a block on a green, drawn as the stone it is. A `crag` may
       not stand on a green (tests.html — it is scenery on the long game, and
       scenery is seated and reshaped by `build`); this is furniture, a wall
       with a rock's skin, exactly as big as it is drawn. */
    function meteor(cx, cz, s, y) {
        return wall(cx - s / 2, cz - s / 2, s, s, 1.0, { base: (y || 0) - 0.3, kind: 'meteor' });
    }

    /* The course was six slabs with a gap between them (v1.146.0): the hole
       lab found no ace on five of the six and a putt at the flag dropping on
       the sixth, and from above every one of them was a rectangle, a void and
       a rectangle. The idea was never the trouble — a different weight of
       ball on every tee — so each hole is rebuilt round the one thing its
       gravity does that no other hole's can:

         Hang Time    the carry hangs long enough to be hit: an asteroid
         Slipway      a ramp is a slide: the plank does the work
         The Roller Coaster   a hill, a loop, and a leap for a ball too quick
         Liftoff      the floor has to throw it: one leap or two
         Orbit        the pull bends it round on to the pin
         Apogee       a long flight, bent by a black hole

       (Weights went to one 0.7 in v1.207.0; the pads, the post and the
       crater's wall were retuned for it with the hole lab.)

       What does not change with the weight is the roll: a putter runs eight
       units on a level green at any gravity. Only slopes and
       the air are different, which is why every hole here is one or the
       other. */
    // Hang Time's asteroid (the middle of its run, its height, size, sweep and pace) and Slipway's slide (apogee 1 and 2).
    var ROID = { x: 5.4, z: 10.2, base: 2.6, s: 2.8, amp: 3.4, speed: 0.9, rim: 0.45 };
    var SLIDE = { h: 1.5, x: 5, w: 1.8, R: 3.2, a: 0.95, tx: 2.6, cx: 5.2, cz: 2.6 };

    // Liftoff's funnel: a quarter curve from either side rail in to the pad, ending at `z`.
    function funnel(z, base) {
        var o = { t: 0.34, h: 0.62, base: base, drawn: 'rail' }, r = 2.1;
        return arc(r + 0.2, z - r, r, Math.PI / 2, Math.PI, o).concat(arc(6.8 - r, z - r, r, 0, Math.PI / 2, o));
    }
    // Liftoff's glass column and pin (apogee 4).
    // Apogee's crescent: its width, radius, turn, the pull, and the pin's angle and radius.
    var APO = { w: 3.6, R: 5.4, t: 3, pull: 18, at: 2.5, cr: 5.9, line: 7, a: 0.55, level: 0.24, kind: 'plate' };
    var LEAP = { d: 9, cz: 22 };

    // Both wings meet the same landing, tangent to the deck at either end.
    // From the tee +x is left. The current carries a soft shot all the way
    // round, the glass banks leave speed to the player. The middle is air.
    function firstContact() {
        var edge = 6, gap = 7, land = edge + gap;
        function wing(turn) {
            var radius = gap / (4 * Math.sin(Math.abs(turn)));
            return [['arc', radius, turn, { kerb: 'both' }],
                ['arc', radius, -2 * turn, { bank: { a: 0.34, span: [0.24, 0.76] }, kerb: 'both' }],
                ['arc', radius, turn, { kerb: 'both' }]];
        }
        var flow = river({ x: 6.65, z: edge, w: 2.7, v: 4.6 }, wing(1.22));
        var bank = road({ x: 1.35, z: edge, w: 2.7, kind: 'glass' }, wing(-0.66));
        return {
            name: 'First Contact', par: 2, back: 14,
            blurb: 'Ride the current on the left, bank around the glass on the right or jump straight across.',
            pads: [rounded(pad(0, 0, 8, edge), { sw: 3.6, se: 3.6 }), flow, bank,
                pad(2.8, edge, 2.4, 1.4),
                Object.assign(sprung(4, 6.1, 1.1, 6.6), { throws: { keep: 0.48, x: 0, z: 5.9 } }),
                pad(2.8, land - 1.4, 2.4, 1.4),
                rounded(pad(0, land, 8, 7), { nw: 4, ne: 4 })],
            gaps: [rect(2.8, edge + 1.1, 2.4, 0.6)],
            tee: { x: 4, z: 1.6 }, cup: { x: 4, z: land + 3.5 }
        };
    }

    // The six decks share the same sky clock, advancing one phase on each green.
    function riftGolf() {
        function end(x, z, w, d, h) {
            return rounded(pad(x, z, w, d, h), { nw: w / 2, ne: w / 2 });
        }
        function start(x, z, w, d, h) {
            return rounded(pad(x, z, w, d, h), { sw: w / 2, se: w / 2 });
        }
        // Ease the bank down before the ribbon meets either flat deck.
        var run = road({ x: 5, z: 5, w: 3.1, y: 1.7 }, [
            ['arc', 4.2, 0.8, { kerb: 'both', bank: { a: 0.38, span: [0.65, 1] } }],
            ['arc', 4.2, -1.6, { kerb: 'both', bank: 0.38 }],
            ['arc', 4.2, 0.8, { kerb: 'both', bank: { a: 0.38, span: [0, 0.35] } }]
        ]);
        run.sz = -1.7 / run.d;
        var finish = 5 + run.d;
        return [
            firstContact(),
            {
                name: 'Moonrise', par: 3,
                blurb: 'Ride the launch pad across the gap. A soft landing inside the crater rolls toward the flag.',
                pads: [start(0, 0, 6, 7), sprung(3, 5.8, 1.14, 6.3),
                    Object.assign(stage(3, 15.5, 4.5), { bumps: [channel(3, 15.5, 4.4, 2.4, 0.72)] })],
                gaps: [rect(0, 6.6, 6, 0.9)],
                tee: { x: 3, z: 2 }, cup: { x: 3, z: 15.5 }
            },
            {
                name: 'The Pendulum', par: 3,
                blurb: 'Watch the two hands. Slip through as they part or bank around the outside.',
                pads: [rounded(pad(0, 0, 10, 17), { sw: 4, se: 4, nw: 4, ne: 4 })],
                extra: [spinner(3, 7, 5.2, 0.34, { spin: 1.08 }),
                    spinner(7, 10, 5.2, 0.34, { spin: -1.08, yaw: 1.57 })],
                tee: { x: 5, z: 2 }, cup: { x: 5, z: 15 }
            },
            {
                name: 'Tidal Lock', par: 3,
                blurb: 'Thread the two gravity wells. A firm putt bends less on the way through.',
                pads: [stage(9, 9, 9)],
                wells: [{ x: 7, z: 7, pull: 16, core: 0.84 }, { x: 11, z: 11, pull: 16, core: 0.84 }],
                tee: { x: 9, z: 1.7 }, cup: { x: 9, z: 16.3 }
            },
            {
                name: 'The Silver River', par: 3,
                blurb: 'A downhill ribbon between the stars. Let the banks carry the ball through both bends.',
                pads: [start(1.5, 0, 7, 5, 1.7), run, end(1.5, finish, 7, 6)],
                gaps: [rect(3.4, 4.7, 3.2, run.d + 0.6)],
                tee: { x: 5, z: 2 }, cup: { x: 5, z: finish + 3.4 }
            },
            {
                name: 'Last Light', par: 4,
                blurb: 'One final crossing. Bank past the fallen stone into the rift, then let gravity bend your shot home.',
                pads: [rounded(pad(0, 0, 9, 11), { sw: 4, se: 4, nw: 3, ne: 3 }), stage(5, 21, 7)],
                extra: [meteor(4.5, 5.6, 2.1)],
                warps: [Object.assign(pipe(4.5, 9, 3, 16.5, 0, 1.25), { sky: 3, size: 1.6 })],
                wells: [{ x: 6, z: 21, pull: 15, core: 0.8 }],
                tee: { x: 4.5, z: 1.7 }, cup: { x: 5, z: 25 }
            }
        ].map(function (h, i) {
            h.rift = i + 1;
            h.gravity = 0.7;
            h.pads.forEach(function (p) { if (!p.inlay) { p.hover = true; p.deck = 0.62; } });
            return build(h);
        });
    }

    var apogee = function () { return [
        build({
            /* The introduction, and it is still one number said out loud:
               light gravity. Three round stones in the dust: the tee, a big
               one half left and a soft pitch away, and the green, further
               than anything in the bag carries at home.

               What the light gravity gives, it also takes: the ball is up
               there a long time, and an asteroid drifts from side to side
               across the straight line at the height it flies. So the bold
               shot is a matter of when. Wait until it has gone by and the
               way is open; hit into it and the ball drops in the dust. The
               step across by the near stone goes round it at any moment, for
               a stroke more.

               The green has a rim (a `channel`, ROID.rim up) and the pin in
               the floor of it, so a carry that lands inside is gathered. To
               v1.531.0 the sky was empty and the rim higher, and the full
               swing was simply the shot (the bot aced 13 rounds in 20). */
            name: 'Hang Time', par: 3, gravity: 0.7,
            needsLoft: true,   // a carry: there is no road along the floor
            blurb: 'An asteroid drifts across the way to the far green. Wait for the gap and carry it all, or step across by the near stone.',
            pads: [
                stage(4, 3.5, 3.5),
                stage(-1.5, 11.5, 3),
                (function () {
                    var p = stage(6.5, 16.5, 3.4);
                    p.bumps = [channel(6.5, 16.5, 3.2, 1.9, ROID.rim)];
                    return p;
                })()
            ],
            extra: [(function () {
                var w = meteor(ROID.x, ROID.z, ROID.s, ROID.base + 0.3);
                w.h = ROID.s;
                w.move = { axis: 'x', amp: ROID.amp, speed: ROID.speed, phase: 0 };
                return w;
            })()],
            tee: { x: 4, z: 2.5 }, cup: { x: 6.5, z: 16.5 }
        }),
        build((function () {
            /* The slide. The tee stands SLIDE.h above the green and the only
               road down is a chute that snakes, an S of boards with a rail
               round the outside of each bend and nothing at all on the
               inside. The slope gives the ball its pace, so what the stroke
               decides is how it meets the first bend. Rolled in gently it
               leans on each rail in turn and is handed down to the green;
               hit hard it comes off the first rail across the boards and
               over the open side, into space. A putt at the flag leaves the
               tee beside the chute.

               To v1.531.0 the plank was straight and a 45° bank at its foot
               turned the ball on to the pin (the bot with hands 12 rounds in
               20). Before that it was a level plank off to one side of a Z,
               three shots long with no ace on it; that shape is kept in
               tests.html, where it is the planner's proof. */
            var S = SLIDE, bend = { kerb: 'out' };
            var chute = road({ x: S.x, z: 6, dir: 0, w: S.w, y: S.h, kind: 'wood' }, [
                ['arc', S.R, -S.a, bend], ['arc', S.R, 2 * S.a, bend], ['arc', S.R, -S.a, bend]
            ]);
            chute.sz = -S.h / chute.d;
            var z1 = 6 + chute.d;
            return {
                name: 'Slipway', par: 3, gravity: 0.7,
                blurb: 'A slide that snakes, with a rail only on the outside of each bend. Roll it in gently and the rails bring it down.',
                pads: [
                    pad(0, 0, 7, 6, S.h),
                    chute,
                    rounded(pad(0, z1, 7, 7), { nw: 2.5, ne: 2.5 })
                ],
                gaps: [{ x: -1, z: 5.6, w: 9, d: chute.d + 0.8 }],
                tee: { x: S.tx, z: 2 }, cup: { x: S.cx, z: z1 + S.cz },
                /* The first look is down the slide at its first rail. Straight at
                   the flag is over the open side of the bend, at every weight. */
                aim: { x: S.tx + 3.9, z: 9 }
            };
        })()),
        build({
            /* A roller coaster (`coaster`): one hill, a loop that faces the
               tee and a climb on to the green, and the ball rides it on the
               pace it was given. Too soft and it comes back off the hill to
               the tee. Just over the hill is the weight for the pin. Hit a
               lot harder it leaves the track on the way up, and at this
               gravity it flies: the flag is straight ahead, so the leap is a
               second way on, and short of the green there is only space.

               The Crater stood here until v1.584.0 (6/10): a putt down one
               wall of a bowl and up the other, round two meteorites. The
               ride is Par-King's in Illinois, whose coaster takes the ball
               through a loop and lets it out by the hole. */
            name: 'The Roller Coaster', par: 3, gravity: 0.7,
            blurb: 'Give your ball enough to get over the hill, and it rides the loop round to the green. Too soft and it rolls back. Far too hard and it flies.',
            pads: [
                pad(TRACK.x - 2.2, 0, 4.4, 4),
                pad(5.8, 12.2, 4.4, 2.4, TRACK.g),
                pad(3.0, 14.6, 7.2, 4.6, TRACK.g)
            ],
            coaster: coaster([
                { p: [TRACK.x, 0, 3.75], d: [0, 0, 1] },
                { p: [TRACK.x, TRACK.h * 0.47, 6.4], d: [0, TRACK.up, 1] },
                { p: [TRACK.x, TRACK.h, 9.6], d: [0, 0, 1] },
                { p: [5.9, 1.3, 11.0], d: [-0.65, -0.55, 0.5] },
                { p: [4.0, 0.3, 11.6], d: [-1, 0, 0], loop: { R: TRACK.R, dz: 0.7 } },
                { p: [1.9, 0.6, 12.7], d: [-0.8, 0.25, 0.5] },
                { p: [1.0, 1.6, 14.5], d: [0.1, 0.4, 0.9] },
                { p: [3.15, TRACK.g, 16.6], d: [1, 0, 0] }
            ], { hold: TRACK.hold }),
            gaps: [rect(TRACK.x - 0.5, 3.7, 1.0, 0.6), rect(2.7, 16.1, 0.6, 1.0), rect(5.6, 11.9, 4.8, 0.6)],
            tee: { x: TRACK.x, z: 1.3 }, cup: { x: TRACK.cx, z: 16.6 }
        }),
        build({
            /* Two steps up with no ramp on to either, where nothing in any bag
               flies: the floor throws the ball for you. The pin is straight
               ahead (the owner, 3/10: "You should be able to aim directly at
               the hole? This map is trange to me"), so the line is the flag
               and the whole question is the weight. A firm mallet clears both
               steps in one leap off the first pad and has to stop on the top
               green, which is open at the back; anything less goes a step at
               a time, by the second pad.

               To v1.545.0 the top green leaned and a tall glass column stood
               on the line to the flag. */
            name: 'Liftoff', par: 3, gravity: 0.7,
            blurb: 'Straight at the flag. Two steps up, no ramps: the pads do the flying. Firm takes both steps in one leap, and there is nothing behind the pin.',
            pads: [
                pad(0, 0, 7, 10),
                sprung(3.5, 8.7, 1.2, 10.8),
                pad(0, 10, 7, 6, 1.2),
                sprung(3.5, 14.7, 1.2, 8.1, 1.2),
                pad(0, 16, 7, LEAP.d, 2.4)
            ],
            gaps: [{ x: -0.5, z: 15.6 + LEAP.d, w: 8, d: 1 }],
            extra: funnel(9.8, -0.1).concat(funnel(15.8, 1.1)),
            tee: { x: 3.5, z: 2 }, cup: { x: 3.5, z: LEAP.cz }
        }),
        build({
            /* A gravity anomaly in the middle of a round table (`wells`,
               physics.js) and the cup straight behind it. The line at the
               flag goes into the thing; the good line goes ten degrees wide
               of it, either side, with most of a mallet, and is bent round
               the back on to the pin (0.27%). At half a g the pull is most of
               what the ball feels, which is the reason it is on this course.

               It was a sixteen by twenty-two rectangle with the well off the
               line and the pin in a corner, and no line from the tee was ever
               bent as far as the pin: the pull is stronger now (22, from 13)
               and the pin is three units behind the middle, where the bent
               lines from both sides cross. */
            name: 'Orbit', par: 3, gravity: 0.7,
            blurb: 'A black hole in the middle of the table and the cup straight behind it. Swing past, either side, and let it hand you the pin.',
            pads: [stage(9, 9, 9)],
            wells: [{ x: 9, z: 9, pull: 22, core: 0.85 }],
            tee: { x: 9, z: 1.6 }, cup: { x: 9, z: 12 }
        }),
        build({
            /* A lane that runs out on to a crescent round a black hole. There
               is no rail on the hole's side: the pull bends the ball round the
               crescent by itself, and it is the pull and the pace against each
               other. Too soft and it is drawn in off the inside edge; too firm
               and it swings out along the outer kerb and past the pin. No
               jump: to v1.545.0 a pad threw the ball over a gap on to it (the
               owner, 4/10: "Still a bit werid. Perhaps without the rail close
               to the black hole so and remove the jump"). */
            name: 'Apogee', par: 3, gravity: 0.7,
            blurb: 'Let the black hole bend the putt round the crescent to the pin. There is no rail on its side: too soft and it has you.',
            pads: [
                (function () {
                    var p = road({ x: 4, z: 0, dir: 0, w: APO.w, y: 0, caps: true, kind: APO.kind },
                        [['line', APO.line, { kerb: 'both' }], ['arc', APO.R, APO.t, { kerb: 'out' }]]);
                    // The crescent leans out from the hole, so a soft putt waits on it.
                    p.field = [{ gauss: [4 + APO.R, APO.line], a: APO.a, s: 3.8 }];
                    // Level round the tee and the pin.
                    p.calm = [{ x: 4, z: 1.2, r0: 1.5, r1: 3.5, level: 0.05 }, { x: 4 + APO.R - Math.cos(APO.at) * APO.cr, z: APO.line + Math.sin(APO.at) * APO.cr, r0: 1.3, r1: 3, level: APO.level }];
                    return p;
                })()
            ],
            wells: [{ x: 4 + APO.R, z: APO.line, pull: APO.pull, core: 0.9 }],
            tee: { x: 4, z: 1.2 }, cup: { x: 4 + APO.R - Math.cos(APO.at) * APO.cr, z: APO.line + Math.sin(APO.at) * APO.cr }
        })
    ]; };

    /* ── adventure golf, the seventh: Every Way Up ──────────────────────

       The gravity course (v1.337.0): six holes on a station in orbit, where
       the plating under every face is a floor of its own. Every hole is a
       gravity hole (README → "Gravity tiles"): a flat net that physics.js
       plays as it plays any hole, folded by render.js so the ball climbs the
       walls, crosses the ceilings and goes round the outside of things. Each
       hole folds a way no other hole in the game does, in climbing order:

         1. a cup in a wall,
         2. over a hump that leans both ways,
         3. two fans that blow the ball round a hatch and back (no fold),
         4. a helix: a ramp winding up round a mast (no fold at all),
         5. a flying saucer that carries the ball (no fold),
         6. a marching horde to blast through (no fold).

       Every fold has a `view` (render.js → viewCamera): a crane shot that
       glides along beside the ball and never rolls, cuts or closes in.

       Putter and mallet only (CONFIG.MINI_BAG): a lofted ball would fly
       straight across a fold. */
    // Bulkhead's wall, beacon and pin (orbital 1).
    var HATCH = { z: 5, d: 5.8, lip: 1.4, tx: 2.2, px: 3.1, pz: 6.3, qx: 5.2, qz: 7.0, cx: 4.0, cz: 8.8 };
    // Beam Me Up (orbital 5): the deck, the circle on it, and the green it is a map of.
    var ABDUCT = { w: 5.6, d: 11.6, x: 2.8, z: 8.6, r: 1.9, mark: 0.45, scale: 1.8, gx: 4.6, gz: 21, gR: 4.6, gy: 0.9, cx: 3.2, cz: 22.7, R: 1.3, gf: 1.3, dish: 0.12 };
    // Wind Tunnel (orbital 3): the floor in five strips, the two fans, the hatch and the pin.
    var WIND = { w: 5.6, tx: 2.4, z1: 5, d1: 2.8, a1: 11, v: 9, m: 3.2, hx: 2.6, hz: 1.7, hr: 0.9, d2: 2.8, a2: 10, g: 3.8, cx: 2.8, cz: 1.9 };
    // Invaders (orbital 6): the floor, the rows (z of each), what one costs the ball, how they march, the tee and the pin.
    var HORDE = { w: 6.6, d: 15.4, rows: [5.4, 7.4, 9.4], n: 4, pitch: 1.4, size: 0.86, toll: 20, amp: 0.72, speed: 1.25, tx: 3.3, cx: 2.7, cz: 13.2 };
    var HUMP = 0.61;

    /* The Helix (orbital 4): a road up a spiral (physics → field `helix`),
       level at the tee and at the pin. `at` is the ramp's height at an angle. */
    var HELIX = {
        x: 3.6, z: 4, R: 3.6, w: 2.6, turn: 4.45, a: 2.6, cut: 4.46, mast: 0.9, tz: 0.2, pin: 0.36, cr: 4.2, amp: 1.0, rate: 1.5, kind: 'plate',
        at: function (t) { var v = this.cut - t; return this.a * (v - Math.floor(v / TAU) * TAU) / TAU; },
        end: function () { return Math.PI - this.turn; },
        cup: function () { var t = this.end() + this.pin; return { x: this.x + Math.cos(t) * this.cr, z: this.z + Math.sin(t) * this.cr }; },
        pad: function () {
            var c = this.cup(), p = road({ x: 0, z: 0, w: this.w, y: 0, caps: true, kind: this.kind },
                [['line', this.z], ['arc', this.R, this.turn]]);
            p.field = [{ helix: [this.x, this.z], from: this.cut, dir: -1, a: this.a }];
            p.calm = [
                { x: 0, z: this.tz, r0: 1.7, r1: 4.4, level: this.at(Math.PI + 0.5) },
                { x: c.x, z: c.z, r0: 1.5, r1: 3.4, level: this.at(this.end() + this.pin + 0.3) }
            ];
            return p;
        }
    };
    /* The kerbs of a spiral ramp: short walls each at its own height for the
       ball, one swept rail climbing the ramp for the eye (render.addBend). */
    function spiralKerbs(H) {
        var P = G3.physics, p = H.pad(), out = [], T = 0.34, y;
        [-1, 1].forEach(function (s) {
            var R = H.R + s * (H.w / 2 + T / 2), a0 = Math.PI, a1 = H.end() + (s > 0 ? H.open || 0 : 0), r = H.R + s * (H.w / 2 - 0.05);
            var bend = { cx: H.x, cz: H.z, R: R, a0: a1, a1: a0, t: T, base: -0.35, h: RAIL_H + 0.35, climb: p, cap0: true };
            arc(H.x, H.z, R, a0, a1, { t: T, n: Math.ceil(R * (a0 - a1) / 0.35) }).forEach(function (w) {
                var t = Math.atan2(w.z + w.d / 2 - H.z, w.x + w.w / 2 - H.x);
                y = P.padHeight(p, H.x + Math.cos(t) * r, H.z + Math.sin(t) * r);
                w.base = y - 0.35; w.h = RAIL_H + 0.35; w.kind = 'rail'; w.bend = bend;
                out.push(w);
            });
            var x = -s * (H.w / 2 - 0.05), n = 10, k;
            for (k = 0; k < n; k++) {
                y = P.padHeight(p, x, H.z * (k + 0.5) / n);
                out.push(bank(-s * (H.w / 2 + T / 2), H.z * (k + 0.5) / n, H.z / n + 0.06, Math.PI / 2, { t: T, h: RAIL_H + 0.35, base: y - 0.35, kind: 'rail' }));
            }
            y = P.padHeight(p, x, 0);
            if (s > 0) out = out.concat(arc(0, 0, H.w / 2 + T / 2, Math.PI, TAU, { t: T, h: RAIL_H + 0.35, base: y - 0.35, drawn: 'rail' }));
        });
        return out;
    }

    var orbital = function () { return [
        build({
            /* The opener: one fold, and the cup is in it. A square of floor
               and the bulkhead rising off its far side, a round plate with
               nothing past its edge but space: the flag sticks out of the
               wall at you, near the top. A ball holds on the wall wherever
               it stops, so the question is the weight, and it has a cliff on
               the far side of it. Short waits on the wall for the next putt;
               long goes over the edge.

               Two beacons stand before the flag, so the ace is past them
               on the slant or off a floor rail. To v1.530.2 it was an L with
               a 45° bank in the corner and a railed wall (the bot with hands
               12 rounds in 20). */
            name: 'Bulkhead', par: 3,
            blurb: 'The pin is in the wall. Roll up the bulkhead and stop before the top: past the edge is open space.',
            pads: [
                pad(0, 0, 7, HATCH.z, 0, 'plate'),
                rounded(pad(0, HATCH.z, 7, HATCH.d, 0, 'plate'), { nw: 3.4, ne: 3.4 })
            ],
            faces: { x0: -1, x1: 8, hinges: [{ z: HATCH.z, angle: Math.PI / 2 }],
                view: [{ z: 2, el: 24, d: 9.5, up: 1.2 }, { z: 8, el: 14, d: 9, up: 0.3 }] },
            gaps: [rect(-1, HATCH.z + HATCH.lip, 9, HATCH.d)],
            extra: [bumper(HATCH.px, HATCH.pz, 0.7), bumper(HATCH.qx, HATCH.qz, 0.7)],
            tee: { x: HATCH.tx, z: 1.6 }, cup: { x: HATCH.cx, z: HATCH.cz }
        }),
        build({
            /* Over a hump on the shoulder of the station and down behind it.
               Both faces lean at 35°, and the ground pulls straight into each,
               so a ball stops where it stops. The top has no rails, and the pin
               is behind it and off to one side: the slant to it has to stay on
               the roof. To v1.545.0 it was a block with sheer sides, over the
               top and down the back of it (the owner, 2/10: "Camera is
               nauseous … And too advanced gravity thing here"): a back face
               no steady camera can see is a face not to build. */
            name: 'Over the Hump', par: 3,
            blurb: 'Up one side, over the top, down the other. The pin is behind it, off to one side, and the top has no rails.',
            pads: [
                pad(0, 0, 6, 6),
                pad(0, 6, 6, 3, 0, 'wood'),
                pad(0, 9, 6, 3, 0, 'wood'),
                pad(0, 12, 6, 3, 0, 'wood'),
                pad(0, 15, 6, 6)
            ],
            faces: { x0: -1, x1: 7, r: 2.4, field: true, hinges: [
                { z: 6, angle: HUMP }, { z: 9, angle: -HUMP },
                { z: 12, angle: -HUMP }, { z: 15, angle: HUMP }
            ], view: [{ z: 2, el: 38, d: 11, up: 1.4 }, { z: 10, el: 50, d: 9.5 }, { z: 17, el: 44, d: 9 }] },
            gaps: [rect(-0.6, 9.4, 0.9, 2.2), rect(5.7, 9.4, 0.9, 2.2)],
            tee: { x: 3, z: 1.6 }, cup: { x: 4.3, z: 18.6 }
        }),
        build({
            /* The fans do the steering (`breeze`, physics.js "a fan"). There
               is a hatch open in the middle of the floor, on the line to the
               flag. The first fan blows the ball round one side of it and the
               second blows it back to the pin, and how far each of them moves
               it is how long it is in the air. So there is a weight for every
               line a little left of the flag: a firm putt goes straighter. On
               the line itself most weights are down the hatch, and a soft
               putt stops beside it.

               Giant Steps stood here until v1.587.0, up two risers with the
               gravity turned (2/10: "Camera Soo bad"). Fans that blow the
               ball are in Mini Golf Resort. */
            name: 'Wind Tunnel', par: 3,
            blurb: 'Putt into the wind and let the fans steer. The first blows you round the open hatch, the second back towards the pin. The harder you putt, the less they move you.',
            pads: [
                pad(0, 0, WIND.w, WIND.z1),
                breeze(0, WIND.z1, WIND.w, WIND.d1, 1, WIND.a1, WIND.v),
                (function () {
                    var p = pad(0, WIND.z1 + WIND.d1, WIND.w, WIND.m);
                    p.voids = [{ x: WIND.hx, z: WIND.z1 + WIND.d1 + WIND.hz, r: WIND.hr }];
                    return p;
                })(),
                breeze(0, WIND.z1 + WIND.d1 + WIND.m, WIND.w, WIND.d2, -1, WIND.a2, WIND.v),
                pad(0, WIND.z1 + WIND.d1 + WIND.m + WIND.d2, WIND.w, WIND.g)
            ],
            tee: { x: WIND.tx, z: 1.4 }, cup: { x: WIND.cx, z: WIND.z1 + WIND.d1 + WIND.m + WIND.d2 + WIND.cz }
        }),
        build({
            /* The owner on Blast Doors, which stood here (up a wall and along a
               ceiling between two sliding doors), 2/10: "Re think deisng.
               Helix perhaps?" A ramp winds up the outside of the station's
               mast, two thirds of a turn and three units of height, and the
               pin stands at the top of it with nothing behind. A firm ball rides
               the outer kerb the whole way round, and the blast door slides
               across the ramp on the far side. So it is one long putt: when,
               and how hard. Too soft and the ball waits where it stopped. */
            name: 'The Helix', par: 3,
            blurb: 'The ramp winds up round the mast to a pin at the very top. Ride the outside kerb, time the blast door, and stop before the end.',
            pads: [HELIX.pad()],
            extra: spiralKerbs(HELIX).concat([
                pillar(HELIX.x, HELIX.z, HELIX.mast, { h: HELIX.a + 0.3, tint: 0x5fd4ff }),
                slider(HELIX.x - 0.2, HELIX.z + HELIX.R - 0.65, 0.4, 1.3,
                    { axis: 'z', amp: HELIX.amp, speed: HELIX.rate, base: HELIX.at(Math.PI / 2) - 0.1, h: 0.9 })
            ]),
            view: [{ z: 0, el: 47, d: 12.5, up: 0.6, mid: { x: HELIX.x, y: HELIX.a / 2, z: HELIX.z } }],
            aim: { x: 0, z: HELIX.z },
            tee: { x: 0, z: HELIX.tz }, cup: HELIX.cup()
        }),
        build({
            /* A flying saucer hangs over the end of the tee's deck, and there
               is nothing between there and the green but space. A ball that
               stops in the circle under it is beamed up, flown over and let
               go (physics.js, "a flying saucer"): and the circle is a map of
               the green, a flag on it and all, so where the ball stopped is
               where it comes down, ABDUCT.scale times as far out. The whole
               hole is one putt of the right weight on the right line, and how
               far that one missed by is how long the next one is.

               Short of the circle is another go. Past it there is no rail.

               To v1.592 it was Inside Out, up a wall, over a ceiling and on
               to the roof (the owner, 4/10: "Camera bad"). */
            name: 'Beam Me Up', par: 3,
            blurb: 'Stop your ball in the beam and the saucer takes it across. The circle is a map of the green: stop on the little flag and it drops in the hole.',
            pads: (function () {
                var B = ABDUCT, g = pad(B.gx - B.gR, B.gz - B.gR, 2 * B.gR, 2 * B.gR, B.gy);
                g.r = g.rIn = B.gR;
                g.res = 0.3;
                g.bumps = [mesa(B.cx, B.cz, B.R, B.gf, -B.dish)];
                return [rounded(pad(0, 0, B.w, B.d), { sw: 1.6, se: 1.6 }), g];
            })(),
            saucer: { x: ABDUCT.x, y: 0, z: ABDUCT.z, r: ABDUCT.r, mark: ABDUCT.mark, scale: ABDUCT.scale, gx: ABDUCT.gx, gz: ABDUCT.gz },
            gaps: [rect(-0.5, ABDUCT.d - 0.4, ABDUCT.w + 1, 0.9)],
            tee: { x: ABDUCT.x, z: 1.5 }, cup: { x: ABDUCT.cx, z: ABDUCT.cz }
        }),
        build({
            /* Three rows of little creatures out of an old arcade machine,
               marching from side to side across the way to the pin, each row
               against the next. They are bricks that walk (`invaders`,
               physics.js "bricks"): one that is hit hard enough goes to bits
               and takes pace off the ball, and stays gone. So the weight goes
               with the moment: through the gaps it is one weight, through two
               of them another, and past the pin the floor ends.

               To v1.592 it was Overhang, a climb up a leaning wall (the owner,
               3/10: "Camera bad"). */
            name: 'Invaders', par: 3,
            blurb: 'Blast through the marching rows or slip between them. Every one you hit slows the ball, and there is no rail behind the pin.',
            pads: [rounded(pad(0, 0, HORDE.w, HORDE.d), { sw: 1.4, se: 1.4 })],
            bricks: true, horde: true,
            extra: invaders(HORDE),
            gaps: [rect(-0.5, HORDE.d - 0.4, HORDE.w + 1, 0.9)],
            tee: { x: HORDE.tx, z: 1.4 }, cup: { x: HORDE.cx, z: HORDE.cz }
        })
    ]; };

    /* ── the long game, the last of three: Dunmore Heath ──────────────────

       The long game again, and deliberately not a second Ashdown Park.

       Ashdown is a park with a hillside under it: trees down both sides, a
       terrace or two, and the shape of the country as the setting rather than
       as the hole. Dunmore has almost nothing in the air. What it has instead
       is the ground itself — a crest across the driving line, a hollow that
       gathers everything short, a punchbowl, a spiral of country that breaks a
       putt twice in opposite directions, one ravine that is not a hazard so
       much as a decision, and a fairway that climbs a hillside for twenty
       units and hides the green over the top of it.

       All of it is one field per hole, shared by every strip (`shape`), which
       is what lets a crest run clean from boundary to boundary without the
       rail generator finding a cliff down the middle of the fairway. The holes
       are wide for the same reason: a landform needs room to be a landform,
       and a ridge with six units either side of it is a speed bump.

       The two things it borrows from the courses either side of it are the
       ones that turned out to be about ground rather than about furniture. A
       green may be a disc laid into the heather (Whinstone’s trick), and a row
       of `bands` may tilt and carry its level into the next one, so a hole
       climbs to a shelf or lies on the side of a hill instead of standing on a
       table. **The Beacon** is entirely the second of those: twenty units of
       fairway rising at a ninth, and a green you cannot see from the tee
       because it is over the shoulder of the climb rather than behind a hump
       somebody drew.

       It has water now, too, and moorland water rather than parkland water:
       a burn down the inside of Gorse Corner, a tarn on the summit beside the
       Beacon's green, and on Long Ling a burn across the lay-up and a pond off
       the green. And a hole is built for the bag it is played with (PLAN.md
       §0): the trouble is where a drive off that tee comes down.

       And the rough is heather. It is `rough` like anywhere else — the engine
       has one word for it — but the fairways here are narrow and it runs right
       up to their edge, so missing one does not lose you the ball. It loses
       you the club you wanted to hit next.

       There is no fence on this one either, for the reasons written over
       Ashdown Park, and it costs more here than it does there: a hole whose
       fairways are this narrow with heather this close to them is a hole where
       the difference between the rough and the boundary is a couple of units
       of run. */

    var dunmore = function () { return [
        (function () {
            /* A crest across the driving line, and the bells beyond it: two
               pot bunkers seven units deep lying exactly where a full drive
               off a flat tee runs out, with a neck of fairway under two units
               wide between them on the line to the flag. Thread it, go round
               either side, or stop short of the pair — and then a climb on to
               the shelf the green sits on, with a hollow off its right side.
               The shelf stands up a heather bank now (v1.13x.0), two and a
               half units over the landing ground, so the approach is played
               up at a green you see the flag of and not the putting surface.

               The crest is overlapping humps rather than one wide one because
               a single raised cosine wide enough to cross a hole is also tall
               enough in the middle to be a pimple; three at a third of the
               height each add along their line into a ridge with a flat top.
               It sits in a flat row, and so do the bells (an inlay across a
               row seam is not flush). */
            var field = ridge(5, 17, 17, 17, 6, 0.6, 3)
                .concat(massif(-3.5, 15, 11, 2.5, 5))
                .concat([hill(20.5, 55, 3, -0.6), hill(19, 22, 3, -0.5)]);
            var heath = commons(-12, [
                [18,                    [7, rgh], [8, fwy], [7, rgh]],
                [18,                    [7, rgh], [8, fwy], [7, rgh]],
                [16,                    [5, rgh], [12, fwy], [5, rgh]],
                [{ d: 3, sz: 0.5 },     [22, rgh]],
                [{ d: 5, sz: 0.24 },    [6, rgh], [10, fwy], [6, rgh]],
                [14,                    [6, rgh], [10, fwy], [6, rgh]],
                [3,                     [22, rgh]]
            ]);
            var ground = shape(scoop(heath.pads, { seed: 3 }), field);
            // Two tiers on the slant: the pin is up on the back left one.
            var green = tourGreen(ground, 11.5, 55.8, 4.9, 3.9, { seed: 8121, bumps: [
                terrace(16.4, 58.9, 3.4, 4.6, 0.37), knob(5.6, 53.2, 3.0, 0.18)
            ] });
            return build({
                name: 'Bell Heather', par: 4, long: true, shaped: true, open: true,
                blurb: 'Drive under the railway viaduct, and between the bells or short of them. Then a climb to a green in two tiers, the pin on the top one.',
                pads: ground.concat([
                    inlay(ground, 8.3, 32.5, 1.9, snd, 3.6),
                    inlay(ground, 13.9, 33.5, 1.9, snd, 3.6),
                    green
                ]),
                fence: widen(heath.fence, 5, 5),
                extra: [].concat(
                    forest(2, 12, 0.6, 5, 3, 8103, { gap: 2.2, clear: [keep(1.5, 19, 4.4)] }),
                    viaduct(21.8, 1.9, { at: 12.2, span: 5.2, pier: 1.3, spring: 4.2, deck: 8.2, lo: -10, hi: 32, x0: -84, x1: 108 }),
                    forest(-3, 38, 1.8, 16, 7, 8105, { gap: 2.6, clear: [keep(1.5, 19, 5), keep(-3, 22.7, 4)] }),
                    forest(25, 40, 1.8, 15, 7, 8107, { gap: 2.6, clear: [keep(20.5, 16, 4.5)] }),
                    crags(0.6, 15.6, 3.4, 5, 8101, { s: 1.3, h: 1.0 }),
                    crags(20.5, 16, 3, 4, 8117, { s: 1.15, h: 0.9 }),
                    // Closer in round the green, and two on the right of the climb.
                    [tree(2.2, 55), tree(4, 58), tree(4.6, 51.2), tree(18.6, 50.4), tree(19.8, 53.4), tree(18.9, 63), tree(7.2, 64), tree(18.2, 44)]
                ),
                tee: { x: 11, z: -9 }, cup: { x: 14.7, z: 57.7 }
            });
        })(),
        (function () {
            /* A real dogleg. North off a knoll, then hard right along the top
               to a green that is wide across the second leg and shallow from
               the south. The inside of the corner is a moorland burn with gorse
               on its far bank, and beyond the gorse a strip of fairway that
               runs up to the turn.

               Two ways round. The long way is the fairway up the left to the
               corner — a full drive runs through it into the bunker at the
               top, so it is three quarters of a swing — and an approach along
               the length of the green. The short way is a full drive over the
               burn on to the strip: only a full one carries it (anything less
               is wet), and it leaves the approach across the green's shallow
               side rather than down its length.

               The whole hillside falls away to the left (`tilt`), a thirtieth
               of a unit for every one across, so the safe side is also the side
               the ground is taking you to. */
            var field = [hill(-2, 41, 4, -0.7)]
                .concat(massif(35, 18, 11, 2.0, 5));
            var heath = commons(0, [
                [{ d: 5, y: 1.6 },     [2, rgh], [8, fwy], [26, rgh]],
                [{ d: 3, sz: -0.45 },  [36, rgh]],
                [14,                   [2, rgh], [9, fwy], [25, rgh]],
                [14,                   [2, rgh], [9, fwy], [6, rgh], [6, fwy], [13, rgh]],
                [8,                    [2, rgh], [28, fwy], [6, rgh]],
                [{ d: 3, sz: 0.25 },   [18, rgh], [14, fwy], [4, rgh]],
                [12,                   [18, rgh], [17, fwy], [1, rgh]],
                [12,                   [36, rgh]]
            ], { e: 14 });
            var ground = shape(tilt(scoop(heath.pads, { seed: 7 }), 0.032, 0, 0, 0), field);
            /* The burn runs down the inside of the corner in a hollow of its
               own, narrow enough that its banks stay off both fairways. */
            var lobes = burn([[13.6, 9.6], [17.6, 13.4], [17.0, 18.4], [13.6, 22.6], [13.4, 28], [14.6, 33.4]], 1.8, 1.1, 8313);
            var wet = clearOf(lobes, 0.5);
            // Water behind the green, all the way along it (the owner).
            var behind = mere(27, 63.6, 8.5, 2.6, 1.9, 8331);
            /* A kidney: a pot in the bay at its front left, and the pin up on
               a shoulder behind that pot. Safe is the right half. */
            var green = tourGreen(ground, 27.4, 52.4, 7.4, 5.3, { seed: 8325, bays: [[29.8, 46.4, 0.18, 0.5]], bumps: [
                terrace(31.8, 54.4, 2.7, 3.8, 0.23), knob(23.2, 51.4, 3.4, 0.2)
            ] });
            return build({
                name: 'Gorse Corner', par: 4, long: true, shaped: true, open: true,
                blurb: 'A dogleg right round a burn and a bank of gorse. Go round, or carry the burn to the strip of fairway beyond it.',
                pads: ground.concat([
                    inlay(ground, 6, 40, 1.6, snd, 2.0),
                    green,
                    inlay(ground, 30.4, 46.0, 1.4, snd, 0.8)
                ]),
                fence: widen(heath.fence, 5, 5),
                water: [pond(ground, lobes), pond(ground, behind)],
                extra: [].concat(
                    forest(16.9, 15, 0.45, 5, 4, 8315, { gap: 2, clear: wet }),
                    forest(25, 25, 0.7, 9, 6, 8317, { gap: 2.2, clear: [keep(30, 26, 4)] }),
                    forest(1, 21.5, 0.6, 12.5, 5, 8319, { gap: 2.2 }),
                    forest(-3, 30, 1.8, 20, 8, 8321, { gap: 2.6 }),
                    forest(39, 32, 1.8, 20, 8, 8323, { gap: 2.6 }),
                    crags(30, 26, 3, 5, 8311, { s: 1.3, h: 1.0 }),
                    [tree(35.4, 46), tree(35.2, 59.2)]
                ),
                tee: { x: 6, z: 2.5 }, cup: { x: 30.9, z: 53.5 }
            });
        })(),
        (function () {
            /* Uphill, and the hill is the hole. Twenty units of fairway rising
               at a ninth of a unit for every one along it — not a hump with a
               summit but a hillside with a top, which is a different thing to
               play up and the reason this is written as tilted rows rather
               than as one wide raised cosine. A cosine broad enough to cross
               the hole is steeper in its middle than a fairway will hold a
               stopped ball on; a constant grade at a ninth is inside it the
               whole way, and it climbs a unit and a half.

               The green is over the shoulder rather than behind anything, so
               the approach is blind for the honest reason: the ground between
               you and it is higher than both of you. It is long and thin —
               ten units down the line and under five across — and it lies on
               the summit beside a tarn, so a pulled approach is wet and a
               pushed one is on the mound off its right side. A pot bunker on
               the face of the climb waits where the drive stops.

               The climb is what makes this a three-shot par four for anybody:
               a driver launched off a slope of a fifth lands almost at once,
               so the second goes a dozen units up the hill rather than thirty.
               That is the hole, and it is why it is shorter than the others. */
            var field = [].concat(
                massif(-4, 21, 10, 1.7, 5),
                [hill(22.5, 51, 2.5, 0.45), hill(6.5, 35, 3.6, 0.4)]
            );
            var heath = commons(0, [
                [6,                     [5, rgh], [9, fwy], [8, rgh]],
                [{ d: 9,  sz: 0.14 },   [6, rgh], [8, fwy], [8, rgh]],
                [{ d: 11, sz: 0.21 },   [6, rgh], [8, fwy], [8, rgh]],
                [{ d: 6,  sz: 0.15 },   [6, rgh], [9, fwy], [7, rgh]],
                [{ d: 5, sz: -0.07 },   [5, rgh], [12, fwy], [5, rgh]],
                [5,                     [6, rgh], [11, fwy], [5, rgh]],
                [16,                    [10, rgh], [10, fwy], [2, rgh]],
                [3,                     [22, rgh]]
            ]);
            var ground = shape(scoop(heath.pads, { seed: 17 }), field);
            // The tarn on the summit, in a hollow and off the green's left.
            var tarn = mere(5.4, 50.5, 2.4, 6.4, 1.9, 8241);
            var lake = pond(ground, tarn);
            /* A bank round the left and the back of the green sheds towards the
               tarn, and the pin is on the tarn's side. */
            var green = tourGreen(ground, 14.4, 50.6, 4.8, 6.6, { seed: 8251, bumps: [knob(12.1, 46.6, 3.2, 0.22),
                backstop(12.2, 50.6, 7.4, 4.4, 0.36, -0.7, 2.0)
            ] });
            return build({
                name: 'The Beacon', par: 4, long: true, shaped: true, open: true,
                blurb: 'Four units of climb, and over the top a green banked towards the tarn beside it.',
                pads: ground.concat([
                    inlay(ground, 14.5, 21, 1.5, snd, 2.2),
                    green
                ]),
                fence: widen(heath.fence, 5, 5),
                water: [lake],
                extra: [].concat(
                    forest(1.8, 16, 0.6, 8, 4, 8243, { gap: 2.2 }),
                    forest(20.2, 33, 0.6, 5, 4, 8245, { gap: 2.2 }),
                    forest(-3, 30, 1.8, 16, 7, 8247, { gap: 2.6, clear: [keep(2.6, 28, 5.2), keep(-1.5, 50, 3.6)].concat(clearOf(tarn)) }),
                    forest(25, 30, 1.8, 16, 7, 8249, { gap: 2.6, clear: [keep(19.4, 24, 4.2)] }),
                    crags(2.6, 28, 3.6, 6, 8231, { s: 1.4, h: 1.1 }),
                    crags(19.4, 24, 3, 4, 8237, { s: 1.2, h: 0.95 }),
                    crags(-1.5, 50, 2.5, 4, 8239, { s: 1.2, h: 0.9 })
                ),
                tee: { x: 10, z: 3 }, cup: { x: 12.4, z: 51.6 }
            });
        })(),
        (function () {
            /* A punchbowl, and the shape of it is decided by one rule the
               tests enforce rather than by taste: ground may not be steeper
               than the surface it is cut into will hold a ball on. A rim
               steep enough to feed a ball back to the pin is far steeper than
               a green holds — so the rim is not on the green. It stands out
               in the heather, which holds better than twice as much, and the
               green is the small flat disc of ground in the middle that every
               one of the six humps stops short of. Which is what a punchbowl
               is: a small green at the bottom of a bowl of something else.

               The green is a disc rather than a rectangle for the same reason
               Whinstone’s are: a bowl is round, and a square green at the
               bottom of a round one reads as a mistake from the tee. Every
               hump on the ring is placed to stop exactly at its rim — nothing
               may roll under an inlay, because an inlay wins a tie in
               `surfaceUnder` and loses outright to ground that has been lifted
               above it. */
            /* Rebuilt in v1.333.0 (the owner: "The hills along the green are
               too symmetrical. Can you make the green on a hill instead with
               different plateaus and advanced geometry. And move back the
               trees a little"). The punchbowl's six even humps are gone. The
               green stands on the top of a knoll of three treads, set right
               of the line and back (physics → `terrace`, squared off a
               little by its p-norm), and every tread is level, so a ball one
               short stops a tier down and putts up a bank, or chips; one
               long runs off the back and down. The two hills either side are
               no longer a pair: a broad one behind on the left, a low one
               forward on the right. The knoll is the row's own field (the
               treads read as ground, not inlays), the row raised by its
               height so the foot meets the rows before it level. */
            /* v1.377.1 (the owner: "Can the hill for the green be
               smoother?"). Two broad treads instead of three narrow ones,
               their risers spread over three quarters of each tread rather
               than half, so the knoll reads as a soft hill with a shelf in
               it rather than a stack of steps. And the green on top is
               bigger (radius 3.6 from 3.0) with a low knob behind it on the
               right and the cup forward on the left, so a putt from the back
               has a break to read rather than a straight roll — the owner's
               "bigger greens" and "short game too easy" (RATINGS → meta,
               point 2). */
            /* v1.614.0: it was 19 units and a nine iron, and the owner had it at
               4. The knoll has gone eighteen further off, over a loch, and
               something lives in the loch. Its humps come up and go down on
               the line: a ball that comes down on one is thrown on to
               the green. The dry way is the grass on the left. */
            var KX = 12.2, KZ = 40.3, KA = 1.5;
            var field = massif(-9, 44, 13, 2.6, 5)
                .concat(massif(38, 32, 8, 1.3, 4));
            var heath = commons(0, [
                [{ d: 4, y: 4.9 },      [6, rgh], [8, fwy], [14, rgh]],
                [{ d: 4, sz: -1.04 },   [28, rgh]],
                [{ d: 4, sz: -0.1 },    [28, rgh]],
                [15,                    [22, rgh], [6, fwy]],
                [26,                    [28, rgh]]
            ], { w: 18, e: 14 });
            var ground = shape(scoop(heath.pads, { seed: 5 }), field);
            ground.forEach(function (p) {
                if (p.z < 26.9 || p.inlay) return;
                p.y += KA;
                p.field = (p.field || []).concat([{ terrace: [KX, KZ], a: KA, n: 2, step: 3.2, r0: 4.0, w: 0.75, p: 2.6 }]);
            });
            var sand = coast(inlay(ground, 18.6, 28.4, 2.4, snd, 1.4), 0.13, 8371);
            var pot = coast(inlay(ground, 5.6, 30.6, 1.4, snd, 1.2), 0.1, 8372);
            var loch = pond(ground, mere(6, 20.9, 18, 6.4, 2.2, 8375));
            var green = inlay(ground, KX, KZ, 3.6, grn);
            sculptGreen(ground, green, [knob(10.5, 42.2, 2.2, 0.16), knob(14.6, 36.8, 1.5, 0.11)]);
            return build({
                name: 'The Loch', par: 3, long: true, shaped: true, open: true,
                blurb: 'Over the water to a big green on a soft knoll. Something lives in the loch: catch one of its humps while it is up and it throws your ball on to the green.',
                pads: ground.concat([sand, pot, green]),
                fence: widen(heath.fence, 6, 6),
                woods: { back: 3 },
                water: [loch],
                monster: { at: [10.9, 13.9, 16.6], z: 21, neck: 8.5, tail: 18.5, y: loch.y, every: 7, tx: 11, tz: 38.6, lean: 0.9, up: 10, fly: 1.17 },
                extra: [].concat(
                    crags(-7, 34, 3.5, 6, 8353, { s: 1.4, h: 1.1 }),
                    crags(27, 33, 3.2, 4, 8363, { s: 1.3, h: 1.0 })
                ),
                tee: { x: 10, z: 2.9 }, cup: { x: 14, z: 39.7 }
            });
        })(),
        (function () {
            /* Three shots, and the middle one is not yours if you do not want
               it. v1.629.0 (4 with the owner; from the tee there was a dark
               green shoulder and nothing past it): the tee is up on a bank and
               the whole valley lies below, with a giant of stacked stones in
               it. A drive that rolls into the dish at his feet he hits on over
               the burn himself. Down the middle, past him, the second is the
               old one: lay up short of the burn, which slants across just
               where a full one comes down, or go over it. The green has gone
               thirty units further on, over a swale. */
            var GIANT = { x: 4.8, z: 43, tx: 15.5, tz: 120, ty: 0.6, fly: 2.8 };
            var field = massif(-7, 66, 10, 2.1, 5)
                .concat([hill(GIANT.x, GIANT.z, 5.4, -0.5), hill(17.5, 30, 5, 0.5), hill(-2, 27, 5, 0.6)])
                .concat(whorl(12, 57.5, 1.5, 3, 3.2, 0.3, 9, 1.5))
                .concat(ridge(9, 116, 17, 116, 2.6, -0.38, 3));
            var heath = commons(0, [
                [{ d: 6, y: 3.6 },      [6, rgh], [10, fwy], [8, rgh]],
                [{ d: 8, sz: -0.26 },   [24, rgh]],
                [{ d: 15, sz: -0.101 }, [24, rgh]],
                [32,                    [1, rgh], [16, fwy], [7, rgh]],
                [17,                    [24, rgh]],
                [{ d: 5, sz: 0.12 },    [6, rgh], [12, fwy], [6, rgh]],
                [30,                    [6, rgh], [13, fwy], [5, rgh]],
                [19,                    [24, rgh]],
                [4,                     [24, rgh]]
            ], { w: 16, e: 14 });
            var ground = shape(scoop(heath.pads, { seed: 11 }), field);
            /* The burn across the valley and the pond off the green's left,
               each in a hollow. */
            var water = [
                pond(ground, burn([[-13, 76.2], [-4, 76.0], [3, 74.4], [9, 74.4], [15, 71.0], [22, 67.4], [33, 66.2]], 2.1, 1.2, 8379)),
                pond(ground, mere(3.8, 121.5, 2.4, 6, 2.0, 8381))
            ];
            var y = G3.physics.surfaceTop({ pads: ground }, GIANT.x, GIANT.z).y;
            // A turtleback: the pin on the flat top, and every side sheds.
            var green = tourGreen(ground, 13.6, 124, 4.8, 4.1, { seed: 8391, bumps: [
                terrace(13.8, 124.5, 1.7, 4.9, 0.39)
            ] });
            return build({
                name: 'Long Ling', par: 5, long: true, shaped: true, open: true,
                blurb: 'A stone giant plays this hole too. Roll your drive to his feet on the right and he hits it on over the burn for you. Or go past him, and lay up or carry the burn yourself.',
                pads: ground.concat([
                    inlay(ground, 18, 47, 1.7, snd, 2.0),
                    inlay(ground, 19.4, 97, 1.7, snd, 2.0),
                    inlay(ground, 20.4, 117.5, 1.7, snd, 1.5),
                    // Right where a full second from the giant's ball would run in (v1.638.0).
                    inlay(ground, 12.4, 115.4, 2.2, snd, 1.4),
                    green
                ]),
                fence: widen(heath.fence, 5, 5),
                water: water,
                giant: Object.assign({ y: y }, GIANT),
                extra: [].concat(
                    forest(-7, 26, 3, 18, 9, 8385, { gap: 2.6 }),
                    forest(29, 34, 3, 26, 12, 8387, { gap: 2.6 }),
                    forest(-5, 98, 3, 18, 8, 8383, { gap: 2.6 }),
                    forest(28, 102, 3, 22, 9, 8389, { gap: 2.6 }),
                    crags(23.5, 40, 3, 5, 8377, { s: 1.3, h: 1.0 }),
                    [tree(22, 125), tree(20.4, 131), tree(6.4, 130)]
                ),
                tee: { x: 12, z: 3 }, cup: { x: 13.8, z: 124.5 }
            });
        })(),
        (function () {
            // The pouch of the trebuchet, and where it sets the ball down.
            var TREB = { x: 8.4, z: 43.5, tx: 15.5, tz: 84, ty: 2.4, fly: 2.2 };
            /* The ravine. It is not a water hazard and it is not a bunker: it
               is ground, two units below the ground either side of it, that
               you are perfectly entitled to play out of and will wish you had
               not had to.

               The tee is on a bluff three and a half units up, and that is what
               makes it a wager rather than a lay-up: off that height a full
               drive carries the whole gorge and only just — a seventh off the
               swing lands on the far bank and rolls back to the floor. So take
               it on and the hole is a drive and a pitch; lay up short of the
               near lip and the second is a full drive over it, and the green is
               a third.

               The far bank climbs to a shelf, with a cross bunker short of it
               and the ground falling away behind, so the approach is uphill
               and has to stop between the two. The gorge is carved (`gully`)
               on a line that bends a unit either way, inside a band of rough
               of its own, and it runs off both edges of the ground — so there
               is no way round it, and the stakes stand back. */
            /* v1.337.0 (the owner: `fix`, `dull`; the bot with hands 3.1 on
               the par four, never in the gorge): the gorge runs on a slant now,
               nearest the tee on the left and furthest on the right, and the
               green has moved right along a fairway that bends to it. So the
               drive is the choice the hole is about: the short carry left
               leaves the longer second over the bunker; the long carry right
               opens the green. The bunker guards the left of the approach and
               a tree the back right, where the two used to stand as a pair. */
            /* v1.625.0 (still 5 with the owner, "more undulated and some more
               obstacles", and from the tee nobody saw a ravine): laid out
               again, a third longer. The tee looks down on the gorge now and
               its sheer side is the far one, bare rock over a burn, so it
               shows. A castle stood across it: a yard with its trebuchet
               still in it on the near lip, a tower and a wall by the green.
               A drive into the yard is hurled over, and leaves a pitch; one
               down the left stays on the grass and leaves a full second. */
            var LIP = [[46, 58.6], [34, 60.2], [25, 62.4], [16, 61.6], [7, 63.4], [-3, 62.2], [-20, 64]];
            var cut = gully(LIP, 8305, { scale: 1.05 });
            var field = massif(33, 24, 10, 1.7, 5)
                .concat([hill(20.5, 28, 5, 0.5), hill(11, 24, 4.5, -0.45), hill(3, 27, 5, 0.6), hill(21, 71, 4, 0.4), hill(9.5, 75, 4.5, 0.45), hill(TREB.x, TREB.z, 4.4, -0.45)]);
            var heath = commons(0, [
                [{ d: 5, y: 5.2 },      [9, rgh], [10, fwy], [9, rgh]],
                [{ d: 5, sz: -0.68 },   [28, rgh]],
                [{ d: 6, sz: -0.2 },    [28, rgh]],
                [{ d: 7, sz: -0.086 },  [28, rgh]],
                [25,                    [12, rgh], [10, fwy], [6, rgh]],
                [8,                     [28, rgh]],
                [{ d: 6, sz: 0.3 },     [28, rgh]],
                [{ d: 6, sz: 0.05 },    [28, rgh]],
                [{ d: 11, sz: 0.03 },   [7, rgh], [14, fwy], [7, rgh]],
                [{ d: 4, sz: 0.17 },    [28, rgh]],
                [22,                    [28, rgh]]
            ], { w: 16, e: 16 });
            var ground = carve(shape(scoop(heath.pads, { seed: 13 }), field), cut, { rock: true });
            var water = pond(ground, burn(LIP.map(function (p) { return [p[0], p[1] - 3.6]; }), 2.2, 1.1, 8311));
            function level(x, z) { return G3.physics.surfaceTop({ pads: ground }, x, z).y; }
            var sand = [inlay(ground, 5.8, 87.4, 1.6, snd, 2.1), inlay(ground, 22.7, 84.8, 1.7, snd, 1.3), inlay(ground, 22.6, 46.5, 2.2, snd, 1.5)];
            // Two shelves and a hollow between: the pin is on the back one, on the left.
            var green = tourGreen(ground, 15.6, 89.6, 5.4, 4.6, { seed: 8309, bumps: [knob(12.6, 87.2, 4.0, 0.25), terrace(18.2, 91.4, 1.7, 4.8, 0.24), spine(11.2, 92.2, 16.4, 86, 2.4, -0.05)] });
            var castle = ruin([
                { x: 2.4, z: 47.2, r: 1.7, h: 6.4, gap: 0.6 },
                { x: 3, z: 42.4, yaw: Math.PI / 2, L: 6, t: 0.8, tops: [3.4, 3.4, 2.2, 1.2, 0.6] },
                { x: 13, z: 49.4, yaw: 0.35, L: 3, t: 0.8, tops: [0.5, 1.0, 0.6] },
                { x: 4.4, z: 95.6, r: 2.0, h: 8.6, gap: 2.4 },
                { x: 8.6, z: 97.6, yaw: -0.25, L: 6.4, t: 0.9, tops: [4.6, 4.6, 3.2, 2.0, 2.6, 1.0] }
            ], level);
            return build({
                name: 'The Ravine', par: 4, long: true, shaped: true, open: true,
                blurb: 'An old castle stood across this gorge, and its trebuchet still works. Drive into the yard on the right and it hurls your ball over. Or keep left, and go over with your second.',
                pads: ground.concat(sand, [green]),
                fence: widen(heath.fence, 5, 5),
                water: [water],
                treb: Object.assign({ y: level(TREB.x, TREB.z) }, TREB),
                extra: castle.concat(
                    forest(-6, 26, 3.5, 20, 9, 8301, { gap: 2.6 }),
                    forest(34, 34, 4, 22, 11, 8303, { gap: 2.6 }),
                    forest(-3, 82, 3.5, 11, 7, 8299, { gap: 2.6 }),
                    forest(29, 84, 3, 13, 8, 8297, { gap: 2.6 }),
                    crags(25, 38, 3, 5, 8291, { s: 1.2, h: 0.8 }),
                    crags(3, 72, 2.6, 4, 8293, { s: 1.2, h: 0.8 }),
                    [tree(24.6, 78), tree(26, 53), tree(23.8, 94)]
                ),
                tee: { x: 14, z: 2.5 }, cup: { x: 18.0, z: 91.2 }
            });
        })()
    ]; };


    /* ── the long game, the fourth of four: Redstone Canyon ────────────────

       Ashdown Park is a park, Whinstone is a dune field and Dunmore is a moor.
       All three are made of ground that rises: a crest, a shoulder, a hillside
       with the green over the top of it. This one is made of ground that is
       *missing*.

       It was built first as a plain with gorges carved into it — two or three
       units down, banked on the far side so a ball in the bottom could be
       played out — and the owner sent it back with one line: the Grand
       Canyon ones want some really high cliffs. A carved gorge cannot have
       them. Its walls are ground, and ground that steep is a cosine with a
       grassy lip; past three units deep it is also a trap, because nothing in
       the bag climbs out of a lie at the foot of a wall.

       So since v1.130.0 the course is built the other way up. The floor of
       the canyon is the bottom of the world (`CANYON_FLOOR`, four units down,
       with the Colorado's thread of water in it), and every piece of ground
       that is played stands on its own walls out of it: a plateau, a rim, a
       bench, a butte, each a `butte` — a disc that `stands`, so its face is
       rock the ball bounces off, and `sheer`, so the face goes all the way
       down. The holes are what is left standing. The faces are four to
       fourteen units tall and banded by height (themes → `strata`), so the
       same beds run level across every wall on the hole, which is what makes
       it read as a canyon rather than as a table.

       Two rules came with it, and both are about the floor:

       - **The floor is out of play wherever it is** (`pad.oob`). A ball that
         goes over an edge falls the whole height of the wall, lands where you
         can see it, and costs a stroke and the shot again — the same as
         water. That is the hazard every hole is built round, and it is also
         the answer to the lie the carved gorges had: there is no foot of a
         tall wall anywhere on the course that a ball can be played from. The
         walls that stand *on* playable ground are short ones — a band behind
         a green, a rim beside a fairway — and the target is always away from
         them.
       - **Nothing standing overlaps anything at its own height.** Two slabs
         with their tops at one level flicker against each other, so where a
         step joins two pieces of ground it is a real step, and a bridge sits
         a hair under the ground at either end of it.

       The rough is scrub and the furniture is stone: `crags` and nothing
       else, which is what a canyon rim has on it — kept well in from the
       edges, because a stone half over the drop is a stone in mid-air
       (audit → prop-afloat). */

    var CANYON_FLOOR = -4;   // the bottom of the canyon, and out of play
    var CANYON_COUNTRY = -4.6;   // themes → canyon.surroundY, which the floor's edge comes down to

    /* A piece of the canyon country standing on its own walls: Coral Keys'
       `cliff` without the beach under it. The edge is `coast`'s seeded
       wave — `wild` how much, `bays` the canyon let in further — and `sx`/`sz`
       tilt it about its own middle, which keeps `y` the height there. */
    function butte(cx, cz, rx, rz, y, o) {
        o = o || {};
        var p = coast(circle(cx, cz, rx, o.kind || 'rough', y, rz),
            o.wild === undefined ? 0.06 : o.wild, keySeed(cx, cz, rx, o), o.bays);
        p.inlay = false;
        p.stands = true;
        p.sheer = true;
        p.weathered = true;          // its wall is cut into buttresses (render.weatherWall)
        if (o.facets) p.facets = true;   // …or, in granite, into planes (render.facetRadius)
        if (o.sx || o.sz) {
            p.sx = o.sx || 0;
            p.sz = o.sz || 0;
            p.y = y - p.sx * (cx - p.x) - p.sz * (cz - p.z);
        }
        return p;
    }

    /* Bare rock: a piece of the country that is out of play wherever it is
       (`oob`), drawn without grass on it. */
    function rock(p) { p.oob = true; return p; }

    /* A butte nobody plays — a temple, in the canyon's own word: a tall
       weathered base with a narrower summit standing on it, set off its
       middle, so the skyline steps in once where a hard bed caps a soft one.
       Three even tiers were tried first and read as a stack of drums. `r` is
       the base's half-width, `top` the height of the summit. */
    function temple(cx, cz, r, top, o) {
        o = o || {};
        var tiers = o.tiers || [[1, 0.7], [0.56, 1]];
        return tiers.map(function (t, i) {
            return rock(butte(cx + (o.lean || 0) * i, cz + (o.leanZ || 0) * i, r * t[0], r * t[0] * (o.rz || 1.15),
                CANYON_FLOOR + (top - CANYON_FLOOR) * t[1], { wild: 0.13, seed: (o.seed || 0) + i * 37 + 5 }));
        });
    }

    /* The bench a rim stands on: the same outline grown by `grow`, `drop`
       under the top, and bare — so the wall under a plateau is two cliffs
       with a step of rock between them, as the canyon's are, and a ball
       that goes over the edge is out on the step or on the floor alike. */
    function ledge(p, drop, grow, seed) {
        var cx = p.x + p.w / 2, cz = p.z + p.d / 2;
        return rock(butte(cx, cz, p.rx + grow, p.rz + grow,
            G3.physics.padHeight(p, cx, cz) - drop, { wild: 0.1, seed: seed || 11 }));
    }

    /* A Redstone hole: the pieces it is made of, stood on the canyon floor.
       The floor runs eighteen units past the stakes, so a ball that crosses
       the boundary lands on something, and it is out of play everywhere —
       inside the stakes as well as past them. `river` is the water in the
       bottom: `burn`'s lobes laid into the floor as a pond, so it is held in
       by the floor's own ground. */
    function redrock(h) {
        var f = h.fence, M = 24, P = G3.physics;
        var floor = pad(f.x - M, f.z - M, f.w + 2 * M, f.d + 2 * M, CANYON_FLOOR, 'rough');
        floor.oob = true;
        var ground = [floor];
        var r = h.river, lobes = r ? burn(r.pts, r.r, r.depth, r.seed) : [];
        var water = r ? [pond(ground, lobes)] : [];
        /* Scree at the foot of every wall that comes down on the floor: a
           string of low humps round the outline, so a face meets the floor
           in a fan of fallen rock rather than a ruled line. Not in the river,
           and not where something else stands over the spot. */
        var rnd = seeded(nameSeed(h.name) ^ 0x51ee), scree = [];
        h.pads.forEach(function (p) {
            if (!p.stands || !p.r) return;
            var cx = p.x + p.w / 2, cz = p.z + p.d / 2, n = Math.ceil(2 * Math.PI * p.r / 2.2), k;
            for (k = 0; k < n; k++) {
                var t = (k + rnd() * 0.6) / n * Math.PI * 2, rr = P.padRadius(p, t) + 0.3 + rnd() * 0.5;
                var x = cx + Math.cos(t) * rr, z = cz + Math.sin(t) * rr, sr = 1.6 + rnd() * 1.2;
                if (h.pads.some(function (q) { return q.stands && P.padContains(q, x, z); })) continue;
                if (lobes.some(function (L) { return Math.hypot(L[0] - x, L[1] - z) < L[2] + sr; })) continue;
                scree.push(hill(x, z, sr, 0.16 + rnd() * 0.2));
            }
        });
        /* …and the floor's own edge let down to the country it carries on
           into: four troughs along its sides that meet the surround (themes →
           canyon.surroundY, -4.6) a hair above it, so there is no step for
           the eye to find where the rectangle ends. */
        var E = 6, drop = CANYON_FLOOR - CANYON_COUNTRY - 0.02;
        var x0 = floor.x, z0 = floor.z, x1 = floor.x + floor.w, z1 = floor.z + floor.d;
        var edge = [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]].map(function (L) {
            return { line: L, r: E, a: -drop, cx: (L[0] + L[2]) / 2, cz: (L[1] + L[3]) / 2 };
        });
        floor.bumps = (floor.bumps || []).concat(scree, edge);
        return build({
            name: h.name, par: h.par, long: true, shaped: true, open: true,
            blurb: h.blurb,
            pads: ground.concat(h.pads),
            fence: f,
            water: water,
            extra: h.extra || [],
            tee: h.tee, cup: h.cup
        });
    }

    var redstone = function () { return [
        (function () {
            /* The introduction, and it says the one thing the player has to
               understand before any of the other five make sense: the canyon
               lies exactly where a drive comes down, and there is nothing at
               the bottom of it but the floor.

               The gorge is nine units across, starting fourteen out, and the
               far side stands a unit and a half higher than the tee — so the
               first thing on the hole is its far wall, six units of red rock
               square across the line, with the river at the foot of it. That
               is the whole of the drive: only a struck driver is still high
               enough twenty-four units out to land on top, and anything less
               meets the wall and goes down it. Carry it and the second is a
               short iron. Lay up on the near side (a seven iron) and the
               second has to climb over the wall and still leaves a putt — par
               either way, and the birdie is for the drive.

               Long is a cliff band three units over the far plateau, so a hot
               approach comes back off rock rather than going over the back.
               Three temples stand round it, the tallest nine and a half units
               up: the first piece of Grand Canyon anybody sees. */
            var near = butte(10, 1, 15, 14, 0.6, { wild: 0.07, bays: [[-6, 8, 0.1, 0.3], [27, -4, 0.08, 0.3]] });
            var far = butte(11, 43, 15, 20, 2.0, { wild: 0.07, bays: [[-6, 40, 0.1, 0.25], [28, 52, 0.09, 0.3]] });
            var band = rock(butte(12, 66, 14, 6.5, 5.4, { wild: 0.1 }));
            return redrock({
                name: 'First Cut', par: 4,
                blurb: 'A canyon right where the drive comes down. Carry all of it, or lay up and carry it with the second.',
                pads: [near, far, band, ledge(near, 2.0, 2.0, 1), ledge(far, 2.4, 2.0, 2)].concat(
                    temple(-8, 20, 5, 9.4),
                    temple(35, 26, 6.5, 7.6, { seed: 3, lean: 0.6 }),
                    temple(-16, 46, 7, 6.4, { seed: 5, leanZ: -0.8 }), [
                    lay(near, 10, 2.5, 4.6, 8.5, 'fairway'),
                    lay(far, 11, 35.5, 5.2, 8.5, 'fairway'),
                    // A dry wash runs across it on the slant, and the pin is behind it.
                    tourGreen([far], 11.5, 54, 4.7, 4.4, { seed: 9111, wild: 0.05, host: far, bumps: [knob(9.7, 59.3, 2.9, 0.22), spine(5.4, 55.6, 17.6, 50.4, 3.1, -0.25)] }),
                    // After the green, so that it takes the end of the wash as well.
                    lay(far, 16.6, 49, 1.5, 1.2, 'sand', { wild: 0.05 })
                ]),
                fence: { x: -2, z: -6, w: 26, d: 68 },
                river: { pts: [[-16, 19.8], [0, 19.0], [14, 20.2], [28, 19.2], [39, 20.0]], r: 1.8, depth: 0.6, seed: 9105 },
                extra: [].concat(
                    crags(1.5, -2, 2.2, 4, 9101, { s: 1.3, h: 1.0 }),
                    crags(19.5, 4, 2.2, 3, 9107, { s: 1.2, h: 0.9 }),
                    crags(21, 37, 2.2, 4, 9109, { s: 1.2, h: 0.9 })
                ),
                tee: { x: 10, z: 0 }, cup: { x: 13.4, z: 57.2 }
            });
        })(),
        (function () {
            /* The same canyon turned a quarter turn, so it is not something to
               get over — it is the edge of the hole, running down the whole
               west side of it, and the plateau leans at it.

               The fairway is a ledge: the rim and a drop of six units on the
               left, a band of rock three units high on the right, and a
               bunker where the drive comes down on the side everybody bails
               to. A thirtieth of a unit of cross-fall for every one across is
               not much to look at, and it is all a ball rolling out on the
               left needs to find the edge.

               The green is the canyon's: out on a point below the rim, with
               the drop on three sides of it, so the approach is played out
               over the void at a target that has nothing behind it. A step
               of a few tenths down from the plateau joins them, and the way
               in from the right is the only one with ground under it. */
            /* The top rolls (v1.542.0, the owner on hole 4: "The top of the
               mountains ain all flat?"): a crest on the slant across the
               landing, a knob on the bail-out side and a swell short of the
               point. */
            var main = shape([butte(11.5, 27, 13.5, 34, 2.0, { wild: 0.06, sx: 0.02,
                bays: [[-6, 24, 0.1, 0.35], [-6, 40, 0.08, 0.3]] })],
                [spine(12.5, 31.5, 6.0, 38.0, 3.6, 0.6), knob(17.2, 22, 4.2, 0.8), knob(13.0, 48.5, 4.0, 0.75), knob(8.4, 16, 3.6, -0.35)])[0];
            var point = butte(-2.6, 56.6, 9.6, 7.8, 1.4, { wild: 0.05 });
            return redrock({
                name: 'The Rim', par: 4,
                blurb: 'Drive through the great arch. The canyon runs the length of the hole down the left, the mesa top rolls towards it, and a wide green is out on a point over the drop.',
                pads: [main, point, ledge(main, 2.4, 2.4, 3), ledge(point, 1.3, 1.8, 4),
                    rock(butte(28, 28, 6.5, 30, 5.4, { wild: 0.08 }))].concat(
                    temple(-16, 32, 5, 9.8, { seed: 7 }),
                    temple(-19, 4, 6.5, 7.0, { seed: 9, lean: -0.7 }), [
                    lay(main, 10.3, 15.5, 5, 20.5, 'fairway'),
                    lay(main, 8.5, 44, 4, 6, 'fairway'),
                    lay(main, 16.8, 33, 1.4, 2.4, 'sand', { wild: 0.05 }),
                    // A turtleback out on the point: it sheds towards the drop.
                    tourGreen([point], -2.8, 56.4, 5.8, 5.2, { seed: 9219, wild: 0.05, host: point, bumps: [terrace(-3.4, 56.2, 1.6, 4.1, 0.32), knob(1.2, 58.6, 2.4, 0.14)] })
                ]),
                fence: { x: -12, z: -5, w: 38, d: 70 },
                river: { pts: [[-6, -19], [-5, 8], [-8, 30], [-15, 52], [-15, 62], [-10, 79]], r: 1.8, depth: 0.6, seed: 9221 },
                extra: [].concat(
                    arch(4.4, 27.5, { span: 9.4, rise: 6.3, y: 1.8, leg: 3, d: 2.8, foot: -4, crown: 1.7 }),
                    crags(20.5, 12, 2.2, 4, 9211, { s: 1.3, h: 1.0 }),
                    crags(18.5, 46, 2.2, 3, 9217, { s: 1.2, h: 0.9 })
                ),
                tee: { x: 11.5, z: -1.5 }, cup: { x: -3.5, z: 56.3 }
            });
        })(),
        (function () {
            /* A par three off a rim seven units up, across a gorge with the
               river in it, to a green on a mesa five units below the tee.

               Straight at the pin is a long downhill carry over the drop, and
               only a full iron gets there: the fall adds a quarter to every
               club, so a five iron at three quarters is the shot. The other
               way across is the stone bridge — a bench off to the east, a
               short iron away, joined to the green's mesa by an arch of rock
               two and a half units wide with the river running under it. Lay
               up on the bench and the second is a pitch over the gap or a putt
               down the bridge. Long is a cliff band behind the green, set into
               the mesa so there is no slot between them, that hands a hot one
               back; anything else that misses is on the floor. */
            var tee = butte(10, 0, 9, 7.5, 7.2, { wild: 0.05 });
            var mesa = butte(8, 24, 7.6, 6.4, 2.2, { wild: 0.06 });
            var bench = butte(23.5, 14.5, 5.5, 5, 3.0, { wild: 0.05 });
            /* The bridge: a road (a pad laid along a curve), drawn as a deck
               with daylight under it. Its ends lie inside the bench and the
               mesa, and it stands four tenths under the one and over the
               other — two pads sharing ground at one level would leave the
               ball's footing to the order they were written in — so the way
               across is two small steps down, and a putt only goes one way. */
            var bridge = road({ x: 19.4, z: 16.6, dir: -0.62, w: 2.6, y: 2.6, kind: 'fairway' },
                [['arc', 10, -0.85]]);
            bridge.hover = true;
            return redrock({
                name: 'Stone Bridge', par: 3,
                blurb: 'Off the rim and down on to a mesa over the river. Or out to the bench and across the stone bridge.',
                pads: [tee, mesa, bench, bridge, ledge(tee, 2.8, 2.0, 5), ledge(mesa, 1.9, 1.6, 6),
                    rock(butte(8, 33.6, 9.5, 5.5, 4.6, { wild: 0.1 }))].concat(
                    temple(-9, 20, 5.5, 9.0, { seed: 11 }),
                    temple(32, 33, 5.5, 8.4, { seed: 13, lean: 0.5 }), [
                    lay(tee, 10, 4.2, 2.0, 1.8, 'fairway'),
                    lay(bench, 23.5, 14.5, 3.6, 3.3, 'fairway'),
                    // A saddle: the pin in the gap between two knobs.
                    tourGreen([mesa], 8, 23.7, 4.8, 4.0, { seed: 9311, wild: 0.05, host: mesa, bumps: [spine(8.7, 27.8, 5.3, 26.9, 2.1, 0.15), knob(5.0, 21.3, 2.5, 0.19), knob(10.8, 26.6, 2.5, 0.19)] })
                ]),
                fence: { x: -2, z: -6, w: 33, d: 46 },
                river: { pts: [[-17, 13.5], [-2, 12.8], [11, 14.2], [16.6, 21], [19.5, 32], [24, 55]], r: 1.6, depth: 0.6, seed: 9303 },
                extra: [].concat(
                    crags(14.5, -2.5, 1.4, 3, 9301, { s: 1.2, h: 0.9 }),
                    crags(26.5, 11.5, 1.4, 3, 9307, { s: 1.1, h: 0.8 })
                ),
                tee: { x: 10, z: 4.2 }, cup: { x: 7.9, z: 23.9 }
            });
        })(),
        (function () {
            /* The tee perched on a rim. It stands on a pinnacle of its own
               eight units up, with the void under it, and the hole is laid
               out below like a map: the fairway six and a half units down,
               the side canyon that bites into the east half of it, the green
               beyond.

               Two units of fall add a third to a drive, so from up here a
               struck one carries forty. The line at the flag crosses six units
               of side canyon thirty-odd out — over it is a short iron to the
               green, and a drive that comes up short meets the far wall and
               goes down it. Round it is the west lane, a bench of its own that
               the fairway steps down on to and off again, and a longer second.
               Each step is four tenths, down the hole, so a ball rolls on
               across them and is never stopped by one. Long of the green is a
               band of rock that hands a hot approach back. (v1.131.0) */
            /* The tops roll (v1.537.0, the owner: "you should have some
               variance. The top of the mountains ain all flat"): a spur down
               the left of the first mesa and a knob on its right, and on the
               second two swells short of the green. Each dies out inside the
               rim, which stays level. */
            var south = shape([butte(9, 19, 14, 13, 1.6, { wild: 0.07, bays: [[-8, 12, 0.08, 0.3]] })],
                [spine(16, 14, 14.5, 23, 3.8, 0.6), knob(3.5, 22, 4, 0.6), knob(8.5, 13, 3.2, -0.3)])[0];
            var lane = butte(1, 35, 6, 9, 1.2, { wild: 0.06 });
            var north = shape([butte(14, 52, 14, 14, 0.8, { wild: 0.07, bays: [[32, 50, 0.1, 0.3]] })],
                [spine(8, 45.5, 13, 50, 3.0, 0.55), knob(20.5, 46.5, 3.6, 0.7), knob(6, 56.5, 4, 0.8)])[0];
            var rim = butte(6, -4, 7, 6, 8.0, { wild: 0.06 });
            return redrock({
                name: 'Long Way Round', par: 4,
                blurb: 'Off a pinnacle with the hole laid out below. Carry the side canyon at the flag, or go round by the west lane.',
                pads: [rim, south, lane, north, ledge(south, 2.2, 2.0, 7), ledge(north, 2.4, 2.0, 8),
                    rock(butte(18, 70, 12, 6, 4.2, { wild: 0.1 }))].concat(
                    temple(33, 21, 6, 9.5, { seed: 15 }),
                    temple(-15, 16, 5.5, 8.0, { seed: 17, lean: -0.6 }),
                    temple(-13, 56, 6.5, 10.5, { seed: 19, leanZ: 0.7 }), [
                    lay(rim, 6, -2, 2.2, 2.0, 'fairway'),
                    lay(south, 9, 18, 4.8, 9, 'fairway'),
                    lay(lane, 1.5, 36, 3.2, 6, 'fairway'),
                    // The pin is down in a bowl at the front, and long is over a knob.
                    tourGreen([north], 18.3, 58.6, 4.7, 4.3, { seed: 9413, wild: 0.05, host: north, bumps: [terrace(16.4, 57.0, 1.8, 3.6, -0.29), knob(19.4, 62.4, 1.7, 0.12)] }),
                    lay(north, 14, 48, 4.5, 6, 'fairway')
                ]),
                fence: { x: -6, z: -9, w: 34, d: 77 },
                river: { pts: [[-20, 6], [-8, 4], [3, 3.5], [12, 34.5], [24, 35.5], [42, 33.5]], r: 1.6, depth: 0.6, seed: 9403 },
                extra: [].concat(
                    crags(19, 13, 2.2, 4, 9401, { s: 1.3, h: 1.0 }),
                    crags(3, 52, 2.2, 3, 9407, { s: 1.2, h: 0.9 }),
                    crags(9.5, -6.5, 1.2, 3, 9411, { s: 1.1, h: 0.8 })
                ),
                tee: { x: 6, z: -1.5 }, cup: { x: 16.6, z: 57.2 }
            });
        })(),
        (function () {
            /* The climb: a par five up the benches of a cliff band, the way
               a trail goes up the inside of the canyon — out east, back west,
               out east again.

               Four benches, each a unit and four tenths over the one before,
               and the green on the top one with the rim standing four more
               behind it. A unit and a half is the height a ball has to be
               flown up, so every shot on the hole is a full one: three quarters
               of a swing tops out under the next bench's lip and comes back
               off its face. And each bench stands a unit or two clear of the
               one below it, so the foot of every riser is a slot down to the
               floor rather than a lie — a ball that comes back off a face is
               out and played again, never sat against a wall nothing in the
               bag climbs. The void off the far side of a bench is the other
               miss, which is where a drive that runs through goes; a band of
               rock stands at the corner of the second bench, where the drive
               runs out, to keep the good one in. (v1.131.0) */
            var a = butte(8, 7, 12, 12, -1.2, { wild: 0.07, bays: [[-8, 14, 0.1, 0.3]] });
            var b = butte(18, 30, 12, 12, 0.2, { wild: 0.07 });
            var c = butte(6, 52, 12, 12, 1.6, { wild: 0.07, bays: [[-10, 60, 0.1, 0.3]] });
            var d = butte(16, 73, 10, 9, 3.0, { wild: 0.06 });
            return redrock({
                name: 'Switchback', par: 5,
                blurb: 'Up the benches of a cliff band: out east, back west and out again, every shot a full one.',
                pads: [a, b, c, d, ledge(a, 1.4, 1.8, 9), ledge(c, 2.0, 1.8, 10),
                    rock(butte(31, 45, 9, 6, 4.4, { wild: 0.1 })),
                    rock(butte(14, 88, 16, 7, 7.0, { wild: 0.1 }))].concat(
                    temple(-14, 30, 6, 9.0, { seed: 21 }),
                    temple(36, 16, 6.5, 7.4, { seed: 23, lean: 0.5 }),
                    temple(-12, 78, 6, 10.0, { seed: 25 }), [
                    lay(a, 8, 5, 4.5, 8, 'fairway'),
                    lay(b, 18.5, 30, 5, 7, 'fairway'),
                    lay(c, 6, 52, 5, 7, 'fairway'),
                    // A ridge up the middle, and the pin out on the left of it.
                    tourGreen([d], 16, 75, 4.6, 4.4, { seed: 9513, wild: 0.05, host: d, bumps: [knob(10.8, 76.0, 2.9, -0.20), spine(14.4, 71.4, 16.3, 78.2, 2.9, 0.24)] })
                ]),
                fence: { x: -7, z: -7, w: 38, d: 90 },
                river: { pts: [[-12, -18], [-8, 10], [-10, 40], [-6, 66], [-9, 92]], r: 1.7, depth: 0.6, seed: 9503 },
                extra: [].concat(
                    crags(1, 12, 2.0, 4, 9501, { s: 1.3, h: 1.0 }),
                    crags(25, 24, 2.0, 3, 9507, { s: 1.25, h: 0.95 }),
                    crags(3, 55, 2.0, 4, 9511, { s: 1.15, h: 0.85 })
                ),
                tee: { x: 8, z: 0 }, cup: { x: 19.6, z: 74.0 }
            });
        })(),
        (function () {
            /* The finish, and the course's real dogleg. The inside of the
               corner is the tallest thing on the card — a temple of bare rock
               fourteen units off the floor, in three tiers — so it is not
               carried, it is gone round: up the east of it from a tee a unit
               over the fairway, then left round its north shoulder as tight as
               you dare, where a ball short and left meets rock and is out.

               Then the canyon, across the whole hole, and the green on a mesa
               on the far side of it: two units over the shelf you play to it
               from and seven over the floor, with nothing under its edges but
               the drop and a band of rock behind it to stop the long one. Two
               units is a full short iron's worth of climb, so the approach is
               the shot the round has been building to — over the void and up,
               with the whole canyon watching. (v1.131.0) */
            var tee = butte(26, 6, 9, 8, 2.4, { wild: 0.06 });
            var east = butte(28, 34, 9, 22, 1.6, { wild: 0.07, bays: [[40, 40, 0.1, 0.3]] });
            var shelf = butte(10, 52, 14, 9, 0.8, { wild: 0.07 });
            var mesa = butte(6, 76, 9, 8, 2.8, { wild: 0.06 });
            return redrock({
                name: 'Redstone', par: 5,
                blurb: 'Up the east of a temple nothing flies, round its shoulder as tight as you dare, then over the canyon to a green on a mesa.',
                pads: [tee, east, shelf, mesa, ledge(shelf, 2.0, 1.8, 12), ledge(mesa, 2.2, 1.8, 13),
                    rock(butte(6, 89, 12, 6, 6.6, { wild: 0.1 }))].concat(
                    temple(7, 24, 11, 10.5, { seed: 27, rz: 1.1 }),
                    temple(44, 62, 6.5, 8.6, { seed: 29 }),
                    temple(-16, 66, 6, 9.4, { seed: 31, lean: -0.6 }), [
                    lay(tee, 27, 4, 2.4, 2.2, 'fairway'),
                    lay(east, 28.5, 32, 4.6, 14, 'fairway'),
                    lay(shelf, 11, 53, 7, 4.2, 'fairway'),
                    // The pin on a top tier at the back right, and a hollow at the front left.
                    tourGreen([mesa], 6, 76, 4.8, 4.4, { seed: 9617, wild: 0.05, host: mesa, bumps: [terrace(3.9, 77.8, 1.9, 3.6, 0.29), knob(9.4, 73.2, 2.4, -0.17)] })
                ]),
                fence: { x: -5, z: -4, w: 40, d: 88 },
                river: { pts: [[-18, 63.5], [-6, 64.5], [10, 63.2], [24, 64.6], [40, 63.8], [49, 64.2]], r: 1.6, depth: 0.6, seed: 9603 },
                extra: [].concat(
                    crags(33.5, 20, 1.6, 4, 9601, { s: 1.35, h: 1.05 }),
                    crags(16.5, 55, 1.6, 4, 9607, { s: 1.25, h: 0.95 }),
                    crags(1, 50, 1.8, 3, 9613, { s: 1.3, h: 1.1 })
                ),
                tee: { x: 27, z: 3 }, cup: { x: 4.3, z: 77.5 }
            });
        })()
    ]; };

    /* ── the long game's trick shots: Hoodoo Bend ─────────────────────────

       The owner (v1.439.0): "would be cool if we could create a map that
       requires trick shots. Like good fades and stuff." So every hole here
       is built round one shot that is not a straight one, and the straight
       way on each is there and costs about a stroke.

       Three things make a bend worth more than a straight ball, and all
       three are needed (README → "Hoodoo Bend"):

       - **Rock nothing flies.** A tree is solid only in its trunk, so a wood
         never made anybody bend a ball. A `spire` tops out well over the
         highest shot in the bag, and it is ground, so what is drawn is what
         is hit.
       - **A landing narrower than the rock's shadow.** A straight ball that
         slips past the edge of a fin half way out finishes twice as far off
         the line at the landing, and there is nothing there but the drop.
       - **`curl`.** Asked-for bends turn 20 degrees elsewhere, which moves a
         drive a unit and a half sideways at the most: too little to see, and
         less than a thumb's own spread. Here they turn HOO_CURL times that
         (swing.js `shape`), and a badly struck one is no worse than it is on
         any other course.

       `trick` is the shot itself: the shape (or two), the club, where it is
       aimed and where it has to come down. game.js puts the club in hand and
       has the bag teach the swipe ("the shaping lesson"), but nothing says or
       draws the shot itself; tests.html plays it, bent and straight, and
       holds the hole to needing the bend. */
    var HOO_CURL = 2.5;
    function spire(cx, cz, r, top, seed) {
        var p = rock(butte(cx, cz, r, r * 1.08, top, { wild: 0.07, seed: seed || 0 }));
        p.crown = { h: 0.55, rings: [[1, 0], [0.86, 0.5, 0.5], [0.5, 0.86]], jit: 0.7, jh: 0.8, n: 12, peak: [0.06, -0.05] };
        return p;
    }
    // A fin: spires shoulder to shoulder, [x, z, r, top] each.
    function fin(list, seed) {
        return list.map(function (q, i) { return spire(q[0], q[1], q[2], q[3], (seed || 0) + i * 13); });
    }
    function hoodoo(h) {
        function P0(a, t) { return Math.hypot(a.x - t.x, a.z - t.z) < 1; }
        var b = redrock(h);
        b.curl = HOO_CURL;
        b.trick = h.trick;
        // The first look, and the aim with it, is where the shot is meant to
        // come down (or the slab it is meant to hit), not the flag behind the rock.
        b.aim = h.look || (P0(h.trick[0].from, h.tee) ? h.trick[0].at : undefined);
        return b;
    }

    var hoodoos = function () { return [
        (function () {
            var tee = butte(0, -1, 7, 6, 1.0);
            var shelf = butte(-2.5, 37, 5.6, 7.4, 0.6);
            var safe = butte(11.2, 31, 5.4, 7.4, 0.6);
            var home = butte(-5, 57, 7.4, 6.8, 1.4);
            return hoodoo({
                name: 'Banana', par: 4,
                blurb: 'A fin of rock stands on the straight line. Bend the drive round it from left to right, or play out left and take the long second.',
                pads: [tee, shelf, safe, home, ledge(tee, 2.2, 1.8, 1), ledge(shelf, 2.0, 1.6, 2), ledge(home, 2.2, 1.8, 3)].concat(
                    fin([[0.1, 16, 2.1, 8.6], [-3.4, 16.8, 2.4, 10.4], [-7.2, 15.8, 2.4, 9.0]], 11), [
                    lay(tee, 0, 0, 2.4, 2.4, 'fairway'),
                    lay(shelf, -2.5, 37, 3.9, 5.6, 'fairway'),
                    lay(safe, 11.2, 31, 3.8, 5.6, 'fairway'),
                    lay(home, -5, 57, 4.8, 4.4, 'green', { wild: 0.05 })
                ]),
                fence: { x: -14, z: -7, w: 32, d: 72 },
                tee: { x: 0, z: 0 }, cup: { x: -5, z: 57.5 },
                trick: [{ from: { x: 0, z: 0, r: 2 }, shapes: ['fade'], clubs: ['driver'], at: { x: 0, z: 33 },
                    land: { x: -2.5, z: 37, rx: 5.6, rz: 7.4 } }]
            });
        })(),
        (function () {
            var tee = butte(0, -1, 7, 6, 1.6);
            var home = butte(1.8, 24.5, 5.4, 6.2, 0.8);
            var bench = butte(-11, 16.5, 4.6, 5, 0.8);
            return hoodoo({
                name: 'Behind the Door', par: 3,
                blurb: 'The green hides behind the rock. Start it out right and bend it back in, or pitch across from the bench.',
                pads: [tee, home, bench, ledge(tee, 2.4, 1.8, 4), ledge(home, 2.0, 1.6, 5)].concat(
                    fin([[0.6, 11.4, 2.2, 8.4], [4.4, 12.2, 2.4, 10.8], [8.4, 11.4, 2.5, 9.2]], 23), [
                    lay(tee, 0, 0, 2.2, 2.2, 'fairway'),
                    lay(bench, -11, 16.5, 3.2, 3.6, 'fairway'),
                    lay(home, 1.8, 24.5, 3.9, 4.5, 'green', { wild: 0.05 })
                ]),
                fence: { x: -18, z: -7, w: 32, d: 41 },
                tee: { x: 0, z: 0 }, cup: { x: 2, z: 25 },
                trick: [{ from: { x: 0, z: 0, r: 2 }, shapes: ['draw'], clubs: ['iron5'], at: { x: 0, z: 22 },
                    land: { x: 1.8, z: 24.5, rx: 5.4, rz: 6.2 } }]
            });
        })(),
        (function () {
            /* The whole shot is in view from a high tee: one thin shelf, tipped
               away like a plate about to slide off a table, with nothing behind
               it and the pin past its middle. The tilt is what asks for the spin.
               A ball that lands and runs is gone; one that stops trickles down
               to the pin. Too little tilt and a plain iron holds, too much and
               nothing does (README, "Hoodoo Bend"). The step on the left is the
               way round: near enough for a pitch, which drops in soft. The tee
               stands at the front of its rock so the drop, the shelf's wall and
               the river behind it are all seen over the edge. */
            var tee = butte(0, -3, 6.4, 4.9, 5.5);
            var home = butte(1, 21, 8, 3.8, 0.8, { sz: -0.12 });
            var step = butte(-10.5, 10.5, 4.4, 4.2, 0.6);
            return hoodoo({
                name: 'Stop Dead', par: 3,
                blurb: 'One jump down to a thin shelf that tips away from you, and nothing behind it. The step on the left is the careful way.',
                pads: [tee, home, step, ledge(tee, 2.6, 1.6, 6), ledge(step, 2.2, 1.4, 7)].concat(
                    fin([[7.4, 38, 2.2, 2.6], [11.6, 39.4, 2.6, 5.4]], 101), fin([[-7.6, 36.4, 2.4, 3.8]], 107), [
                    lay(tee, 0, -1, 2.4, 2.1, 'fairway'),
                    lay(step, -10.5, 10.5, 3.0, 2.8, 'fairway'),
                    lay(home, 1, 21, 7, 3.2, 'green', { wild: 0.04 })
                ]),
                river: { pts: [[-30, 47], [-14, 45.4], [2, 46.6], [18, 44.8], [30, 46.0]], r: 2.4, depth: 0.6, seed: 9871 },
                fence: { x: -17, z: -9, w: 34, d: 52 },
                tee: { x: 0, z: 0 }, cup: { x: 1.4, z: 21.6 }, look: { x: 1.2, z: 20.4 },
                trick: [{ from: { x: 0, z: 0, r: 2 }, shapes: ['backspin'], clubs: ['iron9'],
                    at: { x: 1.2, z: 19.6 }, land: { x: 1, z: 21, rx: 8, rz: 3.8 } }]
            });
        })(),
        (function () {
            var tee = butte(0, -1, 7, 6, 1.6);
            var home = butte(6.5, 17, 8.2, 5.6, 0.6);
            var bench = butte(-10, 14, 4.6, 5, 0.6);
            return hoodoo({
                name: 'Off the Wall', par: 3,
                blurb: 'The green is round the corner and nothing goes round it. Hit the slab and let the ball come off it on to the green.',
                pads: [tee, home, bench, ledge(tee, 2.4, 1.8, 12), ledge(home, 2.0, 1.6, 13), ledge(bench, 2.2, 1.5, 16)].concat(
                    fin([[3.6, 7.8, 2.2, 8.6], [7.8, 8.0, 2.4, 10.4], [12.0, 7.4, 2.3, 9.0]], 83),
                    fin([[-4.6, 13.2, 1.8, 9.6], [2.6, 21.6, 1.9, 8.8]], 91), [
                    lay(tee, 0, 0, 2.2, 2.2, 'fairway'),
                    lay(bench, -10, 14, 3.2, 3.6, 'fairway'),
                    lay(home, 8.4, 17.2, 4.7, 3.6, 'green', { wild: 0.05 })
                ]),
                fence: { x: -17, z: -7, w: 38, d: 35 },
                extra: [bank(0, 17, 9, -Math.PI / 4, { t: 0.9, h: 7, base: -0.6, kind: 'slab' })],
                tee: { x: 0, z: 0 }, cup: { x: 8.8, z: 17.4 },
                trick: [{ from: { x: 0, z: 0, r: 2 }, shapes: ['straight'], clubs: ['iron'], at: { x: 0, z: 17 },
                    land: { x: 8.4, z: 17.2, rx: 4.7, rz: 3.6 } }]
            });
        })(),
        (function () {
            var tee = butte(0, -1, 7, 6, 1.0);
            var one = butte(2.5, 37, 5.6, 7.4, 0.6);
            var safe1 = butte(-11.5, 33, 5.4, 8, 0.6);
            /* The second shot goes under (the owner, v1.455.0: "add a shaped
               shott that requires a topped low arch to clear"): an arch over
               the drop, its underside a unit and a bit over the ball. The
               lowest straight shot that carries the drop is twice as high
               there, and a ball that rolls goes over the edge. */
            var two = butte(0, 60.6, 5.8, 10.4, 0.4);
            var safe2 = butte(-13.5, 64, 6, 9, 0.8);
            var home = butte(-4, 87, 8.2, 7.4, 1.2);
            return hoodoo({
                name: 'Slalom', par: 5,
                blurb: 'Bend the drive in round the fin, then keep the next one low: it goes under the arch or not at all. Or keep to the right the whole way.',
                pads: [tee, one, safe1, two, safe2, home, ledge(one, 2.0, 1.6, 8), ledge(two, 2.0, 1.6, 9), ledge(home, 2.2, 1.8, 10)].concat(
                    fin([[-0.1, 16, 2.1, 8.8], [3.6, 16.8, 2.4, 10.6], [7.4, 15.8, 2.4, 9.2]], 31),
                    fin([[-6.2, 50, 2.6, 10.2], [8.6, 50, 2.7, 11.4]], 47), [
                    lay(tee, 0, 0, 2.4, 2.4, 'fairway'),
                    lay(one, 2.5, 37, 3.9, 5.6, 'fairway'),
                    lay(safe1, -11.5, 33, 3.8, 6, 'fairway'),
                    lay(two, 0, 61, 4.2, 8.2, 'fairway'),
                    lay(safe2, -13.5, 64, 4.2, 7, 'fairway'),
                    lay(home, -4, 87, 5.4, 4.8, 'green', { wild: 0.05 })
                ]),
                fence: { x: -21, z: -7, w: 34, d: 104 },
                extra: [wall(-5.2, 47.8, 12.8, 4.4, 6.6, { base: 1.8, kind: 'lintel' })],
                tee: { x: 0, z: 0 }, cup: { x: -4, z: 87.5 },
                trick: [{ from: { x: 0, z: 0, r: 2 }, shapes: ['draw'], clubs: ['driver'], at: { x: 0, z: 33 },
                    land: { x: 2.5, z: 37, rx: 5.6, rz: 7.4 } },
                    { from: { x: 2.5, z: 37, r: 8 }, shapes: ['topped'], clubs: ['wood3', 'iron5'], at: { x: 0.4, z: 60 },
                    land: { x: 0, z: 60.6, rx: 5.8, rz: 10.4 }, test: { x: 2.5, z: 37.5 } }]
            });
        })(),
        (function () {
            var tee = butte(0, -1, 7, 6, 2.2);
            var home = butte(0, 35.5, 5.5, 7, 1.0);
            var bench = butte(-14, 19.5, 6, 7, 1.0);
            return hoodoo({
                name: 'Corkscrew', par: 4,
                blurb: 'One tower dead ahead, and the green right behind it. Bend the drive round either side, or lay up on the bench.',
                pads: [tee, home, bench, ledge(tee, 2.4, 1.8, 14), ledge(home, 2.0, 1.6, 15)].concat(
                    fin([[0, 16.4, 2.3, 12.5]], 61), fin([[9.4, 17, 2.2, 9.4]], 67), fin([[-6.9, 17.6, 1.7, 9.0]], 71), [
                    lay(tee, 0, 0, 2.4, 2.4, 'fairway'),
                    lay(bench, -14, 19.5, 4.4, 5.4, 'fairway'),
                    lay(home, 0, 35.5, 4.3, 5.4, 'green', { wild: 0.05 })
                ]),
                fence: { x: -21, z: -7, w: 38, d: 56 },
                tee: { x: 0, z: 0 }, cup: { x: 0, z: 36.5 },
                trick: [{ from: { x: 0, z: 0, r: 2 }, shapes: ['fade', 'draw'], clubs: ['driver'], at: { x: 0, z: 33 },
                    land: { x: 0, z: 35.5, rx: 5.5, rz: 7 } }]
            });
        })()
    ]; };

    /* ── the long game's puzzle: Bellwater ────────────────────────────────

       Every other hole in the game is the same hole for the last stroke as
       it was for the first. Here a bronze bell stands on each one, and a
       ball that strikes it changes the hole: a gate opens, a gate shuts, a
       lake goes down and there is a green on the bottom of it (physics.js →
       "bells" has how). So a stroke can be spent on the course instead of on
       the distance, and which stroke that is, is the hole.

       Six holes and six things to do about a bell: ring it, ring it to find
       the green, leave it alone, come off it, race it, and ring three.

       The ground is islands of turf with rock sides (Redstone's `butte`) in
       a mountain lake, and what is left of an abbey on them. The curtain
       walls stand over the highest shot in the bag, so nothing is flown that should be opened; they end in the open so that there is
       a way round for a player who never hits the bell, a stroke dearer.
       The bells are big, two units and more across, because they are shot at
       from a full iron away, and they are solid down to the ground: what is
       drawn is what is hit.

       `needs` is the bells the hole has to have rung before the flag is any
       use, for the club in hand, the turn after a shot and the caddie. */
    var MERE = -0.6, WALL_TOP = 5.8;
    function bell(x, z, o) {
        o = o || {};
        var r = o.r || 1.4, h = o.h || 3.1;
        var w = wall(x - r, z - r, r * 2, r * 2, h, { kind: 'bell' });
        w.seat = 0.1;
        w.rings = { mode: o.mode || 'once', secs: o.secs, x: x, z: z };
        w.tone = o.tone || 0;
        if (o.give) w.give = o.give;
        return w;
    }
    // The same bronze as a flat plate to come off: it gives most of the pace back.
    function plate(cx, cz, len, yaw, o) {
        var w = bank(cx, cz, len, yaw, { t: 0.7, h: (o && o.h) || 4.6, base: -0.4, kind: 'gong' });
        w.rings = { mode: 'once', x: cx, z: cz };
        w.tone = 0;
        w.give = 0.8;
        return w;
    }
    // Mini golf's bell: waist high, and lively, so the ball comes off it.
    function handbell(x, z, tone) {
        return bell(x, z, { r: 0.46, h: 1.0, give: 0.75, tone: tone });
    }
    // One leaf of a small gate, shut until the bells in `bells` have rung.
    function leaf(x, z, w, d, h, bells) {
        var g = wall(x, z, w, d, h, { base: -0.1, kind: 'portcullis' });
        g.gate = { bells: bells };
        return g;
    }
    // A pinball drop target: a bell that is its own gate. `n` is which bell it is.
    function target(cx, z, w, n) {
        var t = wall(cx - w / 2, z, w, 0.26, 0.62, { base: -0.1, kind: 'target' });
        t.rings = { mode: 'once', x: cx, z: z + 0.13 };
        t.gate = { bells: 1 << n };
        t.tone = n;
        t.give = 0.75;
        return t;
    }
    // A length of curtain wall along x at z, from x0 to x1. It goes down past
    // the lowest the lake falls to.
    function curtain(x0, x1, z, o) {
        o = o || {};
        return wall(x0, z - 0.6, x1 - x0, 1.2, (o.top || WALL_TOP) + 3, { base: -3, kind: 'ashlar' });
    }
    function curtainZ(x, z0, z1, o) {
        o = o || {};
        return wall(x - 0.6, z0, 1.2, z1 - z0, (o.top || WALL_TOP) + 3, { base: -3, kind: 'ashlar' });
    }
    // What is left of the piers: [x, z, height above the turf] each.
    function stumps(list) {
        return list.map(function (q) { return wall(q[0] - 0.5, q[1] - 0.5, 1, 1, q[2] + 1.5, { base: -1.5, kind: 'ashlar' }); });
    }
    // Shut until the bells in `bells` have rung, or `open` until they have.
    function portcullis(x, z, w, d, bells, open) {
        var g = wall(x, z, w, d, 5.6, { base: -0.3, kind: 'portcullis' });
        g.gate = { bells: bells, open: !!open };
        return g;
    }
    function bellHole(h) {
        var P = G3.physics, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, M = 140;
        h.pads.forEach(function (p) {
            minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x + p.w);
            minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z + p.d);
        });
        var lake = rect(minX - M, minZ - M, maxX - minX + 2 * M, maxZ - minZ + 2 * M, MERE);
        if (h.levels) lake.levels = h.levels;
        var b = build({
            name: h.name, par: h.par, long: true, open: true, shaped: true, calm: true, stakes: false,
            blurb: h.blurb, pads: h.pads, water: [lake],
            fence: { x: minX - 2, z: minZ - 2, w: maxX - minX + 4, d: maxZ - minZ + 4 },
            extra: h.extra, decor: h.decor || [], tee: h.tee, cup: h.cup
        });
        return ringUp(b, h);
    }

    /* A built hole with its bells hung: `needs` and the rest off `h`. `any`
       is a hole where one of them is enough to be getting on with. */
    function ringUp(b, h) {
        var P = G3.physics;
        b.bells = [];
        b.walls.forEach(function (w) {
            if (!w.rings) return;
            var top = P.surfaceTop(b, w.rings.x, w.rings.z);
            w.rings.y = top ? top.y : 0;
            w.bell = b.bells.length;
            b.bells.push(w.rings);
        });
        if (h.needs) {
            b.needs = h.needs;
            b.aim = { x: b.bells[h.needs[0]].x, z: b.bells[h.needs[0]].z };
        }
        if (h.look) b.aim = h.look;
        b.says = h.says;
        b.watch = h.watch;      // where a shot at the bell is watched from (render-bells.js)
        if (h.any) b.anyBell = true;
        // A row's other dominoes are the same bell, and what a row sets off comes after it.
        b.walls.forEach(function (w) { if (w.row) w.bell = w.row.head.bell; });
        (h.after || []).forEach(function (c) { b.bells.push(Object.assign({ mode: 'after' }, c)); });
        if (h.after) b.after = true;
        if (h.later) b.later = h.later;
        if (h.looks) b.looks = h.looks;
        if (h.throwers) b.throwers = h.throwers;
        return P.bellState(b, 0);
    }

    /* ── the adventure course that plays itself: Chain Reaction ───────────

       The owner picked it off a list ("3 and 5"): a new kind of golf where
       the ball sets things off. Every hole is a machine of giant toys, and
       every one has the same promise: a first putt that is right runs the
       whole machine and goes in by itself. What "right" means is the hole,
       and it is a different thing each time: soft, firm, stopped in a dish,
       stopped on a disc, on the moment, and all of it in one go.

       The rows are dominoes (`row`), a bell with a rope (physics.js → "chain
       reactions"). The ball rolls through the one it hits. A row runs at
       about six units a second, so it outruns any putt that is going to stop. */
    var ROW = { gap: 0.42, w: 0.46, t: 0.13, h: 0.86 };
    /* A row of dominoes along `pts` ([x, z] each, rounded by the caller),
       one every ROW.gap. `n` is which bell it is. Returns its walls, and the
       seconds from the first to the last of them down. */
    function row(pts, n) {
        var walls = [], left = 0, i, k, head = null;
        for (i = 1; i < pts.length; i++) {
            var ax = pts[i - 1][0], az = pts[i - 1][1], dx = pts[i][0] - ax, dz = pts[i][1] - az;
            var L = Math.sqrt(dx * dx + dz * dz), at = left;
            for (; at <= L + 1e-6; at += ROW.gap) {
                var x = ax + dx * at / L, z = az + dz * at / L;
                var w = wall(x - ROW.w / 2, z - ROW.t / 2, ROW.w, ROW.t, ROW.h, { base: 0, kind: 'domino', yaw: Math.atan2(dx, dz) });
                w.knock = 0.8;
                w.gate = { bells: 1 << n };
                w.link = walls.length;
                if (!head) { head = w; w.rings = { mode: 'once', x: x, z: z }; }
                w.row = { head: head };
                walls.push(w);
            }
            left = at - L;
        }
        for (k = 0; k < walls.length; k++) walls[k].row = { head: head, n: walls.length };
        return { walls: walls, secs: walls.length * G3.physics.LINK };
    }
    // Points round a curve, for a row: centre, radius, from and to (radians, atan2(z, x)).
    function bend(cx, cz, r, a0, a1) {
        var out = [], i, n = Math.max(3, Math.ceil(Math.abs(a1 - a0) * r / 0.2));
        for (i = 0; i <= n; i++) out.push([cx + Math.cos(a0 + (a1 - a0) * i / n) * r, cz + Math.sin(a0 + (a1 - a0) * i / n) * r]);
        return out;
    }
    /* A big book standing across the lane at (x, z), `w` wide and `len` tall,
       that falls away from the tee and is a bridge from then on: shut lane
       before bell `n`, ground after it. `drop` is how much lower it lands. */
    function bridge(x, z, w, len, y, drop, n) {
        var gate = { bells: 1 << n }, p = pad(x - w / 2, z, w, len, y, 'wood', 0, -drop / len);
        var book = wall(x - w / 2, z - BOOK_D, w, BOOK_D, len, { base: y, kind: 'book' });
        p.gate = book.gate = gate;
        return { pad: p, wall: book, look: { kind: 'bridge', bell: n, x: x, z: z, w: w, len: len, y: y, drop: drop } };
    }
    // A first deck, W wide and L long, with a seesaw's plank let into it at z = D.
    function plankDeck(W, L, D, half) {
        var x = W / 2, z0 = D - half - 0.1, z1 = D + half + 0.1, hw = 0.54;
        return [
            rounded(pad(0, 0, W, z0), { sw: 1.2, se: 1.2 }),
            pad(0, z0, x - hw, z1 - z0), pad(x - hw, z0, 2 * hw, z1 - z0, 0, 'wood'), pad(x + hw, z0, x - hw, z1 - z0),
            pad(0, z1, W, L - z1)
        ];
    }
    var PI = Math.PI, BOOK_T = 0.35, BOOK_D = 0.3;

    var CH1 = { w: 4.4, z: 8, gap: 1.9, l: 6.2, cz: 13.4, s: 0.065, fall: 0.15 };
    var CH2 = { w: 5, z: 7.6 };
    var CH3 = { dish: 6.0, v: 6.4, up: 8, y: 1.0, half: 0.9, pivot: 2.4, s: -0.05, cx: 0.7, cz: 6.8 };
    var CH4 = { x: 3, z: 6.6, r: 2.3, w: -2.4 };
    var CH5 = { z: 4.6, a: 0.42, w: 2.2, v: 7.4, up: 8.6, cx: 1.2, cz: 9.6 };
    var CH6 = { v: 7, up: 6.4, half: 0.9, pivot: 4 };
    var chainReaction = function () { return [
        (function () {
            /* The rule, and the soft one: the book stands across the lane until
               the row has got to it, and the ball that gets there first
               bounces off its cover. So the ace is a putt that takes its
               time; the far side runs down to the pin and does the rest. The
               book lands as the row runs out (`fall`), so a firm putt gets
               across too (v1.563.0; the owner on the slower one: "impossible
               to ace"). */
            var W = CH1.w, x = W / 2;
            var r = row([[x, 2.6], [x + 0.32, 2.72]].concat(bend(x + 0.62, 3.7, 1.0, -1.9, 0), [[x + 1.62, CH1.z - BOOK_D - 0.2]]), 0);
            var span = bridge(x, CH1.z, W - 0.5, CH1.gap, 0, 0.12, 1);
            var far = pad(0, CH1.z + CH1.gap, W, CH1.l, -0.12, 'green', 0, -CH1.s);
            far.round = { nw: W / 2, ne: W / 2 };
            var h = {
                name: 'First Domino', par: 2, teeClub: 'putter',
                blurb: 'Roll through the first domino. The row knocks the book over, and the book is the bridge. Give it time to fall.',
                pads: [rounded(pad(0, 0, W, CH1.z), { sw: 1.2, se: 1.2 }), far],
                gaps: [rect(0.2, CH1.z - 0.3, W - 0.4, CH1.gap + 0.6)],
                extra: r.walls.concat([span.wall]), later: [span.pad], looks: [span.look],
                after: [{ of: 0, secs: r.secs + CH1.fall, does: 'book' }],
                tee: { x: x, z: 1.2 }, cup: { x: x, z: CH1.cz },
                says: []
            };
            return ringUp(build(h), h);
        })(),
        (function () {
            /* The same row, and now it is a race: what falls at the end of it
               lies across the doorway. So this one is firm, and the round end
               of the lane is what brings the ball back to the pin. Beaten to
               the door, there is the long way, round the end of the wall. */
            var W = CH2.w, z = CH2.z, x = 1.5;
            var r = row([[x, 2.5], [x - 0.34, 2.62]].concat(bend(x - 0.35, 3.3, 0.68, -1.6, -PI), [[x - 1.03, z - 0.9]]), 0);
            var end = pad(0, z, W, 5.0);
            end.round = { nw: W / 2, ne: W / 2 };
            var door = wall(x - 1.12, z - 0.22, 1.74, 0.44, 0.5, { base: 0, kind: 'book' });
            door.gate = { bells: 2, open: true };
            // It stands in a slot at the door's left until then, and slides over to cover both.
            var slot = wall(x - 1.12, z - 0.22, 0.5, 0.44, 1.74, { base: 0, kind: 'book' });
            slot.gate = { bells: 2 };
            var h = {
                name: 'Beat the Row', par: 2,
                blurb: 'This time the last book falls across the door. Be through before it lands. The round end brings a firm ball back.',
                pads: [rounded(pad(0, 0, W, z), { sw: 1.2, se: 1.2 }), end],
                extra: r.walls.concat([door, slot,
                    wall(-0.1, z - 0.22, x - 1.12 + 0.1, 0.44, 1.3, { base: -0.1, kind: 'books' }),
                    wall(x + 0.62, z - 0.22, 1.3, 0.44, 1.3, { base: -0.1, kind: 'books' })]),
                looks: [{ kind: 'door', bell: 1, x: x - 1.12, z: z, w: 1.74, t: 0.5, d: 0.44, y: 0 }],
                after: [{ of: 0, secs: r.secs + BOOK_T, does: 'door' }],
                tee: { x: x, z: 1.2 }, cup: { x: 1.9, z: 10.2 }
            };
            return ringUp(build(h), h);
        })(),
        (function () {
            /* A seesaw is a dish on the low end of a ruler: stop the ball in
               it, and the row tips a block on to the other end. No way up to
               the pin on foot. */
            var W = 4.8, x = W / 2, D = CH3.dish;
            var r = row([[x, 2.8], [x + 0.33, 2.9]].concat(bend(x + 0.6, 3.95, 1.05, -1.85, 0), [[x + 1.65, D + 1.5]]), 0);
            var top = pad(0, D + 3.2, W, 6.6, CH3.y, 'green', CH3.s);
            top.round = { nw: W / 2, ne: W / 2 };
            var h = {
                name: 'Heads Up', par: 2, teeClub: 'putter',
                blurb: 'Through the domino and stop in the dish. The row does the lifting.',
                pads: plankDeck(W, D + 2.4, D, CH3.half).concat([top]),
                gaps: [rect(0.2, D + 3.0, W - 0.4, 0.5)],
                extra: r.walls,
                after: [{ of: 0, secs: r.secs + BOOK_T, does: 'throw' }],
                throwers: [{ kind: 'seesaw', x: x, z: D, r: 0.5, plank: { half: CH3.half, pivot: CH3.pivot }, after: 1, yaw: 0, v: CH3.v, up: CH3.up }],
                tee: { x: x, z: 1.2 }, cup: { x: x + CH3.cx, z: D + CH3.cz }
            };
            return ringUp(build(h), h);
        })(),
        (function () {
            /* The music box: the disc stands still until the row winds it up,
               and then it carries off whatever has stopped on it. Where you
               stop is where it lets you go. */
            var c = CH4, W = 2 * c.r + 0.8, x = W / 2;
            var r = row([[x, 2.4], [x + 0.33, 2.5]].concat(bend(x + 0.7, 3.4, 0.9, -1.8, -0.35)), 0);
            var lawn = pad(0, 0, W, c.z + c.r + 0.4);
            lawn.round = { sw: 1.2, se: 1.2, nw: 2.4, ne: 2.4 };
            var disc = turntable(x, c.z, c.r, c.w);
            disc.turn.after = 1;
            var arm = pad(W, c.z - 1.6, 4.6, 3.2, 0, 'green', -0.04);
            arm.round = { se: 1.6, ne: 1.6 };
            var h = {
                name: 'Music Box', par: 2, teeClub: 'putter',
                blurb: 'Stop on the disc. When the row is down it starts to turn, and it takes you with it.',
                pads: [lawn, arm, disc],
                extra: r.walls,
                after: [{ of: 0, secs: r.secs + 0.9, does: 'wind' }],
                tee: { x: x, z: 1.2 }, cup: { x: W + 2.4, z: c.z - 0.6 }
            };
            return ringUp(build(h), h);
        })(),
        (function () {
            /* The cannon swings, slowly, and it goes off when the row has
               burnt down. So the putt is an easy one and the moment is not:
               strike it so that the barrel is looking at the flag when the
               last domino falls. */
            var c = CH5, W = 4.8, x = W / 2;
            var r = row([[x, 2.4], [x - 0.33, 2.5]].concat(bend(x - 0.62, 3.5, 1.0, -1.25, -PI), [[x - 1.62, c.z + 0.3]]), 0);
            var isle = pad(x - 4, c.z + 5.6, 8, 6.4, 0.3);
            isle.round = { nw: 2.6, ne: 2.6, sw: 1.6, se: 1.6 };
            var plate = pad(x - 0.9, c.z - 0.9, 1.8, 1.8, 0, 'wood');
            plate.r = plate.rIn = 0.9;
            plate.inlay = true;
            // A bowl round the pin: a shot that comes down near it stays near it.
            isle.bumps = [mesa(x + c.cx, c.z + c.cz, 1.27, 1, -0.16)];
            var h = {
                name: 'Short Fuse', par: 3, teeClub: 'putter',
                blurb: 'Roll into the cannon. It fires when the last domino is down, wherever it is pointing.',
                pads: [rounded(pad(0, 0, W, c.z + 1.6), { sw: 1.2, se: 1.2 }), isle, plate],
                extra: r.walls,
                after: [{ of: 0, secs: r.secs + BOOK_T, does: 'fire' }],
                throwers: [{ kind: 'cannon', x: x, z: c.z, r: 0.5, after: 1, yaw: 0, swing: { a: c.a, w: c.w }, v: c.v, up: c.up }],
                tee: { x: x, z: 1.2 }, cup: { x: x + c.cx, z: c.z + c.cz }
            };
            return ringUp(build(h), h);
        })(),
        (function () {
            /* All of it. The first row works the seesaw; the ball comes down
               on the middle deck, rolls through the second row's first domino
               and over a bridge that has only just landed. One putt, two
               rows, nine seconds. */
            var W = 4.4, x = W / 2, D = 5.6, m = D + 2.6, b = m + 7.2;
            var r1 = row([[x, 2.6], [x + 0.32, 2.72]].concat(bend(x + 0.58, 3.7, 1.0, -1.85, 0), [[x + 1.58, D + 1.0]]), 0);
            var r2 = row([[x, m + 3.4], [x - 0.32, m + 3.52]].concat(bend(x - 0.58, m + 4.5, 1.0, -1.3, -PI), [[x - 1.58, b - BOOK_D - 0.2]]), 1);
            var span = bridge(x, b, W - 0.5, 1.7, 0.6, 0.12, 3);
            var home = pad(0, b + 1.7, W, 5.6, 0.48, 'green', 0, -0.065);
            home.round = { nw: W / 2, ne: W / 2 };
            var h = {
                name: 'The Whole Works', par: 3, teeClub: 'putter',
                blurb: 'Domino, seesaw, domino, bridge. Stop in the dish, and then keep your hands behind your back.',
                pads: plankDeck(W, D + 1.6, D, CH6.half).concat([pad(0, m, W, b - m, 0.6), home]),
                gaps: [rect(0.2, m - 0.3, W - 0.4, 0.6), rect(0.2, b - 0.3, W - 0.4, 2.3)],
                extra: r1.walls.concat(r2.walls.map(function (w) { w.base = 0.6; return w; }), [span.wall]),
                later: [span.pad], looks: [span.look],
                after: [{ of: 0, secs: r1.secs + BOOK_T, does: 'throw' }, { of: 1, secs: r2.secs + BOOK_T, does: 'book' }],
                throwers: [{ kind: 'seesaw', x: x, z: D, r: 0.5, plank: { half: CH6.half, pivot: CH6.pivot }, after: 2, yaw: 0, v: CH6.v, up: CH6.up }],
                tee: { x: x, z: 1.2 }, cup: { x: x, z: b + 5.4 }
            };
            return ringUp(build(h), h);
        })()
    ]; };

    var bellwater = function () { return [
        (function () {
            /* The rule, with nothing else in the way: one bell, one gate. The
               bell stands where the pitch through the gate is played from,
               and off that line, or the ball at its foot is stuck behind it:
               every bell on the course is clear of the next shot. */
            var tee = butte(0, -1, 6, 5, 1.0);
            var home = butte(0, 19.5, 9.5, 14, 0);
            var bench = butte(-16.5, 16.5, 4.8, 5, 0.2);
            return bellHole({
                says: [null, 'The gate is open'],
                watch: { eye: [-1, 9, -5], at: [4, 0, 17] },
                name: 'Knock First', par: 3,
                blurb: 'The gate is shut and the wall is too high to fly. There is a bell beside the path.',
                pads: [tee, home, bench,
                    lay(tee, 0, 0, 2.4, 2.4, 'fairway'),
                    lay(home, 3.2, 12.6, 4.8, 4.6, 'fairway'),
                    lay(bench, -16.5, 16.5, 3.2, 3.6, 'fairway'),
                    lay(home, 0, 27, 5.0, 4.6, 'green', { wild: 0.05 })
                ],
                extra: [curtain(-11.5, 1.0, 19.5), curtain(4.2, 11.5, 19.5),
                    portcullis(1.0, 19.2, 3.2, 0.6, 1), bell(6.3, 14.8)].concat(
                    stumps([[-6.4, 24, 1.5], [-6.6, 28, 2.4], [6.8, 24, 2.2], [6.6, 28.4, 0.9]])),
                needs: [0],
                tee: { x: 0, z: 0 }, cup: { x: 0.4, z: 27.6 }
            });
        })(),
        (function () {
            /* The flag stands in the lake. The bell lets the water down and
               the green comes up out of it, a dish that holds a pitch. */
            var tee = butte(0, -1, 6, 5, 1.4);
            var land = butte(2, 14, 8.5, 7, 0, { bays: [[-3, 24, 0.3, 0.6]] });
            var bed = butte(-2, 30, 6.6, 6.2, -1.5, { wild: 0.04 });
            return bellHole({
                says: [null, 'The lake is going down'],
                watch: { eye: [-1, 11, -9], at: [1.6, -1, 22] },
                name: 'Low Tide', par: 3,
                blurb: 'That is the flag, out there in the water. Ring for the green.',
                pads: [tee, land, bed,
                    lay(tee, 0, 0, 2.4, 2.4, 'fairway'),
                    lay(land, 3.0, 13.6, 5.6, 4.6, 'fairway'),
                    lay(bed, -2, 30, 5.4, 5.0, 'green', { wild: 0.05 })
                ],
                levels: [MERE, -2.2],
                extra: [bell(6.6, 16.4)].concat(stumps([[-3.6, 11, 2.3], [-3.4, 15.4, 1.1], [9.2, 11, 1.4], [0.4, 18.4, 0.8]])),
                needs: [0],
                tee: { x: 0, z: 0 }, cup: { x: -2.2, z: 30.6 }
            });
        })(),
        (function () {
            /* The gate is open, and the bell in front of it would shut it. An
               arch over the gateway keeps the high ball out: carry the bell
               and still come in under the arch, or bend one round. */
            var tee = butte(0, -1, 6, 5, 0.6);
            var home = butte(0, 22.8, 9.4, 17.8, 0);
            return bellHole({
                says: ['The gate is open again', 'The gate is shut'],
                name: 'Let It Sleep', par: 3,
                blurb: 'The gate is open. Wake the bell and it shuts, and it takes a second ring to open it again.',
                pads: [tee, home,
                    lay(tee, 0, 0, 2.4, 2.4, 'fairway'),
                    lay(home, 0, 14.5, 5.2, 7.6, 'fairway'),
                    lay(home, 0, 32, 5.2, 5.6, 'green', { wild: 0.05 })
                ],
                extra: [curtain(-13, -2.4, 22.6), curtain(2.4, 13, 22.6),
                    wall(-2.4, 22.0, 4.8, 1.2, 3.2, { base: 2.6, kind: 'archway' }),
                    portcullis(-2.4, 22.3, 4.8, 0.6, 1, true),
                    bell(0, 12.4, { mode: 'swap', r: 1.4, h: 2.7 })].concat(
                    stumps([[-6.6, 30, 2.2], [-6.4, 35, 1.0], [6.8, 30, 1.4], [6.4, 35, 2.6]])),
                tee: { x: 0, z: 0 }, cup: { x: 0.6, z: 33 }
            });
        })(),
        (function () {
            /* One ball does both: off the plate at 45 degrees, ringing it,
               and through the gate it has just opened. */
            var tee = butte(0, -1, 6, 5, 0.6);
            var home = butte(6, 17.5, 10, 6.6, 0);
            var bench = butte(17, 0, 4.8, 4.8, 0.4);
            return bellHole({
                says: [null, 'The gate is open'],
                watch: { eye: [2, 18, -4], at: [5, 0, 16.5] },
                name: 'Two Birds', par: 3,
                blurb: 'The green is round the corner behind a gate. The big bronze plate faces both.',
                pads: [tee, home, bench,
                    lay(tee, 0, 0, 2.2, 2.2, 'fairway'),
                    lay(bench, 17, 0, 3.2, 3.2, 'fairway'),
                    lay(home, 10.4, 17.6, 4.8, 4.2, 'green', { wild: 0.05 })
                ],
                extra: [plate(0, 17, 8, -Math.PI / 4),
                    curtainZ(4.4, 8.6, 14.6), curtainZ(4.4, 19.6, 25.6),
                    curtain(3.8, 12.4, 9.2),
                    portcullis(4.1, 14.6, 0.6, 5, 1)].concat(
                    stumps([[9.4, 22.8, 1.6], [13.2, 21.8, 2.4], [15.2, 15.4, 1.1]])),
                look: { x: 0, z: 17 },
                tee: { x: 0, z: 0 }, cup: { x: 10.6, z: 17.8 }
            });
        })(),
        (function () {
            /* The clock. The bell opens the gate for as long as it hums, and
               the time runs while you stand over the ball. */
            var tee = butte(0, -1, 6, 5, 1.8);
            var land = butte(-1, 20.5, 8.5, 11, 0);
            var home = butte(4.4, 45, 7.4, 8, 0.2);
            var bench = butte(-16, 28, 5, 6, 0.2);
            return bellHole({
                says: [null, 'The gate is open. Go!'],
                watch: { eye: [-2.4, 11, 1], at: [-3.6, 0, 25] },
                name: 'While It Hums', par: 4,
                blurb: 'Ring it and the gate opens, for twenty-five seconds. Then it wants ringing again.',
                pads: [tee, land, home, bench,
                    lay(tee, 0, 0, 2.4, 2.4, 'fairway'),
                    lay(land, -2, 18.6, 5.8, 7.4, 'fairway'),
                    lay(bench, -16, 28, 3.4, 4.4, 'fairway'),
                    lay(home, 4.4, 45.4, 5.0, 5.4, 'green', { wild: 0.05 })
                ],
                extra: [curtain(-11, -3.2, 28.4), curtain(0.8, 10, 28.4),
                    portcullis(-3.2, 28.1, 4.0, 0.6, 1),
                    bell(-6.6, 21.4, { mode: 'timed', secs: 22.5 })].concat(
                    stumps([[-0.8, 41.4, 1.8], [-1.4, 46, 0.9], [9.6, 50, 2.5]])),
                needs: [0],
                tee: { x: 0, z: 0 }, cup: { x: 5, z: 46.4 }
            });
        })(),
        (function () {
            /* Three bells in a ruined nave, lively ones that throw the ball
               on, so a firm shot can ring two. Each lets the lake down a
               step; the third opens the gate, and the old road behind it is
               dry all the way to the last island. */
            var tee = butte(0, -1, 6, 5, 1.0);
            var land = butte(0, 17.5, 9.5, 11, 0);
            var road = pad(-3, 25, 6, 21, -1.55, 'fairway');
            var home = butte(0, 52, 9, 9.5, -0.9);
            return bellHole({
                says: [null, 'One. The lake drops', 'Two', 'Three. The gate is open'],
                watch: { eye: [0, 12, -3], at: [0, 0, 19] },
                name: 'Full Peal', par: 5,
                blurb: 'Three bells and one gate. Each bell takes the lake down a step, and there is a road on the bottom. Two at a time is allowed.',
                pads: [road, tee, land, home,
                    lay(tee, 0, 0, 2.4, 2.4, 'fairway'),
                    lay(land, 0, 17, 6.4, 8.4, 'fairway'),
                    lay(home, 0, 53, 5.6, 5.8, 'green', { wild: 0.05 })
                ],
                levels: [MERE, -1.0, -1.4, -2.3],
                extra: [bell(0, 13.6, { r: 1.2, give: 0.75, tone: 0 }), bell(-4.4, 18.6, { r: 1.2, give: 0.75, tone: 1 }),
                    bell(4.4, 18.6, { r: 1.2, give: 0.75, tone: 2 }),
                    curtainZ(-7.4, 11, 25.4, { top: 3.2 }), curtainZ(7.4, 11, 25.4, { top: 3.2 }),
                    curtain(-8, -1.9, 26), curtain(1.9, 8, 26),
                    portcullis(-1.9, 25.7, 3.8, 0.6, 7)],
                needs: [0, 1, 2], look: { x: 0, z: 13.6 },
                tee: { x: 0, z: 0 }, cup: { x: 0.6, z: 54 }
            });
        })()
    ]; };

    /* Eighteen courses is far too long a list to read as one list, and the
       four kinds of golf on it are not variations of each other — a mini golf hole
       is one swing and a putt, a crazy golf hole is a machine you have to time,
       and a links hole is a drive and an approach. So the group is not a
       heading any more, it is a filter: the picker opens on one kind at a
       time, and a player who came for windmills never scrolls past fifty-four
       holes of parkland to reach them.

       `tint` is the group's colour in that picker and `icon` its mark. Both
       live here rather than in the menu, so a new course arrives already filed
       and a new group arrives already dressed. */
    /* ── Coral Keys: the long game round a coast ───────────────────────────

       Every other long course is one piece of country with trouble cut into
       it. This one is islands in a lagoon, and it was built twice.

       The first time (v1.95.0–v1.111) it was a string of small keys with
       nothing between them, so every shot was a carry to a target a few units
       across. The perfect bot played it ten under par; people found it too
       hard, and both were right. A player who strikes every ball where it
       meant to can thread anything, so the bot never saw what the course
       actually was — and with a person's misses (CONFIG.BOT_HANDS,
       tools/human-check.mjs) it averaged six over, with two balls in the sea
       a round on the worst holes. There was no shot on the card that was
       safe, so there was no shot on it that was brave either.

       So each hole is one big island now, and the sea is let into it rather
       than laid between pieces of it: a cove, a bay, a lagoon in the crook of
       a crescent. Every hole has a way round on dry land and a line across the
       water that saves a shot, and which one to take is the hole — the old
       "carry it or splash" became "carry it, or play round it a stroke
       longer". And the islands have height: a tee up on a headland, a shelf
       of turf above the beach, a green on a clifftop with the sea on three
       sides of it. A cliff is the other kind of trouble a coast has, and it
       is a kinder one than water — come up short of a shelf and the ball
       drops back on to the beach below it, a shot down rather than a stroke
       and a shot.

       An island is a disc of beach (`island`) with grass laid into it
       (`lay`), and the beach is still the mercy: sand holds whatever lands on
       it, so a ball that runs through the grass stops before the shore. Its
       outline is `coast` — the same seeded wave as before, gentler, because
       a big island is not a pebble — and its bays are dips in that outline
       (`bays`: physics.padRadius), so the physics, the shallows, the minimap
       and the slab are all drawn off the one shoreline. A disc is drawn from
       its own middle, so a bay always points at it; an island the shape of a
       C is a disc with one very deep bay.

       A cliff (`cliff`) is a disc that stands on the island, with sides
       (`stands`, as Redstone's mesa does), and grass laid on top of it.
       `sheer` is a sea cliff: one that hangs over the edge of its island and
       goes all the way down into the water (render.addPad).

       The water is one sheet under the lot, and the stakes are off: there is
       nowhere to go out of bounds that is not already wet. */
    var KEY_SEA = -0.6, KEY_SHORE = -0.28;
    // An island standing in shallows: the sea round it is a lagoon (DW.shoalMap),
    // and its beach runs down under the water from this level.
    var KEY_SHELF = { y: KEY_SEA + 0.02 };
    /* A coastline rather than a mown edge. `shapeDisc` gives every disc the
       same gentle wobble; this is the same wave turned up and dealt per disc,
       seeded off where it is so it is the same island on every load. `wild`
       is how much — the most the shore comes in, as a fraction of the radius,
       is twice it — and `bays` are the sea let in further still, each named
       by a point it points at, how deep as a fraction of the radius, and how
       wide as a half-angle. The edge only ever bites inwards, so everything
       that measures a disc from outside by `pad.r` stays true, and `rIn` is
       the circle no bite can reach. */
    function coast(p, wild, seed, bays) {
        var rnd = seeded(seed), lobes = [1, 2, 3, 5], w = [], sum = 0, i, deep = 0;
        var cx = p.x + p.w / 2, cz = p.z + p.d / 2;
        for (i = 0; i < lobes.length; i++) { w.push(0.3 + rnd()); sum += w[i]; }
        p.wave = { bite: wild, terms: lobes.map(function (n, k) {
            return [n, wild * w[k] / sum, rnd() * Math.PI * 2];
        }) };
        if (bays && bays.length) {
            p.wave.bays = bays.map(function (b) {
                deep += b[2];
                return [Math.atan2(b[1] - cz, b[0] - cx), b[2], b[3]];
            });
        }
        p.rIn = Math.max(0.2, Math.min(p.rx, p.rz) * (1 - 2 * wild - deep));
        return p;
    }
    function keySeed(cx, cz, rx, o) {
        return Math.round(cx * 977 + cz * 7919 + rx * 131) + ((o && o.seed) || 0);
    }
    /* The island: flat beach at the shore line, with shallows round it. */
    function island(cx, cz, rx, rz, o) {
        o = o || {};
        var p = coast(circle(cx, cz, rx, 'sand', KEY_SHORE, rz),
            o.wild === undefined ? 0.05 : o.wild, keySeed(cx, cz, rx, o), o.bays);
        p.inlay = false;
        p.shelf = KEY_SHELF;
        p.beach = true;     // sand underfoot, but not a bunker (physics.lieOf)
        return p;
    }
    /* An island drawn by hand: `pts` are points on its shore, in order round
       (cx, cz), each seen from there past none of the others. The shore is a
       smooth line through them, broken by `rag` units of ragged edge. */
    function headland(cx, cz, rag, seed, pts) {
        var N = 160, M = 12, p = island(cx, cz, 10, 10), line = [], radii = [], n = pts.length, i, k, a, b, c, d, t, w, rnd = seeded(seed), q = [rnd() * 6, rnd() * 6, rnd() * 6];
        function mix(j) { return 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); }
        for (i = 0; i < n; i++) for (k = 0; k < M; k++) {
            a = pts[(i + n - 1) % n]; b = pts[i]; c = pts[(i + 1) % n]; d = pts[(i + 2) % n]; t = k / M;
            line.push([mix(0) - cx, mix(1) - cz]);
        }
        for (i = 0; i < N; i++) {
            t = i / N * Math.PI * 2; w = 0;
            for (k = 0; k < line.length; k++) {
                a = line[k]; b = line[(k + 1) % line.length];
                c = a[1] * Math.cos(t) - a[0] * Math.sin(t); d = b[1] * Math.cos(t) - b[0] * Math.sin(t);
                if (c > 0 === d > 0) continue;
                c = c / (c - d);
                w = Math.max(w, (a[0] + (b[0] - a[0]) * c) * Math.cos(t) + (a[1] + (b[1] - a[1]) * c) * Math.sin(t));
            }
            radii.push(w + rag * (0.5 * Math.sin(5 * t + q[0]) + 0.3 * Math.sin(11 * t + q[1]) + 0.2 * Math.sin(23 * t + q[2])));
        }
        return cutTo(p, radii);
    }
    /* Ground standing `h` above the beach, with sides: a headland the tee is
       on, a shelf above the fairway, a clifftop green. Scrub on top unless it
       says otherwise, so grass laid on it reads as mown. */
    function cliff(cx, cz, rx, rz, h, o) {
        o = o || {};
        var p = coast(circle(cx, cz, rx, o.kind || 'rough', KEY_SHORE + h, rz),
            o.wild === undefined ? 0.06 : o.wild, keySeed(cx, cz, rx, o), o.bays);
        p.inlay = false;
        p.stands = true;
        p.weathered = true;     // cut back into buttresses, as the canyon's are
        if (o.sheer) { p.sheer = true; p.shelf = KEY_SHELF; }
        return p;
    }
    /* Grass laid into an island or on top of a cliff: fairway, green, rough. */
    function lay(host, cx, cz, rx, rz, kind, o) {
        o = o || {};
        return coast(inlay([host], cx, cz, rx, kind, rz),
            o.wild === undefined ? 0.08 : o.wild, keySeed(cx, cz, rx, o) + 17, o.bays);
    }
    function palms(list) {
        return list.map(function (t, k) {
            return tree(t[0], t[1], { h: 2.8 + ((k * 7 + Math.round(t[0] + t[1])) % 5) * 0.2, palm: true });
        });
    }
    function keys(name, par, blurb, pads, trees, tee, cup) {
        var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        pads.forEach(function (p) {
            minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x + p.w);
            minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z + p.d);
        });
        // Far enough out that the edge of the hole's water is lost in the
        // haze rather than drawn across the sea in front of the camera.
        var M = 140;
        return build({
            name: name, par: par, long: true, open: true, calm: true, stakes: false,
            blurb: blurb,
            pads: pads,
            water: [rect(minX - M, minZ - M, maxX - minX + 2 * M, maxZ - minZ + 2 * M, KEY_SEA)],
            fence: { x: minX - 2, z: minZ - 2, w: maxX - minX + 4, d: maxZ - minZ + 4 },
            extra: palms(trees),
            tee: tee, cup: cup
        });
    }

    var coral = function () { return [
        (function () {
            /* The tee is a stack out in the sea off the end of the island
               (v1.581.0; it stood on the beach, with sand all the way to the
               flag). So the straight shot is over the mouth of the cove, all
               of it water, to a green out on the hook; and the way round is
               the beach inside the cove, past the palms, and a pitch along
               the hook with the sea on both sides of it. */
            var land = island(13, 18.5, 16, 18, { bays: [[36, 14.5, 0.82, 0.8]] });
            shape([land], [trough(7.5, 29.5, 11.5, 31.5, 2.6, 0.4)]);
            var head = cliff(25.6, -1.2, 4.4, 3.6, 2.6, { sheer: true });
            var h = keys('Landfall', 3, 'From a rock out in the sea. Straight at the flag is all water, over the mouth of the cove. The beach on the right is the dry way, and a pitch.', [
                land, head,
                lay(head, 25.6, -1.2, 2.4, 2, 'fairway'),
                lay(land, 4.6, 18, 4.2, 7.0, 'fairway'),
                // A turtleback: it sheds a long one off to the beach.
                tourGreen([land], 18.2, 28.6, 5.0, 4.2, { seed: 9651, wild: 0.05, host: land, bumps: [terrace(18.6, 28.0, 1.6, 3.8, 0.3)] }),
                lay(land, 10.5, 6.6, 3.6, 2.4, 'rough', { wild: 0.14 }),
                lay(land, 7.2, 32.4, 3, 2, 'rough', { wild: 0.14 })
            ], [[6.6, 32.2], [8.4, 33], [9.6, 6.6], [11.6, 7.2]], { x: 25.6, z: -1.4 }, { x: 18.6, z: 28.0 });
            // A sail out past the cove, clear of the shot.
            h.decor = (h.decor || []).concat([sailboat(38, 26, KEY_SEA, { yaw: 0.7 })]);
            return h;
        })(),

        (function () {
            var land = island(15, 39.5, 13, 39);
            var head = cliff(16, 3, 4.5, 3.6, 2.6, { sheer: true });
            // A dune across the low road: a full drive along the beach ends on it.
            shape([land], [trough(23.5, 48, 17, 39, 3.5, 0.5)]);
            /* 1.1 high, not 1.4 (v1.224.1). In the long game's air
               (CONFIG.AIR) a low approach that meets the face comes to rest
               on the beach against it, and from under a 1.4 face no club in
               the bag got up — the perfect bot played ten strokes there and
               never holed. At 1.1 the lob wedge clears it from the foot. */
            var shelf = cliff(8, 52, 7, 25, 1.1, { sheer: true });
            return keys('The Shelf', 4, 'A shelf of turf above the beach, with the sea under its far edge. Drive up on to it for the open look, or stay low and pitch up.', [
                land, head, shelf,
                lay(head, 16, 3, 2.4, 2, 'fairway'),
                lay(shelf, 8.5, 44, 4.2, 13, 'fairway'),
                // A swale across the middle, and the pin on the far side of it.
                tourGreen([shelf], 8, 64, 4.3, 5.1, { seed: 9653, wild: 0.05, host: shelf, bumps: [knob(8.6, 59.1, 3.2, -0.23), spine(5.8, 63.0, 10.2, 63.0, 2.9, -0.24)] }),
                lay(land, 20, 36.5, 5, 16, 'fairway'),
                lay(land, 18, 13, 4, 4.5, 'rough', { wild: 0.14 }),
                lay(land, 21, 62, 3.5, 5, 'rough', { wild: 0.14 })
            ], [[21, 60], [22, 63.5], [18, 12]], { x: 16, z: 2.8 }, { x: 8.2, z: 67.3 });
        })(),

        (function () {
            var land = island(16, 17, 18, 17.5, { bays: [[16, 43, 0.7, 0.95]] });
            var head = cliff(16, 2.5, 4.4, 3.4, 2.6, { sheer: true });
            var key = island(16, 41.3, 6.8, 7.8);
            var h = keys('The Atoll', 3, 'A ship broke in two on this reef. The flag is on the key beyond, straight through the break: a little less than a full drive, or lay up on a horn and pitch over the wreck.', [
                land, head, key,
                lay(head, 16, 2.6, 2.4, 1.9, 'fairway'),
                lay(land, 16, 12.5, 7, 3.5, 'fairway'),
                lay(land, 5, 21.5, 3.2, 4.5, 'fairway'),
                lay(land, 27, 21.5, 3.2, 4.5, 'fairway'),
                // A hump at the back and the pin in front of it: a dead straight full drive runs past, up it.
                tourGreen([key], 16, 40.4, 4.7, 4.4, { seed: 9655, wild: 0.05, host: key, bumps: [knob(20.7, 40.4, 3.9, 0.26), knob(15.9, 42.3, 2.7, 0.23)] }),
                lay(land, 6, 11, 3, 2.5, 'rough', { wild: 0.14 }),
                lay(land, 26, 11, 3, 2.5, 'rough', { wild: 0.14 })
            ], [[5.5, 11], [26.5, 11], [3, 22]], { x: 16, z: 2.4 }, { x: 15.6, z: 38.2 });
            h.walls = h.walls.concat(wreck(16.1, 29.2, KEY_SEA, { gap: 4.8, turn: [0.3, 0.22], slip: 0.3 }));
            return h;
        })(),

        (function () {
            var land = island(15, 32, 13, 30, { bays: [[40, 69, 0.6, 0.6]] });
            var home = island(19, 83.5, 14, 14.5);
            var head = cliff(16, 3, 4.6, 3.6, 2.6, { sheer: true });
            // A dune where the drive finishes: hold back, or take a side.
            shape([land], [hill(15.4, 43.5, 4.6, 0.8)]);
            return keys('Two Ways Home', 5, 'Two islands and a lagoon between them. Over it at the flag in two, or up the right and across the gap in three.', [
                land, home, head,
                lay(head, 16, 3, 2.4, 2, 'fairway'),
                lay(land, 14.5, 34, 5, 9.5, 'fairway'),
                lay(land, 11.5, 50, 3.5, 4, 'fairway'),
                lay(home, 12.5, 79, 3.5, 5.5, 'fairway'),
                // An amphitheatre: a bank round the back and the left.
                tourGreen([home], 22.8, 86.4, 5.6, 5.0, { seed: 9657, wild: 0.05, host: home, bumps: [knob(21.9, 81.8, 3.8, 0.28), backstop(22.6, 86.2, 5.9, 3.7, 0.29, 0.1, 2.5)] }),
                lay(land, 22.5, 22, 2.8, 4, 'rough', { wild: 0.14 }),
                lay(home, 25, 77, 3, 3, 'rough', { wild: 0.14 })
            ], [[22.5, 21], [22, 24], [25, 77]], { x: 16, z: 2.8 }, { x: 22.9, z: 87.0 });
        })(),

        (function () {
            var stack = cliff(14, 4, 4.2, 3.8, 2.6, { sheer: true });
            var land = island(19, 54, 20, 24.5, { bays: [[24, 26.5, 0.55, 0.55]] });
            // A dune across the landing on the slant.
            shape([land], [trough(5, 45, 17, 50.5, 3.6, 0.55)]);
            return keys('The Cape', 4, 'The shore runs across the line on a slant, so bite off as much water as you dare. Then pick a side of the palms to a big raised green.', [
                stack, land,
                lay(stack, 14, 4, 2.4, 2.2, 'fairway'),
                lay(land, 11, 48.5, 5, 11, 'fairway'),
                // A plateau with a false front: short runs back to the sand.
                tourGreen([land], 26, 65.0, 6.8, 5.8, { seed: 9659, wild: 0.05, host: land, bumps: [terrace(26.6, 67.0, 2.1, 4.6, 0.38), knob(20.6, 61.8, 3.0, -0.13)] }),
                // A grove on the straight line in, so the drive picks a side of it (v1.542.0).
                lay(land, 19.6, 55.6, 2.8, 2.2, 'rough', { wild: 0.14 }),
                lay(land, 30, 54, 4, 3, 'rough', { wild: 0.14 }),
                lay(land, 12, 70, 3, 2.5, 'rough', { wild: 0.14 })
            ], [[30, 54], [31.5, 55], [12, 70], [18.4, 54.8], [20.2, 56.6], [20.8, 54.6]], { x: 14, z: 4 }, { x: 26.4, z: 66.7 });
        })(),

        (function () {
            /* One long arm with a point at the end of it, and between them a
               bay open to the sea, where a big wave comes in every few seconds
               (`breaker`, physics.rideBreaker). A ball in the water of the bay
               floats until the next one, and the next one takes it the whole
               way up to the beach under the clifftop. */
            var land = headland(12, 58, 0.5, 9661, [[14, 5], [17.5, 5.5], [20.6, 10], [21, 17], [20.4, 25], [19.4, 32], [18.6, 40], [18.4, 50], [19, 57], [21.4, 62.2],
                [28, 65.6], [36, 69.8], [39.4, 79], [39, 93.5], [33.5, 103.5], [23, 106.5], [13, 104.5], [5, 98], [2, 85], [3, 67], [4.6, 53], [3.4, 39], [2.4, 25], [4.6, 13], [9.5, 6.5]]);
            var head = cliff(14, 3, 4.4, 3.6, 2.6, { sheer: true });
            var point = cliff(29, 94.5, 7, 8, 1.1, { sheer: true });
            // A dune down the middle of the arm: pick a side of it.
            // Sand blown up against the foot of the clifftop: under a bare face a short one could not be got up.
            shape([land], [trough(11.6, 37, 10.6, 51, 3.4, 0.5), trough(23.4, 88.4, 34.6, 88.4, 4.6, 0.62)]);
            var h = keys('Round the Point', 4, 'A big wave rolls up the bay every few seconds. Drive into the bay, and the next one carries your ball to the beach below the green. Or keep to the long arm and stay dry.', [
                land, head, point,
                lay(head, 14, 3, 2.4, 2, 'fairway'),
                lay(land, 10.6, 41, 4.9, 16, 'fairway'),
                // A saddle: the pin in the gap between two knobs.
                tourGreen([point], 29.2, 94.8, 5.0, 4.8, { seed: 9661, wild: 0.05, host: point, bumps: [spine(33.1, 93.3, 29.9, 90.8, 2.4, 0.17), knob(26.4, 92.3, 2.4, 0.18), knob(31.8, 97.7, 2.4, 0.18)] }),
                lay(land, 12, 91, 4, 3, 'rough', { wild: 0.14 }),
                lay(land, 9.4, 17, 3, 4, 'rough', { wild: 0.14 })
            ], [[12, 91], [9.4, 16], [8.8, 18.6]], { x: 14, z: 2.8 }, { x: 29.1, z: 95 });
            h.breaker = { y: KEY_SEA, x0: 18.6, x1: 35.5, z0: 22, z1: 60.5, v: 8.2, every: 6.8, h: 3.3, out: [26, 31.5, 72.5] };
            return h;
        })()
    ]; };

    /* ── the long game, the sixth: Alpenglow Pass ─────────────────────────

       High country, and the first long course where the height goes *up*
       from the ground the hole is on as well as down from it. Every other
       long course is a piece of country with its trouble cut in; this one
       is a mountainside, so the ground falls away round the edge of every
       hole into the valley (the skirt does that, a long way, because the
       surround is five units down), and what stands on it stands tall:
       granite crags a tee is perched on, a cliff band behind a green with
       snow on its top, a crest along a ridge.

       The rock is Redstone's `butte` — a standing, sheer, weathered disc —
       in granite, and banded the same way (themes → alpine.strata: grey
       beds, and snow from ten units up, so a cliff tall enough is capped
       on its own). The tops nobody plays are bare (`rock`); the crags a
       tee stands on are scrub with a tee laid into them. The meadows are
       rows (`commons`) climbing and falling, with the hill fields kept in
       the rough so the fairways stay inside what they hold a ball on. The
       water is glacier water, milky turquoise: a stream crossing in a flat
       row as a `burn`, and a tarn under a waterfall. The woods are firs.

       Every wall that stands on ground a ball can lie on has the target on
       the other side of the ball from it — a crag behind a tee, a cliff
       behind a green — and stands in a fan of scree, so a ball that runs to
       its foot rolls back off it. A snowfield was considered as a hazard of
       its own and left out: on this bag it would play exactly as sand does
       (it holds what lands and gives up distance), so it would be a colour
       rather than a decision, and the snow is on the rock where it belongs.
       (v1.135.0) */

    /* The fan of fallen rock at the foot of a crag: low humps strung round
       its outline, for the ground it stands on. */
    function talus(p, a, seed) {
        var P = G3.physics, cx = p.x + p.w / 2, cz = p.z + p.d / 2, out = [];
        var rnd = seeded(seed || 7), n = Math.ceil(2 * Math.PI * p.r / 1.8), k, t, rr;
        for (k = 0; k < n; k++) {
            t = (k + rnd() * 0.5) / n * Math.PI * 2;
            rr = P.padRadius(p, t) + 0.5;
            out.push(hill(cx + Math.cos(t) * rr, cz + Math.sin(t) * rr, 2.2 + rnd() * 0.8, a * (0.7 + rnd() * 0.6)));
        }
        return out;
    }
    /* A crag nobody plays: weathered granite, bare, with a faceted top
       drawn over it (render.addCrown) so it reads as an outcrop rather than
       a drum. The mountains themselves are scenery — themes → alpine.range,
       render.addRange — out past the skirt. */
    function granite(cx, cz, rx, rz, y, o) {
        var p = rock(butte(cx, cz, rx, rz, y, o));
        p.crown = true;
        p.facets = true;
        return p;
    }
    /* …and a peak: nearly all of it slope. A stub of wall up to `wall`, and
       from its rim a broken face climbing to `summit`, the way Hakone's crags
       are made (hakRock). The drum of `granite` reads as a block with a lid
       when it is the whole view behind a green. */
    function peak(cx, cz, rx, rz, wall, summit, seed) {
        return hakRock(cx, cz, rx, rz, wall, seed, Object.assign({}, HAK_SHOULDER, {
            n: 13, h: (summit - wall) / Math.min(rx, rz), peak: [0.24 * Math.sin(seed), 0.1]
        }), 0.2);
    }
    /* The stakes stand seven units out past the property on both sides
       (v1.234.0, the owner: "lessen the out of bounds, it's fun if you try
       to recover"), where they had stood on it: a slice is in the firs and
       the shot out from among them, not a stroke and distance. `tight`
       keeps them on the line, for the hole whose drop is the hole. */
    var ALP_ROAM = 7;
    function alp(h) {
        if (h.fence && h.fence.w !== undefined && !h.tight) h.fence = widen(h.fence, ALP_ROAM, ALP_ROAM);
        return build(Object.assign({ long: true, shaped: true, open: true }, h));
    }

    // Knife Edge's snowfield on the flank of the mountain, and where its avalanche runs out.
    var AVALANCHE = { x: 23.5, z: 38, rx: 8.6, rz: 12, tx: 10.5, tz: 54.5, fan: 2.2, pace: 13 };
    var alpine = function () { return [
        (function () {
            /* The perch. The tee is on a granite crag seven and a half units
               over the meadow, and the green is down there twenty-eight units
               away — a big downhill par three, where the fall adds a third to
               every club and the question is how much of it to give back.
               The glacier stream runs across the front of the green, five
               units short of the flag, with a bunker either side of the back
               of it: short is wet and long is sand, so the club is the shot,
               and the green tilts back at the water.
               Firs both sides; scree round the crag's foot so a topped one
               comes off it on to the meadow. */
            var crag = butte(10, 1, 4.6, 4.2, 7.5, { wild: 0.08, facets: true });
            var land = commons(-6, [
                [14,  [22, rgh]],
                [9,   [6, rgh], [11, fwy], [5, rgh]],
                [6,   [22, rgh]],
                [{ d: 13, sz: 0.02 }, [22, rgh]],
                [4,   [22, rgh]]
            ], { m: 12 });
            var field = talus(crag, 0.7, 9701)
                .concat(massif(-6, 24, 6, 1.6, 5), massif(29, 16, 5, 1.6, 5))
                .concat([hill(18, 10, 3, 0.45), hill(20, 38, 3, -0.4), hill(11, 12.5, 3, -0.25)]);
            var g = shape(land.pads, field);
            var stream = pond(g, burn([[-10, 19.0], [-1, 19.4], [5, 21.8], [11, 22.6], [16, 21.0], [21, 18.8], [26, 18.6], [34, 19.4]], 1.25, 0.5, 9703));
            // A small plateau with the pin on it: short of it runs back at the water.
            var green = tourGreen(g, 10.9, 29.6, 5.4, 4.3, { seed: 9711, bumps: [
                terrace(11.6, 31.2, 1.6, 4.4, 0.32)
            ] });
            return alp({
                name: 'The Perch', par: 3,
                blurb: 'Off a granite crag and down on to a meadow green, with the glacier stream running past it. Short of the pin runs back at it.',
                pads: g.concat([crag,
                    lay(crag, 10, 1.6, 2.0, 1.8, 'fairway'),
                    inlay(g, 18.4, 28.4, 1.3, snd, 1.1),
                    inlay(g, 3.8, 33.6, 1.3, snd, 1.0),
                    green
                ]),
                fence: land.fence,
                water: [stream],
                extra: [].concat(
                    forest(-6, 8, 4, 8, 8, 9705, { fir: true }),
                    forest(26, 34, 4, 6, 7, 9707, { fir: true }),
                    crags(19.5, 4, 1.6, 3, 9709, { s: 1.2, h: 0.9 })
                ),
                tee: { x: 10, z: 1.6 }, cup: { x: 11.4, z: 31.0 }
            });
        })(),
        (function () {
            /* Up the pasture to a shelf. The fairway climbs three and a half
               units in twenty-eight — a slope a ball stops on and a drive
               does not run far up — to a flat landing at the foot of a bank,
               and the green is on a shelf two units over it with a cliff band
               behind it, snow on its top. A brook runs across the flat, so a
               full drive up the slope finishes in it: the drive is the club
               that stops short. Then the second is the hole — over the brook
               and up the bank to the flag, and a ball short on the bank comes
               back down into the water. Firs down the east side; a pot bunker
               where a lay-up drive comes to rest on the west.

               v1.559.0: the meadow was a bare ruled strip. It rolls now, and
               the glacier left three boulders on it where the drives stop,
               the biggest taller than a golfer. Since v1.604.2 the flag shows
               between them (the big one stood on the line): thread the gap,
               or stop short and fly them with the second. */
            var land = commons(0, [
                [6,                  [5, rgh], [10, fwy], [9, rgh]],
                [{ d: 14, sz: 0.12 }, [5, rgh], [11, fwy], [8, rgh]],
                [{ d: 14, sz: 0.12 }, [4, rgh], [12, fwy], [8, rgh]],
                [8,                  [24, rgh]],
                [{ d: 3.5, sz: 0.55 }, [24, rgh]],
                [{ d: 13, sz: 0.02 }, [24, rgh]],
                [4,                  [24, rgh]]
            ], { m: 12 });
            var field = massif(-6, 30, 6, 1.8, 5).concat([hill(22.8, 52, 3, 0.45), hill(-6, 6, 4, 0.8), hill(30, 10, 5, 1.2),
                // The meadow rolls on its way up.
                hill(7, 14, 4.2, 0.42), hill(14.5, 19.5, 4.4, 0.5), hill(6.5, 23.5, 3.6, -0.3),
                // The bank under the green: a shoulder on the left, a hollow right of the middle.
                hill(19.5, 46.4, 4.6, 0.75), hill(5.8, 44.6, 4.0, -0.6), hill(12.5, 43.2, 2.8, 0.3)]);
            var g = shape(land.pads, field);
            var brook = pond(g, burn([[-10, 40.0], [0, 39.6], [6, 36.8], [11, 35.9], [16, 37.4], [21, 40], [34, 40.2]], 1.3, 0.5, 9717));
            // A false front over the bank: the pin is up on the plateau behind it.
            var green = tourGreen(g, 12, 52.6, 5.7, 4.9, { seed: 9719, bumps: [
                terrace(12.6, 55.0, 2.0, 4.7, 0.33)
            ] });
            return alp({
                name: 'High Pasture', par: 4,
                blurb: 'Up a rolling meadow, round the boulders the glacier left, to a green on a shelf under the cliffs. The brook bends out to meet the drive. Then carry the bank and the false front above it.',
                pads: g.concat([
                    // Peaks at five heights, the tallest off to one side (one even block until v1.564.0).
                    // Inside the property's own ground (z 74.5), or the country climbs up the back of them.
                    peak(17.0, 68.2, 9.5, 5.6, 7.2, 17.0, 31),
                    peak(5.0, 68.6, 7.4, 5.0, 6.8, 12.6, 47),
                    peak(10.4, 64.6, 3.8, 2.4, 6.0, 8.6, 53),
                    peak(25.8, 66.0, 5.6, 3.8, 6.2, 11.2, 61),
                    peak(-3.6, 67.4, 4.6, 4.0, 6.0, 9.4, 73),
                    inlay(g, 6.4, 30, 1.4, snd, 1.2),
                    green
                ]),
                fence: land.fence,
                water: [brook],
                extra: [].concat(
                    forest(20.5, 25, 2.2, 12, 9, 9711, { fir: true }),
                    forest(-6.5, 14, 4, 7, 7, 9713, { fir: true }),
                    crags(2, 50, 1.5, 3, 9715, { s: 1.2, h: 0.9 }),
                    [crag(14.1, 29.6, { s: 2.7, h: 2.3 }), crag(16.2, 30.6, { s: 1.6, h: 1.2 }), crag(8.9, 27.4, { s: 1.9, h: 1.5 })]
                ),
                tee: { x: 10, z: 2 }, cup: { x: 12.6, z: 54.7 }
            });
        })(),
        (function () {
            /* Down the valley beside a glacier (v1.598.0): its snout stands
               on the left and it has spread a sheet of ice over the middle,
               right where a full drive comes down. A ball that lands on the
               ice slides on down the hill, past or into the towers of ice on
               it; the strip of fairway on the right holds, and leaves
               a longer second. The stream crosses twice, short of the ice
               and beyond it, and the last bunkers lie where a second hit from
               the slide lands. */
            var land = commons(0, [
                [{ d: 6, y: 6 },      [6, rgh], [10, fwy], [10, rgh]],
                [{ d: 16, sz: -0.1 }, [6, rgh], [11, fwy], [9, rgh]],
                [{ d: 5, sz: -0.1 },  [7, rgh], [12, fwy], [7, rgh]],
                [10,                   [26, rgh]],
                [{ d: 23, sz: -0.065 }, [1, rgh], [8, fwy], [17, rgh]],
                [9,                   [26, rgh]],
                [22,                  [6, rgh], [11, fwy], [9, rgh]],
                [{ d: 16, sz: 0.02 }, [4, rgh], [14, fwy], [8, rgh]],
                [4,                   [26, rgh]]
            ], { m: 12 });
            var field = massif(-7, 50, 5, 1.5, 5).concat(massif(-6, 12, 5, 1.4, 5),
                [hill(23, 102, 3, 0.4), hill(3, 46, 2.6, 0.35)]);
            var g = shape(land.pads, field);
            var ford1 = pond(g, burn([[-10, 29.4], [1, 29.6], [8, 30.8], [13, 33.6], [19, 35.0], [36, 35.2]], 1.3, 0.55, 9721));
            var loop = burn([[-10, 62.2], [2, 62.4], [7, 63.0], [11, 61.9], [15, 61.5], [19, 61.6], [24, 62.2], [36, 62.3]], 1.3, 0.55, 9723);
            var ford2 = pond(g, loop);
            // A ridge up the middle, and the pin on the left, over the far bend of the ford.
            var green = tourGreen(g, 10.5, 98, 5.7, 4.7, { seed: 9731, bumps: [knob(5.0, 98.6, 2.8, -0.19),
                spine(8.7, 94.4, 10.5, 102.2, 3.0, 0.22)
            ] });
            return alp({
                name: 'Two Fords', par: 5,
                blurb: 'A glacier comes down into this one. Land on the ice and the ball slides on down the valley; keep right and you stop on grass, further back. Then over the second ford.',
                pads: g.concat([
                    coast(inlay(g, 17.6, 48.5, 10.2, 'ice', 11.0), 0.12, 9734),
                    inlay(g, 18.2, 98.4, 1.3, snd, 1.5),
                    inlay(g, 8.4, 87.2, 1.9, snd, 1.4),
                    inlay(g, 14.4, 83.6, 1.5, snd, 1.9),
                    green
                ]),
                fence: land.fence,
                water: [ford1, ford2],
                extra: [].concat(
                    forest(-6, 24, 4, 7, 8, 9725, { fir: true }),
                    glacier(29, 53, 2.6, 10.5, 0.37, [[14.9, 44.6, 1.5, 2.6, 0.4, 3.35], [18.6, 49.4, 1.8, 3.4, 0.9, 3.0], [10.6, 54.4, 1.2, 2.0, 0.2, 2.7]]),
                    forest(-6, 96, 4, 6, 7, 9729, { fir: true }),
                    thicket([[1.6, 66, 2.2, 6.5, 12]], 9747, { gap: 1.35, fir: true, still: true,
                        clear: [keep(10.7, 98, 7.4)].concat(clearOf(loop, 0.4)) })
                ),
                tee: { x: 11, z: 2 }, cup: { x: 14.2, z: 97.4 }
            });
        })(),
        (function () {
            /* The Tarn. The lake used to end before a stock drive came
               down (z 38). Its inlet now runs between two fairways. From
               the tee, right by the falls is a narrow carry and a clear
               run up the bank. Left is twice as wide, but the second has
               to clear the bunker and cross the ridge on the green. */
            var land = commons(0, [
                [8,   [4, rgh], [8, fwy], [18, rgh]],
                [17,  [19, rgh], [9, fwy], [2, rgh]],
                [10,  [18, rgh], [11, fwy], [1, rgh]],
                [10,  [0.5, rgh], [4.5, fwy], [12, rgh], [11, fwy], [2, rgh]],
                [8,   [0.5, rgh], [3, fwy], [11.5, rgh], [10, fwy], [5, rgh]],
                [6,   [10, rgh], [10, fwy], [10, rgh]],
                [{ d: 4, sz: 0.02 }, [5, rgh], [10, fwy], [15, rgh]],
                [{ d: 10, sz: 0.02 }, [1, rgh], [11, fwy], [18, rgh]],
                [4,   [30, rgh]]
            ], { m: 12, multi: true });
            var field = massif(27, 66, 6, 1.4, 5).concat([hill(-6, 55, 4, 0.8), hill(34, 20, 5, 1.2), hill(16, 4, 2.6, 0.35),
                hill(22.5, 24, 4, 0.35), trough(25, 37, 21, 44, 4.4, 0.54),
                mesa(6, 66, 6.9, 8.0, 1.35)],
                ridge(31, 36, 33, 52, 4.2, 0.55, 4), ridge(-3.5, 37, -4, 47, 4, 0.5, 3));
            var g = shape(land.pads, field);
            // One water level all the way from the falls to the foot of the green.
            var tarn = pond(g, mere(7, 24, 9, 7.5, 1.6, 9731).concat([
                [3, 28, 5.8, 0.85], [9, 29, 6.4, 1.0], [10, 34, 6.2, 1.0],
                [10.6, 39, 6.1, 0.95], [9.2, 44, 5.6, 0.85],
                [7.2, 48, 5.0, 0.75], [6.4, 51.5, 3.9, 0.6]
            ]));
            var pool = pond(g, mere(-5.2, 66, 3.6, 5.0, 2.4, 9739));
            land.fence = { x: land.fence.x, z: land.fence.z - 5, w: land.fence.w, d: land.fence.d + 5 };
            var knoll = butte(8, -2, 3.6, 3.2, 2.4, { wild: 0.08, facets: true });
            // A diagonal shoulder separates the apron by the sand from the back pin.
            var green = tourGreen(g, 6, 66, 6.4, 5.5, { seed: 9743, wild: 0.05,
                bays: [[9.1, 60.7, 0.22, 0.63]], bumps: [
                    spine(4.1, 62.7, 9.6, 68.4, 3.0, 0.22),
                    knob(1.0, 66.4, 2.3, -0.14)
                ] });
            return alp({
                name: 'The Tarn', par: 4,
                blurb: 'Carry the lake to the narrow strip by the waterfall, or play wide left for a longer shot over sand. The pin is beyond the ridge.',
                pads: g.concat([knoll, lay(knoll, 8, -1.2, 1.8, 1.6, 'fairway'),
                    granite(-6.5, 23, 6, 9, 11, { wild: 0.1 }),
                    inlay(g, 9.1, 60.7, 1.85, snd, 1.2),
                    green
                ]),
                fence: land.fence,
                water: [tarn, pool],
                decor: [waterfall(-1.1, 22.5, 10.8, { yaw: Math.PI / 2, w: 1.8 })],
                extra: [].concat(
                    forest(36, 34, 4, 9, 9, 9733, { fir: true }),
                    forest(-6, 49, 4, 6, 6, 9735, { fir: true }),
                    crags(27, 53, 1.4, 3, 9737, { s: 1.1, h: 0.8 })
                ),
                tee: { x: 8, z: -1 }, cup: { x: 4, z: 69 }
            });
        })(),
        (function () {
            /* Along the ridge. The hole runs down the crest of a spur seven
               and a half units up, falling two over its length, and the west
               side of it is the mountain falling away
               — a unit and a half of scrub past the stakes and then nothing, a
               long way down — with the whole hole leaning at it by a
               fourteenth, and the fairway running a couple of units in from it.
               The east side is a granite crest with snow on it, six units over
               the rough at its foot and the far side of the ball from every
               shot on the hole. The
               green is out on the west edge, so the short way in is along the
               drop and the safe way is from the right, with the slope to
               putt back across. Cairns mark the edge.

               The owner, on it (v1.214.0): "remove the out of bounds … make
               the pit to the right have some water so you get back if you
               miss". So there are no stakes on the lip any more — the scrub is
               in play to its end — and the drop is a tarn: a ball over the edge
               falls to the lake on the valley floor and is dropped back,
               where it used to fall out of the world. Two outcrops on the lip
               and firs up the crest are the polish. */
            var land = commons(-6, [
                [{ d: 12, y: 7.5 },     [4, rgh], [10, fwy], [10, rgh]],
                [{ d: 17, sz: -0.06 }, [3, rgh], [10, fwy], [11, rgh]],
                [{ d: 17, sz: -0.05 }, [2, rgh], [10, fwy], [12, rgh]],
                [{ d: 12, sz: -0.05 }, [1.5, rgh], [10, fwy], [12.5, rgh]],
                [18,                   [1.5, rgh], [10, fwy], [12.5, rgh]],
                [12,                   [1.5, rgh], [10, fwy], [12.5, rgh]],
                [4,                    [24, rgh]]
            ], { m: 12, w: 1.5, e: 26 });
            var field = massif(30, 10, 5, 1.8, 5).concat([hill(35, 39, 21, 10.5), hill(17, 82, 3, -0.35)]);
            var g = shape(tilt(land.pads, 0.07, 0, 0, 0), field);
            /* The valley floor under the drop, and the tarn laid into it.
               v1.214.0 put a rectangle of water there with nothing round it,
               and from the hero view it was a turquoise slab with square
               corners beside the hole. Now the floor is ground, out of play
               wherever it is (Redstone's canyon floor, `redrock`), a fifth
               of a unit over the old water, and the tarn is a mere carved
               into it whose east side runs in under the cliff: a ball over
               the edge comes down in the tarn along the middle of the hole
               and on the out-of-play shore at its ends, and either way is
               played again. */
            var pit = pad(-34, -12, 32.5, 110, -5.1, 'rough');
            pit.oob = true;
            var tarn = pond([pit], mere(-9, 40, 10.5, 46, 2.6, 9761));
            // A shoulder on the safe side, falling to the pin on the side of the drop.
            var green = tourGreen(g, 7.6, 79, 6.2, 5.9, { seed: 9753, bumps: [
                knob(10.4, 80.6, 3.9, 0.16), knob(9.6, 74.4, 3.0, -0.1)
            ] });
            return alp({
                name: 'Knife Edge', par: 4, tight: true,
                blurb: 'Land a ball on the snowfield and the whole slope comes down with it, most of the way to the green. Or keep to the crest, with the mountain falling away on one side.',
                pads: g.concat([
                    peak(39, 46, 5.4, 11.0, 20.5, 28, 83),
                    peak(38, 15.5, 5.0, 6.5, 12, 18.5, 89),
                    coast(inlay(g, AVALANCHE.x, AVALANCHE.z, AVALANCHE.rx * 0.93, 'ice', AVALANCHE.rz * 0.93), 0.04, 9771),
                    green,
                    // Sand on the side everybody bails to (v1.542.0).
                    inlay(g, 13.6, 71.6, 1.7, snd, 1.3),
                    inlay(g, 6.4, 37.4, 1.7, snd, 1.3),
                    pit
                ]),
                // The property runs over the lip to the far shore of the tarn.
                fence: { x: land.fence.x - 34, z: land.fence.z - 16, w: land.fence.w + 45, d: land.fence.d + 32 },
                water: [tarn],
                avalanche: AVALANCHE,
                decor: [cairn(-0.8, 14), cairn(-0.7, 33), cairn(-0.9, 60, { scale: 1.2 })],
                extra: [].concat(
                    forest(27, 75, 5, 6, 8, 9741, { fir: true }),
                    forest(27, 12, 4, 4, 6, 9745, { fir: true }),
                    forest(19, 63, 2.2, 3, 4, 9751, { fir: true, gap: 1.8 }),
                    crags(19, 20, 1.6, 4, 9743, { s: 1.2, h: 0.9 }),
                    crags(-0.9, 23, 0.5, 2, 9747, { s: 0.7, h: 0.5 }),
                    crags(-0.9, 43, 0.5, 2, 9749, { s: 0.8, h: 0.6 }),
                    [cairnStone(-0.8, 14), cairnStone(-0.7, 33), cairnStone(-0.9, 60, 1.2)]
                ),
                tee: { x: 9, z: -4 }, aim: { x: 14, z: 38 }, cup: { x: 3.9, z: 78.8 }
            });
        })(),
        (function () {
            /* The finish, down to the chalet. The tee is on a crag five and a
               half units over the meadow, and the hole bends left round a
               knoll of firs: cut the corner over the trees, or play out right
               and come back. Then the stream across the hole, and the green
               on the far bank below the chalet terrace, with the chairlift
               running up the mountain beside it. */
            var crag = butte(20, 1.5, 4, 3.6, 5.5, { wild: 0.08, facets: true });
            var land = commons(0, [
                [9.5, [28, rgh]],
                [16.5, [12, rgh], [11, fwy], [5, rgh]],
                [14,  [6, rgh], [14, fwy], [8, rgh]],
                [8,   [28, rgh]],
                [{ d: 14, sz: 0.02 }, [4, rgh], [12, fwy], [12, rgh]],
                [5,   [28, rgh]]
            ], { m: 12 });
            var field = talus(crag, 0.65, 9751)
                .concat(massif(5, 18, 6, 1.8, 5), [hill(24, 58, 3, 0.4), hill(-6, 34, 4, 0.9),
                    hill(17.5, 17, 4, 0.3), hill(13, 31, 4, -0.3)]);
            var g = shape(land.pads, field);
            var stream = pond(g, burn([[-10, 41.8], [1, 42.0], [7, 42.6], [12, 44.9], [18, 46.2], [25, 44.2], [38, 42.4]], 1.3, 0.55, 9753));
            // A kidney round the bunker, with the pin on the shoulder behind the sand.
            var green = tourGreen(g, 9.2, 56.6, 5.6, 4.8, { seed: 9763, bays: [[13.6, 52.0, 0.2, 0.5]], bumps: [spine(4.7, 56.1, 8.0, 49.8, 3.0, -0.21),
                terrace(12.6, 58.8, 2.4, 3.9, 0.27)
            ] });
            return alp({
                name: 'Alpenglow', par: 4,
                blurb: 'Off a crag, round a knoll of firs, over the stream to a green below the chalet.',
                pads: g.concat([crag,
                    lay(crag, 20, 2, 2.0, 1.8, 'fairway'),
                    inlay(g, 14.2, 51.2, 1.4, snd, 1.1),
                    green
                ]),
                fence: land.fence,
                water: [stream],
                decor: [chalet(9, 70.5, { yaw: Math.PI }), lift(34, -8, { yaw: 0.05, w: 84 })],
                extra: [].concat(
                    forest(5, 17.5, 3.4, 4, 9, 9755, { fir: true, gap: 1.5 }),
                    forest(-6, 56, 4, 7, 7, 9757, { fir: true }),
                    crags(26, 14, 1.4, 3, 9759, { s: 1.1, h: 0.8 })
                ),
                tee: { x: 20, z: 2 }, cup: { x: 12.0, z: 58.4 }
            });
        })()
    ]; };

    /* ── the long game, the seventh: Emberwood Vale ───────────────────────

       The owner (v1.311.0): "more fun long game maps — those are the most fun".
       So this is the long course with the most golf in it: three par fives
       out of six, every hole longer than its Ashdown cousin, and each one
       built round a decision a player makes from the tee rather than a
       hazard to survive — which fairway, how much lake, over the trees or
       round them. The park is Ashdown's vocabulary (`commons`, `shape`,
       `scoop`, `pond`, woods at the edge of play) in October: the `autumn`
       theme turns the woods copper and gold. README → "Emberwood Vale". */
    function ember(h) {
        h.long = true; h.shaped = true; h.open = true;
        return build(h);
    }

    var emberwood = function () { return [
        (function () {
            /* Two fairways. Off a low bluff the hole splits round a spinney
               of oaks: the left fairway is the straight line at a green that
               sits left, pinched between the spinney and a pond; the right
               one is twice as wide and leaves the approach over a bunker.
               They join again in front of the green. */
            var park = commons(0, [
                [{ d: 5, y: 3.0 },     [8, rgh], [9, fwy], [9, rgh]],
                [{ d: 3, sz: -0.7 },   [26, rgh]],
                [{ d: 4, sz: -0.1 },   [6, rgh], [13, fwy], [7, rgh]],
                [14,                   [5, rgh], [15, fwy], [6, rgh]],
                [16,                   [5.5, rgh], [5.5, fwy], [5, rgh], [8, fwy], [2, rgh]],
                [8,                    [6, rgh], [17, fwy], [3, rgh]],
                [{ d: 4, sz: 0.25 },   [4, rgh], [16, fwy], [6, rgh]],
                [15,                   [3, rgh], [13, fwy], [10, rgh]],
                [4,                    [26, rgh]]
            ]);
            /* v1.333.0 (the owner: "A bit symmetrical and the trees are
               never an issue", three under the bot with hands): the two
               hills were a pair either side of the spinney, so the left one
               is broader and further on and the right one low and forward;
               and there are oaks in play now — one on the right half of the
               drive, where the wide way starts, and one standing in the
               narrow way's line to the green, so from the pond side the
               approach is a shot round it or over it. */
            /* v1.398.0 (landform pass): a knoll in the joined fairway
               right where the drives finish (human-check --landings: x 6–10,
               z 40–44), so the full drive ends on its shoulder with the
               ball above or below the feet, and a drive held back or
               played down the wide side has the flat. */
            var field = [].concat(
                massif(-10, 40, 13, 2.8, 5),
                massif(36, 20, 8, 1.4, 4),
                [hill(13, 34, 3.6, 0.5), hill(8.5, 45, 4.4, 0.62)]
            );
            var ground = shape(scoop(park.pads, { seed: 81 }), field);
            // The pond comes in beside the narrow fairway, where a drive that way finishes (v1.542.0).
            var lobes = mere(-0.4, 38, 4.4, 7.0, 2.6, 8101);
            var lake = pond(ground, lobes);
            return ember({
                name: 'Kindling', par: 4,
                blurb: 'Two fairways round a spinney of oaks: the narrow one is the straight line in, between the pond and the sand. It ends at a bank that rolls the ball round to the pin. The wide one is safer, but leaves a shot over the bunker.',
                pads: ground.concat([
                    /* The Redan (North Berwick's fifteenth, the most copied
                       green there is), v1.585.0. The bank on the near corner
                       leans the whole green away from the drive that dared
                       the pond, so an approach landed there runs round
                       behind the sand to the pin. From the wide fairway the
                       same pin is straight over the bunker. */
                    tourGreen(ground, 8.4, 61.6, 6.8, 5.4, { seed: 8111, wild: 0.05, bumps: [
                        hill(2.0, 60.2, 7.9, 0.64), terrace(12.4, 62.4, 1.6, 3.6, -0.17)] }),
                    coast(inlay(ground, 14.2, 56.1, 2.9, snd, 1.3), 0.06, 8113),
                    // Under the knoll, where the drive on the straight line stops.
                    inlay(ground, 8.0, 41.8, 2.0, snd, 1.5)
                ]),
                fence: widen(park.fence, 6, 6),
                water: [lake],
                extra: [].concat(
                    // Kept off the line from the tee to the pin: the flag shows down the narrow way.
                    thicket([[13.8, 33, 1.8, 6.5, 13], [14, 39.5, 1.3, 2.2, 3]], 8103, { gap: 1.5,
                        clear: [keep(6.5, 34, 3.4), keep(20, 34, 3.6)] }),
                    forest(-4, 14, 2.4, 9, 7, 8105, { gap: 2.4 }),
                    forest(30, 30, 2.4, 22, 11, 8107, { gap: 2.4 }),
                    forest(-4, 52, 2.4, 9, 6, 8109, { gap: 2.4, clear: clearOf(lobes) }),
                    [tree(1.5, 70.5), tree(16, 71), tree(19.5, 31.5), tree(15.9, 48.1)]
                ),
                tee: { x: 9.4, z: 2.5 }, cup: { x: 12.4, z: 62.4 },
                decor: [sign(13.2, 2.6, { yaw: 0.2 }), bench(15.4, 4.2, { yaw: -0.3 })]
            });
        })(),
        (function () {
            /* The avenue: a hundred-unit three-shotter down a corridor of
               copper beeches, the fairway drifting left and back right like
               a drive through a park. A burn crosses where two good shots
               would finish, so the second is either a lay-up short of it or
               a long carry over it; then a pitch up a rise to a green between
               two bunkers. */
            var park = commons(0, [
                [{ d: 5, y: 2.5 },     [7, rgh], [8, fwy], [7, rgh]],
                [{ d: 3, sz: -0.6 },   [22, rgh]],
                [14,                   [6, rgh], [10, fwy], [6, rgh]],
                [14,                   [5, rgh], [10, fwy], [7, rgh]],
                [12,                   [4, rgh], [10, fwy], [8, rgh]],
                [12,                   [5, rgh], [10, fwy], [7, rgh]],
                [16,                   [22, rgh]],
                [8,                    [6, rgh], [10, fwy], [6, rgh]],
                [23,                   [8, rgh], [10, fwy], [4, rgh]],
                [{ d: 4, sz: 0.2 },    [8, rgh], [10, fwy], [4, rgh]],
                [14,                   [6, rgh], [12, fwy], [4, rgh]],
                [4,                    [22, rgh]]
            ]);
            /* The owner's 3: "feels like i played this map many times before".
               From the tee it was a lawn between two rows of trees, so since
               v1.608.0 a hollow giant lies across the landing (hollowLog):
               its mouth is narrower than the fairway beside it, and a drive
               in under the roots is over the burn in one. It took the place
               of v1.395.0's hogback. The green sits in an amphitheatre: a
               bank round its back and sides feeds a long approach back to the
               pin and leaves a short one with a putt up the slope. */
            var field = [].concat(
                massif(-11, 56, 11, 2.3, 5),
                massif(33, 56, 11, 2.3, 5),
                [channel(12.7, 118, 10.8, 4.6, 0.8, 0.15, Math.PI - 0.15)]
            );
            var ground = shape(scoop(park.pads, { seed: 83 }), field);
            var lobes = burn([[-8.5, 63.0], [1, 62.6], [6.4, 64.6], [10.2, 68.6], [14.2, 72.4], [20.0, 73.4], [30.5, 72.6]], 2.0, 1.0, 8201);
            var lake = pond(ground, lobes);
            var wet = clearOf(lobes);
            // The fallen tree lies left of the line to the flag, where a drive runs out.
            var log = { x: 7.4, z0: 39.5, z1: 57, half: 1.6, pace: 13, up: 9.5, out: 15.4 };
            var logY = G3.physics.surfaceTop({ pads: ground }, log.x, log.z0).y;
            var bed = pad(log.x - log.half - 0.5, log.z0 + 0.1, 2 * log.half + 1, log.z1 - log.z0 - 0.3, logY, 'wood');
            bed.inlay = true;            // no turf grows in it
            return ember({
                name: 'The Avenue', par: 5,
                blurb: 'A great tree has fallen across the avenue, and it is hollow. Run your drive in under the roots and it shoots through and out over the burn. Or keep right of it, and take the water with your second.',
                pads: ground.concat([
                    bed,
                    // Front left, off the amphitheatre's flank: on it, it
                    // hung tilted across the bank and read pasted on.
                    inlay(ground, 6.2, 112.8, 1.4, snd, 1.4),
                    // A hump in the front of it, and the pin behind.
                    tourGreen(ground, 12.7, 118.0, 5.6, 4.8, { seed: 8215, wild: 0.05, bumps: [knob(17.9, 117.9, 3.7, -0.26), terrace(11.6, 116.0, 0.5, 3.6, 0.27)] })
                ]),
                fence: widen(park.fence, 6, 6),
                water: [lake],
                flume: log,
                extra: [].concat(
                    hollowLog(log, logY),
                    forest(1.6, 30, 0.8, 18, 9, 8203, { gap: 2.6 }),
                    forest(20.5, 26, 0.8, 16, 8, 8205, { gap: 2.6 }),
                    forest(0.8, 93, 0.7, 23, 10, 8207, { gap: 2.6, clear: wet }),
                    forest(20.8, 89, 0.6, 17, 8, 8209, { gap: 2.6, clear: wet }),
                    forest(-4, 62, 2.4, 52, 20, 8211, { gap: 2.4, clear: wet }),
                    forest(26, 62, 2.4, 52, 20, 8213, { gap: 2.4, clear: wet }),
                    [tree(6, 126), tree(19, 126)]
                ),
                tee: { x: 11, z: 2.5 }, cup: { x: 13.8, z: 121.0 }
            });
        })(),
        (function () {
            /* Over the hollow. Tee and green stand on either side of a dell
               with a brook in the bottom of it, and the ground falls into it
               from both: short is a ball rolling back down the bank into the
               water, and the green is wide but not deep, with sand behind. */
            var park = commons(0, [
                [{ d: 5, y: 3.0 },     [6, rgh], [9, fwy], [7, rgh]],
                [{ d: 5, sz: -0.5 },   [22, rgh]],
                [9,                    [22, rgh]],
                [{ d: 5, sz: 0.48, reach: [2.4, 0.9] }, [22, rgh]],
                [1.2,                  [22, rgh]],
                [10.8,                 [4, rgh], [14, fwy], [4, rgh]],
                [4,                    [22, rgh]]
            ]);
            var field = [].concat(massif(-10, 18, 10, 2.0, 5), massif(32, 18, 10, 2.0, 5),
                // The far bank: a nose under the left end of the green, a gully right of it.
                [hill(1.5, 22.5, 4.2, 0.6), hill(9.5, 20.4, 3.0, 0.3), hill(19.6, 21.4, 3.8, -0.55)]);
            var ground = shape(park.pads, field);
            var lobes = burn([[-11, 12.4], [1, 12.2], [7, 13.4], [12, 16.2], [17, 16.6], [22, 13.6], [33, 12.6]], 1.5, 0.7, 8301);
            var brook = pond(ground, lobes);
            return ember({
                name: 'The Hollow', par: 3,
                blurb: 'Across a dell with a brook in the bottom of it. Short rolls back down the bank into the water.',
                pads: ground.concat([
                    inlay(ground, 17.0, 34.9, 1.5, snd, 0.85),
                    inlay(ground, 5.6, 34.2, 1.3, snd, 1.0),
                    // The pin is on a small plateau at its left end; short of it runs back to the bank.
                    tourGreen(ground, 11.2, 28.9, 6.2, 3.7, { seed: 8307, wild: 0.05, bumps: [spine(6.5, 29.7, 7.6, 26.6, 2.8, -0.20), terrace(14.6, 29.4, 1.5, 3.4, 0.27)] })
                ]),
                fence: widen(park.fence, 5, 5),
                water: [brook],
                extra: [].concat(
                    forest(-3, 22, 2.2, 12, 8, 8303, { gap: 2.4, clear: clearOf(lobes) }),
                    forest(25, 22, 2.2, 12, 8, 8305, { gap: 2.4, clear: clearOf(lobes) }),
                    [tree(11, 37.5, { h: 3.2, t: 0.8 })]
                ),
                tee: { x: 8, z: 1.6 }, cup: { x: 14.6, z: 29.3 }
            });
        })(),
        (function () {
            /* The switchback: a double dogleg, up the east side, across, up
               the west side and back across to a green on the east. The two
               corners are woods with a pond in the second, and each can be
               cut: from the west leg a full drive over the trees and the pond
               comes down at the second crossing, two shots in one. */
            var park = commons(0, [
                [{ d: 5, y: 2.0 },     [22, rgh], [8, fwy], [4, rgh]],
                [{ d: 3, sz: -0.4 },   [34, rgh]],
                [14,                   [20, rgh], [10, fwy], [4, rgh]],
                [12,                   [19, rgh], [11, fwy], [4, rgh]],
                [8,                    [3, rgh], [28, fwy], [3, rgh]],
                [14,                   [3, rgh], [11, fwy], [20, rgh]],
                [14,                   [3, rgh], [11, fwy], [20, rgh]],
                [8,                    [3, rgh], [28, fwy], [3, rgh]],
                [{ d: 4, sz: 0.2 },    [18, rgh], [12, fwy], [4, rgh]],
                [14,                   [18, rgh], [12, fwy], [4, rgh]],
                [4,                    [34, rgh]]
            ]);
            var field = [].concat(
                massif(-11, 50, 12, 2.3, 5),
                massif(45, 50, 12, 2.3, 5),
                // …and a knoll at each crossing, where the drive and the long second finish.
                [hill(10, 20, 4, 0.5), hill(20.6, 38.4, 3.3, 0.45), trough(20.6, 74.6, 25.6, 73.4, 3.4, 0.5)]
            );
            var ground = shape(scoop(park.pads, { seed: 87 }), field);
            var lobes = mere(24.4, 60.5, 4.6, 5.6, 2.2, 8401);
            var lake = pond(ground, lobes);
            var wet = clearOf(lobes);
            return ember({
                name: 'Switchback', par: 5,
                blurb: 'Up the east, across, up the west and back across. Cut either corner over the woods — the second has a pond in it.',
                pads: ground.concat([
                    inlay(ground, 6, 74, 1.5, snd, 1.3),
                    inlay(ground, 18.3, 87.0, 1.8, snd, 1.7),
                    // Bent round the bunker, with a ridge up the middle and the pin on the sand's side.
                    tourGreen(ground, 24.2, 89.2, 5.4, 4.7, { seed: 8413, wild: 0.05, bays: [[18.4, 87.4, 0.2, 0.5]], bumps: [knob(30.0, 88.8, 3.1, -0.22), spine(24.6, 84.0, 25.4, 94.6, 3.0, 0.25)] })
                ]),
                fence: widen(park.fence, 5, 5),
                water: [lake],
                extra: [].concat(
                    thicket([[9, 20, 6.5, 10, 44], [14, 30, 3, 3, 7]], 8403, { gap: 1.4, still: true,
                        clear: [keep(25, 20, 6), keep(9, 38, 4.5)] }),
                    thicket([[24, 54, 6.5, 10, 34], [20, 64, 3, 4, 8]], 8405, { gap: 1.45, still: true,
                        clear: wet.concat([keep(9, 56, 6.5), keep(24, 74, 4.6)]) }),
                    forest(-3, 56, 2.4, 22, 10, 8407, { gap: 2.4 }),
                    forest(37, 26, 2.4, 22, 10, 8409, { gap: 2.4 }),
                    forest(8, 90, 5, 4, 6, 8411, { gap: 2.4 })
                ),
                tee: { x: 26, z: 2.5 }, cup: { x: 20.7, z: 90.6 },
                decor: [bench(31, 4.4, { yaw: -0.4 })]
            });
        })(),
        (function () {
            /* The mill pond. From a tee in the south-west corner the pond
               lies across the whole of the left of the hole; the fairway is
               beyond it and to the right. Carry as much of it as you dare —
               the more you take on, the shorter the approach — or go round
               by the dry rough on the east. A mill on the far shore. */
            var park = commons(0, [
                [{ d: 5, y: 1.6 },     [3, rgh], [8, fwy], [17, rgh]],
                [{ d: 3, sz: -0.45 },  [28, rgh]],
                [18,                   [28, rgh]],
                [4,                    [10, rgh], [14, fwy], [4, rgh]],
                [14,                   [8, rgh], [16, fwy], [4, rgh]],
                [12,                   [10, rgh], [13, fwy], [5, rgh]],
                [{ d: 4, sz: 0.2 },    [10, rgh], [13, fwy], [5, rgh]],
                [12,                   [11, rgh], [12, fwy], [5, rgh]],
                [4,                    [28, rgh]]
            ], { w: 14, ruled: true });   // scored 7 or more as it was
            /* v1.397.0 (landform pass): the green lies in a dell, a flat
               floor most of a unit below the fairway with banks round it —
               the Tarn's table turned inside out. An approach that lands on
               a bank is fed down to the green; one that runs through climbs
               the back bank and comes back, and the green is hidden until
               you stand over it. */
            var field = [].concat(
                massif(38, 40, 10, 2.0, 5),
                [hill(24, 16, 3.4, 0.35), mesa(17.5, 66, 6.0, 6.4, -0.95)]
            );
            var ground = shape(scoop(park.pads, { seed: 89 }), field);
            var lobes = mere(9.6, 18.6, 8.8, 5.6, 2.6, 8501);
            var lake = pond(ground, lobes);
            var wet = clearOf(lobes);
            return ember({
                name: 'Mill Pond', par: 4,
                blurb: 'Over the mill pond to a fairway with three staggered bunkers across it. Stop short, find a gap or carry them all, to a green down in a dell.',
                pads: ground.concat([
                    // An upturned saucer in the bottom of the dell: what the banks feed in runs off it.
                    tourGreen(ground, 17.5, 66, 5.4, 4.7, { seed: 8509, wild: 0.05, bumps: [knob(12.6, 64.7, 3.9, 0.26), terrace(18.2, 66.6, 1.6, 3.6, 0.27)] }),
                    inlay(ground, 14.2, 58.4, 1.5, snd, 1.2),
                    // Three across the landing, staggered: short of them, over them, or through a gap (v1.542.0).
                    inlay(ground, 12.0, 39.6, 1.9, snd, 1.5),
                    inlay(ground, 16.2, 42.8, 1.9, snd, 1.5),
                    inlay(ground, 20.8, 39.0, 1.8, snd, 1.4)
                ]),
                fence: widen(park.fence, 6, 5),
                water: [lake],
                extra: [].concat(
                    forest(-4, 50, 2.4, 18, 9, 8503, { gap: 2.4, clear: wet }),
                    forest(32, 22, 2.4, 18, 9, 8505, { gap: 2.4 }),
                    forest(4, 40, 2.6, 4, 5, 8507, { gap: 2.2, clear: wet }),
                    [tree(13, 75), tree(24, 74.5)]
                ),
                tee: { x: 7, z: 2.5 }, cup: { x: 18.3, z: 66.8 },
                decor: [windmill(-6.5, 26, { yaw: 0.9 }), boat(2.5, 15.5, { yaw: 0.4 })]
            });
        })(),
        (function () {
            /* Ember Hill. The tee is the top of the course, five units up,
               and the drive goes out over a lake in the valley; then the hole
               climbs back up in two pitches to a green on the hilltop.

               Rebuilt in v1.337.0 (the owner: `fix`, `dull`; the bot with
               hands played it in 3.8, a stroke and more under par, and found
               no trouble anywhere: it was a mirror down the middle — twin
               hills, twin woods, twin bunkers, twin trees, a straight band).
               Now it is a question at each shot. The lake lies across the
               valley on a slant, so the line right of the tee is the shorter
               way home and the longer carry. The fairway drifts left as it
               climbs and comes back right at the top, round an oak standing
               in it where the second comes down, a pool waits right of where
               a drive does, and the green is up on the
               right with one bunker short of its left side and a fall-away
               on its right. Nothing either side matches the other.

               v1.559.0: the climb was sixty units of plain lawn. Church pews
               now, after Oakmont's: six strips of sand across the middle of
               it with grass benches between, where the second comes down
               (z 74 to 82, the bot with hands). Lay up in front of them, go
               up the narrow side on the left or the wide one on the right
               past the oak, or carry the lot. */
            var PEWS = [[11.4, 62.4], [11.8, 65.5], [12.2, 68.6], [12.6, 71.7], [13.0, 74.8], [13.4, 77.9]];
            var park = commons(0, [
                [{ d: 5, y: 5.0 },     [8, rgh], [9, fwy], [9, rgh]],
                [{ d: 4, sz: -0.9 },   [26, rgh]],
                [{ d: 6, sz: -0.15 },  [26, rgh]],
                [14,                   [26, rgh]],
                [4,                    [3, rgh], [15, fwy], [8, rgh]],
                [14,                   [2, rgh], [15, fwy], [9, rgh]],
                [10,                   [3, rgh], [13, fwy], [10, rgh]],
                [{ d: 10, sz: 0.12 },  [2, rgh], [5, fwy], [10, rgh], [6, fwy], [3, rgh]],
                [{ d: 10, sz: 0.12 },  [3, rgh], [5, fwy], [10, rgh], [6, fwy], [2, rgh]],
                [{ d: 2, sz: 0.1 },    [3, rgh], [5, fwy], [10, rgh], [6, fwy], [2, rgh]],
                [3.5,                  [7, rgh], [16, fwy], [3, rgh]],
                [2.5,                  [26, rgh]],
                [{ d: 3, sz: 0.4, reach: [2.3, 0.4] }, [26, rgh]],
                [13,                   [9, rgh], [13, fwy], [4, rgh]],
                [4,                    [26, rgh]]
            ], { multi: true });
            var field = [].concat(
                massif(-10, 54, 12, 2.6, 5),
                massif(35, 80, 8, 1.5, 4),
                [hill(24.6, 96, 3.0, -0.45)],
                PEWS.slice(1).map(function (p, i) {
                    var q = PEWS[i], z = (p[1] + q[1]) / 2, x = (p[0] + q[0]) / 2;
                    return trough(x - 3.2, z, x + 3.2, z, 1.3, 0.36);
                })
            );
            var ground = shape(scoop(park.pads, { seed: 91 }), field);
            // The slant: the lake reaches further up the hole on the right.
            var lobes = mere(9, 20, 6, 3.4, 2.6, 8601).concat(mere(18, 25, 6.5, 3.6, 2.6, 8611),
                // …and a pool where a drive pushed right comes down (z 42–49, tools: the bot with hands).
                mere(21.5, 45, 3.2, 5.5, 2.2, 8613));
            var lake = pond(ground, lobes);
            var wet = clearOf(lobes);
            return ember({
                name: 'Ember Hill', par: 5,
                blurb: 'Off the top of the course over a lake that slants across the valley: the more of it you carry, the shorter the climb. Then the church pews, six strips of sand across the hill: go round either side, or carry them all.',
                pads: ground.concat(PEWS.map(function (p, i) {
                    return inlay(ground, p[0], p[1], 3.5 - Math.abs(i - 2.5) * 0.2, snd, 0.8);
                }), [
                    inlay(ground, 10.6, 90.6, 1.5, snd, 1.3),
                    // A false front, and a shelf at the back for the pin.
                    tourGreen(ground, 16.2, 94.8, 5.3, 4.8, { seed: 8615, wild: 0.05, bumps: [terrace(17.4, 97.2, 1.7, 3.6, 0.28), knob(15.2, 91.2, 2.2, -0.14)] })
                ]),
                fence: widen(park.fence, 6, 6),
                water: [lake],
                extra: [].concat(
                    forest(-3, 22, 2.4, 12, 8, 8603, { gap: 2.4, clear: wet }),
                    forest(31, 30, 2.6, 16, 10, 8605, { gap: 2.4, clear: wet }),
                    forest(0.5, 70, 1.4, 12, 6, 8607, { gap: 2.4 }),
                    forest(26, 62, 1.0, 10, 6, 8609, { gap: 2.4 }),
                    [tree(21.2, 71, { t: 0.95, h: 4.2, oak: true }), tree(5, 101), tree(25.5, 88)]
                ),
                tee: { x: 12.5, z: 2.5 }, cup: { x: 17.6, z: 97.0 },
                decor: [sign(10, 2.5, { yaw: 0.2 })]
            });
        })()
    ]; };

    /* Curio Hall's measured numbers, one row a hole, set with the hole lab
       (tools/hole-lab.mjs curio): where the mallet's head and the cup sit on
       Xylophone, the Lighthouse room and its beam, Möbius's mouth, exit,
       cup and open edge, and The Labyrinth's board, strips and cup.
       README → "Curio Hall" has the shares they give. */
    var XYLO = { x: 4, z: 3, d: 1.2, w0: 6.4, w1: 3, kick: 5, r: 2.6, cx: 0.9, cz: 2.2 };
    var LIGHT = { R: 3.8, lamp: 0.9, al: 1.0, T: 12, neck: 1.9, neckL: 0.3 };
    var MOBIUS = { r: 3.2, w: 1.8, gap: 0.9, side: 1.5, cx: 0, cz: 0.4 };
    var MAZE = { x: 0, z: 3, w: 7, d: 9.6, amp: 0.1, r: 0.38, cx: 5.5, cz: 10.9, a: 5.7, b: 8.3, ga: 4.8, gb: 2.2 };
    /* ── adventure golf in three halls: Curio Hall ───────────────────────

       What is left of the three Freeform courses (the owner, 2026-12-07).
       Fractal Gardens, Prism Pavilion and Encore Hall were eighteen holes
       drawn as pictures — every one a signed distance (`SD`, `form`) — and
       the owner's verdict on them was short: "I don't think any of the map
       except the 'record player' was a fun or good map. Xylophone could have
       been?" and, on Prism, "That is only map that have been fun and
       interesting … consolidate the best into a adventure golf instead".

       So one course of six, in three halls, the scenery changing as you walk
       through (`course.themes`, one theme a hole — game.js `themeAt`):

         the music room (stage)   1 Record Player, 2 Xylophone
         the hall of light (prism) 3 Prism, 4 Lighthouse
         the water garden (dream)  5 Möbius, 6 The Labyrinth

       Record Player and Prism are the holes the owner kept, as they were.
       Xylophone was a par two the bars funnelled into the cup (0.88% aces,
       a tutorial); it is a par three now with a choice in it. Lighthouse
       ("can be tighter") is a smaller room round a bigger lamp. The water
       garden is new: a pipe to thread beside an open edge, and a board to
       lean the ball round. Each has a bold
       line and a safe way that costs a stroke. README → "Curio Hall". */
    var curio = function () {
        var TAU = Math.PI * 2, BR = G3.CONFIG.BALL_R;
        var NAMES = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
        // 'C4', 'F#3' → hertz, by equal temperament off A4.
        function hz(n) {
            var m = /^([A-G])(#?)(\d)$/.exec(n);
            return 440 * Math.pow(2, (NAMES[m[1]] + (m[2] ? 1 : 0) + (m[3] - 4) * 12) / 12);
        }
        /* A note a bar or a key plays when the ball strikes it (a wall with
           a `note`, physics `events.chimed`); audio.note voices it. */
        function note(voice, n) { return { f: typeof n === 'number' ? n : hz(n), voice: voice }; }
        function tinted(p, tint) { p.tint = tint; return p; }
        // A bar of `len` centred on (cx, cz) and running along the unit (ux, uz).
        function bar(cx, cz, len, ux, uz, opts) {
            return bank(cx, cz, len, Math.atan2(-uz, ux), opts);
        }

        return [
            build((function () {
                /* The record player: a plinth, a record turning on its deck
                   (a turntable, drawn as vinyl: render.addRecord) with the cup
                   at the spindle, and the tone arm reaching across from the
                   back corner, which is on the line from the tee. The record
                   carries the ball round as it crosses, so let it: the line
                   is the aim and the spin together. */
                var rec = turntable(4, 4.6, 3.0, -0.8);
                rec.record = true; rec.tint = 0x111014; rec.label = 0xc8283c;
                var ax = 8, az = 7.1, ex = 5.4, ez = 3.0, L = Math.sqrt((ax - ex) * (ax - ex) + (az - ez) * (az - ez));
                var arm = bar((ax + ex) / 2, (az + ez) / 2, L, (ex - ax) / L, (ez - az) / L, { t: 0.24, h: 0.45 });
                arm.tint = 0xd0d4dc;
                var plinth = tinted(form(SD.box(4.5, 4.2, 4.5, 4.2, 0.7), { box: [-0.3, -0.3, 9.3, 8.7], tol: 0.01 }), 0x6b4a2e);
                return {
                    name: 'Record Player', par: 2,
                    blurb: 'The cup is the spindle and the tone arm is in the way. The record carries the ball round as it crosses: aim wide and let it turn you in.',
                    pads: [plinth, rec],
                    extra: [arm, pillar(ax, az, 0.38, { tint: 0xd0d4dc, h: 0.7 })],
                    tee: { x: 8.1, z: 0.9 }, cup: { x: 4, z: 4.6 }
                };
            })()),
            build((function () {
                /* Xylophone: the instrument laid on the floor, and the ball
                   plays it. Every bar is sprung (a pad with `spring` and a
                   `note`), so a ball rolled on to the first is thrown on to
                   the next and the next, each hop a little lower and each bar
                   a note, and the scale runs out on a round plate with the
                   pin. The weight decides which bar it comes down on, so it
                   is a different tune at every pace. The bars get shorter
                   the way they do on the real thing and nothing stands at
                   their ends, so the line counts more the further it hops.

                   To v1.545.0 it was a frame of ringing side walls with a
                   mallet lying across it (the owner, 4: "What is the point of
                   play here"). */
                var X = XYLO.x, Z = XYLO.z, D = XYLO.d, N = 8, k, w, pads, p;
                var RAINBOW = [0xe23b3b, 0xf08a24, 0xf2c81f, 0x34b85a, 0x1fa7a0, 0x2f8fe0, 0x6b4fd8, 0xc04fc8];
                var SCALE = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'];
                var end = Z + N * D, RG = XYLO.r;
                pads = [rounded(pad(X - 2, 0, 4, Z), { sw: 1.4, se: 1.4 })];
                for (k = 0; k < N; k++) {
                    w = XYLO.w0 + (XYLO.w1 - XYLO.w0) * k / (N - 1);
                    p = tinted(pad(X - w / 2, Z + k * D, w, D, 0, 'wood'), RAINBOW[k]);
                    p.spring = XYLO.kick;
                    p.note = note('bar', SCALE[k]);
                    p.key = true;                    // a bar to look at, not a trampoline
                    pads.push(p);
                }
                pads.push(rounded(pad(X - RG, end, 2 * RG, 2 * RG - 0.5), { nw: RG, ne: RG, sw: 1, se: 1 }));
                return {
                    name: 'Xylophone', par: 3,
                    blurb: 'Every bar is sprung and every bar is a note. Putt on to the first and the ball hops up the scale to the pin. Stay in the middle: the bars get shorter.',
                    pads: pads,
                    gaps: [rect(-1, Z - 0.1, 2 * X + 2, N * D + 0.1)],
                    tee: { x: X, z: 1.3 }, cup: { x: X + XYLO.cx, z: end + XYLO.cz }
                };
                        })()),
            build((function () {
                /* The prism: a triangle of glass that is a belt, pushing
                   across the line of play. A ball is under the push for as
                   long as it takes to cross, so a slow one is bent further
                   than a quick one — a prism's dispersion — and the fan of
                   coloured felt beyond is the spectrum it throws, red the
                   least bent and violet the most. The cup is in the green.
                   The direction is the aim and the pace together. The one
                   hole of Prism Pavilion the owner kept ("that is only map
                   that have been fun and interesting"), as it was. */
                var tri = [[1.5, 7], [8.5, 9.6], [1.5, 12.2]], ox = 5, oz = 9.6, R = 9, BANDS = 7;
                var SPECTRUM = [0xdc2626, 0xea580c, 0xeab308, 0x16a34a, 0x2563eb, 0x4338ca, 0x7e22ce];
                var fan = SD.cut(SD.disc(ox, oz, R), SD.poly(tri));
                var a0 = 0.34, a1 = -1.17, pads = [], k;
                // The spectrum's bands, by bearing from the prism's middle: red on the right.
                // Together they are the fan: a sector of the disc and nothing else.
                function band(k) {
                    var lo = a0 + (a1 - a0) * k / BANDS, hi = a0 + (a1 - a0) * (k + 1) / BANDS;
                    return SD.inter(fan, function (x, z) {
                        var t = Math.atan2(x - ox, z - oz);
                        return Math.max(t - lo, hi - t) * 3;
                    });
                }
                /* Every piece is sampled on the one grid (BOX), so where two
                   meet their two values are each other's negatives and the
                   seam between them is one line with nothing under it. */
                var BOX = [ox - R - 0.3, -0.3, ox + R + 0.3, oz + R + 0.3];
                for (k = 0; k < BANDS; k++) {
                    var p = form(band(k), { box: BOX });
                    p.tint = SPECTRUM[k];
                    pads.push(p);
                }
                var glass = form(SD.poly(tri), { box: BOX, kind: 'ice' });
                glass.push = { x: -5, z: 0 };
                glass.mark = 0x5b21b6;          // violet chevrons: cyan vanishes into white ice
                var lane = form(SD.cut(SD.box(5, 4.8, 1.5, 4.8, 0.6), SD.poly(tri)), { box: BOX });
                return {
                    name: 'Prism', par: 3,
                    blurb: 'A glass prism that pushes: a soft putt bends further than a firm one, and the fan of colour beyond is the spectrum it throws. The cup is in the green.',
                    pads: [lane, glass].concat(pads),
                    tee: { x: 5, z: 1 }, cup: { x: 2.4, z: 15.5 }
                };
            })()),
            build((function () {
                /* The lighthouse: a round room of mirror (CONFIG.MIRROR, so
                   the angle out is the angle in) with the lamp in the middle
                   and a beam through it — a mirror bar across the room,
                   stopping short of the wall by a ball's breadth and a bit,
                   going round. The lamp stands on the line from the tee alcove
                   to the cup's, so there is no straight way across.

                   Bold: one bank off the mirror wall, across the room past the
                   lamp, timed through the beam. Safe: along the wall, where
                   the beam cannot reach, in short chords round to the far
                   alcove — two putts at least. The owner's note on the first
                   Lighthouse was "can be tighter": the room was 6.5 across
                   with a lamp of 0.75 and played as a wide-open hall; it is
                   LIGHT.R now, round a lamp of LIGHT.lamp, and the beam goes
                   round faster. */
                var cx = 5.6, cz = 6.4, R = LIGHT.R, E = R + BR, AL = LIGHT.al;
                var CZ = cz + E + LIGHT.neckL + AL - 0.25;
                var room = SD.union(SD.disc(cx, cz, E), SD.disc(cx, cz - E - 0.45, AL),
                    SD.box(cx, cz + E + LIGHT.neckL / 2, LIGHT.neck / 2, LIGHT.neckL / 2 + 0.3), SD.disc(cx, CZ, AL));
                var arm = spinner(cx, cz, 2 * R - 2 * BR - 0.3, 0.3, { spin: TAU / LIGHT.T, h: 0.6 });
                arm.kind = 'mirror';
                return {
                    name: 'Lighthouse', par: 3,
                    blurb: 'The lamp is on the line and the beam sweeps the room. Bank off the mirror and time it past the beam, or creep round the wall where it cannot reach you.',
                    pads: [form(room, { box: [cx - E - 0.3, cz - E - 2, cx + E + 0.3, CZ + AL + 0.3], tol: 0.004, mirror: true })],
                    extra: [pillar(cx, cz, LIGHT.lamp, { tint: 0xfff1b8, h: 1.6 }), arm],
                    tee: { x: cx, z: cz - E - 0.45 }, cup: { x: cx, z: CZ }
                };
            })()),
            build((function () {
                /* Möbius: a figure of eight on the lake, two lily pads that
                   turn against each other. The first carries the ball off to
                   one side and the second brings it back, so a putt goes up
                   the hole as an S, and how wide an S is the pace: the same
                   line comes out straight at the pin firm and swings off it
                   soft. The open water at the waist is what the first one
                   throws a slow ball at.

                   To v1.545.0 it was a hairpin with a pipe in it that came
                   out on the other leg (the owner, 4: "Strange!"). */
                var M = MOBIUS, X = 4, Z1 = M.r + 1.7, Z2 = Z1 + 2 * M.r - 0.7, ZC = Z2 + M.r + 0.6, XC = X + M.side;
                var shape = SD.union(SD.disc(X, 1.2, 1.2), SD.disc(X, Z1, M.r), SD.disc(X, Z2, M.r), SD.disc(XC, ZC, 1.7));
                var one = turntable(X, Z1, M.r - 0.5, M.w), two = turntable(X, Z2, M.r - 0.5, -M.w);
                one.kind = two.kind = 'rubber'; one.tint = 0x3f9a58; two.tint = 0x2f7f86;
                return {
                    name: 'Möbius', par: 3,
                    blurb: 'Two lily pads that turn against each other. The first swings the ball wide, the second swings it back: find the pace that comes out at the pin.',
                    pads: [form(shape, { box: [X - M.r - 0.4, -0.4, X + M.r + 0.4, ZC + 2.1], res: 0.08, tol: 0.01 }), one, two],
                    gaps: [rect(X - M.r, (Z1 + Z2) / 2 - M.gap, 2 * M.r, 2 * M.gap)],
                    water: [rect(-4, -4, 16, ZC + 10, -0.6)],
                    tee: { x: X, z: 1.0 }, cup: { x: XC + M.cx, z: ZC + M.cz }
                };
                        })()),
            build((function () {
                /* The Labyrinth, the closer: the wooden box with two knobs
                   that every curiosity shop has. The putt only gets the ball
                   on to it. From there the player leans the board with a
                   thumb and rolls the ball round two strips and past six
                   holes to the cup, and it all counts as one stroke, so the
                   ace is the whole maze in one go. Through a hole and it is
                   in the pond. The line painted on the board is the way.

                   Zeno's Bridge was here until v1.572.0 (the owner, 4: "Kinda
                   ok.. putter too weak"). */
                var M = MAZE, x1 = M.x + M.w, z1 = M.z + M.d, X = M.x + M.w / 2;
                var ra = (M.z + M.a) / 2, rb = (M.a + M.b) / 2, rc = (M.b + z1) / 2;
                var board = labyrinth(M.x, M.z, M.w, M.d, 0, {
                    amp: M.amp, r: M.r,
                    holes: [[1.5, ra], [x1 - 0.75, M.b - 0.7], [4.1, M.b - 0.65], [2.5, M.a + 0.65], [0.7, z1 - 0.7], [3.4, rc - 0.75]],
                    path: [[X, M.z + 0.8], [M.ga + 0.7, ra], [x1 - 0.95, M.a - 0.3], [x1 - 1.0, M.a + 0.7], [M.ga - 0.2, M.a + 0.75], [3.1, rb + 0.5], [1.3, rb + 0.2], [1.05, M.b + 0.3], [1.3, rc - 0.1], [3.0, rc + 0.65], [M.cx, M.cz]]
                });
                return {
                    name: 'The Labyrinth', par: 3,
                    blurb: 'Putt on to the board, then slide your thumb to tilt it. Roll the ball round the maze to the cup, past the holes, all in one stroke.',
                    pads: [rounded(pad(X - 1.6, 0, 3.2, M.z), { sw: 1.4, se: 1.4 }), board],
                    extra: mazeWalls([
                        [M.x, M.z, X - 1.5, M.z], [X + 1.5, M.z, x1, M.z], [M.x, M.z, M.x, z1], [x1, M.z, x1, z1], [M.x, z1, x1, z1],
                        [M.x, M.a, M.ga, M.a], [M.gb, M.b, x1, M.b]
                    ]),
                    gaps: [rect(M.x - 0.5, M.z - 0.2, M.w + 1, M.d + 0.8)],
                    water: [rect(-5, M.z + 0.05, M.w + 10, M.d + 5, -1.1)],
                    tee: { x: X, z: 1.2 }, cup: { x: M.cx, z: M.cz }
                };
            })())
        ];
    };

    /* ── the long game, the eighth: Blossom Brook ─────────────────────────

       The owner again, the day after Emberwood: "nice, can you do more
       maps". The same park vocabulary as Emberwood and Ashdown, in spring
       (the `spring` theme: cherry blossom woods, pink and white, over new
       grass), and a set of hole shapes no other long course has: two brooks
       to stop short of, a climb up four terraces, a green out on a
       peninsula, a long downhill slide with a pond where it runs out, a par
       five zigzagging between two lakes, and a green in a bowl. README →
       "Blossom Brook". */
    /* The garden (v1.333.0, the owner on Twin Lakes: "The cherry blossom
       looks a bit weird and out of place … Make it full Japan theme in this
       case. More hills and other Japanese stuff", and on Two Brooks: "Dont
       like pink tree like i said before"). The woods are pine and maple now
       (themes → spring), and every hole has a stone lantern either side of
       its tee (six units off, out of the tee camera's way), a torii out past the stakes at its side, and two of them a
       pagoda over the trees. All of it is scenery the ball never reaches:
       the lanterns stand behind the line of the tee, the rest is out of
       bounds. */
    var bloomN = 0;
    function bloom(h) {
        var t = h.tee, f = h.fence, k = bloomN++, side = k % 2 ? 1 : -1;
        h.decor = (h.decor || []).concat([
            toro(t.x - 6, t.z - 1.2, { yaw: 0 }),
            toro(t.x + 6, t.z - 1.2, { yaw: 0 }),
            // Azaleas behind the lanterns, and a bank of them past the stakes behind the green (v1.545.0).
            azalea(t.x - 8.6, t.z - 2.4, { yaw: 0.35 }),
            azalea(t.x + 8.6, t.z - 2.4, { yaw: -0.35 }),
            azalea(h.cup.x - 6.5, f.z + f.d + 1.6, { yaw: 0.15 }),
            azalea(h.cup.x + 1.5, f.z + f.d + 2.4, { yaw: -0.05, scale: 1.2 }),
            azalea(h.cup.x + 9, f.z + f.d + 1.8, { yaw: -0.2 }),
            torii(side < 0 ? f.x - 2.6 : f.x + f.w + 2.6, f.z + f.d * 0.42, { yaw: Math.PI / 2 })
        ]);
        if (k === 0 || k === 4) h.decor.push(pagoda(side < 0 ? f.x + f.w + 13 : f.x - 13, f.z + f.d * 0.72, { yaw: 0.3 }));
        return build(h);
    }

    var blossom = function () { return [
        (function () {
            /* Two brooks. One crosses where a full drive off the bluff comes
               down, so the drive is the club that stops short of it; the
               second runs right across the front of the green, so the
               approach has to carry it and not much more.

               v1.615.0: from the tee it was a lawn. The first brook turns a
               wheel seven units across now, and opens into a mill pond on the
               line above it: a ball in the pond floats to the wheel, goes over
               it and comes down a chute most of the way to the second brook.
               Twenty-three units longer for it. Below the wheel the brook is a brook. */
            var park = commons(0, [
                [{ d: 5, y: 2.0 },     [8, rgh], [9, fwy], [9, rgh]],
                [{ d: 3, sz: -0.55 },  [26, rgh]],
                [11,                   [6, rgh], [13, fwy], [7, rgh]],
                [11,                   [5, rgh], [14, fwy], [7, rgh]],
                [12,                   [26, rgh]],
                [28,                   [7, rgh], [13, fwy], [6, rgh]],
                [7,                    [26, rgh]],
                [12,                   [5, rgh], [14, fwy], [7, rgh]],
                [4,                    [26, rgh]]
            ]);
            var field = [].concat(massif(-11, 34, 11, 2.2, 5), massif(37, 34, 11, 2.2, 5),
                // A knoll on the short-carry side, where a drive over the brook comes down.
                [hill(8.4, 44.4, 3.3, 0.42)]);
            var ground = shape(scoop(park.pads, { seed: 93 }), field);
            var RACE = [[-11, 33.4], [1, 33.8], [7.6, 34.3], [10, 34.6], [15, 36.4], [21, 38.2], [37, 38.0]];
            var one = burn(RACE, 1.6, 0.8, 8701);
            // The mill pond.
            one.push([12.8, 35.6, 2.4, 0.9], [15.4, 36.5, 2.3, 0.9], [18, 37.4, 2.0, 0.7]);
            var two = burn([[-11, 72.4], [1, 72.6], [7, 74.2], [12, 74.8], [17, 73.6], [22, 72.2], [37, 72.6]], 1.3, 0.7, 8703);
            var brook1 = pond(ground, one), brook2 = pond(ground, two);
            var wet = clearOf(one).concat(clearOf(two));
            var mill = { x: 7.6, z: 34.3, R: 3.7, y: brook1.y, hub: brook1.y + 3.35, up: 18.5, race: RACE, every: 6.5, n: 12,
                c0: [7.6, brook1.y + 6.85, 34.8], c1: [10.6, brook1.y + 4.6, 46], out: 8, toss: 1.6, legs: [37.4, 41.2, 45.2] };
            function level(x, z) { return G3.physics.surfaceTop({ pads: ground }, x, z).y; }
            return bloom({
                name: 'Two Brooks', par: 4, long: true, shaped: true, open: true,
                blurb: 'Aim for the mill pond: the brook takes your ball to the wheel, and the wheel sends it down the chute. Or stop short, and carry the second brook in front of the green.',
                pads: ground.concat([
                    // Two knobs, and the pin in the saddle behind the near one.
                    tourGreen(ground, 12, 83.0, 5.5, 4.6, { seed: 8711, wild: 0.05, bumps: [spine(9.5, 81.6, 10.5, 78.0, 2.9, -0.19), knob(14.6, 80.6, 2.6, 0.19), knob(8.0, 86.0, 2.4, 0.18)] }),
                    // Past the pond, for the drive that is too long for it.
                    coast(inlay(ground, 14.4, 41.6, 2.4, snd, 1.5), 0.12, 8712),
                    inlay(ground, 4.4, 83.4, 1.4, snd, 1.3)
                ]),
                fence: widen(park.fence, 6, 6),
                water: [brook1, brook2],
                mill: mill,
                extra: [].concat(
                    forest(-3.5, 24, 2.4, 40, 18, 8705, { gap: 2.4, clear: wet }),
                    forest(29.5, 26, 2.4, 40, 18, 8707, { gap: 2.4, clear: wet }),
                    millWheel(mill, level),
                    [tree(3, 91), tree(21, 91)]
                ),
                tee: { x: 12.5, z: 2.5 }, cup: { x: 13.2, z: 84.9 },
                decor: [sign(10, 2.6, { yaw: 0.2 })]
            });
        })(),
        (function () {
            /* The terraces: a par five climbing four shelves, and on each of
               the upper three a flooded rice paddy (v1.545.0). The paddies
               come in from alternate sides, right, left, left, each under
               where the shot before it finishes, so the dry strip on one
               shelf sets up the shot to the next: left past the first, right
               past the second, and the pin is open from the right. Fly the
               lot and the green is on in two or three.

               Between the shelves the hill is stepped like Maruyama's: four
               narrow curving treads to a bank, each held up by a wall of
               field stone. The walls are the ground itself (`brow`), so a
               ball along the floor comes back off one and a pitch can stop on
               a tread. The banks are written a hair lower than the shelf in
               front, or `merge` glues their margins to it. */
            var park = commons(-5, [
                [{ d: 10, y: 4.2 },    [8, rgh], [9, fwy], [7, rgh]],
                [{ d: 6, sz: -0.7 },   [24, rgh]],
                [8,                    [4, rgh], [14, fwy], [6, rgh]],
                [{ d: 7, y: -0.001 },  [24, rgh]],
                [{ d: 7, y: 1.5 },     [2, rgh], [15, fwy], [7, rgh]],
                [8,                    [2, rgh], [7, fwy], [15, rgh]],
                [{ d: 6.5, y: 1.499 }, [24, rgh]],
                [{ d: 6, y: 3 },       [6, rgh], [15, fwy], [3, rgh]],
                [8.5,                  [14, rgh], [8, fwy], [2, rgh]],
                [{ d: 6, y: 2.999 },   [24, rgh]],
                [{ d: 6, y: 4.5 },     [14, rgh], [8, fwy], [2, rgh]],
                [12,                   [6, rgh], [14, fwy], [4, rgh]],
                [4,                    [24, rgh]]
            ]);
            var field = [].concat(massif(-11, 40, 11, 2.4, 5), massif(35, 40, 11, 2.4, 5));
            var ground = shape(scoop(park.pads, { seed: 95 }), field);
            // Where each bank starts and ends, and how its four walls weave.
            [[19, 26, 0.4], [41, 47.5, 2.3], [62, 68, 4.4]].forEach(function (b, n) {
                ground.forEach(function (p) {
                    if (p.z < b[0] - 0.01 || p.z + p.d > b[1] + 0.01) return;
                    p.terraced = true;
                    p.res = 0.6;
                    p.resZ = 0.2;
                    for (var i = 0; i < 4; i++) {
                        p.bumps = p.bumps.concat(brow(12, b[0] + 1.75 + (b[1] - b[0] - 3.1) * i / 3, 0.375, 0.28,
                            [1.05, 0.27, b[2] + i * 0.12, 0.17, 0.7 + 0.07 * i, n + i * 1.9]));
                    }
                });
            });
            // Long and narrow along the hill, the way a paddy lies on its terrace.
            var beds = [
                burn([[12.4, 37.6], [15, 36.6], [18.5, 36.4], [22.6, 37.2]], 2.3, 0.6, 8731),
                burn([[0.6, 57.7], [4.6, 56.9], [8, 57.0], [11.6, 58.1]], 2.3, 0.6, 8733),
                burn([[2.6, 72.6], [5.6, 71.8], [8.6, 71.6], [11.2, 72.0]], 1.45, 0.45, 8735)
            ];
            var wet = [].concat.apply([], beds.map(function (q) { return clearOf(q); }));
            var paddies = beds.map(function (q) { return Object.assign(pond(ground, q), { paddy: q.line, line: null }); });
            return bloom({
                name: 'The Terraces', par: 5, long: true, shaped: true, open: true,
                blurb: 'Up a hill of stone-walled rice terraces, with a flooded paddy on each of the top three shelves. Go left of the first and right of the second, or fly them.',
                pads: ground.concat([
                    inlay(ground, 0.8, 37.6, 1.4, snd, 1.2),
                    inlay(ground, 21.6, 57.7, 1.3, snd, 1.3),
                    inlay(ground, 18.8, 82, 1.3, snd, 1.2),
                    // The fifth terrace: a front half and a back one, and the pin is up.
                    tourGreen(ground, 11.5, 79.2, 6.2, 4.9, { seed: 8719, wild: 0.05, bumps: [knob(14.9, 78.2, 3.8, 0.29), terrace(9.8, 81.0, 1.7, 3.7, 0.29)] })
                ]),
                fence: widen(park.fence, 6, 6),
                water: paddies,
                extra: [].concat(
                    forest(-3.5, 43, 2.4, 37, 14, 8711, { gap: 2.4, clear: wet }),
                    forest(27.5, 43, 2.4, 37, 14, 8713, { gap: 2.4, clear: wet }),
                    forest(22, 29.5, 1.0, 3, 2, 8715, { gap: 2.2, clear: wet }),
                    forest(2, 50.5, 1.0, 3, 2, 8717, { gap: 2.2, clear: wet }),
                    [tree(4, 87), tree(20, 87.5)]
                ),
                tee: { x: 12, z: -2.5 }, cup: { x: 9.6, z: 81.2 }
            });
        })(),
        (function () {
            /* The peninsula: the green stands out in a lake that wraps it on
               three sides, joined to the shore on the west only. From the
               tee the carry is over the water at an angle; the dry way is
               along the west shore to the neck, a pitch the safe player
               takes a stroke for — over the pot bunker that sits in it. */
            var park = commons(0, [
                [{ d: 4, y: 2.4 },     [3, rgh], [9, fwy], [14, rgh]],
                [{ d: 3, sz: -0.75 },  [26, rgh]],
                [9,                    [2, rgh], [7, fwy], [17, rgh]],
                [20,                   [2, rgh], [6, fwy], [18, rgh]],
                [8,                    [26, rgh]]
            ], { e: 14 });
            var ground = shape(park.pads, [].concat(massif(-10, 18, 10, 2.0, 5)));
            var gx = 17, gz = 26.6, gr = 4.5, lobes = [], k, ang;
            for (k = 0; k < 26; k++) {
                ang = k / 26 * Math.PI * 2;
                if (Math.abs(Math.atan2(Math.sin(ang - Math.PI), Math.cos(ang - Math.PI))) < 1.0) continue;
                lobes.push([gx + Math.cos(ang) * 8.0, gz + Math.sin(ang) * 8.0, 2.3, 1.0]);
            }
            lobes = lobes.concat(mere(17, 15.5, 6.0, 3.8, 2.6, 8721).filter(function (L) {
                return Math.hypot(L[0] - gx, L[1] - gz) - L[2] > gr + 0.5 && L[0] - L[2] > 10.5;
            }));
            var lake = pond(ground, lobes);
            return bloom({
                name: 'The Peninsula', par: 3, long: true, shaped: true, open: true,
                blurb: 'A green out in the lake, joined to the shore on the left. Carry it at an angle, or walk round to the neck and pitch.',
                pads: ground.concat([
                    // A ridge on the neck's side: the safe pitch has to come over it.
                    tourGreen(ground, gx, gz, gr, gr, { seed: 8727, wild: 0.03, bumps: [knob(19.1, 22.5, 2.9, 0.22), spine(14.8, 22.6, 15.4, 31.0, 2.6, 0.2)] }),
                    inlay(ground, 10.0, 26.4, 1.1, snd, 1.0)
                ]),
                fence: widen(park.fence, 5, 4),
                water: [lake],
                extra: [].concat(
                    forest(-3, 20, 2, 12, 8, 8723, { gap: 2.4 }),
                    forest(10, 40, 6, 2.0, 6, 8725, { gap: 2.4, clear: clearOf(lobes) }),
                    [tree(1.4, 3)]
                ),
                tee: { x: 7.5, z: 2 }, cup: { x: 19.1, z: 26.8 },
                decor: [boat(23, 14, { yaw: 1.1 })]
            });
        })(),
        (function () {
            /* The slide. The tee is six units up and the fairway falls
               steadily all the way down to the valley — a drive lands on a
               slope that keeps it running — and at the bottom, right where a
               full one runs out, there is a pond. Throttle the drive, or
               aim for the flat shelf on the left of the slope that holds a
               ball; then over the pond to the green. */
            var park = commons(0, [
                [{ d: 5, y: 6.0 },     [8, rgh], [9, fwy], [9, rgh]],
                [{ d: 10, sz: -0.12 }, [6, rgh], [13, fwy], [7, rgh]],
                [{ d: 10, sz: -0.12 }, [5, rgh], [14, fwy], [7, rgh]],
                [{ d: 10, sz: -0.12 }, [5, rgh], [14, fwy], [7, rgh]],
                [{ d: 10, sz: -0.11 }, [6, rgh], [13, fwy], [7, rgh]],
                [12,                   [26, rgh]],
                [17,                   [4, rgh], [17, fwy], [5, rgh]],
                [4,                    [26, rgh]]
            ]);
            /* v1.397.0 (landform pass): the green stands on a table behind
               the pond, its face running down to the water. Short of the
               top is a ball rolling back down the face — and on into the
               pond if it was short enough. */
            var field = [].concat(massif(-11, 30, 11, 2.4, 5), massif(37, 30, 11, 2.4, 5),
                [mesa(12, 67.2, 8.0, 6.2, 0.9)]);
            var ground = shape(scoop(park.pads, { seed: 97 }), field);
            var lobes = mere(12.5, 49.9, 14, 4.4, 4.6, 8731);
            var lake = pond(ground, lobes);
            var wet = clearOf(lobes);
            return bloom({
                name: 'The Slide', par: 4, long: true, shaped: true, open: true,
                blurb: 'Downhill all the way from a high tee, and a full drive runs into the pond. Throttle it past the pot bunker, then carry the water to a green up on a table with two raised corners. The pin is on the far one.',
                pads: ground.concat([
                    /* A double plateau (v1.588.0), three small greens in one:
                       a raised corner front right, another back left with the
                       pin on it, and the low ground between them that a ball
                       off either one ends in. */
                    tourGreen(ground, 12, 67.2, 7.4, 5.6, { seed: 8737, wild: 0.05, bumps: [
                        terrace(7.4, 65.0, 0.8, 4.3, 0.375), terrace(15.9, 69.0, 1.5, 4.3, 0.375)] }),
                    inlay(ground, 17.4, 61.0, 1.6, snd, 1.1),
                    // A pot in the slope, on the side a throttled drive likes.
                    inlay(ground, 10.6, 37.4, 1.7, snd, 1.4)
                ]),
                fence: widen(park.fence, 6, 6),
                water: [lake],
                extra: [].concat(
                    forest(-3.5, 25, 2.4, 22, 11, 8733, { gap: 2.4, clear: wet }),
                    forest(29.5, 25, 2.4, 22, 11, 8735, { gap: 2.4, clear: wet }),
                    // A cherry on the near shore, on the line from the right.
                    [tree(2, 75.5), tree(22, 75.5), tree(19.2, 38.4), tree(20.6, 41.6), tree(5.6, 57.6)]
                ),
                tee: { x: 12.5, z: 2.5 }, cup: { x: 15.9, z: 69.0 },
                decor: []
            });
        })(),
        (function () {
            /* Twin lakes: a par five zigzagging between two, the first
               eating in from the left where the drive comes down and the
               second from the right where the second does. Each pinches the
               fairway to the far side; play away from one and you are
               playing at the other. */
            /* v1.630.0: from the tee it was a lawn with a line of blue in it,
               and the easiest long hole there was. The tee is up on a bank now
               and the lakes lie open below it, with a frog the size of a house
               on a lily pad in the first: a drive it can reach it catches on
               its tongue, takes along to the second lake and spits on up the
               fairway. The green is twenty-five units further off. */
            var FROG = { x: 9.0, z: 38.0, x1: 22.4, z1: 60.8, tx: 15.5, tz: 84.5, ty: 0.4, fly: 2.2 };
            var park = commons(0, [
                [{ d: 5, y: 4.6 },     [11, rgh], [8, fwy], [11, rgh]],
                [{ d: 8, sz: -0.4 },   [30, rgh]],
                [{ d: 9, sz: -0.155 }, [30, rgh]],
                [6,                   [8, rgh], [14, fwy], [8, rgh]],
                [16,                   [16, rgh], [10, fwy], [4, rgh]],
                [8,                    [6, rgh], [18, fwy], [6, rgh]],
                [16,                   [4, rgh], [9.5, fwy], [16.5, rgh]],
                [8,                    [6, rgh], [18, fwy], [6, rgh]],
                [37,                   [8, rgh], [14, fwy], [8, rgh]],
                [{ d: 4, sz: 0.2 },    [8, rgh], [14, fwy], [8, rgh]],
                [17,                   [8, rgh], [14, fwy], [8, rgh]],
                [4,                    [30, rgh]]
            ]);
            /* v1.398.0 (landform pass): a hogback down the middle where
               the second comes down between the lakes (z 77–82): a ball on
               its crown kicks to one side, and the third is played from
               whichever side it chose. */
            var field = [].concat(massif(-11, 48, 11, 2.3, 5), massif(41, 48, 11, 2.3, 5),
                [trough(15, 73, 15.5, 83, 3.6, 0.6)]);
            var ground = shape(scoop(park.pads, { seed: 99 }), field);
            // Both reach well in over the line now (v1.542.0): they had never caught a ball.
            var west = mere(6.2, 37.5, 7.4, 5.4, 4.4, 8741), east = mere(23.6, 61, 7.4, 5.4, 4.4, 8743);
            var lakes = [pond(ground, west), pond(ground, east)];
            var wet = clearOf(west).concat(clearOf(east));
            return bloom({
                name: 'Twin Lakes', par: 5, long: true, shaped: true, open: true,
                blurb: 'A giant frog sits in the first lake. Drive to it and it catches your ball, leaps to the second lake and spits it on up the fairway. Or keep out of its reach and go between the lakes yourself. The sandy side opens the green; from the easy side the pin is behind a pot bunker.',
                pads: ground.concat([
                    /* The Road Hole's green (St Andrews 17), v1.588.0: long,
                       thin, on the slant and wrapped round a pot. Past the
                       trees on the bunker's side it opens end on; from the
                       easy side the pin is across the thin of it, with the
                       pot in front and a hollow behind. */
                    slantGreen(ground, 15.4, 124.6, 7.8, 0.92, 0.22, { seed: 8753, bays: [[20.2, 122.0, 0.14, 0.6]], bumps: [
                        knob(20.4, 122.2, 3.6, -0.3), knob(12.2, 120.6, 3.4, 0.2), spine(7.5, 126.5, 11.8, 130.8, 3.2, -0.38)] }),
                    inlay(ground, 20.3, 122.0, 1.9, snd, 1.6),
                    inlay(ground, 11.6, 80.8, 2.0, snd, 1.6)
                ]),
                fence: widen(park.fence, 5, 5),
                water: lakes,
                frog: Object.assign({ y: lakes[0].y, y1: lakes[1].y }, FROG),
                extra: [].concat(
                    forest(-3, 30, 2.4, 22, 10, 8745, { gap: 2.4, clear: wet }),
                    forest(33, 30, 2.4, 22, 10, 8747, { gap: 2.4, clear: wet }),
                    forest(-3, 92, 2.4, 26, 13, 8749, { gap: 2.4, clear: wet }),
                    forest(33, 98, 2.4, 24, 12, 8751, { gap: 2.4, clear: wet }),
                    // Three maples on the crown of the hogback: past them on one side or the other.
                    [tree(4, 135), tree(26, 135), tree(12.4, 71.4), tree(13.8, 73.4), tree(12.5, 75.4)]
                ),
                tee: { x: 14, z: 2.5 }, cup: { x: 19.0, z: 128.2 }
            });
        })(),
        (function () {
            /* The bowl. Off a bank, down a long meadow with a waste of sand
               across it, to a wide green in the lap of a bank that runs round
               its back and its right. A mole the size of a house has its hill
               where the drive comes down (`hole.delver`, v1.634.0): it takes the
               ball along under the sand and throws it up on the far side. */
            var park = commons(-13, [
                [{ d: 8, y: 3.8 },     [7, rgh], [9, fwy], [8, rgh]],
                [{ d: 5, sz: -0.68 },  [24, rgh]],
                [16,                   [5, rgh], [14, fwy], [5, rgh]],
                [22,                   [2.5, rgh], [18, fwy], [3.5, rgh]],
                [12,                   [24, rgh]],
                [18,                   [5, rgh], [14, fwy], [5, rgh]],
                [7,                    [6, rgh], [12, fwy], [6, rgh]],
                [29,                   [24, rgh]]
            ], { f: 14 });
            /* One bank sweeps round the back and the right of the green, a
               lower one stands on the left, and the front is open but for the
               sand (v1.542.0: the ring of ten mounds before it was dull). */
            var field = [backstop(12, 88, 11.4, 4.8, 1.9, -0.75, 1.75), hill(0.4, 90.5, 5.0, 1.5), hill(2.4, 82.6, 3.4, 0.8), hill(22.6, 62, 4.4, 0.9), hill(1.4, 66, 4.0, 0.8)]
                .concat(massif(-11, 40, 11, 2.3, 5), massif(35, 44, 11, 2.3, 5));
            var ground = shape(park.pads, field);
            return bloom({
                name: 'The Bowl', par: 4, long: true, shaped: true, open: true,
                blurb: 'Drive to the molehill on the right. The mole takes your ball along under the sand and throws it up on the far side. Then a wide green under a sweep of banks.',
                pads: ground.concat([
                    // A ridge splits the floor of the bowl in two, and the pin is on a small shelf behind the sand.
                    tourGreen(ground, 12, 88, 6.2, 5.8, { seed: 8767, wild: 0.04, bumps: [spine(8.6, 82.4, 11.2, 94.0, 3.0, 0.25), terrace(16.0, 86.6, 1.5, 2.9, 0.2)] }),
                    inlay(ground, 13.6, 80.0, 1.7, snd, 1.4),
                    inlay(ground, 7.6, 79.6, 1.3, snd, 1.1),
                    // The waste: three big pits with tongues of rough between them.
                    inlay(ground, 4.4, 44.6, 3.0, snd, 2.4),
                    inlay(ground, 11.6, 43.4, 3.0, snd, 2.2),
                    inlay(ground, 18.8, 45.0, 3.0, snd, 2.4)
                ]),
                fence: widen(park.fence, 6, 6),
                extra: [].concat(
                    forest(-3.5, 44, 2.4, 38, 18, 8761, { gap: 2.4 }),
                    forest(27.5, 44, 2.4, 38, 18, 8763, { gap: 2.4 }),
                    forest(12, 102, 9, 2.4, 8, 8765, { gap: 2.4 })
                ),
                tee: { x: 11.5, z: -7.5 }, cup: { x: 15.9, z: 86.6 },
                delver: { x: 7.4, z: 30.5, rest: 0, drop: 5, T: 5.4, tx: 13.2, tz: 59, fly: 1.3, pts: [
                    [7.4, 0, 30.5], [9.2, 0, 35], [6, 0, 39.5], [6.6, 0, 44.5], [10.4, 0, 48], [9.4, 0, 53.2],
                    [6.4, 0, 55], [3.4, 0, 50], [2.2, 0, 41], [3, 0, 33]] },
                decor: [sign(9, -7.4, { yaw: 0.2 })]
            });
        })()
    ]; };

    /* ── the long game, the ninth: Lyngvik Links ─────────────────────────

       The owner, looking at aerial photographs of Danish and Swedish links
       courses: "perhaps a course that actually have other holes? so you
       see the next one you are going to take … like if you miss fairway
       you might end up on the other one". Every other course in the game is
       six holes built one at a time, each alone in its own country, out of
       bounds a few units off either edge. This one is a single piece of
       ground with all six holes laid out on it, the way a real course is:

         - four strips side by side, the holes running up and back down
           them, with the two short holes crossing at the ends;
         - the ground, the water, the trees and the bunkers are built
           **once** (`lyngGround`) and every hole is handed the same ones,
           so the green you can see across the mounds from the third tee
           is the green you will putt on at the fifth;
         - out of bounds is the edge of the property and nowhere else, so a
           slice off one tee is on the next fairway, with a lie, and a shot
           to play back over the fescue;
         - every green you are not playing flies its flag (`pin`), every
           tee has its markers, and the clubhouse stands over the last
           green, where you can see it from every hole on the card.

       The links look from the same photographs: golden fescue on the
       mounds between the holes (`fescue`, life.js), ponds shared between
       holes rather than one lake to each, and one white house on the
       skyline. README → "Lyngvik Links". */
    var LYNG = {
        holes: [
            { name: 'Neighbours', par: 4, tee: { x: 11, z: -27 }, cup: { x: 12.6, z: 60.4 },
              green: [11.2, 58.6, 5.3, 4.6],
              bumps: [terrace(12.6, 60.4, 1.6, 3.7, 0.28), knob(8.5, 57.2, 3.3, 0.22)],
              blurb: 'Drive to the Dala horse. It carries your ball through the neighbours, over the pond and back to your own fairway. Or go straight up the strip, past three pot bunkers where a drive finishes.' },
            { name: 'Over the Top', par: 3, tee: { x: 9.5, z: 72.5 }, cup: { x: 39.9, z: 75.6 },
              green: [37.6, 75.4, 4.7, 4.3],
              bumps: [spine(36.2, 70.6, 35.4, 80.4, 2.5, 0.2), knob(41.6, 71.1, 3.5, -0.23)],
              blurb: 'Up on to the top of the biggest dune on the course. Every side of the green runs off, and a bunker waits at the foot of each.' },
            { name: 'Back Down', par: 4, tee: { x: 22, z: 104 }, cup: { x: 32.7, z: 19.5 },
              green: [34, 21.9, 5.3, 4.6],
              bumps: [terrace(34.4, 24.0, 0.5, 2.9, 0.23), spine(37.6, 25.1, 36.4, 20.3, 2.4, 0.16)],
              blurb: 'Drive to the flock on the fairway. The white goose takes your ball in its bill, carries it round the windmill and drops it over the burn. Miss them and it is a long second across the water.' },
            { name: 'The Mere', par: 3, tee: { x: 35.5, z: 8.5 }, cup: { x: 60.6, z: 7.6 },
              green: [60.8, 9.4, 4.3, 4.0],
              bumps: [terrace(60.6, 7.6, 1.3, 3.0, 0.24)],
              blurb: 'All of it over the mere, which goes on round the front and the left of the green. The way out is to the right, over a bunker.' },
            { name: 'The Long Strip', par: 5, tee: { x: 55, z: 20 }, cup: { x: 56.7, z: 107.0 },
              green: [57.5, 104.6, 5.6, 4.7],
              bumps: [knob(54.9, 103.4, 2.5, 0.18), spine(61.7, 99.9, 53.6, 103.7, 2.9, -0.19), knob(60.6, 106.4, 2.5, 0.18)],
              blurb: 'Past the windmill. Time the drive between its sails or go round, but the burn waits on the left. One huge bunker lies across the second.' },
            { name: 'Manor Home', par: 4, tee: { x: 80, z: 108 }, cup: { x: 79.4, z: 43.6 },
              green: [77.2, 43.4, 5.3, 4.5],
              bays: [[80.0, 48.9, 0.2, 0.5]], bumps: [spine(74.2, 38.4, 75.2, 48.6, 2.8, 0.22), knob(80.2, 38.4, 3.8, -0.28)],
              blurb: 'Home down the last strip towards the white house, between two bunkers. Hook it and you are back on the fifth, over the pond.' }
        ],
        // [x0, x1, z0, z1] — a hole's fairway may be written in pieces where
        // it steps sideways; the mower makes one ribbon of them. Every fairway
        // runs all the way up to and round its green as a foregreen. The two
        // par threes have none: one green stands up on a dune and the other is
        // half round with water, and a fairway on a bank would not hold a ball.
        fairways: [
            [5.5, 16.5, 2, 14], [5, 15.5, 14, 32], [7, 17.5, 32, 48], [5.5, 16.5, 48, 64],           // 1
            [28, 39.5, 16.5, 32], [28, 40, 32, 41], [26, 38, 54, 60], [23, 33, 60, 66], [23, 30.5, 66, 70],             // 3, either side of the burn
            [50, 62, 28, 48], [48, 59, 60, 70], [51, 63, 70, 96], [51.5, 63.5, 96, 110], // 5, the same burn
            [71.5, 83, 38, 54], [72, 84, 54, 76], [71, 83, 76, 98]                // 6
        ],
        // The windmill, [hub x, the sails' z]: a drive on the fifth flies through its sails or round them.
        mill: [53.2, 46.5],
        /* The wild geese (`hole.goose`, Back Down): where the white one stands,
           and its way round, [x, height, z]: off over the burn, round behind
           the windmill, down to where it lets go (`drop`), and home. */
        goose: { x: 31.6, z: 64.5, rest: 0, drop: 8, T: 8.6, pts: [
            [31.6, 0, 64.5], [32.4, 3, 54], [39, 8, 42.5], [52, 12, 35.5], [64.5, 13, 45], [62, 12, 58.5],
            [49.5, 10.5, 62.5], [39, 6.5, 53.5], [34.6, 3, 42.5], [28, 5.5, 32], [19, 8, 36], [17, 8, 52], [22, 6, 68], [29, 3, 73.5]] },
        /* The Dala horse (`hole.dala`, Neighbours): where it stands and its way,
           [x, height over the ground, z]: across into the third, up it, over
           the pond in one leap, and home by the edge of the first, out of the player's way. */
        dala: { x: 17, z: 12, rest: 0, drop: 7, T: 6.2, tx: 11.4, tz: 35.5, fly: 1.1, pts: [
            [17, 0, 12], [21.8, 0, 13.4], [26, 0, 19], [27.4, 0, 27], [29.6, 0, 34], [28.2, 0.3, 39.4], [22.4, 3, 40.4], [16.6, 0, 38.4],
            [18.4, 0, 31.6], [19.4, 0, 24], [17.4, 0, 17], [13, 0, 12.6]] },
        // [x, z, r, rz, hole]: the hole a bunker guards is the tee its lip faces.
        bunkers: [
            [18.2, 36, 1.5, 1.3, 0], [4.6, 53.8, 1.4, 1.1, 0],
            [11.4, 10.2, 1.2, 1.0, 0], [8.8, 13.4, 1.2, 1.0, 0], [12.0, 15.2, 1.2, 1.0, 0],
            [30.4, 72.6, 1.4, 1.2, 1], [33.6, 82.6, 1.5, 1.1, 1], [36.4, 67.4, 1.7, 1.0, 1], [44.4, 80.2, 1.3, 1.3, 1],
            [42.0, 39.0, 1.4, 1.2, 2], [41.0, 18.0, 1.2, 1.0, 2], [31.6, 15.4, 1.6, 0.9, 2], [33.4, 28.6, 1.5, 1.1, 2],
            [58.4, 15.6, 1.5, 1.1, 3],
            [60.0, 63.6, 1.4, 1.2, 4], [54, 74, 1.6, 1.0, 4], [56.6, 91.0, 3.6, 2.3, 4], [61.0, 98.2, 1.3, 1.1, 4], [50.8, 99.4, 1.3, 1.1, 4],
            [86.5, 82, 1.4, 1.2, 5], [75.4, 67.0, 1.5, 1.2, 5], [80.4, 64.0, 1.5, 1.2, 5], [80.0, 48.9, 1.6, 1.3, 5]
        ],
        // [cx, cz, rx, rz, depth, seed]: one between the first and third,
        // one under the fourth's carry, one between the fifth and sixth.
        ponds: [[22.5, 41, 2.2, 5, 4.2, 9101], [49.4, 9.6, 5.6, 5.0, 4.4, 9103], [66.5, 61, 2.3, 6, 4.4, 9105]],
        // The burn: out of the first pond, across the third and the fifth
        // where a full drive finishes, and into the last pond.
        burn: [[23.6, 42.6], [27.5, 43.4], [30.8, 46.4], [34.4, 48.2], [38, 46.6], [41, 44.8], [44, 46], [46.2, 49.4], [48.2, 53], [51.6, 55.4],
               [55.2, 54], [58.2, 53.6], [60.8, 56], [62.8, 59], [65.2, 60.4]],
        // The property: the first two strips stop at the top of the third
        // tee, the fourth starts above the clubhouse lawn.
        fence: [{ x: 0, z: -34, w: 22, d: 28 }, { x: 0, z: -7, w: 44, d: 120 }, { x: 44, z: 0, w: 22, d: 114 }, { x: 66, z: 32, w: 26, d: 82 }],
        W: 92, D: 114,
        manor: { x: 80, z: 15 }
    };

    /* The ground all six holes share, built once (it is a fair amount of
       work, and six copies of it would be six chances to disagree). */
    var lyngMemo = null;
    function lyngGround() {
        if (lyngMemo) return lyngMemo;
        var rgh = 'rough', fwy = 'fairway', snd = 'sand', grn = 'green';
        var L = LYNG, i, k, cuts = [0, L.D], rows = [], segs, x, za, zb;
        L.fairways.forEach(function (f) { cuts.push(f[2], f[3]); });
        cuts = cuts.filter(function (z, j) { return cuts.indexOf(z) === j; }).sort(function (a, b) { return a - b; });
        for (i = 0; i + 1 < cuts.length; i++) {
            za = cuts[i]; zb = cuts[i + 1];
            segs = L.fairways.filter(function (f) { return f[2] <= za && f[3] >= zb; })
                .sort(function (a, b) { return a[0] - b[0]; });
            var row = [zb - za];
            for (x = 0, k = 0; k < segs.length; k++) {
                row.push([segs[k][0] - x, rgh], [segs[k][1] - segs[k][0], fwy]);
                x = segs[k][1];
            }
            row.push([L.W - x, rgh]);
            rows.push(row);
        }
        var park = commons(0, rows, { multi: true, mow: 9107, s: 46 });
        // The land rises gently away from the clubhouse, north and west.
        var pads = tilt(park.pads, -0.006, 0.01);
        // The ground south of the first tee stays level that way, or its far corner sinks under the country's floor.
        pads.filter(function (p) { return p.z + p.d <= 0.01; }).forEach(function (p) { p.y += p.sz * -p.z; p.sz = 0; });
        // Mounds in the rough between the strips, where the fescue grows:
        // broad enough that a ball on one still holds, low enough that you
        // see the next hole over them.
        var field = [
            hill(22, 22, 4, 0.5), hill(22.5, 59, 4, 0.5),
            hill(44.5, 37, 3.6, 0.45), hill(43, 60, 4, 0.5), hill(44, 24, 3.2, 0.4),
            hill(67, 84, 3.6, 0.5), hill(67.5, 44, 3, 0.4),
            // One where each long drive finishes (v1.514.0).
            hill(79.8, 67.8, 3.6, 0.45),
            // The dunes: a broken line of them down each side of the strips,
            // with gaps the next hole shows through.
            hill(-2, 30, 5, 1.5), hill(-1.5, 40, 4.4, 1.3), hill(-2.5, 57, 5, 1.7),
            hill(21.5, 29.5, 3.6, 1.1), hill(19.2, 69, 3.6, 1.2), hill(21.5, 79, 3.4, 0.9),
            hill(43.6, 68, 4.0, 1.3), hill(44.2, 32, 3.6, 0.8), mesa(35.5, 8.5, 2.4, 4.4, 1.0), hill(45.5, 92, 4.6, 1.4),
            hill(67.4, 92, 3.8, 1.1), hill(67, 74, 3.4, 0.9), hill(90, 62, 4.6, 1.5), hill(90.5, 90, 5, 1.6),
            // The four long tees stand up on dunes of their own, so the burn
            // and the bunkers show from them.
            mesa(11, -27, 2.8, 5, 2.2), hill(1, -12, 4.6, 1.3), hill(21.5, -14, 4.4, 1.1), mesa(22, 104, 2.8, 5, 2.6), mesa(55, 20, 2.8, 5, 1.6), mesa(80, 108, 2.8, 5, 1.6),
            // …and the second green stands on the biggest of them.
            mesa(37.6, 75.8, 5.6, 8.2, 1.7)
        ].concat(massif(6, 100, 9, 2.0, 5), massif(98, 22, 10, 1.6, 5), massif(-14, 50, 11, 2.2, 5));
        var ground = shape(pads, field);
        var lobes = L.ponds.map(function (p) { return mere(p[0], p[1], p[2], p[3], p[4], p[5]); });
        // The burn and the two ponds it joins are one water at one level: two
        // levels would spill into each other where they meet.
        var stream = burn(L.burn, 1.5, 2.1, 9127), joined = lobes[0].concat(stream, lobes[2]);
        joined.line = stream.line; joined.r = stream.r;
        // The mere goes on round the front and the left of the fourth's green.
        lobes = [joined, lobes[1].concat(burn([[53.2, 9.4], [54.0, 6.2], [56.6, 3.9], [59.8, 3.0], [62.6, 2.8]], 2.2, 0.9, 9129))];
        delete lobes[1].line;
        var water = lobes.map(function (lb) { return pond(ground, lb); });
        var keeps = [], inlays = [], g;
        L.holes.forEach(function (h) {
            keeps.push(keep(h.tee.x, h.tee.z, TEE_FLAT), keep(h.cup.x, h.cup.z, CUP_FLAT));
            g = h.green;
            inlays.push(inlay(ground, h.tee.x, h.tee.z, 1.7, fwy));
            inlays.push(tourGreen(ground, g[0], g[1], g[2], g[3], { seed: 9141 + g[0] * 10 | 0, wild: 0.05, bays: h.bays, bumps: h.bumps }));
            // All six greens are drawn on every hole, so each is meshed a little
            // coarser than a green that has the hole to itself.
            inlays[inlays.length - 1].res = 0.45;
        });
        L.bunkers.forEach(function (b) {
            var s = inlay(ground, b[0], b[1], b[2], snd, b[3]);
            s.from = L.holes[b[4]].tee;
            inlays.push(s);
        });
        var all = ground.concat(inlays);
        var wet = [].concat.apply([], lobes.map(function (lb) { return clearOf(lb, 1.2); }));
        var dry = wet.concat(L.holes.map(function (h) { return keep(h.green[0], h.green[1], h.green[2] + 2.5); }),
            L.holes.map(function (h) { return keep(h.tee.x, h.tee.z, 3.5); }),
            L.bunkers.map(function (b) { return keep(b[0], b[1], b[2] + 1.5); }));
        var trees = [].concat(
            forest(-3, 46, 3, 34, 14, 9111, { gap: 2.6, clear: dry }),
            forest(22, 111.5, 19, 2, 11, 9113, { gap: 2.6, clear: dry }),
            forest(8, 95, 6, 9, 8, 9114, { gap: 2.6, clear: dry }),
            forest(38, 98, 4, 8, 6, 9116, { gap: 2.6, clear: dry }),
            forest(95, 74, 3, 34, 14, 9115, { gap: 2.6, clear: dry }),
            forest(75, 119, 14, 3, 10, 9117, { gap: 2.6, clear: dry }),
            forest(31, -4, 3.5, 2, 3, 9119, { gap: 2.6, clear: dry }),
            forest(-3.5, -22, 2.4, 13, 7, 9131, { gap: 2.6, clear: dry }),
            forest(26.5, -24, 2.4, 11, 6, 9133, { gap: 2.6, clear: dry }),
            forest(45, 26, 1.6, 2.2, 3, 9121, { gap: 2.2, clear: dry }),
            forest(67, 36, 1.6, 2, 3, 9123, { gap: 2.2, clear: dry }),
            // Pines between the fifth and the sixth, so the way past the mill is on its own hole.
            forest(66.4, 46, 1.8, 6.5, 11, 9129, { gap: 1.9, clear: dry }),
            forest(69, 102, 2, 3, 4, 9125, { gap: 2.2, clear: dry })
        );
        /* Lips round every bunker, laid once for the whole property (see
           `lips`): the stand-in hole carries every tee and cup to keep flat. */
        lips({ pads: all, water: water, estate: { keeps: keeps } });
        var under = G3.physics.surfaceTop({ pads: all }, L.mill[0], L.mill[1] + 2.15);
        lyngMemo = { pads: all, water: water, trees: trees, keeps: keeps, fence: L.fence, millY: under.y };
        return lyngMemo;
    }

    /* The fescue, the other tees' markers and the other greens' flags: the
       parts of the course a hole can see but is not playing. The fescue is
       placed once, off the first hole built, and the same list is handed to
       all six — the ground under it is the same ground. */
    var lyngFescue = null;
    function lyngDress(h, me) {
        var P = G3.physics, L = LYNG, out = [], i, x, z, r, t, ok, k;
        function kindAt(qx, qz) {
            // The water's box takes in the strips the burn crosses, so ask
            // whether the ground there is under it.
            var w = P.waterAt(h, qx, qz), s = P.surfaceTop(h, qx, qz);
            return s && !(w && s.y < w.y + 0.15) ? s.pad.kind : null;
        }
        if (!lyngFescue) {
            var rnd = seeded(9131), list = [];
            for (t = 0; t < 5000 && list.length < 104; t++) {
                r = 1.1 + rnd() * 1.6;
                // The last ones beside the first tee, south of the rest.
                ok = t >= 4000 || list.length >= 90;
                x = -8 + (ok ? 38 : L.W + 16) * rnd();
                z = ok ? -36 + 28 * rnd() : -8 + (L.D + 16) * rnd();
                ok = L.holes.every(function (q) {
                    return Math.hypot(x - q.tee.x, z - q.tee.z) > 5 && Math.hypot(x - q.green[0], z - q.green[1]) > q.green[2] + 3;
                });
                if (!ok || Math.hypot(x - L.manor.x, z - L.manor.z) < 14) continue;
                // On rough only, and well off any fairway's edge: fescue is
                // what you are in when you have missed by a lot.
                for (k = 0; k < 12 && ok; k++) {
                    var a = k / 12 * Math.PI * 2;
                    if (kindAt(x + Math.cos(a) * (r + 1.4), z + Math.sin(a) * (r + 1.4)) !== 'rough') ok = false;
                }
                if (!ok || kindAt(x, z) !== 'rough') continue;
                if (list.some(function (o) { return Math.hypot(o.x - x, o.z - z) < o.r + r + 0.6; })) continue;
                if (h.walls.some(function (w) { return x > w.x - r && x < w.x + w.w + r && z > w.z - r && z < w.z + w.d + r; })) continue;
                list.push({ kind: 'fescue', x: x, z: z, r: r, yaw: 0, variant: Math.floor(rnd() * 3), seed: Math.floor(rnd() * 1e6) });
            }
            // Juniper bushes out past the property boundary, shared across all six holes.
            for (t = 0, k = 0; k < 28 && t < 1600; t++) {
                r = 0.45 + rnd() * 0.55;
                x = -10 + (L.W + 20) * rnd();
                z = -10 + (L.D + 20) * rnd();
                if (Math.hypot(x - L.manor.x, z - L.manor.z) < 14) continue;
                for (i = 0, ok = true; i < 9 && ok; i++) {
                    var sa = i / 8 * Math.PI * 2, sr = i ? r + 0.4 : 0;
                    if (!P.outOfBounds(h, x + Math.cos(sa) * sr, z + Math.sin(sa) * sr)) ok = false;
                    if (kindAt(x + Math.cos(sa) * sr, z + Math.sin(sa) * sr) !== 'rough') ok = false;
                }
                if (!ok || h.walls.some(function (w) { return x > w.x - r && x < w.x + w.w + r && z > w.z - r && z < w.z + w.d + r; })) continue;
                list.push({ kind: 'shrub', x: x, z: z, r: r, yaw: 0, variant: Math.floor(rnd() * 3), seed: Math.floor(rnd() * 1e6) });
                k++;
            }
            lyngFescue = list;
        }
        out = out.concat(lyngFescue);
        // The other tees' markers, a colour to each hole.
        L.holes.forEach(function (q, j) {
            if (j === me) return;
            var dx = q.cup.x - q.tee.x, dz = q.cup.z - q.tee.z, n = Math.hypot(dx, dz);
            var ux = dx / n, uz = dz / n;
            for (i = -1; i <= 1; i += 2) {
                out.push({ kind: 'teemarker', x: q.tee.x + uz * 1.5 * i + ux * 0.35, z: q.tee.z - ux * 1.5 * i + uz * 0.35, yaw: 0, variant: j % 3,
                    at: { x: q.tee.x, z: q.tee.z, ux: ux, uz: uz } });
            }
        });
        return out;
    }

    function lyngHole(i) {
        var G = lyngGround(), L = LYNG, s = L.holes[i];
        var h = build({
            name: s.name, par: s.par, long: true, shaped: true, open: true,
            // The ground is the course's, not this hole's: no hummocks of its
            // own (they are seeded off the hole's name) and lips laid once.
            calm: true, estate: { keeps: G.keeps, course: 'lyngvik' },
            blurb: s.blurb,
            pads: G.pads, water: G.water, extra: G.trees.concat(gristmill(L.mill[0], L.mill[1], G.millY, { turning: i === 4 })),
            fence: G.fence,
            tee: { x: s.tee.x, z: s.tee.z }, cup: { x: s.cup.x, z: s.cup.z },
            decor: [manor(L.manor.x, L.manor.z, { yaw: 0 })].concat(
                L.holes.filter(function (q, j) { return j !== i; }).map(function (q) {
                    return pin(q.cup.x, q.cup.z, { variant: L.holes.indexOf(q) });
                }))
        });
        h.dressing = (h.dressing || []).concat(lyngDress(h, i));
        if (i === 0) h.dala = L.dala;
        if (i === 2) h.goose = Object.assign({ y: G3.physics.surfaceTop(h, L.goose.x, L.goose.z).y }, L.goose);
        return h;
    }

    /* Byvallen, Härjedalen. The long axis of the forest is +z (ENE);
       +x runs up the first meadow. Golf Pad shot lines, the club guide,
       and the clearings around way 574473136 (© OpenStreetMap contributors).
       See REAL-COURSES.md for the frame, sources and compromises. */
    var sveg = function () { return SVEG.holes.map(function (_, i) { return svegHole(i); }); };
    var tyreso = function () { return [0, 1, 2, 3, 4, 5, 6, 7, 8].map(tyresoHole); };
    var tyresoBack = function () { return [9, 10, 11, 12, 13, 14, 15, 16, 17].map(tyresoHole); };

    var SVEG = (function () {
        // Green centre and radii, then the pin offset and height of its tier.
        // Positions are the true surveyed SWEREF 99 TM tee/green centres
        // (laser-forest/js/byvallen.js HOLES) in the unwarped course frame
        // (tee 1 at (3, 0), hole 1 along +x, 5.5 m/unit — tools/bake-sveg.mjs).
        function hole(n, par, x, z, green, dx, dz, rise, blurb) {
            return { name: 'Sveg ' + n, par: par, tee: { x: x, z: z }, green: green,
                cup: { x: green[0] + dx, z: green[1] + dz }, rise: rise, blurb: blurb };
        }
        return {
            red: { x: 60.47, z: 3.65 },
            holes: [
                hole(1, 4, 3, 0, [54.81, -0.15, 1.61, 1.41], 0.49, -0.54, 0.22,
                    'Climb the blind meadow crest. Drive right of the birches to open up the approach past the hollow and the two left bunkers.'),
                hole(2, 3, 59.17, 1.05, [68.11, 18.4, 1.2, 1.54], 0.32, 0.41, 0.10,
                    'From the mat, thread the pines and carry the shoulder hiding the green. One trap short, two behind and out of bounds on the left.'),
                hole(3, 5, 74.32, 17.3, [70.25, 109.05, 1.81, 2.78], -0.74, 0.6, 0.22,
                    'Down from the bluff into the hollow. Follow the S through the pines, then turn back left to a green ringed by five traps.'),
                hole(4, 4, 59.76, 114.51, [67.97, 56.69, 1.77, 2.33], -0.38, -0.31, 0.32,
                    'Pick a side of the pines near 150 m. Carry the dip to a plateau that falls away to the right.'),
                hole(5, 3, 58.59, 53.69, [58.14, 24.87, 1.39, 1.47], 0.44, -0.44, 0.21,
                    'A long iron through a window in the pines. The front-right bunker guards the flag. There is room to miss left.'),
                hole(6, 5, 48.57, 19.7, [42.38, 95.71, 1.21, 1.9], 0.35, 0.4, 0.22,
                    'From the high tee down the long clearing. Follow the left bow and play between the right bunker short and the left one long.'),
                hole(7, 4, 40.13, 77.36, [21.2, 18.44, 1.75, 1.64], -0.59, -0.43, 0.22,
                    'Keep right at the bend, then turn left through the gap beside the cabin. A dry ditch wraps round the back of the green.'),
                hole(8, 4, 20.54, 31.97, [27.94, 83.27, 1.78, 2.34], -0.39, 0.35, 0.23,
                    'Thread the tee shot through the narrow opening. The fairway swings left past three traps on the left and a fourth behind the green on the right.'),
                hole(9, 4, 15.66, 77.33, [0.84, 16.84, 1.71, 2.22], -0.7, -0.63, 0.22,
                    'Back to the red clubhouse. Pass the two left fairway traps, then keep the approach clear of the water and birches short right.')
            ],
            decor: [
                // Approximate roof centres from the Byvallen laser returns,
                // matched to the aerial and property map in the tee 1 frame.
                // The old spline estimates in bake-sveg predate these fixes.
                // The farm left of the first fairway is in the scenery (tools/traces/sveg.json, land.houses).
                // The northern farm lies beyond the power lines.
                farmhouse(86.05, 8.85, { yaw: -0.18, scale: 0.30 }),
                farmhouse(82.46, 8.26, { yaw: -0.18, variant: 1, scale: 0.24 }),
                farmhouse(82.66, 13.26, { yaw: -0.16, variant: 3, scale: 0.16 }),
                farmhouse(69.88, 8.5, { yaw: 0.35, scale: 0.20 }),
                // Maintenance buildings at the end of the access track.
                farmhouse(23.61, 31.17, { yaw: 1.1, variant: 3, scale: 0.32 }),
                farmhouse(26.77, 33.54, { yaw: 0.48, variant: 3, scale: 0.15 }),
                // White silage bales in the Byvallen hayfield left of Hole 1.
                decor('bale', 28.77, -15.25), decor('bale', 32.46, -17.44),
                decor('bale', 43.5, -15.53), decor('bale', 48.24, -15.35),
                // Hole 1 "SIGNAL KNAPP" bell post & Green 1 back-left timber sleeper lip.
                decor('bellpost', 42.53, -6.06, { yaw: 0.29 }),
                decor('sleeper', 56.01, -5.31, { yaw: 0.13, w: 1.45, tiers: 3 }),
                // 150 m yellow/black distance posts + blue numbered tee signs. The
                // 100 m post in the middle of 2's fairway is gone (owner, 2026-12-15).
                decor('svegpost', 29.13, -5.46, { variant: 2 }),
                decor('svegpost', 77.55, 83.36, { variant: 2 }),
                decor('svegpost', 63.37, 80.19, { variant: 2 }),
                decor('svegpost', 50.02, 66.19, { variant: 2 }),
                decor('svegpost', 30.69, 51.21, { variant: 2 }),
                decor('svegpost', 4.79, 47.4, { variant: 2 })
            // The power line, behind Green 2, past Tees 3 and 5 and on down the
            // cleared strip: poles and wire heights off the laser scan
            // (REAL-COURSES.md → "Power lines").
            ].concat(powerLine([
                [68.2, -35.5, 2.4], [69.7, -19.5, 2.3], [71.2, -3.2, 2.05], [72.6, 15.7, 2.95],
                [69.4, 24.6, 1.95], [64.1, 41.9, 1.95], [58.7, 59.4, 1.7], [53.3, 76.8, 1.5],
                [48.15, 93.8, 1.5], [42.8, 111.4, 1.5], [37, 130.5, 1.5]
            ])),
            // Invisible OB (estate.noStakes): farmland left of Hole 1, private
            // property left of Hole 2, and the far outer perimeter of the estate
            // — all woodland between holes 3–9 stays playable (owner, 2026-12-14).
            fence: [{ x: -6, z: -8, w: 66, d: 14 }, { x: 50, z: -11, w: 9, d: 3.5 },
                    { x: 60, z: -2, w: 6, d: 10 }, { x: 65, z: 4, w: 4, d: 8 },
                    { x: -6, z: 6, w: 80, d: 8 }, { x: -6, z: 14, w: 102, d: 106 }]
        };
    })();
    var svegMemo = null;
    /* Home Turf only. Flat, still-air distances in metres by handicap: the
       bogey and scratch drives are the USGA course-rating benchmarks, the tour
       carries TrackMan's PGA Tour averages to the pitch (REAL-COURSES.md →
       "Equipment on real courses"), the rest game gapping. Each club's rows
       stand at the handicaps in REAL_AT, and a handicap between two of them
       gets the blend. The bogey bag stands at 54, where everybody starts, so every
       step down adds a little (the owner, 2026-12-23: "i want to to gradually
       improve from 54 to 0"). The rows at 27 and +2.5 are only the halves of their
       neighbours, fitted so that a blend flies within a metre of its card.
       [launch power, measured carry, measured total, landing check]. The
       check is the bite a full shot lands with (launch's `bite`): a wedge
       stops in a few metres, a driver runs (CONFIG.AIR.REAL). */
    var REAL_AT = [54, 27, 0, -2.5, -5];
    var realClubs = {
        driver: [[19.68, 160.07, 183.11, 0.103], [22.26, 183, 206, 0.141], [25.05, 206.00, 229.01, 0.185], [27.97, 228.5, 252, 0.209], [31.14, 251, 275, 0.225]],
        wood3:  [[20.49, 140.08, 155.00, 0.268], [23.85, 161, 178, 0.215], [27.61, 182.00, 201.01, 0.180], [31.62, 202, 221, 0.203], [36.14, 222, 241, 0.234]],
        iron5:  [[19.91, 125.03, 135.07, 0.404], [23.07, 142.5, 152.5, 0.427], [26.59, 159.95, 169.99, 0.457], [28.46, 168.5, 178.5, 0.467], [30.44, 177, 187, 0.474]],
        iron:   [[19.25, 110.03, 118.08, 0.452], [22.20, 125, 133.5, 0.445], [25.48, 139.99, 149.00, 0.446], [27.51, 148.55, 157, 0.483], [29.67, 157, 165, 0.512]],
        iron9:  [[17.31, 93.99, 100.93, 0.474], [19.11, 103.5, 110.5, 0.483], [21.04, 113.00, 120.00, 0.508], [23.44, 124, 130.5, 0.547], [26.05, 135, 141, 0.580]],
        pitch:  [[16.04, 78.02, 82.01, 0.617], [18.15, 88, 92.5, 0.592], [20.41, 97.96, 102.99, 0.556], [23.68, 111, 116, 0.587], [27.35, 124, 129, 0.592]],
        wedge:  [[14.12, 61.00, 63.99, 0.650], [15.91, 68.96, 72.5, 0.613], [17.84, 77.06, 81.07, 0.575], [20.87, 88.5, 92.5, 0.582], [24.30, 99.95, 104, 0.601]],
        lob:    [[11.79, 43.00, 44.99, 0.688], [13.15, 48.45, 51, 0.639], [14.59, 53.95, 56.94, 0.591], [17.48, 64, 67, 0.599], [20.78, 74, 77, 0.596]]
    };
    // Putter: 22 m full swing on a flat green for everybody (owner, 2026-12-16: 45 m was unrealistic).
    var realPutter = [5.51, 0, 22.02];
    // The handicaps with a name; the ends are as short and as long as it gets.
    G3.REAL_LENGTHS = { bogey: REAL_AT[0], scratch: 0, tour: REAL_AT[REAL_AT.length - 1] };
    // The handicap the real courses' clubs are the length of (game.js → syncRealHcp).
    G3.realHcp = G3.REAL_LENGTHS.bogey;
    var realBagMemo = {};
    G3.realBagAt = function (hcp) {
        var L = G3.REAL_LENGTHS, h = Math.round(Math.max(L.tour, Math.min(L.bogey, hcp)) * 10) / 10;
        if (realBagMemo[h]) return realBagMemo[h];
        var i = 1;
        while (i < REAL_AT.length - 1 && h < REAL_AT[i]) i++;
        var u = (REAL_AT[i - 1] - h) / (REAL_AT[i - 1] - REAL_AT[i]);
        return (realBagMemo[h] = C.CLUBS.map(function (club) {
            var rows = realClubs[club.id];
            if (!rows && club.id !== 'putter') return club;
            var row = rows ? rows[i - 1].map(function (n, k) { return n + (rows[i][k] - n) * u; }) : realPutter;
            var real = { power: row[0], carry: row[1] / C.LONG_M, total: row[2] / C.LONG_M };
            if (row[3] !== undefined) real.bite = row[3];
            return Object.assign({}, club, real);
        }));
    };

    /* Home Turf's height. Every real course's laser field was baked with its
       heights exaggerated (`exag`: Sveg 2.5, Tyresö and Falsterbo 2, the rest
       1.5), which read right when the ball and camera were drawn big. With
       everything life size the hills looked huge (the owner, v1.417.0: "the
       world looks huge … Perhaps try 1x?"), so real courses are played at true
       height. The switch back to the bake's hills went on 2026-12-23 (the
       owner: "we should remove this option"). Only the graded field is scaled,
       before the inlays, channels, cups and tree bases are made from it, so
       greens, water and trees seat themselves on the true ground. */
    var reliefMemo = [];
    G3.reliefGrid = function (grid) {
        if (!grid || !grid.exag || grid.exag === 1) return grid;
        for (var i = 0; i < reliefMemo.length; i++) if (reliefMemo[i][0] === grid) return reliefMemo[i][1];
        var out = Object.assign({}, grid, { exag: 1, h: grid.h.map(function (y) { return y / grid.exag; }) });
        reliefMemo.push([grid, out]);
        return out;
    };

    // Fairways are a union of paint discs. A disc can straddle several grid
    // tiles, so give every surface the same local relief, including any stream
    // carved across a tile edge. Keep each shared hump only once.
    /* ── What every laser course shares, however it was traced ──────────
       The owner on Tyresö's edges (v1.448.0): "can you make that standard …
       so we can reuse when mass producing new maps with laser data". The
       fairway's soft edge is paint (render-grass.js → syncFairwayEdge) and
       comes with any `fairwayPaint` disc; the collar and the creek are here. */

    // The collar mown round a green: a fairway disc under it, so the green
    // is feathered into the rough and never sits in it as a cut-out.
    var LASER_COLLAR = 0.3;
    var TEE_APRON = 0.3;       // the same, round a tee: 1.6 m
    function greenCollar(ground, g, res, shape) {
        var c = inlay(ground, g[0], g[1], g[2] + LASER_COLLAR, fwy, g[3] + LASER_COLLAR);
        if (shape) cutTo(c, shape.map(function (r) { return r + LASER_COLLAR; }));
        c.res = res;
        c.fairwayPaint = true;
        return c;
    }

    function scanY(ground, x, z) {
        var p = ground.find(function (q) { return G3.physics.padContains(q, x, z); });
        return p ? G3.physics.padHeight(p, x, z) : Infinity;
    }

    /* Traced streams as lobes for `layLaserWater`. A stream is cut into
       reaches, each at one level: a new one starts where the scan has fallen
       CREEK.fall since the last began.
       A reach is cut again into pieces, because its water is a box and a long
       diagonal box covers the tees beside it, but the pieces share a lobe, so
       the creek runs on through them.
       The level is the lowest bank the scan has along the reach, read before
       anything is carved: a piece measured after its neighbour took the
       neighbour's bed for a bank, and the water sank to a thread. */
    var CREEK = { wide: 1.15, deep: 0.2, fall: 0.1, least: 4, step: 12, dig: 0.25, mouth: 0.15 };
    function creekLobes(ground, streams, tees, seed) {
        var out = [], reach = 0;
        function overTee(ls) {
            return tees.some(function (t) {
                return ls.some(function (l) { return l[0] + l[2] > t[0] - 1; }) && ls.some(function (l) { return l[0] - l[2] < t[0] + 1; }) &&
                    ls.some(function (l) { return l[1] + l[2] > t[1] - 1; }) && ls.some(function (l) { return l[1] - l[2] < t[1] + 1; });
            });
        }
        // The box's edge over ground lower than the creek's own bank, which
        // would let the whole reach down to it.
        function spills(ls, y) {
            var x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
            ls.forEach(function (l) {
                x0 = Math.min(x0, l[0] - l[2]); x1 = Math.max(x1, l[0] + l[2]);
                z0 = Math.min(z0, l[1] - l[2]); z1 = Math.max(z1, l[1] + l[2]);
            });
            for (var k = 0; k <= 12; k++) {
                var x = x0 + (x1 - x0) * k / 12, z = z0 + (z1 - z0) * k / 12;
                if (Math.min(scanY(ground, x, z0), scanY(ground, x, z1), scanY(ground, x0, z), scanY(ground, x1, z)) < y - 0.01) return true;
            }
            return false;
        }
        (streams || []).forEach(function (s, si) {
            var all = burn(s.pts, (s.thin || Math.max(1.02, s.w)) * CREEK.wide, CREEK.deep, seed + si * 7);
            var low = all.map(function (l) {
                var y = Infinity;
                for (var k = 0; k < 8; k++) y = Math.min(y, scanY(ground, l[0] + Math.cos(k * 0.785) * l[2], l[1] + Math.sin(k * 0.785) * l[2]));
                return y;
            });
            for (var a = 0; a < all.length; a = b) {
                var lo = low[a], hi = low[a], b = a + 1;
                while (b < all.length && (b - a < CREEK.least || Math.max(hi, low[b]) - Math.min(lo, low[b]) <= CREEK.fall)) {
                    lo = Math.min(lo, low[b]); hi = Math.max(hi, low[b]); b++;
                }
                reach++;
                // A mapped line can run along the side of its own valley,
                // over the low bank: dig that much further there. An `open` ditch has
                // its real banks (bake-banks.py), so its bed is dug all the way down.
                for (var i = a; i < b; i++) all[i][3] += s.open ? Math.min(0.5, Math.max(0, scanY(ground, all[i][0], all[i][1]) - lo) * 1.3) : Math.min(CREEK.dig, Math.max(0, scanY(ground, all[i][0], all[i][1]) - lo) / 2);
                for (var j = a; j < b - 1 || j === a; j += n) {
                    var n = Math.min(CREEK.step, Math.max(1, b - 1 - j));
                    while (n > 1 && (overTee(all.slice(j, j + n + 1)) || spills(all.slice(j, j + n + 1), lo))) n = Math.ceil(n / 2);
                    var part = all.slice(s.open && j === a && a ? j - 1 : j, Math.min(b, j + n + 1));     // `open`: no dry sill where one reach falls to the next
                    part.line = part.map(function (l) { return l.slice(0, 2); });
                    part.r = all.r; part.reach = reach; part.level = lo; part.open = s.open;
                    out.push(part);
                }
            }
        });
        return out;
    }

    // Lobes (creekLobes', and ponds') carved into the ground as water, less
    // those `clear` refuses for a tee or a green.
    function layLaserWater(ground, lobes, clear) {
        var water = [];
        lobes.forEach(function (lb) {
            var bank = lb.open ? lb.slice() : lb.filter(clear);     // surveyed right past the green
            if (!bank.length) return;
            if (lb.line) { bank.line = bank.map(function (l) { return l.slice(0, 2); }); bank.r = lb.r; }
            var wet = pond(ground, bank, { freeboard: lb.cut ? lb.drop : 0.021 });
            wet.cut = !!lb.cut;
            wet.full = lb.full !== undefined;
            if (wet.full) {
                // …but not over a low spot at the edge of its box (audit → water-spills): there it lies as deep as it did.
                var edge = Infinity;
                for (var k = 0; lb.drop < 0.09 && k <= 20; k++) {
                    var ex = wet.x + wet.w * k / 20, ez = wet.z + wet.d * k / 20;
                    edge = Math.min(edge, scanY(ground, ex, wet.z), scanY(ground, ex, wet.z + wet.d), scanY(ground, wet.x, ez), scanY(ground, wet.x + wet.w, ez));
                }
                wet.y = Math.min(lb.full - lb.drop, Math.max(lb.full - 0.09, edge - 0.008));
                wet.brim = wet.y - 0.12;
            }
            wet.reach = lb.reach || 0;
            if (wet.reach) wet.y = lb.level - 0.021;
            lb.wet = wet;
            water.push(wet);
        });
        return water;
    }

    /* A later bend can lower an earlier bank, so every water is levelled
       once all of them are cut. Where it runs on into other water no more
       than CREEK.mouth down (its next piece, a pond, the next reach) is a
       mouth and not a bank: levelled to the bed there, it drained itself.
       The pieces of one reach lie at one level. */
    function levelLaserWater(ground, water, lobes) {
        var wet = [], edges = [], pass, moved;
        lobes.forEach(function (lb) {
            if (lb.wet) lb.forEach(function (l) { wet.push({ x: l[0], z: l[1], r: l[2], w: lb.wet }); });
        });
        // Each box's edge once: how high the ground stands, and what water is there.
        water.forEach(function (w) {
            if (w.river) return;
            var near = wet.filter(function (l) {
                return l.x + l.r > w.x && l.x - l.r < w.x + w.w && l.z + l.r > w.z && l.z - l.r < w.z + w.d;
            });
            function edge(x, z) {
                edges.push({ w: w, y: scanY(ground, x, z) - 0.008, by: near.filter(function (l) {
                    return (l.w !== w || w.reach) && Math.hypot(x - l.x, z - l.z) < l.r;
                }).map(function (l) { return l.w; }) });
            }
            for (var i = 0; i <= 80; i++) {
                var x = w.x + w.w * i / 80, z = w.z + w.d * i / 80;
                edge(x, w.z); edge(x, w.z + w.d); edge(w.x, z); edge(w.x + w.w, z);
            }
        });
        // One water lowered can leave the next without its mouth, so again
        // until they rest (at most as many times as a creek has steps).
        for (pass = 0; pass < 12 && (pass === 0 || moved); pass++) {
            moved = false;
            edges.forEach(function (e) {
                // A pond on a level of its own gives way to a neighbour's rim a
                // little, never to its bed.
                if (e.y >= e.w.y || (e.w.full && e.y < e.w.brim) || e.by.some(function (o) { return o.y >= e.w.y - CREEK.mouth; })) return;
                e.w.y = e.y;
                moved = true;
            });
            var level = {};
            water.forEach(function (w) { if (w.reach) level[w.reach] = Math.min(w.reach in level ? level[w.reach] : Infinity, w.y); });
            water.forEach(function (w) { if (w.reach && w.y > level[w.reach]) { w.y = level[w.reach]; moved = true; } });
        }
    }

    function seatLaserTurf(ground, all, holes) {
        // Grass on a painted disc must stop underneath a tee mat, green or trap.
        var details = all.filter(function (p) { return p.layer; });
        all.forEach(function (p) {
            if (!p.fairwayPaint) return;
            var cuts = details.filter(function (d) {
                return p.x < d.x + d.w && p.x + p.w > d.x && p.z < d.z + d.d && p.z + p.d > d.z;
            });
            if (cuts.length) p.cuts = cuts;
        });
        var set = new Set();
        ground.forEach(function (p) { (p.bumps || []).forEach(function (m) { set.add(m); }); });
        var shapes = Array.from(set).map(function (m) { return { m: m, box: bumpBox(m) }; });
        all.forEach(function (p) {
            p.y = 0;
            var margin = p.kind === grn ? 1.5 : 0.1;
            p.bumps = shapes.filter(function (s) {
                var b = s.box;
                return b[0] <= p.x + p.w + margin && b[2] >= p.x - margin &&
                       b[1] <= p.z + p.d + margin && b[3] >= p.z - margin;
            }).map(function (s) { return s.m; });
        });
        // Level the interpolated field around the pin, including the host
        // and every overlapping inlay so none can poke through the green.
        (holes || []).forEach(function (h) {
            var c = h.cup, r = h.ease || 0.75;
            var green = all.find(function (p) { return p.kind === grn && G3.physics.padContains(p, c.x, c.z); });
            if (!green || !green.field) return;
            var mask = { x: c.x, z: c.z, r0: REAL_CUP_FLAT, r1: r,
                level: G3.physics.padHeight(green, c.x, c.z) };
            all.forEach(function (p) {
                if (p.x > c.x + r || p.x + p.w < c.x - r || p.z > c.z + r || p.z + p.d < c.z - r) return;
                (p.calm || (p.calm = [])).push(mask);
            });
        });
    }

    // A surveyed sand outline can overlap a playable green enlarged for the
    // game. Keep the tee and green centres fixed, nudging only the sand lip.
    /* A disc cut to a mapped outline (physics.padRadius, `wave.shape`): the
       radii in units, evenly round from +x. Its box, `r` and `rIn` follow, so
       everything that measures a disc from outside still holds. */
    function cutTo(p, radii) {
        var cx = p.x + p.w / 2, cz = p.z + p.d / 2, n = radii.length;
        p.rx = p.rz = p.r = 0;
        p.rIn = Infinity;
        radii.forEach(function (r, i) {
            var a = i / n * Math.PI * 2;
            p.rx = Math.max(p.rx, Math.abs(Math.cos(a)) * r);
            p.rz = Math.max(p.rz, Math.abs(Math.sin(a)) * r);
            p.r = Math.max(p.r, r);
            p.rIn = Math.min(p.rIn, r);
        });
        // The straight run between two radii passes a hair inside both.
        p.rIn *= 0.995;
        p.x = cx - p.rx; p.w = p.rx * 2;
        p.z = cz - p.rz; p.d = p.rz * 2;
        p.wave = { shape: radii };
        return p;
    }
    function mapped(cm) { return cm ? cm.map(function (v) { return v / 100; }) : null; }
    /* A teeing ground is a mown rectangle, not a disc: `hw` across and `hd`
       along, its long side lying on the bearing `yaw` (atan2(dz, dx)), the
       corners rounded by the mower. At a power of 9 they were as good as
       square (the owner on Mariestad 1: "weird teebox?"). */
    function teeCut(p, hw, hd, yaw) {
        var radii = [], n = 64, i, a, c, s;
        for (i = 0; i < n; i++) {
            a = i / n * Math.PI * 2 - yaw;
            c = Math.abs(Math.cos(a)) / hd; s = Math.abs(Math.sin(a)) / hw;
            radii.push(Math.pow(Math.pow(c, 5) + Math.pow(s, 5), -1 / 5));
        }
        return cutTo(p, radii);
    }
    // The shape of a tee the bake gave only a radius: 8 by 13 m for the usual 1.1.
    function teeFrom(p, r, tee, green, yaw) {
        return teeCut(p, r * 0.7, r * 1.12, yaw === undefined ? Math.atan2(green[1] - tee.z, green[0] - tee.x) : yaw);
    }

    /* A mapped bunker lies where it lies. Where its outline runs into a green,
       a tee or another bunker, that side is cut back to leave a strip of turf. */
    function shapedSand(ground, inlays, b, tee, radii) {
        var P = G3.physics, x = b[1], z = b[2], n = radii.length, GAP = 0.1;
        var near = inlays.filter(function (p) { return p.layer && Math.hypot(p.x + p.w / 2 - x, p.z + p.d / 2 - z) < p.r + 5; });
        function taken(px, pz) {
            return near.some(function (p) {
                var dx = px - (p.x + p.w / 2), dz = pz - (p.z + p.d / 2);
                return Math.hypot(dx, dz) < P.padRadius(p, Math.atan2(dz, dx)) + GAP;
            });
        }
        var cut = radii.map(function (r, i) {
            var a = i / n * Math.PI * 2, k;
            for (k = 0.1; k < r; k += 0.05) if (taken(x + Math.cos(a) * k, z + Math.sin(a) * k)) return k - 0.05;
            return r;
        });
        // A tip of the other one can still reach in between two radii.
        near.forEach(function (p) {
            for (var k = 0; k < 96; k++) {
                var t = k / 96 * Math.PI * 2, r = P.padRadius(p, t);
                var dx = p.x + p.w / 2 + Math.cos(t) * r - x, dz = p.z + p.d / 2 + Math.sin(t) * r - z;
                var d = Math.hypot(dx, dz) - GAP, f = (Math.atan2(dz, dx) / (Math.PI * 2) + 1) % 1 * n, i = Math.floor(f) % n, j = (i + 1) % n;
                if (Math.max(cut[i], cut[j]) > d) { cut[i] = Math.min(cut[i], d); cut[j] = Math.min(cut[j], d); }
            }
        });
        // A clipped side pulls its neighbours in, so the cut is a curve.
        cut = cut.map(function (r, i) { return Math.min(r, cut[(i + 1) % n] + 0.16, cut[(i + n - 1) % n] + 0.16); });
        // Pinched to nothing by a neighbour; a thin bent bunker is no wider than this by itself.
        if (Math.min.apply(null, cut) < Math.min(0.3, Math.min.apply(null, radii) * 0.9)) return false;
        var sand = cutTo(inlay(ground, x, z, 1, snd), cut);
        sand.from = tee;
        sand.layer = 1;
        inlays.push(sand);
        return true;
    }

    function laserSand(ground, inlays, b, tee, shape) {
        if (shape && shapedSand(ground, inlays, b, tee, shape)) return;
        var x = b[1], z = b[2], rx = b[3], rz = b[4];
        for (var pass = 0; pass < 8; pass++) {
            var moved = false;
            inlays.forEach(function (p) {
                if (!p.layer) return;
                var dx = x - (p.x + p.w / 2), dz = z - (p.z + p.d / 2);
                var dist = Math.hypot(dx, dz) || 1, ux = dx / dist, uz = dz / dist;
                var need = Math.hypot(p.w / 2 * ux, p.d / 2 * uz) + Math.hypot(rx * ux, rz * uz) + 0.08;
                if (need <= dist + 0.001) return;
                x += ux * (need - dist); z += uz * (need - dist); moved = true;
            });
            if (!moved) break;
        }
        var sand = inlay(ground, x, z, rx, snd, rz);
        sand.from = tee;
        sand.layer = 1;
        inlays.push(sand);
    }

    /* The traced bunkers lie flush on the scan, and the owner found them
       "a bit too flat" (2026-12-15). Dishing the sand alone would leave the
       turf round it at the old height (see `scoop` on inlays), so the hollow
       goes into the ground as a shared bump instead: seatLaserTurf hands it
       to every surface over it, the ground, the fairway discs and the sand
       alike, and the rim stays one continuous surface. A trough along the
       oval's long axis, reaching a little past the sand so the lip falls
       into it. SAND_SINK is world units (about 0.6 m at LONG_M). */
    var SAND_SINK = 0.11;
    function sinkLaserSand(ground, inlays, mownLip) {
        var P = G3.physics, hold = C.HOLD.sand * 0.9, hollows = [];
        inlays.forEach(function (p) {
            if (p.kind !== snd) return;
            var cx = p.x + p.w / 2, cz = p.z + p.d / 2, rx = p.w / 2, rz = p.d / 2;
            var minor = Math.min(rx, rz), run = Math.max(rx, rz) - minor, r = minor * 1.3;
            /* Sand has to hold a ball (tests: C.HOLD.sand). The scan's own
               slope under the trap and the hollow's add at worst, and a
               raised cosine is steepest at a·π/(2r), so the hollow gets only
               the slope the hillside leaves. A trap already on a slope sand
               barely holds stays flush, as it was. */
            var steep = 0, x, z;
            for (x = p.x + 0.1; x < p.x + p.w; x += 0.2) {
                for (z = p.z + 0.1; z < p.z + p.d; z += 0.2) {
                    if (P.padContains(p, x, z)) steep = Math.max(steep, P.slopeAt(p, x, z));
                }
            }
            var room = hold - steep;
            // Sand in mown ground (`mownLip`): the hollow's rim is fairway, which holds less.
            if (mownLip) for (var a = 0; a < 24; a++) {
                var c = Math.cos(a * Math.PI / 12), s = Math.sin(a * Math.PI / 12);
                room = Math.min(room, C.REAL_HOLD.fairway * 0.9 - P.slopeAt(p, cx + c * (rx + 0.05), cz + s * (rz + 0.05)));
            }
            var sink = Math.min(SAND_SINK, Math.max(0, room) * 2 * r / Math.PI);
            if (sink < 0.02) return;
            hollows.push(rx >= rz
                ? trough(cx - run, cz, cx + run, cz, r, -sink)
                : trough(cx, cz - run, cx, cz + run, r, -sink));
        });
        if (hollows.length) shape(ground, hollows);
    }

    // A stream can be narrower than one grid triangle. Sample the bank
    // locally and tell the grass which water surfaces can cover this pad.
    function laserBanks(pads, water) {
        pads.forEach(function (p) {
            if (p.layer) return;
            water.forEach(function (w) {
                if (w.x > p.x + p.w || w.x + w.w < p.x || w.z > p.z + p.d || w.z + w.d < p.z) return;
                (p.banks || (p.banks = [])).push(w);
                if (p.r) p.res = Math.min(p.res, 0.32);
                /* A cut pond's shore has its own fine tiles (`shoreRes`) and a
                   beach is too flat to need any. A second grid across the
                   whole box of a long pond tripled the ground's triangles. */
                else if (!w.cut && w.lake !== 'sea') (p.refine || (p.refine = [])).push({
                    x0: w.x, x1: w.x + w.w, z0: w.z, z1: w.z + w.d, res: 0.32
                });
            });
        });
    }

    function clearLaserGreens(trees, inlays) {
        var protectedPads = inlays.filter(function (p) { return p.kind === grn || p.kind === snd; });
        return trees.filter(function (w) {
            return !protectedPads.some(function (p) {
                return w.x < p.x + p.w && w.x + w.w > p.x && w.z < p.z + p.d && w.z + w.d > p.z;
            });
        });
    }

    // Six-unit rows, divided along x as well. A row used to test hundreds
    // of trees even for a putt. Keep insertion order for surface ties, and
    // include the full static footprint plus ball clearance in every cell.
    function laserCells(items, margin) {
        if (G3.physics && G3.physics.makeGrid) return G3.physics.makeGrid(items, 6, margin);
        var rows = { step: 6 };
        items.forEach(function (p) {
            var x0 = Math.floor((p.x - margin) / rows.step), x1 = Math.floor((p.x + p.w + margin) / rows.step);
            var z0 = Math.floor((p.z - margin) / rows.step), z1 = Math.floor((p.z + p.d + margin) / rows.step);
            for (var iz = z0; iz <= z1; iz++) {
                var row = rows[iz] || (rows[iz] = {});
                for (var ix = x0; ix <= x1; ix++) (row[ix] || (row[ix] = [])).push(p);
            }
        });
        return rows;
    }

    // The course's ground under a pad, and the fine banks its tees stand on
    // (bake-sveg.mjs → `fine`) wherever one reaches it.
    function svegField(SG, p) { return [{ grid: SG }].concat(finePatches(SG, p)); }
    // Whether a green reaches `r` from its cup all the way round.
    function greenRound(gp, cup, r) {
        for (var q = 0; q < 16; q++) {
            if (!G3.physics.padContains(gp, cup.x + Math.cos(q * Math.PI / 8) * r, cup.z + Math.sin(q * Math.PI / 8) * r)) return false;
        }
        return true;
    }

    function finePatches(SG, p) {
        return (SG.fine || []).map(G3.reliefGrid).filter(function (g) {
            return g.x0 < p.x + p.w && g.x0 + (g.nx - 1) * g.d > p.x && g.z0 < p.z + p.d && g.z0 + (g.nz - 1) * g.d > p.z;
        }).map(function (g) { return { grid: g, fine: true }; });
    }

    function svegGround() {
        if (svegMemo) return svegMemo;
        var S = SVEG, H = S.holes, SG = G3.reliefGrid(G3.SVEG_GROUND);
        /* Host ground: tiled rough panels over the baked laser height field
           (tools/bake-sveg.mjs → sveg-ground.js). Default heights are ×2.5 true
           proportion, tees levelled, outer 25 units faded smoothly
           to y = 0 to meet the surround. Tiles outside play use a coarse mesh. */
        var x0 = SG ? SG.x0 : -32, z0 = SG ? SG.z0 : -44;
        var x1 = SG ? SG.x0 + (SG.nx - 1) * SG.d : 124;
        var z1 = SG ? SG.z0 + (SG.nz - 1) * SG.d : 146;
        var ground = [], tw = 12, td = 10;
        /* Ground the ball is played over is drawn at the grid's own 0.5 (2.75 m),
           so a crease or a bank in the scan is drawn as it was baked; the rest
           of the estate at 1.0 and out of play at 2.0 (the owner, v1.428.0:
           "fairways, adjacent to fairway and greens should be high res"). */
        var near = (SG && SG.fairways ? SG.fairways.map(function (d) { return [d[0], d[1], d[2] + 4]; }) : [])
            .concat(H.map(function (h) { return [h.green[0], h.green[1], Math.max(h.green[2], h.green[3]) + 5]; }))
            .concat(H.map(function (h) { return [h.tee.x, h.tee.z, 5]; }));
        function nearPlay(x, z, w, d) {
            return near.some(function (c) {
                var dx = Math.max(x - c[0], 0, c[0] - x - w), dz = Math.max(z - c[1], 0, c[1] - z - d);
                return dx * dx + dz * dz < c[2] * c[2];
            });
        }
        // Under a road the ground is drawn fine enough not to come up through it.
        function byRoad(x, z, w, d) {
            return !!(SG && SG.scenery) && SG.scenery.roads.some(function (r) {
                for (var k = 0, l = r[2]; k + 3 < l.length; k += 2) for (var f = 0; f <= 1; f += 0.1) {
                    var px = l[k] + (l[k + 2] - l[k]) * f, pz = l[k + 1] + (l[k + 3] - l[k + 1]) * f, m = r[0];
                    if (px > x - m && px < x + w + m && pz > z - m && pz < z + d + m) return true;
                }
                return false;
            });
        }
        for (var tz = z0; tz < z1 - 1e-6; tz += td) {
            var dh = Math.min(td, z1 - tz);
            for (var tx = x0; tx < x1 - 1e-6; tx += tw) {
                var dw = Math.min(tw, x1 - tx);
                var p = pad(tx, tz, dw, dh, 0, rgh);
                var inPlay = tx + dw > -10 && tx < 100 && tz + dh > -20 && tz < 122;
                p.res = !inPlay ? byRoad(tx, tz, dw, dh) ? 0.7 : 2.0 : nearPlay(tx, tz, dw, dh) ? 0.5 : 1.0;
                if (SG) p.field = svegField(SG, p);
                ground.push(p);
            }
        }
        // The ninth's drainage ditch, mapped into the true surveyed frame.
        // The seventh's dry swale was three hand-drawn troughs on ground the
        // bake held flat for them; since v1.428.0 the scan's own crease right
        // of hole 1 is kept instead (bake-sveg.mjs).
        var ditch = [[5.89, 24.15], [6.73, 23.81], [7.67, 23.51]];
        var water = [pond(ground, burn(ditch, 1.04, 0.062, 4491), { freeboard: 0.03 })];

        // Fairway discs traced from the laser ground-strength scan. They sit at
        // layer 0 on the grid field; greens, tees and bunkers sit above at layer 1.
        var fwyInlays = [];
        if (SG && SG.fairways) {
            SG.fairways.forEach(function (d) {
                var fp = inlay(ground, d[0], d[1], d[2], fwy);
                fp.res = 0.5;
                fp.fairwayPaint = true;
                fwyInlays.push(fp);
            });
        }

        // The top of hole 2's bank is mown from end to end.
        if (SG) {
            // In short pieces: one long outline drawn from its middle leaves slivers at its ends.
            var ridge2 = SG.plinths[1];
            for (var m2 = -2; m2 <= 2; m2++) {
                var off = m2 * (ridge2[4] - 0.45) / 2;
                var mown = teeCut(inlay(ground, ridge2[1] + off * Math.cos(ridge2[5]), ridge2[2] + off * Math.sin(ridge2[5]), 1, fwy), ridge2[3], 0.5, ridge2[5]);
                mown.res = 0.16;
                mown.fairwayPaint = true;
                fwyInlays.push(mown);
            }
        }

        var keeps = [], inlays = fwyInlays.slice();
        var turfHost = ground.concat(fwyInlays);
        H.forEach(function (h, i) {
            var g = h.green;
            keeps.push(keep(h.tee.x, h.tee.z, TEE_FLAT), keep(h.cup.x, h.cup.z, CUP_FLAT));
            var gp = inlay(ground, g[0], g[1], g[2], grn, g[3]);
            if (SG) cutTo(gp, mapped(SG.shapes.greens[i]));
            gp.res = 0.15;
            gp.sculpted = true;
            gp.layer = 1;
            gp.grown = true;
            inlays.push(gp);
        });
        // The tees, each a mown rectangle on its own level bank, and two more
        // that the second nine plays from (tools/traces/sveg-tees.json).
        (SG ? SG.plinths : []).forEach(function (t) {
            if (t[0] === 2) return;
            var tp = teeCut(inlay(ground, t[1], t[2], 1, fwy), t[3], t[4], t[5]);
            tp.teeGrass = true;
            tp.layer = 1;
            tp.res = 0.16;
            inlays.push(tp);
        });
        // On hole 2 the bank is grass and the tees are two timber decks on it.
        [H[1].tee, S.red].forEach(function (q) {
            var tp = teeCut(inlay(ground, q.x, q.z, 1, fwy), 0.3, 0.42, 1.11);
            tp.mat = true;
            tp.layer = 1;
            inlays.push(tp);
        });

        // Bunkers in the outline they have on the aerials (tools/traces/sveg.json).
        (SG && SG.bunkers ? SG.bunkers : []).forEach(function (b, i) {
            laserSand(ground, inlays, b, H[b[0] - 1].tee, mapped(SG.shapes.bunkers[i]));
        });
        sinkLaserSand(ground, inlays, true);
        var all = ground.concat(inlays);
        if (SG) all.forEach(function (p) { if (p.field) p.field = svegField(SG, p); });
        // Draw each tee's bank at the spacing it was baked at.
        var banks = (SG ? SG.plinths : []).map(function (t, i) {
            var c = Math.abs(Math.cos(t[5])), s = Math.abs(Math.sin(t[5])), m = 0.5;
            var hx = t[4] * c + t[3] * s + m, hz = t[4] * s + t[3] * c + m;
            return { x0: t[1] - hx, x1: t[1] + hx, z0: t[2] - hz, z1: t[2] + hz, res: Math.max(SG.fine[i].d, 0.16) };
        });
        ground.forEach(function (p) {
            banks.forEach(function (q) {
                if (q.x1 > p.x && q.x0 < p.x + p.w && q.z1 > p.z && q.z0 < p.z + p.d) (p.refine || (p.refine = [])).push(Object.assign({}, q));
            });
        });

        // Trees directly from the laser scan (true height, power-line wires
        // already removed in byvallen.bin, species split by crown laser strength).
        var trees = [];
        if (SG && SG.trees) {
            var trnd = seeded(4403);
            SG.trees.forEach(function (t) {
                var opt = t[3]
                    ? { birch: true, still: true, h: t[2], t: 0.28 + trnd() * 0.12 }
                    : { pine: true, still: true, h: t[2], t: 0.30 + trnd() * 0.14 };
                trees.push(tree(t[0], t[1], opt));
            });
        }
        trees = clearPoles(clearLaserGreens(trees, inlays), S.decor.filter(function (d) { return d.kind === 'pylon'; }));
        if (SG && SG.scenery) trees = trees.filter(function (t) { 
            var x = t.x + t.w / 2, z = t.z + t.d / 2;
            return !onTrack(SG.scenery.paths.concat(SG.scenery.roads), x, z, 0.05) &&
                !SG.scenery.houses.some(function (q) { return Math.hypot(q[0] - x, q[1] - z) < q[2] * 0.5 + 0.2; });
        });
        seatLaserTurf(ground, all, H);
        laserBanks(all, water);
        var padRows = laserCells(all, 0.01);
        lips({ pads: all, water: water, padRows: padRows, estate: { keeps: keeps, real: true } });
        svegMemo = { pads: all, water: water, trees: trees, keeps: keeps, fence: S.fence,
            padRows: padRows, treeRows: laserCells(trees, 1), horizon: SG && SG.horizon, exag: SG && SG.exag,
            scenery: SG && SG.scenery ? Object.assign({}, SG.scenery, { x0: -30, z0: -44, w: 100, d: 122, rails: [], fields: [], ponds: [], trees: trees,
                tees: H.map(function (h) { return { x: h.tee.x, z: h.tee.z, r: 0.9 }; }), crops: boxed(SG.scenery.crops) }) : null };
        return svegMemo;
    }

    // A course's crop fields, each with the box round it.
    function boxed(crops) {
        return crops && crops.map(function (c) {
            var b = [Infinity, Infinity, -Infinity, -Infinity];
            c.p.forEach(function (v, k) { b[k % 2] = Math.min(b[k % 2], v); b[2 + k % 2] = Math.max(b[2 + k % 2], v); });
            return { kind: c.kind, p: c.p, box: b };
        });
    }

    // The real land round a course (tools/bake-horizon.py), drawn by
    // render-horizon.js as tall as the course's own ground is built.
    function landOf(h, G) {
        if (G.wood) h.wood = G.wood;
        if (!G.horizon) return;
        h.horizon = G.horizon;
        h.landExag = G.exag;
    }

    // Half the gap between a tee's bears: just inside the bank, and on hole 2
    // just outside the deck's rails.
    function svegSpan(i) { return i === 1 ? 0.37 : G3.SVEG_GROUND ? Math.min(0.5, G3.SVEG_GROUND.plinths[i][3] - 0.06) : 0.5; }

    function svegHole(i) {
        var G = svegGround(), S = SVEG, s = S.holes[i];
        var h = build({
            name: s.name, par: s.par, long: true, shaped: true, open: true,
            calm: true, estate: { keeps: G.keeps, real: true, course: 'sveg', noRakes: true, noStakes: true, teeBox: 4, teeSpan: svegSpan(i), overdrawGain: 0.2, noCreek: true },
            blurb: s.blurb,
            pads: G.pads, water: G.water, extra: G.trees, padRows: G.padRows,
            fence: G.fence,
            tee: { x: s.tee.x, z: s.tee.z }, cup: { x: s.cup.x, z: s.cup.z },
            decor: S.holes.filter(function (q, j) { return j !== i; }).map(function (q) {
                return pin(q.cup.x, q.cup.z, { variant: S.holes.indexOf(q), long: true, check: true, scale: C.REAL_PIN_M / (1.08 * C.LONG_M) });
            }).concat(S.decor)
        });
        // Use the same landing line for the camera and the tee cutouts,
        // including the tees seen from neighbouring holes.
        var targets = { 2: { x: 90.76, z: 47.07 }, 3: { x: 60.3, z: 83.8 }, 8: { x: 11, z: 49.3 }, 5: { x: 51.73, z: 52.83 },
            6: { x: 40.69, z: 50.4 }, 7: { x: 23.98, z: 49.36 } };
        if (targets[i]) h.aim = targets[i];
        landOf(h, G);
        if (G.scenery) {
            h.scenery = G.scenery;
            h.outFields = G.scenery.crops;
        }
        h.treeRows = G.treeRows;
        var mat = S.holes[1], tee = mat.tee;
        var aim = Math.atan2(mat.cup.x - tee.x, mat.cup.z - tee.z);
        h.dressing.push({ kind: 'teemat', x: tee.x, z: tee.z, yaw: aim },
                        { kind: 'teemat', x: S.red.x, z: S.red.z, yaw: aim, variant: 1 });
        // A short net on the left of each deck, at the foot of the bank: the
        // club's photos and all three aerials show both.
        [tee, S.red].forEach(function (q) {
            h.decor.push(net(q.x + 0.56 * Math.cos(aim) + 0.95 * Math.sin(aim),
                             q.z - 0.56 * Math.sin(aim) + 0.95 * Math.cos(aim),
                             { yaw: aim - Math.PI / 2, variant: 1, w: 4 / G3.CONFIG.LONG_M }));
        });
        // The numbered sign on the right of every tee.
        S.holes.forEach(function (q, j) {
            var t = targets[j] || q.cup, a = Math.atan2(t.x - q.tee.x, t.z - q.tee.z), o = svegSpan(j) + (j === 1 ? 0.12 : 0.2);
            h.decor.push(decor('svegpost', q.tee.x - o * Math.cos(a) + 0.36 * Math.sin(a), q.tee.z + o * Math.sin(a) + 0.36 * Math.cos(a),
                { yaw: a + Math.PI, variant: 10 + j }));
        });
        h.decor.push(decor('svegpost', S.red.x - 0.49 * Math.cos(aim) + 0.36 * Math.sin(aim), S.red.z + 0.49 * Math.sin(aim) + 0.36 * Math.cos(aim),
            { yaw: aim + Math.PI, variant: 21 }));
        h.decor.push(decor('footbridge', 14.07, 18.51, { yaw: -0.17 }),
                     decor('footbridge', 9.32, 22.69, { yaw: 1.42 }));
        // The other holes' bear tee markers, so every tee on the estate reads as a tee.
        h.dressing = (h.dressing || []).concat([].concat.apply([], S.holes.map(function (q, j) {
            if (j === i) return [];
            var dx = q.cup.x - q.tee.x, dz = q.cup.z - q.tee.z, n = Math.hypot(dx, dz);
            var ux = dx / n, uz = dz / n, span = svegSpan(j);
            var target = targets[j] || q.cup;
            return [-1, 1].map(function (k) {
                return { kind: 'teemarker', x: q.tee.x + (uz * k + ux / 3) * span,
                    z: q.tee.z + (-ux * k + uz / 3) * span,
                    yaw: Math.atan2(target.x - q.tee.x, target.z - q.tee.z), variant: 4,
                    at: { x: q.tee.x, z: q.tee.z, ux: ux, uz: uz, teeSpan: span } };
            });
        })));
        // The red tees, further up each hole, with the club's red bears.
        (G3.SVEG_GROUND ? G3.SVEG_GROUND.plinths : []).forEach(function (t) {
            if (!t[6]) return;
            var ux = Math.cos(t[5]), uz = Math.sin(t[5]);
            [-1, 1].forEach(function (k) {
                h.dressing.push({ kind: 'teemarker', x: t[1] + uz * k * 0.36 + ux * 0.2, z: t[2] - ux * k * 0.36 + uz * 0.2,
                    yaw: Math.atan2(ux, uz), variant: 5, at: { x: t[1], z: t[2], ux: ux, uz: uz, teeSpan: 0.36 } });
            });
        });
        // Tallhed forest floor accents around pines along the active hole's
        // corridor (distant holes rely on the zero-cost world-space tallhed
        // turf shader so mobile GPUs stay fast).
        var P = G3.physics;
        var th = [], hx0 = s.tee.x, hz0 = s.tee.z, hdx = s.cup.x - hx0, hdz = s.cup.z - hz0;
        var hLen2 = hdx * hdx + hdz * hdz || 1;
        G.trees.forEach(function (t, ti) {
            if (!t.pine) return;
            var tx = t.x + t.w / 2, tz = t.z + t.d / 2;
            var u = Math.max(0, Math.min(1, ((tx - hx0) * hdx + (tz - hz0) * hdz) / hLen2));
            var dist = Math.hypot(tx - (hx0 + hdx * u), tz - (hz0 + hdz * u));
            if (dist > 34) return;
            if (dist > 18 && (ti & 1)) return;
            var nearTee = S.holes.some(function (q) {
                var dx = q.cup.x - q.tee.x, dz = q.cup.z - q.tee.z, n = Math.hypot(dx, dz) || 1;
                var rx = tx - q.tee.x, rz = tz - q.tee.z;
                if (rx * rx + rz * rz < 3.0 * 3.0) return true;
                var along = (rx * dx + rz * dz) / n, side = Math.abs(rx * dz - rz * dx) / n;
                return along > -6.0 && along < 2.2 && side < 2.4;
            });
            if (nearTee) return;
            var g = P && P.surfaceTop ? P.surfaceTop(h, tx, tz) : null;
            if (g && g.pad && g.pad.kind === 'rough') {
                th.push({ kind: 'tallhed', x: tx, z: tz, r: 2, seed: 8801 + ti * 13 });
            }
        });
        h.dressing = h.dressing.concat(th);
        return h;
    }

    /* ── Tyresö Golf: full 18-hole laser-baked estate (Front 9 + Back 9) ──

       Alec's Golf / Tyresö Golf (Bäverbäcksvägen 14, 500 m from Tyresö
       Centrum): an 18-hole par-65 parkland and woodland course along the
       Fnyskbäcken valley, played here as two separate 9-hole courses
       (Front 9: Holes 1–9 par 32; Back 9: Holes 10–18 par 33) sharing one
       true-frame laser-baked estate.

       Sources: stitched 2-tile Lantmäteriet Laserdata Nedladdning, skog
       (65700_6825_25 + 65725_6825_25, © Lantmäteriet, processed, CC BY 4.0)
       baked by golf3d/tools/bake-tyreso.mjs → golf3d/js/tyreso-ground.js;
       tees, greens, mown outlines, bunkers and water traced off
       Lantmäteriet's 2025 aerial (tools/traces/tyreso.json, v1.444.0);
       70 kV ÄL82 S2 power line © OpenStreetMap contributors; the card and
       its lengths from Caddee & Golf Pad. */
    var tyresoMemo = null;

    /* Tyresö's fences, off the aerials of 2019 and 2021 (their base and the
       shadows of their posts) and Niklas's own photos: the iron one along the
       path left of the old first tee, in two runs with a gap, the red rail
       fence across the path from it, and the iron one left of the third tee.
       Points are [E, N, stayed]; the club has since taken the first down. */
    function tyresoFences() {
        return [
            [2, [[684523.6, 6572453.2], [684510, 6572453.5, true], [684500, 6572452.5], [684489.5, 6572450]]],
            [2, [[684487.3, 6572449.4], [684476, 6572447.6], [684464.1, 6572445.6]]],
            [3, [[684528.6, 6572445.5], [684509.1, 6572448.2], [684493.6, 6572444.3], [684472.7, 6572438.2], [684460.9, 6572436.4]]],
            [2, [[683858.5, 6572282.2], [683876.5, 6572283.2]]]
        ].map(function (f) {
            var line = f[1].map(function (p) { return [(6572720 - p[1]) / 5.5, (684990 - p[0]) / 5.5, p[2]]; });
            var a = line[0], b = line[line.length - 1], w = Math.hypot(b[0] - a[0], b[1] - a[1]);
            return net((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { variant: f[0], line: line, w: w });
        });
    }

    // Whether a flat ring [x, z, …] holds a point.
    function inFlat(f, x, z) {
        var on = false;
        for (var k = 0, q = f.length - 2; k < f.length; q = k, k += 2) {
            if ((f[k + 1] > z) !== (f[q + 1] > z) && x < f[k] + (z - f[k + 1]) / (f[q + 1] - f[k + 1]) * (f[q] - f[k])) on = !on;
        }
        return on;
    }

    /* The reeds along a creek: rings over its water and `out` past it on both
       banks, cut in lengths so that a ring is quick to rule out. */
    function reedBelts(streams, out) {
        var rings = [];
        (streams || []).forEach(function (s) {
            var p = s.pts, n = p.length;
            for (var a = 0; a < n - 1; a += 3) {
                var left = [], right = [];
                for (var k = a; k <= Math.min(n - 1, a + 3); k++) {
                    var q = p[Math.max(0, k - 1)], r = p[Math.min(n - 1, k + 1)], dx = r[0] - q[0], dz = r[1] - q[1], L = Math.hypot(dx, dz) || 1;
                    left.push([p[k][0] - dz / L * out, p[k][1] + dx / L * out]);
                    right.unshift([p[k][0] + dz / L * out, p[k][1] - dx / L * out]);
                }
                rings.push([].concat.apply([], left.concat(right)));
            }
        });
        return rings;
    }

    function tyresoGround() {
        if (tyresoMemo) return tyresoMemo;
        var TG = G3.reliefGrid(G3.TYRESO_GROUND);
        var land = TG && TG.fine && TG.fine[0];
        // The grid is levelled for 2.4 units round each pin: the greens' own
        // shape and banks lie over it as patches (tools/bake-banks.py tyreso).
        var H = TG ? TG.holes : [];
        var x0 = TG ? TG.x0 : -20, z0 = TG ? TG.z0 : -20;
        var x1 = TG ? TG.x0 + (TG.nx - 1) * TG.d : 108;
        var z1 = TG ? TG.z0 + (TG.nz - 1) * TG.d : 258;
        var ground = [], tw = (x1 - x0) / 8, td = (z1 - z0) / 18;
        for (var tz = z0; tz < z1 - 1e-6; tz += td) {
            var dh = Math.min(td, z1 - tz);
            for (var tx = x0; tx < x1 - 1e-6; tx += tw) {
                var dw = Math.min(tw, x1 - tx);
                var p = pad(tx, tz, dw, dh, 0, rgh);
                var inPlay = tx + dw > 2 && tx < 88 && tz + dh > 0 && tz < 240;
                // The real ground round play (tools/bake-banks.py → `land`) is drawn finer than the rest.
                p.res = land && autoDetailIn(land, tx, tz, dw, dh) ? land.d * 1.4 : inPlay ? 1.25 : 2.4;
                if (TG) p.field = [{ grid: TG }];
                ground.push(p);
            }
        }

        // Real Fnyskbäcken stream reaches (split at bridges), Fnyskdiket ditch,
        // Tee 1 pond (dammen), and the C-shaped pond wrapping Hole 18 green.
        var tees = H.map(function (h) { return h.tee; });
        var lobes = creekLobes(ground, TG && TG.streams, tees, 7211);
        if (TG && TG.ponds) {
            TG.ponds.forEach(function (q, qi) {
                // A pond needs a basin below the rough, deeper than the
                // shallow drainage channels. Preserve the surveyed shoreline.
                lobes.push(mere(q[0], q[1], q[2], q[3], qi === 0 ? 0.75 : 0.85, 7283 + qi * 11));
            });
            // …and the one that bends, laid as discs along its middle.
            TG.pondLobes.forEach(function (q) {
                lobes.push(q.map(function (l) { return [l[0], l[1], l[2], 0.24]; }));
            });
        }
        var water = layLaserWater(ground, lobes, function (l) {
            return H.every(function (h) {
                return Math.hypot(l[0] - h.tee[0], l[1] - h.tee[1]) > l[2] + (l[1] > 215 ? 2.2 : 1.45) &&
                    Math.hypot(l[0] - h.green[0], l[1] - h.green[1]) > l[2] + Math.max(h.green[2], h.green[3]) + 0.35;
            });
        });

        // Smooth overlapping fairway discs at layer 0 over the laser grid.
        var fwyInlays = [];
        if (TG && TG.fairways) {
            TG.fairways.forEach(function (d) {
                var fp = inlay(ground, d[0], d[1], d[2], fwy);
                fp.res = 0.78;
                fp.fairwayPaint = true;
                fwyInlays.push(fp);
            });
        }
        var SH = TG && TG.shapes || { greens: [], bunkers: [] };
        H.forEach(function (h, i) { fwyInlays.push(greenCollar(ground, h.green, 0.78, mapped(SH.greens[i]))); });

        var keeps = [], inlays = fwyInlays.slice();
        var turfHost = ground.concat(fwyInlays);
        var holes = H.map(function (h, i) {
            var g = h.green;
            var cupDx = i % 3 === 0 ? 0.25 : i % 3 === 1 ? -0.25 : 0.1;
            var cupDz = i % 2 === 0 ? -0.2 : 0.2;
            var cup = { x: g[0] + cupDx, z: g[1] + cupDz };
            var tee = { x: h.tee[0], z: h.tee[1] };
            keeps.push(keep(tee.x, tee.z, TEE_FLAT), keep(cup.x, cup.z, CUP_FLAT));
            var gp = inlay(ground, g[0], g[1], g[2], grn, g[3]);
            if (SH.greens[i]) cutTo(gp, mapped(SH.greens[i]));
            gp.res = 0.15;
            gp.sculpted = true;
            gp.layer = 1;
            gp.grown = true;
            inlays.push(gp);
            // Level at the cup, easing out as far as the green reaches there.
            var ease = 1.1;
            while (ease > 0.75 && !greenRound(gp, cup, ease)) ease -= 0.05;
            var teeR = 1.22;
            var tp = inlay(ground, tee.x, tee.z, teeR, fwy);
            if (h.teeBox) teeCut(tp, h.teeBox[0], h.teeBox[1], Math.atan2(g[1] - tee.z, g[0] - tee.x));
            else teeFrom(tp, teeR * 0.95, tee, g);
            tp.teeGrass = true;
            tp.layer = 1;
            inlays.push(tp);
            // Leave room for the dome inside the innermost edge of the
            // wavy cut. The offset is three parts sideways to one forward.
            // The narrow strip by the fence on 1 still keeps its markers clear of the ball.
            var teeSpan = Math.max(0.36, (tp.rIn - 0.09) * 3 / Math.sqrt(10));
            return { n: h.n, name: 'Tyresö ' + h.n, par: h.par, tee: tee, teeSpan: teeSpan,
                cup: cup, green: g, blurb: h.blurb, ease: ease };
        });

        // All the traced bunkers at layer 1.
        if (TG && TG.bunkers) {
            TG.bunkers.forEach(function (b, i) {
                laserSand(ground, inlays, b, holes[b[0] - 1].tee, mapped(SH.bunkers[i]));
            });
        }

        var all = ground.concat(inlays);
        // An inlay takes its field from one tile, and may lie across two.
        if (TG && TG.fine) all.forEach(function (p) { if (p.field) p.field = autoField(TG, null, p); });
        // Refine host ground locally around every tee box for crisp seating.
        ground.forEach(function (p) {
            holes.forEach(function (h) {
                var qx = h.tee.x, qz = h.tee.z, r = 2.2;
                if (qx + r > p.x && qx - r < p.x + p.w && qz + r > p.z && qz - r < p.z + p.d) {
                    (p.refine || (p.refine = [])).push({ x0: qx - r, x1: qx + r, z0: qz - r, z1: qz + r, res: 0.45 });
                }
            });
        });

        // And round every bunker: a mesh coarser than the hollow leaves a gap
        // between the turf and the sand, and the land underneath shows in it.
        inlays.forEach(function (b) {
            if (b.kind !== snd) return;
            var m = 0.7, x0 = b.x - m, x1 = b.x + b.w + m, z0 = b.z - m, z1 = b.z + b.d + m;
            ground.concat(fwyInlays).forEach(function (p) {
                if (x1 < p.x || x0 > p.x + p.w || z1 < p.z || z0 > p.z + p.d) return;
                (p.refine || (p.refine = [])).push({ x0: x0, x1: x1, z0: z0, z1: z1, res: 0.35 });
            });
        });

        // Real-scan parkland & woodland trees + granite boulders near Hole 5.
        var trees = [];
        if (TG && TG.trees) {
            var trnd = seeded(7241);
            TG.trees.concat(TG.pines || []).forEach(function (t) {
                var opt = t[3] === 1
                    ? { birch: true, still: true, h: t[2], t: 0.28 + trnd() * 0.12 }
                    : t[3] === 0
                        ? { pine: true, still: true, h: t[2], t: 0.30 + trnd() * 0.14 }
                        : { spruce: true, still: true, h: t[2], t: 0.32 + trnd() * 0.12 };
                // A planted spruce wood has its own trees below.
                if (TG.spruceRings.some(function (r) { return inFlat(r, t[0], t[1]); })) return;
                if (TG.rounds.some(function (r) { return Math.hypot(r[0] - t[0], r[1] - t[1]) < 0.9; })) return;
                trees.push(tree(t[0], t[1], opt));
            });
            // None stands in the brook along the wood on the second.
            var brooks = TG.streams.filter(function (s) { return s.thin; }).map(function (s) { return [s.thin * 1.6, 0, [].concat.apply([], s.pts)]; });
            trees = trees.filter(function (t) { return !onTrack(brooks, t.x + t.w / 2, t.z + t.d / 2, 0); });
            var stems = trees.slice();
            TG.spruces.forEach(function (t) {
                if (!stems.some(function (q) { return Math.hypot(q.x + q.w / 2 - t[0], q.z + q.d / 2 - t[1]) < 0.4; })) trees.push(tree(t[0], t[1], { spruce: true, still: true, h: t[2], t: 0.26 }));
            });
            // The round-crowned trees by 11 and 18, about 8 m across and tall.
            TG.rounds.forEach(function (r) {
                trees.push(tree(r[0], r[1], { oak: true, still: true, crown: 1.35, h: 1.45, t: 0.26 }));
            });
        }
        // Granite boulder outcrops left of Hole 5 and along northern rocky ridge.
        trees = trees.concat([
            crag(20.9, 193.5, { s: 1.25, h: 0.65 }), crag(20.3, 191.8, { s: 0.95, h: 0.52 }),
            crag(21.9, 189.2, { s: 1.05, h: 0.55 }), crag(6.8, 156.5, { s: 1.5, h: 0.85 }),
            crag(5.5, 149.0, { s: 1.4, h: 0.78 }), crag(6.2, 128.0, { s: 1.6, h: 0.90 })
        ]);

        // A scanned crown over a boulder gives way to it.
        var crags = trees.filter(function (w) { return w.kind === 'rock'; });
        trees = trees.filter(function (w) {
            return w.kind === 'rock' || !crags.some(function (c) {
                return w.x < c.x + c.w && w.x + w.w > c.x && w.z < c.z + c.d && w.z + w.d > c.z;
            });
        });

        // Static estate decor: fences, wooden footbridges, 70 kV power pylons.
        // The houses, paths and cars are `TG.scenery` (scenery.js).
        var estateDecor = TG ? tyresoFences() : [];
        if (TG && TG.bridges) {
            TG.bridges.forEach(function (br) {
                estateDecor.push(decor('footbridge', br[0], br[1], { yaw: br[2], variant: 1 }));
            });
        }
        if (TG && TG.pylons) {
            var tyPoles = powerLine(TG.pylons, 1, 1);
            estateDecor = estateDecor.concat(tyPoles);
            trees = clearPoles(trees, tyPoles);
        }
        if (TG && TG.scenery) trees = trees.filter(function (t) {
            var x = t.x + t.w / 2, z = t.z + t.d / 2;
            return !onTrack(TG.scenery.paths, x, z, 0.05) &&
                !TG.scenery.houses.some(function (q) { return Math.hypot(q[0] - x, q[1] - z) < q[2] * 0.5 + 0.2; });
        });

        trees = clearLaserGreens(trees, inlays);
        seatLaserTurf(ground, all, holes);
        laserBanks(all, water);
        levelLaserWater(ground, water, lobes);
        var padRows = laserCells(all, 0.01);
        lips({ pads: all, water: water, padRows: padRows, estate: { keeps: keeps, real: true } });

        tyresoMemo = {
            holes: holes, pads: all, water: water, trees: trees, keeps: keeps,
            fence: TG ? TG.fence : [], decor: estateDecor,
            padRows: padRows, treeRows: laserCells(trees, 1), horizon: TG && TG.horizon, exag: TG && TG.exag,
            // `blocks`: no bushes at the trunks, which are most of what scenery costs.
            scenery: TG && TG.scenery ? Object.assign({}, TG.scenery, { x0: x0, z0: z0, w: x1 - x0, d: z1 - z0,
                rails: [], fields: [], ponds: [], blocks: [], trees: trees,
                tees: holes.map(function (h) { return { x: h.tee.x, z: h.tee.z, r: 0.9 }; }), belts: true, sedge: (TG.scenery.sedge || []).concat(reedBelts(TG.streams.filter(function (s) { return !s.thin; }), 1.35)) }) : null
        };
        return tyresoMemo;
    }

    function tyresoHole(i) {
        var G = tyresoGround(), H = G.holes, s = H[i];
        var h = build({
            name: s.name, par: s.par, long: true, shaped: true, open: true,
            calm: true,
            estate: {
                keeps: G.keeps,
                greenCount: H.length,
                noRakes: true,
                course: i < 9 ? 'tyreso' : 'tyreso-back',
                real: true, overdrawGain: 0.2,
                noStakes: true,
                noCreek: true,
                teeBox: 0, teeSpan: s.teeSpan
            },
            blurb: s.blurb,
            pads: G.pads, water: G.water, extra: G.trees, padRows: G.padRows,
            fence: G.fence,
            tee: { x: s.tee.x, z: s.tee.z }, cup: { x: s.cup.x, z: s.cup.z },
            decor: H.filter(function (q, j) { return j !== i; }).map(function (q) {
                return pin(q.cup.x, q.cup.z, { variant: H.indexOf(q), long: true, blue: true, scale: C.REAL_PIN_M / (1.08 * C.LONG_M) });
            }).concat(G.decor)
        });
        // Dogleg aim lines: Hole 11 aims cleanly down fairway past C-shaped pond.
        // 7, 14 and 16 start on their fairway, not over the creek or the rough beside it.
        var looks = { 6: { x: 42.2, z: 175.7 }, 10: { x: 24.5, z: 103.5 }, 13: { x: 11.1, z: 120.4 }, 15: { x: 25.6, z: 35 } };
        if (looks[i]) h.aim = looks[i];
        if (G.scenery) h.scenery = G.scenery;
        // The adders in the rough between 11's fairway and the trees along 12 (snakes.js).
        if (i === 10) h.snakes = [[23.2, 107.6], [22.9, 103.2], [21.8, 99.9], [21.9, 97.6], [19.8, 94.6], [19.1, 91.2]];
        landOf(h, G);
        h.treeRows = G.treeRows;
        h.dressing = (h.dressing || []).concat([].concat.apply([], H.map(function (q, j) {
            if (j === i) return [];
            var dx = q.cup.x - q.tee.x, dz = q.cup.z - q.tee.z, n = Math.hypot(dx, dz) || 1;
            var ux = dx / n, uz = dz / n;
            return [-1, 1].map(function (k) {
                return { kind: 'teemarker', x: q.tee.x + (uz * k + ux / 3) * q.teeSpan,
                    z: q.tee.z + (-ux * k + uz / 3) * q.teeSpan,
                    yaw: 0, variant: 0, at: { x: q.tee.x, z: q.tee.z, ux: ux, uz: uz, teeSpan: q.teeSpan } };
            });
        })));
        return h;
    }

    /* ── Clubs from the course pipeline (quality 1) ──────────────────────

       A club baked by tools/auto-course.mjs (REAL-COURSES.md → "8. The
       course pipeline") is one data file, js/club-<id>.js, that calls
       G3.addAutoClub with the club, its courses and its ground. The ground
       is tyreso-ground.js's format, and this is tyresoGround with only what
       the data says: a laser height field, mapped fairways, greens, tees,
       bunkers and water, and the trees the scan found. Nothing in here is
       one club's, so a new club is new data and no new code. */
    var autoMemo = {};
    // Is any of a tile's ground carried by the detail grid?
    function autoDetailIn(DG, x, z, w, d) {
        var i0 = Math.max(0, Math.floor((x - DG.x0) / DG.d)), i1 = Math.min(DG.nx - 1, Math.ceil((x + w - DG.x0) / DG.d));
        var k0 = Math.max(0, Math.floor((z - DG.z0) / DG.d)), k1 = Math.min(DG.nz - 1, Math.ceil((z + d - DG.z0) / DG.d));
        for (var k = k0; k <= k1; k++) for (var i = i0; i <= i1; i++) if (DG.h[k * DG.nx + i]) return true;
        return false;
    }
    /* Trees that stand open to the sea wind lean from it, the loneliest most
       (`wind` in bake-scenery.mjs: the way it blows, x and z, and how far over
       it lays a lone tree, in radians). One in a wood has its neighbours' lee. */
    function bendTrees(trees, all, wind) {
        if (wind) trees.forEach(function (t) {
            if (t.spruce || t.pine) return;
            var x = t.x + t.w / 2, z = t.z + t.d / 2, near = 0;
            all.forEach(function (q) { if (Math.hypot(q[0] - x, q[1] - z) < 3.5) near++; });
            if (near > 5) return;
            var one = Math.abs(Math.sin(x * 12.9 + z * 78.2)), turn = (one - 0.5) * 0.5;
            t.bent = [wind[0] * Math.cos(turn) - wind[1] * Math.sin(turn), wind[0] * Math.sin(turn) + wind[1] * Math.cos(turn),
                wind[2] * (1 - near * 0.1) * (0.55 + 0.45 * one)];
        });
    }
    // The course's grid, its detail, and the banks its tees and greens stand on (tools/bake-banks.py).
    function autoField(TG, DG, p) {
        return (DG ? [{ grid: TG }, { grid: DG }] : [{ grid: TG }]).concat(finePatches(TG, p));
    }
    /* What grows at each imported club: the share of pine, of birch and (where
       there is a third) of spruce, the rest broadleaf. The laser knows where a tree is and how tall, never what
       it is, so the bake's own guess (t[3]) was the same dice for every club.
       Falsterbo is an open links, Halmstad Norra stands in tall pines, Båstad
       Gamla is parkland and Sönnertorp open farmland. */
    var CLUB_TREES = {
        falsterbo: [0.04, 0.10], halmstad: [0.82, 0.12], bastad: [0.05, 0.17],
        appelgarden: [0.06, 0.22], sonnertorp: [0.12, 0.42],
        landeryd: [0.42, 0.16], 'landeryd-classic': [0.42, 0.16],
        linkoping: [0.5, 0.12], vesterby: [0.2, 0.2], vreta: [0.4, 0.2],
        vardsberg: [0.25, 0.25], omberg: [0.15, 0.2], ada: [0.62, 0.14], umea: [0.48, 0.12, 0.35],
        loftahammar: [0.66, 0.12], atvidaberg: [0.14, 0.12],
        vidbynas: [0.5, 0.18], 'vidbynas-north': [0.68, 0.14],
        mariestad: [0.42, 0.34], drottningholm: [0.4, 0.12], knistad: [0.15, 0.25]
    };
    // `kinds`: the bake has each tree's own, off a leafless photo (tools/trace-kit/kinds.py).
    // The shares above are for a club without.
    function clubTree(id, t, kinds) {
        var mix = CLUB_TREES[id];
        if (!mix || kinds) return t[3];
        var u = Math.sin(t[0] * 12.9898 + t[1] * 78.233) * 43758.5453;
        u -= Math.floor(u);
        return u < mix[0] ? 0 : u < mix[0] + mix[1] ? 1 : u < mix[0] + mix[1] + (mix[2] || 0) ? 3 : 2;
    }
    // Within `m` of one of a club's paths ([width, kind, [x, z, …]]): no tree
    // stands on one (tools/bake-scenery.mjs).
    function onTrack(paths, x, z, m) {
        return paths.some(function (p) {
            var l = p[2], hw = p[0] / 2 + m;
            for (var k = 0; k + 3 < l.length; k += 2) {
                var dx = l[k + 2] - l[k], dz = l[k + 3] - l[k + 1], t = ((x - l[k]) * dx + (z - l[k + 1]) * dz) / (dx * dx + dz * dz || 1e-6);
                t = Math.max(0, Math.min(1, t));
                if (Math.hypot(l[k] + dx * t - x, l[k + 1] + dz * t - z) < hw) return true;
            }
            return false;
        });
    }
    G3.onTrack = onTrack;
    // A lake that runs off the ground to the west, or the south: where its
    // shore is, about, and how high it stands (scenery.js, render-land.js).
    function lakeOf(water, x1, z0) {
        var l = water.filter(function (w) { return w.lake; });
        // The sea on more than one side (`sea` in the recipe): its tiles, and all round past the ground.
        if (l.length && l[0].lake === 'sea') return { sea: true, y: l[0].y, tiles: l, z0: z0,
            x1: Math.max.apply(null, l.map(function (w) { return w.x + w.w; })), z1: Math.max.apply(null, l.map(function (w) { return w.z + w.d; })) };
        if (l.length && l[0].lake === 'south') {
            return { south: true, z: z0 + 10, z1: Math.max.apply(null, l.map(function (w) { return w.z + w.d; })), y: l[0].y };
        }
        return l.length ? { x: x1 - 10, x0: Math.min.apply(null, l.map(function (w) { return w.x; })), y: l[0].y } : null;
    }
    // How far past the start of its open side a place is, less than nothing on land.
    // The sea goes on straight out from the tile at the ground's edge.
    G3.lakeOff = function (lake, x, z) {
        if (lake.sea) {
            var ex = Math.max(0.01, Math.min(lake.x1 - 0.01, x)), ez = Math.max(lake.z0 + 0.01, Math.min(lake.z1 - 0.01, z));
            return lake.tiles.some(function (w) { return ex >= w.x && ex <= w.x + w.w && ez >= w.z && ez <= w.z + w.d; }) ? 99 : -99;
        }
        return lake.south ? lake.z - z : x - lake.x;
    };
    /* An imported green without a shape of its own (raw.shaped): a low crown with the pin
       on it, and the way the real green falls (raw.falls, tools/bake-falls.py).
       The fall is two tables, one sunk on the low side of the pin and one
       standing on the high side, each just reaching past it: both are level
       at the cup, so the last metre stays flat, and their flanks add up to a
       slope that crosses the whole green. Without it the crown alone fell
       away from the pin the same all round, and no putt on it broke.
       MORE times the real fall: 1.6 at first, until a friend of the
       owner's found the putts hard ("slightly easier again"), and life's own
       since. LEAST and MOST are per cent after that; a green flatter than LEAST reads flat. */
    var FALL = { OUT: 0.9, R: 1.6, MORE: 1, LEAST: 1.5, MOST: 5, CROWN: 0.09 };
    function greenFall(cup, f, i) {
        var s = f ? Math.sqrt(f[0] * f[0] + f[1] * f[1]) : 0;
        if (!s) return [terrace(cup.x, cup.z, REAL_CUP_FLAT, 2.75, 0.15 + (i % 3) * 0.018)];
        var ux = f[0] / s * FALL.OUT, uz = f[1] / s * FALL.OUT, R = FALL.OUT + REAL_CUP_FLAT + 0.01;
        // A flank is steepest halfway down, at a·π/2r.
        var a = Math.max(FALL.LEAST, Math.min(FALL.MOST, s * FALL.MORE)) / 100 * 2 * FALL.R / Math.PI;
        return [
            terrace(cup.x, cup.z, REAL_CUP_FLAT, 2.75, FALL.CROWN),
            terrace(cup.x + ux, cup.z + uz, R, FALL.R, a),
            terrace(cup.x - ux, cup.z - uz, R, FALL.R, -a)
        ];
    }
    /* Ponds whose boxes overlap come out of the bake as one, at the level of the
       lowest bank any of them has: Falsterbo 2's lay 1.2 m down in a pit with the
       marsh's channels, where the laser has it 20 to 50 cm under the grass. One
       whose own box holds no other's water is laid by itself, at its own bank. */
    function pondsApart(TG, ground) {
        var out = [];
        (TG.ponds || []).forEach(function (q, qi) {
            var part = q.map(function () { return -1; }), parts = [], i, j, stack, own;
            for (i = 0; i < q.length; i++) {
                if (part[i] >= 0) continue;
                own = []; stack = [i]; part[i] = parts.length;
                while (stack.length) {
                    var a = q[stack.pop()];
                    own.push(a);
                    for (j = 0; j < q.length; j++) if (part[j] < 0 && Math.hypot(a[0] - q[j][0], a[1] - q[j][1]) < a[2] + q[j][2] + 0.1) { part[j] = parts.length; stack.push(j); }
                }
                parts.push(own);
            }
            var left = [];
            if (TG.cutBanks && qi < TG.pondY.length && parts.length > 1) parts.forEach(function (own, n) {
                var x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, low = Infinity, k;
                own.forEach(function (l) {
                    x0 = Math.min(x0, l[0] - l[2]); x1 = Math.max(x1, l[0] + l[2]);
                    z0 = Math.min(z0, l[1] - l[2]); z1 = Math.max(z1, l[1] + l[2]);
                });
                var alone = !q.some(function (l, m) { return part[m] !== n && l[0] + l[2] > x0 && l[0] - l[2] < x1 && l[1] + l[2] > z0 && l[1] - l[2] < z1; });
                if (alone) {
                    // Its bank: the rims that are its outline, and the edge of its box.
                    own.forEach(function (l) {
                        for (k = 0; k < 16; k++) {
                            var x = l[0] + Math.cos(k * 0.3927) * (l[2] + 0.04), z = l[1] + Math.sin(k * 0.3927) * (l[2] + 0.04);
                            if (!own.some(function (o) { return Math.hypot(x - o[0], z - o[1]) < o[2]; })) low = Math.min(low, scanY(ground, x, z));
                        }
                    });
                    for (k = 0; k <= 20; k++) low = Math.min(low, scanY(ground, x0 + (x1 - x0) * k / 20, z0), scanY(ground, x0 + (x1 - x0) * k / 20, z1), scanY(ground, x0, z0 + (z1 - z0) * k / 20), scanY(ground, x1, z0 + (z1 - z0) * k / 20));
                }
                if (low < Infinity && low > TG.pondY[qi] + 0.04) { own.of = qi; own.own = low; out.push(own); }
                else left = left.concat(own);
            });
            else left = q;
            if (left.length) { left = left.slice(); left.of = qi; out.push(left); }
        });
        return out;
    }
    function autoGround(id) {
        if (autoMemo[id]) return autoMemo[id];
        var TG = G3.reliefGrid(G3.AUTO_GROUNDS[id]), H = TG.holes;
        var DG = TG.detail ? G3.reliefGrid(TG.detail) : null;
        // Mapped outlines, cm, and the other tees (auto-course.mjs → shapes).
        var SH = TG.shapes || { greens: [], bunkers: [], teeYaw: [], tees: [] };
        var x0 = TG.x0, z0 = TG.z0, x1 = x0 + (TG.nx - 1) * TG.d, z1 = z0 + (TG.nz - 1) * TG.d;
        // Where the holes are, give or take a wild drive: finer ground there.
        var px0 = Infinity, px1 = -Infinity, pz0 = Infinity, pz1 = -Infinity;
        H.forEach(function (h) {
            [h.tee, h.green].forEach(function (q) {
                px0 = Math.min(px0, q[0]); px1 = Math.max(px1, q[0]);
                pz0 = Math.min(pz0, q[1]); pz1 = Math.max(pz1, q[1]);
            });
        });
        var ground = [], tw = (x1 - x0) / Math.ceil((x1 - x0) / 14), td = (z1 - z0) / Math.ceil((z1 - z0) / 14);
        for (var tz = z0; tz < z1 - 1e-6; tz += td) {
            var dh = Math.min(td, z1 - tz);
            for (var tx = x0; tx < x1 - 1e-6; tx += tw) {
                var dw = Math.min(tw, x1 - tx);
                var p = pad(tx, tz, dw, dh, 0, rgh);
                var inPlay = tx + dw > px0 - 8 && tx < px1 + 8 && tz + dh > pz0 - 8 && tz < pz1 + 8;
                // Where the bake left detail (near fairways, greens and tees,
                // auto-course.mjs, v1.430.0) the tile is drawn at its spacing.
                var fine = DG && autoDetailIn(DG, tx, tz, dw, dh);
                p.res = fine ? DG.d : inPlay ? 1.25 : 2.4;
                p.field = autoField(TG, DG, p);
                ground.push(p);
            }
        }

        // Water: streams as burns in short reaches (each finds its own
        // level down a slope), ponds as the lobes packed into their outline.
        var lobes = creekLobes(ground, TG.streams, H.map(function (h) { return h.tee; }), 7411);
        // A marsh by the sea has a kilometre of channels: coarser, or its ground costs three courses' worth.
        var shoreRes = TG.sea ? 0.32 : 0.25;
        pondsApart(TG, ground).forEach(function (q) {
            var qi = q.of;
            // A cut bank (`cutBanks`): the bake levelled its water and raised the banks to hold it.
            var cut = !!TG.cutBanks && qi < TG.pondY.length;
            /* How far under its bank it lies: a hand's breadth or two (the laser
               has 20 to 50 cm at the edge of nearly every pond). Until v1.640.0
               it was half a metre straight down, a black wall round the water.
               `pondDrop` in the recipe is a club's own (Sönnertorp 10). */
            var drop = (TG.scenery && TG.scenery.pondDrop) || 0.045;
            /* Only what lies on the course's own ground: a pond that runs off
               it is closed there. The rest was a bare blue oblong out on the
               land round the course (Landeryd 11, Landeryd Classic 14). */
            var lb = q.filter(function (l) {
                return l[0] - l[2] > 0.4 && l[1] - l[2] > 0.4 && l[0] + l[2] < x1 - 0.4 && l[1] + l[2] < z1 - 0.4;
            }).map(function (l) { return [l[0], l[1], l[2], 0.22]; });
            if (!lb.length) return;
            lb.cut = cut;
            lb.drop = drop;
            // Its level is the bake's, which raised the banks to hold it. One
            // out at the ground's edge has none and lies as it always did.
            if (cut) lb.full = q.own !== undefined ? q.own : TG.pondY[qi] * TG.exag / G3.AUTO_GROUNDS[id].exag;
            // Its line is where two slopes meet: drawn at the ground's usual
            // spacing it came out as saw teeth.
            if (lb.cut) ground.forEach(function (p) {
                if (lb.some(function (l) { return l[0] + l[2] > p.x && l[0] - l[2] < p.x + p.w && l[1] + l[2] > p.z && l[1] - l[2] < p.z + p.d; })) p.res = Math.min(p.res, shoreRes);
            });
            lobes.push(lb);
        });
        // To the green's own edge on that side: a creek can run close along the
        // flank of a long one, and was filled in there (Vidbynäs North 12). A pond
        // keeps to the green's longest reach: its bank is steeper.
        function offGreen(dx, dz, g) {
            var d = Math.hypot(dx, dz) || 1e-6;
            return d - 1 / Math.hypot(dx / d / g[2], dz / d / g[3]);
        }
        var water = layLaserWater(ground, lobes, function (l, i, lb) {
            return H.every(function (h) {
                return Math.hypot(l[0] - h.tee[0], l[1] - h.tee[1]) > l[2] + 1.45 &&
                    (lb.line ? offGreen(l[0] - h.green[0], l[1] - h.green[1], h.green) > l[2] + 0.4 :
                        Math.hypot(l[0] - h.green[0], l[1] - h.green[1]) > l[2] + Math.max(h.green[2], h.green[3]) + 0.6);
            });
        });

        // A river's bed is baked into the ground, so its water is laid level in
        // tiles over it and nothing is carved.
        (TG.rivers || []).forEach(function (q) {
            var y = q.y * TG.exag / G3.AUTO_GROUNDS[id].exag - 0.04;   // the ground's own relief scale
            q.tiles.forEach(function (t) {
                var w = rect(t[0], t[1], q.d, q.d, y);
                w.dip = true; w.river = true;
                if (q.lake) w.lake = q.lake;     // one sheet to the horizon (scenery.js)
                water.push(w);
            });
        });

        // The sea past the beaches, laid the same way: [x, z, width, depth].
        if (TG.sea) TG.sea.tiles.forEach(function (t) {
            // The last row and column stop a cell short of the ground's edge: carry them to it.
            var tw = t[0] + t[2] > x1 - TG.d ? x1 - t[0] : t[2], td = t[1] + t[3] > z1 - TG.d ? z1 - t[1] : t[3];
            var w = rect(t[0], t[1], tw, td, TG.sea.y * TG.exag / G3.AUTO_GROUNDS[id].exag);
            w.dip = true; w.river = true; w.lake = 'sea';
            water.push(w);
            // Ground that is all sea bed is level and out of sight.
            ground.forEach(function (p) {
                p.sea = (p.sea || 0) + Math.max(0, Math.min(p.x + p.w, w.x + w.w) - Math.max(p.x, w.x)) * Math.max(0, Math.min(p.z + p.d, w.z + w.d) - Math.max(p.z, w.z));
                if (p.sea > p.w * p.d * 0.999) p.res = 7;
            });
        });

        var fwyInlays = (TG.fairways || []).map(function (d) {
            var fp = inlay(ground, d[0], d[1], d[2], fwy);
            fp.res = DG ? DG.d : 0.78;
            fp.fairwayPaint = true;
            return fp;
        }).concat(H.map(function (h, i) { return greenCollar(ground, h.green, DG ? DG.d : 0.78, mapped(SH.greens[i])); }));
        var stoneTees = (TG.scenery && TG.scenery.stoneTees) || [], STONE_TEE = 0.16;   // 0.9 m
        /* Each tee as [half width, half length, bearing]: as mapped where the
           bake says (`teeBox`), or 8 by 13 m. Two tees side by side share the
           ground: a rectangle's corner reaches further than the circle the
           bake left room for. */
        var teeBoxes = H.map(function (h, i) {
            var room = Math.max(0.6, H.reduce(function (m, o) { return o === h ? m : Math.min(m, Math.hypot(o.tee[0] - h.tee[0], o.tee[1] - h.tee[1]) / 2.25); }, h.teeR || 1.1));
            var box = SH.teeBox && SH.teeBox[i], yaw = SH.teeYaw[i];
            return [box ? Math.min(box[0], room) : room * 0.7, box ? Math.min(box[1], room * 1.12) : room * 1.12,
                yaw === null || yaw === undefined ? Math.atan2(h.green[1] - h.tee[1], h.green[0] - h.tee[0]) : yaw];
        });
        // From here on the ground is asked for its slopes, so it has its banks (bake-banks.py).
        if (TG.fine) ground.forEach(function (p) { if (p.field) p.field = autoField(TG, DG, p); });
        // The mown strip round a tee, which softens its edge as a green's collar does.
        H.forEach(function (h, i) {
            if (stoneTees.indexOf(h.n) >= 0) return;
            var ap = teeCut(inlay(ground, h.tee[0], h.tee[1], 1, fwy), teeBoxes[i][0] + TEE_APRON, teeBoxes[i][1] + TEE_APRON, teeBoxes[i][2]);
            // It stops at the top of a bank too steep to mow (Umeå 7, by its ditch).
            cutTo(ap, teeCut(inlay(ground, h.tee[0], h.tee[1], 1, fwy), teeBoxes[i][0], teeBoxes[i][1], teeBoxes[i][2]).wave.shape.map(function (r, k, tee) {
                var most = ap.wave.shape[k], a = k / tee.length * Math.PI * 2, d, x, z, p;
                for (d = r; d <= most + 0.15; d += 0.05) {
                    x = h.tee[0] + Math.cos(a) * d; z = h.tee[1] + Math.sin(a) * d;
                    p = ground.find(function (q) { return G3.physics.padContains(q, x, z); });
                    if (!p || G3.physics.slopeAt(p, x, z) > C.REAL_HOLD.fairway * 0.7) return Math.max(r, d - 0.2);
                }
                return most;
            }));
            ap.res = DG ? DG.d : 0.78;
            ap.fairwayPaint = true;
            fwyInlays.push(ap);
        });
        var keeps = [], shaped = [], inlays = fwyInlays.slice(), turfHost = ground.concat(fwyInlays);
        var holes = H.map(function (h, i) {
            var g = h.green;
            var cup = { x: g[0] + (i % 3 === 0 ? 0.25 : i % 3 === 1 ? -0.25 : 0.1), z: g[1] + (i % 2 === 0 ? -0.2 : 0.2) };
            var tee = { x: h.tee[0], z: h.tee[1] };
            keeps.push(keep(tee.x, tee.z, TEE_FLAT), keep(cup.x, cup.z, CUP_FLAT));
            // The imported courses have a sculpted crown over a level grid.
            var gp = inlay(ground, g[0], g[1], g[2], grn, g[3]);
            if (SH.greens[i]) cutTo(gp, mapped(SH.greens[i]));
            // Its own shape off the height model (tools/bake-banks.py), or a made-up one.
            if (TG.shaped && TG.shaped.indexOf(h.n) >= 0) {
                gp.res = 0.32;
                gp.sculpted = true;
                // Level at the cup, easing out as far as the green reaches there.
                var reach = 1.1;
                while (reach > 0.75 && !greenRound(gp, cup, reach)) reach -= 0.05;
                shaped.push({ cup: cup, ease: reach });
            } else sculptGreen(turfHost, gp, greenFall(cup, TG.falls && TG.falls[i], i));
            gp.layer = 1;
            gp.grown = true;
            inlays.push(gp);
            var tp = inlay(ground, tee.x, tee.z, h.teeR || 1.1, fwy);
            if (stoneTees.indexOf(h.n) < 0) teeCut(tp, teeBoxes[i][0], teeBoxes[i][1], teeBoxes[i][2]);
            // A tee walled with fieldstone stands a step up (scenery.js, teeWall).
            if (stoneTees.indexOf(h.n) >= 0) sculptGreen(turfHost, tp, [terrace(tee.x, tee.z, (h.teeR || 1.1) + 0.04, 0.3, STONE_TEE)]);
            tp.teeGrass = true;
            tp.layer = 1;
            inlays.push(tp);
            var look = TG.aims && TG.aims[i];      // where a drive should go (auto-course.mjs → aims)
            return { n: h.n, name: TG.name + ' ' + h.n, par: h.par, tee: tee, aim: look ? { x: look[0], z: look[1] } : null, teeSpan: (tp.rIn - 0.09) * 3 / Math.sqrt(10),
                cup: cup, green: g, blurb: h.blurb };
        });
        // The club's other tees: [x, z, half width, half length, bearing].
        SH.tees.forEach(function (t) {
            var tp = teeCut(inlay(ground, t[0], t[1], 1, fwy), t[2], t[3], t[4]);
            if (inlays.some(function (p) { return p.layer && Math.hypot(p.x + p.w / 2 - t[0], p.z + p.d / 2 - t[1]) < p.r + tp.r + 0.1; })) return;
            if (lobes.some(function (lb) { return lb.some(function (l) { return Math.hypot(l[0] - t[0], l[1] - t[1]) < l[2] + tp.r + 0.2; }); })) return;
            tp.teeGrass = true;
            tp.layer = 1;
            inlays.push(tp);
        });
        (TG.bunkers || []).forEach(function (b, i) { laserSand(ground, inlays, b, holes[b[0] - 1].tee, mapped(SH.bunkers[i])); });

        var all = ground.concat(inlays);
        // An inlay takes its field from one tile, and may lie across two.
        if (TG.fine) all.forEach(function (p) { if (p.field) p.field = autoField(TG, DG, p); });
        ground.forEach(function (p) {
            // Each tee's bank is drawn finer than the ground round it. The outer
            // metres of a patch only ease into the course's grid, and one that
            // lifts nothing by more than a foot shows no edge to draw.
            // Nor does the layer that lies over all of play, at the detail grid's own spacing.
            var m = 1.1, drawn = finePatches(TG, p).map(function (t) { return t.grid; }).filter(function (g) {
                return (!DG || g.d < DG.d * 0.9) && g.h.some(function (y) { return Math.abs(y) * C.LONG_M > 0.3; });
            }).map(function (g) {
                return { x0: g.x0 + m, x1: g.x0 + (g.nx - 1) * g.d - m, z0: g.z0 + m, z1: g.z0 + (g.nz - 1) * g.d - m, res: 0.36 };
            });
            drawn.forEach(function (q) { (p.refine || (p.refine = [])).push(q); });
            holes.forEach(function (h) {
                var qx = h.tee.x, qz = h.tee.z, r = 2.2;
                if (drawn.some(function (q) { return qx > q.x0 && qx < q.x1 && qz > q.z0 && qz < q.z1; })) return;
                if (qx + r > p.x && qx - r < p.x + p.w && qz + r > p.z && qz - r < p.z + p.d) {
                    (p.refine || (p.refine = [])).push({ x0: qx - r, x1: qx + r, z0: qz - r, z1: qz + r, res: 0.45 });
                }
            });
        });
        var trnd = seeded(7243);
        // The landmark ones, which the photos show (bake-scenery.mjs → `oaks`).
        var oaks = (TG.scenery && TG.scenery.oaks) || [];
        // An old spruce with room round it is half as wide as it is tall (`conifers` in the recipe).
        var broad = TG.scenery && TG.scenery.spruceBelt;
        var trees = (TG.trees || []).map(function (t) {
            var kind = clubTree(id, t, TG.kinds);
            var oak = oaks.filter(function (o) { return Math.hypot(o[0] - t[0], o[1] - t[1]) < 0.9; })[0];
            // One with its crown measured is about as tall as it is wide.
            if (oak) return tree(t[0], t[1], { oak: true, still: true, crown: oak[2], h: Math.max(t[2] * 1.05, (oak[2] || 0) * 0.95), t: 0.42 });
            return tree(t[0], t[1], kind === 1 ? { birch: true, still: true, h: t[2], t: 0.28 + trnd() * 0.12 }
                : kind === 0 ? { pine: true, still: true, h: t[2], t: 0.30 + trnd() * 0.14 }
                : kind === 3 ? { spruce: true, still: true, crown: broad && t[2] * (0.5 + trnd() * 0.12), h: t[2], t: 0.30 + trnd() * 0.12 }
                : { oak: !!TG.kinds, still: true, h: t[2], t: 0.32 + trnd() * 0.12 });
        });
        trees = clearLaserGreens(trees, inlays);
        if (TG.scenery) trees = trees.filter(function (t) { return !onTrack(TG.scenery.paths, t.x + t.w / 2, t.z + t.d / 2, 0.05); });
        // A wind turbine (the pipeline's, from OSM): the laser's canopy has a
        // "tree" where its mast is, so clear round the foot.
        var turbines = (TG.turbines || []).map(function (t) {
            return decor('turbine', t[0], t[1], { h: t[2], w: t[3], yaw: 4.2 });
        });
        trees = trees.filter(function (t) {
            // Under the rotor a tall one is the laser's hit on a blade (Sönnertorp).
            return !turbines.some(function (q) { return Math.hypot(t.x - q.x, t.z - q.z) < (t.h > 4 ? Math.max(2.2, q.w + 0.5) : 2.2); });
        });
        // A power line on weathered wooden portals, 4.5 m between the legs. A
        // pole past the ground's edge stands as high as the edge does.
        var poles = TG.scenery && TG.scenery.poles ? powerLine(TG.scenery.poles, 0.82, 2) : [];
        [].concat(poles, poles.map(function (p) { return p.to; })).forEach(function (p) {
            if (!p || (p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1)) return;
            p.y = scanY(ground, Math.max(x0 + 0.1, Math.min(x1 - 0.1, p.x)), Math.max(z0 + 0.1, Math.min(z1 - 0.1, p.z)));
            p.explicitY = true;
        });
        trees = clearPoles(trees, poles);
        bendTrees(trees, TG.trees, TG.scenery && TG.scenery.wind);
        /* Paths, railway, fields and buildings (tools/bake-scenery.mjs), and
           what js/scenery.js needs of the ground to grow the rest. Paint and
           props: nothing in it changes how the ground plays. */
        var scenery = TG.scenery ? Object.assign({}, TG.scenery, {
            w: x1, d: z1, ponds: TG.ponds || [], trees: trees,
            crops: boxed(TG.scenery.crops),
            lake: lakeOf(water, x1, z0),
            tees: holes.map(function (h, i) {
                var dx = h.cup.x - h.tee.x, dz = h.cup.z - h.tee.z, n = Math.hypot(dx, dz) || 1;
                return { x: h.tee.x, z: h.tee.z, cx: h.cup.x, cz: h.cup.z, aim: h.aim, r: H[i].teeR || 1.1, ux: dx / n, uz: dz / n, stone: stoneTees.indexOf(h.n) >= 0 };
            })
        }) : null;
        // Boulders on mown ground, which a ball bounces off (bake-scenery.mjs → `erratics`).
        if (trees) ((TG.scenery || {}).erratics || []).forEach(function (q) {
            var w = crag(q[0], q[1], { s: q[2] * 0.9, h: q[3] + 0.3 });
            w.erratic = true;
            trees.push(w);
        });
        seatLaserTurf(ground, all, shaped);
        laserBanks(all, water);
        levelLaserWater(ground, water, lobes);
        var padRows = laserCells(all, 0.01);
        lips({ pads: all, water: water, padRows: padRows, estate: { keeps: keeps, real: true } });
        autoMemo[id] = {
            holes: holes, pads: all, water: water, trees: trees, keeps: keeps, fence: TG.fence,
            padRows: padRows, treeRows: laserCells(trees, 1), turbines: turbines.concat(poles), scenery: scenery,
            horizon: TG.horizon, exag: TG.exag, wood: TG.wood
        };
        return autoMemo[id];
    }

    function autoHole(id, course, i) {
        var G = autoGround(id), H = G.holes, s = H[i], P = G3.physics;
        var h = build({
            name: s.name, par: s.par, long: true, shaped: true, open: true, calm: true,
            estate: {
                keeps: G.keeps, greenCount: H.length, noRakes: true, course: course,
                real: true, overdrawGain: 0.2, noStakes: true, noCreek: true,
                teeBox: 3, teeSpan: s.teeSpan     // the cards' yellow tees
            },
            blurb: s.blurb,
            pads: G.pads, water: G.water, extra: G.trees, padRows: G.padRows, fence: G.fence,
            tee: { x: s.tee.x, z: s.tee.z }, cup: { x: s.cup.x, z: s.cup.z },
            decor: H.filter(function (q, j) { return j !== i; }).map(function (q) {
                return pin(q.cup.x, q.cup.z, { variant: H.indexOf(q), long: true, blue: true, scale: C.REAL_PIN_M / (1.08 * C.LONG_M) });
            }).concat(G.turbines)
        });
        if (s.aim) h.aim = s.aim;
        h.treeRows = G.treeRows;
        landOf(h, G);
        if (G.scenery) {
            h.scenery = G.scenery;
            // A field with a crop on it is over the fence: out of bounds.
            if (G.scenery.crops) {
                h.outFields = G.scenery.crops;
                h.dressing = (h.dressing || []).filter(function (d) { return !P.inField(h.outFields, d.x, d.z); });
            }
            // Nothing is parked on the railway.
            var bed = G.scenery.rails.map(function (l) { return [0, 0, l]; });
            h.dressing = (h.dressing || []).filter(function (d) { return d.kind !== 'cart' || !onTrack(bed, d.x, d.z, 1); });
        }
        h.dressing = (h.dressing || []).concat([].concat.apply([], H.map(function (q, j) {
            if (j === i) return [];
            var dx = q.cup.x - q.tee.x, dz = q.cup.z - q.tee.z, n = Math.hypot(dx, dz) || 1, ux = dx / n, uz = dz / n;
            return [-1, 1].map(function (k) {
                return { kind: 'teemarker', x: q.tee.x + (uz * k + ux / 3) * q.teeSpan,
                    z: q.tee.z + (-ux * k + uz / 3) * q.teeSpan,
                    yaw: 0, variant: 3, at: { x: q.tee.x, z: q.tee.z, ux: ux, uz: uz, teeSpan: q.teeSpan } };
            });
        })).filter(function (d) {
            // A mapped tee can sit on a pond's bank (Falsterbo 1): no marker in it.
            if (P.waterAt(h, d.x, d.z)) return false;
            var g = P.surfaceTop(h, d.x, d.z);
            return !!g && g.pad.kind !== 'green' && g.pad.kind !== 'sand';
        }));
        return h;
    }

    var lyngvik = function () { return [0, 1, 2, 3, 4, 5].map(lyngHole); };

    /* ── the long game, the tenth: Hakone Peaks ───────────────────────────

       The owner: "I want to mix it up a bit on the long game, more Geometry
       and bigger maps. Multiple paths. Mountains..Japan? The ones are just
       the same theme and very straight. Please try to fix by creater a new
       6 course one."

       Six oversized, non-straight holes carved across Japanese volcanic
       highlands (`hakone` theme: dark basalt strata cliffs, snow-capped
       volcanic peaks, deep sugi cedar & crimson maple woods, jade caldera
       water, waterfalls, torii gates, stone lanterns, pagodas and mountain
       shrines). Every hole bends, splits or wraps around bold 3D landforms
       and offers multiple strategic routes — twin mountain passes around a
       central crag, a volcanic island chain across a caldera lake vs the
       outer crescent rim, a gorge carry vs a sweeping curved bridge, an
       ascending switchback with high-ridge shortcuts, an L-shaped dogleg
       with split valleys, and a grand twin-ridge horseshoe climbing to a
       sacred summit bowl. */
    var HAK_ROAM = 7;
    var HAK_FLOOR = -4.2;
    var HAK_COUNTRY = -5.6;

    function hak(h) {
        if (h.fence && !Array.isArray(h.fence) && h.fence.w !== undefined && !h.tight) {
            h.fence = widen(h.fence, HAK_ROAM, HAK_ROAM);
        }
        seatCrags(h.pads, h.decor);
        return build(Object.assign({ long: true, shaped: true, open: true }, h));
    }

    /* A volcanic crag: a broad weathered shoulder with a cluster of
       pinnacles standing out of it, each with its own jagged top, so the
       skyline is a ragged run of peaks rather than a drum with a cone on it
       (the owner, v1.351: the big boulders "don't look that great"; it had
       been a two-tier drum, and read as a silo with a roof). Every piece of
       it is ground — physics plays a crown as rock since v1.352 — so a ball
       that flies into a peak comes back off it. `aim` turns the tallest
       pinnacle towards a side (radians, atan2 sense), to keep it off a
       waterfall's lip. */
    /* The rings keep inside one another however the jitter falls (each one
       times 1 + jit/4 stays under the one outside it times 1 - jit/4), so the
       crown is a height field and physics can look a point up in it. */
    /* The shoulder's crown climbs steeply straight off the rim (a ring a
       tenth of the way in, unshaken in radius, already a quarter of the way
       up), so the wall runs on into rock rather than meeting a brim. */
    var HAK_SHOULDER = { rings: [[1, 0], [0.88, 0.36, 0.4], [0.62, 0.68], [0.34, 0.9]], jit: 0.7, jh: 1.6, n: 10, peak: [0.06, -0.05] };
    var HAK_SPIRE = { rings: [[1, 0], [0.7, 0.38], [0.45, 0.66], [0.22, 0.88]], jit: 0.8, jh: 1.6, n: 7, peak: [0.12, 0.08] };
    function hakRock(cx, cz, rx, rz, y, seed, crown, wild) {
        var p = granite(cx, cz, rx, rz, y, { wild: wild || 0.15, seed: seed });
        p.crown = crown;
        /* The cliff is drawn on the outline itself, uncut: the faceting
           pulls a wall in under its rim, and with the crown standing on the
           outline that left a dark eave right round every crag. */
        p.facets = false;
        p.weathered = false;
        return p;
    }
    /* A pinnacle is nearly all crown: a stub of wall standing just proud of
       the shoulder, and a jagged spike from there to its peak. A tall wall
       under a short cone read as a stack of roofs. */
    var HAK_SPIRE_SHARE = [1, 0.8, 0.66];
    var HAK_CRAGS = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
    var HAK_SPILLS = [];
    function pinnacles(cx, cz, rx, rz, wall, summit, seed, aim) {
        var a = aim === undefined ? seed * 2.39996 : aim, s = seed * 41 + 7;
        // [direction off the aim, how far out, radius] — a tall one, a
        // middling one, a stub, inside the shoulder; HAK_SPIRE_SHARE their peaks.
        return [[0, 0.25, 0.45], [2.4, 0.4, 0.34], [-2.1, 0.44, 0.3]].map(function (q, i) {
            var t = a + q[0], prx = rx * q[2], prz = rz * q[2];
            var y = wall + 0.5, peak = summit * HAK_SPIRE_SHARE[i];
            var crown = Object.assign({}, HAK_SPIRE, { h: Math.max(0.8, (peak - y) / Math.min(prx, prz)) });
            return hakRock(cx + Math.cos(t) * rx * q[1], cz + Math.sin(t) * rz * q[1], prx, prz, y,
                s + i * 13, crown, 0.12);
        });
    }
    /* A crag: a plinth at `wall` (seatCrags sinks it under the ground the
       hole gives it, so the rock rises out of the grass), a broad jagged
       mass climbing off it to
       about three fifths of `summit`, and the pinnacles out of that to the
       summit itself. The first pad is the shoulder (talus is laid round it). */
    function hakCrag(cx, cz, rx, rz, wall, summit, seed, aim) {
        var crown = Object.assign({}, HAK_SHOULDER, { h: Math.max(0.5, (summit * 0.6 - wall) / Math.min(rx, rz)) });
        var out = [hakRock(cx, cz, rx, rz, wall, seed * 31 + 3, crown, 0.15)]
            .concat(pinnacles(cx, cz, rx, rz, wall, summit, seed, aim));
        // The peaks each spire climbs to, as pinnacles shares them out.
        if (HAK_CRAGS) HAK_CRAGS.set(out[0], { summit: summit, rx: rx, rz: rz, spires: out.slice(1).map(function (p, i) {
            return { pad: p, peak: summit * HAK_SPIRE_SHARE[i] };
        }) });
        return out;
    }
    /* Seat every crag in the ground it stands in, before the hole is built:
       the plinth goes just under the lowest ground anywhere under the
       shoulder, so the rock climbs straight out of the grass. A plinth top
       left level with the rough (as `wall` alone did on Summit Shrine, 1.99
       in a field at 2.0) is two floors at one height — tests.html's "no two
       pads fight for the same ground" — and one stood above it is a drum.
       The crowns are rebuilt for the new height so the peaks stay put, and a
       `spill` is moved on to the face the seating left. Nothing may read a
       crag's height before this (physics caches a crown's triangles). */
    function seatCrags(pads, decor) {
        if (!HAK_CRAGS) return;
        var P = G3.physics;
        function ground(x, z) {
            var g = -Infinity;
            pads.forEach(function (q) {
                if (q.crown || q.inlay || !P.padContains(q, x, z)) return;
                g = Math.max(g, P.padHeight(q, x, z));
            });
            return g;
        }
        pads.forEach(function (p) {
            var m = HAK_CRAGS.get(p);
            if (!m) return;
            var lo = Infinity, x, z, g;
            for (x = p.x + 0.4; x < p.x + p.w; x += 0.8) {
                for (z = p.z + 0.4; z < p.z + p.d; z += 0.8) {
                    if (!P.padContains(p, x, z)) continue;
                    g = ground(x, z);
                    if (g > -Infinity) lo = Math.min(lo, g);
                }
            }
            if (lo === Infinity) return;
            // A unit under: the crown's first 0.35 of rise must not meet the grass.
            var wall = lo - 1.0;
            p.y = wall;
            p.crown = Object.assign({}, p.crown, { h: Math.max(0.5, (m.summit * 0.6 - wall) / Math.min(m.rx, m.rz)) });
            // Each spire's buried plinth a step below the last, so no two
            // share a height where their lips overlap.
            m.spires.forEach(function (s, i) {
                var r = Math.min(s.pad.rx || s.pad.r, s.pad.rz || s.pad.r);
                s.pad.y = wall - 0.8 * (i + 1);
                s.pad.crown = Object.assign({}, s.pad.crown, { h: Math.max(0.8, (s.peak - s.pad.y) / r) });
            });
        });
        (decor || []).forEach(function (d) {
            var k, sp;
            for (k = 0; k < HAK_SPILLS.length; k++) if (HAK_SPILLS[k].d === d) sp = HAK_SPILLS[k];
            if (!sp) return;
            var p = sp.rock, cx = p.x + p.w / 2, cz = p.z + p.d / 2, a = sp.a;
            var r0 = P.padRadius(p, a), r, y;
            // In from the rim to where the face stands three units over the
            // ground at its foot, and the fall stood just off the face there.
            var foot = ground(cx + Math.cos(a) * (r0 + 0.5), cz + Math.sin(a) * (r0 + 0.5));
            for (r = r0 - 0.1; r > r0 * 0.6; r -= 0.1) {
                y = P.padHeight(p, cx + Math.cos(a) * r, cz + Math.sin(a) * r);
                if (y >= foot + 3) break;
            }
            d.x = cx + Math.cos(a) * (r + 0.35);
            d.z = cz + Math.sin(a) * (r + 0.35);
            d.y = y + 0.05;
        });
    }
    /* The rails of a bridge that arches, along both sides of a road: `kerb`'s
       are one level box to a bend, so these are short chords that climb with
       it. Unseen, because the bridge is drawn whole (render-ryu.js). */
    function handrails(p, tall) {
        var P = G3.physics, L = p.lane, n = 14, out = [], A = [0, 0, 0, 0], B = [0, 0, 0, 0];
        [1, -1].forEach(function (side) {
            for (var k = 0; k < n; k++) {
                P.lanePoint(L, L.length * k / n, A); P.lanePoint(L, L.length * (k + 1) / n, B);
                var o = side * (L.hw - 0.1), x0 = A[0] + A[2] * o, z0 = A[1] + A[3] * o, x1 = B[0] + B[2] * o, z1 = B[1] + B[3] * o;
                var y0 = P.padHeight(p, x0, z0), y1 = P.padHeight(p, x1, z1), d = Math.hypot(x1 - x0, z1 - z0);
                out.push(bank((x0 + x1) / 2, (z0 + z1) / 2, d + 0.1, Math.atan2(-(z1 - z0), x1 - x0),
                    { t: 0.24, base: Math.min(y0, y1) - 0.2, h: Math.abs(y1 - y0) + tall + 0.2, kind: 'unseen' }));
            }
        });
        return out;
    }
    // `ground` is what the crag stands on (the gorge floor on Crimson Bridge).
    function basalt(cx, cz, rx, rz, top, seed, aim, ground) {
        return hakCrag(cx, cz, rx, rz, (ground || 0) + top * 0.14, top * 1.1, seed, aim);
    }
    /* Trees kept off the crags: a wood laid round a crag's foot would
       otherwise put a trunk on the crown's lip, seated on the slope. */
    function offCrags(trees, crags) {
        var P = G3.physics;
        return trees.filter(function (t) {
            var x = t.w === undefined ? t.x : t.x + t.w / 2, z = t.d === undefined ? t.z : t.z + t.d / 2;
            return !crags.some(function (c) {
                var p = c[0], cx = p.x + p.w / 2, cz = p.z + p.d / 2;
                return Math.hypot(x - cx, z - cz) < P.padRadius(p, Math.atan2(z - cz, x - cx)) + 1.2;
            });
        });
    }
    /* A waterfall spilling off a crag, from under the rock where its cliff
       meets the crown and down the face: found on the rim the way it faces
       (opts.yaw, render's sense — it looks along (sin, cos)), at the cliff's
       height, rather than written by hand and left standing off the rock. */
    function spill(rock, opts) {
        var P = G3.physics, p = rock[0], cx = p.x + p.w / 2, cz = p.z + p.d / 2;
        var a = Math.atan2(Math.cos(opts.yaw), Math.sin(opts.yaw)), r = P.padRadius(p, a) - 0.45;
        var d = waterfall(cx + Math.cos(a) * r, cz + Math.sin(a) * r, p.y + 0.05, opts);
        HAK_SPILLS.push({ d: d, rock: p, a: a });     // seatCrags puts it on the face
        return d;
    }

    /* A gorge hole stood on basalt walls out of a deep mountain canyon floor
       (same principle as Redstone's `redrock`, tuned to `hakone`'s valley
       depth of -5.6 and cedar/basalt scenery). */
    function hakGorge(h) {
        var f = h.fence, M = 24, P = G3.physics;
        var floor = pad(f.x - M, f.z - M, f.w + 2 * M, f.d + 2 * M, HAK_FLOOR, 'rough');
        floor.oob = true;
        var ground = [floor];
        var r = h.river, lobes = r ? burn(r.pts, r.r, r.depth, r.seed) : [];
        var water = r ? [pond(ground, lobes)] : [];
        var rnd = seeded(nameSeed(h.name) ^ 0x4a4b), scree = [];
        h.pads.forEach(function (p) {
            if (!p.stands || !p.r) return;
            var cx = p.x + p.w / 2, cz = p.z + p.d / 2, n = Math.ceil(2 * Math.PI * p.r / 2.4), k;
            for (k = 0; k < n; k++) {
                var t = (k + rnd() * 0.6) / n * Math.PI * 2, rr = P.padRadius(p, t) + 0.35 + rnd() * 0.5;
                var x = cx + Math.cos(t) * rr, z = cz + Math.sin(t) * rr, sr = 1.6 + rnd() * 1.2;
                if (h.pads.some(function (q) { return q.stands && P.padContains(q, x, z); })) continue;
                if (lobes.some(function (L) { return Math.hypot(L[0] - x, L[1] - z) < L[2] + sr; })) continue;
                scree.push(hill(x, z, sr, 0.16 + rnd() * 0.2));
            }
        });
        var E = 6, drop = HAK_FLOOR - HAK_COUNTRY - 0.02;
        var x0 = floor.x, z0 = floor.z, x1 = floor.x + floor.w, z1 = floor.z + floor.d;
        var edge = [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]].map(function (L) {
            return { line: L, r: E, a: -drop, cx: (L[0] + L[2]) / 2, cz: (L[1] + L[3]) / 2 };
        });
        floor.bumps = (floor.bumps || []).concat(scree, edge);
        seatCrags(ground.concat(h.pads), h.decor);
        return build({
            name: h.name, par: h.par, long: true, open: true, calm: true,
            blurb: h.blurb,
            pads: ground.concat(h.pads),
            fence: h.fence,
            water: water,
            extra: h.extra || [],
            decor: h.decor || [],
            tee: h.tee, cup: h.cup
        });
    }

    /* The great drum on Two Valleys: its middle, how wide and how high its
       skin is, how far it leans to the left (it throws a ball the way it
       leans) and how far back, which shows the skin to the tee, and the throw
       over the brook (hakone 5). */
    var TAIKO = { x: 12.6, z: 31, r: 2.5, y: 3.2, lean: 0.17, back: 0.14, up: 17, tx: 22, tz: 11.5, keep: 0.1 };
    function taiko(D) {
        var p = pad(D.x - D.r, D.z - D.r, 2 * D.r, 2 * D.r, D.y + D.lean * D.r - D.back * D.r, 'wood');
        p.r = p.rIn = D.r;
        p.sx = -D.lean;
        p.sz = D.back;
        p.stands = true;
        p.spring = D.up;
        p.taiko = true;
        p.throws = { x: D.tx, z: D.tz, keep: D.keep };
        p.note = { f: 62, voice: 'taiko' };
        p.key = true;
        return p;
    }
    // Caldera Crossing's geyser: its basin on the island, its beat, and the throw to the far shore (hakone 2).
    var CALDERA = { x: 35, z: 41, flat: 0.8, flank: 3.7, deep: 0.72, r: 1.9, every: 7, blow: 0.6, up: 16, tx: 8.4, tz: 13.0, keep: 0.4 };
    /* Crimson Bridge: the green, and the dragon's line (hakone 3). The line is
       the coil in the pool, up the neck to the head (`rest`), out over the
       front of the gorge, round behind the crag on the right, under the
       bridge, up and round to the fairway (`drop`), and back to the pool. */
    var CRIMSON = { x: 27, z: 98, shelf: 0.3, front: 0.24, ryu: (function () {
        var x = 13.5, z = 43, y = -0.3, pts = [], k, a, r;
        for (k = 0; k < 9; k++) {
            a = 0.4 + k * 0.785; r = 2.7 - k * 0.12;
            pts.push([x + Math.cos(a) * r, y - 0.75 + k * 0.13 + 0.3 * Math.sin(k * 1.9), z + Math.sin(a) * r]);
        }
        pts.push([x + 0.5, y + 1.5, z + 1.0], [x, y + 2.9, z + 0.2], [x, y + 3.5, z - 1.4],
            [x - 1, y + 4.6, z - 7], [x - 8, 7, z - 9], [x - 18, 10, z - 4], [x - 25, 12, 51], [x - 19, 13, 63],
            [x - 5, 9, 66], [x + 7, 2, 60], [32.3, -1.3, 57.8], [43, 0.6, 59], [49, 7, 66], [46, 12.5, 76], [36, 11, 78],
            [27.5, 6.0, 72.5], [22, 5.0, 69], [15, 8, 62], [15, 9, 53], [19.5, 4.5, 46]);
        return { x: x, z: z, top: 0.1, r: 3.2, T: 9.5, pts: pts, rest: 11, drop: 24 };
    })() };
    var hakone = function () { return [
        (function () {
            /* 1. Twin Passes (Par 4, 52 × 72, diamond-flared pass).
               Off a high volcanic bluff, a two-tiered basalt spire splits the
               valley clean in two. Take the tighter west pass round the crag
               for a shorter line into the green, or swing wide down the east
               meadow past a deep waterfall cove. */
            // Its pinnacles stand west of the middle, off the waterfall's lip.
            var spire = hakCrag(23.5, 33, 5.4, 6.4, 1.8, 15.2, 101, Math.PI), peak = spire[0];
            var land = commons(0, [
                [{ d: 6, y: 4.0 },    [20, rgh], [12, fwy], [20, rgh]],
                [{ d: 6, sz: -0.5 },  [52, rgh]],
                [10,                  [10, rgh], [32, fwy], [10, rgh]],
                [22,                  [4, rgh], [11, fwy], [22, rgh], [11, fwy], [4, rgh]],
                [10,                  [6, rgh], [40, fwy], [6, rgh]],
                [{ d: 4, sz: 0.35 },  [52, rgh]],
                [10,                  [12, rgh], [28, fwy], [12, rgh]],
                [4,                   [52, rgh]]
            ], { m: 12, multi: true });
            var field = talus(peak, 0.5, 9801).concat(
                massif(-14, 36, 10, 2.6, 5),
                massif(68, 34, 10, 2.6, 5),
                /* v1.398.0 (landform pass): a swale across the front of
                   the green where the hump was — a valley of sin. An
                   approach a club short rolls back into it and leaves a
                   pitch up the bank to a green it cannot see. */
                [hill(26, 18, 3.2, 0.4), trough(12, 50.5, 38, 49.5, 4.0, -0.6)]
            );
            var g = carve(scoop(land.pads, { seed: 9802 }), field);
            var cove = mere(31.8, 33, 3.4, 5.4, 4.8, 9803);
            var tarn = pond(g, cove);
            var wet = clearOf(cove, 1.0);
            return hak({
                name: 'Twin Passes', par: 4,
                blurb: 'A volcanic peak splits the valley in two. Thread the tighter west pass, or swing wide down the east meadow past the waterfall cove.',
                pads: g.concat(spire,
                    basalt(-7, 57, 6.4, 6.8, 11.8, 2),
                    basalt(60, 58, 6.8, 7.2, 12.2, 3), [
                    inlay(g, 14.5, 45.5, 1.5, snd, 1.3),
                    // Split in two like the valley: a ridge up the middle, the pin on its left.
                    tourGreen(g, 24.5, 62.6, 5.6, 4.3, { seed: 9815, wild: 0.05, bumps: [knob(20.2, 64.6, 2.4, -0.17), spine(24.0, 60.8, 24.6, 65.0, 2.7, 0.22)] }),
                    inlay(g, 16.4, 62.5, 1.4, snd, 1.2),
                    inlay(g, 32.6, 61.6, 1.4, snd, 1.3)
                ]),
                // Diamond-shaped boundary: pinches at the tee and sanctuary, flares wide around both passes.
                fence: [
                    { x: 14, z: -2, w: 24, d: 18 },
                    { x: -2, z: 14, w: 56, d: 44 },
                    { x: 9, z: 56, w: 34, d: 18 }
                ],
                water: [tarn],
                decor: [
                    toro(20.5, 2.0, { yaw: 0 }),
                    toro(31.5, 2.0, { yaw: 0 }),
                    torii(2.0, 33, { yaw: Math.PI / 2 }),
                    torii(50.0, 33, { yaw: Math.PI / 2 }),
                    spill(spire, { yaw: Math.PI / 2, w: 2.0 }),
                    pagoda(3.0, 62, { yaw: 0.4 }),
                    shrine(24.5, 74.5, { yaw: Math.PI })
                ],
                extra: [].concat(
                    forest(-4.5, 24, 2.4, 12, 8, 9805, { fir: true, gap: 2.4 }),
                    forest(56.5, 24, 2.4, 14, 9, 9807, { fir: true, gap: 2.4 }),
                    thicket([[20.5, 24, 1.8, 2.4, 5], [21.5, 42, 2.0, 2.2, 5]], 9809, { gap: 1.5, still: true, clear: wet }),
                    crags(17.5, 33, 1.1, 3, 9811, { s: 1.1, h: 0.8 }),
                    crags(36.2, 25, 1.0, 2, 9813, { s: 1.0, h: 0.7 })
                ),
                tee: { x: 26, z: 3 }, cup: { x: 28.4, z: 63.2 }
            });
        })(),

        (function () {
            /* 2. Caldera Crossing (Par 5, 62 × 104, sweeping crescent).
               A wide volcanic caldera lake fills the middle of a curved
               mountain amphitheatre. The safe three-shotter wraps north up
               the west meadow and east along the far shore; the bold line
               leaps off the bluff onto a volcanic island standing out in
               open jade water, then carries the north bay to the shrine. */
            var isle = butte(34.6, 39.4, 7.9, 7.8, 1.4, { wild: 0.08, facets: true });
            // The geyser's basin, which gathers a ball that lands in it.
            var V = CALDERA;
            isle.res = 0.3;
            isle.bumps = [mesa(V.x, V.z, V.flat, V.flank, -V.deep)];
            var land = commons(0, [
                [{ d: 8, y: 4.5 },    [6, rgh], [12, fwy], [44, rgh]],
                [{ d: 8, sz: -0.5 },  [62, rgh]],
                [52,                  [4, rgh], [14, fwy], [44, rgh]],
                // Rough round the hot springs, so the far shore is two landings.
                [14,                  [5, rgh], [28, fwy], [17, rgh], [7, fwy], [5, rgh]],
                [{ d: 4, sz: 0.5 },   [62, rgh]],
                [23,                  [34, rgh], [22, fwy], [6, rgh]],
                [6,                   [62, rgh]]
            ], { m: 14, multi: true });
            var field = [].concat(
                massif(-15, 42, 10, 2.8, 5),
                massif(82, 42, 10, 2.8, 5),
                // A knoll on the far shore where the second finishes, and a
                // bank round the back right of the green (v1.515.0).
                [hill(12, 88, 5, 0.9), hill(26, 93, 4.2, 0.65),
                 channel(48, 103, 10.6, 4.2, 0.8, 1.5, Math.PI - 0.45)]
            );
            var g = carve(scoop(land.pads, { seed: 9821 }), field);
            // Deep multi-lobe volcanic caldera filling the entire east-central basin.
            var caldera = mere(40.5, 42, 15.5, 17.5, 5.8, 9823);
            var lake = pond(g, caldera);
            // The hot springs: three round pools on the straight line to the
            // green, where a second struck from the island comes down.
            var springs = [mere(38.2, 71.8, 2.6, 2.2, 1.6, 9824), mere(44.8, 74.6, 3.0, 2.6, 1.7, 9826), mere(39.2, 78.0, 2.2, 1.9, 1.5, 9828)];
            var pools = springs.map(function (s) {
                var w = pond(g, s);
                w.hot = true;
                return w;
            });
            var wet = springs.reduce(function (all, s) { return all.concat(clearOf(s, 1.0)); }, clearOf(caldera, 1.0));
            // Its pinnacles are turned off the waterfall's lip.
            var fallRock = basalt(67, 42, 7.6, 13, 14.0, 4, 0);
            return hak({
                name: 'Caldera Crossing', par: 5,
                blurb: 'A volcanic caldera lake fills the valley. Follow the shore round it in three, or drive at the geyser on the island: a ball that stops in its basin is thrown over the water when it next blows.',
                pads: g.concat([
                    isle,
                    lay(isle, 34.7, 39.6, 5.9, 5.8, 'fairway')
                ],
                    fallRock,
                    basalt(-8, 76, 7.0, 8.5, 12.6, 5),
                    basalt(66, 103, 7.2, 6.8, 13.0, 6), [
                    inlay(g, 19.5, 73, 1.5, snd, 1.3),
                    // A small crater in the middle of it, and the pin on the rim beyond.
                    tourGreen(g, 48, 103, 5.6, 4.7, { seed: 9833, wild: 0.05, bumps: [spine(44.0, 107.5, 51.4, 108.9, 3.1, 0.20), terrace(46.6, 102.4, 0.6, 2.9, -0.24)] }),
                    inlay(g, 40.6, 99.4, 1.4, snd, 1.2),
                    inlay(g, 52.4, 96.6, 2.4, snd, 1.3),     // on the line in from where the geyser throws a ball

                    inlay(g, 56.6, 105.6, 1.4, snd, 1.7)
                ]),
                // Crescent-shaped boundary hugging the tee bluff, caldera basin and NE shrine plateau.
                fence: [
                    { x: -2, z: -2, w: 30, d: 97 },
                    { x: 24, z: 18, w: 38, d: 77 },
                    { x: 28, z: 80, w: 34, d: 35 }
                ],
                water: [lake].concat(pools),
                geyser: { hot: true, cx: V.x, cz: V.z, r: V.r, every: V.every, blow: V.blow, warn: 2.4, up: V.up, x: V.tx, z: V.tz, keep: V.keep },
                decor: [
                    toro(11, 2.4, { yaw: 0 }),
                    toro(20, 2.4, { yaw: 0 }),
                    torii(47.5, 39, { yaw: -0.45, scale: 1.45 }),
                    torii(26, 80, { yaw: 0 }),
                    boat(25, 55, { yaw: 0.9 }),
                    spill(fallRock, { yaw: -Math.PI / 2, w: 2.4 }),
                    shrine(48, 116, { yaw: Math.PI, scale: 1.15 }),
                    pagoda(16, 100, { yaw: 0.3 })
                ],
                extra: [].concat(
                    forest(-4.5, 32, 2.6, 20, 11, 9825, { fir: true, gap: 2.5, clear: wet }),
                    forest(-4, 62, 2.4, 8, 7, 9827, { fir: true, gap: 2.5, clear: wet.concat([keep(-8, 76, 9.5)]) }),
                    forest(24, 103, 5.0, 3.2, 7, 9829, { gap: 2.4 }),
                    forest(62, 74, 2.4, 9, 6, 9831, { fir: true, gap: 2.5, clear: wet }),
                    crags(20.5, 19, 1.1, 3, 9833, { s: 1.1, h: 0.8 }),
                    crags(56, 74, 1.2, 3, 9835, { s: 1.1, h: 0.8 })
                ),
                tee: { x: 15.5, z: 4.5 }, cup: { x: 51.2, z: 104.3 }
            });
        })(),

        (function () {
            /* 3. Crimson Bridge (Par 4, 56 × 118 basalt gorge).
               Off the lip of a high crag over a river gorge. Below it to the
               right is a pool with a dragon in it (physics.js, "the dragon
               of the gorge"), which flies the ball to the fairway in front of
               the green; to the left a plateau, and the crimson bridge from
               there over to the green's own.

               The owner's 3/10 was a par 3 forty units long, "too easy and
               short, some visual bugs, but has potential": from the tee the
               crag hid the gorge, and the bridge was a strip of grass. Longer
               in v1.472.0 and again, to a par 4, in v1.623.0. A shaped mesa
               hid the green laid on it until it was cut out under it
               (render-ground.js → cutUnder). */
            var D = CRIMSON, R = D.ryu;
            var tee = butte(10, 5.4, 7.6, 6.6, 9.4, { wild: 0.06, facets: true });
            var bench = butte(31, 41, 8.6, 9.2, 2.3, { wild: 0.06, facets: true });
            var mesa_ = butte(D.x + 0.2, D.z - 8.5, 14.6, 23.8, 1.58, { wild: 0.06, facets: true });
            var gate = butte(R.x, R.z, 5.7, 5.6, R.top, { wild: 0.03, facets: true });
            // A step down on to the bridge and another off it, so nothing stops at its ends.
            var bridge = road({ x: 32.0, z: 47.0, dir: 0.18, w: 3.4, y: 1.94, kind: 'wood' },
                [['arc', 32, -0.70]]);
            bridge.hover = true;
            // A drum bridge: up over the middle of the gorge.
            bridge.bumps = [hill(32.6, 57.8, 7.5, 0.85)];
            // The crag the dragon flies round.
            var fallRock = basalt(-1, 50, 7.2, 8.5, 13.2, 8, Math.PI, HAK_FLOOR);
            var green = lay(mesa_, D.x + 0.4, D.z + 1.4, 6.8, 5.8, 'green', { wild: 0.05 });
            // Keep a strip of mesa between the bunker and the waved green.
            var trap = lay(mesa_, D.x - 8.65, D.z + 0.2, 1.7, 1.5, 'sand', { wild: 0.05 });
            var short_ = lay(mesa_, D.x - 2.6, D.z - 8.2, 2.5, 1.3, 'sand', { wild: 0.1 });
            /* The green's shape is the mesa's: a top shelf at the back with
               the pin on it, a false front, and a hollow on the bridge side
               for the ball that comes over it without the weight. */
            var form = [
                terrace(D.x - 3.4, D.z + 4.0, 1.6, 4.0, D.shelf),
                hill(D.x + 2.4, D.z - 2.6, 5.0, -D.front)
            ];
            green.bumps = form.slice(); green.res = 0.32; green.sculpted = true;
            mesa_.bumps = (mesa_.bumps || []).concat(form); mesa_.res = 0.6;
            trap.bumps = (trap.bumps || []).concat(form);
            var pool = pond([gate], [[R.x, R.z, 3.7, 1.1]]);
            var h = hakGorge({
                name: 'Crimson Bridge', par: 4,
                blurb: 'Off a high crag into a river gorge. Drop the drive in the dragon\'s pool and it flies your ball up to the green. Or play left to the plateau, and over the red bridge.',
                pads: [
                    tee, bench, mesa_, gate, bridge,
                    ledge(tee, 2.6, 2.0, 9841),
                    ledge(mesa_, 2.0, 1.8, 9843)
                ].concat(
                    basalt(D.x + 4, D.z + 18, 9.6, 6.4, 12.4, 7, undefined, HAK_FLOOR),
                    fallRock,
                    basalt(51, 22, 6.8, 6.6, 11.6, 9, undefined, HAK_FLOOR), [
                    lay(tee, 10.2, 8.0, 4.0, 3.5, 'fairway'),
                    lay(bench, 31, 41, 5.8, 6.4, 'fairway'),
                    lay(mesa_, D.x - 0.5, D.z - 20.2, 6.6, 6.2, 'fairway'),
                    trap, short_, green
                ]),
                fence: { x: -3, z: -4, w: 56, d: 118 },
                river: { pts: [[66, 60], [48, 57.5], [33, 58], [23.5, 55], [20.6, 46], [20.6, 36], [14, 29.5], [2, 28], [-14, 27]], r: 1.9, depth: 0.85, seed: 9845 },
                decor: [
                    toro(6.0, 5.0, { yaw: 0.4 }),
                    toro(14.6, 8.2, { yaw: 0.4 }),
                    torii(32.0, 46.6, { yaw: 0.1 }),
                    toro(D.x + 7.6, D.z - 24.6, { yaw: 0 }),
                    toro(D.x - 1.6, D.z - 29.4, { yaw: 0 }),
                    pagoda(D.x + 18, D.z + 1, { yaw: -0.5 }),
                    shrine(D.x - 9, D.z + 18, { yaw: Math.PI - 0.3 })
                ],
                extra: [].concat(
                    handrails(bridge, 0.62),
                    crags(6.4, 3.4, 0.9, 3, 9847, { s: 1.0, h: 0.8 }),
                    crags(37.2, 38, 0.9, 2, 9849, { s: 0.9, h: 0.7 }),
                    [tree(14.0, 3.2, { fir: true }), tree(37, 44.5, { fir: true }), tree(26, 35.2, { fir: true }), tree(D.x + 9.8, D.z + 3, { fir: true }), tree(D.x + 10.6, D.z - 4, { fir: true })]
                ),
                tee: { x: 10.4, z: 10.9 }, cup: { x: D.x - 3.4, z: D.z + 3.9 }
            });
            h.water.push(pool);
            h.ryu = Object.assign({}, R, { y: pool.y });
            h.redBridge = bridge;
            return h;
        })(),

        (function () {
            /* 4. Switchback Ridge (Par 5, 64 × 112, S-shaped climb).
               Off a bank (from the old tee nothing showed but lawn), up the
               terraces to the west bench, then forking round a deep mountain
               tarn — either threading the narrow west ridge shortcut or taking
               the wide east switchback — converging on the NW summit green.
               It had a mountain train that carried the ball (v1.636.0); the
               owner: "It doesn't fit." Do not put a machine back here. */
            var land = commons(-14, [
                [{ d: 10, y: 5.2 },   [44, rgh], [14, fwy], [6, rgh]],
                [{ d: 6, sz: -0.66 }, [64, rgh]],
                [18,                  [34, rgh], [24, fwy], [6, rgh]],
                [16,                  [6, rgh], [48, fwy], [10, rgh]],
                [{ d: 12, sz: 0.14 }, [6, rgh], [12, fwy], [20, rgh], [20, fwy], [6, rgh]],
                [20,                  [5, rgh], [11, fwy], [25, rgh], [17, fwy], [6, rgh]],
                [{ d: 10, sz: 0.14 }, [6, rgh], [52, fwy], [6, rgh]],
                [14,                  [8, rgh], [28, fwy], [28, rgh]],
                [6,                   [64, rgh]]
            ], { m: 12, multi: true });
            var field = [].concat(
                massif(-14, 52, 10, 2.6, 5),
                massif(78, 48, 10, 2.6, 5),
                [hill(20, 10, 4.5, 1.0), hill(52, 84, 5.0, 1.1)]
            );
            var g = carve(scoop(land.pads, { seed: 9861 }), field);
            var tarnLobes = mere(28.5, 58, 6.2, 6.4, 5.2, 9863);
            var tarn = pond(g, tarnLobes);
            var wet = clearOf(tarnLobes, 1.0);
            return hak({
                name: 'Switchback Ridge', par: 5,
                blurb: 'A mountain climb in sweeping terraces. Follow the wide east switchback round the high tarn, or thread the narrow west ridge trail to the summit.',
                pads: g.concat(
                    basalt(18, 9, 7.2, 5.8, 9.8, 10),
                    basalt(56, 86, 7.6, 7.0, 14.0, 11),
                    basalt(-9, 82, 6.8, 7.6, 13.2, 12), [
                    inlay(g, 13.5, 31, 1.5, snd, 1.3),
                    inlay(g, 45.4, 56.5, 1.6, snd, 1.3),
                    // The last step of the climb is on the green: a front half and a top one.
                    tourGreen(g, 17, 84.6, 5.6, 4.7, { seed: 9877, wild: 0.05, bumps: [knob(19.9, 79.9, 3.8, -0.27), terrace(15.6, 86.6, 1.7, 3.7, 0.28)] }),
                    inlay(g, 25.2, 82.2, 1.4, snd, 1.2),
                    // In the way of what runs in.
                    inlay(g, 21.8, 75.2, 2.1, snd, 1.3)
                ]),
                // S-shaped boundary following the climbing switchback from SE to NW.
                fence: [
                    { x: 32, z: -16, w: 32, d: 52 },
                    { x: -1, z: 18, w: 66, d: 58 },
                    { x: -1, z: 72, w: 41, d: 26 }
                ],
                water: [tarn],
                decor: [
                    toro(46.5, -9.6, { yaw: 0 }),
                    toro(55.5, -9.6, { yaw: 0 }),
                    torii(4.0, 28, { yaw: Math.PI / 2 }),
                    torii(60.0, 71, { yaw: Math.PI / 2 }),
                    pagoda(39, 86, { yaw: -0.4 }),
                    shrine(17, 96.5, { yaw: Math.PI })
                ],
                extra: [].concat(
                    thicket([[26, 42, 4.2, 3.2, 12], [29, 14, 3.6, 3.4, 10]], 9865, { gap: 1.6, still: true, clear: wet }),
                    forest(-4.5, 44, 2.4, 20, 11, 9867, { fir: true, gap: 2.5 }),
                    forest(68.5, 38, 2.4, 20, 11, 9869, { fir: true, gap: 2.5 }),
                    forest(44, 86, 4.5, 4, 8, 9871, { gap: 2.4 }),
                    crags(22.5, 48, 1.2, 3, 9873, { s: 1.1, h: 0.8 }),
                    crags(38.5, 62, 1.2, 3, 9875, { s: 1.0, h: 0.7 })
                ),
                tee: { x: 51, z: -9 }, cup: { x: 15.6, z: 86.6 }
            });
        })(),

        (function () {
            /* 5. Two Valleys (Par 4, 54 × 72, L-shaped dogleg left).
               A dogleg left round a clustered basalt spur, off a bluff, with
               a brook that asks the question on both shots.

               Reworked v1.375.0 (the owner, rated 3: "Too easy!", scored a
               two). The drive used to fly the spur into the east valley and
               run out forty units off the tee on open fairway, a 9 iron from
               a flat green: the bot with hands 2.90, birdie nineteen rounds
               in twenty. Now the brook comes in off the east woods and runs
               diagonally across the east valley exactly where that drive
               runs out, then turns up between the two valleys as it did. So
               off the tee: bite off as much of the diagonal as you dare (the
               further left, the further you can go before the water, and the
               shorter the second), or lay up short with a 3 wood, or go up
               the north valley and cross the brook on the approach. Every
               way, the second is a mid iron.

               And the short game is harder on a bigger green (RATINGS → meta
               analysis, point 2): 9.0 × 7.8 → 12.4 × 10, a top tier back left
               with the pin on it, a false front that turns a short ball back
               off, a hollow behind for the one struck too far, and bunkers
               where a pitch comes down short left and off the right, and a pot
               in the hollow where an approach struck long finishes. */
            var spurTop = hakCrag(26.2, 24.5, 3.8, 5.2, 1.5, 12.4, 201), spur = spurTop[0];
            var land = commons(-8, [
                [{ d: 16, y: 4.4 },   [6, rgh], [12, fwy], [36, rgh]],
                [{ d: 6, sz: -0.4 },  [54, rgh]],
                [11.3,                [6, rgh], [14, fwy], [13, rgh], [14, fwy], [7, rgh]],
                // The brook's band: rough across the east valley, its banks too steep to mow.
                [8.7,                 [6, rgh], [14, fwy], [34, rgh]],
                [8,                   [6, rgh], [14, fwy], [14, rgh], [13, fwy], [7, rgh]],
                [22,                  [6, rgh], [18, fwy], [11, rgh], [15, fwy], [4, rgh]],
                [8,                   [54, rgh]]
            ], { m: 12, multi: true });
            var field = talus(spur, 0.32, 9881).filter(function (b) {
                return b.cx - b.r > 20.4 && b.cx + b.r < 32.6;
            }).concat(
                massif(-14, 38, 10, 2.5, 5),
                massif(68, 34, 10, 2.5, 5),
                [hill(39, 9, 4.2, 0.9), hill(13, 66, 4.0, 0.7)]
            );
            var g = carve(scoop(land.pads, { seed: 9882 }), field);
            var brook = burn([[59, 36], [52, 33.5], [45.5, 30.5], [39.5, 28], [34.5, 28.5], [31, 33],
                              [29.5, 40], [29.0, 47], [29.6, 54], [30.2, 59], [29.2, 65], [29.8, 72]], 1.75, 2.2, 9883);
            var streams = [pond(g, brook, { freeboard: 0.5 })];
            var wet = clearOf(brook, 1.0);
            var green = coast(inlay(g, 43, 56.5, 6.2, grn, 5.0), 0.07, 9884);
            sculptGreen(g, green, [
                terrace(45.2, 58.6, 1.6, 3.4, 0.26),         // the top tier, back left: the pin
                spine(37.6, 50.9, 48.6, 51.1, 2.4, -0.15),   // the false front
                knob(41.6, 63.6, 2.6, -0.2)                  // the hollow past the back
            ]);
            // Its pinnacles are turned off the waterfall's lip.
            var fallRock = basalt(56, 62, 6.4, 6.8, 12.6, 14, 0);
            return hak({
                name: 'Two Valleys', par: 4,
                blurb: 'The green is round the corner to the left, behind the rock. Land your drive on the great drum and it throws the ball over the brook. Or go over the rock yourself, and mind the water where a full drive runs out.',
                pads: g.concat(spurTop,
                    basalt(45, 7, 6.8, 6.2, 11.4, 13),
                    fallRock, [
                    taiko(TAIKO),
                    inlay(g, 8.2, 32.4, 1.6, snd, 2.0),
                    inlay(g, 17.0, 33.4, 1.5, snd, 1.9),
                    inlay(g, 19.5, 48, 1.4, snd, 1.2),
                    green,
                    inlay(g, 48.4, 49.3, 1.7, snd, 1.2),
                    inlay(g, 35.0, 57.0, 1.2, snd, 1.8),
                    inlay(g, 47.0, 64.0, 1.4, snd, 1.0)
                ]),
                // L-shaped boundary wrapping the north leg and east valley.
                fence: [
                    { x: -2, z: -10, w: 30, d: 76 },
                    { x: 24, z: 16, w: 32, d: 52 }
                ],
                water: streams,
                decor: [
                    toro(7.5, -4.5, { yaw: 0 }),
                    toro(16.5, -4.5, { yaw: 0 }),
                    torii(13.0, 17.0, { yaw: 0 }),
                    torii(4.5, 46, { yaw: Math.PI / 2 }),
                    spill(fallRock, { yaw: -Math.PI / 2, w: 1.8 }),
                    shrine(43, 66.5, { yaw: Math.PI }),
                    pagoda(8, 65, { yaw: 0.5 })
                ],
                extra: [].concat(
                    thicket([[25, 34, 2.6, 3.2, 8], [26.5, 15, 2.5, 2.6, 6], [25.6, 51, 1.7, 7.0, 12]], 9885, { gap: 1.5, still: true, clear: wet }),
                    forest(-4, 34, 2.4, 18, 10, 9887, { fir: true, gap: 2.5 }),
                    forest(58, 34, 2.4, 16, 9, 9889, { fir: true, gap: 2.5, clear: wet }),
                    forest(15, 68, 5, 2.4, 6, 9891, { gap: 2.4, clear: wet }),
                    crags(34, 18, 1.2, 3, 9893, { s: 1.1, h: 0.8 }),
                    crags(21, 56, 1.1, 2, 9895, { s: 1.0, h: 0.7 })
                ),
                // The first look is up the near valley, not into the spur that hides the flag.
                aim: { x: TAIKO.x, z: TAIKO.z },
                tee: { x: 12, z: -3.5 }, cup: { x: 45.2, z: 58.6 }
            });
        })(),

        (function () {
            /* 6. The Summit Shrine (Par 5, 64 × 104, flared amphitheatre).
               The grand closer: through a crimson torii gate into a huge
               volcanic amphitheatre with three ways to the sacred summit bowl
               green. Hug the tighter west crag trail, sweep wide along the
               east terrace, or leap boldly onto the volcanic island standing
               in the deep central caldera lake. */
            var isle = butte(32, 41, 7.6, 8.6, 2.5, { wild: 0.08, facets: true });
            var land = commons(0, [
                [{ d: 6, y: 4.2 },    [24, rgh], [16, fwy], [24, rgh]],
                [{ d: 5, sz: -0.44 }, [64, rgh]],
                [11,                  [8, rgh], [48, fwy], [8, rgh]],
                [42,                  [5, rgh], [11, fwy], [31, rgh], [12, fwy], [5, rgh]],
                [10,                  [8, rgh], [48, fwy], [8, rgh]],
                [{ d: 8, sz: 0.25, reach: [1.4, 1] },  [64, rgh]],
                [18,                  [64, rgh]],
                [4,                   [64, rgh]]
            ], { m: 14, multi: true });
            var field = ring(32, 90, 9.9, 3.8, 1.35, 11).concat(
                massif(-16, 46, 10, 2.8, 5),
                massif(80, 46, 10, 2.8, 5),
                [hill(15, 78, 3.4, 0.45), hill(49, 78, 3.4, 0.45)]
            );
            var g = carve(scoop(land.pads, { seed: 9901 }), field);
            var gorgeTarn = mere(31.5, 43, 10.6, 15.6, 5.6, 9903);
            var lake = pond(g, gorgeTarn);
            var wet = clearOf(gorgeTarn, 1.0);
            var summitCrags = [
                basalt(-9, 44, 7.6, 13, 14.2, 15),
                basalt(73, 44, 7.6, 13, 14.2, 16),
                basalt(14, 106, 8.6, 6.8, 13.6, 17),
                basalt(50, 106, 8.6, 6.8, 13.6, 18)
            ];
            return hak({
                name: 'The Summit Shrine', par: 5,
                blurb: 'Three roads to a sacred summit bowl: the tighter west crag trail, the wide east terrace, or the bold island leap through the heart of the gorge.',
                pads: g.concat([
                    isle,
                    lay(isle, 32, 41, 4.9, 5.6, 'fairway')
                ],
                    summitCrags[0], summitCrags[1], summitCrags[2], summitCrags[3], [
                    inlay(g, 12, 54, 1.4, snd, 1.2),
                    inlay(g, 52, 52, 1.5, snd, 1.3),
                    inlay(g, 24, 70, 1.4, snd, 1.2),
                    inlay(g, 40, 70, 1.4, snd, 1.2),
                    // The summit: a dome in the bottom of the bowl, the pin on top of it.
                    tourGreen(g, 32, 90, 5.7, 5.0, { seed: 9921, wild: 0.04, bumps: [terrace(32.6, 90.8, 1.6, 3.8, 0.29)] })
                ]),
                // Grand amphitheatre boundary: narrows at the torii gate and summit shrine, opens wide around the twin flanks.
                fence: [
                    { x: 18, z: -2, w: 28, d: 16 },
                    { x: -2, z: 12, w: 68, d: 66 },
                    { x: 10, z: 76, w: 44, d: 28 }
                ],
                water: [lake],
                decor: [
                    toro(26.5, 2.5, { yaw: 0 }),
                    toro(37.5, 2.5, { yaw: 0 }),
                    torii(32, 23, { yaw: 0, scale: 1.35 }),
                    torii(20, 74, { yaw: 0.25 }),
                    torii(44, 74, { yaw: -0.25 }),
                    toro(22.6, 78.6, { yaw: 0 }),
                    toro(41.4, 78.6, { yaw: 0 }),
                    pagoda(12, 88, { yaw: 0.35 }),
                    shrine(32, 103.5, { yaw: Math.PI, scale: 1.25 }),
                    boat(23, 52, { yaw: 0.6 })
                ],
                extra: offCrags([].concat(
                    forest(-4.5, 26, 2.6, 12, 8, 9905, { fir: true, gap: 2.5 }),
                    forest(68.5, 26, 2.6, 12, 8, 9907, { fir: true, gap: 2.5 }),
                    forest(-4.5, 68, 2.6, 14, 9, 9909, { fir: true, gap: 2.5 }),
                    forest(68.5, 68, 2.6, 14, 9, 9911, { fir: true, gap: 2.5 }),
                    forest(11, 95, 3.8, 3, 5, 9913, { gap: 2.4 }),
                    forest(53, 95, 3.8, 3, 5, 9915, { gap: 2.4 }),
                    crags(17.5, 31, 1.2, 3, 9917, { s: 1.1, h: 0.8 }),
                    crags(46.5, 31, 1.2, 3, 9919, { s: 1.1, h: 0.8 })
                ), summitCrags),
                tee: { x: 32, z: 3 }, cup: { x: 32.7, z: 90.9 }
            });
        })()
    ]; };

    /* The kinds of golf, and the picker's tabs over them.

       Three kinds and two tabs (the owner, v1.236.0: fewer categories —
       "world, mini golf, long game", with mini golf split in two). Classic
       mini golf is the ground sitting still and a lane to read: rails,
       ramps, ledges and carries. Adventure is everything where the course
       plays back — a machine to time (blades, gates, bumpers, bells) or a
       floor or a ball that will not behave (ice, belts, launch pads, pipes,
       other gravities). It used to be two kinds, crazy and adventure; most
       players could not have told you which of the two a windmill was.

       A kind is what the draw, the showcase and the stars count by, and what
       a course is filed under (`course.group`). A tab is what the picker
       shows: Mini golf holds two kinds, and draws them as two shelves under
       one heading each; Long game holds one. */
    G3.COURSE_GROUPS = [
        {
            id: 'mini', name: 'Classic', icon: '\u2691',
            tint: '#7dd3fc',
            blurb: 'Lanes, rails, ramps and carries, and nothing on them moves but the ball. Where the pace is learned.'
        },
        {
            id: 'adventure', name: 'Adventure', icon: '\u2735',
            tint: '#fbbf24',
            blurb: 'Windmills, gates, bumpers and bells to time; ice, belts, launch pads, pipes, optics and instruments. The course plays back.'
        },
        {
            id: 'long', name: 'Long game', icon: '\u2197',
            tint: '#86efac',
            blurb: 'Full-size holes and no fences on any of them. Two shots to most greens, and a line of stakes where the course stops.'
        }
    ];

    /* Sub-shelf inside Long game for real-world courses (`course.real = true`,
       kept in `group: 'long'` so swing style and star counts stay intact; the
       quests give them a line of their own, `questLine('real')`). */
    G3.REAL_SHELF = {
        id: 'real', name: 'Real courses', icon: '\u2316',
        tint: '#a3e635',
        blurb: 'Real Swedish courses traced from laser scans and survey maps, played on one shared piece of ground.'
    };

    /* The clubs the real courses belong to, one pin each on the Real courses
       map (realmap.js; game.js → drawRealMap). A course names its club with
       `club`; a club with several courses (Tyresö's two nines) is one pin
       with a card for each. `lat`/`lon` are WGS 84 degrees — the clubhouse or
       the first tee, which at this scale are the same place — and `region`
       is what a player would call the area. REAL-COURSES.md → "Putting a
       club on the map" is the checklist for a new one. */
    G3.REAL_CLUBS = [
        {
            id: 'sveg', name: 'Svegs GK', place: 'Byvallen, Sveg', region: 'Härjedalen',
            lat: 62.0220, lon: 14.4623   // tee 1, SWEREF 99 TM N 6876750 E 471859
        },
        {
            id: 'tyreso', name: 'Tyresö Golf', place: 'Alec\'s Golf, Tyresö', region: 'Stockholm',
            lat: 59.2503, lon: 18.2348   // SWEREF 99 TM N 6572400 E 684449
        }
    ];
    /* The real place behind each club, for its page in the picker, by club id
       (a club that is `of` another is told in that one's). `facts` is one
       line, `text` a few sentences of our own, `site` the club's own
       website. Only what a source says: REAL-COURSES.md → "The club's page"
       lists them. */
    G3.CLUB_NOTES = {
        sveg: {
            facts: 'Opened 1995 \u00b7 Designed by Evert Gr\u00e4ngzell', site: 'https://www.svegsgk.se/',
            text: 'A hilly forest nine that the landowners built on their own ground at Byvallen. When the club was about to fold in 2018, they decided to keep the course going themselves.'
        },
        tyreso: {
            facts: 'First nine 1997 \u00b7 All eighteen 2007', site: 'https://tyresogolf.se/',
            text: 'Alec\'s Golf began in 1969 on a closed-down racecourse at Ulriksdal, on the other side of Stockholm. In Tyres\u00f6 it built a course of its own through park and forest: short on the card, with water in all the wrong places.'
        },
        vreta: {
            facts: 'Opened 1990 \u00b7 Designed by Sune Linde', site: 'http://vkgk.se/',
            text: 'The clubhouse started life as a grain store, and the village is named after a medieval convent. The club has 27 holes and a short course. These are the first eighteen.'
        },
        vardsberg: {
            facts: 'Opened 1999 \u00b7 Designed by Erling Sandberg', site: 'https://www.vardsbergsgk.se/',
            text: 'A small club on the plain east of Link\u00f6ping, formed in 1997. It has nine holes and means to: the club sees nine as the golf of the future.'
        },
        linkoping: {
            facts: 'Club formed 1945 \u00b7 Opened 1949', site: 'https://www.linkopingsgk.se/',
            text: 'An old parkland course almost in the middle of town, opened by Prince Bertil. The European Tour came here twice for the Scandinavian Enterprise Open: Seve Ballesteros won in 1981 and Bob Byman in 1982.'
        },
        landeryd: {
            facts: 'Masters 1990 \u00b7 Classic 1992 \u00b7 Vesterby 2006', site: 'https://www.landeryd.se/',
            text: 'One of the largest golf clubs in Sweden, with three eighteens on two sites. Masters and Classic share the home ground at Bogestad. Vesterby, a links-style course by Johan Benestam further south, went bankrupt soon after it opened, and Landeryd\'s members voted to buy it.'
        },
        ada: {
            facts: 'Opened 2003 \u00b7 Designed by Rolf Collijn', site: 'https://www.adagolf.se/',
            text: 'The course lies in what used to be \u00c5da manor\'s game park, where wild boar, deer and mouflon sheep were kept. These days there is a fence round it to keep the boar off it. Water comes into play on ten of the eighteen holes.'
        },
        umea: {
            facts: 'Club formed 1954 \u00b7 27 holes', site: 'https://www.umgk.se/',
            text: 'One of the oldest clubs in Norrland, on L\u00f6v\u00f6n by Holmsund, near the sea. There are three nines, blue, yellow and red, and which two make up the eighteen changes from week to week. These are the blue and the yellow.'
        },
        loftahammar: {
            facts: 'Club formed 2004 \u00b7 Designed by Peter Fj\u00e4llman', site: 'https://www.loftahammarsgk.se/',
            text: 'A full-length nine through hilly forest and parkland by the sea north of V\u00e4stervik. Go round twice and it is a par 72. The clubhouse is from 2014.'
        },
        atvidaberg: {
            facts: 'Club formed 1954 \u00b7 Rebuilt 2000 by Peter Nordwall', site: 'http://www.villabaro.se/',
            text: 'A hilly park course among oaks at the Villa Baro hotel, on the shore of Bysj\u00f6n. The holes have names. The first and the tenth are called after barons, and the eleventh is Gruvan, the mine.'
        },
        vidbynas: {
            facts: 'Opened 2004 \u00b7 Designed by Brian Curley and Lee Schmidt', site: 'https://vidbynasgolf.se/',
            text: 'Two eighteens on the estate at Vidbyn\u00e4s in Nykvarn, by an American pair of architects. South is the open one, all tall grass and big, deep bunkers. North climbs through hilly forest. South was closed for a while to have all its greens rebuilt. This is the course as it was before that.'
        },
        mariestad: {
            facts: 'Club formed 1975 \u00b7 All eighteen since 1984', site: 'https://www.mariestadsgk.se/',
            text: 'A park course in the woods on the shore of V\u00e4nern, the biggest lake in Sweden, four kilometres west of Mariestad. The club laid it out itself, on land it first rented from the prison service. It was fifteen holes for a year before the last three were ready.'
        },
        drottningholm: {
            facts: 'Club formed 1959 \u00b7 Designed by Rafael Sundblom and Nils Sk\u00f6ld', site: 'https://kdrgk.se/',
            text: 'The course on Lov\u00f6n, a short walk from the palace where the royal family lives. Jack Nicklaus came for the Volvo Open in 1970 and lost to Jean Gara\u00efalde of France. Johan Benestam rebuilt it between 2010 and 2012. The front nine is open country, and the back nine goes into the trees.'
        },
        knistad: {
            facts: '18 holes \u00b7 Designed by Jeremy Turner', site: 'https://www.knistad.se/',
            text: 'The holes go round a yellow wooden manor outside Sk\u00f6vde, with a clock in a little tower on its roof. The estate goes back to the 1300s. These days the manor is a hotel, and you check in for golf and for dinner at the same door.'
        },
        omberg: {
            facts: 'Opened 2002 \u00b7 Designed by Pierre Fulke and Bengt Lorichs', site: 'https://www.ombergsgolfresort.se/',
            text: 'Before the golf this was a military firing range, on the shore of V\u00e4ttern below Omberg. One shell is said to be still stuck in a tree out on the course.'
        },
        bastad: {
            facts: 'Opened 1930 \u00b7 Designed by Hawtree & Taylor', site: 'https://www.bgk.se/',
            text: 'Ludvig Nobel, hotel owner and nephew of Alfred, used to send his British guests to Falsterbo by taxi for their golf. Then he had a course built at home. It was the second eighteen-hole course in Sweden.'
        },
        sonnertorp: {
            facts: 'Opened 2001 \u00b7 Designed by Tommy Nordstr\u00f6m', site: 'https://www.sonnertorpgolf.se/',
            text: 'Twelve holes, not nine or eighteen, on open heath in the middle of the Bj\u00e4re peninsula. It has a Scottish feel, plenty of wind, and a view from Falkenberg to Kullaberg.'
        },
        appelgarden: {
            facts: 'Closed 2024 \u00b7 Now disc golf', site: 'https://www.appelgarden.se/',
            text: 'The name means the apple orchard. The last round of golf was played here in April 2024, and a year later it reopened for disc golf. This is the only place you can still play it with a ball: the course as it was in 2020.'
        },
        falsterbo: {
            facts: 'Club formed 1909 \u00b7 Eighteen holes since 1930', site: 'https://www.falsterbogk.se/',
            text: 'One of the few true links courses on the European mainland, at the very tip of Sweden. It lies round a lighthouse from 1796, inside a nature reserve. In autumn the birdwatchers come in crowds, because migrating birds gather here before the crossing.'
        }
    };
    /* How far a real course has been taken, as an icon chip the picker shows
       (1 Raw scan, 2 Refined, 3 Hand-tuned). Every real course carries
       `quality`; the club's pin shows its best. REAL-COURSES.md → "Quality"
       says what earns each tier. */
    G3.REAL_QUALITY = {
        1: { name: 'Raw scan', blurb: 'Untested automated import from Lantmäteriet\'s laser scan and OpenStreetMap — tees, greens, bunkers and hazards have not been checked yet.' },
        2: { name: 'Refined', blurb: 'Built from the laser scan, then refined against aerials and the club\'s guide: water, bunkers, trees and greens checked, not yet playtested.' },
        3: { name: 'Hand-tuned', blurb: 'Tuned hole by hole from the laser scan, the club\'s guide and photos, with owner layout input and playtest notes.' }
    };
    G3.realQuality = function (course) {
        var q = course && course.quality;
        return G3.REAL_QUALITY[q] ? q : 1;
    };
    /* A club the course pipeline baked (js/club-<id>.js, written by
       tools/auto-course.mjs) registers itself here: its pin, and a course
       for each part of it (a front and a back nine), each built on first
       use from the one shared ground (autoGround). Called after this file
       has run, by the club's own script. */
    G3.AUTO_GROUNDS = {};
    G3.addAutoClub = function (meta, ground) {
        var id = meta.club.id;
        // clubs.js registers a club without its ground; the club's own file
        // brings that when it is fetched (loadClub).
        if (ground) {
            ground.name = meta.short || meta.club.name;
            // The tees' and greens' banks (tools/bake-banks.py), a signed byte a point.
            (ground.fine || []).forEach(function (g) {
                if (!g.b64) return;
                var bin = atob(g.b64);
                g.h = new Float32Array(bin.length);
                for (var i = 0; i < bin.length; i++) g.h[i] = (bin.charCodeAt(i) << 24 >> 24) * g.q;
                delete g.b64;
            });
            G3.AUTO_GROUNDS[id] = ground;
        }
        if (!G3.realClub(id)) G3.REAL_CLUBS.push(meta.club);
        meta.courses.forEach(function (c) {
            if (G3.COURSES.some(function (k) { return k.id === c.id; })) return;
            G3.COURSES.push(lazyCourse({
                id: c.id, group: 'long', name: c.name, blurb: c.blurb, theme: meta.theme,
                real: true, club: id, quality: meta.quality || 1, flag: c.flag,
                holeCount: c.holes[1] - c.holes[0] + 1
            }, function () {
                var out = [];
                for (var i = c.holes[0] - 1; i < c.holes[1]; i++) out.push(autoHole(id, c.id, i));
                return out;
            }));
        });
    };
    G3.realClub = function (id) {
        for (var i = 0; i < G3.REAL_CLUBS.length; i++) if (G3.REAL_CLUBS[i].id === id) return G3.REAL_CLUBS[i];
        return null;
    };

    /* The picker's shelves of courses, one tab each. `kinds` are the
       COURSE_GROUPS ids a tab shows, in that order. */
    G3.COURSE_TABS = [
        {
            id: 'minigolf', name: 'Mini golf', icon: '\u2691',
            tint: '#7dd3fc', kinds: ['mini', 'adventure'],
            blurb: 'Played with a putter. Classic lanes to read, and adventure courses that play back.'
        },
        {
            id: 'long', name: 'Long game', icon: '\u2197',
            tint: '#86efac', kinds: ['long'],
            blurb: 'Full-size holes and no fences on any of them. Two shots to most greens, and a line of stakes where the course stops.'
        }
    ];

    /* The tab a kind is shown under, or null. */
    G3.tabOfKind = function (kindId) {
        for (var i = 0; i < G3.COURSE_TABS.length; i++) {
            if (G3.COURSE_TABS[i].kinds.indexOf(kindId) >= 0) return G3.COURSE_TABS[i];
        }
        return null;
    };

    /* The picker's last tab, and the only one that is not a shelf of courses:
       the draw itself. It is described here, beside the kinds, because
       the picker dresses every tab out of the same four fields — mark, name,
       tint, blurb — and the one tab whose colour and wording lived in game.js
       would be the one that drifted away from the rest of the row.

       `id` is deliberately not a group any course belongs to: nothing filters
       by it, `coursesInGroup('shuffle')` is empty on purpose, and the count on
       the tab is how many courses the current mode could hand you rather than
       how many are filed under it. The mark is the shuffle arrows rather than
       a die for the same reason the "Anything" chip is not one — see
       SHUFFLE_MODES below. */
    G3.SHUFFLE_GROUP = {
        id: 'shuffle', name: 'Surprise me', icon: '\u21C4',
        tint: '#c4b5fd',
        blurb: 'Let the picker choose. Say what it is allowed to draw from, and whether it keeps drawing at the end of every round.'
    };

    /* Build Curio Hall and the long courses once, on first use. Reading
       the catalogue or dealing a demo should not build the other courses. */
    function lazyCourse(c, buildHoles) {
        // Reading .holes.length also built the entire terrain. The demo,
        // score totals and draws only need the size of each scorecard.
        c.holeCount = c.holeCount || 6;
        var isMini = C.MINI_GROUPS.indexOf(c.group) >= 0;
        Object.defineProperty(c, 'holes', {
            get: function () {
                var hs = buildHoles();
                if (isMini) hs.forEach(function (h) { h.mini = true; });
                Object.defineProperty(c, 'holes', {
                    value: hs, writable: true, enumerable: true, configurable: true
                });
                return hs;
            },
            enumerable: true,
            configurable: true
        });
        return c;
    }

    /* ── a real course's ground, fetched when it is first wanted ──

       The game's page carries clubs.js (written by tools/club-index.mjs): the
       pins, names and pars. The ground itself is 70 to 160 KB a club, and is
       fetched by loadClub the first time the club is played or its plan is on
       screen. Pages that load the ground files outright (the tests, the
       turntable, the tools) have it already, and clubReady says so. Reading
       `course.holes` before then would build the course on no ground, so
       anything that may meet a real course asks clubReady first. */
    function groundOf(club) {
        return club === 'sveg' ? G3.SVEG_GROUND : club === 'tyreso' ? G3.TYRESO_GROUND : G3.AUTO_GROUNDS[club];
    }
    G3.clubReady = function (course) {
        return !(course && course.real) || !!groundOf(course.club);
    };
    var clubLoads = {};
    G3.loadClub = function (course, done) {
        if (G3.clubReady(course)) { done(true); return; }
        var id = course.club, file = G3.CLUB_FILES && G3.CLUB_FILES[id];
        if (!file || typeof document === 'undefined') { done(false); return; }
        if (clubLoads[id]) { clubLoads[id].push(done); return; }
        var waiting = clubLoads[id] = [done], el = document.createElement('script');
        function end() {
            delete clubLoads[id];
            var ok = G3.clubReady(course);
            if (!ok) el.remove();               // a dropped download may be asked for again
            waiting.forEach(function (fn) { fn(ok); });
        }
        el.onload = el.onerror = end;
        el.src = 'js/' + file + '?v=' + G3.VERSION;
        document.head.appendChild(el);
    };
    // Names and pars without materializing the course. Tools that already
    // have the ground can use the holes directly without loading clubs.js.
    G3.courseCard = function (course) {
        if (course && course.isMix) {
            return course.from.map(function (r, i) { return G3.courseCard(course.homes[i])[r.index]; });
        }
        return G3.COURSE_CARDS && G3.COURSE_CARDS[course.id] || course.holes;
    };
    // A course's par, without forcing lazy courses or real grounds to build.
    G3.coursePar = function (course) {
        if (typeof course.par === 'number') return course.par;
        return G3.courseCard(course).reduce(function (total, h) { return total + h.par; }, 0);
    };

    G3.courseBuilt = function (course) {
        if (!course) return false;
        var desc = Object.getOwnPropertyDescriptor(course, 'holes');
        return !!(desc && desc.value);
    };

    G3.holeCount = function (course) {
        return course.holeCount || course.holes.length;
    };

    G3.COURSES = [
        lazyCourse({
            id: 'seaside',
            group: 'mini',
            name: 'Seaside Green',
            blurb: 'Six flat, classic holes by the sea, each one harder than the last. Learn the pace here.',
            theme: 'seaside',
            par: 19
        }, seaside),
        lazyCourse({
            id: 'halfmoon',
            group: 'mini',
            name: 'Half Moon Park',
            blurb: 'Half moons to ride at the top of the slope, a boat and a raft on the lake, somebody’s bowls on the green, and a mole in the lawn.',
            theme: 'park',
            par: 18
        }, halfmoon),
        lazyCourse({
            id: 'quarry',
            group: 'mini',
            name: 'Quarry Ridge',
            blurb: 'Ramps, ledges, banks and walls, and a long way down off most of them. Height, both ways.',
            theme: 'quarry',
            par: 18
        }, quarry),
        lazyCourse({
            id: 'tidewater',
            group: 'mini',
            name: 'Tidewater Reach',
            blurb: 'Water where the fairway should be. Fly it, skip across it, or let a wave do the work.',
            theme: 'lagoon',
            par: 18
        }, tidewater),
        lazyCourse({
            id: 'works',
            group: 'adventure',
            name: 'Windmill Works',
            blurb: 'Everything moves. Nothing waits.',
            theme: 'works',
            par: 18
        }, works),
        lazyCourse({
            id: 'parlour',
            group: 'adventure',
            name: 'Pinball Parlour',
            blurb: 'A table, not a course. Play off the posts, because there is no line past them.',
            theme: 'arcade',
            par: 18
        }, parlour),
        lazyCourse({
            id: 'clockwork',
            group: 'adventure',
            name: 'Clockwork Court',
            blurb: 'Bars, bells and a cup that moves with the clock, each machine running at its own rate. Timing is the whole of it.',
            theme: 'clockwork',
            themes: ['clockwork', 'clockwork', 'clockwork', 'clockwork', 'clockwork', 'midnight'],
            par: 18
        }, clockwork),
        lazyCourse({
            id: 'icehouse',
            group: 'adventure',
            name: 'Icehouse Yard',
            blurb: 'Nothing stops. Six holes where the only question is where you want to run out of speed.',
            theme: 'icehouse',
            par: 18
        }, icehouse),
        lazyCourse({
            id: 'cinder',
            group: 'adventure',
            name: 'Cinder Cone',
            blurb: 'Launch pads, belts, a little planet, a loop and a lake of lava on the side of a mountain. The floor decides; you only decide how hard, and when.',
            theme: 'volcano',
            par: 18
        }, cinder),
        lazyCourse({
            id: 'apogee',
            group: 'adventure',
            name: 'Apogee Yard',
            blurb: 'Six holes on the moon, at seven tenths of the weight. The ball flies further and hangs longer; the ground is the same ground.',
            theme: 'lunar',
            par: 18
        }, apogee),
        lazyCourse({
            id: 'orbital',
            group: 'adventure',
            name: 'Every Way Up',
            blurb: 'Six holes on a station in orbit. Putt up a wall, over a hump and through the fans, ride a flying saucer and blast through the invaders.',
            theme: 'station',
            par: 18
        }, orbital),
        lazyCourse({
            id: 'rift', group: 'adventure', name: 'Rift Golf',
            blurb: 'Cross the ruins of a celestial observatory, from the first eclipse to the last light.',
            theme: 'station', par: 18
        }, riftGolf),
        /* The best six of the three Freeform courses (the owner, v1.356.0:
           "from prism, fractal and encore, combine into the best 6 course
           ones (and you can archive the rest)"; "I don't think any of the
           map except the 'record player' was a fun or good map. Xylophone
           could have been?"; Prism, 7/10, "the only map that have been fun
           and interesting … consolidate the best into a adventure golf").
           One course, three rooms, each hole keeping its own room's look
           (`themes`): the stage (Xylophone, Record Player), the glass
           pavilion (Prism, Lighthouse), the garden of mathematics (The Vault,
           kept at fun 5 in batch 7's copy, and Space Filler, made a par four
           for it). Fractal Gardens, Prism Pavilion and Encore Hall are
           archived: their holes are still built above (`fractal`, `prism`,
           `encore`), only no longer listed. RATINGS.md has every score. */
        lazyCourse({
            id: 'curio',
            group: 'adventure',
            name: 'Curio Hall',
            blurb: 'Six curiosities in three halls: a record and a xylophone in the music room, a prism and a lighthouse in the hall of light, two turning lily pads and a vanishing bridge in the water garden. A bold line and a safe one on every hole.',
            theme: 'stage',
            themes: ['stage', 'stage', 'prism', 'prism', 'dream', 'dream'],
            par: 17
        }, curio),
        lazyCourse({
            id: 'chain',
            group: 'adventure',
            name: 'Chain Reaction',
            blurb: 'Giant toys on a playroom floor. Knock one domino over and the rest is up to the machine: bridges fall, a seesaw throws, a cannon fires. Get the first putt right and it does the whole hole for you.',
            theme: 'playroom',
            par: 14
        }, chainReaction),
        lazyCourse({
            id: 'parkland',
            group: 'long',
            name: 'Ashdown Park',
            blurb: 'The long game: fairway, rough, sand and trees. No fence anywhere — the country carries on past the stakes.',
            theme: 'parkland',
            par: 23
        }, parkland),
        lazyCourse({
            id: 'whinstone',
            group: 'long',
            name: 'Whinstone Links',
            blurb: 'Open country, no fences, rolling ground. Aim at the flat parts.',
            theme: 'links',
            par: 24
        }, whinstone),
        lazyCourse({
            id: 'dunmore',
            group: 'long',
            name: 'Dunmore Heath',
            blurb: 'Narrow fairways on an open hillside. Miss one and the heather has you; miss it badly and the heath does.',
            theme: 'heath',
            par: 24
        }, dunmore),
        lazyCourse({
            id: 'redstone',
            group: 'long',
            name: 'Redstone Canyon',
            blurb: 'Six holes stood on the canyon\'s own walls, with the floor far below them out of play. Carry the drop, play along the rim, climb the benches — a different question on every one.',
            theme: 'canyon',
            par: 25
        }, redstone),
        lazyCourse({
            id: 'hoodoo',
            group: 'long',
            name: 'Hoodoo Bend',
            blurb: 'The trick shot course. Every hole asks for a shot that is not straight: bend it round the rock, stop it dead, or take the long way.',
            theme: 'hoodoo',
            par: 23
        }, hoodoos),
        lazyCourse({
            id: 'bellwater',
            group: 'long',
            name: 'Bellwater',
            blurb: 'The puzzle course. Every hole has a bell, and a ball that hits it changes the hole: gates open, gates shut, and there is something on the bottom of the lake.',
            theme: 'mere',
            par: 21
        }, bellwater),
        lazyCourse({
            id: 'keys',
            group: 'long',
            name: 'Coral Keys',
            blurb: 'Six holes across a lagoon, and no fairway between the islands — only the next island. Every shot is a carry.',
            theme: 'lagoon',
            par: 24
        }, coral),
        lazyCourse({
            id: 'alpine',
            group: 'long',
            name: 'Alpenglow Pass',
            blurb: 'Six holes on a mountainside: off granite crags, up to a shelf under the snow, down a valley over the glacier stream, across a tarn and along a ridge.',
            theme: 'alpine',
            par: 24
        }, alpine),
        lazyCourse({
            id: 'emberwood',
            group: 'long',
            name: 'Emberwood Vale',
            blurb: 'The park in October, and the longest course on the shelf: three par fives, two fairways, a switchback round the woods and a lake to drive over from the top of the hill.',
            theme: 'autumn',
            par: 26
        }, emberwood),
        lazyCourse({
            id: 'blossom',
            group: 'long',
            name: 'Blossom Brook',
            blurb: 'Spring, and the cherry trees out. Two brooks to stop short of, four terraces to climb, a green on a peninsula, a long downhill slide into a pond, two lakes to zigzag between and a green in a bowl.',
            theme: 'spring',
            par: 25
        }, blossom),
        lazyCourse({
            id: 'lyngvik',
            group: 'long',
            name: 'Lyngvik Links',
            blurb: 'Six holes on one piece of links, side by side the way a real course is. You can see the next hole from this one, and a wild drive finishes on it — out of bounds is only the edge of the property.',
            theme: 'nordic',
            par: 23
        }, lyngvik),
        lazyCourse({
            id: 'hakone',
            group: 'long',
            name: 'Hakone Peaks',
            blurb: 'Six sweeping Japanese highland holes across volcanic ridges, basalt gorges and caldera lakes — with split fairways, island shortcuts and mountain shrines on every hole.',
            theme: 'hakone',
            par: 26
        }, hakone),
        /* Real courses, traced from the ground and the clubs' own guides.
           `real` lets each hold its own hole count. README → "Home Turf". */
        lazyCourse({
            id: 'sveg',
            group: 'long',
            name: 'Svegs GK',
            blurb: 'Nine holes at Byvallen in Härjedalen. Over a blind meadow crest, through the Scots pines and home to the red clubhouse.',
            theme: 'sveg',
            real: true,
            club: 'sveg', holeCount: SVEG.holes.length,
            quality: 3
        }, sveg),
        lazyCourse({
            id: 'tyreso',
            group: 'long',
            name: 'Tyresö Front 9',
            blurb: 'Holes 1–9 (par 32) at Alec\'s Golf / Tyresö Golf, baked from Lantmäteriet\'s laser scan. From the clubhouse pond down Fnyskbäcken, over the ditches and home to the horseshoe bunker.',
            theme: 'tyreso',
            real: true,
            club: 'tyreso', holeCount: 9,
            quality: 2
        }, tyreso),
        lazyCourse({
            id: 'tyreso-back',
            group: 'long',
            name: 'Tyresö Back 9',
            blurb: 'Holes 10–18 (par 33) on the shared Tyresö Golf estate: a 414 m par 5 up Fnyskbäcken, tight northern woodland corridors, and the signature peninsula 18th across the C-shaped pond.',
            theme: 'tyreso',
            real: true,
            club: 'tyreso', holeCount: 9,
            quality: 2
        }, tyresoBack)
    ];

    /* Which game a hole belongs to, on the hole itself — the showcase deals
       holes out of their courses into a round of its own, so the course is
       not there to be asked once a hole is being played. Classic and
       adventure mini golf are one game played with one bag
       (CONFIG.MINI_BAG); the long game is another. See G3.bagFor. */
    G3.COURSES.forEach(function (c) {
        if (C.MINI_GROUPS.indexOf(c.group) < 0) return;
        var desc = Object.getOwnPropertyDescriptor(c, 'holes');
        if (desc && desc.get) return; // lazyCourse tags h.mini when materialized
        c.holes.forEach(function (h) { h.mini = true; });
    });

    /* The courses of one group, in the order they are written above. */
    G3.coursesInGroup = function (groupId) {
        return G3.COURSES.filter(function (c) { return c.group === groupId; });
    };

    /* A kind by its id, or null. The picker needs the *name* of a group it
       only holds the id of — "same kind" says which kind out loud. */
    G3.groupById = function (groupId) {
        for (var i = 0; i < G3.COURSE_GROUPS.length; i++) {
            if (G3.COURSE_GROUPS[i].id === groupId) return G3.COURSE_GROUPS[i];
        }
        return null;
    };

    /* The one after this, wrapping round the end of the whole list — what a
       finished round offers next. */
    G3.nextCourseId = function (id) {
        for (var i = 0; i < G3.COURSES.length; i++) {
            if (G3.COURSES[i].id === id) return G3.COURSES[(i + 1) % G3.COURSES.length].id;
        }
        return G3.COURSES[0].id;
    };

    /* ── the main quest: every course of a kind, in order ────────────────

       The owner (v1.292.0): "when you finish a course you should get the
       option to start the next one in the line — a main quest mode where
       you do all the courses in order per type". A line is a kind's courses
       in the order the picker files them (the playtest is nobody's quest);
       a course is done once a round of it has been finished. The quest of a
       kind is the first course in its line not done yet, and once every one
       is, the line starts again from the top.

       The real courses are a line of their own, `real`, though they are filed
       under the long game (the owner, 2026-12-22: "promote the real courses to
       be the main game mode"). Only the ones the picker shows are on it, never
       a quality-1 raw scan, and a club that is a single course goes before the
       clubs of two nines: that keeps a club's nines side by side when the main
       quest takes them two at a time. */
    G3.questLine = function (group) {
        if (group === G3.REAL_SHELF.id) {
            var real = G3.COURSES.filter(function (c) { return c.real && G3.realQuality(c) >= 2; });
            var parts = function (c) { return real.filter(function (k) { return k.club === c.club; }).length; };
            return real.filter(function (c) { return parts(c) === 1; })
                .concat(real.filter(function (c) { return parts(c) > 1; }));
        }
        return G3.coursesInGroup(group).filter(function (c) { return !c.playtest && !c.real; });
    };
    G3.questDone = function (save, id) {
        var c = save && save.courses ? save.courses[id] : null;
        return !!(c && c.rounds > 0);
    };
    G3.questProgress = function (save, group) {
        var line = G3.questLine(group), done = 0, next = null;
        line.forEach(function (c) {
            if (G3.questDone(save, c.id)) done++;
            else if (!next) next = c;
        });
        return { line: line, done: done, total: line.length, next: next || line[0], complete: !next };
    };
    /* After a course, the one after it in its own line — the next kind's
       first after a line's last, and back round to the first kind's after
       the very last. The real courses go round among themselves. */
    G3.nextInLine = function (id) {
        var here = G3.courseById(id);
        if (here && here.id === id && here.real) {
            var real = G3.questLine(G3.REAL_SHELF.id);
            return real[(real.indexOf(here) + 1) % real.length].id;
        }
        var groups = G3.COURSE_GROUPS.map(function (g) { return g.id; }), flat = [];
        groups.forEach(function (g) { flat = flat.concat(G3.questLine(g)); });
        for (var i = 0; i < flat.length; i++) {
            if (flat[i].id === id) return flat[(i + 1) % flat.length].id;
        }
        return null;
    };

    /* ── shuffle: the course picked for you ──────────────────────────────

       The list is eighteen courses long and most players walk it in the order
       it is written, which is the order it was *built* in — Seaside Green
       first because it was the first one that existed. Shuffle is the other
       way through it: finish a round and the next course is drawn rather than
       chosen, and the reveal is half of it.

       The draw is a pure function of a mode, where you are standing and what
       the save file says, with the random source handed in — so the tests can
       hold the dice and this file never has to guess what a fair coin looks
       like. Everything that reads a DOM or a localStorage lives in game.js.

       Four modes, because "random" on its own answers the wrong question after
       the first few rounds. Who has just finished Windmill Works wants either
       more of the same or deliberately not-the-same, and who has played eleven
       of the eighteen wants one of the other four. */
    /* Each mode says three things, and the picker prints all three on the
       option itself rather than hiding any of them in a `title`: a phone has
       no hover, so a tooltip is not a shorter explanation — it is no
       explanation.

       `blurb` is what the mode does. `eased` is what it says instead once it
       has run out and widened, which is the honest half — a count that has
       fallen to nothing needs a sentence, not a zero. `blurbKind` is an extra
       clause the picker appends when it can fill it in; "same kind" is the one
       mode whose meaning moves with where you are standing, and naming the
       kind beats pointing at it. */
    G3.SHUFFLE_MODES = [
        {
            /* The first is the default, and it is the one the owner asked
               for by name: "a good way to random". Every kind of golf takes
               its turn, and inside the kind the dice lean towards what this
               save has played least (randomCourseId). The mark is the
               shuffle arrows the draw's own tab wears: a die is missing
               from the page's font, and the button beside these already
               carries one. */
            /* Its id is the old "anything"'s, which leaned the same way:
               a save that chose that keeps the same draw. */
            id: 'any', name: 'Smart shuffle', icon: '\u21C4', lean: true,
            blurb: 'Every kind of golf in turn, leaning towards what you have played least.',
            eased: 'Nowhere else to go \u2014 this draws from all of them.'
        },
        {
            /* …and the opposite of a smart one, also asked for by name:
               "or just full random". Kind first still, so the long game's
               six courses do not drown three classic ones, but nothing is
               weighed by the save. */
            id: 'luck', name: 'Pure luck', icon: '\u2733',
            blurb: 'Anything at all, and nothing weighed by what you have played.',
            eased: 'Nowhere else to go \u2014 this draws from all of them.'
        },
        {
            id: 'fresh', name: 'New to you', icon: '\u2726', lean: true,
            blurb: 'Only what you have never played.',
            eased: 'You have played all of it \u2014 this draws from what you have played least.'
        },
        {
            /* "or you have not 3 stars" (the owner). A course is done when
               every hole on it holds three; a world when its one hole does. */
            id: 'stars', name: 'Stars to win', icon: '\u2606', lean: true,
            blurb: 'Only what you have not won every star on yet.',
            eased: 'Every star won \u2014 this draws from all of it, played least first.'
        },
        {
            id: 'record', name: 'Beat a best', icon: '\u2605', lean: true,
            blurb: 'Only what you already hold a record on.',
            eased: 'No records to beat yet \u2014 this draws from all of them.'
        },
        {
            id: 'kind', name: 'Same kind', icon: '\u2261', lean: true,
            blurb: 'Stays with the kind of golf you are playing.',
            blurbKind: 'Right now that is %s.',
            eased: 'Nothing else of this kind \u2014 this draws from all of them.'
        }
    ];

    /* ── what the draw is drawn out of: the worlds as well ────────────────

       The World Tour's holes are a kind of golf the draw can reach for, beside
       the three the courses are filed under (the owner: "its missing the
       worlds here"). Each world is drawn as itself — a course of one hole,
       `world-<id>`, which is what the picker's own world cards play — so a
       draw can hand you a world exactly as it hands you a course.

       The kind is described here, with the others, because the draw's row of
       ticks dresses every kind out of the same fields; it is not in
       COURSE_GROUPS because nothing is *filed* under it — the worlds are
       portals.js's, which loads after this file, so the list is read when a
       draw is made rather than when this file runs. */
    G3.WORLDS_KIND = {
        id: 'worlds', name: 'Worlds', icon: '\u25CE', tint: '#dcc28a',
        blurb: 'The Multiverse\u2019s holes, each inside a world from Portals, one at a time.'
    };

    function worldList() {
        return G3.portals && G3.portals.WORLDS ? G3.portals.WORLDS : [];
    }

    /* Every kind the draw may reach for, in the order the picker prints them
       — the worlds first, as their tab is. */
    G3.drawKindList = function () {
        return (worldList().length ? [G3.WORLDS_KIND] : []).concat(G3.COURSE_GROUPS);
    };

    G3.drawKindById = function (id) {
        var all = G3.drawKindList();
        for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
        return null;
    };

    /* Everything a draw can hand out: a light entry per world (id, kind,
       name and its one hole — all the draw and its weights ever ask of a
       course) and then every course but somebody's playtest draft. */
    var worldEntries = null, worldsSeen = 0;
    G3.drawPool = function () {
        var ws = worldList();
        if (!worldEntries || worldsSeen !== ws.length) {
            worldsSeen = ws.length;
            worldEntries = ws.map(function (w) {
                return { id: 'world-' + w.id, group: G3.WORLDS_KIND.id, name: w.title,
                         holes: [w.hole], isWorld: true };
            });
        }
        return worldEntries.concat(G3.COURSES.filter(function (c) { return !c.playtest; }));
    };

    /* Rounds finished on a course, out of a save file that may be missing,
       empty, or from a version that had never heard of this course. */
    function roundsOn(save, id) {
        var rec = save && save.courses ? save.courses[id] : null;
        return rec && typeof rec.rounds === 'number' ? rec.rounds : 0;
    }

    /* How often something in the draw has been played. A course counts its
       finished rounds, as it always has; a world is one hole, played from the
       tour or from its own card, so it counts the plays on that hole. */
    function playsOf(save, c) {
        return c.isWorld ? Math.max(roundsOn(save, c.id), holePlays(save, c.id, 0)) : roundsOn(save, c.id);
    }

    // …whether you hold a record on it…
    function hasRecord(save, c) {
        if (!c.isWorld) return roundsOn(save, c.id) > 0;
        var h = save && save.holes ? save.holes[c.id + ':0'] : null;
        return !!(h && typeof h.best === 'number');
    }

    // …and whether every star on it is won: three on every hole.
    function allStars(save, c) {
        for (var i = 0, count = G3.holeCount(c); i < count; i++) {
            var h = save && save.holes ? save.holes[c.id + ':' + i] : null;
            if (!h || !(h.stars >= 3)) return false;
        }
        return count > 0;
    }
    G3.drawPlays = playsOf;

    /* What a mode would actually draw from, and whether it had to give ground
       to get there.

       `opts`: `mode`, `from` (the course you are on, never drawn), `group`
       (which kind `kind` means — the open tab in the picker, not necessarily
       the group of `from`), `kinds` (the kinds of golf the draw may use at
       all) and `save`. What it draws from is `G3.drawPool()`: every world
       and every course.

       `kinds` and `mode` are two different questions and both are asked here.
       A mode narrows by *history* — where you have been, what you hold a
       record on — and the answer moves as you play. `kinds` narrows by what
       the courses *are*, and that answer does not move: someone who does not
       want the long game does not want it drawn on any mode, and told the
       picker so once. So it is filtered before the mode rather than being
       another mode, which is also the only shape under which "same kind" and
       "only these kinds" can both be true at the same time.

       **A mode never comes back empty.** "New to you" stops meaning anything
       the moment you have played everything, and "beat a best" means nothing
       before the first round is finished; a picker whose button does nothing
       on press is worse than one that quietly widens its net. So each mode has
       a written-down fallback and says when it took it, and `eased` is what
       lets the button say the net has been widened instead of quietly lying
       about what it is drawing from. */
    G3.shuffleDraw = function (opts) {
        opts = opts || {};
        var save = opts.save || null;
        var from = opts.from || null;
        var mode = G3.SHUFFLE_MODES[0].id, i;
        for (i = 0; i < G3.SHUFFLE_MODES.length; i++) {
            if (G3.SHUFFLE_MODES[i].id === opts.mode) mode = opts.mode;
        }

        /* Never the course you are standing on: "surprise me" that hands you
           back the hole you are looking at is the one result nobody wants.
           Filtered first, so every mode below inherits it. */
        var everything = G3.drawPool();
        var pool = everything.filter(function (c) { return c.id !== from; });

        /* …and then only the kinds of golf the draw has been left. The ticks
           are the player's, so they are read rather than trusted: an id no
           kind answers to is dropped, and `kinds` left out entirely means
           every kind, which is what a save file written before this existed —
           and every caller that does not care — is saying.

           A set that leaves nothing to draw from is not a set this can
           honour, and the answer is the same one the modes give: use every
           kind and say so, rather than come back empty. `widened` is that
           admission, and it is deliberately not `eased` — the two say the net
           was widened for different reasons and the picker prints them in
           different places. */
        var allKinds = G3.drawKindList().map(function (g) { return g.id; });
        var kinds = allKinds.filter(function (id) {
            return !opts.kinds || opts.kinds.indexOf(id) >= 0;
        });
        var widened = false;
        var ofKind = pool.filter(function (c) { return kinds.indexOf(c.group) >= 0; });
        if (ofKind.length) pool = ofKind;
        else { kinds = allKinds; widened = true; }

        var list = pool, eased = false;
        function leastPlayed() {
            var least = Infinity;
            pool.forEach(function (c) { least = Math.min(least, playsOf(save, c)); });
            return pool.filter(function (c) { return playsOf(save, c) === least; });
        }

        if (mode === 'kind') {
            var here = everything.filter(function (c) { return c.id === from; })[0];
            var group = opts.group || (here ? here.group : null);
            list = pool.filter(function (c) { return c.group === group; });
            if (!list.length) { list = pool; eased = true; }
        } else if (mode === 'fresh') {
            list = pool.filter(function (c) { return playsOf(save, c) === 0; });
            if (!list.length) {
                /* Played everything: fall back to the ones played least rather
                   than to anything at all. It is the same intent — go where you
                   have been least — and it keeps working for the rest of the
                   save file's life. */
                list = leastPlayed();
                eased = true;
            }
        } else if (mode === 'stars') {
            list = pool.filter(function (c) { return !allStars(save, c); });
            if (!list.length) { list = pool; eased = true; }
        } else if (mode === 'record') {
            list = pool.filter(function (c) { return hasRecord(save, c); });
            if (!list.length) { list = pool; eased = true; }
        }

        // One thing on the list and you are on it. Cannot happen today; it is
        // one line, and the alternative is a draw that returns nothing.
        if (!list.length) { list = everything; eased = true; }

        return {
            mode: mode, courses: list, eased: eased,
            kinds: kinds, widened: widened
        };
    };

    /* The kinds of golf a set of ticks actually leaves the draw, in the order
       the picker prints them, with anything unrecognised dropped — the same
       normalising `shuffleDraw` does, for the caller that has to *say* what
       the draw is allowed rather than make one. A tick list that leaves
       nothing comes back empty here rather than widened: the sentence for
       "you have ruled out everything" is not the sentence for "these two",
       and the picker needs to be able to tell them apart. */
    G3.shuffleKinds = function (kinds) {
        return G3.drawKindList().filter(function (g) {
            return !kinds || kinds.indexOf(g.id) >= 0;
        });
    };

    /* One course out of that draw. `rng` is anything that returns 0 ≤ n < 1;
       it defaults to Math.random and is clamped rather than trusted, because a
       source that returns exactly 1 (or nothing at all) should cost you a
       slightly unfair draw, not an undefined course id. */
    /* ── leaning towards what you have not played ────────────────────────

       The dice are weighted by the save file. A hole's weight is
       1 / (1 + plays)², so a hole you have never played is four times as
       likely as one you have played once and nine times as likely as one you
       have played twice — never zero, because a favourite coming round again
       is part of a shuffle too. A course weighs what its holes weigh on
       average, which counts showcase holes played out of it as well as full
       rounds on it; a save written before holes were counted falls back to
       its rounds, so an old save leans the same way from the first draw.

       With no save, or with everything played equally, every weight is the
       same and the pick is exactly the even one it always was — which is
       what the tests holding the dice rely on. */
    function holePlays(save, id, index) {
        var h = save && save.holes ? save.holes[id + ':' + index] : null;
        return h && typeof h.plays === 'number' && h.plays > 0 ? h.plays : 0;
    }

    function weightOf(plays) { return 1 / ((1 + plays) * (1 + plays)); }

    G3.holeWeight = function (save, id, index) { return weightOf(holePlays(save, id, index)); };

    G3.courseWeight = function (save, course) {
        var rounds = roundsOn(save, course.id), sum = 0, i, count = G3.holeCount(course);
        for (i = 0; i < count; i++) {
            sum += weightOf(Math.max(rounds, holePlays(save, course.id, i)));
        }
        return count ? sum / count : 1;
    };

    /* One index out of a list of weights. `n` is clamped rather than trusted,
       for the reason randomCourseId gives; equal weights give
       floor(n × length), the unweighted pick to the last digit. */
    function weightedIndex(weights, n) {
        var total = 0, i;
        for (i = 0; i < weights.length; i++) total += weights[i];
        if (!(total > 0)) return 0;
        var at = (typeof n === 'number' && n >= 0 && n < 1 ? n : 0) * total;
        for (i = 0; i < weights.length; i++) {
            at -= weights[i];
            if (at < 0) return i;
        }
        return weights.length - 1;
    }
    G3.weightedIndex = weightedIndex;

    /* The kind first, then the course. Every kind of golf the draw holds is
       as likely as any other, and the lean towards what you have played least
       works *inside* the kind. Drawn over the courses as one pool, the long
       game's six courses outnumbered every other kind two to one, and the
       lean made it worse: someone who plays mini golf has never played the
       long courses, every one of them weighs four to eighty times what a
       played course does, and "Surprise me" was the long game nearly every
       press (the owner: "surprise me should be able to be any kind of map").

       One number from `rng` does both picks — its whole part over the kinds
       says which kind, what is left over says where inside it — so a fixed
       source walks the draw in the order it is listed, kind by kind. */
    G3.randomCourseId = function (opts) {
        var draw = G3.shuffleDraw(opts);
        var rng = (opts && opts.rng) || Math.random;
        var save = (opts && opts.save) || null;
        var n = rng();
        n = typeof n === 'number' && n >= 0 && n < 1 ? n : 0;
        var kinds = [];
        draw.courses.forEach(function (c) { if (kinds.indexOf(c.group) < 0) kinds.push(c.group); });
        var k = Math.min(kinds.length - 1, Math.floor(n * kinds.length));
        var u = n * kinds.length - k;
        var list = draw.courses.filter(function (c) { return c.group === kinds[k]; });
        /* Pure luck weighs nothing; every other mode leans. */
        var lean = G3.shuffleModeById(draw.mode).lean;
        var i = weightedIndex(list.map(function (c) { return lean ? G3.courseWeight(save, c) : 1; }), u);
        return list[Math.max(0, Math.min(list.length - 1, i))].id;
    };

    /* ── the demo's draw: a new kind every hole ──────────────────────────

       The demo deals one hole at a time and remembers what it has shown
       (game.js keeps the list in localStorage) so a visitor who comes back
       does not get the hole they watched last time. `seen` is a list of
       "course:hole" keys; what comes back is the pick and the list to store.

       The kind of golf is drawn first, evenly, and never the kind of the hole
       that has just been on screen — two long holes back to back is a demo of
       one kind of golf, and drawn over all ninety holes at once the long game
       is two holes in every five (the owner: "the demo should cycle different
       kind of map each time, not 2 long game in a row"). Inside the kind it is
       every hole once before any hole twice; when a kind has shown all of its
       holes, that kind alone starts over, and never with the hole just shown.

       The hole just shown is `opts.last`, or failing that the newest key in
       `seen`, which is where every draw puts its pick. Keys for holes that no
       longer exist are simply never matched, so a stored list from an older
       build cannot jam the draw. */
    G3.demoKey = function (id, hole) { return id + ':' + hole; };

    /* Which courses the demo may deal. Not the playtest draft, and not a
       real course still at quality 1 (a raw, unchecked pipeline import:
       the owner, 2026-12-17, "remove the level 1 non finished real courses
       from the demo"). They stay playable from the picker. */
    G3.inDemo = function (c) {
        return !!c && !c.playtest && !(c.real && G3.realQuality(c) < 2);
    };

    G3.demoDraw = function (seen, opts) {
        var rng = (opts && opts.rng) || Math.random;
        var kept = Array.isArray(seen) ? seen.filter(function (k) { return typeof k === 'string'; }) : [];
        var last = opts && opts.last || kept[kept.length - 1] || null;
        var all = [], kinds = [];
        G3.COURSES.forEach(function (c) {
            if (!G3.inDemo(c)) return;
            if (kinds.indexOf(c.group) < 0) kinds.push(c.group);
            for (var h = 0, count = G3.holeCount(c); h < count; h++) all.push({ id: c.id, hole: h, kind: c.group });
        });
        var lastKind = null;
        all.forEach(function (p) { if (G3.demoKey(p.id, p.hole) === last) lastKind = p.kind; });

        function pickOf(list, n) {
            var i = Math.floor((typeof n === 'number' && n >= 0 && n < 1 ? n : 0) * list.length);
            return list[Math.max(0, Math.min(list.length - 1, i))];
        }
        var open = kinds.filter(function (k) { return k !== lastKind; });
        if (!open.length) open = kinds;
        var kind = pickOf(open, rng());

        var had = {};
        kept.forEach(function (k) { had[k] = 1; });
        var ofKind = all.filter(function (p) { return p.kind === kind; });
        var pool = ofKind.filter(function (p) { return !had[G3.demoKey(p.id, p.hole)]; });
        if (!pool.length) {
            // This kind has shown everything: start it over, and only it.
            var mine = {};
            ofKind.forEach(function (p) { mine[G3.demoKey(p.id, p.hole)] = 1; });
            kept = kept.filter(function (k) { return !mine[k]; });
            pool = ofKind.filter(function (p) { return G3.demoKey(p.id, p.hole) !== last; });
            if (!pool.length) pool = ofKind;
        }
        var pick = pickOf(pool, rng());
        kept.push(G3.demoKey(pick.id, pick.hole));
        return { id: pick.id, hole: pick.hole, kind: pick.kind, seen: kept, total: all.length };
    };

    G3.shuffleModeById = function (id) {
        for (var i = 0; i < G3.SHUFFLE_MODES.length; i++) {
            if (G3.SHUFFLE_MODES[i].id === id) return G3.SHUFFLE_MODES[i];
        }
        return G3.SHUFFLE_MODES[0];
    };

    /* ── the showcase: the game in six holes ─────────────────────────────

       A hundred and eight holes is a lot to ask anybody to walk before they
       know what is in them, and the order they are written in shows you six
       holes of one kind of golf before it shows you a second. The showcase is
       the other way in, and it is what a new game plays: two holes from every
       kind, mini golf first and the long game last, each out of a different
       course and each in its own course's world and sky. Eight holes, four
       kinds, eight courses, and a new deal every round.

       It is a course in every way the rest of the game asks about — an id
       `courseById` answers to, a list of holes, a par — with three more
       things on it. `from` says where each hole came from, which is what the
       sky and the plans are keyed by (a hole has the same weather and the same
       drawn plan whether you meet it here or at home). `themes` is the world
       each one is drawn in. And `isShowcase`, for the card and the records,
       which judge it against par: two deals do not have the same par, so the
       fewest strokes is not a record of anything.

       It is deliberately not in G3.COURSES. Nothing lists it, nothing draws
       it, and `nextCourseId` cannot hand it out; it is reached by name. The
       playtest course is never dealt either — it is somebody's draft, and it
       is filed under mini golf only so the picker has a shelf for it. */
    G3.SHOWCASE_PER_KIND = 2;

    /* Three deals, one button each (the owner, v1.189.0: "the long game is a
       bit hidden"). The first is the game in six holes, two of every kind;
       the other two are six holes of one game — mini golf (classic and
       adventure, the games played with the mini bag) or the long game.
       `per` is how many holes each kind in `groups` gets; `count` is a deal
       that is only filled to a total, with the kinds kept as even as the
       stars allow. Each is its own course id, so each keeps its own best. */
    G3.SHOWCASE_KINDS = [
        {
            id: 'showcase', name: 'All-Style Mix', short: 'Smart mix', icon: '\u2726',
            groups: null, per: G3.SHOWCASE_PER_KIND, grid: 1, mix: true,
            blurb: 'Smart playlist mixing holes from every style — fewest stars first.'
        },
        {
            id: 'showcase-mini', name: 'Mini Golf Mix', short: 'Mini mix', icon: '\u2691',
            groups: C.MINI_GROUPS, count: 6,
            blurb: 'Smart 6-hole playlist of classic & adventure mini golf — fewest stars first.'
        },
        {
            id: 'showcase-long', name: 'Long Game Mix', short: 'Long mix', icon: '\u2197',
            groups: ['long'], count: 6,
            blurb: 'Smart 6-hole playlist of full-size holes — fewest stars first.'
        }
    ];

    G3.showcaseKind = function (id) {
        for (var i = 0; i < G3.SHOWCASE_KINDS.length; i++) {
            if (G3.SHOWCASE_KINDS[i].id === id) return G3.SHOWCASE_KINDS[i];
        }
        return null;
    };

    /* The stars a save holds on one hole, read the way scoring.js keeps them
       ("course:index"). Read here rather than through G3.scoring because
       courses.js loads first. */
    function holeStars(save, id, index) {
        var h = save && save.holes ? save.holes[id + ':' + index] : null;
        return h && typeof h.stars === 'number' && h.stars > 0 ? h.stars : 0;
    }
    G3.holeStars = holeStars;

    /* `n` holes out of a list of courses, the order the owner asked for:
       holes with no stars on them first (never played, or picked up), then
       the one-star holes, then the two-star ones, and only once every hole
       in reach has all three is it the plain draw by play count. Inside a
       tier the deal still spreads itself — a kind with fewer holes in the
       deal first, then a course not in it yet — and the dice lean towards
       the holes you have played least (holeWeight). With no save every hole
       is in the bottom tier and the deal is the even spread it always was. */
    function dealHoles(courses, n, rnd, save, recent) {
        var all = [];
        courses.forEach(function (c) {
            for (var j = 0, count = G3.holeCount(c); j < count; j++) {
                /* A hole dealt in the last few showcases sits under every
                   tier (the owner, v1.291.0: "does the showcase always start
                   here?"). Stars alone could not move the deal on: autoplay
                   and the demo earn none, so they dealt the same unstarred
                   holes every time. */
                var again = recent && recent.indexOf(c.id + ':' + j) >= 0 ? 4 : 0;
                all.push({ course: c, index: j, stars: holeStars(save, c.id, j) + again });
            }
        });
        var picked = [], usedCourse = {}, usedKind = {};
        while (picked.length < n && all.length) {
            var low = Infinity, i;
            for (i = 0; i < all.length; i++) low = Math.min(low, all[i].stars);
            var pool = all.filter(function (o) { return o.stars === low; });
            var fewest = Infinity;
            pool.forEach(function (o) { fewest = Math.min(fewest, usedKind[o.course.group] || 0); });
            pool = pool.filter(function (o) { return (usedKind[o.course.group] || 0) === fewest; });
            var fresh = pool.filter(function (o) { return !usedCourse[o.course.id]; });
            if (fresh.length) pool = fresh;
            var pick = pool[weightedIndex(pool.map(function (o) {
                return G3.holeWeight(save, o.course.id, o.index);
            }), rnd())];
            all.splice(all.indexOf(pick), 1);
            usedCourse[pick.course.id] = true;
            usedKind[pick.course.group] = (usedKind[pick.course.group] || 0) + 1;
            picked.push(pick);
        }
        return picked;
    }
    G3.dealHoles = dealHoles;

    /* `kindId` is one of SHOWCASE_KINDS' ids, and the first when left out.
       `save` leans the deal towards holes with the fewest stars and then the
       fewest plays (dealHoles). Left out, the deal is the even one. The holes
       come out mini golf first and the long game last, in the order the
       kinds are filed. */
    /* The holes the last few showcases dealt, as "course:index", kept for
       this viewer across visits (a convenience: lost, the deal is only less
       varied). Live deals — the ones made without dice — read it and add to
       it; a test's seeded deal does neither unless it hands its own list. */
    var RECENT_KEY = 'g3-showcase-recent', RECENT_MAX = 21;
    G3.showcaseRecent = function () {
        try {
            var r = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
            return Array.isArray(r) ? r : [];
        } catch (e) { return []; }
    };
    function noteRecent(keys) {
        var r = G3.showcaseRecent().filter(function (k) { return keys.indexOf(k) < 0; }).concat(keys);
        try { localStorage.setItem(RECENT_KEY, JSON.stringify(r.slice(-RECENT_MAX))); } catch (e) { /* private window */ }
    }

    /* Shuffle a deal so no two holes of one kind sit side by side where
       that can be helped — the owner: "it can mix, doesn't have to start
       with the mini golf". */
    function mixDeal(picks, rnd) {
        var best = picks.slice(), bestBad = Infinity;
        for (var t = 0; t < 40 && bestBad > 0; t++) {
            var a = picks.slice();
            for (var i = a.length - 1; i > 0; i--) {
                var j = Math.floor(rnd() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x;
            }
            var bad = 0;
            for (i = 1; i < a.length; i++) if (a[i].group === a[i - 1].group) bad++;
            if (bad < bestBad) { best = a; bestBad = bad; }
        }
        return best;
    }

    G3.dealShowcase = function (rng, save, kindId, recent) {
        var rnd = rng || Math.random;
        if (recent === undefined) recent = rng ? null : G3.showcaseRecent();
        var kind = G3.showcaseKind(kindId) || G3.SHOWCASE_KINDS[0];
        var groups = G3.COURSE_GROUPS.filter(function (g) {
            return !kind.groups || kind.groups.indexOf(g.id) >= 0;
        });
        function playable(g) {
            return G3.coursesInGroup(g.id).filter(function (c) { return !c.playtest && G3.clubReady(c); });
        }
        var picks = [];
        /* Never two holes from one course, so a kind with a single course
           (freeform, so far) gives one. */
        if (kind.per) {
            groups.forEach(function (g) {
                picks = picks.concat(dealHoles(playable(g), Math.min(kind.per, playable(g).length), rnd, save, recent));
            });
        } else {
            var pool = [];
            groups.forEach(function (g) { pool = pool.concat(playable(g)); });
            picks = dealHoles(pool, kind.count, rnd, save, recent);
        }
        var out = picks.map(function (p) {
            return { group: p.course.group, theme: G3.themeOf(p.course, p.index),
                     from: { id: p.course.id, index: p.index }, hole: p.course.holes[p.index] };
        });
        /* And a hole out of Challenge mode, the maths drawn in neon: one
           hole of a fresh deal (dealChallenge), keyed by that deal the way
           Challenge mode keys its own. */
        for (var g = 0; g < (kind.grid || 0); g++) {
            var ch = G3.dealChallenge(Math.floor(rnd() * 1e9)), at = Math.floor(rnd() * ch.holes.length);
            out.push({ group: 'challenge', theme: ch.theme, from: ch.from[at], hole: ch.holes[at] });
        }
        if (kind.mix) {
            out = mixDeal(out, rnd);
        } else {
            var order = groups.map(function (gr) { return gr.id; });
            out = out.map(function (o, k) { return { o: o, k: k }; }).sort(function (a, b) {
                return (order.indexOf(a.o.group) - order.indexOf(b.o.group)) || (a.k - b.k);
            }).map(function (x) { return x.o; });
        }
        var themes = out.map(function (o) { return o.theme; });
        var from = out.map(function (o) { return o.from; });
        if (recent && !rng) noteRecent(from.filter(function (f) { return f.id.indexOf('challenge-') !== 0; })
            .map(function (f) { return f.id + ':' + f.index; }));
        return {
            id: kind.id,
            group: 'showcase',
            name: kind.name,
            blurb: kind.blurb + ' Holes without stars first, a new deal every round.',
            theme: themes[0],
            themes: themes,
            groups: out.map(function (o) { return o.group; }),
            from: from,
            holes: out.map(function (o) { return o.hole; }),
            isShowcase: true
        };
    };

    /* The deal on the table. `courseById('showcase')` deals one the first time
       it is asked and then keeps answering with it — Play again is the same
       six holes — until something deals a fresh one in its place. */
    G3.SHOWCASE = null;

    /* ── Challenge mode ──────────────────────────────────────────────────

       Six holes in a grid world: four **forms**, glass built into a shape
       and hung over nothing (CHALLENGE_FORMS), and two on ground that is a
       mathematical function (physics.js, "surfaces that are a function").
       Each deal picks its own holes out of a curated library (see below:
       the variants are curated, the deal is not).

       Wherever the cup is, the ground there is made flat: the field is faded
       out by a `calm` round the cup and round the tee, flat inside CUP_FLAT
       and full strength a couple of units further out, so the cup is cut into
       level ground the way every other cup is. tests.html plays every variant
       in the library with the bot.

       Played out of the lofted mini bag, because a surface like this is
       half read and half flown, and drawn in the `neon` theme. */
    var CHALLENGE_BAG = ['putter', 'mallet', 'chipper', 'wedge'];
    var CHALLENGE_CALM = { r0: CUP_FLAT + 0.2, r1: CUP_FLAT + 2.2 };

    function calmAround(pts, r) {
        r = r || [CHALLENGE_CALM.r0, CHALLENGE_CALM.r1];
        return pts.map(function (q) {
            return { x: q.x, z: q.z, r0: r[0], r1: r[1] };
        });
    }

    /* The library: fourteen families of functions, one to three curated
       variants each, and the forms after them.
       Every one is a hole somebody chose — the field's numbers, the tee and
       the cup — rather than a roll of the dice, because a random cup on a
       random sea is more often a dull hole than a strange one. What a deal
       does is pick two of those families and four of the forms, and one
       variant out of each (dealChallenge), so a round is still a surprise and every hole in it is
       one that has been looked at.

       Two things to know when adding one. The calm round the cup flattens
       the field down to the pad's own height — the field's *middle*, not its
       top — so a cup at the summit of a hill is cut into a crater, which is
       exactly what the Volcano family is. And the bot has to hole it: the
       suite plays every variant in the library. */
    var TAU = Math.PI * 2;
    function ph(k, x) { return 1.5 * Math.PI - k * x; }   // a wave's trough at x

    /* n seas of the same length laid at n even angles round half a turn:
       three make a honeycomb, five a quasicrystal (it never repeats). */
    function lattice(n, k, a, ph0) {
        var out = [], i, t;
        for (i = 0; i < n; i++) {
            t = Math.PI * i / n + Math.PI / 2;
            out.push({ wave: [k * Math.cos(t), k * Math.sin(t)], a: a, ph: ph0 });
        }
        return out;
    }

    var CHALLENGE_LIBRARY = [
        { family: 'sine', variants: [
            { name: 'Sine Sea', par: 3, f: [0, 0, 12, 22], tee: [2.5, 2.5], edge: { a: 1.4, s: 5 }, cup: [6, 18.5],
              blurb: 'Ridge after ridge across the line. Pace it to crest the last one and no more.',
              field: [{ wave: [0, TAU / 5.5], a: 0.42, ph: 0.6 }, { wave: [TAU / 12, 0], a: 0.1, ph: 1.3 }] },
            { name: 'Long Swell', par: 3, f: [0, 0, 12, 22], tee: [6, 2], cup: [9.6, 18.5],
              blurb: 'Three gutters running the length of it. The cup is in the next one over.',
              field: [{ wave: [TAU / 3.6, 0], a: 0.32, ph: ph(TAU / 3.6, 6) }] }
        ] },
        { family: 'crate', variants: [
            { name: 'Egg Crate', par: 3, f: [0, 0, 13, 22], tee: [10.5, 2.5], cup: [8.2, 17.2],
              blurb: 'Two seas crossed. Every hollow is a trap and every crest a ramp.',
              field: [{ wave: [TAU / 6, 0], a: 0.36, ph: 0.4 }, { wave: [0, TAU / 6], a: 0.36, ph: 2.2 }] }
        ] },
        { family: 'lattice', variants: [
            { name: 'Quasicrystal', par: 3, f: [0, 0, 14, 22], tee: [2.5, 3], edge: { a: 0.8, s: 6, b: 0.5, k: 0.55 }, cup: [9.2, 18.4],
              blurb: 'Five seas at five-fold angles: a pattern that is never quite the same twice. No two hollows break alike.',
              field: lattice(5, TAU / 4.4, 0.12, 0.3) },
            { name: 'Honeycomb', par: 3, f: [0, 0, 14, 22], tee: [11.5, 2.5], cup: [4.6, 18.2],
              blurb: 'Three seas at sixty degrees make a hive of cells. Hop from rim to rim, or roll the seams between them.',
              field: lattice(3, TAU / 3.6, 0.18, 0.5 * Math.PI) }
        ] },
        { family: 'ripple', variants: [
            { name: 'Stone in a Pond', par: 3, f: [0, 0, 14, 22], tee: [11.5, 2.5], edge: { a: 0.2, s: 4, b: 0.9, k: 0.6 }, cup: [7, 19.5],
              blurb: 'Rings running out from where the stone went in. Ride one round, or cut across them.',
              field: [{ ripple: [7, 10.5], k: TAU / 4.2, a: 0.52, fall: 0.07 }] },
            { name: 'Bullseye', par: 3, f: [0, 0, 14, 22], tee: [7, 2], cup: [7, 15.5],
              blurb: 'Rings round the cup itself. Each one you cross takes pace off; too few and it rolls back out.',
              field: [{ ripple: [7, 15.5], k: TAU / 3.4, a: 0.4, fall: 0.03 }] },
            { name: 'Two Stones', par: 3, f: [0, 0, 14, 22], tee: [7, 2], cup: [10.5, 19],
              blurb: 'Two stones, two sets of rings, and where they cross the water stands up.',
              field: [{ ripple: [4, 9], k: TAU / 4, a: 0.38, fall: 0.05 }, { ripple: [10, 12.5], k: TAU / 4, a: 0.38, fall: 0.05 }] }
        ] },
        { family: 'saddle', variants: [
            { name: 'The Pass', par: 4, f: [0, 0, 14, 26], tee: [7, 2], cup: [7, 22.5],
              blurb: 'A saddle: walls up either side, the ground falling away both ends. Over the pass, and stop.',
              field: [{ saddle: [7, 13], a: 1.1, s: 9 }, { wave: [TAU / 7, TAU / 11], a: 0.1, ph: 0.8 }] },
            { name: 'Shoulder', par: 3, f: [0, 0, 14, 26], tee: [7, 2], cup: [11.6, 13.5],
              blurb: 'The cup is up on the saddle\'s shoulder. Too soft and it slides back into the pass.',
              field: [{ saddle: [7, 13], a: 1.3, s: 8 }] }
        ] },
        { family: 'wells', variants: [
            { name: 'Twin Wells', par: 4, f: [0, 0, 14, 24], tee: [11, 2.5], edge: { a: -1.6, s: 4 }, cup: [7, 21],
              blurb: 'Two wells in a rolling floor, and they take anything that comes near.',
              field: [{ gauss: [4.6, 9.5], a: -1.5, s: 1.9 }, { gauss: [9.6, 15], a: -1.5, s: 1.9 },
                      { wave: [TAU / 8, TAU / 6], a: 0.14, ph: 1.7 }] }
        ] },
        { family: 'hover', variants: [
            { name: 'Hover', par: 3, f: [0, 5, 14, 19], tee: [7, 2], cup: [7, 17.5],
              hover: [5.5, 0.5, 3, 3, 2.6],
              blurb: 'Off a platform hanging in the air, down on to a field of interference.',
              field: [{ wave: [TAU / 7, TAU / 7 * 0.6], a: 0.3, ph: 0.5 }, { wave: [-TAU / 7 * 0.7, TAU / 7], a: 0.25, ph: 2.4 }] },
            { name: 'High Wire', par: 3, f: [0, 6, 14, 19], tee: [7, 2], cup: [10.2, 21.5],
              hover: [5.5, 0.5, 3, 3, 3.4],
              blurb: 'Higher up, further out, and the field below is an egg crate. Land it on a crest.',
              field: [{ wave: [TAU / 5, 0], a: 0.26, ph: 0.9 }, { wave: [0, TAU / 5], a: 0.26, ph: 2.6 }] }
        ] },
        { family: 'spiral', variants: [
            { name: 'Whirlpool', par: 3, f: [0, 0, 16, 18], tee: [13.5, 3], edge: { a: 1.2, s: 5, b: 0.4, k: 0.7 }, cup: [8, 11],
              blurb: 'Two grooves winding into the cup. Drop into one and let it carry you round.',
              field: [{ spiral: [8, 11], k: TAU / 3.2, n: 2, a: 0.45 }] },
            { name: 'Galaxy', par: 3, f: [0, 0, 16, 18], tee: [2.5, 2], edge: { a: 0.4, s: 5, b: 1, k: 0.45 }, cup: [9, 11],
              blurb: 'Three arms, and you are teeing off at the edge of one. Across them, or along?',
              field: [{ spiral: [9, 11], k: TAU / 3.6, n: 3, a: 0.46 }] }
        ] },
        { family: 'rose', variants: [
            /* Teed off the side and the clover turned so the straight line
               clips a hill's shoulder (cos 4φ = ½, φ = 15° off the tee's
               bearing): played straight it breaks away, so it is aim wide
               and let the hill turn it, or find the valley. */
            { name: 'Four-Leaf', par: 3, f: [0, 0, 16, 20], tee: [2.5, 4], cup: [8, 12],
              blurb: 'Teed off to the side of a clover, and a hill\'s shoulder is on the straight line. Aim wide and let it turn you in, or find a valley.',
              field: [{ rose: [8, 12], n: 4, R: 4, a: 0.75, rot: Math.atan2(4 - 12, 2.5 - 8) - Math.PI / 12 }] },
            { name: 'Pinwheel', par: 3, f: [0, 0, 16, 20], tee: [14, 5], edge: { a: 0.3, s: 5, b: 0.8, k: 0.5 }, cup: [8, 12.5],
              blurb: 'Five blades, twisted. Find the valley that curls the right way and it spins you into the middle.',
              field: [{ rose: [8, 12.5], n: 5, R: 4.6, a: 0.65, rot: 0.3, tw: 0.32 }] }
        ] },
        { family: 'blackhole', variants: [
            { name: 'Event Horizon', par: 3, f: [0, 0, 16, 22], tee: [8, 2], cup: [8, 19.5],
              blurb: 'A black hole dead on the line. Go round it close enough that it bends you in, not so close it keeps you.',
              field: [{ wave: [TAU / 7, TAU / 9], a: 0.1, ph: 0.4 }],
              wells: [{ x: 8, z: 10.5, pull: 26, core: 0.85 }] },
            { name: 'Binary', par: 3, f: [0, 0, 16, 22], tee: [8, 2], cup: [8, 19.5],
              blurb: 'Two of them, and the only straight line on the hole runs between.',
              field: [],
              wells: [{ x: 4.5, z: 10, pull: 20, core: 0.8 }, { x: 11.5, z: 12, pull: 20, core: 0.8 }] }
        ] },
        { family: 'holes', variants: [
            { name: 'Swiss Cheese', par: 3, f: [0, 0, 15, 22], tee: [3, 2.5], edge: { a: 1, s: 5, b: 0.5, k: 0.6 }, cup: [8.5, 19],
              blurb: 'Holes in the floor and nothing under them. Read the crate and keep clear of the dark.',
              field: [{ wave: [TAU / 6, 0], a: 0.22, ph: 0.8 }, { wave: [0, TAU / 6], a: 0.22, ph: 2.0 }],
              voids: [[4.5, 7.5, 1.3], [10.5, 9, 1.6], [6.5, 13, 1.2], [11, 15.5, 1.0], [3.5, 16.5, 1.1]] },
            { name: 'Bridgework', par: 3, f: [0, 0, 16, 22], tee: [12.5, 2.5], cup: [8, 19],
              blurb: 'A row of holes across the hole and a thread of glass between each. Roll a bridge, or fly the lot.',
              field: [{ wave: [0, TAU / 7], a: 0.12, ph: 0.3 }],
              voids: [[1.6, 11, 2.05], [5.9, 11, 2.05], [10.1, 11, 2.05], [14.4, 11, 2.05]] }
        ] },
        { family: 'lemniscate', variants: [
            { name: 'Infinity', par: 3, f: [0, 0, 16, 24], tee: [8, 6.5], cup: [8, 17.5], calmR: [CUP_FLAT + 0.2, CUP_FLAT + 0.7],
              blurb: 'Tee in one loop of a figure eight, cup in the other. The wall is low only where the loops cross.',
              field: [{ lemniscate: [8, 12], c: 5.5, a: 0.85, s: 0.5, rot: Math.PI / 2 }] },
            { name: 'Figure Eight', par: 3, f: [0, 0, 16, 22], tee: [8, 2], cup: [12.2, 12], calmR: [CUP_FLAT + 0.2, CUP_FLAT + 0.7],
              blurb: 'A ditch in the shape of infinity, and the cup sits inside its right-hand loop. Hop the ditch, or ride it round.',
              field: [{ lemniscate: [8, 12], c: 4.2, a: -0.8, s: 0.8, rot: 0 }] }
        ] },
        { family: 'terrace', variants: [
            { name: 'Ziggurat', par: 3, f: [0, 0, 16, 22], tee: [2, 3], edge: { a: 1.4, s: 5, b: 0.5, k: 0.5 }, cup: [8, 14], calmR: [CUP_FLAT + 0.2, CUP_FLAT + 0.6], teeFlat: true,
              blurb: 'Four square steps up to a flat top with the cup on it. Bump it up the stairs, or fly it on to the roof.',
              field: [{ terrace: [8, 14], a: 2, n: 4, step: 1.6, r0: 2, w: 0.8, p: 6 }] },
            { name: 'Amphitheatre', par: 3, f: [0, 0, 16, 22], tee: [14, 4], edge: { a: 1.5, s: 5 }, cup: [8, 12.5], calmR: [CUP_FLAT + 0.2, CUP_FLAT + 0.6], teeFlat: true,
              blurb: 'You tee off from the back row. The cup is on the stage, and every step down is a step up on the far side.',
              field: [{ terrace: [8, 12.5], a: -1.8, n: 4, step: 1.5, r0: 2.4, w: 0.4 }] }
        ] },
        { family: 'volcano', variants: [
            { name: 'Volcano', par: 3, f: [0, 0, 16, 18], tee: [3, 3], edge: { a: -1.4, s: 4, b: 0.5, k: 0.6 }, cup: [8, 11],
              blurb: 'Up the cone and into the crater. Not enough and it comes back down to you.',
              field: [{ gauss: [8, 11], a: 2.1, s: 3 }] }
        ] }
    ];

    /* ── the forms ──

       The other half of a Challenge: glass built into a shape rather than
       ground that is a function. The owner on the functions: "They don't need
       to be strict math functions. I just want that style of interesting
       geometric forms". Each hangs in the grid with nothing under it and has
       no rails, so the edge is the hazard, and each is a shape you can name
       from the tee. `make` returns what `build` takes. */
    function glassy(p) { p.kind = 'glass'; p.hover = true; p.deck = 0.3; return p; }
    function disc(cx, cz, r, y) { return glassy(allRounded(pad(cx - r, cz - r, 2 * r, 2 * r, y || 0), r)); }
    function allRounded(p, r) { p.r = p.rIn = r; return p; }
    var PYR = { x: 7, z: 11.5, half: 6, top: 1.45, run: 3.6, h: 2.2, p: 7 };
    var STACK = [[4, 2, 2.1, 2.1], [6, 5.4, 2.1, 1.4], [4.6, 9.2, 2.1, 0.7], [6.6, 12.9, 2.5, 0]];
    var GEARS = { x: 4, r: 2.5, z1: 6, z2: 11, w: 1.5, hw: 3.1, end: 18, cx: 5, cz: 15.8, tx: 4 };
    var PLATE = { x: 5, z: 9.6, R: 4.6, amp: 0.14, period: 3.6, last: 7, hole: 0.85, cx: 7, cz: 12, tx: 5 };
    var HALO = { x: 7, z: 8, R: 5.6, w: 2.2, bank: 0.5, r: 1.9, c: 2.1, br: 1.5, tz: 0 };
    var ARCH = { w: 2.6, z: 3, len: 11, h: 1.9, end: 3.2, x: 4, cz: 1.9 };
    var RIBBON = { x: 4, w: 2.4, R: 3.4, t: 1.9, bank: 0.8, r: 2.3, s: 0.15, in: 2, fall: 0.9, out: 4 };
    var SCREW = { x: 3.6, z: 4, R: 3.6, w: 2.6, turn: 4.45, a: -1.9, cut: 4.46, tz: 0.2, pin: 0.36, cr: 3.6, kind: 'glass' };

    var CHALLENGE_FORMS = [
        { family: 'pyramid', form: true, variants: [
            { name: 'Pyramid', par: 3, blurb: 'Four smooth faces and the pin on the flat top. Straight up a face, and stop. An edge throws you off to the side.',
              make: function () {
                  var P = PYR, p = glassy(pad(P.x - P.half, P.z - P.half, 2 * P.half, 2 * P.half, P.h));
                  p.field = [{ terrace: [P.x, P.z], a: P.h, n: 1, step: P.run, r0: P.top, w: 1, p: P.p }];
                  return { pads: [glassy(pad(P.x - 2, 0, 4, P.z - P.half)), p], tee: { x: P.x - 1, z: 1.6 }, cup: { x: P.x, z: P.z } };
              } }
        ] },
        { family: 'stack', form: true, variants: [
            { name: 'Falling Discs', par: 3, blurb: 'Four discs, each a step lower than the last. Roll off one on to the next, and mind the edge of the last.',
              make: function () {
                  var d = STACK.map(function (q) { return disc(q[0], q[1], q[2], q[3]); }), e = STACK[3];
                  return { pads: d, tee: { x: STACK[0][0], z: STACK[0][1] }, cup: { x: e[0], z: e[1] } };
              } }
        ] },
        { family: 'gears', form: true, variants: [
            { name: 'Gear Train', par: 3, blurb: 'Two glass wheels turning against each other. One bends your ball out, the other bends it back.',
              make: function () {
                  var G = GEARS, a = turntable(G.x, G.z1, G.r, G.w), b = turntable(G.x, G.z2, G.r, -G.w);
                  a.kind = b.kind = 'glass';
                  a.hue = b.hue = [0.05, 0.12];   // the wheels stand out from the floor
                  return { pads: [glassy(rounded(pad(G.x - G.hw, 0, 2 * G.hw, G.end), allRound(2.4))), a, b],
                      tee: { x: G.tx, z: 1.6 }, cup: { x: G.cx, z: G.cz } };
              } }
        ] },
        { family: 'plate', form: true, variants: [
            { name: 'Spinning Plate', par: 3, blurb: 'A round plate balanced on nothing. It tips under your ball, and there is a hole in the middle.',
              make: function () {
                  var P = PLATE, p = raft(P.x, P.z, P.R, 0, P);
                  // Round by its corners: drawn as ground, for the hole in it.
                  delete p.r; delete p.rIn;
                  rounded(p, allRound(P.R));
                  p.kind = 'glass';
                  p.voids = [{ x: P.x, z: P.z, r: P.hole }];
                  return { pads: [glassy(pad(P.x - 2, 0, 4, 3)), glassy(pad(P.x - 1.1, 3, 2.2, P.z - P.R + 0.6 - 3, -0.015)), p],
                      tee: { x: P.tx, z: 1.4 }, cup: { x: P.cx, z: P.cz } };
              } }
        ] },
        { family: 'halo', form: true, variants: [
            { name: 'Halo', par: 3, blurb: 'You are on the ring and the pin is in the middle of it. Ride the bank round to the bridge, or chip across.',
              make: function () {
                  var H = HALO, ring = road({ x: H.x, z: H.z - H.R, dir: Math.PI / 2, w: H.w, kind: 'glass' },
                      [['arc', H.R, -Math.PI * 1.999, { bank: { a: H.bank, r: H.r } }]]);
                  return { pads: [glassy(ring), glassy(pad(H.x - H.br / 2, H.z + H.c - 0.3, H.br, H.R - H.w / 2 - H.c + 0.5, -0.01)), disc(H.x, H.z, H.c)],
                      tee: { x: H.x, z: H.z - H.R }, cup: { x: H.x, z: H.z } };
              } }
        ] },
        { family: 'arch', form: true, variants: [
            { name: 'Glass Arch', par: 3, blurb: 'One narrow arch over nothing at all. Enough to get over the top, and not much more: it is downhill to the pin.',
              make: function () {
                  var A = ARCH, p = glassy(pad(A.x - A.w / 2, A.z, A.w, A.len));
                  p.res = 0.25;
                  p.bumps = [trough(A.x - 20, A.z + A.len / 2, A.x + 20, A.z + A.len / 2, A.len / 2, A.h)];
                  return { pads: [disc(A.x, 1.4, 2.1), p, glassy(rounded(pad(A.x - 2.6, A.z + A.len, 5.2, A.end + 1), { nw: 2.4, ne: 2.4 }))],
                      tee: { x: A.x, z: 1.2 }, cup: { x: A.x + 0.9, z: A.z + A.len + A.cz } };
              } }
        ] },
        { family: 'ribbon', form: true, variants: [
            { name: 'Ribbon', par: 3, blurb: 'A ribbon of glass swinging left, right and left, banked on every bend. Let it carry you. Too fast and you leave it.',
              make: function () {
                  var B = RIBBON, bank = { bank: { a: B.bank, r: B.r, span: [B.s, 1 - B.s] } };
                  var run = glassy(road({ x: B.x, z: 2.6, dir: 0, w: B.w, y: B.fall, kind: 'glass' }, [
                      ['line', B.in], ['arc', B.R, B.t / 2, bank], ['arc', B.R, -B.t, bank], ['arc', B.R, B.t / 2, bank], ['line', B.in]
                  ]));
                  run.sz = -B.fall / run.d;
                  var z1 = 2.6 + run.d, x1 = run.lane.x1;
                  return { pads: [glassy(rounded(pad(B.x - 1.8, 0, 3.6, 2.6, B.fall), { sw: 1.4, se: 1.4 })), run,
                          glassy(rounded(pad(x1 - 2.2, z1, 4.4, B.out), { nw: 2, ne: 2 }))],
                      tee: { x: B.x, z: 1.3 }, cup: { x: x1, z: z1 + 1.9 } };
              } }
        ] },
        { family: 'corkscrew', form: true, variants: [
            { name: 'Corkscrew', par: 3, blurb: 'Down and round, most of a full turn, with a kerb on the outside only. The pin is on the last step. Do not arrive in a hurry.',
              make: function () {
                  var S = Object.create(HELIX), k;
                  for (k in SCREW) S[k] = SCREW[k];
                  return { pads: [glassy(S.pad())], extra: spiralKerbs(S), aim: { x: 0, z: S.z }, tee: { x: 0, z: S.tz }, cup: S.cup() };
              } }
        ] }
    ];
    CHALLENGE_LIBRARY = CHALLENGE_LIBRARY.concat(CHALLENGE_FORMS);

    /* How far the glass runs on past the play area. No rails and no stakes
       (the owner: "it doesn't have to have rails and should continue
       further", and "no need for out of bounds pins"): the surface simply
       carries on, a ball that runs off the hole runs on over more of the same
       function until it stops or comes back, and the only way out is off the
       edge of the glass altogether — so the boundary is the glass, and there
       is nothing to mark. */
    var CHALLENGE_RUN = 14;

    function challengeHole(v, hue) {
        if (v.make) {
            var o = v.make();
            o.pads.forEach(function (p) { if (p.kind === 'glass' && !p.hue) p.hue = hue; });
            o.name = v.name; o.par = v.par; o.blurb = v.blurb;
            o.shaped = o.open = o.calm = o.bare = o.mini = true;
            o.bag = CHALLENGE_BAG.slice();
            o.stakes = false;
            return build(o);
        }
        var f = { x: v.f[0], z: v.f[1], w: v.f[2], d: v.f[3] }, m = CHALLENGE_RUN;
        var tee = { x: v.tee[0], z: v.tee[1] }, cup = { x: v.cup[0], z: v.cup[1] };
        var field = pad(f.x - m, f.z - m, f.w + 2 * m, f.d + 2 * m, 0, 'glass');
        /* The run-off past the play area (`edge`, physics.js): rises into
           a lip on some holes so an overhit comes back, falls away on
           others so it is gone, rolls in dunes on others. */
        field.field = v.edge ? v.field.concat([{ edge: [f.x, f.z, f.x + f.w, f.z + f.d],
            a: v.edge.a, s: v.edge.s, b: v.edge.b, k: v.edge.k }]) : v.field;
        /* A tee already on level ground (a terrace's tread, which sits at
           −a rather than at the field's zero) is left alone: a calm there
           would fade it back up to zero, a mound round the tee. */
        field.calm = calmAround(v.hover || v.teeFlat ? [cup] : [cup, tee], v.calmR);
        field.hue = hue;
        if (v.voids) field.voids = v.voids.map(function (q) { return { x: q[0], z: q[1], r: q[2] }; });
        var pads = [field];
        if (v.hover) {
            var hv = pad(v.hover[0], v.hover[1], v.hover[2], v.hover[3], v.hover[4], 'glass');
            hv.hover = true;
            pads.push(hv);
        }
        return build({
            name: v.name, par: v.par, blurb: v.blurb,
            shaped: true, open: true, calm: true, bare: true, mini: true, bag: CHALLENGE_BAG.slice(),
            fence: { x: field.x, z: field.z, w: field.w, d: field.d }, stakes: false,
            wells: v.wells ? v.wells.map(function (w) { return { x: w.x, z: w.z, pull: w.pull, core: w.core }; }) : undefined,
            pads: pads, tee: tee, cup: cup
        });
    }

    // A colour range per family, so a round walks round the wheel.
    var CHALLENGE_HUES = [[0.78, 0.25], [0.52, 0.22], [0.92, 0.2], [0.08, 0.18],
                          [0.62, 0.3], [0.3, 0.2], [0.85, 0.35], [0.7, 0.1], [0.45, 0.25], [0.0, 0.12],
                          [0.15, 0.2], [0.58, 0.3], [0.96, 0.25], [0.38, 0.22],
                          [0.1, 0.15], [0.5, 0.35], [0.12, 0.3], [0.8, 0.3], [0.55, 0.2], [0.9, 0.3], [0.45, 0.4], [0.7, 0.35]];

    function challengeCourse(id, ref, holes, extra) {
        var c = {
            id: id, group: 'challenge', name: 'Challenge',
            blurb: 'Six strange shapes in a grid world. A new six every round.',
            theme: 'neon', holes: holes, isChallenge: true,
            from: holes.map(function (h, i) { return { id: ref, index: i }; })
        };
        for (var k in extra) c[k] = extra[k];
        return c;
    }

    /* Every variant in the library as one course, for the turntable and the
       suite — the one place all of them are played and photographed. */
    G3.challengeLibrary = function () {
        var holes = [];
        CHALLENGE_LIBRARY.forEach(function (fam) {
            fam.variants.forEach(function (v) { holes.push(challengeHole(v, CHALLENGE_HUES[CHALLENGE_LIBRARY.indexOf(fam)])); });
        });
        return challengeCourse('challenge-library', 'challenge-library', holes, {});
    };

    /* A deal: six of the fourteen families, in the library's order (it climbs —
       the plain seas first, the hover and the volcano late), and one curated
       variant out of each. Seeded, so a seed is a deal. */
    G3.dealChallenge = function (seed) {
        if (seed === undefined) seed = Math.floor(Math.random() * 1e9);
        // Four forms to two functions, shuffled together.
        var rnd = seeded(seed), forms = [], waves = [];
        CHALLENGE_LIBRARY.forEach(function (f, i) { (f.form ? forms : waves).push(i); });
        while (forms.length > 4) forms.splice(Math.floor(rnd() * forms.length), 1);
        while (waves.length > 2) waves.splice(Math.floor(rnd() * waves.length), 1);
        var pool = [forms[0], waves[0], forms[1], forms[2], waves[1], forms[3]];
        var holes = pool.map(function (i) {
            var fam = CHALLENGE_LIBRARY[i];
            return challengeHole(fam.variants[Math.floor(rnd() * fam.variants.length)], CHALLENGE_HUES[i]);
        });
        /* Keyed by the deal, not by 'challenge': the plans and the skies are
           cached by course id and hole number, and hole 3 of this deal is not
           hole 3 of the last one. */
        return challengeCourse('challenge', 'challenge-' + seed, holes, { seed: seed });
    };

    // The deal in play, the same way G3.SHOWCASE is.
    G3.CHALLENGE = null;

    /* The bag a hole is played out of.

       Most holes are played out of the whole bag and say nothing. A hole that
       names one is naming what it is *about*: "The Long Green" is a putting
       hole, and handing the player a wedge there is handing them the answer to
       a question the hole was asking. Taking the loft away is the cheapest
       obstacle in the game — no geometry, no moving part, nothing to
       collide with — and it is the only one that changes what the *player*
       has to do rather than what the ball has to get past.

       Named as ids out of CONFIG.ALL_CLUBS, in the order they should appear in
       the bag, so a hole can hand out a club the default bag does not have as
       easily as it can take four away. An unknown id is dropped rather than
       silently swapped for another club: a hole asking for something that does
       not exist should come up short, not come up wrong. */
    // The putter with mini golf's longer swing (CONFIG.MINI_PUTTER), one object for good: clubs are compared by identity.
    var miniPt = null;
    function miniPutter() {
        if (!miniPt) {
            var base = C.ALL_CLUBS.filter(function (c) { return c.id === 'putter'; })[0], k;
            miniPt = {};
            for (k in base) miniPt[k] = base[k];
            for (k in C.MINI_PUTTER) miniPt[k] = C.MINI_PUTTER[k];
        }
        return miniPt;
    }

    G3.bagFor = function (hole) {
        if (!hole) return C.CLUBS;
        if (G3.realHole(hole)) return G3.realBagAt(G3.realHcp);
        var ids = hole.bag ||
            (hole.mini ? (hole.needsLoft ? C.MINI_LOFT_BAG : C.MINI_BAG) : null);
        if (!ids) return C.CLUBS;
        var out = [];
        ids.forEach(function (id) {
            for (var i = 0; i < C.ALL_CLUBS.length; i++) {
                if (C.ALL_CLUBS[i].id === id) { out.push(hole.mini && id === 'putter' ? miniPutter() : C.ALL_CLUBS[i]); return; }
            }
        });
        return out.length ? out : C.CLUBS;
    };

    /* ── driving range: free practice sandbox ────────────────────────── */

    /* The targets are data rather than five anonymous greens: the renderer
       stands a distance board behind each one and game.js reports which of
       them a ball stopped on, both off this one list. `dist` is the distance
       from the tee to the middle of the green in metres as the range reads
       them (CONFIG.LONG_M to the unit), and is what the board says —
       tests.html measures it, so a green moved without its number fails.
       Fifty metres apart, out to the 250 a full drive just about reaches. */
    var RANGE_TEE = { x: 10, z: 5 };
    var RANGE_TARGETS = [
        { dist: 50,  x: 7, z: 12.1, w: 6,  d: 4 },
        { dist: 100, x: 6, z: 20.7, w: 8,  d: 5 },
        { dist: 150, x: 5, z: 29.3, w: 10, d: 6 },
        { dist: 200, x: 5, z: 38.4, w: 10, d: 6 },
        { dist: 250, x: 4, z: 47.5, w: 12, d: 6 }
    ];

    var buildRange = function () {
        var rangeHole = build({
            name: 'Driving Range',
            par: 0,
            open: true,
            blurb: 'An indoor simulator bay: a launch monitor on every ball, a coach, and targets at 50 to 250 m.',
            bag: ['driver', 'wood3', 'iron5', 'iron', 'iron9', 'pitch', 'wedge', 'lob', 'chipper', 'putter', 'mallet', 'checker'],
            pads: [
                pad(7, 2, 6, 6, 0.1, 'wood'),                         // elevated tee deck
                pad(8.5, 3.5, 3, 3, 0.14, 'green'),                   // tee mat
                pad(-15, 0, 50, 80, 0, 'fairway'),                    // wide main fairway
                pad(-25, -5, 10, 90, 0, 'rough'),                     // west rough
                pad(35, -5, 10, 90, 0, 'rough'),                      // east rough
                pad(-15, 80, 50, 15, 0, 'rough')                      // back rough
            ].concat(RANGE_TARGETS.map(function (t) {
                return pad(t.x, t.z, t.w, t.d, 0.05, 'green');
            })).concat([
                // Practice bunkers
                pad(18, 22, 6, 7, -0.15, 'sand'),
                pad(-6, 32, 6, 7, -0.15, 'sand'),
                pad(19, 44, 6, 7, -0.15, 'sand')
            ]),
            tee: RANGE_TEE,
            cup: { x: 10, z: 41.4 }                                // on the 200
        });
        rangeHole.targets = RANGE_TARGETS.map(function (t) {
            return { dist: t.dist, x0: t.x, z0: t.z, x1: t.x + t.w, z1: t.z + t.d };
        });
        return [rangeHole];
    };

    var rangeCourse = lazyCourse({
        id: 'range',
        group: 'practice',
        name: 'Driving Range',
        blurb: 'An indoor simulator bay: a launch monitor on every ball, a coach, and targets at 50 to 250 m.',
        theme: 'parkland',
        isRange: true,
        holeCount: 1,
        par: 0
    }, buildRange);
    G3.RANGE_COURSE = rangeCourse;

    /* The theme hole i of a course is drawn in. Most courses are one world
       (`theme`); a course that walks through several — Curio Hall's three
       halls, a Portals deal, a showcase — says so hole by hole in `themes`.
       Anything that draws or deals a single hole asks here, not `.theme`. */
    G3.themeOf = function (course, i) {
        return course.themes && course.themes[i] ? course.themes[i] : course.theme;
    };

    var dealtBySeed = {};
    G3.courseById = function (id) {
        if (id === 'range') return G3.RANGE_COURSE;
        if (G3.showcaseKind(id)) {
            return G3.SHOWCASE && G3.SHOWCASE.id === id ? G3.SHOWCASE
                : (G3.SHOWCASE = G3.dealShowcase(null, null, id));
        }
        if (id === 'challenge-library') {
            return G3.CHALLENGE_LIBRARY || (G3.CHALLENGE_LIBRARY = G3.challengeLibrary());
        }
        /* A deal's own key answers with that deal — a showcase's grid hole
           is filed under one ('challenge-<seed>'), and asking about it must
           neither deal over the Challenge in play nor answer with it. */
        var seed = /^challenge-(\d+)$/.exec(String(id));
        if (seed && !(G3.CHALLENGE && G3.CHALLENGE.seed === +seed[1])) {
            if (!dealtBySeed[id]) dealtBySeed = {}, dealtBySeed[id] = G3.dealChallenge(+seed[1]);
            return dealtBySeed[id];
        }
        if (id === 'challenge' || String(id).indexOf('challenge-') === 0) {
            return G3.CHALLENGE || (G3.CHALLENGE = G3.dealChallenge());
        }
        for (var i = 0; i < G3.COURSES.length; i++) {
            if (G3.COURSES[i].id === id) return G3.COURSES[i];
        }
        return G3.COURSES[0];
    };

    G3.authoring = {
        pad: pad, wall: wall, spinner: spinner, slider: slider,
        beam: beam, pen: pen, bumper: bumper, post: post, bank: bank, slingshot: slingshot, arc: arc,
        trough: trough, channel: channel, mesa: mesa, road: road, dish: dish, bands: bands, tilt: tilt,
        commons: commons,
        sprung: sprung, turntable: turntable, raft: raft, raftRim: raftRim, ferry: ferry, ferryBow: ferryBow, beach: beach, seesaw: seesaw, hoist: hoist, sheet: sheet, stone: stone, river: river, isle: isle, duck: duck, labyrinth: labyrinth, mazeWalls: mazeWalls, burrow: burrow, bowl: bowl, poolBall: poolBall, brickwork: brickwork, rollover: rollover, belt: belt, pipe: pipe, pipes: pipes, loop: loop,
        aperture: aperture, flipper: flipper, mill: mill, load: load,
        tree: tree, treeline: treeline, forest: forest, crag: crag, crags: crags,
        decor: decor,
        chalet: chalet, cairn: cairn, lift: lift, waterfall: waterfall, blocks: blocks, cart: cart, torii: torii, toro: toro, pagoda: pagoda, azalea: azalea, shrine: shrine,
        hill: hill, ring: ring, pond: pond, burn: burn, mere: mere, carve: carve, gully: gully, clearOf: clearOf, widen: widen, ridge: ridge, whorl: whorl, ravine: ravine,
        isles: { island: island, cliff: cliff, lay: lay, hole: keys },
        butte: butte, ledge: ledge, temple: temple, rock: rock, lay: lay, tourGreen: tourGreen, redrock: redrock, knob: knob, terrace: terrace,
        shape: shape, dunes: dunes, ground: ground, circle: circle, inlay: inlay, dress: dress,
        keep: keep,
        shapeDisc: shapeDisc,
        rect: rect, enclose: enclose, shore: shore, brink: brink, build: build,
        contour: contour, scoop: scoop, relief: relief, coast: coast, massif: massif, sculptGreen: sculptGreen,
        buoy: buoy, piling: piling, bench: bench, boat: boat, sailboat: sailboat, bin: bin,
        barrel: barrel, crate: crate, palm: palm, pine: pine, sign: sign, windmill: windmill,
        skyline: skyline, cabinet: cabinet, marquee: marquee, lamp: lamp,
        jukebox: jukebox, claw: claw, fruit: fruit,
        RAIL_T: RAIL_T, SCOOP: SCOOP, PIT: PIT,
        CUP_FLAT: CUP_FLAT, REAL_CUP_FLAT: REAL_CUP_FLAT, TEE_FLAT: TEE_FLAT, CUP_PATCH: CUP_PATCH
    };

})(window.G3);
