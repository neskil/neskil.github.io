/* The best ball: your best round on a hole, played beside you by a faint
   second ball, stroke for stroke.

   Every shot is on a tape already (replay.js). When a hole is holed in fewer
   strokes than before, its tapes are thinned to the few points a straight line
   between cannot stand in for, and kept on this device. Next time the ball
   goes off as you strike, rests where that stroke ended, and goes again with
   your next one.

   A hole that has been rebuilt since would send it through a wall, so each
   round is kept with a print of the hole and dropped when that differs.

   No three.js and no DOM: render-camera.js draws it, game.js runs it, and
   tests.html reads this. */
(function (G3) {
    'use strict';

    var STEP = 1 / 30;          // the tape is read this often…
    var FINE = 0.03;            // …and a point is kept when it is this far off the line, in units
    var MOST = 150;             // holes kept, the longest unplayed dropped first
    var T = 50, L = 100;        // a point is whole numbers: 50ths of a second, hundredths of a unit

    // The hole as it is built, in a few letters.
    function print(hole) {
        var s = [hole.name, hole.tee.x, hole.tee.z, hole.cup.x, hole.cup.z, hole.cup.y].join(), h = 5381, i, p;
        for (i = 0; i < (hole.pads || []).length; i++) { p = hole.pads[i]; s += '|' + [p.x, p.z, p.w, p.d, p.y].map(function (v) { return Math.round((v || 0) * 20); }).join(); }
        s += (hole.walls || []).length + ',' + (hole.water || []).length;
        for (i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0;
        return h.toString(36);
    }

    // One tape as a flat run of whole numbers: t, x, y, z, over and over.
    function thin(tape) {
        var end = G3.replay.length(tape), n = Math.max(1, Math.ceil(end / STEP)), pts = [], i, o;
        for (i = 0; i <= n; i++) {
            o = G3.replay.sample(tape, Math.min(end, i * STEP), {});
            pts.push([Math.min(end, i * STEP), o.x, o.y, o.z]);
        }
        var keep = {}, todo = [[0, n]];
        keep[0] = keep[n] = true;
        while (todo.length) {
            var s = todo.pop(), a = pts[s[0]], b = pts[s[1]], worst = FINE, at = -1;
            for (i = s[0] + 1; i < s[1]; i++) {
                var u = (pts[i][0] - a[0]) / (b[0] - a[0] || 1), p = pts[i];
                var d = Math.hypot(a[1] + (b[1] - a[1]) * u - p[1], a[2] + (b[2] - a[2]) * u - p[2], a[3] + (b[3] - a[3]) * u - p[3]);
                if (d > worst) { worst = d; at = i; }
            }
            if (at > 0) { keep[at] = true; todo.push([s[0], at], [at, s[1]]); }
        }
        var out = [];
        for (i = 0; i <= n; i++) if (keep[i]) out.push(Math.round(pts[i][0] * T), Math.round(pts[i][1] * L), Math.round(pts[i][2] * L), Math.round(pts[i][3] * L));
        return out;
    }

    function length(shot) { return shot[shot.length - 4] / T; }
    // Where the ball of a kept shot is `t` seconds after the strike, into `out`.
    function at(shot, t, out) {
        var lo = 0, hi = shot.length / 4 - 1, mid, k = Math.max(0, t) * T;
        while (hi - lo > 1) { mid = (lo + hi) >> 1; if (shot[mid * 4] <= k) lo = mid; else hi = mid; }
        var a = lo * 4, b = hi * 4, u = Math.max(0, Math.min(1, (k - shot[a]) / (shot[b] - shot[a] || 1)));
        out.x = (shot[a + 1] + (shot[b + 1] - shot[a + 1]) * u) / L;
        out.y = (shot[a + 2] + (shot[b + 2] - shot[a + 2]) * u) / L;
        out.z = (shot[a + 3] + (shot[b + 3] - shot[a + 3]) * u) / L;
        return out;
    }

    var book = null;
    function load() {
        if (book) return book;
        try { book = JSON.parse(localStorage.getItem(G3.CONFIG.PACE_KEY) || 'null'); } catch (e) { /* no storage */ }
        return (book = book && typeof book === 'object' ? book : {});
    }
    function write() {
        var keys = Object.keys(book).sort(function (a, b) { return book[b].at - book[a].at; });
        for (var most = MOST; most > 4; most = most >> 1) {
            keys.splice(most).forEach(function (k) { delete book[k]; });
            // Full storage: half as many, rather than none.
            try { localStorage.setItem(G3.CONFIG.PACE_KEY, JSON.stringify(book)); return true; } catch (e) { /* again, with fewer */ }
        }
        return false;
    }

    // The round kept for a hole (`key` is its home course and number), or null.
    function get(key, hole) {
        var r = load()[key];
        return r && Array.isArray(r.shots) && r.shots.length && r.print === print(hole) ? r : null;
    }
    // A hole just holed. Kept if it beats the one there is; true when it was.
    function offer(key, hole, strokes, tapes, now) {
        var was = get(key, hole);
        if (!tapes.length || (was && was.n <= strokes) || tapes.some(function (t) { return !t || t.full || t.frames.length < 2; })) return false;
        load()[key] = { n: strokes, at: now || Date.now(), print: print(hole), shots: tapes.map(thin) };
        return write();
    }

    G3.pacer = { print: print, thin: thin, at: at, length: length, get: get, offer: offer, MOST: MOST,
        // For the suite.
        _reset: function () { book = null; } };
})(window.G3);
