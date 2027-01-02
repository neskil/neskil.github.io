/* Portals — every hole a world of its own, and every cup a door to the next.

   The fifteen courses in courses.js are places: six holes of one kind of golf
   under one sky. This is the other thing. A *journey* is a string of worlds,
   one hole each, and nothing about one carries into the next — not the
   ground, not the weight of the ball, not the bag. You hole out, the cup opens
   on somewhere else, and you are standing on its tee.

   The idea is Ethan Mollick's Portals (github.com/emollick/ai-portals): an
   endless flight through generated worlds, each ending in a portal on the
   next. Nothing of its code is here — that project flies a camera and this
   one plays golf — but the shape is its shape: a library of worlds nobody
   picks from, a picker that leans towards the ones you have not seen and
   towards a world unlike the one you are in, and a gallery to go back to the
   ones you liked.

   A world is `{ id, title, kind, caption, theme, tier, hole }`:

     id       what the save, the gallery and `?world=` call it
     kind     the shelf it is filed on in the gallery (KINDS below)
     theme    its palette, in THEMES at the bottom of this file and merged
              into G3.THEMES — a world's look is data, like any course's
     tier     1 to 3: how much it asks. A journey climbs.
     hole     an ordinary hole, built by courses.js → build, with one more
              field: `scene`, the name of the set piece worlds.js stands
              round it

   The holes are written with the same vocabulary the courses are
   (G3.authoring) and deliberately not like them. A course hole has a rail
   round it and a lesson in it. A world is open — no rail unless something is
   standing there — hangs over whatever the world is over, and is built round
   one thing that would be too strange to ask for six times. */
(function (G3) {
    'use strict';

    var A = G3.authoring, P = G3.physics;
    var pad = A.pad, wall = A.wall, bank = A.bank, spinner = A.spinner, slider = A.slider,
        sprung = A.sprung, belt = A.belt, pipe = A.pipe, loop = A.loop,
        bumper = A.bumper, post = A.post, circle = A.circle,
        channel = A.channel, mesa = A.mesa, hill = A.hill;
    var TAU = Math.PI * 2;

    // A round pad standing on its own.
    function disc(cx, cz, r, y, kind) {
        var p = pad(cx - r, cz - r, 2 * r, 2 * r, y || 0, kind || 'green');
        p.round = { sw: r, se: r, nw: r, ne: r };
        return p;
    }

    // A deck with its ends rounded right off: an oval, near enough.
    function rounded(cx, cz, w, d, y, kind) {
        var p = pad(cx - w / 2, cz - d / 2, w, d, y || 0, kind || 'fairway'), r = Math.min(w, d) / 2;
        p.round = { sw: r, se: r, nw: r, ne: r };
        return p;
    }

    /* A regular polygon (physics.padRadius, `sides`) standing on its own or,
       with `layer`, laid into another: corner radius `r`, the first corner
       due +x turned by `turn`. */
    function ngon(cx, cz, r, sides, kind, layer, turn) {
        var p = pad(cx - r, cz - r, 2 * r, 2 * r, 0, kind || 'green');
        p.r = r; p.sides = sides; p.turn = turn || 0;
        p.rIn = r * Math.cos(Math.PI / sides);
        if (layer) { p.inlay = true; p.layer = layer; }
        return p;
    }

    // A kerb: a low rail along a segment, for the few edges a world closes.
    function kerb(x0, z0, x1, z1, y, h) {
        var len = Math.hypot(x1 - x0, z1 - z0);
        return bank((x0 + x1) / 2, (z0 + z1) / 2, len, -Math.atan2(z1 - z0, x1 - x0),
            { base: (y || 0) - 0.1, h: h === undefined ? 0.5 : h, t: 0.3 });
    }

    /* A fir the ball cannot roll through. A tree is solid at its trunk
       only (courses.tree), which is right for a broadleaf with its crown up
       out of reach; a fir's lowest skirt of needles hangs less than half a
       unit off the ground and two to three trunks wide, so a ball rolled past
       one went in under the needles and came out the other side (the
       owner's `clip` on The Snow Globe). Under it stand two squares of
       needles, one turned an eighth, as wide across as three quarters of
       that skirt: an octagon the ball meets where it would meet the
       branches. They are kind 'unseen', which nothing draws — the fir is
       the picture. The skirt's radius is render.addTree's own arithmetic
       for this trunk at this spot (treeHash), so it is the skirt drawn. */
    function fir(cx, cz, t, h) {
        var n = Math.sin(cz * 1.7 * 12.9898 + cx * 0.9 * 78.233) * 43758.5453;
        var spire = t / 2 * (2.6 + (n - Math.floor(n)) * 1.1) * 0.82, a = spire * 0.75;
        var out = [A.tree(cx, cz, { t: t, h: h, fir: true })];
        [0, Math.PI / 4].forEach(function (yaw) {
            out.push(wall(cx - a, cz - a, 2 * a, 2 * a, 0.6, { base: -0.1, yaw: yaw, kind: 'unseen' }));
        });
        return out;
    }

    /* Every world is open, calm and unstaked, and its boundary is its own
       extent with room round it: off the edge is off the world, and OOB_Y is
       what ends the shot. `bare` keeps the long game's flowers and herons out
       of places that have no business growing them. */
    /* A sculpted hole's ground (a `ghost` pad carrying a baked `grid`) is
       one surface from edge to edge: fairway, like the strips laid on it,
       since v1.183.0. Nothing is painted on the world any more, so a line
       between fairway and rough would be a change in the roll nobody could
       see. The green round the cup is still a green underfoot. (The forge's
       maps paint theirs since batch 4, and so since batch 5 they have
       rough off a painted fairway: forge.js → holeOf, `rough`.) */
    function world(h) {
        var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, m = 6;
        h.pads.forEach(function (p) {
            minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x + p.w);
            minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z + p.d);
        });
        // Short holes are played out of the mini bag; a long one says so.
        h.open = true; h.calm = true; h.bare = true; h.mini = !h.long; h.stakes = false;
        h.portal = true;
        /* Every pad is a slab a hand thick, not a column down to anything:
           a hole is laid on a world's ground (backdrop.mjs) and whatever it
           had underneath would stand up out of that ground as a block. A
           `grounded` hole's own stand-in floor is just under the slab
           (its theme's surroundY); the rest hang in the air. A hole placed
           exactly, on something that stands up off its world's floor, says
           how deep its slab has to be to reach that floor (`plinth`). */
        h.pads.forEach(function (p) { if (!p.inlay) { p.hover = true; if (h.plinth) p.deck = h.plinth; } });
        h.fence = { x: minX - m, z: minZ - m, w: maxX - minX + 2 * m, d: maxZ - minZ + 2 * m };
        /* A sculpted hole's grid is all the ground it has: off its edge the
           ball is out at once rather than falling through the world drawn
           round it (physics → `hole.edge`; b4-06, "Ball fell thru world").
           Held a hair inside the last cell, where the grid still answers. */
        h.pads.forEach(function (p) {
            if (!p.ghost || !p.field || !p.field[0] || !p.field[0].grid) return;
            var e = 0.02;
            h.edge = { x0: p.x + e, z0: p.z + e, x1: p.x + p.w - e, z1: p.z + p.d - e };
        });
        return A.build(h);
    }

    /* A forged keep's world things, carried with its ground (tour-ground.js
       → `outs`, `solid`; forge-finish --tour writes them): the cells a ball
       may cross and not stop in, and the trunks it strikes — what forge.js
       → holeOf gives a forged map, so the hole plays as it was rated. */
    function marks(h, G) {
        if (!G) return;
        var sub = { x0: G.x0, z0: G.z0, d: G.d, nx: G.nx, nz: G.nz };
        if (G.outs && G.outs.length) {
            var o = {};
            G.outs.forEach(function (k) { o[k] = 1; });
            h.outGrid = Object.assign({ on: o, n: G.outs.length }, sub);
            P.clearOutsOnPlay(h);
        }
        if (G.solid && G.solid.length) {
            var s = {};
            G.solid.forEach(function (p) { s[p[0]] = p[1]; });
            h.solidGrid = Object.assign({ h: G.h, on: s, n: G.solid.length }, sub);
        }
        // …and the world's own water, which drowns a ball (batch 7: forge.js → wetGrid, physics → wetCell).
        if (G.wet && G.wet.length) {
            var w = {};
            G.wet.forEach(function (k) { w[k] = 1; });
            h.wetGrid = Object.assign({ h: G.h, on: w, n: G.wet.length, cells: {} }, sub);
        }
    }

    /* A train on a straight track along x: a locomotive and its coaches,
       one wall a car, all running one way at `speed` (signed, units a
       second) round a run `amp` either side of `cx` — so it comes past, is
       gone, and comes past again from the same side, rather than shuttling.
       `at` is how far along the run the engine is at t = 0. Each car is
       the box the ball meets and is drawn by render.js → addTrain. */
    function train(cx, z, d, o) {
        var cars = o.cars || [2.2, 1.8], gap = o.gap === undefined ? 0.12 : o.gap;
        var dir = o.speed < 0 ? -1 : 1, behind = 0, out = [];
        cars.forEach(function (len, i) {
            if (i) behind += cars[i - 1] / 2 + gap + len / 2;
            var w = wall(cx - len / 2, z, len, d, o.h || 0.9, {
                base: -0.1, kind: 'train',
                move: { axis: 'x', run: true, amp: o.amp, speed: o.speed, phase: (o.at || 0) - dir * behind }
            });
            w.car = i ? 'coach' : 'engine'; w.facing = dir; w.livery = o.livery || 0; w.seat = i;
            if (!i && o.track) w.track = o.track;
            out.push(w);
        });
        return out;
    }

    var ROLL = ['putter'];
    var LOFT = ['putter', 'chipper', 'wedge'];

    /* ── the worlds ─────────────────────────────────────────────────────── */

    var WORLDS = [];
    /* Which of Portals' worlds each hole is played inside, and where in it:
       `u` is how far along that world's own flight path the tee stands,
       `scale` its units to one of ours, `lift` and `turn` a nudge up and
       round (backdrop.mjs → anchorFor). */
    var PLACES = {"turtle": ["world-turtle", {"reach": 4, "u": 0.02, "at": {"x": -95.58, "z": 148.41, "y": 150, "yaw": 0.6981, "scale": 2.5}}], "gasgiant": ["storm-bands", {"u": 0.44, "scale": 2.2, "ground": false}], "abyss": ["kelp-cathedral", {"u": 0.55, "scale": 2.2, "lift": 2}], "carnival": ["carnival-on-the-frozen-river", {"u": 0.72, "scale": 1.8, "lift": 1}], "fjord": ["aurora-fjord", {"u": 0.52, "at": {"x": 0, "z": 310, "y": 0.2, "yaw": 3.1416, "scale": 2.2}}], "orrery": ["long-library", {"u": 0.12, "scale": 1.8}], "stairs": ["stairway-everywhere", {"u": 0.55, "scale": 2.0, "flyLine": false}], "attic": ["the-toppling", {"u": 0.16, "at": {"x": -15.55, "y": 0.07, "z": 318, "yaw": 0.7854, "scale": 0.85}, "event": {"from": -0.035, "to": 0.09, "secs": 6, "gate": [12.9, 10.3, 3.4], "say": "The dominoes are going over."}}], "threebody": ["airbrush-black-hole", {"u": 0.2, "scale": 1.8, "turn": -0.5, "hide": ["ship"]}], "clouds": ["cloud-armada", {"u": 0.35, "scale": 2.0, "ground": false}], "forge": ["obsidian-forge", {"u": 0.52, "scale": 3.2, "turn": -0.48, "dx": 7}], "table": ["breakfast-table", {"press": false, "u": 0.3, "at": {"x": -90, "z": -47, "y": 45, "yaw": 3.1416, "scale": 3.5}}], "nave": ["kelp-cathedral", {"u": 0.3, "open": [[0, -10, 0, 46, "cap", 13], [0, 46, -17, 66, "cap", 9]], "at": {"x": 0, "z": 50, "y": -41, "yaw": 3.1416, "scale": 3}}], "rapids": ["paper-boat-rapids", {"u": 0.8, "scale": 1.4, "lift": 0.3}], "railway": ["attic-railway", {"u": 0.6, "at": {"x": -278, "z": 156.8, "y": 6.1, "yaw": 3.1416, "scale": 2.8}, "hide": ["clockwork-cars"]}], "custard": ["islands-in-custard", {"u": 0.5, "scale": 1.3, "lift": 0.9}], "pyramid": ["pyramid-of-khufu", {"u": 0.5, "scale": 2.2, "turn": -0.5}], "drydock": ["moon-in-dry-dock", {"u": 0.18, "scale": 1.8, "lift": 0.8, "event": {"from": 0.42, "to": 0.64, "secs": 10, "sink": true, "look": [0, 98, 0], "say": "The moorings are slipping. The Moon is going back up."}}], "ironriver": ["obsidian-forge", {"u": 0.5, "at": {"x": -45, "z": 2.5, "y": 0, "yaw": 0, "scale": 2.5}}], "maelstrom": ["maelstrom-descent", {"u": 0.5, "at": {"x": 139.7, "z": -52.06, "y": -25.63, "yaw": 0.3713, "scale": 1.8}}], "globe": ["shaken-globe", {"u": 0.5, "at": {"x": 0, "z": 24, "y": 0, "yaw": 3.1416, "scale": 1.5}, "hide": ["@aOrb"]}], "pins": ["country-of-pins", {"u": 0.5, "scale": 1.8}], "savanna": ["storm-savanna", {"reach": 2.5, "u": 0.35, "at": {"x": -35.17, "z": 408.21, "y": -3.29, "yaw": 2.142, "scale": 3}}], "fire": ["the-fire-comes-round", {"reach": 2.5, "u": 0.65, "at": {"x": -980.51, "z": 552.84, "y": 1.47, "yaw": -1.8326, "scale": 3}}], "comet": ["comet-perihelion", {"u": 0.3, "scale": 1.8, "ground": false}], "treecity": ["lamps-among-golden-leaves", {"reach": 2.5, "u": 0.2, "at": {"x": -14.17, "z": -159.94, "y": 0.51, "yaw": -2.6074, "scale": 3}}], "glowwood": ["glowwood", {"u": 0.8, "at": {"x": 26.9, "z": 247, "y": 12.3, "yaw": 3.1416, "scale": 2.241}}], "moor": ["carded-moor", {"hide": ["*cushion-halo"], "reach": 2.5, "u": 0.2, "at": {"x": 33.31, "z": -161.52, "y": -0.28, "yaw": 2.4306, "scale": 0.659}}], "bamboo": ["bamboo-surf", {"reach": 2.5, "u": 0.2, "at": {"x": 168.21, "z": 261.31, "y": -8.11, "yaw": -2.007, "scale": 1.648}}], "stampede": ["running-wall", {"reach": 2.5, "u": 0.2, "at": {"x": 0, "z": -150.13, "y": -8.32, "yaw": 3.1416, "scale": 0.685}}], "birches": ["ice-arcade", {"reach": 2.5, "u": 0.2, "at": {"x": 40.06, "z": -81.33, "y": -0.08, "yaw": 2.7454, "scale": 0.799}}], "sheerice": ["seven-hundred-feet-of-ice", {"reach": 2.5, "u": 0.8, "at": {"x": 1481.58, "z": -144.69, "y": -3.35, "yaw": 1.9167, "scale": 3}}]};
    function add(w) {
        w.hole.scene = w.scene || w.id; w.hole.worldId = w.id; w.hole.theme = w.theme;
        var q = PLACES[w.id];
        if (q) { w.place = { world: q[0] };
            if (q[1]) for (var k in q[1]) w.place[k] = q[1][k]; w.hole.place = w.place; }
        w.hole.inWorld = w.world;
        if (w.remix) w.hole.remix = w.remix;
        if (w.pitch) w.hole.teePitch = w.pitch;
        WORLDS.push(w);
    }

    /* The Butter Knife (the breakfast table's mini hole, a butter knife for
       a ramp over the gap to the placemat) was taken out in v1.247.0, on
       the owner's word: "It's the same as the much better one which is long
       game type for this same world. Please remove this one." The table's
       hole is The Sugar Gate, below; its palette is still `breakfast`'s. */
    /* Sculpted to its world, and the first of the tour that is. The ground
       here is not drawn by anybody: it is the country on the turtle's back
       itself — a headland on the south coast of the shell-world, sampled
       through that world's own geometry and baked (tour-ground.js, the two
       tools beside it). The tee was on the crown of the headland, thirteen
       units over the sea. The fairway falls away down its spine and the
       green is round to the right on the next plateau, with the sea left of
       everything and long of the green.

       The spine was a dip and a ridge as the world has them until v1.158.0,
       and the dip was where every ball finished, in a fold nothing in the
       bag got out of cleanly (the owner: "hard with all the hills, and weird
       geometry between the hills that you get stuck on"). The line of play
       is groomed now (tools/groom-ground.mjs): the folds are rolled out of
       it and the dip is filled to a long easy fall, and because the world's
       ground is pressed to the bake (backdrop.mjs → sculpt, `reach`) it is
       rolled out of the picture as well. Off the line it is the turtle's.

       Since v1.551.0 the tee is on the next hill inland, 26 units further back
       (the owner, 8/10: "length of course perhaps increased?"), and the
       river between the two hills is a carry. The rows south of z = -4 were
       sampled later and joined on, so the groomed line is as it was.

       So the ball rolls on the world's own hills, and with the world on
       screen its ground is the world's ground: the `ghost` pad and sea are
       drawn only when the world is not, and what is laid over the country is
       a tee, two strips of mown fairway and a green. */
    add({
        id: 'turtle', title: 'Across the Shell', world: 'The World Turtle', kind: 'bizarre', tier: 2,
        caption: 'A par four on a headland of the country on a turtle\'s back. The hills are the world\'s own.',
        theme: 'turtle',
        hole: (function () {
            var G = (G3.TOUR_GROUND || {}).turtle, field = G ? [{ grid: G }] : [];
            function on(p, inlay) { p.field = field; if (inlay) p.inlay = true; return p; }
            var ground = on(pad(-6, -34, 52, 100, 0, 'fairway'));
            ground.ghost = true;
            var sea = A.rect(-30, -60, 100, 150, 0.15);
            sea.ghost = true;
            var h = world({
                name: 'Across the Shell', par: 4, long: true,
                blurb: 'From the hill behind, over the river and on to the headland, where a good drive runs down the spine. The green is on the far plateau, and the sea is left of all of it.',
                pads: [
                    ground,
                    on(pad(9.5, -27, 9, 10, 0, 'fairway'), true),               // the tee, on the next hill
                    on(pad(6, 1, 16, 30, 0, 'fairway'), true),
                    on(pad(7, 31, 22, 12, 0, 'fairway'), true),
                    on(pad(15, 43, 13.5, 9, 0, 'fairway'), true),
                    on(pad(28.5, 50, 9, 9, 0, 'green'), true)
                ],
                water: [sea],
                // In from space with the whole turtle in the picture, over the
                // sea to the flag, and back down the hole to the tee.
                flight: [
                    [0, -300, 150, 450, 60, 0, 60], [4.2, -180, 95, 335, 45, 0, 60],
                    [7, -50, 48, 195, 34, 6, 54], [9.2, 20, 25, 105, 33, 8, 48],
                    [11, 34, 21, 66, 22, 9, 8], [13, 26, 22, 34, 15, 16, -18], [14.4, 21, 25, 12, 14, 19, -22]
                ],
                /* The world's rivers are paint in the seams of the shell
                   (backdrop.mjs → sculpt, `dry`). The one across the groomed
                   fairway is painted out, so what looks like water is water:
                   the rest are the ground's wet cells. */
                dry: [[29, 18, 18, 26, 4], [18, 26, -3, 27, 4], [18, 26, 26, 42, 4]],
                tee: { x: 14, z: -22 }, cup: { x: 33, z: 54.5 }
            });
            marks(h, G);
            return h;
        })()
    });

    /* Light gravity (0.7, the one low weight), over the bands of a gas giant, and three balloons to
       stand on. Each of the first two has a pad in it: the floor throws the
       ball and at this weight it stays thrown for two seconds. The second
       balloon's pad is off to one side — land beside it and take two more,
       or come down on it still running and be thrown on to the third.
       The chipper is in the bag (the owner, v1.195.0): at this weight a
       pitch hangs long enough to be a choice, not a shortcut.

       The owner, v1.379.0 (4/10, five strokes): "Jump mats is a bit weird
       but ok map. Should have longer distance." The balloons are spread
       out — the first gap 5.6 → 9.6, the third balloon seven units further
       on — so each hop is a weight (a mat keeps the pace it is given, so
       how far it throws you is how hard you hit it): soft comes down in the
       nothing between, and a hop off the second balloon too firm goes over
       the rail. The mats are bigger (0.9 and 1.1 → 1.3 and 1.4) so they
       can be hit on purpose, the second one a little in from the side and
       the third balloon in line with it, so a ball that stopped anywhere on
       the second can find the line. And the third balloon is no bowl any
       more (it funnelled every landing to the cup): the cup is on a small
       round plateau off the middle, a putt that has to climb on and stop.
       The bot with hands 2.10 → 3.20, both hops off the tee about two rounds
       in three. */
    var BH = { b2: 21, b3: 37, b3x: 6.5, b3r: 5, m1: 1.3, m2: 1.4, m2x: 4.8, cx: 8.2, cz: 38.6, tr: 0.9, tf: 0.8, ta: 0.45 };
    add({
        id: 'gasgiant', title: 'Balloon Hop', world: 'Living Balloons over a Gas Giant', kind: 'alien', tier: 2,
        caption: 'Light gravity, three balloons and nothing under them for a thousand miles.',
        theme: 'gasgiant',
        hole: world({
            name: 'Balloon Hop', par: 3, bag: ['putter', 'chipper'], gravity: 0.7,
            blurb: 'The mats throw the ball as far as you hit it, and at this weight it stays thrown. Balloon to balloon — or both hops in one — and the cup is up on a little plateau.',
            pads: [
                disc(4, 3.2, 3.2), sprung(4, 5.2, BH.m1, 10.7),
                disc(4, BH.b2, 5), sprung(BH.m2x, BH.b2 + 1.8, BH.m2, 10.7),
                (function () {
                    var p = disc(BH.b3x, BH.b3, BH.b3r);
                    p.bumps = [mesa(BH.cx, BH.cz, BH.tr, BH.tf, BH.ta)];
                    return p;
                })()
            ],
            extra: A.arc(4, BH.b2, 4.8, 0.12 * Math.PI, 0.88 * Math.PI, { drawn: 'rail', h: 0.7 })
                .concat(A.arc(BH.b3x, BH.b3, BH.b3r - 0.15, -0.15 * Math.PI, 0.95 * Math.PI, { drawn: 'rail', h: 0.9 })),
            tee: { x: 4, z: 1.6 }, cup: { x: BH.cx, z: BH.cz }
        })
    });

    /* The sea floor, and the water is moving. Between the tee and the flag
       are two currents running opposite ways across the line, with a bank of
       slack water between them: the first sets east, the second sets back
       west. A current does not stop a ball, it carries it — sideways, for as
       long as the ball is in it — so a putt across one is aimed upstream of
       where it is meant to land, and the slower it is struck the further
       upstream that has to be.

       The safe hole is three putts: over the first current to the slack, over
       the second to the green, and in. The bold one is a single putt through
       both, which bends east and then back west round the clump of weed
       standing on the slack exactly where the straight line goes. A ball that
       dies in a current is taken to the pocket of sand at its end.

       It was a race round a walled bank until v1.158.0, with a gap in the
       weed to step off through. The sand the race was made of took the
       ball's own pace in a yard, so nothing could be steered off it (the
       owner: "impossible with the mallet"), and the chipper went straight
       over the weed ("too easy with pitch"). So the currents are slick now,
       the bag is the two putters, and there is nothing to pitch over. */
    add({
        id: 'abyss', title: 'Slack Water', world: 'Kelp Cathedral', kind: 'ocean', tier: 2,
        caption: 'Two currents across the line, one each way, and a bank of still water between them.',
        theme: 'abyss',
        hole: world({
            name: 'Slack Water', grounded: true, plinth: 1.6, par: 3, bag: ROLL, gravity: 0.7,
            blurb: 'A current carries the ball sideways for as long as it is in it. Aim upstream and stop on the slack — or go through both in one, round the weed.',
            pads: [
                pad(4, 0, 6, 4, 0, 'green'),
                belt(0, 4, 14, 3.4, 2.6, 0, { kind: 'wood' }),
                pad(14, 4, 3, 3.4, 0, 'sand'),
                pad(1.5, 7.4, 11, 2.6, 0, 'green'),
                belt(0, 10, 14, 3.4, -2.6, 0, { kind: 'wood' }),
                pad(-3, 10, 3, 3.4, 0, 'sand'),
                pad(2.5, 13.4, 9, 5, 0, 'green')
            ],
            extra: [
                // the weed on the slack, on the straight line
                bumper(7, 8.7, 0.55),
                // the tee bank
                kerb(4, 0, 10, 0), kerb(4, 0, 4, 4), kerb(10, 0, 10, 4),
                // the first current's near side, and its pocket
                kerb(0, 4, 4, 4), kerb(10, 4, 17, 4), kerb(0, 4, 0, 7.4), kerb(17, 4, 17, 7.4), kerb(12.5, 7.4, 17, 7.4),
                kerb(0, 7.4, 1.5, 7.4),
                // the ends of the slack
                kerb(1.5, 7.4, 1.5, 10), kerb(12.5, 7.4, 12.5, 10),
                // the second current's far side, and its pocket
                kerb(-3, 10, 1.5, 10), kerb(-3, 10, -3, 13.4), kerb(-3, 13.4, 2.5, 13.4), kerb(14, 10, 14, 13.4), kerb(12.5, 10, 14, 10),
                kerb(11.5, 13.4, 14, 13.4),
                // the green
                kerb(2.5, 13.4, 2.5, 18.4), kerb(11.5, 13.4, 11.5, 18.4), kerb(2.5, 18.4, 11.5, 18.4)
            ],
            tee: { x: 7, z: 1.5 }, cup: { x: 7, z: 16.2 }
        })
    });

    /* A fair on a frozen river: the loop is the ride, and what comes out of
       it runs a course the player can read from the tee. Since v1.474.0 (the
       owner, 4/10: "Doesn't make sense."): two boards funnel the lane to the
       loop's foot, so round it is the only way on; the loop puts the ball out
       on one line whatever the aim was; an angled board stands on that line
       and turns it left across the ice, square at the flag, which is on a
       low round mound of green. So it is a firm straight putt, at the moment
       the slow bar is clear of the line. What did not make sense was a rise
       in the ice nobody could see (v1.226.2) that bent the ball off the line
       the hole's own words promised, and a loop you could walk round.

       Measured: the straight line drops from about 0.93 of a mallet up while
       the bar is open, and no other line drops; the bot with hands 1.38.

       Before that: ice wall to wall and a bar over the rug (until v1.187.1:
       "too hard and a bit frustrating"), so the lane is green up to the loop
       and the rink is lined with green. v1.194.0 put a slow bar back, its hub
       off the line, for the timing ("some kind of spinning thing … not too
       hard, it's about timing"). */
    (function () {
        var FAIR = { x: -1.0, z: 18.6, r: 2, a: 0.26, spin: 0.8, in0: 0.5, in1: 2.3, bx: 2.8, bz: 18.6, bl: 2.4, by: 0.7 };
        var R = 6.2, cx = 2, cz = 13 + R * Math.cos(Math.PI / 6), band = 1, k, a0, a1, out = [];
        // Round the hexagon, leaving the south side open where the lane comes in.
        for (k = 0; k < 6; k++) {
            a0 = k / 6 * TAU; a1 = (k + 1) / 6 * TAU;
            if (k === 4) continue;
            out.push(kerb(cx + Math.cos(a0) * R, cz + Math.sin(a0) * R, cx + Math.cos(a1) * R, cz + Math.sin(a1) * R));
        }
        out.push(kerb(cx - R / 2, 13, 0, 13), kerb(4, 13, cx + R / 2, 13));
        out.push(kerb(0, 0, 4, 0), kerb(0, 0, 0, 13), kerb(4, 0, 4, 13));
        // One way in: boards from the sides of the lane to the loop's foot.
        out.push(kerb(0, 5.2, FAIR.in0, 7.2), kerb(4, 5.2, FAIR.in1, 7.2));
        // The loop puts a straight ball out at x = 2.5 (its foot plus
        // `shift`), and the angled board stands on that line. The rug is a
        // low mound with the cup on top: a soft one rolls back off it.
        var MOUND = { cx: FAIR.x, cz: FAIR.z, r: FAIR.r + 0.5, a: FAIR.a };
        var rug = circle(FAIR.x, FAIR.z, FAIR.r, 'green');
        rug.layer = 2; rug.bumps = [MOUND];
        // The bar on the ice, hung off to one side of that line so only its
        // tip crosses it: a hub on the line would shut it all the time.
        out.push(spinner(4.3, 14.9, 3.8, 0.3, { spin: FAIR.spin }));
        out.push(bank(FAIR.bx, FAIR.bz, FAIR.bl, FAIR.by));
        add({
            id: 'carnival', title: 'Loop and Rink', world: 'Carnival on the Frozen River', kind: 'city', tier: 2,
            caption: 'Round a loop-the-loop on a frozen river, off the angled board and up to the flag on the round rug.',
            theme: 'carnival',
            hole: world({
                name: 'Loop and Rink', grounded: true, par: 3, bag: ROLL,
                blurb: 'Three things in a row: round the loop, off the angled board, and to the flag on the round rug. Hit it firm and straight when the bar on the ice is clear.',
                pads: [
                    pad(0, 0, 4, 4, 0, 'green'),
                    pad(0, 4, 4, 4, 0, 'wood'),
                    pad(0, 8, 4, 5, 0, 'ice'),
                    (function () { var p = ngon(cx, cz, R, 6, 'green'); p.bumps = [MOUND]; return p; })(),
                    (function () { var p = ngon(cx, cz, R - band / Math.cos(Math.PI / 6), 6, 'ice', 1); p.bumps = [MOUND]; return p; })(),
                    rug
                ],
                loops: [loop(1.5, 8, 0, 1.1, 1)],
                extra: out,
                tee: { x: 1.5, z: 2 }, cup: { x: FAIR.x, z: FAIR.z }
            })
        });
    })();

    /* Aurora Drift (replaces The Fairy Ring, whose spore-rain world had no
       raycastable ground and 150x beetle-scale parallax). Three snow-topped
       floes on the mirror water of Aurora Fjord, split by an open channel:
       a sweeping banked blue-ice arc on the right where a mallet or putter
       rides the outer glacier berm around the bend onto the green (the bold
       ace line), and a stepping-stone floe on the left a wedge carry across
       the water (the safe two-shot route).

       v1.298.1 (the owner: "a bit more smooth and a little easier"): the
       road now starts 1.5 back, inside the tee floe — it began on the
       floe's edge, and its outer corner hung off it over a sliver of water
       that caught balls at the start of the ride — and the berm went from
       0.45 to 0.6 so it holds a mallet round the bend. Ace share 0.16% ->
       0.44% (the gap alone was 0.33%; a 0.8 berm on top was 0.54%, too
       easy). A wider bank profile (r 4.4-5.2) was worse: it tilts the
       inside of the turn too.

       v1.311.1 (the owner, a ball stuck by the tee with the putter head
       buried in ice): a bank eases in over its profile radius (~4) before
       the arc, and the 1.5 of straight in that v1.298.1 laid inside the tee
       floe was shorter than that, so the road's first edge stood up to 0.42
       out of the floe — three times the step a ball rolls up. Putts stopped
       against it and the slab was drawn over ball and club. The bank now
       starts 0.14 of the way round (its start edge is under 0.03) and is
       1.0 high to give the ride back what that cost: ace share 0.41% ->
       0.34%, the mallet's line a touch up, the putter's down. */
    var DRIFT = { w: 4.8, a: 1.3, span: [0.36, 0.72] };
    add({
        id: 'fjord', title: 'Aurora Drift', world: 'Aurora Fjord', kind: 'wild', tier: 2,
        caption: 'Ride the banked ice arc round the right for the ace, or hop the snow floe on the left.',
        theme: 'fjord',
        hole: world({
            name: 'Aurora Drift', par: 3, bag: LOFT,
            blurb: 'Two ways across the fjord: ride the banked ice arc round the right for a one, or wedge across the stepping floe on the left.',
            pads: [
                disc(8.0, 2.2, 2.8, 0, 'green'),
                /* A hair under the floes, so the seams are the floes' own round
                   edges, and the bank runs out before both ends: to v1.546.0 it
                   ended in a step against each (the owner, 7: "Make it smooth
                   then it's great"). */
                A.road({ x: 7.04, z: 2.43, w: DRIFT.w, dir: -0.68, y: -0.02, kind: 'ice' }, [
                    ['line', 1.5],
                    ['arc', 8.2, 1.50, { bank: { a: DRIFT.a, span: DRIFT.span }, kerb: 'out' }],
                    ['line', 2.4, { kerb: 'out' }]
                ]),
                (function () {
                    var s = disc(13.8, 9.6, 3.4, 0, 'green');
                    s.bumps = [{ cx: 13.8, cz: 9.6, r: 3.0, a: -0.20 }];
                    return s;
                })(),
                (function () {
                    var g = disc(10.2, 18.2, 4.1, 0, 'green');
                    g.bumps = [{ cx: 10.2, cz: 18.2, r: 3.4, a: -0.14 }];
                    return g;
                })()
            ],
            extra: [
            ].concat(
                A.arc(13.8, 9.6, 3.45, -0.12, 1.05, { drawn: 'rail', h: 0.55 }),
                A.arc(10.2, 18.2, 4.15, -0.1, Math.PI / 2, { drawn: 'rail', h: 0.55 })
            ),
            tee: { x: 8.0, z: 1.8 }, cup: { x: 10.2, z: 18.2 }
        })
    });

    /* The Orrery: a reading table in the long library, the orrery's
       sun standing on it and its one brass arm swinging round the sun.
       Seen from the tee (+x is the player's left) the arm lies to the right
       of the sun, swings up over the top and down to the left, and comes
       back. Past it a row of books stands across the table from the
       right-hand lip, with one book taken out of it on the line to the
       flag, and stops short of the left-hand lip.

       So the bold putt is straight through the gap while the arm is over on
       the right: one book wide (0.7, about two balls), and a ball that
       finds a spine instead comes back off the row towards the tee, still
       behind it — a three as often as a two. The safe way is out left, wide
       of the arm's reach, round the end of the row, and back along the far
       side of it to the cup: a sure two. The bot with hands aces it a round
       in five, takes three a round in five, and averages 2.0; the old table
       it played in 1.5.

       (Until v1.369.0 it was a round green table with a meteor for the hub
       and nothing on it but the arm, an orange rim and the flag: the owner
       found it "OK design, but should be made to fit better in the library
       world. Some books as obstacles perhaps". The arm stays; the round
       table, the rock and the bare cloth went. Before v1.160.0 it was three
       arms at three speeds, "borderline cruel".) */
    var ORR = { hub: [8, 8.2], arm: 4.2, gap: 10.212, row: 13.4 };
    add({
        id: 'orrery', title: 'The Orrery', world: 'Library with a Brass Orrery', kind: 'interior', tier: 2,
        caption: 'A reading table with the orrery’s arm swinging round its sun, and a row of books across it with one taken out.',
        theme: 'orrery',
        hole: world({
            name: 'The Orrery', grounded: true, par: 3, bag: ROLL,
            blurb: 'A row of books across the table with one taken out. Putt through the gap while the arm is over on the right — or go round the left end of the row and back.',
            pads: [pad(2, 0, 14, 17.6, 0, 'green')],
            extra: (function () {
                var hx = ORR.hub[0], hz = ORR.hub[1], g = 0.35;
                var out = [A.flipper(hx - ORR.arm / 2 + 0.17, hz, ORR.arm, { rest: 0, arc: Math.PI, speed: 0.9, hinge: 1 }),
                    // the sun's column, round enough: a square and the same turned an eighth
                    wall(hx - 0.45, hz - 0.45, 0.9, 0.9, 0.9, { base: -0.1, kind: 'sun' }),
                    wall(hx - 0.45, hz - 0.45, 0.9, 0.9, 0.9, { base: -0.1, yaw: Math.PI / 4, kind: 'unseen' })];
                // the row, in two lengths either side of the missing book
                [[2.15, ORR.gap - g], [ORR.gap + g, 12.8]].forEach(function (r) {
                    var w = wall(r[0], ORR.row, r[1] - r[0], 0.8, 1.1, { base: -0.1, kind: 'books' });
                    w.row = true;
                    out.push(w);
                });
                // two stacks out of the way, in corners of the table
                [[2.5, 0.45, 1.4, 1.1, 4], [13.9, 15.95, 1.5, 1.15, 5]].forEach(function (b) {
                    var w = wall(b[0], b[1], b[2], b[3], 0.1 + b[4] * 0.21, { base: -0.1, kind: 'books' });
                    w.stack = b[4];
                    out.push(w);
                });
                // the table's lip
                var x0 = 2.15, x1 = 15.85, z0 = 0.15, z1 = 17.45;
                [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]].forEach(function (k) {
                    out.push(kerb(k[0], k[1], k[2], k[3], 0, 0.45));
                });
                return out;
            })(),
            tee: { x: 8, z: 2.4 }, cup: { x: 10.6, z: 15.8 }
        })
    });

    /* Four landings that do not agree which way is up. The tee's has two
       doors in the floor, and they are two different holes.

       The left-hand door is the sure way: it comes out on a landing whose
       own door is dead ahead, and that one comes out on the landing by the
       flag, running along its near side, a putt away from the cup. The
       right-hand door is smaller and comes out at the top of the house,
       aimed straight down the stair at the flag: just enough to tip over
       the top and the stair runs it down and in off the edge of the cup;
       more, and it is past and off the open far side of the landing.

       Reworked v1.375.0 (the owner, rated 3: "Lottery too easy. should have
       some alternative routes etc"). Both doors used to finish with a
       door aimed at the flag, so any line into the first door and most
       weights holed it: the bot with hands aced 27 rounds in 30. Now no
       door is aimed at the cup's middle (a 0.4 cup takes a ball rolled over
       its middle at any pace), the sure way is a putt in two, and the ace
       is a weight down the stair with a stroke and distance past it. The
       bot with hands 1.10 → 2.00; it takes the sure way every time. */
    add({
        id: 'stairs', title: 'Three Doors Down', world: 'Stairway Everywhere', kind: 'after', tier: 3,
        caption: 'Four landings, three doors in the floor and one staircase. After M. C. Escher.',
        theme: 'stairs',
        hole: world({
            name: 'Three Doors Down', par: 3, bag: ROLL,
            blurb: 'Two doors in the floor. The left one is the sure way, through a second door to the landing by the flag. The right one comes out at the top of the stairs: just enough to tip over the top and the stairs run it in; any more and it is off the far side.',
            pads: [
                pad(0, 0, 7, 7, 0, 'green'),
                pad(12, 0, 6, 7, 2.2, 'green'),
                pad(0, 13, 6, 6, 4, 'green'),
                pad(6, 14.5, 5.5, 3, 4, 'wood', -0.5, 0),
                pad(11.5, 12, 7, 8, 1.25, 'green')
            ],
            warps: [
                pipe(5.7, 5.7, 15, 1.4, 0, 0.5),
                pipe(15, 5.6, 12.6, 12.9, 0, 0.6),
                pipe(1.4, 5.7, 2, 16, Math.PI / 2, 0.4)
            ],
            extra: [
                kerb(0, 0, 7, 0), kerb(0, 0, 0, 7), kerb(7, 0, 7, 7), kerb(0, 7, 7, 7),
                kerb(12, 0, 18, 0, 2.2), kerb(12, 0, 12, 7, 2.2), kerb(18, 0, 18, 7, 2.2), kerb(12, 7, 18, 7, 2.2),
                kerb(0, 13, 6, 13, 4), kerb(0, 13, 0, 19, 4), kerb(0, 19, 6, 19, 4),
                kerb(6, 13, 6, 14.5, 4), kerb(6, 17.5, 6, 19, 4),
                kerb(11.5, 12, 18.5, 12, 1.25), kerb(11.5, 20, 18.5, 20, 1.25),
                kerb(11.5, 17.5, 11.5, 20, 1.25), kerb(11.5, 12, 11.5, 14.5, 1.25)
            ],
            tee: { x: 2.2, z: 1.2 }, cup: { x: 17.5, z: 16.36 }
        })
    });

    /* A marble run in an attic. Three wooden chutes, each tipping the other
       way and each ending in a drop on to the one below, and a tin tray at
       the bottom with the flag in it. A ball let go at the top will get to
       the tray by itself, and it gets there four and a half metres from the
       flag whatever was done to it — which was the whole hole until v1.157.0,
       and the owner's word for it was "no skill ceiling": every line and
       every weight from the tee finished on the same spot.

       So the first turn has a board across its corner and a hatch in its far
       rail. The board turns a ball that comes down the right-hand side of
       the top chute square along the turn's outside edge, where the turn's
       tilt does not have time to bring it back to the second chute, and it
       goes out through the hatch: three metres of air and down on to the
       tray, running at the flag. Down the left and it is the long way round
       as before. The right line is a tap-in; the right line at the right
       weight is the ace (tools/portal-check.mjs has the window); and the
       edge of the hatch is the attic floor.

       Landing on the tray is what sets the world's dominoes going (PLACES
       → event; until v1.356.0 it was coming round the first turn, and the
       owner: "Domino's should fall when you land on the green"). */
    add({
        id: 'attic', title: 'The Marble Run', world: 'Marble Run, Falling Dominoes', kind: 'home', tier: 1,
        caption: 'Three wooden chutes in an attic and a tin tray at the bottom. There is a hatch at the first turn.',
        theme: 'attic',
        hole: world({
            name: 'The Marble Run', grounded: true, boards: true, par: 3, bag: ['putter', 'chipper', 'wedge'],
            blurb: 'Let it go down the left and the run takes it the long way round to the tray. Firm down the right-hand side and it leaves by the hatch at the first turn, and lands by the flag.',
            pads: [
                pad(0, 0, 3.4, 3.4, 6.6, 'green'),
                pad(3.4, 0.4, 10, 2.6, 6.6, 'wood', -0.2, 0),
                pad(13.4, 0.4, 3, 6.2, 4.2, 'wood', 0.1, -0.15),
                pad(3.4, 4, 10, 2.6, 1.4, 'wood', 0.18, 0),
                pad(0.4, 4, 3, 4, 1.2, 'wood', 0, -0.1),
                pad(0.4, 8, 3, 2.6, 0.75, 'wood', -0.08, 0),
                pad(3.4, 8, 6, 2.6, 0.5, 'wood', -0.08, 0),
                pad(9.4, 6.8, 7, 7, 0, 'green')
            ],
            extra: [
                kerb(0, 0, 3.4, 0, 6.6), kerb(0, 0, 0, 3.4, 6.6), kerb(0, 3.4, 3.4, 3.4, 6.6),
                kerb(3.4, 0.4, 16.4, 0.4, 4.2, 3.0), kerb(3.4, 3, 13.4, 3, 4.6, 2.6),
                kerb(16.4, 0.4, 16.4, 6.6, 3.2, 2.4), kerb(13.4, 6.6, 15.0, 6.6, 3.2, 1.4),
                kerb(13.9, 0.4, 16.4, 2.9, 4.0, 1.6),
                kerb(3.4, 4, 13.4, 4, 1.4, 2.4), kerb(3.4, 6.6, 13.4, 6.6, 1.4, 2.4),
                kerb(0.4, 4, 0.4, 10.6, 0.5, 1.6), kerb(0.4, 4, 3.4, 4, 1.2, 1.0), kerb(0.4, 10.6, 3.4, 10.6, 0.5, 0.9),
                kerb(3.4, 6.6, 3.4, 8, 0.5, 1.5), kerb(13.4, 3, 13.4, 4, 3.2, 2.6),
                kerb(3.4, 8, 9.4, 8, 0.1, 1.0), kerb(3.4, 10.6, 9.4, 10.6, 0.1, 1.0),
                kerb(9.4, 6.8, 16.4, 6.8), kerb(16.4, 6.8, 16.4, 13.8), kerb(9.4, 13.8, 16.4, 13.8),
                kerb(9.4, 6.8, 9.4, 8), kerb(9.4, 10.6, 9.4, 13.8),
                post(12.6, 10.4), post(12.2, 12.4), post(13.0, 8.2)
            ],
            // The first look is down the top chute. At the flag it is into the tee's own kerb.
            tee: { x: 1.4, z: 1.7 }, cup: { x: 14.2, z: 12.9 }, aim: { x: 13, z: 1.7 }
        })
    });

    /* Three black holes at the corners of a triangle, and the cup at the one
       point between them where they cancel. Any line in is a line past two of
       them. The saddle between a pair is the door; through it square and at
       pace and the third stops you about where the flag is. */
    add({
        id: 'threebody', title: 'The Three-Body Problem', world: 'Airbrushed Black Hole', kind: 'alien', tier: 3,
        caption: 'Three black holes and the one still point between them. That is where the flag is.',
        theme: 'threebody',
        hole: world({
            name: 'The Three-Body Problem', grounded: true, par: 3, bag: ROLL,
            blurb: 'The cup is where three pulls cancel. Come in through the gap between two of them, square, and the third will stop you.',
            pads: [pad(0, 0, 18, 22, 0, 'glass')],
            wells: [
                { x: 5.4, z: 9.4, pull: 15, core: 0.75 },
                { x: 12.6, z: 9.4, pull: 15, core: 0.75 },
                { x: 9, z: 15.6, pull: 15, core: 0.75 }
            ],
            tee: { x: 3.5, z: 2 }, cup: { x: 9, z: 11.5 }
        })
    });

    /* A sunset among a hundred hot-air balloons, and a par five flown from
       deck to deck at seven tenths of a g, where everything carries half as
       far again as it does at home. Two ways across. The long way is three
       easy carries round to the left: a peanut-shaped deck, a long oval,
       then the green's deck, each a full five-iron and each wide enough to
       hold one. The short way is straight down the middle: a driver on to a
       plank barely four wide, and a second driver from it the length of the
       green's deck — two strokes, if both hold. From the plank the oval is a
       short way back to the long way. Short is the sky.

       Until v1.162.3 it was four round decks in a row, each smaller than the
       last, and one way to play it (the owner: "quite nice", but make the
       shapes more interesting, lose a disc, and give it two paths). */
    add({
        id: 'clouds', title: 'Deck to Deck', world: 'The Cloud Armada', kind: 'sky', tier: 3,
        caption: 'A par five across the decks in the sky, at seven tenths of a g: three easy carries round, or two big ones straight.',
        theme: 'clouds',
        hole: world({
            name: 'Deck to Deck', par: 5, long: true, gravity: 0.7,
            blurb: 'Everything flies half as far again up here. Three five-irons round the left, or a driver on to the plank and another at the flag.',
            pads: [
                disc(8, 4, 5.5, 0, 'fairway'),
                A.road({ x: 8, z: 46, w: 4.4, dir: 0, y: -1.5, kind: 'fairway', caps: true }, [['line', 22]]),
                disc(-9, 31, 7.5, 0.6, 'fairway'),
                disc(-13, 40, 6.5, 0.6, 'fairway'),
                rounded(-13, 70, 15, 22, 1.2, 'fairway'),
                rounded(8, 100, 14, 24, 1.8, 'fairway'),
                circle(8, 102, 5, 'green', 1.8)
            ],
            tee: { x: 8, z: 3 }, cup: { x: 8, z: 102 }
        })
    });

    /* The forge, and the last of a journey that gets this far. A conveyor
       runs down the middle of the floor at a hammer that slides across it;
       past the hammer is a launch pad, a low wall, a
       river of iron, and the anvil, a bowl with the flag in it. A ball kept
       on the belt the whole way arrives fast, and if it rolls over the pad
       it is thrown over the wall and the iron and comes down in the bowl:
       all of it on one swing, if the line is right and the hammer is out of
       the way. Off the belt it slows on the floor and stops at the wall, and
       the pad is a short putt away.

       Until v1.161.0 nothing reached the anvil from the tee at all — the belt
       delivered every ball at a crawl a yard short of the pad, and the pad
       only throws a ball up, so the carry was never there — and it was a par
       four the caddie played in two putts. Then, with the belt quicker, its
       walls funnelled every line on to the pad and it was a giveaway. The
       walls are gone and the pad is a hand right of the middle.

       The owner, v1.222.0 (fun 4, difficulty 5, eight strokes and a give-up
       on a par three): "the bounce pad is too small and hard to hit … the
       scale of the map is a bit off, [the world] should be smaller". The pad
       went from 0.4 to 0.75 across its middle (the ace share from the tee
       0.29% → about 0.5%, an opener's), and the world is drawn at 2.3 golf
       units a unit rather than 1.8 (PLACES), so the hall stands round the
       hole rather than over it.

       The owner, v1.309.0: "still scaled wrong … otherwise great fit. Move
       the placement also closer into the lava." So the world went the same
       way again, to 3.2 world units a golf unit, and the hole was turned
       (`turn` -0.48) to run straight up the river instead of across it
       (its far end lay on the dark bank) and moved seven units over
       (`dx`) on to the river's middle, where the melt is brightest, with
       lava either side of the whole lane.

       The owner, v1.378.0 (4/10, two strokes): "The size of the jump pad is
       too small. And a little weird. Great looks." Both were one fault. A
       launch pad throws a ball straight up and keeps its pace, and the belt
       brought every ball to it at the belt's own pace whatever the putt — so
       the jump was a lottery decided by the hammer (36 aces in 40 for the
       bot with hands once the pad was made big), and a ball that crept over
       it at a crawl hopped about on it and stopped behind it, against the
       wall, where no shot gets back over (9 rounds in 40 never finished).
       So the pad is a kicker ramp the width of the lane, and the hole is two
       questions. The belt, through the hammer, puts every ball down on a
       green deck short of the ramp at the same spot (that is what a belt
       does: it brings any ball to its own pace) — mistime the hammer and it
       stops you, a stroke spent. Then the jump, off the deck with the
       mallet, and the weight is the whole of it: soft runs out of pace in
       the air and drops in the iron; firm flies the anvil and is gone off
       the back; right comes down in the dish round the flag. A ball too soft
       to clear the lip just rolls back down to the deck. No wall at the end
       any more, so nothing can stop behind the jump. */
    var FG = { amp: 0.9, belt: 7, deck: 20.5, rl: 1.4, rs: 0.4, ay: 0.5, az: 27.5, ar: 3.4, ring: 2.7, fall: 1.4, lip: 0.2, cx: 3, cz: 27.5 };
    add({
        id: 'forge', title: 'The Forge', world: 'Black Glass and Lava', kind: 'bizarre', tier: 3,
        caption: 'A conveyor through a hammer to a deck, a kicker ramp off the end of it, a river of iron and an anvil with the flag in it.',
        theme: 'forge',
        hole: world({
            name: 'The Forge', grounded: true, par: 3, bag: ROLL,
            blurb: 'Time the hammer and the belt sets you down on the deck. Then the jump: off the ramp with a hard putt, and the weight is everything. Soft is the iron, firm flies the anvil.',
            pads: [
                pad(0, 0, 6, 5, 0, 'green'),
                belt(1.5, 5, 3, 9, 0, FG.belt),
                pad(0, 5, 1.5, FG.deck - 5, 0, 'green'), pad(4.5, 5, 1.5, FG.deck - 5, 0, 'green'),
                pad(1.5, 14, 3, FG.deck - 14, 0, 'green'),
                pad(0, FG.deck, 6, FG.rl, 0, 'wood', 0, FG.rs),
                (function () {
                    var p = disc(3, FG.az, FG.ar, FG.ay);
                    p.bumps = [channel(3, FG.az, FG.ring, FG.fall, FG.lip)];
                    return p;
                })()
            ],
            water: [A.rect(-6, FG.deck + FG.rl, 18, FG.az - FG.ar - FG.deck - FG.rl + 0.4, -0.3)],
            extra: [
                kerb(0, 0, 6, 0), kerb(0, 0, 0, FG.deck), kerb(6, 0, 6, FG.deck),
                slider(2.4, 9.4, 1.2, 0.5, { axis: 'x', amp: FG.amp, speed: 1.4, h: 0.8 })
            ],
            tee: { x: 3, z: 2 }, cup: { x: FG.cx, z: FG.cz }
        })
    });

    /* Sculpted to its world, the second that is, and the tour's one hole
       about height. The Obsidian Forge has a river of lava in a canyon and
       one bridge of black glass over it, forty metres up. The tee is on the
       west end of that bridge. The green is far below on the east bank,
       where the canyon has run out and the ground is level beside the
       river — so the whole hole is downhill, and the east bank between is a
       ridge that falls away south with the lava along its right side.

       Two ways down. Along the bridge and round: a putt's width of glass
       with the canyon either side, then the ridge. Or straight at it: a
       drive off the bridge, across the corner of the canyon, to land on the
       ridge and run. All of the ground is the world's (tour-ground.js); what
       is laid on it is a tee, the deck, a strip down the ridge and a green.

       The ground runs 115 units out, past anything the driver reaches.
       It stopped at fifty-six when the hole was made; once the long game
       flew real air (v1.224.0) a full drive carried past that edge, where
       the world still showed ground and the ball fell through it into the
       lava (the owner: "too short runway for the driver"). The first 66 x 64
       is the bake as it was; the rest is the same placing baked again.

       v1.385.1 (the owner: "No hitbox on the rock next to the hole. Please
       remove them or add the hitbox"). The rock is the world's: three
       shards of orange glass beside the cup (a wide one, the foot of a
       long spar leaning away over the bank, and a small spike), which
       Portals draws and the hole had never heard of. Each is an unseen
       wall now, standing on the green's level (`IR`: middle, size,
       height), placed from calibrated pictures and checked by drawing the
       boxes once over the shards. */
    var IR = { base: 2.3, shards: [[36.7, 44.6, 0.7, 1.6], [35.6, 44.0, 0.5, 4], [35.75, 44.5, 0.5, 4], [35.9, 45.0, 0.5, 4], [34.8, 44.5, 0.6, 1.6]] };
    add({
        id: 'ironriver', title: 'The Iron River', world: 'Black Glass and Lava', kind: 'bizarre', tier: 3,
        caption: 'A par four off a bridge of black glass, across a canyon of lava and down the far bank. The canyon is the world\'s own.',
        theme: 'ironriver',
        hole: (function () {
            var G = (G3.TOUR_GROUND || {}).ironriver, field = G ? [{ grid: G }] : [];
            function on(p, inlay) { p.field = field; if (inlay) p.inlay = true; return p; }
            var ground = on(pad(-8, -8, 123, 123, 0, 'fairway'));
            ground.ghost = true;
            var lava = A.rect(-30, -30, 175, 175, 0.15);
            lava.ghost = true;
            // Lava, not water (README → "Lava, and the crust"): the same
            // drop, but it is called lava and spits embers.
            lava.lava = true;
            return world({
                name: 'The Iron River', par: 4, long: true,
                blurb: 'Off the bridge. Along it and round is the long way; across the corner of the canyon is a drive that has to carry the iron and hold the ridge.',
                pads: [
                    ground,
                    // the deck: no wider than the glass it is laid on
                    on(pad(3.5, -1.2, 26, 2.4, 0, 'fairway'), true),
                    on(pad(31, 5, 8, 31, 0, 'fairway'), true),
                    on(pad(34, 40, 8, 8, 0, 'green'), true)
                ],
                water: [lava],
                extra: IR.shards.map(function (r) {
                    var w = wall(r[0] - r[2] / 2, r[1] - r[2] / 2, r[2], r[2], r[3], { base: IR.base, yaw: Math.PI / 4, kind: 'unseen' });
                    w.world = 'shard';   // the world draws it (tests.html → "every unseen wall stands under…")
                    return w;
                }),
                tee: { x: 5, z: 0 }, cup: { x: 38, z: 44 }
            });
        })()
    });

    /* Sculpted to its world, the third that is. The Kelp Cathedral is a
       trench: a level floor a few strides wide and two banks that climb away
       from it for as far as the kelp grows. So the hole is a half-pipe.
       The tee is up on the head wall, the drive runs down into the trench,
       and nothing hit along it is ever lost — the banks hand it back to the
       floor. The green is not on the floor. It is a shelf cut into the east
       bank, four units up, and the ball has to be sent up the bank to it
       with the weight to stop: short and it comes all the way back down. */
    add({
        id: 'nave', title: 'The Nave', world: 'Kelp Cathedral, the trench', kind: 'ocean', tier: 2,
        caption: 'A par four down the floor of a sea trench, to a green cut into its bank. The trench is the world\'s own.',
        theme: 'nave',
        hole: (function () {
            var G = (G3.TOUR_GROUND || {}).nave, field = G ? [{ grid: G }] : [];
            function on(p, inlay) { p.field = field; if (inlay) p.inlay = true; return p; }
            var ground = on(pad(-24, -3, 48, 79, 0, 'fairway'));
            ground.ghost = true;
            return world({
                name: 'The Nave', par: 4, long: true,
                blurb: 'Down the head wall and along the floor: the banks send everything back to the middle. The green is a shelf up the left bank, and what does not stay on it comes all the way down.',
                pads: [
                    ground,
                    on(pad(-1.5, -1.5, 3, 3, 0, 'fairway'), true),
                    on(pad(-3, 14, 6, 38, 0, 'fairway'), true),
                    on(pad(-20, 60, 8, 8, 0, 'green'), true)
                ],
                tee: { x: 0, z: 0 }, cup: { x: -16, z: 64 }
            });
        })()
    });

    /* Sculpted to its world, the fourth that is, and the first sculpted to
       a world's *things* rather than its land. The Breakfast Kingdom is a
       laid table, and this hole is played on the tablecloth itself, between
       what stands on it.

       From the mat the straight line at the flag is shut twice: by the toast
       rack, and by the pancakes behind it. Left of the rack is a gate as wide
       as a teapot's spout is long, and the plate is passed on either side. Or
       chip the lot. Either side of the table is the floor.

       The things are hard where they are drawn (the owner: "Hitboxes could
       be improved", and again of v1.387.1's, which were a post on every cell
       of the half-unit bake: they stuck out past the jars, had slits between
       them, and stood on a ramp the bake had made of every edge). Each is
       traced off the world's own meshes, sliced at the height of a ball on
       the cloth (`hole.things`, physics.collideThings), and the baked ground
       is only the cloth: whatever the bake has over SG.flat is one of them. */
    var SG = { cloth: 0.065, flat: 0.09 };
    var CROCKERY = (function () {
        var list = [], Y = SG.cloth;
        // A round slice; a rounded box; both from `y0` to `y1` over the cloth.
        function disc(x, z, r, y0, y1, look) { list.push({ x: x, z: z, w: r, d: r, c: r, a: 0, y0: y0 + (y0 ? Y : -1), y1: y1 + Y, look: look }); }
        function slab(x, z, w, d, c, a, y0, y1, look) { list.push({ x: x, z: z, w: w, d: d, c: c, a: a, y0: y0 + (y0 ? Y : -1), y1: y1 + Y, look: look }); }
        var china = 0xf0e8d6, chrome = 0xc9ced4, toast = 0xc9914f, butter = 0xf4d877;
        // the toast rack
        slab(0.31, 15.03, 0.98, 1.93, 0.1, 0.09, 0, 1.85, toast);
        // the pancakes on their plate
        disc(-1.69, 20.6, 2.19, 0, 0.36, china); disc(-1.69, 20.6, 1.5, 0.3, 1.28, toast);
        // the honey dipper's stand
        disc(-4.81, 22.72, 0.92, 0, 0.28, 0xb98a3a); disc(-4.81, 22.72, 0.2, 0.28, 5, 0xb98a3a);
        // two cups on their saucers
        [[3.67, 8.15], [-5.27, 16.02]].forEach(function (p) {
            disc(p[0], p[1], 1.24, 0, 0.26, china); disc(p[0], p[1], 0.75, 0.26, 1.38, china);
        });
        // three jars of jam, each with a cloth over its lid
        [[3.18, 16.65, 0xa8323a], [3.82, 14.25, 0xd07a2a], [2.97, 12.48, 0x7a2440]].forEach(function (p) {
            disc(p[0], p[1], 0.67, 0, 1.5, p[2]); disc(p[0], p[1], 0.8, 1.45, 1.93, china);
        });
        // the teapot: foot, belly, shoulder, lid and knob, then spout and handle
        disc(-6, 10.57, 1.94, 0, 0.45, china); disc(-6, 10.57, 2.36, 0.4, 1.65, china); disc(-6, 10.57, 2.2, 1.6, 2.4, china);
        disc(-6, 10.57, 1.8, 2.35, 2.95, china); disc(-6, 10.57, 0.6, 2.9, 3.7, china);
        slab(-3.0, 9.88, 1.0, 0.3, 0.3, -0.29, 0.9, 2.4, china); slab(-8.65, 11.2, 0.8, 0.25, 0.25, -0.2, 0.9, 2.9, china);
        // the flower jug
        disc(4.02, 25.32, 1.24, 0, 0.9, china); disc(4.02, 25.32, 1.38, 0.85, 2.6, china); disc(4.02, 25.32, 1.05, 2.55, 4.2, china);
        // the fruit bowl, on its foot
        disc(-7.23, 3.75, 0.95, 0, 0.35, china); disc(-7.23, 3.75, 1.5, 0.35, 0.85, china); disc(-7.23, 3.75, 2, 0.8, 1.25, china);
        disc(-7.23, 3.75, 2.5, 1.2, 1.6, china); disc(-7.23, 3.75, 1.95, 1.55, 2.6, 0xee8a1e);
        // the butter dish and the butter
        slab(3.17, 1.75, 1.48, 0.95, 0.95, 0.12, 0, 0.27, china); slab(3.08, 1.75, 0.8, 0.36, 0.04, 0.12, 0.2, 0.7, butter);
        // the sugar bowl
        disc(-9.28, 27.5, 0.78, 0, 1.15, china);
        // the spoon and the knife
        slab(-2.6, 2.58, 0.5, 0.73, 0.5, 0, 0, 0.25, chrome); slab(-2.75, 0.65, 0.15, 1.2, 0.12, -0.07, 0, 0.25, chrome);
        disc(-2.83, -0.6, 0.27, 0, 0.14, chrome);
        slab(-4.42, 2.6, 0.21, 1.2, 0.05, 0.1, 0, 0.08, chrome); slab(-4.28, 0.62, 0.2, 0.83, 0.1, 0.1, 0, 0.3, china);
        return list;
    })();
    add({
        id: 'table', title: 'The Sugar Gate', world: 'Breakfast Kingdom, the cloth', kind: 'home', tier: 1,
        caption: 'A par three on the tablecloth itself, between the toast rack and the teapot. The breakfast things are the world\'s own.',
        theme: 'table',
        hole: (function () {
            var B = (G3.TOUR_GROUND || {}).table;
            var G = B && Object.assign({}, B, { h: B.h.map(function (h) { return h > SG.flat ? SG.cloth : h; }) });
            var field = G ? [{ grid: G }] : [];
            function on(p, inlay) { p.field = field; if (inlay) p.inlay = true; return p; }
            var cloth = on(pad(-9.6, -0.8, 15.7, 28.4, 0, 'fairway'));
            cloth.ghost = true;
            var hole = world({
                name: 'The Sugar Gate', par: 3, long: true,
                blurb: 'The toast rack and the pancakes shut the straight line. Run the gap between the rack and the teapot, then past the plate \u2014 or chip the lot.',
                pads: [
                    cloth,
                    on(pad(-0.8, -0.6, 1.6, 1.4, 0, 'fairway'), true),
                    on(pad(-1.7, 24.4, 2.4, 2.4, 0, 'green'), true)
                ],
                tee: { x: 0, z: 0 }, cup: { x: -0.5, z: 25.6 }
            });
            hole.things = CROCKERY;
            hole.back = 17;       // the seat's distance on the tee: the rack, the teapot and the gate between them
            return hole;
        })()
    });

    /* ── five more worlds (v1.159.0) ──────────────────────────────────────
       Five of Portals' other worlds, each a small place with one strong
       thing in it — the kind a mini hole stands in best — and each hole one
       mechanic the tour did not have. Written in one pass and measured
       (tools/portal-check.mjs, tools/tee-sweep.mjs); none has been played on
       a phone yet. HANDOFF.md has the designs and what is left to check. */

    /* A river that runs faster the further it goes, a bar of shingle at
       its end where everything it keeps fetches up, and a still pool on its
       far bank. The tee is on the near bank, so the putt crosses the river
       once, and the river carries it while it does: aim upstream of the
       flag, and the weight is the drift as well as the length.

       v1.389.0 (the owner, 8: "could have a clearer target and design on
       the map to simplify and show the intent. Also edges don't blend
       fully"). It used to be played up the river from its foot: planks with
       chevrons that read as a boardwalk, a sand eddy half way, a bumper
       mid-stream, and a pool whose mouth only opened on the last reach, so
       every ball reached it at the river's pace and none could reach the
       cup (the sweep). Now the river is the world's water (`tint`, the
       planks' own pace kept), the pool the only green past the tee and
       bigger, its far side open — too firm and the putt is through the pool
       and off — and the eddy, the bumper and six kerbs are gone. Too soft
       and the water takes it to the shingle, and it is a putt back against
       the stream. */
    var RP = { water: 0x2f6f86, tx: -2.6, tz: 6, px: 5, pz: 9, pw: 4.6, pd: 9, cx: 8.7, cz: 11.2 };
    add({
        id: 'rapids', title: 'Shoot the Rapids', world: 'Paper Boat Rapids', kind: 'wild', tier: 2,
        caption: 'A river between the tee and a still pool with nothing past it, and a bar of shingle where the river ends.',
        theme: 'rapids',
        hole: world({
            name: 'Shoot the Rapids', grounded: true, par: 3, bag: ROLL,
            blurb: 'The pool is across the river, and the river takes the ball while it crosses. Aim upstream of the flag \u2014 too firm and it is through the pool and off, too soft and the water takes it to the shingle.',
            pads: [
                pad(RP.tx - 2, RP.tz - 2, 2 - RP.tx, 4, 0, 'green'),
                belt(0, 0, 5, 7, 0, 1.2, { kind: 'wood' }),
                belt(0, 7, 5, 6, 0, 1.9, { kind: 'wood' }),
                belt(0, 13, 5, 7, 0, 2.6, { kind: 'wood' }),
                pad(RP.px, RP.pz, RP.pw, RP.pd, 0, 'green'),
                pad(0, 20, 5, 2.6, 0, 'sand')
            ].map(function (p) { if (p.push) p.tint = RP.water; return p; }),
            extra: [
                kerb(0, 0, 5, 0), kerb(0, 0, 0, RP.tz - 2), kerb(0, RP.tz + 2, 0, 22.6), kerb(0, 22.6, 5, 22.6),
                kerb(5, 0, 5, RP.pz), kerb(5, RP.pz + RP.pd, 5, 22.6),
                kerb(RP.px, RP.pz, RP.px + RP.pw, RP.pz), kerb(RP.px, RP.pz + RP.pd, RP.px + RP.pw, RP.pz + RP.pd),
                kerb(RP.tx - 2, RP.tz - 2, 0, RP.tz - 2), kerb(RP.tx - 2, RP.tz + 2, 0, RP.tz + 2), kerb(RP.tx - 2, RP.tz - 2, RP.tx - 2, RP.tz + 2)
            ],
            tee: { x: RP.tx, z: RP.tz }, cup: { x: RP.cx, z: RP.cz }
        })
    });

    /* A model railway in an attic, and the hole goes straight across both
       its tracks. A train runs on each, opposite ways and at different
       speeds, and each is as long as the lane is wide: the crossing is open
       for a little over a third of the time. One train is a matter of
       waiting. Both on one putt is the two gaps coming round together, and
       a weight that is through the second before it shuts.

       It is laid on the Attic Line's own level crossing (PLACES, v1.179.0).
       That world's up line and down line run side by side through the town,
       fourteen toy centimetres apart, and the hole's two tracks are five
       units apart: at 2.8 centimetres to the unit they are the same two
       tracks, so the hole's trains run along the world's rails, between its
       crossing lamps, and the lane is the road. The rails stand on a bank
       five centimetres over the table, so the lane is a block that deep
       (`plinth`), and the tin cars that queue at the gates are put away:
       two of them waited inside it. Until then it hung in the air beside
       the trestle past the table's edge, at a size where one sleeper of
       the world's track was as wide as the lane (the owner: "weak scaling
       and the minigolf is placed really bad").

       The trains are trains since v1.201.0 (the owner: "why can't it be a
       real train … continuous one direction but with gaps"). Until then
       each was a yellow block shuttling across the lane on a sine. Now an
       engine and its coaches run one way along the world's rails, round a
       twenty-unit run: the near one is an engine and a coach, quicker, and
       leaves the lane open about half the time; the far one has two
       coaches, is slower, and leaves it open a little less. Their beats
       (5.9 and 7.7 seconds) do not divide, so the two gaps line up a
       different way every time round.

       v1.226.2 (the owner, look 5 but difficulty 1: "would be nicer if the
       rails were above the fairway and if the [trains] were tighter. It's
       too easy"): each train is two coaches longer, so the near one leaves
       the lane open about a third of the time and the far one about a
       quarter, and the track is drawn across the lane (`track`,
       render.js → addTrack), so the trains run on rails over it.

       v1.387.0 (the owner: "Great but easy", an eight). The trains were
       never in the way of the putt that mattered: the two bollards stood
       either side of the flag's line, so once both gaps came round the
       putt was straight up the middle at any weight (a dead-centre cup
       takes a ball at any pace) — the bot with hands, which waits as well
       as anyone, aced twenty in forty. The bollards stand right of the
       line now (`LX`), so the putt at the flag meets one; past it is a
       half-degree sliver, or a full mallet banked off a kerb between the
       tracks (0.21% of aim, weight and moment together). The back board
       is gone, so a full mallet that misses is off the end of the lane.
       The bot with hands: 2.1, no aces. */
    var LX = { p1: 2.3, p2: 4.5 };
    add({
        id: 'railway', title: 'The Level Crossing', world: 'The Attic Line', kind: 'home', tier: 1,
        caption: 'A straight putt over two tracks of a model railway, with a train on each.',
        theme: 'railway',
        hole: world({
            name: 'The Level Crossing', grounded: true, plinth: 1.85, par: 3, bag: ROLL,
            blurb: 'Two tracks, two trains, opposite ways. Go when both gaps come round, or wait for one and stop between them. There is no back board.',
            pads: [pad(0, 0, 5, 18, 0, 'green')],
            extra: [
                kerb(0, 0, 5, 0),
                kerb(0, 0, 0, 5.2), kerb(5, 0, 5, 5.2),
                kerb(0, 6.8, 0, 10.2), kerb(5, 6.8, 5, 10.2),
                kerb(0, 11.8, 0, 18), kerb(5, 11.8, 5, 18)
            ].concat(
                train(2.5, 5.5, 1.0, { amp: 10, speed: 3.4, at: 4, cars: [2.2, 1.8, 1.8, 1.8], track: [0, 5] }),
                train(2.5, 10.5, 1.0, { amp: 10, speed: -2.6, at: -7, livery: 1, cars: [2.2, 1.8, 1.8, 1.8, 1.8], track: [0, 5] })
            ),
            tee: { x: 2.5, z: 1.5 }, cup: { x: 2.5, z: 15.8 }
        })
    });

    /* Ile flottante: meringue islands in a bowl of custard. An island is a
       green and plays like one; the custard takes whatever lands in it and
       keeps it, like a bunker, and it is a long splash out. So the hole is
       pitching: island to island the safe way, three short carries, each on
       to a target a few strides across — or one long pitch from the tee
       island to the flag's, over all of it.
       (It was a putting hole on slow custard in the first draft; no surface
       here is slow and still playable, so it became this.) */
    add({
        id: 'custard', title: 'Île Flottante', world: 'The Floating Islands', kind: 'bizarre', tier: 2,
        caption: 'Meringue islands in custard. Pitch from one to the next, or all the way in one.',
        theme: 'custard',
        hole: (function () {
            /* v1.226.2 (the owner: fun 1, difficulty 4, look 5, `clip,edges,flat`).
               The islands were greens laid flat into the custard, the same
               height and nearly the same colour, so where one ended could
               not be seen, and the whole bowl was one level sheet. Each is a
               table of meringue now (`mesa`), standing ISLE_H out of the
               custard with a short slope round it, a little bigger than it
               was, and the hole is lifted clear of the world's own island,
               which stood up through the tee.

               v1.475.0 (the owner, 5: "A chip is more fun", "If you miss you
               go down in the sand"): it starts with the chipper, the islands
               are dished so a chip that lands on one stays, and the flag's
               is bigger. The bot with hands 2.10 → 1.77. */
            var DISH = { a: -0.2, r: 1.0 };
            var ISLE_H = 0.45, ISLE_RUN = 1.0;
            var isles = [[3, 3, 2.8], [10, 5.2, 2.5], [3.1, 9.7, 2.5], [9.6, 13.3, 3.2]];
            var bowl = pad(0, 0, 13, 17, 0, 'sand');
            // The dish of an island: a ball that lands on one is gathered in,
            // not run off the edge (v1.475.0).
            function dish(q) { return { cx: q[0], cz: q[1], r: q[2] * DISH.r, a: DISH.a }; }
            bowl.bumps = isles.map(function (q) { return mesa(q[0], q[1], q[2], ISLE_RUN, ISLE_H); }).concat(isles.map(dish));
            function isle(q) { var p = disc(q[0], q[1], q[2], ISLE_H, 'green'); p.inlay = true; p.bumps = [dish(q)]; return p; }
            return world({
                name: 'Île Flottante', par: 3, bag: LOFT, teeClub: 'chipper',
                blurb: 'The islands are greens and the custard keeps whatever lands in it. Hop island to island — or pitch the whole bowl in one.',
                pads: [bowl].concat(isles.map(isle)),
                extra: [
                    kerb(0, 0, 13, 0), kerb(0, 0, 0, 17), kerb(13, 0, 13, 17), kerb(0, 17, 13, 17)
                ],
                tee: { x: 3, z: 2.6 }, cup: { x: 9.6, z: 13.8 }
            });
        })()
    });

    /* One face of a pyramid, as courses of stone, each a step higher than
       the last, with a ramp at alternate ends. Run the ramps and it is a
       zig-zag: east, west, and up the last slope to the cap and the flag.
       Or pitch it: a wedge carries on to the third course, and the third
       course's back half is one slope up to the cap, so a pitch with the
       right weight on it runs up on to the top and at the flag. A ball that
       comes back off a course comes down to the one below, not out.

       The owner, v1.383.0 (5/10, par): "Nothing special. Easy to 'cheat'
       with the lob." The slope up to the cap was a governor: whatever a
       pitch landed with, it reached the top at a crawl and stopped at its
       front edge, and the flag was there. The flag is at the back of the cap
       now and the back has no kerb, so the pitch has to run the slope with
       pace left and not too much: soft stops on the slope or short of the
       flag, firm goes off the back of the pyramid. (Putter and mallet alone
       were tried: the ramps do not carry a rolled ball round the zig-zag,
       even for the perfect bot, so the wedge stays.) The bot with hands
       1.80 → 2.30. */
    var SS = { cx: 2.4, cz: 14.6 };
    add({
        id: 'pyramid', title: 'The Stepped Side', world: 'The Great Pyramid of Giza', kind: 'city', tier: 3,
        caption: 'Four courses of stone and a ramp at alternate ends. The flag is on the top one.',
        theme: 'pyramid',
        hole: world({
            name: 'The Stepped Side', grounded: true, par: 3, bag: LOFT,
            blurb: 'Run the ramps and it is a zig-zag to the top. Or pitch on to the third course and let the slope run it up to the flag at the back of the top — no rail behind it.',
            pads: (function () {
                // Four courses each D deep and H higher than the last; the
                // cap is the fifth. (Three units and one high until
                // v1.161.0, which put the cap out of a wedge's reach.)
                var D = 2.0, H = 0.65, r = 1 / D * H;
                return [
                    pad(0, 0, 12, D, 0, 'green'), pad(0, D, 9, D, 0, 'green'),
                    pad(9, D, 3, D, 0, 'wood', 0, r),
                    pad(0, 2 * D, 12, D, H, 'wood'), pad(3, 3 * D, 9, D, H, 'wood'),
                    pad(0, 3 * D, 3, D, H, 'wood', 0, r),
                    // the third course: its back half is one slope up to the cap
                    pad(0, 4 * D, 12, D, 2 * H, 'wood'), pad(0, 5 * D, 12, D, 2 * H, 'wood', 0, r),
                    pad(0, 6 * D, 12, 4, 3 * H, 'green')
                ];
            })(),
            extra: (function () {
                var D = 2.0, H = 0.65;
                return [
                    // the risers
                    wall(0, 2 * D - 0.3, 9, 0.3, H + 0.1, { base: -0.1 }),
                    wall(3, 4 * D - 0.3, 9, 0.3, H + 0.1, { base: H - 0.1 }),
                    // the sides
                    kerb(0, 0, 12, 0), kerb(0, 0, 0, 2 * D), kerb(12, 0, 12, 2 * D, 0, 1.4),
                    kerb(0, 2 * D, 0, 4 * D, H, 1.4), kerb(12, 2 * D, 12, 4 * D, H),
                    kerb(0, 4 * D, 0, 6 * D, 2 * H), kerb(12, 4 * D, 12, 6 * D, 2 * H, 1.4),
                    kerb(0, 6 * D, 0, 6 * D + 4, 3 * H), kerb(12, 6 * D, 12, 6 * D + 4, 3 * H)
                ];
            })(),
            tee: { x: 2, z: 2.6 }, cup: { x: SS.cx, z: SS.cz }
        })
    });

    /* The moon lifts off after the putt. Keep the slabs above the stone
       floor (PLACES.lift). The wharf catches a short pitch but leaves a
       second carry. The pier takes a full wedge and runs into the green. */
    add({
        id: 'drydock', title: 'Dry Dock', world: 'The Moon in Dry Dock', kind: 'alien', tier: 3,
        caption: 'Two ways across the harbour before the Moon lifts off.',
        theme: 'drydock',
        hole: world({
            name: 'Dry Dock', plinth: 0.85, par: 3, bag: LOFT, teeClub: 'wedge',
            blurb: 'Pitch left to the wide wharf, then over the canal. Or land on the narrow wooden pier on the right and roll onto the green.',
            pads: [
                pad(-2.5, 0, 5, 5, 0, 'wood'),
                Object.assign(pad(0.6, 6.5, 6, 8, 0), { round: { sw: 1.5, se: 1.5, nw: 1 } }),
                pad(-3.4, 10, 2.4, 6, 0, 'wood'),
                Object.assign(pad(-5, 16, 8, 7, 0), { round: { sw: 1.5, se: 2, nw: 2, ne: 2 } })
            ],
            water: [A.rect(-8, 5, 18, 21, -0.35)],
            extra: [
                kerb(-2.5, 0, 2.5, 0), kerb(-2.5, 0, -2.5, 5), kerb(2.5, 0, 2.5, 5),
                kerb(6.6, 8, 6.6, 14.5), kerb(6.6, 14.5, 3, 14.5),
                kerb(-3, 23, 1, 23)
            ],
            tee: { x: 0, z: 2 }, cup: { x: 0, z: 20 }
        })
    });

    /* ── three more worlds (v1.209.0) ─────────────────────────────────────
       Chosen for the one thing each does that no tour hole did: a current
       that goes round, a wall that curves up to meet you, and ground that
       is pressed up from underneath. */

    /* A deck over the eye of a whirlpool off Norway. The water goes round
       anticlockwise and in: a ball on the deck is carried round the eye as
       well as drawn to it, and what reaches the eye goes down with the
       barrels. So nothing is putted at the flag. The putt is sent wide,
       upstream, and the current bends it round; too slow and it is drawn in,
       too firm and it is flung off the far side of the deck.

       v1.386.0 (the owner: "Very cool. A bit too easy perhaps", a seven).
       "Too firm is flung off" was not true: the rail ran round the whole far
       half, and the cup was where a full-power putt aimed 4° left ran out of
       pace after the current had bent it back — no weight to judge, only a
       degree of aim (the bot with hands: 1.90, eight aces in forty). The
       rail is open behind the flag now (`MS.gap` of a turn either side), and
       the cup is back and left, past anything the putter reaches: the mallet
       sent left of the flag at a weight, 0.15% of the sweep. Firm goes out
       through the gap. The bot with hands: 2.23. A narrower gap gave the
       funnel back (the rail's ends turned firm balls into the cup: 1.57). */
    var MS = { gap: 0.12, cx: 1.2, cz: 5.9 };
    add({
        id: 'maelstrom', title: 'The Maelstrom', world: 'Down the Maelstrom', kind: 'ocean', tier: 3,
        caption: 'A deck over the eye of a whirlpool. The water carries everything round, and in, and the rail is open behind the flag.',
        theme: 'maelstrom',
        hole: world({
            name: 'The Maelstrom', plinth: 16, par: 3, bag: ROLL,
            blurb: 'The current goes round and in. Send the ball wide of the eye and let the water bend it to the flag. Slow is drawn down; firm goes out through the gap in the rail behind the flag.',
            pads: [disc(0, 0, 7.5, 0, 'green')],
            wells: [{ x: 0, z: 0, pull: 4, core: 0.8, swirl: 14, reach: 4.8 }],
            extra: A.arc(0, 0, 7.3, 0.05 * Math.PI, (0.5 - MS.gap) * Math.PI, { drawn: 'rail', h: 0.6 })
                .concat(A.arc(0, 0, 7.3, (0.5 + MS.gap) * Math.PI, 0.95 * Math.PI, { drawn: 'rail', h: 0.6 })),
            tee: { x: 0, z: -6 }, cup: { x: MS.cx, z: MS.cz }
        })
    });

    /* Inside a snow globe, seconds after somebody shook it. The floor is
       snow and the glass curves up out of it all the way round, so a ball
       sent at the wall climbs it, runs round and comes back down further
       on. Three firs stand in the middle across the straight line, and
       between them and the flag lies a frozen pond, which keeps all the
       pace a ball brings on to it: the putt round the firs has to be
       weighed for the snow beyond the ice, not for the ice.

       The glass is the bold way, up the right-hand side and round to come
       down by the flag. It used to be a sure thing: a rim ran right round
       the top, a full-power ball hit it and dropped back down the glass on
       to the cup every time (the bot with hands aced 23 rounds in 30), and
       a ball at full power has no weight to get wrong. So the rim is gone
       from the lower right, where a full-power ball meets the glass: too
       firm there and it is over the top and out of the globe. A ball that
       rides the curve without reaching the top is the ace (0.18% of the
       sweep), and the floor is two putts.

       The world's own skaters circle the pond the globe stands on, and went
       straight through it (the owner: "clipping with world animations");
       the place hides them (`hide: ['@aOrb']`, backdrop.mjs). */
    add({
        id: 'globe', title: 'The Snow Globe', world: 'The Shaken Globe', kind: 'home', tier: 2,
        caption: 'Inside a snow globe. Three firs, a frozen pond, and the glass curving up all round, with no rim on the lower right.',
        theme: 'globe',
        hole: world({
            name: 'The Snow Globe', par: 3, bag: ROLL,
            blurb: 'The firs shut the straight line and the pond past them keeps every bit of pace. Or ride the right-hand glass round to the flag — it has no rim low down, so not too firm.',
            pads: [(function () {
                var p = disc(0, 0, 6.2, 0, 'green');
                p.bumps = [channel(0, 0, 6.2, 1.9, 1.3)];
                return p;
            })(), (function () {
                // The frozen pond, laid over the snow between the firs and the flag.
                var p = circle(-0.2, 2.4, 1.3, 'ice');
                p.layer = 1;
                return p;
            })()],
            /* The rim along the top of the glass, all the way round but for
               the lower right (−45° to +30°, from +x): where a full-power
               ball up the right-hand side would meet it. */
            extra: A.arc(0, 0, 6.2, Math.PI / 6, 1.75 * Math.PI, { drawn: 'rail', h: 0.5, base: 1.2, n: 32 })
                .concat(fir(0, 0, 0.8, 2.4), fir(-0.9, 0.6, 0.6, 1.9), fir(0.9, 0.6, 0.6, 1.9)),
            tee: { x: 0, z: -3.8 }, cup: { x: 0.9, z: 3.6 }
        })
    });

    /* A pin art toy the size of a country, and somebody's hand pressed up into
       it from below. Three fingers point at the tee with a groove between each
       pair, and every groove runs down into the palm, a round dish with a
       level floor where the flag stands. The middle of the board is a
       fingertip, so the choice is which groove, and the weight is the rest of
       it: soft and the ball stops between two fingers, right and it drops
       into the palm, firm and it rides up the heel of the hand and off the
       end of the board.

       To v1.548.3 it was four ridges across the board with a row of pins in
       the way and the flag up the face of the last ridge (the owner, 1/10:
       "Broken map with boring design"). The cup was cut in ground as steep
       as a roof, so the board's edge hung over it and the country showed
       through the back: a cup wants level ground all round it. */
    var HAND = { W: 8, L: 16.4, z1: 9.4, r: 1.05, a: 0.55, px: 4, pz: 12.4, pr: 1.8, pf: 1.5, pd: -0.22, hr: 3.1, heel: 0.5, cx: 5.4, cz: 13,
        fingers: [[1.2, 5.2, 1.5], [4, 4.4, 4], [6.8, 5.2, 6.5]],       // x and z of the tip, x at the knuckle
        thumb: [0.9, 10.6, 1.9, 13.2] };
    add({
        id: 'pins', title: 'The Handprint', world: 'The Country of Pins', kind: 'bizarre', tier: 2,
        caption: 'A pin art board with a hand pressed up into it. Roll between two fingers and down into the palm.',
        theme: 'pins',
        hole: world({
            name: 'The Handprint', par: 3, bag: ROLL,
            blurb: 'A giant hand, pressed up through the pins. Pick a groove between two fingers and roll it down into the palm. Too firm runs up the heel and off the end.',
            pads: [(function () {
                var H = HAND, p = pad(0, 0, H.W, H.L, 0, 'green');
                p.res = 0.16;                    // round fingers, not cut gems
                p.bumps = H.fingers.map(function (f) {
                    return A.trough(f[0], f[1], f[2], H.z1, H.r, H.a);
                }).concat([
                    A.trough(H.thumb[0], H.thumb[1], H.thumb[2], H.thumb[3], 0.95, H.a),
                    A.mesa(H.px, H.pz, H.pr, H.pf, H.pd),                       // the palm
                    A.channel(H.px, H.pz, H.hr, 0.9, H.heel, 0.2 * Math.PI, 0.8 * Math.PI)   // the heel
                ]);
                return p;
            })()],
            extra: [kerb(0, 0, 0, HAND.L, 0, 0.9), kerb(HAND.W, 0, HAND.W, HAND.L, 0, 0.9), kerb(0, 0, HAND.W, 0)],
            tee: { x: 4, z: 1.6 }, cup: { x: HAND.cx, z: HAND.cz }
        })
    });

    /* The first hole the forge made that the owner kept (batch 1, b1-03), and
       since v1.474.0 a long par three (the owner, 2/10: "Longer. And water
       looks off. Use natural look instead of overlay"). The same spot of the
       savanna, sampled wider: a gully runs down from the left of the tee and
       opens into a basin, and the rain fills the pair of it to one level, so
       the water is the shape of the land and forty units long. The line at
       the flag is along all of it. The way round is the high bank on the
       left, then a pitch down to a green that is a table with a shelf at the
       back for the pin, a front that rolls back into the pond and a hollow
       behind. The water is the ground's own brown, with a wet edge
       (`mud`, render.js → addPondOnGrid). */
    add({
        id: 'savanna', title: 'The Rain Pond', world: 'Storm over the Savanna', kind: 'wild', tier: 2,
        caption: 'A long par three down the length of a hollow the storm has filled, on the savanna\'s own ground.',
        theme: 'savanna',
        hole: (function () {
            var G = (G3.TOUR_GROUND || {}).savanna, field = G ? [{ grid: G }] : [];
            function on(p, inlay) { p.field = field; if (inlay) p.inlay = true; return p; }
            var ground = on(pad(-21, -22, 36, 53, 0, 'fairway'));
            ground.ghost = true;
            return world({
                name: 'The Rain Pond', par: 3, long: true,
                blurb: 'The storm has filled the whole hollow. Fly the length of the water to the green, or go left along the high bank and pitch down. Short of the green rolls back in.',
                pads: [
                    ground,
                    on(pad(5.5, -17.5, 3, 3, 0, 'fairway'), true),
                    on(pad(-14, 15, 10, 9.4, 0, 'green'), true)
                ],
                // Drawn to its waterline on the grid (render.js → addPondOnGrid).
                water: G ? [Object.assign(A.rect(-19, -10, 24, 26, 1.1), { grid: G, mud: true })] : [],
                tee: { x: 7, z: -16 }, cup: { x: -7.4, z: 21.1 }
            });
        })()
    });

    /* The second hole the forge made that the owner kept (batch 2, b2-03:
       "keep · fun 3/5 · look 4/5 · short, camera"). The ground is Ahead of
       the Fire's own, read and baked by tools/forge.mjs on the planet's
       night side, with the Fire coming round behind the palace: a long
       valley with a bank climbing away down the left. Finished by hand with
       tools/forge-finish.mjs for `short`: the forge's cup was thirty-eight
       units out on the valley floor, where the owner made three on a par
       four; it is at fifty now, on the foot of the left bank, so a second
       shot missed right runs down off the green into the valley. The
       camera half of the note was the seat (render.js → seatLead, and
       sightLift's fix), not the hole.

       Until v1.537.0 it was played on a baked copy of that ground, with two
       oval pools dug into it. The ground there is the world's dark river,
       with the trunks doubled in it, so the ball sat on what looked like
       water, the flag stood in nothing and the pools were blue plates laid
       on top (the owner: "Unclear placement but ok. Water looks out of
       place"). The river is the river now, all of it, and the hole is four
       grass islands standing in it, on the same line and with the same tee
       and flag. A full drive reaches the small island in the middle of the
       river and leaves a chip; an iron to the big one on the left leaves
       another iron. The green rises at the back. */
    var ISLE = { y: 1, wet: 0.5, bx: 4.6, bz: 24.5, sx: -3.4, sz: 37.5, gx: -3.4, gz: 51.5 };
    add({
        id: 'fire', title: 'Before the Fire', world: 'Ahead of the Fire', kind: 'alien', tier: 2,
        caption: 'A par four over islands in a dark river on Echronedal\'s night side, with the Fire coming round behind the palace.',
        theme: 'fire',
        hole: (function () {
            var big = rounded(ISLE.bx, ISLE.bz, 9, 13, ISLE.y, 'fairway'),
                small = rounded(ISLE.sx, ISLE.sz, 6, 7.5, ISLE.y, 'fairway'),
                last = rounded(ISLE.gx, ISLE.gz, 12, 12, ISLE.y, 'fairway');
            big.bumps = [hill(6.6, 20.5, 2.6, 0.5), hill(2.6, 28, 2.4, 0.35)];
            last.bumps = [channel(ISLE.gx, ISLE.gz, 5.4, 2.4, 0.7, -0.2, Math.PI + 0.2)];
            var river = A.rect(-24, -14, 48, 86, ISLE.wet);
            river.ghost = true;         // the world draws it
            return world({
                name: 'Before the Fire', par: 4, long: true, grounded: true, plinth: 1.3,
                blurb: 'Island to island up a dark river, with the Fire on the horizon. An iron finds the big island on the left. A full drive can hold the small one, and that leaves only a chip.',
                pads: [
                    rounded(7, 1.5, 6, 7, ISLE.y, 'fairway'),
                    big, small, last,
                    A.inlay([last], ISLE.gx - 0.3, ISLE.gz, 3.6, 'green', 3.2),
                    A.inlay([last], ISLE.gx + 3.4, ISLE.gz - 3.8, 1.1, 'sand', 0.9)
                ],
                water: [river],
                tee: { x: 7, z: 1 }, cup: { x: -4, z: 51.5 }
            });
        })()
    });

    /* The outside rail turns a putt through a quarter orbit. Leave the
       inside open so cutting straight across the chord costs the ball. */
    add({
        id: 'comet', title: 'Comet Tail', world: 'Perihelion', kind: 'alien', tier: 2,
        caption: 'Ride a ribbon of ice around a comet as it swings past the Sun.',
        theme: 'comet',
        hole: world({
            name: 'Comet Tail', par: 3, bag: ROLL,
            blurb: 'Putt along the gold rail to sweep around the bend. The ice holds your speed until you reach the green.',
            pads: [
                pad(2, -8, 4, 3, 0),
                A.road({ x: 4, z: -5, w: 4, kind: 'ice' }, [
                    ['line', 5], ['arc', 4, -Math.PI / 2], ['line', 2]
                ]),
                Object.assign(pad(-8, 1, 6, 6, 0), { round: { sw: 2, nw: 2, se: 1, ne: 1 } })
            ],
            extra: A.arc(0, 0, 5.9, 0, Math.PI / 2, { drawn: 'rail' }).concat([
                kerb(5.9, -8, 5.9, 0), kerb(0, 5.9, -2, 5.9)
            ]),
            tee: { x: 4, z: -6.5 }, aim: { x: 4, z: 2 }, cup: { x: -5, z: 4 }
        })
    });

    /* The Tree City — the forge's b6-02, the first keep since the Pop-Up
       Book (v1.295.0, the owner: "keep · fun 2/5 · difficulty 3 · look 4/5
       … The brush work for fairway a bit off and non sharp. Didn't test if
       there was collision with the trees. Cool map", a three on the par
       four). The ground is Climbing the Tree City's own, by the stream under
       the gold roof, read and baked by tools/forge.mjs: a dogleg right round
       the silver boles, rough off a painted fairway band (the fairway is a
       road, forge.js → holeOf, as the forged maps lay it).
       Finished with tools/forge-finish.mjs (--resample --fill -5,46.5,5.2
       --pond none --tour treecity) for what batch 7 learnt: the dug pond
       inside the corner is filled back in (the added water "looks bad and
       clip[s] the terrain", the owner on the Fields), and every tree the
       game cannot clear off the band is hard where it is drawn — ten more
       than the forge had, which left those on the band soft. The bot with a
       person's hands plays it in 3.75 (3.33 as rated). The brush work is
       the paint's, sharpened for every forged hole (render.js → the plate).
       Batch 7's copy: "Some trees dont have collision". Resampled again with
       the sampler's low rays (forge-sample.mjs → `low`): every cell of a
       trunk is hard now, not only its middle (a bole three cells across had
       a unit of soft bark either side of its post), and one tree by the
       first leg that the picture from above had missed altogether: 59 → 78
       hard cells, the ground unchanged. */
    add({
        id: 'treecity', title: 'The Tree City', world: 'Climbing the Tree City', kind: 'wild', tier: 2,
        caption: 'A dogleg par four in an evening wood of silver-barked giants with leaves of gold, along the stream below the city. The wood is the world\'s own.',
        theme: 'treecity',
        hole: (function () {
            var G = (G3.TOUR_GROUND || {}).treecity, field = G ? [{ grid: G }] : [];
            function on(p, inlay) { p.field = field; if (inlay) p.inlay = true; return p; }
            var ground = on(pad(-12, -3, 24, 109, 0, 'fairway'));   // all fairway since v1.356.0: "Everything can be a fairway here"
            ground.ghost = true;
            // The band, as forge.js → holeOf lays a dogleg: two roads with round ends meeting at the elbow.
            var fw = [-2.83, 1.19, 3.8, 46.64, 7, -7, 84.8];
            function leg(x0, z0, x1, z1) {
                return on(A.road({ x: x0, z: z0, dir: Math.atan2(x1 - x0, z1 - z0), w: fw[4], y: 0, kind: 'fairway', caps: true },
                    [['line', Math.hypot(x1 - x0, z1 - z0)]]), true);
            }
            var h = world({
                name: 'The Tree City', par: 4, long: true,
                blurb: 'Under the gold roof by the stream. The fairway turns right round the silver boles, and the trees are hard: cut the corner over them or play the band round. The green waits at the far end below the city\'s hill.',
                pads: [
                    ground,
                    on(pad(-4, -1, 2, 2, 0, 'fairway'), true),
                    leg(fw[0], fw[1], fw[2], fw[3]),
                    leg(fw[2], fw[3], fw[5], fw[6]),
                    on(pad(-10, 81.8, 6, 6, 0, 'green'), true)
                ],
                tee: { x: -3, z: 0 }, cup: { x: -7, z: 84.8 }
            });
            marks(h, G);
            h.paint = true;
            h.aim = { x: fw[2], z: fw[3] };
            return h;
        })()
    });

    /* The Glowwood, built by hand (v1.351.0). It was the fifth forge keep
       (batch 7, b7-01): a dogleg painted on a gentle patch of the world's
       ground, under a unit of relief from tee to green, stood round with the
       mushroom wood's caps when the world was off. The owner: "a weird and
       bad map … the mushrooms look bad. Redo it proper. Give me some
       verticality and challenge."

       So it climbs the Mother-Tree's roots, in tiers, the way Deck to Deck
       crosses the decks: every deck stands on its own root (`deck`, down to
       the floor), and between them is the dark. From a low deck by the rill
       the drive carries the pool on to the first terrace, whose back is the
       face of the second; the second shot turns left and up, on to a green
       on a knuckle of root four and a half units over the tee, with the
       drop on its left and the luminous trunks on its right. The hero's line
       is the knuckle hung out over the dark on the left: carry it from the
       tee and the green is a short iron away and above it; come up short of
       it and the ball is gone. A ramp up the right of the first terrace is
       the way along the ground, for a ball kept low. */
    add({
        id: 'glowwood', title: 'The Glowwood', world: 'Under the Fibre-Optic Willow', kind: 'alien', tier: 3,
        caption: 'A par four up the roots of the Mother-Tree, terrace by terrace, to a green on a knuckle of root over the dark.',
        theme: 'glowwood',
        hole: (function () {
            // Every deck goes down to the floor (theme surroundY, six under the tee): a tier is a root standing up out of the dark.
            function root(p) { p.deck = p.y + 6.2; return p; }
            var h = world({
                name: 'The Glowwood', par: 4, long: true,
                blurb: 'Up the Mother-Tree\'s roots. Carry the rill on to the first terrace, then turn left and climb: the green is on a knuckle of root over the dark. Brave, carry the knuckle out on the left from the tee and leave a short iron up.',
                pads: [
                    // the tee, a low deck by the rill
                    root(rounded(0, 2, 8, 8, 0, 'fairway')),
                    // the first terrace, the drive's
                    root(rounded(1, 31, 18, 26, 1.0, 'fairway')),
                    // the ramp up its right side to the second, for the ball kept low
                    root(pad(-8, 36, 5, 8, 1.0, 'fairway', 0, 0.2)),
                    // the second terrace: across the back of the first and out to the left
                    root(rounded(7, 52, 26, 16, 2.6, 'fairway')),
                    // the knuckle hung out on the left, the hero's
                    root(disc(20, 40, 3.2, 3.4, 'fairway')),
                    // the green's knuckle, and the green on it
                    root(rounded(13, 67, 14, 12, 4.6, 'fairway')),
                    circle(13, 68, 3.4, 'green', 4.6)
                ],
                /* The rill, at the foot of the roots: across the front of the
                   tee, and down the left under the knuckle and the green. A
                   ball that falls short of a deck splashes into it five units
                   down rather than vanishing (OOB_Y is under it). Live, the
                   hole stands in the Mother-Tree's clearing with her floor
                   just under the rill (PLACES): the roots rise out of it
                   and her curtain hangs behind the green. */
                water: [
                    A.rect(-20, 7, 46, 10, -5.4),
                    A.rect(23, 17, 8, 30, -5.4),
                    A.rect(23, 47, 8, 34, -5.4)
                ],
                extra: [
                    // the luminous trunks: across the right of the second terrace, and behind the green
                    A.tree(-2, 49, { y: 2.6, t: 0.9, h: 3.4 }),
                    A.tree(2.5, 55, { y: 2.6, t: 0.9, h: 3.4 }),
                    A.tree(6, 48.5, { y: 2.6, t: 0.8, h: 3.2 }),
                    A.tree(8, 72, { y: 4.6, t: 0.9, h: 3.6 }),
                    A.tree(17.5, 72.2, { y: 4.6, t: 0.9, h: 3.6 })
                ],
                tee: { x: 0, z: 1.5 }, cup: { x: 13.6, z: 68.4 }
            });
            h.aim = { x: 1, z: 34 };
            return h;
        })()
    });

    /* Batch 7's third copy (v1.356.0): three more forge keeps, each a
       dogleg par four on its world's own ground, built the way forge.js →
       holeOf builds a forged map but all fairway — the owner on the Tree
       City and the Glowwood: "the fairways dont need to be painted.
       Everything can be a fairway here". Only the green is painted
       (render.js → the plate). Each was finished with tools/forge-finish.mjs
       <id> --tour <tour id>, which wrote its grid, outs, trunks and water
       into tour-ground.js. `fw` is the band as forge.js lays it: [x0, z0,
       elbow x, elbow z, width, cup x, cup z]. */
    function forgedKeep(id, o) {
        var G = (G3.TOUR_GROUND || {})[id], field = G ? [{ grid: G }] : [];
        function on(p, inlay) { p.field = field; if (inlay) p.inlay = true; return p; }
        var ground = on(pad(o.ground[0], o.ground[1], o.ground[2], o.ground[3], 0, 'fairway'));
        ground.ghost = true;
        var fw = o.fw, gr = 3;
        function leg(x0, z0, x1, z1) {
            return on(A.road({ x: x0, z: z0, dir: Math.atan2(x1 - x0, z1 - z0), w: fw[4], y: 0, kind: 'fairway', caps: true },
                [['line', Math.hypot(x1 - x0, z1 - z0)]]), true);
        }
        var h = world({
            name: o.name, par: 4, long: true, blurb: o.blurb,
            pads: [
                ground,
                on(pad(o.tee.x - 1, o.tee.z - 1, 2, 2, 0, 'fairway'), true),
                leg(fw[0], fw[1], fw[2], fw[3]),
                leg(fw[2], fw[3], fw[5], fw[6]),
                on(pad(o.cup.x - gr, o.cup.z - gr, 2 * gr, 2 * gr, 0, 'green'), true)
            ],
            tee: o.tee, cup: o.cup
        });
        marks(h, G);
        h.paint = true;
        h.aim = { x: fw[2], z: fw[3] };
        return h;
    }

    /* b7-02, rated keep, fun 4, look 4, two on the par four: "Something
       strange on the fairway. Like some fuzzy shader of some transparent
       thing still left" — the band's paint, which is gone. Its third forging
       (batch 6: fun 3, look 4, "you should extend the playable area"). The
       bot with a person's hands: 3.08. */
    add({
        id: 'moor', title: 'Wool on the Thorn', world: 'Wool on the Thorn', kind: 'wild', tier: 2,
        caption: 'A dogleg left over a Highland moor that is all needle felt, under the cloud caught on its tor. The thorn and the felted boulders are the world\'s own.',
        theme: 'moor',
        hole: forgedKeep('moor', {
            name: 'Wool on the Thorn', ground: [-18, -12, 36, 97],
            fw: [0.02, 1.2, 0.55, 40.75, 7, -13, 62.69], tee: { x: 0, z: 0 }, cup: { x: -13, z: 62.69 },
            blurb: 'Up the felted moor and turn left under the tor. The thorn bushes are hard and the moor\'s water is wet; the green sits left on the last rise.'
        })
    });

    /* b7-03, rated fix, fun 5, difficulty right, look 5 — the best-rated map
       the forge has made: "Fairway and green coloring a bit off otherwise
       nice". The colouring was the plate's paint, a change to the renderer
       for every world hole rather than to this map, so it went straight in.
       Its third forging (laid along the wood's corridor in batch 7, lesson
       14). The bot with a person's hands: 3.17. */
    add({
        id: 'bamboo', title: 'The Bamboo Sea', world: 'The Bamboo Sea', kind: 'wild', tier: 2,
        caption: 'A dogleg par four down a corridor through giant bamboo, where typhoon swells roll over the canopy. The stalks are the world\'s own.',
        theme: 'bamboo',
        hole: forgedKeep('bamboo', {
            name: 'The Bamboo Sea', ground: [-18, -12, 36, 118],
            fw: [-0.06, 1.2, -1.65, 35.71, 7, -13, 64.93], tee: { x: 0, z: 0 }, cup: { x: -13, z: 64.93 },
            blurb: 'Down the corridor the wood leaves open, then left through the stalks to the green. The bamboo is hard: thread it or go round.'
        })
    });

    /* b7-07, rated keep, fun 4, look 5, `dull`, five on the par four:
       "Cool." The bot with a person's hands: 3.67, now and then out. */
    add({
        id: 'stampede', title: 'Stampede off the Cave Wall', world: 'Stampede off the Cave Wall', kind: 'wild', tier: 2,
        caption: 'A dogleg par four down a gorge of charcoal and ochre where Chauvet\'s painted herds run free. The rocks are the world\'s own.',
        theme: 'stampede',
        hole: forgedKeep('stampede', {
            name: 'Stampede off the Cave Wall', ground: [-18, -12, 36, 97],
            fw: [0.1, 1.2, 4, 47.65, 7, -7.69, 73.31], tee: { x: 0, z: 0 }, cup: { x: -7.69, z: 73.31 },
            blurb: 'Down the gorge with the herd. Drive right of the line to the elbow, then turn back left to a green under the cave wall.'
        })
    });

    /* The two keeps of batch 8 (v1.392.0), both carried from batch 7 and
       played on the v1.390.5 copy. b8-03, rated keep, fun 4, difficulty
       right, look 4, two on the par four (an eagle). The bot with a
       person's hands: 3.75. */
    add({
        id: 'birches', title: 'The Glass Birches', world: 'The Glass Birches', kind: 'wild', tier: 2,
        caption: 'A dogleg par four through a birch wood bowed under an ice storm, the trees springing free one by one. The birches are the world\'s own.',
        theme: 'birches',
        hole: forgedKeep('birches', {
            name: 'The Glass Birches', ground: [-18, -12, 36, 97],
            fw: [0.35, 1.15, 13.5, 44.2, 7, 8.25, 68], tee: { x: 0, z: 0 }, cup: { x: 8.25, z: 68 },
            blurb: 'Drive up the left through the iced birches to the elbow, then come back right to the green. The trunks are hard.'
        })
    });

    /* b8-04, rated keep, fun 3, difficulty right, look 3, five on the par
       four. The bot with a person's hands: 3.00. */
    add({
        id: 'sheerice', title: 'Sheer Ice', world: 'Sheer Ice', kind: 'wild', tier: 2,
        caption: 'A dogleg par four in the snow at the foot of a wall of ice seven hundred feet high. What stands in the snow is the world\'s own.',
        theme: 'sheerice',
        hole: forgedKeep('sheerice', {
            name: 'Sheer Ice', ground: [-18, -12, 36, 89],
            fw: [-0.07, 1.2, -1.81, 30.65, 7, 11.06, 47.16], tee: { x: 0, z: 0 }, cup: { x: 11.06, z: 47.16 },
            blurb: 'Straight up the snow under the wall, then turn left to the green. Anything that stands is hard.'
        })
    });

    /* ── inside the worlds (2026-12-26) ───────────────────────────────────

       The owner: "Can you use assets from the worlds to create some more long
       game maps? More Incorporated?" The forge's maps lie *in* a world; these
       are laid by hand *round* one thing in it, and that thing is the hole: a
       cake to go round, a castle with the flag in its yard, a zip that closes
       on the fairway, a stone that leans over it. What stands is hard, at the
       height it stands (tools/world-hole.mjs bakes it; tour-ground.js →
       `things`), and the world's water is water. README → "Inside the worlds".
       All of them are remixed since v1.616.0 (below), so no hole uses `inside` now.

       `green` is [x0, z0, x1, z1]; `fair` a list of [x, z] with `fairW`, the
       fairway where the rest is `rough` (only where the world itself shows the
       difference: red cloth and denim). `deep` is the other way about: all
       fairway but for these [x0, z0, x1, z1, width] of rough, the poppies. */
    function unpack(G) {
        if (!G || G.h) return G;
        var last = 0;
        G.h = G.q.map(function (e) { last += e; return last / 100; });
        last = 0; G.top = {};
        G.things.forEach(function (e) { last += e; G.top[last] = 1; });
        return G;
    }
    function inside(id, o) {
        var G = unpack((G3.TOUR_GROUND || {})[id]), field = G ? [{ grid: G }] : [], g = o.green;
        function on(p, inlay) { p.field = field; if (inlay) p.inlay = true; return p; }
        var b = G || { x0: -20, z0: -12, nx: 41, nz: 140, d: 1 };
        var ground = on(pad(b.x0, b.z0, (b.nx - 1) * b.d, (b.nz - 1) * b.d, 0, o.fair && !o.deep ? 'rough' : 'fairway'));
        ground.ghost = true;
        var pads = [ground, on(pad(o.tee.x - 1.5, o.tee.z - 1.5, 3, 3, 0, 'fairway'), true)], i;
        // `clear`: [x0, z0, x1, z1, half width] strips where the world's undergrowth is taken away, drawn and hard.
        function cleared(x, z) {
            return (o.clear || []).some(function (c) {
                var dx = c[2] - c[0], dz = c[3] - c[1], k = Math.max(0, Math.min(1, ((x - c[0]) * dx + (z - c[1]) * dz) / (dx * dx + dz * dz)));
                return Math.hypot(x - c[0] - dx * k, z - c[1] - dz * k) < c[4];
            });
        }
        function lane(p, q, w, kind) {
            pads.push(on(A.road({ x: p[0], z: p[1], dir: Math.atan2(q[0] - p[0], q[1] - p[1]), w: w, y: 0, kind: kind, caps: true },
                [['line', Math.hypot(q[0] - p[0], q[1] - p[1])]]), true));
            pads[pads.length - 1].grown = true;   // a lie, not a clearing: what grows there stays
        }
        (o.deep || []).forEach(function (r) { lane([r[0], r[1]], [r[2], r[3]], r[4], 'rough'); });
        for (i = 0; o.fair && i + 1 < o.fair.length; i++) lane(o.fair[i], o.fair[i + 1], o.fair[i][2] || o.fairW, 'fairway');
        pads.push(on(pad(g[0], g[1], g[2] - g[0], g[3] - g[1], 0, 'green'), true));
        var h = world({ name: o.name, par: o.par, long: true, blurb: o.blurb, pads: pads, tee: o.tee, cup: o.cup, flight: o.flight });
        if (G) {
            // `out`: [x0, z0, x1, z1] boxes out of bounds, where a ball could lie but never be played from.
            var outs = [];
            (o.out || []).forEach(function (r) {
                for (var z = r[1]; z <= r[3]; z++) for (var x = r[0]; x <= r[2]; x++) outs.push((z - G.z0) / G.d * G.nx + (x - G.x0) / G.d);
            });
            marks(h, { x0: G.x0, z0: G.z0, d: G.d, nx: G.nx, nz: G.nz, h: G.h, wet: G.wet, outs: outs,
                // Nothing stands on the tee or the green: the world is cleared there (render.js → place.clear).
                solid: G.solid.filter(function (c) {
                    var x = G.x0 + c[0] % G.nx * G.d, z = G.z0 + Math.floor(c[0] / G.nx) * G.d;
                    return !(x > g[0] - 1 && x < g[2] + 1 && z > g[1] - 1 && z < g[3] + 1) && !cleared(x, z) && Math.hypot(x - o.tee.x, z - o.tee.z) > 2.5;
                }) });
            /* A thing is in the ground at its own height, and a post a hair
               under its top: struck from the side, landed on from above. */
            var sg = h.solidGrid || (h.solidGrid = { x0: G.x0, z0: G.z0, d: G.d, nx: G.nx, nz: G.nz, h: G.h, on: {}, n: 0 });
            for (i in G.top) { sg.on[i] = -0.1; sg.n++; }
        }
        h.paint = h.turf = h.bakedThings = true;   // bakedThings: the seat comes in closer beside one (render-camera.js)
        if (o.aim) h.aim = o.aim;
        if (o.teePitch) h.teePitch = o.teePitch;
        if (o.clear) h.clearings = o.clear;   // …and not drawn (render.js → place.clear)
        return h;
    }
    function insideAt(id) {
        var G = (G3.TOUR_GROUND || {})[id];
        PLACES[id][1].at = G && G.at;
        return id;
    }
    /* Remixed: the bakery's cake, its gingerbread and its dog, in a country of
       sweets on the game's own ground, with sweets of our own standing in it
       (tools/bake-remix.mjs). It kept what was best in the first Off the Cake:
       the tee is on the top storey. CAKE is where it stands and its size, then
       its storeys as [half as wide, top], in its own metres. The green lies on
       a second, low cake (TART) in a lake of chocolate. */
    var CAKE = { x: 15, z: -1, s: 0.03, y: -0.1, tiers: [[600, 48], [519, 304], [379, 534], [249, 744]] };
    var TART = { x: 21, z: 88, s: 0.078, y: -0.35 };
    // [model, x, z, yaw off facing the tee, size]
    var GINGER = [['gingerpink', 1.5, 47, 0.85], ['gingerchoc', -1.5, 57.5, 1.1], ['gingerwhite', 1, 68, 1.35], ['gingerwhite', 25.5, 41, -0.7], ['gingerpink', 29, 52, -1], ['gingerchoc', 30.5, 63, -1.2],
        ['gingerpink', 10, 112, 0.2], ['gingerwhite', 21, 115, 0], ['gingerchoc', 32, 112, -0.2]], GINGER_S = 0.092;
    var BAKERS = [[6.4, 78.4, 0.5, 0.034], [3.6, 76.4, 0.7, 0.026], [33.4, 78, -0.5, 0.034], [15.6, 104, 0.1, 0.036], [26.6, 104, -0.1, 0.036]];
    var CANES = [[6.2, 40, 0.5, 0], [20.6, 36, 0.55, Math.PI], [7.6, 74, 0.5, 0], [24.6, 72, 0.5, Math.PI], [33, 88, 0.6, Math.PI], [8.4, 92, 0.6, 0]];
    var LOLLIES = { lollyred: [[2.6, 38, 1.5, 0.5], [27.6, 72, 1.7, -0.5], [38, 101, 1.9, -0.3]], lollyblue: [[23.6, 32.6, 1.4, -0.4], [0.4, 79, 1.6, 0.5], [40.6, 88, 2, -0.4]], lollygreen: [[-1.6, 41, 1.8, 0.6], [32, 70, 1.4, -0.6], [36, 84, 1.6, -0.6]] };
    var PUP = { x: 0.5, z: 101, s: 0.03 };
    function gingerWalls(q, y) {
        // 56 wide, 62 deep and 44 to the eaves, then the gable in two steps.
        return [[56, 66, 0, 44], [38, 64, 44, 58], [18, 64, 58, 76]].map(function (b) {
            var w = b[0] * GINGER_S, d = b[1] * GINGER_S;
            return Object.assign(wall(q[1] - w / 2, q[2] - d / 2, w, d, (b[3] - b[2]) * GINGER_S + (b[2] ? 0 : 1), { base: y + b[2] * GINGER_S - (b[2] ? 0 : 1), yaw: q[3], kind: 'unseen' }), { of: q[0] });
        });
    }
    add({
        id: 'cake', title: 'Off the Cake', world: 'Which One Is the Dog', kind: 'bizarre', tier: 2,
        caption: 'The tee is on top of a giant cake, over a gingerbread village. The flag is on a smaller cake in a lake of chocolate.',
        theme: 'cake',
        hole: (function () {
            var field = [].concat(A.massif(-26, 44, 14, 3.4, 5), A.massif(58, 50, 14, 3.8, 5), A.massif(56, 104, 15, 4.2, 5), A.massif(-24, 104, 14, 4, 5),
                [hill(9, 44, 6, 0.35), hill(18, 54, 6, 0.4), hill(8, 62, 6, 0.35)]);
            var park = A.commons(-20, [
                [40, [30, 'rough']],
                [58, [30, 'rough']],
                [{ d: 28, sz: 0.0001 }, [30, 'rough']],
                [18, [30, 'rough']]
            ], { w: 26, e: 26, s: 14, f: 22, mow: 14601 });
            var ground = A.shape(A.scoop(park.pads, { seed: 67 }), field);
            var lake = A.pond(ground, A.mere(21, 88, 17, 14, 1.7, 9971).concat([[18, 79, 5, 0.7], [22.5, 78, 4.4, 0.7], [13.6, 81, 4, 0.5]]));
            lake.syrup = true;
            var lawn = [[14, 41, 5.4, 6], [13.4, 48.6, 6.4, 6], [12.4, 56, 6.6, 6], [13.4, 63.6, 6.2, 5.6], [15.6, 69.6, 5.4, 4]].map(function (q, i) {
                return A.coast(A.inlay(ground, q[0], q[1], q[2], 'fairway', q[3]), 0.07, 9973 + i);
            });
            // Its storeys, a hair under the icing, and the lawn on the top one.
            function storey(x, z, r, y, kind) { return Object.assign(A.butte(x, z, r, r, y, { wild: 0, kind: kind }), { weathered: false }); }
            var tiers = CAKE.tiers.map(function (t) { return storey(CAKE.x, CAKE.z, t[0] * CAKE.s, CAKE.y + t[1] * CAKE.s - 0.05, 'wood'); });
            var island = storey(TART.x, TART.z, 101 * TART.s, TART.y + 22 * TART.s - 0.02, 'rough');
            var green = A.tourGreen([island], TART.x, TART.z - 0.3, 6.7, 6.7, { seed: 9983, wild: 0.015, host: island,
                bumps: [A.knob(TART.x - 3.4, TART.z + 1.6, 2.4, 0.24), A.terrace(TART.x + 1.6, TART.z + 1.4, 1.8, 2.6, 0.24)] });
            var h = A.build({
                name: 'Off the Cake', par: 4, long: true, shaped: true, open: true,
                blurb: 'Off the top of the cake and down the village street. Then over the chocolate to the little cake: whipped cream round the back stops a ball, and nothing stops a short one.',
                pads: ground.concat(lawn, tiers, [storey(CAKE.x, CAKE.z + 2.6, 4.2, CAKE.y + 749 * CAKE.s + 0.06, 'fairway'), island, green,
                    A.coast(A.inlay(ground, 4.4, 53.1, 1.6, 'sand', 2), 0.09, 9985), A.coast(A.inlay(ground, 20.2, 61, 1.7, 'sand', 2.1), 0.09, 9987)]),
                fence: A.widen(park.fence, 14, 14), water: [lake],
                extra: [].concat(A.forest(-14, 20, 5, 14, 10, 9991, { gap: 2.8 }), A.forest(44, 20, 5, 14, 10, 9993, { gap: 2.8 }), A.forest(-14, 80, 4, 12, 9, 9995, { gap: 2.8 }), A.forest(47, 82, 4, 12, 9, 9997, { gap: 2.8 })),
                tee: { x: CAKE.x, z: CAKE.z + 5.6 }, cup: { x: TART.x + 1.6, z: TART.z + 1.4 }, aim: { x: 13.4, z: 60 }
            });
            function at(x, z) { return G3.physics.surfaceTop(h, x, z).y; }
            function post(x, z, w, high, of) { h.walls.push(Object.assign(wall(x - w / 2, z - w / 2, w, w, high + 1, { base: at(x, z) - 1, kind: 'unseen' }), { of: of })); }
            GINGER.forEach(function (q) { h.walls.push.apply(h.walls, gingerWalls(q, at(q[1], q[2]))); });
            BAKERS.forEach(function (q) { post(q[0], q[1], 50 * q[3], 98 * q[3], 'gingerman'); });
            CANES.forEach(function (q) { post(q[0], q[1], 1.1 * q[2], 12 * q[2], 'candycane'); });
            Object.keys(LOLLIES).forEach(function (k) { LOLLIES[k].forEach(function (q) { post(q[0], q[1], 0.3 * q[2], 2.6 * q[2], k); }); });
            post(PUP.x, PUP.z, 270 * PUP.s, 380 * PUP.s, 'pupcake');
            // The whipped cream round the back of the green.
            for (var i = 0; i < 15; i++) {
                var t = (0.04 + 0.92 * i / 14) * Math.PI, w = 12 * TART.s;
                h.walls.push(Object.assign(wall(TART.x - 97 * TART.s * Math.cos(t) - w / 2, TART.z + 97 * TART.s * Math.sin(t) - w / 2, w * 1.4, w, 11 * TART.s, { base: TART.y + 21 * TART.s, yaw: Math.PI / 2 + t, kind: 'unseen' }), { of: 'tart' }));
            }
            return h;
        }()),
        pitch: 0.42,
        remix: ['gingerpink', 'gingerwhite', 'gingerchoc'].map(function (k) {
            return { k: k, at: GINGER.filter(function (q) { return q[0] === k; }).map(function (q) { return [q[1], q[2], GINGER_S, Math.PI + -q[3]]; }) };
        }).concat(Object.keys(LOLLIES).map(function (k) {
            return { k: k, at: LOLLIES[k].map(function (q) { return [q[0], q[1], q[2], q[3]]; }) };
        }), [
            { k: 'bigcake', at: [[CAKE.x, CAKE.z, CAKE.s, 0, CAKE.y]] },
            { k: 'tart', at: [[TART.x, TART.z, TART.s, 0, TART.y]] },
            { k: 'gingerman', at: BAKERS.map(function (q) { return [q[0], q[1], q[3], Math.PI - q[2]]; }) },
            { k: 'candycane', at: CANES.map(function (q) { return [q[0], q[1], q[2], q[3]]; }) },
            { k: 'pupcake', at: [[PUP.x, PUP.z, PUP.s, Math.PI - 0.12]] },
            { k: 'gumdrop', at: [[7.6, 45, 1], [6.2, 63, 1.2], [21, 47.6, 1.1], [22.4, 66, 0.9], [7, 71.6, 1.3], [10, 74.6, 0.8], [28.4, 76, 1.2], [12, 105, 1.3], [30.6, 104, 1.1], [0, 74, 1.5], [34, 58, 1.4], [-4.6, 50, 1.6]],
                hue: ['#e5484d', '#f2b632', '#4fb36b', '#3f8fe0', '#e66bb0', '#f2b632', '#e5484d', '#3f8fe0', '#4fb36b', '#e66bb0', '#e5484d', '#f2b632'] },
            { strew: [[14, 34, 8, 3], [2, 62, 5, 9], [26, 57, 4, 9], [18, 77, 9, 2.4]], n: 700, size: 0.2, colours: ['#e5484d', '#f2b632', '#4fb36b', '#3f8fe0', '#ffffff', '#e66bb0'] }
        ])
    });

    /* Remixed (v1.609.0): the long-necked dinosaurs of the Jurassic ford, in a
       valley of the game's own. It was Under the Leaning Stone, on a world that
       took longer to draw than any other. LONG is [model, x, z, size, yaw]; a
       yaw of nothing looks up the hole, and a quarter turn to the left. */
    var LONG = [['longneck', 12.4, 63, 1.2, Math.PI / 2], ['longdrink', -2, 27, 0.9, 0.5], ['longarch', 21.4, 107.2, 1.1, -Math.PI / 2], ['longarch', -1.4, 105.4, 1.1, Math.PI / 2], ['longneck', 38, 86, 1, 2.6], ['longneck', -12, 74, 0.8, 1.2]];
    function longWalls(q, y) {
        var c = Math.cos(q[4]), n = Math.sin(q[4]), s = q[3], out = [];
        // A box in the animal's own metres: across it, along it, and from y0 up to y1.
        function box(x, z, w, d, y0, y1) {
            var b = wall(q[1] + (x * c + z * n) * s - w * s / 2, q[2] + (-x * n + z * c) * s - d * s / 2, w * s, d * s, (y1 - y0) * s + (y0 ? 0 : 0.5), { base: y + y0 * s - (y0 ? 0 : 0.5), yaw: q[4], kind: 'unseen' });
            b.of = q[0]; out.push(b);
        }
        [-1.17, 1.17].forEach(function (x) { box(x, -3.25, 1.3, 1.4, 0, 6); box(x, 3.25, 1.2, 1.3, 0, 6.4); });
        box(0, -0.3, 3, 8.6, 5.6, 8.3); box(0, -6.2, 1, 3.4, 4.2, 6); box(0, -9, 0.4, 2.6, 3.4, 4.6);
        // The neck in five pieces, along the line it is posed on (tools/bake-remix.mjs).
        var pose = { longneck: [0, 1], longarch: [-0.2, 1.4], longdrink: [-1.75, 1.12] }[q[0]], i, u, a, Y, Z;
        for (i = 0; i < 5; i++) {
            u = (i + 0.5) / 5; a = Math.min(1, u / 0.6); a = pose[0] * a * a * (3 - 2 * a);
            Y = 5.45 * pose[1] * u; Z = 4.15 * pose[1] * u;
            var up = 8.3 + Y * Math.cos(a) + Z * Math.sin(a), on = 4.4 + Z * Math.cos(a) - Y * Math.sin(a), r = 0.95 - 0.5 * u;
            box(0, on, r * 2, 1.5, up - 0.75 * pose[1], up + 0.75 * pose[1]);
        }
        return out;
    }
    add({
        id: 'spires', title: 'Under the Long Necks', world: 'The Long Necks\' Ford', kind: 'wild', tier: 2,
        caption: 'Dinosaurs as tall as towers have stopped to feed. The flag is under two crossed necks, and one stands in the way.',
        theme: 'spires',
        hole: (function () {
            var field = [].concat(A.massif(-26, 48, 14, 3.8, 5), A.massif(56, 54, 14, 4, 5), A.massif(52, 108, 14, 4.4, 5), A.massif(-26, 104, 14, 4, 5),
                [hill(6, 42, 7, 0.45), hill(25, 47, 7, 0.45), hill(27, 74, 6, 0.4), hill(1, 80, 6, 0.4), hill(12, 76, 6, 0.3)]);
            var park = A.commons(-3, [
                [{ d: 11, y: 0.7 }, [10, 'rough'], [10, 'fairway'], [10, 'rough']],
                [{ d: 3.4, sz: -0.2059, reach: [0.4, 2] }, [30, 'rough']],
                [111, [30, 'rough']]
            ], { w: 26, e: 26, s: 14, f: 24, mow: 14501 });
            var ground = A.shape(A.scoop(park.pads, { seed: 67 }), field);
            var river = A.pond(ground, A.burn([[-26, 26], [-14, 28.6], [-3, 33], [4, 31], [12, 25.6], [21, 23], [30, 24.6], [40, 22], [56, 25]], 4.2, 0.8, 9961));
            var lawn = [[14, 43, 8, 6.4], [13.6, 51, 8.6, 6.4], [12, 70, 9, 6], [10, 78.6, 7.4, 6], [10, 87, 8, 4]].map(function (q, i) {
                return A.coast(A.inlay(ground, q[0], q[1], q[2], 'fairway', q[3]), 0.07, 9963 + i);
            });
            var green = A.coast(A.inlay(ground, 10, 95, 7.4, 'green', 5.2), 0.07, 9971);
            A.sculptGreen(ground, green, [A.knob(5, 97, 3.4, 0.26), A.knob(15.4, 93, 3.2, 0.22), A.terrace(10, 98.4, 1.8, 3.8, 0.22)]);
            var h = A.build({
                name: 'Under the Long Necks', par: 4, long: true, shaped: true, open: true,
                blurb: 'Drive over the ford. Then keep it low, under the belly or the tail, or go all the way round. Its legs are as hard as trees.',
                pads: ground.concat(lawn, [green,
                    A.coast(A.inlay(ground, 2, 91.6, 2, 'sand', 1.8), 0.09, 9981), A.coast(A.inlay(ground, 18.6, 97, 1.8, 'sand', 2.2), 0.09, 9983), A.coast(A.inlay(ground, 23, 50, 2, 'sand', 1.7), 0.09, 9985)]),
                fence: A.widen(park.fence, 14, 14), water: [river],
                extra: [].concat(A.forest(-15, 50, 4, 10, 9, 9987, { gap: 2.6 }), A.forest(44, 34, 4, 14, 10, 9989, { gap: 2.6 }), A.forest(12, 122, 18, 3.5, 16, 9991, { gap: 2.4 })),
                tee: { x: 15, z: 7.4 }, cup: { x: 9, z: 94.6 }, aim: { x: 13, z: 48 }
            });
            LONG.forEach(function (q) { q[5] = G3.physics.surfaceTop(h, q[1], q[2]).y - 0.1; longWalls(q, q[5]).forEach(function (w) { h.walls.push(w); }); });
            return h;
        }()),
        pitch: -0.02,
        remix: ['longneck', 'longarch', 'longdrink'].map(function (k) {
            return { k: k, at: LONG.filter(function (q) { return q[0] === k; }).map(function (q) { return [q[1], q[2], q[3], q[4], q[5]]; }) };
        }).concat([
            { k: 'diplo', path: [[-70, 150], [-30, 142], [10, 138], [50, 141], [90, 150]], n: 7, size: 1, speed: 0.9, spread: 5, gait: 0.35 },
            { k: 'palm', at: [[-6, 40, 0.5, 0.3], [30, 37, 0.55, 2.1], [35, 60, 0.6, 1.2], [-8, 60, 0.55, 4], [31, 98, 0.6, 5], [-11, 94, 0.6, 2.7], [33, 16, 0.5, 0.9], [0, 13, 0.45, 3.3]] },
            { strew: [[3, 47, 5, 6], [26, 58, 5, 6], [-2, 86, 5, 8], [24, 84, 5, 8], [22, 17, 5, 1.8]], n: 500, size: 0.22, colours: ['#f7e08a', '#ffffff', '#e8a13c'], keep: [[15, 8, 9]] }
        ])
    });
    /* Remixed (v1.611.0): the sky whales of a rainy city, over islands of the
       game's own in an evening sea. It was Zip It. Three humpbacks swim round
       the last island at the height an iron flies, and each is solid: a box for
       every quarter of it, on the same turn it is drawn by (render-remix → pod). */
    var PODS = {
        humpback: { k: 'humpback', ring: [12, 111, 14], w: -0.2, y: 5.1, n: 3, size: 0.75 },
        bluewhale: { k: 'bluewhale', ring: [-10, 66, 36], w: 0.055, y: 11.5, n: 3, size: 0.85, beat: 0.9 }
    };
    // How long each is in its own metres, and [along, half its width, belly, back] of it, nose first, in shares of that.
    var WHALE = {
        humpback: [14, [[0.33, 0.085, -0.11, 0.045], [0.12, 0.11, -0.125, 0.09], [-0.1, 0.09, -0.1, 0.11], [-0.31, 0.04, -0.06, 0.08]], 0.22],
        bluewhale: [26, [[0.36, 0.06, -0.065, 0.03], [0.15, 0.07, -0.078, 0.055], [-0.08, 0.063, -0.065, 0.062], [-0.3, 0.035, -0.04, 0.05]], 0.23]
    };
    function podWalls(E) {
        var W = WHALE[E.k], L = W[0] * E.size, side = E.w < 0 ? 1 : -1, r = E.ring[2], all = [], i;
        for (i = 0; i < E.n; i++) W[1].forEach(function (q) {
            var w = 2 * q[1] * L, d = W[2] * L, b = wall(E.ring[0] + side * r - w / 2, E.ring[1] - d / 2, w, d, (q[3] - q[2]) * L, { base: E.y + q[2] * L, kind: 'unseen' });
            b.orbit = { x: E.ring[0], z: E.ring[1], w: E.w, r: r, phase: (E.phase || 0) + i / E.n * 2 * Math.PI - side * q[0] * L / r, air: true };
            b.of = E.k; all.push(b);
        });
        return all;
    }
    add({
        id: 'zip', title: 'The Whale Road', world: 'After Rain, the Whales', kind: 'wild', tier: 3,
        caption: 'Three islands in an evening sea, and whales swimming through the air between them. They go round the last flag at the height of an iron shot.',
        theme: 'zip',
        hole: (function () {
            var I = A.isles, head = I.cliff(15, 2.2, 4.4, 3.6, 0.8, { sheer: true });
            var first = I.cliff(14, 41, 13, 19, 0.7, { sheer: true, wild: 0.08, bays: [[34, 30, 0.3, 0.4], [-4, 52, 0.22, 0.35]] });
            var mid = I.cliff(24, 83, 10.5, 11.5, 1.2, { sheer: true, wild: 0.09, bays: [[8, 80, 0.25, 0.4]] });
            var last = I.cliff(12, 111, 9.6, 8.6, 2, { sheer: true, wild: 0.07 });
            A.shape([first], [A.hill(6.5, 36, 4.6, 0.7), A.hill(20.5, 48, 5, 0.8), A.hill(12, 53.5, 4, 0.35)]);
            A.shape([mid], [A.hill(29, 87.5, 4.6, 0.8), A.hill(27.6, 76, 3.4, 0.5)]);
            A.shape([last], [A.hill(12.5, 116.6, 2.8, 0.7)]);
            var h = I.hole('The Whale Road', 5, 'Island to island. The whales swim round the last one at the height an iron flies: wait for the gap, or hit one and be sent back.', [
                first, head, mid, last,
                I.lay(head, 15, 2.6, 2.9, 2.6, 'fairway'),
                I.lay(first, 13.6, 41, 5.4, 13.5, 'fairway'),
                I.lay(first, 20.6, 38.4, 2, 2.7, 'sand', { wild: 0.05 }),
                I.lay(first, 6.6, 47, 1.7, 2.3, 'sand', { wild: 0.05 }),
                I.lay(mid, 22.6, 82.5, 5.2, 7, 'fairway'),
                I.lay(mid, 30.1, 82, 1.8, 2.2, 'sand', { wild: 0.05 }),
                A.tourGreen([last], 12, 110.4, 6, 5, { seed: 9671, wild: 0.05, host: last, bumps: [A.knob(8.6, 112.4, 2.6, 0.2), A.terrace(14, 112.6, 2, 4, 0.24)] }),
                I.lay(last, 17.6, 106.6, 1.6, 1.3, 'sand', { wild: 0.05 })
            ], [], { x: 15, z: 4.4 }, { x: 12.8, z: 110.6 });
            h.walls = h.walls.concat(podWalls(PODS.humpback), podWalls(PODS.bluewhale));
            h.aim = { x: 14, z: 44 };
            return h;
        }()),
        pitch: 0.06,
        remix: [
            PODS.humpback, PODS.bluewhale,
            { k: 'dolphin', ring: [17.6, 16.5, 4.4], w: -0.55, y: -1, n: 5, size: 0.6, bob: 2, beat: 5 }
        ]
    });

    /* Remixed: the castle of the Not Giants plain and its four-armed knight on
       a park of the game's own, with the mammoths of another world marching on
       it. Its first ground was the plain's, a dark blur up close. The gate is
       open (tools/bake-remix.mjs), so there are two ways in: a high one over
       the wall, or a low one over the drawbridge and through the arch. */
    var KEEP = { x: 15, z: 74.5, s: 0.58 };
    // The castle to the ball, in its own metres (YARD and CASTLE in the world's part), its front towards the tee.
    function castleWalls(K) {
        var out = [], s = K.s;
        function box(x, z, w, d, h, base, yaw) {
            out.push(wall(K.x - (x + w) * s, K.z - (z + d) * s, w * s, d * s, (h - (base || 0)) * s + (base ? 0 : 0.5), { base: base ? base * s : -0.5, yaw: yaw || 0, kind: 'unseen' }));
            out[out.length - 1].of = 'castle';   // the thing in `remix` it is the solid part of
        }
        function tower(x, z, r, h, roof) {
            [0, 1, 2].forEach(function (k) { box(x - r * 0.88, z - r * 0.5, r * 1.76, r, h + 1, 0, k * Math.PI / 3); });
            box(x - r * 0.5, z - r * 0.5, r, r, h + roof * 0.55, h);
        }
        box(-18.9, -15, 1.8, 30, 9.8); box(17.1, -15, 1.8, 30, 9.8);
        box(-18, 14.1, 13.6, 1.8, 3.4); box(4.4, 14.1, 13.6, 1.8, 3.4);   // the low front wall
        box(-18, -15.9, 36, 1.8, 9.8);
        box(-2.7, 13.8, 0.6, 2.5, 12); box(2.1, 13.8, 0.6, 2.5, 12); box(-2.1, 13.8, 4.2, 2.5, 12, 5.4);
        [-1, 1].forEach(function (i) {
            tower(i * 4.3, 15.3, 2.3, 12.4, 6.2); tower(i * 18, 15, 3.8, 17.5, 9.5); tower(i * 18, -15, 3.8, 30.5, 11.5); tower(i * 11.8, -10.7, 3.1, 25.5, 10.5);
        });
        box(-13, -14.7, 26, 8.6, 15); box(-13, -12.4, 26, 4, 20, 15); box(-4.2, -14.4, 8.4, 7.4, 37, 14); box(-1.6, -12.3, 3.2, 3.2, 47, 37);
        return out;
    }
    add({
        id: 'castle', title: 'Storm the Castle', world: 'Not Giants but Windmills', kind: 'after', tier: 2,
        caption: 'A mammoth army marches on the castle, and a four-armed giant stands guard. The flag is in the yard.',
        theme: 'castle',
        hole: (function () {
            var K = KEEP, field = [].concat(A.massif(-17, 42, 12, 3.0, 5), A.massif(50, 40, 12, 2.4, 5),
                [hill(9, 33, 5, 0.3), hill(21, 40, 5, 0.34), hill(13, 52, 5, 0.26), hill(27, 25, 6, 0.5), hill(2, 22, 6, 0.45)]);
            var park = A.commons(-3, [
                [{ d: 11, y: 2.6 }, [10, 'rough'], [10, 'fairway'], [10, 'rough']],
                [{ d: 8, sz: -0.325, reach: [0.8, 2.2] }, [30, 'rough']],
                [9, [30, 'rough']],
                [9, [7, 'rough'], [14, 'fairway'], [9, 'rough']],
                [14, [6, 'rough'], [18, 'fairway'], [6, 'rough']],
                [10, [8, 'rough'], [13, 'fairway'], [9, 'rough']],
                [9, [30, 'rough']],
                [18, [4, 'rough'], [22, 'fairway'], [4, 'rough']],
                [16, [30, 'rough']]
            ], { w: 24, e: 24, s: 14, f: 26, mow: 13901 });
            var ground = A.shape(A.scoop(park.pads, { seed: 41 }), field);
            var moat = A.burn([[-14, 69], [-9, 65.5], [-2, 63.4], [7, 62.8], [15, 62.9], [23, 62.7], [32, 63.4], [39, 65.6], [44, 70]], 2.5, 0.8, 9411);
            var water = A.pond(ground, moat);
            var green = A.coast(A.inlay(ground, 18, 72.2, 5.9, 'green', 4.6), 0.06, 9413);
            A.sculptGreen(ground, green, [A.knob(13.6, 74.2, 3.2, 0.24), A.terrace(17.6, 75.6, 1.8, 3.2, 0.16)]);
            var bridge = pad(K.x - 1.45, 60.5, 2.9, 5.1, 0.12, 'wood');
            return A.build({
                name: 'Storm the Castle', par: 4, long: true, shaped: true, open: true,
                blurb: 'The flag is in the castle yard. Pitch over the low wall between the towers, or run one over the drawbridge and through the gate.',
                pads: ground.concat([green, bridge,
                    A.coast(A.inlay(ground, 9.4, 44.5, 2.6, 'sand', 1.7), 0.09, 9415), A.coast(A.inlay(ground, 22, 50, 2.2, 'sand', 1.5), 0.09, 9417)]),
                fence: A.widen(park.fence, 14, 14), water: [water],
                extra: castleWalls(K).concat(
                    Object.assign(wall(4.4, 49.2, 4, 3, 10, { base: -0.4, kind: 'unseen' }), { of: 'knight' }),
                    A.forest(-7, 14, 4, 12, 9, 9421, { gap: 2.6 }), A.forest(38, 8, 4, 9, 7, 9423, { gap: 2.6 }),
                    A.forest(-12, 84, 5, 10, 10, 9425, { gap: 2.6 }), A.forest(46, 88, 4, 9, 8, 9427, { gap: 2.6 })),
                tee: { x: 15, z: 6.6 }, cup: { x: 20.8, z: 71.6 }, aim: { x: 16.5, z: 48 },
                // In the yard the camera stays inside the walls (render-camera.js → seatFor).
                seatRoom: { x0: 6, z0: 66.9, x1: 24, z1: 77.2 }
            });
        }()),
        pitch: 0.08,
        remix: [
            { k: 'castle', at: [[KEEP.x, KEEP.z, KEEP.s, Math.PI, 0]] },
            { k: 'knight', at: [[6.4, 52.2, 0.5, Math.PI - 0.2]] },
            { k: 'mammoth', path: [[78, 8], [60, 18], [45, 29], [33, 40], [25, 49.5], [23, 55], [29, 58.8], [40, 60.5], [54, 66], [70, 80]], n: 24, size: 1.05, speed: 0.9, spread: 1.2, gait: 0.35 }
        ]
    });

    /* Remixed: the green city, whose own road was a smear beside the ball. The
       road is brick laid on the game's ground (render-remix.js → road), with
       the mown grass following it, and the poppies are standing flowers. */
    add({
        id: 'road', title: 'Follow the Yellow Road', world: 'The Road Through the Poppies', kind: 'after', tier: 2,
        caption: 'A par five on yellow brick, winding through the poppies to the gate of the green city.',
        theme: 'road',
        hole: (function () {
            var way = [[15, -8], [15, 6], [18, 18], [24, 31], [23, 45], [13, 56], [6, 68], [9, 81], [15, 92], [15, 104], [15, 114]];
            var field = [].concat(A.massif(-20, 40, 14, 3.4, 5), A.massif(54, 62, 15, 3.8, 5), A.massif(52, 8, 11, 2.2, 5),
                [hill(6, 34, 7, 0.55), hill(30, 54, 7, 0.5), hill(20, 70, 6, 0.45), hill(-4, 72, 7, 0.6), hill(16, 42, 5, 0.25), hill(10, 62, 4, 0.2)]);
            var park = A.commons(-3, [
                [{ d: 11, y: 2.4 }, [10, 'rough'], [10, 'fairway'], [10, 'rough']],
                [{ d: 8, sz: -0.3, reach: [0.8, 2.2] }, [30, 'rough']],
                [70, [30, 'rough']],
                [36, [30, 'rough']]
            ], { w: 26, e: 26, s: 14, f: 34, mow: 14001 });
            var ground = A.shape(A.scoop(park.pads, { seed: 43 }), field);
            var water = A.pond(ground, A.burn([[-24, 80], [-14, 84], [-4, 86.5], [6, 87.4], [15, 87], [24, 88], [34, 86.5], [44, 88.5], [54, 92]], 1.9, 0.7, 9511));
            var lawn = [[19.5, 24, 4.4, 5.6], [23.5, 34, 5.2, 6.4], [23, 44, 5.6, 5.6], [17, 52.5, 5.4, 4.8], [9.5, 61, 5, 5.4], [6.5, 70, 5, 5.6], [8.5, 78.5, 4.8, 4.6]].map(function (q, i) {
                return A.coast(A.inlay(ground, q[0], q[1], q[2], 'fairway', q[3]), 0.06, 9513 + i);
            });
            var green = A.coast(A.inlay(ground, 15, 101, 7.4, 'green', 5.6), 0.06, 9531);
            A.sculptGreen(ground, green, [A.knob(9.6, 103.4, 3.6, 0.26), A.knob(20.4, 98.6, 3.4, 0.22), A.terrace(15, 104.6, 1.8, 3.6, 0.2)]);
            return A.build({
                name: 'Follow the Yellow Road', par: 5, long: true, shaped: true, open: true,
                blurb: 'The mown grass follows the road, and the poppies fill the bends. Stay on the brick, or cut the corners over the red.',
                pads: ground.concat(lawn, [green, pad(13.4, 84.6, 3.2, 5, 0.1, 'wood'),
                    A.coast(A.inlay(ground, 4.2, 96, 2.2, 'sand', 1.6), 0.09, 9541), A.coast(A.inlay(ground, 23.4, 103, 1.8, 'sand', 2.2), 0.09, 9543),
                    A.coast(A.inlay(ground, 16.6, 38, 2, 'sand', 2.8), 0.09, 9545)]),
                fence: A.widen(park.fence, 14, 14), water: [water],
                extra: [wall(-27, 116.2, 84, 2, 9, { base: -0.5, kind: 'unseen' }), wall(5.6, 115, 18.8, 2, 10, { base: -0.5, kind: 'unseen' })].map(function (w) { w.of = 'city'; return w; }).concat(
                    A.forest(34, 24, 4, 10, 11, 9551, { gap: 2.4 }), A.forest(-6, 50, 4, 9, 10, 9553, { gap: 2.4 }), A.forest(36, 74, 5, 7, 9, 9555, { gap: 2.4 })),
                tee: { x: 15, z: 6.2 }, cup: { x: 16.4, z: 100.4 }, aim: { x: 22, z: 40 }
            });
        }()),
        pitch: 0.08,
        remix: [
            { k: 'city', at: [[15, 120, 0.16, 0, -0.1]] },
            { road: [[15, -9], [15, 6], [18, 18], [24, 31], [23, 45], [13, 56], [6, 68], [9, 78], [15, 85], [15, 90], [11, 94], [6.6, 101], [9.6, 108], [15, 112], [15, 116.4]], w: 2.4 },
            { strew: [[8, 30, 9, 13], [33, 40, 8, 14], [28, 62, 14, 9], [-6, 66, 9, 14], [18, 76, 8, 7], [2, 48, 9, 8], [30, 80, 12, 5]], n: 1800, size: 0.3,
                colours: ['#e3261b', '#d81f1a', '#f0402a', '#c81516'], keep: [[15, 6, 7]] }
        ]
    });

    /* Remixed: the mill, the bridge and the round-doored houses of that hill, in
       a valley of the game's own. The houses face the tee over the green, and
       two more stand by the fairway. [model, x, z, yaw, size] */
    var DOORS = [['houseblue', 2, 100, 0.12], ['housered', 13, 102.4, 0], ['houseviolet', 24, 100.4, -0.1], ['houseviolet', 7.5, 113.6, 0.08], ['houseblue', 19, 114.4, -0.05], ['housered', 30, 113, -0.2],
        ['housered', -3, 58, 0.8], ['houseblue', 33, 64, -0.8]], DOOR = 0.52, MILL = { x: 18.7, z: 30.6, s: 0.3 }, SPAN = { x: 8.8, z: 23.6, s: 0.22, y: -0.6 };
    function doorWalls(q) {
        // The front is seven metres and a half either side, the mound eleven deep, the garden fence five in front.
        var c = Math.cos(q[3]), n = Math.sin(q[3]), out = [];
        function box(x, z, w, d, h) {
            var X = q[1] - (x * c + z * n) * DOOR, Z = q[2] - (-x * n + z * c) * DOOR;
            var b = wall(X - w * DOOR / 2, Z - d * DOOR / 2, w * DOOR, d * DOOR, h * DOOR + 1, { base: q[5] - 1, yaw: q[3], kind: 'unseen' });
            b.of = q[0]; out.push(b);
        }
        box(0, -3.4, 13, 6.4, 5); box(0, -7.6, 9, 4, 3.4); box(0, -3, 7, 5, 6.6);
        return out;
    }
    add({
        id: 'millpond', title: 'Mill Meadow', world: 'The Hill of Round Doors', kind: 'wild', tier: 2,
        caption: 'Over the stream by the old water mill, and up to a village of round doors. The flag is at the foot of its gardens.',
        theme: 'millpond',
        hole: (function () {
            var field = [].concat(A.massif(-26, 40, 14, 3.6, 5), A.massif(58, 48, 14, 3.8, 5), A.massif(52, 100, 15, 4.6, 5), A.massif(-24, 100, 14, 4.4, 5),
                [hill(7, 44, 7, 0.5), hill(24, 48, 7, 0.45), hill(13, 58, 6, 0.4), hill(3, 70, 6, 0.4)]);
            var park = A.commons(-3, [
                [{ d: 11, y: 0.7 }, [10, 'rough'], [10, 'fairway'], [10, 'rough']],
                [{ d: 3.4, sz: -0.2059, reach: [0.4, 2] }, [30, 'rough']],
                [57.6, [30, 'rough']],
                [{ d: 10, sz: 0.22, reach: [1.4, 3] }, [30, 'rough']],
                [26, [30, 'rough']],
                [{ d: 6, sz: 0.4, reach: [0.8, 2.2] }, [30, 'rough']],
                [18, [30, 'rough']]
            ], { w: 26, e: 26, s: 14, f: 22, mow: 14401 });
            var ground = A.shape(A.scoop(park.pads, { seed: 61 }), field);
            var stream = A.pond(ground, A.burn([[-26, 28], [-14, 25], [-3, 23.4], [9, 23.6], [18, 24.4], [27, 24.6], [36, 22], [46, 24], [56, 21]], 4.3, 0.8, 9911));
            var lawn = [[11, 41, 7, 6], [12, 48.6, 8, 6.4], [13, 55, 8.4, 6], [11.4, 61, 7.6, 5.4], [13, 85, 7.4, 2.6]].map(function (q, i) {
                return A.coast(A.inlay(ground, q[0], q[1], q[2], 'fairway', q[3]), 0.07, 9913 + i);
            });
            var green = A.coast(A.inlay(ground, 13, 91, 7.6, 'green', 5), 0.07, 9931);
            A.sculptGreen(ground, green, [A.knob(8, 93, 3.4, 0.26), A.knob(18.6, 89.2, 3.2, 0.22), A.terrace(13, 94, 1.8, 3.8, 0.22)]);
            function deck(z, y, sz) { return Object.assign(pad(SPAN.x - 0.95, z, 1.9, 7, y, 'wood', 0, sz), { hover: true }); }
            var h = A.build({
                name: 'Mill Meadow', par: 4, long: true, shaped: true, open: true,
                blurb: 'Drive over the stream, with the mill on your left. Then climb to the green at the garden gates: too long, and you are knocking on a door.',
                pads: ground.concat(lawn, [green, deck(SPAN.z - 7, 0.1, 0.08), deck(SPAN.z, 0.66, -0.08),
                    A.coast(A.inlay(ground, 4.8, 87.4, 1.9, 'sand', 1.7), 0.09, 9941), A.coast(A.inlay(ground, 21.6, 93, 1.8, 'sand', 2.1), 0.09, 9943), A.coast(A.inlay(ground, 23.6, 54, 2, 'sand', 1.6), 0.09, 9945)]),
                fence: A.widen(park.fence, 14, 14), water: [stream],
                extra: [].concat(
                    [[-0.86, 0.22], [0.86, 0.22]].map(function (e) { return Object.assign(wall(SPAN.x + e[0] - 0.11, SPAN.z - 7, 0.22, 14, 1.6, { base: -0.7, kind: 'unseen' }), { of: 'bridge' }); }),
                    [Object.assign(wall(MILL.x - 9.6 * MILL.s, MILL.z - 10.5 * MILL.s, 19.2 * MILL.s, 21 * MILL.s, 8.6, { base: -0.6, kind: 'unseen' }), { of: 'mill' })],
                    A.forest(-14, 12, 4, 14, 9, 9951, { gap: 2.6 }), A.forest(43, 10, 4, 10, 8, 9953, { gap: 2.6 }), A.forest(-14, 70, 4, 9, 8, 9955, { gap: 2.6 }), A.forest(44, 74, 4, 9, 8, 9957, { gap: 2.6 })),
                tee: { x: 14, z: 7.4 }, cup: { x: 12, z: 90.4 }, aim: { x: 11.2, z: 50 }
            });
            // The houses stand where the ground is, so they come after it.
            DOORS.forEach(function (q) { q[5] = G3.physics.surfaceTop(h, q[1], q[2]).y; doorWalls(q).forEach(function (w) { h.walls.push(w); }); });
            return h;
        }()),
        pitch: 0.08,
        remix: ['houseblue', 'housered', 'houseviolet'].map(function (k) {
            return { k: k, at: DOORS.filter(function (q) { return q[0] === k; }).map(function (q) { return [q[1], q[2], DOOR, Math.PI + q[3], q[5]]; }) };
        }).concat([
            { k: 'mill', at: [[MILL.x, MILL.z, MILL.s, Math.PI, -0.25]] },
            { k: 'millwheel', at: [[MILL.x, MILL.z - 15.5 * MILL.s, MILL.s, Math.PI, 5.5 * MILL.s - 0.25]], turn: 0.4 },
            { k: 'bridge', at: [[SPAN.x, SPAN.z, SPAN.s, 0, SPAN.y]] },
            { strew: [[0, 41, 5, 6], [28, 44, 5, 6], [2, 62, 6, 8], [25, 70, 6, 9], [22, 16, 5, 1.8], [2, 16, 4, 1.8]], n: 800, size: 0.24,
                colours: ['#fff6e0', '#f7d23c', '#e36aa8', '#8a63d6', '#ffffff'], keep: [[14, 8, 9]] }
        ])
    });

    /* Remixed (v1.602.0): the first Mara Crossing lay on the Mara world's own
       ground, and the owner sent its picture back with the cliff and the bank
       ringed in red: "This looks bad". A world is built to be flown past. Up
       close its ground is a blur, and pressing it to a hole tore the cliff. So
       the country is the game's own now (courses.js → redrock, as on Redstone)
       and what came out of the world is what holds up: the animals and trees
       (render-remix.js). The herd runs along the river under the drive. */
    add({
        id: 'mara', title: 'Mara Crossing', world: 'Crossing the Mara', kind: 'wild', tier: 3,
        caption: 'The wildebeest are crossing the Mara far below the tee. The flag is on the red cliff on the other side.',
        theme: 'mara',
        hole: (function () {
            // The tee is low and close to its edge, or the bank hides the river; the cliff across is as high as a full drive clears.
            var near = A.butte(1, -7, 13, 10.5, -2.2, { wild: 0.06 });
            var far = A.butte(3, 42, 17, 13.5, -0.6, { wild: 0.08, bays: [[-13, 32, 0.12, 0.3], [18, 35, 0.09, 0.3]] });
            var rock = A.butte(-12, 20.5, 6.2, 5.6, -2.6, { wild: 0.08 });
            var plain = A.rock(A.butte(4, 74, 36, 17, 1.2, { wild: 0.1 }));
            return A.redrock({
                name: 'Mara Crossing', par: 4,
                blurb: 'Over the river and the herd to the top of the red cliff. Or play short to the rock in the river, and pitch up from there.',
                pads: [near, far, rock, plain, A.ledge(far, 1.5, 1.8, 2)].concat(
                    A.temple(33, 36, 6, 7.4, { seed: 3, lean: 0.6 }), A.temple(-33, 50, 7, 6.2, { seed: 8 }), [
                    A.lay(near, 0, -2.5, 4, 5, 'fairway'),
                    A.lay(rock, -12, 20.5, 4.4, 3.9, 'fairway'),
                    A.lay(far, 4.4, 40, 7.8, 7, 'fairway'),
                    A.lay(far, -5.2, 35.6, 1.9, 1.5, 'sand', { wild: 0.05 }),
                    A.tourGreen([far], 3.4, 40.5, 5.4, 4.8, { seed: 9301, wild: 0.06, host: far, bumps: [A.terrace(1.4, 41.4, 1.5, 3.6, 0.26), A.knob(7.4, 43.6, 2.4, 0.16)] })
                ]),
                fence: { x: -22, z: -10, w: 46, d: 64 },
                river: { pts: [[36, 6], [20, 13], [5, 16], [-7, 13], [-21, 14], [-36, 24]], r: 4.8, depth: 0.7, seed: 9303 },
                extra: [],
                tee: { x: 0, z: 2 }, cup: { x: 4.2, z: 40.6 }
            });
        }()),
        pitch: 0.24,
        remix: [
            { k: 'wildebeest', path: [[44, -6], [30, 3], [17, 10], [6, 17], [-3, 22], [-5, 26], [-17, 28], [-30, 34], [-44, 40]], n: 76, size: 0.72, speed: 1.9, spread: 2.0, sink: 0.55 },
            { k: 'wildebeest', at: [[-5, 60, 0.75, 1.2], [-1, 62, 0.8, 2], [3.5, 60.5, 0.7, 0.4], [9, 61, 0.8, 4], [12, 63, 0.75, 1], [15, 60, 0.8, 5.2], [19, 64, 0.8, 0.8], [-10, 63, 0.8, 3]] },
            { k: 'elephant', at: [[-13, 60, 0.7, 1.9], [-17.5, 62, 0.56, 1.6], [-15.4, 58.6, 0.34, 1.8]] },
            { k: 'giraffe', at: [[17, 66, 0.7, -1.2], [20.5, 64, 0.6, -0.7]] },
            { k: 'baobab', at: [[-23, 68, 0.52, 0.4], [11, 72, 0.6, 2], [29, 62, 0.45, 4], [-9.5, 50, 0.3, 1]] }
        ]
    });

    /* Remixed (v1.610.0): the temple of the four seated kings, on the far bank
       of a Nile of the game's own. It was Flamingo Point. The flag is in the
       doorway: TEMPLE is the middle of its threshold, and its own metres run
       out over the river and to the player's right. */
    var TEMPLE = { x: 15, z: 97, s: 0.6 };
    function templeWalls(K) {
        var all = [];
        function box(x0, x1, z0, z1, y0, y1) {
            var s = K.s, q = wall(K.x - x1 * s, K.z - z1 * s, (x1 - x0) * s, (z1 - z0) * s, (y1 - y0) * s + (y0 ? 0 : 0.5), { base: y0 * s - (y0 ? 0 : 0.5), kind: 'unseen' });
            q.of = 'kings'; all.push(q);
        }
        // The front either side of its door, over it and behind it, leaning back as it goes up.
        [[3.75, 31], [-31, -3.75]].forEach(function (x) { box(x[0], x[1], -19, 0, 0, 10.5); });
        box(-31, 31, -19, -1.6, 10.5, 24); box(-31, 31, -19, -2.4, 24, 34); box(-3.75, 3.75, -19, -16, 0, 10.5);
        // The bluff, bending back on both sides (tools/bake-remix.mjs → bend).
        [31, 36, 41, 46, 51, 56].forEach(function (x) {
            var w = x === 56 ? 8 : 5, f = Math.max(0, x + w / 2 - 36) / 30, z = 2 - 22 * f * f, h = 34 - 30 * Math.pow(f, 1.6);
            box(x, x + w, z - 12, z, 0, h); box(-x - w, -x, z - 12, z, 0, h);
        });
        // The kings: plinth, legs, body, head. The fourth is broken off at the breast.
        [23, 11, -11, -23].forEach(function (x, k) {
            box(x - 5.6, x + 5.6, 0, 11.7, 0, 2); box(x - 3.7, x + 3.7, 0, 9.4, 2, 12.4);
            if (k < 3) { box(x - 4, x + 4, 0, 4.6, 12.4, 19); box(x - 2.4, x + 2.4, 0, 5, 19, 27); }
        });
        // …and what lies before him.
        [[-12.2, 14.5, 2.4, 5], [-20.6, 19.3, 1.6, 4], [-34.5, 14.8, 1.6, 4.4], [-25.7, 18.9, 1.5, 3.2], [-17.7, 14.2, 1.6, 3.3], [-31.2, 19.4, 1.8, 3], [-28.7, 14.8, 1.8, 6], [-15, 19.4, 1.5, 4.6], [-23, 14.8, 1.9, 3.2]]
            .forEach(function (b) { box(b[0] - b[2], b[0] + b[2], b[1] - b[2], b[1] + b[2], 0, b[3]); });
        return all;
    }
    add({
        id: 'natron', title: 'The Stone Kings', world: 'Four Stone Kings over the River', kind: 'wild', tier: 3,
        caption: 'Four kings, each as tall as a tower, have sat by the Nile for three thousand years. The flag is in their doorway.',
        theme: 'natron',
        hole: (function () {
            var field = [hill(2, 44, 8, 0.6), hill(28, 48, 8, 0.7), hill(34, 66, 9, 1), hill(-6, 62, 10, 1.1), hill(8, 66, 6, 0.2), hill(23, 74, 6, 0.35), hill(-14, 40, 9, 0.9), hill(46, 42, 9, 1), hill(50, 74, 10, 1.3), hill(-20, 82, 10, 1.3)];
            var park = A.commons(-3, [
                [{ d: 11, y: 0.7 }, [10, 'rough'], [10, 'fairway'], [10, 'rough']],
                [{ d: 3.4, sz: -0.2059, reach: [0.4, 2] }, [30, 'rough']],
                [103, [30, 'rough']]
            ], { w: 26, e: 26, s: 14, f: 24, mow: 14601 });
            var ground = A.shape(A.scoop(park.pads, { seed: 71 }), field);
            var nile = A.pond(ground, A.burn([[-28, 27], [-14, 25], [0, 26.5], [14, 25], [28, 26.6], [42, 25], [58, 27]], 6.6, 0.9, 9993));
            var lawn = [[13, 41, 9, 5.6], [15.6, 49, 9, 6], [17, 57.6, 7.6, 6], [16, 67, 6.4, 6], [15, 76, 6, 6], [15, 83.4, 5.6, 4]].map(function (q, i) {
                return A.coast(A.inlay(ground, q[0], q[1], q[2], 'fairway', q[3]), 0.07, 10001 + i);
            });
            var green = A.inlay(ground, 15, 95, 4.2, 'green', 9.4);
            A.sculptGreen(ground, green, [A.knob(13.4, 88.4, 2.2, 0.12), A.knob(16.8, 91.6, 2, 0.1)]);
            return A.build({
                name: 'The Stone Kings', par: 4, long: true, shaped: true, open: true,
                blurb: 'Drive over the Nile. Then thread it between the two middle kings and in at the door. Stone gives the ball straight back.',
                pads: ground.concat(lawn, [green].concat([[3.4, 53, 3, 4.4], [27.6, 62, 3, 4.6], [6.4, 74, 2.8, 3.8], [23.4, 82, 2.6, 2.6], [6.6, 84, 2.4, 2]].map(function (q, i) {
                    return A.coast(A.inlay(ground, q[0], q[1], q[2], 'sand', q[3]), 0.1, 10011 + i);
                }))),
                fence: A.widen(park.fence, 14, 14), water: [nile],
                extra: templeWalls(TEMPLE),
                tee: { x: 15, z: 7.4 }, cup: { x: 15, z: 98.4 }, aim: { x: 15, z: 48 }
            });
        }()),
        pitch: -0.02,
        remix: [
            { k: 'kings', at: [[TEMPLE.x, TEMPLE.z, TEMPLE.s, Math.PI, 0]] },
            { k: 'balloonred', at: [[-9, 92, 0.75, 0.2, 21], [44, 120, 0.8, 1, 30], [24, 150, 0.8, 2, 40]] },
            { k: 'balloonblue', at: [[35, 78, 0.6, 0.4, 17], [-22, 130, 0.8, 1.4, 34]] },
            { k: 'palm', at: [[1, 36, 0.6, 0.3], [-2.4, 38, 0.5, 2.1], [28, 36, 0.62, 1.2], [31.5, 38.4, 0.52, 4], [39, 36, 0.6, 5], [-13, 36, 0.62, 2.7], [4, 14.6, 0.5, 0.9], [27, 15, 0.55, 3.3], [36, 13, 0.6, 1.9], [-7, 13, 0.6, 5.2]] }
        ]
    });


    /* Remixed: the tower itself, on a lawn of the game's own at sunset. It
       stands across the line with its feet apart, so the second shot goes in
       under one arch and out under the other. In its own metres: `out` and
       `in` are how far a leg reaches from the middle at a height. */
    var IRON = { x: 15, z: 80, s: 0.17 };
    function towerWalls(K) {
        var s = K.s, all = [], out = function (y) { return y < 2.5 ? 60 : 59.4 - 0.5 * y; };
        function box(x, z, w, d, y0, y1) {
            var q = wall(K.x + (x - w / 2) * s, K.z + (z - d / 2) * s, w * s, d * s, (y1 - y0) * s + (y0 ? 0 : 0.5), { base: y0 * s - (y0 ? 0 : 0.5), kind: 'unseen' });
            q.of = 'tower'; all.push(q);
        }
        [[0, 12], [12, 24], [24, 36], [36, 52]].forEach(function (y) {
            var o = out((y[0] + y[1]) / 2), c = o - 7.5;
            [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (q) { box(q[0] * c, q[1] * c, 15, 15, y[0], y[1]); });
        });
        // The iron over each arch: a round one of 37 metres, its middle 2.4 up.
        [[-37, -31], [-31, -22], [-22, -11], [-11, 11], [11, 22], [22, 31], [31, 37]].forEach(function (b) {
            var far = Math.max(Math.abs(b[0]), Math.abs(b[1])), y = far > 36 ? 14 : 2.4 + Math.sqrt(37 * 37 - far * far), f = out((y + 52) / 2) - 1.5, m = (b[0] + b[1]) / 2;
            [1, -1].forEach(function (q) { box(m, q * f, b[1] - b[0], 5, y, 52); box(q * f, m, 5, b[1] - b[0], y, 52); });
        });
        box(0, 0, 71, 71, 53, 64);
        return all;
    }
    add({
        id: 'tower', title: 'Under the Iron Tower', world: 'The Eiffel Tower by Gaslight', kind: 'city', tier: 3,
        caption: 'Paris at sunset, with the lamps just lit. The flag is on the far side of the tower, and you can see it through the arches.',
        theme: 'tower',
        hole: (function () {
            var field = [].concat(A.massif(-26, 60, 14, 2.6, 5), A.massif(58, 74, 14, 2.8, 5), A.massif(52, 20, 11, 1.8, 5),
                [hill(4, 38, 7, 0.4), hill(28, 32, 7, 0.45), hill(19, 58, 6, 0.3), hill(5, 98, 6, 0.4), hill(27, 104, 6, 0.4)]);
            var park = A.commons(-3, [
                [{ d: 11, y: 2.2 }, [10, 'rough'], [10, 'fairway'], [10, 'rough']],
                [{ d: 8, sz: -0.275, reach: [0.8, 2.2] }, [30, 'rough']],
                [120, [30, 'rough']]
            ], { w: 26, e: 26, s: 14, f: 28, mow: 14301 });
            var ground = A.shape(A.scoop(park.pads, { seed: 59 }), field);
            var pools = [[6, 46, 3.6, 3.6], [25, 52, 3.6, 3.6], [16, 105, 7.4, 3.6]].map(function (q, i) { return A.pond(ground, A.mere(q[0], q[1], q[2], q[3], 1.4, 9811 + i)); });
            var lawn = [[15, 34, 8, 8], [15.6, 45, 6, 8], [15, 57, 7.4, 7], [15, 70, 5, 9], [15, 84, 5, 9], [15, 95, 8.4, 5.4]].map(function (q, i) {
                return A.coast(A.inlay(ground, q[0], q[1], q[2], 'fairway', q[3]), 0.05, 9821 + i);
            });
            var green = A.coast(A.inlay(ground, 15, 115.6, 7.6, 'green', 5.4), 0.06, 9831);
            A.sculptGreen(ground, green, [A.knob(9.6, 118, 3.4, 0.26), A.knob(20.6, 113.6, 3.2, 0.2), A.terrace(15, 119, 1.8, 3.6, 0.22)]);
            return A.build({
                name: 'Under the Iron Tower', par: 5, long: true, shaped: true, open: true,
                blurb: 'Drive between the fountains. Then keep it low and straight, in under one arch and out under the other.',
                pads: ground.concat(lawn, [green,
                    A.coast(A.inlay(ground, 6.4, 112.4, 1.9, 'sand', 1.7), 0.09, 9841), A.coast(A.inlay(ground, 24, 117, 1.8, 'sand', 2.2), 0.09, 9843)]),
                fence: A.widen(park.fence, 14, 14), water: pools,
                extra: towerWalls(IRON).concat(A.forest(-12, 14, 4, 22, 13, 9851, { gap: 2.6 }), A.forest(42, 34, 4, 22, 13, 9853, { gap: 2.6 }), A.forest(-14, 92, 5, 16, 11, 9855, { gap: 2.6 }), A.forest(44, 98, 5, 14, 11, 9857, { gap: 2.6 })),
                tee: { x: 15, z: 7 }, cup: { x: 16, z: 115 }, aim: { x: 15, z: 48 }
            });
        }()),
        pitch: 0.02,
        remix: [
            { k: 'tower', at: [[IRON.x, IRON.z, IRON.s, 0, -0.1]] },
            { jets: [[6, 46, 2.6], [25, 52, 2.6], [10.6, 105, 2.2], [21.6, 105, 2.2]] },
            { lamps: [[6.4, 25], [6, 33], [6.6, 40], [6.2, 53], [6, 60], [23.8, 25], [24.4, 33], [24, 41], [24.6, 59], [5.6, 97], [25, 97], [4.4, 107], [26.2, 107], [5.4, 119], [25, 120]], size: 1.3 }
        ]
    });

    /* Remixed (v1.613.0): the finned rockets of Launch Row, in a canyon of the
       game's own. It was The Shadow Stair, and keeps what was best there: a tee
       high up and a long drop. ROCKETS are [x, z, phase]: the first two stand
       either side of the line, and a ball meets one wherever it is on its way
       up (physics.launchAt). */
    var ROCKETS = { size: 0.13, red: [[4.7, 40, 6], [-9.5, 62, 16], [15, 74, 1]], blue: [[0, 46.6, 12.5], [12.5, 57, 19], [-16, 82, 9]] };
    function rocketWalls(K) {
        var s = K.size, all = [];
        [['rocketred', K.red], ['rocketblue', K.blue]].forEach(function (f) {
            f[1].forEach(function (q) {
                // The fins, the hull and the nose: [half as wide, from, to], in the ship's own metres.
                [[10, 0, 20], [6.6, 20, 62], [3, 62, 92]].forEach(function (b) {
                    var w = 2 * b[0] * s, r = wall(q[0] - w / 2, q[1] - w / 2, w, w, (b[2] - b[1]) * s, { base: PLAIN + b[1] * s, kind: 'unseen' });
                    r.launch = { phase: q[2] }; r.of = f[0]; all.push(r);
                });
                // Its mast stays.
                all.push(Object.assign(wall(q[0] + (q[0] > 0 ? 22 : -22) * s - 0.4, q[1] - 0.4, 0.8, 0.8, 80 * s, { base: PLAIN, kind: 'unseen' }), { of: 'launchpad' }));
            });
        });
        return all;
    }
    var PLAIN = -2.4;
    add({
        id: 'sundial', title: 'The Countdown', world: 'Launch Row', kind: 'wild', tier: 3,
        caption: 'The tee is on a red cliff high over a rocket field. They lift off one by one, and the flag is between them.',
        theme: 'sundial',
        hole: (function () {
            var top = A.butte(0, -2.5, 6.4, 6.6, 13, { wild: 0.07 });
            var plain = A.butte(0, 58, 26, 33, PLAIN, { wild: 0.08 });
            // The green first: what is laid after it lies on the ground its contours run out into.
            var green = A.tourGreen([plain], 1.4, 57.4, 5.2, 5, { seed: 9681, wild: 0.06, host: plain, bumps: [A.knob(-1.6, 59.6, 2.4, 0.26), A.terrace(3, 58.6, 1.8, 3.6, 0.26)] });
            return A.redrock({
                name: 'The Countdown', par: 3,
                blurb: 'A long way down, and the way in is between two rockets. A rocket on its pad stops a ball. Wait for the lift-off and there is nothing there.',
                pads: [top, plain, A.ledge(top, 4, 2.2, 5)].concat(
                    A.temple(37, 40, 8, 9, { seed: 4, lean: 0.7 }), A.temple(-38, 66, 9, 12, { seed: 12, lean: -0.6 }), [
                    A.lay(top, 0, -1.2, 3.4, 4, 'fairway'),
                    A.lay(plain, 0, 38, 7, 7, 'fairway'),
                    A.lay(plain, 6, 50.6, 2.2, 1.4, 'sand', { wild: 0.05 }),
                    A.lay(plain, -6.2, 56.5, 1.6, 2.2, 'sand', { wild: 0.05 })
                ], [green]),
                fence: { x: -24, z: -9, w: 48, d: 98 },
                extra: rocketWalls(ROCKETS),
                tee: { x: 0, z: 3.1 }, cup: { x: 2.6, z: 58 }
            });
        }()),
        pitch: 0.46,
        remix: [
            { k: 'rocketred', launch: ROCKETS.red, size: ROCKETS.size },
            { k: 'rocketblue', launch: ROCKETS.blue, size: ROCKETS.size },
            { k: 'launchpad', at: ROCKETS.red.concat(ROCKETS.blue).map(function (q) { return [q[0], q[1], ROCKETS.size, q[0] > 0 ? 0 : Math.PI, PLAIN + 0.07]; }) }
        ]
    });

    /* Remixed: the galleon's own hull, masts and rags, on a flowery jungle
       floor of the game's own. She lies across the line, so it is round her
       either way, or over her waist between the masts. */
    var HULK = { x: 14, z: 65, s: 0.15, yaw: 1.28, y: -2.1 };
    // In the ship's own metres, stern to stem: [from, to, half her beam, top of the rail], then the masts [where, how high].
    function shipWalls(H) {
        var c = Math.cos(H.yaw), n = Math.sin(H.yaw), s = H.s;
        function box(z0, z1, half, y0, y1) {
            var m = (z0 + z1) / 2, w = 2 * half * s, d = (z1 - z0) * s, b = y0 ? H.y + y0 * s : -0.6;
            var q = wall(H.x + n * m * s - w / 2, H.z + c * m * s - d / 2, w, d, H.y + y1 * s - b, { base: b, yaw: H.yaw, kind: 'unseen' });
            q.of = 'galleon';
            return q;
        }
        return [[-99, -80, 11, 55], [-80, -63, 14, 51], [-63, -46, 16.5, 42.5], [-46, -29, 18.5, 42.5], [-29, -8, 19.5, 34.5], [-8, 14, 19.5, 34.5], [14, 34.8, 19, 34.5], [34.8, 47, 16, 41.5], [47, 57, 11.5, 41.5], [57, 65, 6, 39]].map(function (q) {
            return box(q[0], q[1], q[2], 0, q[3]);
        }).concat([[50, 128], [8, 160], [-50, 112]].map(function (q) { return box(q[0] - 1.6, q[0] + 1.6, 1.6, 34, q[1]); }));
    }
    add({
        id: 'galleon', title: 'Round the Galleon', world: 'The Galleon Among the Flowers', kind: 'wild', tier: 3,
        caption: 'A Spanish galleon lies in a jungle clearing, miles from the sea, square between tee and flag.',
        theme: 'galleon',
        hole: (function () {
            var field = [].concat(A.massif(-22, 60, 14, 3.6, 5), A.massif(54, 52, 13, 3.2, 5), A.massif(50, 104, 14, 3.4, 5),
                [hill(-1, 43, 5.5, 0.4), hill(22, 46, 6, 0.4), hill(33, 72, 6, 0.4), hill(-3, 82, 6, 0.45), hill(16, 84, 5, 0.3)]);
            var park = A.commons(-3, [
                [{ d: 11, y: 2.6 }, [10, 'rough'], [10, 'fairway'], [10, 'rough']],
                [{ d: 8, sz: -0.325, reach: [0.8, 2.2] }, [30, 'rough']],
                [104, [30, 'rough']]
            ], { w: 26, e: 26, s: 14, f: 24, mow: 14101 });
            var ground = A.shape(A.scoop(park.pads, { seed: 47 }), field);
            var water = A.pond(ground, A.mere(28.5, 88, 6, 6, 1.6, 9611));
            // One fairway to the ship, and two past her: wide on the right, a lane on the left.
            var lawn = [[15, 34, 8, 9], [15, 45, 9.5, 7], [2, 51, 7, 7.5], [-3.5, 63, 6, 9], [-1, 76, 6.6, 8], [5, 86, 7, 6], [28, 51, 5, 7], [32.4, 62, 3.8, 8], [30, 74, 4.2, 6.6]].map(function (q, i) {
                return A.coast(A.inlay(ground, q[0], q[1], q[2], 'fairway', q[3]), 0.06, 9613 + i);
            });
            var green = A.coast(A.inlay(ground, 16, 95, 6.6, 'green', 5.2), 0.07, 9631);
            A.sculptGreen(ground, green, [A.knob(11.2, 97.6, 3.4, 0.26), A.knob(20.6, 92.4, 3.2, 0.2), A.terrace(17.4, 98.6, 1.8, 3.4, 0.2)]);
            return A.build({
                name: 'Round the Galleon', par: 5, long: true, shaped: true, open: true,
                blurb: 'She lies right across the line. Go round her on the right, squeeze past the bow on the left, or fly her deck between the masts.',
                pads: ground.concat(lawn, [green,
                    A.coast(A.inlay(ground, 7, 94.5, 1.9, 'sand', 2.2), 0.09, 9641), A.coast(A.inlay(ground, 4.4, 41.2, 2, 'sand', 1.6), 0.09, 9643)]),
                fence: A.widen(park.fence, 14, 14), water: [water],
                extra: shipWalls(HULK).concat(A.forest(-16, 28, 4, 12, 9, 9651, { gap: 2.6 }), A.forest(45, 26, 4, 12, 9, 9653, { gap: 2.6 }), A.forest(14, 112, 16, 3.5, 14, 9655, { gap: 2.4 })),
                tee: { x: 15, z: 6.4 }, cup: { x: 17.6, z: 94.6 }, aim: { x: 15, z: 46 }
            });
        }()),
        pitch: 0.1,
        remix: [
            { k: 'galleon', at: [[HULK.x, HULK.z, HULK.s, HULK.yaw, HULK.y]] },
            { k: 'palm', at: [[-9, 47, 0.62, 0.3], [-11, 71, 0.7, 2.1], [38, 45, 0.6, 1.2], [39.5, 69, 0.74, 4], [37, 84, 0.6, 5], [25, 105, 0.7, 2.7], [6, 104, 0.62, 0.9], [-8, 92, 0.66, 3.3], [1, 26, 0.5, 5.4], [30, 24, 0.56, 2.4]] },
            { strew: [[14, 62, 17, 7], [14, 70, 17, 6], [-10, 38, 6, 12], [38, 36, 6, 12], [26, 100, 6, 5], [15, 24, 13, 4]], n: 1900, size: 0.28,
                colours: ['#f4c51f', '#fff2dc', '#e05ab8', '#c8203a', '#f08a1c', '#7a4fd0', '#f2a0c0'], keep: [[15, 6, 7]] }
        ]
    });

    /* Remixed: the chess country's men, on a lawn mown in squares of the game's
       own. `MEN` is [piece, x, z, side, yaw], a square being five units; the
       last, the rook, slides along its rank and rests at either end. */
    var MEN = [
        ['queen', 12.5, 102.5, 1], ['king', 17.5, 102.5, 1], ['bishop', 7.5, 102.5, 1], ['bishop', 22.5, 102.5, 1], ['horse', 2.5, 102.5, 1, 0.3], ['horse', 27.5, 102.5, 1, -0.3], ['rook', -2.5, 102.5, 1],
        ['pawn', 2.5, 72.5, 1], ['pawn', 7.5, 77.5, 1], ['pawn', 22.5, 82.5, 1], ['pawn', 32.5, 77.5, 1], ['pawn', 27.5, 87.5, 1],
        ['pawn', 12.5, 37.5, 0], ['pawn', 22.5, 37.5, 0], ['pawn', 32.5, 37.5, 0], ['horse', 2.5, 32.5, 0, 0.35], ['bishop', 32.5, 47.5, 0], ['queen', 7.5, 47.5, 0]
    ], RED = 0xc4443a, IVORY = 0xf6ecd6, MAN = 0.25, ROOK = { x: 22.5, z: 67.5, move: { axis: 'x', amp: 5, speed: 0.42, dwell: 0.36 } };
    // As the models are: how tall, how wide the foot, and how wide the head and where it starts.
    var MADE = { king: [46, 9.3, 5.6, 30], queen: [42, 8.8, 5.6, 29], bishop: [36, 7.8, 4.2, 24], horse: [30, 8.4, 5.6, 7], rook: [29.9, 8.4, 6.8, 21], pawn: [22, 6.4, 3.8, 14] };
    function manWalls(k, x, z, y, move) {
        var m = MADE[k], s = MAN;
        function box(r, y0, y1, yaw) {
            r *= s * 0.92;
            var q = wall(x - r, z - r, 2 * r, 2 * r, (y1 - y0) * s + (y0 ? 0 : 0.5), { base: y + y0 * s - (y0 ? 0 : 0.5), yaw: yaw, move: move, kind: 'unseen' });
            q.of = 'chess' + k;
            return q;
        }
        return [box(m[1], 0, 3.6, 0), box(m[1], 0, 3.6, Math.PI / 4), box(k === 'rook' ? 5.4 : 3.6, 3.6, m[3], Math.PI / 4), box(m[2], m[3], m[0], 0)];
    }
    add({
        id: 'chess', title: 'Queen\'s Gambit', world: 'A Great Huge Game of Chess', kind: 'wild', tier: 3,
        caption: 'A game of chess is on, with men as tall as trees, and the flag is in front of the red king.',
        theme: 'chess',
        hole: (function () {
            var field = [].concat(A.massif(-22, 44, 14, 3.4, 5), A.massif(54, 40, 14, 3.6, 5), A.massif(52, 86, 13, 3, 5),
                [hill(8, 38, 7, 0.4), hill(26, 48, 7, 0.4), hill(6, 66, 6, 0.35), hill(28, 74, 6, 0.4), hill(17, 78, 5, 0.25)]);
            var park = A.commons(-3, [
                [{ d: 11, y: 5 }, [10, 'rough'], [10, 'fairway'], [10, 'rough']],
                [{ d: 8, sz: -0.625, reach: [0.8, 2.2] }, [30, 'rough']],
                [95, [30, 'rough']]
            ], { w: 26, e: 26, s: 14, f: 26, mow: 14201 });
            var ground = A.shape(A.scoop(park.pads, { seed: 53 }), field);
            var brooks = [[[-24, 24], [-12, 28], [0, 27], [10, 29.5], [20, 32], [30, 33.5], [42, 31], [54, 34]], [[-24, 60], [-12, 57], [0, 58], [9, 57], [18, 54.6], [28, 54.4], [40, 57], [54, 53]]]
                .map(function (b, i) { return A.pond(ground, A.burn(b, 1.8, 0.7, 9711 + i)); });
            var lawn = [[17, 41, 9, 7], [22, 47, 8, 6], [13, 48, 6, 5], [20, 65, 11, 6], [14, 73, 8, 6], [18, 80, 7, 5]].map(function (q, i) {
                return A.coast(A.inlay(ground, q[0], q[1], q[2], 'fairway', q[3]), 0.06, 9713 + i);
            });
            var green = A.coast(A.inlay(ground, 15, 90.6, 7.4, 'green', 5.4), 0.06, 9731);
            A.sculptGreen(ground, green, [A.knob(9.8, 93, 3.4, 0.24), A.knob(20.4, 88.4, 3.2, 0.2), A.terrace(15, 94, 1.8, 3.6, 0.2)]);
            return A.build({
                name: 'Queen\'s Gambit', par: 4, long: true, shaped: true, open: true,
                blurb: 'The red rook slides along its rank and rests at each end. Wait for it to move over, or play past it on the open side.',
                pads: ground.concat(lawn, [green,
                    A.coast(A.inlay(ground, 7, 86.4, 2, 'sand', 1.7), 0.09, 9741), A.coast(A.inlay(ground, 23.6, 93.6, 1.8, 'sand', 2.2), 0.09, 9743)]),
                fence: A.widen(park.fence, 14, 14), water: brooks,
                extra: MEN.reduce(function (all, m) { return all.concat(manWalls(m[0], m[1], m[2], 0)); }, []).concat(manWalls('rook', ROOK.x, ROOK.z, 0, ROOK.move),
                    A.forest(-16, 28, 4, 12, 9, 9751, { gap: 2.6 }), A.forest(45, 26, 4, 12, 9, 9753, { gap: 2.6 }), A.forest(15, 117, 16, 3.5, 14, 9755, { gap: 2.4 })),
                tee: { x: 17.5, z: 7.4 }, cup: { x: 13.4, z: 90.2 }, aim: { x: 19, z: 46 }
            });
        }()),
        pitch: 0.16,
        remix: [{ board: [-5, -5, 8, 21, 5] }].concat(['king', 'queen', 'bishop', 'horse', 'rook', 'pawn'].map(function (k) {
            var set = MEN.filter(function (m) { return m[0] === k; });
            return { k: 'chess' + k, at: set.map(function (m) { return [m[1], m[2], MAN, (m[3] ? Math.PI : 0) + (m[4] || 0)]; }), hue: set.map(function (m) { return m[3] ? RED : IVORY; }) };
        })).concat([{ k: 'chessrook', slide: 'chessrook', size: MAN, hue: [RED] }])
    });

    /* ── the shelves ────────────────────────────────────────────────────── */

    var KINDS = {
        home: 'At home', wild: 'Wilderness', ocean: 'Oceans', sky: 'Skies', city: 'Cities',
        interior: 'Interiors', alien: 'Alien', bizarre: 'Bizarre', after: 'After an artist'
    };

    /* ── the palettes ───────────────────────────────────────────────────── */

    var THEMES = {
        /* The two keeps of v1.392.0, for when their worlds are off: snow light. */
        birches: {
            sky: [0x7d93ad, 0xdfe8f0], fog: 0xc9d4de,
            sun: 0xfff6ea, sunPos: [-8, 10, 6], ambient: 0x9aa8bc, ambientI: 0.8,
            grass: ['#dfe6ec', '#d2dae2'], rail: 0x6a5a4a,
            birds: false, motes: true,
            surroundY: -6, surround: 'floor', floor: '#b9c4cf',
            water: 0x5a7f96, side: '#8a96a2'
        },
        sheerice: {
            sky: [0x4f6680, 0xc8d6e4], fog: 0xaebdcc,
            sun: 0xf2f6ff, sunPos: [-6, 9, -8], ambient: 0x8496ac, ambientI: 0.78,
            grass: ['#e6ecf2', '#d8e0e8'], rail: 0x3a3430,
            birds: false, motes: true,
            surroundY: -6, surround: 'floor', floor: '#a9b6c4',
            water: 0x4a6a84, side: '#7d8a98'
        },
        /* The three keeps of v1.356.0, for when their worlds are off. */
        moor: {
            sky: [0x6a7488, 0xc9cdd6], fog: 0xb4b8c2,
            sun: 0xfff0d8, sunPos: [-9, 9, 5], ambient: 0x8c8a9a, ambientI: 0.74,
            grass: ['#7f7a52', '#706b47'], rail: 0xe6e0d4,
            birds: true, motes: false,
            surroundY: -6, surround: 'floor', floor: '#4f4636',
            water: 0x4f6a7a, side: '#5b5040'
        },
        bamboo: {
            sky: [0x2c4a3a, 0x9fc7b2], fog: 0x7fa996,
            sun: 0xf2ffe0, sunPos: [-8, 10, 4], ambient: 0x6f9a80, ambientI: 0.72,
            grass: ['#6e9a3e', '#618a36'], rail: 0xd9e4b8,
            birds: false, motes: true,
            surroundY: -6, surround: 'floor', floor: '#2f4424',
            water: 0x3d7f8a, side: '#3f5a2c'
        },
        stampede: {
            sky: [0x2a1d16, 0xc98a52], fog: 0xa87048,
            sun: 0xffd2a0, sunPos: [-10, 8, -4], ambient: 0x9a6e4c, ambientI: 0.7,
            grass: ['#9a7446', '#8a673e'], rail: 0x2b2420,
            birds: false, motes: true,
            surroundY: -6, surround: 'floor', floor: '#3a2a20',
            water: 0x4a5e66, side: '#5a3e2a'
        },
        /* The Glowwood's palette (v1.351.0, with the hole rebuilt): the
           world's own night — navy into violet, the moon's cold key — moss
           turf that is not the colour of its water (until v1.345.3 the turf
           was teal and read as the stream), root-bark decks, and crowns in
           the world's violet, rose and teal. */
        glowwood: {
            sky: [0x050828, 0x241a5c], fog: 0x140f38,
            sun: 0xaab4ff, sunPos: [-8, 12, -10], ambient: 0x5a4fb0, ambientI: 0.78,
            grass: ['#4f9a56', '#468b4d'], rail: 0x8ae6d0,
            leaf: ['#7a4dff', '#d94fd0', '#2fd6c0'],
            stars: 0.8, birds: false, motes: true,
            surroundY: -6, surround: 'floor', floor: '#100b2a',
            water: 0x19b8c8, side: '#1a1329'
        },
        /* The Tree City's stand-in, for when its world is off: an evening
           wood, gold leaf-litter under a low sun (the forge's stand-in was
           Great A'Tuin's violet night, which was nobody's idea of it). */
        treecity: {
            sky: [0x5a3a22, 0xf0c27c], fog: 0xd9a865,
            sun: 0xffd6a0, sunPos: [-11, 7, -6], ambient: 0xb08a58, ambientI: 0.72,
            grass: ['#a8862e', '#977829'], rail: 0xe9dcc0,
            birds: false, motes: true,
            surroundY: -6, surround: 'floor', floor: '#4a3a1e',
            water: 0x4a6a78, side: '#6b5530'
        },
        comet: {
            sky: [0x030720, 0x24335c], fog: 0x182440,
            sun: 0xffebbc, sunPos: [-7, 11, 3], ambient: 0xc4dcff, ambientI: 0.8,
            grass: ['#167568', '#12695e'], rail: 0xffb637, machine: 0xffb637,
            stars: 1, cloudLum: 0, birds: false, side: '#255080'
        },
        /* The forge's palette for this world (forge.js → themeFor: the
           paper-river stand-in), with the grass turned from its teal to the
           savanna's dry gold and the water to the storm's slate. */
        savanna: {
            sky: [0x3a3650, 0x7d6a66], fog: 0x7d6a66,
            sun: 0xfff5dc, sunPos: [8, 12, -5], ambient: 0xa8d0b8, ambientI: 0.75,
            grass: ['#a08f3e', '#8f7f36'], rail: 0xf3e9d2,
            birds: false,
            surroundY: -6, surround: 'floor', floor: '#8a7a4a',
            water: 0x5a4a34, side: '#c9b98a'
        },
        /* The forge's palette for this world as the owner rated it (forge.js →
           themeFor: Great A'Tuin's night, the grass turned to the world's
           own hue), look 4/5; a shade darker since the grass stands in the river
       (v1.537.0). */
        fire: {
            sky: [0x050816, 0x1b2a55], fog: 0x1b2a55,
            sun: 0xfff6dc, sunPos: [-9, 12, 7], ambient: 0x6c86c8, ambientI: 0.6,
            grass: ['#527a43', '#486b3b'], rail: 0xe7d9a8,
            stars: 1, cloudLum: 0.1, birds: false,
            surroundY: -60, surround: 'floor', floor: '#070b1c',
            water: 0x2b6f8f, side: '#5a4a2e'
        },
        breakfast: {
            sky: [0xf2c98a, 0xfff1d6], fog: 0xfff1d6,
            sun: 0xfff0cf, sunPos: [10, 13, -6], ambient: 0xf6d9b0, ambientI: 0.7,
            grass: ['#c8463c', '#b93d34'], rail: 0xfaf6ea,
            surroundY: -7, surround: 'floor', floor: '#8a5a36',
            water: 0xf4ead0, side: '#e8dcc0', birds: false, motes: true
        },
        turtle: {
            sky: [0x050816, 0x1b2a55], fog: 0x1b2a55,
            sun: 0xfff6dc, sunPos: [-9, 12, 7], ambient: 0x6c86c8, ambientI: 0.6,
            grass: ['#3fa56a', '#36945e'], rail: 0xe7d9a8,
            stars: 1, cloudLum: 0.1, birds: false,
            surroundY: -60, surround: 'floor', floor: '#070b1c',
            water: 0x2b6f8f, side: '#5a4a2e'
        },
        gasgiant: {
            sky: [0x2b1a4a, 0xf0a868], fog: 0xe89a62,
            sun: 0xffe2b8, sunPos: [8, 9, 10], ambient: 0xd08a7a, ambientI: 0.75,
            grass: ['#7a5cc0', '#6e51b2'], rail: 0xffe9c2, machine: 0x7ef0ff,
            stars: 0.5, cloudLum: 0.9, birds: false,
            surroundY: -60, surround: 'floor', floor: '#c9794a',
            water: 0xd9864a, side: '#4a2f6e'
        },
        // Inside the worlds (2026-12-26): what each looks like with its world switched off.
        millpond: {
            // Remixed: a clear spring morning.
            base: 'parkland',
            sky: [0x5fa4d8, 0xf4eed4], fog: 0xe2ecd8,
            sun: 0xfff0c8, sunPos: [9, 12, -7], ambient: 0xb4cacc, ambientI: 0.62,
            grass: ['#74b44c', '#69a944'], rail: 0x8a6a44, water: 0x4f8fa4
        },
        // Remixed: Redstone's red rock over a dry gold plain, late in the day, with low tablelands far off.
        mara: {
            base: 'canyon',
            sky: [0x4f86c4, 0xffdba4], fog: 0xf3d3a2,
            sun: 0xffdf9e, sunPos: [10, 10, -6], ambient: 0xd0b8a0, ambientI: 0.62,
            grass: ['#78a24a', '#6c9642'], ground: '#a8814a', water: 0x5f8a86,
            range: { peak: 15, depth: 120, gap: 34, rise: 26, terrace: 4, scale: 1.2, snowline: 9, treeline: 0,
                bands: [[0, '#a8814a'], [0.4, '#b98a55'], [0.7, '#a9653f'], [0.85, '#c99a62']] },
            ridge: { colour: '#a9744a', cap: '#c08a58', peak: 5, rough: 0.4 }
        },
        tower: {
            // Remixed: sunset, the lawn still light enough to read.
            base: 'parkland',
            sky: [0x7e9cc8, 0xffdcae], fog: 0xf0cca4,
            sun: 0xffc890, sunPos: [11, 6.5, -5], ambient: 0x9c9cc4, ambientI: 0.72,
            grass: ['#6f9f4c', '#659444'], rail: 0x5a4636
        },
        sundial: {
            // Remixed: a dry, bright morning off the cover of a space pulp.
            base: 'canyon',
            sky: [0x1f86b8, 0xffe9b8], fog: 0xf6dcae,
            sun: 0xfff0c8, sunPos: [-9, 11, -7], ambient: 0xc8bcb0, ambientI: 0.66,
            grass: ['#7fae4c', '#72a043'], ground: '#c08a56'
        },
        galleon: {
            // Remixed: a jungle clearing, warm and hazy.
            base: 'parkland',
            sky: [0x4f9fc4, 0xf2f0c0], fog: 0xdfe6b4,
            sun: 0xffefb4, sunPos: [9, 13, -6], ambient: 0xb4cfae, ambientI: 0.62,
            grass: ['#62a83e', '#579b38'], rail: 0x7a5230, water: 0x3f8a80,
            woods: { density: 1, conifer: 0, h: [3.6, 6.4], reach: 62, leaf: [0x2f7a2c, 0x46912f, 0x5fa336, 0x2a6a36] }
        },
        chess: {
            // Remixed: a clear afternoon, for red and ivory on green.
            base: 'parkland',
            sky: [0x5c9ad0, 0xf6ecd0], fog: 0xe4e8dc,
            sun: 0xfff0cc, sunPos: [10, 12, -7], ambient: 0xb8c8cc, ambientI: 0.62,
            grass: ['#7ab352', '#70a84a'], rail: 0xb23c3c
        },
        natron: {
            // Remixed: the Nile's green bank under a desert, in the early morning.
            base: 'falsterbo',
            sky: [0x4c94d0, 0xfbe2b8], fog: 0xf4deb6,
            sun: 0xffe9bc, sunPos: [9, 9, -7], ambient: 0xc8bcae, ambientI: 0.66,
            grass: ['#7da84a', '#719c42'], rough: '#c9a562', sand: '#e6c88e', floor: '#cfa864', side: '#b98a50',
            water: 0x2f7f92, rail: 0x9a6a3c,
            ridge: { colour: '#c79a5a', cap: '#deb878', peak: 6, rough: 0.35 },
            range: { peak: 9, depth: 110, gap: 26, rise: 40, soft: true, scale: 1.6, snowline: 99, treeline: 0, rock: '#cc9f62', snow: '#ffffff', forest: '#cc9f62' }
        },
        cake: {
            // Remixed: a country of sweets. The woods are candy floss, the far hills ice cream.
            base: 'parkland',
            sky: [0x4fb0ee, 0xffe2ec], fog: 0xffdfe8,
            sun: 0xfff0d0, sunPos: [10, 12, -7], ambient: 0xd8d0e8, ambientI: 0.62,
            grass: ['#7fc46a', '#74ba62'], sand: '#f6e6c8', rail: 0xfaf6ea, water: 0x5a2d0e, side: '#8a5a38', floor: '#6fae62',
            ridge: { colour: '#d9a3bf', cap: '#fff4f0', peak: 9, rough: 0.35 },
            fringe: { shrubs: [{ shape: 'bush', colour: 0xe88ab4, size: 0.6 }, { shape: 'bush', colour: 0xf4b6d0, size: 0.5 }, { shape: 'bush', colour: 0xb99ae0, size: 0.6 }], trees: 0.34, conifer: 0, leaf: [0xf09cc0, 0xf8c4d8], density: 0.5 },
            woods: { density: 0.7, conifer: 0, h: [3.4, 6], reach: 62, leaf: [0xf0609c, 0xf787b4, 0xfaa6c8, 0xf0609c, 0x9c7ce6] },
            range: { peak: 30, depth: 120, gap: 14, rise: 34, soft: true, crowns: false, clear: 1, scale: 1.3, snowline: 0.62, treeline: 0, rock: '#e39ab8', snow: '#fff6ee', forest: '#d98cae' }
        },
        spires: {
            // Remixed: a warm, hazy Jurassic morning.
            base: 'parkland',
            sky: [0x4f9ab4, 0xf6e6c0], fog: 0xdfe6cc,
            sun: 0xffeec0, sunPos: [10, 10, -6], ambient: 0xb0cabc, ambientI: 0.62,
            grass: ['#74a848', '#689c40'], rail: 0x7a5c40, water: 0x4f8a8c
        },
        zip: {
            // Remixed: islands in the evening, the sky all rose and gold.
            base: 'lagoon',
            sky: [0x6f8fce, 0xffd0b0], fog: 0xf2c4b4,
            sun: 0xffd09a, sunPos: [10, 6.5, 9], ambient: 0xaaa4cc, ambientI: 0.74,
            grass: ['#6fa556', '#64994d'], rough: '#8fa35a', sand: '#ecd2a4', side: '#8c7a78', rail: 0x8a7a9a, water: 0x3f7fa6,
            range: { peak: 17, depth: 120, gap: 40, rise: 40, patchy: 0.52, soft: true, snowline: 99, treeline: 0, rock: '#8a7f9c', forest: '#7d7a92', sand: '#a898a4', snow: '#ffffff' },
            strata: [[-99, '#5c5560'], [-0.24, '#3f3a44'], [0.0, '#8a7d80'], [0.3, '#756a72'], [0.62, '#9b8b88'], [1.0, '#7d7178'], [1.4, '#a59490'], [1.9, '#86797c']]
        },
        castle: {
            // Remixed: a park in the evening, gold behind the towers.
            base: 'parkland',
            sky: [0x5f8fc6, 0xffdfae], fog: 0xf2d8b0,
            sun: 0xffe2a8, sunPos: [10, 11, -8], ambient: 0xb8bcc8, ambientI: 0.6,
            grass: ['#6fa64a', '#649a43'], rail: 0x8d8c98
        },
        road: {
            // Remixed: farmland on a bright morning.
            base: 'parkland',
            sky: [0x4a94da, 0xf4f0d4], fog: 0xe6ecd4,
            sun: 0xfff0c8, sunPos: [-9, 13, -7], ambient: 0xb4d0c8, ambientI: 0.6,
            grass: ['#6cb04a', '#61a443'], rail: 0x3f9a6a,
            woods: { density: 0.4, conifer: 0.2, h: [3.2, 5.6], reach: 54, leaf: [0x2f6a2a, 0x3f7a30, 0x54903a] }
        },
        abyss: {
            sky: [0x021420, 0x0b4f66], fog: 0x0a4358,
            sun: 0x9fe8ff, sunPos: [3, 18, 4], ambient: 0x2a8aa0, ambientI: 0.85,
            grass: ['#14453d', '#103832'], rail: 0x1f7a68, machine: 0x5cd8e6,
            cloudLum: 0.08, birds: false,
            surroundY: -0.42, surround: 'rock', ground: '#0c3440',
            water: 0x0d5f78, side: '#09282e'
        },
        // The same sea, for the hole that lies on its bed: sand, not a mat.
        // The green is the bed's own weed-dark green, a shade lighter so it
        // still reads. The hex is very dark because this sea's cyan light
        // more than doubles it: the old #378c7d glowed like a turquoise sheet
        // laid on the trench.
        nave: {
            sky: [0x021420, 0x0b4f66], fog: 0x0a4358,
            sun: 0x9fe8ff, sunPos: [3, 18, 4], ambient: 0x2a8aa0, ambientI: 0.85,
            grass: ['#142a1f', '#11241a'], rail: 0x3fe0b0, machine: 0x8dfcff,
            cloudLum: 0.08, birds: false,
            surroundY: -0.42, surround: 'rock', ground: '#0c3440',
            water: 0x0d5f78, side: '#0e4a52'
        },
        carnival: {
            sky: [0x121634, 0x6b4a8a], fog: 0x5a4380,
            sun: 0xffd9a8, sunPos: [7, 11, -8], ambient: 0x8e8fd8, ambientI: 0.85,
            grass: ['#c0392b', '#a93226'], rail: 0xffd166, machine: 0xff5aa0,
            stars: 0.8, cloudLum: 0.3, birds: false,
            surroundY: -0.42, surround: 'rock', ground: '#b8cfe6',
            water: 0x2a6f9c, side: '#9db8d2'
        },
        fjord: {
            sky: [0x030c18, 0x0e333c], fog: 0x0a2630,
            sun: 0xc2ffe8, sunPos: [-6, 14, -8], ambient: 0x5aa8a6, ambientI: 0.85,
            grass: ['#dceef4', '#cfe4ee'], rail: 0x8ad8f0, machine: 0x4ae8b8,
            stars: 0.95, cloudLum: 0.15, birds: false,
            surroundY: -0.45, surround: 'water',
            water: 0x082230, side: '#6aa4c4'
        },
        orrery: {
            sky: [0x140c08, 0x2c1b12], fog: 0x24160e,
            sun: 0xffcfa0, sunPos: [5, 13, -5], ambient: 0x8f6542, ambientI: 0.68,
            grass: ['#0a1f16', '#081912'], rail: 0x2e1a0c, machine: 0x7a5020,
            rock: 0x6e481f, flipperBody: 0xa47530, flipperTrim: 0x3a2410, flipperPin: 0xd8b058,
            stars: 0.4, cloudLum: 0.08, birds: false,
            surroundY: -0.42, surround: 'floor', floor: '#24150d',
            water: 0x2b6f8f, side: '#1c0e06'
        },
        /* The world is pale rose stone under a periwinkle evening, not the
           white Escher print the first theme guessed at: the landings are
           its stone a shade into shadow, so the white ball still reads. */
        stairs: {
            sky: [0x6f78d8, 0xd8c8e8], fog: 0xb8b0e0,
            sun: 0xffe6c8, sunPos: [-8, 12, -6], ambient: 0xaaa6e6, ambientI: 0.8,
            grass: ['#c4a196', '#b8958b'], rail: 0xf0e2d4, machine: 0x3a2f4a,
            cloudLum: 1, birds: false, motes: false,
            surroundY: -40, surround: 'floor', floor: '#d8c8d8',
            water: 0x9a978c, side: '#9a88a8'
        },
        attic: {
            sky: [0x3a2a1e, 0xc98f58], fog: 0xb07d4c,
            sun: 0xffd9a0, sunPos: [-10, 9, 4], ambient: 0xa87c50, ambientI: 0.72,
            grass: ['#2b4a48', '#243f3d'], rail: 0x7a542e,
            cloudLum: 0.3, birds: false, motes: true,
            surroundY: -0.42, surround: 'floor', floor: '#3d2817',
            water: 0x2b6f8f, side: '#4a3019'
        },
        /* The world is a 1970s paperback cover in seven inks (ink black,
           ultramarine, magenta, cadmium orange, cream, teal, ice), flat and
           unglowing. The sheet is its ink black ruled in its orange, the
           three wells are painted in its disc's orange and magenta, and the
           hole is turned so the cover's own black hole stands behind the
           flag: the three little ones in front of the big one. */
        threebody: {
            sky: [0x02030a, 0x1a0f2e], fog: 0x120a22,
            sun: 0xffe2a6, sunPos: [-7, 11, 9], ambient: 0xbfd4ff, ambientI: 0.7,
            grass: ['#0d0a1e', '#0a0818'], rail: 0xffb347,
            glow: true, motes: false,
            glass: { color: 0x04040c, emissive: 0x000000, specular: 0x1c2b8f },
            wellHot: 0xff6a14, wellCool: 0xd4226b,
            grid: { colour: '#ffb347', floor: '#5a3cff', every: 1, floorEvery: 3 },
            grade: { bloom: 0.14, threshold: 0.7, rays: 0, exposure: 0.8, contrast: 1.05,
                saturation: 1.05, vignette: 0.25, grain: 0, aberration: 0,
                lift: [0, 0, 0], tint: [1, 1, 1] },
            machine: 0xffb347, stars: 1, cloudLum: 0.1, birds: false,
            surroundY: -0.42, surround: 'floor', floor: '#04030c',
            water: 0xffb347, side: '#08081a'
        },
        clouds: {
            sky: [0x2f7fe0, 0xffd9c2], fog: 0xffe6d6,
            sun: 0xfff3d8, sunPos: [10, 10, 9], ambient: 0xbfd8ff, ambientI: 0.8,
            grass: ['#9fd8c0', '#8fcbb2'], rail: 0xffffff,
            cloudLum: 1.1,
            surroundY: -60, surround: 'floor', floor: '#ffe6d6',
            water: 0x9fd0ff, side: '#d6e2f2'
        },
        forge: {
            sky: [0x120806, 0x7a2a12], fog: 0x6a2410,
            sun: 0xffa860, sunPos: [0, 9, 12], ambient: 0x9a4a30, ambientI: 0.8,
            grass: ['#4a4a52', '#404048'], rail: 0x2a2a30, machine: 0xffd24a,
            stars: 0.2, cloudLum: 0.2, birds: false,
            surroundY: -0.42, surround: 'rock', ground: '#1c1412',
            water: 0xff5a1a, side: '#2c2224'
        },
        /* The same forge, for the hole that is laid on its rock rather than
           built over it: the strips are black glass, not a factory floor,
           and the light is cooler so they do not go the colour of the lava. */
        ironriver: {
            sky: [0x120806, 0x7a2a12], fog: 0x6a2410,
            sun: 0xffe2c4, sunPos: [0, 9, 12], ambient: 0x8a6a70, ambientI: 0.75,
            grass: ['#3a3d48', '#30333d'], rail: 0x2a2a30, machine: 0xffd24a,
            stars: 0.2, cloudLum: 0.2, birds: false,
            surroundY: -0.42, surround: 'rock', ground: '#1c1412',
            water: 0xff5a1a, side: '#2c2224'
        }
    };
    // The same breakfast, for the hole on the cloth itself: gingham, not felt.
    // The five worlds of v1.159.0.
    THEMES.rapids = {
        sky: [0x7fb6d8, 0xe9f4e2], fog: 0xd8ecd8,
        sun: 0xfff6dc, sunPos: [8, 12, -5], ambient: 0xa8d0b8, ambientI: 0.75,
        grass: ['#4f9e58', '#458f4e'], rail: 0xf3ead2,
        surroundY: -6, surround: 'floor', floor: '#3f7f9a',
        water: 0x4fa8c8, side: '#c9b98a', birds: false
    };
    THEMES.railway = {
        sky: [0x2e2218, 0xb98a58], fog: 0xa07448,
        sun: 0xffe0b0, sunPos: [-8, 10, 6], ambient: 0xa07a52, ambientI: 0.72,
        grass: ['#244a22', '#1e3f1c'], rail: 0x5c1c14, machine: 0xb02820,
        cloudLum: 0.3, birds: false, motes: true,
        surroundY: -0.42, surround: 'floor', floor: '#4a321e',
        water: 0x2b6f8f, side: '#4a321e'
    };
    THEMES.custard = {
        sky: [0xf6dc8a, 0xfff6d8], fog: 0xfff0c0,
        sun: 0xfff4d0, sunPos: [6, 14, -4], ambient: 0xf8e2a8, ambientI: 0.8,
        /* Meringue white on a custard that is a shade deeper than the
           world's own, so an island's edge reads (v1.226.2: `edges`). */
        grass: ['#fffdf8', '#f7f1e6'], rail: 0xb8742a,
        surroundY: -5, surround: 'floor', floor: '#e8c860',
        water: 0xf0d060, side: '#e2c070', sand: '#d9a531', birds: false
    };
    THEMES.pyramid = {
        sky: [0x3f8fd8, 0xf6e2b8], fog: 0xf0dcb0,
        sun: 0xfff2cc, sunPos: [9, 14, -8], ambient: 0xe8cfa0, ambientI: 0.7,
        grass: ['#c9a25e', '#bd9654'], rail: 0xe6cf9a,
        surroundY: -0.42, surround: 'floor', floor: '#d9bd84',
        water: 0x3f8fb8, side: '#c4a468', birds: false
    };
    THEMES.drydock = {
        sky: [0x04060c, 0x1c2430], fog: 0x141a24,
        /* Lit for the harbour town in the sun the world is, not the night
           on the moon the first theme guessed at. */
        sun: 0xfff0d8, sunPos: [-6, 12, 8], ambient: 0xb8c4d8, ambientI: 0.8,
        grass: ['#3f7d4a', '#386f42'], rail: 0xf0b030, machine: 0xf0b030,
        stars: 0.5, cloudLum: 0.1, birds: false,
        /* The dock's stone is 0.8 under the hole (PLACES `lift`): the
           canals' water stops just below it rather than hanging sixty
           units down as a black wall. */
        surroundY: -0.9, surround: 'floor', floor: '#141a24',
        water: 0x2a3a52, side: '#4a5260'
    };
    /* The whirlpool: a deck of wet green-black planking over a sea of
       green water and white foam, and the eye painted foam and deep water
       rather than fire. */
    THEMES.maelstrom = {
        sky: [0x0a1c1a, 0x5f8f86], fog: 0x3f6f68,
        sun: 0xe8fff4, sunPos: [-6, 13, 7], ambient: 0x7fb8a8, ambientI: 0.8,
        grass: ['#1f5a4a', '#1a4f41'], rail: 0xd8efe4, machine: 0xeafff6,
        wellHot: 0xeafff6, wellCool: 0x0b4a3c,
        cloudLum: 0.4, birds: false,
        surroundY: -60, surround: 'floor', floor: '#0e3a32',
        water: 0x1f6a5a, side: '#123c33'
    };
    /* The snow globe: snow underfoot, a frosted glass rail, and the cold
       blue evening light of the village in it. */
    THEMES.globe = {
        sky: [0x1a2a4a, 0xc8d8f0], fog: 0xb8c8e4,
        sun: 0xfff2dc, sunPos: [7, 12, -6], ambient: 0xb0c4ec, ambientI: 0.85,
        grass: ['#eef3fa', '#e2e9f4'], rail: 0xcfe6ff,
        cloudLum: 0.8, birds: false, motes: true,
        surroundY: -0.42, surround: 'floor', floor: '#dfe7f2',
        water: 0x8fb0d8, side: '#c8d4e6'
    };
    /* The pin board: its own violet pins with brass heads, under a dusk
       that is all violet. */
    THEMES.pins = {
        sky: [0x120a2e, 0x6a4ab8], fog: 0x4a347e,
        sun: 0xffe2a8, sunPos: [-7, 12, 6], ambient: 0x8a78d0, ambientI: 0.8,
        grass: ['#5a46a8', '#50409a'], rail: 0xe8b84a, machine: 0xe8b84a,
        stars: 0.4, cloudLum: 0.3, birds: false,
        surroundY: -0.42, surround: 'floor', floor: '#2a1e58',
        water: 0x6a5ac8, side: '#3a2c78'
    };
    THEMES.table = {};
    Object.keys(THEMES.breakfast).forEach(function (k) { THEMES.table[k] = THEMES.breakfast[k]; });
    THEMES.table.grass = ['#8fa9d6', '#829dcc'];
    G3.THEMES = G3.THEMES || {};
    // `base` is a course's palette it starts from.
    Object.keys(THEMES).forEach(function (k) { G3.THEMES[k] = Object.assign({}, G3.THEMES[THEMES[k].base], THEMES[k]); });
    /* No weather in a world that has none: a clear sky and a fair one, the
       way the moon has it (weather.js, BY_THEME). */
    G3.PORTAL_SKIES = {};
    Object.keys(THEMES).forEach(function (k) { G3.PORTAL_SKIES[k] = ['clear', 'fair']; });
    G3.PORTAL_SKIES.clouds = ['golden', 'clear', 'fair'];
    G3.PORTAL_SKIES.breakfast = ['golden', 'clear'];
    G3.PORTAL_SKIES.abyss = ['mist', 'fair'];

    /* ── journeys ───────────────────────────────────────────────────────── */

    var LENGTH = 6;

    function byId(id) {
        if (id === 'popup') id = 'comet'; // Old journey links. Keep the new scorecard separate.
        for (var i = 0; i < WORLDS.length; i++) if (WORLDS[i].id === id) return WORLDS[i];
        return null;
    }

    function course(id, ref, list, extra) {
        var holes = list.map(function (w) { return w.hole; });
        var c = {
            id: id, group: 'portals', name: 'Multiverse',
            blurb: 'Six holes, each in a world of its own.',
            theme: list[0].theme, holes: holes, isPortals: true,
            worlds: list.map(function (w) { return w.id; }),
            themes: list.map(function (w) { return w.theme; }),
            from: list.map(function (w) { return { id: 'world-' + w.id, index: 0 }; })
        };
        for (var k in extra) c[k] = extra[k];
        return c;
    }

    /* A journey: LENGTH worlds, no two alike, climbing.

       Each is picked the way the original picks its next world — worlds this
       save has not been to weigh four times one it has holed out in once,
       nine times one it has twice (the same 1/(1+plays)² the showcase's dice
       use) — and never the same shelf twice running, so a journey moves
       between kinds of place as well as between places. Then the six are put
       in order of what they ask, so the first door opens on something gentle
       and the last on something that is not. */
    /* `avoid` (world ids) is left out of the pool when enough is left without
       it — "six new holes" after a tour means six that tour did not have. */
    function dealJourney(rng, save, first, avoid) {
        if (first && byId(first)) first = byId(first).id;
        rng = rng || Math.random;
        var pool = WORLDS.slice(), out = [], last = null, i, w;
        if (avoid && avoid.length) {
            var fresh = pool.filter(function (x) { return avoid.indexOf(x.id) < 0 || x.id === first; });
            if (fresh.length >= LENGTH) pool = fresh;
        }
        function weight(x) {
            var rec = save && save.holes ? save.holes['world-' + x.id + ':0'] : null;
            var n = rec ? rec.plays || 0 : 0;
            return 1 / ((1 + n) * (1 + n));
        }
        if (first && byId(first)) {
            w = byId(first);
            out.push(w); pool.splice(pool.indexOf(w), 1); last = w.kind;
        }
        while (out.length < LENGTH && pool.length) {
            var cand = pool.filter(function (x) { return x.kind !== last; });
            if (!cand.length) cand = pool;
            var total = 0, r;
            for (i = 0; i < cand.length; i++) total += weight(cand[i]);
            r = rng() * total;
            for (i = 0; i < cand.length; i++) { r -= weight(cand[i]); if (r <= 0) break; }
            w = cand[Math.min(i, cand.length - 1)];
            out.push(w); pool.splice(pool.indexOf(w), 1); last = w.kind;
        }
        var head = first && byId(first) ? out.shift() : null;
        out.sort(function (a, b) { return a.tier - b.tier; });
        if (head) out.unshift(head);
        return course('portals', 'portals', out, {});
    }

    G3.portals = {
        WORLDS: WORLDS, KINDS: KINDS, LENGTH: LENGTH,
        byId: byId,
        // …and by the Portals world its hole is played in.
        byWorld: function (world) {
            for (var i = 0; i < WORLDS.length; i++) {
                if (WORLDS[i].hole.place && WORLDS[i].hole.place.world === world) return WORLDS[i];
            }
            return null;
        },
        deal: dealJourney,
        // How a world hole is made open, unrailed and hung in the air — endless.js builds its lanes with it.
        world: world,
        // Every world as one course: the turntable, the suite and the lab.
        library: function () {
            return G3.PORTAL_LIBRARY ||
                (G3.PORTAL_LIBRARY = course('portal-library', 'portal-library', WORLDS, { name: 'Every world' }));
        },
        // A set tour of the worlds named, in that order: a leg of the main quest (quest.js).
        leg: function (ids) {
            var list = ids.map(byId).filter(Boolean);
            return course('portals', 'portals', list.length ? list : [WORLDS[0]], {});
        },
        // One world on its own, from the gallery: a course of one hole.
        single: function (id) {
            var w = byId(id) || WORLDS[0];
            return course('world-' + w.id, 'world-' + w.id, [w], { name: w.title, single: true });
        }
    };

    /* The holes laid inside one thing in their world, as a course of its own
       from the menu ("Inside the Worlds"), always these and in this order. A
       tour in everything but the deal: `set` says the holes are not drawn. */
    var INSIDE = ['castle', 'turtle', 'spires', 'zip', 'cake', 'road', 'millpond', 'natron', 'mara', 'galleon', 'sundial', 'chess', 'tower'], insideCourse = null;

    // The journey in play, the way G3.SHOWCASE is.
    G3.JOURNEY = null;

    var plain = G3.courseById;
    G3.courseById = function (id) {
        id = String(id);
        if (id === 'portals') return G3.JOURNEY || (G3.JOURNEY = dealJourney());
        if (id === 'portal-library') return G3.portals.library();
        if (id === 'inside') {
            return insideCourse || (insideCourse = course('inside', 'inside', INSIDE.map(byId), {
                name: 'Inside the Worlds', set: true, blurb: 'Thirteen long holes in thirteen worlds.'
            }));
        }
        if (id.indexOf('world-') === 0 && byId(id.slice(6))) {
            if (!G3.WORLD_ONE || G3.WORLD_ONE.id !== id) G3.WORLD_ONE = G3.portals.single(id.slice(6));
            return G3.WORLD_ONE;
        }
        return plain(id);
    };

})(window.G3);
