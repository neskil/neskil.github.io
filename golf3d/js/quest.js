/* Loft Links — the main quest: everything, in order, as one long road.

   The owner (v1.346.0): "a main quest for everything … it runs everything
   in order (but go mini, adventure, long game, world, challenge, mini,
   adventure etc. per course and map for world) … show the progression like
   a fixture map with dots. And if you've done everything it switches to
   mastery mode, it picks the maps or home course that you have fewest stars
   on … think of this as the main experience … perhaps a tiny bit of
   inferred story".

   So the road is five lines dealt round-robin, a stage from each in turn:

     mini       Classic, then Freeform: every mini course with nothing
                moving on it but the ball (seven)
     adventure  the Adventure shelf (seven)
     long       the long game (ten)
     worlds     the World Tour's worlds, gentlest first, as seven legs of
                three or four (a leg is a short tour of its own)
     challenge  a Challenge round (seven: there is no list to run out of,
                so it keeps time with the others)

   The first seven laps take one of each; the long game has three more
   courses than the rest, and they are the road's last chapter on their own.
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
        { id: 'adventure', name: 'Adventure', icon: '↯', tint: '#fbbf24' },
        { id: 'long', name: 'Long game', icon: '⟿', tint: '#86efac' },
        { id: 'worlds', name: 'Multiverse', icon: '◎', tint: '#c4b5fd' },
        { id: 'challenge', name: 'Challenge', icon: '∿', tint: '#f0abfc' }
    ];
    var LEGS = 7, CHALLENGES = 7;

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
    var CHAPTERS = [
        'The Book Behind the Bar',
        'The Doors Open',
        'Further Than the Map',
        'The Other Book',
        'Keep the Greens',
        'Fresh Ink',
        'Doors Closing',
        'The Long Way Home'
    ];

    /* The story, a line a stage, read in the margins of a scorecard book
       somebody left behind the clubhouse bar. Nothing is ever said outright:
       each line is what you would find on that page. Generic to the kind of
       stage rather than to a course, so reordering a shelf cannot put a
       windmill line on a links course. */
    var PROLOGUE = 'A scorecard book behind the bar, its owner long gone. Play it in order.';
    var STORY = [
        // I
        'Inside the cover, in pencil: “If you find this, play it in order. — M.”',
        'Under the first machine’s card: “They are only clocks. Learn the clock.”',
        'A fairway sketched in the margin. “Walked it twice. Still don’t know where the wind lives.”',
        'A door that was not there yesterday. The next page is a map of somewhere else.',
        'Graph paper, glued in. Six curves, and one word circled: “Again.”',
        // II
        'A coffee ring on the page. M. scored a two here and wrote it in ink.',
        '“The gates open for anyone who waits. Most people don’t.”',
        'Pressed between the pages: a leaf from a tree that does not grow here.',
        '“Every world has a hole in it somewhere. Someone put them there.”',
        'The margins fill with sums. Some are crossed out, hard.',
        // III
        'A photograph falls out: the clubhouse at dusk, one window lit.',
        '“Belts, pipes, springs. Somebody built all this for a ball. I’d like to meet them.”',
        'The handwriting gets bigger here, as if it was written walking.',
        '“The worlds are getting stranger. Or I am.”',
        '“The grid has no weather. It’s the only honest course.”',
        // IV
        'Two hands now, side by side, arguing about a putt.',
        '“Bells rang when I holed it. Nobody else was there.”',
        'A list of clubs. The five iron crossed out, and “trust it” beside it.',
        '“Met someone in a world made of paper. They had the same book.”',
        '“The cups move every time. Like they know.”',
        // V
        'A pennant pressed flat and faded. Under it: “Home is a short par three.”',
        '“The course plays back. Let it.”',
        'A page the rain got to. Only the score can still be read.',
        '“If this book comes back without me, someone keep the greens.”',
        'Graph paper again. This time the curves draw a door.',
        // VI
        'The lamp over the bar is on. Somebody left the book open at your page.',
        '“You’re catching up.” — in fresh ink.',
        'A tee peg tucked into the binding, still clean.',
        'The last door’s page has no map on it. Only: “Come home.”',
        'The sums come out. At the foot of the page, one number: yours.',
        // VII
        'Pictures instead of lanes. M. drew these. You are sure of it now.',
        '“Every machine stopped when I left. You started them again.”',
        'Footprints in the dew down the first fairway, going out.',
        'The doors shut behind you one by one, gently, the way you close a house at night.',
        'The grid goes dark a square at a time.',
        // VIII
        'Three courses left, and the book’s last pages are blank.',
        'Someone is walking the hole ahead of you. Too far off to call to.',
        'The clubhouse. Two coffees on the bar. The book shuts in your hands, and the name inside the cover is yours.'
    ];
    var MASTERY = [
        'The book is yours now. Keep the greens.',
        'A fresh page, ruled in your own hand.',
        'Somewhere a flag needs straightening.',
        'The greenkeeper’s round never ends. That is the point of it.'
    ];

    /* The road: every stage in the order it is played. Built once per
       visit (the courses and worlds are fixed by then) and cached. */
    var ROAD = null;
    function road() {
        if (ROAD) return ROAD;
        var lines = {
            mini: courseLine(['mini', 'freeform']),
            adventure: courseLine(['adventure']),
            long: courseLine(['long']),
            worlds: legs(),
            challenge: []
        };
        for (var c = 0; c < CHALLENGES; c++) lines.challenge.push(c);
        var longest = 0;
        KINDS.forEach(function (k) { longest = Math.max(longest, lines[k.id].length); });
        var out = [], lap, laps = 0;
        for (lap = 0; lap < longest; lap++) {
            var any = false;
            KINDS.forEach(function (k) {
                var line = lines[k.id];
                if (lap >= line.length) return;
                any = true;
                var x = line[lap], s = { kind: k.id, n: lap };
                if (k.id === 'worlds') {
                    s.key = 'worlds:' + lap;
                    s.worlds = x;
                    s.name = 'Worlds, leg ' + (lap + 1);
                    s.short = x.length + ' worlds';
                } else if (k.id === 'challenge') {
                    s.key = 'challenge:' + lap;
                    s.name = 'Challenge ' + ROMAN[lap];
                    s.short = 'New ground, new cups';
                } else {
                    s.key = 'course:' + x.id;
                    s.course = x.id;
                    s.name = x.name;
                    s.short = x.holes.length + ' holes';
                }
                out.push(s);
            });
            if (any) laps++;
        }
        /* Chapters: one a lap while all five lines still run, and whatever
           is left after that is the last chapter on its own. */
        var full = Math.min.apply(null, KINDS.map(function (k) { return lines[k.id].length; }));
        out.forEach(function (s, i) {
            s.index = i;
            var ch = Math.min(s.n, full);
            s.chapter = ch;
            s.chapterName = 'Chapter ' + ROMAN[ch] + ' · ' + (CHAPTERS[ch] || CHAPTERS[CHAPTERS.length - 1]);
            s.story = STORY[i] || '';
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
                c.holes.forEach(function (h, i) {
                    var r = save && save.holes ? save.holes[c.id + ':' + i] : null;
                    got += r ? r.stars || 0 : 0;
                    plays += r ? r.plays || 0 : 0;
                });
                out.push({ stage: s, got: got, max: c.holes.length * 3, plays: plays });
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
    function masteryLine(n) { return MASTERY[(n || 0) % MASTERY.length]; }

    G3.quest = {
        KINDS: KINDS, PROLOGUE: PROLOGUE, STORY: STORY,
        kind: kind, road: road, legs: legs, load: load, status: status,
        finish: finish, byKey: byKey, masteryPick: masteryPick, masteryLine: masteryLine,
        // For the suite: forget the cached road (after it swaps the course list).
        _reset: function () { ROAD = null; }
    };
})(window.G3);
