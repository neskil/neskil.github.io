/* Tuning constants for Loft Links. Everything the simulation reads lives here,
   so physics.js holds no magic numbers and the tests reason about the same
   values the game runs on. Same arrangement as the 2D game next door.

   Units are world units and seconds. One unit is roughly a metre; the ball is
   deliberately oversized (16cm) because a real 4cm ball is invisible from a
   camera far enough back to show a hole. Nothing here is resolution dependent
   — the renderer scales to the viewport, the simulation never sees a pixel. */
window.G3 = window.G3 || {};

G3.VERSION = '1.643.10';

/* A canvas painted once and used as a texture. A browser may take the graphics
   memory from a tab left in the background, and every canvas is then blank,
   whatever it was made with. three.js uploads the blank one when the memory
   comes back, and grass, flag and bag were black until a reload (the owner's
   phone, 2026-12-22). So:

   - `paper(cv)` is the pen: an ordinary-memory canvas, so that reading it
     back is a copy and not a wait for the graphics chip. Must be the canvas's
     first getContext.
   - `paperTex(cv)` is the texture: each time it is uploaded its pixels are
     copied aside (31 MB on Sveg 1, 32 ms in all on a slow machine).
   - `mendPaper()` puts them back (render.js `afterLoss`). The texture is lent
     the copy first: the browser tells the page about the canvases in its own
     time, and one mended before that is wiped again. */
G3.paper = function (cv) { return cv.getContext('2d', { willReadFrequently: true }); };
(function () {
    var all = [], prune = 256;
    function lost(cv) {
        var g = cv.getContext('2d');
        return !!(g.isContextLost && g.isContextLost());
    }
    function keep(t) {
        var cv = t.image;
        if (!cv || !cv.getContext || !cv.width || !cv.height || lost(cv)) return;
        t.kept = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height);
    }
    function each(fn) {
        all.forEach(function (r) { var t = r.deref(); if (t) fn(t); });
    }
    G3.paperTex = function (cv) {
        var t = new THREE.CanvasTexture(cv);
        if (typeof WeakRef === 'undefined') return t;
        t.onUpdate = keep;
        all.push(new WeakRef(t));
        if (all.length > prune) {
            all = all.filter(function (r) { return r.deref(); });
            prune = Math.max(256, all.length * 2);
        }
        return t;
    };
    G3.mendPaper = function () {
        each(function (t) {
            var cv = t.image;
            if (!t.kept || !cv.getContext) return;
            function back() {
                if (lost(cv)) { cv.addEventListener('contextrestored', back, { once: true }); return; }
                cv.getContext('2d').putImageData(t.kept, 0, 0);
                t.image = cv;
            }
            t.image = t.kept;
            t.needsUpdate = true;
            setTimeout(back, 2000);
        });
    };
    // What has not been drawn yet has not been copied yet. Leaving is the last chance.
    if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('visibilitychange', function () {
            if (document.hidden) each(function (t) { if (!t.kept) keep(t); });
        });
    }
})();

G3.CONFIG = {
    BALL_R: 0.16,
    /* Ball and cup are in the proportion the real game uses — a 108mm cup and
       a 42mm ball, near enough — because that ratio is what decides whether a
       rolling ball drops or rides the far lip, and there is no capture rule
       here to paper over a bad one. */
    HOLE_R: 0.40,
    CUP_DEPTH: 0.42,      // the ball is 0.32 across, so it is well under the rim
    CUP_RESTITUTION: 0.35,// what the rim and the shaft wall give back
    CUP_FRICTION: 0.35,   // ball on turf edge, liner and floor: what carries it round a rim
    CUP_FLOOR: 0.3,       // what the floor of the cup gives back
    CUP_DRAG: 0.2,        // pace lost on that floor, per fall-its-own-radius of time
    CUP_SETTLE: 7,        // …and how many of those a holed ball may rattle for
    LIP_GIVE: 0.3,        // share of a hard knock's upward kick the lip's turf hands back (physics.cupContact)

    /* Positive downward acceleration. Real gravity makes a lofted shot hang
       for ages at this scale; 18 keeps an arc inside a second or so, which is
       what a mini golf chip should feel like. */
    GRAVITY: 18,

    /* Friction per surface, expressed as "the fraction of its speed the ball
       keeps after one second", applied as pow(k, dt). Exponential decay rather
       than a per-frame subtraction, so a 144Hz monitor and a 30fps phone roll
       the ball exactly the same distance — which is also what lets the
       headless tests step at a fixed dt and trust the result. */
    FRICTION: {
        green: 0.30,
        /* Mown, but not shaved. It used to be 0.22, which with ROLL's 1.0 put
           nearly all of a fairway's grip in the half that is proportional to
           speed: a landing drive lost half its pace in under half a second
           and then dawdled, so the long clubs felt as if the turf caught them
           and the last of every run was a crawl. A little more than the green's
           here and more of the constant half (ROLL) is a ball that carries on
           after it lands and then stops. It may not go under the green's: drag
           is what a fast ball feels, and a putt struck from the apron must
           never run further than the same putt on the green. */
        fairway: 0.28,
        wood: 0.55,    // bridges and ramps: slick, you carry your speed
        /* Ice, and the number is chosen off the length of a lane rather than
           off any physics. A putter at full power coasts v/-ln(k): eight and a
           half units on a green, seventeen on a plank, and thirty-two here —
           twice the length of the longest mini golf hole in the file. That is
           the whole design of Icehouse Yard in one constant. Nothing on that
           course is about reaching the flag; everything is about not sailing
           past it, and a surface where a third of a swing is already too much
           is what makes a tap a decision. */
        ice: 0.72,
        /* Glass, Challenge mode's floor: quicker than a green and well short of
           ice, so a putt runs a little further than the eye expects and the
           shape of the ground does more of the work. */
        glass: 0.40,
        /* Rubber matting, Pinball Parlour's and the loading dock's: rolls like
           a green — it is the landing that is different (LANDING.rubber). */
        rubber: 0.30,
        /* Set lava (physics → "lava, and the crust"): glassy, between a
           plank and ice. A crust is a bridge you cross while it lasts, not
           somewhere to stop, and at a green's pace a mallet could not get
           over eight units of it from a tee; this hands the pace on to the
           green beyond, where it is spent. */
        crust: 0.6,
        // Deck plate on the station (The Helix): as quick as a crust, and holds like a green, so a long climb is one stroke and a miss waits where it stopped.
        plate: 0.6,
        /* A bunker slows a rolling ball hard, but no longer eats it: at
           0.004 a putt in the sand went a quarter as far as on the green and the
           owner found it "a little bit too powerful" (v1.248.0). What sand
           does that nothing else does is take the bounce away — LANDING.sand. */
        sand: 0.02,
        rough: 0.135,  // was 0.06, for the same reason as the fairway: ROLL holds it now
        cup: 0.004     // the bottom of the hole: whatever lands here stays
    },
    FRICTION_DEFAULT: 0.30,

    /* Rolling resistance: a constant deceleration, in units per second per
       second, on top of FRICTION's drag. Drag alone is proportional to speed,
       so it is strong off the club and almost nothing at the end, and every
       roll ended in a long, slow crawl — on a hillside that crawl was the ball
       wandering off down the slope. A constant term is what a real lie adds:
       it barely touches a ball arriving fast and finishes off one that is
       nearly done, so a shot lands, bounces, runs out and *stops*.

       Only the grass has any, and each cut differently: a green a touch, so
       putting still reads as the pace you gave it; a fairway noticeably; the
       rough a lot. Wood and ice have none on purpose — they are the slick
       surfaces and a plank that stopped a ball would not be a ramp. Sand's
       drag already stops anything. Landing bounces never see it: it is
       applied to a rolling ball only.

       The fairway's and the rough's were 1.0 and 2.0 under much heavier drag;
       see the note on FRICTION.fairway for why the weight moved here. */
    ROLL: {
        green: 0.25,
        glass: 0.15,
        fairway: 2.4,
        rough: 4.0
    },
    ROLL_DEFAULT: 0,

    /* Static friction, as the steepest gradient each surface will hold a
       stopped ball on. Friction above is drag — proportional to speed, and
       therefore zero at zero speed — which is right for a rolling ball and
       says nothing at all about a stationary one. Without a second number a
       ball can never rest on a slope, however gentle, because gravity always
       wins against nothing; the game used to paper over that with a timer that
       simply froze anything slow for long enough, and a ball would sit halfway
       up a ramp looking like a bug because it was one.

       These are the tangents of an angle of repose, so 0.22 is about twelve
       degrees. That is steep for a green and it was not a free choice: the
       cup on Tidewater's old 'Short Side' sat on a lie of 0.16 (it is on a
       lean of a fortieth since v1.122.0), and a green that will not hold a
       ball beside its own hole is a green nobody can putt on.
       It was 0.18 (and the fairway 0.26, the rough 0.40) until a ball that
       had all but stopped on a hillside kept creeping off it once too often;
       a fifth more grip is what makes a slow ball on a bank stay put.
       Everything coarser holds more, sand holds nearly anything, and a plank
       holds almost nothing — which is what makes a ramp a ramp.

       What this buys, beyond honesty: a hole can now be built out of slopes
       rather than out of walls, because a slope can be somewhere the ball
       *stays*. Whinstone Links is entirely that. It also quietly fixed two
       older holes that had been lying — Step Up's blurb has always promised
       that half measures roll back to you, and until now they stopped on the
       ramp instead. */
    HOLD: {
        green: 0.22,
        fairway: 0.32,
        wood: 0.05,    // slick: a ball left on a ramp goes back down it
        /* Lower than a plank by a factor of four, which is what makes an iced
           slope a one-way street: 0.012 is a gradient of about two thirds of a
           degree, so the only ice a ball stays on is ice somebody drew flat. */
        ice: 0.012,
        glass: 0.14,   // slicker than turf: a slope that holds on a green sheds here
        rubber: 0.22,  // holds like a green
        sand: 0.55,    // whatever lands in a bunker stays where it lands
        rough: 0.46,
        cup: 4         // and the bottom of the hole holds anything at all
    },
    HOLD_DEFAULT: 0.22,
    /* Home Turf grips harder (owner, 2026-12-16: "raise the grip"). Its
       greens keep the fall of the laser scan rather than being levelled,
       so they run slower and hold on that fall. A ball can still roll off a
       green and down its bank. physics.holdOf(kind, hole) reads this. */
    REAL_HOLD: { green: 0.3, fairway: 0.42, rough: 0.55, sand: 0.85 },

    /* Turf sitting a slow ball down: the speed, per surface, under which the
       ground starts to take hold of a ball. Below it the rolling resistance
       climbs from ROLL's to the whole of the surface's HOLD (as a
       deceleration, g·HOLD) at a standstill — physics.runOut has the
       arithmetic, and it stays exact.

       It is the other half of HOLD. A ball does not have one grip for
       standing still and another for rolling slowly: the grass that keeps a
       stopped ball on a bank is the grass that stops a slow one there. With
       the two numbers apart — HOLD.fairway is a deceleration of 5.8, ROLL's
       was 1 — a ball on any slope between about four degrees and the angle
       of repose was too heavy for the rolling half and too quick for the
       standing half, and settled into a walking-pace creep it never came out
       of: a putt that just missed would trickle down a gentle green for ten
       seconds, a ball short of a rising fairway would ease back down the
       whole of it. Now a slow ball on ground that would hold it stops, and
       one on ground that would not goes down it at a proper roll.

       Only what a ball sinks into. Wood, glass and ice are hard, and a plank
       that grabbed a slow ball would not send half measures back down a
       ramp. And only the long game's grass: a mini golf green is felt, and
       its holes are built to the hole lab's ace windows at the pace a putt
       always had — sitting the ball down there closed three of them. A ball
       faster than this never feels it, so a putt's length is its pace as it
       always was, give or take its last few centimetres. */
    SIT: {
        green: 1.0,
        fairway: 1.5,
        rough: 1.5,
        sand: 1.5
    },
    SIT_DEFAULT: 0,

    /* The driver's ceiling, and so the top of the meter. At full power the
       ball would coast v0 / -ln(k) ≈ 23 units on grass. That is
       longer than any mini golf hole here and shorter than most of a links
       one, which is the split the number has to serve now: everything on the
       first five courses is reachable with one swing and most of it with half
       of one, so the skill there is entirely in not overcooking it — the cup
       will not take a ball arriving much above 7. On the long courses the same
       number is a tee shot, and the skill is in what the ground does with it
       afterwards. */
    MAX_POWER: 24,
    MIN_POWER: 0.9,

    /* Past a full swing the meter keeps going. OVERDRAW is how much further,
       as a fraction of the club's own ceiling, and what you get for it is a
       straight trade:

         base power   grows with the meter into the overdraw, exactly as it
                      does below it — a driver wound to 130% leaves at 130% of
                      32, and that is real distance you cannot get any other
                      way.
         control      goes, and it goes fast. Anything at or inside a full
                      swing sprays by nothing at all: the ball leaves on the
                      line the cone is pointing at, every time, which is what
                      makes a full swing the honest shot. Past it both the line
                      and the weight start wandering, on a curve that bends
                      rather than climbing in step with the meter — the first
                      sliver of overdraw is nearly free and the last of it is
                      a shot nobody can aim.

       SPRAY_YAW and SPRAY_POWER are the worst of it, reached at the very end
       of the overdraw: half a cone of about seven degrees either side, and a
       sixth of the weight either way. SPRAY_CURVE is how hard the curve bends
       — it is the k in (e^kt - 1) / (e^k - 1), so 0 would be a straight line
       and this is emphatically not that. */
    OVERDRAW: 0.30,
    SPRAY_YAW: 7 * Math.PI / 180,
    SPRAY_POWER: 0.16,
    SPRAY_CURVE: 3.2,

    /* And what the far end of the overdraw is actually worth, over and above
       the meter's own reading. The meter is linear — 130% of the ceiling is
       130% of the ceiling — and on its own that made the last third of the bar
       a poor deal: you took all of the spray for a tenth more reach.

       OVER_GAIN is a bonus on top, and it is squared in the overdraw rather
       than proportional to it, so it lives almost entirely at the end: half
       way up the overdraw is worth 3% and the top of it 14%. That is the shape
       the risk already had — the spray curve is flat at the bottom and near
       vertical at the top — and now the reward has it too, which is what makes
       the top of the bar a decision instead of a mistake. */
    OVER_GAIN: 0.14,

    /* A flushed full swing (game.js `strike`): a lofted club struck Perfect
       — whichever style judged it — from FLUSH_FROM of a full swing up gets
       FLUSH more pace, eased in to all of it at 100%. Owner's call: a hit at
       100% read as weak. Only a perfect strike earns it, and only past what
       the cone previews, so the courses — tuned on the bot's clean ceiling —
       and the cards keep their numbers; it is the prize for the strike. Pace,
       not distance: about twice it comes off the run. */
    FLUSH: 0.045,
    FLUSH_FROM: 0.85,

    /* Sidespin, the one thing a shot can carry that is not in its velocity.
       Only the swing gate puts it there (see swing.js): a pull draws and a
       push fades, so a mishit keeps being the same mishit all the way to the
       ground rather than just leaving at a slightly wrong angle.

       ACCEL is per unit of spin per unit of ground speed, because a ball that
       is barely moving does not bend — the curve is strongest off the club and
       eases as the shot runs out, which is the shape a real one has. LAND is
       what survives a bounce: most of it does not, and a ball that kept
       curving along the ground would be a putt with a mind of its own. */
    SPIN_ACCEL: 0.55,
    SPIN_LAND: 0.25,

    /* The flight: backspin, as lift (physics.carryFlight). A struck ball is
       pushed square to the way it is going by its lift times its own speed,
       and the spin wears off at AIR_DECAY per second, so the lift is strong
       off the face and nearly gone by the time the ball comes down. Without
       it every shot was a parabola — up at the launch angle, the top exactly
       halfway, down at the launch angle — which is a thrown ball, not a
       struck one. With it a drive starts low, climbs, peaks past halfway and
       drops in steeper than it rose, and the irons hang.

       There is no drag, on purpose. Lift does no work, so the ball lands as
       fast as it left and the turf's run is the run it was tuned for; drag
       took a fifth off every drive's total for a shape that the decaying
       lift gives on its own.

       AIR_LIFT is the lift by loft, in degrees, read between the points
       (physics.liftFor). A more lofted face spins the ball harder, and on a
       real course that is what keeps the top of every full swing at much the
       same height: a tour 7 iron peaks as high as a drive, and a wedge only
       a little under it. The first lift was one figure that stopped at 32°
       and left the pitch and the wedge on the plain arc, which put the
       iron's top at two metres and the pitch's under that against the
       driver's three and a half — a bag of skimmers under one real flight.

       The points are the bag's own lofts, each solved together with its
       club's power (CLUBS) for a top between three and three and a half
       metres and the run the club already had, so no club's finishing spot
       moved. They are solved, not drawn, which is why they fall again past
       the 7 iron: a 45° face already launches the ball at the sky and needs
       less help getting there than a 22° one. A topped shot gets none. */
    /* [38, 1.75] and [52, 0.9046] are pins, not clubs: they are what the
       checker and the sand wedge read between 32/45 and 45/58, so a point added
       between them moves neither. [44, 1.0] is mini golf's Gap Wedge
       (EXTRA_CLUBS) and [45, 0.85] is the Pitch (re-solved in v1.342.0 when
       its length moved up to sit cleanly between the 9 iron and the 52° sand
       wedge). [15, 1.50] is the 3 Wood and [58, 0.72] is the Lob Wedge (also
       v1.342.0). [22] and [32] came down in v1.338.0 when the 7 and 9 irons
       were lengthened: re-solved with their new power for the same top, a
       stride over the drive's. */
    AIR_LIFT: [[12, 1.4], [15, 1.50], [17, 1.89], [22, 1.9], [32, 1.5], [38, 1.75], [44, 1.0], [45, 0.85], [52, 0.9046], [58, 0.72]],
    AIR_DECAY: 3,

    /* The swing gate itself — what a shot past a full swing has to do to keep
       its line. All of the difficulty is these numbers.

       WIN_* is the half-width of the strike zone as a fraction of the whole
       bar, at the start of the overdraw and at the end of it; SPEED_* is how
       fast the marker crosses the bar at the same two points.

       Both are set so that the *time* in the zone stays reactable, which is
       the number a player actually experiences and the one worth tuning
       against: 2·WIN/SPEED seconds. At the end of the overdraw that used to
       come out at 60ms — a tenth of the time it takes to see something and
       move — so a full thrash was not a hard shot, it was a coin toss with
       extra steps. It is 160ms there now, and half a second at the bottom.

       CURVE is the gate's own difficulty ramp, and it is deliberately gentler
       than SPRAY_CURVE. Sharing the spray's 3.2 was tidy and it put nearly all
       of the tightening in the last quarter of the meter, so the gate went
       from comfortable to impossible over a few pixels of wind-up. It still
       ramps — the last quarter costs more room than the first, which is what
       makes winding it further a real decision — it just does it over the
       whole bar rather than falling off a cliff at the end.

       ARM is the sliver of overdraw that stays free. A gate over a shot that
       can barely go wrong is a hoop for its own sake, so it is set where the
       spray starts to be worth anything at all.

       MISS_SPAN is how far past the edge of the zone counts as a total miss,
       so there is a graded middle rather than a cliff. SPIN is how much bend a miss puts on the ball, per radian of the line
       error it already cost. */
    SWING: {
        ARM: 0.12,
        WIN_MAX: 0.150,
        WIN_MIN: 0.080,
        SPEED_MIN: 0.60,
        SPEED_MAX: 1.00,
        CURVE: 1.8,
        MISS_SPAN: 0.26,
        SPIN: 5.5
    },

    /* The touch swing (swing.js `swipe…`), whose settings are on trial —
       the player picks them in the Swing panel (game.js), and DEFAULT is what
       a player who has not is given.

       FEEL is how hard the line is judged. TOL is how far off straight up
       the swipe may lean and still be clean, at a full swing (it narrows by
       TIGHTEN of itself towards the end of the overdraw); SPAN is how much
       further past that is a total miss; FLOOR is the least overdraw a miss
       is costed at, so a crooked swipe inside a full swing still goes
       somewhere. Easy is the swipe as it first shipped.

       TIMING is read in doublings either side of the ideal. 'rhythm' wants
       the swipe up at IDEAL times the pace of the pull down (1: the same);
       'snap' wants the swipe up to take TARGET seconds however long the pull
       was. TOL doublings are clean, SPAN more is the worst. LINE is how much
       of a timing miss goes on the line (rushed pulls, lazy pushes), and
       POWER_LOSS how much distance a fully lazy swing gives away.

       BOW is the shaped swipe, as a fraction of the swipe's length: under MIN
       is a straight swing, IDEAL is a clean shape, TOL either side of it still
       is, and SPAN past that over- or under-cooks it fully. TURN_PX is how far
       the thumb has to come back up before the backswing counts as over, so a
       wobble at the bottom is not a swing.

       The pad stands on the right by default (the owner, v1.215.0: "default
       the finger area for the swing more to the right"): the thumb that
       swings is a right thumb, and over the ball it covered the ball. */
    SWIPE: {
        DEFAULT: { assist: 'off', hand: 'right', club: 'auto', pad: 'right', feel: 'normal', timing: 'tempo', shapes: 'on', where: 'all' },
        FEEL: {
            /* Normal was 3.5° clean over an 11° span with a 0.9 floor, and
               the owner found it had become a bit too hard (v1.204.0); 5°
               over 14° then, and "a bit easier" again in v1.208.0. */
            easy:   { TOL: 10 * Math.PI / 180,  SPAN: 21 * Math.PI / 180, FLOOR: 0.7 },
            normal: { TOL: 6 * Math.PI / 180,   SPAN: 15 * Math.PI / 180, FLOOR: 0.75 },
            hard:   { TOL: 1.8 * Math.PI / 180, SPAN: 7 * Math.PI / 180,  FLOOR: 1 }
        },
        TIGHTEN: 0.65,   // 0.35 until v1.361.2 (the owner: "too easy, especially on long shots"), 0.45 until v1.366.1 ("still a bit too easy … straight with driver at full speed"): at 130% the clean bands are 35% of a full swing's
        TIMING: {
            /* Rhythm also asks for a sensible pace: the swipe up near PACE
               seconds, PACE_TOL doublings either side clean, PACE_SPAN more
               the worst — and weighed at PACE_W, so an even swing that is
               far too quick or too slow costs a little, not a lot. */
            rhythm: { IDEAL: 1, TOL: 0.8, SPAN: 1.8, PACE: 0.25, PACE_TOL: 1.3, PACE_SPAN: 1.6, PACE_W: 0.5 },
            snap:   { TARGET: 0.22, TOL: 0.55, SPAN: 1.4 },
            /* Tempo, the default (the owner, v1.333.0–v1.336.0: "back swing
               then 2 or 3× speed on swing is good"; then "speed should not
               affect right and left. It's a multiplier … ok is a range there.
               But it can affect range past 100% swing"; "too high speed and
               you amplify slice/draw … it's a span"). The swipe up should
               be RATIO times quicker than the pull down: RATIO_LOW for a
               little chip, RATIO_FULL at a full swing and RATIO_TOP at the
               end of the overdraw — the harder the shot, the quicker the
               strike. TOL_LO doublings slower and TOL_HI quicker (plus
               STRAIGHT more when the line is dead straight) is the band that
               is simply fine. Past its slow edge, SPAN_LO more loses SLOW_LOSS
               of the distance; past its quick edge, SPAN_HI more multiplies
               the swipe's own miss — its lean and its loop — by 1 + AMP
               (below). Never a direction of its own. Past a full swing
               the band pays: up to GAIN more distance at its quick edge,
               eased in over the first GAIN_OVER of the overdraw. BACK_MIN is
               the least a pull is timed at (a flick down is not a slow
               backswing to be quicker than) and FAST_OK a swipe up too quick
               to have hung back on. BACK_MAX is the most a pull is timed at
               (the owner, v1.393.5: "isn't the ×5 quicker upwards a bit off
               if you do a really slow down swing?"): a slow, deliberate
               takeaway is fine, so a 1.5 s pull and a 0.2 s swipe up is a
               good swing, not "over 5× quicker" — at 0.55 s, a full swing's
               swipe up is clean at about 0.18–0.37 s whatever the pull. */
            tempo:  { RATIO_LOW: 1.3, RATIO_FULL: 2.2, RATIO_TOP: 2.8, TOL_LO: 0.55, TOL_HI: 0.45, STRAIGHT: 0.3,
                      SPAN_HI: 1.0, SPAN_LO: 1.2, SLOW_LOSS: 0.3,
                      GAIN: 0.08, GAIN_OVER: 0.6, BACK_MIN: 0.15, BACK_MAX: 0.55, FAST_OK: 0.1 },
            /* How much of a timing miss goes on the line by itself: none (the
               owner, v1.336.0 — left and right are the swipe's shape). AMP is
               how much a fully rushed swing multiplies that shape's miss on
               top (1 + AMP times the lean and the loop), under every timing;
               a rushed putt also runs long (PUTT.JAB). */
            LINE: 0,
            AMP: 1.0,
            POWER_LOSS: 0.3
        },
        /* MIN was 0.09, IDEAL 0.18: a right thumb's own arc up a full pull
           bows 0.10–0.17 without trying, so a swipe meant straight was read
           as a clean fade — graded Perfect, and the ball started left and
           sliced. A shape now has to be drawn on purpose. (Measured on
           branch ccr-c36dd4d6, which never reached master.) */
        BOW: { MIN: 0.15, IDEAL: 0.22, TOL: 0.06, SPAN: 0.14 },
        /* How wide the whole swing was (swing.js `swipeWide`): the pull and
           the swipe up together, measured across the line of the swipe, as a
           fraction of its length. A thumb that goes down one side and comes
           up the other — a loop — read as straight before, because only the
           two ends of the swipe up were looked at. FREE is let go: a thumb's
           own arc, retraced, is about 0.17, plus room for a shake on the way
           down. On a full swing the loop is the path, and it curves the ball
           (v1.336.0, the owner: "right and left is the shape of the back
           swing and up swing"): up to CURVE of a full slice or hook over SPAN,
           and which way is which side of the pull the swipe came back up on
           (swing.js `wideCurve`). On a putt, which cannot curve, it charges
           the line instead, up to MAX of a full miss, the way the last
           quarter of the swipe up was heading. A shape drawn on purpose is
           not charged twice: its bow comes off the width first. */
        WIDE: { FREE: 0.28, SPAN: 0.35, MAX: 0.35, TAIL: 0.25, CURVE: 0.85 },
        /* A lean inside the clean band (swing.js `swipeLean`): the ball still
           starts on the line, but a swipe more than DEAD of the band off
           straight up bends it that way, out to CURVE (a gentle draw or fade)
           at the band's edge and beyond. The band narrows past 100%
           (TIGHTEN), so at 130% only a near-dead-straight swipe flies dead
           straight. v1.366.3, the owner on a 4°-left swipe at 101% that read
           Perfect: "shouldn't this be a slight slice?" — a perfect strike is
           the straight one, and only it earns OVER_GAIN and the tempo bonus. */
        /* …and START is how much of a miss the lean puts on the ball's start,
           at the band's edge: a small push or pull (the owner, on 3° right at
           104% that said "Starts straight" and Great: "Shouldn't this shot be
           a bit pushed?"). It comes on quickly past DEAD, so a lean you can
           see in the drawing is one you can see in the shot. */
        LEAN: { DEAD: 0.35, CURVE: 0.25, START: 0.3 },
        /* A scribble rather than a swing (swing.js `swipeMess`, `swipeJunk`):
           a path more than RATIO times as long as a clean pull-and-swipe of
           the same depth (plus SLACK px), or more than TURNS changes between
           down and up (a swing is one; HYST px is how far back counts as a
           change, STEP px the least move counted at all). It comes off as a
           duff DUFF of the time — DUFF_POWER of the shot, DUFF_YAW either
           side — and otherwise a shank: SHANK_POWER of it, SHANK_YAW off the
           line, to the right SHANK_RIGHT of the time. */
        JUNK: {
            RATIO: 1.8, SLACK: 50, TURNS: 5, HYST: 18, STEP: 6,
            DUFF: 0.5, DUFF_POWER: [0.12, 0.25], DUFF_YAW: 6 * Math.PI / 180,
            SHANK_POWER: [0.15, 0.3], SHANK_YAW: [35 * Math.PI / 180, 65 * Math.PI / 180], SHANK_RIGHT: 0.75
        },
        /* A loop or a kink in an otherwise swing-sized swipe (swing.js
           `swipeKink`; the owner, on one that looped, doubled back and still
           read "Fade", line green, 99%: "How is that not a bad shot?"). The
           path is first straightened to within WOBBLE of its depth (WOBBLE_PX
           at least), so a thumb's shake is not in it, then every turn is
           added up. Up to FREE more than the one turn a swing has costs
           nothing: a round pull or a bowed shape stays under it. Over SPAN
           past that it takes up to LOSS of the shot and multiplies any miss
           by up to 1 + AMP, and at the end of SPAN it was no swing at all
           (`swipeJunk`). EASY is the share of it Easy strike counts. */
        KINK: { WOBBLE: 0.08, WOBBLE_PX: 14, FREE: 150 * Math.PI / 180, SPAN: 170 * Math.PI / 180,
                LOSS: 0.45, AMP: 0.8, EASY: 0.5 },
        TURN_PX: 14,
        /* Where the swing starts, against the strike line, as a share of a
           full swing's pull (swing.js `swipeContact`; the owner: "if you
           start your swing line 25% below the target start area, then you
           would top your ball and do a lower arch … if you start at 50%
           you'd miss the ball completely. And if you start 25% [above] you
           duff and throw mud in the air"). Within CLEAN either side is an
           ordinary strike; out to MISS it is topped (below) or duffed
           (above); past that it misses. REACH is how far over the line a
           press can still turn into a swing. DUFF is the share of the shot
           a duff keeps, at the near edge of its zone and at the far one. */
        CONTACT: { CLEAN: 0.15, MISS: 0.38, REACH: 0.62, DUFF: [0.5, 0.25] },
        /* The golfer's swing plane, off the slant of the pull (swing.js
           `swipePlane`): straight up to DEAD, all the way flat or steep at
           FULL; a pull is taken as at least MIN_PX long. */
        PLANE: { DEAD: 4 * Math.PI / 180, FULL: 22 * Math.PI / 180, MIN_PX: 60 },
        /* Past a full swing a bad swipe costs more than its share: every
           consequence — the push or pull, the bend, the weight — is
           multiplied by 1 + OVER_MULT × the overdraw, so the top of the bar
           costs 1.8× what the same swipe costs at 100%. It was 2.5×, which
           the owner found a lot for a swing a quarter past full; 1.6× until
           v1.361.2, when the long shots felt too easy again. The tempo's
           clean band narrows there by TIGHTEN, like the line's. */
        OVER_MULT: 0.8,
        /* Putting (a club with no loft). TOL is the line's clean band as a
           share of the feel's, MULT what a miss costs over a full swing's, and
           JAB how much long a fully rushed stroke runs — on a putt a snatch
           goes long, where everywhere else a miss only ever comes up short. */
        PUTT: { TOL: 0.55, MULT: 1.4, JAB: 0.22 },
        /* Putting on a long-game hole (real greens, G3.longHole): tighter line
           and rhythm windows than mini golf, and misses grow noticeably clearer
           on long lag putts (scaling from FRAC_FROM up to 100% power). Clean
           strokes still roll dead true; pulled/pushed or jabbed/lazy putts
           clearly miss, like real golf. */
        LONG_PUTT: { TOL: 0.66, TEMPO_TOL: 0.62, WIDE_FREE: 0.15, MULT: 1.3, LONG_MULT: 1.3, FRAC_FROM: 0.2, JAB: 0.46 },
        /* Chips on a long-game hole (wedges >= LOFT_DEG or partial lofted
           swings under FRAC_MAX): tighter line and path bands than a full
           swing (so a 5° pull or loop is a real miss, not "Perfect"), and
           mishits are much clearer in line, curve and pace. v1.392.5 (the
           owner: "the chipping is too easy to get straight", "putting is soo
           easy for long game"): both bands narrowed again and a long lag
           putt's miss now grows to more than double a short one's. */
        CHIP: { LOFT_DEG: 40, FRAC_MAX: 0.75, TOL: 0.44, WIDE_FREE: 0.13, MULT: 2.0, LOSS_MULT: 1.6, JAB: 0.2 },
        /* Backspin by touch (swing.js `swipeSpin`): swipe up, and let go
           before you reach the start. Where you let go, as a share of the way
           back up, is the spin: all of it within FLAT of IDEAL, none by SPAN
           past that either side. Under MIN is no shot at all — a thumb that
           slipped, not a swing. A club with no loft has no spin to give, so
           letting go early with a putter is still no shot. */
        SPIN_AT: { MIN: 0.45, IDEAL: 0.75, FLAT: 0.05, SPAN: 0.25 },
        /* The curve a loop puts on the ball (swing.js `wideCurve`,
           `curveSpin`): a full slice or hook turns the ball TURN across its
           flight — more than a fade asked for on purpose, and with no start
           line set to bring it back — capped at SPIN_MAX of sidespin. */
        CURVE: { TURN: 22 * Math.PI / 180, SPIN_MAX: 2.6 }
    },

    /* What backspin a strike can put on the ball, whichever way it is asked
       for (the backspin shape, or the touch swing's snap). A wedge spins a
       ball far harder than a long iron, and a full swing far harder than a
       half one: the bite asked for is BITE × the loft's share (LOFT, read
       between the points, degrees) × the meter's fraction (to 130%). MAX is
       the ceiling, and it is over 1 — a wedge flushed past a full swing
       lands and checks back a little. The top point is the wedge's loft, and
       it moved with the wedge (58° to 52°, v1.124.0): past the last point the
       share holds, so the wedge keeps all the spin it had. */
    SPIN: {
        LOFT: [[0, 0], [12, 0.3], [22, 0.7], [32, 1], [45, 1.15], [52, 1.3], [58, 1.4]],
        BITE: 0.62,
        MAX: 1.12
    },

    /* Easy strike (the Swing panel's toggle, swing.js `setAssist`): every
       style's strike made forgiving. WIN widens the gate's, the arc's and the
       needle's clean zones, SPEED slows the meter's marker, TOL widens the
       swipe's lean, TEMPO adds doublings to its clean tempo band, and COST is
       what share of a miss's push, pull and weight still lands. Off, the
       overdraw and putting multipliers above apply; on, they do not. */
    ASSIST: { WIN: 1.6, SPEED: 0.75, TOL: 2, TEMPO: 0.6, COST: 0.5 },

    /* The arcade arc (swing.js `arc…`), in fractions of the dial per second.
       SPEED is the climb, BACK the swing back — a touch slower, because the
       strike is the press that has to be exact. WIN_* is the half-width of the
       strike zone at a full swing and at the end of the overdraw, set like the
       gate's so the time inside it never drops under about a sixth of a
       second; SPAN is how far past it is a total miss, and TAIL how far the
       needle runs on past the start before the swing is over. FLOOR is the
       swipe's: the least overdraw a miss is costed at. */
    ARC: {
        SPEED: 0.80,
        BACK: 0.70,
        WIN_MAX: 0.080,
        WIN_MIN: 0.056,
        SPAN: 0.16,
        TAIL: 0.20,
        FLOOR: 0.75
    },

    /* The needle (swing.js `needle…`). PERIOD_* is one full sweep there and
       back, in seconds, at a full swing and at the end of the overdraw; WIN_*
       the half-width of the clean middle as a fraction of the half-fan; SPAN
       how far past it is a total miss. The sweep crosses 4/PERIOD of the fan
       a second, so the time in the middle is WIN·PERIOD/2 — 234ms at the
       easy end, 150ms at the hard one. */
    NEEDLE: {
        PERIOD_MAX: 2.6,
        PERIOD_MIN: 2.0,
        WIN_MAX: 0.18,
        WIN_MIN: 0.15,
        SPAN: 0.6,
        FLOOR: 0.75
    },

    /* Shot shaping (swing.js `shape`). TURN is how far a draw or a fade turns
       across its whole flight — the ball starts out half of it to one side of
       the aim and lands back on the line — and SPIN_MAX caps the sidespin, so
       a half-swing is never asked for a corkscrew. FADE_BITE is the backspin a
       fade lands with on top of the club's own; BACKSPIN is what the backspin
       shot adds. A topped shot launches at TOPPED_LOFT of the club's loft and
       TOPPED_POWER of its power, with TOPPED_LIFT of its lift in the long
       game's air (TOPPED_REAL: the share of the launch on a real course).

       GATE is how hard the strike is for a shape asked for inside a full swing,
       on the same 0..1 scale as the overdraw. The misses: MISS_TURN is how much
       of the bend a full-late strike loses (and a full-early one adds),
       MISS_POWER the weight a miss costs the spin shots. */
    /* The driver anywhere but the tee (swing.js `deckOver`, `swipeMult`,
       game.js `offDeck`): no peg under it and the flattest face in the bag,
       so it is swung as if OVER of the way into the overdraw — the touch
       swing's line and tempo bands about a fifth narrower — and misses carry
       a MULT penalty (+15% by default, v1.342.0). */
    DECK: { OVER: 0.7, MULT: 1.15 },

    SHAPE: {
        TURN: 20 * Math.PI / 180,
        SPIN_MAX: 2.4,
        FADE_BITE: 0.25,
        BACKSPIN: 0.55,
        // 0.35, 0.88 and no lift until the owner asked for "a lower arch" that "makes a pitch fly longer": it skidded.
        TOPPED_LOFT: 0.5,
        TOPPED_POWER: 1.08,
        TOPPED_REAL: 0.75,       // the share of a real course's launch, which is already about half a wedge's loft
        TOPPED_LIFT: 0.6,        // of the club's own lift, in the long game's air
        GATE: 0.45,
        MISS_TURN: 1.1,
        MISS_POWER: 0.15
    },

    /* The ceiling on launch angle. It used to be 45°, which is the angle
       that carries furthest on flat ground and so reads like the right
       number — but it is a *clamp*, and the bag's highest club sat one
       degree under it. Anything genuinely lofted was quietly flattened
       back to a wedge. A lob wedge is 58° in the real bag and it was 58°
       here, so the ceiling had to be above it; the wedge is 52° now (see
       the club) and the ceiling stayed where it was. */
    MAX_LOFT: 62 * Math.PI / 180,

    /* The bag. A club is a loft and a ceiling on power, and that is the whole
       of it — the simulation never hears the word "club", it is handed a launch
       angle and a speed like before. Picking one is picking a trade: the driver
       has the reach, the wedge has the height to clear what the driver would
       bounce off, and the putter's ceiling is low enough that full power is
       still a tap.

       Order matters: it is the order they appear in the bag, driver first and
       putter last. The number keys go by each club's own `key`, not its place.

       `sand` is what the club keeps out of a bunker: its ceiling there, as a
       fraction of its own. An iron cannot be swung at full length out of
       sand — the meter still runs and the swing is still yours, it is just
       that nothing past that fraction of the club's power reaches the ball,
       so a half swing out of a bunker is the half swing it always was. No
       iron keeps less than 90% (the owner, v1.335.1: at 80% the 5 iron could
       not get out of the sand and on in a par 5's two) — 90, 92 and 95 down
       the bag, so the ladder holds from sand. What the sand takes most is the
       spin (LIE_SPIN). The
       driver's is 0: it is not in the bag at all while the ball is in a
       bunker (game.js syncLie). The two wedges and the putter have no `sand`
       — those are the clubs built to come out of one, and they lose nothing
       (physics.fromLie). */
    CLUBS: [
        /* The long game's clubs fly on their own numbers. At 10° the driver
           peaked under a unit off the ground — two and a half balls — and
           was down in six tenths of a second, which is a skim, not a drive.
           21° and 28 puts the top of the flight near three units and keeps it
           up for over a second: three times the height, half as much again in
           carry, and a quarter more in all, because a ball coming down
           steeper runs out less. The putter, the mallet and both wedges are
           shared with mini golf and are untouched.

           Then the flight got its lift (AIR_LIFT), and the driver went back
           down to 12°: a lifted ball does its own climbing, so it comes off
           the face low, rises and hangs, where at 21° it had been a lob. 24
           of pace at 12° runs out exactly as far as 28 at 21° did and carries
           two units more of it, because more of the distance is in the air. */
        {
            id: 'driver', name: 'Driver', short: 'DR', key: '2',
            loft: 12 * Math.PI / 180, power: 24, carry: 31.4, total: 41.4, sand: 0,
            shapes: ['draw', 'fade', 'topped'],
            blurb: 'The reach club. Up and away, and it still runs.'
        },
        /* The fairway wood (v1.342.0): fills the ~79 m gap between the Driver
           (228 m) and the 5 Iron (149 m). Sits at ~202 m with a flight
           that tops out just under the driver's (~23.5 m vs ~24 m; it
           was ~14 m and 186 m until the owner found it too low and short —
           AIR.CLUBS) and wider
           straight-line forgiveness off clean fairway turf (`fairwayTol`), so
           off the fairway it is easier to keep straight than a 5 iron while
           the 5 iron lands steeper and plays stronger from bunkers. */
        {
            id: 'wood3', name: '3 Wood', short: '3W', key: '3',
            loft: 15 * Math.PI / 180, power: 21.1, carry: 26.2, total: 34.4, sand: 0.80,
            fairwayTol: 1.25,
            shapes: ['draw', 'fade', 'topped'],
            blurb: 'The fairway wood. Easier straight off the fairway, and it still runs.'
        },
        /* The one club that is neither reach nor loft but a real amount of
           both, and the reason it exists is carry. A chipper flies eight
           units at the very most; an iron flies twelve and still runs when it
           lands, which is
           what a green with water in front of it needs and what nothing else
           in the bag could do. It is also the club for a long second shot:
           under half a driver, and it stops. At 30° it flew twelve and climbed
           nearly two, so it got over a tree as well as a pond; at 22° with the
           flight's lift it flies thirteen and climbs two, and finishes where
           it did. With the lift every loft gets now (AIR_LIFT) it climbs three
           and a quarter — as high as a drive, the way a real 7 iron does —
           and comes down at 47° rather than 33°, still finishing at eighteen.
           Since v1.338.0 it is longer — 16.6 of power, twenty-three all
           told, 127 m in the long game — so the bag steps down
           149 / 127 / 105 m like a real set, and a part swing fills in
           below it (see AIR). */
        /* The irons either side of the 7 are the gaps the long game's own
           holes leave. A par 5 is seventy to ninety metres, so the second
           shot after a drive is twenty-five to forty-five — now answered by
           the 3 Wood (~202 m) and 5 Iron (~149 m), with the 5 Iron landing
           steeper than the 3 Wood. */
        {
            id: 'iron5', name: '5 Iron', short: '5i', key: '4',
            loft: 17 * Math.PI / 180, power: 17.9, carry: 20.7, total: 27.0, sand: 0.90,
            shapes: ['draw', 'fade', 'backspin', 'topped'],
            blurb: 'The long iron. Lands steeper than the 3 Wood, holds the green.'
        },
        {
            id: 'iron', name: '7 Iron', short: '7i', key: '5',
            loft: 22 * Math.PI / 180, power: 16.6, carry: 18, total: 23.2, sand: 0.92,
            shapes: ['draw', 'fade', 'backspin', 'topped'],
            blurb: 'The long approach. Carries what the driver runs into.'
        },
        {
            id: 'iron9', name: '9 Iron', short: '9i', key: '6',
            loft: 32 * Math.PI / 180, power: 15.4, carry: 14.8, total: 19.1, sand: 0.95,
            shapes: ['draw', 'fade', 'backspin', 'topped'],
            blurb: 'The short iron. High at the flag, and it still releases a little.'
        },
        /* The wedges (rebalanced v1.342.0). The 45° Pitch used to sit at 12.3
           of power (45 m carry / 57 m total), shorter than the 52° wedge
           below it (49 m / 62 m) and leaving a 47 m cliff under the 9 iron
           (104 m). Lengthening the Pitch to 14.3 (~67 m carry / ~83 m total),
           naming the 52° club Sand Wedge (~49 m / ~62 m — unchanged in physics
           so every mini-golf hole that carries it is untouched), and adding a
           58° Lob Wedge (~34 m / ~43 m) puts the whole short game on an even
           ~20 m ladder: 104 / 83 / 62 / 43 m. */
        {
            id: 'pitch', name: 'Pitch', short: 'PW', key: '7',
            loft: 45 * Math.PI / 180, power: 14.3, carry: 11.5, total: 14.9,
            shapes: ['backspin', 'topped'],
            blurb: 'Up steep and down steeper. Stops near where it lands.'
        },
        /* The 52° wedge: unchanged physics (shared with MINI_LOFT_BAG), now
           named Sand Wedge (SW) between the 45° Pitch and the 58° Lob Wedge. */
        {
            id: 'wedge', name: 'Sand Wedge', short: 'SW', key: '8',
            loft: 52 * Math.PI / 180, power: 13.3, carry: 8.8, total: 11.2,
            shapes: ['backspin'],
            blurb: 'Built for sand and short approaches. High flight, soft landing.'
        },
        {
            id: 'lob', name: 'Lob Wedge', short: 'LW', key: '9',
            loft: 58 * Math.PI / 180, power: 11.8, carry: 6.2, total: 7.9,
            shapes: ['backspin'],
            blurb: 'The lob. Straight up over water, sand and trees, and stops dead.'
        },
        /* The putter comes last, as it does in the range's bag: a long hole
           starts with the driver, so that is the first card in the row (the
           owner, v1.413.4). It keeps key 1. */
        {
            id: 'putter', name: 'Putter', short: 'PT', key: '1',
            loft: 0, power: 10.5, carry: 0, total: 8.0,
            blurb: 'Rolls flat and true. Nothing else stops where you tell it.'
        }
    ],

    /* Clubs that are not in the default bag, and are handed out a hole at a
       time (courses `bag`, G3.bagFor).

       The mallet exists because of the holes that take the loft away. A lane
       you may only putt down is a good hole and a putter is the wrong club for
       it: 10.5 of power runs about nine units, which is most of a mini golf
       lane and nowhere near a hole in one, so a putting hole played with the
       putter is two safe taps and no decision in either of them. Twenty
       runs the length of one, which turns the same hole into a single
       committed shot that is either in or fifteen units past — and that is the
       hole. It is not in the default bag because a flat club with that much
       reach would quietly become the answer to half the course.

       It was seventeen (13.3 on a green) until v1.126.0, when the owner found
       it short in the hand: a mallet is the club you reach for when a putter
       will not get there, and it should not need the whole swing to do it. */
    EXTRA_CLUBS: [
        {
            id: 'mallet', name: 'Mallet', short: 'ML', key: '2',
            loft: 0, power: 20, carry: 0, total: 15.8,
            blurb: 'A putter with a hammer behind it. Rolls flat, and rolls a long way.'
        },
        /* The first club in the bag that is not a loft and a ceiling.

           `bite` is backspin: the fraction of the ball's ground speed the
           first landing takes away, spent once and gone. It exists because
           there was no way to write two clubs that differed in what happens
           *after* the ball lands — a bag of loft and power can say how far and
           how high and has nothing at all to say about whether the thing stops
           — and because Icehouse Yard is a course where that is the only
           question. Nothing rolls to a stop on ice. A green you cannot run a
           ball up to has to be flown at, and a ball flown at it has to be
           made to stay.

           So: an iron's carry, three quarters of its run gone on the first
           bounce, and it is not in the default bag. A club that lands and
           stops would be the answer to half the older courses, most of which
           are built on the assumption that arriving and staying are two
           different problems. */
        /* Mini golf's lofted club (MINI_LOFT_BAG, and every hole that names
           'chipper' in its bag). It was the Pitch in both games until the
           owner found it "a bit weak" in mini golf (v1.240.0): the weaker of
           the two wedges, 10.5 to the 52° wedge's 11.2, backwards for the
           lower loft. 13.2 all told, between the 9 iron's 14.1 and the
           wedge's 11.2, with less lift than the Pitch (AIR_LIFT 1.0 at its
           44°) so the extra pace goes out rather than up. The long game keeps
           the Pitch (CLUBS); the id is still 'chipper' because forty holes
           name it. */
        {
            id: 'chipper', name: 'Gap Wedge', short: 'GW', key: '6',
            loft: 44 * Math.PI / 180, power: 13.4, carry: 10.2, total: 13.2,
            shapes: ['backspin', 'topped'],
            blurb: 'The strong wedge. Carries the trouble and still checks up.'
        },
        {
            id: 'checker', name: 'Checker', short: 'CK', key: '0',
            loft: 38 * Math.PI / 180, power: 13.1, bite: 0.78, carry: 10.0, total: 10.4,
            blurb: 'Lands and stops. The one club that gives up its run on purpose.'
        }
    ],
    /* The backspin a lie leaves a strike, as a fraction (physics.lieSpin).
       Out of a bunker there is sand between the face and the ball, so a
       wedge that checks up off the fairway comes out of the sand with under
       a third of the bite and runs on — 0.3 since v1.335.1, when the irons'
       power cap came off most of the way and the spin took up the cost. The
       rough (and a beach) lets 0.6 through: grass between face and ball, so a
       wedge off the fairway checks and one out of the rough releases. Only
       backspin: the ceiling the sand puts on an iron is each club's own
       `sand`, above, and the rough's is LIE_POWER, below. Both are said on the lie chip
       over the controls (game.js syncLieChip), TrackMan-fashion: power and
       spin as a percentage of the club's full strike. */
    LIE_SPIN: { sand: 0.3, rough: 0.6, beach: 0.6 },
    /* The ceiling a lie off the fairway puts on every lofted club, as a
       fraction of its swing (physics.lieCeiling) — a bunker's is each
       club's own `sand` instead. Rough grabs the hosel a little; an
       island's beach plays as rough rather than as a bunker. Small on
       purpose (the owner, v1.335.1: "slight difference to reward a shot
       into the fairway", the spin above doing most of it). */
    LIE_POWER: { rough: 0.95, beach: 0.95 },
    DEFAULT_CLUB: 'driver',

    /* Mini golf's bag. Classic and adventure mini golf are one game and the
       long game is another, and for most of this game's life they shared the
       long game's bag — so the club the bot reached for first on two dozen
       twelve-unit lanes was a 10° driver with thirty-two units of pace in it,
       and a hole built round a bank shot or a gate was played as a skim at
       the flag. A mini hole gets the putter and the two wedges unless it names
       its own `bag`; a hole that is about distance or a club says so there,
       the way the mallet holes always have.

       The putter, and no loft, because mini golf is played
       along the floor: given a pitch and a wedge, the bot used them to fly
       over the baffle, the beach and the water on hole after hole, which is
       every hole's design skipped rather than played. A hole that is *about*
       loft says `needsLoft` and gets MINI_LOFT_BAG. The groups the rule covers are
       MINI_GROUPS; anything else — the long game, the range, a hole from the
       editor — keeps CLUBS. */
    MINI_BAG: ['putter'],
    MINI_LOFT_BAG: ['putter', 'chipper', 'wedge'],
    /* One putter for all of mini golf (v1.560.0), with the mallet's reach. It
       was two clubs, a putter for the short ones and a mallet for the lane,
       and the owner asked three times what the second was for: "Why do we even
       need both mallet and putter on most mini golf maps?" (The Springboard),
       "Feels so weak" (The Crater), "Mini golf still feels weak. I don't know
       if we need mallet and putter? Perhaps if we make the range a bit more
       exponential in strength?" (The Drop). So it is one, and its pull is a
       curve (swing.js puttPower, game.js curvedPull): half a pull is under a
       third of the swing, for a tap-in, and the last quarter is over half of
       it. G3.bagFor hands it out, and a hole's own `bag` has no mallet. */
    MINI_PUTTER: { power: 20, total: 15.8 },
    MINI_GROUPS: ['mini', 'adventure'],

    RESTITUTION: 0.62,    // horizontal speed kept after a rail bounce
    /* A mirror (a wall of kind 'mirror': courses.form's `mirror`) gives it
       all back. A rail's 0.62 bends every bounce towards the rail, since only
       the speed into it is lost, and the holes built on mirrors (Prism
       Pavilion) are built on the angle out being the angle in: an ellipse
       sending every line from one focus through the other, a dish sending
       every straight line to its focus. */
    MIRROR: 0.9,
    /* A pop bumper (courses.bumper, physics.popBumper) is not a rail: it is
       round, it gives back more than a rail does, and it fires. `give` is the
       share of the speed it was struck at that comes back off it, and `kick`
       is the least it sends the ball away at whatever it was struck at — a
       ball that dribbles up to one is thrown off it at walking pace, which is
       what the coil under a real one is for and the whole of why a pinball
       table is not a lane with posts in it. */
    BUMPER: { give: 0.8, kick: 1.8 },
    /* A slingshot (courses.sling, physics.collideWalls): the same coil behind
       a rubber face instead of round a post. It fires off its face at `kick`
       or `give` of what it was met with, but only past `trip` — under that the
       ball is rolling along it, not hitting it, and a kicker that fired at a
       ball leaning on it would never let it go. */
    SLING: { give: 1.0, kick: 4.5, trip: 0.35 },
    BOUNCE: 0.34,         // vertical speed kept after landing
    LAND_GRIP: 0.86,      // horizontal speed kept on each landing
    LAND_REST: 0.55,      // slower than this after a bounce and it settles

    /* What a landing keeps, per surface: `grip` of the ground speed and
       `bounce` of the fall. Everything not named here lands on LAND_GRIP and
       BOUNCE above, which is every surface mini golf is built from — so this
       is a long-game table, and it is the long game's first number of its own.

       Turf takes far more off a drive's first bounce than a felt green does
       off a putt-length hop. With one figure for both, a full driver off a
       four-unit bluff carried thirty units and then hopped another twelve —
       clean over a seven-unit burn laid across the landing zone — so no hazard
       at the end of a drive could ever be in play. Fairway is the firm one
       and still gives a hop and a run; rough is soft and the ball sits down. */
    LANDING: {
        /* Sand: the ball plugs. Next to no bounce, so whatever comes down in
           a bunker stays down, and some of its run is lost in the splash
           (the owner, v1.248.0: "the rolling shouldn't be that bad, but it
           should reduce bounces to almost zero"). */
        sand:    { grip: 0.65, bounce: 0.04 },
        /* Rubber: the opposite. Most of the fall comes back, so a pitch
           bounces two or three times before it settles — a floor you can
           bounce a ball over a wall off — and it keeps nearly all its run. */
        rubber:  { grip: 0.95, bounce: 0.78 },
        fairway: { grip: 0.70, bounce: 0.24 },
        rough:   { grip: 0.55, bounce: 0.16 }
    },
    /* The long game's own landings, read before LANDING on a long hole
       (physics.landingOf). A mini golf green is felt and keeps the default
       hop; a long green is soft, watered turf that takes a pitch and holds
       it (the owner, v1.392.5: "the greens are too bouncy"). It was the
       default's 0.34 bounce and 0.86 grip, livelier than the fairway in
       front of it, so an approach skipped through the back. 0.12/0.62 at
       first was too dead ("a bit too low bouncy … on the chipping"), so
       halfway back: a chip still hops and releases, a pitch still holds. */
    LANDING_LONG: {
        green:   { grip: 0.70, bounce: 0.20 }
    },
    LANDING_DEFAULT: null,   // filled in below, from LAND_GRIP and BOUNCE
    /* How hard a landing has to be to cost a surface its whole grip. A ball
       that comes down from a real flight pays all of it; a hop pays in
       proportion to how hard it lands, so a grass-height skip on the way out
       of a drive costs a few per cent rather than another thirty. Every full
       swing in the bag lands harder than this, so the first bounce is the
       one LANDING describes; it was the second and third that used to take
       the same again and leave a driver running out at a third of the pace
       it landed with. */
    LAND_FIRM: 2.5,
    STOP_SPEED: 0.24,     // below this on a lie that will hold it, the ball is at rest
    /* Home Turf's: STOP_SPEED is 1.3 m/s at life size, so a putt or a
       chip's run-out stopped dead while still visibly rolling (the owner,
       2026-12-17: "Short shots stop way to quick"). Here it rolls on, under
       the same braking, until it is down to a crawl; lengths barely move
       (+3 cm on a 1.2 m putt). Softening SIT.green as well was tried and
       made the weakest putt roll 2.5 m, so short putts became impossible. */
    REAL_STOP_SPEED: 0.04,

    /* Strokes over par at which a hole is picked up: a shot that ends there
       without the ball in the cup ends the hole, scored at par + PICKUP. */
    PICKUP: 5,

    /* ── ground that does something ─────────────────────────────────────

       Three things a pad may carry besides its height, all of them read by
       physics.js and none of them a special case anywhere else: `push` is a
       travelator, `spring` is a launch pad, and a hole's `warps` are pipes.
       The numbers that bound them live here.

       **A spring loses height every time it fires.** Not for realism — for
       termination. A pad that returns a fixed launch speed is a pad a ball can
       bounce on for ever, and the one shot that finds it is a wedge dropped
       dead on the middle of one with no run left to carry it off. So each
       firing within a shot is worth SPRING_DECAY of the last, and once the
       kick would be under LAND_REST the pad is just a pad and the ball lands
       on it. Four bounces takes a spring to a seventh of its rating, which is
       under the floor for anything worth authoring: the ball settles, the shot
       ends, and the clock is never the thing that stops it.

       **A warp is locked for a moment after it fires**, or the ball arrives at
       the far end, finds itself inside a mouth and goes straight back. The
       lock is generous next to how long a ball spends crossing a mouth at any
       speed worth warping at. WARP_MOUTH is how far above the ground the pipe
       still swallows: a rolling ball goes down it and a lofted one flies over,
       which is what makes a pipe something you have to be on the floor to
       use. */
    SPRING_DECAY: 0.62,
    WARP_LOCK: 0.4,
    WARP_MOUTH: 0.18,

    /* The trip through a pipe (physics.js, "the wormhole", v1.129.0). It
       used to be instant: the ball vanished from the mouth and was rolling
       out of the far end on the same step, which read as a glitch rather
       than a journey. Now it is a ride in three parts, each a fixed length so
       the whole trip costs the player the same wait whatever went in:

         WARP_SWALLOW  the ball spirals into the mouth and sinks out of sight,
                       WARP_TURNS times round on the way, WARP_SINK down;
         WARP_DARK     nothing to see but a hole opening in the sky over the
                       exit — WARP_UP above the ground there, and back along
                       the exit's heading by as much as the ball will roll in
                       half the drop (clamped to WARP_BACK), so the arc comes
                       down moving the way it is about to roll;
         WARP_DROP     the ball falls out of it and lands on the exit.

       A little over a second in all, which is as long as it can be before it
       stops being a show and starts being a wait. None of these numbers
       touches where the ball comes out or how fast: the ride ends on exactly
       the spot, heading and pace the instant pipe gave, so every hole built
       on a pipe plays as it did, a second later. */
    WARP_SWALLOW: 0.42,
    WARP_DARK: 0.2,
    WARP_DROP: 0.55,
    WARP_TURNS: 1.25,
    WARP_SINK: 0.45,
    WARP_UP: 3.0,
    WARP_BACK: [0.4, 2.4],

    /* A loop-the-loop (physics.js, "the loop"). LOOP_MOUTH is how far past the
       foot of the loop a rolling ball is still caught by it — a step's worth,
       so a fast ball cannot skip over the mouth between two substeps — and
       LOOP_LOCK how long a ball that has just come off one, out of the far end
       or back out of the mouth or off the top, is left alone before the
       mouth will take it again. LOOP_LANE is the half-width of the mouth: the
       track is a lane with a kerb either side, and a ball wider of it than
       that has missed the ride. */
    LOOP_MOUTH: 0.4,
    LOOP_LOCK: 0.4,
    LOOP_LANE: 0.42,

    /* Two timers for the two ways a ball stops without the lie deciding it.
       SLOPE_SETTLE is for a ball that is not standing on anything — leaning on
       a rail, or perched on the lip of the cup with the ground missing under
       it — where there is no lie to ask. STUCK is the backstop under that:
       a grounded ball on a slope too steep to hold it should be rolling, so if
       it has crept at under STOP_SPEED for this long it is not on a slope, it
       is jammed against something, and the shot is over. Long enough that a
       ball genuinely rolling downhill never trips it — at that speed it would
       have to cover half a unit to get there. */
    SLOPE_SETTLE: 0.4,
    STUCK: 2.4,

    /* A lip the ball climbs rather than bounces off — kerbs between adjacent
       pads. Anything taller has to be authored as a wall or it stops the ball
       dead. DROP is the matching downward figure: a bigger fall than this and
       the ball leaves the ground instead of following the surface. */
    STEP_UP: 0.14,
    DROP: 0.10,


    SIM_DT: 1 / 120,
    /* How fast a long hole's shot is shown, against the clock. The flight
       and roll are worked out exactly as before — same steps, same landing,
       same distance — and only watched slower: the owner found a drive "a
       bit quick" (v1.301.0), then asked for 90% (v1.392.0). Mini golf got
       its own, also 90%, the same day: its rail bounces were "a bit too
       quick" at full speed. Real courses (Home Turf) ran at 60% (the owner,
       2026-12-16), then 20% slower again, 48%, the same day, and
       on 2026-12-22 "a bit slower for shots and the green", the ball: 42%, and
       REAL_NEAR_PACE of that for a putt or a shot from inside WATCH.FROM
       metres of the flag, about 37%. The Dev menu's "Simulation speed" sliders override all
       three while dev mode is on (game.js → playback). */
    LONG_PLAYBACK: 0.90,
    MINI_PLAYBACK: 0.90,
    REAL_PLAYBACK: 0.42,
    REAL_NEAR_PACE: 0.88,
    /* …and at a life-size cup, slower again, down to this. GRAVITY read at
       LONG_M metres to the unit is ten times the real one, so a ball falls about
       three times too quickly there; this is one second for one second. */
    REAL_CUP_PACE: 0.312,
    SIM_SPEED: { MIN: 0.4, MAX: 1.6, STEP: 0.01 },
    MAX_SUBSTEPS: 32,
    MAX_SHOT_SECONDS: 22,
    /* Seconds into a shot before a whirlpool's push is capped
       (physics.js → wellPull, SWIRL_CAP): every shot that is played on The
       Maelstrom is over by then, and only a ball the current has taken
       round is still moving. */
    SWIRL_WAIT: 6,

    OOB_Y: -6,            // fall past this and the shot is lost
    WATER_PENALTY: 1,
    /* How long a crust's seams glow before it melts (physics.crustPhase):
       the warning a player gets that the floor is about to go. */
    CRUST_WARN: 1.1,
    OOB_PENALTY: 1,

    /* Feel. None of this touches the simulation — it is what the shot looks
       and sounds like while you are winding it up and after you let go. */
    OVERSWING: 0.85,      // past this fraction the meter turns and the arrow reddens
    /* The camera's flinch on a strike, a landing, a splash (`R.cam.kick`),
       in units of pull-back. Off since v1.353.0 (the owner: "avoid some
       unnecessary movements as much as possible … a smooth camera, that is
       always smooth"): a lunge at the ball and back in a third of a second
       was the sharpest move the camera made on a mini hole. The long game's
       presets had already taken it out (LONG_CAM.PUNCH 0). */
    KICK: 0,
    TRAIL: 96,            // ball trail samples (a ring; the longest `life` in trails.js at TRAIL_LOOK.STEP)
    /* The lines behind a moving ball (render.js → drawTrail; what each trail
       draws is trails.js). A sample every STEP seconds at the most; never
       thinner than PX screen pixels; fainter behind a slow ball, from full at
       FULL_SPEED down to SLOW. */
    TRAIL_LOOK: { STEP: 0.0135, PX: 1.3, FULL_SPEED: 5, SLOW: 0.5 },

    /* The launch, as the camera tells it (render.js `launchLag`, v1.185.0).
       A camera that is glued to the ball cannot say how fast it left: the
       ball stays the same size in the middle of the frame and only the world
       behind it moves. So at the strike the seat lets go — the eye stays
       nearly where it was, turns to watch the ball go, and then runs after it
       — and the ball shrinking away from you is the speed. How hard it lets
       go is the launch speed, between FROM (a firm putt does next to nothing)
       and FROM + SPAN (a driver flushed: all of it); a ball going along the
       ground gets ROLL of that. It is held for HOLD seconds and given back
       over RELEASE, which is the catch-up you see. POS and LOOK are the
       per-second easing bases at full lag for the eye and for what it looks
       at; the seat's own is 0.0016, so 0.4 is an eye about a second behind
       and 0.02 a look a quarter of a second behind. */
    LAUNCH_CAM: { FROM: 6, SPAN: 15, ROLL: 0.45, HOLD: 0.35, RELEASE: 1.5, POS: 0.4, LOOK: 0.02, CLEAR: 0.6 },

    /* Motion blur while that chase is on (postfx.js, v1.185.0): the course is
       smeared along the way it moved across the screen in the last frame,
       worked out from the camera's move and the ground under the ball, so the
       grass near the lens streaks and the horizon barely does. SHUTTER is the
       fraction of a 60fps frame the shutter is open for, MAX caps a smear in
       screen heights, and the ball's speed between FROM and FROM + SPAN fades
       it in. The ball itself is kept sharp inside SHARP screen heights. */
    MOTION_BLUR: { SHUTTER: 1.4, MAX: 0.045, FROM: 8, SPAN: 10, SHARP: 0.07 },

    /* The seat behind the ball looks a little over it, which is the right
       answer on ground that is flat and the wrong one on ground that climbs.
       The long game now has holes rising four units in twenty-six, and from
       the tee of one the hillside filled the frame: no horizon, no flag, no
       way to judge a line — a wall of grass, and the player aiming at it.

       So the target lifts by however much the ground has risen `AIM_LOOK`
       ahead down the aim, times AIM_TILT, and no more than AIM_RISE. Measured
       rather than guessed, which is what makes it free on every flat hole in
       the file: on level ground the rise is zero and the seat is exactly what
       it always was. Ground that *falls* away is left alone on purpose — an
       aim looking down into a valley is the shot, and dropping the target
       would put the camera's nose in the turf behind the ball. */
    AIM_LOOK: 16,         // how far down the aim the ground is sampled
    AIM_TILT: 1,          // how much of that rise the target takes
    AIM_RISE: 4.5,        // and the ceiling on it

    /* How far past the ball the follow seat looks on a mini hole: a share of
       the way to the cup, and no further than MOST. It puts the ball in the
       lower third of a phone, with the hole above it. A putt from beside the
       cup looks at the ball, as it always has. */
    MINI_LEAD: { SHARE: 0.4, MOST: 3.4 },

    /* The aiming cone — the shape drawn out in front of the ball. It is a cone
       and not a line because a shot is a direction and a weight and neither is
       promised beyond a full swing: its half-angle is whatever spray the
       physics will actually apply (physics.spray), plus CONE_ANGLE so that an
       honest shot, which sprays by nothing, still reads as a wedge rather than
       a hairline.

       And it stops. CONE_RANGE is how far in front of the ball it is allowed
       to reach; CONE_FADE is the last fraction of that which fades out, so the
       picture ends by going quiet rather than by being chopped off. A preview
       that ran the length of a driver's roll looked like a promise about where
       the ball would stop, and it was never able to keep one. */
    CONE_ANGLE: 2.5 * Math.PI / 180,
    CONE_WIDTH: 0.15,     // half-width at the ball itself, before the angle
    CONE_RANGE: 4.5,      // world units of forward reach, whatever the club
    CONE_FADE: 0.5,       // the tail of it that fades to nothing

    /* On a long hole the preview is a subtle line rather than a band (the
       owner: "for the long game, the back stroke that shows the projected
       ball path is more subtle and a line instead of band. The band makes
       sense for mini golf and if you really pull back the stroke too far").
       Inside a full swing — and the free sliver of overdraw (SWING.ARM) —
       only the centre line is drawn, slimmer and softer than mini golf's.
       Past BAND_FROM of overdraw the spread band fades back in to show the
       miss being risked, up to BAND_ALPHA of the mini-golf cone's opacity. */
    LONG_PATH: {
        RANGE: 1.0,         // max world units on a long hole (~5.5 m at LONG_M = 5.5)
        SECONDS: 0.35,      // short time horizon so putts/chips never reveal their stopping spot
        LINE_ALPHA: 0.56,   // softer than mini golf's 0.92
        LINE_HALF: 0.015,   // slim at the ball (matches LONG_BALL.BALL scale)
        LINE_GROW: 0.0022,  // gentle perspective hold down the flight
        HEAD_ALPHA: 0.68,   // softer landing marker on short chips/putts
        BAND_FROM: 0.12,    // overdraw share where the spread band begins to appear
        BAND_ALPHA: 0.72    // peak band opacity as a share of CONE_ALPHA at full overdraw
    },

    /* The intro flyover (flyover.js): the sweep from over the green back to
       the tee that a new hole opens with. Seconds, and world units.

       The length is off the hole rather than flat — BASE plus PER_UNIT for
       every unit between tee and cup, clamped — because a nine-metre putting
       lane does not need the run that a par five earns. LIFT is the apex as a
       fraction of that same distance, clamped by the two either side of it, so
       a short hole still gets off the ground and a long one does not end up in
       orbit. BOW is how far the middle of the path leans off the tee-to-cup
       line, which is what makes it a fly *over* the hole rather than a dolly
       down the middle of it.

       CLEAR is the one number with a failure behind it: the path is drawn
       between four points and knows nothing about the hill between two of
       them, so the curve is walked LIFT_SAMPLES times, LIFT_PASSES over, and
       any point closer than this to the ground underneath raises the keys it
       sits between. SETTLE is the last fraction of the run where that
       requirement fades out — the arrival is a camera standing on the course,
       and it is the one point in the path that may not be moved. */
    FLY: {
        /* Longer and wider than it was, and both for the same reason: what
           reads as "jumpy" on a phone is angular speed against frame rate.
           Half a second more run and a camera a third further out both cut how
           far the picture moves between two frames, without changing anything
           about the path — which was never the problem. */
        BASE_SECONDS: 4.4,
        PER_UNIT: 0.03,
        MIN_SECONDS: 5.2,
        MAX_SECONDS: 9.0,
        /* The orbit (flyover.js → orbit): ORBIT_R times the hole's reach plus
           ORBIT_ADD out from its middle, clamped; ORBIT_H of that up, from
           ORBIT_RISE of it at the start to ORBIT_FALL at the end, and coming
           in to ORBIT_IN of the radius; round from ORBIT_FROM degrees off the
           line past the cup to ORBIT_TO off it behind the tee, through
           ORBIT_KEYS keys. SWEEP_SHARE of the run's eased clock goes to
           everything a player sees (the orbit, or a world's line) and the
           rest to the leg to the seat, which is wiped rather than flown —
           0.94 puts the cut about four fifths through the run, the camera
           settling at under half its top speed (flyover.js → held). */
        ORBIT_R: 1.05,
        ORBIT_ADD: 5,
        ORBIT_MIN: 12,
        ORBIT_MAX: 110,
        ORBIT_H: 0.62,
        ORBIT_RISE: 1.15,
        ORBIT_FALL: 0.85,
        ORBIT_IN: 0.88,
        ORBIT_FROM: 35,
        ORBIT_TO: 25,
        ORBIT_KEYS: 7,
        SWEEP_SHARE: 0.94,
        LIFT: 0.66,         // apex, as a fraction of the hole's length…
        LIFT_MIN: 9,        // …with a floor and a ceiling in world units
        LIFT_MAX: 32,
        BOW: 0.16,          // how far off the line the middle of it leans
        BOW_MAX: 8,
        PAST_CUP: 0.34,     // how far beyond the cup it opens
        PAST_MIN: 5.5,
        PAST_MAX: 15,
        CLEAR: 3.0,         // never nearer than this to whatever is underneath
        SETTLE: 0.18,       // the tail of the run where that stops applying
        LIFT_SAMPLES: 36,
        LIFT_PASSES: 4,
        /* And how much of the overview's cleared air it borrows on the way
           past — see render.js's atmosphere(). Nothing until it is AIR_FROM
           units off the ground, all of AIR_MAX by AIR_FROM + AIR_SPAN, and back
           to the hole's own weather as it comes down. Short of 1 on purpose: a
           sweep is over the course rather than a map of it, and a hole in mist
           should still look like a hole in mist. */
        AIR_FROM: 6,
        AIR_SPAN: 18,
        AIR_MAX: 0.85,
        /* WIPE is the cut itself (render.js → the wipe, game.js → syncWipe;
           the owner, v1.188.0: "two renders going away at the same time"):
           TIME seconds for the edge to cross the screen, QUICK for a skip;
           SLANT how far off upright the edge leans; the outgoing picture
           carried on DRIFT of the screen's width the way it was moving and
           grown by GROW as it goes; and the incoming shot pushing in on to
           the seat from PULL of the seat's distance further back and LIFT
           of it higher. */
        WIPE: { TIME: 0.95, QUICK: 0.55, SLANT: 0.22, DRIFT: 0.18, GROW: 0.06, PULL: 0.45, LIFT: 0.12 },
        /* A folded hole, walked round where it is drawn (flyover.js → room).
           Degrees: the walk ends END off the line behind the tee and is one of
           SPANS long, LONGER being what a degree more of it is worth; it is
           between LOWEST and HIGHEST up, LIKES if it can choose, in steps of
           STEP. CUP and BALL are what seeing each is worth. The room fills
           FILL of the picture across and FILL_UP of it up. SECONDS is the
           least it takes. */
        ROOM: {
            KEYS: 13, END: 25, SPANS: [100, 85, 70, 55], LONGER: 0.002,
            LOWEST: 4, HIGHEST: 44, STEP: 4, LIKES: 24,
            CUP: 1, BALL: 0.5, FILL: 0.86, FILL_UP: 0.7, SECONDS: 6.2
        },
        /* A real course, filmed from a drone (flyover.js → film). Units of
           5.5 m, and seconds. It sets off BACK behind the tee at LOW over the
           ground, climbs over CLIMB of the run to HIGH of the hole's length,
           and comes down over the last FALL of it, STOP short of the cup and
           ROUND to the side of the line, over the last ROUND_FROM. It looks
           AHEAD along the line, and at the flag from there in. Its pace opens
           at OUT of the full one, reaches it by AWAY, and falls over the last
           SLOW to IN of it. It keeps OVER the top of any tree within WIDE, and
           climbs as much as PEEK to see over the ones in front. SMOOTH is the
           seconds it is averaged over, longer where a bend would turn the
           picture faster than TURN degrees a second; SHARE the part of the
           run before the cut. */
        FILM: {
            BASE_SECONDS: 5, PER_UNIT: 0.05, MIN_SECONDS: 5.8, MAX_SECONDS: 10,
            STEP: 0.1, SMOOTH: 0.4, TURN: 30, SHARE: 0.9, BEND: 0.6,
            BACK: 5, STOP: 3.6, ROUND: 2.8, ROUND_FROM: 16, AHEAD: 14, LOOK_UP: 0.3,
            LOW: 2.1, HIGH: 0.075, HIGH_MIN: 3.2, HIGH_MAX: 4.8, CLIMB: 0.35, FALL: 0.4,
            OUT: 0.35, AWAY: 0.3, IN: 0.12, SLOW: 0.42,
            WIDE: 0.8, OVER: 0.7, PEEK: 3, SEE: 0.3, HOUSE: 2.2,
            SPAN: 60        // the sun's shadow map while it films (render.js → followSun)
        },
        /* The tour's sweep (flyover.js → knobs): laid over the numbers above
           for a hole played in a Portals world, where the world is the thing
           to show off. Slower, further out, higher and wider of the line.

           And where the live world is up, its own flight line instead
           (flyover.js → worldLine): the intro starts LINE_PAST units down the
           world's line beyond the cup and flies back along it, a key every
           KEY_STEP units, looking LOOK_AHEAD along the way it goes and
           LOOK_DROP below that, until it is LINE_STOP of the way back down
           the hole, then lands on the seat as above. LINE_NEAR is how close
           the line must pass to both the cup and the tee to be this hole's
           line at all. Its length is LINE_BASE + LINE_PER_UNIT a unit flown,
           clamped. */
        TOUR: {
            BASE_SECONDS: 6.2,
            PER_UNIT: 0.05,
            MIN_SECONDS: 7.0,
            MAX_SECONDS: 11,
            ORBIT_R: 1.25,
            ORBIT_ADD: 9,
            ORBIT_H: 0.7,
            LIFT: 0.95,
            LIFT_MIN: 14,
            LIFT_MAX: 40,
            BOW: 0.32,
            BOW_MAX: 14,
            PAST_CUP: 0.7,
            PAST_MIN: 11,
            PAST_MAX: 28,
            LINE_PAST: 55,
            LINE_STOP: 0.45,
            LINE_NEAR: 9,
            KEY_STEP: 9,
            LINE_BASE: 3.5,
            LINE_PER_UNIT: 0.075,
            LINE_MIN: 7,
            LINE_MAX: 12,
            /* A forged hole rides in on the world's line instead (batch 7,
               flyover.js → worldRide): from RIDE_BACK units behind the tee,
               forwards, looking RIDE_LOOK on along the line and RIDE_DROP
               below it, never under RIDE_UP over the ground, until RIDE_STOP
               of the way to the cup or RIDE_WIDE off the hole. */
            RIDE_BACK: 64,      // 40 → 64, v1.356.0: "do also a better flyover" (the Falls), "from further distance" (the turtle)
            RIDE_STOP: 0.8,
            RIDE_WIDE: 18,
            RIDE_LOOK: 16,
            RIDE_DROP: 1.5,
            RIDE_UP: 2.5
        }
    },

    /* The ace replay (replay.js). The shot is played back off the tape the
       live roll left, so these are all about the telling of it, never the
       ball: how long before it is struck, when the picture cuts from chasing
       the ball to waiting for it at the cup, how far into slow motion the last
       of it drops, and how long the drop is held. */
    REPLAY: {
        DELAY: 0.55,        // after the drop, before the replay starts itself
        PRE: 0.25,          // the ball at rest on the tee before it is struck
        HOLD: 1.8,          // after the drop, before the banner comes back…
        HOLD_MAX: 4.8,      // …or longer while the hole-in celebration is still going off, up to this
        CUT_SHARE: 0.32,    // the cup camera takes over this far from the cup…
        CUT_MIN: 3,         // …as a share of the hole, clamped to these units
        CUT_MAX: 8,
        CUT_LEAD: 1.1,      // and never with less than this much tape left
        SLOW: 0.38,         // playback speed for the last of it
        SLOW_FROM: 3.2,     // slowing from this far from the cup…
        SLOW_AT: 1.0,       // …to SLOW by this far
        BACK: 5.5,          // the chase camera: behind the ball…
        UP: 2.4,            // …and above it
        SEAT_DIST: 3.0,     // the cup camera: this far from the cup…
        SEAT_UP: 1.15,      // …and this far above it
        /* Once it drops, the cup camera backs off and tilts up so the whole
           celebration is in the picture — the owner: "make the replay better
           show the celebration". How far depends on the celebration: a classic
           burst is a unit or two high, fireworks go off at four or five, so
           render.js → replayDrop runs the equipped one once off-screen and
           frames how high and wide it actually goes. */
        CELE_MARGIN: 1.25,  // that reach, with this much room round it
        CELE_SIDE: 0.45,    // and this share of its width: the stray sparks may leave the sides of an upright phone, the top of it may not
        CELE_DIST_MIN: 4,   // never closer than this…
        CELE_DIST_MAX: 11,  // …or further than this
        CELE_EASE: 1.2,     // seconds to get there, at most (a short burst is quicker)
        MAX_FRAMES: 6000,   // a tape longer than this stops recording
        CLEAR: 0.5,         // a seat's view may be blocked this close to what it looks at (the pin, the cup)
        LIFT: 1,            // the chase camera never under this over the ground
        LOOK_UP: 0.1,       // and looks this far over the ball
        TURN_V: 0.6,        // turning with a ball faster than this
        /* Home Turf (replay.js → tune): the ball is life size, so every
           distance above that is about the ball is about a sixth (the cup seat
           was 16 m off and 6 m up, looking at a 4 cm ball). And a hole in one
           almost never happens there, so a real course also replays a
           birdie or better and anything holed from LONG_M metres or more
           (the owner, 2026-12-17: "replay for very long puts or like birdie
           or eagle"). */
        REAL: { SEAT_DIST: 0.45, SEAT_UP: 0.09, BACK: 0.45, UP: 0.12, SLOW_FROM: 0.36, SLOW_AT: 0.09,
                CUT_MIN: 0.6, CUT_MAX: 1.5, CLEAR: 0.04, LIFT: 0.06, LOOK_UP: 0.01, TURN_V: 0.06, LONG_M: 8 }
    },

    /* The close call, live, on a real course (replay.js → closeCall,
       render-camera.js → closeUp). The owner: "If you are close to the hole
       should it switch to a bit slowed down? If you sink it a TV camera close
       up. If you miss … see how it bounces around the hole or on the flag",
       and on 2026-12-23: "The close up only needed if you predict a close call
       or hole out". The shot is flown ahead at the strike, so this is known
       before the ball has moved. Metres end in _M, the ball's own seconds in
       _T, the rest are seconds as watched. */
    CLOSE_UP: {
        ON: true,
        TAP_M: 1,           // nothing from nearer than this: a tap-in is not a close call
        MISS_M: 0.17,       // the ball's middle this near the cup's is a close one (it touches the lip at 0.096)
        HIGH_M: 0.4,        // …unless it is flying over it, higher than this
        PAST_M: 3,          // nor is one that ran on further than this: it was never going to stay in
        SLOW: 0.45,         // a holed shot, as a share of the hole's pace
        MISS: { PACE: 0.32, IN_T: 0.18, HOLD_T: 0.045, OUT_T: 0.06 },
        SLOW_M: 0.6,        // holed shots slow from this far out…
        LEAD_T: 0.25,       // lead for misses, maximum lead for holed shots
        TAIL_T: 0.1,        // and this long after the last of it
        MOST_T: 0.45,       // never slow for longer than this: a ball dying on the lip is not waited for
        RAMP_T: 0.1,        // in and out of slow
        IN: 1.15,           // the camera's way to the cup…
        OUT: 1.3,           // …and from there back to the next address
        CUT_M: 9,           // further than this it is a cut, as on television
        DIST_M: 1.5, UP_M: 0.75,    // where it stands from the cup…
        BACK_M: 1.3, FAR_M: 5,      // …and this far behind a ball still on its way there, up to so far
        ANGLE: 0.55,        // round from the line in, radians
        FEET_M: 4           // from nearer than this it goes round the side the golfer is not on
    },

    /* The end of a hole: how long the score is shown before the game goes
       on by itself (game.js `tickHoleEnd`). There is no Next button — the
       owner: "why wait?" — but a tap on the score or Enter skips it. */
    HOLE_END: {
        HOLD: 0.38,         // stay on the ball at rest in the cup before the score and victory lap
        SHOW: 3.4,          // the score, then on — long enough for some of the lap (LAP, below)
        LAST: 0.8,          // a little longer before the card opens
        CHEER: 1,           // …and when there is a golfer dancing behind it (game.js `cheerFor`)
        ACE: 3.6            // …or getting through a bottle
    },

    /* The victory lap (render.js → startLap): from the moment a ball drops
       the camera lets go of the seat, backs out and up from the cup and
       circles it, looking at the flag with the ground round the green in the
       picture — the owner: "like a victory lap". Every hole, every course;
       on the tour the dive into the cup (DIVE, below) carries straight on
       out of it. Seconds, world units and radians a second. */
    LAP: {
        RISE: 2.2,          // how long it takes to back out to its circle
        LOOK_IN: 1.6,       // a world event's `look`: how long to turn to it…
        LOOK_HOLD: 2.5,     // …how long past the event's own length to stay…
        LOOK_OUT: 2.5,      // …and how long to go back to the circle
        SPIN: 0.38,         // its pace round the cup once it is going…
        SPIN_IN: 1.4,       // …reached over this long, from standing
        SHARE: 0.4,         // the circle's radius, as a share of the hole's length…
        R_MIN: 10,          // …but at least this…
        R_MAX: 18,          // …and no more than this
        UP: 0.7,            // how high it rides, as a share of that radius…
        UP_MIN: 5,          // …clamped
        UP_MAX: 12,
        LOOK_UP: 0.9,       // what it looks at: this far above the cup
        CLEAR: 2.2,         // never nearer than this to whatever is underneath
        EASE: 0.06,         // what share of the way to its pose is left after a second (the follow lag)
        PROBE: 0.15,        // seconds between looks for something standing between it and the cup…
        PULL_IN: 6,         // …how fast it comes in in front of one…
        PULL_OUT: 1.2,      // …and how slowly it goes back out once it is past
        /* Round a golfer celebrating where they played it from (bag.js
           `cheer`): the owner, "he can celebrate where he stands". A lap at
           their own size, from behind the ball with the flag beyond them. */
        NEAR: { SPIN: 0.05, RAD: 2.05, UP: 0.42, LOOK_UP: 0.12, CLEAR: 0.12,
                ASIDE: 0.14,    // …looking between them and the flag
                WATCH: 0.7 }    // on the cup this long first, to see it drop
    },

    /* Down the cup, between two worlds of the tour (render.js → startDive,
       game.js → throughPortal). The camera leaves the victory lap where it
       has got to, arcs up over the green, and plunges straight down into the
       cup's black hole; the full-screen black hole portal closes around the
       picture as it enters the rim. */
    DIVE: {
        DUR: 3.3,           // lap to deep inside the cup
        OVER_AT: 0.56,      // share of DUR when radius closes to 0 (directly over the cup)
        PEAK_AT: 0.40,      // share of DUR when height crests before plunging straight down
        RISE: 3.2,          // how high above max(y0, top + 3.5) the arc crests
        RIM_AT: 0.80,       // share of DUR when the plunge reaches the rim…
        RIM_Y: 0.35,        // …this far above the cup's top, where the black hole fills the view
        INTO: 2.2,          // then on to this far below the rim (top), easing to rest inside the hole
        SWEEP: 0.85,        // gentle turn into the approach line (radians)
        PORTAL_AT: 0.80,    // share of DUR when the black hole portal begins closing round the view: at the rim, not before
        PIN_LIFT: 30,       // the flag launches this far straight up…
        PIN_BY: 0.36,       // …in this share of the dive, then is gone
        PREPARE_AFTER: 1.2, // the next world starts building this long after the sink, if it has not already…
        PREPARE_AHEAD: 6    // …which it does once a hole has been open this long, at the first quiet moment
    },

    /* The demo's own camera. Nobody is aiming, so the seat behind the ball is
       the one seat the picture does not need: what a demo is for is the hole,
       and a hole is a shape best read from off to one side and moving.

       It frames the whole hole with air around it, turns slowly enough that
       the motion is felt rather than watched, and sits at a tilt that still
       reads as three dimensions rather than as a plan. FOLLOW is the part that
       matters on the long game: a par five does not fit in one frame at any
       distance worth looking at, so past HOLD the look point walks towards the
       ball, and by HOLD + SPAN it is most of the way there. The walk itself is
       not smoothed here — the camera's own lerp in updateCamera does that, and
       it is the same one every other seat is eased on. */
    DEMO_CAM: {
        SPIN: 0.08,         // radians a second: a turn round the hole in ~80s
        TILT: 0.72,         // ~41° down, so it is an orbit and not a map
        FIT: 1.3,           // how much air is left around the hole it frames
        MAX_RADIUS: 30,     // …and the most of a hole it will ever stand back for
        HOLD: 13,           // a hole smaller than this is watched whole
        SPAN: 30,           // …and one this much bigger is followed all but fully
        FOLLOW: 0.85,       // how far towards the ball the look point may walk
        /* And it comes in as it starts following. Standing back far enough to
           hold a par five while looking at the ball halfway down it frames a
           field of grass with a speck in the middle; if the whole hole is not
           what is being shown, what is being shown may as well be near. */
        NEAR_RADIUS: 15,
        ROOM_LOW: 0.2,      // a folded hole is held this much of half the picture above its middle, over the title
        LIFT: 0.7           // how much of the overview's cleared air it borrows
    },

    SAVE_KEY: 'loftLinks.save.v1',
    MUTE_KEY: 'loftLinks.muted',
    MUSIC_KEY: 'loftLinks.music',
    FS_PROMPT_KEY: 'loftLinks.fsPromptDismissed',
    /* '0' once somebody switches off starting rounds fullscreen in the
       picker; anything else, including nothing, means on. */
    FS_AUTO_KEY: 'loftLinks.fsAuto',
    // Swing school progress on the range: a count per lesson (school.js).
    SCHOOL_KEY: 'loftLinks.school',
    // The range's launch monitor: the bag card (carry per club) and the shot being practised (monitor.js).
    MONITOR_KEY: 'loftLinks.monitor',
    // Which ball stats are pinned to the screen, as a JSON list (monitor.js `pins`).
    PINS_KEY: 'loftLinks.statPins',
    /* Set the first time a round is played fullscreen, and never unset: it is
       what stops the ⛶ chip reminding someone who already knows. */
    FS_SEEN_KEY: 'loftLinks.fsSeen',
    /* Remembered off rather than remembered on: the pretty sea is the default,
       so the only thing worth storing is a player who has turned it off — and
       storing it that way means a machine that has never been asked gets the
       good one. */
    WATER_KEY: 'loftLinks.plainWater',
    // Trees and grass: 'rich', 'plain', or nothing stored, which follows the
    // graphics level (render-grass.js, pickNature).
    NATURE_KEY: 'loftLinks.nature',
    /* Same trick as the water, the other way up for each: the frame-rate
       readout is on unless it has been turned off, and the view row starts
       folded on a phone and open everywhere else, so only a player who has
       actually pressed the thing has anything stored. */
    FPS_KEY: 'loftLinks.hideFps',
    /* Frame-rate cap: '0' (default) follows the display/monitor refresh rate
       via native requestAnimationFrame VSync; '120', '60', or '30' throttles
       the render loop to that ceiling. */
    FPS_CAP_KEY: 'loftLinks.fpsCap',
    FPS_CAPS: [0, 120, 60, 30],
    VIEWCTL_KEY: 'loftLinks.viewCtlOpen',
    /* The one setting with three states rather than two: '1' asked for, '0'
       waved off, and nothing at all — which is most players, and which follows
       prefers-reduced-motion instead of guessing. See game.js's flyWanted. */
    FLY_KEY: 'loftLinks.flyover',
    // The golfer on the real courses: '0' is off, anything else is on (game.js `toggleGolfer`).
    GOLFER_KEY: 'loftLinks.golfer',
    /* Which of the two golfers: the order this device dealt them in, 'mf' or
       'fm' (left, then right), and the one picked, A or B, as 'fm:B'. Nothing after
       the colon is a player who has not been asked (game.js `askGolfer`). */
    GOLFER_TYPE_KEY: 'loftLinks.golferType',
    /* Green slope/incline lines: on by default so players can read breaks on
       greens, remembered in localStorage when toggled off ('0') or on ('1'). */
    GRID_KEY: 'loftLinks.greenGrid',
    // The best ball (pacer.js): its switch, and the rounds it plays.
    PACER_KEY: 'loftLinks.bestBall',
    PACE_KEY: 'loftLinks.pace.v1',
    /* The swing style on the long game, while the styles are on trial:
       'meter', 'swipe', 'arc' or 'needle' (game.js "swing styles"). SWIPE_KEY
       is the touch swing's old on/off, read once so a player who had turned
       it on keeps it. */
    STYLE_KEY: 'loftLinks.swingStyle',
    SWIPE_KEY: 'loftLinks.touchSwing',
    // The swing panel's settings (feel, timing, shapes, where), as JSON.
    TUNE_KEY: 'loftLinks.swingTune',
    /* The first-time coach (game.js "the tutorial"): the step reached, or
       'done'. The Swing panel's "Show the tutorial again" clears it. */
    TUTOR_KEY: 'loftLinks.tutorial',
    // "off" once somebody has pressed No more tips on a swing tip (game.js).
    TIPS_KEY: 'loftLinks.swingTips',
    // Which shaping lessons Hoodoo Bend has given (game.js "the shaping lesson").
    SHAPING_KEY: 'loftLinks.shaping',
    /* Dev mode ('1' or absent), switched with ?dev=1 and ?dev=0 and kept.
       It shows the swing styles other than the touch swing (game.js "swing
       styles"); a round struck with one of them is not recorded. */
    DEV_KEY: 'loftLinks.dev',
    SIM_SPEED_KEY: 'loftLinks.simSpeed',
    /* Pass-and-play: how many are sharing the device, 1 to 4 (game.js →
       "pass and play"), and the ball each of them plays. White is player one's
       because it is the ball everybody already has; the other three are a
       coral, a sky blue and a gold that read against grass, sand, ice, glass
       and the moon alike, and against each other from the tee. */
    PLAYERS_KEY: 'loftLinks.players',
    PLAYERS: [
        { name: 'Player 1', ball: 0xffffff, css: '#ffffff' },
        { name: 'Player 2', ball: 0xff7d6b, css: '#ff7d6b' },
        { name: 'Player 3', ball: 0x6cc4ff, css: '#6cc4ff' },
        { name: 'Player 4', ball: 0xffcf4a, css: '#ffcf4a' }
    ],
    /* The secret. Set once unlocked (backtick, ?flight=1, or 5x tap on the
       title / About), and remembered in localStorage so the Flight chip stays
       available in the menu. */
    FLIGHT_KEY: 'loftLinks.flight',
    /* Shuffle — the course drawn for you rather than chosen. Three settings:
       whether a finished round offers a draw instead of the next course on the
       list (off unless asked for, so nobody is surprised by a surprise),
       which of G3.SHUFFLE_MODES the draw is made under, and which kinds of
       golf it is allowed to reach for. The mode is remembered even while
       shuffle is off, because it is also what the picker's own "Surprise me"
       button draws under.

       The kinds are stored as the ones left *out*, comma-joined — so an empty
       value is "all of them", which is both the default and what every save
       file written before this setting existed says. Stored the other way
       round, as the kinds to include, a fifth group of courses would arrive
       already unticked for every existing player, because their save file
       would be a list that had never heard of it. */
    SHUFFLE_KEY: 'loftLinks.shuffle',
    SHUFFLE_MODE_KEY: 'loftLinks.shuffleMode',
    SHUFFLE_SKIP_KEY: 'loftLinks.shuffleSkip',
    // The main quest's road: which stages are done and how (quest.js).
    QUEST_KEY: 'loftLinks.quest.v1',
    // Round of the Day: its card and the days running (daily.js).
    DAILY_KEY: 'loftLinks.daily.v1',
    // The round in play, one of them, as it stood after the last hole (game.js, holdRound).
    ROUND_KEY: 'loftLinks.round.v1',
    /* How the bot plays when a player is watching rather than when a test
       suite is counting. The fan is narrower than the suite's because every
       candidate is a whole shot simulated inside one frame and the game is
       holding still while it thinks; PAUSE is the beat between shots, which is
       what the mode is for — you are meant to be able to follow it. */
    BOT_FAN: 12,
    BOT_PAUSE: 1.1,
    /* Milliseconds of each frame the caddie may spend on its plan (bot.js,
       "the plan"; game.js, thinkSim). The plan is a fixed count of simulated
       shots, so this sets how long the thinking takes and how smooth the
       frames stay meanwhile, never which shot it ends in. Nothing on screen
       moves while it thinks, so a frame rate in the thirties costs nothing
       to look at, and a phone already spending most of a frame drawing
       gets the plan made in a couple of seconds rather than six. */
    BOT_SLICE: 20,
    /* The bot's hands, for when it is standing in for a person rather than
       proving a hole can be done (bot.js, `opts.hands`; tools/human-check.mjs).

       The greedy bot strikes every ball exactly where it meant to, and picks
       its weight out of thousands of trial shots — so its card says a hole
       *can* be played, and nothing at all about whether it is fair. Coral Keys
       scored ten under par for it and was too hard for people: a line that
       finishes nearest the flag in a perfect world is very often the line
       that finishes in the sea a few degrees either side of it.

       These are a decent amateur's misses, as one standard deviation: how far
       off the line the ball leaves and how far off the weight. Aim on screen
       is exact, so the line is the small one; the weight is a meter read by
       eye, and that is where people actually miss. A putt is a shorter,
       steadier stroke, so it has its own pair. */
    BOT_HANDS: {
        yaw: 3 * Math.PI / 180, power: 0.08,
        putt: { yaw: 1.5 * Math.PI / 180, power: 0.09 },
        /* And the moment, in seconds: a person meaning to strike on a beat
           strikes a little either side of it. It is drawn only where a wall
           moves (bot.js, `late`), so the long game and every still hole play
           exactly the rounds they did — and the crazy courses stop reading
           easier to human-check than people find them. */
        time: 0.08
    },
    /* The wind-up: how long the aim takes to swing round to the shot it has
       chosen, and how long the meter then takes to fill. Together they are the
       lead the plan is made for — see planShot — so lengthening either one
       lengthens the moment the gates are simulated forward by, and nothing
       else has to know. Long enough to read as a swing, short enough that a
       hole of them is not a wait. */
    BOT_TURN: 0.7,
    BOT_WIND: 0.55,
    /* How fast the aim is allowed to swing round, in radians a second. A
       half-turn takes all of BOT_TURN and a two-degree correction takes almost
       none of it — what is left over is spent standing still over the ball,
       which is what a player does with it too. The budget the plan is made
       for is BOT_TURN + BOT_WIND either way, so the beat a gate was chosen on
       does not move when the angle does. */
    BOT_TURN_RATE: 3.0,
    BOT_MAX_STROKES: 12,

    /* Demo mode — the same bot, playing to an empty room. What is
       tuned here is a person's patience rather than the bot's: how long the
       game waits before deciding nobody is there, and how long it holds a
       finished hole before drawing the next one.

       IDLE is deliberately long. The screen it is allowed to take back is the
       course list, and seventeen cards with a plan of every hole on them is a
       page somebody may genuinely be reading — a demo that interrupts that is
       not a demo, it is a page that will not sit still. Anything at all
       resets it: a key, a press, a wheel, or a mouse crossing the window. */
    DEMO_IDLE: 45,
    /* The holes the demo has already shown on this machine, so a visitor who
       comes back is not shown the same one again (courses.js `demoDraw`). */
    DEMO_SEEN_KEY: 'loftLinks.demoSeen',
    DEMO_HOLD: 2.6,
    // Seconds Autoplay and the demo wait after a tour world's curtain opens
    // before the caddie moves (game.js → tickWalk).
    BOT_SETTLE: 1.2,
    /* The demo caddie's misses, one standard deviation each, drawn on every
       stroke after it has chosen it (game.js `playPlanned`). Looser than
       BOT_HANDS on purpose: the perfect bot aced hole after hole, and a demo
       that never misses shows a game nobody will play like that. The line is
       a few degrees, the weight about an eighth, and a putt misses too. */
    DEMO_HANDS: {
        yaw: 4 * Math.PI / 180, power: 0.12,
        putt: { yaw: 2.5 * Math.PI / 180, power: 0.12 }
    },

    /* Performance & graphics presets, modelled on Portals' quality tiers
       (vendor/portals/src/core/quality.js). `auto` measures trimmed frame
       times and reverts a resolution drop if the next window did not speed up
       by at least 7% (so a CPU-bound or throttled tab never gets stuck in a
       blocky background); the named presets pin the resolution and post
       chain. World build geometry detail stays at `medium` (0.75) on every
       tier so sculpted holes keep the exact heights they were baked to. */
    QUALITY_KEY: 'loftLinks.quality',
    /* Auto's ladder, sharpest first (render.js → stepGovernor). `k` is the
       world's share of this canvas's pixels and `maxW` the widest it may be
       (0.85 of that on a touch screen); `dpr` caps this canvas's pixel ratio;
       `mp` caps its pixels on a touch screen, in millions (a phone is under
       every one of them at its rung's `dpr`; an iPad is what they are for);
       `desk` is the share of its own pixel ratio a computer may draw at;
       `shadow` and `shadowSoft` are taken up when the next hole is built;
       `shells` the grass layers (never more than the device's own). A phone
       starts on the second rung — the resolution worlds had before v1.169 —
       and a desktop on the first; the frame rate moves them from there. */
    QUALITY_AUTO: [
        { label: 'Extreme', k: 0.88, maxW: 1440, dpr: 2,    mp: 2.8, desk: 1,    bloom: true,  shells: 6, blades: 9500, shadow: 2048, shadowSoft: 1,   ssao: 0 },
        { label: 'Ultra',   k: 0.74, maxW: 1240, dpr: 2,    mp: 2.1, desk: 1,    bloom: true,  shells: 6, blades: 7000, shadow: 2048, shadowSoft: 1,   ssao: 0 },
        { label: 'High',    k: 0.64, maxW: 1000, dpr: 1.6,  mp: 1.7, desk: 0.85, bloom: true,  shells: 5, blades: 5000, shadow: 1536, shadowSoft: 0.9, ssao: 0 },
        { label: 'Medium',  k: 0.54, maxW: 820,  dpr: 1.35, mp: 1.4, desk: 0.78, bloom: false, shells: 4, blades: 3400, shadow: 1024, shadowSoft: 0.8, ssao: 0 },
        { label: 'Low',     k: 0.45, maxW: 660,  dpr: 1.15, mp: 1.2, desk: 0.7,  bloom: false, shells: 3, blades: 2200, shadow: 1024, shadowSoft: 0.7, ssao: 0 },
        { label: 'Potato',  k: 0.36, maxW: 520,  dpr: 1,    mp: 1.0, desk: 0.65, bloom: false, shells: 2, blades: 1400, shadow: 1024, shadowSoft: 0.6, ssao: 0, cloth: false }
    ],
    QUALITY_TIERS: {
        auto:   { label: 'Auto',   liveK: 0.85, liveMaxW: 1600, dprCap: 2.0, shells: 6, blades: 9500,  fxTier: null, worldBloom: true,  depthScale: 0.5, shadowEvery: 2, ssao: 0,    says: 'Follows the frame rate: steps resolution, sharpness, bloom, grass, shadow detail and finally the cloth flag down when it drops and back up when there is room.' },
        low:    { label: 'Low',    liveK: 0.60, liveMaxW: 1080, dprCap: 1.0, shells: 2, blades: 2200,  fxTier: 0,    worldBloom: false, depthScale: 0.5, shadowEvery: 3, ssao: 0,    cloth: false, shadow: 1024, shadowSoft: 0.6, says: 'Half-res worlds, grade-only post, two grass shells, light shadows and a drawn flag — coolest and fastest.' },
        medium: { label: 'Medium', liveK: 0.78, liveMaxW: 1360, dprCap: 1.5, shells: 4, blades: 5000,  fxTier: 1,    worldBloom: true,  depthScale: 0.5, shadowEvery: 2, ssao: 0,    shadow: 1536, shadowSoft: 0.85, says: 'Balanced resolution, bloom, four grass shells, soft shadows and a cloth flag.' },
        high:   { label: 'High',   liveK: 1.00, liveMaxW: 1920, dprCap: 2.0, shells: 6, blades: 9500,  fxTier: 2,    worldBloom: true,  depthScale: 1.0, shadowEvery: 2, ssao: 0.48, shadow: 2048, shadowSoft: 1, says: 'Full native world resolution, full bloom, light shafts, subtle ambient occlusion, six grass shells and soft shadows.' },
        ultra:  { label: 'Ultra',  liveK: 1.15, liveMaxW: 2400, dprCap: 2.25, shells: 6, blades: 13000, fxTier: 2,   worldBloom: true,  depthScale: 1.0, shadowEvery: 1, ssao: 0.62, shadow: 4096, shadowSoft: 1, says: 'Supersampled worlds, full post chain with ambient occlusion, crisp full-resolution depth and the finest shadows.' }
    }
};

/* Every club the game knows about, default bag first. A hole's `bag` names
   ids out of this list; nothing else may. */
G3.CONFIG.ALL_CLUBS = G3.CONFIG.CLUBS.concat(G3.CONFIG.EXTRA_CLUBS);
G3.CONFIG.LANDING_DEFAULT = { grip: G3.CONFIG.LAND_GRIP, bounce: G3.CONFIG.BOUNCE };

/* Metres, as a player reads them.

   The simulation is in world units and the mini golf courses read them as
   metres, which is right for a lane. The long game is the same physics at
   about a fifth of a real course's size — a full drive runs forty-one units —
   and printing that as "41 m" made the driver a pitching wedge. So the long
   game (and the range, which is a long hole) reads LONG_M metres to the unit:
   the driver's card total comes out near 230 m, the middle of a real
   amateur's drive, and a par 5 of seventy to ninety units is 400 to 500 m.
   Only the words change; nothing the ball does reads this.

   And the words are rough on purpose. An exact distance to the flag and an
   exact run for the club in hand turned picking a club and a pull into a
   sum, so neither is said exactly any more: the flag is rounded (G3.distance's
   `step`), a club is a band BAND either side of its full swing
   (thirty per cent wide, the spread a real player gets out of one club), and
   inside NEAR there is no number at all — that is a green to read, not a
   figure to match. */
G3.CONFIG.LONG_M = 5.5;

/* …and what that does to the ball. The ball and the cup were the mini golf
   sizes on a long hole too, so beside a course read at LONG_M metres to the
   unit the ball was nearly two metres across (the owner, v1.217.0: "scale is
   a bit off… perhaps long game and mini golf have to use different scale").
   v1.217.0 drew it smaller out on the course and grew it back near the flag,
   because the cup could not shrink with it — and a ball that changes size is
   a ball nobody believes (v1.250.0: "The ball should have a persistent size
   in the world").

   So on a long hole the ball and the cup *are* smaller, in the physics: BALL
   of the mini golf ball and CUP of its cup (G3.ballR / G3.holeR /
   G3.cupDepth), the same on the tee, in the air and on the green, and drawn
   at exactly that. The cup shrinks by less than the ball, so the long game's
   cup is about 3.3 balls across where the real one is 2.5: measured on a flat
   green (v1.250.0), 0.45/0.6 drops a putt as hard as the full sizes did and
   keeps 60% of the width to aim at, where 0.45/0.45 kept 42% and started
   lipping out firm putts. Nothing else the cup does needed retuning.

   v1.392.5 (the owner: "Ball is too big and the scale is a bit off …
   Putting Is Soo easy for long game"): 0.36/0.5, a smaller ball and a cup a
   fifth narrower, about 3.5 balls across.

   v1.397.0 (the owner, beside a screenshot of another game's green: "Other
   games scale a bit different then us on greens … Could we reduce ball and
   cup size a bit?"): 0.29/0.41, both about a fifth smaller again, still 3.5
   balls across. The seat is not moved, so the ball takes less of the screen
   and the green round it reads bigger.

   SEAT is how far the camera sits back on a long hole, as a share of the mini
   golf seat (render.js `seatLook`): one number, everywhere on the hole, so
   the ball takes the same share of the screen from the tee to the cup. */
G3.CONFIG.LONG_BALL = { BALL: 0.29, CUP: 0.41, SEAT: 0.6 };

/* How much bigger every long green is laid than its course row says
   (courses.js → inlay). v1.392.5, the owner: "greens are too small". */
G3.CONFIG.GREEN_GROW = 1.25;

/* The flagstick on a long hole is solid from the floor of the cup to its top
   (physics.js → pinContact; the owner, v1.391.3: "The flag in long game should be
   a thing you can hit right? At least high up?", then of the whole hole:
   "should be like real life and simulate"). A firm putt at the middle meets
   it and drops, as one does with the pin left in. R is the pole as drawn
   (render.js tapers 0.021–0.030), TOP its height over the floor of the cup; a
   struck pole is a flexible stick in a liner, so it gives back little
   (RESTITUTION, across it) and is slippery along it (FRICTION). A mini golf
   pin is solid only below the rim. */
G3.CONFIG.PIN = { R: 0.026, TOP: 2.25, RESTITUTION: 0.3, FRICTION: 0.12 };

/* The follow seat's lift over a bank behind the ball (render.js →
   easedLift): a critically damped spring of SIGHT_EASE per second, so a lift
   read off stepped ground never moves the eye in a step. 0 turns it off. */
G3.CONFIG.SIGHT_EASE = 7;

/* The chase (render.js `watchChase`): the camera behind a long shot while
   it is up, on every long hole (G3.longHole). Held, then followed (v1.238.0,
   the owner: "keep it static then follow"): the eye stays where it stood at
   the strike and only the look turns after the ball, until the ball is LEASH
   units away across the ground; then it is drawn after it on a critically
   damped spring of FOLLOW per second, towards LEASH behind the ball. A pitch
   or a chip lands inside the leash and is watched from where it was struck.
   Once following, the eye makes for UP over the ground the ball left plus
   RISE of the ball's height, and on the way down holds DIVE of what the ball
   has fallen from the top, so the flight ends looking down on to the landing
   (v1.228.0: "pivot down a bit more in the end of the sequence"). The ground
   it measures from is the ground under the ball, eased on FLOOR. Never under
   CLEAR over the ground beneath it. Its look keeps the seat's offset off the
   ball at the strike and gives it back over LOOK seconds (a tee facing up a
   hill looks well over the ball, and dropping that at once whipped the view
   down and up), and while the chase is on the look rides a critically damped
   spring of SPRING (per second) that is told the seat's speed. From the first
   landing the picture goes back to the follow seat over OUT seconds.

   While the club goes back (the swipe pulled, the needle running) the follow
   seat eases on a spring of WINDUP towards DIST back on the aim line, UP over
   the ball, looking at it — the place the shot is then watched from.

   RELEASE is the launch lag's, for the side seat on a long hole: how many
   times LAUNCH_CAM.RELEASE it takes to catch a long shot up.

   Three for the lens (v1.249.0, the owner: "the feeling for the camera chase
   is still strange … is there a weird zoom effect?"). PUNCH is how much of
   the strike's flinch (`R.cam.kick`, a lunge at the ball and back) a long
   hole gets: 1 is the mini golf's. FOV is the long game's lens, in degrees.
   TRACK zooms a held chase in as the ball leaves it, so the ball keeps
   TRACK of its size on the screen (1 holds it exactly, a TV camera on a
   tripod; never tighter than TRACK_MIN degrees); 0 is a fixed lens, under
   which a ball flying away from a camera standing still shrinks to a third
   of its size and grows back as the camera walks up — which is itself a
   zoom out and in. The dev camera panel's presets (js/camtune.js) are
   sets of these and the knobs above.

   AIM_LOW is where a riding chase looks: that share of the ball's height
   over the ground under it, below the ball (v1.252.0, the owner, after a
   recording of another golf game's camera: "I really like that camera").
   0 is at the ball, centred; a half looks down the hole with the ball high
   in the picture while it climbs, and comes back to the ball as it lands.

   Next to the hole on a long hole (render.js `watchShort`, v1.262.0, the
   owner: "Camera movement still have some work to do next to the hole. It
   should work different for long game and be a bit mor smooth and not hyper
   focused on the ball being in the middle of the Screen the whole time. So
   if you over shoot the hole on a chip in you get a bit nautious"): any
   chip, pitch or putt played from inside NEAR metres of the flag — and any
   putt on a long hole — stays planted instead of pulling back for the
   riding chase. The eye waits up to SHORT_LEASH units before gliding after
   a skulled shot; the look anchors SHORT_CUP of the way to the cup with
   restrained vertical lift on a soft SHORT_GAZE spring (only nudging more
   if the ball nears the edge of the frame), so the ball travels across the
   green instead of pinning itself to the centre. Once the ball stops it
   holds SHORT_WAIT seconds and glides to the next address over SHORT_OUT
   seconds while game.js `turnToCup` scales a 180° overshoot turnaround up
   to TURN_MAX seconds instead of whipping round in 0.65 s.

   NEAR was 35 until v1.393.7, when the owner said a 40–60 m pitch "does a
   weird zoom out … a bit jerky": the riding chase dropped back from 5 to 15
   units behind a wedge and came all the way in again inside three seconds.
   Now any shot inside 70 m is the short game. Past SHORT_FAR[0] metres the
   eye starts walking forward after the ball sooner (fully so from
   SHORT_FAR[1]), and the walk-up glide is never quicker than SHORT_PACE
   units a second, so a long pitch neither shrinks to a speck nor ends in a
   rush. Chips from inside SHORT_FAR[0] are exactly as before. */
G3.CONFIG.LONG_CAM = { STEADY: false, RIDE: ['driver'], LEASH: 6, FOLLOW: 1.8, MAX: 13, ARRIVE: 1.5, SETTLE: 6, NEAR: 70, HOLD: 1, ABOVE: 1, ABOVE_T: 1.4,
    IN: 0.3, GROW: 1.0, TURN: 0.05, OUT: 1.4, LOOK: 1.2, SPRING: 8, GAZE: 8, WINDUP: 0, DIST: 8, UP: 1.4, RISE: 0.8, DIVE: 0.3,
    FLOOR: 0.2, CLEAR: 0.6, RELEASE: 1.8, PUNCH: 1, FOV: 52, TRACK: 0, TRACK_MIN: 12, AIM_LOW: 0,
    SHORT_GAZE: 2.4, SHORT_CUP: 0.48, SHORT_LEASH: 12, SHORT_WAIT: 0.12, SHORT_OUT: 0.75, SHORT_ARC: 1.8, SHORT_FAR: [30, 60], SHORT_PACE: 7, TURN_MAX: 1.25, PUTT_FOLLOW: false, DIRECT: false };
/* The camera director (director.js), the Default camera on the real courses
   and the long ones: DIRECT turns it on, and these shape it. Seconds are as
   watched. CALM scales all the smoothing at once. MOVE and VIEW are how much
   of the look's travel, and of the turn, tilt and distance, is smoothed
   away, PUTT_MOVE the first of those for a putt. BACK is how far behind a
   real course's shot flies the camera (seconds of the ball's speed on top of
   the address's own distance; PUTT_BACK a putt), FAR the long courses' distance in units.
   TILT is degrees-in-radians down at the strike and at the landing; BEND how
   much of a curving shot's turn the view makes, off chords CHORD either
   side; LEAD looks ahead of the ball; LOOK gives back the address's look
   over the ball. TURN and PUTT_TURN are how long the way round to the next
   shot takes for none at all and for a half turn, EARLY how long before a
   flight lands it sets off, WALK the least for coming
   in after a flight, SETTLE the least after the ball has stopped, PASS
   the beat before turning from a putt that has gone by the cup. FRAME how near the edge of the
   picture (1) the ball may get before the camera makes room, WIDE the lens
   opening in degrees, RISE how gently it climbs over a bank.
   WATCH is a shot from inside FROM metres of the flag, followed gently:
   VIEW smooths the turn of the head, GO is how much of the way to where the
   ball stops the eye goes along while it flies, EARLY how long before the
   landing it starts round to the next address, WALK how long the
   way round to the next address then takes for no turn and for a half turn,
   and IN the share of that spent coming in to the ball. */
G3.CONFIG.LONG_CAM.DIRECTOR = { CALM: 1, MOVE: 0.3, VIEW: 0.32, PUTT_MOVE: 0.12, BACK: 0.5, PUTT_BACK: 0.25, FAR: 14, TILT: [0.14, 0.28], BEND: 0.7,
    CHORD: 0.8, LEAD: 0.1, LOOK: 1.2, TURN: [0.45, 1.1], EARLY: 0.05, PUTT_TURN: [0.7, 1.15], WALK: 0.95, SETTLE: 0.1, PASS: 0.1, FRAME: 0.7,
    PASSES: 8, WIDE: 4, RISE: 0.6,
    WATCH: { FROM: 50, VIEW: 0.3, GO: 0.55, EARLY: 0.4, WALK: [0.9, 1.35], IN: 0.8 } };
/* The Default flight camera (render.js → flightCam). Pairs are [driver, lob
   wedge], read off the launch angle between ANGLE[0] and ANGLE[1] radians.
   W the eye's spring; FF how much of the seat's speed it is told, from the
   strike to mid-flight (under 1 is the lag); ACCEL seconds to get going;
   BRAKE the share taken off in the last BRAKE_T seconds before landing; PULL
   units of pull-back; UP units the eye climbs over its address height above
   the ball (never less than ABOVE) and DIVE of the fall it holds; FOV_UP
   degrees the lens opens on the launch and FOV_IN it closes past the base on
   the way down; ROLL radians of bank; the eye stays MIN_BACK…seat+MAX_LAG
   behind the ball. TURN_MAX caps how fast the eye turns on Home Turf, in
   radians a second, with TURN_EASE its smoothing (render.js → capTurn);
   PUTT_TURN_MAX and PUTT_TURN_ACC replace TURN_MAX and TURN_ACC for the turn
   back to the cup after a putt (a missed putt's 180° took about five seconds
   on the flight's caps, about 1.5 on these); the
   lob's UP was 1.6 until the owner, the same day: "The lob weight goes way
   high now". The way back in after the landing is gentle (the owner, the
   same day: "the intense zoom in yoyo is too much"): GIVE of the pull is
   given back on the descent (was 0.45), the lens closes FOV_IN past the base
   (was [2, 4]), the seat comes home over LAND seconds (was 0.7) on a spring
   LAND_W stiffer (was 1, doubling it), and the chase hands back over OUT
   seconds (was LONG_CAM.OUT, 1.4). The driver's PULL and FOV_UP were 4.5 and
   7 until the owner, 2026-12-16: "the flight camera zooms out a bit too much
   for driver flight, reduce slightly", then 3.6 and 5.5 until "Driver zoom
   out can be a bit less" and "Minimize movement but have the same kind of
   feeling": every move of the flight (PULL, UP, DIVE, FOV_UP, ROLL) is now
   about a third smaller than v1.417.0's, in the same shape. */
/* The planned flight camera on real courses (render.js planCam): the shot's
   path is flown ahead at the strike, and the camera moves on it without lag
   (the owner, v1.420.0: "pre calculate the path to better know how to move
   the camera"). ON 0 goes back to the lag-and-pull-back camera (FLY).
   SMOOTH and LEAD are seconds of the ball's own time; FRAME, GO and RISE
   shares. All of it is on the camera panel (camtune.js), under Real
   courses. */
/* MODE 1 rides the path (the owner's sketch, v1.422.0): the eye on the
   smoothed path LAG seconds behind the ball, facing down it, the lens WIDE
   degrees open early in the flight and TIGHT closed at the landing. MODE 0
   is the v1.421.0 glide down a straight line (WAIT, GO). */
G3.CONFIG.LONG_CAM.PLAN = { ON: 1, MODE: 1, SMOOTH: 0.35, LEAD: 0.15, FRAME: 0.1, TILT: 0.45, WAIT: 0.3, GO: 0.55, RISE: 0.3,
    LAG: 0.35, RIDE_UP: 0.9, RIDE_TILT: 0.85, WIDE: 4, TIGHT: 3 };
G3.CONFIG.LONG_CAM.FLY = { ANGLE: [0.2, 0.95], W: [3.2, 4.2], FF: [0.25, 0.88], ACCEL: [0.9, 0.6],
    BRAKE: [0.6, 0.45], BRAKE_T: [0.9, 0.7], PULL: [2.8, 1.3], UP: [0.4, 0.75], DIVE: [0.2, 0.4], ABOVE: 0.8,
    FOV_UP: [4.5, 2.5], FOV_IN: [0.5, 1], ROLL: [0.045, 0.025], MIN_BACK: 1.2, MAX_LAG: 7,
    TURN_MAX: 0.7, TURN_ACC: 1.2, PUTT_TURN_MAX: 4.5, PUTT_TURN_ACC: 10, TURN_EASE: 5, GIVE: 0.15, LAND: 1.4, LAND_W: 0.3, OUT: 2.4 };

/* How much the lens opens and the seat eases back with the ball's speed
   (render.js → frame): 1 is as it always was, 0 is a lens that never moves.
   On a long hole only under the driver's riding chase, and by that chase's
   weight, so it closes as the chase hands back rather than in the third of a
   second after it lets go (v1.249.0: a drive's lens went 52° → 58.5° and
   snapped back to 52° on the landing). On the dev camera panel
   (js/camtune.js). */
G3.CONFIG.SPEED_LENS = 1;

/* Where this browser keeps its camera (js/camtune.js): a preset from ☰ →
   Settings → Camera, or the dev panel's knobs, as what differs from here. */
G3.CONFIG.CAM_KEY = 'loftLinks.camera.v3';

/* The ground answering the ball (groundfx.js), all of it at once: AMOUNT of
   the particles each burst asks for, at SIZE of their size and ALPHA of their
   opacity, thrown at THROW of the speed; the rings out to SIZE of their reach
   at ALPHA. The owner on v1.227.0: "great but a smidge too much, make them
   little more subtle". 1 everywhere is the burst as written. */
// REAL: the scale every ground effect is drawn at on a real course, about the
// spot it happens (groundfx.js "life size"): the life-size ball is 0.084 of
// the long game's, and a touch over that reads on a phone (v1.423.0).
G3.CONFIG.GROUND_FX = { AMOUNT: 0.65, SIZE: 0.85, ALPHA: 0.8, THROW: 0.85, REAL: 0.1 };

/* The long game's air (physics.airFlight), since v1.224.0. The long game
   was the mini golf flight — eighteen units a second squared of gravity, no
   drag, and a lift that does no work — which read as LONG_M metres to the
   unit is ten g: a drive was up and down in 1.7 seconds and landed as fast as
   it left, a real flight played three times over speed. Slowing the clock
   down did not answer it (the owner: "the fake airtime is not feeling that
   good … fix the physics for the long game"). So a lofted shot on a long hole
   flies a real ball's path through real air, at LONG_M metres to the unit:

     G      the earth's gravity, m/s²
     K      ρ·A / 2m for a golf ball at sea level, per metre
     CD     its drag coefficient; drag goes as the square of the speed
     SPIN   backspin's lift wearing off, per second
     VREF   sidespin's bend up here goes as the square of the speed, as
            SPIN_ACCEL × spin × speed²/VREF: so it turns the ball by the
            ground covered rather than the seconds, and a draw lands back on
            its line however the drag slows it (physics.bendTime). 22 keeps
            a drive's turn for a given spin about what it was
     CLUBS  by loft, in degrees, read between the points: `v`, the launch
            speed per unit of the club's power, and `cl`, the lift
            coefficient its backspin gives

   It flies from the strike through every hop until the ball is rolling;
   the roll, the slopes and anything that leaves a ledge afterwards are the
   ground's physics as they always were.

     PACE   how many times over real time the air is flown. At 1 a drive
            was up for 6.4 seconds and took eight to stop, three times as
            long as the same swing on every World Tour map, and the owner
            (v1.226.1): "long game felt real off compared to normal world
            sports maps". So the air keeps its real shape — gravity as
            PACE², the launch as PACE, the spin's wear as PACE, under which
            a flight's path is exactly the same — and is played on the
            game's own clock: 0 (the default) solves it so the air's gravity
            is the ground's, GRAVITY, about 3.2 times over. Every hop and
            roll after it is then on the same clock too.

   The clubs are solved, at that pace, for the distances they had (driver
   ≈ 228 m all told) with a real ball's shape: a drive climbs on its spin
   to about 27 m, is up for under two seconds like every other map's, and
   comes down at 38°, slowly and steeply enough to stop.

   The irons used to share one lift (cl 0.295) whatever their loft, which
   put the 9 iron's top at 11 m under the 5 iron's 15 and the 7 iron at
   under ten — the owner (v1.332.0): "9 goes much higher than 5 iron. Same
   swing speed almost but path is different". It is the path: a more lofted
   face spins the ball harder, so it launches steeper, climbs on more lift
   and drops in steeper still. And the 7 and 9 irons went too short to
   show it: 98 and 78 m against the 5 iron's 149, where a real set goes
   about seven eighths and three quarters as far. A short flight given
   lift enough to climb balloons instead, so the owner's answer (v1.338.0:
   "the short irons can go a little further … you can always do shorter
   swing") was distance: 127 and 105 m now (CLUBS), and lift that climbs
   with the loft for a top that climbs down the bag — 5 iron 16.5 m, 7 iron
   18, 9 iron 22 — landing at 33°, 37° and 45°. Since v1.393.2 the long
   clubs fly the shape a real bag does (the owner asked: TrackMan's tour
   averages put every club's top at about the same height, and the landing
   steeper down the bag): driver 24 m, 3 wood 23.5, 5 iron 22.5, 7 iron
   23.5, 9 iron 25, landing at 37°, 37°, 39°, 42° and 47° — the same
   distances, flown higher and landing steeper (the 9 iron still tops the
   5, v1.332.0). The 3 wood had been a 14 m skimmer, then 19 m (v1.392.6).
   Since v1.342.0 a 3 Wood
   sits between the driver and the 5 iron (202 m), the Pitch sits cleanly between the 9 iron
   and the 52° Sand Wedge (83 m vs 62 m), and a 58° Lob Wedge finishes the
   short game at 43 m. */
/* A merge on the batch-7 branch threw the v1.332.0 lift away and it was
   missing from v1.333.0 to v1.336.0; restored in v1.336.1, with an
   assertion in tests.html so a flat lift cannot come back unnoticed. */
G3.CONFIG.AIR = {
    G: 9.81, K: 0.0191, CD: 0.24, SPIN: 0.04, VREF: 22, PACE: 0,
    CLUBS: [
        { deg: 12, v: 0.43, cl: 0.26 },      // driver: ~207 m total (was 0.459 / 228 m until v1.361.3: a 130% thrash went too far too easily)
        { deg: 15, v: 0.465, cl: 0.24 },     // 3 wood: 23.5 m up, 37°, 175 m carry, 202 m total
        { deg: 17, v: 0.381, cl: 0.555 },    // 5 iron: 22.5 m up, 39°, 128 m carry, 150 m total
        { deg: 22, v: 0.364, cl: 0.69 },     // 7 iron: 23.5 m, 42°, 108 m carry, 128 m total
        { deg: 32, v: 0.358, cl: 0.715 },    // 9 iron: 25 m, 47°, 86 m carry, 105 m total
        { deg: 45, v: 0.362, cl: 0.22 },     // pitch: 21 m, 1.4 s, 52°, 67 m carry, 83 m total
        { deg: 52, v: 0.336, cl: 0.14 },     // sand wedge: 18 m, 1.2 s, 57°, 49 m carry, 62 m total
        { deg: 58, v: 0.326, cl: 0.18 }      // lob wedge: 16 m, 1.2 s, 61°, 34 m carry, 43 m total
    ],
    /* Home Turf's air (physics.js `airOf`, `launchOf`, `liftOf`): a real
       club's flight, asked for by the owner ("fix the ball path for all clubs
       for the different ranges for realistic golf", v1.419.0). Until then a
       real course flew the arcade table above with the ball leaving at the
       club's loft, so a lob went off at 58° and a 7 iron carried 98 of its
       118 m. Here each club leaves at a real launch angle (`launch`, degrees:
       about half a wedge's loft, a touch over a driver's), carries its own
       drag (`cd`), and lands at the TrackMan-style carry, apex and landing
       angle in the comment, then runs out to the card's total (courses.js
       `realClubs`, whose 4th number is the check a full shot lands with).
       The tour bag (+5) peaks at 31 to 39 m and lands at 42° to 60°.
       `cl` is the lift at a strike of `p0`, and goes as (p0 / power) to the
       REAL_LIFT: the scratch bag swings faster but does not balloon. Fitted
       on a flat fairway with the scratchpad fitter; tests.html checks the
       carries and totals still match the card. */
    REAL_LIFT: 1.5,
    /* The hardest full swing a real course allows for, MAX_POWER's part there
       (physics.launch): over the tour bag's 3 wood, 36.14, with its overdraw. */
    REAL_MAX: 39,
    REAL: [
        { deg: 12, launch: 12.5, v: 0.4, cl: 0.424, cd: 0.204, p0: 19.679 }, // driver: bogey 160/183 m, 22 m up, 35° down; scratch 206/229 m, 30 m, 38°
        { deg: 15, launch: 11.5, v: 0.4, cl: 0.449, cd: 0.3, p0: 20.488 }, // 3 wood: 140/155 m, 20 m, 38°; 182/201 m, 28 m, 42°
        { deg: 17, launch: 13.5, v: 0.4, cl: 0.503, cd: 0.362, p0: 19.908 }, // 5 iron: 125/135 m, 21 m, 42°; 160/170 m, 29 m, 46°
        { deg: 22, launch: 17.5, v: 0.4, cl: 0.5, cd: 0.423, p0: 19.245 }, // 7 iron: 110/118 m, 21 m, 45°; 140/149 m, 30 m, 49°
        { deg: 32, launch: 22, v: 0.4, cl: 0.55, cd: 0.456, p0: 17.312 }, // 9 iron: 94/101 m, 21 m, 47°; 113/120 m, 29 m, 50°
        { deg: 45, launch: 26, v: 0.4, cl: 0.55, cd: 0.542, p0: 16.036 }, // pitch: 78/82 m, 19 m, 49°; 98/103 m, 27 m, 51°
        { deg: 52, launch: 30, v: 0.4, cl: 0.55, cd: 0.645, p0: 14.121 }, // sand wedge: 61/64 m, 17 m, 50°; 77/81 m, 24 m, 52°
        { deg: 58, launch: 33, v: 0.4, cl: 0.55, cd: 0.84, p0: 11.792 } // lob wedge: 43/45 m, 14 m, 50°; 54/57 m, 19 m, 52°
    ]
};

/* The follow seat on a long hole, far from the green (render.js `seatLead`):
   it looks LEAD units down the line instead of at the ball, with its pitch
   lowered by DROP of itself, so the tee shows the hole and the horizon rather
   than the turf at the ball's feet (the owner, v1.221.0: "why does the
   starting camera look into the ground?"). Full beyond FAR units of the cup,
   none inside NEAR, so a putt is the seat it always was.

   Both are zero since v1.221.1. What looked into the ground was sightLift
   standing every seat up (fixed on the same commit, render.js); with that
   gone the seat was already at its normal pitch, and the lead on top of it
   dropped the ball to the bottom of the screen, under the swing guide, with
   the camera low behind it (the owner: "starting camera is now a bit weird?
   To far behind the ball"). Kept as knobs, not code, in case a little lead
   is wanted back. */
G3.CONFIG.LONG_SEAT = { LEAD: 0, DROP: 0, NEAR: 10, FAR: 24, GREEN_LIFT: 0.16 };

/* The tracer (render.js `stepTracer`): a long-game shot drawn as a line that
   follows the ball from the strike, through its bounces, to where it stops.
   At most MAX points, at least STEP apart in the air and ROLL on the ground
   (closer within FINE cup radii of the cup). WIDE is half its width in ball
   radii, held between PX_MIN and PX_MAX pixels and never past MAX_W units;
   where it would be thinner it goes fainter instead, down to FAR. Faded out
   inside NEAR units of the camera; held HOLD seconds after the ball stops,
   then gone over FADE. It fades in from the ball, whole CLEAR ball radii off.
   SHORT is a putt, or a shot from inside FROM metres of the flag: held
   longer, and a putt's is only seen once it has stopped, coming in over IN
   seconds. */
G3.CONFIG.TRACER = { MAX: 900, STEP: 0.04, ROLL: 0.012, FINE: 8, WIDE: 0.4, PX_MIN: 0.5, PX_MAX: 1.4, FAR: 0.55, MAX_W: 0.22, CLEAR: 9,
    NEAR: 2.5, REAL_NEAR: 0.6, ALPHA: 0.8, HOLD: 0.8, FADE: 1.2, COLOR: 0xfff1d0,
    SHORT: { FROM: 50, NEAR: 0.1, HOLD: 7, IN: 0.5 } };

/* The turn to the cup after a stroke (game.js `turnToCup`) tilts the follow
   seat as well as turning it, when the flag would otherwise be off the top
   of the picture (render.js `fitPitch`): the top of the pin, TOP over the
   cup, kept below NDC of the frame (1 is the top edge; the HUD covers about
   the top fifth), never flatter than MIN. The pitch the player chose is
   remembered and gone back to once the flag fits at it again. */
/* A long hole's tee starts the same search from TEE rather than from the
   default pitch, so the flag starts as high in the frame as it can be
   (game.js `loadHole`), and against TEE_NDC: closer to the bar, leaving the
   pin tag room under it. Both are required: the batch-7 merge dropped them
   once and every long hole drew black (v1.334.1). */
G3.CONFIG.AIM_PITCH_FIT = { TOP: 2.25, NDC: 0.5, MIN: 0.2, TEE: 0.9, TEE_NDC: 0.62 };

/* A long hole played as the long game: real air (CONFIG.AIR), LONG_BALL's
   ball, the tracer, the chase (LONG_CAM) and the pin tag. Until v1.234.0
   only the drawn long courses were; a long hole hung in a Portals world — a
   tour hole with a fairway, every forged map — kept the mini golf's air and
   picture, and the owner preferred the long game's ("although the long game
   is not perfect I prefer it over the worlds gameplay feel"). So it is a
   question of the ground, the same as `hole.longGame`, wherever it lies. */
G3.longHole = function (hole) {
    return !!(hole && hole.longGame);
};
/* The ball, the cup and its depth on this hole: the mini golf sizes, or a
   long hole's (CONFIG.LONG_BALL). Everything that asks how big the ball or
   the cup is asks these, never CONFIG.BALL_R and friends directly, unless it
   is only ever about a mini golf lane. */
// Home Turf uses one smaller ball, club at address and cup everywhere.
// A regulation ball would be subpixel at the regular follow distance.
G3.realHole = function (hole) { return !!(hole && hole.estate && hole.estate.real); };
G3.CONFIG.REAL_PIN_M = 2.15;
/* Home Turf is life size, play pieces included (the owner, v1.415.0: "fix
   flag and hole for real courses to match real life and the scale of the
   course", "Club real size as well", and, asked whether the ball goes too,
   "All life size, ball too"). The ball, the cup depth, the flagstick and its
   cloth are the real ones in metres, read at LONG_M metres to the unit; the
   club at address is drawn at the ball's scale (bag.js), so it is life size
   too. CUP is cheated up from regulation 0.054 m (108 mm) to 0.075 m (150 mm,
   3.5 balls across — matching LONG_BALL's ratio; owner, 2026-12-16: "the cup
   size should be right on those courses but its a bit too hard. Can we cheat
   and make it a bit bigger"). SEAT pulls the address camera in by the ball's
   shrink (it was drawn about 3x), so the ball keeps its share of the screen
   (render.js, the real seat's `close`). REAL_BALL is no longer read. */
G3.CONFIG.REAL_M = { BALL: 0.02135, CUP: 0.075, DEPTH: 0.1016, POLE: 0.00635, FLAG: 0.7, SEAT: 0.34 };
// Home Turf, metres. A half-inch shaft and a one-inch ferrule down in
// the socket. The last stretch of a putt lifts the whole stick vertically.
G3.CONFIG.REAL_PIN = { FOOT_R: 0.0127, FOOT_H: 0.032, START: 2.4, CLEAR: 0.35, LIFT: 0.8 };
/* How much closer the camera sits once the ball is on a real green (the
   owner, 2026-12-23, over a 1.4 m putt with the golfer filling the side of a
   phone: "while on green. Perhaps we zoom in a bit right?"). A share of the
   seat above: NEAR from 2 m and in, MID at 12 m, and the whole seat again
   from OUT metres, where the slope and the hole need the room. LEAD is how
   far up the line it looks, as a share of its own distance from the ball. */
G3.CONFIG.GREEN_SEAT = { NEAR: 0.5, MID: 0.68, OUT: 25, LEAD: 0.17 };
/* The view a shot starts from, off the green (the owner, 2026-12-28, on real
   courses: "should we start the camera closer?", "and long game I guess as
   well"; of three pictures the middle one). SHARE is how far back it sits of
   what it was, TILT the steepest a shot on a real course is set up at (Sveg
   0.85 of it), and LOW how much lower in the frame the flag goes (fitPitch):
   closer without lower is only a bigger golfer. render-camera.js, `startIn`. */
G3.CONFIG.START_SEAT = { SHARE: 0.75, TILT: 0.39, LOW: 0.08 };
/* Home Turf's 15 cm mouth is 1/12 of Long Game's. At the same share
   of a full putt (22 m vs 44 m), a given angle misses by six times as
   many cups. Scale fine aim and the stroke's lateral error together.
   The fall into the cup is gravity's alone. It was 3.4 times that until
   the cup became a simulation (physics.cupContact), and a putt that would
   have run seven metres past was swallowed. */
// The usual 0.9 minimum rolls nearly a metre. Allow taps on real greens.
G3.CONFIG.REAL_PUTT = { LINE: 1 / 6, MIN_POWER: 0.4 };
// Home Turf slope sampling and edge fade relative to the long game.
// The overlay itself uses one metre per cell (render.js → addGreenGrid).
G3.CONFIG.GREEN_READ_REAL = 0.16;
/* The dots that run downhill along that grid: speed in m/s is MIN + GAIN x
   the slope along the line, up to MAX, and one passes a point every PERIOD s. */
G3.CONFIG.GREEN_DOTS = { MIN: 0.12, GAIN: 7, MAX: 0.6, PERIOD: 5 };
// How far back Home Turf's zoom goes, in metres: a camera tower behind the
// player, not a view of the course from the air (render.js, the follow seat).
G3.CONFIG.REAL_ZOOM_M = 30;
/* ── One size table for the three kinds of golf ──

   Mini golf, the long game and Home Turf share every line of physics,
   camera and drawing, and are built at three scales. This is the one place
   that says how big things are on each: `G3.sizes(hole)` answers 'mini',
   'long' or 'real', and code that needs a size reads a field of it instead
   of asking `realHole` and writing two numbers at the site. That was the
   usual Home Turf fault (PLAN.md §0b, the feedback queue): something new
   was sized for the long game, and nothing said a real course needed its own.

   So: anything new with a size in it gets a field here, on all three rows.
   Everything is in world units unless it ends in M (metres). The fields that
   read CONFIG are getters, so the camera panel and the tests can still move
   the number underneath. `realHole` is for behaviour (which bag, which
   camera, whether a birdie is replayed), not for sizes. */
G3.SIZES = (function (C) {
    function row(kind, fields) {
        var o = { kind: kind }, k;
        for (k in fields) {
            if (typeof fields[k] === 'function') Object.defineProperty(o, k, { get: fields[k], enumerable: true });
            else o[k] = fields[k];
        }
        return o;
    }
    // What mini golf and the long game have in common.
    function drawn(kind, own) {
        var f = {
            fx: 1,                                    // bursts, ground and sand effects, the celebration
            ballLook: 1,                              // the ball drawn over its physics size
            stop: function () { return C.STOP_SPEED; },
            tracerNear: function () { return C.TRACER.NEAR; },
            pinTop: function () { return C.PIN.TOP - this.cupDepth; },   // flagstick over the lip
            pinReach: function () { return C.PIN.R; },                   // its radius to a ball
            pinFootR: 0, pinFootH: 0, // decorative only outside Home Turf
            greenRead: 1,                             // slope lattice sampling and edge fade
            camClear: function () { return C.LONG_CAM.CLEAR; },          // the chase over the ground
            shoreStone: 0,                            // the biggest stone at a waterline (scenery.shoreStones); 0 lays none
            fitClear: 1,                              // share of the pin-fit's ground clearance
            // Bunkers (render.addBunkerShade): the fringe, the cut and the lip.
            sand: { fringe: 0.20, tile: 0.42, seg: 0.16, pit: 0.45, lift: 0.0038, probe: 0.25, cut: 0.068,
                    lip: 0.012, ao: 0.70, rim: 0.006, sink: 0.002 }
        };
        for (var k in own) f[k] = own[k];
        return row(kind, f);
    }
    return {
        mini: drawn('mini', {
            ballR: function () { return C.BALL_R; },
            holeR: function () { return C.HOLE_R; },
            cupDepth: function () { return C.CUP_DEPTH; },
            playback: function () { return C.MINI_PLAYBACK; },
            water: 0.7,
            pond: 0.7
        }),
        long: drawn('long', {
            ballR: function () { return C.BALL_R * C.LONG_BALL.BALL; },
            holeR: function () { return C.HOLE_R * C.LONG_BALL.CUP; },
            cupDepth: function () { return C.CUP_DEPTH * C.LONG_BALL.CUP; },
            playback: function () { return C.LONG_PLAYBACK; },
            water: 0.4,
            pond: 0.4,
            shoreStone: 0.3
        }),
        // Home Turf: life size, LONG_M metres to the unit.
        real: row('real', {
            ballR: function () { return C.REAL_M.BALL / C.LONG_M; },
            holeR: function () { return C.REAL_M.CUP / C.LONG_M; },
            cupDepth: function () { return C.REAL_M.DEPTH / C.LONG_M; },
            playback: function () { return C.REAL_PLAYBACK; },
            // At 5.5 metres per unit, even a small shift covers a long way.
            // The pond shader also shortens the distance between crests.
            water: 0.26,
            // A pond is sheltered and lies stiller than a lake.
            pond: 0.09,
            fx: function () { return C.GROUND_FX.REAL || 1; },
            ballLook: 1.4,
            stop: function () { return C.REAL_STOP_SPEED; },
            tracerNear: function () { return C.TRACER.REAL_NEAR; },
            pinTop: function () { return C.REAL_PIN_M / C.LONG_M; },
            pinReach: function () { return C.REAL_M.POLE / C.LONG_M; },
            pinFootR: function () { return C.REAL_PIN.FOOT_R / C.LONG_M; },
            pinFootH: function () { return C.REAL_PIN.FOOT_H / C.LONG_M; },
            greenRead: function () { return C.GREEN_READ_REAL; },
            camClear: 0.18,
            shoreStone: 0,                            // its stones are the bake's (scenery.js, `edging`)
            fitClear: 0.18,
            sand: { fringe: 0.042, tile: 0.14, seg: 0.06, pit: 0.14, lift: 0.0012, probe: 0.08, cut: 0.022,
                    lip: 0.004, ao: 0.24, rim: 0.002, sink: 0.0008, roll: 0.022 }
        })
    };
})(G3.CONFIG);
// The golfer at the ball on Home Turf (golfer.js, bag.js `hasGolfer`), which
// the player can turn off (game.js `toggleGolfer`).
G3.CONFIG.GOLFER = true;
G3.sizes = function (hole) {
    return (hole && hole.estate && hole.estate.real) ? G3.SIZES.real
        : (hole && (hole.longGame || hole.long)) ? G3.SIZES.long : G3.SIZES.mini;
};
G3.ballR = function (hole) {
    var C = G3.CONFIG;
    return (hole && hole.estate && hole.estate.real) ? C.REAL_M.BALL / C.LONG_M
        : (hole && (hole.longGame || hole.long)) ? C.BALL_R * C.LONG_BALL.BALL : C.BALL_R;
};
G3.holeR = function (hole) {
    var C = G3.CONFIG;
    return (hole && hole.estate && hole.estate.real) ? C.REAL_M.CUP / C.LONG_M
        : (hole && (hole.longGame || hole.long)) ? C.HOLE_R * C.LONG_BALL.CUP : C.HOLE_R;
};
G3.cupDepth = function (hole) {
    var C = G3.CONFIG;
    return (hole && hole.estate && hole.estate.real) ? C.REAL_M.DEPTH / C.LONG_M
        : (hole && (hole.longGame || hole.long)) ? C.CUP_DEPTH * C.LONG_BALL.CUP : C.CUP_DEPTH;
};

/* The wind on Home Turf, which pushes the ball there and nowhere else (the
   owner, 2026-12-21). It is part of the course, not of the sky: each club has
   its prevailing wind, `MS` metres a second out of the compass bearing `FROM`,
   and each hole keeps its own share of it every round (within VARY of the
   speed and TURN degrees), so a best score still means the same thing. The
   flag, the trees and the rain follow it (weather.js), and the pin tag reads
   it out. Exposed links blow hardest, the inland woods least. */
G3.CONFIG.REAL_WIND = {
    VARY: 0.25, TURN: 20,
    FELT: 0.6,      // share of it the ball flies through: 6 m/s in the face costs a drive about 16 m of 160, behind it gives 18
    CLUBS: {
        falsterbo: { MS: 6.5, FROM: 250 }, bastad: { MS: 4.5, FROM: 270 }, halmstad: { MS: 4.5, FROM: 235 },
        appelgarden: { MS: 4, FROM: 260 }, sonnertorp: { MS: 4, FROM: 245 }, landeryd: { MS: 3, FROM: 225 },
        'landeryd-classic': { MS: 3, FROM: 225 }, linkoping: { MS: 2.5, FROM: 225 }, vesterby: { MS: 4, FROM: 225 }, vreta: { MS: 3, FROM: 225 },
        vardsberg: { MS: 4, FROM: 225 }, omberg: { MS: 5, FROM: 240 }, ada: { MS: 2.5, FROM: 220 }, umea: { MS: 3, FROM: 190 },
        loftahammar: { MS: 3.5, FROM: 220 }, atvidaberg: { MS: 3, FROM: 230 },
        vidbynas: { MS: 3, FROM: 225 }, 'vidbynas-north': { MS: 2.5, FROM: 225 }, mariestad: { MS: 4, FROM: 235 },
        drottningholm: { MS: 3, FROM: 225 }, knistad: { MS: 4, FROM: 235 },
        tyreso: { MS: 2.5, FROM: 215 }, sveg: { MS: 2.5, FROM: 200 }
    },
    OTHER: { MS: 3.5, FROM: 230 }
};
/* { ms, x, z }: the speed, and the way it blows as a unit vector on the
   ground (+z is north and +x is west on every real course), or null. */
G3.windOf = function (hole) {
    var e = G3.realHole(hole) && hole.estate;
    if (!e || !e.course) return null;
    if (e.wind) return e.wind;
    var W = G3.CONFIG.REAL_WIND, w = W.CLUBS[e.course.replace(/-back$/, '')] || W.OTHER;
    var s = String(hole.name), h = 2166136261, i;
    for (i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    var ms = Math.round(w.MS * (1 + W.VARY * ((h % 1000) / 500 - 1)) * 2) / 2;
    var to = (w.FROM + 180 + W.TURN * (((h >>> 10) % 1000) / 500 - 1)) * Math.PI / 180;
    e.wind = { ms: ms, x: -Math.sin(to), z: Math.cos(to) };
    return e.wind;
};
/* How fast the greens are, club by club, on the stimpmeter's scale (the
   owner, 2026-12-22: "increase stimp? Different per map, Sveg low stimp but
   Åda a bit higher if the greens are flatter"). A ball on a quicker green
   feels the grass later: under SIT[0] units a second at a stimp of FROM[0],
   SIT[1] at FROM[1], straight between (the same number as CONFIG.SIT, which
   this answers for on a real green). So the same putt starts slower, rolls
   longer and turns more. HOLD does not move, so every slope that kept a ball
   still does. The numbers are picks, not measurements: the flatter a club's
   greens are (tools/bake-falls.py) and the bigger the club, the quicker.
   REAL-COURSES.md → "Green speed and fall". */
G3.CONFIG.REAL_STIMP = {
    FROM: [7, 11], SIT: [0.9, 0.5],
    CLUBS: {
        sveg: 7.5, vreta: 8, vardsberg: 8, atvidaberg: 8, umea: 8.5, linkoping: 8.5, omberg: 8.5,
        sonnertorp: 8.5, appelgarden: 8.5, tyreso: 8.5, vesterby: 9, loftahammar: 9, mariestad: 9, knistad: 9, 'landeryd-classic': 9,
        landeryd: 9.5, ada: 9.5, bastad: 9.5, vidbynas: 10, 'vidbynas-north': 10, drottningholm: 10, halmstad: 10, falsterbo: 10.5
    },
    OTHER: 8.5
};
// The stimp of a real course's greens, or 0 anywhere else.
G3.stimpOf = function (hole) {
    if (!G3.realHole(hole)) return 0;
    var S = G3.CONFIG.REAL_STIMP;
    return hole.estate.stimp || (hole.estate.stimp = S.CLUBS[String(hole.estate.course).replace(/-back$/, '')] || S.OTHER);
};
/* A sloping lie turns the shot the way it turns a real one: a club laid on a
   side slope points downhill of where it is aimed, the more so the more loft
   it has, and an uphill lie adds to the launch. SHARE is how much of the true
   angle the game asks for, MOST the most it turns a shot (radians). */
G3.CONFIG.SLOPE_LIE = { SHARE: 0.6, MOST: 0.14, FROM: 0.03 };
G3.CONFIG.BAND = 0.15;
G3.CONFIG.NEAR = 20;

G3.distance = (function (C) {
    function scale(hole) { return hole && hole.longGame ? C.LONG_M : 1; }
    /* Rounded to a step that fits the number: whole metres on a mini lane,
       fives up to a hundred, tens past it. Tens everywhere turned a mini
       hole into "< 20 m" and the mallet's reach into "20–20 m". */
    function step(m) { return m < 30 ? 1 : m < 100 ? 5 : 10; }
    function round(m) { var k = step(m); return Math.round(m / k) * k; }
    /* NEAR is the long game's metres; on a lane it is the same distance
       in units — a green to read, at either scale. */
    function near(s) { return Math.max(1, Math.round(C.NEAR * s / C.LONG_M)); }
    return {
        scale: scale,
        round: round,
        near: function (hole, s) { return near(s || scale(hole)); },
        // A distance that has happened (a shot's length): exact enough to brag about.
        said: function (units, hole) {
            var m = units * scale(hole);
            return (m < C.NEAR ? m.toFixed(1) : String(Math.round(m))) + ' m';
        },
        // The flag: rounded, and nothing inside NEAR.
        toFlag: function (units, hole) {
            var m = units * scale(hole), n = near(scale(hole));
            return m < n ? '< ' + n + ' m' : '≈ ' + round(m) + ' m';
        },
        // A club's full swing as a band; [lo, hi] in metres, or null inside NEAR.
        band: function (units, hole, s) {
            s = s || scale(hole);
            var m = units * s, n = near(s);
            var lo = round(m * (1 - C.BAND)), hi = round(m * (1 + C.BAND));
            if (hi < n) return null;
            lo = Math.max(n, lo);
            if (hi <= lo) hi = lo + step(lo);
            return [lo, hi];
        },
        bandText: function (units, hole, s) {
            var b = this.band(units, hole, s);
            return b ? b[0] + '–' + b[1] + ' m' : '< ' + near(s || scale(hole)) + ' m';
        }
    };
})(G3.CONFIG);
