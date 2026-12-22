/* Loft Links — the main quest: everything, in order, as one long road.

   The owner (v1.351.0): "a main quest for everything … it runs everything
   in order (but go mini, adventure, long game, world, challenge, mini,
   adventure etc. per course and map for world) … show the progression like
   a fixture map with dots. And if you've done everything it switches to
   mastery mode, it picks the maps or home course that you have fewest stars
   on … think of this as the main experience … perhaps a tiny bit of
   inferred story".

   And later (2026-12-22): "I want to promote the real courses to be the
   main game mode … And the real courses should be part of the main quest as
   well." So the road is six lines dealt round-robin, the real courses twice
   a lap (LAP):

     mini       Classic: every mini course with nothing moving on it
                but the ball
     real       the real courses, a nine a stage, only those the picker
                shows (courses.js → questLine)
     adventure  the Adventure shelf
     long       the long game's made-up courses
     worlds     the World Tour's worlds, gentlest first, as seven legs of
                three to five (a leg is a short tour of its own)
     challenge  a Challenge round (seven: there is no list to run out of,
                so it keeps time with the others)

   A lap is a round on the card while at least three lines still run; what
   is left after that is the last round on its own. A new course slots into
   its line and moves the numbers after it; what a player has done is kept by
   the stage's key, never by its number, so the road may be re-dealt freely
   and only sends them back for the stages they have not played.
   A stage is done once a round of it started *from the quest* has been
   finished and recorded — the quest is a road you walk, not a tally of what
   the save happens to hold. Once every stage is done the quest turns into
   Mastery: the course or the leg holding the smallest share of its stars,
   for ever.

   DOM-free: game.js draws it and starts the rounds; tests.html reads this.
   Progress is its own localStorage entry (CONFIG.QUEST_KEY) so the save's
   shape is not touched, and Reset progress clears it with the rest. */
(function (G3) {
    'use strict';

    var KINDS = [
        { id: 'mini', name: 'Classic', icon: '⚑', tint: '#7dd3fc' },
        { id: 'real', name: 'Real course', icon: '\u2316', tint: '#a3e635' },
        { id: 'adventure', name: 'Adventure', icon: '\u2735', tint: '#fbbf24' },
        { id: 'long', name: 'Long game', icon: '\u2197', tint: '#86efac' },
        { id: 'worlds', name: 'Multiverse', icon: '◎', tint: '#c4b5fd' },
        { id: 'challenge', name: 'Challenge', icon: '∿', tint: '#f0abfc' }
    ];
    var LEGS = 7, CHALLENGES = 7;
    // One lap of the road: a stage from each line, and two real courses.
    var LAP = ['mini', 'real', 'adventure', 'long', 'real', 'worlds', 'challenge'];
    // Fewer lines running than this and a lap is no longer a round of its own.
    var ROUND_LINES = 3;

    function kind(id) {
        for (var i = 0; i < KINDS.length; i++) if (KINDS[i].id === id) return KINDS[i];
        return null;
    }

    function courseLine(groups) {
        var out = [];
        groups.forEach(function (g) {
            if (G3.questLine) out = out.concat(G3.questLine(g));
        });
        return out;
    }

    /* The worlds, gentlest first (each has a `tier`), shared out into LEGS
       legs as evenly as they go: the long ones first. Stable, so a leg is the
       same worlds every visit as long as the tour is. */
    function legs() {
        var W = (G3.portals && G3.portals.WORLDS || []).map(function (w, i) { return { w: w, i: i }; });
        W.sort(function (a, b) { return (a.w.tier || 0) - (b.w.tier || 0) || a.i - b.i; });
        var n = Math.min(LEGS, W.length), out = [], at = 0;
        for (var k = 0; k < n; k++) {
            var size = Math.floor(W.length / n) + (k < W.length % n ? 1 : 0);
            out.push(W.slice(at, at + size).map(function (x) { return x.w.id; }));
            at += size;
        }
        return out;
    }

    var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

    /* The road: every stage in the order it is played. Built once per
       visit (the courses and worlds are fixed by then) and cached. */
    var ROAD = null;
    function road() {
        if (ROAD) return ROAD;
        var lines = {
            mini: courseLine(['mini']),
            adventure: courseLine(['adventure']),
            real: courseLine(['real']),
            long: courseLine(['long']),
            worlds: legs(),
            challenge: []
        };
        for (var c = 0; c < CHALLENGES; c++) lines.challenge.push(c);
        var out = [], at = {}, lap = 0, rounds = 0, left = true;
        KINDS.forEach(function (k) { at[k.id] = 0; });
        for (; left; lap++) {
            var running = KINDS.filter(function (k) { return at[k.id] < lines[k.id].length; }).length;
            if (running >= ROUND_LINES) rounds = lap + 1;
            LAP.forEach(function (id) {
                var line = lines[id], n = at[id];
                if (n >= line.length) return;
                at[id]++;
                var x = line[n], s = { kind: id, n: n, lap: lap };
                if (id === 'worlds') {
                    s.key = 'worlds:' + n;
                    s.worlds = x;
                    s.name = 'Worlds, leg ' + (n + 1);
                    s.short = x.length + ' worlds';
                } else if (id === 'challenge') {
                    s.key = 'challenge:' + n;
                    s.name = 'Challenge ' + ROMAN[n];
                    s.short = 'New ground, new cups';
                } else {
                    s.key = 'course:' + x.id;
                    s.course = x.id;
                    s.name = x.name;
                    s.short = G3.holeCount(x) + ' holes';
                }
                out.push(s);
            });
            left = KINDS.some(function (k) { return at[k.id] < lines[k.id].length; });
        }
        out.forEach(function (s, i) {
            s.index = i;
            var ch = Math.min(s.lap, rounds);
            s.chapter = ch;
            s.chapterName = 'Round ' + (ROMAN[ch] || (ch + 1));
        });
        ROAD = out;
        return out;
    }

    // ── progress ────────────────────────────────────────────────────────
    function key() { return (G3.CONFIG && G3.CONFIG.QUEST_KEY) || 'loftLinks.quest.v1'; }
    function load() {
        try {
            var v = JSON.parse(localStorage.getItem(key()) || 'null');
            if (v && typeof v === 'object' && v.done && typeof v.done === 'object') return v;
        } catch (e) { /* fall through */ }
        return { done: {}, mastery: 0 };
    }
    function store(p) {
        try { localStorage.setItem(key(), JSON.stringify(p)); } catch (e) { /* private window */ }
        return p;
    }

    /* Where the road stands: the first stage not done (the road is walked in
       order, so that is "where you are"), how many are behind you, and the
       sum of their scores against par and stars. */
    function status(p) {
        p = p || load();
        var R = road(), done = 0, vsPar = 0, stars = 0, max = 0, next = null;
        R.forEach(function (s) {
            var d = p.done[s.key];
            if (d) {
                done++;
                vsPar += d.vsPar || 0;
                stars += d.stars || 0;
                max += d.max || 0;
            } else if (!next) next = s;
        });
        var last = null;
        for (var i = R.length - 1; i >= 0; i--) if (p.done[R[i].key]) { last = R[i]; break; }
        return {
            road: R, done: done, total: R.length, next: next, last: last,
            vsPar: vsPar, stars: stars, max: max, complete: !next,
            mastery: p.mastery || 0
        };
    }

    // A stage's round finished: note it as done, with how it went.
    function finish(stageKey, result) {
        var p = load();
        var was = p.done[stageKey];
        var r = result || {};
        if (!was || (typeof r.vsPar === 'number' && r.vsPar < was.vsPar)) {
            p.done[stageKey] = {
                vsPar: typeof r.vsPar === 'number' ? r.vsPar : 0,
                strokes: r.strokes || 0, stars: r.stars || 0, max: r.max || 0,
                at: new Date().toISOString()
            };
        }
        if (r.mastery) p.mastery = (p.mastery || 0) + 1;
        return store(p);
    }

    function byKey(k) {
        var R = road();
        for (var i = 0; i < R.length; i++) if (R[i].key === k) return R[i];
        return null;
    }

    /* ── mastery: what to play once the road is walked ──────────────────

       Every course and every leg, scored by the share of its stars held; the
       lowest goes first, the fewer-played breaks a tie, and the one just
       played is not offered again straight away. `save` is scoring.js's. */
    function legStars(save, ids) {
        var got = 0, plays = 0;
        ids.forEach(function (id) {
            var h = save && save.holes ? save.holes['world-' + id + ':0'] : null;
            got += h ? h.stars || 0 : 0;
            plays += h ? h.plays || 0 : 0;
        });
        return { got: got, max: ids.length * 3, plays: plays };
    }
    function candidates(save) {
        var out = [];
        road().forEach(function (s) {
            if (s.course) {
                var c = G3.courseById(s.course), got = 0, plays = 0;
                for (var i = 0, count = G3.holeCount(c); i < count; i++) {
                    var r = save && save.holes ? save.holes[c.id + ':' + i] : null;
                    got += r ? r.stars || 0 : 0;
                    plays += r ? r.plays || 0 : 0;
                }
                out.push({ stage: s, got: got, max: count * 3, plays: plays });
            } else if (s.worlds) {
                var st = legStars(save, s.worlds);
                out.push({ stage: s, got: st.got, max: st.max, plays: st.plays });
            }
        });
        return out;
    }
    function masteryPick(save, avoidKey) {
        var list = candidates(save);
        if (!list.length) return null;
        list.sort(function (a, b) {
            return (a.got / a.max) - (b.got / b.max) || a.plays - b.plays || a.stage.index - b.stage.index;
        });
        var pick = list[0];
        if (avoidKey && pick.stage.key === avoidKey && list.length > 1) pick = list[1];
        var tot = { got: 0, max: 0 };
        list.forEach(function (x) { tot.got += x.got; tot.max += x.max; });
        return { stage: pick.stage, got: pick.got, max: pick.max, total: tot };
    }
    G3.quest = {
        KINDS: KINDS,
        kind: kind, road: road, legs: legs, load: load, status: status,
        finish: finish, byKey: byKey, masteryPick: masteryPick,
        // For the suite: forget the cached road (after it swaps the course list).
        _reset: function () { ROAD = null; }
    };
})(window.G3);
