/* The hidden balls: one lost orange ball on every made-up course, somewhere
   off the line where only a look round finds it. Tap it and it is yours.

   Each is a hole's name and the spot on its drawn ground. The name is the
   guard: a hole rebuilt under a new one takes its ball away until a new spot
   is written here. One already found stays found.
   Spots were picked by turning the game's own camera round the ball on the
   tee, 24 ways: not in the first view, and in plain sight in two or three of
   the others.

   Real courses have none; they are places. No DOM and no three.js. */
(function (G3) {
    'use strict';

    // Course: hole, x, y, z.
    var SPOTS = {
        seaside: ["The Whale", 9.34, -0.55, 3.77],
        halfmoon: ["The Ferry", 4.44, -0.7, -0.27],
        quarry: ["The Ledge", 9.68, -1, 2.17],
        tidewater: ["Catch the Wave", 1.18, -0.05, -3.71],
        works: ["The Mill", 3.93, -2.58, -1.67],
        parlour: ["The Slingshots", -0.5, -2.2, 1.78],
        clockwork: ["The Balance Beam", 8.54, -0.8, 4.54],
        icehouse: ["The Turntable", -2.08, -1.5, -1.8],
        cinder: ["Cooling Lake", 4.66, -0.16, 9.47],
        apogee: ["Orbit", 15.51, 0.45, 2.56],
        orbital: ["The Helix", 2.2, -2.6, -3.09],
        rift: ["The Pendulum", 2.1, 0, 1.5],
        curio: ["Lighthouse", 3.32, -1.56, 0.86],
        chain: ["Music Box", 6.01, -3.11, -0.31],
        parkland: ["Long Meadow", 13.9, 3.29, 0.28],
        whinstone: ["Burnside", 26.91, 0.1, -9.94],
        dunmore: ["Gorse Corner", 9.64, 2.11, -2.15],
        redstone: ["Long Way Round", 1.35, 8.1, -3.05],
        hoodoo: ["Behind the Door", 3.34, 1.7, -4.23],
        bellwater: ["Low Tide", 2.96, 1.5, -4.4],
        keys: ["The Shelf", 23.74, -0.28, 21.22],
        alpine: ["High Pasture", -5.15, 0.82, 11.97],
        emberwood: ["The Avenue", 17.16, 2.68, 0.55],
        blossom: ["The Terraces", 10.63, 4.3, -7.25],
        lyngvik: ["Over the Top", 10.92, 0.86, 82.7],
        hakone: ["Caldera Crossing", 5.34, 4.6, 4.1]
    };
    function names(id) {
        var c = G3.courseById(id);
        return c ? G3.courseCard(c).map(function (h) { return h.name; }) : [];
    }
    function owns(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    // The hole a course's ball is on, or -1.
    function where(id) { return owns(SPOTS, id) ? names(id).indexOf(SPOTS[id][0]) : -1; }
    // The ball on this hole of course `id`, or null.
    function on(id, hole) {
        var s = owns(SPOTS, id) ? SPOTS[id] : null;
        return s && hole && s[0] === hole.name ? { id: id, x: s[1], y: s[2], z: s[3], r: G3.longHole(hole) ? 0.22 : 0.17 } : null;
    }
    function found(save) { return (save && save.found || []).filter(function (id) { return owns(SPOTS, id); }); }
    function has(save, id) { return found(save).indexOf(id) >= 0; }

    G3.finder = { SPOTS: SPOTS, TOTAL: Object.keys(SPOTS).length, where: where, on: on, found: found, has: has };
})(window.G3);
