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
     worlds     the World Tour's worlds, gentlest first, in legs of four or
                five (a leg is a short tour of its own)
     challenge  a Challenge round (seven: there is no list to run out of,
                so it keeps time with the others)

   And (2026-12-26): "I don't think we need to include them all there? Or
   perhaps we have all the new / less refined maps in the end of the main
   quests. You can have the good real courses maps as part of the main
   quests though." So the road is dealt twice: first the main quest, out of
   MAIN below, then everything else as the extra stages. A course or a world
   nobody has put in MAIN lands in the extras by itself.

   First Contact previews hole one of Rift Golf. The whole course closes
   the main quest. Both nine-hole mixes keep their keys in Extras.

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
        { id: 'best', name: 'Best of', icon: '\u2726', tint: '#f2d08a' },
        { id: 'mini', name: 'Classic', icon: '⚑', tint: '#7dd3fc' },
        { id: 'real', name: 'Real course', icon: '\u2316', tint: '#a3e635' },
        { id: 'adventure', name: 'Adventure', icon: '\u2735', tint: '#fbbf24' },
        { id: 'long', name: 'Long game', icon: '\u2197', tint: '#86efac' },
        { id: 'worlds', name: 'Multiverse', icon: '◎', tint: '#c4b5fd' },
        { id: 'challenge', name: 'Challenge', icon: '∿', tint: '#f0abfc' }
    ];
    var INTRO = { id: 'first-contact', name: 'First Contact',
        blurb: 'Putt across the causeway beneath a solar eclipse. Come back for all six holes at the end of the quest.',
        holes: [['rift', 0, 'First Contact']] };

    /* The two bonus rounds. Every hole is from another course, and is that
       hole: its sky, its stars and its plan are kept at home, as a showcase's
       are. Each hole is named beside its number, and the suite holds them to
       it: a hole replaced at home is chosen again here, never swapped unseen.
       The first nine teaches by what each hole asks, one thing at a time
       and with no text for it: the note beside a hole is what it teaches, and
       a hole only leans on what came before it. The second nine asks for the
       same things harder. A hole in a live world is never first, so its world
       is built while the hole before it is played. One club a mix: its ground
       has to be fetched before the round can start. */
    var MIXES = [
        { id: 'first-nine', name: 'Surf to Space', blurb: 'Start by the sea. Sink the last putt between three black holes.', holes: [
            ['seaside', 0, 'Sea Legs'],                         // roll it at a flag in plain sight
            ['world-railway', 0, 'The Level Crossing'],         // look first: wait for the gap between the trains
            ['halfmoon', 4, 'The Bowling Green'],               // hit it hard: things fly
            ['works', 2, 'The Carousel'],                       // timing again: now the thing that moves is the way there
            ['parkland', 3, 'Over the Water'],                  // a full swing, over water
            ['curio', 2, 'Prism'],                              // weight: soft and hard go different ways
            ['hoodoo', 0, 'Banana'],                            // a shot that bends
            ['vardsberg', 3, 'V\u00e5rdsberg 4'],                   // a real hole: club, line and a green to read
            ['world-threebody', 0, 'The Three-Body Problem']    // all of it, and the showpiece
        ] },
        { id: 'second-nine', name: 'Turtleback Trials', blurb: 'Bank a shot, ring a bell and finish on a giant turtle.', holes: [
            ['quarry', 2, 'Switchback'],
            ['world-table', 0, 'The Sugar Gate'],               // which club: round the cubes, or over them
            ['curio', 0, 'Record Player'],
            ['parkland', 2, 'The Elbow'],
            // Out of the library: a deal's seed gives other holes when the library grows.
            ['challenge-library', 23, 'Ziggurat'],
            ['hoodoo', 3, 'Off the Wall'],
            ['bellwater', 0, 'Knock First'],
            ['appelgarden-back', 8, '\u00c4ppelg\u00e5rden 18'],
            ['world-turtle', 0, 'Across the Shell']
        ] }
    ];

    /* A mix as a course: a showcase in every way the game asks about, but
       always these holes (`set`), so a round of it can be kept and resumed,
       and with a portal between one hole and the next (`isMix`, game.js). */
    var mixes = {};
    function mix(m) { return mixes[m.id] || (mixes[m.id] = build(m)); }
    function build(m) {
        var homes = m.holes.map(function (r) { return courseById(r[0]); });
        var themes = m.holes.map(function (r, i) { return G3.themeOf(homes[i], r[1]); });
        var c = {
            id: m.id, group: 'showcase', name: m.name, blurb: m.blurb,
            theme: themes[0], themes: themes,
            groups: homes.map(function (c) { return c.group; }),
            from: m.holes.map(function (r) { return { id: r[0], index: r[1] }; }),
            homes: homes, holeCount: m.holes.length,
            isShowcase: true, isMix: true, set: true
        };
        // The holes on first use: asking about a mix must not build nine courses.
        Object.defineProperty(c, 'holes', {
            configurable: true, enumerable: true,
            get: function () {
                var hs = m.holes.map(function (r, i) { return homes[i].holes[r[1]]; });
                Object.defineProperty(c, 'holes', { value: hs, writable: true, enumerable: true, configurable: true });
                return hs;
            }
        });
        return c;
    }
    // A mix is ready when the clubs its real holes come from are.
    var clubReady = G3.clubReady, loadClub = G3.loadClub;
    G3.clubReady = function (c) { return c && c.isMix ? c.homes.every(clubReady) : clubReady(c); };
    G3.loadClub = function (c, done) {
        if (!c || !c.isMix) { loadClub(c, done); return; }
        var home = c.homes.filter(function (h) { return !clubReady(h); })[0];
        if (!home) { done(true); return; }
        loadClub(home, function (ok) { if (ok) G3.loadClub(c, done); else done(false); });
    };
    var courseById = G3.courseById;
    G3.courseById = function (id) {
        if (id === INTRO.id) return mix(INTRO);
        for (var i = 0; i < MIXES.length; i++) if (MIXES[i].id === id) return mix(MIXES[i]);
        return courseById(id);
    };

    /* The main quest, in the order it is played. What earns a place is the
       owner's scores (RATINGS.md): a made-up course that averages 5 or more
       over most of its holes, a world scored 7 or more or kept off the forge.
       A real course is here for its scores (Vårdsberg, Tyresö), for being the
       best checked (Sveg, quality 3) or for being built from the owner's own
       photos (Åda, Landeryd Masters, Omberg). Move a course in when new
       scores earn it; keep the first of each line an easy start. */
    var MAIN = {
        mini: ['seaside', 'quarry', 'halfmoon'],
        adventure: ['parlour', 'curio', 'apogee', 'rift'],
        long: ['parkland', 'hoodoo', 'whinstone', 'redstone', 'dunmore'],
        real: ['sveg', 'vardsberg', 'tyreso', 'tyreso-back', 'ada', 'ada-back',
            'landeryd', 'landeryd-back', 'omberg', 'omberg-back'],
        worlds: ['attic', 'table', 'railway', 'turtle', 'rapids', 'fjord', 'bamboo', 'stampede',
            'birches', 'sheerice', 'pyramid', 'ironriver', 'glowwood', 'maelstrom', 'threebody']
    };
    // Legs of worlds and Challenge rounds in the main quest, then in the extras.
    var LEGS = [3, 5], CHALLENGES = [3, 4];
    // One lap of the road: a stage from each line, and two real courses.
    var LAP = ['mini', 'real', 'adventure', 'long', 'real', 'worlds', 'challenge'];
    // Fewer lines running than this and a lap is no longer a round of its own.
    var ROUND_LINES = 3;

    function kind(id) {
        for (var i = 0; i < KINDS.length; i++) if (KINDS[i].id === id) return KINDS[i];
        return null;
    }

    /* A line's main part (MAIN's, in MAIN's order) or the rest of it (in its
       own order). */
    function part(all, names, extra) {
        if (extra) return all.filter(function (x) { return names.indexOf(x.id) < 0; });
        return names.map(function (id) {
            return all.filter(function (x) { return x.id === id; })[0];
        }).filter(Boolean);
    }

    // Shared out into n legs as evenly as they go, the long ones first.
    function share(ids, n) {
        n = Math.min(n, ids.length);
        var out = [], at = 0;
        for (var k = 0; k < n; k++) {
            var size = Math.floor(ids.length / n) + (k < ids.length % n ? 1 : 0);
            out.push(ids.slice(at, at + size));
            at += size;
        }
        return out;
    }

    /* The worlds in legs, the main quest's first: MAIN's in its order, the
       others gentlest first (each has a `tier`). Stable, so a leg is the same
       worlds every visit as long as the tour is. */
    function legs(extra) {
        var W = (G3.portals && G3.portals.WORLDS || []).map(function (w, i) { return { id: w.id, tier: w.tier || 0, i: i }; });
        W.sort(function (a, b) { return a.tier - b.tier || a.i - b.i; });
        return share(part(W, MAIN.worlds, extra).map(function (w) { return w.id; }), LEGS[extra ? 1 : 0]);
    }

    var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

    /* The road: every stage in the order it is played, the main quest and
       then the extras. Built once per visit (the courses and worlds are fixed
       by then) and cached. A stage says which part it is in (`extra`), its
       number there (`no`) and how many that part has (`of`). */
    var ROAD = null;
    function road() {
        if (ROAD) return ROAD;
        var main = [{ kind: 'best', n: 0, lap: 0, extra: false, key: 'course:' + INTRO.id,
            course: INTRO.id, name: INTRO.name, short: '1 hole in space', chapter: 0, chapterName: 'Prologue' }];
        var finale;
        deal(false).forEach(function (s) {
            if (s.course === 'rift') finale = s;
            else { s.chapter++; main.push(s); }
        });
        if (finale) {
            finale.chapter = main[main.length - 1].chapter + 1;
            finale.chapterName = 'Finale';
            main.push(finale);
        }
        var extra = MIXES.map(function (m, n) {
            return { kind: 'best', n: n + 1, lap: 0, extra: true, key: 'course:' + m.id, course: m.id,
                name: m.name, short: '9 holes, one of each kind', chapter: 0, chapterName: 'Best of' };
        });
        deal(true).forEach(function (s) { s.chapter++; extra.push(s); });
        var chapters = main.length ? main[main.length - 1].chapter + 1 : 0;
        extra.forEach(function (s) { s.chapter += chapters; });
        ROAD = main.concat(extra);
        ROAD.forEach(function (s, i) {
            s.index = i;
            s.no = s.extra ? i - main.length + 1 : i + 1;
            s.of = s.extra ? extra.length : main.length;
        });
        return ROAD;
    }
    function deal(extra) {
        var lines = { best: [], worlds: legs(extra), challenge: [] };
        ['mini', 'adventure', 'long', 'real'].forEach(function (g) {
            lines[g] = part(G3.questLine ? G3.questLine(g) : [], MAIN[g], extra);
        });
        for (var c = 0; c < CHALLENGES[extra ? 1 : 0]; c++) lines.challenge.push(c);
        // Legs and Challenges are numbered on through the extras.
        var on = { worlds: extra ? legs(false).length : 0, challenge: extra ? CHALLENGES[0] : 0 };
        var out = [], at = {}, lap = 0, rounds = 0, left = true;
        KINDS.forEach(function (k) { at[k.id] = 0; });
        for (; left; lap++) {
            var running = KINDS.filter(function (k) { return at[k.id] < lines[k.id].length; }).length;
            if (running >= ROUND_LINES) rounds = lap + 1;
            LAP.forEach(function (id) {
                var line = lines[id], n = at[id];
                if (n >= line.length) return;
                at[id]++;
                var x = line[n], s = { kind: id, n: n + (on[id] || 0), lap: lap, extra: extra };
                if (id === 'worlds') {
                    s.key = 'worlds:' + s.n;
                    s.worlds = x;
                    s.name = 'Worlds, leg ' + (s.n + 1);
                    s.short = x.length + ' worlds';
                } else if (id === 'challenge') {
                    s.key = 'challenge:' + s.n;
                    s.name = 'Challenge ' + ROMAN[s.n];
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
        out.forEach(function (s) {
            s.chapter = Math.min(s.lap, rounds);
            s.chapterName = (extra ? 'Extra round ' : 'Round ') + (ROMAN[s.chapter] || (s.chapter + 1));
        });
        return out;
    }
    // What a stage is called on the card and the scorecard: "Stage 5", "Extra 3".
    function label(s) { return (s.extra ? 'Extra ' : 'Stage ') + s.no; }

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
       sum of their scores against par and stars. `part` is how many are done
       of the part you are in: the main quest, or the extras after it. */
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
        var here = next ? R.filter(function (s) { return s.extra === next.extra; }) : R;
        return {
            part: { done: here.filter(function (s) { return p.done[s.key]; }).length, total: here.length },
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
                for (var i = 0, n = G3.holeCount(c), count = n; i < n; i++) {
                    var ref = c.from ? c.from[i] : { id: c.id, index: i };
                    // A Challenge hole is dealt, not kept: it has no stars to win.
                    if (/^challenge/.test(ref.id)) { count--; continue; }
                    var r = save && save.holes ? save.holes[ref.id + ':' + ref.index] : null;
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
        MAIN: MAIN, MIXES: MIXES, kind: kind, road: road, label: label, legs: legs, load: load, status: status,
        finish: finish, byKey: byKey, masteryPick: masteryPick,
        // Any list of holes as a course, for daily.js.
        mix: build,
        // For the suite: forget the cached road (after it swaps the course list).
        _reset: function () { ROAD = null; }
    };
})(window.G3);
