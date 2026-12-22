/* The swing gate: what a shot past a full swing costs you.

   The overdraw used to be a dice roll. Wind the meter past 100% and the
   physics rolled two numbers — how far off line, and how far off weight —
   scaled by how far past you were. It was honest about the trade (more reach,
   less control) and it was the right trade, but the player had no part in it.
   You wound it up, you pressed Swing, and the game decided. A shot you cannot
   influence is not a risk you took, it is weather.

   So the roll becomes a **gate**. Past a full swing, Swing no longer plays the
   shot: it starts a marker moving along the meter you just loaded, and you
   press again to strike. Where you strike it is where the dice used to be.

   Three things make that worth doing rather than merely different:

   - **The target is the full-swing mark.** The white line at 100% is already
     on the bar and already means "a full swing". So the rule needs no
     explaining: wind past it if you want the distance, but you have to strike
     it *at* a full swing to keep the line. The furniture was already there.
   - **The envelope is the old one.** A total miss costs exactly the spray the
     dice used to roll at that overdraw (`physics.spray`), so nothing about how
     wild a thrash can get has changed — only who decides. Tuning stays in one
     place, in CONFIG, where it already was.
   - **A miss bends as well as pushes.** Early pulls the shot and draws it in
     the air; late pushes it and fades it (`world.spin`). A mishit that keeps
     curving is a mishit you can read from the tee, and it is the difference
     between "the game moved my ball" and "I came over the top of it".

   **One gate, always the same.** There used to be four — tempo, a return
   that only counted on the way down, a double press, and one where the
   marker went dark — rotating hole by hole. Each was learnable on its own;
   together they were the game changing its mind: the same button did a
   different thing on every hole, nothing on the screen said which, and the
   owner's verdict was "random, hard, and not fun". A timing test is only fair
   when you know what is being tested, so now there is one: a single pass up
   the bar, strike on the line.

   The swing styles at the bottom — the touch swing, the arcade arc and the
   needle — are other ways to hit it, and every one lands in the same place:
   a number from -1 to 1 that `apply` turns into the same push, pull and bend.

   None of this file knows about the DOM or three.js. It is arithmetic over a
   plain object, so tests.html covers it with no browser at all. */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;

    /* Easy strike (CONFIG.ASSIST), one switch for every style. Kept here
       rather than passed through every call because every clean zone in the
       file reads it; off unless game.js turns it on, so the tests see the
       game as it plays by default. */
    var assist = false;
    function setAssist(on) { assist = !!on; }
    function assisted() { return assist; }
    function easeWin() { return assist ? C.ASSIST.WIN : 1; }

    /* Where a full swing sits on a bar that runs to the end of the overdraw.
       The white line the player can already see, as a fraction. */
    function markAt() { return 1 / (1 + C.OVERDRAW); }

    /* The same shape of exponential the spray is built on, and its own
       constant. Sharing SPRAY_CURVE outright made "harder" and "wilder" bend
       together, which reads well and played badly: the spray is allowed to be
       nothing for most of the meter and everything at the end, because the
       player is not being asked to *do* anything about it. The gate is, and a
       demand that goes from comfortable to impossible over the last few pixels
       of wind-up is one nobody can meet. So it keeps the ramp and takes the
       cliff out — see CONFIG.SWING.CURVE. */
    function ease(over) {
        var t = Math.max(0, Math.min(1, over || 0));
        var k = C.SWING.CURVE;
        return (Math.exp(k * t) - 1) / (Math.exp(k) - 1);
    }

    // Half-width of the zone, and how fast the marker crosses it. Both are the
    // difficulty, and both are read off the same curve.
    function windowFor(over) {
        var e = ease(over);
        return (C.SWING.WIN_MAX + (C.SWING.WIN_MIN - C.SWING.WIN_MAX) * e) * easeWin();
    }

    function speedFor(over) {
        var e = ease(over);
        return (C.SWING.SPEED_MIN + (C.SWING.SPEED_MAX - C.SWING.SPEED_MIN) * e) * (assist ? C.ASSIST.SPEED : 1);
    }

    /* Is the gate even armed? The first sliver of overdraw is free — it always
       was, the spray curve starts at nothing — and a gate over a shot that
       cannot go wrong is a hoop to jump through for no reason. */
    function arms(over) { return (over || 0) > C.SWING.ARM; }

    function start(over) {
        return {
            over: Math.max(0, Math.min(1, over || 0)),
            mark: markAt(),
            win: windowFor(over),
            speed: speedFor(over),
            pos: 0,
            done: false,
            struck: false,      // did a press end it, or did it run out
            off: 0,             // signed timing error, -1 early … +1 late
            perfect: false
        };
    }

    /* One frame of the marker. It ends on its own if the swing runs out —
       Swing has been pressed, the club is moving, and a player who does
       nothing has not cancelled the shot, they have missed it. Running out is
       the late edge of a total miss, which is the same thing the dice could
       already hand you at this overdraw. */
    function tick(g, dt) {
        if (g.done) return g;
        g.pos += g.speed * dt;
        if (g.pos >= 1) { g.pos = 1; return finish(g, false); }
        return g;
    }

    function press(g) {
        if (g.done) return g;
        return finish(g, true, errAgainst(g, g.mark));
    }

    /* How far off a press is, signed and normalised so that ±1 is the worst
       miss the bar can hold. Divided by the *bar*, not by the window: a wider
       window is more room to be perfect in, not a different scale of error,
       and a near miss at the end of the overdraw has to cost more than the
       same distance does at the start of it. */
    function errAgainst(g, target) {
        var raw = g.pos - target;
        // Inside the window there is no error at all. That is what the window
        // is: not a softer landing, a clean strike.
        if (Math.abs(raw) <= g.win) return 0;
        var over = raw > 0 ? raw - g.win : raw + g.win;
        return Math.max(-1, Math.min(1, over / C.SWING.MISS_SPAN));
    }

    function finish(g, struck, off) {
        g.done = true;
        g.struck = !!struck;
        g.off = struck ? (off || 0) : 1;      // ran out = late, and all the way
        g.perfect = g.struck && g.off === 0;
        return g;
    }

    /* What the gate does to the shot. Three consequences from one number, and
       every one of them scaled by `physics.spray` at this overdraw — so the
       worst a gate can do to you is exactly the worst the dice used to do,
       and the tuning still lives in CONFIG where it always did.

         line   early pulls, late pushes.
         spin   and the same miss bends it the same way in the air, so the
                mistake keeps happening after the ball has left.
         weight a mishit is always lighter, never heavier: catching one thin
                is a shot that comes up short, and "your miss went further"
                is not a thing golf should ever say.

       A clean strike returns the shot untouched. That is the prize, and it is
       the whole reason to take the gate on.

       `g.mult` scales all three — the touch swing's overdraw and putting
       multipliers (`swipeRead`) — and Easy strike takes a share off. */
    function apply(shot, g, realPutt) {
        var s = G3.physics.spray(g ? g.over : 0);
        var off = g ? g.off : 0;
        if (!off) return { yaw: shot.yaw, power: shot.power, spin: 0 };
        var k = (g.mult || 1) * (assist ? C.ASSIST.COST : 1);
        off *= k;
        var miss = off * s.yaw * (realPutt ? C.REAL_PUTT.LINE : 1);
        /* +yaw is left on screen, and so is +spin (physics bends a ball
           toward rising yaw). Early is left — a pull that draws — so the sign
           is flipped: `off` is negative for early. It ran the other way until
           shot shaping drew a draw in the preview and put the two side by
           side: every word the game said about a miss was right, and every
           ball went the opposite way. */
        return {
            yaw: shot.yaw - miss,
            power: shot.power * Math.max(0.3, 1 - Math.abs(off) * s.power),
            spin: -miss * C.SWING.SPIN
        };
    }

    /* ── shot shaping ─────────────────────────────────────────────────────

       Everything above is what a swing costs you by accident. This is what
       you ask the ball to do on purpose, picked before the shot from the
       shapes the club in hand can play (CONFIG `shapes` on each club):

         draw      starts right of the aim and curves back left onto it
         fade      the mirror of it, and lands soft where a draw runs on
         backspin  the same flight, and it stops dead where it lands
         topped    caught on the way up: low, skidding, and it runs

       The bends are the same sidespin a mishit gets (`world.spin`) and the
       stop is the same backspin a club already carries (`bite`), so nothing
       here is new to the simulation — only to the player.

       **A shape has to be struck.** Asking for one arms the gate even inside
       a full swing (`armsShape`), at a difficulty of its own (SHAPE.GATE) or
       the overdraw's if that is harder. Strike it clean and the ball does
       exactly what the chip said; miss and the shape goes wrong in the way
       that shape goes wrong — early over-cooks it, late under-cooks it — on
       top of the push or pull any miss already costs (`apply`). That is the
       difference between a menu and a shot: the preview shows what you asked
       for, and the timing decides whether you get it.

       The draw and the fade **land on your line**. The ball starts out half
       the turn to one side of the aim, so the arrow still points at the target
       and the shape is the way the ball gets there — round the tree, not past
       the flag. The turn over the whole flight is fixed (SHAPE.TURN), so a
       draw is the same picture at half a swing and at a full one; the spin is
       worked out from the flight time, 2·v·sin(loft)/g on flat ground, capped
       (SHAPE.SPIN_MAX) for the short flights that would want a corkscrew. */
    var SHAPES = ['straight', 'draw', 'fade', 'backspin', 'topped'];

    /* How much backspin a strike can put on, 0 for a putt: the loft's share
       (CONFIG.SPIN.LOFT, between the points) times the meter's fraction, up to
       the top of the overdraw. A wedge at 130% spins it over three times as
       hard as a 7 iron at half a swing does. `frac` left out is a full swing. */
    function spinCap(loft, frac) {
        var d = (loft || 0) * 180 / Math.PI, T = C.SPIN.LOFT, k = T[T.length - 1][1], i;
        for (i = 1; i < T.length; i++) {
            if (d <= T[i][0]) { k = T[i - 1][1] + (T[i][1] - T[i - 1][1]) * (d - T[i - 1][0]) / (T[i][0] - T[i - 1][0]); break; }
        }
        var f = frac === undefined ? 1 : Math.max(0, Math.min(1 + C.OVERDRAW, frac));
        return Math.max(0, k) * f;
    }

    /* The bite a strike lands with when `ask` (0..1) of the spin it can make
       is asked for: on top of the club's own, and capped at SPIN.MAX. */
    function spinBite(bite, ask, loft, frac) {
        var add = C.SPIN.BITE * spinCap(loft, frac) * Math.max(0, Math.min(1, ask || 0));
        return Math.min(Math.max(C.SPIN.MAX, bite || 0), (bite || 0) + add);
    }

    /* The touch swing's backspin: let go on the way back up, short of the
       start. `at` is how far back up the thumb got, 0 at the bottom of the
       pull and 1 at the start line. Returns the spin asked for, 0..1, or -1
       when it is too short to be a swing at all (SWIPE.SPIN_AT). */
    function swipeSpin(at) {
        var S = C.SWIPE.SPIN_AT;
        if (!(at >= S.MIN)) return -1;
        var miss = Math.max(0, Math.abs(at - S.IDEAL) - S.FLAT);
        return Math.max(0, Math.min(1, 1 - miss / S.SPAN));
    }

    function bendOf(name) { return name === 'draw' ? 1 : name === 'fade' ? -1 : 0; }

    // Does this shot need striking? Any shape at all, or the overdraw's own rule.
    function armsShape(name, over) {
        return (!!name && name !== 'straight') || arms(over);
    }

    // How hard the gate for this shot is: the shape's own difficulty, or the
    // overdraw's if the meter has gone further than that.
    function shapeOver(name, over) {
        return (name && name !== 'straight') ? Math.max(C.SHAPE.GATE, over || 0) : (over || 0);
    }

    /* The driver off the deck (CONFIG.DECK): any lie but the tee. It swings
       as if it were already that far into the overdraw — the line's clean
       band and the tempo's narrow by TIGHTEN, the way they do past a full
       swing — and misses carry an extra DECK.MULT penalty (`swipeMult`). */
    function deckOver(over) {
        return Math.max(C.DECK.OVER, over || 0);
    }

    /* `shot` is { yaw, power, spin } — the shot after the gate's push or pull,
       if there was a gate. `off` is that gate's timing (−1 early … +1 late,
       0 clean); it decides how much of the shape arrives. Returns the shot to
       launch, plus `loft`, `bite`, and `bend` (how far off the aim it starts). */
    function shape(shot, name, loft, bite, grav, off, hole, frac) {
        var S = C.SHAPE;
        var out = { yaw: shot.yaw, power: shot.power, spin: shot.spin || 0,
                    loft: loft || 0, bite: bite || 0, bend: 0 };
        off = off || 0;
        if (name === 'backspin') {
            // A clean one bites; a miss catches it thin and the spin is gone.
            // As much as this club at this swing can make (`spinCap`).
            out.bite = Math.min(0.95, out.bite + S.BACKSPIN * spinCap(loft, frac) * (1 - Math.abs(off)));
            out.power *= 1 - Math.abs(off) * S.MISS_POWER;
            return out;
        }
        if (name === 'topped') {
            // Early digs it in harder still; late gets under it and it rises.
            var low = Math.max(0.05, Math.min(1, S.TOPPED_LOFT * (1 + off)));
            out.loft = out.loft * low;
            out.topped = true;          // struck on the top: no backspin, no lift
            out.power *= S.TOPPED_POWER * (1 - Math.abs(off) * S.MISS_POWER);
            return out;
        }
        var dir = bendOf(name);
        // The time it is in the air to bend in: the long clubs' lifted flight
        // hangs for longer than the arc's formula, and is flown to say so.
        // (In the long game's air, the ground it covers instead: bendTime.)
        var t = hole && G3.physics ? G3.physics.bendTime(hole, out.power, out.loft)
            : 2 * out.power * Math.sin(out.loft) / (grav || C.GRAVITY);
        if (!dir || !(t > 0)) return out;
        var sacc = C.SPIN_ACCEL;
        /* A course may ask for more bend (`hole.curl`, Hoodoo Bend). The miss
           is divided by the same number, so a bad strike is as many degrees
           out there as it is anywhere. */
        var curl = (hole && hole.curl) || 1;
        var spin = Math.min(S.SPIN_MAX, S.TURN * curl / (sacc * t));
        // The start line is set for the shape that was asked for; what the
        // strike delivers is the bend. Early is left, as every miss is: it
        // over-turns a draw into a hook and stops a fade turning at all. Late
        // is right: the draw hangs out on its start line, the fade slices.
        out.bend = -dir * spin * sacc * t / 2;
        out.yaw += out.bend;
        out.spin += dir * spin * Math.max(0, 1 - dir * off * S.MISS_TURN / curl);
        if (dir < 0) out.bite = Math.min(0.95, out.bite + S.FADE_BITE * (1 - Math.abs(off)));
        return out;
    }

    /* ── a hole's trick shot (Hoodoo Bend, courses.js `trick`) ────────────

       The leg of it that is played from where the ball lies, or null: a hole
       names its shots one by one, each with the ground it is played from. */
    function trickLeg(hole, ball) {
        var legs = (hole && hole.trick) || [], i, f, dx, dz;
        for (i = 0; i < legs.length; i++) {
            f = legs[i].from; dx = ball.x - f.x; dz = ball.z - f.z;
            if (dx * dx + dz * dz <= f.r * f.r) return legs[i];
        }
        return null;
    }

    /* The flight that shot takes from here, struck clean, up to where it
       first comes down: whichever of the leg's clubs, and how much of it,
       lands nearest where the shot is meant to. A shot off a slab (shape
       'straight') is aimed at the slab and judged by where it lands after. */
    function trickPath(hole, ball, leg, name) {
        var P = G3.physics, yaw = Math.atan2(leg.at.x - ball.x, leg.at.z - ball.z);
        var goal = name === 'straight' ? leg.land : leg.at, best = null;
        C.CLUBS.forEach(function (club) {
            if (leg.clubs.indexOf(club.id) < 0) return;
            for (var f = 1; f > 0.74; f -= 0.05) {
                var w = P.createWorld(hole, { x: ball.x, z: ball.z }, 0), pts = [], i, ev, dx, dz, d;
                var s = shape({ yaw: yaw, power: club.power * f, spin: 0 }, name, club.loft, club.bite, P.gravityOf(hole), 0, hole, f);
                if (!P.launch(w, s.yaw, s.power, s.loft, s.bite, s.topped)) continue;
                w.spin = s.spin;
                for (i = 0; i < 400; i++) {
                    pts.push({ x: w.ball.x, y: w.ball.y, z: w.ball.z });
                    ev = P.advance(w, C.SIM_DT, {});
                    if (ev.land || ev.splash || ev.out || !w.moving) break;
                }
                pts.push({ x: w.ball.x, y: w.ball.y, z: w.ball.z });
                dx = w.ball.x - goal.x; dz = w.ball.z - goal.z; d = Math.sqrt(dx * dx + dz * dz);
                if (!best || d < best.miss - 0.2) best = { miss: d, club: club, frac: f, pts: pts };
            }
        });
        return best;
    }

    /* ── the touch swing ──────────────────────────────────────────────────

       A swing you make with your thumb instead of a meter you stop: press,
       pull straight down to take the club back, and swipe up through where
       you started to hit it. The pull is the power — the same meter fills as
       you go, with the full swing at the same white line — and the swipe up
       is the strike. A mouse drag is the same gesture, so it plays on a
       desktop as it does on a phone.

       Three things are read off the swipe, and each has a setting (CONFIG
       SWIPE, game.js "touch swing settings"), because which of them is fun is
       what is being found out:

         line     the *angle* of the through-swing, from the bottom of the
                  pull to where the thumb crosses back over its start. Drift
                  right and the ball starts right; left, it starts left. An angle does not care how big the phone is or
                  how long the pull was. How much lean is forgiven is `feel`.
         timing   'tempo' (the default): the swipe up 2–3× quicker than the
                  pull down, more for a bigger shot. Too slow loses distance,
                  too quick amplifies the swipe's own miss — never a side of
                  its own (`swipeTempoFlight`). The swipe's angle starts the
                  ball off line; its path up against the path down curves it
                  (`wideCurve`).
                  'rhythm': the swipe up at the same pace as the pull down.
                  'snap': the swipe up in about the same short time however
                  far you pulled — so a long pull wants a fast swipe and a
                  short one a gentle one, and length and speed together make
                  the shot. Rushed amplifies the swipe's own miss; quitting
                  on it costs distance. 'off' reads no timing at all.
         bow      with shapes on, a swipe that bends on purpose is a shaped
                  shot: bow out to the right and come back, and the ball does
                  the same — starts right, draws back left. Bow left for a
                  fade. Too little is a straight shot, too much over-cooks it.

       Everything is read from the samples of the gesture, so it is all
       arithmetic here and all testable without a thumb. */

    // How much of the meter a pull of `pulled` pixels has loaded, out of a
    // lane `lane` pixels long. The lane is the whole meter, overdraw and all.
    function swipeLoad(pulled, lane) {
        if (!(lane > 0)) return 0;
        return Math.max(0, Math.min(1, (pulled || 0) / lane));
    }

    // Fractions of a full backswing. Give the first few metres room on
    // the Home Turf putter while keeping full power and overdraw in place.
    function puttPower(x) {
        if (x <= 0 || x >= 1) return x;
        return x * (1 - 1.7 * x * (1 - x));
    }

    // Invert the same monotone curve for the pin marker and meter grip.
    function puttPull(power) {
        if (power <= 0 || power >= 1) return power;
        var lo = 0, hi = 1;
        for (var i = 0; i < 18; i++) {
            var mid = (lo + hi) / 2;
            if (puttPower(mid) < power) lo = mid;
            else hi = mid;
        }
        return (lo + hi) / 2;
    }

    /* The through-swing, as an angle off straight up: 0 dead straight,
       positive drifting right on screen. `turn` is the bottom of the
       backswing and `cross` where the thumb came back over the start. */
    function swipeAngle(turn, cross) {
        var up = turn.y - cross.y;
        if (!(up > 0)) return 0;
        return Math.atan2(cross.x - turn.x, up);
    }

    /* The line a swipe is judged on: how far off the target it comes up, as
       an angle over the depth of the pull. The target stands at `x0`, on the
       line the pull started down (game.js draws both on the pad's guide), and
       does not move with the bottom of the pull: a pull taken back at a slant
       and brought up the same way is straight. For a pull straight down it is
       `swipeAngle` exactly. A thumb short of the line `y0` (a backspin
       release, or one still on its way) is read where it is heading. */
    function swipeAim(turn, at, x0, y0) {
        var depth = turn.y - y0, up = turn.y - at.y;
        if (!(up > 0) || !(depth > 0)) return 0;
        return Math.atan2(turn.x + (at.x - turn.x) * depth / up - x0, depth);
    }

    /* The plane of the swing, off the slant of the pull: -1 the flattest
       (taken back in towards the golfer), +1 the steepest (away from them),
       0 for a pull within DEAD of straight. It is what the golfer does
       with the club (golfer.js `swing`) and nothing to the ball. A
       right-hander stands on the left of the screen. */
    function swipePlane(press, low, lefty) {
        var S = C.SWIPE.PLANE, dx = low.x - press.x;
        var a = Math.atan2(Math.abs(dx), Math.max(S.MIN_PX, low.y - press.y));
        var p = Math.max(0, Math.min(1, (a - S.DEAD) / (S.FULL - S.DEAD)));
        return p ? p * (dx > 0 ? 1 : -1) * (lefty ? -1 : 1) : 0;
    }

    function feelOf(name) { return C.SWIPE.FEEL[name] || C.SWIPE.FEEL[C.SWIPE.DEFAULT.feel]; }

    // How crooked a swipe may be and still be clean — narrower the further
    // the meter was pulled, on the gate's own curve. `tolMult` widens it for
    // a forgiving fairway wood off clean turf (e.g. 3 Wood's `fairwayTol`).
    function swipeTol(over, feel, putt, tolMult, longGame, chip) {
        var m = tolMult > 0 ? tolMult : 1;
        if (assist) return feelOf(feel).TOL * C.ASSIST.TOL * m;
        var scale = putt ? C.SWIPE.PUTT.TOL * (longGame ? C.SWIPE.LONG_PUTT.TOL : 1)
            : (chip && longGame ? C.SWIPE.CHIP.TOL : 1);
        return feelOf(feel).TOL * (1 - C.SWIPE.TIGHTEN * ease(over)) * scale * m;
    }

    /* The line as the gate's number: 0 inside the tolerance, then out to ±1
       over the feel's SPAN. Right is +, which is the gate's "late": both push
       the ball right (`apply`), so a swipe that drifts right sends the ball
       the way the thumb went. */
    function swipeOff(angle, over, feel, putt, tolMult, longGame, chip) {
        var a = Math.abs(angle || 0), tol = swipeTol(over, feel, putt, tolMult, longGame, chip);
        if (a <= tol) return 0;
        return Math.min(1, (a - tol) / feelOf(feel).SPAN) * (angle > 0 ? 1 : -1);
    }

    /* A lean inside the clean band bends the ball a little that way
       (CONFIG.SWIPE.LEAN); + is right, like `curve`. Nothing under DEAD of
       the band, and the band is this shot's own (narrower past 100%). */
    function swipeLean(angle, over, feel, tolMult, longGame, chip) {
        var L = C.SWIPE.LEAN;
        if (!L || assist) return 0;
        var tol = swipeTol(over, feel, false, tolMult, longGame, chip), dead = tol * L.DEAD, a = Math.abs(angle || 0);
        if (a <= dead) return 0;
        return Math.min(1, (a - dead) / Math.max(1e-6, tol - dead)) * L.CURVE * (angle > 0 ? 1 : -1);
    }

    /* How long each half of the swing took, from the samples [x, y, t]: the
       pull from the press to where it first reached nine-tenths of its depth,
       and the swipe from where it last left the bottom tenth to the crossing.
       Measured that way so a pause — holding at the bottom to steady the
       thumb, or resting before pulling — is not counted as a slow swing. */
    /* `press`, when the thumb went in below the strike line (game.js
       `onSwipeDown`), is where the pull really started: that pull covered
       only the rest of the depth, so it is timed as if it had gone the whole
       way at the same pace, or every low press would read as a lazy swipe. */
    function swipeTimes(pts, y0, lowY, crossT, press) {
        var depth = lowY - y0, tb = 0, td = 0, i;
        if (!(depth > 0) || !pts || pts.length < 2) return { back: 0, through: 0 };
        var t0 = pts[0][2];
        var p0 = press > y0 ? Math.min(0.6, (press - y0) / depth) : 0;
        for (i = 0; i < pts.length; i++) {
            if (pts[i][1] - y0 >= 0.9 * depth) { tb = (pts[i][2] - t0) / (0.9 - p0); break; }
        }
        for (i = pts.length - 1; i >= 0; i--) {
            if (pts[i][1] >= lowY - 0.1 * depth) { td = (crossT - pts[i][2]) / 0.9; break; }
        }
        return { back: Math.max(0, tb), through: Math.max(0, td) };
    }

    /* The timing, as a signed amount: 0 clean, negative rushed, positive
       lazy (quit on it), out to ±1. Read in doublings (log2), because "twice
       too fast" and "half as fast" are the same size of mistake. */
    function swipeTempo(times, mode, over, tempoScale) {
        var T = C.SWIPE.TIMING[mode];
        if (!T || !(times.through > 0)) return { amount: 0, ratio: 1, said: null };
        // Narrower past a full swing, like the line; wider on Easy strike.
        var narrow = assist ? 1 : (1 - C.SWIPE.TIGHTEN * ease(over)) * (tempoScale > 0 ? tempoScale : 1);
        var tol = assist ? T.TOL + C.ASSIST.TEMPO : T.TOL * narrow;
        var ratio = mode === 'rhythm'
            ? (times.back > 0 ? times.back / times.through : 1)        // >1: the swipe was the quicker half
            : T.TARGET / times.through;                                // >1: quicker than the target
        var l = Math.log(ratio) / Math.LN2 - Math.log(T.IDEAL || 1) / Math.LN2;
        var a = Math.abs(l);
        var amount = a <= tol ? 0 : Math.min(1, (a - tol) / T.SPAN) * (l > 0 ? -1 : 1);
        var why = amount ? 'rhythm' : null;
        /* Rhythm alone let an even swing of any speed through: a flick down
           and a flick up, or a crawl both ways, both read as clean. So the
           swipe up is also held to a sensible pace, and costs a little when
           it is not. Whichever of the two is the bigger miss is the one. */
        if (mode === 'rhythm' && T.PACE) {
            var lp = Math.log(T.PACE / times.through) / Math.LN2, ap = Math.abs(lp);
            var ptol = assist ? T.PACE_TOL + C.ASSIST.TEMPO : T.PACE_TOL * narrow;
            var pace = ap <= ptol ? 0 : Math.min(1, (ap - ptol) / T.PACE_SPAN) * (lp > 0 ? -1 : 1) * T.PACE_W;
            if (Math.abs(pace) > Math.abs(amount)) { amount = pace; why = 'pace'; }
        }
        return { amount: amount, ratio: ratio, why: why,
                 said: amount < 0 ? 'rushed' : amount > 0 ? 'lazy' : 'clean' };
    }

    /* ── tempo, the default timing ──

       A golf swing is slow back and quick through: about three to one for
       a full swing, nearer even for a little chip. So the swipe up is read
       against the pull down, and the target ratio climbs with the shot —
       a chip wants it a little quicker than the pull, a full swing two or
       three times quicker, a thrash past 100% quicker still.

       **Speed never sends the ball left or right on its own; it multiplies**
       (the owner, v1.336.0: "speed should not affect right and left … it's a
       multiplier … ok is a range there"; "speed can amplify the issue … too
       slow you lose a bit of distance … too high speed and you amplify
       slice/draw … it's a span"). Left and right are the shape of the swipe
       — its angle, and the path up against the path down (`swipeWide`). The
       tempo has a span that is simply fine. Slower than it you lose a bit of
       distance. Quicker than it, whatever the shape did is amplified (`amp`):
       a lean pushes further, a loop slices or hooks harder — and a dead
       straight swipe stays dead straight. Past a full swing the span also
       pays: the nearer its quick edge, the further the ball goes (`gain`),
       and a dead straight line moves that edge out, so quick *and* straight
       is the long ball. */
    function tempoIdeal(frac, over, putt) {
        var T = C.SWIPE.TIMING.tempo;
        if (putt) return 1;
        var f = Math.max(0, Math.min(1, frac === undefined ? 1 : frac));
        var o = Math.max(0, Math.min(1, over || 0));
        return T.RATIO_LOW + (T.RATIO_FULL - T.RATIO_LOW) * f + (T.RATIO_TOP - T.RATIO_FULL) * o;
    }

    // The band as ratios, for the card: [slow edge, ideal, quick edge].
    function tempoBand(frac, over, straight) {
        var T = C.SWIPE.TIMING.tempo;
        var narrow = assist ? 1 : 1 - C.SWIPE.TIGHTEN * ease(over);
        var lo = assist ? T.TOL_LO + C.ASSIST.TEMPO : T.TOL_LO * narrow;
        var hi = (assist ? T.TOL_HI + C.ASSIST.TEMPO : T.TOL_HI * narrow) + T.STRAIGHT * Math.max(0, Math.min(1, straight || 0));
        var ideal = tempoIdeal(frac, over);
        return { ideal: ideal, lo: ideal / Math.pow(2, lo), hi: ideal * Math.pow(2, hi), tolLo: lo, tolHi: hi };
    }

    /* `o` is { frac: the meter as a share of a full swing, over: the
       overdraw (0..1), straight: 1 dead on the line … 0 at the edge of its
       clean lean }. Returns the old shape ({ amount, ratio, said, why }) so
       everything that reads a tempo still can — amount < 0 too quick, > 0
       too slow — plus `loss` (distance given away), `amp` (what the swipe's
       own miss is multiplied by) and `gain` (distance earned past a full
       swing). Never a direction of its own. */
    function swipeTempoFlight(times, o) {
        o = o || {};
        var T = C.SWIPE.TIMING.tempo;
        var out = { amount: 0, ratio: 1, said: null, why: null, gain: 0, loss: 0, amp: 1, mode: 'tempo' };
        if (!(times.through > 0)) return out;
        var straight = Math.max(0, Math.min(1, o.straight === undefined ? 1 : o.straight));
        var over = Math.max(0, Math.min(1, o.over || 0));
        var band = tempoBand(o.frac, over, straight);
        var back = Math.min(T.BACK_MAX || Infinity, Math.max(T.BACK_MIN, times.back || 0));
        var ratio = back / times.through;
        var l = Math.log(ratio / band.ideal) / Math.LN2;
        // The prize is past a full swing only, eased in over the overdraw.
        var g = Math.max(0, Math.min(1, over / T.GAIN_OVER));
        var share = g * g * (3 - 2 * g);
        out.ratio = ratio; out.band = band; out.straight = straight;
        if (l > band.tolHi) {
            var e = Math.min(1, (l - band.tolHi) / T.SPAN_HI);
            out.amount = -e; out.said = 'rushed'; out.why = 'quick';
            out.amp = 1 + e * C.SWIPE.TIMING.AMP;
        } else if (l < -band.tolLo && times.through > T.FAST_OK) {
            var e2 = Math.min(1, (-l - band.tolLo) / T.SPAN_LO);
            out.amount = e2; out.said = 'lazy'; out.why = 'slow';
            out.loss = e2 * T.SLOW_LOSS;
        } else {
            out.said = 'clean';
            out.gain = T.GAIN * share * straight * Math.max(0, Math.min(1, l / band.tolHi));
        }
        return out;
    }

    /* The sidespin a curve of −1…1 puts on a ball struck at `power` with
       `loft`, worked out the way a shape's is (`shape`), so a full slice
       turns it SWIPE.CURVE.TURN across its flight however long that is.
       + curve is a slice (right on screen), which is − spin. */
    function curveSpin(curve, power, loft, grav, hole) {
        var K = C.SWIPE.CURVE;
        if (!curve || !(loft > 0)) return 0;
        var t = hole && G3.physics ? G3.physics.bendTime(hole, power, loft)
            : 2 * power * Math.sin(loft) / (grav || C.GRAVITY);
        if (!(t > 0)) return 0;
        var spin = Math.min(K.SPIN_MAX, K.TURN / (C.SPIN_ACCEL * t));
        return -Math.max(-1.5, Math.min(1.5, curve)) * spin;
    }

    /* The ball flight in golf's own words, off where it starts (+ right) and
       which way it curves (+ right): "Pull slice", "Push", "Straight" … and
       a plain sentence for the card. A righty's words; game.js `sides` swaps
       left and right for a lefty. */
    var FLIGHT = { START: 0.12, CURVE: 0.12, BIG: 0.55 };
    function flightOf(start, curve) {
        var s = Math.abs(start) < FLIGHT.START ? 0 : start > 0 ? 1 : -1;
        var c = Math.abs(curve) < FLIGHT.CURVE ? 0 : curve > 0 ? 1 : -1;
        var big = Math.abs(curve) >= FLIGHT.BIG;
        var startW = s < 0 ? 'Pull' : s > 0 ? 'Push' : '';
        var curveW = c > 0 ? (big ? 'slice' : 'fade') : c < 0 ? (big ? 'hook' : 'draw') : '';
        var name = startW && curveW ? startW + ' ' + curveW
            : startW || (curveW ? curveW.charAt(0).toUpperCase() + curveW.slice(1) : 'Straight');
        var says = (s < 0 ? 'Started left' : s > 0 ? 'Started right' : 'Started on line') +
            (c > 0 ? ', curved right.' : c < 0 ? ', curved left.' : s ? ', stayed out there.' : ', stayed straight.');
        return { name: name, says: says, start: start, curve: curve, side: s, bend: c };
    }

    /* How far the through-swing bowed out from the straight line between its
       ends, as a fraction of its length: + out to the right, − to the left.
       The biggest excursion, signed, rather than an average — a bow is a
       shape you draw, and its belly is what you meant. */
    function swipeBow(path, turn, cross) {
        var dx = cross.x - turn.x, dy = cross.y - turn.y;
        var len = Math.sqrt(dx * dx + dy * dy);
        if (!(len > 0) || !path) return 0;
        var best = 0;
        for (var i = 0; i < path.length; i++) {
            // Signed distance from the chord; with the chord running up the
            // screen, positive is to the right of it.
            var d = ((path[i][0] - turn.x) * dy - (path[i][1] - turn.y) * dx) / len;
            if (Math.abs(d) > Math.abs(best)) best = d;
        }
        return -best / len;
    }

    /* How wide the whole gesture was, across the line of the swipe up: the
       pull and the swipe both, as a fraction of the swipe's length. `pts` is
       the gesture ([x, y, t]…, the strike last), `turn` the bottom of the
       pull and `cross` the strike. Pull straight down and swipe straight back
       up and it is 0; down one side and up the other is the width of the
       loop. Also says which way the swipe was going at the end — its last
       TAIL of length, against the line — since that is the way it pulls or
       pushes the ball: −1 finishing left, +1 right, 0 dead on. */
    function swipeWide(pts, turn, cross, through) {
        var dx = cross.x - turn.x, dy = cross.y - turn.y;
        var len = Math.sqrt(dx * dx + dy * dy);
        if (!(len > 0) || !pts || !pts.length) return { width: 0, finish: 0 };
        var lo = 0, hi = 0, i, d;
        for (i = 0; i < pts.length; i++) {
            // Signed distance from the line, positive to the right of it.
            d = ((pts[i][0] - turn.x) * dy - (pts[i][1] - turn.y) * dx) / len;
            if (-d < lo) lo = -d;
            if (-d > hi) hi = -d;
        }
        var finish = 0, path = through || [];
        if (path.length > 1) {
            // Walk back from the strike until TAIL of the length is covered.
            var want = C.SWIPE.WIDE.TAIL * len, got = 0, k = path.length - 1;
            while (k > 0 && got < want) {
                var ex = path[k][0] - path[k - 1][0], ey = path[k][1] - path[k - 1][1];
                got += Math.sqrt(ex * ex + ey * ey);
                k--;
            }
            var tx = path[path.length - 1][0] - path[k][0], ty = path[path.length - 1][1] - path[k][1];
            // The tail's heading against the line's: + is clockwise on screen,
            // which, for a line running up the screen, is finishing right.
            var cr = (dx * ty - dy * tx);
            finish = Math.abs(cr) < 1e-9 ? 0 : cr > 0 ? 1 : -1;
        }
        /* Which side of the way down the swipe came back up: the mean
           offset of the swipe up from the line, less the mean of the pull's.
           + came up to the right of where it went down. The pull is
           everything up to the deepest sample. */
        var deep = 0;
        for (i = 1; i < pts.length; i++) if (pts[i][1] > pts[deep][1]) deep = i;
        var sd = 0, nd = 0, su = 0, nu = 0;
        for (i = 0; i <= deep; i++) {
            sd += -((pts[i][0] - turn.x) * dy - (pts[i][1] - turn.y) * dx) / len; nd++;
        }
        for (i = 0; i < path.length; i++) {
            su += -((path[i][0] - turn.x) * dy - (path[i][1] - turn.y) * dx) / len; nu++;
        }
        var side = nd && nu ? (su / nu - sd / nd) / len : 0;
        return { width: (hi - lo) / len, finish: finish, side: side };
    }

    /* What the width costs the line: nothing up to FREE (and a shape drawn
       on purpose gets its own bow on top of that), then up to MAX of a full
       miss over SPAN, the way the swipe was heading at the end. */
    function wideOff(wide, bow, shaped, bowSign, wideFree) {
        var W = C.SWIPE.WIDE;
        var free = wideFree !== undefined ? wideFree : W.FREE;
        var excess = wide.width - free - (shaped ? Math.abs(bow || 0) : 0);
        if (!(excess > 0)) return 0;
        var way = wide.finish || -(bowSign || 0) || 1;
        return Math.min(1, excess / W.SPAN) * W.MAX * way;
    }

    /* The path as a curve (a full swing; a putt keeps `wideOff`): how wide
       the loop was, past FREE, out to CURVE of a full slice or hook over
       SPAN, and which way off which side the swipe came back up. Up the
       right-hand side of the way down curves the ball left — the same way a
       bow out to the right draws it (`swipeShape`), so a loop and a bow never
       argue — and up the left-hand side curves it right. + is right. */
    function wideCurve(wide, bow, shaped, wideFree) {
        var W = C.SWIPE.WIDE;
        var free = wideFree !== undefined ? wideFree : W.FREE;
        var excess = wide.width - free - (shaped ? Math.abs(bow || 0) : 0);
        if (!(excess > 0) || !wide.side) return 0;
        return -Math.min(1, excess / W.SPAN) * W.CURVE * (wide.side > 0 ? 1 : -1);
    }

    /* The bow as a shape: null below the threshold (a straight swing), else
       draw for a bow to the right, fade to the left, with an `off` on the
       scale `shape` reads — 0 when the bow is about right, over-cooked when it
       is too big (early: a draw turns into a hook), under-cooked when it is
       too small (late: the draw hangs out on its start line). */
    function swipeShape(bow, allowed) {
        var B = C.SWIPE.BOW, a = Math.abs(bow || 0);
        if (a < B.MIN) return null;
        var name = bow > 0 ? 'draw' : 'fade';
        if (allowed && allowed.indexOf(name) < 0) return null;
        var e = a - B.IDEAL, m = Math.abs(e);
        var cook = m <= B.TOL ? 0 : Math.min(1, (m - B.TOL) / B.SPAN) * (e > 0 ? 1 : -1);
        // Over-cooked is "early" for a draw and "late" for a fade (swing.js
        // `shape`): both mean more bend than asked for.
        return { name: name, off: name === 'draw' ? -cook : cook, cook: cook };
    }

    /* Was it a swing at all? A scribble — loops, zig-zags, a thumb playing
       with the screen — is not a crooked swing to be graded, it is a junk
       one, and golf has a word for each of the two ways it comes off: a duff
       (dribbled a few feet) or a shank (squirted off sideways). Either way the
       stroke counts and the ball goes nowhere much, which is the point — it
       costs a stroke to play about, not a hole.

       Read from the whole gesture: how much longer its path was than a pull
       and a swipe of the same depth would be (`ratio`, with JUNK.SLACK px of
       forgiveness so jitter on a short putt is not a scribble), and how many
       times it changed between going down and going up (`turns`; a swing is
       one). Samples closer than JUNK.STEP px to the last one kept are skipped
       first, so the shake in a thumb does not add up to a path. */
    function swipeMess(pts, y0, depth) {
        var J = C.SWIPE.JUNK;
        if (!pts || pts.length < 2) return { ratio: 0, turns: 0, junk: false };
        var last = pts[0], len = 0, turns = 0, dir = 0, ext = pts[0][1];
        for (var i = 1; i < pts.length; i++) {
            var p = pts[i], dx = p[0] - last[0], dy = p[1] - last[1];
            var d = Math.sqrt(dx * dx + dy * dy);
            if (d < J.STEP) continue;
            len += d;
            last = p;
            if (dir >= 0) {
                if (p[1] >= ext) { ext = p[1]; dir = 1; }
                else if (dir === 1 && ext - p[1] > J.HYST) { turns++; dir = -1; ext = p[1]; }
            } else {
                if (p[1] <= ext) ext = p[1];
                else if (p[1] - ext > J.HYST) { turns++; dir = 1; ext = p[1]; }
            }
        }
        var ratio = len / (2 * Math.max(0, depth || 0) + J.SLACK);
        return { ratio: ratio, turns: turns, junk: ratio > J.RATIO || turns > J.TURNS };
    }

    // The path with everything smaller than `tol` px taken out of it
    // (Douglas–Peucker): the corners a drawing of the swipe would need.
    function corners(pts, tol) {
        var keep = [0], stack = [[0, pts.length - 1]];
        while (stack.length) {
            var s = stack.pop(), a = pts[s[0]], b = pts[s[1]], far = tol, at = -1;
            var dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
            for (var i = s[0] + 1; i < s[1]; i++) {
                var px = pts[i][0] - a[0], py = pts[i][1] - a[1];
                var u = l2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
                var d = Math.sqrt((px - u * dx) * (px - u * dx) + (py - u * dy) * (py - u * dy));
                if (d > far) { far = d; at = i; }
            }
            if (at < 0) keep.push(s[1]);
            else stack.push([at, s[1]], [s[0], at]);     // the first half comes off first
        }
        return keep.map(function (k) { return pts[k]; });
    }

    /* How much of a loop or a kink the swipe had in it, 0 (none) to 1 (not a
       swing): all its turning past the one turn a swing has, on SWIPE.KINK's
       scale. Line and Path cannot see it — one reads the two ends of the
       swipe up, the other the gesture's width — so a loop drawn on the way
       down cost nothing. Doubling straight back up or down is not turning:
       a pull checked and pulled on again is a second thought, not a loop
       (`swipeMess` counts those). */
    function swipeKink(pts, depth) {
        var K = C.SWIPE.KINK, all = 0, bottom = false;
        if (!pts || pts.length < 3) return 0;
        var c = corners(pts, Math.max(K.WOBBLE_PX, K.WOBBLE * (depth || 0)));
        function upright(x, y) { return Math.abs(x) < 0.35 * Math.abs(y); }
        for (var i = 1; i < c.length - 1; i++) {
            var ax = c[i][0] - c[i - 1][0], ay = c[i][1] - c[i - 1][1];
            var bx = c[i + 1][0] - c[i][0], by = c[i + 1][1] - c[i][1];
            if (ay * by < 0 && upright(ax, ay) && upright(bx, by)) { bottom = true; continue; }
            all += Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
        }
        var extra = all - (bottom ? 0 : Math.PI);
        return Math.max(0, Math.min(1, (extra - K.FREE) / K.SPAN)) * (assist ? K.EASY : 1);
    }

    /* Where the club meets the ball, off where the swing was started: `press`
       against the strike line `y0`, over `full`, a full swing's pull (all in
       px, down the screen). 'clean', 'topped' (started low), 'duff' (started
       high) or 'miss' (far out either way): CONFIG.SWIPE.CONTACT. `at` is
       how far into its zone, 0..1. Easy strike never duffs or misses. */
    function swipeContact(press, y0, full) {
        var K = C.SWIPE.CONTACT, d = full > 0 ? (press - y0) / full : 0, a = Math.abs(d);
        if (a <= K.CLEAN || (assist && d < 0)) return { kind: 'clean', at: 0 };
        if (a > K.MISS && !assist) return { kind: 'miss', at: 1 };
        return { kind: d > 0 ? 'topped' : 'duff', at: Math.min(1, (a - K.CLEAN) / (K.MISS - K.CLEAN)) };
    }

    // A duff or a miss, as the junk swing it is (`swipeJunk`), or null.
    function contactJunk(c) {
        var D = C.SWIPE.CONTACT.DUFF;
        if (!c || (c.kind !== 'duff' && c.kind !== 'miss')) return null;
        return c.kind === 'miss' ? { kind: 'whiff', contact: c, power: 0, yaw: 0 }
            : { kind: 'duff', contact: c, power: D[0] + (D[1] - D[0]) * c.at, yaw: 0 };
    }

    /* What a junk swing does: the one place in the swing that is a dice roll,
       on purpose — a scribble has no line to read, so there is nothing to be
       fair about. A duff goes about straight and barely moves; a shank leaves
       at a right angle-ish, usually to the right, and not far either. Never
       less than the least the physics will launch, or the stroke would not
       count at all. `rand` defaults to Math.random; the tests hand in one. */
    function swipeJunk(rand) {
        var r = rand || Math.random, J = C.SWIPE.JUNK;
        if (r() < J.DUFF) {
            return { kind: 'duff', power: J.DUFF_POWER[0] + (J.DUFF_POWER[1] - J.DUFF_POWER[0]) * r(),
                     yaw: (r() * 2 - 1) * J.DUFF_YAW };
        }
        var side = r() < J.SHANK_RIGHT ? -1 : 1;           // +yaw is left
        return { kind: 'shank', power: J.SHANK_POWER[0] + (J.SHANK_POWER[1] - J.SHANK_POWER[0]) * r(),
                 yaw: side * (J.SHANK_YAW[0] + (J.SHANK_YAW[1] - J.SHANK_YAW[0]) * r()) };
    }

    /* Everything a swipe says, from the gesture's samples. `g` is
         { pts: [[x, y, t]…] the whole gesture, x0, y0 where it started,
           low: { x, y } the bottom of the pull, cross: { x, y, t } the strike,
           through: [[x, y]…] the swipe up only }
       and `opt` is { over, feel, timing, shapes: names the club can bend, or
       null for none }. */
    /* What a miss costs on this swipe, as a multiple of what it would at a
       full swing: more past one (SWIPE.OVER_MULT), more on a putt, more for a
       driver off the deck (DECK.MULT), and never on Easy strike. `rawOver` is
       the meter's own overdraw, not a shape's difficulty — asking for a draw
       is not swinging past 100%. */
    function swipeMult(rawOver, putt, deck, longGame, frac, chip) {
        if (assist) return 1;
        var m = (1 + C.SWIPE.OVER_MULT * Math.max(0, Math.min(1, rawOver || 0))) *
            (putt ? C.SWIPE.PUTT.MULT : 1) *
            (deck ? (C.DECK.MULT || 1) : 1);
        if (putt && longGame) {
            var LP = C.SWIPE.LONG_PUTT;
            var f = frac === undefined ? 0 : Math.max(0, Math.min(1, (frac - LP.FRAC_FROM) / (1 - LP.FRAC_FROM)));
            m *= LP.MULT + LP.LONG_MULT * f;
        } else if (chip && longGame) {
            m *= C.SWIPE.CHIP.MULT;
        }
        return m;
    }

    function swipeRead(g, opt) {
        opt = opt || {};
        var over = Math.max(0, Math.min(1, opt.over || 0));
        var putt = !!opt.putt;
        var longGame = !!opt.longGame;
        var chip = !!opt.chip && !putt;
        var tolMult = opt.tolMult > 0 ? opt.tolMult : 1;
        var mult = swipeMult(opt.rawOver === undefined ? over : opt.rawOver, putt, !!opt.deck, longGame, opt.frac, chip);
        var angle = g.x0 === undefined ? swipeAngle(g.low, g.cross) : swipeAim(g.low, g.cross, g.x0, g.y0);
        var line = swipeOff(angle, over, opt.feel, putt, tolMult, longGame, chip);
        var times = swipeTimes(g.pts, g.y0, g.low.y, g.cross.t, g.press);
        /* A backspin swipe stops short (`g.upTo` of the way back up), so its
           swipe up covered less ground: timed as if it had gone the whole way,
           or every spin shot would read as rushed. */
        var spin = null;
        if (g.upTo !== undefined && g.upTo < 1) {
            times.through *= 0.9 / Math.max(0.2, g.upTo - 0.1);
            spin = { at: g.upTo, ask: Math.max(0, swipeSpin(g.upTo)) };
        }
        var bow = swipeBow(g.through, g.low, g.cross);
        var shape = opt.shapes ? swipeShape(bow, opt.shapes) : null;
        var wide = swipeWide(g.pts, g.low, g.cross, g.through);
        /* Left and right are the shape of the swipe: its angle sets where
           the ball starts (`line`), and the path up against the path down
           curves it (`wideCurve`). A putt has no flight to curve, so its loop
           still costs the line, as it always did. */
        var wFree = !assist && longGame ? (putt ? C.SWIPE.LONG_PUTT.WIDE_FREE : chip ? C.SWIPE.CHIP.WIDE_FREE : undefined) : undefined;
        var loop = putt ? wideOff(wide, bow, !!shape, bow > 0 ? 1 : bow < 0 ? -1 : 0, wFree) : 0;
        var curve = putt ? 0 : wideCurve(wide, bow, !!shape, wFree);
        /* Tempo is the full swing's timing. A putt is a stroke, not a swing,
           and is still asked to come up at the pace it went back (rhythm). */
        var timing = opt.timing || 'off';
        var flightMode = timing === 'tempo' && !putt;
        if (timing === 'tempo' && putt) timing = 'rhythm';
        var lean = putt || shape ? 0 : swipeLean(angle, over, opt.feel, tolMult, longGame, chip);
        /* The lean's own push or pull (LEAN.START). Out of the band the line's
           miss takes over once it is the bigger of the two, so the start never
           steps back as the lean grows. Chips keep the line alone: their band
           is narrow and their misses already count double. */
        var push = lean && !chip ? C.SWIPE.LEAN.START * Math.sqrt(Math.abs(lean) / C.SWIPE.LEAN.CURVE) * (lean > 0 ? 1 : -1) : 0;
        var start = Math.abs(push) > Math.abs(line) ? push : line;
        var straight = loop || curve ? 0 : Math.max(0, 1 - Math.abs(angle) / Math.max(1e-6, swipeTol(over, opt.feel, putt, tolMult, longGame, chip)));
        var rawOver = opt.rawOver === undefined ? over : opt.rawOver;
        var tempoScale = putt && longGame ? C.SWIPE.LONG_PUTT.TEMPO_TOL : 1;
        var tempo = flightMode
            ? swipeTempoFlight(times, { frac: opt.frac, over: rawOver, straight: straight })
            : swipeTempo(times, timing, over, tempoScale);
        /* Timing never moves the ball left or right on its own (TIMING.LINE
           is nought); too quick multiplies what the swipe's shape already did
           (TIMING.AMP), whichever timing is read. */
        var amp = tempo.amp || (1 + Math.max(0, -tempo.amount) * C.SWIPE.TIMING.AMP);
        var off = Math.max(-1, Math.min(1, (start + loop) * amp + tempo.amount * C.SWIPE.TIMING.LINE));
        curve = Math.max(-1.5, Math.min(1.5, (curve + lean) * amp));
        var depth = g.low.y - g.y0 + Math.max(0, g.y0 - (g.press === undefined ? g.y0 : g.press));
        var kink = swipeKink(g.pts, depth);
        if (kink) {
            off = Math.max(-1, Math.min(1, off * (1 + kink * C.SWIPE.KINK.AMP)));
            curve = Math.max(-1.5, Math.min(1.5, curve * (1 + kink * C.SWIPE.KINK.AMP)));
        }
        /* Timing is distance. Too slow loses some (more past a full swing,
           and more on a decelerated chip), too quick catches it thin; on a
           putt (and a rushed chip) a snatch runs long instead. Inside the
           tempo band past 100%, quick and straight earns a little. */
        var cost = assist ? C.ASSIST.COST : 1;
        var loss = flightMode ? tempo.loss : Math.max(0, tempo.amount) * C.SWIPE.TIMING.POWER_LOSS;
        if (chip && longGame && !assist) loss *= C.SWIPE.CHIP.LOSS_MULT;
        var weight = 1 - Math.min(0.7, loss * mult * cost);
        if (putt && !assist) weight += Math.max(0, -tempo.amount) * (longGame ? C.SWIPE.LONG_PUTT.JAB : C.SWIPE.PUTT.JAB);
        else if (chip && longGame && !assist) weight += Math.max(0, -tempo.amount) * C.SWIPE.CHIP.JAB;
        var gain = flightMode && line === 0 && !curve && !kink ? (tempo.gain || 0) : 0;
        weight = (weight + gain) * (1 - kink * C.SWIPE.KINK.LOSS);
        // A pull from above the line is that much longer without being a scribble.
        var mess = swipeMess(g.pts, g.y0, depth);
        var junk = mess.junk || kink >= 1 ? swipeJunk(opt.rand) : putt ? null : contactJunk(opt.contact);
        // Started low, the ball is topped, whatever else was drawn or let go.
        if (!junk && !putt && opt.contact && opt.contact.kind === 'topped') {
            shape = { name: 'topped', off: 0, cook: 0 };
            spin = null;
        }
        /* What the ball does, all told, for the card: the line starts it off
           and bends it a little the same way (`apply`); the path curves it. A
           shape drawn on purpose is not a mistake and is left out of it. */
        var flight = junk || putt ? null : flightOf(off, curve + off * FLIGHT_BEND);
        return {
            angle: angle, line: line, push: push, wide: wide, loop: junk ? 0 : loop, times: times, tempo: tempo, timing: timing,
            putt: putt, longGame: longGame, chip: chip, mult: mult,
            spin: junk ? null : spin, straight: straight, gain: junk ? 0 : gain, loss: loss, amp: amp,
            curve: junk ? 0 : curve, lean: junk ? 0 : lean * amp, flight: flight,
            bow: bow, shape: junk ? null : shape, off: off, weight: weight, over: over, feel: opt.feel, deck: !!opt.deck, tolMult: tolMult,
            mess: mess, kink: kink, junk: junk,
            perfect: !junk && !kink && off === 0 && !curve && tempo.amount === 0 && (!shape || shape.cook === 0)
        };
    }

    // How much a line miss bends the ball the same way, relative to the
    // curve scale (`apply` puts SWING.SPIN of the yaw on as spin) — for the
    // flight's words only.
    var FLIGHT_BEND = 0.35;

    /* The read as a gate, the shape `apply` and `shape` read. Inside a full
       swing the meter's gate never arms and the spray there is nothing —
       right for a shot stopped on the line, wrong for one swiped: a crooked
       swipe has to cost *something* or the straightness is decoration. So
       the envelope has a floor (the feel's FLOOR), and it is still the old
       spray curve, so a thrash costs what it always did. */
    function swiped(over, off, feel) {
        var o = Math.max(0, Math.min(1, over || 0));
        off = Math.max(-1, Math.min(1, off || 0));
        return { over: Math.max(feelOf(feel).FLOOR, o), off: off, done: true,
                 struck: true, perfect: off === 0, swipe: true };
    }

    function swipeGate(read) {
        var g = swiped(read.over, read.off, read.feel);
        g.perfect = read.perfect;
        g.weight = read.weight;
        g.mult = read.mult || 1;
        if (read.junk) { g.junk = read.junk; g.perfect = false; return (g.read = read, g); }
        if (read.shape) { g.shapeName = read.shape.name; g.shapeOff = read.shape.off; }
        g.curve = read.curve || 0;
        g.read = read;
        return g;
    }

    /* Why it went where it went, one short line per thing that was read:
       what it was, what it said, and whether that was good. game.js prints it
       on a small card after the shot, beside a drawing of the swipe.

       The words follow the owner's ask: short, plain, written as a person
       would say it — close to ASD-STE100. One fact per line, simple words,
       no slang ("snatched", "quit on it"), a number only where it helps. */
    /* Each line's bar on the card: how much of that part of the swing was
       clean, 1 down to 0, read off the same −1…+1 the strike itself used. */
    function score(off) { return 1 - Math.min(1, Math.abs(off || 0)); }

    // "2.5×", or just "much" past five — a big number reads as a glitch.
    function times(k) { return k >= 5 ? 'much' : k.toFixed(1) + '×'; }

    function swipeReport(read, power) {
        var out = [];
        if (read.junk && read.junk.contact) {
            var high = read.junk.contact.kind === 'duff';
            out.push({ what: 'Contact', tier: 'bad', score: 0, says: high ? 'Started too high. Hit the ground first.' : 'Missed the ball.' });
            out.push({ what: 'Start', tier: 'bad', score: 0, says: 'Start your swing at the top line.' });
            return out;
        }
        if (read.junk) {
            out.push({ what: 'Swing', says: 'Not a swing. Ball ' +
                (read.junk.kind === 'duff' ? 'duffed.' : 'shanked.'), tier: 'bad', score: 0 });
            out.push({ what: 'Path', says: read.kink ? 'Loops and kinks. One pull, one swipe.' : 'Too long and not straight.', tier: 'bad', score: 0 });
            return out;
        }
        var deg = Math.round(Math.abs(read.angle) * 180 / Math.PI);
        var side = read.angle > 0 ? 'right' : 'left';
        var loop = read.loop || 0;
        if (read.kink) {
            out.push({ what: 'Swing', tier: read.kink < 0.4 ? 'meh' : 'bad', score: score(read.kink),
                says: 'Kink in the swipe. Lost ' + Math.round(read.kink * C.SWIPE.KINK.LOSS * 100) + '%, any miss ×' +
                    (1 + read.kink * C.SWIPE.KINK.AMP).toFixed(1) + '.' });
        }
        if (loop) {
            // The loop is the bigger story: say it, and which way it sent it.
            var both = Math.max(-1, Math.min(1, read.line + loop));
            var way = both > 0 ? 'right' : 'left';
            out.push({ what: 'Line', tier: Math.abs(both) < 0.5 ? 'meh' : 'bad', score: score(both),
                       says: 'Too wide a loop. Ball goes ' + way + '.' });
        } else {
            out.push(read.line === 0
                ? (read.lean ? { what: 'Line', says: (read.push ? 'Leans ' + deg + '° ' + side + '. Slight ' + (read.lean > 0 ? 'push, slight fade.' : 'pull, slight draw.')
                    : 'Starts straight (' + deg + '° ' + side + '), slight ' + (read.lean > 0 ? 'fade' : 'draw') + '.'),
                    tier: Math.abs(read.push) < 0.15 ? 'good' : 'meh', score: score(read.push) }
                    : { what: 'Line', says: deg ? 'Straight (' + deg + '° ' + side + ').' : 'Straight.', tier: 'good', score: 1 })
                : { what: 'Line', says: deg + '° ' + side + '. Ball starts ' + side + '.',
                    tier: Math.abs(read.line) < 0.5 ? 'meh' : 'bad', score: score(read.line) });
        }
        /* The path: which side of the way down the swipe came back up, and
           so which way the ball curved (`wideCurve`). */
        var cv = (read.curve || 0) - (read.lean || 0);
        if (Math.abs(cv) > 1e-9) {
            var upSide = read.wide && read.wide.side > 0 ? 'right' : 'left';
            out.push({ what: 'Path', tier: Math.abs(cv) < 0.5 ? 'meh' : 'bad', score: score(cv),
                says: 'Came up ' + upSide + ' of the way down. Curves ' + (cv > 0 ? 'right' : 'left') + '.' });
        }
        var t = read.tempo, tm = read.times, ms = Math.round(tm.through * 1000) + ' ms';
        var tier = t.amount === 0 ? 'good' : Math.abs(t.amount) < 0.5 ? 'meh' : 'bad';
        if (read.timing === 'tempo' && t.said && t.band) {
            /* Said as the ratio the player made against the band they were
               asked for, so the number to change is on the card: "Up 4.1×
               quicker than down. Aim 1.5–3×." */
            var b = t.band, aim = ' Aim ' + b.lo.toFixed(1) + '–' + b.hi.toFixed(1) + '×.';
            var made = t.ratio >= 5 ? 'Over 5× quicker up.' : t.ratio >= 1 ? t.ratio.toFixed(1) + '× quicker up.'
                : (1 / t.ratio).toFixed(1) + '× slower up.';
            // The two times themselves, so the player can see their own pace.
            made += ' Down ' + tm.back.toFixed(2) + ' s, up ' + tm.through.toFixed(2) + ' s.';
            out.push({ what: 'Tempo', tier: tier, score: score(t.amount), says: made + (t.said === 'clean'
                ? (read.gain > 0.01 ? ' Quick and straight!' : ' Good.')
                : (t.said === 'rushed' ? ' Too quick: any miss ×' + (read.amp || 1).toFixed(1) + '.' : ' Too slow: lost distance.') + aim) });
        } else if (read.timing === 'rhythm' && t.said) {
            var r = t.ratio;
            out.push({ what: 'Tempo', tier: tier, score: score(t.amount), says: t.said === 'clean' ? 'Even.'
                : t.why === 'pace' ? (t.said === 'rushed' ? 'Too fast, ' : 'Too slow, ') + ms + '.'
                : 'Up ' + times(t.said === 'rushed' ? r : 1 / r) + (t.said === 'rushed' ? ' faster' : ' slower') + ' than down.' });
        } else if (read.timing === 'snap' && t.said) {
            out.push({ what: 'Speed', tier: tier, score: score(t.amount), says: (t.said === 'clean' ? 'Good, '
                : t.said === 'rushed' ? 'Too fast, ' : 'Too slow, ') + ms + '.' });
        }
        /* The ball flight in golf's words: where it started and which way it
           curved, when it did something worth a word. The Line and Path rows
           above it say why. */
        var fl = read.flight;
        if (fl && (fl.side || fl.bend)) {
            var sev = Math.max(Math.abs(fl.start), Math.abs(fl.curve));
            out.push({ what: 'Flight', tier: sev < 0.45 ? 'meh' : 'bad', score: score(sev),
                says: fl.name + ': ' + fl.says.charAt(0).toLowerCase() + fl.says.slice(1) });
        }
        if (read.shape && read.shape.name === 'topped') {
            out.push({ what: 'Contact', tier: 'good', score: 1, says: 'Started low: topped. Low flight, long run.' });
        } else if (read.shape) {
            var nm = read.shape.name === 'draw' ? 'Draw' : 'Fade';
            out.push({ what: 'Shape', tier: read.shape.cook === 0 ? 'good' : 'meh', score: score(read.shape.cook),
                says: nm + (read.shape.cook === 0 ? '. Good.' : read.shape.cook > 0 ? '. Too much curve.' : '. Too little curve.') });
        }
        if (read.spin) {
            var S = C.SWIPE.SPIN_AT, a = read.spin.ask;
            out.push({ what: 'Spin', tier: a >= 0.95 ? 'good' : a > 0 ? 'meh' : 'bad', score: a,
                says: a >= 0.95 ? 'Full backspin.'
                    : (a > 0 ? Math.round(a * 100) + '%. ' : 'None. ') +
                      (read.spin.at < S.IDEAL ? 'Let go later.' : 'Let go sooner.') });
        }
        if (power) {
            var pc = Math.round(power.frac * 100);
            var lost = Math.round((1 - (read.weight - (read.gain || 0))) * 100);
            var said = pc + '%.';
            if (lost > 0) said += ' Lost ' + lost + '%' + (read.kink ? ' (kink)' : read.tempo && read.tempo.amount ? ' (tempo)' : '') + '.';
            else if (lost < 0) said += ' ' + (-lost) + '% too hard.';
            if (read.gain > 0.005) said += ' Speed +' + Math.round(read.gain * 100) + '%.';
            if (read.flush) said += ' Pure strike, +' + Math.round(read.flush * 100) + '%.';
            // Past a full swing, on a putt, chip, or driver off the deck: say what it multiplied.
            if (read.mult > 1.05 && !read.perfect && (pc > 100 || read.putt || read.chip || read.deck)) said += ' Miss ×' + Number(read.mult.toFixed(2)) + '.';
            out.push({ what: 'Power', says: said, tier: lost ? 'meh' : pc > 100 ? 'hot' : 'good',
                       score: (function (w) { return w > 1 ? Math.max(0, 2 - w) : Math.max(0, w); })(read.weight - (read.gain || 0)) });
        }
        // Why the bands differed from usual: no bar, it is not a reading.
        if (read.deck) out.push({ what: 'Lie', says: 'Driver off the fairway. Harder, misses +' + Math.round(((C.DECK.MULT || 1) - 1) * 100) + '%.', tier: 'meh', score: null });
        else if (read.tolMult > 1.01) out.push({ what: 'Lie', says: 'Fairway wood off clean turf. Easier straight.', tier: 'good', score: null });
        return out;
    }

    /* ── the arcade arc ────────────────────────────────────────────────────

       The three-press swing every arcade golf game has had since the eighties,
       drawn as a half-dial over the ball. Press once and the needle climbs
       round the dial; press again to set the power where it is; it swings
       back, and the third press — as it comes back to where it started — is
       the strike. Power and accuracy are both timing, and neither is hidden:
       the full swing is the same white line, past it is the same hatched
       overdraw, and the zone you strike in is drawn at the start of the dial.

       `pos` runs 0 at the start to 1 at the end of the dial (the whole meter,
       overdraw included), and on the way back it may run on past 0 into a
       short tail (ARC.TAIL) before the swing is over — that is "late". Leaving
       the needle to go round on its own sets the most power there is, which
       is a thrash, and that is what it costs. */
    function overOfFrac(f) {
        return Math.max(0, Math.min(1, ((f || 0) * (1 + C.OVERDRAW) - 1) / C.OVERDRAW));
    }

    function arcWin(over) {
        var A = C.ARC;
        return (A.WIN_MAX + (A.WIN_MIN - A.WIN_MAX) * ease(over)) * easeWin();
    }

    // `shape` is the shot shape asked for, which makes the zone the shape's.
    function arcStart(shape) {
        return { phase: 'up', pos: 0, power: 0, shape: shape || 'straight',
                 over: 0, win: arcWin(0), done: false, struck: false, off: 0, perfect: false };
    }

    function arcSet(a) {
        a.power = a.pos;
        a.over = shapeOver(a.shape, overOfFrac(a.power));
        a.win = arcWin(a.over);
        a.phase = 'down';
    }

    function arcTick(a, dt) {
        if (a.done) return a;
        if (a.phase === 'up') {
            a.pos += C.ARC.SPEED * dt;
            if (a.pos >= 1) { a.pos = 1; arcSet(a); }
        } else {
            a.pos -= C.ARC.BACK * dt;
            if (a.pos <= -C.ARC.TAIL) { a.pos = -C.ARC.TAIL; arcEnd(a, false, 1); }
        }
        return a;
    }

    function arcPress(a) {
        if (a.done) return a;
        if (a.phase === 'up') { arcSet(a); return a; }
        // Still above the start is early, past it is late: early pulls, as
        // every miss in the game does.
        var e = Math.abs(a.pos);
        var off = e <= a.win ? 0 : Math.min(1, (e - a.win) / C.ARC.SPAN) * (a.pos > 0 ? -1 : 1);
        return arcEnd(a, true, off);
    }

    function arcEnd(a, struck, off) {
        a.done = true;
        a.phase = 'done';
        a.struck = struck;
        a.off = off;
        a.perfect = struck && off === 0;
        return a;
    }

    // The finished arc in the shape `apply` and `shape` read, floored like the
    // swipe so a mistimed strike inside a full swing still costs something.
    function arcGate(a) {
        return { over: Math.max(C.ARC.FLOOR, a.over), off: a.off, done: true,
                 struck: a.struck, perfect: a.perfect, arc: true };
    }

    /* ── the needle ───────────────────────────────────────────────────────

       Pull down to load, as the touch swing does; let go and a needle starts
       sweeping side to side over a fan above the ball, and a tap anywhere is
       the strike. Where the needle is when you tap is where the ball goes:
       left of the middle pulls it left and draws it, right pushes it right
       and fades it. It is the one style where the miss is a *place* on the
       screen rather than a time, so it is the easiest of them to read.

       The sweep is a triangle wave rather than a pendulum: a needle that slows
       at the ends and races through the middle spends the least time exactly
       where you want to tap. It starts at the left edge, so the first pass is
       one you can watch coming. The further the meter was pulled, the quicker
       the sweep and the narrower the middle. */
    function needleStart(over) {
        var N = C.NEEDLE, e = ease(over);
        return { over: Math.max(0, Math.min(1, over || 0)), t: 0, pos: -1,
                 period: N.PERIOD_MAX + (N.PERIOD_MIN - N.PERIOD_MAX) * e,
                 win: (N.WIN_MAX + (N.WIN_MIN - N.WIN_MAX) * e) * easeWin(),
                 done: false, struck: false, off: 0, perfect: false };
    }

    function needleTick(n, dt) {
        if (n.done) return n;
        n.t += dt;
        var u = (n.t / n.period) % 1;
        n.pos = -1 + 2 * (u < 0.5 ? u * 2 : 2 - u * 2);
        return n;
    }

    function needlePress(n) {
        if (n.done) return n;
        var a = Math.abs(n.pos);
        n.off = a <= n.win ? 0 : Math.min(1, (a - n.win) / C.NEEDLE.SPAN) * (n.pos < 0 ? -1 : 1);
        n.done = n.struck = true;
        n.perfect = n.off === 0;
        return n;
    }

    function needleGate(n) {
        return { over: Math.max(C.NEEDLE.FLOOR, n.over), off: n.off, done: true,
                 struck: n.struck, perfect: n.perfect, needle: true };
    }

    /* ── the grade ───────────────────────────────────────────────────────

       One word for how a strike went, whichever style made it, popped up over
       the stage the moment the ball leaves. The toast underneath says which
       way it went; this says how well, in the size a glance takes in.

       The misses get a handful of words each rather than one, because the
       miss is the strike you see most and the same word every time stops
       being read. The worst used to be "Sprayed", which is range talk and
       meant nothing to the people playing; every word for a miss now says
       which side it went (off < 0 is left), and the worst ones say it the way
       a golfer shouts it. Short on purpose — it is drawn in capitals, at
       9vw, on one line, on a phone held upright. */
    var WORDS = {
        offL:  ['Pulled', 'Tugged it', 'Left-ish', 'Drifted left'],
        offR:  ['Pushed', 'Nudged right', 'Right-ish', 'Drifted right'],
        badL:  ['Hooked!', 'Way left', 'Fore left!', 'Snap hook', 'Yikes'],
        badR:  ['Sliced!', 'Way right', 'Fore right!', 'Banana ball', 'Oof'],
        whiff: ['Whiff', 'Air shot', 'Fresh air'],
        duff:  ['Duffed', 'Chunked', 'Fat one', 'Dug in'],
        shank: ['Shanked', 'Shank!', 'Sideways?!'],
        kink:  ['Messy', 'Loose', 'All over it'],
        slow:  ['Short', 'No snap', 'Came up short']
    };

    /* Which of a list, off the strike itself rather than a dice roll: the
       big word and the swing card's word are worked out separately for the
       same shot, and they have to agree. Two shots are never measured the
       same to the last decimal, so it still changes from shot to shot. */
    function wordFor(list, g) {
        var seed = Math.abs(g.off || 0) * 7919.37 + (g.over || 0) * 104.729 + (g.t || 0) * 31.7;
        var u = seed - Math.floor(seed);
        return list[Math.min(list.length - 1, Math.floor(u * list.length))];
    }

    function grade(g) {
        if (!g) return null;
        if (!g.struck) return { word: wordFor(WORDS.whiff, g), tier: 'bad' };
        if (g.junk) return { word: wordFor(g.junk.kind === 'whiff' ? WORDS.whiff : g.junk.kind === 'duff' ? WORDS.duff : WORDS.shank, g), tier: 'bad' };
        if (g.perfect) return { word: 'Perfect', tier: 'perfect' };
        var a = Math.abs(g.off);
        /* Distance given away to the tempo counts too, and when it is the
           bigger fault it is named for what it is — not for a side, since
           timing never moves the ball left or right. */
        var t = g.read && g.read.tempo;
        var lost = g.read ? Math.max(0, 1 - (g.read.weight - (g.read.gain || 0))) * 2.5 : 0;
        var dirSev = Math.max(a, Math.abs(g.curve || 0) * 0.9);
        // A kink is named before a side: it is why the shot went wrong.
        var kink = (g.read && g.read.kink) || 0;
        if (kink > 0.15 && kink * 1.5 > dirSev) return { word: wordFor(WORDS.kink, g), tier: kink < 0.4 ? 'off' : 'bad' };
        if (t && t.amount && lost > dirSev && lost >= 0.3) {
            return { word: wordFor(WORDS.slow, g), tier: lost < 0.7 ? 'off' : 'bad' };
        }
        /* A touch swing with tempo reads as a ball flight: its start and its
           curve are separate, so the word is the flight's own — "Pull
           slice" — once it is more than a little off. */
        var fl = g.read && g.read.flight;
        if (fl && (fl.side || fl.bend)) {
            var sev = Math.max(Math.abs(g.off), Math.abs(g.curve || 0) * 0.9);
            if (sev < 0.15) return { word: 'Great', tier: 'great' };
            if (sev < 0.3) return { word: 'Good', tier: 'good' };
            return { word: fl.name + (sev >= 0.7 ? '!' : ''), tier: sev < 0.7 ? 'off' : 'bad' };
        }
        if (a < 0.2) return { word: 'Great', tier: 'great' };
        if (a < 0.45) return { word: 'Good', tier: 'good' };
        var left = g.off < 0;
        if (a < 0.75) return { word: wordFor(left ? WORDS.offL : WORDS.offR, g), tier: 'off' };
        return { word: wordFor(left ? WORDS.badL : WORDS.badR, g), tier: 'bad' };
    }

    /* ── the club at the ball ──────────────────────────────────────────── */

    /* The club in hand stands behind the ball (bag.js `address`), and the
       touch swing swings it: the thumb going down takes it back, the thumb
       coming up brings it down, and it meets the ball as the thumb crosses
       the line it started on — which is the instant the shot is struck. So
       the picture is the gesture, not an animation played after it.

       Both of these answer in *turns*: nought is the club at address, -1 the
       top of the biggest backswing there is and +1 the fullest finish. How
       many degrees a turn is belongs to whoever draws it (bag.js
       `backMax`, and golfer.js `pose` where there is a golfer).

       `load` is the swing as a fraction of a full one (power / club power)
       and `up` how far back up to the line the thumb has come, 0..1. A
       putter goes back half as far for the same pull: it is a stroke, not
       a swing. */
    var CLUB = { PUTT: 0.5, PUTT_THROUGH: 0.3, TAU: 0.085 };

    function clubPose(load, up, putt) {
        var back = Math.max(0, Math.min(1 + C.OVERDRAW, load || 0)) / (1 + C.OVERDRAW);
        var u = Math.max(0, Math.min(1, up || 0));
        return -(putt ? CLUB.PUTT : 1) * back * (1 - u);
    }

    /* After the ball: from wherever the club was when the shot was struck
       on to a finish the size of the swing, eased so it is quickest through
       the ball. `t` is seconds since the strike. */
    function clubThrough(from, t, frac, putt) {
        var k = 1 - Math.exp(-Math.max(0, t) / CLUB.TAU);
        var f = Math.max(0, Math.min(1, frac || 0));
        var end = putt ? CLUB.PUTT_THROUGH * (0.3 + 0.7 * f) : 0.4 + 0.6 * f;
        return from + (end - from) * k;
    }

    G3.swing = {
        swipeAim: swipeAim,
        swipePlane: swipePlane,
        clubPose: clubPose,
        clubThrough: clubThrough,
        WORDS: WORDS,
        arms: arms,
        markAt: markAt,
        windowFor: windowFor,
        speedFor: speedFor,
        start: start,
        tick: tick,
        press: press,
        apply: apply,
        setAssist: setAssist,
        assisted: assisted,
        spinCap: spinCap,
        spinBite: spinBite,
        swipeSpin: swipeSpin,
        swipeMult: swipeMult,
        swipeKink: swipeKink,
        SHAPES: SHAPES,
        trickLeg: trickLeg,
        trickPath: trickPath,
        bendOf: bendOf,
        armsShape: armsShape,
        shapeOver: shapeOver,
        deckOver: deckOver,
        shape: shape,
        swipeLoad: swipeLoad,
        puttPower: puttPower,
        puttPull: puttPull,
        swipeAngle: swipeAngle,
        swipeTol: swipeTol,
        swipeOff: swipeOff,
        swipeTimes: swipeTimes,
        swipeTempo: swipeTempo,
        swipeTempoFlight: swipeTempoFlight,
        tempoIdeal: tempoIdeal,
        tempoBand: tempoBand,
        curveSpin: curveSpin,
        flightOf: flightOf,
        swipeBow: swipeBow,
        swipeWide: swipeWide,
        swipeShape: swipeShape,
        swipeMess: swipeMess,
        swipeJunk: swipeJunk,
        swipeContact: swipeContact,
        swipeRead: swipeRead,
        swipeGate: swipeGate,
        swipeReport: swipeReport,
        swiped: swiped,
        overOfFrac: overOfFrac,
        arcWin: arcWin,
        arcStart: arcStart,
        arcTick: arcTick,
        arcPress: arcPress,
        arcGate: arcGate,
        needleStart: needleStart,
        needleTick: needleTick,
        needlePress: needlePress,
        needleGate: needleGate,
        grade: grade
    };

})(window.G3);
