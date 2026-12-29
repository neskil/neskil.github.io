/* Round of the Day: six holes, the same for everybody on the same date, and
   one try at them.

   There is no server, so the deal is arithmetic: the holes of the main quest's
   made-up courses and worlds (quest.js, MAIN: the ones the owner scores well)
   lie in one fixed, scrambled order, and a day takes the next few off each
   list. Nobody's save is asked, and no hole comes back until its list has been
   round. Real courses are left out: their ground has to be fetched first.

   Two phones agree as long as they run the same build. The day's holes are
   stored with the round, so an update in the middle of one changes nothing.

   No DOM: game.js draws it and starts it, tests.html reads this. */
(function (G3) {
    'use strict';

    var DAY = 864e5, ID = 'daily';

    // The date on the player's own clock, as 2026-12-29.
    function dayOf(date) {
        var d = date || new Date();
        function two(n) { return (n < 10 ? '0' : '') + n; }
        return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
    }
    function number(day) { return Math.round(Date.parse(day + 'T00:00:00Z') / DAY); }
    function isDay(day) { return /^\d{4}-\d\d-\d\d$/.test(day) && !isNaN(number(day)); }

    function hash(s) {
        var h = 2166136261;
        for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
        h = Math.imul(h ^ h >>> 15, 2246822507);
        return (h ^ h >>> 13) >>> 0;
    }
    function scrambled(refs) {
        return refs.map(function (r) { return { r: r, h: hash(r.join(':')) }; })
            .sort(function (a, b) { return a.h - b.h; }).map(function (x) { return x.r; });
    }
    function holesOf(ids) {
        var out = [];
        ids.forEach(function (id) {
            for (var i = 0, n = G3.holeCount(G3.courseById(id)); i < n; i++) out.push([id, i]);
        });
        return scrambled(out);
    }

    var lists = null;
    function pools() {
        var M = G3.quest.MAIN;
        return lists || (lists = {
            mini: holesOf(M.mini.concat(M.adventure)),
            long: holesOf(M.long),
            world: scrambled(M.worlds.map(function (id) { return ['world-' + id, 0]; }))
        });
    }
    // Mini golf opens and a world is never first: it is built while the hole before it is played.
    var ORDER = ['mini', 'long', 'mini', 'world', 'long', 'mini'];
    function deal(day) {
        var P = pools(), n = number(day), per = {}, took = {};
        ORDER.forEach(function (k) { per[k] = (per[k] || 0) + 1; });
        return ORDER.map(function (k) {
            var i = took[k] = (took[k] === undefined ? -1 : took[k]) + 1;
            return P[k][(n * per[k] + i) % P[k].length];
        });
    }

    var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    function dateText(day) { var p = day.split('-'); return +p[2] + ' ' + MONTHS[p[1] - 1]; }

    function build(day, refs) {
        var c = G3.quest.mix({ id: ID, name: 'Round of the Day', blurb: 'Six holes, the same for everybody today.', holes: refs });
        c.isDaily = true;
        c.day = day;
        c.refs = refs;
        return c;
    }

    /* What is kept: the day's holes, its card, whether it is finished, and how
       many days running one has been (`streak`, up to `last`). */
    function load() {
        try {
            var r = JSON.parse(localStorage.getItem(G3.CONFIG.DAILY_KEY) || 'null');
            return r && isDay(r.day) && Array.isArray(r.refs) && Array.isArray(r.scores) ? r : null;
        } catch (e) { return null; }
    }
    function store(r) {
        try { localStorage.setItem(G3.CONFIG.DAILY_KEY, JSON.stringify(r)); } catch (e) { /* no storage */ }
    }
    /* The record after a hole of `day` is scored. A finished day is left as it
       is, and so is a later one. */
    function record(prev, day, refs, scores) {
        if (prev && (prev.day > day || (prev.day === day && prev.done))) return prev;
        var r = { day: day, refs: refs, scores: refs.map(function (x, i) { return typeof scores[i] === 'number' ? scores[i] : null; }),
            streak: prev && prev.streak || 0, last: prev && prev.last || null };
        r.done = r.scores.every(function (s) { return s !== null; });
        if (r.done) {
            r.streak = r.last && number(day) - number(r.last) === 1 ? r.streak + 1 : 1;
            r.last = day;
        }
        return r;
    }
    // Days running as it stands today: a day missed is the end of it.
    function streak(r, today) { return r && r.last && number(today) - number(r.last) <= 1 ? r.streak : 0; }
    // The hole to play next.
    function next(r) {
        for (var i = 0; r && i < r.scores.length; i++) if (typeof r.scores[i] !== 'number') return i;
        return 0;
    }
    // The stored record, when it is for `day`.
    function of(day) { var r = load(); return r && r.day === day ? r : null; }

    // What goes to a friend beside the picture.
    function text(r, holes, url) {
        var t = G3.scoring.totals(r.scores, holes);
        return 'Rift Golf, round of the day, ' + dateText(r.day) + ': ' + G3.scoring.formatVsPar(t.vsPar) +
            ' (' + r.scores.join(' ') + '). Can you beat it? ' + url;
    }

    var current = null;
    // Today's round; the one in hand stays while its day lasts.
    function course(day) {
        day = day || dayOf();
        if (current && current.day === day) return current;
        var r = of(day);
        return (current = build(day, r ? r.refs : deal(day)));
    }
    var courseById = G3.courseById;
    G3.courseById = function (id) { return id === ID ? course() : courseById(id); };

    G3.daily = {
        ID: ID, ORDER: ORDER, dayOf: dayOf, deal: deal, build: build, course: course, dateText: dateText,
        load: load, store: store, record: record, streak: streak, next: next, of: of, text: text, isDay: isDay
    };
})(window.G3);
