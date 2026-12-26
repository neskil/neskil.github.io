/* Handicap: the Swedish system, which since 2020 is the World Handicap System
   as the Swedish Golf Federation (SGF) runs it. Pure arithmetic on the save:
   scoring.js keeps the list, game.js draws it. README → "Handicap" says which
   parts are the real rules and which are ours.

   Two handicaps (the owner, 2026-12-22): `golf` for the long game, the
   Multiverse and the real courses together, `mini` for mini golf. */
(function (G3) {
    'use strict';

    var MAX = 54;           // where everybody starts, and the most there is
    var WINDOW = 20;        // the best 8 of the latest 20
    var YEAR = 365 * 864e5;
    var KEEP = 500;         // rounds kept per handicap
    var MIN_HOLES = 6;      // the real rule is nine; the game's round is six

    var KINDS = [
        { id: 'golf', name: 'Golf', blurb: 'Long game, Multiverse and real courses' },
        { id: 'mini', name: 'Mini golf', blurb: 'Classic, Adventure and Challenge' }
    ];

    /* Men's course and slope rating over 18 holes, per club, from the tee
       nearest the game's own length. `par` is the par the rating was given
       against. Gathered from the clubs' pages and course directories in
       December 2026, and the directories disagree by a point here and there.
       A nine takes its share of the 18, since no per-nine rating was found.
       `est` marks the one worked out from its length. */
    var RATINGS = {
        tyreso: { cr: 63.9, slope: 111, par: 65 },       // yellow
        bastad: { cr: 70.7, slope: 129, par: 72 },       // yellow, bgk.se
        falsterbo: { cr: 73.5, slope: 126, par: 71 },    // tee 62
        halmstad: { cr: 70.9, slope: 125, par: 72 },     // yellow
        appelgarden: { cr: 67.1, slope: 126, par: 70 },  // yellow
        landeryd: { cr: 71.3, slope: 129, par: 72 },     // Masters, yellow (5630 m)
        'landeryd-classic': { cr: 67.2, slope: 118, par: 70 },   // yellow (5100 m)
        linkoping: { cr: 69.5, slope: 124, par: 71 },    // yellow
        vesterby: { cr: 71, slope: 125, par: 71, est: true },    // from the white tee's 73.1 / 129
        vreta: { cr: 71.3, slope: 137, par: 72 },        // yellow
        ada: { cr: 70.1, slope: 128, par: 72 },          // tee 57
        loftahammar: { cr: 71.6, slope: 127, par: 72 },  // yellow, the nine twice
        atvidaberg: { cr: 70.3, slope: 124, par: 71 },   // yellow (5284 m)
        vidbynas: { cr: 71.8, slope: 128, par: 72 },     // South, yellow
        'vidbynas-north': { cr: 69.9, slope: 134, par: 70 },     // yellow
        mariestad: { cr: 71.9, slope: 134, par: 73 },     // tee 57
        drottningholm: { cr: 71.6, slope: 135, par: 72 },   // tee II
        knistad: { cr: 71.6, slope: 133, par: 72, est: true },   // from the white tee's 73.1 / 136
        // No rating found for these: set from their length beside the others.
        vardsberg: { cr: 64.5, slope: 113, par: 68, est: true },
        umea: { cr: 68.7, slope: 124, par: 71, est: true },
        omberg: { cr: 70, slope: 125, par: 71, est: true },
        sonnertorp: { cr: 69.6, slope: 122, par: 72 },   // tee 54, its twelve holes as 18
        sveg: { cr: 68.2, slope: 108, par: 72, est: true }
    };
    // Everything drawn for the game: a scratch player goes round in par.
    var NEUTRAL = { cr: 0, slope: 113, par: 0, est: true };

    function round1(n) { return Math.round(n * 10) / 10; }

    function rating(course) {
        return (course && course.real && RATINGS[course.club]) || NEUTRAL;
    }

    /* Which handicap a round goes to, or null for none: practice, Endless,
       a single hole, a draft — and a showcase that mixes mini golf with the
       long game, which is neither. */
    function kindOf(course) {
        if (!course || course.isRange || course.isEndless || course.isForge || course.playtest) return null;
        if (course.isPortals || course.group === 'long') return 'golf';
        if (course.isShowcase) {
            var g = course.groups || [], n = g.filter(function (k) { return k === 'long'; }).length;
            return !g.length ? null : n === g.length ? 'golf' : n === 0 ? 'mini' : null;
        }
        return course.isChallenge || course.group === 'mini' || course.group === 'adventure' ? 'mini' : null;
    }

    /* Net double bogey: the most a hole counts for is par + 2 + the strokes
       the handicap gives there. The courses carry no stroke index, so the
       odd strokes go to the longest pars first. */
    function adjusted(scores, holes, hcp, rate) {
        var at = [], par = 0, gross = 0, i;
        for (i = 0; i < holes.length; i++) {
            if (typeof scores[i] !== 'number') continue;
            at.push(i);
            par += holes[i].par;
            gross += scores[i];
        }
        var n = at.length;
        if (!n) return { n: 0, par: 0, gross: 0, ags: 0 };
        var given = Math.round((hcp * rate.slope / 113 + rate.cr - rate.par) * n / 18);
        var each = Math.floor(given / n), odd = given - each * n, ags = 0;
        at.sort(function (a, b) { return holes[b].par - holes[a].par || a - b; }).forEach(function (k, rank) {
            ags += Math.min(scores[k], holes[k].par + 2 + each + (rank < odd ? 1 : 0));
        });
        return { n: n, par: par, gross: gross, ags: ags };
    }

    /* A round's result (handicapresultat) over 18 holes. The holes not played
       are filled in with what this handicap is expected to score, the 2024
       rule for nine. The R&A does not publish its table; 0.52 × handicap +
       1.2 a nine is the line people have fitted to it. */
    function result(adj, hcp, rate) {
        var n = Math.min(18, adj.n);
        var got = 113 / rate.slope * (adj.ags - adj.par - (rate.cr - rate.par) * n / 18);
        return round1(got + (18 - n) / 9 * (0.52 * hcp + 1.2));
    }

    // Rounds in the record → [how many of the best are averaged, adjustment].
    function rule(n) {
        if (n < 3) return null;
        if (n === 3) return [1, -2];
        if (n === 4) return [1, -1];
        if (n === 5) return [1, 0];
        if (n === 6) return [2, -1];
        if (n <= 8) return [2, 0];
        if (n <= 11) return [3, 0];
        if (n <= 14) return [4, 0];
        if (n <= 16) return [5, 0];
        if (n <= 18) return [6, 0];
        return n === 19 ? [7, 0] : [8, 0];
    }

    /* The latest 20 results with every exceptional-score reduction that was
       made while they were in the window, and which of them count. */
    function counting(list) {
        var from = Math.max(0, list.length - WINDOW), cut = 0, out = [], i;
        for (i = list.length - 1; i >= from; i--) {
            cut += list[i].x || 0;
            out.push({ i: i, d: list[i].d + cut });
        }
        var r = rule(out.length);
        out.sort(function (a, b) { return a.d - b.d || b.i - a.i; });
        return { best: r ? out.slice(0, r[0]) : [], adjust: r ? r[1] : 0 };
    }

    function index(list) {
        var c = counting(list);
        if (!c.best.length) return MAX;
        var sum = c.best.reduce(function (s, b) { return s + b.d; }, 0);
        return Math.min(MAX, round1(sum / c.best.length + c.adjust));
    }

    // The lowest handicap of the last year, once there are 20 rounds behind it.
    function lowest(list, now) {
        var low = null, i;
        for (i = WINDOW - 1; i < list.length; i++) {
            if (now - list[i].t <= YEAR && (low === null || list[i].h < low)) low = list[i].h;
        }
        return low;
    }

    // Soft cap past 3 over the year's lowest (half the rise), hard cap at 5.
    function capped(h, low) {
        if (low === null || h <= low + 3) return h;
        return round1(Math.min(low + 5, low + 3 + (h - low - 3) / 2));
    }

    function current(list) { return list && list.length ? list[list.length - 1].h : MAX; }

    /* One finished round onto a record. Returns the new record and what
       changed, or null when the round does not count. */
    function add(list, course, scores, holes, now) {
        var kind = kindOf(course);
        if (!kind) return null;
        list = list || [];
        var was = current(list), rate = rating(course);
        var adj = adjusted(scores, holes, was, rate);
        if (adj.n < MIN_HOLES) return null;
        var e = { t: now, c: course.id, n: adj.n, s: adj.gross, v: adj.gross - adj.par, d: result(adj, was, rate) };
        // Exceptional: 7 or more under a worked-out handicap takes 1 off, 10 takes 2.
        if (list.length >= 3 && was - e.d >= 7) e.x = was - e.d >= 10 ? -2 : -1;
        var next = list.concat([e]);
        e.h = capped(index(next), lowest(list, now));
        return { kind: kind, list: next.slice(-KEEP), entry: e, was: was, now: e.h };
    }

    // What a save may hold: only whole, finite entries come back.
    function clean(raw) {
        var out = {};
        KINDS.forEach(function (k) {
            var l = raw && Array.isArray(raw[k.id]) ? raw[k.id] : [];
            out[k.id] = l.filter(function (e) {
                return e && typeof e.c === 'string' && ['t', 'n', 's', 'v', 'd', 'h'].every(function (f) {
                    return typeof e[f] === 'number' && isFinite(e[f]);
                });
            }).slice(-KEEP);
        });
        return out;
    }

    // Better than scratch is written with a plus: +1.2.
    function format(h) {
        var n = round1(h);
        return (n < 0 ? '+' : '') + Math.abs(n).toFixed(1);
    }

    G3.handicap = {
        MAX: MAX, KINDS: KINDS, RATINGS: RATINGS,
        kindOf: kindOf, rating: rating, adjusted: adjusted, result: result, rule: rule,
        counting: counting, index: index, lowest: lowest, capped: capped,
        current: current, add: add, clean: clean, format: format
    };
})(window.G3);
