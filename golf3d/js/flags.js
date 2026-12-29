/* Harder flags: a long or real course again, with every cup cut somewhere
   less friendly on its green. Opens once the course has been finished.

   The round is a course of its own, `hard:<id>` (courseById below), so its best
   score, its best ball and a closed round are its own too. Its holes are
   copies that share everything with the ones at home but the cup, and on
   the made-up long courses the level top the cup stands on, which goes with
   it. Nothing is written by hand: the spot is worked out from the green as it
   is now, so a rebuilt hole has a harder flag the same day.

   Mini golf has none: a mini hole is built round its cup.

   No three.js and no DOM: tests.html reads this. */
(function (G3) {
    'use strict';

    var P = G3.physics, PRE = 'hard:', RIM = 24;
    var FAR = [0.4, 0.5, 0.6, 0.68];     // how far out towards the green's edge, of its half width

    // The level top a made-up green's cup stands on.
    function standsOn(b, cup) {
        return !!(b.ring && b.ring.fill && !b.line && !b.brow && b.ring.R < 2.2 && Math.hypot(b.cx - cup.x, b.cz - cup.z) < 0.5);
    }
    // `hole` with its cup at x, z.
    function move(hole, x, z) {
        var dx = x - hole.cup.x, dz = z - hole.cup.z, n = Object.assign({}, hole), top;
        n.cup = Object.assign({}, hole.cup, { x: x, z: z });
        if (!G3.realHole(hole)) {
            n.pads = hole.pads.map(function (p) {
                if (!p.bumps || !p.bumps.some(function (b) { return standsOn(b, hole.cup); })) return p;
                return Object.assign({}, p, { bumps: p.bumps.map(function (b) {
                    return !standsOn(b, hole.cup) ? b : Object.assign({}, b, {
                        cx: b.cx + dx, cz: b.cz + dz,
                        ring: Object.assign({}, b.ring, { cx: b.ring.cx + dx, cz: b.ring.cz + dz })
                    });
                }) });
            });
        }
        top = P.surfaceTop(n, x + G3.holeR(n) * 1.5, z);
        n.cup.y = top ? top.y : hole.cup.y;
        return n;
    }
    // The ground's rise and fall round a circle, or null where it leaves the green.
    function lie(hole, x, z, r) {
        var lo = Infinity, hi = -Infinity, k, s;
        for (k = 0; k < RIM; k += 2) {
            s = P.surfaceTop(hole, x + Math.cos(k / RIM * 6.2832) * r, z + Math.sin(k / RIM * 6.2832) * r);
            if (!s || !s.pad || s.pad.kind !== 'green') return null;
            lo = Math.min(lo, s.y); hi = Math.max(hi, s.y);
        }
        return hi - lo;
    }
    function gap(p, x, z) {
        return Math.hypot(Math.max(p.x - x, 0, x - p.x - p.w), Math.max(p.z - z, 0, z - p.z - p.d));
    }
    /* The hole with its harder flag, or as it is when its green has no other
       spot level enough. Further from the old cup and nearer sand or water is harder. */
    function harder(hole) {
        var cup = hole.cup, real = G3.realHole(hole), r = real ? 0.24 : 0.85, room = real ? 0.6 : 1.3, green = null, best = null, rough = null, i;
        P.holePadsAt(hole, cup.x, cup.z).forEach(function (p) { if (p.kind === 'green' && P.padContains(p, cup.x, cup.z)) green = p; });
        if (!green) return hole;
        var cx = green.x + green.w / 2, cz = green.z + green.d / 2, size = Math.min(green.w, green.d) / 2;
        var bad = hole.pads.filter(function (p) { return p.kind === 'sand' || p.kind === 'bunker'; }).concat(hole.water || [])
            .filter(function (p) { return gap(p, cx, cz) < size * 3; });
        FAR.forEach(function (f) {
            for (i = 0; i < 16; i++) {
                var x = cx + Math.cos(i * Math.PI / 8) * green.w / 2 * f, z = cz + Math.sin(i * Math.PI / 8) * green.d / 2 * f;
                var off = Math.hypot(x - cup.x, z - cup.z);
                if (off < size * 0.4) continue;
                var near = bad.reduce(function (m, p) { return Math.min(m, gap(p, x, z)); }, size * 2);
                var hard = off / size - 0.6 * near / size;
                if (best && hard <= best.hard) continue;
                var n = move(hole, x, z), fall = lie(n, x, z, r);
                if (fall === null || fall > (real ? 0.02 : 0.06) || lie(n, x, z, room) === null) continue;
                // One with a slight lean only when the green has no level one.
                if (fall <= (real ? 0.012 : 0.03)) best = { hard: hard, hole: n };
                else if (!rough || hard > rough.hard) rough = { hard: hard, hole: n };
            }
        });
        return (best || rough || { hole: hole }).hole;
    }

    var made = {};
    function has(course) { return !!course && course.group === 'long' && !course.isRange && G3.COURSES.indexOf(course) >= 0; }
    function course(id) {
        var home = courseById(id);
        if (!has(home)) return null;
        if (made[id]) return made[id];
        var c = {};
        Object.keys(home).forEach(function (k) { if (k !== 'holes') c[k] = home[k]; });
        c.id = PRE + id;
        c.hardOf = id;
        c.name = home.name + ', harder flags';
        c.par = G3.coursePar(home);
        c.holeCount = G3.holeCount(home);
        if (G3.COURSE_CARDS && G3.COURSE_CARDS[id]) G3.COURSE_CARDS[c.id] = G3.COURSE_CARDS[id];
        Object.defineProperty(c, 'holes', { enumerable: true, configurable: true, get: function () {
            var hs = home.holes.map(harder);
            Object.defineProperty(c, 'holes', { value: hs, writable: true, enumerable: true, configurable: true });
            return hs;
        } });
        return (made[id] = c);
    }
    var courseById = G3.courseById;
    G3.courseById = function (id) {
        return typeof id === 'string' && id.indexOf(PRE) === 0 ? course(id.slice(PRE.length)) || courseById(id.slice(PRE.length)) : courseById(id);
    };

    G3.flags = { PRE: PRE, has: has, course: course, harder: harder };
})(window.G3);
