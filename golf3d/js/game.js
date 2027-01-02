/* Game loop, input and the DOM chrome around the canvas.

   The split that matters: this file decides *when* a shot happens and what a
   score means, physics.js decides where the ball goes, render.js decides what
   it looks like. Nothing here integrates anything, so a stutter, a background
   tab or a slow phone can lose frames without ever changing an outcome.

   One wrinkle the flat game did not have: the clock keeps running while you
   aim. Gates slide and blades turn whether or not you have hit the ball, so
   world.time advances every frame and the predicted path is drawn from the
   same clock the shot will be played on. */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;
    var P = G3.physics;
    var S = G3.scoring;
    var A = G3.audio;
    var R = G3.render;
    var SW = G3.swing;

    var canvas;
    var state = null;
    var raf = 0, last = 0;
    var lastBounceAt = 0, lastLandAt = 0, lastRimAt = 0, lastClackAt = 0, lastHour = -1;

    function $(id) { return document.getElementById(id); }

    /* The bag this hole is played out of, and finding a club inside it. Most
       holes are the whole default bag; some name their own (courses.bagFor),
       and on those a club that is not in the bag is not a club — asking for it
       by id, by number key or by cycling gets you the first one that is.

       On a long-game green the bag is the putter and nothing else (syncLie),
       and this is the one place that says so: the picker, the number keys,
       cycling and the autoplay bot all ask here, so none of them can hand
       you a wedge on the green. */
    function bag() {
        // `greenBag` is whatever the lie leaves you — the putter on a green,
        // the bag without the driver in a bunker (syncLie).
        if (state && state.greenBag) return state.greenBag;
        return (state && state.bag) || C.CLUBS;
    }

    function clubById(id) {
        var b = bag(), i;
        for (i = 0; i < b.length; i++) if (b[i].id === id) return b[i];
        return b[0];
    }

    /* The club for a long-game tee, and for every shot after it (nextClub):
       the shortest club whose full swing runs out at or past the cup — one
       club up, never one that comes up short. It used to be the club whose
       run finished nearest the cup, which near the green handed you a wedge
       that could not get there at full power; the owner, v1.366.2: "Auto
       selector club can rather take 'one club too high' rather than the
       mathematical correct one. Because the user should be able to choose …
       especially close to the hole." Too much club can be swung softer;
       too little cannot be swung harder. When nothing in the bag reaches,
       the longest club. Only clubs that fly count: a putter or a mallet
       rolls the whole way and is never what you stand on a tee box with.
       `from` and `skip` are for the shots after the tee: where the ball
       lies instead of the tee, and a club left out of the choice. */
    function teeClub(hole, from, skip) {
        var o = from || hole.tee;
        // Where a trick shot is played from (Hoodoo Bend), the club it is played with.
        var leg = hole.trick && SW.trickLeg(hole, o), trick = leg && SW.trickPath(hole, o, leg, leg.shapes[0]);
        if (trick && trick.club.id !== skip) return trick.club;
        // With a bell still to ring, the bell is what the shot is for.
        var goal = P.bellGoal(hole).cup;
        var b = bag(), d = Math.sqrt(Math.pow(goal.x - o.x, 2) + Math.pow(goal.z - o.z, 2));
        var best = null, i, c;
        for (i = 0; i < b.length; i++) {
            c = b[i];
            if (!c.carry || !c.total || c.id === skip) continue;
            // The card as this hole flies it (lieCards: the long game's air).
            var f = (state.lieCards && state.lieCards[c.id]) || c;
            // Reaching beats falling short; among those that reach, the
            // shortest; among those that do not, the longest.
            if (!best) { best = { c: c, f: f }; continue; }
            var reach = f.total >= d, bestReach = best.f.total >= d;
            if (reach !== bestReach ? reach : (reach ? f.total < best.f.total : f.total > best.f.total)) best = { c: c, f: f };
        }
        return best ? best.c : state.club;
    }

    /* The club for a mini tee that has to be chipped from. A hole flagged
       `needsLoft` cannot be played along the floor, so the putter the other
       mini tees start with is the one club sure to be wrong here: the Gap Wedge
       if the bag has it, which is the chip, or else the club in it that flies
       the shortest — Glass Table hands out an iron and a checker, and the
       checker is the one it was built for. */
    function loftClub() {
        var b = bag(), best = null, i;
        for (i = 0; i < b.length; i++) {
            if (b[i].id === 'chipper') return b[i];
            if (b[i].carry && (!best || b[i].carry < best.carry)) best = b[i];
        }
        return best;
    }

    /* Mini golf's two rolling clubs, picked for what is in front of the ball
       (the owner on The Sluice, v1.277.0: "Auto selector should pick putter
       (and show that you change it with some viz and or animation)"). Every
       mini tee used to start with the mallet and nothing picked again after
       a stroke, so on ice — where a full putt coasts thirty-two units, four
       times what it does on felt — the game handed you the club that sails
       past everything. The putter is the club when three quarters of its
       stroke (1 / ROLL_MARGIN) brings the ball within ROLL_NEAR of the cup on
       one of thirteen lines within 75° of it: simulated putts, so ice, a
       slope, a belt and a rail to bank off all count, a dogleg's line round
       its corner is among them where the straight one runs into a pillar
       (The Sluice's does), and a putt that climbs a loop and rolls back
       counts for nothing. Otherwise the mallet, which no mini golf bag has
       since v1.560.0 (CONFIG.MINI_PUTTER): there it is the putter or null, and
       what is left of the question is when to put a chipper away. */
    var ROLL_MARGIN = 1.3, ROLL_NEAR = 1.5, ROLL_FAN = [0];
    for (var rf = 0.2; rf < 1.31; rf += 0.2) ROLL_FAN.push(-rf, rf);
    function rollClub(hole, from) {
        var b = bag(), putter = null, mallet = null, i, j, k;
        for (i = 0; i < b.length; i++) {
            if (b[i].id === 'putter') putter = b[i];
            else if (b[i].id === 'mallet') mallet = b[i];
        }
        if (!putter || (!mallet && !hole.mini)) return null;
        var cx = hole.cup.x, cz = hole.cup.z, yaw = Math.atan2(cx - from.x, cz - from.z);
        var n = Math.ceil(C.MAX_SHOT_SECONDS / C.SIM_DT), t = state.world ? state.world.time : 0;
        for (j = 0; j < ROLL_FAN.length; j++) {
            var w = P.createWorld(hole, { x: from.x, z: from.z }, t);
            if (!P.launch(w, yaw + ROLL_FAN[j], putter.power / ROLL_MARGIN, 0, 0)) continue;
            for (k = 0; k < n; k++) {
                P.advance(w, C.SIM_DT, {});
                if (w.sunk || (w.ball.x - cx) * (w.ball.x - cx) + (w.ball.z - cz) * (w.ball.z - cz) < ROLL_NEAR * ROLL_NEAR) return putter;
                if (w.splash || w.out || !w.moving) break;
            }
        }
        return mallet;
    }

    function toast(msg, kind, ms) {
        // Nothing talks over the demo screen. The caddie's running
        // commentary is for a player who pressed Simulate and wants to know
        // what it is thinking; on a title card it is chatter across the one
        // thing the screen is for.
        if (demo) return;
        var el = $('toast');
        el.textContent = msg;
        el.className = 'toast show' + (kind ? ' ' + kind : '');
        /* The fullscreen offer stands in the same band and is the only thing
           up there that outlives a message, so it steps aside for one. It is
           a standing invitation and this is an answer to something you just
           did; the transient one wins. */
        $('stage').classList.add('toasting');
        clearTimeout(toast._t);
        toast._t = setTimeout(hideToast, ms || 2300);
    }

    function hideToast() {
        clearTimeout(toast._t);
        $('toast').className = 'toast';
        $('stage').classList.remove('toasting');
    }

    /* ── round state ────────────────────────────────────────────────────── */

    /* A fresh round. `startAt` is which hole to stand on, which is not the
       same as which hole the round starts from — the card still runs from one
       to six and the unplayed ones simply stay blank, exactly as they do when
       you walk in halfway through. It is there so the picker can drop you on
       the hole you came back for. */
    var pendingQuest = null;
    // A round to go on with (takeKept after an update, takeHeld from the menu), for the newRound that deals it again.
    var pendingKept = null;
    /* A real course whose ground is not here yet (courses.js → loadClub): what
       is on screen stays until it is, then the round starts. A round asked for
       meanwhile wins, and whoever is walking (autoplay, the demo) stands still:
       loadHole sets it going again. */
    var roundAsk = 0;
    function fetchClub(course, courseId, startAt, ask) {
        toast('Fetching ' + course.name + '\u2026', '', 30000);
        if (auto) auto.wait = 1e9;
        if (demo) demo.wait = 1e9;
        G3.loadClub(course, function (ok) {
            if (ask !== roundAsk) return;
            if (ok) {
                toast(course.name);
                if ($('tee-trip').open) shapeTrip(course, startAt); else newRound(courseId, startAt);
                return;
            }
            pendingQuest = null;
            pendingKept = null;
            menuTaking = false;
            if (auto) auto.wait = C.DEMO_HOLD;
            if (demo) demo.wait = C.DEMO_HOLD;
            if ($('tee-trip').open) $('tee-trip').close();
            toast('Could not fetch ' + course.name + '. Check the connection and try again.');
        });
    }
    function newRound(courseId, startAt) {
        var course = G3.courseById(courseId), ask = ++roundAsk;
        if (!G3.clubReady(course)) { fetchClub(course, courseId, startAt, ask); return; }
        /* The Round of the Day goes on where it stood however it is opened,
           from its first unplayed hole. Once it is done the rest is practice. */
        var today = course.isDaily ? G3.daily.of(course.day) : null, practice = !!(today && today.done);
        if (course.isDaily && !practice) {
            pendingKept = today ? { scores: [today.scores], quest: null, devSwing: false, turn: 0 } : null;
            startAt = G3.daily.next(today);
        }
        var at = Math.max(0, Math.min(course.holes.length - 1, startAt || 0));
        // A real round gets a sky of its own (weather.js → roll).
        if (G3.weather) G3.weather.roll(course.id, course.theme, !!state && state.course === course && !state.scores.length);
        var defaultClubId = course.isRange ? 'driver' : (state && state.club ? state.club.id : C.DEFAULT_CLUB);
        state = {
            course: course,
            holeIndex: at,
            strokes: 0,
            scores: [],
            world: null,
            aim: { yaw: 0, power: 0, show: true },
            bag: C.CLUBS,
            club: clubById(defaultClubId),
            drag: null,
            save: state && state.save ? state.save : S.load(),
            phase: 'aim',
            // The main quest's stage this round is, if it was started as one (takeQuestStage).
            quest: pendingQuest,
            practice: practice
        };
        pendingQuest = null;
        var kept = pendingKept;
        pendingKept = null;
        tutorWake();
        // A card each (pass and play, below) — one, on the range and under
        // the demo, whatever the chip says.
        var n = course.isRange || course.isDaily || demo ? 1 : kept ? Math.min(C.PLAYERS.length, kept.scores.length) : playerCount;
        state.players = C.PLAYERS.slice(0, n).map(function (p, i) {
            return { name: p.name, ball: p.ball, css: p.css, scores: kept && kept.scores[i] ? kept.scores[i] : [] };
        });
        if (kept) {
            state.quest = kept.quest;
            state.devSwing = kept.devSwing;
            state.held = true;
        }
        if (course.isEndless) {
            state.riding = !!(kept && kept.riding);
            state.wasBest = kept ? kept.wasBest || 0 : endlessStats().best || 0;
        }
        setTurn(kept && kept.turn < n ? kept.turn : 0);
        stopSim(null);
        closeMenu();
        closeCard();
        loadHole(at);
        syncCanonical();
        // Keep the portal over the first render, including the shader upload.
        var portal = $('tee-trip');
        if (portal.open) requestAnimationFrame(function () {
            requestAnimationFrame(function () { if (ask === roundAsk) { portal.close(); sayWip(); } });
        });
        if (booted) maybeShowFsPrompt();
        if (course.isDaily && booted && !demo) toast(practice ? 'Practice: your card for today is in.' : autoUsed ? 'The caddie has played this visit, so this will not count. Reload the page to play it for real.' : 'One try today', '', autoUsed ? 6000 : 0);
        if (kept && kept.spent) { state.strokes = kept.spent; syncHud(); }
        if (booted && atStake()) toast(strokesLeft() + ' strokes. A shot costs one, a holed ball pays par', '', 5000);
        // Closed on the last hole's score: nothing left to play, so the card.
        if (kept && kept.done) { state.phase = 'holed'; finishRound(); }
    }

    /* Where a hole of this round comes from, and which world it is drawn in.
       On every course but one the answer is the course itself. The showcase is
       six holes out of six courses, and each is drawn, skied and planned
       exactly as it is at home — the sky and the plan are keyed by the home
       course and its number, so a hole is the same hole wherever you meet it.
       See courses.js → dealShowcase. */
    function holeRef(i) {
        var c = state.course;
        return c.from ? c.from[i] : { id: c.id, index: i };
    }

    function themeAt(i) {
        var c = state.course;
        return c.themes ? c.themes[i] : c.theme;
    }

    /* ── pass and play ──────────────────────────────────────────────────

       Two to four people sharing one device, the way a mini golf course is
       actually played: each takes the hole in turn with a ball of their own,
       and the next hole starts once everybody has holed out (or picked up).
       Only one ball is ever on the course, so nothing in the physics, the
       renderer or the bot knows there is more than one player — the round
       keeps a card per player and hands `state.scores` to whoever is up. The
       ball is repainted for each (CONFIG.PLAYERS), the HUD says whose turn it
       is, and the card has a column each and names the winner.

       A shared round is nobody's personal best, so it is not recorded: the
       same rule, for the same reason, as a round the caddie has had the club
       in (finishRound). The range and the demo are always one player. */
    function loadPlayers() {
        var n = 1;
        try { n = parseInt(localStorage.getItem(C.PLAYERS_KEY), 10) || 1; } catch (e) { /* ignore */ }
        return Math.max(1, Math.min(C.PLAYERS.length, n));
    }
    var playerCount = loadPlayers();

    function multi() { return !!(state && state.players && state.players.length > 1); }

    /* Has anybody on this round holed out anywhere? Not just whoever is up:
       with player two on the tee of the first hole the card in their hand is
       empty, and the round is not — which is what the demo's idle check and
       the waiting showcase both mean to ask. */
    function anyPlayed() {
        var ps = state.players || [{ scores: state.scores }];
        return ps.some(function (p) { return S.totals(p.scores, state.course.holes).played > 0; });
    }

    function setTurn(i) {
        state.turn = i;
        state.scores = state.players[i].scores;
        R.setBallColour(state.players[i].ball);
    }

    // Who plays this hole next: the next player round the table with no score
    // for it yet, or -1 once everybody has one.
    function nextToPlay() {
        var n = state.players.length, k, j;
        for (k = 1; k < n; k++) {
            j = (state.turn + k) % n;
            if (typeof state.players[j].scores[state.holeIndex] !== 'number') return j;
        }
        return -1;
    }

    /* The chip goes 1, 2, 3, 4 and round again. A change mid-round deals a
       fresh card from the hole you are standing on — there is no honest way to
       add a player to holes already played — and says so. */
    function cyclePlayers() {
        playerCount = playerCount % C.PLAYERS.length + 1;
        try { localStorage.setItem(C.PLAYERS_KEY, String(playerCount)); } catch (e) { /* ignore */ }
        syncPlayersChip();
        if (!state || !state.course || state.course.isRange || demo) {
            toast(playerCount === 1 ? 'One player' : playerCount + ' players, from the next round');
            return;
        }
        newRound(state.course.id, state.holeIndex);
        toast(playerCount === 1 ? 'One player — a fresh card from this hole'
            : playerCount + ' players, pass and play — a fresh card from this hole');
    }

    function syncPlayersChip() {
        var btn = $('btn-players');
        if (!btn) return;
        btn.classList.toggle('on', playerCount > 1);
        btn.setAttribute('aria-pressed', playerCount > 1 ? 'true' : 'false');
        $('players-count').textContent = playerCount;
    }

    // A fresh deal, from its first tee. Play again is newRound(its id), which
    // is the same holes. `id` is one of G3.SHOWCASE_KINDS' — the all-kinds
    // showcase, mini golf's or the long game's — and the first when left out.
    function newShowcase(id) {
        var kind = G3.showcaseKind(id) || G3.SHOWCASE_KINDS[0];
        // Holes with the fewest stars first, then the ones played least.
        G3.SHOWCASE = G3.dealShowcase(null, state && state.save ? state.save : S.load(), kind.id);
        newRound(kind.id);
    }

    /* And a fresh Challenge: new ground, new cups (courses.js →
       dealChallenge). Play again is newRound('challenge'), the same deal;
       anything that moves on deals again, because a new cup is the point. */
    function newChallenge() {
        G3.CHALLENGE = G3.dealChallenge();
        newRound('challenge');
    }

    /* A fresh journey: six portal worlds, one hole each, leaning towards
       the ones this save has not been to (portals.js → deal). `first` is a
       world to begin in, for the door a player picked out of the gallery.
       Play again is newRound('portals'), the same six. */
    /* `avoid` is the worlds not to deal again — the tour just finished, when
       the card's "Six new holes" asks for another. A tour dealt ahead that
       shares one with it is put back rather than played. */
    function newJourney(first, avoid) {
        var dealt = !first && nextJourney;
        nextJourney = null;
        if (dealt && avoid && dealt.from.some(function (r) { return avoid.indexOf(r.id.slice(6)) >= 0; })) dealt = null;
        G3.JOURNEY = dealt || G3.portals.deal(null, state && state.save ? state.save : S.load(), first, avoid);
        newRound('portals');
    }

    /* The tour, dealt before anyone asks for it. What a new game plays is the
       World Tour, and its first world is the long wait — fetched and built
       after the press, with the player looking at a card. So while the demo
       runs or the picker is up, the next tour is dealt ahead and its first
       world is fetched, then built aside in slices (backdrop.mjs → prepare)
       so the demo keeps its frames; Start then opens on a world that is
       already there, or part way there. Retried while something else is
       building (a demo hole's own world), and dropped the moment a round
       is under way: newJourney takes this deal, anything else ignores it. */
    var nextJourney = null, warmTimer = 0;
    function warmTour() {
        clearInterval(warmTimer);
        if (!R.liveWanted || !G3.portals || !G3.portals.deal) return;
        if (G3.loadBackdrop) G3.loadBackdrop();
        if (!nextJourney) {
            try { nextJourney = G3.portals.deal(null, state && state.save ? state.save : S.load()); } catch (e) { return; }
        }
        var h = nextJourney && nextJourney.holes[0], id = h && h.place && h.place.world;
        if (!id) return;
        var fetched = false;
        warmTimer = setInterval(function () {
            var B = G3.backdrop;
            if (!nextJourney) { clearInterval(warmTimer); return; }
            // The demo was left some way other than into the tour: the deal
            // and the world built for it are not wanted.
            if (!demo) {
                clearInterval(warmTimer);
                nextJourney = null;
                if (B && B.ahead === id && B.drop) B.drop();
                return;
            }
            if (!B || B.failed(id) || B.current === id || B.ahead === id) return;
            if (!fetched) { fetched = true; B.fetch(id); }
            if (!B.building) B.prepare(id);
        }, 1500);
    }

    /* Endless (endless.js): mini golf made up a hole at a time, each hole
       riding the flight of a world from Portals — every one of them, in a
       shuffled order — through its portal into the next if it is not holed
       first, and down the cup into the next world if it is. A fresh seed
       each time; the round never ends, so nothing is recorded but the count
       of holes played (ENDLESS_KEY). */
    var ENDLESS_KEY = 'golf3d.endless';
    function newEndless() {
        G3.ENDLESS = G3.endless.course(undefined, null, endlessStats().worlds || null);
        newRound('endless');
    }
    function endlessStats() {
        try { return JSON.parse(localStorage.getItem(ENDLESS_KEY) || 'null') || { holes: 0, worlds: {} }; } catch (e) { return { holes: 0, worlds: {} }; }
    }
    function noteEndless(world) {
        var st = endlessStats();
        st.holes = (st.holes || 0) + 1;
        st.worlds = st.worlds || {};
        if (world) st.worlds[world] = 1;
        try { localStorage.setItem(ENDLESS_KEY, JSON.stringify(st)); } catch (e) { /* ignore */ }
    }
    /* The run (endless.js, RUN): strokes to spend, and an end when they are
       gone. Not in pass and play or once the caddie has played, and not when
       the player rides on after it. */
    function atStake() {
        return !!(state && state.course && state.course.isEndless && !demo && !autoUsed && !multi() && !state.riding && !state.devSwing);
    }
    function strokesLeft() {
        var on = typeof state.scores[state.holeIndex] === 'number' ? 0 : state.strokes;
        return Math.max(0, G3.endless.purse(state.scores, state.course.holes, on));
    }
    function noteRun() {
        var st = endlessStats(), n = G3.endless.cleared(state.scores, state.course.holes);
        if (n <= (st.best || 0)) return n;
        st.best = n;
        try { localStorage.setItem(ENDLESS_KEY, JSON.stringify(st)); } catch (e) { /* ignore */ }
        return n;
    }
    // After a stroke: true when that was the last of them, and the run is over.
    function spentOut() {
        if (!atStake()) return false;
        if (strokesLeft() > 0) { if (state.held) holdRound(); return false; }
        G3.update.drop();
        state.held = false;
        endWait = 0;
        hideBanner();
        state.phase = 'finished';
        syncSwing();
        syncHud();
        A.out();
        var over = state, res = { run: true, holes: noteRun(), totals: S.totals(state.scores, state.course.holes), save: state.save };
        res.isBest = res.holes > (state.wasBest || 0);
        toast('Out of strokes', 'bad');
        setTimeout(function () { if (state === over && state.phase === 'finished') openCard(res); }, 1100);
        return true;
    }
    // The same round on from the hole it ended on, with nothing at stake.
    function rideOn() {
        $('scorecard').className = 'modal';
        state.riding = true;
        loadHole(state.holeIndex, true);
        toast('Riding on: no strokes to run out of');
    }
    function endlessWorldName(id) {
        var w = G3.endless && G3.endless.world(id);
        return w ? w.name : id;
    }
    /* The hole rode through its portal into another world (backdrop.mjs →
       drift). The ball has not moved; the world under it has. The next hole
       was going to be in this world, so it is dealt again, in the one after,
       and that world is built aside for the next portal. */
    window.addEventListener('g3-world-cross', function (e) {
        if (!state || !state.course || !state.course.isEndless || demo) return;
        var to = e.detail && e.detail.to;
        state.course.crossed(state.holeIndex, to);
        var st = endlessStats();
        st.worlds = st.worlds || {}; st.worlds[to] = 1; st.portals = (st.portals || 0) + 1;
        try { localStorage.setItem(ENDLESS_KEY, JSON.stringify(st)); } catch (e2) { /* ignore */ }
        if (A.warpOpen) A.warpOpen();
        toast('Through the portal \u2014 ' + endlessWorldName(to), 'good', 3200);
        syncHud();
        prepareAhead();
    });

    /* One world on its own, out of the gallery: a round of one hole. */
    function visitWorld(id) { newRound('world-' + id); }

    /* From one world to the next. The screen closes on the next world's sky
       from the middle outwards, the hole behind it is swapped, and it opens
       again on the new tee. The swap happens while the screen is one
       colour, so nobody sees a hole being built.

       Reduced motion gets the swap and no wipe. `then` runs exactly once
       either way, and a second press while it is closing is ignored — the
       same latch the picker keeps (menuTaking), for the same impatient
       thumb. */
    var portalBusy = false, portalRaf = 0;
    /* Four between-hole warp themes (postfx.js → portalStyle):
       0 = Black Hole Vortex, 1 = Hyperspace (Star Wars),
       2 = Warp Speed (Star Trek), 3 = Wormhole Slipstream.
       Dealt from a shuffled deck so every four transitions show all four
       without back-to-back repeats across reshuffles. */
    var portalStyle = -1, portalDeck = [];
    function nextPortalStyle() {
        var n = (G3.postfx && G3.postfx.PORTAL_STYLES) || 4, i, j, t;
        if (!portalDeck.length) {
            for (i = 0; i < n; i++) portalDeck.push(i);
            for (i = n - 1; i > 0; i--) {
                j = Math.floor(Math.random() * (i + 1));
                t = portalDeck[i]; portalDeck[i] = portalDeck[j]; portalDeck[j] = t;
            }
            if (n > 1 && portalDeck[n - 1] === portalStyle) {
                t = portalDeck[0]; portalDeck[0] = portalDeck[n - 1]; portalDeck[n - 1] = t;
            }
        }
        portalStyle = portalDeck.pop();
        return portalStyle;
    }
    /* No swing lane while the screen is shut or opening (the owner,
       v1.182.1: "dont show during transition"). `diving` only covered the
       plunge; the lane came back the moment the swap was done, over the held
       curtain and the whole of the opening. It is put away from the moment
       the portal starts closing, and back only once it has opened all the
       way on the new tee — every way through ends in openWipe. */
    function portalShut(on) {
        if (!on && (portalBusy || curtain.up)) return;
        document.body.classList.toggle('portal-shut', on);
    }
    function portalSkies(themeName) {
        var th = G3.THEMES[themeName] || {}, sky = th.sky || [0x1b2a55, 0xf0a868];
        return { inCol: sky[1], outCol: sky[0] };
    }
    function glPortal() {
        return !!(R.state && R.state.fx && G3.postfx && G3.postfx.setPortal);
    }
    function wipeSkies(el, themeName) {
        var sk = portalSkies(themeName);
        var hex = function (n) { return '#' + ('000000' + n.toString(16)).slice(-6); };
        el.style.setProperty('--pw-in', hex(sk.inCol));
        el.style.setProperty('--pw-out', hex(sk.outCol));
    }
    /* `dive` is the way out of a hole that was holed: the camera arcs up and
       plunges straight down into the cup's black hole (render.js → startDive),
       and the portal (postfx.js → setPortal, or the CSS wipe when postfx is
       off) closes in exact frame sync with the plunge — so the swap happens
       the frame the camera enters the hole. */
    var WIPE_CLOSE = 850;
    function animPortal(dur, step, done) {
        if (portalRaf) cancelAnimationFrame(portalRaf);
        var t0 = performance.now();
        function tick(now) {
            var p = Math.min(1, (now - t0) / dur);
            step(p);
            if (p < 1) portalRaf = requestAnimationFrame(tick);
            else { portalRaf = 0; if (done) done(); }
        }
        portalRaf = requestAnimationFrame(tick);
    }
    function throughPortal(themeName, then, dive) {
        var el = $('portal-wipe');
        if (!el || reducedMotion()) {
            if (G3.postfx && G3.postfx.setPortal) G3.postfx.setPortal(null);
            then();
            return;
        }
        if (portalBusy) return;
        portalBusy = true;
        portalShut(true);
        if (portalRaf) { cancelAnimationFrame(portalRaf); portalRaf = 0; }
        var sk = portalSkies(themeName), useGL = glPortal(), style = nextPortalStyle();
        wipeSkies(el, themeName);
        if (useGL) G3.postfx.setPortal({ k: 0, open: 0, style: style, reset: true, inCol: sk.inCol, outCol: sk.outCol });

        var warpPlayed = false;
        var onPortal = function (pk) {
            if (!warpPlayed) {
                warpPlayed = true;
                if (A.warpIn) A.warpIn(style);
                if (!useGL) el.className = 'portal-wipe closing';
            }
            if (useGL) G3.postfx.setPortal({ k: pk, open: 0 });
        };
        var finish = function () {
            document.body.classList.remove('diving');
            if (useGL) G3.postfx.setPortal({ k: 1, open: 0 });
            // Whatever the swap does, the screen is not left shut on it.
            try { then(); } finally { portalBusy = false; }
            // A world still building keeps it shut (holdForWorld, below),
            // and says where it is going while it does.
            if (!curtain.up) openWipe();
            else el.className = curtainClass();
        };

        if (dive && R.startDive && R.startDive(state.world.hole, state.world.ball, onPortal, finish)) {
            // No swing lane over the plunge, whatever phase it is in.
            document.body.classList.add('diving');
            if (A.rocket) A.rocket();
            return;
        }
        if (useGL) {
            animPortal(WIPE_CLOSE, function (p) { onPortal(p * p * (3 - 2 * p)); }, finish);
        } else {
            onPortal(1);
            setTimeout(finish, WIPE_CLOSE);
        }
    }
    function openWipe() {
        var el = $('portal-wipe');
        if (A.warpOpen) A.warpOpen(portalStyle);
        if (glPortal()) {
            el.className = 'portal-wipe';
            animPortal(800, function (p) {
                var e = 1 - Math.pow(1 - p, 2.2);
                G3.postfx.setPortal({ k: 1 - e, open: 1 });
            }, function () {
                G3.postfx.setPortal(null);
                portalShut(false);
            });
            return;
        }
        el.className = 'portal-wipe opening';
        setTimeout(function () {
            if (el.className === 'portal-wipe opening') el.className = 'portal-wipe';
            portalShut(false);
        }, 800);
    }

    /* The wait for a world.

       A tour hole is played inside a live world, and a world takes a moment
       to build — a second or two on a desktop, several on a phone. The hole
       used to come up at once on its plain stand-in scenery and the world
       popped in behind it whenever it was done, in the middle of the intro
       or the first swing (the owner: "the loading is a bit off"). Now the
       screen that closes between two worlds stays closed until the world is
       actually being drawn, says where you are going while it waits, and
       opens on the finished picture. The intro flyover waits behind it
       (modalUp).

       It never waits for long, or for nothing: a world already built opens
       at once, live worlds switched off never close it, a world that fails
       opens on the stand-in, and so does one that has taken twenty seconds —
       with a line to say so. */
    var curtain = { up: false, timer: 0, t0: 0, built: false };
    var WORLD_WAIT = 20000;
    /* A world built ahead (prepareNext) is only waiting for its first frames
       — a fraction of a second — and a card saying "building" would be a
       flash of something untrue, so the wipe holds on its colour alone. */
    function curtainClass() {
        return 'portal-wipe holding' + (glPortal() ? ' gl-portal' : '') + (curtain.built ? ' quiet' : '');
    }
    /* The bar under the card: how far the world's build has got, as
       backdrop.mjs estimates it from the step the engine is on and how long
       each step took on this device before. Never moves backwards — a step
       that runs over its estimate holds the bar, it does not take it back. */
    var STEP_SAYS = {
        queue: 'Getting ready\u2026', fetch: 'Fetching the world\u2026',
        leaf: 'Building the world\u2026', build: 'Building the world\u2026',
        compile: 'Preparing the shaders\u2026', warm: 'Warming up the graphics\u2026',
        show: 'Opening the portal\u2026'
    };
    function curtainBar(id) {
        var B = G3.backdrop, pr = B && B.progress ? B.progress(id) : null;
        var bar = $('pw-bar'), fill = bar && bar.firstElementChild;
        if (!fill) return;
        if (!pr) {
            bar.classList.remove('known');
            fill.style.transform = '';
            $('pw-note').textContent = STEP_SAYS.queue;
            return;
        }
        // A sliver to begin with, so a bar at nought still reads as a bar.
        var p = Math.max(curtain.shown || 0, 0.03 + pr.p * 0.97);
        curtain.shown = p;
        bar.classList.add('known');
        fill.style.transform = 'scaleX(' + p.toFixed(3) + ')';
        $('pw-note').textContent = (STEP_SAYS[pr.step] || STEP_SAYS.build) + ' ' + Math.round(p * 100) + '%';
    }
    function holdForWorld(hole, i) {
        var el = $('portal-wipe'), B = G3.backdrop;
        clearInterval(curtain.timer);
        var wanted = el && hole && hole.place && R.liveWanted && !demo;
        // The world after this one: its files are fetched while this hole is
        // played, so the next wait is the building and not the download.
        var nx = state.course.holes[i + 1];
        if (wanted && nx && nx.place) {
            setTimeout(function () { if (G3.backdrop) G3.backdrop.fetch(nx.place.world); }, 1500);
        }
        // A world built and already drawn (the breakfast table's second
        // hole) opens at once; one built ahead and not yet drawn waits for
        // its first frames like any other, quietly.
        if (!wanted) {
            if (curtain.up) { curtain.up = false; openWipe(); }
            return;
        }
        var built = !!(B && B.current === hole.place.world);
        if (B && ((built && B.shown) || B.failed(hole.place.world))) {
            if (curtain.up) { curtain.up = false; openWipe(); }
            return;
        }
        curtain.built = built;
        var w = G3.portals.byWorld(hole.place.world);
        $('pw-kicker').textContent = state.course.isEndless ? 'Endless \u00B7 hole ' + (i + 1)
            : state.course.single ? 'Multiverse' : 'Hole ' + (i + 1) + ' of ' + state.course.holes.length;
        $('pw-title').textContent = hole.name || (w ? w.title : '');
        $('pw-world').textContent = state.course.isEndless ? 'in ' + endlessWorldName(hole.place.world) : w ? 'in ' + w.world : '';
        curtain.shown = 0;
        curtainBar(hole.place.world);
        wipeSkies(el, themeAt(i));
        if (glPortal()) {
            var sk = portalSkies(themeAt(i));
            var patch = { k: 1, open: 0, inCol: sk.inCol, outCol: sk.outCol };
            if (!portalBusy) { patch.style = nextPortalStyle(); patch.reset = true; }
            G3.postfx.setPortal(patch);
        }
        curtain.up = true; curtain.t0 = Date.now();
        portalShut(true);
        if (!/closing/.test(el.className)) el.className = curtainClass();
        curtain.timer = setInterval(function () {
            var waited = Date.now() - curtain.t0, B2 = G3.backdrop;
            curtainBar(hole.place.world);
            var live = R.live, lost = (B2 && B2.failed(hole.place.world)) || (!B2 && waited > 6000);
            if (portalBusy || (!live && !lost && waited < WORLD_WAIT)) return;
            // Two frames of the world on screen before it is shown.
            if (live && waited < 350) return;
            clearInterval(curtain.timer);
            curtain.up = false;
            if (live) curtainBar(hole.place.world);
            if (!live) toast('This world is taking its time \u2014 playing on without it');
            openWipe();
            maybeFly();
        }, 120);
    }

    /* The next world, built while this hole's celebration plays (backdrop.mjs
       → prepare): a moment after the sink, so the burst and the cup's sound
       have their frames, and only if the hole is still holed by then — a
       restart or the menu in that moment means the build is not wanted. It
       is built a few milliseconds a frame, so the frame rate dips a little
       here rather than the wait between the worlds being the whole build.
       Pass and play is left out: the same hole is played again first. */
    /* …and sooner than that: once a hole is open and its intro has played,
       the next world is built aside in slices while this one is played, so
       the dive into the cup opens straight on to it. Waits for a quiet
       moment (no flyover, no ball in flight, nothing else building) and
       gives up when the hole changes; prepareNext, at the sink, is what
       is left if it never found one. */
    /* …and while it is built, it stands still whenever the player is doing
       something: a finger on the glass (drawing a stroke, turning the view,
       working the swing card), a swing gate running, a ball moving. It goes
       on in the gaps — lining up, reading the green, the celebration — which
       is most of a hole. A finger the phone never said was lifted counts for
       at most a few seconds after its last move, so a lost release cannot
       hold a build for ever. */
    var heldDown = 0, lastPointerAt = 0;
    function noteHeld(e) {
        if (e.type === 'pointerdown') heldDown++;
        else if (e.type === 'pointerup' || e.type === 'pointercancel') heldDown = Math.max(0, heldDown - 1);
        if (!e.buttons && e.type !== 'pointerdown') heldDown = 0;
        lastPointerAt = performance.now();
    }
    function buildHeld(now) {
        if (!state) return false;
        /* The demo has nobody's finger on it, but it does have the two
           moments a dropped frame shows worst: the intro sweep and a ball
           in the air. The tour's first world is built aside behind the demo
           (warmTour), and its shaders compile in one piece that cannot be
           sliced (vendor/portals → _warmDraw); held over those two, it lands
           while the caddie stands at the ball or the hole is held after the
           sink, which is most of a demo hole. */
        if (demo) return R.flying() || state.phase === 'rolling';
        if (heldDown > 0 && now - lastPointerAt < 4000) return true;
        if (gate || arc || needle) return true;
        return state.phase === 'rolling' || state.phase === 'penalty';
    }

    // The rounds that go from hole to hole through a portal: the tours, and the main quest's mixes.
    function portalled(c) { return !!(c.isPortals || c.isMix); }

    var aheadTimer = 0;
    function prepareAhead() {
        clearInterval(aheadTimer);
        if (!portalled(state.course) || demo || !R.liveWanted) return;
        var at = state.holeIndex, course = state.course, nx = course.holes[at + 1];
        if (!nx || !nx.place) return;
        var id = nx.place.world, since = Date.now();
        aheadTimer = setInterval(function () {
            var B = G3.backdrop;
            if (!state || state.course !== course || state.holeIndex !== at || demo) { clearInterval(aheadTimer); return; }
            if (B && B.failed(id) && course.isEndless) {
                // A world that will not build here: deal the next hole again, elsewhere.
                clearInterval(aheadTimer);
                course.holes.length = course.worlds.length = course.themes.length = course.from.length = at + 1;
                course.ensure(at);
                course.holes[at].place.next = course.holes[at + 1].place.world;
                prepareAhead();
                return;
            }
            if (!B || B.failed(id) || B.ahead === id || B.current === id) { clearInterval(aheadTimer); return; }
            if (Date.now() - since < C.DIVE.PREPARE_AHEAD * 1000 || curtain.up || R.flying() ||
                state.phase !== 'aim' || B.building || !B.shown) return;
            B.prepare(id);
        }, 1000);
    }

    function prepareNext() {
        if (!portalled(state.course) || demo || !R.liveWanted) return;
        var at = state.holeIndex, course = state.course, nx = course.holes[at + 1];
        if (!nx || !nx.place) return;
        setTimeout(function () {
            var B = G3.backdrop;
            if (!B || !B.prepare || !state || state.course !== course ||
                state.holeIndex !== at || state.phase !== 'holed') return;
            B.prepare(nx.place.world);
        }, C.DIVE.PREPARE_AFTER * 1000);
    }

    /* `again` is a hole being restarted rather than arrived at, which is the
       one difference that matters here: the intro flyover is a first look at a
       hole, and you have already had it. */
    /* ── the hidden ball (finder.js) ── drawn with the hole and cleared with it;
       a tap on it, not a drag, picks it up. */
    var stray = null;
    function hideBall(id, hole) {
        stray = null;
        id = id.replace(G3.flags ? G3.flags.PRE : '', '');
        var s = G3.finder && !demo && R.state.holeGroup ? G3.finder.on(id, hole) : null;
        if (!s || G3.finder.has(state.save, id)) return;
        var m = new THREE.Mesh(new THREE.SphereGeometry(s.r, 24, 16), new THREE.MeshLambertMaterial({ color: 0xff7a1a, emissive: 0x4a1c00 }));
        m.position.set(s.x, s.y + s.r * 0.9, s.z);
        m.castShadow = true;
        m.raycast = function () {};           // never in the camera's way
        R.state.holeGroup.add(m);
        stray = { id: id, mesh: m, r: s.r };
    }
    // Nothing solid between the camera and it: a tap on the wall it is behind is not a find.
    function straySeen() {
        var from = R.state.camera.position, to = stray.mesh.position.clone().sub(from), far = to.length() - stray.r * 1.5;
        var ray = new THREE.Raycaster(from, to.normalize(), 0.05, Math.max(0.1, far));
        ray.camera = R.state.camera;          // sprites ask for it
        return !ray.intersectObject(R.state.holeGroup, true).some(function (h) {
            if (!h.face || !h.object.material || h.object.material.transparent || /^fins/.test(h.object.name)) return false;   // grass blades hide nothing
            for (var o = h.object; o; o = o.parent) if (!o.visible) return false;
            return true;
        });
    }
    var strayTap = null;
    function onStrayTap(e) {
        if (e.type === 'pointerdown') {
            strayTap = stray && e.isPrimary && (e.target === canvas || $('swipe').contains(e.target)) ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
            return;
        }
        var t = strayTap;
        strayTap = null;
        if (!t || !stray || t.id !== e.pointerId || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10) return;
        var p = stray.mesh.position, at = R.screenAt(p.x, p.y, p.z), edge = R.screenAt(p.x, p.y + stray.r, p.z), box = canvas.getBoundingClientRect();
        if (!at || !at.ahead) return;
        var off = Math.hypot(e.clientX - box.left - at.x, e.clientY - box.top - at.y);
        if (off > Math.max(26, Math.abs(edge.y - at.y) * 1.3) || !straySeen()) return;
        stray.mesh.visible = false;
        state.save = S.save(S.recordFound(state.save, stray.id));
        stray = null;
        A.pop(1);
        var n = G3.finder.found(state.save).length, need = G3.SHOP_LOCKS.finder.need;
        toast(n === need ? 'Hidden ball found: ' + n + '. A new ball is open in the Pro Shop' : 'Hidden ball found: ' + n + ' of ' + G3.finder.TOTAL, 'good', 3500);
    }
    function loadHole(i, again) {
        // A new hole is never mid-dive, however the last one was left.
        document.body.classList.remove('diving');
        closeGate();
        endReplay(true);
        dropSwipe();
        hideSwingCard();
        clearStats();
        tape = null;
        startPacer(i);
        saidLocked = false;
        /* A new hole is a new hole for the caddie too. Whatever it was doing
           on the last one is over, and a walker has to be told: it reads "the
           bot was started and `sim` is gone" as "this hole is finished", and
           a hole arriving under that reading is a hole walked straight past.
           Every way to a new hole comes through here, which is why it is here
           and not in the four callers. */
        if (auto) { auto.playing = false; auto.wait = 0; }
        if (demo) { demo.playing = false; demo.wait = 0; }
        mapDrag = null;
        mapReach = 0;
        /* An endless round is grown as it is walked: this hole and the next
           are always there, and this one's portal leads to the next one's world. */
        if (state.course.isEndless) {
            state.course.ensure(i);
            state.course.holes[i].place.next = state.course.holes[i + 1].place.world;
        }
        var hole = state.course.holes[i];
        if (G3.camTune && G3.camTune.forHole) G3.camTune.forHole(hole);
        state.holeIndex = i;
        state.strokes = 0;
        // Only x/z: createWorld puts the ball on top of the pad, and the tee's
        // own y is the ground there, not the ball's centre.
        state.world = P.createWorld(hole, { x: hole.tee.x, z: hole.tee.z }, 0);
        /* This hole's bag, before anything reads state.club: a hole may hand
           out fewer clubs than the last one, and the club in hand has to be
           one of them. Kept if it survived the change, so walking down a
           course does not keep resetting you to the driver. */
        var clubBefore = state.club ? state.club.id : null;
        G3.realHcp = realHcpOf(realMode);     // a finished round may have moved it
        state.bag = G3.bagFor(hole);
        syncRealBag(hole);
        state.greenBag = null;
        gravityWarn(hole);
        state.lieBagFor = null;
        // On a long hole the cards are the long game's air (CONFIG.AIR).
        state.lieCards = lieCards(state.bag, null, hole);
        if (G3.bag && G3.bag.setLie) G3.bag.setLie(state.lieCards);
        if (G3.bag && G3.bag.setScale) G3.bag.setScale(G3.distance.scale(hole));
        if (state.bag.indexOf(state.club) < 0) {
            state.club = clubById(state.club ? state.club.id : C.DEFAULT_CLUB);
        }
        /* Except on the long game's tee, where the club you finished the last
           hole with is the putter syncLie handed you on its green. Every one
           of those holes started with a putter on the tee. A tee there is a
           fresh choice, so it is made for the distance (teeClub). */
        if (hole.longGame && !state.course.isRange) state.club = teeClub(hole);
        /* A mini tee is the putter's, unless the hole names another club
           (`teeClub`) or has to be chipped from, when it is the chip's
           (loftClub). */
        else if (hole.mini && hole.teeClub && clubById(hole.teeClub).id === hole.teeClub) state.club = clubById(hole.teeClub);
        else if (hole.mini && hole.needsLoft && loftClub()) state.club = loftClub();
        else if (hole.mini) state.club = clubById('putter');
        // A mini tee handed the putter says so, the way a swap after a stroke does.
        if (hole.mini && clubBefore && clubBefore !== state.club.id && state.club.id === 'putter') setTimeout(cueSwap, 900);
        if (G3.bag && G3.bag.setBag) {
            G3.bag.setBag(state.bag);
            G3.bag.setSelected(state.club.id);
            /* …and each of them stood up for the ball, while nothing is
               watching. Not under the demo: the demo's camera never shows
               the club at the ball, and its holes are built in front of the
               player rather than behind a loading screen — the clubs were
               a third of the stall between two demo rounds. A club the
               player takes is still built on first use (bag.js addressTake). */
            if (G3.bag.addressWarm && !demo) G3.bag.addressWarm(state.bag, hole);
        }
        state.phase = 'aim';
        state.aim.power = 0;
        state.aim.shape = 'straight';
        state.aim.show = true;
        // Point the player at the cup to begin with; it is a suggestion, not a
        // solution — the cup is rarely straight ahead of anything. A hole
        // may name a better first look (`hole.aim`: a forged dogleg's elbow).
        var aimAt = hole.aim || hole.cup;
        state.aim.yaw = Math.atan2(aimAt.x - hole.tee.x, aimAt.z - hole.tee.z);
        look = null;

        // The sky is part of the hole: chosen from the course and the hole
        // number, so it is the same sky every time you come back to this one.
        // An estate course (Lyngvik Links: six holes on one piece of ground)
        // holds one sky across all six — walking to the next tee does not turn
        // golden hour into a rain squall.
        var ref = holeRef(i);
        state.weather = G3.weather
            ? G3.weather.pick(ref.id, hole.estate ? 0 : ref.index, themeAt(i))
            : null;
        R.buildHole(hole, themeAt(i), state.weather, !booted);
        soundscape();
        hideBall(ref.id, hole);
        /* A new hole is a new look at it: back to the seat behind the ball,
           and the dial straightened, whatever angle the last one was left at.
           Under the demo it is the demo's seat instead — decided here rather
           than at the door, because every hole comes through this line and a
           camera set once would be reset by the next one. */
        R.setCam({ yaw: state.aim.yaw, dist: startZoom(hole), pitch: defaultPitch(hole), view: 0,
                   mode: demo ? 'demo' : 'follow', lock: false });
        /* …and on a long hole, tilted down until the flag sits just under the
           bar along the top (the owner, v1.331.0: "place the flag so you can
           see the distance, but as high up in the current camera view as
           possible"): the steepest pitch, from AIM_PITCH_FIT.TEE down, at
           which the top of the pin is still below the HUD — so the frame is
           the whole way from the ball to the flag rather than a band of sky.
           `hole.teePitch` starts it flatter where the thing to see from the
           tee is tall and close (a galleon, the Eiffel Tower). */
        if (!demo && G3.longHole(hole) && R.fitPitch) {
            var teePitch = R.fitPitch(hole, state.world.ball, state.aim.yaw,
                                      G3.realHole(hole) ? R.cam.pitch : hole.teePitch || C.AIM_PITCH_FIT.TEE || 0.46,
                                      C.AIM_PITCH_FIT.TEE_NDC);
            // A pitch that is not a number is a camera at NaN: a black screen.
            if (isFinite(teePitch)) R.cam.pitch = teePitch;
        }
        syncView();
        syncSeat();
        R.state.lastBall.set(state.world.ball.x, state.world.ball.y, state.world.ball.z);
        hideBanner();
        syncHud();
        syncSchool();
        syncMonitor();
        state.flyPending = !again;
        if (booted && !again && i && atStake() && i % G3.endless.RUN.STEP === 0) toast('Holes pay one less from here', '', 3500);
        // Start the introduction and its timers only once the shaders are ready.
        if (booted) introduceHole();
    }

    function introduceHole() {
        showHoleCard();
        holdForWorld(state.world.hole, state.holeIndex);
        prepareAhead();
        maybeFly();
    }

    /* ── the intro flyover ──────────────────────────────────────────────── */

    /* render.js flies it and flyover.js draws the path; what is decided here is
       the only part of it that is about a player rather than about a camera —
       whether it happens, when it is allowed to start, and what stops it.

       **Whether.** Three states, not two. A player who has pressed the chip has
       said something and it is remembered; a player who never has gets the
       answer their machine already gave, because prefers-reduced-motion is
       exactly this question asked once for the whole system. `?fly=0` and
       `?fly=1` override both for the session, which is what makes a screenshot
       of a hole reproducible.

       **When.** Not behind a modal. The first hole of the first course is
       loaded before the course picker opens over it, so a sweep started at
       load would play to nobody and be over by the time the player picked
       anything. So the intro is *pending* from the moment the hole is built
       and starts when there is nothing in front of it — which is the moment the
       picker or the how-to closes, and is where a player is actually looking.

       **What stops it.** Anything at all. The listeners in boot() are on the
       window and take the capture phase, so a press on a chip, a key, a scroll
       or a finger on the course all cut it short before they do their own job.
       An intro you have to sit through is a loading screen. */

    var booted = false;
    var flyOverride = null;      // ?fly=…, which outranks the stored answer

    function reducedMotion() {
        try {
            return !!(window.matchMedia &&
                      window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        } catch (e) { return false; }
    }

    function flyWanted() {
        if (flyOverride !== null) return flyOverride;
        try {
            var v = localStorage.getItem(C.FLY_KEY);
            if (v === '1') return true;
            if (v === '0') return false;
        } catch (e) { /* ignore */ }
        return !reducedMotion();
    }

    function modalUp() {
        return curtain.up || $('menu').classList.contains('show') ||
               $('howto').classList.contains('show') ||
               ($('about') && $('about').classList.contains('show')) ||
               $('golfer-pick').classList.contains('show') ||
               $('scorecard').classList.contains('show') || $('daily').classList.contains('show') ||
               ($('ball-shop') && $('ball-shop').classList.contains('show')) ||
               ($('handicap') && $('handicap').classList.contains('show')) ||
               ($('forge-form') && $('forge-form').classList.contains('show')) ||
               ($('dev-menu') && $('dev-menu').classList.contains('show'));
    }

    function maybeFly() {
        if (!booted || !state || !state.world) return;
        if (askGolfer()) return;
        if (!state.flyPending) return;
        // The range has no sweep: you are in the bay at the mat (the owner:
        // "no need for intro sequence").
        if (!flyWanted() || state.course.isRange) { state.flyPending = false; syncFlyHint(); return; }
        if (modalUp()) return;
        state.flyPending = false;
        // The card went up with the hole; if a sweep is starting it becomes
        // that sweep's caption and has to outlast it.
        if (R.startFlyover(state.world.hole, state.world.ball)) holdHoleCard();
        syncFlyHint();
    }

    function skipFly() {
        if (!R.flying()) return;
        R.skipFlyover();
        syncFlyHint();
    }

    /* Asked on every frame, because the sweep can end on any of them and
       nothing else knows when. It costs a boolean compare unless the answer has
       actually changed, which is twice a hole. */
    var flyHintUp = false;

    function syncFlyHint() {
        var on = R.flying();
        if (on === flyHintUp) return;
        flyHintUp = on;
        $('fly-hint').hidden = !on;
        /* And the cut is covered. Removed, reflowed and re-added because an
           animation that is already on the element does not restart when the
           class is set again, and a hole after the first would get no fade at
           all. */
        if (on) {
            var fade = $('fly-fade');
            fade.classList.remove('run');
            void fade.offsetWidth;
            fade.classList.add('run');
        }
        // The chrome steps aside for the length of it; the stylesheet owns what
        // that means, this owns when. Both, because the hole's figures ride in
        // the topbar rather than on the stage — same reason `hud-open` and
        // `picker-open` are told from the body.
        $('stage').classList.toggle('flying', on);
        document.body.classList.toggle('flying', on);
    }

    /* The wipe over the sweep's cut (render.js → the wipe): the picture of
       the last frame the sweep flew, taken here straight after the frame
       the renderer asked for it on (`snapWanted`), and painted over the stage
       ahead of an edge that crosses it — carried on the way it was moving
       and growing as it goes — while the live shot behind the edge pushes
       in on to the seat. Both moving: the cut of a serial picture, not a
       slide. */
    var wipeUp = false, wipeEl = null, snapCv = null;

    function takeSnap() {
        var S = R.state, gl = S && S.renderer && S.renderer.domElement;
        if (!S || !S.snapWanted) return;
        S.snapWanted = false;
        if (!gl || !gl.width) return;
        if (!snapCv) snapCv = document.createElement('canvas');
        if (snapCv.width !== gl.width || snapCv.height !== gl.height) { snapCv.width = gl.width; snapCv.height = gl.height; }
        try { snapCv.getContext('2d').drawImage(gl, 0, 0); S.snapReady = true; } catch (e) { /* no picture: no wipe */ }
    }

    function syncWipe() {
        var w = R.wipe ? R.wipe() : null;
        if (!w || !snapCv) {
            if (wipeUp) { wipeUp = false; wipeEl.hidden = true; document.body.classList.remove('wipe-up'); }
            return;
        }
        if (!wipeEl) wipeEl = $('fly-wipe');
        var gl = R.state.renderer.domElement;
        if (!wipeUp) {
            wipeUp = true;
            wipeEl.hidden = false;
            // Over exactly the course's own canvas, at its own resolution.
            var gr = gl.getBoundingClientRect(), pr = wipeEl.offsetParent ? wipeEl.offsetParent.getBoundingClientRect() : { left: 0, top: 0 };
            wipeEl.style.left = (gr.left - pr.left) + 'px';
            wipeEl.style.top = (gr.top - pr.top) + 'px';
            wipeEl.style.width = gr.width + 'px';
            wipeEl.style.height = gr.height + 'px';
            wipeEl.width = snapCv.width;
            wipeEl.height = snapCv.height;
            // No swing lane until the picture is whole.
            document.body.classList.add('wipe-up');
        }
        var W = C.FLY.WIPE, cw = wipeEl.width, ch = wipeEl.height;
        var u = Math.min(1, w.t / w.dur), e = u * u * (3 - 2 * u), dir = w.dir > 0 ? 1 : -1;
        var lean = W.SLANT * ch / 2, pad = lean + 4;
        // The edge's middle, from just off one side to just off the other.
        var X = dir > 0 ? -pad + (cw + 2 * pad) * e : cw + pad - (cw + 2 * pad) * e;
        var tx = X + lean * dir, bx = X - lean * dir, far = dir > 0 ? cw + pad : -pad;
        var ctx = wipeEl.getContext('2d');
        ctx.clearRect(0, 0, cw, ch);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(tx, 0); ctx.lineTo(far, 0); ctx.lineTo(far, ch); ctx.lineTo(bx, ch);
        ctx.closePath();
        ctx.clip();
        var g = 1 + W.GROW * e;
        ctx.translate(cw / 2 + dir * W.DRIFT * cw * e, ch / 2);
        ctx.scale(g, g);
        ctx.drawImage(snapCv, -cw / 2, -ch / 2, cw, ch);
        ctx.restore();
        // The edge itself: a brass rule, the clubhouse's one accent.
        ctx.strokeStyle = 'rgba(201, 163, 82, 0.9)';
        ctx.lineWidth = Math.max(2, ch / 360);
        ctx.beginPath(); ctx.moveTo(tx, 0); ctx.lineTo(bx, ch); ctx.stroke();
    }

    function toggleFlyover() {
        var on = !flyWanted();
        flyOverride = null;
        try { localStorage.setItem(C.FLY_KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
        syncFlyover();
        toast(on ? 'Flyover on — a look at the hole before you play it'
                 : 'Flyover off — straight to the tee');
        // Turning it on mid-hole is a request to see this one, not the next.
        if (on && state && state.world && state.strokes === 0 && state.phase === 'aim') {
            state.flyPending = true;
            maybeFly();
        } else if (!on) {
            skipFly();
        }
    }

    /* The golfer on the real courses, or the club on its own as everywhere
       else. The owner, 2026-12-22: "Should be option to turn off the avatar as
       well if you want?" CONFIG.GOLFER is the switch everything asks. */
    C.GOLFER = (function () {
        try { return localStorage.getItem(C.GOLFER_KEY) !== '0'; } catch (e) { return true; }
    })();
    function toggleGolfer() {
        var hole = state && state.world && state.world.hole;
        // A zoom nobody has touched goes to where a hole starts without them, or with.
        var untouched = hole && Math.abs(R.cam.dist - startZoom(hole)) < 0.01;
        C.GOLFER = !C.GOLFER;
        try { localStorage.setItem(C.GOLFER_KEY, C.GOLFER ? '1' : '0'); } catch (e) { /* ignore */ }
        if (untouched) setZoom(startZoom(hole));
        syncGolfer();
        toast(C.GOLFER ? 'Golfer on, on the real courses' : 'Golfer off, just the club');
    }
    /* Which of the two golfers. The owner, 2026-12-22: "need a female golfer.
       You should pick that once in the beginning", "you can always change the
       model in the menu", and of the names they had for an hour: "you don't have
       to name the different types actually. Just a picker." So it is two
       pictures, **with no word on either**, in an order each device deals. */
    var golferType = (function () {
        var m = null;
        try { m = /^(mf|fm):([AB]?)$/.exec(localStorage.getItem(C.GOLFER_TYPE_KEY) || ''); } catch (e) { /* no storage */ }
        return { order: m ? m[1] : Math.random() < 0.5 ? 'mf' : 'fm', pick: m ? m[2] : '' };
    })();
    function golferBody(type) { return golferType.order.charAt((type || golferType.pick) === 'B' ? 1 : 0); }
    /* Asked on the first real hole, the only kind they are on, once whatever is
       open over it has closed and before the flyover. Never of the demo or the
       caddie, nor under ?fly=, which is a page set up for a picture. */
    function askGolfer() {
        if (golferType.pick || !C.GOLFER || flyOverride !== null || demo || sim || auto ||
            !G3.realHole(state.world.hole) || modalUp()) return false;
        openGolferPick();
        return true;
    }
    function openGolferPick() {
        var asked = !golferType.pick;
        $('golfer-pick').className = 'modal show';
        $('golfer-pick-sub').textContent = asked ? 'You can change this at any time in \u2630, under Settings & help.' : 'They wear the same outfits and swing the same way.';
        ['A', 'B'].forEach(function (t) {
            $('golfer-pick-' + t).setAttribute('aria-pressed', golferType.pick === t ? 'true' : 'false');
        });
        $('golfer-pick').querySelector('.modal-inner').focus();
        // A frame later, so that the box is up while the two are cut and dressed.
        requestAnimationFrame(function () { setTimeout(drawGolferPick, 0); });
    }
    function drawGolferPick() {
        if (!shopPreview && R.createBallPreview) shopPreview = R.createBallPreview($('shop-preview'));
        var worn = G3.outfitById && S.equippedOutfit ? G3.outfitById(S.equippedOutfit(state && state.save ? state.save : S.load())) : null;
        ['A', 'B'].forEach(function (t) {
            var cv = $('golfer-pick-' + t).querySelector('canvas');
            if (shopPreview && shopPreview.portrait) shopPreview.portrait(worn, golferBody(t), cv);
        });
    }
    // Opened from the menu it can be put away again; asked, it is answered.
    function closeGolferPick() {
        if (!golferType.pick || !$('golfer-pick').classList.contains('show')) return;
        $('golfer-pick').className = 'modal';
        maybeFly();
    }
    function pickGolfer(type) {
        golferType.pick = type;
        try { localStorage.setItem(C.GOLFER_TYPE_KEY, golferType.order + ':' + type); } catch (e) { /* no storage */ }
        syncGolfer();
        closeGolferPick();
    }
    function syncGolfer() {
        if (G3.bag && G3.bag.setBody && G3.bag.setBody(golferBody())) {
            // The outfits on the shop's shelf were on the other one.
            (G3.OUTFITS || []).forEach(function (f) { delete shopThumbs[f.id]; });
        }
        $('btn-golfer-type').hidden = !C.GOLFER;
        $('btn-golfer').classList.toggle('on', C.GOLFER);
        $('btn-golfer').setAttribute('aria-pressed', C.GOLFER ? 'true' : 'false');
        $('btn-golfer').setAttribute('aria-label', C.GOLFER ? 'Turn the golfer off' : 'Turn the golfer on');
    }

    function syncFlyover() {
        var on = flyWanted();
        $('btn-fly').classList.toggle('on', on);
        $('btn-fly').setAttribute('aria-pressed', on ? 'true' : 'false');
        $('btn-fly').setAttribute('aria-label',
            on ? 'Turn the hole flyover off' : 'Turn the hole flyover on');
    }

    function gridWanted() {
        try { return localStorage.getItem(C.GRID_KEY) !== '0'; } catch (e) { return true; }
    }

    function syncGrid() {
        var on = gridWanted();
        if (R.setGreenGrid) R.setGreenGrid(on);
        var btn = $('btn-grid');
        if (!btn) return;
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.setAttribute('aria-label', on ? 'Hide green slope lines' : 'Show green slope lines');
    }

    function toggleGreenGrid() {
        var on = !gridWanted();
        try { localStorage.setItem(C.GRID_KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
        syncGrid();
        toast(on ? 'Green slope lines on' : 'Green slope lines off');
    }

    /* ── the shot ───────────────────────────────────────────────────────── */

    /* Swing does one of three things, depending on what is already happening:
       plays the shot, opens the gate, or presses it. One button, because the
       gate is part of the swing rather than a second control beside it — and
       because the key, the button and a tap on the meter all arrive here. */
    function shoot() {
        if (gate) { pressGate(); return; }
        // The arc and the needle take the same press; the caddie never does.
        if (!sim && styleLive() === 'arc') { pressArc(); return; }
        if (needle) { pressNeedle(); return; }
        if (state.phase !== 'aim') return;
        if (state.aim.power < minPower()) { askForPower(); return; }
        var over = deckHard(P.overdraw(state.aim.power, state.club.power));
        // A shape — or driver off the deck — has to be struck, whatever the meter says (swing.js).
        if (SW.armsShape(shapeNow(), over)) { openGate(over); return; }
        strike(null);
    }

    /* The Flippers (physics.js, `flip`): any press on the course while the ball
       rolls, or the space bar, fires the bats. */
    var flipTold = false, fireTold = false;      // …and a tap fires the cannon
    function tapFlip(e) {
        if (!state || state.phase !== 'rolling' || demo || sim || R.replay || !(state.world.hole.taps || state.world.hole.cannon)) return;
        if (e.type === 'keydown') {
            if (e.key !== ' ' && e.key !== 'f' && e.key !== 'F') return;
            e.preventDefault(); e.stopPropagation();
            if (e.repeat) return;
        } else if (e.target && e.target.closest && e.target.closest('button, a, input, select, .modal, .topbar')) return;
        if (P.flip(state.world)) flipFelt();
    }
    /* The Labyrinth (physics.js, "a tilting board"): while the ball rolls, a
       thumb anywhere on the course is a stick, and the board leans the way it
       is slid from where it came down. The arrow keys do the same. */
    var LEAN_REACH = 64, leanFrom = null, leanKeys = {}, leanTold = false;
    function leaning() {
        return !!state && state.phase === 'rolling' && !demo && !sim && !R.replay && !!state.world.hole.board;
    }
    function leanTo(right, up) {
        var n = Math.max(1, Math.hypot(right, up));
        // The eye stands behind the board and looks up it, where +x is on the left.
        state.world.want = { x: -right / n, z: up / n };
    }
    function leanPress(e) {
        if (e.type === 'pointerdown') {
            if (!leaning() || leanFrom || (e.target && e.target.closest && e.target.closest('button, a, input, select, .modal, .topbar'))) return;
            leanFrom = { id: e.pointerId, x: e.clientX, y: e.clientY };
        } else if (!leanFrom || e.pointerId !== leanFrom.id) return;
        else if (e.type === 'pointermove') {
            if (leaning()) leanTo((e.clientX - leanFrom.x) / LEAN_REACH, (leanFrom.y - e.clientY) / LEAN_REACH);
        } else {
            leanFrom = null;
            if (state && state.world) state.world.want = null;
        }
        // The course's own drag would turn the view.
        if (leaning()) e.stopPropagation();
    }
    function leanKey(e) {
        if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key) || (e.type === 'keydown' && !leaning())) return;
        leanKeys[e.key] = e.type === 'keydown';
        if (!leaning()) return;
        e.preventDefault(); e.stopPropagation();
        leanTo((leanKeys.ArrowRight ? 1 : 0) - (leanKeys.ArrowLeft ? 1 : 0), (leanKeys.ArrowUp ? 1 : 0) - (leanKeys.ArrowDown ? 1 : 0));
    }
    /* The curling sheet (physics.js, "sweeping"): while the ball rolls, a thumb
       rubbed anywhere on the course sweeps the ice in front of it, SWEEP_RUB
       pixels of rubbing to sweep it as hard as it goes. Rubbed at one side of
       the screen, it turns the ball that way. The arrow keys do the same. */
    var SWEEP_RUB = 190, rubAt = null, sweepTold = false, sweepSound = 0;
    function sweeping() {
        return !!state && state.phase === 'rolling' && !demo && !sim && !R.replay && !!state.world.hole.sheet;
    }
    function sweepFelt(k, right) {
        if (!P.brush(state.world, k, -right)) return;
        if (performance.now() - sweepSound < 170) return;
        sweepSound = performance.now();
        A.brush(state.world.broom.k);
        if (navigator.vibrate) { try { navigator.vibrate(6); } catch (err) { /* ignore */ } }
    }
    function sweepRub(e) {
        var p = rubAt, u;
        if (e.type === 'pointerdown') {
            if (!sweeping() || p || (e.target && e.target.closest && e.target.closest('button, a, input, select, .modal, .topbar'))) return;
            rubAt = { id: e.pointerId, x: e.clientX, y: e.clientY };
        } else if (!p || e.pointerId !== p.id) return;
        else if (e.type === 'pointermove') {
            u = (e.clientX / window.innerWidth - 0.5) / 0.3;
            u = Math.abs(u) < 0.3 ? 0 : Math.max(-1, Math.min(1, u));     // the middle sweeps straight on
            if (sweeping()) sweepFelt(Math.hypot(e.clientX - p.x, e.clientY - p.y) / SWEEP_RUB, u);
            p.x = e.clientX; p.y = e.clientY;
        } else rubAt = null;
        // The course's own drag would turn the view.
        if (sweeping()) e.stopPropagation();
    }
    function sweepKey(e) {
        if (!/^Arrow(Left|Right|Up)$/.test(e.key) || !sweeping()) return;
        e.preventDefault(); e.stopPropagation();
        sweepFelt(0.3, e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0);
    }
    function flipFelt() {
        A.clack(6, 1);
        if (navigator.vibrate && !demo) { try { navigator.vibrate(12); } catch (err) { /* ignore */ } }
    }

    /* The shot itself. `g` is the gate that was just played, or null for a
       swing that never needed one. */
    function strike(g) {
        if (!demo && !sim) { hintDid('swing'); hints.strokes++; tutorPlayedPast(); }
        if (g && g.junk && g.junk.kind === 'whiff') { whiff(g); return; }
        // The flippers are the player's to fire; the caddie's and the lab's fire by themselves.
        if (state.world.hole.taps) {
            state.world.autoFlip = demo || sim ? 0.45 : 0;
            if (!demo && !sim && !flipTold) { toast('Tap the screen to flip!', '', 2600); flipTold = true; }
        }
        if (state.world.hole.cannon) state.world.autoFlip = demo || sim ? 0.45 : 0;
        if (state.world.hole.board) {
            state.world.autoLean = !!(demo || sim);
            state.world.want = null;
            if (!demo && !sim && !leanTold) { toast('Slide your thumb to tilt the board!', '', 3200); leanTold = true; }
        }
        if (state.world.hole.sheet) {
            state.world.autoSweep = !!(demo || sim);
            if (!demo && !sim && !sweepTold) { toast('Rub the screen to sweep! One side turns the ball that way.', '', 3600); sweepTold = true; }
        }
        var b = state.world.ball;
        // What "Again" (shotAgain) needs to strike this shot once more.
        var snap = { x: b.x, y: b.y, z: b.z, strokes: state.strokes, club: state.club.id,
                     yaw: state.aim.yaw, power: state.aim.power, hole: state.holeIndex, time: state.world.time };
        var frac = state.aim.power / state.club.power;
        var lie = P.surfaceUnder(state.world.hole, b.x, b.z, b.y + P.stepUp(state.world.hole));
        /* The one place a shot stops being the shot on the meter. Inside a
           full swing this hands back exactly what it was given, so the ball
           goes where the cone said it would. Past one it is the gate that
           decides — the same envelope the dice used to roll (physics.spray),
           handed to whoever was holding the club. */
        var asked = { yaw: state.aim.yaw, power: P.deliver(state.aim.power, state.club.power, extraGain(state.club)) };
        var shot = g ? SW.apply(asked, g, realPutt()) : { yaw: asked.yaw, power: asked.power, spin: 0 };
        // A touch swing that quit on it gives distance away (swing.js `swipeRead`).
        if (g && g.weight) shot.power *= g.weight;
        // A perfect full swing with a lofted club is flushed (CONFIG.FLUSH).
        var flush = flushOf(g, frac, state.club);
        if (flush) {
            shot.power *= 1 + flush;
            if (g.read) g.read.flush = flush;
        }
        /* A scribbled one is a duff or a shank: short, and a shank sideways —
           never under what the physics will launch, so the stroke still counts. */
        if (g && g.junk) {
            shot = { yaw: asked.yaw + g.junk.yaw, spin: 0,
                     power: Math.max(minPower() * 1.05, asked.power * g.junk.power) };
        }
        // Then the shape that was asked for on purpose, as much of it as the
        // strike delivered (swing.js `shape`) — picked on the ball, or drawn
        // with the swipe, which brings its own measure of how well it was.
        shot = SW.shape(shot, g && g.junk ? 'straight' : (g && g.shapeName) || shapeNow(), state.club.loft, state.club.bite,
            P.gravityOf(state.world.hole), g ? (g.shapeOff !== undefined ? g.shapeOff : g.off) : 0, state.world.hole, frac);
        /* A touch swing's path curves the ball (swing.js `wideCurve`): up
           the left of the way down slices it, up the right hooks it. Costed
           like every other miss — more past 100%, less on Easy strike. */
        if (g && g.curve && !g.junk) {
            var ck = (g.mult || 1) * (SW.assisted() ? C.ASSIST.COST : 1);
            shot.spin = (shot.spin || 0) + SW.curveSpin(g.curve * ck, shot.power, shot.loft, P.gravityOf(state.world.hole), state.world.hole);
        }
        /* A backspin swipe: as much of the spin this club at this swing can
           make as the release asked for (swing.js `spinBite`). Written after
           launch as well, because launch caps a bite under 1 and a wedge past
           a full swing is allowed to check back. */
        var ask = g && g.read && g.read.spin ? g.read.spin.ask : 0;
        if (ask) shot.bite = SW.spinBite(shot.bite, ask, state.club.loft, frac);
        // A lefty's shot is the right-hander's in a mirror about the aim.
        if (g && g.lefty) {
            shot.yaw = asked.yaw - (shot.yaw - asked.yaw);
            shot.spin = -(shot.spin || 0);
        }
        // Last, so nothing above can put back what a bunker takes away
        // (physics.fromLie): out of sand a long club has a lower ceiling.
        shot.power = P.fromLie(shot.power, state.club, lie && P.lieOf(lie.pad, state.world.hole));
        // …and sand between the face and the ball takes most of the backspin.
        shot.bite = (shot.bite || 0) * P.lieSpin(lie && P.lieOf(lie.pad, state.world.hole));
        // A valid short putt can lose enough to tempo that launch would
        // silently reject it. Keep a weak roll after accepting the pull.
        if (realPutt() && state.aim.power >= C.REAL_PUTT.MIN_POWER) {
            shot.power = Math.max(C.REAL_PUTT.MIN_POWER, shot.power);
        }
        if (!P.launch(state.world, shot.yaw, shot.power, shot.loft, shot.bite, shot.topped)) return;
        if (ask) state.world.ball.bite = shot.bite;
        if (!sim && !demo) again = snap;
        // The range asks of every shot whether it went past the line (see
        // judgeRangeShot), and the gate is gone by the time it lands.
        state.shotOver = state.aim.power > state.club.power + 1e-9;
        // A dev swing on the card: this round will not be recorded.
        if (!sim && !demo && styleLive() !== 'swipe' && !state.course.isRange) state.devSwing = true;
        // A shape's strike is not a lesson's, and nor is a swipe: the school
        // teaches the meter.
        if (g && state.course.isRange && !g.shape && !g.swipe && !g.arc && !g.needle) markGateLesson(g);
        // launch() clears the spin, so the bend goes on after it.
        state.world.spin = shot.spin || 0;
        // The ball is drawn between its last two ticks, so a tick behind its clock.
        R.cam.shotT = -SIM_STEP;
        // Watched slower (playback), from the strike until the next one: the camera is planned on that clock.
        var nh = state.world.hole, no = state.world.origin;
        state.nearShot = state.club.id === 'putter' || !!nh.cup &&
            Math.hypot(no.x - nh.cup.x, no.z - nh.cup.z) * G3.distance.scale(nh) < C.LONG_CAM.DIRECTOR.WATCH.FROM;
        planCamera(shot);
        measureShot(shot, g, lie);
        if (g) { sayStrike(g); showGrade(g); }
        var graded = g && SW.grade(g);
        state.struckBad = !!graded && graded.tier === 'bad';
        // A shape is for one shot. Kept, it would bend the next one too — the
        // approach after a drawn drive — and nobody asked for that one.
        setShape('straight');

        /* Not under the demo: its orbit has no club at address, so a
           follow-through there was a lone club swinging in mid-air. */
        if (G3.bag && G3.bag.address && !demo) G3.bag.address.strike(frac);
        hideHoleCard();
        state.strokes++;
        state.phase = 'rolling';
        aimTurn = null;
        state.rollTurnRate = 0;
        // A putt that misses turns round on PUTT_TURN_MAX, not the flight cap.
        /* …and so does any shot struck close to the hole on Home Turf (the
           owner, 2026-12-18: faster rotation for the default camera close to
           the hole when it pivots): a chip from the apron turns back to the
           flag at the putt's pace too. */
        state.puttTurn = !!(state.club && state.club.id === 'putter') || nearRealCup(state.world);
        simAcc = 0;
        // The ball's path through this shot, for the drop (penalty card).
        var tb = state.world.ball;
        prevBall.x = tb.x; prevBall.y = tb.y; prevBall.z = tb.z; prevBall.on = true;
        state.track = [{ x: tb.x, y: tb.y, z: tb.z }];
        // The gate goes before the button is asked what it says, or Swing
        // spends the whole roll still offering to Strike.
        closeGate();
        syncSwing();
        // Everything that says "that was a hit": the spray off the club, the
        // camera flinching, and a thump that grows with the swing.
        // The spray is the shot's, not the swing's: the divot is thrown along
        // the line the ball actually left on, and the rest of the noise is
        // capped, because a thrash is not four times the thump.
        var feel = Math.min(1, frac);
        R.divot(b.x, b.y - G3.ballR(state.world.hole), b.z, shot.yaw, feel, lie && lie.pad.kind);
        if (g && g.junk && g.junk.kind === 'duff' && R.mud) R.mud(b.x, b.y - G3.ballR(state.world.hole), b.z, shot.yaw, feel, lie && lie.pad.kind);
        R.punch(feel);
        // Every shot is taped, because nobody knows which one is the ace
        // until it has gone in.
        tape = G3.replay ? G3.replay.begin(state.world, { yaw: shot.yaw, feel: feel, kind: lie && lie.pad.kind, club: state.club.id }) : null;
        pace.tapes.push(tape);
        A.putt(feel, state.club.id, lie && lie.pad.kind);
        state.aim.power = 0;
        syncHud();
    }

    /* A swing that missed the ball: the stroke counts and nothing else
       happens. The ball has not moved, so there is no shot to follow and the
       next swing is open at once. */
    function whiff(g) {
        var frac = state.aim.power / state.club.power;
        state.strokes++;
        showGrade(g);
        A.whoosh();
        if (G3.bag && G3.bag.address && !demo) G3.bag.address.whiff(frac);
        setShape('straight');
        hideHoleCard();
        state.aim.power = 0;
        syncHud();
        if (spentOut()) return;
        if (!state.course.isRange && state.strokes >= state.course.holes[state.holeIndex].par + C.PICKUP) holeComplete(true);
    }

    /* The camera for this shot, planned now that it is known where it goes
       (director.js, through render.js → direct): the path, how it ends, and
       the aim and tilt turnToCup will want when it does. The flight camera
       the director took over from still reads the path when it is off. */
    function planCamera(shot) {
        if (R.shotPath) R.shotPath(null);
        if (R.restAt) R.restAt(null);
        var h = state.world.hole;
        if (sim || demo || !R.shotPath || !G3.longHole(h)) return;
        var real = G3.realHole(h), on = C.LONG_CAM.DIRECT && R.cam.mode === 'follow';
        if (!on && !real && state.course.isRange) return;
        var p = pathOf(shot);
        if (!p) return;
        // Where it lands and stops, so grass, rough, forest floor, roots and near
        // LODs are built and promoted along that path before the ball arrives.
        if (!state.course.isRange && R.restAt && p.n > 1) {
            var li = Math.max(0, Math.min(p.land, p.n - 1)), ri = p.n - 1;
            var roll = [p.x[li], p.z[li]], lx = p.x[li], lz = p.z[li];
            for (var k = li + 1; k < ri && roll.length < 22; k++) {
                if (Math.hypot(p.x[k] - lx, p.z[k] - lz) >= 6) {
                    lx = p.x[k]; lz = p.z[k];
                    roll.push(lx, lz);
                }
            }
            if (Math.hypot(p.x[ri] - lx, p.z[ri] - lz) > 0.25) roll.push(p.x[ri], p.z[ri]);
            R.restAt({ hole: h, x: p.x[ri], z: p.z[ri], landX: p.x[li], landZ: p.z[li], end: p.end, roll: roll });
        }
        if (on && h.cup && !state.course.isRange) {
            var i = p.n - 1, b = { x: p.x[i], y: p.y[i], z: p.z[i] };
            var to = Math.atan2(h.cup.x - b.x, h.cup.z - b.z);
            var want = pitchSet === null || R.cam.pitch !== pitchSet ? R.cam.pitch : pitchWant;
            if (R.direct({ world: state.world, hole: h, path: p, end: p.end, putt: state.club.id === 'putter', rate: playback(h),
                yaw: to, pitch: p.end === 'rest' && R.fitPitch ? R.fitPitch(h, b, to, want) : want })) return;
        }
        if (real) R.shotPath(halves(p));
    }
    // planCam finds its place on the path by the nearest sample, so it is given twice as many.
    function halves(p) {
        var o = { dt: p.dt / 2, x: [], y: [], z: [], n: p.n * 2 - 1, land: p.land * 2 };
        ['x', 'y', 'z'].forEach(function (k) {
            for (var i = 0; i < p.n; i++) {
                if (i) o[k].push((p[k][i - 1] + p[k][i]) / 2);
                o[k].push(p[k][i]);
            }
        });
        return o;
    }

    /* The shot's whole path, flown ahead of time on a copy of the world
       (the owner, v1.420.0: "I also assume you could pre calculate the path
       to better know how to move the camera"). The physics is the same
       physics with the same numbers, in the same ticks (SIM_STEP: its
       substeps depend on it), so the copy is the shot. The camera director
       (planCamera) and render.js's planCam read it. */
    function pathOf(shot) {
        var w = state.world, o = w.origin;
        var c = P.createWorld(w.hole, { x: o.x, y: o.y, z: o.z }, w.time);
        if (!P.launch(c, shot.yaw, shot.power, shot.loft, shot.bite, shot.topped)) return null;
        c.ball.bite = w.ball.bite;
        c.spin = w.spin;
        // …and a bell's clock (physics.js → tickBells) where it stands.
        c.shutAt = w.shutAt ? w.shutAt.slice() : null;
        var xs = [o.x], ys = [o.y], zs = [o.z], land = -1, i, ev, touch = [], holed = -1;
        for (i = 0; i < 40 / SIM_STEP && !P.done(c); i++) {
            P.advance(c, SIM_STEP, ev = {});
            // At the cup, for the close-up (replay.js closeCall).
            if (ev.rim || ev.pinHit) touch.push(xs.length);
            if (ev.holed) holed = xs.length;
            xs.push(c.ball.x); ys.push(c.ball.y); zs.push(c.ball.z);
            if (land < 0 && c.firstLand) land = xs.length - 1;
        }
        return { dt: SIM_STEP, x: xs, y: ys, z: zs, n: xs.length, land: land < 0 ? xs.length - 1 : land, touch: touch, holed: holed,
            end: c.sunk ? 'sunk' : c.splash ? 'splash' : c.out ? 'out' : c.moving ? 'moving' : 'rest' };
    }

    /* The camera panel's "Again": the last shot struck once more, from where
       it was struck, with the same club, line and weight, and the stroke given
       back, so a camera change can be watched on the same shot. The round is
       not recorded once it has been used (devSwing). */
    var again = null;
    function shotAgain() {
        if (!again || again.hole !== state.holeIndex || state.phase !== 'aim' || demo || sim) return false;
        var w = state.world;
        closeGate();
        state.world = P.createWorld(w.hole, { x: again.x, y: again.y, z: again.z }, w.time);
        R.state.lastBall.set(again.x, again.y, again.z);
        if (R.dropTo) R.dropTo();
        state.strokes = again.strokes;
        state.devSwing = true;
        var club = bag().find(function (c) { return c.id === again.club; });
        if (club && club !== state.club) pickClub(club);
        state.aim.yaw = again.yaw;
        syncHud();
        var a = again;
        setTimeout(function () {
            if (state.phase !== 'aim' || again !== a) return;
            state.aim.yaw = a.yaw;
            state.aim.power = a.power;
            strike(null);
        }, 900);
        return true;
    }

    // What a flush adds to the pace: nothing unless the strike was judged
    // perfect, the club flies, and the meter was near a full swing.
    function flushOf(g, frac, club) {
        if (!g || !g.perfect || g.junk || (club.loft || 0) < 9 * Math.PI / 180) return 0;
        var f = Math.max(0, Math.min(1, (frac - C.FLUSH_FROM) / (1 - C.FLUSH_FROM)));
        return C.FLUSH * f * f * (3 - 2 * f);
    }

    /* ── the range and its swing school ───────────────────────────────────

       The range answers two questions the courses cannot stop to: how far
       does this club go, and what is the meter doing past the white line.
       The first is the boards and the readout after every ball; the second is
       the school (school.js owns the lessons, this owns the panel). */
    var school = { lesson: 'line', progress: null, open: true, said: '' };

    function loadSchool() {
        var raw = null;
        try { raw = JSON.parse(localStorage.getItem(C.SCHOOL_KEY) || 'null'); } catch (e) { /* ignore */ }
        school.progress = G3.school.normalise(raw);
        school.lesson = G3.school.firstOpen(school.progress);
        // Folded on a phone, where the corner is a third of the course.
        school.open = !document.body.classList.contains('compact-ui');
    }

    function saveSchool() {
        try { localStorage.setItem(C.SCHOOL_KEY, JSON.stringify(school.progress)); } catch (e) { /* ignore */ }
    }

    function targetUnder(hole, x, z) {
        var ts = hole.targets || [], i;
        for (i = 0; i < ts.length; i++) {
            if (x >= ts[i].x0 && x <= ts[i].x1 && z >= ts[i].z0 && z <= ts[i].z1) return ts[i];
        }
        return null;
    }

    /* Every ball on the range says how far it went, how much of that was in
       the air, and where it stopped in terms of the boards — "212 m" means
       little until it is "just past the 200". */
    function judgeRangeShot(w) {
        var d = Math.hypot(w.ball.x - w.hole.tee.x, w.ball.z - w.hole.tee.z);
        var t = targetUnder(w.hole, w.ball.x, w.ball.z);
        var where = t ? 'on the ' + t.dist + ' m green' : null;
        if (!where) {
            var near = null, ts = w.hole.targets || [], i;
            for (i = 0; i < ts.length; i++) if (ts[i].dist <= d * G3.distance.scale(w.hole)) near = ts[i];
            where = near ? 'past the ' + near.dist + ' m board' : 'short of the first board';
        }
        var D = G3.distance;
        toast(state.club.name + ' · ' + D.said(d, w.hole) +
              (w.carry ? ' (carry ' + D.said(w.carry, w.hole).replace(' m', '') + ')' : '') + ' — ' + where,
              t ? 'good' : undefined);
        if (school.lesson === 'line' && !state.shotOver) {
            if (t) creditLesson('line', 'On the ' + t.dist + ' m green, dead on the cone.');
            else sayInSchool('Inside the line, but off the greens — aim with the cone and try again.');
        } else if (school.lesson === 'line' && state.shotOver) {
            sayInSchool('That one went past the white line — keep it inside for this lesson.');
        }
        lmFinish(w);
    }

    function markGateLesson(g) {
        var l = G3.school.byId(school.lesson);
        if (!l.gate) return;
        if (G3.school.clean(g)) creditLesson(l.id, g.perfect ? 'Flushed it.' : 'Clean enough.');
        else sayInSchool(!g.struck ? 'It ran out — press before the marker leaves the bar.'
            : g.off < 0 ? 'Early — that pulls it left and draws it.' : 'Late — that pushes it right and fades it.');
    }

    function creditLesson(id, said) {
        var finished = G3.school.credit(school.progress, id);
        saveSchool();
        var l = G3.school.byId(id);
        if (finished) {
            A.ace();
            if (G3.school.allPassed(school.progress)) {
                toast('Swing school done — the line and the strike', 'good');
                sayInSchool(said + ' That is the lot: out on the courses, each hole uses one of these.');
            } else {
                var next = G3.school.firstOpen(school.progress);
                toast(l.title + ' passed — next: ' + G3.school.byId(next).title, 'good');
                school.lesson = next;
                sayInSchool(said + ' ' + l.title + ' passed.');
            }
        } else {
            sayInSchool(said + ' ' + school.progress[id] + ' of ' + l.need + '.');
        }
        drawSchool();
    }

    function sayInSchool(text) {
        school.said = text;
        syncSchoolStep();
    }

    function pickLesson(id) {
        if (gate) return;
        school.lesson = id;
        school.said = '';
        drawSchool();
    }

    // Shown on the range only, and drawn whenever a lesson or its count changes.
    function syncSchool() {
        // The school teaches the meter's gate, so it is only up when the
        // meter is the swing — which is dev mode now (see "swing styles").
        var on = !!(state && state.course && state.course.isRange) && styleLive() === 'meter';
        if (!school.progress) loadSchool();
        $('school').hidden = !on;
        if (on) drawSchool();
        else $('stage').classList.remove('school-open');
    }

    function drawSchool() {
        var l = G3.school.byId(school.lesson);
        var p = school.progress;
        $('school').classList.toggle('open', school.open);
        // The phone's fullscreen banner and the open panel want the same strip.
        $('stage').classList.toggle('school-open', school.open);
        $('sc-toggle').setAttribute('aria-expanded', school.open ? 'true' : 'false');
        $('sc-now').textContent = l.title + ' ' + p[l.id] + '/' + l.need;
        $('sc-why').textContent = G3.school.WHY;
        var tabs = $('sc-tabs');
        tabs.innerHTML = '';
        G3.school.LESSONS.forEach(function (x, i) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'sc-tab' + (x.id === l.id ? ' on' : '') + (G3.school.passed(p, x.id) ? ' done' : '');
            b.setAttribute('role', 'tab');
            b.setAttribute('aria-selected', x.id === l.id ? 'true' : 'false');
            b.textContent = (i + 1) + ' ' + x.title;
            b.addEventListener('click', function () { b.blur(); pickLesson(x.id); });
            tabs.appendChild(b);
        });
        $('sc-text').textContent = l.text;
        var pips = '', k;
        for (k = 0; k < l.need; k++) pips += '<i class="' + (k < p[l.id] ? 'on' : '') + '"></i>';
        $('sc-pips').innerHTML = pips;
        $('sc-goal').textContent = G3.school.passed(p, l.id)
            ? 'Passed — go again any time'
            : p[l.id] + ' of ' + l.need + ' ' + l.goal;
        $('sc-load').textContent = l.gate ? 'Load past the line for me' : 'Load a full swing for me';
        syncSchoolStep();
    }

    /* The line under the lesson: while the marker is moving it says what to
       do *now*; otherwise it says how the last ball went. */
    function syncSchoolStep() {
        if ($('school').hidden) return;
        var el = $('sc-step');
        var now = gate ? G3.school.stepFor(gate) : school.said;
        if (el.textContent !== now) el.textContent = now;
        el.classList.toggle('live', !!gate);
    }

    function loadForLesson() {
        if (!state || state.phase !== 'aim' || gate) return;
        setPower(state.club.power * G3.school.byId(school.lesson).load);
    }

    /* ── the launch monitor ─────────────────────────────────────────────────

       The range's simulator screen (monitor.js owns the numbers and the
       words). A flight is measured here: lmLaunch at the strike, lmTrack on
       every frame it is in the air, lmFinish when the ball has stopped. Every
       swing style gets it. The panel and the coach are the range's; the
       numbers are every long hole's ("ball stats", below). */
    var lm = { open: true, tab: 'shot', drill: null, card: {}, last: null, tips: null, verdict: null, rec: null };

    function loadMonitor() {
        var raw = null;
        try { raw = JSON.parse(localStorage.getItem(C.MONITOR_KEY) || 'null'); } catch (e) { /* ignore */ }
        lm.card = G3.monitor.gapNormalise(raw && raw.card);
        lm.drill = raw && typeof raw.drill === 'string' && G3.monitor.shotById(raw.drill).id === raw.drill ? raw.drill : null;
        // Folded on a phone to its one-line strip; tap for the rest.
        lm.open = !document.body.classList.contains('compact-ui');
    }

    function saveMonitor() {
        try { localStorage.setItem(C.MONITOR_KEY, JSON.stringify({ card: lm.card, drill: lm.drill })); } catch (e) { /* ignore */ }
    }

    function lmLaunch(shot, g, lie) {
        var b = state.world.ball, vh = Math.hypot(b.vx, b.vz);
        var yaw = Math.atan2(b.vx, b.vz);
        var dir = -(yaw - state.aim.yaw);          // + right: +yaw is left on screen
        dir = Math.atan2(Math.sin(dir), Math.cos(dir));
        lm.rec = {
            club: state.club, v: Math.hypot(vh, b.vy), vy: b.vy, vh: vh,
            dir: dir, yaw: yaw, aim: state.aim.yaw,
            bite: b.bite || 0, curl: state.world.spin || 0, topped: !!shot.topped,
            frac: state.aim.power / state.club.power,
            y0: b.y, apex: 0, t: 0, hang: 0, land: null, prev: null,
            read: g && g.read || null, gate: g && !g.read ? g : null,
            shape: (g && g.shapeName) || shapeNow(),
            lie: lie ? P.lieOf(lie.pad, state.world.hole) : null,
            path: [[0, 0]], n: 0
        };
    }

    function lmTrack(dt) {
        var r = lm.rec, w = state.world, b = w.ball;
        // Every fourth tick, for the drawing of the flight.
        if (++r.n % 4 === 0) r.path.push([Math.hypot(b.x - w.origin.x, b.z - w.origin.z), b.y - r.y0]);
        if (r.hang) return;
        r.t += dt;
        r.apex = Math.max(r.apex, b.y - r.y0);
        if (w.firstLand) {
            r.hang = r.t;
            r.land = r.prev || { vy: -b.vy, vh: Math.hypot(b.vx, b.vz) };
        } else {
            r.prev = { vy: b.vy, vh: Math.hypot(b.vx, b.vz) };
        }
    }

    // The record so far, measured: at the landing, or when the ball has stopped.
    function lmMeasure(r, w) {
        var o = w.origin, b = w.ball, fl = w.firstLand;
        // Sideways off the aim line, and off the line the ball started on; + right.
        function across(p, yaw) { return -(Math.cos(yaw) * (p.x - o.x) - Math.sin(yaw) * (p.z - o.z)); }
        r.total = Math.hypot(b.x - o.x, b.z - o.z);
        // Holed on the full (a drive at the 200 m pin): it never landed, so
        // all of it was carry and it flew until it dropped.
        r.carry = fl ? Math.hypot(fl.x - o.x, fl.z - o.z) : w.sunk ? r.total : 0;
        r.offline = across(b, r.aim);
        r.curve = fl ? across(fl, r.yaw) : w.sunk ? across(b, r.yaw) : 0;
        if (!fl) { r.hang = w.sunk ? r.t : 0; r.land = w.sunk ? r.prev : null; }
        r.scale = G3.distance.scale(w.hole);
        return G3.monitor.measure(r);
    }

    function lmFinish(w) {
        var r = lm.rec;
        if (!r || !state.course.isRange) return;
        var M = G3.monitor, m = finishStats(w);
        lm.last = m;
        lm.tips = M.coach(m, { read: r.read, gate: r.gate, shape: r.shape, lie: r.lie });
        lm.verdict = lm.drill ? M.shotById(lm.drill).check(m) : null;
        var keep = !m.topped && r.frac >= 0.5 && !(r.read && r.read.junk) && r.shape === 'straight';
        M.gapAdd(lm.card, m, keep);
        saveMonitor();
        lm.tab = 'shot';
        drawMonitor();
    }

    /* ── ball stats ───────────────────────────────────────────────────────

       The same numbers out on the course (the owner, 2026-12-22: "a button
       on the ui … to see some cool ball stats like in a trackman", instead
       of the tag that rode on the rolling ball and twitched with it). A
       plate at the left edge, always in the same place: the button, and
       under it the figures pinned to the screen. They come up at the first
       touchdown. What only the stopped ball knows (total, side) is a dash
       until then, written once, so nothing on screen counts along with the
       ball.

       Every long hole, any club but the putter: a putt's length is right
       there in front of you. Pressing the plate opens the panel with every
       number; ticking one there pins it. How many may be is monitor.js
       PIN_MAX, by the size of the screen. */
    var stats = { m: null, path: null, live: false, key: null, pins: null };
    var statsBig = window.matchMedia ? window.matchMedia('(min-width: 700px) and (min-height: 560px)') : null;

    function pinMax() { return G3.monitor.PIN_MAX[statsBig && statsBig.matches ? 'big' : 'small']; }

    function statPins() {
        if (!stats.pins) {
            var raw = null;
            try { raw = JSON.parse(localStorage.getItem(C.PINS_KEY) || 'null'); } catch (e) { /* ignore */ }
            stats.pins = G3.monitor.pins(raw);
        }
        return G3.monitor.pins(stats.pins, pinMax());
    }

    function pinStat(k) {
        var was = statPins();
        stats.pins = G3.monitor.togglePin(was, k, pinMax());
        try { localStorage.setItem(C.PINS_KEY, JSON.stringify(stats.pins)); } catch (e) { /* ignore */ }
        drawStats();
    }

    // A strike: measured if it is one of ours, and the last one's figures gone.
    function measureShot(shot, g, lie) {
        lm.rec = null;
        stats.live = false;
        if (sim || demo || auto || !G3.longHole(state.world.hole) || state.club.id === 'putter') return;
        lmLaunch(shot, g, lie);
    }

    function finishStats(w) {
        var r = lm.rec;
        lm.rec = null;
        if (!r) return null;
        stats.m = lmMeasure(r, w);
        r.path.push([r.total, w.ball.y - r.y0]);
        stats.path = r.path;
        stats.live = true;
        if (!$('stats-pad').hidden) drawStats();
        return stats.m;
    }

    // A new hole: the pinned figures go, the panel keeps the last shot.
    function clearStats() { lm.rec = null; stats.live = false; }

    // Asked every frame; the page is touched only when an answer changes.
    function syncStats() {
        var el = $('shot-stats'), w = state && state.world;
        if (!w) return;
        /* The stroke card says carry and total too, once the ball has come
           to rest under it. */
        if (!$('swing-card').hidden && w.firstLand && w.origin && !w.moving) {
            cardShot(G3.distance.said(Math.hypot(w.firstLand.x - w.origin.x, w.firstLand.z - w.origin.z), w.hole),
                G3.distance.said(Math.hypot(w.ball.x - w.origin.x, w.ball.z - w.origin.z), w.hole));
        }
        var on = !demo && !sim && !auto && !state.course.isRange && G3.longHole(w.hole);
        var landed = !!(lm.rec && w.firstLand), show = on && (landed || stats.live);
        var key = on + '|' + (show ? (landed ? 'land' : 'rest') + statPins().join() : '');
        if (key === stats.key) return;
        stats.key = key;
        el.hidden = !on;
        var M = G3.monitor, list = show ? statPins() : [];
        el.classList.toggle('has', list.length > 0);
        if (!show) { $('shot-stats-list').innerHTML = ''; return; }
        var m = landed ? lmMeasure(Object.assign({}, lm.rec), w) : stats.m;
        $('shot-stats-list').innerHTML = M.tiles(m).filter(function (t) { return list.indexOf(t.k) >= 0; }).map(function (t) {
            var wait = landed && M.AT_REST[t.k];
            return '<span class="ss-row"><i>' + t.label + '</i><b>' + (wait ? '–' : esc(t.value) + (t.unit ? '<small>' + t.unit + '</small>' : '')) + '</b></span>';
        }).join('');
        if (!$('swing-card').hidden && laneSide()) placeSwingCard();     // it stands under this plate
    }

    function toggleStatsPad(open) {
        var pad = $('stats-pad');
        if (open === undefined) open = pad.hidden;
        if (open && !$('style-pad').hidden) toggleStylePad(false);
        if (open && !$('quality-pad').hidden) toggleQualityPad(false);
        pad.hidden = !open;
        ['shot-stats', 'btn-stats'].forEach(function (id) { $(id).setAttribute('aria-expanded', open ? 'true' : 'false'); });
        if (open) drawStats();
    }

    function drawStats() {
        var M = G3.monitor, m = stats.m, on = statPins(), max = pinMax(), full = on.length >= max;
        var focus = document.activeElement && document.activeElement.getAttribute('data-pin');
        stats.key = null;
        $('stats-sub').textContent = m ? 'Last shot · ' + m.clubName : 'Hit a full shot on a long course to fill these in.';
        $('stats-tiles').innerHTML = M.tiles(m || M.measure({})).map(function (t) {
            var pinned = on.indexOf(t.k) >= 0;
            return '<label class="stat-tile' + (pinned ? ' on' : '') + (full && !pinned ? ' full' : '') + '">' +
                '<input type="checkbox" data-pin="' + t.k + '"' + (pinned ? ' checked' : '') + (full && !pinned ? ' disabled' : '') + '>' +
                '<span>' + t.label + '</span><b>' + (m ? esc(t.value) + (t.unit ? '<small>' + t.unit + '</small>' : '') : '–') + '</b></label>';
        }).join('');
        $('stats-says').textContent = 'Tick what stays on screen after a shot. ' + on.length + ' of ' + max + ' pinned' +
            (full ? ': untick one to swap.' : '.');
        Array.prototype.forEach.call($('stats-tiles').querySelectorAll('input'), function (box) {
            box.addEventListener('change', function () { pinStat(box.getAttribute('data-pin')); });
            if (box.getAttribute('data-pin') === focus) box.focus({ preventScroll: true });
        });
        drawFlight(m);
    }

    /* The flight from the side: the height is stretched to twice its size, or
       a drive is a line. Lit in the air, dim along the ground. */
    function drawFlight(m) {
        var svg = $('stats-flight'), show = !!(m && m.flew && stats.path);
        svg.toggleAttribute('hidden', !show);
        if (!show) return;
        var W = 320, H = 74, pad = 6, s = G3.distance.scale({ longGame: true });
        var pts = stats.path.map(function (p) { return [p[0] * s, p[1] * s]; });
        var far = 1, lo = 0, hi = 1;
        pts.forEach(function (p) { far = Math.max(far, p[0]); lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); });
        var k = Math.min((W - 2 * pad) / far, (H - 2 * pad) / (2 * (hi - lo)));
        var left = (W - far * k) / 2;
        function at(p) { return (left + p[0] * k).toFixed(1) + ',' + (H - pad - (p[1] - lo) * 2 * k).toFixed(1); }
        var i = 0;
        while (i < pts.length - 1 && pts[i][0] < m.carry) i++;
        $('sf-air').setAttribute('points', pts.slice(0, i + 1).map(at).join(' '));
        $('sf-run').setAttribute('points', pts.slice(i).map(at).join(' '));
        var land = at(pts[i]).split(','), end = at(pts[pts.length - 1]).split(',');
        attrs('sf-land', { cx: land[0], cy: land[1] });
        attrs('sf-end', { cx: end[0], cy: end[1] });
    }

    function syncMonitor() {
        var on = !!(state && state.course && state.course.isRange) && !demo;
        $('lm').hidden = !on;
        $('stage').classList.toggle('lm-on', on);
        if (!on) $('stage').classList.remove('lm-open');
        if (on) drawMonitor();
    }

    function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

    function drawMonitor() {
        var M = G3.monitor, el = $('lm');
        if (!el || el.hidden) return;
        el.classList.toggle('open', lm.open);
        // The stroke card would sit on the open panel; the panel says it all.
        $('stage').classList.toggle('lm-open', !!lm.open);
        $('lm-toggle').setAttribute('aria-expanded', lm.open ? 'true' : 'false');
        var m = lm.last;
        // The strip: the four numbers anyone asks first.
        $('lm-strip').innerHTML = m
            ? '<b>' + m.carry.toFixed(0) + '</b> carry · <b>' + m.total.toFixed(0) + '</b> total · <b>' +
              M.thousands(m.spin) + '</b> rpm · <b>' + m.launch.toFixed(0) + '°</b>'
            : 'Hit a ball';
        var tabs = $('lm-tabs');
        tabs.innerHTML = '';
        [['shot', 'Last shot'], ['drill', 'Practise'], ['bag', 'My bag']].forEach(function (t) {
            var bt = document.createElement('button');
            bt.type = 'button';
            bt.className = 'lm-tab' + (lm.tab === t[0] ? ' on' : '');
            bt.setAttribute('role', 'tab');
            bt.setAttribute('aria-selected', lm.tab === t[0] ? 'true' : 'false');
            bt.textContent = t[1];
            bt.addEventListener('click', function () { bt.blur(); lm.tab = t[0]; drawMonitor(); });
            tabs.appendChild(bt);
        });
        var body = $('lm-pane'), html = '';
        if (lm.tab === 'shot') {
            if (!m) {
                html = '<p class="lm-note">Every ball is measured here — speed, launch, spin, height, carry, curve — ' +
                       'and the coach says why it flew like that. Pick a shot under <b>Practise</b> to learn how to drag it.</p>';
            } else {
                html = '<div class="lm-club">' + esc(m.clubName) + (lm.drill ? ' <span>· practising ' + esc(M.shotById(lm.drill).name) + '</span>' : '') + '</div>';
                html += '<div class="lm-tiles">' + M.tiles(m).map(function (t) {
                    return '<div class="lm-tile' + (t.big ? ' big' : '') + '" data-k="' + t.k + '"><span>' + t.label +
                           '</span><b>' + esc(t.value) + '<i>' + t.unit + '</i></b></div>';
                }).join('') + '</div>';
                if (lm.verdict) html += '<p class="lm-verdict ' + (lm.verdict.ok ? 'good' : 'bad') + '">' +
                    (lm.verdict.ok ? '✓ ' : '✗ ') + esc(lm.verdict.says) + '</p>';
                html += '<ul class="lm-tips">' + lm.tips.map(function (t) {
                    return '<li class="' + t.tier + '">' + esc(t.text) + '</li>';
                }).join('') + '</ul>';
            }
        } else if (lm.tab === 'drill') {
            html = '<div class="lm-shots">' + M.SHOTS.map(function (s) {
                return '<button type="button" class="lm-shot' + (lm.drill === s.id ? ' on' : '') + '" data-shot="' + s.id + '">' +
                       '<i aria-hidden="true">' + s.icon + '</i>' + esc(s.name) + '</button>';
            }).join('') + '</div>';
            var s = lm.drill ? M.shotById(lm.drill) : null;
            if (!s) {
                html += '<p class="lm-note">Pick a shot. The coach tells you how to drag it, what the monitor should show, and checks every ball against it.</p>';
            } else {
                var club = clubFor(s);
                html += '<p class="lm-what">' + esc(s.what) + '</p>';
                if (styleLive() === 'swipe') {
                    html += '<div class="lm-h">How to drag it</div>' + dragPic(s.id) + '<ol class="lm-drag">' +
                        s.drag.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ol>';
                } else {
                    html += '<div class="lm-h">How to play it</div><p class="lm-what">' + esc(s.meter) + '</p>';
                }
                html += '<div class="lm-h">The monitor should show</div><p class="lm-what">' + esc(s.want) + '</p>';
                if (club && club !== state.club) {
                    html += '<button type="button" class="lm-take" data-club="' + club.id + '">Take the ' + esc(club.name) + '</button>';
                }
                html += '<button type="button" class="lm-stop">Stop practising</button>';
            }
        } else {
            var rows = M.gapRows(lm.card);
            if (!rows.length) {
                html = '<p class="lm-note">Your average carry and total with each club builds up here as you hit full, straight shots — ' +
                       'so out on the course you know which club goes how far.</p>';
            } else {
                var far = rows[0].total || 1;
                html = '<table class="lm-gap"><thead><tr><th>Club</th><th>Carry</th><th>Total</th><th></th></tr></thead><tbody>' +
                    rows.map(function (r) {
                        return '<tr><td>' + esc(r.name) + '</td><td>' + r.carry.toFixed(0) + ' m</td><td>' + r.total.toFixed(0) +
                               ' m</td><td class="lm-bar"><i style="width:' + Math.round(r.carry / far * 100) + '%"></i><i class="roll" style="width:' +
                               Math.round((r.total - r.carry) / far * 100) + '%"></i><em>' + r.n + '</em></td></tr>';
                    }).join('') + '</tbody></table>' +
                    '<button type="button" class="lm-stop lm-reset">Clear my bag</button>';
            }
        }
        body.innerHTML = html;
        Array.prototype.forEach.call(body.querySelectorAll('.lm-shot'), function (bt) {
            bt.addEventListener('click', function () {
                bt.blur();
                lm.drill = lm.drill === bt.getAttribute('data-shot') ? null : bt.getAttribute('data-shot');
                lm.verdict = null;
                saveMonitor();
                drawMonitor();
            });
        });
        var take = body.querySelector('.lm-take');
        if (take) take.addEventListener('click', function () {
            take.blur();
            var c = bag().filter(function (x) { return x.id === take.getAttribute('data-club'); })[0];
            if (c && state.phase === 'aim') pickClub(c);
            drawMonitor();
        });
        var stop = body.querySelector('.lm-stop:not(.lm-reset)');
        if (stop) stop.addEventListener('click', function () { stop.blur(); lm.drill = null; lm.verdict = null; saveMonitor(); drawMonitor(); });
        var reset = body.querySelector('.lm-reset');
        if (reset) reset.addEventListener('click', function () { reset.blur(); lm.card = {}; saveMonitor(); drawMonitor(); });
    }

    // The club a drill wants: the one in hand if it will do, else its first.
    function clubFor(s) {
        if (state.club && s.need.indexOf(state.club.id) >= 0) return state.club;
        var b = bag(), i, j;
        for (i = 0; i < s.need.length; i++) for (j = 0; j < b.length; j++) if (b[j].id === s.need[i]) return b[j];
        return null;
    }

    /* The drag, drawn: a thumb's path from the press, down, and back up —
       straight, bowed right (draw) or left (fade), stopped short (spin),
       started below the line (low). */
    function dragPic(id) {
        var up = 'M30 18 L30 70', back = 'M30 70 L30 12', note = '';
        if (id === 'draw') back = 'M30 70 Q48 41 30 12';
        else if (id === 'fade') back = 'M30 70 Q12 41 30 12';
        else if (id === 'spin') { back = 'M30 70 L30 30'; note = '<circle cx="30" cy="30" r="3.5" class="stop"/>'; }
        else if (id === 'bomb') up = 'M30 18 L30 86';
        else if (id === 'low') up = 'M30 31 L30 83';        // pressed a quarter of a pull below the line
        var low = id === 'bomb' ? 86 : id === 'low' ? 83 : 70, press = id === 'low' ? 31 : 18;
        back = back.replace('M30 70', 'M30 ' + low);
        /* A thumb plays the drag over and over (the owner: "would be cool if
           they were animated"): down the pull at an even pace, a beat at the
           bottom, then back up two to three times quicker, as the steps say,
           and a moment's rest before the next. The motion is one path, the
           pull and the swipe joined, with keyPoints set by each part's
           length so the two speeds come out right; a curve is counted a
           tenth longer than its chord. */
        var top = +back.split(' ').pop();
        var pull = low - press, swipe = (low - top) * (back.indexOf('Q') >= 0 ? 1.1 : 1);
        var f = (pull / (pull + swipe)).toFixed(3);
        var motion = up + ' ' + back.replace(/^M\S+ \S+ /, '');
        var thumb = '<circle r="5" class="thumb"><animateMotion dur="2.6s" repeatCount="indefinite" calcMode="linear"' +
            ' keyPoints="0;' + f + ';' + f + ';1;1" keyTimes="0;0.45;0.55;0.72;1" path="' + motion + '"/>' +
            '<animate attributeName="opacity" dur="2.6s" repeatCount="indefinite" values="0;1;1;1;0;0" keyTimes="0;0.05;0.72;0.78;0.86;1"/></circle>';
        return '<svg class="lm-pic" viewBox="0 0 60 96" aria-hidden="true">' +
            '<line x1="8" y1="18" x2="52" y2="18" class="start"/>' +
            (id === 'bomb' ? '<line x1="14" y1="70" x2="46" y2="70" class="line"/>' : '') +
            '<path d="' + up + '" class="down"/>' +
            '<path d="' + back + '" class="upw"/>' +
            '<circle cx="30" cy="' + press + '" r="4" class="press"/>' + note + thumb + '</svg>';
    }

    /* ── the swing gate ─────────────────────────────────────────────────────

       Everything the gate needs from the game is here: opening it, ticking it
       on the frame, pressing it, and saying what happened. The gate itself
       (swing.js) knows none of this — it is arithmetic over a plain object,
       which is what lets tests.html cover it without a browser. */
    var gate = null;

    function openGate(over) {
        gate = SW.start(deckHard(SW.shapeOver(shapeNow(), over)));
        gate.shape = shapeNow() !== 'straight' ? shapeNow() : null;
        if (offDeck() && !SW.assisted()) gate.mult = C.DECK.MULT;
        A.tick(0.5);
        $('power-track').classList.add('gate');
        $('gate').hidden = false;
        $('gate-zone').style.left = ((gate.mark - gate.win) * 100).toFixed(2) + '%';
        $('gate-zone').style.width = (gate.win * 200).toFixed(2) + '%';
        $('gate-name').textContent = gate.shape
            ? 'Strike in the green — ' + SHAPE_SAYS[gate.shape].toLowerCase()
            : 'Strike in the green';
        syncGate();
        syncSwing();
    }

    function closeGate() {
        gate = null;
        arc = needle = null;
        $('power-track').classList.remove('gate');
        $('gate').hidden = true;
        syncSchoolStep();
    }

    function pressGate() {
        if (!gate) return;
        SW.press(gate);
        strike(gate);
    }

    function tickGate(dt) {
        if (!gate) return;
        SW.tick(gate, dt);
        if (gate.done) { strike(gate); return; }
        syncGate();
    }

    function syncGate() {
        if (!gate) return;
        var m = $('gate-mark');
        m.style.left = (gate.pos * 100).toFixed(2) + '%';
        // Green while the marker is on its way to the zone or inside it;
        // once it is past, the chance has gone and the zone says so.
        $('gate').classList.toggle('live', gate.pos <= gate.mark + gate.win);
        syncSchoolStep();
    }

    /* What the strike was, in the fewest words that are still an answer. The
       ball is about to say the rest of it. */
    function sayStrike(g) {
        // The touch swing says it all on its card (showSwingCard).
        if (g.read) return;
        if (g.shape) { sayShape(g); return; }
        if (g.swipe || g.arc || g.needle) { saySwipe(g); return; }
        if (g.perfect) { toast('Pure strike. Full power, on line.'); return; }
        var a = Math.abs(g.off);
        var side = g.off < 0 ? 'left' : 'right';
        var when = g.off < 0 ? 'early' : 'late';
        if (!g.struck) toast('No strike. The swing ran out.', 'bad');
        else if (a < 0.34) toast('A bit ' + when + '. Ball goes a bit ' + side + '.');
        else if (a < 0.75) toast('Too ' + when + '. Ball curves ' + side + '.');
        else toast('Much too ' + when + '. Ball goes far ' + side + '.', 'bad');
    }

    /* ── shot shaping ───────────────────────────────────────────────────────

       Draw, fade, backspin or topped — whichever of them the club in hand can
       play (CONFIG `shapes`; swing.js `shape` for what each does to the ball,
       and why each one has to be struck). There is no picker for them any
       more: the ball with a dot above the meter, and the bigger ball it opened
       to move the dot on ("Where do you hit it?"), came out on the owner's
       request. On the touch swing a draw or a fade is swung — the bow of the
       swipe — and so is backspin, by letting go at three quarters; every
       other shot is struck straight. */
    var SHAPE_SAYS = { straight: 'Straight', draw: 'Draw', fade: 'Fade', backspin: 'Backspin', topped: 'Topped' };

    /* On the touch swing backspin is not picked, it is swung: let go at about
       three quarters of the way back up (swing.js `swipeSpin`). */
    function shapesOf(club) {
        var list = (club || state.club).shapes || [];
        if (styleLive() === 'swipe') list = list.filter(function (n) { return n !== 'backspin'; });
        return ['straight'].concat(list);
    }

    /* On the range, the shot being practised sets the shape there is no
       longer a picker for (the owner: "the topped shot doesn't exist"). The
       meter has no bow, no let-go and nowhere to start low, so the draw, the
       fade, the spinner and the low shot are set for it; on the touch swing
       all four are swung. */
    var DRILL_SHAPE = { low: 'topped', draw: 'draw', fade: 'fade', spin: 'backspin' };
    function drillShape() {
        if (!state || !state.course || !state.course.isRange || !lm.drill) return null;
        var want = DRILL_SHAPE[lm.drill];
        if (!want || styleLive() === 'swipe') return null;
        return (state.club.shapes || []).indexOf(want) >= 0 ? want : null;
    }

    function shapeNow() {
        if (!state) return 'straight';
        var d = drillShape();
        if (d) return d;
        var s = state.aim.shape || 'straight';
        return shapesOf().indexOf(s) >= 0 ? s : 'straight';
    }

    function setShape(name) {
        if (!state) return;
        state.aim.shape = SW.SHAPES.indexOf(name) >= 0 ? name : 'straight';
    }

    /* A shaped strike says what happened to the shape, because that is what
       was asked for: clean, over-cooked or under-cooked, in that shape's own
       words. */
    var SHAPE_MISS = {
        draw: ['Too much curve. Ball hooks left.', 'Too little curve. Ball stays right.'],
        fade: ['Too little curve. Ball stays left.', 'Too much curve. Ball slices right.'],
        backspin: ['Thin strike. No spin.', 'Thin strike. No spin.'],
        topped: ['Too low.', 'Too high.']
    };

    function sayShape(g) {
        if (g.perfect) { toast(SHAPE_SAYS[g.shape] + '. Good strike.', 'good'); return; }
        if (!g.struck) { toast('No strike. The swing ran out.', 'bad'); return; }
        var a = Math.abs(g.off);
        var said = SHAPE_MISS[g.shape][g.off < 0 ? 0 : 1];
        toast(a < 0.34 ? 'Almost. ' + said : said, a < 0.75 ? undefined : 'bad');
    }

    /* ── swing styles ───────────────────────────────────────────────────────

       Four ways to hit the ball, on trial, picked from "Swing" in ☰ — on
       every course, or on the long game and the range only (`tune.where`):

         meter    drag the bar, press Swing; past the white line the gate.
         swipe    pull down from the ball, swipe up through it (swing.js).
         arc      three presses on a dial: start, set the power, strike.
         needle   pull down to load, let go, tap while a needle is central.

       The arithmetic of each is swing.js's, and every one of them ends as a
       gate-shaped object handed to `strike`, so the push, the pull, the bend
       and the shapes are the same whichever way the ball was hit. This is the
       thumb and the pictures. The space bar plays the meter's way on the two
       that are gestures, and drives the arc and the needle's tap. */
    var STYLES = ['meter', 'swipe', 'arc', 'needle'];
    var STYLE_INFO = {
        meter:  { icon: '\u25AD', name: 'Meter', says: 'Drag the bar. Press Swing. Past the white line, strike in the green zone.' },
        swipe:  { icon: '\uD83D\uDC46', name: 'Touch swing', says: 'Pull down. Swipe up through the ball. For backspin, let go at ¾.' },
        arc:    { icon: '\u25E0', name: 'Arcade', says: 'Tap three times: start, set the power, strike when the needle comes back.' },
        needle: { icon: '\u2194', name: 'Needle', says: 'Pull down. Let go. Tap when the needle is in the middle.' }
    };
    /* The touch swing is the game's swing (the owner's call). The other three
       stay, behind dev mode — ?dev=1 turns it on and ?dev=0 off, and the
       choice is kept — and a round struck with any of them is not recorded
       (`finishRound`): a record is a claim about the one swing everyone plays. */
    var dev = (function () {
        var m = /[?&]dev=([01])/.exec(location.search || '');
        try {
            if (m) localStorage.setItem(C.DEV_KEY, m[1]);
            return localStorage.getItem(C.DEV_KEY) === '1';
        } catch (e) { return !!m && m[1] === '1'; }
    })();
    var styleWanted = (function () {
        try {
            var v = localStorage.getItem(C.STYLE_KEY);
            return STYLES.indexOf(v) >= 0 ? v : 'swipe';
        } catch (e) { return 'swipe'; }
    })();
    /* ── simulation speed (Dev menu) ──

       How fast a shot is watched against the clock, one number for the long
       game and one for mini golf. The shot itself is the same shot at any
       speed: only the clock it is shown on moves. The sliders apply while dev
       mode is on; off, it is CONFIG's LONG_PLAYBACK and MINI_PLAYBACK. Kept in storage so a
       speed being tried survives a reload. */
    var simSpeed = (function () {
        var v = null;
        try { v = JSON.parse(localStorage.getItem(C.SIM_SPEED_KEY) || 'null'); } catch (e) { v = null; }
        return v && typeof v === 'object' ? v : {};
    })();
    function simSpeedDefault(kind) {
        return G3.SIZES[kind].playback;
    }
    function simSpeedOf(kind) {
        var v = +simSpeed[kind];
        return dev && v >= C.SIM_SPEED.MIN && v <= C.SIM_SPEED.MAX ? v : simSpeedDefault(kind);
    }
    function playback(hole) {
        return simSpeedOf(G3.sizes(hole).kind) * (state && state.nearShot && G3.realHole(hole) ? C.REAL_NEAR_PACE : 1);
    }
    function setSimSpeed(kind, v) {
        if (v == null) delete simSpeed[kind]; else simSpeed[kind] = v;
        try { localStorage.setItem(C.SIM_SPEED_KEY, JSON.stringify(simSpeed)); } catch (e) { /* no storage */ }
    }
    /* ── touch swing settings ──

       What the touch swing reads and how hard, picked in the Swing panel so
       the owner can try them and say which is fun (swing.js says what each
       one does). `where` is for every style: the long game only, or every
       course. Kept as one JSON key; anything missing or unknown in it falls
       back to CONFIG.SWIPE.DEFAULT. */
    var TUNE_ROWS = [
        { key: 'assist', label: 'Easy strike', opts: [['off', 'Off'], ['on', 'On']] },
        { key: 'hand', label: 'Golfer', opts: [['right', 'Righty'], ['left', 'Lefty']] },
        { key: 'club', label: 'Club side', opts: [['auto', 'Auto'], ['left', 'Left'], ['right', 'Right']] },
        { key: 'pad', label: 'Swing pad', opts: [['left', 'Left'], ['centre', 'Centre'], ['right', 'Right']] },
        { key: 'where', label: 'Courses', opts: [['all', 'Every course'], ['long', 'Long game']] },
        { key: 'feel', label: 'Line', opts: [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']] },
        { key: 'timing', label: 'Timing', opts: [['off', 'Off'], ['tempo', 'Tempo'], ['rhythm', 'Even'], ['snap', 'Snap']] },
        { key: 'shapes', label: 'Swipe shapes', opts: [['off', 'Off'], ['on', 'Curve to bend']] }
    ];
    var TUNE_SAYS = {
        assist: { off: 'Full rules. A miss costs more past 100% and on the green.',
                  on: 'Easy rules. Misses cost less. No extra cost past 100%.' },
        hand: { right: 'A right-handed golfer: a push goes right, a draw curves left.',
                left: 'A left-handed golfer: a push goes left, a draw curves right. The ball still goes the way your thumb goes.' },
        club: { auto: 'Right-handed clubs, or left-handed ones for a lefty or with the swing pad on the left.',
                left: 'Right-handed clubs: the club leans left.',
                right: 'Left-handed clubs: the club leans right.' },
        pad: { left: 'The swing pad on the left of the screen.',
               centre: 'The swing pad in the middle, over the ball.',
               right: 'The swing pad on the right of the screen.' },
        where: { all: 'Use this swing on all courses.',
                 long: 'Use this swing on the long game and the range only.' },
        feel: { easy: 'You can lean about 10°. It is still straight.',
                normal: 'You can lean about 6°. More goes off line.',
                hard: 'You can lean less than 2°.' },
        timing: { off: 'Only the line counts.',
                  tempo: 'Pull down slowly (as slow as you like), swipe up about 2–3× quicker — quicker for a big shot. Too slow loses distance; too quick makes any lean or curve bigger. Past 100%, quick and straight goes furthest.',
                  rhythm: 'Swipe up at the speed you pulled down. Not too fast, not too slow.',
                  snap: 'Swipe up in about 0.2 seconds.' },
        shapes: { off: 'A curved swipe is a bad swipe.',
                  on: 'Curve the swipe right for a draw. Curve it left for a fade.' }
    };
    var tune = (function () {
        var raw = {};
        try { raw = JSON.parse(localStorage.getItem(C.TUNE_KEY) || '{}') || {}; } catch (e) { raw = {}; }
        var out = {};
        TUNE_ROWS.forEach(function (r) {
            var ok = r.opts.some(function (o) { return o[0] === raw[r.key]; });
            out[r.key] = ok ? raw[r.key] : C.SWIPE.DEFAULT[r.key];
        });
        /* The whole set is saved whenever any one row is touched, so a
           stored `pad` was usually never chosen at all — it was the old
           centre default riding along with a change to the line or the
           timing. Only a pad somebody picked (on the ☰ menu's Swing pad tile, or its row
           here) outlives a change of default. */
        out.padPicked = raw.padPicked === true;
        if (!out.padPicked) out.pad = C.SWIPE.DEFAULT.pad;
        /* Tempo became the default in v1.333.0, and the old default, rhythm,
           rides along in every saved set whether anybody picked it or not —
           so it is moved on once. Picked again after that, it stays. */
        if (raw.timing === 'rhythm' && raw.tempoSeen !== true) out.timing = 'tempo';
        out.tempoSeen = true;
        return out;
    })();

    function setTune(key, value) {
        tune[key] = value;
        if (key === 'pad') tune.padPicked = true;
        if (key === 'pad') syncPadNow();
        SW.setAssist(tune.assist === 'on');
        try { localStorage.setItem(C.TUNE_KEY, JSON.stringify(tune)); } catch (e) { /* ignore */ }
        if ((key === 'hand' || key === 'club' || key === 'pad') && G3.bag && G3.bag.address) G3.bag.address.setHand(clubRight());
        syncStyle();
        A.tick(0.4);
        $('tune-says').textContent = key === 'shapes' ? sides(TUNE_SAYS[key][value]) : TUNE_SAYS[key][value];
    }

    /* ── a lefty ──

       Everything the touch swing reads and says is a right-hander's: early
       is a pull and goes left, a bow to the right is a draw. A lefty is that
       game in a mirror, held at the two edges: the swipe is mirrored about
       where the thumb went in before swing.js reads it (`swipeStrike`), and
       the shot it makes is mirrored about the aim before it is launched
       (`strike`, `g.lefty`). The ball still goes the way the thumb went —
       drift left and it goes left — but for a lefty that is a push, and the
       swipe bowed left that starts it left and brings it back is a draw. In
       between nothing knows: so every word that names a side on screen is
       swapped on the way out (`sides`), and push, pull, draw and fade are
       left alone because they are already the golfer's. */
    function lefty() { return tune.hand === 'left'; }
    /* Which hand the clubs are made for (bag.js `setHand`). Left for a lefty,
       and for anybody with the swing pad on the left (the owner, 2026-12-23:
       "Make them left if you change the position of the touch swing area"),
       unless Club side picks. Only the models: the shot is the Golfer row's. */
    function clubRight() { return tune.club === 'auto' ? lefty() || tune.pad === 'left' : tune.club === 'right'; }
    var SIDE_SWAP = { left: 'right', right: 'left', Left: 'Right', Right: 'Left', LEFT: 'RIGHT', RIGHT: 'LEFT' };
    function sides(text) {
        if (!lefty() || !text) return text;
        return String(text).replace(/\b(left|right|Left|Right|LEFT|RIGHT)\b/g, function (w) { return SIDE_SWAP[w]; });
    }

    function buildTune() {
        var box = $('tune-rows');
        TUNE_ROWS.forEach(function (r) {
            var row = document.createElement('div');
            row.className = 'tn-row';
            row.dataset.key = r.key;
            row.innerHTML = '<span class="tn-label">' + r.label + '</span>';
            var seg = document.createElement('div');
            seg.className = 'tn-seg';
            seg.setAttribute('role', 'group');
            seg.setAttribute('aria-label', r.label);
            r.opts.forEach(function (o) {
                var b = document.createElement('button');
                b.type = 'button';
                b.dataset.key = r.key;
                b.dataset.value = o[0];
                b.textContent = o[1];
                b.addEventListener('click', function () { setTune(r.key, o[0]); });
                seg.appendChild(b);
            });
            row.appendChild(seg);
            box.appendChild(row);
        });
    }

    /* The ☰ menu's Swing pad tile: the pad's three places in turn (the lane's
       own ⇆ button went in v1.269.0 at the owner's ask). */
    var PAD_NEXT = { right: 'centre', centre: 'left', left: 'right' };
    var PAD_SAY = { left: 'Pad: left', centre: 'Pad: middle', right: 'Pad: right' };
    var PAD_WORD = { left: 'left', centre: 'middle', right: 'right' };
    // The word under the ☰ menu's Swing pad tile: where the pad stands now.
    function syncPadNow() {
        if ($('pad-now')) $('pad-now').textContent = PAD_WORD[tune.pad] || 'right';
    }
    function movePad() {
        setTune('pad', PAD_NEXT[tune.pad] || 'right');
        toast(PAD_SAY[tune.pad]);
    }

    function syncTune() {
        Array.prototype.forEach.call(document.querySelectorAll('#tune-rows button'), function (b) {
            var on = tune[b.dataset.key] === b.dataset.value;
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
    }

    var swipe = null;        // the lane gesture in progress
    var arc = null;          // the arc, while its needle is moving
    var needle = null;       // the needle, while it is sweeping
    var styleSaid = '';      // what the overlays were last synced for

    // The style that hits *this* shot: the one picked, where the trial runs.
    function styleLive() {
        if (!state || !state.course) return 'meter';
        // Outside dev mode it is the touch swing, everywhere.
        if (!dev) return 'swipe';
        if (styleWanted === 'meter') return 'meter';
        if (state.course.isRange || tune.where === 'all') return styleWanted;
        var c = G3.courseById(holeRef(state.holeIndex).id) || state.course;
        return c.group === 'long' ? styleWanted : 'meter';
    }

    // Is this shot the player's to hit, right now?
    function styleOpen() {
        return !!(state && state.phase === 'aim' && !gate && !demo && !sim);
    }

    function pickStyle(name) {
        if (STYLES.indexOf(name) < 0) return;
        styleWanted = name;
        try { localStorage.setItem(C.STYLE_KEY, name); } catch (e) { /* ignore */ }
        arc = needle = null;
        if (swipe) endSwipe();
        toggleStylePad(false);
        syncStyle();
        syncSchool();
        syncMonitor();
        A.tick(0.5);
        toast(STYLE_INFO[name].name + (name !== 'meter' && styleLive() === 'meter'
            ? '. Set Courses to all courses to use it here.' : '. ' + STYLE_INFO[name].says) +
            (name !== 'swipe' ? ' Rounds with it are not recorded.' : ''));
    }

    function buildStylePad() {
        var list = $('style-list');
        STYLES.forEach(function (name) {
            var info = STYLE_INFO[name];
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'st-opt';
            b.dataset.style = name;
            b.innerHTML = '<span class="st-icon" aria-hidden="true">' + kindIcon(name, info.icon) + '</span>' +
                '<span class="st-text"><b>' + info.name + '</b><small>' + info.says + '</small></span>';
            b.addEventListener('click', function () { pickStyle(name); });
            list.appendChild(b);
        });
    }

    function toggleStylePad(open) {
        var pad = $('style-pad');
        if (open === undefined) open = pad.hidden;
        if (open && $('quality-pad') && !$('quality-pad').hidden) toggleQualityPad(false);
        if (open && !$('stats-pad').hidden) toggleStatsPad(false);
        pad.hidden = !open;
        $('btn-style').setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) syncStyle();
    }

    /* Everything on screen that depends on the style: the chip, the body's
       classes (the stylesheet hides Swing and freezes the meter from those),
       and which of the three overlays is up. */
    function syncStyle() {
        var live = styleLive(), open = styleOpen();
        var lane = live === 'swipe' || live === 'needle';
        var shown = dev ? styleWanted : 'swipe';
        $('btn-style').classList.toggle('on', dev && shown !== 'swipe');
        $('style-now').textContent = STYLE_INFO[shown].name + (dev ? ' (dev)' : '');
        /* Outside dev mode the panel is the touch swing's settings and
           nothing else: no list of styles, and no "which courses" row,
           since the touch swing is played everywhere. */
        /* The other styles and where they apply are dev settings, and live in
           the Dev menu (openDev) since v1.213.0; this pad is the touch
           swing's for everyone. */
        $('style-pad').classList.remove('dev');
        $('style-list').hidden = true;
        $('st-sub').textContent = dev && styleWanted !== 'swipe' ? 'Dev: ' + STYLE_INFO[styleWanted].name + ' is on (Dev menu). Not recorded.' : 'Settings for the touch swing.';
        Array.prototype.forEach.call(document.querySelectorAll('#tune-rows .tn-row'), function (row) {
            if (row.dataset.key === 'where') row.hidden = true;
        });
        if ($('dev-styles') && $('dev-menu').classList.contains('show')) syncDevSwing();
        Array.prototype.forEach.call($('style-list').children, function (b) {
            b.classList.toggle('on', b.dataset.style === styleWanted);
            b.setAttribute('aria-pressed', b.dataset.style === styleWanted ? 'true' : 'false');
        });
        syncTune();
        document.body.classList.toggle('lane-swing', lane);
        document.body.classList.toggle('arc-swing', live === 'arc');
        $('swipe-hint').textContent = live === 'needle' ? 'Pull · let go · tap' : 'Pull down · swipe up';
        $('swipe-cue').textContent = live === 'needle' ? 'Pull down, let go' : 'Pull down, swipe up';

        // Not over the map: there a finger aims (the owner, 2026-12-22: "remove
        // the swing touch area from the overview"), and #map-done leads back.
        var showLane = lane && open && !needle && !mapUp();
        if (!showLane && swipe) endSwipe();
        $('swipe').hidden = !showLane;
        if (showLane) placeLane();
        if (!(live === 'arc' && open)) arc = null;
        $('arc').hidden = !(live === 'arc' && open);
        if (!$('arc').hidden) { placeArc(); drawArc(); }
        if (!(live === 'needle' && open)) needle = null;
        $('needle').hidden = !needle;
        if (needle) {
            // The fan stands where the ball is, which is where the lane began.
            $('needle-dial').style.top = Math.round($('stage').getBoundingClientRect().height * 0.46 - 150) + 'px';
            drawNeedle();
        }
        styleSaid = styleKey();
    }

    // What syncStyle last drew for, so the cheap check in syncSwing can tell
    // whether anything has changed without touching the layout.
    function styleKey() {
        // Whether the bag is up, too: the lane is narrowed off where the bag
        // stands (`laneWidth`), and there is no bag on the first frames or
        // while the flyover has it put away.
        return styleWanted + styleLive() + styleOpen() + !!arc + !!needle + mapUp() + tune.where +
            !!(G3.bag && G3.bag.state.rig && G3.bag.state.rig.visible);
    }

    /* The lane (the touch swing and the needle's pull) runs from a little
       below the middle of the stage down to the top of the controls: that is
       where the ball sits on the screen from the seat behind it, so the thumb
       starts on the ball and pulls back off it. */
    function placeLane() {
        var lane = $('swipe');
        var stage = $('stage').getBoundingClientRect();
        var ctl = document.querySelector('.controls .ctl-row').getBoundingClientRect();
        /* A phone's lane starts a little higher (v1.361.2, the owner: "make
           the touch area a bit bigger … still a bit too easy, especially on
           long shots"): a taller lane is a longer pull for a full swing
           (`swipeLength`), and a longer thumb stroke is harder to keep on
           its line. */
        var touchLandscape = laneSmall() && stage.width > stage.height;
        var top = Math.round(stage.height * (touchLandscape ? 0.30 : laneSmall() ? 0.40 : 0.43));
        var bottom = Math.round(ctl.top - stage.top - 34);
        /* On a phone it stops short of the controls (the owner, v1.180.0: "a
           bit smaller on mobile"). The pull is measured off the lane's height
           (`swipeLength`), so this is a slightly shorter pull for a full
           swing as well as a smaller box — the line is an angle and does not
           care. Never under 120px, the floor it always had. */
        var height = Math.max(120, bottom - top);
        if (laneSmall()) height = Math.max(120, Math.round(height * LANE_SHORT));
        var pad = tune.pad;
        // The bag goes to the corner the pad has left free (bag.js `setSide`).
        if (G3.bag && G3.bag.setSide) G3.bag.setSide(pad === 'left' ? 1 : -1);
        document.body.classList.toggle('bag-right', pad === 'left');
        if (pad === 'left' || pad === 'right') {
            /* To one side (the Swing pad setting): its natural width, a small
               margin off the edge, and on a wide screen no further out than
               a thumb would reach for. Where it meets the bag it stops short
               above it rather than narrowing — though since v1.215.0 the bag
               goes to the other corner from a pad at the side, so that is
               only a very narrow screen. */
            var w = laneNatural(stage), M = 14, reach = 360;
            var cx = pad === 'right'
                ? Math.min(stage.width - M - w / 2, stage.width / 2 + reach)
                : Math.max(M + w / 2, stage.width / 2 - reach);
            var bag = G3.bag && G3.bag.screenBox && R.state.camera
                ? G3.bag.screenBox(R.state.camera, stage.width / Math.max(1, stage.height)) : null;
            if (bag && bag.right * stage.width + LANE_GAP > cx - w / 2 && bag.left * stage.width - LANE_GAP < cx + w / 2 &&
                bag.top * stage.height < top + height) {
                height = Math.max(120, Math.round(bag.top * stage.height - LANE_GAP - top));
            }
            lane.style.left = Math.round(cx) + 'px';
            lane.style.width = Math.round(w) + 'px';
        } else {
            lane.style.left = '';
            lane.style.width = laneWidth(stage, top, height) || '';
        }
        lane.classList.toggle('pad-left', pad === 'left');
        lane.style.top = top + 'px';
        lane.style.height = height + 'px';
        if (!swipe) drawSwipe();
    }

    /* A phone, or anything held in the hand: the same test the view row
       folds on (`viewCtlOpenByDefault`), and the same one style.css narrows
       `.swipe` under. */
    var LANE_SHORT = 1;      // 0.82 until v1.208.0 ("make the touch box bigger"), 0.95 until v1.361.2 ("bigger" again)
    function laneSmall() {
        return !!(window.matchMedia && window.matchMedia('(max-width: 640px), (pointer: coarse)').matches);
    }

    /* A tablet: everything is a size up (the end of style.css, whose test
       this is), and the stroke card fits in the pad. */
    function laneBig() {
        return !!(window.matchMedia && window.matchMedia('(pointer: coarse) and (min-width: 700px) and (min-height: 560px)').matches);
    }

    /* A tablet on its side: the pad has one edge of the screen and the other is
       empty but for Stats and the bag, so the stroke card and the coach's
       bubble go there (the owner, 2026-12-22, on an iPad: "the shot info
       should be on top left here"). */
    function laneSide() {
        var st = $('stage');
        return laneBig() && st.clientWidth > st.clientHeight;
    }

    // The lane's width before the bag has its say; style.css's `.swipe`.
    function laneNatural(stage) {
        if (laneBig()) return Math.min(stage.width * 0.44, 360);
        return laneSmall() ? Math.min(stage.width * 0.56, 280) : Math.min(stage.width * 0.64, 290);
    }

    /* On a phone held upright the lane's lower corner stood over the bag:
       the stylesheet's width (72% of the stage, at most 300px) is about the
       middle of the screen less the two corners, and the bag *is* the left
       corner. A press there already goes to the bag (`onSwipeDown`), but a
       dashed box drawn across the clubs reads as one thing on top of
       another, and the part of the lane over the bag's hit boxes was lane
       that did not swing. So where the two would meet the lane narrows,
       evenly, until it clears the bag (bag.js `screenBox`) by a small gap —
       never below LANE_MIN, still a comfortable thumb's width either side of
       the ball. Returns a CSS width, or nothing to leave the stylesheet's.
       On a phone the lane is narrow enough already that it mostly clears the
       bag by itself, and the floor there is most of the lane's own width
       rather than a number wider than the lane. */
    var LANE_MIN = 200, LANE_GAP = 10;
    function laneWidth(stage, top, height) {
        var bag = G3.bag && G3.bag.screenBox && R.state.camera
            ? G3.bag.screenBox(R.state.camera, stage.width / Math.max(1, stage.height)) : null;
        if (!bag) return null;
        var natural = laneNatural(stage);
        var bagTop = bag.top * stage.height, bagRight = bag.right * stage.width;
        if (bagTop >= top + height) return null;               // the bag is below the lane
        var left = (stage.width - natural) / 2;
        if (bagRight + LANE_GAP <= left) return null;           // already clear
        return Math.round(Math.max(Math.min(LANE_MIN, Math.round(natural * 0.85)), stage.width - 2 * (bagRight + LANE_GAP))) + 'px';
    }

    // How far a pull may go: the whole meter is the lane plus the run down
    // over the controls, so a thumb that started low still has room.
    function swipeLength() {
        var r = $('swipe').getBoundingClientRect();
        return Math.max(140, r.height * 1.05);
    }

    /* Where the meter starts, on screen. It used to start wherever the thumb
       went in, so the scale — and the pin's flag on it — moved with the
       press, and a press half way down the lane put the full swing below the
       bottom of it (the owner: "too hard… I don't know if you should move the
       target depending on the start of the thumb"). Now the scale stands
       still at the top of the lane: press anywhere, pull down to the flag.
       The strike is crossing back over the top of that scale (`onSwipeDown`).
       And it stands still sideways too (v1.208.0, the owner again: "don't
       move the target depending on where you start"): the guide, the ticks
       and the flag are drawn down the middle of the lane, not down the
       column the thumb went in on. The band across the start used to follow
       the bottom of the pull, and slid away from a pull taken back at a slant
       ("don't know if I want the target to move when you do this"). Now it
       stands on the guide too, and it is the *swipe* that is drawn there: its
       trail starts on the guide wherever the thumb went in, so the pad still
       takes a press anywhere and the picture is the line it is judged on
       (swing.js `swipeAim`). */
    var SCALE_TOP = 18;
    function swipeBase() {
        return $('swipe').getBoundingClientRect().top + SCALE_TOP;
    }

    function onSwipeDown(e) {
        var live = styleLive();
        /* A swing whose release never arrived must not lock the pad: until
           v1.452.3 it stayed "held", and every later press was turned away
           here, through a restart and all (an iPhone, after its first shot).
           A primary press means the glass was empty an instant ago (`onDown`),
           and one that has been silent this long is no finger mid-swing. */
        if (swipe && swipe.id !== e.pointerId &&
            (e.isPrimary || performance.now() - swipe.heard > SWIPE_LOST)) dropSwipe();
        if (swipe || (live !== 'swipe' && live !== 'needle') || !styleOpen() || needle) return;
        if (e.button !== undefined && e.button > 0) return;
        /* The lane is a box over the canvas, and on a short phone screen (an
           iPhone, with Safari's bars taking their share) its lower corner
           stands over the top of the bag. A press there that lands on the bag
           is a press on the bag: handed to the canvas, whose own pointer
           capture then brings the rest of the gesture with it. */
        // Not through the stroke card, which on a phone is drawn over the bag.
        var onCard = $('swing-card').contains(e.target);
        // Across the screen from the pad it is only a card: a press puts it away.
        if (onCard && laneSide()) { e.preventDefault(); e.stopPropagation(); hideSwingCard(); return; }
        if (!onCard && R.pickAt && R.pickAt(ndcX(e), ndcY(e))) { onDown(e); return; }
        e.preventDefault();
        e.stopPropagation();
        try { $('swipe').setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        beginSwipe(e);
    }

    // A swing begun at the press `e`: on the pad, or just over it (`overPad`).
    function beginSwipe(e) {
        stopSwingDemo();
        var now = (e.timeStamp > 0 ? e.timeStamp : performance.now()) / 1000;
        /* The strike line is the top of the scale, not where the thumb went
           in (the owner, v1.375.1, a press half way down the lane: "doesn't
           this become weird if you start all the way back here?"). It used
           to be the press, so a thumb put down at 140 m and pulled to 180 m
           struck by flicking 40 m back up — a full shot off a twitch, timed
           on a stroke a tenth of the lane long, with the band sat in the
           middle of the ticks. Now every swing goes up through the same
           line, wherever it was started; `press` is kept for the timing. */
        var base = swipeBase();
        swipe = {
            id: e.pointerId, x0: e.clientX, y0: base, press: e.clientY, len: swipeLength(), base: base,
            low: { x: e.clientX, y: e.clientY, t: now }, through: false, full: false,
            last: { x: e.clientX, y: e.clientY, t: now }, pts: [[e.clientX, e.clientY, now]],
            up: [], needle: styleLive() === 'needle', heard: performance.now()
        };
        /* With the stroke card up the pad's scale is put away and a press
           anywhere on it is the next swing, so no start is a wrong one. */
        swipe.contact = $('swipe').classList.contains('carded') ? null : contactOf(e.clientY, base);
        setPower(0);
        hideSwingCard();
        hideToast();             // what the last one did wrong stood over the pin
        $('swipe').classList.add('held');
        drawSwipe();
    }

    function onSwipeMove(e) {
        if (!swipe || e.pointerId !== swipe.id) return;
        e.preventDefault();
        swipe.heard = performance.now();
        /* Every sample the browser has, not one per frame: the timing and the
           bow are read off them, and a fast swipe is three frames long. The
           event's own timestamps are on the same clock as performance.now. */
        var list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
        if (!list || !list.length) list = [e];
        for (var i = 0; i < list.length && swipe; i++) swipeSample(list[i]);
        if (swipe) drawSwipe();
    }

    function swipeSample(ev) {
        var x = ev.clientX, y = ev.clientY, prev = swipe.last;
        var t = (ev.timeStamp > 0 ? ev.timeStamp : performance.now()) / 1000;
        swipe.last = { x: x, y: y, t: t };
        swipe.pts.push([x, y, t]);
        if (swipe.pts.length > 400) { swipe.pts.shift(); swipe.lowI = Math.max(0, (swipe.lowI || 0) - 1); }
        if (swipe.needle) {
            // The needle's pull is only the power, and it can be trimmed both
            // ways until the thumb lets go.
            swipe.low = { x: swipe.x0, y: Math.max(swipe.press, y), t: t };
            loadFromPull(y);
            clubFollows(y);
            return;
        }
        if (y >= swipe.low.y) {
            // Still going back: the meter follows the thumb down.
            swipe.low = { x: x, y: y, t: t };
            swipe.lowI = swipe.pts.length - 1;
            swipe.through = false;
            swipe.up = [[x, y]];
            loadFromPull(y);
        } else {
            swipe.up.push([x, y]);
            if (swipe.low.y - y > C.SWIPE.TURN_PX) swipe.through = true;
        }
        clubFollows(y);
        if (swipe.through && y <= swipe.y0) {
            // Where it came back over the start line, between the last two
            // samples — a fast swipe crosses it between frames.
            var f = prev.y !== y ? (prev.y - swipe.y0) / (prev.y - y) : 1;
            f = Math.max(0, Math.min(1, f));
            swipeStrike({ x: prev.x + (x - prev.x) * f, y: swipe.y0, t: prev.t + (t - prev.t) * f });
        }
    }

    /* The club behind the ball goes where the thumb goes: back as it comes
       down, and down again as it comes up (bag.js `address`). */
    function clubFollows(y) {
        if (!G3.bag || !G3.bag.address) return;
        var depth = swipe.low.y - swipe.y0;
        var up = swipe.needle || depth <= 0 ? 0 : (swipe.low.y - y) / depth;
        var plane = SW.swipePlane({ x: swipe.x0, y: swipe.press }, swipe.low, lefty());
        G3.bag.address.swing(state.aim.power / state.club.power, up, plane);
    }

    function loadFromPull(y) {
        setPower(meterPower(SW.swipeLoad(y - swipe.base, swipe.len)));
        if (tutor === TUTOR_SWING) syncTutor();
        var full = state.aim.power >= state.club.power;
        if (full !== swipe.full) { swipe.full = full; A.tick(full ? 0.9 : 0.4); }
    }

    function onSwipeUp(e) {
        if (!swipe || e.pointerId !== swipe.id) return;
        var pulled = state.aim.power >= minPower(), wasNeedle = swipe.needle;
        if (wasNeedle && pulled && e.type === 'pointerup') {
            endSwipe();
            startNeedle();
            return;
        }
        /* Let go on the way back up, short of the start: a backspin strike,
           if the club has loft and the thumb got far enough (SWIPE.SPIN_AT).
           Most spin at about three quarters of the way. Anything else is no
           shot, and the meter empties so nothing half-loaded is left lying on
           it for Swing to find. */
        if (!wasNeedle && pulled && swipe.through && e.type === 'pointerup' && (state.club.loft || 0) > 0) {
            var depth = swipe.low.y - swipe.y0;
            var at = depth > 0 ? (swipe.low.y - e.clientY) / depth : 0;
            if (SW.swipeSpin(at) >= 0) {
                var now = (e.timeStamp > 0 ? e.timeStamp : performance.now()) / 1000;
                swipeStrike({ x: e.clientX, y: e.clientY, t: now }, at);
                return;
            }
        }
        endSwipe();
        setPower(0);
        if (pulled && !wasNeedle) {
            toast((state.club.loft || 0) > 0
                ? 'No shot. Swipe up past the top line, or let go at ¾ for backspin.'
                : 'No shot. Swipe up past the top line.');
        }
    }

    /* The pull is off with no shot played: the finger is gone and nobody said
       so, or the page or the hole went away under it. */
    var SWIPE_LOST = 1500;
    function dropSwipe() {
        if (!swipe) return;
        endSwipe();
        setPower(0);
    }

    function endSwipe() {
        $('swipe').classList.remove('held');
        swipe = null;
        if (G3.bag && G3.bag.address) G3.bag.address.rest();
        drawSwipe();
    }

    /* The driver anywhere but the tee is the hardest swing in the bag
       (CONFIG.DECK). The tee is where the hole put it, as runKind reads it;
       the range is all tee. */
    function offDeck() {
        if (!state || !state.club || state.club.id !== 'driver' || state.course.isRange) return false;
        var hole = state.world.hole, b = state.world.ball;
        return Math.abs(b.x - hole.tee.x) + Math.abs(b.z - hole.tee.z) >= 0.5;
    }

    function deckHard(over) {
        return offDeck() ? SW.deckOver(over) : over;
    }

    /* A club's forgiveness off clean turf (e.g. 3 Wood's `fairwayTol`): on
       fairway or tee it widens the straight-line corridor so a fairway wood
       is easier to hit straight than a 5 iron; out of rough, beach or sand
       it plays plain. */
    function clubTolMult() {
        if (!state || !state.club || !state.club.fairwayTol) return 1;
        var hole = state.world.hole, b = state.world.ball;
        var onTee = state.course.isRange || (Math.abs(b.x - hole.tee.x) + Math.abs(b.z - hole.tee.z) < 0.5);
        return (onTee || lieKind() === 'fairway') ? state.club.fairwayTol : 1;
    }

    // `upTo` is set for a backspin strike: how far back up the thumb let go.
    function swipeStrike(cross, upTo) {
        var sw = swipe;
        if (state.aim.power < minPower()) {
            endSwipe();
            askForPower();
            return;
        }
        var picked = shapeNow() !== 'straight' ? shapeNow() : null;
        var over = deckHard(SW.shapeOver(picked, P.overdraw(state.aim.power, state.club.power)));
        // A shape picked on the ball wins; otherwise a bowed swipe may draw
        // one, if the club can bend and the setting is on.
        var bendable = (state.club.shapes || []).filter(function (n) { return n === 'draw' || n === 'fade'; });
        // A lefty's swipe, read as the right-hander's it mirrors (`sides`).
        var flip = lefty();
        function mx(x) { return flip ? 2 * sw.x0 - x : x; }
        function mp(p) { var q = p.slice(); q[0] = mx(p[0]); return q; }
        function mo(o) { return { x: mx(o.x), y: o.y, t: o.t }; }
        var isLong = G3.longHole(state.world.hole);
        var isPutt = (state.club.loft || 0) < 9 * Math.PI / 180;
        var fracNow = state.aim.power / state.club.power;
        var isChip = isLong && !isPutt && ((state.club.loft || 0) >= C.SWIPE.CHIP.LOFT_DEG * Math.PI / 180 || fracNow < C.SWIPE.CHIP.FRAC_MAX);
        var read = SW.swipeRead({
            pts: sw.pts.map(mp), x0: sw.x0, y0: sw.y0, press: sw.press, low: mo(sw.low), cross: mo(cross), upTo: upTo,
            through: sw.up.concat([[cross.x, cross.y]]).map(mp)
        }, {
            over: over, feel: tune.feel, timing: tune.timing,
            frac: fracNow,
            rawOver: P.overdraw(state.aim.power, state.club.power),
            putt: isPutt,
            longGame: isLong,
            chip: isChip,
            contact: sw.contact,
            shapes: !picked && tune.shapes === 'on' && bendable.length ? bendable : null,
            deck: offDeck(),
            tolMult: clubTolMult()
        });
        var g = SW.swipeGate(read);
        g.lefty = flip;
        g.shape = picked || (read.shape && read.shape.name) || null;
        var frac = state.aim.power / state.club.power;
        var tier = (SW.grade(g) || {}).tier;
        if (tutor === TUTOR_GOOD && (tier === 'good' || tier === 'great' || tier === 'perfect')) tutorSet(TUTOR_BAG);
        else if (tutor === TUTOR_SWING) tutorSet(TUTOR_GOOD);
        noteSwing(read, tier);
        shapeStruck(read);
        var drawn = sw.pts.map(function (p) { return [p[0], p[1]]; }).concat([[cross.x, cross.y]]);
        endSwipe();
        strike(g);
        showSwingCard(read, frac, drawn, sw);
    }

    /* ── the swing card ──

       After a touch swing, a card over the controls says why the ball went
       where it did: the swipe drawn small against a straight line and the lean
       that was forgiven, and a line for each thing that was read.

       It is the lesson, so it waits to be read: no timer. It goes when it is
       tapped, or the course is (`onUp`), when the next swing starts, or when the hole changes — and it
       fades (`fadeSwingCard`) the moment the ball drops or the player starts
       aiming the next one, a drag on the course or a nudge of ‹ ›. By then it
       has been read or it is not going to be, and left up it sat over the
       flag for the whole of the next putt. It used to be a small corner card
       gone after five seconds, which was usually before the ball had stopped
       and always before anyone had read it. */

    function showSwingCard(read, frac, drawn, sw) {
        var card = $('swing-card');
        fillSwingRows(read, frac);
        var gr = SW.grade(SW.swipeGate(read));
        $('sc2-grade').textContent = sides(gr.word);
        $('sc2-grade').className = 'sc2-grade ' + gr.tier;
        /* The club, and — once the ball has come down (`syncStats`) — how
           far it carried and how far it went (the owner, v1.434.0). */
        $('sc2-club').textContent = state.club.name;
        $('sc2-run').hidden = true;
        cardRun = null;
        cardSwipe = { pts: drawn, sw: sw, read: read };
        clearTimeout(cardFade);
        card.setAttribute('data-card', cardKind());
        card.hidden = false;
        card.classList.remove('show', 'fading');
        void card.offsetWidth;
        card.classList.add('show');
        placeSwingCard();
        tagBarsAt = 0;
        drawCardSwipe();
    }

    function fillSwingRows(read, frac) {
        $('sc2-rows').innerHTML = SW.swipeReport(read, { frac: frac }).map(function (r) {
            // A bar for every reading; a line that is not one (the lie) has none.
            var bar = r.score === null || r.score === undefined ? '<i class="sc2-bar none"></i>'
                : '<i class="sc2-bar"><i style="width:' + Math.round(Math.max(0.04, r.score) * 100) + '%"></i></i>';
            return '<li class="' + r.tier + '"><b>' + r.what + '</b>' + bar + '<span>' + sides(r.says) + '</span></li>';
        }).join('');
        placeSwingCard();
    }

    /* On the swipe pad (style.css `.swing-card`): it is a child of the lane, so
       it goes where the lane goes and there is nothing to measure. It used to
       hang at the top of the course under the topbar, where on a phone it
       covered the aim marker and the line the player was about to read — the
       owner (v1.431.0): "it looks so busy and you don't see where you aiming".
       The lane wears `carded` while it is up, which puts the pad's scale and cue
       away; a touch on the pad is `onSwipeDown`, which puts the card away and
       draws the scale back. */
    /* On a phone the pad is narrow, so the card breaks out of it: the full
       width of the stage less a margin, standing at the foot of the screen
       (the owner, v1.434.0: "widen it on mobile so it's the full screen …
       bottom of screen is better"). Measured off the lane, whose child it
       is; a lane put away (the ball in flight) measures nothing, so the
       ResizeObserver on the lane calls this again when it comes back. */
    var CARD_MAX = 360;
    function placeSwingCard() {
        var card = $('swing-card'), lane = $('swipe');
        if (card.hidden) return;
        // Beside the pad and not on it, the pad keeps its scale.
        var side = laneSide();
        lane.classList.toggle('carded', !side);
        var lr = lane.getBoundingClientRect();
        if (!lr.width) { caddieSeat(null); return; }
        if (side) {
            lane.classList.remove('roomy');
            caddieSeat(null);
            seatCardAside(card, lr);
            return;
        }
        $('stage').classList.remove('stats-away');
        card.style.top = card.style.width = '';
        seatSwingCard(card, lr);
        caddieSeat(card);
        // Room over the card for the pad's own "Press here" (style.css).
        lane.classList.toggle('roomy', card.offsetTop >= 100);
    }
    /* On the side the pad is not, under Stats. Where that would reach the bag
       (an iPad with Safari's bars on it) the plate stands down for as long as
       the card is up: carry and total are on both. */
    function seatCardAside(card, lr) {
        var lane = $('swipe'), st = $('stage').getBoundingClientRect(), M = 10, GAP = 8, w = Math.min(CARD_MAX, st.width * 0.36);
        var x = lr.left + lr.width / 2 > st.left + st.width / 2 ? M : st.width - M - w;
        card.style.right = card.style.bottom = 'auto';
        card.style.width = Math.round(w) + 'px';
        card.style.left = Math.round(st.left + x - lr.left - lane.clientLeft) + 'px';
        var bag = G3.bag && G3.bag.screenBox && R.state.camera
            ? G3.bag.screenBox(R.state.camera, st.width / Math.max(1, st.height)) : null;
        var foot = bag && bag.left * st.width < x + w && bag.right * st.width > x ? bag.top * st.height : st.height - 60;
        function top() { tagBarsAt = 0; return barsFoot(x, x + w, st.height) + GAP; }
        $('stage').classList.remove('stats-away');
        var y = top();
        if (y + card.offsetHeight > foot) { $('stage').classList.add('stats-away'); y = top(); }
        card.style.top = Math.round(st.top + y - lr.top - lane.clientTop) + 'px';
    }
    // The caddie companion sits on top of the card, which stands where it was (bag.js `placeCaddie`).
    function caddieSeat(card) {
        if (!G3.bag || !G3.bag.caddie) return;
        if (!card) { G3.bag.caddie.seat(null); return; }
        var st = $('stage').getBoundingClientRect(), r = { left: card.offsetLeft, top: card.offsetTop }, lr = $('swipe').getBoundingClientRect();
        // By its place in the lane, not its own rect: it slides in.
        r.left += lr.left - st.left; r.top += lr.top - st.top;
        G3.bag.caddie.seat({ left: 2 * r.left / st.width - 1, right: 2 * (r.left + card.offsetWidth) / st.width - 1, top: 1 - 2 * r.top / st.height });
    }
    function seatSwingCard(card, lr) {
        // Not on a tablet, where that was a band across the screen and the bag
        // for a few short lines (the owner: "don't need to be full width on
        // large screen").
        if (!laneSmall() || laneBig()) { card.style.left = card.style.right = card.style.bottom = ''; return; }
        /* A phone on its side is wide too: there it stops at CARD_MAX, on the
           pad's side of the screen, and leaves the ball in sight. */
        var st = $('stage').getBoundingClientRect(), M = 10;
        var w = st.width > 600 ? CARD_MAX : st.width - 2 * M;
        var x = Math.max(st.left + M, Math.min(st.right - M - w, lr.left + lr.width / 2 - w / 2));
        card.style.left = Math.round(x - lr.left) + 'px';
        card.style.right = Math.round(lr.right - (x + w)) + 'px';
        card.style.bottom = Math.round(lr.bottom - (st.bottom - M)) + 'px';
    }

    // Carry and total on the card, written once each time they change.
    var cardRun = null;
    function cardShot(carry, total) {
        var text = carry + '|' + total;
        if (text === cardRun) return;
        cardRun = text;
        $('sc2-carry').textContent = carry;
        $('sc2-total').textContent = total;
        $('sc2-run').hidden = false;
        placeSwingCard();
    }

    function hideSwingCard() {
        clearTimeout(cardFade);
        $('swing-card').hidden = true;
        tagBarsAt = 0;
        $('swing-card').classList.remove('fading');
        $('swipe').classList.remove('carded', 'roomy');
        $('stage').classList.remove('stats-away');
        caddieSeat(null);
    }

    /* The same, eased out rather than cut. The toast's place under the card
       is given back straight away, so a message said during the fade does not
       land where the card was. */
    var cardFade = 0;
    function fadeSwingCard() {
        var card = $('swing-card');
        if (card.hidden || card.classList.contains('fading')) return;
        card.classList.add('fading');
        cardFade = setTimeout(hideSwingCard, 400);
    }

    /* The swipe, drawn to the height of the card, with the straight line from
       the bottom of the pull and the wedge of lean that counted as straight.
       The box is as tall as the words beside it, and has no size at all while
       the pad is away (the ball in flight), so the swipe is kept and drawn
       again whenever the box changes (the ResizeObserver on `sc2-pic`). One
       scale both ways, so an angle on the card is the angle that was swiped:
       a swipe too wide for the box is drawn shorter, not squashed. */
    var cardSwipe = null;
    function drawCardSwipe() {
        var pic = $('sc2-pic'), W = pic.clientWidth, H = pic.clientHeight, pad = 8;
        if (!cardSwipe || !W || !H) return;
        var pts = cardSwipe.pts, sw = cardSwipe.sw, read = cardSwipe.read;
        var lo = 0, hi = 0;
        pts.forEach(function (p) {
            lo = Math.min(lo, p[0] - sw.x0);
            hi = Math.max(hi, p[0] - sw.x0);
        });
        var depth = Math.max(1, sw.low.y - sw.y0);
        var k = Math.min((H - 2 * pad) / depth, (W - 2 * pad) / Math.max(1, hi - lo));
        var tall = depth * k;
        // The target stands mid-box, moved over only as far as a wide swipe needs.
        var mid = Math.max(pad - lo * k, Math.min(W - pad - hi * k, W / 2));
        function X(x) { return mid + (x - sw.x0) * k; }
        function Y(y) { return pad + (y - sw.y0) * k; }
        var line = pts.map(function (p) {
            return X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1);
        }).join(' ');
        /* The swipe twice: a dark casing under the coloured line, so it reads
           on sky, turf and snow now that the card has no plate behind it —
           and a dot where the thumb struck, which is the end the eye wants. */
        $('sc2-case').setAttribute('points', line);
        $('sc2-trail').setAttribute('points', line);
        var end = pts[pts.length - 1];
        attrs('sc2-end', { cx: end ? X(end[0]) : mid, cy: end ? Y(end[1]) : pad });
        var tol = SW.swipeTol(read.over, read.feel, read.putt, read.tolMult, read.longGame, read.chip), half = Math.tan(tol) * tall;
        $('sc2-cone').setAttribute('points', [X(sw.low.x), pad + tall, mid - half, pad, mid + half, pad].join(' '));
        attrs('sc2-ideal', { x1: X(sw.low.x), y1: pad + tall, x2: mid, y2: pad });
        $('sc2-svg').setAttribute('class', 'sc2-svg ' + (read.perfect ? 'good' : !read.junk && !(read.kink >= 0.4) && Math.abs(read.off) < 0.5 ? 'meh' : 'bad'));
    }

    /* What starting a swing at height `y` does to it (swing.js
       `swipeContact`). A putt has no such thing, nor the needle, and somebody
       still being taught the swing is let off. */
    function contactOf(y, base) {
        if (styleLive() !== 'swipe' || !state.club || (state.club.loft || 0) < 9 * Math.PI / 180 || typeof tutor === 'number') return null;
        return SW.swipeContact(y, base, swipeLength() * SW.markAt());
    }

    /* A press on the course just over the pad is an aim or a swing started
       high, and only the first of the drag can say which (the owner: "be a
       bit smart if you start above, and see if you want to move the aim left
       and right"). So it waits for TELL px: down, and clearly more down than
       across, is a swing from where the thumb went in; anything else is the
       aim it always was. */
    var TELL = 12, TELL_DOWN = 1.6;
    function overPad(x, y) {
        if (styleLive() !== 'swipe' || !styleOpen() || needle || swipe || mapUp() || R.cam.mode === 'flight') return false;
        var r = $('swipe').getBoundingClientRect();
        if (!r.width || x < r.left || x > r.right) return false;
        var up = r.top + SCALE_TOP - y;
        return up > 0 && up <= swipeLength() * SW.markAt() * C.SWIPE.CONTACT.REACH;
    }

    // The clean patch, "low shot" a quarter down, and the word for this press.
    function drawContact(s, x, y0, full, r) {
        var on = state && state.world && !!contactOf(y0, y0), K = C.SWIPE.CONTACT, half = K.CLEAN * full;
        $('sw-start').setAttribute('visibility', on && !s ? 'visible' : 'hidden');
        $('sw-low').setAttribute('visibility', on && !s ? 'visible' : 'hidden');
        attrs('sw-start', { x: x - 26, y: y0 - half, width: 52, height: 2 * half });
        attrs('sw-low', { x: x + 14, y: y0 + 0.25 * full + 4 });
        var c = s && s.contact ? s.contact.kind : 'clean', el = $('sw-contact');
        el.textContent = c === 'topped' ? 'Low shot' : c === 'duff' ? 'Too high: duff' : c === 'miss' ? 'Miss!' : '';
        el.setAttribute('class', 'sw-contact' + (c === 'topped' ? '' : ' bad'));
        // Over the thumb, wherever it went in.
        attrs('sw-contact', { x: x, y: Math.min(y0 - 16, s ? s.press - r.top - 40 : 0) });
    }

    /* The lane's picture: a guide down the middle, a tick
       at the full swing, and — once the club is
       coming back — a wedge showing how straight is straight enough. */
    function drawSwipe() {
        var lane = $('swipe');
        var r = lane.getBoundingClientRect();
        var s = swipe;
        var y0 = s ? s.y0 - r.top : 18;
        var len = s ? s.len : swipeLength();
        var top = s ? s.base - r.top : SCALE_TOP;      // the scale stands still (`swipeBase`)
        var sx = r.width / 2;                          // and down the middle, wherever the press
        var left = s ? s.x0 - sx : r.left;             // screen to pad: the press lands on the guide
        var fullY = top + len * SW.markAt();
        attrs('sw-guide', { x1: sx, y1: top, x2: sx, y2: top + len });
        attrs('sw-full', { x1: sx - 16, y1: fullY, x2: sx + 16, y2: fullY });
        /* Where to let go for backspin, once there is a pull to measure it on.
           On the guide, like the target: it goes down with the pull, since it
           is a share of the way back up, and never sideways. */
        /* And inside the lane, always. It used to be put away by drawing it
           at y = −99, but the SVG lets its drawing spill out of the box (the
           trail has to follow a thumb that leaves it), so "away" was a line
           and the word "spin" floating a hundred pixels over the lane, across
           the course and the stroke card. Now it is hidden when it is not
           wanted, and clamped to the lane when it is, with the word on
           whichever side of the tick has room. */
        var spinOn = !!(s && !s.needle && (state.club.loft || 0) > 0 && s.low.y - s.y0 > 30);
        var spinY = 0, spinX = sx;
        if (spinOn) {
            spinY = Math.max(8, Math.min(r.height - 8, s.low.y - r.top - C.SWIPE.SPIN_AT.IDEAL * (s.low.y - s.y0)));
        }
        var labelLeft = spinX + 24 + 34 > r.width;
        $('sw-spin').setAttribute('visibility', spinOn ? 'visible' : 'hidden');
        $('sw-spin-label').setAttribute('visibility', spinOn ? 'visible' : 'hidden');
        $('sw-spin-label').setAttribute('text-anchor', labelLeft ? 'end' : 'start');
        attrs('sw-spin', { x1: spinX - 18, y1: spinY, x2: spinX + 18, y2: spinY });
        attrs('sw-spin-label', { x: labelLeft ? spinX - 24 : spinX + 24, y: spinY + 4 });
        var cone = '';
        if (s && s.through) {
            var tx = s.low.x - left, ty = s.low.y - r.top;
            // The feel and the putt are the strike's own (`swipeStrike`): the
            // wedge used to be drawn at the default feel whatever was set.
            var half = Math.tan(laneTol()) * (ty - y0);
            cone = [tx, ty, sx - half, y0, sx + half, y0].join(' ');
        }
        $('sw-cone').setAttribute('points', cone);
        /* The trail in two: the pull in chalk, and the swipe up coloured by
           the band it is heading for, so a drift shows while it can still
           be saved rather than on the card afterwards. */
        var cut = s ? Math.min(s.pts.length, (s.lowI || 0) + 1) : 0;
        function pts(list) {
            return list.map(function (p) { return (p[0] - left).toFixed(1) + ',' + (p[1] - r.top).toFixed(1); }).join(' ');
        }
        $('sw-trail').setAttribute('points', s ? pts(s.pts.slice(0, cut)) : '');
        var up = s && !s.needle && s.through ? s.pts.slice(Math.max(0, cut - 1)) : [];
        $('sw-trail-up').setAttribute('points', up.length > 1 ? pts(up) : '');
        if (up.length > 1) {
            var last = up[up.length - 1];
            var zone = lineZone(SW.swipeAim(s.low, { x: last[0], y: last[1] }, s.x0, s.y0));
            $('sw-trail-up').setAttribute('class', 'sw-trail-up ' + zone);
        }
        $('swipe-cue').hidden = !!s;
        drawContact(s, sx, y0, len * SW.markAt(), r);
        drawScale(r, s, sx, y0, len, top);
    }

    /* ── the tutorial ──

       A first game is met by a coach: five short steps, one at a time, each
       stood beside the thing it is about and each moving on when the player
       does it — aim (the line turns), swing (a strike; while the thumb is
       pulled back it says what to do next), a good swing (a strike graded
       good or better), the bag (a club is changed), and where the settings
       are. "Got it" moves on without doing it, "Skip" ends it, and
       the Swing panel's "Show the tutorial again" starts it over on the next
       shot. The swing steps carry "Show me", which plays a ghost thumb down
       and up the swing pad (`playSwingDemo`). It is the touch swing's, so it
       only shows while the lane does. Someone who has played before — a
       saved round on this device — is not shown it unasked.

       After it, the same plate comes back as a swing tip when three swings
       in a row go off line (`noteSwing`): it names the fault the run of them
       shared and offers the demo again. "No more tips" stops them for good
       (`TIPS_KEY`).

       **Left alone, it goes away** (the owner, v1.439.0: "if you don't click
       the tutorial remove it for a while and try again for next round or if
       the player is idle for a while"). A bubble nobody answers is put away
       once it has been on screen long enough to read (`tutorReadMs`), or as
       soon as a shot is played past a step that is not about the swing. The
       step is kept, and comes back at the next round, or after TUTOR_IDLE
       with no press or key on an open shot — at most TUTOR_RETRIES times a
       round, so it does not blink at an empty chair, and never over the help
       finding the flag. A step done while it is away still counts. */
    var TUTOR_IDLE = 20000, TUTOR_RETRIES = 2, TUTOR_GLANCE = 1500;
    var tutorRest = 0;                  // when it was put away; 0 while it is not
    var tutorShown = 0, tutorSeen = 0;  // ms this line has been up, and the frame last counted
    var tutorTries = 0;                 // how often idling has brought it back this round
    var TUTOR_STEPS = 5;
    var TUTOR_SWING = 1, TUTOR_GOOD = 2, TUTOR_BAG = 3;
    var tutor = (function () {
        try {
            var v = localStorage.getItem(C.TUTOR_KEY);
            if (v === null) return localStorage.getItem(C.SAVE_KEY) !== null ? 'done' : 0;
            return v === 'done' ? 'done' : Math.max(0, Math.min(TUTOR_STEPS - 1, parseInt(v, 10) || 0));
        } catch (e) { return 'done'; }
    })();
    var tutorYaw = null, tutorSaid = '';

    function tutorSet(step) {
        tutor = step;
        tutorYaw = null;
        tutorSaid = '';
        tutorShown = 0;
        try { localStorage.setItem(C.TUTOR_KEY, String(step)); } catch (e) { /* ignore */ }
        // The first time the swing step comes up, show the swing as well as say it.
        if (step === TUTOR_SWING) tutorDemoDue = true;
        syncTutor();
    }

    function tutorNext() {
        if (tip && tip.lesson) {
            if (tip.step + 1 < tip.of) { shapingTip(tip.lesson, tip.step + 1); syncTutor(); return; }
            shapingLearnt(tip.lesson);
        }
        if (tip) { tipClose(); return; }
        tutorSet(tutor === 'done' || tutor >= TUTOR_STEPS - 1 ? 'done' : tutor + 1);
    }

    // Time to notice the bubble and read it through, unhurried.
    function tutorReadMs(text) { return 8000 + text.length * 60; }

    // Nobody answered: put it away for now. A swing tip is simply over.
    function tutorAway() {
        tutorShown = 0;
        if (tip) { tipClose(); return; }
        tutorRest = performance.now();
        stopSwingDemo();
        syncTutor();
    }

    // A shot played past a bubble that had been up long enough to see.
    function tutorPlayedPast() {
        if ($('coach').hidden || tutorShown < TUTOR_GLANCE) return;
        if (tip || (tutor !== TUTOR_SWING && tutor !== TUTOR_GOOD)) tutorAway();
    }

    // A new round, or being asked for, brings it back.
    function tutorWake() { tutorRest = tutorShown = tutorTries = 0; }

    /* One short line a step (the owner, 2026-12-22: "must be more concise and
       fewer words and bigger font and clearer buttons"). The why of it, the
       zoom and the grades are How to play's; the ghost swing shows the rest. */
    function tutorText() {
        if (tutor === 0) return 'Swipe left or right to aim.';
        if (tutor === TUTOR_SWING) {
            return swipe && !swipe.needle && state.aim.power >= minPower()
                ? 'Now swipe straight up!' : 'Pull down, then swipe straight up.';
        }
        if (tutor === TUTOR_GOOD) return 'Pull down slowly. Swipe up fast.';
        if (tutor === TUTOR_BAG) return 'Tap me to change club.';
        return 'Help and settings are in ☰.';
    }

    /* ── swing tips ──

       Three off-line swings in a row and the coach comes back with one line
       about the fault they shared — the line, a loop, the tempo — and "Show
       me". Shown once per run; after one, it keeps quiet for a while. */
    var TIPS_KEY = C.TIPS_KEY;
    var tipsOff = (function () {
        try { return localStorage.getItem(TIPS_KEY) === 'off'; } catch (e) { return false; }
    })();
    var badRun = [], tip = null, tipQuiet = 0, TIP_RUN = 3, TIP_QUIET = 6;

    function noteSwing(read, tier) {
        if (tutor !== 'done' || tipsOff) return;
        if (tipQuiet > 0) tipQuiet--;
        if (tier === 'off' || tier === 'bad') badRun.push(read); else badRun = [];
        if (badRun.length >= TIP_RUN && !tip && tipQuiet === 0) {
            tip = tipFor(badRun);
            badRun = [];
            tutorShown = 0;
            tutorSaid = '';
        }
    }

    // The fault most of the run shared, and what to do about it.
    function tipFor(reads) {
        var n = { start: 0, junk: 0, loop: 0, rushed: 0, lazy: 0, left: 0, right: 0 };
        reads.forEach(function (r) {
            if (r.junk) { n[r.junk.contact ? 'start' : 'junk']++; return; }
            if (r.kink) { n.junk++; return; }
            if (r.loop || r.curve) n.loop++;
            if (r.tempo && r.tempo.said === 'rushed' && r.tempo.amount) n.rushed++;
            if (r.tempo && r.tempo.said === 'lazy' && r.tempo.amount) n.lazy++;
            if (r.line) n[r.angle > 0 ? 'right' : 'left']++;
        });
        var best = 'line', most = 0;
        ['start', 'junk', 'loop', 'rushed', 'lazy'].forEach(function (k) { if (n[k] > most) { most = n[k]; best = k; } });
        if (n.left + n.right > most) best = 'line';
        var say = {
            start: 'Press on the marked patch, then pull down.',
            junk: 'One smooth stroke: straight down, straight up.',
            loop: 'Swipe up the same line you pulled down.',
            rushed: tune.timing === 'tempo' ? 'Swipe up a little slower.' : 'Swipe up as fast as you pull down.',
            lazy: tune.timing === 'tempo' ? 'Swipe up faster.' : 'Swipe up as fast as you pull down.',
            line: 'You lean ' + (n.right >= n.left ? 'right' : 'left') + '. Swipe straight up the dashed line.'
        }[best];
        return { text: sides(say) };
    }

    /* ── the shaping lesson ──

       Hoodoo Bend's own tutorial (the owner, v1.451.0: "have some kind of
       tutorial as well how to shape the shot (without over explaining and
       showing the exact draw trace before)"). The bag says how a swipe makes
       a ball bend and "Show me" plays a bowed swing; which way a hole wants
       it, and how much, is for the player to see. Two bubbles on the first
       bend, one each on the first shot that wants backspin and the first that
       has to stay low (courses.js `trick`).

       Each is learnt by "Got it" or by doing it (`shapeStruck`), and kept
       (`SHAPING_KEY`). Ignored, it goes away like any other bubble and is back
       on the next hole that asks for it. */
    var SHAPING = {
        bend: [
            { say: 'Curve your swipe up to bend the ball.', demo: 'bow' },
            { say: 'Curve left and the ball bends right.', demo: 'bow' }
        ],
        low: [
            { say: 'Start on “low shot” to keep the ball low.', demo: 'low' }
        ],
        spin: [
            { say: 'Let go early on the way up to stop the ball fast.', demo: 'spin' }
        ]
    };
    var shaping = { known: {}, hole: null, said: {} };
    try { shaping.known = JSON.parse(localStorage.getItem(C.SHAPING_KEY)) || {}; } catch (e) { /* ignore */ }

    function shapingKeep() {
        try { localStorage.setItem(C.SHAPING_KEY, JSON.stringify(shaping.known)); } catch (e) { /* ignore */ }
    }
    function shapingTip(kind, step) {
        var l = SHAPING[kind][step];
        tip = { text: l.say, demo: l.demo, lesson: kind, step: step, of: SHAPING[kind].length };
        tutorShown = 0;
        tutorSaid = '';
    }
    function shapingLearnt(kind) {
        shaping.known[kind] = true;
        shapingKeep();
    }
    // Asked every frame: is there a shot here the bag has not explained yet?
    function syncShaping() {
        var h = state && state.world && state.world.hole;
        if (!h || !h.trick) { if (tip && tip.lesson) tip = null; return; }
        if (shaping.hole !== h) { shaping.hole = h; shaping.said = {}; if (tip && tip.lesson) tip = null; }
        if (tip || tutor !== 'done' || demo || sim || state.phase !== 'aim' || state.flyPending || R.flying() || !tutorClear()) return;
        var leg = SW.trickLeg(h, state.world.ball);
        if (!leg) return;
        var kind = { backspin: 'spin', topped: 'low', straight: '' }[leg.shapes[0]];
        if (kind === undefined) kind = 'bend';
        if (!kind || shaping.known[kind] || shaping.said[kind]) return;
        shaping.said[kind] = true;
        shapingTip(kind, 0);
    }
    // A bend, or a ball let go early, struck on purpose: that is the lesson done.
    function shapeStruck(read) {
        var h = state.world.hole;
        if (!h || !h.trick || !read || read.junk) return;
        var kind = read.shape ? (read.shape.name === 'topped' ? 'low' : 'bend') : read.spin && read.spin.ask > 0 ? 'spin' : '';
        if (!kind || shaping.known[kind]) return;
        shapingLearnt(kind);
        if (tip && tip.lesson === kind) tipClose();
    }

    function tipClose() {
        tip = null;
        tipQuiet = TIP_QUIET;
        tutorSaid = '';
        syncTutor();
    }

    /* ── idle hints ──

       Somebody who sits on a shot without touching anything early in a
       visit gets a nudge: soft chevrons over the course saying swipe to aim
       (and pinch to zoom), and an arrow down and back up in the swing pad.
       Only for what they have not done yet this visit, only after
       HINT_WAIT of no presses or keys (a mouse drifting over the page is
       not a go at the game), and only for the first HINT_STROKES strokes of
       the visit, at most HINT_SHOWS times — so it is the start of a session
       and nothing after. Any press puts them away. They stand aside for the
       coach, except its aim step, which they point at. */
    var HINT_WAIT = 6000, HINT_SHOWS = 3, HINT_STROKES = 2;
    var hints = { did: { aim: false, swing: false, zoom: false }, strokes: 0, shows: 0,
                  quiet: performance.now(), up: '' };
    function hintDid(k) { hints.did[k] = true; }
    function hintPoke(e) {
        hints.quiet = performance.now();
        if (G3.bag && G3.bag.address) G3.bag.address.still();
        if (hints.up) showHints('');
        // A press on the flag help's own button has to find it still there.
        if (find.on && !(e && e.target === $('find-flag'))) findEnd();
    }
    function showHints(which) {
        hints.up = which;
        var aim = $('hint-aim'), lane = $('swipe');
        aim.hidden = which.indexOf('aim') < 0;
        $('hint-zoom').hidden = hints.did.zoom;
        lane.classList.toggle('hinting', which.indexOf('swing') >= 0);
        if (!aim.hidden) {
            // Over the course, above the pad: the middle of what can be dragged.
            var stage = $('stage').getBoundingClientRect(), lr = lane.getBoundingClientRect();
            var top = lane.offsetWidth ? lr.top - stage.top - aim.offsetHeight - 24 : stage.height * 0.35;
            aim.style.top = Math.round(Math.max(90, Math.min(stage.height * 0.42, top))) + 'px';
        }
    }
    /* Cached border-box dimensions of #swipe via ResizeObserver so per-frame
       HUD checks (syncHints, syncTutor, syncLaneScale) do not force
       synchronous style/layout flushes by reading offsetWidth/offsetHeight. */
    var ZERO_BOX = { w: 0, h: 0 };
    var swipeBoxState = { el: null, w: 0, h: 0, obs: null, ready: false };
    function swipeBox() {
        var el = swipeBoxState.el || (swipeBoxState.el = $('swipe'));
        if (!el || el.hidden) return ZERO_BOX;
        if (!swipeBoxState.ready) {
            swipeBoxState.ready = true;
            if (typeof ResizeObserver === 'function') {
                swipeBoxState.obs = new ResizeObserver(function (entries) {
                    var e = entries && entries[0];
                    if (e && e.borderBoxSize && e.borderBoxSize[0]) {
                        swipeBoxState.w = Math.round(e.borderBoxSize[0].inlineSize);
                        swipeBoxState.h = Math.round(e.borderBoxSize[0].blockSize);
                    } else if (e && e.contentRect) {
                        swipeBoxState.w = Math.round(e.contentRect.width);
                        swipeBoxState.h = Math.round(e.contentRect.height);
                    } else {
                        swipeBoxState.w = el.offsetWidth;
                        swipeBoxState.h = el.offsetHeight;
                    }
                });
                swipeBoxState.obs.observe(el);
            }
            swipeBoxState.w = el.offsetWidth;
            swipeBoxState.h = el.offsetHeight;
        } else if (!swipeBoxState.obs) {
            swipeBoxState.w = el.offsetWidth;
            swipeBoxState.h = el.offsetHeight;
        }
        return swipeBoxState;
    }

    function syncHints(now) {
        if (!hints.up && hints.strokes >= HINT_STROKES) return;
        var lane = $('swipe'), coach = $('coach');
        var open = state && state.world && styleLive() === 'swipe' && styleOpen() && !swipe &&
            !lane.hidden && swipeBox().w > 0 && !document.querySelector('.modal.show') &&
            !$('stage').classList.contains('picker-open') && !$('stage').classList.contains('replaying') &&
            (coach.hidden || (tutor === 0 && !tip)) && !mapUp();
        var want = '';
        if (open && hints.strokes < HINT_STROKES && now - hints.quiet > HINT_WAIT) {
            if (!hints.did.aim && !find.on) want += 'aim ';
            if (!hints.did.swing && coach.hidden) want += 'swing';
        }
        want = want.trim();
        if (want === hints.up) return;
        if (want && !hints.up) {
            if (hints.shows >= HINT_SHOWS) return;
            hints.shows++;
        }
        showHints(want);
    }

    /* ── finding the flag ──

       Ten seconds over the ball without a press or a key may be somebody who
       cannot find the flag, so it makes itself plain (the owner: "after idle
       and you can't find the flag, show the flag more clearly, shake it a
       bit and show the marker at the side of the screen"). The flag grows
       and shakes (render.js → findFlag), and the pin tag turns brass, on
       every kind of hole; with the flag off the screen the tag waits at the
       side that is the shorter way round (`syncPinTag`).

       When the aim has been moved, Reset aim lights up and takes it back.
       Otherwise (a dogleg's tee, or a view dialled round), with the flag off
       the screen or well off the aim, a button beside the
       tag turns the aim to it, but never onto it: it stops FIND_OFF degrees
       short ("do so within 5% of the angle so you still have to aim").
       Then the help stays until a press. A flag that is already in front of
       the player only gets FIND_BRIEF of shaking, once per wait.

       The same clock as the idle hints (`hints.quiet`), but never counted
       from before the camera was standing over the ball, or a long shot
       watched to its end would use the wait up. And the coach comes
       first: this waits until its bubble is gone, and the coach stays away
       while `finding()`. */
    var FIND_WAIT = 10000, FIND_BRIEF = 4000;
    var FIND_LOST = 8 * Math.PI / 180;      // further off the aim than this and the button is offered
    var FIND_OFF = [2.5, 5];                // degrees short of the flag the button stops
    var find = { on: false, since: 0, seen: false, lost: false };
    function finding() { return find.on; }

    function findEnd() {
        find.on = find.lost = false;
        $('find-flag').hidden = true;
        $('aim-reset').classList.remove('lit');
        if (R.findFlag) R.findFlag(false);
    }

    function findCan() {
        return !!(state && state.world && state.course && !state.course.isRange) &&
            !demo && !sim && !auto && !pen && !swipe && !needle && !arc && !aimTurn && !(look && look.live) &&
            R.cam.mode === 'follow' && !state.world.sunk && $('coach').hidden && pinTagSettled() &&
            !(G3.bag && (G3.bag.isExpanded() || (G3.bag.isInspecting && G3.bag.isInspecting()))) &&
            !document.querySelector('.modal.show');
    }

    // How far the aim is off the flag, radians.
    function flagOff() {
        var b = state.world.ball, h = state.world.hole;
        return Math.abs(turnTowards(0, Math.atan2(h.cup.x - b.x, h.cup.z - b.z) - state.aim.yaw, 1));
    }

    function flagInView(p) {
        return p.ahead && p.x > 0 && p.x < p.w && p.y > 0 && p.y < p.h;
    }
    /* The cup on the screen. Over a short putt on a real course the 2.15 m
       stick runs off the top of the picture with the hole in plain view. */
    function cupScreen() { return R.pinFoot ? R.pinFoot() : null; }

    function syncFind(now) {
        if (!find.on && now - Math.max(hints.quiet, pinTagAt) < FIND_WAIT) { find.seen = false; return; }
        // Not while the golfer is down reading the putt: that is the thing to look at.
        if (!find.on && G3.bag && G3.bag.address && G3.bag.address.reading()) return;
        if (!findCan()) { if (find.on) findEnd(); return; }
        var p = R.pinScreen && R.pinScreen();
        if (!p) return;
        var h = state.world.hole, off = flagOff(), cup = G3.realHole(h) && cupScreen();
        var inView = flagInView(p) || !!(cup && flagInView(cup));
        /* A dogleg's tee is aimed down the fairway on purpose; that is not
           lost while the flag is on the screen. */
        var down = h.aim && state.strokes === 0 &&
            Math.abs(turnTowards(0, Math.atan2(h.aim.x - h.tee.x, h.aim.z - h.tee.z) - state.aim.yaw, 1)) < FIND_LOST;
        var lost = !inView || (off > FIND_LOST && !down);
        var own = lost && !aimResetOn;      // Reset aim does it better when it is up
        if (!find.on) {
            if (find.seen && !lost) return;
            find.on = true;
            find.since = now;
            if (R.findFlag) R.findFlag(true, !reducedMotion());
        } else if (!lost && now - find.since > FIND_BRIEF) {
            find.seen = true;
            findEnd();
            return;
        }
        $('aim-reset').classList.toggle('lit', lost && aimResetOn);
        if (own !== find.lost) {
            find.lost = own;
            $('find-flag').hidden = !own;
            find.w = 0;             // measured again: the text size follows the screen
        }
    }

    function turnToFlag() {
        findEnd();
        if (!findCan()) return;
        // Standing round the side of the ball, or locked there, is a flag
        // the aim alone would not bring back.
        if (R.cam.lock) toggleLock();
        if (Math.abs(R.cam.view) > 0.3) setView(0);
        turnToCup((FIND_OFF[0] + Math.random() * (FIND_OFF[1] - FIND_OFF[0])) * Math.PI / 180);
        A.tick(0.7);
    }

    /* ── reset aim ──

       The game aims every shot itself, and one stray swipe used to lose that
       line for good (the owner: "we should have a reset aim"). Once the aim is
       off it, a button in the view controls turns it back, exactly. It is up
       there, away from the swing pad, so a press meant for the swing never
       finds it. Left alone while a finger is still turning the aim. The flag
       help lights this button instead of offering its own when both would do
       (`syncFind`). */
    var AIM_MOVED = 0.25 * Math.PI / 180;
    var aimResetOn = false;

    // The line the game picked: down a dogleg's tee, otherwise at the flag.
    function aimHome() {
        var h = state.world.hole, b = state.world.ball;
        var at = state.strokes === 0 && h.aim || h.cup;
        if (Math.hypot(at.x - b.x, at.z - b.z) < 1e-3) return state.aim.yaw;
        return turnTowards(state.aim.yaw, Math.atan2(at.x - b.x, at.z - b.z), 1);
    }

    function syncAimReset() {
        if ((look && look.live) || mapDrag) return;
        var on = canAim() && !auto && !pen && !swipe && !needle && !arc && !aimTurn && !state.world.sunk &&
            Math.abs(aimHome() - state.aim.yaw) > AIM_MOVED;
        if (on !== aimResetOn) { aimResetOn = on; $('aim-reset').hidden = !on; }
    }

    function resetAim() {
        if (!canAim()) return;
        turnAim(aimHome());
        if (aimTurn) aimTurn.delay = 0;
        A.tick(0.7);
    }

    /* ── the ghost swing ──

       A thumb that shows the swing rather than saying it: it presses at the
       top of the swing pad, pulls straight down, waits, and comes straight
       back up past where it started at the speed it went down — twice. It
       stands in the lane but takes no presses, and a real press puts it away. */
    var tutorDemoDue = false, demoAsked = false, demoAnim = null, demoTimers = [];
    function stopSwingDemo() {
        demoTimers.forEach(clearTimeout);
        demoTimers = [];
        if (demoAnim) { try { demoAnim.cancel(); } catch (e) { /* ignore */ } demoAnim = null; }
        var el = $('swipe-demo');
        if (el) el.hidden = true;
        $('swipe').classList.remove('demoing');
        $('coach').classList.remove('coach-aside');
    }
    // `kind`: 'bow' comes back up round a curve, 'spin' lets go early, 'low' starts lower.
    function playSwingDemo(kind) {
        var lane = $('swipe'), el = $('swipe-demo'), thumb = $('sd-thumb'), say = $('sd-say');
        stopSwingDemo();
        if (!el || lane.hidden || !lane.offsetWidth || swipe) return false;
        var r = lane.getBoundingClientRect();
        var full = swipeLength() * SW.markAt(), under = kind === 'low' ? full * 0.25 : 0;
        var x = r.width / 2, y0 = SCALE_TOP + 6 + under;
        var low = Math.min(r.height - 10, SCALE_TOP + full * 0.8 + under);
        var end = Math.max(-26, SCALE_TOP - 34);
        // Tempo: slow back, about two and a half times quicker through.
        var down = 950, hold = 220, up = Math.round(down / 2.5 * (low - end) / Math.max(1, low - y0));
        if (kind === 'bow') up = Math.round(up * 1.6);      // slow enough to see the curve
        var fade = 380, lead = 420, one = lead + down + hold + up + fade, laps = 2;
        // Out to the left on the way up and home again, as far as a clean bend is.
        var bowed = kind === 'bow', early = kind === 'spin', out = bowed ? C.SWIPE.BOW.IDEAL * (low - y0) : 0;
        if (early) end = low - C.SWIPE.SPIN_AT.IDEAL * (low - y0);
        function at(y, across) { return 'translate(' + (x - (across || 0)).toFixed(1) + 'px,' + y.toFixed(1) + 'px)'; }
        var frames = [];
        for (var i = 0; i < laps; i++) {
            var t0 = i * one, T = one * laps;
            frames.push({ offset: t0 / T, transform: at(y0) + ' scale(1.5)', opacity: 0 });
            frames.push({ offset: (t0 + lead) / T, transform: at(y0) + ' scale(1)', opacity: 1, easing: 'ease-in-out' });
            frames.push({ offset: (t0 + lead + down) / T, transform: at(low), opacity: 1 });
            frames.push({ offset: (t0 + lead + down + hold) / T, transform: at(low), opacity: 1, easing: bowed ? 'linear' : 'ease-in' });
            for (var j = 1; bowed && j < 12; j++) {
                frames.push({ offset: (t0 + lead + down + hold + up * j / 12) / T, transform: at(low + (end - low) * j / 12, out * Math.sin(Math.PI * j / 12)), opacity: 1 });
            }
            frames.push({ offset: (t0 + lead + down + hold + up) / T, transform: at(end), opacity: 1 });
            frames.push({ offset: Math.min(1, (t0 + one) / T), transform: at(end), opacity: 0 });
        }
        el.hidden = false;
        lane.classList.add('demoing');
        // A bowed swing swings out behind the bubble, so the bubble stands aside for it.
        $('coach').classList.toggle('coach-aside', !!kind);
        if (thumb.animate) demoAnim = thumb.animate(frames, { duration: one * laps, fill: 'forwards' });
        function line(text, when) {
            demoTimers.push(setTimeout(function () { say.textContent = text; }, when));
        }
        for (var k = 0; k < laps; k++) {
            var s0 = k * one;
            line(under ? '1 · Press lower' : '1 · Press', s0);
            line('2 · Pull down', s0 + lead);
            line(bowed ? '3 · Curve on the way up' : early ? '3 · Swipe up, let go early' : '3 · Swipe up fast', s0 + lead + down + hold);
        }
        say.textContent = '';
        demoTimers.push(setTimeout(stopSwingDemo, one * laps + 60));
        return true;
    }

    // Nothing over the course that would hide the bubble, or that it would talk over.
    function tutorClear() {
        var st = $('stage').classList;
        return !st.contains('picker-open') && !st.contains('replaying') && !document.querySelector('.modal.show') &&
            !(typeof finding === 'function' && finding());
    }

    function syncTutor() {
        var coach = $('coach'), lane = $('swipe');
        var teaching = tutor !== 'done' || !!tip;
        if (!demoAsked && !teaching) { if (!coach.hidden) bagQuiet(coach); return; }
        // "Show me a good swing" in How to play waits for the pad to be up.
        if (demoAsked && state && styleLive() === 'swipe' && styleOpen() && !swipe &&
            !lane.hidden && swipeBox().w > 0 && !document.querySelector('.modal.show')) {
            demoAsked = false;
            playSwingDemo();
        }
        // A bag of one club has nothing to change to: that step keeps for the first hole with more.
        var on = teaching && state && styleLive() === 'swipe' && styleOpen() &&
            !(tutor === TUTOR_BAG && !tip && state.bag.length < 2) &&
            !lane.hidden && swipeBox().w > 0 && !(tutor === TUTOR_SWING && swipe && swipe.through);
        var now = performance.now();
        if (tutorRest && !tip) {
            // The wait is on an open shot: a long flight is not idling.
            if (!on) tutorRest = now;
            else if (tutorTries < TUTOR_RETRIES && !swipe && tutorClear() &&
                now - Math.max(hints.quiet, tutorRest) > TUTOR_IDLE) {
                tutorTries++;
                tutorRest = tutorShown = 0;
                tutorYaw = null;
            }
            if (tutorRest) on = false;
        }
        if (!on) { if (!coach.hidden) bagQuiet(coach); return; }
        // The aim step moves on by itself once the line has turned.
        if (tutor === 0) {
            if (tutorYaw === null) tutorYaw = state.aim.yaw;
            else if (Math.abs(state.aim.yaw - tutorYaw) > 0.03) { tutorSet(1); return; }
        }
        var lesson = tutor === 'done' ? tip : null;
        var text = lesson ? lesson.text : tutorText();
        // Only time it can be read counts, and never go in the middle of a swing.
        if (!coach.hidden && !swipe && tutorClear()) {
            tutorShown += Math.min(500, now - tutorSeen);
            if (tutorShown > tutorReadMs(text)) { tutorSeen = now; tutorAway(); return; }
        }
        tutorSeen = now;
        var stage = $('stage').getBoundingClientRect(), lr = lane.getBoundingClientRect();
        var sc = $('swing-card'), cardUp = !sc.hidden && !sc.classList.contains('fading');
        // Where the bag will stand is part of the key: the hole's lens and the
        // clubs in the bag both settle after the bubble first shows.
        // On a tablet on its side every line is said over the bag: over the pad
        // the longest ran up through the lie and Map (`laneSide`).
        var bag = (lesson || tutor === TUTOR_BAG || laneSide()) && G3.bag && G3.bag.screenBox && R.state.camera
            ? G3.bag.screenBox(R.state.camera, stage.width / Math.max(1, stage.height), true) : null;
        var key = tutor + '|' + text + '|' + Math.round(lr.left) + '|' + Math.round(lr.top) + '|' + Math.round(stage.width) + '|' + cardUp +
            '|' + (bag ? Math.round(bag.top * stage.height / 4) : '');
        var fresh = coach.hidden || text !== tutorWords;
        tutorWords = text;
        coach.hidden = false;
        if (tutorDemoDue && tutor === TUTOR_SWING && !swipe) { tutorDemoDue = false; playSwingDemo(); }
        if (key === tutorSaid) return;
        tutorSaid = key;
        $('coach-step').textContent = lesson ? 'Tip' + (lesson.of > 1 ? ' · ' + (lesson.step + 1) + ' of ' + lesson.of : '')
            : (tutor + 1) + ' of ' + TUTOR_STEPS;
        $('coach-text').textContent = text;
        $('coach-next').textContent = lesson && lesson.step + 1 < lesson.of ? 'Next' : lesson ? 'Got it' : tutor === TUTOR_STEPS - 1 ? 'Play' : 'Got it';
        $('coach-show').hidden = !(lesson || tutor === TUTOR_SWING || tutor === TUTOR_GOOD);
        $('coach-skip').textContent = lesson && lesson.lesson ? 'Skip' : lesson ? 'No more tips' : 'Skip';
        coach.classList.toggle('coach-tip', !!lesson);
        /* Stood by what it is about: over the bag for the bag, otherwise
           just over the swing pad, kept inside the stage. A swing tip is the
           bag talking unprompted, so it stands over the bag too: over the
           pad, its tail could only lean a little way towards a bag across
           the screen, and it read as the pad talking (the owner, v1.413.4). */
        var w = coach.offsetWidth, h = coach.offsetHeight, left, top;
        if (bag) {
            left = bag.left > 0.5 ? stage.width - w - 10 : 10;   // whichever corner it is in
            top = bag.top * stage.height - h - 20;   // the tail, and room to wiggle
        } else {
            left = lr.left - stage.left + lr.width / 2 - w / 2;
            top = lr.top - stage.top - h - 14;
        }
        /* The stroke card is on the pad, which is where this stands over: a
           tip is that card's summary, so it takes its place. */
        var floor = 70;
        if (lesson) fadeSwingCard();
        left = Math.round(Math.max(10, Math.min(stage.width - w - 10, left)));
        // Clear of the pills over it too, where there is room between them and the pad.
        tagBarsAt = 0;
        var foot = barsFoot(left, left + w, stage.height) + 6;
        if (bag || foot + h <= lr.top - stage.top + 2) floor = Math.max(floor, foot);
        top = Math.round(Math.max(floor, top));
        coach.style.left = left + 'px';
        coach.style.top = top + 'px';
        bagSpeaks(coach, stage, left, top, w, h, bag, fresh);
    }

    /* The bag is the one talking: the plate is its speech bubble, with a
       tail off the bottom edge leaning towards the bag in the corner, and
       the bag's googly eyes (bag.js "the googly eyes") rattle when it starts
       a new line and look up at the bubble while it is up. */
    var tutorWords = '';
    function bagSpeaks(coach, stage, left, top, w, h, bag, fresh) {
        var box = bag || (G3.bag && G3.bag.screenBox && R.state.camera
            ? G3.bag.screenBox(R.state.camera, stage.width / Math.max(1, stage.height), true) : null);
        var tail = $('coach-tail');
        if (!box) { coach.classList.remove('coach-says'); if (G3.bag && G3.bag.lookAt) G3.bag.lookAt(null); return; }
        var bx = (box.left + box.right) / 2 * stage.width, by = box.top * stage.height;
        // Where on the bottom edge the tail starts, and how far it leans.
        var at = Math.max(22, Math.min(w - 22, bx - left));
        var lean = Math.max(-26, Math.min(26, (bx - left - at) * 0.35));
        coach.classList.add('coach-says');
        tail.style.left = Math.round(at - 14) + 'px';
        tail.querySelector('path').setAttribute('d',
            'M0 0 L' + (14 + lean).toFixed(1) + ' 16 L28 0');
        tail.querySelector('.coach-tail-line').setAttribute('d',
            'M0 0.5 L' + (14 + lean).toFixed(1) + ' 16 L28 0.5');
        if (G3.bag.lookAt) G3.bag.lookAt((left + w / 2) / stage.width, (top + h / 2) / stage.height);
        if (fresh && G3.bag.talk) G3.bag.talk(0.4 + Math.min(1.6, $('coach-text').textContent.length / 90));
    }
    function bagQuiet(coach) {
        coach.hidden = true;
        tutorWords = '';
        tutorSaid = '';
        if (G3.bag && G3.bag.lookAt) G3.bag.lookAt(null);
    }

    /* ── the lane's scale ──

       Down the pull, a line at each round distance the club has (`scaleLines`)
       and at the full swing, on flat ground in still air; the overdraw past it
       in rust; and the pin as the whole stretch between the two lines its
       distance falls between. Across the start, the line's band: the clean
       lean in moss, the close miss in brass, and out to a full miss in rust,
       at the angles the strike reads (`swipeTol`, the feel's SPAN), drawn at
       the depth of the pull, so the band widens as the thumb goes down and
       narrows past a full swing exactly as the strike does. Before a pull it
       is drawn at a full swing's depth. */
    var SCALE_STEPS = [1, 2, 5, 10, 25, 50, 100];   // metres between the lines
    var SCALE_MOST = 5;                             // …the smallest that gives no more than this many
    var SCALE_GAP = 18, SCALE_LAST = 28;            // px; a line nearer the one before, or the full swing, is left out
    var SCALE_TICKS = SCALE_MOST + 3;               // with a short one before them, the full swing and the overdraw
    var scaleBuilt = false;
    function buildScale() {
        var g = $('sw-ticks'), ns = 'http://www.w3.org/2000/svg';
        for (var i = 0; i < SCALE_TICKS; i++) {
            var l = document.createElementNS(ns, 'line'), t = document.createElementNS(ns, 'text');
            l.id = 'sw-tick-' + i;
            t.id = 'sw-tick-label-' + i;
            t.setAttribute('text-anchor', 'end');
            g.appendChild(l);
            g.appendChild(t);
        }
        scaleBuilt = true;
    }

    // The line's clean lean for the shot in hand, as the strike will read it.
    function laneTol() {
        var over = deckHard(SW.shapeOver(shapeNow(), P.overdraw(state.aim.power, state.club.power)));
        var isLong = G3.longHole(state.world.hole);
        var isPutt = (state.club.loft || 0) < 9 * Math.PI / 180;
        var frac = state.club.power ? state.aim.power / state.club.power : 0;
        var isChip = isLong && !isPutt && ((state.club.loft || 0) >= C.SWIPE.CHIP.LOFT_DEG * Math.PI / 180 || frac < C.SWIPE.CHIP.FRAC_MAX);
        return SW.swipeTol(over, tune.feel, isPutt, clubTolMult(), isLong, isChip);
    }

    function lineZone(angle) {
        var a = Math.abs(angle || 0), tol = laneTol();
        var span = (C.SWIPE.FEEL[tune.feel] || C.SWIPE.FEEL[C.SWIPE.DEFAULT.feel]).SPAN;
        return a <= tol ? 'clean' : a <= tol + span * 0.5 ? 'near' : 'miss';
    }

    /* The run table the scale is read off: how far each pull goes at *this*
       pin. A chip comes down on the green, which runs on further than the
       fairway the club's card is measured on, and out of the rough it lands
       with less check. Measured on fairway, every pitch pulled to the mark
       finished three to five metres past (the owner: "you often overshoots
       your short game"). So a shot that lands on the green is read on green. */
    function pinTable(d) {
        var club = state.club, hole = state.world.hole, b = state.world.ball, cup = hole.cup, kind = runKind();
        var grav = hole.gravity || 1, air = G3.longHole(hole);
        if (hole.longGame && club.loft > 0 && kind === 'fairway' && d > 0 && !state.course.isRange) {
            var t = runTable(club, 'green', shapeNow(), grav, air, P.lieSpin(lieKind()));
            var p = powerFor(t, d);
            if (p > 0) {
                var f = runAt(t.carry, p, club) / d;
                var at = P.surfaceUnder(hole, b.x + (cup.x - b.x) * f, b.z + (cup.z - b.z) * f, Infinity);
                if (at && P.lieOf(at.pad, hole) === 'green') return t;
            }
        }
        return runTable(club, kind, shapeNow(), grav, air);
    }

    // The power whose run on the table is `d` units, or -1 past the club's reach.
    function powerFor(t, d) {
        var club = state.club;
        var top = maxPower(club), cap = P.lieCeiling(club, lieKind());
        var steps = t.length - 1;
        for (var i = 1; i <= steps; i++) {
            if (t[i] >= d) {
                var f = t[i] > t[i - 1] ? (d - t[i - 1]) / (t[i] - t[i - 1]) : 1;
                var p = top * (i - 1 + Math.max(0, Math.min(1, f))) / steps;
                return p <= cap + 1e-6 ? p : -1;
            }
        }
        return -1;
    }

    /* The lines: round metres, one shorter one under the first of them (a
       chip and a tap want it), the full swing and the end of the overdraw.
       Each is { y, run, cls }, top to bottom. */
    function scaleLines(t, sy, len) {
        var club = state.club, m = G3.distance.scale(state.world.hole);
        var cap = P.lieCeiling(club, lieKind()), out = [], k = 0, i, last = sy;
        function yOf(p) { return sy + len * meterPosition(p); }
        var fullRun = runAt(t, Math.min(cap, club.power), club), fullY = yOf(club.power);
        while (k < SCALE_STEPS.length - 1 && fullRun * m / SCALE_STEPS[k] > SCALE_MOST) k++;
        var step = SCALE_STEPS[k], at = k ? [SCALE_STEPS[k - 1]] : [];
        for (i = 1; i * step < fullRun * m; i++) at.push(i * step);
        at.forEach(function (d) {
            var p = powerFor(t, d / m), y = yOf(p);
            if (p <= 0 || y - last < SCALE_GAP || fullY - y < SCALE_LAST) return;
            out.push({ y: y, run: d / m, cls: '' });
            last = y;
        });
        out.push({ y: fullY, run: fullRun, cls: ' full' });
        out.push({ y: sy + len, run: runAt(t, Math.min(cap, maxPower(club)), club), cls: ' over' });
        return out;
    }

    function metresText(units) {
        var hole = state.world.hole, m = units * G3.distance.scale(hole);
        return G3.distance.round(m) + ' m';
    }

    function drawScale(r, s, x0, y0, len, sy) {
        if (!state || !state.club || !state.world) return;
        if (!scaleBuilt) buildScale();
        var needleOn = s ? s.needle : styleLive() === 'needle';
        var hole = state.world.hole, b = state.world.ball, cup = hole.cup;
        var near = G3.distance.near(hole) / G3.distance.scale(hole);
        var fullY = sy + len * SW.markAt();
        var floor = r.height + 26;              // nothing drawn far over the controls
        var labelX = Math.max(34, x0 - 10);
        var dist = Math.sqrt((cup.x - b.x) * (cup.x - b.x) + (cup.z - b.z) * (cup.z - b.z));
        var table = pinTable(dist), lines = scaleLines(table, sy, len);
        // A real course's tag gives the pin to the metre, so its lines are numbered all the way in.
        var real = G3.realHole(hole);
        for (var i = 0; i < SCALE_TICKS; i++) {
            var q = lines[i], on = !!q && q.y <= floor && q.run > 0;
            var l = $('sw-tick-' + i), t = $('sw-tick-label-' + i);
            l.setAttribute('visibility', on ? 'visible' : 'hidden');
            t.setAttribute('visibility', on ? 'visible' : 'hidden');
            if (!on) continue;
            var w = q.cls === ' full' ? 9 : 6, dot = !real && q.run < near - 1e-6;
            l.setAttribute('class', 'sw-tick' + q.cls);
            attrs('sw-tick-' + i, { x1: x0 - w, y1: q.y, x2: x0 + w, y2: q.y });
            t.setAttribute('class', 'sw-tick-label' + q.cls + (dot ? ' near' : ''));
            attrs('sw-tick-label-' + i, { x: labelX - 4, y: q.y + 4 });
            t.textContent = dot ? '·' : real ? Math.round(q.run * G3.distance.scale(hole)) + ' m' : metresText(q.run);
        }
        // The overdraw, from the full swing to the end of the pull.
        attrs('sw-over', { x1: x0, y1: fullY, x2: x0, y2: Math.min(floor, sy + len) });

        /* The pin: the whole stretch between the two lines its distance falls
           between (the owner: "if the scale is 25 50 75 100 and range to flag
           is 82 then mark between 75-100"). It never says where in the
           stretch ("still some skill to guess range"): the tag on the pin
           has the distance and the lines have theirs. */
        var pin = powerFor(table, dist), flagY = pin > 0 ? sy + len * meterPosition(pin) : -1;
        var flagOn = pin > 0 && flagY <= floor && !state.course.isRange;
        $('sw-flag').setAttribute('visibility', flagOn ? 'visible' : 'hidden');
        if (flagOn) {
            var from = sy, to = sy + len;
            lines.forEach(function (n) {
                if (n.y <= flagY) from = Math.max(from, n.y); else to = Math.min(to, n.y);
            });
            to = Math.min(to, floor);
            attrs('sw-flag-zone', { x: x0 - 8, y: from, width: 16, height: Math.max(2, to - from) });
            // The pole is the stretch, line to line, and the cloth flies from its top: nothing points at a depth inside it.
            var fx = x0 + 17, d = 'M' + (fx - 5) + ',' + from.toFixed(1) + ' h5 V' + to.toFixed(1) + ' h-5';
            $('sw-flag-case').setAttribute('d', d);
            $('sw-flag-pole').setAttribute('d', d);
            $('sw-flag-cloth').setAttribute('d', 'M' + fx + ',' + from.toFixed(1) + ' l12,4.5 l-12,4.5 z');
            // "Low shot" stands beside the lane too: the words make room.
            var lowY = y0 + 0.25 * len * SW.markAt();
            if (lowY > from - 12 && lowY < to + 12) attrs('sw-low', { x: x0 + 36 });
        }

        // The band across the start: the target, which stays on the guide.
        var depth = s ? Math.max(24, s.low.y - s.y0) : len * SW.markAt();
        var cx = x0;
        var tol = laneTol();
        var span = (C.SWIPE.FEEL[tune.feel] || C.SWIPE.FEEL[C.SWIPE.DEFAULT.feel]).SPAN;
        var room = Math.max(20, Math.min(cx, r.width - cx) - 4);
        function halfAt(a) { return Math.min(room, Math.tan(Math.min(a, 1.3)) * depth); }
        var hc = Math.max(3, halfAt(tol)), hn = Math.max(hc + 3, halfAt(tol + span * 0.5)), hm = Math.max(hn + 3, halfAt(tol + span));
        [['sb-miss', hm], ['sb-near', hn], ['sb-clean', hc]].forEach(function (z) {
            attrs(z[0], { x: cx - z[1], y: y0 - 3, width: 2 * z[1], height: 6 });
        });
        attrs('sb-mid', { x1: cx, y1: y0 - 6, x2: cx, y2: y0 + 6 });
        attrs('sb-left', { x: cx - hm - 4, y: y0 + 3.5 });
        attrs('sb-right', { x: cx + hm + 4, y: y0 + 3.5 });
        // A lefty's pull goes right (`sides`).
        $('sb-left').textContent = lefty() ? 'push' : 'pull';
        $('sb-right').textContent = lefty() ? 'pull' : 'push';
        var words = cx - hm > 34 && r.width - (cx + hm) > 34;
        $('sb-left').setAttribute('visibility', words ? 'visible' : 'hidden');
        $('sb-right').setAttribute('visibility', words ? 'visible' : 'hidden');
        $('sw-band').setAttribute('visibility', needleOn ? 'hidden' : 'visible');

        /* No chip beside the thumb saying what is loaded (removed v1.375.1,
           the owner: "don't show the distance during the pullback"): the
           ticks and the flag say it, and the thumb hid the chip anyway. */
    }

    /* The scale depends on the club, the lie, the shape and the flag, none
       of which move the lane: asked every frame while aiming, redrawn only
       when its key changes. */
    var scaleKey = '';
    function syncLaneScale() {
        // Not while it is put away by a class (the flyover, the picker):
        // measured at no width, everything would be drawn down its left edge.
        var sb = swipeBox();
        if (swipe || !sb.w || !state.club) return;
        var b = state.world.ball;
        var key = [sb.w, sb.h, state.club.id, shapeNow(), runKind(), lieKind(), tune.feel, typeof tutor, offDeck(),
            b.x.toFixed(1), b.z.toFixed(1), state.holeIndex].join('|');
        if (key === scaleKey) return;
        scaleKey = key;
        drawSwipe();
    }

    function attrs(id, o) {
        var el = $(id);
        for (var k in o) el.setAttribute(k, o[k].toFixed ? o[k].toFixed(1) : o[k]);
    }

    /* ── the arcade arc ──

       Swing (or space, or a tap on the dial) starts it, stops the power and
       strikes, in that order. The meter under it follows the needle up, so
       the power reads in the same numbers it always has. */
    function pressArc() {
        if (!styleOpen()) return;
        if (!arc) {
            arc = SW.arcStart(shapeNow());
            setPower(0);
            A.tick(0.5);
            syncStyle();
            syncSwing();
            return;
        }
        var wasUp = arc.phase === 'up';
        SW.arcPress(arc);
        if (wasUp) { arcSetPower(); return; }
        finishArc();
    }

    function arcSetPower() {
        setPower(meterPower(arc.power));
        A.tick(0.75);
        drawArc();
        syncSwing();
    }

    function tickArc(dt) {
        if (!arc) return;
        var was = arc.phase;
        SW.arcTick(arc, dt);
        if (arc.phase === 'up') setPower(meterPower(arc.pos));
        if (arc.done) { finishArc(); return; }
        if (was === 'up' && arc.phase === 'down') { arcSetPower(); return; }
        drawArc();
    }

    function finishArc() {
        var a = arc;
        arc = null;
        if (state.aim.power < minPower()) {
            // Set before it had climbed far enough to hit anything.
            setPower(0);
            syncStyle();
            toast('Too soft. Let the needle climb, then set the power.');
            return;
        }
        var g = SW.arcGate(a);
        g.shape = a.shape !== 'straight' ? a.shape : null;
        if (offDeck() && !SW.assisted()) g.mult = (g.mult || 1) * C.DECK.MULT;
        strike(g);
    }

    function placeArc() {
        var el = $('arc');
        var stage = $('stage').getBoundingClientRect();
        var ctl = document.querySelector('.controls .ctl-row').getBoundingClientRect();
        el.style.bottom = Math.round(stage.bottom - ctl.top + 30) + 'px';
    }

    /* The dial: `pos` 0 is the left end, 1 the right, over the top; the tail
       past 0 curls down below the left end. R is the radius in the SVG's own
       units (its viewBox is centred on the hub). */
    var ARC_R = 100;

    function arcPoint(pos, r) {
        var t = Math.PI * (1 - pos);
        return [(r || ARC_R) * Math.cos(t), -(r || ARC_R) * Math.sin(t)];
    }

    function arcPath(p0, p1) {
        if (!(p1 > p0)) return '';
        var a = arcPoint(p0), b = arcPoint(p1);
        return 'M' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) +
            ' A' + ARC_R + ' ' + ARC_R + ' 0 ' + ((p1 - p0) > 1 ? 1 : 0) + ' 1 ' +
            b[0].toFixed(1) + ' ' + b[1].toFixed(1);
    }

    function arcTick2(id, pos, r0, r1) {
        var a = arcPoint(pos, r0), b = arcPoint(pos, r1);
        attrs(id, { x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
    }

    function drawArc() {
        var a = arc;
        var mark = SW.markAt(), tail = C.ARC.TAIL;
        var win = a ? a.win : SW.arcWin(SW.shapeOver(shapeNow(), 0));
        $('arc-track').setAttribute('d', arcPath(-tail, 1));
        $('arc-over').setAttribute('d', arcPath(mark, 1));
        $('arc-zone').setAttribute('d', arcPath(-win, win));
        var fill = a ? (a.phase === 'up' ? a.pos : a.power) : 0;
        $('arc-fill').setAttribute('d', fill > 0.001 ? arcPath(0, fill) : '');
        arcTick2('arc-full', mark, ARC_R - 16, ARC_R + 16);
        $('arc-set').style.display = a && a.phase === 'down' ? '' : 'none';
        if (a && a.phase === 'down') arcTick2('arc-set', a.power, ARC_R - 18, ARC_R + 18);
        var n = arcPoint(a ? a.pos : 0, ARC_R + 10);
        attrs('arc-needle', { x1: 0, y1: 0, x2: n[0], y2: n[1] });
        var el = $('arc');
        el.classList.toggle('up', !!a && a.phase === 'up');
        el.classList.toggle('down', !!a && a.phase === 'down');
        el.classList.toggle('hot', !!a && (a.phase === 'up' ? a.pos : a.power) > mark);
        $('arc-say').textContent = !a ? 'Tap to swing' : a.phase === 'up' ? 'Tap to set the power' : 'Strike in the green!';
    }

    /* ── the needle ── */
    function startNeedle() {
        var over = deckHard(SW.shapeOver(shapeNow(), P.overdraw(state.aim.power, state.club.power)));
        needle = SW.needleStart(over);
        A.tick(0.75);
        syncStyle();
        syncSwing();
    }

    function tickNeedle(dt) {
        if (!needle) return;
        SW.needleTick(needle, dt);
        drawNeedle();
    }

    function pressNeedle(e) {
        if (!needle) return;
        if (e) { e.preventDefault(); e.stopPropagation(); }
        var n = SW.needlePress(needle);
        needle = null;
        var g = SW.needleGate(n);
        g.shape = shapeNow() !== 'straight' ? shapeNow() : null;
        if (offDeck() && !SW.assisted()) g.mult = (g.mult || 1) * C.DECK.MULT;
        strike(g);
    }

    // The fan: `pos` -1 is the left edge, 1 the right, NEEDLE_SPREAD either
    // side of straight up.
    var NEEDLE_R = 100, NEEDLE_SPREAD = 55 * Math.PI / 180;

    function needlePoint(pos, r) {
        var t = pos * NEEDLE_SPREAD;
        return [(r || NEEDLE_R) * Math.sin(t), -(r || NEEDLE_R) * Math.cos(t)];
    }

    function needlePath(p0, p1) {
        if (!(p1 > p0)) return '';
        var a = needlePoint(p0), b = needlePoint(p1);
        return 'M' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) +
            ' A' + NEEDLE_R + ' ' + NEEDLE_R + ' 0 0 1 ' + b[0].toFixed(1) + ' ' + b[1].toFixed(1);
    }

    function drawNeedle() {
        var n = needle;
        if (!n) return;
        var w = n.win, amber = Math.min(1, w + 0.3);
        $('nd-red-l').setAttribute('d', needlePath(-1, -amber));
        $('nd-amb-l').setAttribute('d', needlePath(-amber, -w));
        $('nd-zone').setAttribute('d', needlePath(-w, w));
        $('nd-amb-r').setAttribute('d', needlePath(w, amber));
        $('nd-red-r').setAttribute('d', needlePath(amber, 1));
        var p = needlePoint(n.pos, NEEDLE_R + 12);
        attrs('nd-needle', { x1: 0, y1: 0, x2: p[0], y2: p[1] });
    }

    function saySwipe(g) {
        if (g.perfect) {
            toast('Pure strike.', 'good');
            return;
        }
        var a = Math.abs(g.off);
        var side = g.off < 0 ? 'left' : 'right';
        if (g.arc && !g.struck) { toast('No strike. The needle ran out.', 'bad'); return; }
        var why = g.arc ? (g.off < 0 ? 'early' : 'late') : side;
        if (a < 0.34) toast('A bit ' + why + '. Ball goes a bit ' + side + '.');
        else if (a < 0.75) toast('Too ' + why + '. Ball curves ' + side + '.');
        else toast('Much too ' + why + '. Ball goes far ' + side + '.', 'bad');
    }

    /* ── the grade ──

       One word over the stage the moment the ball leaves, sized for a glance,
       from whichever style struck it — and a buzz, on a phone that has one:
       a tap for a clean one, a thud for a miss. */
    function showGrade(g) {
        var gr = SW.grade(g);
        if (!gr) return;
        var el = $('grade');
        el.textContent = g.lefty ? sides(gr.word) : gr.word;
        el.className = 'grade ' + gr.tier;
        void el.offsetWidth;
        el.classList.add('show');
        try {
            if (navigator.vibrate) navigator.vibrate(gr.tier === 'perfect' ? [12, 40, 12] : gr.tier === 'bad' ? 60 : 18);
        } catch (e) { /* ignore */ }
    }

    /* Picking a club is picking a loft and a ceiling on power. The power
       already loaded is kept as a fraction of the swing, so swapping clubs
       mid-aim changes the shot rather than resetting it. */
    function pickClub(club, auto) {
        // Only out of the bag in hand, so the green's putter-only bag holds
        // for every caller, G3.game.pickClub included.
        if (!club || club === state.club || bag().indexOf(club) < 0) return;
        var frac = state.aim.power / state.club.power;
        state.club = club;
        state.aim.power = Math.min(maxPower(club), frac * club.power);
        /* Only a change the player made with the bag step up, or put away: after a drive
           the game picks again by itself (`nextClub`, syncLie), and that is
           not the player finding the bag. */
        if (!auto && tutor === TUTOR_BAG && (!$('coach').hidden || (tutorRest && styleOpen()))) tutorSet(TUTOR_BAG + 1);
        syncClubs();
        syncPower();
        if (R.cam && R.cam.dist !== undefined) setZoom(R.cam.dist);   // the putter's nearer zoom ends with it
        if (state.phase === 'aim' && offDeck()) toast('Driver off the fairway: harder to strike (+15% miss penalty)');
    }

    // dir is +1 or -1; wraps round the bag either way, so a swipe the wrong
    // way just walks backward instead of doing nothing.
    function cycleClub(dir) {
        if (!state) return;
        var b = bag(), n = b.length;
        var i = (b.indexOf(state.club) + dir + n) % n;
        pickClub(b[i]);
    }

    function handleEvents(ev) {
        var b = state.world.ball, now = performance.now();
        // A pop bumper rings and lights, whichever bounce it also was.
        // A slingshot's kicker is the same coil, so it answers the same way.
        // An instrument (Encore Hall): a struck bar or drum plays its note
        // instead of the coil's pop, and a key plays as it is rolled on to.
        var rung = ev.chimed;
        if (ev.bumped || ev.kicked) {
            if (A.pop && rung !== (ev.bumped || ev.kicked)) A.pop(P.groundSpeed(b));
            if (R.bumped) R.bumped(ev.bumped || ev.kicked);
        }
        // A bell that changes the hole (Bellwater; physics.js → "bells").
        if (ev.rang) {
            if (A.bell && ev.rang.kind !== 'domino') A.bell(ev.rang.tone, P.groundSpeed(b));
            if (R.rang) R.rang(ev.rang, b.vx, b.vz);
            bellSays();
        }
        if (ev.lapsed !== undefined) bellLapsed();
        // The end of a row of dominoes, and what it set off (Chain Reaction).
        if (ev.fell && A.thump && (ev.fell.does === 'book' || ev.fell.does === 'door')) A.thump();
        if (ev.thrown) {
            if (ev.thrown.kind === 'cannon' && A.thump) A.thump();
            if (A.pop) A.pop(P.speedOf(b));
            if (R.thrown) R.thrown(ev.thrown, state.world.time);
        }
        if (rung && A.note) {
            A.note(rung.note, P.groundSpeed(b));
            if (R.bumped) R.bumped(rung);
        }
        if (ev.keyed && A.note) A.note(ev.keyed.note, P.groundSpeed(b));
        // A launch pad firing: the coil's pop, and the pad answers (render.js).
        if (ev.sprung) {
            if (A.pop) A.pop(P.speedOf(b));
            if (R.sprung) R.sprung(ev.sprung);
        }
        // A speed tile firing: the same pop, and the lamp answers.
        if (ev.boost) {
            if (A.pop) A.pop(P.speedOf(b));
            if (R.boosted) R.boosted(ev.boost);
        }
        // The flagstick (physics.js → pinContact): a clink and a shake.
        if (ev.pinHit) {
            if (A.rim && now - lastRimAt > 55) { lastRimAt = now; A.rim(ev.pinHit * 2); }
            if (R.shakePin) R.shakePin(0.15 + ev.pinHit / 6);
        }
        // Loose balls (physics.js): the click of one on another, and one down a pocket.
        if (ev.clack && A.clack && now - lastClackAt > 40) { lastClackAt = now; A.clack(ev.clack, state.world.loose[0].r); }
        if (ev.potted) A.land(5);
        // A brick wall gone through (physics.js, "bricks").
        if (ev.smashed && A.smash) A.smash(P.groundSpeed(b));
        if (ev.bounce && !ev.clack && now - lastBounceAt > 60) {
            lastBounceAt = now;
            A.bounce(P.groundSpeed(b));
            if (R.hitAt) R.hitAt(b.x, b.y - G3.ballR(state.world.hole), b.z, P.groundSpeed(b));
            if (R.knockAt && !ev.bumped && !ev.kicked && !ev.land) R.knockAt(b.x, b.y, b.z, P.groundSpeed(b));
        }
        if (ev.land && now - lastLandAt > 70) {
            lastLandAt = now;
            A.land(P.speedOf(b));
            if (R.hitAt) R.hitAt(b.x, b.y - G3.ballR(state.world.hole), b.z, P.speedOf(b));
            var s = P.surfaceUnder(state.world.hole, b.x, b.z, b.y + P.stepUp(state.world.hole));
            if (s && s.pad.kind === 'sand') R.sandAt(b.x, b.y - G3.ballR(state.world.hole), b.z);
            else if (s && R.groundAt && !ev.splash) R.groundAt(b.x, b.y - G3.ballR(state.world.hole), b.z, s.pad.kind);
        }
        // Skipping off the water: rings, and a note that climbs with the count.
        if (ev.skim) {
            R.splashAt(b.x, b.y, b.z, 0.35);
            if (A.skim) A.skim(ev.skim);
        }
        if (ev.splash) {
            // Lava takes the ball with a spit of embers and a hiss, not a splash.
            if (ev.lava && R.emberAt) { R.emberAt(b.x, b.y, b.z); if (A.sizzle) A.sizzle(); }
            else { R.splashAt(b.x, b.y, b.z); A.splash(); }
        }
        if (ev.rim && now - lastRimAt > 55) {
            lastRimAt = now;
            A.rim(P.speedOf(b));
        }
        if (ev.holed) sinkFeedback();
        if (ev.out) A.out();
        if (ev.swallowed && R.swallowAt) R.swallowAt(b.x, b.y, b.z);
        // A pipe (physics.js, "the wormhole"): swallowed, the sky opening,
        // and the landing on the far side, which is a landing like any other.
        var mole = !!state.world.hole.mole;      // a burrow is earth, not a black hole
        if (ev.aboard && A.thump) A.thump();
        if (ev.bite && A.thump) A.thump();
        if (ev.beam && A.warpIn) A.warpIn();
        if (ev.loaded) {
            if (A.thump) A.thump();
            if (!demo && !sim && !R.replay && !fireTold) { toast('Tap the screen to fire!', '', 2600); fireTold = true; }
        }
        if (ev.lamp && A.bell) A.bell(2, 4);
        if (ev.roof && A.pop) A.pop(10);
        if (ev.fired) { if (A.thump) A.thump(); if (A.pop) A.pop(12); }
        if (ev.mill && A.mill) A.mill();
        if (ev.plop && A.plop) A.plop();
        if (ev.balloon && A.burner) A.burner();
        if (ev.ryu && A.ryu) A.ryu();
        if (ev.treb && A.treb) A.treb();
        if (ev.whirl && A.whirl) A.whirl();
        if (ev.giant && A.giant) A.giant();
        if (ev.dala && A.neigh) A.neigh();
        if (ev.dalaGo && A.gallop) A.gallop();
        if (ev.delve && A.squeak) A.squeak();
        if (ev.delveDig && A.delve) A.delve();
        if (ev.delveUp && A.delveUp) A.delveUp();
        if (ev.goose && A.goose) A.goose();
        if (ev.gooseUp && A.gooseUp) A.gooseUp();
        if (ev.frog && A.frog) A.frog();
        if (ev.frogLeap && A.frogLeap) A.frogLeap();
        if (ev.frogDown && A.frogDown) A.frogDown();
        if (ev.frogSpit && A.frogSpit) A.frogSpit();
        if (ev.giantSwing && A.giantSwing) A.giantSwing();
        if (ev.heave && A.heave) A.heave();
        if (ev.cloth && A.cloth) A.cloth();
        if (ev.breaker && A.breaker) A.breaker();
        if (ev.monster && A.monster) A.monster();
        if (ev.avalanche && A.avalanche) A.avalanche();
        if (ev.flung) { if (A.thump) A.thump(); if (A.pop) A.pop(P.speedOf(b)); }
        if (ev.erupt) { if (A.thump) A.thump(); if (state.world.hole.geyser.hot && A.splash) A.splash(); else if (A.pop) A.pop(P.speedOf(b)); }
        if (ev.wheelOff) { if (ev.wheelOff > 1 && A.bell) A.bell(2, 3); else if (A.thump) A.thump(); }
        if (ev.warp && A.warpIn) { if (mole) A.thump(); else A.warpIn(); }
        if (ev.warpOpen && A.warpOpen) { if (mole) A.squeak(); else A.warpOpen(); }
        if (ev.warpOut) {
            A.land(P.groundSpeed(b) + 6);
            if (R.hitAt) R.hitAt(b.x, b.y - G3.ballR(state.world.hole), b.z, 6);
        }
    }

    /* ── bells (Bellwater) ──

       What a ring did, in a few words, because the gate or the lake it moved
       may be out of the picture. A hole says it by how many have rung
       (`hole.says`). A timed bell's seconds stand in #bell-clock while they
       run, on the world's clock, the one the gate goes by. */
    var bellEv = {}, bellTick = 0;
    function bellSays() {
        var h = state.world.hole, n = 0, m = h.rung || 0;
        while (m) { n += m & 1; m >>= 1; }
        if (!demo && h.says && h.says[n]) toast(h.says[n], 'good');
        if (A.gate && !h.after) A.gate();
    }
    function bellLapsed() {
        if (A.gate) A.gate();
        if (!demo) toast('The gate is shut again', 'bad');
    }
    function syncBellClock() {
        var w = state.world, bells = w.hole.bells, el = $('bell-clock'), left = 0, i;
        if (bells && w.hole.rung && w.shutAt && !w.sunk && !demo) {
            for (i = 0; i < bells.length; i++) if (bells[i].mode === 'timed' && w.shutAt[i] !== undefined) left = Math.ceil((w.shutAt[i] - w.time) / playback(w.hole));
        }
        if (left > 0) {
            if (el.hidden) el.hidden = false;
            var t = 'Gate shuts in ' + left;
            if (el.textContent !== t) {
                el.textContent = t;
                el.classList.toggle('soon', left <= 6);
                if (left !== bellTick && left <= 6 && A.tick) A.tick(0.7);
                bellTick = left;
            }
        } else if (!el.hidden) el.hidden = true;
    }

    // How long a range ball lies where it stopped before it is back on the tee.
    var RANGE_BACK_MS = 900;

    function resetRangeBall() {
        if (!state || !state.course.isRange) return;
        var hole = state.world.hole;
        state.world = P.createWorld(hole, { x: hole.tee.x, z: hole.tee.z }, 0);
        R.state.lastBall.set(hole.tee.x, state.world.ball.y, hole.tee.z);
        state.phase = 'aim';
        state.aim.power = 0;
        state.aim.show = true;
        state.aim.yaw = Math.atan2(hole.cup.x - hole.tee.x, hole.cup.z - hole.tee.z);
        syncHud();
    }

    // The ball has hit the floor of the cup and cannot climb back out
    // (physics.cupContact). It rattles to rest after this, and the view holds
    // on it (HOLE_END.HOLD) before the score.
    function sinkFeedback() {
        var w = state.world, b = w.ball;
        celeOwed = aceReplayAhead();
        caddieHoled(w);
        R.sinkAt(b.x, b.y + G3.cupDepth(w.hole), b.z, celeOwed || !celebrates());
        if (state.course.isRange || state.strokes === 1) A.ace();
        else A.sink();
    }

    function endShot() {
        var w = state.world;
        // The range finishes its own, with the coach (`lmFinish`).
        if (!state.course.isRange) finishStats(w);
        if (w.sunk) {
            if (demo) holeComplete();
            else { state.phase = 'dropping'; state.dropTime = 0; }
            return;
        }
        caddieFeels(w);
        golferFeels(w);

        if (w.splash || w.out) {
            state.strokes += w.splash ? C.WATER_PENALTY : C.OOB_PENALTY;
            // A person playing gets the moment and the choice (the penalty
            // card, below); the caddie, the demo and the range go straight
            // back to where the shot was played from, as they always did.
            if (!state.course.isRange && !demo && !sim && !auto) { startPenalty(w); return; }
            toast(w.burnt ? 'Lava — one stroke penalty'
                : w.splash ? 'Water — one stroke penalty'
                : w.swallowed ? 'Swallowed by the well — one stroke penalty'
                : 'Out of play — one stroke penalty', 'bad');
            dropBack(w);
        }
        afterShot(w);
    }

    function afterShot(w) {
        if (spentOut()) return;
        /* Five over par and still out: the hole is picked up. It scores
           par + PICKUP whatever the penalties made of the count, and the
           round moves on — a hole you cannot finish is a hole that has stopped
           being a game, and the card should say what it cost rather than how
           long it went on. */
        if (!state.course.isRange && state.strokes >= state.course.holes[state.holeIndex].par + C.PICKUP) {
            holeComplete(true);
            return;
        }
        if (state.course.isRange) {
            /* The ball goes back to the tee by itself, and until it does no
               swing is taken: 'rangeback' is a phase no input accepts. Left in
               'aim', a swing from where the ball had landed was taken and then
               snatched back to the tee mid-flight when the timer fired. The
               reset checks it is still the same wait for the same ball — the
               world as it is now, not `w`, since dropBack swaps the world on
               water and out of bounds. */
            state.phase = 'rangeback';
            state.aim.show = false;
            judgeRangeShot(w);
            var back = state.world;
            setTimeout(function () {
                if (state && state.course.isRange && state.phase === 'rangeback' &&
                    state.world === back) resetRangeBall();
            }, RANGE_BACK_MS);
        } else {
            state.phase = 'aim';
            // A long approach can finish beside the pin too. If the director
            // is off or dropped out, finish the orbit at short-game speed.
            if (nearRealCup(w)) state.puttTurn = true;
            turnToCup();
            syncLie();
            nextClub();
            startStuckCheck();
        }
        syncHud();
    }

    // The ball back where the last stroke was played from, as after water.
    function dropBack(w) {
        state.world = P.createWorld(w.hole, w.origin, w.time);
        R.state.lastBall.set(w.origin.x, w.origin.y, w.origin.z);
        // Cut back to it rather than flown back (render.js → dropTo).
        if (R.dropTo && !demo && !sim) R.dropTo();
    }

    /* ── the penalty card ─────────────────────────────────────────────────

       Into the water or out of play, the game used to cut straight back to
       where the shot was played from. The owner asked for two things: hold
       the camera on it for a moment — "so you can see the water droplets and
       animations and ponder how did I get here", a tap skipping it — and a
       choice of a drop, with the replay chosen for you after five seconds.

       So the shot ends in two beats. **The hold**: the frame stays on the
       ball where it went in while the splash plays out (the ball sinks; one
       flown over the stakes runs on and comes to rest, for the look of it —
       none of that is the simulation). **The card**: Drop, by the line the
       ball last crossed on to playable ground (physics.dropSpot), or Re-hit
       from where the shot was played, the old behaviour and the default the
       countdown takes. Water and lava cost a stroke either way (a penalty
       area: lateral relief by where it crossed the edge, Rule 17.1). Out of
       play has no card at all: out of bounds is stroke and distance and
       nothing else (Rule 18.2 — the owner: "read up on the rules, you can't
       drop from OOB"), so after the hold it is the replay, as is a ball the
       well swallowed. No lie anywhere near that holds a ball: no card, the
       replay.

       **Where the drop goes** is the player's too (the owner: "select the
       line for the drop — drag a slider on the screen for the placement,
       auto select if you don't choose within 5 s"). The line is back from
       the pin through where the ball crossed (physics.dropLine, Rule
       17.1d(2)), walked a slice a frame while the card is up; each lie found
       on it is a stop on the slider, and a bead on the ground. The slider
       starts on the spot the card always offered, so leaving it alone
       changes nothing. Touching it is choosing the drop: the countdown
       starts again and, run out, takes the drop where the slider is rather
       than the replay — the filled button is always the one it will take.
       Where the line has no lie past the first (it runs straight into more
       water) there is no slider and the card is as it was.

       **The line is played on the course as well** (the owner: "the line
       should be interactive, so you can see the ball while sliding"). When
       the card opens the ball is lifted out of the water on to the drop
       (penBall) and the camera goes to it like to any ball at rest, so the
       lie is seen rather than read off a distance; it stays the Re-hit the
       countdown takes until something is touched. A drag anywhere on the
       course then slides the ball back and forth along the line (lineGrab),
       the camera following it, and is the same choice as the slider.

       `state.track` is the ball's path through the shot, sampled as it went
       (trackBall); physics.js has no record of where it has been. */
    var PEN_HOLD = { water: 3, lava: 2.4, out: 1.9 };
    var PEN_CHOOSE = 5;
    var PEN_WALK_MS = 4;
    var pen = null;
    var lineDrag = null;

    function trackBall() {
        var t = state.track, b = state.world.ball;
        if (!t) return;
        var l = t[t.length - 1];
        if ((b.x - l.x) * (b.x - l.x) + (b.z - l.z) * (b.z - l.z) < 0.15 * 0.15) return;
        t.push({ x: b.x, y: b.y, z: b.z });
        if (t.length > 2400) t.splice(0, 1200);
    }

    function startPenalty(w) {
        stuckJob = null;
        aimTurn = null;
        var kind = w.burnt ? 'lava' : w.splash ? 'water' : 'out';
        var b = w.ball;
        pen = { world: w, kind: kind, stage: 'hold', t: 0, hold: PEN_HOLD[kind], spot: undefined,
                track: state.track || [], vx: b.vx, vy: b.vy, vz: b.vz, sinkTo: b.y - G3.ballR(w.hole) * 3 };
        // The ground under it now, or where it was struck from (holdBall).
        var under = P.surfaceUnder(w.hole, b.x, b.z, b.y + P.stepUp(w.hole));
        pen.groundY = under ? under.y : w.origin ? w.origin.y - G3.ballR(w.hole) : undefined;
        state.phase = 'penalty';
        toast(kind === 'lava' ? 'Into the lava' : kind === 'water' ? 'In the water'
            : w.swallowed ? 'Swallowed by the well' : 'Out of play', 'bad', pen.hold * 1000);
        /* Off the edge of the world, into the drop below it, there is
           nothing to hold on: the ball has already stopped where it went
           over, and the hold was two seconds of a frozen picture (the owner,
           v1.246.0: "when falling to endless dont pause like this"). The
           replay at once — the toast still says why. */
        if (kind === 'out' && w.fell && !w.swallowed) { offerDrop(); return; }
        $('pen-skip').hidden = false;
        syncSwing();
        syncHud();
    }

    function tickPenalty(dt) {
        var w = pen.world;
        // Something else took the hole away (a restart, the menu, a new hole).
        if (state.world !== w || state.phase !== 'penalty') { closePenalty(); return; }
        pen.t += dt;
        holdBall(w, dt);
        if (pen.stage === 'hold') {
            /* The drop and the line back are worked out under the hold, while
               the splash plays, so the card opens with its slider ready
               rather than growing one in front of you. */
            if (pen.kind !== 'out' && pen.spot === undefined && pen.t > 0.15) findDrop();
            else walkPenLine();
            if (pen.t >= pen.hold) offerDrop();
            return;
        }
        if (pen.stage === 'choose') {
            walkPenLine();
            // A finger on the line is still choosing: no count runs out under it.
            if (lineDrag) pen.at = pen.t;
            var left = Math.max(0, PEN_CHOOSE - (pen.t - pen.at));
            $(pen.def === 'drop' ? 'pen-drop' : 'pen-again').style.setProperty('--pen-left', (left / PEN_CHOOSE).toFixed(3));
            $('pen-count').textContent = Math.ceil(left);
            if (left <= 0) penaltyPick(pen.def);
        }
    }

    /* Taken by a well (physics.js `swallowed`): round and round, faster as
       it goes in, and down into the black core inside a second — it used to
       freeze on the rim with only the toast to say what had happened (the
       owner on The Three-Body Problem: "should be some effect when ball is
       swallowed"). render.js flares the well for as long as it holds it. */
    function spiralIn(w, dt) {
        var b = w.ball, ws = w.hole.wells || [], i, d;
        if (!pen.well) {
            for (i = 0; i < ws.length; i++) {
                d = (ws[i].x - b.x) * (ws[i].x - b.x) + (ws[i].z - b.z) * (ws[i].z - b.z);
                if (!pen.well || d < pen.wd) { pen.well = ws[i]; pen.wd = d; }
            }
            if (!pen.well) return;
            pen.wr = Math.sqrt(pen.wd);
            pen.wa = Math.atan2(b.z - pen.well.z, b.x - pen.well.x);
            pen.wy = b.y;
        }
        var k = Math.min(1, pen.t / 0.9), e = k * k;
        pen.wa += dt * (5 + 16 * k);
        b.x = pen.well.x + Math.cos(pen.wa) * pen.wr * (1 - e);
        b.z = pen.well.z + Math.sin(pen.wa) * pen.wr * (1 - e);
        b.y = pen.wy - e * G3.ballR(w.hole) * 2.5;
    }

    // The look of the moment, not the game: the world is thrown away after.
    function holdBall(w, dt) {
        var b = w.ball;
        if (pen.lifted) return;
        if (pen.kind !== 'out') {
            if (b.y > pen.sinkTo) b.y = Math.max(pen.sinkTo, b.y - dt * (pen.kind === 'lava' ? 0.18 : 0.32));
            return;
        }
        if (w.swallowed) { spiralIn(w, dt); return; }
        var sp = pen.vx * pen.vx + pen.vy * pen.vy + pen.vz * pen.vz;
        if (sp < 0.01) return;
        var g = P.gravityOf ? P.gravityOf(w.hole) : 9.8;
        pen.vy -= (g || 9.8) * dt;
        var nx = b.x + pen.vx * dt, ny = b.y + pen.vy * dt, nz = b.z + pen.vz * dt;
        var s = P.surfaceUnder(w.hole, nx, nz, b.y + P.stepUp(w.hole));
        /* Past the ground there is nothing to land on, and on a tour hole the
           world drawn round it is only a picture: the ball fell through it
           and the camera chased it down into the black under the world (the
           owner, v1.334.1: a black screen with "Tap to skip" after a shot
           over the line). So with no ground under it, it comes to rest when
           it drops to the height of the last ground it flew over. */
        if (s) pen.groundY = s.y;
        else if (pen.groundY !== undefined && ny < pen.groundY + G3.ballR(w.hole)) {
            pen.vx = pen.vy = pen.vz = 0;
            return;
        }
        if (s && ny < s.y + G3.ballR(w.hole)) {
            ny = s.y + G3.ballR(w.hole);
            pen.vy = pen.vy < -1 ? -pen.vy * 0.35 : 0;
            var f = Math.pow(0.25, dt);
            pen.vx *= f; pen.vz *= f;
        }
        if (ny < C.OOB_Y) { pen.vx = pen.vy = pen.vz = 0; return; }
        b.x = nx; b.y = ny; b.z = nz;
    }

    function skipPenaltyHold(e) {
        if (!pen || pen.stage !== 'hold') return;
        if (e && e.type === 'keydown' && (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta')) return;
        // Not a press on the bar or a menu: those are their own business.
        if (e && e.target && e.target.closest && e.target.closest('button, a, input, select, .modal, .topbar')) return;
        // A key that skips is spent on the skip, not read again by the card.
        if (e && e.type === 'keydown') { e.preventDefault(); e.stopPropagation(); }
        offerDrop();
    }

    function offerDrop() {
        var w = pen.world;
        $('pen-skip').hidden = true;
        // Already at the pick-up: nothing to choose.
        if ((atStake() && !strokesLeft()) || state.strokes >= state.course.holes[state.holeIndex].par + C.PICKUP) { penaltyPick('again'); return; }
        // Out of bounds: stroke and distance, never a drop (Rule 18.2).
        if (pen.kind === 'out') { penaltyPick('again'); return; }
        if (pen.spot === undefined) findDrop();
        if (!pen.spot) { penaltyPick('again'); return; }
        pen.stage = 'choose';
        pen.at = pen.t;
        pen.pick = 0;
        pen.def = 'again';
        $('pen-title').textContent = pen.kind === 'lava' ? 'Lava' : 'Water hazard';
        $('pen-drop-cost').textContent = '+1';
        $('pen-again-cost').textContent = '+1';
        $('pen-count').textContent = PEN_CHOOSE;
        syncPenDefault();
        syncPenLine();
        $('penalty').hidden = false;
        if (R.markDrop) R.markDrop(pen.spot, pen.line.spots);
        penBall();
    }

    function findDrop() {
        var w = pen.world;
        try { pen.spot = P.dropSpot(w.hole, pen.track, w.time); } catch (err) { pen.spot = null; }
        pen.line = pen.spot ? P.dropLine(w.hole, pen.spot) : null;
    }

    // The line back, a slice a frame (physics.walkLine), from under the hold
    // on. Once the card is up, a stop found late is added to the slider, and
    // its bead to the ground, as it comes.
    function walkPenLine() {
        var L = pen.line, w = pen.world;
        if (!L || L.done) return;
        var n = L.spots.length, t0 = performance.now();
        while (P.walkLine(w.hole, L, w.time, 1) && performance.now() - t0 < PEN_WALK_MS) { /* walking */ }
        if (L.spots.length === n || pen.stage !== 'choose') return;
        syncPenLine();
        if (R.markDrop) R.markDrop(pen.spot, L.spots);
    }

    function syncPenLine() {
        var spots = pen.line.spots, many = spots.length > 1, sl = $('pen-slider');
        sl.max = String(spots.length - 1);
        sl.value = String(pen.pick);
        $('pen-line').hidden = !many;
        $('pen-sub').textContent = many
            ? 'Drag the ball back along the line, or play it again from where you were.'
            : 'Drop by where it went in, or play it again from where you were.';
        var s = spots[pen.pick], cup = pen.world.hole.cup;
        $('pen-dist').textContent = cup ? metresText(Math.sqrt((s.x - cup.x) * (s.x - cup.x) + (s.z - cup.z) * (s.z - cup.z))) + ' to the pin' : '';
    }

    // The slider moved (or an arrow key moved it): the drop goes there, and
    // it is the drop the countdown now takes, from five again.
    function penSlide(i) {
        if (!pen || pen.stage !== 'choose') return;
        var spots = pen.line.spots;
        if (spots.length < 2) return;
        pen.pick = Math.max(0, Math.min(spots.length - 1, Math.round(i)));
        pen.spot = spots[pen.pick];
        pen.at = pen.t;
        if (pen.def !== 'drop') { pen.def = 'drop'; syncPenDefault(); }
        syncPenLine();
        if (R.markDrop) R.markDrop(pen.spot, spots);
        penBall();
    }

    // The ball out of the water and on the chosen stop, at rest, so the
    // camera comes to it like any ball that has stopped. Nothing is played
    // from it: the world under the card is thrown away either way
    // (penaltyPick), and the re-hit goes from w.origin.
    function penBall() {
        var b = pen.world.ball, s = pen.spot;
        b.x = s.x; b.y = s.y; b.z = s.z;
        b.vx = b.vy = b.vz = 0;
        pen.lifted = true;
        if (R.lineCam) R.lineCam();
    }

    /* A drag on the course, while the card has a line, slides the ball along
       it: every LINE_PX down the glass is a stop further back, up is nearer,
       counted from where the ball was at the press. Down, because the camera
       sits behind the ball looking at the pin, so back along the line is
       towards you — the ball pulled back. Not the stop under the finger: the
       camera follows the ball, and the beads would move under the finger as
       the view did (and the ones further back are behind the camera). */
    var LINE_PX = 44;
    function lineGrab(e) {
        if (!pen || pen.stage !== 'choose' || !pen.line || pen.line.spots.length < 2) return null;
        return { id: e.pointerId, y: e.clientY, from: pen.pick };
    }

    // The filled button is the one the countdown takes, and the count rides on it.
    function syncPenDefault() {
        var drop = pen.def === 'drop', d = $('pen-drop'), a = $('pen-again');
        d.classList.toggle('pen-def', drop);
        a.classList.toggle('pen-def', !drop);
        (drop ? d : a).style.setProperty('--pen-left', '1');
        (drop ? d : a).appendChild($('pen-count'));
        d.title = drop ? 'Drop here (Enter or D)' : 'Drop (D)';
        a.title = drop ? 'Re-hit (R)' : 'Re-hit (Enter or R)';
    }

    function penaltyPick(which) {
        if (!pen) return;
        var w = pen.world, spot = pen.spot, kind = pen.kind, swallowed = w.swallowed;
        closePenalty();
        if (state.world !== w) return;
        if (which === 'drop' && spot && kind !== 'out') {
            state.world = P.createWorld(w.hole, { x: spot.x, y: spot.y, z: spot.z }, w.time);
            R.state.lastBall.set(spot.x, spot.y, spot.z);
            if (R.dropTo) R.dropTo();
            toast('Dropped — one stroke penalty', 'bad');
        } else {
            toast(kind === 'lava' ? 'Lava — one stroke penalty, play it again'
                : kind === 'water' ? 'Water — one stroke penalty, play it again'
                : swallowed ? 'Swallowed by the well — one stroke penalty'
                : 'Out of play — one stroke penalty, play it again', 'bad');
            dropBack(w);
        }
        afterShot(w);
    }

    function closePenalty() {
        pen = null;
        lineDrag = null;
        if ($('penalty')) $('penalty').hidden = true;
        if ($('pen-skip')) $('pen-skip').hidden = true;
        if (R.markDrop) R.markDrop(null);
    }

    /* Stuck. A tour hole is played on a world's own ground, and a world's
       ground has folds, pits and corners nobody designed a way out of (the
       owner: "we need to have some recourse if you get stuck"). So once the
       ball stops, the caddie plays every line and weight in the bag from
       where it lies, on copies of the world (physics.escapes), a few
       milliseconds a frame while the player lines up. One shot that gets out
       ends the check. If none does, the lie is a hazard: a stroke, and the
       ball back where the last one was played from, as from water. A stroke
       played before the check is done ends it. */
    var stuckJob = null;
    var STUCK_SLICE_MS = 4;
    function startStuckCheck() {
        stuckJob = null;
        var w = state.world, hole = w.hole;
        if (!hole.portal || state.course.isRange || w.sunk) return;
        var b = w.ball, toCup = Math.atan2(hole.cup.x - b.x, hole.cup.z - b.z), shots = [], i;
        [1, 0.6, 0.3].forEach(function (k) {
            bag().forEach(function (c) {
                for (i = 0; i < 16; i++) shots.push([toCup + i * Math.PI / 8, c, k]);
            });
        });
        stuckJob = { world: w, from: { x: b.x, y: b.y, z: b.z }, shots: shots, i: 0 };
    }
    function tickStuckCheck() {
        var J = stuckJob;
        if (!J) return;
        if (state.world !== J.world || state.phase !== 'aim') { stuckJob = null; return; }
        var t0 = performance.now(), s;
        while (J.i < J.shots.length && performance.now() - t0 < STUCK_SLICE_MS) {
            s = J.shots[J.i++];
            if (P.escapes(J.world.hole, J.from, J.world.time, s[0], s[1].power * s[2], s[1].loft, s[1].bite)) {
                stuckJob = null;
                return;
            }
        }
        if (J.i < J.shots.length) return;
        stuckJob = null;
        state.strokes += C.WATER_PENALTY;
        toast('Stuck — one stroke penalty, dropped where you played from', 'bad');
        dropBack(J.world);
        if (spentOut()) return;
        if (state.strokes >= state.course.holes[state.holeIndex].par + C.PICKUP) { holeComplete(true); return; }
        turnToCup();
        syncLie();
        syncHud();
    }

    /* After every stroke on a long hole the club is picked again for what is
       left: the one whose run best fits the distance from where the ball
       stopped to the cup (teeClub). It used to happen only when the driver
       was in hand, so an iron that came up forty metres short stayed an iron
       for the pitch. It is a suggestion, not a rule — pick another and it
       swings — and it says so without words: the club pill rings in the new
       club's colour and its name rolls in (cueSwap), and the bag in the
       corner lifts the new club as it always does.

       The driver is left out once the ball is off the tee. It is the tee
       club: off the deck it is the hardest swing in the bag (swing.js
       `deckOver`), so it is never what the game hands you there, only what
       you can take. Back on the tee after a penalty it is in the choice
       again. On a green the bag is the putter alone (syncLie), and in a
       bunker it is the clubs that play from sand, measured at the cap the
       sand puts on them — bag() and the lie cards already say both. */
    function nextClub() {
        var hole = state.world.hole, b = state.world.ball;
        /* A hole that has to be chipped from the tee (`needsLoft`) keeps the
           loft it was handed until the ball is somewhere a putt reaches the
           cup from: then the putter (the owner on The Spoil Tip, v1.390.5:
           "Switch to putter on the top"). */
        if (hole.mini && hole.needsLoft && state.club && !state.course.isRange) {
            if (state.club.id === 'putter') return;
            var rp = rollClub(hole, b);
            if (rp && rp.id === 'putter') { pickClub(rp, true); cueSwap(); }
            return;
        }
        if (hole.mini && !hole.needsLoft && state.club && !state.course.isRange) {
            // Only between the two rolling clubs: a loft taken on purpose stays.
            if (state.club.id !== 'putter' && state.club.id !== 'mallet') return;
            var r = rollClub(hole, b);
            if (r && r !== state.club) { pickClub(r, true); cueSwap(); }
            return;
        }
        if (!hole.longGame || state.course.isRange || !state.club) return;
        if (state.lieBagFor === 'green') return;
        var onTee = Math.abs(b.x - hole.tee.x) + Math.abs(b.z - hole.tee.z) < 0.5;
        var c = teeClub(hole, b, onTee ? null : 'driver');
        if (!c || c === state.club) return;
        pickClub(c, true);
        cueSwap();
    }

    /* The club changed without a hand on it: the pill rings once in the new
       club's colour and the name rolls in. Restarted, not queued — two swaps
       close together (a bunker's, then the distance's) play as one. */
    function cueSwap() {
        if (demo) return;
        var chip = $('club-chip');
        if (!chip) return;
        chip.classList.remove('swapped');
        void chip.offsetWidth;
        chip.classList.add('swapped');
        clearTimeout(cueSwap._t);
        cueSwap._t = setTimeout(function () { chip.classList.remove('swapped'); }, 900);
    }

    /* After every stroke the aim swings round to face the cup from wherever
       the ball stopped, and the camera rides the aim — so the next shot starts
       looking at the flag rather than down the line of the last one. A short
       eased turn rather than a cut, and it gives way the moment anything else
       turns the aim (a drag, a key, the bot): `set` is the yaw it last wrote,
       and a different one means someone else has hold of it. */
    var aimTurn = null;
    var AIM_TURN_SECONDS = 0.65;
    /* …and it tilts as well, when the flag would be off the top of the
       picture from the new lie (render.js `fitPitch`, CONFIG.AIM_PITCH_FIT):
       a seat that came in close for a putt, at the pitch that suited the
       drive, looks at the turf in front of the ball with the pin cut off
       behind the HUD. `pitchWant` is the pitch the player last chose, and
       `pitchSet` the one the turn last wrote: while the camera still sits
       where the turn left it, the next turn measures from what the player
       chose, so a seat flattened for one putt goes back up for the next. A
       drag that tilts the camera is a new choice, and lets go of the turn. */
    var pitchWant = null, pitchSet = null;

    /* On a long hole, overshooting a chip or putt leaves the cup behind you
       (a 180° turn); whipping round in 0.65 s spins the whole green at 400°/s.
       Scale the duration up to LONG_CAM.TURN_MAX and pause a brief beat on
       big turns so the player sees where the ball stopped before it orbits. */
    function aimTurnTiming(diff, hole) {
        var ang = Math.abs(diff);
        if (!G3.longHole(hole)) return { dur: AIM_TURN_SECONDS, delay: 0 };
        var LC = C.LONG_CAM || {};
        var maxDur = LC.TURN_MAX || 1.25;
        var wait = LC.SHORT_WAIT !== undefined ? LC.SHORT_WAIT : 0.12;
        var k = Math.min(1, ang / Math.PI);
        var delay = wait * Math.max(0, Math.min(1, (ang - 0.45) / 1.4));
        return { dur: AIM_TURN_SECONDS + (maxDur - AIM_TURN_SECONDS) * k, delay: delay };
    }

    function nearRealCup(w) {
        var h = w.hole, b = w.ball;
        return !!(h && h.cup && G3.realHole(h) &&
            Math.hypot(b.x - h.cup.x, b.z - h.cup.z) * G3.distance.scale(h) < C.LONG_CAM.NEAR);
    }

    function cupOrbit(h) {
        return G3.realHole(h) && R.cam.mode === 'follow' && !R.cam.lock && C.LONG_CAM.FLY.TURN_MAX > 0;
    }

    /* On a long hole, begin turning state.aim.yaw smoothly toward the cup
       while the ball is still rolling out:
       - as soon as a lofted shot lands (w.firstLand), so closing the distance
         from the chase camera and rotating to face the flag happen together in
         one smooth motion instead of zoom-in then rotate;
       - on a rolling putt near the green, as soon as it passes the flag and is
         still rolling away (overshooting). */
    function tickOvershootTurn(dt) {
        var rate = state.rollTurnRate || 0;
        state.rollTurnRate = 0;
        if (sim || demo || state.course.isRange || R.cam.lock || R.tracking) return;
        var w = state.world, h = w && w.hole;
        if (!h || !h.cup || !G3.longHole(h) || w.sunk || w.splash || w.out) return;
        var b = w.ball, cup = h.cup, o = w.origin;
        var dCup = Math.hypot(b.x - cup.x, b.z - cup.z);
        if (dCup < 0.35) return;
        var landed = !!w.firstLand;
        if (landed && !state.puttTurn && nearRealCup(w)) state.puttTurn = true;
        if (!landed) {
            if (w.inAir) return;
            var LC = C.LONG_CAM || {}, nearM = LC.NEAR || 35;
            if (dCup * G3.distance.scale(h) > nearM) return;
            var ocx = cup.x - o.x, ocz = cup.z - o.z;
            var cbx = b.x - cup.x, cbz = b.z - cup.z;
            if (cbx * ocx + cbz * ocz <= 0) return;
            if (cbx * b.vx + cbz * b.vz <= 0) return;
        }
        var toCup = Math.atan2(cup.x - b.x, cup.z - b.z);
        var diff = Math.atan2(Math.sin(toCup - state.aim.yaw), Math.cos(toCup - state.aim.yaw));
        var ease = landed ? (1 - Math.pow(0.14, dt)) : 1;
        var step = Math.min(Math.abs(diff) * ease, (landed ? 1.85 : 2.1) * dt);
        if (cupOrbit(h)) {
            if (dt <= 0 || (look && look.live)) return;
            var want = R.cupTurnRate(diff, rate, dt, state.puttTurn);
            state.rollTurnRate = Math.sign(want) * Math.min(Math.abs(want), step / dt);
            state.aim.yaw += state.rollTurnRate * dt;
            return;
        }
        if (step > 1e-5) state.aim.yaw += (diff >= 0 ? step : -step);
    }

    // `short` is how far from the flag to stop, on the side the aim came from.
    function turnToCup(short) {
        var b = state.world.ball, cup = P.bellGoal(state.world.hole).cup;
        if (Math.hypot(cup.x - b.x, cup.z - b.z) < 1e-3) return;
        var to = turnTowards(state.aim.yaw, Math.atan2(cup.x - b.x, cup.z - b.z), 1);
        if (short) {
            var gap = to - state.aim.yaw;
            to = Math.abs(gap) <= short ? state.aim.yaw : to - (gap > 0 ? short : -short);
        }
        turnAim(to);
    }

    function turnAim(to) {
        var b = state.world.ball;
        if (pitchSet === null || R.cam.pitch !== pitchSet) pitchWant = R.cam.pitch;
        var tilt = R.fitPitch ? R.fitPitch(state.world.hole, b, to, pitchWant) : R.cam.pitch;
        /* Under the camera director the way round is already planned, and most
           of it done by now: the aim goes along with the camera. */
        if (R.tracking) {
            var was = R.cam.pitch;
            if (state.phase === 'aim' && !R.cam.lock && R.trackRest(b, to, tilt)) {
                R.cam.pitch = pitchSet = tilt;
                state.rollTurnRate = 0;
                state.aim.yaw = R.trackYaw();
                aimTurn = { track: true, to: to, set: state.aim.yaw };
                return;
            }
            R.cam.pitch = was;
        }
        var tm = aimTurnTiming(to - state.aim.yaw, state.world.hole);
        // Carry a rolling turn through the stop. A fresh turn can still pause
        // briefly so the player sees where the ball finished.
        // Leave small adjustments (including almost pure tilt) on the
        // usual smoothstep if its peak speed and acceleration already fit.
        var angle = Math.abs(to - state.aim.yaw), F = R.turnLimits(state.puttTurn);
        var orbit = cupOrbit(state.world.hole) && angle > 1e-5 &&
            (!!state.rollTurnRate || 1.5 * angle > F.max * tm.dur ||
             (F.acc > 0 && 6 * angle > F.acc * tm.dur * tm.dur));
        var rate = orbit ? state.rollTurnRate || 0 : 0;
        state.rollTurnRate = 0;
        aimTurn = { from: state.aim.yaw, to: to, t: 0, dur: tm.dur, delay: rate ? 0 : tm.delay, set: state.aim.yaw,
                    orbit: orbit, rate: rate,
                    pFrom: R.cam.pitch, pTo: tilt, pSet: R.cam.pitch };
    }

    function tickAimTurn(dt) {
        if (!aimTurn) return;
        if (sim || demo || state.phase !== 'aim' || state.aim.yaw !== aimTurn.set) { aimTurn = null; return; }
        if (aimTurn.track) {
            var on = R.trackYaw();
            if (on !== null) {
                if (dt > 0) aimTurn.pace = (on - state.aim.yaw) / dt;
                state.aim.yaw = aimTurn.set = on;
                return;
            }
            /* The camera is there, or was let go of on the way (a pinch, the
               club going back): what is left of the turn is an ordinary one. */
            if (look && look.live) { aimTurn = null; return; }
            if (Math.abs(aimTurn.to - state.aim.yaw) < 0.002) { state.aim.yaw = aimTurn.to; aimTurn = null; return; }
            // …at the pace it had, on the quicker of the two limits.
            state.rollTurnRate = aimTurn.pace || 0;
            state.puttTurn = true;
            turnToCup();
            if (!aimTurn || aimTurn.track) return;
        }
        if (aimTurn.delay > 0) {
            aimTurn.delay -= dt;
            if (aimTurn.delay > 0) return;
            dt = -aimTurn.delay;
            aimTurn.delay = 0;
        }
        if (dt <= 0) return;
        aimTurn.t = Math.min(1, aimTurn.t + dt / (aimTurn.dur || AIM_TURN_SECONDS));
        var tilt = aimTurn.t * aimTurn.t * (3 - 2 * aimTurn.t);
        var span = aimTurn.to - aimTurn.from, e = tilt;
        if (aimTurn.orbit) {
            if (look && look.live) { aimTurn = null; return; }
            var left = aimTurn.to - state.aim.yaw;
            aimTurn.rate = R.cupTurnRate(left, aimTurn.rate, dt, state.puttTurn);
            var remaining = left - aimTurn.rate * dt;
            e = Math.abs(remaining) < 1e-8 ? 1 : 1 - remaining / span;
            // A tiny amount of yaw left at rest must not snap the pitch.
            tilt = Math.min(tilt, e);
        }
        state.aim.yaw = aimTurn.set = aimTurn.from + span * e;
        // The tilt gives way on its own terms: a drag up or down has hold of it.
        if (aimTurn.pSet !== null && R.cam.pitch === aimTurn.pSet) {
            R.cam.pitch = aimTurn.pSet = pitchSet = aimTurn.pFrom + (aimTurn.pTo - aimTurn.pFrom) * tilt;
        } else aimTurn.pSet = null;
        if (e >= 1 && (tilt >= 1 || aimTurn.pSet === null || aimTurn.pFrom === aimTurn.pTo)) aimTurn = null;
    }

    /* On the green, the putter and nothing else.

       Nobody walks up to a ball twelve feet from the pin holding a driver, and
       for a long time the game made you remember not to: the club stayed in
       your hand from the tee all the way to the hole, so the commonest thing
       that happened on Ashdown Park's greens was a full swing nobody meant to
       play. Then arriving on a green handed you the putter but let you put it
       back, and a chip off the putting surface was still one key away — a
       shot no real course allows, played from the one place every club but
       one is the wrong club.

       So a ball at rest on a long-game green is played with the putter, and
       the bag says so: `bag()` is the putter alone until the ball is off the
       green again, at which point the whole bag comes back. Off the green the
       putter stays in it, because putting from the fringe is a real shot.

       It is the **long game only**, and that restriction is the whole reason
       this is safe. Most of the courses are mini golf, where the floor is
       green from the tee mat to the cup and choosing loft over the thing in
       the way is the entire game — taking the bag away there would end it.
       `hole.longGame` is read off the ground rather than off the course id
       (courses.build), so a hole with fairway and rough on it gets this and a
       lane does not; the range is left alone, because its tee mat is green. */
    /* And in a bunker, the bag without the driver.

       A club whose `sand` is 0 cannot be swung from sand (physics.playable),
       so while the ball sits in a bunker the bag is everything else — the
       irons capped (physics.fromLie), the wedges and the putter whole. If the
       driver was in your hand it is swapped for the next club down the bag
       that will play, which is the 5 iron. Any hole but the range, whose tee
       mat is all there is to stand on. */
    // Settings follow the hole, including a real hole in a mixed round.
    /* How long the clubs are on the real courses (the owner, 2026-12-23): `auto`
       goes by the golf handicap, `own` by the one on the slider, and the rest
       are a named player's (G3.REAL_LENGTHS). README → "Handicap". */
    var REAL_BAG_KEY = 'golf3d.realBag', REAL_OWN_KEY = 'golf3d.realOwn';
    var REAL_MODES = ['auto', 'bogey', 'scratch', 'tour', 'own'];
    var realMode = 'auto', realOwn = 10;

    function loadRealBag() {
        try {
            var m = localStorage.getItem(REAL_BAG_KEY), own = parseFloat(localStorage.getItem(REAL_OWN_KEY));
            // 'bogey' from before there was an Auto was the default, not a choice.
            if (m === 'bogey' && localStorage.getItem(REAL_BAG_KEY + '.v2') === null) m = 'auto';
            if (REAL_MODES.indexOf(m) >= 0) realMode = m;
            if (isFinite(own)) realOwn = Math.max(G3.REAL_LENGTHS.tour, Math.min(G3.REAL_LENGTHS.bogey, own));
        } catch (e) { /* defaults */ }
    }

    function saveRealBag() {
        try {
            localStorage.setItem(REAL_BAG_KEY, realMode);
            localStorage.setItem(REAL_BAG_KEY + '.v2', '1');
            localStorage.setItem(REAL_OWN_KEY, String(realOwn));
        } catch (e) { /* session only */ }
    }

    function golfHcp() { return G3.handicap.current(hcpList('golf')); }

    // The handicap a choice plays its clubs at.
    function realHcpOf(mode) {
        return mode === 'auto' ? golfHcp() : mode === 'own' ? realOwn : G3.REAL_LENGTHS[mode];
    }

    // How far a club goes at a handicap, in whole metres.
    function realMetres(id, hcp) {
        return Math.round(G3.realBagAt(hcp).filter(function (c) { return c.id === id; })[0].total * C.LONG_M) + ' m';
    }

    function realReach(hcp) {
        return 'driver ' + realMetres('driver', hcp) + ', 7 iron ' + realMetres('iron', hcp);
    }

    // The slider runs the way the clubs grow: `at` is minus the handicap.
    function syncRealOwn(hcp) {
        var name = G3.handicap.format(hcp);
        $('real-own-now').textContent = 'Handicap ' + name;
        $('real-own-slider').value = -hcp;
        $('real-own-slider').setAttribute('aria-valuetext', 'Handicap ' + name + ', ' + realReach(hcp));
        $('real-reach').textContent = 'Full shots on level turf: ' + realReach(hcp) + '.' +
            (realMode === 'auto' ? ' They grow as your handicap falls.' : '');
    }

    function syncRealBag(hole) {
        var real = G3.realHole(hole);
        $('real-bag').hidden = !real;
        if (!real) return;
        REAL_MODES.forEach(function (name) {
            var btn = $('bag-' + name), on = realMode === name;
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
            btn.classList.toggle('on', on);
            btn.querySelector('small').textContent = (name === 'auto' ? 'Handicap ' + G3.handicap.format(golfHcp()) + ' \u00b7 ' : '') +
                realMetres('driver', realHcpOf(name));
        });
        $('real-own').hidden = realMode !== 'own';
        syncRealOwn(realHcpOf(realMode));
    }

    function chooseRealBag(name, own) {
        var hole = state && state.world && state.world.hole;
        if (!G3.realHole(hole) || (name === realMode && own === undefined)) return;
        if (state.phase !== 'aim' || state.world.moving || swipe || sim || demo) {
            toast('Choose a bag between shots');
            syncRealBag(hole);
            return;
        }
        realMode = name;
        if (own !== undefined) realOwn = own;
        saveRealBag();
        G3.realHcp = realHcpOf(realMode);
        // Refresh the selected club, the lie restrictions and distance cards
        // together, preserving the current ball, aim and fraction of a swing.
        var current = state.club.id;
        state.bag = G3.bagFor(hole);
        state.lieBagFor = 'refresh';
        syncLie();
        pickClub(clubById(current), true);
        syncRealBag(hole);
    }

    function syncLie() {
        var hole = state.world.hole, b = state.world.ball, putter = null, i;
        for (i = 0; i < state.bag.length; i++) if (state.bag[i].id === 'putter') putter = state.bag[i];
        var under = state.course.isRange ? null : P.surfaceUnder(hole, b.x, b.z, b.y + P.stepUp(hole));
        var kind = under ? P.lieOf(under.pad, hole) : null;
        var lieBag = null, why = null;
        if (putter && hole.longGame && kind === 'green') {
            lieBag = [putter];
            why = 'green';
        } else if (kind === 'sand') {
            lieBag = state.bag.filter(function (c) { return P.playable(c, kind); });
            if (lieBag.length && lieBag.length < state.bag.length) why = 'sand';
            else lieBag = null;
        } else if (hole.longGame && C.LIE_POWER && C.LIE_POWER[kind] !== undefined) {
            // The rough keeps the whole bag; only the cards change.
            why = kind;
        }
        if (why === (state.lieBagFor || null)) return;
        state.greenBag = lieBag;
        state.lieBagFor = why;
        // The cards in the bag say what each club reaches from here.
        state.lieCards = why === 'sand' ? lieCards(lieBag, kind, hole) :
            why && why !== 'green' ? lieCards(state.bag, kind, hole) : lieCards(state.bag, null, hole);
        if (G3.bag && G3.bag.setLie) G3.bag.setLie(state.lieCards);
        if (G3.bag && G3.bag.setBag) G3.bag.setBag(bag());
        if (why === 'green' && state.club !== putter) {
            pickClub(putter, true);
            cueSwap();
        } else if (why === 'sand' && lieBag.indexOf(state.club) < 0) {
            // The next club down the bag that will play from here.
            var at = state.bag.indexOf(state.club), next = lieBag[0];
            for (i = at + 1; i < state.bag.length; i++) {
                if (lieBag.indexOf(state.bag[i]) >= 0) { next = state.bag[i]; break; }
            }
            pickClub(next, true);
            cueSwap();
            toast('In the bunker — no driver from sand');
        } else {
            syncClubs();
        }
    }

    /* A club's card as the lie leaves it: carry, total and power at the
       ceiling the lie allows (physics.lieCeiling), measured exactly as the
       club's own card is — a full swing on a flat, windless fairway
       (tests.html, "what the card says"). Only for a club the lie caps;
       the rest keep their own card. Measured once a club and kept. */
    /* And on a long hole every lofted club gets one, because its card in
       config.js is the mini golf flight's and a long hole flies the long
       game's air (CONFIG.AIR): the same full swing, a longer carry and a
       shorter run. `kind` null is the fairway, uncapped. */
    var lieCardMemo = {};
    function lieCards(clubs, kind, hole) {
        var out = null, air = G3.longHole(hole), real = G3.realHole(hole);
        clubs.forEach(function (club) {
            var cap = kind ? P.lieCeiling(club, kind) : club.power;
            if (!club.total || !(cap < club.power || (air && club.loft > 0))) return;
            var key = club.id + '|' + cap + '|' + kind + '|' + air + '|' + real;
            if (!lieCardMemo[key]) {
                var field = {
                    pads: [G3.authoring.pad(-60, -10, 120, 160, 0, 'fairway', 0, 0)],
                    water: [], walls: [], tee: { x: 0, z: 0, y: 0 }, cup: { x: 0, z: 140, y: 0 },
                    longGame: air, estate: real ? { real: true } : null
                };
                var w = P.createWorld(field, { x: 0, z: 0, y: G3.ballR(field) }, 0), i;
                P.launch(w, 0, cap, club.loft, club.bite);
                for (i = 0; i < 4000 && !w.firstLand; i++) P.advance(w, C.SIM_DT, {});
                var carry = w.firstLand ? w.firstLand.z : 0;
                P.settle(w);
                lieCardMemo[key] = { power: Math.round(cap * 10) / 10, carry: carry, total: w.ball.z };
                // Which lie cut it, for the card's band and the picker; none when uncut.
                if (cap < club.power) lieCardMemo[key].lie = kind;
            }
            (out = out || {})[club.id] = lieCardMemo[key];
        });
        return out;
    }

    function holeComplete(pickedUp) {
        var hole = state.course.holes[state.holeIndex];
        // In the cup: the stroke that put it there needs no explaining.
        fadeSwingCard();
        if (state.course.isRange) {
            /* Out of 'rolling' at once: a holed ball stays done, and left in
               that phase the frame loop asks again every frame until the reset
               — which used to play the ace, and say so, a hundred times. */
            state.phase = 'holed';
            var d = Math.hypot(hole.cup.x - hole.tee.x, hole.cup.z - hole.tee.z);
            toast('In the cup from ' + G3.distance.said(d, hole) + '!', 'good');
            // Holed is on a green by any reading — it counts for the line lesson.
            if (school.lesson === 'line' && !state.shotOver) creditLesson('line', 'Holed it, inside the line.');
            lmFinish(state.world);
            setTimeout(function () {
                if (state && state.course.isRange) resetRangeBall();
            }, 1800);
            return;
        }
        if (pickedUp) state.strokes = hole.par + C.PICKUP;
        state.scores[state.holeIndex] = state.strokes;
        if (state.course.isEndless && !demo && !autoUsed) noteEndless(hole.place && hole.place.world);
        if (atStake()) noteRun();
        logPlayHere(hole, pickedUp);
        state.phase = 'holed';
        holdRound();
        syncSwing();
        /* The victory lap: the camera leaves the seat and goes round the cup
           while the score is up (render.js → startLap). Not for a ball picked
           up, which won nothing, and not in the demo, which has its own orbit. */
        if (!pickedUp && !demo && R.startLap) {
            var cheer = cheerFor(hole);
            var spot = cheer && G3.bag.address.cheer(cheer);
            if (!spot) cheer = null;
            R.startLap(hole, spot);
        }
        var noted = noteHole(hole);
        if (noted && !pickedUp && G3.pacer) G3.pacer.offer(paceKey(state.holeIndex), hole, state.strokes, pace.tapes);

        var t = S.term(state.strokes, hole.par);
        if (pickedUp) A.out();

        var last = state.holeIndex === state.course.holes.length - 1;
        if (pickedUp) {
            $('banner-term').textContent = 'Picked up';
            $('banner-term').className = 'banner-term over';
            $('banner-detail').textContent = C.PICKUP + ' over par · scored ' + state.strokes;
            $('banner').className = 'banner show';
        } else if (t.kind === 'ace') {
            $('banner-term').textContent = 'ACE!';
            $('banner-term').className = 'banner-term ace';
            $('banner-detail').textContent = 'Hole in one';
            $('banner').className = 'banner show ace';
        } else {
            $('banner-term').textContent = t.label;
            $('banner-term').className = 'banner-term ' + t.kind;
            $('banner-detail').textContent = state.strokes + (state.strokes === 1 ? ' stroke' : ' strokes');
            $('banner').className = 'banner show';
        }
        if (cheer) $('banner').classList.add('cheer');
        drawBannerStars(noted);
        drawHoleScore();
        var up = multi() ? nextToPlay() : -1;
        if (up < 0 && !last) prepareNext();
        if (multi()) {
            $('banner-detail').textContent = state.players[state.turn].name + ' · ' +
                $('banner-detail').textContent;
        }
        /* No button to press: the score is shown for a beat and the game
           walks on by itself (tickHoleEnd). A tap or Enter skips the wait. */
        endWait = C.HOLE_END.SHOW + (last ? C.HOLE_END.LAST : 0) + (cheer === 'ace' ? C.HOLE_END.ACE : cheer && replayWorth(hole, t.kind) ? C.HOLE_END.CHEER : 0);
        /* An ace gets shown again, at once: an instant replay, the moment
           the drop has landed, with the banner held back until it is over —
           Autoplay included, since the replay holds the frame and the walk
           waits on it, but not the demo, which has nobody watching it. After
           that, as often as anybody asks. */
        var taped = replayWorth(hole, t.kind) && G3.replay.playable(G3.replay.finish(tape), hole);
        $('banner-replay').hidden = !taped;
        if (taped && !demo) {
            var at = state.holeIndex, course = state.course;
            var shown = $('banner').className;
            $('banner').className = 'banner';
            replayTimer = setTimeout(function () {
                replayTimer = 0;
                if (!state || state.course !== course || state.holeIndex !== at ||
                    state.phase !== 'holed') return;
                // Anything that stops it playing still owes the banner.
                if (!modalUp()) playReplay(shown);
                if (!replay) { $('banner').className = shown; payCelebration(); }
            }, C.REPLAY.DELAY * 1000);
        }
        syncHud();
    }

    /* ── the ace replay ─────────────────────────────────────────────────

       The tape is replay.js's; this plays it. While it runs it owns the frame
       — the world on screen is the tape's, not the game's, and the game's own
       ball is sitting in the cup waiting for it to finish — and every key and
       press ends it, the way they end the flyover. */
    var tape = null;            // the shot in flight, or the last one played

    /* ── the best ball (pacer.js) ── */
    var pace = { tapes: [], best: null, at: null }, paceTold = false;
    function paceKey(i) { var ref = holeRef(i); return ref.id + ':' + ref.index; }
    function pacerWanted() {
        try { return localStorage.getItem(C.PACER_KEY) !== '0'; } catch (e) { return true; }
    }
    function startPacer(i) {
        var c = state.course, hole = c.holes[i];
        pace = { tapes: [], best: null, at: null };
        R.state.pacer = null;
        if (!G3.pacer || demo || c.isRange || c.isEndless || c.isForge || multi() || !pacerWanted()) return;
        pace.best = G3.pacer.get(paceKey(i), hole);
        if (pace.best) pace.at = { x: 0, y: 0, z: 0, tail: null, tails: [0, 1, 2, 3, 4, 5, 6].map(function () { return { x: 0, y: 0, z: 0 }; }) };
    }
    /* Its n-th stroke on the clock of your n-th, so a slower playback slows
       both; between strokes it lies where that one ended, and once it is in
       the cup it is gone. */
    function stepPacer() {
        var b = pace.best, n = pace.tapes.length - 1, p = pace.at;
        if (!b || n < 0 || n >= b.shots.length || sim || replay || (state.phase !== 'aim' && state.phase !== 'rolling')) { R.state.pacer = null; return; }
        var shot = b.shots[n], t = R.cam.shotT || 0, end = G3.pacer.length(shot), going = t < end;
        if (n === b.shots.length - 1 && t > end + 0.3) { R.state.pacer = null; return; }
        G3.pacer.at(shot, t, p);
        p.tail = going ? p.tails : null;
        if (going) p.tails.forEach(function (q, i) { G3.pacer.at(shot, t - (i + 1) * 0.045, q); });
        R.state.pacer = p;
        if (!paceTold) { paceTold = true; toast('The faint ball is your best round here: ' + b.n + (b.n === 1 ? ' stroke' : ' strokes'), '', 3500); }
    }
    function syncPacer() {
        var on = pacerWanted();
        $('btn-pacer').classList.toggle('on', on);
        $('btn-pacer').setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    function togglePacer() {
        var on = !pacerWanted();
        try { localStorage.setItem(C.PACER_KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
        syncPacer();
        if (on) { var t = pace.tapes; startPacer(state.holeIndex); pace.tapes = t; } else { pace.best = null; R.state.pacer = null; }
        toast(on ? 'Best ball on: your best round on a hole plays beside you' : 'Best ball off');
    }
    var celeOwed = false;       // the drop was quiet: the celebration is the replay's

    /* The celebration is for a hole in one only (the owner, v1.204.0: "wasn't
       celebration animation only in hole in one"); any other drop gets the
       plain pop. A ball holed on the range is a hole in one by definition. */
    function celebrates() {
        if (!state || !state.course) return false;
        if (state.course.isRange) return true;
        var hole = state.course.holes[state.holeIndex];
        var kind = S.term(state.strokes, hole.par).kind;
        // On a real course an ace is rare enough that an eagle or better
        // goes off too (the owner, 2026-12-17).
        return kind === 'ace' || (kind === 'great' && G3.realHole(hole));
    }

    /* How the golfer takes a ball holed: a kind of cheer, by the score (bag.js
       `ACT.CHEER`). The owner, 2026-12-22: "He can celebrate of he does a good
       shot as well. Like a long putt or birde or better", then "have some more
       celebration animations. Make them dependent on the score on the hole". */
    function cheerFor(hole) {
        if (!C.GOLFER || !G3.realHole(hole) || !G3.bag || !G3.bag.address) return null;
        var kind = S.term(state.strokes, hole.par).kind;
        if (kind === 'par' || kind === 'over') {
            if (replayWorth(hole, kind)) return 'long';
            return kind === 'par' ? 'par' : state.strokes - hole.par > 1 ? 'bad' : 'over';
        }
        return kind;
    }
    /* …and what they think of one that stayed out, told at the next ball: a
       duff, a shank, a strike the big word called bad or a ball lost is one
       they answer for, and an approach left by the flag is one to enjoy. */
    var FEEL = { FROM_M: 60, TO_M: 4 };
    function golferFeels(w) {
        var bad = state.struckBad, from = state.track && state.track[0], cup = w.hole.cup;
        state.struckBad = false;
        if (demo || !C.GOLFER || !G3.realHole(w.hole) || !G3.bag || !G3.bag.address) return;
        function off(p) { return Math.hypot(p.x - cup.x, p.z - cup.z) * C.LONG_M; }
        if (bad || w.splash || w.out) G3.bag.address.react('BAD');
        else if (cup && from && !state.course.isRange && off(from) > FEEL.FROM_M && off(w.ball) < FEEL.TO_M) G3.bag.address.react('GOOD');
    }

    /* The caddie companion (critter.js) on the same shot, on every course and
       straight away: it sits by the bag, which is on the screen already. It
       asks before the golfer, who puts `struckBad` away. A ball holed is
       answered as it drops (`sinkFeedback`), since the bag goes off for the
       lap. Most shots are neither here nor there and get no more than a look,
       or, now and then, its party piece, which has nothing to do with them. */
    var TRICK_ODDS = 0.3;
    var NEAR = { SHARE: 0.12, FROM: 6 };          // left this share of the way, from this far, is a good one
    function caddieFeels(w) {
        if (demo || !G3.bag || !G3.bag.caddie) return;
        var from = state.track && state.track[0], cup = w.hole.cup, act = null;
        function off(p) { return Math.hypot(p.x - cup.x, p.z - cup.z); }
        if (w.splash) act = 'splash';
        else if (state.struckBad || w.out) act = 'bad';
        else if (cup && from && !state.course.isRange && off(from) > NEAR.FROM && off(w.ball) < off(from) * NEAR.SHARE) act = 'joy';
        else if (inSand(w)) act = 'sand';
        act = oracleJudges(w) || act;
        if (!act && !state.course.isRange && Math.random() < TRICK_ODDS) act = 'trick';
        if (act) G3.bag.caddie.react(act);
    }
    function inSand(w) {
        var b = w.ball, under = w.splash || w.holed ? null : P.surfaceUnder(w.hole, b.x, b.z, b.y + P.stepUp(w.hole));
        return !!under && (under.pad.kind === 'sand' || under.pad.kind === 'beach');
    }
    var CADDIE_HOLED = { ace: 'ace', great: 'ace', good: 'joy', par: 'joy', over: 'meh', bad: 'bad' };
    function caddieHoled(w) {
        if (demo || !G3.bag || !G3.bag.caddie) return;
        var kind = S.term(state.strokes, w.hole.par).kind;
        if (kind === 'over' && state.strokes - w.hole.par > 1) kind = 'bad';
        G3.bag.caddie.react(oracleJudges(w) === 'right' && kind !== 'ace' ? 'right' : CADDIE_HOLED[kind] || 'joy');
    }

    /* ── the Oracle of Balls ─────────────────────────────────────────────

       One of the companions (critter.js `oracle`; the owner: "Something more
       abstract? Oracle of balls?") says how the shot will end before it is
       played, in a small bubble over its turban, and answers for it afterwards.

       **It knows nothing.** The prophecy is drawn from a hat (`PROPHECY`),
       with no look at the hole, the wind, the club or the aim, so there is
       nothing in it to play by and a record made beside it is a fair one. Do
       not make it cleverer. Always off the tee and before half the other
       shots; never twice running; gone as the thumb goes down on the pad. */
    var PROPHECY = {
        // what it claims: [how often, the test of it, its wordings]
        left:  [3, function (e) { return e.side < -0.02; }, ['Left. It is always left.', 'This ball dreams of left.', 'The left is calling.']],
        right: [3, function (e) { return e.side > 0.02; }, ['Right. In one sense only.', 'I feel a pull to the right.', 'It will go right. Not well. Right.']],
        short: [3, function (e) { return e.far < 0.97; }, ['Short. Like life.', 'It will tire before the flag.', 'Not enough. Never enough.']],
        far:   [3, function (e) { return e.far > 1.03; }, ['Long. So very long.', 'It will pass the flag and not wave.', 'Farther than you want.']],
        fine:  [3, function (e) { return e.fine; }, ['This one will be lovely.', 'The flag expects you.', 'I see joy. Brief, but joy.']],
        bad:   [2, function (e) { return e.bad; }, ['Do not look.', 'I see a sad face. Yours.', 'Oh. Oh no.']],
        water: [2, function (e) { return e.water; }, ['I see water. It sees you.', 'Something will be wet.', 'A fish has been told.']],
        sand:  [2, function (e) { return e.sand; }, ['Sand. So much sand.', 'You will visit a beach.', 'I smell a rake.']],
        holed: [2, function (e) { return e.holed; }, ['It goes in. I have seen it.', 'I hear a rattle in a cup.', 'The hole is hungry.']]
    };
    var ORACLE_SAYS = {
        right: ['As foretold.', 'I said so.', 'The balls never lie.', 'Even I am surprised.'],
        wrong: ['The ball lied.', 'I meant yesterday.', 'The stars moved.', 'I was upside down.', 'In another world, yes.']
    };
    var ORACLE = { TEE_S: 1.6, NEXT_S: 3.4, STAY_S: 4.5, VERDICT_S: 2.8, ODDS: 0.5 };
    var oracle = { at: null, strokes: -1, wait: 0, claim: null, last: null, left: 0, seen: 0, hits: 0, x: null, y: null };

    function oneOf(list) { return list[Math.floor(Math.random() * list.length)]; }
    function oracleSays(text, secs) {
        var el = $('oracle-says');
        $('oracle-text').textContent = text;
        el.hidden = false;
        oracle.left = secs;
        oracle.w = el.offsetWidth; oracle.h = el.offsetHeight; oracle.x = null;
    }
    function oracleHush() { if (oracle.left) { oracle.left = 0; $('oracle-says').hidden = true; } }

    // The shot is over: was it so? The act that goes with the answer, or null if it had said nothing.
    function oracleJudges(w) {
        var c = oracle.claim, from = state.track && state.track[0], cup = w.hole.cup;
        oracle.claim = null;
        if (!c || !from || !cup) return null;
        var dx = cup.x - from.x, dz = cup.z - from.z, d2 = dx * dx + dz * dz || 1, b = w.ball, mx = b.x - from.x, mz = b.z - from.z;
        var e = {
            far: w.holed ? 1 : (mx * dx + mz * dz) / d2, side: w.holed ? 0 : (mz * dx - mx * dz) / d2,
            holed: !!w.holed, water: !!w.splash, sand: inSand(w),
            bad: !!(w.splash || w.out || state.struckBad), fine: !!w.holed || (!w.splash && !w.out && Math.hypot(b.x - cup.x, b.z - cup.z) < Math.sqrt(d2) * NEAR.SHARE)
        };
        var so = !!PROPHECY[c][1](e);
        oracle.seen++;
        if (so) oracle.hits++;
        // Every fourth time it keeps the score, whatever the score is.
        oracleSays(oracle.seen % 4 ? oneOf(ORACLE_SAYS[so ? 'right' : 'wrong']) : 'That makes ' + oracle.hits + ' of ' + oracle.seen + '.', ORACLE.VERDICT_S);
        return so ? 'right' : 'wrong';
    }

    function tickOracle(dt) {
        var pal = G3.bag && G3.bag.caddie && G3.bag.caddie.state;
        if (!pal || !pal.it || pal.id !== 'oracle') { oracle.claim = null; oracleHush(); return; }
        if (state.phase === 'aim' && (oracle.at !== state.world || oracle.strokes !== state.strokes)) {
            // The next ball to be played, or the same one again.
            oracle.at = state.world; oracle.strokes = state.strokes; oracle.claim = null;
            oracle.wait = !state.strokes ? ORACLE.TEE_S : Math.random() < ORACLE.ODDS ? ORACLE.NEXT_S : 0;
        }
        var quiet = demo || auto || sim || state.course.isRange || !pal.box || !$('coach').hidden;
        if (oracle.wait > 0 && state.phase === 'aim') {
            if (swipe) oracle.wait = 0;         // too late to say so now
            else if (!quiet && (oracle.wait -= dt) <= 0) {
                var hat = [];
                Object.keys(PROPHECY).forEach(function (k) { for (var n = PROPHECY[k][0]; n > 0 && k !== oracle.last; n--) hat.push(k); });
                oracle.claim = oracle.last = oneOf(hat);
                G3.bag.caddie.react('foresee');
                oracleSays(oneOf(PROPHECY[oracle.claim][2]), ORACLE.STAY_S);
            }
        }
        if (!oracle.left) return;
        oracle.left = Math.max(0, oracle.left - dt);
        if (!oracle.left || swipe || !pal.box) { oracle.left = 1; oracleHush(); return; }
        // Over its head, wherever that is this frame, and never off the edge of the screen.
        var st = $('stage'), sw = st.clientWidth, mid = ((pal.box.x0 + pal.box.x1) / 4 + 0.5) * sw;
        var x = Math.round(Math.max(8, Math.min(sw - oracle.w - 8, mid - oracle.w / 2)));
        var y = Math.round((0.5 - pal.box.y1 / 2) * st.clientHeight - oracle.h - 14);
        // Not while it hops on to the stroke card or off: the bubble would ride across the verdict.
        $('oracle-says').style.visibility = pal.up > 0 && pal.up < 1 ? 'hidden' : '';
        if (x === oracle.x && y === oracle.y) return;
        oracle.x = x; oracle.y = y;
        $('oracle-says').style.transform = 'translate(' + x + 'px,' + y + 'px)';
        $('oracle-tail').style.left = Math.round(Math.max(10, Math.min(oracle.w - 26, mid - x - 8))) + 'px';
    }

    // Will the ball that just dropped be replayed? (holeComplete's own test, asked early.)
    function aceReplayAhead() {
        if (demo || !state || state.course.isRange || !G3.replay) return false;
        var hole = state.course.holes[state.holeIndex];
        return celebrates() && replayWorth(hole, S.term(state.strokes, hole.par).kind) && G3.replay.playable(tape, hole);
    }
    // Will it be shown again at all (an ace, or on a real course a birdie or a long one)?
    function replayWorth(hole, kind) {
        return !!(G3.replay && G3.replay.worth(tape, hole, kind));
    }

    // The replay did not get as far as the drop: the celebration goes off now, over the real cup.
    function payCelebration() {
        if (!celeOwed) return;
        celeOwed = false;
        var hole = state && state.course.holes[state.holeIndex];
        if (hole && R.celebrate) R.celebrate(hole.cup.x, R.state.cupTop === undefined ? hole.cup.y : R.state.cupTop, hole.cup.z);
    }
    var replay = null;          // { tape, t, i, cut, struck, banner, ball, world }
    var replayTimer = 0;
    var replayIntent = { show: false, yaw: 0, power: 0, loft: 0, bite: 0, over: 0 };

    // `banner` is the class to put back afterwards, for a banner that was
    // never shown; from the button it is the click, and the banner is up.
    function playReplay(banner) {
        var hole = state.course.holes[state.holeIndex];
        if (!G3.replay || !G3.replay.playable(tape, hole) || replay) return;
        clearTimeout(replayTimer);
        replayTimer = 0;
        var ball = G3.replay.sample(tape, 0, {});
        if (!R.startReplay(hole, ball)) return;
        replay = {
            tape: tape,
            t: -C.REPLAY.PRE,
            i: 0,
            cut: false,
            struck: false,
            banner: typeof banner === 'string' ? banner : $('banner').className,
            ball: ball,
            // `origin` for the tracer (render.js stepTracer), which reads it on
            // a long hole: a real course's birdie putt was the first such replay.
            world: { hole: hole, ball: ball, time: ball.time, moving: false, sunk: false,
                     origin: { x: ball.x, y: ball.y, z: ball.z } }
        };
        R.state.lastBall.set(ball.x, ball.y, ball.z);
        $('banner').className = 'banner';
        syncReplayChrome(true);
    }

    // `keep` leaves the banner down — for a replay ended by the hole going away.
    function endReplay(keep) {
        clearTimeout(replayTimer);
        replayTimer = 0;
        // Skipped before its drop, the celebration is still owed; a hole going away owes nothing.
        if (keep) celeOwed = false;
        if (!replay) return;
        var banner = replay.banner;
        replay = null;
        R.stopReplay();
        if (state && state.world) {
            var b = state.world.ball;
            R.state.lastBall.set(b.x, b.y, b.z);
        }
        if (!keep) $('banner').className = banner;
        syncReplayChrome(false);
        if (!keep) payCelebration();
    }

    function syncReplayChrome(on) {
        $('replay-tag').hidden = !on;
        $('stage').classList.toggle('replaying', on);
        document.body.classList.toggle('replaying', on);
    }

    // Any key, any press: the replay is over. Captured, so the press that ends
    // it does nothing else — Enter would otherwise also walk to the next hole.
    function skipReplay(e) {
        if (!replay) return;
        endReplay(false);
        e.stopPropagation();
        if (e.type === 'keydown') e.preventDefault();
    }

    function tickReplay(dt) {
        var r = replay, RP = C.REPLAY, RE = G3.replay;
        var end = RE.length(r.tape);
        /* The hold after the drop runs on the wall clock. It used to take the
           tape's rate like the rest, and once the ball is in the cup that rate
           is SLOW — so HOLD's 1.8 seconds played as nearly five, with nothing
           moving on screen, before the banner came back. */
        var rate = r.t < 0 || r.t >= end ? 1 : RE.rate(r.tape, r.t, r.ball);
        // The tape is shown at its live pace (playback); the hold is not.
        if (r.t >= 0 && r.t < end) rate *= playback(state.world.hole);
        r.t += dt * rate;
        /* …and it holds on past HOLD while the celebration is still going
           off, up to HOLD_MAX: cutting back to the banner half way through
           one is the replay talking over the best part of it. */
        var held = r.t - end;
        if (held >= RP.HOLD && (held >= RP.HOLD_MAX || !(R.celebrating && R.celebrating()))) { endReplay(false); return; }

        var s = RE.sample(r.tape, Math.max(0, r.t), r.ball);
        if (r.t < 0) { s.vx = s.vy = s.vz = 0; }
        if (r.t >= 0 && !r.struck) {
            r.struck = true;
            R.divot(s.x, s.y - G3.ballR(state.world.hole), s.z, r.tape.yaw, r.tape.feel, r.tape.kind);
            A.putt(r.tape.feel, r.tape.club, r.tape.kind);
        }
        // What the ball ran into on the way, once each, as it passes.
        var f = r.tape.frames, k, ev, spd;
        for (k = r.i + 1; k <= s.i; k++) {
            ev = f[k].ev;
            if (!ev) continue;
            spd = Math.sqrt(f[k].vx * f[k].vx + f[k].vy * f[k].vy + f[k].vz * f[k].vz);
            if (ev & RE.BOUNCE) A.bounce(Math.sqrt(f[k].vx * f[k].vx + f[k].vz * f[k].vz));
            if (ev & RE.LAND) A.land(spd);
            if (ev & RE.RIM) A.rim(spd);
            if (ev & RE.SUNK) {
                celeOwed = false;
                R.sinkAt(f[k].x, f[k].y + G3.cupDepth(state.world.hole), f[k].z);
                A.ace();
                if (R.replayDrop) R.replayDrop(r.world.hole);
            }
            if ((ev & RE.WARP) && A.warpIn) A.warpIn();
            if ((ev & RE.OPEN) && A.warpOpen) A.warpOpen();
            if (ev & RE.OUT) A.land(spd + 6);
        }
        if (s.i > r.i) r.i = s.i;
        if (!r.cut && r.t >= r.tape.cutT) {
            r.cut = true;
            R.cutReplay(r.world.hole, s);
        }
        r.world.time = s.time;
        // Inside a pipe the renderer needs the ride, for the portal and the
        // size of the ball; the tape carries it (replay.js `frame`).
        r.world.warping = r.t >= 0 ? s.warping : null;
        r.world.loose = s.loose;
        r.world.twins = s.twins;
        r.world.saw = s.saw;
        r.world.rocks = s.rocks;
        r.world.lean = s.lean;
        r.world.broom = s.broom || null;
        r.world.afloat = !!s.afloat;
        r.world.flipAt = s.flipAt;
        r.world.litAt = s.litAt;
        r.world.cupAt = s.cupAt;
        r.world.pinLift = s.pinLift;
        r.world.down = s.down;
        r.world.moving = r.t >= 0 && r.t < end;
        r.world.sunk = r.t >= end;
        R.frame(dt * rate, r.world, replayIntent);
    }

    /* ── on to the next hole by itself ───────────────────────────────────

       The banner used to wait on "Next hole →" — a press that only ever
       meant "yes, go on". Now the score holds for HOLE_END.SHOW and the game
       goes on to the next hole, the next player, or the card. The clock only
       runs while the score is actually on screen: not under the ace replay
       (which holds the banner back), a menu, or the portal. Autoplay and the
       demo keep their own walk (tickWalk), so they are left alone here. */
    var endWait = 0;
    function tickHoleEnd(beat) {
        if (!endWait || demo || auto) return;
        if (state.phase !== 'holed') { endWait = 0; return; }
        if (!$('banner').classList.contains('show') || modalUp() || portalBusy) return;
        endWait -= beat;
        if (endWait <= 0) { endWait = 0; nextHole(); }
    }

    function nextHole() {
        endWait = 0;
        // A hole picked up can have taken the last of a run's strokes.
        if (spentOut()) return;
        // A forge map is not left without a verdict (dev mode; forge.js).
        // …nor, with "ask after every hole" on, a released one (dev mode).
        var rt = !auto && !multi() && G3.forge ? rateTarget() : null;
        if (rt && !G3.forge.noteAt(rt.key) && !ffSkipped[rt.key] && (rt.forge || G3.forge.rateAll())) { hideBanner(); openForgeForm(nextHole); return; }
        hideBanner();
        // Pass and play: the same hole again for whoever has not played it,
        // and only then on — with player one teeing off first.
        if (multi()) {
            var up = nextToPlay();
            if (up >= 0) {
                setTurn(up);
                loadHole(state.holeIndex, true);
                toast(state.players[up].name + ' to play');
                return;
            }
            setTurn(0);
        }
        if (state.holeIndex < state.course.holes.length - 1) {
            if (portalled(state.course)) {
                var to = state.holeIndex + 1;
                endReplay(true);
                throughPortal(themeAt(to), function () { loadHole(to); }, state.phase === 'holed');
                return;
            }
            loadHole(state.holeIndex + 1);
        } else {
            finishRound();
        }
    }

    /* The end of a round, and the one place a record is written.

       **A round the caddie has had the club in is not a round anybody
       played**, so nothing about it reaches the save file: not the best, not
       the count of rounds, not the aces. And the stain is the *session* rather
       than the round, because by the time the card is being written the game
       has no way to tell whose four of six holes those were — Autoplay can be
       switched off halfway down a course, and "the caddie played two of these"
       is not a personal best either way. Erring the other way would mean a
       record set by the bot, which is the one thing a record must never be.

       The card still opens and still adds up: what you just watched happen is
       worth reading, it simply is not worth keeping. `autoUsed` is set by the
       press on the Autoplay chip; the demo never sets it and never reaches
       this function at all, because `demoNext` ends a demo course and its
       rounds have always been thrown away. */
    function finishRound() {
        var res;
        if (state.held) G3.update.drop();
        if (autoUsed || multi() || state.devSwing || state.course.isForge) {
            res = {
                save: state.save, isBest: false, unrecorded: true, shared: multi() && !autoUsed,
                why: autoUsed ? 'caddie' : state.devSwing || state.course.isForge ? 'dev' : 'shared',
                totals: S.totals(state.scores, state.course.holes)
            };
        } else {
            res = S.recordRound(state.save, state.course.id, state.scores, state.course.holes,
                                { byPar: !!(state.course.isShowcase || state.course.isChallenge || state.course.isPortals) });
            state.save = S.save(res.save);
            if (state.quest) res.quest = noteQuest(res);
            res.flags = !!(G3.flags && G3.flags.has(state.course) && S.courseRecord(res.save, state.course.id).rounds === 1);
            // The harder flags are not the course a handicap is measured on.
            res.hcp = state.course.hardOf ? null : S.recordHandicap(state.save, state.course, state.scores, state.course.holes);
            if (res.hcp) state.save = S.save(res.hcp.save);
        }
        state.phase = 'finished';
        openCard(res);
    }

    /* The hole into the save, under its home course and number — a
       showcase hole is filed where it lives, so its stars are the same stars
       wherever you meet it. Its play is counted for the showcase's and the
       shuffle's dice whoever played it; its stars only for a round that could
       set a record (finishRound says why). Nothing at all for the demo or a
       session the caddie has played, for a dealt Challenge hole that will
       never come round again, or for a draft in the editor.

       Returns what the banner should say, or null for nothing. */
    function noteHole(hole) {
        if (demo || autoUsed) return null;
        var ref = holeRef(state.holeIndex), home = G3.courseById(ref.id);
        if (!home || home.playtest || home.isChallenge || home.isShowcase || home.isRange || home.isEndless) return null;
        // Pass and play: one play per hole, however many balls went round it.
        var counted = multi() && state.players.some(function (p, j) {
            return j !== state.turn && typeof p.scores[state.holeIndex] === 'number';
        });
        var solo = !multi() && !state.devSwing;
        if (!counted) {
            var res = S.recordHole(state.save, ref.id, ref.index, state.strokes, hole.par, { scored: solo });
            state.save = S.save(res.save);
            checkSecrets(false);
            return solo ? res : null;
        }
        return null;
    }

    // Three stars under the term, and a word when they beat what you held.
    function drawBannerStars(res) {
        var el = $('banner-stars');
        if (!el) return;
        el.hidden = !res;
        if (!res) return;
        el.innerHTML = '<span class="bs-stars">' + S.starText(res.stars) + '</span>' +
            (res.moreStars && res.was.plays > 0 ? '<span class="bs-new">new best</span>' : '');
        el.setAttribute('aria-label', res.stars + (res.stars === 1 ? ' star' : ' stars'));
    }

    /* What kind of card the game writes on: a real club's, the long game's, a
       mini golf ticket or the Multiverse's night card (style.css "the paper
       card", `data-card`). By the hole you stand on, so a showcase changes
       card with its courses. */
    function cardKind() {
        var c = state.course;
        if (c.isShowcase && c.from[state.holeIndex]) c = G3.courseById(c.from[state.holeIndex].id) || c;
        if (c.isPortals) return 'worlds';
        return c.real ? 'real' : c.group === 'long' ? 'long' : 'mini';
    }

    /* A score on the card: circled under par, boxed over it, twice for two or
       more, the way a player marks one. */
    function scoreMark(sc, par) {
        if (typeof sc !== 'number') return '';
        var d = sc - par;
        return '<i class="mark ' + (d < 0 ? 'ring' : d > 0 ? 'box' : '') + (Math.abs(d) > 1 ? ' two' : '') + '">' + sc + '</i>';
    }

    // The hole's card: the nine it is in, or the last of it on an endless round.
    function drawHoleScore() {
        var c = state.course, holes = c.holes, at = state.holeIndex, hole = holes[at];
        var from = Math.floor(at / 9) * 9, to = Math.min(from + 9, c.isEndless ? at + 1 : holes.length), i;
        var top = '<tr><th scope="row">Hole</th>', par = '<tr><th scope="row">Par</th>', you = '<tr class="hs-you"><th scope="row">Score</th>';
        for (i = from; i < to; i++) {
            var now = i === at ? ' class="now"' : '';
            top += '<td' + now + '>' + (i + 1) + '</td>';
            par += '<td' + now + '>' + holes[i].par + '</td>';
            you += '<td' + now + '>' + scoreMark(state.scores[i], holes[i].par) + '</td>';
        }
        $('hs-nine').innerHTML = top + '</tr>' + par + '</tr>' + you + '</tr>';
        // One hole on its own is said in the line above; a table of it says nothing more.
        $('hs-nine').hidden = to - from < 2;
        $('hs-course').textContent = c.name;
        $('hs-hole').textContent = 'Hole ' + (at + 1) + ', par ' + hole.par;
        var t = S.totals(state.scores, holes);
        $('hs-total').textContent = t.played < 2 ? '' : t.vsPar === 0 ? 'Level after ' + t.played
            : Math.abs(t.vsPar) + (t.vsPar < 0 ? ' under' : ' over') + ' after ' + t.played;
        if (atStake()) {
            var n = strokesLeft(), was = state.scores[at], got = was < hole.par + C.PICKUP ? G3.endless.pays(hole.par, at) : 0;
            $('hs-total').textContent = (got ? 'Pays ' + got + ', ' : 'Pays nothing, ') + n + ' left';
        }
        $('hole-score').setAttribute('data-card', cardKind());
    }

    function hideBanner() { $('banner').className = 'banner'; }

    function restartHole() {
        closeGate();
        if (state.phase === 'finished') return;
        if (state.course.isDaily && !state.practice) { toast('One try at each hole today'); return; }
        if (atStake() && state.strokes) { toast('Strokes spent stay spent on a run'); return; }
        loadHole(state.holeIndex, true);
        toast('Hole restarted');
    }

    /* ── HUD ────────────────────────────────────────────────────────────── */

    function syncHud() {
        var hole = state.course.holes[state.holeIndex];
        var t = S.totals(state.scores, state.course.holes);
        $('course-name').textContent = courseLabel();
        $('hole-name').textContent = hole.name;
        $('hole-strokes').textContent = state.strokes;

        // "Driving Range · Practice", not "· Hole Practice".
        $('hole-word').hidden = !!state.course.isRange;
        if (state.course.isRange) {
            $('hole-num').textContent = 'Practice';
            $('hole-par').textContent = '\u2014';
            $('total-strokes').textContent = state.strokes;
            var vs = $('total-vspar');
            vs.textContent = 'Practice';
            vs.className = 'stat-value level';
            $('best-round').textContent = '\u2014';
            $('shud-hole').textContent = 'Range';
            $('shud-par').textContent = 'Practice';
            $('shud-strokes').textContent = state.strokes + (state.strokes === 1 ? ' shot' : ' shots');
            $('shud-name').textContent = hole.name;
            $('shud-blurb').textContent = hole.blurb;
            syncTurn(null);
        } else {
            $('hole-num').textContent = (state.holeIndex + 1) + ' / ' + (state.course.isEndless ? '\u221E' : state.course.holes.length);
            $('hole-par').textContent = hole.par;
            $('total-strokes').textContent = t.strokes;

            var vs = $('total-vspar');
            vs.textContent = t.played ? S.formatVsPar(t.vsPar) : '\u2014';
            vs.className = 'stat-value ' + (t.vsPar < 0 ? 'under' : t.vsPar > 0 ? 'over' : 'level');

            var rec = S.courseRecord(state.save, state.course.id);
            /* A showcase's best is a score against par and nothing else: the
               strokes it took were strokes on a different eight holes. */
            $('best-round').textContent = rec.best === null
                ? '\u2014'
                : state.course.isShowcase || state.course.isChallenge || state.course.isPortals ? S.formatVsPar(rec.bestVsPar)
                : rec.best + ' (' + S.formatVsPar(rec.bestVsPar) + ')';

            $('shud-hole').textContent = (state.holeIndex + 1) + '/' + (state.course.isEndless ? '\u221E' : state.course.holes.length);
            var run = atStake(), left = run ? strokesLeft() : 0;
            $('shud-par').textContent = run ? 'Pays ' + G3.endless.pays(hole.par, state.holeIndex) : 'Par ' + hole.par;
            $('shud-strokes').textContent = run ? left + ' left' : state.strokes + (state.strokes === 1 ? ' stroke' : ' strokes');
            $('shud-strokes').classList.toggle('low', run && left <= 3);
            $('shud-name').textContent = hole.name;
            $('shud-blurb').textContent = hole.blurb;
            syncTurn(multi() ? state.players[state.turn] : null);
        }
        var gtag = gravityTag(hole);
        $('shud-grav').hidden = !gtag;
        $('shud-grav').textContent = gtag;

        syncDistance();
        syncClubs();
        syncPower();
        syncWeather();
    }

    // Whose turn it is, in the HUD and over the stroke count — or nothing.
    function syncTurn(who) {
        if (!$('shud-player')) return;
        $('shud-player').hidden = !who;
        if (who) {
            $('shud-player-dot').style.background = who.css;
            $('shud-player-name').textContent = who.name.replace('Player ', 'P');
        }
        $('strokes-label').textContent = who ? who.name : 'Strokes';
    }

    /* The course in the scoreboard. On a showcase it is where this hole is
       from as well, because the hole is not the showcase's — it is that
       course's, and that course is where you would go to play the rest. */
    function courseLabel() {
        var c = state.course;
        // Endless says which world the hole is riding through now.
        if (c.isEndless) {
            var hp = c.holes[state.holeIndex].place;
            return 'Endless \u00B7 ' + endlessWorldName(hp && hp.world);
        }
        // A journey says how far through it you are, in worlds.
        if (c.isPortals) {
            return c.single ? 'Multiverse \u00B7 one hole'
                : (c.set ? c.name : 'Multiverse') + ' \u00B7 hole ' + (state.holeIndex + 1) + ' of ' + c.holes.length;
        }
        if (!c.isShowcase) return c.name;
        return c.name + ' \u00B7 ' + homeName(state.holeIndex);
    }
    // A world has its hole's own name, so it goes by the shelf it is on.
    function homeName(i) {
        var home = G3.courseById(holeRef(i).id);
        return home.isPortals ? 'Multiverse' : home.name;
    }

    /* The one rule of a hole the picture cannot show besides its bag: the
       ball weighing less (or more) than it does everywhere else. Every hole
       whose `gravity` is under one is tagged "Low gravity" — the gravity
       course's light holes and the tour's balloon and harbour holes alike —
       so a player knows before the first swing why it will carry. */
    function gravityTag(hole) {
        var g = hole && hole.gravity;
        if (!g || g === 1) return '';
        return g < 1 ? 'Low gravity' : 'High gravity';
    }

    /* The same warning on the stage, where it is seen without opening
       anything (the owner, v1.195.0): it arrives large, in light red with a
       ⚠️, says it for a couple of seconds, then shrinks to a small dim line
       in the corner that stays for the hole and is out of the way of the
       swing. A hole at normal weight hides it. */
    var gravWarnTimer = 0, gravWarnPending = false;
    function gravityWarn(hole) {
        var el = $('grav-warn');
        if (!el) return;
        clearTimeout(gravWarnTimer);
        var tag = gravityTag(hole);
        el.classList.remove('flash', 'settled');
        el.hidden = true;
        el.textContent = tag ? '\u26A0\uFE0F ' + tag : '';
        gravWarnPending = !!tag;
    }

    /* Asked every frame with the fly hint: the flash waits until the hole is
       in front of the player — world built, nothing over it, the flyover
       over or skipped — or it plays behind the loader to nobody. */
    function tickGravityWarn() {
        if (!gravWarnPending || !state || !state.world) return;
        if (R.flying() || state.flyPending || modalUp()) return;
        gravWarnPending = false;
        var el = $('grav-warn');
        el.hidden = false;
        void el.offsetWidth;
        el.classList.add('flash');
        gravWarnTimer = setTimeout(function () {
            el.classList.remove('flash');
            el.classList.add('settled');
        }, 2600);
    }

    /* ── the hole card ──────────────────────────────────────────────────── */

    /* What a hole is only needs saying once. It is said here, when the hole
       loads, and then it leaves — rather than sitting under the name for the
       whole round. The name in the scoreboard and the overlay's own drawer
       both ask for it back, so nothing is lost by letting it go. */
    var holeCardTimer = 0;

    function showHoleCard(asked) {
        if (!state || !state.world) return;
        /* On a phone it is not a caption, it is a curtain. The stage is the
           whole viewport there, and the card — plan and all — takes the middle
           of it: what the intro flyover then sweeps over is the half of the
           hole either side of the thing introducing it. So it comes up by
           itself on the roomy layout only. Nothing on the compact one is
           without it: the overlay's drawer carries the name, the blurb and the
           figures, and the map button draws the same plan, live. Asked for by
           name — a tap on the hole in the scoreboard — it still comes up
           anywhere. */
        if (!asked && document.body.classList.contains('compact-ui')) return;
        // The range's corner belongs to the swing school, which says more.
        if (!asked && state.course.isRange) return;
        var hole = state.course.holes[state.holeIndex];
        var b = state.world.ball;
        $('hc-name').textContent = hole.name;
        $('hc-blurb').textContent = hole.blurb;
        var ref = holeRef(state.holeIndex);
        if (G3.minimap) G3.minimap.into($('hc-map'), ref.id, ref.index, true);
        /* A restricted bag is the first thing to know about a hole and the one
           thing the picture of it cannot show: walking to the tee of a putting
           hole with the wedge in your hand and finding out at the top of the
           backswing is not a puzzle, it is a surprise. So the card names the
           clubs whenever there are not five of them. */
        $('hc-meta').textContent = 'Par ' + hole.par + ' · ' +
            G3.distance.toFlag(Math.hypot(hole.cup.x - b.x, hole.cup.z - b.z), hole) +
            (state.bag !== C.CLUBS
                ? ' · ' + state.bag.map(function (c) { return c.name; }).join(' + ') + ' only'
                : '') +
            (hole.inWorld ? ' · in ' + hole.inWorld : '') +
            (gravityTag(hole) ? ' · ' + gravityTag(hole) : '') +
            (state.weather ? ' · ' + state.weather.label : '');
        $('hole-card').classList.add('show');
        // The card and the overlay's drawer say the same thing; whichever was
        // asked for last is the one that says it.
        toggleHudDetail(false);
        clearTimeout(holeCardTimer);
        holeCardTimer = setTimeout(hideHoleCard, cardDwell());
    }

    /* Long enough to read and no longer — a fixed beat rather than one stretched
       to the flyover's own length. The card is a caption sitting in the corner
       of the course, not a curtain over it: on anything but the shortest hole
       the sweep runs well past this, and the plan has no business still
       covering ground the camera has moved on to show for real. */
    function cardDwell() { return 3400; }

    // The card is already up and already drawn; all that needs to move is when
    // it goes. Redrawing it would redraw the plan, which is the expensive half.
    function holdHoleCard() {
        if (!$('hole-card').classList.contains('show')) { showHoleCard(); return; }
        clearTimeout(holeCardTimer);
        holeCardTimer = setTimeout(hideHoleCard, cardDwell());
    }

    function hideHoleCard() {
        clearTimeout(holeCardTimer);
        $('hole-card').classList.remove('show');
    }

    /* ── the map ────────────────────────────────────────────────────────── */

    /* The hole itself from above (render-camera.js → mapSeat), with a sheet of
       ink over it. There used to be two maps: a drawn plan on a plate, which
       could measure and not aim, and the overview seat, which could aim but
       turned the hole under you as it did. The owner, 2026-12-22: "the map
       should be able to aim your shot the same time", and "the overview and
       map can be kind of the same". So: a tap or a drag on the course points
       the shot there, the ink says how far, and "Back to swing" goes
       down to the ball to play it.

       The target is kept as a distance along the aim (`mapReach`, 0 until one
       is picked) and never as a place, so whatever else turns the aim turns
       the target with it and the two cannot disagree. */
    var mapDrag = null;       // { id, yaw, reach } while a finger is aiming
    var mapReach = 0;
    var mapInkKey = '', mapFrameKey = '', mapArc = null, mapSaid = false;

    function mapUp() { return R.cam.mode === 'over'; }

    function toggleMap(force) {
        if (!state || !state.world || demo) return;
        var want = typeof force === 'boolean' ? force : !mapUp();
        // Pressed again on the map, it goes back to the whole hole.
        if (want === mapUp()) { if (want) resetMap(); return; }
        if (want) { skipFly(); hideHoleCard(); }
        leaveFlight();
        look = null;
        mapDrag = null;
        mapFrameKey = '';
        if (want) frameMap();
        R.setSeat(want ? 'over' : 'follow');
        syncSeat();
        if (want && !mapSaid) { mapSaid = true; toast('Tap or drag to aim. Two fingers move and zoom the map'); }
    }

    function resetMap() { R.mapReset(); syncZoom(); }
    // Two fingers on the map: what was under them stays under them.
    function mapPinch(was, now, ratio) {
        R.mapMove(ndcX(was), ndcY(was), ndcX(now), ndcY(now), ratio);
        syncZoom();
    }

    /* The room between the bars, handed to the camera. Read off the page only
       when the stage changes shape: this is asked every frame. */
    function frameMap() {
        var st = $('stage'), list = document.body.classList;
        var key = [R.state.cssW, R.state.cssH, st.classList.contains('view-collapsed'),
            list.contains('compact-ui'), st.classList.contains('page-full'), $('lie-chip').hidden].join();
        if (key === mapFrameKey) return;
        mapFrameKey = key;
        var box = canvas.getBoundingClientRect();
        if (!box.width || !box.height) return;
        var top = 0, bottom = box.height;
        ['viewctl', 'stage-hud', 'lie-chip'].forEach(function (id) {
            var el = $(id), r = el && el.getBoundingClientRect();
            if (r && r.height) top = Math.max(top, r.bottom - box.top);
        });
        var bar = document.querySelector('.stage .controls'), br = bar && bar.getBoundingClientRect();
        if (br && br.height) bottom = Math.min(bottom, br.top - box.top);
        // Room for the flag's own tag over the pin, and never less than half the stage.
        top = Math.min(top + 34, box.height * 0.3);
        bottom = Math.max(bottom - 24, box.height * 0.8);
        R.setMapRect(0.06, top / box.height, 0.94, bottom / box.height);
    }

    function canAim() { return !!state && state.phase === 'aim' && !gate && !sim && !demo; }

    function mapTarget() {
        var b = state.world.ball, cup = state.world.hole.cup;
        var d = mapReach || Math.hypot(cup.x - b.x, cup.z - b.z);
        // Until one is picked it is where a full swing gets to, or the pin.
        if (!mapReach && mapArc && mapArc.r > 0) d = Math.min(d, mapArc.r);
        return { d: d, x: b.x + Math.sin(state.aim.yaw) * d, z: b.z + Math.cos(state.aim.yaw) * d };
    }

    function mapGrab(e) {
        mapDrag = { id: e.pointerId, yaw: state.aim.yaw, reach: mapReach };
        mapAim(e);
    }

    function mapAim(e) {
        if (!canAim()) return;
        var g = R.groundAt(ndcX(e), ndcY(e)), b = state.world.ball;
        if (!g) return;
        var dx = g.x - b.x, dz = g.z - b.z, d = Math.hypot(dx, dz);
        if (d < G3.ballR(state.world.hole) * 4) return;
        aimTurn = null;
        state.aim.yaw = Math.atan2(dx, dz);
        mapReach = d;
        hintDid('aim');
    }

    function groundY(x, z) {
        var s = P.surfaceTop(state.world.hole, x, z);
        return s ? s.y : state.world.ball.y;
    }

    // The club in hand's full swing on this lie, in units; long holes only.
    function clubReach() {
        var hole = state.world.hole, club = state.club;
        if (!G3.longHole(hole) || !club || club.id === 'putter' || state.course.isRange) return 0;
        try {
            var cap = P.lieCeiling(club, lieKind());
            var t = runTable(club, runKind(), shapeNow(), hole.gravity || 1, true);
            return runAt(t, Math.min(cap, club.power), club);
        } catch (e) { return 0; }
    }

    function mapMetres(units, hole) {
        var m = units * G3.distance.scale(hole);
        return (m < 10 ? m.toFixed(1) : String(Math.round(m))) + ' m';
    }

    // Every frame, and nothing but a compare when nothing on it has moved.
    function syncMap() {
        var ink = $('map-ink'), up = mapUp() && !!state && !!state.world && !R.flying();
        if (ink.hidden === up) { ink.hidden = !up; mapInkKey = ''; }
        if (!up) { mapReach = mapUp() ? mapReach : 0; mapArc = null; return; }
        frameMap();
        var w = state.world, b = w.ball, cp = R.state.camera.position, aim = canAim();
        var at = b.x.toFixed(2) + ',' + b.z.toFixed(2) + ',' + (state.club && state.club.id);
        if (!aim && !mapDrag) mapReach = 0;
        if (aim && (!mapArc || mapArc.at !== at)) {
            mapArc = { at: at, r: clubReach(), pts: [] };
            for (var i = 0; mapArc.r > 0 && i < 72; i++) {
                var a = i / 72 * Math.PI * 2, x = b.x + Math.sin(a) * mapArc.r, z = b.z + Math.cos(a) * mapArc.r;
                mapArc.pts.push([x, groundY(x, z), z]);
            }
        }
        var gone = !!w.sunk || (!!w.warping && P.warpPhase(w.warping).phase === 'dark');
        var key = [at, b.y.toFixed(2), aim, gone, state.aim.yaw.toFixed(4), mapReach.toFixed(2),
            pinTagOn && pinTag.tx, pinTagOn && pinTag.ty, cp.x.toFixed(2), cp.y.toFixed(2), cp.z.toFixed(2), R.state.camera.aspect.toFixed(3), R.state.cssW].join();
        if (key === mapInkKey) return;
        mapInkKey = key;
        syncZoom();
        drawMapInk(ink, w.hole, b, aim, gone);
    }

    var MAP_LIE = { fairway: 'Fairway', rough: 'Rough', sand: 'Bunker', green: 'Green', wood: 'Boards', ice: 'Ice', glass: 'Glass', plate: 'Deck plate' };
    function lieWord(hole, x, z) {
        var lie = P.surfaceUnder(hole, x, z, Infinity), pond = P.waterAt(hole, x, z);
        return pond && (!lie || lie.y <= pond.y + 0.01) ? 'Water'
            : P.outOfBounds(hole, x, z) ? 'Out of bounds'
            : lie ? (lie.pad.ghost ? '' : MAP_LIE[lie.pad.kind] || '') : 'Off the course';
    }

    function drawMapInk(ink, hole, b, aim, gone) {
        var u = Math.min(window.devicePixelRatio || 1, 2), W = R.state.cssW, H = R.state.cssH;
        if (!W || !H) return;
        if (ink.width !== Math.round(W * u) || ink.height !== Math.round(H * u)) {
            ink.width = Math.round(W * u); ink.height = Math.round(H * u);
        }
        var g = ink.getContext('2d');
        g.setTransform(u, 0, 0, u, 0, 0);
        g.clearRect(0, 0, W, H);
        if (gone) return;
        g.lineCap = 'round';
        function twice(colour, wide, path) {
            g.strokeStyle = 'rgba(10,12,8,0.6)'; g.lineWidth = wide + 2; path(); g.stroke();
            g.strokeStyle = colour; g.lineWidth = wide; path(); g.stroke();
        }
        function leg(p, q, colour, dash) {
            g.setLineDash(dash || []);
            twice(colour, 1.8, function () { g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); });
            g.setLineDash([]);
        }
        /* The words keep off each other and off the flag's own tag: each is
           given its places in order of liking, and one with nowhere to go is
           left out unless it `must` be read. */
        var taken = pinTagOn && pinTag.w ? [[pinTag.tx, pinTag.ty, pinTag.w, pinTag.h]] : [];
        function tag(places, text, must) {
            g.font = '600 12px "Barlow Semi Condensed", system-ui, sans-serif';
            var tw = g.measureText(text).width + 12, th = 19;
            function put(q) { return [Math.max(4, Math.min(W - tw - 4, q[0] - tw / 2)), Math.max(4, Math.min(H - th - 4, q[1] - th / 2)), tw, th]; }
            var spot = places.map(put).filter(function (s) {
                return s[1] > barsFoot(s[0], s[0] + tw, H) && !taken.some(function (o) {
                    return s[0] < o[0] + o[2] + 4 && s[0] + tw > o[0] - 4 && s[1] < o[1] + o[3] + 5 && s[1] + th > o[1] - 5;
                });
            })[0] || (must ? put(places[0]) : null);
            if (!spot) return;
            taken.push(spot);
            var lx = spot[0], ly = spot[1];
            g.fillStyle = 'rgba(24,27,19,0.9)'; g.strokeStyle = 'rgba(201,163,82,0.7)'; g.lineWidth = 1;
            g.beginPath();
            if (g.roundRect) g.roundRect(lx, ly, tw, th, 3); else g.rect(lx, ly, tw, th);
            g.fill(); g.stroke();
            g.fillStyle = '#efe6c8'; g.textBaseline = 'middle';
            g.fillText(text, lx + 6, ly + th / 2 + 0.5);
        }
        var ball = R.screenAt(b.x, b.y, b.z), long = G3.longHole(hole);
        if (aim && (long || mapReach)) {
            // A full swing with this club: the part of its circle round the aim.
            if (mapArc && mapArc.r > 0) {
                g.setLineDash([4, 4]);
                twice('rgba(232,207,126,0.85)', 1.3, function () {
                    var mid = Math.round(state.aim.yaw / (Math.PI * 2) * 72), i, q, p;
                    g.beginPath();
                    for (i = -7; i <= 7; i++) {
                        q = mapArc.pts[((mid + i) % 72 + 72) % 72];
                        p = R.screenAt(q[0], q[1], q[2]);
                        if (i === -7) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
                    }
                });
                g.setLineDash([]);
            }
            var t = mapTarget(), at = R.screenAt(t.x, groundY(t.x, t.z), t.z);
            var cup = R.screenAt(hole.cup.x, hole.cup.y, hole.cup.z);
            var left = Math.hypot(hole.cup.x - t.x, hole.cup.z - t.z);
            // On a mini hole the drawn path already says where the ball goes.
            if (long) leg(ball, at, '#e8cf7e');
            if (left > t.d * 0.06 && Math.hypot(cup.x - at.x, cup.y - at.y) > 34) {
                leg(at, cup, 'rgba(244,241,230,0.85)', [5, 5]);
            }
            twice('#e8cf7e', 2, function () { g.beginPath(); g.arc(at.x, at.y, 11, 0, 6.283); });
            g.fillStyle = '#e8cf7e';
            g.beginPath(); g.arc(at.x, at.y, 2.4, 0, 6.283); g.fill();
            var word = lieWord(hole, t.x, t.z);
            tag([[at.x, at.y + 26], [at.x, at.y - 26]], mapMetres(t.d, hole) + (word ? ' · ' + word : ''), true);
            if (left > t.d * 0.06 && Math.hypot(cup.x - at.x, cup.y - at.y) > 90) {
                tag([0.5, 0.4, 0.6, 0.3, 0.7].map(function (f) {
                    return [at.x + (cup.x - at.x) * f, at.y + (cup.y - at.y) * f];
                }), mapMetres(left, hole) + ' left');
            }
        }
        // The ball, at a size that can be found from up here.
        if (long) {
            g.fillStyle = '#fff'; g.strokeStyle = '#1a1d14'; g.lineWidth = 1.5;
            g.beginPath(); g.arc(ball.x, ball.y, 4.5, 0, 6.283); g.fill(); g.stroke();
        }
    }

    /* ── the collapsible chrome ─────────────────────────────────────────── */

    /* Compact chrome is on wherever the immersive layout is: a narrow window,
       a touch screen, or fullscreen on anything. The stylesheet answers the
       same three questions in its media queries; this is the one place that
       decides, so the topbar's two modes cannot disagree with each other. */
    var compactQuery = null;

    function syncCompact() {
        if (!compactQuery && window.matchMedia) {
            compactQuery = window.matchMedia(
                '(max-width: 900px), (max-height: 560px), (pointer: coarse)');
        }
        var on = (compactQuery ? compactQuery.matches : false) || isFull();
        var was = document.body.classList.contains('compact-ui');
        document.body.classList.toggle('compact-ui', on);
        if (!on) closeTopMenu();
        // A card that was up on the roomy layout has no business surviving the
        // move to the one it is a curtain on — rotating a phone, or going
        // fullscreen, is exactly when the course wants the room back.
        if (was !== on && on) hideHoleCard();
        // Compact chrome takes the topbar out of the flow, which hands the
        // canvas the height it was standing in. That is a new size for the
        // renderer, and one nothing else would tell it about: the window has
        // not changed, only what is in it.
        if (was !== on) { R.resize(); measurePickerBand(); if (typeof syncView === 'function') syncView(); }
    }

    /* Six of the eight chips live behind ☰ when the bar is compact. The view
       and fullscreen stay out, because those are the two you reach for with a
       shot half aimed. */
    function closeTopMenu() {
        var menu = $('topbar-menu'), button = $('btn-menu');
        if (menu.contains(document.activeElement)) button.focus({ preventScroll: true });
        menu.classList.remove('open');
        button.classList.remove('on');
        button.setAttribute('aria-expanded', 'false');
        document.body.classList.remove('tm-open');
    }

    function toggleTopMenu() {
        var el = $('topbar-menu');
        var open = !el.classList.contains('open');
        el.classList.toggle('open', open);
        $('btn-menu').classList.toggle('on', open);
        $('btn-menu').setAttribute('aria-expanded', open ? 'true' : 'false');
        document.body.classList.toggle('tm-open', open);
        // The Pro Shop plate says what is in the wallet now.
        if (open && S.availableStars && $('tm-shop-stars')) {
            var save = state && state.save ? state.save : S.load();
            $('tm-shop-stars').textContent = '\u2605 ' + S.availableStars(save);
        }
    }

    /* ── the phone's back button ────────────────────────────────────────

       On a phone, back (the button, or the edge swipe) is how anything gets
       shut, and a page that ignores it sends the player off the site from
       the middle of the course list. So while something back could shut is
       up, one history entry of our own sits on top of the page's: back pops
       it, `popstate` shuts the top layer (the same one Esc would), and if
       another is still up underneath, the entry goes back on. When the last
       layer is shut some other way — its button, Esc — the entry is taken
       off again with a `history.back()` whose `popstate` is ours to ignore,
       so the next back after that leaves the page as it always did.

       The hole itself is the bottom layer: back from a round in progress,
       with nothing open over it, opens the course list rather than dropping
       the round and the site together. That list is then the front door, and
       back from the front door leaves, as it would from any page you have
       just arrived on — so back is never a trap, it is hole → list → out.
       The course list the game opens on is the front door from the start.
       `menuFront` marks it, and stays set through the shop and the
       achievements it can hand over to, until none of the three is up.

       Chrome skips, on the back button, a history entry the page pushed
       without the user having touched it since the last navigation — and a
       back is a navigation. The URL does not enter into it (a `#hash` entry
       is skipped the same way), so the entry is only ever pushed once a real
       press has landed since the last back: `backTouched`, set by the input
       listeners in wireBack. Pushing straight after a back (one layer shut,
       another still up), or on a round started from a link before anyone has
       touched the page, would arm an entry the back button then jumps over,
       and the player is off the site from a menu that looked captured.
       What is open is read off the page, not tracked, so no open or close
       path can forget to report itself: an observer on the layers' own class
       and hidden attributes re-asks after anything changes, once the handler
       that changed it has finished — so a close that opens the next layer
       (the shop going back to the menu) is never seen as nothing open. */
    var backArmed = false, backEating = false, menuFront = false, backTouched = false;

    function shown(id) { var el = $(id); return !!el && el.classList.contains('show'); }
    function unhidden(id) { var el = $(id); return !!el && !el.hidden; }

    function backLayer() {
        if (shown('forge-form')) return 'forge-form';
        if (shown('handicap')) return 'handicap';
        if (shown('achievements')) return 'achievements';
        if (shown('ball-shop')) return 'ball-shop';
        if (shown('dev-menu')) return 'dev-menu';
        if (shown('howto')) return 'howto';
        if (shown('about')) return 'about';
        if (shown('scorecard')) return 'scorecard';
        if (shown('menu') && !menuFront && state && state.world) return 'menu';
        if (unhidden('style-pad')) return 'style-pad';
        if (unhidden('quality-pad')) return 'quality-pad';
        if (unhidden('stats-pad')) return 'stats-pad';
        if ($('topbar-menu') && $('topbar-menu').classList.contains('open')) return 'topbar-menu';
        if (G3.bag && G3.bag.isExpanded()) return 'bag';
        if (state && state.world && !menuFront && mapUp()) return 'map';
        if (state && state.world && state.course && !demo && !menuFront && !shown('menu')) return 'round';
        return null;
    }

    function shutLayer(which) {
        switch (which) {
            case 'forge-form': ffLater(); break;
            case 'handicap': closeHandicap(); break;
            case 'achievements': closeAchievements(); break;
            case 'ball-shop': closeShop(); break;
            case 'dev-menu': closeDev(); break;
            case 'howto': closeHowTo(); break;
            case 'about': closeAbout(); break;
            case 'scorecard': closeCard(); break;
            case 'menu': closeMenu(); break;
            case 'style-pad': toggleStylePad(false); break;
            case 'quality-pad': toggleQualityPad(false); break;
            case 'stats-pad': toggleStatsPad(false); break;
            case 'topbar-menu': closeTopMenu(); break;
            case 'bag': G3.bag.setExpanded(false); syncPicker(); break;
            case 'map': toggleMap(false); break;
            case 'round': openMenu(); menuFront = true; break;
        }
    }

    function syncBack() {
        if (menuFront && !shown('menu') && !shown('ball-shop') && !shown('achievements') && !shown('handicap')) menuFront = false;
        if (backEating || !window.history || !history.pushState) return;
        var up = !!backLayer();
        if (up && !backArmed) {
            if (!backTouched) return;
            try { history.pushState({ g3back: true }, ''); backArmed = true; } catch (e) { /* ignore */ }
        } else if (!up && backArmed) {
            backArmed = false;
            backEating = true;
            history.back();
        }
    }

    function onBack() {
        backTouched = false;
        if (backEating) { backEating = false; syncBack(); return; }
        backArmed = false;
        var which = backLayer();
        if (which) shutLayer(which);
        syncBack();
    }

    function wireBack() {
        if (!window.history || !history.pushState) return;
        window.addEventListener('popstate', onBack);
        /* The presses Chrome counts as the user's own (keydown, mousedown,
           and a touch on its way up). The re-ask waits a turn so the click
           the press becomes has done its opening or shutting first. */
        var touched = function () { backTouched = true; setTimeout(syncBack, 0); };
        ['pointerup', 'touchend', 'mousedown', 'keydown'].forEach(function (t) {
            window.addEventListener(t, touched, true);
        });
        if (window.MutationObserver) {
            var watch = new MutationObserver(syncBack);
            ['menu', 'howto', 'about', 'scorecard', 'dev-menu', 'forge-form',
             'achievements', 'handicap', 'ball-shop', 'style-pad', 'quality-pad', 'stats-pad', 'topbar-menu',
             'picker', 'btn-map-quick'].forEach(function (id) {
                if ($(id)) watch.observe($(id), { attributes: true, attributeFilter: ['class', 'hidden'] });
            });
        }
    }

    /* The overlay's second half: the hole's name, what it is, and the sky.
       Shut by default, because none of it changes while you play. */
    function toggleHudDetail(force) {
        var hud = $('stage-hud');
        var open = typeof force === 'boolean' ? force : !hud.classList.contains('open');
        if (open) hideHoleCard();
        hud.classList.toggle('open', open);
        /* The overlay is a row of the topbar now, so nothing on the stage is a
           sibling of it any more: what it dims out of its way is told from the
           body instead. */
        document.body.classList.toggle('hud-open', open);
        $('hud-detail').hidden = !open;
        $('hud-toggle').setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    function ico(name) { return '<svg class="ico" aria-hidden="true"><use href="#i-' + name + '"/></svg>'; }
    /* What stands for a kind of course, a draw or a swing style: the drawn
       icon where the sprite has one, the text glyph in the data where not. */
    var KIND_ICO = {
        mini: 'k-mini', minigolf: 'k-mini', adventure: 'k-adventure', long: 'k-long', real: 'k-real', worlds: 'k-worlds',
        challenge: 'k-challenge', shuffle: 'k-mix', any: 'k-mix', luck: 'die', fresh: 'sparkle', record: 'trophy',
        meter: 'sliders', swipe: 'swing', arc: 'gauge', needle: 'centre'
    };
    function kindIcon(id, glyph) { return KIND_ICO.hasOwnProperty(id) ? ico(KIND_ICO[id]) : glyph; }

    /* What the sky is doing, in words, under the hole's name. The wind figure
       is live — it is the same number the flag is answering to, so a gust you
       can see on the cloth is a gust you can read off the panel. */
    function syncWeather() {
        var W = G3.weather;
        if (!W || !state.weather) return;
        $('sky-icon').innerHTML = ico('w-' + state.weather.id);
        $('sky-label').textContent = state.weather.label;
        $('shud-sky').innerHTML = ico('w-' + state.weather.id) + ' ' + esc(state.weather.label);
    }

    var lastWind = null;

    // What is heard round a hole: its weather, its birds and its running water.
    function soundscape() {
        A.ambience(state.weather, state.course.isRange || !G3.life ? null : G3.life.sings(themeAt(state.holeIndex)));
        brookAt = 0;
        syncBrook(performance.now());
    }
    /* Running water is a creek laid along a line, a river the ball rides or a
       waterfall; a pond and the sea are quiet. Loudest at the bank and gone
       NEAR units off, twice that for a fall. */
    var NEAR = 9, brookAt = 0;
    function syncBrook(now) {
        if (now < brookAt) return;
        brookAt = now + 400;
        var b = state.world.ball, hole = state.world.hole, best = 0;
        function hear(x, z, r, reach) {
            var d = Math.max(0, Math.hypot(b.x - x, b.z - z) - r);
            if (d < reach) best = Math.max(best, (1 - d / reach) * (1 - d / reach));
        }
        (hole.water || []).forEach(function (w) {
            if (w.line && !w.lava) w.line.forEach(function (q) { hear(q[0], q[1], w.lineR || 1.5, NEAR); });
        });
        hole.pads.forEach(function (p) {
            if (p.river) hear(Math.max(p.x, Math.min(p.x + p.w, b.x)), Math.max(p.z, Math.min(p.z + p.d, b.z)), 0, NEAR);
        });
        (hole.decor || []).forEach(function (q) { if (q.kind === 'waterfall') hear(q.x, q.z, 0, NEAR * 2); });
        A.brook(best);
    }

    function syncWind() {
        var W = G3.weather;
        if (!W || !state.weather) return;
        var kph = W.windSpeedKph();
        // Indoors, in the range's simulator bay: there is no wind to read.
        var text = state.course.isRange ? '· indoors' : '· ' + (kph < 4 ? 'still' : W.state.real ? W.state.real.ms + ' m/s' : kph + ' km/h');
        if (text === lastWind) return;
        lastWind = text;
        $('sky-wind').textContent = text;
    }

    /* W, or the chip under the hole name. It sets an override that lasts the
       round, so a player who wants to see all six holes in the rain can. The
       hole is rebuilt because half of the weather is baked into materials. */
    function cycleWeather() {
        var W = G3.weather;
        if (!W || !state || !state.world) return;
        var ref = holeRef(state.holeIndex), theme = themeAt(state.holeIndex);
        W.cycle(theme);
        state.weather = W.pick(ref.id, ref.index, theme);
        R.buildHole(state.course.holes[state.holeIndex], theme, state.weather);
        soundscape();
        syncWeather();
        if ($('hole-card').classList.contains('show')) showHoleCard(true);
        toast(state.weather.label);
    }

    /* How far there is left to go, which is the number the club choice is
       really about — rounded, and not at all inside NEAR
       (G3.distance). Updated every frame while the ball is rolling — and, like
       syncWind above, spending most of those frames writing the string that is
       already there, which is a layout the browser did not need to do. Both
       are one string compare away from being free, so that is what they are. */
    var lastDistance = null;

    /* The pin tag. A hole laid on a world's own ground has nothing painted
       on it — the world is the course, and the hole is the cup and the flag
       (render.js, v1.183.0) — and in a busy world a flagstick forty units
       off is a hair among a thousand things. Every forge map but one in
       batch 1 that was rated `edges` or asked to "show where the flag is" was
       one of these. So on them a small brass plate stands over the flag,
       with the distance on it, and when the flag is off the screen it waits
       at the edge pointing the way. Near the flag, with the flag in view, it
       goes: the flag is plain to see by then.

       The long game has it too (`G3.longHole`, v1.223.0): a flag forty
       units down a fairway is the same hair, and the owner missed it there
       ("missing the flag distance thing that exists in world portals").

       And only once the player is standing over the ball with the camera
       come to rest on the address (the owner: "should spawn after you settle
       on the tee, not all the time. Remove after you fire and in
       transitions"). It was up through the flyover, over the wipe, and
       chasing the flag across the screen while the ball flew. The latch
       opens when the camera arrives (R.camSettled) and stays open while the
       player turns the aim — the camera swinging round with it is not a
       transition — and closes the moment the stroke is struck, the flyover
       or a dive starts, or the portal shuts. */
    var pinTag = null, pinTagOn = false, pinTagReady = false, pinTagAt = 0;
    function pinTagSettled() {
        var calm = state.phase === 'aim' && !state.world.moving && !R.flying() && !R.diving() &&
            !R.wipe() && !(R.replaying && R.replaying()) && !document.body.classList.contains('portal-shut');
        if (!calm) pinTagReady = false;
        else if (!pinTagReady && !(aimTurn && aimTurn.orbit) && R.camSettled && R.camSettled()) { pinTagReady = true; pinTagAt = performance.now(); }
        return pinTagReady;
    }
    function sculptedHole(h) {
        if (h._sculpted === undefined) h._sculpted = !!(h.portal && h.pads.some(function (p) { return p.ghost; }));
        return h._sculpted;
    }
    /* The lowest edge of the controls standing over x0…x1, so the tag hangs
       under them and never behind one. Measured four times a second. */
    var tagBars = [], tagBarsAt = 0, tagCard = null;
    function barsFoot(x0, x1, h) {
        var now = performance.now();
        if (now - tagBarsAt > 250) {
            tagBarsAt = now;
            var top = $('stage').getBoundingClientRect();
            tagCard = cardBox(top);
            tagBars = ['stage-hud', 'view-toggle', 'club-chip', 'view-seg', 'view-panel', 'aim-reset', 'lie-chip', 'shot-stats'].map(function (id) {
                var r = $(id).getBoundingClientRect();
                return r.width ? [r.left - top.left, r.right - top.left, r.bottom - top.top] : null;
            }).filter(Boolean);
        }
        return tagBars.reduce(function (y, b) {
            return b[0] < x1 + 6 && b[1] > x0 - 6 && b[2] < h * 0.45 ? Math.max(y, b[2]) : y;
        }, 0);
    }
    // The shot card's place on the stage. By its seat in the lane, because it slides in.
    function cardBox(st) {
        var card = $('swing-card'), lane = $('swipe');
        if (card.hidden || !card.offsetWidth) return null;
        var lr = lane.getBoundingClientRect(), x = lr.left - st.left + lane.clientLeft + card.offsetLeft, y = lr.top - st.top + lane.clientTop + card.offsetTop;
        return { x0: x, x1: x + card.offsetWidth, y0: y, y1: y + card.offsetHeight };
    }
    /* Clear of the shot card: over it, or beside it where the card reaches up
       to the controls (a phone on its side). */
    function offCard(x, y, w, h, under, wide) {
        var c = tagCard, g = 8;
        if (!c || x + w + g <= c.x0 || x >= c.x1 + g || y + h + g <= c.y0 || y >= c.y1 + g) return [x, y];
        if (c.y0 - h - g >= under) return [x, c.y0 - h - g];
        if (c.x0 - w - g >= 10) return [c.x0 - w - g, y];
        return c.x1 + g + w <= wide - 10 ? [c.x1 + g, y] : [x, y];
    }
    var TAG_NEAR = 30;          // metres: past this the tag stays over the flag
    function syncPinTag() {
        if (!pinTag) pinTag = { el: $('pin-tag'), dist: $('pin-tag-dist'), rise: $('pin-tag-rise'), wind: $('pin-tag-wind'), windText: '', windTurn: null, lead: $('pin-lead'),
            text: null, riseText: null, real: null, w: 0, h: 0, tx: null, ty: null, turn: null, lx: null, ly: null, lh: null, leadOn: false };
        if (!pinTag.el) return;
        var hole = state && state.course && !state.course.isRange && state.course.holes[state.holeIndex];
        var p = hole && (find.on || sculptedHole(hole) || G3.longHole(hole)) && !state.world.sunk && pinTagSettled() && R.pinScreen ? R.pinScreen() : null;
        var real = !!hole && G3.realHole(hole);
        // Close to it, on a real course, the flag is big enough to read and
        // the tag hangs over it with its thread; elsewhere it gets out of the way.
        var show = !!p && !(!real && !find.on && p.ahead && p.dist < 14 && p.x > 0 && p.x < p.w && p.y > 0 && p.y < p.h);
        var justShown = show && !pinTagOn;
        if (show !== pinTagOn) { pinTagOn = show; pinTag.el.hidden = !show; }
        if (!show) { pinLead(false); return; }
        if (find.on !== pinTag.finding) {
            pinTag.finding = find.on;
            pinTag.el.classList.toggle('finding', find.on);
            pinTag.w = 0;
        }
        if (real !== pinTag.real) { pinTag.real = real; pinTag.el.classList.toggle('real', real); }
        var b = state.world.ball, run = Math.hypot(hole.cup.x - b.x, hole.cup.z - b.z), text, riseText = '';
        if (real) {
            /* Home Turf reads like a rangefinder (the owner, v1.422.0: "The
               flag marker which we should make better"): the metres exact,
               and the climb or drop to the green at true height (it is
               not shown over a bake's exaggerated hills). */
            var m = run * C.LONG_M, up = (hole.cup.y - b.y) * C.LONG_M;
            text = m < 10 ? m.toFixed(1) + ' m' : Math.round(m) + ' m';
            if (Math.abs(up) >= 1) riseText = (up > 0 ? '\u2191' : '\u2193') + Math.round(Math.abs(up)) + ' m';
        } else text = G3.distance.toFlag(run, hole);
        // The wind the ball will feel, as it blows across this view.
        var blow = real && G3.windOf(hole), windText = blow && blow.ms >= 0.5 ? blow.ms + ' m/s' : '';
        // A putt has no wind in it: the green's speed stands there instead.
        var stimp = real && state.club.id === 'putter' && lieKind() === 'green' ? G3.stimpOf(hole) : 0;
        if (stimp) windText = 'Stimp ' + stimp;
        if (pinTag.wind && windText && !stimp) {
            var wt = Math.round((R.viewYaw() - Math.atan2(blow.x, blow.z)) * 180 / Math.PI / 5) * 5;
            if (wt !== pinTag.windTurn) { pinTag.windTurn = wt; pinTag.wind.style.setProperty('--wind-turn', wt + 'deg'); }
        }
        var windChanged = windText !== pinTag.windText;
        if (windChanged && pinTag.wind) {
            pinTag.windText = windText;
            pinTag.wind.lastElementChild.textContent = windText;
            pinTag.wind.firstElementChild.hidden = !!stimp;
            pinTag.wind.hidden = !windText;
        }
        var textChanged = text !== pinTag.text || riseText !== pinTag.riseText || windChanged;
        if (textChanged) {
            pinTag.text = text; pinTag.dist.textContent = text;
            if (pinTag.rise && riseText !== pinTag.riseText) { pinTag.rise.textContent = riseText; pinTag.rise.hidden = !riseText; }
            pinTag.riseText = riseText;
        }
        if (justShown || textChanged || !pinTag.w) {
            pinTag.w = pinTag.el.offsetWidth || 60;
            pinTag.h = pinTag.el.offsetHeight || 20;
        }
        var tw = pinTag.w, th = pinTag.h, m = 10;
        // The tag sits over the point, its arrow on it; clamped inside the screen.
        // Clear of the top of the stick and the cloth beside it (the owner,
        // 2026-12-17: "a bit above the actual flag"); it was 8 px.
        var tx = p.x - tw / 2, ty = p.y - th - 20;
        var cx = Math.max(m, Math.min(p.w - tw - m, tx)), under = Math.max(m + 84, barsFoot(cx, cx + tw, p.h) + 10), cy = Math.max(under, Math.min(p.h - th - m - 120, ty));
        if (!p.ahead) cy = p.h - th - m - 120;
        var side = '';
        /* A real stick over a short putt is taller than the picture, so over
           the flag is under the controls and across the pole. There the tag
           stands beside the hole instead, on the side the golfer does not
           stand on, with its point to it, and up the stick when the hole is
           down among the swing pad's marks. A few pixels of slack each way,
           so a pinch at the edge of it does not flick the tag to and fro. */
        var cup = real && run * C.LONG_M < TAG_NEAR && (!p.ahead || under - ty > (pinTag.near ? -6 : 6)) ? cupScreen() : null;
        pinTag.near = !!cup && flagInView(cup) && cup.y - th > barsFoot(cup.x - tw - 40, cup.x + tw + 40, p.h) + 8;
        if (pinTag.near) {
            // Clear of the cup's own ellipse, which grows as the ball gets close.
            var hr = G3.holeR(hole), rim = R.pinFoot(Math.cos(state.aim.yaw) * hr, -Math.sin(state.aim.yaw) * hr);
            var off = Math.abs(rim.x - cup.x) + 14, left = lefty();
            if (left ? cup.x - off - tw < m : cup.x + off + tw > p.w - m) left = !left;
            cx = Math.max(m, Math.min(p.w - tw - m, left ? cup.x - off - tw : cup.x + off));
            var pad = $('swipe');
            cy = cup.y - th / 2;
            if (!pad.hidden && cx + tw > pad.offsetLeft && cx < pad.offsetLeft + pad.offsetWidth) cy = Math.max(under, Math.min(cy, pad.offsetTop - th - 8));
            side = left ? 'right' : 'left';
        }
        if (find.on && !pinTag.near) {
            /* Off the screen: at the side that is the shorter turn, under the
               pills and over the swing pad, with its point outwards. */
            if (!p.ahead || p.x < 0 || p.x > p.w) {
                side = p.x < p.w / 2 ? 'left' : 'right';
                cx = side === 'left' ? m + 4 : p.w - tw - m - 4;
                cy = Math.round(Math.max(108, p.h * 0.26, barsFoot(cx, cx + tw, p.h) + 10));
            }
        }
        // With the turn button under it (placeFind), the two move together.
        var clear = offCard(cx, cy, tw, find.on && find.lost && side && !pinTag.near ? th + 12 + (find.h || 44) : th, under, p.w);
        cx = clear[0]; cy = clear[1];
        if (side !== pinTag.side) {
            pinTag.side = side;
            pinTag.el.classList.toggle('to-left', side === 'left');
            pinTag.el.classList.toggle('to-right', side === 'right');
        }
        if (find.on) placeFind(p, cx, cy, tw, th);
        var dx = p.x - (cx + tw / 2), dy = p.y - (cy + th), turn = 0;
        if (pinTag.near) turn = 0;
        else if (!p.ahead || Math.abs(cx - tx) > 1 || Math.abs(cy - ty) > 1) turn = Math.atan2(-dx, dy) * 180 / Math.PI;
        var rx = Math.round(cx), ry = Math.round(cy), rt = Math.round(turn);
        if (rx !== pinTag.tx || ry !== pinTag.ty) {
            pinTag.tx = rx; pinTag.ty = ry;
            pinTag.el.style.transform = 'translate(' + rx + 'px,' + ry + 'px)';
        }
        if (rt !== pinTag.turn) {
            pinTag.turn = rt;
            pinTag.el.style.setProperty('--pin-turn', rt + 'deg');
        }
        /* No thread down to the hole any more (the owner, v1.431.0: "I don't
           like the line down to the hole covering the real flag render"): the
           tag is a small compass-style marker and the flag is left bare.
           `pinLead` stays for the next person who wants one. */
        pinLead(false);
    }
    /* The turn button goes with the tag: under it at the edge, over it when
       the flag is in the picture, so it never covers the flag. */
    function placeFind(p, cx, cy, tw, th) {
        if (!find.lost) return;
        var el = $('find-flag');
        if (!find.w) { find.w = el.offsetWidth || 120; find.h = el.offsetHeight || 44; }
        var x = Math.round(Math.max(10, Math.min(p.w - find.w - 10, cx + tw / 2 - find.w / 2)));
        var y = Math.round(flagInView(p) && cy - find.h - 8 > 50 ? cy - find.h - 8 : cy + th + 12);
        // A phone on its side has no room under the tag before the swing pad.
        if (pinTag.side && p.h < 480) {
            x = Math.round(pinTag.side === 'left' ? cx + tw + 12 : cx - find.w - 12);
            y = Math.round(cy + th / 2 - find.h / 2);
        }
        if (x === find.x && y === find.y) return;
        find.x = x; find.y = y;
        el.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    }
    function pinLead(on, x, y, h) {
        if (!pinTag || !pinTag.lead) return;
        if (on !== pinTag.leadOn) { pinTag.leadOn = on; pinTag.lead.hidden = !on; }
        if (!on) return;
        if (x !== pinTag.lx || y !== pinTag.ly) {
            pinTag.lx = x; pinTag.ly = y;
            pinTag.lead.style.transform = 'translate(' + x + 'px,' + y + 'px)';
        }
        if (h !== pinTag.lh) { pinTag.lh = h; pinTag.lead.style.height = h + 'px'; }
    }

    function syncDistance() {
        var hole = state.course.holes[state.holeIndex], b = state.world.ball, cup = hole.cup;
        var d = Math.hypot(cup.x - b.x, cup.z - b.z);
        var text = state.world.sunk ? 'in' : G3.distance.toFlag(d, hole);
        if (text === lastDistance) return;
        lastDistance = text;
        $('to-cup').textContent = text;
        $('shud-dist').textContent = text;
    }

    /* ── how far, roughly ──

       The distance above is the question and the meter answered it in units
       of power, so choosing a club meant learning thirteen numbers by feel.
       This says it in metres — roughly: the band a full swing of the club in
       hand lands in, thirty per cent wide (G3.distance.band). It used to be
       exact, with the loaded shot's run beside it and a flag on the meter at
       the pull that ran the ball to the cup, and that was the shot played for
       you: drag until the ball sits on the flag. What is left is the club's
       reach and the flag's distance, and the pull in between is yours.

       Measured, not guessed: the club in hand, struck as loaded (shape and
       all), on a flat, windless field of the ground it will mostly be played
       over — fairway on the long game, where the picker's carry and roll are
       measured too, the green once on it, and the floor of the lane on a mini
       hole. "≈" because there is no slope, wind or wall on that field. One
       table per club, ground, shape and gravity, made on first ask and read
       by interpolation. */
    var RUN_STEPS = 26;
    var runTables = {};
    var lastRun = null;

    // What the ball is sitting on, as the strike will read it.
    function lieKind() {
        var b = state.world.ball;
        var lie = P.surfaceUnder(state.world.hole, b.x, b.z, b.y + P.stepUp(state.world.hole));
        return lie ? P.lieOf(lie.pad, state.world.hole) : null;
    }

    function runKind() {
        var hole = state.world.hole, b = state.world.ball;
        var kind = lieKind();
        /* A tee mat is green underfoot and a drive off it lands on fairway:
           measured on green, the range's driver read sixty units. */
        var onTee = Math.abs(b.x - hole.tee.x) + Math.abs(b.z - hole.tee.z) < 0.5;
        if (hole.longGame) return kind === 'green' && !onTee ? 'green' : 'fairway';
        if (kind === 'ice' && hole.sheet) return 'sheet';       // curling ice, as it runs with nobody sweeping
        return kind && kind !== 'sand' && C.FRICTION[kind] !== undefined ? kind : 'green';
    }

    function extraGain(club) {
        var estate = state.world.hole.estate;
        return club.loft && estate ? estate.overdrawGain : undefined;
    }

    /* `air`: measured in the long game's air (CONFIG.AIR, G3.longHole). `spin`:
       the share of the club's check the lie leaves it (physics.lieSpin). The
       table's `carry` is where each of those shots first came down. */
    function runTable(club, kind, shape, gravity, air, spin) {
        var gain = extraGain(club), real = G3.realHole(state.world.hole);
        // The long game's slow rolls sit down in the grass (physics.runOut), so
        // the table's do too; and a real course's short putts are sampled more finely.
        var sits = !!state.world.hole.long;
        var stimp = G3.stimpOf(state.world.hole), putt = real && club.id === 'putter', steps = putt ? 2 * RUN_STEPS : RUN_STEPS;
        var key = club.id + '|' + club.power + '|' + kind + '|' + shape + '|' + gravity + '|' + !!air + '|' + gain + '|' + real + '|' + stimp + '|' + sits + '|' + spin;
        if (runTables[key]) return runTables[key];
        var field = {
            pads: [G3.authoring.pad(-150, -20, 300, 320, 0, kind === 'sheet' ? 'ice' : kind)],
            water: [], walls: [], gravity: gravity, longGame: !!air, long: sits, estate: real ? { real: true, stimp: stimp } : null,
            tee: { x: 0, z: 0, y: 0 }, cup: { x: 0, z: 1000, y: 0 }
        };
        if (kind === 'sheet') field.pads[0].sheet = true;
        var top = maxPower(club), out = [], carry = [], i, p, s, w;
        out.carry = carry;
        for (i = 0; i <= steps; i++) {
            p = top * i / steps;
            out.push(0);
            carry.push(0);
            if (p < (putt ? C.REAL_PUTT.MIN_POWER : C.MIN_POWER)) continue;
            s = { yaw: 0, power: P.deliver(p, club.power, gain), loft: club.loft, bite: (club.bite || 0) * (spin === undefined ? 1 : spin), spin: 0, topped: false };
            if (shape !== 'straight') s = SW.shape(s, shape, club.loft, club.bite, P.gravityOf(field), 0, field, p / club.power);
            w = P.createWorld(field, { x: 0, z: 0, y: G3.ballR(field) }, 0);
            if (!P.launch(w, s.yaw, s.power, s.loft, s.bite, s.topped)) continue;
            w.spin = s.spin || 0;
            w.autoSweep = false;
            P.settle(w);
            out[i] = Math.sqrt(w.ball.x * w.ball.x + w.ball.z * w.ball.z);
            if (w.firstLand) carry[i] = Math.sqrt(w.firstLand.x * w.firstLand.x + w.firstLand.z * w.firstLand.z);
        }
        return (runTables[key] = out);
    }

    // The run at a power, off the table.
    function runAt(t, power, club) {
        var steps = t.length - 1;
        var f = Math.max(0, Math.min(steps, power / maxPower(club) * steps));
        var i = Math.min(steps - 1, Math.floor(f));
        return t[i] + (t[i + 1] - t[i]) * (f - i);
    }

    /* Asked every frame while aiming, and a string compare away from free:
       the key is everything the answer depends on. */
    function syncRun() {
        var club = state.club, hole = state.world.hole, kind = runKind();
        // Out of a bunker a long club's full swing is its sand ceiling, and
        // the readout says so rather than promising the fairway's distance.
        var cap = P.lieCeiling(club, lieKind());
        var capped = cap < club.power;
        var key = [club.id, shapeNow(), kind, hole.gravity || 1, hole.longGame, G3.longHole(hole), G3.stimpOf(hole), capped, cap].join('|');
        if (key === lastRun) return;
        lastRun = key;
        var t = runTable(club, kind, shapeNow(), hole.gravity || 1, G3.longHole(hole));
        var full = G3.distance.bandText(runAt(t, capped ? cap : club.power, club), hole);
        $('power-dist').textContent = (capped ? lieKind() + ': max ' : 'full ') + full;
        $('club-reach').textContent = full;
    }

    /* The lie chip: out of a bunker, what reaches the ball, in the
       launch monitor's terms — power as a share of the club's full swing
       (physics.lieCeiling: an iron's `sand`, a wedge's whole) and backspin as
       a share of what the strike would put on it off grass (physics.lieSpin).
       The bag's cards already carry the distances; this is the why. Asked
       every frame, a string compare when nothing has moved. */
    var lastLieChip = null;
    function syncLieChip() {
        var club = state.club, kind = state.phase === 'aim' && club && !state.course.isRange ? lieKind() : null;
        var spin = P.lieSpin(kind), cap = club ? P.lieCeiling(club, kind) : Infinity;
        var cut = !!club && club.id !== 'putter' && (kind === 'sand' || (state.world.hole.longGame && (spin < 1 || cap < club.power)));
        // …and a sloping lie, which starts the shot off its line (physics.lieTilt).
        var turn = kind && club.loft > 0 && state.world.hole.longGame
            ? Math.round(P.lieTurn(state.world, state.aim.yaw, club.loft) * 180 / Math.PI) : 0;
        var on = cut || turn !== 0;
        var power = cut ? Math.round(Math.min(1, cap / club.power) * 100) : 100;
        var key = on ? club.id + '|' + kind + '|' + power + '|' + spin + '|' + turn : '';
        if (key === lastLieChip) return;
        lastLieChip = key;
        var chip = $('lie-chip');
        chip.hidden = !on;
        if (!on) return;
        $('lie-name').textContent = !cut ? 'Slope' : kind === 'sand' ? 'Bunker' : kind === 'beach' ? 'Beach' : 'Rough';
        $('lie-power').parentNode.hidden = $('lie-spin').parentNode.hidden = !cut;
        // A larger yaw is the player's left.
        $('lie-turn').parentNode.hidden = !turn;
        $('lie-turn').textContent = (turn > 0 ? '\u2190 ' : '\u2192 ') + Math.abs(turn) + '\u00b0';
        $('lie-power').textContent = power + '%';
        $('lie-spin').textContent = Math.round(spin * 100) + '%';
        chip.classList.toggle('cut', power < 100);
    }

    /* The meter reads in fractions of the club in hand, and it runs past 100%:
       the track is the ceiling plus the overdraw, with the full-swing mark
       drawn where 100% actually falls on it. Everything left of that mark is a
       shot the game will honour exactly; everything right of it buys distance
       with accuracy, and says so — the number keeps counting up, the fill goes
       hard red, and the track pulses. */
    function syncPower() {
        var club = state.club;
        var frac = meterPosition(state.aim.power);   // of the track
        var swing = Math.max(0, state.aim.power / club.power);      // of a full swing
        var over = swing > 1;
        var hot = swing > C.OVERSWING;
        // Green through amber to red, and the same hue the arrow is wearing
        // out on the course. Past a full swing it is red and stays red —
        // there is nothing left to grade.
        var hue = hot ? 0 : 120 * (1 - swing / C.OVERSWING);
        var light = over ? 55 + Math.round(P.overdraw(state.aim.power, club.power) * 12) : 55;
        $('power-fill').style.width = (frac * 100).toFixed(1) + '%';
        // A gradient of that hue, deeper at the grip end, so the fill has a
        // body to it; the plain colour is the glow (box-shadow: currentColor).
        $('power-fill').style.color = 'hsl(' + hue + ' 85% ' + light + '%)';
        $('power-fill').style.background = 'linear-gradient(90deg, hsl(' + hue + ' 85% ' + (light - 14) + '%), hsl(' +
            hue + ' 85% ' + light + '%) 70%, hsl(' + hue + ' 90% ' + (light + 14) + '%))';
        // The handle rides the leading edge of the fill, because that is where
        // the value is and therefore where a hand would be holding it.
        $('power-grip').style.left = (frac * 100).toFixed(1) + '%';
        $('power-fill').parentNode.classList.toggle('loaded', state.aim.power > 0);
        $('power-val').textContent = state.aim.power.toFixed(1);
        $('power-val').parentNode.classList.toggle('over', over);
        $('power-fill').parentNode.classList.toggle('hot', hot);
        $('power-fill').parentNode.classList.toggle('over', over);
        $('power-fill').parentNode.classList.toggle('at-full', Math.abs(swing - 1) <= 0.02);
        $('power-track').setAttribute('aria-valuenow', Math.round(swing * 100));
        // The number alone does not say what 100% means on this track, and a
        // screen reader is the one place the white line is invisible.
        $('power-track').setAttribute('aria-valuetext', Math.round(swing * 100) + '%' +
            (over ? ' — past a full swing, the shot can go wild' : ' of a full swing'));
        syncSwing();
    }

    /* Where 100% falls on a track that runs to 100% + the overdraw. The mark
       and the shaded stretch past it are placed from the constant rather than
       from a number in the stylesheet, so retuning OVERDRAW moves them. */
    function placePowerMarks() {
        var at = (100 / (1 + C.OVERDRAW)).toFixed(2) + '%';
        var mark = $('power-max'), zone = $('power-over');
        if (mark) mark.style.left = at;
        if (zone) zone.style.left = at;
        $('power-track').setAttribute('aria-valuemax', Math.round(100 * (1 + C.OVERDRAW)));
    }

    /* One tick per unit of power, every fifth one brighter — so the groove is
       a ruler with the club's own numbers on it rather than a bar that is
       60% of something.

       This is the difference between the two ends of the bag being told apart
       and not: a putter's thirteen widely spaced marks and a driver's forty-one
       tight ones are visibly different instruments before either is loaded, and
       once one is, the fill has crossed a countable number of them. The old
       groove had a mark every 16 screen pixels, which counted the bar and not
       the shot, and read identically whatever was in your hand. */
    function drawPowerTicks(club) {
        var top = maxPower(club);
        if (!(top > 0)) return;
        var step = 100 / top;                 // one unit of power, as a % of the track
        /* Below about four pixels a tick stops being a mark and starts being a
           moiré, so the minor ones drop out and the fives carry the scale on
           their own. Four rather than six: a driver's forty-one marks packed
           tight *is* the reading — a club with a lot of power looks like one —
           and thinning them to eight throws that away to buy legibility of
           marks nobody counts one at a time anyway. */
        var w = $('power-track').getBoundingClientRect().width || 320;
        var minor = (w * step / 100) >= 4;
        var layers = [];
        if (minor) {
            layers.push('repeating-linear-gradient(90deg, rgba(255,255,255,0.11) 0 1px,' +
                ' transparent 1px, transparent ' + step.toFixed(4) + '%)');
        }
        layers.push('repeating-linear-gradient(90deg, rgba(255,255,255,0.30) 0 1px,' +
            ' transparent 1px, transparent ' + (step * 5).toFixed(4) + '%)');
        $('power-track').style.backgroundImage = layers.join(',');
        $('power-of').textContent = '/ ' + club.power;
    }

    /* Swing is the only thing that plays a stroke, so it says plainly when it
       cannot: nothing loaded, or the ball is still moving. */
    function syncSwing() {
        var btn = $('btn-swing');
        if (!btn) return;
        var aiming = state.phase === 'aim';
        var ready = aiming && (gate || state.aim.power >= minPower());
        btn.textContent = gate ? 'Strike' : 'Swing';
        btn.classList.toggle('striking', !!gate);
        /* Disabled only while the stroke is somebody else's — the ball is
           rolling, or the hole is over. Standing over an empty meter it stays
           pressable on purpose: a disabled button gives a touchscreen nothing
           at all back, which is exactly what a press that missed gives, and the
           player cannot tell the two apart. Pressed, it says what is missing
           (askForPower); aria-disabled says the same to a screen reader without
           taking the press away. */
        btn.disabled = !aiming;
        btn.classList.toggle('ready', ready);
        btn.classList.toggle('unready', aiming && !ready);
        btn.setAttribute('aria-disabled', ready ? 'false' : 'true');
        // This is asked after every change of phase, so it is where the swing
        // styles find out what should be on screen — cheaply, because it is
        // also asked on every move of the meter.
        if (styleKey() !== styleSaid) syncStyle();
        if (!sim && styleLive() === 'arc' && aiming) {
            btn.textContent = !arc ? 'Swing' : arc.phase === 'up' ? 'Set' : 'Strike';
            btn.classList.toggle('striking', !!arc && arc.phase === 'down');
            btn.classList.add('ready');
            btn.classList.remove('unready');
            btn.setAttribute('aria-disabled', 'false');
        }
    }

    /* The club in hand lives in the bag now — a modelled one, parked in front
       of the camera (see bag.js). What stays in the DOM is the line of text
       under the meter, which doubles as the announcement for anyone who cannot
       see the bag at all. */
    function syncClubs() {
        if (G3.bag) G3.bag.setSelected(state.club.id);
        $('club-hint').textContent = state.club.name + ' — ' + state.club.blurb;
        /* And the pill at the top of the stage says it in the club's own
           colour. The modelled bag has always carried this, and carries it
           better — but it is in the corner, it is small, and on a phone the
           meter stands in front of it. Which club is in your hand is the one
           thing you have to know before every single shot, so it is also
           written where the other two per-shot readings are. */
        $('club-name').textContent = state.club.name;
        // The head in the hand, by kind: a wood, an iron, a wedge or a putter.
        var deg = state.club.loft * 180 / Math.PI;
        $('club-ico').setAttribute('href', '#i-c-' + (deg < 5 ? 'putter' : /^(driver|wood)/.test(state.club.id) ? 'wood' : deg < 44 ? 'iron' : 'wedge'));
        $('club-loft').textContent = Math.round(state.club.loft * 180 / Math.PI) + '°';
        $('club-chip').style.setProperty('--club',
            (G3.bag && G3.bag.look ? G3.bag.look(state.club.id).name : '#eaf6ff'));
        $('club-chip').setAttribute('aria-label',
            'Club in hand: ' + state.club.name + '. Press to pick another.');
        drawPowerTicks(state.club);
        syncPicker();
    }

    function focusPickerClub(id) {
        var container = $('picker-clubs');
        if (!container) return;
        var btn = container.querySelector('[data-club="' + id + '"]');
        if (btn) btn.focus();
    }

    /* The written half of the club picker. The clubs are modelled and turning
       on the canvas; what each one is *for* is text, and text belongs in the
       DOM where it can be read, selected and announced. */
    function syncPicker() {
        var open = !!(G3.bag && G3.bag.isExpanded());
        var el = $('picker');
        el.className = 'picker' + (open ? ' show' : '');
        el.setAttribute('aria-hidden', open ? 'false' : 'true');
        // Four turning clubs are hard enough to read without the overlay, the
        // hole card and the fullscreen offer sitting on top of them.
        $('stage').classList.toggle('picker-open', open);
        // The overlay left the stage for the topbar; it is dimmed from here.
        document.body.classList.toggle('picker-open', open);
        measurePickerBand();
        if (!open) return;
        hideHoleCard();

        // Whichever club is under the pointer, or the one in hand.
        var id = (G3.bag && G3.bag.state.hover) || state.club.id;
        var club = clubById(id);
        $('picker-name').textContent = club.name;
        $('picker-blurb').textContent = club.blurb;
        /* The figures the club's own card carries (bag.js), written out:
           loft, reach and bite. */
        // Rough, like the meter's: a band, in the hole's own metres.
        // Out of a bunker, the reach the sand leaves it (syncLie, lieCards).
        var card = (state.lieCards && state.lieCards[club.id]) || club;
        var totalText = card.total ? ' · reach <b>' + G3.distance.bandText(card.total, state.world.hole) + '</b>' +
            (card.lie ? ' from ' + card.lie : '') : '';
        var biteText = club.bite ? ' · bite <b>' + Math.round(club.bite * 100) + '%</b>' : '';
        // One line on a phone: the key only where there is a keyboard
        // (style.css hides .pk-key on touch), and the power units left to the
        // card — a reach in metres is what anyone chooses a club by.
        $('picker-stats').innerHTML =
            '<span class="pk-key">Key <b>' + club.key + '</b> · </span>loft <b>' +
            Math.round(club.loft * 180 / Math.PI) + '°</b>' + totalText + biteText +
            (club.id === state.club.id ? ' · <b>in hand</b>' : '');

        var container = $('picker-clubs');
        if (container) {
            var b = bag();
            var btns = container.querySelectorAll('.picker-club-btn');
            var needsRebuild = btns.length !== b.length;
            if (!needsRebuild) {
                for (var i = 0; i < b.length; i++) {
                    if (btns[i].getAttribute('data-club') !== b[i].id) {
                        needsRebuild = true;
                        break;
                    }
                }
            }
            if (needsRebuild) {
                container.innerHTML = '';
                b.forEach(function (c) {
                    var btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'picker-club-btn';
                    btn.setAttribute('data-club', c.id);
                    btn.setAttribute('role', 'radio');
                    btn.textContent = c.key + ' ' + c.name;
                    btn.addEventListener('click', function () {
                        pickClub(c);
                        if (G3.bag) G3.bag.setExpanded(false);
                        A.tick(1);
                        syncPicker();
                    });
                    btn.addEventListener('pointerenter', function () {
                        if (G3.bag) { G3.bag.setHover(c.id); syncPicker(); }
                    });
                    btn.addEventListener('pointerleave', function () {
                        if (G3.bag && G3.bag.state.hover === c.id) { G3.bag.setHover(null); syncPicker(); }
                    });
                    btn.addEventListener('focus', function () {
                        if (G3.bag) { G3.bag.setHover(c.id); syncPicker(); }
                    });
                    container.appendChild(btn);
                });
                btns = container.querySelectorAll('.picker-club-btn');

                container.onkeydown = function (e) {
                    var k = e.key;
                    if (k === 'ArrowLeft' || k === 'ArrowUp') {
                        cycleClub(-1);
                        if (G3.bag) G3.bag.setHover(state.club.id);
                        syncPicker();
                        focusPickerClub(state.club.id);
                        e.preventDefault();
                    } else if (k === 'ArrowRight' || k === 'ArrowDown') {
                        cycleClub(1);
                        if (G3.bag) G3.bag.setHover(state.club.id);
                        syncPicker();
                        focusPickerClub(state.club.id);
                        e.preventDefault();
                    } else if (k === 'Home') {
                        var bFirst = bag();
                        if (bFirst.length) {
                            pickClub(bFirst[0]);
                            if (G3.bag) G3.bag.setHover(bFirst[0].id);
                            syncPicker();
                            focusPickerClub(bFirst[0].id);
                        }
                        e.preventDefault();
                    } else if (k === 'End') {
                        var bLast = bag();
                        if (bLast.length) {
                            pickClub(bLast[bLast.length - 1]);
                            if (G3.bag) G3.bag.setHover(bLast[bLast.length - 1].id);
                            syncPicker();
                            focusPickerClub(bLast[bLast.length - 1].id);
                        }
                        e.preventDefault();
                    } else if (k === 'Enter' || k === ' ') {
                        if (G3.bag && G3.bag.state.hover) {
                            pickClub(clubById(G3.bag.state.hover));
                        }
                        if (G3.bag) G3.bag.setExpanded(false);
                        syncPicker();
                        e.preventDefault();
                    } else if (k === 'Escape') {
                        if (G3.bag) G3.bag.setExpanded(false);
                        syncPicker();
                        e.preventDefault();
                    }
                };
            }
            var activeId = (G3.bag && G3.bag.state.hover) || state.club.id;
            for (var j = 0; j < btns.length; j++) {
                var btnEl = btns[j];
                var cId = btnEl.getAttribute('data-club');
                var isSelected = cId === state.club.id;
                var isActive = cId === activeId;
                btnEl.classList.toggle('selected', isSelected);
                btnEl.setAttribute('aria-checked', isSelected ? 'true' : 'false');
                btnEl.setAttribute('tabindex', isActive ? '0' : '-1');
            }
            // Measured again now the text row is there: on the first open it
            // was built after the band was taken.
            if (needsRebuild) measurePickerBand();
        }
    }

    /* How much of the stage the club panel and the shot controls have taken,
       as fractions of its height. The clubs come out of the bag into whatever
       is left between them, and both of those are text and buttons — a font
       size, a line count and a phone away from anything the renderer could
       work out for itself. So they are measured and handed over rather than
       guessed at, which is what stops the row landing under the panel naming
       it on a screen nobody tested. */
    /* ── inspect ──────────────────────────────────────────────────────────
       The show itself is bag.js (`inspect`); this is the way in (the panel's
       button, I, a long press on a club in the row), the name card that rides
       along with it, and the sounds on its beats. */
    var inspectWatch = 0;
    function inspectClub(id) {
        if (!G3.bag || !G3.bag.inspect || !id) return;
        if (!G3.bag.isExpanded()) { G3.bag.setExpanded(true); syncPicker(); }
        if (!G3.bag.inspect(id)) return;
        var club = clubById(id);
        $('ih-name').textContent = club.name;
        $('ih-stats').innerHTML = 'Loft <b>' + Math.round(club.loft * 180 / Math.PI) + '°</b>' +
            (club.bite ? ' · Bite <b>' + Math.round(club.bite * 100) + '%</b>' : '') +
            (id === state.club.id ? ' · <b>In hand</b>' : '');
        var hud = $('inspect-hud');
        hud.style.setProperty('--ih-tint', (G3.bag.look && G3.bag.look(id).name) || '');
        // Restart its CSS entrance on every show.
        hud.classList.remove('show');
        void hud.offsetWidth;
        hud.classList.add('show');
        $('stage').classList.add('inspecting');
        // The stage class comes off when the show does (polled: it is a few
        // seconds once in a while, not a frame-loop job).
        clearInterval(inspectWatch);
        inspectWatch = setInterval(function () {
            if (G3.bag.isInspecting()) return;
            clearInterval(inspectWatch);
            hud.classList.remove('show');
            $('stage').classList.remove('inspecting');
        }, 120);
    }
    function wireInspect() {
        var btn = $('picker-inspect');
        if (btn) btn.addEventListener('click', function () {
            if (G3.bag && G3.bag.isInspecting()) { G3.bag.stopInspect(); return; }
            // The club in hand, always (the owner: "inspect the current one
            // you have"); holding a club in the row is the way to show another.
            inspectClub(state.club.id);
        });
        if (G3.bag && G3.bag.caddie && A.critter) G3.bag.caddie.onSay(A.critter);
        if (G3.bag && G3.bag.onInspectBeat && A.inspect) {
            G3.bag.onInspectBeat(function (beat) {
                A.inspect(beat);
                if (beat === 'twirl') {
                    [0.22, 0.44, 0.66].forEach(function (d) { setTimeout(function () { A.inspect('swish'); }, d * 1000); });
                }
            });
        }
    }

    function measurePickerBand() {
        if (!G3.bag || !G3.bag.setBand) return;
        var stage = $('stage').getBoundingClientRect();
        var ctl = document.querySelector('.controls');
        if (!stage.height || !ctl) return;
        // The lower of the stats line and the text row of clubs under it —
        // the row is only drawn where there is a pointer to use it with, and
        // the cards were laid out under the stats alone, so on a desktop the
        // row sat across the heads.
        var text = $('picker-stats').getBoundingClientRect();
        var row = $('picker-clubs') ? $('picker-clubs').getBoundingClientRect() : null;
        if (row && row.height > 2 && row.bottom > text.bottom) text = row;
        var bar = ctl.getBoundingClientRect();
        /* The shot controls stand down while the picker is up (see
           `.stage.picker-open .controls`), and the clubs get the strip they
           were using. It is most of the bottom third of a phone on its side,
           which is the screen the row had least of — and nothing down there is
           any use mid-pick: you cannot swing a club you are still choosing.

           They are only faded, so the bar still measures its full height; what
           changes is whether the row has to keep off it. */
        var bottom = $('stage').classList.contains('picker-open')
            ? 0.06
            : (stage.bottom - bar.top) / stage.height + 0.02;
        G3.bag.setBand((text.bottom - stage.top) / stage.height + 0.02, bottom);
    }

    /* ── input ──────────────────────────────────────────────────────────────

       Three separate things, in the order you do them: aim, load, swing.

       Dragging the course only ever moves the camera and the aim with it —
       sideways turns, up and down tilts — so no gesture out on the glass can
       cost a stroke. Power is loaded on the meter at the bottom, which is a
       real slider you can drag, tab to and nudge with the arrows. The shot
       waits for the Swing button (or space).

       This replaced a slingshot: press, pull away, let go. The pull was one
       fluid gesture and read well on a desktop, but it fused aim and power
       into a single throw you could not correct — every adjustment to one was
       an adjustment to both, and a finger leaving the glass a pixel early was
       a played stroke. Splitting the three lets you line the shot up, look
       around it from any angle, and only then commit. */

    /* Multitouch still matters, but it has far less to lose now: a second
       finger on the glass means pinch-to-zoom, and it takes over from a look
       drag rather than throwing away a loaded shot. A pinch holds the input
       until every finger is off the glass, so a leftover thumb cannot start
       turning the camera on its own. */
    var look = null;         // { id, x, y, yaw, pitch } while dragging the view
    var bagGesture = null;   // { id, x, y, hit, fired } while a press on the
                              // bag or a club is still deciding tap vs. swipe

    var pointers = {};       // live pointers on the canvas, keyed by pointerId
    var pinchIds = null;     // the two the pinch is measuring, so lifting a
                             // third finger cannot swap the pair under it
    var pinchDist = 0;       // their spread at the last sample; 0 = unseeded
    var pinchMid = null;     // …and the point between them, for the map
    var pinching = false;    // a pinch owns the input until the glass clears

    /* ── keeping the ledger honest ──────────────────────────────────────────

       Everything above is bookkeeping about fingers that are *supposed* to
       still be on the glass, and a phone will not always say when one leaves.
       A release outside the canvas, a capture taken away by a system gesture,
       the fullscreen switch in the topbar, the notification shade, a palm
       that grazed the screen — each can end a touch without a pointerup ever
       arriving here.

       Left unswept, one missed release is permanent: the ghost finger keeps
       its entry, the next real press counts two pointers and turns into a
       pinch, and from then on *every* drag on the course does nothing at all
       while the meter and the dial — which own their own captures — carry on
       working. That is what "the middle of the screen stopped registering"
       is, and why it never comes back until the page is reloaded. So the
       ledger is swept from every direction there is. */

    // Nothing is on the glass. Used whenever the page has been away or the
    // window has stopped being the thing the finger was touching.
    function clearPointers() {
        pointers = {};
        pinching = false;
        pinchIds = null;
        pinchDist = 0;
        bagGesture = null;
        cancelLook();
        look = null;
    }

    // …and the swing pad with it, when the page itself has gone away. Not in
    // `clearPointers`, which every press on the course runs.
    function clearGlass() {
        clearPointers();
        dropSwipe();
    }

    function pinchSpread() {
        if (!pinchIds) return 0;
        var a = pointers[pinchIds[0]], b = pointers[pinchIds[1]];
        if (!a || !b) return 0;
        return Math.hypot(a.x - b.x, a.y - b.y);
    }

    function pinchMiddle() {
        var a = pinchIds && pointers[pinchIds[0]], b = pinchIds && pointers[pinchIds[1]];
        return a && b ? { clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 } : null;
    }

    // Pick the pair to measure and reseed the spread, so the first move after
    // a change of fingers is a delta of zero rather than a lurch.
    function seedPinch() {
        var k = Object.keys(pointers);
        pinchIds = k.length >= 2 ? [k[0], k[1]] : null;
        pinchDist = pinchSpread();
        pinchMid = pinchMiddle();
    }

    // Pointer position as three.js wants it: -1..1 with y up.
    function ndcX(e) {
        var r = canvas.getBoundingClientRect();
        return ((e.clientX - r.left) / r.width) * 2 - 1;
    }
    function ndcY(e) {
        var r = canvas.getBoundingClientRect();
        return -((e.clientY - r.top) / r.height) * 2 + 1;
    }

    function onHover(e) {
        if (pinching || look) return;
        if (!G3.bag || !R.pickAt) return;
        if (G3.bag.isInspecting && G3.bag.isInspecting()) return;
        var hit = R.pickAt(ndcX(e), ndcY(e));
        var was = G3.bag.state.hover;
        G3.bag.setHover(hit && hit !== 'bag' ? hit : null);
        canvas.style.cursor = hit ? 'pointer' : '';
        // The panel above the row names whatever is under the pointer, so a
        // change of hover is a change of text.
        if (G3.bag.state.hover !== was) syncPicker();
    }

    // Put the view back where the drag found it. Used when a pinch takes the
    // gesture over, or when the system cancels it out from under us.
    function cancelLook() {
        if (mapDrag && state) {
            state.aim.yaw = mapDrag.yaw;
            mapReach = mapDrag.reach;
            mapDrag = null;
        }
        if (!look || !state) return;
        if (R.cam.mode === 'flight') {
            R.cam.flight.yaw = look.yaw;
            R.cam.flight.pitch = look.pitch;
        } else {
            state.aim.yaw = look.yaw;
            R.cam.pitch = look.pitch;
        }
        look = null;
    }

    function onDown(e) {
        /* The primary pointer is the first finger of a gesture, which the
           browser only calls primary when no other one is down. So the glass
           was empty an instant ago whatever this ledger believes, and
           anything still in it is a ghost. This is the sweep that matters:
           it is the one that runs on the very press that a stale entry would
           otherwise turn into a pinch. */
        if (e.isPrimary) clearPointers();
        // A pointer that has already gone cannot be captured; that is not a
        // reason to lose track of it.
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
        hideHoleCard();
        if (!state) return;

        if (Object.keys(pointers).length >= 2) {
            // Two fingers mean zoom; the look drag they interrupt goes back to
            // where it started rather than ending somewhere half-turned.
            cancelLook();
            lineDrag = null;
            pinching = true;
            seedPinch();
            return;
        }
        if (pinching) return;

        // The drop's line, while the penalty card is up: a drag slides the
        // ball along it rather than turning the view.
        lineDrag = lineGrab(e);
        if (lineDrag) return;

        // The bag is in front of everything else, so it is asked first: a
        // press that lands on it is a press on the picker, not a shot. Which
        // of those it turns into waits for the release — a swipe over it
        // switches clubs instead, so both gestures share the same press.
        // Mid-inspect, a press anywhere finishes the show (and is only that).
        if (G3.bag && G3.bag.isInspecting && G3.bag.isInspecting()) {
            G3.bag.stopInspect();
            return;
        }
        // The caddie companion stands against the bag, so it is asked first: on it, a tap is a poke (`onUp`).
        var pal = G3.bag && G3.bag.caddie && G3.bag.caddie.hit(ndcX(e), ndcY(e));
        var hit = !pal && R.pickAt ? R.pickAt(ndcX(e), ndcY(e)) : null;
        if (hit) {
            var gesture = bagGesture = { id: e.pointerId, x: e.clientX, y: e.clientY, hit: hit, fired: false };
            /* Held on a club in the open row, it is inspected rather than
               taken: the phone's way in, where there is no hover to point the
               panel's Inspect button at one club. */
            if (hit !== 'bag' && G3.bag.isExpanded()) {
                setTimeout(function () {
                    if (bagGesture !== gesture || gesture.fired) return;
                    gesture.fired = true;
                    inspectClub(hit);
                }, 450);
            }
            return;
        }
        // A press anywhere else shuts the picker rather than turning the view,
        // so the drag that dismisses it cannot also swing the camera round.
        if (G3.bag && G3.bag.isExpanded()) {
            G3.bag.setExpanded(false);
            syncPicker();
            return;
        }

        startLook(e, e.clientX, e.clientY);
    }

    // A drag on the course from (x, y): a turn of the view, or the map's aim.
    function startLook(e, x, y) {
        // Looking around is allowed at any time — while the ball rolls too,
        // since the camera is following it and you may want another angle on
        // where it is going. It does not start until the pointer has actually
        // travelled: see onMove.
        // On the map a finger is a place to aim at, not a turn of the view.
        if (mapUp()) { mapGrab(e); return; }
        var isFlight = R.cam.mode === 'flight';
        look = { id: e.pointerId, x: x, y: y,
                 yaw: isFlight ? R.cam.flight.yaw : state.aim.yaw,
                 pitch: isFlight ? R.cam.flight.pitch : R.cam.pitch, live: false,
                 slop: e.pointerType === 'mouse' ? 2 : 7,
                 pad: overPad(x, y), t: e.timeStamp };
    }

    function onMove(e) {
        var p = pointers[e.pointerId];
        if (!p) { onHover(e); return; }
        p.x = e.clientX;
        p.y = e.clientY;

        if (pinching) {
            var d = pinchSpread();
            var mid = pinchMiddle();
            if (mapUp()) { if (mid && pinchMid && pinchDist > 0 && d > 0) mapPinch(pinchMid, mid, d / pinchDist); }
            else if (pinchDist > 0 && d > 0) zoom((pinchDist - d) * 0.02);
            pinchDist = d;
            pinchMid = mid;
            return;
        }

        if (lineDrag && lineDrag.id === e.pointerId) {
            var run = Math.round((e.clientY - lineDrag.y) / LINE_PX);
            var stop = Math.max(0, Math.min(pen.line.spots.length - 1, lineDrag.from + run));
            if (stop !== pen.pick) penSlide(stop);
            return;
        }

        if (bagGesture && bagGesture.id === e.pointerId) {
            var bdx = e.clientX - bagGesture.x, bdy = e.clientY - bagGesture.y;
            /* With one club there is nothing to step through, so a drag on the
               shut bag is a drag on the course behind it (the owner,
               2026-12-22: "swipe on bag shouldnt register if you can only
               pick one club"). A tap still opens it. */
            if (bagGesture.hit === 'bag' && bag().length < 2 && !G3.bag.isExpanded()) {
                if (Math.hypot(bdx, bdy) < 8) return;
                var from = bagGesture;
                bagGesture = null;
                startLook(e, from.x, from.y);
                onMove(e);
                return;
            }
            // A clean, mostly-sideways flick past the deadzone is a swipe;
            // anything smaller is still open for a tap on release. Fires once
            // per press, same as a key press would.
            if (!bagGesture.fired && Math.abs(bdx) > 26 && Math.abs(bdx) > Math.abs(bdy) * 1.4) {
                bagGesture.fired = true;
                cycleClub(bdx < 0 ? 1 : -1);
            }
            return;
        }

        if (mapDrag && mapDrag.id === e.pointerId) { mapAim(e); return; }

        if (look && look.id === e.pointerId) {
            /* A finger never lands and lifts on the same pixel, so without a
               deadzone every tap on the course was also a small, unasked-for
               turn of the aim — a shot that drifts each time you touch the
               glass reads as controls with a mind of their own. Past the
               deadzone the origin is moved to where the drag took, so taking
               it costs nothing: no jump, and the first pixel of real drag is
               the first pixel of turn. */
            if (!look.live && look.pad) {
                var ax = e.clientX - look.x, ay = e.clientY - look.y;
                if (ax * ax + ay * ay < TELL * TELL) return;
                look.pad = false;
                if (ay > Math.abs(ax) * TELL_DOWN && styleOpen() && !swipe) {
                    var from = look;
                    look = null;
                    forget(e.pointerId);
                    // The window hears this same move next (`onSwipeMove`).
                    beginSwipe({ pointerId: e.pointerId, clientX: from.x, clientY: from.y, timeStamp: from.t });
                    return;
                }
            }
            if (!look.live) {
                if (Math.abs(e.clientX - look.x) < look.slop &&
                    Math.abs(e.clientY - look.y) < look.slop) return;
                look.live = true;
                // The automatic orbit can move between touch-down and the
                // first real drag. Take over at the angle now on screen.
                if (cupOrbit(state.world.hole)) {
                    look.yaw = state.aim.yaw;
                    look.pitch = R.cam.pitch;
                    aimTurn = null;
                }
                // The card is on the pad now, out of the aim's way: it stays
                // until the pad is touched (`onSwipeDown`).
                look.x = e.clientX;
                look.y = e.clientY;
                look.fine = state.phase === 'aim' && realPutt();
            }
            if (R.cam.mode === 'flight') {
                R.cam.flight.yaw = look.yaw - (e.clientX - look.x) * 0.006;
                R.cam.flight.pitch = Math.max(-1.45, Math.min(1.45, look.pitch - (e.clientY - look.y) * 0.005));
            } else {
                // Screen-right spins the view to the right, and dragging down
                // lifts the camera, the way pushing the ground away would.
                // A short drag lines up a putt. Beyond the first 32 px
                // a long drag still pans at the ordinary speed.
                var dx = e.clientX - look.x;
                if (look.fine) dx -= Math.max(-32, Math.min(32, dx)) * (1 - C.REAL_PUTT.LINE);
                state.aim.yaw = look.yaw - dx * 0.008;
                if (Math.abs(e.clientX - look.x) > 12) hintDid('aim');
                // …unless the camera is locked, in which case the sideways half of
                // that goes into the shot and nowhere near the view. Say so.
                if (Math.abs(e.clientX - look.x) > 24) sayLocked();
                R.cam.pitch = Math.max(0.06, Math.min(1.3, look.pitch + (e.clientY - look.y) * 0.004));
            }
        }
    }

    function onUp(e) {
        if (lineDrag && lineDrag.id === e.pointerId) { lineDrag = null; forget(e.pointerId); return; }
        if (bagGesture && bagGesture.id === e.pointerId) {
            var fired = bagGesture.fired, hit = bagGesture.hit;
            bagGesture = null;
            forget(e.pointerId);
            if (fired) return;
            if (hit === 'bag') {
                G3.bag.toggle();
                A.tick(G3.bag.isExpanded() ? 0.7 : 0.3);
                syncPicker();
            } else {
                pickClub(clubById(hit));
                G3.bag.setExpanded(false);
                A.tick(1);
                syncPicker();
            }
            return;
        }
        if (look && look.id === e.pointerId) {
            /* A tap on the course, not a drag to aim: with the stroke card up
               it brings the pad back, as a press on the card does. */
            if (!look.live && G3.bag && G3.bag.caddie.hit(ndcX(e), ndcY(e))) G3.bag.caddie.react('poke');
            if (!look.live && state.phase === 'aim') fadeSwingCard();
            look = null;
        }
        if (mapDrag && mapDrag.id === e.pointerId) mapDrag = null;
        forget(e.pointerId);
    }

    // The system took the pointer away — a palm, a notification, an edge
    // swipe. Nothing was loaded, so this only puts the view back.
    function onCancel(e) {
        if (lineDrag && lineDrag.id === e.pointerId) lineDrag = null;
        if (bagGesture && bagGesture.id === e.pointerId) { bagGesture = null; forget(e.pointerId); return; }
        if ((look && look.id === e.pointerId) || (mapDrag && mapDrag.id === e.pointerId)) cancelLook();
        forget(e.pointerId);
    }

    /* The net, and only the net: by the time this runs the canvas has usually
       handled the release already and there is nothing left to close. What it
       is here for is the release the canvas never saw — a capture that was
       never granted, a finger lifted over the topbar. That is an ordinary end
       to the drag, not a cancelled one, so the view stays where the drag left
       it; cancelLook would snap it back, which is its own kind of "it didn't
       register". */
    function onRelease(e) {
        if (!pointers[e.pointerId]) return;
        if (lineDrag && lineDrag.id === e.pointerId) lineDrag = null;
        if (bagGesture && bagGesture.id === e.pointerId) bagGesture = null;
        if (look && look.id === e.pointerId) look = null;
        if (mapDrag && mapDrag.id === e.pointerId) mapDrag = null;
        forget(e.pointerId);
    }

    function forget(id) {
        delete pointers[id];
        if (!pinching) return;
        var left = Object.keys(pointers);
        if (left.length >= 2) {
            if (pinchIds && (pinchIds[0] === String(id) || pinchIds[1] === String(id))) seedPinch();
            return;
        }
        /* One finger left, or none: there is nothing left to measure, so the
           pinch is over. It used to hold on until the glass was completely
           clear, which was one missed release away from owning the input for
           good. The finger still down does not inherit a look drag — it never
           asked for one — but the next press it makes is a fresh gesture
           again rather than a second helping of a pinch. */
        pinching = false;
        pinchIds = null;
        pinchDist = 0;
    }

    /* ── loading the shot ───────────────────────────────────────────────────

       The meter is the only thing that sets power now, so it has to behave
       like a control rather than a readout: press anywhere along it to load
       that much, drag to trim, and the same nudges the arrow keys use. It
       carries a slider role, so a keyboard or a screen reader gets the same
       three moves as a thumb. */

    /* The end of the meter, which is past a full swing: the club's ceiling
       plus its overdraw. Loading into that last stretch is deliberate — it is
       the only way to get more out of a club than it has, and it is the only
       way to miss with one (see CONFIG.OVERDRAW). */
    function maxPower(club) {
        return (club || state.club).power * (1 + C.OVERDRAW);
    }

    function minPower() {
        return realPutt() ? C.REAL_PUTT.MIN_POWER : C.MIN_POWER;
    }

    /* The putter's pull grows steeper towards the end (swing.js, puttPower):
       on the real greens, and on mini golf, where one putter does the tap-in
       and the length of the lane (CONFIG.MINI_PUTTER). */
    function curvedPull() {
        return realPutt() || !!(state && state.club && state.club.id === 'putter' && state.world && state.world.hole.mini);
    }

    // Keep simulation, preview and shot percentages in actual club power.
    // The longer pull only belongs to the controls.
    function meterPower(pos) {
        if (!curvedPull()) return pos * maxPower();
        return SW.puttPower(pos / SW.markAt()) * state.club.power;
    }

    function meterPosition(power) {
        if (!curvedPull()) return power / maxPower();
        return SW.puttPull(power / state.club.power) * SW.markAt();
    }

    function setPower(v) {
        if (!state) return;
        // The club is already moving: what is loaded is what is going to be
        // hit, and a meter that could still be trimmed mid-swing would make
        // the gate a formality.
        if (gate) return;
        state.aim.power = Math.max(0, Math.min(maxPower(), v));
        syncPower();
    }

    function nudgePower(by) {
        setPower(state.aim.power + (realPutt() ? by / 10 : by));
        // A tick on the way up, the way the drawn bow used to sound.
        if (by > 0) A.tick(Math.max(0.1, state.aim.power / state.club.power));
    }

    /* ── the power ladder ───────────────────────────────────────────────

       Shift and a number loads that many tenths of a full swing — shift-5 a
       half, shift-0 the lot — and Home and End are the two ends of the same
       ladder. Before this the only way to put a definite number on the meter
       was to find it with a thumb or walk the arrows up to it, which is
       twenty-nine presses from empty to a driver's full swing and a drag you
       have to look down at either way. A shot you have already decided on
       wants one key.

       Tenths of a *full swing*, never of the track: the track runs past 100%
       and the overdraw past it is a thing to ask for on purpose (see End on
       the meter, which wants a shift of its own for it). A ladder that handed
       out a spray-able shot on a mistyped key would be the one shortcut in
       the game that can cost a stroke.

       Keyed off `e.code` rather than `e.key`, because a shifted digit is not
       a digit on any layout worth naming: the top row shifts to !"#¤%&/() on
       a Swedish keyboard and !@#$%^&*() on a US one, and neither of those
       spells a number for `k >= '1' && k <= '9'` to read. Plain digits stay
       the club keys they always were. */
    var POWER_LADDER = {
        Digit1: 0.1, Digit2: 0.2, Digit3: 0.3, Digit4: 0.4, Digit5: 0.5,
        Digit6: 0.6, Digit7: 0.7, Digit8: 0.8, Digit9: 0.9, Digit0: 1
    };

    function setSwingFraction(f) {
        if (!state || state.phase !== 'aim' || gate) return false;
        setPower(state.club.power * f);
        // The same tick the nudges make, pitched to what was loaded.
        A.tick(Math.max(0.1, f));
        return true;
    }

    /* Read by the window handler and by the meter's own, because the meter
       stops its keydown from ever reaching the window — a shortcut that
       worked everywhere except while the control it sets has focus would be a
       bug with a very good excuse. */
    function ladderKey(e) {
        var f = e.shiftKey ? POWER_LADDER[e.code] : undefined;
        return f === undefined ? false : setSwingFraction(f);
    }

    function nudgeAim(by) {
        if (!state || state.phase !== 'aim' || gate) return;
        state.aim.yaw += by * (realPutt() ? C.REAL_PUTT.LINE : 1);
        hintDid('aim');
    }

    function powerFromEvent(e) {
        var track = $('power-track');
        var r = track.getBoundingClientRect();
        if (!r.width) return;
        setPower(meterPower((e.clientX - r.left) / r.width));
    }

    var powerDrag = 0;       // pointerId owning the meter, 0 when nobody is

    /* The press is taken on the band around the meter rather than on the
       painted bar, so a thumb landing a few pixels high still lands on it.
       The value is still read off the bar itself — powerFromEvent measures the
       track — so the band is slop and nothing else. */
    function onPowerDown(e) {
        if (!state) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        powerDrag = e.pointerId;
        try { $('power-hit').setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        // The cursor turns closed for as long as the meter is being held, which
        // is the one bit of feedback a mouse can give that a finger cannot.
        $('power-hit').classList.add('dragging');
        $('power-track').classList.add('dragging');
        powerFromEvent(e);
        e.preventDefault();
    }
    function onPowerMove(e) {
        if (powerDrag !== e.pointerId) return;
        powerFromEvent(e);
    }
    function onPowerUp(e) {
        if (powerDrag !== e.pointerId) return;
        powerDrag = 0;
        $('power-hit').classList.remove('dragging');
        $('power-track').classList.remove('dragging');
    }

    /* Swing pressed with nothing loaded. The button is no longer disabled for
       it — a dead button and a press that missed look identical under a thumb
       — so this is the answer it gives instead: the meter flashes and says
       what to do with it. */
    function askForPower() {
        var track = $('power-track');
        track.classList.remove('asking');
        void track.offsetWidth;      // restart the flash rather than swallow it
        track.classList.add('asking');
        clearTimeout(askForPower._t);
        askForPower._t = setTimeout(function () {
            track.classList.remove('asking');
        }, 950);
        A.tick(0.2);
    }

    function onPowerKey(e) {
        var fine = e.shiftKey;
        // The window handler would otherwise nudge a second time.
        e.stopPropagation();
        if (ladderKey(e)) { e.preventDefault(); return; }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { nudgePower(fine ? -0.15 : -0.55); e.preventDefault(); }
        else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { nudgePower(fine ? 0.15 : 0.55); e.preventDefault(); }
        else if (e.key === 'Home') { setPower(0); e.preventDefault(); }
        // End is a full swing, not the end of the track: the overdraw past it
        // is a decision, and a keyboard should have to make it on purpose too.
        else if (e.key === 'End') { setPower(e.shiftKey ? maxPower() : state.club.power); e.preventDefault(); }
        else if (e.key === 'Enter' || e.key === ' ') { shoot(); e.preventDefault(); }
    }

    /* With the putter on a real course (Home Turf) the zoom goes much closer (the owner,
       v1.414.2: "you should be able to zoom in more on green with putter"), so
       a putt can be read from over the ball. Any other club puts it back. */
    var ZOOM_NEAR = 4, ZOOM_FAR = 24, ZOOM_NEAR_PUTT = 2;
    /* Where a hole starts. On Home Turf there is a life-size golfer at the
       ball (golfer.js), a metre off the line, and from 9 they are off the
       side of an upright phone; this is where head, hands and feet are in. */
    var ZOOM_START = 9, ZOOM_START_GOLFER = 16.5;
    // `hole.back`: a tee that needs the whole table in the picture to show the way (The Sugar Gate).
    function startZoom(hole) { return C.GOLFER && G3.realHole(hole) ? ZOOM_START_GOLFER : hole && hole.back || ZOOM_START; }
    function realPutt() {
        return !!(state && state.club && state.club.id === 'putter' && state.world && G3.realHole(state.world.hole));
    }
    function zoomNear() { return realPutt() ? ZOOM_NEAR_PUTT : ZOOM_NEAR; }
    function zoom(delta) {
        hintDid('zoom');
        if (mapUp()) { R.mapMove(0, 0, 0, 0, Math.exp(-delta * 0.2)); syncZoom(); return; }
        setZoom(R.cam.dist + delta);
    }
    function setZoom(d) {
        R.cam.dist = Math.max(zoomNear(), Math.min(ZOOM_FAR, d));
        syncZoom();
    }
    /* The zoom slider (under the view dial) is the pinch on a track: right is
       closer, the way spreading two fingers is. Every zoom — pinch, wheel,
       slider, the − and + — goes through setZoom, so the knob always says
       where the camera is. */
    function syncZoom() {
        var k = $('zoom-knob');
        if (!k) return;
        var f = mapUp() ? Math.max(0, Math.min(1, R.mapZoomed().at)) : (ZOOM_FAR - R.cam.dist) / (ZOOM_FAR - zoomNear());
        k.style.left = (f * 100) + '%';
        $('zoom-track').setAttribute('aria-valuenow', String(Math.round(f * 100)));
    }
    var zoomDrag = 0;
    function zoomFromEvent(e) {
        var r = $('zoom-track').getBoundingClientRect();
        if (!r.width) return;
        var f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        if (mapUp()) {
            var z = R.mapZoomed();
            R.mapMove(0, 0, 0, 0, Math.pow(z.span, f - z.at));
            syncZoom();
            return;
        }
        setZoom(ZOOM_FAR - f * (ZOOM_FAR - zoomNear()));
    }
    function onZoomDown(e) {
        zoomDrag = e.pointerId;
        try { $('zoom-dial').setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        zoomFromEvent(e);
        e.preventDefault();
        e.stopPropagation();
    }
    function onZoomMove(e) {
        if (zoomDrag !== e.pointerId) return;
        if (e.pointerType === 'mouse' && !e.buttons) { zoomDrag = 0; return; }
        zoomFromEvent(e);
    }
    function onZoomUp(e) {
        if (zoomDrag === e.pointerId) zoomDrag = 0;
    }
    function onZoomKey(e) {
        e.stopPropagation();
        var step = e.shiftKey ? 0.2 : 1;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { zoom(step); e.preventDefault(); }
        else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { zoom(-step); e.preventDefault(); }
    }

    /* ── press and hold ─────────────────────────────────────────────────────

       The four nudge buttons — two for the aim, two for the view — move things
       by a fixed step, and a step is small on purpose. On a keyboard that is
       fine: the key repeats. Under a thumb it was eleven separate taps to walk
       the camera round the ball, and a tap that has to be repeated eleven
       times is a tap you stop trusting somewhere around the fourth.

       So they repeat while held. The press is taken on pointerdown rather than
       on click, which also means the nudge lands the moment the finger does
       instead of on release — the same change that makes the rest of the
       overlay feel like it is listening. */
    function holdToRepeat(id, step, every) {
        var el = $(id), wait = 0, tick = 0;

        function stop() {
            clearTimeout(wait);
            clearInterval(tick);
            wait = tick = 0;
        }

        el.addEventListener('pointerdown', function (e) {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            // Held past the edge of a 46px button is still held: the capture
            // keeps the repeat running and guarantees the release arrives.
            try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            stop();
            step();
            wait = setTimeout(function () { tick = setInterval(step, every); }, 340);
            e.preventDefault();
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (name) {
            el.addEventListener(name, stop);
        });

        /* No click handler, so the keyboard needs its own way in. Taking the
           default on keydown is what stops the browser synthesising a click on
           top of this, and stopping propagation is what keeps space from also
           reaching the window handler and playing the shot. */
        el.addEventListener('keydown', function (e) {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            e.stopPropagation();
            step();
        });
    }

    /* ── the view dial ──────────────────────────────────────────────────────

       Aiming and looking used to be one gesture, so every side-on look at a
       hole was also a shot pointed sideways. They are two things now: the drag
       on the course turns the shot (and the camera comes with it, as before),
       and this turns the camera off the shot line and leaves it there. Zero is
       straight behind the ball; half a turn either way stands you in front of
       it looking back. The knob is where you are standing, so sliding it right
       walks you round to the right of the shot — and the shot itself lies away
       to the left of the screen from there, which is the point of standing
       there at all. */

    var VIEW_MAX = Math.PI;          // half a turn either way is the whole circle
    var VIEW_STEP = Math.PI / 12;    // 15° a press, which is a useful nudge

    function setView(rad) {
        R.cam.view = Math.max(-VIEW_MAX, Math.min(VIEW_MAX, rad));
        syncView();
    }

    function nudgeView(by) { setView(R.cam.view + by); }

    function defaultPitch(hole) {
        return G3.realHole(hole) && hole.estate.course === 'sveg' ? 0.39 : 0.46;
    }

    /* Straight: back behind the ball, and level with where a hole starts. The
       zoom is left alone — it is its own control, and someone who has pinched
       in on a green rarely wants that undone as well. The lock comes off with
       it: straight means straight behind the ball, and a locked camera is
       standing wherever the shot has since turned away from. */
    function straightenView() {
        R.cam.pitch = defaultPitch(state.world && state.world.hole);
        if (look) look.pitch = R.cam.pitch;
        R.setLock(false);
        if (mapUp()) resetMap();
        setView(0);
        A.tick(0.5);
    }

    /* The lock. The dial answers "how far round the ball am I standing"; this
       answers "round from *what*" — from the shot, which turns the camera with
       it, or from a fixed direction in the world, which does not.

       Unlocked is the game's own habit and the right one while you are playing
       a shot: turn the aim and the camera comes with you, so left is always
       left. It is the wrong one the moment you stop playing and start reading
       and want to see where the shot points from one fixed place. (The map
       holds still by itself, locked or not.) Locked, the shot turns underneath a camera that stays put.

       The renderer hands back the dial offset that keeps the picture still
       across the change (R.setLock), and setView takes it from there. */
    function toggleLock() {
        setView(R.setLock(!R.cam.lock));
        saidLocked = false;
        A.tick(R.cam.lock ? 0.8 : 0.3);
        toast(R.cam.lock
            ? 'Camera locked — the shot turns, the view stays'
            : 'Camera unlocked — it turns with the aim again');
    }

    /* A locked camera turns a look drag into an aim drag, and the sideways
       half of the gesture stops moving the picture. That is the whole point of
       the lock, but it is indistinguishable from a drag the game
       did not receive, which is what it kept getting reported as. Measured:
       the same drag moves the camera 3.3 units unlocked and 0.4 locked, and
       the 0.4 is the camera easing after the ball, not the drag.

       So the lock says it. Once per lock — a warning on every drag is noise,
       and by the second one the point has been made — plus a pulse on the
       padlock itself, which also lights the view pill when the row is folded
       away and the padlock is not on screen at all. */
    var saidLocked = false;

    function sayLocked() {
        if (!R.cam.lock) return;
        $('viewctl').classList.add('lock-hint');
        clearTimeout(sayLocked._t);
        sayLocked._t = setTimeout(function () {
            $('viewctl').classList.remove('lock-hint');
        }, 1400);
        if (saidLocked) return;
        saidLocked = true;
        toast('Camera locked — dragging aims, it does not turn the view (L)');
    }

    function syncView() {
        var locked = R.cam.lock;
        var deg = Math.round(R.cam.view * 180 / Math.PI);
        var straight = deg === 0;
        var side = deg > 0 ? 'right' : 'left';
        // Both ends of the dial are the same place — in front of the ball,
        // looking back down the shot — so both ends say so.
        var where = straight ? 'Straight'
            : Math.abs(deg) === 180 ? 'Head on'
            : Math.abs(deg) + '° ' + side;
        /* The dial always means "how far round from the reference", and the
           lock is what changes the reference: the shot while it is off, the
           bearing it was locked at while it is on. So the number stays the
           dial's own and stays true — it is only measured from somewhere else,
           which is what the word in front of it says. */
        $('view-knob').style.left = (50 + (R.cam.view / VIEW_MAX) * 50) + '%';
        // The button says what it opens and never changes its words (the owner,
        // 2026-12-22, of the reading it used to carry: "Straight, what does
        // that mean"); its icon turns brass off the line and to a padlock locked.
        $('view-ico').setAttribute('href', locked ? '#i-lock' : '#i-sliders');
        $('view-toggle').title = 'Turn, zoom and lock the camera. Now: ' + where + (locked ? ', locked' : '');
        $('viewctl').classList.toggle('off-axis', !straight || locked);
        $('viewctl').classList.toggle('locked', locked);
        $('lock-ico').setAttribute('href', locked ? '#i-lock' : '#i-unlock');
        $('lock-word').textContent = locked ? 'Locked' : 'Lock';
        $('btn-view-lock').classList.toggle('on', locked);
        $('btn-view-lock').setAttribute('aria-pressed', locked ? 'true' : 'false');
        $('btn-view-lock').setAttribute('aria-label',
            locked ? 'Unlock the camera from the aim' : 'Lock the camera so the aim stops turning it');
        var from = locked ? 'the locked view' : 'the shot';
        var track = $('view-track');
        track.setAttribute('aria-valuenow', String(deg));
        track.setAttribute('aria-valuetext', (locked ? 'Camera locked. ' : '') + (straight
            ? (locked ? 'Straight along the locked view' : 'Straight behind the ball')
            : Math.abs(deg) === 180 ? 'Turned right round, looking back along ' + from
            : Math.abs(deg) + ' degrees to the ' + side + ' of ' + from));
    }

    /* The track is absolute, the way the power meter is: press anywhere along
       it to stand there, drag to walk round. The press is taken on the dial
       rather than the track, because the ⌖ covers the middle of it — which is
       exactly where the knob sits when the view is straight, and a control you
       cannot start dragging from its resting position is no control at all. A
       press that lands on the ⌖ is a reset until it has travelled; past that
       it becomes a drag, and the release is no longer a press of the button. */
    var viewDrag = 0;          // pointerId working the dial, 0 when nobody is
    var viewHomePress = false; // it landed on the ⌖ and has not moved yet
    var viewTravelled = false; // ...and once it has, the release is not a reset
    var viewStartX = 0;

    function viewFromEvent(e) {
        var r = $('view-track').getBoundingClientRect();
        if (!r.width) return;
        setView((((e.clientX - r.left) / r.width) * 2 - 1) * VIEW_MAX);
    }

    function grabView(id) {
        try { $('view-dial').setPointerCapture(id); } catch (err) { /* ignore */ }
    }

    function onViewDown(e) {
        viewDrag = e.pointerId;
        viewTravelled = false;
        viewStartX = e.clientX;
        viewHomePress = !!(e.target && e.target.closest && e.target.closest('.view-home'));
        if (viewHomePress) return;    // leave the button its click
        grabView(e.pointerId);
        viewFromEvent(e);
        e.preventDefault();
    }
    function onViewMove(e) {
        if (viewDrag !== e.pointerId) return;
        // A press on the ⌖ is not captured — it may be about to be a click —
        // so its release can happen off the dial and never reach onViewUp. A
        // mouse moving back over the dial with no button held is that release.
        if (e.pointerType === 'mouse' && !e.buttons) { onViewUp(e); return; }
        if (viewHomePress) {
            if (Math.abs(e.clientX - viewStartX) < 6) return;
            viewHomePress = false;
            viewTravelled = true;
            grabView(e.pointerId);
        }
        viewFromEvent(e);
    }
    function onViewUp(e) {
        if (viewDrag !== e.pointerId) return;
        viewDrag = 0;
        viewHomePress = false;
    }
    function onViewKey(e) {
        var fine = e.shiftKey;
        e.stopPropagation();   // the window handler would otherwise nudge twice
        var step = fine ? VIEW_STEP / 5 : VIEW_STEP;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { nudgeView(-step); e.preventDefault(); }
        else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { nudgeView(step); e.preventDefault(); }
        else if (e.key === 'Home' || e.key === '0') { straightenView(); e.preventDefault(); }
        else if (e.key === 'Enter' || e.key === ' ') { straightenView(); e.preventDefault(); }
    }

    var flightUnlocked = false;
    var flightKeys = {};
    var flightPad = { fwd: false, back: false, up: false, down: false };
    var FLIGHT_CODES = {
        KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1,
        ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1,
        Space: 1, KeyE: 1, KeyC: 1, KeyQ: 1,
        ControlLeft: 1, ControlRight: 1, ShiftLeft: 1, ShiftRight: 1
    };

    function loadFlight() {
        try { flightUnlocked = localStorage.getItem(C.FLIGHT_KEY) === '1'; } catch (e) { flightUnlocked = false; }
        syncFlight();
    }

    function unlockFlight(quiet) {
        flightUnlocked = true;
        try { localStorage.setItem(C.FLIGHT_KEY, '1'); } catch (e) { /* ignore */ }
        syncFlight();
        if (!quiet) toast('Secret unlocked: Flight mode');
    }

    function syncFlight() {
        var on = R.cam.mode === 'flight';
        document.body.classList.toggle('flight-mode', on);
        if ($('flight-pad')) $('flight-pad').hidden = !on;
        if ($('btn-flight')) {
            $('btn-flight').hidden = !flightUnlocked && !on;
            $('btn-flight').classList.toggle('on', on);
            $('btn-flight').setAttribute('aria-pressed', on ? 'true' : 'false');
        }
        syncSeat();
    }

    function toggleFlight(force) {
        if (!state || demo) return;
        var want = force !== undefined ? !!force : R.cam.mode !== 'flight';
        if (want) {
            if (!flightUnlocked) unlockFlight(true);
            skipFly();
            hideHoleCard();
            R.enterFlight();
            flightKeys = {};
            toast('Flight mode — WASD to fly, drag to look, Esc to land');
        } else {
            R.exitFlight();
            flightKeys = {};
            flightPad.fwd = flightPad.back = flightPad.up = flightPad.down = false;
        }
        syncFlight();
    }

    function moveFlight(fwd, right, up) {
        var fl = R.cam.flight;
        var cosP = Math.cos(fl.pitch);
        var sinY = Math.sin(fl.yaw), cosY = Math.cos(fl.yaw);
        fl.x += sinY * cosP * fwd - cosY * right;
        fl.y += Math.sin(fl.pitch) * fwd + up;
        fl.z += cosY * cosP * fwd + sinY * right;
        var floorY = (state && state.course && state.course.theme &&
            state.course.theme.surroundY !== undefined ? state.course.theme.surroundY : -6) - 2;
        if (fl.y < floorY) fl.y = floorY;
        if (fl.y > 180) fl.y = 180;
    }

    function stepFlight(dt) {
        if (R.cam.mode !== 'flight') return;
        var fwd = (flightKeys.KeyW || flightKeys.ArrowUp || flightPad.fwd ? 1 : 0) -
                  (flightKeys.KeyS || flightKeys.ArrowDown || flightPad.back ? 1 : 0);
        var right = (flightKeys.KeyD || flightKeys.ArrowRight ? 1 : 0) -
                    (flightKeys.KeyA || flightKeys.ArrowLeft ? 1 : 0);
        var up = (flightKeys.Space || flightKeys.KeyE || flightPad.up ? 1 : 0) -
                 (flightKeys.KeyC || flightKeys.KeyQ || flightKeys.ControlLeft || flightKeys.ControlRight || flightPad.down ? 1 : 0);
        if (!fwd && !right && !up) return;
        var boost = (flightKeys.ShiftLeft || flightKeys.ShiftRight) ? 2.6 : 1;
        var step = 14 * boost * dt;
        moveFlight(fwd * step, right * step, up * step);
    }

    function onFlightKeyUp(e) {
        if (flightKeys[e.code]) flightKeys[e.code] = false;
    }

    function onKey(e) {
        if (!state || $('tee-trip').open) return;
        var fine = e.shiftKey;
        var k = e.key;
        var focus = document.activeElement;
        if ((k === ' ' || k === 'Enter') && (focus === $('fps') || focus === $('shot-stats') || $('quality-pad').contains(focus) || $('stats-pad').contains(focus))) return;

        if (k === '`' || k === '~') { toggleFlight(); e.preventDefault(); return; }
        if (R.cam.mode === 'flight') {
            if (k === 'Escape' || k === 'v' || k === 'V') { toggleFlight(false); e.preventDefault(); return; }
            if (FLIGHT_CODES[e.code]) { flightKeys[e.code] = true; e.preventDefault(); return; }
        }

        /* Before anything that reads a plain key, because what the shifted
           digit row *says* it is varies by layout and some of what it says
           is already spoken for down there — a Swedish shift-0 is '=' and a
           shift-7 is '/', and one of those is a key this handler uses. */
        if (ladderKey(e)) { e.preventDefault(); return; }

        if (k === 'l' || k === 'L') { toggleLock(); return; }
        if (k === ',' || k === '<') { nudgeView(-VIEW_STEP); return; }
        if (k === '.' || k === '>') { nudgeView(VIEW_STEP); return; }
        if (k === '0') { straightenView(); return; }
        if (k === 'm' || k === 'M') { toggleMute(); return; }
        if (k === 'j' || k === 'J') { toggleMusic(); return; }
        if (k === 'o' || k === 'O') { toggleWater(); return; }
        if (k === 'p' || k === 'P') { toggleFps(); return; }
        if (k === 'q' || k === 'Q') { toggleQualityPad(); return; }
        if (k === 't' || k === 'T') { newRound('range'); return; }
        if (k === 'r' || k === 'R') { restartHole(); return; }
        if (k === 'v' || k === 'V') { cycleSeat(); return; }
        if (k === 'f' || k === 'F') { toggleFullscreen(); return; }
        if (k === 'w' || k === 'W') { cycleWeather(); return; }
        if (k === 'n' || k === 'N') { toggleMap(); return; }
        if (k === 'g' || k === 'G') { toggleGreenGrid(); return; }
        if (k === '?' || k === 'h' || k === 'H') { openHowTo(); return; }
        if (k === 'b' || k === 'B') { openShop(); return; }
        if (k === 'Escape') {
            if (auto) { stopAuto('Your club again'); return; }
            if (sim) { stopSim('Your club again'); return; }
            if (mapUp()) { toggleMap(false); return; }
            if (G3.bag && G3.bag.isInspecting && G3.bag.isInspecting()) { G3.bag.stopInspect(); return; }
            if (G3.bag && G3.bag.isExpanded()) { G3.bag.setExpanded(false); syncPicker(); return; }
            toggleStylePad(false);
            toggleQualityPad(false);
            closeHowTo();
            closeAbout();
            closeResetConfirm();
            closeDaily();
            closeGolferPick();
            if (shopLook) closeShopInspect(); else closeShop();
            closeAchievements();
            closeHandicap();
            closeDev();
            closeTopMenu();
            hideHoleCard();
            return;
        }
        if (k === 'i' || k === 'I') {
            // Inspect: opens the bag first if it is shut.
            if (G3.bag && G3.bag.isInspecting()) { G3.bag.stopInspect(); return; }
            if (!state || state.phase !== 'aim') return;
            if (G3.bag && !G3.bag.isExpanded()) { G3.bag.setExpanded(true); syncPicker(); }
            inspectClub(state.club.id);
            return;
        }
        if (G3.bag && G3.bag.isInspecting && G3.bag.isInspecting()) {
            // Anything else mid-show finishes it first.
            if (k === 'Enter' || k === ' ') { G3.bag.stopInspect(); e.preventDefault(); return; }
        }
        if (G3.bag && G3.bag.isExpanded()) {
            if (k === 'ArrowLeft' || k === 'ArrowUp') {
                cycleClub(-1);
                if (G3.bag) G3.bag.setHover(state.club.id);
                syncPicker();
                focusPickerClub(state.club.id);
                e.preventDefault();
                return;
            }
            if (k === 'ArrowRight' || k === 'ArrowDown') {
                cycleClub(1);
                if (G3.bag) G3.bag.setHover(state.club.id);
                syncPicker();
                focusPickerClub(state.club.id);
                e.preventDefault();
                return;
            }
            if (k === 'Home') {
                var bFirst = bag();
                if (bFirst.length) {
                    pickClub(bFirst[0]);
                    if (G3.bag) G3.bag.setHover(bFirst[0].id);
                    syncPicker();
                    focusPickerClub(bFirst[0].id);
                }
                e.preventDefault();
                return;
            }
            if (k === 'End') {
                var bLast = bag();
                if (bLast.length) {
                    pickClub(bLast[bLast.length - 1]);
                    if (G3.bag) G3.bag.setHover(bLast[bLast.length - 1].id);
                    syncPicker();
                    focusPickerClub(bLast[bLast.length - 1].id);
                }
                e.preventDefault();
                return;
            }
            if (k === 'Enter' || k === ' ') {
                if (G3.bag.state.hover) {
                    pickClub(clubById(G3.bag.state.hover));
                }
                G3.bag.setExpanded(false);
                syncPicker();
                e.preventDefault();
                return;
            }
        }
        if (k >= '1' && k <= '9') {
            var byKey = bag().filter(function (c) { return c.key === k; })[0];
            if (byKey) { pickClub(byKey); if (G3.bag) G3.bag.setExpanded(false); syncPicker(); return; }
        }
        if (k === 'c' || k === 'C') {
            // C cycles; with the bag open it walks the row instead of shutting
            // it, which is how you compare two clubs without the mouse.
            cycleClub(1);
            if (G3.bag && G3.bag.isExpanded()) {
                G3.bag.setHover(state.club.id);
                focusPickerClub(state.club.id);
            }
            syncPicker();
            return;
        }
        if (k === 'b' || k === 'B') {
            if (G3.bag) {
                G3.bag.toggle();
                syncPicker();
                if (G3.bag.isExpanded()) focusPickerClub(state.club.id);
            }
            return;
        }
        if (state.phase === 'holed' && (k === 'Enter' || k === ' ')) {
            // Enter on "Watch again" is a press of that button, not a skip.
            if (e.target === $('banner-replay')) return;
            e.preventDefault(); nextHole(); return;
        }
        if (pen && pen.stage === 'choose') {
            // The slider with focus moves itself on these, and says so (input).
            if (e.target === $('pen-slider') && /^(Arrow|Home$|End$|Page)/.test(k)) return;
            if (k === 'd' || k === 'D') { e.preventDefault(); penaltyPick('drop'); }
            else if (k === 'r' || k === 'R') { e.preventDefault(); penaltyPick('again'); }
            else if (k === 'Enter' || k === ' ') { e.preventDefault(); penaltyPick(pen.def); }
            else if (k === 'ArrowRight' || k === 'ArrowUp') { e.preventDefault(); penSlide(pen.pick + 1); }
            else if (k === 'ArrowLeft' || k === 'ArrowDown') { e.preventDefault(); penSlide(pen.pick - 1); }
            return;
        }
        if (state.phase !== 'aim') return;

        if (k === 'ArrowLeft') { nudgeAim(fine ? 0.008 : 0.035); e.preventDefault(); }
        else if (k === 'ArrowRight') { nudgeAim(fine ? -0.008 : -0.035); e.preventDefault(); }
        else if (k === 'ArrowUp') { nudgePower(fine ? 0.15 : 0.55); e.preventDefault(); }
        else if (k === 'ArrowDown') { nudgePower(fine ? -0.15 : -0.55); e.preventDefault(); }
        /* The two ends of the ladder, and the same pair the meter answers to
           when it has focus: nothing loaded, and a full swing. Shift takes
           End the rest of the way into the overdraw, which is the one place
           in here that asks for the modifier rather than offering it. */
        else if (k === 'Home') { setPower(0); e.preventDefault(); }
        else if (k === 'End') { setPower(fine ? maxPower() : state.club.power); e.preventDefault(); }
        else if (k === ' ') { shoot(); e.preventDefault(); }
    }

    /* Two buttons joined into one switch, Camera | Map, and the lit half is
       where you are (the owner, 2026-12-22: "make the map button more clear
       (switch between a real camera view and a map please would be cool)").
       Mini golf's side-on seat is the camera half pressed again, and the word
       on it says so. V goes round all of them.

       The seat and the dial above the power meter are two different questions
       — which one you are sitting in, and how far round from it you have
       walked — so they have a sync each: this one and `syncView`. */
    function cycleSeat() {
        if (R.cam.mode === 'flight') { leaveFlight(); R.setSeat('follow'); }
        else if (mapUp()) { toggleMap(false); return; }
        else if (R.cam.mode === 'side' || G3.longHole(state.world.hole)) { toggleMap(true); return; }
        else R.cycleView();
        syncSeat();
    }

    function pressCamera() {
        if (!state || !state.world) return;
        if (mapUp()) toggleMap(false);
        else if (R.cam.mode === 'flight') cycleSeat();
        else if (!G3.longHole(state.world.hole)) {
            R.setSeat(R.cam.mode === 'side' ? 'follow' : 'side');
            syncSeat();
        }
    }

    function leaveFlight() {
        if (R.cam.mode !== 'flight') return;
        flightKeys = {};
        flightPad.fwd = flightPad.back = flightPad.up = flightPad.down = false;
        R.exitFlight();
        syncFlight();
    }

    function syncSeat() {
        var mode = R.cam.mode, map = mode === 'over';
        syncZoom();
        $('view-word').textContent = map ? 'Camera' : R.viewLabel(mode);
        $('btn-view').classList.toggle('on', !map);
        $('btn-view').setAttribute('aria-pressed', map ? 'false' : 'true');
        ['btn-map', 'btn-map-quick'].forEach(function (id) {
            $(id).classList.toggle('on', map);
            $(id).setAttribute('aria-pressed', map ? 'true' : 'false');
        });
        $('stage').classList.toggle('map-up', map);
        // The swing pad comes and goes with the map.
        if (state && styleKey() !== styleSaid) syncStyle();
    }

    /* Fullscreen is taken on the viewport rather than the stage: the topbar,
       the overlay and the modals live inside it, so every control comes along
       and there is no mode where the course is on screen but Overview,
       Courses or the scorecard are not. Vendor-prefixed for the Safaris that
       still need it. */
    function fullscreenElement() {
        return document.fullscreenElement || document.webkitFullscreenElement || null;
    }

    /* Whether the browser will really do it. An iPhone's Safari carries the
       method and then refuses it for anything that is not a video — it says
       so in `fullscreenEnabled`, which is the question to ask rather than
       whether the function exists. */
    function nativeFs() {
        var el = $('viewport');
        if (!(el.requestFullscreen || el.webkitRequestFullscreen)) return false;
        var en = document.fullscreenEnabled;
        if (en === undefined) en = document.webkitFullscreenEnabled;
        return en !== false;
    }

    // Opened from the Home Screen: there are no browser bars to take back.
    function standalone() {
        if (navigator.standalone === true) return true;
        return !!(window.matchMedia &&
            (window.matchMedia('(display-mode: standalone)').matches ||
             window.matchMedia('(display-mode: fullscreen)').matches));
    }

    function canFull() { return !standalone(); }
    function isFull() { return !!fullscreenElement() || pageFull; }

    /* ── the page standing in for fullscreen ─────────────────────────────

       Where the real thing is not on offer — an iPhone — ⛶ still does what it
       says as far as a page can: the course is pinned over everything else at
       the height Safari is showing, the scoreboard folds into the overlay, and
       the page behind it stops scrolling. It is said once that Add to Home
       Screen is how to lose Safari's own bars as well, because that is the one
       thing a page cannot do for itself. */
    var pageFull = false;

    function syncPageH() {
        if (!pageFull) return;
        var vv = window.visualViewport;
        var h = vv ? vv.height : window.innerHeight;
        document.documentElement.style.setProperty('--page-h', Math.round(h) + 'px');
    }

    function onPageResize() {
        if (!pageFull) return;
        syncPageH();
        R.resize();
        measurePickerBand();
    }

    function setPageFull(on) {
        if (pageFull === on) return;
        pageFull = on;
        document.documentElement.classList.toggle('page-full', on);
        $('viewport').classList.toggle('page-full', on);
        if (on) {
            window.scrollTo(0, 0);
            syncPageH();
            if (!fsSeen()) {
                var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
                    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
                toast(ios
                    ? 'Safari keeps its own bars. For true fullscreen: Share → Add to Home Screen'
                    : 'This browser keeps its own bars. Add to Home Screen to lose them too', '', 6000);
            }
        } else {
            document.documentElement.style.removeProperty('--page-h');
        }
        onFullscreenChange();
    }

    function toggleFullscreen() {
        if (pageFull) { setPageFull(false); return; }
        var el = $('viewport');
        if (fullscreenElement()) {
            (document.exitFullscreen || document.webkitExitFullscreen).call(document);
            return;
        }
        if (!nativeFs()) { setPageFull(true); return; }
        // Refused after all (a frame without permission, a browser that
        // overstated itself): the page version is still better than nothing.
        try {
            var p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
            if (p && p.catch) p.catch(function () { setPageFull(true); });
        } catch (e) { setPageFull(true); }
    }

    /* ── starting fullscreen ──────────────────────────────────────────

       A browser goes fullscreen only off a press, so the game cannot open in
       it — but the first thing anybody does is press Start, or pick a course,
       and on a desktop that press takes the page fullscreen with it. The
       picker's switch is where that is said and where it is turned off, and
       the answer is remembered. Phones are left out: there the browser's own
       bars come and go with the scroll anyway, and a fullscreen nobody asked
       for is a page they cannot find the way out of. */
    function fsAutoAvailable() {
        if (!nativeFs()) return false;
        return !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
    }

    function fsAutoWanted() {
        if (!fsAutoAvailable()) return false;
        try { return localStorage.getItem(C.FS_AUTO_KEY) !== '0'; } catch (e) { return true; }
    }

    // Quietly: a press that was not allowed to (a wheel, an Escape) is
    // refused by the browser, and that refusal is nobody's error.
    function enterFullscreen() {
        if (isFull()) return;
        var el = $('viewport');
        var go = el.requestFullscreen || el.webkitRequestFullscreen;
        if (!go) return;
        try {
            var p = go.call(el);
            if (p && p.catch) p.catch(function () { /* refused */ });
        } catch (e) { /* refused */ }
    }

    // Called from inside the press that starts a round, never from a timer.
    function maybeAutoFullscreen() {
        if (fsAutoWanted()) enterFullscreen();
    }

    function syncFsSwitch() {
        var el = $('menu-fs');
        if (!el) return;
        el.hidden = !fsAutoAvailable();
        if (el.hidden) return;
        var on = fsAutoWanted();
        var full = !!fullscreenElement();
        el.setAttribute('aria-checked', on ? 'true' : 'false');
        el.classList.toggle('beckoning', on && !full);
        var tip = !on
            ? 'Fullscreen off — the course stays inside the page'
            : full ? 'You are fullscreen · Esc steps back out'
                   : 'Play fullscreen — pick a course and it fills your screen';
        el.title = tip;
        var sub = $('menu-fs-sub');
        if (sub) sub.textContent = tip;
    }

    /* Switching it on is itself a press, so it goes fullscreen there and then
       rather than promising to later; switching it off leaves. */
    function toggleFsAuto() {
        var on = !fsAutoWanted();
        try { localStorage.setItem(C.FS_AUTO_KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
        if (on) enterFullscreen();
        else if (fullscreenElement()) toggleFullscreen();
        syncFsSwitch();
    }

    function onFullscreenChange() {
        var on = isFull();
        syncFsSwitch();
        $('btn-full').classList.toggle('on', on);
        document.body.classList.toggle('is-full', on);
        syncCompact();
        if (on) { dismissFsPrompt(false); markFsSeen(); }
        // The canvas has a new size the moment the browser swaps modes, and
        // again when it swaps back.
        setTimeout(function () { R.resize(); measurePickerBand(); }, 60);
    }

    /* The chip in the topbar does the same job, but it is one small icon among
       six others and easy to never notice. This is the same offer said once,
       plainly, right where a round starts — and it remembers being waved off,
       so it is not something to dismiss twice. */
    var fsPromptTimer = 0;

    /* The ⛶ chip is the standing half of the same offer. It wears a ring until
       the player has been fullscreen once — the banner says it in words and
       then goes, and this is what is left pointing at the control afterwards.
       Dismissing the banner does not stop it: waving away a sentence is not the
       same as knowing where the button is. */
    function fsSeen() {
        try { return localStorage.getItem(C.FS_SEEN_KEY) === '1'; } catch (e) { return false; }
    }
    function markFsSeen() {
        try { localStorage.setItem(C.FS_SEEN_KEY, '1'); } catch (e) { /* ignore */ }
        syncFsReminder();
    }
    function syncFsReminder() {
        var el = $('btn-full');
        el.style.display = canFull() ? '' : 'none';
        el.classList.toggle('reminding', canFull() && !fsSeen() && !isFull());
    }

    function fsPromptDismissed() {
        try { return localStorage.getItem(C.FS_PROMPT_KEY) === '1'; } catch (e) { return false; }
    }
    function dismissFsPrompt(remember) {
        clearTimeout(fsPromptTimer);
        $('fs-prompt').classList.remove('show');
        document.body.classList.remove('fs-offering');
        if (remember) { try { localStorage.setItem(C.FS_PROMPT_KEY, '1'); } catch (e) { /* ignore */ } }
    }
    /* Said once, after the hole has introduced itself, and then gone by itself:
       an offer that has to be dismissed to stop being in the way is a second
       thing to do before playing, and two things arriving at once on the same
       corner of a phone is neither of them being read. */
    function maybeShowFsPrompt() {
        // Not over the demo: the offer is for somebody about to play.
        if (demo) return;
        if (fsPromptDismissed() || isFull()) return;
        if (!canFull()) return;
        clearTimeout(fsPromptTimer);
        fsPromptTimer = setTimeout(function () {
            if (fsPromptDismissed() || isFull()) return;
            $('fs-prompt').classList.add('show');
            document.body.classList.add('fs-offering');
            fsPromptTimer = setTimeout(function () {
                $('fs-prompt').classList.remove('show');
                document.body.classList.remove('fs-offering');
            }, 9000);
        }, 5200);
    }

    /* ── a newer version ────────────────────────────────────────────────────

       update.js finds one; this offers it. On the course it is a small plate
       for UPDATE_SHOWS seconds while the ball waits, and never while it rolls
       or a swing is in hand: once when the news arrives and again on each new
       hole. In the menu it is a row that stays. Pressing it keeps the card:
       the round is dealt again from the hole it was on, that hole from its
       tee. A round whose holes are not the same next time (a showcase, a
       challenge) cannot be, so on those the plate waits for
       the menu unless nothing has been played yet. */
    var UPDATE_SHOWS = 12;
    var updateLeft = 0, updateHole = '', updateLater = false;
    function keepable() {
        var c = state && state.course;
        return !!(c && state.world && !demo && state.phase !== 'finished' &&
            (!c.isShowcase || c.set) && !c.isChallenge && !c.isForge && !c.isRange &&
            G3.courseById(c.id) === c && (!c.isPortals || c.single || c.set || c.isEndless || c.id === 'portals'));
    }
    function roundToKeep() {
        if (!keepable()) return null;
        var r = {
            course: state.course.id, hole: state.holeIndex, turn: state.turn,
            scores: state.players.map(function (p) { return p.scores; }),
            quest: state.quest, devSwing: !!state.devSwing, auto: autoUsed
        };
        // A tour is dealt, so it goes by the worlds it was dealt.
        if (state.course.id === 'portals') r.worlds = state.course.worlds;
        // An endless one by its seed and the worlds its holes were made for; what is spent on this hole is spent.
        if (state.course.isEndless) {
            r.endless = { seed: state.course.seed, made: state.course.made };
            r.riding = state.riding;
            r.wasBest = state.wasBest;
            r.spent = state.phase === 'holed' ? 0 : state.strokes;
        }
        return state.phase === 'holed' ? G3.update.onward(r, state.course.holes.length) : r;
    }
    /* The course a stored round is on, or null when this build cannot deal it.
       Looking does not put a stored tour in play; keptCourse(r, true) does. */
    function keptCourse(r, play) {
        if (!r) return null;
        var c = r.endless ? keptEndless(r) : r.worlds ? G3.portals.leg(r.worlds) : G3.courseById(r.course);
        if (c.id !== r.course || (r.worlds && c.worlds.join() !== r.worlds.join()) || !G3.update.fits(r, G3.holeCount(c))) return null;
        if (play && r.worlds) G3.JOURNEY = c;
        if (play && r.endless) G3.ENDLESS = c;
        return c;
    }
    // Its holes are laid again, once however often the menu asks.
    var laid = { key: '', course: null };
    function keptEndless(r) {
        var key = r.endless.seed + ':' + r.endless.made.join();
        if (laid.key !== key) {
            laid = { key: key, course: G3.endless.course(r.endless.seed, null, endlessStats().worlds, r.endless.made) };
            laid.course.ensure(Math.max(0, r.hole));
        }
        return laid.course;
    }
    /* Saved after every hole: a phone closes a page it needs the memory of,
       and does not say so first. One round is held, and another replaces it
       only once a hole of that one is scored. A caddie's round never does. */
    function holdRound() {
        // The Round of the Day has a place of its own, and one card a day.
        if (state.course.isDaily) {
            if (!autoUsed && !state.practice && !state.devSwing) {
                G3.daily.store(G3.daily.record(G3.daily.load(), state.course.day, state.course.refs, state.scores));
            }
            return;
        }
        var r = autoUsed || state.course.holes.length < 2 ? null : roundToKeep();
        if (!r) return;
        state.held = true;
        G3.update.hold(r);
    }
    // The held round, when it is not the one behind the menu.
    function heldRound() {
        if (state && state.held && !demo && state.phase !== 'finished') return null;
        var r = G3.update.held();
        return keptCourse(r) ? r : null;
    }
    function drawHeld() {
        var r = heldRound(), c = r && keptCourse(r);
        $('menu-held').hidden = !r;
        if (!r) return;
        /* A real course is not laid out until it is fetched, and neither is a
           mix with a real hole in it (Surf to Space), so only one at hand can say its score. */
        var t = r.scores.length === 1 && (!(c.real || c.isMix) || G3.courseBuilt(c)) ? S.totals(r.scores[0], c.holes) : null;
        $('menu-held-name').textContent = c.name;
        if (r.endless) {
            $('menu-held-at').textContent = 'Hole ' + (r.hole + 1) + (r.riding || r.scores.length > 1 ? ''
                : ' · ' + G3.endless.purse(r.scores[0], c.holes, r.spent) + ' strokes left');
            return;
        }
        $('menu-held-at').textContent = (r.done ? 'Last hole played' : 'Hole ' + (r.hole + 1) + ' of ' + G3.holeCount(c)) +
            (t && t.played ? ' · ' + vsPar(t.strokes, t.par) : '') + (r.scores.length > 1 ? ' · ' + r.scores.length + ' players' : '');
    }
    /* ── Round of the Day (daily.js) ── */
    // The record of a finished day: the one on screen, or today's.
    function dailyDone() {
        var day = state && state.course && state.course.isDaily ? state.course.day : G3.daily.dayOf(), r = G3.daily.of(day);
        return r && r.done ? r : null;
    }
    function dailyRun(r) {
        var n = G3.daily.streak(r, r.day);
        return G3.daily.dateText(r.day) + (n > 1 ? ' · ' + n + ' days in a row' : '');
    }
    function dailyTotals(r) { return S.totals(r.scores, G3.daily.course(r.day).holes); }
    function drawDaily() {
        var day = G3.daily.dayOf(), r = G3.daily.of(day), run = G3.daily.streak(G3.daily.load(), day);
        $('menu-daily-got').hidden = !(r && r.done);
        if (r && r.done) $('menu-daily-got').textContent = S.formatVsPar(dailyTotals(r).vsPar);
        $('menu-daily-sub').textContent = r && r.done ? 'Done today. See your card or send it'
            : r ? 'Go on at hole ' + (G3.daily.next(r) + 1) + ' of ' + r.refs.length
            : 'Six holes, the same for everybody. One try' + (run > 1 ? ' · ' + run + ' days in a row' : '');
    }
    function takeDaily() {
        if (menuTaking) return;
        var r = G3.daily.of(G3.daily.dayOf());
        if (r && r.done) { openDaily(r); return; }
        pendingQuest = null;
        takeCourse(G3.daily.ID);
    }
    var dailyShown = null;
    function openDaily(r) {
        if (!r) return;
        dailyShown = r;
        $('daily-sub').textContent = dailyRun(r);
        $('daily-pic').setAttribute('aria-label', G3.daily.dateText(r.day) + ', ' + S.formatVsPar(dailyTotals(r).vsPar));
        drawDailyPic($('daily-pic'), r);
        $('daily').className = 'modal show';
    }
    function closeDaily() { $('daily').className = 'modal'; }
    // The card as a picture, in the game's own plate, chalk and brass.
    function drawDailyPic(cv, r) {
        var c = cv.getContext('2d'), holes = G3.daily.course(r.day).holes, t = S.totals(r.scores, holes), W = cv.width, L = 90;
        var css = getComputedStyle(document.documentElement);
        function ink(name) { return css.getPropertyValue(name).trim(); }
        function put(s, x, y, size, col, align, weight, max) {
            c.font = (weight || 600) + ' ' + size + "px 'Barlow Semi Condensed', sans-serif";
            c.fillStyle = col;
            c.textAlign = align || 'left';
            c.fillText(s, x, y, max);
        }
        c.fillStyle = ink('--bg-2');
        c.fillRect(0, 0, W, W);
        c.strokeStyle = ink('--gold');
        c.lineWidth = 6;
        c.strokeRect(33, 33, W - 66, W - 66);
        put('Rift Golf', L, 140, 60, ink('--gold'), 'left', 700);
        put('Round of the Day', L, 200, 44, ink('--ink'));
        put(G3.daily.dateText(r.day), L, 252, 38, ink('--ink-dim'), 'left', 400);
        put(S.formatVsPar(t.vsPar), W - L, 205, 150, ink('--ink'), 'right', 700);
        put(t.strokes + ' strokes, par ' + t.par, W - L, 252, 34, ink('--ink-dim'), 'right', 400);
        holes.forEach(function (h, i) {
            var y = 300 + i * 116, sc = r.scores[i], d = sc - h.par, col = ink(d < 0 ? '--under' : d > 0 ? '--over' : '--ink');
            c.fillStyle = 'rgba(222, 211, 176, 0.14)';
            c.fillRect(L, y, W - 2 * L, 2);
            put(String(i + 1), L, y + 76, 44, ink('--ink-dim'), 'left', 400);
            put(h.name, L + 60, y + 76, 46, ink('--ink'), 'left', 600, 540);
            put('Par ' + h.par, W - L - 130, y + 74, 34, ink('--ink-dim'), 'right', 400);
            put(String(sc), W - L - 45, y + 80, 58, col, 'center', 700);
            // The scorecard's own marks: a ring under par, a box over it.
            c.strokeStyle = col;
            c.lineWidth = 4;
            c.beginPath();
            if (d < 0) c.arc(W - L - 45, y + 60, 40, 0, Math.PI * 2); else if (d > 0) c.rect(W - L - 82, y + 23, 74, 74);
            c.stroke();
        });
    }
    // The picture and a line with the link; where a phone will not take a picture, the line.
    function sendDaily() {
        var r = dailyShown;
        if (!r) return;
        var url = shareUrl(G3.daily.ID);
        var say = G3.daily.text(r, G3.daily.course(r.day).holes, url);
        function copy() {
            if (!navigator.clipboard || !navigator.clipboard.writeText) { toast(say, '', 8000); return; }
            navigator.clipboard.writeText(say).then(function () { toast('Result copied. Paste it to a friend.'); }, function () { toast(say, '', 8000); });
        }
        if (!navigator.share) { copy(); return; }
        // Made on the spot, not in toBlob's callback: a phone only shares straight from a press.
        var data = { text: say };
        try {
            var bin = atob($('daily-pic').toDataURL('image/png').split(',')[1]), bytes = new Uint8Array(bin.length);
            for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            var file = new File([bytes], 'rift-golf-' + r.day + '.png', { type: 'image/png' });
            if (navigator.canShare && navigator.canShare({ files: [file], text: say })) data.files = [file];
        } catch (e) { /* the words alone */ }
        navigator.share(data).catch(function (err) { if (!err || err.name !== 'AbortError') copy(); });
    }
    function takeHeld() {
        var r = heldRound();
        if (!r || menuTaking) return;
        keptCourse(r, true);
        pendingQuest = null;
        pendingKept = r;
        takeCourse(r.course, r.hole);
    }
    function takeUpdate() { if (G3.update.found) G3.update.go(roundToKeep()); }
    // Every second once there is something to offer.
    function syncUpdate() {
        var on = !!(G3.update && G3.update.found);
        $('menu-update').hidden = !on;
        if (!on) return;
        $('menu-update-text').textContent = 'A new version is out (v' + G3.update.found + ')';
        var waiting = state && state.world && state.phase === 'aim' && !demo && !auto && !state.drag &&
            !(state.aim && state.aim.power > 0) && !R.flying() && !shown('menu') && (keepable() || !anyPlayed());
        var hole = state && state.course ? state.course.id + ':' + state.holeIndex : '';
        if (waiting && hole !== updateHole) { updateHole = hole; updateLeft = UPDATE_SHOWS; }
        var show = !!waiting && !updateLater && updateLeft > 0;
        if (show) updateLeft--;
        $('update-note').classList.toggle('show', show);
    }
    function startUpdateWatch() {
        if (!G3.update) return;
        $('update-go').addEventListener('click', takeUpdate);
        $('menu-update').addEventListener('click', takeUpdate);
        $('update-later').addEventListener('click', function () { updateLater = true; syncUpdate(); });
        // A swing begun takes the plate away at once, not at the next second.
        window.addEventListener('pointerdown', function (e) {
            if (!$('update-note').contains(e.target)) $('update-note').classList.remove('show');
        }, true);
        var ticking = 0;
        G3.update.watch(function () {
            syncUpdate();
            if (!ticking) ticking = setInterval(syncUpdate, 1000);
        });
    }
    // The boot after an update: the course and hole to open on, and the card for newRound to deal.
    function takeKept(q) {
        var k = G3.update && G3.update.take(), r = k && k.round;
        if (!k) return null;
        if (keptCourse(r, true)) {
            q.course = r.course;
            q.hole = r.hole + 1;
            pendingKept = r;
            if (r.auto) autoUsed = true;
        }
        return k;
    }

    /* Only ever opened by asking — the ? chip, H, or the link under the
       course. It used to open by itself on a first visit, between Start and
       the course list, and that was a wall of text standing in the doorway
       of a game whose controls are on screen and say what they do. */
    function openHowTo() {
        // The shots are written for a right-hander; a lefty's are the mirror.
        var box = $('howto');
        box.querySelectorAll('[data-sides]').forEach(function (el) {
            if (!el.dataset.sides) el.dataset.sides = el.textContent;
            el.textContent = sides(el.dataset.sides);
        });
        box.classList.toggle('lefty', lefty());
        box.classList.add('modal', 'show');
    }

    function closeHowTo() {
        $('howto').className = 'modal';
        maybeFly();
    }

    function openAbout() {
        if (!$('about')) return;
        syncDevUI();
        $('about').className = 'modal show';
    }

    function closeAbout() {
        if (!$('about')) return;
        $('about').className = 'modal';
        maybeFly();
    }

    function setDev(on, quiet) {
        dev = !!on;
        try { localStorage.setItem(C.DEV_KEY, dev ? '1' : '0'); } catch (e) { /* ignore */ }
        syncStyle();
        syncDevUI();
        if ($('ball-shop') && $('ball-shop').classList.contains('show')) drawShop();
        if (!quiet) {
            toast(dev
                ? 'Dev mode enabled \u2014 free Pro Shop unlocks active'
                : 'Dev mode disabled');
        }
    }

    function syncDevUI() {
        if ($('about-ver')) $('about-ver').textContent = 'v' + (G3.VERSION || '1.0');
        if ($('about-dev-pill')) $('about-dev-pill').hidden = !dev;
        if ($('about-dev-box')) $('about-dev-box').hidden = !dev;
        if ($('btn-about')) $('btn-about').classList.toggle('on', dev);
        // Not lit when on: it is a quiet row now, not a gold plate.
        if (!dev) closeDev();
        syncForgeChip();
    }

    /* ── the forge (dev mode): new maps to play through and rate ───────

       forge.js has the batch and keeps the verdicts; this is the panel that
       lists them, the form after each, and the hook in nextHole that puts
       the form up before a forge hole is left. The owner plays them on a
       phone in order, rates each, and copies the lot out to paste to
       Claude, who forges the next batch from it. */
    var FF = null;          // the form's answers while it is open
    var ffThen = null;      // what Save does after saving (go on to the next hole)
    var ffSkipped = {};     // maps put off with Later this visit (ffLater)
    function forgeOn() { return !!(dev && G3.forge && G3.forge.maps().length); }
    function forgeHere() {
        var c = state && state.course, h = c && c.holes[state.holeIndex];
        return h && h.forge && G3.forge ? G3.forge.byId(h.forge) : null;
    }
    /* What the form would rate here: the forge map, or (dev mode) any
       released hole of a tour or a course — not Endless's, which are made up
       as they are played, nor the range. */
    function rateTarget() {
        if (!state || !state.course || !G3.forge) return null;
        var w = forgeHere(), c = state.course, h = c.holes[state.holeIndex];
        if (w) return { key: G3.forge.keyOf(w.id), forge: w, label: w.id + ': ' + w.title, par: w.map.par };
        if (!dev || !h || c.isEndless || c.isRange || c.isChallenge) return null;
        var ref = holeRef(state.holeIndex);
        if (!ref || !ref.id) return null;
        var home = G3.courseById(ref.id);
        return { key: G3.forge.releasedKey(ref), label: h.name || ('Hole ' + (ref.index + 1)), par: h.par,
            where: h.inWorld || (home && home.name) || ref.id };
    }
    /* The key a hole's notes and play stats live under (forge.js), or null
       for a hole that is not a map anyone comes back to: Endless, the range,
       a dealt Challenge, an editor draft. */
    function playKeyHere() {
        if (!state || !state.course || !G3.forge) return null;
        var w = forgeHere();
        if (w) return G3.forge.keyOf(w.id);
        var c = state.course;
        if (c.isEndless || c.isRange || c.isChallenge) return null;
        var ref = holeRef(state.holeIndex), home = ref && ref.id ? G3.courseById(ref.id) : null;
        if (!home || home.playtest || home.isChallenge || home.isShowcase || home.isRange || home.isEndless) return null;
        return G3.forge.releasedKey(ref);
    }
    // Play stats for the dev panel: every solo hole a person finished, rated or not.
    function logPlayHere(hole, pickedUp) {
        if (demo || autoUsed || multi() || !G3.forge) return;
        var key = playKeyHere();
        if (key) G3.forge.logPlay(key, state.strokes, hole.par, !!pickedUp);
    }
    // A map of the catalogue as the form's target, played or not.
    function targetOf(e) {
        if (e.forge) return { key: e.key, forge: e.forge, label: e.forge.id + ': ' + e.label, par: e.par };
        return { key: e.key, label: e.label, par: e.par, where: e.kind === 'tour' ? e.where : e.group };
    }
    // The ☰ entry: "Dev mode" while off (a tap turns it on), "Dev" and what is waiting while on.
    function syncForgeChip() {
        if (!$('btn-dev')) return;
        $('dev-label').textContent = dev ? 'Dev menu' : 'Dev mode';
        var sub = dev ? 'v' + (G3.VERSION || '?') : '';
        if (dev && G3.forge) {
            var F = G3.forge, all = F.notes(), L = F.maps();
            var done = L.filter(function (w) { return F.noteFor(w.id, all); }).length, u = F.unsent(all).length;
            sub += (L.length ? ' \u00B7 batch ' + G3.forge.DATA.batch + ' ' + done + '/' + L.length : '') + (u ? ' \u00B7 ' + u + ' to send' : '');
            var tr = F.toReview(all).length;
            if (tr) sub += ' \u00B7 ' + tr + ' to review';
        }
        $('dev-sub').textContent = sub;
        $('dev-sub').hidden = !sub;
        // Always in ☰ → Extras (the owner could not find it in ☰ → bottom); five taps on About's version still work too.
    }
    function playForge(i) {
        closeDev();
        G3.FORGE_COURSE = null;
        maybeAutoFullscreen();
        newRound('forge', i);
    }
    /* Copy the feedback — the new notes, or with `all` every one — and mark
       what went as sent (the owner: "automatic when you copy it"). The text
       is also shown in `ta`, so a phone that refuses the clipboard can still
       select it by hand; it is marked sent either way, since it is there. */
    function copyForge(all, ta) {
        var out = G3.forge.exportFor({ all: !!all, save: state && state.save });
        ta = ta || $('maps-export');
        var n = out.keys.length, said = (n === 1 ? 'One note' : n + ' notes') + ' copied and marked sent \u2014 paste it to Claude';
        // Nothing to say: leave the clipboard and the last copy's text alone.
        if (!n) { toast(all ? 'No ratings yet' : 'Nothing new to send'); return; }
        ta.value = out.text; ta.hidden = false;
        G3.forge.markSent(out.keys);
        syncForgeChip();
        if ($('dev-menu').classList.contains('show')) drawMaps();
        function fallback() { ta.focus(); ta.select(); try { document.execCommand('copy'); toast(said); } catch (e) { toast('Select the text and copy it'); } }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(out.text).then(function () { toast(said); }, fallback);
        } else fallback();
    }

    /* ── Played maps (dev mode): every map, compact, with how it went ──

       One line a map — name, where, par, plays, best, average and the
       verdict if there is one — and a tap opens it out: the plan, the last
       cards, the note, and Play and Rate. Rate works on any map from here,
       played or not; Copy takes the new notes and marks them sent. */
    var mapsFilter = null, mapsOpen = null, mapsPlans = {};
    function vsPar(s, par) {
        var d = s - par;
        return d === 0 ? 'E' : (d > 0 ? '+' : '') + d;
    }
    function verdictWord(v) { return v === 'keep' ? 'Keep' : v === 'fix' ? 'If fixed' : v === 'drop' ? 'Drop' : ''; }
    function ago(iso) {
        if (!iso) return '';
        var m = (Date.now() - Date.parse(iso)) / 60000;
        if (!(m >= 0)) return '';
        if (m < 1) return 'just now';
        if (m < 60) return Math.round(m) + ' min ago';
        if (m < 60 * 24) return Math.round(m / 60) + ' h ago';
        return Math.round(m / 1440) + ' d ago';
    }
    /* The Dev menu: the batch and the feedback, the maps list, the dev
       swing styles and the tools. `filter` picks the list to open on. */
    function openDev(filter) {
        if (!G3.forge) return;
        if (filter) { mapsFilter = filter; mapsOpen = null; }
        closeTopMenu();
        $('maps-export').hidden = true;
        $('dev-ver').textContent = 'v' + (G3.VERSION || '?') + (G3.forge.maps().length ? ' \u00B7 batch ' + G3.forge.DATA.batch : '');
        drawMaps();
        drawTester();
        syncDevSwing();
        syncSimSpeed();
        $('dev-menu').className = 'modal show';
    }
    function syncSimSpeed() {
        ['real', 'long', 'mini'].forEach(function (kind) {
            var input = $('sim-speed-' + kind), out = $('sim-speed-' + kind + '-v');
            if (!input) return;
            var v = simSpeedOf(kind);
            input.value = String(v);
            out.textContent = Math.round(v * 100) + '%' + (Math.abs(v - simSpeedDefault(kind)) < 1e-6 ? ' \u00B7 default' : '');
        });
    }
    function closeDev() { if ($('dev-menu')) $('dev-menu').className = 'modal'; }
    /* The map tester: one button per untested (quality-1) real course, the
       only way into one from the game (hiddenRaw keeps them off the picker). */
    function drawTester() {
        var host = $('dev-tester-list'), list = untestedCourses();
        if (!host) return;
        $('dev-tester').hidden = !list.length;
        host.innerHTML = '';
        list.forEach(function (c) {
            var b = document.createElement('button');
            b.type = 'button';
            b.textContent = c.name;
            b.addEventListener('click', function () {
                closeDev();
                maybeAutoFullscreen();
                newRound(c.id);
            });
            host.appendChild(b);
        });
    }
    function syncDevSwing() {
        var host = $('dev-styles'), wh = $('dev-where');
        if (!host.children.length) {
            STYLES.forEach(function (name) {
                var b = document.createElement('button');
                b.type = 'button'; b.dataset.v = name; b.textContent = STYLE_INFO[name].name;
                b.title = STYLE_INFO[name].says;
                b.addEventListener('click', function () { pickStyle(name); syncDevSwing(); });
                host.appendChild(b);
            });
            TUNE_ROWS.forEach(function (r) {
                if (r.key !== 'where') return;
                r.opts.forEach(function (o) {
                    var b = document.createElement('button');
                    b.type = 'button'; b.dataset.v = o[0]; b.textContent = o[1];
                    b.addEventListener('click', function () { setTune('where', o[0]); syncDevSwing(); });
                    wh.appendChild(b);
                });
            });
        }
        Array.prototype.forEach.call(host.children, function (b) {
            var on = b.dataset.v === styleWanted;
            b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        Array.prototype.forEach.call(wh.children, function (b) {
            var on = b.dataset.v === tune.where;
            b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
    }
    function drawMaps() {
        var F = G3.forge, save = state && state.save, all = F.notes(), host = $('maps-list');
        var here = playKeyHere(), log = F.playLog();
        var rows = F.catalogue().map(function (e) {
            // `was`: a score from before the hole was reworked (forge.js → REWORKED). It is kept, and does not count.
            var was = F.staleAt(e.key, all), rw = F.reworkOf(e.key);
            return { e: e, s: F.stats(e.key, save, log), n: was ? null : all[e.key] || null, was: was, rework: rw };
        });
        var played = rows.filter(function (r) { return r.s.plays > 0; });
        var batch = rows.filter(function (r) { return r.e.kind === 'forge'; });
        var counts = { batch: batch.length, played: played.length, rated: 0, unsent: 0, review: 0, all: rows.length };
        function toSend(r) { var n = r.n || r.was; return !!n && !n.sent; }
        function toReview(r) { return !!r.rework && !r.n; }
        // The latest rework first, a course's holes together in order.
        var review = rows.filter(toReview).map(function (r, i) { return { r: r, i: i }; }).sort(function (a, b) {
            return Date.parse(b.r.rework.at) - Date.parse(a.r.rework.at) || a.i - b.i;
        }).map(function (x) { return x.r; });
        counts.review = review.length;
        if (mapsFilter === null) mapsFilter = review.length ? 'review' : 'played';
        rows.forEach(function (r) { if (r.n) counts.rated++; if (toSend(r)) counts.unsent++; });
        var list = mapsFilter === 'played' ? played.slice().sort(function (a, b) {
            return (b.s.at || '').localeCompare(a.s.at || '') || b.s.plays - a.s.plays;
        }) : mapsFilter === 'batch' ? batch : mapsFilter === 'rated' ? rows.filter(function (r) { return r.n; })
            : mapsFilter === 'unsent' ? rows.filter(toSend) : mapsFilter === 'review' ? review : rows;
        Array.prototype.forEach.call($('maps-filter').children, function (b) {
            var on = b.dataset.f === mapsFilter;
            b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
            b.querySelector('i').textContent = counts[b.dataset.f];
            if (b.dataset.f === 'batch' || b.dataset.f === 'review') b.hidden = !counts[b.dataset.f] && !on;
        });
        var holes = 0, under = 0;
        played.forEach(function (r) { holes += r.s.plays; if (r.s.best !== null && r.s.best < r.e.par) under++; });
        $('maps-sub').textContent = played.length + ' of ' + rows.length + ' maps played \u00B7 ' + holes + ' holes finished \u00B7 ' +
            under + ' beaten under par \u00B7 ' + counts.rated + ' rated, ' + counts.unsent + ' not sent yet';
        // The batch: play the next one without a verdict, or rate the hole being played.
        var Lf = F.maps(), nx = F.nextUnrated(all), tgt = rateTarget();
        $('forge-play').hidden = !Lf.length;
        $('forge-play').disabled = nx < 0;
        $('forge-play').textContent = nx < 0 ? 'Batch ' + F.DATA.batch + ' all rated' : 'Play next unrated (' + (nx + 1) + ' of ' + Lf.length + ')';
        $('forge-rate-now').hidden = !tgt;
        if (tgt) $('forge-rate-now').textContent = (F.noteAt(tgt.key, all) ? 'Re-rate' : 'Rate') + ' this hole';
        // The reworked holes still waiting for a score, in the list's order: the next one after the hole being played.
        var at = -1;
        review.forEach(function (r, i) { if (r.e.key === here) at = i; });
        var next = review.length ? review[(at + 1) % review.length] : null;
        $('review-play').hidden = !next || next.e.key === here;
        if (next) {
            $('review-play').textContent = 'Play next to review: ' + next.e.label;
            $('review-play').onclick = function () { playMap(next.e); };
        }
        var ra = F.rateAll();
        $('forge-all').classList.toggle('on', ra);
        $('forge-all').setAttribute('aria-pressed', ra ? 'true' : 'false');
        var rated = F.released(all).length;
        $('forge-all-n').textContent = rated ? rated + ' rated so far' : 'none rated yet';
        host.innerHTML = '';
        if (!list.length) {
            var none = document.createElement('li');
            none.className = 'ml-none';
            none.textContent = mapsFilter === 'played' ? 'Nothing played yet on this device.' : mapsFilter === 'batch' ? 'No batch of new maps right now.' : mapsFilter === 'unsent' ? 'Every note has been sent.' : mapsFilter === 'review' ? 'Every reworked hole has a new rating.' : 'No ratings yet.';
            host.appendChild(none);
        }
        var group = null;
        list.forEach(function (r) {
            var e = r.e, s = r.s, n = r.n;
            if (mapsFilter !== 'played' && mapsFilter !== 'batch' && mapsFilter !== 'review' && e.group !== group) {
                group = e.group;
                var gh = document.createElement('li');
                gh.className = 'ml-group'; gh.textContent = group;
                host.appendChild(gh);
            }
            var li = document.createElement('li');
            li.className = 'ml-item' + (here === e.key ? ' here' : '') + (mapsOpen === e.key ? ' open' : '');
            var head = document.createElement('button');
            head.type = 'button'; head.className = 'ml-row';
            head.setAttribute('aria-expanded', mapsOpen === e.key ? 'true' : 'false');
            var res = s.plays ? s.plays + '\u00D7' + (s.best !== null ? ' \u00B7 ' + s.best + ' <small>' + vsPar(s.best, e.par) + '</small>' : '') +
                (s.avg !== null && s.holed > 1 ? ' \u00B7 \u2300' + (Math.round(s.avg * 10) / 10) : '') : '<span class="ml-dim">\u2014</span>';
            head.innerHTML = '<span class="ml-v ' + (n ? n.verdict : '') + (n && !n.sent ? ' new' : '') + '" title="' + (n ? verdictWord(n.verdict) + (n.sent ? ', sent' : ', not sent') : 'not rated') + '"></span>' +
                '<span class="ml-name"><b></b><small></small></span>' +
                '<span class="ml-par">P' + e.par + '</span><span class="ml-res">' + res + '</span>';
            head.querySelector('b').textContent = (mapsFilter === 'batch' ? (batch.indexOf(r) + 1) + '. ' : '') + e.label;
            head.querySelector('small').textContent = mapsFilter === 'played' || mapsFilter === 'review' ? (e.kind === 'course' ? e.where : e.group + ' \u00B7 ' + e.where) : e.where;
            if (toReview(r)) {
                if (mapsFilter === 'review' && e.kind === 'tour') head.querySelector('small').textContent = e.group;
                head.querySelector('.ml-res').textContent = (r.was && r.was.score ? 'was ' + r.was.score + ' \u00B7 ' : '') + 'v' + r.rework.v.replace(/\.\d+$/, '');
            }
            head.addEventListener('click', function () {
                mapsOpen = mapsOpen === e.key ? null : e.key;
                drawMaps();
            });
            li.appendChild(head);
            if (mapsOpen === e.key) li.appendChild(mapDetail(r));
            host.appendChild(li);
        });
        $('maps-copy').textContent = counts.unsent ? 'Copy ' + counts.unsent + ' new' : 'Copy (nothing new)';
        var open = host.querySelector('.ml-item.open');
        if (open && open.scrollIntoView) open.scrollIntoView({ block: 'nearest' });
    }
    function playMap(e) {
        closeDev();
        if (e.kind === 'forge') G3.FORGE_COURSE = null;
        maybeAutoFullscreen();
        newRound(e.play[0], e.play[1]);
    }
    function mapDetail(r) {
        var e = r.e, s = r.s, n = r.n, d = document.createElement('div');
        d.className = 'ml-more';
        var cv = document.createElement('canvas');
        cv.className = 'ml-plan';
        cv.setAttribute('aria-label', 'Plan of ' + e.label);
        d.appendChild(cv);
        var info = document.createElement('div');
        info.className = 'ml-info';
        var facts = [];
        facts.push(['Where', e.kind === 'course' ? e.where : e.group + ' \u00B7 ' + e.where]);
        facts.push(['Par', String(e.par)]);
        if (s.plays) {
            facts.push(['Played', s.plays + (s.at ? ' \u00B7 last ' + ago(s.at) : '')]);
            if (s.best !== null) facts.push(['Best', s.best + ' (' + vsPar(s.best, e.par) + ')' + (s.stars ? ' ' + S.starText(s.stars) : '')]);
            if (s.avg !== null) facts.push(['Average', (Math.round(s.avg * 10) / 10) + ' over ' + s.holed]);
            if (s.gaveUp) facts.push(['Gave up', String(s.gaveUp)]);
            if (s.last.length) facts.push(['Cards', s.last.map(function (x) { return x === 'x' ? '\u2717' : x; }).join(' ')]);
        } else facts.push(['Played', 'not yet']);
        if (r.rework) facts.push(['New', r.rework.why + ' (v' + r.rework.v + ')']);
        if (r.was) facts.push(['Before', (r.was.score ? r.was.score + '/10' : verdictWord(r.was.verdict)) + (r.was.note ? ' \u00B7 ' + r.was.note : '')]);
        if (n) {
            facts.push(['Rating', n.score ? n.score + '/10' : verdictWord(n.verdict) + ' \u00B7 fun ' + n.fun + ' \u00B7 diff ' + n.difficulty + ' \u00B7 look ' + n.look]);
            if (n.issues && n.issues.length) facts.push(['Issues', n.issues.join(', ')]);
            if (n.note) facts.push(['Note', n.note]);
            facts.push(['Sent', n.sent ? ago(n.sent) : 'not yet']);
        }
        var dl = document.createElement('dl');
        facts.forEach(function (f) {
            var dt = document.createElement('dt'), dd = document.createElement('dd');
            dt.textContent = f[0]; dd.textContent = f[1];
            dl.appendChild(dt); dl.appendChild(dd);
        });
        info.appendChild(dl);
        var acts = document.createElement('div');
        acts.className = 'ml-acts';
        var play = document.createElement('button'), rate = document.createElement('button');
        play.type = rate.type = 'button';
        play.className = 'primary'; play.textContent = 'Play';
        rate.textContent = n ? 'Re-rate' : 'Rate';
        play.addEventListener('click', function () { playMap(e); });
        rate.addEventListener('click', function () { openForgeForm(null, targetOf(e), true); });
        acts.appendChild(play); acts.appendChild(rate);
        info.appendChild(acts);
        d.appendChild(info);
        // Only the expanded row needs terrain. A response may arrive after
        // another row replaced this one or the player left the Dev menu.
        function drawPlan(ok) {
            if (!cv.isConnected || !$('dev-menu').classList.contains('show')) return;
            if (!ok) {
                cv.replaceWith(document.createTextNode('Plan unavailable. Reopen to retry.'));
                return;
            }
            try {
                var hole = e.hole;
                cv.style.aspectRatio = G3.minimap.aspect(hole, 0.5, 1.4).toFixed(3);
                var dpr = Math.min(window.devicePixelRatio || 1, 2);
                var w = Math.max(48, Math.round((cv.clientWidth || 140) * dpr)), h = Math.max(48, Math.round((cv.clientHeight || 140) * dpr));
                var k = e.key + '/' + w + 'x' + h;
                var src = mapsPlans[k] || (mapsPlans[k] = G3.minimap.render(hole, w, h, e.theme));
                cv.width = w; cv.height = h;
                if (src) cv.getContext('2d').drawImage(src, 0, 0);
            } catch (err) { /* a plan is a nicety; the list still works without one */ }
        }
        setTimeout(function () {
            if (!cv.isConnected || !$('dev-menu').classList.contains('show')) return;
            if (e.course && !G3.clubReady(e.course)) G3.loadClub(e.course, drawPlan);
            else drawPlan(true);
        }, 0);
        return d;
    }
    function ffButtons(host, list, key, multi) {
        host.innerHTML = '';
        list.forEach(function (o) {
            var b = document.createElement('button');
            b.type = 'button'; b.textContent = o[1];
            b.setAttribute(multi ? 'aria-pressed' : 'aria-checked', 'false');
            if (!multi) b.setAttribute('role', 'radio');
            b.addEventListener('click', function () {
                if (multi) {
                    var at = FF.issues.indexOf(o[0]);
                    if (at < 0) FF.issues.push(o[0]); else FF.issues.splice(at, 1);
                } else FF[key] = o[0];
                ffPaint();
            });
            b.dataset.v = o[0];
            host.appendChild(b);
        });
    }
    function ffPaint() {
        [['ff-verdict', 'verdict'], ['ff-fun', 'fun'], ['ff-diff', 'difficulty'], ['ff-look', 'look']].forEach(function (q) {
            Array.prototype.forEach.call($(q[0]).children, function (b) {
                var on = String(FF[q[1]]) === b.dataset.v;
                b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
            });
        });
        Array.prototype.forEach.call($('ff-issues').children, function (b) {
            var on = FF.issues.indexOf(b.dataset.v) >= 0;
            b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        Array.prototype.forEach.call($('ff-score').children, function (b) {
            var on = String(FF.score) === b.dataset.v;
            b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
        });
        $('ff-save').disabled = ffTarget && !ffTarget.forge ? !FF.score : !FF.verdict;
    }
    var ffTarget = null, ffBack = false;
    /* `target` is any map (the Played maps list); without one, the hole
       being played. `back` returns to that list when the form shuts. */
    function openForgeForm(then, target, back) {
        var here = rateTarget(), t = target || here, w = t && t.forge;
        if (!t) return false;
        closeDev(); closeTopMenu();
        ffThen = then || null; ffTarget = t; ffBack = !!back;
        var old = G3.forge.noteAt(t.key), onIt = !!here && here.key === t.key;
        var holed = onIt && (state.phase === 'holed' || state.phase === 'finished');
        var strokes = holed ? state.scores[state.holeIndex] : null;
        FF = old ? JSON.parse(JSON.stringify(old)) : { verdict: null, fun: 3, difficulty: 3, look: 3, issues: [], note: '', score: null };
        if (onIt) FF.strokes = strokes ? strokes + ' (par ' + t.par + ')' : (holed ? FF.strokes : 'gave up after ' + state.strokes);
        else if (!old) {
            // Rated from the list: the last card this device has for it, if any.
            var st = G3.forge.stats(t.key, state && state.save), last = st.last[st.last.length - 1];
            FF.strokes = last === undefined ? '' : last === 'x' ? 'gave up' : last + ' (par ' + t.par + ')';
        }
        var sc = [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']];
        ffButtons($('ff-verdict'), G3.forge.VERDICTS, 'verdict');
        ffButtons($('ff-fun'), sc, 'fun');
        ffButtons($('ff-diff'), G3.forge.DIFFICULTY, 'difficulty');
        ffButtons($('ff-look'), sc, 'look');
        ffButtons($('ff-issues'), G3.forge.ISSUES, 'issues', true);
        ffButtons($('ff-score'), G3.forge.SCORES, 'score');
        /* A released hole gets the simple form — a score out of ten and a
           comment (the owner: "simple score 1 to 10 how good the map is, and
           free comment field") — and a forge map the batch's own. */
        $('ff-simple').hidden = !!w;
        $('ff-forge').hidden = !w;
        $('ff-note').value = FF.note || '';
        $('ff-comment').value = FF.note || '';
        $('ff-title').textContent = 'Rate ' + t.label;
        $('ff-sub').textContent = (strokes ? 'You took ' + strokes + ' on a par ' + t.par + '. ' : '') +
            (w ? (onIt && state.course.isForge ? 'Map ' + (state.holeIndex + 1) + ' of ' + state.course.holes.length + ' in this batch.' : 'A new map \u00B7 ' + w.world + '.')
                : 'A released hole \u00B7 ' + t.where + '.');
        var rw = G3.forge.reworkOf(t.key), was = G3.forge.staleAt(t.key);
        if (rw && !old) $('ff-sub').textContent += ' New in v' + rw.v + ': ' + rw.why +
            (was && was.score ? ' You gave the old one ' + was.score + '/10.' : '');
        $('ff-save').textContent = ffBack ? 'Save' : 'Save & next';
        ffPaint();
        $('forge-form').className = 'modal show';
        return true;
    }
    /* Later puts the form off, not the hole: the walk on to the next one
       goes ahead and this map is not asked about again this visit. It used
       to drop the walk with the form, and since the score banner had already
       gone the player was left on a holed green with nothing to press (the
       owner, v1.221.1: "if you press later for review you don't go to next
       map"). */
    function ffLater() {
        $('forge-form').className = 'modal';
        var then = ffThen; ffThen = null;
        if (ffTarget && then) ffSkipped[ffTarget.key] = true;
        ffTarget = null;
        if (ffBack) { ffBack = false; openDev(); return; }
        if (then) then();
    }
    function saveForgeForm() {
        var t = ffTarget;
        if (!t || !FF || (t.forge ? !FF.verdict : !FF.score)) return;
        var n;
        if (t.forge) {
            FF.note = $('ff-note').value.trim();
            n = { verdict: FF.verdict, fun: +FF.fun, difficulty: +FF.difficulty, look: +FF.look,
                issues: FF.issues.slice(), note: FF.note, strokes: FF.strokes };
        } else {
            n = { score: +FF.score, verdict: G3.forge.verdictOfScore(+FF.score), note: $('ff-comment').value.trim(),
                strokes: FF.strokes, title: t.label, where: t.where, par: t.par };
        }
        G3.forge.noteKey(t.key, n);
        ffTarget = null;
        $('forge-form').className = 'modal';
        syncForgeChip();
        var then = ffThen; ffThen = null;
        if (ffBack) { ffBack = false; openDev(); return; }
        if (then) then();
        else if (state.course.isForge && state.holeIndex < state.course.holes.length - 1) nextHole();
        else if (state.course.isForge) { toast('That was the last map in the batch \u2014 copy your feedback'); openDev('batch'); }
    }

    function unlockAllShopDev() {
        if (!dev || !S.unlockAllBallsFree) return;
        var save = state && state.save ? state.save : S.load();
        var res = S.unlockAllBallsFree(save);
        if (!res.ok) return;
        if (state) state.save = S.save(res.save);
        else S.save(res.save);
        applyEquippedBall();
        if ($('ball-shop') && $('ball-shop').classList.contains('show')) drawShop();
        syncDevUI();
        toast('All 16 golf balls unlocked (dev)');
    }

    function resetShopDev() {
        if (!S.resetFreeBalls) return;
        var save = state && state.save ? state.save : S.load();
        var res = S.resetFreeBalls(save);
        if (!res.ok) return;
        if (state) state.save = S.save(res.save);
        else S.save(res.save);
        applyEquippedBall();
        if ($('ball-shop') && $('ball-shop').classList.contains('show')) drawShop();
        syncDevUI();
        toast('Dev ball unlocks cleared');
    }

    /* ── reset progress (☰ → Settings & help) ──────────────────────────────

       What a player has earned, cleared on this device after an are-you-sure:
       the save (stars, records, the Pro Shop), Endless's ride and the swing
       school. Settings are left alone — sound, swing, graphics and camera are
       how this person likes to play, not how far they have got. A reload
       rather than resetting each module's state in place, so nothing holding
       the old save in memory can write it back. */
    var PROGRESS_KEYS = [C.SAVE_KEY, ENDLESS_KEY, C.SCHOOL_KEY, C.QUEST_KEY, C.ROUND_KEY, C.DAILY_KEY, C.PACE_KEY];

    function openResetConfirm() {
        if (!$('reset-confirm')) return;
        $('reset-confirm').className = 'modal show';
        if ($('reset-cancel')) $('reset-cancel').focus();
    }

    function closeResetConfirm() {
        if ($('reset-confirm')) $('reset-confirm').className = 'modal';
    }

    function resetProgress() {
        try { PROGRESS_KEYS.forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { /* no storage */ }
        // Back to the course list, not into the middle of a hole the save no
        // longer knows about.
        location.href = location.pathname;
    }

    function toggleMute() {
        var m = A.toggleMute();
        syncSound();
        // The round starts silent (audio.js), so the first unmute is the first
        // time anyone hears there is a band in here at all.
        if (!m) toast(A.hasMusic() ? 'Sound on — smooth jazz and all' : 'Sound on');
    }

    function toggleMusic() {
        var on = A.toggleMusic();
        syncSound();
        if (on && A.isMuted()) toast('Jazz on — but the sound is muted (M)');
        else toast(on ? 'Jazz on' : 'Jazz off');
    }

    /* Both chips, from whatever audio.js currently believes — which is also
       what the page loads with, since the mute is remembered and the music is
       remembered separately. */
    function syncSound() {
        var m = A.isMuted(), j = A.hasMusic();
        $('mute-icon').innerHTML = '<svg class="ico"><use href="#i-' + (m ? 'mute' : 'sound') + '"/></svg>';
        $('btn-mute').setAttribute('aria-label', m ? 'Unmute' : 'Mute');
        $('btn-mute').classList.toggle('on', !m);
        $('btn-music').classList.toggle('on', j && !m);
        $('btn-music').setAttribute('aria-label', j ? 'Turn the music off' : 'Turn the music on');
    }

    /* ── the water switch ───────────────────────────────────────────────── */

    /* Reflections, crest foam, sun glitter and a Fresnel-honest transparency,
       against a plain sea that is the same waves and one flat sky colour. It
       is a fill-rate bill and nothing else — no geometry changes, no gameplay
       — so it is a switch rather than a quality preset, and it lives next to
       the sound chips because it is the same kind of decision: something you
       turn off when the machine is struggling or the fan is loud.

       Read from storage before the first hole is built, so nothing is ever
       compiled twice on the way in. */
    function prettyWaterWanted() {
        try { return localStorage.getItem(C.WATER_KEY) !== '1'; } catch (e) { return true; }
    }

    function toggleWater() {
        var on = !R.prettyWater;
        R.setWaterQuality(on);
        try { localStorage.setItem(C.WATER_KEY, on ? '0' : '1'); } catch (e) { /* ignore */ }
        syncWater();
        toast(on ? 'Fancy water on — reflections, foam and glitter'
                 : 'Fancy water off — kinder to the frame rate');
    }

    function syncWater() {
        var on = R.prettyWater;
        // The switch itself is the Water row of the Graphics pad now (and O);
        // the chip that duplicated it left the ☰ menu in v1.274.0.
        var el = $('btn-water');
        if (el) {
            el.classList.toggle('on', on);
            el.setAttribute('aria-label', on ? 'Turn the fancy water off' : 'Turn the fancy water on');
        }
        syncQuality();
    }

    /* ── graphics and performance presets ───────────────────────────────── */

    function qualityWanted() {
        try {
            var q = localStorage.getItem(C.QUALITY_KEY);
            if (q && C.QUALITY_TIERS && C.QUALITY_TIERS[q]) return q;
        } catch (e) { /* ignore */ }
        return 'auto';
    }

    function setQuality(q, quiet) {
        if (!C.QUALITY_TIERS || !C.QUALITY_TIERS[q]) q = 'auto';
        try { localStorage.setItem(C.QUALITY_KEY, q); } catch (e) { /* ignore */ }
        if (R.setQuality) R.setQuality(q);
        syncQuality();
        if (!quiet) {
            A.tick(0.4);
            toast('Graphics: ' + C.QUALITY_TIERS[q].label + ' — ' + C.QUALITY_TIERS[q].says);
        }
    }

    function natureWanted() {
        try { return localStorage.getItem(C.NATURE_KEY) || 'auto'; } catch (e) { return 'auto'; }
    }

    function setNature(n) {
        if (n === R.nature) return;
        R.setNature(n);
        try { if (n === 'auto') localStorage.removeItem(C.NATURE_KEY); else localStorage.setItem(C.NATURE_KEY, n); } catch (e) { /* ignore */ }
        syncQuality();
        A.tick(0.4);
        toast((n === 'auto' ? 'Trees and grass follow the graphics level' : n === 'rich' ? 'Detailed grass now' : 'Simple grass now') + ', trees from the next hole');
    }

    function setLiveWorld(want) {
        if (want === R.liveWanted) return;
        R.setLive(want);
        syncLive();
        A.tick(0.4);
        toast(R.liveWanted ? 'Live 3D worlds on — each tour hole sits in its world'
                           : 'Live 3D worlds off for this visit — they are back on next time');
    }

    var qualityFromFps = false;

    function toggleQualityPad(open, fromFps) {
        var pad = $('quality-pad');
        if (!pad) return;
        if (open === undefined) open = pad.hidden;
        if (open && $('style-pad') && !$('style-pad').hidden) toggleStylePad(false);
        if (open && !$('stats-pad').hidden) toggleStatsPad(false);
        var returnToFps = !open && qualityFromFps && pad.contains(document.activeElement);
        pad.hidden = !open;
        if ($('btn-quality')) $('btn-quality').setAttribute('aria-expanded', open ? 'true' : 'false');
        var fps = $('fps');
        fps.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
            qualityFromFps = !!fromFps;
            syncQuality();
            if (qualityFromFps) $('quality-close').focus({ preventScroll: true });
        } else {
            if (returnToFps && !fps.hidden) fps.focus({ preventScroll: true });
            qualityFromFps = false;
        }
    }

    function syncQuality() {
        var q = R.quality || qualityWanted();
        var tier = (C.QUALITY_TIERS && C.QUALITY_TIERS[q]) || { label: 'Auto', says: '' };
        syncFpsQuality();
        if ($('quality-now')) $('quality-now').textContent = tier.label;
        if ($('btn-quality')) $('btn-quality').classList.toggle('on', q !== 'auto');
        if ($('quality-says')) $('quality-says').textContent = tier.says;
        Array.prototype.forEach.call(document.querySelectorAll('#quality-seg button'), function (b) {
            var on = b.dataset.quality === q;
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        Array.prototype.forEach.call(document.querySelectorAll('#qp-live-seg button'), function (b) {
            var on = (b.dataset.live === '1') === R.liveWanted;
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        Array.prototype.forEach.call(document.querySelectorAll('#qp-water-seg button'), function (b) {
            var on = (b.dataset.water === '1') === R.prettyWater;
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        Array.prototype.forEach.call(document.querySelectorAll('#qp-nature-seg button'), function (b) {
            var on = b.dataset.nature === R.nature;
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        var fpsOn = !$('fps').hidden;
        Array.prototype.forEach.call(document.querySelectorAll('#qp-fps-seg button'), function (b) {
            var on = (b.dataset.fps === '1') === fpsOn;
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        Array.prototype.forEach.call(document.querySelectorAll('#qp-fpscap-seg button'), function (b) {
            var on = (+b.dataset.fpscap || 0) === fpsCap;
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
    }

    /* ── the frame-rate readout & cap ──────────────────────────────────── */

    /* One number, averaged over half a second and written to the DOM only when
       it changes. Averaging is the whole point: an instantaneous 1/dt on a
       phone flickers through a fifteen-frame range and reads as noise, and a
       readout you cannot hold still is a readout you cannot compare against
       the last time you looked. Half a second is long enough to settle and
       short enough that a stutter still shows up as one.

       It costs a counter and, twice a second, one textContent. Nothing here
       measures anything the frame was not already doing. */
    var fpsAcc = 0, fpsFrames = 0, fpsShown = -1;
    // 0 = match the screen/monitor refresh rate via native rAF VSync;
    // positive values (120, 60, 30) cap the render loop to that ceiling.
    var fpsCap = 0, capNext = 0;

    function fpsCapWanted() {
        var raw = 0;
        try { raw = +(localStorage.getItem(C.FPS_CAP_KEY) || 0) || 0; } catch (e) { raw = 0; }
        var allowed = C.FPS_CAPS || [0, 120, 60, 30];
        return allowed.indexOf(raw) >= 0 ? raw : 0;
    }

    function setFpsCap(cap, silent) {
        var n = +cap || 0;
        var allowed = C.FPS_CAPS || [0, 120, 60, 30];
        if (allowed.indexOf(n) < 0) n = 0;
        fpsCap = n;
        capNext = 0;
        fpsAcc = 0;
        fpsFrames = 0;
        fpsShown = -1;
        try {
            if (n === 0) localStorage.removeItem(C.FPS_CAP_KEY);
            else localStorage.setItem(C.FPS_CAP_KEY, String(n));
        } catch (e) { /* ignore */ }
        if (R && R.setFpsCap) R.setFpsCap(n);
        syncQuality();
        if (!silent) toast(n ? ('FPS cap: ' + n) : 'FPS cap: Screen');
    }

    function syncFpsCap() {
        fpsCap = fpsCapWanted();
        capNext = 0;
        if (R && R.setFpsCap) R.setFpsCap(fpsCap);
        syncQuality();
    }

    function fpsWanted() {
        try { return localStorage.getItem(C.FPS_KEY) !== '1'; } catch (e) { return true; }
    }

    function toggleFps() {
        var on = $('fps').hidden;          // hidden now means we are turning it on
        try { localStorage.setItem(C.FPS_KEY, on ? '0' : '1'); } catch (e) { /* ignore */ }
        syncFps();
        toast(on ? 'Frame rate on' : 'Frame rate off');
    }

    function syncFps() {
        var on = fpsWanted();
        $('fps').hidden = !on;
        var el = $('btn-fps');   // the Graphics pad's Frame rate row (and P)
        if (el) {
            el.classList.toggle('on', on);
            el.setAttribute('aria-pressed', on ? 'true' : 'false');
            el.setAttribute('aria-label', on ? 'Hide the frame rate' : 'Show the frame rate');
        }
        if (!on) { fpsAcc = 0; fpsFrames = 0; fpsShown = -1; }
        syncQuality();
    }

    function syncFpsQuality() {
        var rung = C.QUALITY_AUTO[R.autoStep];
        var label = rung ? 'Auto ' + rung.label : C.QUALITY_TIERS[R.quality || 'auto'].label;
        var el = $('fps-quality');
        if (el.textContent !== label) el.textContent = label;
    }

    function tickFps(dt) {
        if ($('fps').hidden) return;
        fpsAcc += dt;
        fpsFrames++;
        if (fpsAcc < 0.5) return;
        var fps = Math.round(fpsFrames / fpsAcc);
        fpsAcc = 0;
        fpsFrames = 0;
        syncFpsQuality();
        if (fps === fpsShown) return;
        fpsShown = fps;
        var el = $('fps');
        $('fps-value').textContent = fps + ' fps';
        var target = fpsCap > 0 ? Math.min(60, fpsCap) : 60;
        var lowAt = Math.round(target * 0.75), badAt = Math.round(target * 0.5);
        el.classList.toggle('low', fps < lowAt && fps >= badAt);
        el.classList.toggle('bad', fps < badAt);
    }

    /* ── the view row, folded ───────────────────────────────────────────── */

    /* What the row is *set to* is worth a glance on every hole; changing it is
       worth a press on very few. So the label carries the reading and the row
       hides behind it. A phone starts folded because a phone is where those
       pixels are worth the most, and anything wider starts open because there
       the row costs nothing — but one press either way is remembered, and from
       then on it is the player's answer on every screen. */
    function viewCtlOpenByDefault() {
        return !(window.matchMedia && window.matchMedia('(max-width: 640px), (pointer: coarse)').matches);
    }

    function viewCtlWanted() {
        try {
            var v = localStorage.getItem(C.VIEWCTL_KEY);
            if (v === '1') return true;
            if (v === '0') return false;
        } catch (e) { /* ignore */ }
        return viewCtlOpenByDefault();
    }

    function toggleViewCtl() {
        var open = $('viewctl').classList.contains('collapsed');
        try { localStorage.setItem(C.VIEWCTL_KEY, open ? '1' : '0'); } catch (e) { /* ignore */ }
        syncViewCtl(open);
    }

    function syncViewCtl(open) {
        if (open === undefined) open = viewCtlWanted();
        $('viewctl').classList.toggle('collapsed', !open);
        // The class goes on the stage as well as on the row, because the two
        // things that have to move out of the row's way — the hole's figures
        // and the hole card — sit *above* it in the DOM and cannot be reached
        // from it with a sibling selector.
        $('stage').classList.toggle('view-collapsed', !open);
        $('view-toggle').setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    /* ── menus and cards ────────────────────────────────────────────────── */

    /* The course picker, and the only one there is: finishing a round opens
       this rather than a second list of its own, so there is one place where
       courses are chosen and it always shows the same records.

       It used to be a list of names, and names were doing a job they could not
       do. "Quarry Ridge — ramps, ledges and a long way down" tells you almost
       nothing next to a picture of Halfpipe, so each course carries six plans,
       drawn by minimap.js out of the hole data, and each plan is also a way in:
       the card's head starts the round from the first tee, a plan starts it on
       that hole, which is what you want when you have come back to practise the
       one that beat you.

       And it used to be one scroll with headings in it. At seven courses that
       was already long; at ten it stopped being a picker at all, because the
       three kinds of golf on the list are not variations of each other and
       nobody arrives wanting to browse all of them. So the headings became
       tabs: one kind on screen at a time, its own colour running through the
       cards, and the plans for the other two never drawn — which is also why
       the picker opens faster than it did with seven courses on it.

       `suggestId` is the course the picker is nudging you towards — the one
       after the round you have just finished. It picks the opening tab and is
       marked inside it, rather than pre-selected: the whole point of coming
       back to this list is that you might want a different one, and possibly a
       different kind. */

    var menuGroup = null;      // which tab is open
    /* The tour's holes are a tab like any kind of golf: the first one, and
       the one the picker opens on unless a drawn course is on offer. It is
       not a kind the draw can reach for, so it lives here and not in
       COURSE_GROUPS. */
    var ALL_GROUP = {
        id: 'all', name: 'Everything', icon: '\u2756', tint: '#e4dcc4',
        blurb: 'Every world and every course, side by side.'
    };
    /* The same object the draw's row of ticks names the worlds by
       (courses.js → WORLDS_KIND), so the tab and the tick are one shelf. */
    var WORLDS_GROUP = G3.WORLDS_KIND;
    /* …and the last *kind* tab that was, which is not always the same thing:
       the draw is a tab of its own now, and "same kind" still has to mean a
       kind of golf. So the shuffle tab borrows the one you were last looking
       at, which is what switching tabs and then drawing always meant. Null
       outside the picker, where the kind is the one you are standing on. */
    var menuKind = null;
    var menuSuggest = null;    // …and the course being offered, if any
    var menuPick = null;       // the card whose page is open, or null for the grid
    /* The Real courses page (the map of Sweden) is open. A card's page opened
       from it sits on top of it — menuPick wins — so that page's Back comes
       back to the map. realSel is the area picked on the map, null for all. */
    var menuReal = false;
    var realSel = null;
    /* The club whose page is open over the map, and where the list stood when
       it was opened, so Back finds it as it was. */
    var realClub = null;
    var realQuery = '';
    var realTop = 0;
    /* A course has been picked and the round is being built. Loading one is the
       longest thing a press on this page can start, and a phone that has not
       repainted yet is a phone still collecting taps: without this the second
       impatient tap lands on whatever card is under it and takes you somewhere
       you did not choose. One pick per opening of the list. */
    var menuTaking = false;

    /* The kind of golf a course is filed under. A showcase is not filed
       anywhere, so on one this answers for the hole you are standing on:
       the picker opens on its kind, and "same kind" in the draw means it. */
    function groupOf(id) {
        var c = G3.courseById(id);
        if (c && c.isShowcase && state && state.course === c && c.from[state.holeIndex]) {
            c = G3.courseById(c.from[state.holeIndex].id);
        }
        // Challenge mode is no kind of golf in the list, so the picker opens
        // where it would with nothing in hand.
        if (c && c.isPortals) return ALL_GROUP.id;
        if (c && c.isChallenge) return G3.COURSE_GROUPS[0].id;
        return c ? c.group : G3.COURSE_GROUPS[0].id;
    }

    // …and the kind of golf, where the worlds' tab is no answer.
    function kindOf(id) {
        var g = groupOf(id);
        return g === WORLDS_GROUP.id || g === ALL_GROUP.id ? G3.COURSE_GROUPS[0].id : g;
    }

    /* …and the kind the draw means by "same kind", where the worlds are a
       kind: a world, or a tour of them, is the worlds' kind. */
    function drawKindOf(id) {
        var c = G3.courseById(id);
        if (c && c.isPortals && !c.isEndless) return G3.WORLDS_KIND.id;
        return kindOf(id);
    }

    // …and the tab it is shown under: a kind is a shelf inside a tab
    // (G3.COURSE_TABS), and Mini golf holds two of them.
    function tabOf(id) {
        var g = groupOf(id);
        if (g === WORLDS_GROUP.id || g === ALL_GROUP.id) return g;
        var t = G3.tabOfKind(g);
        return t ? t.id : G3.COURSE_TABS[0].id;
    }

    function openMenu(suggestId) {
        menuTaking = false;
        menuSuggest = suggestId || null;
        /* It opens on everything. A course on offer (the end of a round
           nudging at the next) opens on that course's page, one press from
           playing it, with its own kind's tab behind it. */
        menuGroup = suggestId ? tabOf(suggestId) : ALL_GROUP.id;
        menuPick = suggestId || null;
        menuReal = false;
        menuKind = state && state.course ? drawKindOf(state.course.id) : G3.COURSE_GROUPS[0].id;
        if (suggestId) menuKind = drawKindOf(suggestId);
        $('menu').className = 'modal show';
        drawMenu();
    }

    /* The whole picker: the three dealt rounds on top, then the tabs and
       whichever panel is open. The cards are drawn after the dialog is
       showing — their plans are sized off cells that have to be laid out to
       have a size (drawPlans). */
    function drawMenu() {
        /* Each row on its own: one that throws (the held round did, on a
           Surf to Space) must not leave the rows under it unfilled and the page
           half started. The error is still thrown, a moment later. */
        [drawHome, drawHeld, drawDaily, drawShowcase, drawQuest, drawQuestMain,
            drawChallenge, drawEndless, drawRealDoor, drawShuffle, drawTabs].forEach(function (row) {
            try { row(); } catch (e) { setTimeout(function () { throw e; }, 0); }
        });
        var focus = drawCourses();
        drawPlans();
        /* With nothing on offer, what is on offer is the round waiting
           behind the list — or the tour. */
        if (!menuSuggest) focus = showcaseWaiting() ? $(showcaseButton(state.course.id)) : $('menu-quest-go') || $('menu-portals');
        var save = state && state.save ? state.save : S.load();
        var avail = S.availableStars ? S.availableStars(save) : 0;
        drawMenuDash(save, avail);
        if ($('menu-shop-stars')) $('menu-shop-stars').textContent = '\u2605 ' + avail;
        syncShopNew(save, avail);
        // Keyboard and screen reader land on what is being offered.
        if (focus) { try { focus.focus(); } catch (e) { /* ignore */ } }
    }

    var menuStatsOpen = false;
    var menuAnyHolePlayed = false;
    var SHOP_SHELVES = [
        { slot: 'ball', label: 'Balls' },
        { slot: 'club', label: 'Clubs' },
        { slot: 'bag', label: 'Bags' },
        { slot: 'cele', label: 'Hole-in' },
        { slot: 'trail', label: 'Trails' },
        { slot: 'outfit', label: 'Outfits' },
        { slot: 'caddie', label: 'Caddies' },
        { slot: 'flag', label: 'Flags' }
    ];

    function syncMenuStatsToggle() {
        var panel = $('menu-stats-panel'), btn = $('menu-stats-toggle');
        if (!panel || !btn) return;
        panel.hidden = !menuStatsOpen;
        btn.setAttribute('aria-expanded', menuStatsOpen ? 'true' : 'false');
        btn.classList.toggle('open', menuStatsOpen);
        if ($('menu-stats-toggle-text')) $('menu-stats-toggle-text').textContent = menuStatsOpen ? 'Hide' : 'Stats';
    }

    /* Clubhouse progress, map-style breakdown, Pro Shop unlock readiness, and
       play stats at the top of the course hub. */
    function drawMenuDash(save, avail) {
        if (!$('menu-dash')) return;
        /* Real courses are filed under the long game (quests, swing, stars),
           but count as a completion category of their own here (the owner:
           "I also want real golf as new completion category"). */
        var realCat = G3.REAL_SHELF ? [G3.REAL_SHELF] : [];
        var styles = [WORLDS_GROUP].concat(G3.COURSE_GROUPS, realCat).map(function (g) {
            return {
                id: g.id, name: g.name, icon: g.icon, tint: g.tint,
                isWorlds: g.id === WORLDS_GROUP.id,
                mapsPlayed: 0, mapsTotal: 0, holesPlayed: 0, holesTotal: 0,
                got: 0, max: 0
            };
        });
        var byId = {};
        styles.forEach(function (st) { byId[st.id] = st; });

        var totalGot = 0, totalMax = 0, mapsPlayed = 0, mapsTotal = 0, holesPlayed = 0, holesTotal = 0;
        pickables().forEach(function (o) {
            var st = byId[o.real && realCat.length ? realCat[0].id : o.group];
            var hp = 0, i;
            for (i = 0; i < o.holes; i++) {
                if (S.holeRecord(save, o.key, i).plays > 0) hp++;
            }
            totalGot += o.got;
            totalMax += o.max;
            mapsTotal++;
            if (o.played) mapsPlayed++;
            holesTotal += o.holes;
            holesPlayed += hp;
            if (st) {
                st.mapsTotal++;
                if (o.played) st.mapsPlayed++;
                st.holesTotal += o.holes;
                st.holesPlayed += hp;
                st.got += o.got;
                st.max += o.max;
            }
        });

        var mapsLeft = Math.max(0, mapsTotal - mapsPlayed);
        var holesLeft = Math.max(0, holesTotal - holesPlayed);
        var pct = totalMax ? Math.round(100 * totalGot / totalMax) : 0;

        if ($('menu-progress-text')) $('menu-progress-text').textContent = totalGot + ' / ' + totalMax;
        if ($('menu-progress-pct')) $('menu-progress-pct').textContent = pct + '%';
        if ($('menu-maps-summary')) $('menu-maps-summary').textContent = mapsPlayed + ' / ' + mapsTotal + ' played \u00b7 ' + mapsLeft + ' left';

        // Multi-style segmented bar + inline style legend
        var segHost = $('menu-progress-segments'), legHost = $('menu-progress-legend');
        if (segHost) {
            segHost.innerHTML = styles.map(function (st) {
                var w = st.max ? (100 * st.got / st.max) : 0;
                var tip = st.name + ': \u2605 ' + st.got + '/' + st.max + ' \u00b7 ' + st.mapsPlayed + '/' + st.mapsTotal + ' played';
                return '<span class="mp-seg" style="flex:' + Math.max(1, st.max) + ';--seg-tint:' + st.tint + '" title="' + tip + '">' +
                    '<i class="mp-fill' + (st.got > 0 ? ' has-fill' : '') + '" style="width:' + w.toFixed(1) + '%"></i></span>';
            }).join('');
        }
        if (legHost) {
            legHost.innerHTML = styles.map(function (st) {
                var shortName = st.id === 'long' ? 'Long' : realCat.length && st.id === realCat[0].id ? 'Real' : st.name;
                return '<span class="mp-leg" style="--seg-tint:' + st.tint + '">' +
                    '<i class="mp-dot" aria-hidden="true"></i>' +
                    '<span class="mp-leg-name">' + shortName + '</span>' +
                    '<b>' + st.got + '/' + st.max + '</b></span>';
            }).join('');
        }

        // Pro Shop unlock readiness & per-shelf totals
        var shelves = SHOP_SHELVES.map(function (sh) {
            return { slot: sh.slot, label: sh.label, owned: 0, total: 0, ready: 0 };
        });
        var shelfMap = {};
        shelves.forEach(function (sh) { shelfMap[sh.slot] = sh; });
        var shopOwned = 0, shopTotal = 0, shopReady = 0;
        var items = G3.SHOP_ITEMS || G3.BALLS || [];
        items.forEach(function (b) {
            var owned = !!(S.ownsBall && S.ownsBall(save, b.id));
            if ((b.secret || b.retired) && !owned) return;
            var slot = S.slotOf ? S.slotOf(b) : (b.kind || 'ball');
            var sh = shelfMap[slot];
            shopTotal++;
            if (sh) sh.total++;
            if (owned) {
                shopOwned++;
                if (sh) sh.owned++;
            } else if (b.cost > 0 && b.cost <= avail &&
                !(S.tierStatus && S.tierStatus(save, b.id).locked) &&
                !(S.lockStatus && S.lockStatus(save, b.id).locked)) {
                shopReady++;
                if (sh) sh.ready++;
            }
        });

        if ($('menu-dash-wallet')) $('menu-dash-wallet').textContent = '\u2605 ' + avail;
        if ($('menu-dash-ready')) {
            $('menu-dash-ready').hidden = !shopReady;
            $('menu-dash-ready').textContent = shopReady ? shopReady + ' ready' : '';
        }
        if ($('menu-dash-owned')) $('menu-dash-owned').textContent = shopOwned + '/' + shopTotal + (shopReady ? '' : ' unlocked');
        if ($('menu-dash-shop')) $('menu-dash-shop').classList.toggle('has-new', shopReady > 0);

        // First-visit nudge disappears once any hole has been played
        menuAnyHolePlayed = holesPlayed > 0;
        if ($('menu-new')) $('menu-new').hidden = menuAnyHolePlayed;

        // Expandable breakdown panel
        if ($('ms-styles-sub')) $('ms-styles-sub').textContent = holesPlayed + ' / ' + holesTotal + ' holes \u00b7 ' + holesLeft + ' left';
        if ($('ms-styles')) {
            $('ms-styles').innerHTML = styles.map(function (st) {
                var w = st.max ? (100 * st.got / st.max) : 0;
                var left = Math.max(0, st.mapsTotal - st.mapsPlayed);
                var meta = st.isWorlds
                    ? st.mapsPlayed + ' / ' + st.mapsTotal + ' worlds played \u00b7 ' + left + ' left'
                    : st.mapsPlayed + ' / ' + st.mapsTotal + ' courses \u00b7 ' + left + ' left \u00b7 ' + st.holesPlayed + '/' + st.holesTotal + ' holes';
                return '<div class="ms-style" style="--seg-tint:' + st.tint + '">' +
                    '<div class="ms-st-top"><span class="ms-st-name"><i aria-hidden="true">' + kindIcon(st.id, st.icon) + '</i> ' + st.name + '</span>' +
                    '<span class="ms-st-stars">\u2605 ' + st.got + ' / ' + st.max + '</span></div>' +
                    '<div class="ms-st-bar"><i style="width:' + w.toFixed(1) + '%"></i></div>' +
                    '<div class="ms-st-meta">' + meta + '</div></div>';
            }).join('');
        }
        if ($('ms-endless')) {
            var est = endlessStats(), eHoles = est.holes || 0;
            var eSeen = est.worlds ? Object.keys(est.worlds).length : 0;
            var eTotal = G3.PORTAL_INDEX ? G3.PORTAL_INDEX.length : 0;
            $('ms-endless').textContent = '\u221E Endless \u00b7 ' +
                (eHoles
                    ? (est.best ? 'longest run ' + est.best + ' \u00b7 ' : '') + eHoles + (eHoles === 1 ? ' hole' : ' holes') + ' played \u00b7 ' + eSeen + ' / ' + eTotal + ' worlds seen'
                    : eTotal + ' Portals worlds to ride');
        }
        if ($('ms-shop-sub')) {
            var shopLeft = Math.max(0, shopTotal - shopOwned);
            $('ms-shop-sub').textContent = shopOwned + ' / ' + shopTotal + ' unlocked' +
                (shopReady ? ' \u00b7 ' + shopReady + ' ready now' : ' \u00b7 ' + shopLeft + ' left');
        }
        if ($('ms-shelves')) {
            $('ms-shelves').innerHTML = shelves.map(function (sh) {
                return '<div class="ms-shelf' + (sh.ready ? ' has-ready' : '') + '">' +
                    '<span class="ms-shelf-name">' + sh.label + '</span>' +
                    '<b>' + sh.owned + '/' + sh.total + '</b>' +
                    (sh.ready ? '<span class="ms-shelf-ready">+' + sh.ready + ' ready</span>' : '<span class="ms-shelf-left">' + Math.max(0, sh.total - sh.owned) + ' left</span>') +
                    '</div>';
            }).join('');
        }
        var ach = achievementRows(save);
        var achDone = ach.filter(function (r) { return r.met; }).length;
        if ($('ms-ach-label')) $('ms-ach-label').textContent = 'Achievements (' + achDone + '/' + ach.length + ')';

        if ($('ms-grid')) {
            var rounds = save.rounds || 0;
            var aces = Math.max(save.aces || 0, S.lockProgress ? S.lockProgress(save, 'ace') : 0);
            $('ms-grid').innerHTML =
                '<div class="ms-stat"><b>' + mapsPlayed + ' / ' + mapsTotal + '</b><span>Maps played</span><em>' + mapsLeft + ' left</em></div>' +
                '<div class="ms-stat"><b>' + holesPlayed + ' / ' + holesTotal + '</b><span>Holes played</span><em>' + holesLeft + ' left</em></div>' +
                '<div class="ms-stat"><b>' + rounds + '</b><span>Rounds</span><em>completed</em></div>' +
                '<div class="ms-stat"><b>' + aces + '</b><span>Aces</span><em>' + (aces && holesPlayed ? '1 in ' + Math.max(1, Math.round(holesPlayed / aces)) + ' holes' : 'none yet') + '</em></div>';
        }
        syncMenuStatsToggle();
    }

    function hexOf(n) { return '#' + ('000000' + n.toString(16)).slice(-6); }

    // A journey nobody has started is behind the list: that one is on offer.
    function journeyWaiting() {
        return !!(state && state.course && state.course.isPortals && !state.course.single && !state.course.set && !state.course.isEndless &&
                  state.world && state.strokes === 0 && !anyPlayed());
    }

    /* The front page. The door says what pressing it does — carry on, or
       begin — and wears the sky of a world this save has not been to. Under
       it, every world there is, each drawn as its own sky over its own
       ground and each a door to that one world: the ones this save has holed
       out in carry their stars, the rest say "new". Nothing is locked. A
       gallery of grey blanks was the first version, and it was a second list
       to be puzzled by on the one page whose job is not to have one. */
    function drawHome() {
        var save = state && state.save ? state.save : S.load();
        var PW = G3.portals, found = 0, stars = 0;
        PW.WORLDS.forEach(function (w) {
            var r = S.holeRecord(save, 'world-' + w.id, 0);
            if (r.plays > 0) found++;
            stars += r.stars || 0;
        });

        var rec = S.courseRecord(save, 'portals');
        var waiting = journeyWaiting();
        var mid = state && state.course && state.course.isPortals && !state.course.single && !state.course.set && !state.course.isEndless &&
            state.phase !== 'finished' && !waiting;
        $('menu-portals-title').textContent = mid ? 'Start a new Multiverse run' : 'Play the Multiverse';
        $('menu-portals-sub').textContent =
            'Curated ' + PW.LENGTH + '-hole course based on portal project by Ethan Mollick (Fable 5.2)';
        // The eye wears the sky of the world the door opens on.
        var first = waiting ? G3.THEMES[themeAt(0)] : G3.THEMES[PW.WORLDS[found % PW.WORLDS.length].theme];
        $('menu-portals').style.setProperty('--eye-a', hexOf(first.sky[0]));
        $('menu-portals').style.setProperty('--eye-b', hexOf(first.sky[1]));
        syncLive();
    }

    /* Everything that can be picked, as one list of the same shape of
       thing: a tour hole and a six-hole course differ in what they are, not
       in how they are shown or chosen. */
    /* Only real courses taken past the pipeline (quality 2 Refined and 3
       Hand-tuned) are on the picker, dev mode or not; a quality-1 raw scan
       is launched only from the Dev menu's map tester (drawTester; the
       owner: "The auto generated ones are too bad" and "Only launch
       untested maps from within the new map tester"). */
    function hiddenRaw(c) {
        return !!(c.real && (G3.realQuality ? G3.realQuality(c) : c.quality || 1) < 2);
    }
    function untestedCourses() {
        var out = [];
        G3.COURSE_GROUPS.forEach(function (g) {
            G3.coursesInGroup(g.id).forEach(function (c) { if (hiddenRaw(c)) out.push(c); });
        });
        return out;
    }
    function pickables() {
        var save = state && state.save ? state.save : S.load(), out = [];
        G3.portals.WORLDS.forEach(function (w) {
            var rec = S.holeRecord(save, 'world-' + w.id, 0);
            out.push({ key: 'world-' + w.id, group: WORLDS_GROUP.id, tint: WORLDS_GROUP.tint, tag: 'World',
                th: G3.THEMES[w.theme], name: w.title, where: w.world, blurb: w.hole.blurb || w.caption,
                course: G3.courseById('world-' + w.id), holes: 1, par: w.hole.par,
                best: rec.best === undefined ? null : rec.best, played: rec.plays > 0,
                got: rec.stars || 0, max: 3, sculpted: !!(w.place && w.place.at) });
        });
        G3.COURSE_GROUPS.forEach(function (g) {
            G3.coursesInGroup(g.id).forEach(function (c) {
                if (hiddenRaw(c)) return;
                var rec = S.courseRecord(save, c.id), got = S.courseStars(save, c);
                var realShelf = c.real && G3.REAL_SHELF, club = c.real && G3.realClub ? G3.realClub(c.club) : null;
                out.push({ key: c.id, group: g.id, real: !!c.real,
                    quality: c.real && G3.realQuality ? G3.realQuality(c) : 0,
                    tint: realShelf ? realShelf.tint : g.tint,
                    tag: realShelf ? 'Real course' : g.name,
                    th: G3.THEMES[c.theme] || G3.THEMES.seaside, name: c.name, where: club ? club.place : '', blurb: c.blurb,
                    course: c, holes: G3.holeCount(c), get par() { return G3.coursePar(c); },
                    best: rec.best, bestVsPar: rec.bestVsPar, played: rec.best !== null || got.got > 0,
                    got: got.got, max: got.max });
            });
        });
        return out;
    }
    function pickable(key) {
        var all = pickables();
        for (var i = 0; i < all.length; i++) if (all[i].key === key) return all[i];
        return null;
    }
    function starPips(got, max) {
        // Three pips whatever the total: none, some, most, all.
        var n = got <= 0 ? 0 : got >= max ? 3 : got * 2 >= max ? 2 : 1;
        return '<span class="pips" aria-label="' + got + ' of ' + max + ' stars">' +
            '★★★'.slice(0, n) + '<i>' + '★★★'.slice(n) + '</i></span>';
    }

    /* The grid: one card for each, and the same card for all of them — a
       picture of the course, a tag in its kind's colour,
       its name, and three pips for its stars. Every tab is this grid,
       narrowed. Pressing a card does not start anything: it opens that
       card's page (drawDetail), which is where a round is started — the way
       a level is chosen in a game, and the same two presses for all of it.
       On "Everything" worlds and courses are dealt alternately, so neither
       kind is the one you scroll to. */
    function drawGrid(filter) {
        var host = $('menu-worlds');
        host.innerHTML = '';
        var all = pickables(), worlds = [], courses = [], reals = [], list = [];
        var tab = G3.COURSE_TABS.filter(function (t) { return t.id === filter; })[0] || null;
        all.forEach(function (o) {
            if (filter !== ALL_GROUP.id && (tab ? tab.kinds.indexOf(o.group) < 0 : o.group !== filter)) return;
            if (o.real) reals.push(o);
            else (o.group === WORLDS_GROUP.id ? worlds : courses).push(o);
        });
        /* A tab of more than one kind is drawn a shelf at a time (Mini golf:
           Classic then Adventure; Long game: Real courses first, then Long game).
           On Everything, Real courses come right after the Driving Range card. */
        var hasRealShelf = reals.length > 0 && filter === 'long' && !!G3.REAL_SHELF;
        var shelved = (tab && tab.kinds.length > 1) || hasRealShelf, shelf = null;
        reals.forEach(function (o) { list.push(o); });
        for (var i = 0; i < Math.max(worlds.length, courses.length); i++) {
            if (worlds[i]) list.push(worlds[i]);
            if (courses[i]) list.push(courses[i]);
        }
        /* Everything opens on the driving range: a card like the others,
           but it has nothing to choose on a page of its own, so pressing it
           goes straight to the tee. */
        if (filter === ALL_GROUP.id && G3.RANGE_COURSE) {
            var rc = G3.RANGE_COURSE, rth = G3.THEMES[rc.theme] || G3.THEMES.parkland, range = document.createElement('button');
            range.type = 'button';
            range.className = 'world world-range';
            range.setAttribute('role', 'listitem');
            range.style.setProperty('--w-tint', '#d6a842');
            range.title = rc.blurb;
            range.innerHTML =
                '<span class="world-sky" style="background:linear-gradient(' + hexOf(rth.sky[0]) + ',' + hexOf(rth.sky[1]) + ')">' +
                '<canvas class="cc-map" data-course="range" data-hole="0"></canvas>' +
                '<span class="world-tag">Practice</span></span>' +
                '<span class="world-text"><span class="world-name">' + rc.name + '</span>' +
                '<span class="world-meta">Free practice</span></span>';
            range.addEventListener('click', function () {
                if (menuTaking) return;
                menuTaking = true;
                maybeAutoFullscreen();
                closeMenu();
                newRound('range');
            });
            host.appendChild(range);
            // The trick shots stand beside it: the range's advanced class.
            list.forEach(function (o, i) {
                if (o.key !== 'hoodoo') return;
                list.splice(i, 1);
                host.appendChild(pickCard(Object.assign({}, o, { tag: 'Advanced' })));
            });
        }
        list.forEach(function (o) {
            var sKey = (hasRealShelf && o.real) ? 'real' : o.group;
            if (shelved && sKey !== shelf) {
                shelf = sKey;
                var kind = shelf === 'real' ? G3.REAL_SHELF : G3.groupById(shelf), head = document.createElement('div');
                head.className = 'world-shelf';
                head.setAttribute('role', 'presentation');
                head.style.setProperty('--w-tint', kind.tint);
                head.innerHTML = '<b><span aria-hidden="true">' + kindIcon(kind.id, kind.icon) + '</span> ' + kind.name + '</b>' +
                    '<span>' + kind.blurb + '</span>';
                host.appendChild(head);
            }
            host.appendChild(pickCard(o));
        });
        $('menu-worlds-label').textContent = list.length + (list.length === 1 ? ' to play' : ' to play') +
            ' · pick one to see it';
        host.scrollTop = 0;
        return host.firstChild;
    }

    function cardCanvas(o) {
        var canvas = document.createElement('canvas');
        canvas.className = 'cc-map';
        if (o.real) {
            // A missing still can show the club flag without fetching terrain.
            canvas.width = 352;
            canvas.height = 220;
            G3.flag.card(canvas, o.key);
            G3.flag.whenFont(function () {
                if (canvas.isConnected) G3.flag.card(canvas, o.key);
            });
            return canvas;
        }
        canvas.dataset.course = o.key;
        canvas.dataset.hole = '0';
        return canvas;
    }

    // The grid uses baked views of real clubs and plans of made-up Long
    // courses. Only the detail page needs to load a club's ground.
    function cardPicture(o) {
        if (o.group !== 'long') return cardCanvas(o);
        var img = document.createElement('img');
        img.className = 'cc-map';
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.onerror = function () {
            if (!img.isConnected) return;
            var canvas = cardCanvas(o);
            img.replaceWith(canvas);
            if (!o.real) planWhenSeen(canvas);
        };
        img.src = 'assets/course-cards/' + o.key + '.webp?v=' + G3.VERSION;
        return img;
    }

    function pickCard(o) {
        var el = document.createElement('button');
        el.type = 'button';
        el.className = 'world' + (o.played ? '' : ' unfound') + (o.key === menuSuggest ? ' up-next' : '');
        el.setAttribute('role', 'listitem');
        el.style.setProperty('--w-tint', o.tint);
        el.title = o.blurb;
        el.innerHTML =
            '<span class="world-sky" style="background:linear-gradient(' + hexOf(o.th.sky[0]) + ',' + hexOf(o.th.sky[1]) + ')">' +
            '<span class="world-tag">' + o.tag + '</span>' + (o.quality ? qualityChip(o.quality) : '') + '</span>' +
            '<span class="world-text"><span class="world-name">' + o.name + '</span>' +
            '<span class="world-meta">' + (o.holes === 1 ? 'Par ' + o.par : o.holes + ' holes') +
            starPips(o.got, o.max) + '</span></span>';
        el.querySelector('.world-sky').prepend(cardPicture(o));
        el.addEventListener('click', function () {
            menuPick = o.key;
            drawCourses();
            drawPlans();
        });
        return el;
    }

    /* ── Real courses ────────────────────────────────────────────────────

       Real clubs, each traced from the ground (README → "Home Turf"),
       promoted on a card of their own under the two doors and picked from a
       map of Sweden (the owner, v1.409.0). The clubs are G3.REAL_CLUBS and
       the map is realmap.js; this is the card's words and the page.

       The clubs that have a real course, north first — the order the map is
       read in — each with its courses as pickables. A real course whose
       club is not on the list still shows, under "More real courses", with
       no pin: tests.html fails that, but the picker should not lose it. */
    function realClubs() {
        var byId = {}, out = [], loose = null;
        (G3.REAL_CLUBS || []).forEach(function (cl) {
            byId[cl.id] = { club: cl, courses: [], holes: 0, got: 0, max: 0, quality: 0, parts: cl.part ? [cl.part] : [] };
            out.push(byId[cl.id]);
        });
        /* A club with several eighteens, each its own ground file, is one
           tag: the others name the first as `of` (Landeryd; the owner found
           only Masters under "Landeryds GK"). */
        out = out.filter(function (e) {
            var home = byId[e.club.of];
            if (!home) return true;
            byId[e.club.id] = home;
            home.parts.push(e.club.part);
            return false;
        });
        pickables().forEach(function (o) {
            if (!o.real) return;
            var e = byId[o.course.club];
            if (!e) {
                if (!loose) loose = { club: { id: '', name: 'More real courses', place: '', region: '' }, courses: [], holes: 0, got: 0, max: 0, quality: 0 };
                e = loose;
            }
            e.courses.push(o);
            e.quality = Math.max(e.quality, o.quality);
            e.holes += o.holes;
            e.got += o.got;
            e.max += o.max;
        });
        out = out.filter(function (e) { return e.courses.length; });
        out.sort(function (a, b) { return b.club.lat - a.club.lat; });
        if (loose) out.push(loose);
        return out;
    }

    /* A real course's quality as an icon chip: 1 Raw scan (warning), 2
       Refined (4-point diamond), 3 Hand-tuned (star) (G3.REAL_QUALITY). */
    var QUALITY_ICONS = {
        1: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5L14.8 13.5H1.2L8 1.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 6v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="11.8" r="0.9" fill="currentColor"/></svg>',
        2: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5L10.3 5.7L14.5 8L10.3 10.3L8 14.5L5.7 10.3L1.5 8L5.7 5.7Z" fill="currentColor"/></svg>',
        3: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.4l2.05 4.25 4.65.65-3.38 3.25.82 4.65L8 11.95 3.86 14.2l.82-4.65L1.3 6.3l4.65-.65z" fill="currentColor"/></svg>'
    };
    function qualityChip(q, long) {
        var t = G3.REAL_QUALITY && G3.REAL_QUALITY[q];
        if (!t) return '';
        var icon = QUALITY_ICONS[q] || q;
        return '<i class="rq rq-' + q + '" title="' + t.name + ' (' + q + '/3)">' + icon + '</i>' +
            (long ? '<span class="rq-name">' + t.name + '</span>' : '');
    }

    function andList(names) {
        if (names.length <= 1) return names.join('');
        return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
    }

    var realEyeDrawn = false;
    function drawRealDoor() {
        var door = $('menu-real-door');
        if (!door) return;
        var clubs = realClubs(), pinned = clubs.filter(function (e) { return e.club.id; });
        door.hidden = !clubs.length;
        if (!clubs.length) return;
        door.style.setProperty('--cg-tint', G3.REAL_SHELF.tint);
        if (!realEyeDrawn && G3.realMap) {
            G3.realMap.mini($('menu-real-eye'), pinned.map(function (e) { return e.club; }));
            realEyeDrawn = true;
        }
        var names = pinned.map(function (e) { return e.club.name; });
        if (names.length > 3) names = names.slice(0, 2).concat([(names.length - 2) + ' more']);
        $('menu-real-sub').textContent = (names.length ? andList(names) + ', on' : 'Real clubs on') +
            ' their real ground from laser scans. Pick one on the map of Sweden.';
        var holes = 0, got = 0, max = 0, courses = 0;
        clubs.forEach(function (e) { holes += e.holes; got += e.got; max += e.max; courses += e.courses.length; });
        $('menu-real-meta').textContent = pinned.length + (pinned.length === 1 ? ' club' : ' clubs') + ' \u00b7 ' +
            courses + (courses === 1 ? ' course' : ' courses') + ' \u00b7 ' + holes + ' holes \u00b7 \u2605 ' + got + '/' + max;
    }

    function openRealMap() {
        menuReal = true;
        realSel = realClub = null;
        realQuery = '';
        menuPick = null;
        if (menuGroup === G3.SHUFFLE_GROUP.id) menuGroup = ALL_GROUP.id;
        var focus = drawCourses();
        drawPlans();
        menuTop();
        if (focus) { try { focus.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }

    // The dialog back to its top, as a page of its own opens in it.
    function menuTop() {
        var inner = $('menu').querySelector('.modal-inner');
        if (inner) inner.scrollTop = 0;
    }

    var realMapApi = null;
    // Typed without its dots and rings, "bastad" still finds Båstad.
    function plainText(t) {
        t = t.toLowerCase();
        return t.normalize ? t.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : t;
    }

    /* Which clubs the list shows: all, one area's, or the ones that match the
       search box. An area and a search never apply together: each clears the
       other. */
    function filterReal(id, query) {
        var host = $('menu-real'), clubs = 0, words = plainText(query).split(/\s+/).filter(Boolean);
        var all = id === null && !words.length;
        realSel = id;
        realQuery = query;
        if (realMapApi) realMapApi.select(id);
        [].forEach.call(host.querySelectorAll('.rm-club'), function (el) {
            var text = el.getAttribute('data-find');
            el.hidden = id !== null ? el.getAttribute('data-area') !== id
                : !words.every(function (w) { return text.indexOf(w) >= 0; });
            if (!el.hidden) clubs++;
        });
        [].forEach.call(host.querySelectorAll('.rm-area'), function (el) { el.hidden = !all; });
        host.classList.toggle('narrowed', !all);
        host.classList.toggle('searching', !!words.length);
        host.querySelector('.rm-list-name').textContent = id !== null ? id : all ? 'All clubs' : clubs ? 'Found' : 'No club found';
        host.querySelector('.rm-list-count').textContent = all || !clubs ? '' : clubs + (clubs === 1 ? ' club' : ' clubs');
        host.querySelector('.rm-all').hidden = all;
    }

    // Scrolls the dialog until `el` stands at its top.
    function menuScrollTo(el) {
        var inner = $('menu').querySelector('.modal-inner');
        var top = inner.scrollTop + el.getBoundingClientRect().top - inner.getBoundingClientRect().top - 10;
        inner.scrollTo({ top: Math.max(0, top), behavior: reducedMotion() ? 'auto' : 'smooth' });
    }

    function selectReal(id) {
        var host = $('menu-real'), list = host.querySelector('.rm-list'), panel = host.querySelector('.rm-panel');
        host.querySelector('.rm-search').value = '';
        filterReal(id, '');
        /* On a phone the clubs are under the map, so picking an area goes down
           to them (the owner, 2026-12-22). Beside the map they are in view. */
        if (id !== null && list.offsetTop >= panel.offsetTop + panel.offsetHeight) menuScrollTo(list);
    }

    /* What a course is called under its own club's name: "Tyresö Front 9" is
       "Front 9" there, "Sönnertorp 1–6" is "Holes 1–6", and a club's only
       course is "All 9 holes". `part` tells a club's eighteens apart. */
    function realCourseLabel(entry, o) {
        if (entry.courses.length === 1) return 'All ' + o.holes + ' holes';
        var m = /(Front|Back) \d+$/.exec(o.name), n = /\d+\u2013\d+$/.exec(o.name);
        var short = m ? m[0] : n ? 'Holes ' + n[0] : o.name;
        var club = entry.parts.length > 1 && G3.realClub(o.course.club);
        return (club && club.part && short !== o.name ? club.part + ' ' : '') + short;
    }

    /* The page: Back, a head, the map with a pin for every club and a tag for
       every area, and beside it (under it, on a phone) the clubs, each with a
       button for every course of it. An area's tag narrows the list to its
       clubs, and the search box to the ones that match. A course starts at once, on its first tee (the owner, v1.422.1:
       "many clicks to go into a real course map, perhaps skip one klick").

       No hole plans here: a plan is drawn from the club's ground, so
       scrolling the list fetched and built every club in the country (13
       files, stalls of seconds). Returns what focus should land on. */
    function drawRealMap() {
        var host = $('menu-real'), clubs = realClubs();
        host.innerHTML = '';
        host.style.setProperty('--cg-tint', G3.REAL_SHELF.tint);
        var back = document.createElement('button');
        back.type = 'button';
        back.className = 'linkish md-back';
        back.textContent = '\u2190 Back';
        back.addEventListener('click', function () {
            menuReal = false;
            drawCourses();
            drawPlans();
            var door = $('menu-real-door');
            if (door) { try { door.focus({ preventScroll: true }); } catch (e) { /* ignore */ } if (door.scrollIntoView) door.scrollIntoView({ block: 'center' }); }
        });
        host.appendChild(back);

        // The areas, in the clubs' order: north first.
        var areas = [], byName = {}, holes = 0, got = 0, max = 0, pinned = 0;
        clubs.forEach(function (e) {
            var name = e.club.region || e.club.name;
            if (!byName[name]) areas.push(byName[name] = { id: name, clubs: [] });
            byName[name].clubs.push(e);
            holes += e.holes; got += e.got; max += e.max;
            if (e.club.id) pinned++;
        });
        var head = document.createElement('div');
        head.className = 'rm-head';
        head.innerHTML = '<b class="rm-title">Real courses</b>' +
            '<span class="rm-sum">' + pinned + (pinned === 1 ? ' club' : ' clubs') + ' \u00b7 ' + holes + ' holes \u00b7 ' +
            '<b>\u2605 ' + got + '/' + max + '</b></span>' +
            '<span class="rm-legend">' + [2, 3].map(function (q) { return '<span>' + qualityChip(q, true) + '</span>'; }).join('') + '</span>';
        host.appendChild(head);

        var search = document.createElement('input');
        search.type = 'search';
        search.className = 'rm-search';
        search.placeholder = 'Search club, town or area';
        search.setAttribute('aria-label', 'Search club, town or area');
        search.setAttribute('enterkeyhint', 'search');
        search.autocomplete = 'off';
        search.spellcheck = false;
        search.addEventListener('input', function () {
            filterReal(null, search.value);
            if (search.value.trim()) menuScrollTo(search);
        });
        search.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') search.blur();     // puts a phone's keyboard away
            // The letters are for the box, not the game's own keys.
            if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation();
        });
        host.appendChild(search);

        var body = document.createElement('div');
        body.className = 'rm-body';
        var panel = document.createElement('div');
        panel.className = 'rm-panel';
        body.appendChild(panel);
        var list = document.createElement('div');
        list.className = 'rm-list';
        list.innerHTML = '<div class="rm-list-head"><b class="rm-list-name"></b><span class="rm-list-count"></span>' +
            '<button type="button" class="linkish rm-all">Show all</button></div>';
        list.querySelector('.rm-all').addEventListener('click', function () { selectReal(null); });
        body.appendChild(list);
        host.appendChild(body);

        areas.forEach(function (a) {
            var title = document.createElement('p');
            title.className = 'rm-area';
            title.textContent = a.id;
            list.appendChild(title);
            a.clubs.forEach(function (e) { list.appendChild(realClubCard(e, a.id)); });
        });

        realMapApi = G3.realMap ? G3.realMap.mount(panel, areas.map(function (a) {
            return { id: a.id, name: a.id, sub: a.clubs.length === 1 ? a.clubs[0].club.name : a.clubs.length + ' clubs',
                pins: a.clubs.map(function (e) { return e.club; }).filter(function (c) { return isFinite(c.lat); }) };
        }).filter(function (a) { return a.pins.length; }), {
            onSelect: function (id) { selectReal(id === realSel ? null : id); }
        }) : null;
        search.value = realQuery;
        filterReal(realSel, realQuery);
        return host.querySelector('.rm-tag') || back;
    }

    function realClubCard(e, area) {
        var sec = document.createElement('section');
        sec.className = 'rm-club';
        sec.setAttribute('data-area', area);
        sec.setAttribute('data-find', plainText([e.club.name, e.club.place, area].concat(e.courses.map(function (o) { return o.name; })).join(' ')));
        // Its name opens the club's page; its courses below tee off at once.
        var head = document.createElement(e.club.id ? 'button' : 'div');
        if (e.club.id) {
            head.type = 'button';
            head.setAttribute('data-club', e.club.id);
            head.addEventListener('click', function () { openRealClub(e.club.id); });
        }
        head.className = 'rm-club-head';
        head.innerHTML = '<b>' + qualityChip(e.quality) + e.club.name + '</b>' +
            '<i>\u2605 ' + e.got + '/' + e.max + '</i><span>' + e.club.place + '</span>' +
            (e.club.id ? '<em>About \u203a</em>' : '');
        sec.appendChild(head);
        var row = document.createElement('div');
        row.className = 'rm-courses';
        e.courses.forEach(function (o) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'rm-course';
            b.setAttribute('data-course', o.key);
            b.setAttribute('aria-label', 'Play ' + o.name + ', par ' + o.par + ', ' + o.got + ' of ' + o.max + ' stars');
            b.innerHTML = '<b>' + realCourseLabel(e, o) + '</b><small>Par ' + o.par +
                (e.courses.length > 1 ? ' \u00b7 <i>\u2605 ' + o.got + '/' + o.max + '</i>' : '') + '</small>';
            b.addEventListener('click', function () { takeCourse(o.key, 0); });
            row.appendChild(b);
        });
        sec.appendChild(row);
        return sec;
    }

    /* The link to give somebody (README → "Share links"). A chat app shows
       golf3d/<id>/ with the course's own name and picture; ?course=<id> only
       ever shows the game's. */
    function shareUrl(id) {
        var path = id === G3.daily.ID ? '?course=' + id : id + '/';
        return new URL(path, location.href.split(/[?#]/)[0]).href;
    }
    function shareCourse(id, name) {
        var url = shareUrl(id);
        function copy() {
            if (!navigator.clipboard || !navigator.clipboard.writeText) { toast(url); return; }
            navigator.clipboard.writeText(url).then(function () { toast('Link copied'); }, function () { toast(url); });
        }
        if (!navigator.share) { copy(); return; }
        navigator.share({ title: name + ' in Rift Golf', url: url }).catch(function (err) {
            // Closing the sheet is an answer, not a failure.
            if (!err || err.name !== 'AbortError') copy();
        });
    }
    /* A phone's own Share button sends the page's canonical address, so on a
       released real course that is the course's share link. */
    var gameCanonical = null;
    function syncCanonical() {
        var link = document.querySelector('link[rel="canonical"]'), c = state.course;
        if (!link) return;
        if (gameCanonical === null) gameCanonical = link.href;
        link.href = c.real && !hiddenRaw(c) && !demo ? gameCanonical + (c.hardOf || c.id) + '/' : gameCanonical;
    }

    function openRealClub(id) {
        realTop = $('menu').querySelector('.modal-inner').scrollTop;
        realClub = id;
        drawCourses();
        drawPlans();
        menuTop();
    }

    /* A club's page, one level down from the map (the owner, 2026-12-22): the
       real place in a few lines, its website, and each course to play from
       the first tee or, on the course's own page, from any hole. */
    function drawRealClub() {
        var host = $('menu-real'), id = realClub, note = (G3.CLUB_NOTES || {})[id];
        var e = realClubs().filter(function (k) { return k.club.id === id; })[0];
        if (!e) { realClub = null; return drawRealMap(); }
        if (G3.realMap) G3.realMap.unmount();
        realMapApi = null;
        host.innerHTML = '';
        host.classList.remove('narrowed', 'searching');
        host.style.setProperty('--cg-tint', G3.REAL_SHELF.tint);
        var back = document.createElement('button');
        back.type = 'button';
        back.className = 'linkish md-back';
        back.textContent = '\u2190 All clubs';
        back.addEventListener('click', function () {
            realClub = null;
            drawCourses();
            $('menu').querySelector('.modal-inner').scrollTop = realTop;
            var from = host.querySelector('.rm-club-head[data-club="' + id + '"]');
            if (from) from.focus({ preventScroll: true });
        });
        host.appendChild(back);

        var head = document.createElement('div');
        head.className = 'rm-head';
        head.innerHTML = '<b class="rm-title">' + e.club.name + '</b>' +
            '<span class="rm-sum">' + e.club.place + ' \u00b7 ' + e.club.region + ' \u00b7 <b>\u2605 ' + e.got + '/' + e.max + '</b></span>' +
            (note ? '<span class="rm-sum">' + note.facts + '</span>' : '');
        host.appendChild(head);
        var links = document.createElement('div');
        links.className = 'rm-links';
        if (note) {
            var about = document.createElement('p');
            about.className = 'rm-about';
            about.textContent = note.text;
            host.appendChild(about);
            if (note.building) {
                var wip = document.createElement('p');
                wip.className = 'rm-wip';
                wip.textContent = note.building;
                host.appendChild(wip);
            }
            var site = document.createElement('a');
            site.className = 'rm-site';
            site.href = note.site;
            site.target = '_blank';
            site.rel = 'noopener';
            site.textContent = 'Visit the club\u2019s website \u2197';
            links.appendChild(site);
        }
        var share = document.createElement('button');
        share.type = 'button';
        share.className = 'rm-site rm-share';
        share.textContent = 'Share this course';
        share.addEventListener('click', function () { shareCourse(e.courses[0].key, e.club.name); });
        links.appendChild(share);
        host.appendChild(links);

        // One map per ground, with the nines played on it: Landeryd has three.
        var grounds = [];
        e.courses.forEach(function (o) {
            var g = grounds.filter(function (k) { return k.id === o.course.club; })[0];
            if (!g) grounds.push(g = { id: o.course.club, courses: [] });
            g.courses.push(o);
        });
        grounds.forEach(function (g) {
            var box = document.createElement('div'), list = document.createElement('div');
            box.className = 'rm-ground';
            list.className = 'rm-play-list';
            box.appendChild(courseMap(g.id, e.club.name));
            g.courses.forEach(function (o) { list.appendChild(playCard(o)); });
            box.appendChild(list);
            host.appendChild(box);
        });
        return back;

        function playCard(o) {
            var card = document.createElement('section'), row = document.createElement('div');
            card.className = 'rm-club';
            card.innerHTML = '<div class="rm-club-head"><b>' + qualityChip(o.quality) + realCourseLabel(e, o) + '</b>' +
                '<i>\u2605 ' + o.got + '/' + o.max + '</i>' +
                '<span>Par ' + o.par + (o.best === null || o.best === undefined ? '' : ' \u00b7 Your best ' + o.best) + '</span></div>' +
                '<p class="rm-blurb">' + o.blurb + '</p>';
            row.className = 'rm-courses';
            [['Play', function () { takeCourse(o.key, 0); }],
                ['Choose a hole', function () { menuPick = o.key; drawCourses(); drawPlans(); menuTop(); }]].forEach(function (act, i) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'rm-course' + (i ? ' quiet' : '');
                b.setAttribute('aria-label', act[0] + ', ' + o.name);
                b.innerHTML = '<b>' + act[0] + '</b>';
                b.addEventListener('click', act[1]);
                row.appendChild(b);
            });
            card.appendChild(row);
            return card;
        }
    }

    /* The course from above, on its club's page: a ready-made drawing
       (maps/<ground>.svg, tools/bake-maps.mjs), fetched only when the page is
       opened. A tap picks the nearest hole, and the line under the map says
       what it is and starts there. Without the file the page does without. */
    var courseMaps = {};
    function courseMap(ground, clubName) {
        var fig = document.createElement('figure'), plate = document.createElement('div'), foot = document.createElement('figcaption');
        fig.className = 'cm';
        plate.className = 'cm-plate';
        foot.setAttribute('aria-live', 'polite');
        fig.appendChild(plate);
        fig.appendChild(foot);
        if (courseMaps[ground]) { show(courseMaps[ground]); return fig; }
        plate.classList.add('waiting');
        fetch('maps/' + ground + '.svg?v=' + G3.VERSION).then(function (r) {
            if (!r.ok) throw new Error(r.status);
            return r.text();
        }).then(function (svg) { courseMaps[ground] = svg; show(svg); }).catch(function () { fig.remove(); });
        return fig;

        function show(svg) {
            plate.classList.remove('waiting');
            plate.innerHTML = svg;
            var art = plate.querySelector('svg'), marks = [].slice.call(art.querySelectorAll('.cm-hole'));
            art.setAttribute('role', 'group');
            art.setAttribute('aria-label', 'Map of ' + clubName);
            foot.innerHTML = '<span>Tap a hole to start there. North is ' + (art.dataset.north === 'left' ? 'to the left' : 'up') + '.</span>';
            marks.forEach(function (m) {
                m.setAttribute('role', 'button');
                m.setAttribute('tabindex', '0');
                m.setAttribute('aria-label', 'Hole ' + m.dataset.n + ', par ' + m.dataset.par + ', ' + m.dataset.m + ' metres');
                m.addEventListener('keydown', function (ev) {
                    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(m); }
                });
            });
            // The numbers are smaller than a fingertip, so the nearest one within reach is meant.
            art.addEventListener('click', function (ev) {
                var best = null, reach = 40;
                marks.forEach(function (m) {
                    var b = m.getBoundingClientRect();
                    var d = Math.hypot(b.left + b.width / 2 - ev.clientX, b.top + b.height / 2 - ev.clientY);
                    if (d < reach) { reach = d; best = m; }
                });
                if (best) pick(best);
            });
            function pick(m) {
                marks.forEach(function (k) { k.classList.toggle('on', k === m); });
                foot.innerHTML = '<span><b>Hole ' + m.dataset.n + '</b> Par ' + m.dataset.par + ' \u00b7 ' + m.dataset.m + ' m</span>';
                var go = document.createElement('button');
                go.type = 'button';
                go.className = 'rm-course';
                go.innerHTML = '<b>Start here</b>';
                go.addEventListener('click', function () { takeCourse(m.dataset.course, +m.dataset.hole); });
                foot.appendChild(go);
            }
        }
    }

    /* One card's page. What it is and where, how you have done on it, every
       hole of it as a plan you can start on, and one large button that
       plays it. A tour hole has one plan; a course has six. Back is the
       grid it came from. */
    // The same course with harder flags (flags.js), once it has been finished.
    function drawFlags(o, save, host, before) {
        if (!G3.flags || !G3.flags.has(o.course)) return;
        var open = S.courseRecord(save, o.key).rounds > 0, best = S.courseRecord(save, G3.flags.PRE + o.key).best;
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'md-play md-flags';
        b.disabled = !open;
        b.innerHTML = '<b>Harder flags</b><span>' + (!open ? 'finish the course first' : best === null ? 'same holes, meaner pins' : 'best ' + best) + '</span>';
        b.addEventListener('click', function () { takeCourse(G3.flags.PRE + o.key); });
        host.insertBefore(b, before);
    }
    function drawDetail(key) {
        var o = pickable(key), host = $('menu-detail');
        host.innerHTML = '';
        if (!o) return null;
        var save = state && state.save ? state.save : S.load();
        host.style.setProperty('--cg-tint', o.tint);
        var back = document.createElement('button');
        back.type = 'button';
        back.className = 'linkish md-back';
        back.textContent = '← Back';
        back.addEventListener('click', function () { menuPick = null; drawCourses(); drawPlans(); });
        host.appendChild(back);

        var head = document.createElement('div');
        head.className = 'md-head';
        head.style.background = 'linear-gradient(' + hexOf(o.th.sky[0]) + ',' + hexOf(o.th.sky[1]) + ')';
        head.innerHTML = '<span class="world-tag">' + o.tag + '</span>' +
            (key === menuSuggest ? '<span class="world-new">up next</span>' : '') +
            '<span class="md-title"><b>' + o.name + '</b>' +
            (o.where ? '<span>in ' + o.where + (o.sculpted ? ' · on its own ground' : '') + '</span>' : '') + '</span>';
        host.appendChild(head);

        var blurb = document.createElement('p');
        blurb.className = 'md-blurb';
        blurb.textContent = o.blurb;
        host.appendChild(blurb);
        if (o.quality && G3.REAL_QUALITY[o.quality]) {
            var qual = document.createElement('p');
            qual.className = 'md-quality';
            qual.innerHTML = qualityChip(o.quality, true) + '<span>' + G3.REAL_QUALITY[o.quality].blurb + '</span>';
            host.appendChild(qual);
        }

        var stats = document.createElement('div');
        stats.className = 'md-stats';
        stats.innerHTML =
            '<span><b>' + o.holes + '</b>' + (o.holes === 1 ? 'hole' : 'holes') + '</span>' +
            '<span><b>' + o.par + '</b>par</span>' +
            '<span><b>' + (o.best === null || o.best === undefined ? '—' : o.best) + '</b>best</span>' +
            '<span><b class="md-gold">★ ' + o.got + '/' + o.max + '</b>stars</span>';
        host.appendChild(stats);
        if (G3.finder && G3.finder.where(o.key) >= 0) {
            var lost = document.createElement('p');
            lost.className = 'sh-label md-lost';
            lost.textContent = G3.finder.has(save, o.key) ? 'Hidden ball found' : 'A ball is hidden here. Look round, and tap it';
            host.appendChild(lost);
        }

        // Its holes are drawn from the ground, so the page comes back for them.
        if (!G3.clubReady(o.course)) {
            var wait = document.createElement('p');
            wait.className = 'sh-label';
            wait.textContent = 'Fetching the holes\u2026';
            host.appendChild(wait);
            G3.loadClub(o.course, function (ok) {
                if (menuPick !== key) return;
                if (ok) { drawDetail(key); drawPlans(); } else wait.textContent = 'Could not fetch the holes. Check the connection.';
            });
            var play = document.createElement('button');
            play.type = 'button';
            play.className = 'md-play';
            play.innerHTML = '<b>Play</b><span>from hole 1</span>';
            play.addEventListener('click', function () { takeCourse(o.key); });
            host.insertBefore(play, wait);
            drawFlags(o, save, host, wait);
            return play;
        }

        var strip = document.createElement('div');
        strip.className = 'cc-holes' + (o.holes === 1 ? ' one' : '');
        var shape = 0;
        o.course.holes.forEach(function (hole) {
            // The plan's own frame (minimap.extent), which on a shared estate is the hole, not the property.
            if (G3.minimap && G3.minimap.aspect) { shape += G3.minimap.aspect(hole, 0.01, 100); return; }
            var b = hole.bounds;
            shape += (b.maxX - b.minX) / Math.max(0.001, b.maxZ - b.minZ);
        });
        // The cells take the course's own proportions (a lane is tall, a
        // links hole nearly square), averaged and clamped.
        strip.style.setProperty('--cc-shape', Math.max(0.4, Math.min(1.5, shape / o.holes)).toFixed(3));
        o.course.holes.forEach(function (hole, i) {
            var cell = document.createElement('button');
            cell.type = 'button';
            cell.className = 'cc-hole';
            var hr = S.holeRecord(save, o.key, i);
            cell.title = hole.name + ' — par ' + hole.par +
                (hr.plays ? ' · ' + hr.stars + (hr.stars === 1 ? ' star' : ' stars') : ' · not played yet');
            cell.innerHTML =
                '<canvas class="cc-map" data-course="' + o.key + '" data-hole="' + i + '"></canvas>' +
                '<span class="cc-num">' + (i + 1) + '</span>' +
                '<span class="cc-par">' + hole.par + '</span>' +
                (hr.plays ? '<span class="cc-stars" aria-hidden="true">' + S.starText(hr.stars) + '</span>' : '');
            cell.addEventListener('click', function () { takeCourse(o.key, i); });
            strip.appendChild(cell);
        });
        if (o.holes > 1) {
            var hint = document.createElement('p');
            hint.className = 'sh-label';
            hint.textContent = 'Or start on a hole';
            host.appendChild(hint);
        }
        host.appendChild(strip);

        var go = document.createElement('button');
        go.type = 'button';
        go.className = 'md-play';
        go.innerHTML = '<b>Play</b><span>' + (o.holes === 1 ? o.name : 'from hole 1') + '</span>';
        go.addEventListener('click', function () { takeCourse(o.key); });
        host.insertBefore(go, o.holes > 1 ? host.querySelector('.sh-label:not(.md-lost)') : strip);
        drawFlags(o, save, host, go.nextSibling);
        return go;
    }

    function syncLive() {
        var on = R.liveWanted, el = $('btn-live');
        if (el) {
            el.classList.toggle('on', on);
            el.setAttribute('aria-pressed', on ? 'true' : 'false');
        }
        syncQuality();
    }

    function takeEndless() {
        if (menuTaking) return;
        maybeAutoFullscreen();
        menuTaking = true;
        newEndless();
    }
    // Endless's line in the picker, with how far this save has ridden.
    function drawEndless() {
        var el = $('menu-endless-sub');
        if (!el) return;
        var n = G3.PORTAL_INDEX ? G3.PORTAL_INDEX.length : 0, st = endlessStats(), seen = st.worlds ? Object.keys(st.worlds).length : 0;
        // Kept to the Multiverse card's three lines beside it (the owner, v1.355.0).
        el.textContent = seen
            ? (st.best ? 'Longest run ' + st.best + (st.best === 1 ? ' hole. ' : ' holes. ') : 'Make ' + G3.endless.RUN.START + ' strokes last. ') + seen + '\u00a0of\u00a0' + n + ' worlds seen.'
            : 'Made-up mini golf through ' + n + ' worlds. Make ' + G3.endless.RUN.START + ' strokes last.';
    }

    function takeJourney() {
        if (menuTaking) return;
        maybeAutoFullscreen();
        if (journeyWaiting()) { closeMenu(); return; }
        menuTaking = true;
        newJourney();
    }

    /* The tabs. Each carries the group's mark, its name and how many courses
       are filed under it, and the one holding the course on offer carries a
       dot as well — so a player who has just finished the last mini golf course
       can see that what is up next is behind another tab, which is the one
       thing a filtered list can hide from you.

       The last tab on the row is the draw, and it is a tab because it is a way
       of getting a course, which is what this dialog is a row of: it used to
       be a block pinned under whichever list happened to be open, which read
       as an appendix to mini golf when mini golf was the tab you were on. Its
       count is what the current mode could hand you right now rather than a
       shelf it is filed under, and its panel is `#shuffle` rather than
       `#menu-list` — the two swap places, so exactly one is ever on screen. */
    function drawTabs() {
        var host = $('menu-tabs');
        host.innerHTML = '';
        host.appendChild(menuTab(ALL_GROUP, G3.portals.WORLDS.length +
            G3.COURSES.filter(function (c) { return !c.playtest; }).length, 'menu-worlds-panel'));
        host.appendChild(menuTab(WORLDS_GROUP, G3.portals.WORLDS.length, 'menu-worlds-panel'));
        G3.COURSE_TABS.forEach(function (tab) {
            var n = 0;
            tab.kinds.forEach(function (k) { n += G3.coursesInGroup(k).length; });
            if (!n) return;
            host.appendChild(menuTab(tab, n, 'menu-list'));
        });

        var g = openTab();
        $('menu-tab-blurb').textContent = g.blurb;
        /* The list keeps the last kind's colour even while the draw is the tab
           on screen: it is hidden, not recoloured, and a tab switch back should
           not have to repaint it. The draw's panel owns its own, which is also
           the fallback every tinted rule in this dialog resolves against —
           see style.css, `#menu .modal-inner`. */
        if (g.id !== G3.SHUFFLE_GROUP.id && g !== WORLDS_GROUP && g !== ALL_GROUP) $('menu-list').style.setProperty('--cg-tint', g.tint);
        $('shuffle').style.setProperty('--cg-tint', G3.SHUFFLE_GROUP.tint);
    }

    /* Whichever of the five is open — a kind of golf, or the draw. */
    function openTab() {
        if (menuGroup === G3.SHUFFLE_GROUP.id) return G3.SHUFFLE_GROUP;
        if (menuGroup === WORLDS_GROUP.id) return WORLDS_GROUP;
        if (menuGroup === ALL_GROUP.id) return ALL_GROUP;
        var g = G3.COURSE_TABS.filter(function (x) { return x.id === menuGroup; })[0];
        return g || G3.COURSE_TABS[0];
    }

    /* One tab, dressed out of the four fields every group and the draw both
       have. `panel` is the id of what it shows, so the tab and the thing it
       opens are named in one place. */
    function menuTab(group, count, panel) {
        var on = group.id === menuGroup;
        var tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'menu-tab' + (on ? ' on' : '') +
            (group.id === G3.SHUFFLE_GROUP.id ? ' menu-tab-draw' : '');
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        tab.setAttribute('aria-controls', panel);
        tab.title = group.name;
        tab.style.setProperty('--cg-tint', group.tint);
        tab.innerHTML =
            '<span class="mt-icon" aria-hidden="true">' + kindIcon(group.id, group.icon) + '</span>' +
            '<span class="mt-name">' + group.name + '</span>' +
            '<span class="mt-count">' + count + '</span>' +
            (menuSuggest && tabOf(menuSuggest) === group.id && !on
                ? '<span class="mt-dot" title="up next"></span>' : '');
        tab.addEventListener('click', function () {
            if (menuGroup === group.id && !menuPick) return;
            menuGroup = group.id;
            menuPick = null;
            // "Same kind" means the kind you are looking at, so the draw and
            // its counts move with the tabs — and the draw's own tab, which is
            // not a kind, leaves that pointing where it last was.
            // A tab of two kinds keeps the one you were on if it is one of them.
            if (group.kinds && group.kinds.indexOf(menuKind) < 0) menuKind = group.kinds[0];
            if (group === WORLDS_GROUP) menuKind = WORLDS_GROUP.id;
            drawShuffle();
            drawTabs();
            drawCourses();
            drawPlans();
        });
        return tab;
    }

    /* What is under the tabs. One of three things is ever on screen: the
       grid of the open tab, the page of the card picked from it, or — from
       the cog on the Surprise me tile — what it draws from.
       Returns what focus should land on. */
    function drawCourses() {
        var onDraw = menuGroup === G3.SHUFFLE_GROUP.id;
        // A card's page, or the Real courses page, has the dialog to itself.
        var page = (!!menuPick || menuReal) && !onDraw, onReal = menuReal && !menuPick && !onDraw;
        $('menu-draw-settings').setAttribute('aria-expanded', onDraw ? 'true' : 'false');
        $('menu-list').hidden = true;
        $('shuffle').hidden = !onDraw;
        $('menu-worlds-panel').hidden = onDraw || page;
        $('menu-detail').hidden = onDraw || !menuPick;
        if ($('menu-real')) $('menu-real').hidden = !onReal;
        $('menu-tabs').hidden = page;
        $('menu-tab-blurb').hidden = page;
        $('menu-sec-pick').hidden = page;
        $('menu-mine').hidden = page;
        $('menu-featured').hidden = page;
        if ($('menu-dash')) $('menu-dash').hidden = page;
        if ($('menu-new')) $('menu-new').hidden = menuAnyHolePlayed || page;
        if (!onReal && realMapApi) {
            $('menu-real').innerHTML = '';
            realMapApi = null;
            if (G3.realMap) G3.realMap.unmount();
        }
        if (onDraw) return $('shuffle-go');
        if (menuPick) { $('menu-worlds').innerHTML = ''; return drawDetail(menuPick); }
        $('menu-detail').innerHTML = '';
        if (onReal) { $('menu-worlds').innerHTML = ''; return realClub ? drawRealClub() : drawRealMap(); }
        return drawGrid(menuGroup);
    }

    /* Drawn after the modal is up, so the canvases have a laid-out size to be
       measured against — and one frame later, so the picker appears at once
       rather than after a screen of plans has been rasterised. Only what is
       on screen has canvases at all: the grid or one card's page. */
    var drawPlansGen = 0;
    /* A real or unbuilt lazy course's card fetches/builds its ground to draw
       its plan only once the card approaches the viewport, and drains through
       an 8 ms per-frame queue so scrolling fast never stalls on several cards
       at once. */
    var planEyes = null;
    var planQueue = [];
    var planDraining = false;
    function drainPlanQueue() {
        if (planDraining) return;
        planDraining = true;
        requestAnimationFrame(function () {
            planDraining = false;
            var t0 = performance.now();
            while (planQueue.length) {
                var c = planQueue.shift();
                if (!c.isConnected || !c.clientWidth) continue;
                var id = c.getAttribute('data-course');
                G3.minimap.into(c, id, parseInt(c.getAttribute('data-hole'), 10));
                if (performance.now() - t0 > 8) {
                    drainPlanQueue();
                    return;
                }
            }
        });
    }
    function drawFetched(c) {
        var id = c.getAttribute('data-course');
        var course = G3.courseById(id);
        if (!G3.clubReady(course)) {
            G3.loadClub(course, function (ok) {
                if (ok && c.isConnected && c.clientWidth) {
                    planQueue.push(c);
                    drainPlanQueue();
                }
            });
            return;
        }
        planQueue.push(c);
        drainPlanQueue();
    }
    function planWhenSeen(c) {
        if (!window.IntersectionObserver) { drawFetched(c); return; }
        if (!planEyes) planEyes = new IntersectionObserver(function (seen) {
            seen.forEach(function (e) {
                if (!e.isIntersecting) return;
                planEyes.unobserve(e.target);
                drawFetched(e.target);
            });
        }, { rootMargin: '220px' });
        planEyes.observe(c);
    }
    function drawPlans() {
        if (!G3.minimap) return;
        var gen = ++drawPlansGen;
        // Discard observations of cards replaced by a tab or page change.
        if (planEyes) planEyes.disconnect();
        planQueue.length = 0;
        requestAnimationFrame(function () {
            if (gen !== drawPlansGen) return;
            var cells = $('menu').querySelectorAll('canvas[data-course]'), k = 0;
            function step() {
                if (gen !== drawPlansGen) return;
                var t0 = performance.now();
                while (k < cells.length) {
                    var c = cells[k++];
                    if (!c.clientWidth) continue;
                    var id = c.getAttribute('data-course');
                    var course = G3.courseById(id);
                    if (!G3.clubReady(course) || (G3.courseBuilt && !G3.courseBuilt(course))) {
                        planWhenSeen(c);
                        continue;
                    }
                    G3.minimap.into(c, id, parseInt(c.getAttribute('data-hole'), 10));
                    if (performance.now() - t0 > 8) {
                        requestAnimationFrame(step);
                        return;
                    }
                }
            }
            step();
        });
    }

    /* What a club that went live early says about itself: on its page, on both
       loading screens and once on the first tee. '' for a finished one. */
    function realWip(course) {
        var note = course && course.real && (G3.CLUB_NOTES || {})[course.club];
        return note && note.building || '';
    }
    function showWip(el, course) {
        el.textContent = realWip(course);
        el.hidden = !el.textContent;
    }
    var wipSaid = {};
    function sayWip() {
        var course = state && state.course;
        if (!realWip(course) || wipSaid[course.club] || demo) return;
        wipSaid[course.club] = true;
        toast('Early version. This course is still being built.', '', 6000);
    }

    /* Every way out of the course picker goes through here, so the latch is set
       in one place rather than at each of the two kinds of button. */
    function takeCourse(id, hole) {
        if (menuTaking) return;
        menuTaking = true;
        maybeAutoFullscreen();
        var course = G3.courseById(id);
        if (!course.real) { newRound(id, hole); return; }

        var portal = $('tee-trip'), club = G3.realClub(course.club);
        $('trip-title').textContent = course.name;
        $('trip-place').textContent = [club && club.region, G3.holeCount(course) + ' holes',
            'Par ' + G3.coursePar(course)].filter(Boolean).join(' · ');
        showWip($('trip-wip'), course);
        tripStep(1, 'Laying the turf');
        // Not showModal: going fullscreen (above) lands after it in the top
        // layer, and the page then covers the dialog for the whole load.
        portal.show();
        // Give the compositor a frame before building even a cached course.
        if (G3.clubReady(course)) shapeTrip(course, hole);
        else afterPaint(function () { newRound(id, hole); });
    }

    /* The patch of course on screen on the way to a real one (#tee-trip) is
       furnished in the order the load goes: the turf, water and sand while
       the ground is fetched, the stones while the holes are laid out on it,
       and the trees and the flag while the scene is built. The last two hold
       the main thread, so each step is painted before its work starts and its
       props come in on the compositor. */
    function afterPaint(fn) {
        requestAnimationFrame(function () { requestAnimationFrame(fn); });
    }
    function tripStep(step, text) {
        $('tee-trip').setAttribute('data-step', step);
        $('trip-status').textContent = text;
    }
    function shapeTrip(course, hole) {
        var ask = roundAsk;
        function next(step, text, work) {
            tripStep(step, text);
            afterPaint(function () { if (ask === roundAsk) work(); });
        }
        function plant() {
            next(3, 'Planting the trees', function () { newRound(course.id, hole); });
        }
        if (G3.courseBuilt(course)) { plant(); return; }
        next(2, 'Placing the stones', function () {
            void course.holes;          // laid out on first read
            plant();
        });
    }

    /* ── shuffle ─────────────────────────────────────────────────────────

       The picker's other button, and the mode behind it. `courses.js` owns the
       draw — which courses a mode is allowed to hand you and what it falls
       back to when that set is empty — and everything here is the two settings
       that survive a reload plus the wording of one button.

       The mode is remembered whether or not shuffle is on, because the same
       mode is what the "Surprise me" button draws under: turning the switch
       off should stop the game choosing for you, not forget how you liked it
       chosen. */

    var shuffleMode = G3.SHUFFLE_MODES[0].id;
    var shuffleOn = false;
    /* Which kinds of golf the draw is *not* allowed to reach for, as a set of
       group ids. Empty is every kind, which is the default — see
       CONFIG.SHUFFLE_SKIP_KEY for why this is stored the way round it is. */
    var shuffleSkip = {};

    function loadShuffle() {
        try {
            shuffleOn = localStorage.getItem(C.SHUFFLE_KEY) === '1';
            var m = localStorage.getItem(C.SHUFFLE_MODE_KEY);
            if (m) shuffleMode = G3.shuffleModeById(m).id;
            var skip = localStorage.getItem(C.SHUFFLE_SKIP_KEY);
            shuffleSkip = {};
            if (skip) {
                skip.split(',').forEach(function (id) {
                    // Only ids a group still answers to: a renamed or retired
                    // group left in a save file would otherwise be a tick
                    // nothing on screen can ever untick.
                    if (G3.drawKindById(id)) shuffleSkip[id] = true;
                });
            }
        } catch (e) { /* storage off: the defaults above are the answer */ }
    }

    function saveShuffle() {
        try {
            localStorage.setItem(C.SHUFFLE_KEY, shuffleOn ? '1' : '0');
            localStorage.setItem(C.SHUFFLE_MODE_KEY, shuffleMode);
            localStorage.setItem(C.SHUFFLE_SKIP_KEY, Object.keys(shuffleSkip).join(','));
        } catch (e) { /* ignore */ }
    }

    // The other side of the same set: what the draw *may* use, which is what
    // courses.js asks for.
    function shuffleKindIds() {
        return G3.drawKindList().filter(function (g) { return !shuffleSkip[g.id]; })
            .map(function (g) { return g.id; });
    }

    /* What a draw made right now would be made out of. The kind "same kind"
       means is `menuKind`: inside the picker that is the last kind tab you
       opened, so switching tabs re-aims the button — anywhere else, and on the
       draw's own tab before you have touched another, it is the kind of the
       course you are standing on.

       `kinds` is the other one, and it does not move with the tabs: it is the
       row of ticks under the modes, and it holds for every mode and every
       draw the game makes for a player — the button, the end of a shuffled
       round, and `?course=random`. */
    function shuffleOpts() {
        return {
            mode: shuffleMode,
            from: state && state.course ? state.course.id : null,
            group: menuKind || (state && state.course ? drawKindOf(state.course.id) : null),
            kinds: shuffleKindIds(),
            save: state ? state.save : null
        };
    }

    /* The draw's own tab: one chip per mode carrying how many courses it can
       actually offer, and a line under the button saying what is about to
       happen. The count is what makes the modes worth reading — "New to you ·
       3" is a reason to press it and "· 0" is why the line below then says the
       net has been widened.

       Redrawn before `drawTabs` wherever both run, because the tab's own count
       is the same draw and would otherwise be one press behind the chips. */
    function drawShuffle() {
        var opts = shuffleOpts();
        var host = $('shuffle-modes');
        host.innerHTML = '';
        G3.SHUFFLE_MODES.forEach(function (mode) {
            var on = mode.id === shuffleMode;
            var chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'sh-mode' + (on ? ' on' : '');
            /* One of four, not four independent switches: a radio says that
               and `aria-pressed` says the opposite. */
            chip.setAttribute('role', 'radio');
            chip.setAttribute('aria-checked', on ? 'true' : 'false');
            /* Every field of `opts` and one of them replaced. A count in this
               panel has to be made out of the same draw the button will
               make, and a hand-listed subset of the options is a second copy
               of that list — which is how these four spent an afternoon
               saying 14 while the tab beside them, built out of the whole of
               `opts`, said 6. If you add an option to a draw, it belongs
               here in the same breath. */
            var draw = G3.shuffleDraw({
                mode: mode.id,
                from: opts.from,
                group: opts.group,
                kinds: opts.kinds,
                save: opts.save
            });
            chip.innerHTML =
                '<span class="sh-mode-icon" aria-hidden="true">' + kindIcon(mode.id, mode.icon) + '</span>' +
                '<span class="sh-mode-name">' + mode.name + '</span>' +
                '<span class="sh-mode-n">' + drawCount(draw.courses) + '</span>' +
                '<span class="sh-mode-says">' + modeSays(mode, draw, opts.group) + '</span>';
            chip.addEventListener('click', function () {
                if (shuffleMode === mode.id) return;
                shuffleMode = mode.id;
                saveShuffle();
                drawShuffle();
                drawTabs();
            });
            host.appendChild(chip);
        });

        /* The line under the button is not a fifth description — the four
           above it are the descriptions now, and the count of what the picked
           one offers is on the picked one. This says the only thing about the
           button a player cannot see coming: there is no list and no second
           press, the course just loads. */
        $('shuffle-sub').textContent = 'Loads a course straight away \u2014 no list, no second tap.';

        drawKinds(opts);

        /* The tile on the front page says what it is about to do: the
           preset, and the kinds if they have been narrowed. It used to be a
           fixed sentence describing the one way the draw used to work. */
        var mode = G3.shuffleModeById(shuffleMode);
        var kinds = G3.shuffleKinds(shuffleKindIds());
        var front = $('menu-surprise') && $('menu-surprise').querySelector('.sh-sub');
        if (front) {
            front.textContent = mode.name + ': ' + mode.blurb.charAt(0).toLowerCase() + mode.blurb.slice(1) +
                (kinds.length && kinds.length < G3.drawKindList().length
                    ? ' ' + kindNames(kinds).charAt(0).toUpperCase() + kindNames(kinds).slice(1) + ' only.' : '');
        }

        /* Named on the element as well as in it: the words beside the toggle
           are display:none on a phone, which takes them out of the
           accessibility tree with them. */
        var keep = $('shuffle-keep');
        var keepSays = shuffleOn
            ? 'Shuffling every round. Press to stop.'
            : 'Draw the next course at the end of every round';
        keep.setAttribute('aria-checked', shuffleOn ? 'true' : 'false');
        keep.setAttribute('aria-label', keepSays);
        keep.title = keepSays;
    }

    /* What one option says about itself, on the option.

       A mode that has run out has run out *because of something the player
       did*, and the sentence saying so replaces the description rather than
       joining it: "only courses you have never finished" is no longer true of
       what this button would draw, and a count of 14 beside it would be a
       flat contradiction. The wording of both is in `courses.js` beside the
       mode; this picks which one is true right now. */
    function modeSays(mode, draw, group) {
        if (draw.eased) return mode.eased;
        var g = mode.blurbKind ? G3.drawKindById(group) : null;
        return mode.blurb + (g ? ' ' + mode.blurbKind.replace('%s', g.name.toLowerCase()) : '');
    }

    /* ── which kinds the draw may reach for ──────────────────────────────

       One tick per kind of golf, under the four modes. It is a different
       question from the mode above it and it is asked separately for that
       reason: a mode narrows by what you have played, and this narrows by
       what the courses *are*. Somebody who bounces off crazy golf does not
       want it drawn on any mode, and should be able to say so once rather
       than re-reading the reveal every time it comes up.

       Ticks rather than a fifth mode, because they are not one of a set: any
       two of them, or three, is a sensible answer. They carry the same mark,
       name and count the tabs at the top of this dialog carry, and each keeps
       its own group's colour — so a lit chip and the tab it corresponds to
       are recognisably the same shelf.

       Untick everything and the draw does not die: `shuffleDraw` widens back
       to every kind and says it had to, which the line under the row prints.
       That is the same bargain the modes make, and it is why the row does not
       have to refuse the last press — a tick you cannot untick is worse than
       one that tells you what it did. */
    function drawKinds(opts) {
        var host = $('shuffle-kinds');
        host.innerHTML = '';
        var pool = G3.drawPool();
        G3.drawKindList().forEach(function (group) {
            var courses = pool.filter(function (c) { return c.group === group.id; });
            // A group with nothing filed under it is not a choice — the tabs
            // skip it for the same reason.
            if (!courses.length) return;
            var on = !shuffleSkip[group.id];
            var chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'sh-kind' + (on ? ' on' : '');
            chip.setAttribute('role', 'checkbox');
            chip.setAttribute('aria-checked', on ? 'true' : 'false');
            chip.style.setProperty('--cg-tint', group.tint);
            chip.title = on
                ? group.name + ' is in the draw. Press to leave it out.'
                : group.name + ' is left out. Press to put it back in.';
            chip.innerHTML =
                '<span class="sk-icon" aria-hidden="true">' + kindIcon(group.id, group.icon) + '</span>' +
                '<span class="sk-name">' + group.name + '</span>' +
                '<span class="sk-n">' + courses.length + '</span>';
            chip.addEventListener('click', function () {
                if (shuffleSkip[group.id]) delete shuffleSkip[group.id];
                else shuffleSkip[group.id] = true;
                saveShuffle();
                // Both, and in this order: every count in the panel and the
                // one on the draw's tab is made out of this set, so a tick
                // that repainted only itself would leave five numbers stale.
                drawShuffle();
                drawTabs();
            });
            host.appendChild(chip);
        });
        $('shuffle-kinds-says').textContent = kindsSay(G3.shuffleDraw(opts));
    }

    /* What the row of ticks has actually left the draw, in a sentence.

       Three states and they are genuinely different: everything is in, some
       of it is, or the ticks have ruled out so much that the draw could not
       honour them and widened. The last one is the one worth words — a
       player who has just unticked their fourth kind needs to be told that
       the button did not stop working, and why. */
    function kindsSay(draw) {
        var kinds = G3.shuffleKinds(shuffleKindIds());
        if (!kinds.length) {
            return 'Nothing is ticked, so the draw is back to every kind. ' +
                'Tick the ones you want it to reach for.';
        }
        if (kinds.length === G3.drawKindList().length) return 'Every kind is in the draw.';
        var said = kindNames(kinds);
        /* Ticked, and still nothing to draw: the one kind left is the one
           course you are standing on. It cannot happen with seventeen courses
           filed three and four to a shelf, and it is one sentence — the
           alternative is a line claiming a draw the button is not making. */
        if (draw.widened) {
            return 'There is nothing but this course under ' + said +
                ', so the draw is back to every kind.';
        }
        return 'Drawing from ' + said + ' only.';
    }

    // "worlds, classic and long game", for a sentence.
    function kindNames(kinds) {
        var names = kinds.map(function (g) { return g.name.toLowerCase(); });
        var last = names.pop();
        return names.length ? names.join(', ') + ' and ' + last : last;
    }

    /* How much a draw holds, with nouns: the worlds and the courses are
       different sizes of thing — one hole against six — so they are counted
       apart rather than added into one number that is neither. */
    function drawCount(list) {
        var w = 0, c = 0;
        list.forEach(function (x) { if (x.isWorld) w++; else c++; });
        var out = [];
        if (w) out.push(w + (w === 1 ? ' world' : ' worlds'));
        if (c || !w) out.push(c + (c === 1 ? ' course' : ' courses'));
        return out.join(' \u00b7 ');
    }

    /* The three showcase buttons, one per G3.SHOWCASE_KINDS entry, each
       with its stars so far across what it deals from and your best against
       par. The button's id is the kind's own with `menu-` in front. */
    function showcaseButton(id) { return 'menu-' + id; }

    function drawShowcase() {
        var save = state && state.save ? state.save : S.load();
        G3.SHOWCASE_KINDS.forEach(function (kind) {
            var btn = $(showcaseButton(kind.id));
            if (!btn) return;
            var rec = S.courseRecord(save, kind.id);
            var stars = S.totalStars(save, G3.COURSES.filter(function (c) {
                return !c.playtest && (!kind.groups || kind.groups.indexOf(c.group) >= 0);
            }));
            /* "Holes without stars first" is said once, over all three
               (the Quick rounds heading), rather than on every tile. */
            btn.querySelector('.sh-sub').textContent = kind.blurb +
                (rec.best === null ? '' : ' Your best: ' + S.formatVsPar(rec.bestVsPar) + '.');
            var count = btn.querySelector('.sh-stars');
            if (count) count.textContent = '\u2605 ' + stars.got + '/' + stars.max;
        });
    }

    /* A kind's own line: how far along it is and the course a press plays
       (courses.js → questProgress). A tile each under "One kind at a time",
       and the button under the Real courses door. */
    function drawQuest() {
        var save = state && state.save ? state.save : S.load();
        G3.COURSE_GROUPS.concat([G3.REAL_SHELF]).forEach(function (g) {
            var btn = $('menu-quest-' + g.id);
            if (!btn) return;
            var q = G3.questProgress(save, g.id);
            btn.querySelector('.sh-sub').textContent = q.complete
                ? 'All ' + q.total + ' done — again from ' + q.next.name + '.'
                : (q.done ? 'Next: ' : 'Start: ') + q.next.name + '.';
            btn.querySelector('.sh-short').textContent = q.complete ? 'All done ✓' : q.next.name;
            btn.querySelector('.sh-stars').textContent = q.done + '/' + q.total + ' courses';
        });
    }

    function takeQuest(group) {
        takeCourse(G3.questProgress(state && state.save ? state.save : S.load(), group).next.id);
    }

    /* ── the main quest: everything, in order (quest.js) ────────────────

       What is next on the road: the first stage not done, or once every one
       is, Mastery's pick — the course or leg with the smallest share of its
       stars. `avoid` keeps Mastery from handing back the one just played. */
    function questNext(avoid) {
        var Q = G3.quest;
        if (!Q) return null;
        var st = Q.status();
        if (!st.complete) return { stage: st.next, status: st, mastery: false };
        var pick = Q.masteryPick(state && state.save ? state.save : S.load(), avoid);
        return pick ? { stage: pick.stage, status: st, mastery: true, pick: pick } : null;
    }

    // Start a stage: a course, a leg of worlds or a Challenge round.
    function takeQuestStage(next) {
        if (!next || menuTaking) return;
        menuTaking = true;
        maybeAutoFullscreen();
        var stage = next.stage;
        pendingQuest = { key: stage.key, mastery: !!next.mastery, index: stage.index };
        if (stage.worlds) {
            G3.JOURNEY = G3.portals.leg(stage.worlds);
            newRound('portals');
        } else if (stage.kind === 'challenge') {
            newChallenge();
        } else {
            // takeCourse, for the card a real course is fetched behind.
            menuTaking = false;
            takeCourse(stage.course);
        }
    }
    function takeQuestNext() { takeQuestStage(questNext(state && state.quest ? state.quest.key : null)); }

    /* A quest round finished and recorded: its stage is done (or, in
       Mastery, bettered), and the card is told what changed. */
    function noteQuest(res) {
        var q = state.quest, holes = state.course.holes, stars = 0;
        holes.forEach(function (h, i) { stars += S.stars(state.scores[i], h.par); });
        var before = G3.quest.status();
        G3.quest.finish(q.key, { vsPar: res.totals.vsPar, strokes: res.totals.strokes, stars: stars,
            max: holes.length * 3, mastery: q.mastery });
        var after = G3.quest.status();
        return { stage: G3.quest.byKey(q.key), mastery: q.mastery, stars: stars, max: holes.length * 3,
            before: before, after: after, finished: !before.complete && after.complete };
    }

    /* The quest's card in the picker: where the road stands, the road
       itself as a trail of dots (a stage each, in its kind's colour; filled
       behind you, ringed where you stand), the line of story the last stage
       left you, and the button that plays the next. A tap on a dot shows
       that stage in the story slot. */
    /* Closed, the card shows the row of the road you are on; open (the
       owner: "the map should be expandable"), the whole road and the book
       under it — every stage, how it went and the page it turned up. */
    var questPeek = null, questOpen = false;
    function drawQuestMain() {
        var host = $('menu-quest');
        if (!host || !G3.quest) return;
        var Q = G3.quest, nx = questNext(), st = nx ? nx.status : Q.status(), R = st.road;
        var p = Q.load();
        // The bonus mixes contain real holes: have its ground here before the press.
        if (nx && nx.stage.kind === 'best') G3.loadClub(G3.courseById(nx.stage.course), function () {});
        host.classList.toggle('mastery', !!st.complete);
        host.classList.toggle('open', !!questOpen);
        var head = st.complete ? 'Mastery' : st.next.extra ? 'Main quest done \u00B7 extras' : 'Main quest';
        var chapter = st.complete ? 'All ' + st.total + ' stages done' + (st.mastery ? ' \u00B7 ' + st.mastery + (st.mastery === 1 ? ' mastery round' : ' mastery rounds') : '')
            : Q.label(st.next) + ' of ' + st.next.of;
        var tally = st.part.done + '/' + st.part.total + (st.done ? ' \u00B7 ' + S.formatVsPar(st.vsPar) + ' \u00B7 \u2605 ' + st.stars + '/' + st.max : '');
        if (st.complete && nx && nx.pick) tally = '\u2605 ' + nx.pick.total.got + '/' + nx.pick.total.max;

        var at = st.complete ? R.length : st.next.index;
        var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

        function stageKind(stage) {
            var k = Q.kind(stage.kind);
            return stage.course === 'first-contact' ? Object.assign({}, k, { name: 'Prologue' }) : k;
        }

        // Zoomed trail (collapsed): previous 1 + current + next 4 (6 stages) with kind symbols inside each circle.
        var WIN = Math.min(6, R.length);
        var zFrom = Math.max(0, Math.min(at - 1, R.length - WIN));
        var zTo = Math.min(R.length, zFrom + WIN);
        var zCount = zTo - zFrom;
        var ZW = 300, ZH = 36, ZX0 = 24, ZY = 18;
        var ZDX = zCount > 1 ? (ZW - ZX0 * 2) / (zCount - 1) : 0;
        var zoomSvg = '<svg class="qc-map qc-map-zoom" viewBox="0 0 ' + ZW + ' ' + ZH + '" role="group" aria-label="Upcoming stages: ' + st.done + ' of ' + st.total + ' done">';
        if (zFrom > 0) {
            zoomSvg += '<path class="qc-seg done qc-stub" d="M2 ' + ZY + 'H' + ZX0 + '"/>';
        }
        if (zTo < R.length) {
            zoomSvg += '<path class="qc-seg qc-stub" d="M' + (ZX0 + (zCount - 1) * ZDX) + ' ' + ZY + 'H' + (ZW - 2) + '"/>';
        }
        for (var zi = zFrom; zi + 1 < zTo; zi++) {
            var za = ZX0 + (zi - zFrom) * ZDX, zb = ZX0 + (zi + 1 - zFrom) * ZDX;
            zoomSvg += '<path class="qc-seg' + (zi + 1 <= at && p.done[R[zi + 1].key] ? ' done' : '') + '" d="M' + za + ' ' + ZY + 'H' + zb + '"/>';
        }
        for (var zj = zFrom; zj < zTo; zj++) {
            var zs = R[zj], zx = ZX0 + (zj - zFrom) * ZDX, zk = stageKind(zs), zDone = !!p.done[zs.key];
            var ir = zj === at ? 6.8 : 6;
            zoomSvg += '<g class="qc-dot' + (zDone ? ' done' : '') + (zj === at ? ' here' : '') + (questPeek === zj ? ' peek' : '') +
                '" data-i="' + zj + '" tabindex="0" role="button" style="--k:' + zk.tint + '">' +
                '<title>' + Q.label(zs) + ' \u00B7 ' + esc(zk.name) + (zDone || zj === at ? ' \u00B7 ' + esc(zs.name) : '') + '</title>' +
                (zj === at ? '<circle class="qc-pulse" cx="' + zx + '" cy="' + ZY + '" r="14.5"/>' : '') +
                '<circle cx="' + zx + '" cy="' + ZY + '" r="' + (zj === at ? 11.5 : 9.8) + '"/>' +
                '<use class="qc-sym" href="#i-k-' + zk.id + '" x="' + (zx - ir) + '" y="' + (ZY - ir) + '" width="' + (ir * 2) + '" height="' + (ir * 2) + '"/></g>';
        }
        zoomSvg += '</svg>';

        // Full snaking trail (expanded): ten to a row, snaking back and forth.
        var PER = 10, DX = 30, DY = 30, X0 = 16, Y0 = 16;
        var rows = Math.ceil(R.length / PER);
        function pos(i) {
            var r = Math.floor(i / PER), j = i % PER;
            if (r % 2) j = PER - 1 - j;
            return { x: X0 + j * DX, y: Y0 + r * DY };
        }
        var W = X0 * 2 + (PER - 1) * DX, H = Y0 + (rows - 1) * DY + 16;
        var fullSvg = '<svg class="qc-map qc-map-full" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="Full progress: ' + st.done + ' of ' + st.total + ' stages done">';
        for (var i = 0; i + 1 < R.length; i++) {
            var a = pos(i), b = pos(i + 1), d;
            if (a.y === b.y) d = 'M' + a.x + ' ' + a.y + 'H' + b.x;
            else d = 'M' + a.x + ' ' + a.y + 'A' + (DY / 2) + ' ' + (DY / 2) + ' 0 0 ' + (a.x > W / 2 ? 1 : 0) + ' ' + b.x + ' ' + b.y;
            fullSvg += '<path class="qc-seg' + (i + 1 <= at && p.done[R[i + 1].key] ? ' done' : '') + '" d="' + d + '"/>';
        }
        R.forEach(function (s, idx) {
            var c = pos(idx), k = stageKind(s), done = !!p.done[s.key];
            fullSvg += '<g class="qc-dot' + (done ? ' done' : '') + (idx === at ? ' here' : '') + (questPeek === idx ? ' peek' : '') + (s.extra ? ' extra' : '') +
                '" data-i="' + idx + '" tabindex="0" role="button" style="--k:' + k.tint + '">' +
                '<title>' + Q.label(s) + ' \u00B7 ' + esc(k.name) + (done || idx === at ? ' \u00B7 ' + esc(s.name) : '') + '</title>' +
                (idx === at ? '<circle class="qc-pulse" cx="' + c.x + '" cy="' + c.y + '" r="9"/>' : '') +
                '<circle cx="' + c.x + '" cy="' + c.y + '" r="' + (idx === at ? 7 : s.extra ? 4 : 5.5) + '"/></g>';
        });
        fullSvg += '</svg>';

        // The peek slot: shown when a stage dot is tapped.
        function peekLine(s) {
            if (!s) return '';
            var d = p.done[s.key];
            return Q.label(s) + ' \u00B7 ' + stageKind(s).name + ' \u00B7 ' + (d || s.index === at ? s.name : 'locked') + (d ? score(d) : '');
        }
        function score(d) { return ' \u00B7 ' + S.formatVsPar(d.vsPar) + (d.max ? ' \u00B7 \u2605 ' + d.stars + '/' + d.max : ''); }
        var peekHead = peekLine(questPeek !== null ? R[questPeek] : null);

        /* The button: the next stage, or Mastery's pick; and a stage already
           done, while its dot is the one tapped (the owner: "I should be able
           to play old courses by selecting them"). */
        function chosen() {
            var s = questPeek !== null ? R[questPeek] : null;
            return s && p.done[s.key] ? { stage: s, again: p.done[s.key] } : nx;
        }
        function goInside(n) {
            var ks = stageKind(n.stage);
            return '<span class="qc-go-icon" aria-hidden="true"><svg class="ico"><use href="#i-k-' + ks.id + '"/></svg></span>' +
                '<span class="qc-go-text"><b>' + (n.again ? 'Play again: ' : n.mastery ? 'Mastery: ' : Q.label(n.stage) + ': ') + esc(n.stage.name) + '</b>' +
                '<small>' + (n.again ? 'Your best' + score(n.again) : esc(ks.name) + ' \u00B7 ' + esc(n.stage.short) +
                (n.mastery ? ' \u00B7 \u2605 ' + n.pick.got + '/' + n.pick.max + ', your fewest' : st.done ? '' : ' \u00B7 start')) + '</small></span>';
        }
        var go = chosen() ? '<button type="button" class="qc-go" id="menu-quest-go" style="--k:' + Q.kind(chosen().stage.kind).tint + '">' +
            goInside(chosen()) + '</button>' : '';
        // The full list: every stage, grouped by round.
        var book = '<ol class="qc-book">';
        R.forEach(function (s2, i2) {
            if (i2 === 0 || R[i2 - 1].chapter !== s2.chapter) book += '<li class="qb-ch">' + esc(s2.chapterName) + '</li>';
            var k2 = stageKind(s2), d2 = p.done[s2.key], seen = d2 || i2 === at;
            book += '<li class="qb-st' + (d2 ? ' done' : '') + (i2 === at ? ' here' : '') + '" style="--k:' + k2.tint + '">' +
                (seen ? '<button type="button" class="qb-play" data-i="' + i2 + '">' : '') +
                '<span class="qb-n">' + s2.no + '</span><span class="qb-dot" aria-hidden="true"></span>' +
                '<span class="qb-body"><b>' + esc(seen ? s2.name : k2.name) + '</b>' +
                '<small>' + esc(k2.name + (d2 ? score(d2) : i2 === at ? ' \u00B7 next' : '')) + '</small></span>' +
                (seen ? '<span class="qb-go">' + (d2 ? 'Play again' : 'Play') + '</span></button>' : '') + '</li>';
        });
        book += '</ol>';

        host.innerHTML =
            '<div class="qc-head"><span class="qc-kicker">' + head + '</span><b class="qc-chapter"></b></div>' +
            '<div class="qc-subrow"><span class="qc-tally"></span>' +
            '<button type="button" class="qc-expand" aria-expanded="' + questOpen + '">' + (questOpen ? 'Hide \u25B4' : 'All stages \u25BE') + '</button></div>' +
            '<div class="qc-zoom-wrap"><div class="qc-wrap-inner">' + zoomSvg + '</div></div>' +
            '<div class="qc-drawer"><div class="qc-wrap-inner">' + fullSvg + '</div></div>' +
            '<p class="qc-story"><span class="qc-peek"></span></p>' + go +
            '<div class="qc-drawer qc-book-drawer"><div class="qc-wrap-inner">' + book + '</div></div>';
        host.querySelector('.qc-expand').addEventListener('click', function () {
            questOpen = !questOpen;
            questPeek = null;
            drawGo();
            host.classList.toggle('open', questOpen);
            this.setAttribute('aria-expanded', String(questOpen));
            this.textContent = questOpen ? 'Hide \u25B4' : 'All stages \u25BE';
            var stEl = host.querySelector('.qc-story');
            if (stEl) stEl.hidden = true;
            Array.prototype.forEach.call(host.querySelectorAll('.qc-dot.peek'), function (dEl) { dEl.classList.remove('peek'); });
        });
        host.querySelector('.qc-chapter').textContent = chapter;
        host.querySelector('.qc-tally').textContent = tally;
        host.querySelector('.qc-story').hidden = !peekHead;
        host.querySelector('.qc-peek').textContent = peekHead;
        host.querySelector('.qc-peek').hidden = !peekHead;
        Array.prototype.forEach.call(host.querySelectorAll('.qc-dot'), function (g) {
            function peek() {
                var idx = +g.getAttribute('data-i');
                questPeek = questPeek === idx ? null : idx;
                var txt = peekLine(questPeek !== null ? R[questPeek] : null);
                Array.prototype.forEach.call(host.querySelectorAll('.qc-dot'), function (dEl) {
                    dEl.classList.toggle('peek', questPeek === +dEl.getAttribute('data-i'));
                });
                host.querySelector('.qc-story').hidden = !txt;
                host.querySelector('.qc-peek').textContent = txt;
                host.querySelector('.qc-peek').hidden = !txt;
                drawGo();
            }
            g.addEventListener('click', peek);
            g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); peek(); } });
        });
        var btn = $('menu-quest-go');
        function drawGo() {
            var n = chosen();
            if (!btn || !n) return;
            btn.innerHTML = goInside(n);
            btn.style.setProperty('--k', Q.kind(n.stage.kind).tint);
        }
        if (btn) btn.addEventListener('click', function () {
            var n = chosen();
            questPeek = null;
            takeQuestStage(n);
        });
        Array.prototype.forEach.call(host.querySelectorAll('.qb-play'), function (b) {
            b.addEventListener('click', function () {
                var i = +b.getAttribute('data-i');
                questPeek = null;
                takeQuestStage(p.done[R[i].key] ? { stage: R[i] } : nx);
            });
        });
    }

    // The round behind the list is a showcase nobody has started yet.
    function showcaseWaiting(id) {
        return !!(state && state.course && state.course.isShowcase && state.world &&
                  (!id || state.course.id === id) &&
                  state.strokes === 0 && !anyPlayed());
    }

    /* That one is the one on offer, and taking it is closing the list — a new
       deal would rebuild a hole nobody had seen to show them a different one.
       Anything else deals fresh. */
    function takeChallenge() {
        if (menuTaking) return;
        maybeAutoFullscreen();
        menuTaking = true;
        newChallenge();
    }

    // The challenge's line in the picker, with your best against par on it.
    function drawChallenge() {
        var rec = S.courseRecord(state && state.save ? state.save : S.load(), 'challenge');
        $('menu-challenge-sub').textContent =
            'Six strange shapes in a grid world, and a new six every round.' +
            (rec.best === null ? '' : ' Your best: ' + S.formatVsPar(rec.bestVsPar) + ' against par.');
    }

    function takeShowcase(id) {
        if (menuTaking) return;
        maybeAutoFullscreen();
        if (showcaseWaiting(id)) { closeMenu(); return; }
        menuTaking = true;
        newShowcase(id);
    }

    /* Draw one and go. Deliberately not a confirmation step: a surprise you
       have to approve in a list is not a surprise, so the course loads and the
       toast is the reveal — the scoreboard has the name in it a moment later
       either way. */
    function takeRandom() {
        // Same latch as the cards: one pick per opening of the list, so an
        // impatient second tap does not draw twice and load the second one.
        if (menuTaking) return;
        var id = G3.randomCourseId(shuffleOpts());
        takeCourse(id);
        toast('\uD83C\uDFB2 ' + G3.courseById(id).name);
    }

    /* `menuKind` goes with it: outside the picker "same kind" is the kind of
       the course you are standing on, and a tab you were looking at five
       rounds ago is not that. */
    /* The course list on its way in at the start of a game, rather than cut
       in over it — see `.arriving` in style.css for why it may not be pressed
       until it has finished. The timer is the net for an animation that never
       ends: a background tab may never run it. Reduced motion skips the
       entrance altogether, and with it the wait. Either way the class goes, and the list is live. */
    function openMenuArriving() {
        openMenu();
        menuFront = true;
        if (reducedMotion()) return;
        var el = $('menu');
        el.classList.add('arriving');
        var done = function () {
            el.removeEventListener('animationend', onEnd);
            clearTimeout(timer);
            el.classList.remove('arriving');
        };
        var onEnd = function (e) { if (e.target.classList.contains('modal-inner')) done(); };
        var timer = setTimeout(done, 900);
        el.addEventListener('animationend', onEnd);
    }

    function closeMenu() { menuKind = null; $('menu').className = 'modal'; maybeFly(); }

    function openCard(res) {
        $('scorecard').firstElementChild.setAttribute('data-card', cardKind());
        if (state.course.isRange) {
            $('scorecard').firstElementChild.classList.remove('nine');
            $('card-title').textContent = 'Driving Range';
            $('card-sub').textContent = 'Free practice mode · ' + state.strokes + (state.strokes === 1 ? ' shot hit' : ' shots hit');
            $('card-body').innerHTML =
                '<div style="padding: 18px 8px; text-align: center; font-size: 0.95rem; line-height: 1.6;">' +
                '<p>Unlimited balls, any club, nothing kept on the card.</p>' +
                '<p style="margin-top: 10px; font-size: 0.85rem;">Target greens at 10, 20, 30, 40 and 50 m, each with its board. ' +
                'The swing school in the corner teaches the white line and the timing gate.</p>' +
                '</div>';
            $('card-next').hidden = true;
            $('scorecard').className = 'modal show';
            return;
        }
        var holes = state.course.holes;
        if (state.course.isEndless) holes = holes.slice(0, state.holeIndex + 1);
        // Nine holes or more: tighter rows, so a phone shows the round in one screen.
        var nine = holes.length >= 9;
        $('scorecard').firstElementChild.classList.toggle('nine', nine);
        var rows = '', i, sc, stars, from;
        if (multi()) {
            sharedCard(res);
            cardNext(res);
            $('scorecard').className = 'modal show';
            return;
        }
        for (i = 0; i < holes.length; i++) {
            sc = state.scores[i];
            stars = typeof sc === 'number' && !state.course.isChallenge
                ? '<span class="card-stars">' + S.starText(S.stars(sc, holes[i].par)) + '</span>' : '';
            from = state.course.isShowcase ? homeName(i) : '';
            // On a nine the stars share the second line, so a long name keeps the first to itself.
            rows += '<tr><td class="n">' + (i + 1) + '</td>' +
                '<td class="nm">' + holes[i].name +
                (from && nine ? '<span class="card-from">' + from + stars + '</span>'
                    : stars + (from ? '<span class="card-from">' + from + '</span>' : '')) + '</td>' +
                '<td>' + holes[i].par + '</td>' +
                '<td class="' + scoreClass(sc, holes[i].par) + '">' + scoreMark(sc, holes[i].par) + '</td></tr>';
        }
        var tot = res ? res.totals : S.totals(state.scores, holes);
        var par = state.course.isEndless ? tot.par : S.coursePar(holes);
        $('card-title').textContent = res && res.run ? 'Run over' : res ? 'Round complete' : 'Scorecard';
        /* Three things the subtitle can be, and the third is the one worth
           having: a card that says nothing about *not* being kept is a card
           that has quietly lost somebody a record they thought they set. */
        $('card-sub').textContent = res && res.run
            ? res.holes + (res.holes === 1 ? ' hole' : ' holes') + ' cleared. ' +
              (res.isBest ? 'Your longest run yet.' : state.wasBest ? 'Your longest is ' + state.wasBest + '.' : '')
            : state.course.name +
            (res && res.unrecorded ? (res.why === 'dev' ? ' — not recorded. You used a dev swing.'
                : res.why === 'shared' ? ' — not recorded. Pass and play rounds are not kept.'
                : ' — not recorded. The caddie played this session.')
             : state.course.isPortals && !state.course.single && res && tourMedal(res.totals)
                ? ' — ' + tourMedal(res.totals) + (res.isBest ? ' Your best tour yet.' : '')
             : res && res.isBest && state.course.isPortals && !state.course.single ? ' — your best tour yet, against par.'
             : res && res.isBest && state.course.isShowcase && !state.course.isMix ? ' — your best showcase yet, against par.'
             : state.course.isDaily ? ', ' + G3.daily.dateText(state.course.day) + (state.practice ? ' — practice. Your card for today stays as it was.' : '')
             : res && res.isBest ? ' — a new personal best.' : '') +
            (res && res.flags ? ' Its harder flags are open: they are on the course’s page.' : '');
        $('card-body').innerHTML =
            '<table class="card-table"><thead><tr><th></th><th>Hole</th><th>Par</th><th>Score</th></tr></thead>' +
            '<tbody>' + rows + '</tbody>' +
            '<tfoot><tr><td></td><td>Total</td><td>' + par + '</td><td>' + tot.strokes + '</td></tr>' +
            '<tr><td></td><td>To par</td><td></td><td class="' +
            (tot.vsPar < 0 ? 'under' : tot.vsPar > 0 ? 'over' : 'level') + '">' +
            S.formatVsPar(tot.vsPar) + '</td></tr></tfoot></table>';
        cardNext(res);
        $('scorecard').className = 'modal show';
    }

    // A score's class on the card.
    function scoreClass(sc, par) {
        if (typeof sc !== 'number') return '';
        var t = S.term(sc, par);
        return sc === 1 ? 'ace' : t.kind === 'over' ? 'over' : t.kind === 'par' ? 'level' : 'under';
    }

    /* The card for a shared round: a column a player, headed by the colour of
       their ball, and the subtitle says who is winning — or who won. The
       lowest total among those who have played the same holes; a tie is a
       tie. */
    function sharedCard(res) {
        var holes = state.course.holes, ps = state.players, i, j, sc;
        var head = '<tr><th></th><th>Hole</th><th>Par</th>';
        for (j = 0; j < ps.length; j++) {
            head += '<th title="' + ps[j].name + '"><i class="ball-dot" style="background:' + ps[j].css +
                '"></i>P' + (j + 1) + '</th>';
        }
        head += '</tr>';
        var rows = '';
        for (i = 0; i < holes.length; i++) {
            rows += '<tr><td class="n">' + (i + 1) + '</td><td class="nm">' + holes[i].name +
                (state.course.isShowcase
                    ? '<span class="card-from">' + homeName(i) + '</span>'
                    : '') + '</td><td>' + holes[i].par + '</td>';
            for (j = 0; j < ps.length; j++) {
                sc = ps[j].scores[i];
                rows += '<td class="' + scoreClass(sc, holes[i].par) + '">' +
                    scoreMark(sc, holes[i].par) + '</td>';
            }
            rows += '</tr>';
        }
        var tot = ps.map(function (p) { return S.totals(p.scores, holes); });
        var foot = '<tr><td></td><td>Total</td><td>' + S.coursePar(holes) + '</td>';
        var vs = '<tr><td></td><td>To par</td><td></td>';
        for (j = 0; j < ps.length; j++) {
            foot += '<td>' + tot[j].strokes + '</td>';
            vs += '<td class="' + (tot[j].vsPar < 0 ? 'under' : tot[j].vsPar > 0 ? 'over' : 'level') + '">' +
                (tot[j].played ? S.formatVsPar(tot[j].vsPar) : '—') + '</td>';
        }
        foot += '</tr>'; vs += '</tr>';
        // Who leads: compared on the holes everybody has played.
        var common = holes.map(function (h, k) {
            return ps.every(function (p) { return typeof p.scores[k] === 'number'; });
        });
        var sums = ps.map(function (p) {
            var t2 = 0;
            for (var k = 0; k < holes.length; k++) if (common[k]) t2 += p.scores[k];
            return t2;
        });
        var any = common.some(function (c) { return c; });
        var low = Math.min.apply(null, sums), lead = [];
        sums.forEach(function (v, k) { if (v === low) lead.push(ps[k].name); });
        var verdict = !any ? ''
            : lead.length > 1 ? (res ? ' — a tie: ' : ' — level: ') + lead.join(' and ') + '.'
            : ' — ' + lead[0] + (res ? ' wins' : ' leads') + ' by ' +
              (Math.min.apply(null, sums.filter(function (v) { return v !== low; })) - low) + '.';
        $('card-title').textContent = res ? 'Round complete' : 'Scorecard';
        $('card-sub').textContent = state.course.name + verdict +
            (res ? ' Pass and play rounds are not recorded.' : '');
        $('card-body').innerHTML = '<table class="card-table shared"><thead>' + head + '</thead><tbody>' +
            rows + '</tbody><tfoot>' + foot + vs + '</tfoot></table>';
    }

    function cardNext(res) {
        /* A finished round is the moment to offer another course, and the
           offer is the picker itself rather than a one-off button: the list
           is where the records live and where the categories are. Mid-round
           the same card is just a scorecard, so the button goes away. */
        var next = $('card-next');
        /* A finished round is not closed into nothing — the course behind it
           is over, and the card used to leave you standing on it. Its third
           button is the course list instead (closeCard opens it). */
        $('card-close').textContent = res ? 'Choose a course' : 'Close';
        $('card-again').textContent = res && res.run ? 'Ride on' : 'Play again';
        cardShop(res);
        var sent = dailyDone();
        $('card-daily').hidden = !(res && state.course.isDaily && sent);
        if (sent) $('card-daily-sub').textContent = dailyRun(sent);
        cardHandicap(res);
        if (res) {
            next.hidden = false;
            /* Shuffle is the mode where this button stops naming where you are
               going. Naming it would be the whole of the draw given away on
               the card before the press. */
            /* And a showcase offers another one. It is a draw already, so it
               outranks the shuffle switch: the deal is the surprise. */
            var qn = (state.quest || state.course.isMix) && G3.quest ? questNext(state.quest ? state.quest.key : null) : null;
            next.textContent = qn
                ? (qn.mastery ? '\u2691 Mastery: ' : '\u2691 ' + G3.quest.label(qn.stage) + ': ') + qn.stage.name
                : state.course.isEndless
                ? '\u221E A new run'
                : state.course.single && shuffleOn
                ? 'Surprise me'
                : state.course.isPortals
                ? '\u25CE Six new holes'
                : state.course.isShowcase
                ? G3.showcaseKind(state.course.id).icon + ' Deal another ' +
                  (state.course.id === 'showcase' ? 'showcase' : G3.showcaseKind(state.course.id).short.toLowerCase() + ' showcase')
                : state.course.isChallenge
                ? '\u223F New ground, new cups'
                : shuffleOn
                ? 'Surprise me'
                : G3.nextInLine(state.course.hardOf || state.course.id)
                ? 'Next in line: ' + G3.courseById(G3.nextInLine(state.course.hardOf || state.course.id)).name
                : 'Next: ' + G3.courseById(G3.nextCourseId(state.course.hardOf || state.course.id)).name;
        } else {
            next.hidden = true;
        }
    }

    /* Shop items — balls and club finishes — the player could buy right now:
       not owned, affordable, and with any achievement on them met. */
    function affordableBalls(save, avail) {
        var list = G3.SHOP_ITEMS || G3.BALLS;
        if (!list || !S.ownsBall) return 0;
        var n = 0;
        list.forEach(function (b) {
            if (b.cost > 0 && !b.retired && b.cost <= avail && !S.ownsBall(save, b.id) &&
                !(S.tierStatus && S.tierStatus(save, b.id).locked) &&
                !(S.lockStatus && S.lockStatus(save, b.id).locked)) n++;
        });
        return n;
    }

    // The menu's Pro Shop button says when something new is in reach.
    function syncShopNew(save, avail) {
        var el = $('menu-shop-new');
        var n = affordableBalls(save, avail);
        if (el) {
            el.hidden = !n;
            el.textContent = n ? n + ' to unlock' : '';
        }
        if ($('menu-btn-shop')) $('menu-btn-shop').classList.toggle('has-new', !!n);
        if ($('menu-shop-stars')) $('menu-shop-stars').textContent = '\u2605 ' + avail;
        if ($('tm-shop-stars')) $('tm-shop-stars').textContent = '\u2605 ' + avail;
        syncHandicap(save);
        if ($('menu-ach-text')) {
            var a = achievementRows(save);
            var done = a.filter(function (r) { return r.met; }).length;
            $('menu-ach-text').textContent = done + ' of ' + a.length + ' done \u00b7 each opens a top-shelf ball or club';
        }
    }

    /* Six holes played is when there are stars to spend, so a finished round's
       card carries the way to the Pro Shop: what is in the wallet and how many
       balls it would buy. Not on a pass-and-play card or the range. */
    function cardShop(res) {
        var el = $('card-shop');
        if (!el) return;
        if (!res || multi() || state.course.isRange || !S.availableStars) { el.hidden = true; return; }
        var save = state && state.save ? state.save : S.load();
        var avail = S.availableStars(save);
        var n = affordableBalls(save, avail);
        $('card-shop-sub').textContent = '\u2605 ' + avail + ' to spend' +
            (n ? ' \u00b7 ' + n + ' new ' + (n === 1 ? 'thing' : 'things') + ' in reach' : ' \u00b7 balls, clubs, bags and more');
        el.classList.toggle('has-new', !!n);
        el.hidden = false;
    }

    /* What a finished tour was worth, said on its card: gold three or more
       under its par, silver at par or better, bronze for getting round. A
       tour is six different holes every time, so the medal — like the
       record — is against par and never a count of strokes. */
    function tourMedal(t) {
        if (!t || t.played < state.course.holes.length) return '';
        return t.vsPar <= -3 ? '\uD83E\uDD47 A gold tour, ' + S.formatVsPar(t.vsPar) + '.'
            : t.vsPar <= 0 ? '\uD83E\uDD48 A silver tour, ' + S.formatVsPar(t.vsPar) + '.'
            : '\uD83E\uDD49 A bronze tour, ' + S.formatVsPar(t.vsPar) + '.';
    }

    /* Closing the card of a finished round — the button or Esc — opens the
       course list: there is nothing left to play on the course behind it. */
    function closeCard() {
        $('scorecard').className = 'modal';
        if (state && state.phase === 'finished') { openMenu(); return; }
        maybeFly();
    }

    /* ── the bot plays it ───────────────────────────────────────────────

       The secret in the menu. `js/bot.js` is the greedy player tests.html uses
       to prove every hole is solvable — thousands of simulated shots a stroke,
       keep the one that finishes nearest the cup — and this is that same code
       playing on the real course, at real speed, from wherever the ball is
       standing now. It is the only way to actually see what the suite has only
       ever counted, and it is a chip in the menu like any other: it was hidden
       behind a typed word for a while, and a control nobody can find is a
       control nobody has.

       Three things make it watchable rather than a blur. It thinks on the
       frame *after* it says it is thinking, so the freeze lands under a
       message instead of under a still course. It rests a beat between shots.
       And while it is playing, the roll is stepped in fixed 1/60 chunks rather
       than on the frame — the plan was made at that step, so anything else
       slowly drifts away from the shot the bot chose and the putt it holed in
       simulation lips out on screen.

       It drives the game through the same three things a player touches — the
       club, the aim, the meter — and then `strike`. Nothing here reaches past
       them, so what you watch is a shot the game played, not a shot drawn on
       top of it. */

    var sim = null;

    function syncSim() {
        var btn = $('btn-sim');
        if (!btn) return;
        var on = !!(auto || sim);
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.title = auto ? 'Stop Autoplay (take the club back)'
                         : 'Let the caddie play on — hole after hole, course after course';
    }

    function startSim() {
        if (!G3.bot || !state || state.phase === 'finished') return;
        // A flyover is a look at a hole nobody is about to play by hand.
        skipFly();
        closeGate();
        hideHoleCard();
        // `t` is the stage's own clock — counting down through the rest, up
        // through the turn and the wind-up — and `shot`, `fromYaw` and `toYaw`
        // are filled in by planShot when there is something to aim at.
        sim = { stage: 'rest', t: C.BOT_PAUSE, strokes: 0, at: 0, said: false,
                shot: null, fromYaw: 0, toYaw: 0, job: null, ms: 0 };
        // A fresh plan for every start: the lies it has played from are this
        // attempt's, and a graph from the last time round is not worth the
        // risk. The one exception is a plan begun during this hole's flyover
        // (aheadFly), which was begun fresh for exactly this.
        if (!(ahead && ahead.plan.of === state.world.hole)) { caddie = null; ahead = null; }
        state.aim.power = 0;
        syncPower();
        syncSim();
    }

    function stopSim(why) {
        if (!sim) return;
        sim = null;
        ahead = null;
        simAcc = 0;
        syncSim();
        if (why) toast(why);
    }

    /* The wind-up, which is the difference between a player and a teleport.

       The bot used to point the camera at its answer and strike on the same
       frame: the view snapped round, the meter went from nothing to full
       between two frames, and the ball left. Every one of those is a thing a
       person does *over* a moment, and a shot with no moment before it reads
       as a glitch rather than as a swing — which is exactly what it looked
       like in the demo, where there is nothing else on screen to watch.

       So the club is taken, then the aim turns, then the meter winds up, and
       only then does it swing. Both stages drive the same two numbers a thumb
       drives, so the arrow on the ground grows out of the ball the way it does
       under your own hand.

       The one thing this cannot do is cost the shot its timing. A gate is
       where it is at a moment, and `bot.bestShot` chooses a shot *for* a
       moment — so the plan is made for the world as it will be `BOT_LEAD`
       seconds from now, which is exactly the time the wind-up is about to
       spend, and the beat it names is still met to the frame. */
    function easeInOut(x) { return x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x); }

    // The short way round, which is the way a person turns.
    function turnTowards(from, to, f) {
        var d = (to - from) % (Math.PI * 2);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        return from + d * f;
    }

    /* One frame of the bot's turn. Six stages now, and the only one that costs
       anything is still `think`. */
    function tickSim(beat) {
        if (state.phase === 'holed' || state.phase === 'finished') {
            stopSim(null);
            return;
        }
        if (sim.stage === 'rest') {
            aheadRoll();
            sim.t -= beat;
            if (sim.t <= 0) { sim.stage = 'think'; sim.said = false; }
            return;
        }
        if (sim.stage === 'think') {
            if (state.phase !== 'aim' || modalUp()) return;
            // Said on one frame, thought on the frames after it: the plan is
            // made a slice at a time (thinkSim), and this stands in front of it.
            if (!sim.said) { sim.said = true; toast('The caddie is reading the hole…'); return; }
            thinkSim();
            return;
        }
        if (sim.stage === 'turn') {
            sim.t += beat;
            state.aim.yaw = turnTowards(sim.fromYaw, sim.toYaw,
                                        easeInOut(sim.t / sim.turnDur));
            // The stage is always BOT_TURN long even when the turn inside it is
            // not: the leftover is a beat spent standing over the ball, and the
            // shot's timing is budgeted on the whole of it either way.
            if (sim.t < C.BOT_TURN) return;
            state.aim.yaw = sim.toYaw;
            sim.stage = 'wind';
            sim.t = 0;
            return;
        }
        if (sim.stage === 'wind') {
            sim.t += beat;
            // Up the meter rather than onto it: setPower is the same door the
            // drag and the arrow keys use, so the cone on the ground opens with
            // it and the reading under the bar counts up.
            setPower(sim.shot.power * easeInOut(sim.t / C.BOT_WIND));
            if (sim.t < C.BOT_WIND) return;
            setPower(sim.shot.power);
            sim.stage = 'wait';
            return;
        }
        if (sim.stage === 'wait') {
            // A shot chosen for a moving gate is a shot chosen for a moment.
            if (state.world.time >= sim.at) playPlanned();
            return;
        }
        // 'watch': the roll is the game's business until it ends — and the
        // caddie's next plan is already being made from where it will stop.
        aheadRoll();
        if (state.phase === 'aim') {
            if (sim.strokes >= C.BOT_MAX_STROKES) {
                stopSim('The caddie is out of strokes — your club again');
                return;
            }
            sim.stage = 'rest';
            sim.t = C.BOT_PAUSE;
        }
    }

    /* The caddie's plan for the hole (bot.js, "the plan"): a graph of where
       shots come to rest, kept for every stroke on the hole so the later ones
       cost little. Keyed by the hole and the bag, because the long game hands
       over the putter alone on a green and a plan made with a driver in the
       bag is a plan for somebody else. */
    var caddie = null;     // { hole, bag, planner }
    var ahead = null;      // a plan begun before the caddie's turn (aheadFly, aheadRoll)

    function caddieFor(hole, b) {
        if (!caddie || caddie.hole !== hole || caddie.bag !== b) {
            caddie = { hole: hole, bag: b, planner: new G3.bot.Planner(hole, b, {
                fan: C.BOT_FAN,
                // From a ball stopping to the next one struck: the rest, the
                // turn and the wind-up. What a node's clock is moved on by.
                gap: C.BOT_PAUSE + C.BOT_TURN + C.BOT_WIND
            }) };
        }
        return caddie.planner;
    }

    /* A plan, made a slice at a time: the route (Planner.step), and then on
       a hole with nothing moving the choosing as well (Planner.pick, a
       Search run a few shots at a time). On a hole with a clock the choosing
       is left for planShot, at the moment it is for. The plan is a fixed
       number of simulated shots whatever the frames are doing, so slicing
       it changes when it is ready and never what it says. */
    function job(from, time) {
        var pl = caddieFor(state.world.hole, bag());
        pl.begin(from, time);
        return { plan: pl, from: from, routed: false, pick: null, shot: undefined, ms: 0 };
    }

    // One slice of a job; true once nothing is left to do but choose or strike.
    function work(j) {
        var t0 = performance.now();
        while (j.shot === undefined && performance.now() - t0 < C.BOT_SLICE) {
            if (!j.routed) j.routed = j.plan.step(4);
            else if (j.plan.moves) break;
            else if (!j.pick) j.pick = j.plan.pick(j.from, 0);
            else if (j.pick.run(4)) j.shot = j.plan.finish(j.pick);
        }
        j.ms += performance.now() - t0;
        return j.shot !== undefined || (j.routed && j.plan.moves);
    }

    /* The thinking is mostly done before the caddie's turn comes. During a
       hole's flyover the ball is on the tee and nobody is going to move it,
       and while a ball the caddie struck is rolling it is going exactly where
       the plan said it would — the roll is stepped at the plan's own 1/60 —
       so the next plan is begun from there, and is taken up at the think if
       the ball came to rest where it was meant to. A long hole's first shot
       is a second or two of the long game's physics, and it is spent behind
       the flyover and the roll instead of in front of the swing. */
    function aheadFly() {
        if (!state.world || state.phase !== 'aim' || !G3.bot) return;
        if (ahead && ahead.plan.of !== state.world.hole) ahead = null;
        if (!ahead) {
            var b = state.world.ball;
            caddie = null;
            ahead = job({ x: b.x, y: b.y, z: b.z }, state.world.time + C.BOT_TURN + C.BOT_WIND);
        }
        work(ahead);
    }

    function sameLie(a, b) {
        return Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.z - b.z) < 1e-4 && Math.abs(a.y - b.y) < 1e-3;
    }

    // While it rolls, from where the shot said it would stop; once it has,
    // from where it did.
    function aheadRoll() {
        var w = sim.shot && sim.shot.world, b = state.world.ball, at, t;
        if (state.phase === 'aim') {
            at = { x: b.x, y: b.y, z: b.z };
            t = state.world.time + Math.max(0, sim.t) + C.BOT_TURN + C.BOT_WIND;
        } else if (w && !w.sunk && !w.splash && !w.out) {
            at = { x: w.ball.x, y: w.ball.y, z: w.ball.z };
            t = w.time + C.BOT_PAUSE + C.BOT_TURN + C.BOT_WIND;
        } else {
            return;
        }
        if (ahead && !sameLie(ahead.from, at)) ahead = null;
        if (!ahead) ahead = job(at, t);
        work(ahead);
    }

    function thinkSim() {
        var w = state.world, b = w.ball, a = ahead;
        if (!sim.job) {
            ahead = null;
            sim.job = a && a.plan === caddieFor(w.hole, bag()) && sameLie(a.from, b) ? a
                : job({ x: b.x, y: b.y, z: b.z }, w.time + C.BOT_TURN + C.BOT_WIND);
        }
        if (work(sim.job)) planShot();
    }

    function planShot() {
        var w = state.world, j = sim.job;
        var lead = C.BOT_TURN + C.BOT_WIND;
        var t0 = performance.now();
        /* Planned for the world the wind-up is about to arrive in, not the one
           it is leaving: every blade and gate on the hole will have turned by
           `lead` before this shot is struck, and a shot chosen for the wrong
           moment is chosen against a different hole. The route was worked out
           over the frames before; on a hole with a clock the shot itself is
           chosen now, for now. */
        var shot = j.shot !== undefined ? j.shot : j.plan.choose(j.from, w.time + lead);
        sim.job = null;
        sim.ms = j.ms + performance.now() - t0;
        if (!shot) { stopSim('The caddie cannot see a shot from there'); return; }
        sim.shot = shot;
        sim.at = w.time + lead + shot.wait;
        sim.stage = 'turn';
        sim.t = 0;
        sim.fromYaw = state.aim.yaw;
        sim.toYaw = shot.yaw;
        sim.turnDur = Math.max(0.18, Math.min(C.BOT_TURN,
            Math.abs(turnTowards(sim.fromYaw, sim.toYaw, 1) - sim.fromYaw) / C.BOT_TURN_RATE));
        // The club is taken now: it is the one part of a shot that happens
        // before the address rather than during it.
        pickClub(shot.club);
        // And struck straight: the plan simulated the club as it comes, with
        // no draw, fade or spin a player may have left picked on the ball.
        setShape('straight');
        if (G3.bag) G3.bag.setExpanded(false);
        syncPicker();
        setPower(0);
        toast(shot.club.name + ' — ' + shot.power.toFixed(1) +
              (shot.wait ? ', on the beat' : '') +
              ' · ' + shot.sims + ' shots tried in ' + Math.round(sim.ms) + 'ms');
    }

    function playPlanned() {
        sim.stage = 'watch';
        sim.strokes++;
        /* The demo plays like a person: the shot it chose, struck with a
           person's miss (CONFIG.DEMO_HANDS). Autoplay keeps the perfect
           stroke — that is the player's round, played to be scored. */
        if (demo && C.DEMO_HANDS && G3.bot.mishit) {
            var m = G3.bot.mishit(state.club, state.aim.yaw, state.aim.power, C.DEMO_HANDS, Math.random);
            state.aim.yaw = m.yaw;
            setPower(m.power);
        }
        // Through the same door the Swing button uses. The bot never draws
        // past a full swing, so no gate arms and `shoot` goes straight to it.
        shoot();
        // A shot the physics refused would leave it standing here for ever.
        if (state.phase !== 'rolling') stopSim('That shot would not go — your club again');
    }

    /* ── a caddie walking a course on its own ────────────────────────────

       Autoplay and the demo are the same machine with two different answers
       to one question. Both start the bot on a hole and watch for it to stop;
       both then hold a beat and move along. Only "along" differs — the demo
       deals itself another random course and throws every score away, and
       Autoplay walks the player's own round through to its end and on to the
       next course. That shared middle is `tickWalk`, and it is shared rather
       than copied because the subtle half is the *stopping* test, which took
       three goes to get right and would only ever have been fixed on one of
       the two copies. */

    /* `w` is `{ playing, wait }`. `playing` means "the bot has been started on
       this hole", which is not the same as `sim` being alive — and the pair of
       them is the whole trick: a caddie that has stopped for *any* reason
       (holed out, out of strokes, no shot it can see, a lie it refused) is
       noticed here without this ever having to ask which. */
    /* Whether this hole's live world is still on its way: wanted, not yet
       drawn, not failed, and not waited on past the curtain's own limit
       (WORLD_WAIT) — a world that never comes must not stall the caddie. */
    function worldPending(w, beat) {
        var h = state.course.holes[state.holeIndex], B = G3.backdrop;
        if (!h || !h.place || !R.liveWanted || R.live || demo) { w.held = 0; return false; }
        if (B && B.failed(h.place.world)) return false;
        w.held = (w.held || 0) + beat;
        return w.held * 1000 < WORLD_WAIT;
    }

    function tickWalk(w, beat, moveOn) {
        if (w.wait > 0) {
            w.wait -= beat;
            if (w.wait <= 0) { w.held = 0; moveOn(); }
            return;
        }
        if (state.phase === 'holed' || state.phase === 'finished' ||
            (w.playing && !sim)) {
            w.wait = C.DEMO_HOLD;
            return;
        }
        /* A tour hole's world still building behind the curtain (holdForWorld)
           is not a hole anyone can see yet, and the caddie used to take its
           first swing back there — the shot was half gone by the time the
           world opened (the owner: "starts a bit quick on the portals maps").
           It waits the curtain out, then a beat more once it opens, so the
           first frames of a fresh world are looked at rather than played
           through. The curtain alone is not enough: a world prepared ahead
           (from the menu, say) skips it while it is still a second or two
           from its first frame, so worldPending asks the renderer itself.
           A hole with no world, or live worlds off, costs nothing here. */
        if (curtain.up || portalBusy || worldPending(w, beat)) { w.settle = C.BOT_SETTLE; return; }
        if (w.settle > 0) { w.settle -= beat; return; }
        // The hole introduces itself first. The flyover is the best thing on
        // the screen and a caddie with nowhere to be can wait it out — and
        // make its plan for the tee shot meanwhile.
        if (R.flying()) { aheadFly(); return; }
        if (!w.playing) {
            w.playing = true;
            startSim();
        }
    }

    /* ── autoplay ────────────────────────────────────────────────────────

       The chip used to end with the hole: the bot holed out, the club came
       back, and watching a course played meant pressing it six times. It says
       "Autoplay", so it plays on — hole after hole, and at the end of a course
       on to the next one.

       **Which course next is not a new decision.** It is the one the scorecard
       already offers: with shuffle on, a draw under the player's own mode and
       the kinds they have left in it; with shuffle off, the next course down
       the list. Autoplay is the game choosing for you, and it chooses the way
       the game already offers to.

       **The card never opens.** `finishRound` is a round's own end and it is
       also a modal, which would stall the caddie mid-think — so the last hole
       of a course hands straight on to the first of the next, and no card is
       written. Nothing is lost by that: a round played under Autoplay is not
       recorded anyway.

       **It costs you the session's records.** Not the round's — the session's.
       See `finishRound`: once the caddie has had the club, the game has no way
       to tell whose four of six holes those were, and a personal best is a
       claim about a player. Reloading the page is a new sitting.

       Three ways out, and no others: the chip, Esc, and the demo taking the
       screen. Picking a course out of the list is deliberately *not* one of
       them — that is choosing what the caddie plays, not asking for the club
       back. */

    var auto = null;       // { playing, wait } while Autoplay is walking
    /* Whether the caddie has had the club at all this sitting. Deliberately
       not stored anywhere: it is a claim about this session, and a reload is
       a new one. */
    var autoUsed = false;

    function toggleAuto() {
        if (auto) { stopAuto('Your club again'); return; }
        startAuto();
    }

    function startAuto() {
        if (!G3.bot || !state || !state.world) return;
        /* Nothing is started here. `tickWalk` starts the bot on the next
           frame, which is what lets a press during the intro flyover wait the
           sweep out instead of cutting it short — `startSim` would have
           skipped it. */
        auto = { playing: false, wait: 0 };
        /* The moment the round stops being yours, and it is the *press* rather
           than the first shot the caddie plays. Somebody who switches this on
           and straight off again has still asked for it, and the alternative
           reading — set it in `startSim`, where the club actually changes
           hands — is both later and wrong in the other direction: the demo
           goes through `startSim` too, and watching the attract loop for a
           moment must not cost somebody the rest of their session. */
        autoUsed = true;
        syncSim();
        /* Said once, on the press, rather than on every hole it walks: the one
           thing about pressing this that a player cannot see coming is what it
           costs them. */
        toast('Autoplay — the caddie plays on. No records this session; press again or Esc to stop.');
    }

    function stopAuto(why) {
        if (!auto) return;
        auto = null;
        stopSim(null);
        syncSim();
        if (why) toast(why);
    }

    /* The next thing to play: a hole if this course has one left, and a whole
       course if it does not. `newRound` shuts the card and the picker on its
       way past, so a round that ended while nobody was holding the club does
       not leave one standing in front of the caddie. */
    function autoNext() {
        stopSim(null);
        if (state.holeIndex < state.course.holes.length - 1) {
            loadHole(state.holeIndex + 1);
            return;
        }
        if (state.course.isPortals && !(state.course.single && shuffleOn)) {
            newJourney();
            toast('Autoplay — another tour');
            return;
        }
        if (state.course.isShowcase) {
            newShowcase(state.course.id);
            toast('Autoplay — a new showcase');
            return;
        }
        if (state.course.isChallenge) {
            newChallenge();
            toast('Autoplay — new ground, new cups');
            return;
        }
        var id = shuffleOn ? G3.randomCourseId(shuffleOpts())
                           : G3.nextCourseId(state.course.hardOf || state.course.id);
        newRound(id);
        toast('Autoplay — ' + G3.courseById(id).name);
    }

    function tickAuto(beat) { tickWalk(auto, beat, autoNext); }

    /* ── demo mode ───────────────────────────────────────────────────────

       What an arcade cabinet does with nobody standing at it, which is where
       the idea and the shape both come from. The caddie plays a course, the
       title stands over it, and the first thing anybody does starts a game.

       It is the same `js/bot.js` the Autoplay chip drives, walking a course
       through the same `tickWalk` — what you are watching is the game playing
       itself through the club, the aim and the meter, not a recording. What
       differs is whose round it is, and where the walk goes next. Autoplay
       plays the round *you* are in and hands on to the next course down the
       list; this owns its rounds outright, deals itself a fresh one at random
       and throws every score away. Nothing that happens with nobody watching
       may reach the card, so `finishRound` is never the thing that ends a demo
       course — `demoNext` is, and it deals another. (Autoplay never reaches it
       either, for the same reason and by the same route.)

       Three rules, and all three are about not being in the way:

       - **It never interrupts a game.** The only screen it may take back is
         one with no stroke on it: the course list nobody has picked from, or
         a tee somebody walked away from before playing. Play one shot and the
         idle clock stops existing for the rest of that round.
       - **Anything leaves it.** A key, a press, a wheel, the button. And the
         press that leaves is spent on leaving — it is stopped in the capture
         phase, so the first thing you touch starts a game rather than also
         swinging the camera or taking a club on the way past.
       - **A machine that asked for less motion does not get a demo it never
         asked for.** It reads `flyWanted()`, so prefers-reduced-motion skips
         it exactly as it skips the flyover — and, just as importantly, a
         player who has pressed the ✈ chip to ask for the sweep *back* gets
         this back with it. `?demo=0` and `?demo=1` outrank both for the
         session, and a `?course=` deep link is somebody who has already
         chosen — none of those ever see it. */

    var demo = null;          // { playing, wait } while the demo is running
    var demoOverride = null;  // ?demo=…, which outranks the machine
    var idleAt = 0;           // when the last thing a person did happened
    var idleTick = 0;         // the last frame that asked

    function demoWanted() {
        if (!G3.bot) return false;
        if (demoOverride !== null) return demoOverride;
        /* And then the same three states the flyover has, off the same stored
           answer — because it is the same question, and the demo is strictly
           more of it. `reducedMotion()` is a machine's default rather than
           anybody's decision, and the ✈ chip is where a decision actually
           gets made: a player who has switched the intro sweep *on* on a
           reduce-motion machine has said in as many words that the game may
           move by itself, and until this line there was no way for them to
           say it about the demo at all — no chip, nothing but `?demo=1` in the
           address bar. Switching the sweep off says the opposite and is
           honoured the same way round. */
        return flyWanted();
    }

    /* Every kind of "somebody is there": a key, a press, a wheel, or a mouse
       crossing the window. The last one is why the idle wait can be as long as
       it is and still mean something — a reader with a hand on the mouse is
       not an empty room, and nothing else here would notice them. */
    function noteActivity() { idleAt = performance.now(); }

    function onActivity(e) {
        noteActivity();
        if (!demo) return;
        if (e && e.stopPropagation) e.stopPropagation();
        leaveDemo();
    }

    function startDemo() {
        if (demo || !G3.bot) return;
        // A fullscreen offer left over from the round nobody came back to has
        // nobody to accept it — and it is on a timer, so left alone it would
        // arrive over the demo a few seconds from now.
        dismissFsPrompt(false);
        /* And a bag left open goes back in the corner. The clubs are modelled
           on the canvas rather than laid out in the DOM, so the fade that
           takes the rest of the chrome off the demo screen cannot touch them:
           without this, walking away with the picker up leaves five cards
           floating over "The caddie is playing". */
        if (G3.bag && G3.bag.isExpanded()) { G3.bag.setExpanded(false); syncPicker(); }
        demo = { playing: false, wait: 0 };
        document.body.classList.add('demo');
        $('demo').hidden = false;
        demoRound();
        if (booted) warmTour();
    }

    /* One hole at a time, out of any course, a different kind of golf from
       the hole before it, and never one this machine has already been shown:
       `G3.demoDraw` draws the kind first and walks every hole of it once
       before it repeats any, and the list of what has been on screen lives in
       localStorage so it carries across visits. Each hole the caddie finishes
       is followed by a fresh draw rather than the next hole of the same
       course — a demo that walks one course is six holes of one world, and
       this one is the whole game. The draw is deliberately not the player's
       shuffle mode, nor the kinds they have ticked: those are about a round
       somebody is going to play, and this is not one. */
    function demoSeen() {
        try {
            var v = JSON.parse(localStorage.getItem(C.DEMO_SEEN_KEY) || '[]');
            return Array.isArray(v) ? v : [];
        } catch (e) { return []; }
    }

    /* `wipe` is from one demo round to the next, which happens in front of
       whoever is watching: the new hole is built while the portal wipe has
       the screen shut, as a tour's hole-to-hole is, instead of the picture
       freezing on the last green for the length of the build (the owner:
       "a bit stutter on the first load during the demo"). The first round
       is built under the loading screen and needs none. */
    function demoRound(wipe) {
        var last = state && state.course && !state.course.isShowcase ?
            G3.demoKey(state.course.id, state.holeIndex) : null;
        var d = G3.demoDraw(demoSeen(), { last: last });
        try { localStorage.setItem(C.DEMO_SEEN_KEY, JSON.stringify(d.seen)); } catch (e) { /* ignore */ }
        var go = function () {
            if (!demo) return;              // left while the wipe was shut
            demo.playing = false;
            demo.wait = 0;
            newRound(d.id, d.hole);
            syncDemo();
        };
        var home = G3.courseById(d.id);
        if (!G3.clubReady(home)) {
            // Nothing on screen yet to wait behind: show another hole, and
            // have this club ready for the next time it is drawn.
            G3.loadClub(home, function () {});
            demoRound(wipe);
            return;
        }
        var course = wipe && !portalBusy && home;
        if (!course) { go(); return; }
        // Held, not walked, while the screen is shut: the walk would see the
        // last hole still holed and start its hold over again.
        demo.playing = false;
        demo.wait = 1e9;
        var at = Math.max(0, Math.min(course.holes.length - 1, d.hole || 0));
        throughPortal(course.themes ? course.themes[at] : course.theme, go);
    }

    function demoNext() {
        stopSim(null);
        demoRound(true);
    }

    function syncDemo() {
        if (!demo || !state || !state.course) return;
        var hole = state.course.holes[state.holeIndex];
        $('dm-sub').textContent = state.course.name + ' · ' + hole.name +
            ' — hole ' + (state.holeIndex + 1) + ' of ' + state.course.holes.length;
    }

    function stopDemo() {
        if (!demo) return;
        demo = null;
        stopSim(null);
        // The seat goes back with the club. leaveDemo deals a fresh round on
        // top of this, which sets it again — this is for every other way out.
        if (R.cam.mode === 'demo') R.setCam({ mode: 'follow', view: 0 });
        document.body.classList.remove('demo');
        $('demo').hidden = true;
    }

    /* Out of the demo and into a game. The round on screen is the caddie's —
       a hole picked out of the middle of a course, with strokes on it nobody
       played — so it is put away before anyone is handed the club, and what
       is dealt in its place is a showcase: six holes, two of every kind,
       which is the game in one round. The course list opens over it, with the
       showcase at the top of it, so "Keep playing" is the showcase and
       anything else is one press away. */
    function leaveDemo() {
        if (!demo) return;
        maybeAutoFullscreen();
        stopDemo();
        newJourney();
        /* That round was built with nothing in front of it, so its sweep has
           already started and the picker is about to stand over it. Cut it and
           put it back to pending: it then plays when the picker closes, which
           is where it belongs and where boot() leaves it. */
        skipFly();
        state.flyPending = true;
        openMenuArriving();
    }

    // One frame of the demo: the walk, with `demoNext` for "along".
    function tickDemo(beat) { tickWalk(demo, beat, demoNext); }

    /* Nobody has touched anything for a while. Whether that is an empty room
       or somebody reading is the whole question, and it is answered off what
       is on screen rather than off the clock: a round with a stroke played on
       it is somebody's game and is never taken away, and neither is the
       how-to or a scorecard somebody is looking at. */
    function idleReady() {
        if (demo || !state || !state.world || !demoWanted()) return false;
        if (document.hidden) return false;
        if ($('howto').classList.contains('show')) return false;
        if ($('scorecard').classList.contains('show')) return false;
        // Nor while a world is still being built: they are waiting for it, not away.
        if (curtain.up) return false;
        if (state.phase !== 'aim' || state.strokes > 0) return false;
        return !anyPlayed();
    }

    function tickIdle(now) {
        // Time the page spent stuck (a world building, a phone asleep) is not time nobody touched it.
        if (idleTick && now - idleTick > 1000) idleAt += now - idleTick;
        idleTick = now;
        if (!idleReady()) { idleAt = now; return; }
        if (now - idleAt >= C.DEMO_IDLE * 1000) startDemo();
    }

    /* ── loop ───────────────────────────────────────────────────────────── */

    var intent = { show: false, yaw: 0, power: 0, loft: 0, bite: 0, over: 0, bend: 0, spin: 0, topped: false };

    // Fixed physics clock decoupled from the display refresh rate: every shot
    // (human and bot) advances in identical SIM_STEP ticks, and rendering
    // interpolates the ball between the last two physics poses so 120/144/240 Hz
    // displays stay smooth without changing how the ball rolls or bounces.
    var SIM_STEP = 1 / 60;
    var simAcc = 0;
    var prevBall = { x: 0, y: 0, z: 0, on: false };

    /* The Real courses page covers the world, so the world holds its last
       picture while the page is up and the phone's time goes to scrolling.
       It is drawn again when the window changes, because resizing the canvas
       clears it. */
    var heldCanvasSize = '';
    function behindRealMap() {
        if (!menuReal || menuTaking || !loaderGone || !$('menu').classList.contains('show')) { heldCanvasSize = ''; return false; }
        var at = [canvas.clientWidth, canvas.clientHeight, canvas.width, canvas.height].join();
        if (heldCanvasSize === at) return true;
        heldCanvasSize = at;
        return false;
    }

    /* A phone or tablet whose screen runs at 90 or 120 draws at 60 while the
       ball lies still and nobody touches the glass, which is most of a round:
       half the work, a cooler phone and frames in hand for the shot. A finger
       down, a ball moving or a flight over the hole gets every frame. The
       player's own cap (Settings) comes first. */
    var restCoarse = window.matchMedia ? window.matchMedia('(pointer: coarse)') : null;
    function resting(now) {
        return !!(restCoarse && restCoarse.matches && state && state.phase === 'aim' && !replay && !demo &&
            heldDown <= 0 && now - lastPointerAt > 1500 && !R.flying());
    }

    var lastCupPace = 1;
    function loop(now) {
        raf = requestAnimationFrame(loop);
        var cap = fpsCap || (resting(now) ? 60 : 0);
        if (!cap) capNext = 0;
        if (cap > 0) {
            var minMs = 1000 / cap;
            // 1.2ms tolerance prevents dropping every other VSync tick when
            // e.g. a 60Hz display fires at 16.5ms against a 16.67ms 60fps cap.
            if (capNext && now < capNext - 1.2) return;
            capNext = (!capNext || now - capNext > minMs) ? now + minMs : capNext + minMs;
        }
        var raw = (now - last) / 1000;
        var dt = Math.max(0, Math.min(0.05, raw));
        last = now;
        /* Counted off the raw delta, not the clamped one, and before the
           early-out. The clamp is the physics' business — it is what stops a
           dropped second from teleporting the ball through a wall — and it
           puts a floor of 20 under anything measured through it, which is a
           readout that goes blind at exactly the frame rate worth reading.
           And a frame the game had nothing to do on is still a frame the
           machine drew, which is the kind around a stall. */
        tickFps(raw);
        if (G3.backdrop && G3.backdrop.hold) G3.backdrop.hold(buildHeld(now));
        // Not on the Hole-in shelf: its picture borrows this context at its own size every frame.
        if (shopPreview && !shopFlat() && $('ball-shop') && $('ball-shop').classList.contains('show')) {
            shopPreview.tick(dt, !!shopDrag || Object.keys(shopTouches).length > 0);
        }
        if (!state || !state.world) return;
        // The same clock drives the dark edges and the ball, including the quick release.
        var cupPace = !replay && state.phase === 'rolling' && R.closePace ? R.closePace() : 1;
        if (cupPace !== lastCupPace) {
            $('cup-vignette').style.opacity = (1 - cupPace) / (1 - C.CLOSE_UP.MISS.PACE);
            lastCupPace = cupPace;
        }
        // The replay draws a world of its own and nothing else moves under it.
        if (replay) { tickReplay(dt); return; }

        /* The bot's beat between shots, and the demo's beat between holes,
           are both measured on the wall clock rather than the clamped frame
           time: they are pauses for a person to follow what just happened,
           and on a machine slow enough for the clamp to bite, a "second" of
           clamped time is several real ones. The idle clock is on the same
           wall clock for the same reason — it is counting somebody's absence,
           not the game's frames. */
        if (demo) tickDemo(Math.min(0.25, raw));
        else if (auto) tickAuto(Math.min(0.25, raw));
        // A caddie playing is not an empty room. `idleReady` would refuse
        // anyway the moment a stroke is on the card, but between two holes it
        // would not, and the demo taking a screen somebody is watching play
        // itself is the one interruption nobody asked for.
        else tickIdle(now);
        tickHoleEnd(Math.min(0.25, raw));
        if (sim) tickSim(Math.min(0.25, raw));
        if (stuckJob) tickStuckCheck();
        if (pen) tickPenalty(Math.min(0.25, raw));
        tickOracle(Math.min(0.25, raw));

        if (state.phase === 'dropping') {
            state.dropTime += dt;
            if (state.dropTime >= C.HOLE_END.HOLD) holeComplete();
        } else if (state.phase === 'rolling') {
            /* Fixed-timestep accumulator for all play (human and bot): every
               frame feeds rollDt into simAcc and drains it in SIM_STEP (1/60 s)
               ticks, matching what the bot and hole lab settle on. Physics is
               therefore identical at 30, 60, 120, 144, or 240 Hz, and the
               ball's rendered position is linearly interpolated over the
               leftover fraction below. */
            var ev, rb;
            // Watched at the hole's playback speed (C.LONG_/MINI_PLAYBACK, or the Dev
            // menu's slider); the shot itself is the same shot at any speed.
            var rollDt = dt * playback(state.world.hole);
            // A life-size ball falls three times too fast for its size.
            // Ease the view to real time over the last few inches.
            // The physics step and the replay tape keep their usual rate.
            var w = state.world, cup = w.hole.cup;
            if (!demo && G3.realHole(w.hole) && cup && !w.inAir) {
                var radii = Math.hypot(w.ball.x - cup.x, w.ball.z - cup.z) / G3.holeR(w.hole);
                var pace = Math.min(1, C.REAL_CUP_PACE / playback(w.hole));
                if (radii < 4) rollDt *= pace + (1 - pace) * Math.max(0, radii - 1) / 3;
            }
            // …and slower still for a close call, while the camera is there for it.
            rollDt *= cupPace;
            var fed = simAcc;
            simAcc = Math.min(simAcc + rollDt, 0.25);
            // The ball's own clock, for the camera director. It runs on past
            // the last tick at the same pace, so the camera never feels it.
            R.cam.shotT += simAcc - fed;
            while (simAcc >= SIM_STEP && state.phase === 'rolling') {
                rb = state.world.ball;
                prevBall.x = rb.x; prevBall.y = rb.y; prevBall.z = rb.z; prevBall.on = true;
                simAcc -= SIM_STEP;
                prevBall.path = [];
                ev = P.advance(state.world, SIM_STEP, { path: prevBall.path });
                // Another of three balls is the player's now (physics.js "multiball").
                if (ev.swapped) prevBall.on = false;
                if (!sim && lm.rec) lmTrack(SIM_STEP);
                if (tape) G3.replay.record(tape, state.world, ev);
                handleEvents(ev);
                trackBall();
                if (P.done(state.world)) { endShot(); break; }
            }
            syncDistance();
            if (state.phase === 'rolling' && !sim) tickOvershootTurn(dt);
        } else {
            simAcc = 0;
            prevBall.on = false;
            tickGate(dt);
            tickArc(dt);
            tickNeedle(dt);
            R.cam.shotT = (R.cam.shotT || 0) + dt * playback(state.world.hole);
            tickAimTurn(dt);
            syncRun();
            syncLaneScale();
            // Gates and blades keep their own time whether or not the ball is
            // rolling, so the preview you aim with is the course you will hit.
            // On the same clock as the roll, so a gate keeps one pace aimed or rolling.
            state.world.time += dt * playback(state.world.hole);
            if (state.world.hole.rung) {
                bellEv.lapsed = undefined;
                P.tickBells(state.world, bellEv);
                if (bellEv.lapsed !== undefined) bellLapsed();
            }
        }
        // The clock under an hour cup (physics.js): one tick as the cup moves on.
        if (state.world.hole.hours && !demo && (state.phase === 'aim' || state.phase === 'rolling')) {
            var hourNow = P.poseCup(state.world);
            if (hourNow !== lastHour) { if (lastHour >= 0 && A.tick) A.tick(0.3); lastHour = hourNow; }
        }
        syncBellClock();
        syncLieChip();

        // The wind gusts whether or not anything is happening, so the readout
        // under the hole name is refreshed on the frame rather than the shot.
        syncWind();
        syncBrook(now);
        // The coach shows only while a shot is the player's; asked every
        // frame so it goes the moment the ball does (`syncTutor`).
        syncShaping();
        syncTutor();
        syncAimReset();
        syncFind(now);
        syncHints(now);
        stepFlight(dt);

        // The camera rides the aim, so turning one turns the other; how far
        // round the ball it stands from there is the view dial's business
        // (R.cam.view), and the renderer puts the two together.
        R.cam.yaw = state.aim.yaw;
        R.cam.cupOrbit = !!(state.rollTurnRate || (aimTurn && aimTurn.orbit));
        R.cam.puttTurn = R.cam.cupOrbit && !!state.puttTurn;
        // One object, refilled: the renderer reads it within the call and the
        // preview compares its fields against the last frame's, so handing it a
        // fresh literal every frame was sixty allocations a second for nothing.
        // Not under the open bag: the aim is drawn over everything (depth
        // test off), so it came through the picker's dark backdrop as a
        // green chevron among the cards.
        intent.show = state.phase === 'aim' && !(G3.bag && G3.bag.isExpanded());
        intent.yaw = state.aim.yaw;
        // What the club delivers, not what the meter reads: past a full swing
        // the two are different (physics.deliver) and the cone has to draw the
        // ball that is going to be played.
        intent.power = P.deliver(state.aim.power, state.club.power, extraGain(state.club));
        /* A shaped shot is previewed as it plays when it is struck clean: off
           on its start line and bending back, low, or biting. The aim
           (intent.yaw) stays the aim — the camera rides it and the arrow
           points down it — and `bend` is how far off it the ball sets out.
           Whether the strike delivers it is the gate's business. */
        intent.loft = state.club.loft;
        intent.club = state.club.id;   // which chase follows it (render.js → chaseRides)
        intent.bite = state.club.bite || 0;
        intent.bend = intent.spin = 0;
        intent.topped = false;
        if (shapeNow() !== 'straight') {
            var fly = SW.shape(intent, swipe && swipe.contact && swipe.contact.kind === 'topped' ? 'topped' : shapeNow(), state.club.loft, state.club.bite, P.gravityOf(state.world.hole), 0, state.world.hole,
                state.aim.power / state.club.power);
            intent.loft = fly.loft;
            intent.power = fly.power;
            intent.bite = fly.bite;
            intent.bend = fly.bend;
            intent.spin = fly.spin;
            intent.topped = !!fly.topped;
        }
        // And out of a bunker, the cap the strike will put on it.
        intent.power = P.fromLie(intent.power, state.club, lieKind());
        intent.bite *= P.lieSpin(lieKind());
        // How far past a full swing this is, 0..1. The renderer opens the cone
        // by exactly the spread physics would apply — the club's ceiling is
        // the only part of that sum the renderer has no way to know.
        intent.over = P.overdraw(state.aim.power, state.club.power);
        /* The club on its way back — the swipe pulled, or the needle or the
           arc running — is the camera's cue to get into place for the shot
           (render.js → setWindup). A press with nothing loaded is not. */
        if (R.setWindup) R.setWindup(state.phase === 'aim' && !!(swipe || needle || arc) && state.aim.power >= minPower());
        var interp = state.phase === 'rolling' && simAcc > 1e-6 && prevBall.on &&
            !state.world.warping && !state.world.ride;
        var ib = state.world.ball, ix = ib.x, iy = ib.y, iz = ib.z;
        if (interp) {
            var idx = ix - prevBall.x, idy = iy - prevBall.y, idz = iz - prevBall.z;
            if (idx * idx + idy * idy + idz * idz < 1) {
                var alpha = Math.max(0, Math.min(1, simAcc / SIM_STEP));
                var at = G3.replay.along(prevBall, prevBall.path, alpha);
                ib.x = at ? at.x : prevBall.x + idx * alpha;
                ib.y = at ? at.y : prevBall.y + idy * alpha;
                ib.z = at ? at.z : prevBall.z + idz * alpha;
            } else {
                interp = false;
            }
        }
        try {
            stepPacer();
            if (!behindRealMap()) R.frame(dt, state.world, intent);
        } finally {
            if (interp) { ib.x = ix; ib.y = iy; ib.z = iz; }
        }
        syncPinTag();
        syncMap();
        syncStats();
        if (!loaderGone) {
            /* The world renderer, made while the loader still covers the
               page (backdrop.mjs → warm): it would be made a moment later
               anyway, by the first world built, and that moment was in
               front of the demo. Only where worlds are wanted at all. */
            if (R.liveWanted && G3.backdrop && G3.backdrop.warm) {
                try { G3.backdrop.warm(); } catch (e) { /* the world's own build will say */ }
            }
            G3.loadStage(5, 'Tee time!');
            hideLoader();
            sayWip();
        }

        // The sweep can end on any frame and nothing else would notice.
        takeSnap();
        syncFlyHint();
        tickGravityWarn();
        syncWipe();

        // After the frame, so the inspector's outlines are placed from the
        // same clock the course was just drawn on.
        if (G3.debug && G3.debug.on) G3.debug.frame(state.world, dt);
    }

    /* ── the loading screen ─────────────────────────────────────────────────

       index.html opens on #loader, a plate over the whole page with a ball
       chipping into a cup, and it stays up until the first frame of the course
       has actually been drawn. Before it, the page painted its chrome — the
       topbar, the meter, the bag's empty corner — while three.js parsed and the
       shaders compiled, and then the demo arrived and took half of that away
       again. Lifting the curtain off a frame that already exists is what makes
       the first thing anybody sees the game, whichever screen boot() chose. */
    var loaderGone = false;

    // A task after the frame gives the browser a chance to paint the new
    // label before the next synchronous stretch of setup.
    function loadingStep(step, text) {
        G3.loadStage(step, text);
        return new Promise(function (resolve) {
            requestAnimationFrame(function () { setTimeout(resolve, 0); });
        });
    }

    // No shot or demo exit can replace the scene between shader passes.
    function blockDuringBoot(event) {
        event.stopImmediatePropagation();
    }
    var bootEvents = ['pointerdown', 'keydown', 'wheel'];
    var loaderTimer;

    function hideLoader() {
        loaderGone = true;
        clearTimeout(loaderTimer);
        bootEvents.forEach(function (type) { window.removeEventListener(type, blockDuringBoot, true); });
        var el = $('loader');
        if (!el) return;
        el.classList.add('gone');
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 600);
    }

    /* ── boot ───────────────────────────────────────────────────────────── */

    function params() {
        var out = {};
        (location.search || '').replace(/^\?/, '').split('&').forEach(function (kv) {
            if (!kv) return;
            var p = kv.split('=');
            out[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
        });
        return out;
    }

    /* ── Pro Shop (golf ball cosmetics) ────────────────────────────────────── */

    /* One big picture, one item at a time (the owner, on somebody using the
       shop: "How to buy and equip something. Too many buttons and up and
       down. Perhaps we can have only one precis of the different stuff so you
       swipe and move between options"). A swipe on the picture, its arrows or
       the rail of ticks under it moves along the shelf, and one button does
       whatever can be done with what is showing. Nothing scrolls. */
    var shopPreview = null;
    var shopDrag = null;
    var shopFromMenu = false;
    var shopFromCard = false;
    var shopTab = 'balls';
    /* The eight shelves: the slot each is worn on, its catalog, how to find an
       item in it, what is worn now, and what one and several are called. */
    var SHOP = {
        balls: { slot: 'ball', list: 'BALLS', byId: 'ballById', worn: 'equippedBall', one: 'ball', many: 'balls' },
        clubs: { slot: 'club', list: 'CLUB_FINISHES', byId: 'clubFinishById', worn: 'equippedClub', one: 'finish', many: 'finishes' },
        bags: { slot: 'bag', list: 'BAG_SKINS', byId: 'bagSkinById', worn: 'equippedBag', one: 'bag', many: 'bags' },
        fits: { slot: 'outfit', list: 'OUTFITS', byId: 'outfitById', worn: 'equippedOutfit', one: 'outfit', many: 'outfits' },
        cele: { slot: 'cele', list: 'CELEBRATIONS', byId: 'celebrationById', worn: 'equippedCele', one: 'celebration', many: 'celebrations' },
        trails: { slot: 'trail', list: 'TRAILS', byId: 'trailById', worn: 'equippedTrail', one: 'trail', many: 'trails' },
        caddies: { slot: 'caddie', list: 'CADDIES', byId: 'caddieById', worn: 'equippedCaddie', one: 'caddie', many: 'caddies' },
        flags: { slot: 'flag', list: 'FLAGS', byId: 'flagById', worn: 'equippedFlag', one: 'flag', many: 'flags' }
    };
    // The item showing on each shelf, by tab; none yet is the one worn.
    var shopAt = {};
    function shopSave() { return state && state.save ? state.save : S.load(); }
    function shopWorn(save) { return S[SHOP[shopTab].worn](save); }
    function shopShowing() { return shopAt[shopTab] || shopWorn(shopSave()); }
    // What is on the open shelf for this player: everything but a retired item they do not own.
    function shopList(save) {
        return (G3[SHOP[shopTab].list] || []).filter(function (b) { return S.stocked(save, b); });
    }
    /* The three shelves shown as flat moving pictures (the celebration, the
       trail, the flag) rather than on the 3D stage, whose preview is left alone. */
    function shopFlat() { return shopTab === 'cele' || shopTab === 'trails' || shopTab === 'flags'; }
    // Which club of the set the Clubs shelf's 3D preview is showing: a tap on it brings the next.
    var shopClubId = 'iron';
    var SHOP_CLUBS = ['iron', 'wedge', 'putter', 'driver'];
    function nextShopClub() { return SHOP_CLUBS[(SHOP_CLUBS.indexOf(shopClubId) + 1) % SHOP_CLUBS.length]; }
    function shopTier(save, id) {
        return S.tierStatus ? S.tierStatus(save, id) : { tier: 1, name: '', locked: false, open: true, have: 0, need: 0 };
    }

    function applyEquippedBall(overrideId) {
        if (!R.setBallStyle) return;
        var save = state && state.save ? state.save : S.load();
        var id = (overrideId && G3.ballById && G3.ballById(overrideId).id === overrideId)
            ? overrideId
            : (S.equippedBall ? S.equippedBall(save) : 'tour-white');
        R.setBallStyle(id);
        if (G3.bag && G3.bag.setFinish && S.equippedClub && G3.clubFinishById) {
            G3.bag.setFinish(G3.clubFinishById(S.equippedClub(save)));
        }
        if (R.setCelebration && S.equippedCele) R.setCelebration(S.equippedCele(save));
        if (R.setTrail && S.equippedTrail) R.setTrail(S.equippedTrail(save));
        if (R.setFlag && S.equippedFlag) R.setFlag(S.equippedFlag(save));
        if (G3.bag && G3.bag.setSkin && S.equippedBag && G3.bagSkinById) {
            var bagId = S.equippedBag(save);
            G3.bag.setSkin(bagId === 'bag-stock' ? null : G3.bagSkinById(bagId));
        }
        if (G3.bag && G3.bag.setOutfit && S.equippedOutfit && G3.outfitById) G3.bag.setOutfit(G3.outfitById(S.equippedOutfit(save)));
        if (G3.bag && G3.bag.setCaddie && S.equippedCaddie) G3.bag.setCaddie(G3.caddieById(S.equippedCaddie(save)).animal);
    }

    /* A celebration, drawn flat (celebrate.js moves it): a strip of green
       seen from just above, the cup and its flag, and the effect over them in
       the same units the course uses. The shop's live preview and every card
       on its shelf are this one picture. */
    function drawCeleFrame(canvas, fx) {
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        var w = canvas.width, h = canvas.height;
        var k = h / 8.5, cx = w * 0.5, gy = h * 0.84;
        var sky = ctx.createLinearGradient(0, 0, 0, gy);
        sky.addColorStop(0, '#10140d');
        sky.addColorStop(1, '#2a3122');
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        var turf = ctx.createLinearGradient(0, gy - h * 0.06, 0, h);
        turf.addColorStop(0, '#3d5a2c');
        turf.addColorStop(1, '#1f2e17');
        ctx.fillStyle = turf;
        ctx.beginPath();
        ctx.ellipse(cx, gy + h * 0.05, w * 0.62, h * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(0, gy + h * 0.05, w, h);
        // The cup and the flag.
        ctx.fillStyle = '#0b0d08';
        ctx.beginPath();
        ctx.ellipse(cx, gy, k * 0.42, k * 0.13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#d9d3c0';
        ctx.lineWidth = Math.max(1, k * 0.07);
        ctx.beginPath(); ctx.moveTo(cx + k * 0.05, gy); ctx.lineTo(cx + k * 0.05, gy - k * 3.2); ctx.stroke();
        ctx.fillStyle = '#c9a352';
        ctx.beginPath();
        ctx.moveTo(cx + k * 0.08, gy - k * 3.2);
        ctx.lineTo(cx + k * 1.1, gy - k * 2.9);
        ctx.lineTo(cx + k * 0.08, gy - k * 2.6);
        ctx.closePath();
        ctx.fill();
        if (!fx) return;
        function sx(x, z) { return cx + (x + z * 0.18) * k; }
        function sy(y, z) { return gy - y * k + z * k * 0.28; }
        ctx.globalCompositeOperation = 'lighter';
        fx.beams.forEach(function (b) {
            if (b.oa <= 0) return;
            var top = gy - b.oh * k, bw = b.or * k;
            var gr = ctx.createLinearGradient(0, gy, 0, top);
            var col = 'rgba(' + Math.round(b.c[0] * 255) + ',' + Math.round(b.c[1] * 255) + ',' + Math.round(b.c[2] * 255) + ',';
            gr.addColorStop(0, col + b.oa + ')');
            gr.addColorStop(0.35, col + (b.oa * 0.55) + ')');
            gr.addColorStop(1, col + '0)');
            ctx.fillStyle = gr;
            // Soft across: a dozen widths, one over the other.
            ctx.globalAlpha = 0.11;
            for (var m = 1; m <= 12; m++) ctx.fillRect(cx - bw * m / 6, top, bw * m / 3, gy - top);
            ctx.globalAlpha = 1;
        });
        fx.rings.forEach(function (r) {
            if (r.oa <= 0) return;
            ctx.strokeStyle = 'rgb(' + Math.round(r.c[0] * 255) + ',' + Math.round(r.c[1] * 255) + ',' + Math.round(r.c[2] * 255) + ')';
            ctx.globalAlpha = Math.min(1, r.oa);
            ctx.lineWidth = Math.max(1.2, r.or * k * 0.035);
            ctx.beginPath();
            ctx.ellipse(cx, gy, r.or * k, r.or * k * 0.28, 0, 0, Math.PI * 2);
            ctx.stroke();
        });
        var i, p, px, py, r;
        ctx.globalCompositeOperation = 'source-over';
        if (fx.hole) {
            // The black hole, flat: a glowing disc feeding a horizon that is properly black.
            var hx = sx(0, 0), hy = sy(fx.hole.y, 0), hr = fx.hole.size * 0.3 * fx.hole.open * k;
            ctx.globalCompositeOperation = 'lighter';
            var disc = ctx.createRadialGradient(hx, hy, hr * 0.9, hx, hy, hr * 3.2);
            disc.addColorStop(0, 'rgba(214,176,255,0.95)');
            disc.addColorStop(0.25, 'rgba(140,90,255,0.55)');
            disc.addColorStop(1, 'rgba(90,60,255,0)');
            ctx.fillStyle = disc;
            ctx.beginPath(); ctx.arc(hx, hy, hr * 3.2, 0, Math.PI * 2); ctx.fill();
            ctx.globalCompositeOperation = 'source-over';
            ctx.fillStyle = '#000';
            ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.fill();
        }
        /* The Easter egg's ducks are the course's 3D ducks, drawn by the shop's
           preview context through this picture's own mapping; a flat duck
           tipped the way the real one is stands in where there is no WebGL. */
        if ((fx.ducks && fx.ducks.length) || fx.props.length) {
            var drawn = shopPreview && shopPreview.ducks && shopPreview.ducks(fx, canvas, { cx: cx, gy: gy, k: k });
            if (!drawn && fx.ducks && G3.celebrate.drawDuck) {
                fx.ducks.slice().sort(function (a, b) { return a.oz - b.oz; }).forEach(function (d) {
                    if (d.oa <= 0 || d.os <= 0) return;
                    var dx = sx(d.ox, d.oz), dy = sy(d.oy, d.oz);
                    ctx.save();
                    ctx.translate(dx, dy);
                    ctx.rotate(d.roll || 0);
                    G3.celebrate.drawDuck(ctx, 0, -d.os * k * 0.32, d.os * k * 1.1, d.flip, 1);
                    ctx.restore();
                });
            }
            ctx.globalCompositeOperation = 'source-over';
        }
        for (i = 0; i < fx.parts.length; i++) {
            p = fx.parts[i];
            if (p.add || p.oa <= 0 || p.duck) continue;
            drawSpriteFlat(ctx, p, sx(p.ox, p.oz), sy(p.oy, p.oz), k);
        }
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        for (i = 0; i < fx.parts.length; i++) {
            p = fx.parts[i];
            if (!p.add || p.oa <= 0) continue;
            px = sx(p.ox, p.oz); py = sy(p.oy, p.oz);
            if (p.kind === 'glow' || p.kind === 'puff' || p.kind === 'glint') { drawSpriteFlat(ctx, p, px, py, k); continue; }
            // A spark is a streak back the way it came.
            var qx = sx(p.ox - p.rx, p.oz - p.rz), qy = sy(p.oy - p.ry, p.oz - p.rz);
            if (Math.abs(qx - px) + Math.abs(qy - py) < 0.5) qx += 0.5;
            r = Math.max(1, p.os * k);
            ctx.globalAlpha = Math.min(1, p.oa) * 0.5;
            ctx.strokeStyle = 'rgb(' + Math.round(Math.min(1, p.or) * 255) + ',' + Math.round(Math.min(1, p.og) * 255) + ',' + Math.round(Math.min(1, p.ob) * 255) + ')';
            ctx.lineWidth = r;
            ctx.beginPath(); ctx.moveTo(qx, qy); ctx.lineTo(px, py); ctx.stroke();
            ctx.globalAlpha = Math.min(1, p.oa);
            ctx.lineWidth = r * 0.45;
            ctx.beginPath(); ctx.moveTo((qx + px) / 2, (qy + py) / 2); ctx.lineTo(px, py); ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
    }

    // One particle that is not a spark, as render.js SPRITE_FS draws it: a puff, paper, a coin, a bubble, a ball, a flash.
    function drawSpriteFlat(ctx, p, x, y, k) {
        var r = Math.max(0.6, p.os * k * 0.5), tip = Math.abs(p.tip), dim = 1, g;
        if (p.kind === 'paper') dim = p.tip > 0 ? 0.66 + 0.34 * tip : 0.5 + 0.2 * tip;
        else if (p.kind === 'coin') dim = 0.68 + 0.32 * tip;
        var rgb = [p.or, p.og, p.ob].map(function (c) { return Math.round(Math.min(1, c * dim) * 255); }).join(',');
        ctx.globalAlpha = Math.min(1, p.oa);
        if (p.kind === 'glint') {
            ctx.fillStyle = 'rgb(' + rgb + ')';
            ctx.beginPath();
            for (g = 0; g < 8; g++) ctx.lineTo(x + Math.cos(g * Math.PI / 4) * r * (g % 2 ? 0.14 : 1), y + Math.sin(g * Math.PI / 4) * r * (g % 2 ? 0.14 : 1));
            ctx.fill();
            return;
        }
        if (p.kind === 'puff' || p.kind === 'cloud' || p.kind === 'glow') {
            g = ctx.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, 'rgba(' + rgb + ',1)');
            g.addColorStop(p.kind === 'cloud' ? 0.6 : 0.45, 'rgba(' + rgb + ',' + (p.kind === 'cloud' ? 0.9 : 0.35) + ')');
            g.addColorStop(1, 'rgba(' + rgb + ',0)');
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
            return;
        }
        ctx.fillStyle = 'rgb(' + rgb + ')';
        if (p.kind === 'bubble') { drawTrailShape(ctx, 1, x, y, r, rgb); return; }
        if (p.kind === 'paper' || p.kind === 'coin') {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(p.turn);
            ctx.scale(1, Math.max(0.14, tip));
            if (p.kind === 'paper') ctx.fillRect(-r * 0.72, -r * 0.46, r * 1.44, r * 0.92);
            else {
                ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = 'rgba(255,236,170,0.8)';
                ctx.lineWidth = r * 0.22;
                ctx.beginPath(); ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2); ctx.stroke();
            }
            ctx.restore();
            return;
        }
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }

    /* The Easter egg turns up by itself: once the save has finished enough
       different holes (balls.js `unlock`), it is given — not equipped, since
       the player chose what they celebrate with — and a quack says so. Asked
       after every hole that is recorded and once at boot, for a save that was
       already past the mark when the egg went in. */
    function checkSecrets(quiet) {
        if (!S.grantSecrets || !state || !state.save) return;
        var res = S.grantSecrets(state.save);
        if (!res.given.length) return;
        state.save = S.save(res.save);
        if (quiet) return;
        if (A.quack) A.quack();
        res.given.forEach(function (b) {
            toast('🦆 Something quacked in the Pro Shop: ' + b.name + ' is yours. Equip it on the Hole-in shelf.', 'good', 6000);
        });
        if (S.availableStars) syncShopNew(state.save, S.availableStars(state.save));
    }

    // The "???" card: the green and the flag, and a question over them.
    function drawMysteryCard(canvas) {
        drawCeleFrame(canvas, null);
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.save();
        ctx.fillStyle = '#c9a352';
        ctx.font = '700 ' + Math.round(canvas.height * 0.42) + 'px "Barlow Semi Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', canvas.width * 0.3, canvas.height * 0.42);
        ctx.restore();
    }

    // The shop's preview plays the inspected celebration on a loop while its shelf is open.
    var celeLoop = null;
    function playCelePreview(id) {
        var cv = $('shop-cele-preview');
        if (!cv || !G3.celebrate) return;
        if (celeLoop && celeLoop.id === id) return;
        stopCelePreview();
        var me = celeLoop = { id: id, fx: G3.celebrate.start(id), last: 0, rest: 0 };
        function tick(now) {
            if (celeLoop !== me) return;
            var dt = me.last ? Math.min(0.05, (now - me.last) / 1000) : 1 / 60;
            me.last = now;
            if (me.fx.done) {
                me.rest += dt;
                if (me.rest > 0.5) { me.fx = G3.celebrate.start(id); me.rest = 0; }
            } else G3.celebrate.step(me.fx, dt);
            drawCeleFrame(cv, me.fx.done ? null : me.fx);
            me.raf = requestAnimationFrame(tick);
        }
        me.raf = requestAnimationFrame(tick);
    }
    // …and the inspected trail, the same way, on the same canvas.
    function playTrailPreview(id) {
        var cv = $('shop-cele-preview');
        if (!cv || !G3.trails) return;
        if (celeLoop && celeLoop.id === id) return;
        stopCelePreview();
        var me = celeLoop = { id: id, trail: true, demo: G3.trails.demo(id), last: 0 };
        function tick(now) {
            if (celeLoop !== me) return;
            var dt = me.last ? Math.min(0.05, (now - me.last) / 1000) : 1 / 60;
            me.last = now;
            G3.trails.stepDemo(me.demo, dt);
            drawTrailFrame(cv, me.demo);
            me.raf = requestAnimationFrame(tick);
        }
        me.raf = requestAnimationFrame(tick);
    }

    /* A flag, drawn flat: flag.js paints it, and here it flies from its pin
       over the green in upright slices, each a little on from the last along
       the wave and lit by which way it leans. The free one shows the flag of
       the course that is open. The shop's live preview and the achievement
       cards. */
    var flagPrints = {};
    function flagPrint(id) {
        var d = G3.flag.bought(id) || G3.flag.designFor(state && state.world ? state.world.hole : null, state && state.course ? state.course.theme : ''), hit = flagPrints[d.key];
        if (hit) return hit;
        var cv = flagPrints[d.key] = document.createElement('canvas');
        cv.width = 512; cv.height = 580;                  // the front in the top half, 1.77 to 1
        G3.flag.paint(cv, d, 512 / 290);
        G3.flag.whenFont(function () { G3.flag.paint(cv, d, 512 / 290); });
        return cv;
    }
    function drawFlagFrame(canvas, id, t) {
        var ctx = canvas.getContext('2d');
        if (!ctx || !G3.flag) return;
        var w = canvas.width, h = canvas.height, cv = flagPrint(id), n = 96, i;
        var fw = Math.min(w * 0.72, h * 0.98), fh = fw / 1.77, x0 = (w - fw) / 2, y0 = h * 0.15, gy = h * 0.86;
        var sky = ctx.createLinearGradient(0, 0, 0, gy);
        sky.addColorStop(0, '#46606a');
        sky.addColorStop(1, '#a9b7a2');
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#3f6b3a';
        ctx.fillRect(0, gy, w, h - gy);
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.beginPath(); ctx.ellipse(x0, gy + (h - gy) * 0.4, h * 0.045, h * 0.014, 0, 0, Math.PI * 2); ctx.fill();
        var pole = Math.max(2, h * 0.014);
        ctx.fillStyle = '#e9e4d4';
        ctx.fillRect(x0 - pole / 2, y0 - h * 0.03, pole, gy + (h - gy) * 0.4 - y0 + h * 0.03);
        for (i = 0; i < n; i++) {
            // Whole pixels, or the edges of the slices show as threads.
            var xa = Math.round(x0 + i / n * fw), xb = Math.round(x0 + (i + 1) / n * fw);
            if (xb <= xa) continue;
            var u = i / n, amp = fh * 0.075 * Math.sqrt(u), ph = u * 7.5 - t * 4.2;
            var y = y0 + Math.sin(ph) * amp + fh * 0.07 * u * u, lean = Math.cos(ph) * Math.sqrt(u);
            ctx.drawImage(cv, u * cv.width, 0, cv.width / n, cv.height / 2, xa, y, xb - xa, fh);
            ctx.fillStyle = lean > 0 ? 'rgba(255,255,255,' + (lean * 0.13).toFixed(3) + ')' : 'rgba(0,0,0,' + (-lean * 0.26).toFixed(3) + ')';
            ctx.fillRect(xa, y, xb - xa, fh);
        }
    }
    function playFlagPreview(id) {
        var cv = $('shop-cele-preview');
        if (!cv || !G3.flag || (celeLoop && celeLoop.id === id)) return;
        stopCelePreview();
        var me = celeLoop = { id: id };
        function tick(now) {
            if (celeLoop !== me) return;
            drawFlagFrame(cv, id, now / 1000);
            me.raf = requestAnimationFrame(tick);
        }
        me.raf = requestAnimationFrame(tick);
    }

    // trails.js → SHAPES, as render.js → SPRITE_FS draws them. The colour is already on `ctx`.
    function drawTrailShape(ctx, shape, x, y, r, rgb) {
        if (shape === 1) {
            var film = ctx.createLinearGradient(x, y - r, x, y + r);
            film.addColorStop(0, 'rgb(' + rgb + ')');
            film.addColorStop(1, '#ff9ef2');
            ctx.strokeStyle = film;
            ctx.lineWidth = Math.max(1, r * 0.13);
            ctx.beginPath(); ctx.arc(x, y, r * 0.9, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fill();
            ctx.fillStyle = '#fff';
            ctx.beginPath(); ctx.arc(x - r * 0.38, y - r * 0.42, r * 0.15, 0, Math.PI * 2); ctx.fill();
        } else ctx.fillRect(x - r * 0.88, y - r * 0.88, r * 1.76, r * 1.76);
    }

    /* A trail, drawn flat (trails.js moves it): a ball chipped across a
       strip of green at dusk, landing and rolling out to the flag, with its
       lines behind it and the particles it pours off. The
       shop's live preview and every card on the Trails shelf. */
    function drawTrailFrame(canvas, d) {
        var ctx = canvas.getContext('2d');
        if (!ctx || !d) return;
        var w = canvas.width, h = canvas.height;
        var k = w / 26, cx = w * 0.5, gy = h * 0.8, u = d.u || 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        var sky = ctx.createLinearGradient(0, 0, 0, gy);
        // Lighter than the celebrations' dusk: one of the trails is black ink.
        sky.addColorStop(0, '#2b352f');
        sky.addColorStop(1, '#8a917c');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        var turf = ctx.createLinearGradient(0, gy - h * 0.05, 0, h);
        turf.addColorStop(0, '#3d5a2c');
        turf.addColorStop(1, '#1f2e17');
        ctx.fillStyle = turf;
        ctx.fillRect(0, gy - h * 0.05, w, h);
        function sx(x, z) { return cx + (x + z * 0.18) * k; }
        function sy(y, z) { return gy - y * k + z * k * 0.28; }
        // The cup and flag it rolls out towards.
        var fx0 = sx(11.2, 0), fy0 = sy(0, 0);
        ctx.fillStyle = '#0b0d08';
        ctx.beginPath(); ctx.ellipse(fx0, fy0, k * 0.55, k * 0.16, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#d9d3c0';
        ctx.lineWidth = Math.max(1, k * 0.09);
        ctx.beginPath(); ctx.moveTo(fx0, fy0); ctx.lineTo(fx0, fy0 - k * 4.2); ctx.stroke();
        ctx.fillStyle = '#c9a352';
        ctx.beginPath();
        ctx.moveTo(fx0, fy0 - k * 4.2); ctx.lineTo(fx0 - k * 1.5, fy0 - k * 3.8); ctx.lineTo(fx0, fy0 - k * 3.4);
        ctx.closePath(); ctx.fill();
        var T = G3.trails, st = T.style(d.id), parts = d.fx.parts, i, p, r, px, py;
        // Matter first (smoke, mist, slime), in normal blend.
        for (i = 0; i < parts.length; i++) {
            p = parts[i];
            if (p.add || p.oa <= 0.002) continue;
            px = sx(p.ox, p.oz); py = sy(p.oy, p.oz); r = Math.max(0.8, p.os * k * 0.5);
            var rgbM = Math.round(p.or * 255) + ',' + Math.round(p.og * 255) + ',' + Math.round(p.ob * 255);
            if (p.soft) {
                var puff = ctx.createRadialGradient(px, py, 0, px, py, r);
                puff.addColorStop(0, 'rgba(' + rgbM + ',' + Math.min(1, p.oa) + ')');
                puff.addColorStop(1, 'rgba(' + rgbM + ',0)');
                ctx.globalAlpha = 1;
                ctx.fillStyle = puff;
                ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
            } else {
                ctx.globalAlpha = Math.min(1, p.oa);
                ctx.fillStyle = 'rgb(' + rgbM + ')';
                if (p.shape) { drawTrailShape(ctx, p.shape, px, py, r, rgbM); continue; }
                ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = 'rgba(255,255,255,0.55)';
                ctx.beginPath(); ctx.arc(px - r * 0.32, py - r * 0.34, r * 0.3, 0, Math.PI * 2); ctx.fill();
            }
        }
        ctx.globalAlpha = 1;
        // The lines, strand by strand, laid out as render.js drawTrail does it.
        var hist = d.hist, j, live = 0, W = u * k;
        while (live < hist.length && d.clock - hist[live].t < st.life) live++;
        ctx.lineCap = 'butt';
        for (j = 0; j < st.strands; j++) {
            var last = null;
            for (i = 0; i < live; i++) {
                var hi = hist[i], f = 1 - (d.clock - hi.t) / st.life, c = T.strand(d.id, j, f, d.clock, hi.w, hi.t);
                // Up square to the way it came; sideways is mostly into the picture.
                var a = hist[Math.min(live - 1, i + 1)], b = hist[Math.max(0, i - 1)];
                var tx = b.x - a.x, ty = b.y - a.y, tl = Math.sqrt(tx * tx + ty * ty) || 1;
                var q = { x: sx(hi.x, hi.z) + (-ty / tl * c[6] + 0.3 * c[5]) * W, y: sy(hi.y, hi.z) - (tx / tl * c[6] - 0.35 * c[5]) * W, w: c[3] * W * 2, h: c[7] * W, a: c[4],
                    c: [c[0], c[1], c[2]].map(function (v) { return Math.round(Math.min(1, v) * 255); }).join(',') };
                q.y = Math.min(q.y, sy(0, hi.z) - q.w * 0.5);
                if (last && q.a > 0.01) {
                    if (q.h > 0) {
                        var veil = ctx.createLinearGradient(0, q.y, 0, q.y - q.h);
                        veil.addColorStop(0, 'rgba(' + q.c + ',' + Math.min(1, q.a * 0.75) + ')');
                        veil.addColorStop(0.5, 'rgba(' + q.c + ',' + Math.min(1, q.a * 0.25) + ')');
                        veil.addColorStop(1, 'rgba(' + q.c + ',0)');
                        ctx.fillStyle = veil;
                        ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(q.x, q.y); ctx.lineTo(q.x, q.y - q.h); ctx.lineTo(last.x, last.y - last.h); ctx.fill();
                    } else {
                        ctx.strokeStyle = 'rgba(' + q.c + ',' + Math.min(1, q.a) + ')';
                        ctx.lineWidth = Math.max(0.9, q.w * 0.85);
                        // A hair past the join, or every one shows as a tick across the line.
                        ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(q.x + (q.x - last.x) * 0.06, q.y + (q.y - last.y) * 0.06); ctx.stroke();
                    }
                }
                last = q;
            }
        }
        // The ball.
        ctx.globalCompositeOperation = 'source-over';
        var bx = sx(d.ball.x, d.ball.z), by = sy(d.ball.y, d.ball.z), br = u * k;
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath(); ctx.ellipse(sx(d.ball.x, d.ball.z), sy(0, d.ball.z), br * 1.1, br * 0.32, 0, 0, Math.PI * 2); ctx.fill();
        var bg = ctx.createRadialGradient(bx - br * 0.35, by - br * 0.4, br * 0.1, bx, by, br);
        bg.addColorStop(0, '#ffffff');
        bg.addColorStop(1, '#a9aca2');
        ctx.fillStyle = bg;
        ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
        // Light last (glitter, flames, sparks), over the ball.
        ctx.globalCompositeOperation = 'lighter';
        for (i = 0; i < parts.length; i++) {
            p = parts[i];
            if (!p.add || p.oa <= 0.002) continue;
            px = sx(p.ox, p.oz); py = sy(p.oy, p.oz); r = Math.max(0.8, p.os * k * 0.5);
            var rgbL = Math.round(p.or * 255) + ',' + Math.round(p.og * 255) + ',' + Math.round(p.ob * 255);
            var gl = ctx.createRadialGradient(px, py, 0, px, py, r);
            gl.addColorStop(0, 'rgba(' + rgbL + ',' + Math.min(1, p.oa) + ')');
            gl.addColorStop(0.35, 'rgba(' + rgbL + ',' + (Math.min(1, p.oa) * 0.6) + ')');
            gl.addColorStop(1, 'rgba(' + rgbL + ',0)');
            ctx.fillStyle = gl;
            ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
    }

    function stopCelePreview() {
        if (celeLoop && celeLoop.raf) cancelAnimationFrame(celeLoop.raf);
        celeLoop = null;
    }

    function hexCss(n) { return '#' + ('000000' + (n >>> 0).toString(16)).slice(-6); }

    /* A club finish, drawn: an iron's blade with its cavity in the paint, the
       hosel and shaft rising out of it and the grip at the top. The stock
       finish has no single paint, so its cavity carries the bag's colours. */
    function drawClubSwatch(canvas, f) {
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        var w = canvas.width, h = canvas.height;
        ctx.clearRect(0, 0, w, h);
        var head = f.head != null ? hexCss(f.head) : '#9aa6b4';
        var grip = hexCss(f.grip != null ? f.grip : 0x1d2127);
        ctx.save();
        ctx.lineCap = 'round';
        // Shaft, then grip.
        ctx.strokeStyle = '#aeb7c0';
        ctx.lineWidth = w * 0.035;
        ctx.beginPath(); ctx.moveTo(w * 0.40, h * 0.66); ctx.lineTo(w * 0.70, h * 0.10); ctx.stroke();
        ctx.strokeStyle = grip;
        ctx.lineWidth = w * 0.06;
        ctx.beginPath(); ctx.moveTo(w * 0.62, h * 0.25); ctx.lineTo(w * 0.73, h * 0.04); ctx.stroke();
        // Blade.
        ctx.fillStyle = head;
        ctx.beginPath();
        ctx.moveTo(w * 0.36, h * 0.62);
        ctx.lineTo(w * 0.44, h * 0.60);
        ctx.quadraticCurveTo(w * 0.80, h * 0.55, w * 0.88, h * 0.66);
        ctx.quadraticCurveTo(w * 0.92, h * 0.86, w * 0.80, h * 0.90);
        ctx.lineTo(w * 0.22, h * 0.90);
        ctx.quadraticCurveTo(w * 0.12, h * 0.88, w * 0.16, h * 0.80);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.fillRect(w * 0.22, h * 0.86, w * 0.58, h * 0.025);
        // Cavity badge in the paint.
        var cols = f.paint != null ? [hexCss(f.paint)] : (f.colors || ['#38bdf8']);
        var bx = w * 0.30, bw = w * 0.48, by = h * 0.70, bh = h * 0.11;
        if (f.glow) {
            // The extreme finishes glow, so their swatch does too.
            ctx.shadowColor = hexCss(f.emissive);
            ctx.shadowBlur = w * 0.12;
        }
        for (var i = 0; i < cols.length; i++) {
            ctx.fillStyle = cols[i];
            ctx.fillRect(bx + bw * i / cols.length, by, bw / cols.length + 0.5, bh);
        }
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.lineWidth = Math.max(1, w * 0.012);
        ctx.strokeRect(bx, by, bw, bh);
        ctx.restore();
    }

    /* A bag skin, drawn flat: the bag's side, its print or colour, the band
       with the name and the piping. Stands in for the 3D still until it is
       ready, and for good without WebGL. */
    function drawBagSwatch(canvas, k) {
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        var w = canvas.width, h = canvas.height, cols = k.colors || ['#1b2b4b', '#eef2f7', '#38bdf8'];
        ctx.clearRect(0, 0, w, h);
        var x0 = w * 0.32, x1 = w * 0.68, top = h * 0.12, bot = h * 0.92;
        ctx.fillStyle = cols[0];
        ctx.beginPath();
        ctx.moveTo(x0, top); ctx.lineTo(x1, top); ctx.lineTo(x1 - w * 0.02, bot); ctx.lineTo(x0 + w * 0.02, bot);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = cols[1] || cols[0];
        ctx.fillRect(x0, h * 0.30, x1 - x0, h * 0.14);
        ctx.fillStyle = cols[2] || cols[1];
        ctx.fillRect(x0, h * 0.29, x1 - x0, h * 0.015);
        ctx.fillRect(x0, h * 0.44, x1 - x0, h * 0.015);
        ctx.fillStyle = '#191e26';
        ctx.fillRect(x0 - w * 0.02, top - h * 0.03, x1 - x0 + w * 0.04, h * 0.05);
        ctx.fillRect(x0, bot - h * 0.03, x1 - x0, h * 0.04);
    }

    // A caddie without WebGL: a head in its colours, and the eyes.
    function drawCaddieSwatch(canvas, b) {
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        var w = canvas.width, h = canvas.height;
        function dot(ink, x, y, r) { ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(w * x, h * y, h * r, 0, Math.PI * 2); ctx.fill(); }
        ctx.clearRect(0, 0, w, h);
        dot(b.colors[0], 0.5, 0.55, 0.30);
        if (!b.animal) return;
        [0.38, 0.62].forEach(function (x) { dot('#ffffff', x, 0.42, 0.13); dot('#08080a', x, 0.46, 0.07); });
    }

    // An outfit without WebGL: shirt, trousers and hat on a stick man.
    function drawFitSwatch(canvas, f) {
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        var w = canvas.width, h = canvas.height, c = f.colors;
        function box(ink, x, y, bw, bh) { ctx.fillStyle = ink; ctx.fillRect(w * x, h * y, w * bw, h * bh); }
        ctx.clearRect(0, 0, w, h);
        box(c[1], 0.40, 0.56, 0.09, 0.34); box(c[1], 0.51, 0.56, 0.09, 0.34);
        box(c[0], 0.38, 0.32, 0.24, 0.27); box(c[0], 0.29, 0.33, 0.08, 0.16); box(c[0], 0.63, 0.33, 0.08, 0.16);
        ctx.fillStyle = '#f2bb90';
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.21, h * 0.10, 0, Math.PI * 2); ctx.fill();
        box(c[2], 0.38, 0.09, 0.24, 0.08);
    }

    function drawBallSwatch(canvas, ball) {
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        var w = canvas.width, h = canvas.height, cx = w * 0.5, cy = h * 0.5, rad = w * 0.42;
        ctx.clearRect(0, 0, w, h);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.clip();

        var sw = ball.swatch || {};
        var grd;
        if (sw.type === 'divide') {
            ctx.fillStyle = sw.left;
            ctx.fillRect(0, 0, w, cy);
            ctx.fillStyle = sw.right;
            ctx.fillRect(0, cy, w, h - cy);
        } else if (sw.type === 'camo') {
            ctx.fillStyle = sw.palette[0];
            ctx.fillRect(0, 0, w, h);
            var spots = [[0.3, 0.35, 0.24, 1], [0.72, 0.62, 0.26, 2], [0.5, 0.2, 0.18, 3], [0.25, 0.72, 0.2, 3], [0.68, 0.28, 0.17, 1]];
            for (var si = 0; si < spots.length; si++) {
                ctx.fillStyle = sw.palette[spots[si][3]];
                ctx.beginPath();
                ctx.ellipse(w * spots[si][0], h * spots[si][1], rad * spots[si][2] * 1.4, rad * spots[si][2], 0.5 * si, 0, Math.PI * 2);
                ctx.fill();
            }
        } else if (sw.type === 'rainbow' || sw.type === 'holo') {
            grd = ctx.createLinearGradient(0, 0, w, h);
            grd.addColorStop(0, '#ff5f87');
            grd.addColorStop(0.28, '#ffd452');
            grd.addColorStop(0.56, '#4be0c8');
            grd.addColorStop(0.82, '#6d83ff');
            grd.addColorStop(1, '#e87aff');
            ctx.fillStyle = grd;
            ctx.fillRect(0, 0, w, h);
        } else if (sw.type === 'magma') {
            ctx.fillStyle = '#1b1514';
            ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = '#ff6524';
            ctx.lineWidth = w * 0.055;
            ctx.beginPath();
            ctx.moveTo(w * 0.18, h * 0.35);
            ctx.lineTo(w * 0.48, h * 0.46);
            ctx.lineTo(w * 0.78, h * 0.28);
            ctx.moveTo(w * 0.48, h * 0.46);
            ctx.lineTo(w * 0.56, h * 0.82);
            ctx.stroke();
            ctx.strokeStyle = '#ffd15c';
            ctx.lineWidth = w * 0.02;
            ctx.stroke();
        } else if (sw.type === 'plasma') {
            grd = ctx.createRadialGradient(cx, cy, rad * 0.05, cx, cy, rad);
            grd.addColorStop(0, '#ffe6fb');
            grd.addColorStop(0.18, '#c46bff');
            grd.addColorStop(0.5, '#2a0f4f');
            grd.addColorStop(1, '#0a0418');
            ctx.fillStyle = grd;
            ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = '#ffb3f5';
            ctx.lineWidth = Math.max(1.2, w * 0.02);
            [[0.95, -0.35], [-0.8, -0.7], [-0.6, 0.85], [0.55, 0.9]].forEach(function (e) {
                ctx.beginPath();
                ctx.moveTo(cx, cy);
                ctx.quadraticCurveTo(cx + e[0] * rad * 0.35 + e[1] * rad * 0.18, cy + e[1] * rad * 0.35 - e[0] * rad * 0.18,
                    cx + e[0] * rad * 0.82, cy + e[1] * rad * 0.82);
                ctx.stroke();
            });
        } else if (sw.type === 'cyber') {
            ctx.fillStyle = '#120f24';
            ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = '#33f0ff';
            ctx.lineWidth = Math.max(1.5, w * 0.025);
            for (var g = 0.28; g <= 0.75; g += 0.22) {
                ctx.beginPath(); ctx.moveTo(0, h * g); ctx.lineTo(w, h * g); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(w * g, 0); ctx.lineTo(w * g, h); ctx.stroke();
            }
            ctx.strokeStyle = '#ff47b6';
            ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(w, cy); ctx.stroke();
        } else if (sw.type === 'glass') {
            grd = ctx.createRadialGradient(cx - rad * 0.28, cy - rad * 0.28, rad * 0.08, cx, cy, rad);
            grd.addColorStop(0, '#eafcff');
            grd.addColorStop(0.45, '#6cd3e6');
            grd.addColorStop(0.82, '#2d8b9e');
            grd.addColorStop(1, '#bfefff');
            ctx.fillStyle = grd;
            ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = '#38efb8';
            ctx.beginPath();
            ctx.moveTo(cx, cy - rad * 0.34);
            ctx.lineTo(cx + rad * 0.28, cy);
            ctx.lineTo(cx, cy + rad * 0.34);
            ctx.lineTo(cx - rad * 0.28, cy);
            ctx.closePath();
            ctx.fill();
        } else if (sw.type === 'featherie') {
            ctx.fillStyle = sw.base;
            ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = sw.dark;
            ctx.lineWidth = w * 0.07;
            ctx.beginPath();
            ctx.moveTo(cx - rad, cy - rad * 0.35);
            ctx.bezierCurveTo(cx - rad * 0.3, cy + rad * 0.55, cx + rad * 0.3, cy + rad * 0.55, cx + rad, cy - rad * 0.35);
            ctx.stroke();
            ctx.strokeStyle = sw.thread;
            ctx.lineWidth = Math.max(1, w * 0.022);
            ctx.setLineDash([w * 0.035, w * 0.03]);
            ctx.stroke();
            ctx.setLineDash([]);
        } else if (sw.type === 'aurora') {
            ctx.fillStyle = '#0a1430';
            ctx.fillRect(0, 0, w, h);
            grd = ctx.createLinearGradient(0, h * 0.25, 0, h * 0.7);
            grd.addColorStop(0, 'rgba(164, 107, 255, 0)');
            grd.addColorStop(0.35, 'rgba(164, 107, 255, 0.85)');
            grd.addColorStop(0.7, 'rgba(60, 240, 160, 0.95)');
            grd.addColorStop(1, 'rgba(60, 240, 160, 0)');
            ctx.fillStyle = grd;
            ctx.beginPath();
            ctx.moveTo(0, h * 0.5);
            ctx.bezierCurveTo(w * 0.3, h * 0.2, w * 0.6, h * 0.7, w, h * 0.35);
            ctx.lineTo(w, h * 0.6);
            ctx.bezierCurveTo(w * 0.6, h * 0.95, w * 0.3, h * 0.45, 0, h * 0.75);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#eef3ff';
            [[0.3, 0.22], [0.62, 0.18], [0.75, 0.8], [0.22, 0.85], [0.5, 0.88]].forEach(function (st) {
                ctx.fillRect(w * st[0], h * st[1], Math.max(1, w * 0.02), Math.max(1, w * 0.02));
            });
        } else if (sw.type === 'singularity') {
            grd = ctx.createRadialGradient(cx, cy, rad * 0.35, cx, cy, rad);
            grd.addColorStop(0, '#07060b');
            grd.addColorStop(0.55, '#090710');
            grd.addColorStop(0.76, '#ffb84d');
            grd.addColorStop(0.92, '#8e5bff');
            grd.addColorStop(1, '#1c1230');
            ctx.fillStyle = grd;
            ctx.fillRect(0, 0, w, h);
        } else {
            ctx.fillStyle = sw.base || '#f5f3ea';
            ctx.fillRect(0, 0, w, h);
            if (sw.type === 'stripe') {
                ctx.fillStyle = sw.accent || '#b9382c';
                ctx.fillRect(w * 0.14, cy - h * 0.032, w * 0.72, h * 0.064);
            } else if (sw.type === 'triple') {
                ctx.fillStyle = sw.side;
                ctx.fillRect(w * 0.12, cy - h * 0.11, w * 0.76, h * 0.04);
                ctx.fillRect(w * 0.12, cy + h * 0.07, w * 0.76, h * 0.04);
                ctx.fillStyle = sw.center;
                ctx.fillRect(w * 0.12, cy - h * 0.035, w * 0.76, h * 0.07);
            } else if (sw.type === 'dots') {
                var pts = [[0.34, 0.35], [0.66, 0.35], [0.5, 0.56], [0.34, 0.72], [0.68, 0.68]];
                for (var di = 0; di < pts.length; di++) {
                    ctx.fillStyle = di % 2 ? sw.b : sw.a;
                    ctx.beginPath(); ctx.arc(w * pts[di][0], h * pts[di][1], rad * 0.14, 0, Math.PI * 2); ctx.fill();
                }
            } else if (sw.type === 'pentagon') {
                var ppts = [[0.5, 0.32], [0.3, 0.56], [0.7, 0.56], [0.5, 0.78]];
                ctx.fillStyle = sw.accent;
                for (var pi = 0; pi < ppts.length; pi++) {
                    ctx.beginPath();
                    for (var k = 0; k < 5; k++) {
                        var ang = k * Math.PI * 2 / 5 - Math.PI / 2;
                        var px = w * ppts[pi][0] + Math.cos(ang) * rad * 0.22;
                        var py = h * ppts[pi][1] + Math.sin(ang) * rad * 0.22;
                        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
                    }
                    ctx.closePath(); ctx.fill();
                }
            } else if (sw.type === 'splatter') {
                var sp = [[0.35, 0.32, 0.18, 0], [0.66, 0.42, 0.16, 1], [0.46, 0.68, 0.2, 2], [0.28, 0.64, 0.12, 3], [0.68, 0.72, 0.11, 0]];
                for (var qi = 0; qi < sp.length; qi++) {
                    ctx.fillStyle = sw.palette[sp[qi][3]];
                    ctx.beginPath(); ctx.arc(w * sp[qi][0], h * sp[qi][1], rad * sp[qi][2], 0, Math.PI * 2); ctx.fill();
                }
            } else if (sw.type === 'carbon') {
                ctx.fillStyle = sw.weave;
                for (var cyi = 0; cyi < h; cyi += 10) {
                    for (var cxi = (cyi % 20 ? 5 : 0); cxi < w; cxi += 10) ctx.fillRect(cxi, cyi, 5, 5);
                }
                ctx.fillStyle = sw.ring;
                ctx.fillRect(0, cy - h * 0.045, w, h * 0.09);
            }
        }

        // Subtle dimple texture dots + spherical shading + top specular highlight
        ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
        for (var dr = -3; dr <= 3; dr++) {
            for (var dc = -3; dc <= 3; dc++) {
                var dx = cx + dc * rad * 0.27 + (dr % 2 ? rad * 0.135 : 0);
                var dy = cy + dr * rad * 0.24;
                if (Math.hypot(dx - cx, dy - cy) < rad * 0.88) {
                    ctx.beginPath(); ctx.arc(dx, dy, rad * 0.055, 0, Math.PI * 2); ctx.fill();
                }
            }
        }
        var shade = ctx.createRadialGradient(cx - rad * 0.32, cy - rad * 0.32, rad * 0.1, cx, cy, rad);
        shade.addColorStop(0, 'rgba(255, 255, 255, 0.36)');
        shade.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
        shade.addColorStop(1, 'rgba(0, 0, 0, 0.44)');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
    }

    /* The grid's thumbnails are stills of the real ball (shopPreview.snapshot),
       taken once per ball per visit and kept. The 2D swatch above stands in
       until a ball's still is ready, and for good when there is no WebGL.
       A few a frame, so opening the shop does not wait on every shader. */
    var shopThumbs = {};
    var shopThumbQueue = [];
    var shopThumbTimer = 0;
    function queueShopThumb(id, sw) {
        if (!shopPreview || !shopPreview.snapshot) return;
        shopThumbQueue.push({ id: id, sw: sw });
        if (!shopThumbTimer) shopThumbTimer = requestAnimationFrame(takeShopThumbs);
    }
    function takeShopThumbs() {
        shopThumbTimer = 0;
        var took = 0;
        while (shopThumbQueue.length && took < 3) {
            var job = shopThumbQueue.shift();
            var img = shopThumbs[job.id];
            if (!img) {
                img = document.createElement('canvas');
                img.width = job.sw.width;
                img.height = job.sw.height;
                if (!shopPreview.snapshot(job.id, img)) { shopThumbQueue.length = 0; break; }
                shopThumbs[job.id] = img;
                took++;
            }
            if (job.sw.isConnected) {
                var c = job.sw.getContext('2d');
                c.clearRect(0, 0, job.sw.width, job.sw.height);
                c.drawImage(img, 0, 0);
            }
        }
        if (took) {
            // Put the live preview back as it was: its size, its subject, a frame.
            restoreShopPreview();
            shopPreview.resize();
            if (!shopFlat()) shopPreview.tick(0, false);
        }
        if (shopThumbQueue.length) shopThumbTimer = requestAnimationFrame(takeShopThumbs);
    }

    // The live preview on whatever the open shelf is showing.
    function restoreShopPreview() {
        if (!shopPreview || shopFlat()) return;
        var b = G3[SHOP[shopTab].byId](shopShowing());
        if (shopTab === 'clubs') shopPreview.setClub(b, shopClubId);
        else if (shopTab === 'bags') shopPreview.setBag(b);
        else if (shopTab === 'fits') shopPreview.setOutfit(b);
        else if (shopTab === 'caddies') shopPreview.setCaddie(b.animal);
        else shopPreview.setStyle(b.id);
    }

    // The picture `dx` pixels off its place, following a finger or coming back to rest.
    function shiftShop(dx, ms) {
        var v = $('shop-view');
        v.style.transition = ms ? 'transform ' + ms + 'ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity ' + ms + 'ms' : 'none';
        v.style.transform = dx ? 'translateX(' + dx + 'px)' : '';
        v.style.opacity = dx ? Math.max(0.15, 1 - Math.abs(dx) / 260) : '';
    }

    // Show an item; it comes in from the side it was on.
    function showShopItem(id, dir) {
        if (id === shopShowing()) { shiftShop(0, 180); return; }
        shopAt[shopTab] = id;
        drawShop();
        if (!dir) { shiftShop(0); return; }
        shiftShop(dir * 130);
        void $('shop-view').offsetWidth;     // the start has to be laid out for the slide to have one
        shiftShop(0, 240);
    }

    /* Inspect (the owner: "would be nice to have inspect option here where we
       can run the fun inspect animation as well (where you can spin it around
       etc)"). The picture fills the panel and is turned by hand; a club opens
       with its own show from the bag (bag.js → ROUTINES), and taking hold of
       it ends the show. */
    var shopLook = false, shopTouches = {};
    function openShopInspect() {
        if (!shopPreview || shopFlat()) return;
        shopLook = true;
        shopTouches = {};
        shiftShop(0);
        $('ball-shop').querySelector('.modal-inner').classList.add('inspecting');
        $('shop-hands').hidden = false;
        $('shop-play').hidden = shopTab !== 'clubs';
        shopPreview.inspect(true);
        shopPreview.resize();
        playShopShow();
        $('shop-look-done').focus({ preventScroll: true });
    }
    function playShopShow() {
        shopPreview.play(function (beat) {
            if (!A.inspect || !shopLook) return;
            A.inspect(beat);
            if (beat === 'twirl') [0.22, 0.44, 0.66].forEach(function (d) { setTimeout(function () { A.inspect('swish'); }, d * 1000); });
        });
    }
    function closeShopInspect() {
        if (!shopLook) return;
        shopLook = false;
        $('ball-shop').querySelector('.modal-inner').classList.remove('inspecting');
        $('shop-hands').hidden = true;
        shopPreview.inspect(false);
        drawShop();
        $('shop-look').focus({ preventScroll: true });
    }
    function shopSpread() {
        var k = Object.keys(shopTouches), a = shopTouches[k[0]], b = shopTouches[k[1]];
        return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    }
    function wireShopInspect(stage) {
        $('shop-look').addEventListener('click', openShopInspect);
        $('shop-look-done').addEventListener('click', closeShopInspect);
        $('shop-play').addEventListener('click', playShopShow);
        stage.addEventListener('pointerdown', function (e) {
            if (!shopLook || e.target.closest('button')) return;
            shopTouches[e.pointerId] = { x: e.clientX, y: e.clientY, t: e.timeStamp };
            shopPreview.hold();
            try { stage.setPointerCapture(e.pointerId); } catch (er) { /* a finger already gone */ }
        });
        stage.addEventListener('pointermove', function (e) {
            var p = shopLook && shopTouches[e.pointerId];
            if (!p) return;
            var was = shopSpread(), dx = e.clientX - p.x, dy = e.clientY - p.y, dt = (e.timeStamp - p.t) / 1000;
            shopTouches[e.pointerId] = { x: e.clientX, y: e.clientY, t: e.timeStamp };
            if (was) shopPreview.zoom(shopSpread() / Math.max(1, was));
            else shopPreview.turn(dx * 0.011, dy * 0.011, dt);
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (type) {
            stage.addEventListener(type, function (e) {
                var p = shopTouches[e.pointerId];
                delete shopTouches[e.pointerId];
                // Held still before it was let go: it stays where it was put.
                if (p && shopLook && e.timeStamp - p.t > 90) shopPreview.hold();
            });
        });
        stage.addEventListener('wheel', function (e) {
            if (!shopLook) return;
            e.preventDefault();
            shopPreview.zoom(Math.exp(-e.deltaY * 0.0015));
        }, { passive: false });
    }

    function stepShop(dir) {
        var list = shopList(shopSave()), at = shopShowing(), i = 0;
        list.forEach(function (b, k) { if (b.id === at) i = k; });
        var next = list[i + dir];
        if (next) showShopItem(next.id, dir);
        else shiftShop(0, 180);
    }

    function openShop(inspectId) {
        if (!$('ball-shop')) return;
        shopFromMenu = $('menu') && $('menu').classList.contains('show');
        if (shopFromMenu) $('menu').className = 'modal';
        shopFromCard = !shopFromMenu && $('scorecard') && $('scorecard').classList.contains('show');
        if (shopFromCard) $('scorecard').className = 'modal';
        // Every shelf opens on what is worn, unless an item was asked for.
        shopAt = {};
        if (typeof inspectId === 'string') shopAt[shopTab] = inspectId;
        $('ball-shop').className = 'modal show';
        if (!shopPreview && R.createBallPreview) shopPreview = R.createBallPreview($('shop-preview'));
        shiftShop(0);
        drawShop();
    }

    function closeShop() {
        if (!$('ball-shop') || !$('ball-shop').classList.contains('show')) return;
        closeShopInspect();
        $('ball-shop').className = 'modal';
        stopCelePreview();
        if (shopFromMenu) {
            shopFromMenu = false;
            openMenu();
        } else if (shopFromCard) {
            shopFromCard = false;
            cardShop(state && state.phase === 'finished' ? {} : null);
            $('scorecard').className = 'modal show';
        }
    }

    // The Easter egg, not yet earned: a "???" with a hint and the count, over the bare flag.
    function shopHidden(save, b) { return !!b.secret && !S.ownsBall(save, b.id); }

    // Could it be bought this minute?
    function shopCanBuy(save, b, avail) {
        return !S.ownsBall(save, b.id) && !b.secret && b.cost <= avail &&
            !shopTier(save, b.id).locked && !S.lockStatus(save, b.id).locked;
    }

    /* The rail: a tick an item, in five groups for the tiers. Moss is owned,
       brass can be bought now, the rest are waiting; the tall one is showing.
       It says how long the shelf is and where on it you are, and a finger
       drawn along it goes there. */
    function drawShopRail(save, list, cur, avail) {
        var rail = $('shop-rail'), at = 0, group = null, tier = -1;
        rail.innerHTML = '';
        list.forEach(function (b, i) {
            if (b.id === cur.id) at = i;
            var n = b.tier || 0;
            if (n !== tier) {
                tier = n;
                group = document.createElement('span');
                group.className = 'sr-tier' + (shopTier(save, b.id).open ? '' : ' shut');
                rail.appendChild(group);
            }
            var tick = document.createElement('i');
            tick.className = (S.ownsBall(save, b.id) ? 'own' : shopCanBuy(save, b, avail) ? 'can' : '') + (b.id === cur.id ? ' here' : '');
            tick.setAttribute('data-id', b.id);
            group.style.flexGrow = group.children.length + 1;
            group.appendChild(tick);
        });
        rail.setAttribute('aria-valuemax', list.length);
        rail.setAttribute('aria-valuenow', at + 1);
        rail.setAttribute('aria-valuetext', cur.name + ', ' + (at + 1) + ' of ' + list.length);
        $('shop-prev').disabled = at <= 0;
        $('shop-next').disabled = at >= list.length - 1;
        return at;
    }

    function drawShop() {
        if (!$('ball-shop')) return;
        var save = shopSave(), sh = SHOP[shopTab], list = shopList(save);
        var avail = S.availableStars(save), worn = shopWorn(save);
        if (!list.some(function (b) { return b.id === shopShowing(); })) shopAt[shopTab] = worn;
        var cur = G3[sh.byId](shopShowing());
        var cele = shopTab === 'cele', flat = shopFlat(), fits = shopTab === 'fits';
        var gear = !flat && shopTab !== 'balls';
        // The clubs, bags and outfits are the real models on the 3D stage; flat swatches only without WebGL.
        var gear3d = !!(shopPreview && shopPreview.setClub);

        $('shop-avail').textContent = '\u2605 ' + avail;
        Array.prototype.forEach.call($('shop-tabs').querySelectorAll('button[data-tab]'), function (btn) {
            var on = btn.getAttribute('data-tab') === shopTab;
            btn.classList.toggle('on', on);
            btn.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        $('shop-preview-wrap').hidden = flat || (gear && !gear3d);
        $('shop-club-wrap').hidden = !(gear && !gear3d);
        $('shop-cele-wrap').hidden = !flat;
        var tap = $('shop-tap');
        tap.hidden = !(shopTab === 'clubs' && gear3d);
        tap.textContent = 'Tap for the ' + nextShopClub();
        $('shop-look').hidden = $('shop-preview-wrap').hidden || !shopPreview;

        $('shop-dev-bar').hidden = !dev;
        if (dev) {
            var allOwned = (G3.SHOP_ITEMS || []).every(function (x) { return S.ownsBall(save, x.id); });
            $('shop-dev-unlock-all').textContent = allOwned ? '\u2713 All Unlocked' : 'Unlock Everything';
            $('shop-dev-unlock-all').disabled = allOwned;
            $('shop-dev-reset').hidden = !(Array.isArray(save.freeBalls) && save.freeBalls.length);
        }

        // The picture. The flat ones are drawn at the size the stage came out at.
        if (flat) {
            var pic = $('shop-cele-preview'), dpr = Math.min(window.devicePixelRatio || 1, 2);
            var pw = Math.round(pic.clientWidth * dpr), ph = Math.round(pic.clientHeight * dpr);
            if (pw && ph && (pic.width !== pw || pic.height !== ph)) { pic.width = pw; pic.height = ph; }
        }
        var mystery = shopHidden(save, cur);
        if (!flat) stopCelePreview();
        if (mystery) { stopCelePreview(); drawMysteryCard($('shop-cele-preview')); }
        else if (cele) playCelePreview(cur.id);
        else if (shopTab === 'flags') playFlagPreview(cur.id);
        else if (flat) playTrailPreview(cur.id);
        else if (gear && !gear3d) {
            var flatCv = $('shop-club-preview');
            if (shopTab === 'clubs') drawClubSwatch(flatCv, cur);
            else if (shopTab === 'bags') drawBagSwatch(flatCv, cur);
            else if (shopTab === 'caddies') drawCaddieSwatch(flatCv, cur);
            else drawFitSwatch(flatCv, cur);
        } else if (shopPreview) {
            restoreShopPreview();
            shopPreview.resize();
            shopPreview.tick(0, false);
        }

        // The words: what it is, where it sits, and what stands in the way of it.
        var at = drawShopRail(save, list, cur, avail);
        var owned = S.ownsBall(save, cur.id), on = worn === cur.id;
        var lock = S.lockStatus(save, cur.id), tier = shopTier(save, cur.id);
        var eggHave = mystery ? Math.min(cur.unlock.need, S.lockProgress(save, cur.unlock.key)) : 0;
        $('shop-d-name').textContent = mystery ? '???' : cur.name;
        // Worn is said by the button; saying it here as well was saying it twice.
        $('shop-d-cost').textContent = mystery ? 'Not for sale' : on ? '' : owned ? 'Yours' : '\u2605 ' + cur.cost;
        $('shop-d-cost').classList.toggle('own', owned);
        $('shop-d-meta').textContent = (cur.secret ? 'Secret' : tier.name) + ' \u00b7 ' + (at + 1) + ' of ' + list.length;
        $('shop-d-blurb').textContent = mystery ? cur.hint : (cur.blurb || '') +
            (fits ? (C.GOLFER ? ' Worn on the real courses.' : ' The golfer is switched off, so only the club is showing.') : '');
        var why = '';
        if (!owned && !mystery) {
            if (tier.locked) {
                why = 'The ' + tier.name + ' tier opens when you own ' + tier.left + ' more ' + (tier.left === 1 ? sh.one : sh.many) + ' from before it.';
            } else if (cur.lock) {
                why = (lock.met ? '\u2713 ' : '') + lock.text + ' (' + lock.have + ' of ' + lock.need + ')';
            }
        }
        $('shop-d-lock').hidden = !why;
        $('shop-d-lock').textContent = why;
        $('shop-d-lock').classList.toggle('met', !tier.locked && lock.met);

        // The one button: `does` is what a press of it is for.
        var act = $('shop-d-action'), does = '', says;
        if (mystery) says = eggHave + ' of ' + cur.unlock.need + ' holes';
        else if (on && fits && !C.GOLFER) { does = 'golfer'; says = 'Turn the golfer on to see it'; }
        else if (on) says = '\u2713 In use';
        else if (owned) { does = 'equip'; says = cur.id === 'cad-none' ? 'Play without a caddie' : 'Use this ' + sh.one; }
        else if (shopCanBuy(save, cur, avail)) { does = 'buy'; says = 'Buy for \u2605 ' + cur.cost; }
        else if (dev) { does = 'dev'; says = 'Unlock (dev)'; }
        else if (tier.locked) says = '\ud83d\udd12 ' + tier.left + ' more ' + (tier.left === 1 ? sh.one : sh.many) + ' first';
        else if (lock.locked) { does = 'goal'; says = '\ud83d\udd12 See the achievement'; }
        else says = (cur.cost - avail) + ' more \u2605 needed';
        act.textContent = says;
        act.disabled = !does;
        act.className = 'shop-action' + (does === 'golfer' ? ' equip' : does ? ' ' + does : '');
        act.setAttribute('data-does', does);
    }

    function onShopAction() {
        var save = shopSave(), id = shopShowing(), b = G3[SHOP[shopTab].byId](id);
        var does = $('shop-d-action').getAttribute('data-does');
        if (does === 'golfer') { toggleGolfer(); drawShop(); return; }
        if (does === 'goal') { openAchievements(); return; }
        var res = does === 'equip' ? S.equipBall(save, id) : does === 'dev' ? S.unlockBallFree(save, id)
            : does === 'buy' ? S.buyBall(save, id) : null;
        if (!res || !res.ok) return;
        var slot = SHOP[shopTab].slot;
        var ladderWas = does !== 'equip' ? S.tierLadder(save, slot) : null;
        if (state) state.save = S.save(res.save);
        else S.save(res.save);
        // A purchase that opened a tier (or two): say which.
        if (ladderWas && !b.secret) {
            var opened = S.tierLadder(res.save, slot).filter(function (t, i) { return t.open && !ladderWas[i].open; });
            if (opened.length) {
                toast('\ud83d\udd13 ' + opened.map(function (t) { return t.name; }).join(' and ') +
                    (opened.length > 1 ? ' tiers are' : ' tier is') + ' open', 'good', 4200);
            }
        }
        applyEquippedBall();
        drawShop();
        syncShopNew(res.save, S.availableStars(res.save));
    }

    /* ── Achievements ───────────────────────────────────────────────────
       Each lock in balls.js (G3.SHOP_LOCKS), in G3.SHOP_LOCK_ORDER, with how
       far along it is (scoring.lockProgress) and every shop item that asks
       for it. Counted from the save, so it says what the shop says. */
    var achFromMenu = false;
    var achFromShop = false;

    function achievementRows(save) {
        var L = G3.SHOP_LOCKS || {};
        var order = G3.SHOP_LOCK_ORDER || Object.keys(L);
        var items = G3.SHOP_ITEMS || G3.BALLS || [];
        return order.filter(function (k) { return L[k]; }).map(function (k) {
            var have = S.lockProgress ? Math.min(L[k].need, S.lockProgress(save, k)) : 0;
            return {
                key: k, title: L[k].title || k, text: L[k].text, need: L[k].need, have: have,
                met: have >= L[k].need,
                items: items.filter(function (b) { return b.lock === k; })
            };
        });
    }

    function openAchievements() {
        if (!$('achievements')) return;
        achFromMenu = $('menu') && $('menu').classList.contains('show');
        if (achFromMenu) $('menu').className = 'modal';
        achFromShop = $('ball-shop') && $('ball-shop').classList.contains('show');
        if (achFromShop) $('ball-shop').className = 'modal';
        // The real-ball thumbnails come from the shop's preview renderer.
        if (!shopPreview && R.createBallPreview) shopPreview = R.createBallPreview($('shop-preview'));
        drawAchievements();
        $('achievements').className = 'modal show';
        $('achievements').querySelector('.modal-inner').scrollTop = 0;
    }

    function closeAchievements(toShop) {
        if (!$('achievements') || !$('achievements').classList.contains('show')) return;
        $('achievements').className = 'modal';
        if (toShop) return;
        if (achFromShop) { achFromShop = false; $('ball-shop').className = 'modal show'; drawShop(); }
        else if (achFromMenu) { achFromMenu = false; openMenu(); }
    }

    function drawAchievements() {
        var save = state && state.save ? state.save : S.load();
        var avail = S.availableStars ? S.availableStars(save) : 0;
        var rows = achievementRows(save);
        var list = $('ach-list');
        list.innerHTML = '';
        $('ach-count').textContent = rows.filter(function (r) { return r.met; }).length + ' / ' + rows.length;
        rows.forEach(function (r) {
            var li = document.createElement('li');
            li.className = 'ach-row' + (r.met ? ' met' : '');
            var head = document.createElement('div');
            head.className = 'ach-head';
            var mark = document.createElement('span');
            mark.className = 'ach-mark';
            mark.textContent = r.met ? '\u2713' : '\ud83d\udd12';
            head.appendChild(mark);
            var words = document.createElement('div');
            words.className = 'ach-words';
            var t = document.createElement('b');
            t.textContent = r.title;
            var d = document.createElement('span');
            d.textContent = r.text;
            words.appendChild(t);
            words.appendChild(d);
            head.appendChild(words);
            var n = document.createElement('span');
            n.className = 'ach-num';
            n.textContent = r.have + ' / ' + r.need;
            head.appendChild(n);
            li.appendChild(head);
            var bar = document.createElement('span');
            bar.className = 'ach-bar';
            var fill = document.createElement('i');
            fill.style.width = Math.round(100 * r.have / r.need) + '%';
            bar.appendChild(fill);
            li.appendChild(bar);
            if (r.items.length) {
                var un = document.createElement('div');
                un.className = 'ach-unlocks';
                var lab = document.createElement('span');
                lab.className = 'ach-label';
                lab.textContent = 'Unlocks';
                un.appendChild(lab);
                r.items.forEach(function (b) {
                    var club = b.kind === 'club', cele = b.kind === 'cele', bagItem = b.kind === 'bag', trail = b.kind === 'trail';
                    var owned = S.ownsBall && S.ownsBall(save, b.id);
                    var it = document.createElement('button');
                    it.type = 'button';
                    it.className = 'ach-item' + (owned ? ' owned' : '');
                    var cv = document.createElement('canvas');
                    cv.width = cv.height = 116;
                    if (cele) { if (G3.celebrate) drawCeleFrame(cv, G3.celebrate.peek(b.id)); }
                    else if (trail) { if (G3.trails) drawTrailFrame(cv, G3.trails.peekDemo(b.id)); }
                    else if (b.kind === 'flag') drawFlagFrame(cv, b.id, 0.6);
                    else if (shopThumbs[b.id]) cv.getContext('2d').drawImage(shopThumbs[b.id], 0, 0);
                    else {
                        if (club) drawClubSwatch(cv, b); else if (bagItem) drawBagSwatch(cv, b); else if (b.kind === 'outfit') drawFitSwatch(cv, b); else if (b.kind === 'caddie') drawCaddieSwatch(cv, b); else drawBallSwatch(cv, b);
                        queueShopThumb(b.id, cv);
                    }
                    it.appendChild(cv);
                    var nm = document.createElement('span');
                    nm.className = 'ach-item-name';
                    nm.textContent = b.name + (club ? ' clubs' : bagItem ? ' bag' : trail ? ' trail' : b.kind === 'flag' ? ' flag' : '');
                    it.appendChild(nm);
                    var st = document.createElement('span');
                    st.className = 'ach-item-st';
                    st.textContent = owned ? 'Owned'
                        : !r.met ? '\u2605 ' + b.cost + ' once done'
                        : avail >= b.cost ? 'Ready \u00b7 \u2605 ' + b.cost
                        : '\u2605 ' + b.cost;
                    if (!owned && r.met && avail >= b.cost) it.classList.add('ready');
                    it.appendChild(st);
                    it.addEventListener('click', function () {
                        var back = achFromMenu;
                        closeAchievements(true);
                        shopTab = Object.keys(SHOP).filter(function (k) { return SHOP[k].slot === S.slotOf(b); })[0];
                        openShop(b.id);
                        if (back) shopFromMenu = true;
                    });
                    un.appendChild(it);
                });
                li.appendChild(un);
            }
            list.appendChild(li);
        });
    }

    /* ── Handicap ───────────────────────────────────────────────────────
       handicap.js has the rules and the save the rounds; this draws them:
       a tab a handicap, the figure, the graph and the latest rounds. */
    var hcpTab = 'golf', hcpSpan = 20, hcpFrom = null;

    function hcpList(kind) {
        var save = state && state.save ? state.save : S.load();
        return (save.hcp && save.hcp[kind]) || [];
    }

    function hcpDate(t) {
        return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    }

    // "down 2.1", "up 0.4" or "no change", and the arrow.
    function hcpMove(was, now) {
        var d = Math.round((now - was) * 10) / 10;
        return d === 0 ? 'no change' : (d < 0 ? '\u2193 down ' : '\u2191 up ') + Math.abs(d).toFixed(1);
    }

    function hcpCourse(e) {
        var c = G3.COURSES.filter(function (k) { return k.id === e.c; })[0];
        return c ? c.name : /^showcase/.test(e.c) ? 'Showcase' : /^challenge/.test(e.c) ? 'Challenge' : 'Multiverse';
    }

    function syncHandicap(save) {
        var el = $('menu-hcp-text');
        if (!el || !save.hcp) return;
        el.textContent = G3.handicap.KINDS.map(function (k) {
            return k.name + ' ' + G3.handicap.format(G3.handicap.current(save.hcp[k.id]));
        }).join(' \u00b7 ');
    }

    // The finished round's card says what it did to the handicap.
    function cardHandicap(res) {
        var el = $('card-hcp'), h = res && res.hcp;
        if (!el) return;
        el.hidden = !h;
        if (!h) return;
        var left = 3 - h.save.hcp[h.kind].length;
        hcpTab = h.kind;
        $('card-hcp-now').textContent = 'Handicap ' + G3.handicap.format(h.now);
        $('card-hcp-sub').textContent = (h.kind === 'mini' ? 'Mini golf' : 'Golf') + ' \u00b7 ' +
            (left > 0 ? left + ' more ' + (left === 1 ? 'round' : 'rounds') + ' until it moves' : hcpMove(h.was, h.now));
    }

    function openHandicap() {
        hcpFrom = ['menu', 'scorecard'].filter(shown)[0] || null;
        if (hcpFrom) $(hcpFrom).className = 'modal';
        $('handicap').className = 'modal show';
        $('handicap').querySelector('.modal-inner').scrollTop = 0;
        drawHandicap();
    }

    function closeHandicap() {
        if (!shown('handicap')) return;
        $('handicap').className = 'modal';
        var from = hcpFrom;
        hcpFrom = null;
        if (from === 'menu') openMenu();
        else if (from) $(from).className = 'modal show';
    }

    function drawHandicap() {
        var H = G3.handicap, tabs = $('hcp-tabs');
        tabs.innerHTML = '';
        H.KINDS.forEach(function (k) {
            var b = document.createElement('button');
            b.type = 'button';
            b.setAttribute('role', 'tab');
            b.setAttribute('aria-selected', k.id === hcpTab ? 'true' : 'false');
            b.className = k.id === hcpTab ? 'on' : '';
            b.textContent = k.name + ' ' + H.format(H.current(hcpList(k.id)));
            b.addEventListener('click', function () { hcpTab = k.id; drawHandicap(); });
            tabs.appendChild(b);
        });
        var list = hcpList(hcpTab), n = list.length;
        $('hcp-now').textContent = H.format(H.current(list));
        $('hcp-move').textContent = n >= 3 ? hcpMove(list[n - 2].h, list[n - 1].h) + ' last round'
            : (3 - n) + ' more ' + (n === 2 ? 'round' : 'rounds') + ' until it moves';
        $('hcp-kind').textContent = H.KINDS.filter(function (k) { return k.id === hcpTab; })[0].blurb;
        var clubs = $('hcp-clubs');
        clubs.hidden = hcpTab !== 'golf';
        clubs.textContent = realMode !== 'auto' ? 'Club lengths on the real courses are set by hand, in Settings & help during a hole there.'
            : 'Your clubs on the real courses follow this: ' + realReach(golfHcp()) + '. The lower it is, the longer they hit.';
        $('hcp-range').hidden = n <= 20;
        [].forEach.call($('hcp-range').children, function (b) {
            var on = +b.getAttribute('data-n') === hcpSpan;
            b.className = on ? 'on' : '';
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        drawHcpChart(list, n > 20 && hcpSpan ? n - hcpSpan : 0);
        drawHcpRounds(list);
    }

    /* The graph: the handicap as a line, each round's result as a dot behind
       it, a round a step along. A finger or the arrow keys read off a round. */
    function drawHcpChart(list, from) {
        var box = $('hcp-chart'), show = list.slice(from), n = show.length;
        box.innerHTML = '';
        $('hcp-legend').hidden = !n;
        if (!n) {
            var none = document.createElement('p');
            none.className = 'hcp-none';
            none.textContent = 'No rounds yet. Finish a round of six holes or more and the graph starts here.';
            box.appendChild(none);
            return;
        }
        var F = G3.handicap.format;
        var W = Math.max(240, box.clientWidth), Hh = 220, L = 34, Rr = 40, T = 14, B = 26;
        var lo = Infinity, hi = -Infinity;
        show.forEach(function (e) { lo = Math.min(lo, e.h, e.d); hi = Math.max(hi, e.h, e.d); });
        var step = [2, 5, 10, 20, 50].filter(function (s) { return (hi - lo) / s <= 5; })[0] || 100;
        lo = Math.floor(lo / step) * step;
        hi = Math.max(lo + step, Math.ceil(hi / step) * step);
        var X = function (i) { return n === 1 ? (L + W - Rr) / 2 : L + (W - L - Rr) * i / (n - 1); };
        var Y = function (v) { return T + (Hh - T - B) * (hi - v) / (hi - lo); };
        var s = '', v, last = show[n - 1];
        for (v = lo; v <= hi; v += step) {
            s += '<line class="hcp-grid" x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/>' +
                '<text class="hcp-tick" x="' + (L - 7) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + (v < 0 ? '+' + -v : v) + '</text>';
        }
        s += '<line class="hcp-cross" id="hcp-cross" y1="' + T + '" y2="' + (Hh - B) + '" visibility="hidden"/>';
        show.forEach(function (e, i) { s += '<circle class="hcp-dot" cx="' + X(i) + '" cy="' + Y(e.d) + '" r="' + (n > 60 ? 2.5 : 4) + '"/>'; });
        s += '<polyline class="hcp-line" points="' + show.map(function (e, i) { return X(i) + ',' + Y(e.h); }).join(' ') + '"/>' +
            '<circle class="hcp-end" id="hcp-mark" cx="' + X(n - 1) + '" cy="' + Y(last.h) + '" r="5"/>' +
            '<text class="hcp-val" x="' + (X(n - 1) + 9) + '" y="' + (Y(last.h) + 4) + '">' + F(last.h) + '</text>' +
            '<text class="hcp-tick" x="' + X(0) + '" y="' + (Hh - 7) + '" text-anchor="' + (n === 1 ? 'middle' : 'start') + '">' + hcpDate(show[0].t) + '</text>' +
            (n > 1 ? '<text class="hcp-tick" x="' + X(n - 1) + '" y="' + (Hh - 7) + '" text-anchor="end">' + hcpDate(last.t) + '</text>' : '');
        box.innerHTML = '<svg width="' + W + '" height="' + Hh + '" viewBox="0 0 ' + W + ' ' + Hh + '" role="img" tabindex="0" aria-label="Handicap over ' +
            n + (n === 1 ? ' round' : ' rounds') + ', from ' + F(show[0].h) + ' to ' + F(last.h) + '. The rounds are in the table below.">' + s + '</svg>' +
            '<div class="hcp-tip" hidden><b></b><span></span></div>';
        var svg = box.firstChild, tip = box.lastChild, at = n - 1;
        function read(i) {
            at = Math.max(0, Math.min(n - 1, i));
            var e = show[at], x = X(at);
            $('hcp-cross').setAttribute('x1', x);
            $('hcp-cross').setAttribute('x2', x);
            $('hcp-cross').setAttribute('visibility', 'visible');
            $('hcp-mark').setAttribute('cx', x);
            $('hcp-mark').setAttribute('cy', Y(e.h));
            tip.firstChild.textContent = F(e.h);
            tip.lastChild.textContent = hcpDate(e.t) + ' \u00b7 ' + hcpCourse(e) + ' \u00b7 result ' + F(e.d);
            tip.hidden = false;
            // On the side with room, so it never sits on the round being read.
            tip.style.left = Math.max(0, x < W / 2 ? Math.min(W - tip.offsetWidth, x + 12) : x - 12 - tip.offsetWidth) + 'px';
        }
        function rest() {
            tip.hidden = true;
            $('hcp-cross').setAttribute('visibility', 'hidden');
            $('hcp-mark').setAttribute('cx', X(n - 1));
            $('hcp-mark').setAttribute('cy', Y(last.h));
        }
        function point(ev) { read(n === 1 ? 0 : Math.round((ev.clientX - svg.getBoundingClientRect().left - L) / (W - L - Rr) * (n - 1))); }
        svg.addEventListener('pointerdown', point);
        svg.addEventListener('pointermove', point);
        // A lifted finger leaves the reading up; a mouse going away takes it down.
        svg.addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse') rest(); });
        svg.addEventListener('blur', rest);
        svg.addEventListener('keydown', function (ev) {
            var d = ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowRight' ? 1 : 0;
            if (!d) return;
            ev.preventDefault();
            ev.stopPropagation();
            read(tip.hidden ? at : at + d);
        });
    }

    // The latest 20, newest first, the ones the handicap is averaged from marked.
    function drawHcpRounds(list) {
        var box = $('hcp-rounds'), F = G3.handicap.format, used = {};
        box.innerHTML = '';
        if (!list.length) return;
        G3.handicap.counting(list).best.forEach(function (b) { used[b.i] = true; });
        var rows = '';
        for (var i = list.length - 1; i >= Math.max(0, list.length - 20); i--) {
            var e = list[i];
            rows += '<tr' + (used[i] ? ' class="used"' : '') + '><td>' + hcpDate(e.t) + '</td><td class="nm">' + hcpCourse(e) +
                '<span>' + e.n + ' holes, ' + S.formatVsPar(e.v) + '</span></td><td>' + F(e.d) +
                (used[i] ? '<i title="Counts">\u2713</i>' : '') + '</td><td>' + F(e.h) + '</td></tr>';
        }
        box.innerHTML = '<table class="hcp-table"><thead><tr><th>Date</th><th class="nm">Round</th><th>Result</th><th>Handicap</th></tr></thead><tbody>' +
            rows + '</tbody></table>' + (list.length >= 3 ? '<p class="hcp-note">\u2713 counts towards your handicap now.</p>' : '');
    }

    function wireHandicap() {
        if (!$('handicap')) return;
        $('hcp-close').addEventListener('click', closeHandicap);
        $('handicap').addEventListener('click', function (e) { if (e.target === this) closeHandicap(); });
        $('menu-btn-hcp').addEventListener('click', openHandicap);
        $('card-hcp').addEventListener('click', openHandicap);
        [].forEach.call($('hcp-range').children, function (b) {
            b.addEventListener('click', function () { hcpSpan = +b.getAttribute('data-n'); drawHandicap(); });
        });
        window.addEventListener('resize', function () { if (shown('handicap')) drawHandicap(); });
    }

    function wireAchievements() {
        if (!$('achievements')) return;
        $('ach-close').addEventListener('click', function () { closeAchievements(); });
        $('achievements').addEventListener('click', function (e) {
            if (e.target === this) closeAchievements();
        });
        if ($('menu-btn-ach')) $('menu-btn-ach').addEventListener('click', openAchievements);
        if ($('shop-btn-ach')) $('shop-btn-ach').addEventListener('click', openAchievements);
    }

    function wireShop() {
        if (!$('ball-shop')) return;
        $('shop-close').addEventListener('click', closeShop);
        $('ball-shop').addEventListener('click', function (e) {
            if (e.target === this) closeShop();
        });
        $('shop-d-action').addEventListener('click', onShopAction);
        Array.prototype.forEach.call($('shop-tabs').querySelectorAll('button[data-tab]'), function (btn) {
            btn.addEventListener('click', function () {
                shopTab = btn.getAttribute('data-tab');
                shiftShop(0);
                drawShop();
            });
        });
        $('shop-prev').addEventListener('click', function () { stepShop(-1); });
        $('shop-next').addEventListener('click', function () { stepShop(1); });
        window.addEventListener('resize', function () {
            if ($('ball-shop').classList.contains('show')) drawShop();
        });
        window.addEventListener('keydown', function (e) {
            if (!$('ball-shop').classList.contains('show')) return;
            if (shopLook) return;
            if (e.key === 'ArrowLeft') { e.preventDefault(); stepShop(-1); }
            else if (e.key === 'ArrowRight') { e.preventDefault(); stepShop(1); }
        });

        /* A swipe on the picture: it follows the finger, and past a thumb's
           width (or on a flick) the next one along comes in. A press that
           goes nowhere is a tap: the next club, or the effect again. */
        var stage = $('shop-stage');
        wireShopInspect(stage);
        stage.addEventListener('pointerdown', function (e) {
            if (shopLook || e.target.closest('button') || (e.pointerType === 'mouse' && e.button)) return;
            shopDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, t: e.timeStamp, moved: false };
            try { stage.setPointerCapture(e.pointerId); } catch (er) { /* a finger already gone */ }
        });
        stage.addEventListener('pointermove', function (e) {
            if (!shopDrag || e.pointerId !== shopDrag.id) return;
            shopDrag.dx = e.clientX - shopDrag.x;
            if (Math.abs(shopDrag.dx) > 8 || Math.abs(e.clientY - shopDrag.y) > 8) shopDrag.moved = true;
            // At either end of the shelf it gives a little and no more.
            var end = shopDrag.dx > 0 ? $('shop-prev').disabled : $('shop-next').disabled;
            if (shopDrag.moved) shiftShop(shopDrag.dx * (end ? 0.25 : 1));
        });
        var endDrag = function (e) {
            var d = shopDrag;
            if (!d || e.pointerId !== d.id) return;
            shopDrag = null;
            var quick = Math.abs(d.dx) > 20 && e.timeStamp - d.t < 260;
            if (e.type === 'pointerup' && d.moved && (quick || Math.abs(d.dx) > 56)) { stepShop(d.dx < 0 ? 1 : -1); return; }
            if (d.moved || e.type !== 'pointerup') { shiftShop(0, 180); return; }
            if (shopTab === 'clubs') { shopClubId = nextShopClub(); drawShop(); }
            else if (shopTab === 'caddies' && shopPreview) shopPreview.poke();
            else if (celeLoop) { stopCelePreview(); drawShop(); }
        };
        stage.addEventListener('pointerup', endDrag);
        stage.addEventListener('pointercancel', endDrag);
        stage.addEventListener('lostpointercapture', endDrag);

        // Along the rail: the nearest tick to the finger.
        var rail = $('shop-rail'), railId = null;
        function railTo(x) {
            var best = null, far = Infinity;
            Array.prototype.forEach.call(rail.querySelectorAll('i'), function (el) {
                var r = el.getBoundingClientRect(), d = Math.abs((r.left + r.right) / 2 - x);
                if (d < far) { far = d; best = el.getAttribute('data-id'); }
            });
            if (best && best !== shopShowing()) showShopItem(best);
        }
        rail.addEventListener('pointerdown', function (e) {
            railId = e.pointerId;
            try { rail.setPointerCapture(e.pointerId); } catch (er) { /* a finger already gone */ }
            railTo(e.clientX);
        });
        rail.addEventListener('pointermove', function (e) { if (e.pointerId === railId) railTo(e.clientX); });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (type) {
            rail.addEventListener(type, function () { railId = null; });
        });
    }

    async function boot() {
        bootEvents.forEach(function (type) { window.addEventListener(type, blockDuringBoot, true); });
        var q = params();
        loadRealBag();
        REAL_MODES.forEach(function (name) {
            $('bag-' + name).addEventListener('click', function () { chooseRealBag(name); });
        });
        $('real-own-slider').addEventListener('input', function () { syncRealOwn(-this.value); });
        $('real-own-slider').addEventListener('change', function () { chooseRealBag('own', -this.value); });
        // Its arrow keys are its own, not the aim's.
        $('real-own-slider').addEventListener('keydown', function (e) { e.stopPropagation(); });
        canvas = $('board');
        if (!window.THREE) {
            $('fallback').className = 'fallback show';
            hideLoader();
            return;
        }
        await loadingStep(1, 'Warming up the range');
        try {
            R.init(canvas);
        } catch (e) {
            /* Said out loud as well as shown. The plate this puts up reads
               "no WebGL", and anything thrown while the renderer is set up
               lands here — a mistake in a model as readily as a missing
               context — so without the line below a slip in bag.js was a
               page that claimed the device could not draw, and nothing in
               the console to say otherwise. */
            if (window.console && console.error) console.error('Rift Golf: the renderer did not start', e);
            $('fallback').className = 'fallback show';
            hideLoader();
            return;
        }

        await loadingStep(2, 'Laying the fairway');
        canvas.addEventListener('pointerdown', onDown);
        canvas.addEventListener('pointermove', onMove);
        canvas.addEventListener('pointerup', onUp);
        canvas.addEventListener('pointercancel', onCancel);
        // The same capture that keeps a drag alive off the edge of the canvas
        // can be taken away without a pointerup — the dial and the meter both
        // learned this already, and the course is the one that pays most for
        // it, because the ghost it leaves behind reads as a pinch.
        canvas.addEventListener('lostpointercapture', onCancel);
        /* And the net under all of it. A release the canvas never hears about
           still reaches the window, so the ledger closes the entry either
           way; and a page that goes away — tabbed out, backgrounded,
           fullscreen switched under a finger — comes back to a clear glass
           rather than to whatever was down when it left. */
        window.addEventListener('pointerup', onRelease);
        window.addEventListener('pointercancel', onRelease);
        window.addEventListener('blur', function () {
            clearGlass();
            flightKeys = {};
            flightPad.fwd = flightPad.back = flightPad.up = flightPad.down = false;
        });
        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) return;
            clearGlass();
            flightKeys = {};
            flightPad.fwd = flightPad.back = flightPad.up = flightPad.down = false;
            /* And throw away the half-measured frame-rate window with it. A
               backgrounded tab stops being asked for frames, so the gap either
               side of it is not a slow frame — it is no frame at all, and
               averaging it in would report single figures for the first half
               second back. A genuinely long frame, on the other hand, is
               exactly what the number is for, so nothing here judges one by
               its length. */
            fpsAcc = 0;
            fpsFrames = 0;
        });
        canvas.addEventListener('wheel', function (e) {
            e.preventDefault();
            if (R.cam.mode === 'flight') moveFlight(-e.deltaY * 0.015, 0, 0);
            else if (mapUp()) mapPinch(e, e, Math.exp(-e.deltaY * 0.0015));
            else zoom(e.deltaY * 0.004);
        }, { passive: false });
        window.addEventListener('keydown', onKey);
        window.addEventListener('keyup', onFlightKeyUp);
        wireBack();
        /* The net that cuts the intro short. On the window and in the capture
           phase, so it runs before the chip, the key or the drag it shares an
           event with does its own job — every one of those is a player who has
           finished looking. */
        window.addEventListener('pointerdown', skipFly, true);
        window.addEventListener('keydown', skipFly, true);
        window.addEventListener('wheel', skipFly, { capture: true, passive: true });
        /* The same three, one phase later in the same capture, plus a mouse
           moving over the page: together they are "somebody is there". They
           reset the idle clock, and they are what starts a game when the
           demo screen is up. A move is deliberately not one of the three —
           a pointer crossing the window is a person in the room, not a person
           asking for anything. */
        window.addEventListener('pointerdown', onActivity, true);
        ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (t) {
            window.addEventListener(t, noteHeld, true);
        });
        window.addEventListener('keydown', onActivity, true);
        window.addEventListener('wheel', onActivity, { capture: true, passive: true });
        window.addEventListener('pointermove', noteActivity, { passive: true });
        /* Android reads a held finger as a long press, and a long press is the
           context menu — the copy/share bar, or the link and image sheet.
           Holding is how half of this game is played (the aim nudges repeat
           while held, the meter is pressed and then dragged), so over the game
           a touch long press is refused. The text half of it is the
           `user-select` rule on `.viewport`; this is the menu half. A mouse's
           right click keeps its menu. */
        var lastPointer = '';
        window.addEventListener('pointerdown', function (e) { lastPointer = e.pointerType; }, true);
        $('viewport').addEventListener('contextmenu', function (e) {
            var kind = e.pointerType || lastPointer;
            if (kind && kind !== 'mouse') e.preventDefault();
        });
        window.addEventListener('resize', function () {
            R.resize();
            heldCanvasSize = '';
            syncCompact();
            measurePickerBand();
            if (state) drawPowerTicks(state.club);
            if (state) syncStyle();
            placeSwingCard();
        });

        // The whole banner is the skip: a tap anywhere on the score goes on.
        $('banner').addEventListener('click', function (e) {
            if (e.target === $('banner-replay') || !state || state.phase !== 'holed') return;
            nextHole();
        });
        $('banner-replay').addEventListener('click', playReplay);
        window.addEventListener('pointerdown', tapFlip, true);
        ['pointerdown', 'pointerup'].forEach(function (t) { window.addEventListener(t, onStrayTap, true); });
        window.addEventListener('keydown', tapFlip, true);
        ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (t) { window.addEventListener(t, leanPress, true); });
        ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (t) { window.addEventListener(t, sweepRub, true); });
        window.addEventListener('keydown', sweepKey, true);
        window.addEventListener('keydown', leanKey, true);
        window.addEventListener('keyup', leanKey, true);
        window.addEventListener('pointerdown', skipReplay, true);
        window.addEventListener('keydown', skipReplay, true);
        // The hold after the water or out of play (the penalty card): any
        // press skips it, and the card's two buttons are the choice.
        window.addEventListener('pointerdown', skipPenaltyHold, true);
        window.addEventListener('keydown', skipPenaltyHold, true);
        $('pen-drop').addEventListener('click', function () { penaltyPick('drop'); });
        $('pen-again').addEventListener('click', function () { penaltyPick('again'); });
        $('pen-slider').addEventListener('input', function () { penSlide(+this.value); });
        $('btn-restart').addEventListener('click', restartHole);
        // Wrapped: openMenu takes the course to nudge towards, and a click
        // handler would otherwise hand it an Event.
        $('btn-courses').addEventListener('click', function () { openMenu(); });
        // The back arrow is the game's own menu, not the way off the site
        // (☰ → Extras → Leave the game is): a stray thumb should cost a menu, not a round.
        if ($('home-link')) $('home-link').addEventListener('click', function (e) {
            e.preventDefault();
            closeTopMenu();
            openMenu();
        });
        // Dev mode, the last chip in ☰: off, a tap turns it on; on, it opens the Dev menu.
        if ($('btn-dev')) $('btn-dev').addEventListener('click', function () {
            if (!dev) setDev(true, false);
            openDev();
        });
        if ($('dev-menu')) {
            $('forge-play').addEventListener('click', function () { var i = G3.forge.nextUnrated(); if (i >= 0) playForge(i); });
            $('forge-rate-now').addEventListener('click', function () { openForgeForm(null, null, true); });
            $('forge-all').addEventListener('click', function () { G3.forge.setRateAll(!G3.forge.rateAll()); drawMaps(); });
            $('forge-clear').addEventListener('click', function () {
                if (!window.confirm('Clear every rating saved in this browser? Copy them first if you have not.')) return;
                G3.forge.clear(); syncForgeChip(); drawMaps();
            });
            // The camera panel floats over the hole, so the menu gets out of its way.
            // Settings → Camera tuning is the same panel, for everyone.
            if ($('btn-camadv')) $('btn-camadv').addEventListener('click', function () {
                if (G3.camTune) G3.camTune.open();
            });
            if ($('dev-camera')) $('dev-camera').addEventListener('click', function () {
                closeDev();
                if (G3.camTune) G3.camTune.open();
            });
            $('dev-unlock').addEventListener('click', unlockAllShopDev);
            ['real', 'long', 'mini'].forEach(function (kind) {
                var input = $('sim-speed-' + kind);
                if (!input) return;
                input.min = C.SIM_SPEED.MIN; input.max = C.SIM_SPEED.MAX; input.step = C.SIM_SPEED.STEP;
                input.addEventListener('input', function () { setSimSpeed(kind, parseFloat(input.value)); syncSimSpeed(); });
            });
            if ($('sim-speed-reset')) $('sim-speed-reset').addEventListener('click', function () {
                setSimSpeed('real', null); setSimSpeed('long', null); setSimSpeed('mini', null); syncSimSpeed();
            });
            $('dev-reset').addEventListener('click', resetShopDev);
            $('dev-off').addEventListener('click', function () { setDev(false, false); });
            $('ff-save').addEventListener('click', saveForgeForm);
            $('ff-later').addEventListener('click', ffLater);
            $('maps-close').addEventListener('click', closeDev);
            $('maps-copy').addEventListener('click', function () { copyForge(false, $('maps-export')); });
            $('maps-copy-all').addEventListener('click', function () { copyForge(true, $('maps-export')); });
            Array.prototype.forEach.call($('maps-filter').children, function (b) {
                b.addEventListener('click', function () { mapsFilter = b.dataset.f; mapsOpen = null; drawMaps(); });
            });
        }
        if ($('btn-range')) $('btn-range').addEventListener('click', function () { newRound('range'); });
        if ($('btn-players')) $('btn-players').addEventListener('click', cyclePlayers);
        syncPlayersChip();
        if ($('btn-balls')) $('btn-balls').addEventListener('click', openShop);
        if ($('menu-btn-shop')) $('menu-btn-shop').addEventListener('click', openShop);
        $('btn-card').addEventListener('click', function () { openCard(null); });
        $('btn-map').addEventListener('click', function () { toggleMap(); });
        $('btn-map-quick').addEventListener('click', function () { toggleMap(true); });
        $('btn-view').addEventListener('click', pressCamera);
        $('map-done').addEventListener('click', function () { this.blur(); toggleMap(false); });
        $('btn-swing').addEventListener('click', shoot);
        buildStylePad();
        buildTune();
        SW.setAssist(tune.assist === 'on');
        if (G3.bag && G3.bag.address && G3.bag.address.setHand) G3.bag.address.setHand(clubRight());
        $('coach-next').addEventListener('click', function () { tutorNext(); });
        $('coach-skip').addEventListener('click', function () {
            if (tip && tip.lesson) { shapingLearnt(tip.lesson); tipClose(); return; }
            if (tip) {
                tipsOff = true;
                try { localStorage.setItem(TIPS_KEY, 'off'); } catch (e) { /* ignore */ }
                tipClose();
                toast('Swing tips off. Show the tutorial again in Swing (☰) turns them back on.');
                return;
            }
            tutorSet('done');
            toast('Tutorial off. Swing in ☰ can show it again.');
        });
        $('aim-reset').addEventListener('click', function () { this.blur(); resetAim(); });
        $('find-flag').addEventListener('click', function () { this.blur(); turnToFlag(); });
        $('coach-show').addEventListener('click', function () { tutorShown = 0; playSwingDemo(tip && tip.demo); });
        $('tutor-replay').addEventListener('click', function () {
            tipsOff = false;
            try { localStorage.removeItem(TIPS_KEY); } catch (e) { /* ignore */ }
            shaping.known = {}; shaping.said = {};
            shapingKeep();
            tutorWake();
            tutorSet(0);
            toggleStylePad(false);
            toast('The tutorial starts on your next shot.');
        });
        $('btn-style').addEventListener('click', function () { toggleStylePad(); });
        $('style-close').addEventListener('click', function () { toggleStylePad(false); });
        $('btn-stats').addEventListener('click', function () { toggleStatsPad(); });
        $('shot-stats').addEventListener('click', function () { this.blur(); toggleStatsPad(); });
        $('stats-close').addEventListener('click', function () { toggleStatsPad(false); });
        if ($('btn-quality')) $('btn-quality').addEventListener('click', function () { toggleQualityPad(); });
        $('fps').addEventListener('click', function () { toggleQualityPad(undefined, true); });
        if ($('quality-close')) $('quality-close').addEventListener('click', function () { toggleQualityPad(false); });
        Array.prototype.forEach.call(document.querySelectorAll('#quality-seg button'), function (b) {
            b.addEventListener('click', function () { setQuality(b.dataset.quality); });
        });
        Array.prototype.forEach.call(document.querySelectorAll('#qp-live-seg button'), function (b) {
            b.addEventListener('click', function () {
                setLiveWorld(b.dataset.live === '1');
            });
        });
        Array.prototype.forEach.call(document.querySelectorAll('#qp-water-seg button'), function (b) {
            b.addEventListener('click', function () {
                var want = b.dataset.water === '1';
                if (want !== R.prettyWater) toggleWater();
            });
        });
        Array.prototype.forEach.call(document.querySelectorAll('#qp-nature-seg button'), function (b) {
            b.addEventListener('click', function () { setNature(b.dataset.nature); });
        });
        Array.prototype.forEach.call(document.querySelectorAll('#qp-fps-seg button'), function (b) {
            b.addEventListener('click', function () {
                var want = b.dataset.fps === '1';
                if (want !== !$('fps').hidden) toggleFps();
            });
        });
        Array.prototype.forEach.call(document.querySelectorAll('#qp-fpscap-seg button'), function (b) {
            b.addEventListener('click', function () {
                var want = +b.dataset.fpscap || 0;
                if (want !== fpsCap) setFpsCap(want);
            });
        });
        $('arc').addEventListener('pointerdown', function (e) {
            if (e.button !== undefined && e.button > 0) return;
            e.preventDefault();
            e.stopPropagation();
            pressArc();
        });
        $('needle').addEventListener('pointerdown', pressNeedle);
        $('btn-pad').addEventListener('click', function () { movePad(); });
        syncPadNow();
        $('swipe').addEventListener('pointerdown', onSwipeDown);
        /* The rest of the swing is heard on the window, not the lane: the
           capture can be refused or taken away, and then the moves and the
           release go to whatever is under the finger. Each checks the id. */
        window.addEventListener('pointermove', onSwipeMove, { passive: false });
        window.addEventListener('pointerup', onSwipeUp);
        window.addEventListener('pointercancel', onSwipeUp);
        /* And the touch list as a second witness: no finger on the glass, no
           swing. A beat later, so an ordinary release is read first. */
        ['touchend', 'touchcancel'].forEach(function (t) {
            window.addEventListener(t, function (e) {
                var was = swipe;
                if (!was || (e.touches && e.touches.length)) return;
                setTimeout(function () { if (swipe === was) dropSwipe(); }, 60);
            }, { capture: true, passive: true });
        });
        /* The lane is laid out (`placeLane`) whenever the style changes, which
           can be while the stylesheet has it put away — the flyover, the
           portal, the wipe — and a box under display:none measures 0×0. The
           scale drawn then stood on the lane's left edge, 140px long (the
           owner, v1.357.1: "doesn't start in a good place"), and nothing drew it
           again when the lane came back. So redraw on every change of size. */
        if (window.ResizeObserver) {
            new ResizeObserver(function () { if (!swipe) drawSwipe(); placeSwingCard(); }).observe($('swipe'));
            new ResizeObserver(drawCardSwipe).observe($('sc2-pic'));
        }
        document.addEventListener('pointerdown', function (e) {
            if (!$('style-pad').hidden) {
                if (!(e.target.closest && (e.target.closest('#style-pad') || e.target.closest('#btn-style')))) {
                    toggleStylePad(false);
                }
            }
            if (!$('stats-pad').hidden && !(e.target.closest && e.target.closest('#stats-pad, #btn-stats, #shot-stats'))) {
                toggleStatsPad(false);
            }
            if ($('quality-pad') && !$('quality-pad').hidden) {
                if (!(e.target.closest && e.target.closest('#quality-pad, #btn-quality, #fps'))) {
                    toggleQualityPad(false);
                }
            }
        }, true);
        holdToRepeat('btn-aim-left', function () { nudgeAim(0.035); }, 60);
        holdToRepeat('btn-aim-right', function () { nudgeAim(-0.035); }, 60);
        holdToRepeat('btn-view-left', function () { nudgeView(-VIEW_STEP); }, 110);
        holdToRepeat('btn-view-right', function () { nudgeView(VIEW_STEP); }, 110);
        holdToRepeat('btn-zoom-out', function () { zoom(0.5); }, 60);
        holdToRepeat('btn-zoom-in', function () { zoom(-0.5); }, 60);
        $('zoom-dial').addEventListener('pointerdown', onZoomDown);
        $('zoom-dial').addEventListener('pointermove', onZoomMove);
        $('zoom-dial').addEventListener('pointerup', onZoomUp);
        $('zoom-dial').addEventListener('pointercancel', onZoomUp);
        $('zoom-dial').addEventListener('lostpointercapture', onZoomUp);
        $('zoom-track').addEventListener('keydown', onZoomKey);
        $('btn-view-lock').addEventListener('click', toggleLock);
        $('view-toggle').addEventListener('click', toggleViewCtl);
        // A press on it with the panel up, and the focus back on what opened it.
        $('btn-view-close').addEventListener('click', function () { toggleViewCtl(); $('view-toggle').focus({ preventScroll: true }); });
        // Naming the club and changing it are the same button: the pill opens
        // the picker, which is where the choice already lives.
        wireInspect();
        $('club-chip').addEventListener('click', function () {
            if (G3.bag) {
                G3.bag.toggle();
                syncPicker();
                if (G3.bag.isExpanded()) focusPickerClub(state.club.id);
            }
        });
        if ($('btn-fps')) $('btn-fps').addEventListener('click', toggleFps);
        $('btn-fly').addEventListener('click', toggleFlyover);
        $('btn-golfer').addEventListener('click', toggleGolfer);
        $('btn-golfer-type').addEventListener('click', openGolferPick);
        ['A', 'B'].forEach(function (t) { $('golfer-pick-' + t).addEventListener('click', function () { pickGolfer(t); }); });
        $('golfer-pick').addEventListener('click', function (e) { if (e.target === this) closeGolferPick(); });
        $('btn-sim').addEventListener('click', toggleAuto);
        if ($('btn-flight')) $('btn-flight').addEventListener('click', function () { toggleFlight(); });
        if ($('flight-land')) $('flight-land').addEventListener('click', function () { toggleFlight(false); });
        function bindFlightHold(id, key) {
            var el = $(id);
            if (!el) return;
            el.addEventListener('pointerdown', function (e) {
                e.preventDefault();
                flightPad[key] = true;
            });
            var off = function () { flightPad[key] = false; };
            el.addEventListener('pointerup', off);
            el.addEventListener('pointercancel', off);
            el.addEventListener('lostpointercapture', off);
            el.addEventListener('pointerleave', off);
        }
        bindFlightHold('flight-fwd', 'fwd');
        bindFlightHold('flight-back', 'back');
        bindFlightHold('flight-up', 'up');
        bindFlightHold('flight-down', 'down');
        // Secret tap/click unlock: 5 taps on the title reveals & toggles Flight;
        // 5 taps on About (button, fold, or About heading/version) toggles Dev Mode.
        (function () {
            var taps = 0, lastTap = 0;
            function onSecretTap() {
                var now = performance.now();
                taps = (now - lastTap < 2500) ? taps + 1 : 1;
                lastTap = now;
                if (taps >= 5) {
                    taps = 0;
                    if (!flightUnlocked) unlockFlight(false);
                    else toggleFlight();
                }
            }
            var brandTitle = document.querySelector('.brand .title');
            if (brandTitle) brandTitle.addEventListener('click', onSecretTap);

            var devTaps = 0, devLastTap = 0;
            function onDevTap() {
                var now = performance.now();
                devTaps = (now - devLastTap < 2500) ? devTaps + 1 : 1;
                devLastTap = now;
                if (devTaps >= 5) {
                    devTaps = 0;
                    setDev(!dev, false);
                }
            }
            if ($('btn-about')) $('btn-about').addEventListener('click', onDevTap);
            if ($('btn-about-2')) $('btn-about-2').addEventListener('click', onDevTap);
            if ($('about-ver')) $('about-ver').addEventListener('click', onDevTap);
            if ($('about-title')) $('about-title').addEventListener('click', onDevTap);
        })();
        // Belt and braces: a press anywhere has already left the demo by the
        // time this fires, but a keyboard activating the focused button has
        // not — and the button is the one thing on that screen that says what
        // pressing does.
        $('dm-start').addEventListener('click', leaveDemo);
        syncSim();
        // A drag that started on the ⌖ and walked away is not a press of it.
        $('btn-view-home').addEventListener('click', function () {
            if (viewTravelled) { viewTravelled = false; return; }
            straightenView();
        });
        $('view-dial').addEventListener('pointerdown', onViewDown);
        $('view-dial').addEventListener('pointermove', onViewMove);
        $('view-dial').addEventListener('pointerup', onViewUp);
        $('view-dial').addEventListener('pointercancel', onViewUp);
        // A capture can be taken away without a pointerup ever arriving — a
        // system gesture, the element re-laid-out under the finger. Left
        // unhandled the control stays "held" and the next press is ignored,
        // which is the other half of "it stopped registering".
        $('view-dial').addEventListener('lostpointercapture', onViewUp);
        $('view-track').addEventListener('keydown', onViewKey);
        $('power-hit').addEventListener('pointerdown', onPowerDown);
        $('power-hit').addEventListener('pointermove', onPowerMove);
        $('power-hit').addEventListener('pointerup', onPowerUp);
        $('power-hit').addEventListener('pointercancel', onPowerUp);
        $('power-hit').addEventListener('lostpointercapture', onPowerUp);
        $('power-track').addEventListener('keydown', onPowerKey);
        placePowerMarks();
        $('fs-prompt-go').addEventListener('click', function () { dismissFsPrompt(true); toggleFullscreen(); });
        $('fs-prompt-dismiss').addEventListener('click', function () { dismissFsPrompt(true); });
        $('btn-full').addEventListener('click', toggleFullscreen);
        syncFsReminder();
        $('btn-help').addEventListener('click', openHowTo);
        $('btn-help-2').addEventListener('click', openHowTo);
        if ($('btn-about')) $('btn-about').addEventListener('click', openAbout);
        if ($('btn-about-2')) $('btn-about-2').addEventListener('click', openAbout);
        $('btn-mute').addEventListener('click', toggleMute);
        $('btn-music').addEventListener('click', toggleMusic);
        if ($('btn-water')) $('btn-water').addEventListener('click', toggleWater);
        $('btn-weather').addEventListener('click', cycleWeather);
        $('shud-sky').addEventListener('click', cycleWeather);
        // Asked for by name, so it comes up on any layout — the one showing
        // the card is allowed to be over the course, because the press that
        // put it there is the press that wanted it.
        $('hole-name').addEventListener('click', function () { showHoleCard(true); });
        $('hud-toggle').addEventListener('click', function () { toggleHudDetail(); });
        $('btn-menu').addEventListener('click', toggleTopMenu);
        // The two folds open in place; everything else picked out of the
        // menu is the last thing the menu is for. Toggles in Settings stay
        // open so several can be flipped in a row.
        $('topbar-menu').addEventListener('click', function (e) {
            var t = e.target && e.target.closest ? e.target.closest('button, a') : null;
            if (t && t.getAttribute('data-fold')) {
                var g = $(t.getAttribute('data-fold'));
                var o = !g.classList.contains('open');
                g.classList.toggle('open', o);
                t.setAttribute('aria-expanded', o ? 'true' : 'false');
                return;
            }
            // The swing pad and camera tiles go round and say where: the menu stays up.
            if (t && $('tm-cycle').contains(t)) return;
            if (t && $('tm-settings').contains(t) && t.id !== 'btn-help' && t.id !== 'btn-about' && t.id !== 'btn-style' && t.id !== 'btn-quality' && t.id !== 'btn-stats' && t.id !== 'btn-camadv' && t.id !== 'btn-reset') return;
            closeTopMenu();
        });
        // A press anywhere else shuts it, the way a menu should.
        document.addEventListener('pointerdown', function (e) {
            if (!$('topbar-menu').classList.contains('open')) return;
            if (e.target && e.target.closest && e.target.closest('.topbar-actions')) return;
            closeTopMenu();
        }, true);
        syncFps();
        syncFpsCap();
        if ($('btn-grid')) $('btn-grid').addEventListener('click', toggleGreenGrid);
        $('btn-pacer').addEventListener('click', togglePacer);
        syncFlyover();
        syncGolfer();
        // The golfer lies down to read a putt only when nothing else has the player's eye.
        if (G3.bag && G3.bag.address) G3.bag.address.state.may = function () { return !find.on && findCan(); };
        syncPacer();
        syncGrid();
        syncStyle();
        syncViewCtl();
        syncCompact();
        if (compactQuery) {
            if (compactQuery.addEventListener) compactQuery.addEventListener('change', syncCompact);
            else if (compactQuery.addListener) compactQuery.addListener(syncCompact);
        }
        $('howto-close').addEventListener('click', closeHowTo);
        ['pointerdown', 'keydown', 'wheel'].forEach(function (t) {
            window.addEventListener(t, hintPoke, { capture: true, passive: true });
        });
        $('menu-howto').addEventListener('click', openHowTo);
        $('howto-demo').addEventListener('click', function () { demoAsked = true; closeHowTo(); });
        $('howto').addEventListener('click', function (e) { if (e.target === this) closeHowTo(); });
        if ($('about-close')) $('about-close').addEventListener('click', closeAbout);
        if ($('about')) $('about').addEventListener('click', function (e) { if (e.target === this) closeAbout(); });
        if ($('about-shop')) $('about-shop').addEventListener('click', function () { closeAbout(); openShop(); });
        if ($('about-dev-open')) $('about-dev-open').addEventListener('click', function () { closeAbout(); openDev(); });
        if ($('shop-dev-unlock-all')) $('shop-dev-unlock-all').addEventListener('click', unlockAllShopDev);
        if ($('shop-dev-reset')) $('shop-dev-reset').addEventListener('click', resetShopDev);
        if ($('btn-reset')) $('btn-reset').addEventListener('click', openResetConfirm);
        if ($('reset-cancel')) $('reset-cancel').addEventListener('click', closeResetConfirm);
        if ($('reset-go')) $('reset-go').addEventListener('click', resetProgress);
        if ($('reset-confirm')) $('reset-confirm').addEventListener('click', function (e) { if (e.target === this) closeResetConfirm(); });
        syncDevUI();
        document.addEventListener('fullscreenchange', onFullscreenChange);
        document.addEventListener('webkitfullscreenchange', onFullscreenChange);
        if (window.visualViewport) window.visualViewport.addEventListener('resize', onPageResize);
        window.addEventListener('resize', onPageResize);
        $('card-close').addEventListener('click', closeCard);
        if ($('card-shop')) $('card-shop').addEventListener('click', function () { openShop(); });
        $('card-again').addEventListener('click', function () { if (atStake() && state.phase === 'finished') rideOn(); else if (state.course.isEndless) newEndless(); else newRound(state.course.id); });
        $('card-next').addEventListener('click', function () {
            $('scorecard').className = 'modal';
            // A quest round: on down the road.
            if ((state.quest || state.course.isMix) && G3.quest) { menuTaking = false; takeQuestNext(); return; }
            if (state.course.isEndless) { newEndless(); return; }
            // A world played on its own, which the draw may have handed you:
            // with shuffle on, the next is drawn too.
            if (state.course.single && shuffleOn) { menuTaking = false; takeRandom(); return; }
            if (state.course.isPortals) {
                // Six worlds this tour did not have, leaning (as every deal
                // does) to the ones this save has played least.
                newJourney(null, state.course.from.map(function (r) { return r.id.slice(6); }));
                return;
            }
            if (state.course.isShowcase) {
                newShowcase(state.course.id);
                return;
            }
            if (state.course.isChallenge) {
                newChallenge();
                return;
            }
            /* With shuffle on this button is the draw itself and does not go
               near the picker — the latch is released here because a press on
               it is the start of a new pick, exactly as opening the list is. */
            if (shuffleOn) {
                menuTaking = false;
                takeRandom();
                return;
            }
            /* Otherwise the next course in its line, started straight away
               (the main quest) — it used to open the list on it, one more
               press for the one thing the button had already named. */
            var inLine = G3.nextInLine(state.course.hardOf || state.course.id);
            if (inLine) { menuTaking = false; takeCourse(inLine); return; }
            openMenu(G3.nextCourseId(state.course.hardOf || state.course.id));
        });
        $('shuffle-go').addEventListener('click', function () { takeRandom(); });
        $('menu-surprise').addEventListener('click', function () { maybeAutoFullscreen(); takeRandom(); });
        // The cog on the Surprise me tile: opens what the draw picks from,
        // and a second press puts the list back.
        $('menu-draw-settings').addEventListener('click', function () {
            menuPick = null;
            menuGroup = menuGroup === G3.SHUFFLE_GROUP.id ? ALL_GROUP.id : G3.SHUFFLE_GROUP.id;
            drawShuffle(); drawTabs(); drawCourses(); drawPlans();
            if (menuGroup === G3.SHUFFLE_GROUP.id && $('shuffle').scrollIntoView) {
                $('shuffle').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
        });
        $('menu-held').addEventListener('click', takeHeld);
        $('menu-daily').addEventListener('click', takeDaily);
        $('menu-daily-share').addEventListener('click', function () { shareCourse(G3.daily.ID, 'Round of the Day'); });
        $('card-daily').addEventListener('click', function () { openDaily(dailyDone()); });
        $('daily-close').addEventListener('click', closeDaily);
        $('daily').addEventListener('click', function (e) { if (e.target === this) closeDaily(); });
        $('daily-send').addEventListener('click', sendDaily);
        $('daily-again').addEventListener('click', function () { closeDaily(); $('scorecard').className = 'modal'; menuTaking = false; takeCourse(G3.daily.ID); });
        $('menu-portals').addEventListener('click', takeJourney);
        $('menu-endless').addEventListener('click', takeEndless);
        if ($('menu-real-door')) $('menu-real-door').addEventListener('click', openRealMap);
        // The simulator's door: straight to the range's tee, as its card does.
        if ($('menu-sim')) $('menu-sim').addEventListener('click', function () {
            if (menuTaking) return;
            menuTaking = true;
            maybeAutoFullscreen();
            closeMenu();
            newRound('range');
        });
        if ($('menu-bells')) $('menu-bells').addEventListener('click', function () { takeCourse('bellwater'); });
        if ($('menu-inside')) $('menu-inside').addEventListener('click', function () { takeCourse('inside'); });
        if ($('menu-chain')) $('menu-chain').addEventListener('click', function () { takeCourse('chain'); });
        if ($('menu-tricks')) $('menu-tricks').addEventListener('click', function () { takeCourse('hoodoo'); });
        // The live worlds behind the tour's holes, on or off (render.js → setLive).
        // It lives in ⚙ Settings; the tiny link under the World Tour grid it
        // used to be was too small to find or hit on a phone.
        if ($('btn-live')) $('btn-live').addEventListener('click', function () {
            setLiveWorld(!R.liveWanted);
        });
        // render.js gave up on the live world for this machine.
        window.addEventListener('g3-live-off', function (e) {
            toast('Live worlds are off for this visit: this device was struggling. Settings switches them back on.');
            syncLive();
        });
        // Something in the world happened because of the golf (render.js → stepPlace).
        window.addEventListener('g3-world-event', function (e) { toast(e.detail); });
        G3.COURSE_GROUPS.concat([G3.REAL_SHELF]).forEach(function (g) {
            var qb = $('menu-quest-' + g.id);
            if (qb) qb.addEventListener('click', function () { takeQuest(g.id); });
        });
        G3.SHOWCASE_KINDS.forEach(function (kind) {
            var btn = $(showcaseButton(kind.id));
            if (btn) btn.addEventListener('click', function () { takeShowcase(kind.id); });
        });
        $('menu-challenge').addEventListener('click', takeChallenge);
        /* No toast on this one: it is pressed with the picker open, and the
           toast band is behind the modal. The switch is its own answer. */
        $('shuffle-keep').addEventListener('click', function () {
            shuffleOn = !shuffleOn;
            saveShuffle();
            drawShuffle();
        });
        $('menu-close').addEventListener('click', function () {
            if (!(state && state.world)) return;
            maybeAutoFullscreen();
            closeMenu();
        });
        $('menu-fs').addEventListener('click', toggleFsAuto);
        /* The picker's way back to the title screen: the caddie's demo with
           "Start game" over it, as a visit opens. The press that got here
           has already been and gone as a pointerdown/keydown, so the demo's
           any-press-leaves listener does not take it straight back out. */
        function toTitle() {
            if (!G3.bot) return;
            menuKind = null;
            $('menu').className = 'modal';
            startDemo();
        }
        if ($('menu-btn-title')) $('menu-btn-title').addEventListener('click', toTitle);
        if ($('btn-demo-title')) $('btn-demo-title').addEventListener('click', function () {
            closeTopMenu();
            toTitle();
        });
        /* Settings from the Clubhouse: shut the picker and open the round/settings
           drawer with Settings & help unfolded so sound, swing, graphics and help
           are immediately in view. With no round under the picker, fall back to
           the demo screen. */
        if ($('menu-btn-home')) $('menu-btn-home').addEventListener('click', function () {
            if (!(state && state.world)) { toTitle(); return; }
            maybeAutoFullscreen();
            closeMenu();
            var drawer = $('topbar-menu');
            if (!drawer.classList.contains('open')) toggleTopMenu();
            $('tm-settings').classList.add('open');
            var settings = document.querySelector('.tm-fold[data-fold="tm-settings"]');
            settings.setAttribute('aria-expanded', 'true');
            drawer.scrollTop += settings.getBoundingClientRect().top - drawer.getBoundingClientRect().top;
            settings.focus({ preventScroll: true });
        });
        if ($('menu-stats-toggle')) $('menu-stats-toggle').addEventListener('click', function () {
            menuStatsOpen = !menuStatsOpen;
            syncMenuStatsToggle();
        });
        if ($('menu-dash-shop')) $('menu-dash-shop').addEventListener('click', function () { openShop(); });
        if ($('menu-stats-shop')) $('menu-stats-shop').addEventListener('click', function () { openShop(); });
        if ($('menu-stats-ach')) $('menu-stats-ach').addEventListener('click', openAchievements);
        loadSchool();
        $('sc-toggle').addEventListener('click', function () {
            this.blur();
            school.open = !school.open;
            drawSchool();
        });
        $('sc-load').addEventListener('click', function () { this.blur(); loadForLesson(); });
        loadMonitor();
        $('lm-toggle').addEventListener('click', function () {
            this.blur();
            lm.open = !lm.open;
            drawMonitor();
        });
        syncFsSwitch();

        // Before the first buildHole, so the sea and turf shells are compiled
        // once, the way the player left them.
        if (R.setQuality) R.setQuality(q.quality && C.QUALITY_TIERS[q.quality] ? q.quality : qualityWanted());
        R.setWaterQuality(prettyWaterWanted());
        R.setNature(natureWanted());

        syncSound();
        syncWater(); syncLive();
        syncQuality();
        syncView();
        syncZoom();
        syncSeat();
        loadFlight();

        state = { save: S.load() };
        // A save already past the Easter egg's mark gets it now, and is told.
        checkSecrets(false);
        applyEquippedBall(q.ball);
        wireShop();
        wireAchievements();
        wireHandicap();
        loadShuffle();
        // ?weather=rain holds for the whole round, the same as picking it with
        // W would; anything unrecognised is simply ignored.
        if (q.weather && G3.weather) G3.weather.setOverride(q.weather);
        // ?fly=0 or ?fly=1 for the session, which is what makes a screenshot of
        // a hole reproducible whatever this machine's motion preference is.
        if (q.fly === '0' || q.fly === '1') { flyOverride = q.fly === '1'; syncFlyover(); }
        // ?demo=0 or 1, for the same reason and with the same reach: a
        // driver taking a picture of the game should never be handed a demo,
        // and one taking a picture of the demo should not have to wait for it.
        if (q.demo === '0' || q.demo === '1') demoOverride = q.demo === '1';
        // &live=0|1: the live world behind a tour hole, off or on for the session.
        if (q.live === '0' || q.live === '1') R.state.liveOverride = q.live === '1';
        // Back from an update: the round it carried wins over the address.
        var updated = takeKept(q);
        /* ?course=random draws one the same way the picker's button does,
           under whatever mode is remembered. The rest of the query string
           still means what it did: ?hole= counts from 1 into whatever course
           came up. */
        // ?world=<id>: one portal world by itself (portals.js).
        if (q.world && G3.portals.byId(q.world)) q.course = 'world-' + q.world;
        if (q.course === 'random') q.course = G3.randomCourseId(shuffleOpts());
        // ?course=endless&seed=<n>&from=<portals world id>: a reproducible endless round.
        if (q.course === 'endless' && G3.endless && !pendingKept) G3.ENDLESS = G3.endless.course(q.seed ? parseInt(q.seed, 10) : undefined, q.from || null);
        if (q.course) {
            var course = G3.courseById(q.course);
            showWip($('ld-wip'), course);
            if (!G3.clubReady(course)) await new Promise(function (go) { G3.loadClub(course, go); });
            if (!G3.clubReady(course)) { q.course = 'parkland'; course = G3.courseById(q.course); }
            var at = q.hole
                ? Math.max(1, Math.min(course.holes.length, parseInt(q.hole, 10) || 1)) - 1
                : 0;
            newRound(q.course, at);
        } else if (demoWanted()) {
            /* Nobody has named a course, so nobody is waiting: the caddie
               plays one until somebody says otherwise. This is also what puts
               a hole on screen — startDemo deals its own round, which is
               why the branch below is the only one that loads a course by
               hand. */
            startDemo();
        } else {
            /* Something has to be on screen behind the menu, and it may as
               well be the round the menu is offering first: a showcase, the
               same one leaving the demo deals. */
            newJourney();
        }

        await loadingStep(3, 'Lighting the green');
        await R.warmPrograms(function (done, total) {
            G3.loadStage(3, 'Lighting the green', done, total);
        });
        await loadingStep(4, 'Drawing the first hole');
        introduceHole();
        maybeShowFsPrompt();
        if (demo) warmTour();
        else if (!q.course) openMenuArriving();

        // The course inspector (debug.js), which installs its own key and
        // pointer handling and draws nothing until it is switched on.
        if (G3.debug) G3.debug.init(canvas);

        /* And now, with the round loaded and whatever was going to open over it
           open. maybeFly() refuses to do anything before this point precisely
           so that the question "is there a modal in front of the course" has a
           true answer when it is finally asked. */
        booted = true;
        if (q.flight === '1' && state && state.world && !demo) {
            toggleFlight(true);
        } else {
            maybeFly();
        }
        if (q.shop === '1') openShop(q.ball);
        if (updated && updated.from !== G3.VERSION) {
            toast('Updated to v' + G3.VERSION + (updated.round && updated.round.scores.some(function (s) { return s.length; }) ? '. Your card is kept.' : '.'), 'good', 5000);
        }
        startUpdateWatch();

        // One measurement before the first frame, so the bag stands in the
        // right corner of the round rather than the frame after it.
        measurePickerBand();

        last = performance.now();
        // The idle clock starts at the door, not at zero: a page that has just
        // loaded has been sitting there for no time at all.
        noteActivity();
        startIdlePreload();
        // Preserve the escape hatch for a first frame that throws. A
        // slow shader compile alone must never expose a half-built hole.
        loaderTimer = setTimeout(function () {
            console.warn('Rift Golf: no first frame after 20 s');
            hideLoader();
        }, 20000);
        raf = requestAnimationFrame(loop);
    }

    /* Warm lazy courses between shots. A whole course build can outlast
       an idle period. Recheck the picker and input when the callback runs,
       even if the browser dispatched it because its timeout expired. */
    var idlePreloadTimer = 0;
    function pickNextPreload() {
        if (!G3.courseBuilt || !G3.COURSES) return null;
        var cur = state && state.course;
        if (cur && !cur.isShowcase && !cur.isPortals && !cur.isEndless && !cur.isRange) {
            var nextId = G3.nextCourseId(cur.id);
            var nextC = G3.courseById(nextId);
            if (nextC && nextC.real && !G3.clubReady(nextC) &&
                state.holeIndex >= G3.holeCount(cur) - 1) {
                G3.loadClub(nextC, function () {});
            }
            if (nextC && !nextC.real && !nextC.playtest && !G3.courseBuilt(nextC)) return nextC;
        }
        var curGroup = cur && cur.group, i, c;
        if (curGroup) {
            for (i = 0; i < G3.COURSES.length; i++) {
                c = G3.COURSES[i];
                if (c.group === curGroup && !c.real && !c.playtest && !G3.courseBuilt(c)) return c;
            }
        }
        for (i = 0; i < G3.COURSES.length; i++) {
            c = G3.COURSES[i];
            if (!c.real && !c.playtest && !G3.courseBuilt(c)) return c;
        }
        return null;
    }
    function startIdlePreload() {
        if (idlePreloadTimer || !G3.courseBuilt) return;
        function schedule(delay) {
            idlePreloadTimer = setTimeout(function () {
                idlePreloadTimer = 0;
                var run = function () {
                    if (!booted || !state) return;
                    if (shown('menu') || buildHeld(performance.now()) || R.flying() || curtain.up ||
                        state.phase !== 'aim' || (G3.backdrop && G3.backdrop.building)) {
                        schedule(2500);
                        return;
                    }
                    var target = pickNextPreload();
                    if (!target) return;
                    void target.holes;
                    schedule(1400);
                };
                if (typeof requestIdleCallback === 'function') {
                    requestIdleCallback(run, { timeout: 3000 });
                } else {
                    run();
                }
            }, delay);
        }
        schedule(2200);
    }

    // The classic scripts and loader counters are ready at DOMContentLoaded.
    // Optional live worlds can arrive independently (render.js → g3-backdrop).
    document.addEventListener('DOMContentLoaded', function () {
        boot().catch(function (error) {
            console.error('Rift Golf: startup failed', error);
            hideLoader();
        });
    });

    G3.game = {
        shotAgain: shotAgain,
        newRound: newRound,
        restartHole: restartHole,
        pickClub: pickClub,
        setQuality: setQuality,
        toggleQualityPad: toggleQualityPad,
        toggleFullscreen: toggleFullscreen,
        toggleFlight: toggleFlight,
        openHowTo: openHowTo,
        openAbout: openAbout,
        closeAbout: closeAbout,
        setDev: setDev,
        openShop: openShop,
        closeShop: closeShop,
        openAchievements: openAchievements,
        openHandicap: openHandicap,
        get state() { return state; },
        /* The swing gate, for the inspector and for a driver that has to time
           a strike without a thumb. Read-only from out here in the sense that
           matters: pressing it still goes through `shoot`, which is the one
           path a strike may take. */
        get gate() { return gate; },
        // The same for the arc and the needle while one is running.
        get arc() { return arc; },
        get needle() { return needle; },
        /* A swing at whatever the meter holds, for a driver that has set
           state.aim itself (the range's launch monitor is checked this way).
           It is the same `shoot` the Swing button presses. */
        shoot: shoot,
        get monitor() { return lm; },
        get ballStats() { return stats; },
        /* Whether the demo is up, for a driver taking a picture of it — and
           for one that has to know it is *not*, which is the question a
           screenshot of anything else silently depends on. */
        get demo() { return !!demo; },
        // The turn to the cup after a stroke, for a driver checking its tilt.
        turnToCup: turnToCup,
        get flagHelp() { return find; },
        aimTurnTiming: aimTurnTiming,
        // The end of a round, for a driver that has filled the card itself (the quest's check).
        finishRound: finishRound
    };

})(window.G3);
