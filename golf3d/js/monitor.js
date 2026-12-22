/* The launch monitor: the numbers off every long-game shot (the Ball stats
   panel and the pinned figures, on every long course), and the range's coach.

   The owner asked for "a TrackMan simulator in the game, but only on the
   range, where it gives you tips — like a coach that shows spin and how to
   drag for different shots". So the range measures every ball the way a
   launch monitor would — ball speed, launch, spin, spin axis, apex, hang
   time, landing angle, carry, total, offline, curve — says in a line or two
   why it flew like that (read off the swipe that hit it), and keeps a card of
   shots to practise, each with the drag that plays it and a check that says
   whether the last ball was one.

   What is measured and what is dressed. Carry, total, offline, curve and
   apex are the simulation's own, in the range's metres (CONFIG.LONG_M per
   unit). Launch angle and direction and the landing angle are the ball's
   real velocity. Hang time is the simulation's clock scaled the way the
   picture is (a world 5.5× smaller under 18 of gravity runs √(5.5·18/9.81)
   ≈ 3.2× fast: TIME). The simulation has no rpm and no drag, so ball speed
   and spin are *dressed*: ball speed is the launch speed at one fixed scale
   (MPH, a full driver ≈ 160 mph), and spin is a real bag's backspin for the
   club's loft, moved by everything the game does to the ball's bite
   (backspin swipe, sand, a topped strike) and its curl (draw, fade, a loop).
   Both move the right way and by the right amount relative to one another,
   which is what a coach reads off them.

   Nothing here knows about the DOM or three.js. game.js measures the flight
   and owns the panel; this owns the numbers, the words and the shot card, so
   tests.html checks all three without a browser. */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;
    var DEG = 180 / Math.PI;

    var MPH = 4.6;          // launch speed (units/s) → displayed mph
    var TIME = 3.2;         // simulation seconds → displayed seconds
    var SIDE_RPM = 2600;    // side spin at C.SHAPE.SPIN_MAX of curl

    /* A real bag's backspin by loft (degrees → rpm), read between the
       points. Driver ≈ 2,600, mid-iron ≈ 6,500, wedges 9–10k. */
    var SPIN_BY_LOFT = [[0, 1800], [12, 2600], [15, 3300], [17, 4200], [22, 6300],
                        [32, 8000], [45, 9000], [52, 9600], [62, 10200]];

    function lerpTable(t, x) {
        if (x <= t[0][0]) return t[0][1];
        for (var i = 1; i < t.length; i++) {
            if (x <= t[i][0]) {
                var a = t[i - 1], b = t[i];
                return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
            }
        }
        return t[t.length - 1][1];
    }

    function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }

    /* The numbers off one flight. `f` is what game.js measured:
         club      the club (loft, bite)
         v         launch speed, units/s, as it left the face
         vy, vh    its vertical and flat parts
         dir       start direction off the aim, radians, + right
         bite      the bite the ball launched with (0..0.95)
         curl      world.spin after launch, + left (draw)
         topped    struck on the top
         frac      swing as a fraction of the club's full one
         apex      highest point above the tee, units
         hang      simulation seconds to first landing (0 = never flew)
         land      { vy, vh } at first landing, or null
         carry, total, offline, curve   units (offline/curve + right)
         scale     metres per unit */
    function measure(f) {
        var s = f.scale || C.LONG_M;
        var loftDeg = (f.club && f.club.loft || 0) * DEG;
        var clubBite = f.club && f.club.bite || 0;
        var back = lerpTable(SPIN_BY_LOFT, loftDeg);
        // Bite over the club's own is backspin asked for (or the fade's
        // extra); under it is sand between face and ball.
        // Bite runs 0 to about 0.9 (a full backspin swipe with a wedge),
        // which reads as up to about half as much spin again.
        back *= clamp(1 + 0.55 * ((f.bite || 0) - clubBite), 0.25, 1.6);
        // A soft half swing spins a little less than a full one.
        back *= 0.75 + 0.25 * clamp(f.frac === undefined ? 1 : f.frac, 0, 1.2);
        if (f.topped) back *= 0.22;
        var side = -(f.curl || 0) / C.SHAPE.SPIN_MAX * SIDE_RPM;   // + right (fade/slice)
        var launch = Math.atan2(f.vy || 0, Math.max(1e-6, f.vh || 0)) * DEG;
        var desc = f.land ? Math.atan2(-f.land.vy, Math.max(1e-6, f.land.vh)) * DEG : 0;
        return {
            club: f.club ? f.club.id : '',
            clubName: f.club ? f.club.name : '',
            speed: (f.v || 0) * MPH,
            launch: launch,
            dir: (f.dir || 0) * DEG,
            spin: Math.round(Math.hypot(back, side) / 10) * 10,
            back: back,
            side: side,
            axis: Math.atan2(side, back) * DEG,
            apex: (f.apex || 0) * s,
            hang: (f.hang || 0) * TIME,
            desc: Math.max(0, desc),
            carry: (f.carry || 0) * s,
            total: (f.total || 0) * s,
            offline: (f.offline || 0) * s,
            curve: (f.curve || 0) * s,
            topped: !!f.topped,
            flew: (f.hang || 0) > 0
        };
    }

    // "3.2° R", "Dead straight"-style sides, a righty's words.
    function side(x, unit, digits) {
        var a = Math.abs(x);
        if (a < Math.pow(10, -(digits || 0)) / 2) return '0' + unit;
        return a.toFixed(digits || 0) + unit + ' ' + (x > 0 ? 'R' : 'L');
    }

    function thousands(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

    // Metres that have been hit, exact when short, as G3.distance.said has them.
    function metres(x) { return x < C.NEAR && x >= 0.05 ? x.toFixed(1) : x.toFixed(0); }

    // The tiles, in the order a launch monitor shows them.
    function tiles(m) {
        return [
            { k: 'carry',   label: 'Carry',     value: metres(m.carry),              unit: 'm', big: true },
            { k: 'total',   label: 'Total',     value: metres(m.total),              unit: 'm', big: true },
            { k: 'speed',   label: 'Ball speed', value: m.speed.toFixed(0),          unit: 'mph' },
            { k: 'launch',  label: 'Launch',    value: m.launch.toFixed(1),          unit: '°' },
            { k: 'spin',    label: 'Spin',      value: thousands(m.spin),            unit: 'rpm' },
            { k: 'axis',    label: 'Spin axis', value: side(m.axis, '°', 1),         unit: '' },
            { k: 'dir',     label: 'Launch dir', value: side(m.dir, '°', 1),         unit: '' },
            { k: 'apex',    label: 'Height',    value: m.apex.toFixed(0),            unit: 'm' },
            { k: 'hang',    label: 'Hang time', value: m.hang.toFixed(1),            unit: 's' },
            { k: 'desc',    label: 'Land angle', value: m.desc.toFixed(0),           unit: '°' },
            { k: 'curve',   label: 'Curve',     value: side(m.curve, ' m', 0),       unit: '' },
            { k: 'offline', label: 'Side',      value: side(m.offline, ' m', 0),     unit: '' }
        ];
    }

    /* ── pinned figures ───────────────────────────────────────────────────

       Which tiles stay on the course after a shot (the owner: "check box
       what to pin on the screen … carry and total is the default. Perhaps
       have max amount?"). Any tile can be pinned, so a new one in tiles()
       can be too with nothing else to add. The list is kept in the tiles'
       order and cut at PIN_MAX for the screen: a phone has room for three. */
    var PIN_MAX = { small: 3, big: 6 };
    var PIN_DEFAULT = ['carry', 'total'];
    // These are not known until the ball has stopped; the rest are at landing.
    var AT_REST = { total: true, offline: true };
    var KEYS = tiles(measure({})).map(function (t) { return t.k; });

    // A stored list, or the default when it is not one. Empty is a choice.
    function pins(raw, max) {
        var list = Array.isArray(raw) ? raw : PIN_DEFAULT;
        return KEYS.filter(function (k) { return list.indexOf(k) >= 0; }).slice(0, max || KEYS.length);
    }

    // `k` switched on or off; the same list back when there is no room for it.
    function togglePin(list, k, max) {
        var now = pins(list, max);
        if (now.indexOf(k) >= 0) return now.filter(function (x) { return x !== k; });
        return now.length >= max ? now : pins(now.concat(k), max);
    }

    /* What each kind of club wants, so the coach can say "low for a wedge".
       spin: rpm band for a good one; desc: the landing angle that holds a
       green. */
    function norms(clubId) {
        var c = null, i, all = C.CLUBS.concat(C.EXTRA_CLUBS || []);
        for (i = 0; i < all.length; i++) if (all[i].id === clubId) c = all[i];
        var loft = c ? c.loft * DEG : 20;
        var spin = lerpTable(SPIN_BY_LOFT, loft);
        return {
            loft: loft,
            spinLo: spin * 0.8, spinHi: spin * 1.25,
            desc: loft < 16 ? 30 : loft < 30 ? 40 : 45,
            wood: loft < 16
        };
    }

    /* ── shots to practise ────────────────────────────────────────────────

       Each says what it is in golf's words, which club, how to drag it on
       the touch swing (and how to play it on the meter, for the dev swing),
       what the monitor should show, and a `check` that reads the numbers.
       `need` is the club ids it can be played with; the first is suggested. */
    var SHOTS = [
        {
            id: 'stock', name: 'Stock shot', icon: '│',
            need: ['iron', 'iron5', 'iron9', 'wood3', 'driver', 'pitch'],
            what: 'Your bread and butter: starts on the line, stays on it.',
            drag: ['Pull straight down to the white line — no further.',
                   'Swipe straight up through the line at the top, two to three times quicker than the pull.',
                   'Come back up the same track you went down.'],
            meter: 'Stop the meter on the white line.',
            want: 'Launch dir and spin axis both under 2°, curve under 4 m.',
            check: function (m) {
                var ok = Math.abs(m.dir) < 2 && Math.abs(m.axis) < 3 && Math.abs(m.curve) < 4;
                return { ok: ok, says: ok ? 'Stock — that is a number you can trust.'
                    : 'Not stock yet: ' + side(m.dir, '°', 1) + ' start, ' + side(m.curve, ' m', 0) + ' of curve.' };
            }
        },
        {
            id: 'draw', name: 'Draw', icon: '⤺',
            need: ['iron', 'iron5', 'iron9', 'wood3', 'driver'],
            what: 'Starts right of the target and curves back left. Spin axis tilted left, a little less spin, more run.',
            drag: ['Pull down as usual.',
                   'On the way up, bow the swipe out to the RIGHT and back in — draw a “)” about a quarter as wide as it is long.',
                   'Too small a bow is a straight push; too big and it hooks.'],
            meter: 'Picking this shot sets Draw on the meter: strike in the green.',
            want: 'Launch dir right, spin axis left (negative), curve 3 m or more left.',
            check: function (m) {
                var ok = m.axis < -2 && m.curve < -3;
                return { ok: ok, says: ok ? 'Draw — ' + side(m.curve, ' m', 0) + ' of turn. ' + (m.curve < -Math.max(28, m.carry * 0.25) ? 'That is nearly a hook: bow a touch less.' : 'Nice shape.')
                    : m.curve > 3 ? 'That curved right — the bow went to the left. Bow out to the right for a draw.'
                    : 'Not enough turn. Make the “)” a little wider.' };
            }
        },
        {
            id: 'fade', name: 'Fade', icon: '⤻',
            need: ['iron', 'iron5', 'iron9', 'wood3', 'driver'],
            what: 'Starts left and drifts back right. Axis tilted right, a bit more spin — it lands softer and stops quicker.',
            drag: ['Pull down as usual.',
                   'On the way up, bow the swipe out to the LEFT and back in — draw a “(”.',
                   'Keep it gentle: a fade is a small bow, a slice is a big loop.'],
            meter: 'Picking this shot sets Fade on the meter: strike in the green.',
            want: 'Launch dir left, spin axis right (positive), curve 3 m or more right.',
            check: function (m) {
                var ok = m.axis > 2 && m.curve > 3;
                return { ok: ok, says: ok ? 'Fade — ' + side(m.curve, ' m', 0) + ' of drift. ' + (m.curve > Math.max(28, m.carry * 0.25) ? 'That is a slice: smaller bow.' : 'Controlled.')
                    : m.curve < -3 ? 'That curved left — bow to the LEFT for a fade.'
                    : 'Not enough drift. Make the “(” a little wider.' };
            }
        },
        {
            id: 'spin', name: 'Spinner', icon: '↺',
            need: ['wedge', 'lob', 'pitch', 'iron9'],
            what: 'Lots of backspin: lands steep and checks up instead of running past the flag.',
            drag: ['Take a wedge.',
                   'Pull down, then swipe up but LET GO about three quarters of the way back up — short of the line at the top.',
                   'Let go too early and it is no swing; go all the way and you get no extra spin.'],
            meter: 'Take a wedge; picking this shot sets Backspin on the meter: strike in the green.',
            want: 'Spin a quarter over the club’s normal (a wedge 12,000+ rpm), land angle 45°+, little roll.',
            check: function (m) {
                var n = norms(m.club);
                var roll = m.total - m.carry;
                var ok = m.spin > n.spinHi && roll < Math.max(4, m.carry * 0.12);
                return { ok: ok, says: ok ? 'Spinner — ' + thousands(m.spin) + ' rpm, it stopped ' + roll.toFixed(0) + ' m after landing.'
                    : m.spin <= n.spinHi ? 'Normal spin (' + thousands(m.spin) + ' rpm). Let go of the swipe about ¾ of the way up.'
                    : 'Good spin, but it still ran ' + roll.toFixed(0) + ' m — a softer, higher club holds better.' };
            }
        },
        {
            id: 'high', name: 'High & soft', icon: '⌒',
            need: ['lob', 'wedge', 'pitch'],
            what: 'Up steep, down steep. For carrying trouble and stopping fast on a short green.',
            drag: ['Take the Lob Wedge.',
                   'A smooth pull to about three quarters, then an unhurried straight swipe — a rushed swipe only adds curve.',
                   'Add the ¾ let-go for spin and it sits down where it lands.'],
            meter: 'Lob Wedge, three quarters of the meter.',
            want: 'Launch over 50°, land angle over 50°, total within a few metres of carry.',
            check: function (m) {
                var ok = m.launch > 50 && m.desc > 50;
                return { ok: ok, says: ok ? 'High and soft — down at ' + m.desc.toFixed(0) + '°.'
                    : m.launch <= 50 ? 'Not high enough (' + m.launch.toFixed(0) + '° launch). Use the Lob Wedge.'
                    : 'Came in at ' + m.desc.toFixed(0) + '° — a touch more loft or a softer swing.' };
            }
        },
        {
            id: 'low', name: 'Low shot', icon: '⎯',
            need: ['iron', 'iron5', 'driver', 'wood3', 'iron9', 'pitch'],
            what: 'Topped on purpose: a low arc under the wind or a branch, then lots of run.',
            drag: ['Start your swing lower: press on the “low shot” mark, about a quarter of a pull below the line.',
                   'Then the usual: pull straight down, swipe straight up through the top.',
                   'Start much lower and you miss the ball. Start above the line and you dig in first: a duff, short and muddy.'],
            meter: 'Picking this shot sets a low one on the meter: strike in the green.',
            want: 'A flight that stays low, with little spin and lots of run.',
            check: function (m) {
                var ok = !!m.topped;
                return { ok: ok, says: ok ? 'Low one — ' + m.launch.toFixed(0) + '° launch, ran ' + (m.total - m.carry).toFixed(0) + ' m.'
                    : 'That flew normally (' + m.launch.toFixed(0) + '°). Start your swing lower, on the “low shot” mark.' };
            }
        },
        {
            id: 'bomb', name: 'Max drive', icon: '➶',
            need: ['driver'],
            what: 'Everything you have: past the white line, quick, and dead straight.',
            drag: ['Driver.',
                   'Pull PAST the white line into the striped part of the meter.',
                   'Swipe up quick and perfectly straight — quick and straight is what earns the extra; quick and crooked sprays it.'],
            meter: 'Wind the meter past the white line and strike on the line as the marker crosses.',
            want: 'Ball speed 165 mph or more, total past 240 m, under 15 m offline.',
            check: function (m) {
                var ok = m.club === 'driver' && m.total > 240 && Math.abs(m.offline) < 15;
                return { ok: ok, says: ok ? 'Bombed — ' + m.total.toFixed(0) + ' m and in play.'
                    : m.club !== 'driver' ? 'Take the Driver for this one.'
                    : Math.abs(m.offline) >= 15 ? 'Long, but ' + side(m.offline, ' m', 0) + ' offline. Straighter swipe.'
                    : 'In play at ' + m.total.toFixed(0) + ' m. Pull further past the line and swipe quicker.' };
            }
        }
    ];

    function shotById(id) {
        for (var i = 0; i < SHOTS.length; i++) if (SHOTS[i].id === id) return SHOTS[i];
        return SHOTS[0];
    }

    /* ── the coach ────────────────────────────────────────────────────────

       Up to three short lines about the last ball, most useful first, each
       with a tier (good / warn / bad / info). `read` is the touch swing's
       read when there was one (swing.js swipeRead): it is what lets the coach
       talk about the drag rather than the ball. `gate` is the meter's gate,
       for the dev swing. `shape` is the shape picked on the chips. */
    function coach(m, opt) {
        opt = opt || {};
        var read = opt.read || null, gate = opt.gate || null, out = [];
        var n = norms(m.club);
        var shaped = opt.shape && opt.shape !== 'straight' ? opt.shape
            : read && read.shape ? read.shape.name : null;

        if (read && read.junk) {
            out.push({ tier: 'bad', text: 'That was a scribble, not a swing. One pull down, one swipe up.' });
            return out;
        }

        // Where it started.
        if (Math.abs(m.dir) >= 2 && shaped !== 'draw' && shaped !== 'fade') {
            var r = m.dir > 0;
            if (read) {
                out.push({ tier: Math.abs(m.dir) > 5 ? 'bad' : 'warn',
                    text: 'Started ' + side(m.dir, '°', 1) + ': your swipe up leaned ' + Math.abs(read.angle * DEG).toFixed(0) +
                          '° to the ' + (read.angle > 0 ? 'right' : 'left') + '. Swipe straight up through the line at the top.' });
            } else if (gate) {
                out.push({ tier: 'warn', text: 'Started ' + side(m.dir, '°', 1) + ': ' + (r ? 'a late' : 'an early') +
                          ' strike. Press as the marker crosses the line.' });
            } else {
                out.push({ tier: 'warn', text: 'Started ' + side(m.dir, '°', 1) + ' of your aim.' });
            }
        }

        // How it curved, and why.
        if (Math.abs(m.curve) >= 4 && !shaped) {
            var right = m.curve > 0;
            var word = Math.abs(m.curve) > 15 ? (right ? 'slice' : 'hook') : (right ? 'fade' : 'draw');
            var why = read && read.curve
                ? 'your thumb came back up the ' + (right ? 'left' : 'right') + ' side of the way down. Come back up the same track.'
                : read && read.angle && Math.abs(read.angle) > 0.02
                ? 'the lean of the swipe bends it the same way it started.'
                : 'spin axis ' + side(m.axis, '°', 1) + '.';
            out.push({ tier: word === 'slice' || word === 'hook' ? 'bad' : 'warn',
                text: 'A ' + word + ' (' + side(m.curve, ' m', 0) + ', axis ' + side(m.axis, '°', 0) + '): ' + why });
        }

        // A shape played on purpose: what it did, in the monitor's words.
        if ((shaped === 'draw' || shaped === 'fade') && m.flew) {
            var good = shaped === 'draw' ? m.curve < -3 : m.curve > 3;
            out.push({ tier: good ? 'good' : 'warn',
                text: (shaped === 'draw' ? 'Draw' : 'Fade') + ': started ' + side(m.dir, '°', 0) + ', curved ' + side(m.curve, ' m', 0) +
                      ', spin axis ' + side(m.axis, '°', 1) + (good ? '.' : ' — not the way you asked; ' +
                      (read ? 'check which way the swipe bowed.' : 'strike nearer the line.')) });
        }

        // The tempo, which is distance.
        if (read && read.tempo && read.tempo.amount) {
            out.push(read.tempo.amount < 0
                ? { tier: 'warn', text: 'Swipe was rushed — that multiplies any curve. A touch smoother.' }
                : { tier: 'warn', text: 'Swipe up was slow and cost distance. Swipe two to three times quicker than the pull.' });
        }

        // Spin and landing for the club.
        if (m.topped) {
            out.push({ tier: shaped === 'topped' ? 'good' : 'warn',
                text: 'Topped: ' + thousands(m.spin) + ' rpm and ' + m.launch.toFixed(0) + '° launch — low and running.' });
        } else if (m.flew && m.spin < n.spinLo && !n.wood) {
            out.push({ tier: 'info', text: 'Spin ' + thousands(m.spin) + ' rpm is low for this club (about ' +
                thousands(lerpTable(SPIN_BY_LOFT, n.loft)) + ' is normal) — it will run on landing. ' +
                (opt.lie === 'sand' ? 'Sand between face and ball takes spin.' : 'Let go ¾ of the way up for more.') });
        } else if (m.flew && m.spin > n.spinHi) {
            out.push({ tier: 'good', text: thousands(m.spin) + ' rpm — that will check up on a green.' });
        }
        if (m.flew && !n.wood && m.desc && m.desc < n.desc - 8 && !m.topped) {
            out.push({ tier: 'info', text: 'Land angle ' + m.desc.toFixed(0) + '° is shallow — it will bounce on. ' +
                n.desc + '°+ holds a green.' });
        }

        if (!out.length) {
            out.push({ tier: 'good', text: read && read.perfect
                ? 'Pure. Straight swipe, good tempo — ' + m.carry.toFixed(0) + ' m carry is your ' + (m.clubName || 'club') + ' number.'
                : 'Solid. ' + m.carry.toFixed(0) + ' m carry, ' + side(m.offline, ' m', 0) + ' offline.' });
        }
        return out.slice(0, 3);
    }

    /* ── the bag card (gapping) ───────────────────────────────────────────

       Carry and total per club over the shots hit with it: a running mean,
       kept as sums so storage stays a few numbers a club. Mishits (topped,
       a scribble, under half a swing) are left out — a gap chart is for the
       ball you mean to hit. */
    function gapAdd(card, m, keep) {
        if (!keep || !m.club || !m.flew) return card;
        var g = card[m.club] || (card[m.club] = { n: 0, carry: 0, total: 0 });
        g.n++;
        g.carry += m.carry;
        g.total += m.total;
        return card;
    }

    function gapRows(card) {
        var rows = [], all = C.CLUBS.concat(C.EXTRA_CLUBS || []);
        all.forEach(function (c) {
            var g = card && card[c.id];
            if (!g || !g.n) return;
            rows.push({ id: c.id, name: c.name, short: c.short, n: g.n,
                        carry: g.carry / g.n, total: g.total / g.n });
        });
        rows.sort(function (a, b) { return b.carry - a.carry; });
        return rows;
    }

    // A stored card, or nothing: whatever it was, numbers only.
    function gapNormalise(raw) {
        var out = {};
        if (!raw || typeof raw !== 'object') return out;
        Object.keys(raw).forEach(function (k) {
            var g = raw[k];
            if (g && g.n > 0 && isFinite(g.carry) && isFinite(g.total)) {
                out[k] = { n: Math.floor(g.n), carry: +g.carry, total: +g.total };
            }
        });
        return out;
    }

    G3.monitor = {
        MPH: MPH, TIME: TIME,
        SHOTS: SHOTS,
        shotById: shotById,
        measure: measure,
        tiles: tiles,
        PIN_MAX: PIN_MAX, AT_REST: AT_REST, pins: pins, togglePin: togglePin,
        norms: norms,
        coach: coach,
        gapAdd: gapAdd,
        gapRows: gapRows,
        gapNormalise: gapNormalise,
        side: side,
        thousands: thousands
    };

})(window.G3);
