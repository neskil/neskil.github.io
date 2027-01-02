/* The forge — new World Tour holes made by a tool rather than by hand, for
   the owner to play through and judge one at a time (dev mode only).

   tools/forge.mjs reads a Portals world's own ground ahead of its flight
   (tools/forge-sample.mjs), keeps the patch with the most playable shape,
   bakes it into a height grid the way the hand-made sculpted holes were
   (The Nave, The Sugar Gate), levels a tee and a green on it and lets the
   bot and the hole lab pick the cup. It writes the batch to forge-maps.js
   as plain data. This file turns that data into holes — the same `world()`
   every tour hole is built with, a `ghost` pad carrying the grid and inlays
   for the tee, the fairway paint and the green — and keeps the owner's
   verdicts in localStorage until they are copied out and pasted to Claude,
   whose next batch is forged with a recipe adjusted by them.

   Nothing here touches the DOM or three.js: tests.html builds and plays the
   batch with the bot, and game.js draws the dev panel and the form.

     G3.forge.maps()          the batch, built: [{ id, title, world, hole, place, map }]
     G3.forge.byId(id)
     G3.forge.dev()           is dev mode on (game.js owns the switch)
     G3.forge.notes()/note()  the verdicts (localStorage)
     G3.forge.exportText()    the new notes, as text to paste ({ all: true } for every one)
     G3.forge.markSent(keys)  what Copy does to what it copied
     G3.forge.toReview()      the holes reworked since they were last scored
     G3.forge.logPlay()/stats()  play stats per map, under the notes' keys
     G3.forge.catalogue()     every map there is: the batch, the tour, the courses */
(function (G3) {
    'use strict';

    var A = G3.authoring, PW = G3.portals;
    var DATA = G3.FORGE || { batch: 0, recipe: {}, maps: [] };
    // The game's own dev mode (game.js → setDev), which the ☰ menu's Dev mode chip switches.
    var DEV_KEY = (G3.CONFIG && G3.CONFIG.DEV_KEY) || 'loftLinks.dev';
    var NOTES_KEY = 'loftLinks.forgeNotes';

    // A palette for a world with no tour hole: Endless's stand-in for it,
    // its grass turned to the world's own hue so the paint belongs there.
    function hsl(h, s, l) {
        function f(n) {
            var k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
            var c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
            return ('0' + Math.round(c * 255).toString(16)).slice(-2);
        }
        return '#' + f(0) + f(8) + f(4);
    }
    function themeFor(m) {
        var key = 'forge-' + m.id;
        if (G3.THEMES[key]) return key;
        var w = G3.endless && G3.endless.world(m.world);
        var base = G3.THEMES[(w && w.theme) || 'clouds'] || G3.THEMES.clouds, th = {}, k;
        for (k in base) th[k] = base[k];
        var hue = w && w.tone ? w.tone[0] : 0.33, sat = Math.max(0.25, Math.min(0.6, (w && w.tone ? w.tone[1] : 0.2) * 2.4));
        th.grass = [hsl(hue, sat, 0.42), hsl(hue, sat, 0.37)];
        /* A map finished by hand may carry its own colours (forge-finish
           --palette), merged over the stand-in: b1-09's world is a night
           planet lit by a ring of fire, and green grass under a blue sea
           was "ugly". Colours are hex strings, numbers where THEMES has
           numbers (sky, fog, sun, ambient, water). */
        if (m.palette) for (k in m.palette) th[k] = m.palette[k];
        G3.THEMES[key] = th;
        if (G3.PORTAL_SKIES) G3.PORTAL_SKIES[key] = ['clear', 'fair'];
        return key;
    }

    /* A forged map to a hole. The ground is one `ghost` pad over the whole
       baked patch (fairway, the way a sculpted hole's is since v1.183.0);
       the inlays on it are what is painted on the world — the tee, the
       strips of fairway along the line the forge chose — and the green. */
    function holeOf(m) {
        var G = m.grid, field = [{ grid: G }];
        function on(p) { p.field = field; p.inlay = true; return p; }
        /* `rough` (batch 5 on): the ground off the fairway is rough, so the
           painted fairway is somewhere a ball wants to be — until batch 4
           every forged hole was fairway from edge to edge, open land the
           width of the patch, and a person played every par four of batch
           4 in three (README → "Batch 5"). Since `paint`, the line between
           them can be seen, which is what kept the sculpted holes all
           fairway (portals.js → world). */
        var ground = A.pad(G.x0, G.z0, (G.nx - 1) * G.d, (G.nz - 1) * G.d, 0, m.rough ? 'rough' : 'fairway');
        ground.field = field; ground.ghost = true;
        var pads = [ground, on(A.pad(m.tee.x - 1, m.tee.z - 1, 2, 2, 0, 'fairway'))];
        (m.strips || []).forEach(function (r) { pads.push(on(A.pad(r[0], r[1], r[2] - r[0], r[3] - r[1], 0, 'fairway'))); });
        /* `fairway` (batch 5 on): [x0, z0, x1, z1, width], one band from the
           tee to the green with round ends, in place of the two boxes of
           `strips`, which painted a staircase (batch 4: "inorganic"). It is
           a road (courses.road), so where it is painted and where it rolls
           as fairway are the one shape. */
        if (m.fairway) {
            var fw = m.fairway, fdx = fw[2] - fw[0], fdz = fw[3] - fw[1];
            pads.push(on(A.road({ x: fw[0], z: fw[1], dir: Math.atan2(fdx, fdz), w: fw[4], y: 0, kind: 'fairway', caps: true },
                [['line', Math.max(0.1, Math.hypot(fdx, fdz))]])));
            /* A dogleg (batch 6, forge.mjs → `bend`): [x0, z0, ex, ez, w, x1,
               z1], the band on from the elbow to the green as a second road.
               Both ends round, so the two overlap at the elbow in one curve. */
            if (fw.length >= 7) {
                var gdx = fw[5] - fw[2], gdz = fw[6] - fw[3];
                pads.push(on(A.road({ x: fw[2], z: fw[3], dir: Math.atan2(gdx, gdz), w: fw[4], y: 0, kind: 'fairway', caps: true },
                    [['line', Math.max(0.1, Math.hypot(gdx, gdz))]])));
            }
        }
        var gr = m.green || 1.3;
        pads.push(on(A.pad(m.cup.x - gr, m.cup.z - gr, 2 * gr, 2 * gr, 0, 'green')));
        // `long` (batch 2 on): a long-game hole, the full bag (no `bag` at all).
        var bags = { roll: ['putter', 'mallet'], loft: ['putter', 'mallet', 'chipper', 'wedge'] };
        var said = [];
        if (m.water) said.push('water lies in the hollows');
        if (m.wet) said.push('the world’s own water is a hazard');
        if (m.solid) said.push('the trunks are hard');
        if (m.outs) said.push('the world’s own things are out of bounds: a ball that stops among them is played again');
        var h = PW.world({
            name: m.title, par: m.par, long: !!m.long, bag: m.long ? undefined : (bags[m.bag] || bags.loft),
            blurb: m.blurb || ('A hole the forge laid on this world’s own ground' + (said.length ? '; ' + said.join(', and ') : '') +
                '. Not approved yet: play it and say what you think.'),
            pads: pads, tee: { x: m.tee.x, z: m.tee.z }, cup: { x: m.cup.x, z: m.cup.z },
            // A pond in the grid's hollows: drawn to its waterline (render.js → addPondOnGrid).
            water: (m.water || []).map(function (w) { var r = A.rect(w[0], w[1], w[2], w[3], w[4]); r.grid = G; return r; })
        });
        // The world's things off the line (forge.mjs → outsOf): grid cells a
        // ball may cross and may not stop in (physics.markOutOfBounds).
        if (m.outs && m.outs.length) {
            h.outGrid = outGrid(G, m.outs);
            G3.physics.clearOutsOnPlay(h);
        }
        /* …and the middles of them, which the ball strikes (batch 4 on:
           forge.mjs → solidOf; physics.collideSolid): `solid` is
           [cell, height over the ground] pairs. */
        if (m.solid && m.solid.length) h.solidGrid = solidGrid(G, m.solid);
        /* …and the world's own water (batch 7: forge.mjs → `wet`), which
           was out of bounds where a ball stopped and was rolled across: now
           a ball that touches down in it drowns (physics → wetCell). */
        if (m.wet && m.wet.length) h.wetGrid = wetGrid(G, m.wet);
        /* `paint` (batch 4 on, the owner: "these realistic maps must have
           some fairway and green to become good"): the tee, the strips and
           the green are painted on the world's own picture (render.js →
           placeDecals), where since v1.183.0 nothing on a sculpted hole is. */
        if (m.paint) h.paint = true;
        // …and a dogleg's tee faces its elbow, not the cup across the corner (game.js → the aim).
        if (m.fairway && m.fairway.length >= 7) h.aim = { x: m.fairway[2], z: m.fairway[3] };
        return h;
    }
    function solidGrid(G, pairs) {
        var on = {};
        pairs.forEach(function (p) { on[p[0]] = p[1]; });
        return { x0: G.x0, z0: G.z0, d: G.d, nx: G.nx, nz: G.nz, h: G.h, on: on, n: pairs.length };
    }
    function wetGrid(G, cells) {
        var on = {};
        cells.forEach(function (k) { on[k] = 1; });
        return { x0: G.x0, z0: G.z0, d: G.d, nx: G.nx, nz: G.nz, h: G.h, on: on, n: cells.length, cells: {} };
    }
    function outGrid(G, cells) {
        var on = {};
        cells.forEach(function (k) { on[k] = 1; });
        return { x0: G.x0, z0: G.z0, d: G.d, nx: G.nx, nz: G.nz, on: on, n: cells.length };
    }

    var BUILT = null;
    function maps() {
        if (BUILT) return BUILT;
        BUILT = DATA.maps.map(function (m) {
            var w = G3.endless && G3.endless.world(m.world);
            var theme = themeFor(m), hole = holeOf(m);
            var place = { world: m.world, u: m.u, at: m.at, reach: m.reach || 2.5 };
            hole.place = place; hole.theme = theme; hole.forge = m.id;
            hole.scene = (w && w.scene) || 'clouds';
            hole.worldId = 'forge-' + m.id;
            hole.inWorld = (w && w.name) || m.world;
            return { id: m.id, title: m.title, world: hole.inWorld, theme: theme, hole: hole, place: place, map: m };
        });
        return BUILT;
    }
    function byId(id) {
        var L = maps();
        for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i];
        return null;
    }

    // The batch as one course, played in order: hole n is map n.
    function course(list, id, name) {
        return {
            id: id, group: 'portals', name: name, isPortals: true, isForge: true,
            blurb: 'New maps from the forge, not approved yet.',
            theme: list[0].theme, holes: list.map(function (w) { return w.hole; }),
            worlds: list.map(function (w) { return w.id; }),
            themes: list.map(function (w) { return w.theme; }),
            from: list.map(function (w) { return { id: 'forge-' + w.id, index: 0 }; })
        };
    }

    /* ── what the owner says ────────────────────────────────────────── */

    function load(key, fallback) {
        try { var v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
    }
    function store(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* private window */ } }

    function dev() { try { return localStorage.getItem(DEV_KEY) === '1'; } catch (e) { return false; } }

    /* Which rating belongs to which map. A map is rated under a key made from
       what it *is* — its world, anchor, tee, cup, par, bag, strips and every
       height of its ground — so a map that changes in any way (fixed by
       hand, re-forged, renumbered when a batch is kept in part) is a new map
       with no rating, and an old rating never lands on it (the owner: "give
       the maps a new id when you update them"). The key is `forge:` and a
       hash of that, and the export prints it beside the map's name.
       Batch 1 shipped keyed by `<batch>:<id>` and was rated under it while
       this was written, so batch 1 keeps that. */
    function hashOf(str) {
        var h = 2166136261;
        for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
        return (h >>> 0).toString(36);
    }
    function keyFor(m, batch) {
        if (batch === 1) return '1:' + m.id;
        var what = [m.world, m.u, m.at, m.tee, m.cup, m.par, m.bag, m.strips, m.grid];
        /* A map finished by hand (tools/forge-finish.mjs → `finished`) may
           differ only in its water or its outs, which the list above left
           out; so for those maps they count too. Maps without `finished`
           keep the key they were first rated under. */
        if (m.finished) what.push(m.finished, m.water || null, m.outs || null, m.green || null);
        // Batch 4's trunks and paint change how a map plays and looks; maps without them keep their keys.
        if (m.solid || m.paint) what.push(m.solid || null, !!m.paint);
        // Batch 5's rough and fairway band, likewise.
        if (m.rough || m.fairway) what.push(!!m.rough, m.fairway || null);
        // Batch 7's water of the world's own, and its trunks on the band.
        if (m.wet) what.push(m.wet);
        /* Names starting with `_` are what the game notes on a map as it is
           played (physics.js keeps `_maxH` on a grid), not what the map is.
           Counted, they gave every map a second key, and batch 8's ratings
           read as "not rated" until v1.549.0. */
        return 'forge:' + hashOf(JSON.stringify(what, function (k, v) { return k.charAt(0) === '_' ? undefined : v; }));
    }
    var KEYS = null;
    function keyOf(id) {
        if (!KEYS) { KEYS = {}; DATA.maps.forEach(function (m) { KEYS[m.id] = keyFor(m, DATA.batch); }); }
        return KEYS[id] || DATA.batch + ':' + id;
    }
    // { '<key>': { verdict, fun, difficulty, look, issues[], note, strokes, at } }
    function notes() { return load(NOTES_KEY, {}) || {}; }
    // A list or badge passes one snapshot through its whole draw. Read
    // storage again on the next draw so edits and ratings stay current.
    function noteFor(id, all) { return (all || notes())[keyOf(id)] || null; }
    function note(id, n) {
        var all = notes();
        n.at = n.at || new Date().toISOString();
        all[keyOf(id)] = n;
        store(NOTES_KEY, all);
        return n;
    }
    function clear() { store(NOTES_KEY, {}); }

    /* Released holes (the owner: "also support doing this feedback for
       already released maps"): the same form on any tour or course hole in
       dev mode, keyed by the hole's home — `released:<course>:<n>`, from
       game.js → holeRef — so a hole is the same hole wherever it is met. The
       note carries its own title, place and par for the export. */
    var RATE_ALL_KEY = 'loftLinks.rateAll';
    function releasedKey(ref) { return 'released:' + ref.id + ':' + ref.index; }
    // The score that stands: one from before a rework does not (REWORKED).
    function noteAt(key, all) { var n = (all || notes())[key]; return n && !stale(key, n) ? n : null; }
    function noteKey(key, n) {
        var all = notes(), old = all[key];
        n.at = n.at || new Date().toISOString();
        n.v = n.v || G3.VERSION;
        if (stale(key, old)) {
            n.was = (old.was || []).concat([{ score: old.score, verdict: old.verdict, note: old.note, at: old.at, v: old.v }]);
        } else if (old && old.was) n.was = old.was;
        all[key] = n;
        store(NOTES_KEY, all);
        return n;
    }
    /* Holes reworked since the owner last scored them, `<course>:<n>` to
       [version, when it shipped, what changed]. A score from before that is
       of a hole that is gone, so it is set aside (`staleAt`): the form asks
       again, the Dev menu lists the hole under To review, and the old score
       and comment stay with it as `was`. Only ratings are touched, never the
       save. **Every rework adds or updates its line here**, in the commit
       that ships it; a hole scored since then drops off the list by itself. */
    var REWORKED = {
        'rift:0': ['1.644.4', '2027-01-02T11:32Z', 'Three routes across the gap. Jump through a halo, bank around the glass or ride the current.'],
        'rift:5': ['1.644.2', '2027-01-02T01:54Z', 'Bank into one last rift and curl past a gravity well.'],
        'rift:4': ['1.644.2', '2027-01-02T01:54Z', 'Ride a banked ribbon downhill.'],
        'rift:3': ['1.644.2', '2027-01-02T01:54Z', 'Thread two offset gravity wells.'],
        'rift:2': ['1.644.2', '2027-01-02T01:54Z', 'Time the gap between two counter-rotating hands.'],
        'rift:1': ['1.644.2', '2027-01-02T01:54Z', 'Bounce across open space into a lunar crater.'],
        'seaside:5': ['1.600.0', '2026-12-29T20:06Z', 'A drawbridge that goes up and down: roll over it flat, or fly off it to the flag'],
        'seaside:3': ['1.600.0', '2026-12-29T20:06Z', 'The harder you putt in at the door, the higher the ball climbs. Reach the lamp and it slides down to the flag'],
        'halfmoon:0': ['1.599.0', '2026-12-29T19:28Z', 'A new hole, The Half-Pipe: drop in, ride up the other side and roll out by the flag'],
        'tidewater:4': ['1.599.0', '2026-12-29T19:02Z', 'A new hole, Fire!: putt into a ship’s cannon, and tap to fire it on to a pirate ship'],
        'world-attic:0': ['1.594.2', '2026-12-29T16:41Z', 'The run stands right beside the dominoes, and the fireplace and rug no longer flicker.'],
        'parlour:5': ['1.594.0', '2026-12-29T15:56Z', 'A new table, Multiball: roll over the lamp and your ball becomes three, and any of them can drop'],
        'orbital:5': ['1.593.0', '2026-12-29T15:08Z', 'A new hole, Invaders: blast through the marching rows or slip between them'],
        'orbital:4': ['1.593.0', '2026-12-29T15:08Z', 'A new hole, Beam Me Up: stop the ball in a flying saucer’s beam and it is set down on the green'],
        'cinder:3': ['1.592.0', '2026-12-29T14:39Z', 'The Dragon, a new hole: putt into its mouth while the jaws are open, and the ball comes out of the tail towards the flag'],
        'cinder:0': ['1.590.0', '2026-12-29T14:11Z', 'Eruption, a new hole: putt into the crater, and when it blows it throws your ball over a lava lake to the green'],
        'orbital:2': ['1.587.0', '2026-12-29T03:45Z', 'Wind Tunnel, a new hole: two big fans blow your ball round an open hatch and back to the pin. The camera is the normal one'],
        'parlour:2': ['1.586.0', '2026-12-29T03:18Z', 'Skee-Ball, a new hole: roll it up the hump and it flies on to the board. A yellow ring keeps it by the pin'],
        'apogee:2': ['1.584.0', '2026-12-29T01:46Z', 'The Roller Coaster, a new hole: your ball rides a hill and a loop round to the green. Too soft and it rolls back, too hard and it flies'],
        'clockwork:2': ['1.582.0', '2026-12-29T01:26Z', 'The Great Wheel, a new hole: a Ferris wheel lifts your ball to the green. Blue cars stop at the landing, the gold one goes to the top, straight at the flag'],
        'lyngvik:1': ['1.581.0', '2026-12-28T04:42Z', 'The green stands up on the biggest dune now, with a bunker at the foot of each side, and the tee is further back.'],
        'lyngvik:3': ['1.581.0', '2026-12-28T04:42Z', 'Longer, and the water goes on round the front and the left of the green.'],
        'keys:0': ['1.581.0', '2026-12-28T04:42Z', 'The tee is a rock out in the sea: straight at the flag is all water, the beach on the right is the dry way.'],
        'tidewater:0': ['1.576.0', '2026-12-28T03:55Z', 'A new hole, The Lazy River. Putt off the dock and the river carries your ball in a rubber ring, round the bends to the green. Keep left of the island for the flag, and mind the ducks.'],
        'world-mara:0': ['1.602.0', '2026-12-29T21:15Z', 'Rebuilt after "This looks bad": red cliffs, a river and turf of the game\'s own, with only the animals and trees taken from the world. A full drive reaches the clifftop, the rock in the river is the safe way.'],
        'world-sundial:0': ['1.613.0', '2026-12-30T05:20Z', 'The Shadow Stair is now The Countdown: from a high cliff down to a flag between rockets that lift off one by one.'],
        'world-castle:0': ['1.603.0', '2026-12-29T22:00Z', 'A new hole: the castle has an open gate and a low front wall, a four-armed giant stands guard, and mammoths march on it. The ground is the game\'s own.'],
        'world-cake:0': ['1.616.0', '2026-12-30T06:10Z', 'Off the Cake is rebuilt: still off the top of a giant cake, now over a gingerbread village to a green on a smaller cake in a lake of chocolate.'],
        'world-galleon:0': ['1.604.0', '2026-12-29T22:40Z', 'A new hole: the galleon lies across the line. Go round her, or fly a full wood over her deck between the masts. The ground is the game\'s own.'],
        'world-tower:0': ['1.606.0', '2026-12-30T00:28Z', 'A new hole: Paris at sunset. Drive between the fountains, then play in under the arches of the tower to a flag on the far side.'],
        'world-spires:0': ['1.609.0', '2026-12-30T03:17Z', 'Under the Leaning Stone is now Under the Long Necks: over a ford, under a giant dinosaur, to a flag beneath two crossed necks.'],
        'world-natron:0': ['1.610.0', '2026-12-30T03:26Z', 'Flamingo Point is now The Stone Kings: over the Nile and between four giant kings, to a flag in their temple door.'],
        'world-chess:0': ['1.605.0', '2026-12-30T00:20Z', 'A new hole: a par four on a lawn mown in chess squares, among men as tall as trees. The red rook slides across your line and back.'],
        'icehouse:4': ['1.574.0', '2026-12-28T03:19Z', 'A new hole, The Bonspiel: curling. Putt it soft, then rub the screen to sweep the ice so the ball keeps running. Rub on one side to turn it round the stones.'],
        'world-table:0': ['1.573.0', '2026-12-28T03:06Z', 'The cups, jars, teapot, plates and toast rack turn the ball where they are drawn. The view from the tee stands back, so you see the gate and the flag.'],
        'curio:5': ['1.572.0', '2026-12-28T03:03Z', 'A new hole, The Labyrinth. Putt on to the wooden board, then slide your thumb to tilt it and roll the ball round the maze to the cup.'],
        'parkland:1': ['1.622.0', '2026-12-30T12:33Z', 'A hot-air balloon stands past the sand. Hit it, or roll into the hollow under it, and it flies your ball up the meadow. The hole is longer, with a new bunker short of the green.'],
        'alpine:3': ['1.570.0', '2026-12-28T02:41Z', 'The lake splits the fairway. Carry it by the falls for a shorter iron, or take the wide side and fly the bunker to a bigger, ridged green.'],
        'world-millpond:0': ['1.608.0', '2026-12-30T00:51Z', 'Remixed on the game\'s own ground: a water mill and a stone bridge by the tee, a village of round doors behind the green.'],
        'world-mara:0': ['1.602.0', '2026-12-29T21:15Z', 'Rebuilt after "This looks bad": red cliffs, a river and turf of the game\'s own, with only the animals and trees taken from the world. A full drive reaches the clifftop, the rock in the river is the safe way.'],
        'world-comet:0': ['1.568.0', '2026-12-27T14:51Z', 'Comet Tail replaces The Pop-Up Book. Ride the ice around a quarter turn.'],
        'world-drydock:0': ['1.568.0', '2026-12-27T14:51Z', 'Pitch left to the wide wharf or carry the water to the narrow pier on the right.'],
        'seaside:4': ['1.565.0', '2026-12-26T13:27Z', 'A new hole, The Quay Lift. Stop the ball on the hanging deck: it takes the ball down and tips it out towards the flag.'],
        'alpine:1': ['1.604.2', '2026-12-30T00:10Z', 'The boulders have moved apart, so the flag shows between them from the tee. The bank up to the green is natural ground.'],
        'emberwood:2': ['1.564.0', '2026-12-26T12:51Z', 'The bank in front of the green has a nose and a gully in it instead of a straight ramp.'],
        'chain:0': ['1.562.1', '2026-12-26T12:30Z', 'a longer run and a quicker book: a firm putt can cross the bridge and go in'],
        'clockwork:1': ['1.562.1', '2026-12-26T12:30Z', 'a smaller landing past the beam, so the first putt has to be just hard enough'],
        'tidewater:3': ['1.562.1', '2026-12-26T12:30Z', 'the middle of the table turns now, with the pin at its axle'],
        'cinder:2': ['1.562.1', '2026-12-26T12:30Z', 'a round planet with the pin at the pole and normal gravity: miss and you roll off'],
        'seaside:1': ['1.562.1', '2026-12-26T12:30Z', 'the whale stays up, and you roll the ball up over her back to the pin'],
        'tidewater:5': ['1.562.1', '2026-12-26T12:30Z', 'putter only: down a slipway, and the ball skips over the water like a flat stone'],
        'parlour:4': ['1.561.3', '2026-12-26T12:05Z', 'real pinball: tap the screen to fire the flippers, on a table that runs down to them'],
        'halfmoon:3': ['1.561.0', '2026-12-26T06:12Z', 'Now The Mole Hole: drop your ball down a molehill and it comes up where the mole is looking out. Wait until he is by the flag.'],
        'tidewater:1': ['1.561.0', '2026-12-26T06:12Z', 'Now Catch the Wave: the sand stops any putt, and the next wave carries your ball up the beach. Get it in line with the flag and wait.'],
        'hoodoo:2': ['1.560.2', '2026-12-26T06:06Z', 'Now one shot from a high tee down to a thin shelf that tips away, with nothing behind it, so you see from the tee why the ball has to stop dead.'],
        'halfmoon:5': ['1.560.0', '2026-12-26T02:50Z', 'Starts with the strong putter, like every mini golf hole now.'],
        'parlour:1': ['1.560.0', '2026-12-26T02:50Z', 'The table you gave an 8 is back: up into the slingshot, and it fires you round the wall to the pin.'],
        'quarry:1': ['1.560.0', '2026-12-26T02:50Z', 'Mini golf has one putter now, as strong as the mallet. Gentle at the start of the pull, steep at the end.'],
        'emberwood:5': ['1.559.0', '2026-12-26T02:59Z', 'Church pews on the climb: six strips of sand with grass banks between. Go up the narrow side, the wide side past the oak, or fly them all.'],
        'whinstone:2': ['1.604.2', '2026-12-30T00:10Z', 'The sandhill in the middle is a little lower and the tee higher, so you see the flag over it.'],
        'whinstone:0': ['1.609.0', '2026-12-30T03:40Z', 'A ring of standing stones with a rift in its floor: a drive into it falls out of the sky by the green. The hole is about 70 m longer.'],
        'hakone:4': ['1.607.0', '2026-12-30T01:30Z', 'A great drum stands where the drive lands. Hit its skin and it throws the ball round the corner, over the brook.'],
        'lyngvik:0': ['1.637.0', '2026-12-30T23:00Z', 'The tee is further back and higher. A giant Dala horse takes a drive that comes down by it through the third, over the pond and back to its own fairway. The three pot bunkers lie where a drive now finishes.'],
        'lyngvik:2': ['1.633.0', '2026-12-30T19:51Z', 'A flock of wild geese stands on the fairway: drive to them and the white one, with a boy on its back, carries your ball round the windmill and drops it over the stream. The tee is about 100 m further back.'],
        'lyngvik:4': ['1.601.0', '2026-12-29T22:00Z', 'A windmill stands where the drive flies past, and its sails stop a ball. Time the shot between them, or go round.'],
        'lyngvik:5': ['1.554.0', '2026-12-25T23:53Z', 'Two bunkers staggered where the drive finishes, and a tee up on a dune.'],
        'hakone:1': ['1.605.0', '2026-12-30T01:10Z', 'A geyser on the island in the lake. Land in its basin, and the next eruption throws the ball over the water. The green is further away.'],
        'blossom:1': ['1.553.0', '2026-12-25T23:30Z', 'The banks between the shelves are rice terraces now: narrow curving steps behind real stone walls. Fly them, or a low ball comes back off.'],
        'world-road:0': ['1.604.0', '2026-12-29T22:40Z', 'A new hole: a yellow brick road winds through standing poppies to the gate of the green city. The ground is the game\'s own.'],
        'world-zip:0': ['1.611.0', '2026-12-30T04:05Z', 'Zip It is now The Whale Road: three islands in an evening sea, with whales swimming through the air round the last flag.'],
        'halfmoon:2': ['1.552.0', '2026-12-25T23:22Z', 'Now The Raft: a floating raft that rocks when your ball rolls on, with the cup on it.'],
        'halfmoon:1': ['1.552.0', '2026-12-25T23:22Z', 'Now The Ferry: roll on to a boat, and it carries your ball over the lake to the green.'],
        'world-turtle:0': ['1.551.0', '2026-12-25T20:34Z', 'The flyover starts out in space with the whole turtle in view, and the tee is a hill further back, over a river.'],
        'world-pins:0': ['1.550.0', '2026-12-25T20:10Z', 'A new hole: a giant hand pressed up through the pins. Roll between the fingers into the palm.'],
        'parlour:3': ['1.547.0', '2026-12-25T14:45Z', 'The magnet lets go nearer the pin, so an ace is twice as easy to find.'],
        'parlour:0': ['1.556.0', '2026-12-26T02:40Z', 'A new hole, Eight Ball: a pool table with a rack to break. The pin is in the corner pocket, behind the eight.'],
        'curio:1': ['1.547.0', '2026-12-25T14:45Z', 'A new hole: every bar is sprung and plays a note, so the ball hops up the scale to the pin.'],
        'curio:3': ['1.547.0', '2026-12-25T14:45Z', 'Same hole in a new room: silver arches and a rainbow window.'],
        'curio:4': ['1.547.0', '2026-12-25T14:45Z', 'A new hole: two lily pads turn against each other and swing the ball in an S to the pin.'],
        'apogee:0': ['1.547.0', '2026-12-25T14:45Z', 'A cratered asteroid with small stones in orbit round it.'],
        'world-fjord:0': ['1.547.0', '2026-12-25T14:45Z', 'The ice meets the greens smoothly, and the kerbs are curves.'],
        'orbital:0': ['1.546.0', '2026-12-25T14:16Z', 'A calm camera, and the ball rolls longer up the wall.'],
        'orbital:1': ['1.546.0', '2026-12-25T14:16Z', 'A hump you roll over, instead of a block. The camera glides along and never cuts or zooms in.'],
        'orbital:3': ['1.546.0', '2026-12-25T14:16Z', 'A new hole, The Helix: a ramp winds up round a mast to the pin. Time the door.'],
        'apogee:3': ['1.546.0', '2026-12-25T14:16Z', 'Aim straight at the flag. A firm putt takes both steps in one leap.'],
        'apogee:5': ['1.546.0', '2026-12-25T14:16Z', 'No jump, and no rail by the black hole. It bends the putt round the crescent to the pin.'],
        'world-railway:0': ['1.546.0', '2026-12-25T14:16Z', 'The bumpers by the flag are gone. Only the two trains are in the way.'],
        'seaside:0': ['1.540.0', '2026-12-25T03:53Z', 'A new layout: one big round corner to ride. The box in the middle is gone.'],
        'works:4': ['1.537.1', '2026-12-25T03:03Z', 'The Dry Dock, was Turnstile. Water all round the green, and a bell that lets it out.'],
        'world-fire:0': ['1.537.0', '2026-12-25T02:55Z', 'Four grass islands in the dark river now, so you can see where to go.'],
        'cinder:5': ['1.536.0', '2026-12-25T02:20Z', 'The floor falls away into the black hole, so a ball that gets near is pulled in.'],
        'cinder:1': ['1.543.0', '2026-12-25T06:02Z', 'Same hole. The light comes from behind you now, so the volcano is green instead of black.'],
        'tidewater:2': ['1.536.0', '2026-12-25T02:20Z', 'The slot is a round window now.'],
        'icehouse:5': ['1.535.0', '2026-12-25T02:05Z', 'Same hole. The kerbs that poked through the ice ramp and hung in the air are put right.'],
        'cinder:4': ['1.535.0', '2026-12-25T01:53Z', 'Slabs of stone rise out of the lava one after the other. Time it and it is a straight putt, or walk round.'],
        'icehouse:3': ['1.535.0', '2026-12-25T01:53Z', 'The white block is gone. A mound of snow stands on the straight line.'],
        'icehouse:2': ['1.535.0', '2026-12-25T01:53Z', 'The white block is gone from the ice, and the pin has moved a little.'],
        'icehouse:0': ['1.558.0', '2026-12-26T02:45Z', 'A new hole, The Bob Run: ride the banked bends of ice down to the pin. Too hard and you go over the top.'],
        'tyreso:0': ['1.534.0', '2026-12-25T02:11Z', 'The tee lies along the iron fence, where the club had it.'],
        'tyreso:1': ['1.534.0', '2026-12-25T02:11Z', 'A brook runs along the wood on the left. The green has its real shape.'],
        'tyreso:2': ['1.534.0', '2026-12-25T02:11Z', 'Dense forest behind the green, and cars on the road to the left.'],
        'tyreso:3': ['1.534.0', '2026-12-25T02:11Z', 'The green stands up on its hill, with its real shape and banks.'],
        'tyreso:5': ['1.534.0', '2026-12-25T02:11Z', 'The rocky knoll in front of the tee has its real height, with pines close on the right.'],
        'tyreso:6': ['1.534.0', '2026-12-25T02:11Z', 'The kiosk stands by the bridge behind the tee. The green has its real shape.'],
        'apogee:1': ['1.532.0', '2026-12-24T23:57Z', 'A slide that snakes, with a rail only on the outside of each bend. Too hard goes over the open side.'],
        'hakone:0': ['1.517.0', '2026-12-23T22:29Z', 'A bigger green split by a ridge like the valley is by the peak, with the pin on the left half. The green has a hollow on the right as well.'],
        'hakone:2': ['1.623.0', '2026-12-30T13:43Z', 'A dragon lies in a pool in the gorge. Drop your drive in there and it flies your ball round the crag and up to the green. It is a long par 4 now, with a real red bridge.'],
        'hakone:3': ['1.642.0', '2026-12-31T00:30Z', 'The mountain train is gone, since you said it does not fit. The tee stays up on a bank, further back, and there is a new bunker short of the green.'],
        'hakone:5': ['1.515.0', '2026-12-23T19:34Z', 'A wider ring of mounds and a bigger, domed green with the pin on top.'],
        'blossom:0': ['1.615.0', '2026-12-30T06:20Z', 'A giant water wheel. Drive into the mill pond and the stream carries your ball to the wheel, up over the top and down a wooden chute. The green is about 125 m further away.'],
        'blossom:2': ['1.517.0', '2026-12-23T22:29Z', 'A bigger green out in the lake, with a ridge on the shore side that the safe pitch has to cross. The green has a mound at the front left as well.'],
        'blossom:3': ['1.588.0', '2026-12-29T03:34Z', 'The green on the table is bigger, with two raised corners and a low valley between them. The pin is on the far corner.'],
        'blossom:4': ['1.638.0', '2026-12-30T22:40Z', 'A giant frog sits in the first lake: drive to it and it catches your ball with its tongue, leaps to the second lake and spits it on. The tee is higher, so you see the lakes, and the hole is longer. Since v1.638.0 the frog leaves a longer shot.'],
        'blossom:5': ['1.634.0', '2026-12-30T20:28Z', 'A giant mole in a miner\'s helmet stands in its hill where the drive lands: it takes your ball along under the sand and throws it up on the far side. The tee is on a bank and the hole about 160 m longer.'],
        'emberwood:0': ['1.585.0', '2026-12-29T01:53Z', 'The green leans away from a bank now: land on it from the narrow side and the ball rolls round behind the bunker to the pin. You see the flag from the tee.'],
        'emberwood:1': ['1.608.0', '2026-12-30T01:50Z', 'A giant hollow tree has fallen across the landing. Run your drive in under the roots and it shoots out over the burn. The green is further away.'],
        'emberwood:3': ['1.517.0', '2026-12-23T22:29Z', 'A bigger pond in the second corner, a knoll at each crossing, and the pin tucked behind the sand on a ridged green. The green has a hollow on the left as well.'],
        'emberwood:4': ['1.542.0', '2026-12-25T06:16Z', 'Three staggered bunkers across the landing: stop short, find a gap or carry them.'],
        'alpine:0': ['1.511.0', '2026-12-23T19:12Z', 'The pin is on a small plateau: short of it runs back towards a stream that now bends round the green.'],
        'alpine:2': ['1.604.2', '2026-12-30T00:10Z', 'A glacier comes down beside the hole. Land on its ice and the ball slides on down the valley. The towers of ice stand clear of the flag now.'],
        'alpine:4': ['1.610.0', '2026-12-30T04:50Z', 'A steep snowfield beside the fairway. Land a ball on it and it breaks loose, and the avalanche carries the ball down the hole. The green is about 100 m further away.'],
        'alpine:5': ['1.517.0', '2026-12-23T22:29Z', 'The stream slants across the landing, and the green bends round a bunker with the pin behind the sand. The green has a dip at the front right as well.'],
        'keys:1': ['1.517.0', '2026-12-23T22:29Z', 'A dip across the middle of a longer green, and a dune across the low road. The green has a hollow at the front as well.'],
        'keys:2': ['1.594.0', '2026-12-29T16:06Z', 'An old ship lies broken in two in the lagoon, and the flag is through the break. The hole is a long par 3 now.'],
        'keys:3': ['1.517.0', '2026-12-23T22:29Z', 'A bank round the back of a bigger green, and a dune where the drive finishes. The green has a mound at the front as well.'],
        'keys:4': ['1.542.0', '2026-12-25T06:16Z', 'A bigger green with a hollow at the front left, and a grove of palms on the straight line in.'],
        'keys:5': ['1.620.0', '2026-12-30T11:41Z', 'A big surf wave rolls up the bay every few seconds. A drive into the bay floats until the next one, rides it and is thrown out on the beach below the green. The dry way is the long arm on the right. The hole is about 160 m longer.'],
        'redstone:0': ['1.517.0', '2026-12-23T22:29Z', 'A dry wash runs across the green on the slant, with the pin behind it. The green has a mound at the back as well.'],
        'redstone:1': ['1.592.0', '2026-12-29T14:52Z', 'A huge red rock arch stands over the fairway now, and the tee is further back. Drive through it.'],
        'redstone:2': ['1.517.0', '2026-12-23T22:29Z', 'Two knobs on the green, with the pin in the gap between them. The green has a low ridge along the back as well.'],
        'redstone:3': ['1.537.0', '2026-12-25T02:33Z', 'The tops of the mesas roll now, with a ridge down the first and a knob short of the green.'],
        'redstone:4': ['1.517.0', '2026-12-23T22:29Z', 'A ridge up the middle of the green, with the pin on the left of it. The green has a hollow on the right as well.'],
        'redstone:5': ['1.509.0', '2026-12-23T18:54Z', 'The pin is on a small top tier at the back right, with a hollow at the front left.'],
        'dunmore:0': ['1.591.2', '2026-12-29T14:28Z', 'A stone railway viaduct crosses the hole now, with a steam train on it. Drive through an arch, from a tee further back.'],
        'dunmore:1': ['1.537.0', '2026-12-25T02:33Z', 'The green is about twice as big, with water all along behind it.'],
        'dunmore:2': ['1.537.0', '2026-12-25T02:33Z', 'The green is about twice as big.'],
        'dunmore:4': ['1.638.0', '2026-12-30T22:40Z', 'A stone giant in a kilt plays this hole too: roll your drive to his feet and he hits it on over the stream. The tee is higher, so you see the whole hole, and it is longer. Since v1.638.0 a bunker lies short of the green, where a long second runs in.'],
        'dunmore:5': ['1.625.0', '2026-12-30T15:20Z', 'An old castle stood across the gorge, and its trebuchet still works: drive into the yard and it hurls your ball over. Longer, with a new green.'],
        'whinstone:1': ['1.628.0', '2026-12-30T17:10Z', 'A whirlwind goes to and fro over a bed of sand past the stream: drive into the sand and it picks your ball up and throws it on over the dunes. Much longer, with two new bunkers short of the green.'],
        'whinstone:3': ['1.507.0', '2026-12-23T18:44Z', 'A bigger green shaped like a turtle shell: a miss runs off it, towards the stream too.'],
        'whinstone:4': ['1.523.0', '2026-12-24T03:19Z', 'Both islands slope down to the water in grass, where they had a bare step round them. Two knobs on the island green, with the pin in the gap between them. The green has a third knob at the front right as well.'],
        'whinstone:5': ['1.507.0', '2026-12-23T18:44Z', 'A two-tier green: the pin is up on the far tier with the water behind.'],
        'quarry:5': ['1.476.0', '2026-12-22T19:41Z', 'Arrows show the way to a hole-in-one: up the ramp at a slant and round the curved rail.'],
        'works:2': ['1.540.0', '2026-12-25T03:53Z', 'The two stubs by the door are gone, so the way into the clock is open.'],
        'world-custard:0': ['1.475.0', '2026-12-22T19:06Z', 'You start with the chipper. The islands are dished so they hold a chip, with a bigger one round the flag.'],
        'clockwork:5': ['1.540.0', '2026-12-25T03:53Z', 'The post by the pin is gone, and the angled board is a round corner.'],
        'world-moor:0': ['1.474.0', '2026-12-22T18:38Z', 'The see-through hill outlines over the fairway are gone. The layout is the same.'],
        'world-carnival:0': ['1.474.0', '2026-12-22T18:38Z', 'Now it reads in order: round the loop, off the angled board, up to the flag. The hidden slope in the ice is gone.'],
        'clockwork:0': ['1.540.0', '2026-12-25T03:53Z', 'Round corners instead of angled boards.'],
        'world-savanna:0': ['1.474.0', '2026-12-22T18:38Z', 'It is about twice as long. The rain has filled the whole hollow with brown water, and the edge follows the land.'],
        'world-nave:0': ['1.473.0', '2026-12-22T18:17Z', 'The camera looks down the hole from the tee, and the kelp in front of it is cleared.'],
        'world-abyss:0': ['1.473.0', '2026-12-22T18:17Z', 'It stands on the seabed now, so it no longer slides over the world as the camera moves.'],
        'halfmoon:4': ['1.556.0', '2026-12-26T02:40Z', 'A new hole, The Bowling Green: heavy bowls round the pin to knock out of the way. Hit the white one hard and follow it in.'],
        'works:0': ['1.558.0', '2026-12-26T02:45Z', 'A new hole, Knock It Through: two brick walls you can smash. Hit it hard, or open a gap first.'],
        'works:1': ['1.374.0', '2026-12-08T16:12Z', 'Flat, less fog, and the pin straight through the door past the sails.'],
        'works:3': ['1.385.0', '2026-12-08T21:20Z', 'No back board: the ace needs a judged weight.'],
        'works:5': ['1.376.1', '2026-12-08T18:12Z', 'One path, the jump: short is water, long is sand.'],
        'clockwork:3': ['1.558.0', '2026-12-26T02:45Z', 'A new hole, Round the Clock: the cup moves on every tick. Aim where it will be, or stop on a brass ring and wait.'],
        'clockwork:4': ['1.472.0', '2026-12-22T15:24Z', 'The camera: the cup is in view from the tee, and the seat stays by the ball on the wall and ceiling.'],
        'parkland:4': ['1.585.0', '2026-12-29T01:53Z', 'The green is two plateaus with a deep trench between them, and the pin is on the far one.'],
        'parkland:5': ['1.578.0', '2026-12-28T04:14Z', 'One big lake with an island of fairway in it: drive on to the island, or stay dry and be left with a long second.'],
        'dunmore:3': ['1.614.0', '2026-12-30T05:20Z', 'Now called The Loch: a much longer shot over water with a monster in it. Its humps rise and sink. Land on one while it is up and it throws your ball on to the green.'],
        'quarry:0': ['1.392.0', '2026-12-09T03:22Z', 'Starts with the mallet.'],
        'quarry:3': ['1.392.0', '2026-12-09T03:22Z', 'The putter comes to hand on the top.'],
        'world-globe:0': ['1.368.0', '2026-12-08T12:56Z', 'A frozen pond, an open rim, and nothing clipping through.'],
        'world-orrery:0': ['1.369.0', '2026-12-08T13:36Z', 'On a library reading table, with a row of books to thread.'],
        'world-stairs:0': ['1.375.0', '2026-12-08T17:29Z', 'Two doors that are two different holes.'],
        'world-forge:0': ['1.378.0', '2026-12-08T19:18Z', 'A full-width ramp for the jump, after the hammer.'],
        'world-gasgiant:0': ['1.379.0', '2026-12-08T19:34Z', 'Longer hops, bigger mats, and the cup on a little rise.'],
        'world-pyramid:0': ['1.383.0', '2026-12-08T20:33Z', 'The flag is at the back of the cap with nothing behind it.'],
        'world-ironriver:0': ['1.385.1', '2026-12-08T21:46Z', 'The glass by the cup is solid now.'],
        'world-maelstrom:0': ['1.473.0', '2026-12-22T18:17Z', 'The deck stands in the whirlpool now, so it no longer slides as the camera moves. The rail behind the flag is open.'],
        'world-glowwood:0': ['1.351.0', '2026-12-07T03:27Z', 'Rebuilt, up the Mother-Tree’s roots, and no painted fairway.'],
        'world-threebody:0': ['1.388.0', '2026-12-08T23:02Z', 'The well flares and swells as it swallows the ball.'],
        'world-rapids:0': ['1.389.0', '2026-12-08T23:02Z', 'One clear putt across the river to a bigger pool.'],
        'world-treecity:0': ['1.356.0', '2026-12-07T12:58Z', 'All fairway, without the painted band.']
    };
    function older(a, b) {
        var x = String(a).split('.'), y = String(b).split('.');
        for (var i = 0; i < 3; i++) if ((+x[i] || 0) !== (+y[i] || 0)) return (+x[i] || 0) < (+y[i] || 0);
        return false;
    }
    function reworkOf(key) {
        var r = key.indexOf('released:') === 0 && REWORKED[key.slice(9)];
        return r ? { v: r[0], at: r[1], why: r[2] } : null;
    }
    // Notes carry the build they were given on (`v`) since v1.472.0; before that only when.
    function stale(key, n) {
        var r = reworkOf(key);
        if (!r || !n) return false;
        if (n.v) return older(n.v, r.v);
        return !older(r.v, '1.472.0') || Date.parse(n.at) < Date.parse(r.at);
    }
    function staleAt(key, all) { var n = (all || notes())[key]; return stale(key, n) ? n : null; }
    // Reworked holes with no score since, in the catalogue's order.
    function toReview(all) {
        all = all || notes();
        return catalogue().filter(function (e) { return reworkOf(e.key) && !noteAt(e.key, all); });
    }

    // Ask after every released hole too, not only the forge's (off until switched on).
    // On unless switched off: in dev mode the point is to rate as you play (v1.351.0).
    function rateAll() { return load(RATE_ALL_KEY, true) !== false; }
    function setRateAll(on) { store(RATE_ALL_KEY, !!on); }
    function released(all) {
        all = all || notes();
        return Object.keys(all).filter(function (k) { return k.indexOf('released:') === 0; });
    }

    // The first map of the batch with no verdict yet, or -1.
    function nextUnrated(all) {
        all = all || notes();
        var L = maps();
        for (var i = 0; i < L.length; i++) if (!noteFor(L[i].id, all)) return i;
        return -1;
    }

    /* The form's choices, one place for game.js and the export alike. Each
       issue names what it would move (FORGE-BATCHES.md's table reads the
       pasted names back).

       Six since v1.277.0 (the owner: "reduce the amount or group the pre
       filled text pills", and "simplify future feedback form"). There were
       nineteen, grown a batch at a time as each copy wrote a note no chip
       said; a form that long was the batch nobody rated, two copies running.
       Too easy and too hard went to the Difficulty row, which says them
       already; how it looks — the paint, the water, the spot — to the Looks
       row and the note; and the rest are grouped by what they ask for:
       `dull` is the old dull, straight and flat (nothing to decide), `bug`
       the old clip, fell and stuck (the ball did something it should not).
       Old notes keep their old names, and the table still reads them. */
    var ISSUES = [
        ['short', 'Too short'],
        ['long', 'Too long'],
        ['dull', 'Dull / straight'],
        ['layout', 'Tee or cup spot'],
        ['bug', 'Ball bug'],
        ['camera', 'Camera']
    ];
    // Difficulty in words, kept on the old 1–5 scale (1 too easy, 3 right, 5 too hard).
    var DIFFICULTY = [['1', 'Too easy'], ['3', 'Right'], ['5', 'Too hard']];
    var VERDICTS = [['keep', 'Keep'], ['fix', 'Keep if fixed'], ['drop', 'Drop']];
    /* A released hole's simple score, 1 to 10 (v1.351.0). The verdict is
       read off it so the Played maps list keeps its coloured dot. */
    var SCORES = [];
    for (var sc = 1; sc <= 10; sc++) SCORES.push([String(sc), String(sc)]);
    function verdictOfScore(n) { return n >= 7 ? 'keep' : n >= 4 ? 'fix' : 'drop'; }

    /* ── play stats (the owner: "keep track of play stats") ──────────

       Every hole finished on this device, forge map or released, under the
       same key its verdict is kept under: how often, how it went, when. The
       save (scoring.js) already counts plays and a best for released holes,
       so a hole played before this log existed still shows; the log adds
       the forge's maps, gave-ups, an average and the last few cards. */
    var LOG_KEY = 'loftLinks.playLog';
    var KEEP = 12;
    function playLog() { return load(LOG_KEY, {}) || {}; }
    function logPlay(key, strokes, par, pickedUp, meta) {
        if (!key) return null;
        var all = playLog(), r = all[key] || { plays: 0, holed: 0, gaveUp: 0, total: 0, best: null, last: [] };
        r.plays++;
        if (pickedUp) r.gaveUp++;
        else {
            r.holed++; r.total += strokes;
            if (r.best === null || strokes < r.best) r.best = strokes;
        }
        r.last = (r.last || []).concat([pickedUp ? 'x' : strokes]).slice(-KEEP);
        r.par = par; r.at = new Date().toISOString();
        if (meta) { r.title = meta.title; r.where = meta.where; }
        all[key] = r;
        store(LOG_KEY, all);
        return r;
    }
    function clearLog() { store(LOG_KEY, {}); }
    // The log's record for a key, folded with what the save knows about a released hole.
    function stats(key, save, log) {
        var r = (log || playLog())[key] || null, out = r ? {
            plays: r.plays, holed: r.holed, gaveUp: r.gaveUp, best: r.best, last: r.last || [], at: r.at || null,
            avg: r.holed ? r.total / r.holed : null, par: r.par
        } : { plays: 0, holed: 0, gaveUp: 0, best: null, last: [], at: null, avg: null };
        if (key.indexOf('released:') === 0 && save && save.holes) {
            var h = save.holes[key.slice(9)];
            if (h) {
                if ((h.plays || 0) > out.plays) out.plays = h.plays;
                if (typeof h.best === 'number' && (out.best === null || h.best < out.best)) out.best = h.best;
                out.stars = h.stars || 0;
            }
        }
        return out;
    }
    function statText(s, par) {
        if (!s || !s.plays) return '';
        par = par || s.par;
        var bits = ['played ' + s.plays];
        if (s.best !== null) bits.push('best ' + s.best + (par ? ' (' + (s.best - par === 0 ? 'E' : (s.best > par ? '+' : '') + (s.best - par)) + ')' : ''));
        if (s.avg !== null) bits.push('avg ' + (Math.round(s.avg * 10) / 10));
        if (s.gaveUp) bits.push('gave up ' + s.gaveUp);
        if (s.last && s.last.length > 1) bits.push('cards ' + s.last.join(','));
        return bits.join(' · ');
    }

    /* ── every map there is, for the dev panel's list ───────────────────

       The forge's batch, the World Tour's holes and every course hole, each
       with the key its notes and stats live under, where to play it and the
       hole itself for the plan. Endless is not here: it is made up as it is
       played, so there is no map to come back to. */
    var CAT = null;
    function catalogue() {
        if (CAT) return CAT;
        var out = [];
        maps().forEach(function (w, i) {
            out.push({ key: keyOf(w.id), kind: 'forge', group: 'New maps', label: w.title, where: w.id + ' \u00B7 ' + w.map.world,
                par: w.map.par, play: ['forge', i], hole: w.hole, theme: w.theme, forge: w, ref: w.id });
        });
        ((PW && PW.WORLDS) || []).forEach(function (w) {
            out.push({ key: 'released:world-' + w.id + ':0', kind: 'tour', group: 'Multiverse', label: w.title,
                where: w.world, par: w.hole.par, play: ['world-' + w.id, 0], hole: w.hole, theme: w.theme,
                ref: 'world-' + w.id + ':0' });
        });
        (G3.COURSES || []).forEach(function (c) {
            // A catalogue row can outlive a club download. Resolve the hole
            // on demand so the same row can draw its plan after loadClub.
            G3.courseCard(c).forEach(function (h, i) {
                out.push({ key: 'released:' + c.id + ':' + i, kind: 'course', group: c.name, label: h.name || ('Hole ' + (i + 1)),
                    where: c.name + ' · hole ' + (i + 1), par: h.par, play: [c.id, i], course: c,
                    get hole() { return G3.clubReady(c) ? c.holes[i] : null; },
                    get theme() { return (this.hole && this.hole.theme) || G3.themeOf(c, i); },
                    ref: c.id + ':' + i });
            });
        });
        CAT = out;
        return out;
    }
    function entry(key) {
        var L = catalogue();
        for (var i = 0; i < L.length; i++) if (L[i].key === key) return L[i];
        return null;
    }

    /* ── sent (the owner: "mark feedback as sent, automatic when you copy
       it") ── a note copied out carries `sent`; saving it again (a re-rate)
       writes a fresh note without one, so it is new again. The copy is of
       the new notes only, unless asked for all of them. */
    function unsent(all) {
        all = all || notes();
        return Object.keys(all).filter(function (k) { return !all[k].sent; });
    }
    function markSent(keys) {
        var all = notes(), at = new Date().toISOString();
        (keys || []).forEach(function (k) { if (all[k]) all[k].sent = at; });
        store(NOTES_KEY, all);
    }

    function line(n) {
        if (typeof n.score === 'number') {
            return 'score ' + n.score + '/10' +
                (n.strokes ? ' · ' + (/^gave/.test(n.strokes) ? n.strokes : 'took ' + n.strokes) : '') +
                (n.note ? ' · comment: ' + n.note.replace(/\s+/g, ' ') : '');
        }
        return n.verdict + ' · fun ' + n.fun + '/5 · difficulty ' + n.difficulty + ' · look ' + n.look + '/5' +
            (n.strokes ? ' · ' + (/^gave/.test(n.strokes) ? n.strokes : 'took ' + n.strokes) : '') +
            (n.issues && n.issues.length ? ' · issues ' + n.issues.join(',') : '') +
            (n.note ? ' · note: ' + n.note.replace(/\s+/g, ' ') : '');
    }

    /* The paste for Claude: only what Claude cannot read in the repo. The
       recipe and each map's `gen` are in forge-maps.js, and
       tools/feedback.mjs, which files the paste, looks them up. `opts.all`
       repeats notes already sent; without it only the new ones go. Returns
       the text and the keys it carried, to mark sent. */
    function exportFor(opts) {
        var everything = !!(opts && opts.all), save = opts && opts.save;
        var all = notes(), L = maps(), lines = [], keys = [], log = playLog(), unrated = 0, forged = [];
        function want(k) { return all[k] && (everything || !all[k].sent); }
        function stat(k, par) { var t = statText(stats(k, save, log), par); return t ? ' · ' + t : ''; }
        L.forEach(function (w) {
            var k = keyOf(w.id), m = w.map;
            if (!all[k]) unrated++;
            if (!want(k)) return;
            keys.push(k);
            forged.push(w.id + (k.indexOf('forge:') === 0 ? ' [' + k + ']' : '') + ' · ' + w.title + ' · ' + m.world + ' · par ' + m.par +
                ' · ' + line(all[k]) + stat(k, m.par));
        });
        if (forged.length) {
            lines.push('NEW MAPS · batch ' + DATA.batch + (unrated ? ' · ' + unrated + ' not rated yet' : ''));
            lines = lines.concat(forged);
        }
        /* Released holes, lowest score first: the order to rework them in
           (the owner: "improve and rework the lowest scoring maps in order").
           Older notes from the fuller form, with no score, go last. */
        var rel = released(all).filter(want).sort(function (a, b) {
            var x = all[a].score, y = all[b].score;
            x = typeof x === 'number' ? x : 99; y = typeof y === 'number' ? y : 99;
            return x - y || a.localeCompare(b);
        });
        if (rel.length) {
            lines.push('RELEASED MAPS · lowest score first');
            rel.forEach(function (k) {
                var n = all[k];
                keys.push(k);
                lines.push(k.slice(9) + ' · ' + (n.title || '?') + ' · ' + (n.where || '?') + ' · par ' + (n.par || '?') + ' · ' + line(n) + stat(k, n.par) +
                    (stale(k, n) ? ' · rated before the rework in v' + reworkOf(k).v : n.v ? ' · on v' + n.v : ''));
            });
        }
        // Earlier batches' notes still in the browser, so nothing is lost.
        var mine = {};
        L.forEach(function (w) { mine[keyOf(w.id)] = true; });
        Object.keys(all).forEach(function (k) {
            if (mine[k] || k.indexOf('released:') === 0 || !want(k)) return;
            var n = all[k];
            keys.push(k);
            lines.push('(older) ' + k + ' · ' + n.verdict + ' · fun ' + n.fun + ' · difficulty ' + n.difficulty + ' · look ' + n.look +
                (n.issues && n.issues.length ? ' · issues ' + n.issues.join(',') : '') + (n.note ? ' · note: ' + n.note : ''));
        });
        // The first lines are for Claude, so the paste is the whole prompt.
        var sentBefore = Object.keys(all).filter(function (k) { return all[k].sent; }).length;
        lines.unshift('FORGE FEEDBACK · Rift Golf · build v' + (G3.VERSION || '?') + ' · ' +
            (everything ? 'everything' : keys.length + ' new' + (sentBefore ? ' (' + sentBefore + ' sent before)' : '')),
            'Claude: in neskil/neskil.github.io, file this with golf3d/tools/feedback.mjs, then follow golf3d/FORGE-FEEDBACK.md: worst first, keep what the comments like, ship to master.');
        return { text: lines.join('\n'), keys: keys };
    }
    function exportText(opts) { return exportFor(opts).text; }

    G3.forge = {
        DATA: DATA, ISSUES: ISSUES, VERDICTS: VERDICTS, DIFFICULTY: DIFFICULTY, SCORES: SCORES, verdictOfScore: verdictOfScore,
        maps: maps, byId: byId, holeOf: holeOf, outGrid: outGrid, wetGrid: wetGrid,
        dev: dev,
        notes: notes, noteFor: noteFor, note: note, clear: clear, nextUnrated: nextUnrated,
        keyOf: keyOf, keyFor: keyFor, releasedKey: releasedKey, noteAt: noteAt, noteKey: noteKey,
        REWORKED: REWORKED, reworkOf: reworkOf, staleAt: staleAt, toReview: toReview,
        rateAll: rateAll, setRateAll: setRateAll, released: released,
        exportText: exportText, exportFor: exportFor, unsent: unsent, markSent: markSent,
        playLog: playLog, logPlay: logPlay, clearLog: clearLog, stats: stats, statText: statText,
        catalogue: catalogue, entry: entry,
        course: function () { var L = maps(); return L.length ? course(L, 'forge', 'New maps · batch ' + DATA.batch) : null; }
    };

    var plain = G3.courseById;
    G3.courseById = function (id) {
        id = String(id);
        if (id === 'forge') return G3.FORGE_COURSE || (G3.FORGE_COURSE = G3.forge.course());
        if (id.indexOf('forge-') === 0 && byId(id.slice(6))) {
            var w = byId(id.slice(6)), c = course([w], id, w.title);
            c.single = true;
            return c;
        }
        return plain(id);
    };
})(window.G3);
